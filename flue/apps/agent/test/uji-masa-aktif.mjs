// Uji pengingat masa aktif server, TANPA jaringan dan tanpa WhatsApp.
//
// Jalankan dari sandbox/: node test/uji-masa-aktif.mjs
//
// Google ditiru (global fetch diganti) supaya seluruh alur sheet -> keputusan
// -> antrean bisa diuji. Yang dibuktikan:
//   1. Pembacaan tanggal dari tiga bentuk sel (serial, ISO, hari/bulan/tahun).
//   2. Kolom dicocokkan toleran (huruf besar, spasi, nama alternatif).
//   3. Hanya baris dengan project_id milik deployment ini yang dipakai.
//   4. Titik pengingat: H-30, H-14, H-7, H-3, H-1, H-0; sekali per titik.
//   5. Server mati beberapa hari -> hanya titik terdekat yang dikirim.
//   6. Memperpanjang tanggal mengulang semua titik dari awal.
//   7. Sesudah lewat: tiap N hari, lalu berhenti di batas umur.
//   8. Sheet tidak terbaca -> salinan terakhir dipakai, dev diberi tahu.
//   9. Nomor tujuan: env, MASA_AKTIF_PENERIMA, dan kolom penerima di sheet.
//  10. Fitur mati / ID kosong -> tidak ada pesan, alasan jelas.

import { mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const AKAR = resolve('data/uji-masa-aktif');
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });

process.env.MEMORI_DB = resolve(AKAR, 'agent.db');
process.env.BUKU_DB = resolve(AKAR, 'pembukuan.db');
process.env.MASA_AKTIF_ENABLED = 'true';
process.env.MASA_AKTIF_ID = 'agent-fili-01';
process.env.MASA_AKTIF_NAMA = 'Fili';
process.env.MASA_AKTIF_SHEET_ID = 'sheet-uji-123';
process.env.MASA_AKTIF_TAB = 'MasaAktif';
process.env.MASA_AKTIF_HARI = '30,14,7,3,1,0';
process.env.MASA_AKTIF_JAM = '8';
process.env.MASA_AKTIF_LEWAT_HARI = '3';
process.env.MASA_AKTIF_LEWAT_MAKS = '30';
process.env.WA_DEV_NUMBER = '628111000111';
process.env.WA_IZIN_1 = '628111222333';
delete process.env.WA_IZIN_2;
delete process.env.MASA_AKTIF_PENERIMA;
delete process.env.MASA_AKTIF_KONTAK;

// Berkas status nyata: simpan isi lama supaya uji tidak merusak state mesin.
const JALUR_STATUS = resolve('data/masa-aktif.json');
const statusLama = existsSync(JALUR_STATUS) ? readFileSync(JALUR_STATUS, 'utf8') : null;
rmSync(JALUR_STATUS, { force: true });

let lulus = 0;
let gagal = 0;
function cek(nama, syarat, rincian) {
	if (syarat) lulus += 1;
	else gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

// ---------------------------------------------------------------------------
// Google tiruan: satu tab nilai sel
// ---------------------------------------------------------------------------
let nilaiTab = [];
let modeGagal = null;

function json(data, status = 200) {
	return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

globalThis.fetch = async (url) => {
	const u = String(url);
	if (u.includes('oauth2.googleapis.com/token')) {
		return json({ access_token: 'token-uji', expires_in: 3600 });
	}
	if (u.includes('/values/')) {
		if (modeGagal === '404') return json({ error: { message: 'Requested entity was not found.' } }, 404);
		if (modeGagal === '403') {
			return json({ error: { message: 'The caller does not have permission' } }, 403);
		}
		if (modeGagal === 'jaringan') throw new Error('getaddrinfo ENOTFOUND');
		return json({ values: nilaiTab });
	}
	return json({ error: { message: `tidak ditiru: ${u}` } }, 500);
};

const { generateKeyPairSync } = await import('node:crypto');
const KUNCI = String(
	generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }),
);
process.env.GOOGLE_SA_JSON = JSON.stringify({
	client_email: 'bot@proyek.iam.gserviceaccount.com',
	private_key: KUNCI.replace(/\n/g, '\\n'),
	token_uri: 'https://oauth2.googleapis.com/token',
});

const google = await import('../src/buku/sheets/google.ts');
google.lupakanKredensial();

const sumber = await import('../src/masa-aktif/sumber.ts');
const logika = await import('../src/masa-aktif/logika.ts');
const kelola = await import('../src/masa-aktif/kelola.ts');
const status = await import('../src/masa-aktif/status.ts');
const pengaturan = await import('../src/masa-aktif/pengaturan.ts');
const memori = await import('../src/memori.ts');

const outbox = () => memori.ambilOutbox(20);
const kosongkanOutbox = () => {
	outbox(); // pastikan skema sudah dibuat lewat koneksi memori
	const db = new DatabaseSync(process.env.MEMORI_DB);
	db.prepare('DELETE FROM outbox').run();
	db.close();
};

// ---------------------------------------------------------------------------
bagian('1. Bentuk sel tanggal');
{
	cek('ISO', sumber.bacaTanggal('2027-01-20') === '2027-01-20', sumber.bacaTanggal('2027-01-20'));
	cek('ISO garis miring', sumber.bacaTanggal('2027/1/5') === '2027-01-05', sumber.bacaTanggal('2027/1/5'));
	cek('hari/bulan/tahun', sumber.bacaTanggal('20/01/2027') === '2027-01-20', sumber.bacaTanggal('20/01/2027'));
	cek('tanggal + jam diabaikan', sumber.bacaTanggal('2027-01-20 08:00') === '2027-01-20');
	cek('serial Google Sheets', sumber.bacaTanggal(46042) === '2026-01-20', sumber.bacaTanggal(46042));
	cek('kosong -> undefined', sumber.bacaTanggal('') === undefined);
	cek('teks ngawur -> undefined', sumber.bacaTanggal('minggu depan') === undefined);
}

// ---------------------------------------------------------------------------
bagian('2. Selisih hari');
{
	const dasar = new Date('2027-01-10T03:00:00Z'); // 10 Jan 10:00 WIB
	cek('hari sama = 0', sumber.sisaHari('2027-01-10', dasar) === 0);
	cek('besok = 1', sumber.sisaHari('2027-01-11', dasar) === 1);
	cek('kemarin = -1', sumber.sisaHari('2027-01-09', dasar) === -1);
	cek('30 hari', sumber.sisaHari('2027-02-09', dasar) === 30);
}

// ---------------------------------------------------------------------------
bagian('3. Membaca baris project dari sheet');
{
	nilaiTab = [
		['Project ID', 'Nama Agent', 'Tanggal Habis', 'Penerima'],
		['agent-lain-02', 'Lain', '2027-05-05', ''],
		['AGENT-FILI-01', 'Fili Toko', '2027-01-20', ''],
	];
	modeGagal = null;
	const hasil = await sumber.bacaDariSheet();
	cek('baris project ditemukan', hasil.ok === true, hasil);
	cek('tanggal benar', hasil.ok && hasil.data.tanggal_habis === '2027-01-20', hasil.ok ? hasil.data : hasil);
	cek('nama dari sheet dipakai', hasil.ok && hasil.data.nama === 'Fili Toko');
	cek('sumber ditandai sheet', hasil.ok && hasil.data.sumber === 'sheet');
	cek('baris project lain diabaikan', hasil.ok && hasil.data.nama !== 'Lain');

	const cache = status.bacaCache();
	cek('salinan tersimpan di berkas', cache?.tanggal_habis === '2027-01-20', cache);
}

// ---------------------------------------------------------------------------
bagian('4. Judul kolom toleran dan galat yang jelas');
{
	nilaiTab = [
		['project_id', 'tanggal_habis'],
		['agent-fili-01', '2027-03-01'],
	];
	const hasil = await sumber.bacaDariSheet();
	cek('hanya kolom wajib pun boleh', hasil.ok && hasil.data.tanggal_habis === '2027-03-01', hasil);

	nilaiTab = [['project_id', 'nama'], ['agent-fili-01', 'Fili']];
	const kurang = await sumber.bacaDariSheet();
	cek('kolom tanggal hilang -> kode kolom_kurang', !kurang.ok && kurang.kode === 'kolom_kurang', kurang);

	nilaiTab = [['project_id', 'tanggal_habis'], ['agent-fili-01', 'besok']];
	const ngawur = await sumber.bacaDariSheet();
	cek('tanggal ngawur -> kode tanggal_tidak_sah', !ngawur.ok && ngawur.kode === 'tanggal_tidak_sah', ngawur);

	nilaiTab = [['project_id', 'tanggal_habis'], ['agent-lain-09', '2027-03-01']];
	const tidakAda = await sumber.bacaDariSheet();
	cek('project tidak ada -> kode project_tidak_ada', !tidakAda.ok && tidakAda.kode === 'project_tidak_ada', tidakAda);
}

// ---------------------------------------------------------------------------
bagian('5. Titik pengingat dan kiriman sekali per titik');
{
	const tanggal = '2027-01-20';
	const pada = (hari) => new Date(`${hari}T01:00:00Z`); // 08:00 WIB

	status.lupakanStatus();
	const tabel = [
		['2026-12-21', 30, true],
		['2026-12-22', 29, false],
		['2027-01-06', 14, true],
		['2027-01-13', 7, true],
		['2027-01-17', 3, true],
		['2027-01-19', 1, true],
		['2027-01-20', 0, true],
	];
	for (const [hari, sisa, harusKirim] of tabel) {
		const p = logika.putuskan({ tanggal_habis: tanggal }, pada(hari));
		cek(`H-${sisa} (${hari}) ${harusKirim ? 'kirim' : 'diam'}`, p.kirim === harusKirim, p.kirim ? p.judul : p.alasan);
		if (p.kirim) status.tandaiKirim(p.kunci);
	}
}

// ---------------------------------------------------------------------------
bagian('6. Server mati beberapa hari -> hanya titik terdekat');
{
	status.lupakanStatus();
	// Server hidup lagi di H-12, melewati H-30 dan H-14.
	const p = logika.putuskan({ tanggal_habis: '2027-01-20' }, new Date('2027-01-08T01:00:00Z'));
	cek('melompat ke H-14, bukan H-30', p.kirim && p.kunci.endsWith(':h14'), p.kirim ? p.kunci : p.alasan);
	cek('pesan menyebut sisa 12 hari', p.kirim && /12 hari/.test(p.teks), p.kirim ? p.teks : '');
}

// ---------------------------------------------------------------------------
bagian('7. Memperpanjang mengulang titik dari awal');
{
	status.lupakanStatus();
	const p1 = logika.putuskan({ tanggal_habis: '2027-01-20' }, new Date('2027-01-19T01:00:00Z'));
	status.tandaiKirim(p1.kunci);
	const ulang = logika.putuskan({ tanggal_habis: '2027-01-20' }, new Date('2027-01-19T02:00:00Z'));
	cek('tanggal sama, titik sama -> tidak dobel', ulang.kirim === false, ulang.kirim ? ulang.kunci : ulang.alasan);

	// Diperpanjang setahun: H-30 lagi harus boleh.
	const p2 = logika.putuskan({ tanggal_habis: '2028-01-20' }, new Date('2027-12-21T01:00:00Z'));
	cek('tanggal baru -> H-30 boleh lagi', p2.kirim === true, p2.kirim ? p2.kunci : p2.alasan);
}

// ---------------------------------------------------------------------------
bagian('8. Sesudah lewat: tiap 3 hari lalu berhenti');
{
	status.lupakanStatus();
	const tanggal = '2027-01-20';
	const pada = (d) => new Date(`${d}T01:00:00Z`);

	const lewat1 = logika.putuskan({ tanggal_habis: tanggal }, pada('2027-01-21'));
	cek('lewat 1 hari -> diam (bukan kelipatan 3)', lewat1.kirim === false, lewat1.kirim ? lewat1.kunci : lewat1.alasan);

	const lewat3 = logika.putuskan({ tanggal_habis: tanggal }, pada('2027-01-23'));
	cek('lewat 3 hari -> kirim', lewat3.kirim === true, lewat3.kirim ? lewat3.kunci : lewat3.alasan);
	cek('pesan menyuruh abaikan kalau sudah diperpanjang', lewat3.kirim && /abaikan/.test(lewat3.teks));
	cek('pesan menyebut kontak darurat', lewat3.kirim && /08111000111/.test(lewat3.teks), lewat3.kirim ? lewat3.teks : '');
	if (lewat3.kirim) status.tandaiKirim(lewat3.kunci);

	const sama = logika.putuskan({ tanggal_habis: tanggal }, pada('2027-01-23'));
	cek('hari yang sama -> tidak dobel', sama.kirim === false);

	const lewat33 = logika.putuskan({ tanggal_habis: tanggal }, pada('2027-02-22'));
	cek('lewat 33 hari -> melewati batas 30, diam', lewat33.kirim === false, lewat33.kirim ? lewat33.kunci : lewat33.alasan);
}

// ---------------------------------------------------------------------------
bagian('9. Nomor tujuan');
{
	delete process.env.MASA_AKTIF_PENERIMA;
	const dariEnv = logika.tujuanKirim({});
	cek('dari WA_IZIN_1 + WA_DEV_NUMBER', dariEnv.length === 2, dariEnv);
	cek('WA_IZIN_2 kosong tidak jadi baris', !dariEnv.some((j) => j.includes('undefined')));

	process.env.MASA_AKTIF_PENERIMA = '0812-3456-7890, 628777000111';
	const sendiri = logika.tujuanKirim({});
	cek('MASA_AKTIF_PENERIMA menimpa daftar', sendiri.length === 2, sendiri);
	cek('08.. dinormalkan ke 62..', sendiri[0] === '6281234567890@s.whatsapp.net', sendiri[0]);
	delete process.env.MASA_AKTIF_PENERIMA;

	const dariSheet = logika.tujuanKirim({ penerima: '081298765432' });
	cek('kolom penerima sheet menang', dariSheet[0] === '6281298765432@s.whatsapp.net', dariSheet);
}

// ---------------------------------------------------------------------------
bagian('10. Alur penuh: sheet -> antrean -> penanda');
{
	status.lupakanStatus();
	kosongkanOutbox();
	nilaiTab = [
		['project_id', 'nama_agent', 'tanggal_habis'],
		['agent-fili-01', 'Fili Toko', '2027-01-20'],
	];
	modeGagal = null;

	const hasil = await kelola.periksaSekarang(new Date('2027-01-13T01:00:00Z')); // H-7
	cek('jalan', hasil.jalan === true, hasil);
	cek('7 hari lagi', hasil.sisa_hari === 7, hasil.sisa_hari);
	cek('terkirim ke 2 nomor', hasil.terkirim === 2, hasil.terkirim);
	cek('pesan memuat ID project', /agent-fili-01/.test(hasil.teks ?? ''), hasil.teks);
	cek('pesan memuat tanggal Indonesia', /20 Januari 2027/.test(hasil.teks ?? ''), hasil.teks);

	cek('antrean berisi pesan', outbox().length >= 2, outbox().length);

	// Pemeriksaan kedua hari yang sama tidak mengirim lagi.
	const ulang = await kelola.periksaSekarang(new Date('2027-01-13T02:00:00Z'));
	cek('pemeriksaan ulang -> tidak dobel', (ulang.terkirim ?? 0) === 0, ulang.alasan);
}

// ---------------------------------------------------------------------------
bagian('11. Sheet gagal dibaca -> salinan terakhir + kabar ke dev');
{
	// (a) Ada salinan: pengingat tetap terkirim, ditandai catatan terakhir.
	status.lupakanStatus();
	status.simpanCache({ tanggal_habis: '2027-01-20', nama: 'Fili Toko', sumber: 'sheet' });
	kosongkanOutbox();

	modeGagal = '403';
	const hasil = await kelola.periksaSekarang(new Date('2027-01-19T01:00:00Z')); // H-1
	cek('tetap jalan dari salinan', hasil.jalan === true, hasil);
	cek('ditandai dari salinan', hasil.dari_cadangan === true, hasil.dari_cadangan);
	cek('pesan memberi tahu catatan terakhir', /catatan terakhir/.test(hasil.teks ?? ''), hasil.teks);

	// (b) Tidak ada salinan sama sekali: tidak ada pesan pengingat, tetapi dev
	//     harus tahu sebabnya — sekali saja per hari.
	status.lupakanStatus();
	kosongkanOutbox();
	const gagal = await kelola.periksaSekarang(new Date('2027-01-19T02:00:00Z'));
	cek('tanpa salinan -> tidak jalan', gagal.jalan === false, gagal.alasan);
	cek('alasan menyebut kode Google', /403|permission/i.test(gagal.alasan ?? ''), gagal.alasan);
	cek('dev diberi tahu sekali', outbox().length === 1, outbox().map((o) => o.teks?.slice(0, 40)));

	const ulang = await kelola.periksaSekarang(new Date('2027-01-19T03:00:00Z'));
	cek('kabar ke dev tidak diulang di hari yang sama', outbox().length === 1, {
		jumlah: outbox().length,
		alasan: ulang.alasan,
	});
	modeGagal = null;
}

// ---------------------------------------------------------------------------
bagian('12. Fitur mati atau ID kosong');
{
	const simpan = { ...process.env };
	process.env.MASA_AKTIF_ENABLED = 'false';
	const mati = await kelola.periksaSekarang(new Date());
	cek('mati -> alasan menyebut MASA_AKTIF_ENABLED', !mati.jalan && /MASA_AKTIF_ENABLED/.test(mati.alasan ?? ''), mati.alasan);

	process.env.MASA_AKTIF_ENABLED = 'true';
	process.env.MASA_AKTIF_ID = '';
	const tanpaId = await kelola.periksaSekarang(new Date());
	cek('ID kosong -> alasan jelas', !tanpaId.jalan && /MASA_AKTIF_ID/.test(tanpaId.alasan ?? ''), tanpaId.alasan);

	Object.assign(process.env, simpan);
}

// ---------------------------------------------------------------------------
bagian('13. Konfigurasi');
{
	cek('titik bawaan 30,14,7,3,1,0', JSON.stringify(pengaturan.hariPengingat()) === '[30,14,7,3,1,0]');
	process.env.MASA_AKTIF_HARI = '7, 3,7, 1';
	cek('titik ganda dibuang dan diurutkan', JSON.stringify(pengaturan.hariPengingat()) === '[7,3,1]', pengaturan.hariPengingat());
	process.env.MASA_AKTIF_HARI = 'ngawur';
	cek('titik ngawur -> bawaan', JSON.stringify(pengaturan.hariPengingat()) === '[30,14,7,3,1,0]');
	process.env.MASA_AKTIF_HARI = '30,14,7,3,1,0';

	process.env.MASA_AKTIF_JAM = '25';
	cek('jam tidak sah -> 8', pengaturan.jamKirim().jam === 8);
	process.env.MASA_AKTIF_JAM = '8';

	cek('nama project dari env', pengaturan.namaProyek() === 'Fili');

	const boot = pengaturan.ringkasBoot();
	cek('ringkas boot memuat ID project', boot.includes('agent-fili-01'), boot);
	cek('ringkas boot memuat titik', boot.includes('30/14/7/3/1/0'), boot);
}

// ---------------------------------------------------------------------------
// Bersihkan
if (statusLama) {
	writeFileSync(JALUR_STATUS, statusLama, 'utf8');
} else {
	rmSync(JALUR_STATUS, { force: true });
}

console.log(`\n${lulus} cek lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);

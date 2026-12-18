// Uji salinan pembukuan .xlsx (ekspor Google Sheets -> WhatsApp), TANPA jaringan.
//
// Jalankan dari sandbox/: node test/uji-sheets-xlsx.mjs
//
// Google ditiru: global fetch diganti penyimpanan di memori yang meniru endpoint
// Drive `files/<id>/export` (biner). Yang dibuktikan:
//   1. Ekspor memakai MIME xlsx dan mengembalikan biner apa adanya.
//   2. Berkas ditulis di data/ekspor/<usaha_id>/ lalu masuk antrean WhatsApp
//      sebagai dokumen ke nomor PEMILIK.
//   3. Tidak ada penulisan ke spreadsheet (hanya baca).
//   4. Gerbang jarak hari: kiriman kedua dilewati tanpa menghubungi Google;
//      `paksa` mengirim walau belum jatuh tempo.
//   5. Dua buku yang menulis ke spreadsheet yang SAMA -> satu berkas.
//   6. BUKU_SHEETS mati atau buku tanpa spreadsheet -> dilewati dengan alasan.
//   7. Galat Google jadi { ok: false, kode } tanpa crash, dan penanda tidak
//      dimajukan (tick berikutnya mencoba lagi).
//   8. Penjadwal hanya jalan di menit 0 dan kunci per jam dihormati.

// Flue 3: run() mengembalikan string JSON, bukan { output }. Pembungkus ini
// menjaga asersi `.output` tetap berlaku; di Flue 2 hasilnya sudah { output }
// sehingga diteruskan apa adanya.
const baca = (r) => {
	// Pemanggil bisa menulis `await baca(tool.run(...))` (Promise masuk) atau
	// `baca(await tool.run(...))` (hasil masuk). Keduanya harus jalan.
	if (r && typeof r.then === 'function') return r.then(baca);
	if (r === undefined) return {};
	if (typeof r !== 'string') return r;
	try {
		return { output: JSON.parse(r) };
	} catch {
		return { output: r };
	}
};

import { mkdirSync, rmSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const AKAR = resolve('data/uji-sheets-xlsx');
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });

process.env.BUKU_DB = resolve(AKAR, 'pembukuan.db');
process.env.MEMORI_DB = resolve(AKAR, 'agent.db');
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_SHEETS = 'true';
process.env.BUKU_SHEETS_MENIT = '0';
process.env.WA_DEV_NUMBER = '628111000111';
delete process.env.BACKUP_XLSX_HARI;

const { generateKeyPairSync } = await import('node:crypto');
const KUNCI = String(
	generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }),
);
process.env.GOOGLE_SA_JSON = JSON.stringify({
	client_email: 'bot@proyek.iam.gserviceaccount.com',
	private_key: KUNCI.replace(/\n/g, '\\n'),
	token_uri: 'https://oauth2.googleapis.com/token',
});

// Penanda Sheets ada di data/sheets.json (bukan env). Simpan isi lama supaya
// uji tidak merusak state mesin yang menjalankannya.
const JALUR_PENANDA = resolve('data/sheets.json');
const penandaLama = existsSync(JALUR_PENANDA) ? readFileSync(JALUR_PENANDA, 'utf8') : null;
rmSync(JALUR_PENANDA, { force: true });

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
// Google tiruan
// ---------------------------------------------------------------------------

let panggilanToken = 0;
let panggilanEkspor = 0;
let mimeTerakhir = '';
let idTerakhir = '';
let modeGagal = null;

const ISI_XLSX = Buffer.concat([Buffer.from('PK\u0003\u0004'), Buffer.from('isi-palsu-xlsx-uji')]);

function json(data, status = 200) {
	return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

globalThis.fetch = async (url, init = {}) => {
	const u = String(url);
	const metode = (init.method ?? 'GET').toUpperCase();

	if (u.includes('oauth2.googleapis.com/token')) {
		panggilanToken += 1;
		return json({ access_token: 'token-uji', expires_in: 3600 });
	}

	// Drive: ekspor spreadsheet jadi .xlsx (biner, bukan JSON).
	if (u.includes('/export')) {
		panggilanEkspor += 1;
		mimeTerakhir = new URL(u).searchParams.get('mimeType') ?? '';
		idTerakhir = /files\/([^/]+)\/export/.exec(u)?.[1] ?? '';
		if (modeGagal === '404') return json({ error: { message: 'File not found: abc.' } }, 404);
		if (modeGagal === '403') {
			return json(
				{ error: { message: 'The user has not granted the app read access to the file.' } },
				403,
			);
		}
		if (modeGagal === 'kosong') return new Response(new Uint8Array(), { status: 200 });
		return new Response(ISI_XLSX, {
			status: 200,
			headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
		});
	}

	return json({ error: { message: `tidak ditiru: ${metode} ${u}` } }, 500);
};

// ---------------------------------------------------------------------------
// Impor modul SETELAH fetch tiruan terpasang
// ---------------------------------------------------------------------------

const { aturUsahaTool, catatTransaksiTool } = await import('../src/tools/buku.ts');
const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const google = await import('../src/buku/sheets/google.ts');
const penanda = await import('../src/buku/sheets/penanda.ts');
const xlsx = await import('../src/buku/sheets/xlsx.ts');
const jadwalSheets = await import('../src/buku/sheets/jadwal.ts');

const OWNER = '628111222333@s.whatsapp.net';
const LAIN = '628999888777@s.whatsapp.net';

function outbox() {
	const k = new DatabaseSync(process.env.MEMORI_DB);
	try {
		return k
			.prepare('SELECT tujuan, jenis, berkas, mime, nama FROM outbox ORDER BY id')
			.all();
	} finally {
		k.close();
	}
}

function kirimKe(usahaId, id, jid = OWNER) {
	penanda.simpanPenanda(usahaId, { id, url: `https://docs.google.com/spreadsheets/d/${id}/edit` });
	koneksiBuku().prepare('UPDATE usaha SET pemilik_jid = ? WHERE id = ?').run(jid, usahaId);
}

// ---------------------------------------------------------------------------
// 1. Ekspor + antre
// ---------------------------------------------------------------------------
bagian('1. Ekspor Drive -> berkas + antrean');
const setup = await baca(aturUsahaTool(OWNER).run({
	data: { nama: 'Warung Uji', jenis_usaha: 'dagang', saldo_awal: 1_000_000 },
}));
cek('buku dibuat', setup.output.ok === true, setup.output.usaha_id);
const usahaId = setup.output.usaha_id;
await baca(catatTransaksiTool(OWNER).run({
	data: { jenis: 'masuk', jumlah: 75_000, keterangan: 'jual', kategori: 'Penjualan' },
}));

kirimKe(usahaId, 'sheet-uji-1');

const awal = new Date('2026-12-13T06:00:00+07:00');
{
	const hasil = await xlsx.kirimXlsxSemua({ sekarang: awal });
	cek('satu hasil untuk satu buku', hasil.length === 1, hasil.length);
	cek('kiriman berhasil', hasil[0]?.ok === true, hasil[0]?.alasan ?? hasil[0]?.kode);
	cek('MIME ekspor = xlsx', mimeTerakhir.includes('spreadsheetml.sheet'), mimeTerakhir);
	cek('id spreadsheet benar', idTerakhir === 'sheet-uji-1', idTerakhir);
	cek('ekspor dipanggil sekali', panggilanEkspor === 1, panggilanEkspor);

	const baris = outbox();
	cek('satu baris outbox', baris.length === 1, baris.length);
	cek('ditujukan ke pemilik', baris[0]?.tujuan === OWNER, baris[0]?.tujuan);
	cek('jenis dokumen', baris[0]?.jenis === 'dokumen', baris[0]?.jenis);
	cek('mime xlsx di baris', String(baris[0]?.mime ?? '').includes('spreadsheetml.sheet'), baris[0]?.mime);
	cek('nama berakhiran .xlsx', String(baris[0]?.nama ?? '').endsWith('.xlsx'), baris[0]?.nama);
	cek('nama aman (tanpa spasi)', /^[A-Za-z0-9._-]+$/.test(String(baris[0]?.nama ?? '')), baris[0]?.nama);

	const jalur = resolve(String(baris[0]?.berkas ?? ''));
	cek('berkas ada di disk', existsSync(jalur), jalur);
	cek('berkas di bawah data/ekspor/<usaha_id>', jalur.includes(`ekspor${require_sep()}${usahaId}`), jalur);
	cek('isi berkas = hasil ekspor', readFileSync(jalur).equals(ISI_XLSX));
	cek('penanda xlsx_terakhir ditulis', Boolean(penanda.bacaPenanda(usahaId).xlsx_terakhir));
}

function require_sep() {
	return process.platform === 'win32' ? '\\' : '/';
}

// ---------------------------------------------------------------------------
// 2. Gerbang jarak hari (bawaan 1 hari = sehari sekali)
// ---------------------------------------------------------------------------
bagian('2. Gerbang 1 hari');
{
	const eksporSebelum = panggilanEkspor;
	const kurang = await xlsx.kirimXlsxSemua({ sekarang: new Date(awal.getTime() + 23 * 3_600_000) });
	cek('23 jam dilewati', kurang[0]?.dilewati === true, kurang[0]?.alasan);
	cek('alasan belum_jatuh_tempo', kurang[0]?.alasan === 'belum_jatuh_tempo', kurang[0]?.alasan);
	cek('tidak menghubungi Google saat dilewati', panggilanEkspor === eksporSebelum, panggilanEkspor);
	cek('tidak menambah outbox', outbox().length === 1, outbox().length);

	const sehari = await xlsx.kirimXlsxSemua({ sekarang: new Date(awal.getTime() + 24 * 3_600_000 + 5_000) });
	cek('lewat 24 jam mengirim lagi', sehari[0]?.ok === true, sehari[0]?.alasan);
	cek('kiriman harian menambah outbox', outbox().length === 2, outbox().length);

	const paksa = await xlsx.kirimXlsxSemua({ sekarang: new Date(awal.getTime() + 25 * 3_600_000), paksa: true });
	cek('paksa mengirim walau belum 1 hari', paksa[0]?.ok === true, paksa[0]?.alasan);
	cek('paksa menambah outbox', outbox().length === 3, outbox().length);

	// Dihitung dari kiriman SUKSES TERAKHIR (paksa tadi di +25 jam), bukan dari awal.
	const belum = await xlsx.kirimXlsxSemua({ sekarang: new Date(awal.getTime() + 48 * 3_600_000) });
	cek('23 jam sesudah kiriman terakhir dilewati', belum[0]?.dilewati === true, belum[0]?.alasan);

	const besok = await xlsx.kirimXlsxSemua({ sekarang: new Date(awal.getTime() + 49 * 3_600_000 + 5_000) });
	cek('24 jam sesudah kiriman terakhir mengirim', besok[0]?.ok === true, besok[0]?.alasan);
	cek('total outbox 4', outbox().length === 4, outbox().length);
}

// ---------------------------------------------------------------------------
// 3. Dua buku, satu spreadsheet -> satu berkas
// ---------------------------------------------------------------------------
bagian('3. Dua buku satu spreadsheet');
{
	const setup2 = await baca(aturUsahaTool(OWNER).run({
		data: { nama: 'Kebun Uji', jenis_usaha: 'dagang', saldo_awal: 500_000, baru: true },
	}));
	const usaha2 = setup2.output.usaha_id;
	cek('buku kedua dibuat', setup2.output.ok === true, setup2.output);
	kirimKe(usaha2, 'sheet-uji-1');

	// Pemilik sama, spreadsheet sama: SATU ekspor, SATU baris antrean.
	const sebelum = outbox().length;
	const eksporSebelum = panggilanEkspor;
	const hasil = await xlsx.kirimXlsxSemua({ sekarang: new Date(awal.getTime() + 30 * 24 * 3_600_000), paksa: true });
	cek('dua buku pemilik sama: dua hasil', hasil.filter((h) => h.ok).length === 2, hasil.length);
	cek('dua buku pemilik sama: satu ekspor', panggilanEkspor - eksporSebelum === 1, panggilanEkspor - eksporSebelum);
	cek('dua buku pemilik sama: satu baris antrean', outbox().length - sebelum === 1, outbox().length - sebelum);

	// Pemilik berbeda, spreadsheet sama: tetap SATU ekspor, dua baris.
	koneksiBuku().prepare('UPDATE usaha SET pemilik_jid = ? WHERE id = ?').run(LAIN, usaha2);
	const sebelum2 = outbox().length;
	const eksporSebelum2 = panggilanEkspor;
	const hasil2 = await xlsx.kirimXlsxSemua({ sekarang: new Date(awal.getTime() + 40 * 24 * 3_600_000), paksa: true });
	cek('dua pemilik: satu ekspor', panggilanEkspor - eksporSebelum2 === 1, panggilanEkspor - eksporSebelum2);
	cek('dua pemilik: dua baris antrean', outbox().length - sebelum2 === 2, outbox().length - sebelum2);
	cek(
		'tujuan berbeda per pemilik',
		new Set(outbox().slice(sebelum2).map((b) => b.tujuan)).size === 2,
		outbox().slice(sebelum2).map((b) => b.tujuan),
	);
	cek('hasil menyebut dua buku', hasil2.filter((h) => h.ok).length === 2, hasil2.length);
}

// ---------------------------------------------------------------------------
// 4. Keadaan dilewati
// ---------------------------------------------------------------------------
bagian('4. Keadaan dilewati');
{
	process.env.BUKU_SHEETS = 'false';
	const mati = await xlsx.kirimXlsxSemua({ sekarang: new Date() });
	cek('BUKU_SHEETS mati -> kosong', mati.length === 0, mati.length);
	process.env.BUKU_SHEETS = 'true';

	const setup3 = await baca(aturUsahaTool(OWNER).run({
		data: { nama: 'Buku Tanpa Sheet', jenis_usaha: 'jasa', baru: true },
	}));
	const usaha3 = setup3.output.usaha_id;
	const hasil = await xlsx.kirimXlsxSemua({ sekarang: new Date(awal.getTime() + 50 * 24 * 3_600_000), paksa: true });
	const h3 = hasil.find((h) => h.usaha_id === usaha3);
	cek('buku tanpa spreadsheet dilewati', h3?.dilewati === true, h3?.alasan);
	cek('alasan belum_ada_sheet', h3?.alasan === 'belum_ada_sheet', h3?.alasan);
}

// ---------------------------------------------------------------------------
// 5. Galat Google tidak crash
// ---------------------------------------------------------------------------
bagian('5. Galat Google');
{
	const sebelum = outbox().length;
	modeGagal = '404';
	const hasil = await xlsx.kirimXlsxSemua({ sekarang: new Date(awal.getTime() + 60 * 24 * 3_600_000), paksa: true });
	const h = hasil.find((x) => x.usaha_id === usahaId);
	cek('galat jadi ok=false', h?.ok === false, h?.ok);
	cek('kode tidak_ditemukan', h?.kode === 'tidak_ditemukan', h?.kode);
	cek('tidak ada outbox baru saat gagal', outbox().length === sebelum, outbox().length);

	modeGagal = 'kosong';
	const kosong = await xlsx.kirimXlsxSemua({ sekarang: new Date(awal.getTime() + 61 * 24 * 3_600_000), paksa: true });
	const hk = kosong.find((x) => x.usaha_id === usahaId);
	cek('berkas kosong ditolak', hk?.ok === false && hk?.kode === 'galat_google', hk?.kode);
	modeGagal = null;
}

// ---------------------------------------------------------------------------
// 6. Penjadwal
// ---------------------------------------------------------------------------
bagian('6. Penjadwal per jam');
{
	const ditandai = [];
	const opsi = {
		sudahJalan: (k) => ditandai.includes(k),
		tandai: (k) => ditandai.push(k),
	};
	const jam6 = new Date('2026-12-13T06:00:00+07:00');

	const bukanSlot = await jadwalSheets.periksaJadwalXlsx(new Date('2026-12-13T06:20:00+07:00'), opsi);
	cek('menit 20 dilewati', bukanSlot.jalan === false, bukanSlot.alasan);
	cek('menit 20 tidak menandai', ditandai.length === 0, ditandai.length);

	const jalan = await jadwalSheets.periksaJadwalXlsx(jam6, opsi);
	cek('menit 0 dijalankan', jalan.jalan === true, jalan.alasan);
	cek('kunci ditandai sekali', ditandai.length === 1, ditandai);
	cek('kunci berisi tanggal+jam', /^sheets-xlsx:\d{4}-\d{2}-\d{2}-6$/.test(ditandai[0]), ditandai[0]);

	const ulang = await jadwalSheets.periksaJadwalXlsx(jam6, opsi);
	cek('jam yang sama tidak dobel', ulang.jalan === false && ulang.alasan === 'sudah jalan di jam ini', ulang.alasan);

	const jam7 = await jadwalSheets.periksaJadwalXlsx(new Date('2026-12-13T07:00:00+07:00'), opsi);
	cek('jam berikutnya jalan lagi', jam7.jalan === true, jam7.alasan);

	const boot = await jadwalSheets.periksaJadwalXlsx(new Date('2026-12-13T07:30:00+07:00'), {
		...opsi,
		awal: true,
	});
	cek('saat boot tetap menghormati kunci', boot.jalan === false, boot.alasan);

	process.env.BUKU_SHEETS = 'false';
	const mati = await jadwalSheets.periksaJadwalXlsx(jam6, opsi);
	cek('BUKU_SHEETS mati -> tidak jalan', mati.jalan === false && mati.alasan === 'BUKU_SHEETS mati', mati.alasan);
	process.env.BUKU_SHEETS = 'true';
}

// ---------------------------------------------------------------------------
// 7. Env jarak hari + MIME
// ---------------------------------------------------------------------------
bagian('7. Env dan MIME');
{
	cek('bawaan 1 hari (sehari sekali)', xlsx.setiapHariXlsx() === 1, xlsx.setiapHariXlsx());
	process.env.BACKUP_XLSX_HARI = '5';
	cek('nilai sah dibaca', xlsx.setiapHariXlsx() === 5, xlsx.setiapHariXlsx());
	process.env.BACKUP_XLSX_HARI = '0';
	cek('0 tidak sah -> 1', xlsx.setiapHariXlsx() === 1, xlsx.setiapHariXlsx());
	process.env.BACKUP_XLSX_HARI = '31';
	cek('31 tidak sah -> 1', xlsx.setiapHariXlsx() === 1, xlsx.setiapHariXlsx());
	process.env.BACKUP_XLSX_HARI = 'abc';
	cek('bukan angka -> 1', xlsx.setiapHariXlsx() === 1, xlsx.setiapHariXlsx());
	delete process.env.BACKUP_XLSX_HARI;
	cek('MIME_XLSX diekspor', google.MIME_XLSX === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

// ---------------------------------------------------------------------------
// 8. Retensi berkas .xlsx
// ---------------------------------------------------------------------------
bagian('8. Retensi berkas .xlsx');
{
	const dir = resolve('data/ekspor', String(usahaId));
	mkdirSync(dir, { recursive: true });
	// 12 berkas lama tiruan; satu berkas lain (ekspor laporan) tidak boleh ikut.
	for (let i = 0; i < 12; i += 1) {
		writeFileSync(resolve(dir, `Pembukuan-Lama-${i}.xlsx`), 'x');
	}
	writeFileSync(resolve(dir, 'Rekap-Harian_2026-11-15.xlsx'), 'jangan dihapus');

	process.env.BACKUP_SIMPAN_XLSX = '3';
	const hasil = await xlsx.kirimXlsxSemua({ sekarang: new Date(awal.getTime() + 70 * 24 * 3_600_000), paksa: true });
	cek('kiriman sukses sebelum retensi', hasil.some((h) => h.ok), hasil.map((h) => h.alasan ?? 'ok'));
	const sisa = readdirSync(dir).filter((n) => /^Pembukuan-.+\.xlsx$/.test(n));
	cek('retensi menyisakan 3 berkas', sisa.length === 3, sisa);
	cek('ekspor laporan lain tidak dihapus', existsSync(resolve(dir, 'Rekap-Harian_2026-11-15.xlsx')));
	delete process.env.BACKUP_SIMPAN_XLSX;

	cek('bawaan simpan 8', xlsx.simpanXlsx() === 8, xlsx.simpanXlsx());
	process.env.BACKUP_SIMPAN_XLSX = '1';
	cek('1 tidak sah -> 8', xlsx.simpanXlsx() === 8, xlsx.simpanXlsx());
	delete process.env.BACKUP_SIMPAN_XLSX;
}

// ---------------------------------------------------------------------------
// Bersih
// ---------------------------------------------------------------------------
tutupBukuDb();
try {
	const { closeMemori } = await import('../src/memori.ts');
	closeMemori();
} catch {
	// Sudah tertutup.
}
if (penandaLama === null) rmSync(JALUR_PENANDA, { force: true });
else writeFileSync(JALUR_PENANDA, penandaLama, 'utf8');

console.log(`\n${lulus} LULUS / ${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

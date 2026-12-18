// Uji desain baru tab `Daftar` (2026-12-14), TANPA jaringan.
//
// Jalankan dari sandbox/: node test/uji-sheets-daftar.mjs
//
// Latar belakang: pemilik melaporkan tab `Daftar` hanya memuat buku 3, 5, 6
// padahal tab `_data#7` ada. Diagnosis: `Daftar` disusun dari berkas lokal
// `data/sheets.json`, jadi penanda yang hilang membuat buku lenyap dari daftar
// walau tabnya utuh. Pemulihan pun hanya percaya `Daftar`, sehingga buku yang
// tidak terdaftar tidak pernah kembali.
//
// Yang dibuktikan di sini:
//   1. `Daftar` TIDAK PERNAH mengecil walau penanda lokal hilang.
//   2. `Daftar` boleh dihapus pemilik dan dibangun ulang dari tab.
//   3. Buku tanpa `Status#N` tampil `tanpa_status`, bukan hilang dari daftar.
//   4. Buku yang sudah dihapus dari database tampil `yatim`.
//   5. `arsipkan_yatim` mengubah nama tab (dan wajib konfirmasi).
//   6. `pulihkan_yatim` menghidupkan buku dari tabnya (dan wajib konfirmasi).
//   7. Spreadsheet yang hilang TIDAK diganti diam-diam dengan yang baru.
//   8. `lupakan_spreadsheet` wajib konfirmasi dan mencocokkan id.
//   9. Pemulihan otomatis memakai gabungan Daftar + tab, bukan Daftar saja.
//
// Google ditiru: `globalThis.fetch` diganti penyimpanan di memori.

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

import { copyFileSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const AKAR = resolve('data/uji-sheets-daftar');
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });

// Penanda Sheets disimpan di `resolve(process.cwd(), 'data', 'sheets.json')`.
// Uji ini pindah ke folder sendiri supaya tidak mengotori data/ milik sandbox.
const KERJA = resolve(AKAR, 'kerja');
mkdirSync(KERJA, { recursive: true });
process.chdir(KERJA);

process.env.BUKU_DB = resolve(AKAR, 'pembukuan.db');
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_SHEETS = 'true';
process.env.BUKU_SHEETS_MENIT = '15';
process.env.WA_DEV_NUMBER = '628111222333';

const { generateKeyPairSync } = await import('node:crypto');
const KUNCI = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
	type: 'pkcs8',
	format: 'pem',
});
process.env.GOOGLE_SA_JSON = JSON.stringify({
	client_email: 'bot@proyek.iam.gserviceaccount.com',
	private_key: String(KUNCI).replace(/\n/g, '\\n'),
	token_uri: 'https://oauth2.googleapis.com/token',
});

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

const sheet = new Map();
let idBerikut = 1;
let buatSpreadsheetBaru = 0;

function json(data, status = 200) {
	return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

function uraiRange(encoded) {
	const teks = decodeURIComponent(encoded);
	const pisah = teks.lastIndexOf('!');
	if (pisah < 0) return { tab: teks, sel: '' };
	return { tab: teks.slice(0, pisah), sel: teks.slice(pisah + 1) };
}

globalThis.fetch = async (url, init = {}) => {
	const u = String(url);
	const metode = (init.method ?? 'GET').toUpperCase();

	if (u.includes('oauth2.googleapis.com/token')) {
		return json({ access_token: 'token-uji', expires_in: 3600 });
	}

	// Drive: bagikan berkas
	if (u.includes('drive/v3/files') && u.includes('/permissions')) return json({});

	if (u.endsWith('/v4/spreadsheets') && metode === 'POST') {
		const body = JSON.parse(String(init.body ?? '{}'));
		const id = `sheet-${idBerikut++}`;
		const tab = new Map();
		for (const s of body.sheets ?? []) tab.set(s.properties.title, []);
		sheet.set(id, { judul: body.properties?.title ?? '', tab });
		buatSpreadsheetBaru += 1;
		return json({
			spreadsheetId: id,
			spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${id}/edit`,
			properties: { title: body.properties?.title },
			sheets: [...tab.keys()].map((t) => ({ properties: { title: t } })),
		});
	}

	if (/\/v4\/spreadsheets\/[^/]+(\?|$)/.test(u) && metode === 'GET') {
		const id = /\/v4\/spreadsheets\/([^/?]+)/.exec(u)?.[1];
		const s = sheet.get(id);
		if (!s) return json({ error: { message: 'Requested entity was not found.' } }, 404);
		return json({
			spreadsheetId: id,
			spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${id}/edit`,
			properties: { title: s.judul },
			sheets: [...s.tab.keys()].map((t, i) => ({ properties: { sheetId: i, title: t } })),
		});
	}

	if (u.includes(':batchUpdate')) {
		const id = /\/v4\/spreadsheets\/([^/]+):batchUpdate/.exec(u)?.[1];
		const s = sheet.get(id);
		const body = JSON.parse(String(init.body ?? '{}'));
		for (const r of body.requests ?? []) {
			const judul = r.addSheet?.properties?.title;
			if (judul && !s.tab.has(judul)) s.tab.set(judul, []);
			const ganti = r.updateSheetProperties;
			if (ganti) {
				const urut = [...s.tab.keys()];
				const dari = urut[Number(ganti.properties?.sheetId)];
				const ke = ganti.properties?.title;
				if (dari !== undefined && ke && !s.tab.has(ke)) {
					const isi = s.tab.get(dari) ?? [];
					s.tab.delete(dari);
					s.tab.set(ke, isi);
				}
			}
		}
		return json({});
	}

	// Tiruan ini SENGAJA ketat: Google asli menolak menulis/menghapus isi tab
	// yang tidak ada dengan 400 "Unable to parse range". Versi longgar
	// sebelumnya justru MEMBUAT tab diam-diam, sehingga bug nyata "Daftar yang
	// dihapus pemilik tidak pernah dibuat ulang" lolos dari uji ini
	// (ditemukan 2026-12-14). Jangan dilonggarkan lagi.
	const tidakAda = (tab) =>
		json({ error: { code: 400, message: `Unable to parse range: ${tab}!A1` } }, 400);

	if (u.includes(':clear')) {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^:]+):clear/.exec(u)?.[1] ?? '');
		const s = sheet.get(id);
		if (!s?.tab.has(tab)) return tidakAda(tab);
		s.tab.set(tab, []);
		return json({});
	}

	if (u.includes(':append')) {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^:]+):append/.exec(u)?.[1] ?? '');
		const body = JSON.parse(String(init.body ?? '{}'));
		const s = sheet.get(id);
		if (!s?.tab.has(tab)) return tidakAda(tab);
		s.tab.set(tab, [...(s.tab.get(tab) ?? []), ...(body.values ?? [])]);
		return json({});
	}

	if (u.includes('/values/') && metode === 'PUT') {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^/?]+)/.exec(u)?.[1] ?? '');
		const body = JSON.parse(String(init.body ?? '{}'));
		const s = sheet.get(id);
		if (!s?.tab.has(tab)) return tidakAda(tab);
		s.tab.set(tab, body.values ?? []);
		return json({});
	}

	if (u.includes('/values/') && metode === 'GET') {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^/?]+)/.exec(u)?.[1] ?? '');
		const s = sheet.get(id);
		if (!s) return json({ error: { message: 'not found' } }, 404);
		if (!s.tab.has(tab)) return tidakAda(tab);
		return json({ values: s.tab.get(tab) ?? [] });
	}

	return json({ error: { message: `tidak ditiru: ${metode} ${u}` } }, 500);
};

// ---------------------------------------------------------------------------
// Impor modul SETELAH fetch tiruan terpasang
// ---------------------------------------------------------------------------

const { aturUsahaTool, catatTransaksiTool } = await import('../src/tools/buku.ts');
const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const sinkron = await import('../src/buku/sheets/sinkron.ts');
const daftarMod = await import('../src/buku/sheets/daftar.ts');
const rapikan = await import('../src/buku/sheets/rapikan.ts');
const penanda = await import('../src/buku/sheets/penanda.ts');
const google = await import('../src/buku/sheets/google.ts');

const OWNER = '628111222333@s.whatsapp.net';
const j = (tool, data = {}) => baca(tool.run({ data }));

function bacaTabSheet(sheetId, tab) {
	return sheet.get(sheetId)?.tab.get(tab) ?? [];
}
function daftarSheet(sheetId) {
	const baris = bacaTabSheet(sheetId, 'Daftar');
	return baris.slice(1).map((r) => ({
		usaha_id: Number(r[0]),
		nama: String(r[1] ?? ''),
		keadaan: String(r[4] ?? ''),
		tab_data: String(r[7] ?? ''),
	}));
}

// ---------------------------------------------------------------------------
bagian('1. Siapkan dua buku + transaksi');
// ---------------------------------------------------------------------------
const b1 = await j(aturUsahaTool(OWNER), { nama: 'Warung Satu', jenis_usaha: 'dagang', saldo_awal: 1_000_000 });
cek('buku 1 dibuat', b1.output.ok === true, b1.output.kode);
const id1 = b1.output.usaha_id;
await j(catatTransaksiTool(OWNER), { jenis: 'masuk', jumlah: 100_000, keterangan: 'jual', kategori: 'Penjualan' });

const b2 = await j(aturUsahaTool(OWNER), { nama: 'Kebun Dua', jenis_usaha: 'jasa', saldo_awal: 500_000, baru: true });
cek('buku 2 dibuat', b2.output.ok === true, b2.output.kode ?? b2.output.alasan);
const id2 = b2.output.usaha_id;
cek('dua buku berbeda id', id1 !== id2, { id1, id2 });

// ---------------------------------------------------------------------------
bagian('2. Sinkron buku 1 lalu buku 2 -> Daftar memuat keduanya');
// ---------------------------------------------------------------------------
const s1 = await sinkron.sinkronUsaha(id1, { paksa: true });
cek('sinkron buku 1 ok', s1.ok === true, s1.kode ?? s1.alasan);
const sheetId = s1.spreadsheet_id;

// Di panel, SEMUA buku berbagi satu spreadsheet lewat BUKU_SHEETS_ID (service
// account biasa tidak punya kuota Drive untuk membuat berkas sendiri). Tanpa
// env ini setiap buku membuat spreadsheet terpisah, dan pengujian "Daftar
// gabungan" tidak menguji apa pun.
process.env.BUKU_SHEETS_ID = sheetId;

const s2 = await sinkron.sinkronUsaha(id2, { paksa: true });
cek('sinkron buku 2 ok', s2.ok === true, s2.kode ?? s2.alasan);
cek('buku 2 menulis ke spreadsheet yang sama', s2.spreadsheet_id === sheetId, {
	b1: sheetId,
	b2: s2.spreadsheet_id,
});

let d = daftarSheet(sheetId);
cek('Daftar memuat 2 buku', d.length === 2, d);
cek('keduanya keadaan lengkap', d.every((x) => x.keadaan === 'lengkap'), d);
cek('_data#1 utuh setelah buku 2 sinkron', bacaTabSheet(sheetId, `_data#${id1}`).length > 1);

// ---------------------------------------------------------------------------
bagian('3. Penanda lokal buku 1 HILANG -> Daftar tidak boleh mengecil');
// ---------------------------------------------------------------------------
// Inilah bug aslinya: `tulisDaftar` lama menyaring lewat penanda, jadi buku
// yang penandanya hilang lenyap dari Daftar padahal tabnya masih ada.
penanda.hapusPenanda(id1, 'id');
penanda.hapusPenanda(id1, 'url');
cek('penanda buku 1 sudah tidak menunjuk spreadsheet', !penanda.bacaPenanda(id1).id);

// Sinkron buku 2 lagi: hanya buku 2 yang "tahu" spreadsheet ini.
const s2b = await sinkron.sinkronUsaha(id2, { paksa: true });
cek('sinkron ulang buku 2 ok', s2b.ok === true, s2b.kode ?? s2b.alasan);

d = daftarSheet(sheetId);
cek('Daftar TETAP memuat 2 buku walau penanda buku 1 hilang', d.length === 2, d);
cek('buku 1 tetap terdaftar', d.some((x) => x.usaha_id === id1), d.map((x) => x.usaha_id));
cek('buku 1 tetap lengkap (dibaca dari Status#N)', d.find((x) => x.usaha_id === id1)?.keadaan === 'lengkap', d);

// ---------------------------------------------------------------------------
bagian('4. Tab Daftar dihapus pemilik -> bangun ulang dari tab');
// ---------------------------------------------------------------------------
sheet.get(sheetId).tab.delete('Daftar');
cek('Daftar benar-benar hilang', !sheet.get(sheetId).tab.has('Daftar'));

const pulihDaftar = await rapikan.bangunUlangDaftar(id2);
cek('bangun_ulang_daftar ok', pulihDaftar.ok === true, pulihDaftar.kode ?? pulihDaftar.alasan);
cek('Daftar kembali dibuat', sheet.get(sheetId).tab.has('Daftar'));
d = daftarSheet(sheetId);
cek('Daftar hasil bangun ulang memuat 2 buku', d.length === 2, d);
cek('nama buku ikut pulih dari Status', d.find((x) => x.usaha_id === id1)?.nama === 'Warung Satu', d);
// Regresi 2026-12-14: dulu `tulisDaftar` gagal diam-diam karena tabnya sudah
// dihapus, tetapi `bangunUlangDaftar` tetap melaporkan ok=true.
cek('Daftar benar-benar punya baris, bukan cuma tab kosong', bacaTabSheet(sheetId, 'Daftar').length === 3);

// ---------------------------------------------------------------------------
bagian('5. Status#2 dihapus -> tampil tanpa_status, bukan hilang');
// ---------------------------------------------------------------------------
sheet.get(sheetId).tab.delete(`Status#${id2}`);
const periksaTanpaStatus = await rapikan.periksaSheets(id2);
cek('buku 2 masih terdeteksi', periksaTanpaStatus.buku.some((b) => b.usaha_id === id2), periksaTanpaStatus.ringkas);
cek(
	'buku 2 ditandai tanpa_status',
	periksaTanpaStatus.buku.find((b) => b.usaha_id === id2)?.keadaan === 'tanpa_status',
	periksaTanpaStatus.buku.find((b) => b.usaha_id === id2)?.keadaan,
);
cek('buku 1 tetap lengkap', periksaTanpaStatus.buku.find((b) => b.usaha_id === id1)?.keadaan === 'lengkap');

// Pulihkan tab Status supaya langkah berikutnya bersih.
await sinkron.sinkronUsaha(id2, { paksa: true });
cek('Status#2 kembali setelah sinkron', sheet.get(sheetId).tab.has(`Status#${id2}`));

// ---------------------------------------------------------------------------
bagian('6. Database hilang -> semua buku tampil yatim');
// ---------------------------------------------------------------------------
// Skenario nyata yang membuat tab `Daftar` penting: server di-reinstall atau
// database terhapus, sedangkan spreadsheet masih utuh. Di sini database
// benar-benar diganti berkas kosong, bukan diedit paksa — jadi yang diuji
// adalah situasi aslinya.
//
// `BUKU_DB` dibaca sekali saat modul dimuat, jadi mengganti env di tengah uji
// tidak berpengaruh. Yang bisa dilakukan: tutup koneksi, ganti berkasnya,
// buka lagi. Isi asli disimpan dulu supaya bisa dikembalikan.
const jalurDb = resolve(AKAR, 'pembukuan.db');
const cadanganDb = resolve(AKAR, 'pembukuan-asli.db');

function dbKosong() {
	tutupBukuDb();
	for (const akhiran of ['', '-wal', '-shm']) rmSync(`${jalurDb}${akhiran}`, { force: true });
	return koneksiBuku();
}

tutupBukuDb();
const salinan = koneksiBuku();
salinan.exec(`VACUUM INTO '${cadanganDb.replace(/'/g, "''")}'`);
tutupBukuDb();

let k = dbKosong();
cek('database baru benar-benar kosong', Number(k.prepare('SELECT COUNT(*) AS n FROM usaha').get().n) === 0);

const periksaYatim = await rapikan.periksaSheets(id1);
cek(
	'kedua buku tampil yatim',
	periksaYatim.buku.filter((b) => b.keadaan === 'yatim').length === 2,
	periksaYatim.buku.map((b) => `${b.usaha_id}:${b.keadaan}`),
);
cek('catatan menyebut buku yatim', periksaYatim.catatan.some((c) => /yatim/i.test(c)), periksaYatim.catatan);
cek(
	'nama buku tetap terbaca dari Status#N',
	periksaYatim.buku.find((b) => b.usaha_id === id1)?.nama === 'Warung Satu',
	periksaYatim.buku.find((b) => b.usaha_id === id1)?.nama,
);

// ---------------------------------------------------------------------------
bagian('7. pulihkan_yatim menghidupkan buku dari tabnya');
// ---------------------------------------------------------------------------
const pulihTanpaKonfirmasi = await rapikan.pulihkanYatim(id1, {});
cek('pulihkan_yatim tanpa konfirmasi ditolak', pulihTanpaKonfirmasi.kode === 'perlu_konfirmasi', pulihTanpaKonfirmasi.kode);
cek('tanpa konfirmasi buku belum kembali', Number(k.prepare('SELECT COUNT(*) AS n FROM usaha').get().n) === 0);

const pulih = await rapikan.pulihkanYatim(id1, { konfirmasi: true });
cek('pulihkan_yatim ok', pulih.ok === true, pulih.dilewati);
cek('kedua buku kembali ada di database', Number(k.prepare('SELECT COUNT(*) AS n FROM usaha').get().n) === 2, {
	dipulihkan: pulih.dipulihkan,
});
const jurnal2 = k.prepare('SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ?').get(id2).n;
cek('jurnal buku 2 ikut kembali', Number(jurnal2) > 0, jurnal2);

// ---------------------------------------------------------------------------
bagian('8. arsipkan_yatim wajib konfirmasi, isi tab tidak dihapus');
// ---------------------------------------------------------------------------
// Database dikosongkan lagi supaya buku 2 kembali yatim, lalu diarsipkan.
k = dbKosong();
cek('database kosong lagi', Number(k.prepare('SELECT COUNT(*) AS n FROM usaha').get().n) === 0);

const tanpaKonfirmasi = await rapikan.arsipkanYatim(id1, {});
cek('tanpa konfirmasi ditolak', tanpaKonfirmasi.ok === false && tanpaKonfirmasi.kode === 'perlu_konfirmasi', tanpaKonfirmasi.kode);
cek('tab belum berubah', sheet.get(sheetId).tab.has(`_data#${id2}`));

const arsip = await rapikan.arsipkanYatim(id1, { konfirmasi: true, usaha_ids: [id2] });
cek('dengan konfirmasi berhasil', arsip.ok === true, arsip.gagal);
cek('tab _data#2 berganti nama jadi arsip__data#2', sheet.get(sheetId).tab.has(`arsip__data#${id2}`), [
	...sheet.get(sheetId).tab.keys(),
]);
cek('isi tab arsip tidak dihapus', bacaTabSheet(sheetId, `arsip__data#${id2}`).length > 1);
cek('buku 1 tidak ikut diarsipkan', sheet.get(sheetId).tab.has(`_data#${id1}`));

const periksaArsip = await rapikan.periksaSheets(id1);
cek(
	'buku 2 kini berkeadaan arsip',
	periksaArsip.buku.find((b) => b.usaha_id === id2)?.keadaan === 'arsip',
	periksaArsip.buku.map((b) => `${b.usaha_id}:${b.keadaan}`),
);

// Kembalikan database asli supaya langkah berikutnya berjalan seperti semula.
tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) rmSync(`${jalurDb}${akhiran}`, { force: true });
copyFileSync(cadanganDb, jalurDb);
k = koneksiBuku();
cek('database asli kembali berisi', Number(k.prepare('SELECT COUNT(*) AS n FROM usaha').get().n) === 2);
penanda.simpanPenanda(id1, { id: sheetId, url: `https://docs.google.com/spreadsheets/d/${sheetId}/edit` });

// ---------------------------------------------------------------------------
bagian('9. Spreadsheet hilang TIDAK diganti diam-diam');
// ---------------------------------------------------------------------------
// `sinkronUsaha` tidak melempar galat: ia mengembalikan `{ok:false, kode}`.
// Cabang A: ID berasal dari BUKU_SHEETS_ID (jalur panel).
const sebelumBuat = buatSpreadsheetBaru;
sheet.delete(sheetId); // berkas dihapus dari Drive
const hilangA = await sinkron.sinkronUsaha(id1, { paksa: true });
cek('sinkron gagal dengan kode spreadsheet_hilang', hilangA.ok === false && hilangA.kode === 'spreadsheet_hilang', hilangA.kode);
cek('TIDAK ada spreadsheet baru dibuat', buatSpreadsheetBaru === sebelumBuat, {
	sebelum: sebelumBuat,
	sesudah: buatSpreadsheetBaru,
});
cek('pesan menyebut BUKU_SHEETS_ID', /BUKU_SHEETS_ID/.test(hilangA.alasan ?? ''), (hilangA.alasan ?? '').slice(0, 160));

// Cabang B: ID berasal dari penanda lokal (tanpa BUKU_SHEETS_ID).
delete process.env.BUKU_SHEETS_ID;
sheet.delete(sheetId);
const hilangB = await sinkron.sinkronUsaha(id1, { paksa: true });
cek('tanpa env: gagal spreadsheet_hilang juga', hilangB.ok === false && hilangB.kode === 'spreadsheet_hilang', hilangB.kode);
cek('tanpa env: TIDAK membuat spreadsheet baru', buatSpreadsheetBaru === sebelumBuat, buatSpreadsheetBaru);
cek('tanpa env: pesan menyebut rapikan_sheets', /rapikan_sheets/.test(hilangB.alasan ?? ''), (hilangB.alasan ?? '').slice(0, 160));
cek('penanda TIDAK dihapus otomatis', penanda.bacaPenanda(id1).id === sheetId, penanda.bacaPenanda(id1).id);

// ---------------------------------------------------------------------------
bagian('10. lupakan_spreadsheet wajib konfirmasi + cocok id');
// ---------------------------------------------------------------------------
const lupaTanpa = rapikan.lupakanSpreadsheet(id1, {});
cek('tanpa konfirmasi ditolak', lupaTanpa.kode === 'perlu_konfirmasi', lupaTanpa.kode);
cek('penanda masih ada', penanda.bacaPenanda(id1).id === sheetId);

const lupaSalahId = rapikan.lupakanSpreadsheet(id1, { konfirmasi: true, harap_id: 'id-yang-salah' });
cek('id tidak cocok ditolak', lupaSalahId.kode === 'id_tidak_cocok', lupaSalahId.kode);
cek('penanda masih ada setelah id salah', penanda.bacaPenanda(id1).id === sheetId);

const lupa = rapikan.lupakanSpreadsheet(id1, { konfirmasi: true, harap_id: sheetId });
cek('lupakan_spreadsheet ok dengan id yang benar', lupa.ok === true, lupa.kode);
cek('penanda terhapus', !penanda.bacaPenanda(id1).id);

// Setelah penanda hilang, sinkron boleh membuat spreadsheet baru — tetapi hanya
// karena memang tidak ada tujuan lain, bukan karena ID rusak.
const s3 = await sinkron.sinkronUsaha(id1, { paksa: true });
cek('sinkron setelah lupakan membuat spreadsheet baru', s3.ok === true && s3.spreadsheet_id !== sheetId, {
	ok: s3.ok,
	id: s3.spreadsheet_id,
});

// ---------------------------------------------------------------------------
bagian('11. gabungDaftar: Daftar + tab, bukan Daftar saja');
// ---------------------------------------------------------------------------
const dariTab = daftarMod.daftarDariTab(['Daftar', '_data#4', '_data#9', 'Status#5', 'Buku#5']);
cek('daftarDariTab mengenali _data#4', dariTab.some((b) => b.usaha_id === 4), dariTab.map((b) => b.usaha_id));
cek('daftarDariTab mengenali Status#5', dariTab.some((b) => b.usaha_id === 5), dariTab.map((b) => b.usaha_id));
cek('daftarDariTab mengenali _data#9', dariTab.some((b) => b.usaha_id === 9), dariTab.map((b) => b.usaha_id));
cek('daftarDariTab tidak menganggap Daftar sebagai buku', dariTab.every((b) => b.usaha_id !== 0));

const gabung = daftarMod.gabungDaftar(
	[
		{ usaha_id: 3, nama: 'Tiga', pemilik_jid: OWNER, tipe_buku: 'usaha', terakhir: '', keadaan: 'lengkap', tab_data: '_data#3', jumlah_jurnal: 4 },
	],
	daftarMod.daftarDariTab(['_data#7']),
	[3],
);
cek('gabungan memuat buku 3 (dari Daftar)', gabung.some((b) => b.usaha_id === 3), gabung.map((b) => b.usaha_id));
cek('gabungan memuat buku 7 (hanya ada di tab)', gabung.some((b) => b.usaha_id === 7), gabung.map((b) => b.usaha_id));
cek(
	'buku 7 ditandai yatim (tidak ada di database)',
	gabung.find((b) => b.usaha_id === 7)?.keadaan === 'yatim',
	gabung.find((b) => b.usaha_id === 7),
);

// ---------------------------------------------------------------------------
bagian('12. Berkas penanda tidak mengubah sidik data');
// ---------------------------------------------------------------------------
const jalurPenanda = penanda.jalurPenanda();
cek('penanda berada di data/sheets.json', jalurPenanda.endsWith('sheets.json'), jalurPenanda);
cek('penanda terbaca sebagai JSON', existsSync(jalurPenanda) ? Boolean(JSON.parse(readFileSync(jalurPenanda, 'utf8'))) : false);

tutupBukuDb();
console.log(`\n${lulus} cek lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);

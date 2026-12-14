// Bukti jalur yang SEBENARNYA dipakai di panel: database pembukuan kosong +
// BUKU_SHEETS_AUTO_PULIH=true + BUKU_SHEETS_ID -> autoPulihSheets() saat boot
// mengisi database dari spreadsheet dummy.
//
// Jalankan dari sandbox/: node cek-dummy-auto-pulih.mjs

import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import ExcelJS from 'exceljs';

const AKAR = resolve('..', 'artifacts', 'data-dummy-2026-12-14');
const ASAL = resolve(AKAR, 'pembukuan.db');
const XLSX = resolve(AKAR, 'sheets-dummy-2026-12-14.xlsx');
const UJI = resolve(AKAR, 'uji-auto-pulih');
rmSync(UJI, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(UJI, { recursive: true });

process.env.BUKU_DB = resolve(UJI, 'pembukuan.db'); // KOSONG
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';
process.env.BUKU_SHEETS = 'true';
process.env.BUKU_SHEETS_MENIT = '0';
process.env.BUKU_SHEETS_AUTO_PULIH = 'true';
process.env.BUKU_SHEETS_ID = 'sheet-dummy-uji';
// Pemulihan otomatis hanya untuk PEMILIK yang nomornya WA_DEV_NUMBER. Di sini
// dipakai pemilik buku 1 & 3 (nomor yang sama), jadi buku 2 harus DILEWATI
// dengan alasan "bukan_pemilik" — itu perilaku yang benar, bukan kegagalan.
process.env.WA_DEV_NUMBER = '628119356210';

const { generateKeyPairSync } = await import('node:crypto');
const kunci = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
	type: 'pkcs8',
	format: 'pem',
});
process.env.GOOGLE_SA_JSON = JSON.stringify({
	client_email: 'bot@proyek.iam.gserviceaccount.com',
	private_key: String(kunci).replace(/\n/g, '\\n'),
	token_uri: 'https://oauth2.googleapis.com/token',
});

let lulus = 0;
let gagal = 0;
function cek(nama, syarat, rincian) {
	if (syarat) lulus += 1;
	else gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}

// Muat .xlsx jadi peta tab
const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(XLSX);
const tab = new Map();
for (const ws of wb.worksheets) {
	const baris = [];
	ws.eachRow({ includeEmpty: false }, (row) => {
		const nilai = [];
		row.eachCell({ includeEmpty: true }, (c, i) => {
			nilai[i - 1] = c.value === null || c.value === undefined ? '' : c.value;
		});
		baris.push(nilai);
	});
	tab.set(ws.name, baris);
}

globalThis.fetch = async (url, init = {}) => {
	const u = String(url);
	const metode = (init.method ?? 'GET').toUpperCase();
	const balas = (d, s = 200) =>
		new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });
	if (u.includes('oauth2.googleapis.com/token')) return balas({ access_token: 't', expires_in: 3600 });
	const id = /\/v4\/spreadsheets\/([^/?]+)/.exec(u)?.[1];
	if (/\/v4\/spreadsheets\/[^/]+(\?|$)/.test(u) && metode === 'GET') {
		return balas({
			spreadsheetId: id,
			spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${id}/edit`,
			properties: { title: 'Dummy' },
			sheets: [...tab.keys()].map((t, i) => ({ properties: { sheetId: i, title: t } })),
		});
	}
	if (u.includes('/values/') && metode === 'GET') {
		const teks = decodeURIComponent(/\/values\/([^/?]+)/.exec(u)?.[1] ?? '');
		const nama = teks.slice(0, teks.lastIndexOf('!'));
		return balas({ values: tab.get(nama) ?? [] });
	}
	if (u.includes('googleapis.com/drive/v3/files')) {
		if (u.includes('/permissions')) return balas({});
		if (metode === 'PATCH') return balas({ id });
		if (metode === 'GET') return balas({ files: [] });
		return balas({ id: 'berkas' });
	}
	return balas({ error: { message: `tidak ditiru: ${metode} ${u}` } }, 500);
};

const auto = await import('./src/buku/sheets/auto-pulih.ts');
const pulih = await import('./src/buku/sheets/pulihkan.ts');
const { tutupBukuDb } = await import('./src/buku/db.ts');

cek('autoPulihAktif() benar', auto.autoPulihAktif() === true);

const r = await auto.autoPulihSheets();
console.log(`\nautoPulihSheets -> ${JSON.stringify({ ok: r.ok, kode: r.kode, usaha_ids: r.usaha_ids, dilewati: r.dilewati })}`);
cek('pemulihan otomatis berhasil', r.ok === true, r.kode ?? r.alasan);
cek('buku milik dev ikut (1 dan 3)', JSON.stringify(r.usaha_ids) === '[1,3]', r.usaha_ids);
cek(
	'buku milik nomor lain DILEWATI, bukan menggagalkan semua',
	r.dilewati?.length === 1 && r.dilewati[0].usaha_id === 2 && r.dilewati[0].kode === 'bukan_pemilik',
	r.dilewati,
);

if (r.ok) {
	const jalurStaging = resolve(pulih.akarRestoreSheets(), r.stamp, 'pembukuan.db');
	cek('database staging ada', existsSync(jalurStaging));
	cek('rencana.json ditulis', existsSync(resolve(pulih.akarRestoreSheets(), 'rencana.json')));

	// Bandingkan hanya buku yang dipulihkan (1 dan 3).
	const asal = new DatabaseSync(ASAL, { readOnly: true });
	const hasil = new DatabaseSync(jalurStaging, { readOnly: true });
	const hitung = (k, t, filter) =>
		Number(k.prepare(`SELECT COUNT(*) n FROM ${t} ${filter ?? ''}`).get().n);

	cek('usaha 1 & 3 dipulihkan', hitung(hasil, 'usaha') === 2, hitung(hasil, 'usaha'));
	cek('buku 2 TIDAK ada di DB pulih', hitung(hasil, 'usaha', 'WHERE id = 2') === 0);
	for (const t of ['pengguna', 'jurnal', 'karyawan', 'payroll', 'faktur']) {
		const a = hitung(asal, t, 'WHERE usaha_id IN (1,3)');
		const b = hitung(hasil, t);
		cek(`${t} sama (${a})`, a === b, a === b ? undefined : { asal: a, pulih: b });
	}
	// Tabel anak tidak punya usaha_id: disaring lewat induknya.
	for (const [t, kol, induk] of [
		['jurnal_baris', 'jurnal_id', 'jurnal'],
		['absensi', 'karyawan_id', 'karyawan'],
		['pinjaman', 'karyawan_id', 'karyawan'],
	]) {
		const f = `WHERE ${kol} IN (SELECT id FROM ${induk} WHERE usaha_id IN (1,3))`;
		const a = hitung(asal, t, f);
		const b = hitung(hasil, t);
		cek(`${t} sama (${a})`, a === b, a === b ? undefined : { asal: a, pulih: b });
	}
	cek('integritas DB hasil', hasil.prepare('PRAGMA integrity_check').get().integrity_check === 'ok');
	cek('tanpa pelanggaran relasi', hasil.prepare('PRAGMA foreign_key_check').all().length === 0);
	asal.close();
	hasil.close();
}
tutupBukuDb();

console.log(`\n${lulus} LULUS / ${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

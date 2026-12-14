// Bukti bolak-balik: baca .xlsx hasil sinkron, muat ke Google tiruan, lalu
// PULIHKAN ke database kosong dengan kode pemulihan asli. Kalau sidik cocok dan
// jumlah baris tiap tabel sama, isi .xlsx itu benar-benar sah untuk diimpor.
//
// Jalankan dari sandbox/: node cek-dummy-pulih.mjs

import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import ExcelJS from 'exceljs';

const AKAR = resolve('..', 'artifacts', 'data-dummy-2026-12-14');
const ASAL = resolve(AKAR, 'pembukuan.db');
const XLSX = resolve(AKAR, 'sheets-dummy-2026-12-14.xlsx');
const UJI = resolve(AKAR, 'uji-pulih');
rmSync(UJI, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(UJI, { recursive: true });

process.env.BUKU_DB = resolve(UJI, 'pembukuan.db'); // database KOSONG
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';
process.env.BUKU_SHEETS = 'true';
process.env.BUKU_SHEETS_MENIT = '0';
process.env.BUKU_SHEETS_ID = 'sheet-dummy-uji';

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

// 1. Baca .xlsx jadi peta tab -> baris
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
console.log(`Tab di .xlsx: ${[...tab.keys()].join(' | ')}\n`);

for (const t of ['Daftar', '_data#1', 'Buku#1', 'Rekap#1', 'Status#1', '_data#2', 'Status#2', '_data#3', 'Status#3']) {
	cek(`tab ${t} ada`, tab.has(t));
}

const daftar = tab.get('Daftar');
cek('Daftar 4 baris (1 kepala + 3 buku)', daftar.length === 4, daftar.length);
cek('kepala Daftar 8 kolom', daftar[0].length === 8, daftar[0]);
for (const r of daftar.slice(1)) {
	cek(`Daftar buku#${r[0]} keadaan lengkap`, r[4] === 'lengkap', { nama: r[1], keadaan: r[4], tab_data: r[7] });
}

for (const id of [1, 2, 3]) {
	const st = tab.get(`Status#${id}`);
	const peta = Object.fromEntries(st.slice(1).map((r) => [String(r[0]), r[1]]));
	cek(`Status#${id} punya sidik`, /^[0-9a-f]{64}$/.test(String(peta.sidik)), String(peta.sidik).slice(0, 12));
	cek(`Status#${id} versi_sheets=3`, String(peta.versi_sheets) === '3', peta.versi_sheets);
	cek(`Status#${id} nama/pemilik/tipe terisi`, Boolean(peta.nama && peta.pemilik_jid && peta.tipe_buku), {
		nama: peta.nama,
		pemilik: peta.pemilik_jid,
		tipe: peta.tipe_buku,
	});
	cek(`Status#${id} spreadsheet_id terisi`, peta.spreadsheet_id === 'sheet-dummy-uji', peta.spreadsheet_id);
}

// 2. Google tiruan dari isi .xlsx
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

const pulih = await import('./src/buku/sheets/pulihkan.ts');
const { tutupBukuDb } = await import('./src/buku/db.ts');

// 3. Pulihkan ke DB kosong
const r = await pulih.terapkanPulihSheet([1, 2, 3], { sheetId: 'sheet-dummy-uji' });
console.log(`\nterapkanPulihSheet -> ok=${r.ok} kode=${r.kode ?? '-'} ${r.alasan ?? ''}`);
cek('pemulihan diterima', r.ok === true, r.kode ?? r.alasan);
if (r.dilewati?.length) console.log(`  dilewati: ${JSON.stringify(r.dilewati)}`);

if (r.ok) {
	console.log(`  buku dipulihkan: ${JSON.stringify(r.usaha_ids ?? [])}`);
	const jalurHasil = resolve(pulih.akarRestoreSheets(), r.stamp, 'pembukuan.db');
	cek('database staging dibuat', existsSync(jalurHasil));
	const asal = new DatabaseSync(ASAL);
	const hasil = new DatabaseSync(jalurHasil);

	let semuaSama = true;
	for (const t of [
		'usaha',
		'pengguna',
		'buku_aktif',
		'akun',
		'kategori',
		'jurnal',
		'jurnal_baris',
		'karyawan',
		'absensi',
		'pinjaman',
		'payroll',
		'payroll_baris',
		'faktur',
		'nomor_urut',
	]) {
		const a = Number(asal.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n);
		const b = Number(hasil.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n);
		const sama = a === b;
		if (!sama) semuaSama = false;
		cek(`jumlah ${t} sama (${a})`, sama, sama ? undefined : { asal: a, pulih: b });
	}
	cek('semua tabel sama jumlahnya', semuaSama);
	cek('integritas DB hasil', hasil.prepare('PRAGMA integrity_check').get().integrity_check === 'ok');
	cek('tidak ada pelanggaran relasi', hasil.prepare('PRAGMA foreign_key_check').all().length === 0);

	const kas = (k) =>
		k
			.prepare(
				`SELECT SUM(CASE WHEN a.is_kas = 1 THEN b.debit - b.kredit ELSE 0 END) n
				 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id`,
			)
			.get().n;
	cek('total saldo kas sama', kas(asal) === kas(hasil), { asal: kas(asal), pulih: kas(hasil) });

	asal.close();
	hasil.close();
}
tutupBukuDb();

console.log(`\n${lulus} LULUS / ${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

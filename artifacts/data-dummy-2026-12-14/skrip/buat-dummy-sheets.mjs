// Membuat spreadsheet hasil sinkron SUNGGUHAN dari data dummy, lalu menulisnya
// ke .xlsx supaya bisa diimpor ke Google Sheets.
//
// Google ditiru (global fetch diganti penyimpanan di memori), tetapi isi tab
// dihasilkan kode sinkron asli: sidik, Status#N, Daftar, _data#N semuanya
// dihitung oleh src/buku/sheets/sinkron.ts. Jadi isi .xlsx ini identik dengan
// yang akan ditulis bot ke Google.
//
// Jalankan dari sandbox/: node buat-dummy-sheets.mjs

import { resolve } from 'node:path';
import ExcelJS from 'exceljs';

const DB = resolve('..', 'artifacts', 'data-dummy-2026-12-14', 'pembukuan.db');
const KELUAR = resolve('..', 'artifacts', 'data-dummy-2026-12-14', 'sheets-dummy-2026-12-14.xlsx');

process.env.BUKU_DB = DB;
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';
process.env.BUKU_SHEETS = 'true';
process.env.BUKU_SHEETS_MENIT = '0';
process.env.BUKU_SHEETS_BAGIKAN = 'pemilik@contoh.id';
// Semua buku berbagi SATU spreadsheet, sama seperti di panel (service account
// biasa tidak punya kuota Drive untuk membuat berkas baru).
const SHEET_ID = 'sheet-dummy-uji';
process.env.BUKU_SHEETS_ID = SHEET_ID;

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

// ---------------------------------------------------------------------------
// Google tiruan
// ---------------------------------------------------------------------------
const sheet = new Map();
sheet.set(SHEET_ID, {
	judul: 'Pembukuan Dummy Uji',
	url: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`,
	tab: new Map(),
});

const json = (d, s = 200) =>
	new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });
function uraiRange(encoded) {
	const teks = decodeURIComponent(encoded ?? '');
	const pisah = teks.lastIndexOf('!');
	if (pisah < 0) return { tab: teks, sel: '' };
	return { tab: teks.slice(0, pisah), sel: teks.slice(pisah + 1) };
}

globalThis.fetch = async (url, init = {}) => {
	const u = String(url);
	const metode = (init.method ?? 'GET').toUpperCase();
	if (u.includes('oauth2.googleapis.com/token')) return json({ access_token: 't', expires_in: 3600 });

	if (u.includes('googleapis.com/drive/v3/files')) {
		if (u.includes('/permissions')) return json({});
		if (metode === 'PATCH') return json({ id: SHEET_ID });
		if (metode === 'GET') return json({ files: [] });
		if (metode === 'POST') return json({ id: 'berkas-1' });
	}

	if (/\/v4\/spreadsheets\/[^/]+(\?|$)/.test(u) && metode === 'GET') {
		const id = /\/v4\/spreadsheets\/([^/?]+)/.exec(u)?.[1];
		const s = sheet.get(id);
		if (!s) return json({ error: { message: 'not found' } }, 404);
		return json({
			spreadsheetId: id,
			spreadsheetUrl: s.url,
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

	if (u.includes(':clear')) {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^:]+):clear/.exec(u)?.[1]);
		sheet.get(id)?.tab.set(tab, []);
		return json({});
	}

	if (u.includes(':append')) {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^:]+):append/.exec(u)?.[1]);
		const body = JSON.parse(String(init.body ?? '{}'));
		const s = sheet.get(id);
		s.tab.set(tab, [...(s.tab.get(tab) ?? []), ...(body.values ?? [])]);
		return json({});
	}

	if (u.includes('/values/') && metode === 'PUT') {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^/?]+)/.exec(u)?.[1]);
		const body = JSON.parse(String(init.body ?? '{}'));
		sheet.get(id)?.tab.set(tab, body.values ?? []);
		return json({});
	}

	if (u.includes('/values/') && metode === 'GET') {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^/?]+)/.exec(u)?.[1]);
		const s = sheet.get(id);
		if (!s) return json({ error: { message: 'not found' } }, 404);
		return json({ values: s.tab.get(tab) ?? [] });
	}

	return json({ error: { message: `tidak ditiru: ${metode} ${u}` } }, 500);
};

// ---------------------------------------------------------------------------
// Sinkron asli
// ---------------------------------------------------------------------------
const sinkron = await import('./src/buku/sheets/sinkron.ts');
const { tutupBukuDb } = await import('./src/buku/db.ts');

const hasil = await sinkron.sinkronSemua({ paksa: true });
for (const h of hasil) {
	console.log(
		h.ok
			? `OK   buku#${h.usaha_id}: ${h.baris_data} baris data, ${h.baris_buku} baris buku, sidik ${String(h.sidik).slice(0, 16)}...`
			: `GAGAL buku#${h.usaha_id}: ${h.kode} — ${h.alasan}`,
	);
}
tutupBukuDb();
if (hasil.some((h) => !h.ok)) {
	console.log('Ada sinkron gagal, .xlsx tidak ditulis.');
	process.exit(1);
}

// ---------------------------------------------------------------------------
// Tulis ke .xlsx
// ---------------------------------------------------------------------------
const s = sheet.get(SHEET_ID);
const urutan = [...s.tab.keys()].sort((a, b) => {
	if (a === 'Daftar') return -1;
	if (b === 'Daftar') return 1;
	const ka = /^(_data|Status|Buku|Rekap)#(\d+)$/.exec(a);
	const kb = /^(_data|Status|Buku|Rekap)#(\d+)$/.exec(b);
	if (ka && kb) {
		if (Number(ka[2]) !== Number(kb[2])) return Number(ka[2]) - Number(kb[2]);
		const w = { _data: 0, Status: 1, Buku: 2, Rekap: 3 };
		return w[ka[1]] - w[kb[1]];
	}
	return a.localeCompare(b);
});

const wb = new ExcelJS.Workbook();
wb.creator = 'Data dummy uji';
wb.title = 'Pembukuan dummy untuk uji cermin Sheets';
const WARNA_HEADER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };

console.log(`\nTab: ${urutan.join(' | ')}`);
for (const nama of urutan) {
	const baris = s.tab.get(nama) ?? [];
	const ws = wb.addWorksheet(nama.slice(0, 31));
	const lebar = {};
	for (const r of baris) {
		r.forEach((sel, i) => {
			const panjang = String(sel ?? '').length;
			lebar[i] = Math.min(70, Math.max(lebar[i] ?? 10, Math.min(panjang + 2, 70)));
		});
	}
	ws.columns = Object.keys(lebar)
		.sort((a, b) => Number(a) - Number(b))
		.map((i) => ({ width: Math.max(10, lebar[i]) }));

	for (const [idx, r] of baris.entries()) {
		const row = ws.addRow(r.map((v) => (v === null || v === undefined ? '' : v)));
		if (idx === 0) {
			row.eachCell((c) => {
				c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
				c.fill = WARNA_HEADER;
			});
		}
	}
	if (baris.length > 1) ws.views = [{ state: 'frozen', ySplit: 1 }];
	console.log(`  ${nama.padEnd(14)} ${baris.length} baris`);
}

await wb.xlsx.writeFile(KELUAR);
console.log(`\nOK: ${KELUAR}`);

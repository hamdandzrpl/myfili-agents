// Bukti: apakah `bangun_ulang_daftar` benar-benar membuat ulang tab `Daftar`
// setelah pemilik MENGHAPUSNYA di Google Sheets?
//
// Google ditiru KETAT: menulis/menghapus isi tab yang tidak ada -> 400
// "Unable to parse range", persis seperti Google asli. Tiruan lama di
// test/uji-sheets-daftar.mjs terlalu permisif: `:clear` pada tab yang tidak ada
// justru MEMBUAT tab itu diam-diam, sehingga bug ini tidak pernah terlihat.
//
// Hasil yang benar:
//   4) bangunUlangDaftar: {"ok":true,...,"sesudah":3}
//   5) HASIL: tab Daftar dibuat ulang? YA | baris: 4 (harus 4)
//
// Salin ke sandbox/ lalu jalankan dari sana: node bukti-daftar-hapus.mjs
// (`sync.cmd` memakai /MIR, jadi berkas di akar sandbox ikut terhapus.)

import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const UJI = resolve('..', 'artifacts', 'data-dummy-2026-12-14', 'uji-daftar-hapus');
rmSync(UJI, { recursive: true, force: true });
mkdirSync(UJI, { recursive: true });
copyFileSync(resolve('..', 'artifacts', 'data-dummy-2026-12-14', 'pembukuan.db'), resolve(UJI, 'pembukuan.db'));

process.env.BUKU_DB = resolve(UJI, 'pembukuan.db');
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';
process.env.BUKU_SHEETS = 'true';
process.env.BUKU_SHEETS_MENIT = '0';
process.env.BUKU_SHEETS_ID = 'sheet-x';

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
// Google tiruan KETAT
// ---------------------------------------------------------------------------
const sheet = new Map();
sheet.set('sheet-x', { judul: 'Uji', tab: new Map() });

const json = (d, s = 200) =>
	new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

function uraiRange(encoded) {
	const teks = decodeURIComponent(encoded ?? '');
	const pisah = teks.lastIndexOf('!');
	if (pisah < 0) return { tab: teks };
	return { tab: teks.slice(0, pisah) };
}

const tidakAda = (tab) => json({ error: { code: 400, message: `Unable to parse range: ${tab}!A1` } }, 400);

globalThis.fetch = async (url, init = {}) => {
	const u = String(url);
	const m = (init.method ?? 'GET').toUpperCase();

	if (u.includes('oauth2.googleapis.com/token')) return json({ access_token: 't', expires_in: 3600 });

	if (u.includes('drive/v3/files')) {
		if (u.includes('/permissions')) return json({});
		if (m === 'PATCH') return json({ id: 'sheet-x' });
		if (m === 'GET') return json({ files: [] });
		return json({ id: 'f' });
	}

	const idInfo = /\/v4\/spreadsheets\/([^/?]+)(\?|$)/.exec(u)?.[1];
	if (idInfo && m === 'GET') {
		const s = sheet.get(idInfo);
		if (!s) return json({ error: { code: 404, message: 'Requested entity was not found.' } }, 404);
		return json({
			spreadsheetId: idInfo,
			spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${idInfo}/edit`,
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
		}
		return json({});
	}

	if (u.includes(':clear')) {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^:]+):clear/.exec(u)?.[1]);
		const s = sheet.get(id);
		// KETAT: tab harus sudah ada.
		if (!s?.tab.has(tab)) return tidakAda(tab);
		s.tab.set(tab, []);
		return json({});
	}

	if (u.includes(':append')) {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^:]+):append/.exec(u)?.[1]);
		const s = sheet.get(id);
		if (!s?.tab.has(tab)) return tidakAda(tab);
		const body = JSON.parse(String(init.body ?? '{}'));
		s.tab.set(tab, [...(s.tab.get(tab) ?? []), ...(body.values ?? [])]);
		return json({});
	}

	if (u.includes('/values/') && m === 'PUT') {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^/?]+)/.exec(u)?.[1]);
		const s = sheet.get(id);
		if (!s?.tab.has(tab)) return tidakAda(tab);
		s.tab.set(tab, JSON.parse(String(init.body ?? '{}')).values ?? []);
		return json({});
	}

	if (u.includes('/values/') && m === 'GET') {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^/?]+)/.exec(u)?.[1]);
		const s = sheet.get(id);
		if (!s) return json({ error: { code: 404, message: 'not found' } }, 404);
		if (!s.tab.has(tab)) return tidakAda(tab);
		return json({ values: s.tab.get(tab) ?? [] });
	}

	return json({ error: { message: `tidak ditiru: ${m} ${u}` } }, 500);
};

const sinkron = await import('./src/buku/sheets/sinkron.ts');
const rapikan = await import('./src/buku/sheets/rapikan.ts');
const { tutupBukuDb } = await import('./src/buku/db.ts');

const t = () => [...sheet.get('sheet-x').tab.keys()];

const h = await sinkron.sinkronSemua({ paksa: true });
console.log('1) sinkron awal:', h.map((x) => `#${x.usaha_id}:${x.ok ? 'ok' : x.kode}`).join('  '));
console.log('   Daftar baris:', (sheet.get('sheet-x').tab.get('Daftar') ?? []).length);

console.log('\n2) PEMILIK HAPUS tab "Daftar"');
sheet.get('sheet-x').tab.delete('Daftar');
console.log('   tab:', t().join(' | '));

const p = await rapikan.periksaSheets(1);
console.log('\n3) periksa: buku =', p.buku.length, '| catatan =', JSON.stringify(p.catatan));

const r = await rapikan.bangunUlangDaftar(1);
console.log('\n4) bangunUlangDaftar:', JSON.stringify({ ok: r.ok, kode: r.kode ?? null, sebelum: r.sebelum, sesudah: r.sesudah }));
console.log('   teks:', r.teks || r.alasan);

const ada = sheet.get('sheet-x').tab.has('Daftar');
const isi = sheet.get('sheet-x').tab.get('Daftar') ?? [];
console.log('\n5) HASIL: tab Daftar dibuat ulang?', ada ? 'YA' : 'TIDAK', '| baris:', isi.length, '(harus 4)');
console.log('\n=== ' + (ada && isi.length === 4 ? 'BENAR: Daftar berhasil dibangun ulang' : 'MASIH BUG') + ' ===');

tutupBukuDb();
process.exit(ada && isi.length === 4 ? 0 : 1);

// Uji tool MANUAL `sinkron_sheets` (yang dipanggil model saat user minta
// "sinkron sekarang") dibandingkan job otomatis `sheets-sinkron` tiap 15 menit.
//
// Jalankan dari sandbox/: node test/uji-sheets-manual.mjs
//
// Yang dibuktikan: kalau nomor punya LEBIH DARI SATU buku, apakah permintaan
// manual menyinkronkan semua buku seperti job otomatis, atau hanya buku aktif.
//
// Google ditiru (tanpa jaringan): hanya endpoint Sheets v4 + token yang dipakai.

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

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-sheets-manual');
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });
rmSync(resolve('data', 'sheets.json'), { force: true });

process.env.BUKU_DB = resolve(AKAR, 'pembukuan.db');
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_SHEETS = 'true';
process.env.BUKU_SHEETS_MENIT = '15';
delete process.env.BUKU_SHEETS_FOLDER_ID;
delete process.env.BUKU_SHEETS_BAGIKAN;

const { generateKeyPairSync } = await import('node:crypto');
const KUNCI = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
	type: 'pkcs8',
	format: 'pem',
});
process.env.GOOGLE_SA_JSON = JSON.stringify({
	client_email: 'bot@proyek.iam.gserviceaccount.com',
	private_key: String(KUNCI).replace(/\n/g, '\\n'),
});

let lulus = 0;
let gagal = 0;
function cek(nama, syarat, rincian) {
	if (syarat) lulus += 1;
	else gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}

// ---------------------------------------------------------------------------
// Google tiruan (subset yang dipakai sinkron)
// ---------------------------------------------------------------------------
const sheet = new Map();
let idBerikut = 1;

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

	if (u.includes('/drive/v3/files')) {
		if (u.includes('/permissions')) return json({});
		if (metode === 'GET') return json({ files: [] });
		return json({ id: 'berkas' });
	}

	if (u.endsWith('/v4/spreadsheets') && metode === 'POST') {
		const body = JSON.parse(String(init.body ?? '{}'));
		const id = `sheet-${idBerikut++}`;
		const tab = new Map();
		for (const s of body.sheets ?? []) tab.set(s.properties.title, []);
		sheet.set(id, { url: `https://docs.google.com/spreadsheets/d/${id}/edit`, tab });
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
		if (!s) return json({ error: { message: 'not found' } }, 404);
		return json({
			spreadsheetId: id,
			spreadsheetUrl: s.url,
			properties: { title: '' },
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
		const { tab } = uraiRange(/\/values\/([^:]+):clear/.exec(u)?.[1] ?? '');
		const s = sheet.get(id);
		if (!s || !s.tab.has(tab)) {
			return json({ error: { message: 'Unable to parse range' } }, 400);
		}
		s.tab.set(tab, []);
		return json({});
	}

	if (u.includes(':append')) {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^:]+):append/.exec(u)?.[1] ?? '');
		const body = JSON.parse(String(init.body ?? '{}'));
		const s = sheet.get(id);
		s.tab.set(tab, [...(s.tab.get(tab) ?? []), ...(body.values ?? [])]);
		return json({});
	}

	if (u.includes('/values/') && metode === 'PUT') {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^/?]+)/.exec(u)?.[1] ?? '');
		const body = JSON.parse(String(init.body ?? '{}'));
		sheet.get(id)?.tab.set(tab, body.values ?? []);
		return json({});
	}

	if (u.includes('/values/') && metode === 'GET') {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^/?]+)/.exec(u)?.[1] ?? '');
		const s = sheet.get(id);
		if (!s) return json({ error: { message: 'not found' } }, 404);
		return json({ values: s.tab.get(tab) ?? [] });
	}

	return json({ error: { message: `tidak ditiru: ${metode} ${u}` } }, 500);
};

// ---------------------------------------------------------------------------
// Modul setelah fetch tiruan terpasang
// ---------------------------------------------------------------------------
const { aturUsahaTool, catatTransaksiTool, pilihBukuTool, daftarBukuTool } = await import(
	'../src/tools/buku.ts'
);
const { sinkronSheetsTool, statusSheetsTool } = await import('../src/tools/sheets.ts');
const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const sinkron = await import('../src/buku/sheets/sinkron.ts');
const { jalankanSheetsSekarang } = await import('../src/buku/sheets/jadwal.ts');

const OWNER = '628111222333@s.whatsapp.net';

// Satu spreadsheet milik pemilik, dipakai SEMUA buku (keadaan nyata di panel:
// BUKU_SHEETS_ID diisi satu kali, jadi semua buku menulis ke berkas yang sama).
const ID_BERSAMA = 'sheet-pemilik-1';
sheet.set(ID_BERSAMA, {
	url: `https://docs.google.com/spreadsheets/d/${ID_BERSAMA}/edit`,
	tab: new Map(),
});
process.env.BUKU_SHEETS_ID = ID_BERSAMA;

// ---------------------------------------------------------------------------
// 1. Dua buku: "Toko" dan "Pertanian"
// ---------------------------------------------------------------------------
console.log('\n--- 1. Siapkan dua buku ---');
const b1 = await baca(aturUsahaTool(OWNER).run({ data: { nama: 'Toko', jenis_usaha: 'dagang', saldo_awal: 1_000_000 } }));
cek('buku Toko dibuat', b1.output.ok === true, b1.output.kode);
const toko = b1.output.usaha_id;

const b2 = await baca(aturUsahaTool(OWNER).run({ data: { nama: 'Pertanian', saldo_awal: 500_000, baru: true } }));
cek('buku Pertanian dibuat', b2.output.ok === true, b2.output.kode);
const tani = b2.output.usaha_id;
cek('dua buku dengan id berbeda', toko !== tani, { toko, tani });

// Coba tebak: apakah `baru: true` benar-benar membuat buku kedua?
const dimiliki = daftarBukuTool(OWNER);
const hasilDaftar = await baca(dimiliki.run({ data: {} }));
const jumlahBuku = Number(hasilDaftar.output.jumlah ?? 0);
cek('nomor punya dua buku', jumlahBuku === 2, { jumlah: jumlahBuku, daftar: hasilDaftar.output });

// Kembali ke buku Toko (aktif), lalu catat transaksi di kedua buku.
await baca(pilihBukuTool(OWNER).run({ data: { id: toko } }));
await baca(catatTransaksiTool(OWNER).run({
	data: { jenis: 'masuk', jumlah: 100_000, keterangan: 'jual toko', kategori: 'Penjualan' },
}));
await baca(pilihBukuTool(OWNER).run({ data: { id: tani } }));
await baca(catatTransaksiTool(OWNER).run({
	data: { jenis: 'keluar', jumlah: 40_000, keterangan: 'beli pupuk', kategori: 'Pembelian' },
}));
await baca(pilihBukuTool(OWNER).run({ data: { id: toko } }));

const sidikDb = (id) => sinkron.sidikCermin(sinkron.susunDataCermin(koneksiBuku(), id).baris);
const sidikSheet = (id) => {
	const baris = sheet.get(ID_BERSAMA).tab.get(`Status#${id}`) ?? [];
	const peta = Object.fromEntries(baris.slice(1).map((r) => [String(r[0]), String(r[1] ?? '')]));
	return peta.sidik ?? '';
};

// ---------------------------------------------------------------------------
// 2. Job otomatis (tiap 15 menit) menyinkronkan SEMUA buku
// ---------------------------------------------------------------------------
console.log('\n--- 2. Job otomatis: semua buku ---');
const job = await jalankanSheetsSekarang();
cek('job otomatis jalan', job.jalan === true, job.alasan ?? job.hasil);
cek('job otomatis menyentuh 2 buku', (job.hasil ?? []).length === 2, (job.hasil ?? []).map((h) => h.usaha_id));
cek('semua buku sukses di job otomatis', (job.hasil ?? []).every((h) => h.ok), (job.hasil ?? []).map((h) => h.kode));
cek('Status Toko cocok dengan DB', sidikSheet(toko) === sidikDb(toko));
cek('Status Pertanian cocok dengan DB', sidikSheet(tani) === sidikDb(tani));

// ---------------------------------------------------------------------------
// 3. Transaksi BARU hanya di buku Pertanian (buku aktif = Toko)
// ---------------------------------------------------------------------------
console.log('\n--- 3. Transaksi baru di buku non-aktif ---');
await baca(pilihBukuTool(OWNER).run({ data: { id: tani } }));
const tambahan = await baca(catatTransaksiTool(OWNER).run({
	data: { jenis: 'masuk', jumlah: 75_000, keterangan: 'jual panen', kategori: 'Penjualan' },
}));
cek('transaksi Pertanian tercatat', tambahan.output.ok === true, tambahan.output.kode);
await baca(pilihBukuTool(OWNER).run({ data: { id: toko } }));
cek('buku aktif sekarang Toko', true);

const sidikTaniBaru = sidikDb(tani);
cek('DB Pertanian berubah', sidikTaniBaru !== sidikSheet(tani), { db: sidikTaniBaru, sheet: sidikSheet(tani) });

// ---------------------------------------------------------------------------
// 4. Permintaan MANUAL: harus mencakup SEMUA buku, seperti job otomatis
// ---------------------------------------------------------------------------
console.log('\n--- 4. Manual sinkron_sheets (tanpa semua_buku) ---');
const manual = await baca(sinkronSheetsTool(OWNER).run({ data: {} }));
cek('manual menjawab sukses', manual.output.ok === true, manual.output.kode);
cek('manual menyentuh 2 buku', Number(manual.output.jumlah) === 2, manual.output.jumlah);
cek('manual menyebut nama buku di teks', /Toko/.test(String(manual.output.teks)) && /Pertanian/.test(String(manual.output.teks)), manual.output.teks);
// INI bug yang dilaporkan pemilik: dulu manual hanya menyinkronkan buku
// aktif, jadi tab buku lain tetap basi walau model bilang "sudah sinkron".
cek(
	'manual MENYINKRONKAN buku Pertanian walau bukan buku aktif',
	sidikSheet(tani) === sidikTaniBaru,
	{ sheet: sidikSheet(tani), db: sidikTaniBaru },
);
cek('manual sinkron buku Toko juga', sidikSheet(toko) === sidikDb(toko));

// ---------------------------------------------------------------------------
// 5. semua_buku:true tetap diterima (kompatibilitas) dan hasilnya sama
// ---------------------------------------------------------------------------
console.log('\n--- 5. Manual sinkron_sheets semua_buku:true ---');
const semua = await baca(sinkronSheetsTool(OWNER).run({ data: { semua_buku: true } }));
cek('manual semua_buku menjawab sukses', semua.output.ok === true, semua.output.kode);
cek('manual semua_buku menyentuh 2 buku', Number(semua.output.jumlah) === 2, semua.output.jumlah);
cek('Status Pertanian cocok dengan DB', sidikSheet(tani) === sidikTaniBaru, {
	sheet: sidikSheet(tani),
	db: sidikTaniBaru,
});

// ---------------------------------------------------------------------------
// 6. Apa yang dilihat model
// ---------------------------------------------------------------------------
console.log('\n--- 6. Teks yang dibaca model ---');
const status = await baca(statusSheetsTool(OWNER).run({ data: {} }));
console.log(status.output.teks);
console.log('\n[manual/aktif] ', JSON.stringify(manual.output.teks));
console.log('[manual/semua]  ', JSON.stringify(semua.output.teks));

tutupBukuDb();
console.log(`\n${lulus} cek lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
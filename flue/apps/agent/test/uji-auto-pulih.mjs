// Uji pemulihan otomatis dari Google Sheets saat database kosong, TANPA jaringan.
//
// Jalankan dari sandbox/: node test/uji-auto-pulih.mjs
//
// Yang dibuktikan:
//   1. DB kosong + penanda + AUTO_PULIH=true -> rencana disiapkan, pulihkan-boot
//      benar-benar menukar database dan buku kembali utuh.
//   2. Pagar: fitur mati, penanda jangan-pulih (reset), DB tidak kosong,
//      multi-buku, dan nomor bukan pemilik semuanya MENOLAK.
//   3. Status tanpa sidik ditolak (sheet belum lengkap).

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

import { mkdirSync, rmSync, existsSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const AKAR = resolve('data/uji-auto-pulih');
const AKAR_SANDBOX = process.cwd();
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(resolve(AKAR, 'data'), { recursive: true });
process.chdir(AKAR);

process.env.BUKU_DB = resolve(AKAR, 'data', 'pembukuan.db');
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_SHEETS = 'true';
process.env.BUKU_SHEETS_AUTO_PULIH = 'true';
process.env.WA_DEV_NUMBER = '08111222333';
process.env.BUKU_SHEETS_MENIT = '0';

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
// Google tiruan (sama bentuknya dengan uji-sheets.mjs, dipangkas)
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

	if (u.includes('oauth2.googleapis.com/token')) return json({ access_token: 'token-uji', expires_in: 3600 });

	if (u.includes('googleapis.com/drive/v3/files') && !u.includes('upload')) {
		if (u.includes('/permissions')) return json({});
		if (metode === 'GET') return json({ files: [] });
		if (metode === 'POST') return json({ id: `folder-${idBerikut++}` });
	}

	if (u.endsWith('/v4/spreadsheets') && metode === 'POST') {
		const body = JSON.parse(String(init.body ?? '{}'));
		const id = `sheet-${idBerikut++}`;
		const tab = new Map();
		for (const s of body.sheets ?? []) tab.set(s.properties.title, []);
		sheet.set(id, { judul: body.properties?.title ?? '', tab });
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
			spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${id}/edit`,
			properties: { title: s.judul },
			sheets: [...s.tab.keys()].map((t) => ({ properties: { title: t } })),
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
		const { tab } = uraiRange(/\/values\/([^:]+):clear/.exec(u)?.[1] ?? '');
		sheet.get(id)?.tab.set(tab, []);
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
		sheet.get(id)?.tab.set(tab, JSON.parse(String(init.body ?? '{}')).values ?? []);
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
// Impor modul setelah fetch tiruan terpasang
// ---------------------------------------------------------------------------
const { aturUsahaTool, catatTransaksiTool } = await import('../src/tools/buku.ts');
const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const sinkron = await import('../src/buku/sheets/sinkron.ts');
const auto = await import('../src/buku/sheets/auto-pulih.ts');

const OWNER = '628111222333@s.whatsapp.net';

function kosongkanDb() {
	tutupBukuDb();
	for (const akhiran of ['', '-wal', '-shm']) {
		rmSync(resolve(AKAR, 'data', 'pembukuan.db') + akhiran, { force: true });
	}
}
function adaRencana() {
	return existsSync(resolve(AKAR, 'data', 'restore-sheets', 'rencana.json'));
}
function hapusRencana() {
	rmSync(resolve(AKAR, 'data', 'restore-sheets'), { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// 1. Siapkan buku + sinkron ke sheet
// ---------------------------------------------------------------------------
bagian('1. Siapkan buku dan sinkron');
const setup = await baca(aturUsahaTool(OWNER).run({
	data: { nama: 'Warung Pulih', jenis_usaha: 'dagang', saldo_awal: 1_000_000 },
}));
cek('buku dibuat', setup.output.ok === true, setup.output.usaha_id);
const usahaId = setup.output.usaha_id;

const jual = await baca(catatTransaksiTool(OWNER).run({
	data: { jenis: 'masuk', jumlah: 75_000, keterangan: 'jual pagi', kategori: 'Penjualan' },
}));
cek('transaksi tercatat', jual.output.ok === true, jual.output.kode);

const s1 = await sinkron.sinkronUsaha(usahaId);
cek('sinkron berhasil', s1.ok === true, s1.kode ?? s1.alasan);
const sheetId = s1.spreadsheet_id;

const penanda = JSON.parse(readFileSync(resolve(AKAR, 'data', 'sheets.json'), 'utf8'));
cek('data/sheets.json memuat satu buku', Object.keys(penanda).length === 1, Object.keys(penanda));
cek('penanda menyimpan id spreadsheet', penanda[String(usahaId)]?.id === sheetId, penanda[String(usahaId)]?.id);

// ---------------------------------------------------------------------------
// 2. Server kosong -> pemulihan otomatis menyiapkan rencana
// ---------------------------------------------------------------------------
bagian('2. Database kosong dipulihkan dari sheet');
kosongkanDb();
cek('database benar-benar kosong (tidak ada berkas)', !existsSync(resolve(AKAR, 'data', 'pembukuan.db')));

const h = await auto.autoPulihSheets();
cek('auto-pulih melaporkan siap', h.ok === true, h);
cek('rencana.json dibuat', adaRencana());
cek('staging berisi pembukuan.db', existsSync(resolve(AKAR, 'data', 'restore-sheets', String(h.stamp), 'pembukuan.db')));
cek('usaha_id di laporan = buku asli', h.usaha_id === usahaId, h.usaha_id);

// ---------------------------------------------------------------------------
// 3. pulihkan-boot menukar database
// ---------------------------------------------------------------------------
bagian('3. Boot menukar database dan buku kembali');
{
	const { spawnSync } = await import('node:child_process');
	tutupBukuDb();
	const boot = spawnSync(process.execPath, [resolve(AKAR_SANDBOX, 'pulihkan-boot.mjs')], {
		cwd: AKAR,
		encoding: 'utf8',
	});
	cek('pulihkan-boot keluar tanpa galat', boot.status === 0, { status: boot.status, err: boot.stderr });
	cek('pesan menyebut rencana sheets', /rencana sheets ditemukan/.test(boot.stdout ?? ''), boot.stdout);
	cek('rencana dibersihkan', !adaRencana());

	const db = new DatabaseSync(resolve(AKAR, 'data', 'pembukuan.db'), { readOnly: true });
	const usaha = db.prepare('SELECT COUNT(*) AS n FROM usaha').get();
	const jurnal = db.prepare('SELECT COUNT(*) AS n FROM jurnal').get();
	const nama = db.prepare('SELECT nama FROM usaha').get();
	db.close();
	cek('usaha kembali (1 baris)', Number(usaha.n) === 1, usaha);
	cek('jurnal kembali', Number(jurnal.n) >= 1, jurnal);
	cek('nama buku sama', nama?.nama === 'Warung Pulih', nama?.nama);
	cek(
		'database lama disimpan sebagai cadangan',
		readdirSync(AKAR).some((n) => n.startsWith('pembukuan.sebelum-pulih-')),
		readdirSync(AKAR),
	);
}

// ---------------------------------------------------------------------------
// 4. Pagar
// ---------------------------------------------------------------------------
bagian('4. Pagar menolak pemulihan');
hapusRencana();
kosongkanDb();
process.env.BUKU_SHEETS_AUTO_PULIH = 'false';
let r = await auto.autoPulihSheets();
cek('AUTO_PULIH=false -> kode mati', r.kode === 'mati', r.kode);
cek('AUTO_PULIH=false -> tidak ada rencana', !adaRencana());
process.env.BUKU_SHEETS_AUTO_PULIH = 'true';

// 4b. DB tidak kosong
bagian('4b. Database berisi -> tidak dipulihkan');
{
	// DB sudah kosong dari 4a; isi dengan satu buku lalu jalankan.
	await baca(aturUsahaTool(OWNER).run({ data: { nama: 'Buku Lain', saldo_awal: 1000 } }));
	r = await auto.autoPulihSheets();
	cek('usaha > 0 -> kode tidak_kosong', r.kode === 'tidak_kosong', r.kode);
	cek('usaha > 0 -> tidak ada rencana', !adaRencana());
}

// 4c. Penanda jangan-pulih (reset_data)
kosongkanDb();
mkdirSync(resolve(AKAR, 'data', 'ctl'), { recursive: true });
writeFileSync(resolve(AKAR, 'data', 'ctl', 'jangan-pulih.json'), JSON.stringify({ sebab: 'reset_data' }));
r = await auto.autoPulihSheets();
cek('jangan-pulih.json -> kode jangan_pulih', r.kode === 'jangan_pulih', r.kode);
cek('jangan-pulih.json -> tidak ada rencana', !adaRencana());
rmSync(resolve(AKAR, 'data', 'ctl', 'jangan-pulih.json'), { force: true });

// 4d. Dua buku menunjuk spreadsheet BERBEDA: satu database tidak bisa
// digabung dari dua sumber, jadi pemulihan otomatis menolak. (Dua buku di
// SATU spreadsheet justru didukung — lihat bagian 6.)
const simpanPenanda = readFileSync(resolve(AKAR, 'data', 'sheets.json'), 'utf8');
writeFileSync(
	resolve(AKAR, 'data', 'sheets.json'),
	JSON.stringify({ ...JSON.parse(simpanPenanda), 2: { id: 'sheet-lain' } }),
);
r = await auto.autoPulihSheets();
cek('penanda menunjuk dua spreadsheet -> kode spreadsheet_ganda', r.kode === 'spreadsheet_ganda', r.kode);
cek('spreadsheet_ganda -> tidak ada rencana', !adaRencana());
writeFileSync(resolve(AKAR, 'data', 'sheets.json'), simpanPenanda);

// 4e. Nomor dev bukan pemilik
process.env.WA_DEV_NUMBER = '08999999999';
r = await auto.autoPulihSheets();
cek('dev bukan pemilik -> kode bukan_pemilik', r.kode === 'bukan_pemilik', r.kode);
cek('bukan_pemilik -> tidak ada rencana', !adaRencana());
process.env.WA_DEV_NUMBER = '08111222333';

// 4f. Status tanpa sidik
{
	const status = sheet.get(sheetId).tab.get(`Status#${usahaId}`);
	const tanpaSidik = status.filter((row) => String(row[0] ?? '').trim() !== 'sidik');
	sheet.get(sheetId).tab.set(`Status#${usahaId}`, tanpaSidik);
	r = await auto.autoPulihSheets();
	cek('Status tanpa sidik -> kode tanpa_sidik', r.kode === 'tanpa_sidik', r.kode);
	cek('tanpa_sidik -> tidak ada rencana', !adaRencana());
	sheet.get(sheetId).tab.set(`Status#${usahaId}`, status);
}

// 4g. Tanpa penanda sama sekali
kosongkanDb();
rmSync(resolve(AKAR, 'data', 'sheets.json'), { force: true });
r = await auto.autoPulihSheets();
cek('tanpa data/sheets.json -> kode tanpa_penanda', r.kode === 'tanpa_penanda', r.kode);

// 4h. WA_DEV_NUMBER kosong
writeFileSync(resolve(AKAR, 'data', 'sheets.json'), simpanPenanda);
process.env.WA_DEV_NUMBER = '';
r = await auto.autoPulihSheets();
cek('WA_DEV_NUMBER kosong -> kode tanpa_dev', r.kode === 'tanpa_dev', r.kode);
process.env.WA_DEV_NUMBER = '08111222333';

// 4i. Panel benar-benar fresh: data/ baru, tanpa data/sheets.json, hanya
// BUKU_SHEETS_ID di .env. Inilah kasus reinstall/redeploy yang jadi alasan
// fitur ini dibuat.
bagian('4i. Panel fresh + BUKU_SHEETS_ID -> dipulihkan tanpa penanda');
{
	kosongkanDb();
	hapusRencana();
	rmSync(resolve(AKAR, 'data', 'sheets.json'), { force: true });
	process.env.BUKU_SHEETS_ID = sheetId;

	r = await auto.autoPulihSheets();
	cek('fresh + BUKU_SHEETS_ID -> siap', r.ok === true, r);
	cek('fresh + BUKU_SHEETS_ID -> rencana dibuat', adaRencana());
	cek('fresh + BUKU_SHEETS_ID -> usaha_id diambil dari _data', r.usaha_id === usahaId, r.usaha_id);
	const p = JSON.parse(readFileSync(resolve(AKAR, 'data', 'sheets.json'), 'utf8'));
	cek('penanda ditulis ulang dari BUKU_SHEETS_ID', p[String(usahaId)]?.id === sheetId, p);

	delete process.env.BUKU_SHEETS_ID;
	hapusRencana();
	kosongkanDb();
	writeFileSync(resolve(AKAR, 'data', 'sheets.json'), simpanPenanda);
}

// 4j. Tanpa penanda DAN tanpa BUKU_SHEETS_ID -> tetap menolak
{
	kosongkanDb();
	hapusRencana();
	rmSync(resolve(AKAR, 'data', 'sheets.json'), { force: true });
	r = await auto.autoPulihSheets();
	cek('fresh tanpa penanda dan tanpa env -> tanpa_penanda', r.kode === 'tanpa_penanda', r.kode);
	cek('fresh tanpa penanda dan tanpa env -> tidak ada rencana', !adaRencana());
	writeFileSync(resolve(AKAR, 'data', 'sheets.json'), simpanPenanda);
}

// 4k. Penanda lokal menunjuk spreadsheet LAMA, BUKU_SHEETS_ID di .env menunjuk
// spreadsheet yang berisi data. Env harus menang, sama seperti sinkron.ts.
bagian('4k. BUKU_SHEETS_ID menang atas penanda lokal');
{
	sheet.set('sheet-lama-kosong', { judul: 'Lama', tab: new Map([['Sheet1', []]]) });
	kosongkanDb();
	hapusRencana();
	writeFileSync(
		resolve(AKAR, 'data', 'sheets.json'),
		JSON.stringify({ [String(usahaId)]: { id: 'sheet-lama-kosong' } }),
	);
	process.env.BUKU_SHEETS_ID = sheetId;

	r = await auto.autoPulihSheets();
	cek('env menang -> siap', r.ok === true, r);
	cek('env menang -> usaha_id benar', r.usaha_id === usahaId, r.usaha_id);
	const p = JSON.parse(readFileSync(resolve(AKAR, 'data', 'sheets.json'), 'utf8'));
	cek('env menang -> penanda diperbarui ke spreadsheet env', p[String(usahaId)]?.id === sheetId, p);

	delete process.env.BUKU_SHEETS_ID;
	hapusRencana();
	kosongkanDb();
	writeFileSync(resolve(AKAR, 'data', 'sheets.json'), simpanPenanda);
}

// ---------------------------------------------------------------------------
// 5. Reset menulis jangan-pulih saat boot
// ---------------------------------------------------------------------------
bagian('5. reset-boot menulis data/ctl/jangan-pulih.json');
{
	const { spawnSync } = await import('node:child_process');
	const KERJA = resolve(AKAR, 'kerja-reset');
	rmSync(KERJA, { recursive: true, force: true });
	mkdirSync(resolve(KERJA, 'data', 'ctl'), { recursive: true });
	writeFileSync(resolve(KERJA, 'data', 'pembukuan.db'), 'x');
	writeFileSync(
		resolve(KERJA, 'data', 'ctl', 'reset-diminta.json'),
		JSON.stringify({ stamp: '20260101-010101', oleh: 'uji', dibuat: new Date().toISOString() }),
	);

	const skrip = `
		const { jalankanResetBoot } = await import(${JSON.stringify(new URL(`file:///${resolve(AKAR_SANDBOX, 'reset-boot.mjs').replace(/\\/g, '/')}`).href)});
		jalankanResetBoot(${JSON.stringify(KERJA)});
	`;
	const hasil = spawnSync(process.execPath, ['--input-type=module', '-e', skrip], {
		cwd: AKAR,
		encoding: 'utf8',
	});
	cek('reset-boot jalan tanpa galat', hasil.status === 0, hasil.stderr);
	cek('jangan-pulih.json ditulis', existsSync(resolve(KERJA, 'data', 'ctl', 'jangan-pulih.json')));
	const isi = JSON.parse(readFileSync(resolve(KERJA, 'data', 'ctl', 'jangan-pulih.json'), 'utf8'));
	cek('penanda menyebut sebab reset_data', isi.sebab === 'reset_data', isi.sebab);
	cek('penanda menyimpan stamp', isi.stamp === '20260101-010101', isi.stamp);
	rmSync(KERJA, { recursive: true, force: true });
}

tutupBukuDb();
console.log(`\n${lulus} cek lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);

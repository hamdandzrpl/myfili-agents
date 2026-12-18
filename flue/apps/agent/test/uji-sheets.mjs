// Uji cermin Google Sheets + pemulihan dari sheet, TANPA jaringan.
//
// Jalankan dari sandbox/: node test/uji-sheets.mjs
//
// Google ditiru: global fetch diganti dengan penyimpanan di memori yang meniru
// endpoint Sheets v4 dan Drive v3 yang dipakai src/buku/sheets/google.ts. Yang
// dibuktikan:
//   1. Kredensial: JSON utuh, base64, dan newline "\n" yang rusak di panel.
//   2. Sidik: isi tab _data bisa dibangun ulang jadi database yang sidiknya SAMA.
//   3. Sinkron dilewati kalau isi data tidak berubah (hemat kuota).
//   4. Tab Status memuat sidik dan jumlah jurnal.
//   5. Pagar monoton: sheet lebih tua ditolak kecuali paksa=true.
//   6. Sidik tidak cocok -> pemulihan dibatalkan, bukan setengah.
//   7. Skema baru: kolom yang belum ada di DB lama tidak menggagalkan pemulihan.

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

import { mkdirSync, rmSync, existsSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const AKAR = resolve('data/uji-sheets');
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });
// Penanda Sheets (`data/sheets.json`) berada di cwd, bukan di AKAR. Sejak
// 2026-12-14 penanda yang menunjuk spreadsheet hilang TIDAK lagi dibuang
// diam-diam, jadi sisa run sebelumnya membuat uji ini gagal di sinkron pertama.
// Uji harus selalu mulai tanpa penanda.
rmSync(resolve('data', 'sheets.json'), { force: true });

process.env.BUKU_DB = resolve(AKAR, 'pembukuan.db');
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_SHEETS = 'true';
process.env.BUKU_SHEETS_MENIT = '15';
process.env.BUKU_SHEETS_BAGIKAN = 'pemilik@contoh.id';
// Kunci RSA sungguhan dibuat saat uji, supaya penandatanganan JWT benar-benar
// berjalan. Google-nya tetap ditiru: yang diuji adalah kode kita, bukan Google.
const { generateKeyPairSync } = await import('node:crypto');
const KUNCI_ASLI = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
	type: 'pkcs8',
	format: 'pem',
});
// Bentuk yang sering masuk ke env panel: newline sudah jadi dua karakter "\\n".
const KUNCI_PALSU = String(KUNCI_ASLI).replace(/\n/g, '\\n');
process.env.GOOGLE_SA_JSON = JSON.stringify({
	client_email: 'bot@proyek.iam.gserviceaccount.com',
	private_key: KUNCI_PALSU,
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

const sheet = new Map(); // id -> { judul, url, tab: Map<nama, rows[][]> }
const folder = new Map(); // nama -> id
let panggilanToken = 0;
let panggilanTulis = 0;
let panggilanAppend = 0;
let modeGagal = null; // '403_api' | '429' | '404' | '403_kuota'
let panggilanPindah = 0;
let idBerikut = 1;

function json(data, status = 200) {
	return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

function gagalMode() {
	if (modeGagal === '403_api') {
		return json({ error: { message: 'Google Sheets API has not been used in project 123 before or it is disabled.' } }, 403);
	}
	if (modeGagal === '429') return json({ error: { message: 'Quota exceeded' } }, 429);
	if (modeGagal === '404') return json({ error: { message: 'Requested entity was not found.' } }, 404);
	if (modeGagal === '403_kuota') {
		return json(
			{
				error: {
					message:
						'The user\'s Drive storage quota has been exceeded. Service Accounts do not have storage quota.',
				},
			},
			403,
		);
	}
	return null;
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
		panggilanToken += 1;
		return json({ access_token: 'token-uji', expires_in: 3600 });
	}

	const paksa = gagalMode();
	if (paksa && !u.includes('upload/drive')) return paksa;

	// Drive: cari/buat folder + pindah berkas
	if (u.includes('googleapis.com/drive/v3/files') && !u.includes('upload')) {
		if (u.includes('/permissions')) return json({});
		if (metode === 'PATCH') {
			// addParents: catat supaya uji bisa membuktikan berkas dipindah.
			const add = new URL(u).searchParams.get('addParents');
			const id = /\/([^/?]+)\?/.exec(u)?.[1];
			if (add && id) folder.set(`berkas:${id}`, add);
			panggilanPindah += 1;
			return json({ id, parents: add ? [add] : [] });
		}
		if (metode === 'GET') {
			const q = decodeURIComponent(new URL(u).searchParams.get('q') ?? '');
			const m = /name = '([^']+)'/.exec(q);
			const nama = m?.[1];
			if (nama && folder.has(nama)) return json({ files: [{ id: folder.get(nama) }] });
			return json({ files: [] });
		}
		if (metode === 'POST') {
			const body = JSON.parse(String(init.body ?? '{}'));
			const id = `folder-${idBerikut++}`;
			if (body.name) folder.set(body.name, id);
			return json({ id });
		}
	}

	// Drive: unggah berkas (multipart). Balas ID + link.
	if (u.includes('upload/drive/v3/files')) {
		const id = `berkas-${idBerikut++}`;
		return json({ id, webViewLink: `https://drive.google.com/file/d/${id}/view` });
	}

	// Sheets: buat spreadsheet
	if (u.endsWith('/v4/spreadsheets') && metode === 'POST') {
		const body = JSON.parse(String(init.body ?? '{}'));
		const id = `sheet-${idBerikut++}`;
		const tab = new Map();
		for (const s of body.sheets ?? []) tab.set(s.properties.title, []);
		sheet.set(id, {
			judul: body.properties?.title ?? '',
			url: `https://docs.google.com/spreadsheets/d/${id}/edit`,
			tab,
		});
		return json({
			spreadsheetId: id,
			spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${id}/edit`,
			properties: { title: body.properties?.title },
			sheets: [...tab.keys()].map((t) => ({ properties: { title: t } })),
		});
	}

	// Sheets: info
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

	// Sheets: batchUpdate (tambah tab / ganti nama tab)
	if (u.includes(':batchUpdate')) {
		const id = /\/v4\/spreadsheets\/([^/]+):batchUpdate/.exec(u)?.[1];
		const s = sheet.get(id);
		const body = JSON.parse(String(init.body ?? '{}'));
		for (const r of body.requests ?? []) {
			const judul = r.addSheet?.properties?.title;
			if (judul && !s.tab.has(judul)) s.tab.set(judul, []);
			const ganti = r.updateSheetProperties;
			if (ganti) {
				// Google memakai sheetId numerik; tiruan ini memakai urutan judul.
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

	// Sheets: kosongkan
	if (u.includes(':clear')) {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^:]+):clear/.exec(u)?.[1] ?? '');
		sheet.get(id)?.tab.set(tab, []);
		return json({});
	}

	// Sheets: append
	if (u.includes(':append')) {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^:]+):append/.exec(u)?.[1] ?? '');
		const body = JSON.parse(String(init.body ?? '{}'));
		const s = sheet.get(id);
		const lama = s.tab.get(tab) ?? [];
		s.tab.set(tab, [...lama, ...(body.values ?? [])]);
		panggilanAppend += 1;
		return json({});
	}

	// Sheets: PUT values
	if (u.includes('/values/') && metode === 'PUT') {
		const id = /\/v4\/spreadsheets\/([^/]+)\/values\//.exec(u)?.[1];
		const { tab } = uraiRange(/\/values\/([^/?]+)/.exec(u)?.[1] ?? '');
		const body = JSON.parse(String(init.body ?? '{}'));
		sheet.get(id)?.tab.set(tab, body.values ?? []);
		panggilanTulis += 1;
		return json({});
	}

	// Sheets: GET values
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
// Impor modul SETELAH fetch tiruan terpasang
// ---------------------------------------------------------------------------

const { aturUsahaTool, catatTransaksiTool, pilihBukuTool } = await import('../src/tools/buku.ts');
const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const { hitungSidik } = await import('../src/backup/sidik.ts');
const google = await import('../src/buku/sheets/google.ts');
const sinkron = await import('../src/buku/sheets/sinkron.ts');
const pulih = await import('../src/buku/sheets/pulihkan.ts');

const OWNER = '628111222333@s.whatsapp.net';

// ---------------------------------------------------------------------------
// 1. Kredensial
// ---------------------------------------------------------------------------
bagian('1. Kredensial service account');
{
	google.lupakanKredensial();
	const k = google.bacaKredensial();
	cek('email service account terbaca', k.client_email === 'bot@proyek.iam.gserviceaccount.com', k.client_email);
	cek('private key "\\n" diubah jadi newline asli', k.private_key.includes('\n') && !k.private_key.includes('\\n'));

	// Base64
	process.env.GOOGLE_SA_JSON = Buffer.from(
		JSON.stringify({ client_email: 'b64@contoh.id', private_key: KUNCI_PALSU.replace(/\\n/g, '\n') }),
		'utf8',
	).toString('base64');
	google.lupakanKredensial();
	cek('base64 terbaca', google.bacaKredensial().client_email === 'b64@contoh.id');

	// Kembali ke JSON
	process.env.GOOGLE_SA_JSON = JSON.stringify({
		client_email: 'bot@proyek.iam.gserviceaccount.com',
		private_key: KUNCI_PALSU,
		token_uri: 'https://oauth2.googleapis.com/token',
	});
	google.lupakanKredensial();

	// Kosong -> galat yang jelas, bukan crash
	const simpan = process.env.GOOGLE_SA_JSON;
	process.env.GOOGLE_SA_JSON = '';
	google.lupakanKredensial();
	let kodeKosong = null;
	try {
		google.bacaKredensial();
	} catch (error) {
		kodeKosong = error.kode;
	}
	cek('kredensial kosong -> kode kredensial_kosong', kodeKosong === 'kredensial_kosong', kodeKosong);
	process.env.GOOGLE_SA_JSON = simpan;
	google.lupakanKredensial();

	// JSON berbaris-baris yang masuk .env hanya terbaca "{" -> kode jelas.
	process.env.GOOGLE_SA_JSON = '{';
	google.lupakanKredensial();
	let kodeTerpotong = null;
	let pesanTerpotong = '';
	try {
		google.bacaKredensial();
	} catch (error) {
		kodeTerpotong = error.kode;
		pesanTerpotong = error.message;
	}
	cek('JSON terpotong -> kode kredensial_rusak', kodeTerpotong === 'kredensial_rusak', kodeTerpotong);
	cek('pesan menyebut base64', /base64/i.test(pesanTerpotong), pesanTerpotong);
	process.env.GOOGLE_SA_JSON = simpan;
	google.lupakanKredensial();

	cek('sheetsAktif() benar', google.sheetsAktif() === true);
	cek('jeda bawaan 15 menit', google.jedaMenitSheets() === 15, google.jedaMenitSheets());
}

// ---------------------------------------------------------------------------
// 2. Buku + transaksi
// ---------------------------------------------------------------------------
bagian('2. Siapkan buku dan transaksi');
const setup = await baca(aturUsahaTool(OWNER).run({
	data: { nama: 'Warung Uji', jenis_usaha: 'dagang', saldo_awal: 2_000_000 },
}));
cek('buku dibuat', setup.output.ok === true, setup.output.usaha_id);
const usahaId = setup.output.usaha_id;

const jual = await baca(catatTransaksiTool(OWNER).run({
	data: { jenis: 'masuk', jumlah: 150_000, keterangan: 'jual pagi', kategori: 'Penjualan' },
}));
cek('transaksi pertama tercatat', jual.output.ok === true, jual.output.kode);

const beli = await baca(catatTransaksiTool(OWNER).run({
	data: { jenis: 'keluar', jumlah: 50_000, keterangan: 'beli gas', kategori: 'Pembelian' },
}));
cek('transaksi kedua tercatat', beli.output.ok === true, beli.output.kode);

const sidikLokal = sinkron.sidikCermin(sinkron.susunDataCermin(koneksiBuku(), usahaId).baris);

// ---------------------------------------------------------------------------
// 3. Sinkron
// ---------------------------------------------------------------------------
bagian('3. Sinkron pertama');
const s1 = await sinkron.sinkronUsaha(usahaId);
cek('sinkron berhasil', s1.ok === true, s1.kode ?? s1.alasan);
cek('spreadsheet dibuat', Boolean(s1.spreadsheet_id), s1.spreadsheet_id);
cek('URL spreadsheet ada', String(s1.url ?? '').startsWith('https://docs.google.com/spreadsheets'), s1.url);
cek(
	'tab Daftar + tab per buku ada',
	['Daftar', `_data#${usahaId}`, `Buku#${usahaId}`, `Rekap#${usahaId}`, `Status#${usahaId}`].every((t) =>
		sheet.get(s1.spreadsheet_id).tab.has(t),
	),
	[...sheet.get(s1.spreadsheet_id).tab.keys()],
);
cek('sidik sheet = sidik lokal', s1.sidik === sidikLokal, { sheet: s1.sidik, lokal: sidikLokal });
cek('jumlah baris data > 0', (s1.baris_data ?? 0) > 0, s1.baris_data);

{
	const tab = sheet.get(s1.spreadsheet_id).tab;
	const data = tab.get(`_data#${usahaId}`);
	cek('_data punya judul tabel/id/json', JSON.stringify(data[0]) === JSON.stringify(['tabel', 'id', 'json']), data[0]);
	const adaJurnal = data.some((r) => r[0] === 'jurnal');
	const adaUsaha = data.some((r) => r[0] === 'usaha');
	const adaNomorUrut = data.some((r) => r[0] === 'nomor_urut');
	cek('_data memuat jurnal', adaJurnal);
	cek('_data memuat usaha', adaUsaha);
	cek('_data memuat nomor_urut (penomoran tidak reset setelah pulih)', adaNomorUrut);

	const status = tab.get(`Status#${usahaId}`);
	const peta = Object.fromEntries(status.slice(1).map((r) => [r[0], r[1]]));
	cek('Status memuat sidik', peta.sidik === sidikLokal, peta.sidik);
	cek('Status memuat jumlah_jurnal', Number(peta.jumlah_jurnal) > 0, peta.jumlah_jurnal);
	cek('Status memuat versi_sheets = 3', peta.versi_sheets === '3', peta.versi_sheets);
	cek('Status menyebut usaha_id', peta.usaha_id === String(usahaId), peta.usaha_id);
	// Empat baris identitas baru (2026-12-14): tanpa ini tab Daftar tidak bisa
	// dibangun ulang tanpa membaca `_data` yang bisa ribuan baris.
	cek('Status memuat nama buku', peta.nama === 'Warung Uji', peta.nama);
	cek('Status memuat pemilik_jid', peta.pemilik_jid === OWNER, peta.pemilik_jid);
	cek('Status memuat tipe_buku', Boolean(peta.tipe_buku), peta.tipe_buku);
	cek('Status memuat spreadsheet_id', peta.spreadsheet_id === s1.spreadsheet_id, peta.spreadsheet_id);

	const buku = tab.get(`Buku#${usahaId}`);
	cek('tab Buku punya baris jurnal', buku.length > 1, buku.length);
	const rekap = tab.get(`Rekap#${usahaId}`);
	cek('tab Rekap punya baris bulan', rekap.length > 1, rekap.length);

	// Tab Daftar: peta buku -> tab, dipakai pemulihan otomatis saat boot.
	const daftar = tab.get('Daftar');
	cek('Daftar punya judul', JSON.stringify(daftar[0]) === JSON.stringify(['usaha_id', 'nama', 'pemilik_jid', 'tipe_buku', 'keadaan', 'jumlah_jurnal', 'terakhir_sinkron', 'tab_data']), daftar[0]);
	const barisDaftar = daftar.find((r) => Number(r[0]) === usahaId);
	cek('Daftar memuat buku ini', Boolean(barisDaftar), barisDaftar);
	cek('Daftar memuat nama buku', String(barisDaftar?.[1] ?? '') === 'Warung Uji', barisDaftar?.[1]);
	cek('Daftar memuat pemilik', String(barisDaftar?.[2] ?? '') === OWNER, barisDaftar?.[2]);
	cek('Daftar menandai buku lengkap', String(barisDaftar?.[4] ?? '') === 'lengkap', barisDaftar?.[4]);
	cek('Daftar menyebut tab datanya', String(barisDaftar?.[7] ?? '') === `_data#${usahaId}`, barisDaftar?.[7]);
}

// ---------------------------------------------------------------------------
// 4. Sinkron kedua: tidak ada perubahan -> dilewati
// ---------------------------------------------------------------------------
bagian('4. Sinkron tanpa perubahan dilewati');
{
	const tulisSebelum = panggilanTulis;
	const s2 = await sinkron.sinkronUsaha(usahaId);
	cek('sinkron kedua dilewati', s2.ok === true && s2.dilewati === true, { dilewati: s2.dilewati });
	cek('tidak ada penulisan ke Google', panggilanTulis === tulisSebelum, { sebelum: tulisSebelum, sesudah: panggilanTulis });

	// paksa=true harus menulis walau tidak berubah
	const s3 = await sinkron.sinkronUsaha(usahaId, { paksa: true });
	cek('paksa=true tetap menulis', s3.ok === true && !s3.dilewati, { dilewati: s3.dilewati });
}

// ---------------------------------------------------------------------------
// 5. Pratinjau + pemulihan
// ---------------------------------------------------------------------------
bagian('5. Pratinjau dan pemulihan dari sheet');
{
	const p = await pulih.pratinjauPulihSheet(usahaId);
	cek('pratinjau berhasil', p.ok === true, p.kode ?? p.alasan);
	cek('pratinjau: sheet tidak lebih tua', p.lebih_tua === false);
	cek('pratinjau: jumlah jurnal sheet = server', p.sheet.jumlah_jurnal === p.sekarang.jumlah_jurnal, {
		sheet: p.sheet.jumlah_jurnal,
		server: p.sekarang.jumlah_jurnal,
	});
	cek('pratinjau: sidik sheet ada', Boolean(p.sheet.sidik));

	const t = await pulih.terapkanPulihSheet(usahaId);
	cek('pemulihan membangun database', t.ok === true, { kode: t.kode, alasan: t.alasan });
	cek('staging dibuat', Boolean(t.direktori) && existsSync(resolve(AKAR, 'restore-sheets', t.stamp, 'pembukuan.db')), t.direktori);
	cek('sidik hasil = sidik asli', t.sidik === sidikLokal, { hasil: t.sidik, asli: sidikLokal });
	cek('penanda rencana.json ditulis', existsSync(resolve(AKAR, 'restore-sheets', 'rencana.json')));

	// Periksa isi database hasil pulih benar-benar sama
	const dbHasil = new DatabaseSync(resolve(AKAR, 'restore-sheets', t.stamp, 'pembukuan.db'), { readOnly: true });
	const nJurnal = dbHasil.prepare('SELECT COUNT(*) AS n FROM jurnal').get().n;
	const nBaris = dbHasil.prepare('SELECT COUNT(*) AS n FROM jurnal_baris').get().n;
	const nNomor = dbHasil.prepare('SELECT COUNT(*) AS n FROM nomor_urut').get().n;
	const totalDebit = dbHasil.prepare('SELECT SUM(debit) AS n FROM jurnal_baris').get().n;
	const totalKredit = dbHasil.prepare('SELECT SUM(kredit) AS n FROM jurnal_baris').get().n;
	dbHasil.close();

	cek('database hasil punya jurnal', nJurnal > 0, nJurnal);
	cek('database hasil punya baris jurnal', nBaris > 0, nBaris);
	cek('database hasil mempertahankan nomor_urut', nNomor > 0, nNomor);
	cek('jurnal hasil tetap balance (debit = kredit)', totalDebit === totalKredit, { totalDebit, totalKredit });

	// Bersihkan penanda supaya uji berikutnya tidak dianggap "sudah ada rencana"
	rmSync(resolve(AKAR, 'restore-sheets'), { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// 6. Pagar monoton
// ---------------------------------------------------------------------------
bagian('6. Pagar monoton: sheet lebih tua ditolak');
{
	// Sinkron dulu supaya sheet berisi keadaan sekarang.
	await sinkron.sinkronUsaha(usahaId, { paksa: true });

	// Tambah transaksi baru -> server sekarang lebih banyak jurnalnya.
	const tambahan = await baca(catatTransaksiTool(OWNER).run({
		data: { jenis: 'masuk', jumlah: 25_000, keterangan: 'jual sore', kategori: 'Penjualan' },
	}));
	cek('transaksi tambahan tercatat', tambahan.output.ok === true, tambahan.output.kode);

	const p = await pulih.pratinjauPulihSheet(usahaId);
	cek('pratinjau mendeteksi sheet lebih tua', p.lebih_tua === true, {
		sheet: p.sheet.jumlah_jurnal,
		server: p.sekarang.jumlah_jurnal,
	});

	const tolak = await pulih.terapkanPulihSheet(usahaId);
	cek('pemulihan lebih tua DITOLAK', tolak.ok === false && tolak.kode === 'lebih_tua', tolak.kode);
	cek('pesan menyebut mundur ke data lama', /MUNDUR/.test(tolak.alasan ?? ''), tolak.alasan);

	// Data sekarang harus utuh: penolakan tidak boleh mengubah apa pun.
	const sekarang = koneksiBuku().prepare('SELECT COUNT(*) AS n FROM jurnal').get().n;
	cek('database sekarang tidak tersentuh', sekarang === p.sekarang.jumlah_jurnal, sekarang);
	cek('tidak ada penanda rencana setelah ditolak', !existsSync(resolve(AKAR, 'restore-sheets', 'rencana.json')));

	// paksa=true boleh
	const paksa = await pulih.terapkanPulihSheet(usahaId, { paksa: true });
	cek('paksa=true tetap bisa memulihkan', paksa.ok === true, paksa.kode ?? paksa.alasan);
	rmSync(resolve(AKAR, 'restore-sheets'), { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// 7. Sidik tidak cocok -> dibatalkan
// ---------------------------------------------------------------------------
bagian('7. Sidik tidak cocok membatalkan pemulihan');
{
	await sinkron.sinkronUsaha(usahaId, { paksa: true });
	const id = sinkron.spreadsheetTersimpan(usahaId);

	// Rusak isi _data TANPA merusak relasi: ubah keterangan satu baris jurnal.
	// Sidik jadi berbeda dari Status, tetapi semua foreign key tetap sah, jadi
	// yang benar-benar diuji adalah pagar sidik, bukan pagar relasi.
	const tab = sheet.get(id).tab;
	const data = tab.get(`_data#${usahaId}`);
	const idx = data.findIndex((r) => r[0] === 'jurnal');
	const obj = JSON.parse(data[idx][2]);
	obj.keterangan = 'DIUBAH LANGSUNG DI SHEET';
	data[idx] = ['jurnal', data[idx][1], JSON.stringify(obj)];
	tab.set(`_data#${usahaId}`, data);

	const hasil = await pulih.terapkanPulihSheet(usahaId);
	cek('pemulihan ditolak saat sidik beda', hasil.ok === false, hasil.kode);
	cek('kode gagal_bangun', hasil.kode === 'gagal_bangun', hasil.kode);
	cek('alasan menyebut sidik', /sidik/i.test(hasil.alasan ?? ''), hasil.alasan);
	cek('tidak ada penanda rencana', !existsSync(resolve(AKAR, 'restore-sheets', 'rencana.json')));
}

// ---------------------------------------------------------------------------
// 8. Galat Google dipetakan, bukan crash
// ---------------------------------------------------------------------------
bagian('8. Galat Google dipetakan ke kode yang bisa dijelaskan');
{
	modeGagal = '403_api';
	const r = await sinkron.sinkronUsaha(usahaId, { paksa: true });
	cek('403 API belum aktif -> kode api_belum_aktif', r.ok === false && r.kode === 'api_belum_aktif', r.kode);
	cek('pesan menyebut Google Cloud Console', /Google Cloud Console/.test(r.alasan ?? ''), r.alasan);

	modeGagal = '429';
	const r2 = await sinkron.sinkronUsaha(usahaId, { paksa: true });
	cek('429 -> kode batas_laju', r2.ok === false && r2.kode === 'batas_laju', r2.kode);

	modeGagal = null;
}

// ---------------------------------------------------------------------------
// 9. Skema lebih baru: kolom tak dikenal tidak menggagalkan pemulihan
// ---------------------------------------------------------------------------
bagian('9. Kolom baru di sheet tidak menggagalkan pemulihan');
{
	await sinkron.sinkronUsaha(usahaId, { paksa: true });
	const id = sinkron.spreadsheetTersimpan(usahaId);
	const tab = sheet.get(id).tab;
	const data = tab.get(`_data#${usahaId}`);
	// Tambahkan kolom asing "kolom_masa_depan" ke SEMUA baris jurnal (bukan
	// baris baru). Ini meniru sheet yang ditulis aplikasi versi lebih baru:
	// jumlah baris sama, hanya ada kolom yang belum dikenal skema sekarang.
	let diubah = 0;
	for (let i = 1; i < data.length; i += 1) {
		if (data[i][0] !== 'jurnal') continue;
		const obj = JSON.parse(data[i][2]);
		obj.kolom_masa_depan = 'nilai-baru';
		data[i] = ['jurnal', data[i][1], JSON.stringify(obj)];
		diubah += 1;
	}
	tab.set(`_data#${usahaId}`, data);
	cek('baris jurnal diberi kolom asing', diubah > 0, diubah);

	const hasil = await pulih.terapkanPulihSheet(usahaId, { paksa: true });
	cek('kolom asing TIDAK menggagalkan pemulihan', hasil.ok === true, hasil.kode ?? hasil.alasan);
	if (hasil.ok) {
		// Pastikan isi jurnal tetap utuh: jumlah dan balance tidak berubah.
		const dbHasil = new DatabaseSync(resolve(AKAR, 'restore-sheets', hasil.stamp, 'pembukuan.db'), {
			readOnly: true,
		});
		const n = dbHasil.prepare('SELECT COUNT(*) AS n FROM jurnal').get().n;
		const debit = dbHasil.prepare('SELECT SUM(debit) AS n FROM jurnal_baris').get().n;
		const kredit = dbHasil.prepare('SELECT SUM(kredit) AS n FROM jurnal_baris').get().n;
		dbHasil.close();
		cek('jurnal hasil tetap lengkap', n > 0, n);
		cek('jurnal hasil tetap balance', debit === kredit, { debit, kredit });
	}
	rmSync(resolve(AKAR, 'restore-sheets'), { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// 10. Service account tanpa kuota Drive: galat jujur, bukan crash
// ---------------------------------------------------------------------------
bagian('10. Kuota Drive service account (403 storage quota) dipetakan jelas');
{
	modeGagal = '403_kuota';
	const r = await sinkron.sinkronUsaha(usahaId, { paksa: true });
	cek('403 kuota -> kode kuota_penuh', r.ok === false && r.kode === 'kuota_penuh', r.kode);
	cek('pesan menyebut BUKU_SHEETS_ID', /BUKU_SHEETS_ID/.test(r.alasan ?? ''), r.alasan);
	cek('pesan tidak menyuruh "bagikan folder" saja', !/^Bagikan spreadsheet\/folder/.test(r.alasan ?? ''), r.alasan);
	modeGagal = null;
}

// ---------------------------------------------------------------------------
// 11. BUKU_SHEETS_ID: pakai spreadsheet milik pemilik, tidak pernah buat baru
// ---------------------------------------------------------------------------
bagian('11. BUKU_SHEETS_ID memakai spreadsheet pemilik');
{
	// Pemilik "membuat" spreadsheet sendiri (di luar bot).
	const idPemilik = 'sheet-pemilik-1';
	sheet.set(idPemilik, {
		judul: 'Pembukuan dari pemilik',
		url: `https://docs.google.com/spreadsheets/d/${idPemilik}/edit`,
		tab: new Map(),
	});

	process.env.BUKU_SHEETS_ID = `https://docs.google.com/spreadsheets/d/${idPemilik}/edit`;
	const info = await sinkron.pastikanSpreadsheet(usahaId);
	cek('spreadsheet pemilik dipakai', info.id === idPemilik, info.id);
	cek(
		'tab per buku dilengkapi di spreadsheet pemilik',
		['Daftar', `_data#${usahaId}`, `Buku#${usahaId}`, `Rekap#${usahaId}`, `Status#${usahaId}`].every((t) =>
			info.tab.includes(t),
		),
		info.tab,
	);

	const jumlahSheet = sheet.size;
	const info2 = await sinkron.pastikanSpreadsheet(usahaId);
	cek('tidak membuat spreadsheet kedua', sheet.size === jumlahSheet, { sebelum: jumlahSheet, sesudah: sheet.size });
	cek('id tetap sama saat dipanggil ulang', info2.id === idPemilik, info2.id);

	// Sinkron penuh harus menulis ke spreadsheet pemilik.
	const r = await sinkron.sinkronUsaha(usahaId, { paksa: true });
	cek('sinkron ke spreadsheet pemilik berhasil', r.ok === true, r.kode ?? r.alasan);
	cek('tab _data terisi di spreadsheet pemilik', (sheet.get(idPemilik).tab.get(`_data#${usahaId}`) ?? []).length > 1);

	// ID salah -> galat jelas, bukan diam-diam membuat baru.
	process.env.BUKU_SHEETS_ID = 'sheet-tidak-ada-999';
	const { simpanPenanda } = await import('../src/buku/sheets/penanda.ts');
	simpanPenanda(usahaId, { id: '', url: '' });
	let kode = null;
	try {
		await sinkron.pastikanSpreadsheet(usahaId);
	} catch (error) {
		kode = error.kode;
	}
	cek('BUKU_SHEETS_ID salah -> tidak_ditemukan', kode === 'tidak_ditemukan', kode);

	delete process.env.BUKU_SHEETS_ID;
	simpanPenanda(usahaId, { id: idPemilik, url: `https://docs.google.com/spreadsheets/d/${idPemilik}/edit` });
}

// ---------------------------------------------------------------------------
// 12. BUKU_SHEETS_FOLDER_ID: spreadsheet baru dipindah ke folder pemilik
// ---------------------------------------------------------------------------
bagian('12. BUKU_SHEETS_FOLDER_ID memindahkan spreadsheet baru ke folder');
{
	// Penanda dikosongkan supaya bot benar-benar harus membuat spreadsheet baru.
	// (atur_usaha untuk pemilik yang sama mengembalikan buku yang sudah ada, jadi
	// tidak bisa dipakai untuk membuat buku kedua di uji ini.)
	const { simpanPenanda } = await import('../src/buku/sheets/penanda.ts');
	simpanPenanda(usahaId, { id: '', url: '' });

	process.env.BUKU_SHEETS_FOLDER_ID = 'https://drive.google.com/drive/folders/folder-pemilik-7';
	const sebelumPindah = panggilanPindah;
	const info = await sinkron.pastikanSpreadsheet(usahaId);
	cek('spreadsheet baru dibuat', Boolean(info.id) && info.id !== 'sheet-pemilik-1', info.id);
	cek('berkas dipindah ke folder (PATCH addParents)', panggilanPindah === sebelumPindah + 1, panggilanPindah);
	cek('folder yang dipakai = ID dari URL', folder.get(`berkas:${info.id}`) === 'folder-pemilik-7', folder.get(`berkas:${info.id}`));

	// Folder salah -> galat jelas dan menyebut foldernya.
	simpanPenanda(usahaId, { id: '', url: '' });
	const asli = globalThis.fetch;
	globalThis.fetch = async (url, init = {}) => {
		if (String(url).includes('drive/v3/files') && (init.method ?? 'GET') === 'PATCH') {
			return json({ error: { message: 'File not found: folder-xyz.' } }, 404);
		}
		return asli(url, init);
	};
	let kode = null;
	let pesan = '';
	try {
		await sinkron.pastikanSpreadsheet(usahaId);
	} catch (error) {
		kode = error.kode;
		pesan = error.message;
	}
	globalThis.fetch = asli;
	cek('folder tidak bisa dipakai -> folder_tidak_siap', kode === 'folder_tidak_siap', kode);
	cek('pesan menyebut BUKU_SHEETS_FOLDER_ID', /BUKU_SHEETS_FOLDER_ID/.test(pesan), pesan);

	delete process.env.BUKU_SHEETS_FOLDER_ID;
	simpanPenanda(usahaId, { id: '', url: '' });
}

// ---------------------------------------------------------------------------
// 13. Fitur mati = nol panggilan
// ---------------------------------------------------------------------------
bagian('13. BUKU_SHEETS=false tidak menyentuh Google');
{
	process.env.BUKU_SHEETS = 'false';
	const r = await sinkron.sinkronUsaha(usahaId);
	cek('sinkron mengembalikan kode mati', r.ok === false && r.kode === 'mati', r.kode);
	const semua = await sinkron.sinkronSemua();
	cek('sinkronSemua kosong saat mati', semua.length === 0, semua.length);
	process.env.BUKU_SHEETS = 'true';
}

// ---------------------------------------------------------------------------
// 14. Multi-buku: cermin satu buku tidak memuat baris anak buku lain
// ---------------------------------------------------------------------------
bagian('14. Cermin satu buku tidak memuat baris jurnal buku lain');
{
	// Kasus nyata dari panel: `jurnal_baris` tidak punya kolom usaha_id dan
	// dulu TIDAK terdaftar sebagai tabel anak, jadi seluruh baris SEMUA buku
	// ikut tercermin. Sheet satu buku lalu memuat baris yang induknya tidak
	// ada, dan pemulihan ditolak "melanggar relasi antar tabel" padahal pemilik
	// tidak menyentuh apa pun. Uji ini mengunci perbaikannya.
	const OWNER2 = OWNER;
	const b2 = await baca(aturUsahaTool(OWNER2).run({
		data: { nama: 'Buku Kedua', jenis_usaha: 'dagang', saldo_awal: 1_000_000, baru: true },
	}));
	cek('buku kedua dibuat', b2.output.ok === true, b2.output.usaha_id);
	const usaha2 = b2.output.usaha_id;

	// `baru` memindahkan buku aktif ke buku kedua, jadi transaksi berikutnya
	// masuk ke buku kedua. Setelah itu pindah balik ke buku pertama.
	for (let i = 0; i < 3; i += 1) {
		await baca(catatTransaksiTool(OWNER2).run({
			data: { jenis: 'keluar', jumlah: 10_000, keterangan: `b2-${i}`, kategori: 'Pembelian' },
		}));
	}
	const balik = await baca(pilihBukuTool(OWNER2).run({ data: { id: usahaId } }));
	cek('kembali ke buku pertama', balik.output.ok === true, balik.output.usaha_id);
	await baca(catatTransaksiTool(OWNER).run({
		data: { jenis: 'keluar', jumlah: 7_000, keterangan: 'b1-tambahan', kategori: 'Pembelian' },
	}));

	const k = koneksiBuku();
	const totalBarisDb = k.prepare('SELECT COUNT(*) AS n FROM jurnal_baris').get().n;
	cek('database berisi baris jurnal dari dua buku', totalBarisDb > 0 && usaha2 !== usahaId, {
		totalBarisDb,
		buku1: usahaId,
		buku2: usaha2,
	});

	for (const id of [usahaId, usaha2]) {
		const { baris } = sinkron.susunDataCermin(k, id);
		const rows = baris.slice(1);
		const jurnalBaris = rows.filter((r) => r[0] === 'jurnal_baris');
		const idsJurnal = new Set(rows.filter((r) => r[0] === 'jurnal').map((r) => String(JSON.parse(r[2]).id)));
		const yatim = jurnalBaris.filter((r) => !idsJurnal.has(String(JSON.parse(r[2]).jurnal_id)));
		const harap = Number(
			k
				.prepare('SELECT COUNT(*) AS n FROM jurnal_baris WHERE jurnal_id IN (SELECT id FROM jurnal WHERE usaha_id = ?)')
				.get(id).n,
		);
		cek(`buku ${id}: jurnal_baris tercermin hanya milik buku itu`, jurnalBaris.length === harap, {
			cermin: jurnalBaris.length,
			harap,
			totalDb: totalBarisDb,
		});
		cek(`buku ${id}: tidak ada jurnal_baris yatim di cermin`, yatim.length === 0, yatim.length);
	}

	// Sinkron + pemulihan buku pertama harus lolos. Sebelum perbaikan, langkah
	// ini gagal di PRAGMA foreign_key_check dengan "melanggar relasi".
	const s = await sinkron.sinkronUsaha(usahaId, { paksa: true });
	cek('sinkron buku pertama berhasil', s.ok === true, s.kode ?? s.alasan);
	const t = await pulih.terapkanPulihSheet(usahaId, { paksa: true });
	cek('pemulihan buku pertama tidak ditolak relasi', t.ok === true, { kode: t.kode, alasan: t.alasan });
	if (t.ok) {
		const dbHasil = new DatabaseSync(resolve(AKAR, 'restore-sheets', t.stamp, 'pembukuan.db'), { readOnly: true });
		const nJ = dbHasil.prepare('SELECT COUNT(*) AS n FROM jurnal').get().n;
		const nB = dbHasil.prepare('SELECT COUNT(*) AS n FROM jurnal_baris').get().n;
		const debit = dbHasil.prepare('SELECT SUM(debit) AS n FROM jurnal_baris').get().n;
		const kredit = dbHasil.prepare('SELECT SUM(kredit) AS n FROM jurnal_baris').get().n;
		dbHasil.close();
		cek('hasil pulih: baris jurnal = 2 x jurnal buku itu', nB === nJ * 2, { nJ, nB });
		cek('hasil pulih: tetap balance', debit === kredit, { debit, kredit });
	}
	rmSync(resolve(AKAR, 'restore-sheets'), { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// 15. Sheet kotor dari cermin versi lama: baris yatim dibuang, bukan menolak
// ---------------------------------------------------------------------------
bagian('15. Sheet berisi baris yatim (cermin lama) tetap bisa dipulihkan');
{
	// Meniru sheet di panel: tab _data memuat baris jurnal_baris milik buku LAIN
	// (cermin versi lama menulis semua buku ke satu sheet). Induknya tidak ada di
	// sheet ini, jadi dulu pemulihan ditolak "melanggar relasi antar tabel".
	await sinkron.sinkronUsaha(usahaId, { paksa: true });
	const id = sinkron.spreadsheetTersimpan(usahaId);
	const tab = sheet.get(id).tab;
	const data = tab.get(`_data#${usahaId}`);

	// Sisipkan baris jurnal_baris "milik buku lain": jurnal_id 999999 tidak ada.
	// Kolom mengikuti baris jurnal_baris yang sudah ada supaya bentuknya sah.
	const contoh = data.find((r) => r[0] === 'jurnal_baris');
	const asing = JSON.parse(contoh[2]);
	asing.id = 999001;
	asing.jurnal_id = 999999;
	data.push(['jurnal_baris', '999001', JSON.stringify(asing)]);
	tab.set(`_data#${usahaId}`, data);

	// Status ikut disesuaikan: cermin versi lama juga menghitung baris yatim,
	// jadi jumlah_baris_data memang lebih besar dari jumlah baris sah. Itu yang
	// membuat pembanding jumlah baris tetap bisa membedakan "baris yatim
	// dimaafkan" dari "baris sah hilang".
	const status = tab.get(`Status#${usahaId}`);
	const idxBaris = status.findIndex((r) => r[0] === 'jumlah_baris_data');
	const asliBaris = status[idxBaris][1];
	status[idxBaris] = ['jumlah_baris_data', String(data.length - 1)];
	tab.set(`Status#${usahaId}`, status);
	cek('sheet dibuat berisi baris yatim', Number(status[idxBaris][1]) === data.length - 1, {
		jumlah_baris_data: status[idxBaris][1],
		baris: data.length - 1,
	});

	const hasil = await pulih.terapkanPulihSheet(usahaId, { paksa: true });
	cek('pemulihan TIDAK ditolak karena relasi', hasil.ok === true, { kode: hasil.kode, alasan: hasil.alasan });
	cek('baris yatim dilaporkan, bukan hilang diam-diam', (hasil.dibuang ?? []).length > 0, hasil.dibuang);
	cek(
		'laporan menyebut jurnal_baris',
		(hasil.dibuang ?? []).some((d) => d.tabel === 'jurnal_baris'),
		hasil.dibuang,
	);

	if (hasil.ok) {
		const dbHasil = new DatabaseSync(resolve(AKAR, 'restore-sheets', hasil.stamp, 'pembukuan.db'), {
			readOnly: true,
		});
		const yatim = dbHasil.prepare('SELECT COUNT(*) AS n FROM jurnal_baris WHERE jurnal_id = 999999').get().n;
		const nJ = dbHasil.prepare('SELECT COUNT(*) AS n FROM jurnal').get().n;
		const nB = dbHasil.prepare('SELECT COUNT(*) AS n FROM jurnal_baris').get().n;
		dbHasil.close();
		cek('baris yatim tidak ikut masuk database', yatim === 0, yatim);
		cek('baris sah tetap utuh (2 baris per jurnal)', nB === nJ * 2, { nJ, nB });
	}
	rmSync(resolve(AKAR, 'restore-sheets'), { recursive: true, force: true });

	// Pagar tetap berlaku: kalau baris SAH hilang, jumlahnya tidak cocok dengan
	// Status dan pemulihan harus ditolak — bukan dimaafkan sebagai "yatim".
	// Baris yatim tetap ada (supaya jalur "dibuang" aktif), tapi satu baris
	// jurnal_baris sah dihapus, jadi hitungan tidak lagi cocok.
	const tanpaSatu = data.filter((r, i) => i > 0 && !(r[0] === 'jurnal_baris' && r[1] === '999001'));
	const contohBaris = tanpaSatu.findIndex((r) => r[0] === 'jurnal_baris');
	tanpaSatu.splice(contohBaris, 1);
	tanpaSatu.push(['jurnal_baris', '999001', JSON.stringify(asing)]);
	tab.set(`_data#${usahaId}`, tanpaSatu);
	const statusBersih = tab.get(`Status#${usahaId}`);
	const ditolak = await pulih.terapkanPulihSheet(usahaId, { paksa: true });
	cek('baris sah hilang -> tetap ditolak', ditolak.ok === false, { kode: ditolak.kode, alasan: ditolak.alasan });
	cek('alasan menyebut jumlah baris', /jumlah baris/i.test(ditolak.alasan ?? ''), ditolak.alasan);
	rmSync(resolve(AKAR, 'restore-sheets'), { recursive: true, force: true });

	// Pulihkan isi sheet supaya bagian berikutnya tidak terpengaruh.
	statusBersih[idxBaris] = ['jumlah_baris_data', asliBaris];
	tab.set(`Status#${usahaId}`, statusBersih);
	tab.set(`_data#${usahaId}`, data.filter((r) => !(r[0] === 'jurnal_baris' && r[1] === '999001')));
	await sinkron.sinkronUsaha(usahaId, { paksa: true });
}

// ---------------------------------------------------------------------------
// 11. pulihkan-boot.mjs benar-benar menukar database saat boot
// ---------------------------------------------------------------------------
bagian('11. Boot menukar database dari sheet (cadangan dibuat, rencana dibersihkan)');
{
	const { mkdtempSync, copyFileSync, writeFileSync, readdirSync } = await import('node:fs');
	const { tmpdir } = await import('node:os');
	const { spawnSync } = await import('node:child_process');

	const KERJA = mkdtempSync(resolve(tmpdir(), 'uji-boot-sheets-'));
	const DATA = resolve(KERJA, 'data');
	mkdirSync(resolve(DATA, 'restore-sheets', '20260101-000000'), { recursive: true });

	// Database "sekarang" dan database "hasil pulih" sengaja berbeda isinya,
	// supaya penukaran bisa dibuktikan dari isi, bukan dari keberadaan berkas.
	const dbSekarang = new DatabaseSync(resolve(DATA, 'pembukuan.db'));
	dbSekarang.exec("CREATE TABLE jejak (id INTEGER PRIMARY KEY, isi TEXT); INSERT INTO jejak (isi) VALUES ('lama');");
	dbSekarang.close();

	const staging = resolve(DATA, 'restore-sheets', '20260101-000000', 'pembukuan.db');
	const dbBaru = new DatabaseSync(staging);
	dbBaru.exec(
		"CREATE TABLE jejak (id INTEGER PRIMARY KEY, isi TEXT); INSERT INTO jejak (isi) VALUES ('baru-1'), ('baru-2');",
	);
	dbBaru.close();

	writeFileSync(
		resolve(DATA, 'restore-sheets', 'rencana.json'),
		JSON.stringify({ stamp: '20260101-000000', usaha_id: 1, per_tabel: [{ tabel: 'jejak', baris: 2 }], sidik: 'x' }),
		'utf8',
	);

	const boot = spawnSync(process.execPath, [resolve(process.cwd(), 'pulihkan-boot.mjs')], {
		cwd: KERJA,
		encoding: 'utf8',
	});
	cek('pulihkan-boot keluar tanpa galat', boot.status === 0, { status: boot.status, err: boot.stderr });
	cek('pesan menyebut rencana sheets', /rencana sheets ditemukan/.test(boot.stdout ?? ''), boot.stdout);

	const sesudah = new DatabaseSync(resolve(DATA, 'pembukuan.db'), { readOnly: true });
	const isi = sesudah.prepare('SELECT isi FROM jejak ORDER BY id').all().map((r) => r.isi);
	sesudah.close();
	cek('database ditukar ke isi sheet', isi.join(',') === 'baru-1,baru-2', isi);

	cek(
		'database lama disimpan sebagai cadangan',
		readdirSync(KERJA).some((n) => n.startsWith('pembukuan.sebelum-pulih-')),
		readdirSync(KERJA),
	);
	cek('laporan.json ditulis', existsSync(resolve(DATA, 'restore-sheets', 'laporan.json')));
	cek('rencana.json dibersihkan', !existsSync(resolve(DATA, 'restore-sheets', 'rencana.json')));
	cek('folder staging dibersihkan', !existsSync(resolve(DATA, 'restore-sheets', '20260101-000000')));

	// Tanpa rencana: tidak melakukan apa pun (boot normal tidak tersentuh).
	const boot2 = spawnSync(process.execPath, [resolve(process.cwd(), 'pulihkan-boot.mjs')], {
		cwd: KERJA,
		encoding: 'utf8',
	});
	cek('tanpa rencana: keluar bersih', boot2.status === 0, boot2.status);
	cek('tanpa rencana: tidak ada baris [pulih]', !/\[pulih\]/.test(boot2.stdout ?? ''), boot2.stdout);

	rmSync(KERJA, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

// ---------------------------------------------------------------------------
// 12. Penanda Sheets ikut paket backup (supaya pulih tidak membuat sheet baru)
// ---------------------------------------------------------------------------
bagian('12. data/sheets.json ikut paket backup');
{
	const { mkdtempSync, writeFileSync, readdirSync } = await import('node:fs');
	const { tmpdir } = await import('node:os');
	const { buatPaket, bacaZip } = await import('../src/backup/paket.ts');
	const { enkripsi, dekripsi } = await import('../src/backup/enkripsi.ts');

	// Paket butuh minimal satu database; pakai salinan DB pembukuan uji.
	const DIR_UJI = mkdtempSync(resolve(tmpdir(), 'uji-paket-sheets-'));
	mkdirSync(resolve(DIR_UJI, 'data'), { recursive: true });
	copyFileSync(
		resolve(AKAR, 'pembukuan.db'),
		resolve(DIR_UJI, 'data', 'pembukuan.db'),
	);
	const penanda = { '1': { id: 'sheet-abc', url: 'https://docs.google.com/spreadsheets/d/sheet-abc/edit' } };
	writeFileSync(resolve(DIR_UJI, 'data', 'sheets.json'), JSON.stringify(penanda), 'utf8');

	process.env.BACKUP_PASSPHRASE = 'frasa-uji-sheets';
	const hasil = buatPaket({
		mode: 'ringkas',
		dirData: resolve(DIR_UJI, 'data'),
		dirAuth: resolve(DIR_UJI, 'auth-kosong'),
		dirTujuan: resolve(DIR_UJI, 'paket'),
	});
	cek('paket dibuat', hasil.ok === true, hasil.kode);

	// Passphrase harus masih terpasang saat membaca; kunci diturunkan darinya.
	const mentah = readFileSync(hasil.jalur);
	const entri = bacaZip(dekripsi(mentah));
	const nama = entri.map((e) => e.nama);
	cek('paket memuat data/sheets.json', nama.includes('data/sheets.json'), nama);

	const isi = JSON.parse(entri.find((e) => e.nama === 'data/sheets.json').data.toString('utf8'));
	cek('isi penanda terbaca utuh', isi['1']?.id === 'sheet-abc', isi);

	// Tanpa berkas penanda (fitur belum dipakai), paket tetap sah.
	rmSync(resolve(DIR_UJI, 'data', 'sheets.json'), { force: true });
	const tanpa = buatPaket({
		mode: 'ringkas',
		dirData: resolve(DIR_UJI, 'data'),
		dirAuth: resolve(DIR_UJI, 'auth-kosong'),
		dirTujuan: resolve(DIR_UJI, 'paket'),
	});
	cek('tanpa penanda: paket tetap dibuat', tanpa.ok === true, tanpa.kode);
	const entri2 = bacaZip(dekripsi(readFileSync(tanpa.jalur))).map((e) => e.nama);
	cek('tanpa penanda: tidak ada entri kosong', !entri2.includes('data/sheets.json'), entri2.length);
	delete process.env.BACKUP_PASSPHRASE;

	rmSync(DIR_UJI, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

// ---------------------------------------------------------------------------
// 16. Dua buku dalam SATU spreadsheet: tab per buku, tidak saling menimpa
// ---------------------------------------------------------------------------
bagian('16. Dua buku dalam satu spreadsheet memakai tab sendiri-sendiri');
{
	// Kasus nyata: BUKU_SHEETS_ID memaksa SEMUA buku menulis ke satu spreadsheet.
	// Dulu `tulisTab()` mengosongkan seluruh tab, jadi buku 2 menimpa cermin
	// buku 1 dan buku 1 hilang dari sheet (database SQLite-nya tetap utuh).
	const idBersama = 'sheet-bersama-1';
	sheet.set(idBersama, {
		judul: 'Pembukuan dua buku',
		url: `https://docs.google.com/spreadsheets/d/${idBersama}/edit`,
		tab: new Map(),
	});
	process.env.BUKU_SHEETS_ID = idBersama;

	const usaha2 = 2; // dibuat di bagian 14
	const s1 = await sinkron.sinkronUsaha(usahaId, { paksa: true });
	cek('buku 1 sinkron ke spreadsheet bersama', s1.ok === true, s1.kode ?? s1.alasan);
	const barisBuku1 = (sheet.get(idBersama).tab.get(`_data#${usahaId}`) ?? []).length;

	const s2 = await sinkron.sinkronUsaha(usaha2, { paksa: true });
	cek('buku 2 sinkron ke spreadsheet yang sama', s2.ok === true, s2.kode ?? s2.alasan);
	cek('kedua buku menunjuk spreadsheet yang sama', sinkron.spreadsheetTersimpan(usaha2) === idBersama);

	const tab = sheet.get(idBersama).tab;
	cek(
		'tab kedua buku ada bersamaan',
		[usahaId, usaha2].every((id) =>
			['_data', 'Buku', 'Rekap', 'Status'].every((n) => tab.has(`${n}#${id}`)),
		),
		[...tab.keys()],
	);
	cek('buku 1 TIDAK ditimpa buku 2', (tab.get(`_data#${usahaId}`) ?? []).length === barisBuku1, {
		sebelum: barisBuku1,
		sesudah: (tab.get(`_data#${usahaId}`) ?? []).length,
	});

	// Daftar menyebut kedua buku, dan pemulihan mengembalikan keduanya.
	const daftar = tab.get('Daftar') ?? [];
	const idDaftar = daftar.slice(1).map((r) => Number(r[0]));
	cek('Daftar memuat dua buku', idDaftar.includes(usahaId) && idDaftar.includes(usaha2), idDaftar);

	const pulih2 = await pulih.terapkanPulihSheet([usahaId, usaha2], { paksa: true });
	cek('pemulihan dua buku berhasil', pulih2.ok === true, pulih2.kode ?? pulih2.alasan);
	cek('kedua buku ikut dipulihkan', (pulih2.usaha_ids ?? []).length === 2, pulih2.usaha_ids);
	if (pulih2.ok) {
		const dbHasil = new DatabaseSync(resolve(AKAR, 'restore-sheets', pulih2.stamp, 'pembukuan.db'), {
			readOnly: true,
		});
		const nUsaha = dbHasil.prepare('SELECT COUNT(*) AS n FROM usaha').get().n;
		const nJurnal = dbHasil.prepare('SELECT COUNT(*) AS n FROM jurnal').get().n;
		const perBuku = dbHasil.prepare('SELECT usaha_id, COUNT(*) AS n FROM jurnal GROUP BY usaha_id').all();
		dbHasil.close();
		cek('database hasil memuat dua buku', nUsaha === 2, nUsaha);
		cek('database hasil memuat jurnal kedua buku', perBuku.length === 2, perBuku);
		cek('tidak ada buku yang kehilangan jurnal', nJurnal >= 8, nJurnal);
	}
	rmSync(resolve(AKAR, 'restore-sheets'), { recursive: true, force: true });

	// Migrasi sheet versi lama: satu spreadsheet hanya punya tab tanpa akhiran.
	// Setelah sinkron, tab itu harus DIPINDAHNAMakan, bukan diduplikasi.
	//
	// Pemilik tab lama dibaca dari isinya (`usaha_id` di Status), jadi sheet lama
	// yang sungguhan selalu bisa dikenali: versi lama selalu menulis kunci itu.
	const idLama = 'sheet-lama-1';
	sheet.set(idLama, {
		judul: 'Sheet versi lama',
		url: `https://docs.google.com/spreadsheets/d/${idLama}/edit`,
		tab: new Map([
			['_data', [['tabel', 'id', 'json']]],
			['Buku', [['tanggal']]],
			['Rekap', [['bulan']]],
			['Status', [['kunci', 'nilai'], ['usaha_id', String(usahaId)], ['sidik', 'basi']]],
		]),
	});
	process.env.BUKU_SHEETS_ID = idLama;
	const s3 = await sinkron.sinkronUsaha(usahaId, { paksa: true });
	cek('sinkron ke sheet versi lama berhasil', s3.ok === true, s3.kode ?? s3.alasan);
	const tabLama = sheet.get(idLama).tab;
	cek(
		'tab lama dipindahnamakan ke berakhiran id buku',
		['_data', 'Buku', 'Rekap', 'Status'].every((n) => !tabLama.has(n)) &&
			['_data', 'Buku', 'Rekap', 'Status'].every((n) => tabLama.has(`${n}#${usahaId}`)),
		[...tabLama.keys()],
	);

	// Tab lama milik buku LAIN tidak boleh dipindahnamakan: kalau dipindah, buku
	// ini akan menimpanya pada sinkron yang sama dan salinan buku pemiliknya
	// hilang. Tab lama harus dibiarkan utuh.
	const idAsing = 'sheet-lama-asing';
	const barisAsing = [['tabel', 'id', 'json'], ['usaha', '9', '{"id":9,"nama":"Buku Lain"}']];
	sheet.set(idAsing, {
		judul: 'Sheet milik buku lain',
		url: `https://docs.google.com/spreadsheets/d/${idAsing}/edit`,
		tab: new Map([
			['_data', barisAsing],
			['Status', [['kunci', 'nilai'], ['usaha_id', '9']]],
		]),
	});
	process.env.BUKU_SHEETS_ID = idAsing;
	const s4 = await sinkron.sinkronUsaha(usahaId, { paksa: true });
	cek('sinkron ke sheet berisi buku lain tetap berhasil', s4.ok === true, s4.kode ?? s4.alasan);
	const tabAsing = sheet.get(idAsing).tab;
	cek('tab lama buku lain TIDAK dipindahnamakan', tabAsing.has('_data') && tabAsing.has('Status'), [
		...tabAsing.keys(),
	]);
	cek('tab lama buku lain tidak ditimpa', JSON.stringify(tabAsing.get('_data')) === JSON.stringify(barisAsing));
	cek(
		'tab buku ini tetap dibuat di samping tab lama',
		['_data', 'Buku', 'Rekap', 'Status'].every((n) => tabAsing.has(`${n}#${usahaId}`)),
		[...tabAsing.keys()],
	);

	delete process.env.BUKU_SHEETS_ID;
	// Kembalikan penanda buku 1 ke spreadsheet-nya sendiri supaya bagian
	// berikutnya (paket backup) tidak ikut memakai sheet bersama.
	await sinkron.sinkronUsaha(usahaId, { paksa: true });
}

tutupBukuDb();
console.log(`\n${lulus} cek lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);

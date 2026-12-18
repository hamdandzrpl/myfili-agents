// Uji dengan MODEL SUNGGUHAN lewat HTTP (bukan stub) untuk gambar dashboard.
// Jalankan dari sandbox/: node test/uji-model-nyata-dashboard.mjs
//
// Ini BUKAN bagian test\jalankan-semua-uji.cmd: memanggil model berbayar dan
// butuh jaringan. Jalankan SEKALI sebelum menyatakan Sesi D selesai.
//
// Yang dibuktikan (semuanya dari DATABASE, bukan dari kalimat model):
//   1. Model sungguhan memanggil tool pencatatan untuk pesan berisi 2 transaksi.
//   2. Setelah pesan itu, tepat SATU gambar dashboard masuk antrean kirim.
//   3. Model mematikan gambar saat user bilang "jangan kirim gambar terus".
//   4. Setelah dimatikan, pencatatan berikutnya TIDAK menghasilkan gambar.
//
// Catatan: WA_ENABLED=false, jadi gambar TIDAK benar-benar dikirim ke WhatsApp.
// Yang diperiksa adalah baris antrean di database, yang memang jalur kirimnya.

import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';

const { DatabaseSync: DatabaseSyncModul } = await import('node:sqlite');

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'uji-nyata-dashboard');
const PORT = 5098;
const OWNER = '628111222333@s.whatsapp.net';
const DB_BUKU = resolve(DIR, 'data', 'pembukuan.db');
const DB_AGEN = resolve(DIR, 'data', 'agent.db');

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
};

rmSync(DIR, { recursive: true, force: true });
mkdirSync(resolve(DIR, 'data'), { recursive: true });

const anak = [];
function jalankan(nama, file, args, env) {
	const fd = openSync(resolve(DIR, `${nama}.log`), 'w');
	const p = spawn(process.execPath, [file, ...args], {
		cwd: DIR,
		env: { ...process.env, ...env },
		stdio: ['ignore', fd, fd],
	});
	closeSync(fd);
	anak.push(p);
	return {
		proses: p,
		log: () => {
			try {
				return readFileSync(resolve(DIR, `${nama}.log`), 'utf8');
			} catch {
				return '';
			}
		},
	};
}

async function tunggu(batas, fn, jeda = 500) {
	const akhir = Date.now() + batas;
	for (;;) {
		if (await fn()) return true;
		if (Date.now() > akhir) return false;
		await tidur(jeda);
	}
}

async function healthz() {
	try {
		const r = await fetch(`http://127.0.0.1:${PORT}/healthz`, { signal: AbortSignal.timeout(1500) });
		return r.ok;
	} catch {
		return false;
	}
}

async function kirim(jid, body) {
	const { createFlueClient } = await import('@flue/sdk');
	const klien = createFlueClient({ url: `http://127.0.0.1:${PORT}/agents/agent/${encodeURIComponent(jid)}` });
	try {
		const terima = await klien.dispatch({ message: { kind: 'user', body } });
		const balasan = await klien.read(terima);
		return (balasan.text ?? '').trim();
	} catch (error) {
		return `__ERROR__: ${error instanceof Error ? error.message : String(error)}`;
	}
}

function bukaAgen() {
	if (!existsSync(DB_AGEN)) return undefined;
	const koneksi = new DatabaseSyncModul(DB_AGEN);
	return {
		semua: (kueri, ...args) => koneksi.prepare(kueri).all(...args),
		satu: (kueri, ...args) => koneksi.prepare(kueri).get(...args),
		tutup: () => koneksi.close(),
	};
}

function bukaBuku() {
	if (!existsSync(DB_BUKU)) return undefined;
	const koneksi = new DatabaseSyncModul(DB_BUKU);
	return {
		semua: (kueri, ...args) => koneksi.prepare(kueri).all(...args),
		satu: (kueri, ...args) => koneksi.prepare(kueri).get(...args),
		tutup: () => koneksi.close(),
	};
}

// Jumlah gambar dashboard yang masuk antrean untuk satu nomor.
function gambarDiAntrean() {
	const db = bukaAgen();
	if (!db) return 0;
	try {
		const baris = db.satu("SELECT COUNT(*) AS n FROM outbox WHERE jenis = 'gambar' AND tujuan = ?", OWNER);
		return Number(baris?.n ?? 0);
	} finally {
		db.tutup();
	}
}

function jurnalFinal() {
	const db = bukaBuku();
	if (!db) return 0;
	try {
		return Number(db.satu("SELECT COUNT(*) AS n FROM jurnal WHERE status = 'final'")?.n ?? 0);
	} finally {
		db.tutup();
	}
}

function pengaturanDashboard() {
	const db = bukaBuku();
	if (!db) return undefined;
	try {
		const baris = db.satu("SELECT nilai FROM pengaturan WHERE kunci = 'dashboard_kirim'");
		return baris?.nilai;
	} finally {
		db.tutup();
	}
}

let server;
try {
	// Model sungguhan dari .env sandbox; WhatsApp dan jadwal dimatikan supaya
	// tidak ada pesan keluar. boot.mjs dipakai karena itulah yang membaca .env,
	// persis jalur panel Pterodactyl.
	server = jalankan('server', resolve(AKAR, 'boot.mjs'), [], {
		PORT: String(PORT),
		WA_ENABLED: 'false',
		JADWAL_ENABLED: 'false',
		BUKU_ENABLED: 'true',
		BUKU_GAJI: 'false',
		BUKU_DB: DB_BUKU,
		MEMORI_DB: DB_AGEN,
	});

	const hidup = await tunggu(60_000, healthz);
	cek('server produksi hidup', hidup === true);
	if (!hidup) {
		console.log('\n--- log server ---\n' + server.log().slice(-4000));
		throw new Error('server tidak hidup');
	}

	console.log('\n== percakapan 1: menyiapkan usaha ==');
	const setup = await kirim(
		OWNER,
		'Saya mau mulai pembukuan usaha sembako bernama Toko Kilat. Jenisnya dagang, bukan PKP. Kas awal 8.000.000.',
	);
	console.log(`balasan model: ${setup.slice(0, 400)}`);
	await tunggu(120_000, () => jurnalFinal() > 0 || Boolean(pengaturanDashboard()) || existsSync(DB_BUKU));

	// Kalau model belum mencatat saldo awal, minta eksplisit. Uji ini tentang
	// gambar dashboard, bukan urutan onboarding.
	if (jurnalFinal() === 0) {
		const awal = await kirim(OWNER, 'Catat saldo awal kas 8.000.000 tanggal 2026-11-01.');
		console.log(`balasan model (saldo awal): ${awal.slice(0, 400)}`);
	}
	const gambarAwal = gambarDiAntrean();

	console.log('\n== percakapan 2: dua transaksi dalam satu pesan ==');
	const dua = await kirim(
		OWNER,
		'Tanggal 2026-11-12 catat dua transaksi: jual barang tunai masuk kas 450.000, lalu beli bensin keluar kas 60.000.',
	);
	console.log(`balasan model: ${dua.slice(0, 700)}`);

	// useAgentFinish selesai setelah balasan; beri waktu untuk render sharp.
	await tunggu(30_000, () => gambarDiAntrean() > gambarAwal, 500);
	const gambarSetelahDua = gambarDiAntrean();
	cek('model mencatat transaksi (jurnal bertambah)', jurnalFinal() >= 2, jurnalFinal());
	cek(
		'tempat satu gambar dashboard untuk satu pesan berisi dua transaksi',
		gambarSetelahDua - gambarAwal === 1,
		{ sebelum: gambarAwal, sesudah: gambarSetelahDua },
	);

	// Berkas gambar harus benar-benar ada di disk dan berukuran wajar.
	{
		const db = bukaAgen();
		const baris = db
			? db.satu("SELECT berkas, nama, mime FROM outbox WHERE jenis = 'gambar' AND tujuan = ? ORDER BY id DESC", OWNER)
			: undefined;
		db?.tutup();
		const jalur = baris?.berkas ? resolve(DIR, baris.berkas) : '';
		cek('baris gambar menunjuk berkas PNG', String(baris?.mime ?? '') === 'image/png', baris?.mime);
		cek('berkas gambar ada di disk', Boolean(jalur) && existsSync(jalur), jalur);
		if (jalur && existsSync(jalur)) {
			const isi = readFileSync(jalur);
			cek('berkas gambar tanda tangan PNG', isi.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', isi.length);
		}
	}

	console.log('\n== percakapan 3: user minta berhenti dikirimi gambar ==');
	const matikan = await kirim(OWNER, 'Jangan kirim gambar terus, cukup teks saja.');
	console.log(`balasan model: ${matikan.slice(0, 500)}`);
	await tidur(1500);
	cek('pilihan gambar tersimpan mati', pengaturanDashboard() === '0', pengaturanDashboard());

	const gambarSebelumMati = gambarDiAntrean();
	console.log('\n== percakapan 4: mencatat lagi setelah gambar dimatikan ==');
	const lagi = await kirim(OWNER, 'Tanggal 2026-11-13 catat jual barang tunai masuk kas 200.000.');
	console.log(`balasan model: ${lagi.slice(0, 500)}`);
	await tidur(4000);
	cek('pencatatan tetap jalan saat gambar mati', jurnalFinal() >= 3, jurnalFinal());
	cek(
		'tidak ada gambar baru saat mode mati',
		gambarDiAntrean() === gambarSebelumMati,
		{ sebelum: gambarSebelumMati, sesudah: gambarDiAntrean() },
	);

	console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
} catch (error) {
	gagal += 1;
	console.error('UJI GAGAL:', error instanceof Error ? error.message : error);
	if (server) console.log('\n--- log server ---\n' + server.log().slice(-5000));
} finally {
	for (const p of anak) {
		if (p.exitCode === null) p.kill();
	}
}

process.exit(gagal === 0 ? 0 : 1);

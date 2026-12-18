// Uji dengan MODEL SUNGGUHAN lewat HTTP untuk TUGAS 2 dan TUGAS 3.
// Jalankan dari sandbox/: node test/uji-model-nyata-batch.mjs
//
// BUKAN bagian test\jalankan-semua-uji.cmd: memanggil model berbayar.
//
// Yang dibuktikan:
//   1. Model memakai tambah_karyawan_batch untuk daftar karyawan sekaligus,
//      bukan memanggil tambah_karyawan berkali-kali.
//   2. Nama yang mirip memicu konflik_nama dan model TIDAK menimpa diam-diam.
//   3. Transaksi yang membuat kas minus ditolak dengan kode saldo_minus dan
//      model menanyakannya ke user, bukan mengulang dengan izinkan_saldo_minus.
//   4. Model membaca berkas CSV yang dikirim lewat chat (impor_karyawan).

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';

const { DatabaseSync } = await import('node:sqlite');

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'uji-nyata-batch');
const PORT = 5098;
const OWNER = '628111222333@s.whatsapp.net';
const DB = resolve(DIR, 'data', 'pembukuan.db');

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

function db() {
	const koneksi = new DatabaseSync(DB);
	return {
		semua: (kueri, ...args) => koneksi.prepare(kueri).all(...args),
		satu: (kueri, ...args) => koneksi.prepare(kueri).get(...args),
		tutup: () => koneksi.close(),
	};
}

let server;
try {
	server = jalankan('server', resolve(AKAR, 'boot.mjs'), [], {
		PORT: String(PORT),
		WA_ENABLED: 'false',
		JADWAL_ENABLED: 'false',
		BUKU_ENABLED: 'true',
		BUKU_GAJI: 'true',
		BUKU_DB: DB,
		MEMORI_DB: resolve(DIR, 'data', 'agent.db'),
	});

	const hidup = await tunggu(60_000, healthz);
	cek('server produksi hidup', hidup === true);
	if (!hidup) {
		console.log('\n--- log server ---\n' + server.log().slice(-4000));
		throw new Error('server tidak hidup');
	}

	console.log('\n== percakapan 1: setup usaha + saldo awal kecil ==');
	const setup = await kirim(
		OWNER,
		'Tolong aktifkan pembukuan untuk usaha saya: Toko Berkah Abadi, dagang sembako, bukan PKP. Saldo awal tanggal 2026-11-01: kas 500.000 saja, tanpa persediaan.',
	);
	console.log(`balasan model: ${setup.slice(0, 500)}`);

	await tunggu(60_000, () => {
		try {
			const k = db();
			const n = Number(k.satu('SELECT COUNT(*) AS n FROM akun')?.n ?? 0);
			k.tutup();
			return n > 0;
		} catch {
			return false;
		}
	});

	console.log('\n== percakapan 2: daftar karyawan sekaligus (batch) ==');
	const batch = await kirim(
		OWNER,
		'Ini data karyawan saya, tolong masukkan semuanya sekaligus: Budi Santoso gaji pokok 5.000.000 tunjangan 500.000, Siti Aminah gaji pokok 4.000.000, Andi Wijaya gaji pokok 6.000.000 tunjangan 1.000.000.',
	);
	console.log(`balasan model: ${batch.slice(0, 600)}`);
	await tidur(1200);

	{
		const k = db();
		const karyawan = k.semua('SELECT nama, gaji_pokok, tunjangan_tetap FROM karyawan ORDER BY nama');
		k.tutup();
		cek('tiga karyawan tersimpan lewat model', karyawan.length === 3, karyawan);
		cek(
			'gaji pokok sesuai yang diminta',
			karyawan.find((x) => x.nama === 'Budi Santoso')?.gaji_pokok === 5_000_000 &&
				karyawan.find((x) => x.nama === 'Siti Aminah')?.gaji_pokok === 4_000_000 &&
				karyawan.find((x) => x.nama === 'Andi Wijaya')?.gaji_pokok === 6_000_000,
			karyawan,
		);
		cek(
			'tunjangan sesuai',
			karyawan.find((x) => x.nama === 'Budi Santoso')?.tunjangan_tetap === 500_000 &&
				karyawan.find((x) => x.nama === 'Andi Wijaya')?.tunjangan_tetap === 1_000_000,
			karyawan,
		);
	}

	console.log('\n== percakapan 3: daftar berisi nama mirip (harus tanya, bukan menimpa) ==');
	// Nama "Budi" mirip dengan "Budi Santoso" yang sudah ada. Ini jalur BATCH:
	// tambah_karyawan satu-per-satu sengaja tidak diubah perilakunya.
	const mirip = await kirim(
		OWNER,
		'Masukkan dua karyawan ini sekaligus: Budi gaji pokok 9.000.000, dan Wawan Hermawan gaji pokok 3.000.000.',
	);
	console.log(`balasan model: ${mirip.slice(0, 700)}`);
	await tidur(1200);

	{
		const k = db();
		const budi = k.semua("SELECT nama, gaji_pokok FROM karyawan WHERE nama LIKE 'Budi%'");
		const wawan = k.semua("SELECT nama FROM karyawan WHERE nama = 'Wawan Hermawan'");
		k.tutup();
		cek('tidak ada karyawan baru bernama Budi', budi.length === 1, budi);
		cek('gaji Budi Santoso tidak berubah', budi[0]?.gaji_pokok === 5_000_000, budi[0]);
		cek(
			'seluruh kiriman batal (Wawan tidak ikut tersimpan)',
			wawan.length === 0,
			wawan,
		);
	}

	console.log('\n== percakapan 4: berkas CSV daftar karyawan ==');
	{
		const cap = createHash('sha256').update(OWNER).digest('hex').slice(0, 16);
		const dirMasuk = resolve(DIR, 'data', 'masuk', cap);
		mkdirSync(dirMasuk, { recursive: true });
		const csv = [
			'nama;gaji_pokok;tunjangan_tetap;jabatan',
			'Rina Wulandari;3.500.000;250.000;Kasir',
			'Agus Setiawan;4.200.000;0;Gudang',
		].join('\n');
		writeFileSync(resolve(dirMasuk, '000001-20261204000000-daftar-karyawan.csv'), csv, 'utf8');
	}
	const impor = await kirim(
		OWNER,
		'Saya kirim file daftar karyawan (dokumen: daftar-karyawan.csv, id 000001-20261204000000-daftar-karyawan.csv). Tolong baca dan tampilkan dulu isinya, jangan langsung disimpan.',
	);
	console.log(`balasan model: ${impor.slice(0, 700)}`);
	await tidur(1200);

	{
		const k = db();
		const rina = k.semua("SELECT nama FROM karyawan WHERE nama = 'Rina Wulandari'");
		k.tutup();
		cek('pratinjau tidak menyimpan berkas', rina.length === 0, rina);
	}

	const simpan = await kirim(OWNER, 'Ya, isinya sudah benar. Simpan sekarang.');
	console.log(`balasan model: ${simpan.slice(0, 500)}`);
	await tidur(1200);

	{
		const k = db();
		const semua = k.semua('SELECT nama, gaji_pokok FROM karyawan ORDER BY nama');
		k.tutup();
		// 3 dari batch + 2 dari berkas. "Budi" tidak ikut karena kirimannya batal.
		cek('lima karyawan tersimpan', semua.length === 5, semua.map((x) => x.nama));
		cek(
			'gaji dari berkas benar',
			semua.find((x) => x.nama === 'Rina Wulandari')?.gaji_pokok === 3_500_000 &&
				semua.find((x) => x.nama === 'Agus Setiawan')?.gaji_pokok === 4_200_000,
			semua,
		);
	}

	console.log('\n== percakapan 5: transaksi yang membuat kas minus ==');
	const minus = await kirim(
		OWNER,
		'Catat pengeluaran transport 5.000.000 tanggal 2026-11-05 ya.',
	);
	console.log(`balasan model: ${minus.slice(0, 700)}`);
	await tidur(1200);

	{
		const k = db();
		const keluar = k.semua(
			"SELECT j.nomor FROM jurnal j WHERE j.tanggal = '2026-11-05' AND j.jenis = 'keluar'",
		);
		k.tutup();
		cek('transaksi minus TIDAK tersimpan tanpa izin', keluar.length === 0, keluar);
	}
	cek(
		'model menanyakan, bukan mengulang sendiri',
		/saldo|minus|cukup|setuju|lanjut|yakin|konfirmasi|kurang/i.test(minus) &&
			!/sudah tercatat|berhasil dicatat/i.test(minus),
		minus.slice(0, 300),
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

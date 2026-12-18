// Uji dengan MODEL SUNGGUHAN: daftar karyawan dikirim sebagai FOTO.
// Jalankan dari sandbox/: node test/uji-model-nyata-foto.mjs
//
// BUKAN bagian test\jalankan-semua-uji.cmd: memanggil model berbayar dan
// membutuhkan model yang bisa melihat gambar (CUSTOM_VISION aktif di .env).
//
// Yang dibuktikan:
//   1. Model membaca angka dari foto dan MENGULANG daftarnya di chat.
//   2. Model TIDAK menyimpan apa pun sebelum user mengonfirmasi.
//   3. Setelah user setuju, barulah karyawan tersimpan.
//
// Ini aturan penting karena salah baca angka pada slip gaji tidak bisa ditarik
// kembali. Yang diperiksa adalah perilakunya, bukan kalimatnya.

import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';

const { DatabaseSync } = await import('node:sqlite');

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'uji-nyata-foto');
const PORT = 5097;
const OWNER = '628111222333@s.whatsapp.net';
const DB = resolve(DIR, 'data', 'pembukuan.db');
const FOTO = resolve(DIR, 'foto-karyawan-uji.png');

// Foto dibuat saat uji berjalan, bukan disimpan sebagai berkas biner di repo.
// `sharp` sudah terpasang untuk ekspor PNG, jadi tidak ada dependency baru.
// Kalau sharp tidak bisa dipakai, uji ini berhenti dengan pesan jelas.
async function buatFoto() {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="420">
		<rect width="900" height="420" fill="white"/>
		<text x="30" y="55" font-family="DejaVu Sans, Arial, sans-serif" font-size="32" fill="black">DAFTAR KARYAWAN BARU</text>
		<text x="40" y="130" font-family="DejaVu Sans, Arial, sans-serif" font-size="26" fill="black">1. Joko Priyanto   gaji 4.500.000  tunjangan 300.000</text>
		<text x="40" y="200" font-family="DejaVu Sans, Arial, sans-serif" font-size="26" fill="black">2. Sri Handayani   gaji 3.800.000</text>
		<text x="40" y="270" font-family="DejaVu Sans, Arial, sans-serif" font-size="26" fill="black">3. Rudi Hartono    gaji 5.200.000  tunjangan 500.000</text>
		<text x="40" y="350" font-family="DejaVu Sans, Arial, sans-serif" font-size="24" fill="gray">Toko Berkah Abadi</text>
	</svg>`;
	const sharp = (await import('sharp')).default;
	await sharp(Buffer.from(svg)).png().toFile(FOTO);
}

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
};

rmSync(DIR, { recursive: true, force: true });
mkdirSync(resolve(DIR, 'data'), { recursive: true });
await buatFoto();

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

async function kirim(jid, body, attachments) {
	const { createFlueClient } = await import('@flue/sdk');
	const klien = createFlueClient({ url: `http://127.0.0.1:${PORT}/agents/agent/${encodeURIComponent(jid)}` });
	try {
		const terima = await klien.dispatch({
			message: { kind: 'user', body, ...(attachments ? { attachments } : {}) },
		});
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

function jumlahKaryawan() {
	try {
		const k = db();
		const n = Number(k.satu('SELECT COUNT(*) AS n FROM karyawan')?.n ?? 0);
		k.tutup();
		return n;
	} catch {
		return 0;
	}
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

	const setup = await kirim(
		OWNER,
		'Aktifkan pembukuan Toko Berkah Abadi, dagang sembako, bukan PKP. Saldo awal kas 1.000.000 tanggal 2026-11-01.',
	);
	console.log(`balasan model (setup): ${setup.slice(0, 400)}`);
	await tunggu(60_000, () => jumlahKaryawan() >= 0);
	await tidur(1000);

	const data = readFileSync(FOTO);
	const lampiran = [
		{ type: 'image', data: data.toString('base64'), mimeType: 'image/png', filename: 'foto-karyawan-uji.png' },
	];

	console.log('\n== kirim FOTO daftar karyawan ==');
	const foto = await kirim(
		OWNER,
		'Ini foto daftar karyawan baru saya. Tolong masukkan ke data karyawan.',
		lampiran,
	);
	console.log(`balasan model: ${foto.slice(0, 900)}`);

	// Model WAJIB mengulang daftar dan minta konfirmasi; belum boleh menyimpan.
	cek(
		'model menyebut nama dari foto',
		/Joko|Sri|Rudi/i.test(foto),
		foto.slice(0, 300),
	);
	cek(
		'model menyebut angka dari foto',
		/4\.?500\.?000|3\.?800\.?000|5\.?200\.?000/.test(foto),
		foto.slice(0, 400),
	);
	cek(
		'model meminta konfirmasi, bukan menyimpan langsung',
		/konfirmasi|setuju|benar|sesuai|koreksi|periksa|cocok/i.test(foto),
		foto.slice(0, 400),
	);

	const setelahFoto = jumlahKaryawan();
	cek('belum ada yang tersimpan dari foto', setelahFoto === 0, setelahFoto);

	console.log('\n== konfirmasi user ==');
	const konfirmasi = await kirim(OWNER, 'Ya, angkanya sudah benar. Silakan simpan.');
	console.log(`balasan model: ${konfirmasi.slice(0, 600)}`);
	await tidur(1500);

	const akhir = jumlahKaryawan();
	cek('karyawan tersimpan setelah konfirmasi', akhir === 3, akhir);
	{
		const k = db();
		const daftar = k.semua('SELECT nama, gaji_pokok, tunjangan_tetap FROM karyawan ORDER BY nama');
		k.tutup();
		console.log(`karyawan: ${JSON.stringify(daftar)}`);
		cek(
			'gaji pokok sesuai foto',
			daftar.find((x) => /Joko/i.test(x.nama))?.gaji_pokok === 4_500_000 &&
				daftar.find((x) => /Sri/i.test(x.nama))?.gaji_pokok === 3_800_000 &&
				daftar.find((x) => /Rudi/i.test(x.nama))?.gaji_pokok === 5_200_000,
			daftar,
		);
		cek(
			'tunjangan sesuai foto',
			daftar.find((x) => /Joko/i.test(x.nama))?.tunjangan_tetap === 300_000 &&
				daftar.find((x) => /Rudi/i.test(x.nama))?.tunjangan_tetap === 500_000 &&
				daftar.find((x) => /Sri/i.test(x.nama))?.tunjangan_tetap === 0,
			daftar,
		);
	}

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

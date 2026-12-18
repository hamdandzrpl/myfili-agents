// Uji dengan MODEL SUNGGUHAN lewat HTTP: apakah model menyebut JUDUL LAPORAN
// yang benar saat mengekspor, dan tidak memakai kata "antrean"/"laporan hari ini".
//
// BUKAN bagian test\jalankan-semua-uji.cmd: memanggil model berbayar + jaringan.
// Jalankan dari sandbox/: node test/uji-model-nyata-ekspor.mjs
//
// Yang dibuktikan:
//   1. Model memanggil ekspor_laporan dan menyebut judul laporan dari tool
//      ("Daftar Jurnal" / "Laba Rugi"), bukan karangan seperti "laporan hari ini".
//   2. Kalimat model tidak memuat kata antrean/outbox/queue.
//   3. Ekspor satu hari menghasilkan nama berkas tanpa tanggal dobel.
//   4. XLSX laba_rugi yang dihasilkan punya gambar chart.
//
// Env: memakai .env sandbox (CUSTOM_BASE_URL/CUSTOM_API_KEY/CUSTOM_MODEL).

import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'uji-nyata-ekspor');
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

// Balasan model ditulis ke outbox (teks) juga; berkas ada di data/ekspor.
function daftarEkspor() {
	const folder = resolve(DIR, 'data', 'ekspor', '1');
	if (!existsSync(folder)) return [];
	return readdirSync(folder);
}

let server;
try {
	server = jalankan('server', resolve(AKAR, 'boot.mjs'), [], {
		PORT: String(PORT),
		WA_ENABLED: 'false',
		JADWAL_ENABLED: 'false',
		BUKU_ENABLED: 'true',
		BUKU_GAJI: 'false',
		BUKU_DB: DB,
		MEMORI_DB: resolve(DIR, 'data', 'agent.db'),
	});

	const hidup = await tunggu(60_000, healthz);
	cek('server produksi hidup', hidup === true);
	if (!hidup) {
		console.log('\n--- log server ---\n' + server.log().slice(-4000));
		throw new Error('server tidak hidup');
	}

	console.log('\n== percakapan 1: siapkan usaha dan transaksi ==');
	const setup = await kirim(
		OWNER,
		'Saya mau mulai pembukuan usaha dagang bernama Toko Sinar Jaya, bukan PKP. Kas awal 10.000.000. Tanggal 2026-12-04 saya jual barang dagangan tunai 2.750.000, harga pokoknya 2.100.000. Hari yang sama saya juga bayar listrik 125.000 dan gaji 1.500.000 dari kas.',
	);
	console.log(`balasan model: ${setup.slice(0, 400)}`);

	await tunggu(60_000, () => {
		try {
			return existsSync(DB);
		} catch {
			return false;
		}
	});
	await tidur(3000);

	console.log('\n== percakapan 2: minta ekspor satu hari ==');
	const minta =
		'Tolong kirim daftar jurnal tanggal 2026-12-04 dalam file Excel, ya. Sebutkan laporan apa yang kamu kirim.';
	const jawab = await kirim(OWNER, minta);
	console.log(`balasan model: ${jawab}`);

	// Tunggu berkas muncul (model mungkin memanggil tool setelah beberapa turn).
	const adaBerkas = await tunggu(90_000, () => daftarEkspor().some((n) => n.endsWith('.xlsx')), 1000);
	const berkas = daftarEkspor();
	console.log(`berkas ekspor: ${JSON.stringify(berkas)}`);
	cek('model benar-benar membuat file XLSX', adaBerkas, berkas);

	const xlsx = berkas.find((n) => n.endsWith('.xlsx')) ?? '';
	cek(
		'nama berkas satu hari tanpa tanggal dobel',
		/^Daftar-Jurnal_2026-12-04_/.test(xlsx) && !/2026-12-04_2026-12-04/.test(xlsx),
		xlsx,
	);

	// Inti perbaikan: kalimat model menyebut judul laporan dari tool.
	cek('model menyebut judul laporan "Daftar Jurnal"', /daftar jurnal/i.test(jawab), jawab.slice(0, 200));
	cek('model tidak memakai kata antrean/outbox/queue', !/antrean|outbox|queue/i.test(jawab), jawab.slice(0, 200));
	cek('model tidak mengganti judul jadi "laporan hari ini"', !/laporan hari ini/i.test(jawab), jawab.slice(0, 200));

	console.log('\n== percakapan 3: minta XLSX laba rugi (harus ada chart) ==');
	const laba = await kirim(
		OWNER,
		'Kirim juga laba rugi Desember 2026 dalam Excel. Ada grafiknya tidak?',
	);
	console.log(`balasan model: ${laba}`);

	await tidur(3000);
	const berkasLaba = daftarEkspor().find((n) => /^Laba-Rugi_.*\.xlsx$/.test(n));
	cek('file laba rugi XLSX dibuat', Boolean(berkasLaba), daftarEkspor());
	if (berkasLaba) {
		const isi = readFileSync(resolve(DIR, 'data', 'ekspor', '1', berkasLaba));
		cek(
			'XLSX laba rugi memuat gambar chart',
			/xl\/media\/image\d+\.png/.test(isi.toString('latin1')),
			berkasLaba,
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

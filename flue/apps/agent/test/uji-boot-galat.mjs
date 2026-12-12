// Uji bahwa kegagalan saat boot TIDAK mati diam-diam.
//
// Jalankan dari sandbox/: node test/uji-boot-galat.mjs
//
// Latar belakang: di panel, log berhenti setelah `[pulih] selesai` dan server
// langsung "marked as offline" tanpa pesan apa pun. Penyebabnya:
//   - `catat-log.mjs` memasang handler `uncaughtException`/`unhandledRejection`
//     yang hanya MENCATAT. Begitu handler terpasang, Node tidak lagi mengakhiri
//     proses dengan galat, tetapi galat pada top-level await (mis. impor
//     dist/server.mjs yang gagal) tetap menggagalkan modul boot.mjs.
//   - Akibatnya proses keluar kode 0 tanpa satu baris pun di console.
//
// Uji ini mengunci perbaikannya: galat harus terlihat di stderr, kode keluar 1,
// dan tercatat di logs/.

import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const AKAR = resolve('data/uji-boot-galat');
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });

const ASLI = process.cwd();

let lulus = 0;
let gagal = 0;
function cek(nama, syarat, rincian) {
	if (syarat) lulus += 1;
	else gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

// Salin catat-log.mjs asli (yang sedang diuji) ke folder uji, lalu buat
// boot tiruan yang meniru bentuk boot.mjs: impor catat-log, lalu top-level
// await impor modul yang melempar.
const catatLog = resolve(ASLI, 'catat-log.mjs');
writeFileSync(
	resolve(AKAR, 'boot-tiruan.mjs'),
	[
		'import "./catat-log.mjs";',
		"console.log('[boot] memuat dist/server.mjs...');",
		'try {',
		'\tawait import("./server-rusak.mjs");',
		'} catch (error) {',
		"\tconsole.error('[boot] gagal memuat dist/server.mjs:', error instanceof Error ? (error.stack ?? error.message) : error);",
		'\tprocess.exit(1);',
		'}',
		'',
	].join('\n'),
	'utf8',
);
writeFileSync(
	resolve(AKAR, 'server-rusak.mjs'),
	'throw new Error("simulasi modul server gagal dimuat");\n',
	'utf8',
);
// Salin apa adanya supaya yang diuji adalah berkas yang dikirim ke server.
writeFileSync(resolve(AKAR, 'catat-log.mjs'), readFileSync(catatLog, 'utf8'), 'utf8');

function jalankan(namaBerkas) {
	return spawnSync(process.execPath, [resolve(AKAR, namaBerkas)], {
		cwd: AKAR,
		encoding: 'utf8',
	});
}

// ---------------------------------------------------------------------------
// 1. boot tiruan: galat harus terlihat, kode keluar 1
// ---------------------------------------------------------------------------
bagian('1. Galat saat memuat server tidak ditelan');
{
	const h = jalankan('boot-tiruan.mjs');
	cek('kode keluar 1 (bukan 0)', h.status === 1, { status: h.status, signal: h.signal });
	cek(
		'pesan galat muncul di stderr',
		/simulasi modul server gagal dimuat/.test(h.stderr ?? ''),
		(h.stderr ?? '').slice(0, 200),
	);
	cek(
		'console menyebut tahap yang gagal',
		/gagal memuat dist\/server\.mjs/.test(h.stderr ?? ''),
		(h.stderr ?? '').slice(0, 200),
	);
	cek(
		'penanda tahap boot tercetak',
		/memuat dist\/server\.mjs/.test(h.stdout ?? ''),
		(h.stdout ?? '').slice(0, 200),
	);

	const galat = resolve(AKAR, 'logs', `galat-${new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)}.log`);
	cek('galat tercatat di logs/galat-*.log', existsSync(galat));
	if (existsSync(galat)) {
		const isi = readFileSync(galat, 'utf8');
		cek('isi log memuat pesan galat', /simulasi modul server gagal dimuat/.test(isi));
		cek('isi log memuat penanda boot', /gagal memuat dist\/server\.mjs/.test(isi));
	}
}

// ---------------------------------------------------------------------------
// 2. Pembanding: tanpa try/catch (bentuk lama) memang mati diam-diam
// ---------------------------------------------------------------------------
bagian('2. Bentuk lama memang mati diam-diam (bukti akar masalah)');
{
	writeFileSync(
		resolve(AKAR, 'boot-lama.mjs'),
		[
			'import "./catat-log.mjs";',
			"console.log('[boot] memuat dist/server.mjs...');",
			'await import("./server-rusak.mjs");',
			"console.log('[boot] sesudah import');",
			'',
		].join('\n'),
		'utf8',
	);
	const h = jalankan('boot-lama.mjs');
	cek('bentuk lama keluar kode 0 (gagal tanpa kode galat)', h.status === 0, { status: h.status });
	cek(
		'bentuk lama tidak mencetak tahap sesudah import',
		!/sesudah import/.test(h.stdout ?? ''),
		h.stdout,
	);
	// Perbaikan catat-log.mjs: meski bentuk lama tetap keluar kode 0, baris
	// [fatal] sekarang diteruskan ke stderr, jadi penyebabnya tidak lagi hilang.
	cek(
		'baris [fatal] tetap sampai ke stderr (perbaikan catat-log)',
		/\[fatal\] uncaughtException: Error: simulasi modul server gagal dimuat/.test(h.stderr ?? ''),
		(h.stderr ?? '').slice(0, 160),
	);
}

// ---------------------------------------------------------------------------
// 3. Proses yang berhenti normal meninggalkan jejak kode keluar
// ---------------------------------------------------------------------------
bagian('3. Penutup log mencatat kode keluar');
{
	writeFileSync(
		resolve(AKAR, 'berhenti.mjs'),
		['import "./catat-log.mjs";', "console.log('kerja selesai');", 'process.exit(0);', ''].join('\n'),
		'utf8',
	);
	const h = jalankan('berhenti.mjs');
	cek('berhenti normal keluar kode 0', h.status === 0, h.status);
	const app = resolve(AKAR, 'logs', `app-${new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)}.log`);
	cek('app log dibuat', existsSync(app));
	if (existsSync(app)) {
		const isi = readFileSync(app, 'utf8');
		cek('log memuat baris penutup kode 0', /=== proses berhenti \(kode 0\) ===/.test(isi));
	}
}

rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(`\n${lulus} cek lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);

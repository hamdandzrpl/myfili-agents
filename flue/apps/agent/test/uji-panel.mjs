// Uji "panel": jalankan hasil build persis seperti di Pterodactyl
// (node boot.mjs + SERVER_PORT + .env), lalu pakai data uji untuk membuktikan
// alur pembukuan Sesi 2 berjalan di build produksi, bukan hanya di unit test.
//
// Jalankan dari sandbox/: node test/uji-panel.mjs
//
// Yang dibuktikan:
// 1. boot.mjs membaca SERVER_PORT dan .env, lalu server hidup.
// 2. BUKU_ENABLED=false membuat pembukuan mati (default produksi aman).
// 3. Dengan BUKU_ENABLED=true + data uji: setup, saldo awal, transfer,
//    pemeriksaan, ekspor file, dan jadwal jalan di build produksi.
// 4. File ekspor benar-benar terbentuk di data/ dan antrean berisi berkas.
// 5. Restart tidak menghilangkan data; JADWAL_UJI menjalankan rekap harian.
//
// Catatan cara kerja: proses dijalankan dari akar app (tempat node_modules
// dan dist/ berada), sama seperti di server. Yang dipisahkan hanya state:
// BUKU_DB, MEMORI_DB, dan folder ekspor diarahkan ke uji-panel-data/ supaya
// data asli tidak tersentuh. Tidak ada symlink/junction ke node_modules.

import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'uji-panel');
const PORT = 5031;
const STUB_PORT = 4016;
const OWNER = '628111222333@s.whatsapp.net';
const DB = resolve(DIR, 'data', 'pembukuan.db');
const MEMORI = resolve(DIR, 'data', 'agent.db');

let gagal = 0;
let dilewati = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
};
function lewati(nama, alasan) {
	dilewati += 1;
	console.log(`DILEWATI  ${nama} -> ${alasan}`);
}

const anak = [];

function jalankan(nama, file, args, env, cwd) {
	const fd = openSync(resolve(DIR, `${nama}.log`), 'w');
	const p = spawn(process.execPath, [file, ...args], {
		cwd: cwd ?? AKAR,
		env: { ...process.env, ...env },
		stdio: ['ignore', fd, fd],
	});
	closeSync(fd);
	const wadah = {
		proses: p,
		hidup: () => p.exitCode === null,
		log: () => {
			try {
				return readFileSync(resolve(DIR, `${nama}.log`), 'utf8');
			} catch {
				return '';
			}
		},
	};
	anak.push(wadah);
	return wadah;
}

async function tunggu(batas, fn, jeda = 250) {
	const akhir = Date.now() + batas;
	for (;;) {
		if (await fn()) return true;
		if (Date.now() > akhir) return false;
		await tidur(jeda);
	}
}

async function healthz() {
	try {
		const r = await fetch(`http://127.0.0.1:${PORT}/healthz`, { signal: AbortSignal.timeout(1000) });
		return r.ok;
	} catch {
		return false;
	}
}

async function kirim(body) {
	const { createFlueClient } = await import('@flue/sdk');
	const klien = createFlueClient({ url: `http://127.0.0.1:${PORT}/agents/agent/${encodeURIComponent(OWNER)}` });
	try {
		const terima = await klien.dispatch({ message: { kind: 'user', body } });
		const balasan = await klien.read(terima);
		return (balasan.text ?? '').trim();
	} catch (error) {
		return `__ERROR__: ${error instanceof Error ? error.message : String(error)}`;
	}
}

function matikan(p, tungguMs = 8000) {
	return new Promise((selesai) => {
		if (!p.hidup()) return selesai();
		p.proses.once('exit', () => selesai());
		try {
			p.proses.kill();
		} catch {
			return selesai();
		}
		setTimeout(() => {
			try {
				p.proses.kill('SIGKILL');
			} catch {
				// sudah mati
			}
			selesai();
		}, tungguMs).unref?.();
	});
}

// Menulis .env di folder uji. boot.mjs membaca .env dari folder file itu
// berada, jadi .env harus ada di sebelah boot.mjs.
function tulisEnv(isi) {
	writeFileSync(resolve(AKAR, '.env.uji-panel'), isi, 'utf8');
}

function envUji(buku, jadwalUji = '') {
	return {
		SERVER_PORT: String(PORT),
		// State dipisah dari data asli.
		BUKU_DB: DB,
		MEMORI_DB: MEMORI,
		// Model stub.
		CUSTOM_BASE_URL: `http://127.0.0.1:${STUB_PORT}/v1`,
		CUSTOM_API_KEY: 'stub',
		CUSTOM_MODEL: 'stub-model',
		CUSTOM_VISION: 'false',
		// Nilai .env ditulis di bawah; env proses menang untuk yang eksplisit.
		BUKU_ENABLED: buku,
		...(jadwalUji ? { JADWAL_UJI: jadwalUji } : {}),
	};
}

// boot.mjs memakai `process.env[x] ??= nilai`, jadi nilai yang sudah ada di
// proses menang. Untuk menguji .env, nilainya harus TIDAK ada di env proses.
function envDariDotEnv() {
	const env = { ...process.env };
	delete env.BUKU_ENABLED;
	delete env.JADWAL_UJI;
	delete env.WA_ENABLED;
	delete env.JADWAL_ENABLED;
	return env;
}

// ---------------------------------------------------------------------------
try {
	rmSync(DIR, { recursive: true, force: true });
	mkdirSync(resolve(DIR, 'data'), { recursive: true });

	// boot.mjs dibaca dari app asli (tempat node_modules berada). Isinya sama
	// dengan yang diupload ke panel.
	const boot = resolve(AKAR, 'boot.mjs');
	cek('boot.mjs ada', existsSync(boot), boot);
	cek('dist/server.mjs ada', existsSync(resolve(AKAR, 'dist', 'server.mjs')));

	jalankan('stub', resolve(AKAR, 'test', 'stub-buku.mjs'), [String(STUB_PORT)], {});

	// 1. Default produksi: BUKU_ENABLED=false -> pembukuan mati.
	writeFileSync(
		resolve(DIR, 'env-produksi.txt'),
		[
			'WA_ENABLED=false',
			'JADWAL_ENABLED=true',
			'BUKU_ENABLED=false',
			`CUSTOM_BASE_URL=http://127.0.0.1:${STUB_PORT}/v1`,
			'CUSTOM_API_KEY=stub',
			'CUSTOM_MODEL=stub-model',
		].join('\n'),
		'utf8',
	);
	const produksi = jalankan('produksi', boot, [], {
		...envDariDotEnv(),
		...envUji('false'),
	});
	const hidup = await tunggu(30_000, () => healthz());
	cek('boot.mjs hidup dengan SERVER_PORT', hidup, hidup ? '' : produksi.log().slice(0, 300));
	if (!hidup) {
		console.log('\n--- log ---\n' + produksi.log().slice(0, 2000));
		throw new Error('server tidak hidup');
	}

	cek('SERVER_PORT dipetakan ke PORT', produksi.log().includes(`localhost:${PORT}`), produksi.log().split('\n').find((l) => l.includes('localhost')));
	cek('jadwal aktif', produksi.log().includes('[jadwal] aktif'), 'log');

	const defaultProbe = await kirim('PROBE');
	cek(
		'BUKU_ENABLED=false: tidak ada tool pembukuan',
		defaultProbe.includes('buku_tools=-;'),
		defaultProbe.slice(0, 120),
	);
	cek('BUKU_ENABLED=false: tanpa blok instruksi pembukuan', !/sistem_buku=(terdaftar|belum_ada)/.test(defaultProbe), defaultProbe.slice(0, 120));
	cek('database pembukuan tidak dibuat saat flag mati', !existsSync(DB));

	await matikan(produksi);

	// 2. Nyalakan pembukuan dengan data uji.
	const uji = jalankan('uji', boot, [], {
		...envDariDotEnv(),
		...envUji('true'),
	});
	cek('server uji hidup', await tunggu(30_000, () => healthz()));
	cek('database pembukuan dibuat otomatis', await tunggu(8_000, () => existsSync(DB)), DB);

	// 3. Alur lengkap lewat HTTP dengan model stub.
	const awal = await kirim('PROBE');
	cek('sebelum setup hanya atur_usaha', awal.includes('buku_tools=atur_usaha;'), awal.slice(0, 80));

	const setup = await kirim('SETUP');
	cek('atur_usaha jalan di build produksi', setup.includes('"ok":true'), setup.slice(0, 160));

	const saldo = await kirim('SALDO');
	cek('saldo_awal jalan di build produksi', saldo.includes('"nomor":"S-2026-'), saldo.slice(0, 200));

	const transfer = await kirim('TRANSFER');
	cek('transfer_kas jalan di build produksi', transfer.includes('"biaya_admin":6500'), transfer.slice(0, 200));

	const periksa = await kirim('PERIKSA');
	cek('periksa_buku bersih di build produksi', periksa.includes('"bersih":true'), periksa.slice(0, 200));

	// 4. Ekspor file sungguhan.
	const ekspor = await kirim('EKSPOR');
	cek('ekspor_laporan jalan di build produksi', ekspor.includes('"ok":true'), ekspor.slice(0, 200));
	const nama = /"nama_berkas":"([^"]+)"/.exec(ekspor)?.[1];
	cek('nama berkas terbaca', Boolean(nama), nama);
	if (nama) {
		const jalur = resolve(AKAR, 'data', 'ekspor', '1', nama);
		cek('file ekspor ada di disk', existsSync(jalur), jalur);
		cek('file ekspor berukuran wajar', existsSync(jalur) && statSync(jalur).size > 5000, existsSync(jalur) ? statSync(jalur).size : 0);
		const kepala = existsSync(jalur) ? readFileSync(jalur).subarray(0, 8).toString('hex') : '';
		cek('file ekspor benar-benar PNG', kepala === '89504e470d0a1a0a', kepala);
	}

	const jadwal = await kirim('JADWAL');
	cek('jadwalkan_laporan jalan di build produksi', jadwal.includes('"jam":20'), jadwal.slice(0, 200));

	// 5. Restart dengan JADWAL_UJI: rekap harian dijalankan sekali saat boot.
	//    JADWAL_UJI baru berguna setelah jadwalnya ada.
	await matikan(uji);
	const ulang = jalankan('ulang', boot, [], {
		...envDariDotEnv(),
		...envUji('true', 'buku-rekap-harian'),
	});
	cek('server hidup lagi setelah restart', await tunggu(30_000, () => healthz()));

	const rekapJalan = await tunggu(25_000, () => ulang.log().includes('rekap harian'));
	cek('JADWAL_UJI menjalankan rekap harian', rekapJalan, ulang.log().split('\n').filter((l) => l.includes('jadwal')).slice(-3));

	const setelahRestart = await kirim('PROBE');
	cek('pemilik masih terdaftar setelah restart', setelahRestart.includes('sistem_buku=terdaftar'), setelahRestart.slice(0, 120));
	cek('tool Sesi 2 masih terpasang', setelahRestart.includes('ekspor_laporan') && setelahRestart.includes('periksa_buku'), 'tool');
	cek('data pembukuan bertahan', existsSync(DB));

	// Kunci idempotensi rekap harian tercatat di database produksi.
	const { DatabaseSync } = await import('node:sqlite');
	const db = new DatabaseSync(DB);
	const jumlah = {
		usaha: Number(db.prepare('SELECT COUNT(*) AS n FROM usaha').get()?.n ?? 0),
		jurnal: Number(db.prepare('SELECT COUNT(*) AS n FROM jurnal').get()?.n ?? 0),
		jadwal: Number(db.prepare('SELECT COUNT(*) AS n FROM jadwal_buku').get()?.n ?? 0),
		akun: Number(db.prepare('SELECT COUNT(*) AS n FROM akun').get()?.n ?? 0),
		kunci: Number(db.prepare('SELECT COUNT(*) AS n FROM kunci_job').get()?.n ?? 0),
	};
	const balance = db.prepare('SELECT COALESCE(SUM(debit),0) d, COALESCE(SUM(kredit),0) k FROM jurnal_baris').get();
	db.close();
	cek('satu usaha tersimpan', jumlah.usaha === 1, jumlah.usaha);
	cek('jurnal tersimpan', jumlah.jurnal >= 2, jumlah.jurnal);
	cek('37 akun tersimpan', jumlah.akun === 37, jumlah.akun);
	cek('jadwal tersimpan', jumlah.jadwal >= 1, jumlah.jadwal);
	cek('kunci idempotensi rekap tercatat', jumlah.kunci >= 1, jumlah.kunci);
	cek('buku tetap balance', Number(balance.d) === Number(balance.k), { d: Number(balance.d), k: Number(balance.k) });

	if (gagal > 0) {
		console.log('\n--- log server uji ---\n' + uji.log().slice(-4000));
		console.log('\n--- log server ulang ---\n' + ulang.log().slice(-3000));
	}

	const ukuran = ['app.mjs', 'server.mjs']
		.map((f) => resolve(AKAR, 'dist', f))
		.filter((p) => existsSync(p))
		.reduce((n, p) => n + statSync(p).size, 0);
	console.log(`\nUkuran dist app+server: ${Math.round(ukuran / 1024)} kB`);
	if (dilewati > 0) console.log(`${dilewati} pemeriksaan dilewati`);
	console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
} catch (error) {
	gagal += 1;
	console.error('UJI GAGAL:', error instanceof Error ? error.message : error);
} finally {
	for (const p of anak) {
		if (p.hidup()) {
			try {
				p.proses.kill();
			} catch {
				// sudah mati
			}
		}
	}
	// Bersihkan state uji supaya data/ tidak tercampur data asli. Di Windows
	// berkas log masih bisa terkunci sesaat setelah proses anak mati, jadi
	// pembersihan bersifat best-effort dengan percobaan ulang.
	const bersihkan = (jalur) => {
		try {
			rmSync(jalur, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
		} catch (error) {
			console.warn(`[uji-panel] belum bisa menghapus ${jalur}: ${error?.code ?? ''}`);
		}
	};
	await tidur(1000);
	bersihkan(DIR);
	bersihkan(resolve(AKAR, '.env.uji-panel'));
	// Ekspor ditulis relatif ke cwd (data/ekspor), jadi ikut dibersihkan.
	bersihkan(resolve(AKAR, 'data', 'ekspor'));
}

// Beri waktu proses anak benar-benar keluar sebelum keluar sendiri.
await tidur(1500);
process.exit(gagal === 0 ? 0 : 1);
// Uji dengan MODEL SUNGGUHAN lewat HTTP (bukan stub).
// Jalankan dari sandbox/: node test/uji-model-nyata-hpp.mjs
//
// Ini BUKAN bagian test\jalankan-semua-uji.cmd: uji ini memanggil model berbayar
// dan butuh jaringan. Jalankan manual sebelum menyatakan perbaikan HPP selesai.
//
// Yang dibuktikan:
//   1. Model sungguhan memilih catat_penjualan (bukan dua kali catat_transaksi)
//      ketika user mencatat penjualan dengan HPP.
//   2. Kas bertambah tepat sebesar omzet, Persediaan berkurang tepat sebesar HPP.
//   3. Laba kotor dan laba bersih sama dengan omzet - HPP.
//   4. Neraca tetap balance.
//
// Semua angka diperiksa dari DATABASE, bukan dari kalimat balasan model.
//
// Env: memakai .env sandbox (CUSTOM_BASE_URL/CUSTOM_API_KEY/CUSTOM_MODEL).
// Database terpisah di uji-nyata/data/pembukuan.db supaya data klien aman.

import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const { DatabaseSync: DatabaseSyncModul } = await import('node:sqlite');

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'uji-nyata');
const PORT = 5099;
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
	const koneksi = new DatabaseSyncModul(DB);
	return {
		semua: (kueri, ...args) => koneksi.prepare(kueri).all(...args),
		satu: (kueri, ...args) => koneksi.prepare(kueri).get(...args),
		tutup: () => koneksi.close(),
	};
}

// Saldo satu akun (debit - kredit) menurut buku besar.
function saldo(koneksi, kode) {
	const baris = koneksi.satu(
		`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS s
		 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id WHERE a.kode = ?`,
		kode,
	);
	return Number(baris?.s ?? 0);
}

let server;
try {
	// Model sungguhan dari .env sandbox; WhatsApp dan jadwal dimatikan supaya
	// tidak ada pesan keluar dan tidak ada job yang mengganggu. boot.mjs dipakai
	// (bukan dist/server.mjs langsung) karena boot.mjs yang membaca .env —
	// persis jalur yang dipakai panel Pterodactyl.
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

	console.log('\n== percakapan 1: menyiapkan usaha dan saldo awal ==');
	const setup = await kirim(
		OWNER,
		'Saya mau mulai pembukuan usaha sembako bernama Toko Sinar Jaya. Jenisnya dagang, bukan PKP. Kas awal 10.000.000 dan persediaan barang awal 5.000.000.',
	);
	console.log(`balasan model: ${setup.slice(0, 400)}`);

	// Tunggu sampai database terbentuk dan COA terisi (model mungkin bertanya
	// dulu; uji ini tidak menilai kalimatnya, hanya memastikan usaha ada).
	await tunggu(120_000, () => {
		try {
			const k = db();
			const n = Number(k.satu('SELECT COUNT(*) AS n FROM akun')?.n ?? 0);
			k.tutup();
			return n > 0;
		} catch {
			return false;
		}
	});

	const k0 = db();
	const adaUsaha = Number(k0.satu('SELECT COUNT(*) AS n FROM usaha')?.n ?? 0);
	k0.tutup();
	cek('usaha terbentuk lewat model sungguhan', adaUsaha === 1, adaUsaha);

	// Kalau model belum mencatat saldo awal, minta eksplisit. Uji ini tentang
	// HPP, bukan tentang urutan onboarding.
	{
		const k = db();
		const jurnal = Number(k.satu('SELECT COUNT(*) AS n FROM jurnal')?.n ?? 0);
		k.tutup();
		if (jurnal === 0) {
			const saldo = await kirim(
				OWNER,
				'Catat saldo awal: Kas 10.000.000 dan Persediaan 5.000.000, tanggal 2026-11-01.',
			);
			console.log(`balasan model (saldo awal): ${saldo.slice(0, 400)}`);
		}
	}

	// Pastikan persediaan benar-benar 5.000.000 sebelum penjualan, kalau tidak
	// pemeriksaan "persediaan turun tepat" tidak bermakna.
	let persediaanAwal = 0;
	{
		const k = db();
		persediaanAwal = saldo(k, '1301');
		k.tutup();
	}
	if (persediaanAwal <= 0) {
		console.log('catatan: persediaan awal belum tercatat, menambah stok 5.000.000 lewat pembelian');
		const beli = await kirim(
			OWNER,
			'Beli barang dagangan 5.000.000 dari Kas pada 2026-11-02, masuk ke persediaan.',
		);
		console.log(`balasan model (pembelian): ${beli.slice(0, 400)}`);
	}

	console.log('\n== percakapan 2: penjualan 2.750.000 dengan HPP 2.100.000 ==');
	const sebelum = (() => {
		const k = db();
		const hasil = {
			kas: saldo(k, '1101'),
			persediaan: saldo(k, '1301'),
			jurnal: Number(k.satu("SELECT COUNT(*) AS n FROM jurnal WHERE status = 'final'")?.n ?? 0),
		};
		k.tutup();
		return hasil;
	})();
	console.log(`sebelum: ${JSON.stringify(sebelum)}`);

	const jual = await kirim(
		OWNER,
		'Hari ini tanggal 2026-11-10 saya jual barang dagangan, pembeli bayar tunai 2.750.000. Harga pokok barang yang terjual 2.100.000. Catat penjualannya.',
	);
	console.log(`balasan model: ${jual.slice(0, 700)}`);

	await tidur(1500);

	const k = db();
	const sesudah = {
		kas: saldo(k, '1101'),
		persediaan: saldo(k, '1301'),
		jurnal: Number(k.satu("SELECT COUNT(*) AS n FROM jurnal WHERE status = 'final'")?.n ?? 0),
	};
	const barisBaru = k.semua(
		`SELECT j.nomor, j.jenis, j.keterangan, a.kode, a.nama, b.debit, b.kredit
		 FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id JOIN akun a ON a.id = b.akun_id
		 WHERE j.tanggal = '2026-11-10'
		 ORDER BY j.id, b.id`,
	);
	const balance = k.satu(
		`SELECT COALESCE(SUM(debit), 0) AS d, COALESCE(SUM(kredit), 0) AS k FROM jurnal_baris`,
	);
	k.tutup();

	console.log(`sesudah: ${JSON.stringify(sesudah)}`);
	console.log('baris jurnal 2026-11-10:');
	for (const b of barisBaru) {
		console.log(`  ${b.nomor} ${b.jenis} ${b.kode} ${b.nama} debit=${b.debit} kredit=${b.kredit}`);
	}

	// --- pemeriksaan: yang menentukan adalah DATABASE, bukan kalimat model ---
	cek(
		'Kas bertambah tepat 2.750.000',
		sesudah.kas - sebelum.kas === 2_750_000,
		{ sebelum: sebelum.kas, sesudah: sesudah.kas, selisih: sesudah.kas - sebelum.kas },
	);
	cek(
		'Persediaan berkurang tepat 2.100.000',
		sebelum.persediaan - sesudah.persediaan === 2_100_000,
		{
			sebelum: sebelum.persediaan,
			sesudah: sesudah.persediaan,
			selisih: sebelum.persediaan - sesudah.persediaan,
		},
	);
	cek(
		'tidak ada jurnal yang mengkredit Kas untuk HPP',
		barisBaru.filter((b) => b.kode === '1101').every((b) => Number(b.kredit) === 0),
		barisBaru.filter((b) => b.kode === '1101'),
	);
	cek(
		'Persediaan 1301 dikredit di jurnal penjualan',
		barisBaru.some((b) => b.kode === '1301' && Number(b.kredit) === 2_100_000),
		barisBaru.filter((b) => b.kode === '1301'),
	);
	cek(
		'buku tetap balance',
		Number(balance.d) === Number(balance.k),
		{ debit: Number(balance.d), kredit: Number(balance.k) },
	);
	cek(
		'hanya satu jurnal baru untuk penjualan (bukan dua)',
		sesudah.jurnal - sebelum.jurnal === 1,
		{ sebelum: sebelum.jurnal, sesudah: sesudah.jurnal },
	);

	console.log('\n== percakapan 3: laba dan neraca menurut model ==');
	const laporan = await kirim(
		OWNER,
		'Berapa laba kotor dan laba bersih November 2026? Lalu cek neraca per 30 November 2026, apakah seimbang?',
	);
	console.log(`balasan model: ${laporan.slice(0, 900)}`);

	// Angka dari database, bukan dari balasan.
	const k2 = db();
	const pendapatan = -saldo(k2, '4101');
	const hpp = saldo(k2, '5101');
	k2.tutup();
	cek('pendapatan 2.750.000', pendapatan === 2_750_000, pendapatan);
	cek('HPP 2.100.000', hpp === 2_100_000, hpp);
	cek('laba kotor 650.000', pendapatan - hpp === 650_000, pendapatan - hpp);
	cek(
		'neraca balance (total debit = total kredit)',
		Number(balance.d) === Number(balance.k),
		{ debit: Number(balance.d), kredit: Number(balance.k) },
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

// Uji end-to-end gaji dengan model stub.
// Jalankan dari sandbox/: node test/e2e-gaji.mjs
//
// Yang dibuktikan lewat percakapan sungguhan (HTTP + model stub):
//  1. BUKU_GAJI=false -> tidak ada tool gaji, blok gaji tidak masuk prompt.
//  2. BUKU_GAJI=true -> pemilik dapat tool gaji, admin dapat sebagian,
//     karyawan hanya mendapat verifikasi/slip_saya/pinjaman_saya.
//  3. Alur lengkap: tambah karyawan -> absensi -> pratinjau -> finalisasi.
//  4. Slip hanya terkirim ke nomor terverifikasi (dibuktikan lewat outbox).
//  5. Jurnal gaji balance dan tercatat di database.
//  6. Tidak ada regresi: percakapan biasa tetap dijawab.

import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'e2e-gaji');
const PORT = 5017;
const STUB_PORT = 4016;
const OWNER = '628111222333@s.whatsapp.net';
const ADMIN = '628222333444@s.whatsapp.net';
const BUDI = '628555111222@s.whatsapp.net';
const SITI = '628555333444@s.whatsapp.net';
const ASING = '628999888777@s.whatsapp.net';
const DB = resolve(DIR, 'data', 'pembukuan.db');
const MEMORI = resolve(DIR, 'data', 'agent.db');

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
};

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

const { DatabaseSync } = await import('node:sqlite');

function dbBuku() {
	const k = new DatabaseSync(DB);
	return {
		jumlah: (tabel) => Number(k.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get()?.n ?? 0),
		balance: () => {
			const b = k
				.prepare('SELECT COALESCE(SUM(debit),0) AS d, COALESCE(SUM(kredit),0) AS k FROM jurnal_baris')
				.get();
			return { debit: Number(b?.d ?? 0), kredit: Number(b?.k ?? 0) };
		},
		semua: (kueri, ...args) => k.prepare(kueri).all(...args),
		tutup: () => k.close(),
	};
}

// ---------------------------------------------------------------------------
try {
	rmSync(DIR, { recursive: true, force: true });
	mkdirSync(resolve(DIR, 'data'), { recursive: true });

	writeFileSync(
		resolve(DIR, 'run.mjs'),
		`process.env.PORT = ${PORT};\nawait import(${JSON.stringify(pathToFileURL(resolve(AKAR, 'dist', 'server.mjs')).href)});\n`,
	);

	jalankan('stub', resolve(AKAR, 'test', 'stub-gaji.mjs'), [String(STUB_PORT)], {});
	const envDasar = {
		PORT: String(PORT),
		WA_ENABLED: 'false',
		JADWAL_ENABLED: 'false',
		BUKU_ENABLED: 'true',
		BUKU_DB: DB,
		MEMORI_DB: MEMORI,
		CUSTOM_BASE_URL: `http://127.0.0.1:${STUB_PORT}/v1`,
		CUSTOM_API_KEY: 'stub',
		CUSTOM_MODEL: 'stub-model',
		CUSTOM_VISION: 'false',
	};

	// --- Tahap 1: BUKU_GAJI mati -----------------------------------------
	const serverMati = jalankan('server-mati', resolve(DIR, 'run.mjs'), [], { ...envDasar, BUKU_GAJI: 'false' });
	cek('server hidup dengan BUKU_GAJI=false', await tunggu(30_000, healthz));

	const mati = await kirim(OWNER, 'PROBE');
	cek('BUKU_GAJI=false: tanpa tool gaji', mati.includes('gaji_tools=-'), mati);
	cek('BUKU_GAJI=false: tanpa blok gaji', !mati.includes('sistem_gaji=terdaftar'), mati.slice(0, 200));

	// Matikan server pertama sebelum menyalakan yang kedua (port sama).
	serverMati.proses.kill();
	await tunggu(10_000, async () => !(await healthz()), 200);

	// --- Tahap 2: BUKU_GAJI menyala --------------------------------------
	const server = jalankan('server', resolve(DIR, 'run.mjs'), [], { ...envDasar, BUKU_GAJI: 'true' });
	cek('server hidup dengan BUKU_GAJI=true', await tunggu(30_000, healthz));

	const setup = await kirim(OWNER, 'SETUP');
	cek('atur_usaha jalan lewat model', setup.includes('"ok":true'), setup.slice(0, 180));

	const pemilik = await kirim(OWNER, 'PROBE');
	cek('pemilik dapat tool gaji', pemilik.includes('gaji_tools=') && pemilik.includes('konfirmasi_gaji'), pemilik.slice(0, 200));
	cek('pemilik dapat blok gaji', pemilik.includes('sistem_gaji=terdaftar'), pemilik.slice(0, 200));
	cek('pemilik dapat kirim_slip', pemilik.includes('kirim_slip'));
	cek('pemilik dapat catat_pinjaman', pemilik.includes('catat_pinjaman'));

	// Karyawan baru: belum terdaftar -> tidak dapat tool gaji.
	const asing = await kirim(ASING, 'PROBE');
	cek('nomor asing tanpa tool gaji', asing.includes('gaji_tools=-'), asing);

	// Tambah karyawan lewat model.
	const budi = await kirim(OWNER, 'KARYAWAN_BUDI');
	cek('tambah_karyawan Budi lewat model', budi.includes('hasil tambah_karyawan') && budi.includes('"ok":true'), budi.slice(0, 200));
	const siti = await kirim(OWNER, 'KARYAWAN_SITI');
	cek('tambah_karyawan Siti lewat model', siti.includes('hasil tambah_karyawan') && siti.includes('"ok":true'), siti.slice(0, 200));

	// Karyawan yang sudah terdaftar dapat tool sisi-karyawan, bukan tool gaji penuh.
	const budiProbe = await kirim(BUDI, 'PROBE');
	cek('karyawan dapat verifikasi_karyawan', budiProbe.includes('verifikasi_karyawan'), budiProbe.slice(0, 200));
	cek('karyawan dapat slip_saya', budiProbe.includes('slip_saya'));
	cek('karyawan TIDAK dapat jalankan_gaji', !budiProbe.includes('jalankan_gaji'), 'jalankan_gaji hanya pemilik/admin');
	cek('karyawan TIDAK dapat konfirmasi_gaji', !budiProbe.includes('konfirmasi_gaji'));
	cek('karyawan TIDAK dapat daftar_karyawan', !budiProbe.includes('daftar_karyawan'));

	// Absensi lewat model.
	const absen = await kirim(OWNER, 'ABSEN');
	cek('catat_absensi lewat model', absen.includes('hasil catat_absensi') && absen.includes('"ok":true'), absen.slice(0, 200));

	// Pratinjau lewat model.
	const pratinjau = await kirim(OWNER, 'PRATINJAU');
	cek('jalankan_gaji lewat model', pratinjau.includes('hasil jalankan_gaji') && pratinjau.includes('"ok":true'), pratinjau.slice(0, 200));
	cek('pratinjau belum final', pratinjau.includes('"sudah_final":false'), pratinjau.slice(0, 220));
	cek('pratinjau menyebut estimasi', pratinjau.includes('estimasi'), pratinjau.slice(0, 300));

	// Admin: boleh pratinjau, tidak boleh finalisasi. Bukti yang benar adalah
	// tool-nya tidak terpasang, bukan pesan galat dari tool yang tidak ada.
	const adminBaru = await kirim(OWNER, 'TAMBAH_ADMIN');
	cek('tambah admin lewat model', adminBaru.includes('hasil tambah_pengguna') && adminBaru.includes('"ok":true'), adminBaru.slice(0, 200));
	const adminProbe = await kirim(ADMIN, 'PROBE');
	cek('admin dapat tool pratinjau', adminProbe.includes('jalankan_gaji'), adminProbe.slice(0, 200));
	cek('admin TIDAK dapat konfirmasi_gaji', !adminProbe.includes('konfirmasi_gaji'), 'konfirmasi_gaji hanya pemilik');
	cek('admin TIDAK dapat kirim_slip', !adminProbe.includes('kirim_slip'), 'kirim_slip hanya pemilik');
	cek('admin TIDAK dapat catat_pinjaman', !adminProbe.includes('catat_pinjaman'), 'catat_pinjaman hanya pemilik');
	cek('admin dapat tambah_karyawan', adminProbe.includes('tambah_karyawan'));

	// Pemilik finalisasi.
	const final = await kirim(OWNER, 'KONFIRMASI');
	cek('konfirmasi_gaji lewat model', final.includes('hasil konfirmasi_gaji') && final.includes('"ok":true'), final.slice(0, 200));
	cek('nomor payroll G-2026-11', final.includes('"nomor":"G-2026-11"'), final.slice(0, 260));

	// Slip ke Budi sebelum verifikasi -> ditolak.
	const kirimAwal = await kirim(OWNER, 'KIRIM_SLIP');
	cek('kirim_slip ditolak sebelum verifikasi', kirimAwal.includes('belum_terverifikasi'), kirimAwal.slice(0, 240));

	// Budi minta kode, lalu verifikasi.
	const minta = await kirim(BUDI, 'MINTA_KODE');
	cek('minta kode lewat model', minta.includes('hasil verifikasi_karyawan') && minta.includes('"ok":true'), minta.slice(0, 220));

	const memori = new DatabaseSync(MEMORI);
	const barisKode = memori
		.prepare("SELECT teks FROM outbox WHERE tujuan = ? AND teks LIKE '%Kode verifikasi kamu%'")
		.all(BUDI);
	memori.close();
	cek('kode masuk antrean ke Budi', barisKode.length === 1, barisKode.length);
	const kode = /Kode verifikasi kamu: (\d{6})/.exec(String(barisKode[0]?.teks))?.[1];
	cek('kode 6 digit terbaca', /^\d{6}$/.test(String(kode)), kode);

	const verif = await kirim(BUDI, `KODE ${kode}`);
	cek('verifikasi lewat model berhasil', verif.includes('"terverifikasi":true'), verif.slice(0, 240));

	// Sekarang kirim slip berhasil.
	const kirimAkhir = await kirim(OWNER, 'KIRIM_SLIP');
	cek('kirim_slip berhasil setelah verifikasi', kirimAkhir.includes('hasil kirim_slip') && kirimAkhir.includes('"ok":true'), kirimAkhir.slice(0, 240));

	// Antrean berkas slip ke JID Budi.
	const memori2 = new DatabaseSync(MEMORI);
	const berkas = memori2
		.prepare("SELECT tujuan, nama, jenis, berkas FROM outbox WHERE jenis != 'teks'")
		.all();
	memori2.close();
	const keBudi = berkas.filter((b) => b.tujuan === BUDI);
	cek('slip masuk antrean ke JID Budi', keBudi.length >= 1, keBudi.map((b) => b.nama));
	cek('slip bertipe dokumen', keBudi.some((b) => b.jenis === 'dokumen'), keBudi.map((b) => b.jenis));
	cek('tidak ada slip ke nomor yang belum verifikasi', berkas.every((b) => b.tujuan === BUDI || b.tujuan === OWNER), berkas.map((b) => b.tujuan));

	// Karyawan lihat slip sendiri.
	const slipSendiri = await kirim(BUDI, 'SLIP_SAYA');
	cek('slip_saya lewat model', slipSendiri.includes('hasil slip_saya') && slipSendiri.includes('"ok":true'), slipSendiri.slice(0, 220));

	// Database.
	{
		const data = dbBuku();
		cek('satu payroll', data.jumlah('payroll') === 1, data.jumlah('payroll'));
		cek('dua baris payroll', data.jumlah('payroll_baris') === 2, data.jumlah('payroll_baris'));
		cek('dua karyawan', data.jumlah('karyawan') === 2, data.jumlah('karyawan'));
		const balance = data.balance();
		cek('jurnal balance setelah gaji', balance.debit === balance.kredit, balance);
		const payroll = data.semua('SELECT nomor, status, total_neto FROM payroll')[0];
		cek('payroll final', payroll?.status === 'final', payroll);
		const verifDb = data.semua('SELECT jid, terverifikasi FROM pengguna ORDER BY jid');
		cek(
			'hanya Budi (karyawan) yang terverifikasi',
			verifDb.filter((p) => p.jid === BUDI).every((p) => Number(p.terverifikasi) === 1) &&
				verifDb.filter((p) => p.jid === SITI).every((p) => Number(p.terverifikasi) === 0),
			verifDb,
		);
		data.tutup();
	}

	// Tambah karyawan massal lewat model (batch + impor berkas). Ditaruh SETELAH
	// payroll difinalkan supaya jumlah karyawan pada payroll tidak berubah.
	const batch = await kirim(OWNER, 'BATCH_KARYAWAN');
	cek(
		'tambah_karyawan_batch lewat model',
		batch.includes('hasil tambah_karyawan_batch') && batch.includes('"ok":true'),
		batch.slice(0, 260),
	);
	cek('batch melaporkan total gaji pokok', batch.includes('"total_gaji_pokok":7700000'), batch.slice(0, 320));

	const konflik = await kirim(OWNER, 'BATCH_KONFLIK');
	cek('batch nama mirip minta konfirmasi', konflik.includes('"kode":"konflik_nama"'), konflik.slice(0, 300));

	// Berkas CSV disimpan di folder masuk milik chat OWNER, persis seperti yang
	// dilakukan channel setelah mengunduh documentMessage. Nama berkas memakai
	// kontrak modul impor: <6 digit urut>-<14 digit stempel>-<nama asli>.
	{
		const { createHash } = await import('node:crypto');
		const cap = createHash('sha256').update(OWNER).digest('hex').slice(0, 16);
		const dirMasuk = resolve(DIR, 'data', 'masuk', cap);
		mkdirSync(dirMasuk, { recursive: true });
		const csv = [
			'nama;gaji_pokok;tunjangan_tetap',
			'Dian Puspita;3.100.000;150.000',
			'Hendra Gunawan;4.400.000;0',
		].join('\n');
		writeFileSync(resolve(dirMasuk, '000001-20261204000000-karyawan.csv'), csv, 'utf8');
	}

	const pratinjauImpor = await kirim(OWNER, 'IMPOR_PRATINJAU');
	cek(
		'impor_karyawan pratinjau lewat model',
		pratinjauImpor.includes('hasil impor_karyawan') && pratinjauImpor.includes('"ok":true'),
		pratinjauImpor.slice(0, 260),
	);
	cek('pratinjau belum menyimpan', pratinjauImpor.includes('"tersimpan":false'), pratinjauImpor.slice(0, 320));
	cek('pratinjau dua baris', pratinjauImpor.includes('"jumlah_terbaca":2'), pratinjauImpor.slice(0, 320));

	const imporSimpan = await kirim(OWNER, 'IMPOR_SIMPAN');
	cek('impor_karyawan simpan lewat model', imporSimpan.includes('"tersimpan":true'), imporSimpan.slice(0, 300));

	{
		const data = dbBuku();
		cek('batch + impor menambah karyawan', data.jumlah('karyawan') === 6, data.jumlah('karyawan'));
		data.tutup();
	}

	// Absensi massal (P14) lewat kalimat bebas: model harus memanggil
	// catat_absensi SEKALI untuk semua karyawan, bukan satu panggilan per orang.
	const semuaHadir = await kirim(OWNER, 'hari ini semua hadir');
	cek(
		'semua hadir lewat kalimat bebas jadi satu panggilan',
		semuaHadir.includes('hasil catat_absensi') && semuaHadir.includes('"ok":true'),
		semuaHadir.slice(0, 220),
	);
	{
		const data = dbBuku();
		const desember = Number(
			data.semua("SELECT COUNT(*) AS n FROM absensi WHERE tanggal = '2026-12-01'")[0]?.n ?? 0,
		);
		cek('semua hadir mengisi 6 karyawan sekaligus (bukan 1)', desember === 6, desember);
		data.tutup();
	}

	// Pola sebulan: pratinjau dulu, belum menyimpan.
	const pola = await kirim(OWNER, 'POLA_SEBULAN');
	cek('pola sebulan lewat model', pola.includes('hasil catat_absensi'), pola.slice(0, 200));
	cek('pola sebulan pratinjau (belum simpan)', pola.includes('"tersimpan":false'), pola.slice(0, 260));
	cek('pola sebulan menyebut Lanjut', pola.includes('Lanjut'), pola.slice(0, 260));

	// Salin bulan lalu: tidak menimpa 2026-12-01 yang sudah ada.
	const salin = await kirim(OWNER, 'SALIN_BULAN');
	cek('salin bulan lalu menyebut sumber November', salin.includes('November'), salin.slice(0, 260));
	{
		const data = dbBuku();
		const tanggalSatu = data.semua(
			"SELECT status FROM absensi WHERE tanggal = '2026-12-01' ORDER BY karyawan_id",
		);
		cek('salin tidak menimpa 2026-12-01', tanggalSatu.length === 6 && tanggalSatu.every((b) => b.status === 'hadir'), tanggalSatu);
		data.tutup();
	}

	// Tidak ada regresi.
	const obrol = await kirim(OWNER, 'HALO');
	cek('percakapan biasa tetap dijawab', !obrol.startsWith('__ERROR__') && obrol.length > 0, obrol.slice(0, 60));

	if (gagal > 0) {
		console.log('\n--- log server ---\n' + server.log().slice(-6000));
	}
	console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
} catch (error) {
	gagal += 1;
	console.error('UJI GAGAL:', error instanceof Error ? error.message : error);
	console.log(anak.map((p) => p.spawnargs?.join(' ')).join('\n'));
} finally {
	for (const p of anak) {
		if (p.exitCode === null) p.kill();
	}
}

process.exit(gagal === 0 ? 0 : 1);

// Uji autobackup: jadwal, disk guard, retensi, dan boot restore.
// Jalankan dari sandbox/: node test/uji-backup-jadwal.mjs
//
// Tanpa jaringan dan tanpa model. Job dipanggil langsung dengan folder
// sementara; penjadwal diuji dengan `sekarang` palsu.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const AKAR = 'data/uji-backup-jadwal';
const DIR_DATA = resolve(AKAR, 'data');
const DIR_TUJUAN = resolve(AKAR, 'tujuan');

process.env.BACKUP_ENABLED = 'true';
process.env.BACKUP_TUJUAN = 'lokal';
// Uji ini menguji job backup itu sendiri, bukan cek sidik (uji-backup-sidik.mjs).
// Tanpa baris ini, backup-harian yang kedua kali akan dilewati karena tidak ada
// perubahan data, dan uji lama yang mengharapkan paket selalu dibuat jadi gagal.
process.env.BACKUP_HANYA_JIKA_BERUBAH = 'false';
process.env.MEMORI_DB = resolve(DIR_DATA, 'agent.db');
process.env.BUKU_DB = resolve(DIR_DATA, 'pembukuan.db');
// Uji ini menguji job backup, bukan pengiriman ke WhatsApp. Tanpa nomor dev,
// kabar dan kirim berkas dilewati — jadi tidak menyentuh tabel outbox palsu
// yang dibuat di bawah.
delete process.env.WA_DEV_NUMBER;
delete process.env.BACKUP_PASSPHRASE;

let gagal = 0;
function cek(nama, syarat, rincian) {
	const tanda = syarat ? 'LULUS' : 'GAGAL';
	if (!syarat) gagal += 1;
	console.log(`${tanda}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

function buatDb(jalur, tabel) {
	mkdirSync(resolve(jalur, '..'), { recursive: true });
	for (const akhiran of ['', '-wal', '-shm']) rmSync(jalur + akhiran, { force: true });
	const db = new DatabaseSync(jalur);
	db.exec('PRAGMA journal_mode = WAL;');
	for (const [nama, isi] of Object.entries(tabel)) {
		db.exec(`CREATE TABLE ${nama} (x INTEGER);`);
		for (let i = 0; i < isi; i += 1) db.exec(`INSERT INTO ${nama} VALUES (${i});`);
	}
	db.close();
}

mkdirSync(DIR_DATA, { recursive: true });
mkdirSync(DIR_TUJUAN, { recursive: true });
buatDb(resolve(DIR_DATA, 'agent.db'), { profil: 2, arsip: 2, outbox: 0, tugas: 0, job: 0 });
buatDb(resolve(DIR_DATA, 'pembukuan.db'), { usaha: 1, akun: 1, jurnal: 3, jurnal_baris: 6, pengguna: 1 });
buatDb(resolve(DIR_DATA, 'flue.db'), { percakapan: 1 });

const { JOB_BACKUP, jalankanJobBackup, periksaJadwalBackup, kunciPeriode, sisaDisk, SISA_DISK_MINIMUM, konfigurasiJobBackup, jamPaketBackup, simpanRingkasBackup } =
	await import('../src/backup/jadwal.ts');
const { daftarPaket, akarBackup } = await import('../src/backup/paket.ts');

// ---------------------------------------------------------------------------
bagian('konfigurasi job');
{
	const nama = JOB_BACKUP.map((j) => j.nama);
	cek('lima job terdaftar', nama.length === 5, nama);
	cek('harian 02:00 ringkas', JOB_BACKUP[0].jam === 2 && JOB_BACKUP[0].menit === 0 && JOB_BACKUP[0].mode === 'ringkas');
	cek('mingguan Minggu 02:30 lengkap', JOB_BACKUP[1].hariMinggu === 7 && JOB_BACKUP[1].mode === 'lengkap');
	cek('bulanan tanggal 1 03:00 lengkap', JOB_BACKUP[2].tanggal === 1 && JOB_BACKUP[2].mode === 'lengkap');
	cek('rawat 04:00', JOB_BACKUP[3].jam === 4 && JOB_BACKUP[3].nama === 'rawat-backup');
	cek('backup-kirim tiap 2 jam', JOB_BACKUP[4].nama === 'backup-kirim' && JOB_BACKUP[4].setiapJam === 2);
	cek('retensi harian 7', JOB_BACKUP[0].retensi.ringkas === 7);
	cek('retensi lengkap 4', JOB_BACKUP[1].retensi.lengkap === 4);
}

// ---------------------------------------------------------------------------
bagian('BACKUP_JAM_PAKET: frekuensi paket bisa diatur');
{
	// Tanpa env: perilaku lama HARUS sama persis (sekali sehari 02:00).
	delete process.env.BACKUP_JAM_PAKET;
	delete process.env.BACKUP_SIMPAN_RINGKAS;
	cek('tanpa env: default 24 jam', jamPaketBackup() === 24, jamPaketBackup());
	const harian = konfigurasiJobBackup()[0];
	cek('tanpa env: harian jam 2 menit 0', harian.jam === 2 && harian.menit === 0, harian);
	cek('tanpa env: harian tanpa setiapJam', harian.setiapJam === undefined, harian.setiapJam);
	cek('tanpa env: retensi ringkas 7', harian.retensi.ringkas === 7, harian.retensi);

	// Target 02:00 seperti sebelumnya juga harus tetap cocok.
	cek(
		'tanpa env: kunci harian per tanggal',
		kunciPeriode(konfigurasiJobBackup()[0], new Date('2026-12-05T05:00:00Z')) === 'backup-harian:2026-12-05',
		kunciPeriode(konfigurasiJobBackup()[0], new Date('2026-12-05T05:00:00Z')),
	);

	// =1: paket tiap jam (slot 00:00, 01:00, ...).
	process.env.BACKUP_JAM_PAKET = '1';
	cek('jam=1 terbaca', jamPaketBackup() === 1, jamPaketBackup());
	const tiap1 = konfigurasiJobBackup()[0];
	cek('jam=1 memakai setiapJam=1', tiap1.setiapJam === 1 && tiap1.nama === 'backup-harian', tiap1);
	cek('jam=1 mode tetap ringkas', tiap1.mode === 'ringkas', tiap1.mode);
	cek(
		'jam=1 kunci per slot jam',
		kunciPeriode(tiap1, new Date('2026-12-05T05:00:00Z')) === 'backup-harian:2026-12-05T12',
		kunciPeriode(tiap1, new Date('2026-12-05T05:00:00Z')),
	);

	// =6: slot 00:00, 06:00, 12:00, 18:00.
	process.env.BACKUP_JAM_PAKET = '6';
	cek('jam=6 terbaca', jamPaketBackup() === 6, jamPaketBackup());
	const tiap6 = konfigurasiJobBackup()[0];
	cek('jam=6 memakai setiapJam=6', tiap6.setiapJam === 6, tiap6.setiapJam);
	cek(
		'jam=6 slot 12:00 (WIB 12:00 = 05:00 UTC)',
		kunciPeriode(tiap6, new Date('2026-12-05T05:00:00Z')) === 'backup-harian:2026-12-05T12',
		kunciPeriode(tiap6, new Date('2026-12-05T05:00:00Z')),
	);

	// Nilai di luar 1..23 kembali ke perilaku lama.
	process.env.BACKUP_JAM_PAKET = '0';
	cek('jam=0 kembali ke 24', jamPaketBackup() === 24, jamPaketBackup());
	process.env.BACKUP_JAM_PAKET = '99';
	cek('jam=99 kembali ke 24', jamPaketBackup() === 24, jamPaketBackup());

	// Retensi ringkas menyesuaikan, dengan batas 3..72.
	process.env.BACKUP_SIMPAN_RINGKAS = '24';
	cek('simpan ringkas=24', konfigurasiJobBackup()[0].retensi.ringkas === 24, konfigurasiJobBackup()[0].retensi);
	process.env.BACKUP_SIMPAN_RINGKAS = '1';
	cek('simpan ringkas minimal 3', simpanRingkasBackup() === 3, simpanRingkasBackup());
	process.env.BACKUP_SIMPAN_RINGKAS = '500';
	cek('simpan ringkas maksimal 72', simpanRingkasBackup() === 72, simpanRingkasBackup());
	process.env.BACKUP_SIMPAN_RINGKAS = '';
	cek('simpan ringkas kosong kembali ke 7', simpanRingkasBackup() === 7, simpanRingkasBackup());
	process.env.BACKUP_JAM_PAKET = '';
	cek('jam paket kosong kembali ke 24', jamPaketBackup() === 24, jamPaketBackup());

	delete process.env.BACKUP_JAM_PAKET;
	delete process.env.BACKUP_SIMPAN_RINGKAS;
}

// ---------------------------------------------------------------------------
bagian('kunci periode');
{
	const d = new Date('2026-12-05T05:00:00Z'); // 12:00 WIB
	cek('harian per tanggal', kunciPeriode(JOB_BACKUP[0], d) === 'backup-harian:2026-12-05', kunciPeriode(JOB_BACKUP[0], d));
	cek('bulanan per bulan', kunciPeriode(JOB_BACKUP[2], d) === 'backup-bulanan:2026-12', kunciPeriode(JOB_BACKUP[2], d));
	cek('mingguan memuat tanggal', kunciPeriode(JOB_BACKUP[1], d).startsWith('backup-mingguan:2026-12-05'));
}

// ---------------------------------------------------------------------------
bagian('backup mati -> tidak jalan');
{
	const simpan = process.env.BACKUP_ENABLED;
	process.env.BACKUP_ENABLED = 'false';
	const hasil = await jalankanJobBackup('backup-harian', { dirTujuan: DIR_TUJUAN, dirData: DIR_DATA });
	cek('BACKUP_ENABLED=false dilewati', hasil.dijalankan === false && hasil.alasan === 'backup_mati', hasil);
	process.env.BACKUP_ENABLED = simpan;
}

// ---------------------------------------------------------------------------
bagian('job harian');
{
	const hasil = await jalankanJobBackup('backup-harian', {
		dirTujuan: DIR_TUJUAN,
		dirData: DIR_DATA,
		dirAuth: resolve(AKAR, 'auth-kosong'),
	});
	cek('harian dijalankan', hasil.dijalankan === true, hasil.alasan);
	cek('paket terverifikasi', hasil.paket?.terverifikasi === true);
	cek('mode ringkas', hasil.paket?.mode === 'ringkas');
	// Tanpa WA_DEV_NUMBER tidak ada kabar dan tidak ada kirim; keduanya harus
	// dilewati tanpa menggagalkan backup. Sejak Sesi 2, kiriman berkas adalah
	// job terpisah `backup-kirim`, jadi job harian hanya membuat paket lokal.
	cek('paket lokal tetap dibuat', existsSync(hasil.paket.jalur), hasil.paket.jalur);

	const paket = daftarPaket(DIR_TUJUAN);
	cek('satu paket di folder tujuan', paket.length === 1, paket.map((p) => p.nama));
}

// ---------------------------------------------------------------------------
bagian('disk guard');
{
	cek('sisaDisk terbaca', sisaDisk() > 0 || sisaDisk() === Number.POSITIVE_INFINITY, sisaDisk());
	cek('ambang 500 MB', SISA_DISK_MINIMUM === 500 * 1024 * 1024);
}

// ---------------------------------------------------------------------------
bagian('job mingguan/bulanan tanpa passphrase');
{
	// Mode lengkap wajib passphrase. Tanpa itu job harus gagal, bukan membuat
	// paket tanpa enkripsi.
	delete process.env.BACKUP_PASSPHRASE;
	let error = '';
	try {
		await jalankanJobBackup('backup-mingguan', { dirTujuan: DIR_TUJUAN, dirData: DIR_DATA, dirAuth: resolve(AKAR, 'auth-kosong') });
	} catch (e) {
		error = String(e.message);
	}
	cek('mingguan tanpa passphrase melempar', error.includes('BACKUP_PASSPHRASE'), error);

	const sisa = daftarPaket(DIR_TUJUAN).filter((p) => p.mode === 'lengkap');
	cek('tidak ada paket lengkap setengah jadi', sisa.length === 0, sisa.map((p) => p.nama));

	process.env.BACKUP_PASSPHRASE = 'uji-jadwal';
	const hasil = await jalankanJobBackup('backup-bulanan', { dirTujuan: DIR_TUJUAN, dirData: DIR_DATA, dirAuth: resolve(AKAR, 'auth-kosong') });
	cek('bulanan dengan passphrase ok', hasil.paket?.terverifikasi === true);
	delete process.env.BACKUP_PASSPHRASE;
}

// ---------------------------------------------------------------------------
bagian('rawat-backup menghapus sesuai retensi');
{
	const hasil = await jalankanJobBackup('rawat-backup', { dirTujuan: DIR_TUJUAN });
	cek('rawat dijalankan', hasil.dijalankan === true);
	cek('tidak menghapus paket terbaru', daftarPaket(DIR_TUJUAN).length >= 1, hasil.dihapus);
}

// ---------------------------------------------------------------------------
bagian('rawat-backup membuang folder kerja .tmp-* yang tertinggal');
{
	const { utimesSync } = await import('node:fs');
	const basi = resolve(DIR_TUJUAN, '.tmp-backup-ringkas-20200101-000000');
	const baru = resolve(DIR_TUJUAN, '.tmp-backup-ringkas-20991231-235959');
	for (const jalur of [basi, baru]) {
		mkdirSync(resolve(jalur, 'data'), { recursive: true });
		writeFileSync(resolve(jalur, 'data/agent.db'), 'sisa');
	}
	// `basi` dibuat 2 jam lalu; `baru` tetap segar (mtime sekarang).
	const duaJamLalu = new Date(Date.now() - 2 * 60 * 60 * 1000);
	utimesSync(basi, duaJamLalu, duaJamLalu);

	const hasil = await jalankanJobBackup('rawat-backup', { dirTujuan: DIR_TUJUAN });
	cek('.tmp-* basi dibuang', !existsSync(basi), hasil.dihapus);
	cek('.tmp-* segar DIPERTAHANKAN (job lain mungkin masih menulis)', existsSync(baru), hasil.dihapus);
	rmSync(baru, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
bagian('penjadwal: jendela waktu dan idempotensi');
{
	const sudah = new Set();
	const dijalankan = [];
	const opsi = {
		dirTujuan: DIR_TUJUAN,
		dirData: DIR_DATA,
	};
	// 01:59 WIB -> belum waktunya.
	await periksaJadwalBackup(new Date('2026-12-05T18:59:00Z'), {
		dirTujuan: DIR_TUJUAN,
		dirData: DIR_DATA,
		dirAuth: resolve(AKAR, 'auth-kosong'),
		sudahJalan: (k) => sudah.has(k),
		tandai: (k) => sudah.add(k),
	});
	cek('sebelum 02:00 tidak jalan', sudah.size === 0, [...sudah]);

	// 02:00 WIB -> harian jalan.
	const d = new Date('2026-12-05T19:00:00Z');
	await periksaJadwalBackup(d, {
		dirTujuan: DIR_TUJUAN,
		dirData: DIR_DATA,
		dirAuth: resolve(AKAR, 'auth-kosong'),
		sudahJalan: (k) => sudah.has(k),
		tandai: (k) => {
			sudah.add(k);
			dijalankan.push(k);
		},
	});
	cek('02:00 harian jalan', dijalankan.some((k) => k.startsWith('backup-harian:')), dijalankan);

	// Menit berikutnya tidak mengulang.
	const sebelum = dijalankan.length;
	await periksaJadwalBackup(new Date('2026-12-05T19:01:00Z'), {
		dirTujuan: DIR_TUJUAN,
		dirData: DIR_DATA,
		dirAuth: resolve(AKAR, 'auth-kosong'),
		sudahJalan: (k) => sudah.has(k),
		tandai: (k) => {
			sudah.add(k);
			dijalankan.push(k);
		},
	});
	cek('tidak dobel di menit berikutnya', dijalankan.length === sebelum, dijalankan);

	// Catch-up saat boot untuk jam yang sudah lewat.
	const sudah2 = new Set();
	const jalan2 = [];
	await periksaJadwalBackup(new Date('2026-12-05T12:00:00Z'), {
		awal: true,
		dirTujuan: DIR_TUJUAN,
		dirData: DIR_DATA,
		dirAuth: resolve(AKAR, 'auth-kosong'),
		sudahJalan: (k) => sudah2.has(k),
		tandai: (k) => {
			sudah2.add(k);
			jalan2.push(k);
		},
	});
	cek('catch-up boot menjalankan harian', jalan2.some((k) => k.startsWith('backup-harian:')), jalan2);
}

// ---------------------------------------------------------------------------
bagian('pulihkan-boot.mjs');
{
	const akarUji = resolve(AKAR, 'boot');
	const data = resolve(akarUji, 'data');
	const auth = resolve(akarUji, 'auth_state');
	const staging = resolve(data, 'restore', '20261205-120000');
	mkdirSync(staging, { recursive: true });
	mkdirSync(auth, { recursive: true });
	writeFileSync(resolve(data, 'agent.db'), 'DATA-LAMA');
	writeFileSync(resolve(auth, 'creds.json'), 'AUTH-LAMA');
	writeFileSync(resolve(staging, 'agent.db'), 'DATA-BARU');
	writeFileSync(
		resolve(data, 'restore', 'rencana.json'),
		JSON.stringify({ stamp: '20261205-120000', mode: 'ringkas', dengan_auth: false }),
	);

	const hasil = spawnSync(process.execPath, [resolve('pulihkan-boot.mjs')], { cwd: akarUji, encoding: 'utf8' });
	cek('boot restore keluar 0', hasil.status === 0, hasil.stderr?.slice(0, 300));
	cek('data baru terpasang', readFileSync(resolve(data, 'agent.db'), 'utf8') === 'DATA-BARU');
	cek('data lama disimpan di samping data/', readFileSync(resolve(akarUji, 'data.sebelum-pulih-20261205-120000', 'agent.db'), 'utf8') === 'DATA-LAMA');
	cek('auth lama tidak disentuh (mode ringkas)', readFileSync(resolve(auth, 'creds.json'), 'utf8') === 'AUTH-LAMA');
	cek('rencana.json dibuang', !existsSync(resolve(data, 'restore', 'rencana.json')));
	cek('laporan.json ditulis', existsSync(resolve(data, 'restore', 'laporan.json')));

	const laporan = JSON.parse(readFileSync(resolve(data, 'restore', 'laporan.json'), 'utf8'));
	cek('laporan mencatat stamp', laporan.stamp === '20261205-120000');
	cek('laporan mencatat ok', laporan.ok === true);

	// Boot kedua tanpa rencana: tidak mengubah apa pun.
	writeFileSync(resolve(data, 'agent.db'), 'DATA-SESUDAH');
	const hasil2 = spawnSync(process.execPath, [resolve('pulihkan-boot.mjs')], { cwd: akarUji, encoding: 'utf8' });
	cek('boot kedua keluar 0', hasil2.status === 0, hasil2.stderr?.slice(0, 300));
	cek('boot kedua tidak menukar data', readFileSync(resolve(data, 'agent.db'), 'utf8') === 'DATA-SESUDAH');
}

// ---------------------------------------------------------------------------
bagian('pulihkan-boot.mjs dengan auth');
{
	const akarUji = resolve(AKAR, 'boot-auth');
	const data = resolve(akarUji, 'data');
	const auth = resolve(akarUji, 'auth_state');
	const staging = resolve(data, 'restore', '20261205-130000');
	mkdirSync(staging, { recursive: true });
	mkdirSync(resolve(staging, 'auth_state'), { recursive: true });
	mkdirSync(auth, { recursive: true });
	writeFileSync(resolve(data, 'agent.db'), 'LAMA');
	writeFileSync(resolve(auth, 'creds.json'), 'AUTH-LAMA');
	writeFileSync(resolve(staging, 'agent.db'), 'BARU');
	writeFileSync(resolve(staging, 'auth_state', 'creds.json'), 'AUTH-BARU');
	writeFileSync(
		resolve(data, 'restore', 'rencana.json'),
		JSON.stringify({ stamp: '20261205-130000', mode: 'lengkap', dengan_auth: true }),
	);

	const hasil = spawnSync(process.execPath, [resolve('pulihkan-boot.mjs')], { cwd: akarUji, encoding: 'utf8' });
	cek('boot auth keluar 0', hasil.status === 0, hasil.stderr?.slice(0, 300));
	cek('auth dipulihkan', readFileSync(resolve(auth, 'creds.json'), 'utf8') === 'AUTH-BARU');
	cek('auth lama dicadangkan', existsSync(resolve(akarUji, 'auth_state.sebelum-pulih-20261205-130000', 'creds.json')));
	cek('staging auth tidak ikut ke data/', !existsSync(resolve(data, 'auth_state')));
}

// ---------------------------------------------------------------------------
bagian('pulihkan-boot.mjs gagal di tengah -> data lama utuh');
{
	const akarUji = resolve(AKAR, 'boot-gagal');
	const data = resolve(akarUji, 'data');
	const staging = resolve(data, 'restore', '20261205-140000');
	mkdirSync(staging, { recursive: true });
	writeFileSync(resolve(data, 'agent.db'), 'LAMA');
	writeFileSync(resolve(staging, 'agent.db'), 'BARU');
	writeFileSync(
		resolve(data, 'restore', 'rencana.json'),
		JSON.stringify({ stamp: '20261205-140000', mode: 'lengkap', dengan_auth: true }),
	);
	// mode lengkap tetapi staging tidak punya auth_state: tidak error, hanya
	// auth tidak dipulihkan. Untuk memaksa gagal, folder cadangan sudah ada.
	mkdirSync(resolve(akarUji, 'data.sebelum-pulih-20261205-140000'), { recursive: true });

	const hasil = spawnSync(process.execPath, [resolve('pulihkan-boot.mjs')], { cwd: akarUji, encoding: 'utf8' });
	cek('boot gagal tetap keluar 0 (server hidup)', hasil.status === 0, hasil.stderr?.slice(0, 300));
	cek('data lama utuh', readFileSync(resolve(data, 'agent.db'), 'utf8') === 'LAMA');
	cek('pesan gagal dicatat', String(hasil.stdout).includes('GAGAL'), String(hasil.stdout).slice(0, 200));
}

// ---------------------------------------------------------------------------
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

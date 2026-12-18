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
// Tanpa baris ini, backup-memori yang kedua kali akan dilewati karena tidak ada
// perubahan data, dan uji lama yang mengharapkan paket selalu dibuat jadi gagal.
process.env.BACKUP_HANYA_JIKA_BERUBAH = 'false';
// Memori memakai DB sendiri (skema lengkap dibuat otomatis oleh memori.ts).
// Kalau diarahkan ke agent.db uji yang skemanya minimal, koneksi memori gagal
// dan daftar paket belum-terkirim tidak terbaca.
process.env.MEMORI_DB = resolve(AKAR, 'memori', 'agent.db');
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
// Flue 3: percakapan disimpan per berkas di data/agents/, bukan flue.db.

const { JOB_BACKUP, jalankanJobBackup, periksaJadwalBackup, kunciPeriode, sisaDisk, SISA_DISK_MINIMUM, konfigurasiJobBackup, jamPaketBackup, simpanRingkasBackup, simpanMemoriBackup, setiapHariMemori } =
	await import('../src/backup/jadwal.ts');
const { daftarPaket, akarBackup } = await import('../src/backup/paket.ts');

// ---------------------------------------------------------------------------
bagian('konfigurasi job');
{
	const nama = JOB_BACKUP.map((j) => j.nama);
	cek('tiga job terdaftar', nama.length === 3, nama);
	cek('urutan: memori, rawat, kirim', nama.join(',') === 'backup-memori,rawat-backup,backup-kirim', nama);
	cek('memori tiap 1 jam dicek, mode memori', JOB_BACKUP[0].setiapJam === 1 && JOB_BACKUP[0].mode === 'memori', JOB_BACKUP[0]);
	cek('memori tiap 2 hari', JOB_BACKUP[0].setiapHari === 2, JOB_BACKUP[0].setiapHari);
	cek('backup-harian tidak dijadwalkan lagi', !nama.includes('backup-harian'), nama);
	cek('mingguan/bulanan tidak dijadwalkan', !nama.includes('backup-mingguan') && !nama.includes('backup-bulanan'), nama);
	cek('rawat 04:00', JOB_BACKUP[1].jam === 4 && JOB_BACKUP[1].nama === 'rawat-backup');
	cek('backup-kirim tiap 1 jam', JOB_BACKUP[2].nama === 'backup-kirim' && JOB_BACKUP[2].setiapJam === 1);
	cek('retensi memori 8', JOB_BACKUP[0].retensi.memori === 8);
	cek('retensi lengkap 4', JOB_BACKUP[0].retensi.lengkap === 4);
}

// ---------------------------------------------------------------------------
bagian('BACKUP_MEMORI_HARI + BACKUP_SIMPAN_MEMORI');
{
	delete process.env.BACKUP_MEMORI_HARI;
	delete process.env.BACKUP_SIMPAN_MEMORI;
	cek('tanpa env: tiap 2 hari', setiapHariMemori() === 2, setiapHariMemori());
	cek('tanpa env: simpan memori 8', simpanMemoriBackup() === 8, simpanMemoriBackup());
	cek('tanpa env: job memori setiapHari=2', konfigurasiJobBackup()[0].setiapHari === 2, konfigurasiJobBackup()[0]);

	process.env.BACKUP_MEMORI_HARI = '1';
	cek('hari=1 terbaca', setiapHariMemori() === 1, setiapHariMemori());
	process.env.BACKUP_MEMORI_HARI = '0';
	cek('hari=0 kembali ke 2', setiapHariMemori() === 2, setiapHariMemori());
	process.env.BACKUP_MEMORI_HARI = '99';
	cek('hari=99 kembali ke 2', setiapHariMemori() === 2, setiapHariMemori());

	process.env.BACKUP_SIMPAN_MEMORI = '1';
	cek('simpan memori minimal 2', simpanMemoriBackup() === 2, simpanMemoriBackup());
	process.env.BACKUP_SIMPAN_MEMORI = '500';
	cek('simpan memori maksimal 30', simpanMemoriBackup() === 30, simpanMemoriBackup());
	process.env.BACKUP_SIMPAN_MEMORI = '';
	cek('simpan memori kosong kembali ke 8', simpanMemoriBackup() === 8, simpanMemoriBackup());

	delete process.env.BACKUP_MEMORI_HARI;
	delete process.env.BACKUP_SIMPAN_MEMORI;
}

// ---------------------------------------------------------------------------
bagian('BACKUP_JAM_PAKET: frekuensi paket lama bisa diatur');
{
	// Tanpa env: default 1 jam (dicek tiap jam), retensi ringkas 24.
	delete process.env.BACKUP_JAM_PAKET;
	delete process.env.BACKUP_SIMPAN_RINGKAS;
	cek('tanpa env: default 1 jam', jamPaketBackup() === 1, jamPaketBackup());
	cek('tanpa env: retensi ringkas 24', simpanRingkasBackup() === 24, simpanRingkasBackup());

	// Kunci per slot jam (setiap jam beda slot).
	cek(
		'tanpa env: kunci memori per slot jam',
		kunciPeriode(konfigurasiJobBackup()[0], new Date('2026-12-05T05:00:00Z')) === 'backup-memori:2026-12-05T12',
		kunciPeriode(konfigurasiJobBackup()[0], new Date('2026-12-05T05:00:00Z')),
	);

	// Nilai di luar 1..23 kembali ke default 1.
	process.env.BACKUP_JAM_PAKET = '0';
	cek('jam=0 kembali ke 1', jamPaketBackup() === 1, jamPaketBackup());
	process.env.BACKUP_JAM_PAKET = '99';
	cek('jam=99 kembali ke 1', jamPaketBackup() === 1, jamPaketBackup());
	process.env.BACKUP_JAM_PAKET = '24';
	cek('jam=24 bukan lagi default valid, jatuh ke 1', jamPaketBackup() === 1, jamPaketBackup());

	// Retensi ringkas menyesuaikan, dengan batas 3..72.
	process.env.BACKUP_SIMPAN_RINGKAS = '24';
	cek('simpan ringkas=24', simpanRingkasBackup() === 24, simpanRingkasBackup());
	process.env.BACKUP_SIMPAN_RINGKAS = '1';
	cek('simpan ringkas minimal 3', simpanRingkasBackup() === 3, simpanRingkasBackup());
	process.env.BACKUP_SIMPAN_RINGKAS = '500';
	cek('simpan ringkas maksimal 72', simpanRingkasBackup() === 72, simpanRingkasBackup());
	process.env.BACKUP_SIMPAN_RINGKAS = '';
	cek('simpan ringkas kosong kembali ke 24', simpanRingkasBackup() === 24, simpanRingkasBackup());
	process.env.BACKUP_JAM_PAKET = '';
	cek('jam paket kosong kembali ke 1', jamPaketBackup() === 1, jamPaketBackup());

	delete process.env.BACKUP_JAM_PAKET;
	delete process.env.BACKUP_SIMPAN_RINGKAS;
}

// ---------------------------------------------------------------------------
bagian('kunci periode');
{
	const d = new Date('2026-12-05T05:00:00Z'); // 12:00 WIB
	cek('memori per slot jam', kunciPeriode(JOB_BACKUP[0], d) === 'backup-memori:2026-12-05T12', kunciPeriode(JOB_BACKUP[0], d));
	cek('rawat per tanggal', kunciPeriode(JOB_BACKUP[1], d) === 'rawat-backup:2026-12-05', kunciPeriode(JOB_BACKUP[1], d));
	cek('kirim per slot jam', kunciPeriode(JOB_BACKUP[2], d) === 'backup-kirim:2026-12-05T12', kunciPeriode(JOB_BACKUP[2], d));
}

// ---------------------------------------------------------------------------
bagian('backup mati -> tidak jalan');
{
	const simpan = process.env.BACKUP_ENABLED;
	process.env.BACKUP_ENABLED = 'false';
	const hasil = await jalankanJobBackup('backup-memori', { dirTujuan: DIR_TUJUAN, dirData: DIR_DATA });
	cek('BACKUP_ENABLED=false dilewati', hasil.dijalankan === false && hasil.alasan === 'backup_mati', hasil);
	process.env.BACKUP_ENABLED = simpan;
}

// ---------------------------------------------------------------------------
bagian('job memori');
{
	const hasil = await jalankanJobBackup('backup-memori', {
		dirTujuan: DIR_TUJUAN,
		dirData: DIR_DATA,
		dirAuth: resolve(AKAR, 'auth-kosong'),
	});
	cek('memori dijalankan', hasil.dijalankan === true, hasil.alasan);
	cek('paket terverifikasi', hasil.paket?.terverifikasi === true);
	cek('mode memori', hasil.paket?.mode === 'memori');
	// Tanpa WA_DEV_NUMBER tidak ada kabar dan tidak ada kirim; keduanya harus
	// dilewati tanpa menggagalkan backup. Kiriman berkas adalah job terpisah
	// `backup-kirim`, jadi job memori hanya membuat paket lokal.
	cek('paket lokal tetap dibuat', existsSync(hasil.paket.jalur), hasil.paket.jalur);

	const paket = daftarPaket(DIR_TUJUAN);
	cek('satu paket memori di folder tujuan', paket.filter((p) => p.mode === 'memori').length === 1, paket.map((p) => p.nama));

	// Paket kedua di tick berikutnya harus ditahan gerbang 2 hari.
	const lagi = await jalankanJobBackup('backup-memori', { dirTujuan: DIR_TUJUAN, dirData: DIR_DATA });
	cek('paket memori tidak dibuat tiap jam', lagi.dijalankan === false && lagi.alasan === 'belum_jatuh_tempo', lagi);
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
	cek('02:00 memori jalan', dijalankan.some((k) => k.startsWith('backup-memori:')), dijalankan);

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
	cek('catch-up boot menjalankan memori', jalan2.some((k) => k.startsWith('backup-memori:')), jalan2);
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
bagian('pulihkan-boot.mjs mode memori: hanya agent.db ditukar');
{
	const akarUji = resolve(AKAR, 'boot-memori');
	const data = resolve(akarUji, 'data');
	const staging = resolve(data, 'restore', '20261213-100000');
	mkdirSync(staging, { recursive: true });
	writeFileSync(resolve(data, 'agent.db'), 'AGENT-LAMA');
	writeFileSync(resolve(data, 'agent.db-wal'), 'WAL-LAMA');
	writeFileSync(resolve(data, 'pembukuan.db'), 'PEMBUKUAN-TETAP');
	writeFileSync(resolve(data, 'flue.db'), 'FLUE-TETAP');
	writeFileSync(resolve(staging, 'agent.db'), 'AGENT-BARU');
	writeFileSync(resolve(staging, 'memori-ringkasan.txt'), '# Ringkasan');
	writeFileSync(
		resolve(data, 'restore', 'rencana.json'),
		JSON.stringify({ stamp: '20261213-100000', mode: 'memori', dengan_auth: false }),
	);

	const hasil = spawnSync(process.execPath, [resolve('pulihkan-boot.mjs')], { cwd: akarUji, encoding: 'utf8' });
	cek('boot memori keluar 0', hasil.status === 0, hasil.stderr?.slice(0, 300));
	cek('agent.db baru terpasang', readFileSync(resolve(data, 'agent.db'), 'utf8') === 'AGENT-BARU');
	cek('agent.db-wal lama tidak tertinggal', !existsSync(resolve(data, 'agent.db-wal')));
	cek(
		'agent.db lama dicadangkan di samping data/',
		readFileSync(resolve(akarUji, 'agent.sebelum-pulih-20261213-100000.db'), 'utf8') === 'AGENT-LAMA',
	);
	cek('pembukuan.db TIDAK tersentuh', readFileSync(resolve(data, 'pembukuan.db'), 'utf8') === 'PEMBUKUAN-TETAP');
	cek('flue.db TIDAK tersentuh', readFileSync(resolve(data, 'flue.db'), 'utf8') === 'FLUE-TETAP');
	cek('rencana.json dibuang', !existsSync(resolve(data, 'restore', 'rencana.json')));
	cek('laporan.json mencatat mode memori', JSON.parse(readFileSync(resolve(data, 'restore', 'laporan.json'), 'utf8')).mode === 'memori');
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
// Koneksi memori harus ditutup dulu; kalau tidak, Windows mengunci folder dan
// rmSync gagal dengan EPERM.
const { closeMemori } = await import('../src/memori.ts');
closeMemori();
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

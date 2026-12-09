// Uji autobackup "hanya kalau ada perubahan" (src/backup/sidik.ts + jadwal.ts).
//
// Jalankan dari sandbox/: node test/uji-backup-sidik.mjs
// Tanpa socket, tanpa jaringan, tanpa model. Semua job memakai folder sementara.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const AKAR = resolve('data/uji-backup-sidik');
const DIR_DATA = resolve(AKAR, 'data');
const DIR_TUJUAN = resolve(AKAR, 'tujuan');

process.env.BACKUP_ENABLED = 'true';
process.env.BACKUP_TUJUAN = 'lokal';
process.env.MEMORI_DB = resolve(DIR_DATA, 'agent.db');
process.env.BUKU_DB = resolve(DIR_DATA, 'pembukuan.db');
delete process.env.WA_DEV_NUMBER;
delete process.env.BACKUP_PASSPHRASE;
delete process.env.BACKUP_HANYA_JIKA_BERUBAH;
delete process.env.BACKUP_PAKSA_JAM;

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(DIR_DATA, { recursive: true });
mkdirSync(DIR_TUJUAN, { recursive: true });

function buatDb(jalur, ddl) {
	for (const a of ['', '-wal', '-shm']) rmSync(jalur + a, { force: true });
	const db = new DatabaseSync(jalur);
	db.exec('PRAGMA journal_mode = WAL;');
	db.exec(ddl);
	db.close();
}

// Skema minimal: hanya kolom yang dibaca sidik (COUNT + MAX(id) bila ada id).
buatDb(
	resolve(DIR_DATA, 'pembukuan.db'),
	`CREATE TABLE usaha (id INTEGER PRIMARY KEY, x TEXT);
	 CREATE TABLE buku_aktif (jid TEXT PRIMARY KEY);
	 CREATE TABLE pengguna (usaha_id INT, jid TEXT, PRIMARY KEY (usaha_id, jid));
	 CREATE TABLE akun (id INTEGER PRIMARY KEY, x TEXT);
	 CREATE TABLE kategori (id INTEGER PRIMARY KEY);
	 CREATE TABLE jurnal (id INTEGER PRIMARY KEY, x TEXT);
	 CREATE TABLE jurnal_baris (id INTEGER PRIMARY KEY);
	 CREATE TABLE audit (id INTEGER PRIMARY KEY);
	 CREATE TABLE periode (id INTEGER PRIMARY KEY);
	 CREATE TABLE pengaturan (usaha_id INT, kunci TEXT, PRIMARY KEY (usaha_id, kunci));
	 CREATE TABLE jadwal_buku (id INTEGER PRIMARY KEY);
	 CREATE TABLE karyawan (id INTEGER PRIMARY KEY, nama TEXT);
	 CREATE TABLE komponen_gaji (id INTEGER PRIMARY KEY);
	 CREATE TABLE absensi (id INTEGER PRIMARY KEY);
	 CREATE TABLE pinjaman (id INTEGER PRIMARY KEY);
	 CREATE TABLE payroll (id INTEGER PRIMARY KEY);
	 CREATE TABLE payroll_baris (id INTEGER PRIMARY KEY);
	 CREATE TABLE faktur (id INTEGER PRIMARY KEY);
	 CREATE TABLE kunci_job (nama TEXT PRIMARY KEY);`,
);
buatDb(
	resolve(DIR_DATA, 'agent.db'),
	`CREATE TABLE profil (jid TEXT PRIMARY KEY, x TEXT);
	 CREATE TABLE tugas (id TEXT PRIMARY KEY);
	 CREATE TABLE permintaan (id TEXT PRIMARY KEY);
	 CREATE TABLE arsip (id INTEGER PRIMARY KEY, teks TEXT);
	 CREATE TABLE outbox (id INTEGER PRIMARY KEY, teks TEXT);
	 CREATE TABLE job (nama TEXT PRIMARY KEY);
	 CREATE TABLE kirim (id INTEGER PRIMARY KEY);
	 CREATE TABLE backup_terkirim (id INTEGER PRIMARY KEY);
	 CREATE TABLE galat (id INTEGER PRIMARY KEY);`,
);
buatDb(resolve(DIR_DATA, 'flue.db'), 'CREATE TABLE percakapan (id INTEGER PRIMARY KEY, isi TEXT);');

function eksekusi(db, sql, ...args) {
	const k = new DatabaseSync(db);
	try {
		k.prepare(sql).run(...args);
	} finally {
		k.close();
	}
}

const BUKU = resolve(DIR_DATA, 'pembukuan.db');
const AGENT = resolve(DIR_DATA, 'agent.db');
const FLUE = resolve(DIR_DATA, 'flue.db');

// Isi awal: satu usaha, satu akun, dua jurnal.
eksekusi(BUKU, "INSERT INTO usaha (id, x) VALUES (1, 'Toko')");
eksekusi(BUKU, "INSERT INTO akun (id, x) VALUES (1, 'kas')");
eksekusi(BUKU, 'INSERT INTO jurnal (id, x) VALUES (1, ?)', 'a');
eksekusi(BUKU, 'INSERT INTO jurnal (id, x) VALUES (2, ?)', 'b');

const { jalankanJobBackup } = await import('../src/backup/jadwal.ts');
const { daftarPaket } = await import('../src/backup/paket.ts');
const { hitungSidik, bacaSidik, jalurSidik, paksaJam, hanyaJikaBerubah } = await import(
	'../src/backup/sidik.ts'
);

const opsi = { dirTujuan: DIR_TUJUAN, dirData: DIR_DATA, dirAuth: resolve(AKAR, 'auth-kosong') };
const jumlah = () => daftarPaket(DIR_TUJUAN).length;

// Stempel nama paket beresolusi detik, jadi dua paket dalam detik yang sama
// menimpa berkas yang sama. Karena itu "paket dibuat" dibuktikan lewat sidik
// yang berubah, bukan lewat jumlah berkas.
async function jalankanDanCek(label, perubahan) {
	const sebelum = bacaSidik(DIR_TUJUAN)?.sidik;
	if (perubahan) perubahan();
	const hasil = await jalankanJobBackup('backup-harian', opsi);
	const sesudah = bacaSidik(DIR_TUJUAN)?.sidik;
	cek(`${label}: paket dibuat`, hasil.dijalankan === true && hasil.paket?.terverifikasi === true, hasil.alasan);
	cek(`${label}: sidik diperbarui`, Boolean(sesudah) && sesudah !== sebelum);
}

// ---------------------------------------------------------------------------
bagian('default: hanya jika berubah, paksa 24 jam');
{
	cek('hanyaJikaBerubah default true', hanyaJikaBerubah() === true);
	cek('paksaJam default 24', paksaJam() === 24, paksaJam());
	process.env.BACKUP_PAKSA_JAM = '0';
	cek('paksaJam di bawah 1 dijepit 1', paksaJam() === 1, paksaJam());
	process.env.BACKUP_PAKSA_JAM = '999';
	cek('paksaJam di atas 168 dijepit 168', paksaJam() === 168, paksaJam());
	process.env.BACKUP_PAKSA_JAM = 'ngawur';
	cek('paksaJam ngawur kembali 24', paksaJam() === 24, paksaJam());
	delete process.env.BACKUP_PAKSA_JAM;
}

// ---------------------------------------------------------------------------
bagian('putaran pertama membuat paket');
{
	const hasil = await jalankanJobBackup('backup-harian', opsi);
	cek('paket dibuat', hasil.dijalankan === true && hasil.paket?.terverifikasi === true, hasil.alasan);
	cek('satu paket di folder', jumlah() === 1, jumlah());
	cek('.sidik.json ditulis', existsSync(jalurSidik(DIR_TUJUAN)));
	const sidik = bacaSidik(DIR_TUJUAN);
	cek('sidik berisi hash', typeof sidik?.sidik === 'string' && sidik.sidik.length === 64, sidik?.sidik?.length);
	cek('.sidik.json tidak muncul di daftarPaket()', daftarPaket(DIR_TUJUAN).every((p) => !p.nama.includes('sidik')));
}

// ---------------------------------------------------------------------------
bagian('putaran kedua tanpa perubahan -> tidak membuat paket');
{
	const sebelum = jumlah();
	const sidikSebelum = bacaSidik(DIR_TUJUAN)?.sidik;
	const hasil = await jalankanJobBackup('backup-harian', opsi);
	cek('dijalankan=false', hasil.dijalankan === false, hasil);
	cek('alasan tidak_ada_perubahan', hasil.alasan === 'tidak_ada_perubahan', hasil.alasan);
	cek('tidak ada paket baru', jumlah() === sebelum, jumlah());
	cek('sidik tidak berubah', bacaSidik(DIR_TUJUAN)?.sidik === sidikSebelum);
}

// ---------------------------------------------------------------------------
bagian('tambah 1 jurnal -> paket dibuat');
{
	await jalankanDanCek('jurnal baru', () => eksekusi(BUKU, 'INSERT INTO jurnal (id, x) VALUES (3, ?)', 'c'));
}

// ---------------------------------------------------------------------------
bagian('tambah 1 karyawan -> paket dibuat');
{
	await jalankanDanCek('karyawan baru', () => eksekusi(BUKU, "INSERT INTO karyawan (id, nama) VALUES (1, 'Ani')"));
}

// ---------------------------------------------------------------------------
bagian('tambah 1 absensi -> paket dibuat');
{
	await jalankanDanCek('absensi baru', () => eksekusi(BUKU, 'INSERT INTO absensi (id) VALUES (1)'));
}

// ---------------------------------------------------------------------------
bagian('hapus 1 jurnal -> paket dibuat');
{
	await jalankanDanCek('jurnal dihapus', () => eksekusi(BUKU, 'DELETE FROM jurnal WHERE id = 3'));
}

// ---------------------------------------------------------------------------
bagian('pesan obrolan baru di flue.db TIDAK memicu paket');
{
	eksekusi(FLUE, "INSERT INTO percakapan (id, isi) VALUES (1, 'halo')");
	const sebelum = jumlah();
	const hasil = await jalankanJobBackup('backup-harian', opsi);
	cek('tidak membuat paket', hasil.dijalankan === false && hasil.alasan === 'tidak_ada_perubahan', hasil.alasan);
	cek('jumlah paket tetap', jumlah() === sebelum, jumlah());
}

// ---------------------------------------------------------------------------
bagian('tabel internal agent.db (arsip/outbox/job) TIDAK memicu paket');
{
	eksekusi(AGENT, "INSERT INTO arsip (teks) VALUES ('pesan')");
	eksekusi(AGENT, "INSERT INTO outbox (teks) VALUES ('keluar')");
	eksekusi(AGENT, "INSERT INTO job (nama) VALUES ('buku-rekap-harian')");
	const hasil = await jalankanJobBackup('backup-harian', opsi);
	cek('tidak membuat paket', hasil.dijalankan === false && hasil.alasan === 'tidak_ada_perubahan', hasil.alasan);
}

// ---------------------------------------------------------------------------
bagian('pesan profil/tugas (agent.db) MEMICU paket');
{
	await jalankanDanCek('profil baru', () =>
		eksekusi(AGENT, "INSERT INTO profil (jid, x) VALUES ('628111@s.whatsapp.net', 'nama: Budi')"),
	);
}

// ---------------------------------------------------------------------------
bagian('paket gagal verifikasi tidak menulis sidik');
{
	// Ubah data (supaya sidik berbeda) lalu rusak flue.db supaya buatPaket gagal.
	eksekusi(BUKU, 'INSERT INTO jurnal (id, x) VALUES (4, ?)', 'd');
	const sidikLama = bacaSidik(DIR_TUJUAN)?.sidik;
	const sidikBaru = hitungSidik({ dirData: DIR_DATA });
	cek('sidik data memang berubah', sidikLama !== sidikBaru);

	writeFileSync(FLUE, 'BUKAN SQLITE SAMA SEKALI');
	let melempar = false;
	try {
		await jalankanJobBackup('backup-harian', opsi);
	} catch {
		melempar = true;
	}
	cek('job melempar (paket gagal)', melempar === true);
	cek('sidik TIDAK diperbarui', bacaSidik(DIR_TUJUAN)?.sidik === sidikLama, bacaSidik(DIR_TUJUAN)?.sidik);

	// Pulihkan flue.db: percobaan berikutnya harus membuat paket.
	buatDb(FLUE, 'CREATE TABLE percakapan (id INTEGER PRIMARY KEY, isi TEXT);');
	const hasil = await jalankanJobBackup('backup-harian', opsi);
	cek('percobaan berikutnya membuat paket', hasil.dijalankan === true, hasil.alasan);
	cek('sidik diperbarui sesudah sukses', bacaSidik(DIR_TUJUAN)?.sidik === sidikBaru);
}

// ---------------------------------------------------------------------------
bagian('BACKUP_PAKSA_JAM: sidik tua -> paket tetap dibuat');
{
	// Tulis ulang sidik dengan waktu 30 jam lalu, data tidak berubah.
	const isi = bacaSidik(DIR_TUJUAN);
	writeFileSync(
		jalurSidik(DIR_TUJUAN),
		JSON.stringify({ sidik: isi.sidik, waktu: new Date(Date.now() - 30 * 60 * 60 * 1000).toISOString() }),
	);
	process.env.BACKUP_PAKSA_JAM = '24';
	const sidikSebelum = bacaSidik(DIR_TUJUAN)?.sidik;
	const hasil = await jalankanJobBackup('backup-harian', opsi);
	cek('paket tetap dibuat walau data sama', hasil.dijalankan === true, hasil.alasan);
	cek('sidik diperbarui ke waktu baru', bacaSidik(DIR_TUJUAN)?.sidik === sidikSebelum && Date.parse(bacaSidik(DIR_TUJUAN).waktu) > Date.now() - 60_000);
	delete process.env.BACKUP_PAKSA_JAM;
}

// ---------------------------------------------------------------------------
bagian('BACKUP_HANYA_JIKA_BERUBAH=false: selalu membuat paket');
{
	process.env.BACKUP_HANYA_JIKA_BERUBAH = 'false';
	cek('hanyaJikaBerubah false', hanyaJikaBerubah() === false);
	const hasil = await jalankanJobBackup('backup-harian', opsi);
	cek('paket dibuat tanpa perubahan', hasil.dijalankan === true && hasil.paket?.terverifikasi === true, hasil.alasan);
	delete process.env.BACKUP_HANYA_JIKA_BERUBAH;
}

// ---------------------------------------------------------------------------
bagian('backup-mingguan TIDAK ikut cek sidik');
{
	process.env.BACKUP_PASSPHRASE = 'uji-sidik';
	const sebelum = jumlah();
	const hasil = await jalankanJobBackup('backup-mingguan', opsi);
	cek('mingguan tetap membuat paket walau data sama', hasil.dijalankan === true && hasil.paket?.terverifikasi === true, hasil.alasan);
	cek('paket lengkap bertambah', jumlah() === sebelum + 1, jumlah());
	delete process.env.BACKUP_PASSPHRASE;
}

// ---------------------------------------------------------------------------
bagian('rawat-backup dan backup-kirim tidak terpengaruh');
{
	const rawat = await jalankanJobBackup('rawat-backup', { dirTujuan: DIR_TUJUAN });
	cek('rawat-backup tetap jalan', rawat.dijalankan === true, rawat);
	const kirim = await jalankanJobBackup('backup-kirim', { dirTujuan: DIR_TUJUAN, sekarang: new Date() });
	cek('backup-kirim tidak membuat paket (dikirim=false tanpa passphrase)', kirim.paket === undefined, kirim.alasan);
}

// ---------------------------------------------------------------------------
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA UJI BACKUP SIDIK LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;

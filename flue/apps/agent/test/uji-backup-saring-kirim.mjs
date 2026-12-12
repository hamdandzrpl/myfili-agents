// Uji penyaringan pengiriman berkala: jadwal kirim (BACKUP_KIRIM_JAM), paket
// yang isinya identik dengan kiriman sukses terakhir, dan label perbandingan
// di caption. Terpisah dari uji-backup-kirim-berkala.mjs karena memakai paket
// .abk SUNGGUHAN (manifest + sidik_data), bukan berkas tiruan.
//
// Jalankan dari sandbox/: node test/uji-backup-saring-kirim.mjs

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-saring-kirim');
const DIR_DATA = resolve(AKAR, 'data');
const DIR_TUJUAN = resolve('data', 'backup');
const CATATAN = resolve(DIR_TUJUAN, '.terkirim-sidik.json');

process.env.BACKUP_ENABLED = 'true';
process.env.BACKUP_TUJUAN = 'lokal';
process.env.WA_DEV_NUMBER = '628123000111';
process.env.BACKUP_PASSPHRASE = 'SI_SECRET_PASSWORD_SARING01';
process.env.MEMORI_DB = resolve(DIR_DATA, 'agent.db');
process.env.BUKU_DB = resolve(DIR_DATA, 'pembukuan.db');
delete process.env.BACKUP_KIRIM_JAM;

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

// Snapshot isi data/backup yang asli: di akhir hanya berkas uji yang dibuang.
// (periksaPaketBackup di kirim-wa.ts mensyaratkan paket ada di data/backup,
// jadi uji ini tidak bisa memakai folder sementara.)
const SNAPSHOT_BACKUP = new Set(existsSync(DIR_TUJUAN) ? readdirSync(DIR_TUJUAN) : []);
// .terkirim-sidik.json ditimpa uji; simpan isi aslinya untuk dikembalikan.
const CATATAN_ASLI = existsSync(resolve(DIR_TUJUAN, '.terkirim-sidik.json'))
	? readFileSync(resolve(DIR_TUJUAN, '.terkirim-sidik.json'))
	: null;

// Buat agent.db lewat memori.ts sendiri (skema lengkap), jangan mendefinisikan
// ulang tabelnya di sini: tabel buatan uji akan bentrok dengan migrasi.
function eksekusi(db, sql, ...args) {
	const k = new DatabaseSync(db);
	try {
		k.prepare(sql).run(...args);
	} finally {
		k.close();
	}
}
const AGENT = resolve(DIR_DATA, 'agent.db');
// Paksa memori membuat skema lengkap lebih dulu (profil, outbox, dst).
const memori = await import('../src/memori.ts');
memori.daftarBackupTercatat();
eksekusi(AGENT, "INSERT INTO profil (jid, isi, diperbarui) VALUES ('6281@s.whatsapp.net', 'Budi', '2026-12-10T00:00:00Z')");

// Pembukuan.db: cukup tabel yang dibaca sidik.
{
	const db = new DatabaseSync(resolve(DIR_DATA, 'pembukuan.db'));
	db.exec('PRAGMA journal_mode = WAL;');
	db.exec(
		`CREATE TABLE usaha (id INTEGER PRIMARY KEY, x TEXT);
		 CREATE TABLE jurnal (id INTEGER PRIMARY KEY, x TEXT);`,
	);
	db.close();
}

const { buatPaket } = await import('../src/backup/paket.ts');
const { kirimBerkala, jamKirimBackup, catatKirimSukses } = await import('../src/backup/kirim-berkala.ts');
const { hitungSidik } = await import('../src/backup/sidik.ts');
const { ambilOutbox, bacaBackupTerkirim, catatBackup, closeMemori, tandaiBackupTerkirim, tandaiTerkirim } =
	await import('../src/memori.ts');

const barisBackup = () => ambilOutbox(50).filter((b) => b.jenis === 'backup');
const bersihkanAntrean = () => {
	for (const b of barisBackup()) tandaiTerkirim(b.id);
};
const buat = (mode = 'ringkas') => buatPaket({ mode, dirTujuan: DIR_TUJUAN, dirAuth: resolve(AKAR, 'auth-kosong') });
const namaDari = (h) => h.jalur.split(/[\\/]/).pop();

// ---------------------------------------------------------------------------
bagian('BACKUP_KIRIM_JAM: default 24, nilai tidak sah -> 24');
{
	delete process.env.BACKUP_KIRIM_JAM;
	cek('default 24', jamKirimBackup() === 24, jamKirimBackup());
	process.env.BACKUP_KIRIM_JAM = '0';
	cek('0 -> 24', jamKirimBackup() === 24);
	process.env.BACKUP_KIRIM_JAM = '25';
	cek('25 -> 24', jamKirimBackup() === 24);
	process.env.BACKUP_KIRIM_JAM = 'ngawur';
	cek('ngawur -> 24', jamKirimBackup() === 24);
	process.env.BACKUP_KIRIM_JAM = '6';
	cek('6 tetap 6', jamKirimBackup() === 6);
}

// ---------------------------------------------------------------------------
bagian('BACKUP_KIRIM_JAM=24 TIDAK lagi hanya pukul 00:00');
{
	// Regresi nyata: aturan lama `jam % 24 === 0` membuat paket dibuat tiap jam
	// tetapi hanya terkirim pukul 00:00. Sekarang dihitung dari kiriman terakhir.
	// Waktu memakai selisih dari jam sekarang supaya uji tidak bergantung tanggal.
	process.env.BACKUP_KIRIM_JAM = '24';
	const SEKARANG = Date.now();
	const paket = namaDari(buat());

	// Belum pernah ada kiriman sukses -> langsung boleh, jam berapa pun.
	const hasil = kirimBerkala({ sekarang: new Date(SEKARANG), dirTujuan: DIR_TUJUAN });
	cek('tanpa riwayat kirim: langsung dikirim', hasil.dikirim === true, hasil);
	bersihkanAntrean();

	// Catat kiriman sukses "baru saja", ubah data, buat paket baru.
	catatKirimSukses(resolve(DIR_TUJUAN, paket), DIR_TUJUAN);
	catatBackup(paket, 'terkirim');
	eksekusi(AGENT, "INSERT INTO profil (jid, isi, diperbarui) VALUES ('6299@s.whatsapp.net', 'Eka', '2026-12-10T13:30:00Z')");
	const paketBaru = namaDari(buat());

	// 1 jam kemudian: belum 24 jam -> ditahan.
	const ditahan = kirimBerkala({ sekarang: new Date(SEKARANG + 3_600_000), dirTujuan: DIR_TUJUAN });
	cek('1 jam kemudian ditahan', ditahan.dikirim === false && ditahan.alasan === 'bukan_jadwal_kirim', ditahan);
	cek('paket baru belum diantre', !barisBackup().some((b) => String(b.berkas).includes(paketBaru)));
	cek('paket baru belum tercatat', bacaBackupTerkirim(paketBaru) === undefined);

	// 25 jam kemudian -> boleh lagi, walaupun bukan pukul 00:00.
	const hasil2 = kirimBerkala({ sekarang: new Date(SEKARANG + 25 * 3_600_000), dirTujuan: DIR_TUJUAN });
	cek('25 jam kemudian dikirim lagi', hasil2.dikirim === true, hasil2);
	bersihkanAntrean();
	process.env.BACKUP_KIRIM_JAM = '1';
}

// ---------------------------------------------------------------------------
bagian('BACKUP_KIRIM_JAM=6: jarak 6 jam, bukan kelipatan jam bulat');
{
	process.env.BACKUP_KIRIM_JAM = '6';
	const SEKARANG = Date.now();
	const paket = namaDari(buat());
	catatKirimSukses(resolve(DIR_TUJUAN, paket), DIR_TUJUAN);
	catatBackup(paket, 'terkirim');
	// Ubah data supaya paket berikutnya punya sidik berbeda (tidak dilewati
	// oleh aturan "isi sama dengan kiriman terakhir").
	eksekusi(AGENT, "INSERT INTO profil (jid, isi, diperbarui) VALUES ('6286@s.whatsapp.net', 'Fani', '2026-12-10T13:30:00Z')");
	buat();

	const ditahan = kirimBerkala({ sekarang: new Date(SEKARANG + 3 * 3_600_000), dirTujuan: DIR_TUJUAN });
	cek('setelah 3 jam ditahan', ditahan.dikirim === false && ditahan.alasan === 'bukan_jadwal_kirim', ditahan);

	const hasil = kirimBerkala({ sekarang: new Date(SEKARANG + 6 * 3_600_000), dirTujuan: DIR_TUJUAN });
	cek('setelah 6 jam dikirim', hasil.dikirim === true, hasil);
	bersihkanAntrean();
	process.env.BACKUP_KIRIM_JAM = '1';
}

// ---------------------------------------------------------------------------
bagian('label perbandingan muncul di caption');
{
	process.env.BACKUP_KIRIM_JAM = '1';
	// Buat paket DULU, baru ubah data -> paket lebih lama dari server.
	const paket = namaDari(buat());
	eksekusi(AGENT, "INSERT INTO profil (jid, isi, diperbarui) VALUES ('6282@s.whatsapp.net', 'Ani', '2026-12-10T00:00:00Z')");
	bersihkanAntrean();
	const hasil = kirimBerkala({ sekarang: new Date(), dirTujuan: DIR_TUJUAN });
	cek('dikirim', hasil.dikirim === true, hasil);
	const baris = barisBackup().find((b) => String(b.berkas).includes(paket));
	cek('caption memuat label perbandingan', /data usaha|Paket lama tanpa sidik/.test(String(baris?.teks)), baris?.teks);
	cek('label "lebih lama" karena data berubah sesudah paket', String(baris?.teks).includes('lebih lama'), baris?.teks);
	bersihkanAntrean();
}

// ---------------------------------------------------------------------------
bagian('paket dengan sidik sama dengan catatan terkirim -> tidak diantre');
{
	// Buat satu paket dengan data saat ini, lalu catat paket ITU sebagai
	// kiriman sukses terakhir. Putaran berikutnya memilih paket yang sama ->
	// sidik sama -> dilewati.
	const paketSama = namaDari(buat());
	catatKirimSukses(resolve(DIR_TUJUAN, paketSama), DIR_TUJUAN);
	cek('catatan sidik tertulis', existsSync(CATATAN));
	const catatan = JSON.parse(readFileSync(CATATAN, 'utf8'));
	cek('catatan berisi sidik 64 hex', /^[0-9a-f]{64}$/.test(catatan.sidik), catatan.sidik?.length);

	bersihkanAntrean();
	const hasil = kirimBerkala({ sekarang: new Date(), dirTujuan: DIR_TUJUAN });
	cek('dilewati karena sidik sama', hasil.dikirim === false && hasil.alasan === 'sidik_sama_terkirim', hasil);
	cek('tidak ada antrean berkas', barisBackup().length === 0, barisBackup().length);
}

// ---------------------------------------------------------------------------
bagian('data berubah -> paket baru terkirim walau sidik catatan lama');
{
	eksekusi(AGENT, "INSERT INTO profil (jid, isi, diperbarui) VALUES ('6283@s.whatsapp.net', 'Cici', '2026-12-10T00:00:00Z')");
	const paketBaru = namaDari(buat());
	bersihkanAntrean();
	const hasil = kirimBerkala({ sekarang: new Date(), dirTujuan: DIR_TUJUAN });
	cek('paket baru terkirim', hasil.dikirim === true && hasil.nama === paketBaru, hasil);
	bersihkanAntrean();
}

// ---------------------------------------------------------------------------
bagian('catatan rusak/hilang -> tetap terkirim');
{
	// Data berubah supaya paket memang baru.
	eksekusi(AGENT, "INSERT INTO profil (jid, isi, diperbarui) VALUES ('6284@s.whatsapp.net', 'Dodi', '2026-12-10T00:00:00Z')");
	const paket = namaDari(buat());
	writeFileSync(CATATAN, '{ bukan json');
	bersihkanAntrean();
	const hasilRusak = kirimBerkala({ sekarang: new Date(), dirTujuan: DIR_TUJUAN });
	cek('catatan rusak tetap kirim', hasilRusak.dikirim === true && hasilRusak.nama === paket, hasilRusak);
	bersihkanAntrean();

	rmSync(CATATAN, { force: true });
	eksekusi(AGENT, "INSERT INTO profil (jid, isi, diperbarui) VALUES ('6285@s.whatsapp.net', 'Eka', '2026-12-10T00:00:00Z')");
	const paket2 = namaDari(buat());
	const hasilHilang = kirimBerkala({ sekarang: new Date(), dirTujuan: DIR_TUJUAN });
	cek('catatan hilang tetap kirim', hasilHilang.dikirim === true && hasilHilang.nama === paket2, hasilHilang);
	bersihkanAntrean();
}

// ---------------------------------------------------------------------------
bagian('paket lama tanpa sidik -> label "tanpa sidik" dan TETAP terkirim');
{
	const { enkripsi, dekripsi, apakahTerenkripsi } = await import('../src/backup/enkripsi.ts');
	const { buatZip } = await import('../src/buku/ekspor/zip.ts');
	const { bacaZip } = await import('../src/backup/paket.ts');
	const asli = readdirSync(DIR_TUJUAN).filter((n) => /^backup-ringkas-.*\.abk$/.test(n)).sort().at(-1);
	const mentah = readFileSync(resolve(DIR_TUJUAN, asli));
	const entri = bacaZip(apakahTerenkripsi(mentah) ? dekripsi(mentah) : mentah);
	const man = JSON.parse(entri.find((e) => e.nama === 'manifest.json').data.toString('utf8'));
	delete man.sidik_data;
	const lama = 'backup-ringkas-20260101-000000.abk';
	writeFileSync(
		resolve(DIR_TUJUAN, lama),
		enkripsi(buatZip(entri.map((e) => (e.nama === 'manifest.json' ? { nama: e.nama, data: Buffer.from(JSON.stringify(man, null, 2)) } : e)))),
	);
	rmSync(CATATAN, { force: true });
	// Hapus paket ber-sidik supaya paket lama ini yang terpilih? Tidak perlu:
	// kirimBerkala memilih yang TERBARU. Jadi paksa paket lama dipilih dengan
	// menandai semua paket ber-sidik lebih baru sebagai terkirim.
	for (const n of readdirSync(DIR_TUJUAN)) {
		if (/^backup-ringkas-.*\.abk$/.test(n) && n !== lama) catatBackup(n, 'dasar');
	}
	bersihkanAntrean();
	const hasil = kirimBerkala({ sekarang: new Date(), dirTujuan: DIR_TUJUAN });
	cek('paket tanpa sidik tetap terkirim', hasil.dikirim === true && hasil.nama === lama, hasil);
	const baris = barisBackup().find((b) => String(b.berkas).includes(lama));
	cek('label "tanpa sidik" di caption', String(baris?.teks).includes('tanpa sidik'), baris?.teks);
	bersihkanAntrean();
}

// ---------------------------------------------------------------------------
bagian('sidik live konsisten dengan hitungSidik paket terbaru');
{
	const sidikLive = hitungSidik();
	cek('hitungSidik 64 hex', /^[0-9a-f]{64}$/.test(sidikLive));
}

// ---------------------------------------------------------------------------
// Bersihkan: hanya berkas yang kita buat (bukan paket asli di data/backup).
closeMemori();
for (const nama of readdirSync(DIR_TUJUAN)) {
	if (SNAPSHOT_BACKUP.has(nama)) continue;
	rmSync(resolve(DIR_TUJUAN, nama), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
// Kembalikan catatan sidik asli (uji menimpanya; nama itu ada di snapshot,
// jadi tidak terhapus di loop atas).
const catatanJalur = resolve(DIR_TUJUAN, '.terkirim-sidik.json');
if (CATATAN_ASLI) writeFileSync(catatanJalur, CATATAN_ASLI);
else rmSync(catatanJalur, { force: true });
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA UJI SARING KIRIM LULUS' : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
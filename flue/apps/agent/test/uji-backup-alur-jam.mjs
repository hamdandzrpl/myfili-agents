// Uji alur backup dua jalur (otomatis tiap jam + kirim di tick yang sama).
// Jalankan dari sandbox/: node test/uji-backup-alur-jam.mjs
//
// Tanpa jaringan, tanpa model. Semua job memakai folder sementara dan tanggal
// palsu; hanya folder data/backup/ yang dipakai bersama (dibersihkan lagi).

// Flue 3: run() mengembalikan string JSON, bukan { output }. Pembungkus ini
// menjaga asersi `.output` tetap berlaku; di Flue 2 hasilnya sudah { output }
// sehingga diteruskan apa adanya.
const baca = (r) => {
	// Pemanggil bisa menulis `await baca(tool.run(...))` (Promise masuk) atau
	// `baca(await tool.run(...))` (hasil masuk). Keduanya harus jalan.
	if (r && typeof r.then === 'function') return r.then(baca);
	if (r === undefined) return {};
	if (typeof r !== 'string') return r;
	try {
		return { output: JSON.parse(r) };
	} catch {
		return { output: r };
	}
};

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const AKAR = resolve('data/uji-backup-alur-jam');
const CWD_ASLI = process.cwd();
const DIR_DATA = resolve(AKAR, 'data');
const DIR_TUJUAN = resolve(AKAR, 'tujuan');
const DIR_MEMORI = resolve(AKAR, 'memori');

process.env.BACKUP_ENABLED = 'true';
process.env.BACKUP_TUJUAN = 'lokal';
process.env.MEMORI_DB = resolve(DIR_MEMORI, 'agent.db');
process.env.BUKU_DB = resolve(DIR_DATA, 'pembukuan.db');
delete process.env.BACKUP_JAM_PAKET;
delete process.env.BACKUP_SIMPAN_RINGKAS;
delete process.env.BACKUP_PAKSA_JAM;
delete process.env.BACKUP_HANYA_JIKA_BERUBAH;
// Uji ini menguji kirim di tick yang sama, jadi jadwal kirim dipaksa tiap jam.
process.env.BACKUP_KIRIM_JAM = '1';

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
mkdirSync(DIR_MEMORI, { recursive: true });

function buatDb(jalur, ddl) {
	for (const a of ['', '-wal', '-shm']) rmSync(jalur + a, { force: true });
	const db = new DatabaseSync(jalur);
	db.exec('PRAGMA journal_mode = WAL;');
	db.exec(ddl);
	db.close();
}

// Skema minimal yang dibaca sidik (isi baris tiap tabel TABEL_SIDIK).
buatDb(
	resolve(DIR_DATA, 'pembukuan.db'),
	`CREATE TABLE usaha (id INTEGER PRIMARY KEY, x TEXT);
	 CREATE TABLE buku_aktif (jid TEXT PRIMARY KEY);
	 CREATE TABLE pengguna (usaha_id INT, jid TEXT, PRIMARY KEY (usaha_id, jid));
	 CREATE TABLE akun (id INTEGER PRIMARY KEY, x TEXT);
	 CREATE TABLE kategori (id INTEGER PRIMARY KEY);
	 CREATE TABLE jurnal (id INTEGER PRIMARY KEY, x TEXT);
	 CREATE TABLE jurnal_baris (id INTEGER PRIMARY KEY);
	 CREATE TABLE audit (id INTEGER PRIMARY KEY, x TEXT);
	 CREATE TABLE periode (id INTEGER PRIMARY KEY);
	 CREATE TABLE pengaturan (usaha_id INT, kunci TEXT, nilai TEXT, PRIMARY KEY (usaha_id, kunci));
	 CREATE TABLE jadwal_buku (id INTEGER PRIMARY KEY);
	 CREATE TABLE karyawan (id INTEGER PRIMARY KEY, nama TEXT);
	 CREATE TABLE komponen_gaji (id INTEGER PRIMARY KEY);
	 CREATE TABLE absensi (id INTEGER PRIMARY KEY, jam_masuk TEXT);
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
	 CREATE TABLE job (nama TEXT PRIMARY KEY);`,
);
buatDb(resolve(DIR_DATA, 'flue.db'), 'CREATE TABLE percakapan (id INTEGER PRIMARY KEY, isi TEXT);');

const BUKU = resolve(DIR_DATA, 'pembukuan.db');
function eksekusi(sql, ...args) {
	const k = new DatabaseSync(BUKU);
	try {
		k.prepare(sql).run(...args);
	} finally {
		k.close();
	}
}

eksekusi("INSERT INTO usaha (id, x) VALUES (1, 'Toko')");
eksekusi("INSERT INTO akun (id, x) VALUES (1, 'kas')");
eksekusi('INSERT INTO jurnal (id, x) VALUES (1, ?)', 'awal');

const { periksaJadwalBackup, jalankanJobBackup } = await import('../src/backup/jadwal.ts');
const { rawatPaket, daftarPaket } = await import('../src/backup/paket.ts');
const { bacaSidik } = await import('../src/backup/sidik.ts');
const { ambilOutbox, bacaBackupTerkirim, catatBackup, closeMemori } = await import('../src/memori.ts');

// Tangkap log [backup] supaya hasil tiap tick terbaca tanpa bergantung pada
// nama berkas (stempel beresolusi detik bisa menimpa paket di detik yang sama).
const barisLog = [];
const logAsli = console.log;
console.log = (...a) => {
	const teks = a.map(String).join(' ');
	if (teks.startsWith('[backup]')) barisLog.push(teks);
	logAsli(...a);
};
function ambilLog() {
	const hasil = barisLog.slice();
	barisLog.length = 0;
	return hasil;
}

const sudah = new Set();
const opsiJadwal = () => ({
	dirTujuan: DIR_TUJUAN,
	dirData: DIR_DATA,
	dirAuth: resolve(AKAR, 'auth-kosong'),
	sudahJalan: (k) => sudah.has(k),
	tandai: (k) => sudah.add(k),
});

// ---------------------------------------------------------------------------
bagian('tick per jam: paket memori hanya saat jatuh tempo (2 hari)');
{
	// 08:01 WIB (01:01 UTC): belum ada paket -> langsung dibuat.
	ambilLog();
	await periksaJadwalBackup(new Date('2026-12-10T01:01:00Z'), opsiJadwal());
	const jam1 = ambilLog();
	cek(
		'jam 1: paket dibuat',
		jam1.some((l) => l.includes('backup-memori ok:')),
		jam1,
	);
	const sidik1 = bacaSidik(DIR_TUJUAN)?.sidik;
	cek('jam 1: sidik tertulis', typeof sidik1 === 'string' && sidik1.length === 64, sidik1?.length);

	// 09:01 WIB (02:01 UTC): paket baru saja dibuat -> ditahan jarak hari.
	await periksaJadwalBackup(new Date('2026-12-10T02:01:00Z'), opsiJadwal());
	const jam2 = ambilLog();
	cek(
		'jam 2 tanpa perubahan: dilewati',
		jam2.some((l) => /backup-memori dilewati: (tidak_ada_perubahan|belum_jatuh_tempo)/.test(l)),
		jam2,
	);
	cek('jam 2: sidik tidak berubah', bacaSidik(DIR_TUJUAN)?.sidik === sidik1);

	// Paket lama diubah namanya jadi 10 hari lalu -> jatuh tempo, data berubah.
	const lama = daftarPaket(DIR_TUJUAN).find((p) => p.mode === 'memori' && !p.rusak);
	renameSync(lama.jalur, resolve(DIR_TUJUAN, 'backup-memori-20261201-000000.abk'));
	eksekusi('INSERT INTO jurnal (id, x) VALUES (2, ?)', 'baru');
	await periksaJadwalBackup(new Date('2026-12-10T03:01:00Z'), opsiJadwal());
	const jam3 = ambilLog();
	cek(
		'jam 3 setelah jatuh tempo + perubahan: paket dibuat',
		jam3.some((l) => l.includes('backup-memori ok:')),
		jam3,
	);
	cek('jam 3: sidik berubah', bacaSidik(DIR_TUJUAN)?.sidik !== sidik1);
}

// ---------------------------------------------------------------------------
bagian('kirim di tick yang sama: satu baris antrean berkas');
{
	// antrePaketBackupWa hanya menerima paket di <cwd>/data/backup, jadi bagian
	// ini pindah cwd ke folder uji. cwd dikembalikan di akhir berkas sebelum
	// folder uji dihapus.
	const DIR_NYATA = resolve(AKAR, 'data', 'backup');
	mkdirSync(DIR_NYATA, { recursive: true });
	process.chdir(AKAR);

	process.env.WA_DEV_NUMBER = '628123000777';
	process.env.BACKUP_PASSPHRASE = 'SI_SECRET_PASSWORD_ALURJAM';
	const barisBerkas = () => ambilOutbox(50).filter((b) => b.jenis === 'backup');

	const sudahKirim = new Set();
	const opsiKirim = () => ({
		dirTujuan: DIR_NYATA,
		dirData: DIR_DATA,
		dirAuth: resolve(AKAR, 'auth-kosong'),
		sudahJalan: (k) => sudahKirim.has(k),
		tandai: (k) => sudahKirim.add(k),
	});

	// Perubahan data + tick berikutnya: memori membuat paket (stempel lama
	// dimundurkan supaya jatuh tempo), lalu backup-kirim (job terakhir) langsung
	// memilihnya pada tick yang sama.
	const terbaruSebelum = daftarPaket(DIR_NYATA).filter((p) => p.mode === 'memori' && !p.rusak)[0];
	if (terbaruSebelum) renameSync(terbaruSebelum.jalur, resolve(DIR_NYATA, 'backup-memori-20261201-010000.abk'));
	eksekusi('INSERT INTO jurnal (id, x) VALUES (3, ?)', 'lagi');
	const sebelumKirim = barisBerkas().length;
	await periksaJadwalBackup(new Date('2026-12-10T04:01:00Z'), opsiKirim());
	const logKirim = ambilLog();
	cek('tick ini membuat paket', logKirim.some((l) => l.includes('backup-memori ok:')), logKirim);
	cek('tepat satu berkas backup di antrean', barisBerkas().length === sebelumKirim + 1, barisBerkas().length);

	const paketTerbaru = daftarPaket(DIR_NYATA).filter((p) => p.mode === 'memori')[0];
	cek(
		'status paket terbaru = antre',
		bacaBackupTerkirim(paketTerbaru.nama)?.status === 'antre',
		bacaBackupTerkirim(paketTerbaru.nama),
	);

	// Tick berikutnya: belum jatuh tempo -> tidak ada berkas baru.
	const sebelum2 = barisBerkas().length;
	await periksaJadwalBackup(new Date('2026-12-10T05:01:00Z'), opsiKirim());
	const log2 = ambilLog();
	cek('tick berikutnya: memori ditahan', log2.some((l) => l.includes('backup-memori dilewati')), log2);
	cek('tick berikutnya: nol berkas baru', barisBerkas().length === sebelum2, barisBerkas().length);
}

// ---------------------------------------------------------------------------
bagian('retensi tidak menghapus paket yang belum terkirim');
{
	const dir = resolve(AKAR, 'retensi');
	mkdirSync(dir, { recursive: true });
	for (let i = 1; i <= 5; i += 1) {
		writeFileSync(resolve(dir, `backup-ringkas-2026010${i}-000000.abk`), 'x');
	}
	const tertua = 'backup-ringkas-20260101-000000.abk';
	const hasil = rawatPaket({ dir, retensi: { ringkas: 3, lengkap: 0, folder: 0 }, janganHapus: [tertua] });

	cek('yang dilindungi tidak dihapus', existsSync(resolve(dir, tertua)), hasil.dihapus);
	cek('paket tertua tetap di daftar', daftarPaket(dir).some((p) => p.nama === tertua), daftarPaket(dir).map((p) => p.nama));
	cek('sisanya mengikuti retensi', daftarPaket(dir).length === 4, daftarPaket(dir).map((p) => p.nama));
	cek('satu paket terhapus (sisanya ditahan)', hasil.dihapus.length === 1, hasil.dihapus);
	cek('berkas yang dihapus bukan yang dilindungi', !hasil.dihapus.includes(tertua), hasil.dihapus);
}

// ---------------------------------------------------------------------------
bagian('daftar_backup: ringkasan terakhir kapan + belum terkirim');
{
	// cwd masih AKAR dari bagian sebelumnya, jadi daftarPaket() membaca folder uji.
	const { daftarBackupTool } = await import('../src/tools/backup.ts');
	const DEV = '628123000777@s.whatsapp.net';

	const DIR_BACKUP = resolve(AKAR, 'data', 'backup');
	mkdirSync(DIR_BACKUP, { recursive: true });
	const namaUji = 'backup-ringkas-20261210-010100.abk';
	writeFileSync(resolve(DIR_BACKUP, namaUji), Buffer.alloc(64, 2));
	catatBackup(namaUji, 'antre');

	const hasil = await baca(daftarBackupTool(DEV).run({ data: {} }));
	const ringkas = hasil.output.ringkas;
	cek('daftar_backup ok', hasil.output.ok === true, hasil.output.ok);
	cek('ringkas ada', Boolean(ringkas), ringkas);
	cek(
		'terakhir_dibuat berupa nama paket',
		typeof ringkas?.terakhir_dibuat === 'string' && ringkas.terakhir_dibuat.endsWith('.abk'),
		ringkas?.terakhir_dibuat,
	);
	cek('umur_jam angka', typeof ringkas?.umur_jam === 'number' && Number.isFinite(ringkas.umur_jam), ringkas?.umur_jam);
	cek('jumlah_ringkas angka > 0', typeof ringkas?.jumlah_ringkas === 'number' && ringkas.jumlah_ringkas > 0, ringkas?.jumlah_ringkas);
	cek('belum_terkirim memuat paket antre', (ringkas?.belum_terkirim ?? []).includes(namaUji), ringkas?.belum_terkirim);
	cek('retensi_ringkas = retensi memori (8)', ringkas?.retensi_ringkas === 8, ringkas?.retensi_ringkas);
	cek('jadwal menyebut tiap 1 jam', String(ringkas?.jadwal).includes('tiap jam'), ringkas?.jadwal);
	cek('jadwal menyebut 2 hari', String(ringkas?.jadwal).includes('2 hari'), ringkas?.jadwal);
	cek('bentuk paket lama tetap ada', Array.isArray(hasil.output.paket) && hasil.output.paket.length > 0, hasil.output.paket?.length);
}

// ---------------------------------------------------------------------------
closeMemori();
console.log = logAsli;
// cwd harus keluar dari AKAR sebelum dihapus; Windows menolak menghapus folder
// yang sedang dipakai sebagai direktori kerja.
process.chdir(CWD_ASLI);
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA UJI ALUR JAM LULUS' : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

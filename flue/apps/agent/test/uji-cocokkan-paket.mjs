// Uji tool cocokkan_paket (src/backup/cocokkan.ts).
// Jalankan dari sandbox/: node test/uji-cocokkan-paket.mjs
//
// Membuktikan: paket baru punya sidik_data dan cocok dengan server saat data
// tidak berubah; setelah satu baris ditambah, sidik_sama false dan selisih
// benar; paket lama tanpa sidik_data memberi sidik_sama null (tanpa error);
// tidak meninggalkan berkas baru di data/.

import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const AKAR = resolve('data/uji-cocokkan-paket');
const DIR_DATA = resolve(AKAR, 'data');
const DIR_TUJUAN = resolve(AKAR, 'tujuan');

process.env.BACKUP_ENABLED = 'true';
process.env.BACKUP_TUJUAN = 'lokal';
process.env.MEMORI_DB = resolve(DIR_DATA, 'agent.db');
process.env.BUKU_DB = resolve(DIR_DATA, 'pembukuan.db');
delete process.env.BACKUP_PASSPHRASE;
delete process.env.WA_DEV_NUMBER;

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

buatDb(
	resolve(DIR_DATA, 'pembukuan.db'),
	`CREATE TABLE usaha (id INTEGER PRIMARY KEY, x TEXT);
	 CREATE TABLE buku_aktif (jid TEXT PRIMARY KEY);
	 CREATE TABLE pengguna (usaha_id INT, jid TEXT, PRIMARY KEY (usaha_id, jid));
	 CREATE TABLE akun (id INTEGER PRIMARY KEY, x TEXT);
	 CREATE TABLE kategori (id INTEGER PRIMARY KEY);
	 CREATE TABLE jurnal (id INTEGER PRIMARY KEY, tanggal TEXT, x TEXT);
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
	 CREATE TABLE faktur (id INTEGER PRIMARY KEY);`,
);
buatDb(
	resolve(DIR_DATA, 'agent.db'),
	`CREATE TABLE profil (jid TEXT PRIMARY KEY, x TEXT);
	 CREATE TABLE tugas (id TEXT PRIMARY KEY);
	 CREATE TABLE permintaan (id TEXT PRIMARY KEY);`,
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
eksekusi(BUKU, "INSERT INTO usaha (id, x) VALUES (1, 'Toko')");
eksekusi(BUKU, "INSERT INTO jurnal (id, tanggal, x) VALUES (1, '2026-12-01', 'a')");
eksekusi(BUKU, "INSERT INTO jurnal (id, tanggal, x) VALUES (2, '2026-12-02', 'b')");

const { buatPaket } = await import('../src/backup/paket.ts');
const { cocokkanPaket } = await import('../src/backup/cocokkan.ts');

const opsi = { dirData: DIR_DATA, dirAuth: resolve(AKAR, 'auth-kosong'), dirTujuan: DIR_TUJUAN };

// ---------------------------------------------------------------------------
bagian('paket baru memuat sidik_data di manifest');
const hasilPaket = buatPaket({ mode: 'ringkas', ...opsi });
const nama = hasilPaket.jalur.split(/[\\/]/).pop();
cek('paket ok', hasilPaket.ok === true && hasilPaket.terverifikasi === true);
cek('manifest punya sidik_data 64 hex', /^[0-9a-f]{64}$/.test(String(hasilPaket.manifest.sidik_data)), hasilPaket.manifest.sidik_data?.length);

// ---------------------------------------------------------------------------
bagian('data tidak berubah -> sidik_sama true, selisih 0');
{
	const hasil = cocokkanPaket(nama, { dirTujuan: DIR_TUJUAN });
	cek('ok', hasil.ok === true, hasil.alasan);
	cek('sidik_sama true', hasil.sidik_sama === true, hasil.sidik_sama);
	cek('sidik_paket == sidik_server', hasil.sidik_paket === hasil.sidik_server);
	const jurnal = hasil.per_tabel.find((t) => t.db === 'pembukuan' && t.tabel === 'jurnal');
	cek('jurnal paket 2 sekarang 2 selisih 0', jurnal.paket === 2 && jurnal.sekarang === 2 && jurnal.selisih === 0, jurnal);
	cek('terakhir jurnal max id 2', hasil.terakhir.find((t) => t.tabel === 'jurnal').paket_max === 2, hasil.terakhir.find((t) => t.tabel === 'jurnal'));
	cek('catatan menyebut data usaha', String(hasil.catatan).includes('data usaha'), hasil.catatan);
}

// ---------------------------------------------------------------------------
bagian('tambah satu jurnal -> sidik_sama false, selisih +1');
eksekusi(BUKU, "INSERT INTO jurnal (id, tanggal, x) VALUES (3, '2026-12-03', 'c')");
{
	const hasil = cocokkanPaket(nama, { dirTujuan: DIR_TUJUAN });
	cek('sidik_sama false', hasil.sidik_sama === false, hasil.sidik_sama);
	const jurnal = hasil.per_tabel.find((t) => t.db === 'pembukuan' && t.tabel === 'jurnal');
	cek('jurnal selisih +1', jurnal.paket === 2 && jurnal.sekarang === 3 && jurnal.selisih === 1, jurnal);
	cek('max id sekarang 3, paket 2', hasil.terakhir.find((t) => t.tabel === 'jurnal').sekarang_max === 3, hasil.terakhir.find((t) => t.tabel === 'jurnal'));
}

// ---------------------------------------------------------------------------
bagian('paket tanpa sidik (field dihapus) -> sidik_sama null');
{
	// Bangun paket "lama" dari paket yang sudah ada: hapus sidik_data dari
	// manifest lalu tulis ulang. manifest tidak ikut di-hash, jadi paket tetap
	// sah diverifikasi.
	const { enkripsi, dekripsi, apakahTerenkripsi } = await import('../src/backup/enkripsi.ts');
	const { buatZip } = await import('../src/buku/ekspor/zip.ts');
	const { verifikasiPaket, bacaZip } = await import('../src/backup/paket.ts');
	const { writeFileSync, readFileSync } = await import('node:fs');
	const paketLama = 'backup-ringkas-20260101-000000.abk';
	const mentah = readFileSync(hasilPaket.jalur);
	const entriLama = bacaZip(apakahTerenkripsi(mentah) ? dekripsi(mentah) : mentah);
	const manifestLama = JSON.parse(entriLama.find((e) => e.nama === 'manifest.json').data.toString('utf8'));
	delete manifestLama.sidik_data;
	const entriBaru = entriLama.map((e) =>
		e.nama === 'manifest.json' ? { nama: e.nama, data: Buffer.from(JSON.stringify(manifestLama, null, 2), 'utf8') } : e,
	);
	writeFileSync(resolve(DIR_TUJUAN, paketLama), enkripsi(buatZip(entriBaru)));
	const v = verifikasiPaket(resolve(DIR_TUJUAN, paketLama));
	cek('paket lama tanpa sidik tetap sah', v.ok === true, v.alasan);
	const hasil = cocokkanPaket(paketLama, { dirTujuan: DIR_TUJUAN });
	cek('ok tanpa melempar', hasil.ok === true, hasil.alasan);
	cek('sidik_sama null', hasil.sidik_sama === null, hasil.sidik_sama);
	cek('sidik_paket null', hasil.sidik_paket === null, hasil.sidik_paket);
	cek('catatan sebut paket lama tanpa sidik', String(hasil.catatan).includes('tanpa sidik'), hasil.catatan);
	cek('tabel tetap ditampilkan', Array.isArray(hasil.per_tabel) && hasil.per_tabel.length > 0, hasil.per_tabel?.length);
}

// ---------------------------------------------------------------------------
bagian('tidak menulis ke data/ (folder temp dibersihkan)');
{
	const sebelumBackup = new Set(readdirSync(DIR_TUJUAN));
	// Folder temp OS tidak bisa diperiksa mudah; pastikan tak ada folder kerja
	// .tmp- atau sisa di data/backup.
	const { tmpdir } = await import('node:os');
	const sebelum = new Set(readdirSync(tmpdir()).filter((n) => n.startsWith('abk-cocok-')));
	cocokkanPaket(nama, { dirTujuan: DIR_TUJUAN });
	const sesudah = readdirSync(tmpdir()).filter((n) => n.startsWith('abk-cocok-'));
	cek('tidak ada sisa folder temp cocokkan', sesudah.filter((n) => !sebelum.has(n)).length === 0, sesudah);
	cek('tidak ada paket baru di tujuan', readdirSync(DIR_TUJUAN).filter((n) => !sebelumBackup.has(n)).length === 0, readdirSync(DIR_TUJUAN));
	cek('tidak ada .tmp- di tujuan', readdirSync(DIR_TUJUAN).every((n) => !n.startsWith('.tmp-')), readdirSync(DIR_TUJUAN));
}

// ---------------------------------------------------------------------------
const { closeMemori } = await import('../src/memori.ts');
closeMemori();
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA UJI COCOKKAN PAKET LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;
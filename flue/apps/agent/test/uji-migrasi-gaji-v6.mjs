// Verifikasi MIGRASI NYATA: buat database versi 5 (tanpa kena_bpjs /
// tunjangan_harian), isi baris, lalu buka lewat koneksiBuku() dan pastikan
// kolom bertambah, versi jadi 6, dan TIDAK ADA baris hilang.
import { mkdirSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const JALUR = 'data/uji-migrasi-v6.db';
mkdirSync('data', { recursive: true });
for (const a of ['', '-wal', '-shm']) rmSync(`${JALUR}${a}`, { force: true });

// DDL minimal versi 5: HANYA tabel yang disentuh migrasi + usaha sebagai induk.
// Sengaja ditulis tangan supaya uji ini tidak ikut berubah kalau DDL app berubah.
const lama = new DatabaseSync(JALUR);
lama.exec(`
	CREATE TABLE usaha (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		nama TEXT NOT NULL,
		pemilik_jid TEXT NOT NULL,
		jenis_usaha TEXT NOT NULL DEFAULT 'campuran',
		tipe_buku TEXT NOT NULL DEFAULT 'usaha',
		dibuat TEXT NOT NULL
	);
	CREATE TABLE karyawan (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		nama TEXT NOT NULL,
		jid TEXT,
		nip TEXT,
		jabatan TEXT,
		tanggal_masuk TEXT,
		tipe TEXT NOT NULL DEFAULT 'bulanan',
		gaji_pokok INTEGER NOT NULL DEFAULT 0,
		tunjangan_tetap INTEGER NOT NULL DEFAULT 0,
		tarif_lembur INTEGER NOT NULL DEFAULT 0,
		status_ptkp TEXT,
		rekening TEXT,
		aktif INTEGER NOT NULL DEFAULT 1,
		dibuat TEXT NOT NULL,
		UNIQUE (usaha_id, nama)
	);
	CREATE TABLE payroll (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		periode TEXT NOT NULL,
		nomor TEXT NOT NULL,
		total_bruto INTEGER NOT NULL DEFAULT 0,
		total_potongan INTEGER NOT NULL DEFAULT 0,
		total_neto INTEGER NOT NULL DEFAULT 0,
		dibuat TEXT NOT NULL
	);
	CREATE TABLE payroll_baris (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		payroll_id INTEGER NOT NULL REFERENCES payroll(id),
		karyawan_id INTEGER NOT NULL REFERENCES karyawan(id),
		nama TEXT NOT NULL,
		hari_hadir INTEGER NOT NULL DEFAULT 0,
		hari_alfa INTEGER NOT NULL DEFAULT 0,
		jam_lembur INTEGER NOT NULL DEFAULT 0,
		gaji_pokok INTEGER NOT NULL DEFAULT 0,
		tunjangan INTEGER NOT NULL DEFAULT 0,
		lembur INTEGER NOT NULL DEFAULT 0,
		bruto INTEGER NOT NULL DEFAULT 0,
		potongan_absensi INTEGER NOT NULL DEFAULT 0,
		pinjaman INTEGER NOT NULL DEFAULT 0,
		bpjs_karyawan INTEGER NOT NULL DEFAULT 0,
		bpjs_pemberi INTEGER NOT NULL DEFAULT 0,
		pph21 INTEGER NOT NULL DEFAULT 0,
		potongan_lain INTEGER NOT NULL DEFAULT 0,
		neto INTEGER NOT NULL DEFAULT 0,
		catatan TEXT
	);
	PRAGMA user_version = 5;
`);
lama
	.prepare(
		`INSERT INTO usaha (nama, pemilik_jid, jenis_usaha, tipe_buku, dibuat)
		 VALUES ('Toko Lama', '6281@s.whatsapp.net', 'dagang', 'usaha', '2026-01-01T00:00:00Z')`,
	)
	.run();
lama
	.prepare(
		`INSERT INTO karyawan (usaha_id, nama, tipe, gaji_pokok, tunjangan_tetap, aktif, dibuat)
		 VALUES (1, 'Karyawan Lama', 'bulanan', 5000000, 500000, 1, '2026-01-01T00:00:00Z')`,
	)
	.run();
lama
	.prepare(
		`INSERT INTO payroll (usaha_id, periode, nomor, total_bruto, total_potongan, total_neto, dibuat)
		 VALUES (1, '2026-10', 'G-2026-10', 5500000, 620000, 4880000, '2026-10-31T00:00:00Z')`,
	)
	.run();
lama
	.prepare(
		`INSERT INTO payroll_baris (payroll_id, karyawan_id, nama, gaji_pokok, tunjangan, bruto, neto)
		 VALUES (1, 1, 'Karyawan Lama', 5000000, 500000, 5500000, 4880000)`,
	)
	.run();
const sebelum = {
	k: Number(lama.prepare('SELECT COUNT(*) AS n FROM karyawan').get().n),
	p: Number(lama.prepare('SELECT COUNT(*) AS n FROM payroll_baris').get().n),
};
lama.close();

process.env.BUKU_DB = JALUR;
process.env.BUKU_ENABLED = 'true';
const db = await import('../src/buku/db.ts');
const k = db.koneksiBuku();

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
};

const versi = Number(k.prepare('PRAGMA user_version').get()?.user_version);
cek('versi naik 5 -> 6', versi === 6, versi);
const kolomK = k.prepare('PRAGMA table_info(karyawan)').all().map((c) => c.name);
cek('kolom kena_bpjs ditambahkan', kolomK.includes('kena_bpjs'), kolomK);
const kolomP = k.prepare('PRAGMA table_info(payroll_baris)').all().map((c) => c.name);
cek('kolom tunjangan_harian ditambahkan', kolomP.includes('tunjangan_harian'), kolomP);

cek(
	'baris karyawan tidak hilang',
	Number(k.prepare('SELECT COUNT(*) AS n FROM karyawan').get().n) === sebelum.k,
	sebelum,
);
cek(
	'baris payroll tidak hilang',
	Number(k.prepare('SELECT COUNT(*) AS n FROM payroll_baris').get().n) === sebelum.p,
	sebelum,
);
const lamaK = k.prepare("SELECT * FROM karyawan WHERE nama = 'Karyawan Lama'").get();
cek('kena_bpjs default 1 untuk baris lama', Number(lamaK?.kena_bpjs) === 1, lamaK?.kena_bpjs);
cek('gaji_pokok baris lama utuh', Number(lamaK?.gaji_pokok) === 5_000_000, lamaK?.gaji_pokok);
const lamaP = k.prepare("SELECT * FROM payroll_baris WHERE nama = 'Karyawan Lama'").get();
cek(
	'tunjangan_harian default 0 untuk baris lama',
	Number(lamaP?.tunjangan_harian) === 0,
	lamaP?.tunjangan_harian,
);
cek('neto payroll lama utuh', Number(lamaP?.neto) === 4_880_000, lamaP?.neto);

db.tutupBukuDb();
// Idempoten: buka ulang, tidak boleh mengubah skema.
{
	const k1 = db.koneksiBuku();
	const sql1 = k1.prepare("SELECT sql FROM sqlite_master WHERE name = 'karyawan'").get()?.sql;
	db.tutupBukuDb();
	const k2 = db.koneksiBuku();
	const sql2 = k2.prepare("SELECT sql FROM sqlite_master WHERE name = 'karyawan'").get()?.sql;
	cek('migrasi kedua idempoten', sql1 === sql2);
	cek('versi tetap 6', Number(k2.prepare('PRAGMA user_version').get()?.user_version) === 6);
	db.tutupBukuDb();
}

for (const a of ['', '-wal', '-shm']) {
	try {
		rmSync(`${JALUR}${a}`, { force: true });
	} catch {
		// Terkunci Windows; tidak menggagalkan uji.
	}
}
console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

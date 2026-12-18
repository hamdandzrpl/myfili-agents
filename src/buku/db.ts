import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Database pembukuan: satu file SQLite di data/pembukuan.db (bisa dioverride
// BUKU_DB). Modul ini hanya menyediakan koneksi, skema, migrasi, transaksi,
// audit, penomoran, dan pengaturan. Aturan akuntansi ada di modul lain.
//
// Semua nominal uang disimpan sebagai INTEGER rupiah. Tidak ada float.
//
// File dibuat otomatis saat modul pertama dipakai; tidak ada setup di panel.

const BERKAS = process.env.BUKU_DB?.trim() || 'data/pembukuan.db';
const VERSI_SKEMA = 6;

let db: DatabaseSync | undefined;
let kedalamanTransaksi = 0;

// Fitur pembukuan mati secara default. Hanya agent.ts yang memakai fungsi ini;
// modul database tetap bisa dipakai uji tanpa menyalakan flag.
export function bukuAktif(): boolean {
	return /^(1|true|ya)$/i.test(process.env.BUKU_ENABLED?.trim() ?? '');
}

// Gaji punya flag sendiri (default mati) karena datanya paling sensitif: gaji,
// nomor rekening, dan pinjaman. Pembukuan boleh menyala tanpa gaji, dan gaji
// tidak pernah menyala kalau pembukuan mati.
export function gajiAktif(): boolean {
	if (!bukuAktif()) return false;
	return /^(1|true|ya)$/i.test(process.env.BUKU_GAJI?.trim() ?? '');
}

// Galat bisnis: dikembalikan tool sebagai { ok: false }, bukan dilempar ke
// model. Lempar tetap dipakai untuk bug dan pelanggaran integritas.
export class BukuError extends Error {
	kode: string;
	rincian: Record<string, unknown> | undefined;

	constructor(kode: string, pesan: string, rincian?: Record<string, unknown>) {
		super(pesan);
		this.name = 'BukuError';
		this.kode = kode;
		this.rincian = rincian;
	}
}

const DDL = `
	PRAGMA journal_mode = WAL;
	PRAGMA synchronous = NORMAL;
	PRAGMA foreign_keys = ON;
	PRAGMA busy_timeout = 5000;

	CREATE TABLE IF NOT EXISTS usaha (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		nama TEXT NOT NULL,
		pemilik_jid TEXT NOT NULL,
		jenis_usaha TEXT NOT NULL DEFAULT 'campuran',
		npwp TEXT,
		pkp INTEGER NOT NULL DEFAULT 0,
		tarif_ppn_bp INTEGER NOT NULL DEFAULT 1100,
		zona TEXT NOT NULL DEFAULT 'Asia/Jakarta',
		tahun_buku_mulai TEXT NOT NULL,
		dibuat TEXT NOT NULL,
		tipe_buku TEXT NOT NULL DEFAULT 'usaha'
	);
	CREATE INDEX IF NOT EXISTS usaha_pemilik ON usaha (pemilik_jid);

	-- Buku yang sedang dipilih tiap nomor. Satu nomor boleh memiliki beberapa
	-- buku; tabel ini menyimpan pilihan aktifnya. Kalau nomor belum punya baris
	-- di sini, peranBuku() jatuh ke buku pertama miliknya (perilaku lama).
	CREATE TABLE IF NOT EXISTS buku_aktif (
		jid TEXT PRIMARY KEY,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id)
	);

	CREATE TABLE IF NOT EXISTS pengguna (
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		jid TEXT NOT NULL,
		nama TEXT,
		peran TEXT NOT NULL,
		aktif INTEGER NOT NULL DEFAULT 1,
		terverifikasi INTEGER NOT NULL DEFAULT 1,
		dibuat TEXT NOT NULL,
		PRIMARY KEY (usaha_id, jid)
	);
	CREATE INDEX IF NOT EXISTS pengguna_jid ON pengguna (jid, aktif);

	CREATE TABLE IF NOT EXISTS akun (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		kode TEXT NOT NULL,
		nama TEXT NOT NULL,
		tipe TEXT NOT NULL,
		saldo_normal TEXT NOT NULL,
		is_kas INTEGER NOT NULL DEFAULT 0,
		induk_id INTEGER REFERENCES akun(id),
		aktif INTEGER NOT NULL DEFAULT 1,
		UNIQUE (usaha_id, kode),
		UNIQUE (usaha_id, nama)
	);
	CREATE INDEX IF NOT EXISTS akun_usaha ON akun (usaha_id, tipe);
	CREATE INDEX IF NOT EXISTS akun_kas ON akun (usaha_id, is_kas);

	CREATE TABLE IF NOT EXISTS kategori (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		nama TEXT NOT NULL,
		jenis TEXT NOT NULL,
		akun_id INTEGER NOT NULL REFERENCES akun(id),
		aliases TEXT NOT NULL DEFAULT '[]',
		aktif INTEGER NOT NULL DEFAULT 1,
		UNIQUE (usaha_id, nama)
	);
	CREATE INDEX IF NOT EXISTS kategori_usaha ON kategori (usaha_id, jenis);

	CREATE TABLE IF NOT EXISTS jurnal (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		nomor TEXT NOT NULL,
		tanggal TEXT NOT NULL,
		jenis TEXT NOT NULL,
		keterangan TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'final',
		kunci_unik TEXT,
		reversal_dari INTEGER REFERENCES jurnal(id),
		koreksi_dari INTEGER REFERENCES jurnal(id),
		dibuat TEXT NOT NULL,
		dibuat_oleh TEXT NOT NULL,
		UNIQUE (usaha_id, nomor),
		UNIQUE (usaha_id, kunci_unik)
	);
	CREATE INDEX IF NOT EXISTS jurnal_usaha_tanggal ON jurnal (usaha_id, tanggal, id);
	CREATE INDEX IF NOT EXISTS jurnal_usaha_status ON jurnal (usaha_id, status);

	CREATE TABLE IF NOT EXISTS jurnal_baris (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		jurnal_id INTEGER NOT NULL REFERENCES jurnal(id) ON DELETE RESTRICT,
		akun_id INTEGER NOT NULL REFERENCES akun(id) ON DELETE RESTRICT,
		debit INTEGER NOT NULL DEFAULT 0 CHECK (debit >= 0),
		kredit INTEGER NOT NULL DEFAULT 0 CHECK (kredit >= 0),
		CHECK ((debit > 0 AND kredit = 0) OR (kredit > 0 AND debit = 0))
	);
	CREATE INDEX IF NOT EXISTS jurnal_baris_jurnal ON jurnal_baris (jurnal_id);
	CREATE INDEX IF NOT EXISTS jurnal_baris_akun ON jurnal_baris (akun_id);

	-- Jejak audit dan baris jurnal tidak boleh diubah/dihapus. Koreksi selalu
	-- memakai jurnal pembalik + entri baru.
	CREATE TRIGGER IF NOT EXISTS jurnal_baris_tolak_ubah BEFORE UPDATE ON jurnal_baris
	BEGIN SELECT RAISE(ABORT, 'jurnal_baris append-only: pakai jurnal pembalik'); END;
	CREATE TRIGGER IF NOT EXISTS jurnal_baris_tolak_hapus BEFORE DELETE ON jurnal_baris
	BEGIN SELECT RAISE(ABORT, 'jurnal_baris append-only: pakai jurnal pembalik'); END;
	CREATE TRIGGER IF NOT EXISTS jurnal_tolak_hapus BEFORE DELETE ON jurnal
	BEGIN SELECT RAISE(ABORT, 'jurnal tidak boleh dihapus: pakai jurnal pembalik'); END;

	CREATE TABLE IF NOT EXISTS audit (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER,
		jid TEXT,
		aksi TEXT NOT NULL,
		entitas TEXT NOT NULL,
		entitas_id TEXT,
		data TEXT,
		waktu TEXT NOT NULL
	);
	CREATE INDEX IF NOT EXISTS audit_usaha ON audit (usaha_id, id);
	CREATE TRIGGER IF NOT EXISTS audit_tolak_ubah BEFORE UPDATE ON audit
	BEGIN SELECT RAISE(ABORT, 'audit append-only'); END;
	CREATE TRIGGER IF NOT EXISTS audit_tolak_hapus BEFORE DELETE ON audit
	BEGIN SELECT RAISE(ABORT, 'audit append-only'); END;

	CREATE TABLE IF NOT EXISTS periode (
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		bulan TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'terbuka',
		ditutup_oleh TEXT,
		ditutup_pada TEXT,
		alasan TEXT,
		PRIMARY KEY (usaha_id, bulan)
	);

	CREATE TABLE IF NOT EXISTS nomor_urut (
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		jenis TEXT NOT NULL,
		tahun TEXT NOT NULL,
		nilai INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (usaha_id, jenis, tahun)
	);

	CREATE TABLE IF NOT EXISTS pengaturan (
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		kunci TEXT NOT NULL,
		nilai TEXT NOT NULL,
		PRIMARY KEY (usaha_id, kunci)
	);

	-- Jadwal laporan yang dibuat lewat chat. Jenis divalidasi registry
	-- (src/buku/jadwal.ts), bukan kolom bebas: model tidak bisa mengarang jenis.
	CREATE TABLE IF NOT EXISTS jadwal_buku (
		id TEXT PRIMARY KEY,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		jenis TEXT NOT NULL,
		jam INTEGER NOT NULL,
		menit INTEGER NOT NULL DEFAULT 0,
		penerima_jid TEXT NOT NULL,
		opsi TEXT NOT NULL DEFAULT '{}',
		aktif INTEGER NOT NULL DEFAULT 1,
		gagal INTEGER NOT NULL DEFAULT 0,
		terakhir_jalan TEXT,
		dibuat TEXT NOT NULL
	);
	CREATE INDEX IF NOT EXISTS jadwal_buku_aktif ON jadwal_buku (aktif, jenis);

	-- Kunci idempotensi job terjadwal: satu kunci = satu kali jalan.
	CREATE TABLE IF NOT EXISTS kunci_job (
		kunci TEXT PRIMARY KEY,
		waktu TEXT NOT NULL
	);

	-- ---------------------------------------------------------------------
	-- Gaji (Sesi 3). Semua nominal integer rupiah, sama seperti jurnal.
	-- Tabel di sini tidak menyimpan riwayat transaksi: payroll final disimpan
	-- di tabel payroll + payroll_baris dan jurnalnya tidak boleh diubah.
	-- ---------------------------------------------------------------------

	CREATE TABLE IF NOT EXISTS karyawan (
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
		-- 0 = karyawan ini tidak ikut BPJS (mis. harian lepas). Lihat P13.
		kena_bpjs INTEGER NOT NULL DEFAULT 1,
		aktif INTEGER NOT NULL DEFAULT 1,
		dibuat TEXT NOT NULL,
		UNIQUE (usaha_id, nama)
	);
	CREATE INDEX IF NOT EXISTS karyawan_usaha ON karyawan (usaha_id, aktif);
	CREATE INDEX IF NOT EXISTS karyawan_jid ON karyawan (jid);

	CREATE TABLE IF NOT EXISTS komponen_gaji (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		nama TEXT NOT NULL,
		jenis TEXT NOT NULL,
		nilai INTEGER NOT NULL,
		cara TEXT NOT NULL DEFAULT 'tetap',
		kena_pajak INTEGER NOT NULL DEFAULT 0,
		kena_bpjs INTEGER NOT NULL DEFAULT 0,
		urutan INTEGER NOT NULL DEFAULT 0,
		aktif INTEGER NOT NULL DEFAULT 1,
		UNIQUE (usaha_id, nama)
	);

	CREATE TABLE IF NOT EXISTS absensi (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		karyawan_id INTEGER NOT NULL REFERENCES karyawan(id),
		tanggal TEXT NOT NULL,
		status TEXT NOT NULL,
		jam_masuk TEXT,
		jam_keluar TEXT,
		lembur_menit INTEGER NOT NULL DEFAULT 0,
		catatan TEXT,
		dibuat TEXT NOT NULL,
		UNIQUE (karyawan_id, tanggal)
	);
	CREATE INDEX IF NOT EXISTS absensi_tanggal ON absensi (tanggal);

	CREATE TABLE IF NOT EXISTS pinjaman (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		karyawan_id INTEGER NOT NULL REFERENCES karyawan(id),
		tanggal TEXT NOT NULL,
		pokok INTEGER NOT NULL,
		sisa INTEGER NOT NULL,
		cicilan_per_bulan INTEGER NOT NULL DEFAULT 0,
		keterangan TEXT,
		status TEXT NOT NULL DEFAULT 'aktif',
		dibuat TEXT NOT NULL
	);
	CREATE INDEX IF NOT EXISTS pinjaman_karyawan ON pinjaman (karyawan_id, status);

	CREATE TABLE IF NOT EXISTS payroll (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		periode TEXT NOT NULL,
		nomor TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'final',
		total_bruto INTEGER NOT NULL,
		total_potongan INTEGER NOT NULL,
		total_neto INTEGER NOT NULL,
		total_bpjs_pemberi INTEGER NOT NULL DEFAULT 0,
		jurnal_id INTEGER REFERENCES jurnal(id),
		kunci TEXT,
		dibuat TEXT NOT NULL,
		dibuat_oleh TEXT NOT NULL,
		UNIQUE (usaha_id, periode),
		UNIQUE (usaha_id, nomor)
	);

	CREATE TABLE IF NOT EXISTS payroll_baris (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		payroll_id INTEGER NOT NULL REFERENCES payroll(id),
		karyawan_id INTEGER NOT NULL REFERENCES karyawan(id),
		nama TEXT NOT NULL,
		hari_hadir INTEGER NOT NULL DEFAULT 0,
		hari_alfa INTEGER NOT NULL DEFAULT 0,
		jam_lembur INTEGER NOT NULL DEFAULT 0,
		gaji_pokok INTEGER NOT NULL DEFAULT 0,
		tunjangan INTEGER NOT NULL DEFAULT 0,
		-- Tunjangan per hari hadir (pengaturan tunjangan_harian). Dipisah dari
		-- tunjangan supaya slip bisa menampilkannya sebagai baris sendiri.
		tunjangan_harian INTEGER NOT NULL DEFAULT 0,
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
	CREATE INDEX IF NOT EXISTS payroll_baris_payroll ON payroll_baris (payroll_id);

	-- Kode verifikasi 6 digit untuk slip gaji. Yang disimpan hanya hash;
	-- kode asli tidak pernah ditulis ke database maupun log.
	CREATE TABLE IF NOT EXISTS verifikasi_kode (
		jid TEXT PRIMARY KEY,
		karyawan_id INTEGER NOT NULL REFERENCES karyawan(id),
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		kode_hash TEXT NOT NULL,
		kedaluwarsa TEXT NOT NULL,
		percobaan INTEGER NOT NULL DEFAULT 0,
		dibuat TEXT NOT NULL
	);

	-- ---------------------------------------------------------------------
	-- Faktur utang/piutang (Sesi C). Faktur dibuat saat barang atau jasa
	-- berpindah TANPA uang tunai: utang (kita beli kredit) atau piutang
	-- (kita jual kredit). Kas tidak disentuh di sini; kas baru bergerak saat
	-- pelunasan dicatat dan status faktur berubah menjadi 'lunas'. Status ini
	-- yang mencegah satu faktur dibayar dua kali.
	-- ---------------------------------------------------------------------

	CREATE TABLE IF NOT EXISTS faktur (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		nomor TEXT NOT NULL,
		arah TEXT NOT NULL,
		pihak TEXT NOT NULL,
		jumlah INTEGER NOT NULL,
		tanggal TEXT NOT NULL,
		tempo TEXT,
		keterangan TEXT,
		status TEXT NOT NULL DEFAULT 'terbuka',
		jurnal_id INTEGER REFERENCES jurnal(id),
		jurnal_lunas_id INTEGER REFERENCES jurnal(id),
		tanggal_lunas TEXT,
		dibuat TEXT NOT NULL,
		dibuat_oleh TEXT NOT NULL,
		UNIQUE (usaha_id, nomor)
	);
	CREATE INDEX IF NOT EXISTS faktur_usaha ON faktur (usaha_id, status, arah);
	CREATE INDEX IF NOT EXISTS faktur_jurnal ON faktur (jurnal_id);
`;

function versiSkema(k: DatabaseSync): number {
	const baris = k.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined;
	return Number(baris?.user_version ?? 0);
}

function adaKolom(k: DatabaseSync, tabel: string, kolom: string): boolean {
	const baris = k.prepare(`PRAGMA table_info(${tabel})`).all() as Array<{ name?: string }>;
	return baris.some((b) => b.name === kolom);
}

// Versi 4 -> 5 (Sesi E): satu nomor boleh punya beberapa buku.
//
// `usaha.pemilik_jid` dulu UNIQUE sehingga satu nomor hanya bisa punya satu
// buku. UNIQUE itu tidak bisa dihapus tanpa membangun ulang tabel, jadi:
//   1. matikan foreign_keys (SQLite tidak mengizinkannya di dalam transaksi),
//   2. buat `usaha_baru` tanpa UNIQUE + kolom `tipe_buku`,
//   3. salin semua baris DENGAN id apa adanya supaya setiap usaha_id di
//      jurnal/akun/karyawan/faktur tetap menunjuk buku yang sama,
//   4. drop tabel lama, rename tabel baru menjadi `usaha`,
//   5. jalankan foreign_key_check; kalau ada pelanggaran, batalkan semua.
//
// Idempoten: kalau kolom `tipe_buku` sudah ada, tidak ada yang dikerjakan.
function migrasiUsahaMultiBuku(k: DatabaseSync): void {
	if (adaKolom(k, 'usaha', 'tipe_buku')) return;

	k.exec('PRAGMA foreign_keys = OFF');
	try {
		k.exec('BEGIN IMMEDIATE');
		try {
			k.exec(`
				CREATE TABLE usaha_baru (
					id INTEGER PRIMARY KEY AUTOINCREMENT,
					nama TEXT NOT NULL,
					pemilik_jid TEXT NOT NULL,
					jenis_usaha TEXT NOT NULL DEFAULT 'campuran',
					npwp TEXT,
					pkp INTEGER NOT NULL DEFAULT 0,
					tarif_ppn_bp INTEGER NOT NULL DEFAULT 1100,
					zona TEXT NOT NULL DEFAULT 'Asia/Jakarta',
					tahun_buku_mulai TEXT NOT NULL,
					dibuat TEXT NOT NULL,
					tipe_buku TEXT NOT NULL DEFAULT 'usaha'
				);
				INSERT INTO usaha_baru (
					id, nama, pemilik_jid, jenis_usaha, npwp, pkp, tarif_ppn_bp,
					zona, tahun_buku_mulai, dibuat, tipe_buku
				)
				SELECT
					id, nama, pemilik_jid, jenis_usaha, npwp, pkp, tarif_ppn_bp,
					zona, tahun_buku_mulai, dibuat, 'usaha'
				FROM usaha;
			`);
			k.exec('DROP TABLE usaha');
			k.exec('ALTER TABLE usaha_baru RENAME TO usaha');
			// Index ikut terhapus bersama tabel lama; buat ulang di sini supaya
			// pencarian per pemilik tetap cepat setelah rename.
			k.exec('CREATE INDEX IF NOT EXISTS usaha_pemilik ON usaha (pemilik_jid)');

			const pelanggaran = k.prepare('PRAGMA foreign_key_check').all();
			if (pelanggaran.length > 0) {
				throw new BukuError(
					'migrasi_gagal',
					'Migrasi multi-buku menemukan referensi usaha_id yang tidak valid; perubahan dibatalkan.',
					{ pelanggaran: pelanggaran.slice(0, 5) },
				);
			}
			k.exec('COMMIT');
		} catch (error) {
			try {
				k.exec('ROLLBACK');
			} catch {
				// Transaksi mungkin sudah batal; galat asli lebih penting.
			}
			throw error;
		}
	} finally {
		k.exec('PRAGMA foreign_keys = ON');
	}
}

// Versi 5 -> 6 (Paket B pekerja): dua kolom, tanpa membangun ulang tabel.
//   - `karyawan.kena_bpjs` (default 1): 0 berarti karyawan tidak dipotong BPJS.
//   - `payroll_baris.tunjangan_harian`: dipisah dari `tunjangan` agar slip bisa
//     menampilkan tunjangan per hari hadir sebagai baris sendiri.
// Idempoten: kalau kolomnya sudah ada, tidak ada yang dikerjakan.
function migrasiGajiV6(k: DatabaseSync): void {
	if (!adaKolom(k, 'karyawan', 'kena_bpjs')) {
		k.exec('ALTER TABLE karyawan ADD COLUMN kena_bpjs INTEGER NOT NULL DEFAULT 1');
	}
	if (!adaKolom(k, 'payroll_baris', 'tunjangan_harian')) {
		k.exec('ALTER TABLE payroll_baris ADD COLUMN tunjangan_harian INTEGER NOT NULL DEFAULT 0');
	}
}

export function koneksiBuku(): DatabaseSync {
	if (db) return db;
	const jalur = resolve(process.cwd(), BERKAS);
	mkdirSync(dirname(jalur), { recursive: true });
	db = new DatabaseSync(jalur);
	db.exec(DDL);

	// Versi 0 -> 1: skema awal. Versi 1 -> 2: tabel jadwal_buku + kunci_job.
	// Versi 2 -> 3: tabel gaji (karyawan, komponen_gaji, absensi, pinjaman,
	// payroll, payroll_baris, verifikasi_kode). Versi 3 -> 4: tabel faktur
	// (utang/piutang). Versi 4 -> 5: `usaha` boleh dimiliki nomor yang sama
	// lebih dari satu kali (rebuild tabel, lihat migrasiUsahaMultiBuku).
	// Versi 5 -> 6: `karyawan.kena_bpjs` + `payroll_baris.tunjangan_harian`
	// (lihat migrasiGajiV6).
	// Langkah 1-4 memakai `IF NOT EXISTS` sehingga aman diulang; langkah 5 dan 6
	// idempoten lewat pemeriksaan kolom.
	if (versiSkema(db) < VERSI_SKEMA) {
		migrasiUsahaMultiBuku(db);
		migrasiGajiV6(db);
		db.exec(`PRAGMA user_version = ${VERSI_SKEMA}`);
	}
	return db;
}

// Tutup koneksi. Dipakai saat proses berhenti dan oleh uji yang memakai
// database sementara (di Windows file terkunci selama koneksi terbuka).
export function tutupBukuDb(): void {
	if (!db) return;
	try {
		db.close();
	} catch {
		// Sudah tertutup atau rusak; tidak ada yang perlu dilakukan.
	}
	db = undefined;
	kedalamanTransaksi = 0;
}

// Satu transaksi SQLite untuk sekumpulan perubahan. Panggilan bersarang ikut
// transaksi luar supaya posting jurnal + audit tidak pernah setengah jadi.
export function denganTransaksi<T>(kerja: () => T): T {
	const k = koneksiBuku();
	if (kedalamanTransaksi > 0) return kerja();

	k.exec('BEGIN IMMEDIATE');
	kedalamanTransaksi += 1;
	try {
		const hasil = kerja();
		k.exec('COMMIT');
		return hasil;
	} catch (error) {
		try {
			k.exec('ROLLBACK');
		} catch {
			// Transaksi mungkin sudah batal karena SQLite; galat asli lebih penting.
		}
		throw error;
	} finally {
		kedalamanTransaksi -= 1;
	}
}

export function waktuIso(): string {
	return new Date().toISOString();
}

// ---------------------------------------------------------------------------
// Audit append-only
// ---------------------------------------------------------------------------

export function catatAudit(masukan: {
	usaha_id?: number | null;
	jid?: string | null;
	aksi: string;
	entitas: string;
	entitas_id?: string | number | null;
	data?: unknown;
}): void {
	koneksiBuku()
		.prepare(
			`INSERT INTO audit (usaha_id, jid, aksi, entitas, entitas_id, data, waktu)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		)
		.run(
			masukan.usaha_id ?? null,
			masukan.jid ?? null,
			masukan.aksi,
			masukan.entitas,
			masukan.entitas_id === undefined || masukan.entitas_id === null
				? null
				: String(masukan.entitas_id),
			masukan.data === undefined ? null : JSON.stringify(masukan.data),
			waktuIso(),
		);
}

export type BarisAudit = {
	id: number;
	usaha_id: number | null;
	jid: string | null;
	aksi: string;
	entitas: string;
	entitas_id: string | null;
	data: string | null;
	waktu: string;
};

export function daftarAudit(usahaId: number, batas = 50): BarisAudit[] {
	return koneksiBuku()
		.prepare('SELECT * FROM audit WHERE usaha_id = ? ORDER BY id DESC LIMIT ?')
		.all(usahaId, Math.max(1, Math.min(200, batas))) as BarisAudit[];
}

// ---------------------------------------------------------------------------
// Penomoran manusiawi: T-2026-000001, B-... pembalik, K-... koreksi
// ---------------------------------------------------------------------------

export function nomorBerikut(usahaId: number, jenis: string, tahun: string, awalan: string): string {
	const baris = koneksiBuku()
		.prepare(
			`INSERT INTO nomor_urut (usaha_id, jenis, tahun, nilai) VALUES (?, ?, ?, 1)
			 ON CONFLICT(usaha_id, jenis, tahun) DO UPDATE SET nilai = nilai + 1
			 RETURNING nilai`,
		)
		.get(usahaId, jenis, tahun) as { nilai?: number } | undefined;
	const nilai = Number(baris?.nilai ?? 1);
	return `${awalan}-${tahun}-${String(nilai).padStart(6, '0')}`;
}

// ---------------------------------------------------------------------------
// Pengaturan per usaha
// ---------------------------------------------------------------------------

export function bacaPengaturan(usahaId: number, kunci: string): string | undefined {
	const baris = koneksiBuku()
		.prepare('SELECT nilai FROM pengaturan WHERE usaha_id = ? AND kunci = ?')
		.get(usahaId, kunci) as { nilai?: string } | undefined;
	return baris?.nilai;
}

export function simpanPengaturan(usahaId: number, kunci: string, nilai: string): void {
	koneksiBuku()
		.prepare(
			`INSERT INTO pengaturan (usaha_id, kunci, nilai) VALUES (?, ?, ?)
			 ON CONFLICT(usaha_id, kunci) DO UPDATE SET nilai = excluded.nilai`,
		)
		.run(usahaId, kunci, nilai);
}

export function idBaru(hasil: { lastInsertRowid?: number | bigint }): number {
	return Number(hasil.lastInsertRowid ?? 0);
}

// ---------------------------------------------------------------------------
// Kunci idempotensi job terjadwal
// ---------------------------------------------------------------------------
//
// Kunci disimpan di database pembukuan (bukan di agent.db) supaya ikut backup
// dan tidak bisa hilang saat data memori dibersihkan. Satu kunci hanya boleh
// tercatat sekali: job yang sama pada periode yang sama tidak dikirim dua kali.

export function sudahJalan(kunci: string): boolean {
	const baris = koneksiBuku()
		.prepare('SELECT 1 AS ada FROM kunci_job WHERE kunci = ?')
		.get(kunci) as { ada?: number } | undefined;
	return Boolean(baris?.ada);
}

export function tandaiJalan(kunci: string): void {
	koneksiBuku()
		.prepare('INSERT INTO kunci_job (kunci, waktu) VALUES (?, ?) ON CONFLICT(kunci) DO NOTHING')
		.run(kunci, waktuIso());
}

// Job pembersih: kunci lama tetap disimpan karena murah (satu baris per hari)
// dan berguna sebagai bukti job pernah jalan. Tidak ada penghapusan. `sejarahJalan` dibatasi supaya keluaran tool tetap kecil.
export function sejarahJalan(batas = 10): Array<{ kunci: string; waktu: string }> {
	return koneksiBuku()
		.prepare('SELECT kunci, waktu FROM kunci_job ORDER BY waktu DESC LIMIT ?')
		.all(Math.max(1, Math.min(50, batas))) as Array<{ kunci: string; waktu: string }>;
}

// ---------------------------------------------------------------------------
// Pemulihan dari Google Sheets
// ---------------------------------------------------------------------------
//
// Sheet hanya menyimpan data, bukan skema. Saat memulihkan, kita butuh database
// kosong yang bentuknya SAMA dengan versi aplikasi sekarang, lalu isinya diisi
// baris dari sheet. Fungsi ini membuat file baru + skema lengkap (termasuk
// migrasi) tanpa menyentuh database yang sedang dipakai.
//
// File tujuan tidak boleh sama dengan BUKU_DB: pemanggil (sheets/pulihkan.ts)
// menulisnya ke folder staging, lalu boot menukarnya seperti pemulihan .abk.

export function buatDbKosong(jalur: string): void {
	mkdirSync(dirname(jalur), { recursive: true });
	const k = new DatabaseSync(jalur);
	try {
		k.exec(DDL);
		if (versiSkema(k) < VERSI_SKEMA) {
			migrasiUsahaMultiBuku(k);
			migrasiGajiV6(k);
			k.exec(`PRAGMA user_version = ${VERSI_SKEMA}`);
		}
	} finally {
		k.close();
	}
}

// Daftar kolom satu tabel pada database terbuka. Dipakai pemulih sheet: kolom
// yang tidak ada di sheet dibiarkan memakai nilai bawaan, kolom sheet yang tidak
// dikenal skema dilewati. Dengan begitu pemulihan tidak gagal hanya karena ada
// kolom baru yang ditambahkan aplikasi versi lebih baru.
export function kolomTabel(k: DatabaseSync, tabel: string): string[] {
	const baris = k.prepare(`PRAGMA table_info(${tabel})`).all() as Array<{ name?: string }>;
	return baris.map((b) => String(b.name ?? '')).filter(Boolean);
}
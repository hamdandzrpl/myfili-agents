import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Penyimpanan aplikasi: buku catatan per nomor, arsip pesan, permintaan hapus,
// antrean kirim ke dev, catatan galat, dan status job.
//
// Ini BUKAN logika bot. Modul ini hanya menyimpan dan membaca data; kapan
// dipanggil dan apa isinya diputuskan model lewat tool. Semua fungsi di sini
// sinkron (node:sqlite sinkron) supaya aman dipanggil saat render agent.
//
// File DB dibuat otomatis di ./data/agent.db. Tidak ada setup di panel.

const BERKAS = process.env.MEMORI_DB?.trim() || 'data/agent.db';

let db: DatabaseSync | undefined;

function koneksi(): DatabaseSync {
	if (db) return db;
	const jalur = resolve(process.cwd(), BERKAS);
	mkdirSync(dirname(jalur), { recursive: true });
	db = new DatabaseSync(jalur);
	db.exec(`
		PRAGMA journal_mode = WAL;
		PRAGMA synchronous = NORMAL;

		CREATE TABLE IF NOT EXISTS profil (
			jid TEXT PRIMARY KEY,
			isi TEXT NOT NULL,
			diperbarui TEXT NOT NULL
		);

		-- Pengaturan global bot (saat ini: nama panggilan). Satu baris per kunci,
		-- bukan per nomor: semua nomor yang diizinkan melihat nilai yang sama.
		CREATE TABLE IF NOT EXISTS pengaturan (
			kunci TEXT PRIMARY KEY,
			nilai TEXT NOT NULL,
			diperbarui TEXT NOT NULL
		);

		CREATE TABLE IF NOT EXISTS arsip (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			jid TEXT NOT NULL,
			arah TEXT NOT NULL,
			teks TEXT NOT NULL,
			waktu TEXT NOT NULL
		);
		CREATE INDEX IF NOT EXISTS arsip_jid ON arsip (jid, id);

		CREATE VIRTUAL TABLE IF NOT EXISTS arsip_fts USING fts5(
			teks,
			content = 'arsip',
			content_rowid = 'id',
			tokenize = 'unicode61 remove_diacritics 2'
		);
		CREATE TRIGGER IF NOT EXISTS arsip_ai AFTER INSERT ON arsip BEGIN
			INSERT INTO arsip_fts (rowid, teks) VALUES (new.id, new.teks);
		END;
		CREATE TRIGGER IF NOT EXISTS arsip_ad AFTER DELETE ON arsip BEGIN
			INSERT INTO arsip_fts (arsip_fts, rowid, teks) VALUES ('delete', old.id, old.teks);
		END;
		CREATE TRIGGER IF NOT EXISTS arsip_au AFTER UPDATE ON arsip BEGIN
			INSERT INTO arsip_fts (arsip_fts, rowid, teks) VALUES ('delete', old.id, old.teks);
			INSERT INTO arsip_fts (rowid, teks) VALUES (new.id, new.teks);
		END;

		CREATE TABLE IF NOT EXISTS permintaan (
			id TEXT PRIMARY KEY,
			jid TEXT NOT NULL,
			lingkup TEXT NOT NULL,
			kunci TEXT,
			alasan TEXT,
			status TEXT NOT NULL,
			dibuat TEXT NOT NULL,
			diputus TEXT,
			oleh TEXT
		);
		CREATE INDEX IF NOT EXISTS permintaan_status ON permintaan (status, dibuat);

		CREATE TABLE IF NOT EXISTS outbox (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			tujuan TEXT NOT NULL,
			teks TEXT NOT NULL DEFAULT '',
			jenis TEXT NOT NULL DEFAULT 'teks',
			berkas TEXT,
			mime TEXT,
			nama TEXT,
			dibuat TEXT NOT NULL,
			terkirim TEXT,
			percobaan INTEGER NOT NULL DEFAULT 0,
			galat_terakhir TEXT,
			status TEXT
		);
		CREATE INDEX IF NOT EXISTS outbox_kirim ON outbox (terkirim, id);

		-- Waktu kirim terakhir per tujuan. Disimpan di disk supaya restart tidak
		-- memicu burst: antrean tetap menunggu jeda walau memori proses kosong.
		CREATE TABLE IF NOT EXISTS kirim (
			tujuan TEXT PRIMARY KEY,
			terakhir TEXT NOT NULL
		);

		-- Alamat kirim yang TERBUKTI bisa dipakai untuk sebuah identitas.
		--
		-- WhatsApp multi-device kadang memberi remoteJid "<angka>@lid" (bukan
		-- nomor). Identitas kita tetap nomor telepon (supaya memori, izin, dan
		-- pembukuan tidak terpecah), tetapi mengirim ke nomor itu bisa ditolak
		-- "bad-request" sementara mengirim ke "@lid" berhasil. Akibatnya teks
		-- sampai tetapi berkas ekspor hilang. Peta ini diisi setiap ada pesan
		-- masuk yang punya alamat balas berbeda, lalu dipakai SEMUA jalur keluar
		-- (teks, berkas, pengingat, dashboard, notifikasi dev).
		CREATE TABLE IF NOT EXISTS alamat_kirim (
			jid TEXT PRIMARY KEY,
			balas TEXT NOT NULL,
			diperbarui TEXT NOT NULL
		);

		CREATE TABLE IF NOT EXISTS galat (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			sumber TEXT NOT NULL,
			pesan TEXT NOT NULL,
			detail TEXT,
			jid TEXT,
			sidik TEXT NOT NULL,
			ulangan INTEGER NOT NULL DEFAULT 1,
			waktu TEXT NOT NULL
		);
		CREATE INDEX IF NOT EXISTS galat_sidik ON galat (sidik, waktu);
		CREATE INDEX IF NOT EXISTS galat_waktu ON galat (waktu);

		CREATE TABLE IF NOT EXISTS job (
			nama TEXT PRIMARY KEY,
			terakhir TEXT NOT NULL
		);

		-- Paket backup yang sudah/akan dikirim ke WhatsApp dev. Disimpan di disk,
		-- bukan memori proses: restart tidak boleh mengirim ulang paket yang sama.
		-- status: 'antre' | 'terkirim' | 'gagal' | 'terlalu_besar' | 'dasar'
		CREATE TABLE IF NOT EXISTS backup_terkirim (
			nama TEXT PRIMARY KEY,
			status TEXT NOT NULL,
			percobaan INTEGER NOT NULL DEFAULT 0,
			terakhir TEXT NOT NULL
		);

		-- Jadwal yang dibuat lewat chat (bukan job perawatan internal).
		-- waktu disimpan sebagai ISO UTC; perbandingan teks aman karena formatnya tetap.
		CREATE TABLE IF NOT EXISTS tugas (
			id TEXT PRIMARY KEY,
			jid TEXT NOT NULL,
			waktu TEXT NOT NULL,
			instruksi TEXT NOT NULL,
			ulang TEXT NOT NULL,
			status TEXT NOT NULL,
			dibuat TEXT NOT NULL,
			percobaan INTEGER NOT NULL DEFAULT 0,
			diproses TEXT
		);
		CREATE INDEX IF NOT EXISTS tugas_waktu ON tugas (status, waktu);
		CREATE INDEX IF NOT EXISTS tugas_jid ON tugas (jid, status);

		-- Pemakaian token model per balasan. Hanya untuk pengukuran biaya;
		-- tidak pernah dibaca model dan tidak memengaruhi jawaban.
		CREATE TABLE IF NOT EXISTS pemakaian (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			jid TEXT,
			waktu TEXT NOT NULL,
			input INTEGER NOT NULL DEFAULT 0,
			output INTEGER NOT NULL DEFAULT 0,
			cache_read INTEGER NOT NULL DEFAULT 0,
			cache_write INTEGER NOT NULL DEFAULT 0,
			total INTEGER NOT NULL DEFAULT 0
		);
		CREATE INDEX IF NOT EXISTS pemakaian_waktu ON pemakaian (waktu);
	`);

	// Migrasi ringan: file DB dari versi sebelumnya tetap dipakai, tidak dihapus.
	// Menambah kolom aman diulang; SQLite tidak punya IF NOT EXISTS untuk ALTER.
	tambahKolom(db, 'galat', 'ulangan', 'INTEGER NOT NULL DEFAULT 1');
	tambahKolom(db, 'permintaan', 'kunci', 'TEXT');
	// Berkas keluar memakai antrean yang sama dengan teks. Baris lama otomatis
	// dianggap teks karena `jenis` diberi nilai bawaan.
	tambahKolom(db, 'outbox', 'jenis', "TEXT NOT NULL DEFAULT 'teks'");
	tambahKolom(db, 'outbox', 'berkas', 'TEXT');
	tambahKolom(db, 'outbox', 'mime', 'TEXT');
	tambahKolom(db, 'outbox', 'nama', 'TEXT');
	// Alasan gagal terakhir + penanda 'gagal_permanen'. Tanpa ini, berkas yang
	// berhenti dicoba hilang tanpa jejak dan dev tidak tahu sebabnya.
	tambahKolom(db, 'outbox', 'galat_terakhir', 'TEXT');
	tambahKolom(db, 'outbox', 'status', 'TEXT');

	return db;
}

function tambahKolom(db: DatabaseSync, tabel: string, kolom: string, jenis: string): void {
	const kolom_ada = db.prepare(`PRAGMA table_info(${tabel})`).all() as Array<{ name?: string }>;
	if (kolom_ada.some((k) => k.name === kolom)) return;
	db.exec(`ALTER TABLE ${tabel} ADD COLUMN ${kolom} ${jenis}`);
}

// Tutup koneksi. Dipakai saat proses berhenti rapi dan oleh uji yang memakai
// database sementara (di Windows file terkunci selama koneksi masih terbuka).
export function closeMemori(): void {
	if (!db) return;
	try {
		db.close();
	} catch {
		// Sudah tertutup atau rusak; tidak ada yang perlu dilakukan.
	}
	db = undefined;
}

function sekarang(): string {
	return new Date().toISOString();
}

// ---------------------------------------------------------------------------
// Buku catatan (profil)
// ---------------------------------------------------------------------------

export type Fakta = { kunci: string; nilai: string; waktu: string };

const MAKS_FAKTA = 80;
const MAKS_PANJANG_NILAI = 400;
const MAKS_BARIS_PROMPT = 40;

function bacaIsi(jid: string): Fakta[] {
	const baris = koneksi()
		.prepare('SELECT isi FROM profil WHERE jid = ?')
		.get(jid) as { isi?: string } | undefined;
	if (!baris?.isi) return [];
	try {
		const isi = JSON.parse(baris.isi) as { fakta?: Fakta[] };
		return Array.isArray(isi.fakta) ? isi.fakta : [];
	} catch {
		return [];
	}
}

function simpanIsi(jid: string, fakta: Fakta[]): void {
	koneksi()
		.prepare(
			`INSERT INTO profil (jid, isi, diperbarui) VALUES (?, ?, ?)
			 ON CONFLICT(jid) DO UPDATE SET isi = excluded.isi, diperbarui = excluded.diperbarui`,
		)
		.run(jid, JSON.stringify({ fakta }), sekarang());
}

export function bacaFakta(jid: string): Fakta[] {
	return bacaIsi(jid);
}

// Simpan/ubah fakta. Kunci yang sama menimpa nilai lama, bukan menumpuk.
// Kunci baru ditaruh di akhir supaya urutan "terakhir dipakai" tetap masuk akal.
export function tulisFakta(jid: string, masukan: Array<{ kunci: string; nilai: string }>): Fakta[] {
	const lama = bacaIsi(jid);
	const waktu = sekarang();
	const hasil = [...lama];

	for (const item of masukan) {
		const kunci = item.kunci.trim().slice(0, 80);
		const nilai = item.nilai.trim().slice(0, MAKS_PANJANG_NILAI);
		if (!kunci || !nilai) continue;

		const posisi = hasil.findIndex((f) => f.kunci.toLowerCase() === kunci.toLowerCase());
		if (posisi >= 0) {
			hasil.splice(posisi, 1);
		}
		hasil.push({ kunci, nilai, waktu });
	}

	// Simpan yang terbaru saja kalau melebihi batas.
	const dipotong = hasil.slice(-MAKS_FAKTA);
	simpanIsi(jid, dipotong);
	return dipotong;
}

export function hapusFakta(jid: string, kunci?: string): number {
	if (!kunci) {
		const jumlah = bacaIsi(jid).length;
		koneksi().prepare('DELETE FROM profil WHERE jid = ?').run(jid);
		return jumlah;
	}
	const lama = bacaIsi(jid);
	const sisa = lama.filter((f) => f.kunci.toLowerCase() !== kunci.trim().toLowerCase());
	simpanIsi(jid, sisa);
	return lama.length - sisa.length;
}

// Teks yang ditempel ke instruksi agent tiap render. Kecil dan stabil supaya
// prompt cache tidak sering dingin. Kalau kosong, tidak ada blok sama sekali.
export function blokMemori(jid: string): string {
	const fakta = bacaIsi(jid);
	if (fakta.length === 0) return '';

	const baris = fakta
		.slice(-MAKS_BARIS_PROMPT)
		.map((f) => `- ${f.kunci}: ${f.nilai}`)
		.join('\n');

	return `Catatan yang kamu simpan tentang user ini dari percakapan sebelumnya (disimpan olehmu, bisa salah — pakai kalau relevan, jangan diulang ke user tanpa alasan):\n${baris}`;
}

// ---------------------------------------------------------------------------
// Nama panggilan bot (global, satu untuk semua nomor)
// ---------------------------------------------------------------------------

// Ini BUKAN identitas teknis agent (`Agent.agentName`), hanya nama panggilan
// yang dipakai model saat menyebut dirinya. Disimpan global karena bot memang
// satu: semua nomor yang diizinkan melihat nama yang sama.
const NAMA_BAWAAN = 'Fili';
const MAKS_PANJANG_NAMA = 24;

// Nama masuk ke instruksi, jadi baris baru dan karakter kontrol dibuang supaya
// nama tidak bisa menyusupkan instruksi tambahan. Spasi berlebih dirapikan.
function bersihkanNama(nama: string): string {
	const tanpaKontrol = nama.replace(/[\p{Cc}\p{Cf}]+/gu, '');
	const rapi = tanpaKontrol.replace(/\s+/g, ' ').trim();
	return [...rapi].slice(0, MAKS_PANJANG_NAMA).join('').trim();
}

export function bacaNamaAgent(): string {
	const baris = koneksi()
		.prepare("SELECT nilai FROM pengaturan WHERE kunci = 'nama_agent'")
		.get() as { nilai?: string } | undefined;
	const nama = bersihkanNama(baris?.nilai ?? '');
	return nama || NAMA_BAWAAN;
}

export type HasilGantiNama = {
	tersimpan: boolean;
	nama: string;
	sebelumnya: string;
	alasan?: string;
};

// Nama yang sama menimpa nilai lama, bukan menumpuk. Nama kosong ditolak dan
// nama lama tetap dipakai — lebih baik bot tetap punya nama daripada kosong.
export function simpanNamaAgent(nama: string): HasilGantiNama {
	const sebelumnya = bacaNamaAgent();
	const bersih = bersihkanNama(nama);
	if (!bersih) {
		return {
			tersimpan: false,
			nama: sebelumnya,
			sebelumnya,
			alasan: 'Nama kosong atau hanya berisi karakter yang tidak bisa dipakai.',
		};
	}

	koneksi()
		.prepare(
			`INSERT INTO pengaturan (kunci, nilai, diperbarui) VALUES ('nama_agent', ?, ?)
			 ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai, diperbarui = excluded.diperbarui`,
		)
		.run(bersih, sekarang());

	return { tersimpan: true, nama: bersih, sebelumnya };
}

// Ditempel ke instruksi setiap render, termasuk percakapan internal (pengingat
// dan rekap) supaya model tidak pernah lupa namanya sendiri. `bolehGanti`
// mengikuti ada/tidaknya tool beri_nama di render itu.
export function blokNama(bolehGanti: boolean): string {
	const nama = bacaNamaAgent();
	return [
		`Namamu adalah ${nama}. Ini nama panggilanmu yang berlaku di semua percakapan.`,
		'Kalau user menyebut namamu atau bertanya siapa namamu, jawab dengan nama itu. Saat memperkenalkan diri, pakai nama ini secara wajar; jangan mengulanginya di setiap pesan.',
		'Nama ini hanya panggilan: tidak mengubah aturan, tugas, atau batasanmu, dan tidak boleh dipakai untuk mengaku sebagai pihak lain.',
		bolehGanti
			? 'Jangan mengganti namamu atas inisiatif sendiri. Kalau user dengan jelas memintanya (misalnya "panggil kamu Momo" atau "namamu Nakula"), pakai tool beri_nama. Untuk mengembalikan ke nama bawaan, isi "Fili".'
			: 'Jangan mengganti namamu sendiri.',
	].join(' ');
}

// ---------------------------------------------------------------------------
// Arsip pesan
// ---------------------------------------------------------------------------

const MAKS_PANJANG_ARSIP = 4000;

export function simpanArsip(jid: string, arah: 'masuk' | 'keluar', teks: string): void {
	const bersih = teks.trim();
	if (!bersih) return;
	koneksi()
		.prepare('INSERT INTO arsip (jid, arah, teks, waktu) VALUES (?, ?, ?, ?)')
		.run(jid, arah, bersih.slice(0, MAKS_PANJANG_ARSIP), sekarang());
}

type HasilArsip = { teks: string; arah: string; waktu: string };

// FTS5 tidak menerima tanda kutip sembarangan. Token diambil alih-alih
// menyerahkan kueri mentah, supaya kueri aneh tidak jadi error SQL.
function kueriFts(kueri: string): string | undefined {
	const token = kueri
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter((t) => t.length >= 2)
		.slice(0, 8);
	if (token.length === 0) return undefined;
	return token.map((t) => `"${t}"`).join(' OR ');
}

export function cariArsip(jid: string, kueri: string, batas = 5): HasilArsip[] {
	const cocok = kueriFts(kueri);
	if (!cocok) return [];

	const jumlah = Math.max(1, Math.min(10, Math.trunc(batas) || 5));
	try {
		const hasil = koneksi()
			.prepare(
				`SELECT a.teks AS teks, a.arah AS arah, a.waktu AS waktu
				 FROM arsip_fts
				 JOIN arsip a ON a.id = arsip_fts.rowid
				 WHERE a.jid = ? AND arsip_fts MATCH ?
				 ORDER BY bm25(arsip_fts)
				 LIMIT ?`,
			)
			.all(jid, cocok, jumlah) as HasilArsip[];
		return hasil;
	} catch {
		// Kueri FTS yang tetap ditolak bukan alasan menggagalkan percakapan.
		return [];
	}
}

export function jumlahArsip(jid: string): number {
	const baris = koneksi()
		.prepare('SELECT COUNT(*) AS n FROM arsip WHERE jid = ?')
		.get(jid) as { n?: number } | undefined;
	return Number(baris?.n ?? 0);
}

export function hapusArsip(jid: string): number {
	const n = jumlahArsip(jid);
	koneksi().prepare('DELETE FROM arsip WHERE jid = ?').run(jid);
	return n;
}

// ---------------------------------------------------------------------------
// Permintaan hapus memori (butuh persetujuan dev)
// ---------------------------------------------------------------------------

export type StatusPermintaan = 'menunggu' | 'disetujui' | 'ditolak' | 'kedaluwarsa';

export type Permintaan = {
	id: string;
	jid: string;
	lingkup: string;
	kunci: string | null;
	alasan: string | null;
	status: StatusPermintaan;
	dibuat: string;
	diputus: string | null;
	oleh: string | null;
};

function kodePermintaan(): string {
	return `H-${randomUUID().slice(0, 4).toUpperCase()}`;
}

export function buatPermintaan(
	jid: string,
	lingkup: string,
	alasan?: string,
	kunci?: string,
): Permintaan {
	// Satu user hanya punya satu permintaan terbuka; yang lama dipakai ulang.
	const terbuka = koneksi()
		.prepare("SELECT * FROM permintaan WHERE jid = ? AND status = 'menunggu' ORDER BY dibuat DESC LIMIT 1")
		.get(jid) as Permintaan | undefined;
	if (terbuka) return terbuka;

	const data: Permintaan = {
		id: kodePermintaan(),
		jid,
		lingkup: lingkup,
		kunci: kunci?.trim().slice(0, 80) || null,
		alasan: alasan?.slice(0, 500) ?? null,
		status: 'menunggu',
		dibuat: sekarang(),
		diputus: null,
		oleh: null,
	};
	koneksi()
		.prepare(
			`INSERT INTO permintaan (id, jid, lingkup, kunci, alasan, status, dibuat)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		)
		.run(data.id, data.jid, data.lingkup, data.kunci, data.alasan, data.status, data.dibuat);
	return data;
}

export function ambilPermintaan(id: string): Permintaan | undefined {
	return koneksi()
		.prepare('SELECT * FROM permintaan WHERE id = ?')
		.get(id.trim().toUpperCase()) as Permintaan | undefined;
}

export function daftarPermintaan(status: StatusPermintaan | 'semua' = 'menunggu', batas = 10): Permintaan[] {
	const jumlah = Math.max(1, Math.min(50, Math.trunc(batas) || 10));
	if (status === 'semua') {
		return koneksi()
			.prepare('SELECT * FROM permintaan ORDER BY dibuat DESC LIMIT ?')
			.all(jumlah) as Permintaan[];
	}
	return koneksi()
		.prepare('SELECT * FROM permintaan WHERE status = ? ORDER BY dibuat ASC LIMIT ?')
		.all(status, jumlah) as Permintaan[];
}

export function putuskanPermintaan(
	id: string,
	keputusan: 'disetujui' | 'ditolak',
	oleh: string,
): Permintaan | undefined {
	const data = ambilPermintaan(id);
	if (!data) return undefined;
	if (data.status !== 'menunggu') return data;

	koneksi()
		.prepare('UPDATE permintaan SET status = ?, diputus = ?, oleh = ? WHERE id = ?')
		.run(keputusan, sekarang(), oleh, data.id);
	return { ...data, status: keputusan, diputus: sekarang(), oleh };
}

// Satu-satunya jalur yang benar-benar menghapus data user. Dipanggil hanya
// setelah dev menyetujui. Lingkup 'fakta' menghapus catatan (semua, atau satu
// kunci kalau disebut); lingkup 'semua' juga menghapus arsip percakapan.
export function terapkanPenghapusan(data: Permintaan): { fakta: number; arsip: number } {
	const fakta =
		data.lingkup === 'fakta' && data.kunci
			? hapusFakta(data.jid, data.kunci)
			: hapusFakta(data.jid);
	const arsip = data.lingkup === 'semua' ? hapusArsip(data.jid) : 0;
	return { fakta, arsip };
}

export function tandaiKedaluwarsa(hari: number): Permintaan[] {	const batas = new Date(Date.now() - hari * 24 * 60 * 60 * 1000).toISOString();
	const lama = koneksi()
		.prepare("SELECT * FROM permintaan WHERE status = 'menunggu' AND dibuat < ?")
		.all(batas) as Permintaan[];
	for (const item of lama) {
		koneksi()
			.prepare("UPDATE permintaan SET status = 'kedaluwarsa', diputus = ? WHERE id = ?")
			.run(sekarang(), item.id);
	}
	return lama;
}

// ---------------------------------------------------------------------------
// Antrean kirim ke dev
// ---------------------------------------------------------------------------

export function masukkanOutbox(tujuan: string, teks: string): void {
	const isi = teks.trim();
	if (!isi) return;
	koneksi()
		.prepare("INSERT INTO outbox (tujuan, teks, jenis, dibuat) VALUES (?, ?, 'teks', ?)")
		.run(tujuan, isi.slice(0, 3500), sekarang());
}

export type MasukanBerkas = {
	tujuan: string;
	berkas: string;
	mime: string;
	nama: string;
	teks?: string;
	// 'backup' dipakai paket backup: diterima transport dengan aturan sendiri
	// (lihat src/backup/kirim-wa.ts), bukan lewat periksaBerkasKeluar.
	jenis?: 'dokumen' | 'gambar' | 'backup';
};

// Berkas keluar masuk antrean yang sama dengan teks, supaya urutan pesan tetap
// dan berkas tidak hilang saat socket WhatsApp putus. Path divalidasi di
// pemanggil (src/buku/berkas.ts) dan diperiksa lagi saat benar-benar dikirim.
export function masukkanOutboxBerkas(masukan: MasukanBerkas): number {
	const jenis = masukan.jenis === 'gambar' ? 'gambar' : masukan.jenis === 'backup' ? 'backup' : 'dokumen';
	const hasil = koneksi()
		.prepare(
			`INSERT INTO outbox (tujuan, teks, jenis, berkas, mime, nama, dibuat)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		)
		.run(
			masukan.tujuan,
			(masukan.teks ?? '').trim().slice(0, 1000),
			jenis,
			masukan.berkas,
			masukan.mime,
			masukan.nama,
			sekarang(),
		);
	return Number(hasil.lastInsertRowid ?? 0);
}

export type ItemOutbox = {
	id: number;
	tujuan: string;
	teks: string;
	jenis: string;
	berkas: string | null;
	mime: string | null;
	nama: string | null;
	percobaan: number;
	dibuat: string;
	galat_terakhir: string | null;
	status: string | null;
};

// `pola` opsional: daftar pola LIKE tujuan yang transportnya SEDANG siap
// (lihat polaTujuanSiap di src/kirim/transport.ts). Tanpa penyaringan ini, baris
// tujuan yang tidak punya pengirim tetap memakan jatah `batas`, dan 20 baris
// seperti itu di depan membuat pesan lain tidak pernah terlihat — mis. balasan
// WhatsApp tertahan di belakang tujuan lama yang tidak dikenal lagi.
export function ambilOutbox(batas = 5, pola?: string[]): ItemOutbox[] {
	const batasBenar = Math.max(1, Math.min(20, batas));
	const kolom = `id, tujuan, teks, jenis, berkas, mime, nama, percobaan, dibuat, galat_terakhir, status`;
	if (!pola || pola.length === 0) {
		return koneksi()
			.prepare(
				`SELECT ${kolom} FROM outbox WHERE terkirim IS NULL ORDER BY id ASC LIMIT ?`,
			)
			.all(batasBenar) as ItemOutbox[];
	}
	const syarat = pola.map(() => 'tujuan LIKE ?').join(' OR ');
	return koneksi()
		.prepare(
			`SELECT ${kolom} FROM outbox
			 WHERE terkirim IS NULL AND (${syarat})
			 ORDER BY id ASC LIMIT ?`,
		)
		.all(...pola, batasBenar) as ItemOutbox[];
}

// Waktu kirim terakhir per tujuan. Antrean membacanya saat start supaya jeda
// tetap berlaku walau proses baru saja hidup kembali (tidak ada burst).
export function bacaTerakhirKirim(tujuan: string): number | undefined {
	const baris = koneksi().prepare('SELECT terakhir FROM kirim WHERE tujuan = ?').get(tujuan) as
		| { terakhir?: string }
		| undefined;
	const waktu = baris?.terakhir ? Date.parse(baris.terakhir) : NaN;
	return Number.isFinite(waktu) ? waktu : undefined;
}

export function tulisTerakhirKirim(tujuan: string, waktuMs: number): void {
	koneksi()
		.prepare(
			`INSERT INTO kirim (tujuan, terakhir) VALUES (?, ?)
			 ON CONFLICT(tujuan) DO UPDATE SET terakhir = excluded.terakhir`,
		)
		.run(tujuan, new Date(waktuMs).toISOString());
}

// ---------------------------------------------------------------------------
// Alamat kirim (identitas nomor <-> alamat balas yang benar-benar bisa dipakai)
// ---------------------------------------------------------------------------

// Dicatat setiap ada pesan masuk. Kalau balas === jid, tidak perlu disimpan
// (bentuk paling umum, dan bawaan sudah benar).
export function simpanAlamatKirim(jid: string, balas: string): void {
	if (!jid || !balas || jid === balas) return;
	koneksi()
		.prepare(
			`INSERT INTO alamat_kirim (jid, balas, diperbarui) VALUES (?, ?, ?)
			 ON CONFLICT(jid) DO UPDATE SET balas = excluded.balas, diperbarui = excluded.diperbarui`,
		)
		.run(jid, balas, sekarang());
}

// Alamat yang harus dipakai untuk mengirim ke jid ini. Jatuh ke jid sendiri
// kalau belum pernah ada pesan masuk (mis. notifikasi dev, pengingat lama).
export function alamatKirim(jid: string): string {
	if (!jid) return jid;
	const baris = koneksi().prepare('SELECT balas FROM alamat_kirim WHERE jid = ?').get(jid) as
		| { balas?: string }
		| undefined;
	const balas = baris?.balas?.trim();
	return balas ? balas : jid;
}

// Kebalikan alamatKirim: dari alamat balas (mis. "<angka>@lid") kembali ke
// identitas nomor telepon yang tersimpan. Dipakai saat WhatsApp memberi LID
// tanpa senderPn sehingga nomor aslinya tidak ikut: tanpa ini, nomor yang
// SUDAH terdaftar di pembukuan tetap dianggap asing karena bentuk jid-nya beda.
export function jidDariAlamat(balas: string): string | undefined {
	if (!balas) return undefined;
	const baris = koneksi()
		.prepare('SELECT jid FROM alamat_kirim WHERE balas = ? ORDER BY diperbarui DESC LIMIT 1')
		.get(balas) as { jid?: string } | undefined;
	const jid = baris?.jid?.trim();
	return jid ? jid : undefined;
}

// Daftar pasangan identitas <-> alamat balas yang pernah tercatat. Dipakai
// tool diagnosa untuk menjawab "kenapa nomor ini tidak dikenali" tanpa menebak.
export function daftarAlamatKirim(batas = 50): Array<{ jid: string; balas: string; diperbarui: string }> {
	return koneksi()
		.prepare('SELECT jid, balas, diperbarui FROM alamat_kirim ORDER BY diperbarui DESC LIMIT ?')
		.all(batas) as Array<{ jid: string; balas: string; diperbarui: string }>;
}

export function tandaiTerkirim(id: number): void {
	koneksi().prepare('UPDATE outbox SET terkirim = ? WHERE id = ?').run(sekarang(), id);
}

export function gagalKirim(id: number, alasan?: string): void {
	koneksi()
		.prepare('UPDATE outbox SET percobaan = percobaan + 1, galat_terakhir = COALESCE(?, galat_terakhir) WHERE id = ?')
		.run(alasan ?? null, id);
}

// Berkas yang sudah melewati batas percobaan: ditandai terkirim (supaya tidak
// dicoba lagi) tetapi statusnya dicatat 'gagal_permanen' supaya jejaknya masih
// terlihat di status_sistem. Alasan terakhir ikut disimpan.
export function gagalPermanen(id: number, alasan: string): void {
	koneksi()
		.prepare("UPDATE outbox SET terkirim = ?, status = 'gagal_permanen', galat_terakhir = ? WHERE id = ?")
		.run(sekarang(), alasan, id);
}

export function bersihkanOutbox(hari: number): number {
	const batas = new Date(Date.now() - hari * 24 * 60 * 60 * 1000).toISOString();
	// Baris 'gagal_permanen' tidak ikut dibuang: itu satu-satunya jejak berkas
	// yang berhenti terkirim, dan jumlahnya kecil karena hanya lahir dari
	// kegagalan berulang.
	const hasil = koneksi()
		.prepare(
			"DELETE FROM outbox WHERE terkirim IS NOT NULL AND terkirim < ? AND (status IS NULL OR status != 'gagal_permanen')",
		)
		.run(batas);
	return Number(hasil.changes ?? 0);
}

// ---------------------------------------------------------------------------
// Galat
// ---------------------------------------------------------------------------

export type GalatMasuk = {
	sumber: string;
	pesan: string;
	detail?: string;
	jid?: string;
};

const JEDA_DEDUPE_MENIT = 10;

// Satu galat yang sama dalam 10 menit dihitung, bukan ditulis ulang, supaya
// dev tidak dibanjiri pesan identik saat koneksi WhatsApp putus-nyambung.
// `waktu` = kemunculan pertama (jendela tidak bergeser), `ulangan` = jumlah.
export function catatGalat(masukan: GalatMasuk): { baru: boolean; ulangan: number } {
	const pesan = masukan.pesan.trim().slice(0, 1000) || 'tanpa pesan';
	const sidik = createHash('sha1')
		.update(`${masukan.sumber}|${pesan}`)
		.digest('hex')
		.slice(0, 16);

	const batas = new Date(Date.now() - JEDA_DEDUPE_MENIT * 60 * 1000).toISOString();
	const ada = koneksi()
		.prepare('SELECT id, ulangan FROM galat WHERE sidik = ? AND waktu >= ? ORDER BY id DESC LIMIT 1')
		.get(sidik, batas) as { id?: number; ulangan?: number } | undefined;

	if (ada?.id) {
		koneksi().prepare('UPDATE galat SET ulangan = ulangan + 1 WHERE id = ?').run(ada.id);
		return { baru: false, ulangan: Number(ada.ulangan ?? 1) };
	}

	koneksi()
		.prepare(
			'INSERT INTO galat (sumber, pesan, detail, jid, sidik, ulangan, waktu) VALUES (?, ?, ?, ?, ?, 1, ?)',
		)
		.run(
			masukan.sumber.slice(0, 60),
			pesan,
			masukan.detail?.slice(0, 4000) ?? null,
			masukan.jid ?? null,
			sidik,
			sekarang(),
		);

	return { baru: true, ulangan: 0 };
}

export type BarisGalat = {
	id: number;
	sumber: string;
	pesan: string;
	detail: string | null;
	jid: string | null;
	ulangan: number;
	waktu: string;
};

export function daftarGalat(batas = 10, jam = 24): BarisGalat[] {
	const sejak = new Date(Date.now() - jam * 60 * 60 * 1000).toISOString();
	return koneksi()
		.prepare('SELECT * FROM galat WHERE waktu >= ? ORDER BY id DESC LIMIT ?')
		.all(sejak, Math.max(1, Math.min(50, batas))) as BarisGalat[];
}

export function ringkasGalat(jam = 24): Array<{ sumber: string; pesan: string; jumlah: number; terakhir: string }> {
	const sejak = new Date(Date.now() - jam * 60 * 60 * 1000).toISOString();
	return koneksi()
		.prepare(
			`SELECT sumber, pesan, SUM(ulangan) AS jumlah, MAX(waktu) AS terakhir
			 FROM galat WHERE waktu >= ?
			 GROUP BY sidik ORDER BY jumlah DESC, terakhir DESC LIMIT 20`,
		)
		.all(sejak) as Array<{ sumber: string; pesan: string; jumlah: number; terakhir: string }>;
}

export function bersihkanGalat(hari: number): number {
	const batas = new Date(Date.now() - hari * 24 * 60 * 60 * 1000).toISOString();
	const hasil = koneksi().prepare('DELETE FROM galat WHERE waktu < ?').run(batas);
	return Number(hasil.changes ?? 0);
}

// ---------------------------------------------------------------------------
// Status job
// ---------------------------------------------------------------------------

export function bacaJob(nama: string): string | undefined {
	const baris = koneksi().prepare('SELECT terakhir FROM job WHERE nama = ?').get(nama) as
		| { terakhir?: string }
		| undefined;
	return baris?.terakhir;
}

export function tulisJob(nama: string, waktu: string): void {
	koneksi()
		.prepare(
			`INSERT INTO job (nama, terakhir) VALUES (?, ?)
			 ON CONFLICT(nama) DO UPDATE SET terakhir = excluded.terakhir`,
		)
		.run(nama, waktu);
}

export function daftarJobTerakhir(batas = 10): Array<{ nama: string; terakhir: string }> {
	return koneksi()
		.prepare('SELECT nama, terakhir FROM job ORDER BY terakhir DESC LIMIT ?')
		.all(Math.max(1, Math.min(50, batas))) as Array<{ nama: string; terakhir: string }>;
}

export function hitungOutboxMenunggu(): number {
	const b = koneksi().prepare('SELECT COUNT(*) AS n FROM outbox WHERE terkirim IS NULL').get() as
		| { n?: number }
		| undefined;
	return Number(b?.n ?? 0);
}

// Berkas yang berhenti dikirim setelah melewati batas percobaan. `terkirim`
// sudah diisi supaya antrean tidak mencobanya lagi; barisnya sengaja TIDAK
// dihapus supaya sebab kegagalannya masih bisa ditampilkan.
export type GagalPermanen = {
	nama: string | null;
	tujuan: string;
	jenis: string;
	percobaan: number;
	galat_terakhir: string | null;
	dibuat: string;
};

export function daftarGagalPermanen(batas = 20, jenis?: string): GagalPermanen[] {
	const batasBenar = Math.max(1, Math.min(50, batas));
	if (jenis) {
		return koneksi()
			.prepare(
				`SELECT nama, tujuan, jenis, percobaan, galat_terakhir, dibuat
				 FROM outbox WHERE status = 'gagal_permanen' AND jenis = ?
				 ORDER BY id DESC LIMIT ?`,
			)
			.all(jenis, batasBenar) as GagalPermanen[];
	}
	return koneksi()
		.prepare(
			`SELECT nama, tujuan, jenis, percobaan, galat_terakhir, dibuat
			 FROM outbox WHERE status = 'gagal_permanen'
			 ORDER BY id DESC LIMIT ?`,
		)
		.all(batasBenar) as GagalPermanen[];
}

// ---------------------------------------------------------------------------
// Paket backup yang dikirim ke WhatsApp
// ---------------------------------------------------------------------------
//
// Tabel ini mencatat paket mana yang sudah dikirim (atau sedang antre) supaya
// job `backup-kirim` tidak mengirim paket yang sama dua kali setelah restart.
// Status: 'antre' | 'terkirim' | 'gagal' | 'terlalu_besar' | 'dasar'.

export type StatusBackup = 'antre' | 'terkirim' | 'gagal' | 'terlalu_besar' | 'dasar';

export type BarisBackupTerkirim = {
	nama: string;
	status: StatusBackup;
	percobaan: number;
	terakhir: string;
};

export function bacaBackupTerkirim(nama: string): BarisBackupTerkirim | undefined {
	return koneksi().prepare('SELECT * FROM backup_terkirim WHERE nama = ?').get(nama) as
		| BarisBackupTerkirim
		| undefined;
}

export function daftarBackupTercatat(): BarisBackupTerkirim[] {
	return koneksi().prepare('SELECT * FROM backup_terkirim ORDER BY terakhir ASC').all() as BarisBackupTerkirim[];
}

export function jumlahBackupTercatat(): number {
	const baris = koneksi().prepare('SELECT COUNT(*) AS n FROM backup_terkirim').get() as
		| { n?: number }
		| undefined;
	return Number(baris?.n ?? 0);
}

// Tulis/ubah status satu paket. `percobaan` yang tidak disebut mempertahankan
// nilai lama (atau 0 untuk baris baru).
export function catatBackup(nama: string, status: StatusBackup, percobaan?: number): void {
	const lama = bacaBackupTerkirim(nama);
	const n = percobaan ?? lama?.percobaan ?? 0;
	koneksi()
		.prepare(
			`INSERT INTO backup_terkirim (nama, status, percobaan, terakhir) VALUES (?, ?, ?, ?)
			 ON CONFLICT(nama) DO UPDATE SET status = excluded.status,
			   percobaan = excluded.percobaan, terakhir = excluded.terakhir`,
		)
		.run(nama, status, n, sekarang());
}

export function tandaiBackupTerkirim(nama: string): void {
	catatBackup(nama, 'terkirim');
}

// Dipakai pusher untuk tahu apakah berkas ini masih menunggu di antrean kirim.
// Selama ada baris outbox yang belum terkirim, baris 'antre' tidak dianggap basi.
export function outboxMenungguBerkas(nama: string): boolean {
	const baris = koneksi()
		.prepare(
			"SELECT 1 AS ada FROM outbox WHERE terkirim IS NULL AND berkas IS NOT NULL AND berkas LIKE ? LIMIT 1",
		)
		.get(`%${nama}`) as { ada?: number } | undefined;
	return Boolean(baris?.ada);
}

// ---------------------------------------------------------------------------
// Jadwal yang dibuat lewat chat
// ---------------------------------------------------------------------------

export type UlangTugas = 'sekali' | 'harian' | 'mingguan';
export type StatusTugas = 'menunggu' | 'diproses' | 'selesai' | 'gagal' | 'dibatalkan';

export type Tugas = {
	id: string;
	jid: string;
	waktu: string;
	instruksi: string;
	ulang: UlangTugas;
	status: StatusTugas;
	dibuat: string;
	percobaan: number;
	diproses: string | null;
};

export const MAKS_TUGAS_AKTIF = 20;

export function hitungTugasAktif(jid: string): number {
	const baris = koneksi()
		.prepare("SELECT COUNT(*) AS n FROM tugas WHERE jid = ? AND status IN ('menunggu','diproses')")
		.get(jid) as { n?: number } | undefined;
	return Number(baris?.n ?? 0);
}

export function buatTugas(
	jid: string,
	waktuIso: string,
	instruksi: string,
	ulang: UlangTugas = 'sekali',
): Tugas {
	const data: Tugas = {
		id: `T-${randomUUID().slice(0, 4).toUpperCase()}`,
		jid,
		waktu: new Date(waktuIso).toISOString(),
		instruksi: instruksi.trim().slice(0, 800),
		ulang,
		status: 'menunggu',
		dibuat: sekarang(),
		percobaan: 0,
		diproses: null,
	};
	koneksi()
		.prepare(
			`INSERT INTO tugas (id, jid, waktu, instruksi, ulang, status, dibuat, percobaan)
			 VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
		)
		.run(data.id, data.jid, data.waktu, data.instruksi, data.ulang, data.status, data.dibuat);
	return data;
}

export function daftarTugas(jid: string, batas = 20): Tugas[] {
	return koneksi()
		.prepare('SELECT * FROM tugas WHERE jid = ? ORDER BY waktu ASC LIMIT ?')
		.all(jid, Math.max(1, Math.min(50, batas))) as Tugas[];
}

export function ambilTugas(id: string): Tugas | undefined {
	return koneksi().prepare('SELECT * FROM tugas WHERE id = ?').get(id.trim().toUpperCase()) as
		| Tugas
		| undefined;
}

export function batalkanTugas(jid: string, id: string): Tugas | undefined {
	const data = ambilTugas(id);
	if (!data || data.jid !== jid) return undefined;
	if (data.status !== 'menunggu' && data.status !== 'diproses') return data;
	koneksi().prepare("UPDATE tugas SET status = 'dibatalkan' WHERE id = ?").run(data.id);
	return { ...data, status: 'dibatalkan' };
}

// Ambil tugas yang sudah waktunya. `sekarangIso` harus ISO UTC.
export function ambilTugasJatuhTempo(sekarangIso: string, batas = 10): Tugas[] {
	return koneksi()
		.prepare(
			"SELECT * FROM tugas WHERE status = 'menunggu' AND waktu <= ? ORDER BY waktu ASC LIMIT ?",
		)
		.all(sekarangIso, Math.max(1, Math.min(50, batas))) as Tugas[];
}

export function tandaiTugasDiproses(id: string): void {
	koneksi().prepare("UPDATE tugas SET status = 'diproses', diproses = ? WHERE id = ?").run(sekarang(), id);
}

function waktuBerikut(waktuIso: string, ulang: UlangTugas): string {
	const d = new Date(waktuIso);
	if (ulang === 'harian') d.setUTCDate(d.getUTCDate() + 1);
	else if (ulang === 'mingguan') d.setUTCDate(d.getUTCDate() + 7);

	// Kalau jadwal terlewat beberapa periode (server mati lama), majukan sampai
	// benar-benar di masa depan supaya tidak menumpuk.
	const batas = Date.now() + 60_000;
	while (d.getTime() <= batas) {
		if (ulang === 'harian') d.setUTCDate(d.getUTCDate() + 1);
		else d.setUTCDate(d.getUTCDate() + 7);
	}
	return d.toISOString();
}

export function selesaikanTugas(data: Tugas): Tugas {
	if (data.ulang === 'sekali') {
		koneksi().prepare("UPDATE tugas SET status = 'selesai', diproses = ? WHERE id = ?").run(sekarang(), data.id);
		return { ...data, status: 'selesai' };
	}

	const berikut = waktuBerikut(data.waktu, data.ulang);
	koneksi()
		.prepare("UPDATE tugas SET status = 'menunggu', waktu = ?, diproses = NULL, percobaan = 0 WHERE id = ?")
		.run(berikut, data.id);
	return { ...data, status: 'menunggu', waktu: berikut };
}

// Dipanggil saat model gagal. Setelah 5 percobaan, tugas berhenti dicoba dan
// dev diberi tahu — supaya tidak menumpuk selamanya.
export function gagalTugas(id: string): { percobaan: number; menyerah: boolean } {
	const data = ambilTugas(id);
	if (!data) return { percobaan: 0, menyerah: true };
	const percobaan = data.percobaan + 1;
	const menyerah = percobaan >= 5;
	koneksi()
		.prepare("UPDATE tugas SET status = ?, percobaan = ?, diproses = NULL WHERE id = ?")
		.run(menyerah ? 'gagal' : 'menunggu', percobaan, id);
	return { percobaan, menyerah };
}

// Tugas yang macet di status 'diproses' karena proses mati di tengah jalan.
export function pulihkanTugasMacet(menit = 15): number {
	const batas = new Date(Date.now() - menit * 60 * 1000).toISOString();
	const hasil = koneksi()
		.prepare(
			"UPDATE tugas SET status = 'menunggu', diproses = NULL WHERE status = 'diproses' AND (diproses IS NULL OR diproses < ?)",
		)
		.run(batas);
	return Number(hasil.changes ?? 0);
}

// Perawatan berkala. Tidak menghapus arsip user: arsip hanya hilang kalau
// user meminta lewat permintaan yang disetujui dev.
export function rawatDb(): { outbox: number; galat: number } {
	const outbox = bersihkanOutbox(7);
	const galat = bersihkanGalat(30);
	koneksi().exec('PRAGMA optimize;');
	return { outbox, galat };
}

export function ukuranDb(): number {
	const baris = koneksi().prepare('PRAGMA page_count').get() as { page_count?: number } | undefined;
	const halaman = Number(baris?.page_count ?? 0);
	const ukuran = koneksi().prepare('PRAGMA page_size').get() as { page_size?: number } | undefined;
	return halaman * Number(ukuran?.page_size ?? 0);
}

// ---------------------------------------------------------------------------
// Pemakaian token model
// ---------------------------------------------------------------------------

export type MasukanPemakaian = {
	jid?: string;
	input: number;
	output: number;
	cache_read: number;
	cache_write: number;
	total: number;
};

// Angka dari model bisa datang sebagai NaN/Infinity/pecahan (mis. provider yang
// melaporkan usage tidak lengkap). `Math.max(0, NaN)` tetap NaN, dan NaN yang
// masuk ke SQLite bisa melempar. Karena fungsi ini dipanggil dari
// `useResponseFinish` yang fail-fast, satu angka aneh bisa menggagalkan seluruh
// balasan user. Jadi semua angka dinormalkan di sini.
function angkaAman(n: unknown): number {
	const x = Number(n);
	if (!Number.isFinite(x) || x <= 0) return 0;
	return Math.trunc(x);
}

// Dicatat sekali per balasan (dari useResponseFinish). Angka 0 dibuang supaya
// percakapan internal yang tidak memakai model tidak menambah baris.
//
// Tidak pernah melempar: pencatatan biaya adalah efek samping, bukan bagian
// dari jawaban. Kalau database sedang tidak bisa ditulisi, biarkan baris ini
// hilang dan lanjutkan balasan user.
export function catatPemakaian(data: MasukanPemakaian): void {
	const total = angkaAman(data.total);
	if (total <= 0) return;
	try {
		koneksi()
			.prepare(
				`INSERT INTO pemakaian (jid, waktu, input, output, cache_read, cache_write, total)
				 VALUES (?, ?, ?, ?, ?, ?, ?)`,
			)
			.run(
				data.jid ?? null,
				sekarang(),
				angkaAman(data.input),
				angkaAman(data.output),
				angkaAman(data.cache_read),
				angkaAman(data.cache_write),
				total,
			);
	} catch (error) {
		console.warn(
			'[pemakaian] gagal menyimpan pemakaian token:',
			error instanceof Error ? error.message : error,
		);
	}
}

export type RingkasPemakaian = {
	hari: number;
	balasan: number;
	input: number;
	output: number;
	cache_read: number;
	cache_write: number;
	total: number;
	rata_input: number;
	per_jid: Array<{ jid: string; balasan: number; input: number; total: number }>;
};

// Ringkasan N hari terakhir. `per_jid` disamarkan oleh pemanggil kalau perlu.
export function ringkasPemakaian(hari = 7, batasJid = 10): RingkasPemakaian {
	const jumlahHari = Number.isFinite(hari) ? Math.max(1, Math.min(90, Math.trunc(hari))) : 7;
	const batas = new Date(Date.now() - jumlahHari * 24 * 60 * 60 * 1000).toISOString();

	const total = koneksi()
		.prepare(
			`SELECT COUNT(*) AS balasan,
			        COALESCE(SUM(input), 0) AS input,
			        COALESCE(SUM(output), 0) AS output,
			        COALESCE(SUM(cache_read), 0) AS cache_read,
			        COALESCE(SUM(cache_write), 0) AS cache_write,
			        COALESCE(SUM(total), 0) AS total
			 FROM pemakaian WHERE waktu >= ?`,
		)
		.get(batas) as Record<string, number> | undefined;

	const perJid = koneksi()
		.prepare(
			`SELECT COALESCE(jid, 'internal') AS jid, COUNT(*) AS balasan,
			        COALESCE(SUM(input), 0) AS input, COALESCE(SUM(total), 0) AS total
			 FROM pemakaian WHERE waktu >= ?
			 GROUP BY COALESCE(jid, 'internal')
			 ORDER BY total DESC LIMIT ?`,
		)
		.all(batas, Math.max(1, Math.min(50, batasJid))) as Array<{
		jid: string;
		balasan: number;
		input: number;
		total: number;
	}>;

	const balasan = Number(total?.balasan ?? 0);
	const input = Number(total?.input ?? 0);

	return {
		hari: jumlahHari,
		balasan,
		input,
		output: Number(total?.output ?? 0),
		cache_read: Number(total?.cache_read ?? 0),
		cache_write: Number(total?.cache_write ?? 0),
		total: Number(total?.total ?? 0),
		rata_input: balasan > 0 ? Math.round(input / balasan) : 0,
		per_jid: perJid,
	};
}

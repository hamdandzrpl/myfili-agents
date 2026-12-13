import {
	BukuError,
	bacaPengaturan,
	denganTransaksi,
	koneksiBuku,
	simpanPengaturan,
	waktuIso,
} from './db.ts';
import { jidDariAlamat } from '../memori.ts';

// Chart of Accounts (COA), kategori bahasa user -> akun, dan akses peran.
// Seed dibuat saat atur_usaha; owner bisa menambah akun/kategori di fase
// berikutnya. Modul ini tidak memutuskan jawaban user, hanya menyediakan data.

export type Akun = {
	id: number;
	usaha_id: number;
	kode: string;
	nama: string;
	tipe: 'aset' | 'liabilitas' | 'ekuitas' | 'pendapatan' | 'hpp' | 'beban';
	saldo_normal: 'debit' | 'kredit';
	is_kas: number;
	induk_id: number | null;
	aktif: number;
};

export type Kategori = {
	id: number;
	usaha_id: number;
	nama: string;
	jenis: 'masuk' | 'keluar';
	akun_id: number;
	aliases: string[];
	aktif: number;
};

export type Usaha = {
	id: number;
	nama: string;
	pemilik_jid: string;
	jenis_usaha: string;
	npwp: string | null;
	pkp: number;
	tarif_ppn_bp: number;
	zona: string;
	tahun_buku_mulai: string;
	dibuat: string;
	tipe_buku: 'usaha' | 'pribadi';
};

export const PERAN_KEUANGAN = new Set(['pemilik', 'admin', 'akuntan']);

// ---------------------------------------------------------------------------
// Seed COA
// ---------------------------------------------------------------------------

type SeedAkun = {
	kode: string;
	nama: string;
	tipe: Akun['tipe'];
	saldo_normal: Akun['saldo_normal'];
	is_kas?: boolean;
	induk?: string;
};

export const AKUN_SEED: SeedAkun[] = [
	// Aset
	{ kode: '1101', nama: 'Kas', tipe: 'aset', saldo_normal: 'debit', is_kas: true },
	{ kode: '1102', nama: 'Bank', tipe: 'aset', saldo_normal: 'debit', is_kas: true },
	{
		kode: '1103',
		nama: 'QRIS/E-wallet',
		tipe: 'aset',
		saldo_normal: 'debit',
		is_kas: true,
	},
	{ kode: '1201', nama: 'Piutang Usaha', tipe: 'aset', saldo_normal: 'debit' },
	{ kode: '1301', nama: 'Persediaan', tipe: 'aset', saldo_normal: 'debit' },
	{ kode: '1401', nama: 'Sewa Dibayar Dimuka', tipe: 'aset', saldo_normal: 'debit' },
	{ kode: '1501', nama: 'Peralatan', tipe: 'aset', saldo_normal: 'debit' },
	{
		kode: '1502',
		nama: 'Akumulasi Penyusutan',
		tipe: 'aset',
		saldo_normal: 'kredit',
		induk: '1501',
	},
	// Liabilitas
	{ kode: '2101', nama: 'Hutang Usaha', tipe: 'liabilitas', saldo_normal: 'kredit' },
	{ kode: '2102', nama: 'Hutang Gaji', tipe: 'liabilitas', saldo_normal: 'kredit' },
	{ kode: '2103', nama: 'Hutang Pajak', tipe: 'liabilitas', saldo_normal: 'kredit' },
	{ kode: '2104', nama: 'Hutang BPJS', tipe: 'liabilitas', saldo_normal: 'kredit' },
	{ kode: '2105', nama: 'Hutang Bank', tipe: 'liabilitas', saldo_normal: 'kredit' },
	// Ekuitas
	{ kode: '3101', nama: 'Modal', tipe: 'ekuitas', saldo_normal: 'kredit' },
	{ kode: '3102', nama: 'Prive', tipe: 'ekuitas', saldo_normal: 'debit' },
	{ kode: '3103', nama: 'Laba Ditahan', tipe: 'ekuitas', saldo_normal: 'kredit' },
	// Pendapatan
	{ kode: '4101', nama: 'Penjualan', tipe: 'pendapatan', saldo_normal: 'kredit' },
	{ kode: '4102', nama: 'Pendapatan Jasa', tipe: 'pendapatan', saldo_normal: 'kredit' },
	{ kode: '4103', nama: 'Pendapatan Lain-lain', tipe: 'pendapatan', saldo_normal: 'kredit' },
	{ kode: '4104', nama: 'Diskon Penjualan', tipe: 'pendapatan', saldo_normal: 'debit' },
	// HPP
	{ kode: '5101', nama: 'Harga Pokok Penjualan', tipe: 'hpp', saldo_normal: 'debit' },
	// Beban
	{ kode: '6101', nama: 'Beban Gaji', tipe: 'beban', saldo_normal: 'debit' },
	{ kode: '6102', nama: 'Beban THR', tipe: 'beban', saldo_normal: 'debit' },
	{ kode: '6103', nama: 'Beban BPJS', tipe: 'beban', saldo_normal: 'debit' },
	{ kode: '6104', nama: 'Beban Sewa', tipe: 'beban', saldo_normal: 'debit' },
	{ kode: '6105', nama: 'Beban Listrik dan Air', tipe: 'beban', saldo_normal: 'debit' },
	{
		kode: '6106',
		nama: 'Beban Telepon dan Internet',
		tipe: 'beban',
		saldo_normal: 'debit',
	},
	{ kode: '6107', nama: 'Beban Transport', tipe: 'beban', saldo_normal: 'debit' },
	{
		kode: '6108',
		nama: 'Beban Perlengkapan dan ATK',
		tipe: 'beban',
		saldo_normal: 'debit',
	},
	{ kode: '6109', nama: 'Beban Pemasaran', tipe: 'beban', saldo_normal: 'debit' },
	{ kode: '6110', nama: 'Beban Administrasi Bank', tipe: 'beban', saldo_normal: 'debit' },
	{ kode: '6111', nama: 'Beban Penyusutan', tipe: 'beban', saldo_normal: 'debit' },
	{ kode: '6112', nama: 'Beban Pajak', tipe: 'beban', saldo_normal: 'debit' },
	{ kode: '6113', nama: 'Beban Konsumsi', tipe: 'beban', saldo_normal: 'debit' },
	{ kode: '6114', nama: 'Beban Pengiriman', tipe: 'beban', saldo_normal: 'debit' },
	{ kode: '6199', nama: 'Beban Lain-lain', tipe: 'beban', saldo_normal: 'debit' },
	{ kode: '6201', nama: 'Selisih Pembulatan', tipe: 'beban', saldo_normal: 'debit' },
];

type SeedKategori = {
	nama: string;
	jenis: Kategori['jenis'];
	akun: string;
	aliases: string[];
};

export const KATEGORI_SEED: SeedKategori[] = [
	// Uang masuk
	{ nama: 'Penjualan', jenis: 'masuk', akun: '4101', aliases: ['jual', 'omzet', 'omset', 'panen', 'hasil panen', 'gabah', 'hasil kebun', 'setoran penjualan'] },
	{
		nama: 'Pendapatan Jasa',
		jenis: 'masuk',
		akun: '4102',
		aliases: ['jasa', 'servis', 'service', 'desain', 'konsultasi'],
	},
	{
		nama: 'Pendapatan Lain-lain',
		jenis: 'masuk',
		akun: '4103',
		aliases: ['pendapatan lain', 'pemasukan lain', 'bunga', 'hadiah'],
	},
	{
		nama: 'Modal',
		jenis: 'masuk',
		akun: '3101',
		aliases: ['setoran modal', 'modal awal', 'tambah modal', 'setor modal'],
	},
	// Uang keluar
	{
		nama: 'Transport',
		jenis: 'keluar',
		akun: '6107',
		aliases: ['bensin', 'solar', 'parkir', 'tol', 'transportasi', 'perjalanan'],
	},
	{
		nama: 'Listrik dan Air',
		jenis: 'keluar',
		akun: '6105',
		aliases: ['listrik', 'air', 'pln', 'pdam'],
	},
	{
		nama: 'Telepon dan Internet',
		jenis: 'keluar',
		akun: '6106',
		aliases: ['pulsa', 'internet', 'telepon', 'hp', 'kuota', 'wifi'],
	},
	{
		nama: 'Sewa',
		jenis: 'keluar',
		akun: '6104',
		aliases: ['kontrakan', 'ruko', 'sewa tempat', 'sewa kantor'],
	},
	{ nama: 'Gaji', jenis: 'keluar', akun: '6101', aliases: ['upah', 'honor', 'gaji karyawan'] },
	{ nama: 'THR', jenis: 'keluar', akun: '6102', aliases: ['bonus tahunan', 'tunjangan hari raya'] },
	{
		nama: 'BPJS',
		jenis: 'keluar',
		akun: '6103',
		aliases: ['bpjs kesehatan', 'bpjs ketenagakerjaan', 'iuran bpjs'],
	},
	{
		nama: 'Perlengkapan dan ATK',
		jenis: 'keluar',
		akun: '6108',
		aliases: ['atk', 'alat tulis', 'perlengkapan', 'kertas', 'tinta', 'materai'],
	},
	{
		nama: 'Konsumsi',
		jenis: 'keluar',
		akun: '6113',
		aliases: ['makan', 'kopi', 'snack', 'jamuan', 'konsumsi rapat'],
	},
	{
		nama: 'Pengiriman',
		jenis: 'keluar',
		akun: '6114',
		aliases: ['ongkir', 'kirim', 'ekspedisi', 'kurir', 'paket'],
	},
	{
		nama: 'Pemasaran',
		jenis: 'keluar',
		akun: '6109',
		aliases: ['iklan', 'promosi', 'marketing', 'pamflet', 'banner', 'spanduk'],
	},
	{
		nama: 'Administrasi Bank',
		jenis: 'keluar',
		akun: '6110',
		aliases: ['admin bank', 'biaya bank', 'biaya transfer', 'admin'],
	},
	{ nama: 'Pajak', jenis: 'keluar', akun: '6112', aliases: ['pph', 'ppn', 'setor pajak'] },
	{ nama: 'Penyusutan', jenis: 'keluar', akun: '6111', aliases: ['depresiasi'] },
	{
		nama: 'Beban Lain-lain',
		jenis: 'keluar',
		akun: '6199',
		aliases: ['lain-lain', 'lain lain', 'lainnya', 'biaya lain'],
	},
	{
		nama: 'HPP',
		jenis: 'keluar',
		akun: '5101',
		aliases: ['harga pokok', 'harga pokok penjualan', 'pokok'],
	},
	{
		nama: 'Pembelian',
		jenis: 'keluar',
		akun: '1301',
		aliases: [
			'beli barang',
			'kulakan',
			'stok',
			'persediaan',
			'belanja barang',
			// Saprodi pertanian/peternakan. Semuanya diperlakukan sebagai
			// persediaan (1301) supaya laporan jenis usaha apa pun tetap masuk
			// akal tanpa perlu daftar kategori terpisah per jenis usaha.
			'pupuk',
			'bibit',
			'benih',
			'pakan',
			'pakan ternak',
			'pestisida',
			'obat hama',
			'obat ternak',
			'saprodi',
			'anakan',
			// Ternak/ikan yang dibeli untuk dijual atau digemukkan.
			'ayam',
			'sapi',
			'kambing',
			'ikan',
			'lele',
			'nila',
			'bibit ayam',
			'bibit ikan',
		],
	},
	{
		nama: 'Peralatan',
		jenis: 'keluar',
		akun: '1501',
		aliases: ['alat', 'mesin', 'inventaris', 'perabot', 'perabotan'],
	},
	{
		nama: 'Prive',
		jenis: 'keluar',
		akun: '3102',
		aliases: ['ambil pribadi', 'keperluan pribadi', 'tarik pribadi', 'uang pribadi'],
	},
];

// ---------------------------------------------------------------------------
// Helper nama
// ---------------------------------------------------------------------------

export function normalisasi(teks: string): string {
	return teks
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
}

// ---------------------------------------------------------------------------
// Usaha, pengguna, akses
// ---------------------------------------------------------------------------

export function adaUsaha(): boolean {
	const baris = koneksiBuku().prepare('SELECT COUNT(*) AS n FROM usaha').get() as
		| { n?: number }
		| undefined;
	return Number(baris?.n ?? 0) > 0;
}

export function ambilUsaha(id: number): Usaha | undefined {
	return koneksiBuku().prepare('SELECT * FROM usaha WHERE id = ?').get(id) as Usaha | undefined;
}

export type KonteksPengguna = {
	usaha_id: number;
	peran: string;
	nama: string | null;
	usaha: Usaha;
};

export function peranBuku(jid: string): KonteksPengguna | undefined {
	return cariPeran(jid) ?? peranBukuLewatAlamat(jid);
}

function cariPeran(jid: string): KonteksPengguna | undefined {
	const k = koneksiBuku();
	// Buku aktif yang dipilih nomor ini (Sesi E). Baris buku_aktif hanya
	// berlaku kalau nomor memang terdaftar dan aktif di buku itu; kalau tidak
	// (misalnya perannya dicabut), jatuh ke perilaku lama di bawah.
	const aktif = k
		.prepare(
			`SELECT p.peran AS peran, p.nama AS nama_pengguna, u.*
			 FROM buku_aktif b
			 JOIN pengguna p ON p.usaha_id = b.usaha_id AND p.jid = b.jid AND p.aktif = 1
			 JOIN usaha u ON u.id = p.usaha_id
			 WHERE b.jid = ?`,
		)
		.get(jid) as (Usaha & { peran?: string; nama_pengguna?: string | null }) | undefined;
	if (aktif?.peran) return konteksDariBaris(aktif);

	// Perilaku lama: buku pertama milik nomor ini.
	const baris = k
		.prepare(
			`SELECT p.peran AS peran, p.nama AS nama_pengguna, u.*
			 FROM pengguna p JOIN usaha u ON u.id = p.usaha_id
			 WHERE p.jid = ? AND p.aktif = 1
			 ORDER BY p.usaha_id ASC LIMIT 1`,
		)
		.get(jid) as (Usaha & { peran?: string; nama_pengguna?: string | null }) | undefined;
	if (!baris?.peran) return undefined;
	return konteksDariBaris(baris);
}

// Cadangan saat WhatsApp memberi identitas "@lid" tanpa senderPn.
//
// Pada bentuk itu nomor telepon aslinya tidak ikut, jadi jid yang masuk ke
// agent bukan nomor. Nomor yang SUDAH terdaftar tetap harus dikenali: alamat
// balas pernah dicatat di tabel `alamat_kirim`, jadi kita cari balik nomor
// pemilik alamat itu lalu periksa sekali lagi. Tanpa ini, klien yang sudah
// didaftarkan pemilik tetap dianggap nomor asing dan hanya bisa jadi chatbot.
//
// Sengaja dipanggil dari peranBuku(), bukan hanya dari aksesBuku(): semua
// gerbang tool (konteksKeuangan/konteksPemilik/konteksKelola, tool gaji) juga
// memakai peranBuku(), jadi perbaikan di satu titik ini ikut menutup semuanya.
export function peranBukuLewatAlamat(jid: string): KonteksPengguna | undefined {
	if (!jid.endsWith('@lid')) return undefined;
	const nomor = jidDariAlamat(jid);
	if (!nomor || nomor === jid) return undefined;
	return cariPeran(nomor);
}

function konteksDariBaris(
	baris: Usaha & { peran?: string; nama_pengguna?: string | null },
): KonteksPengguna {	return {
		usaha_id: Number(baris.id),
		peran: String(baris.peran),
		nama: baris.nama_pengguna ?? null,
		usaha: baris,
	};
}

// Semua buku yang bisa dipilih nomor ini, urut id. Dipakai tool daftar_buku.
export function daftarBukuMilik(jid: string): Array<{ usaha: Usaha; peran: string }> {
	const baris = koneksiBuku()
		.prepare(
			`SELECT p.peran AS peran, u.*
			 FROM pengguna p JOIN usaha u ON u.id = p.usaha_id
			 WHERE p.jid = ? AND p.aktif = 1
			 ORDER BY u.id ASC`,
		)
		.all(jid) as Array<Usaha & { peran?: string }>;
	return baris
		.filter((b) => Boolean(b.peran))
		.map((b) => ({ usaha: b, peran: String(b.peran) }));
}

// Pilih buku aktif untuk satu nomor. `acuan` boleh id angka atau nama buku
// (dicocokkan tanpa membedakan huruf besar/kecil). Hanya buku milik nomor itu
// sendiri yang bisa dipilih, jadi nomor lain tidak bisa "masuk" ke buku orang.
export function pilihBuku(
	jid: string,
	acuan: { id?: number; nama?: string },
): { usaha: Usaha; peran: string } {
	const milik = daftarBukuMilik(jid);
	if (milik.length === 0) {
		throw new BukuError('belum_terdaftar', 'Nomor ini belum terdaftar di buku mana pun.');
	}
	let cocok: { usaha: Usaha; peran: string } | undefined;
	if (acuan.id !== undefined) {
		cocok = milik.find((b) => b.usaha.id === acuan.id);
	} else if (acuan.nama) {
		const target = acuan.nama.trim().toLowerCase();
		cocok = milik.find((b) => b.usaha.nama.trim().toLowerCase() === target);
	}
	if (!cocok) {
		throw new BukuError(
			'buku_tidak_ada',
			`Buku "${acuan.nama ?? acuan.id ?? ''}" tidak ada di daftar buku nomor ini.`,
			{ pilihan: milik.map((b) => b.usaha.nama) },
		);
	}
	// Karyawan terikat ke buku tempat ia terdaftar sebagai karyawan (gaji dan
	// slipnya ada di sana), jadi tidak boleh berpindah buku. Kalau ia memang
	// karyawan di beberapa buku, dia tetap memakai buku pertama.
	if (cocok.peran === 'karyawan') {
		throw new BukuError(
			'karyawan_tidak_boleh_pindah',
			'Karyawan tidak bisa berpindah buku. Hubungi pemilik kalau perlu akses buku lain.',
		);
	}
	koneksiBuku()
		.prepare(
			`INSERT INTO buku_aktif (jid, usaha_id) VALUES (?, ?)
			 ON CONFLICT(jid) DO UPDATE SET usaha_id = excluded.usaha_id`,
		)
		.run(jid, cocok.usaha.id);
	return cocok;
}

export type AksesBuku = {
	ada_usaha: boolean;
	terdaftar: boolean;
	peran?: string;
	pengguna?: KonteksPengguna;
	boleh_atur: boolean;
	// Boleh MEMBUAT buku baru miliknya sendiri. Dipisah dari boleh_atur:
	// membuat buku baru selalu sah untuk nomor terdaftar (pembuatnya langsung
	// jadi pemilik buku itu), sedangkan mengubah PROFIL buku yang sudah ada
	// tetap hanya pemiliknya. Dulu keduanya satu bendera, akibatnya admin
	// terkunci dan tidak bisa punya buku sendiri.
	boleh_buat_buku: boolean;
	boleh_keuangan: boolean;
	jumlah_buku: number;
	boleh_pindah: boolean;
};

// Gerbang tunggal yang dipakai agent.ts. Diuji langsung supaya bisa dibuktikan
// bahwa nomor asing tidak mendapat tool pembukuan.
export function aksesBuku(jid: string): AksesBuku {
	const ada = adaUsaha();
	const pengguna = peranBuku(jid);
	return {
		ada_usaha: ada,
		terdaftar: Boolean(pengguna),
		peran: pengguna?.peran,
		pengguna,
		boleh_atur: !ada || pengguna?.peran === 'pemilik',
		boleh_buat_buku: !ada || Boolean(pengguna),
		boleh_keuangan: Boolean(pengguna && PERAN_KEUANGAN.has(pengguna.peran)),
		jumlah_buku: pengguna ? daftarBukuMilik(jid).length : 0,
		// Nomor yang perannya karyawan di semua bukunya tidak boleh berpindah
		// buku (gajinya terikat ke buku tempat ia terdaftar). Nomor dengan
		// peran lain di buku mana pun boleh berpindah ke buku itu.
		boleh_pindah: pengguna ? daftarBukuMilik(jid).some((b) => b.peran !== 'karyawan') : false,
	};
}

// ---------------------------------------------------------------------------
// Seed akun + kategori
// ---------------------------------------------------------------------------

export function seedCoa(usahaId: number): { akun: number; kategori: number } {
	return denganTransaksi(() => {
		const k = koneksiBuku();
		const waktu = waktuIso();

		for (const item of AKUN_SEED) {
			k.prepare(
				`INSERT INTO akun (usaha_id, kode, nama, tipe, saldo_normal, is_kas, aktif)
				 VALUES (?, ?, ?, ?, ?, ?, 1)
				 ON CONFLICT(usaha_id, kode) DO NOTHING`,
			).run(
				usahaId,
				item.kode,
				item.nama,
				item.tipe,
				item.saldo_normal,
				item.is_kas ? 1 : 0,
			);
		}

		// Induk akun diisi setelah semua akun ada.
		for (const item of AKUN_SEED) {
			if (!item.induk) continue;
			k.prepare(
				`UPDATE akun SET induk_id = (SELECT id FROM akun WHERE usaha_id = ? AND kode = ?)
				 WHERE usaha_id = ? AND kode = ?`,
			).run(usahaId, item.induk, usahaId, item.kode);
		}

		for (const item of KATEGORI_SEED) {
			const akun = k
				.prepare('SELECT id FROM akun WHERE usaha_id = ? AND kode = ?')
				.get(usahaId, item.akun) as { id?: number } | undefined;
			if (!akun?.id) continue;
			k.prepare(
				`INSERT INTO kategori (usaha_id, nama, jenis, akun_id, aliases, aktif)
				 VALUES (?, ?, ?, ?, ?, 1)
				 ON CONFLICT(usaha_id, nama) DO NOTHING`,
			).run(usahaId, item.nama, item.jenis, Number(akun.id), JSON.stringify(item.aliases));
		}

		simpanPengaturan(usahaId, 'kas_default', '1101');
		simpanPengaturan(usahaId, 'versi_coa', '1');

		const jumlahAkun = k
			.prepare('SELECT COUNT(*) AS n FROM akun WHERE usaha_id = ?')
			.get(usahaId) as { n?: number } | undefined;
		const jumlahKategori = k
			.prepare('SELECT COUNT(*) AS n FROM kategori WHERE usaha_id = ?')
			.get(usahaId) as { n?: number } | undefined;

		return {
			akun: Number(jumlahAkun?.n ?? 0),
			kategori: Number(jumlahKategori?.n ?? 0),
		};
	});
}

// ---------------------------------------------------------------------------
// Pencarian akun dan kategori
// ---------------------------------------------------------------------------

export type HasilKategori = {
	kategori?: Kategori & { akun: Akun };
	pilihan: string[];
	alasan?: string;
};

function barisKategori(usahaId: number, jenis: string): Array<Kategori & { akun: Akun }> {
	const baris = koneksiBuku()
		.prepare(
			`SELECT k.id, k.usaha_id, k.nama, k.jenis, k.akun_id, k.aliases, k.aktif,
			        a.kode AS akun_kode, a.nama AS akun_nama, a.tipe AS akun_tipe,
			        a.saldo_normal AS akun_saldo_normal, a.is_kas AS akun_is_kas,
			        a.induk_id AS akun_induk_id, a.aktif AS akun_aktif
			 FROM kategori k JOIN akun a ON a.id = k.akun_id
			 WHERE k.usaha_id = ? AND k.jenis = ? AND k.aktif = 1 AND a.aktif = 1
			 ORDER BY k.id ASC`,
		)
		.all(usahaId, jenis) as Array<Record<string, unknown>>;

	return baris.map((r) => {
		let aliases: string[] = [];
		try {
			const isi = JSON.parse(String(r.aliases ?? '[]'));
			if (Array.isArray(isi)) aliases = isi.filter((x): x is string => typeof x === 'string');
		} catch {
			aliases = [];
		}
		// Buku yang dibuat sebelum alias baru ditambahkan tetap mengenali kata
		// baru: alias bawaan untuk nama kategori yang sama ikut digabung saat
		// dibaca. Dengan begitu kata seperti "pupuk" atau "panen" langsung
		// dikenali di buku lama tanpa migrasi skema dan tanpa menimpa alias
		// yang mungkin sudah diubah pemilik.
		const nama = String(r.nama);
		const bawaan = KATEGORI_SEED.find((s) => s.nama === nama);
		if (bawaan) {
			for (const a of bawaan.aliases) {
				if (!aliases.some((x) => normalisasi(x) === normalisasi(a))) aliases.push(a);
			}
		}
		return {
			id: Number(r.id),
			usaha_id: Number(r.usaha_id),
			nama,
			jenis: String(r.jenis) as Kategori['jenis'],
			akun_id: Number(r.akun_id),
			aliases,
			aktif: Number(r.aktif),
			akun: {
				id: Number(r.akun_id),
				usaha_id: Number(r.usaha_id),
				kode: String(r.akun_kode),
				nama: String(r.akun_nama),
				tipe: String(r.akun_tipe) as Akun['tipe'],
				saldo_normal: String(r.akun_saldo_normal) as Akun['saldo_normal'],
				is_kas: Number(r.akun_is_kas),
				induk_id: r.akun_induk_id === null ? null : Number(r.akun_induk_id),
				aktif: Number(r.akun_aktif),
			},
		};
	});
}

// Resolusi sengaja deterministik: cocok persis nama/alias, lalu satu-satunya
// alias yang saling memuat. Kalau ragu, kembalikan pilihan — jangan menebak.
export function cariKategori(usahaId: number, kueri: string, jenis: string): HasilKategori {
	const daftar = barisKategori(usahaId, jenis);
	const q = normalisasi(kueri);
	const pilihan = daftar.map((k) => k.nama);

	if (!q) {
		return { pilihan, alasan: 'Nama kategori kosong.' };
	}

	const persis = daftar.find(
		(k) => normalisasi(k.nama) === q || k.aliases.some((a) => normalisasi(a) === q),
	);
	if (persis) return { kategori: persis, pilihan };

	const cocok = daftar.filter(
		(k) =>
			normalisasi(k.nama).includes(q) ||
			q.includes(normalisasi(k.nama)) ||
			k.aliases.some((a) => {
				const n = normalisasi(a);
				return n.length >= 3 && (n.includes(q) || q.includes(n));
			}),
	);
	if (cocok.length === 1) return { kategori: cocok[0], pilihan };

	return {
		pilihan,
		alasan:
			cocok.length > 1
				? `Kategori "${kueri}" cocok dengan lebih dari satu pilihan.`
				: `Kategori "${kueri}" belum ada.`,
	};
}

export function daftarKategori(usahaId: number, jenis?: 'masuk' | 'keluar'): string[] {
	const baris = jenis
		? koneksiBuku()
				.prepare(
					'SELECT nama FROM kategori WHERE usaha_id = ? AND jenis = ? AND aktif = 1 ORDER BY id',
				)
				.all(usahaId, jenis)
		: koneksiBuku()
				.prepare('SELECT nama FROM kategori WHERE usaha_id = ? AND aktif = 1 ORDER BY id')
				.all(usahaId);
	return (baris as Array<{ nama?: string }>).map((r) => String(r.nama ?? ''));
}

export function daftarAkunKas(usahaId: number): Akun[] {
	return koneksiBuku()
		.prepare(
			'SELECT * FROM akun WHERE usaha_id = ? AND is_kas = 1 AND aktif = 1 ORDER BY kode',
		)
		.all(usahaId) as Akun[];
}

export type HasilAkunKas = {
	akun?: Akun;
	pilihan: string[];
	alasan?: string;
};

export function cariAkunKas(usahaId: number, kueri?: string): HasilAkunKas {
	const daftar = daftarAkunKas(usahaId);
	const pilihan = daftar.map((a) => `${a.nama} (${a.kode})`);

	if (!kueri?.trim()) {
		const kodeDefault = bacaPengaturan(usahaId, 'kas_default') ?? '1101';
		const akun = daftar.find((a) => a.kode === kodeDefault) ?? daftar[0];
		if (!akun) return { pilihan, alasan: 'Belum ada akun kas/bank.' };
		return { akun, pilihan };
	}

	const q = normalisasi(kueri);
	const persis = daftar.find((a) => a.kode === q || normalisasi(a.nama) === q);
	if (persis) return { akun: persis, pilihan };

	// Hanya satu arah: nama akun memuat kata yang dikirim. Arah sebaliknya
	// ("Bank Syariah" -> "Bank") berbahaya karena bisa memilih akun yang salah
	// tanpa disadari. Kalau ragu, kembalikan pilihan.
	const cocok = daftar.filter((a) => normalisasi(a.nama).includes(q));
	if (cocok.length === 1) return { akun: cocok[0], pilihan };

	return {
		pilihan,
		alasan:
			cocok.length > 1
				? `Akun kas "${kueri}" cocok dengan lebih dari satu pilihan.`
				: `Akun kas "${kueri}" belum ada.`,
	};
}

export function akunMilik(usahaId: number, akunId: number): Akun | undefined {
	return koneksiBuku()
		.prepare('SELECT * FROM akun WHERE usaha_id = ? AND id = ? AND aktif = 1')
		.get(usahaId, akunId) as Akun | undefined;
}

export function akunDariKode(usahaId: number, kode: string): Akun | undefined {
	return koneksiBuku()
		.prepare('SELECT * FROM akun WHERE usaha_id = ? AND kode = ?')
		.get(usahaId, kode) as Akun | undefined;
}

export function daftarAkun(usahaId: number): Akun[] {
	return koneksiBuku()
		.prepare('SELECT * FROM akun WHERE usaha_id = ? AND aktif = 1 ORDER BY kode')
		.all(usahaId) as Akun[];
}

export type HasilAkun = { akun?: Akun; pilihan: string[]; alasan?: string };

// Cari akun untuk tool yang butuh akun selain kas (mis. saldo awal, buku besar).
// Aturannya sama dengan akun kas: cocok kode/nama persis, lalu nama akun yang
// memuat kata kueri. Kalau ragu, kembalikan pilihan — jangan menebak.
export function cariAkun(usahaId: number, kueri: string): HasilAkun {
	const daftar = daftarAkun(usahaId);
	const pilihan = daftar.map((a) => `${a.nama} (${a.kode})`);
	const q = normalisasi(kueri);
	if (!q) return { pilihan, alasan: 'Nama akun kosong.' };

	const persis = daftar.find((a) => a.kode === q || normalisasi(a.nama) === q);
	if (persis) return { akun: persis, pilihan };

	const cocok = daftar.filter((a) => normalisasi(a.nama).includes(q));
	if (cocok.length === 1) return { akun: cocok[0], pilihan };

	return {
		pilihan,
		alasan:
			cocok.length > 1
				? `Akun "${kueri}" cocok dengan lebih dari satu pilihan.`
				: `Akun "${kueri}" belum ada.`,
	};
}

// Dipakai tool: pastikan nomor ini berhak mencatat keuangan.
export function konteksKeuangan(jid: string): KonteksPengguna {
	const pengguna = peranBuku(jid);
	if (!pengguna) {
		throw new BukuError(
			'belum_terdaftar',
			'Nomor ini belum terdaftar di pembukuan usaha mana pun.',
		);
	}
	if (!PERAN_KEUANGAN.has(pengguna.peran)) {
		throw new BukuError(
			'tidak_berhak',
			`Peran "${pengguna.peran}" tidak boleh mencatat atau melihat laporan keuangan.`,
		);
	}
	return pengguna;
}

// Dipakai tool pengelolaan (tambah pengguna, saldo awal, tutup buku, backup).
// Gerbang ini diulang di dalam `run`, bukan hanya saat memasang tool.
export function konteksPemilik(jid: string): KonteksPengguna {
	const pengguna = peranBuku(jid);
	if (!pengguna) {
		throw new BukuError(
			'belum_terdaftar',
			'Nomor ini belum terdaftar di pembukuan usaha mana pun.',
		);
	}
	if (pengguna.peran !== 'pemilik') {
		throw new BukuError(
			'tidak_berhak',
			`Peran "${pengguna.peran}" tidak boleh melakukan ini. Hanya pemilik usaha yang bisa.`,
		);
	}
	return pengguna;
}

// Status setup dan daftar pengguna: pemilik dan admin boleh melihat, akuntan
// cukup laporan keuangan.
export function konteksKelola(jid: string): KonteksPengguna {
	const pengguna = peranBuku(jid);
	if (!pengguna) {
		throw new BukuError(
			'belum_terdaftar',
			'Nomor ini belum terdaftar di pembukuan usaha mana pun.',
		);
	}
	if (pengguna.peran !== 'pemilik' && pengguna.peran !== 'admin') {
		throw new BukuError(
			'tidak_berhak',
			`Peran "${pengguna.peran}" tidak boleh melihat status setup dan daftar pengguna.`,
		);
	}
	return pengguna;
}
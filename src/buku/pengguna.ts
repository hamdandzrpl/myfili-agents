import { BukuError, catatAudit, denganTransaksi, koneksiBuku, waktuIso } from './db.ts';
import { ambilUsaha, type KonteksPengguna } from './akun.ts';
import { saldoKas } from './laporan.ts';
import { rupiah, tanggalPendek } from './format.ts';
import { tanggalWib } from '../waktu.ts';

// Pengguna pembukuan (peran per nomor) dan ringkasan profil usaha. Satu usaha
// hanya punya satu pemilik; pemilik menambah admin/akuntan/karyawan lewat tool.
// Nomor yang tidak terdaftar tidak mendapat tool pembukuan sama sekali.

export type PeranBuku = 'pemilik' | 'admin' | 'akuntan' | 'karyawan';

export const PERAN_DAPAT_DITAMBAH: PeranBuku[] = ['admin', 'akuntan', 'karyawan'];

export type Pengguna = {
	usaha_id: number;
	jid: string;
	nama: string | null;
	peran: PeranBuku;
	aktif: number;
	terverifikasi: number;
	dibuat: string;
};

// Nomor Indonesia: "0812...", "62812...", "+62 812-...", atau JID penuh.
// Semua dinormalkan ke 62... tanpa tanda baca. Nomor asing (bukan 62) ditolak
// supaya slip/laporan tidak dikirim ke orang yang salah.
export function normalisasiNomor(teks: string): { jid: string; nomor: string } {
	const isi = teks.trim();
	if (!isi) throw new BukuError('nomor_tidak_valid', 'Nomor WhatsApp wajib diisi.');

	const lokal = isi.includes('@') ? (isi.split('@')[0] ?? '') : isi;
	const angka = lokal.replace(/\D/g, '');
	let nomor = angka;
	if (nomor.startsWith('0')) nomor = `62${nomor.slice(1)}`;
	else if (nomor.startsWith('8')) nomor = `62${nomor}`;

	if (!/^62\d{8,13}$/.test(nomor)) {
		throw new BukuError(
			'nomor_tidak_valid',
			`Nomor "${isi}" tidak dikenali. Pakai nomor WhatsApp Indonesia, misalnya 08123456789 atau 628123456789.`,
		);
	}
	return { nomor, jid: `${nomor}@s.whatsapp.net` };
}

// Masker nomor untuk keluaran yang tidak perlu nomor penuh (mis. daftar
// pengguna di laporan). Nomor yang baru ditambahkan tetap dikembalikan utuh ke
// pemilik yang menambahkannya.
export function samarkanNomor(jid: string): string {
	const nomor = jid.split('@')[0] ?? jid;
	if (nomor.length <= 7) return nomor;
	return `${nomor.slice(0, 4)}****${nomor.slice(-3)}`;
}

export type HasilTambahPengguna = {
	jid: string;
	nomor: string;
	nama: string;
	peran: PeranBuku;
	sudah_ada: boolean;
	teks: string;
};

export function tambahPengguna(
	usahaId: number,
	oleh: string,
	masukan: { nomor: string; nama?: string; peran: PeranBuku },
): HasilTambahPengguna {
	const { jid, nomor } = normalisasiNomor(masukan.nomor);
	const peran = masukan.peran;

	if (peran === 'pemilik') {
		throw new BukuError(
			'peran_tidak_diizinkan',
			'Peran pemilik tidak bisa ditambahkan. Satu usaha hanya punya satu pemilik.',
		);
	}
	if (!PERAN_DAPAT_DITAMBAH.includes(peran)) {
		throw new BukuError(
			'peran_tidak_diizinkan',
			`Peran "${peran}" tidak dikenal. Pilihan: ${PERAN_DAPAT_DITAMBAH.join(', ')}.`,
		);
	}

	const usaha = ambilUsaha(usahaId);
	if (!usaha) throw new BukuError('usaha_tidak_ada', 'Usaha tidak ditemukan.');
	if (usaha.pemilik_jid === jid) {
		throw new BukuError('sudah_pemilik', 'Nomor itu sudah menjadi pemilik usaha ini.');
	}

	const nama = masukan.nama?.trim().slice(0, 80) || null;
	const k = koneksiBuku();
	const lama = k
		.prepare('SELECT * FROM pengguna WHERE usaha_id = ? AND jid = ?')
		.get(usahaId, jid) as Pengguna | undefined;

	return denganTransaksi(() => {
		if (lama) {
			k.prepare('UPDATE pengguna SET nama = COALESCE(?, nama), peran = ?, aktif = 1 WHERE usaha_id = ? AND jid = ?').run(
				nama,
				peran,
				usahaId,
				jid,
			);
		} else {
			k.prepare(
				`INSERT INTO pengguna (usaha_id, jid, nama, peran, aktif, terverifikasi, dibuat)
				 VALUES (?, ?, ?, ?, 1, 0, ?)`,
			).run(usahaId, jid, nama, peran, waktuIso());
		}

		catatAudit({
			usaha_id: usahaId,
			jid: oleh,
			aksi: lama ? 'pengguna:ubah' : 'pengguna:tambah',
			entitas: 'pengguna',
			entitas_id: jid,
			data: {
				sebelum: lama ? { nama: lama.nama, peran: lama.peran, aktif: lama.aktif } : null,
				sesudah: { nama, peran, aktif: 1 },
			},
		});

		return {
			jid,
			nomor,
			nama: nama ?? '',
			peran,
			sudah_ada: Boolean(lama),
			teks: lama
				? `Akses ${nomor} diperbarui menjadi ${peran}${nama ? ` (${nama})` : ''}.`
				: `${nomor} sekarang terdaftar sebagai ${peran}${nama ? ` (${nama})` : ''}.`,
		};
	});
}

export function daftarPengguna(usahaId: number): Pengguna[] {
	return koneksiBuku()
		.prepare('SELECT * FROM pengguna WHERE usaha_id = ? ORDER BY dibuat ASC, jid ASC')
		.all(usahaId) as Pengguna[];
}

// ---------------------------------------------------------------------------
// Profil usaha + status setup
// ---------------------------------------------------------------------------

export type HasilLihatUsaha = {
	nama: string;
	jenis_usaha: string;
	pkp: boolean;
	npwp: string | null;
	zona: string;
	tahun_buku_mulai: string;
	peran: string;
	kas_default: string;
	jumlah_akun: number;
	jumlah_kategori: number;
	jumlah_jurnal: number;
	jumlah_pengguna: number;
	saldo_kas: number;
	per_akun_kas: Array<{ nama: string; saldo: number }>;
	jadwal_aktif: number;
	teks: string;
};

function angkaSatu(kueri: string, ...args: Array<string | number>): number {
	const baris = koneksiBuku().prepare(kueri).get(...args) as { n?: number } | undefined;
	return Number(baris?.n ?? 0);
}

export function lihatUsaha(pengguna: KonteksPengguna): HasilLihatUsaha {
	const u = pengguna.usaha;
	const kas = saldoKas(u.id, tanggalWib());
	const pengaturanKas = koneksiBuku()
		.prepare("SELECT nilai FROM pengaturan WHERE usaha_id = ? AND kunci = 'kas_default'")
		.get(u.id) as { nilai?: string } | undefined;
	const jumlahAkun = angkaSatu('SELECT COUNT(*) AS n FROM akun WHERE usaha_id = ? AND aktif = 1', u.id);
	const jumlahKategori = angkaSatu(
		'SELECT COUNT(*) AS n FROM kategori WHERE usaha_id = ? AND aktif = 1',
		u.id,
	);
	const jumlahJurnal = angkaSatu(
		"SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ? AND status = 'final'",
		u.id,
	);
	const jumlahPengguna = angkaSatu('SELECT COUNT(*) AS n FROM pengguna WHERE usaha_id = ? AND aktif = 1', u.id);
	const jadwalAktif = angkaSatu('SELECT COUNT(*) AS n FROM jadwal_buku WHERE usaha_id = ? AND aktif = 1', u.id);

	const teks = [
		`Usaha "${u.nama}"`,
		`Jenis: ${u.jenis_usaha}; ${u.pkp ? 'PKP' : 'bukan PKP'}${u.npwp ? `; NPWP ${u.npwp}` : ''}`,
		`Peran nomor ini: ${pengguna.peran}`,
		`Akun aktif: ${jumlahAkun}; kategori: ${jumlahKategori}; jurnal: ${jumlahJurnal}`,
		`Pengguna terdaftar: ${jumlahPengguna}; jadwal aktif: ${jadwalAktif}`,
		`Kas default: ${pengaturanKas?.nilai ?? '-'}`,
		`Saldo kas sekarang: ${rupiah(kas.total)}`,
		...kas.per_akun.map((a) => `- ${a.nama}: ${rupiah(a.saldo)}`),
	].join('\n');

	return {
		nama: u.nama,
		jenis_usaha: u.jenis_usaha,
		pkp: Boolean(u.pkp),
		npwp: u.npwp,
		zona: u.zona,
		tahun_buku_mulai: u.tahun_buku_mulai,
		peran: pengguna.peran,
		kas_default: pengaturanKas?.nilai ?? '',
		jumlah_akun: jumlahAkun,
		jumlah_kategori: jumlahKategori,
		jumlah_jurnal: jumlahJurnal,
		jumlah_pengguna: jumlahPengguna,
		saldo_kas: kas.total,
		per_akun_kas: kas.per_akun.map((a) => ({ nama: a.nama, saldo: a.saldo })),
		jadwal_aktif: jadwalAktif,
		teks,
	};
}

export type ItemSetup = {
	kode: string;
	label: string;
	selesai: boolean;
	saran?: string;
};

export type HasilStatusSetup = {
	lengkap: boolean;
	wajib: ItemSetup[];
	disarankan: ItemSetup[];
	teks: string;
};

export function statusSetup(usahaId: number): HasilStatusSetup {
	const u = ambilUsaha(usahaId);
	if (!u) throw new BukuError('usaha_tidak_ada', 'Usaha tidak ditemukan.');

	const kasDefaultKode = koneksiBuku()
		.prepare("SELECT nilai FROM pengaturan WHERE usaha_id = ? AND kunci = 'kas_default'")
		.get(usahaId) as { nilai?: string } | undefined;
	const akunKas = koneksiBuku()
		.prepare('SELECT kode, nama FROM akun WHERE usaha_id = ? AND is_kas = 1 AND aktif = 1')
		.all(usahaId) as Array<{ kode: string; nama: string }>;

	const jumlahKategori = angkaSatu(
		'SELECT COUNT(*) AS n FROM kategori WHERE usaha_id = ? AND aktif = 1',
		usahaId,
	);
	const jumlahJurnal = angkaSatu(
		"SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ? AND status = 'final'",
		usahaId,
	);
	const saldoAwal = koneksiBuku()
		.prepare(
			"SELECT nomor FROM jurnal WHERE usaha_id = ? AND kunci_unik = 'saldo_awal' LIMIT 1",
		)
		.get(usahaId) as { nomor?: string } | undefined;
	const jumlahPengguna = angkaSatu(
		'SELECT COUNT(*) AS n FROM pengguna WHERE usaha_id = ? AND aktif = 1',
		usahaId,
	);
	const jumlahPeriodeTutup = angkaSatu(
		"SELECT COUNT(*) AS n FROM periode WHERE usaha_id = ? AND status = 'tertutup'",
		usahaId,
	);
	const jadwalAktif = angkaSatu('SELECT COUNT(*) AS n FROM jadwal_buku WHERE usaha_id = ? AND aktif = 1', usahaId);

	const wajib: ItemSetup[] = [
		{
			kode: 'usaha',
			label: 'Profil usaha sudah dibuat',
			selesai: true,
		},
		{
			kode: 'kas',
			label: 'Akun kas/bank tersedia',
			selesai: akunKas.length > 0 && Boolean(kasDefaultKode?.nilai),
			saran: akunKas.length === 0 ? 'Belum ada akun kas. Seed COA mungkin belum jalan.' : undefined,
		},
		{
			kode: 'kategori',
			label: 'Kategori pemasukan/pengeluaran tersedia',
			selesai: jumlahKategori > 0,
		},
		{
			kode: 'saldo_awal',
			label: 'Saldo awal atau transaksi pertama sudah dicatat',
			selesai: Boolean(saldoAwal?.nomor) || jumlahJurnal > 0,
			saran:
				Boolean(saldoAwal?.nomor) || jumlahJurnal > 0
					? undefined
					: 'Tanyakan berapa uang di kas/bank sekarang, lalu catat sebagai saldo awal.',
		},
	];

	const disarankan: ItemSetup[] = [
		{
			kode: 'pengguna_lain',
			label: 'Ada admin/akuntan yang membantu',
			selesai: jumlahPengguna > 1,
			saran: jumlahPengguna > 1 ? undefined : 'Pemilik bisa menambah admin atau akuntan dengan tambah_pengguna.',
		},
		{
			kode: 'periode',
			label: 'Bulan lalu sudah ditutup',
			selesai: jumlahPeriodeTutup > 0,
			saran: jumlahPeriodeTutup > 0 ? undefined : 'Setelah pembukuan sebulan lengkap, tutup bukunya dengan tutup_buku.',
		},
		{
			kode: 'jadwal',
			label: 'Rekap harian otomatis aktif',
			selesai: jadwalAktif > 0,
			saran: jadwalAktif > 0 ? undefined : 'Nyalakan rekap harian 20:00 dengan jadwalkan_laporan.',
		},
	];

	const lengkap = wajib.every((i) => i.selesai);
	const tanda = (i: ItemSetup) => `${i.selesai ? '[x]' : '[ ]'} ${i.label}${i.saran ? ` — ${i.saran}` : ''}`;

	const teks = [
		`Status setup usaha "${u.nama}" (${lengkap ? 'lengkap' : 'belum lengkap'})`,
		'',
		'Wajib:',
		...wajib.map(tanda),
		'',
		'Disarankan:',
		...disarankan.map(tanda),
	].join('\n');

	return { lengkap, wajib, disarankan, teks };
}

// Dipakai tool status_setup: ringkasan jurnal terakhir supaya model bisa
// menyebut aktivitas terakhir tanpa mengarang tanggal.
export function aktivitasTerakhir(usahaId: number): string | undefined {
	const baris = koneksiBuku()
		.prepare(
			"SELECT nomor, tanggal FROM jurnal WHERE usaha_id = ? AND status = 'final' ORDER BY tanggal DESC, id DESC LIMIT 1",
		)
		.get(usahaId) as { nomor?: string; tanggal?: string } | undefined;
	if (!baris?.nomor || !baris.tanggal) return undefined;
	return `${baris.nomor} pada ${tanggalPendek(baris.tanggal)}`;
}
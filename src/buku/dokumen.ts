import type {
	HasilArusKas,
	HasilBukuBesar,
	HasilDaftarJurnal,
	HasilLabaRugi,
	HasilNeraca,
	HasilRekapHarian,
	HasilRekapPeriode,
	HasilRincianJurnal,
	HasilRiwayatTransaksi,
} from './laporan.ts';
import {
	akhirBulan,
	angka,
	bulanPanjang,
	periodeTeks,
	rupiah,
	tanggalPanjang,
	tanggalPendek,
	terbilangRupiah,
} from './format.ts';
import type { HasilRekapGaji } from './gaji.ts';
import { tanggalWib } from '../waktu.ts';

// Satu struktur dokumen untuk semua format. Angka di sini berasal dari fungsi
// laporan yang sama dengan balasan chat, jadi PNG/PDF/XLSX/CSV tidak pernah
// menghitung ulang. Renderer hanya menggambar; tidak ada logika akuntansi.

export type KolomDok = {
	label: string;
	lebar?: number;
	rata?: 'kiri' | 'kanan';
	jenis?: 'teks' | 'angka';
};

export type TabelDok = {
	judul: string;
	kolom: KolomDok[];
	baris: Array<Array<string | number>>;
	catatan?: string;
};

export type RingkasanDok = {
	label: string;
	nilai: string;
	angka?: number;
};

export type Dokumen = {
	jenis: string;
	judul: string;
	usaha: string;
	periode: string;
	dibuat: string;
	ringkasan: RingkasanDok[];
	tabel: TabelDok[];
	catatan: string[];
	namaBerkas: string;
};

// Nama berkas ASCII-safe: tanpa spasi, tanpa karakter path. Dipakai juga oleh
// ZIP (harus '/' sebagai pemisah) dan WhatsApp (nama file tidak boleh aneh).
export function slugBerkas(teks: string, batas = 40): string {
	const bersih = teks
		.normalize('NFKD')
		.replace(/[^\x20-\x7E]/g, '')
		.replace(/[^A-Za-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	return (bersih || 'usaha').slice(0, batas);
}

const JUDUL_BERKAS: Record<string, string> = {
	rekap_harian: 'Rekap-Harian',
	rekap_periode: 'Rekap-Periode',
	laba_rugi: 'Laba-Rugi',
	neraca: 'Neraca',
	arus_kas: 'Arus-Kas',
	buku_besar: 'Buku-Besar',
	daftar_jurnal: 'Daftar-Jurnal',
	rincian_jurnal: 'Rincian-Jurnal',
	rekap_gaji: 'Rekap-Gaji',
	riwayat: 'Riwayat-Transaksi',
	lengkap: 'Rekap',
};

export function periodeBerkas(jenis: string, dari: string, sampai: string, tanggal?: string): string {
	if (jenis === 'rekap_harian' || jenis === 'neraca') return tanggal ?? dari;
	if (dari.slice(0, 7) === sampai.slice(0, 7) && dari.endsWith('-01')) {
		const akhir = new Date(Date.UTC(Number(sampai.slice(0, 4)), Number(sampai.slice(5, 7)), 0)).getUTCDate();
		if (Number(sampai.slice(8, 10)) === akhir) return dari.slice(0, 7);
	}
	// Satu hari: dua tanggal yang sama hanya membuat nama berkas panjang.
	if (dari === sampai) return dari;
	return `${dari}_${sampai}`;
}

function stempelBerkas(d = new Date()): string {
	const bagian = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Asia/Jakarta',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	})
		.formatToParts(d)
		.reduce<Record<string, string>>((akumulasi, b) => {
			akumulasi[b.type] = b.value;
			return akumulasi;
		}, {});
	return `${bagian.year}${bagian.month}${bagian.day}-${bagian.hour}${bagian.minute}`;
}

function jamBerkas(d = new Date()): string {
	const stempel = stempelBerkas(d);
	return `${stempel.slice(-4, -2)}:${stempel.slice(-2)}`;
}

function dasar(opsi: {
	jenis: string;
	judul: string;
	usaha: string;
	periode: string;
	ringkasan: RingkasanDok[];
	tabel: TabelDok[];
	catatan?: string[];
	dari: string;
	sampai: string;
	tanggal?: string;
}): Dokumen {
	const periode = periodeBerkas(opsi.jenis, opsi.dari, opsi.sampai, opsi.tanggal);
	return {
		jenis: opsi.jenis,
		judul: opsi.judul,
		usaha: opsi.usaha,
		periode: opsi.periode,
		dibuat: `${tanggalPanjang(tanggalWib())} ${jamBerkas()} WIB`,
		ringkasan: opsi.ringkasan,
		tabel: opsi.tabel,
		catatan: opsi.catatan ?? [],
		namaBerkas: `${JUDUL_BERKAS[opsi.jenis] ?? 'Laporan'}_${periode}_${slugBerkas(opsi.usaha)}`,
	};
}

// Tabel riwayat penuh untuk berkas ekspor.
//
// Dipasang di SETIAP ekspor laporan (rekap harian, rekap periode, laba rugi,
// neraca, arus kas), bukan hanya rekap. Alasannya dari kejadian nyata
// 2026-12-14: user membuka XLSX rekap harian, melihat tiga baris, dan panik
// mengira seluruh datanya hilang. Laporan tetap menjawab pertanyaannya, tetapi
// berkasnya sekarang selalu memuat seluruh catatan supaya bisa diperiksa ulang.
export function tabelRiwayatPenuh(namaUsaha: string, h: HasilRiwayatTransaksi): TabelDok {
	const baris = h.transaksi.map((t) => [
		t.nomor,
		tanggalPendek(t.tanggal),
		t.jenis,
		t.keterangan,
		t.jumlah,
		t.akun_kas.join(', ') || '-',
		t.lawan.join(', ') || '-',
		...(t.dibalik_oleh ? [`dibalik ${t.dibalik_oleh}`] : t.dikoreksi_oleh ? [`dikoreksi ${t.dikoreksi_oleh}`] : ['']),
	]);

	return {
		judul: `Seluruh Transaksi — ${namaUsaha}`,
		kolom: [
			{ label: 'Nomor', lebar: 1.2 },
			{ label: 'Tanggal' },
			{ label: 'Jenis' },
			{ label: 'Keterangan', lebar: 2.4 },
			{ label: 'Nilai', rata: 'kanan', jenis: 'angka' },
			{ label: 'Kas/Bank', lebar: 1.2 },
			{ label: 'Lawan', lebar: 1.8 },
			{ label: 'Status', lebar: 1.2 },
		],
		baris,
		catatan:
			h.jumlah === 0
				? 'Belum ada transaksi yang tercatat di buku ini.'
				: h.dipotong
					? `Ditampilkan ${h.transaksi.length} dari ${h.jumlah} transaksi (batas ${h.batas}). Sisanya bisa dilihat lewat laporan Daftar Jurnal dengan periode lebih sempit.`
					: undefined,
	};
}

// ---------------------------------------------------------------------------
// Builder per jenis laporan
// ---------------------------------------------------------------------------

export function dokumenRekapHarian(namaUsaha: string, h: HasilRekapHarian): Dokumen {
	return dasar({
		jenis: 'rekap_harian',
		judul: 'Rekap Harian',
		usaha: namaUsaha,
		periode: tanggalPanjang(h.tanggal),
		ringkasan: [
			{ label: 'Masuk', nilai: rupiah(h.masuk), angka: h.masuk },
			{ label: 'Keluar', nilai: rupiah(h.keluar), angka: h.keluar },
			{ label: 'Sisa kas', nilai: rupiah(h.sisa), angka: h.sisa },
			{ label: 'Transaksi', nilai: String(h.jumlah_transaksi), angka: h.jumlah_transaksi },
			...(h.pengeluaran_terbesar
				? [
						{
							label: 'Pengeluaran terbesar',
							nilai: `${h.pengeluaran_terbesar.nama} ${rupiah(h.pengeluaran_terbesar.jumlah)}`,
							angka: h.pengeluaran_terbesar.jumlah,
						},
					]
				: []),
		],
		tabel: [
			{
				judul: 'Transaksi',
				kolom: [
					{ label: 'Nomor' },
					{ label: 'Tanggal' },
					{ label: 'Arah' },
					{ label: 'Nominal', rata: 'kanan', jenis: 'angka' },
					{ label: 'Kas/Bank' },
					{ label: 'Keterangan', lebar: 2 },
				],
				baris: h.daftar.map((d) => [
					d.nomor,
					tanggalPendek(h.tanggal),
					d.arah,
					d.nominal,
					d.akun_kas.join(', ') || '-',
					d.keterangan,
				]),
				catatan: h.daftar.length === 0 ? 'Belum ada transaksi kas pada hari ini.' : undefined,
			},
		],
		dari: h.tanggal,
		sampai: h.tanggal,
		tanggal: h.tanggal,
	});
}

export function dokumenRekapPeriode(namaUsaha: string, h: HasilRekapPeriode): Dokumen {
	return dasar({
		jenis: 'rekap_periode',
		judul: 'Rekap Periode',
		usaha: namaUsaha,
		periode: periodeTeks(h.dari, h.sampai),
		ringkasan: [
			{ label: 'Masuk', nilai: rupiah(h.masuk), angka: h.masuk },
			{ label: 'Keluar', nilai: rupiah(h.keluar), angka: h.keluar },
			{ label: 'Neto', nilai: rupiah(h.neto), angka: h.neto },
			{ label: 'Sisa kas', nilai: rupiah(h.sisa), angka: h.sisa },
			{ label: 'Transaksi', nilai: String(h.jumlah_transaksi), angka: h.jumlah_transaksi },
		],
		tabel: [
			{
				judul: 'Pendapatan per akun',
				kolom: [
					{ label: 'Kode' },
					{ label: 'Akun', lebar: 2 },
					{ label: 'Jumlah', rata: 'kanan', jenis: 'angka' },
				],
				baris: h.pendapatan.map((x) => [x.kode, x.nama, x.jumlah]),
				catatan: h.pendapatan.length === 0 ? 'Tidak ada pendapatan pada periode ini.' : undefined,
			},
			{
				judul: 'Beban dan HPP per akun',
				kolom: [
					{ label: 'Kode' },
					{ label: 'Akun', lebar: 2 },
					{ label: 'Jumlah', rata: 'kanan', jenis: 'angka' },
				],
				baris: h.beban.map((x) => [x.kode, x.nama, x.jumlah]),
				catatan: h.beban.length === 0 ? 'Tidak ada beban pada periode ini.' : undefined,
			},
		],
		dari: h.dari,
		sampai: h.sampai,
	});
}

export function dokumenLabaRugi(namaUsaha: string, h: HasilLabaRugi): Dokumen {
	return dasar({
		jenis: 'laba_rugi',
		judul: 'Laba Rugi',
		usaha: namaUsaha,
		periode: periodeTeks(h.dari, h.sampai),
		ringkasan: [
			{ label: 'Pendapatan', nilai: rupiah(h.pendapatan), angka: h.pendapatan },
			{ label: 'HPP', nilai: rupiah(h.hpp), angka: h.hpp },
			{ label: 'Laba kotor', nilai: rupiah(h.laba_kotor), angka: h.laba_kotor },
			{ label: 'Beban', nilai: rupiah(h.beban), angka: h.beban },
			{ label: 'Laba operasi', nilai: rupiah(h.laba_operasi), angka: h.laba_operasi },
			{ label: 'Laba bersih', nilai: rupiah(h.laba_bersih), angka: h.laba_bersih },
		],
		tabel: [
			{
				judul: 'Pendapatan',
				kolom: [
					{ label: 'Kode' },
					{ label: 'Akun', lebar: 2 },
					{ label: 'Jumlah', rata: 'kanan', jenis: 'angka' },
				],
				baris: [...h.pendapatan_akun.map((x) => [x.kode, x.nama, x.jumlah]), ['', 'Total pendapatan', h.pendapatan]],
			},
			{
				judul: 'Harga Pokok Penjualan',
				kolom: [
					{ label: 'Kode' },
					{ label: 'Akun', lebar: 2 },
					{ label: 'Jumlah', rata: 'kanan', jenis: 'angka' },
				],
				baris: h.hpp_akun.map((x) => [x.kode, x.nama, x.jumlah]),
				catatan: h.hpp_akun.length === 0 ? 'Tidak ada HPP pada periode ini.' : undefined,
			},
			{
				judul: 'Beban',
				kolom: [
					{ label: 'Kode' },
					{ label: 'Akun', lebar: 2 },
					{ label: 'Jumlah', rata: 'kanan', jenis: 'angka' },
				],
				baris: [...h.beban_akun.map((x) => [x.kode, x.nama, x.jumlah]), ['', 'Total beban', h.beban]],
			},
		],
		catatan: [
			...(h.ada_data ? [] : ['Belum ada transaksi pada periode ini.']),
			`Laba bersih: ${terbilangRupiah(h.laba_bersih)}.`,
		],
		dari: h.dari,
		sampai: h.sampai,
	});
}

export function dokumenNeraca(namaUsaha: string, h: HasilNeraca): Dokumen {
	return dasar({
		jenis: 'neraca',
		judul: 'Neraca',
		usaha: namaUsaha,
		periode: `Per ${tanggalPanjang(h.tanggal)}`,
		ringkasan: [
			{ label: 'Total aset', nilai: rupiah(h.total_aset), angka: h.total_aset },
			{ label: 'Total liabilitas', nilai: rupiah(h.total_liabilitas), angka: h.total_liabilitas },
			{ label: 'Total ekuitas', nilai: rupiah(h.total_ekuitas), angka: h.total_ekuitas },
			{
				label: 'Seimbang',
				nilai: h.balance ? 'ya' : `tidak (selisih ${rupiah(h.selisih)})`,
			},
		],
		tabel: [
			{
				judul: 'Aset Lancar',
				kolom: [
					{ label: 'Kode' },
					{ label: 'Akun', lebar: 2 },
					{ label: 'Jumlah', rata: 'kanan', jenis: 'angka' },
				],
				baris: [
					...h.aset_lancar.map((x) => [x.kode, x.nama, x.jumlah]),
					['', 'Total aset lancar', h.aset_lancar.reduce((n, x) => n + x.jumlah, 0)],
				],
			},
			{
				judul: 'Aset Tetap',
				kolom: [
					{ label: 'Kode' },
					{ label: 'Akun', lebar: 2 },
					{ label: 'Jumlah', rata: 'kanan', jenis: 'angka' },
				],
				baris: [
					...h.aset_tetap.map((x) => [x.kode, x.nama, x.jumlah]),
					['', 'Total aset tetap', h.aset_tetap.reduce((n, x) => n + x.jumlah, 0)],
				],
				catatan: h.aset_tetap.length === 0 ? 'Belum ada aset tetap.' : undefined,
			},
			{
				judul: 'Liabilitas',
				kolom: [
					{ label: 'Kode' },
					{ label: 'Akun', lebar: 2 },
					{ label: 'Jumlah', rata: 'kanan', jenis: 'angka' },
				],
				baris: [
					...h.liabilitas.map((x) => [x.kode, x.nama, x.jumlah]),
					['', 'Total liabilitas', h.total_liabilitas],
				],
				catatan: h.liabilitas.length === 0 ? 'Tidak ada liabilitas.' : undefined,
			},
			{
				judul: 'Ekuitas',
				kolom: [
					{ label: 'Kode' },
					{ label: 'Akun', lebar: 2 },
					{ label: 'Jumlah', rata: 'kanan', jenis: 'angka' },
				],
				baris: [
					...h.ekuitas.map((x) => [x.kode, x.nama, x.jumlah]),
					['', 'Laba berjalan (belum ditutup)', h.laba_berjalan],
					['', 'Total ekuitas', h.total_ekuitas],
				],
			},
		],
		catatan: h.balance
			? [`Total aset = liabilitas + ekuitas = ${rupiah(h.total_aset)}.`]
			: [`Neraca tidak seimbang, selisih ${rupiah(h.selisih)}.`],
		dari: h.tanggal,
		sampai: h.tanggal,
		tanggal: h.tanggal,
	});
}

export function dokumenArusKas(namaUsaha: string, h: HasilArusKas): Dokumen {
	const baris: Array<Array<string | number>> = [
		['Operasi', h.operasi.masuk, h.operasi.keluar, h.operasi.neto],
		['Investasi', h.investasi.masuk, h.investasi.keluar, h.investasi.neto],
		['Pendanaan', h.pendanaan.masuk, h.pendanaan.keluar, h.pendanaan.neto],
		['Total', h.masuk, h.keluar, h.neto],
	];
	return dasar({
		jenis: 'arus_kas',
		judul: 'Arus Kas',
		usaha: namaUsaha,
		periode: periodeTeks(h.dari, h.sampai),
		ringkasan: [
			{ label: 'Saldo awal', nilai: rupiah(h.saldo_awal), angka: h.saldo_awal },
			{ label: 'Kenaikan kas', nilai: rupiah(h.neto), angka: h.neto },
			{ label: 'Saldo akhir', nilai: rupiah(h.saldo_akhir), angka: h.saldo_akhir },
		],
		tabel: [
			{
				judul: 'Arus Kas per Kategori',
				kolom: [
					{ label: 'Kategori', lebar: 2 },
					{ label: 'Masuk', rata: 'kanan', jenis: 'angka' },
					{ label: 'Keluar', rata: 'kanan', jenis: 'angka' },
					{ label: 'Neto', rata: 'kanan', jenis: 'angka' },
				],
				baris,
			},
		],
		catatan:
			h.selisih === 0
				? [`Saldo akhir cocok dengan buku kas: ${rupiah(h.saldo_akhir)}.`]
				: [`Ada selisih pemeriksaan ${rupiah(h.selisih)}.`],
		dari: h.dari,
		sampai: h.sampai,
	});
}

export function dokumenBukuBesar(namaUsaha: string, h: HasilBukuBesar): Dokumen {
	return dasar({
		jenis: 'buku_besar',
		judul: `Buku Besar ${h.akun.nama}`,
		usaha: namaUsaha,
		periode: periodeTeks(h.dari, h.sampai),
		ringkasan: [
			{ label: 'Saldo awal', nilai: rupiah(h.saldo_awal), angka: h.saldo_awal },
			{ label: 'Total debit', nilai: rupiah(h.total_debit), angka: h.total_debit },
			{ label: 'Total kredit', nilai: rupiah(h.total_kredit), angka: h.total_kredit },
			{ label: 'Saldo akhir', nilai: rupiah(h.saldo_akhir), angka: h.saldo_akhir },
		],
		tabel: [
			{
				judul: `${h.akun.nama} (${h.akun.kode})`,
				kolom: [
					{ label: 'Nomor' },
					{ label: 'Tanggal' },
					{ label: 'Keterangan', lebar: 2 },
					{ label: 'Debit', rata: 'kanan', jenis: 'angka' },
					{ label: 'Kredit', rata: 'kanan', jenis: 'angka' },
					{ label: 'Saldo', rata: 'kanan', jenis: 'angka' },
				],
				baris: h.mutasi.map((m) => [
					m.nomor,
					tanggalPendek(m.tanggal),
					m.keterangan,
					m.debit,
					m.kredit,
					m.saldo,
				]),
				catatan: h.mutasi.length === 0 ? 'Tidak ada mutasi pada periode ini.' : undefined,
			},
		],
		catatan: h.dipotong ? ['Daftar dipotong; lihat file untuk seluruh mutasi.'] : [],
		dari: h.dari,
		sampai: h.sampai,
	});
}

export function dokumenDaftarJurnal(namaUsaha: string, h: HasilDaftarJurnal): Dokumen {
	// Total memakai `nilai` (uang yang berpindah), bukan `total` (SUM debit):
	// jurnal penjualan ber-HPP punya empat baris sehingga SUM debit = omzet +
	// HPP dan akan menghitung omzet dua kali.
	const totalNilai = h.jurnal.reduce((n, j) => n + j.nilai, 0);

	// Kolom Status hanya dipasang kalau memang ada jurnal yang dibalik atau
	// dikoreksi. Kalau tidak ada, kolom kosong sepanjang tabel hanya memakan
	// lebar yang dibutuhkan Keterangan.
	const perluStatus = h.jurnal.some((j) => j.dibalik_oleh || j.dikoreksi_oleh);
	const statusDari = (j: HasilDaftarJurnal['jurnal'][number]): string =>
		j.dibalik_oleh
			? `dibalik ${j.dibalik_oleh}`
			: j.dikoreksi_oleh
				? `dikoreksi ${j.dikoreksi_oleh}`
				: '';

	// Akun lawan dipendekkan: jurnal penjualan ber-HPP punya tiga akun lawan
	// (Penjualan, HPP, Persediaan) dan di PDF kolomnya sempit, sehingga satu
	// baris bisa jadi empat baris teks. Dua nama pertama sudah cukup untuk
	// mengenali transaksinya; rincian lengkap ada di tabel Rincian.
	const lawanRingkas = (lawan: string[]): string => {
		if (lawan.length === 0) return '-';
		if (lawan.length <= 2) return lawan.join(', ');
		return `${lawan.slice(0, 2).join(', ')} +${lawan.length - 2}`;
	};

	return dasar({
		jenis: 'daftar_jurnal',
		judul: 'Daftar Jurnal',
		usaha: namaUsaha,
		periode: periodeTeks(h.dari, h.sampai),
		ringkasan: [
			{ label: 'Jumlah jurnal', nilai: String(h.jumlah_total), angka: h.jumlah_total },
			{ label: 'Total nilai', nilai: rupiah(totalNilai), angka: totalNilai },
			// Baris "ditampilkan" hanya berguna kalau daftarnya memang dipotong.
			...(h.jumlah < h.jumlah_total
				? [{ label: 'Jurnal ditampilkan', nilai: String(h.jumlah), angka: h.jumlah }]
				: []),
		],
		tabel: [
			{
				judul: 'Jurnal',
				kolom: [
					{ label: 'Nomor', lebar: 1.4 },
					{ label: 'Tanggal' },
					{ label: 'Jenis' },
					{ label: 'Keterangan', lebar: 2.4 },
					{ label: 'Kas/Bank', lebar: 1.2 },
					{ label: 'Akun lawan', lebar: 1.6 },
					{ label: 'Nilai', rata: 'kanan', jenis: 'angka' },
					...(perluStatus ? [{ label: 'Status' }] : []),
				],
				baris: [...h.jurnal]
					.sort((a, b) => (a.tanggal === b.tanggal ? a.nomor.localeCompare(b.nomor) : a.tanggal.localeCompare(b.tanggal)))
					.map((j) => [
						j.nomor,
						tanggalPendek(j.tanggal),
						j.jenis,
						j.keterangan,
						j.akun_kas.join(', ') || '-',
						lawanRingkas(j.lawan),
						j.nilai,
						...(perluStatus ? [statusDari(j)] : []),
					]),
				catatan: h.jurnal.length === 0 ? 'Belum ada jurnal pada periode ini.' : undefined,
			},
		],
		catatan: h.dipotong ? [`Ditampilkan ${h.jumlah} dari ${h.jumlah_total} jurnal.`] : [],
		dari: h.dari,
		sampai: h.sampai,
	});
}

// Rincian baris akun untuk satu periode. Satu baris per sisi jurnal (debit atau
// kredit), jadi total kolom debit harus sama dengan total kredit. Ini yang
// membuat file bisa dicocokkan dengan buku besar, bukan hanya ringkasan.
export function dokumenRincianJurnal(namaUsaha: string, h: HasilRincianJurnal): Dokumen {
	const totalDebit = h.baris.reduce((n, b) => n + b.debit, 0);
	const totalKredit = h.baris.reduce((n, b) => n + b.kredit, 0);
	return dasar({
		jenis: 'rincian_jurnal',
		judul: 'Rincian Jurnal',
		usaha: namaUsaha,
		periode: periodeTeks(h.dari, h.sampai),
		ringkasan: [
			{ label: 'Jumlah baris', nilai: String(h.jumlah), angka: h.jumlah },
			{ label: 'Total debit', nilai: rupiah(totalDebit), angka: totalDebit },
			{ label: 'Total kredit', nilai: rupiah(totalKredit), angka: totalKredit },
		],
		tabel: [
			{
				judul: 'Rincian',
				kolom: [
					{ label: 'Tanggal' },
					{ label: 'Nomor', lebar: 1.4 },
					{ label: 'Keterangan', lebar: 2.4 },
					{ label: 'Kode akun' },
					{ label: 'Nama akun', lebar: 1.8 },
					{ label: 'Debit', rata: 'kanan', jenis: 'angka' },
					{ label: 'Kredit', rata: 'kanan', jenis: 'angka' },
				],
				baris: h.baris.map((b) => [
					tanggalPendek(b.tanggal),
					b.nomor,
					b.keterangan,
					b.kode_akun,
					b.nama_akun,
					b.debit,
					b.kredit,
				]),
				catatan: h.baris.length === 0 ? 'Belum ada baris jurnal pada periode ini.' : undefined,
			},
		],
		catatan: [
			'Debit dan kredit selalu seimbang karena berasal dari jurnal yang sama.',
			...(h.dipotong ? ['Rincian dipotong; persempit periode untuk melihat seluruhnya.'] : []),
		],
		dari: h.dari,
		sampai: h.sampai,
	});
}

// Dokumen khusus "Seluruh Transaksi": satu tabel berisi semua catatan buku,
// tanpa ringkasan periode. Dipakai jenis ekspor `riwayat` dan menjadi isi
// berkas ketika user minta "semua data saya" atau "jangan harian".
export function dokumenRiwayat(namaUsaha: string, h: HasilRiwayatTransaksi): Dokumen {
	const totalNilai = h.transaksi.reduce((n, t) => n + t.jumlah, 0);
	return dasar({
		jenis: 'riwayat',
		judul: 'Seluruh Transaksi',
		usaha: namaUsaha,
		periode:
			h.dari && h.sampai ? periodeTeks(h.dari, h.sampai) : 'seluruh catatan',
		ringkasan: [
			{ label: 'Jumlah transaksi', nilai: String(h.jumlah), angka: h.jumlah },
			{ label: 'Baris di berkas', nilai: String(h.transaksi.length), angka: h.transaksi.length },
			{ label: 'Total nilai', nilai: rupiah(totalNilai), angka: totalNilai },
		],
		tabel: [tabelRiwayatPenuh(namaUsaha, h)],
		catatan: [
			'Berkas ini memuat seluruh catatan buku, bukan hanya periode tertentu.',
			...(h.dipotong
				? [`Ditampilkan ${h.transaksi.length} dari ${h.jumlah} transaksi (batas ${h.batas}).`]
				: []),
		],
		dari: h.dari ?? tanggalWib(),
		sampai: h.sampai ?? tanggalWib(),
	});
}

// Dokumen "Rekap Pembukuan": SATU berkas berisi seluruh catatan buku, tanpa
// dipisah per hari/minggu/bulan.
//
// Kenapa terpisah dari dokumenRiwayat: `riwayat` adalah jenis ekspor yang
// dipilih model, sedangkan ini yang dipakai setiap kali pemilik meminta REKAP
// dalam bentuk berkas (XLSX/CSV/ZIP). Latar belakangnya permintaan pemilik
// 2026-12-14 setelah uji HP: "aku minta rekapnya ga terpisah, jadi semua data
// langsung". Dulu rekap harian hanya memuat transaksi hari itu, dan rekap
// periode bahkan tidak memuat daftar transaksi sama sekali — pemilik membuka
// Excel berisi tiga baris dan menyangka datanya hilang.
//
// `ringkasanTambahan`/`tabelTambahan` dipakai pemanggil untuk menaruh angka
// laporan asli (misal total masuk/keluar) di atas tabel, supaya berkas tetap
// menjawab pertanyaan awal tanpa menghilangkan data lain.
export function dokumenPembukuanLengkap(
	namaUsaha: string,
	h: HasilRiwayatTransaksi,
	ringkasanTambahan: RingkasanDok[] = [],
	tabelTambahan: TabelDok[] = [],
	catatanTambahan: string[] = [],
): Dokumen {
	const totalNilai = h.transaksi.reduce((n, t) => n + t.jumlah, 0);
	return dasar({
		jenis: 'lengkap',
		judul: 'Rekap Pembukuan',
		usaha: namaUsaha,
		periode: h.dari && h.sampai ? periodeTeks(h.dari, h.sampai) : 'seluruh catatan',
		ringkasan: [
			{ label: 'Jumlah transaksi', nilai: String(h.jumlah), angka: h.jumlah },
			{ label: 'Baris di berkas', nilai: String(h.transaksi.length), angka: h.transaksi.length },
			{ label: 'Total nilai', nilai: rupiah(totalNilai), angka: totalNilai },
			...ringkasanTambahan,
		],
		// Seluruh transaksi SELALU di depan: itu yang dibuka orang lebih dulu.
		tabel: [tabelRiwayatPenuh(namaUsaha, h), ...tabelTambahan],
		catatan: [
			'Berkas ini memuat seluruh catatan buku, bukan hanya satu hari atau satu periode.',
			...(h.dipotong
				? [`Ditampilkan ${h.transaksi.length} dari ${h.jumlah} transaksi (batas ${h.batas}).`]
				: []),
			...catatanTambahan,
		],
		dari: h.dari ?? tanggalWib(),
		sampai: h.sampai ?? tanggalWib(),
	});
}

// Rekap gaji satu bulan untuk semua karyawan. Angka HANYA dibaca dari
// rekapGaji(): tidak ada hitungan kedua di sini, jadi file selalu sama dengan
// teks rekap_gaji. Bulan yang belum final diberi tanda PRATINJAU di judul.
export function dokumenRekapGaji(namaUsaha: string, h: HasilRekapGaji): Dokumen {
	const baris: Array<Array<string | number>> = h.baris.map((b) => [
		b.nama,
		b.hari_hadir,
		b.hari_alfa,
		b.jam_lembur,
		b.gaji_pokok,
		b.tunjangan,
		b.bruto,
		b.bruto - b.neto,
		b.neto,
	]);
	baris.push([
		'TOTAL',
		'',
		'',
		'',
		'',
		'',
		h.total_bruto,
		h.total_potongan,
		h.total_neto,
	]);

	return dasar({
		jenis: 'rekap_gaji',
		judul: h.final ? 'Rekap Gaji' : 'Rekap Gaji (PRATINJAU)',
		usaha: namaUsaha,
		periode: bulanPanjang(h.periode),
		ringkasan: [
			{ label: 'Jumlah karyawan', nilai: String(h.baris.length), angka: h.baris.length },
			{ label: 'Total bruto', nilai: rupiah(h.total_bruto), angka: h.total_bruto },
			{ label: 'Total potongan', nilai: rupiah(h.total_potongan), angka: h.total_potongan },
			{ label: 'Total neto', nilai: rupiah(h.total_neto), angka: h.total_neto },
		],
		tabel: [
			{
				judul: 'Rekap Gaji',
				kolom: [
					{ label: 'Nama', lebar: 2 },
					{ label: 'Hadir', rata: 'kanan' },
					{ label: 'Alfa', rata: 'kanan' },
					{ label: 'Lembur', rata: 'kanan' },
					{ label: 'Gaji pokok', rata: 'kanan', jenis: 'angka' },
					{ label: 'Tunjangan', rata: 'kanan', jenis: 'angka' },
					{ label: 'Bruto', rata: 'kanan', jenis: 'angka' },
					{ label: 'Potongan', rata: 'kanan', jenis: 'angka' },
					{ label: 'Neto', rata: 'kanan', jenis: 'angka' },
				],
				baris,
				catatan: h.baris.length === 0 ? 'Belum ada karyawan pada periode ini.' : undefined,
			},
		],
		catatan: [
			...(h.final
				? [`Gaji sudah final${h.nomor ? ` (${h.nomor})` : ''}.`]
				: ['Bulan ini belum difinalkan. Angka di atas masih bisa berubah.']),
			'BPJS dan PPh 21 adalah estimasi, bukan hitungan resmi.',
		],
		dari: `${h.periode}-01`,
		sampai: akhirBulan(`${h.periode}-01`),
	});
}

// Ringkasan angka untuk dibandingkan uji: setiap nilai angka di ringkasan.
export function angkaRingkasan(dok: Dokumen): Array<{ label: string; angka: number | undefined }> {
	return dok.ringkasan.map((r) => ({ label: r.label, angka: r.angka }));
}

// "Rp8.500.000" -> "8.500.000" untuk pembanding teks di file.
export function nilaiTanpaRp(nilai: number): string {
	return angka(nilai);
}
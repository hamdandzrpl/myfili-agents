import { koneksiBuku } from './db.ts';
import type { Akun } from './akun.ts';
import { tanggalWib } from '../waktu.ts';
import {
	akhirBulan,
	awalBulan,
	barisTeks,
	catatanSaldoMinus,
	pastikanRentang,
	periodeTeks,
	potongTeks,
	rupiah,
	tanggalPanjang,
	tanggalPendek,
	validasiTanggal,
} from './format.ts';

// Laporan teks. Semua total dihitung di sini, bukan oleh model. Struktur data
// yang dikembalikan sama untuk chat sekarang dan untuk PNG/PDF/XLSX nanti.

// Kalimat penjelas saldo minus sebagai baris teks (dipisah baris kosong).
// Kosong kalau saldo normal.
function catatanMinus(total: number): string[] {
	const catatan = catatanSaldoMinus(total);
	return catatan ? ['', catatan] : [];
}

export type SaldoAkun = Akun & {
	debit: number;
	kredit: number;
	signed: number;
	saldo: number;
};

type OpsiSaldo = { dari?: string; sampai?: string };

export function saldoAkun(usahaId: number, opsi: OpsiSaldo = {}): SaldoAkun[] {
	const syarat: string[] = ['j.usaha_id = ?', "j.status = 'final'"];
	const args: Array<string | number> = [usahaId];
	if (opsi.dari) {
		syarat.push('j.tanggal >= ?');
		args.push(validasiTanggal(opsi.dari));
	}
	if (opsi.sampai) {
		syarat.push('j.tanggal <= ?');
		args.push(validasiTanggal(opsi.sampai));
	}
	args.push(usahaId);

	const baris = koneksiBuku()
		.prepare(
			`SELECT a.*, COALESCE(s.debit, 0) AS debit, COALESCE(s.kredit, 0) AS kredit
			 FROM akun a
			 LEFT JOIN (
			   SELECT b.akun_id, SUM(b.debit) AS debit, SUM(b.kredit) AS kredit
			   FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id
			   WHERE ${syarat.join(' AND ')}
			   GROUP BY b.akun_id
			 ) s ON s.akun_id = a.id
			 WHERE a.usaha_id = ? AND a.aktif = 1
			 ORDER BY a.kode ASC`,
		)
		.all(...args) as Array<Akun & { debit: number; kredit: number }>;

	return baris.map((r) => {
		const debit = Number(r.debit ?? 0);
		const kredit = Number(r.kredit ?? 0);
		const signed = debit - kredit;
		return {
			...r,
			debit,
			kredit,
			signed,
			saldo: r.saldo_normal === 'debit' ? signed : -signed,
		};
	});
}

function jumlahKontribusi(rows: SaldoAkun[], tipe: Akun['tipe']): number {
	return rows.filter((r) => r.tipe === tipe).reduce((n, r) => n + r.signed, 0);
}

function adaTransaksi(usahaId: number, opsi: OpsiSaldo = {}): boolean {
	const syarat: string[] = ['usaha_id = ?', "status = 'final'"];
	const args: Array<string | number> = [usahaId];
	if (opsi.dari) {
		syarat.push('tanggal >= ?');
		args.push(validasiTanggal(opsi.dari));
	}
	if (opsi.sampai) {
		syarat.push('tanggal <= ?');
		args.push(validasiTanggal(opsi.sampai));
	}
	const baris = koneksiBuku()
		.prepare(`SELECT COUNT(*) AS n FROM jurnal WHERE ${syarat.join(' AND ')}`)
		.get(...args) as { n?: number } | undefined;
	return Number(baris?.n ?? 0) > 0;
}

// ---------------------------------------------------------------------------
// Saldo kas
// ---------------------------------------------------------------------------

export type HasilSaldoKas = {
	tanggal: string;
	per_akun: Array<{ kode: string; nama: string; saldo: number }>;
	total: number;
	teks: string;
};

export function saldoKas(usahaId: number, tanggal?: string): HasilSaldoKas {
	const tgl = tanggal ? validasiTanggal(tanggal) : undefined;
	const rows = saldoAkun(usahaId, tgl ? { sampai: tgl } : {}).filter((r) => r.is_kas === 1);
	const perAkun = rows.map((r) => ({ kode: r.kode, nama: r.nama, saldo: r.saldo }));
	const total = perAkun.reduce((n, a) => n + a.saldo, 0);

	const teks = [
		`Saldo kas${tgl ? ` per ${tanggalPanjang(tgl)}` : ' sekarang'}`,
		...perAkun.map((a) => `- ${a.nama}: ${rupiah(a.saldo)}`),
		`Total: ${rupiah(total)}`,
		...catatanMinus(total),
	].join('\n');

	return { tanggal: tgl ?? '', per_akun: perAkun, total, teks };
}

// ---------------------------------------------------------------------------
// Rekap harian
// ---------------------------------------------------------------------------

type JurnalKas = {
	id: number;
	nomor: string;
	jenis: string;
	keterangan: string;
	kas: number;
};

type BarisLawan = {
	jurnal_id: number;
	kode: string;
	nama: string;
	nilai: number;
};

export type HasilRekapHarian = {
	tanggal: string;
	masuk: number;
	keluar: number;
	sisa: number;
	jumlah_transaksi: number;
	pengeluaran_terbesar: { nama: string; jumlah: number } | null;
	daftar: Array<{
		nomor: string;
		jenis: string;
		keterangan: string;
		arah: 'masuk' | 'keluar';
		nominal: number;
		akun_kas: string[];
		lawan: string[];
	}>;
	teks: string;
};

export function rekapHarian(usahaId: number, tanggal: string): HasilRekapHarian {
	const tgl = validasiTanggal(tanggal);

	const jurnal = koneksiBuku()
		.prepare(
			`SELECT j.id, j.nomor, j.jenis, j.keterangan,
			        COALESCE(SUM(CASE WHEN a.is_kas = 1 THEN b.debit - b.kredit ELSE 0 END), 0) AS kas
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal = ?
			 GROUP BY j.id
			 ORDER BY j.id ASC`,
		)
		.all(usahaId, tgl) as JurnalKas[];

	const kasJurnal = jurnal.filter((j) => Number(j.kas) !== 0);
	const masuk = kasJurnal.filter((j) => j.kas > 0).reduce((n, j) => n + j.kas, 0);
	const keluar = kasJurnal.filter((j) => j.kas < 0).reduce((n, j) => n - j.kas, 0);

	const ids = kasJurnal.map((j) => j.id);
	const lawan: BarisLawan[] =
		ids.length > 0
			? (koneksiBuku()
					.prepare(
						`SELECT b.jurnal_id, a.kode, a.nama, (b.debit - b.kredit) AS nilai
						 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
						 WHERE b.jurnal_id IN (${ids.map(() => '?').join(',')}) AND a.is_kas = 0
						 ORDER BY b.id ASC`,
					)
					.all(...ids) as BarisLawan[])
			: [];

	const kas: Array<{ jurnal_id: number; nama: string }> =
		ids.length > 0
			? (koneksiBuku()
					.prepare(
						`SELECT b.jurnal_id, a.nama
						 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
						 WHERE b.jurnal_id IN (${ids.map(() => '?').join(',')}) AND a.is_kas = 1
						 ORDER BY b.id ASC`,
					)
					.all(...ids) as Array<{ jurnal_id: number; nama: string }>)
			: [];

	const hitungPengeluaran = new Map<string, number>();
	const lawanHarian = koneksiBuku()
		.prepare(
			`SELECT a.nama AS nama, SUM(b.debit - b.kredit) AS nilai
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal = ? AND a.is_kas = 0
			 GROUP BY a.id ORDER BY a.id ASC`,
		)
		.all(usahaId, tgl) as Array<{ nama: string; nilai: number }>;
	for (const l of lawanHarian) {
		// Nilai bersih: pembalik otomatis mengurangi pengeluaran aslinya.
		if (Number(l.nilai) > 0) hitungPengeluaran.set(String(l.nama), Number(l.nilai));
	}
	const terbesar = [...hitungPengeluaran.entries()].sort((a, b) => b[1] - a[1])[0];

	const daftar = kasJurnal.map((j) => ({
		nomor: j.nomor,
		jenis: j.jenis,
		keterangan: j.keterangan,
		arah: (j.kas > 0 ? 'masuk' : 'keluar') as 'masuk' | 'keluar',
		nominal: Math.abs(j.kas),
		akun_kas: kas.filter((k) => k.jurnal_id === j.id).map((k) => k.nama),
		lawan: lawan.filter((l) => l.jurnal_id === j.id).map((l) => l.nama),
	}));

	const sisa = saldoKas(usahaId, tgl).total;
	const jumlahTransaksi = jurnal.length;

	const teks = [
		`Rekap ${tanggalPanjang(tgl)}`,
		barisTeks('Masuk', rupiah(masuk)),
		barisTeks('Keluar', rupiah(keluar)),
		barisTeks('Sisa kas', rupiah(sisa)),
		barisTeks('Transaksi', String(jumlahTransaksi)),
		...(terbesar ? [`Pengeluaran terbesar: ${terbesar[0]} ${rupiah(terbesar[1])}`] : []),
		...(daftar.length > 0
			? [
					'',
					...daftar
						.slice(0, 10)
						.map(
							(d) =>
								`- ${d.nomor} ${d.arah} ${rupiah(d.nominal)} (${d.akun_kas.join(', ') || '-'}) ${d.keterangan}`,
						),
				]
			: ['', 'Belum ada transaksi kas hari ini.']),
		...catatanMinus(sisa),
	].join('\n');

	return {
		tanggal: tgl,
		masuk,
		keluar,
		sisa,
		jumlah_transaksi: jumlahTransaksi,
		pengeluaran_terbesar: terbesar ? { nama: terbesar[0], jumlah: terbesar[1] } : null,
		daftar,
		teks,
	};
}

// ---------------------------------------------------------------------------
// Rekap periode
// ---------------------------------------------------------------------------

export type HasilRekapPeriode = {
	dari: string;
	sampai: string;
	masuk: number;
	keluar: number;
	neto: number;
	sisa: number;
	jumlah_transaksi: number;
	pendapatan: Array<{ kode: string; nama: string; jumlah: number }>;
	beban: Array<{ kode: string; nama: string; jumlah: number }>;
	teks: string;
};

export function rekapPeriode(usahaId: number, dari: string, sampai: string): HasilRekapPeriode {
	const r = pastikanRentang(dari, sampai);

	const kas = koneksiBuku()
		.prepare(
			`SELECT COALESCE(SUM(CASE WHEN a.is_kas = 1 THEN b.debit ELSE 0 END), 0) AS masuk,
			        COALESCE(SUM(CASE WHEN a.is_kas = 1 THEN b.kredit ELSE 0 END), 0) AS keluar
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal BETWEEN ? AND ?`,
		)
		.get(usahaId, r.dari, r.sampai) as { masuk?: number; keluar?: number } | undefined;

	const masuk = Number(kas?.masuk ?? 0);
	const keluar = Number(kas?.keluar ?? 0);
	const rows = saldoAkun(usahaId, r);

	const pendapatan = rows
		.filter((x) => x.tipe === 'pendapatan' && x.signed !== 0)
		.map((x) => ({ kode: x.kode, nama: x.nama, jumlah: -x.signed }))
		.filter((x) => x.jumlah !== 0);
	const beban = rows
		.filter((x) => (x.tipe === 'beban' || x.tipe === 'hpp') && x.signed !== 0)
		.map((x) => ({ kode: x.kode, nama: x.nama, jumlah: x.signed }));

	const jumlah = koneksiBuku()
		.prepare(
			`SELECT COUNT(*) AS n FROM jurnal
			 WHERE usaha_id = ? AND status = 'final' AND tanggal BETWEEN ? AND ?`,
		)
		.get(usahaId, r.dari, r.sampai) as { n?: number } | undefined;

	const sisa = saldoKas(usahaId, r.sampai).total;
	const topPendapatan = pendapatan.filter((x) => x.jumlah > 0).sort((a, b) => b.jumlah - a.jumlah)[0];
	// "Pengeluaran terbesar" diambil dari akun lawan kas yang benar-benar
	// mengeluarkan uang, bukan dari daftar beban/hpp saja: pembelian persediaan
	// (tipe aset) juga uang keluar dan dulu hilang dari baris ini.
	const topBeban = pengeluaranPeriode(usahaId, r.dari, r.sampai)[0];

	const teks = [
		`Rekap ${periodeTeks(r.dari, r.sampai)}`,
		barisTeks('Masuk', rupiah(masuk)),
		barisTeks('Keluar', rupiah(keluar)),
		barisTeks('Neto', rupiah(masuk - keluar)),
		barisTeks('Sisa kas', rupiah(sisa)),
		barisTeks('Transaksi', String(Number(jumlah?.n ?? 0))),
		...(topPendapatan
			? [`Pendapatan terbesar: ${topPendapatan.nama} ${rupiah(topPendapatan.jumlah)}`]
			: []),
		...(topBeban ? [`Pengeluaran terbesar: ${topBeban.nama} ${rupiah(topBeban.jumlah)}`] : []),
		...catatanMinus(sisa),
	].join('\n');

	return {
		dari: r.dari,
		sampai: r.sampai,
		masuk,
		keluar,
		neto: masuk - keluar,
		sisa,
		jumlah_transaksi: Number(jumlah?.n ?? 0),
		pendapatan,
		beban,
		teks,
	};
}

// ---------------------------------------------------------------------------
// Pengeluaran per akun (uang keluar)
// ---------------------------------------------------------------------------

export type PengeluaranAkun = { kode: string; nama: string; jumlah: number };

// Akun lawan dari jurnal yang benar-benar mengeluarkan uang dari kas/bank,
// diurutkan dari yang terbesar. Ini jawaban untuk "pengeluaran terbesar bulan
// ini", dan sengaja TIDAK memakai labaRugi(): laba rugi hanya memuat akun
// bertipe beban/hpp, sehingga pembelian persediaan (1301, tipe aset) tidak
// pernah muncul walau uangnya benar-benar keluar. Dashboard pernah memakai
// labaRugi dan menampilkan "Belum ada pengeluaran bulan ini" padahal ada
// Rp2.977.000 keluar untuk persediaan.
export function pengeluaranPeriode(usahaId: number, dari: string, sampai: string): PengeluaranAkun[] {
	const r = pastikanRentang(dari, sampai);
	const rows = koneksiBuku()
		.prepare(
			`SELECT a.kode AS kode, a.nama AS nama, SUM(b.debit - b.kredit) AS nilai
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal BETWEEN ? AND ?
			   AND a.is_kas = 0
			   AND j.id IN (
			     SELECT j2.id
			     FROM jurnal j2
			     JOIN jurnal_baris b2 ON b2.jurnal_id = j2.id
			     JOIN akun a2 ON a2.id = b2.akun_id
			     WHERE j2.usaha_id = ? AND j2.status = 'final' AND j2.tanggal BETWEEN ? AND ?
			       AND a2.is_kas = 1 AND (b2.kredit - b2.debit) > 0
			   )
			 GROUP BY a.id
			 HAVING SUM(b.debit - b.kredit) > 0
			 ORDER BY nilai DESC, a.kode ASC`,
		)
		.all(usahaId, r.dari, r.sampai, usahaId, r.dari, r.sampai) as Array<{
		kode: string;
		nama: string;
		nilai: number;
	}>;

	return rows.map((x) => ({ kode: x.kode, nama: x.nama, jumlah: Number(x.nilai) }));
}

// ---------------------------------------------------------------------------
// Laba rugi
// ---------------------------------------------------------------------------

export type HasilLabaRugi = {
	dari: string;
	sampai: string;
	pendapatan: number;
	pendapatan_akun: Array<{ kode: string; nama: string; jumlah: number }>;
	hpp: number;
	hpp_akun: Array<{ kode: string; nama: string; jumlah: number }>;
	laba_kotor: number;
	beban: number;
	beban_akun: Array<{ kode: string; nama: string; jumlah: number }>;
	laba_operasi: number;
	laba_bersih: number;
	ada_data: boolean;
	teks: string;
};

export function labaRugi(usahaId: number, dari: string, sampai: string): HasilLabaRugi {
	const r = pastikanRentang(dari, sampai);
	const rows = saldoAkun(usahaId, r);
	const ada = adaTransaksi(usahaId, r);

	const pendapatanAkun = rows
		.filter((x) => x.tipe === 'pendapatan' && x.signed !== 0)
		.map((x) => ({ kode: x.kode, nama: x.nama, jumlah: -x.signed }))
		.filter((x) => x.jumlah !== 0);
	const hppAkun = rows
		.filter((x) => x.tipe === 'hpp' && x.signed !== 0)
		.map((x) => ({ kode: x.kode, nama: x.nama, jumlah: x.signed }));
	const bebanAkun = rows
		.filter((x) => x.tipe === 'beban' && x.signed !== 0)
		.map((x) => ({ kode: x.kode, nama: x.nama, jumlah: x.signed }));

	const pendapatan = pendapatanAkun.reduce((n, x) => n + x.jumlah, 0);
	const hpp = hppAkun.reduce((n, x) => n + x.jumlah, 0);
	const beban = bebanAkun.reduce((n, x) => n + x.jumlah, 0);
	const labaKotor = pendapatan - hpp;
	const labaBersih = labaKotor - beban;

	const teks = [
		`Laba rugi ${periodeTeks(r.dari, r.sampai)}`,
		barisTeks('Pendapatan', rupiah(pendapatan)),
		...pendapatanAkun.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks('HPP', rupiah(hpp)),
		...hppAkun.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks('Laba kotor', rupiah(labaKotor)),
		barisTeks('Beban', rupiah(beban)),
		...bebanAkun.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks('Laba operasi', rupiah(labaKotor - beban)),
		barisTeks('Laba bersih', rupiah(labaBersih)),
		...(ada ? [] : ['', 'Belum ada transaksi pada periode ini.']),
	].join('\n');

	return {
		dari: r.dari,
		sampai: r.sampai,
		pendapatan,
		pendapatan_akun: pendapatanAkun,
		hpp,
		hpp_akun: hppAkun,
		laba_kotor: labaKotor,
		beban,
		beban_akun: bebanAkun,
		laba_operasi: labaKotor - beban,
		laba_bersih: labaBersih,
		ada_data: ada,
		teks,
	};
}

// ---------------------------------------------------------------------------
// Neraca
// ---------------------------------------------------------------------------

export type HasilNeraca = {
	tanggal: string;
	aset_lancar: Array<{ kode: string; nama: string; jumlah: number }>;
	aset_tetap: Array<{ kode: string; nama: string; jumlah: number }>;
	total_aset: number;
	liabilitas: Array<{ kode: string; nama: string; jumlah: number }>;
	total_liabilitas: number;
	ekuitas: Array<{ kode: string; nama: string; jumlah: number }>;
	laba_berjalan: number;
	total_ekuitas: number;
	total_liabilitas_ekuitas: number;
	balance: boolean;
	selisih: number;
	teks: string;
};

export function neraca(usahaId: number, tanggal: string): HasilNeraca {
	const tgl = validasiTanggal(tanggal);
	const rows = saldoAkun(usahaId, { sampai: tgl });

	const aset = rows
		.filter((x) => x.tipe === 'aset' && x.signed !== 0)
		.map((x) => ({ kode: x.kode, nama: x.nama, jumlah: x.signed }));
	const asetLancar = aset.filter((x) => !x.kode.startsWith('15'));
	const asetTetap = aset.filter((x) => x.kode.startsWith('15'));
	const totalAset = aset.reduce((n, x) => n + x.jumlah, 0);

	const liabilitas = rows
		.filter((x) => x.tipe === 'liabilitas' && x.signed !== 0)
		.map((x) => ({ kode: x.kode, nama: x.nama, jumlah: -x.signed }));
	const totalLiabilitas = liabilitas.reduce((n, x) => n + x.jumlah, 0);

	const ekuitasAkun = rows
		.filter((x) => x.tipe === 'ekuitas' && x.signed !== 0)
		.map((x) => ({ kode: x.kode, nama: x.nama, jumlah: -x.signed }));
	const totalEkuitasAkun = ekuitasAkun.reduce((n, x) => n + x.jumlah, 0);

	// Laba berjalan = pendapatan - HPP - beban. Belum ada jurnal penutup, jadi
	// laba ditempatkan sebagai baris ekuitas agar neraca tetap balance.
	const labaBerjalan = -(
		jumlahKontribusi(rows, 'pendapatan') +
		jumlahKontribusi(rows, 'hpp') +
		jumlahKontribusi(rows, 'beban')
	);
	const totalEkuitas = totalEkuitasAkun + labaBerjalan;
	const totalLiabilitasEkuitas = totalLiabilitas + totalEkuitas;
	const balance = totalAset === totalLiabilitasEkuitas;

	const teks = [
		`Neraca per ${tanggalPanjang(tgl)}`,
		barisTeks('Aset lancar', rupiah(asetLancar.reduce((n, x) => n + x.jumlah, 0))),
		...asetLancar.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks('Aset tetap', rupiah(asetTetap.reduce((n, x) => n + x.jumlah, 0))),
		...asetTetap.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks('Total aset', rupiah(totalAset)),
		barisTeks('Liabilitas', rupiah(totalLiabilitas)),
		...liabilitas.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks('Ekuitas', rupiah(totalEkuitas)),
		...ekuitasAkun.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks('Laba berjalan (belum ditutup)', rupiah(labaBerjalan), 1),
		barisTeks('Total liabilitas + ekuitas', rupiah(totalLiabilitasEkuitas)),
		barisTeks('Seimbang', balance ? 'ya' : `tidak (selisih ${rupiah(totalAset - totalLiabilitasEkuitas)})`),
	].join('\n');

	return {
		tanggal: tgl,
		aset_lancar: asetLancar,
		aset_tetap: asetTetap,
		total_aset: totalAset,
		liabilitas,
		total_liabilitas: totalLiabilitas,
		ekuitas: ekuitasAkun,
		laba_berjalan: labaBerjalan,
		total_ekuitas: totalEkuitas,
		total_liabilitas_ekuitas: totalLiabilitasEkuitas,
		balance,
		selisih: totalAset - totalLiabilitasEkuitas,
		teks,
	};
}

// ---------------------------------------------------------------------------
// Arus kas
// ---------------------------------------------------------------------------

export type ArusKategori = { masuk: number; keluar: number; neto: number };

export type HasilArusKas = {
	dari: string;
	sampai: string;
	saldo_awal: number;
	operasi: ArusKategori;
	investasi: ArusKategori;
	pendanaan: ArusKategori;
	masuk: number;
	keluar: number;
	neto: number;
	saldo_akhir: number;
	selisih: number;
	teks: string;
};

function kategoriArus(tipe: string, kode: string): 'operasi' | 'investasi' | 'pendanaan' {
	if (tipe === 'pendapatan' || tipe === 'hpp' || tipe === 'beban') return 'operasi';
	if (tipe === 'aset') return kode.startsWith('15') ? 'investasi' : 'operasi';
	if (tipe === 'liabilitas') return kode.startsWith('2105') ? 'pendanaan' : 'operasi';
	return 'pendanaan';
}

function tambahKategori(k: ArusKategori, nilai: number): void {
	if (nilai > 0) k.masuk += nilai;
	else if (nilai < 0) k.keluar += -nilai;
	k.neto += nilai;
}

export function arusKas(usahaId: number, dari: string, sampai: string): HasilArusKas {
	const r = pastikanRentang(dari, sampai);

	const awal = koneksiBuku()
		.prepare(
			`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS total
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND a.is_kas = 1 AND j.tanggal < ?`,
		)
		.get(usahaId, r.dari) as { total?: number } | undefined;
	const saldoAwal = Number(awal?.total ?? 0);

	const baris = koneksiBuku()
		.prepare(
			`SELECT j.id AS jurnal_id, a.tipe, a.kode, a.is_kas, b.debit, b.kredit
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal BETWEEN ? AND ?
			 ORDER BY j.id ASC, b.id ASC`,
		)
		.all(usahaId, r.dari, r.sampai) as Array<{
		jurnal_id: number;
		tipe: string;
		kode: string;
		is_kas: number;
		debit: number;
		kredit: number;
	}>;

	const perJurnal = new Map<number, typeof baris>();
	for (const b of baris) {
		const daftar = perJurnal.get(b.jurnal_id) ?? [];
		daftar.push(b);
		perJurnal.set(b.jurnal_id, daftar);
	}

	const operasi: ArusKategori = { masuk: 0, keluar: 0, neto: 0 };
	const investasi: ArusKategori = { masuk: 0, keluar: 0, neto: 0 };
	const pendanaan: ArusKategori = { masuk: 0, keluar: 0, neto: 0 };
	let selisih = 0;

	for (const daftar of perJurnal.values()) {
		const kas = daftar.filter((b) => Number(b.is_kas) === 1);
		if (kas.length === 0) continue;
		const deltaKas = kas.reduce((n, b) => n + Number(b.debit) - Number(b.kredit), 0);
		if (deltaKas === 0) continue;

		let totalEfek = 0;
		for (const b of daftar.filter((x) => Number(x.is_kas) !== 1)) {
			// Debit = uang keluar dari kas, kredit = uang masuk ke kas.
			const efek = Number(b.kredit) - Number(b.debit);
			totalEfek += efek;
			tambahKategori(
				kategoriArus(String(b.tipe), String(b.kode)) === 'operasi'
					? operasi
					: kategoriArus(String(b.tipe), String(b.kode)) === 'investasi'
						? investasi
						: pendanaan,
				efek,
			);
		}
		if (totalEfek !== deltaKas) selisih += deltaKas - totalEfek;
	}

	const masuk = operasi.masuk + investasi.masuk + pendanaan.masuk;
	const keluar = operasi.keluar + investasi.keluar + pendanaan.keluar;
	const neto = operasi.neto + investasi.neto + pendanaan.neto;
	const saldoAkhir = saldoAwal + neto;
	const selisihSaldo = saldoAkhir - saldoKas(usahaId, r.sampai).total;

	const teks = [
		`Arus kas ${periodeTeks(r.dari, r.sampai)}`,
		barisTeks('Saldo awal', rupiah(saldoAwal)),
		barisTeks('Operasi', rupiah(operasi.neto)),
		barisTeks('Investasi', rupiah(investasi.neto)),
		barisTeks('Pendanaan', rupiah(pendanaan.neto)),
		barisTeks('Kas masuk', rupiah(masuk)),
		barisTeks('Kas keluar', rupiah(keluar)),
		barisTeks('Kenaikan kas', rupiah(neto)),
		barisTeks('Saldo akhir', rupiah(saldoAkhir)),
		...(selisihSaldo === 0 && selisih === 0
			? []
			: [`Catatan: selisih pemeriksaan ${rupiah(selisih)} / ${rupiah(selisihSaldo)}.`]),
	].join('\n');

	return {
		dari: r.dari,
		sampai: r.sampai,
		saldo_awal: saldoAwal,
		operasi,
		investasi,
		pendanaan,
		masuk,
		keluar,
		neto,
		saldo_akhir: saldoAkhir,
		selisih,
		teks,
	};
}

// ---------------------------------------------------------------------------
// Cari transaksi
// ---------------------------------------------------------------------------

export type FilterCari = {
	dari?: string;
	sampai?: string;
	jenis?: string;
	nominal_min?: number;
	nominal_max?: number;
	teks?: string;
	batas?: number;
};

export type HasilCariTransaksi = {
	jumlah: number;
	transaksi: Array<{
		nomor: string;
		tanggal: string;
		jenis: string;
		keterangan: string;
		jumlah: number;
		akun_kas: string[];
		lawan: string[];
		dibalik_oleh?: string;
		dikoreksi_oleh?: string;
	}>;
	teks: string;
};

function polaLike(teks: string): string {
	return `%${teks.replace(/[\\%_]/g, '\\$&')}%`;
}

export function cariTransaksi(usahaId: number, filter: FilterCari = {}): HasilCariTransaksi {
	const syarat: string[] = ['j.usaha_id = ?', "j.status = 'final'"];
	const args: Array<string | number> = [usahaId];

	if (filter.dari) {
		syarat.push('j.tanggal >= ?');
		args.push(validasiTanggal(filter.dari));
	}
	if (filter.sampai) {
		syarat.push('j.tanggal <= ?');
		args.push(validasiTanggal(filter.sampai));
	}
	if (filter.jenis?.trim()) {
		syarat.push('j.jenis = ?');
		args.push(filter.jenis.trim());
	}
	if (filter.nominal_min !== undefined) {
		syarat.push('t.total >= ?');
		args.push(Math.trunc(filter.nominal_min));
	}
	if (filter.nominal_max !== undefined) {
		syarat.push('t.total <= ?');
		args.push(Math.trunc(filter.nominal_max));
	}
	if (filter.teks?.trim()) {
		const pola = polaLike(filter.teks.trim());
		syarat.push(
			`(j.keterangan LIKE ? ESCAPE '\\' OR j.nomor LIKE ? ESCAPE '\\' OR EXISTS (
			   SELECT 1 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
			   WHERE b.jurnal_id = j.id AND a.nama LIKE ? ESCAPE '\\'
			 ))`,
		);
		args.push(pola, pola, pola);
	}

	const batas = Math.max(1, Math.min(50, Math.trunc(filter.batas ?? 10)));
	args.push(batas);

	const baris = koneksiBuku()
		.prepare(
			`SELECT j.id, j.nomor, j.tanggal, j.jenis, j.keterangan, t.total
			 FROM jurnal j
			 JOIN (SELECT jurnal_id, SUM(debit) AS total FROM jurnal_baris GROUP BY jurnal_id) t
			   ON t.jurnal_id = j.id
			 WHERE ${syarat.join(' AND ')}
			 ORDER BY j.tanggal DESC, j.id DESC
			 LIMIT ?`,
		)
		.all(...args) as Array<{
		id: number;
		nomor: string;
		tanggal: string;
		jenis: string;
		keterangan: string;
		total: number;
	}>;

	const ids = baris.map((b) => b.id);
	const rincian =
		ids.length > 0
			? (koneksiBuku()
					.prepare(
						`SELECT b.jurnal_id, b.debit, b.kredit, a.nama, a.is_kas
						 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
						 WHERE b.jurnal_id IN (${ids.map(() => '?').join(',')})
						 ORDER BY b.id ASC`,
					)
					.all(...ids) as Array<{
					jurnal_id: number;
					debit: number;
					kredit: number;
					nama: string;
					is_kas: number;
				}>)
			: [];

	const balik =
		ids.length > 0
			? (koneksiBuku()
					.prepare(
						`SELECT reversal_dari, nomor FROM jurnal
						 WHERE reversal_dari IN (${ids.map(() => '?').join(',')})`,
					)
					.all(...ids) as Array<{ reversal_dari: number; nomor: string }>)
			: [];
	const koreksi =
		ids.length > 0
			? (koneksiBuku()
					.prepare(
						`SELECT koreksi_dari, nomor FROM jurnal
						 WHERE koreksi_dari IN (${ids.map(() => '?').join(',')})`,
					)
					.all(...ids) as Array<{ koreksi_dari: number; nomor: string }>)
			: [];

	const petaBalik = new Map(balik.map((b) => [Number(b.reversal_dari), b.nomor]));
	const petaKoreksi = new Map(koreksi.map((b) => [Number(b.koreksi_dari), b.nomor]));

	const transaksi = baris.map((j) => {
		const lines = rincian.filter((r) => r.jurnal_id === j.id);
		return {
			nomor: j.nomor,
			tanggal: j.tanggal,
			jenis: j.jenis,
			keterangan: j.keterangan,
			jumlah: Number(j.total),
			akun_kas: lines.filter((r) => Number(r.is_kas) === 1).map((r) => r.nama),
			lawan: lines.filter((r) => Number(r.is_kas) !== 1).map((r) => r.nama),
			...(petaBalik.has(j.id) ? { dibalik_oleh: petaBalik.get(j.id) } : {}),
			...(petaKoreksi.has(j.id) ? { dikoreksi_oleh: petaKoreksi.get(j.id) } : {}),
		};
	});

	const teks =
		transaksi.length === 0
			? 'Tidak ada transaksi yang cocok.'
			: [
					`Ditemukan ${transaksi.length} transaksi`,
					...transaksi.map(
						(t) =>
							`- ${t.nomor} ${tanggalPendek(t.tanggal)} ${t.jenis} ${rupiah(t.jumlah)} — ${potongTeks(
								t.keterangan,
								80,
							)}${t.dibalik_oleh ? ` (dibalik ${t.dibalik_oleh})` : ''}${
								t.dikoreksi_oleh ? ` (dikoreksi ${t.dikoreksi_oleh})` : ''
							}`,
					),
				].join('\n');

	return { jumlah: transaksi.length, transaksi, teks };
}

// ---------------------------------------------------------------------------
// Riwayat penuh (semua transaksi, tanpa batas periode)
// ---------------------------------------------------------------------------
//
// Kenapa ada fungsi terpisah dari cariTransaksi/daftarJurnal:
//   - cariTransaksi dibatasi 50 baris karena dipakai chat, dan filternya
//     opsional sehingga pemanggil harus tahu tanggalnya.
//   - daftarJurnal wajib diberi rentang tanggal.
// Untuk berkas ekspor, user justru ingin melihat SEMUA yang pernah dicatat
// supaya tidak menyangka datanya hilang (kejadian 2026-12-14: ekspor harian
// hanya berisi transaksi hari itu, terlihat seperti data hilang).
//
// Batasnya sengaja besar tetapi tetap ada: satu buku dengan puluhan ribu baris
// akan membuat PDF/XLSX lambat dan berat untuk dikirim lewat WhatsApp. Baris
// yang terpotong DIBERITAHU, tidak dibuang diam-diam.

export type HasilRiwayatTransaksi = {
	jumlah: number;
	/** true kalau jumlah baris melebihi `batas` dan daftar dipotong. */
	dipotong: boolean;
	batas: number;
	dari: string | null;
	sampai: string | null;
	transaksi: Array<{
		nomor: string;
		tanggal: string;
		jenis: string;
		keterangan: string;
		jumlah: number;
		akun_kas: string[];
		lawan: string[];
		dibalik_oleh?: string;
		dikoreksi_oleh?: string;
	}>;
};

const MAKS_RIWAYAT = 2000;

export function riwayatTransaksi(
	usahaId: number,
	batas = MAKS_RIWAYAT,
): HasilRiwayatTransaksi {
	const jumlahBatas = Math.max(1, Math.min(MAKS_RIWAYAT, Math.trunc(batas)));

	const total = koneksiBuku()
		.prepare("SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ? AND status = 'final'")
		.get(usahaId) as { n?: number } | undefined;
	const jumlahTotal = Number(total?.n ?? 0);

	const rentang = koneksiBuku()
		.prepare(
			"SELECT MIN(tanggal) AS dari, MAX(tanggal) AS sampai FROM jurnal WHERE usaha_id = ? AND status = 'final'",
		)
		.get(usahaId) as { dari?: string | null; sampai?: string | null } | undefined;

	// Urut lama -> baru: berkas dibaca dari atas seperti buku catatan, dan
	// saldo berjalan akan masuk akal kalau nanti ditambahkan.
	const baris = koneksiBuku()
		.prepare(
			`SELECT j.id, j.nomor, j.tanggal, j.jenis, j.keterangan, t.total
			 FROM jurnal j
			 JOIN (SELECT jurnal_id, SUM(debit) AS total FROM jurnal_baris GROUP BY jurnal_id) t
			   ON t.jurnal_id = j.id
			 WHERE j.usaha_id = ? AND j.status = 'final'
			 ORDER BY j.tanggal ASC, j.id ASC
			 LIMIT ?`,
		)
		.all(usahaId, jumlahBatas) as Array<{
		id: number;
		nomor: string;
		tanggal: string;
		jenis: string;
		keterangan: string;
		total: number;
	}>;

	const ids = baris.map((b) => b.id);
	const rincian =
		ids.length > 0
			? (koneksiBuku()
					.prepare(
						`SELECT b.jurnal_id, b.debit, b.kredit, a.nama, a.is_kas
						 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
						 WHERE b.jurnal_id IN (${ids.map(() => '?').join(',')})
						 ORDER BY b.id ASC`,
					)
					.all(...ids) as Array<{
					jurnal_id: number;
					debit: number;
					kredit: number;
					nama: string;
					is_kas: number;
				}>)
			: [];

	const balik =
		ids.length > 0
			? (koneksiBuku()
					.prepare(
						`SELECT reversal_dari, nomor FROM jurnal
						 WHERE reversal_dari IN (${ids.map(() => '?').join(',')})`,
					)
					.all(...ids) as Array<{ reversal_dari: number; nomor: string }>)
			: [];
	const koreksi =
		ids.length > 0
			? (koneksiBuku()
					.prepare(
						`SELECT koreksi_dari, nomor FROM jurnal
						 WHERE koreksi_dari IN (${ids.map(() => '?').join(',')})`,
					)
					.all(...ids) as Array<{ koreksi_dari: number; nomor: string }>)
			: [];

	const petaBalik = new Map(balik.map((b) => [Number(b.reversal_dari), b.nomor]));
	const petaKoreksi = new Map(koreksi.map((b) => [Number(b.koreksi_dari), b.nomor]));

	const transaksi = baris.map((j) => {
		const lines = rincian.filter((r) => r.jurnal_id === j.id);
		return {
			nomor: j.nomor,
			tanggal: j.tanggal,
			jenis: j.jenis,
			keterangan: j.keterangan,
			jumlah: Number(j.total),
			akun_kas: lines.filter((r) => Number(r.is_kas) === 1).map((r) => r.nama),
			lawan: lines.filter((r) => Number(r.is_kas) !== 1).map((r) => r.nama),
			...(petaBalik.has(j.id) ? { dibalik_oleh: petaBalik.get(j.id) } : {}),
			...(petaKoreksi.has(j.id) ? { dikoreksi_oleh: petaKoreksi.get(j.id) } : {}),
		};
	});

	return {
		jumlah: jumlahTotal,
		dipotong: jumlahTotal > transaksi.length,
		batas: jumlahBatas,
		dari: rentang?.dari ?? null,
		sampai: rentang?.sampai ?? null,
		transaksi,
	};
}

// ---------------------------------------------------------------------------
// Buku besar per akun
// ---------------------------------------------------------------------------

export type HasilBukuBesar = {
	akun: { kode: string; nama: string; tipe: string; saldo_normal: string };
	dari: string;
	sampai: string;
	saldo_awal: number;
	mutasi: Array<{
		nomor: string;
		tanggal: string;
		keterangan: string;
		debit: number;
		kredit: number;
		saldo: number;
	}>;
	total_debit: number;
	total_kredit: number;
	saldo_akhir: number;
	dipotong: boolean;
	teks: string;
};

const MAKS_MUTASI = 500;
const MAKS_BARIS_TEKS = 30;

export function bukuBesar(
	usahaId: number,
	akun: Akun,
	dari: string,
	sampai: string,
	batas = MAKS_MUTASI,
): HasilBukuBesar {
	const r = pastikanRentang(dari, sampai);
	const arah = akun.saldo_normal === 'debit' ? 1 : -1;

	const awal = koneksiBuku()
		.prepare(
			`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS total
			 FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND b.akun_id = ? AND j.tanggal < ?`,
		)
		.get(usahaId, akun.id, r.dari) as { total?: number } | undefined;
	const saldoAwal = Number(awal?.total ?? 0) * arah;

	const mutasiDb = koneksiBuku()
		.prepare(
			`SELECT j.nomor, j.tanggal, j.keterangan, b.debit, b.kredit
			 FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND b.akun_id = ?
			   AND j.tanggal BETWEEN ? AND ?
			 ORDER BY j.tanggal ASC, j.id ASC, b.id ASC`,
		)
		.all(usahaId, akun.id, r.dari, r.sampai) as Array<{
		nomor: string;
		tanggal: string;
		keterangan: string;
		debit: number;
		kredit: number;
	}>;

	const dibatasi = mutasiDb.slice(0, Math.max(1, Math.min(MAKS_MUTASI, batas)));
	let saldo = saldoAwal;
	let totalDebit = 0;
	let totalKredit = 0;
	const mutasi = dibatasi.map((m) => {
		const debit = Number(m.debit ?? 0);
		const kredit = Number(m.kredit ?? 0);
		totalDebit += debit;
		totalKredit += kredit;
		saldo += (debit - kredit) * arah;
		return {
			nomor: m.nomor,
			tanggal: m.tanggal,
			keterangan: m.keterangan,
			debit,
			kredit,
			saldo,
		};
	});

	const teks = [
		`Buku besar ${akun.nama} (${akun.kode}) ${periodeTeks(r.dari, r.sampai)}`,
		barisTeks('Saldo awal', rupiah(saldoAwal)),
		...mutasi
			.slice(0, MAKS_BARIS_TEKS)
			.map(
				(m) =>
					`- ${m.nomor} ${tanggalPendek(m.tanggal)} ${rupiah(m.debit)} / ${rupiah(m.kredit)} saldo ${rupiah(m.saldo)} ${potongTeks(m.keterangan, 60)}`,
			),
		...(mutasi.length > MAKS_BARIS_TEKS
			? [`... ${mutasi.length - MAKS_BARIS_TEKS} baris lain ada di file ekspor.`]
			: []),
		barisTeks('Total debit', rupiah(totalDebit)),
		barisTeks('Total kredit', rupiah(totalKredit)),
		barisTeks('Saldo akhir', rupiah(saldo)),
	].join('\n');

	return {
		akun: { kode: akun.kode, nama: akun.nama, tipe: akun.tipe, saldo_normal: akun.saldo_normal },
		dari: r.dari,
		sampai: r.sampai,
		saldo_awal: saldoAwal,
		mutasi,
		total_debit: totalDebit,
		total_kredit: totalKredit,
		saldo_akhir: saldo,
		dipotong: mutasiDb.length > mutasi.length,
		teks,
	};
}

// ---------------------------------------------------------------------------
// Daftar jurnal satu periode
// ---------------------------------------------------------------------------

export type HasilDaftarJurnal = {
	dari: string;
	sampai: string;
	jumlah_total: number;
	jumlah: number;
	jurnal: Array<{
		nomor: string;
		tanggal: string;
		jenis: string;
		keterangan: string;
		/** Total debit jurnal. Untuk jurnal 4 baris (penjualan ber-HPP) ini
		 *  omzet + HPP, jadi BUKAN nilai transaksi. Pakai `nilai` untuk itu. */
		total: number;
		/** Nilai transaksi yang bisa dibaca manusia: perpindahan kas/bank bila
		 *  jurnal menyentuh kas, selain itu total debit jurnal. */
		nilai: number;
		akun_kas: string[];
		lawan: string[];
		dibalik_oleh?: string;
		dikoreksi_oleh?: string;
	}>;
	dipotong: boolean;
	teks: string;
};

export function daftarJurnal(
	usahaId: number,
	dari: string,
	sampai: string,
	batas = 30,
): HasilDaftarJurnal {
	const r = pastikanRentang(dari, sampai);
	// Chat memakai 30 baris supaya balasan tidak kepanjangan; ekspor boleh
	// meminta sampai 500 karena tujuannya file, bukan pesan WhatsApp.
	const jumlahBatas = Math.max(1, Math.min(500, batas));

	const total = koneksiBuku()
		.prepare(
			"SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ? AND status = 'final' AND tanggal BETWEEN ? AND ?",
		)
		.get(usahaId, r.dari, r.sampai) as { n?: number } | undefined;
	const jumlahTotal = Number(total?.n ?? 0);

	const baris = koneksiBuku()
		.prepare(
			`SELECT j.id, j.nomor, j.tanggal, j.jenis, j.keterangan, t.total,
			        COALESCE(SUM(CASE WHEN a.is_kas = 1 THEN b.debit - b.kredit ELSE 0 END), 0) AS kas
			 FROM jurnal j
			 JOIN (SELECT jurnal_id, SUM(debit) AS total FROM jurnal_baris GROUP BY jurnal_id) t
			   ON t.jurnal_id = j.id
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal BETWEEN ? AND ?
			 GROUP BY j.id
			 ORDER BY j.tanggal DESC, j.id DESC
			 LIMIT ?`,
		)
		.all(usahaId, r.dari, r.sampai, jumlahBatas) as Array<{
		id: number;
		nomor: string;
		tanggal: string;
		jenis: string;
		keterangan: string;
		total: number;
		kas: number;
	}>;

	const ids = baris.map((b) => b.id);
	const rincian =
		ids.length > 0
			? (koneksiBuku()
					.prepare(
						`SELECT b.jurnal_id, a.nama, a.is_kas
						 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
						 WHERE b.jurnal_id IN (${ids.map(() => '?').join(',')})
						 ORDER BY b.id ASC`,
					)
					.all(...ids) as Array<{ jurnal_id: number; nama: string; is_kas: number }>)
			: [];
	const balik =
		ids.length > 0
			? (koneksiBuku()
					.prepare(
						`SELECT reversal_dari, nomor FROM jurnal
						 WHERE reversal_dari IN (${ids.map(() => '?').join(',')})`,
					)
					.all(...ids) as Array<{ reversal_dari: number; nomor: string }>)
			: [];
	const koreksi =
		ids.length > 0
			? (koneksiBuku()
					.prepare(
						`SELECT koreksi_dari, nomor FROM jurnal
						 WHERE koreksi_dari IN (${ids.map(() => '?').join(',')})`,
					)
					.all(...ids) as Array<{ koreksi_dari: number; nomor: string }>)
			: [];

	const petaBalik = new Map(balik.map((b) => [Number(b.reversal_dari), b.nomor]));
	const petaKoreksi = new Map(koreksi.map((b) => [Number(b.koreksi_dari), b.nomor]));

	const jurnal = baris.map((j) => {
		const lines = rincian.filter((x) => x.jurnal_id === j.id);
		// Nilai yang ditampilkan = uang yang benar-benar berpindah bila jurnal
		// menyentuh kas/bank. Jurnal 4 baris (penjualan ber-HPP) punya total
		// debit omzet + HPP; memakai angka itu membuat "nilai" dua kali lipat
		// omzet. Jurnal tanpa kas (faktur kredit) tetap memakai total debit.
		const kas = Math.abs(Number(j.kas));
		return {
			nomor: j.nomor,
			tanggal: j.tanggal,
			jenis: j.jenis,
			keterangan: j.keterangan,
			total: Number(j.total),
			nilai: kas > 0 ? kas : Number(j.total),
			akun_kas: lines.filter((x) => Number(x.is_kas) === 1).map((x) => x.nama),
			lawan: lines.filter((x) => Number(x.is_kas) !== 1).map((x) => x.nama),
			...(petaBalik.has(j.id) ? { dibalik_oleh: petaBalik.get(j.id) } : {}),
			...(petaKoreksi.has(j.id) ? { dikoreksi_oleh: petaKoreksi.get(j.id) } : {}),
		};
	});

	const teks =
		jurnal.length === 0
			? 'Belum ada jurnal pada periode ini.'
			: [
					`Daftar jurnal ${periodeTeks(r.dari, r.sampai)}: ${jumlahTotal} jurnal${
						jumlahTotal > jurnal.length ? ` (ditampilkan ${jurnal.length})` : ''
					}`,
					...jurnal.map(
						(j) =>
							`- ${j.nomor} ${tanggalPendek(j.tanggal)} ${j.jenis} ${rupiah(j.nilai)} — ${potongTeks(
								j.keterangan,
								70,
							)}${j.dibalik_oleh ? ` (dibalik ${j.dibalik_oleh})` : ''}${
								j.dikoreksi_oleh ? ` (dikoreksi ${j.dikoreksi_oleh})` : ''
							}`,
					),
				].join('\n');

	return {
		dari: r.dari,
		sampai: r.sampai,
		jumlah_total: jumlahTotal,
		jumlah: jurnal.length,
		jurnal,
		dipotong: jumlahTotal > jurnal.length,
		teks,
	};
}

// ---------------------------------------------------------------------------
// Rincian baris jurnal (untuk ekspor yang bisa diperiksa ulang)
// ---------------------------------------------------------------------------
//
// daftarJurnal() hanya memberi satu baris per jurnal dengan total nilai. Untuk
// XLSX/PDF yang mau dicocokkan dengan buku besar, dibutuhkan baris akunnya
// (debit/kredit). Fungsi ini membaca tabel yang sama, tanpa hitungan baru.

export type BarisRincianJurnal = {
	nomor: string;
	tanggal: string;
	jenis: string;
	keterangan: string;
	kode_akun: string;
	nama_akun: string;
	debit: number;
	kredit: number;
};

export type HasilRincianJurnal = {
	dari: string;
	sampai: string;
	jumlah: number;
	baris: BarisRincianJurnal[];
	dipotong: boolean;
};

export function rincianJurnal(
	usahaId: number,
	dari: string,
	sampai: string,
	batas = 2000,
): HasilRincianJurnal {
	const r = pastikanRentang(dari, sampai);
	const jumlahBatas = Math.max(1, Math.min(5000, batas));

	const total = koneksiBuku()
		.prepare(
			`SELECT COUNT(*) AS n FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal BETWEEN ? AND ?`,
		)
		.get(usahaId, r.dari, r.sampai) as { n?: number } | undefined;

	const baris = koneksiBuku()
		.prepare(
			`SELECT j.nomor, j.tanggal, j.jenis, j.keterangan,
			        a.kode AS kode_akun, a.nama AS nama_akun,
			        b.debit AS debit, b.kredit AS kredit
			 FROM jurnal_baris b
			 JOIN jurnal j ON j.id = b.jurnal_id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal BETWEEN ? AND ?
			 ORDER BY j.tanggal ASC, j.id ASC, b.id ASC
			 LIMIT ?`,
		)
		.all(usahaId, r.dari, r.sampai, jumlahBatas) as BarisRincianJurnal[];

	return {
		dari: r.dari,
		sampai: r.sampai,
		jumlah: baris.length,
		baris: baris.map((b) => ({
			...b,
			debit: Number(b.debit),
			kredit: Number(b.kredit),
		})),
		dipotong: Number(total?.n ?? 0) > baris.length,
	};
}

// ---------------------------------------------------------------------------
// Rentang default untuk tool laporan
// ---------------------------------------------------------------------------

export function rentangBulanIni(): { dari: string; sampai: string } {
	const tgl = validasiTanggal(tanggalWib());
	return { dari: awalBulan(tgl), sampai: akhirBulan(tgl) };
}
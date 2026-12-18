import type { Dokumen } from './dokumen.ts';
import { slugBerkas } from './dokumen.ts';
import {
	bulanPanjang,
	rupiah,
	tanggalPanjang,
	terbilangRupiah,
} from './format.ts';
import type { BarisGaji } from './gaji.ts';
import { CATATAN_ESTIMASI } from './gaji.ts';
import { tanggalWib } from '../waktu.ts';

// Slip gaji memakai struktur `Dokumen` yang sama dengan laporan lain, jadi
// renderer PDF/PNG/XLSX tidak perlu tahu apa pun soal gaji. Yang berbeda hanya
// isinya: identitas karyawan, komponen pendapatan, potongan, dan neto.
//
// Catatan penting: slip TIDAK memuat nomor rekening. Slip sering diteruskan
// atau tersimpan di HP, dan nomor rekening tidak perlu ada di sana.

export type IdentitasSlip = {
	namaUsaha: string;
	nama: string;
	jabatan?: string | null;
	nip?: string | null;
	periode: string;
	nomorPayroll?: string | null;
};

function jamSekarang(): string {
	const bagian = new Intl.DateTimeFormat('en-GB', {
		timeZone: 'Asia/Jakarta',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	})
		.format(new Date())
		.replace('.', ':');
	return bagian;
}

export function dokumenSlipGaji(identitas: IdentitasSlip, baris: BarisGaji): Dokumen {
	const tunjanganHarian = Number(baris.tunjangan_harian ?? 0);
	const tunjanganTetap = Math.max(0, Number(baris.tunjangan) - tunjanganHarian);
	const pendapatan: Array<Array<string | number>> = [
		['Gaji pokok', baris.gaji_pokok],
	];
	if (tunjanganTetap > 0) pendapatan.push(['Tunjangan tetap', tunjanganTetap]);
	// P1a: tunjangan per hari hadir tampil sebagai baris sendiri.
	if (tunjanganHarian > 0) {
		const perHari =
			baris.hari_hadir > 0 ? Math.round(tunjanganHarian / baris.hari_hadir) : tunjanganHarian;
		pendapatan.push([
			`Tunjangan harian (${rupiah(perHari)} × ${baris.hari_hadir} hari)`,
			tunjanganHarian,
		]);
	}
	if (baris.lembur > 0) {
		pendapatan.push([
			`Lembur (${baris.jam_lembur} jam ${baris.menit_lembur % 60} menit)`,
			baris.lembur,
		]);
	}
	pendapatan.push(['Total pendapatan', baris.bruto]);

	const potongan: Array<Array<string | number>> = [];
	if (baris.potongan_absensi > 0) potongan.push(['Potongan absensi', baris.potongan_absensi]);
	if (baris.pinjaman > 0) potongan.push(['Cicilan pinjaman', baris.pinjaman]);
	if (baris.bpjs_karyawan > 0) potongan.push(['BPJS karyawan (estimasi)', baris.bpjs_karyawan]);
	if (baris.pph21 > 0) potongan.push(['PPh 21 (estimasi/manual)', baris.pph21]);
	if (baris.potongan_lain > 0) potongan.push(['Potongan lain', baris.potongan_lain]);
	potongan.push(['Total potongan', baris.bruto - baris.neto]);

	const tabel = [
		{
			judul: 'Pendapatan',
			kolom: [
				{ label: 'Komponen', lebar: 2 },
				{ label: 'Jumlah', rata: 'kanan' as const, jenis: 'angka' as const },
			],
			baris: pendapatan,
		},
		{
			judul: 'Potongan',
			kolom: [
				{ label: 'Komponen', lebar: 2 },
				{ label: 'Jumlah', rata: 'kanan' as const, jenis: 'angka' as const },
			],
			baris: potongan,
			catatan: potongan.length === 1 ? 'Tidak ada potongan pada periode ini.' : undefined,
		},
	];

	const identitasBaris: Array<Array<string | number>> = [
		['Nama', identitas.nama],
		['Jabatan', identitas.jabatan?.trim() || '-'],
		['NIP', identitas.nip?.trim() || '-'],
		['Periode', bulanPanjang(identitas.periode)],
		['Kehadiran', `${baris.hari_hadir} hari hadir, ${baris.hari_alfa} hari alfa`],
		['Nomor slip', identitas.nomorPayroll?.trim() || '-'],
	];
	tabel.unshift({
		judul: 'Identitas',
		kolom: [
			{ label: 'Keterangan' },
			{ label: 'Isi', lebar: 2 },
		],
		baris: identitasBaris,
	});

	return {
		jenis: 'slip_gaji',
		judul: 'Slip Gaji',
		usaha: identitas.namaUsaha,
		periode: bulanPanjang(identitas.periode),
		dibuat: `${tanggalPanjang(tanggalWib())} ${jamSekarang()} WIB`,
		ringkasan: [
			{ label: 'Pendapatan bruto', nilai: rupiah(baris.bruto), angka: baris.bruto },
			{ label: 'Total potongan', nilai: rupiah(baris.bruto - baris.neto), angka: baris.bruto - baris.neto },
			{ label: 'Gaji bersih (neto)', nilai: rupiah(baris.neto), angka: baris.neto },
			{ label: 'Terbilang', nilai: terbilangRupiah(baris.neto) },
		],
		tabel,
		catatan: [
			`Gaji bersih: ${terbilangRupiah(baris.neto)}.`,
			CATATAN_ESTIMASI,
			'Dokumen ini dibuat otomatis dan bukan bukti pembayaran.',
			...(baris.catatan.length > 0 ? [`Catatan: ${baris.catatan.join('; ')}.`] : []),
		],
		namaBerkas: `Slip-Gaji_${identitas.periode}_${slugBerkas(identitas.nama)}`,
	};
}

// Ringkasan teks untuk chat: angka saja, tanpa rekening.
export function teksSlip(identitas: IdentitasSlip, baris: BarisGaji): string {
	return [
		`Slip gaji ${identitas.nama} — ${bulanPanjang(identitas.periode)}`,
		`Pendapatan bruto: ${rupiah(baris.bruto)}`,
		`Potongan: ${rupiah(baris.bruto - baris.neto)}`,
		`Gaji bersih: ${rupiah(baris.neto)} (${terbilangRupiah(baris.neto)})`,
		'BPJS dan PPh 21 di slip ini estimasi, bukan hitungan resmi.',
	].join('\n');
}

// Dipakai uji: pastikan angka slip sama dengan baris payroll.
export function angkaSlip(dok: Dokumen): Array<{ label: string; angka: number | undefined }> {
	return dok.ringkasan.map((r) => ({ label: r.label, angka: r.angka }));
}

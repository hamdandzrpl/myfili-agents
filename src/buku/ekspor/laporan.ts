import type { Akun } from '../akun.ts';
import {
	arusKas,
	bukuBesar,
	daftarJurnal,
	labaRugi,
	neraca,
	rekapHarian,
	rekapPeriode,
	rincianJurnal,
	riwayatTransaksi,
} from '../laporan.ts';
import {
	dokumenArusKas,
	dokumenBukuBesar,
	dokumenDaftarJurnal,
	dokumenLabaRugi,
	dokumenNeraca,
	dokumenRekapGaji,
	dokumenRekapHarian,
	dokumenRekapPeriode,
	dokumenRincianJurnal,
	dokumenRiwayat,
	dokumenPembukuanLengkap,
	tabelRiwayatPenuh,
	type Dokumen,
} from '../dokumen.ts';
import { rekapGaji } from '../gaji.ts';
import { tulisEkspor, type HasilTulis } from '../berkas.ts';
import { renderCsv } from './csv.ts';
import { renderPdf } from './pdf.ts';
import { renderPng } from './png.ts';
import { renderXlsx } from './xlsx.ts';
import { buatZip, type EntriZip } from './zip.ts';

// Orkestrasi ekspor: laporan -> Dokumen -> satu atau beberapa renderer ->
// berkas di data/ekspor/. Tidak ada hitungan akuntansi di sini; semua angka
// berasal dari fungsi laporan yang sama dengan balasan chat.

export type FormatEkspor = 'xlsx' | 'pdf' | 'png' | 'csv' | 'zip';

export type JenisDokumenEkspor =
	| 'rekap_harian'
	| 'rekap_periode'
	| 'laba_rugi'
	| 'neraca'
	| 'arus_kas'
	| 'buku_besar'
	| 'daftar_jurnal'
	| 'rekap_gaji'
	| 'riwayat';

export type UsahaRingkas = { id: number; nama: string };

export type PermintaanEkspor = {
	usaha: UsahaRingkas;
	jenis: JenisDokumenEkspor;
	format: FormatEkspor;
	dari: string;
	sampai: string;
	tanggal?: string;
	akun?: Akun;
	batas?: number;
	// Batas baris tabel "Seluruh Transaksi" di berkas XLSX/CSV/ZIP. Kosong =
	// bawaan riwayatTransaksi().
	batasRiwayat?: number;
};

export type HasilEkspor = {
	dokumen: Dokumen;
	berkas: HasilTulis;
	format: FormatEkspor;
	jumlah_baris: number;
	teks: string;
};

function bangunDokumen(p: PermintaanEkspor): Dokumen {
	const nama = p.usaha.nama;

	// Berkas (XLSX/CSV/ZIP) SELALU berisi seluruh buku, tidak dipisah per
	// periode. Permintaan pemilik 2026-12-14: "aku minta rekapnya ga terpisah,
	// jadi semua data langsung". Sebelumnya rekap harian hanya memuat transaksi
	// hari itu, dan rekap periode bahkan tidak memuat daftar transaksi sama
	// sekali — pemilik membuka Excel berisi tiga baris dan menyangka datanya
	// hilang.
	//
	// Yang dipertahankan: angka ringkasan laporan yang diminta tetap ditaruh di
	// atas tabel, jadi pertanyaan aslinya ("rekap hari ini") tetap terjawab
	// tanpa menghilangkan catatan lain.
	//
	// Pengecualian: `rekap_gaji` bukan laporan keuangan (isinya data karyawan),
	// dan `riwayat` sudah sejak awal berarti "seluruh catatan tanpa ringkasan
	// periode" — keduanya memakai dokumennya sendiri.
	if (
		(p.format === 'xlsx' || p.format === 'csv' || p.format === 'zip') &&
		p.jenis !== 'rekap_gaji' &&
		p.jenis !== 'riwayat'
	) {
		const dasar = bangunDasar(p);
		return dokumenPembukuanLengkap(
			nama,
			riwayatTransaksi(p.usaha.id, p.batasRiwayat),
			dasar.ringkasan,
			// Tabel laporan asli ikut di bawah tabel transaksi, kecuali tabel
			// yang isinya sudah tercakup riwayat (Transaksi hari itu).
			dasar.tabel.filter((t) => !/^Transaksi$/i.test(t.judul.trim())),
			[`Ringkasan di atas adalah ${dasar.judul} ${dasar.periode}.`],
		);
	}

	// PDF/PNG tetap ringkas: tujuannya dicetak/dilihat, bukan diperiksa baris
	// demi baris. Menaruh 2000 baris di PDF membuatnya puluhan halaman dan
	// lambat dikirim lewat WhatsApp.
	return bangunDasar(p);
}

function bangunDasar(p: PermintaanEkspor): Dokumen {
	const nama = p.usaha.nama;
	switch (p.jenis) {
		case 'rekap_harian':
			return dokumenRekapHarian(nama, rekapHarian(p.usaha.id, p.tanggal ?? p.dari));
		case 'rekap_periode':
			return dokumenRekapPeriode(nama, rekapPeriode(p.usaha.id, p.dari, p.sampai));
		case 'laba_rugi':
			return dokumenLabaRugi(nama, labaRugi(p.usaha.id, p.dari, p.sampai));
		case 'neraca':
			return dokumenNeraca(nama, neraca(p.usaha.id, p.tanggal ?? p.sampai));
		case 'arus_kas':
			return dokumenArusKas(nama, arusKas(p.usaha.id, p.dari, p.sampai));
		case 'buku_besar': {
			if (!p.akun) throw new Error('buku_besar butuh akun');
			return dokumenBukuBesar(nama, bukuBesar(p.usaha.id, p.akun, p.dari, p.sampai));
		}
		case 'daftar_jurnal': {
			const dok = dokumenDaftarJurnal(
				nama,
				daftarJurnal(p.usaha.id, p.dari, p.sampai, p.batas ?? 200),
			);
			// Rincian debit/kredit ditambahkan sebagai tabel kedua supaya file
			// bisa diperiksa ulang, bukan hanya ringkasan per jurnal. Datanya dari
			// jurnal yang sama; tidak ada hitungan baru.
			const rincian = rincianJurnal(p.usaha.id, p.dari, p.sampai);
			if (rincian.baris.length > 0) {
				dok.tabel.push(dokumenRincianJurnal(nama, rincian).tabel[0]!);
			}
			return dok;
		}
		case 'rekap_gaji':
			return dokumenRekapGaji(nama, rekapGaji(p.usaha.id, p.dari.slice(0, 7)));
		case 'riwayat':
			return dokumenRiwayat(nama, riwayatTransaksi(p.usaha.id, p.batasRiwayat));
	}
}

function hitungBaris(dok: Dokumen): number {
	return dok.tabel.reduce((n, t) => n + t.baris.length, 0);
}

function namaDenganEkstensi(dok: Dokumen, format: FormatEkspor): string {
	return `${dok.namaBerkas}.${format}`;
}

async function render(dok: Dokumen, format: Exclude<FormatEkspor, 'zip'>): Promise<Buffer> {
	switch (format) {
		case 'xlsx':
			return renderXlsx(dok);
		case 'pdf':
			return renderPdf(dok);
		case 'png': {
			const png = await renderPng(dok);
			return png.buffer;
		}
		case 'csv':
			return renderCsv(dok);
	}
}

async function entriLengkap(dok: Dokumen): Promise<EntriZip[]> {
	const [xlsx, pdf, png, csv] = await Promise.all([
		render(dok, 'xlsx'),
		render(dok, 'pdf'),
		render(dok, 'png'),
		render(dok, 'csv'),
	]);
	return [
		{ nama: namaDenganEkstensi(dok, 'xlsx'), data: xlsx },
		{ nama: namaDenganEkstensi(dok, 'pdf'), data: pdf },
		{ nama: namaDenganEkstensi(dok, 'png'), data: png },
		{ nama: namaDenganEkstensi(dok, 'csv'), data: csv },
	];
}

export async function buatEkspor(p: PermintaanEkspor): Promise<HasilEkspor> {
	const dok = bangunDokumen(p);
	const baris = hitungBaris(dok);

	let isi: Buffer;
	let nama: string;
	if (p.format === 'zip') {
		const entri = await entriLengkap(dok);
		isi = buatZip(entri);
		nama = `${dok.namaBerkas}.zip`;
	} else {
		isi = await render(dok, p.format);
		nama = namaDenganEkstensi(dok, p.format);
	}

	const berkas = tulisEkspor(p.usaha.id, nama, isi);
	const ringkas = dok.ringkasan
		.filter((r) => r.angka !== undefined)
		.slice(0, 5)
		.map((r) => `${r.label}: ${r.nilai}`)
		.join('; ');

	return {
		dokumen: dok,
		berkas,
		format: p.format,
		jumlah_baris: baris,
		teks: `${dok.judul} ${dok.periode} sedang dikirim sebagai ${p.format.toUpperCase()} (${Math.max(
			1,
			Math.round(berkas.ukuran / 1024),
		)} KB). ${ringkas}`.trim(),
	};
}

// Dipakai uji dan tool: hasil render tanpa menulis berkas (untuk membandingkan
// angka antar format tanpa menyisakan file).
export async function renderTanpaSimpan(
	dok: Dokumen,
	format: Exclude<FormatEkspor, 'zip'>,
): Promise<{ data: Buffer; jumlah_baris: number }> {
	return { data: await render(dok, format), jumlah_baris: hitungBaris(dok) };
}
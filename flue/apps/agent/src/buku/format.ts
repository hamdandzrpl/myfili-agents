import { BukuError } from './db.ts';

// Format angka, tanggal, dan teks laporan. Satu tempat supaya chat, dan nanti
// PNG/PDF/XLSX, memakai angka yang sama persis.

const BULAN = [
	'Januari',
	'Februari',
	'Maret',
	'April',
	'Mei',
	'Juni',
	'Juli',
	'Agustus',
	'September',
	'Oktober',
	'November',
	'Desember',
];

const ANGKA = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

// Rp1.250.000 — tanpa spasi setelah Rp, konsisten di semua laporan.
// Math.trunc(-0.5) menghasilkan -0; tanpa normalisasi itu tercetak "-Rp0".
export function rupiah(nilai: number): string {
	const bulat = Math.trunc(nilai) || 0;
	if (bulat < 0) return `-Rp${ANGKA.format(Math.abs(bulat))}`;
	return `Rp${ANGKA.format(bulat)}`;
}

export function angka(nilai: number): string {
	return ANGKA.format(Math.trunc(nilai) || 0);
}

// Satu kalimat penjelas HANYA kalau total kas minus. Dipakai laporan supaya
// user tidak panik: minus berarti catatan pengeluaran lebih besar daripada
// catatan uang masuk, bukan berarti uangnya benar-benar habis. Mengembalikan
// string kosong untuk total nol atau positif, jadi pemanggil cukup mengabaikan
// hasil kosong.
export function catatanSaldoMinus(total: number): string {
	if (total >= 0) return '';
	return `Saldo kas minus ${rupiah(Math.abs(total))}. Artinya pengeluaran yang tercatat lebih besar daripada uang masuk yang tercatat, bukan berarti uangnya habis. Biasanya karena saldo awal belum dicatat, atau pembelian kredit dicatat sebagai pengeluaran tunai.`;
}

export function validasiTanggal(teks: string): string {
	const isi = teks.trim();
	const cocok = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isi);
	if (!cocok) {
		throw new BukuError('tanggal_tidak_valid', 'Tanggal harus dalam format "YYYY-MM-DD".');
	}
	const tahun = Number(cocok[1]);
	const bulan = Number(cocok[2]);
	const hari = Number(cocok[3]);
	const d = new Date(Date.UTC(tahun, bulan - 1, hari));
	if (
		d.getUTCFullYear() !== tahun ||
		d.getUTCMonth() !== bulan - 1 ||
		d.getUTCDate() !== hari
	) {
		throw new BukuError('tanggal_tidak_valid', `Tanggal "${isi}" tidak ada di kalender.`);
	}
	return isi;
}

export function tahunDari(tanggal: string): string {
	return tanggal.slice(0, 4);
}

export function awalBulan(tanggal: string): string {
	return `${tanggal.slice(0, 7)}-01`;
}

export function akhirBulan(tanggal: string): string {
	const tahun = Number(tanggal.slice(0, 4));
	const bulan = Number(tanggal.slice(5, 7));
	const hari = new Date(Date.UTC(tahun, bulan, 0)).getUTCDate();
	return `${tanggal.slice(0, 7)}-${String(hari).padStart(2, '0')}`;
}

export function tanggalPanjang(tanggal: string): string {
	const t = validasiTanggal(tanggal);
	const tahun = Number(t.slice(0, 4));
	const bulan = Number(t.slice(5, 7));
	const hari = Number(t.slice(8, 10));
	return `${hari} ${BULAN[bulan - 1]} ${tahun}`;
}

export function tanggalPendek(tanggal: string): string {
	const t = validasiTanggal(tanggal);
	return `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)}`;
}

export function bulanPanjang(bulan: string): string {
	const cocok = /^(\d{4})-(\d{2})$/.exec(bulan);
	if (!cocok) return bulan;
	const nomor = Number(cocok[2]);
	const nama = BULAN[nomor - 1] ?? cocok[2];
	return `${nama} ${cocok[1]}`;
}

// "1–30 November 2026" kalau satu bulan, "1 November – 3 Desember 2026" kalau
// melewati bulan. Dipakai judul laporan.
export function periodeTeks(dari: string, sampai: string): string {
	const a = validasiTanggal(dari);
	const b = validasiTanggal(sampai);
	if (a === b) return tanggalPanjang(a);
	if (a.slice(0, 7) === b.slice(0, 7)) {
		return `${Number(a.slice(8, 10))}–${Number(b.slice(8, 10))} ${bulanPanjang(a.slice(0, 7))}`;
	}
	return `${tanggalPanjang(a)} – ${tanggalPanjang(b)}`;
}

export type Rentang = { dari: string; sampai: string };

export function pastikanRentang(dari: string, sampai: string): Rentang {
	const a = validasiTanggal(dari);
	const b = validasiTanggal(sampai);
	if (a > b) {
		throw new BukuError('rentang_terbalik', 'Tanggal "dari" harus sebelum atau sama dengan "sampai".');
	}
	return { dari: a, sampai: b };
}

export function barisTeks(label: string, nilai: string, indentasi = 0): string {
	return `${'  '.repeat(indentasi)}${label}: ${nilai}`;
}

export function potongTeks(teks: string, batas: number): string {
	const bersih = teks.replace(/\s+/g, ' ').trim();
	return bersih.length > batas ? `${bersih.slice(0, batas - 1)}…` : bersih;
}

// ---------------------------------------------------------------------------
// Terbilang (angka -> kata) untuk slip dan dokumen resmi
// ---------------------------------------------------------------------------

const SATUAN = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan'];

const BELASAN = [
	'sepuluh',
	'sebelas',
	'dua belas',
	'tiga belas',
	'empat belas',
	'lima belas',
	'enam belas',
	'tujuh belas',
	'delapan belas',
	'sembilan belas',
];

// 0..999. Dipakai rekursif oleh terbilang().
function terbilangRatusan(n: number): string {
	if (n === 0) return '';
	if (n < 10) return SATUAN[n];
	if (n < 20) return BELASAN[n - 10];
	if (n < 100) {
		const puluh = Math.floor(n / 10);
		const sisa = n % 10;
		return `${SATUAN[puluh]} puluh${sisa ? ` ${SATUAN[sisa]}` : ''}`;
	}
	const ratus = Math.floor(n / 100);
	const sisa = n % 100;
	const awalan = ratus === 1 ? 'seratus' : `${SATUAN[ratus]} ratus`;
	return `${awalan}${sisa ? ` ${terbilangRatusan(sisa)}` : ''}`;
}

const TINGKATAN = [
	{ nilai: 1_000_000_000_000, nama: 'triliun' },
	{ nilai: 1_000_000_000, nama: 'miliar' },
	{ nilai: 1_000_000, nama: 'juta' },
	{ nilai: 1_000, nama: 'ribu' },
];

export function terbilang(nilai: number): string {
	const n = Math.trunc(Number(nilai));
	if (!Number.isFinite(n)) return '';
	if (n === 0) return 'nol';
	if (n < 0) return `minus ${terbilang(Math.abs(n))}`;

	let sisa = n;
	const bagian: string[] = [];

	for (const tingkat of TINGKATAN) {
		if (sisa < tingkat.nilai) continue;
		const banyak = Math.floor(sisa / tingkat.nilai);
		sisa %= tingkat.nilai;
		if (tingkat.nama === 'ribu' && banyak === 1) {
			bagian.push('seribu');
			continue;
		}
		bagian.push(`${terbilangRatusan(banyak)} ${tingkat.nama}`);
	}
	if (sisa > 0) bagian.push(terbilangRatusan(sisa));
	return bagian.join(' ').replace(/\s+/g, ' ').trim();
}

export function terbilangRupiah(nilai: number): string {
	return `${terbilang(nilai)} rupiah`;
}
import sharp from 'sharp';
import type { Dokumen } from '../dokumen.ts';
import { rupiah } from '../format.ts';

// Chart untuk XLSX. ExcelJS tidak punya API chart (tidak ada addChart), jadi
// chart digambar sebagai SVG lalu di-rasterkan sharp, sama seperti png.ts.
// Hasilnya gambar statis: angka berasal dari dokumen yang sama dengan tabel,
// jadi tidak ada hitungan kedua dan tidak ada yang bisa berbeda dari laporan.

const LEBAR = 720;
const PADDING = 24;
const FONT = 'DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif';
const WARNA = [
	'#2563eb',
	'#16a34a',
	'#f59e0b',
	'#dc2626',
	'#7c3aed',
	'#0891b2',
	'#db2777',
	'#65a30d',
];

export type Irisan = { label: string; nilai: number };

function aman(teks: string): string {
	return teks
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

function teks(
	isi: string,
	x: number,
	y: number,
	opsi: { ukuran?: number; tebal?: boolean; warna?: string; jangkar?: 'awal' | 'tengah' | 'akhir' } = {},
): string {
	const ukuran = opsi.ukuran ?? 13;
	const berat = opsi.tebal ? ' font-weight="bold"' : '';
	const jangkar = opsi.jangkar && opsi.jangkar !== 'awal' ? ` text-anchor="${opsi.jangkar === 'tengah' ? 'middle' : 'end'}"` : '';
	return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${ukuran}"${berat} fill="${
		opsi.warna ?? '#111827'
	}"${jangkar}>${aman(isi)}</text>`;
}

function potong(label: string, batas: number): string {
	return label.length > batas ? `${label.slice(0, batas - 1)}…` : label;
}

// Irisan yang nol tidak digambar (tidak ada sudut), dan data yang seluruhnya
// nol berarti tidak ada chart sama sekali.
function bersihkan(data: Irisan[]): Irisan[] {
	return data.filter((d) => Number.isFinite(d.nilai) && d.nilai !== 0);
}

function kePng(svg: string): Promise<Buffer> {
	return sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
}

export async function chartDonut(data: Irisan[], judul: string): Promise<Buffer | undefined> {
	const irisan = bersihkan(data);
	if (irisan.length === 0) return undefined;

	const positif = irisan.filter((d) => d.nilai > 0);
	const total = positif.reduce((n, d) => n + d.nilai, 0);
	if (total <= 0) return undefined;

	const tinggi = Math.max(300, 96 + positif.length * 26);
	const cx = 200;
	const cy = tinggi / 2 + 18;
	const rLuar = 104;
	const rDalam = 58;

	const bagian: string[] = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${LEBAR}" height="${tinggi}" viewBox="0 0 ${LEBAR} ${tinggi}">`,
		`<rect width="${LEBAR}" height="${tinggi}" fill="#ffffff"/>`,
		teks(judul, PADDING, 32, { ukuran: 18, tebal: true }),
	];

	let sudut = -Math.PI / 2;
	positif.forEach((d, i) => {
		const warna = WARNA[i % WARNA.length]!;
		if (positif.length === 1) {
			bagian.push(`<circle cx="${cx}" cy="${cy}" r="${rLuar}" fill="${warna}"/>`);
			bagian.push(`<circle cx="${cx}" cy="${cy}" r="${rDalam}" fill="#ffffff"/>`);
			return;
		}
		const lebar = (d.nilai / total) * Math.PI * 2;
		const akhir = sudut + lebar;
		const busur = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
		const besar = lebar > Math.PI ? 1 : 0;
		bagian.push(
			`<path d="M ${busur(rLuar, sudut)} A ${rLuar} ${rLuar} 0 ${besar} 1 ${busur(rLuar, akhir)} L ${busur(
				rDalam,
				akhir,
			)} A ${rDalam} ${rDalam} 0 ${besar} 0 ${busur(rDalam, sudut)} Z" fill="${warna}"/>`,
		);
		sudut = akhir;
	});

	bagian.push(teks('Total', cx, cy - 4, { ukuran: 11, warna: '#6b7280', jangkar: 'tengah' }));
	bagian.push(teks(rupiah(total), cx, cy + 16, { ukuran: 14, tebal: true, jangkar: 'tengah' }));

	const xLegenda = 380;
	let y = 96;
	positif.forEach((d, i) => {
		const warna = WARNA[i % WARNA.length]!;
		bagian.push(`<rect x="${xLegenda}" y="${y - 11}" width="12" height="12" fill="${warna}"/>`);
		bagian.push(teks(potong(d.label, 24), xLegenda + 20, y, { ukuran: 13 }));
		bagian.push(teks(rupiah(d.nilai), LEBAR - PADDING, y, { ukuran: 13, jangkar: 'akhir' }));
		y += 26;
	});

	bagian.push('</svg>');
	return kePng(bagian.join('\n'));
}

export async function chartBar(data: Irisan[], judul: string): Promise<Buffer | undefined> {
	const baris = bersihkan(data);
	if (baris.length === 0) return undefined;

	const maks = Math.max(...baris.map((d) => Math.abs(d.nilai)));
	if (maks <= 0) return undefined;

	const tinggi = Math.max(220, 76 + baris.length * 42);
	const xBar = 210;
	const lebarMaks = LEBAR - PADDING - xBar - 130;

	const bagian: string[] = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${LEBAR}" height="${tinggi}" viewBox="0 0 ${LEBAR} ${tinggi}">`,
		`<rect width="${LEBAR}" height="${tinggi}" fill="#ffffff"/>`,
		teks(judul, PADDING, 32, { ukuran: 18, tebal: true }),
	];

	let y = 76;
	baris.forEach((d, i) => {
		const warna = d.nilai < 0 ? '#dc2626' : WARNA[i % WARNA.length]!;
		const lebar = Math.max(2, Math.round((Math.abs(d.nilai) / maks) * lebarMaks));
		bagian.push(teks(potong(d.label, 18), PADDING, y + 4, { ukuran: 13 }));
		bagian.push(`<rect x="${xBar}" y="${y - 12}" width="${lebar}" height="20" rx="3" fill="${warna}"/>`);
		bagian.push(teks(rupiah(d.nilai), xBar + lebar + 10, y + 4, { ukuran: 12 }));
		y += 42;
	});

	bagian.push('</svg>');
	return kePng(bagian.join('\n'));
}

// ---------------------------------------------------------------------------
// Memilih data chart dari dokumen yang sudah ada
// ---------------------------------------------------------------------------

export type Grafik = { judul: string; png: Buffer; lebar: number; tinggi: number };

// Ukuran dibaca dari header IHDR PNG, bukan ditebak: XLSX butuh rasio asli
// supaya gambar tidak gepeng.
function ukuranPng(png: Buffer): { lebar: number; tinggi: number } {
	return { lebar: png.readUInt32BE(16), tinggi: png.readUInt32BE(20) };
}

function angkaRingkasan(dok: Dokumen, label: string): number {
	return dok.ringkasan.find((r) => r.label === label)?.angka ?? 0;
}

// Baris akun dari tabel dokumen; baris total (kode kosong) dilewati supaya
// tidak dihitung dua kali.
function akunTabel(dok: Dokumen, judul: string): Irisan[] {
	const tabel = dok.tabel.find((t) => t.judul === judul);
	if (!tabel) return [];
	return tabel.baris
		.filter((b) => String(b[0] ?? '') !== '')
		.map((b) => ({ label: String(b[1] ?? ''), nilai: Number(b[2] ?? 0) }));
}

async function gambar(
	jenis: 'donut' | 'bar',
	judul: string,
	data: Irisan[],
): Promise<Grafik | undefined> {
	const png = jenis === 'donut' ? await chartDonut(data, judul) : await chartBar(data, judul);
	return png ? { judul, png, ...ukuranPng(png) } : undefined;
}

// Satu chart per jenis laporan, semuanya dari dok.ringkasan/dok.tabel yang sudah
// ada. rekap_harian sengaja tanpa chart; PDF/PNG/CSV tidak memakai modul ini.
export async function pilihGrafik(dok: Dokumen): Promise<Grafik[]> {
	switch (dok.jenis) {
		case 'laba_rugi': {
			const g = await gambar('donut', 'Komposisi beban', akunTabel(dok, 'Beban'));
			return g ? [g] : [];
		}
		case 'neraca': {
			const g = await gambar('donut', 'Komposisi aset', [
				...akunTabel(dok, 'Aset Lancar'),
				...akunTabel(dok, 'Aset Tetap'),
			]);
			return g ? [g] : [];
		}
		case 'rekap_periode': {
			const g = await gambar('bar', 'Masuk dan keluar', [
				{ label: 'Masuk', nilai: angkaRingkasan(dok, 'Masuk') },
				{ label: 'Keluar', nilai: angkaRingkasan(dok, 'Keluar') },
			]);
			return g ? [g] : [];
		}
		case 'arus_kas': {
			const tabel = dok.tabel.find((t) => t.judul === 'Arus Kas per Kategori');
			const g = await gambar(
				'bar',
				'Arus kas per kategori',
				(tabel?.baris ?? [])
					.filter((b) => String(b[0] ?? '') !== 'Total')
					.map((b) => ({ label: String(b[0] ?? ''), nilai: Number(b[3] ?? 0) })),
			);
			return g ? [g] : [];
		}
		default:
			return [];
	}
}

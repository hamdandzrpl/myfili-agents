import sharp from 'sharp';
import type { Dokumen, TabelDok } from '../dokumen.ts';
import { angka } from '../format.ts';

// PNG dirender dari SVG lalu di-rasterkan sharp (sudah terpasang lewat baileys,
// sekarang eksplisit di package.json). Lebar tetap 1080 px supaya enak dibaca di
// HP. Maksimal 25 baris per gambar; tabel lebih panjang dipotong dan pemanggil
// diminta membuka XLSX/PDF.

const LEBAR = 1080;
const PADDING = 32;
const FONT = 'DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif';
const MAKS_BARIS = 25;

const WARNA = {
	latar: '#ffffff',
	header: '#1f2937',
	teks: '#111827',
	abu: '#6b7280',
	garis: '#d1d5db',
	zebra: '#f9fafb',
	negatif: '#b91c1c',
};

function aman(teks: string | number | undefined): string {
	return String(teks ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

function teks(
	isi: string | number,
	x: number,
	y: number,
	opsi: { ukuran?: number; tebal?: boolean; warna?: string; rata?: 'kiri' | 'kanan'; lebar?: number } = {},
): string {
	const ukuran = opsi.ukuran ?? 14;
	const warna = opsi.warna ?? WARNA.teks;
	const berat = opsi.tebal ? ' font-weight="bold"' : '';
	const jangkar = opsi.rata === 'kanan' ? ' text-anchor="end"' : '';
	const xAkhir = opsi.rata === 'kanan' ? x + (opsi.lebar ?? 0) : x;
	return `<text x="${xAkhir}" y="${y}" font-family="${FONT}" font-size="${ukuran}"${berat} fill="${warna}"${jangkar}>${aman(
		isi,
	)}</text>`;
}

function lebarKolom(tabel: TabelDok, tersedia: number): number[] {
	const bobot = tabel.kolom.map((k) => Math.max(0.5, k.lebar ?? 1));
	const total = bobot.reduce((n, b) => n + b, 0);
	const minimum = 60;
	let lebar = bobot.map((b) => Math.max(minimum, Math.floor((b / total) * tersedia)));
	const selisih = lebar.reduce((n, w) => n + w, 0) - tersedia;
	if (selisih > 0) {
		const terlebar = lebar.indexOf(Math.max(...lebar));
		lebar[terlebar] = Math.max(minimum, lebar[terlebar]! - selisih);
	}
	return lebar;
}

function tinggiDokumen(dok: Dokumen): { tinggi: number; barisTabel: Map<string, number> } {
	const barisTabel = new Map<string, number>();
	let y = 140 + Math.ceil(dok.ringkasan.length / 2) * 34 + 10;
	for (const tabel of dok.tabel) {
		const dipakai = Math.min(MAKS_BARIS, tabel.baris.length);
		barisTabel.set(tabel.judul, dipakai);
		y += 34;
		if (dipakai > 0) y += 34 + dipakai * 30;
		else y += 26;
		y += tabel.catatan ? 24 : 12;
	}
	y += dok.catatan.length * 24;
	return { tinggi: Math.max(500, y + 70), barisTabel };
}

export type HasilPng = { buffer: Buffer; svg: string; lebar: number; tinggi: number; teks: string[] };

export function svgPng(dok: Dokumen): HasilPng {
	const { tinggi, barisTabel } = tinggiDokumen(dok);
	const bagian: string[] = [];
	const ditulis: string[] = [];

	bagian.push(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${LEBAR}" height="${tinggi}" viewBox="0 0 ${LEBAR} ${tinggi}">`,
	);
	bagian.push(`<rect width="${LEBAR}" height="${tinggi}" fill="${WARNA.latar}"/>`);
	bagian.push(`<rect width="${LEBAR}" height="118" fill="${WARNA.header}"/>`);
	bagian.push(teks(dok.usaha, PADDING, 38, { ukuran: 16, warna: '#e5e7eb' }));
	ditulis.push(dok.usaha);
	bagian.push(teks(dok.judul, PADDING, 72, { ukuran: 30, tebal: true, warna: '#ffffff' }));
	ditulis.push(dok.judul);
	bagian.push(teks(dok.periode, PADDING, 100, { ukuran: 15, warna: '#d1d5db' }));
	ditulis.push(dok.periode);

	let y = 150;
	const kolomLebar = (LEBAR - PADDING * 2) / 2;
	dok.ringkasan.forEach((r, i) => {
		const kol = i % 2;
		const bar = Math.floor(i / 2);
		const x = PADDING + kol * kolomLebar;
		const py = y + bar * 34;
		bagian.push(teks(r.label, x, py, { ukuran: 13, warna: WARNA.abu }));
		bagian.push(teks(r.nilai, x, py + 18, { ukuran: 17, tebal: true }));
		ditulis.push(`${r.label}: ${r.nilai}`);
	});
	y += Math.ceil(dok.ringkasan.length / 2) * 34 + 16;

	const tersedia = LEBAR - PADDING * 2;
	for (const tabel of dok.tabel) {
		bagian.push(teks(tabel.judul, PADDING, y, { ukuran: 17, tebal: true }));
		ditulis.push(tabel.judul);
		y += 26;

		const lebar = lebarKolom(tabel, tersedia);
		bagian.push(`<rect x="${PADDING}" y="${y}" width="${tersedia}" height="32" fill="${WARNA.header}"/>`);
		let x = PADDING;
		tabel.kolom.forEach((k, i) => {
			const rata = k.rata === 'kanan';
			bagian.push(
				teks(k.label, x + 8, y + 21, {
					ukuran: 12,
					tebal: true,
					warna: '#ffffff',
					...(rata ? { rata: 'kanan' as const, lebar: lebar[i]! - 16 } : {}),
				}),
			);
			x += lebar[i]!;
		});
		y += 32;

		const baris = tabel.baris.slice(0, MAKS_BARIS);
		if (baris.length === 0) {
			bagian.push(teks('Tidak ada data.', PADDING + 8, y + 18, { ukuran: 13, warna: WARNA.abu }));
			ditulis.push('Tidak ada data.');
			y += 26;
		} else {
			baris.forEach((row, indeks) => {
				if (indeks % 2 === 1) {
					bagian.push(`<rect x="${PADDING}" y="${y}" width="${tersedia}" height="30" fill="${WARNA.zebra}"/>`);
				}
				let kx = PADDING;
				row.forEach((nilai, i) => {
					const kanan = tabel.kolom[i]?.rata === 'kanan';
					const isi = typeof nilai === 'number' ? angka(nilai) : String(nilai ?? '');
					const warna = typeof nilai === 'number' && nilai < 0 ? WARNA.negatif : WARNA.teks;
					bagian.push(
						teks(isi, kx + 8, y + 20, {
							ukuran: 12.5,
							warna,
							...(kanan ? { rata: 'kanan' as const, lebar: lebar[i]! - 16 } : {}),
						}),
					);
					kx += lebar[i]!;
				});
				ditulis.push(row.map((v) => (typeof v === 'number' ? angka(v) : String(v ?? ''))).join(' | '));
				y += 30;
			});
		}
		bagian.push(
			`<line x1="${PADDING}" y1="${y}" x2="${PADDING + tersedia}" y2="${y}" stroke="${WARNA.garis}" stroke-width="1"/>`,
		);
		y += 8;

		if (tabel.catatan) {
			bagian.push(teks(tabel.catatan, PADDING, y + 12, { ukuran: 12, warna: WARNA.abu }));
			ditulis.push(tabel.catatan);
			y += 22;
		}
		if (tabel.baris.length > barisTabel.get(tabel.judul)!) {
			const sisa = tabel.baris.length - barisTabel.get(tabel.judul)!;
			bagian.push(
				teks(`${sisa} baris lain tidak ditampilkan; buka XLSX/PDF untuk lengkapnya.`, PADDING, y + 12, {
					ukuran: 12,
					warna: WARNA.abu,
				}),
			);
			ditulis.push(`${sisa} baris lain tidak ditampilkan`);
			y += 22;
		}
		y += 10;
	}

	if (dok.catatan.length > 0) {
		for (const c of dok.catatan) {
			bagian.push(teks(c, PADDING, y + 12, { ukuran: 12, warna: WARNA.abu }));
			ditulis.push(c);
			y += 22;
		}
	}

	bagian.push(teks(`Dibuat ${dok.dibuat}`, PADDING, tinggi - 32, { ukuran: 12, warna: WARNA.abu }));
	bagian.push('</svg>');

	return { svg: bagian.join('\n'), buffer: Buffer.alloc(0), lebar: LEBAR, tinggi, teks: ditulis };
}

export async function renderPng(dok: Dokumen): Promise<HasilPng> {
	const hasil = svgPng(dok);
	const buffer = await sharp(Buffer.from(hasil.svg)).png({ compressionLevel: 9 }).toBuffer();
	return { ...hasil, buffer };
}
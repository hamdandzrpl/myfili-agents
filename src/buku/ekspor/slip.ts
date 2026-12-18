import type { Dokumen } from '../dokumen.ts';
import { tulisEkspor, type HasilTulis } from '../berkas.ts';
import { renderPdf } from './pdf.ts';
import { renderPng } from './png.ts';

// Render slip gaji ke PDF atau PNG. Memakai renderer yang sama dengan laporan
// (PDFKit / SVG+sharp), jadi tidak ada jalur gambar kedua yang perlu dirawat.
//
// XLSX/CSV/ZIP sengaja tidak dipakai untuk slip: slip adalah dokumen per orang,
// dan spreadsheet slip lebih mudah salah dibaca daripada PDF.

export type FormatSlip = 'pdf' | 'png';

export type HasilSlip = {
	dokumen: Dokumen;
	berkas: HasilTulis;
	format: FormatSlip;
};

export async function buatSlip(
	usahaId: number,
	dok: Dokumen,
	format: FormatSlip,
): Promise<HasilSlip> {
	const isi = format === 'png' ? (await renderPng(dok)).buffer : await renderPdf(dok);
	const berkas = tulisEkspor(usahaId, `${dok.namaBerkas}.${format}`, isi);
	return { dokumen: dok, berkas, format };
}

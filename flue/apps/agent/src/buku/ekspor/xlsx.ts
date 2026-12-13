import ExcelJS from 'exceljs';
import type { Dokumen, TabelDok } from '../dokumen.ts';
import { pilihGrafik } from './chart.ts';

// XLSX memakai ExcelJS: satu sheet ringkasan + satu sheet per tabel.
// Angka ditulis sebagai angka (bukan teks) dengan format ribuan, supaya bisa
// dijumlah ulang di Excel. Tidak ada rumus rawan: semua nilai sudah dihitung
// tool laporan, jadi tidak ada hitungan kedua di file.

const FORMAT_ANGKA = '#,##0;[Red](#,##0)';
const WARNA_HEADER = 'FF1F2937';
const WARNA_ZEBRA = 'FFF9FAFB';

function namaSheet(nama: string, dipakai: Set<string>): string {
	const bersih = nama.replace(/[\[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim() || 'Data';
	let calon = bersih.slice(0, 31);
	let i = 2;
	while (dipakai.has(calon.toLowerCase())) {
		const akhiran = ` (${i})`;
		calon = `${bersih.slice(0, 31 - akhiran.length)}${akhiran}`;
		i += 1;
	}
	dipakai.add(calon.toLowerCase());
	return calon;
}

function tulisTabel(ws: ExcelJS.Worksheet, tabel: TabelDok): void {
	const kolom = tabel.kolom;
	ws.columns = kolom.map((k) => ({
		width: Math.max(10, Math.min(60, (k.lebar ?? 1) * 16)),
	}));

	const header = ws.addRow(kolom.map((k) => k.label));
	header.height = 22;
	header.eachCell((cell) => {
		cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
		cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WARNA_HEADER } };
		cell.alignment = { vertical: 'middle', horizontal: 'left' };
	});

	tabel.baris.forEach((row, indeks) => {
		const baris = ws.addRow(row.map((nilai) => (nilai === '' ? null : nilai)));
		if (indeks % 2 === 1) {
			baris.eachCell((cell) => {
				cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WARNA_ZEBRA } };
			});
		}
		baris.eachCell((cell, colNumber) => {
			const k = kolom[colNumber - 1];
			if (typeof cell.value === 'number') {
				cell.numFmt = FORMAT_ANGKA;
			}
			cell.alignment = {
				vertical: 'middle',
				horizontal: k?.rata === 'kanan' ? 'right' : 'left',
				wrapText: true,
			};
		});
	});

	if (tabel.catatan) {
		const catatan = ws.addRow([tabel.catatan]);
		catatan.font = { italic: true, color: { argb: 'FF6B7280' } };
	}

	ws.views = [{ state: 'frozen', ySplit: 1 }];
	ws.autoFilter = {
		from: { row: 1, column: 1 },
		to: { row: 1, column: Math.max(1, kolom.length) },
	};
	ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

export async function renderXlsx(dok: Dokumen): Promise<Buffer> {
	const wb = new ExcelJS.Workbook();
	wb.creator = 'Buku Usaha';
	wb.created = new Date();
	wb.title = `${dok.judul} — ${dok.usaha}`;

	const dipakai = new Set<string>();
	const ring = wb.addWorksheet(namaSheet('Ringkasan', dipakai));
	ring.columns = [{ width: 34 }, { width: 24 }];

	ring.addRow([dok.judul]).font = { bold: true, size: 16 };
	ring.mergeCells('A1:B1');
	ring.addRow([dok.usaha]).font = { bold: true, size: 12 };
	ring.mergeCells('A2:B2');
	ring.addRow(['Periode', dok.periode]);
	ring.addRow(['Dibuat', dok.dibuat]);
	ring.addRow([]);

	// Hanya dua kolom. Kolom "Tampilan" dulu menduplikasi angka yang sudah
	// diformat rupiah oleh numFmt di kolom Nilai, jadi dihapus: di Excel angka
	// mentah yang bisa dijumlah tetap tampil sebagai "Rp1.234.000".
	const header = ring.addRow(['Keterangan', 'Nilai']);
	header.eachCell((cell) => {
		cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
		cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WARNA_HEADER } };
	});
	for (const r of dok.ringkasan) {
		const baris = ring.addRow([r.label, r.angka ?? r.nilai]);
		if (r.angka !== undefined) {
			baris.getCell(2).numFmt = FORMAT_ANGKA;
		}
		baris.getCell(2).alignment = { horizontal: 'right' };
	}
	ring.getColumn(1).font = { size: 11 };
	if (dok.catatan.length > 0) {
		ring.addRow([]);
		for (const c of dok.catatan) {
			const baris = ring.addRow([c]);
			baris.font = { italic: true, color: { argb: 'FF6B7280' } };
			ring.mergeCells(baris.number, 1, baris.number, 2);
		}
	}

	for (const tabel of dok.tabel) {
		const ws = wb.addWorksheet(namaSheet(tabel.judul, dipakai));
		tulisTabel(ws, tabel);
	}

	// Chart ditempel sebagai gambar di sheet Ringkasan: ExcelJS tidak punya API
	// chart, hanya wb.addImage. Datanya dari dokumen yang sama dengan tabel.
	// Jangkar dua sel (tl+br), bukan tl+ext: ExcelJS selalu menulis editAs pada
	// oneCellAnchor dan openpyxl gagal membacanya, jadi gambarnya tidak terlihat.
	const grafik = await pilihGrafik(dok);
	let barisGrafik = ring.rowCount + 1;
	for (const g of grafik) {
		const id = wb.addImage({ buffer: g.png, extension: 'png' });
		const barisTinggi = Math.ceil((540 * g.tinggi) / g.lebar / 20);
		ring.addImage(id, {
			tl: { col: 0, row: barisGrafik },
			br: { col: 3, row: barisGrafik + barisTinggi },
		});
		barisGrafik += barisTinggi + 1;
	}

	const buffer = await wb.xlsx.writeBuffer();
	return Buffer.from(buffer);
}
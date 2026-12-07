import PDFDocument from 'pdfkit';
import type { Dokumen, TabelDok } from '../dokumen.ts';
import { angka } from '../format.ts';

// PDF memakai PDFKit: font standar Helvetica (tanpa embed, aman di Linux),
// tabel dengan pagination dan header berulang, footer nomor halaman.
// Angka diambil dari dokumen yang sama dengan chat/PNG/XLSX.

const MARGIN = 40;
const WARNA_TEKS = '#111827';
const WARNA_ABU = '#6b7280';
const WARNA_HEADER = '#1f2937';
const WARNA_ZEBRA = '#f9fafb';
const WARNA_GARIS = '#d1d5db';

type DokPdf = InstanceType<typeof PDFDocument>;

function lebarKolom(tabel: TabelDok, lebarTersedia: number): number[] {
	const bobot = tabel.kolom.map((k) => Math.max(0.5, k.lebar ?? 1));
	const total = bobot.reduce((n, b) => n + b, 0);
	const minimum = 38;
	let lebar = bobot.map((b) => Math.max(minimum, Math.floor((b / total) * lebarTersedia)));
	// Sesuaikan supaya pas: kurangi/potong dari kolom terlebar.
	const selisih = lebar.reduce((n, w) => n + w, 0) - lebarTersedia;
	if (selisih > 0) {
		const terlebar = lebar.indexOf(Math.max(...lebar));
		lebar[terlebar] = Math.max(minimum, lebar[terlebar]! - selisih);
	}
	return lebar;
}

function barisTinggi(doc: DokPdf, row: Array<string | number>, lebar: number[], ukuran: number): number {
	doc.font('Helvetica').fontSize(ukuran);
	const tinggi = row.map((nilai, i) => {
		const teks = typeof nilai === 'number' ? angka(nilai) : String(nilai ?? '');
		return doc.heightOfString(teks || ' ', { width: lebar[i]! - 8, align: 'left' });
	});
	return Math.max(14, ...tinggi) + 7;
}

function gambarTabel(doc: DokPdf, tabel: TabelDok): void {
	const lebarTersedia = doc.page.width - MARGIN * 2;
	const lebar = lebarKolom(tabel, lebarTersedia);
	const x = MARGIN;
	let y = doc.y;

	const gambarHeader = () => {
		doc.save().rect(x, y, lebarTersedia, 22).fill(WARNA_HEADER).restore();
		doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#ffffff');
		let kx = x;
		tabel.kolom.forEach((k, i) => {
			doc.text(k.label, kx + 4, y + 7, { width: lebar[i]! - 8, align: 'left', lineBreak: false });
			kx += lebar[i]!;
		});
		doc.fillColor(WARNA_TEKS);
		y += 22;
	};

	const batasBawah = () => doc.page.height - doc.page.margins.bottom - 24;
	gambarHeader();

	tabel.baris.forEach((row, indeks) => {
		const tinggi = barisTinggi(doc, row, lebar, 8.5);
		if (y + tinggi > batasBawah()) {
			doc.addPage();
			y = MARGIN;
			gambarHeader();
		}
		if (indeks % 2 === 1) {
			doc.save().rect(x, y, lebarTersedia, tinggi).fill(WARNA_ZEBRA).restore();
		}
		doc.font('Helvetica').fontSize(8.5).fillColor(WARNA_TEKS);
		let kx = x;
		row.forEach((nilai, i) => {
			const teks = typeof nilai === 'number' ? angka(nilai) : String(nilai ?? '');
			const kanan = tabel.kolom[i]?.rata === 'kanan';
			doc.text(teks || '-', kx + 4, y + 4, {
				width: lebar[i]! - 8,
				align: kanan ? 'right' : 'left',
			});
			kx += lebar[i]!;
		});
		y += tinggi;
	});

	doc.save().moveTo(x, y).lineTo(x + lebarTersedia, y).strokeColor(WARNA_GARIS).stroke().restore();
	doc.y = y + 10;
}

function gambarRingkasan(doc: DokPdf, dok: Dokumen): void {
	const x = MARGIN;
	const lebar = doc.page.width - MARGIN * 2;
	const tinggi = 22;
	doc.save().rect(x, doc.y, lebar, tinggi * Math.ceil(dok.ringkasan.length / 2)).fill('#f3f4f6').restore();
	let y = doc.y + 6;
	const kolom = 2;
	const lebarSel = lebar / kolom;
	dok.ringkasan.forEach((r, i) => {
		const kol = i % kolom;
		const bar = Math.floor(i / kolom);
		const px = x + 8 + kol * lebarSel;
		const py = y + bar * tinggi;
		doc.font('Helvetica').fontSize(8).fillColor(WARNA_ABU).text(r.label, px, py, { width: lebarSel - 16 });
		doc.font('Helvetica-Bold').fontSize(11).fillColor(WARNA_TEKS).text(r.nilai, px, py + 9, {
			width: lebarSel - 16,
		});
	});
	doc.y = y + tinggi * Math.ceil(dok.ringkasan.length / 2) + 4;
	doc.x = MARGIN;
}

export async function renderPdf(dok: Dokumen): Promise<Buffer> {
	const doc = new PDFDocument({
		size: 'A4',
		margin: MARGIN,
		bufferPages: true,
		info: {
			Title: `${dok.judul} — ${dok.usaha}`,
			Author: dok.usaha,
			Creator: 'Buku Usaha',
			CreationDate: new Date(),
		},
	});

	const potongan: Buffer[] = [];
	doc.on('data', (bagian: Buffer) => potongan.push(bagian));
	const selesai = new Promise<void>((ok, gagal) => {
		doc.on('end', () => ok());
		doc.on('error', gagal);
	});

	doc.font('Helvetica-Bold').fontSize(8).fillColor(WARNA_ABU).text(dok.usaha.toUpperCase(), MARGIN, MARGIN);
	doc.moveDown(0.2);
	doc.font('Helvetica-Bold').fontSize(18).fillColor(WARNA_TEKS).text(dok.judul);
	doc.font('Helvetica').fontSize(10).fillColor(WARNA_ABU).text(dok.periode);
	doc.fontSize(8).text(`Dibuat ${dok.dibuat}`);
	doc.moveDown(0.6);
	doc.save().moveTo(MARGIN, doc.y).lineTo(doc.page.width - MARGIN, doc.y).strokeColor(WARNA_GARIS).stroke().restore();
	doc.moveDown(0.8);

	gambarRingkasan(doc, dok);

	for (const tabel of dok.tabel) {
		doc.font('Helvetica-Bold').fontSize(11).fillColor(WARNA_TEKS).text(tabel.judul);
		doc.moveDown(0.3);
		if (tabel.baris.length === 0) {
			doc.font('Helvetica-Oblique').fontSize(9).fillColor(WARNA_ABU).text('Tidak ada data.');
			doc.moveDown(0.6);
		} else {
			gambarTabel(doc, tabel);
		}
		if (tabel.catatan) {
			doc.font('Helvetica-Oblique').fontSize(8).fillColor(WARNA_ABU).text(tabel.catatan);
			doc.moveDown(0.5);
		}
	}

	if (dok.catatan.length > 0) {
		doc.moveDown(0.4);
		for (const c of dok.catatan) {
			doc.font('Helvetica').fontSize(8.5).fillColor(WARNA_ABU).text(`• ${c}`);
		}
	}

	// Footer nomor halaman. Margin bawah dinolkan sementara supaya teks footer
	// di dasar halaman tidak memicu halaman baru.
	const marginBawah = doc.page.margins.bottom;
	doc.page.margins.bottom = 0;
	const rentang = doc.bufferedPageRange();
	for (let i = 0; i < rentang.count; i += 1) {
		doc.switchToPage(rentang.start + i);
		doc.font('Helvetica').fontSize(7.5).fillColor(WARNA_ABU);
		doc.text(`Halaman ${i + 1} dari ${rentang.count}`, MARGIN, doc.page.height - 32, {
			width: doc.page.width - MARGIN * 2,
			align: 'right',
			lineBreak: false,
		});
	}
	doc.page.margins.bottom = marginBawah;

	doc.end();
	await selesai;
	return Buffer.concat(potongan);
}
import type { Dokumen } from '../dokumen.ts';

// CSV untuk Excel Indonesia: UTF-8 dengan BOM dan pemisah titik koma.
// Angka ditulis mentah (tanpa titik ribuan, tanpa "Rp") supaya Excel membacanya
// sebagai angka, bukan teks. Tampilan rupiah ada di kolom "Tampilan".

function sel(nilai: string | number | undefined): string {
	if (nilai === undefined || nilai === null) return '""';
	const teks = typeof nilai === 'number' ? String(Math.trunc(nilai)) : String(nilai);
	return `"${teks.replace(/"/g, '""')}"`;
}

export function renderCsv(dok: Dokumen): Buffer {
	const baris: string[] = [];

	baris.push([sel('Laporan'), sel(dok.judul)].join(';'));
	baris.push([sel('Usaha'), sel(dok.usaha)].join(';'));
	baris.push([sel('Periode'), sel(dok.periode)].join(';'));
	baris.push([sel('Dibuat'), sel(dok.dibuat)].join(';'));
	baris.push('');

	baris.push(sel('Ringkasan'));
	baris.push([sel('Keterangan'), sel('Nilai'), sel('Tampilan')].join(';'));
	for (const r of dok.ringkasan) {
		baris.push([sel(r.label), sel(r.angka ?? ''), sel(r.nilai)].join(';'));
	}

	for (const tabel of dok.tabel) {
		baris.push('');
		baris.push(sel(tabel.judul));
		baris.push(tabel.kolom.map((k) => sel(k.label)).join(';'));
		for (const row of tabel.baris) {
			baris.push(row.map((v) => sel(v)).join(';'));
		}
		if (tabel.catatan) baris.push(sel(tabel.catatan));
	}

	if (dok.catatan.length > 0) {
		baris.push('');
		baris.push(sel('Catatan'));
		for (const c of dok.catatan) baris.push(sel(c));
	}

	const teks = `${baris.join('\r\n')}\r\n`;
	// BOM supaya Excel Windows membaca UTF-8 dengan benar.
	return Buffer.from(`\uFEFF${teks}`, 'utf8');
}
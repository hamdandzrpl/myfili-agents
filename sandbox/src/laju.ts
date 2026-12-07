import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

// Batas laju aksi berisiko (rencana §11). Disimpan di data/ctl/laju.json supaya
// bertahan antar restart; reset keras otomatis membuangnya karena seluruh data/
// dipindah ke folder sampah.
//
// Hitungan memakai jendela bergulir satu jam: setiap aksi menambah satu cap
// waktu, cap yang lebih tua dari satu jam dibuang.

export const BATAS_LAJU = {
	backup: 20,
	pulihkan: 3,
	restart: 5,
	matikan: 5,
	bersihkan: 5,
} as const;

export type JenisLaju = keyof typeof BATAS_LAJU;

export class LajuError extends Error {
	kode = 'batas_laju';
	sisa_detik: number;
	constructor(pesan: string, sisaDetik: number) {
		super(pesan);
		this.name = 'LajuError';
		this.sisa_detik = sisaDetik;
	}
}

type IsiLaju = Record<string, number[]>;

function akar(opsi?: { akar?: string }): string {
	return resolve(opsi?.akar ?? process.cwd());
}

function jalurLaju(a: string): string {
	return join(a, 'data', 'ctl', 'laju.json');
}

function baca(a: string): IsiLaju {
	const jalur = jalurLaju(a);
	if (!existsSync(jalur)) return {};
	try {
		const isi = JSON.parse(readFileSync(jalur, 'utf8')) as IsiLaju;
		return isi && typeof isi === 'object' ? isi : {};
	} catch {
		return {};
	}
}

function tulis(a: string, isi: IsiLaju): void {
	const jalur = jalurLaju(a);
	mkdirSync(dirname(jalur), { recursive: true });
	writeFileSync(jalur, JSON.stringify(isi, null, 2), 'utf8');
}

// Lempar LajuError kalau jatah dalam satu jam habis. Kalau lolos, cap waktu
// aksi ini langsung dicatat (pemanggil tidak perlu langkah kedua).
export function catatLaju(jenis: JenisLaju, opsi?: { akar?: string }): { dipakai: number; batas: number } {
	const a = akar(opsi);
	const batas = BATAS_LAJU[jenis];
	const sekarang = Date.now();
	const isi = baca(a);
	const segar = (isi[jenis] ?? []).filter((t) => Number.isFinite(t) && sekarang - t < 3_600_000);

	if (segar.length >= batas) {
		const tertua = Math.min(...segar);
		const sisa = Math.ceil((3_600_000 - (sekarang - tertua)) / 1000);
		throw new LajuError(
			`Batas ${batas}x per jam untuk "${jenis}" tercapai. Coba lagi dalam ${Math.ceil(sisa / 60)} menit.`,
			sisa,
		);
	}

	isi[jenis] = [...segar, sekarang];
	tulis(a, isi);
	return { dipakai: isi[jenis]!.length, batas };
}

// Untuk laporan status: berapa jatah yang sudah terpakai dalam satu jam.
export function sisaLaju(opsi?: { akar?: string }): Record<JenisLaju, number> {
	const a = akar(opsi);
	const isi = baca(a);
	const sekarang = Date.now();
	const hasil = {} as Record<JenisLaju, number>;
	for (const jenis of Object.keys(BATAS_LAJU) as JenisLaju[]) {
		const segar = (isi[jenis] ?? []).filter((t) => Number.isFinite(t) && sekarang - t < 3_600_000);
		hasil[jenis] = Math.max(0, BATAS_LAJU[jenis] - segar.length);
	}
	return hasil;
}

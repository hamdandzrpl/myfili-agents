import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { antreKeDev } from '../notifikasi.ts';
import { catatLaju } from '../laju.ts';

// Pembersihan berkas turunan: data/masuk (kiriman user) dan data/ekspor (hasil
// laporan). Dua langkah: pratinjau dulu (tidak menghapus apa pun), lalu hapus
// dengan kode sekali pakai. Tidak menyentuh database, backup, restore, ctl.

const MASA_KODE_MS = 10 * 60 * 1000;

export class BerkasError extends Error {
	kode: string;
	constructor(kode: string, pesan: string) {
		super(pesan);
		this.name = 'BerkasError';
		this.kode = kode;
	}
}

export type BerkasLama = { jalur: string; relatif: string; ukuran: number; umur_hari: number };

function akar(opsi?: { akar?: string }): string {
	return resolve(opsi?.akar ?? process.cwd());
}

function dirCtl(a: string): string {
	return join(a, 'data', 'ctl');
}

function tulisJson(jalur: string, isi: unknown): void {
	mkdirSync(dirname(jalur), { recursive: true });
	writeFileSync(jalur, JSON.stringify(isi, null, 2), 'utf8');
}

function kumpulkan(dir: string, awalan: string, batasMs: number): BerkasLama[] {
	const hasil: BerkasLama[] = [];
	if (!existsSync(dir)) return hasil;

	const jelajah = (d: string) => {
		for (const item of readdirSync(d, { withFileTypes: true })) {
			const penuh = join(d, item.name);
			if (item.isDirectory()) {
				jelajah(penuh);
				continue;
			}
			if (!item.isFile()) continue;
			try {
				const info = statSync(penuh);
				if (info.mtimeMs >= batasMs) continue;
				hasil.push({
					jalur: penuh,
					relatif: `${awalan}/${penuh.slice(dir.length + 1).split('\\').join('/')}`,
					ukuran: info.size,
					umur_hari: Math.floor((Date.now() - info.mtimeMs) / 86_400_000),
				});
			} catch {
				// Berkas hilang di tengah pemindaian: lewati.
			}
		}
	};
	jelajah(dir);
	return hasil;
}

export type PratinjauBersih = {
	hari: number;
	berkas: BerkasLama[];
	total_byte: number;
	kode: string;
	kedaluwarsa: string;
};

// Pratinjau wajib sebelum hapus. Kode disimpan di data/ctl/bersih.json.
export function pratinjauBersih(hari: number, opsi?: { akar?: string }): PratinjauBersih {
	const a = akar(opsi);
	const n = Math.max(1, Math.min(3650, Math.round(hari)));
	const batasMs = Date.now() - n * 86_400_000;
	const berkas = [
		...kumpulkan(join(a, 'data', 'masuk'), 'data/masuk', batasMs),
		...kumpulkan(join(a, 'data', 'ekspor'), 'data/ekspor', batasMs),
	];

	const kode = String(randomInt(0, 1_000_000)).padStart(6, '0');
	const kedaluwarsa = new Date(Date.now() + MASA_KODE_MS).toISOString();
	tulisJson(join(dirCtl(a), 'bersih.json'), {
		kode,
		hari: n,
		kedaluwarsa,
		berkas: berkas.map((b) => b.jalur),
	});

	return { hari: n, berkas, total_byte: berkas.reduce((s, b) => s + b.ukuran, 0), kode, kedaluwarsa };
}

export type HasilBersih = { ok: boolean; dihapus: number; total_byte: number };

// Hanya berkas yang tercatat di pratinjau yang dihapus, dan hanya kalau kode
// cocok dan belum kedaluwarsa. Path diperiksa tetap di bawah data/masuk atau
// data/ekspor, jadi pratinjau yang dimanipulasi pun tidak bisa keluar.
export function hapusBersih(kode: string, opsi?: { akar?: string }): HasilBersih {
	const a = akar(opsi);
	const jalur = join(dirCtl(a), 'bersih.json');
	if (!existsSync(jalur)) throw new BerkasError('tidak_ada_pratinjau', 'Belum ada pratinjau. Jalankan pratinjau dulu.');

	let isi: { kode: string; kedaluwarsa: string; berkas: string[] };
	try {
		isi = JSON.parse(readFileSync(jalur, 'utf8'));
	} catch {
		rmSync(jalur, { force: true });
		throw new BerkasError('pratinjau_rusak', 'Berkas pratinjau tidak bisa dibaca. Ulangi pratinjau.');
	}

	if (Date.parse(isi.kedaluwarsa) < Date.now()) {
		rmSync(jalur, { force: true });
		throw new BerkasError('kode_kedaluwarsa', 'Kode pembersihan sudah kedaluwarsa. Ulangi pratinjau.');
	}
	if (String(kode).trim() !== isi.kode) throw new BerkasError('kode_salah', 'Kode pembersihan tidak cocok.');

	// Batas 5x/jam dicatat setelah kode benar, sebelum berkas disentuh.
	catatLaju('bersihkan', opsi);

	const izin = [join(a, 'data', 'masuk'), join(a, 'data', 'ekspor')];
	let dihapus = 0;
	let total = 0;
	for (const b of isi.berkas) {
		const penuh = resolve(b);
		if (!izin.some((d) => penuh.startsWith(resolve(d) + sep))) continue;
		try {
			const info = statSync(penuh);
			rmSync(penuh, { force: true });
			dihapus += 1;
			total += info.size;
		} catch {
			// Sudah hilang: tidak dihitung.
		}
	}

	rmSync(jalur, { force: true });
	antreKeDev(`[DEV] Bersihkan berkas: ${dihapus} berkas (${Math.round(total / 1024)} KB) dihapus.`);
	return { ok: true, dihapus, total_byte: total };
}

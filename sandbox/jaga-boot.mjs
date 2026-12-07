// Penjaga boot untuk boot.mjs. Ditulis .mjs karena berjalan SEBELUM hasil build
// Flue. Uji mengimpor berkas ini langsung (test/uji-devtools-aksi.mjs).
//
// 1. boot.json: catat waktu boot dan berapa kali beruntun proses mati cepat
//    (< 90 detik). beruntun >= 3 -> devtools restart/matikan dimatikan untuk
//    boot itu (dibaca src/devtools/aksi.ts).
// 2. aksi-batal.json: hitung mundur restart yang tertinggal dari proses
//    sebelumnya DIBATALKAN, bukan dilanjutkan. App membaca berkas ini sekali
//    saat hidup lalu memberi tahu dev.
// 3. mati.json: permintaan mati dari devtools; channel tidak dinyalakan.

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const BATAS_HIDUP_MS = 90_000;
const BATAS_BOOT_LOOP = 3;

function ctl(akar) {
	return join(resolve(akar), 'data', 'ctl');
}

function baca(jalur) {
	if (!existsSync(jalur)) return undefined;
	try {
		return JSON.parse(readFileSync(jalur, 'utf8'));
	} catch {
		return undefined;
	}
}

function tulis(jalur, isi) {
	mkdirSync(dirname(jalur), { recursive: true });
	writeFileSync(jalur, JSON.stringify(isi, null, 2), 'utf8');
}

export function catatBoot(akar = process.cwd()) {
	const jalur = join(ctl(akar), 'boot.json');
	const lama = baca(jalur);
	const sekarang = new Date();
	const hidup = lama ? sekarang.getTime() - Date.parse(lama.terakhir) : Number.POSITIVE_INFINITY;
	const beruntun = lama && hidup < BATAS_HIDUP_MS ? Number(lama.beruntun ?? 0) + 1 : 0;

	tulis(jalur, { terakhir: sekarang.toISOString(), beruntun });
	if (beruntun >= BATAS_BOOT_LOOP) console.log('[dev] boot loop terdeteksi; devtools restart dimatikan');
	return { beruntun, diblokir: beruntun >= BATAS_BOOT_LOOP };
}

// Aksi hitung mundur yang tertinggal dipindah ke aksi-batal.json. App yang
// membaca dan memberi tahu dev, karena antrean notifikasi hidup di dalam app.
export function batalkanAksiMenggantung(akar = process.cwd()) {
	const aksi = join(ctl(akar), 'aksi.json');
	if (!existsSync(aksi)) return undefined;
	const isi = baca(aksi);
	rmSync(aksi, { force: true });
	if (!isi) return undefined;
	tulis(join(ctl(akar), 'aksi-batal.json'), { ...isi, dibatalkan: new Date().toISOString() });
	return isi;
}

export function matiDiminta(akar = process.cwd()) {
	const isi = baca(join(ctl(akar), 'mati.json'));
	if (!isi) return undefined;
	return isi;
}

export { BATAS_BOOT_LOOP, BATAS_HIDUP_MS };

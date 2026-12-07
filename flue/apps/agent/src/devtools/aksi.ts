import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { antreKeDev } from '../notifikasi.ts';
import { catatLaju } from '../laju.ts';

// Aksi berisiko terhadap proses: restart dan matikan.
//
// Hitung mundur DISIMPAN di data/ctl/aksi.json, bukan hanya setTimeout, supaya
// proses yang mati di tengah hitung mundur tidak melanjutkan aksi secara buta:
// boot.mjs memindahkannya ke aksi-batal.json dan modul ini memberi tahu dev.
//
// Penjaga boot-loop: data/ctl/boot.json {terakhir, beruntun} ditulis
// jaga-boot.mjs. beruntun >= 3 -> restart dan matikan ditolak untuk boot itu.

const BATAS_BOOT_LOOP = 3;
const JEDA_MIN = 30;
const JEDA_MAKS = 300;

export type Aksi = { jenis: 'restart' | 'matikan'; jatuh_tempo: string; alasan: string; dibuat: string };

export class AksiError extends Error {
	kode: string;
	constructor(kode: string, pesan: string) {
		super(pesan);
		this.name = 'AksiError';
		this.kode = kode;
	}
}

function akar(opsi?: { akar?: string }): string {
	return resolve(opsi?.akar ?? process.cwd());
}

function dirCtl(a: string): string {
	return join(a, 'data', 'ctl');
}

function bacaJson<T>(jalur: string): T | undefined {
	if (!existsSync(jalur)) return undefined;
	try {
		return JSON.parse(readFileSync(jalur, 'utf8')) as T;
	} catch {
		return undefined;
	}
}

function tulisJson(jalur: string, isi: unknown): void {
	mkdirSync(dirname(jalur), { recursive: true });
	writeFileSync(jalur, JSON.stringify(isi, null, 2), 'utf8');
}

// Dibaca dari boot.json yang ditulis jaga-boot.mjs.
export function statusBoot(opsi?: { akar?: string }): { beruntun: number; diblokir: boolean } {
	const boot = bacaJson<{ beruntun?: number }>(join(dirCtl(akar(opsi)), 'boot.json'));
	const beruntun = Number(boot?.beruntun ?? 0);
	return { beruntun, diblokir: beruntun >= BATAS_BOOT_LOOP };
}

export function bacaAksi(opsi?: { akar?: string }): Aksi | undefined {
	return bacaJson<Aksi>(join(dirCtl(akar(opsi)), 'aksi.json'));
}

let timer: ReturnType<typeof setTimeout> | undefined;

export type HasilRestart = { ok: boolean; jatuh_tempo: string; detik: number; pesan: string };

export function restartServer(
	tundaDetik = 60,
	alasan = '',
	opsi: { akar?: string; keluar?: (kode: number) => void } = {},
): HasilRestart {
	const boot = statusBoot(opsi);
	if (boot.diblokir) {
		throw new AksiError('boot_loop', 'Restart dinonaktifkan: boot loop terdeteksi. Periksa log panel dulu.');
	}
	if (!alasan.trim()) throw new AksiError('alasan_kosong', 'Alasan restart wajib diisi.');
	if (bacaAksi(opsi)) throw new AksiError('aksi_berjalan', 'Sudah ada hitung mundur berjalan. Batalkan dulu.');

	// Batas 5x/jam dicatat setelah semua gerbang lain lolos, supaya penolakan
	// karena alasan kosong atau boot loop tidak menghabiskan jatah.
	catatLaju('restart', opsi);

	const detik = Math.min(JEDA_MAKS, Math.max(JEDA_MIN, Math.round(tundaDetik)));
	const jatuhTempo = new Date(Date.now() + detik * 1000).toISOString();
	tulisJson(join(dirCtl(akar(opsi)), 'aksi.json'), {
		jenis: 'restart',
		jatuh_tempo: jatuhTempo,
		alasan: alasan.trim(),
		dibuat: new Date().toISOString(),
	} satisfies Aksi);

	antreKeDev(`[DEV] Restart dijadwalkan dalam ${detik} detik. Alasan: ${alasan.trim()}`);
	jadwalkan(detik, () => {
		rmSync(join(dirCtl(akar(opsi)), 'aksi.json'), { force: true });
		antreKeDev('[DEV] Restart sekarang.');
		(opsi.keluar ?? ((kode: number) => process.exit(kode)))(0);
	});

	return { ok: true, jatuh_tempo: jatuhTempo, detik, pesan: `Restart dalam ${detik} detik.` };
}

function jadwalkan(detik: number, fn: () => void): void {
	if (timer) clearTimeout(timer);
	timer = setTimeout(fn, detik * 1000);
	timer.unref?.();
}

export function batalkanRestart(opsi?: { akar?: string }): { ok: boolean; dibatalkan: boolean } {
	const ada = existsSync(join(dirCtl(akar(opsi)), 'aksi.json'));
	if (timer) {
		clearTimeout(timer);
		timer = undefined;
	}
	rmSync(join(dirCtl(akar(opsi)), 'aksi.json'), { force: true });
	return { ok: true, dibatalkan: ada };
}

// Menulis data/ctl/mati.json; boot berikutnya tidak menyalakan channel.
export function matikanServer(
	alasan = '',
	opsi: { akar?: string; keluar?: (kode: number) => void } = {},
): { ok: boolean; pesan: string } {
	const boot = statusBoot(opsi);
	if (boot.diblokir) {
		throw new AksiError('boot_loop', 'Matikan dinonaktifkan: boot loop terdeteksi. Periksa log panel dulu.');
	}
	if (!alasan.trim()) throw new AksiError('alasan_kosong', 'Alasan wajib diisi.');
	catatLaju('matikan', opsi);

	tulisJson(join(dirCtl(akar(opsi)), 'mati.json'), {
		dibuat: new Date().toISOString(),
		alasan: alasan.trim(),
		catatan: 'Hapus berkas ini sebelum start lagi untuk menyalakan channel.',
	});
	antreKeDev(`[DEV] Server dimatikan. Alasan: ${alasan.trim()}`);

	// Beri antrean waktu mengirim pesan sebelum proses berhenti.
	setTimeout(() => (opsi.keluar ?? ((kode: number) => process.exit(kode)))(0), 3_000).unref?.();
	return { ok: true, pesan: 'Server akan berhenti. Boot berikutnya tidak menyalakan channel.' };
}

// Dipanggil sekali saat app hidup: laporkan aksi yang dibatalkan boot.mjs.
export function laporkanAksiDibatalkan(opsi?: { akar?: string }): void {
	const jalur = join(dirCtl(akar(opsi)), 'aksi-batal.json');
	const isi = bacaJson<Aksi & { dibatalkan?: string }>(jalur);
	if (!isi) return;
	rmSync(jalur, { force: true });
	antreKeDev(
		`[DEV] Aksi "${isi.jenis}" dari proses sebelumnya dibatalkan karena server berhenti di tengah hitung mundur. Alasan semula: ${isi.alasan}`,
	);
}

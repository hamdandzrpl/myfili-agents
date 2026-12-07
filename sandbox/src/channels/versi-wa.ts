import { fetchLatestBaileysVersion, fetchLatestWaWebVersion } from 'baileys';

// Versi klien WhatsApp Web yang diumumkan saat handshake.
//
// Kenapa modul terpisah: WhatsApp menolak versi klien yang terlalu tua dengan
// kode 405 ("Connection Failure", client_too_old) SEBELUM QR dibuat. Gejalanya
// menyesatkan: auth_state dihapus, restart berkali-kali, tetap 405 dan tanpa QR
// — seolah masalah pairing, padahal masalah versi.
//
// fetchLatestBaileysVersion() membaca konstanta dari repo Baileys, yang bisa
// tertinggal berhari-hari (dan sejak 2026-11-30 ditolak WhatsApp). Fungsi itu
// juga mengembalikan isLatest: true walau nilainya basi. Karena itu urutannya:
//
//   1. fetchLatestWaWebVersion()  -> client_revision langsung dari sw.js WhatsApp
//   2. fetchLatestBaileysVersion() -> konstanta repo, hanya kalau isLatest
//   3. versi bawaan modul         -> jaring terakhir, dicatat sebagai peringatan
//
// Hasil disimpan 1 jam di memori supaya reconnect cepat tidak menembak jaringan
// berkali-kali. Tidak ada nilai yang ditulis ke disk: kalau WhatsApp naik versi,
// proses berikutnya langsung memakai versi baru.

export type VersiWa = [number, number, number];

export type SumberVersi = 'waweb' | 'baileys' | 'bawaan';

export type HasilVersi = {
	version: VersiWa;
	sumber: SumberVersi;
	// Diisi kalau sumber terbaik gagal; dipakai untuk log, bukan untuk keputusan.
	catatan?: string;
};

type JawabanVersi = { version?: unknown; isLatest?: boolean; error?: unknown };

const UMUR_CACHE_MS = 60 * 60 * 1000;

let cache: { hasil: HasilVersi; waktu: number } | undefined;

function versiSah(nilai: unknown): nilai is VersiWa {
	return (
		Array.isArray(nilai) &&
		nilai.length === 3 &&
		nilai.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
	);
}

function pesanGalat(error: unknown): string {
	if (!error) return 'tanpa keterangan';
	if (error instanceof Error) return error.message;
	const obj = error as { message?: unknown };
	return typeof obj?.message === 'string' ? obj.message : String(error);
}

// Dipecah dari versiWhatsApp supaya bisa diuji tanpa jaringan.
export async function pilihVersi(
	ambilWaWeb: () => Promise<JawabanVersi>,
	ambilBaileys: () => Promise<JawabanVersi>,
	bawaan: VersiWa,
): Promise<HasilVersi> {
	const catatan: string[] = [];

	try {
		const hasil = await ambilWaWeb();
		// isLatest wajib: saat fetch gagal, fungsi Baileys mengembalikan versi
		// bawaan dengan isLatest false, dan memakainya berarti kembali ke
		// masalah yang sedang kita hindari.
		if (hasil?.isLatest && versiSah(hasil.version)) {
			return { version: hasil.version, sumber: 'waweb' };
		}
		catatan.push(`waweb: ${hasil?.error ? pesanGalat(hasil.error) : 'bukan versi terbaru'}`);
	} catch (error) {
		catatan.push(`waweb: ${pesanGalat(error)}`);
	}

	try {
		const hasil = await ambilBaileys();
		if (hasil?.isLatest && versiSah(hasil.version)) {
			return { version: hasil.version, sumber: 'baileys', catatan: catatan.join('; ') || undefined };
		}
		catatan.push(`baileys: ${hasil?.error ? pesanGalat(hasil.error) : 'bukan versi terbaru'}`);
	} catch (error) {
		catatan.push(`baileys: ${pesanGalat(error)}`);
	}

	return {
		version: bawaan,
		sumber: 'bawaan',
		catatan: catatan.join('; ') || 'semua sumber gagal',
	};
}

export async function versiWhatsApp(opsi: { paksa?: boolean } = {}): Promise<HasilVersi> {
	// Jalan darurat: WA_WEB_VERSION=2.3000.1057578925 di .env dipakai apa adanya
	// tanpa menyentuh jaringan. Berguna kalau server tidak bisa menghubungi
	// web.whatsapp.com tapi WhatsApp tetap menolak versi bawaan.
	const paksa = process.env.WA_WEB_VERSION?.trim();
	if (paksa) {
		const bagian = paksa.split('.').map((n) => Number(n.trim()));
		if (bagian.length === 3 && bagian.every((n) => Number.isFinite(n) && n > 0)) {
			return { version: bagian as VersiWa, sumber: 'waweb', catatan: 'dari WA_WEB_VERSION' };
		}
		console.warn(`[wa] WA_WEB_VERSION tidak sah: "${paksa}" (harus 2.3000.<angka>); diabaikan.`);
	}

	if (!opsi.paksa && cache && Date.now() - cache.waktu < UMUR_CACHE_MS) {
		return cache.hasil;
	}

	// Versi bawaan diambil dari jawaban fetchLatestBaileysVersion saat gagal;
	// kalau itu pun melempar, pakai angka yang tertanam di Baileys saat ini.
	const bawaan: VersiWa = [2, 3000, 1043857760];

	const hasil = await pilihVersi(
		() => fetchLatestWaWebVersion() as Promise<JawabanVersi>,
		async () => {
			const r = (await fetchLatestBaileysVersion()) as JawabanVersi;
			if (!r?.isLatest && versiSah(r?.version)) bawaan.splice(0, 3, ...r.version);
			return r;
		},
		bawaan,
	);

	cache = { hasil, waktu: Date.now() };
	return hasil;
}

// Dipakai uji: bersihkan cache antar kasus.
export function lupakanCacheVersi(): void {
	cache = undefined;
}

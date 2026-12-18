import type { ILogger } from 'baileys';

// Penyaring log Baileys. Tanpa ini console panel dipenuhi JSON mentah satu baris
// per pesan: "Failed to decrypt message", "No matching sessions found", "Over
// 2000 messages into the future". Semuanya NORMAL: itu pesan lama yang
// dikirim ulang WhatsApp dan tidak bisa didekripsi karena kuncinya sudah tidak
// ada. Bot tetap bekerja; yang penuh hanya layar console.
//
// Kebijakan:
//   1. Kebisingan yang sudah dikenal tidak pernah dicetak, hanya dihitung.
//   2. Hitungannya diringkas jadi SATU baris tiap beberapa menit.
//   3. Galat yang belum dikenal tetap muncul, satu baris, tanpa stack JSON raksasa.
//   4. WA_LOG_LEVEL=silent mematikan semuanya; info/debug untuk menelusuri.
//
// Modul ini tidak menyentuh isi pesan user dan tidak mengubah perilaku bot.

export type TingkatLogWa = 'silent' | 'error' | 'warn' | 'info' | 'debug';

const URUTAN: Record<TingkatLogWa, number> = {
	silent: 0,
	error: 1,
	warn: 2,
	info: 3,
	debug: 4,
};

// Jeda ringkasan. Cukup jarang supaya console tetap tenang, cukup sering supaya
// kalau memang ada badai pesan, kejadiannya tetap kelihatan.
const JEDA_RINGKAS_MS = 5 * 60 * 1000;

// Pola kebisingan yang dikenal. Urutannya penting: yang cocok lebih dulu menang.
// "messages into the future" didahulukan daripada pola sesi, karena Baileys
// membungkusnya sebagai SessionError padahal sebabnya soal stempel waktu.
const KENAL: Array<{ kategori: string; pola: RegExp }> = [
	{ kategori: 'masa-depan', pola: /messages into the future|not in the future/i },
	{ kategori: 'dekripsi', pola: /failed to decrypt|no matching sessions|bad mac/i },
	{ kategori: 'sesi', pola: /sessionerror|closing (open )?session|session already closed|prekey/i },
	{ kategori: 'retry', pola: /retry receipt/i },
];

const KETERANGAN: Record<string, string> = {
	dekripsi: 'pesan lama tidak bisa dibaca (kunci sudah tidak ada, wajar)',
	'masa-depan': 'stempel waktu pesan dari server tidak cocok (wajar)',
	sesi: 'pergantian sesi enkripsi',
	retry: 'permintaan kirim ulang dari WhatsApp',
};

const hitungan = new Map<string, number>();
const galatBaru = new Map<string, number>();
let timerRingkas: ReturnType<typeof setInterval> | undefined;

export function tingkatLogWa(): TingkatLogWa {
	const nilai = process.env.WA_LOG_LEVEL?.trim().toLowerCase();
	if (nilai === 'silent' || nilai === 'error' || nilai === 'warn' || nilai === 'info' || nilai === 'debug') {
		return nilai;
	}
	// Bawaan: hanya galat yang belum dikenal yang dicetak. Kebisingan diringkas.
	return 'warn';
}

function kategori(teks: string): string | undefined {
	for (const { kategori: nama, pola } of KENAL) {
		if (pola.test(teks)) return nama;
	}
	return undefined;
}

// Ambil satu kalimat yang bisa dibaca dari argumen Baileys. Argumennya bisa
// berupa objek konteks (level/time/pid/...) atau galat. Yang dicetak hanya
// pesannya, bukan seluruh JSON.
function pesanDari(obj: unknown, pesan?: string): string {
	if (typeof pesan === 'string' && pesan.trim()) return pesan.trim();
	if (typeof obj === 'string') return obj;
	if (obj && typeof obj === 'object') {
		const isi = obj as { msg?: unknown; message?: unknown; err?: unknown };
		if (typeof isi.msg === 'string') return isi.msg;
		if (typeof isi.message === 'string') return isi.message;
		const galat = isi.err as { message?: unknown } | undefined;
		if (typeof galat?.message === 'string') return galat.message;
	}
	return '';
}

function catat(nama: string): void {
	const lama = hitungan.get(nama) ?? 0;
	hitungan.set(nama, lama + 1);
	if (timerRingkas) return;
	// Ringkasan pertama baru dibuat saat kebisingan benar-benar muncul, jadi
	// proses tanpa gangguan tidak punya timer menganggur.
	timerRingkas = setInterval(ringkas, JEDA_RINGKAS_MS);
	timerRingkas.unref?.();
}

// Cetak ringkasan lalu kosongkan hitungan. Diekspor untuk uji.
export function ringkas(paksa = false): string | undefined {
	if (hitungan.size === 0) return undefined;
	const bagian: string[] = [];
	for (const [nama, jumlah] of hitungan) {
		bagian.push(`${jumlah}x ${KETERANGAN[nama] ?? nama}`);
	}
	hitungan.clear();
	const teks = `[wa] diringkas (${JEDA_RINGKAS_MS / 60_000} menit terakhir): ${bagian.join('; ')}. Ini bukan kegagalan bot.`;
	if (paksa || tingkatLogWa() !== 'silent') console.log(teks);
	return teks;
}

// Ringkasan galat yang tidak dikenal, supaya galat yang berulang tidak
// membanjiri console tapi tetap terlihat jumlahnya.
export function ringkasGalatBaru(): string | undefined {
	if (galatBaru.size === 0) return undefined;
	const bagian = [...galatBaru].map(([pesan, jumlah]) => (jumlah > 1 ? `${pesan} (${jumlah}x)` : pesan));
	galatBaru.clear();
	return bagian.join('; ');
}

function cetak(tingkat: TingkatLogWa, obj: unknown, pesan?: string): void {
	const batas = URUTAN[tingkatLogWa()];
	if (batas === 0 || URUTAN[tingkat] > batas) return;

	const teks = pesanDari(obj, pesan);
	if (!teks) return;

	// Kebisingan: hitung saja, jangan pernah dicetak satu per satu.
	if (kategori(teks)) {
		catat(kategori(teks)!);
		return;
	}

	if (tingkat === 'error' || tingkat === 'warn') {
		// Galat asli: tampilkan sekali, satu baris. Yang sama berulang dihitung.
		const lama = galatBaru.get(teks);
		if (lama !== undefined) {
			galatBaru.set(teks, lama + 1);
			return;
		}
		galatBaru.set(teks, 1);
		console.warn(`[wa] ${teks}`);
		return;
	}

	// info/debug: dipakai hanya saat menelusuri masalah, jadi apa adanya.
	console.log(`[wa] ${teks}`);
}

export function buatLoggerWa(): ILogger {
	const dasar = {
		level: tingkatLogWa(),
		child: () => buatLoggerWa(),
		trace: (obj: unknown, pesan?: string) => cetak('debug', obj, pesan),
		debug: (obj: unknown, pesan?: string) => cetak('debug', obj, pesan),
		info: (obj: unknown, pesan?: string) => cetak('info', obj, pesan),
		warn: (obj: unknown, pesan?: string) => cetak('warn', obj, pesan),
		error: (obj: unknown, pesan?: string) => cetak('error', obj, pesan),
	};
	return dasar;
}

// Dipakai uji: kosongkan hitungan antar-kasus.
export function kosongkanHitungan(): void {
	hitungan.clear();
	galatBaru.clear();
}
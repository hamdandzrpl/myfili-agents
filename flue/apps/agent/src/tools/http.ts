// Utilitas transport untuk tool internet.
// Isinya hanya hal teknis: alamat Jina Reader, header, batas waktu, dan pembacaan
// pesan error dari badan JSON. Tidak ada keputusan tentang isi jawaban di sini.

export const USER_AGENT =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// Jina Reader mengunjungi halaman (atau beberapa halaman sekaligus saat mencari),
// jadi batas waktunya lebih longgar daripada satu permintaan HTTP biasa.
export const BATAS_WAKTU_MS = 45_000;

export const JINA_CARI = 'https://s.jina.ai/';
export const JINA_BACA = 'https://r.jina.ai/';

// Key dibaca saat tool dipanggil, bukan saat modul dimuat, supaya .env yang dibaca
// boot.mjs tetap terpakai dan perubahan env saat uji tidak butuh restart.
export function kunciJina(): string | undefined {
	const kunci = process.env.JINA_API_KEY?.trim();
	return kunci && kunci.length > 0 ? kunci : undefined;
}

export type HasilJina = { status: number; url: string; teks: string; tipe: string };

export async function ambilJina(
	alamat: string,
	opsi: { signal?: AbortSignal } = {},
): Promise<HasilJina> {
	const kunci = kunciJina();
	const sinyal = AbortSignal.any([
		AbortSignal.timeout(BATAS_WAKTU_MS),
		...(opsi.signal ? [opsi.signal] : []),
	]);
	const respons = await fetch(alamat, {
		method: 'GET',
		redirect: 'follow',
		signal: sinyal,
		headers: {
			// text/plain = Markdown bersih, bukan JSON. Lebih sedikit pembungkus.
			accept: 'text/plain',
			// Tanpa key, Jina masih melayani sebagian permintaan secara anonim; kalau
			// ditolak, pesan 401-nya jelas. Header dikirim hanya kalau key ada.
			...(kunci ? { authorization: `Bearer ${kunci}` } : {}),
			// Gambar tidak dibutuhkan model teks; membuangnya menghemat token.
			'x-retain-images': 'none',
			'user-agent': USER_AGENT,
		},
	});
	const teks = await respons.text();
	return {
		status: respons.status,
		url: respons.url || alamat,
		teks,
		tipe: (respons.headers.get('content-type') ?? '').toLowerCase(),
	};
}

// Keadaan kegagalan, dipakai model untuk memilih kalimat. Kode tidak menyusun
// kalimatnya; ini hanya label supaya model tahu apa yang sebenarnya terjadi.
export type Keadaan =
	| 'kuota_habis'
	| 'kunci_tidak_valid'
	| 'dibatasi'
	| 'situs_menolak'
	| 'halaman_tidak_ada'
	| 'gangguan'
	| 'kosong';

// Kode status Jina (dari src/services/errors.ts):
//   40104 email belum verifikasi, 40201/40202/40203 kredit/kuota habis,
//   42903 rate limit, 40305 blokir domain, 422 domain tidak bisa di-resolve.
// Kredit/kuota dicek lebih dulu karena Jina bisa mengirimnya dengan 401/402/429.
export function klasifikasiStatus(status: number, pesan: string): Keadaan {
	const teks = pesan.toLowerCase();
	if (/credit|quota|balance|kuota|saldo/.test(teks)) return 'kuota_habis';
	if (status === 402) return 'kuota_habis';
	if (status === 401) return 'kunci_tidak_valid';
	if (status === 403 && teks.includes('authentication')) return 'kunci_tidak_valid';
	if (status === 429) return 'dibatasi';
	if (status === 403) return 'situs_menolak';
	if (status === 404 || status === 422) return 'halaman_tidak_ada';
	return 'gangguan';
}

// Badan error Jina berbentuk JSON: { "message": "...", "readableMessage": "..." }.
// Kalau bentuknya lain (mis. HTML dari proxy), kembalikan potongan teks apa adanya
// supaya pesan di output tool tetap bisa dipakai untuk menelusuri masalah.
export function pesanErrorJina(teks: string): string {
	const potong = teks.trim();
	if (potong.length === 0) return 'tanpa keterangan';
	try {
		const data = JSON.parse(potong) as { message?: unknown; readableMessage?: unknown };
		const pesan =
			typeof data.message === 'string'
				? data.message
				: typeof data.readableMessage === 'string'
					? data.readableMessage
					: '';
		if (pesan.length > 0) return pesan;
	} catch {
		// bukan JSON; jatuh ke potongan teks di bawah
	}
	return potong.replace(/\s+/g, ' ').slice(0, 300);
}

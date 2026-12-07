import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import { JINA_CARI, ambilJina, klasifikasiStatus, kunciJina, pesanErrorJina, type Keadaan } from './http.ts';

// Tool pencarian web lewat Jina AI Reader (s.jina.ai).
// Reader yang mencari, membuka, dan merapikan hasilnya jadi Markdown bersih; kode di
// sini hanya memecah daftar itu jadi judul/URL/cuplikan. Kalau Jina menolak atau tidak
// memberi hasil, tool mengembalikan daftar kosong + catatan; model yang memutuskan
// cara menjawab user, bukan kode ini.

type Hasil = { judul: string; url: string; cuplikan: string };

const PANJANG_CUPLIKAN = 400;

export type JawabanCari = {
	kueri: string;
	hasil: Hasil[];
	sumber: string;
	// Label kegagalan supaya model tahu apa yang terjadi tanpa membaca status HTTP.
	// Kode tidak menyusun kalimat jawaban; itu tugas model.
	keadaan?: Keadaan;
	catatan?: string;
};

function rapikan(teks: string): string {
	return teks.replace(/\s+/g, ' ').trim();
}

function potong(teks: string, batas: number): string {
	const bersih = rapikan(teks);
	return bersih.length > batas ? `${bersih.slice(0, batas).trimEnd()}...` : bersih;
}

// Bentuk teks Jina (Accept: text/plain) untuk setiap hasil:
//
//   [1] Title: Judul halaman
//   [1] URL Source: https://contoh.com/halaman
//   [1] Description: ringkasan
//
//   <isi halaman dalam Markdown>
//
// Isi halaman bisa sangat panjang, jadi hanya judul, URL, dan deskripsi yang diambil.
function uraiTeks(teks: string, batas: number): Hasil[] {
	const hasil: Hasil[] = [];
	const potongan = teks.split(/(?=^\[\d+\]\s*Title:)/m);

	for (const bagian of potongan) {
		if (hasil.length >= batas) break;
		const judul = bagian.match(/^\[\d+\]\s*Title:\s*(.+)$/m);
		const url = bagian.match(/^\[\d+\]\s*URL Source:\s*(\S+)/m);
		if (!url?.[1]) continue;
		if (!/^https?:\/\//i.test(url[1])) continue;
		const deskripsi = bagian.match(
			/^\[\d+\]\s*Description:\s*([\s\S]*?)(?=\n\[\d+\]\s|\n\s*\n|$)/m,
		);
		hasil.push({
			url: url[1],
			judul: judul ? rapikan(judul[1]).slice(0, 200) : url[1],
			cuplikan: deskripsi ? potong(deskripsi[1], PANJANG_CUPLIKAN) : '',
		});
	}

	return hasil;
}

// Kalau Jina membalas JSON (Accept diturunkan oleh proxy/CDN), bentuknya array objek
// dengan title/url/description. Isi halaman (content) sengaja dibuang.
function uraiJson(teks: string, batas: number): Hasil[] {
	let data: unknown;
	try {
		data = JSON.parse(teks);
	} catch {
		return [];
	}
	const daftar = Array.isArray(data)
		? data
		: Array.isArray((data as { data?: unknown })?.data)
			? ((data as { data: unknown[] }).data)
			: [];
	const hasil: Hasil[] = [];
	for (const item of daftar) {
		if (hasil.length >= batas) break;
		if (!item || typeof item !== 'object') continue;
		const { title, url, description } = item as {
			title?: unknown;
			url?: unknown;
			description?: unknown;
		};
		if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) continue;
		hasil.push({
			url,
			judul: typeof title === 'string' && title.trim().length > 0 ? rapikan(title).slice(0, 200) : url,
			cuplikan: typeof description === 'string' ? potong(description, PANJANG_CUPLIKAN) : '',
		});
	}
	return hasil;
}

export async function cariWeb(
	kueri: string,
	batas: number,
	signal: AbortSignal | undefined,
	log: { warn: (pesan: string) => void },
): Promise<JawabanCari> {
	if (!kunciJina()) {
		return {
			kueri,
			hasil: [],
			sumber: 'jina',
			keadaan: 'kunci_tidak_valid',
			catatan:
				'JINA_API_KEY belum diisi di environment, jadi pencarian tidak bisa dijalankan. ' +
				'Isi JINA_API_KEY di .env lalu restart.',
		};
	}

	try {
		const { status, teks, tipe } = await ambilJina(
			`${JINA_CARI}${encodeURIComponent(kueri)}`,
			{ signal },
		);

		if (status < 200 || status >= 300) {
			const pesan = pesanErrorJina(teks);
			log.warn(`[web_search] Jina membalas ${status}: ${pesan}`);
			return {
				kueri,
				hasil: [],
				sumber: 'jina',
				keadaan: klasifikasiStatus(status, pesan),
				catatan: `Jina menolak pencarian (status ${status}): ${pesan}`,
			};
		}

		// Utamakan bentuk teks (Markdown). JSON hanya jalur cadangan kalau proxy/CDN
		// mengabaikan header Accept dan membalas objek.
		const hasil = uraiTeks(teks, batas);
		const cadangan = hasil.length > 0 ? hasil : uraiJson(teks, batas);
		if (cadangan.length === 0) {
			log.warn('[web_search] Jina membalas tanpa hasil yang bisa dibaca');
			return {
				kueri,
				hasil: [],
				sumber: 'jina',
				keadaan: 'kosong',
				catatan:
					'Jina membalas tanpa hasil yang bisa dibaca untuk kueri ini. ' +
					`Cuplikan balasan: ${potong(teks, 200) || 'kosong'}`,
			};
		}

		return { kueri, hasil: cadangan, sumber: 'jina' };
	} catch (error) {
		const pesan = error instanceof Error ? error.message : String(error);
		log.warn(`[web_search] gagal: ${pesan}`);
		return {
			kueri,
			hasil: [],
			sumber: 'jina',
			keadaan: 'gangguan',
			catatan: `Pencarian gagal: ${pesan}`,
		};
	}
}

export const webSearch = defineTool({
	name: 'web_search',
	description:
		'Cari di internet dan kembalikan daftar hasil (judul, URL, cuplikan). ' +
		'Pakai untuk informasi terbaru, berita, harga, jadwal, atau hal yang tidak kamu yakini. ' +
		'Setelah dapat hasil, panggil web_fetch pada URL yang paling relevan untuk membaca isinya.',
	input: v.object({
		query: v.pipe(v.string(), v.minLength(1)),
		jumlah: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(10)), 5),
	}),
	timeoutMs: 90_000,
	annotations: { readOnlyHint: true, openWorldHint: true },
	run: async ({ data, signal, log }) => {
		const jawaban = await cariWeb(data.query, data.jumlah, signal, log);
		return { output: jawaban };
	},
});

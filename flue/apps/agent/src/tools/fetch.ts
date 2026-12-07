import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import { JINA_BACA, ambilJina, klasifikasiStatus, kunciJina, pesanErrorJina, type Keadaan } from './http.ts';

// Tool untuk membaca satu halaman lewat Jina AI Reader (r.jina.ai).
// Jina yang mengunduh halaman, menjalankan JavaScript kalau perlu, dan mengubahnya
// jadi Markdown bersih; kode di sini hanya memisahkan judul dari isi dan memotong
// panjangnya. PDF dan dokumen Office juga dibaca Jina, jadi tidak perlu penanganan
// khusus di sini.

export type JawabanFetch = {
	url: string;
	status: number;
	tipe: string;
	judul?: string;
	teks: string;
	dipotong: boolean;
	// Label kegagalan supaya model tahu apa yang terjadi tanpa membaca status HTTP.
	// Kode tidak menyusun kalimat jawaban; itu tugas model.
	keadaan?: Keadaan;
	catatan?: string;
};

// Bentuk balasan Jina (Accept: text/plain):
//
//   Title: Judul halaman
//
//   URL Source: https://contoh.com/halaman
//
//   Published Time: ...
//
//   Markdown Content:
//   <isi halaman>
//
// Isi diambil setelah penanda "Markdown Content:"; kalau penanda tidak ada (mis. balasan
// sudah berupa Markdown polos), seluruh teks dipakai apa adanya.
function pisahkanBalasan(teks: string): { judul?: string; isi: string } {
	const judul = teks.match(/^Title:\s*(.+)$/m);
	const penanda = teks.match(/^Markdown Content:\s*$/m);
	const isi = penanda?.index !== undefined ? teks.slice(penanda.index + penanda[0].length) : teks;
	const judulBersih = judul ? judul[1].replace(/\s+/g, ' ').trim() : '';
	return {
		...(judulBersih.length > 0 ? { judul: judulBersih.slice(0, 200) } : {}),
		isi: isi.replace(/^\s*\n/, '').trimEnd(),
	};
}

export async function ambilUrl(
	urlMentah: string,
	batasKarakter: number,
	signal: AbortSignal | undefined,
	log: { warn: (pesan: string) => void },
): Promise<JawabanFetch> {
	let url: URL;
	try {
		url = new URL(urlMentah.trim());
	} catch {
		return {
			url: urlMentah,
			status: 0,
			tipe: '',
			teks: '',
			dipotong: false,
			catatan: 'URL tidak valid. Sertakan alamat lengkap, mis. https://contoh.com/halaman.',
		};
	}

	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		return {
			url: url.href,
			status: 0,
			tipe: '',
			teks: '',
			dipotong: false,
			catatan: `Hanya http/https yang didukung, bukan ${url.protocol}`,
		};
	}

	if (!kunciJina()) {
		log.warn(
			'[web_fetch] JINA_API_KEY kosong; memakai akses anonim Jina (kuota lebih kecil dan bisa ditolak).',
		);
	}

	try {
		const { status, teks, tipe } = await ambilJina(`${JINA_BACA}${url.href}`, { signal });

		if (status < 200 || status >= 300) {
			const pesan = pesanErrorJina(teks);
			log.warn(`[web_fetch] Jina membalas ${status} untuk ${url.href}: ${pesan}`);
			return {
				url: url.href,
				status,
				tipe,
				teks: '',
				dipotong: false,
				keadaan: klasifikasiStatus(status, pesan),
				catatan: `Gagal membuka halaman (status ${status}): ${pesan}`,
			};
		}

		const { judul, isi } = pisahkanBalasan(teks);
		const dipotong = isi.length > batasKarakter;

		return {
			url: url.href,
			status,
			tipe: tipe || 'text/markdown',
			...(judul ? { judul } : {}),
			teks: dipotong ? isi.slice(0, batasKarakter) : isi,
			dipotong,
			...(isi.length === 0
				? {
						keadaan: 'kosong',
						catatan: 'Jina membalas tanpa isi yang bisa dibaca untuk halaman ini.',
					}
				: {}),
		};
	} catch (error) {
		const pesan = error instanceof Error ? error.message : String(error);
		log.warn(`[web_fetch] gagal membuka ${url.href}: ${pesan}`);
		return {
			url: url.href,
			status: 0,
			tipe: '',
			teks: '',
			dipotong: false,
			keadaan: 'gangguan',
			catatan: `Gagal membuka halaman: ${pesan}`,
		};
	}
}

export const webFetch = defineTool({
	name: 'web_fetch',
	description:
		'Ambil isi satu halaman web (http/https) dan kembalikan isinya sebagai teks Markdown. ' +
		'Pakai untuk membaca detail dari URL hasil web_search atau URL yang dikirim user.',
	input: v.object({
		url: v.pipe(v.string(), v.minLength(1)),
		batasKarakter: v.optional(
			v.pipe(v.number(), v.integer(), v.minValue(500), v.maxValue(60_000)),
			12_000,
		),
	}),
	timeoutMs: 60_000,
	annotations: { readOnlyHint: true, openWorldHint: true },
	run: async ({ data, signal, log }) => {
		const jawaban = await ambilUrl(data.url, data.batasKarakter, signal, log);
		return { output: jawaban };
	},
});

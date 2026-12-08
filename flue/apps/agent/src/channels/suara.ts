// Transkripsi pesan suara WhatsApp lewat Groq (endpoint OpenAI-compatible).
//
// Modul ini transport saja: menerima buffer audio, mengembalikan teks. Tidak
// ada penafsiran isi, tidak ada routing kata kunci. Semua kegagalan (env kosong,
// berkas kebesaran, jaringan mati, API menolak) dikembalikan sebagai
// { ok: false, alasan }, BUKAN dilempar, supaya channel tetap bisa membalas
// dengan kalimat sopan dan bot tidak diam.

export type HasilSuara = { ok: true; teks: string } | { ok: false; alasan: string };

const ENDPOINT = 'https://api.groq.com/openai/v1/audio/transcriptions';
const BATAS_WAKTU_MS = 45_000;

export function suaraAktif(): boolean {
	return process.env.STT_ENABLED?.trim().toLowerCase() === 'true';
}

function batasByte(): number {
	const mb = Number(process.env.STT_MAKS_MB ?? 16);
	const aman = Number.isFinite(mb) && mb > 0 ? mb : 16;
	return Math.floor(aman * 1024 * 1024);
}

// Ekstensi dipakai Groq untuk menebak format; nama berkas di multipart harus
// punya akhiran yang dikenal. MIME WhatsApp untuk voice note biasanya ogg/opus.
function namaBerkas(mime: string): string {
	if (mime.includes('ogg')) return 'suara.ogg';
	if (mime.includes('mp4') || mime.includes('m4a')) return 'suara.m4a';
	if (mime.includes('mpeg') || mime.includes('mp3')) return 'suara.mp3';
	if (mime.includes('wav')) return 'suara.wav';
	if (mime.includes('webm')) return 'suara.webm';
	return 'suara.ogg';
}

export async function transkripSuara(buffer: Buffer, mime: string): Promise<HasilSuara> {
	if (!suaraAktif()) return { ok: false, alasan: 'stt_mati' };

	const kunci = process.env.GROQ_API_KEY?.trim();
	const model = process.env.STT_MODEL?.trim();
	if (!kunci || !model) return { ok: false, alasan: 'env_kosong' };

	if (!buffer || buffer.length === 0) return { ok: false, alasan: 'audio_kosong' };
	if (buffer.length > batasByte()) {
		return { ok: false, alasan: `terlalu_besar: ${buffer.length} byte` };
	}

	try {
		const form = new FormData();
		form.append('model', model);
		form.append('language', 'id');
		form.append(
			'file',
			new Blob([buffer], { type: mime || 'audio/ogg' }),
			namaBerkas(mime || ''),
		);

		const res = await fetch(ENDPOINT, {
			method: 'POST',
			headers: { authorization: `Bearer ${kunci}` },
			body: form,
			signal: AbortSignal.timeout(BATAS_WAKTU_MS),
		});

		if (!res.ok) {
			const potongan = (await res.text().catch(() => '')).slice(0, 200);
			return { ok: false, alasan: `api_${res.status}: ${potongan}` };
		}

		const data = (await res.json().catch(() => null)) as { text?: string } | null;
		const teks = data?.text?.trim();
		if (!teks) return { ok: false, alasan: 'teks_kosong' };
		return { ok: true, teks };
	} catch (error) {
		const pesan = error instanceof Error ? error.message : String(error);
		return { ok: false, alasan: `galat: ${pesan}` };
	}
}

// Susun isi body untuk model dari hasil transkripsi. Dipisah supaya bisa diuji
// tanpa memuat channel WhatsApp (baileys). Kalau gagal, model tetap menerima
// satu kalimat supaya bot membalas, bukan diam.
export function pesanSuaraKeBody(hasil: HasilSuara): string {
	if (hasil.ok) return `(pesan suara: "${hasil.teks}")`;
	if (hasil.alasan === 'stt_mati' || hasil.alasan === 'env_kosong') {
		return 'Suaranya belum bisa saya dengar. Coba kirim ulang atau ketik saja.';
	}
	if (hasil.alasan.startsWith('terlalu_besar')) {
		return 'Pesan suaranya terlalu panjang untuk saya dengar. Coba kirim yang lebih pendek atau ketik saja.';
	}
	return 'Suaranya belum bisa saya dengar. Coba kirim ulang atau ketik saja.';
}

import { createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { setProvider } from '@flue/runtime';

// Model HANYA lewat endpoint sendiri (OpenAI-compatible). Tidak ada fallback ke
// provider bawaan Pi: kalau CUSTOM_BASE_URL kosong, server tetap hidup tapi
// setiap percakapan gagal dengan pesan yang menyebut env mana yang kurang.
// Sengaja gagal-jelas, bukan diam-diam memakai provider lain yang kuncinya
// mungkin sudah tidak diisi.

const ID = 'custom';

const baseUrl = process.env.CUSTOM_BASE_URL?.trim();
const modelId = process.env.CUSTOM_MODEL?.trim();

if (!baseUrl || !modelId) {
	const kurang = [!baseUrl && 'CUSTOM_BASE_URL', !modelId && 'CUSTOM_MODEL'].filter(Boolean).join(' dan ');
	console.error(
		`[provider] ${kurang} kosong. Model tidak akan bisa menjawab sampai keduanya diisi di .env ` +
			'(CUSTOM_BASE_URL harus berakhiran /v1, CUSTOM_MODEL nama model persis dari penyedia).',
	);
}

// Gambar hanya dikirim ke model kalau endpoint-nya memang bisa membacanya.
// Default: AKTIF. Alasannya, kebanyakan endpoint [OI]-compatible modern sudah
// vision, dan kalau tidak aktif gambar dibuang framework tanpa pesan apa pun
// (gejalanya: bot "tidak bisa melihat gambar" padahal modelnya bisa).
// Matikan dengan CUSTOM_VISION=false kalau endpoint menolak payload gambar.
function prosesVisibilitas(): Array<'text' | 'image'> {
	const mati = process.env.CUSTOM_VISION?.trim().toLowerCase();
	if (mati === 'false' || mati === '0' || mati === 'off' || mati === 'no') return ['text'];
	return ['text', 'image'];
}

// Temperature sedikit lebih tinggi dari 0 supaya gaya bicara tidak kaku.
// Endpoint [OI]-compatible memakai temperature; nilai bukan angka jatuh ke 0.9
// supaya env yang salah ketik tidak membuat model menolak request.
export function suhu(): number {
	const nilai = Number(process.env.CUSTOM_TEMPERATURE ?? 0.9);
	return Number.isFinite(nilai) ? nilai : 0.9;
}

if (baseUrl && modelId) {
	setProvider(
		createProvider({
			id: ID,
			auth: {
				apiKey: {
					name: 'Custom endpoint',
					resolve: async () => ({ auth: { apiKey: process.env.CUSTOM_API_KEY } }),
				},
			},
			models: [
				{
					id: modelId,
					name: process.env.CUSTOM_MODEL_NAME?.trim() || modelId,
					api: 'openai-completions',
					provider: ID,
					baseUrl,
					reasoning: process.env.CUSTOM_REASONING === 'true',
					// Model hanya menerima gambar kalau dinyatakan di sini. Runtime Flue
					// membuang lampiran gambar jadi placeholder "(image omitted)" kalau
					// 'image' tidak ada. Default teks saja supaya endpoint yang tidak
					// mendukung vision tidak menerima payload yang ditolaknya.
					input: prosesVisibilitas(),
					cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
					contextWindow: Number(process.env.CUSTOM_CONTEXT_WINDOW ?? 128000),
					maxTokens: Number(process.env.CUSTOM_MAX_TOKENS ?? 8192),
					samplingParams: { temperature: suhu() },
				},
			],
			api: openAICompletionsApi(),
		}),
	);
}

export function modelSpec(): string {
	if (!baseUrl || !modelId) {
		// Dilempar saat agent menyiapkan model, bukan saat import: server dan
		// /healthz tetap hidup supaya penyebabnya bisa dibaca dari log/console.
		throw new Error(
			'Model belum dikonfigurasi: isi CUSTOM_BASE_URL dan CUSTOM_MODEL di .env lalu restart.',
		);
	}
	return `${ID}/${modelId}`;
}

// Pengaturan kompaksi percakapan (meringkas riwayat lama supaya konteks tidak
// membengkak). Bawaannya TIDAK diisi: perilaku sama persis seperti sebelumnya.
// Baru aktif kalau salah satu env di bawah diisi, jadi pemilik bot bisa
// mencoba nilai lebih hemat tanpa mengubah kode.
//
//   CUSTOM_KOMPAKSI_RESERVE   sisa ruang sebelum meringkas (token)
//   CUSTOM_KOMPAKSI_SIMPAN    token riwayat terbaru yang tetap utuh
//   CUSTOM_KOMPAKSI_MODEL     model peringkas, format "provider/model"
//
// Dokumentasi: flue docs read reference/agent-hooks-api (CompactionConfig).
export function opsiModel(): { compaction?: { reserveTokens?: number; keepRecentTokens?: number; model?: string } } {
	const angka = (nilai: string | undefined, min: number, maks: number): number | undefined => {
		const n = Number(nilai?.trim());
		if (!nilai || !Number.isFinite(n)) return undefined;
		const bulat = Math.trunc(n);
		if (bulat < min || bulat > maks) return undefined;
		return bulat;
	};

	const reserve = angka(process.env.CUSTOM_KOMPAKSI_RESERVE, 1024, 100000);
	const simpan = angka(process.env.CUSTOM_KOMPAKSI_SIMPAN, 1024, 100000);
	const peringkas = process.env.CUSTOM_KOMPAKSI_MODEL?.trim();

	if (reserve === undefined && simpan === undefined && !peringkas) return {};

	const compaction: { reserveTokens?: number; keepRecentTokens?: number; model?: string } = {};
	if (reserve !== undefined) compaction.reserveTokens = reserve;
	if (simpan !== undefined) compaction.keepRecentTokens = simpan;
	if (peringkas) compaction.model = peringkas;

	console.log(
		`[model] kompaksi diatur: reserve=${reserve ?? 'bawaan'}, simpan=${simpan ?? 'bawaan'}` +
			(peringkas ? `, peringkas=${peringkas}` : ''),
	);
	return { compaction };
}

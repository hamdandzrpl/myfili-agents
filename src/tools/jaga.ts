import { catatGalatTool } from '../log.ts';

// Pembungkus satu tool supaya kegagalan `run` tetap tercatat.
//
// Sebabnya: Flue 3 tidak lagi mengirim event `tool` seperti `observe()` di
// Flue 2. Pi hanya melaporkan galat tool yang berupa bug penulisan (output
// tidak sah, `cancel` melempar); tool yang melempar galat biasa hanya
// diserahkan ke model sebagai hasil error. Akibatnya `lihat_galat` akan
// kehilangan seluruh riwayat galat per-tool — justru bagian yang paling
// berguna saat memeriksa masalah di panel.
//
// Pembungkus ini TIDAK mengubah perilaku: galat yang sama tetap dilempar ulang
// ke Pi, jadi model tetap menerima hasil error yang sama. Yang ditambah hanya
// satu catatan lokal (lewat `catatGalatTool`, yang menduplikasi dengan jeda
// 10 menit dan tidak pernah mengirim WhatsApp).

type BisaDibungkus = {
	readonly name: string;
	readonly run: (ctx: never) => unknown;
};

function punyaRun(tool: object): tool is BisaDibungkus {
	const isi = tool as { name?: unknown; run?: unknown };
	return typeof isi.name === 'string' && typeof isi.run === 'function';
}

export function jagaTool<T extends object>(tool: T, jid?: string): T {
	if (!punyaRun(tool)) return tool;

	const nama = tool.name;
	const asli = tool.run.bind(tool);

	const run = async (ctx: never): Promise<unknown> => {
		try {
			return await asli(ctx);
		} catch (error) {
			// Panggilan yang dibatalkan bukan kegagalan: user menutup percakapan,
			// batas waktu habis, atau server dimatikan. Jangan catat sebagai galat.
			const pembatal = (ctx as { context?: { abortSignal?: AbortSignal } } | undefined)?.context
				?.abortSignal;
			if (pembatal?.aborted !== true) catatGalatTool(nama, error, jid);
			// Wajib dilempar ulang: Pi yang mengubahnya jadi hasil error untuk model
			// dan menandai tugas gagal. Menelannya di sini akan mengubah perilaku.
			throw error;
		}
	};

	// Kuncinya tetap sama seperti aslinya, jadi pemeriksaan `assertKnownKeys` di
	// `defineTool()`/`useTool()` tidak menolaknya.
	return Object.freeze({ ...tool, run }) as T;
}

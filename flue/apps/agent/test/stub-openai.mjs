// Stub endpoint [OI]-compatible untuk menguji agent tanpa API key asli.
// Jalankan: node test/stub-openai.mjs [port]
// Lalu arahkan CUSTOM_BASE_URL=http://127.0.0.1:<port>/v1
//
// Dua mode, dipilih lewat env STUB_MODE:
// - "tools" (default): meminta web_search, lalu web_fetch, lalu membalas teks.
// - "image": membalas dengan jumlah blok gambar yang benar-benar diterima model.
//   Dipakai untuk membuktikan lampiran gambar sampai ke model, atau sengaja
//   diganti placeholder "(image omitted)" kalau model dideklarasikan teks saja.

import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 4011);
const mode = process.env.STUB_MODE ?? 'tools';
let panggilan = 0;

function potong(teks) {
	const data = JSON.stringify({
		id: 'chatcmpl-stub',
		object: 'chat.completion.chunk',
		created: Math.floor(Date.now() / 1000),
		model: 'stub-model',
		choices: [{ index: 0, delta: { content: teks }, finish_reason: null }],
	});
	return `data: ${data}\n\n`;
}

function kirimSSE(res, potongan, akhir) {
	res.writeHead(200, {
		'Content-Type': 'text/event-stream',
		'Cache-Control': 'no-cache',
		Connection: 'keep-alive',
	});
	res.write(potong(''));
	for (const bagian of potongan) res.write(bagian);
	const penutup = JSON.stringify({
		id: 'chatcmpl-stub',
		object: 'chat.completion.chunk',
		created: Math.floor(Date.now() / 1000),
		model: 'stub-model',
		choices: [{ index: 0, delta: {}, finish_reason: akhir }],
	});
	res.write(`data: ${penutup}\n\n`);
	res.write('data: [DONE]\n\n');
	res.end();
}

function kirimJSON(res, pesan, akhir) {
	res.writeHead(200, { 'Content-Type': 'application/json' });
	res.end(
		JSON.stringify({
			id: 'chatcmpl-stub',
			object: 'chat.completion',
			created: Math.floor(Date.now() / 1000),
			model: 'stub-model',
			choices: [{ index: 0, message: pesan, finish_reason: akhir }],
			usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
		}),
	);
}

// Hitung blok gambar dan placeholder pada pesan user terakhir.
function periksaGambar(pesan) {
	let gambar = 0;
	let placeholder = 0;
	let teks = '';
	for (const m of pesan) {
		if (m.role !== 'user') continue;
		if (typeof m.content === 'string') {
			teks = m.content;
			if (m.content.includes('image omitted')) placeholder += 1;
			continue;
		}
		if (!Array.isArray(m.content)) continue;
		for (const blok of m.content) {
			if (blok?.type === 'image' || blok?.type === 'image_url' || blok?.type === 'input_image') gambar += 1;
			if (typeof blok?.text === 'string') {
				teks = blok.text;
				if (blok.text.includes('image omitted')) placeholder += 1;
			}
		}
	}
	return { gambar, placeholder, teks };
}

// Permintaan tool untuk mode "tools": web_search dulu, lalu web_fetch.
function balasTool(res, stream, id, nama, argumen) {
	if (stream) {
		const delta = JSON.stringify({
			id: 'chatcmpl-stub',
			object: 'chat.completion.chunk',
			created: Math.floor(Date.now() / 1000),
			model: 'stub-model',
			choices: [
				{
					index: 0,
					delta: {
						tool_calls: [{ index: 0, id, type: 'function', function: { name: nama, arguments: argumen } }],
					},
					finish_reason: null,
				},
			],
		});
		kirimSSE(res, [`data: ${delta}\n\n`], 'tool_calls');
		return;
	}
	kirimJSON(
		res,
		{
			role: 'assistant',
			content: null,
			tool_calls: [{ id, type: 'function', function: { name: nama, arguments: argumen } }],
		},
		'tool_calls',
	);
}

function urlPertama(pesan) {
	for (const m of pesan) {
		if (m.role !== 'tool' || typeof m.content !== 'string') continue;
		try {
			const data = JSON.parse(m.content);
			const url = data?.hasil?.[0]?.url;
			if (typeof url === 'string' && url.startsWith('http')) return url;
		} catch {
			// bukan JSON hasil web_search; lewati
		}
	}
	return undefined;
}

createServer((req, res) => {
	if (!req.url?.includes('/chat/completions')) {
		res.writeHead(404).end('not found');
		return;
	}

	let body = '';
	req.on('data', (c) => (body += c));
	req.on('end', () => {
		panggilan += 1;
		const permintaan = JSON.parse(body || '{}');
		const pesan = permintaan.messages ?? [];
		const stream = !!permintaan.stream;
		const { gambar, placeholder, teks } = periksaGambar(pesan);
		const hasilTool = pesan.filter((m) => m.role === 'tool').length;
		console.log(
			`[stub] #${panggilan} mode=${mode} stream=${stream} gambar=${gambar} placeholder=${placeholder} hasilTool=${hasilTool} teks=${JSON.stringify(teks.slice(0, 50))}`,
		);

		if (mode === 'image') {
			const jawaban = `Terlihat ${gambar} gambar, ${placeholder} placeholder, teks: ${teks.slice(0, 40)}`;
			if (stream) kirimSSE(res, [potong(jawaban)], 'stop');
			else kirimJSON(res, { role: 'assistant', content: jawaban }, 'stop');
			return;
		}

		if (hasilTool === 0) {
			balasTool(res, stream, 'call_cari_1', 'web_search', JSON.stringify({ query: 'resep rendang padang', jumlah: 3 }));
			return;
		}

		if (hasilTool === 1) {
			const url = urlPertama(pesan);
			if (url) {
				balasTool(res, stream, 'call_fetch_1', 'web_fetch', JSON.stringify({ url, batasKarakter: 1200 }));
				return;
			}
		}

		const jawaban = `Sudah kucari. Hasil tool yang masuk: ${hasilTool}.`;
		if (stream) kirimSSE(res, [potong(jawaban)], 'stop');
		else kirimJSON(res, { role: 'assistant', content: jawaban }, 'stop');
	});
}).listen(port, '127.0.0.1', () => console.log(`[stub] [OI]-compatible di http://127.0.0.1:${port}/v1`));

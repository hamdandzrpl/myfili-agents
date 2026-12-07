// Stub endpoint [OI]-compatible untuk uji jadwal pengingat.
// Jalankan: node test/stub-jadwal.mjs [port]
//
// Perilaku:
// - Pesan user berisi "kucing" -> model memanggil tool jadwalkan (waktu 19:30 WIB
//   pada tanggal yang tertera di system prompt), lalu membalas konfirmasi.
// - Pesan lain berisi "pengingat" (sinyal dari job jadwal) -> membalas kalimat
//   pengingat yang sudah jadi.
// - Selain itu -> melaporkan tool apa yang terpasang + apakah aturan jadwal masuk
//   system prompt.
//
// Ini alat uji, bukan bagian aplikasi.

import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 4013);

function teksDari(m) {
	if (typeof m.content === 'string') return m.content;
	if (Array.isArray(m.content)) {
		return m.content.map((b) => (typeof b?.text === 'string' ? b.text : '')).join('\n');
	}
	return '';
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

function potonganSSE(delta, akhir = null) {
	return `data: ${JSON.stringify({
		id: 'chatcmpl-stub',
		object: 'chat.completion.chunk',
		created: Math.floor(Date.now() / 1000),
		model: 'stub-model',
		choices: [{ index: 0, delta, finish_reason: akhir }],
	})}\n\n`;
}

function balasTeks(res, isi, stream) {
	if (!stream) {
		kirimJSON(res, { role: 'assistant', content: isi }, 'stop');
		return;
	}
	res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
	res.write(potonganSSE({ content: isi }));
	res.write(potonganSSE({}, 'stop'));
	res.write('data: [DONE]\n\n');
	res.end();
}

function balasTool(res, id, nama, argumen, stream) {
	const panggilan = [
		{ index: 0, id, type: 'function', function: { name: nama, arguments: JSON.stringify(argumen) } },
	];
	if (!stream) {
		kirimJSON(res, { role: 'assistant', content: null, tool_calls: panggilan }, 'tool_calls');
		return;
	}
	res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
	res.write(potonganSSE({ tool_calls: panggilan }));
	res.write(potonganSSE({}, 'tool_calls'));
	res.write('data: [DONE]\n\n');
	res.end();
}

function pesanUserTerakhir(pesan) {
	for (let i = pesan.length - 1; i >= 0; i -= 1) {
		const m = pesan[i];
		if (m.role !== 'user') continue;
		const isi = teksDari(m);
		if (!isi.trim()) continue;
		if (isi.trimStart().startsWith('<signal')) continue;
		return { indeks: i, isi };
	}
	// Kalau semua pesan user adalah sinyal, pakai yang terakhir apa adanya.
	for (let i = pesan.length - 1; i >= 0; i -= 1) {
		const m = pesan[i];
		if (m.role === 'user') return { indeks: i, isi: teksDari(m) };
	}
	return { indeks: -1, isi: '' };
}

function sudahDipanggil(pesan, mulai, nama) {
	for (let i = Math.max(0, mulai); i < pesan.length; i += 1) {
		const m = pesan[i];
		if (m.role !== 'assistant' || !Array.isArray(m.tool_calls)) continue;
		if (m.tool_calls.some((c) => c?.function?.name === nama)) return true;
	}
	return false;
}

function hasilTool(pesan, mulai, nama) {
	let id;
	for (let i = Math.max(0, mulai); i < pesan.length; i += 1) {
		const m = pesan[i];
		if (m.role !== 'assistant' || !Array.isArray(m.tool_calls)) continue;
		for (const c of m.tool_calls) if (c?.function?.name === nama) id = c.id;
	}
	for (let i = pesan.length - 1; i >= Math.max(0, mulai); i -= 1) {
		const m = pesan[i];
		if (m.role !== 'tool') continue;
		if (id && m.tool_call_id && m.tool_call_id !== id) continue;
		return teksDari(m);
	}
	return '';
}

// Tanggal hari ini versi WIB dari system prompt ("Waktu sekarang: ... pukul ..").
function tanggalWib(prompt) {
	const m = /Waktu sekarang: \w+, (\d{1,2}) (\w+) (\d{4}) pukul (\d{2}):(\d{2})/.exec(prompt);
	const bulan = {
		Januari: '01',
		Februari: '02',
		Maret: '03',
		April: '04',
		Mei: '05',
		Juni: '06',
		Juli: '07',
		Agustus: '08',
		September: '09',
		Oktober: '10',
		November: '11',
		Desember: '12',
	};
	if (!m) return undefined;
	const hari = String(Number(m[1])).padStart(2, '0');
	return `${m[3]}-${bulan[m[2]] ?? '01'}-${hari}`;
}

createServer((req, res) => {
	if (!req.url?.includes('/chat/completions')) {
		res.writeHead(404).end('not found');
		return;
	}

	let body = '';
	req.on('data', (c) => (body += c));
	req.on('end', () => {
		let isi;
		try {
			isi = JSON.parse(body);
		} catch {
			res.writeHead(400).end('bad json');
			return;
		}

		const stream = isi.stream === true;
		const pesan = isi.messages ?? [];
		const sistem = pesan.find((m) => m.role === 'system');
		const prompt = typeof sistem?.content === 'string' ? sistem.content : '';
		const { indeks, isi: terakhir } = pesanUserTerakhir(pesan);
		const adaTool = (nama) => (isi.tools ?? []).some((t) => t.function?.name === nama);
		const sudah = (nama) => sudahDipanggil(pesan, indeks, nama);

		console.log(`[stub] pesan=${JSON.stringify(terakhir.slice(0, 60))}`);
		console.log(`[stub] tool=${(isi.tools ?? []).map((t) => t.function?.name).join(',') || '-'}`);

		// Sinyal dari job jadwal: balas kalimat pengingat yang sudah jadi.
		if (terakhir.includes('pengingat') || terakhir.includes('kasih makan kucing')) {
			const lambat = terakhir.includes('Susun satu pesan pengingat')
				? Number(process.env.STUB_SLOW_SIGNAL_MS ?? 0)
				: 0;
			const kirim = () => {
				if (adaTool('jadwalkan') && !sudah('jadwalkan')) {
					const tanggal = tanggalWib(prompt) ?? '2026-12-04';
					const ulang = /setiap hari|tiap hari|harian/i.test(terakhir) ? 'harian' : 'sekali';
					balasTool(
						res,
						'call-jadwal',
						'jadwalkan',
						{ waktu: `${tanggal} 19:30`, instruksi: 'kasih makan kucing', ulang },
						stream,
					);
					return;
				}
				if (sudah('jadwalkan')) {
					balasTeks(res, `Pengingat dicatat: ${hasilTool(pesan, indeks, 'jadwalkan')}`, stream);
					return;
				}
				balasTeks(res, 'Waktunya kasih makan kucing ya.', stream);
			};
			if (lambat > 0) setTimeout(kirim, lambat);
			else kirim();
			return;
		}

		const toolJadwal = ['jadwalkan', 'daftar_jadwal', 'batal_jadwal'].filter(adaTool);
		balasTeks(
			res,
			`aturan_jadwal_di_prompt=${prompt.includes('TENTANG PENGINGAT TERJADWAL')}; waktu_di_prompt=${
				prompt.includes('Waktu sekarang:') ? tanggalWib(prompt) ?? '?' : '-'
			}; tool_jadwal=${toolJadwal.join(',') || '-'}`,
			stream,
		);
	});
}).listen(port, '127.0.0.1', () => console.log(`[stub] jadwal siap di http://127.0.0.1:${port}/v1`));
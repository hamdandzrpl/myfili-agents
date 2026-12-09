// Stub endpoint [OI]-compatible khusus uji memori.
// Jalankan: node test/stub-memori.mjs [port]
// Arahkan CUSTOM_BASE_URL=http://127.0.0.1:<port>/v1
//
// Perintah uji dikirim sebagai pesan user:
//   INGAT  -> model memanggil tool ingat, lalu membalas hasilnya
//   CARI   -> model memanggil cari_arsip, lalu membalas hasilnya
//   HAPUS  -> model memanggil minta_hapus, lalu membalas hasilnya
//   SETUJU -> model memanggil putuskan_permintaan (butuh tool admin)
//   lain   -> membalas ringkasan: apakah catatan masuk system prompt + tool terpasang
//
// Ini alat uji, bukan bagian aplikasi.

import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 4012);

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

function potonganSSE(delta, akhir, pakaiUsage = false) {
	const data = JSON.stringify({
		id: 'chatcmpl-stub',
		object: 'chat.completion.chunk',
		created: Math.floor(Date.now() / 1000),
		model: 'stub-model',
		choices: [{ index: 0, delta, finish_reason: akhir }],
		// Usage hanya dikirim di potongan terakhir, seperti provider sungguhan
		// yang mendukung stream_options.include_usage.
		...(pakaiUsage ? { usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } } : {}),
	});
	return `data: ${data}\n\n`;
}

function kirimSSE(res, delta, akhir) {
	res.writeHead(200, {
		'Content-Type': 'text/event-stream',
		'Cache-Control': 'no-cache',
		Connection: 'keep-alive',
	});
	res.write(potonganSSE({}, null));
	res.write(potonganSSE(delta, akhir, akhir === 'stop' || akhir === 'tool_calls'));
	res.write('data: [DONE]\n\n');
	res.end();
}

function balasTeks(res, isi, stream) {
	if (!stream) {
		kirimJSON(res, { role: 'assistant', content: isi }, 'stop');
		return;
	}
	kirimSSE(res, { content: isi }, 'stop');
}

function balasTool(res, id, nama, argumen, stream) {
	const panggilan = [
		{ index: 0, id, type: 'function', function: { name: nama, arguments: JSON.stringify(argumen) } },
	];
	if (!stream) {
		kirimJSON(res, { role: 'assistant', content: null, tool_calls: panggilan }, 'tool_calls');
		return;
	}
	kirimSSE(res, { tool_calls: panggilan }, 'tool_calls');
}

// Pesan user terakhir yang bukan sinyal narasi framework.
function pesanUserTerakhir(pesan) {
	for (let i = pesan.length - 1; i >= 0; i -= 1) {
		const m = pesan[i];
		if (m.role !== 'user') continue;
		const isi = teksDari(m);
		if (!isi.trim()) continue;
		if (isi.trimStart().startsWith('<signal')) continue;
		return { indeks: i, isi };
	}
	return { indeks: -1, isi: '' };
}

// Tool dianggap sudah dipanggil kalau ada assistant.tool_calls SETELAH pesan
// user terakhir. Pesan tool di wire tidak selalu membawa `name`, jadi yang
// dibaca adalah tool_calls milik assistant.
function sudahDipanggil(pesan, mulai, nama) {
	for (let i = Math.max(0, mulai); i < pesan.length; i += 1) {
		const m = pesan[i];
		if (m.role !== 'assistant' || !Array.isArray(m.tool_calls)) continue;
		if (m.tool_calls.some((c) => c?.function?.name === nama)) return true;
	}
	return false;
}

function hasilTool(pesan, mulai, nama) {
	// Cari id tool_call milik tool yang dimaksud, lalu ambil pesan tool dengan id itu.
	let id = undefined;
	for (let i = Math.max(0, mulai); i < pesan.length; i += 1) {
		const m = pesan[i];
		if (m.role !== 'assistant' || !Array.isArray(m.tool_calls)) continue;
		for (const c of m.tool_calls) {
			if (c?.function?.name === nama) id = c.id;
		}
	}
	for (let i = pesan.length - 1; i >= Math.max(0, mulai); i -= 1) {
		const m = pesan[i];
		if (m.role !== 'tool') continue;
		if (id && m.tool_call_id && m.tool_call_id !== id) continue;
		return teksDari(m);
	}
	return '';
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
		const { indeks, isi: terakhir } = pesanUserTerakhir(pesan);
		const adaTool = (nama) => (isi.tools ?? []).some((t) => t.function?.name === nama);
		const sudah = (nama) => sudahDipanggil(pesan, indeks, nama);

		console.log(
			`[stub] pesan=${JSON.stringify(terakhir.slice(0, 40))} tool=${(isi.tools ?? [])
				.map((t) => t.function?.name)
				.join(',')}`,
		);

		// Sengaja gagal, untuk menguji jalur laporan galat ke dev.
		if (terakhir.includes('GAGALMODEL')) {
			res.writeHead(500, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify({ error: { message: 'stub sengaja gagal', type: 'server_error' } }));
			return;
		}

		// Tool admin: kirim pesan ke dev lewat antrean notifikasi.
		if (terakhir.includes('KIRIM')) {
			if (adaTool('kirim_ke_dev') && !sudah('kirim_ke_dev')) {
				balasTool(res, 'call-kirim', 'kirim_ke_dev', { pesan: 'uji kirim ke dev' }, stream);
				return;
			}
			balasTeks(res, `hasil kirim: ${hasilTool(pesan, indeks, 'kirim_ke_dev')}`, stream);
			return;
		}

		// Tool admin: baca galat terbaru.
		if (terakhir.includes('GALAT')) {
			if (adaTool('lihat_galat') && !sudah('lihat_galat')) {
				balasTool(res, 'call-galat', 'lihat_galat', { batas: 10, jam: 24 }, stream);
				return;
			}
			balasTeks(res, `hasil galat: ${hasilTool(pesan, indeks, 'lihat_galat')}`, stream);
			return;
		}

		// Nama panggilan bot (global). "NAMA Momo" -> panggil beri_nama.
		if (terakhir.startsWith('NAMA')) {
			if (adaTool('beri_nama') && !sudah('beri_nama')) {
				const nama = terakhir.replace(/^NAMA\s*/, '').trim() || 'Momo';
				balasTool(res, 'call-nama', 'beri_nama', { nama }, stream);
				return;
			}
			balasTeks(res, `hasil nama: ${hasilTool(pesan, indeks, 'beri_nama')}`, stream);
			return;
		}

		// Pembukuan: "USAHA" -> panggil atur_usaha supaya nomor ini jadi pemilik
		// buku (dipakai test/ukur-token.mjs untuk mengukur prompt pemilik).
		if (terakhir === 'USAHA') {
			if (adaTool('atur_usaha') && !sudah('atur_usaha')) {
				balasTool(res, 'call-usaha', 'atur_usaha', { nama: 'Toko Uji', saldo_awal: 1000000 }, stream);
				return;
			}
			balasTeks(res, `hasil usaha: ${hasilTool(pesan, indeks, 'atur_usaha')}`, stream);
			return;
		}

		// Pemakaian token (khusus dev). "PEMAKAIAN" -> panggil pemakaian_token.
		if (terakhir.includes('PEMAKAIAN')) {
			if (adaTool('pemakaian_token') && !sudah('pemakaian_token')) {
				balasTool(res, 'call-pemakaian', 'pemakaian_token', { hari: 7 }, stream);
				return;
			}
			balasTeks(res, `hasil pemakaian: ${hasilTool(pesan, indeks, 'pemakaian_token')}`, stream);
			return;
		}

		if (terakhir.includes('INGAT')) {
			if (adaTool('ingat') && !sudah('ingat')) {
				balasTool(
					res,
					'call-ingat',
					'ingat',
					{
						fakta: [
							{ kunci: 'nama', nilai: 'Rina' },
							{ kunci: 'kota', nilai: 'Bandung' },
						],
					},
					stream,
				);
				return;
			}
			balasTeks(res, `hasil ingat: ${hasilTool(pesan, indeks, 'ingat')}`, stream);
			return;
		}

		if (terakhir.includes('CARI')) {
			if (adaTool('cari_arsip') && !sudah('cari_arsip')) {
				balasTool(res, 'call-cari', 'cari_arsip', { kueri: 'warna brand' }, stream);
				return;
			}
			balasTeks(res, `hasil cari: ${hasilTool(pesan, indeks, 'cari_arsip')}`, stream);
			return;
		}

		if (terakhir.includes('HAPUS')) {
			if (adaTool('minta_hapus') && !sudah('minta_hapus')) {
				balasTool(res, 'call-hapus', 'minta_hapus', { lingkup: 'semua', alasan: 'uji' }, stream);
				return;
			}
			balasTeks(res, `hasil hapus: ${hasilTool(pesan, indeks, 'minta_hapus')}`, stream);
			return;
		}

		if (terakhir.includes('SETUJU')) {
			if (adaTool('putuskan_permintaan') && !sudah('putuskan_permintaan')) {
				const id = (terakhir.match(/H-[A-Z0-9]{4}/) ?? [])[0] ?? 'H-0000';
				balasTool(res, 'call-putus', 'putuskan_permintaan', { id, keputusan: 'setuju' }, stream);
				return;
			}
			balasTeks(res, `hasil putus: ${hasilTool(pesan, indeks, 'putuskan_permintaan')}`, stream);
			return;
		}

		// Default: cek apakah blok memori masuk system prompt, dan tool apa yang
		// terpasang. Penanda blok = baris "- kunci: nilai".
		const sistem = pesan.find((m) => m.role === 'system');
		const prompt = typeof sistem?.content === 'string' ? sistem.content : '';
		const adaCatatan = prompt.includes('dari percakapan sebelumnya') && /^- [^:\n]+: /m.test(prompt);
		const namaDiPrompt = /Namamu adalah ([^.]+)\./.exec(prompt)?.[1] ?? '-';
		const toolMemori = ['ingat', 'beri_nama', 'cari_arsip', 'minta_hapus', 'cek_permintaan'].filter(adaTool);
		const toolAdmin = ['putuskan_permintaan', 'daftar_permintaan', 'lihat_galat', 'kirim_ke_dev', 'pemakaian_token'].filter(adaTool);
		// Ukuran payload yang benar-benar dikirim ke model. Dipakai uji
		// pengukuran token: bukan perkiraan, ini string asli dari runtime.
		const promptChars = prompt.length;
		const toolsChars = JSON.stringify(isi.tools ?? []).length;
		const totalTools = (isi.tools ?? []).length;
		balasTeks(
			res,
			`catatan_di_prompt=${adaCatatan}; nama_di_prompt=${namaDiPrompt}; tool_memori=${toolMemori.join(',') || '-'}; tool_admin=${
				toolAdmin.join(',') || '-'
			}; prompt_chars=${promptChars}; tools_chars=${toolsChars}; jumlah_tool=${totalTools}`,
			stream,
		);
	});
}).listen(port, () => console.log(`[stub] memori siap di ${port}`));

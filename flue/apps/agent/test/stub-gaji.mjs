// Stub endpoint [OI]-compatible khusus uji gaji.
// Jalankan: node test/stub-gaji.mjs [port]
// Arahkan CUSTOM_BASE_URL=http://127.0.0.1:<port>/v1
//
// Perintah uji dikirim sebagai pesan user:
//   SETUP         -> atur_usaha
//   KARYAWAN_BUDI -> tambah_karyawan Budi (punya nomor)
//   KARYAWAN_SITI -> tambah_karyawan Siti (punya nomor)
//   BATCH_KARYAWAN -> tambah_karyawan_batch dua orang
//   BATCH_KONFLIK  -> tambah_karyawan_batch dengan nama mirip (harus minta konfirmasi)
//   IMPOR_PRATINJAU-> impor_karyawan tanpa simpan
//   IMPOR_SIMPAN   -> impor_karyawan dengan simpan: true
//   ABSEN         -> catat_absensi Budi 20 hari hadir
//   SEMUA_HADIR   -> catat_absensi semua karyawan satu hari hadir
//   POLA_SEBULAN  -> catat_absensi pola sebulan (harus pratinjau dulu)
//   SALIN_BULAN   -> catat_absensi salin bulan lalu (tidak menimpa)
//   PRATINJAU     -> jalankan_gaji
//   KONFIRMASI    -> konfirmasi_gaji
//   KIRIM_SLIP    -> kirim_slip Budi
//   MINTA_KODE    -> verifikasi_karyawan tanpa kode
//   KODE <6 digit>-> verifikasi_karyawan dengan kode
//   SLIP_SAYA     -> slip_saya
//   PROBE         -> daftar tool gaji + jenis blok instruksi
//
// Ini alat uji, bukan bagian aplikasi.

import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 4016);

const DAFTAR_GAJI = [
	'tambah_karyawan',
	'tambah_karyawan_batch',
	'impor_karyawan',
	'ubah_karyawan',
	'daftar_karyawan',
	'catat_absensi',
	'catat_lembur',
	'catat_pinjaman',
	'jalankan_gaji',
	'konfirmasi_gaji',
	'rekap_gaji',
	'ekspor_gaji',
	'slip_gaji',
	'kirim_slip',
	'verifikasi_karyawan',
	'slip_saya',
	'pinjaman_saya',
];

function resep(teks) {
	const t = teks.trim();
	// Kalimat bebas yang harus dikenali model: "hari ini semua hadir".
	if (/semua hadir|semua masuk/i.test(t)) {
		return {
			tool: 'catat_absensi',
			argumen: { semua_karyawan: true, tanggal: '2026-12-01', status: 'hadir' },
		};
	}
	if (t.startsWith('SETUP')) {
		return { tool: 'atur_usaha', argumen: { nama: 'Toko Gaji E2E', jenis_usaha: 'dagang' } };
	}
	if (t.startsWith('KARYAWAN_BUDI')) {
		return {
			tool: 'tambah_karyawan',
			argumen: {
				nama: 'Budi Santoso',
				gaji_pokok: 5000000,
				tunjangan_tetap: 500000,
				nomor: '08555111222',
				jabatan: 'Kasir',
			},
		};
	}
	if (t.startsWith('KARYAWAN_SITI')) {
		return {
			tool: 'tambah_karyawan',
			argumen: { nama: 'Siti Aminah', gaji_pokok: 4000000, nomor: '08555333444' },
		};
	}
	if (t.startsWith('BATCH_KARYAWAN')) {
		return {
			tool: 'tambah_karyawan_batch',
			argumen: {
				karyawan: [
					{ nama: 'Rina Wulandari', gaji_pokok: 3500000, tunjangan_tetap: 250000 },
					{ nama: 'Agus Setiawan', gaji_pokok: 4200000 },
				],
			},
		};
	}
	if (t.startsWith('BATCH_KONFLIK')) {
		return {
			tool: 'tambah_karyawan_batch',
			argumen: { karyawan: [{ nama: 'Budi', gaji_pokok: 9000000 }] },
		};
	}
	if (t.startsWith('IMPOR_PRATINJAU')) {
		return { tool: 'impor_karyawan', argumen: {} };
	}
	if (t.startsWith('IMPOR_SIMPAN')) {
		return { tool: 'impor_karyawan', argumen: { simpan: true } };
	}
	if (t.startsWith('TAMBAH_ADMIN')) {
		return { tool: 'tambah_pengguna', argumen: { nomor: '08222333444', peran: 'admin', nama: 'Admin Gaji' } };
	}
	if (t.startsWith('ABSEN')) {
		return {
			tool: 'catat_absensi',
			argumen: {
				karyawan: 'Budi Santoso',
				tanggal: '2026-11-02',
				sampai: '2026-11-21',
				status: 'hadir',
			},
		};
	}
	if (t.startsWith('SEMUA_HADIR')) {
		return {
			tool: 'catat_absensi',
			argumen: { semua_karyawan: true, tanggal: '2026-11-02', status: 'hadir' },
		};
	}
	if (t.startsWith('POLA_SEBULAN')) {
		return {
			tool: 'catat_absensi',
			argumen: {
				semua_karyawan: true,
				tanggal: '2026-12-01',
				sampai: '2026-12-31',
				pola: [
					{ hari: ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'], status: 'hadir' },
					{ hari: ['minggu'], status: 'libur' },
				],
			},
		};
	}
	if (t.startsWith('SALIN_BULAN')) {
		return {
			tool: 'catat_absensi',
			argumen: {
				semua_karyawan: true,
				tanggal: '2026-12-01',
				sampai: '2026-12-31',
				salin_dari: '2026-11',
				simpan: true,
			},
		};
	}
	if (t.startsWith('PRATINJAU')) {
		return { tool: 'jalankan_gaji', argumen: { periode: '2026-11' } };
	}
	if (t.startsWith('KONFIRMASI')) {
		return { tool: 'konfirmasi_gaji', argumen: { periode: '2026-11' } };
	}
	if (t.startsWith('KIRIM_SLIP')) {
		return {
			tool: 'kirim_slip',
			argumen: { karyawan: 'Budi Santoso', periode: '2026-11', format: 'pdf' },
		};
	}
	if (t.startsWith('MINTA_KODE')) {
		return { tool: 'verifikasi_karyawan', argumen: {} };
	}
	const kode = /^KODE\s+(\d{6})/.exec(t);
	if (kode) {
		return { tool: 'verifikasi_karyawan', argumen: { kode: kode[1] } };
	}
	if (t.startsWith('SLIP_SAYA')) {
		return { tool: 'slip_saya', argumen: {} };
	}
	return undefined;
}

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
			id: 'chatcmpl-stub-gaji',
			object: 'chat.completion',
			created: Math.floor(Date.now() / 1000),
			model: 'stub-model',
			choices: [{ index: 0, message: pesan, finish_reason: akhir }],
			usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
		}),
	);
}

function potonganSSE(delta, akhir) {
	const data = JSON.stringify({
		id: 'chatcmpl-stub-gaji',
		object: 'chat.completion.chunk',
		created: Math.floor(Date.now() / 1000),
		model: 'stub-model',
		choices: [{ index: 0, delta, finish_reason: akhir }],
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
	res.write(potonganSSE(delta, akhir));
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

function jenisBlokGaji(prompt) {
	if (prompt.includes('TENTANG GAJI') && prompt.includes('Fitur gaji aktif')) return 'terdaftar';
	return 'tanpa_blok';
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
			`[stub-gaji] pesan=${JSON.stringify(terakhir.slice(0, 24))} tool=${(isi.tools ?? [])
				.map((t) => t.function?.name)
				.join(',')}`,
		);

		const r = resep(terakhir);
		if (r) {
			if (adaTool(r.tool) && !sudah(r.tool)) {
				balasTool(res, `call-${r.tool}`, r.tool, r.argumen, stream);
				return;
			}
			balasTeks(res, `hasil ${r.tool}: ${hasilTool(pesan, indeks, r.tool)}`, stream);
			return;
		}

		// Default: PROBE. Laporkan tool gaji yang terpasang dan blok instruksi.
		const sistem = pesan.find((m) => m.role === 'system');
		const prompt = typeof sistem?.content === 'string' ? sistem.content : '';
		const gaji = DAFTAR_GAJI.filter(adaTool);
		balasTeks(
			res,
			`gaji_tools=${gaji.join(',') || '-'}; sistem_gaji=${jenisBlokGaji(prompt)}`,
			stream,
		);
	});
}).listen(port, () => console.log(`[stub-gaji] siap di ${port}`));

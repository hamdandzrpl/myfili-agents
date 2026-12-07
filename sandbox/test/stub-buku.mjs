// Stub endpoint [OI]-compatible khusus uji pembukuan.
// Jalankan: node test/stub-buku.mjs [port]
// Arahkan CUSTOM_BASE_URL=http://127.0.0.1:<port>/v1
//
// Perintah uji dikirim sebagai pesan user:
//   SETUP   -> model memanggil atur_usaha
//   CATAT   -> model memanggil catat_transaksi
//   JUAL_HPP-> model memanggil catat_penjualan dengan HPP
//   JUAL_MINUS -> catat_transaksi yang membuat kas minus (gerbang saldo_minus)
//   LABA    -> model memanggil laba_rugi
//   PROBE   -> membalas daftar tool pembukuan + jenis blok instruksi
//   SALDO   -> saldo_awal (multi-akun)
//   TRANSFER-> transfer_kas dengan biaya admin
//   BUKUBESAR -> buku_besar akun Kas
//   PERIKSA -> periksa_buku
//   EKSPOR  -> ekspor_laporan PNG rekap harian
//   JADWAL  -> jadwalkan_laporan rekap harian
//   USER    -> tambah_pengguna
//   TUTUP   -> tutup_buku
//
// Ini alat uji, bukan bagian aplikasi.

import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 4015);

const DAFTAR_BUKU = [
	'atur_usaha',
	'catat_transaksi',
	'catat_penjualan',
	'koreksi_transaksi',
	'cari_transaksi',
	'saldo_kas',
	'rekap_harian',
	'rekap_periode',
	'laba_rugi',
	'neraca',
	'arus_kas',
	// Sesi 2
	'lihat_usaha',
	'status_setup',
	'tambah_pengguna',
	'daftar_pengguna',
	'saldo_awal',
	'transfer_kas',
	'buku_besar',
	'daftar_jurnal',
	'tutup_buku',
	'buka_buku',
	'daftar_periode',
	'periksa_buku',
	'backup_sekarang',
	'panduan_pembukuan',
	'ekspor_laporan',
	'jadwalkan_laporan',
	'batal_jadwal_buku',
	'daftar_jadwal_buku',
];

// Perintah uji -> tool yang harus dipanggil lebih dulu, beserta argumennya.
const RESEP = [
	{ awalan: 'JUAL_HPP', tool: 'catat_penjualan', argumen: {
		omzet: 2750000,
		hpp: 2100000,
		akun_kas: 'Kas',
		tanggal: '2026-11-04',
		keterangan: 'Jual sembako e2e',
	} },
	{ awalan: 'JUAL_MINUS', tool: 'catat_transaksi', argumen: {
		jenis: 'keluar',
		jumlah: 999000000,
		kategori: 'transport',
		tanggal: '2026-11-05',
		keterangan: 'Melebihi kas e2e',
	} },
	{ awalan: 'SALDO', tool: 'saldo_awal', argumen: {
		akun: [
			{ nama: 'Kas', jumlah: 2500000 },
			{ nama: 'Bank', jumlah: 1500000 },
		],
		tanggal: '2026-11-02',
	} },
	{ awalan: 'TRANSFER', tool: 'transfer_kas', argumen: {
		dari: 'Bank',
		ke: 'Kas',
		jumlah: 300000,
		biaya_admin: 6500,
		tanggal: '2026-11-03',
		keterangan: 'Tarik tunai e2e',
	} },
	{ awalan: 'BUKUBESAR', tool: 'buku_besar', argumen: {
		akun: 'Kas',
		dari: '2026-11-01',
		sampai: '2026-11-30',
	} },
	{ awalan: 'PERIKSA', tool: 'periksa_buku', argumen: { tanggal: '2026-11-30' } },
	{ awalan: 'EKSPOR', tool: 'ekspor_laporan', argumen: {
		jenis: 'rekap_harian',
		format: 'png',
		tanggal: '2026-11-02',
	} },
	{ awalan: 'JADWAL', tool: 'jadwalkan_laporan', argumen: {
		jenis: 'rekap_harian',
		jam: 20,
		menit: 0,
		format: ['png'],
	} },
	{ awalan: 'USER', tool: 'tambah_pengguna', argumen: {
		nomor: '08222333444',
		peran: 'admin',
		nama: 'Admin E2E',
	} },
	{ awalan: 'TUTUP', tool: 'tutup_buku', argumen: { bulan: '2026-11', alasan: 'uji e2e' } },
	{ awalan: 'SETUP', tool: 'atur_usaha', argumen: { nama: 'Toko E2E', jenis_usaha: 'dagang' } },
	{ awalan: 'CATAT', tool: 'catat_transaksi', argumen: {
		jenis: 'masuk',
		jumlah: 1000000,
		kategori: 'penjualan',
		tanggal: '2026-11-01',
		keterangan: 'Penjualan e2e',
	} },
	{ awalan: 'LABA', tool: 'laba_rugi', argumen: { dari: '2026-11-01', sampai: '2026-11-30' } },
];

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
			id: 'chatcmpl-stub-buku',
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
		id: 'chatcmpl-stub-buku',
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

function jenisBlokBuku(prompt) {
	if (prompt.includes('TIDAK terdaftar sebagai penggunanya')) return 'tidak_terdaftar';
	if (prompt.includes('usahanya belum dibuat')) return 'belum_ada';
	if (prompt.includes('Buku yang sedang aktif untuk nomor ini')) return 'terdaftar';
	return 'tanpa_blok';
}

// Sidik aturan gaya balasan: memeriksa potongan kalimat yang HARUS ada di
// system prompt. Tujuannya membuktikan aturan format/struktur/jargon benar-benar
// sampai ke model, bukan hanya ada di file sumber.
const SIDIK_BALASAN = {
	format_tebal: 'Tebal ditulis dengan SATU bintang',
	format_larang_bintang_ganda: 'JANGAN memakai dua bintang',
	format_larang_pagar: 'Jangan memakai tanda #',
	format_larang_tabel: 'jangan membuat tabel',
	format_poin_maks: 'paling banyak 5 poin',
	struktur_inti: 'inti jawaban dalam 1-2 baris',
	struktur_penutup: 'satu penutup berisi tawaran',
	struktur_larang_basa_basi: 'Tentu!',
	struktur_larang_ulang_angka: 'Jangan mengulang angka yang sudah ada di hasil tool',
	satu_pertanyaan: 'SATU pertanyaan dalam satu balasan',
	pemandu_satu_langkah: 'SATU langkah berikutnya yang relevan',
	pemandu_tiga_langkah: 'paling banyak 3 langkah',
	pemandu_larang_berulang: 'Jangan menawarkan fitur yang tidak diminta berulang',
	jargon_pkp: '"PKP"',
	jargon_database: '"database"',
	jargon_larang: 'kalau user sendiri yang memakainya lebih dulu',
	setup_satu_langkah: 'saldo_awal sekaligus',
	setup_larang_tanya: 'Jangan menanyakan jenis usaha, status PKP, atau NPWP',
	setup_dua_hal: 'tanyakan DUA hal',
};

function sidikBalasan(prompt) {
	return Object.entries(SIDIK_BALASAN)
		.filter(([, potongan]) => prompt.includes(potongan))
		.map(([nama]) => nama)
		.join(',');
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
			`[stub-buku] pesan=${JSON.stringify(terakhir.slice(0, 30))} tool=${(isi.tools ?? [])
				.map((t) => t.function?.name)
				.join(',')}`,
		);

		// Resep diurutkan: awalan yang lebih spesifik lebih dulu.
		for (const resep of RESEP) {
			if (!terakhir.includes(resep.awalan)) continue;
			if (adaTool(resep.tool) && !sudah(resep.tool)) {
				balasTool(res, `call-${resep.tool}`, resep.tool, resep.argumen, stream);
				return;
			}
			balasTeks(res, `hasil ${resep.tool}: ${hasilTool(pesan, indeks, resep.tool)}`, stream);
			return;
		}

		// Default: PROBE. Laporkan tool pembukuan yang terpasang dan blok
		// instruksi yang diterima model.
		const sistem = pesan.find((m) => m.role === 'system');
		const prompt = typeof sistem?.content === 'string' ? sistem.content : '';
		const buku = DAFTAR_BUKU.filter(adaTool);
		balasTeks(
			res,
			`buku_tools=${buku.join(',') || '-'}; sistem_buku=${jenisBlokBuku(prompt)}; balasan=${sidikBalasan(prompt) || '-'}`,
			stream,
		);
	});
}).listen(port, () => console.log(`[stub-buku] siap di ${port}`));
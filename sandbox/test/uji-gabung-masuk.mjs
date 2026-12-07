// Uji gabung pesan masuk WhatsApp: lima pesan dalam jendela singkat menjadi
// SATU kiriman ke agent, tetapi arsip tetap lima baris.
//
// Jalankan dari sandbox/: node test/uji-gabung-masuk.mjs
// Tanpa socket, tanpa jaringan, tanpa model.

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-gabung');
const A = resolve(AKAR, 'app');
process.env.MEMORI_DB = resolve(A, 'data', 'agent.db');
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(resolve(A, 'data'), { recursive: true });

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

const { buatPenampung } = await import('../src/channels/whatsapp.ts');
const { jumlahArsip, cariArsip, closeMemori } = await import('../src/memori.ts');

const JID = '628111222333@s.whatsapp.net';
const sock = {};

// ---------------------------------------------------------------------------
bagian('lima pesan dalam 4 dtk -> satu kiriman');
{
	const diproses = [];
	const penampung = buatPenampung((g) => diproses.push(g), { jedaMs: 120, maksMs: 2000 });

	for (const kata of ['alpha', 'bravo', 'charlie', 'delta', 'echo']) {
		penampung.tambah(JID, { teks: `pesan ${kata}`, lampiran: [], sock, app: {} });
		await tidur(10);
	}

	cek('belum ada yang diproses sebelum jeda habis', diproses.length === 0, diproses.length);
	await tidur(180);

	cek('tepat satu kiriman ke agent', diproses.length === 1, diproses.length);
	cek(
		'lima pesan digabung dengan \\n\\n',
		diproses[0]?.body === 'pesan alpha\n\npesan bravo\n\npesan charlie\n\npesan delta\n\npesan echo',
		diproses[0]?.body,
	);
	cek('arsip tetap lima baris', jumlahArsip(JID) === 5, jumlahArsip(JID));
	cek('isi arsip bisa dicari per pesan', cariArsip(JID, 'bravo').length === 1, cariArsip(JID, 'bravo'));
}

// ---------------------------------------------------------------------------
bagian('batas keras: user yang terus mengetik tidak menunda selamanya');
{
	const JID2 = '628444555666@s.whatsapp.net';
	const diproses = [];
	const penampung = buatPenampung((g) => diproses.push(g), { jedaMs: 100, maksMs: 300 });

	// Pesan tiap 60 ms selama 400 ms: jeda 100 ms selalu di-reset, tapi batas
	// keras 300 ms sejak pesan pertama harus memotongnya.
	for (let i = 0; i < 7; i += 1) {
		penampung.tambah(JID2, { teks: `t${i}`, lampiran: [], sock, app: {} });
		await tidur(60);
	}
	await tidur(120);

	cek('diproses walau pesan terus datang', diproses.length >= 1, diproses.length);
	cek('isi yang terlepas tidak kosong', (diproses[0]?.body ?? '').length > 0, diproses[0]?.body);
	cek('semua pesan tetap diarsipkan', jumlahArsip(JID2) === 7, jumlahArsip(JID2));
}

// ---------------------------------------------------------------------------
bagian('lampiran ikut, teks kosong tidak menghasilkan kiriman');
{
	const JID3 = '628777888999@s.whatsapp.net';
	const diproses = [];
	const penampung = buatPenampung((g) => diproses.push(g), { jedaMs: 80, maksMs: 1000 });

	penampung.tambah(JID3, { teks: 'lihat gambar ini', lampiran: [{ type: 'image', data: 'AAAA', mimeType: 'image/png' }], sock, app: {} });
	await tidur(140);
	cek('satu kiriman dengan lampiran', diproses.length === 1 && diproses[0].lampiran.length === 1, diproses.length);

	diproses.length = 0;
	penampung.tambah(JID3, { teks: '', lampiran: [], sock, app: {} });
	await tidur(140);
	cek('pesan kosong tanpa lampiran tidak diteruskan', diproses.length === 0, diproses.length);
}

// ---------------------------------------------------------------------------
bagian('tujuan berbeda tidak saling menunggu');
{
	const diproses = [];
	const penampung = buatPenampung((g) => diproses.push(g), { jedaMs: 80, maksMs: 1000 });

	penampung.tambah('628aaa@s.whatsapp.net', { teks: 'a', lampiran: [], sock, app: {} });
	penampung.tambah('628bbb@s.whatsapp.net', { teks: 'b', lampiran: [], sock, app: {} });
	await tidur(140);
	cek('dua tujuan -> dua kiriman', diproses.length === 2, diproses.length);
}

closeMemori();
console.log(gagal === 0 ? '\nSEMUA UJI GABUNG MASUK LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;

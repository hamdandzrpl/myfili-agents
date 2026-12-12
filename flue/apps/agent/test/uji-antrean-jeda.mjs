// Uji antrean kirim TANPA jeda per tujuan (src/kirim/antrean.ts).
// Jalankan dari sandbox/: node test/uji-antrean-jeda.mjs
//
// Kenapa ada uji ini:
// Dulu setiap pesan ke nomor yang sama dijeda 5 detik tetap. Lalu dibuat
// adaptif (dasar 1,2 dtk, berlipat sampai 5 dtk). Dua-duanya sama-sama
// memperlambat percakapan normal, sementara pagar anti-ban yang sebenarnya
// adalah batas global 1 pesan/detik + 30 pesan/menit, ditambah jeda alami
// Baileys sendiri. Sekarang bawaan = tanpa jeda tambahan per nomor.
//
// Yang dibuktikan:
//   1. dua balasan beruntun tidak menunggu 5 detik (hanya batas global);
//   2. nomor yang dikirimi 5 pesan tidak dilipat makin lambat;
//   3. nomor lain tidak ikut menunggu;
//   4. KIRIM_JEDA_MS tetap dihormati kalau pemilik mengisinya (jalan darurat).
//
// Tanpa jaringan, tanpa model.

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-antrean-jeda');
process.env.MEMORI_DB = resolve(AKAR, 'agent.db');
process.env.WA_DEV_NUMBER = '628666000111';
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

const { masukkanOutbox, ambilOutbox, closeMemori } = await import('../src/memori.ts');
const { pasangTransport } = await import('../src/kirim/transport.ts');
const { prosesAntrean, resetJedaMemori } = await import('../src/kirim/antrean.ts');

const T = '628111222333@s.whatsapp.net';
const LAIN = '628444555666@s.whatsapp.net';

const terkirim = [];
pasangTransport('whatsapp', {
	teks: async (tujuan, teks) => {
		terkirim.push({ tujuan, teks, waktu: Date.now() });
	},
});

async function pompa(jumlahTarget, batasMs = 20_000) {
	const akhir = Date.now() + batasMs;
	while (Date.now() < akhir && terkirim.length < jumlahTarget) {
		await prosesAntrean();
		await tidur(40);
	}
	return terkirim.length;
}

// ---------------------------------------------------------------------------
bagian('percakapan wajar: balasan kedua cepat (bukan 5 detik)');
{
	resetJedaMemori();
	terkirim.length = 0;
	delete process.env.KIRIM_JEDA_MS;

	const mulai = Date.now();
	masukkanOutbox(T, 'satu');
	await pompa(1);
	masukkanOutbox(T, 'dua');
	await pompa(2);

	const duaPesan = terkirim.filter((k) => k.tujuan === T);
	cek('dua pesan terkirim', duaPesan.length === 2, duaPesan.length);
	const jarak = duaPesan[1] ? duaPesan[1].waktu - duaPesan[0].waktu : -1;
	// Yang tersisa hanya batas global 1 pesan/detik (~1-1,2 dtk), bukan 5 dtk.
	cek('jarak balasan < 2,5 detik (bukan jeda 5 dtk lama)', jarak > 0 && jarak < 2500, jarak);
	cek('total waktu dua balasan < 3 detik', Date.now() - mulai < 3000, Date.now() - mulai);
}

// Pesan besar dipakai supaya tiap baris terkirim SENDIRI: penggabungan teks
// berhenti di 4000 char, jadi dua pesan 2500 char tidak pernah bergabung.
const BESAR = (n) => `pesan ${n} ` + 'x'.repeat(2500);

// ---------------------------------------------------------------------------
bagian('nomor yang dibanjiri tidak dilipat makin lambat');
{
	resetJedaMemori();
	terkirim.length = 0;
	delete process.env.KIRIM_JEDA_MS;

	for (let i = 1; i <= 5; i += 1) masukkanOutbox(T, BESAR(i));
	const jumlah = await pompa(5, 60_000);
	cek('lima pesan terkirim terpisah', jumlah === 5, jumlah);

	const waktu = terkirim.filter((k) => k.tujuan === T).map((k) => k.waktu);
	const jarak = [];
	for (let i = 1; i < waktu.length; i += 1) jarak.push(waktu[i] - waktu[i - 1]);
	// Dulu kiriman ke-4 dan seterusnya melipat sampai 5 dtk. Sekarang tidak ada
	// pelipatan: semua jarak hanya batas global 1 pesan/detik.
	cek('tidak ada jeda yang berlipat', Math.max(...jarak) < 1800, { jarak });
}

// ---------------------------------------------------------------------------
bagian('nomor lain tidak ikut diperlambat');
{
	resetJedaMemori();
	terkirim.length = 0;

	// T dikirimi 4 pesan dulu, supaya kalau ada jeda per nomor ia sudah "panas".
	for (let i = 1; i <= 4; i += 1) masukkanOutbox(T, BESAR(i));
	await pompa(4, 60_000);
	const terkirimT = terkirim.filter((k) => k.tujuan === T).length;

	// Nomor baru harus tetap dapat giliran cepat.
	const mulai = Date.now();
	masukkanOutbox(LAIN, 'nomor baru');
	const akhir = Date.now() + 5000;
	while (Date.now() < akhir && !terkirim.some((k) => k.tujuan === LAIN)) {
		await prosesAntrean();
		await tidur(40);
	}
	const ada = terkirim.find((k) => k.tujuan === LAIN);
	cek('nomor lain tetap terkirim', Boolean(ada), terkirim.map((k) => k.tujuan));
	cek('nomor lain tidak menunggu nomor T', ada && Date.now() - mulai < 3000, Date.now() - mulai);
	cek('T tetap terkirim penuh', terkirimT === 4, terkirimT);
}

// ---------------------------------------------------------------------------
bagian('KIRIM_JEDA_MS tetap dihormati kalau diisi (jalan darurat)');
{
	resetJedaMemori();
	terkirim.length = 0;
	process.env.KIRIM_JEDA_MS = '2000';

	await tidur(1100); // lewati batas global dari kiriman sebelumnya
	masukkanOutbox(T, 'pertama');
	await pompa(1, 5000);
	masukkanOutbox(T, 'kedua');
	await pompa(2, 8000);

	const waktu = terkirim.filter((k) => k.tujuan === T).map((k) => k.waktu);
	const jarak = waktu[1] ? waktu[1] - waktu[0] : -1;
	cek('dua pesan terkirim', waktu.length === 2, waktu.length);
	cek('jeda 2 detik dihormati saat diminta', jarak >= 1900, jarak);

	delete process.env.KIRIM_JEDA_MS;
}

closeMemori();
console.log(gagal === 0 ? '\nSEMUA UJI JEDA ANTREAN LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;

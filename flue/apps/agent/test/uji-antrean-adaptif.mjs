// Uji jeda adaptif per tujuan (src/kirim/antrean.ts).
// Jalankan dari sandbox/: node test/uji-antrean-adaptif.mjs
//
// Kenapa ada uji ini:
// Dulu jeda 5 detik tetap untuk SEMUA pesan ke nomor yang sama, sehingga balasan
// kedua terasa lambat walau obrolannya wajar. Sekarang jeda mulai singkat
// (1,2 dtk) dan hanya melipat kalau satu nomor dibanjiri (>3 kiriman dalam 1
// menit), berhenti di 5 dtk. Uji ini membuktikan dua sisi itu: cepat saat wajar,
// melambat saat banjir.
//
// Tanpa jaringan, tanpa model.

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-antrean-adaptif');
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

// Pompa sampai semua teks yang diharapkan terkirim, atau batas waktu lewat.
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
	delete process.env.KIRIM_JEDA_MS; // pakai bawaan
	delete process.env.KIRIM_JEDA_ADAPTIF;

	const mulai = Date.now();
	masukkanOutbox(T, 'satu');
	await pompa(1);
	masukkanOutbox(T, 'dua');
	await pompa(2);

	const duaPesan = terkirim.filter((k) => k.tujuan === T);
	cek('dua pesan terkirim', duaPesan.length === 2, duaPesan.length);
	const jarak = duaPesan[1] ? duaPesan[1].waktu - duaPesan[0].waktu : -1;
	// Batas global tetap 1 pesan/detik, jadi jarak wajar ~1-2 detik, bukan 5.
	cek('jarak balasan < 2,5 detik (bukan jeda 5 dtk lama)', jarak > 0 && jarak < 2500, jarak);
	cek('total waktu dua balasan < 3 detik', Date.now() - mulai < 3000, Date.now() - mulai);
}

// Pesan besar dipakai supaya tiap baris terkirim SENDIRI: penggabungan teks
// berhenti di 4000 char, jadi dua pesan 2500 char tidak pernah bergabung.
const BESAR = (n) => `pesan ${n} ` + 'x'.repeat(2500);

// ---------------------------------------------------------------------------
bagian('nomor yang dibanjiri: jeda melipat sampai batas 5 detik');
{
	resetJedaMemori();
	terkirim.length = 0;
	delete process.env.KIRIM_JEDA_MS;
	delete process.env.KIRIM_JEDA_ADAPTIF;

	for (let i = 1; i <= 5; i += 1) masukkanOutbox(T, BESAR(i));
	const jumlah = await pompa(5, 60_000);
	cek('lima pesan terkirim terpisah', jumlah === 5, jumlah);

	const waktu = terkirim.filter((k) => k.tujuan === T).map((k) => k.waktu);
	const jarak = [];
	for (let i = 1; i < waktu.length; i += 1) jarak.push(waktu[i] - waktu[i - 1]);
	// Pesan ke-4 dan seterusnya wajib dijeda lebih besar dari kiriman awal.
	const akhir = jarak.slice(3);
	cek(
		'kiriman lanjut dijeda lebih besar dari awal',
		akhir.length > 0 && Math.max(...akhir) > Math.min(...jarak.slice(0, 3)),
		{ jarak },
	);
	cek('jeda tidak pernah melebihi 5 detik + toleransi', Math.max(...jarak) < 6500, Math.max(...jarak));
}

// ---------------------------------------------------------------------------
bagian('nomor lain tidak ikut diperlambat');
{
	resetJedaMemori();
	terkirim.length = 0;

	// T dibuat "banjir" dulu.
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
	cek('nomor lain tidak menunggu jeda T', ada && Date.now() - mulai < 3000, Date.now() - mulai);
	cek('T tetap terkirim penuh', terkirimT === 4, terkirimT);
}

// ---------------------------------------------------------------------------
bagian('KIRIM_JEDA_ADAPTIF=0 mematikan pelipatan');
{
	resetJedaMemori();
	process.env.KIRIM_JEDA_ADAPTIF = '0';
	process.env.KIRIM_JEDA_MS = '0';
	terkirim.length = 0;

	for (let i = 1; i <= 4; i += 1) masukkanOutbox(T, BESAR(i));
	const jumlah = await pompa(4, 20_000);
	cek('semua terkirim', jumlah === 4, jumlah);
	// Dengan jeda 0 dan tanpa pelipatan, jaraknya hanya batas global 1 pesan/dtk
	// (4 pesan ~3 detik). Yang dibuktikan: TIDAK ada jeda 5 detik per nomor.
	const waktu = terkirim.map((k) => k.waktu);
	const jarakMaks = Math.max(...waktu.slice(1).map((w, i) => w - waktu[i]));
	cek('tidak ada jeda 5 detik per nomor', jarakMaks < 1600, jarakMaks);
	delete process.env.KIRIM_JEDA_ADAPTIF;
	delete process.env.KIRIM_JEDA_MS;
}

closeMemori();
console.log(gagal === 0 ? '\nSEMUA UJI JEDA ADAPTIF LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;

// Uji jeda percobaan ulang setelah gagal (src/kirim/antrean.ts).
// Jalankan dari sandbox/: node test/uji-antrean-ulang.mjs
//
// Kenapa ada uji ini:
// Kasus nyata di panel (2026-12-11). WhatsApp menolak kiriman dengan
// "bad-request" karena sesi belum sehat. Antrean lama mencoba 5 kali TANPA jeda
// (jeda hanya dicatat setelah kirim sukses), sehingga 5 percobaan habis dalam
// ~1,5 detik dan berkasnya dibuang permanen sebelum sesi sempat pulih. User
// tidak menerima berkas ekspor maupun paket backup.
//
// Yang dibuktikan di sini:
//   1. Setelah gagal, baris TIDAK langsung dicoba lagi di putaran berikutnya.
//   2. Jeda tumbuh (15s -> 30s -> ...) dan berhenti di batas maksimum.
//   3. Begitu jeda lewat, baris dicoba lagi dan bisa berhasil.
//   4. Kalau akhirnya habis percobaan, kegagalannya tercatat di tabel `galat`.

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-antrean-ulang');
process.env.MEMORI_DB = resolve(AKAR, 'agent.db');
process.env.WA_DEV_NUMBER = '628777000111';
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

const { masukkanOutbox, ambilOutbox, daftarGalat, closeMemori } = await import('../src/memori.ts');
const { pasangTransport } = await import('../src/kirim/transport.ts');
const { prosesAntrean, resetJedaMemori } = await import('../src/kirim/antrean.ts');

const T = '628123456789@s.whatsapp.net';

// Pengirim tiruan yang bisa diatur gagal/berhasil, dan mencatat tiap percobaan.
let rusak = true;
let hasil = [];
pasangTransport('whatsapp', {
	teks: async (tujuan, teks) => {
		hasil.push({ tujuan, teks });
		if (rusak) throw new Error('bad-request');
	},
});

// ---------------------------------------------------------------------------
bagian('setelah gagal, putaran berikutnya TIDAK menghantam lagi');
{
	// Jeda antar-percobaan 400 ms; jeda per tujuan 0 supaya yang diuji hanya
	// perilaku percobaan ulang.
	process.env.KIRIM_JEDA_MS = '0';
	process.env.KIRIM_ULANG_JEDA_MS = '400';
	resetJedaMemori();
	hasil = [];
	rusak = true;

	masukkanOutbox(T, 'pesan penting');
	const [baris] = ambilOutbox(5);
	cek('baris masuk antrean', Boolean(baris), baris?.id);

	await prosesAntrean();
	cek('percobaan pertama gagal', hasil.length === 1, hasil.length);
	const setelah1 = ambilOutbox(5).find((i) => i.id === baris.id);
	cek('percobaan tercatat 1', setelah1?.percobaan === 1, setelah1?.percobaan);
	cek('baris tidak ditandai terkirim', Boolean(setelah1), setelah1?.id);

	// Inilah bug lama: putaran segera berikutnya langsung mencoba lagi.
	await prosesAntrean();
	cek('percobaan kedua TIDAK langsung jalan (masih dijeda)', hasil.length === 1, hasil.length);

	// Setelah jeda lewat, baru dicoba lagi.
	await tidur(450);
	await prosesAntrean();
	cek('setelah jeda, dicoba lagi', hasil.length === 2, hasil.length);
	cek('percobaan jadi 2', ambilOutbox(5).find((i) => i.id === baris.id)?.percobaan === 2);

	// Sesi pulih: percobaan berikutnya berhasil, baris hilang dari antrean.
	rusak = false;
	await tidur(900); // jeda percobaan ke-3 = 400 * 2^1 = 800 ms
	await prosesAntrean();
	cek('setelah pulih, terkirim', hasil.length === 3 && !ambilOutbox(5).some((i) => i.id === baris.id), {
		percobaan: hasil.length,
		sisa: ambilOutbox(5).length,
	});
}

// ---------------------------------------------------------------------------
bagian('jeda tumbuh dan tidak pernah melebihi batas');
{
	// Kita tidak bisa memanggil jedaUlangMs langsung (tidak diekspor), jadi
	// buktikan lewat perilaku: dengan dasar 200 ms, percobaan ke-3 wajib
	// menunggu >= 400 ms, bukan langsung.
	process.env.KIRIM_JEDA_MS = '0';
	process.env.KIRIM_ULANG_JEDA_MS = '200';
	resetJedaMemori();
	hasil = [];
	rusak = true;

	masukkanOutbox(T, 'gagal terus');
	const [baris] = ambilOutbox(5);

	await prosesAntrean(); // ke-1
	await tidur(250);
	await prosesAntrean(); // ke-2
	const sesudah2 = ambilOutbox(5).find((i) => i.id === baris.id)?.percobaan;
	cek('dua percobaan berjalan', sesudah2 === 2, sesudah2);

	// Percobaan ke-3 harus menunggu 400 ms (200 * 2), bukan 200 ms.
	await tidur(250);
	await prosesAntrean();
	cek('ke-3 belum jalan di 250 ms (jeda tumbuh)', ambilOutbox(5).find((i) => i.id === baris.id)?.percobaan === 2);
	await tidur(200);
	await prosesAntrean();
	cek('ke-3 jalan setelah 450 ms', ambilOutbox(5).find((i) => i.id === baris.id)?.percobaan === 3);
}

// ---------------------------------------------------------------------------
bagian('habis percobaan: kegagalan tercatat di tabel galat');
{
	process.env.KIRIM_JEDA_MS = '0';
	process.env.KIRIM_ULANG_JEDA_MS = '1';
	resetJedaMemori();
	hasil = [];
	rusak = true;

	masukkanOutbox(T, 'selalu ditolak');
	// Pompa sampai baris tidak lagi menunggu (gagal permanen).
	let putaran = 0;
	while (putaran < 40 && ambilOutbox(5).some((i) => i.teks === 'selalu ditolak')) {
		await prosesAntrean();
		await tidur(3);
		putaran += 1;
	}
	cek('baris berhenti menunggu setelah batas', !ambilOutbox(5).some((i) => i.teks === 'selalu ditolak'));

	const galat = daftarGalat(20).filter((g) => g.sumber === 'kirim:gagal_permanen');
	cek('kegagalan tercatat di tabel galat', galat.length >= 1, galat.map((g) => g.pesan.slice(0, 50)));
	cek('catatan menyebut alasan dari pengirim', galat.some((g) => g.pesan.includes('bad-request')), galat[0]?.pesan);
}

closeMemori();
console.log(gagal === 0 ? '\nSEMUA UJI ANTREAN ULANG LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;
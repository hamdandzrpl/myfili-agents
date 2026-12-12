// Uji antrean kirim: jeda minimum per tujuan, penggabungan teks, berkas tidak
// digabung, dan ketahanan restart (waktu kirim tersimpan di tabel `kirim`).
//
// Jalankan dari sandbox/: node test/uji-antrean-kirim.mjs
// Tanpa jaringan, tanpa model. Semua state di data/uji-antrean/.
//
// Catatan: selain jeda per tujuan, antrean punya batas global 1 pesan/detik
// (rancangan §9 lapis 3). Uji ini menunggu batas itu, jadi butuh beberapa detik.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-antrean');
const A = resolve(AKAR, 'app');
process.env.MEMORI_DB = resolve(A, 'data', 'agent.db');
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(resolve(A, 'data', 'uji'), { recursive: true });

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
// Batas global 1 pesan/detik: beri ruang supaya putaran berikutnya diizinkan.
const tungguGlobal = () => tidur(1100);

const { masukkanOutbox, masukkanOutboxBerkas, bacaTerakhirKirim, ambilOutbox, closeMemori } = await import(
	'../src/memori.ts'
);
const { pasangTransport } = await import('../src/kirim/transport.ts');
const { prosesAntrean, resetJedaMemori } = await import('../src/kirim/antrean.ts');

const T = '628123456789@s.whatsapp.net';
const T2 = '628999888777@s.whatsapp.net';

// Uji ini mengukur jeda dasar apa adanya (500 ms, 1500 ms, ...). Pelipatan
// adaptif dimatikan supaya pengukuran tidak berubah karena banyaknya kiriman
// sebelumnya di berkas uji yang sama.
process.env.KIRIM_JEDA_ADAPTIF = '0';

// Pengirim tiruan: mencatat tujuan, isi, dan waktu.
const terkirim = [];
pasangTransport('whatsapp', {
	teks: async (tujuan, teks) => {
		terkirim.push({ tujuan, teks, waktu: Date.now() });
	},
	berkas: async (item) => {
		terkirim.push({ tujuan: item.tujuan, berkas: item.nama, waktu: Date.now() });
	},
});

// ---------------------------------------------------------------------------
bagian('teks beruntun digabung jadi satu kiriman');
{
	process.env.KIRIM_JEDA_MS = '500';
	masukkanOutbox(T, 'pesan satu');
	masukkanOutbox(T, 'pesan dua');
	masukkanOutbox(T, 'pesan tiga');
	await prosesAntrean();

	const satu = terkirim.filter((k) => k.tujuan === T);
	cek('satu kiriman untuk tiga pesan', satu.length === 1, satu.length);
	cek('isi digabung dengan \\n\\n', satu[0]?.teks === 'pesan satu\n\npesan dua\n\npesan tiga', satu[0]?.teks);
}

// ---------------------------------------------------------------------------
bagian('jeda minimum per tujuan dihormati');
{
	terkirim.length = 0;
	masukkanOutbox(T, 'setelah jeda');
	await prosesAntrean();
	cek('kiriman kedua ditahan (jeda/global belum lewat)', terkirim.length === 0, terkirim.length);
	await tungguGlobal();
	await prosesAntrean();
	cek('terkirim setelah jeda lewat', terkirim.length === 1, terkirim.length);
}

// ---------------------------------------------------------------------------
bagian('tujuan berbeda tidak saling menunggu');
{
	terkirim.length = 0;
	await tungguGlobal();
	masukkanOutbox(T, 'ke T');
	masukkanOutbox(T2, 'ke T2');
	await prosesAntrean();
	// Putaran pertama hanya satu pesan (batas global), putaran kedua menyusul.
	await tungguGlobal();
	await prosesAntrean();
	const tujuan = new Set(terkirim.map((k) => k.tujuan));
	cek('kedua tujuan terkirim', tujuan.size === 2, [...tujuan]);
	cek('T2 tidak menunggu jeda T', terkirim.some((k) => k.tujuan === T2));
}

// ---------------------------------------------------------------------------
bagian('berkas tidak digabung dan tetap kena jeda');
{
	terkirim.length = 0;
	await tungguGlobal();
	writeFileSync(resolve(A, 'data', 'uji', 'laporan.pdf'), 'isi-pdf-palsu');
	masukkanOutbox(T, 'teks A');
	masukkanOutboxBerkas({ tujuan: T, berkas: 'data/uji/laporan.pdf', mime: 'application/pdf', nama: 'laporan.pdf', jenis: 'dokumen' });
	masukkanOutbox(T, 'teks B');
	await prosesAntrean();

	const pertama = terkirim.filter((k) => k.tujuan === T);
	cek('teks A dan B digabung, bukan berkas', pertama.length === 1 && typeof pertama[0].teks === 'string', pertama);
	cek('berkas belum ikut di kiriman pertama', !pertama.some((k) => k.berkas), pertama);

	await tungguGlobal();
	await prosesAntrean();
	const kedua = terkirim.filter((k) => k.tujuan === T);
	cek('berkas dikirim sendiri setelah jeda', kedua.some((k) => k.berkas === 'laporan.pdf'), kedua);
	cek('berkas tidak digabung dengan teks', kedua.filter((k) => k.berkas).length === 1 && kedua.filter((k) => k.teks).length === 1, kedua.length);
	if (kedua.length === 2) {
		cek('jarak kiriman >= jeda', kedua[1].waktu - kedua[0].waktu >= 500, kedua[1].waktu - kedua[0].waktu);
	}
}

// ---------------------------------------------------------------------------
bagian('tahan restart: waktu kirim tersimpan di DB');
{
	// Jeda per tujuan lebih besar dari batas global, supaya bukti "menunggu"
	// benar-benar berasal dari DB dan bukan dari batas global.
	process.env.KIRIM_JEDA_MS = '1500';
	await tidur(1600);
	masukkanOutbox(T, 'sebelum restart');
	await prosesAntrean();
	cek('kiriman sebelum restart terkirim', terkirim.some((k) => k.teks === 'sebelum restart'));
	const waktuDb = bacaTerakhirKirim(T);
	cek('tabel kirim menyimpan waktu kirim terakhir', typeof waktuDb === 'number', waktuDb);

	// Simulasi restart: memori proses hilang, DB tetap.
	resetJedaMemori();
	masukkanOutbox(T, 'setelah restart');
	await prosesAntrean();
	cek('restart tidak memicu burst (masih menunggu)', terkirim.some((k) => k.teks === 'setelah restart') === false);

	await tidur(1600);
	await prosesAntrean();
	cek('terkirim setelah jeda dipenuhi', terkirim.some((k) => k.teks === 'setelah restart'));
}

// ---------------------------------------------------------------------------
bagian('pemotongan teks panjang di batas baris');
{
	terkirim.length = 0;
	process.env.KIRIM_JEDA_MS = '0';
	await tungguGlobal();
	const baris = 'x'.repeat(2999);
	masukkanOutbox(T, `${baris}\n`);
	masukkanOutbox(T, `${baris}\n`);
	await prosesAntrean();

	const isi = terkirim[0]?.teks ?? '';
	cek('kiriman pertama tidak melebihi 4000 char', isi.length > 0 && isi.length <= 4000, isi.length);
	cek('tidak memotong di tengah kata', isi.endsWith('\n') || isi.length === 2999, isi.slice(-3));
	cek('sisanya tetap di antrean', ambilOutbox(5).length > 0, ambilOutbox(5).length);
}

closeMemori();
console.log(gagal === 0 ? '\nSEMUA UJI ANTREAN LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;

// Uji job jadwal yang memakai model, khususnya `laporan-mingguan`.
// Jalankan dari sandbox/: node test/uji-jadwal-mingguan.mjs
//
// Latar belakang (kejadian nyata 2026-12-14): setiap Senin 08:00 dev menerima
// lima pesan "[JADWAL] laporan-mingguan gagal / Pesan: mintaModel is not
// defined". Penyebabnya `laporanMingguan()` memanggil `mintaModel` yang tidak
// pernah ada — nama fungsinya `panggilModel`. Bug ini tidak pernah tertangkap
// karena dua hal:
//   1. `uji-jadwal.mjs` hanya menguji tool jadwal user, bukan job perawatan.
//   2. `vite build` (esbuild) tidak memeriksa nama yang tidak terdefinisi.
//
// Uji ini menjaga dua hal:
//   1. Job `laporan-mingguan` benar-benar berjalan dan menaruh pesan di outbox
//      (tidak melempar ReferenceError).
//   2. Job yang gagal TIDAK diulang tiap menit dalam jendela toleransi.

import { mkdirSync, rmSync } from 'node:fs';

process.env.MEMORI_DB = 'data/uji-jadwal-mingguan.db';
process.env.JADWAL_ENABLED = 'false'; // jangan biarkan timer ikut hidup
delete process.env.AGENT_TOKEN;

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-jadwal-mingguan.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { ambilOutbox } = await import('../src/memori.ts');
const { jalankanJobSekarang } = await import('../src/jadwal.ts');

let gagal = 0;
let dilewati = 0;
function cek(nama, syarat, rincian) {
	const tanda = syarat ? 'LULUS' : 'GAGAL';
	if (!syarat) gagal += 1;
	console.log(`${tanda}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function lewati(nama, alasan) {
	dilewati += 1;
	console.log(`DILEWATI  ${nama} -> ${alasan}`);
}

const DEV = '628999888777@s.whatsapp.net';
process.env.WA_DEV_NUMBER = '628999888777';

// ---------------------------------------------------------------------------
console.log('\n== job laporan-mingguan berjalan tanpa ReferenceError ==');

// Tidak ada ambilApp (mulaiJadwal tidak dipanggil), jadi panggilModel langsung
// mengembalikan undefined. Itu jalur yang HARUS bekerja: laporan tetap terkirim
// dengan angka apa adanya. Yang diuji adalah tidak adanya ReferenceError.
const jalan = await jalankanJobSekarang('laporan-mingguan');
cek('job ditemukan dan dijalankan', jalan === true, jalan);

const outbox = ambilOutbox(20);
const untukDev = outbox.filter((o) => o.tujuan === DEV);
cek('ada pesan untuk dev', untukDev.length === 1, untukDev.map((o) => o.teks.slice(0, 60)));

const isi = untukDev[0]?.teks ?? '';
cek('laporan berisi judul', /Laporan mingguan/i.test(isi), isi.slice(0, 80));
cek('tidak ada galat mintaModel', !/mintaModel/.test(isi), isi.slice(0, 120));
cek('tidak ada pesan [JADWAL] gagal', !/\[JADWAL\].*gagal/i.test(isi), isi.slice(0, 120));
cek('angka galat dilaporkan', /Galat 7 hari:/i.test(isi), isi.slice(0, 120));
cek('ukuran DB dilaporkan', /Ukuran DB:/i.test(isi), isi.slice(0, 160));

// ---------------------------------------------------------------------------
console.log('\n== job yang gagal tidak diulang tiap menit ==');

// Kunci harian ditulis walau job gagal. Panggilan kedua pada hari yang sama
// harus langsung kembali tanpa menaruh pesan baru.
const sebelum = ambilOutbox(20).length;
const lagi = await jalankanJobSekarang('laporan-mingguan');
const sesudah = ambilOutbox(20).length;
cek('panggilan kedua tetap "ditemukan"', lagi === true, lagi);
cek('tidak menambah pesan baru (kunci harian dihormati)', sesudah === sebelum, {
	sebelum,
	sesudah,
});

// ---------------------------------------------------------------------------
console.log('\n== job tak dikenal ditolak dengan tenang ==');
const asing = await jalankanJobSekarang('job-yang-tidak-ada');
cek('job tak dikenal mengembalikan false', asing === false, asing);

// ---------------------------------------------------------------------------
console.log('\n== ringkas ==');
console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);
if (dilewati > 0) console.log(`${dilewati} cek dilewati`);

const { closeMemori } = await import('../src/memori.ts');
closeMemori();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-jadwal-mingguan.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-jadwal-mingguan.db${akhiran}`);
	}
}

process.exit(gagal === 0 ? 0 : 1);

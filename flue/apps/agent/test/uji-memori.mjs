// Uji modul memori + antrean notifikasi, tanpa jaringan dan tanpa model.
// Jalankan dari sandbox/: node test/uji-memori.mjs
//
// Fokus pada hal yang tidak tercakup e2e:
// - kunci fakta yang sama menimpa, bukan menumpuk
// - hapus satu kunci vs semua kunci
// - pencarian arsip FTS dan isolasi antar nomor
// - batas 80 fakta
// - antrean dev benar-benar memanggil pengirim, menandai terkirim,
//   menaikkan percobaan saat gagal, dan berhenti setelah batas percobaan

import { mkdirSync, rmSync } from 'node:fs';

process.env.MEMORI_DB = 'data/uji-memori.db';
process.env.WA_DEV_NUMBER = '628999000111';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-memori.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const memori = await import('../src/memori.ts');
const notifikasi = await import('../src/notifikasi.ts');

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
};

const A = '628111@s.whatsapp.net';
const B = '628222@s.whatsapp.net';

// ---------------------------------------------------------------------------
console.log('\n== fakta ==');
memori.tulisFakta(A, [{ kunci: 'kota', nilai: 'Bandung' }]);
memori.tulisFakta(A, [
	{ kunci: 'kota', nilai: 'Jakarta' },
	{ kunci: 'nama', nilai: 'Rina' },
]);
const faktaA = memori.bacaFakta(A);
cek('kunci sama menimpa', faktaA.filter((f) => f.kunci === 'kota').length === 1, faktaA);
cek('nilai terbaru dipakai', faktaA.find((f) => f.kunci === 'kota')?.nilai === 'Jakarta');
cek('fakta lain tetap ada', faktaA.some((f) => f.kunci === 'nama' && f.nilai === 'Rina'));

memori.tulisFakta(A, [{ kunci: 'kota', nilai: '  ' }]);
cek('nilai kosong diabaikan', memori.bacaFakta(A).find((f) => f.kunci === 'kota')?.nilai === 'Jakarta');

cek('hapus satu kunci', memori.hapusFakta(A, 'kota') === 1);
cek('kunci lain selamat', memori.bacaFakta(A).some((f) => f.kunci === 'nama'));
cek('hapus semua', memori.hapusFakta(A) === 1);
cek('fakta habis', memori.bacaFakta(A).length === 0);

// Batas 80 fakta: yang lama dibuang, yang baru dipertahankan.
const banyak = [];
for (let i = 0; i < 85; i += 1) banyak.push({ kunci: `k${i}`, nilai: `v${i}` });
memori.tulisFakta(B, banyak);
const faktaB = memori.bacaFakta(B);
cek('fakta dibatasi 80', faktaB.length === 80, faktaB.length);
cek('yang terbaru dipertahankan', faktaB.at(-1)?.kunci === 'k84', faktaB.at(-1)?.kunci);

// ---------------------------------------------------------------------------
console.log('\n== arsip ==');
memori.simpanArsip(A, 'masuk', 'warna brand yang saya pilih biru laut');
memori.simpanArsip(A, 'keluar', 'baik, biru laut');
memori.simpanArsip(B, 'masuk', 'warna brand merah');

const cariA = memori.cariArsip(A, 'warna brand');
cek('arsip A ditemukan', cariA.length >= 1, cariA.length);
cek('arsip A tidak memuat pesan B', cariA.every((h) => !h.teks.includes('merah')), cariA.map((h) => h.teks));

const cariB = memori.cariArsip(B, 'warna brand');
cek('arsip B hanya milik B', cariB.length === 1 && cariB[0].teks.includes('merah'), cariB.map((h) => h.teks));

cek('arsip kosong tidak disimpan', (memori.simpanArsip(A, 'masuk', '   '), memori.jumlahArsip(A)) === 2);
cek('kueri tanpa kata diabaikan', memori.cariArsip(A, 'a b c').length === 0);

// ---------------------------------------------------------------------------
console.log('\n== notifikasi dev ==');
cek('jid dev dari env', notifikasi.jidDev() === '628999000111@s.whatsapp.net', notifikasi.jidDev());

const terkirim = [];
let gagalSekali = true;
notifikasi.pasangPengirim(async (tujuan, teks) => {
	if (teks.includes('GAGAL') && gagalSekali) {
		gagalSekali = false;
		throw new Error('socket putus');
	}
	terkirim.push({ tujuan, teks });
});

notifikasi.antreKeDev('halo dev');
await notifikasi.prosesAntrean();
cek('pesan sampai ke pengirim', terkirim.some((t) => t.teks === 'halo dev'), terkirim);
cek('ditujukan ke nomor dev', terkirim[0]?.tujuan === '628999000111@s.whatsapp.net', terkirim[0]?.tujuan);

notifikasi.antreKeDev('Pesan GAGAL');
await notifikasi.prosesAntrean();
const sisa = memori.ambilOutbox(5);
cek('gagal kirim tidak ditandai terkirim', sisa.some((o) => o.teks.includes('GAGAL')), sisa);

// Percobaan berikutnya berhasil.
await notifikasi.prosesAntrean();
cek('percobaan ulang berhasil', memori.ambilOutbox(5).length === 0, memori.ambilOutbox(5));

// Batas percobaan: pesan yang selalu gagal dilewati, tidak macet selamanya.
notifikasi.pasangPengirim(async () => {
	throw new Error('mati');
});
notifikasi.antreKeDev('selalu gagal');
for (let i = 0; i < 6; i += 1) await notifikasi.prosesAntrean();
cek('antrean tidak macet setelah 5 percobaan', memori.ambilOutbox(5).length === 0, memori.ambilOutbox(5));

notifikasi.hentikanAntrean();

// ---------------------------------------------------------------------------
console.log('\n== ringkas ==');
console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);

memori.closeMemori();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-memori.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-memori.db${akhiran}`);
	}
}

process.exit(gagal === 0 ? 0 : 1);
// Uji pembatas hasil tool besar, tanpa jaringan dan tanpa model.
// Jalankan dari sandbox/: node test/uji-ringkas.mjs
//
// Fokus:
// - daftar yang panjang dipotong ke batas, penanda baris_dipotong muncul
// - daftar yang pendek dibiarkan apa adanya (tidak ada penanda palsu)
// - kunci lain di hasil tidak tersentuh, field "teks" tidak ikut dipotong
// - objek asli tidak berubah (tidak ada mutasi di tempat)
// - penanda TIDAK menimpa `dipotong`/`jumlah_total` milik tool lain
// - batas aneh (0, negatif, pecahan) tetap menyisakan minimal 1 baris

import { potongDaftar, BATAS_BARIS_BAWAAN } from '../src/tools/ringkas.ts';

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
};

// ---------------------------------------------------------------------------
console.log('\n== daftar panjang ==');
const panjang = {
	ok: true,
	teks: 'ringkasan angka yang dipakai model',
	mutasi: Array.from({ length: 200 }, (_, i) => ({ nomor: `J-${i}`, total: i })),
};
const dipotong = potongDaftar(panjang, 'mutasi');
cek('dipotong ke batas bawaan', dipotong.mutasi.length === BATAS_BARIS_BAWAAN, dipotong.mutasi.length);
cek('penanda baris_dipotong berisi total asli', dipotong.baris_dipotong?.mutasi === 200, dipotong.baris_dipotong);
cek('catatan menyebut jumlah', /25 dari 200/.test(dipotong.catatan_baris ?? ''), dipotong.catatan_baris?.slice(0, 45));
cek('teks tidak ikut dipotong', dipotong.teks === panjang.teks);
cek('baris pertama tetap sama', dipotong.mutasi[0].nomor === 'J-0');
cek('objek asli tidak berubah', panjang.mutasi.length === 200, panjang.mutasi.length);

// ---------------------------------------------------------------------------
console.log('\n== tidak menimpa field tool lain ==');
const punyaFieldLain = {
	mutasi: Array.from({ length: 60 }, (_, i) => ({ n: i })),
	dipotong: false,
	jumlah_total: 500,
};
const jaga = potongDaftar(punyaFieldLain, 'mutasi', 30);
cek('field dipotong milik tool tetap', jaga.dipotong === false, jaga.dipotong);
cek('field jumlah_total milik tool tetap', jaga.jumlah_total === 500, jaga.jumlah_total);
cek('penanda baru terpisah', jaga.baris_dipotong?.mutasi === 60, jaga.baris_dipotong);

// ---------------------------------------------------------------------------
console.log('\n== daftar pendek ==');
const pendek = { ok: true, mutasi: [{ nomor: 'J-1' }] };
const utuh = potongDaftar(pendek, 'mutasi');
cek('tidak ada penanda palsu', utuh.baris_dipotong === undefined, utuh.baris_dipotong);
cek('objek dikembalikan apa adanya', utuh === pendek);
cek('daftar tetap utuh', utuh.mutasi.length === 1);

// ---------------------------------------------------------------------------
console.log('\n== batas khusus ==');
const batas40 = potongDaftar(
	{ mutasi: Array.from({ length: 50 }, (_, i) => ({ n: i })) },
	'mutasi',
	40,
);
cek('batas 40 dihormati', batas40.mutasi.length === 40, batas40.mutasi.length);
cek('total 50 dilaporkan', batas40.baris_dipotong?.mutasi === 50, batas40.baris_dipotong);

const nol = potongDaftar({ mutasi: Array.from({ length: 5 }, (_, i) => ({ n: i })) }, 'mutasi', 0);
cek('batas 0 tetap menyisakan 1 baris', nol.mutasi.length === 1, nol.mutasi.length);

const negatif = potongDaftar({ mutasi: Array.from({ length: 5 }, (_, i) => ({ n: i })) }, 'mutasi', -3);
cek('batas negatif tetap menyisakan 1 baris', negatif.mutasi.length === 1, negatif.mutasi.length);

const pecahan = potongDaftar({ mutasi: Array.from({ length: 5 }, (_, i) => ({ n: i })) }, 'mutasi', 2.9);
cek('batas pecahan dibulatkan ke bawah', pecahan.mutasi.length === 2, pecahan.mutasi.length);

// ---------------------------------------------------------------------------
console.log('\n== kunci yang bukan daftar ==');
const bukanDaftar = { mutasi: 'bukan array', jurnal: null };
cek('bukan array dibiarkan', potongDaftar(bukanDaftar, 'mutasi') === bukanDaftar);
cek('null dibiarkan', potongDaftar(bukanDaftar, 'jurnal') === bukanDaftar);
cek('kunci tidak ada dibiarkan', potongDaftar({ a: 1 }, 'tidakAda').a === 1);

// ---------------------------------------------------------------------------
console.log('\n== ringkas ==');
console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
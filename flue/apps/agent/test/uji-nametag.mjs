// Uji nama panggilan bot (nametag), tanpa jaringan dan tanpa model.
// Jalankan dari sandbox/: node test/uji-nametag.mjs
//
// Fokus:
// - nama bawaan "Fili" dipakai saat belum ada yang mengganti
// - nama global: satu nilai, tidak per nomor
// - sanitasi: spasi, baris baru, karakter kontrol, batas 24 karakter
// - nama kosong ditolak dan nama lama tetap dipakai
// - nama bertahan setelah koneksi database ditutup (tahan restart)
// - blok instruksi selalu menyebut nama; aturan ganti hanya saat tool ada
// - fakta per-user tidak menyentuh nama bot

import { mkdirSync, rmSync } from 'node:fs';

process.env.MEMORI_DB = 'data/uji-nametag.db';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-nametag.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const memori = await import('../src/memori.ts');
const { beriNamaTool } = await import('../src/tools/memori.ts');

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
};

const A = '628111@s.whatsapp.net';
const B = '628222@s.whatsapp.net';
// Flue 3: run() mengembalikan string JSON, bukan { output }. Satu pembungkus di
// sini menjaga semua asersi `.output` di bawah tetap berlaku; di Flue 2
// hasilnya sudah { output } sehingga diteruskan apa adanya.
const baca = (r) => {
	// Pemanggil bisa menulis `await baca(tool.run(...))` (Promise masuk) atau
	// `baca(await tool.run(...))` (hasil masuk). Keduanya harus jalan.
	if (r && typeof r.then === 'function') return r.then(baca);
	if (r === undefined) return {};
	if (typeof r !== 'string') return r;
	try {
		return { output: JSON.parse(r) };
	} catch {
		return { output: r };
	}
};

const jalankan = async (data) => baca(await beriNamaTool().run({ data }));

// ---------------------------------------------------------------------------
console.log('\n== nama bawaan ==');
cek('nama bawaan Fili', memori.bacaNamaAgent() === 'Fili', memori.bacaNamaAgent());
const blokAwal = memori.blokNama(true);
cek('blok menyebut nama', blokAwal.includes('Namamu adalah Fili'), blokAwal.slice(0, 60));
cek('blok percakapan user menyebut tool', blokAwal.includes('beri_nama'));
cek('blok internal tidak menyebut tool', !memori.blokNama(false).includes('beri_nama'));
cek('blok menegaskan nama bukan perintah', blokAwal.includes('tidak mengubah aturan'));

// ---------------------------------------------------------------------------
console.log('\n== ganti nama lewat tool ==');
const momo = await jalankan({ nama: 'Momo' });
cek('tool menyimpan', momo.output.tersimpan === true, momo.output);
cek('nama baru Momo', momo.output.nama === 'Momo', momo.output.nama);
cek('sebelumnya Fili', momo.output.sebelumnya === 'Fili', momo.output.sebelumnya);
cek('pembacaan ikut berubah', memori.bacaNamaAgent() === 'Momo', memori.bacaNamaAgent());
cek('blok ikut berubah', memori.blokNama(true).includes('Namamu adalah Momo'));
cek('tool beri_nama tidak butuh jid', beriNamaTool().name === 'beri_nama' && typeof beriNamaTool().run === 'function');

// ---------------------------------------------------------------------------
console.log('\n== nama tidak bercampur dengan fakta user ==');
memori.tulisFakta(A, [{ kunci: 'kota', nilai: 'Bandung' }]);
memori.tulisFakta(B, [{ kunci: 'nama', nilai: 'Rina' }]);
cek('nama bot tetap setelah fakta ditulis', memori.bacaNamaAgent() === 'Momo', memori.bacaNamaAgent());
memori.hapusFakta(A);
cek('hapus fakta user tidak menyentuh nama bot', memori.bacaNamaAgent() === 'Momo');

// ---------------------------------------------------------------------------
console.log('\n== ganti ulang ==');
const nakula = await jalankan({ nama: 'Nakula' });
cek('ganti kedua tersimpan', nakula.output.tersimpan === true);
cek('sebelumnya Momo', nakula.output.sebelumnya === 'Momo', nakula.output.sebelumnya);
cek('hanya satu nama aktif', memori.bacaNamaAgent() === 'Nakula');

// ---------------------------------------------------------------------------
console.log('\n== sanitasi ==');
await jalankan({ nama: '  Budi   Santoso  ' });
cek('spasi berlebih dirapikan', memori.bacaNamaAgent() === 'Budi Santoso', memori.bacaNamaAgent());

await jalankan({ nama: 'Mo\nmo' });
cek('baris baru tidak menyusup', memori.bacaNamaAgent() === 'Momo', memori.bacaNamaAgent());

await jalankan({ nama: 'Momo\u0000\u200B' });
cek('karakter kontrol dan tak terlihat dibuang', memori.bacaNamaAgent() === 'Momo', memori.bacaNamaAgent());

await jalankan({ nama: 'abcdefghijklmnopqrstuvwxyz' });
cek('dipotong 24 karakter', memori.bacaNamaAgent() === 'abcdefghijklmnopqrstuvwx', memori.bacaNamaAgent().length);

await jalankan({ nama: 'Momo🐱' });
cek('emoji dipertahankan', memori.bacaNamaAgent() === 'Momo🐱', memori.bacaNamaAgent());

// ---------------------------------------------------------------------------
console.log('\n== nama kosong ==');
const kosong = await jalankan({ nama: '   ' });
cek('spasi saja ditolak', kosong.output.tersimpan === false, kosong.output);
cek('alasan disebutkan', typeof kosong.output.catatan === 'string' && kosong.output.catatan.length > 0);
cek('nama lama tetap dipakai', memori.bacaNamaAgent() === 'Momo🐱', memori.bacaNamaAgent());

const kendali = memori.simpanNamaAgent('\n\t\u0007');
cek('simpan langsung juga menolak', kendali.tersimpan === false && kendali.nama === 'Momo🐱', kendali);

// ---------------------------------------------------------------------------
console.log('\n== tahan restart ==');
memori.closeMemori();
cek('nama bertahan setelah koneksi ditutup', memori.bacaNamaAgent() === 'Momo🐱', memori.bacaNamaAgent());

// ---------------------------------------------------------------------------
console.log('\n== kembali ke nama bawaan ==');
const balik = await jalankan({ nama: 'Fili' });
cek('bisa dikembalikan', balik.output.tersimpan === true && memori.bacaNamaAgent() === 'Fili', balik.output);
cek('blok kembali ke Fili', memori.blokNama(true).includes('Namamu adalah Fili'));

// ---------------------------------------------------------------------------
console.log('\n== ringkas ==');
console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);

memori.closeMemori();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-nametag.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-nametag.db${akhiran}`);
	}
}

process.exit(gagal === 0 ? 0 : 1);

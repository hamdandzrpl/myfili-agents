// Uji pencatat pemakaian token, tanpa jaringan dan tanpa model.
// Jalankan dari sandbox/: node test/uji-pemakaian.mjs
//
// Fokus:
// - baris pemakaian tersimpan dan bisa dibaca kembali
// - angka 0 / negatif tidak menambah baris (percakapan internal tanpa model)
// - ringkasan menjumlah input/output/cache dan rata-rata per balasan
// - ringkasan memisahkan per nomor dan menandai baris internal
// - rentang hari benar-benar menyaring baris lama

import { mkdirSync, rmSync } from 'node:fs';

process.env.MEMORI_DB = 'data/uji-pemakaian.db';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-pemakaian.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const memori = await import('../src/memori.ts');

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
};

const A = '628111@s.whatsapp.net';
const B = '628222@s.whatsapp.net';

// ---------------------------------------------------------------------------
console.log('\n== kosong ==');
const awal = memori.ringkasPemakaian(7);
cek('tanpa catatan balasan 0', awal.balasan === 0, awal.balasan);
cek('tanpa catatan total 0', awal.total === 0, awal.total);
cek('rata-rata 0', awal.rata_input === 0, awal.rata_input);

// ---------------------------------------------------------------------------
console.log('\n== pencatatan dasar ==');
memori.catatPemakaian({ jid: A, input: 1000, output: 200, cache_read: 800, cache_write: 0, total: 1200 });
memori.catatPemakaian({ jid: A, input: 1500, output: 300, cache_read: 1000, cache_write: 100, total: 1800 });
memori.catatPemakaian({ jid: B, input: 500, output: 100, cache_read: 0, cache_write: 0, total: 600 });
memori.catatPemakaian({ input: 300, output: 50, cache_read: 0, cache_write: 0, total: 350 });

const r = memori.ringkasPemakaian(7);
cek('empat balasan tercatat', r.balasan === 4, r.balasan);
cek('input dijumlah', r.input === 3300, r.input);
cek('output dijumlah', r.output === 650, r.output);
cek('cache_read dijumlah', r.cache_read === 1800, r.cache_read);
cek('cache_write dijumlah', r.cache_write === 100, r.cache_write);
cek('total dijumlah', r.total === 3950, r.total);
cek('rata-rata input dibulatkan', r.rata_input === 825, r.rata_input);

// ---------------------------------------------------------------------------
console.log('\n== baris nol dibuang ==');
memori.catatPemakaian({ jid: A, input: 0, output: 0, cache_read: 0, cache_write: 0, total: 0 });
memori.catatPemakaian({ jid: A, input: 10, output: 10, cache_read: 0, cache_write: 0, total: -5 });
cek('total 0 tidak menambah baris', memori.ringkasPemakaian(7).balasan === 4);

// ---------------------------------------------------------------------------
console.log('\n== per nomor ==');
const perNomor = memori.ringkasPemakaian(7).per_jid;
const barisA = perNomor.find((p) => p.jid === A);
const barisB = perNomor.find((p) => p.jid === B);
const barisInternal = perNomor.find((p) => p.jid === 'internal');
cek('nomor A terpisah', barisA?.balasan === 2 && barisA.input === 2500, barisA);
cek('nomor B terpisah', barisB?.balasan === 1 && barisB.input === 500, barisB);
cek('baris internal ditandai', barisInternal?.balasan === 1 && barisInternal.input === 300, barisInternal);
cek('diurutkan dari total terbesar', perNomor[0].jid === A, perNomor.map((p) => p.jid));

// ---------------------------------------------------------------------------
console.log('\n== saringan hari ==');
cek('hari 0 dianggap 1', memori.ringkasPemakaian(0).hari === 1);
cek('hari besar dibatasi 90', memori.ringkasPemakaian(999).hari === 90);

// ---------------------------------------------------------------------------
console.log('\n== tahan tutup-buka ==');
memori.closeMemori();
cek('angka tetap setelah koneksi ditutup', memori.ringkasPemakaian(7).balasan === 4);

// ---------------------------------------------------------------------------
console.log('\n== ringkas ==');
console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);

memori.closeMemori();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-pemakaian.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-pemakaian.db${akhiran}`);
	}
}

process.exit(gagal === 0 ? 0 : 1);

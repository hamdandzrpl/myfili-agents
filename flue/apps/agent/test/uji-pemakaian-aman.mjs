// Uji bahwa pencatatan pemakaian token TIDAK BISA membunuh balasan user.
// Jalankan dari sandbox/: node test/uji-pemakaian-aman.mjs
//
// Latar belakang (kejadian nyata 2026-12-14): user melaporkan "gambar
// dashboard terkirim tapi pesan model tidak". Salah satu penyebab yang mungkin
// adalah `catatPemakaian` di dalam `useResponseFinish`. Menurut dokumentasi
// Flue, hook itu FAIL-FAST: satu galat di sana menggagalkan seluruh balasan.
// Gambar dashboard sudah terlanjur masuk antrean di `useAgentFinish`, jadi user
// melihat gambar tanpa teks — tepat seperti gejalanya.
//
// Uji ini menjaga:
//   1. `catatPemakaian` membuang galat DB-nya sendiri, tidak melempar.
//   2. Kalau DB tidak bisa ditulisi, hook di agent.ts tetap selesai (tidak
//      melempar ke runtime).
//   3. Aturan "setiap balasan wajib berisi kalimat" ada di instruksi bersama.

import { mkdirSync, rmSync } from 'node:fs';

process.env.MEMORI_DB = 'data/uji-pemakaian-aman.db';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-pemakaian-aman.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const memori = await import('../src/memori.ts');
const { ATURAN_FORMAT_WA } = await import('../src/agents/format-wa.ts');

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
};

// ---------------------------------------------------------------------------
console.log('\n== pencatatan normal tetap jalan ==');

memori.catatPemakaian({
	jid: '628111@s.whatsapp.net',
	input: 100,
	output: 20,
	cache_read: 0,
	cache_write: 0,
	total: 120,
});
cek('satu baris tercatat', memori.ringkasPemakaian(7).balasan === 1, memori.ringkasPemakaian(7).balasan);

// ---------------------------------------------------------------------------
console.log('\n== angka aneh tidak melempar ==');

let melempar = false;
try {
	// NaN / Infinity / negatif / pecahan: semua harus dibuang diam-diam.
	memori.catatPemakaian({
		jid: undefined,
		input: Number.NaN,
		output: Number.POSITIVE_INFINITY,
		cache_read: -5,
		cache_write: 1.9,
		total: Number.NaN,
	});
	memori.catatPemakaian({ input: 1, output: 1, cache_read: 0, cache_write: 0, total: 0 });
	memori.catatPemakaian({ input: 1, output: 1, cache_read: 0, cache_write: 0, total: -1 });
} catch (error) {
	melempar = true;
	console.warn('galat:', error instanceof Error ? error.message : error);
}
cek('angka aneh tidak melempar', melempar === false);
cek('baris tidak bertambah', memori.ringkasPemakaian(7).balasan === 1, memori.ringkasPemakaian(7).balasan);

// ---------------------------------------------------------------------------
console.log('\n== DB terkunci: galat dibuang, tidak naik ke hook ==');

// Tutup koneksi lalu arahkan ke path yang tidak bisa dibuat (folder yang
// namanya dipakai sebagai file). Ini meniru DB yang tidak bisa ditulisi.
memori.closeMemori();
process.env.MEMORI_DB = 'data/uji-pemakaian-aman.db/folder-yang-tidak-bisa-dibuat.db';

let naik = false;
try {
	memori.catatPemakaian({ input: 10, output: 10, cache_read: 0, cache_write: 0, total: 20 });
} catch (error) {
	naik = true;
	console.warn('galat naik:', error instanceof Error ? error.message.slice(0, 120) : error);
}
cek('galat DB tidak naik ke pemanggil', naik === false);

// ---------------------------------------------------------------------------
console.log('\n== instruksi mewajibkan kalimat di setiap balasan ==');

cek(
	'aturan "SETIAP balasan wajib berisi kalimat" ada',
	/SETIAP balasan wajib berisi kalimat/.test(ATURAN_FORMAT_WA),
	ATURAN_FORMAT_WA.includes('SETIAP balasan wajib berisi kalimat'),
);
cek(
	'aturan menyebut larangan berhenti setelah tool',
	/Jangan pernah berhenti setelah memanggil tool/.test(ATURAN_FORMAT_WA),
);
cek(
	'aturan menyebut gambar/berkas tanpa penjelasan',
	/gambar atau berkas tanpa penjelasan/.test(ATURAN_FORMAT_WA),
);

// ---------------------------------------------------------------------------
console.log('\n== ringkas ==');
console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);

try {
	memori.closeMemori();
} catch {
	// sudah tertutup
}
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-pemakaian-aman.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-pemakaian-aman.db${akhiran}`);
	}
}

process.exit(gagal === 0 ? 0 : 1);

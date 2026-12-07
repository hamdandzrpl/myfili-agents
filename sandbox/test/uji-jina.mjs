// Uji tool internet tanpa memanggil Jina: global fetch diganti stub yang membalas
// bentuk respons nyata dari s.jina.ai / r.jina.ai. Yang diuji: pemecahan Markdown,
// penanganan status error, dan bentuk output tool (tetap sama seperti sebelumnya).
//
// Jalankan dari sandbox: node test/uji-jina.mjs

process.env.JINA_API_KEY = 'kunci-uji';

const { cariWeb } = await import('../src/tools/search.ts');
const { ambilUrl } = await import('../src/tools/fetch.ts');

const log = { warn: (pesan) => console.log('   [warn]', pesan) };

const BALASAN_CARI = `[1] Title: Resep Rendang Padang Asli Minang
[1] URL Source: https://contoh-resep.com/rendang-padang
[1] Description: Rendang padang asli memakai santan kental dan rempah lengkap.

## Resep lengkap

Bahan: daging sapi, santan, lengkuas, serai.

[2] Title: Cara Memasak Rendang - Wikipedia
[2] URL Source: https://id.wikipedia.org/wiki/Rendang
[2] Description: Rendang adalah masakan daging bercita rasa pedas.

Rendang berasal dari Sumatera Barat.

[3] Title: Halaman tanpa URL
[3] Description: entri ini harus dilewati karena tidak punya URL Source.
`;

const BALASAN_BACA = `Title: Contoh Halaman

URL Source: https://contoh.com/artikel

Published Time: Mon, 01 Dec 2026 10:00:00 GMT

Markdown Content:
# Judul Artikel

Isi artikel dalam **Markdown**.

- poin satu
- poin dua
`;

let balasanSekarang = { status: 200, tipe: 'text/plain; charset=utf-8', teks: '' };
const dipanggil = [];

globalThis.fetch = async (alamat, opsi) => {
	dipanggil.push({ alamat: String(alamat), headers: opsi?.headers ?? {} });
	return {
		status: balasanSekarang.status,
		url: String(alamat),
		headers: { get: (nama) => (nama.toLowerCase() === 'content-type' ? balasanSekarang.tipe : null) },
		text: async () => balasanSekarang.teks,
	};
};

function cek(nama, syarat, tambahan) {
	if (syarat) {
		console.log(`  OK   ${nama}`);
	} else {
		console.log(`  GAGAL ${nama}`, tambahan ?? '');
		process.exitCode = 1;
	}
}

// 1. web_search: hasil Markdown
balasanSekarang = { status: 200, tipe: 'text/plain; charset=utf-8', teks: BALASAN_CARI };
let jawaban = await cariWeb('resep rendang padang', 5, undefined, log);
console.log('\nweb_search (Markdown)');
console.log('  sumber:', jawaban.sumber, '| jumlah:', jawaban.hasil.length);
console.log('  hasil[0]:', JSON.stringify(jawaban.hasil[0]));
console.log('  hasil[1]:', JSON.stringify(jawaban.hasil[1]));
cek('dua hasil terbaca (entri tanpa URL dilewati)', jawaban.hasil.length === 2);
cek('judul benar', jawaban.hasil[0].judul === 'Resep Rendang Padang Asli Minang');
cek('url benar', jawaban.hasil[0].url === 'https://contoh-resep.com/rendang-padang');
cek('cuplikan terisi', jawaban.hasil[0].cuplikan.includes('santan kental'));
cek('tanpa catatan', jawaban.catatan === undefined);

const panggilanPertama = dipanggil[0];
cek(
	'URL memakai s.jina.ai + kueri ter-encode',
	panggilanPertama.alamat === 'https://s.jina.ai/resep%20rendang%20padang',
	panggilanPertama.alamat,
);
cek('header Authorization terkirim', panggilanPertama.headers.authorization === 'Bearer kunci-uji');
cek('header X-Retain-Images: none', panggilanPertama.headers['x-retain-images'] === 'none');
cek('Accept text/plain', panggilanPertama.headers.accept === 'text/plain');

// 2. web_search: batas jumlah dihormati
jawaban = await cariWeb('resep rendang padang', 1, undefined, log);
cek('jumlah=1 dipatuhi', jawaban.hasil.length === 1);

// 3. web_search: JSON cadangan
balasanSekarang = {
	status: 200,
	tipe: 'application/json; charset=utf-8',
	teks: JSON.stringify([
		{ title: 'Hasil JSON', url: 'https://contoh.com/json', description: 'deskripsi json', content: 'isi panjang' },
	]),
};
jawaban = await cariWeb('apa saja', 5, undefined, log);
console.log('\nweb_search (JSON cadangan)');
console.log('  hasil:', JSON.stringify(jawaban.hasil));
cek('JSON terbaca', jawaban.hasil.length === 1 && jawaban.hasil[0].url === 'https://contoh.com/json');
cek('isi halaman tidak ikut', !JSON.stringify(jawaban).includes('isi panjang'));

// 4. web_search: 401 tanpa key
balasanSekarang = {
	status: 401,
	tipe: 'text/plain',
	teks: 'AuthenticationRequiredError: Authentication is required to use this endpoint.',
};
jawaban = await cariWeb('apa saja', 5, undefined, log);
console.log('\nweb_search (401)');
console.log('  catatan:', jawaban.catatan);
cek('hasil kosong', jawaban.hasil.length === 0);
cek('catatan menyebut status', (jawaban.catatan ?? '').includes('401'));
cek('keadaan kunci_tidak_valid', jawaban.keadaan === 'kunci_tidak_valid', jawaban.keadaan);

// 4b. Klasifikasi keadaan: kuota habis vs rate limit vs gangguan
const kasusKeadaan = [
	{ status: 402, teks: '{"code":402,"name":"InsufficientBalanceError","message":"Insufficient balance"}', harap: 'kuota_habis', nama: '402 saldo habis' },
	{ status: 401, teks: '{"code":401,"name":"InsufficientCreditsError","message":"no credits"}', harap: 'kuota_habis', nama: '401 kredit habis' },
	{ status: 429, teks: '{"code":429,"name":"RateLimitTriggeredError","message":"rate limit"}', harap: 'dibatasi', nama: '429 rate limit' },
	{ status: 429, teks: '{"message":"quota exceeded"}', harap: 'kuota_habis', nama: '429 kuota' },
	{ status: 403, teks: '{"code":403,"name":"AbuseAlleviationError","message":"blocked"}', harap: 'situs_menolak', nama: '403 blokir domain' },
	{ status: 404, teks: '{"message":"not found"}', harap: 'halaman_tidak_ada', nama: '404 tidak ada' },
	{ status: 500, teks: '{"message":"crash"}', harap: 'gangguan', nama: '500 gangguan' },
];
for (const k of kasusKeadaan) {
	balasanSekarang = { status: k.status, tipe: 'application/json', teks: k.teks };
	jawaban = await cariWeb('apa saja', 5, undefined, log);
	cek(`keadaan ${k.nama} -> ${k.harap}`, jawaban.keadaan === k.harap, jawaban.keadaan);
}

// 5. web_search tanpa JINA_API_KEY: ditolak sebelum memanggil jaringan (s.jina.ai
//    memang menolak akses anonim), dengan catatan jelas.
const kunci = process.env.JINA_API_KEY;
delete process.env.JINA_API_KEY;
dipanggil.length = 0;
jawaban = await cariWeb('apa saja', 5, undefined, log);
cek('tanpa key: catatan menyebut JINA_API_KEY', (jawaban.catatan ?? '').includes('JINA_API_KEY'));
cek('tanpa key: tidak memanggil jaringan', dipanggil.length === 0);

// 5b. web_fetch tanpa JINA_API_KEY: tetap jalan lewat akses anonim
balasanSekarang = { status: 200, tipe: 'text/plain; charset=utf-8', teks: BALASAN_BACA };
const halamanAnonim = await ambilUrl('https://contoh.com/artikel', 12_000, undefined, log);
cek('tanpa key: web_fetch tetap membaca', halamanAnonim.status === 200 && halamanAnonim.teks.startsWith('#'));
cek(
	'tanpa key: web_fetch tanpa header Authorization',
	dipanggil[dipanggil.length - 1].headers.authorization === undefined,
);
process.env.JINA_API_KEY = kunci;

// 6. web_fetch: Markdown bersih
balasanSekarang = { status: 200, tipe: 'text/plain; charset=utf-8', teks: BALASAN_BACA };
dipanggil.length = 0;
let halaman = await ambilUrl('https://contoh.com/artikel', 12_000, undefined, log);
console.log('\nweb_fetch (Markdown)');
console.log('  judul:', halaman.judul, '| status:', halaman.status, '| tipe:', halaman.tipe);
console.log('  teks:', JSON.stringify(halaman.teks));
cek('judul diambil dari header Jina', halaman.judul === 'Contoh Halaman');
cek('isi mulai dari Markdown Content', halaman.teks.startsWith('# Judul Artikel'));
cek('header "URL Source" tidak ikut jadi isi', !halaman.teks.includes('URL Source'));
cek('tidak dipotong', halaman.dipotong === false);
cek(
	'URL memakai r.jina.ai',
	dipanggil[0].alamat === 'https://r.jina.ai/https://contoh.com/artikel',
	dipanggil[0].alamat,
);
cek('X-Retain-Images none', dipanggil[0].headers['x-retain-images'] === 'none');

// 7. web_fetch: pemotongan (isi uji dibuat lebih panjang dari batas minimum 500)
balasanSekarang = {
	status: 200,
	tipe: 'text/plain; charset=utf-8',
	teks: `Title: Panjang\n\nURL Source: https://contoh.com/panjang\n\nMarkdown Content:\n${'baris isi. '.repeat(200)}`,
};
halaman = await ambilUrl('https://contoh.com/panjang', 500, undefined, log);
cek('dipotong saat melebihi batas', halaman.dipotong === true && halaman.teks.length === 500);

// 8. web_fetch: 422 domain tidak ada
balasanSekarang = {
	status: 422,
	tipe: 'application/json; charset=utf-8',
	teks: JSON.stringify({
		data: null,
		code: 422,
		name: 'SubmittedDataMalformedError',
		message: "Domain 'tidak-ada.invalid' could not be resolved",
	}),
};
halaman = await ambilUrl('https://tidak-ada.invalid', 12_000, undefined, log);
console.log('\nweb_fetch (422)');
console.log('  catatan:', halaman.catatan);
cek('teks kosong', halaman.teks === '');
cek('catatan memuat pesan Jina', (halaman.catatan ?? '').includes('could not be resolved'));

// 9. web_fetch: URL tidak valid & skema salah (tanpa memanggil jaringan)
dipanggil.length = 0;
halaman = await ambilUrl('bukan url', 12_000, undefined, log);
cek('URL tidak valid ditolak', halaman.status === 0 && (halaman.catatan ?? '').includes('tidak valid'));
halaman = await ambilUrl('ftp://contoh.com/file', 12_000, undefined, log);
cek('ftp ditolak', halaman.status === 0 && (halaman.catatan ?? '').includes('http/https'));
cek('tidak ada panggilan jaringan untuk URL invalid', dipanggil.length === 0);

// 10. web_fetch: balasan Markdown polos tanpa header Jina
balasanSekarang = { status: 200, tipe: 'text/plain; charset=utf-8', teks: '# Cuma Markdown\n\nisi.' };
halaman = await ambilUrl('https://contoh.com/polos', 12_000, undefined, log);
cek('Markdown polos dipakai apa adanya', halaman.teks === '# Cuma Markdown\n\nisi.');

console.log(process.exitCode ? '\nADA YANG GAGAL' : '\nSEMUA UJI LOLOS');

// Uji transkripsi pesan suara (Tahap 3). Jalankan dari sandbox/:
//   node test/uji-suara.mjs
//
// Tidak memanggil jaringan sungguhan: global fetch diganti tiruan. Yang
// dibuktikan hanya perilaku modul — bentuk body ke model, penolakan ukuran,
// dan bahwa kegagalan apa pun menghasilkan kalimat sopan, bukan crash.

process.env.STT_ENABLED = 'true';
process.env.GROQ_API_KEY = 'kunci-uji';
process.env.STT_MODEL = 'whisper-uji';
process.env.STT_MAKS_MB = '1';

const { transkripSuara, pesanSuaraKeBody, suaraAktif } = await import(
	'../src/channels/suara.ts'
);

let lulus = 0;
let gagal = 0;
function cek(nama, syarat, rincian) {
	if (syarat) lulus += 1;
	else gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
}

const fetchAsli = globalThis.fetch;
const audioKecil = Buffer.alloc(2048, 1);

// ---------------------------------------------------------------------------
// 1. STT dimatikan -> kalimat sopan, bukan body kosong.
process.env.STT_ENABLED = 'false';
cek('suaraAktif false saat STT_ENABLED=false', suaraAktif() === false);
const mati = await transkripSuara(audioKecil, 'audio/ogg');
cek('STT mati -> ok false', mati.ok === false && mati.alasan === 'stt_mati', mati.alasan);
cek(
	'STT mati -> kalimat sopan',
	/tidak|belum bisa saya dengar/i.test(pesanSuaraKeBody(mati)),
	pesanSuaraKeBody(mati),
);
process.env.STT_ENABLED = 'true';

// ---------------------------------------------------------------------------
// 2. Env kosong -> tidak melempar, hanya alasan.
delete process.env.GROQ_API_KEY;
const tanpaKunci = await transkripSuara(audioKecil, 'audio/ogg');
cek(
	'kunci kosong -> ok false env_kosong',
	tanpaKunci.ok === false && tanpaKunci.alasan === 'env_kosong',
	tanpaKunci.alasan,
);
cek(
	'kunci kosong -> kalimat sopan',
	/belum bisa saya dengar/i.test(pesanSuaraKeBody(tanpaKunci)),
	pesanSuaraKeBody(tanpaKunci),
);
process.env.GROQ_API_KEY = 'kunci-uji';

// ---------------------------------------------------------------------------
// 3. Berkas melebihi STT_MAKS_MB -> ditolak dengan pesan, bukan crash.
const besar = Buffer.alloc(2 * 1024 * 1024, 1);
const kebesaran = await transkripSuara(besar, 'audio/ogg');
cek(
	'berkas kebesaran ditolak',
	kebesaran.ok === false && kebesaran.alasan.startsWith('terlalu_besar'),
	kebesaran.alasan,
);
cek(
	'pesan kebesaran menyebut lebih pendek',
	/terlalu panjang|lebih pendek/i.test(pesanSuaraKeBody(kebesaran)),
	pesanSuaraKeBody(kebesaran),
);

// ---------------------------------------------------------------------------
// 4. API menolak (500) -> ok false, kalimat sopan.
globalThis.fetch = async () =>
	new Response('gagal server', { status: 500, headers: { 'content-type': 'text/plain' } });
const ditolak = await transkripSuara(audioKecil, 'audio/ogg');
cek(
	'API 500 -> ok false api_500',
	ditolak.ok === false && ditolak.alasan.startsWith('api_500'),
	ditolak.alasan,
);
cek(
	'API 500 -> kalimat sopan',
	/belum bisa saya dengar/i.test(pesanSuaraKeBody(ditolak)),
	pesanSuaraKeBody(ditolak),
);

// ---------------------------------------------------------------------------
// 5. Jaringan mati (fetch melempar) -> ok false, tidak crash.
globalThis.fetch = async () => {
	throw new Error('jaringan putus');
};
const putus = await transkripSuara(audioKecil, 'audio/ogg');
cek(
	'jaringan putus -> ok false galat',
	putus.ok === false && putus.alasan.startsWith('galat:'),
	putus.alasan,
);

// ---------------------------------------------------------------------------
// 6. Berhasil -> body memuat (pesan suara: "...") dan field multipart benar.
let terlihat = null;
globalThis.fetch = async (url, init) => {
	terlihat = { url: String(url), init };
	return new Response(JSON.stringify({ text: '  catat beli gula lima puluh ribu  ' }), {
		status: 200,
		headers: { 'content-type': 'application/json' },
	});
};
const sukses = await transkripSuara(audioKecil, 'audio/ogg');
cek('transkripsi berhasil', sukses.ok === true, sukses.alasan);
cek('teks dirapikan (trim)', sukses.ok && sukses.teks === 'catat beli gula lima puluh ribu', sukses.teks);
const bodySuara = pesanSuaraKeBody(sukses);
cek('body memuat (pesan suara: "...")', /^\(pesan suara: ".+"\)$/.test(bodySuara), bodySuara);

cek('endpoint Groq benar', /api\.groq\.com\/openai\/v1\/audio\/transcriptions$/.test(terlihat?.url ?? ''), terlihat?.url);
cek('memakai metode POST', terlihat?.init?.method === 'POST');
cek(
	'header otorisasi memakai kunci',
	String(terlihat?.init?.headers?.authorization ?? '') === 'Bearer kunci-uji',
	terlihat?.init?.headers?.authorization,
);
const form = terlihat?.init?.body;
cek('body berupa FormData', form instanceof FormData);
cek('model dikirim dari STT_MODEL', form?.get('model') === 'whisper-uji', form?.get('model'));
cek('bahasa Indonesia diminta', form?.get('language') === 'id', form?.get('language'));
const berkas = form?.get('file');
cek('berkas audio ikut terkirim', Boolean(berkas) && typeof berkas !== 'string');
cek('nama berkas berekstensi ogg', String(berkas?.name ?? '').endsWith('.ogg'), berkas?.name);

// ---------------------------------------------------------------------------
// 7. Teks kosong dari API -> dianggap gagal, bukan body kosong.
globalThis.fetch = async () =>
	new Response(JSON.stringify({ text: '   ' }), {
		status: 200,
		headers: { 'content-type': 'application/json' },
	});
const kosong = await transkripSuara(audioKecil, 'audio/ogg');
cek('teks kosong -> ok false teks_kosong', kosong.ok === false && kosong.alasan === 'teks_kosong', kosong.alasan);

globalThis.fetch = fetchAsli;

// ---------------------------------------------------------------------------
console.log(`\n${lulus} cek lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);

// Uji penyaring log Baileys (src/channels/log-wa.ts).
// Jalankan dari sandbox/: node test/uji-log-wa.mjs
//
// Yang dibuktikan:
//   - kebisingan yang dikenal (failed to decrypt, no matching sessions,
//     messages into the future, retry receipt) TIDAK dicetak satu per satu;
//   - ringkasan menyebut jumlah dan menyatakan itu bukan kegagalan bot;
//   - galat yang belum dikenal tetap muncul, SATU baris, tanpa JSON mentah;
//   - WA_LOG_LEVEL=silent membungkam semuanya;
//   - WA_LOG_LEVEL=debug menampilkan info/debug;
//   - child() tetap memakai kebijakan yang sama.

import { kosongkanHitungan, ringkas, ringkasGalatBaru, buatLoggerWa } from '../src/channels/log-wa.ts';

let lulus = 0;
let gagal = 0;
function cek(nama, syarat, rincian) {
	if (syarat) lulus += 1;
	else gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
}

// Tangkap console selama satu blok, kembalikan baris yang tercetak.
function tangkap(fn) {
	const asliLog = console.log;
	const asliWarn = console.warn;
	const baris = [];
	console.log = (...a) => baris.push(a.join(' '));
	console.warn = (...a) => baris.push(a.join(' '));
	try {
		fn();
	} finally {
		console.log = asliLog;
		console.warn = asliWarn;
	}
	return baris;
}

const logger = buatLoggerWa();

// ---------------------------------------------------------------------------
// 1. Kebisingan dekripsi: 200 pesan, tidak boleh ada 200 baris cetak.
kosongkanHitungan();
delete process.env.WA_LOG_LEVEL;
const banjir = tangkap(() => {
	for (let i = 0; i < 200; i += 1) {
		logger.error({ level: 50, time: 1796985726345038, msg: 'failed to decrypt message' }, 'Error: failed to decrypt message');
	}
});
cek('200 galat dekripsi tidak dicetak satu per satu', banjir.length === 0, banjir.length);

const ringkasan = tangkap(() => ringkas());
cek('ringkasan dicetak sekali', ringkasan.length === 1, ringkasan);
cek('ringkasan menyebut jumlah 200', /200x/.test(String(ringkasan[0])), ringkasan[0]);
cek(
	'ringkasan menjelaskan itu wajar, bukan kegagalan bot',
	/bukan kegagalan bot/i.test(String(ringkasan[0])) && /wajar/.test(String(ringkasan[0])),
	ringkasan[0],
);

// ---------------------------------------------------------------------------
// 2. Semua pola kebisingan yang dikenal masuk hitungan yang sama-sama diringkas.
// Dipakai WA_LOG_LEVEL=debug supaya info/debug ikut melewati saringan level dan
// benar-benar diuji pola kategorinya (pada level warn, info/debug dibuang lebih
// dulu oleh saringan level, bukan oleh pola).
kosongkanHitungan();
process.env.WA_LOG_LEVEL = 'debug';
const campur = tangkap(() => {
	logger.warn({ msg: 'No matching sessions found for message' });
	logger.error({ msg: 'SessionError: Over 2000 messages into the future!' });
	logger.debug({ msg: 'sent retry receipt' });
	logger.info({ msg: 'Closing open session in favor of incoming prekey bundle' });
});
cek('empat jenis kebisingan tidak dicetak', campur.length === 0, campur);

const ringkasCampur = tangkap(() => ringkas());
cek('ringkasan menggabung beberapa kategori', ringkasCampur.length === 1, ringkasCampur);
cek(
	'ringkasan memakai kalimat manusia, bukan istilah teknis',
	/dekripsi|stempel waktu|sesi|kirim ulang/.test(String(ringkasCampur[0])) &&
		!/SessionError|No matching sessions/.test(String(ringkasCampur[0])),
	ringkasCampur[0],
);
cek('ringkasan menyebut lebih dari satu kategori', (String(ringkasCampur[0]).match(/x /g) ?? []).length >= 2, ringkasCampur[0]);
delete process.env.WA_LOG_LEVEL;

// ---------------------------------------------------------------------------
// 3. Galat yang belum dikenal tetap muncul, satu baris, tanpa JSON.
kosongkanHitungan();
const asli = tangkap(() => {
	logger.error({
		level: 50,
		time: 1796985726345038,
		pid: 39,
		hostname: 'cfbc731a-2f1f-4328-9f6e-ce7e25374865',
		msg: 'stream errored with ECONNRESET',
	});
});
cek('galat baru tetap dicetak', asli.length === 1, asli);
cek('galat baru satu baris tanpa JSON', !/"pid"|"hostname"|"level"/.test(String(asli[0])), asli[0]);
cek('galat baru menyebut sebabnya', /ECONNRESET/.test(String(asli[0])), asli[0]);

// Galat yang sama berulang: tidak dicetak lagi, tapi dihitung.
// Hitungan dikosongkan dulu supaya angka di bawah bersih (tidak mencampur
// kemunculan pertama dari kasus sebelumnya).
ringkasGalatBaru();
const ulang = tangkap(() => {
	for (let i = 0; i < 5; i += 1) logger.error({ msg: 'stream errored with ECONNRESET' });
});
cek('galat sama 5x tidak dicetak berulang', ulang.length === 1, ulang);
const ringkasGa = ringkasGalatBaru();
// Hitungan menyebut TOTAL kemunculan (termasuk yang pertama dicetak), supaya
// saat membaca ringkasan tidak perlu menambahkan sendiri.
cek('galat sama tercatat total 5x', /\(5x\)/.test(String(ringkasGa)), ringkasGa);
cek('ringkasan galat menyebut pesannya', /ECONNRESET/.test(String(ringkasGa)), ringkasGa);

// ---------------------------------------------------------------------------
// 4. WA_LOG_LEVEL=silent membungkam semuanya.
kosongkanHitungan();
process.env.WA_LOG_LEVEL = 'silent';
const senyap = tangkap(() => {
	logger.error({ msg: 'galat yang biasanya tampil' });
	for (let i = 0; i < 10; i += 1) logger.error({ msg: 'failed to decrypt message' });
	ringkas();
	ringkas();
});
cek('silent: tidak ada yang dicetak', senyap.length === 0, senyap);

// ---------------------------------------------------------------------------
// 5. WA_LOG_LEVEL=debug menampilkan info dan debug.
kosongkanHitungan();
process.env.WA_LOG_LEVEL = 'debug';
const verbose = tangkap(() => {
	logger.info({ msg: 'membuka koneksi' });
	logger.debug({ msg: 'detail kecil' });
	logger.error({ msg: 'failed to decrypt message' });
});
cek('debug: info tercetak', verbose.some((b) => /membuka koneksi/.test(b)), verbose);
cek('debug: detail tercetak', verbose.some((b) => /detail kecil/.test(b)), verbose);
cek('debug: kebisingan tetap disaring', verbose.length === 2, verbose);

// ---------------------------------------------------------------------------
// 6. child() mewarisi perilaku yang sama.
kosongkanHitungan();
delete process.env.WA_LOG_LEVEL;
const anak = logger.child({ class: 'baileys' });
const anakBaris = tangkap(() => {
	anak.error({ msg: 'failed to decrypt message' });
});
cek('child() ikut menyaring kebisingan', anakBaris.length === 0, anakBaris);

// ---------------------------------------------------------------------------
// 7. Pesan kosong tidak menghasilkan baris kosong.
kosongkanHitungan();
const kosong = tangkap(() => {
	logger.error({});
	logger.info({});
});
cek('konteks tanpa pesan tidak mencetak apa pun', kosong.length === 0, kosong);

console.log(`\n${lulus} cek lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
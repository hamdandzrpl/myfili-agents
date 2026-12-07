// Uji pemilihan versi klien WhatsApp (src/channels/versi-wa.ts).
// Jalankan dari sandbox/: node test/uji-versi-wa.mjs
//
// Yang dibuktikan:
//   1. waweb dipakai lebih dulu saat isLatest true.
//   2. waweb gagal -> jatuh ke baileys.
//   3. waweb dan baileys gagal -> versi bawaan, dengan catatan.
//   4. isLatest false TIDAK dipakai (nilai basi yang menyebabkan 405).
//   5. WA_WEB_VERSION dipakai apa adanya, tanpa jaringan.

import { lupakanCacheVersi, pilihVersi, versiWhatsApp } from '../src/channels/versi-wa.ts';

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

const BAWAAN = [2, 3000, 1000000000];
const baru = [2, 3000, 1057578925];
const repo = [2, 3000, 1043857760];

// ---------------------------------------------------------------------------
bagian('waweb dipakai lebih dulu');
{
	const hasil = await pilihVersi(
		async () => ({ version: baru, isLatest: true }),
		async () => ({ version: repo, isLatest: true }),
		BAWAAN,
	);
	cek('sumber waweb', hasil.sumber === 'waweb', hasil.sumber);
	cek('versi dari waweb', hasil.version.join('.') === baru.join('.'), hasil.version);
	cek('tanpa catatan', hasil.catatan === undefined, hasil.catatan);
}

// ---------------------------------------------------------------------------
bagian('waweb gagal -> baileys');
{
	const hasil = await pilihVersi(
		async () => {
			throw new Error('jaringan mati');
		},
		async () => ({ version: repo, isLatest: true }),
		BAWAAN,
	);
	cek('sumber baileys', hasil.sumber === 'baileys', hasil.sumber);
	cek('versi dari baileys', hasil.version.join('.') === repo.join('.'), hasil.version);
	cek('catatan menyebut waweb gagal', String(hasil.catatan).includes('jaringan mati'), hasil.catatan);
}

// ---------------------------------------------------------------------------
bagian('keduanya gagal -> bawaan');
{
	const hasil = await pilihVersi(
		async () => ({ version: repo, isLatest: false, error: { message: '404' } }),
		async () => ({ version: repo, isLatest: false, error: { message: '404' } }),
		BAWAAN,
	);
	cek('sumber bawaan', hasil.sumber === 'bawaan', hasil.sumber);
	cek('versi bawaan', hasil.version.join('.') === BAWAAN.join('.'), hasil.version);
	cek('catatan menyebut kedua sumber', /waweb.*baileys/.test(String(hasil.catatan)), hasil.catatan);
}

// ---------------------------------------------------------------------------
bagian('isLatest false tidak dipakai');
{
	// Ini kasus nyata: fetch gagal mengembalikan konstanta repo dengan
	// isLatest false. Memakainya = kembali ke 405.
	const hasil = await pilihVersi(
		async () => ({ version: repo, isLatest: false }),
		async () => ({ version: repo, isLatest: false }),
		BAWAAN,
	);
	cek('tidak memakai versi isLatest false', hasil.version.join('.') === BAWAAN.join('.'), hasil.version);
}

// ---------------------------------------------------------------------------
bagian('versi tidak sah ditolak');
{
	const hasil = await pilihVersi(
		async () => ({ version: [2, 3000], isLatest: true }),
		async () => ({ version: 'bukan-array', isLatest: true }),
		BAWAAN,
	);
	cek('array kurang dari 3 ditolak', hasil.sumber === 'bawaan', hasil.sumber);
}

// ---------------------------------------------------------------------------
bagian('WA_WEB_VERSION dipakai apa adanya');
{
	const asal = process.env.WA_WEB_VERSION;
	process.env.WA_WEB_VERSION = '2.3000.1057578925';
	lupakanCacheVersi();
	const hasil = await versiWhatsApp({ paksa: true });
	cek('sumber waweb', hasil.sumber === 'waweb', hasil.sumber);
	cek('angka sesuai env', hasil.version.join('.') === '2.3000.1057578925', hasil.version);
	cek('catatan menyebut env', String(hasil.catatan).includes('WA_WEB_VERSION'), hasil.catatan);

	process.env.WA_WEB_VERSION = 'ngawur';
	lupakanCacheVersi();
	const buruk = await versiWhatsApp({ paksa: true });
	cek('nilai ngawur tidak dipakai', buruk.version.join('.') !== 'ngawur', buruk.version);

	if (asal === undefined) delete process.env.WA_WEB_VERSION;
	else process.env.WA_WEB_VERSION = asal;
	lupakanCacheVersi();
}

console.log(`\n${gagal === 0 ? 'SEMUA LULUS' : `${gagal} GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);

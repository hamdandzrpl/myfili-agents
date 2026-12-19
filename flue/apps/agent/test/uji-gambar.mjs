// Uji pengecilan gambar masuk (Flue 3 batas 4.718.592 karakter base64).
// Jalankan dari sandbox/:
//   node test/uji-gambar.mjs
//
// Yang dibuktikan: gambar kecil TIDAK diubah, gambar besar benar-benar
// dikecilkan sampai muat, hasilnya selalu format yang diterima runtime Flue 3
// (jpeg/png/gif/webp dengan tanda tangan yang cocok), dan berkas rusak tidak
// melempar — hanya menghasilkan undefined supaya pemanggil bisa memberi tahu.

import sharp from 'sharp';
import { siapkanGambar, BATAS_GAMBAR_BASE64 } from '../src/channels/gambar.ts';

let lulus = 0;
let gagal = 0;
function cek(nama, syarat, rincian) {
	if (syarat) lulus += 1;
	else gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
}

// ---------------------------------------------------------------------------
// Alat bantu: meniru pemeriksaan runtime Flue 3 (`hasImageSignature`).
// Tanpa ini, gambar yang "muat" tetapi tanda tangannya salah akan ditolak
// runtime dan baru ketahuan di server.
const MIME_DITERIMA = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

function tandaTanganCocok(data, mimeType) {
	const b = Buffer.from(data, 'base64');
	if (mimeType === 'image/jpeg') return b[0] === 255 && b[1] === 216 && b[2] === 255;
	if (mimeType === 'image/png')
		return (
			b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a
		);
	if (mimeType === 'image/gif') {
		const kepala = b.toString('latin1', 0, 6);
		return kepala === 'GIF87a' || kepala === 'GIF89a';
	}
	if (mimeType === 'image/webp') {
		return b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';
	}
	return false;
}

// Ukuran gambar sungguhan (bukan tebakan) supaya bisa dicek apakah benar dikecilkan.
async function dimensi(buffer) {
	const m = await sharp(buffer).metadata();
	return { lebar: m.width ?? 0, tinggi: m.height ?? 0 };
}

const panjangBase64 = (byte) => Math.ceil(byte / 3) * 4;

// ---------------------------------------------------------------------------
// 1. Gambar kecil lolos apa adanya (tidak dikonversi, tidak kehilangan kualitas)

const kecilPng = await sharp({
	create: { width: 120, height: 80, channels: 3, background: '#3366cc' },
})
	.png()
	.toBuffer();

const hasilKecil = await siapkanGambar(kecilPng, 'image/png');
cek('gambar kecil: ada hasil', hasilKecil !== undefined);
cek('gambar kecil: tidak dikecilkan', hasilKecil?.dikecilkan === false, hasilKecil?.dikecilkan);
cek('gambar kecil: mimeType tetap png', hasilKecil?.mimeType === 'image/png', hasilKecil?.mimeType);
cek(
	'gambar kecil: byte sama persis dengan asli',
	hasilKecil?.data === kecilPng.toString('base64'),
);
cek('gambar kecil: ukuranAsli tercatat', hasilKecil?.ukuranAsli === kecilPng.length);

// ---------------------------------------------------------------------------
// 2. Foto besar (meniru foto kamera HP) -> harus dikecilkan sampai muat

// Noise acak: JPEG tidak bisa mengompresinya, jadi ukurannya besar seperti foto
// resolusi penuh. Dibuat raw lalu di-JPEG-kan.
const lebar = 3000;
const tinggi = 2400;
const raw = Buffer.alloc(lebar * tinggi * 3);
for (let i = 0; i < raw.length; i += 1) raw[i] = (i * 37 + ((i * 91) % 251)) % 256;
const fotoBesar = await sharp(raw, { raw: { width: lebar, height: tinggi, channels: 3 } })
	.jpeg({ quality: 100 })
	.toBuffer();

cek(
	'foto besar: memang melebihi batas (prasyarat uji)',
	panjangBase64(fotoBesar.length) > BATAS_GAMBAR_BASE64,
	`${fotoBesar.length} byte, base64 ${panjangBase64(fotoBesar.length)}`,
);

const dimensiAsli = await dimensi(fotoBesar);
const hasilBesar = await siapkanGambar(fotoBesar, 'image/jpeg');

cek('foto besar: ada hasil', hasilBesar !== undefined);
cek('foto besar: ditandai dikecilkan', hasilBesar?.dikecilkan === true, hasilBesar?.dikecilkan);
cek(
	'foto besar: base64 muat di batas runtime',
	(hasilBesar?.data.length ?? Infinity) <= BATAS_GAMBAR_BASE64,
	hasilBesar?.data.length,
);
cek('foto besar: mimeType jpeg', hasilBesar?.mimeType === 'image/jpeg', hasilBesar?.mimeType);
cek(
	'foto besar: tanda tangan cocok dengan mimeType',
	hasilBesar !== undefined && tandaTanganCocok(hasilBesar.data, hasilBesar.mimeType),
);

const hasilBufBesar = Buffer.from(hasilBesar?.data ?? '', 'base64');
const dimensiHasil = await dimensi(hasilBufBesar);
cek(
	'foto besar: sisi tidak melebihi 2000 px',
	dimensiHasil.lebar <= 2000 && dimensiHasil.tinggi <= 2000,
	`${dimensiAsli.lebar}x${dimensiAsli.tinggi} -> ${dimensiHasil.lebar}x${dimensiHasil.tinggi}`,
);
cek(
	'foto besar: rasio aspek dipertahankan',
	Math.abs(dimensiHasil.lebar / dimensiHasil.tinggi - dimensiAsli.lebar / dimensiAsli.tinggi) < 0.02,
	`${(dimensiHasil.lebar / dimensiHasil.tinggi).toFixed(3)} vs ${(dimensiAsli.lebar / dimensiAsli.tinggi).toFixed(3)}`,
);

// ---------------------------------------------------------------------------
// 3. Format di luar daftar runtime (HEIC dari iPhone, BMP, TIFF) -> dikonversi

const tiffBesar = await sharp(raw.slice(0, 400 * 300 * 3), {
	raw: { width: 400, height: 300, channels: 3 },
})
	.tiff()
	.toBuffer();
const hasilTiff = await siapkanGambar(tiffBesar, 'image/tiff');
cek('format asing (tiff): ada hasil', hasilTiff !== undefined);
cek('format asing (tiff): jadi jpeg', hasilTiff?.mimeType === 'image/jpeg', hasilTiff?.mimeType);
cek(
	'format asing (tiff): tanda tangan cocok',
	hasilTiff !== undefined && tandaTanganCocok(hasilTiff.data, hasilTiff.mimeType),
);

// ---------------------------------------------------------------------------
// 4. PNG transparan -> latar PUTIH, bukan hitam (penting untuk screenshot/dokumen)

const transparan = await sharp({
	create: { width: 300, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
})
	.png()
	.toBuffer();
const hasilTransparan = await siapkanGambar(transparan, 'image/png');
cek('png transparan kecil: tidak dikonversi', hasilTransparan?.mimeType === 'image/png', hasilTransparan?.mimeType);

// Dipaksa besar supaya benar-benar masuk jalur JPEG. Warna solid akan
// terkompresi jadi beberapa KB saja, jadi isinya diberi derau. Sisi kiri
// (200 px) dibuat BENAR-BENAR transparan supaya bisa dibuktikan bahwa
// transparansi menjadi putih, bukan hitam.
const sisiTransparan = 2400;
const lebarTransparan = 200;
const rawTransparan = Buffer.alloc(sisiTransparan * sisiTransparan * 4);
for (let y = 0; y < sisiTransparan; y += 1) {
	for (let x = 0; x < sisiTransparan; x += 1) {
		const i = (y * sisiTransparan + x) * 4;
		const transparan = x < lebarTransparan;
		rawTransparan[i] = (i * 37) % 256;
		rawTransparan[i + 1] = (i * 91) % 256;
		rawTransparan[i + 2] = (i * 53) % 256;
		rawTransparan[i + 3] = transparan ? 0 : 255;
	}
}
const transparanBesar = await sharp(rawTransparan, {
	raw: { width: sisiTransparan, height: sisiTransparan, channels: 4 },
})
	.png({ compressionLevel: 0 })
	.toBuffer();
cek(
	'png transparan besar: memang melebihi batas (prasyarat uji)',
	panjangBase64(transparanBesar.length) > BATAS_GAMBAR_BASE64,
	panjangBase64(transparanBesar.length),
);
const hasilTransparanBesar = await siapkanGambar(transparanBesar, 'image/png');
cek(
	'png transparan besar: dikecilkan',
	hasilTransparanBesar?.dikecilkan === true,
	hasilTransparanBesar?.dikecilkan,
);

// Piksel di dalam area transparan (kiri atas) harus putih setelah flatten.
const gambarHasil = sharp(Buffer.from(hasilTransparanBesar?.data ?? '', 'base64'));
const { width: lebarHasil } = await gambarHasil.metadata();
const titikUji = Math.floor(lebarHasil * 0.02); // ~2% dari kiri, masih area transparan
const { data: baris, info } = await gambarHasil
	.extract({ left: 0, top: titikUji, width: titikUji + 1, height: 1 })
	.raw()
	.toBuffer({ resolveWithObject: true });
const awalPiksel = titikUji * info.channels;
const r = baris[awalPiksel];
const g = baris[awalPiksel + 1];
const b = baris[awalPiksel + 2];
cek(
	'png transparan besar: area transparan jadi putih (bukan hitam)',
	r > 200 && g > 200 && b > 200,
	`rgb ${r},${g},${b}`,
);

// ---------------------------------------------------------------------------
// 5. Berkas rusak: tidak melempar, hanya undefined

const rusak = Buffer.from('ini bukan gambar sama sekali');
const hasilRusak = await siapkanGambar(rusak, 'image/jpeg');
cek('berkas rusak: tidak melempar, hasil undefined', hasilRusak === undefined);

// Buffer kosong juga harus aman.
const hasilKosong = await siapkanGambar(Buffer.alloc(0), 'image/jpeg');
cek('buffer kosong: tidak melempar', hasilKosong === undefined);

// ---------------------------------------------------------------------------
// 6. Mime salah tetapi isinya gambar sah: harus tetap bisa dipakai
// (WhatsApp kadang melaporkan mime tidak tepat.)

const jpegKecil = await sharp(raw.slice(0, 100 * 100 * 3), {
	raw: { width: 100, height: 100, channels: 3 },
})
	.jpeg()
	.toBuffer();
const hasilMimeSalah = await siapkanGambar(jpegKecil, 'application/octet-stream');
cek('mime salah: tetap menghasilkan gambar', hasilMimeSalah !== undefined);
cek(
	'mime salah: jadi mime yang benar',
	hasilMimeSalah?.mimeType === 'image/jpeg',
	hasilMimeSalah?.mimeType,
);

// Kasus paling berbahaya: mime diklaim jpeg padahal isinya PNG. Runtime Flue 3
// menolak berkas yang tanda tangannya tidak cocok, jadi mime harus mengikuti
// isi berkas, bukan klaim pengirim.
const hasilKlaimPalsu = await siapkanGambar(kecilPng, 'image/jpeg');
cek(
	'klaim mime palsu: mime mengikuti isi berkas',
	hasilKlaimPalsu?.mimeType === 'image/png',
	hasilKlaimPalsu?.mimeType,
);
cek(
	'klaim mime palsu: tanda tangan cocok',
	hasilKlaimPalsu !== undefined && tandaTanganCocok(hasilKlaimPalsu.data, hasilKlaimPalsu.mimeType),
);

// ---------------------------------------------------------------------------
// 7. GIF animasi: tidak boleh pecah jadi berkas rusak
const gif = await sharp({
	create: { width: 64, height: 64, channels: 3, background: '#00ff00' },
})
	.gif()
	.toBuffer();
const hasilGif = await siapkanGambar(gif, 'image/gif');
cek('gif kecil: diterima apa adanya', hasilGif?.mimeType === 'image/gif', hasilGif?.mimeType);
cek(
	'gif kecil: tanda tangan cocok',
	hasilGif !== undefined && tandaTanganCocok(hasilGif.data, hasilGif.mimeType),
);

// ---------------------------------------------------------------------------
console.log(`\n${lulus} LULUS / ${gagal} GAGAL`);
if (gagal > 0) process.exit(1);

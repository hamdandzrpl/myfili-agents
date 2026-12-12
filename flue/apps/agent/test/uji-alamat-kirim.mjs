// Uji peta alamat kirim: identitas nomor vs alamat balas yang benar-benar bisa dipakai.
// Jalankan dari sandbox/: node test/uji-alamat-kirim.mjs
//
// Kenapa ada uji ini:
// Di panel, balasan teks sampai ke user tetapi berkas ekspor (XLSX/PDF/PNG)
// tidak pernah datang. Log panel hanya menampilkan
//   [kirim] gagal kirim teks, dicoba lagi nanti: bad-request data=400
// berulang dengan jeda 15s -> 30s -> 60s -> 120s.
//
// Sebabnya: WhatsApp multi-device mengirim remoteJid "<angka>@lid". Identitas
// kita memakai nomor telepon (supaya memori/izin/pembukuan tidak terpecah),
// dan dulu SEMUA kiriman memakai nomor itu. Nomor itu ditolak "bad-request"
// oleh server, sementara "@lid" diterima. Balasan teks kebetulan memakai
// alamat balas asli, jadi teks sampai; berkas tidak.
//
// Perbaikan: simpan pemetaan jid -> alamat balas setiap ada pesan masuk, lalu
// pakai alamat itu di SEMUA jalur keluar (teks dan berkas).
//
// Tanpa jaringan, tanpa model.

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-alamat-kirim');
process.env.MEMORI_DB = resolve(AKAR, 'agent.db');
process.env.WA_DEV_NUMBER = '628666000111';
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

const { simpanAlamatKirim, alamatKirim, closeMemori } = await import('../src/memori.ts');

const NOMOR = '628111222333@s.whatsapp.net';
const LID = '192837465019283@lid';

// ---------------------------------------------------------------------------
bagian('tanpa catatan: alamat = jid itu sendiri (perilaku lama)');
{
	cek('nomor tanpa catatan tetap nomor', alamatKirim(NOMOR) === NOMOR, alamatKirim(NOMOR));
	cek('lid tanpa catatan tetap lid', alamatKirim(LID) === LID, alamatKirim(LID));
}

// ---------------------------------------------------------------------------
bagian('setelah pesan masuk: nomor memakai alamat balas yang terbukti');
{
	simpanAlamatKirim(NOMOR, LID);
	cek('nomor dipetakan ke lid', alamatKirim(NOMOR) === LID, alamatKirim(NOMOR));
	cek('lid tidak ikut berubah', alamatKirim(LID) === LID, alamatKirim(LID));
}

// ---------------------------------------------------------------------------
bagian('jid yang sama dengan alamat balas tidak disimpan (hemat)');
{
	// Kalau balas === jid, tidak ada yang perlu dipetakan; hasilnya tetap benar.
	simpanAlamatKirim('628999888777@s.whatsapp.net', '628999888777@s.whatsapp.net');
	cek(
		'alias ke diri sendiri tetap diri sendiri',
		alamatKirim('628999888777@s.whatsapp.net') === '628999888777@s.whatsapp.net',
		alamatKirim('628999888777@s.whatsapp.net'),
	);
}

// ---------------------------------------------------------------------------
bagian('pemetaan bisa berubah (nomor pindah ke bentuk lain)');
{
	const baru = '111222333444555@lid';
	simpanAlamatKirim(NOMOR, baru);
	cek('pemetaan diperbarui, bukan menumpuk', alamatKirim(NOMOR) === baru, alamatKirim(NOMOR));
}

// ---------------------------------------------------------------------------
bagian('masukan kosong tidak melempar');
{
	let aman = true;
	try {
		simpanAlamatKirim('', LID);
		simpanAlamatKirim(NOMOR, '');
		alamatKirim('');
	} catch {
		aman = false;
	}
	cek('masukan kosong diabaikan tanpa galat', aman);
	cek('alamat kosong tetap kosong', alamatKirim('') === '', alamatKirim(''));
}

closeMemori();
console.log(gagal === 0 ? '\nSEMUA UJI ALAMAT KIRIM LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;

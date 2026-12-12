// Uji end-to-end: teks DAN berkas harus pergi ke alamat yang sama.
// Jalankan dari sandbox/: node test/uji-kirim-alamat-e2e.mjs
//
// Meniru kejadian panel 2026-12-12: user menulis dari akun yang remoteJid-nya
// "<angka>@lid". Balasan teks sampai, berkas ekspor (XLSX/PDF/PNG) tidak.
// Log panel hanya menunjukkan
//   [kirim] gagal kirim teks, dicoba lagi nanti: bad-request data=400
//
// Sebabnya: identitas kita nomor telepon, dan dulu berkas dikirim ke nomor itu
// sementara teks dikirim ke alamat balas "@lid". Server menerima "@lid" dan
// menolak nomor dengan "bad-request".
//
// Uji ini memakai socket tiruan yang MENOLAK semua alamat selain alamat balas,
// persis seperti server WhatsApp, lalu memanggil pengirim channel yang asli.
//
// Tanpa jaringan, tanpa model.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-kirim-alamat-e2e');
process.env.MEMORI_DB = resolve(AKAR, 'agent.db');
process.env.WA_DEV_NUMBER = '628666000111';
process.env.KIRIM_JEDA_MS = '0';
process.env.KIRIM_ULANG_JEDA_MS = '0';
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(resolve('data', 'uji-alamat'), { recursive: true });

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

const { simpanAlamatKirim, alamatKirim, closeMemori } = await import('../src/memori.ts');
const { buatPengirimTeks, buatPengirimBerkas } = await import('../src/channels/whatsapp.ts');

// Identitas dan alamat balas, seperti di panel.
const NOMOR = '628111222333@s.whatsapp.net';
const LID = '192837465019283@lid';

// Socket tiruan: hanya alamat balas yang diterima; alamat lain ditolak
// "bad-request data=400", sama seperti server WhatsApp.
const terkirim = [];
const ditolak = [];
const sockTiruan = {
	sendMessage: async (alamat, isi) => {
		if (alamat !== LID) {
			ditolak.push(alamat);
			const e = new Error('bad-request');
			e.data = 400;
			throw e;
		}
		terkirim.push({ alamat, isi });
	},
};

const kirimTeks = buatPengirimTeks(sockTiruan);
const kirimBerkas = buatPengirimBerkas(sockTiruan);

const barisBerkas = (nama) => ({
	id: 1,
	tujuan: NOMOR,
	teks: '',
	jenis: 'dokumen',
	berkas: `data/uji-alamat/${nama}`,
	mime: 'text/csv',
	nama,
	percobaan: 0,
	dibuat: new Date().toISOString(),
	galat_terakhir: null,
	status: null,
});

// ---------------------------------------------------------------------------
bagian('sebelum ada pesan masuk: nomor dipakai apa adanya');
{
	cek('peta alamat masih kosong', alamatKirim(NOMOR) === NOMOR, alamatKirim(NOMOR));

	writeFileSync(resolve('data', 'uji-alamat', 'awal.csv'), 'a;b\r\n1;2\r\n');
	let pesan = '';
	try {
		await kirimBerkas(barisBerkas('awal.csv'));
	} catch (error) {
		pesan = String(error?.message ?? error);
	}
	cek('berkas ke nomor ditolak server (masalah asli)', pesan.includes('bad-request'), pesan);
	cek('belum ada yang sampai', terkirim.length === 0, terkirim.length);
}

// ---------------------------------------------------------------------------
bagian('setelah pesan masuk: teks dan berkas lewat alamat balas yang sama');
{
	ditolak.length = 0;
	terkirim.length = 0;
	// Inilah yang kini dilakukan channel setiap ada pesan masuk.
	simpanAlamatKirim(NOMOR, LID);
	cek('peta alamat aktif', alamatKirim(NOMOR) === LID, alamatKirim(NOMOR));

	await kirimTeks(NOMOR, 'ini balasan teks');
	writeFileSync(resolve('data', 'uji-alamat', 'laporan.csv'), 'a;b\r\n3;4\r\n');
	await kirimBerkas(barisBerkas('laporan.csv'));

	cek('teks sampai', terkirim.some((t) => t.isi.text), terkirim.map((t) => Object.keys(t.isi)));
	cek('berkas sampai', terkirim.some((t) => t.isi.document), terkirim.map((t) => Object.keys(t.isi)));
	cek('semua lewat alamat balas', terkirim.every((t) => t.alamat === LID), terkirim.map((t) => t.alamat));
	cek('tidak ada yang ditolak', ditolak.length === 0, ditolak);
}

// ---------------------------------------------------------------------------
bagian('gambar (dashboard/PNG) juga lewat alamat balas');
{
	ditolak.length = 0;
	terkirim.length = 0;
	writeFileSync(resolve('data', 'uji-alamat', 'dashboard.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
	await kirimBerkas({ ...barisBerkas('dashboard.png'), jenis: 'gambar', mime: 'image/png' });
	cek('gambar sampai', terkirim.some((t) => t.isi.image), terkirim.map((t) => Object.keys(t.isi)));
	cek('gambar lewat alamat balas', terkirim.every((t) => t.alamat === LID), terkirim.map((t) => t.alamat));
}

// ---------------------------------------------------------------------------
bagian('nomor biasa (tanpa @lid) tetap dikirim ke nomornya');
{
	ditolak.length = 0;
	terkirim.length = 0;
	const biasa = '628999888777@s.whatsapp.net';
	// Socket tiruan menolak selain LID; untuk nomor biasa kita ganti perilakunya.
	const sockBiasa = {
		sendMessage: async (alamat, isi) => {
			terkirim.push({ alamat, isi });
		},
	};
	await buatPengirimTeks(sockBiasa)(biasa, 'halo nomor biasa');
	cek('nomor biasa tidak dialihkan', terkirim[0]?.alamat === biasa, terkirim.map((t) => t.alamat));
}

closeMemori();
console.log(gagal === 0 ? '\nSEMUA UJI ALAMAT KIRIM E2E LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;

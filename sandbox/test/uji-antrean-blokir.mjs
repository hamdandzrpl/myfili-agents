// Regresi blokir antrean: baris tujuan yang tidak punya transport tidak boleh
// menghabiskan jatah ambil dan menahan pesan lain di belakangnya.
//
// Kasus nyata: baris `tg:` (sisa channel Telegram yang sudah dihapus) atau
// tujuan lain yang formatnya tidak dikenal lagi. Baris seperti itu tidak akan
// pernah terkirim, jadi tidak boleh ikut menduduki 20 slot pengambilan.
//
// Jalankan dari sandbox/: node test/uji-antrean-blokir.mjs

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-antrean-blokir');
process.env.MEMORI_DB = resolve(AKAR, 'agent.db');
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

const { masukkanOutbox, ambilOutbox, hitungOutboxMenunggu, closeMemori } = await import('../src/memori.ts');
const { pasangTransport, polaTujuanSiap, namaTransport } = await import('../src/kirim/transport.ts');
const { prosesAntrean, resetJedaMemori } = await import('../src/kirim/antrean.ts');

const WA = '628111222333@s.whatsapp.net';
const MATI = 'tg:999';

// ---------------------------------------------------------------------------
bagian('tujuan tanpa transport tidak dikenali');
{
	cek('JID WhatsApp dikenali', namaTransport(WA) === 'whatsapp', namaTransport(WA));
	cek('JID @lid dikenali', namaTransport('123@lid') === 'whatsapp', namaTransport('123@lid'));
	cek('sisa tg: tidak dikenali lagi', namaTransport(MATI) === undefined, namaTransport(MATI));
	cek('tujuan asing tidak dikenali', namaTransport('lama:777') === undefined, namaTransport('lama:777'));
}

// ---------------------------------------------------------------------------
bagian('tanpa penyaringan: baris mati menghabiskan jatah (perilaku lama)');
{
	for (let i = 0; i < 25; i += 1) masukkanOutbox(MATI, `sisa-${i}`);
	masukkanOutbox(WA, 'pesan-whatsapp-penting');

	const lama = ambilOutbox(20);
	cek('perilaku lama: 20 baris pertama semuanya tujuan mati', lama.every((i) => i.tujuan === MATI));
	cek('perilaku lama: pesan WhatsApp tidak terlihat', !lama.some((i) => i.tujuan === WA));
}

// ---------------------------------------------------------------------------
bagian('dengan penyaringan: hanya tujuan yang punya transport');
{
	pasangTransport('whatsapp', { teks: async () => {} });

	const pola = polaTujuanSiap();
	cek('pola hanya memuat tujuan WhatsApp', pola.length === 3 && !pola.includes('tg:%'), pola);

	const tersaring = ambilOutbox(20, pola);
	cek('baris mati tidak ikut terambil', !tersaring.some((i) => i.tujuan === MATI), tersaring.length);
	cek('pesan WhatsApp terambil', tersaring.some((i) => i.tujuan === WA), tersaring.length);
}

// ---------------------------------------------------------------------------
bagian('pengiriman nyata: pesan WhatsApp keluar walau ada 25 baris mati');
{
	const terkirim = [];
	pasangTransport('whatsapp', {
		teks: async (tujuan, teks) => {
			terkirim.push({ tujuan, teks });
		},
	});

	process.env.KIRIM_JEDA_MS = '0';
	resetJedaMemori();
	await prosesAntrean();

	cek('pesan WhatsApp benar-benar terkirim', terkirim.length === 1, terkirim);
	cek('isinya utuh', terkirim[0]?.teks === 'pesan-whatsapp-penting', terkirim[0]?.teks);
	cek('baris mati masih menunggu (tidak dibuang diam-diam)', hitungOutboxMenunggu() === 25, hitungOutboxMenunggu());
}

// ---------------------------------------------------------------------------
bagian('antrean tidak berputar sia-sia saat hanya ada baris mati');
{
	// Semua baris WhatsApp sudah terkirim; yang tersisa hanya 25 baris mati.
	// prosesAntrean harus berhenti, bukan mengulang tanpa hasil.
	process.env.KIRIM_JEDA_MS = '0';
	resetJedaMemori();
	let mulai = Date.now();
	await prosesAntrean();
	cek('selesai cepat (< 2 detik)', Date.now() - mulai < 2000, Date.now() - mulai);

	const pola = polaTujuanSiap();
	cek('tidak ada baris WhatsApp tersisa', ambilOutbox(20, pola).length === 0);
	cek('baris mati tetap tersimpan', hitungOutboxMenunggu() === 25, hitungOutboxMenunggu());
}

closeMemori();
console.log(gagal === 0 ? '\nSEMUA UJI BLOKIR ANTREAN LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;

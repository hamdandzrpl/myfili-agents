// Uji normalisasi JID masuk WhatsApp (LID -> nomor telepon).
//
// Masalah asli: di panel, remoteJid berbentuk "<angka>@lid" (bukan nomor), jadi
// devJid() tidak pernah cocok dan semua tool admin tidak terpasang. Perbaikan
// ada di pintu masuk channel, bukan di devJid().
//
// Jalankan dari sandbox/: node test/uji-jid-lid.mjs
// Tanpa socket, tanpa jaringan, tanpa model.

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-jid-lid');
const A = resolve(AKAR, 'app');
process.env.MEMORI_DB = resolve(A, 'data', 'agent.db');
process.env.WA_DEV_NUMBER = '628123456789';
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(resolve(A, 'data'), { recursive: true });

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

const { identitasPesan, buatPenampung } = await import('../src/channels/whatsapp.ts');
const { devJid, samarNomor, logNomorDev } = await import('../src/notifikasi.ts');
const { ukuranTeks } = await import('../src/backup/paket.ts');
const { jumlahArsip, closeMemori } = await import('../src/memori.ts');

const buatPesan = (key) => ({ key: { id: `id-${Math.random()}`, fromMe: false, ...key } });

// ---------------------------------------------------------------------------
bagian('LID + senderPn -> nomor telepon');
{
	const hasil = identitasPesan(
		buatPesan({ remoteJid: '192837465019283@lid', senderPn: '628123456789@s.whatsapp.net' }),
	);
	cek('identitas jadi nomor @s.whatsapp.net', hasil?.jid === '628123456789@s.whatsapp.net', hasil?.jid);
	cek('alamat balas tetap JID asli (@lid)', hasil?.jidBalas === '192837465019283@lid', hasil?.jidBalas);
}

// ---------------------------------------------------------------------------
bagian('senderPn dengan akhiran perangkat dibersihkan');
{
	const hasil = identitasPesan(
		buatPesan({ remoteJid: '192837465019283@lid', senderPn: '628123456789:12@s.whatsapp.net' }),
	);
	cek('nomor perangkat dibuang', hasil?.jid === '628123456789@s.whatsapp.net', hasil?.jid);
}

// ---------------------------------------------------------------------------
bagian('LID tanpa senderPn tetap @lid (tidak menebak)');
{
	const hasil = identitasPesan(buatPesan({ remoteJid: '192837465019283@lid' }));
	cek('identitas tetap @lid', hasil?.jid === '192837465019283@lid', hasil?.jid);
	cek('alamat balas sama dengan identitas', hasil?.jidBalas === '192837465019283@lid', hasil?.jidBalas);
}

// ---------------------------------------------------------------------------
bagian('JID nomor biasa tidak diubah');
{
	const hasil = identitasPesan(
		buatPesan({ remoteJid: '628999888777@s.whatsapp.net', senderPn: '628111222333@s.whatsapp.net' }),
	);
	cek('@s.whatsapp.net tidak berubah walau senderPn ada', hasil?.jid === '628999888777@s.whatsapp.net', hasil?.jid);
}

// ---------------------------------------------------------------------------
bagian('grup dan status ditolak');
{
	cek('JID grup ditolak', identitasPesan(buatPesan({ remoteJid: '1203630@g.us' })) === undefined);
	cek('status@broadcast ditolak', identitasPesan(buatPesan({ remoteJid: 'status@broadcast' })) === undefined);
	cek('pesan dari diri sendiri ditolak', identitasPesan({ key: { remoteJid: '628123456789@s.whatsapp.net', fromMe: true } }) === undefined);
	cek('tanpa remoteJid ditolak', identitasPesan({ key: { fromMe: false } }) === undefined);
}

// ---------------------------------------------------------------------------
bagian('nomor dev cocok sesudah normalisasi');
{
	const hasil = identitasPesan(
		buatPesan({ remoteJid: '192837465019283@lid', senderPn: '628123456789@s.whatsapp.net' }),
	);
	cek('devJid benar untuk nomor dev setelah normalisasi', devJid(hasil.jid) === true);
	cek('nomor asing tetap bukan admin', devJid('628000000000@s.whatsapp.net') === false);
	cek('LID mentah bukan admin', devJid('192837465019283@lid') === false);
}

// ---------------------------------------------------------------------------
bagian('pesan dev dikirim balik ke JID asli');
{
	const diproses = [];
	const penampung = buatPenampung((g) => diproses.push(g), { jedaMs: 80, maksMs: 1000 });
	const sock = {};
	penampung.tambah('628123456789@s.whatsapp.net', {
		teks: 'buat backup paket ringkas sekarang',
		lampiran: [],
		sock,
		app: {},
		balas: '192837465019283@lid',
	});
	await tidur(140);

	cek('satu kiriman ke agent', diproses.length === 1, diproses.length);
	cek('identitas agent = nomor dev', diproses[0]?.jid === '628123456789@s.whatsapp.net', diproses[0]?.jid);
	cek('balasan dikirim ke JID asli @lid', diproses[0]?.balas === '192837465019283@lid', diproses[0]?.balas);
	cek('arsip tersimpan di bawah nomor dev', jumlahArsip('628123456789@s.whatsapp.net') === 1);
}

// ---------------------------------------------------------------------------
bagian('log nomor dev disamarkan');
{
	cek('4 digit tengah jadi bintang', samarNomor('628123456789') === '62812****789', samarNomor('628123456789'));
	cek('tidak pernah mencetak nomor utuh (dicek dari log)', (() => {
		const asli = console.log;
		let keluaran = '';
		console.log = (...a) => {
			keluaran += a.join(' ') + '\n';
		};
		try {
			logNomorDev();
		} finally {
			console.log = asli;
		}
		return keluaran.includes('[dev] nomor dev:') && !keluaran.includes('628123456789');
	})());
}

// ---------------------------------------------------------------------------
bagian('ukuran paket: KB untuk paket kecil');
{
	cek('312 KB bukan 0.0 MB', ukuranTeks(312 * 1024) === '312 KB', ukuranTeks(312 * 1024));
	cek('4,6 MB tetap MB', ukuranTeks(Math.round(4.6 * 1024 * 1024)) === '4.6 MB', ukuranTeks(Math.round(4.6 * 1024 * 1024)));
}

closeMemori();
console.log(gagal === 0 ? '\nSEMUA UJI JID LID LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;

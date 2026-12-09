// Uji pintu izin chat (src/izin.ts) dan penolakan di channel.
//
// Jalankan dari sandbox/: node test/uji-izin-chat.mjs
// Tanpa socket, tanpa jaringan, tanpa model.

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-izin-chat');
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

function setIzin(a, b, dev) {
	for (const [nama, nilai] of [
		['WA_IZIN_1', a],
		['WA_IZIN_2', b],
		['WA_DEV_NUMBER', dev],
	]) {
		if (nilai === undefined) delete process.env[nama];
		else process.env[nama] = nilai;
	}
}

const { nomorIzin, bolehChat, ringkasIzin, pesanPenolakan, bolehKirimPenolakan, lupakanPenolakan } =
	await import('../src/izin.ts');
const { teruskan } = await import('../src/channels/whatsapp.ts');
const { hitungOutboxMenunggu, jumlahArsip, closeMemori } = await import('../src/memori.ts');

const JID_A = '628111111111@s.whatsapp.net';
const JID_B = '628222222222@s.whatsapp.net';
const JID_DEV = '628999999999@s.whatsapp.net';

// ---------------------------------------------------------------------------
bagian('ketiga env kosong -> semua boleh');
{
	setIzin(undefined, undefined, undefined);
	cek('daftar kosong', nomorIzin().jid.length === 0, nomorIzin());
	cek('nomor biasa boleh', bolehChat(JID_A) === true);
	cek('LID pun boleh (perilaku lama)', bolehChat('192837465019283@lid') === true);
	cek('ringkas menyebut melayani semua', ringkasIzin().includes('semua'), ringkasIzin());
}

// ---------------------------------------------------------------------------
bagian('hanya slot 1');
{
	setIzin('08111111111', undefined, undefined);
	cek('satu nomor terdaftar', nomorIzin().jid.length === 1, nomorIzin());
	cek('slot 1 terisi', nomorIzin().slot[0] === 'slot 1', nomorIzin().slot);
	cek('nomor slot 1 boleh', bolehChat(JID_A) === true);
	cek('nomor lain ditolak', bolehChat(JID_B) === false);
}

// ---------------------------------------------------------------------------
bagian('hanya slot 2');
{
	setIzin(undefined, '08222222222', undefined);
	cek('slot 2 terisi', nomorIzin().slot[0] === 'slot 2', nomorIzin().slot);
	cek('nomor slot 2 boleh', bolehChat(JID_B) === true);
	cek('nomor slot 1 ditolak', bolehChat(JID_A) === false);
}

// ---------------------------------------------------------------------------
bagian('hanya dev');
{
	setIzin(undefined, undefined, '08999999999');
	cek('slot dev terisi', nomorIzin().slot[0] === 'dev', nomorIzin().slot);
	cek('nomor dev boleh', bolehChat(JID_DEV) === true);
	cek('nomor lain ditolak', bolehChat(JID_A) === false);
}

// ---------------------------------------------------------------------------
bagian('slot 1 + dev');
{
	setIzin('08111111111', undefined, '08999999999');
	cek('dua nomor', nomorIzin().jid.length === 2, nomorIzin());
	cek('slot tercatat slot 1, dev', nomorIzin().slot.join(',') === 'slot 1,dev', nomorIzin().slot);
	cek('slot 1 boleh', bolehChat(JID_A) === true);
	cek('dev boleh', bolehChat(JID_DEV) === true);
	cek('nomor lain ditolak', bolehChat(JID_B) === false);
	cek('ringkas hanya jumlah + slot', ringkasIzin() === '[izin] 2 nomor diizinkan (slot 1, dev)', ringkasIzin());
	cek('ringkas tidak memuat nomor utuh', !ringkasIzin().includes('628111111111'), ringkasIzin());
}

// ---------------------------------------------------------------------------
bagian('bentuk nomor: 0812 / +62 812- / JID penuh');
{
	setIzin('0812-3456-7890', undefined, undefined);
	const dariLokal = nomorIzin().jid[0];
	setIzin('+62 812-3456-7890', undefined, undefined);
	const dariPlus = nomorIzin().jid[0];
	setIzin('6281234567890@s.whatsapp.net', undefined, undefined);
	const dariJid = nomorIzin().jid[0];
	cek('tiga bentuk -> JID sama', dariLokal === dariPlus && dariPlus === dariJid, [dariLokal, dariPlus, dariJid]);
	cek('hasil 6281234567890@s.whatsapp.net', dariLokal === '6281234567890@s.whatsapp.net', dariLokal);
	cek('bentuk 8.. juga diterima', (() => {
		setIzin('81234567890', undefined, undefined);
		return nomorIzin().jid[0] === '6281234567890@s.whatsapp.net';
	})());
	setIzin('bukan-nomor', undefined, undefined);
	cek('nomor ngawur diabaikan (daftar kosong = semua)', nomorIzin().jid.length === 0, nomorIzin());
}

// ---------------------------------------------------------------------------
bagian('LID: dengan senderPn -> nomor; tanpa senderPn -> ditolak');
{
	setIzin('08111111111', undefined, undefined);
	cek(
		'LID dengan senderPn nomor izin boleh (identitas jadi nomor)',
		bolehChat('628111111111@s.whatsapp.net') === true,
	);
	cek('LID mentah tanpa nomor ditolak', bolehChat('192837465019283@lid') === false);
}

// ---------------------------------------------------------------------------
bagian('nomor ditolak: tidak model, tidak arsip, tidak readMessages, satu balasan');
{
	setIzin('08111111111', undefined, undefined);
	lupakanPenolakan();
	const dipanggil = { model: 0, baca: 0, unduh: 0 };
	const sock = {
		readMessages: () => {
			dipanggil.baca += 1;
		},
	};
	const app = {
		fetch: () => {
			dipanggil.model += 1;
			throw new Error('model tidak boleh dipanggil');
		},
	};
	const pesan = (teks) => ({
		key: { id: `id-${Math.random()}`, fromMe: false, remoteJid: JID_B },
		message: { conversation: teks },
	});

	await teruskan(sock, app, pesan('halo'));
	cek('model tidak dipanggil', dipanggil.model === 0, dipanggil.model);
	cek('readMessages tidak dipanggil', dipanggil.baca === 0, dipanggil.baca);
	cek('arsip tidak disimpan', jumlahArsip(JID_B) === 0, jumlahArsip(JID_B));
	cek('satu balasan penolakan masuk antrean', hitungOutboxMenunggu() === 1, hitungOutboxMenunggu());

	await teruskan(sock, app, pesan('halo lagi'));
	cek('dua pesan ditolak tetap satu balasan', hitungOutboxMenunggu() === 1, hitungOutboxMenunggu());

	cek('isi penolakan satu kalimat sopan', pesanPenolakan().includes('belum terdaftar'), pesanPenolakan());
}

// ---------------------------------------------------------------------------
bagian('throttle 24 jam per nomor');
{
	lupakanPenolakan();
	const t0 = Date.parse('2026-12-08T00:00:00Z');
	cek('pertama boleh', bolehKirimPenolakan(JID_B, t0) === true);
	cek('kedua dalam 24 jam ditolak', bolehKirimPenolakan(JID_B, t0 + 1000) === false);
	cek('nomor lain tetap boleh', bolehKirimPenolakan(JID_A, t0 + 1000) === true);
	cek('sesudah 24 jam boleh lagi', bolehKirimPenolakan(JID_B, t0 + 25 * 60 * 60 * 1000) === true);
	lupakanPenolakan();
}

// ---------------------------------------------------------------------------
bagian('grup dan status tetap ditolak tanpa balasan');
{
	setIzin(undefined, undefined, undefined);
	lupakanPenolakan();
	const sebelum = hitungOutboxMenunggu();
	const sock = { readMessages: () => {} };
	const app = { fetch: () => { throw new Error('tidak boleh'); } };
	await teruskan(sock, app, { key: { id: 'g1', fromMe: false, remoteJid: '1203630@g.us' }, message: { conversation: 'hai' } });
	await teruskan(sock, app, { key: { id: 's1', fromMe: false, remoteJid: 'status@broadcast' }, message: { conversation: 'hai' } });
	cek('tidak ada balasan untuk grup/status', hitungOutboxMenunggu() === sebelum, hitungOutboxMenunggu());
}

// ---------------------------------------------------------------------------
bagian('pesan keluar ke nomor non-izin tetap terkirim');
{
	setIzin('08111111111', undefined, undefined);
	const { antreKirim } = await import('../src/notifikasi.ts');
	const sebelum = hitungOutboxMenunggu();
	antreKirim(JID_B, 'laporan untuk nomor yang tidak bisa chat');
	cek('baris keluar tetap masuk antrean', hitungOutboxMenunggu() === sebelum + 1, hitungOutboxMenunggu());
}

// ---------------------------------------------------------------------------
setIzin(undefined, undefined, undefined);
closeMemori();
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA UJI IZIN CHAT LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;

// Uji end-to-end memori + notifikasi ke dev dengan model stub.
// Jalankan dari sandbox/: node test/e2e-memori.mjs
//
// Yang dibuktikan:
// 1. Tool memori terpasang untuk user WhatsApp; fakta tersimpan per nomor.
// 2. Catatan masuk instruksi percakapan berikutnya.
// 3. Permintaan hapus membuat notifikasi ke WA_DEV_NUMBER (outbox).
// 4. Tool admin hanya ada untuk nomor dev; persetujuan benar-benar menghapus.
// 5. Setelah dihapus, catatan tidak lagi muncul di prompt.
// 6. Galat terminal dikirim ke dev sebagai satu pesan [GALAT] (dedupe).
// 7. Tool admin kirim_ke_dev dan lihat_galat berfungsi.

import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'e2e-memori');
const PORT = 5015;
const STUB_PORT = 4014;
const USER = '628111222333@s.whatsapp.net';
const DEV = '628999000111@s.whatsapp.net';
const DB = resolve(DIR, 'data', 'agent.db');

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
};

const anak = [];

function jalankan(nama, file, args, env) {
	const fd = openSync(resolve(DIR, `${nama}.log`), 'w');
	const p = spawn(process.execPath, [file, ...args], {
		cwd: DIR,
		env: { ...process.env, ...env },
		stdio: ['ignore', fd, fd],
	});
	closeSync(fd);
	anak.push(p);
	return {
		proses: p,
		log: () => {
			try {
				return readFileSync(resolve(DIR, `${nama}.log`), 'utf8');
			} catch {
				return '';
			}
		},
	};
}

async function tunggu(batas, fn, jeda = 250) {
	const akhir = Date.now() + batas;
	for (;;) {
		if (await fn()) return true;
		if (Date.now() > akhir) return false;
		await tidur(jeda);
	}
}

async function healthz() {
	try {
		const r = await fetch(`http://127.0.0.1:${PORT}/healthz`, { signal: AbortSignal.timeout(1000) });
		return r.ok;
	} catch {
		return false;
	}
}

async function kirim(jid, body) {
	const { createFlueClient } = await import('@flue/sdk');
	const klien = createFlueClient({ url: `http://127.0.0.1:${PORT}/agents/agent/${encodeURIComponent(jid)}` });
	try {
		const terima = await klien.dispatch({ message: { kind: 'user', body } });
		const balasan = await klien.read(terima);
		return (balasan.text ?? '').trim();
	} catch (error) {
		return `__ERROR__: ${error instanceof Error ? error.message : String(error)}`;
	}
}

function db() {
	const koneksi = new DatabaseSync(DB);
	return {
		profil: (jid) => koneksi.prepare('SELECT isi FROM profil WHERE jid = ?').get(jid),
		arsip: (jid) => koneksi.prepare('SELECT COUNT(*) AS n FROM arsip WHERE jid = ?').get(jid)?.n ?? 0,
		permintaan: () => koneksi.prepare('SELECT * FROM permintaan ORDER BY dibuat DESC').all(),
		outbox: () => koneksi.prepare('SELECT tujuan, teks, terkirim FROM outbox ORDER BY id ASC').all(),
		galat: () => koneksi.prepare('SELECT sumber, pesan, ulangan FROM galat ORDER BY id ASC').all(),
		tutup: () => koneksi.close(),
	};
}

// node:sqlite diimpor sekali di awal supaya require() tidak dipakai di ESM.
const { DatabaseSync } = await import('node:sqlite');

let outboxTerakhir = [];

// ---------------------------------------------------------------------------
try {
	rmSync(DIR, { recursive: true, force: true });
	mkdirSync(resolve(DIR, 'data'), { recursive: true });

	writeFileSync(
		resolve(DIR, 'run.mjs'),
		`process.env.PORT = ${PORT};\nawait import(${JSON.stringify(pathToFileURL(resolve(AKAR, 'dist', 'server.mjs')).href)});\n`,
	);

	jalankan('stub', resolve(AKAR, 'test', 'stub-memori.mjs'), [String(STUB_PORT)], {});
	const server = jalankan('server', resolve(DIR, 'run.mjs'), [], {
		PORT: String(PORT),
		WA_ENABLED: 'false',
		JADWAL_ENABLED: 'false',
		WA_DEV_NUMBER: '628999000111',
		MEMORI_DB: DB,
		CUSTOM_BASE_URL: `http://127.0.0.1:${STUB_PORT}/v1`,
		CUSTOM_API_KEY: 'stub',
		CUSTOM_MODEL: 'stub-model',
		CUSTOM_VISION: 'false',
	});

	cek('server hidup (/healthz)', await tunggu(30_000, healthz));

	// 1. Tool memori untuk user biasa.
	const probeUser = await kirim(USER, 'halo');
	cek('tool memori terpasang untuk user', probeUser.includes('tool_memori=ingat'), probeUser);
	cek('tool admin TIDAK terpasang untuk user', probeUser.includes('tool_admin=-'), probeUser);
	cek('tanpa catatan, prompt bersih', probeUser.includes('catatan_di_prompt=false'), probeUser);

	// 2. Simpan fakta.
	const hasilIngat = await kirim(USER, 'INGAT');
	cek('tool ingat dipanggil', hasilIngat.includes('tersimpan'), hasilIngat);
	{
		const data = db();
		const baris = data.profil(USER);
		const fakta = baris ? JSON.parse(baris.isi).fakta : [];
		cek('dua fakta tersimpan per nomor', fakta.length === 2, fakta);
		cek('fakta benar', fakta.some((f) => f.kunci === 'nama' && f.nilai === 'Rina'), fakta);
		data.tutup();
	}

	const probeLagi = await kirim(USER, 'halo');
	cek('catatan masuk prompt berikutnya', probeLagi.includes('catatan_di_prompt=true'), probeLagi);

	// Arsip ditulis oleh channel WhatsApp, bukan oleh route agent. Tes ini
	// memanggil route langsung, jadi dua pesan arsip disisipkan seperti yang
	// dilakukan channel (trigger FTS tetap jalan).
	{
		const { DatabaseSync: DB2 } = await import('node:sqlite');
		const koneksi = new DB2(DB);
		const waktu = new Date().toISOString();
		koneksi.prepare('INSERT INTO arsip (jid, arah, teks, waktu) VALUES (?, ?, ?, ?)').run(USER, 'masuk', 'warna brand biru', waktu);
		koneksi.prepare('INSERT INTO arsip (jid, arah, teks, waktu) VALUES (?, ?, ?, ?)').run(USER, 'keluar', 'baik, biru', waktu);
		koneksi.close();
	}

	// 3. Permintaan hapus -> notifikasi ke dev.
	const hasilHapus = await kirim(USER, 'HAPUS');
	cek('minta_hapus dipanggil', hasilHapus.includes('hasil hapus'), hasilHapus);
	{
		const data = db();
		const p = data.permintaan()[0];
		cek('permintaan berstatus menunggu', p?.status === 'menunggu', p?.status);
		const notif = data.outbox().find((o) => o.teks.includes('Permintaan hapus memori'));
		cek('notifikasi hapus masuk outbox', Boolean(notif), notif?.teks?.slice(0, 60));
		cek('notifikasi ditujukan ke nomor dev', notif?.tujuan === DEV, notif?.tujuan);
		cek('notifikasi memuat ID permintaan', Boolean(p?.id) && notif?.teks?.includes(p.id), p?.id);
		cek('arsip user tersimpan', data.arsip(USER) === 2, data.arsip(USER));
		data.tutup();
	}

	// 4. Nomor dev mendapat tool admin.
	const probeDev = await kirim(DEV, 'halo');
	cek('tool admin terpasang untuk dev', probeDev.includes('putuskan_permintaan'), probeDev);
	cek('dev punya tool memori sendiri', probeDev.includes('tool_memori=ingat'), probeDev);

	// 5. Setujui penghapusan.
	{
		const data = db();
		const id = data.permintaan().find((p) => p.status === 'menunggu')?.id;
		data.tutup();
		const hasilSetuju = await kirim(DEV, `SETUJU ${id}`);
		cek('putuskan_permintaan dipanggil', hasilSetuju.includes('hasil putus'), hasilSetuju);
		cek('dua arsip ikut terhapus', hasilSetuju.includes('"arsip_terhapus":2'), hasilSetuju);
	}

	{
		const data = db();
		const p = data.permintaan()[0];
		cek('permintaan disetujui', p?.status === 'disetujui', p?.status);
		cek('fakta user terhapus', !data.profil(USER), data.profil(USER));
		cek('arsip user terhapus', data.arsip(USER) === 0, data.arsip(USER));
		data.tutup();
	}

	// 6. Setelah dihapus, prompt tidak lagi memuat catatan.
	const probeBersih = await kirim(USER, 'halo');
	cek('catatan hilang dari prompt setelah disetujui', probeBersih.includes('catatan_di_prompt=false'), probeBersih);

	// 7. Tool admin kirim_ke_dev.
	{
		const hasilKirim = await kirim(DEV, 'KIRIM');
		cek('kirim_ke_dev dipanggil', hasilKirim.includes('hasil kirim'), hasilKirim);
		const data = db();
		const notif = data.outbox().find((o) => o.teks === 'uji kirim ke dev');
		cek('pesan admin masuk antrean dev', notif?.tujuan === DEV, notif?.tujuan);
		data.tutup();
	}

	// 8. Galat terminal -> satu notifikasi [GALAT] ke dev.
	const galatPertama = await kirim(USER, 'GAGALMODEL');
	cek('model yang gagal tidak membalas teks', galatPertama.startsWith('__ERROR__') || galatPertama === '', galatPertama.slice(0, 120));

	const adaGalat = await tunggu(60_000, () => {
		const data = db();
		const hasil = data.outbox().some((o) => o.teks.includes('[GALAT]'));
		data.tutup();
		return hasil;
	}, 500);
	cek('laporan [GALAT] masuk outbox', adaGalat);

	{
		const data = db();
		const galat = data.galat();
		const notif = data.outbox().filter((o) => o.teks.includes('[GALAT]'));
		cek('galat tercatat di database', galat.length >= 1, galat);
		cek('laporan galat hanya satu pesan', notif.length === 1, notif.length);
		cek('laporan galat ditujukan ke dev', notif[0]?.tujuan === DEV, notif[0]?.tujuan);
		outboxTerakhir = data.outbox();
		data.tutup();
	}

	// Galat kedua yang sama: dihitung, bukan dikirim lagi.
	await kirim(USER, 'GAGALMODEL');
	await tidur(3000);
	{
		const data = db();
		const notif = data.outbox().filter((o) => o.teks.includes('[GALAT]'));
		const galat = data.galat();
		cek('galat sama tidak menambah pesan dev', notif.length === 1, notif.length);
		cek('galat sama dihitung (ulangan)', (galat[0]?.ulangan ?? 0) >= 2, galat[0]?.ulangan);
		data.tutup();
	}

	// 9. lihat_galat untuk dev.
	const hasilGalat = await kirim(DEV, 'GALAT');
	cek('lihat_galat dipanggil', hasilGalat.includes('hasil galat'), hasilGalat);
	cek('lihat_galat melaporkan galat', /"jumlah":[1-9]/.test(hasilGalat), hasilGalat.slice(0, 160));

	if (gagal > 0) {
		console.log('\n--- log server ---\n' + server.log().slice(-5000));
	}
	console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
} catch (error) {
	gagal += 1;
	console.error('UJI GAGAL:', error instanceof Error ? error.message : error);
	console.log(anak.map((p) => p.spawnargs?.join(' ')).join('\n'));
} finally {
	for (const p of anak) {
		if (p.exitCode === null) p.kill();
	}
}

process.exit(gagal === 0 ? 0 : 1);
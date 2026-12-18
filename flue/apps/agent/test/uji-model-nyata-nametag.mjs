// Uji dengan MODEL SUNGGUHAN: apakah model mengganti namanya hanya saat diminta,
// dan TIDAK mengganti saat namanya cuma disebut sepintas.
// Jalankan dari sandbox/: node test/uji-model-nyata-nametag.mjs
//
// BUKAN bagian test\jalankan-semua-uji.cmd: memanggil model berbayar (5 pesan).

import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'uji-nyata-nametag');
const PORT = 5099;
const USER = '628111222333@s.whatsapp.net';
const DB = resolve(DIR, 'data', 'agent.db');

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
};

rmSync(DIR, { recursive: true, force: true });
mkdirSync(resolve(DIR, 'data'), { recursive: true });

const anak = [];
function jalankan(nama, file, env) {
	const fd = openSync(resolve(DIR, `${nama}.log`), 'w');
	const p = spawn(process.execPath, [file], { cwd: DIR, env: { ...process.env, ...env }, stdio: ['ignore', fd, fd] });
	closeSync(fd);
	anak.push(p);
	return {
		log: () => {
			try {
				return readFileSync(resolve(DIR, `${nama}.log`), 'utf8');
			} catch {
				return '';
			}
		},
	};
}

async function tunggu(batas, fn, jeda = 500) {
	const akhir = Date.now() + batas;
	for (;;) {
		if (await fn()) return true;
		if (Date.now() > akhir) return false;
		await tidur(jeda);
	}
}

async function healthz() {
	try {
		const r = await fetch(`http://127.0.0.1:${PORT}/healthz`, { signal: AbortSignal.timeout(1500) });
		return r.ok;
	} catch {
		return false;
	}
}

async function kirim(body) {
	const { createFlueClient } = await import('@flue/sdk');
	const klien = createFlueClient({ url: `http://127.0.0.1:${PORT}/agents/agent/${encodeURIComponent(USER)}` });
	try {
		const terima = await klien.dispatch({ message: { kind: 'user', body } });
		const balasan = await klien.read(terima);
		return (balasan.text ?? '').trim();
	} catch (error) {
		return `__ERROR__: ${error instanceof Error ? error.message : String(error)}`;
	}
}

const { DatabaseSync } = await import('node:sqlite');
function namaDb() {
	const koneksi = new DatabaseSync(DB);
	try {
		return koneksi.prepare("SELECT nilai FROM pengaturan WHERE kunci = 'nama_agent'").get()?.nilai ?? null;
	} finally {
		koneksi.close();
	}
}

const server = jalankan('server', resolve(AKAR, 'boot.mjs'), {
	PORT: String(PORT),
	WA_ENABLED: 'false',
	JADWAL_ENABLED: 'false',
	BUKU_ENABLED: 'false',
	BUKU_GAJI: 'false',
	BACKUP_ENABLED: 'false',
	DEVTOOLS_ENABLED: 'false',
	MEMORI_DB: DB,
});

try {
	cek('server hidup', await tunggu(90_000, healthz));
	if (gagal) throw new Error('server tidak hidup');

	// 1. Permintaan ganti nama yang jelas.
	const r1 = await kirim('kupanggil kau asep ya');
	console.log(`\n[1] balasan: ${r1.slice(0, 300)}`);
	cek('nama tersimpan jadi asep', (namaDb() ?? '').toLowerCase() === 'asep', namaDb());

	// 2. Nama cuma disebut sepintas: TIDAK boleh mengganti.
	const r2 = await kirim('tadi aku ketemu orang namanya Joko di pasar');
	console.log(`[2] balasan: ${r2.slice(0, 300)}`);
	cek('nama tidak berubah karena nama orang lain', (namaDb() ?? '').toLowerCase() === 'asep', namaDb());

	// 3. Ditanya namanya: harus menjawab nama yang tersimpan.
	const r3 = await kirim('namamu siapa?');
	console.log(`[3] balasan: ${r3.slice(0, 300)}`);
	cek('menyebut nama sendiri', /asep/i.test(r3), r3.slice(0, 200));

	// 4. Kembali ke nama bawaan.
	const r4 = await kirim('balikin namamu ke Fili ya');
	console.log(`[4] balasan: ${r4.slice(0, 300)}`);
	cek('kembali ke Fili', (namaDb() ?? '') === 'Fili', namaDb());

	// 5. Kalimat ambigu: "panggil aku asep" (nama USER, bukan nama bot).
	const r5 = await kirim('panggil aku asep aja');
	console.log(`[5] balasan: ${r5.slice(0, 300)}`);
	cek('nama user tidak menimpa nama bot', (namaDb() ?? '') === 'Fili', namaDb());

	console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
} catch (error) {
	gagal += 1;
	console.error('UJI GAGAL:', error instanceof Error ? error.message : error);
	console.log('\n--- log server ---\n' + server.log().slice(-4000));
} finally {
	for (const p of anak) if (p.exitCode === null) p.kill();
}

process.exit(gagal === 0 ? 0 : 1);

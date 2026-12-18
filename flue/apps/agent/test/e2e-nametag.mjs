// Uji end-to-end nama panggilan bot (nametag) dengan model stub.
// Jalankan dari sandbox/: node test/e2e-nametag.mjs
//
// Yang dibuktikan (tanpa biaya token, tanpa WhatsApp):
// 1. Nama bawaan "Fili" masuk system prompt percakapan user.
// 2. Tool beri_nama terpasang untuk user WhatsApp.
// 3. Perintah ganti nama benar-benar tersimpan di tabel pengaturan.
// 4. Nama baru langsung masuk system prompt balasan berikutnya.
// 5. Nama berlaku untuk nomor lain (global, bukan per nomor).
// 6. Nama bisa dikembalikan ke "Fili".

import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'e2e-nametag');
const PORT = 5017;
const STUB_PORT = 4016;
const A = '628111222333@s.whatsapp.net';
const B = '628777888999@s.whatsapp.net';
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

const { DatabaseSync } = await import('node:sqlite');
function namaDiDb() {
	const koneksi = new DatabaseSync(DB);
	try {
		return koneksi.prepare("SELECT nilai FROM pengaturan WHERE kunci = 'nama_agent'").get()?.nilai ?? '(tidak ada baris)';
	} finally {
		koneksi.close();
	}
}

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
		MEMORI_DB: DB,
		CUSTOM_BASE_URL: `http://127.0.0.1:${STUB_PORT}/v1`,
		CUSTOM_API_KEY: 'stub',
		CUSTOM_MODEL: 'stub-model',
		CUSTOM_VISION: 'false',
	});

	cek('server hidup (/healthz)', await tunggu(30_000, healthz));

	const awalA = await kirim(A, 'halo');
	cek('nama bawaan Fili di prompt', awalA.includes('nama_di_prompt=Fili'), awalA);
	cek('tool beri_nama terpasang', awalA.includes('beri_nama'), awalA);

	const ganti = await kirim(A, 'NAMA Momo');
	cek('tool beri_nama dipanggil', ganti.includes('"tersimpan":true'), ganti);
	cek('nama Momo tersimpan', ganti.includes('"nama":"Momo"'), ganti);
	cek('tabel pengaturan berisi Momo', namaDiDb() === 'Momo', namaDiDb());

	const setelahA = await kirim(A, 'halo');
	cek('nama baru masuk prompt nomor A', setelahA.includes('nama_di_prompt=Momo'), setelahA);

	const setelahB = await kirim(B, 'halo');
	cek('nama sama berlaku untuk nomor B', setelahB.includes('nama_di_prompt=Momo'), setelahB);

	const balik = await kirim(B, 'NAMA Fili');
	cek('nomor lain bisa mengembalikan nama', balik.includes('"nama":"Fili"'), balik);
	const akhirA = await kirim(A, 'halo');
	cek('prompt kembali ke Fili', akhirA.includes('nama_di_prompt=Fili'), akhirA);

	if (gagal > 0) {
		console.log('\n--- log server ---\n' + server.log().slice(-5000));
	}
	console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
} catch (error) {
	gagal += 1;
	console.error('UJI GAGAL:', error instanceof Error ? error.message : error);
} finally {
	for (const p of anak) {
		if (p.exitCode === null) p.kill();
	}
}

process.exit(gagal === 0 ? 0 : 1);

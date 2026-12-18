// Uji end-to-end pencatat pemakaian token dengan model stub.
// Jalankan dari sandbox/: node test/e2e-pemakaian.mjs
//
// Yang dibuktikan (tanpa biaya token, tanpa WhatsApp):
// 1. Setiap balasan model menulis satu baris ke tabel `pemakaian`.
// 2. Angka input/output/total benar-benar dari usage model (stub: 10/10/20).
// 3. Balasan kedua menambah baris, bukan menimpa.
// 4. Tool `pemakaian_token` hanya terpasang untuk nomor dev.
// 5. Tool mengembalikan angka yang sama dengan isi tabel.

import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'e2e-pemakaian');
const PORT = 5019;
const STUB_PORT = 4018;
const DEV = '628999000111@s.whatsapp.net';
const USER = '628111222333@s.whatsapp.net';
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
function bacaPemakaian() {
	const koneksi = new DatabaseSync(DB);
	try {
		return koneksi.prepare('SELECT jid, input, output, total FROM pemakaian ORDER BY id').all();
	} catch {
		return [];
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
		WA_DEV_NUMBER: DEV,
		DEVTOOLS_ENABLED: 'true',
		CUSTOM_BASE_URL: `http://127.0.0.1:${STUB_PORT}/v1`,
		CUSTOM_API_KEY: 'stub',
		CUSTOM_MODEL: 'stub-model',
		CUSTOM_VISION: 'false',
	});

	cek('server hidup (/healthz)', await tunggu(30_000, healthz));

	cek('awal tanpa catatan', bacaPemakaian().length === 0, bacaPemakaian());

	await kirim(USER, 'halo');
	const satu = bacaPemakaian();
	cek('satu balasan menulis satu baris', satu.length === 1, satu);
	cek('input dari usage model', satu[0]?.input === 10, satu[0]);
	cek('output dari usage model', satu[0]?.output === 10, satu[0]);
	cek('total dari usage model', satu[0]?.total === 20, satu[0]);
	cek('nomor tercatat', satu[0]?.jid === USER, satu[0]?.jid);

	await kirim(USER, 'halo lagi');
	const dua = bacaPemakaian();
	cek('balasan kedua menambah baris', dua.length === 2, dua.length);
	cek('total menumpuk', dua.reduce((n, b) => n + b.total, 0) === 40, dua.reduce((n, b) => n + b.total, 0));

	const userTanpaTool = await kirim(USER, 'halo');
	cek('user biasa tanpa tool pemakaian', !userTanpaTool.includes('pemakaian_token'), userTanpaTool);

	const devRingkas = await kirim(DEV, 'halo');
	cek('nomor dev punya tool pemakaian', devRingkas.includes('pemakaian_token'), devRingkas);

	const dev = await kirim(DEV, 'PEMAKAIAN');
	cek('tool pemakaian mengembalikan hasil', dev.includes('hasil pemakaian'), dev);
	cek('tool melaporkan total 4 balasan', dev.includes('"balasan":4'), dev);
	cek('tool melaporkan total token 80', dev.includes('"total":80'), dev);

	if (gagal > 0) {
		console.log('\n--- log server ---\n' + server.log().slice(-4000));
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

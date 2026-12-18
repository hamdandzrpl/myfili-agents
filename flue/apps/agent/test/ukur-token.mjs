// Alat ukur ukuran prompt yang benar-benar dikirim ke model, per skenario.
// Jalankan dari sandbox/: node test/ukur-token.mjs
//
// BUKAN bagian jalankan-semua-uji.cmd: menjalankan server penuh 3 kali (tanpa
// panggilan model berbayar; model diarahkan ke stub). Hasilnya angka asli dari
// wire request, bukan perkiraan.
//
// Skenario:
//  1. user biasa (tanpa pembukuan)      -> baseline
//  2. pemilik pembukuan + gaji          -> blok instruksi terbesar
//  3. nomor dev dengan devtools         -> blok admin + tool admin
//
// Yang dilaporkan: jumlah karakter system prompt, jumlah karakter skema tool,
// jumlah tool, dan perkiraan token (char/3.5 untuk teks Indonesia).

import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'ukur-token');
const STUB_PORT = 4022;

const { DatabaseSync } = await import('node:sqlite');

rmSync(DIR, { recursive: true, force: true });
mkdirSync(resolve(DIR, 'data'), { recursive: true });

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
		log: () => {
			try {
				return readFileSync(resolve(DIR, `${nama}.log`), 'utf8');
			} catch {
				return '';
			}
		},
	};
}

async function tunggu(batas, fn, jeda = 200) {
	const akhir = Date.now() + batas;
	for (;;) {
		if (await fn()) return true;
		if (Date.now() > akhir) return false;
		await tidur(jeda);
	}
}

function tulisRunner(port) {
	writeFileSync(
		resolve(DIR, `run-${port}.mjs`),
		`process.env.PORT = ${port};\nawait import(${JSON.stringify(pathToFileURL(resolve(AKAR, 'dist', 'server.mjs')).href)});\n`,
	);
}

async function ukur(judul, port, env, siapkan, jid) {
	tulisRunner(port);
	const server = jalankan(`server-${port}`, resolve(DIR, `run-${port}.mjs`), [], {
		PORT: String(port),
		WA_ENABLED: 'false',
		JADWAL_ENABLED: 'false',
		MEMORI_DB: resolve(DIR, 'data', 'agent.db'),
		CUSTOM_BASE_URL: `http://127.0.0.1:${STUB_PORT}/v1`,
		CUSTOM_API_KEY: 'stub',
		CUSTOM_MODEL: 'stub-model',
		CUSTOM_VISION: 'false',
		...env,
	});

	const hidup = await tunggu(30_000, async () => {
		try {
			const r = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(800) });
			return r.ok;
		} catch {
			return false;
		}
	});
	if (!hidup) throw new Error(`server ${judul} tidak hidup\n${server.log().slice(-3000)}`);

	if (siapkan) await siapkan(port, jid);

	const { createFlueClient } = await import('@flue/sdk');
	const klien = createFlueClient({ url: `http://127.0.0.1:${port}/agents/agent/${encodeURIComponent(jid)}` });
	const terima = await klien.dispatch({ message: { kind: 'user', body: 'halo' } });
	const balasan = await klien.read(terima);
	const teks = balasan.text ?? '';

	const ambil = (kunci) => Number(new RegExp(`${kunci}=(\\d+)`).exec(teks)?.[1] ?? 0);
	const promptChars = ambil('prompt_chars');
	const toolsChars = ambil('tools_chars');
	const jumlahTool = ambil('jumlah_tool');

	const total = promptChars + toolsChars;
	console.log(`\n== ${judul} ==`);
	console.log(`  system prompt : ${String(promptChars).padStart(7)} char  (~${Math.round(promptChars / 3.5)} token)`);
	console.log(`  skema tool    : ${String(toolsChars).padStart(7)} char  (~${Math.round(toolsChars / 3.5)} token)  [${jumlahTool} tool]`);
	console.log(`  total kirim   : ${String(total).padStart(7)} char  (~${Math.round(total / 3.5)} token)`);
	if (promptChars === 0 && toolsChars === 0) {
		console.log('  CATATAN: stub tidak melaporkan ukuran. Balasan:', teks.slice(0, 200));
	}

	return { promptChars, toolsChars, jumlahTool, total, teks };
}

function dbUsaha() {
	const koneksi = new DatabaseSync(resolve(DIR, 'data', 'pembukuan.db'));
	try {
		koneksi.prepare('SELECT 1').get();
	} finally {
		koneksi.close();
	}
}

try {
	jalankan('stub', resolve(AKAR, 'test', 'stub-memori.mjs'), [String(STUB_PORT)], {});

	const hasil = [];
	hasil.push(await ukur('1. user biasa (tanpa pembukuan)', 5031, {}, null, '628111222333@s.whatsapp.net'));

	hasil.push(
		await ukur(
			'2. pemilik pembukuan + gaji',
			5032,
			{
				BUKU_ENABLED: 'true',
				BUKU_GAJI: 'true',
				BUKU_DB: resolve(DIR, 'data', 'pembukuan.db'),
			},
			async (port, jid) => {
				// Siapkan buku lewat jalur nyata: user memanggil atur_usaha.
				const { createFlueClient } = await import('@flue/sdk');
				const klien = createFlueClient({ url: `http://127.0.0.1:${port}/agents/agent/${encodeURIComponent(jid)}` });
				await klien.read(await klien.dispatch({ message: { kind: 'user', body: 'USAHA' } }));
			},
			'628111222333@s.whatsapp.net',
		),
	);

	hasil.push(
		await ukur(
			'3. nomor dev + devtools',
			5033,
			{
				WA_DEV_NUMBER: '628999000111',
				DEVTOOLS_ENABLED: 'true',
				BUKU_ENABLED: 'true',
				BUKU_GAJI: 'true',
				BUKU_DB: resolve(DIR, 'data', 'pembukuan.db'),
			},
			null,
			'628999000111@s.whatsapp.net',
		),
	);

	const baseline = hasil[0].total;
	console.log('\n== ringkas ==');
	for (const h of hasil) {
		const naik = baseline > 0 ? Math.round(((h.total - baseline) / baseline) * 100) : 0;
		console.log(`  ${String(h.total).padStart(7)} char  (~${String(Math.round(h.total / 3.5)).padStart(5)} token)  ${naik >= 0 ? '+' : ''}${naik}% vs baseline`);
	}
} catch (error) {
	console.error('UKUR GAGAL:', error instanceof Error ? error.message : error);
	process.exitCode = 1;
} finally {
	for (const p of anak) if (p.exitCode === null) p.kill();
}

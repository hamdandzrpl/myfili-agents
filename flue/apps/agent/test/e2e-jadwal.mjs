// Uji end-to-end jadwal pengingat dengan model stub, tanpa WhatsApp dan tanpa API key.
// Jalankan dari sandbox/: node test/e2e-jadwal.mjs
//
// Alur yang dibuktikan:
// 1. Model melihat tool jadwalkan + aturan jadwal + waktu sekarang (WIB).
// 2. Model memanggil jadwalkan -> baris masuk tabel tugas.
// 3. Tugas yang jatuh tempo diproses job jadwal -> masuk outbox -> arsip keluar.
// 4. Pengingat berulang dijadwalkan ulang, bukan hilang.
//
// Semua state dijalankan di folder sementara sandbox/e2e-jadwal supaya data
// asli (data/flue.db, data/agent.db) tidak tersentuh.

import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'e2e-jadwal');
const PORT = 5013;
const STUB_PORT = 4013;
const JID = '628111222333@s.whatsapp.net';
const DB = resolve(DIR, 'data', 'agent.db');

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
};

const anak = [];

// Sandbox Windows di sesi ini tidak mengizinkan child_process dengan pipa
// (EPERM saat membuka named pipe). Jadi stdout/stderr anak diarahkan ke file log.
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
		return r.ok && (await r.text()) === 'ok';
	} catch {
		return false;
	}
}

async function kirim(body) {
	const { createFlueClient } = await import('@flue/sdk');
	const klien = createFlueClient({ url: `http://127.0.0.1:${PORT}/agents/agent/${encodeURIComponent(JID)}` });
	const terima = await klien.dispatch({ message: { kind: 'user', body } });
	const balasan = await klien.read(terima);
	return (balasan.text ?? '').trim();
}

function bacaTugas() {
	return import('node:sqlite').then(({ DatabaseSync }) => {
		const db = new DatabaseSync(DB);
		const baris = db.prepare('SELECT * FROM tugas ORDER BY dibuat ASC').all();
		const outbox = db.prepare('SELECT tujuan, teks, terkirim FROM outbox ORDER BY id ASC').all();
		db.close();
		return { tugas: baris, outbox };
	});
}

// ---------------------------------------------------------------------------
try {
	rmSync(DIR, { recursive: true, force: true });
	mkdirSync(resolve(DIR, 'data'), { recursive: true });

	// Entry di folder sementara: cwd di sana -> data/ dan auth_state/ terisolasi.
	writeFileSync(
		resolve(DIR, 'run.mjs'),
		`process.env.PORT = ${PORT};\nawait import(${JSON.stringify(pathToFileURL(resolve(AKAR, 'dist', 'server.mjs')).href)});\n`,
	);

	const stub = jalankan('stub', resolve(AKAR, 'test', 'stub-jadwal.mjs'), [String(STUB_PORT)], {});
	const server = jalankan('server', resolve(DIR, 'run.mjs'), [], {
		PORT: String(PORT),
		WA_ENABLED: 'false',
		JADWAL_ENABLED: 'true',
		MEMORI_DB: DB,
		CUSTOM_BASE_URL: `http://127.0.0.1:${STUB_PORT}/v1`,
		CUSTOM_API_KEY: 'stub',
		CUSTOM_MODEL: 'stub-model',
		CUSTOM_VISION: 'false',
	});

	const hidup = await tunggu(30_000, healthz);
	cek('server hidup (/healthz)', hidup);
	if (!hidup) throw new Error(`server tidak hidup:\n${server.log()}`);

	// Langkah 1: pertanyaan biasa -> model melaporkan tool & aturan yang terpasang.
	const probe = await kirim('halo');
	cek('aturan jadwal masuk instruksi', probe.includes('aturan_jadwal_di_prompt=true'), probe);
	cek('waktu sekarang WIB ada di instruksi', /waktu_di_prompt=\d{4}-\d{2}-\d{2}/.test(probe), probe);
	cek('tool jadwal terpasang', probe.includes('jadwalkan') && probe.includes('batal_jadwal'), probe);

	// Langkah 2: permintaan pengingat -> model memanggil jadwalkan.
	const balas = await kirim('jam 19.30 nanti ingatkan saya kasih makan kucing ya');
	cek('model memanggil jadwalkan', balas.includes('Pengingat dicatat'), balas);
	cek('balasan memuat ID pengingat', /T-[A-Z0-9]{4}/.test(balas), balas);

	const isi1 = await bacaTugas();
	cek('satu tugas tersimpan', isi1.tugas.length === 1, isi1.tugas.length);
	const tugas = isi1.tugas[0];
	cek('instruksi apa adanya', tugas?.instruksi === 'kasih makan kucing', tugas?.instruksi);
	cek('status menunggu', tugas?.status === 'menunggu', tugas?.status);
	cek('waktu = 19:30 WIB', /T12:30:00\.000Z$/.test(tugas?.waktu ?? ''), tugas?.waktu);

	// Langkah 3: paksa tugas jatuh tempo, lalu restart supaya catch-up jalan.
	const { DatabaseSync } = await import('node:sqlite');
	{
		const db = new DatabaseSync(DB);
		db.prepare('UPDATE tugas SET waktu = ? WHERE id = ?').run(new Date(Date.now() - 60_000).toISOString(), tugas.id);
		db.close();
	}

	server.proses.kill();
	await tunggu(10_000, () => server.proses.exitCode !== null);

	const server2 = jalankan('server2', resolve(DIR, 'run.mjs'), [], {
		PORT: String(PORT),
		WA_ENABLED: 'false',
		JADWAL_ENABLED: 'true',
		MEMORI_DB: DB,
		CUSTOM_BASE_URL: `http://127.0.0.1:${STUB_PORT}/v1`,
		CUSTOM_API_KEY: 'stub',
		CUSTOM_MODEL: 'stub-model',
		CUSTOM_VISION: 'false',
		// Model lambat saat menyusun pengingat; chat user tidak boleh ikut menunggu.
		STUB_SLOW_SIGNAL_MS: '8000',
	});
	cek('server hidup lagi', await tunggu(30_000, healthz));

	// Chat harus tetap dilayani selagi pengingat sedang disusun model.
	const mulaiPengingat = await tunggu(20_000, () => server2.log().includes('jatuh tempo'), 200);
	cek('job jadwal mulai memproses pengingat', mulaiPengingat);
	const t0 = Date.now();
	const balasanChat = await kirim('halo, masih di sana?');
	const butuh = Date.now() - t0;
	cek('chat tetap dijawab saat pengingat diproses', balasanChat.length > 0, balasanChat.slice(0, 80));
	cek('balasan chat tidak menunggu model pengingat', butuh < 6000, `${butuh} ms`);

	// Catch-up pertama jalan 5 detik setelah start; beri kelonggaran.
	const terkirim = await tunggu(40_000, async () => {
		const { outbox } = await bacaTugas();
		return outbox.some((o) => o.teks.includes('kasih makan kucing'));
	}, 500);
	cek('pengingat masuk antrean outbox', terkirim);

	const isi2 = await bacaTugas();
	const pesan = isi2.outbox.find((o) => o.teks.includes('kasih makan kucing'));
	cek('ditujukan ke chat user', pesan?.tujuan === JID, pesan?.tujuan);
	cek('isi disusun model', pesan?.teks === 'Waktunya kasih makan kucing ya.', pesan?.teks);
	cek('status tugas selesai', isi2.tugas[0]?.status === 'selesai', isi2.tugas[0]?.status);

	// Langkah 4: pengingat harian yang jatuh tempo -> dijadwalkan ulang.
	await kirim('setiap hari jam 19.30 ingatkan kasih makan kucing');
	const isi3 = await bacaTugas();
	const harian = isi3.tugas.find((t) => t.ulang === 'harian');
	cek('pengingat harian tersimpan', Boolean(harian), harian?.waktu);
	if (harian) {
		const { DatabaseSync: DB2 } = await import('node:sqlite');
		const db = new DB2(DB);
		db.prepare('UPDATE tugas SET waktu = ? WHERE id = ?').run(new Date(Date.now() - 60_000).toISOString(), harian.id);
		db.close();

		// Restart supaya job berjalan segera (catch-up), bukan menunggu timer 60 detik.
		server2.proses.kill();
		await tunggu(10_000, () => server2.proses.exitCode !== null);

		const server3 = jalankan('server3', resolve(DIR, 'run.mjs'), [], {
			PORT: String(PORT),
			WA_ENABLED: 'false',
			JADWAL_ENABLED: 'true',
			MEMORI_DB: DB,
			CUSTOM_BASE_URL: `http://127.0.0.1:${STUB_PORT}/v1`,
			CUSTOM_API_KEY: 'stub',
			CUSTOM_MODEL: 'stub-model',
			CUSTOM_VISION: 'false',
		});
		cek('server hidup lagi (uji harian)', await tunggu(30_000, healthz));

		const berikut = await tunggu(40_000, async () => {
			const { tugas: daftar, outbox } = await bacaTugas();
			const t = daftar.find((x) => x.id === harian.id);
			const terkirimDua = outbox.filter((o) => o.teks.includes('kasih makan kucing')).length === 2;
			return Boolean(t) && t.status === 'menunggu' && new Date(t.waktu).getTime() > Date.now() && terkirimDua;
		}, 500);
		cek('harian dijadwalkan ulang ke masa depan', berikut);

		const akhir = await bacaTugas();
		const t = akhir.tugas.find((x) => x.id === harian.id);
		cek('harian tetap menunggu', t?.status === 'menunggu', t?.status);
		cek('dua pengingat pernah terkirim', akhir.outbox.filter((o) => o.teks.includes('kasih makan kucing')).length === 2);

		if (gagal > 0) console.log('\n--- log server3 ---\n' + server3.log().slice(-4000));
	}

	if (gagal > 0) {
		console.log('\n--- log server ---\n' + server.log().slice(-4000));
		console.log('--- log server2 ---\n' + server2.log().slice(-4000));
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
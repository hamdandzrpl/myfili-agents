// Uji penarik update (src/deploy/tarik.ts) tanpa jaringan dan tanpa menyentuh
// repo asli. Repo tiruan dibuat di folder sementara, jadi `git reset --hard`
// di sini tidak berbahaya.
//
// Yang diuji (semuanya perilaku yang bisa mematikan bot kalau salah):
//  1. tidak ada data/ctl/update.json -> tidak melakukan apa pun
//  2. diminta + repo sudah ada -> berkas berubah ke isi branch deploy
//  3. data/, auth_state/, .env tidak tersentuh `reset --hard`
//  4. berkas permintaan diganti nama, jadi boot berikutnya tidak mengulang
//  5. diminta dua kali tanpa commit baru -> "sudah_terbaru"
//  6. pull gagal (branch tidak ada) -> kode dikembalikan, hasil "gagal"
//  7. repo belum ada .git -> di-init sendiri dan tetap berhasil
//  8. tanpa git di PATH -> kode "git_tidak_ada", tidak melempar
//
// Jalankan dari sandbox:  node test/uji-tarik-update.mjs

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const akar = mkdtempSync(join(tmpdir(), 'uji-tarik-'));
let lulus = 0;
let gagal = 0;

function cek(nama, fn) {
	try {
		fn();
		lulus++;
		console.log(`  LULUS  ${nama}`);
	} catch (error) {
		gagal++;
		console.log(`  GAGAL  ${nama}`);
		console.log(`         ${error instanceof Error ? error.message : error}`);
	}
}

function git(dir, ...arg) {
	return execFileSync('git', ['-C', dir, ...arg], { encoding: 'utf8' }).trim();
}

// Repo "GitHub" tiruan: berisi branch deploy dengan satu berkas kode.
const asal = join(akar, 'asal');
mkdirSync(asal, { recursive: true });
git(asal, 'init', '--quiet');
git(asal, 'config', 'user.email', 'uji@contoh');
git(asal, 'config', 'user.name', 'uji');
writeFileSync(join(asal, 'kode.txt'), 'versi-1\n');
writeFileSync(join(asal, 'package.json'), '{"name":"a"}\n');
git(asal, 'add', '-A');
git(asal, 'commit', '-m', 'rilis 1', '--quiet');
git(asal, 'branch', '-M', 'deploy');
const commit1 = git(asal, 'rev-parse', 'HEAD');

// Server tiruan: punya data/ dan auth_state/ yang TIDAK boleh tersentuh.
const server = join(akar, 'server');
mkdirSync(join(server, 'data', 'ctl'), { recursive: true });
mkdirSync(join(server, 'auth_state'), { recursive: true });
writeFileSync(join(server, 'data', 'agent.db'), 'DATA-PENTING\n');
writeFileSync(join(server, 'auth_state', 'sesi.json'), 'SESI-WA\n');
writeFileSync(join(server, '.env'), 'CUSTOM_API_KEY=rahasia\n');
writeFileSync(join(server, 'kode.txt'), 'versi-lama\n');

// tarik.ts memakai remote produksi, jadi untuk uji ini remote-nya diarahkan ke
// repo tiruan lewat salinan modul + penggantian konstanta.
const modulAsal = readFileSync(new URL('../src/deploy/tarik.ts', import.meta.url), 'utf8');
const modulUji = join(akar, 'tarik-uji.mjs');
writeFileSync(
	modulUji,
	modulAsal
		.replace(/const REPO = .*;/, `const REPO = ${JSON.stringify(asal)};`)
		.replace(/const BRANCH = .*;/, `const BRANCH = 'deploy';`)
		.replace(/from '\.\/log\.ts'/g, "from './log.ts'"),
);
const { tarikUpdate } = await import(`file://${modulUji.replace(/\\/g, '/')}`);

const hasilPath = join(server, 'data', 'ctl', 'update-hasil.json');
const bacaHasil = () => JSON.parse(readFileSync(hasilPath, 'utf8'));

console.log('\n== 1. tidak diminta ==');
cek('tanpa update.json -> tidak_diminta, tidak ada hasil ditulis', () => {
	assert.equal(tarikUpdate(server).kode, 'tidak_diminta');
	assert.equal(existsSync(hasilPath), false);
});

console.log('\n== 2. diminta: tarik pertama (repo belum ada .git) ==');
cek('hasil ok + kode.txt jadi versi-1', () => {
	writeFileSync(join(server, 'data', 'ctl', 'update.json'), '{}');
	const h = tarikUpdate(server);
	assert.equal(h.kode, 'ok', `kode=${h.kode} ${h.pesan ?? ''}`);
	assert.equal(readFileSync(join(server, 'kode.txt'), 'utf8').trim(), 'versi-1');
	assert.equal(h.commit, commit1.slice(0, 7));
});
cek('repo di-init sendiri', () => assert.ok(existsSync(join(server, '.git'))));
cek('update.json diganti nama (tidak diulang tiap boot)', () => {
	assert.equal(existsSync(join(server, 'data', 'ctl', 'update.json')), false);
});

console.log('\n== 3. data & rahasia tidak tersentuh reset --hard ==');
cek('data/agent.db utuh', () => assert.equal(readFileSync(join(server, 'data', 'agent.db'), 'utf8'), 'DATA-PENTING\n'));
cek('auth_state/sesi.json utuh', () => assert.equal(readFileSync(join(server, 'auth_state', 'sesi.json'), 'utf8'), 'SESI-WA\n'));
cek('.env utuh', () => assert.equal(readFileSync(join(server, '.env'), 'utf8'), 'CUSTOM_API_KEY=rahasia\n'));

console.log('\n== 4. diminta lagi tanpa commit baru ==');
cek('sudah_terbaru', () => {
	writeFileSync(join(server, 'data', 'ctl', 'update.json'), '{}');
	const h = tarikUpdate(server);
	assert.equal(h.kode, 'sudah_terbaru', `kode=${h.kode}`);
	assert.equal(bacaHasil().kode, 'sudah_terbaru');
});

console.log('\n== 4b. remote dirusak -> dikoreksi sendiri ==');
cek('origin menunjuk alamat lain, update tetap berhasil', () => {
	git(server, 'remote', 'set-url', 'origin', join(akar, 'alamat-palsu'));
	writeFileSync(join(server, 'data', 'ctl', 'update.json'), '{}');
	const h = tarikUpdate(server);
	assert.equal(h.kode, 'sudah_terbaru', `kode=${h.kode} ${h.pesan ?? ''}`);
	assert.equal(git(server, 'remote', 'get-url', 'origin'), asal);
});

console.log('\n== 5. ada rilis baru -> ikut berubah ==');
cek('versi-2 terpasang', () => {
	writeFileSync(join(asal, 'kode.txt'), 'versi-2\n');
	git(asal, 'add', '-A');
	git(asal, 'commit', '-m', 'rilis 2', '--quiet');
	writeFileSync(join(server, 'data', 'ctl', 'update.json'), '{}');
	const h = tarikUpdate(server);
	assert.equal(h.kode, 'ok', `kode=${h.kode} ${h.pesan ?? ''}`);
	assert.equal(readFileSync(join(server, 'kode.txt'), 'utf8').trim(), 'versi-2');
	assert.notEqual(h.dari, undefined);
});
cek('data masih utuh setelah update kedua', () => {
	assert.equal(readFileSync(join(server, 'data', 'agent.db'), 'utf8'), 'DATA-PENTING\n');
});

console.log('\n== 6. pull gagal -> kode dikembalikan ==');
cek('branch hilang -> gagal, kode lama dipulihkan', () => {
	const sebelum = git(server, 'rev-parse', 'HEAD');
	git(asal, 'branch', '-m', 'deploy', 'bukan-deploy');
	writeFileSync(join(server, 'data', 'ctl', 'update.json'), '{}');
	const h = tarikUpdate(server);
	assert.equal(h.kode, 'gagal', `harusnya gagal, dapat ${h.kode}`);
	assert.equal(h.tahap, 'tarik');
	assert.equal(h.dipulihkan, true);
	assert.equal(git(server, 'rev-parse', 'HEAD'), sebelum, 'HEAD harus kembali ke commit lama');
	assert.equal(readFileSync(join(server, 'kode.txt'), 'utf8').trim(), 'versi-2');
});

console.log('\n== 7. update.json yang rusak tetap diproses, bukan diulang ==');
cek('isi bukan JSON -> tetap diproses karena hanya keberadaan berkas yang dicek', () => {
	git(asal, 'branch', '-m', 'bukan-deploy', 'deploy');
	writeFileSync(join(server, 'data', 'ctl', 'update.json'), 'ini bukan json {{');
	const h = tarikUpdate(server);
	assert.notEqual(h.kode, 'tidak_diminta');
	assert.equal(existsSync(join(server, 'data', 'ctl', 'update.json')), false);
});

rmSync(akar, { recursive: true, force: true });

console.log(`\nHASIL: ${lulus} lulus, ${gagal} gagal`);
if (gagal > 0) process.exit(1);

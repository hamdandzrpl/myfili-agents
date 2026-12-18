// Penarik update dari branch `deploy` di GitHub — HANYA saat diminta.
//
// Kenapa begini, bukan `git pull` tiap boot:
//   Egg panel tidak bisa mengubah startup command (terkunci), jadi baris
//   `git pull` bawaan egg tidak bisa dipakai. Dan menambah pull otomatis tiap
//   boot berbahaya: satu rilis buruk akan mematikan bot klien, sementara bot
//   tidak bisa memperbaiki dirinya karena kodenya yang rusak.
//
// Cara meminta update (lewat File Manager panel, tanpa console):
//   1. Buat berkas  data/ctl/update.json  isinya bebas: {}
//   2. Restart server dari panel.
//   3. Boot berikutnya menarik branch `deploy`, lalu menghapus berkas itu.
//      Kalau berhasil, boot LANJUT memakai kode baru (tidak perlu restart dua kali).
//   4. Hasilnya dicatat di console + ditulis ke data/ctl/update-hasil.json.
//
// Kenapa aman:
//   - Berkas permintaan DIGANTI NAMA lebih dulu, jadi kalau pull gagal server
//     tidak mencoba berulang tiap boot.
//   - `data/`, `auth_state/`, `.env`, `logs/`, `node_modules/` tidak pernah masuk
//     branch deploy, jadi `reset --hard` tidak menyentuhnya. Tidak ada `git clean`.
//   - Commit lama disimpan; kalau pull gagal, kode dikembalikan ke commit itu,
//     jadi server tidak pernah tertinggal dalam keadaan setengah tertarik.
//   - Hanya repo publik: tidak ada token yang disimpan di server.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REPO = 'https://github.com/hamdandzrpl/myfili-agents.git';
const BRANCH = 'deploy';

function ctl(akar) {
	return join(resolve(akar), 'data', 'ctl');
}

function tulis(jalur, isi) {
	mkdirSync(join(jalur, '..'), { recursive: true });
	writeFileSync(jalur, JSON.stringify(isi, null, 2), 'utf8');
}

function git(akar, argumen, opsi = {}) {
	return execFileSync('git', ['-C', resolve(akar), ...argumen], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe'],
		timeout: opsi.timeoutMs ?? 120_000,
		// Jangan pernah membuka prompt kredensial: repo ini publik, dan prompt
		// akan menggantung sampai batas waktu lalu mematikan bot.
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
	}).trim();
}

function adaGit() {
	try {
		execFileSync('git', ['--version'], { stdio: 'ignore' });
		return true;
	} catch {
		return false;
	}
}

function siapkanRepo(akar) {
	if (!existsSync(join(resolve(akar), '.git'))) {
		git(akar, ['init', '--quiet']);
		git(akar, ['remote', 'add', 'origin', REPO]);
		// Baris ini hanya berjalan sekali. Tidak ada yang dihapus: `reset --hard`
		// hanya menyentuh berkas yang dilacak, dan data/ tidak pernah dilacak.
		return 'baru';
	}

	// Repo bisa sudah ada dari rilis sebelumnya. Pastikan remote menunjuk alamat
	// yang benar: kalau `origin` hilang atau berbeda (mis. repo dipindah), fetch
	// akan gagal dan update tertahan tanpa sebab yang jelas.
	let alamat;
	try {
		alamat = git(akar, ['remote', 'get-url', 'origin']);
	} catch {
		alamat = undefined;
	}
	if (!alamat) {
		git(akar, ['remote', 'add', 'origin', REPO]);
		return 'remote_ditambah';
	}
	if (alamat !== REPO) {
		git(akar, ['remote', 'set-url', 'origin', REPO]);
		return 'remote_dikoreksi';
	}
	return 'ada';
}

export function tarikUpdate(akar = process.cwd()) {
	const folder = ctl(akar);
	const diminta = join(folder, 'update.json');
	const hasil = join(folder, 'update-hasil.json');

	if (!existsSync(diminta)) return { kode: 'tidak_diminta' };

	// Ganti nama SEBELUM mencoba: kalau gagal, boot berikutnya tidak mengulang
	// percobaan yang sama terus-menerus.
	const diproses = join(folder, `update.diproses-${Date.now()}.json`);
	renameSync(diminta, diproses);

	const mulai = new Date().toISOString();
	const selesai = (kode, tambahan = {}) => {
		const isi = { kode, mulai, selesai: new Date().toISOString(), ...tambahan };
		try {
			tulis(hasil, isi);
		} catch {
			// Gagal menulis hasil tidak boleh mematikan boot.
		}
		return isi;
	};

	if (!adaGit()) {
		return selesai('git_tidak_ada', {
			pesan: 'perintah git tidak ada di image server; update tidak bisa jalan',
		});
	}

	let sebelum;
	try {
		sebelum = existsSync(join(resolve(akar), '.git')) ? git(akar, ['rev-parse', 'HEAD']) : undefined;
	} catch {
		sebelum = undefined;
	}

	let statusRepo;
	try {
		statusRepo = siapkanRepo(akar);
	} catch (error) {
		return selesai('gagal', {
			tahap: 'siapkan',
			pesan: error instanceof Error ? error.message : String(error),
		});
	}

	try {
		git(akar, ['fetch', '--depth', '1', 'origin', BRANCH]);
		const tujuan = git(akar, ['rev-parse', 'FETCH_HEAD']);
		git(akar, ['reset', '--hard', 'FETCH_HEAD']);
		const sekarang = git(akar, ['rev-parse', 'HEAD']);

		if (sebelum && sebelum === sekarang) {
			return selesai('sudah_terbaru', { commit: sekarang.slice(0, 7), repo: statusRepo });
		}
		return selesai(
			'ok',
			{
				commit: sekarang.slice(0, 7),
				dari: sebelum ? sebelum.slice(0, 7) : '(belum ada)',
				repo: statusRepo,
				tujuan: tujuan.slice(0, 7),
			},
		);
	} catch (error) {
		// Kembalikan ke commit lama supaya server tidak tertinggal setengah jalan.
		let dipulihkan = false;
		if (sebelum) {
			try {
				git(akar, ['reset', '--hard', sebelum]);
				dipulihkan = true;
			} catch {
				dipulihkan = false;
			}
		}
		return selesai('gagal', {
			tahap: 'tarik',
			pesan: error instanceof Error ? error.message : String(error),
			dipulihkan,
		});
	}
}

// Dipanggil boot.mjs. Tidak pernah melempar: kegagalan update tidak boleh
// membuat bot mati. Bot tetap jalan dengan kode yang sudah ada di disk.
export function tarikUpdateAman(akar = process.cwd()) {
	try {
		const hasil = tarikUpdate(akar);
		if (hasil.kode === 'tidak_diminta') return hasil;
		if (hasil.kode === 'ok') {
			console.log(`[update] kode diperbarui: ${hasil.dari} -> ${hasil.commit} (branch ${BRANCH})`);
			console.log('[update] boot lanjut memakai kode baru; boot.mjs sendiri baru berlaku pada restart berikutnya');
		} else if (hasil.kode === 'sudah_terbaru') {
			console.log(`[update] sudah versi terbaru (${hasil.commit}); tidak ada yang diubah`);
		} else {
			console.log(`[update] GAGAL (${hasil.kode}${hasil.tahap ? `/${hasil.tahap}` : ''}): ${hasil.pesan ?? ''}`);
			if (hasil.dipulihkan) console.log('[update] kode dikembalikan ke versi sebelumnya; bot jalan seperti biasa');
			if (hasil.kode === 'git_tidak_ada') {
				console.log('[update] pakai image yolks nodejs yang menyertakan git, atau upload ulang lewat File Manager');
			}
		}
		return hasil;
	} catch (error) {
		console.log('[update] gagal tak terduga:', error instanceof Error ? error.message : error);
		return { kode: 'gagal', pesan: String(error) };
	}
}

export { BRANCH as BRANCH_DEPLOY, REPO as REPO_DEPLOY };

// Reset keras saat boot. Dipanggil boot.mjs SEBELUM dist/server.mjs, karena
// folder data/ dipegang database yang sedang terbuka kalau dilakukan saat hidup.
//
// Hanya membaca data/ctl/reset-diminta.json (ditulis src/backup/reset.ts) lalu:
//   1. rename data/ -> data.sampah-<stamp>/
//   2. buat data/ baru yang kosong
//   3. catat batas laju 24 jam + laporan reset
// auth_state/ TIDAK PERNAH disentuh.
//
// Folder sampah di SAMPING data/, bukan data/.sampah-*: rename folder ke
// subdirektori dirinya sendiri ditolak OS (EINVAL). Sama seperti pemulihan.
//
// File .mjs biasa karena berjalan sebelum hasil build Flue.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

function log(pesan) {
	console.log(`[reset] ${pesan}`);
}

export function jalankanResetBoot(akar = process.cwd()) {
	const a = resolve(akar);
	const data = join(a, 'data');
	const ctl = join(data, 'ctl');
	const permintaan = join(ctl, 'reset-diminta.json');
	if (!existsSync(permintaan)) return { dijalankan: false };

	let isi;
	try {
		isi = JSON.parse(readFileSync(permintaan, 'utf8'));
	} catch (error) {
		log(`reset-diminta.json rusak, diabaikan: ${error instanceof Error ? error.message : error}`);
		return { dijalankan: false, alasan: 'permintaan_rusak' };
	}

	const stamp = String(isi.stamp ?? '');
	if (!/^\d{8}-\d{6}$/.test(stamp)) {
		log(`stamp tidak sah: ${stamp}; reset dibatalkan`);
		return { dijalankan: false, alasan: 'stamp_tidak_sah' };
	}
	if (!existsSync(data)) {
		log('folder data/ tidak ada; reset dibatalkan');
		return { dijalankan: false, alasan: 'data_tidak_ada' };
	}

	const sampah = join(a, `data.sampah-${stamp}`);
	if (existsSync(sampah)) {
		log(`folder sampah sudah ada: ${sampah}; reset dibatalkan`);
		return { dijalankan: false, alasan: 'sampah_sudah_ada' };
	}

	try {
		renameSync(data, sampah);
	} catch (error) {
		log(`gagal memindah data/: ${error instanceof Error ? error.message : error}`);
		return { dijalankan: false, alasan: 'rename_gagal' };
	}

	// data/ baru kosong + catatan kendali.
	mkdirSync(join(data, 'ctl'), { recursive: true });
	// Penanda jangan-pulih: reset yang disengaja tidak boleh dibatalkan sendiri
	// oleh pemulihan otomatis Sheets saat boot berikutnya. Ditulis di sini
	// (bukan di siapkanReset) karena penanda yang ditulis sebelum boot ikut
	// pindah bersama data/ lama ke data.sampah-<stamp>/.
	writeFileSync(
		join(data, 'ctl', 'jangan-pulih.json'),
		JSON.stringify(
			{ waktu: new Date().toISOString(), sebab: 'reset_data', stamp, oleh: isi.oleh ?? '' },
			null,
			2,
		),
		'utf8',
	);

	writeFileSync(
		join(data, 'ctl', 'reset-terakhir.json'),
		JSON.stringify(
			{ waktu: isi.dibuat ?? new Date().toISOString(), oleh: isi.oleh ?? '', paket: isi.paket ?? '' },
			null,
			2,
		),
		'utf8',
	);
	const laporan = {
		ok: true,
		stamp,
		sebelum: `data.sampah-${stamp}`,
		paket: isi.paket ?? '',
		sha256: isi.sha256 ?? '',
		auth_state_disentuh: false,
		selesai: new Date().toISOString(),
	};
	writeFileSync(join(data, 'ctl', 'reset-laporan.json'), JSON.stringify(laporan, null, 2), 'utf8');

	log(`selesai; data lama di data.sampah-${stamp}/ (auth_state tidak disentuh)`);
	return { dijalankan: true, stamp, sampah, laporan };
}

// Dipakai boot.mjs; diimpor sebagai modul supaya uji bisa memanggilnya di
// folder sementara.
export function bacaLaporanReset(akar = process.cwd()) {
	const jalur = join(resolve(akar), 'data', 'ctl', 'reset-laporan.json');
	if (!existsSync(jalur)) return undefined;
	try {
		return JSON.parse(readFileSync(jalur, 'utf8'));
	} catch {
		return undefined;
	}
}

export function dirCtl(akar = process.cwd()) {
	return join(resolve(akar), 'data', 'ctl');
}

export { dirname };

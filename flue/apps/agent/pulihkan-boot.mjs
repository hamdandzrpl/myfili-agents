// Pemulihan saat boot. Dipanggil boot.mjs SEBELUM import('./dist/server.mjs')
// karena database runtime Flue (data/agents/) dipegang runtime itu sendiri:
// menimpa DB yang terbuka = korupsi.
//
// Tidak ada data/restore/rencana.json -> langsung selesai, nol biaya.
// Kalau ada: tukar seluruh isi data/ dengan isi staging, all-or-nothing.
// Gagal di tengah -> folder lama dikembalikan apa adanya.
//
// Catatan: folder lama disimpan sebagai `data.sebelum-pulih-<stamp>/` DI
// SAMPING data/, bukan di dalamnya. Rename ke subdirektori sendiri ditolak OS
// (EINVAL di Windows dan Linux), jadi rencana awal `data/.sebelum-pulih-*`
// tidak mungkin dijalankan.
//
// File ini .mjs biasa karena berjalan sebelum hasil build Flue.

import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

function log(pesan) {
	console.log(`[pulih] ${pesan}`);
}

function daftar(dir) {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true });
}

function salinPohon(sumber, tujuan) {
	if (!existsSync(sumber)) return;
	mkdirSync(tujuan, { recursive: true });
	for (const item of daftar(sumber)) {
		const dari = join(sumber, item.name);
		const ke = join(tujuan, item.name);
		if (item.isDirectory()) salinPohon(dari, ke);
		else if (item.isFile()) {
			mkdirSync(dirname(ke), { recursive: true });
			copyFileSync(dari, ke);
		}
	}
}

function diDalam(akar, jalur) {
	const a = resolve(akar);
	const j = resolve(jalur);
	return j === a || j.startsWith(a + sep);
}

function utama() {
	const akar = process.cwd();
	const data = join(akar, 'data');
	const akarRestore = join(data, 'restore');
	const rencanaBerkas = join(akarRestore, 'rencana.json');
	if (!existsSync(rencanaBerkas)) {
		// Pemulihan dari Google Sheets memakai penanda sendiri: sheet hanya
		// berisi data, jadi tidak ada auth_state/media yang perlu ditukar.
		pulihkanDariSheets(akar, data);
		return;
	}

	const rencana = JSON.parse(readFileSync(rencanaBerkas, 'utf8'));
	const stamp = String(rencana.stamp ?? '');
	const staging = join(akarRestore, stamp);
	if (!stamp || !diDalam(akarRestore, staging) || !existsSync(staging)) {
		log(`staging "${stamp}" tidak ada; rencana dibuang`);
		rmSync(rencanaBerkas, { force: true });
		return;
	}

	const lama = join(akar, `data.sebelum-pulih-${stamp}`);
	const authLama = join(akar, 'auth_state');
	const authCadangan = join(akar, `auth_state.sebelum-pulih-${stamp}`);
	let sudahPindah = false;

	log(`rencana ditemukan: ${stamp} (mode ${rencana.mode}, auth ${rencana.dengan_auth ? 'ya' : 'tidak'})`);

	// Mode `memori` hanya membawa data/agent.db (+ memori-ringkasan.txt).
	// Menukar SELURUH data/ dengan isi staging akan menghapus pembukuan.db
	// — data yang justru tidak ada di paket memori. Jadi untuk mode ini
	// hanya agent.db yang diganti, sisanya dibiarkan.
	if (rencana.mode === 'memori') {
		pulihkanMemori(akar, data, stamp);
		return;
	}

	try {
		if (existsSync(lama)) throw new Error(`folder cadangan sudah ada: ${lama}`);
		renameSync(data, lama);
		sudahPindah = true;

		// Staging ikut pindah bersama data/; dibaca dari posisi barunya.
		const stagingLama = join(lama, 'restore', stamp);
		mkdirSync(data, { recursive: true });

		const berkasData = [];
		for (const item of daftar(stagingLama)) {
			const dari = join(stagingLama, item.name);
			if (item.isFile()) {
				copyFileSync(dari, join(data, item.name));
				berkasData.push(item.name);
			} else if (item.isDirectory() && item.name !== 'auth_state') {
				salinPohon(dari, join(data, item.name));
				berkasData.push(`${item.name}/`);
			}
		}

		// Kunci enkripsi backup TIDAK ikut di paket (sengaja). Kalau hilang,
		// semua paket lama jadi tidak terbaca; jadi kunci lama dibawa masuk.
		const kunciLama = join(lama, '.backup-key');
		if (existsSync(kunciLama) && !existsSync(join(data, '.backup-key'))) {
			copyFileSync(kunciLama, join(data, '.backup-key'));
		}

		// Riwayat percakapan runtime Flue 3 (data/agents/) TIDAK ikut di paket:
		// isinya satu berkas per percakapan, sedangkan paket membawa agent.db dan
		// pembukuan.db. Karena seluruh data/ ditukar, folder itu ikut pindah ke
		// data.sebelum-pulih-<stamp>/ — tidak hilang, tetapi bot memulai percakapan
		// dari nol sesudah pulih. Ini perilaku yang sama dengan flue.db di Flue 2;
		// yang baru hanya bahwa akibatnya sekarang disebut di log.
		if (existsSync(join(lama, 'agents'))) {
			log('riwayat percakapan (data/agents/) ikut dipindah ke data lama; bot mulai dari percakapan kosong');
		}

		let authDipulihkan = false;
		const stagingAuth = join(stagingLama, 'auth_state');
		if (rencana.dengan_auth && existsSync(stagingAuth)) {
			if (existsSync(authLama)) {
				if (existsSync(authCadangan)) throw new Error(`cadangan auth sudah ada: ${authCadangan}`);
				renameSync(authLama, authCadangan);
			}
			salinPohon(stagingAuth, authLama);
			authDipulihkan = true;
		}

		// Laporan dibaca app sekali setelah hidup; rencana dihapus supaya tidak
		// dijalankan dua kali saat boot berikutnya.
		mkdirSync(akarRestore, { recursive: true });
		writeFileSync(
			join(akarRestore, 'laporan.json'),
			JSON.stringify(
				{
					ok: true,
					stamp,
					mode: rencana.mode,
					dengan_auth: Boolean(rencana.dengan_auth),
					auth_dipulihkan: authDipulihkan,
					berkas: berkasData,
					sebelum: `data.sebelum-pulih-${stamp}`,
					selesai: new Date().toISOString(),
				},
				null,
				2,
			),
			'utf8',
		);
		rmSync(rencanaBerkas, { force: true });
		rmSync(stagingLama, { recursive: true, force: true });

		log(`selesai; data lama disimpan di data.sebelum-pulih-${stamp}/`);
	} catch (error) {
		log(`GAGAL: ${error instanceof Error ? error.message : error}`);
		// All-or-nothing: buang data baru, kembalikan folder lama.
		try {
			if (sudahPindah && existsSync(lama)) {
				if (existsSync(authCadangan) && !existsSync(authLama)) renameSync(authCadangan, authLama);
				rmSync(data, { recursive: true, force: true });
				renameSync(lama, data);
				log('data lama dikembalikan utuh');
			}
		} catch (balik) {
			log(`pengembalian gagal: ${balik instanceof Error ? balik.message : balik}`);
		}
	}
}

// Pemulihan mode `memori`: hanya agent.db yang ditukar.
//
// Paket memori sengaja TIDAK memuat pembukuan.db (pembukuan ada di Google
// Sheets). Kalau di sini seluruh data/
// ditukar seperti mode lain, database itu ikut hilang — padahal paketnya
// tidak membawanya. Jadi:
//   1. data/restore/<stamp>/agent.db disalin ke posisi sementara,
//   2. agent.db lama (beserta -wal/-shm) dipindah ke samping sebagai cadangan,
//   3. salinan baru dipasang.
// Gagal di tengah -> yang lama dikembalikan, persis seperti mode lain.
function pulihkanMemori(akar, data, stamp) {
	const akarRestore = join(data, 'restore');
	const rencanaBerkas = join(akarRestore, 'rencana.json');
	const staging = join(akarRestore, stamp);
	const sumber = join(staging, 'agent.db');
	if (!existsSync(sumber)) {
		log(`agent.db tidak ada di staging "${stamp}"; rencana dibuang`);
		rmSync(rencanaBerkas, { force: true });
		return;
	}

	const target = join(data, 'agent.db');
	const cadangan = join(akar, `agent.sebelum-pulih-${stamp}.db`);
	const sementara = join(staging, 'agent.db.baru');

	try {
		if (existsSync(cadangan)) throw new Error(`cadangan sudah ada: ${cadangan}`);
		copyFileSync(sumber, sementara);

		for (const akhiran of ['', '-wal', '-shm']) {
			const dari = target + akhiran;
			if (!existsSync(dari)) continue;
			renameSync(dari, cadangan + akhiran);
		}
		copyFileSync(sementara, target);
		rmSync(sementara, { force: true });

		writeFileSync(
			join(akarRestore, 'laporan.json'),
			JSON.stringify(
				{
					ok: true,
					stamp,
					mode: 'memori',
					dengan_auth: false,
					auth_dipulihkan: false,
					berkas: ['agent.db'],
					sebelum: `agent.sebelum-pulih-${stamp}.db`,
					selesai: new Date().toISOString(),
				},
				null,
				2,
			),
			'utf8',
		);
		rmSync(rencanaBerkas, { force: true });
		rmSync(staging, { recursive: true, force: true });

		log(`selesai (memori); agent.db lama disimpan di agent.sebelum-pulih-${stamp}.db`);
	} catch (error) {
		log(`GAGAL: ${error instanceof Error ? error.message : error}`);
		try {
			rmSync(sementara, { force: true });
			if (existsSync(cadangan)) {
				for (const akhiran of ['', '-wal', '-shm']) {
					rmSync(target + akhiran, { force: true });
					if (existsSync(cadangan + akhiran)) renameSync(cadangan + akhiran, target + akhiran);
				}
				log('agent.db lama dikembalikan utuh');
			}
		} catch (balik) {
			log(`pengembalian gagal: ${balik instanceof Error ? balik.message : balik}`);
		}
	}
}

// Pemulihan dari Google Sheets. Penandanya data/restore-sheets/rencana.json,
// ditulis sheets/pulihkan.ts setelah database baru dibangun DAN sidiknya cocok.
// Berkasnya sudah jadi di data/restore-sheets/<stamp>/pembukuan.db; di sini
// hanya menukar: data/pembukuan.db lama dipindah ke samping, yang baru dipasang.
//
// Catatan: jalur di sini sengaja selalu `data/`, sama seperti pemulihan .abk
// yang menukar seluruh folder `data/`. `BUKU_DB` hanya alat uji; di server
// nilainya kosong, jadi `data/pembukuan.db` memang database yang dipakai.
function pulihkanDariSheets(akar, data) {
	const akarSheet = join(data, 'restore-sheets');
	const rencanaBerkas = join(akarSheet, 'rencana.json');
	if (!existsSync(rencanaBerkas)) return;

	let rencana;
	try {
		rencana = JSON.parse(readFileSync(rencanaBerkas, 'utf8'));
	} catch (error) {
		log(`rencana sheets rusak, dibuang: ${error instanceof Error ? error.message : error}`);
		rmSync(rencanaBerkas, { force: true });
		return;
	}

	const stamp = String(rencana.stamp ?? '');
	const staging = join(akarSheet, stamp, 'pembukuan.db');
	if (!stamp || !diDalam(akarSheet, staging) || !existsSync(staging)) {
		log(`database sheets "${stamp}" tidak ada; rencana dibuang`);
		rmSync(rencanaBerkas, { force: true });
		return;
	}

	const target = join(data, 'pembukuan.db');
	const cadangan = join(akar, `pembukuan.sebelum-pulih-${stamp}.db`);

	log(`rencana sheets ditemukan: ${stamp} (${rencana.per_tabel?.length ?? 0} tabel, buku ${
		(rencana.usaha_ids ?? [rencana.usaha_id]).join(', ')
	})`);

	try {
		if (existsSync(cadangan)) throw new Error(`cadangan sudah ada: ${cadangan}`);
		// WAL/SHM database lama harus ikut dipindah, kalau tidak SQLite bisa
		// membaca campuran data lama dan baru.
		for (const akhiran of ['', '-wal', '-shm']) {
			const dari = target + akhiran;
			if (!existsSync(dari)) continue;
			renameSync(dari, cadangan + akhiran);
		}
		copyFileSync(staging, target);

		writeFileSync(
			join(akarSheet, 'laporan.json'),
			JSON.stringify(
				{
					ok: true,
					stamp,
					sumber: 'google-sheets',
					usaha_id: rencana.usaha_id ?? null,
					usaha_ids: rencana.usaha_ids ?? (rencana.usaha_id ? [rencana.usaha_id] : []),
					per_tabel: rencana.per_tabel ?? [],
					sidik: rencana.sidik ?? null,
					dibuang: rencana.dibuang ?? [],
					sebelum: `pembukuan.sebelum-pulih-${stamp}.db`,
					selesai: new Date().toISOString(),
				},
				null,
				2,
			),
			'utf8',
		);
		rmSync(rencanaBerkas, { force: true });
		rmSync(join(akarSheet, stamp), { recursive: true, force: true });

		log(`selesai; database lama disimpan di pembukuan.sebelum-pulih-${stamp}.db`);
	} catch (error) {
		log(`GAGAL: ${error instanceof Error ? error.message : error}`);
		try {
			// All-or-nothing: kalau yang baru sudah terpasang, kembalikan yang lama
			// beserta -wal/-shm-nya, supaya SQLite tidak membaca campuran.
			if (existsSync(cadangan)) {
				for (const akhiran of ['', '-wal', '-shm']) {
					rmSync(target + akhiran, { force: true });
					if (existsSync(cadangan + akhiran)) renameSync(cadangan + akhiran, target + akhiran);
				}
				log('database lama dikembalikan utuh');
			}
		} catch (balik) {
			log(`pengembalian gagal: ${balik instanceof Error ? balik.message : balik}`);
		}
	}
}

try {
	utama();
} catch (error) {
	// Kegagalan pemulihan tidak boleh mematikan server.
	console.error('[pulih] galat tak terduga:', error instanceof Error ? error.message : error);
}

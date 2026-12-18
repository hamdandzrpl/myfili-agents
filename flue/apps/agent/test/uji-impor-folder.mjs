// Uji impor paket .abk lewat folder data/import/ (Tingkat A + B).
// Jalankan dari sandbox/: node test/uji-impor-folder.mjs
//
// Yang dibuktikan:
//   1. Nama salah, kepala bukan BKP1, dan >20 MB ditolak -> dipindah ke
//      data/import/ditolak/ beserta alasannya, TIDAK dihapus.
//   2. .abk biasa hanya dipindah ke data/backup/, data aplikasi tidak berubah.
//   3. Nama yang sudah ada tidak tertimpa (akhiran -2).
//   4. .abk.pulihkan memicu pemulihan: paket lengkap pengaman dibuat lebih dulu,
//      staging disiapkan, lalu pulihkan-boot benar-benar menukar data.
//   5. Paket pengaman gagal (BACKUP_PASSPHRASE kosong) -> batal, data utuh.
//
// Tidak memakai jaringan. Semua state ada di data/uji-impor-folder/.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const APP = resolve(import.meta.dirname, '..');
const AKAR = resolve(APP, 'data', 'uji-impor-folder');
const KERJA = resolve(AKAR, 'kerja');
const DATA = resolve(KERJA, 'data');
const IMPORT = resolve(DATA, 'import');
const BACKUP = resolve(DATA, 'backup');
const DITOLAK = resolve(IMPORT, 'ditolak');

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(IMPORT, { recursive: true });
mkdirSync(BACKUP, { recursive: true });

// Modul memakai process.cwd() untuk akar data. Uji berpindah ke folder kerja
// supaya data/ asli tidak tersentuh.
process.chdir(KERJA);
process.env.MEMORI_DB = resolve(DATA, 'agent.db');
process.env.BUKU_DB = resolve(DATA, 'pembukuan.db');
process.env.BACKUP_PASSPHRASE = 'frasa-impor-folder';

function buatDb(jalur, tabel) {
	mkdirSync(resolve(jalur, '..'), { recursive: true });
	for (const akhiran of ['', '-wal', '-shm']) rmSync(jalur + akhiran, { force: true });
	const db = new DatabaseSync(jalur);
	db.exec('PRAGMA journal_mode = WAL;');
	for (const [nama, isi] of Object.entries(tabel)) {
		db.exec(`CREATE TABLE ${nama} (x INTEGER);`);
		for (let i = 0; i < isi; i += 1) db.exec(`INSERT INTO ${nama} VALUES (${i});`);
	}
	db.close();
}

function hitung(jalur, tabel) {
	const db = new DatabaseSync(jalur, { readOnly: true });
	try {
		return Number(db.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get()?.n ?? -1);
	} finally {
		db.close();
	}
}

function namaImport() {
	if (!existsSync(IMPORT)) return [];
	return readdirSync(IMPORT).filter((n) => n !== 'ditolak');
}

// Data aplikasi "sekarang".
buatDb(resolve(DATA, 'agent.db'), { profil: 5, arsip: 9, outbox: 2, tugas: 1, job: 3 });
buatDb(resolve(DATA, 'pembukuan.db'), { usaha: 1, akun: 6, jurnal: 12, jurnal_baris: 30, pengguna: 2 });
// Flue 3: percakapan disimpan per berkas di data/agents/, bukan flue.db.

const { imporFolder } = await import('../src/backup/impor-folder.ts');
const { buatPaket } = await import('../src/backup/paket.ts');

// Paket sah untuk uji validasi.
const DIR_SUMBER = resolve(AKAR, 'sumber');
buatDb(resolve(DIR_SUMBER, 'agent.db'), { profil: 7, arsip: 1, outbox: 0, tugas: 0, job: 1 });
buatDb(resolve(DIR_SUMBER, 'pembukuan.db'), { usaha: 1, akun: 6, jurnal: 3, jurnal_baris: 8, pengguna: 1 });
const contoh = buatPaket({ mode: 'ringkas', dirData: DIR_SUMBER, dirTujuan: resolve(AKAR, 'contoh') });
const isiSah = readFileSync(contoh.jalur);
cek('paket contoh dibuat', contoh.ok === true, contoh.jalur);

const namaSah = 'backup-ringkas-20261206-120000.abk';

// ---------------------------------------------------------------------------
bagian('validasi: nama salah / bukan BKP1 / >20 MB');
{
	writeFileSync(resolve(IMPORT, 'catatan.txt'), 'bukan paket');
	writeFileSync(resolve(IMPORT, 'salah-nama.abk'), isiSah);
	writeFileSync(resolve(IMPORT, 'backup-ringkas-20261206-130000.abk'), Buffer.alloc(2048, 1));
	writeFileSync(
		resolve(IMPORT, 'backup-ringkas-20261206-140000.abk'),
		Buffer.concat([Buffer.from('BKP1'), Buffer.alloc(20 * 1024 * 1024 + 1024, 2)]),
	);

	const ringkasan = imporFolder();
	const ditolakNama = ringkasan.ditolak.map((d) => d.nama);

	cek('3 berkas .abk ditolak', ringkasan.ditolak.length === 3, ringkasan.ditolak);
	cek('tidak ada yang dipindah', ringkasan.dipindah.length === 0, ringkasan.dipindah);
	cek('nama salah ditolak', ditolakNama.includes('salah-nama.abk'), ditolakNama);
	cek('bukan BKP1 ditolak', ditolakNama.includes('backup-ringkas-20261206-130000.abk'), ditolakNama);
	cek('>20 MB ditolak', ditolakNama.includes('backup-ringkas-20261206-140000.abk'), ditolakNama);
	cek('nama .txt diabaikan (bukan .abk)', !ditolakNama.includes('catatan.txt'), ditolakNama);

	cek('berkas ditolak TIDAK dihapus', existsSync(resolve(DITOLAK, 'salah-nama.abk')));
	cek('alasan ditulis di sampingnya', existsSync(resolve(DITOLAK, 'salah-nama.abk.alasan.txt')));
	cek(
		'alasan BKP1 menyebut BKP1',
		readFileSync(resolve(DITOLAK, 'backup-ringkas-20261206-130000.abk.alasan.txt'), 'utf8').includes('BKP1'),
	);
	cek('folder import bersih dari .abk', namaImport().every((n) => !n.endsWith('.abk')), namaImport());
	cek('berkas .txt tidak disentuh', existsSync(resolve(IMPORT, 'catatan.txt')));
	rmSync(resolve(IMPORT, 'catatan.txt'), { force: true });
}

// ---------------------------------------------------------------------------
bagian('.abk biasa: hanya dipindah, data tidak berubah');
{
	const sebelum = readFileSync(resolve(DATA, 'agent.db'));
	writeFileSync(resolve(IMPORT, namaSah), isiSah);

	const ringkasan = imporFolder();
	cek('dipindah satu berkas', ringkasan.dipindah.length === 1, ringkasan.dipindah);
	cek('nama tujuan sama', ringkasan.dipindah[0] === namaSah, ringkasan.dipindah[0]);
	cek('berkas ada di data/backup', existsSync(resolve(BACKUP, namaSah)));
	cek('folder import kosong lagi', namaImport().length === 0, namaImport());
	cek('tidak ada pemulihan', ringkasan.pemulihan === undefined);
	cek('tidak ada staging dibuat', !existsSync(resolve(DATA, 'restore', 'rencana.json')));
	cek('database aplikasi tidak berubah', sebelum.equals(readFileSync(resolve(DATA, 'agent.db'))));
}

// ---------------------------------------------------------------------------
bagian('nama sama: tidak menimpa (-2)');
{
	const asli = resolve(BACKUP, namaSah);
	const isiAsli = Buffer.from('paket-asli-jangan-tertimpa');
	writeFileSync(asli, isiAsli);
	writeFileSync(resolve(IMPORT, namaSah), isiSah);

	const ringkasan = imporFolder();
	cek('disimpan dengan akhiran -2', ringkasan.dipindah[0] === namaSah.replace(/\.abk$/, '-2.abk'), ringkasan.dipindah);
	cek('paket asli utuh', readFileSync(asli).equals(isiAsli));
}

// ---------------------------------------------------------------------------
bagian('.abk.pulihkan + paket pengaman gagal: data utuh');
{
	// Tanpa passphrase, paket mode lengkap tidak bisa dibuat -> pemulihan batal.
	const simpan = process.env.BACKUP_PASSPHRASE;
	delete process.env.BACKUP_PASSPHRASE;
	const sebelum = readFileSync(resolve(DATA, 'pembukuan.db'));
	const namaPenanda = `${namaSah}.pulihkan`;
	writeFileSync(resolve(IMPORT, namaPenanda), isiSah);

	const ringkasan = imporFolder();
	cek('pemulihan tidak dijalankan', ringkasan.pemulihan === undefined, ringkasan.pemulihan);
	cek('ditolak dengan alasan pengaman', String(ringkasan.ditolak[0]?.alasan).includes('pengaman'), ringkasan.ditolak);
	cek('tidak ada staging', !existsSync(resolve(DATA, 'restore', 'rencana.json')));
	cek('database tidak berubah', sebelum.equals(readFileSync(resolve(DATA, 'pembukuan.db'))));
	cek('penanda tidak hilang', existsSync(resolve(DITOLAK, `${namaPenanda}.alasan.txt`)));

	if (simpan === undefined) delete process.env.BACKUP_PASSPHRASE;
	else process.env.BACKUP_PASSPHRASE = simpan;
}

// ---------------------------------------------------------------------------
bagian('.abk.pulihkan: pemulihan otomatis + pulihkan-boot menukar data');
{
	// Paket berisi data berbeda: profil 11, jurnal 21.
	const DIR_BARU = resolve(AKAR, 'baru');
	buatDb(resolve(DIR_BARU, 'agent.db'), { profil: 11, arsip: 4, outbox: 1, tugas: 2, job: 2 });
	buatDb(resolve(DIR_BARU, 'pembukuan.db'), { usaha: 1, akun: 6, jurnal: 21, jurnal_baris: 55, pengguna: 2 });
	const paketBaru = buatPaket({ mode: 'ringkas', dirData: DIR_BARU, dirTujuan: resolve(AKAR, 'paket-baru') });
	const namaBaru = 'backup-ringkas-20261206-150000.abk';
	writeFileSync(resolve(IMPORT, `${namaBaru}.pulihkan`), readFileSync(paketBaru.jalur));

	const ringkasan = imporFolder();
	cek('pemulihan disiapkan', Boolean(ringkasan.pemulihan), ringkasan.pemulihan);
	cek('paket pemulihan dipindah ke backup', existsSync(resolve(BACKUP, namaBaru)));
	cek('staging rencana ada', existsSync(resolve(DATA, 'restore', 'rencana.json')));
	const pengaman = readdirSync(BACKUP).filter((n) => n.startsWith('backup-lengkap-') && n.endsWith('.abk'));
	cek('paket lengkap pengaman dibuat', pengaman.length >= 1, pengaman);

	// pulihkan-boot menukar data/ di boot. Dijalankan persis seperti boot.mjs.
	const hasil = spawnSync(process.execPath, [resolve(APP, 'pulihkan-boot.mjs')], { cwd: KERJA, encoding: 'utf8' });
	cek('pulihkan-boot keluar tanpa galat', hasil.status === 0, { status: hasil.status, err: hasil.stderr });
	cek('laporan sukses ditulis', existsSync(resolve(DATA, 'restore', 'laporan.json')));
	cek('data lama disimpan di samping data/', readdirSync(KERJA).some((n) => n.startsWith('data.sebelum-pulih-')), readdirSync(KERJA));
	cek('jumlah profil = isi paket (11)', hitung(resolve(DATA, 'agent.db'), 'profil') === 11, hitung(resolve(DATA, 'agent.db'), 'profil'));
	cek('jumlah jurnal = isi paket (21)', hitung(resolve(DATA, 'pembukuan.db'), 'jurnal') === 21, hitung(resolve(DATA, 'pembukuan.db'), 'jurnal'));
}

// ---------------------------------------------------------------------------
// Bersihkan state uji.
process.chdir(APP);
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

console.log(gagal === 0 ? '\nSEMUA UJI IMPOR FOLDER LULUS' : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

// Uji pemulihan dua tahap: rencana -> kode -> terapkan (staging saja).
// Jalankan dari sandbox/: node test/uji-backup-pulih.mjs
//
// Yang dibuktikan:
// 1. Paket rusak / skema masa depan / versi paket asing ditolak.
// 2. Kode salah, kode milik JID lain, kode kedaluwarsa, dan kode dipakai dua
//    kali ditolak.
// 3. terapkanPulihkan TIDAK menyentuh database asli: hanya menulis staging.
// 4. Entri ZIP dengan path berbahaya (../, absolut, drive letter) ditolak.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';

const AKAR = 'data/uji-backup-pulih';
const DIR_DATA = resolve(AKAR, 'data');
const DIR_TUJUAN = resolve(AKAR, 'tujuan');
process.env.MEMORI_DB = resolve(DIR_DATA, 'agent.db');
process.env.BUKU_DB = resolve(DIR_DATA, 'pembukuan.db');

let gagal = 0;
function cek(nama, syarat, rincian) {
	const tanda = syarat ? 'LULUS' : 'GAGAL';
	if (!syarat) gagal += 1;
	console.log(`${tanda}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
rmSync('data/restore', { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
rmSync('data/ctl', { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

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

mkdirSync(DIR_DATA, { recursive: true });
mkdirSync(DIR_TUJUAN, { recursive: true });
buatDb(resolve(DIR_DATA, 'agent.db'), { profil: 4, arsip: 6, outbox: 0, tugas: 0, job: 1 });
buatDb(resolve(DIR_DATA, 'pembukuan.db'), { usaha: 1, akun: 3, jurnal: 8, jurnal_baris: 20, pengguna: 1 });
// Flue 3: percakapan disimpan per berkas di data/agents/, bukan flue.db.

const { buatPaket, stempel } = await import('../src/backup/paket.ts');
const { rencanaPulihkan, terapkanPulihkan, PulihError, namaEntriAman, namaStaging } = await import(
	'../src/backup/pulihkan.ts'
);
const { enkripsi } = await import('../src/backup/enkripsi.ts');
const { buatZip } = await import('../src/buku/ekspor/zip.ts');

const DEV = '628111@s.whatsapp.net';
const LAIN = '628999@s.whatsapp.net';

const paket = buatPaket({ mode: 'ringkas', dirData: DIR_DATA, dirTujuan: DIR_TUJUAN });
cek('paket uji dibuat', paket.ok === true, paket.jalur);
const jalurPaket = paket.jalur;

function kodeError(fn) {
	try {
		fn();
		return 'tidak_melempar';
	} catch (error) {
		return error instanceof PulihError ? error.kode : `bukan_PulihError:${error}`;
	}
}

// ---------------------------------------------------------------------------
bagian('validasi nama entri');
{
	cek('../ ditolak', namaEntriAman('../../etc/passwd') === undefined);
	cek('path absolut ditolak', namaEntriAman('/etc/passwd') === undefined);
	cek('drive letter ditolak', namaEntriAman('C:/windows/x') === undefined);
	cek('backslash dinormalkan', namaEntriAman('data\\agent.db') === 'data/agent.db');
	cek('biasa diterima', namaEntriAman('data/agent.db') === 'data/agent.db');
	cek('nama kosong ditolak', namaEntriAman('') === undefined);
	cek('titik tunggal ditolak', namaEntriAman('./data/x') === undefined);

	cek('staging melepas awalan data/', namaStaging('data/agent.db') === 'agent.db');
	cek('staging menyimpan auth_state', namaStaging('auth_state/creds.json') === 'auth_state/creds.json');
	cek('staging menolak manifest', namaStaging('manifest.json') === undefined);
}

// ---------------------------------------------------------------------------
bagian('penolakan paket');
{
	cek('paket hilang', kodeError(() => rencanaPulihkan('data/tidak-ada.abk', DEV)) === 'berkas_tidak_ada');

	const rusak = resolve(DIR_TUJUAN, 'backup-ringkas-20200101-000000.abk');
	const isi = readFileSync(jalurPaket);
	isi[isi.length - 30] ^= 0xff;
	writeFileSync(rusak, isi);
	cek('paket rusak ditolak', kodeError(() => rencanaPulihkan(rusak, DEV)) === 'paket_rusak');
	rmSync(rusak, { force: true });

	// Skema masa depan: paket mengaku dibuat aplikasi versi lebih baru.
	const dirMaju = resolve(AKAR, 'maju');
	mkdirSync(dirMaju, { recursive: true });
	const db = readFileSync(resolve(DIR_DATA, 'agent.db'));
	const manifest = {
		versi_paket: 1,
		dibuat: new Date().toISOString(),
		mode: 'ringkas',
		dengan_auth: false,
		dengan_media: false,
		app: { nama: 'agent-flue', versi: '9.0.0' },
		skema: { agent: 0, pembukuan: 99, flue: 0 },
		berkas: [{ nama: 'data/agent.db', ukuran: db.length, sha256: (await import('node:crypto')).createHash('sha256').update(db).digest('hex') }],
		ringkas_db: { agent: { profil: 4 } },
		catatan: '',
	};
	const zipMaju = buatZip([
		{ nama: 'manifest.json', data: Buffer.from(JSON.stringify(manifest)) },
		{ nama: 'data/agent.db', data: db },
	]);
	const jalurMaju = resolve(DIR_TUJUAN, 'backup-ringkas-20200102-000000.abk');
	writeFileSync(jalurMaju, enkripsi(zipMaju));
	cek('skema masa depan ditolak', kodeError(() => rencanaPulihkan(jalurMaju, DEV)) === 'skema_masa_depan');
	rmSync(jalurMaju, { force: true });
}

// ---------------------------------------------------------------------------
bagian('rencana: kode + pratinjau');
let kode;
{
	const hasil = rencanaPulihkan(jalurPaket, DEV);
	cek('rencana ok', hasil.ok === true, hasil.kode);
	kode = hasil.kode;
	cek('kode 6 angka', /^\d{6}$/.test(hasil.kode), hasil.kode);
	cek('kedaluwarsa ~10 menit', Date.parse(hasil.kedaluwarsa) - Date.now() > 9 * 60 * 1000);
	cek('pratinjau berisi pembukuan', hasil.pratinjau.some((p) => p.nama === 'pembukuan'));
	const p = hasil.pratinjau.find((x) => x.nama === 'pembukuan');
	cek('pratinjau backup punya 8 jurnal', p.backup.jurnal === 8, p);
	cek('pratinjau sekarang juga ada', typeof p.sekarang === 'object', p.sekarang);
	cek('konfirmasi.json ditulis', existsSync('data/ctl/konfirmasi.json'));

	const isi = JSON.parse(readFileSync('data/ctl/konfirmasi.json', 'utf8'));
	cek('konfirmasi mengikat JID', isi.jid === DEV);
	cek('konfirmasi menyimpan sidik paket', /^[0-9a-f]{64}$/.test(isi.sidik));
}

// ---------------------------------------------------------------------------
bagian('terapkan: kode salah / JID lain / kedaluwarsa');
{
	cek('kode salah ditolak', kodeError(() => terapkanPulihkan(kode === '000000' ? '111111' : '000000', DEV)) === 'kode_salah');
	cek('JID lain ditolak', kodeError(() => terapkanPulihkan(kode, LAIN)) === 'jid_tidak_cocok');

	const simpan = readFileSync('data/ctl/konfirmasi.json', 'utf8');
	const data = JSON.parse(simpan);
	data.kedaluwarsa = new Date(Date.now() - 1000).toISOString();
	writeFileSync('data/ctl/konfirmasi.json', JSON.stringify(data));
	cek('kedaluwarsa ditolak', kodeError(() => terapkanPulihkan(kode, DEV)) === 'kode_kedaluwarsa');
	cek('konfirmasi kedaluwarsa dibuang', !existsSync('data/ctl/konfirmasi.json'));

	// Bangun ulang rencana yang masih berlaku.
	kode = rencanaPulihkan(jalurPaket, DEV).kode;
}

// ---------------------------------------------------------------------------
bagian('terapkan: staging saja, data asli utuh');
{
	const sebelum = readFileSync(resolve(DIR_DATA, 'pembukuan.db'));
	const hasil = terapkanPulihkan(kode, DEV);
	cek('terapkan ok', hasil.ok === true, hasil);
	cek('staging dibuat', existsSync(resolve('data/restore', hasil.stamp)));
	cek('penanda rencana ditulis', existsSync('data/restore/rencana.json'));
	cek('penanda mencatat stamp', JSON.parse(readFileSync('data/restore/rencana.json', 'utf8')).stamp === hasil.stamp);
	cek('agent.db distaging', existsSync(resolve('data/restore', hasil.stamp, 'agent.db')));
	cek('pembukuan.db distaging', existsSync(resolve('data/restore', hasil.stamp, 'pembukuan.db')));
	cek('tanpa auth_state (mode ringkas)', !existsSync(resolve('data/restore', hasil.stamp, 'auth_state')));

	const sesudah = readFileSync(resolve(DIR_DATA, 'pembukuan.db'));
	cek('database asli tidak disentuh', sebelum.equals(sesudah));

	const isi = JSON.parse(readFileSync(resolve('data/restore', hasil.stamp, 'rencana.json'), 'utf8'));
	cek('rencana.json staging mencatat mode', isi.mode === 'ringkas');
	cek('rencana.json staging mencatat stamp', isi.stamp === hasil.stamp);

	cek('kode sekali pakai', kodeError(() => terapkanPulihkan(kode, DEV)) === 'tidak_ada_rencana');
	cek('penanda rencana tetap ada sampai boot', existsSync('data/restore/rencana.json'));

	// Staging berisi data backup yang benar-benar bisa dibuka.
	const db = new DatabaseSync(resolve('data/restore', hasil.stamp, 'pembukuan.db'), { readOnly: true });
	const n = db.prepare('SELECT COUNT(*) AS n FROM jurnal').get();
	db.close();
	cek('isi staging utuh (8 jurnal)', Number(n.n) === 8, n);
}

// ---------------------------------------------------------------------------
bagian('paket berubah sejak rencana');
{
	rmSync('data/restore', { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
	const k2 = rencanaPulihkan(jalurPaket, DEV).kode;
	const isi = readFileSync(jalurPaket);
	isi[isi.length - 25] ^= 0xff;
	writeFileSync(jalurPaket, isi);
	cek('paket diubah ditolak', kodeError(() => terapkanPulihkan(k2, DEV)) === 'paket_berubah');
}

// ---------------------------------------------------------------------------
bagian('entri berbahaya di paket');
{
	// Paket sah secara manifest, tetapi berisi entri ../ (tidak mungkin dari
	// buatZip karena namanya dibersihkan, jadi dibuat manual di sini).
	const db = readFileSync(resolve(DIR_DATA, 'agent.db'));
	const manifest = {
		versi_paket: 1,
		dibuat: new Date().toISOString(),
		mode: 'ringkas',
		dengan_auth: false,
		dengan_media: false,
		app: { nama: 'agent-flue', versi: '0.1.0' },
		skema: { agent: 0, pembukuan: 5, flue: 0 },
		berkas: [{ nama: 'data/agent.db', ukuran: db.length, sha256: (await import('node:crypto')).createHash('sha256').update(db).digest('hex') }],
		ringkas_db: { agent: { profil: 4 } },
		catatan: '',
	};
	const jalur = resolve(DIR_TUJUAN, 'backup-ringkas-20200103-000000.abk');
	writeFileSync(
		jalur,
		enkripsi(
			buatZip([
				{ nama: 'manifest.json', data: Buffer.from(JSON.stringify(manifest)) },
				{ nama: 'data/agent.db', data: db },
				{ nama: 'data/../../jahat.txt', data: Buffer.from('x') },
			]),
		),
	);
	cek('entri tak tercatat ditolak', kodeError(() => rencanaPulihkan(jalur, DEV)) === 'paket_rusak');
	rmSync(jalur, { force: true });
}

// ---------------------------------------------------------------------------
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
rmSync('data/restore', { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
rmSync('data/ctl', { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

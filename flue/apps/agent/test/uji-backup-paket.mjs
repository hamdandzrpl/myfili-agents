// Uji paket backup: enkripsi, empat mode, verifikasi, retensi, dan tujuan.
// Jalankan dari sandbox/: node test/uji-backup-paket.mjs
//
// Semua berkas uji dibuat di data/uji-backup-paket/ (dibuang di akhir) supaya
// database asli tidak tersentuh. Tidak ada jaringan.

import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync, cpSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';

process.env.BACKUP_ENABLED = 'true';
delete process.env.BACKUP_PASSPHRASE;

const AKAR = 'data/uji-backup-paket';
const DIR_DATA = resolve(AKAR, 'data');
const DIR_AUTH = resolve(AKAR, 'auth_state');
const DIR_TUJUAN = resolve(AKAR, 'tujuan');

let gagal = 0;
function cek(nama, syarat, rincian) {
	const tanda = syarat ? 'LULUS' : 'GAGAL';
	if (!syarat) gagal += 1;
	console.log(`${tanda}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}

function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

// Bersihkan sisa uji sebelumnya, termasuk -wal/-shm yang mengunci di Windows.
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

function buatDb(jalur, tabel) {
	mkdirSync(resolve(jalur, '..'), { recursive: true });
	for (const akhiran of ['', '-wal', '-shm']) {
		rmSync(jalur + akhiran, { force: true, maxRetries: 5, retryDelay: 100 });
	}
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
buatDb(resolve(DIR_DATA, 'agent.db'), { profil: 3, arsip: 5, outbox: 1, tugas: 2, job: 4 });
buatDb(resolve(DIR_DATA, 'pembukuan.db'), { usaha: 1, akun: 9, jurnal: 12, jurnal_baris: 30, pengguna: 2 });
buatDb(resolve(DIR_DATA, 'flue.db'), { percakapan: 7 });

mkdirSync(resolve(DIR_AUTH, 'session'), { recursive: true });
writeFileSync(resolve(DIR_AUTH, 'creds.json'), '{"rahasia":"jangan-bocor"}');
writeFileSync(resolve(DIR_AUTH, 'session', 'pre-key-1.json'), '{"k":1}');
writeFileSync(resolve(DIR_DATA, '.env'), 'BOCOR=1');
mkdirSync(resolve(DIR_DATA, 'masuk'), { recursive: true });
writeFileSync(resolve(DIR_DATA, 'masuk', 'faktur satu.pdf'), 'isi-pdf');
mkdirSync(resolve(DIR_DATA, 'ekspor'), { recursive: true });
writeFileSync(resolve(DIR_DATA, 'ekspor', 'laporan.xlsx'), 'isi-xlsx');

const { buatPaket, daftarPaket, rawatPaket, verifikasiPaket, bacaZip, PaketError } = await import(
	'../src/backup/paket.ts'
);
const { enkripsi, dekripsi, apakahTerenkripsi, frasaBackup } = await import('../src/backup/enkripsi.ts');
const { tujuanLokal, daftarTujuan, backupAktif } = await import('../src/backup/tujuan.ts');

// ---------------------------------------------------------------------------
bagian('enkripsi BKP1');
{
	const asli = Buffer.from('halo dunia backup '.repeat(50), 'utf8');
	const kunci = 'frasa-uji-yang-panjang';
	const terkunci = enkripsi(asli, kunci);

	cek('kepala BKP1', terkunci.subarray(0, 4).toString('latin1') === 'BKP1');
	cek('terdeteksi terenkripsi', apakahTerenkripsi(terkunci) === true);
	cek('panjang bertambah (salt+iv+tag)', terkunci.length === asli.length + 4 + 16 + 12 + 16, terkunci.length);
	cek('tidak ada teks asli di ciphertext', !terkunci.includes(Buffer.from('halo dunia')));
	cek('dekripsi kembali sama', dekripsi(terkunci, kunci).equals(asli));

	let salah = '';
	try {
		dekripsi(terkunci, 'frasa-lain');
	} catch (error) {
		salah = String(error.message);
	}
	cek('frasa salah ditolak', salah !== '', salah);

	const diubah = Buffer.from(terkunci);
	diubah[diubah.length - 20] ^= 0xff;
	let rusak = '';
	try {
		dekripsi(diubah, kunci);
	} catch (error) {
		rusak = String(error.message);
	}
	cek('ciphertext diubah ditolak (tag GCM)', rusak !== '', rusak);

	cek('bukan paket BKP1 ditolak', (() => {
		try {
			dekripsi(Buffer.from('bukan paket'), kunci);
			return false;
		} catch {
			return true;
		}
	})());

	cek('frasaBackup membuat kunci acak di data/.backup-key', typeof frasaBackup() === 'string' && frasaBackup().length >= 32);
}

// ---------------------------------------------------------------------------
bagian('mode ringkas');
let paketRingkas;
{
	paketRingkas = buatPaket({ mode: 'ringkas', dirData: DIR_DATA, dirAuth: DIR_AUTH, dirTujuan: DIR_TUJUAN });
	cek('paket dibuat', paketRingkas.ok === true && paketRingkas.terverifikasi === true);
	cek('berkas .abk ada', existsSync(paketRingkas.jalur) && paketRingkas.jalur.endsWith('.abk'), paketRingkas.jalur);
	cek('ukuran > 0', paketRingkas.ukuran > 0, paketRingkas.ukuran);
	cek('sha256 terisi', /^[0-9a-f]{64}$/.test(paketRingkas.sha256));
	cek('nama memuat mode', paketRingkas.jalur.includes('backup-ringkas-'), paketRingkas.jalur);

	const mentah = readFileSync(paketRingkas.jalur);
	cek('berkas di disk terenkripsi', apakahTerenkripsi(mentah) === true);

	const isi = bacaZip(dekripsi(mentah));
	const nama = isi.map((e) => e.nama);
	cek('manifest ada', nama.includes('manifest.json'), nama);
	cek(
		'dua database ikut',
		['data/agent.db', 'data/pembukuan.db'].every((n) => nama.includes(n)),
		nama,
	);
	// Flue 3 menyimpan percakapan sebagai berkas per percakapan di data/agents/,
	// dan folder itu sengaja tidak ikut paket. flue.db lama tidak lagi disalin.
	cek('tanpa flue.db', !nama.includes('data/flue.db'), nama);
	cek('tanpa folder data/agents', !nama.some((n) => n.startsWith('data/agents/')), nama);
	cek('tanpa auth_state', !nama.some((n) => n.startsWith('auth_state/')), nama);
	cek('tanpa .env', !nama.some((n) => n.endsWith('.env')), nama);
	cek('tanpa data/masuk', !nama.some((n) => n.startsWith('data/masuk/')), nama);

	const manifest = paketRingkas.manifest;
	cek('manifest versi_paket 1', manifest.versi_paket === 1);
	cek('manifest mode ringkas', manifest.mode === 'ringkas');
	cek('manifest dengan_auth false', manifest.dengan_auth === false);
	cek('manifest skema pembukuan 6', manifest.skema.pembukuan === 6, manifest.skema);
	cek('manifest hitung baris jurnal 12', manifest.ringkas_db.pembukuan.jurnal === 12, manifest.ringkas_db.pembukuan);
	cek('manifest hitung baris profil 3', manifest.ringkas_db.agent.profil === 3, manifest.ringkas_db.agent);
	cek('setiap berkas punya sha256', manifest.berkas.every((b) => /^[0-9a-f]{64}$/.test(b.sha256)));

	const ulang = verifikasiPaket(paketRingkas.jalur);
	cek('verifikasi ulang lolos', ulang.ok === true, ulang.alasan);
}

// ---------------------------------------------------------------------------
bagian('mode lengkap wajib passphrase');
{
	let kode = '';
	try {
		buatPaket({ mode: 'lengkap', dirData: DIR_DATA, dirAuth: DIR_AUTH, dirTujuan: DIR_TUJUAN });
	} catch (error) {
		kode = error instanceof PaketError ? error.kode : String(error);
	}
	cek('tanpa passphrase ditolak', kode === 'butuh_passphrase', kode);

	const sisa = daftarPaket(DIR_TUJUAN).filter((p) => p.mode === 'lengkap');
	cek('tidak ada berkas setengah jadi', sisa.length === 0, sisa.map((p) => p.nama));

	process.env.BACKUP_PASSPHRASE = 'passphrase-uji-123';
	const paket = buatPaket({ mode: 'lengkap', dirData: DIR_DATA, dirAuth: DIR_AUTH, dirTujuan: DIR_TUJUAN });
	cek('dengan passphrase dibuat', paket.ok === true && paket.terverifikasi === true);

	const isi = bacaZip(dekripsi(readFileSync(paket.jalur)));
	const nama = isi.map((e) => e.nama);
	cek('auth_state ikut', nama.includes('auth_state/creds.json'), nama);
	cek('subfolder auth ikut', nama.includes('auth_state/session/pre-key-1.json'), nama);
	cek('manifest dengan_auth true', paket.manifest.dengan_auth === true);

	// Paket lengkap hanya bisa dibuka dengan passphrase yang benar.
	let salahFrasa = false;
	try {
		verifikasiPaket(paket.jalur, 'passphrase-salah');
	} catch {
		salahFrasa = true;
	}
	const cekSalah = verifikasiPaket(paket.jalur, 'passphrase-salah');
	cek('passphrase salah -> verifikasi gagal', salahFrasa || cekSalah.ok === false, cekSalah.alasan);

	delete process.env.BACKUP_PASSPHRASE;
}

// ---------------------------------------------------------------------------
bagian('mode folder');
{
	const paket = buatPaket({ mode: 'folder', dirData: DIR_DATA, dirAuth: DIR_AUTH, dirTujuan: DIR_TUJUAN });
	cek('folder dibuat', paket.ok === true && paket.terverifikasi === true);
	cek('berkas berupa direktori', statSync(paket.jalur).isDirectory());
	cek('manifest.json ada di folder', existsSync(resolve(paket.jalur, 'manifest.json')));
	cek('agent.db bisa dibuka langsung', existsSync(resolve(paket.jalur, 'agent.db')));
	cek('tanpa auth_state', !existsSync(resolve(paket.jalur, 'auth_state')));
	cek('manifest dengan_auth false', paket.manifest.dengan_auth === false);

	const db = new DatabaseSync(resolve(paket.jalur, 'pembukuan.db'), { readOnly: true });
	const n = db.prepare('SELECT COUNT(*) AS n FROM jurnal').get();
	db.close();
	cek('isi database utuh (12 jurnal)', Number(n.n) === 12, n);
}

// ---------------------------------------------------------------------------
bagian('mode +media');
{
	const paket = buatPaket({ mode: 'ringkas', media: true, dirData: DIR_DATA, dirAuth: DIR_AUTH, dirTujuan: DIR_TUJUAN });
	const isi = bacaZip(dekripsi(readFileSync(paket.jalur)));
	const nama = isi.map((e) => e.nama);
	cek('data/masuk ikut', nama.includes('data/masuk/faktur-satu.pdf'), nama);
	cek('data/ekspor ikut', nama.includes('data/ekspor/laporan.xlsx'), nama);
	cek('manifest dengan_media true', paket.manifest.dengan_media === true);
	cek('.env tetap tidak ikut', !nama.some((n) => n.endsWith('.env')), nama);
}

// ---------------------------------------------------------------------------
bagian('paket rusak terdeteksi');
{
	const rusak = resolve(DIR_TUJUAN, 'backup-ringkas-20200101-000000.abk');
	cpSync(paketRingkas.jalur, rusak);
	const isi = readFileSync(rusak);
	isi[isi.length - 40] ^= 0xff;
	writeFileSync(rusak, isi);

	const hasil = verifikasiPaket(rusak);
	cek('isi diubah -> verifikasi gagal', hasil.ok === false, hasil.alasan);
	rmSync(rusak, { force: true });
}

// ---------------------------------------------------------------------------
bagian('retensi: paket terbaru tidak pernah dihapus');
{
	const dir = resolve(AKAR, 'retensi');
	mkdirSync(dir, { recursive: true });
	for (let i = 1; i <= 5; i += 1) {
		writeFileSync(resolve(dir, `backup-ringkas-2026010${i}-000000.abk`), 'x');
	}
	const terbaru = resolve(dir, 'backup-ringkas-20260105-000000.abk');
	const hasil = rawatPaket({ dir, retensi: { ringkas: 2, lengkap: 0, folder: 0 }, terbaru });

	cek('retensi 2 = simpan 2, hapus 3', hasil.dihapus.length === 3, hasil.dihapus);
	cek('dua paket tersisa', daftarPaket(dir).length === 2, daftarPaket(dir).map((p) => p.nama));
	cek('paket terbaru masih ada', existsSync(terbaru));
	cek('yang dihapus yang paling lama', hasil.dihapus.sort()[0].includes('20260101'), hasil.dihapus);

	const nol = rawatPaket({ dir, retensi: { ringkas: 0, lengkap: 0, folder: 0 }, terbaru });
	cek('retensi 0 tetap menyisakan paket terbaru', existsSync(terbaru), nol.dihapus);
}

// ---------------------------------------------------------------------------
bagian('daftarPaket');
{
	const daftar = daftarPaket(DIR_TUJUAN);
	cek('mengenali ringkas/lengkap/folder', new Set(daftar.map((p) => p.mode)).size >= 2, daftar.map((p) => p.mode));
	cek('urut terbaru dulu', daftar.every((p, i) => i === 0 || daftar[i - 1].waktu >= p.waktu));
	cek('folder dihitung', daftar.some((p) => p.mode === 'folder'));
	cek('berkas pembukuan-*.db lama diabaikan', daftar.every((p) => p.nama.startsWith('backup-')));
}

// ---------------------------------------------------------------------------
bagian('tujuan');
{
	cek('backupAktif membaca env', backupAktif() === true);
	cek('default tujuan lokal', daftarTujuan().includes('lokal'));

	process.env.BACKUP_TUJUAN = 'lokal, telegram ,ngawur';
	const daftar = daftarTujuan();
	cek('BACKUP_TUJUAN diparse', daftar.length === 3 && daftar[0] === 'lokal' && daftar[1] === 'telegram', daftar);
	delete process.env.BACKUP_TUJUAN;

	// buatTujuan hanya mengenal 'lokal'. Nama lama seperti 'telegram' harus
	// diabaikan, bukan membuat backup lokal ikut gagal.
	const { buatTujuan } = await import('../src/backup/tujuan.ts');
	cek('lokal dikenali', buatTujuan('lokal')?.nama === 'lokal');
	cek('telegram tidak dikenal lagi', buatTujuan('telegram') === undefined);
	cek('nama asing diabaikan', buatTujuan('ngawur') === undefined);

	const lokal = tujuanLokal();
	const hasilLokal = await lokal.kirim({ nama: paketRingkas.jalur.split(/[\\/]/).pop(), data: readFileSync(paketRingkas.jalur) });
	// tujuanLokal membaca data/backup asli, jadi hanya bentuk hasil yang diuji.
	cek('tujuan lokal mengembalikan bentuk hasil', typeof hasilLokal.ok === 'boolean');
}

// ---------------------------------------------------------------------------
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

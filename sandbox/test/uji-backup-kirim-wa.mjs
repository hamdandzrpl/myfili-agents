// Uji gerbang pengiriman paket backup lewat WhatsApp (src/backup/kirim-wa.ts).
//
// Yang dijaga:
//   - Hanya paket mode RINGKAS yang boleh keluar ke chat. Mode lengkap memuat
//     auth_state/ (kredensial sesi WhatsApp bot) dan tidak pernah dikirim.
//   - Wajib BACKUP_PASSPHRASE: tanpa itu paket dienkripsi dengan kunci yang
//     tinggal di server, jadi berkasnya tidak berguna kalau server hilang.
//   - Batas ukuran 20 MB dan path harus di dalam data/backup.
//
// Jalankan dari sandbox/: node test/uji-backup-kirim-wa.mjs

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-kirim-wa');
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });
process.env.MEMORI_DB = resolve(AKAR, 'agent.db');

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

const DIR_BACKUP = resolve('data', 'backup');
mkdirSync(DIR_BACKUP, { recursive: true });

const { periksaPaketBackup, antrePaketBackupWa, kabarBackup, passphraseAda, siapKirimBackupWa } =
	await import('../src/backup/kirim-wa.ts');
const { ambilOutbox, closeMemori } = await import('../src/memori.ts');

const DEV = '628777888999@s.whatsapp.net';
const namaRingkas = 'backup-ringkas-20261206-020000.abk';
const namaLengkap = 'backup-lengkap-20261206-023000.abk';
const jalurRingkas = resolve(DIR_BACKUP, namaRingkas);
const jalurLengkap = resolve(DIR_BACKUP, namaLengkap);

mkdirSync(DIR_BACKUP, { recursive: true });
writeFileSync(jalurRingkas, Buffer.alloc(1024, 7));
writeFileSync(jalurLengkap, Buffer.alloc(1024, 8));

// ---------------------------------------------------------------------------
bagian('periksaPaketBackup: hanya ringkas, hanya di data/backup');
{
	const ringkas = periksaPaketBackup(jalurRingkas);
	cek('paket ringkas diterima', ringkas.ok === true && ringkas.nama === namaRingkas, ringkas);

	const lengkap = periksaPaketBackup(jalurLengkap);
	cek('paket LENGKAP ditolak', lengkap.ok === false, lengkap);
	cek('alasannya menyebut mode ringkas', String(lengkap.alasan).toLowerCase().includes('ringkas'), lengkap.alasan);

	const luar = periksaPaketBackup(resolve('package.json'));
	cek('berkas di luar data/backup ditolak', luar.ok === false, luar);

	const hilang = periksaPaketBackup(resolve(DIR_BACKUP, 'backup-ringkas-20200101-000000.abk'));
	cek('paket yang tidak ada ditolak', hilang.ok === false, hilang);

	const folderSalah = periksaPaketBackup(resolve('data', 'ekspor', namaRingkas));
	cek('nama benar tapi folder salah ditolak', folderSalah.ok === false, folderSalah);
}

// ---------------------------------------------------------------------------
bagian('tanpa passphrase: tidak boleh keluar');
{
	delete process.env.BACKUP_PASSPHRASE;
	process.env.WA_DEV_NUMBER = '628777888999';
	cek('passphraseAda false', passphraseAda() === false);
	cek('siapKirimBackupWa false', siapKirimBackupWa() === false);

	const hasil = antrePaketBackupWa(jalurRingkas);
	cek('ditolak tanpa passphrase', hasil.ok === false, hasil);
	cek('alasan menyebut BACKUP_PASSPHRASE', String(hasil.alasan).includes('BACKUP_PASSPHRASE'), hasil.alasan);
	cek('tidak ada baris antrean tertinggal', ambilOutbox(10).length === 0, ambilOutbox(10).length);
}

// ---------------------------------------------------------------------------
bagian('tanpa nomor dev: tidak ada tujuan');
{
	process.env.BACKUP_PASSPHRASE = 'frasa-uji';
	delete process.env.WA_DEV_NUMBER;
	cek('siapKirimBackupWa false', siapKirimBackupWa() === false);
	const hasil = antrePaketBackupWa(jalurRingkas);
	cek('ditolak tanpa WA_DEV_NUMBER', hasil.ok === false, hasil);
	cek('alasan menyebut WA_DEV_NUMBER', String(hasil.alasan).includes('WA_DEV_NUMBER'), hasil.alasan);

	const sebelum = ambilOutbox(10).length;
	kabarBackup('backup-harian', 'selesai');
	cek('kabar tidak masuk antrean tanpa nomor dev', ambilOutbox(10).length === sebelum, ambilOutbox(10).length);
}

// ---------------------------------------------------------------------------
bagian('lengkap + passphrase + nomor dev: tetap ditolak');
{
	process.env.BACKUP_PASSPHRASE = 'frasa-uji';
	process.env.WA_DEV_NUMBER = '628777888999';
	const hasil = antrePaketBackupWa(jalurLengkap);
	cek('paket lengkap tetap ditolak', hasil.ok === false, hasil);
	cek('alasannya menyebut ringkas', String(hasil.alasan).toLowerCase().includes('ringkas'), hasil.alasan);
	cek('tidak ada baris antrean', ambilOutbox(10).length === 0, ambilOutbox(10).length);
}

// ---------------------------------------------------------------------------
bagian('ringkas + passphrase + nomor dev: masuk antrean');
{
	const hasil = antrePaketBackupWa(jalurRingkas, 'Simpan di luar server.');
	cek('diterima', hasil.ok === true, hasil);
	cek('nama paket benar', hasil.nama === namaRingkas, hasil.nama);
	cek('ukuran dilaporkan', hasil.ukuran === 1024, hasil.ukuran);

	const baris = ambilOutbox(10);
	cek('satu baris di antrean', baris.length === 1, baris.length);
	cek('tujuan nomor dev', baris[0]?.tujuan === DEV, baris[0]?.tujuan);
	cek('jenis backup', baris[0]?.jenis === 'backup', baris[0]?.jenis);
	cek('berkas menunjuk paket', String(baris[0]?.berkas).includes(namaRingkas), baris[0]?.berkas);
	cek('teks pengantar ikut', String(baris[0]?.teks).includes('luar server'), baris[0]?.teks);
}

// ---------------------------------------------------------------------------
bagian('batas ukuran 20 MB');
{
	const namaBesar = 'backup-ringkas-20261206-030000.abk';
	const jalurBesar = resolve(DIR_BACKUP, namaBesar);
	writeFileSync(jalurBesar, Buffer.alloc(20 * 1024 * 1024 + 1, 9));
	const hasil = periksaPaketBackup(jalurBesar);
	cek('lebih dari 20 MB ditolak', hasil.ok === false, hasil);
	cek('alasan menyebut batas MB', String(hasil.alasan).includes('MB'), hasil.alasan);
	rmSync(jalurBesar, { force: true });
}

// ---------------------------------------------------------------------------
bagian('kabar teks harian');
{
	kabarBackup('backup-harian', 'selesai: 2.3 MB, terverifikasi.');
	const baris = ambilOutbox(10).filter((b) => b.jenis === 'teks');
	cek('kabar masuk antrean teks', baris.length === 1, baris.length);
	cek('kabar menyebut nama job', String(baris[0]?.teks).includes('backup-harian'), baris[0]?.teks);
	cek('kabar tanpa berkas', !baris[0]?.berkas, baris[0]?.berkas);
}

closeMemori();
rmSync(jalurRingkas, { force: true });
rmSync(jalurLengkap, { force: true });
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA UJI KIRIM BACKUP WA LULUS' : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

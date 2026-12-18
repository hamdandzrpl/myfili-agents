// Uji reset keras: gerbang, backup wajib, sampah, auth utuh, batas laju, boot.
// Jalankan dari sandbox/: node test/uji-reset.mjs
//
// Semua pekerjaan di folder sementara data/uji-reset/. Tidak menyentuh data
// sungguhan. boot.mjs TIDAK dijalankan; reset-boot.mjs dipanggil langsung.

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-reset');
const A = resolve(AKAR, 'app');
process.env.MEMORI_DB = resolve(A, 'data', 'agent.db');
process.env.BUKU_DB = resolve(A, 'data', 'pembukuan.db');
process.env.BACKUP_PASSPHRASE = 'uji-reset-pass';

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

mkdirSync(resolve(A, 'data'), { recursive: true });
mkdirSync(resolve(A, 'auth_state'), { recursive: true });
buatDb(resolve(A, 'data', 'agent.db'), { profil: 3, arsip: 12, outbox: 0, tugas: 1, job: 2 });
buatDb(resolve(A, 'data', 'pembukuan.db'), { usaha: 2, akun: 5, jurnal: 40, jurnal_baris: 90, pengguna: 3 });
// Flue 3: percakapan disimpan per berkas di data/agents/, bukan flue.db.
writeFileSync(resolve(A, 'auth_state', 'creds.json'), 'KREDENSIAL-ASLI');
mkdirSync(resolve(A, 'data', 'ctl'), { recursive: true });
writeFileSync(resolve(A, 'data', 'ctl', 'laju.json'), JSON.stringify({ restart: [Date.now()] }));

const { FRASA_RESET, rencanaReset, siapkanReset, ringkasHilang, rawatSampah, ResetError } = await import(
	'../src/backup/reset.ts'
);
const { jalankanResetBoot } = await import('../reset-boot.mjs');

const DEV = '628111@s.whatsapp.net';
const LAIN = '628999@s.whatsapp.net';

function kodeError(fn) {
	try {
		fn();
		return 'tidak_melempar';
	} catch (error) {
		return error instanceof ResetError ? error.kode : `bukan_ResetError:${error}`;
	}
}

// ---------------------------------------------------------------------------
bagian('pratinjau apa yang hilang');
{
	const ringkas = ringkasHilang({ akar: A });
	cek('jumlah usaha terbaca', ringkas.usaha === 2, ringkas.usaha);
	cek('jumlah jurnal terbaca', ringkas.jurnal === 40, ringkas.jurnal);
	cek('jumlah arsip terbaca', ringkas.arsip === 12, ringkas.arsip);
	cek('jumlah profil terbaca', ringkas.profil === 3, ringkas.profil);
	cek('ukuran data > 0', ringkas.ukuran_byte > 0, ringkas.ukuran_byte);
	cek('auth_state terdeteksi', ringkas.auth_state === true);
}

// ---------------------------------------------------------------------------
bagian('gerbang: tanpa rencana / kode salah / frasa salah');
{
	cek('tanpa rencana ditolak', kodeError(() => siapkanReset({ kode: '123456', wajibFrasa: true, frasa: FRASA_RESET, akar: A })) === 'tidak_ada_rencana');

	const rencana = rencanaReset(DEV, { akar: A });
	cek('kode 6 angka', /^\d{6}$/.test(rencana.kode), rencana.kode);
	cek('kedaluwarsa ~10 menit', Date.parse(rencana.kedaluwarsa) - Date.now() > 9 * 60 * 1000);
	cek('pratinjau ikut rencana', rencana.akan_hilang.jurnal === 40, rencana.akan_hilang);
	cek('konfirmasi ditulis', existsSync(resolve(A, 'data/ctl/reset-konfirmasi.json')));

	const salahKode = rencana.kode === '000000' ? '111111' : '000000';
	cek('kode salah ditolak', kodeError(() => siapkanReset({ kode: salahKode, wajibFrasa: true, frasa: FRASA_RESET, akar: A })) === 'kode_salah');
	cek('JID lain ditolak', kodeError(() => siapkanReset({ kode: rencana.kode, jid: LAIN, wajibFrasa: true, frasa: FRASA_RESET, akar: A })) === 'jid_tidak_cocok');
	cek('tanpa frasa ditolak', kodeError(() => siapkanReset({ kode: rencana.kode, wajibFrasa: true, akar: A })) === 'frasa_salah');
	cek('frasa "ya" ditolak', kodeError(() => siapkanReset({ kode: rencana.kode, wajibFrasa: true, frasa: 'ya', akar: A })) === 'frasa_salah');
	cek('frasa huruf kecil ditolak', kodeError(() => siapkanReset({ kode: rencana.kode, wajibFrasa: true, frasa: 'hapus semua data', akar: A })) === 'frasa_salah');

	cek('penanda reset belum ada', !existsSync(resolve(A, 'data/ctl/reset-diminta.json')));
	cek('data masih utuh', readFileSync(resolve(A, 'data/agent.db')).length > 0);
}

// ---------------------------------------------------------------------------
bagian('backup lengkap wajib; tanpa passphrase reset batal');
{
	const rencana = rencanaReset(DEV, { akar: A });
	const simpan = process.env.BACKUP_PASSPHRASE;
	delete process.env.BACKUP_PASSPHRASE;
	const kode = kodeError(() => siapkanReset({ kode: rencana.kode, jid: DEV, wajibFrasa: true, frasa: FRASA_RESET, akar: A }));
	process.env.BACKUP_PASSPHRASE = simpan;
	cek('tanpa passphrase -> backup_gagal', kode === 'backup_gagal', kode);
	cek('penanda reset tetap tidak ada', !existsSync(resolve(A, 'data/ctl/reset-diminta.json')));
	cek('kode belum terpakai (masih bisa dipakai)', existsSync(resolve(A, 'data/ctl/reset-konfirmasi.json')));
}

// ---------------------------------------------------------------------------
bagian('reset disiapkan: backup lengkap + kode sekali pakai');
let stamp;
{
	const rencana = rencanaReset(DEV, { akar: A });
	const hasil = siapkanReset({
		kode: rencana.kode,
		jid: DEV,
		wajibFrasa: true,
		frasa: FRASA_RESET,
		oleh: DEV,
		akar: A,
		dirAuth: resolve(A, 'auth_state'),
		dirData: resolve(A, 'data'),
	});
	stamp = hasil.stamp;
	cek('siapkan ok', hasil.ok === true, hasil.stamp);
	cek('backup terverifikasi (ukuran > 0)', hasil.ukuran > 0, hasil.ukuran);
	cek('sha256 ada', /^[0-9a-f]{64}$/.test(hasil.sha256));
	cek('penanda reset ditulis', existsSync(resolve(A, 'data/ctl/reset-diminta.json')));
	cek('kode sekali pakai (konfirmasi dibuang)', !existsSync(resolve(A, 'data/ctl/reset-konfirmasi.json')));
	cek('batas laju dicatat', existsSync(resolve(A, 'data/ctl/reset-terakhir.json')));

	const isi = JSON.parse(readFileSync(resolve(A, 'data/ctl/reset-diminta.json'), 'utf8'));
	cek('penanda mencatat stamp', isi.stamp === stamp);
	cek('penanda mencatat paket', typeof isi.paket === 'string' && isi.paket.length > 0);
	cek('backup ada di samping data/', existsSync(isi.paket));
}

// ---------------------------------------------------------------------------
bagian('reset kedua <24 jam ditolak');
{
	const rencana = rencanaReset(DEV, { akar: A });
	const kode = kodeError(() => siapkanReset({ kode: rencana.kode, jid: DEV, wajibFrasa: true, frasa: FRASA_RESET, akar: A }));
	cek('batas laju 24 jam', kode === 'batas_laju', kode);
}

// ---------------------------------------------------------------------------
bagian('boot reset: data lama ke sampah, auth utuh');
{
	const hasil = jalankanResetBoot(A);
	cek('boot reset dijalankan', hasil.dijalankan === true, hasil);
	cek('folder sampah berisi data lama', existsSync(resolve(A, `data.sampah-${stamp}`, 'agent.db')));
	cek('folder sampah berisi pembukuan lama', existsSync(resolve(A, `data.sampah-${stamp}`, 'pembukuan.db')));
	cek('data baru kosong (tanpa agent.db)', !existsSync(resolve(A, 'data', 'agent.db')));
	cek('data/ctl baru ada', existsSync(resolve(A, 'data', 'ctl')));
	cek('laporan reset ditulis', existsSync(resolve(A, 'data', 'ctl', 'reset-laporan.json')));
	cek('auth_state UTUH', readFileSync(resolve(A, 'auth_state', 'creds.json'), 'utf8') === 'KREDENSIAL-ASLI');
	cek('auth_state tidak dipindah ke sampah', !existsSync(resolve(A, `data.sampah-${stamp}`, 'auth_state')));
	cek('penanda reset ikut pindah ke sampah', existsSync(resolve(A, `data.sampah-${stamp}`, 'ctl', 'reset-diminta.json')));
	cek('penanda reset tidak ada di data baru', !existsSync(resolve(A, 'data', 'ctl', 'reset-diminta.json')));

	const laporan = JSON.parse(readFileSync(resolve(A, 'data', 'ctl', 'reset-laporan.json'), 'utf8'));
	cek('laporan mencatat ok', laporan.ok === true);
	cek('laporan mencatat auth tidak disentuh', laporan.auth_state_disentuh === false);
	cek('batas laju terbawa ke data baru', existsSync(resolve(A, 'data', 'ctl', 'reset-terakhir.json')));
	cek('laju.json lama ikut ke sampah', existsSync(resolve(A, `data.sampah-${stamp}`, 'ctl', 'laju.json')));
	cek('laju.json tidak ada di data baru', !existsSync(resolve(A, 'data', 'ctl', 'laju.json')));

	// Boot kedua tanpa penanda: tidak mengubah apa pun.
	const kedua = jalankanResetBoot(A);
	cek('boot kedua tidak reset lagi', kedua.dijalankan === false, kedua);
}

// ---------------------------------------------------------------------------
bagian('rawat-sampah: hanya buang yang lebih tua dari 7 hari');
{
	const baru = resolve(A, `data.sampah-${stamp}`);
	const lama = resolve(A, 'data.sampah-20200101-030405');
	mkdirSync(lama, { recursive: true });
	writeFileSync(resolve(lama, 'x.txt'), 'lama');

	const hasil = rawatSampah({ akar: A });
	cek('sampah lama dibuang', hasil.dihapus.includes('data.sampah-20200101-030405'), hasil.dihapus);
	cek('sampah baru dipertahankan', existsSync(baru));
	cek('folder lama hilang', !existsSync(lama));
}

// ---------------------------------------------------------------------------
bagian('stamp sampah tidak sah -> reset batal');
{
	const B = resolve(AKAR, 'app-2');
	mkdirSync(resolve(B, 'data', 'ctl'), { recursive: true });
	writeFileSync(resolve(B, 'data', 'agent.db'), 'x');
	writeFileSync(resolve(B, 'data', 'ctl', 'reset-diminta.json'), JSON.stringify({ stamp: '../jahat' }));
	const hasil = jalankanResetBoot(B);
	cek('stamp tidak sah ditolak', hasil.dijalankan === false && hasil.alasan === 'stamp_tidak_sah', hasil);
	cek('data tidak dipindah', existsSync(resolve(B, 'data', 'agent.db')));
}

// ---------------------------------------------------------------------------
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

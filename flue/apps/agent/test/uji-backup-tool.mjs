// Uji tool backup/pemulihan: gerbang dev, mode, dan alur dua langkah.
// Jalankan dari sandbox/: node test/uji-backup-tool.mjs
//
// Tidak ada jaringan dan tidak ada model. Database memakai jalur uji
// (MEMORI_DB/BUKU_DB). Paket yang dibuat di data/backup/ diberi awalan waktu
// uji lalu dihapus lagi, jadi paket asli tidak tersentuh.

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';

const AKAR = 'data/uji-backup-tool';
const DIR_DATA = resolve(AKAR, 'data');
const DEV = '628111000111@s.whatsapp.net';
const BIASA = '628999000999@s.whatsapp.net';

process.env.WA_DEV_NUMBER = '628111000111';
process.env.BACKUP_ENABLED = 'true';
process.env.MEMORI_DB = resolve(DIR_DATA, 'agent.db');
process.env.BUKU_DB = resolve(DIR_DATA, 'pembukuan.db');
delete process.env.BACKUP_PASSPHRASE;

let gagal = 0;
function cek(nama, syarat, rincian) {
	const tanda = syarat ? 'LULUS' : 'GAGAL';
	if (!syarat) gagal += 1;
	console.log(`${tanda}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

// Paket yang sudah ada SEBELUM uji dicatat; hanya paket baru yang dibersihkan.
const sebelum = new Set(existsSync('data/backup') ? readdirSync('data/backup') : []);
function bersihkan() {
	if (!existsSync('data/backup')) return;
	for (const nama of readdirSync('data/backup')) {
		if (sebelum.has(nama)) continue;
		rmSync(resolve('data/backup', nama), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
	}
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

// agent.db: tabel milik memori.ts harus memakai skema ASLINYA. Kalau dibuat
// manual dengan kolom palsu, migrasi memori.ts gagal ("no such column: jid").
// Jadi: nyalakan memori dulu supaya skema dibuat, tutup, baru isi baris.
// Flue 3: percakapan disimpan per berkas di data/agents/, bukan flue.db.
buatDb(resolve(DIR_DATA, 'pembukuan.db'), { usaha: 1, akun: 2, jurnal: 4, jurnal_baris: 9, pengguna: 1 });

const memoriAwal = await import('../src/memori.ts');
memoriAwal.bacaFakta('pemanas@s.whatsapp.net');
memoriAwal.closeMemori();
{
	const db = new DatabaseSync(resolve(DIR_DATA, 'agent.db'));
	db.exec("INSERT INTO profil (jid, isi, diperbarui) VALUES ('a@s.whatsapp.net', '[]', '2026-01-01')");
	db.exec("INSERT INTO profil (jid, isi, diperbarui) VALUES ('b@s.whatsapp.net', '[]', '2026-01-01')");
	db.exec(
		"INSERT INTO arsip (jid, arah, teks, waktu) VALUES ('a@s.whatsapp.net', 'masuk', 'halo', '2026-01-01')",
	);
	db.close();
}

const { backupPaketTool, daftarBackupTool, rencanaPulihkanTool, terapkanPulihkanTool } = await import(
	'../src/tools/backup.ts'
);

// Flue 3: run() mengembalikan string JSON, bukan { output }. Satu pembungkus di
// sini menjaga semua asersi `.output` di bawah tetap berlaku; di Flue 2
// hasilnya sudah { output } sehingga diteruskan apa adanya.
const baca = (r) => {
	// Pemanggil bisa menulis `await baca(tool.run(...))` (Promise masuk) atau
	// `baca(await tool.run(...))` (hasil masuk). Keduanya harus jalan.
	if (r && typeof r.then === 'function') return r.then(baca);
	if (r === undefined) return {};
	if (typeof r !== 'string') return r;
	try {
		return { output: JSON.parse(r) };
	} catch {
		return { output: r };
	}
};

const jalankan = async (tool, data = {}) => baca(await tool.run({ data }));

// ---------------------------------------------------------------------------
bagian('gerbang dev');
{
	for (const [nama, tool] of [
		['backup_paket', backupPaketTool(BIASA)],
		['daftar_backup', daftarBackupTool(BIASA)],
		['rencana_pulihkan', rencanaPulihkanTool(BIASA)],
		['terapkan_pulihkan', terapkanPulihkanTool(BIASA)],
	]) {
		const hasil = await jalankan(tool, { berkas: 'x.abk', kode: '123456' });
		cek(`${nama} menolak non-dev`, hasil.output.ok === false && hasil.output.kode === 'tidak_berhak', hasil.output);
	}
}

// ---------------------------------------------------------------------------
bagian('backup_paket (satu perintah, tanpa mode)');
let namaPaket;
try {
	const hasil = await jalankan(backupPaketTool(DEV));
	cek('backup ok', hasil.output.ok === true, hasil.output);
	cek('lokasi di data/backup', String(hasil.output.berkas).startsWith('data/backup/backup-memori-'), hasil.output.berkas);
	cek('terverifikasi', hasil.output.terverifikasi === true);
	cek('ukuran > 0', hasil.output.ukuran > 0, hasil.output.ukuran);
	cek('paket memori hanya memuat agent', Object.keys(hasil.output.ringkas_db ?? {}).join(',') === 'agent', hasil.output.ringkas_db);
	cek('memakai database uji (2 profil)', hasil.output.ringkas_db?.agent?.profil === 2, hasil.output.ringkas_db);
	cek('pembukuan tidak ikut (sudah di Sheets)', hasil.output.ringkas_db?.pembukuan === undefined, hasil.output.ringkas_db);
	cek('tool tidak lagi menawarkan mode', hasil.output.mode === undefined);

	const jalur = resolve(hasil.output.berkas);
	cek('berkas benar-benar ada', existsSync(jalur));
	namaPaket = hasil.output.berkas.split('/').pop();

	// Tanpa passphrase: paket tetap dibuat, tetapi TIDAK dikirim, dengan alasan
	// yang jelas supaya dev tahu kenapa berkas tidak sampai.
	cek('tanpa passphrase: tidak dikirim', hasil.output.dikirim_ke_wa === false, hasil.output);
	cek(
		'pesan menyebut BACKUP_PASSPHRASE',
		String(hasil.output.alasan_tidak_dikirim).includes('BACKUP_PASSPHRASE'),
		hasil.output.alasan_tidak_dikirim,
	);

	process.env.BACKUP_PASSPHRASE = 'tool-uji';
	const kirim = await jalankan(backupPaketTool(DEV));
	cek('dengan passphrase: masuk antrean WA', kirim.output.dikirim_ke_wa === true, kirim.output);
	delete process.env.BACKUP_PASSPHRASE;

	// -------------------------------------------------------------------------
	bagian('BACKUP_ENABLED=false');
	process.env.BACKUP_ENABLED = 'false';
	const mati = await jalankan(backupPaketTool(DEV));
	cek('ditolak saat mati', mati.output.ok === false && mati.output.kode === 'backup_mati', mati.output);
	process.env.BACKUP_ENABLED = 'true';

	// -------------------------------------------------------------------------
	bagian('daftar_backup');
	const daftar = await jalankan(daftarBackupTool(DEV));
	cek('daftar ok', daftar.output.ok === true);
	cek('jumlah > 0', daftar.output.jumlah > 0, daftar.output.jumlah);
	cek(
		'berisi paket yang baru dibuat',
		daftar.output.paket.some((p) => p.nama === namaPaket),
		daftar.output.paket.map((p) => p.nama),
	);
	cek('tidak membocorkan isi', !JSON.stringify(daftar.output).includes('jurnal_baris'));

	// -------------------------------------------------------------------------
	bagian('rencana -> terapkan');
	const rencana = await jalankan(rencanaPulihkanTool(DEV), { berkas: namaPaket });
	cek('rencana ok', rencana.output.ok === true, rencana.output);
	cek('kode 6 angka', /^\d{6}$/.test(rencana.output.kode), rencana.output.kode);
	cek('pratinjau ikut', Array.isArray(rencana.output.pratinjau), rencana.output.pratinjau);
	cek('catatan menyebut restart', String(rencana.output.catatan).includes('restart'));
	cek('database asli belum berubah', existsSync(resolve(DIR_DATA, 'agent.db')));

	const jahat = await jalankan(rencanaPulihkanTool(DEV), { berkas: '../../etc/passwd' });
	cek('path traversal dipangkas/ditolak', jahat.output.ok === false, jahat.output);

	const hilang = await jalankan(rencanaPulihkanTool(DEV), { berkas: 'backup-ringkas-19990101-000000.abk' });
	cek('paket hilang ditolak', hilang.output.ok === false && hilang.output.kode === 'berkas_tidak_ada', hilang.output);

	const kode = (await jalankan(rencanaPulihkanTool(DEV), { berkas: namaPaket })).output.kode;
	const salah = await jalankan(terapkanPulihkanTool(DEV), { kode: kode === '000000' ? '111111' : '000000' });
	cek('kode salah ditolak', salah.output.ok === false && salah.output.kode === 'kode_salah', salah.output);

	const terapkan = await jalankan(terapkanPulihkanTool(DEV), { kode });
	cek('terapkan ok', terapkan.output.ok === true, terapkan.output);
	cek('staging ada', existsSync(resolve(terapkan.output.disiapkan)));
	cek('penanda boot ada', existsSync('data/restore/rencana.json'));
	cek('catatan menyebut restart', /restart/i.test(String(terapkan.output.catatan)));

	const ulang = await jalankan(terapkanPulihkanTool(DEV), { kode });
	cek('kode tidak bisa dipakai dua kali', ulang.output.ok === false, ulang.output);
} finally {
	bersihkan();
	// Tool daftar_backup membaca tabel outbox (berkas yang gagal terkirim).
	// Koneksi DB harus ditutup dulu, kalau tidak Windows mengunci foldernya.
	const { closeMemori } = await import('../src/memori.ts');
	closeMemori();
	rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
	rmSync('data/restore', { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
	rmSync('data/ctl', { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

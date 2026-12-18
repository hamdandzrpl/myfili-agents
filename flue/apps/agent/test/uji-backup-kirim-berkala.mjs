// Uji job pengiriman backup berkala (src/backup/kirim-berkala.ts).
// Jalankan dari sandbox/: node test/uji-backup-kirim-berkala.mjs
//
// Yang dibuktikan:
//   1. Tidak ada paket baru -> tidak ada baris antrean, tidak ada pesan.
//   2. Run pertama menandai paket lama 'dasar' dan hanya mengirim yang terbaru.
//   3. Paket baru -> tepat satu berkas per putaran (4 paket baru = 4 putaran).
//   4. Mode lengkap tidak pernah diambil.
//   5. Tanpa BACKUP_PASSPHRASE -> tidak ada yang diantrekan.
//   6. Paket > 20 MB -> 'terlalu_besar' + satu pemberitahuan.
//   7. Baris 'antre' basi -> 'gagal', berhenti di 3 percobaan dengan satu pesan.
//   8. Catatan dibaca dari database: setelah "restart" paket tidak dikirim ulang.

// Flue 3: run() mengembalikan string JSON, bukan { output }. Pembungkus ini
// menjaga asersi `.output` tetap berlaku; di Flue 2 hasilnya sudah { output }
// sehingga diteruskan apa adanya.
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

import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-kirim-berkala');
const DIR_BACKUP = resolve('data', 'backup');

process.env.BACKUP_ENABLED = 'true';
process.env.BACKUP_TUJUAN = 'lokal';
process.env.WA_DEV_NUMBER = '628123000111';
process.env.BACKUP_PASSPHRASE = 'frasa-uji-berkala';
process.env.MEMORI_DB = resolve(AKAR, 'agent.db');
// Uji lama mengasumsikan kirim tiap jam; jadwal kirim diuji terpisah di bawah.
process.env.BACKUP_KIRIM_JAM = '1';

rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

// Paket lama di data/backup tidak boleh tersentuh; hanya berkas uji yang dibuang.
const sebelum = new Set(existsSync(DIR_BACKUP) ? readdirSync(DIR_BACKUP) : []);
mkdirSync(DIR_BACKUP, { recursive: true });

const { kirimBerkala } = await import('../src/backup/kirim-berkala.ts');
const {
	ambilOutbox,
	bacaBackupTerkirim,
	closeMemori,
	tandaiBackupTerkirim,
	tandaiTerkirim,
} = await import('../src/memori.ts');

const buat = (nama, ukuran = 512) => {
	const jalur = resolve(DIR_BACKUP, nama);
	writeFileSync(jalur, Buffer.alloc(ukuran, 1));
	return jalur;
};
const barisBackup = () => ambilOutbox(50).filter((b) => b.jenis === 'backup');
const barisTeks = () => ambilOutbox(50).filter((b) => b.jenis === 'teks');

// ---------------------------------------------------------------------------
bagian('run pertama: paket lama ditandai dasar, satu terbaru dikirim');
{
	buat('backup-ringkas-20261201-000000.abk');
	buat('backup-ringkas-20261202-000000.abk');
	buat('backup-ringkas-20261203-000000.abk'); // terbaru
	const hasil = kirimBerkala();
	cek('satu paket dikirim', hasil.dikirim === true, hasil);
	cek('yang dikirim paket terbaru', hasil.dikirim && hasil.nama === 'backup-ringkas-20261203-000000.abk', hasil.nama);
	cek('dua paket lama jadi dasar', hasil.dasar === 2, hasil.dasar);
	cek('tepat satu baris berkas di antrean', barisBackup().length === 1, barisBackup().length);
	cek('status antre dicatat', bacaBackupTerkirim('backup-ringkas-20261203-000000.abk')?.status === 'antre');
	cek('paket lama berstatus dasar', bacaBackupTerkirim('backup-ringkas-20261201-000000.abk')?.status === 'dasar');
}

// ---------------------------------------------------------------------------
bagian('putaran berikutnya tanpa paket baru: diam total');
{
	const hasil = kirimBerkala();
	cek('tidak mengirim', hasil.dikirim === false && hasil.alasan === 'tidak_ada_baru', hasil);
	cek('tidak ada baris berkas tambahan', barisBackup().length === 1, barisBackup().length);
}

// ---------------------------------------------------------------------------
bagian('empat paket baru: tetap satu berkas per putaran');
{
	tandaiBackupTerkirim('backup-ringkas-20261203-000000.abk');
	tandaiTerkirim(barisBackup()[0].id);

	buat('backup-ringkas-20261204-000000.abk');
	buat('backup-ringkas-20261205-000000.abk');
	buat('backup-ringkas-20261206-000000.abk');
	buat('backup-ringkas-20261207-000000.abk');
	// Mode lengkap paling baru: tidak boleh pernah diambil.
	buat('backup-lengkap-20261208-000000.abk');

	const urutan = [];
	for (let i = 0; i < 4; i += 1) {
		const hasil = kirimBerkala();
		urutan.push(hasil.dikirim ? hasil.nama : hasil.alasan);
		if (hasil.dikirim) {
			// Satu berkas menunggu per putaran. Baris yang sudah terkirim tidak
			// lagi muncul di ambilOutbox, jadi hitungannya tetap 1.
			cek(`putaran ${i + 1} satu berkas menunggu`, barisBackup().length === 1, barisBackup().length);
			tandaiBackupTerkirim(hasil.nama);
			tandaiTerkirim(barisBackup().at(-1).id);
		}
	}
	cek('empat paket terkirim satu per satu', urutan.join(',') === [
		'backup-ringkas-20261207-000000.abk',
		'backup-ringkas-20261206-000000.abk',
		'backup-ringkas-20261205-000000.abk',
		'backup-ringkas-20261204-000000.abk',
	].join(','), urutan);
	cek('mode lengkap tidak pernah masuk antrean', barisBackup().every((b) => !String(b.berkas).includes('lengkap')));
	cek('mode lengkap tidak tercatat', bacaBackupTerkirim('backup-lengkap-20261208-000000.abk') === undefined);
}

// ---------------------------------------------------------------------------
bagian('tanpa passphrase: tidak ada yang diantrekan');
{
	buat('backup-ringkas-20261209-000000.abk');
	delete process.env.BACKUP_PASSPHRASE;
	const sebelumBerkas = barisBackup().length;
	const hasil = kirimBerkala();
	cek('ditolak tanpa passphrase', hasil.dikirim === false && hasil.alasan === 'tanpa_passphrase', hasil);
	cek('tidak ada baris berkas baru', barisBackup().length === sebelumBerkas, barisBackup().length);
	cek('paket baru tidak tercatat terkirim', bacaBackupTerkirim('backup-ringkas-20261209-000000.abk') === undefined, 'antre');
}

// ---------------------------------------------------------------------------
bagian('paket > 20 MB: terlalu_besar + satu pemberitahuan');
{
	process.env.BACKUP_PASSPHRASE = 'frasa-uji-berkala';
	const besar = 'backup-ringkas-20261210-000000.abk';
	buat(besar, 20 * 1024 * 1024 + 1);
	const sebelumTeks = barisTeks().length;
	const hasil = kirimBerkala();
	cek('ditolak karena terlalu besar', hasil.dikirim === false && hasil.alasan === 'terlalu_besar', hasil);
	cek('status terlalu_besar', bacaBackupTerkirim(besar)?.status === 'terlalu_besar', bacaBackupTerkirim(besar));
	cek('satu pemberitahuan teks', barisTeks().length === sebelumTeks + 1, barisTeks().length);
	cek('pemberitahuan menyebut nama paket', String(barisTeks().at(-1)?.teks).includes(besar), barisTeks().at(-1)?.teks);
	cek('paket besar tidak pernah jadi antrean berkas', barisBackup().every((b) => !String(b.berkas).includes(besar)));
	rmSync(resolve(DIR_BACKUP, besar), { force: true });
}

// ---------------------------------------------------------------------------
bagian('baris antre basi: gagal, berhenti di 3 percobaan');
{
	const { DatabaseSync } = await import('node:sqlite');
	const { catatBackup } = await import('../src/memori.ts');
	// Paket 09 (dibuat di bagian tanpa passphrase) bukan fokus di sini.
	catatBackup('backup-ringkas-20261209-000000.abk', 'dasar');

	const macet = 'backup-ringkas-20261211-000000.abk';
	buat(macet);
	const tua = new Date(Date.now() - 7 * 60 * 60 * 1000).toISOString();
	const mundurkan = () => {
		const d = new DatabaseSync(process.env.MEMORI_DB);
		d.prepare('UPDATE backup_terkirim SET terakhir = ? WHERE nama = ?').run(tua, macet);
		d.close();
	};
	// Tiru channel: sesudah sendMessage sukses, baris outbox paket ditandai
	// terkirim. Tanpa ini, outbox yang masih menunggu membuat baris 'antre'
	// tidak pernah dianggap basi.
	const tandaiOutboxPaket = () => {
		for (const b of barisBackup()) if (String(b.berkas).includes(macet)) tandaiTerkirim(b.id);
	};
	// Baris 'antre' yang tidak punya outbox menunggu: proses mati sesudah
	// mencatat 'antre' tetapi sebelum sendMessage sempat jalan.
	catatBackup(macet, 'antre', 0);
	mundurkan();

	const sebelumTeks = barisTeks().length;

	// Putaran 1: antre basi -> gagal 1, tidak dicoba ulang di putaran yang sama.
	kirimBerkala();
	cek('percobaan naik ke 1 dan jadi gagal', bacaBackupTerkirim(macet)?.status === 'gagal' && bacaBackupTerkirim(macet)?.percobaan === 1, bacaBackupTerkirim(macet));
	cek('tidak ada pemberitahuan di percobaan 1', barisTeks().length === sebelumTeks, barisTeks().length);

	// Putaran 2: 'gagal' dengan percobaan < 3 dicoba lagi -> antre; channel
	// kemudian menandai terkirim.
	const putaran2 = kirimBerkala();
	cek('putaran 2 mencoba lagi paket yang sama', putaran2.dikirim === true && putaran2.nama === macet, putaran2);
	cek('status kembali antre di percobaan 1', bacaBackupTerkirim(macet)?.status === 'antre', bacaBackupTerkirim(macet));
	tandaiOutboxPaket();

	// Putaran 3: antrean (dibuat 7 jam lalu) basi lagi -> gagal 2.
	mundurkan();
	kirimBerkala();
	cek('percobaan 2', bacaBackupTerkirim(macet)?.status === 'gagal' && bacaBackupTerkirim(macet)?.percobaan === 2, bacaBackupTerkirim(macet));
	cek('belum ada pemberitahuan di percobaan 2', barisTeks().length === sebelumTeks, barisTeks().length);

	// Putaran 4: dicoba lagi -> antre.
	const putaran4 = kirimBerkala();
	cek('putaran 4 mencoba lagi', putaran4.dikirim === true && putaran4.nama === macet, putaran4);
	tandaiOutboxPaket();

	// Putaran 5: antrean basi -> gagal 3 dan BERHENTI dengan satu pemberitahuan.
	mundurkan();
	kirimBerkala();
	cek('percobaan 3 berhenti (gagal)', bacaBackupTerkirim(macet)?.status === 'gagal' && bacaBackupTerkirim(macet)?.percobaan === 3, bacaBackupTerkirim(macet));
	cek('satu pemberitahuan berhenti', barisTeks().length === sebelumTeks + 1, barisTeks().length);
	cek('pemberitahuan menyebut gagal 3x', String(barisTeks().at(-1)?.teks).includes('3x'), barisTeks().at(-1)?.teks);

	const diam = kirimBerkala();
	cek('berhenti mencoba setelah 3', diam.dikirim === false, diam);
}

// ---------------------------------------------------------------------------
bagian('restart: catatan dibaca dari database');
{
	closeMemori();
	const hasil = kirimBerkala();
	cek('setelah buka ulang DB tetap tidak mengirim', hasil.dikirim === false && hasil.alasan === 'tidak_ada_baru', hasil);
	cek('tidak ada baris berkas tambahan', barisBackup().every((b) => !String(b.berkas).includes('20261207')), barisBackup().length);
	closeMemori();
}

// ---------------------------------------------------------------------------
bagian('backup mati / tanpa nomor dev');
{
	process.env.BACKUP_ENABLED = 'false';
	cek('backup mati dilewati', kirimBerkala().alasan === 'backup_mati');
	process.env.BACKUP_ENABLED = 'true';
	const nomor = process.env.WA_DEV_NUMBER;
	delete process.env.WA_DEV_NUMBER;
	cek('tanpa nomor dev dilewati', kirimBerkala().alasan === 'tanpa_tujuan');
	process.env.WA_DEV_NUMBER = nomor;
}

// ---------------------------------------------------------------------------
bagian('backup_paket manual tidak dikirim ulang oleh kirimBerkala');
{
	const { backupPaketTool } = await import('../src/tools/backup.ts');
	const { catatBackup, bacaBackupTerkirim } = await import('../src/memori.ts');

	const hasil = await baca(backupPaketTool('628123000111@s.whatsapp.net').run({ data: { mode: 'ringkas' } }));
	cek('tool backup_paket ok', hasil.output.ok === true, hasil.output);
	cek('tool mengantrekan ke WhatsApp', hasil.output.dikirim_ke_wa === true, hasil.output);
	const nama = String(hasil.output.berkas).split('/').pop();
	cek('paket manual tercatat antre', bacaBackupTerkirim(nama)?.status === 'antre', bacaBackupTerkirim(nama));

	// Putaran berikutnya: paket ini TIDAK boleh masuk antrean kedua kali.
	const putaran = kirimBerkala();
	cek('kirimBerkala tidak mengambil paket manual', !(putaran.dikirim && putaran.nama === nama), putaran);
	const barisPaket = barisBackup().filter((b) => String(b.berkas).includes(nama));
	cek('tetap satu baris antrean untuk paket manual', barisPaket.length === 1, barisPaket.length);

	// Kalau kirim gagal, status tidak boleh 'antre' (berkas tidak pantas
	// dianggap sudah masuk antrean).
	delete process.env.BACKUP_PASSPHRASE;
	const gagalKirim = await baca(backupPaketTool('628123000111@s.whatsapp.net').run({ data: { mode: 'ringkas' } }));
	process.env.BACKUP_PASSPHRASE = 'frasa-uji-berkala';
	cek('kirim gagal tetap tidak dicatat antre', gagalKirim.output.dikirim_ke_wa === false, gagalKirim.output);
	const namaGagal = String(gagalKirim.output.berkas).split('/').pop();
	cek('paket gagal kirim tanpa catatan', bacaBackupTerkirim(namaGagal) === undefined, bacaBackupTerkirim(namaGagal));
	closeMemori();
}

// ---------------------------------------------------------------------------
// Bersihkan: hanya berkas uji (yang tidak ada di snapshot awal).
for (const nama of readdirSync(DIR_BACKUP)) {
	if (sebelum.has(nama)) continue;
	rmSync(resolve(DIR_BACKUP, nama), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

console.log(gagal === 0 ? '\nSEMUA UJI KIRIM BERKALA LULUS' : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

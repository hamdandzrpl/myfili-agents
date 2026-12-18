// Uji jalur masuk paket backup (.abk) dari WhatsApp + pemulihan NYATA.
// Jalankan dari sandbox/: node test/uji-impor-abk.mjs
//
// Yang dibuktikan:
//   1. Validasi nama, ukuran, dan kepala BKP1 (berkas tidak terenkripsi ditolak).
//   2. Simpan ke data/backup/ tidak menimpa paket bernama sama (akhiran -2).
//   3. Paket yang tersimpan muncul di daftar_backup.
//   4. rencana_pulihkan memberi kode 6 angka + pratinjau; kode salah ditolak
//      tanpa mengubah data.
//   5. Kode benar menyiapkan staging data/restore/<stamp>/.
//   6. pulihkan-boot.mjs benar-benar menukar data, dan jumlah baris tiap tabel
//      SAMA dengan manifest.ringkas_db paket.
//   7. Paket dengan passphrase berbeda ditolak dan data tidak berubah.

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

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-impor-abk');
const DIR_DATA = resolve(AKAR, 'data');
const DIR_PAKET = resolve(AKAR, 'paket');

process.env.MEMORI_DB = resolve(DIR_DATA, 'agent.db');
process.env.BUKU_DB = resolve(DIR_DATA, 'pembukuan.db');
process.env.WA_DEV_NUMBER = '628123000222';
process.env.BACKUP_ENABLED = 'true';

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
for (const sisa of ['data/restore', 'data/ctl', 'data/uji-kembalikan-pulih']) {
	rmSync(sisa, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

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
mkdirSync(DIR_PAKET, { recursive: true });
buatDb(resolve(DIR_DATA, 'agent.db'), { profil: 5, arsip: 9, outbox: 2, tugas: 1, job: 3 });
buatDb(resolve(DIR_DATA, 'pembukuan.db'), { usaha: 1, akun: 6, jurnal: 12, jurnal_baris: 30, pengguna: 2 });
// Flue 3: percakapan disimpan per berkas di data/agents/, bukan flue.db.

process.env.BACKUP_PASSPHRASE = 'frasa-backup-asli';
const { buatPaket } = await import('../src/backup/paket.ts');
const { simpanPaketMasuk, keteranganPaketMasuk } = await import('../src/backup/impor-abk.ts');
const { daftarPaket, ukuranTeks } = await import('../src/backup/paket.ts');
const { rencanaPulihkan, terapkanPulihkan, PulihError } = await import('../src/backup/pulihkan.ts');
const { daftarBackupTool, rencanaPulihkanTool, terapkanPulihkanTool } = await import('../src/tools/backup.ts');

const paket = buatPaket({ mode: 'ringkas', dirData: DIR_DATA, dirTujuan: DIR_PAKET });
cek('paket uji dibuat', paket.ok === true, paket.jalur);
const namaPaket = paket.jalur.split(/[\\/]/).pop();
const isiPaket = readFileSync(paket.jalur);

const buatUji = (nama, data) => simpanPaketMasuk(nama, data);

// ---------------------------------------------------------------------------
bagian('validasi nama/ukuran/kepala BKP1');
{
	const namaBuruk = buatUji('catatan.txt', isiPaket);
	cek('nama tidak sesuai pola ditolak', namaBuruk.ok === false, namaBuruk);

	const tanpaKepala = buatUji(namaPaket, Buffer.alloc(1024, 1));
	cek('tanpa kepala BKP1 ditolak', tanpaKepala.ok === false, tanpaKepala);
	cek('alasan menyebut BKP1', String(tanpaKepala.alasan).includes('BKP1'), tanpaKepala.alasan);

	const kosong = buatUji(namaPaket, Buffer.alloc(0));
	cek('berkas kosong ditolak', kosong.ok === false, kosong);

	const besar = Buffer.concat([Buffer.from('BKP1'), Buffer.alloc(20 * 1024 * 1024, 2)]);
	const terlaluBesar = buatUji(namaPaket, besar);
	cek('lebih dari 20 MB ditolak', terlaluBesar.ok === false, terlaluBesar);
}

// ---------------------------------------------------------------------------
bagian('simpan ke data/backup tanpa menimpa');
{
	// Paket asli di data/backup/ dengan nama sama: unggahan harus memakai -2.
	const dirBackup = resolve('data', 'backup');
	mkdirSync(dirBackup, { recursive: true });
	const asli = resolve(dirBackup, namaPaket);
	const isiAsli = Buffer.from('BKP1-asli-tidak-boleh-tertimpa');
	writeFileSync(asli, isiAsli);

	const hasil = simpanPaketMasuk(namaPaket, isiPaket);
	cek('diterima', hasil.ok === true, hasil);
	cek('disimpan dengan akhiran -2', hasil.ok && hasil.nama === namaPaket.replace(/\.abk$/, '-2.abk'), hasil.nama);
	cek('ukuran dilaporkan', hasil.ok && hasil.ukuran === isiPaket.length, hasil.ukuran);
	cek('paket asli tidak tertimpa', readFileSync(asli).equals(isiAsli));
	cek('berkas baru ada di data/backup', existsSync(resolve(dirBackup, hasil.nama)));

	// Pola nama dengan akhiran -2 ditolak oleh validasi nama (bukan hasil
	// buatPaket). Cukup dipastikan tidak menimpa paket sah.
	const terimaKedua = simpanPaketMasuk(namaPaket, isiPaket);
	cek('unggahan kedua memakai -3', terimaKedua.ok && terimaKedua.nama === namaPaket.replace(/\.abk$/, '-3.abk'), terimaKedua.nama);

	cek('keterangan sukses menyebut nama', keteranganPaketMasuk(hasil).includes(hasil.nama));
	cek('keterangan penolakan memuat alasan', keteranganPaketMasuk({ ok: false, alasan: 'x' }).includes('ditolak'));
}

// ---------------------------------------------------------------------------
bagian('paket yang diterima muncul di daftar_backup');
{
	const hasil = await baca(daftarBackupTool('628123000222@s.whatsapp.net').run({ data: {} }));
	const nama = hasil.output.paket.map((p) => p.nama);
	cek('paket terkirim terdaftar', nama.some((n) => n === namaPaket.replace(/\.abk$/, '-2.abk')), nama);
	cek('hanya mode ringkas yang relevan', hasil.output.paket.every((p) => ['ringkas', 'lengkap', 'folder'].includes(p.mode)));
}

// ---------------------------------------------------------------------------
bagian('rencana_pulihkan: kode + pratinjau');
let kode;
{
	const tool = rencanaPulihkanTool('628123000222@s.whatsapp.net');
	const hasil = await baca(tool.run({ data: { berkas: namaPaket.replace(/\.abk$/, '-2.abk') } }));
	cek('rencana ok', hasil.output.ok === true, hasil.output);
	kode = hasil.output.kode;
	cek('kode 6 angka', /^\d{6}$/.test(kode), kode);
	const preview = hasil.output.pratinjau.find((p) => p.nama === 'pembukuan');
	cek('pratinjau backup 12 jurnal', preview?.backup?.jurnal === 12, preview);
	cek('pratinjau format 6 kolom', typeof preview?.backup?.akun === 'number', preview);
}

// ---------------------------------------------------------------------------
bagian('kode salah: data tidak berubah');
{
	const sebelum = readFileSync(resolve(DIR_DATA, 'pembukuan.db'));
	const salah = kode === '000000' ? '111111' : '000000';
	let kodeGalat;
	try {
		terapkanPulihkan(salah, '628123000222@s.whatsapp.net');
	} catch (error) {
		kodeGalat = error instanceof PulihError ? error.kode : `bukan_PulihError:${error}`;
	}
	cek('kode salah ditolak', kodeGalat === 'kode_salah', kodeGalat);
	cek('database tidak berubah', sebelum.equals(readFileSync(resolve(DIR_DATA, 'pembukuan.db'))));
	cek('tidak ada staging dibuat', !existsSync('data/restore/rencana.json'));
}

// ---------------------------------------------------------------------------
bagian('kode benar: staging disiapkan');
let stamp;
{
	const tool = terapkanPulihkanTool('628123000222@s.whatsapp.net');
	const hasil = await baca(tool.run({ data: { kode } }));
	cek('terapkan ok', hasil.output.ok === true, hasil.output);
	stamp = String(hasil.output.disiapkan ?? '').split('/').pop();
	cek('staging ada', stamp && existsSync(resolve('data/restore', stamp)), stamp);
	cek('penanda rencana ditulis', existsSync('data/restore/rencana.json'));
	cek('data asli masih di tempat', existsSync(resolve(DIR_DATA, 'pembukuan.db')));
}

// ---------------------------------------------------------------------------
bagian('pulihkan-boot: tukar data dan bandingkan jumlah baris');
{
	// pulihkan-boot menukar folder `data/` relatif terhadap cwd. Supaya data
	// asli sandbox tidak tersentuh, jalankan di folder kerja terpisah yang hanya
	// berisi staging hasil terapkanPulihkan.
	const KERJA = resolve('data/uji-kembalikan-pulih');
	rmSync(KERJA, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
	mkdirSync(resolve(KERJA, 'data'), { recursive: true });

	const { readdirSync } = await import('node:fs');
	const salinPohon = (dari, ke) => {
		mkdirSync(ke, { recursive: true });
		for (const f of readdirSync(dari, { withFileTypes: true })) {
			const a = resolve(dari, f.name);
			const b = resolve(ke, f.name);
			if (f.isDirectory()) salinPohon(a, b);
			else copyFileSync(a, b);
		}
	};
	salinPohon(resolve('data', 'restore'), resolve(KERJA, 'data', 'restore'));
	// Penanda "data lama": harus ikut pindah ke data.sebelum-pulih-<stamp>/.
	writeFileSync(resolve(KERJA, 'data', 'penanda-lama.txt'), 'data lama sebelum pulih');

	const skrip = resolve('pulihkan-boot.mjs');
	const hasil = spawnSync(process.execPath, [skrip], { cwd: KERJA, encoding: 'utf8' });
	cek('pulihkan-boot keluar tanpa galat', hasil.status === 0, { status: hasil.status, err: hasil.stderr });
	cek('laporan sukses ditulis', existsSync(resolve(KERJA, 'data', 'restore', 'laporan.json')));

	const laporan = JSON.parse(readFileSync(resolve(KERJA, 'data', 'restore', 'laporan.json'), 'utf8'));
	cek('laporan ok', laporan.ok === true, laporan);
	cek('penanda rencana dibuang', !existsSync(resolve(KERJA, 'data', 'restore', 'rencana.json')));
	const cadangan = resolve(KERJA, `data.sebelum-pulih-${laporan.stamp}`);
	cek('data lama disimpan di samping data/', existsSync(cadangan), cadangan);
	cek('data lama benar-benar berisi isi lama', existsSync(resolve(cadangan, 'penanda-lama.txt')));

	const manifest = paket.manifest;
	let cocok = true;
	let diperiksa = 0;
	for (const nama of ['pembukuan', 'agent']) {
		const jalur = resolve(KERJA, 'data', `${nama}.db`);
		if (!existsSync(jalur)) {
			if (Object.keys(manifest.ringkas_db[nama] ?? {}).length > 0) {
				cocok = false;
				cek(`database ${nama}.db hasil pulih ada`, false, jalur);
			}
			continue;
		}
		const d = new DatabaseSync(jalur, { readOnly: true });
		for (const [tabel, jumlah] of Object.entries(manifest.ringkas_db[nama] ?? {})) {
			let n;
			try {
				n = Number(d.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get().n);
			} catch {
				n = -1;
			}
			diperiksa += 1;
			if (n !== jumlah) {
				cocok = false;
				cek(`baris ${nama}.${tabel} sama dengan manifest`, false, { harap: jumlah, dapat: n });
			}
		}
		d.close();
	}
	cek('tabel yang dibandingkan minimal 10', diperiksa >= 10, diperiksa);
	cek('semua jumlah baris sama dengan manifest', cocok);
	rmSync(KERJA, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

// ---------------------------------------------------------------------------
bagian('passphrase berbeda: ditolak, data tidak berubah');
{
	const lain = resolve(DIR_PAKET, 'backup-ringkas-20990101-000000.abk');
	// Paket dibuat dengan frasa lain, lalu diletakkan di data/backup/.
	process.env.BACKUP_PASSPHRASE = 'frasa-berbeda';
	// buatPaket menulis ke dirTujuan; arahkan ke DIR_PAKET lain lalu salin.
	const tmp = resolve(AKAR, 'lain');
	const buatLain = buatPaket({ mode: 'ringkas', dirData: DIR_DATA, dirTujuan: tmp });
	copyFileSync(buatLain.jalur, lain);
	process.env.BACKUP_PASSPHRASE = 'frasa-backup-asli';

	const sebelum = readFileSync(resolve(DIR_DATA, 'pembukuan.db'));
	let kodeGalat;
	try {
		rencanaPulihkan(lain, '628123000222@s.whatsapp.net');
	} catch (error) {
		kodeGalat = error instanceof PulihError ? error.kode : `bukan_PulihError:${error}`;
	}
	cek('paket frasa berbeda ditolak', kodeGalat === 'paket_rusak', kodeGalat);
	cek('data tidak berubah', sebelum.equals(readFileSync(resolve(DIR_DATA, 'pembukuan.db'))));
	rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

// ---------------------------------------------------------------------------
// Bersihkan hanya berkas uji di data/backup.
const dirBackup = resolve('data', 'backup');
for (const akhiran of ['', '-2', '-3']) {
	const jalur = resolve(dirBackup, namaPaket.replace(/\.abk$/, `${akhiran}.abk`));
	if (existsSync(jalur)) rmSync(jalur, { force: true });
}
rmSync(resolve(DIR_DATA, '..', 'paket'), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
// Tool daftar_backup sekarang membaca tabel outbox di DB memori; koneksinya
// harus ditutup sebelum folder uji dihapus (Windows mengunci berkas).
const { closeMemori } = await import('../src/memori.ts');
closeMemori();
for (const sisa of ['data/restore', 'data/ctl']) {
	rmSync(sisa, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

console.log(gagal === 0 ? '\nSEMUA UJI IMPOR ABK LULUS' : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

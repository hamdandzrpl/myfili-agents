// Uji backup dan restore data/pembukuan.db.
// Jalankan dari sandbox/: node test/uji-backup.mjs
//
// Yang dibuktikan:
// 1. Backup (VACUUM INTO) menghasilkan file SQLite utuh yang bisa dibuka.
// 2. Restore ke folder bersih menghasilkan jumlah baris dan saldo yang sama.
// 3. Retensi: hanya sejumlah backup terakhir yang disimpan.
// 4. Backup TIDAK bisa dikirim lewat WhatsApp (path ditolak).
//
// Ini yang membuktikan klaim "backup/restore lolos" — bukan sekadar file ada.

import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

process.env.BUKU_DB = 'data/uji-backup.db';
process.env.BUKU_ENABLED = 'true';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-backup.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}
rmSync('data/backup', { recursive: true, force: true });

const { DatabaseSync } = await import('node:sqlite');
const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const { aturUsahaTool, catatTransaksiTool } = await import('../src/tools/buku.ts');
const { backupBukuTool, saldoAwalTool, transferKasTool } = await import('../src/tools/buku-admin.ts');
const { backupBuku, MAKS_BACKUP, periksaBuku, totalDebitBuku } = await import('../src/buku/administrasi.ts');
const { saldoKas } = await import('../src/buku/laporan.ts');
const { periksaBerkasKeluar } = await import('../src/buku/berkas.ts');

const OWNER = '628111222333@s.whatsapp.net';

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}

function bagian(judul) {
	console.log(`\n== ${judul} ==`);
}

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
bagian('data uji');
{
	const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Backup', jenis_usaha: 'dagang' });
	cek('usaha dibuat', setup.output.ok === true, setup.output.ok);

	const awal = await jalankan(saldoAwalTool(OWNER), {
		akun: [
			{ nama: 'Kas', jumlah: 3_000_000 },
			{ nama: 'Bank', jumlah: 7_000_000 },
			{ nama: 'Hutang Usaha', jumlah: 2_000_000 },
		],
		tanggal: '2026-11-01',
	});
	cek('saldo awal dibuat', awal.output.ok === true, awal.output.modal);

	const transaksi = [
		{ jenis: 'masuk', jumlah: 1_500_000, kategori: 'penjualan', keterangan: 'Jual barang' },
		{ jenis: 'keluar', jumlah: 400_000, kategori: 'pembelian', keterangan: 'Kulakan' },
		{ jenis: 'keluar', jumlah: 95_000, kategori: 'konsumsi', keterangan: 'Makan siang' },
	];
	for (const t of transaksi) {
		const hasil = await jalankan(catatTransaksiTool(OWNER), { ...t, tanggal: '2026-11-05' });
		cek(`catat ${t.keterangan}`, hasil.output.ok === true, hasil.output.nomor);
	}

	const transfer = await jalankan(transferKasTool(OWNER), {
		dari: 'Bank',
		ke: 'Kas',
		jumlah: 500_000,
		biaya_admin: 2_500,
		tanggal: '2026-11-06',
		keterangan: 'Tarik tunai',
	});
	cek('transfer dengan biaya admin', transfer.output.ok === true, transfer.output.nomor);
}

// ---------------------------------------------------------------------------
bagian('keadaan sebelum backup');
const sebelum = {};
{
	const k = koneksiBuku();
	sebelum.jurnal = Number(k.prepare('SELECT COUNT(*) AS n FROM jurnal').get()?.n ?? 0);
	sebelum.baris = Number(k.prepare('SELECT COUNT(*) AS n FROM jurnal_baris').get()?.n ?? 0);
	sebelum.audit = Number(k.prepare('SELECT COUNT(*) AS n FROM audit').get()?.n ?? 0);
	sebelum.akun = Number(k.prepare('SELECT COUNT(*) AS n FROM akun').get()?.n ?? 0);
	sebelum.kategori = Number(k.prepare('SELECT COUNT(*) AS n FROM kategori').get()?.n ?? 0);
	sebelum.pengguna = Number(k.prepare('SELECT COUNT(*) AS n FROM pengguna').get()?.n ?? 0);
	sebelum.saldoKas = saldoKas(1).total;
	sebelum.debit = totalDebitBuku(1);
	sebelum.periksa = periksaBuku(1).bersih;

	cek('ada jurnal untuk diuji', sebelum.jurnal >= 5, sebelum.jurnal);
	cek('buku bersih sebelum backup', sebelum.periksa === true, sebelum.periksa);
	cek('saldo kas tercatat', sebelum.saldoKas > 0, sebelum.saldoKas);
	console.log(
		`  jurnal=${sebelum.jurnal} baris=${sebelum.baris} audit=${sebelum.audit} kas=${sebelum.saldoKas} debit=${sebelum.debit}`,
	);
}

// ---------------------------------------------------------------------------
bagian('backup');
let jalurBackup = '';
{
	const backup = await jalankan(backupBukuTool(OWNER));
	cek('backupBukuTool ok', backup.output.ok === true, backup.output);
	jalurBackup = backup.output.berkas;
	cek('berkas backup ada', existsSync(jalurBackup), jalurBackup);
	cek('ukuran backup > 0', statSync(jalurBackup).size > 0, statSync(jalurBackup).size);
	cek('backup menyebut ukuran', backup.output.ukuran > 0, backup.output.ukuran);

	// Header SQLite: "SQLite format 3\0"
	const { readFileSync } = await import('node:fs');
	const kepala = readFileSync(jalurBackup).subarray(0, 16).toString('latin1');
	cek('berkas backup adalah SQLite', kepala.startsWith('SQLite format 3'), kepala.slice(0, 12));
}

// ---------------------------------------------------------------------------
bagian('restore ke folder bersih');
{
	// Simulasi: server hilang, backup disalin ke folder baru, lalu dibuka.
	const folder = resolve('data', 'restore-uji');
	rmSync(folder, { recursive: true, force: true });
	mkdirSync(folder, { recursive: true });
	const salinan = resolve(folder, 'pembukuan.db');
	copyFileSync(jalurBackup, salinan);

	const db = new DatabaseSync(salinan);
	const pulih = {
		jurnal: Number(db.prepare('SELECT COUNT(*) AS n FROM jurnal').get()?.n ?? 0),
		baris: Number(db.prepare('SELECT COUNT(*) AS n FROM jurnal_baris').get()?.n ?? 0),
		audit: Number(db.prepare('SELECT COUNT(*) AS n FROM audit').get()?.n ?? 0),
		akun: Number(db.prepare('SELECT COUNT(*) AS n FROM akun').get()?.n ?? 0),
		kategori: Number(db.prepare('SELECT COUNT(*) AS n FROM kategori').get()?.n ?? 0),
		pengguna: Number(db.prepare('SELECT COUNT(*) AS n FROM pengguna').get()?.n ?? 0),
	};
	const balance = db
		.prepare(
			`SELECT COALESCE(SUM(b.debit), 0) AS debit, COALESCE(SUM(b.kredit), 0) AS kredit
			 FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id
			 WHERE j.status = 'final'`,
		)
		.get();
	const akunKas = db
		.prepare(
			`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS total
			 FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE a.is_kas = 1 AND j.status = 'final'`,
		)
		.get();
	const versi = db.prepare('PRAGMA user_version').get();
	const namaUsaha = db.prepare('SELECT nama FROM usaha').get();
	db.close();

	cek('jurnal sama setelah restore', pulih.jurnal === sebelum.jurnal, { asli: sebelum.jurnal, pulih: pulih.jurnal });
	cek('baris jurnal sama', pulih.baris === sebelum.baris, { asli: sebelum.baris, pulih: pulih.baris });
	cek('audit sama', pulih.audit === sebelum.audit, { asli: sebelum.audit, pulih: pulih.audit });
	cek('akun sama', pulih.akun === sebelum.akun, { asli: sebelum.akun, pulih: pulih.akun });
	cek('kategori sama', pulih.kategori === sebelum.kategori, { asli: sebelum.kategori, pulih: pulih.kategori });
	cek('pengguna sama', pulih.pengguna === sebelum.pengguna, { asli: sebelum.pengguna, pulih: pulih.pengguna });
	cek('debit = kredit setelah restore', Number(balance.debit) === Number(balance.kredit), balance);
	cek('total debit sama', Number(balance.debit) === sebelum.debit, { asli: sebelum.debit, pulih: Number(balance.debit) });
	cek('saldo kas sama', Number(akunKas.total) === sebelum.saldoKas, { asli: sebelum.saldoKas, pulih: Number(akunKas.total) });
	cek('user_version ikut tersalin', Number(versi?.user_version) === 6, versi?.user_version);
	cek('nama usaha ikut tersalin', namaUsaha?.nama === 'Toko Backup', namaUsaha?.nama);

	// Bukti tambahan: database hasil restore bisa dipakai sebagai BUKU_DB baru.
	const { spawnSync } = await import('node:child_process');
	writeFileSync(
		resolve(folder, 'cek.mjs'),
		`process.env.BUKU_DB = ${JSON.stringify(salinan)};
process.env.BUKU_ENABLED = 'true';
const lap = await import(${JSON.stringify(new URL('../src/buku/laporan.ts', import.meta.url).href)});
const db = await import(${JSON.stringify(new URL('../src/buku/db.ts', import.meta.url).href)});
const hasil = lap.saldoKas(1);
const periksa = (await import(${JSON.stringify(new URL('../src/buku/administrasi.ts', import.meta.url).href)})).periksaBuku(1);
const keluaran = JSON.stringify({ saldo: hasil.total, bersih: periksa.bersih, jurnal: periksa.balance.jumlah_jurnal });
db.tutupBukuDb();
const { writeFileSync } = await import('node:fs');
writeFileSync(${JSON.stringify(resolve(folder, 'hasil.json'))}, keluaran);
`,
	);
	// Pipa stdio diblokir sandbox, jadi anak menulis hasil ke berkas.
	const anak = spawnSync(process.execPath, [resolve(folder, 'cek.mjs')], {
		cwd: process.cwd(),
		stdio: ['ignore', 'ignore', 'ignore'],
	});
	const hasilJson = resolve(folder, 'hasil.json');
	if (!existsSync(hasilJson)) {
		cek('database restore bisa dipakai aplikasi', false, `status ${anak.status ?? '?'}`);
	} else {
		const { readFileSync } = await import('node:fs');
		const data = JSON.parse(readFileSync(hasilJson, 'utf8'));
		cek('database restore bisa dipakai aplikasi', data.saldo === sebelum.saldoKas, data);
		cek('buku hasil restore tetap bersih', data.bersih === true, data);
		cek('jumlah jurnal hasil restore sama', data.jurnal === sebelum.jurnal, data.jurnal);
	}

	rmSync(folder, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
bagian('retensi backup');
{
	// Buat lebih dari MAKS_BACKUP berkas dengan nama berurutan. Nama dibuat
	// manual karena stempel waktu bisa sama dalam satu detik.
	const dir = resolve('data', 'backup');
	mkdirSync(dir, { recursive: true });
	const { readFileSync } = await import('node:fs');
	const isi = readFileSync(jalurBackup);
	for (let i = 0; i < MAKS_BACKUP + 4; i += 1) {
		const nama = `pembukuan-20260101-${String(i).padStart(6, '0')}.db`;
		writeFileSync(resolve(dir, nama), isi);
	}
	const sebelumBersih = readdirSync(dir).filter((f) => /^pembukuan-\d{8}-\d{6}(-\d+)?\.db$/.test(f)).length;
	cek('banyak berkas sebelum retensi', sebelumBersih > MAKS_BACKUP, sebelumBersih);

	const hasil = backupBuku();
	const sesudah = readdirSync(dir).filter((f) => /^pembukuan-\d{8}-\d{6}(-\d+)?\.db$/.test(f)).length;
	cek('retensi menyisakan MAKS_BACKUP', sesudah <= MAKS_BACKUP, { sebelumBersih, sesudah });
	cek('retensi melaporkan jumlah dihapus', hasil.dihapus > 0, hasil.dihapus);
	cek('backup baru tetap ada', existsSync(resolve(dir, hasil.berkas.split('/').pop())), hasil.berkas);
}

// ---------------------------------------------------------------------------
bagian('backup tidak boleh dikirim lewat WhatsApp');
{
	let ditolak = false;
	let kode = '';
	try {
		periksaBerkasKeluar(jalurBackup, 'dokumen');
	} catch (error) {
		ditolak = true;
		kode = error?.kode ?? '';
	}
	cek('backup ditolak sebagai berkas keluar', ditolak, kode);
	cek('alasan menyebut berkas terlarang', kode === 'berkas_terlarang', kode);

	// auth_state juga tidak boleh dikirim (folder kredensial sesi).
	mkdirSync(resolve('auth_state'), { recursive: true });
	writeFileSync(resolve('auth_state', 'creds.json'), '{}');
	let tolakAuth = false;
	try {
		periksaBerkasKeluar(resolve('auth_state', 'creds.json'), 'dokumen');
	} catch (error) {
		tolakAuth = error?.kode === 'path_tidak_aman' || error?.kode === 'berkas_terlarang';
	}
	cek('auth_state ditolak sebagai berkas keluar', tolakAuth);
	rmSync(resolve('auth_state'), { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
bagian('ringkas');
{
	const dir = resolve('data', 'backup');
	const daftar = readdirSync(dir).filter((f) => f.endsWith('.db'));
	console.log(`Backup tersimpan: ${daftar.length} (maks ${MAKS_BACKUP})`);
	console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);
}

tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-backup.db${akhiran}`, { force: true });
	} catch {
		// File terkunci; bukan kegagalan uji.
	}
}
rmSync('data/backup', { recursive: true, force: true });

process.exit(gagal === 0 ? 0 : 1);
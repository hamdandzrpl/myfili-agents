// Uji Sesi E: satu nomor boleh punya beberapa buku terpisah.
// Jalankan dari sandbox/: node test/uji-multibuku.mjs
//
// Yang dibuktikan:
// 1. Migrasi v3 -> v5 pada SALINAN database lama: tidak ada baris hilang,
//    id usaha tetap, nomor jurnal tidak berubah, saldo kas sama persis.
// 2. Migrasi idempoten: dijalankan dua kali tidak mengubah apa pun.
// 3. Satu nomor punya dua buku: tulis di buku A tidak terlihat di laporan
//    buku B; pindah buku mengubah semua tool laporan, gaji, dan ekspor.
// 4. Nomor lain tidak bisa melihat atau memilih buku orang lain.
// 5. Karyawan tidak bisa berpindah buku.
// 6. Buku pribadi memakai COA/kategori yang sama dengan buku usaha.
// 7. Database lama yang belum dimigrasi tetap berperilaku seperti dulu
//    (satu buku, peranBuku mengembalikan buku itu).

import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'uji-multibuku');
const FIXTURE = resolve(AKAR, 'test', 'fixture', 'usaha-lama-v3.db');
const OWNER = '628111222333@s.whatsapp.net';
const LAIN = '628555666777@s.whatsapp.net';
const TGL = '2026-11-20';

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n== ${judul} ==`);
}

const { DatabaseSync } = await import('node:sqlite');

// ---------------------------------------------------------------------------
// Bagian 1: migrasi salinan database lama (v3, hasil Sesi D)
// ---------------------------------------------------------------------------
bagian('migrasi database lama v3 -> v5');

function ringkas(jalur) {
	const db = new DatabaseSync(jalur, { readOnly: true });
	const satu = (kueri, ...args) => db.prepare(kueri).get(...args);
	const hitung = (tabel) => Number(satu(`SELECT COUNT(*) AS n FROM ${tabel}`)?.n ?? 0);
	const kas = db
		.prepare(
			`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS total
			 FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.status = 'final' AND a.is_kas = 1`,
		)
		.get();
	const versi = satu('PRAGMA user_version')?.user_version;
	const hasil = {
		versi: Number(versi),
		usaha: hitung('usaha'),
		pengguna: hitung('pengguna'),
		akun: hitung('akun'),
		kategori: hitung('kategori'),
		jurnal: hitung('jurnal'),
		jurnal_baris: hitung('jurnal_baris'),
		audit: hitung('audit'),
		kas: Number(kas?.total ?? 0),
		usaha_baris: db.prepare('SELECT id, nama, pemilik_jid FROM usaha ORDER BY id').all(),
		nomor_jurnal: db.prepare('SELECT nomor FROM jurnal ORDER BY id').all().map((r) => r.nomor),
	};
	db.close();
	return hasil;
}

rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });

const salinan = resolve(DIR, 'pembukuan.db');
copyFileSync(FIXTURE, salinan);
{
	const db = new DatabaseSync(salinan);
	db.exec('PRAGMA journal_mode = DELETE');
	db.close();
}

const sebelum = ringkas(salinan);
cek('database lama masih versi 3', sebelum.versi === 3, sebelum.versi);
cek('database lama punya 1 usaha + jurnal', sebelum.usaha === 1 && sebelum.jurnal === 2, sebelum);

// Buka lewat modul aplikasi supaya migrasi asli yang dijalankan.
process.env.BUKU_DB = salinan;
process.env.BUKU_ENABLED = 'true';
const dbMod = await import('../src/buku/db.ts');
const akun = await import('../src/buku/akun.ts');
const laporan = await import('../src/buku/laporan.ts');
const jurnal = await import('../src/buku/jurnal.ts');

{
	const k = dbMod.koneksiBuku();
	cek('migrasi menaikkan versi ke 6', Number(k.prepare('PRAGMA user_version').get()?.user_version) === 6);
	dbMod.tutupBukuDb();
}

const sesudah = ringkas(salinan);
cek('tidak ada usaha hilang', sesudah.usaha === sebelum.usaha, { sebelum: sebelum.usaha, sesudah: sesudah.usaha });
cek('pengguna sama', sesudah.pengguna === sebelum.pengguna, { sebelum: sebelum.pengguna, sesudah: sesudah.pengguna });
cek('akun sama', sesudah.akun === sebelum.akun, { sebelum: sebelum.akun, sesudah: sesudah.akun });
cek('kategori sama', sesudah.kategori === sebelum.kategori, { sebelum: sebelum.kategori, sesudah: sesudah.kategori });
cek('jurnal sama', sesudah.jurnal === sebelum.jurnal, { sebelum: sebelum.jurnal, sesudah: sesudah.jurnal });
cek('baris jurnal sama', sesudah.jurnal_baris === sebelum.jurnal_baris, { sebelum: sebelum.jurnal_baris, sesudah: sesudah.jurnal_baris });
cek('audit sama', sesudah.audit === sebelum.audit, { sebelum: sebelum.audit, sesudah: sesudah.audit });
cek('saldo kas sama persis', sesudah.kas === sebelum.kas, { sebelum: sebelum.kas, sesudah: sesudah.kas });
cek(
	'id dan pemilik usaha tidak berubah',
	JSON.stringify(sesudah.usaha_baris) === JSON.stringify(sebelum.usaha_baris),
	{ sebelum: sebelum.usaha_baris, sesudah: sesudah.usaha_baris },
);
cek(
	'nomor jurnal tidak berubah',
	JSON.stringify(sesudah.nomor_jurnal) === JSON.stringify(sebelum.nomor_jurnal),
	{ sebelum: sebelum.nomor_jurnal, sesudah: sesudah.nomor_jurnal },
);
cek(
	'tipe_buku lama terisi usaha',
	ringkas(salinan).usaha_baris.length === 1,
);

// Idempoten: jalankan koneksi lagi; tidak boleh mengubah apa pun.
{
	const k1 = dbMod.koneksiBuku();
	const sql1 = k1.prepare("SELECT sql FROM sqlite_master WHERE name = 'usaha'").get()?.sql;
	dbMod.tutupBukuDb();
	const k2 = dbMod.koneksiBuku();
	const sql2 = k2.prepare("SELECT sql FROM sqlite_master WHERE name = 'usaha'").get()?.sql;
	const versi = Number(k2.prepare('PRAGMA user_version').get()?.user_version);
	const jumlah = Number(k2.prepare('SELECT COUNT(*) AS n FROM usaha').get()?.n);
	dbMod.tutupBukuDb();
	cek('migrasi kedua tidak mengubah skema', sql1 === sql2, { sql1, sql2 });
	cek('migrasi kedua tidak mengubah versi/jumlah', versi === 6 && jumlah === 1, { versi, jumlah });
}

const db = {
	id: undefined,
};
{
	const k = dbMod.koneksiBuku();
	const u = k.prepare('SELECT * FROM usaha').get();
	db.id = Number(u?.id);
	cek('usaha hasil migrasi punya tipe_buku usaha', u?.tipe_buku === 'usaha', u?.tipe_buku);
	dbMod.tutupBukuDb();
}

// ---------------------------------------------------------------------------
// Bagian 2: efektivitas UNIQUE dihapus -> satu nomor boleh punya dua buku
// ---------------------------------------------------------------------------
bagian('satu nomor, dua buku');

const { aturUsahaTool, catatTransaksiTool, daftarBukuTool, pilihBukuTool, rekapPeriodeTool, neracaTool, saldoKasTool } =
	await import('../src/tools/buku.ts');
const { eksporLaporanTool } = await import('../src/tools/buku.ts');
const { tambahPengguna } = await import('../src/buku/pengguna.ts');
const { konteksKeuangan, daftarBukuMilik } = akun;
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

const bukuA = db.id;
let bukuB = 0;

{
	// Pemilik nomor uji di salinan ini berbeda; pakai pemilik yang ada.
	const k = dbMod.koneksiBuku();
	const pemilik = k.prepare('SELECT pemilik_jid FROM usaha WHERE id = ?').get(bukuA)?.pemilik_jid;
	cek('pemilik salinan terbaca', typeof pemilik === 'string', pemilik);
	dbMod.tutupBukuDb();
}

// Karena fixture memakai nomor lain, uji ini memakai nomor pemilik fixture.
const k0 = dbMod.koneksiBuku();
const OWNER_FIXTURE = k0.prepare('SELECT pemilik_jid FROM usaha WHERE id = ?').get(bukuA).pemilik_jid;
dbMod.tutupBukuDb();

{
	const buat = await jalankan(aturUsahaTool(OWNER_FIXTURE), {
		nama: 'Buku Pertanian',
		baru: true,
		tipe_buku: 'pribadi',
		saldo_awal: 250_000,
	});
	cek('buku kedua untuk nomor yang sama berhasil', buat.output.ok === true, buat.output);
	cek('ditandai buku_baru', buat.output.buku_baru === true, buat.output.buku_baru);
	cek('tipe_buku pribadi tersimpan', buat.output.tipe_buku === 'pribadi', buat.output.tipe_buku);
	bukuB = Number(buat.output.usaha_id);
	cek('buku baru berbeda id dari buku lama', bukuB !== bukuA, { bukuA, bukuB });

	const daftar = await jalankan(daftarBukuTool(OWNER_FIXTURE));
	cek('daftar_buku memuat dua buku', daftar.output.jumlah === 2, daftar.output);
	cek(
		'dua buku bernama benar',
		daftar.output.buku.map((b) => b.nama).sort().join('|') === ['Toko Dbg', 'Buku Pertanian'].sort().join('|'),
		daftar.output.buku.map((b) => b.nama),
	);
	cek(
		'aktivasi buku baru otomatis',
		daftar.output.buku.find((b) => b.usaha_id === bukuB)?.aktif === true,
		daftar.output.aktif,
	);
	cek(
		'kas buku baru 250.000, buku lama tetap',
		daftar.output.buku.find((b) => b.usaha_id === bukuB)?.saldo_kas === 250_000 &&
			daftar.output.buku.find((b) => b.usaha_id === bukuA)?.saldo_kas === sesudah.kas,
		daftar.output.buku.map((b) => [b.nama, b.saldo_kas]),
	);

	const dobel = await jalankan(aturUsahaTool(OWNER_FIXTURE), {
		nama: 'buku pertanian',
		baru: true,
	});
	cek('nama buku dobel ditolak', dobel.output.ok === false && dobel.output.kode === 'buku_sudah_ada', dobel.output);

	const coa = dbMod.koneksiBuku().prepare('SELECT COUNT(*) AS n FROM akun WHERE usaha_id = ?').get(bukuB);
	const kat = dbMod.koneksiBuku().prepare('SELECT COUNT(*) AS n FROM kategori WHERE usaha_id = ?').get(bukuB);
	cek('buku pribadi memakai 37 akun yang sama', Number(coa?.n) === 37, coa?.n);
	cek('buku pribadi memakai 23 kategori yang sama', Number(kat?.n) === 23, kat?.n);
	dbMod.tutupBukuDb();
}

// ---------------------------------------------------------------------------
// Bagian 3: isolasi data antar buku
// ---------------------------------------------------------------------------
bagian('isolasi antar buku');

{
	// Aktif sekarang buku B. Catat di buku B.
	const catatB = await jalankan(catatTransaksiTool(OWNER_FIXTURE), {
		jenis: 'masuk',
		jumlah: 1_000_000,
		kategori: 'penjualan',
		tanggal: TGL,
		keterangan: 'Panen',
	});
	cek('catat di buku aktif (B) berhasil', catatB.output.ok === true, catatB.output);

	// Pindah ke buku A, lalu lihat laporan bulan ini.
	const pindah = await jalankan(pilihBukuTool(OWNER_FIXTURE), { nama: 'Toko Dbg' });
	cek('pilih_buku berhasil', pindah.output.ok === true && pindah.output.usaha_id === bukuA, pindah.output);

	const rekapA = await jalankan(rekapPeriodeTool(OWNER_FIXTURE), { dari: '2026-11-01', sampai: '2026-11-30' });
	const teksA = JSON.stringify(rekapA.output);
	cek('laporan buku A tidak memuat penjualan buku B', !teksA.includes('Panen'), teksA.slice(0, 200));

	const kasA = await jalankan(saldoKasTool(OWNER_FIXTURE));
	cek('kas buku A tidak bertambah 1.000.000 dari buku B', kasA.output.total === sesudah.kas, {
		kasA: kasA.output.total,
		harap: sesudah.kas,
	});

	// Kembali ke buku B; laporan harus memuat penjualan B.
	await jalankan(pilihBukuTool(OWNER_FIXTURE), { nama: 'Buku Pertanian' });
	const rekapB = await jalankan(rekapPeriodeTool(OWNER_FIXTURE), { dari: '2026-11-01', sampai: '2026-11-30' });
	cek(
		'laporan buku B memuat penjualan B',
		rekapB.output.jumlah_transaksi === 1 && rekapB.output.masuk === 1_000_000,
		rekapB.output,
	);

	const kasB = await jalankan(saldoKasTool(OWNER_FIXTURE));
	cek('kas buku B = 250.000 + 1.000.000', kasB.output.total === 1_250_000, kasB.output.total);

	// Neraca juga mengikuti buku aktif, bukan buku pertama. Saldo awal buku B
	// tercatat pada tanggal hari ini, jadi neraca diambil di akhir tahun.
	const neracaB = await jalankan(neracaTool(OWNER_FIXTURE), { tanggal: '2026-12-31' });
	cek('neraca buku B balance', neracaB.output.balance === true, neracaB.output.balance);
	cek('neraca buku B total aset = 1.250.000', neracaB.output.total_aset === 1_250_000, neracaB.output.total_aset);
	const konteksB = konteksKeuangan(OWNER_FIXTURE);
	cek('konteksKeuangan mengikuti buku aktif', konteksB.usaha_id === bukuB, konteksB.usaha_id);
}

// ---------------------------------------------------------------------------
// Bagian 4: nomor lain tidak bisa melihat / memilih buku orang lain
// ---------------------------------------------------------------------------
bagian('isolasi antar nomor');

{
	const daftarLain = await jalankan(daftarBukuTool(LAIN));
	cek('nomor asing daftar_buku kosong', daftarLain.output.jumlah === 0, daftarLain.output);

	const pilihLain = await jalankan(pilihBukuTool(LAIN), { nama: 'Toko Dbg' });
	cek(
		'nomor asing tidak bisa pilih buku orang lain',
		pilihLain.output.ok === false && pilihLain.output.kode === 'belum_terdaftar',
		pilihLain.output,
	);

	// Admin diundang ke buku B saja; tidak boleh memilih buku A.
	const idB = bukuB;
	tambahPengguna(idB, OWNER_FIXTURE, { nomor: LAIN, peran: 'admin', nama: 'Admin Lain' });
	const daftarLain2 = await jalankan(daftarBukuTool(LAIN));
	cek('admin undangan hanya melihat satu buku', daftarLain2.output.jumlah === 1, daftarLain2.output);
	const pilihA = await jalankan(pilihBukuTool(LAIN), { nama: 'Toko Dbg' });
	cek(
		'admin undangan tidak bisa masuk buku A',
		pilihA.output.ok === false && pilihA.output.kode === 'buku_tidak_ada',
		pilihA.output,
	);
	const pilihB = await jalankan(pilihBukuTool(LAIN), { id: idB });
	cek('admin undangan bisa pilih buku B', pilihB.output.ok === true && pilihB.output.usaha_id === idB, pilihB.output);
}

// ---------------------------------------------------------------------------
// Bagian 5: karyawan tidak bisa berpindah buku
// ---------------------------------------------------------------------------
bagian('karyawan tidak bisa pindah buku');

const KARYAWAN = '628444000111@s.whatsapp.net';
{
	const idB = bukuB;
	tambahPengguna(idB, OWNER_FIXTURE, { nomor: KARYAWAN, peran: 'karyawan', nama: 'Karyawan Uji' });
	const pilih = await jalankan(pilihBukuTool(KARYAWAN), { id: bukuB });
	cek(
		'karyawan ditolak pindah buku',
		pilih.output.ok === false && pilih.output.kode === 'karyawan_tidak_boleh_pindah',
		pilih.output,
	);
	const daftarK = await jalankan(daftarBukuTool(KARYAWAN));
	cek('karyawan tetap bisa lihat daftar buku', daftarK.output.ok === true && daftarK.output.jumlah === 1, daftarK.output);
	cek(
		'karyawan murni tidak boleh pindah (aksesBuku)',
		akun.aksesBuku(KARYAWAN).boleh_pindah === false,
		akun.aksesBuku(KARYAWAN).boleh_pindah,
	);
}

// Nomor yang karyawan di satu buku tetapi admin di buku lain tetap bisa
// berpindah ke buku tempat ia admin, dan tidak bisa "masuk" ke buku karyawannya
// sebagai buku kerja.
{
	const CAMPURAN = '628777000222@s.whatsapp.net';
	tambahPengguna(bukuA, OWNER_FIXTURE, { nomor: CAMPURAN, peran: 'admin', nama: 'Admin Toko' });
	tambahPengguna(bukuB, OWNER_FIXTURE, { nomor: CAMPURAN, peran: 'karyawan', nama: 'Pekerja Panen' });
	const akses = akun.aksesBuku(CAMPURAN);
	cek('nomor campuran melihat dua buku', akses.jumlah_buku === 2, akses.jumlah_buku);
	cek('nomor campuran boleh pindah', akses.boleh_pindah === true, akses.boleh_pindah);
	const keA = await jalankan(pilihBukuTool(CAMPURAN), { id: bukuA });
	cek('nomor campuran bisa pindah ke buku adminnya', keA.output.ok === true && keA.output.usaha_id === bukuA, keA.output);
	const keB = await jalankan(pilihBukuTool(CAMPURAN), { id: bukuB });
	cek(
		'nomor campuran tidak bisa menjadikan buku karyawannya buku kerja',
		keB.output.ok === false && keB.output.kode === 'karyawan_tidak_boleh_pindah',
		keB.output,
	);
}

// ---------------------------------------------------------------------------
// Bagian 6: ekspor mengikuti buku aktif
// ---------------------------------------------------------------------------
bagian('ekspor mengikuti buku aktif');

{
	await jalankan(pilihBukuTool(OWNER_FIXTURE), { nama: 'Buku Pertanian' });
	const ekspor = await jalankan(eksporLaporanTool(OWNER_FIXTURE), {
		jenis: 'rekap_periode',
		format: 'csv',
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('ekspor buku B berhasil', ekspor.output.ok === true, ekspor.output);
	cek(
		'ekspor menyebut buku B',
		String(ekspor.output.dokumen?.judul ?? ekspor.output.teks ?? '').includes('Pertanian') ||
			JSON.stringify(ekspor.output).includes('Pertanian'),
		ekspor.output.teks,
	);

	await jalankan(pilihBukuTool(OWNER_FIXTURE), { nama: 'Toko Dbg' });
	const eksporA = await jalankan(eksporLaporanTool(OWNER_FIXTURE), {
		jenis: 'rekap_periode',
		format: 'csv',
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('ekspor buku A berhasil', eksporA.output.ok === true, eksporA.output);
	cek(
		'ekspor buku A tidak memuat nama buku B',
		!JSON.stringify(eksporA.output).includes('Buku Pertanian'),
		eksporA.output.teks,
	);
}

// ---------------------------------------------------------------------------
// Bagian 7: gaji terpisah per buku
// ---------------------------------------------------------------------------
bagian('gaji terpisah per buku');

{
	// Tambah karyawan ke buku B lewat modul gaji, lalu pastikan hanya ada di B.
	const gaji = await import('../src/buku/gaji.ts');
	gaji.tambahKaryawan(bukuB, OWNER_FIXTURE, { nama: 'Pekerja Panen', gaji_pokok: 2_000_000 });
	const k = dbMod.koneksiBuku();
	const karyawanB = k.prepare('SELECT COUNT(*) AS n FROM karyawan WHERE usaha_id = ?').get(bukuB);
	const karyawanA = k.prepare('SELECT COUNT(*) AS n FROM karyawan WHERE usaha_id = ?').get(bukuA);
	cek('karyawan buku B terdaftar di buku B', Number(karyawanB?.n) === 1, karyawanB?.n);
	cek('buku A tidak punya karyawan', Number(karyawanA?.n) === 0, karyawanA?.n);
	dbMod.tutupBukuDb();
}

// ---------------------------------------------------------------------------
// Bagian 8: perilaku lama tetap sama untuk nomor satu buku
// ---------------------------------------------------------------------------
bagian('nomor satu buku tetap seperti dulu');
{
	await jalankan(pilihBukuTool(OWNER_FIXTURE), { id: bukuA });
	const dbBersih = dbMod.koneksiBuku();
	dbBersih.prepare('DELETE FROM buku_aktif WHERE jid = ?').run(OWNER_FIXTURE);
	dbMod.tutupBukuDb();

	const p = akun.peranBuku(OWNER_FIXTURE);
	cek('tanpa buku_aktif, peranBuku jatuh ke buku pertama', p?.usaha_id === bukuA, p?.usaha_id);

	const akses = akun.aksesBuku(OWNER_FIXTURE);
	cek('aksesBuku menghitung jumlah buku', akses.jumlah_buku === 2, akses.jumlah_buku);
	cek('aksesBuku tetap boleh keuangan', akses.boleh_keuangan === true);
}

// ---------------------------------------------------------------------------
// Bagian 9: balance jurnal tetap benar per buku
// ---------------------------------------------------------------------------
bagian('balance tetap benar');
{
	const balA = jurnal.cekBalance(bukuA);
	const balB = jurnal.cekBalance(bukuB);
	cek('buku A balance', balA.balance === true && balA.total_debit === balA.total_kredit, balA);
	cek('buku B balance', balB.balance === true && balB.total_debit === balB.total_kredit, balB);
	cek('jumlah jurnal buku B = saldo awal + penjualan', balB.jumlah_jurnal === 2, balB.jumlah_jurnal);
}

dbMod.tutupBukuDb();

// ---------------------------------------------------------------------------
// Bagian 10: proses baru untuk memastikan file tersimpan utuh
// ---------------------------------------------------------------------------
bagian('buka ulang file di proses baru');
{
	const skrip = `
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(${JSON.stringify(salinan)});
console.log(JSON.stringify({
  versi: Number(db.prepare('PRAGMA user_version').get().user_version),
  usaha: db.prepare('SELECT COUNT(*) n FROM usaha').get().n,
  bukuAktif: db.prepare('SELECT COUNT(*) n FROM buku_aktif').get().n,
  tipe: db.prepare('SELECT tipe_buku n FROM usaha WHERE id = ?').get(${bukuB}).n,
}));
db.close();
`;
	const r = spawnSync(process.execPath, ['-e', skrip], { encoding: 'utf8' });
	const hasil = r.status === 0 ? JSON.parse(r.stdout.trim()) : undefined;
	cek('proses baru bisa membaca file', r.status === 0, r.stderr?.slice(0, 200));
	cek('versi 6 terbaca', hasil?.versi === 6, hasil?.versi);
	cek('dua usaha terbaca', hasil?.usaha === 2, hasil?.usaha);
	cek('tipe buku B pribadi', hasil?.tipe === 'pribadi', hasil?.tipe);
}

console.log(`\n${gagal === 0 ? 'SEMUA LULUS' : `${gagal} GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);

// Uji tambah karyawan massal (batch) + impor CSV/XLSX.
// Jalankan dari sandbox/: node test/uji-batch-karyawan.mjs
//
// Yang diuji:
//   - tambah_karyawan_batch: validasi semua baris dulu (atomik), deteksi nama
//     sudah ada / mirip / dobel di kiriman, ringkasan total dari tool.
//   - impor_karyawan: pratinjau tidak menyimpan, simpan setelah konfirmasi,
//     parser CSV (; dan ,) dan XLSX, path aman, batas ukuran.
//   - tambah_karyawan lama tetap berperilaku sama.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

process.env.BUKU_DB = 'data/uji-batch.db';
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';

mkdirSync('data', { recursive: true });
rmSync('data/masuk', { recursive: true, force: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-batch.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const ExcelJS = (await import('exceljs')).default;
const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const { daftarKaryawan } = await import('../src/buku/gaji.ts');
const { simpanBerkasMasuk, bacaRupiah, bacaTanggal, deteksiPemisah, BATAS_BERKAS_MASUK } =
	await import('../src/buku/impor.ts');
const { aturUsahaTool } = await import('../src/tools/buku.ts');
const { tambahKaryawanTool, tambahKaryawanBatchTool, imporKaryawanTool } = await import(
	'../src/tools/gaji.ts'
);

const OWNER = '628111222333@s.whatsapp.net';
const ADMIN = '628222333444@s.whatsapp.net';
const ASING = '628999888777@s.whatsapp.net';

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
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

let usahaId = 0;

// ---------------------------------------------------------------------------
bagian('persiapan');
{
	const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Batch', jenis_usaha: 'dagang' });
	cek('atur_usaha berhasil', setup.output.ok === true, setup.output);
	usahaId = setup.output.usaha_id;
	cek('belum ada karyawan', daftarKaryawan(usahaId, false).length === 0);

	// Admin ditambahkan supaya gerbang peran batch bisa diuji.
	koneksiBuku()
		.prepare(
			`INSERT INTO pengguna (usaha_id, jid, nama, peran, aktif, terverifikasi, dibuat)
			 VALUES (?, ?, ?, 'admin', 1, 1, ?)`,
		)
		.run(usahaId, ADMIN, 'Admin Batch', new Date().toISOString());
}

// ---------------------------------------------------------------------------
bagian('parser angka dan tanggal');
{
	cek('bacaRupiah 5000000', bacaRupiah('5000000') === 5_000_000, bacaRupiah('5000000'));
	cek('bacaRupiah 5.000.000', bacaRupiah('5.000.000') === 5_000_000, bacaRupiah('5.000.000'));
	cek('bacaRupiah 5,000,000', bacaRupiah('5,000,000') === 5_000_000, bacaRupiah('5,000,000'));
	cek('bacaRupiah Rp 5.000.000', bacaRupiah('Rp 5.000.000') === 5_000_000, bacaRupiah('Rp 5.000.000'));
	cek('bacaRupiah 5.000.000,00', bacaRupiah('5.000.000,00') === 5_000_000, bacaRupiah('5.000.000,00'));
	cek('bacaRupiah angka asli', bacaRupiah(4_500_000) === 4_500_000, bacaRupiah(4_500_000));
	cek('bacaRupiah kosong', bacaRupiah('') === undefined, bacaRupiah(''));
	cek('bacaRupiah teks', bacaRupiah('lima juta') === undefined, bacaRupiah('lima juta'));

	cek('bacaTanggal ISO', bacaTanggal('2026-11-01') === '2026-11-01', bacaTanggal('2026-11-01'));
	cek('bacaTanggal DD/MM/YYYY', bacaTanggal('01/11/2026') === '2026-11-01', bacaTanggal('01/11/2026'));
	cek('bacaTanggal DD-MM-YYYY', bacaTanggal('1-11-2026') === '2026-11-01', bacaTanggal('1-11-2026'));
	cek('bacaTanggal Date', bacaTanggal(new Date('2026-11-01T00:00:00Z')) === '2026-11-01');
	cek('bacaTanggal 31 Februari ditolak', bacaTanggal('2026-02-31') === undefined, bacaTanggal('2026-02-31'));
	cek('bacaTanggal bulan 13 ditolak', bacaTanggal('2026-13-01') === undefined, bacaTanggal('2026-13-01'));
	cek('bacaTanggal teks bebas ditolak', bacaTanggal('besok') === undefined, bacaTanggal('besok'));

	cek('deteksi pemisah titik koma', deteksiPemisah('nama;gaji;tunjangan') === ';');
	cek('deteksi pemisah koma', deteksiPemisah('nama,gaji,tunjangan') === ',');
}

// ---------------------------------------------------------------------------
bagian('tambah_karyawan_batch: validasi atomik');
{
	const sebelum = daftarKaryawan(usahaId, false).length;
	const hasil = await jalankan(tambahKaryawanBatchTool(OWNER), {
		karyawan: [
			{ nama: 'Budi Santoso', gaji_pokok: 5_000_000, tunjangan_tetap: 500_000 },
			{ nama: 'Siti Aminah', gaji_pokok: 4_000_000 },
			{ nama: 'Andi Wijaya', gaji_pokok: 0 }, // gagal: gaji pokok nol
		],
	});
	cek('ditolak karena satu baris salah', hasil.output.ok === false, hasil.output);
	cek('kode baris_tidak_valid', hasil.output.kode === 'baris_tidak_valid', hasil.output.kode);
	cek(
		'baris yang salah disebut',
		Array.isArray(hasil.output.baris_gagal) &&
			hasil.output.baris_gagal.length === 1 &&
			hasil.output.baris_gagal[0].baris === 3,
		hasil.output.baris_gagal,
	);
	cek('TIDAK ADA yang tersimpan', daftarKaryawan(usahaId, false).length === sebelum, {
		sebelum,
		sesudah: daftarKaryawan(usahaId, false).length,
	});
	cek(
		'dua baris yang benar tidak ikut tersimpan',
		!daftarKaryawan(usahaId, false).some((k) => k.nama === 'Budi Santoso'),
		daftarKaryawan(usahaId, false).map((k) => k.nama),
	);
}

// ---------------------------------------------------------------------------
bagian('tambah_karyawan_batch: simpan tiga karyawan');
{
	const hasil = await jalankan(tambahKaryawanBatchTool(OWNER), {
		karyawan: [
			{
				nama: 'Budi Santoso',
				gaji_pokok: 5_000_000,
				tunjangan_tetap: 500_000,
				nomor: '08555111222',
				jabatan: 'Kasir',
				tanggal_masuk: '2026-11-01',
			},
			{ nama: 'Siti Aminah', gaji_pokok: 4_000_000, tunjangan_tetap: 0 },
			{ nama: 'Andi Wijaya', gaji_pokok: 6_000_000, tunjangan_tetap: 1_000_000, tipe: 'harian' },
		],
	});
	cek('batch berhasil', hasil.output.ok === true, hasil.output);
	cek('jumlah 3', hasil.output.jumlah === 3, hasil.output.jumlah);
	cek('tersimpan 3', hasil.output.jumlah_tersimpan === 3, hasil.output.jumlah_tersimpan);
	cek(
		'total gaji pokok 15.000.000 dihitung tool',
		hasil.output.total_gaji_pokok === 15_000_000,
		hasil.output.total_gaji_pokok,
	);
	cek(
		'total tunjangan 1.500.000 dihitung tool',
		hasil.output.total_tunjangan === 1_500_000,
		hasil.output.total_tunjangan,
	);
	cek('tanpa konflik', hasil.output.jumlah_konflik === 0, hasil.output.konflik);

	const karyawan = daftarKaryawan(usahaId, false);
	cek('tiga baris karyawan di database', karyawan.length === 3, karyawan.length);
	const budi = karyawan.find((k) => k.nama === 'Budi Santoso');
	cek('gaji Budi tersimpan', budi?.gaji_pokok === 5_000_000, budi?.gaji_pokok);
	cek('tunjangan Budi tersimpan', budi?.tunjangan_tetap === 500_000, budi?.tunjangan_tetap);
	cek('jabatan Budi tersimpan', budi?.jabatan === 'Kasir', budi?.jabatan);
	cek('tanggal masuk Budi tersimpan', budi?.tanggal_masuk === '2026-11-01', budi?.tanggal_masuk);
	cek('nomor Budi terdaftar', Boolean(budi?.jid), budi?.jid);
	const andi = karyawan.find((k) => k.nama === 'Andi Wijaya');
	cek('tipe Andi harian', andi?.tipe === 'harian', andi?.tipe);

	// Nomor karyawan masuk tabel pengguna dengan peran karyawan, BELUM verifikasi.
	const pengguna = koneksiBuku()
		.prepare('SELECT peran, terverifikasi FROM pengguna WHERE usaha_id = ? AND jid = ?')
		.get(usahaId, budi?.jid);
	cek('nomor Budi jadi pengguna karyawan', pengguna?.peran === 'karyawan', pengguna);
	cek('belum terverifikasi', Number(pengguna?.terverifikasi) === 0, pengguna?.terverifikasi);
}

// ---------------------------------------------------------------------------
bagian('konflik: nama sama dan nama mirip tidak ditimpa diam-diam');
{
	const sebelum = daftarKaryawan(usahaId, false);
	const sama = await jalankan(tambahKaryawanBatchTool(OWNER), {
		karyawan: [{ nama: 'Budi Santoso', gaji_pokok: 9_000_000 }],
	});
	cek('nama sama ditolak tanpa konfirmasi', sama.output.ok === false, sama.output);
	cek('kode konflik_nama', sama.output.kode === 'konflik_nama', sama.output.kode);
	cek(
		'konflik jenis sudah_ada',
		sama.output.konflik?.some((k) => k.jenis === 'sudah_ada' && k.dengan === 'Budi Santoso'),
		sama.output.konflik,
	);
	cek(
		'gaji lama tidak berubah',
		daftarKaryawan(usahaId, false).find((k) => k.nama === 'Budi Santoso')?.gaji_pokok ===
			5_000_000,
	);
	cek('jumlah karyawan tidak berubah', daftarKaryawan(usahaId, false).length === sebelum.length);

	const mirip = await jalankan(tambahKaryawanBatchTool(OWNER), {
		karyawan: [{ nama: 'Budi', gaji_pokok: 3_000_000 }],
	});
	cek('nama mirip ditolak tanpa konfirmasi', mirip.output.ok === false, mirip.output);
	cek(
		'konflik jenis mirip menyebut Budi Santoso',
		mirip.output.konflik?.some((k) => k.jenis === 'mirip' && k.dengan === 'Budi Santoso'),
		mirip.output.konflik,
	);
	cek(
		'gaji pokok lama ikut dilaporkan',
		mirip.output.konflik?.some((k) => k.gaji_pokok_lama === 5_000_000),
		mirip.output.konflik,
	);

	// Setelah dikonfirmasi, barulah ditimpa.
	const timpa = await jalankan(tambahKaryawanBatchTool(OWNER), {
		karyawan: [{ nama: 'Budi Santoso', gaji_pokok: 5_500_000 }],
		konfirmasi_timpa: true,
	});
	cek('dengan konfirmasi_timpa berhasil', timpa.output.ok === true, timpa.output);
	cek(
		'gaji berubah menjadi 5.500.000',
		daftarKaryawan(usahaId, false).find((k) => k.nama === 'Budi Santoso')?.gaji_pokok ===
			5_500_000,
	);
	cek('tidak menambah baris baru', daftarKaryawan(usahaId, false).length === 3);
}

// ---------------------------------------------------------------------------
bagian('konflik: dobel di dalam satu kiriman dan nomor sama');
{
	const dobel = await jalankan(tambahKaryawanBatchTool(OWNER), {
		karyawan: [
			{ nama: 'Rina Kartika', gaji_pokok: 3_000_000 },
			{ nama: 'Rina Kartika', gaji_pokok: 3_200_000 },
		],
	});
	cek('dobel di kiriman ditolak', dobel.output.ok === false, dobel.output);
	cek(
		'konflik dobel_di_kiriman terdeteksi',
		dobel.output.konflik?.some((k) => k.jenis === 'dobel_di_kiriman'),
		dobel.output.konflik,
	);
	cek('tidak ada yang tersimpan', !daftarKaryawan(usahaId, false).some((k) => k.nama === 'Rina Kartika'));

	const nomorSama = await jalankan(tambahKaryawanBatchTool(OWNER), {
		karyawan: [{ nama: 'Dewi Lestari', gaji_pokok: 3_000_000, nomor: '08555111222' }],
	});
	cek('nomor yang sudah dipakai ditolak', nomorSama.output.ok === false, nomorSama.output);
	cek(
		'konflik nomor_sama terdeteksi',
		nomorSama.output.konflik?.some((k) => k.jenis === 'nomor_sama'),
		nomorSama.output.konflik,
	);
}

// ---------------------------------------------------------------------------
bagian('gerbang peran batch');
{
	const admin = await jalankan(tambahKaryawanBatchTool(ADMIN), {
		karyawan: [{ nama: 'Admin Coba', gaji_pokok: 1_000_000 }],
	});
	cek(
		'admin ditolak (batch hanya pemilik)',
		admin.output.ok === false && admin.output.kode === 'tidak_berhak',
		admin.output,
	);

	const asing = await jalankan(tambahKaryawanBatchTool(ASING), {
		karyawan: [{ nama: 'Orang Asing', gaji_pokok: 1_000_000 }],
	});
	cek(
		'nomor asing ditolak',
		asing.output.ok === false && asing.output.kode === 'belum_terdaftar',
		asing.output,
	);
}

// ---------------------------------------------------------------------------
bagian('tambah_karyawan lama tetap berjalan');
{
	const satu = await jalankan(tambahKaryawanTool(OWNER), {
		nama: 'Joko Susilo',
		gaji_pokok: 3_500_000,
	});
	cek('tambah_karyawan lama masih berhasil', satu.output.ok === true, satu.output);
	cek('satu karyawan baru', daftarKaryawan(usahaId, false).length === 4);
}

// ---------------------------------------------------------------------------
bagian('impor_karyawan: CSV pemisah titik koma');
{
	// Sebelum ada berkas, tool harus bilang belum ada (bukan mengarang).
	const kosong = await jalankan(imporKaryawanTool(OWNER), {});
	cek('tanpa berkas ditolak dengan jelas', kosong.output.ok === false, kosong.output);
	cek('kode berkas_masuk_tidak_ada', kosong.output.kode === 'berkas_masuk_tidak_ada', kosong.output.kode);

	const csv = [
		'nama;gaji_pokok;tunjangan_tetap;nomor;jabatan;tanggal_masuk',
		'Wulan Sari;4.500.000;250.000;08555777888;Staf;2026-11-02',
		'Eko Prasetyo;3.800.000;0;;Gudang;02/11/2026',
		'Ratna Dewi;4.100.000;100.000;;Kasir;2026-11-03',
	].join('\r\n');

	const simpan = simpanBerkasMasuk(OWNER, { nama: 'karyawan.csv', data: Buffer.from(csv, 'utf8') });
	cek('berkas masuk tersimpan', simpan.jenis === 'csv', simpan);
	cek('path di data/masuk', simpan.relatif.startsWith('data/masuk/'), simpan.relatif);

	const pratinjau = await jalankan(imporKaryawanTool(OWNER), {});
	cek('pratinjau berhasil', pratinjau.output.ok === true, pratinjau.output);
	cek('pratinjau: belum tersimpan', pratinjau.output.tersimpan === false, pratinjau.output.tersimpan);
	cek('tiga baris terbaca', pratinjau.output.jumlah_terbaca === 3, pratinjau.output.jumlah_terbaca);
	cek('kolom dikenali', pratinjau.output.kolom.includes('nama'), pratinjau.output.kolom);
	cek(
		'total gaji pokok pratinjau 12.400.000',
		pratinjau.output.total_gaji_pokok === 12_400_000,
		pratinjau.output.total_gaji_pokok,
	);
	cek(
		'total tunjangan pratinjau 350.000',
		pratinjau.output.total_tunjangan === 350_000,
		pratinjau.output.total_tunjangan,
	);
	cek(
		'belum ada karyawan baru di database',
		!daftarKaryawan(usahaId, false).some((k) => k.nama === 'Wulan Sari'),
	);
	cek(
		'angka dibaca integer',
		pratinjau.output.karyawan[0].gaji_pokok === 4_500_000,
		pratinjau.output.karyawan[0],
	);
	cek(
		'tanggal DD/MM/YYYY dinormalkan',
		pratinjau.output.karyawan[1].tanggal_masuk === '2026-11-02',
		pratinjau.output.karyawan[1].tanggal_masuk,
	);

	const simpanHasil = await jalankan(imporKaryawanTool(OWNER), { simpan: true });
	cek('simpan berhasil', simpanHasil.output.ok === true, simpanHasil.output);
	cek('tiga baris tersimpan', simpanHasil.output.jumlah_tersimpan === 3, simpanHasil.output.jumlah_tersimpan);
	cek('total gaji pokok sama dengan pratinjau', simpanHasil.output.total_gaji_pokok === 12_400_000);
	cek('Wulan Sari ada di database', daftarKaryawan(usahaId, false).some((k) => k.nama === 'Wulan Sari'));
	cek('total karyawan 7', daftarKaryawan(usahaId, false).length === 7, daftarKaryawan(usahaId, false).length);
}

// ---------------------------------------------------------------------------
bagian('impor_karyawan: CSV pemisah koma + nama berkutip');
{
	const csv = [
		'nama,gaji_pokok,nomor',
		'"Hartono, S.Pd",3.200.000,',
		'Indah Permata,2.900.000,08555999000',
	].join('\n');
	simpanBerkasMasuk(OWNER, { nama: 'karyawan-koma.csv', data: Buffer.from(csv, 'utf8') });

	const pratinjau = await jalankan(imporKaryawanTool(OWNER), {});
	cek('CSV koma terbaca', pratinjau.output.ok === true, pratinjau.output);
	cek('dua baris', pratinjau.output.jumlah_terbaca === 2, pratinjau.output.jumlah_terbaca);
	cek(
		'nama berkutip utuh',
		pratinjau.output.karyawan[0].nama === 'Hartono, S.Pd',
		pratinjau.output.karyawan[0].nama,
	);

	const simpan = await jalankan(imporKaryawanTool(OWNER), { simpan: true });
	cek('tersimpan', simpan.output.ok === true && simpan.output.jumlah_tersimpan === 2, simpan.output);
	cek('total karyawan 9', daftarKaryawan(usahaId, false).length === 9);
}

// ---------------------------------------------------------------------------
bagian('impor_karyawan: XLSX (ExcelJS)');
{
	const wb = new ExcelJS.Workbook();
	const ws = wb.addWorksheet('Karyawan');
	ws.addRow(['Nama', 'Gaji Pokok', 'Tunjangan Tetap', 'Jabatan', 'Tanggal Masuk']);
	ws.addRow(['Maya Anggraini', 4_750_000, 300_000, 'Admin', new Date('2026-11-05T00:00:00Z')]);
	ws.addRow(['Fajar Nugroho', '3.900.000', '0', 'Supir', '2026-11-06']);
	const buffer = Buffer.from(await wb.xlsx.writeBuffer());
	simpanBerkasMasuk(OWNER, { nama: 'karyawan.xlsx', data: buffer });

	const pratinjau = await jalankan(imporKaryawanTool(OWNER), {});
	cek('XLSX terbaca', pratinjau.output.ok === true, pratinjau.output);
	cek('berkas dikenali xlsx', pratinjau.output.berkas.jenis === 'xlsx', pratinjau.output.berkas);
	cek('dua baris XLSX', pratinjau.output.jumlah_terbaca === 2, pratinjau.output.jumlah_terbaca);
	cek(
		'angka dari sel angka',
		pratinjau.output.karyawan[0].gaji_pokok === 4_750_000,
		pratinjau.output.karyawan[0],
	);
	cek(
		'angka dari sel teks berformat ribuan',
		pratinjau.output.karyawan[1].gaji_pokok === 3_900_000,
		pratinjau.output.karyawan[1],
	);
	cek(
		'tanggal dari sel Date',
		pratinjau.output.karyawan[0].tanggal_masuk === '2026-11-05',
		pratinjau.output.karyawan[0].tanggal_masuk,
	);

	const simpan = await jalankan(imporKaryawanTool(OWNER), { simpan: true });
	cek('XLSX tersimpan', simpan.output.ok === true && simpan.output.jumlah_tersimpan === 2, simpan.output);
	cek('total karyawan 11', daftarKaryawan(usahaId, false).length === 11);
}

// ---------------------------------------------------------------------------
bagian('impor_karyawan: konflik harus dikonfirmasi');
{
	const csv = ['nama;gaji_pokok', 'Budi Santoso;7.000.000'].join('\n');
	simpanBerkasMasuk(OWNER, { nama: 'konflik.csv', data: Buffer.from(csv, 'utf8') });

	const pratinjau = await jalankan(imporKaryawanTool(OWNER), {});
	cek('pratinjau menandai konflik', pratinjau.output.jumlah_konflik > 0, pratinjau.output.konflik);
	cek('pratinjau tetap belum menyimpan', pratinjau.output.tersimpan === false);

	const simpan = await jalankan(imporKaryawanTool(OWNER), { simpan: true });
	cek('simpan tanpa konfirmasi ditolak', simpan.output.ok === false, simpan.output);
	cek('kode konflik_nama', simpan.output.kode === 'konflik_nama', simpan.output.kode);
	cek(
		'gaji lama belum berubah',
		daftarKaryawan(usahaId, false).find((k) => k.nama === 'Budi Santoso')?.gaji_pokok ===
			5_500_000,
	);

	const timpa = await jalankan(imporKaryawanTool(OWNER), { simpan: true, konfirmasi_timpa: true });
	cek('dengan konfirmasi berhasil', timpa.output.ok === true, timpa.output);
	cek(
		'gaji Budi menjadi 7.000.000',
		daftarKaryawan(usahaId, false).find((k) => k.nama === 'Budi Santoso')?.gaji_pokok ===
			7_000_000,
	);
}

// ---------------------------------------------------------------------------
bagian('impor_karyawan: baris bermasalah dilaporkan, yang benar tetap bisa disimpan');
{
	const csv = [
		'nama;gaji_pokok;tanggal_masuk',
		'Nia Ramadhani;3.300.000;2026-11-07',
		'Bayu Saputra;tidak tahu;2026-11-08',
		'Lia Kartika;2.700.000;2026-13-45',
	].join('\n');
	simpanBerkasMasuk(OWNER, { nama: 'campur.csv', data: Buffer.from(csv, 'utf8') });

	const pratinjau = await jalankan(imporKaryawanTool(OWNER), {});
	cek('pratinjau berhasil', pratinjau.output.ok === true, pratinjau.output);
	cek('satu baris terbaca', pratinjau.output.jumlah_terbaca === 1, pratinjau.output.jumlah_terbaca);
	cek('dua baris gagal dilaporkan', pratinjau.output.baris_gagal.length === 2, pratinjau.output.baris_gagal);
	cek(
		'baris gagal menyebut nomor baris',
		pratinjau.output.baris_gagal.map((b) => b.baris).join(',') === '3,4',
		pratinjau.output.baris_gagal,
	);
}

// ---------------------------------------------------------------------------
bagian('impor_karyawan: keamanan path dan ukuran');
{
	// Berkas chat lain tidak boleh terbaca.
	const asingCsv = 'nama;gaji_pokok\nOrang Lain;1000000';
	simpanBerkasMasuk(ASING, { nama: 'milik-asing.csv', data: Buffer.from(asingCsv, 'utf8') });
	const asing = await jalankan(imporKaryawanTool(ASING), {});
	cek(
		'nomor asing ditolak (bukan pemilik)',
		asing.output.ok === false && asing.output.kode === 'belum_terdaftar',
		asing.output,
	);

	// Berkas yang dikirim admin tidak terlihat sebagai milik owner.
	simpanBerkasMasuk(ADMIN, { nama: 'milik-admin.csv', data: Buffer.from(asingCsv, 'utf8') });
	const daftarOwner = (await jalankan(imporKaryawanTool(OWNER), {})).output;
	cek(
		'berkas admin tidak terbaca owner',
		daftarOwner.berkas?.nama !== 'milik-admin.csv',
		daftarOwner.berkas,
	);

	// Path absolut / traversal di berkas_id tidak bisa dipakai.
	const traversal = await jalankan(imporKaryawanTool(OWNER), {
		berkas_id: '../../etc/passwd.csv',
	});
	cek(
		'traversal ditolak',
		traversal.output.ok === false && traversal.output.kode === 'berkas_masuk_tidak_ada',
		traversal.output,
	);
	const absolut = await jalankan(imporKaryawanTool(OWNER), {
		berkas_id: resolve('data', 'uji-batch.db'),
	});
	cek('path absolut ditolak', absolut.output.ok === false, absolut.output);

	// Ekstensi lain ditolak.
	let tolakEkstensi = false;
	try {
		simpanBerkasMasuk(OWNER, { nama: 'jahat.exe', data: Buffer.from('x') });
	} catch (error) {
		tolakEkstensi = error?.kode === 'jenis_berkas_tidak_didukung';
	}
	cek('ekstensi .exe ditolak', tolakEkstensi === true);

	// Berkas kebesaran ditolak.
	let tolakBesar = false;
	try {
		simpanBerkasMasuk(OWNER, {
			nama: 'besar.csv',
			data: Buffer.alloc(BATAS_BERKAS_MASUK + 1, 65),
		});
	} catch (error) {
		tolakBesar = error?.kode === 'berkas_terlalu_besar';
	}
	cek('berkas > 5 MB ditolak', tolakBesar === true);

	// Berkas kosong ditolak.
	let tolakKosong = false;
	try {
		simpanBerkasMasuk(OWNER, { nama: 'kosong.csv', data: Buffer.alloc(0) });
	} catch (error) {
		tolakKosong = error?.kode === 'berkas_kosong';
	}
	cek('berkas kosong ditolak', tolakKosong === true);
}

// ---------------------------------------------------------------------------
bagian('impor_karyawan: berkas tanpa kolom wajib');
{
	simpanBerkasMasuk(OWNER, {
		nama: 'salah-kolom.csv',
		data: Buffer.from('nama;tunjangan\nTanpa Gaji;100000', 'utf8'),
	});
	const hasil = await jalankan(imporKaryawanTool(OWNER), {});
	cek('kolom gaji_pokok hilang ditolak', hasil.output.ok === false, hasil.output);
	cek('kode kolom_gaji_tidak_ada', hasil.output.kode === 'kolom_gaji_tidak_ada', hasil.output.kode);

	simpanBerkasMasuk(OWNER, {
		nama: 'tanpa-nama.csv',
		data: Buffer.from('gaji_pokok;tunjangan\n1000000;0', 'utf8'),
	});
	const tanpaNama = await jalankan(imporKaryawanTool(OWNER), {});
	cek('kolom nama hilang ditolak', tanpaNama.output.ok === false, tanpaNama.output);
	cek('kode kolom_nama_tidak_ada', tanpaNama.output.kode === 'kolom_nama_tidak_ada', tanpaNama.output.kode);
}

// ---------------------------------------------------------------------------
bagian('ringkas');
{
	const semua = daftarKaryawan(usahaId, false);
	const totalPokok = semua.reduce((n, k) => n + k.gaji_pokok, 0);
	console.log(`Karyawan: ${semua.length}, total gaji pokok ${totalPokok}`);
	console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);
}

tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-batch.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-batch.db${akhiran}`);
	}
}
rmSync('data/masuk', { recursive: true, force: true });

process.exit(gagal === 0 ? 0 : 1);

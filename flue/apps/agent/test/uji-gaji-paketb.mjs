// Uji Paket B pekerja: P1c (harian), P12 (prorata), P1a (tunjangan harian),
// P1d (atur_gaji), P13 (kena_bpjs). Jalankan dari sandbox/:
//   node test/uji-gaji-paketb.mjs
//
// Aturan yang dibuktikan:
//  - Karyawan 'bulanan' tanpa prorata & tanpa tunjangan harian menghasilkan
//    angka PERSIS SAMA seperti rumus lama (dihitung manual di sini).
//  - Karyawan 'harian' = tarif x hari hadir, tanpa potongan alfa, dan rincian
//    rumusnya muncul di pratinjau.
//  - Bulan pertama diprorata sejak tanggal_masuk dan tercatat di slip.
//  - Tunjangan per hari hadir tampil sebagai baris sendiri di slip.
//  - atur_gaji hanya pemilik dan perubahannya terlihat di hitungan berikutnya.
//  - kena_bpjs = 0 -> BPJS karyawan dan pemberi nol.
//  - Payroll final tetap tidak bisa diubah.

import { mkdirSync, rmSync } from 'node:fs';

process.env.BUKU_DB = 'data/uji-gaji-paketb.db';
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';
process.env.MEMORI_DB = 'data/uji-gaji-paketb-agent.db';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-gaji-paketb.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
	rmSync(`data/uji-gaji-paketb-agent.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { koneksiBuku, tutupBukuDb, bacaPengaturan } = await import('../src/buku/db.ts');
const { aturUsahaTool } = await import('../src/tools/buku.ts');
const {
	aturGajiTool,
	catatAbsensiTool,
	jalankanGajiTool,
	konfirmasiGajiTool,
	tambahKaryawanTool,
	ubahKaryawanTool,
} = await import('../src/tools/gaji.ts');
const { hitungGaji } = await import('../src/buku/gaji.ts');
const { dokumenSlipGaji } = await import('../src/buku/slip.ts');
const { tambahPengguna } = await import('../src/buku/pengguna.ts');

const OWNER = '628111222333@s.whatsapp.net';
const ADMIN = '628222333444@s.whatsapp.net';
const PERIODE = '2026-11';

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
const cari = (baris, nama) => baris.find((b) => b.nama === nama);

let usahaId = 0;

// ---------------------------------------------------------------------------
bagian('persiapan + skema');
{
	const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Paket B', jenis_usaha: 'dagang' });
	cek('atur_usaha berhasil', setup.output.ok === true, setup.output);
	usahaId = setup.output.usaha_id;

	const k = koneksiBuku();
	cek('user_version = 6', Number(k.prepare('PRAGMA user_version').get()?.user_version) === 6);
	const kolom = k.prepare('PRAGMA table_info(karyawan)').all().map((c) => c.name);
	cek('kolom kena_bpjs ada', kolom.includes('kena_bpjs'), kolom);
	const kolomBaris = k.prepare('PRAGMA table_info(payroll_baris)').all().map((c) => c.name);
	cek('kolom tunjangan_harian ada', kolomBaris.includes('tunjangan_harian'), kolomBaris);

	tambahPengguna(usahaId, OWNER, { nomor: '08222333444', peran: 'admin', nama: 'Admin Paket B' });
	cek('admin terdaftar', k.prepare('SELECT peran FROM pengguna WHERE jid = ?').get(ADMIN)?.peran === 'admin');
}

// ---------------------------------------------------------------------------
bagian('karyawan uji');
{
	// Budi: bulanan murni, masuk jauh sebelum periode -> tidak diprorata.
	const budi = await jalankan(tambahKaryawanTool(OWNER), {
		nama: 'Budi Bulanan',
		gaji_pokok: 5_000_000,
		tunjangan_tetap: 500_000,
		tanggal_masuk: '2026-01-05',
	});
	cek('Budi bulanan dibuat', budi.output.ok === true, budi.output);

	// Dodik: harian, gaji_pokok = TARIF HARIAN.
	const dodik = await jalankan(tambahKaryawanTool(OWNER), {
		nama: 'Dodik Harian',
		gaji_pokok: 100_000,
		tipe: 'harian',
		tanggal_masuk: '2026-10-01',
	});
	cek('Dodik harian dibuat', dodik.output.ok === true, dodik.output);

	// Eka: bulanan masuk 18 November -> prorata 13/30.
	const eka = await jalankan(tambahKaryawanTool(OWNER), {
		nama: 'Eka Prorata',
		gaji_pokok: 4_000_000,
		tanggal_masuk: '2026-11-18',
	});
	cek('Eka dibuat', eka.output.ok === true, eka.output);

	// Fajar: bulanan tanpa BPJS.
	const fajar = await jalankan(tambahKaryawanTool(OWNER), {
		nama: 'Fajar Non BPJS',
		gaji_pokok: 3_000_000,
		tanggal_masuk: '2026-02-01',
	});
	cek('Fajar dibuat', fajar.output.ok === true, fajar.output);
	const ubah = await jalankan(ubahKaryawanTool(OWNER), { karyawan: 'Fajar Non BPJS', kena_bpjs: false });
	cek('kena_bpjs Fajar = false', ubah.output.ok === true && ubah.output.kena_bpjs === false, ubah.output);

	// Absensi: Budi 20 hadir + 2 alfa; Dodik 20 hadir + 5 alfa; Eka 13 hadir; Fajar 25 hadir.
	await jalankan(catatAbsensiTool(OWNER), { karyawan: 'Budi', tanggal: '2026-11-02', sampai: '2026-11-21', status: 'hadir' });
	await jalankan(catatAbsensiTool(OWNER), { karyawan: 'Budi', tanggal: '2026-11-24', sampai: '2026-11-25', status: 'alfa' });
	await jalankan(catatAbsensiTool(OWNER), { karyawan: 'Dodik', tanggal: '2026-11-02', sampai: '2026-11-21', status: 'hadir' });
	await jalankan(catatAbsensiTool(OWNER), { karyawan: 'Dodik', tanggal: '2026-11-23', sampai: '2026-11-27', status: 'alfa' });
	await jalankan(catatAbsensiTool(OWNER), { karyawan: 'Eka', tanggal: '2026-11-18', sampai: '2026-11-30', status: 'hadir' });
	await jalankan(catatAbsensiTool(OWNER), { karyawan: 'Fajar', tanggal: '2026-11-01', sampai: '2026-11-25', status: 'hadir' });
}

// ---------------------------------------------------------------------------
bagian('P1c: regresi bulanan sama persis dengan rumus lama');
{
	const hasil = hitungGaji({ usahaId, periode: PERIODE });
	const budi = cari(hasil.baris, 'Budi Bulanan');

	// Rumus LAMA (sebelum Paket B), ditulis ulang apa adanya:
	const pokokLama = 5_000_000;
	const tunjanganLama = 500_000;
	const potonganLama = Math.round(pokokLama / 25) * 2; // 400.000
	const brutoLama = pokokLama + tunjanganLama; // tanpa lembur
	const bpjsLama = Math.round((Math.min(brutoLama, 10_000_000) * 400) / 10_000); // 220.000
	const netoLama = brutoLama - potonganLama - bpjsLama;

	cek('bulanan: gaji_pokok sama', budi?.gaji_pokok === pokokLama, budi?.gaji_pokok);
	cek('bulanan: tunjangan sama', budi?.tunjangan === tunjanganLama, budi?.tunjangan);
	cek('bulanan: tunjangan_harian nol', budi?.tunjangan_harian === 0, budi?.tunjangan_harian);
	cek('bulanan: bruto sama', budi?.bruto === brutoLama, { dapat: budi?.bruto, harap: brutoLama });
	cek('bulanan: potongan absensi sama', budi?.potongan_absensi === potonganLama, budi?.potongan_absensi);
	cek('bulanan: BPJS karyawan sama', budi?.bpjs_karyawan === bpjsLama, budi?.bpjs_karyawan);
	cek('bulanan: neto sama', budi?.neto === netoLama, { dapat: budi?.neto, harap: netoLama });
	cek('bulanan: tidak ada rincian rumus', budi?.rincian.length === 0, budi?.rincian);
}

// ---------------------------------------------------------------------------
bagian('P1c: harian = tarif x hari hadir, tanpa potongan alfa');
{
	const hasil = hitungGaji({ usahaId, periode: PERIODE });
	const dodik = cari(hasil.baris, 'Dodik Harian');
	cek('harian: tipe terbaca', dodik?.tipe === 'harian', dodik?.tipe);
	cek('harian: pokok = 100.000 x 20', dodik?.gaji_pokok === 2_000_000, dodik?.gaji_pokok);
	cek('harian: tanpa potongan alfa', dodik?.potongan_absensi === 0, dodik?.potongan_absensi);
	cek('harian: bruto 2.000.000', dodik?.bruto === 2_000_000, dodik?.bruto);
	cek(
		'harian: rincian rumus tampil',
		dodik?.rincian.some((r) => r.includes('Rp100.000 x 20 hari = Rp2.000.000')),
		dodik?.rincian,
	);

	const pratinjau = await jalankan(jalankanGajiTool(OWNER), { periode: PERIODE });
	const barisPratinjau = cari(pratinjau.output.baris, 'Dodik Harian');
	cek('pratinjau: rincian dikirim ke model', barisPratinjau?.rincian?.length > 0, barisPratinjau?.rincian);
	cek('pratinjau: teks memuat (harian)', pratinjau.output.teks.includes('(harian)'), pratinjau.output.teks);
	cek(
		'pratinjau: teks memuat rumus harian',
		pratinjau.output.teks.includes('Rp100.000 x 20 hari = Rp2.000.000'),
		pratinjau.output.teks,
	);
}

// ---------------------------------------------------------------------------
bagian('P12: prorata bulan pertama');
{
	const hasil = hitungGaji({ usahaId, periode: PERIODE });
	const eka = cari(hasil.baris, 'Eka Prorata');
	// November 30 hari; masuk tanggal 18 -> 13 hari.
	const harap = Math.round((4_000_000 * 13) / 30); // 1.733.333
	cek('prorata: gaji pokok 13/30', eka?.gaji_pokok === harap, { dapat: eka?.gaji_pokok, harap });
	cek(
		'prorata: catatan di slip',
		eka?.catatan.some((c) => c.includes('Prorata bulan pertama')),
		eka?.catatan,
	);
	cek(
		'prorata: rincian menyebut 13/30',
		eka?.rincian.some((r) => r.includes('13/30')),
		eka?.rincian,
	);

	// Bulan sesudahnya tidak diprorata.
	const desember = hitungGaji({ usahaId, periode: '2026-12' });
	const ekaDes = cari(desember.baris, 'Eka Prorata');
	cek('prorata: bulan berikutnya penuh', ekaDes?.gaji_pokok === 4_000_000, ekaDes?.gaji_pokok);
}

// ---------------------------------------------------------------------------
bagian('P13: kena_bpjs = 0 tidak dipotong BPJS');
{
	const hasil = hitungGaji({ usahaId, periode: PERIODE });
	const fajar = cari(hasil.baris, 'Fajar Non BPJS');
	cek('non-BPJS: bpjs karyawan 0', fajar?.bpjs_karyawan === 0, fajar?.bpjs_karyawan);
	cek('non-BPJS: bpjs pemberi 0', fajar?.bpjs_pemberi === 0, fajar?.bpjs_pemberi);
	cek('non-BPJS: bruto tetap penuh', fajar?.bruto === 3_000_000, fajar?.bruto);
	cek(
		'non-BPJS: catatan menyebut alasan',
		fajar?.catatan.some((c) => c.includes('kena_bpjs = 0')),
		fajar?.catatan,
	);
}

// ---------------------------------------------------------------------------
bagian('P1d: atur_gaji hanya pemilik dan berpengaruh');
{
	const admin = await jalankan(aturGajiTool(ADMIN), { tunjangan_harian: 15_000 });
	cek('admin tidak boleh atur_gaji', admin.output.ok === false && admin.output.kode === 'tidak_berhak', admin.output.kode);

	const kosong = await jalankan(aturGajiTool(OWNER), {});
	cek('tanpa angka ditolak', kosong.output.ok === false && kosong.output.kode === 'tidak_ada_perubahan', kosong.output.kode);

	const atur = await jalankan(aturGajiTool(OWNER), { tunjangan_harian: 15_000, gaji_hari_kerja: 20 });
	cek('atur_gaji ok', atur.output.ok === true, atur.output);
	cek(
		'pengaturan kosong memakai bawaan, bukan 0',
		atur.output.gaji_batas_upah_bpjs === 10_000_000,
		atur.output.gaji_batas_upah_bpjs,
	);
	cek('tunjangan_harian tersimpan', bacaPengaturan(usahaId, 'tunjangan_harian') === '15000');
	cek('gaji_hari_kerja tersimpan', bacaPengaturan(usahaId, 'gaji_hari_kerja') === '20');

	const hasil = hitungGaji({ usahaId, periode: PERIODE });
	const eka = cari(hasil.baris, 'Eka Prorata');
	cek('tunjangan harian Eka = 15.000 x 13', eka?.tunjangan_harian === 195_000, eka?.tunjangan_harian);
	cek('bruto Eka ikut naik', eka?.bruto === Math.round((4_000_000 * 13) / 30) + 195_000, eka?.bruto);

	// gaji_hari_kerja 20 mengubah potongan alfa Budi: round(5jt/20)*2 = 500.000.
	const budi = cari(hasil.baris, 'Budi Bulanan');
	cek('gaji_hari_kerja baru dipakai', budi?.potongan_absensi === 500_000, budi?.potongan_absensi);

	const batas = await jalankan(aturGajiTool(OWNER), { gaji_batas_upah_bpjs: 4_000_000 });
	cek('batas upah BPJS tersimpan', batas.output.gaji_batas_upah_bpjs === 4_000_000, batas.output);
	const hasil2 = hitungGaji({ usahaId, periode: PERIODE });
	const budi2 = cari(hasil2.baris, 'Budi Bulanan');
	cek('batas upah membatasi BPJS', budi2?.bpjs_karyawan === 160_000, budi2?.bpjs_karyawan);
}

// ---------------------------------------------------------------------------
bagian('P1a: tunjangan harian jadi baris sendiri di slip');
{
	const hasil = hitungGaji({ usahaId, periode: PERIODE });
	const eka = cari(hasil.baris, 'Eka Prorata');
	const dok = dokumenSlipGaji(
		{ namaUsaha: 'Toko Paket B', nama: 'Eka Prorata', periode: PERIODE },
		eka,
	);
	const pendapatan = dok.tabel.find((t) => t.judul === 'Pendapatan')?.baris ?? [];
	const barisTunjangan = pendapatan.find((b) => String(b[0]).startsWith('Tunjangan harian'));
	cek('slip punya baris Tunjangan harian', Boolean(barisTunjangan), pendapatan);
	cek('baris menyebut 15.000 x 13 hari', String(barisTunjangan?.[0]).includes('Rp15.000 × 13 hari'), barisTunjangan?.[0]);
	cek('nilai baris = 195.000', barisTunjangan?.[1] === 195_000, barisTunjangan?.[1]);
	cek('tunjangan tetap tidak dobel di slip', !pendapatan.some((b) => b[0] === 'Tunjangan tetap'), pendapatan);
}

// ---------------------------------------------------------------------------
bagian('finalisasi: rincian tersimpan, final tidak bisa diubah');
{
	const final = await jalankan(konfirmasiGajiTool(OWNER), { periode: PERIODE });
	cek('finalisasi ok', final.output.ok === true, final.output);

	const k = koneksiBuku();
	const baris = k.prepare("SELECT * FROM payroll_baris WHERE nama = 'Dodik Harian'").get();
	cek('payroll menyimpan gaji harian', Number(baris?.gaji_pokok) === 2_000_000, baris?.gaji_pokok);
	cek('payroll menyimpan tunjangan_harian', Number(baris?.tunjangan_harian) === 300_000, baris?.tunjangan_harian);

	const dobel = await jalankan(konfirmasiGajiTool(OWNER), { periode: PERIODE });
	cek('final kedua ditolak', dobel.output.ok === false && dobel.output.kode === 'sudah_final', dobel.output.kode);
}

// ---------------------------------------------------------------------------
bagian('ringkas');
{
	const k = koneksiBuku();
	console.log(`Karyawan: ${k.prepare('SELECT COUNT(*) AS n FROM karyawan').get()?.n}; payroll: ${k.prepare('SELECT COUNT(*) AS n FROM payroll').get()?.n}`);
}

tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-gaji-paketb.db${akhiran}`, { force: true });
	} catch {
		// Windows kadang masih mengunci file; tidak menggagalkan uji.
	}
}

console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

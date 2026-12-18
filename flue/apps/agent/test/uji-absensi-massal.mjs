// Uji Paket C: P14 (absensi massal) + P2 (upah per jam), tanpa model.
// Jalankan dari sandbox/: node test/uji-absensi-massal.mjs
//
// Yang dibuktikan:
//  1. Satu panggilan mengisi banyak karyawan (bukan satu per satu).
//  2. Pola sebulan menampilkan pratinjau dan TIDAK menyimpan sebelum disetujui.
//  3. Salin bulan lalu menyebut sumbernya dan TIDAK menimpa tanggal yang ada.
//  4. Upah per jam = jam absensi x gaji_pokok, tanpa kolom baru.

import { mkdirSync, rmSync } from 'node:fs';

process.env.BUKU_DB = 'data/uji-absensi-massal.db';
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';
process.env.MEMORI_DB = 'data/uji-absensi-massal-agent.db';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-absensi-massal.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
	rmSync(`data/uji-absensi-massal-agent.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { koneksiBuku } = await import('../src/buku/db.ts');
const { aturUsahaTool } = await import('../src/tools/buku.ts');
const { catatAbsensiTool, jalankanGajiTool, tambahKaryawanTool } = await import('../src/tools/gaji.ts');

const OWNER = '628111222333@s.whatsapp.net';
const ADMIN = '628222333444@s.whatsapp.net';

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
};
const bagian = (judul) => console.log(`\n== ${judul} ==`);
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
const hitungAbsensi = (bulan) =>
	Number(
		koneksiBuku()
			.prepare('SELECT COUNT(*) AS n FROM absensi WHERE substr(tanggal, 1, 7) = ?')
			.get(bulan)?.n ?? 0,
	);

// ---------------------------------------------------------------------------
bagian('setup');
{
	const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Absensi', jenis_usaha: 'dagang' });
	cek('usaha siap', setup.output.ok === true, setup.output.kode);

	for (const [nama, gaji, tipe] of [
		['Budi Santoso', 5000000, 'bulanan'],
		['Siti Aminah', 4000000, 'bulanan'],
		['Andi Wijaya', 6000000, 'bulanan'],
	]) {
		const k = await jalankan(tambahKaryawanTool(OWNER), { nama, gaji_pokok: gaji, tipe });
		cek(`karyawan ${nama}`, k.output.ok === true, k.output.kode);
	}
}

// ---------------------------------------------------------------------------
bagian('P14a: satu panggilan untuk semua karyawan');
{
	const semua = await jalankan(catatAbsensiTool(OWNER), {
		semua_karyawan: true,
		tanggal: '2026-11-02',
		status: 'hadir',
	});
	cek('semua karyawan tercatat dalam satu panggilan', semua.output.ok === true, semua.output.kode);
	cek('jumlah 3 baris (bukan 1)', semua.output.jumlah === 3, semua.output.jumlah);
	cek('tidak ada yang dilewati', semua.output.dilewati.length === 0, semua.output.dilewati);
	cek('tersimpan', semua.output.tersimpan === true);
	cek('database berisi 3 baris', hitungAbsensi('2026-11') === 3, hitungAbsensi('2026-11'));
}

// ---------------------------------------------------------------------------
bagian('P14b: pola sebulan pratinjau dulu, tidak menyimpan');
{
	const sebelum = hitungAbsensi('2026-12');
	const pratinjau = await jalankan(catatAbsensiTool(OWNER), {
		semua_karyawan: true,
		tanggal: '2026-12-01',
		sampai: '2026-12-31',
		pola: [
			{ hari: ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'], status: 'hadir' },
			{ hari: ['minggu'], status: 'libur' },
		],
	});
	cek('pola: pratinjau ok', pratinjau.output.ok === true, pratinjau.output.kode);
	cek('pola: belum tersimpan', pratinjau.output.tersimpan === false);
	cek('pola: pratinjau menyebut Lanjut', pratinjau.output.teks.includes('Lanjut'), pratinjau.output.teks);
	cek('pola: 3 karyawan x 31 hari = 93', pratinjau.output.jumlah === 93, pratinjau.output.jumlah);
	cek('pola: 4 libur x 3 = 12', pratinjau.output.per_status.libur === 12, pratinjau.output.per_status);
	cek('pola: belum ada baris tersimpan', hitungAbsensi('2026-12') === sebelum, {
		sebelum,
		sesudah: hitungAbsensi('2026-12'),
	});

	const simpan = await jalankan(catatAbsensiTool(OWNER), {
		semua_karyawan: true,
		tanggal: '2026-12-01',
		sampai: '2026-12-31',
		pola: [
			{ hari: ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'], status: 'hadir' },
			{ hari: ['minggu'], status: 'libur' },
		],
		simpan: true,
	});
	cek('pola: simpan setelah setuju', simpan.output.tersimpan === true);
	cek('pola: 93 baris tersimpan', hitungAbsensi('2026-12') === 93, hitungAbsensi('2026-12'));
}

// ---------------------------------------------------------------------------
bagian('P14c: salin bulan lalu, tidak menimpa tanggal yang sudah ada');
{
	// Tanggal 2026-12-01 sudah terisi pola di atas. Salin November -> Desember
	// harus melewati semua tanggal Desember yang sudah ada.
	const salin = await jalankan(catatAbsensiTool(OWNER), {
		semua_karyawan: true,
		tanggal: '2026-12-01',
		sampai: '2026-12-31',
		salin_dari: '2026-11',
		simpan: true,
	});
	cek('salin: ok', salin.output.ok === true, salin.output.kode);
	cek('salin: menyebut sumber November', salin.output.teks.includes('November'), salin.output.teks);
	cek('salin: tidak menambah baris (semua sudah ada)', salin.output.jumlah === 0, salin.output.jumlah);
	cek('salin: tanggal lama dilewati', salin.output.dilewati.length > 0, salin.output.dilewati.length);
	cek('salin: jumlah baris Desember tetap 93', hitungAbsensi('2026-12') === 93, hitungAbsensi('2026-12'));

	// Status 2026-11-02 tetap seperti aslinya (hadir), bukan tertimpa.
	const baris = koneksiBuku()
		.prepare("SELECT status FROM absensi WHERE tanggal = '2026-12-02' LIMIT 1")
		.get();
	cek('salin: status lama dipertahankan', baris?.status === 'hadir', baris);
}

// ---------------------------------------------------------------------------
bagian('P2: upah per jam dari jam absensi');
{
	const k = await jalankan(tambahKaryawanTool(OWNER), {
		nama: 'Joko Per Jam',
		gaji_pokok: 25000,
		tipe: 'per_jam',
	});
	cek('karyawan per_jam tersimpan', k.output.ok === true, k.output.kode);

	// Tiga hari hadir: 03 & 04 08:00-12:00 (4 jam masing-masing) + 05 08:00-16:00
	// (8 jam) = 16 jam kerja.
	const absen = await jalankan(catatAbsensiTool(OWNER), {
		karyawan: 'Joko Per Jam',
		tanggal: '2026-11-03',
		sampai: '2026-11-04',
		status: 'hadir',
		jam_masuk: '08:00',
		jam_keluar: '12:00',
	});
	cek('absensi per_jam tercatat', absen.output.ok === true, absen.output.kode);
	await jalankan(catatAbsensiTool(OWNER), {
		karyawan: 'Joko Per Jam',
		tanggal: '2026-11-05',
		status: 'hadir',
		jam_masuk: '08:00',
		jam_keluar: '16:00',
	});

	const pratinjau = await jalankan(jalankanGajiTool(OWNER), { periode: '2026-11' });
	const joko = pratinjau.output.baris.find((b) => b.nama === 'Joko Per Jam');
	cek('per_jam: 16 jam kerja', joko?.jam_kerja === 16, joko?.jam_kerja);
	cek('per_jam: 16 x 25.000 = 400.000', joko?.gaji_pokok === 400000, joko?.gaji_pokok);
	cek('per_jam: tanpa potongan alfa', joko?.potongan_absensi === 0, joko?.potongan_absensi);
	cek(
		'per_jam: rincian rumus tampil',
		(joko?.rincian ?? []).some((r) => r.includes('16 jam')),
		joko?.rincian,
	);
}

// ---------------------------------------------------------------------------
bagian('gerbang peran');
{
	const admin = await jalankan(catatAbsensiTool(ADMIN), {
		semua_karyawan: true,
		tanggal: '2026-11-06',
		status: 'hadir',
	});
	cek('admin bukan pengguna buku ditolak', admin.output.ok === false, admin.output.kode);
}

console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

// Uji jadwal pengingat upah (Paket A: J1a pengingat_absensi, J1b pengingat_gaji).
// Jalankan dari sandbox/: node test/uji-jadwal-gaji.mjs
//
// Yang dibuktikan:
//  1. Registry mengenal dua jenis baru dengan jam bawaan 17:00 dan 09:00.
//  2. Tanggal jatuh tempo gaji disimpan di kolom opsi (JSON), bukan kolom baru.
//  3. Pengingat absensi menyebut HANYA karyawan yang belum punya catatan hari itu.
//  4. Pengingat absensi diam kalau semua sudah tercatat.
//  5. Pengingat gaji hanya jalan pada tanggal jatuh tempo, dan diam kalau
//     payroll periode itu sudah final.
//  6. Keduanya tidak menulis payroll/jurnal (tidak memanggil jalankan_gaji atau
//     konfirmasi_gaji) dan tidak menggandakan pesan di hari yang sama.
//  7. Keduanya diam kalau BUKU_GAJI mati.

import { mkdirSync, rmSync } from 'node:fs';

process.env.BUKU_DB = 'data/uji-jadwal-gaji.db';
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';
process.env.MEMORI_DB = 'data/uji-jadwal-gaji-agent.db';
process.env.WA_DEV_NUMBER = '628111222333';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-jadwal-gaji.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
	rmSync(`data/uji-jadwal-gaji-agent.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { koneksiBuku, sudahJalan, tutupBukuDb } = await import('../src/buku/db.ts');
const { aturUsahaTool } = await import('../src/tools/buku.ts');
const { jadwalkanLaporanTool, daftarJadwalBukuTool, batalJadwalBukuTool } = await import(
	'../src/tools/buku-admin.ts'
);
const { tambahKaryawanTool, catatAbsensiTool } = await import('../src/tools/gaji.ts');
const {
	REGISTRY,
	daftarJenisJadwal,
	jenisJadwalValid,
	periksaJadwalBuku,
} = await import('../src/buku/jadwal.ts');
const { ambilOutbox, closeMemori } = await import('../src/memori.ts');
const { tanggalWib } = await import('../src/waktu.ts');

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

function wibKeDate(tanggal, jam, menit) {
	return new Date(`${tanggal}T${String(jam).padStart(2, '0')}:${String(menit).padStart(2, '0')}:00+07:00`);
}

const pesanBaru = (sejak) => ambilOutbox(100).slice(sejak);

// ---------------------------------------------------------------------------
bagian('registry jenis baru');
{
	const daftar = daftarJenisJadwal();
	cek('registry punya pengingat_absensi', daftar.some((j) => j.jenis === 'pengingat_absensi'), daftar.map((j) => j.jenis));
	cek('registry punya pengingat_gaji', daftar.some((j) => j.jenis === 'pengingat_gaji'));
	cek('absensi bawaan 17:00', REGISTRY.pengingat_absensi.jam === 17 && REGISTRY.pengingat_absensi.menit === 0);
	cek('gaji bawaan 09:00', REGISTRY.pengingat_gaji.jam === 9 && REGISTRY.pengingat_gaji.menit === 0);
	cek('gaji bawaan tanggal 25', REGISTRY.pengingat_gaji.tanggal === 25);
	cek('kedua jenis valid', jenisJadwalValid('pengingat_absensi') && jenisJadwalValid('pengingat_gaji'));
	cek('pengingat tanpa lampiran', REGISTRY.pengingat_absensi.format.length === 0 && REGISTRY.pengingat_gaji.format.length === 0);
	cek('rekap harian tetap ada', jenisJadwalValid('rekap_harian'));
}

// ---------------------------------------------------------------------------
bagian('data uji');
{
	const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Upah', jenis_usaha: 'dagang' });
	cek('usaha dibuat', setup.output.ok === true, setup.output.ok);

	for (const nama of ['Dodik', 'Sari', 'Budi']) {
		const k = await jalankan(tambahKaryawanTool(OWNER), { nama, gaji_pokok: 4_000_000 });
		cek(`karyawan ${nama} dibuat`, k.output.ok === true, k.output);
	}
}

// ---------------------------------------------------------------------------
bagian('jadwal dibuat lewat tool');
{
	const absensi = await jalankan(jadwalkanLaporanTool(OWNER), { jenis: 'pengingat_absensi' });
	cek('jadwal absensi ok', absensi.output.ok === true, absensi.output);
	cek('absensi 17:00', absensi.output.jam === 17 && absensi.output.menit === 0, [absensi.output.jam, absensi.output.menit]);
	cek('teks absensi menyebut 17:00', absensi.output.teks.includes('17:00'), absensi.output.teks);

	const gaji = await jalankan(jadwalkanLaporanTool(OWNER), { jenis: 'pengingat_gaji' });
	cek('jadwal gaji ok', gaji.output.ok === true, gaji.output);
	cek('teks gaji menyebut tanggal 25', gaji.output.teks.includes('tanggal 25'), gaji.output.teks);

	const baris = koneksiBuku().prepare("SELECT opsi FROM jadwal_buku WHERE jenis = 'pengingat_gaji' AND aktif = 1").get();
	const opsi = JSON.parse(baris.opsi);
	cek('tanggal jatuh tempo di kolom opsi', opsi.tanggal === 25, opsi);
	const kolom = koneksiBuku().prepare('PRAGMA table_info(jadwal_buku)').all().map((k) => k.name);
	cek('tidak ada kolom baru', !kolom.includes('tanggal') && !kolom.includes('jatuh_tempo'), kolom);
}

// ---------------------------------------------------------------------------
bagian('pengingat absensi: hanya yang belum tercatat');
{
	const hari = tanggalWib();
	const sebelum = ambilOutbox(100).length;

	// Dodik dan Sari sudah punya catatan hari ini; Budi belum.
	for (const nama of ['Dodik', 'Sari']) {
		const a = await jalankan(catatAbsensiTool(OWNER), { karyawan: nama, tanggal: hari, status: 'hadir' });
		cek(`absensi ${nama} tercatat`, a.output.ok === true, a.output);
	}

	const jalan = await periksaJadwalBuku(wibKeDate(hari, 17, 0));
	cek('pengingat absensi jalan', jalan.length === 1, jalan);

	const baru = pesanBaru(sebelum).filter((i) => i.jenis === 'teks');
	cek('satu pesan pengingat absensi', baru.length === 1, baru.map((i) => i.teks.slice(0, 30)));
	const teks = baru[0]?.teks ?? '';
	cek('menyebut yang belum tercatat', teks.includes('Budi'), teks);
	cek('tidak menyebut yang sudah tercatat', !teks.includes('Dodik') && !teks.includes('Sari'), teks);
	cek('menyebut jumlah hari tercatat', teks.includes('1 hari kerja'), teks);
	cek('kunci idempotensi tercatat', sudahJalan(`absensi:1:${hari}`) === true);

	// Pemanggilan kedua di hari yang sama tidak menggandakan.
	const jumlahSebelum = ambilOutbox(100).length;
	const lagi = await periksaJadwalBuku(wibKeDate(hari, 17, 2));
	cek('tidak jalan dua kali', lagi.length === 0, lagi);
	cek('antrean tidak bertambah', ambilOutbox(100).length === jumlahSebelum);
}

// ---------------------------------------------------------------------------
bagian('pengingat absensi diam kalau semua tercatat');
{
	const hari = tanggalWib();
	koneksiBuku().prepare('DELETE FROM kunci_job WHERE kunci = ?').run(`absensi:1:${hari}`);
	const a = await jalankan(catatAbsensiTool(OWNER), { karyawan: 'Budi', tanggal: hari, status: 'hadir' });
	cek('absensi Budi dilengkapi', a.output.ok === true, a.output);

	const jumlahSebelum = ambilOutbox(100).length;
	const jalan = await periksaJadwalBuku(wibKeDate(hari, 17, 1));
	cek('tidak ada pesan saat semua lengkap', jalan.length === 0 && ambilOutbox(100).length === jumlahSebelum, jalan);
}

// ---------------------------------------------------------------------------
bagian('pengingat gaji: tanggal jatuh tempo dan status final');
{
	const k = koneksiBuku();
	const jurnalSebelum = Number(k.prepare('SELECT COUNT(*) AS n FROM jurnal').get()?.n ?? 0);
	const payrollSebelum = Number(k.prepare('SELECT COUNT(*) AS n FROM payroll').get()?.n ?? 0);

	// Bukan tanggal 25: diam.
	const bukan = '2026-12-20';
	let sebelum = ambilOutbox(100).length;
	let jalan = await periksaJadwalBuku(wibKeDate(bukan, 9, 0));
	cek('diam di luar tanggal jatuh tempo', jalan.length === 0 && ambilOutbox(100).length === sebelum, jalan);

	// Tanggal 25: kirim satu pengingat.
	const tempo = '2026-12-25';
	sebelum = ambilOutbox(100).length;
	jalan = await periksaJadwalBuku(wibKeDate(tempo, 9, 0));
	cek('pengingat gaji jalan tanggal 25', jalan.length === 1, jalan);

	const baru = pesanBaru(sebelum).filter((i) => i.jenis === 'teks');
	cek('satu pesan pengingat gaji', baru.length === 1, baru.map((i) => i.teks.slice(0, 40)));
	const teks = baru[0]?.teks ?? '';
	cek('menyebut bulan Desember', teks.includes('Desember'), teks);
	cek('menanyakan kesiapan hitung', teks.includes('Mau saya siapkan'), teks);
	cek('kunci gaji tercatat', sudahJalan('gaji:1:2026-12') === true);

	// Tidak menulis apa pun: tidak memanggil jalankan_gaji/konfirmasi_gaji.
	cek('payroll tidak bertambah', Number(k.prepare('SELECT COUNT(*) AS n FROM payroll').get()?.n ?? 0) === payrollSebelum);
	cek('jurnal tidak bertambah', Number(k.prepare('SELECT COUNT(*) AS n FROM jurnal').get()?.n ?? 0) === jurnalSebelum);

	// Payroll final periode itu: diam, walau kunci dihapus.
	k.prepare(
		`INSERT INTO payroll (usaha_id, periode, nomor, status, total_bruto, total_potongan, total_neto, dibuat, dibuat_oleh)
		 VALUES (1, '2026-12', 'G-2026-12', 'final', 0, 0, 0, '2026-12-25T10:00:00+07:00', ?)`,
	).run(OWNER);
	k.prepare('DELETE FROM kunci_job WHERE kunci = ?').run('gaji:1:2026-12');

	sebelum = ambilOutbox(100).length;
	jalan = await periksaJadwalBuku(wibKeDate(tempo, 9, 1));
	cek('diam kalau payroll sudah final', jalan.length === 0 && ambilOutbox(100).length === sebelum, jalan);
	cek('kunci tidak dibuat saat final', sudahJalan('gaji:1:2026-12') === false);

	k.prepare("DELETE FROM payroll WHERE periode = '2026-12' AND usaha_id = 1").run();
}

// ---------------------------------------------------------------------------
bagian('BUKU_GAJI mati = pengingat diam');
{
	process.env.BUKU_GAJI = 'false';
	const hari = tanggalWib();
	koneksiBuku().prepare('DELETE FROM kunci_job WHERE kunci = ?').run(`absensi:1:${hari}`);
	const sebelum = ambilOutbox(100).length;
	const jalan = await periksaJadwalBuku(wibKeDate(hari, 17, 3));
	cek('absensi diam saat gaji mati', jalan.length === 0 && ambilOutbox(100).length === sebelum, jalan);
	process.env.BUKU_GAJI = 'true';
}

// ---------------------------------------------------------------------------
bagian('daftar jadwal menampilkan jenis baru');
{
	const daftar = await jalankan(daftarJadwalBukuTool(OWNER));
	cek('dua jadwal aktif', daftar.output.aktif === 2, daftar.output.teks);
	cek('label absensi tampil', daftar.output.teks.includes('Pengingat absensi'), daftar.output.teks);
	cek('label gaji tampil', daftar.output.teks.includes('Pengingat gaji'), daftar.output.teks);

	for (const j of koneksiBuku().prepare('SELECT id FROM jadwal_buku WHERE aktif = 1').all()) {
		await jalankan(batalJadwalBukuTool(OWNER), { id: j.id });
	}
	const kosong = await jalankan(daftarJadwalBukuTool(OWNER));
	cek('semua jadwal bisa dibatalkan', kosong.output.aktif === 0, kosong.output.teks);
}

// ---------------------------------------------------------------------------
bagian('ringkas');
console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);

tutupBukuDb();
closeMemori();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-jadwal-gaji.db${akhiran}`, { force: true });
		rmSync(`data/uji-jadwal-gaji-agent.db${akhiran}`, { force: true });
	} catch {
		// File terkunci; bukan kegagalan uji.
	}
}

process.exit(gagal === 0 ? 0 : 1);

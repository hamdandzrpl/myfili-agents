// Uji jadwal rekap_gaji_bulanan (tanggal 1, 09:00).
// Jalankan dari sandbox/: node test/uji-jadwal-rekap-gaji.mjs
//
// Yang dibuktikan:
//  1. Registry mengenal rekap_gaji_bulanan, bawaan tanggal 1 pukul 09:00.
//  2. Tanggal jatuh tempo disimpan di kolom opsi (JSON), bukan kolom baru.
//  3. Tanggal 1 dengan payroll bulan lalu FINAL: satu XLSX masuk antrean berkas.
//  4. Bulan lalu belum final: tidak mengirim apa pun, kunci tidak dibuat.
//  5. Bukan tanggal 1: diam. Pemanggilan kedua: tidak menggandakan.
//  6. Job tidak menulis payroll/jurnal (tidak memfinalkan gaji).
//  7. BUKU_GAJI mati: diam.

import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

process.env.BUKU_DB = 'data/uji-jadwal-rekap-gaji.db';
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';
process.env.MEMORI_DB = 'data/uji-jadwal-rekap-gaji-agent.db';
process.env.WA_DEV_NUMBER = '628111222333';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-jadwal-rekap-gaji.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
	rmSync(`data/uji-jadwal-rekap-gaji-agent.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}
rmSync('data/ekspor', { recursive: true, force: true });

const { koneksiBuku, sudahJalan, tutupBukuDb } = await import('../src/buku/db.ts');
const { aturUsahaTool } = await import('../src/tools/buku.ts');
const {
	REGISTRY,
	daftarJenisJadwal,
	jenisJadwalValid,
	periksaJadwalBuku,
} = await import('../src/buku/jadwal.ts');
const { jadwalkanLaporanTool } = await import('../src/tools/buku-admin.ts');
const { ambilOutbox, closeMemori } = await import('../src/memori.ts');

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

// ---------------------------------------------------------------------------
bagian('registry');
{
	const daftar = daftarJenisJadwal();
	cek('registry punya rekap_gaji_bulanan', daftar.some((j) => j.jenis === 'rekap_gaji_bulanan'), daftar.map((j) => j.jenis));
	cek('bawaan 09:00', REGISTRY.rekap_gaji_bulanan.jam === 9 && REGISTRY.rekap_gaji_bulanan.menit === 0);
	cek('bawaan tanggal 1', REGISTRY.rekap_gaji_bulanan.tanggal === 1);
	cek('jenis valid', jenisJadwalValid('rekap_gaji_bulanan') === true);
	cek('hanya lampiran xlsx', REGISTRY.rekap_gaji_bulanan.format.join(',') === 'xlsx', REGISTRY.rekap_gaji_bulanan.format);
	cek('jenis lama tetap ada', jenisJadwalValid('rekap_harian') && jenisJadwalValid('pengingat_gaji'));
}

// ---------------------------------------------------------------------------
bagian('data uji');
let usahaId = 0;
{
	const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Rekap Gaji', jenis_usaha: 'dagang' });
	cek('usaha dibuat', setup.output.ok === true, setup.output.ok);
	usahaId = setup.output.usaha_id;
}

// ---------------------------------------------------------------------------
bagian('jadwal dibuat lewat tool');
let idJadwal = '';
{
	const hasil = await jalankan(jadwalkanLaporanTool(OWNER), { jenis: 'rekap_gaji_bulanan' });
	cek('tool menerima jenis baru', hasil.output.ok === true, hasil.output);
	const dibuat = koneksiBuku()
		.prepare("SELECT * FROM jadwal_buku WHERE jenis = 'rekap_gaji_bulanan' AND aktif = 1")
		.get();
	idJadwal = dibuat?.id ?? '';
	cek('jadwal dibuat', Boolean(idJadwal), hasil.output.teks);
	cek('jam 09:00', Number(dibuat?.jam) === 9 && Number(dibuat?.menit) === 0, [dibuat?.jam, dibuat?.menit]);
	cek('teks menyebut tanggal 1', String(hasil.output.teks).includes('tanggal 1'), hasil.output.teks);

	const opsi = JSON.parse(dibuat?.opsi ?? '{}');
	cek('tanggal di kolom opsi', opsi.tanggal === 1, opsi);
	const kolom = koneksiBuku().prepare('PRAGMA table_info(jadwal_buku)').all().map((k) => k.name);
	cek('tidak ada kolom baru', !kolom.includes('tanggal') && !kolom.includes('jatuh_tempo'), kolom);
}

// ---------------------------------------------------------------------------
bagian('bulan lalu belum final: diam');
{
	const sebelum = ambilOutbox(100).length;
	const jalan = await periksaJadwalBuku(wibKeDate('2026-12-01', 9, 0));
	cek('tidak jalan tanpa payroll final', jalan.length === 0, jalan);
	cek('antrean tidak bertambah', ambilOutbox(100).length === sebelum);
	cek('kunci tidak dibuat', sudahJalan(`rekap_gaji_bulanan:${usahaId}:2026-11`) === false);
}

// ---------------------------------------------------------------------------
bagian('payroll November final');
{
	const k = koneksiBuku();
	k.prepare(
		`INSERT INTO payroll (usaha_id, periode, nomor, status, total_bruto, total_potongan, total_neto, dibuat, dibuat_oleh)
		 VALUES (?, '2026-11', 'G-2026-11', 'final', 5000000, 250000, 4750000, '2026-11-30T10:00:00+07:00', ?)`,
	).run(usahaId, OWNER);
	cek('payroll final tersimpan', Boolean(k.prepare("SELECT id FROM payroll WHERE periode = '2026-11'").get()));
}

// ---------------------------------------------------------------------------
bagian('bukan tanggal 1: diam');
{
	const sebelum = ambilOutbox(100).length;
	const jalan = await periksaJadwalBuku(wibKeDate('2026-12-02', 9, 0));
	cek('diam di luar tanggal 1', jalan.length === 0 && ambilOutbox(100).length === sebelum, jalan);
	cek('kunci belum dibuat', sudahJalan(`rekap_gaji_bulanan:${usahaId}:2026-11`) === false);
}

// ---------------------------------------------------------------------------
bagian('tanggal 1: XLSX terkirim');
{
	const k = koneksiBuku();
	const jurnalSebelum = Number(k.prepare('SELECT COUNT(*) AS n FROM jurnal').get()?.n ?? 0);
	const payrollSebelum = Number(k.prepare('SELECT COUNT(*) AS n FROM payroll').get()?.n ?? 0);

	const sebelum = ambilOutbox(100).length;
	const jalan = await periksaJadwalBuku(wibKeDate('2026-12-01', 9, 0));
	cek('rekap gaji bulanan jalan', jalan.length === 1, jalan);

	const baru = ambilOutbox(100).slice(sebelum).filter((i) => i.jenis === 'dokumen');
	cek('satu berkas masuk antrean', baru.length === 1, baru.map((i) => i.nama));
	const berkas = baru[0] ?? {};
	cek('berkas berekstensi .xlsx', String(berkas.nama ?? '').endsWith('.xlsx'), berkas.nama);
	cek('mime xlsx benar', berkas.mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', berkas.mime);
	cek('berkas benar-benar ditulis', existsSync(resolve(String(berkas.berkas ?? ''))), berkas.berkas);
	cek('teks menyebut November', String(berkas.teks ?? '').includes('November'), berkas.teks);
	cek('teks menyebut final', String(berkas.teks ?? '').includes('final'), berkas.teks);
	cek('kunci tercatat', sudahJalan(`rekap_gaji_bulanan:${usahaId}:2026-11`) === true);

	// Tidak memfinalkan gaji: tidak ada tulis payroll/jurnal.
	cek('payroll tidak bertambah', Number(k.prepare('SELECT COUNT(*) AS n FROM payroll').get()?.n ?? 0) === payrollSebelum);
	cek('jurnal tidak bertambah', Number(k.prepare('SELECT COUNT(*) AS n FROM jurnal').get()?.n ?? 0) === jurnalSebelum);

	// Pemanggilan kedua di menit berikutnya tidak menggandakan.
	const jumlahSebelum = ambilOutbox(100).length;
	const lagi = await periksaJadwalBuku(wibKeDate('2026-12-01', 9, 3));
	cek('tidak jalan dua kali', lagi.length === 0, lagi);
	cek('antrean tidak bertambah', ambilOutbox(100).length === jumlahSebelum);
}

// ---------------------------------------------------------------------------
bagian('BUKU_GAJI mati: diam');
{
	process.env.BUKU_GAJI = 'false';
	const k = koneksiBuku();
	k.prepare("INSERT INTO payroll (usaha_id, periode, nomor, status, total_bruto, total_potongan, total_neto, dibuat, dibuat_oleh) VALUES (?, '2026-12', 'G-2026-12', 'final', 0, 0, 0, '2026-12-31T10:00:00+07:00', ?)").run(
		usahaId,
		OWNER,
	);
	k.prepare('DELETE FROM kunci_job WHERE kunci = ?').run(`rekap_gaji_bulanan:${usahaId}:2026-12`);
	const sebelum = ambilOutbox(100).length;
	const jalan = await periksaJadwalBuku(wibKeDate('2027-01-01', 9, 0));
	cek('diam saat gaji mati', jalan.length === 0 && ambilOutbox(100).length === sebelum, jalan);
	process.env.BUKU_GAJI = 'true';
}

// ---------------------------------------------------------------------------
bagian('ringkas');
{
	console.log(`Jadwal tersimpan: ${koneksiBuku().prepare('SELECT COUNT(*) AS n FROM jadwal_buku').get()?.n}`);
	console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);
}

tutupBukuDb();
closeMemori();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-jadwal-rekap-gaji.db${akhiran}`, { force: true });
		rmSync(`data/uji-jadwal-rekap-gaji-agent.db${akhiran}`, { force: true });
	} catch {
		// File terkunci; bukan kegagalan uji.
	}
}
rmSync('data/ekspor', { recursive: true, force: true });

process.exit(gagal === 0 ? 0 : 1);

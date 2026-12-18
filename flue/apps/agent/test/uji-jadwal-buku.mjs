// Uji jadwal pembukuan: registry, kunci idempotensi, catch-up, dan pengiriman.
// Jalankan dari sandbox/: node test/uji-jadwal-buku.mjs
//
// Yang dibuktikan:
// 1. Jenis jadwal divalidasi registry (model tidak bisa mengarang jenis).
// 2. Rekap harian 20:00 terkirim sekali, dan TIDAK terkirim dua kali
//    (kunci idempotensi), termasuk setelah restart dan pemanggilan manual.
// 3. Catch-up saat boot hanya menjalankan edisi terakhir.
// 4. Waktu dibaca WIB, bukan zona server.
// 5. Gagal 3x mematikan jadwal dan melapor ke dev.
// 6. Lampiran (PNG/PDF/XLSX) ikut masuk antrean berkas.

import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

process.env.BUKU_DB = 'data/uji-jadwal.db';
process.env.BUKU_ENABLED = 'true';
process.env.MEMORI_DB = 'data/uji-jadwal-agent.db';
process.env.WA_DEV_NUMBER = '628111222333';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-jadwal.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
	rmSync(`data/uji-jadwal-agent.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}
rmSync('data/ekspor', { recursive: true, force: true });

const { koneksiBuku, sudahJalan, tandaiJalan, tutupBukuDb } = await import('../src/buku/db.ts');
const { aturUsahaTool, catatTransaksiTool } = await import('../src/tools/buku.ts');
const {
	jadwalkanLaporanTool,
	daftarJadwalBukuTool,
	batalJadwalBukuTool,
	saldoAwalTool,
} = await import('../src/tools/buku-admin.ts');
const {
	MAKS_JADWAL_AKTIF,
	REGISTRY,
	daftarJenisJadwal,
	jalankanJenisJadwalSekarang,
	jenisJadwalValid,
	periksaJadwalBuku,
	riwayatJadwal,
} = await import('../src/buku/jadwal.ts');
const { ambilOutbox, closeMemori } = await import('../src/memori.ts');
const { pasangPengirim, pasangPengirimBerkas, prosesAntrean } = await import('../src/notifikasi.ts');
const { hariMingguWib, jamMenitWib, tanggalWib } = await import('../src/waktu.ts');

const OWNER = '628111222333@s.whatsapp.net';
const TGL = '2026-11-15';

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

// Jam WIB tiruan: periksaJadwalBuku menerima Date, jadi zona server tidak
// berpengaruh. Helper ini membuat Date dari jam WIB pada tanggal tetap.
function wibKeDate(tanggal, jam, menit) {
	return new Date(`${tanggal}T${String(jam).padStart(2, '0')}:${String(menit).padStart(2, '0')}:00+07:00`);
}

// Menunggu kondisi terpenuhi. prosesAntrean() dipicu sendiri oleh antreKirim()
// dan berjalan asinkron, jadi uji tidak boleh mengandalkan satu panggilan.
async function tungguSampai(syarat, batasMs = 10_000, jedaMs = 50) {
	const akhir = Date.now() + batasMs;
	for (;;) {
		if (syarat()) return true;
		if (Date.now() > akhir) return false;
		await new Promise((lanjut) => setTimeout(lanjut, jedaMs));
	}
}

// ---------------------------------------------------------------------------
bagian('registry jenis jadwal');
{
	const daftar = daftarJenisJadwal();
	cek('registry punya rekap harian', daftar.some((j) => j.jenis === 'rekap_harian'), daftar);
	cek('jam bawaan 20:00', REGISTRY.rekap_harian.jam === 20 && REGISTRY.rekap_harian.menit === 0, REGISTRY.rekap_harian);
	cek('jenis valid dikenali', jenisJadwalValid('rekap_harian') === true);
	cek('jenis karangan ditolak', jenisJadwalValid('rekap_ngawur') === false);
	cek('jenis prototype tidak lolos', jenisJadwalValid('toString') === false);
	cek('deskripsi registry ada', REGISTRY.rekap_harian.deskripsi.length > 20, REGISTRY.rekap_harian.deskripsi.slice(0, 40));

	// Waktu WIB.
	const d = wibKeDate('2026-11-15', 20, 0);
	const jm = jamMenitWib(d);
	cek('jamMenitWib membaca WIB', jm.jam === 20 && jm.menit === 0, jm);
	cek('tanggalWib membaca WIB', tanggalWib(d) === '2026-11-15', tanggalWib(d));
	cek('hariMingguWib 15 Nov 2026 = Minggu', hariMingguWib(d) === 7, hariMingguWib(d));
	cek('hariMingguWib 16 Nov 2026 = Senin', hariMingguWib(wibKeDate('2026-11-16', 8, 0)) === 1);
}

// ---------------------------------------------------------------------------
bagian('data uji');
{
	const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Jadwal', jenis_usaha: 'dagang' });
	cek('usaha dibuat', setup.output.ok === true, setup.output.ok);

	const awal = await jalankan(saldoAwalTool(OWNER), {
		akun: [{ nama: 'Kas', jumlah: 1_000_000 }],
		tanggal: '2026-11-01',
	});
	cek('saldo awal dibuat', awal.output.ok === true, awal.output.modal);

	for (const item of [
		{ jenis: 'masuk', jumlah: 500_000, kategori: 'penjualan', keterangan: 'Jual pagi' },
		{ jenis: 'keluar', jumlah: 125_000, kategori: 'transport', keterangan: 'Bensin' },
	]) {
		const hasil = await jalankan(catatTransaksiTool(OWNER), { ...item, tanggal: TGL });
		cek(`catat ${item.keterangan}`, hasil.output.ok === true, hasil.output.nomor);
	}
}

// ---------------------------------------------------------------------------
bagian('tools jadwal');
let idJadwal = '';
{
	const jadwal = await jalankan(jadwalkanLaporanTool(OWNER), { jenis: 'rekap_harian' });
	cek('jadwalkan rekap harian ok', jadwal.output.ok === true, jadwal.output);
	idJadwal = jadwal.output.id;
	cek('jam bawaan 20:00 dipakai', jadwal.output.jam === 20 && jadwal.output.menit === 0, [jadwal.output.jam, jadwal.output.menit]);
	cek('penerima default pemilik', jadwal.output.penerima === OWNER, jadwal.output.penerima);
	cek('teks jadwal menyebut jam', jadwal.output.teks.includes('20:00'), jadwal.output.teks);

	// Skema picklist menolak di runtime Flue; gerbang kedua ada di registry.
	// Keduanya diuji: registry menolak jenis karangan yang lolos ke `run`.
	const jenisSalah = await jalankan(jadwalkanLaporanTool(OWNER), { jenis: 'rekap_bulanan' });
	cek(
		'jenis karangan ditolak registry',
		jenisSalah.output.ok === false && jenisSalah.output.kode === 'jenis_jadwal_tidak_dikenal',
		jenisSalah.output,
	);
	cek(
		'daftar pilihan disertakan',
		Array.isArray(jenisSalah.output.pilihan) && jenisSalah.output.pilihan.includes('rekap_harian'),
		jenisSalah.output.pilihan,
	);

	// Batas jadwal aktif.
	let dibuat = 0;
	for (let i = 0; i < MAKS_JADWAL_AKTIF + 2; i += 1) {
		const hasil = await jalankan(jadwalkanLaporanTool(OWNER), {
			jenis: 'rekap_harian',
			jam: i,
			menit: 15,
		});
		if (hasil.output.ok) dibuat += 1;
	}
	const daftarPenuh = await jalankan(daftarJadwalBukuTool(OWNER));
	cek(
		'jadwal aktif dibatasi',
		daftarPenuh.output.aktif === MAKS_JADWAL_AKTIF,
		daftarPenuh.output.aktif,
	);
	cek('percobaan melebihi batas gagal', dibuat === MAKS_JADWAL_AKTIF - 1, dibuat);

	// Bersihkan: sisakan satu jadwal 20:00 supaya uji berikutnya bersih.
	const semua = koneksiBuku().prepare('SELECT id, jam, menit FROM jadwal_buku WHERE aktif = 1').all();
	for (const j of semua) {
		if (j.jam === 20 && j.menit === 0) continue;
		await jalankan(batalJadwalBukuTool(OWNER), { id: j.id });
	}
	const sisa = await jalankan(daftarJadwalBukuTool(OWNER));
	cek('hanya satu jadwal 20:00 tersisa', sisa.output.aktif === 1, sisa.output.teks);
}

// ---------------------------------------------------------------------------
bagian('kunci idempotensi database');
{
	const kunci = 'uji:kunci:2026-11-15';
	cek('kunci belum ada', sudahJalan(kunci) === false);
	tandaiJalan(kunci);
	cek('kunci tercatat', sudahJalan(kunci) === true);
	// Menandai ulang tidak menambah baris (ON CONFLICT DO NOTHING).
	const sebelum = Number(koneksiBuku().prepare('SELECT COUNT(*) AS n FROM kunci_job').get()?.n ?? 0);
	tandaiJalan(kunci);
	const sesudah = Number(koneksiBuku().prepare('SELECT COUNT(*) AS n FROM kunci_job').get()?.n ?? 0);
	cek('kunci tidak dobel', sesudah === sebelum, { sebelum, sesudah });
	cek('riwayat kunci terbaca', riwayatJadwal(5).some((r) => r.kunci === kunci), riwayatJadwal(5).map((r) => r.kunci));
}

// ---------------------------------------------------------------------------
bagian('rekap harian terkirim sekali');
{
	// Pastikan belum ada kunci untuk tanggal uji.
	const kunci = `harian:1:${tanggalWib()}`;
	koneksiBuku().prepare('DELETE FROM kunci_job WHERE kunci = ?').run(kunci);

	const jalan1 = await periksaJadwalBuku(wibKeDate(tanggalWib(), 20, 0));
	cek('rekap jalan pada 20:00', jalan1.length === 1, jalan1);

	const outbox = ambilOutbox(20);
	const teksRekap = outbox.filter((i) => i.jenis === 'teks' && i.teks.includes('Rekap'));
	cek('satu pesan rekap masuk antrean', teksRekap.length === 1, teksRekap.map((i) => i.teks.slice(0, 40)));
	cek('rekap menyebut masuk', teksRekap[0]?.teks.includes('Masuk'), teksRekap[0]?.teks.slice(0, 60));
	cek('kunci tercatat setelah jalan', sudahJalan(kunci) === true, kunci);

	// Percobaan kedua pada menit berikutnya: kunci menahan.
	const jumlahSebelum = ambilOutbox(50).length;
	const jalan2 = await periksaJadwalBuku(wibKeDate(tanggalWib(), 20, 3));
	cek('rekap tidak jalan dua kali', jalan2.length === 0, jalan2);
	const jumlahSesudah = ambilOutbox(50).length;
	cek('antrean tidak bertambah', jumlahSesudah === jumlahSebelum, { jumlahSebelum, jumlahSesudah });

	// Catch-up saat boot pada jam yang jauh lebih malam: kunci tetap menahan.
	const jalan3 = await periksaJadwalBuku(wibKeDate(tanggalWib(), 23, 50), { awal: true });
	cek('catch-up tidak menggandakan', jalan3.length === 0, jalan3);

	// Pemanggilan manual juga menghormati kunci.
	const manual = await jalankanJenisJadwalSekarang('buku-rekap-harian');
	cek('pemanggilan manual berjalan', manual === true);
	const jumlahAkhir = ambilOutbox(50).length;
	cek('manual tidak menggandakan rekap', jumlahAkhir === jumlahSesudah, { jumlahSesudah, jumlahAkhir });
}

// ---------------------------------------------------------------------------
bagian('rekap harian menghormati jam');
{
	// Tanggal lain supaya kuncinya berbeda.
	const kemarin = '2026-11-14';
	const kunci = `harian:1:${kemarin}`;
	koneksiBuku().prepare('DELETE FROM kunci_job WHERE kunci = ?').run(kunci);

	const terlaluAwal = await periksaJadwalBuku(wibKeDate(kemarin, 19, 0));
	cek('belum jalan sebelum jam 20:00', terlaluAwal.length === 0, terlaluAwal);
	cek('kunci belum tercatat', sudahJalan(kunci) === false);

	const lewatJendela = await periksaJadwalBuku(wibKeDate(kemarin, 20, 30));
	cek('tidak jalan di luar jendela toleransi', lewatJendela.length === 0, lewatJendela);

	const tepat = await periksaJadwalBuku(wibKeDate(kemarin, 20, 4));
	cek('jalan dalam jendela toleransi', tepat.length === 1, tepat);

	// Catch-up: job yang jamnya sudah lewat tetap jalan sekali saat boot.
	const kemarinLagi = '2026-11-13';
	const kunciLagi = `harian:1:${kemarinLagi}`;
	koneksiBuku().prepare('DELETE FROM kunci_job WHERE kunci = ?').run(kunciLagi);
	const catchUp = await periksaJadwalBuku(wibKeDate(kemarinLagi, 23, 30), { awal: true });
	cek('catch-up menjalankan edisi terlewat', catchUp.length === 1, catchUp);
	cek('catch-up mencatat kunci', sudahJalan(kunciLagi) === true);
}

// ---------------------------------------------------------------------------
bagian('lampiran ikut antrean');
{
	// Jadwal 20:00 diberi lampiran PNG + PDF, lalu tanggal baru dijalankan.
	const jadwalDb = koneksiBuku().prepare('SELECT * FROM jadwal_buku WHERE aktif = 1').get();
	koneksiBuku()
		.prepare('UPDATE jadwal_buku SET opsi = ? WHERE id = ?')
		.run(JSON.stringify({ format: ['png', 'pdf'] }), jadwalDb.id);

	const tanggal = '2026-11-12';
	koneksiBuku().prepare('DELETE FROM kunci_job WHERE kunci = ?').run(`harian:1:${tanggal}`);
	const jalan = await periksaJadwalBuku(wibKeDate(tanggal, 20, 1));
	cek('rekap dengan lampiran jalan', jalan.length === 1, jalan);

	const outbox = ambilOutbox(30);
	const gambar = outbox.filter((i) => i.jenis === 'gambar');
	const dokumen = outbox.filter((i) => i.jenis === 'dokumen');
	cek('satu gambar masuk antrean', gambar.length >= 1, gambar.map((i) => i.nama));
	cek('satu dokumen masuk antrean', dokumen.length >= 1, dokumen.map((i) => i.nama));
	cek('gambar berekstensi .png', String(gambar[0]?.nama ?? '').endsWith('.png'), gambar[0]?.nama);
	cek('dokumen berekstensi .pdf', String(dokumen[0]?.nama ?? '').endsWith('.pdf'), dokumen[0]?.nama);
	cek('berkas benar-benar ditulis', existsSync(resolve(String(gambar[0]?.berkas ?? ''))), gambar[0]?.berkas);
	cek('lampiran menyimpan mime gambar', gambar[0]?.mime === 'image/png', gambar[0]?.mime);
	cek('lampiran menyimpan mime dokumen', dokumen[0]?.mime === 'application/pdf', dokumen[0]?.mime);

	// Kembalikan ke teks saja untuk uji berikutnya.
	koneksiBuku().prepare('UPDATE jadwal_buku SET opsi = ? WHERE id = ?').run('{}', jadwalDb.id);
}

// ---------------------------------------------------------------------------
bagian('pengiriman lewat antrean');
{
	const terkirim = [];
	pasangPengirim(async (tujuan, teks) => {
		terkirim.push({ jenis: 'teks', tujuan, teks: teks.slice(0, 30) });
	});
	pasangPengirimBerkas(async (item) => {
		terkirim.push({ jenis: item.jenis, tujuan: item.tujuan, nama: item.nama });
	});

	// pasangPengirim() memicu prosesAntrean() sendiri; tunggu sampai antrean
	// benar-benar kosong, bukan hanya memanggil sekali.
	const kosong = await tungguSampai(() => ambilOutbox(20).length === 0, 15_000);
	cek('antrean selesai diproses', kosong, ambilOutbox(20).length);
	cek('rekap terkirim ke pemilik', terkirim.some((t) => t.jenis === 'teks' && t.tujuan === OWNER), terkirim.length);
	const berkasTerkirim = terkirim.filter((t) => t.jenis !== 'teks');
	cek('berkas rekap terkirim', berkasTerkirim.length >= 2, berkasTerkirim.map((t) => t.nama));

	pasangPengirim(undefined);
	pasangPengirimBerkas(undefined);
}

// ---------------------------------------------------------------------------
bagian('gagal berulang mematikan jadwal');
{
	// Jadwal dengan jenis valid tetapi tujuan tidak bisa ditulis: paksa galat
	// dengan mengosongkan opsi menjadi JSON rusak, sehingga bacaOpsi melempar.
	const jadwalDb = koneksiBuku().prepare('SELECT * FROM jadwal_buku WHERE aktif = 1').get();
	koneksiBuku().prepare('UPDATE jadwal_buku SET opsi = ? WHERE id = ?').run('{bukan json', jadwalDb.id);

	const tanggal = '2026-11-11';
	koneksiBuku().prepare('DELETE FROM kunci_job WHERE kunci = ?').run(`harian:1:${tanggal}`);

	for (let i = 0; i < 3; i += 1) {
		await periksaJadwalBuku(wibKeDate(tanggal, 20, i));
	}

	const setelah = koneksiBuku().prepare('SELECT aktif, gagal FROM jadwal_buku WHERE id = ?').get(jadwalDb.id);
	cek('jadwal gagal 3x', Number(setelah.gagal) === 3, setelah);
	cek('jadwal dimatikan setelah 3x gagal', Number(setelah.aktif) === 0, setelah);

	const pesanDev = ambilOutbox(20).filter((i) => i.teks.includes('JADWAL BUKU'));
	cek('dev diberi tahu', pesanDev.length === 1, pesanDev.map((i) => i.teks.slice(0, 40)));

	// Pulihkan untuk uji berikutnya.
	koneksiBuku().prepare('UPDATE jadwal_buku SET opsi = ?, aktif = 1, gagal = 0 WHERE id = ?').run('{}', jadwalDb.id);
}

// ---------------------------------------------------------------------------
bagian('jadwal nonaktif tidak jalan');
{
	await jalankan(batalJadwalBukuTool(OWNER), { id: idJadwal });
	const tanggal = '2026-11-10';
	koneksiBuku().prepare('DELETE FROM kunci_job WHERE kunci = ?').run(`harian:1:${tanggal}`);
	const jalan = await periksaJadwalBuku(wibKeDate(tanggal, 20, 0));
	cek('jadwal dibatalkan tidak jalan', jalan.length === 0, jalan);
	cek('kunci tidak dicatat', sudahJalan(`harian:1:${tanggal}`) === false);
}

// ---------------------------------------------------------------------------
bagian('pembukuan mati = jadwal diam');
{
	process.env.BUKU_ENABLED = 'false';
	const jalan = await periksaJadwalBuku(new Date());
	cek('BUKU_ENABLED=false menghentikan jadwal', jalan.length === 0, jalan);
	process.env.BUKU_ENABLED = 'true';
}

// ---------------------------------------------------------------------------
bagian('ringkas');
{
	const hitung = koneksiBuku().prepare('SELECT COUNT(*) AS n FROM kunci_job').get();
	console.log(`Kunci idempotensi tersimpan: ${hitung?.n}`);
	console.log(`Jurnal di buku jadwal: ${koneksiBuku().prepare('SELECT COUNT(*) AS n FROM jurnal').get()?.n}`);
	console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);
}

tutupBukuDb();
closeMemori();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-jadwal.db${akhiran}`, { force: true });
		rmSync(`data/uji-jadwal-agent.db${akhiran}`, { force: true });
	} catch {
		// File terkunci; bukan kegagalan uji.
	}
}
rmSync('data/ekspor', { recursive: true, force: true });

process.exit(gagal === 0 ? 0 : 1);
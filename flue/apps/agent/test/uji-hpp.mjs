// Uji jurnal penjualan dengan HPP (catat_penjualan) dan gerbang saldo minus.
// Jalankan dari sandbox/: node test/uji-hpp.mjs
//
// Kenapa uji ini ada: catat_transaksi hanya bisa menulis DUA baris. Waktu HPP
// dicatat lewat catat_transaksi, lawannya menjadi Kas sehingga Kas berkurang
// dua kali dan Persediaan tidak pernah turun. Neraca tetap balance karena Kas
// dan Persediaan sama-sama aset, jadi bug itu LOLOS dari pemeriksaan balance.
// Karena itu uji ini memeriksa SALDO PER AKUN, bukan hanya debit = kredit.

import { mkdirSync, rmSync } from 'node:fs';

process.env.BUKU_DB = 'data/uji-hpp.db';
process.env.BUKU_ENABLED = 'true';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-hpp.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const { cekBalance, bacaJurnal } = await import('../src/buku/jurnal.ts');
const { saldoAkun, saldoKas, labaRugi, neraca } = await import('../src/buku/laporan.ts');
const { tutupPeriode, bukaPeriode } = await import('../src/buku/periode.ts');
const { rupiah } = await import('../src/buku/format.ts');
const { aturUsahaTool, catatPenjualanTool, catatTransaksiTool } = await import('../src/tools/buku.ts');
const { saldoAwalTool } = await import('../src/tools/buku-admin.ts');

const OWNER = '628111222333@s.whatsapp.net';
const ASING = '628999888777@s.whatsapp.net';
const BULAN = '2026-11';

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

// Saldo satu akun menurut kode, dari fungsi laporan yang sama dengan tool.
function saldo(kode, tanggal) {
	const baris = saldoAkun(usahaId, tanggal ? { sampai: tanggal } : {}).find((a) => a.kode === kode);
	return Number(baris?.saldo ?? 0);
}

let usahaId = 0;

// ---------------------------------------------------------------------------
bagian('persiapan: usaha + saldo awal kas dan persediaan');
{
	const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko HPP', jenis_usaha: 'dagang' });
	cek('atur_usaha berhasil', setup.output.ok === true, setup.output);
	usahaId = setup.output.usaha_id;

	// Saldo awal: kas 10 juta + persediaan 5 juta, selisihnya jadi modal.
	const awal = await jalankan(saldoAwalTool(OWNER), {
		akun: [
			{ nama: 'Kas', jumlah: 10_000_000 },
			{ nama: 'Persediaan', jumlah: 5_000_000 },
		],
		tanggal: '2026-11-01',
	});
	cek('saldo awal tercatat', awal.output.ok === true, awal.output);
	cek('kas awal 10.000.000', saldo('1101') === 10_000_000, saldo('1101'));
	cek('persediaan awal 5.000.000', saldo('1301') === 5_000_000, saldo('1301'));
}

// ---------------------------------------------------------------------------
bagian('penjualan 2.750.000 dengan HPP 2.100.000');
let nomorPenjualan = '';
{
	const jual = await jalankan(catatPenjualanTool(OWNER), {
		omzet: 2_750_000,
		hpp: 2_100_000,
		akun_kas: 'Kas',
		tanggal: '2026-11-10',
		keterangan: 'Jual sembako tunai',
	});
	cek('catat_penjualan berhasil', jual.output.ok === true, jual.output);
	nomorPenjualan = jual.output.nomor ?? '';
	cek('nomor transaksi terbit', /^T-2026-\d{6}$/.test(nomorPenjualan), nomorPenjualan);
	cek('empat baris jurnal', jual.output.jumlah_baris === 4, jual.output.jumlah_baris);
	cek('omzet dilaporkan tool', jual.output.omzet === 2_750_000, jual.output.omzet);
	cek('hpp dilaporkan tool', jual.output.hpp === 2_100_000, jual.output.hpp);
	cek('laba kotor dihitung tool', jual.output.laba_kotor === 650_000, jual.output.laba_kotor);
	cek(
		'teks menyebut HPP mengurangi Persediaan',
		String(jual.output.teks).includes('Persediaan'),
		jual.output.teks,
	);

	// --- bukti baris jurnal (query langsung ke database) ---
	const jurnal = koneksiBuku()
		.prepare('SELECT id FROM jurnal WHERE usaha_id = ? AND nomor = ?')
		.get(usahaId, nomorPenjualan);
	const baris = bacaJurnal(usahaId, Number(jurnal.id)).baris;
	cek('jurnal punya 4 baris', baris.length === 4, baris.length);

	const cari = (kode) => baris.find((b) => b.kode === kode);
	cek('Kas 1101 debit 2.750.000', cari('1101')?.debit === 2_750_000, cari('1101'));
	cek('Kas 1101 tidak dikredit', (cari('1101')?.kredit ?? -1) === 0, cari('1101'));
	cek('Penjualan 4101 kredit 2.750.000', cari('4101')?.kredit === 2_750_000, cari('4101'));
	cek('HPP 5101 debit 2.100.000', cari('5101')?.debit === 2_100_000, cari('5101'));
	cek('Persediaan 1301 kredit 2.100.000', cari('1301')?.kredit === 2_100_000, cari('1301'));
	cek(
		'tidak ada baris yang mengkredit Kas untuk HPP',
		!baris.some((b) => b.kode === '1101' && b.kredit > 0),
		baris.map((b) => `${b.kode} d${b.debit} k${b.kredit}`),
	);

	// --- bukti saldo per akun ---
	cek('Kas naik tepat 2.750.000 (10jt -> 12.750.000)', saldo('1101') === 12_750_000, saldo('1101'));
	cek(
		'Persediaan turun tepat 2.100.000 (5jt -> 2.900.000)',
		saldo('1301') === 2_900_000,
		saldo('1301'),
	);
	cek('HPP di buku besar 2.100.000', saldo('5101') === 2_100_000, saldo('5101'));
	cek('Penjualan 2.750.000', saldo('4101') === 2_750_000, saldo('4101'));

	// --- laba rugi ---
	const lp = labaRugi(usahaId, '2026-11-01', '2026-11-30');
	cek('laba rugi pendapatan 2.750.000', lp.pendapatan === 2_750_000, lp.pendapatan);
	cek('laba rugi HPP 2.100.000', lp.hpp === 2_100_000, lp.hpp);
	cek('laba kotor 650.000', lp.laba_kotor === 650_000, lp.laba_kotor);
	cek('laba bersih 650.000', lp.laba_bersih === 650_000, lp.laba_bersih);

	// --- neraca ---
	const nr = neraca(usahaId, '2026-11-30');
	cek('neraca balance', nr.balance === true && nr.selisih === 0, {
		balance: nr.balance,
		selisih: nr.selisih,
	});
	cek('neraca total aset 15.650.000', nr.total_aset === 15_650_000, nr.total_aset);
	cek('neraca laba berjalan 650.000', nr.laba_berjalan === 650_000, nr.laba_berjalan);
	const persediaanNeraca = nr.aset_lancar.find((a) => a.kode === '1301');
	cek(
		'neraca menampilkan Persediaan 2.900.000',
		persediaanNeraca?.jumlah === 2_900_000,
		persediaanNeraca,
	);

	const balance = cekBalance(usahaId);
	cek('buku balance', balance.balance === true, balance);
	cek('debit = kredit', balance.total_debit === balance.total_kredit, balance);
}

// ---------------------------------------------------------------------------
bagian('hpp = 0 menulis dua baris saja');
{
	const jual = await jalankan(catatPenjualanTool(OWNER), {
		omzet: 500_000,
		akun_kas: 'Kas',
		tanggal: '2026-11-11',
		keterangan: 'Jual jasa tanpa HPP',
	});
	cek('penjualan tanpa HPP berhasil', jual.output.ok === true, jual.output);
	cek('dua baris saja', jual.output.jumlah_baris === 2, jual.output.jumlah_baris);
	cek('hpp 0', jual.output.hpp === 0, jual.output.hpp);

	const jurnal = koneksiBuku()
		.prepare('SELECT id FROM jurnal WHERE usaha_id = ? AND nomor = ?')
		.get(usahaId, jual.output.nomor);
	cek('baris jurnal benar dua', bacaJurnal(usahaId, Number(jurnal.id)).baris.length === 2);
	cek('persediaan tidak berubah (tetap 2.900.000)', saldo('1301') === 2_900_000, saldo('1301'));
	cek('kas 13.250.000', saldo('1101') === 13_250_000, saldo('1101'));

	// Default kategori adalah Penjualan (4101).
	cek('kategori bawaan Penjualan', saldo('4101') === 3_250_000, saldo('4101'));
}

// ---------------------------------------------------------------------------
bagian('hpp > omzet: rugi tetap dicatat, ada peringatan');
{
	const jual = await jalankan(catatPenjualanTool(OWNER), {
		omzet: 1_000_000,
		hpp: 1_400_000,
		tanggal: '2026-11-12',
		keterangan: 'Jual rugi (obral)',
	});
	cek('penjualan rugi tetap diterima', jual.output.ok === true, jual.output);
	cek('laba kotor negatif 400.000', jual.output.laba_kotor === -400_000, jual.output.laba_kotor);
	cek(
		'ada peringatan rugi',
		Array.isArray(jual.output.peringatan) &&
			jual.output.peringatan.some((p) => p.includes('rugi')),
		jual.output.peringatan,
	);
	cek('tetap empat baris', jual.output.jumlah_baris === 4, jual.output.jumlah_baris);

	const balance = cekBalance(usahaId);
	cek('jurnal rugi tetap balance', balance.balance === true, balance);

	// Laba bersih turun menjadi 650.000 + 500.000 - 400.000 = 750.000
	const lp = labaRugi(usahaId, '2026-11-01', '2026-11-30');
	cek('laba bersih setelah rugi 750.000', lp.laba_bersih === 750_000, lp.laba_bersih);
}

// ---------------------------------------------------------------------------
bagian('persediaan menjadi minus: peringatan, bukan penolakan');
{
	const sebelum = saldo('1301');
	const jual = await jalankan(catatPenjualanTool(OWNER), {
		omzet: 2_000_000,
		hpp: 3_500_000, // persediaan tinggal 1.500.000
		tanggal: '2026-11-13',
		keterangan: 'Jual stok yang belum dibeli',
	});
	cek('tetap dicatat', jual.output.ok === true, jual.output);
	cek(
		'ada peringatan persediaan minus',
		Array.isArray(jual.output.peringatan) &&
			jual.output.peringatan.some((p) => p.includes('Persediaan')),
		jual.output.peringatan,
	);
	cek('persediaan benar-benar minus', saldo('1301') === sebelum - 3_500_000, {
		sebelum,
		sesudah: saldo('1301'),
	});
}

// ---------------------------------------------------------------------------
bagian('idempotensi lewat kunci_unik');
{
	const data = {
		omzet: 1_500_000,
		hpp: 900_000,
		tanggal: '2026-11-14',
		keterangan: 'Penjualan idempoten',
		kunci_unik: 'jual-uji-1',
	};
	const satu = await jalankan(catatPenjualanTool(OWNER), data);
	const dua = await jalankan(catatPenjualanTool(OWNER), data);
	cek('panggilan pertama menulis', satu.output.ok === true && satu.output.sudah_ada === false, satu.output);
	cek('panggilan kedua tidak menulis lagi', dua.output.ok === true && dua.output.sudah_ada === true, dua.output);
	cek('nomor sama', satu.output.nomor === dua.output.nomor, [satu.output.nomor, dua.output.nomor]);

	const jumlah = Number(
		koneksiBuku()
			.prepare('SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ? AND kunci_unik = ?')
			.get(usahaId, 'jual-uji-1').n,
	);
	cek('hanya satu jurnal dengan kunci itu', jumlah === 1, jumlah);

	// Saldo hanya bergerak sekali: persediaan -2.000.000 (sebelum) - 900.000.
	cek('persediaan hanya berkurang sekali', saldo('1301') === -2_900_000, saldo('1301'));
	const balance = cekBalance(usahaId);
	cek('buku tetap balance', balance.balance === true, balance);
}

// ---------------------------------------------------------------------------
bagian('validasi: periode tertutup, kategori salah, akun asing');
{
	tutupPeriode(usahaId, BULAN, OWNER, 'uji tutup');

	const tutup = await jalankan(catatPenjualanTool(OWNER), {
		omzet: 100_000,
		hpp: 50_000,
		tanggal: '2026-11-15',
	});
	cek(
		'periode tertutup menolak catat_penjualan',
		tutup.output.ok === false && tutup.output.kode === 'periode_tertutup',
		tutup.output,
	);

	// catat_transaksi lama harus tetap menolak juga (perilaku tidak berubah).
	const tutupLama = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'masuk',
		jumlah: 100_000,
		kategori: 'penjualan',
		tanggal: '2026-11-15',
	});
	cek(
		'periode tertutup menolak catat_transaksi',
		tutupLama.output.ok === false && tutupLama.output.kode === 'periode_tertutup',
		tutupLama.output,
	);

	bukaPeriode(usahaId, BULAN, OWNER, 'uji buka lagi');

	const kategoriSalah = await jalankan(catatPenjualanTool(OWNER), {
		omzet: 100_000,
		hpp: 50_000,
		kategori_pendapatan: 'Transport',
		tanggal: '2026-11-15',
	});
	cek(
		'kategori beban ditolak untuk penjualan',
		kategoriSalah.output.ok === false &&
			['kategori_tidak_dikenal', 'kategori_bukan_pendapatan'].includes(kategoriSalah.output.kode),
		kategoriSalah.output,
	);

	const kasAsing = await jalankan(catatPenjualanTool(OWNER), {
		omzet: 100_000,
		akun_kas: 'Bank Syariah',
		tanggal: '2026-11-15',
	});
	cek(
		'akun kas asing ditolak',
		kasAsing.output.ok === false && kasAsing.output.kode === 'akun_kas_tidak_dikenal',
		kasAsing.output,
	);

	const tanggalSalah = await jalankan(catatPenjualanTool(OWNER), {
		omzet: 100_000,
		tanggal: '2026-02-31',
	});
	cek(
		'tanggal tidak ada ditolak',
		tanggalSalah.output.ok === false && tanggalSalah.output.kode === 'tanggal_tidak_valid',
		tanggalSalah.output,
	);

	const asing = await jalankan(catatPenjualanTool(ASING), { omzet: 100_000 });
	cek(
		'nomor asing ditolak',
		asing.output.ok === false && asing.output.kode === 'belum_terdaftar',
		asing.output,
	);
}

// ---------------------------------------------------------------------------
bagian('kategori pendapatan jasa');
{
	const jual = await jalankan(catatPenjualanTool(OWNER), {
		omzet: 800_000,
		kategori_pendapatan: 'Pendapatan Jasa',
		tanggal: '2026-11-16',
		keterangan: 'Jasa servis',
	});
	cek('penjualan jasa berhasil', jual.output.ok === true, jual.output);
	cek('masuk ke akun 4102', saldo('4102') === 800_000, saldo('4102'));
	cek('dua baris karena hpp 0', jual.output.jumlah_baris === 2, jual.output.jumlah_baris);
}

// ---------------------------------------------------------------------------
bagian('TUGAS 3: gerbang saldo minus di catat_transaksi');
{
	const kasSebelum = saldo('1101');
	const jurnalSebelum = cekBalance(usahaId).jumlah_jurnal;

	const minus = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'keluar',
		jumlah: kasSebelum + 5_000_000,
		kategori: 'transport',
		tanggal: '2026-11-17',
		keterangan: 'Keluar melebihi kas',
	});
	cek('ditolak dengan kode saldo_minus', minus.output.ok === false && minus.output.kode === 'saldo_minus', minus.output);
	cek('tidak ada yang tersimpan', cekBalance(usahaId).jumlah_jurnal === jurnalSebelum);
	cek('kas tidak berubah', saldo('1101') === kasSebelum, saldo('1101'));
	cek(
		'detail saldo dikembalikan',
		minus.output.saldo_sebelum === kasSebelum &&
			minus.output.saldo_sesudah === kasSebelum - (kasSebelum + 5_000_000),
		{ sebelum: minus.output.saldo_sebelum, sesudah: minus.output.saldo_sesudah },
	);
	cek(
		'butuh izinkan_saldo_minus',
		Array.isArray(minus.output.butuh) && minus.output.butuh.includes('izinkan_saldo_minus'),
		minus.output.butuh,
	);

	const diizinkan = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'keluar',
		jumlah: kasSebelum + 5_000_000,
		kategori: 'transport',
		tanggal: '2026-11-17',
		keterangan: 'Keluar melebihi kas',
		izinkan_saldo_minus: true,
	});
	cek('setelah diizinkan tersimpan', diizinkan.output.ok === true, diizinkan.output);
	cek('kas sekarang minus', saldo('1101') === -5_000_000, saldo('1101'));
}

// ---------------------------------------------------------------------------
bagian('ringkas');
{
	const balance = cekBalance(usahaId);
	console.log(`Jurnal: ${balance.jumlah_jurnal}, debit = kredit = ${rupiah(balance.total_debit)}`);
	const lp = labaRugi(usahaId, '2026-11-01', '2026-11-30');
	console.log(`Pendapatan ${rupiah(lp.pendapatan)}, HPP ${rupiah(lp.hpp)}, laba bersih ${rupiah(lp.laba_bersih)}`);
	console.log(`Kas ${rupiah(saldo('1101'))}, Persediaan ${rupiah(saldo('1301'))}`);
	console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);
}

tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-hpp.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-hpp.db${akhiran}`);
	}
}

process.exit(gagal === 0 ? 0 : 1);

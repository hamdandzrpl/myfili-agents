// Uji faktur utang/piutang (Sesi C). Jalankan dari sandbox/: node test/uji-faktur.mjs
//
// Kenapa uji ini memeriksa SALDO PER AKUN, bukan hanya debit = kredit:
// faktur kredit yang salah dicatat lewat catat_transaksi akan mengurangi Kas
// padahal uang belum keluar. Neraca tetap seimbang karena Kas berkurang dan
// Persediaan bertambah sama besar, jadi kesalahan itu LOLOS dari cek balance.
// Karena itu setiap langkah diperiksa dengan saldo akun yang sebenarnya.

import { mkdirSync, rmSync } from 'node:fs';

process.env.BUKU_DB = 'data/uji-faktur.db';
process.env.BUKU_ENABLED = 'true';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-faktur.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const { cekBalance, bacaJurnal } = await import('../src/buku/jurnal.ts');
const { saldoAkun, saldoKas, neraca } = await import('../src/buku/laporan.ts');
const { tutupPeriode, bukaPeriode } = await import('../src/buku/periode.ts');
const { rupiah } = await import('../src/buku/format.ts');
const {
	aturUsahaTool,
	catatFakturTool,
	catatPelunasanTool,
	catatTransaksiTool,
} = await import('../src/tools/buku.ts');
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

let usahaId = 0;
function saldo(kode, tanggal) {
	const baris = saldoAkun(usahaId, tanggal ? { sampai: tanggal } : {}).find((a) => a.kode === kode);
	return Number(baris?.saldo ?? 0);
}
function kasSekarang() {
	return saldoKas(usahaId, '2026-11-30').total;
}

// ---------------------------------------------------------------------------
bagian('persiapan: usaha + saldo awal kas 20 juta');
{
	const setup = await jalankan(aturUsahaTool(OWNER), {
		nama: 'Toko Faktur',
		jenis_usaha: 'dagang',
	});
	cek('atur_usaha berhasil', setup.output.ok === true, setup.output);
	usahaId = setup.output.usaha_id;

	const awal = await jalankan(saldoAwalTool(OWNER), {
		akun: [{ nama: 'Kas', jumlah: 20_000_000 }],
		tanggal: '2026-11-01',
	});
	cek('saldo awal tercatat', awal.output.ok === true, awal.output);
	cek('kas awal 20.000.000', saldo('1101') === 20_000_000, saldo('1101'));
	cek('hutang usaha awal 0', saldo('2101') === 0, saldo('2101'));
	cek('piutang usaha awal 0', saldo('1201') === 0, saldo('1201'));
	cek('kas dari laporan juga 20.000.000', kasSekarang() === 20_000_000, kasSekarang());
}

// ---------------------------------------------------------------------------
bagian('faktur utang: beli persediaan 5.000.000 kredit (kas TIDAK berubah)');
let nomorUtang = '';
{
	const kasSebelum = saldo('1101');
	const jurnalSebelum = cekBalance(usahaId).jumlah_jurnal;

	const faktur = await jalankan(catatFakturTool(OWNER), {
		arah: 'utang',
		pihak: 'CV Sumber Makmur',
		jumlah: 5_000_000,
		kategori: 'Pembelian',
		tempo: '2026-11-30',
		tanggal: '2026-11-05',
		keterangan: 'Beli sembako kredit',
	});
	cek('catat_faktur utang berhasil', faktur.output.ok === true, faktur.output);
	nomorUtang = faktur.output.nomor ?? '';
	cek('nomor faktur terbit', /^F-2026-\d{6}$/.test(nomorUtang), nomorUtang);
	cek('status terbuka', faktur.output.status === 'terbuka', faktur.output.status);
	cek('tempo tersimpan', faktur.output.tempo === '2026-11-30', faktur.output.tempo);

	// --- bukti baris jurnal ---
	const baris = bacaJurnal(
		usahaId,
		Number(
			koneksiBuku()
				.prepare('SELECT id FROM jurnal WHERE usaha_id = ? AND nomor = ?')
				.get(usahaId, faktur.output.nomor_jurnal).id,
		),
	).baris;
	cek('jurnal dua baris', baris.length === 2, baris.length);
	const cari = (kode) => baris.find((b) => b.kode === kode);
	cek('Persediaan 1301 debit 5.000.000', cari('1301')?.debit === 5_000_000, cari('1301'));
	cek('Hutang Usaha 2101 kredit 5.000.000', cari('2101')?.kredit === 5_000_000, cari('2101'));
	cek('tidak ada baris kas', !baris.some((b) => b.kode === '1101'), baris.map((b) => b.kode));

	// --- bukti saldo per akun ---
	cek('kas TIDAK berubah', saldo('1101') === kasSebelum, saldo('1101'));
	cek('persediaan naik tepat 5.000.000', saldo('1301') === 5_000_000, saldo('1301'));
	cek('hutang usaha naik tepat 5.000.000', saldo('2101') === 5_000_000, saldo('2101'));
	cek('jurnal bertambah satu', cekBalance(usahaId).jumlah_jurnal === jurnalSebelum + 1);
}

// ---------------------------------------------------------------------------
bagian('faktur piutang: jual 3.000.000 kredit (kas TIDAK berubah)');
let nomorPiutang = '';
{
	const kasSebelum = saldo('1101');
	const faktur = await jalankan(catatFakturTool(OWNER), {
		arah: 'piutang',
		pihak: 'Warung Bu Siti',
		jumlah: 3_000_000,
		kategori: 'Penjualan',
		tempo: '2026-12-05',
		tanggal: '2026-11-07',
	});
	cek('catat_faktur piutang berhasil', faktur.output.ok === true, faktur.output);
	nomorPiutang = faktur.output.nomor ?? '';

	const baris = bacaJurnal(
		usahaId,
		Number(
			koneksiBuku()
				.prepare('SELECT id FROM jurnal WHERE usaha_id = ? AND nomor = ?')
				.get(usahaId, faktur.output.nomor_jurnal).id,
		),
	).baris;
	const cari = (kode) => baris.find((b) => b.kode === kode);
	cek('Piutang Usaha 1201 debit 3.000.000', cari('1201')?.debit === 3_000_000, cari('1201'));
	cek('Penjualan 4101 kredit 3.000.000', cari('4101')?.kredit === 3_000_000, cari('4101'));
	cek('tidak ada baris kas', !baris.some((b) => b.kode === '1101'), baris.map((b) => b.kode));

	cek('kas TIDAK berubah', saldo('1101') === kasSebelum, saldo('1101'));
	cek('piutang usaha tepat 3.000.000', saldo('1201') === 3_000_000, saldo('1201'));
	cek('penjualan tercatat 3.000.000', saldo('4101') === 3_000_000, saldo('4101'));
	cek('hutang tidak ikut berubah', saldo('2101') === 5_000_000, saldo('2101'));
}

// ---------------------------------------------------------------------------
bagian('idempoten: kunci_unik yang sama tidak membuat faktur kedua');
{
	const jumlahSebelum = cekBalance(usahaId).jumlah_jurnal;
	const lagi = await jalankan(catatFakturTool(OWNER), {
		arah: 'utang',
		pihak: 'CV Sumber Makmur',
		jumlah: 5_000_000,
		kategori: 'Pembelian',
		tanggal: '2026-11-05',
		kunci_unik: 'faktur-uji-1',
	});
	const kedua = await jalankan(catatFakturTool(OWNER), {
		arah: 'utang',
		pihak: 'CV Sumber Makmur',
		jumlah: 5_000_000,
		kategori: 'Pembelian',
		tanggal: '2026-11-05',
		kunci_unik: 'faktur-uji-1',
	});
	cek('panggilan pertama tersimpan', lagi.output.ok === true && lagi.output.sudah_ada === false, lagi.output);
	cek('panggilan kedua idempoten', kedua.output.ok === true && kedua.output.sudah_ada === true, kedua.output);
	cek('nomor faktur sama', kedua.output.nomor === lagi.output.nomor, {
		a: lagi.output.nomor,
		b: kedua.output.nomor,
	});
	cek('jurnal tidak bertambah dua kali', cekBalance(usahaId).jumlah_jurnal === jumlahSebelum + 1);
	cek('hutang hanya bertambah sekali', saldo('2101') === 10_000_000, saldo('2101'));
	cek('kas masih tidak berubah', saldo('1101') === 20_000_000, saldo('1101'));
}

// ---------------------------------------------------------------------------
bagian('pelunasan utang: kas berkurang, hutang turun tepat');
{
	const kasSebelum = saldo('1101');
	const hutangSebelum = saldo('2101');

	const bayar = await jalankan(catatPelunasanTool(OWNER), {
		faktur_nomor: nomorUtang,
		akun_kas: 'Kas',
		tanggal: '2026-11-20',
	});
	cek('catat_pelunasan utang berhasil', bayar.output.ok === true, bayar.output);
	cek('status jadi lunas', bayar.output.status === 'lunas', bayar.output.status);

	const baris = bacaJurnal(
		usahaId,
		Number(
			koneksiBuku()
				.prepare('SELECT id FROM jurnal WHERE usaha_id = ? AND nomor = ?')
				.get(usahaId, bayar.output.nomor_jurnal).id,
		),
	).baris;
	const cari = (kode) => baris.find((b) => b.kode === kode);
	cek('Hutang Usaha 2101 debit 5.000.000', cari('2101')?.debit === 5_000_000, cari('2101'));
	cek('Kas 1101 kredit 5.000.000', cari('1101')?.kredit === 5_000_000, cari('1101'));

	cek('kas turun tepat 5.000.000', saldo('1101') === kasSebelum - 5_000_000, saldo('1101'));
	cek('hutang turun tepat 5.000.000', saldo('2101') === hutangSebelum - 5_000_000, saldo('2101'));
	cek('saldo kas dari tool cocok', bayar.output.saldo_kas_sekarang === saldo('1101'), {
		tool: bayar.output.saldo_kas_sekarang,
		saldo: saldo('1101'),
	});

	const lagi = await jalankan(catatPelunasanTool(OWNER), {
		faktur_nomor: nomorUtang,
		tanggal: '2026-11-21',
	});
	cek(
		'pelunasan kedua ditolak',
		lagi.output.ok === false && lagi.output.kode === 'faktur_sudah_lunas',
		lagi.output,
	);
	cek('kas tidak berubah karena penolakan', saldo('1101') === kasSebelum - 5_000_000, saldo('1101'));
}

// ---------------------------------------------------------------------------
bagian('pelunasan piutang: kas bertambah, piutang turun tepat');
{
	const kasSebelum = saldo('1101');
	const piutangSebelum = saldo('1201');

	const terima = await jalankan(catatPelunasanTool(OWNER), {
		faktur_nomor: nomorPiutang,
		akun_kas: 'Kas',
		tanggal: '2026-11-25',
	});
	cek('catat_pelunasan piutang berhasil', terima.output.ok === true, terima.output);
	cek('kas naik tepat 3.000.000', saldo('1101') === kasSebelum + 3_000_000, saldo('1101'));
	cek('piutang turun tepat 3.000.000', saldo('1201') === piutangSebelum - 3_000_000, saldo('1201'));

	const dobel = await jalankan(catatPelunasanTool(OWNER), { faktur_nomor: nomorPiutang });
	cek(
		'pelunasan piutang kedua ditolak',
		dobel.output.ok === false && dobel.output.kode === 'faktur_sudah_lunas',
		dobel.output,
	);
}

// ---------------------------------------------------------------------------
bagian('penolakan: kategori, faktur, tanggal, periode, nomor asing');
{
	const kategoriSalah = await jalankan(catatFakturTool(OWNER), {
		arah: 'utang',
		pihak: 'Toko X',
		jumlah: 100_000,
		kategori: 'zzz tidak ada',
		tanggal: '2026-11-10',
	});
	cek(
		'kategori tidak dikenal mengembalikan pilihan',
		kategoriSalah.output.ok === false &&
			kategoriSalah.output.kode === 'kategori_tidak_dikenal' &&
			Array.isArray(kategoriSalah.output.pilihan) &&
			kategoriSalah.output.pilihan.length > 0,
		kategoriSalah.output,
	);

	const fakturAsing = await jalankan(catatPelunasanTool(OWNER), {
		faktur_nomor: 'F-2026-999999',
	});
	cek(
		'nomor faktur tidak ada ditolak',
		fakturAsing.output.ok === false && fakturAsing.output.kode === 'faktur_tidak_ada',
		fakturAsing.output,
	);

	const tanggalSalah = await jalankan(catatFakturTool(OWNER), {
		arah: 'utang',
		pihak: 'Toko X',
		jumlah: 100_000,
		kategori: 'Pembelian',
		tanggal: '2026-02-31',
	});
	cek(
		'tanggal tidak ada ditolak',
		tanggalSalah.output.ok === false && tanggalSalah.output.kode === 'tanggal_tidak_valid',
		tanggalSalah.output,
	);

	const kasSalah = await jalankan(catatFakturTool(OWNER), {
		arah: 'utang',
		pihak: 'Toko X',
		jumlah: 100_000,
		kategori: 'Kas',
		tanggal: '2026-11-10',
	});
	cek(
		'kategori akun kas ditolak untuk faktur',
		kasSalah.output.ok === false &&
			['kategori_tidak_dikenal', 'kategori_akun_kas'].includes(kasSalah.output.kode),
		kasSalah.output,
	);

	const asing = await jalankan(catatFakturTool(ASING), {
		arah: 'utang',
		pihak: 'Toko X',
		jumlah: 100_000,
		kategori: 'Pembelian',
	});
	cek(
		'nomor asing ditolak',
		asing.output.ok === false && asing.output.kode === 'belum_terdaftar',
		asing.output,
	);
}

// ---------------------------------------------------------------------------
bagian('periode tertutup menolak faktur dan pelunasan');
{
	tutupPeriode(usahaId, BULAN, OWNER, 'uji faktur');

	const fakturTutup = await jalankan(catatFakturTool(OWNER), {
		arah: 'utang',
		pihak: 'CV Tutup',
		jumlah: 200_000,
		kategori: 'Pembelian',
		tanggal: '2026-11-26',
	});
	cek(
		'faktur di periode tertutup ditolak',
		fakturTutup.output.ok === false && fakturTutup.output.kode === 'periode_tertutup',
		fakturTutup.output,
	);

	// Siapkan satu faktur terbuka di bulan berikutnya untuk uji pelunasan.
	const buka = await jalankan(catatFakturTool(OWNER), {
		arah: 'utang',
		pihak: 'CV Desember',
		jumlah: 400_000,
		kategori: 'Pembelian',
		tanggal: '2026-12-02',
	});
	cek('faktur Desember berhasil', buka.output.ok === true, buka.output);

	const lunasTutup = await jalankan(catatPelunasanTool(OWNER), {
		faktur_nomor: buka.output.nomor,
		tanggal: '2026-11-28',
	});
	cek(
		'pelunasan bertanggal periode tertutup ditolak',
		lunasTutup.output.ok === false && lunasTutup.output.kode === 'periode_tertutup',
		lunasTutup.output,
	);

	bukaPeriode(usahaId, BULAN, OWNER, 'uji selesai');
	const lunasBuka = await jalankan(catatPelunasanTool(OWNER), {
		faktur_nomor: buka.output.nomor,
		tanggal: '2026-12-10',
	});
	cek('pelunasan setelah periode dibuka berhasil', lunasBuka.output.ok === true, lunasBuka.output);
}

// ---------------------------------------------------------------------------
bagian('kas minus saat melunasi utang ditahan sampai disetujui');
{
	const besar = await jalankan(catatFakturTool(OWNER), {
		arah: 'utang',
		pihak: 'CV Besar',
		jumlah: 99_000_000,
		kategori: 'Pembelian',
		tanggal: '2026-12-03',
	});
	cek('faktur besar berhasil', besar.output.ok === true, besar.output);

	const kasSebelum = saldo('1101');
	const tolak = await jalankan(catatPelunasanTool(OWNER), {
		faktur_nomor: besar.output.nomor,
		tanggal: '2026-12-04',
	});
	cek(
		'pelunasan yang membuat kas minus ditolak',
		tolak.output.ok === false && tolak.output.kode === 'saldo_minus',
		tolak.output,
	);
	cek('kas tidak berubah', saldo('1101') === kasSebelum, saldo('1101'));

	const izin = await jalankan(catatPelunasanTool(OWNER), {
		faktur_nomor: besar.output.nomor,
		tanggal: '2026-12-04',
		izinkan_saldo_minus: true,
	});
	cek('setelah disetujui tersimpan', izin.output.ok === true, izin.output);
	cek('kas memang minus', saldo('1101') < 0, saldo('1101'));
}

// ---------------------------------------------------------------------------
bagian('catat_transaksi lama tetap tidak berubah perilakunya');
{
	const kasSebelum = saldo('1101');
	const keluar = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'keluar',
		jumlah: 50_000,
		kategori: 'Transport',
		tanggal: '2026-12-05',
		keterangan: 'Bensin',
		izinkan_saldo_minus: true,
	});
	cek('catat_transaksi masih jalan', keluar.output.ok === true, keluar.output);
	cek('kas turun tepat 50.000', saldo('1101') === kasSebelum - 50_000, saldo('1101'));
}

// ---------------------------------------------------------------------------
bagian('ringkas');
{
	const balance = cekBalance(usahaId);
	cek('buku tetap balance', balance.balance === true && balance.selisih === 0, {
		balance: balance.balance,
		selisih: balance.selisih,
	});
	const nr = neraca(usahaId, '2026-12-31');
	cek('neraca balance', nr.balance === true, { balance: nr.balance, selisih: nr.selisih });
	console.log(`Jurnal: ${balance.jumlah_jurnal}, debit = kredit = ${rupiah(balance.total_debit)}`);
	console.log(
		`Kas ${rupiah(saldo('1101'))}, Hutang ${rupiah(saldo('2101'))}, Piutang ${rupiah(saldo('1201'))}, Persediaan ${rupiah(saldo('1301'))}`,
	);
	const sisaTerbuka = koneksiBuku()
		.prepare("SELECT COUNT(*) AS n FROM faktur WHERE usaha_id = ? AND status = 'terbuka'")
		.get(usahaId);
	console.log(`Faktur terbuka: ${Number(sisaTerbuka.n)}`);
	console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);
}

tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-faktur.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-faktur.db${akhiran}`);
	}
}
if (gagal > 0) process.exitCode = 1;

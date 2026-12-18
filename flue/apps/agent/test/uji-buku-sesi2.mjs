// Uji tool Sesi 2 (utang inti Sesi 1) — tanpa jaringan dan tanpa model.
// Jalankan dari sandbox/: node test/uji-buku-sesi2.mjs
//
// Yang diuji: tambah_pengguna, daftar_pengguna, lihat_usaha, status_setup,
// saldo_awal (multi-akun + balance), transfer_kas (biaya admin), buku_besar,
// daftar_jurnal, tutup_buku/buka_buku lewat tool, periksa_buku,
// panduan_pembukuan, daftar_periode, dan backup_sekarang.
//
// Database sementara terpisah dari uji Sesi 1 supaya keduanya bisa dijalankan
// berurutan tanpa saling mengganggu.

import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';

process.env.BUKU_DB = 'data/uji-buku-sesi2.db';
process.env.BUKU_ENABLED = 'true';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-buku-sesi2.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}
rmSync('data/backup', { recursive: true, force: true });

const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const { aksesBuku, peranBuku } = await import('../src/buku/akun.ts');
const { cekBalance } = await import('../src/buku/jurnal.ts');
const { statusPeriode } = await import('../src/buku/periode.ts');
const { saldoKas } = await import('../src/buku/laporan.ts');
const { terbilang, terbilangRupiah, rupiah } = await import('../src/buku/format.ts');
const {
	aturUsahaTool,
	catatTransaksiTool,
	labaRugiTool,
	neracaTool,
} = await import('../src/tools/buku.ts');
const {
	batalJadwalBukuTool,
	backupBukuTool,
	bukaBukuTool,
	bukuBesarTool,
	daftarJadwalBukuTool,
	daftarJurnalTool,
	daftarPenggunaTool,
	daftarPeriodeTool,
	jadwalkanLaporanTool,
	lihatUsahaTool,
	panduanPembukuanTool,
	periksaBukuTool,
	saldoAwalTool,
	statusSetupTool,
	tambahPenggunaTool,
	transferKasTool,
	tutupBukuTool,
} = await import('../src/tools/buku-admin.ts');

const OWNER = '628111222333@s.whatsapp.net';
const ADMIN = '628222333444@s.whatsapp.net';
const AKUNTAN = '628333444555@s.whatsapp.net';
const KARYAWAN = '628444555666@s.whatsapp.net';
const ASING = '628999888777@s.whatsapp.net';
const TGL = '2026-11-10';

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
const dekat = (a, b) => Math.abs(Number(a) - Number(b)) <= 0.5;

// ---------------------------------------------------------------------------
bagian('terbilang dan format');
{
	cek('terbilang 0', terbilang(0) === 'nol', terbilang(0));
	cek('terbilang 1000 seribu', terbilang(1000) === 'seribu', terbilang(1000));
	cek('terbilang 11 sebelas', terbilang(11) === 'sebelas', terbilang(11));
	cek('terbilang 150000', terbilang(150000) === 'seratus lima puluh ribu', terbilang(150000));
	cek('terbilang 1250000', terbilang(1250000) === 'satu juta dua ratus lima puluh ribu', terbilang(1250000));
	cek('terbilang 8500000', terbilang(8500000) === 'delapan juta lima ratus ribu', terbilang(8500000));
	cek('terbilang negatif', terbilang(-5000) === 'minus lima ribu', terbilang(-5000));
	cek('terbilangRupiah', terbilangRupiah(150000) === 'seratus lima puluh ribu rupiah', terbilangRupiah(150000));
	cek('rupiah tetap konsisten', rupiah(8500000) === 'Rp8.500.000', rupiah(8500000));
}

// ---------------------------------------------------------------------------
bagian('setup usaha');
let usahaId = 0;
{
	const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Sesi Dua', jenis_usaha: 'dagang' });
	cek('atur_usaha berhasil', setup.output.ok === true, setup.output);
	usahaId = setup.output.usaha_id;
	cek('37 akun', setup.output.jumlah_akun === 37, setup.output.jumlah_akun);
}

// ---------------------------------------------------------------------------
bagian('lihat_usaha');
{
	const lihat = await jalankan(lihatUsahaTool(OWNER));
	cek('lihat_usaha ok', lihat.output.ok === true, lihat.output);
	cek('nama usaha benar', lihat.output.nama === 'Toko Sesi Dua', lihat.output.nama);
	cek('37 akun terbaca', lihat.output.jumlah_akun === 37, lihat.output.jumlah_akun);
	cek('23 kategori terbaca', lihat.output.jumlah_kategori === 23, lihat.output.jumlah_kategori);
	cek('peran pemilik', lihat.output.peran === 'pemilik', lihat.output.peran);
	cek('jenis usaha terbaca', lihat.output.jenis_usaha === 'dagang', lihat.output.jenis_usaha);
	cek('belum ada jurnal', lihat.output.jumlah_jurnal === 0, lihat.output.jumlah_jurnal);
	cek('teks menyebut nama usaha', lihat.output.teks.includes('Toko Sesi Dua'), lihat.output.teks.slice(0, 80));

	const lihatAsing = await jalankan(lihatUsahaTool(ASING));
	cek(
		'nomor asing ditolak lihat_usaha',
		lihatAsing.output.ok === false && lihatAsing.output.kode === 'belum_terdaftar',
		lihatAsing.output,
	);
}

// ---------------------------------------------------------------------------
bagian('status_setup sebelum saldo awal');
{
	const status = await jalankan(statusSetupTool(OWNER));
	cek('status_setup ok', status.output.ok === true, status.output);
	cek('setup belum lengkap', status.output.lengkap === false, status.output.lengkap);
	const wajib = status.output.wajib;
	cek('item kas selesai', wajib.find((i) => i.kode === 'kas')?.selesai === true, wajib);
	cek('item kategori selesai', wajib.find((i) => i.kode === 'kategori')?.selesai === true, wajib);
	cek('item saldo awal belum', wajib.find((i) => i.kode === 'saldo_awal')?.selesai === false, wajib);
	cek(
		'item saldo awal punya saran',
		Boolean(wajib.find((i) => i.kode === 'saldo_awal')?.saran),
		wajib.find((i) => i.kode === 'saldo_awal')?.saran,
	);

	const karyawanStatus = await jalankan(statusSetupTool(ASING));
	cek(
		'asing tidak boleh status_setup',
		karyawanStatus.output.ok === false && karyawanStatus.output.kode === 'belum_terdaftar',
		karyawanStatus.output,
	);
}

// ---------------------------------------------------------------------------
bagian('tambah_pengguna');
{
	const admin = await jalankan(tambahPenggunaTool(OWNER), {
		nomor: '08222333444',
		peran: 'admin',
		nama: 'Admin Uji',
	});
	cek('tambah admin berhasil', admin.output.ok === true, admin.output);
	cek('nomor admin dinormalkan', admin.output.nomor === '628222333444', admin.output.nomor);
	cek('admin belum ada sebelumnya', admin.output.sudah_ada === false, admin.output.sudah_ada);

	const akuntan = await jalankan(tambahPenggunaTool(OWNER), {
		nomor: '628333444555',
		peran: 'akuntan',
	});
	cek('tambah akuntan berhasil', akuntan.output.ok === true, akuntan.output);

	const karyawan = await jalankan(tambahPenggunaTool(OWNER), { nomor: '+62 844-4555-666', peran: 'karyawan' });
	cek('tambah karyawan berhasil', karyawan.output.ok === true, karyawan.output);
	cek('format +62 dengan spasi/strip diterima', karyawan.output.nomor === '628444555666', karyawan.output.nomor);

	const ulang = await jalankan(tambahPenggunaTool(OWNER), { nomor: '08222333444', peran: 'akuntan' });
	cek('tambah ulang memperbarui peran', ulang.output.ok === true && ulang.output.sudah_ada === true, ulang.output);
	cek('peran berubah jadi akuntan', ulang.output.peran === 'akuntan', ulang.output.peran);

	// Kembalikan ke admin supaya uji berikutnya memakai peran admin.
	await jalankan(tambahPenggunaTool(OWNER), { nomor: '08222333444', peran: 'admin', nama: 'Admin Uji' });

	const pemilik = await jalankan(tambahPenggunaTool(OWNER), { nomor: '08111111111', peran: 'admin' });
	cek('boleh menambah nomor baru', pemilik.output.ok === true, pemilik.output);

	const pemilikLagi = await jalankan(tambahPenggunaTool(OWNER), {
		nomor: '628111222333',
		peran: 'admin',
	});
	cek(
		'nomor pemilik ditolak',
		pemilikLagi.output.ok === false && pemilikLagi.output.kode === 'sudah_pemilik',
		pemilikLagi.output,
	);

	const nomorSalah = await jalankan(tambahPenggunaTool(OWNER), { nomor: '12345', peran: 'admin' });
	cek(
		'nomor tidak valid ditolak',
		nomorSalah.output.ok === false && nomorSalah.output.kode === 'nomor_tidak_valid',
		nomorSalah.output,
	);

	const adminTambah = await jalankan(tambahPenggunaTool(ADMIN), { nomor: '08133333333', peran: 'admin' });
	cek(
		'admin tidak boleh tambah pengguna',
		adminTambah.output.ok === false && adminTambah.output.kode === 'tidak_berhak',
		adminTambah.output,
	);

	const asingTambah = await jalankan(tambahPenggunaTool(ASING), { nomor: '08144444444', peran: 'admin' });
	cek(
		'nomor asing tidak boleh tambah pengguna',
		asingTambah.output.ok === false && asingTambah.output.kode === 'belum_terdaftar',
		asingTambah.output,
	);

	const aksesAdmin = aksesBuku(ADMIN);
	cek('admin terdaftar', aksesAdmin.terdaftar === true && aksesAdmin.peran === 'admin', aksesAdmin.peran);
	cek('admin boleh keuangan', aksesAdmin.boleh_keuangan === true);
	cek('admin tidak boleh atur profil', aksesAdmin.boleh_atur === false);

	const aksesAkuntan = aksesBuku(AKUNTAN);
	cek('akuntan terdaftar', aksesAkuntan.terdaftar === true && aksesAkuntan.peran === 'akuntan', aksesAkuntan.peran);
	cek('akuntan boleh keuangan', aksesAkuntan.boleh_keuangan === true);

	const aksesKaryawan = aksesBuku(KARYAWAN);
	cek('karyawan terdaftar', aksesKaryawan.terdaftar === true && aksesKaryawan.peran === 'karyawan', aksesKaryawan.peran);
	cek('karyawan tidak boleh keuangan', aksesKaryawan.boleh_keuangan === false);

	const karyawanCatat = await jalankan(catatTransaksiTool(KARYAWAN), {
		jenis: 'masuk',
		jumlah: 1000,
		kategori: 'penjualan',
		tanggal: TGL,
	});
	cek(
		'karyawan ditolak mencatat',
		karyawanCatat.output.ok === false && karyawanCatat.output.kode === 'tidak_berhak',
		karyawanCatat.output,
	);
}

// ---------------------------------------------------------------------------
bagian('daftar_pengguna');
{
	const daftar = await jalankan(daftarPenggunaTool(OWNER));
	cek('daftar_pengguna ok', daftar.output.ok === true, daftar.output);
	cek('lima pengguna terdaftar', daftar.output.jumlah === 5, daftar.output.jumlah);
	const nomorTersamar = daftar.output.pengguna.every((p) => p.nomor.includes('****'));
	cek('nomor disamarkan', nomorTersamar, daftar.output.pengguna.map((p) => p.nomor));
	const peranAda = new Set(daftar.output.pengguna.map((p) => p.peran));
	cek('semua peran terwakili', ['pemilik', 'admin', 'akuntan', 'karyawan'].every((p) => peranAda.has(p)), [...peranAda]);

	const akuntanLihat = await jalankan(daftarPenggunaTool(AKUNTAN));
	cek(
		'akuntan tidak boleh daftar_pengguna',
		akuntanLihat.output.ok === false && akuntanLihat.output.kode === 'tidak_berhak',
		akuntanLihat.output,
	);
}

// ---------------------------------------------------------------------------
bagian('saldo_awal');
{
	const saldo = await jalankan(saldoAwalTool(OWNER), {
		akun: [
			{ nama: 'Kas', jumlah: 5_000_000 },
			{ nama: 'Bank', jumlah: 12_000_000 },
			{ nama: 'Piutang Usaha', jumlah: 3_000_000 },
			{ nama: 'Hutang Usaha', jumlah: 4_000_000 },
		],
		tanggal: '2026-11-01',
		keterangan: 'Saldo awal November',
	});
	cek('saldo_awal berhasil', saldo.output.ok === true, saldo.output);
	cek('nomor saldo awal berawalan S', /^S-2026-\d{6}$/.test(saldo.output.nomor ?? ''), saldo.output.nomor);
	cek('total debit 20jt', dekat(saldo.output.total_debit, 20_000_000), saldo.output.total_debit);
	cek('total kredit 20jt', dekat(saldo.output.total_kredit, 20_000_000), saldo.output.total_kredit);
	cek('modal otomatis 16jt', dekat(saldo.output.modal, 16_000_000), saldo.output.modal);
	cek('saldo kas sekarang 17jt', dekat(saldo.output.saldo_kas_sekarang, 17_000_000), saldo.output.saldo_kas_sekarang);
	cek('balance setelah saldo awal', cekBalance(usahaId).balance === true, cekBalance(usahaId));

	const kas = saldoKas(usahaId, '2026-11-01');
	cek('kas per akun Kas', dekat(kas.per_akun.find((a) => a.kode === '1101')?.saldo, 5_000_000), kas.per_akun);
	cek('kas per akun Bank', dekat(kas.per_akun.find((a) => a.kode === '1102')?.saldo, 12_000_000), kas.per_akun);

	const neracaAwal = await jalankan(neracaTool(OWNER), { tanggal: '2026-11-01' });
	cek('neraca setelah saldo awal balance', neracaAwal.output.balance === true, neracaAwal.output);
	cek('total aset 20jt', dekat(neracaAwal.output.total_aset, 20_000_000), neracaAwal.output.total_aset);
	cek('liabilitas 4jt', dekat(neracaAwal.output.total_liabilitas, 4_000_000), neracaAwal.output.total_liabilitas);
	cek('ekuitas 16jt', dekat(neracaAwal.output.total_ekuitas, 16_000_000), neracaAwal.output.total_ekuitas);

	const kedua = await jalankan(saldoAwalTool(OWNER), {
		akun: [{ nama: 'Kas', jumlah: 1_000_000 }],
	});
	cek(
		'saldo awal kedua ditolak',
		kedua.output.ok === false && kedua.output.kode === 'sudah_ada',
		kedua.output,
	);

	const hutangTerlalu = await jalankan(saldoAwalTool(OWNER), {
		akun: [
			{ nama: 'Kas', jumlah: 1_000_000 },
			{ nama: 'Hutang Bank', jumlah: 5_000_000 },
		],
	});
	cek(
		'hutang lebih besar dari aset ditolak',
		hutangTerlalu.output.ok === false && hutangTerlalu.output.kode !== undefined,
		hutangTerlalu.output,
	);

	const akunSalah = await jalankan(saldoAwalTool(OWNER), {
		akun: [{ nama: 'Akun Ngawur', jumlah: 1_000_000 }],
	});
	cek(
		'akun asing ditolak dengan pilihan',
		akunSalah.output.ok === false &&
			akunSalah.output.kode === 'akun_tidak_dikenal' &&
			akunSalah.output.pilihan?.includes('Kas (1101)'),
		akunSalah.output,
	);

	const akunLabaRugi = await jalankan(saldoAwalTool(OWNER), {
		akun: [{ nama: 'Beban Gaji', jumlah: 1_000_000 }],
	});
	cek(
		'akun beban ditolak untuk saldo awal',
		akunLabaRugi.output.ok === false && akunLabaRugi.output.kode === 'bukan_akun_neraca',
		akunLabaRugi.output,
	);

	const adminSaldo = await jalankan(saldoAwalTool(ADMIN), { akun: [{ nama: 'Kas', jumlah: 1_000_000 }] });
	cek(
		'admin tidak boleh saldo_awal',
		adminSaldo.output.ok === false && adminSaldo.output.kode === 'tidak_berhak',
		adminSaldo.output,
	);

	const statusSetelah = await jalankan(statusSetupTool(OWNER));
	cek(
		'saldo awal menandai setup selesai',
		statusSetelah.output.wajib.find((i) => i.kode === 'saldo_awal')?.selesai === true,
		statusSetelah.output.wajib,
	);
	cek('setup lengkap setelah saldo awal', statusSetelah.output.lengkap === true, statusSetelah.output.lengkap);
}

// ---------------------------------------------------------------------------
bagian('catat transaksi + transfer_kas');
const nomorTransaksi = {};
{
	const catat = async (label, isi) => {
		const hasil = await jalankan(catatTransaksiTool(OWNER), isi);
		cek(`${label} tercatat`, hasil.output.ok === true, hasil.output);
		if (hasil.output.ok) nomorTransaksi[label] = hasil.output.nomor;
		return hasil;
	};

	await catat('jual', {
		jenis: 'masuk',
		jumlah: 3_000_000,
		kategori: 'penjualan',
		tanggal: TGL,
		keterangan: 'Penjualan tunai',
	});
	await catat('bensin', {
		jenis: 'keluar',
		jumlah: 250_000,
		kategori: 'bensin',
		tanggal: TGL,
		keterangan: 'Bensin operasional',
	});
	await catat('gaji', {
		jenis: 'keluar',
		jumlah: 1_500_000,
		kategori: 'gaji',
		akun_kas: 'Bank',
		tanggal: TGL,
		keterangan: 'Gaji karyawan',
	});

	const transfer = await jalankan(transferKasTool(OWNER), {
		dari: 'Bank',
		ke: 'Kas',
		jumlah: 2_000_000,
		tanggal: '2026-11-11',
		keterangan: 'Tarik tunai',
	});
	cek('transfer_kas berhasil', transfer.output.ok === true, transfer.output);
	cek('transfer punya nomor', /^T-2026-\d{6}$/.test(transfer.output.nomor ?? ''), transfer.output.nomor);
	cek('jumlah transfer benar', dekat(transfer.output.jumlah, 2_000_000), transfer.output.jumlah);
	cek('tanpa biaya admin', dekat(transfer.output.biaya_admin, 0), transfer.output.biaya_admin);

	// 2026-11-01..11 memuat saldo awal: Kas 5.000.000 + jual 3.000.000
	// - bensin 250.000 = 7.750.000, lalu transfer Bank->Kas 2.000.000
	// = 9.750.000.
	const sedian = saldoKas(usahaId, '2026-11-11');
	cek('kas bertambah 2jt dari transfer', dekat(sedian.per_akun.find((a) => a.kode === '1101')?.saldo, 9_750_000), sedian.per_akun);
	cek('bank berkurang 2jt oleh transfer', dekat(sedian.per_akun.find((a) => a.kode === '1102')?.saldo, 8_500_000), sedian.per_akun);

	const transferBiaya = await jalankan(transferKasTool(OWNER), {
		dari: 'Kas',
		ke: 'QRIS',
		jumlah: 500_000,
		biaya_admin: 6_500,
		tanggal: '2026-11-12',
		keterangan: 'Setor ke QRIS',
	});
	cek('transfer dengan biaya admin berhasil', transferBiaya.output.ok === true, transferBiaya.output);
	cek('biaya admin tercatat', dekat(transferBiaya.output.biaya_admin, 6_500), transferBiaya.output.biaya_admin);

	// Kas awal 9.750.000 - 500.000 - 6.500 = 9.243.500.
	cek(
		'biaya admin mengurangi kas asal',
		dekat(saldoKas(usahaId, '2026-11-12').per_akun.find((a) => a.kode === '1101')?.saldo, 9_243_500),
		saldoKas(usahaId, '2026-11-12').per_akun,
	);
	cek('balance setelah transfer', cekBalance(usahaId).balance === true);

	const sama = await jalankan(transferKasTool(OWNER), { dari: 'Kas', ke: 'Kas', jumlah: 1000 });
	cek('transfer ke akun sama ditolak', sama.output.ok === false && sama.output.kode === 'akun_sama', sama.output);

	const asalAsing = await jalankan(transferKasTool(OWNER), { dari: 'Bank Syariah', ke: 'Kas', jumlah: 1000 });
	cek(
		'akun asal asing ditolak dengan pilihan',
		asalAsing.output.ok === false &&
			asalAsing.output.kode === 'akun_kas_tidak_dikenal' &&
			asalAsing.output.pilihan?.includes('Kas (1101)'),
		asalAsing.output,
	);

	const akuntanTransfer = await jalankan(transferKasTool(AKUNTAN), {
		dari: 'Kas',
		ke: 'Bank',
		jumlah: 10_000,
		tanggal: '2026-11-12',
		keterangan: 'Uji akuntan',
	});
	cek('akuntan boleh transfer', akuntanTransfer.output.ok === true, akuntanTransfer.output);

	const karyawanTransfer = await jalankan(transferKasTool(KARYAWAN), { dari: 'Kas', ke: 'Bank', jumlah: 1000 });
	cek(
		'karyawan tidak boleh transfer',
		karyawanTransfer.output.ok === false && karyawanTransfer.output.kode === 'tidak_berhak',
		karyawanTransfer.output,
	);
}

// ---------------------------------------------------------------------------
bagian('buku_besar');
{
	const kas = await jalankan(bukuBesarTool(OWNER), {
		akun: 'Kas',
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('buku_besar Kas ok', kas.output.ok === true, kas.output);
	cek('akun terbaca Kas', kas.output.akun?.kode === '1101', kas.output.akun);
	// Mutasi Kas sudah dimulai sejak saldo awal (2026-11-01), jadi saldo awal
	// buku besar nol dan seluruh 5.000.000 tampil sebagai mutasi.
	cek('saldo awal Kas nol (transaksi mulai 1 Nov)', dekat(kas.output.saldo_awal, 0), kas.output.saldo_awal);
	cek('mutasi Kas ada', kas.output.mutasi.length > 0, kas.output.mutasi.length);
	cek('saldo akhir Kas cocok laporan', dekat(kas.output.saldo_akhir, saldoKas(usahaId, '2026-11-30').per_akun.find((a) => a.kode === '1101')?.saldo), kas.output.saldo_akhir);
	cek('teks buku besar menyebut Kas', kas.output.teks.includes('Kas'), kas.output.teks.slice(0, 60));

	const bank = await jalankan(bukuBesarTool(OWNER), { akun: '1102', dari: '2026-11-01', sampai: '2026-11-30' });
	cek('buku_besar lewat kode akun', bank.output.ok === true && bank.output.akun?.kode === '1102', bank.output.akun);

	const pendapatan = await jalankan(bukuBesarTool(OWNER), {
		akun: 'Penjualan',
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('buku_besar akun pendapatan ok', pendapatan.output.ok === true, pendapatan.output);
	cek('saldo normal kredit dihormati', dekat(pendapatan.output.saldo_akhir, 3_000_000), pendapatan.output.saldo_akhir);

	const salah = await jalankan(bukuBesarTool(OWNER), { akun: 'Nama Akun Ngawur' });
	cek(
		'akun ngawur ditolak dengan pilihan',
		salah.output.ok === false &&
			salah.output.kode === 'akun_tidak_dikenal' &&
			salah.output.pilihan?.length > 30,
		salah.output.alasan,
	);

	const asing = await jalankan(bukuBesarTool(ASING), { akun: 'Kas' });
	cek('asing tidak boleh buku_besar', asing.output.ok === false && asing.output.kode === 'belum_terdaftar', asing.output);
}

// ---------------------------------------------------------------------------
bagian('daftar_jurnal');
{
	const daftar = await jalankan(daftarJurnalTool(OWNER), { dari: '2026-11-01', sampai: '2026-11-30' });
	cek('daftar_jurnal ok', daftar.output.ok === true, daftar.output);
	cek('jumlah jurnal > 0', daftar.output.jumlah_total > 0, daftar.output.jumlah_total);
	cek('daftar memuat nomor', daftar.output.jurnal.every((j) => /^[SBKT]-\d{4}-\d{6}$/.test(j.nomor)), daftar.output.jurnal.map((j) => j.nomor));
	cek('teks daftar jurnal ada', daftar.output.teks.includes('Daftar jurnal'), daftar.output.teks.slice(0, 60));

	const batas = await jalankan(daftarJurnalTool(OWNER), {
		dari: '2026-11-01',
		sampai: '2026-11-30',
		batas: 2,
	});
	cek('batas dihormati', batas.output.jumlah === 2, batas.output.jumlah);
	cek('ditandai dipotong', batas.output.dipotong === true, batas.output.dipotong);

	const kosong = await jalankan(daftarJurnalTool(OWNER), { dari: '2025-01-01', sampai: '2025-01-31' });
	cek('periode kosong tetap ok', kosong.output.ok === true && kosong.output.jumlah_total === 0, kosong.output.jumlah_total);
}

// ---------------------------------------------------------------------------
bagian('periksa_buku');
{
	const periksa = await jalankan(periksaBukuTool(OWNER), { tanggal: '2026-11-30' });
	cek('periksa_buku ok', periksa.output.ok === true, periksa.output);
	cek('buku bersih', periksa.output.bersih === true, periksa.output.temuan);
	cek('balance true', periksa.output.balance.balance === true, periksa.output.balance);
	cek('teks menyebut bersih', periksa.output.teks.includes('bersih'), periksa.output.teks);

	const adminPeriksa = await jalankan(periksaBukuTool(ADMIN));
	cek(
		'admin tidak boleh periksa_buku',
		adminPeriksa.output.ok === false && adminPeriksa.output.kode === 'tidak_berhak',
		adminPeriksa.output,
	);
}

// Kerusakan sengaja diuji di file terpisah (test/uji-periksa-buku.mjs) dengan
// database sendiri: trigger append-only menolak DELETE, jadi buku yang sudah
// dirusak tidak bisa dibersihkan dan akan mengganggu sisa uji ini.

// ---------------------------------------------------------------------------
bagian('panduan_pembukuan');
{
	const semua = await jalankan(panduanPembukuanTool(OWNER));
	cek('panduan ok', semua.output.ok === true, semua.output);
	cek('lima bagian panduan', semua.output.bagian.length === 5, semua.output.bagian);
	cek('teks panduan memuat tutup bulan', semua.output.teks.includes('Tutup bulan'), semua.output.teks.slice(0, 80));

	const satu = await jalankan(panduanPembukuanTool(OWNER), { bagian: 'koreksi' });
	cek('panduan satu bagian', satu.output.bagian.length === 1 && satu.output.bagian[0] === 'koreksi', satu.output.bagian);

	const asing = await jalankan(panduanPembukuanTool(ASING));
	cek('asing tidak boleh panduan', asing.output.ok === false && asing.output.kode === 'belum_terdaftar', asing.output);
}

// ---------------------------------------------------------------------------
bagian('tutup_buku dan buka_buku');
{
	const tutup = await jalankan(tutupBukuTool(OWNER), { bulan: '2026-11', alasan: 'uji tutup November' });
	cek('tutup_buku ok', tutup.output.ok === true, tutup.output);
	cek('status tertutup', tutup.output.status === 'tertutup', tutup.output.status);
	cek('statusPeriode tertutup', statusPeriode(usahaId, '2026-11') === 'tertutup');
	cek('teks tutup bulan panjang', tutup.output.teks.includes('November 2026'), tutup.output.teks);

	const tutupLagi = await jalankan(tutupBukuTool(OWNER), { bulan: '2026-11' });
	cek('tutup dua kali idempoten', tutupLagi.output.ok === true && tutupLagi.output.sudah === true, tutupLagi.output);

	const ditolak = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'keluar',
		jumlah: 1000,
		kategori: 'transport',
		tanggal: '2026-11-25',
	});
	cek(
		'entri di bulan tertutup ditolak',
		ditolak.output.ok === false && ditolak.output.kode === 'periode_tertutup',
		ditolak.output,
	);

	const daftarTutup = await jalankan(daftarPeriodeTool(OWNER));
	cek('daftar_periode memuat November', daftarTutup.output.periode.some((p) => p.bulan === '2026-11' && p.status === 'tertutup'), daftarTutup.output.periode);

	const adminBuka = await jalankan(bukaBukuTool(ADMIN), { bulan: '2026-11', alasan: 'uji admin' });
	cek(
		'admin tidak boleh buka_buku',
		adminBuka.output.ok === false && adminBuka.output.kode === 'tidak_berhak',
		adminBuka.output,
	);

	const buka = await jalankan(bukaBukuTool(OWNER), { bulan: '2026-11', alasan: 'koreksi terlambat uji' });
	cek('buka_buku ok', buka.output.ok === true, buka.output);
	cek('status terbuka', buka.output.status === 'terbuka', buka.output.status);
	cek('alasan tersimpan', buka.output.alasan === 'koreksi terlambat uji', buka.output.alasan);

	const masukLagi = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'keluar',
		jumlah: 5_000,
		kategori: 'lain-lain',
		tanggal: '2026-11-25',
		keterangan: 'Setelah buka buku',
	});
	cek('entri setelah buka diterima', masukLagi.output.ok === true, masukLagi.output);

	const auditAksi = koneksiBuku()
		.prepare("SELECT aksi FROM audit WHERE usaha_id = ? AND aksi LIKE 'periode:%' ORDER BY id")
		.all(usahaId)
		.map((r) => r.aksi);
	cek('audit mencatat tutup dan buka', auditAksi.includes('periode:tutup') && auditAksi.includes('periode:buka'), auditAksi);

	const bulanSalah = await jalankan(tutupBukuTool(OWNER), { bulan: '2026-13' });
	cek(
		'bulan tidak valid ditolak',
		bulanSalah.output.ok === false && bulanSalah.output.kode === 'bulan_tidak_valid',
		bulanSalah.output,
	);

	const bukaTanpaAlasan = await jalankan(bukaBukuTool(OWNER), { bulan: '2026-10' });
	cek(
		'buka buku tanpa alasan ditolak',
		bukaTanpaAlasan.output.ok === false && bukaTanpaAlasan.output.kode === 'alasan_wajib',
		bukaTanpaAlasan.output,
	);
}
{
	const jadwal = await jalankan(jadwalkanLaporanTool(OWNER), { jenis: 'rekap_harian', format: ['pdf'] });
	cek('jadwalkan_laporan ok', jadwal.output.ok === true, jadwal.output);
	cek('id jadwal berawalan JB', /^JB-/.test(jadwal.output.id ?? ''), jadwal.output.id);
	cek('jam bawaan 20', jadwal.output.jam === 20, jadwal.output.jam);
	cek('menit bawaan 0', jadwal.output.menit === 0, jadwal.output.menit);

	const ulang = await jalankan(jadwalkanLaporanTool(OWNER), { jenis: 'rekap_harian', format: ['pdf'] });
	cek('jadwal sama tidak dobel', ulang.output.ok === true && ulang.output.sudah_ada === true, ulang.output);

	const ubah = await jalankan(jadwalkanLaporanTool(OWNER), { jenis: 'rekap_harian', jam: 21, menit: 30 });
	cek('jam lain membuat jadwal baru', ubah.output.ok === true && ubah.output.jam === 21 && ubah.output.menit === 30, ubah.output);

	const daftar = await jalankan(daftarJadwalBukuTool(OWNER));
	cek('daftar_jadwal_buku ok', daftar.output.ok === true, daftar.output);
	cek('dua jadwal aktif', daftar.output.aktif === 2, daftar.output.aktif);
	cek('jenis tersedia terdaftar', daftar.output.jenis_tersedia.some((j) => j.jenis === 'rekap_harian'), daftar.output.jenis_tersedia);

	const adminJadwal = await jalankan(jadwalkanLaporanTool(ADMIN), { jenis: 'rekap_harian' });
	cek(
		'admin tidak boleh jadwalkan',
		adminJadwal.output.ok === false && adminJadwal.output.kode === 'tidak_berhak',
		adminJadwal.output,
	);

	const batal = await jalankan(batalJadwalBukuTool(OWNER), { id: jadwal.output.id });
	cek('batal_jadwal_buku ok', batal.output.ok === true, batal.output);
	cek('jadwal jadi nonaktif', batal.output.sudah === false, batal.output);

	const daftarLagi = await jalankan(daftarJadwalBukuTool(OWNER));
	cek('jadwal aktif tinggal satu', daftarLagi.output.aktif === 1, daftarLagi.output.aktif);

	const batalSalah = await jalankan(batalJadwalBukuTool(OWNER), { id: 'JB-XXXX' });
	cek(
		'jadwal tidak ada ditolak',
		batalSalah.output.ok === false && batalSalah.output.kode === 'jadwal_tidak_ada',
		batalSalah.output,
	);
}

// ---------------------------------------------------------------------------
bagian('backup_sekarang');
{
	const backup = await jalankan(backupBukuTool(OWNER));
	cek('backup ok', backup.output.ok === true, backup.output);
	cek('berkas backup ada', existsSync('data/backup') && backup.output.berkas.startsWith('data/backup/'), backup.output.berkas);
	const jalur = backup.output.berkas;
	const ukuran = existsSync(jalur) ? statSync(jalur).size : 0;
	cek('ukuran backup > 0', ukuran > 0, ukuran);

	const adminBackup = await jalankan(backupBukuTool(ADMIN));
	cek(
		'admin tidak boleh backup',
		adminBackup.output.ok === false && adminBackup.output.kode === 'tidak_berhak',
		adminBackup.output,
	);

	// Backup harus bisa dibuka sebagai database utuh: jumlah jurnal sama.
	const { DatabaseSync } = await import('node:sqlite');
	const salinan = new DatabaseSync(jalur);
	const jumlahAsli = Number(koneksiBuku().prepare('SELECT COUNT(*) AS n FROM jurnal').get()?.n ?? 0);
	const jumlahSalinan = Number(salinan.prepare('SELECT COUNT(*) AS n FROM jurnal').get()?.n ?? 0);
	const balanceSalinan = salinan
		.prepare('SELECT COALESCE(SUM(debit),0) AS d, COALESCE(SUM(kredit),0) AS k FROM jurnal_baris')
		.get();
	salinan.close();
	cek('backup berisi tabel jurnal', jumlahSalinan === jumlahAsli, { jumlahAsli, jumlahSalinan });
	cek('backup balance', Number(balanceSalinan.d) === Number(balanceSalinan.k), balanceSalinan);
}

// ---------------------------------------------------------------------------
bagian('ringkas');
{
	const balance = cekBalance(usahaId);
	console.log(`Jurnal di buku uji sesi 2: ${balance.jumlah_jurnal}`);
	console.log(`Debit = kredit = ${balance.total_debit}`);
	const lp = await jalankan(labaRugiTool(OWNER), { dari: '2026-11-01', sampai: '2026-11-30' });
	console.log(`Laba bersih November: ${lp.output.laba_bersih}`);
	console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);
}

tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-buku-sesi2.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-buku-sesi2.db${akhiran}`);
	}
}
rmSync('data/backup', { recursive: true, force: true });

process.exit(gagal === 0 ? 0 : 1);
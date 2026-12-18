// Uji mesin pembukuan tanpa jaringan dan tanpa model.
// Jalankan dari sandbox/: node test/uji-buku.mjs
//
// Memakai database sementara (data/uji-buku.db) supaya data asli tidak
// tersentuh. Yang diuji: skema + migrasi, seed COA/kategori, akses peran,
// jurnal balance, nomor urut, saldo/rekap/laba rugi/neraca/arus kas, koreksi
// dengan reversal, trigger append-only, periode, dan duplikat/idempotensi.

import { mkdirSync, rmSync } from 'node:fs';

process.env.BUKU_DB = 'data/uji-buku.db';
process.env.BUKU_ENABLED = 'true';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-buku.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const {
	bukuAktif,
	koneksiBuku,
	tutupBukuDb,
} = await import('../src/buku/db.ts');
const {
	adaUsaha,
	aksesBuku,
	peranBuku,
} = await import('../src/buku/akun.ts');
const { cekBalance } = await import('../src/buku/jurnal.ts');
const {
	bukaPeriode,
	statusPeriode,
	tutupPeriode,
} = await import('../src/buku/periode.ts');
const {
	arusKasTool,
	aturUsahaTool,
	catatTransaksiTool,
	cariTransaksiTool,
	koreksiTransaksiTool,
	labaRugiTool,
	neracaTool,
	rekapHarianTool,
	rekapPeriodeTool,
	saldoKasTool,
} = await import('../src/tools/buku.ts');
const { rupiah } = await import('../src/buku/format.ts');
const { tanggalWib } = await import('../src/waktu.ts');

const OWNER = '628111222333@s.whatsapp.net';
const ASING = '628999888777@s.whatsapp.net';
const KARYAWAN = '628777666555@s.whatsapp.net';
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

function dekat(aktual, harapan) {
	return Math.abs(Number(aktual) - Number(harapan)) <= 0.5;
}

// ---------------------------------------------------------------------------
bagian('flag dan skema');
{
	const semula = process.env.BUKU_ENABLED;
	delete process.env.BUKU_ENABLED;
	cek('BUKU_ENABLED default mati', bukuAktif() === false);
	process.env.BUKU_ENABLED = semula ?? 'true';
	cek('BUKU_ENABLED=true menyalakan fitur', bukuAktif() === true);

	const k = koneksiBuku();
	const versi = k.prepare('PRAGMA user_version').get();
	cek('user_version = 6', Number(versi?.user_version) === 6, versi);
	const tabel = new Set(
		k.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name),
	);
	for (const nama of [
		'usaha',
		'pengguna',
		'akun',
		'kategori',
		'jurnal',
		'jurnal_baris',
		'audit',
		'periode',
		'nomor_urut',
		'pengaturan',
		'jadwal_buku',
		'kunci_job',
		'faktur',
	]) {
		cek(`tabel ${nama} ada`, tabel.has(nama));
	}
	cek('belum ada usaha', adaUsaha() === false);
	const aksesAwal = aksesBuku(OWNER);
	cek('nomor pertama boleh atur usaha', aksesAwal.boleh_atur === true && aksesAwal.ada_usaha === false);
	cek('nomor pertama belum terdaftar', aksesAwal.terdaftar === false);
}

// ---------------------------------------------------------------------------
bagian('atur usaha + seed COA');
let usahaId = 0;
let setup = undefined;
{
	setup = await jalankan(aturUsahaTool(OWNER), {
		nama: 'Toko Uji',
		jenis_usaha: 'dagang',
		pkp: false,
	});
	cek('atur_usaha berhasil', setup.output.ok === true, setup.output);
	cek('37 akun dibuat', setup.output.jumlah_akun === 37, setup.output.jumlah_akun);
	cek('23 kategori dibuat', setup.output.jumlah_kategori === 23, setup.output.jumlah_kategori);
	usahaId = setup.output.usaha_id;

	const k = koneksiBuku();
	const hitungAkun = k.prepare('SELECT COUNT(*) AS n FROM akun WHERE usaha_id = ?').get(usahaId);
	const hitungKas = k
		.prepare('SELECT COUNT(*) AS n FROM akun WHERE usaha_id = ? AND is_kas = 1')
		.get(usahaId);
	const kasDefault = k
		.prepare("SELECT nilai FROM pengaturan WHERE usaha_id = ? AND kunci = 'kas_default'")
		.get(usahaId);
	cek('akun di database = 37', Number(hitungAkun?.n) === 37, hitungAkun);
	cek('tiga akun kas', Number(hitungKas?.n) === 3, hitungKas);
	cek('kas default 1101', kasDefault?.nilai === '1101', kasDefault);

	const aksesOwner = aksesBuku(OWNER);
	cek('pemilik terdaftar', aksesOwner.terdaftar === true && aksesOwner.peran === 'pemilik', aksesOwner.peran);
	cek('pemilik boleh keuangan', aksesOwner.boleh_keuangan === true);
	cek('pemilik boleh atur profil', aksesOwner.boleh_atur === true);
	cek('nama usaha terbaca', peranBuku(OWNER)?.usaha.nama === 'Toko Uji', peranBuku(OWNER)?.usaha.nama);

	const aksesAsing = aksesBuku(ASING);
	cek('nomor asing tidak terdaftar', aksesAsing.terdaftar === false, aksesAsing);
	cek('nomor asing tidak dapat tool keuangan', aksesAsing.boleh_keuangan === false);
	cek('nomor asing tidak dapat atur usaha', aksesAsing.boleh_atur === false);
	cek('peranBuku nomor asing kosong', peranBuku(ASING) === undefined);

	const asingAtur = await jalankan(aturUsahaTool(ASING), { nama: 'Usaha Lain' });
	cek(
		'nomor asing ditolak atur_usaha',
		asingAtur.output.ok === false && asingAtur.output.kode === 'usaha_sudah_ada',
		asingAtur.output,
	);
	const asingCatat = await jalankan(catatTransaksiTool(ASING), {
		jenis: 'masuk',
		jumlah: 1000,
		kategori: 'penjualan',
		tanggal: TGL,
	});
	cek('nomor asing ditolak catat_transaksi', asingCatat.output.ok === false && asingCatat.output.kode === 'belum_terdaftar', asingCatat.output);

	// Karyawan: terdaftar, tetapi belum berhak memakai tool keuangan.
	koneksiBuku()
		.prepare(
			`INSERT INTO pengguna (usaha_id, jid, nama, peran, aktif, terverifikasi, dibuat)
			 VALUES (?, ?, ?, 'karyawan', 1, 0, ?)`,
		)
		.run(usahaId, KARYAWAN, 'Karyawan Uji', new Date().toISOString());
	const aksesKaryawan = aksesBuku(KARYAWAN);
	cek('karyawan terdaftar', aksesKaryawan.terdaftar === true && aksesKaryawan.peran === 'karyawan', aksesKaryawan.peran);
	cek('karyawan tidak dapat tool keuangan', aksesKaryawan.boleh_keuangan === false);
	const karyawanCatat = await jalankan(catatTransaksiTool(KARYAWAN), {
		jenis: 'masuk',
		jumlah: 1000,
		kategori: 'penjualan',
		tanggal: TGL,
	});
	cek('peran karyawan ditolak di dalam tool', karyawanCatat.output.ok === false && karyawanCatat.output.kode === 'tidak_berhak', karyawanCatat.output);

	const ubah = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Uji' });
	cek('atur_usaha idempoten untuk pemilik', ubah.output.ok === true && ubah.output.sudah_ada === true, ubah.output);
	cek('seed tidak menggandakan akun', Number(k.prepare('SELECT COUNT(*) AS n FROM akun WHERE usaha_id = ?').get(usahaId)?.n) === 37);
}

// ---------------------------------------------------------------------------
bagian('catat transaksi + jurnal balance');
const nomor = {};
{
	const catat = async (label, isi) => {
		const hasil = await jalankan(catatTransaksiTool(OWNER), isi);
		cek(`${label} tercatat`, hasil.output.ok === true, hasil.output);
		if (hasil.output.ok) nomor[label] = hasil.output.nomor;
		return hasil;
	};

	await catat('modal', {
		jenis: 'masuk',
		jumlah: 5_000_000,
		kategori: 'modal',
		tanggal: '2026-11-01',
		keterangan: 'Modal awal',
	});
	await catat('jasa', {
		jenis: 'masuk',
		jumlah: 2_000_000,
		kategori: 'jasa',
		tanggal: TGL,
		keterangan: 'Jasa desain',
	});
	const t2 = await catat('bensin', {
		jenis: 'keluar',
		jumlah: 150_000,
		kategori: 'bensin',
		tanggal: TGL,
		keterangan: 'Bensin',
	});
	cek('alias bensin -> Transport', t2.output.kategori?.nama === 'Transport', t2.output.kategori);
	await catat('atk', {
		jenis: 'keluar',
		jumlah: 500_000,
		kategori: 'ATK',
		tanggal: TGL,
		keterangan: 'ATK dan kertas',
	});
	await catat('penjualan', {
		jenis: 'masuk',
		jumlah: 3_000_000,
		kategori: 'penjualan',
		akun_kas: 'Bank',
		tanggal: TGL,
		keterangan: 'Penjualan transfer',
	});
	await catat('gaji', {
		jenis: 'keluar',
		jumlah: 1_000_000,
		kategori: 'gaji',
		akun_kas: 'Bank',
		tanggal: TGL,
		keterangan: 'Gaji karyawan',
	});
	await catat('listrik', {
		jenis: 'keluar',
		jumlah: 200_000,
		kategori: 'listrik',
		tanggal: TGL,
		keterangan: 'Listrik',
	});
	await catat('komisi', {
		jenis: 'masuk',
		jumlah: 750_000,
		kategori: 'pendapatan lain',
		akun_kas: 'QRIS',
		tanggal: TGL,
		keterangan: 'Komisi',
	});
	await catat('hpp', {
		jenis: 'keluar',
		jumlah: 300_000,
		kategori: 'hpp',
		tanggal: TGL,
		keterangan: 'HPP bahan',
	});

	cek('nomor transaksi berurutan', nomor.modal === 'T-2026-000001' && nomor.hpp === 'T-2026-000009', nomor);
	cek('format nomor benar', /^T-2026-\d{6}$/.test(nomor.modal), nomor.modal);

	const balance = cekBalance(usahaId);
	cek('jurnal balance', balance.balance === true, balance);
	cek('debit = kredit', balance.total_debit === balance.total_kredit, balance);
	cek('9 jurnal', balance.jumlah_jurnal === 9, balance.jumlah_jurnal);

	const salahKategori = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'keluar',
		jumlah: 1000,
		kategori: 'kategori ngawur',
		tanggal: TGL,
	});
	cek(
		'kategori asing ditolak dengan pilihan',
		salahKategori.output.ok === false &&
			salahKategori.output.kode === 'kategori_tidak_dikenal' &&
			salahKategori.output.pilihan?.includes('Transport'),
		salahKategori.output,
	);
	const salahKas = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'keluar',
		jumlah: 1000,
		kategori: 'transport',
		akun_kas: 'Bank Syariah',
		tanggal: TGL,
	});
	cek(
		'akun kas asing ditolak dengan pilihan',
		salahKas.output.ok === false &&
			salahKas.output.kode === 'akun_kas_tidak_dikenal' &&
			salahKas.output.pilihan?.includes('Bank (1102)'),
		salahKas.output,
	);
	const tanggalSalah = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'keluar',
		jumlah: 1000,
		kategori: 'transport',
		tanggal: '2026-02-31',
	});
	cek('tanggal tidak ada ditolak', tanggalSalah.output.ok === false && tanggalSalah.output.kode === 'tanggal_tidak_valid', tanggalSalah.output);
}

// ---------------------------------------------------------------------------
bagian('saldo dan laporan sebelum koreksi');
{
	const saldo = await jalankan(saldoKasTool(OWNER), { tanggal: TGL });
	cek('saldo kas total benar', dekat(saldo.output.total, 8_600_000), saldo.output.total);
	cek('saldo Kas benar', dekat(saldo.output.per_akun.find((a) => a.kode === '1101')?.saldo, 5_850_000), saldo.output.per_akun);
	cek('saldo Bank benar', dekat(saldo.output.per_akun.find((a) => a.kode === '1102')?.saldo, 2_000_000), saldo.output.per_akun);

	const harian = await jalankan(rekapHarianTool(OWNER), { tanggal: TGL });
	cek('rekap masuk benar', dekat(harian.output.masuk, 5_750_000), harian.output.masuk);
	cek('rekap keluar benar', dekat(harian.output.keluar, 2_150_000), harian.output.keluar);
	cek('rekap sisa benar', dekat(harian.output.sisa, 8_600_000), harian.output.sisa);
	cek('rekap 8 transaksi', harian.output.jumlah_transaksi === 8, harian.output.jumlah_transaksi);
	cek('pengeluaran terbesar Gaji', harian.output.pengeluaran_terbesar?.nama === 'Beban Gaji', harian.output.pengeluaran_terbesar);
	cek('teks rekap memakai Rupiah', harian.output.teks.includes(rupiah(8_600_000)), harian.output.teks.slice(0, 120));

	const periode = await jalankan(rekapPeriodeTool(OWNER), {
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('rekap periode masuk', dekat(periode.output.masuk, 10_750_000), periode.output.masuk);
	cek('rekap periode keluar', dekat(periode.output.keluar, 2_150_000), periode.output.keluar);
	cek('rekap periode transaksi 9', periode.output.jumlah_transaksi === 9, periode.output.jumlah_transaksi);

	const lr = await jalankan(labaRugiTool(OWNER), {
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('laba rugi pendapatan', dekat(lr.output.pendapatan, 5_750_000), lr.output.pendapatan);
	cek('laba rugi HPP', dekat(lr.output.hpp, 300_000), lr.output.hpp);
	cek('laba kotor', dekat(lr.output.laba_kotor, 5_450_000), lr.output.laba_kotor);
	cek('laba rugi beban', dekat(lr.output.beban, 1_850_000), lr.output.beban);
	cek('laba bersih', dekat(lr.output.laba_bersih, 3_600_000), lr.output.laba_bersih);

	const nr = await jalankan(neracaTool(OWNER), { tanggal: TGL });
	cek('neraca total aset', dekat(nr.output.total_aset, 8_600_000), nr.output.total_aset);
	cek('neraca laba berjalan', dekat(nr.output.laba_berjalan, 3_600_000), nr.output.laba_berjalan);
	cek('neraca ekuitas = modal + laba', dekat(nr.output.total_ekuitas, 8_600_000), nr.output.total_ekuitas);
	cek('neraca balance', nr.output.balance === true && nr.output.selisih === 0, nr.output);

	const ar = await jalankan(arusKasTool(OWNER), {
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('arus kas saldo awal 0', dekat(ar.output.saldo_awal, 0), ar.output.saldo_awal);
	cek('arus kas operasi', dekat(ar.output.operasi.neto, 3_600_000), ar.output.operasi);
	cek('arus kas pendanaan', dekat(ar.output.pendanaan.neto, 5_000_000), ar.output.pendanaan);
	cek('arus kas saldo akhir', dekat(ar.output.saldo_akhir, 8_600_000), ar.output.saldo_akhir);
	cek('arus kas tidak selisih', ar.output.selisih === 0, ar.output.selisih);

	const cari = await jalankan(cariTransaksiTool(OWNER), { teks: 'bensin', batas: 10 });
	cek('cari teks menemukan transaksi', cari.output.jumlah === 1 && cari.output.transaksi[0].nomor === nomor.bensin, cari.output);
	const kosong = await jalankan(cariTransaksiTool(OWNER), { teks: 'tidak ada sama sekali' });
	cek('cari teks kosong', kosong.output.jumlah === 0, kosong.output);
}

// ---------------------------------------------------------------------------
bagian('duplikat dan idempotensi (Desember, tidak mengubah angka November)');
{
	const dasar = {
		jenis: 'keluar',
		jumlah: 100_000,
		kategori: 'transport',
		tanggal: '2026-12-20',
		keterangan: 'Parkir uji',
	};
	const pertama = await jalankan(catatTransaksiTool(OWNER), dasar);
	cek('transaksi Desember pertama tercatat', pertama.output.ok === true, pertama.output);
	const kedua = await jalankan(catatTransaksiTool(OWNER), dasar);
	cek(
		'duplikat ditolak',
		kedua.output.ok === false && kedua.output.kode === 'duplikat' && kedua.output.butuh?.includes('izinkan_duplikat'),
		kedua.output,
	);
	const ketiga = await jalankan(catatTransaksiTool(OWNER), { ...dasar, izinkan_duplikat: true });
	cek('duplikat diizinkan menulis', ketiga.output.ok === true, ketiga.output);

	const kunci = {
		jenis: 'masuk',
		jumlah: 50_000,
		kategori: 'pendapatan lain',
		tanggal: '2026-12-21',
		keterangan: 'Uji idempoten',
		kunci_unik: 'uji-idempoten',
	};
	const satu = await jalankan(catatTransaksiTool(OWNER), kunci);
	const dua = await jalankan(catatTransaksiTool(OWNER), kunci);
	cek('kunci unik menulis sekali', satu.output.ok === true && dua.output.ok === true && dua.output.sudah_ada === true, dua.output);
	cek('nomor sama untuk kunci yang sama', satu.output.nomor === dua.output.nomor, [satu.output.nomor, dua.output.nomor]);

	const balance = cekBalance(usahaId);
	cek('balance setelah transaksi Desember', balance.balance === true, balance);
	cek('12 jurnal (9 + 2 duplikat + 1 idempoten)', balance.jumlah_jurnal === 12, balance.jumlah_jurnal);
}

// ---------------------------------------------------------------------------
bagian('koreksi = pembalik + entri baru');
{
	const koreksi = await jalankan(koreksiTransaksiTool(OWNER), {
		nomor: nomor.bensin,
		jumlah: 250_000,
		alasan: 'nominal salah',
	});
	cek('koreksi berhasil', koreksi.output.ok === true, koreksi.output);
	cek('nominal lama tetap 150000', dekat(koreksi.output.lama?.jumlah, 150_000), koreksi.output.lama);
	cek('nominal baru 250000', dekat(koreksi.output.baru?.jumlah, 250_000), koreksi.output.baru);
	cek('pembalik berawalan B', /^B-2026-\d{6}$/.test(koreksi.output.pembalik?.nomor), koreksi.output.pembalik);
	cek('entri baru berawalan K', /^K-2026-\d{6}$/.test(koreksi.output.baru?.nomor), koreksi.output.baru);

	const balance = cekBalance(usahaId);
	cek('balance setelah koreksi', balance.balance === true, balance);
	cek('14 jurnal setelah koreksi', balance.jumlah_jurnal === 14, balance.jumlah_jurnal);

	const asli = koneksiBuku()
		.prepare(
			`SELECT b.debit, b.kredit, a.kode FROM jurnal_baris b
			 JOIN akun a ON a.id = b.akun_id
			 JOIN jurnal j ON j.id = b.jurnal_id
			 WHERE j.nomor = ? ORDER BY b.id ASC`,
		)
		.all(nomor.bensin);
	cek(
		'baris jurnal asli tidak berubah',
		asli.some((b) => b.kode === '1101' && b.kredit === 150_000) &&
			asli.some((b) => b.kode === '6107' && b.debit === 150_000),
		asli,
	);

	const cari = await jalankan(cariTransaksiTool(OWNER), { teks: 'Bensin', batas: 10 });
	const lama = cari.output.transaksi.find((t) => t.nomor === nomor.bensin);
	cek('transaksi lama menunjuk pembalik', /^B-2026-\d{6}$/.test(lama?.dibalik_oleh ?? ''), lama);
	cek('transaksi lama menunjuk koreksi', /^K-2026-\d{6}$/.test(lama?.dikoreksi_oleh ?? ''), lama);

	const ulang = await jalankan(koreksiTransaksiTool(OWNER), {
		nomor: nomor.bensin,
		jumlah: 300_000,
	});
	cek('koreksi dua kali ditolak', ulang.output.ok === false && ulang.output.kode === 'sudah_dikoreksi', ulang.output);

	const tanpaUbah = await jalankan(koreksiTransaksiTool(OWNER), { nomor: nomor.atk });
	cek('koreksi tanpa perubahan ditolak', tanpaUbah.output.ok === false && tanpaUbah.output.kode === 'tanpa_perubahan', tanpaUbah.output);
}

// ---------------------------------------------------------------------------
bagian('laporan setelah koreksi');
{
	const saldo = await jalankan(saldoKasTool(OWNER), { tanggal: '2026-12-31' });
	cek('saldo sekarang total', dekat(saldo.output.total, 8_350_000), saldo.output.total);
	cek('saldo Kas sekarang', dekat(saldo.output.per_akun.find((a) => a.kode === '1101')?.saldo, 5_600_000), saldo.output.per_akun);

	const harian = await jalankan(rekapHarianTool(OWNER), { tanggal: TGL });
	cek('rekap masuk setelah koreksi', dekat(harian.output.masuk, 5_900_000), harian.output.masuk);
	cek('rekap keluar setelah koreksi', dekat(harian.output.keluar, 2_400_000), harian.output.keluar);
	cek('rekap sisa setelah koreksi', dekat(harian.output.sisa, 8_500_000), harian.output.sisa);
	cek('rekap 10 transaksi setelah koreksi', harian.output.jumlah_transaksi === 10, harian.output.jumlah_transaksi);
	cek('pengeluaran terbesar tetap Gaji', harian.output.pengeluaran_terbesar?.nama === 'Beban Gaji', harian.output.pengeluaran_terbesar);

	const periode = await jalankan(rekapPeriodeTool(OWNER), {
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('rekap periode masuk setelah koreksi', dekat(periode.output.masuk, 10_900_000), periode.output.masuk);
	cek('rekap periode keluar setelah koreksi', dekat(periode.output.keluar, 2_400_000), periode.output.keluar);
	cek('rekap periode neto', dekat(periode.output.neto, 8_500_000), periode.output.neto);
	cek('rekap periode transaksi 11', periode.output.jumlah_transaksi === 11, periode.output.jumlah_transaksi);

	const lr = await jalankan(labaRugiTool(OWNER), {
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('laba rugi beban setelah koreksi', dekat(lr.output.beban, 1_950_000), lr.output.beban);
	cek('laba bersih setelah koreksi', dekat(lr.output.laba_bersih, 3_500_000), lr.output.laba_bersih);
	cek(
		'rincian Transport setelah koreksi',
		dekat(lr.output.beban_akun.find((a) => a.nama === 'Beban Transport')?.jumlah, 250_000),
		lr.output.beban_akun,
	);

	const nr = await jalankan(neracaTool(OWNER), { tanggal: TGL });
	cek('neraca total aset setelah koreksi', dekat(nr.output.total_aset, 8_500_000), nr.output.total_aset);
	cek('neraca laba berjalan setelah koreksi', dekat(nr.output.laba_berjalan, 3_500_000), nr.output.laba_berjalan);
	cek('neraca tetap balance', nr.output.balance === true && nr.output.selisih === 0, nr.output);

	const ar = await jalankan(arusKasTool(OWNER), {
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('arus kas operasi setelah koreksi', dekat(ar.output.operasi.neto, 3_500_000), ar.output.operasi);
	cek('arus kas masuk bruto', dekat(ar.output.masuk, 10_900_000), ar.output.masuk);
	cek('arus kas keluar bruto', dekat(ar.output.keluar, 2_400_000), ar.output.keluar);
	cek('arus kas saldo akhir', dekat(ar.output.saldo_akhir, 8_500_000), ar.output.saldo_akhir);
}

// ---------------------------------------------------------------------------
bagian('arus kas investasi');
{
	const alat = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'keluar',
		jumlah: 200_000,
		kategori: 'peralatan',
		tanggal: '2026-12-22',
		keterangan: 'Beli peralatan uji',
	});
	cek('pembelian peralatan tercatat', alat.output.ok === true, alat.output);

	const arDes = await jalankan(arusKasTool(OWNER), {
		dari: '2026-12-01',
		sampai: '2026-12-31',
	});
	cek('arus kas Desember investasi', dekat(arDes.output.investasi.neto, -200_000), arDes.output.investasi);
	cek('arus kas Desember operasi', dekat(arDes.output.operasi.neto, -150_000), arDes.output.operasi);
	cek('arus kas Desember saldo akhir', dekat(arDes.output.saldo_akhir, 8_150_000), arDes.output.saldo_akhir);
}

// ---------------------------------------------------------------------------
bagian('trigger append-only');
{
	const k = koneksiBuku();
	const baris = k.prepare('SELECT b.id, b.jurnal_id FROM jurnal_baris b ORDER BY b.id LIMIT 1').get();
	const audit = k.prepare('SELECT id FROM audit ORDER BY id LIMIT 1').get();
	let tolakUbah = false;
	try {
		k.prepare('UPDATE jurnal_baris SET debit = debit + 1 WHERE id = ?').run(baris.id);
	} catch {
		tolakUbah = true;
	}
	cek('baris jurnal tidak bisa diubah', tolakUbah);

	let tolakHapusBaris = false;
	try {
		k.prepare('DELETE FROM jurnal_baris WHERE id = ?').run(baris.id);
	} catch {
		tolakHapusBaris = true;
	}
	cek('baris jurnal tidak bisa dihapus', tolakHapusBaris);

	let tolakHapusJurnal = false;
	try {
		k.prepare('DELETE FROM jurnal WHERE id = ?').run(baris.jurnal_id);
	} catch {
		tolakHapusJurnal = true;
	}
	cek('jurnal tidak bisa dihapus', tolakHapusJurnal);

	let tolakAudit = false;
	try {
		k.prepare("UPDATE audit SET aksi = 'diubah' WHERE id = ?").run(audit.id);
	} catch {
		tolakAudit = true;
	}
	cek('audit tidak bisa diubah', tolakAudit);
	cek('balance tetap utuh setelah percobaan', cekBalance(usahaId).balance === true);
}

// ---------------------------------------------------------------------------
bagian('periode tutup/buka');
{
	const tutup = tutupPeriode(usahaId, '2026-11', OWNER, 'uji tutup buku');
	cek('periode November tertutup', tutup.periode.status === 'tertutup' && statusPeriode(usahaId, '2026-11') === 'tertutup', tutup.periode);

	const ditolak = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'keluar',
		jumlah: 1000,
		kategori: 'transport',
		tanggal: '2026-11-20',
	});
	cek('entri di periode tertutup ditolak', ditolak.output.ok === false && ditolak.output.kode === 'periode_tertutup', ditolak.output);

	let alasanWajib = false;
	try {
		bukaPeriode(usahaId, '2026-11', OWNER, '  ');
	} catch (error) {
		alasanWajib = error?.kode === 'alasan_wajib';
	}
	cek('buka periode wajib alasan', alasanWajib);

	const buka = bukaPeriode(usahaId, '2026-11', OWNER, 'koreksi uji');
	cek('periode November terbuka lagi', buka.periode.status === 'terbuka' && statusPeriode(usahaId, '2026-11') === 'terbuka', buka.periode);

	const setelahBuka = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'keluar',
		jumlah: 1000,
		kategori: 'lain-lain',
		tanggal: '2026-11-20',
		keterangan: 'Uji setelah buka',
	});
	cek('entri setelah buka diterima', setelahBuka.output.ok === true, setelahBuka.output);

	const aksi = koneksiBuku()
		.prepare("SELECT aksi FROM audit WHERE usaha_id = ? AND aksi LIKE 'periode:%' ORDER BY id")
		.all(usahaId)
		.map((r) => r.aksi);
	cek('audit mencatat tutup dan buka', aksi.includes('periode:tutup') && aksi.includes('periode:buka'), aksi);
	cek('balance setelah buka', cekBalance(usahaId).balance === true);
}

// ---------------------------------------------------------------------------
bagian('ringkas');
console.log(`Tanggal WIB sekarang: ${tanggalWib()}`);
console.log(`Jurnal di buku uji: ${cekBalance(usahaId).jumlah_jurnal}`);
console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);

// Koneksi SQLite masih terbuka; tutup dulu supaya file uji bisa dihapus di
// Windows. Ini database sementara, penghapusan bersifat best-effort.
tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-buku.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-buku.db${akhiran}`);
	}
}

process.exit(gagal === 0 ? 0 : 1);
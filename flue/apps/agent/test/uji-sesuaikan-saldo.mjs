// Uji tool sesuaikan_saldo (R1) dan saran temuan saldo_negatif (R2).
// Jalankan dari sandbox/: node test/uji-sesuaikan-saldo.mjs
//
// Tanggal uji dihitung relatif terhadap hari ini supaya saldo awal (yang
// dicatat hari ini oleh atur_usaha) selalu berada SEBELUM tanggal penyesuaian.
// Semua pemeriksaan saldo memakai SELISIH (sebelum -> sesudah), bukan angka
// mutlak, supaya tidak bergantung pada transaksi lain di buku uji.
//
// Yang dibuktikan:
//   - selisih + sebab modal      -> Kas naik, Modal naik, neraca balance
//   - selisih - sebab beban      -> Kas turun, Beban Lain-lain naik, neraca balance
//   - selisih + sebab pendapatan -> Pendapatan Lain-lain naik
//   - selisih - sebab prive      -> Prive naik
//   - selisih nol                -> ditolak
//   - arah dan sebab tidak cocok -> ditolak
//   - periode tertutup           -> ditolak
//   - peran admin                -> ditolak
//   - laporan bulan sebelumnya tidak berubah
//   - pagar penerima jadwalkan_laporan (G2)

import { mkdirSync, rmSync } from 'node:fs';

process.env.BUKU_DB = 'data/uji-sesuaikan.db';
process.env.BUKU_ENABLED = 'true';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-sesuaikan.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { tutupBukuDb } = await import('../src/buku/db.ts');
const { saldoAkun, neraca, rekapPeriode } = await import('../src/buku/laporan.ts');
const { aturUsahaTool, catatTransaksiTool } = await import('../src/tools/buku.ts');
const {
	sesuaikanSaldoTool,
	tambahPenggunaTool,
	tutupBukuTool,
	jadwalkanLaporanTool,
	periksaBukuTool,
} = await import('../src/tools/buku-admin.ts');

const OWNER = '628111222333@s.whatsapp.net';
const ADMIN = '628111222444@s.whatsapp.net';

let lulus = 0;
let gagal = 0;
function cek(nama, syarat, rincian) {
	if (syarat) lulus += 1;
	else gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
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

const saldoKode = (kode, sampai) =>
	Number(saldoAkun(usahaId, { sampai }).find((a) => a.kode === kode)?.saldo ?? 0);

// Tanggal relatif: hari(n) = hari ini + n hari, format YYYY-MM-DD.
function hari(n) {
	const d = new Date();
	d.setDate(d.getDate() + n);
	const p = (x) => String(x).padStart(2, '0');
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Bulan (YYYY-MM) dari n hari ke belakang yang DIJAMIN berbeda dari bulan ini.
// Dipakai untuk uji "periode tertutup" supaya tidak ikut menutup bulan berjalan.
function hariBulan(n) {
	const d = new Date();
	d.setDate(d.getDate() + n);
	const p = (x) => String(x).padStart(2, '0');
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}`;
}

// ---------------------------------------------------------------------------
const setup = await jalankan(aturUsahaTool(OWNER), {
	nama: 'Warung Sesuai',
	jenis_usaha: 'dagang',
	saldo_awal: 1_000_000,
});
cek('usaha dibuat dengan saldo awal', setup.output.ok === true, setup.output.usaha_id);
const usahaId = setup.output.usaha_id;

await jalankan(tambahPenggunaTool(OWNER), { nomor: '08111222444', peran: 'admin' });

const akhir = hari(40);
cek('kas awal 1.000.000', saldoKode('1101', akhir) === 1_000_000, saldoKode('1101', akhir));
cek('modal awal 1.000.000', saldoKode('3101', akhir) === 1_000_000, saldoKode('3101', akhir));

// Rekap bulan lalu dicatat SEBELUM penyesuaian, untuk dibandingkan nanti.
// Bulan sumber diambil dari 40 hari ke belakang, BUKAN 10 hari: pada tanggal
// 1-10, "10 hari lalu" masih jatuh di bulan yang sama, sehingga bulan yang
// "ditutup" ikut memuat transaksi uji lain dan pemeriksaannya gagal.
const bulanLalu = hariBulan(-40);
await jalankan(catatTransaksiTool(OWNER), {
	jenis: 'masuk',
	jumlah: 300_000,
	kategori: 'Penjualan',
	tanggal: `${bulanLalu}-10`,
	keterangan: 'penjualan bulan lalu',
});
const rekapLaluSebelum = rekapPeriode(usahaId, `${bulanLalu}-01`, `${bulanLalu}-28`);
cek('bulan lalu punya angka', rekapLaluSebelum.masuk > 0, rekapLaluSebelum.masuk);

// ---------------------------------------------------------------------------
// 1. Selisih positif sebab modal: uang fisik lebih banyak dari catatan.
const t1 = hari(2);
const kasSebelum1 = saldoKode('1101', t1);
const modalSebelum1 = saldoKode('3101', t1);
const naik = await jalankan(sesuaikanSaldoTool(OWNER), {
	jumlah_sebenarnya: kasSebelum1 + 500_000,
	sebab: 'modal',
	tanggal: t1,
	catatan: 'uang pribadi dipakai beli stok',
});
cek('penyesuaian modal diterima', naik.output.ok === true, naik.output.kode ?? naik.output.alasan);
cek('selisih dilaporkan 500.000', naik.output.selisih === 500_000, naik.output.selisih);
cek('nomor jurnal dikembalikan', typeof naik.output.nomor === 'string', naik.output.nomor);
cek(
	'teks menyebut laporan lama tidak berubah',
	/tidak berubah/i.test(String(naik.output.teks)),
	naik.output.teks,
);
cek('kas bertambah 500.000', saldoKode('1101', t1) - kasSebelum1 === 500_000, saldoKode('1101', t1));
cek('modal bertambah 500.000', saldoKode('3101', t1) - modalSebelum1 === 500_000);
cek('neraca balance setelah modal', neraca(usahaId, t1).balance === true);

// ---------------------------------------------------------------------------
// 2. Selisih negatif sebab beban: pengeluaran yang belum tercatat.
const t2 = hari(3);
const kasSebelum2 = saldoKode('1101', t2);
const bebanSebelum2 = saldoKode('6199', t2);
const turun = await jalankan(sesuaikanSaldoTool(OWNER), {
	jumlah_sebenarnya: kasSebelum2 - 100_000,
	sebab: 'beban',
	tanggal: t2,
});
cek('penyesuaian beban diterima', turun.output.ok === true, turun.output.kode ?? turun.output.alasan);
cek('selisih -100.000', turun.output.selisih === -100_000, turun.output.selisih);
cek('kas turun 100.000', kasSebelum2 - saldoKode('1101', t2) === 100_000);
cek('beban lain-lain naik 100.000', saldoKode('6199', t2) - bebanSebelum2 === 100_000);
cek('neraca balance setelah beban', neraca(usahaId, t2).balance === true);

// ---------------------------------------------------------------------------
// 3. Selisih positif sebab pendapatan: penjualan belum tercatat.
const t3 = hari(4);
const kasSebelum3 = saldoKode('1101', t3);
const pendapatanSebelum3 = saldoKode('4103', t3);
const jual = await jalankan(sesuaikanSaldoTool(OWNER), {
	jumlah_sebenarnya: kasSebelum3 + 200_000,
	sebab: 'pendapatan',
	tanggal: t3,
});
cek('penyesuaian pendapatan diterima', jual.output.ok === true, jual.output.kode ?? jual.output.alasan);
cek('pendapatan lain-lain naik 200.000', saldoKode('4103', t3) - pendapatanSebelum3 === 200_000);
cek('kas naik 200.000', saldoKode('1101', t3) - kasSebelum3 === 200_000);

// ---------------------------------------------------------------------------
// 4. Selisih negatif sebab prive: pemilik mengambil uang.
const t4 = hari(5);
const kasSebelum4 = saldoKode('1101', t4);
const priveSebelum4 = saldoKode('3102', t4);
const prive = await jalankan(sesuaikanSaldoTool(OWNER), {
	jumlah_sebenarnya: kasSebelum4 - 300_000,
	sebab: 'prive',
	tanggal: t4,
});
cek('penyesuaian prive diterima', prive.output.ok === true, prive.output.kode ?? prive.output.alasan);
cek('prive naik 300.000', saldoKode('3102', t4) - priveSebelum4 === 300_000);
cek('kas turun 300.000', kasSebelum4 - saldoKode('1101', t4) === 300_000);

// ---------------------------------------------------------------------------
// 5. Selisih nol ditolak.
const t5 = hari(6);
const nol = await jalankan(sesuaikanSaldoTool(OWNER), {
	jumlah_sebenarnya: saldoKode('1101', t5),
	sebab: 'modal',
	tanggal: t5,
});
cek('selisih nol ditolak', nol.output.ok === false && nol.output.kode === 'selisih_nol', nol.output.kode);

// ---------------------------------------------------------------------------
// 6. Arah dan sebab tidak cocok ditolak (saldo naik tapi sebab beban).
const cocok = await jalankan(sesuaikanSaldoTool(OWNER), {
	jumlah_sebenarnya: saldoKode('1101', t5) + 100_000,
	sebab: 'beban',
	tanggal: t5,
});
cek(
	'arah naik dengan sebab beban ditolak',
	cocok.output.ok === false && cocok.output.kode === 'sebab_tidak_cocok',
	cocok.output.kode,
);

// ---------------------------------------------------------------------------
// 7. Periode tertutup ditolak. Arah sebab harus cocok dulu supaya yang
// diuji benar-benar gerbang periode, bukan gerbang sebab.
await jalankan(tutupBukuTool(OWNER), { bulan: bulanLalu, alasan: 'uji periode tertutup' });
const tutup = await jalankan(sesuaikanSaldoTool(OWNER), {
	jumlah_sebenarnya: 900_000,
	sebab: 'modal',
	tanggal: `${bulanLalu}-15`,
});
cek(
	'periode tertutup ditolak',
	tutup.output.ok === false && tutup.output.kode === 'periode_tertutup',
	tutup.output.kode,
);

// ---------------------------------------------------------------------------
// 8. Peran admin ditolak.
const admin = await jalankan(sesuaikanSaldoTool(ADMIN), {
	jumlah_sebenarnya: 5_000_000,
	sebab: 'modal',
	tanggal: t5,
});
cek('peran admin ditolak', admin.output.ok === false && admin.output.kode === 'tidak_berhak', admin.output.kode);

// ---------------------------------------------------------------------------
// 9. Laporan bulan sebelumnya tidak berubah.
const rekapLaluSesudah = rekapPeriode(usahaId, `${bulanLalu}-01`, `${bulanLalu}-28`);
cek(
	'rekap bulan lalu tidak berubah',
	rekapLaluSebelum.masuk === rekapLaluSesudah.masuk &&
		rekapLaluSebelum.keluar === rekapLaluSesudah.keluar &&
		rekapLaluSebelum.neto === rekapLaluSesudah.neto,
	{ sebelum: rekapLaluSebelum.neto, sesudah: rekapLaluSesudah.neto },
);

// ---------------------------------------------------------------------------
// 10. R2: temuan saldo_negatif membawa saran yang mengarah ke sesuaikan_saldo.
// Buku ini tidak minus, jadi temuan minus dibuktikan di uji-periksa-buku; di
// sini cukup memastikan saran ada saat minus benar-benar terjadi.
await jalankan(catatTransaksiTool(OWNER), {
	jenis: 'keluar',
	jumlah: saldoKode('1101', t5) + 50_000,
	kategori: 'Beban Lain-lain',
	tanggal: t5,
	keterangan: 'sengaja membuat kas minus',
	izinkan_saldo_minus: true,
});
cek('kas sekarang minus', saldoKode('1101', t5) < 0, saldoKode('1101', t5));
const periksa = await jalankan(periksaBukuTool(OWNER), { tanggal: t5 });
const temuanMinus = periksa.output.temuan.find((t) => t.kode === 'saldo_negatif');
cek('temuan saldo_negatif muncul setelah kas dikosongkan', Boolean(temuanMinus), periksa.output.temuan.map((t) => t.kode));
cek(
	'saran temuan minus menyebut sesuaikan_saldo',
	/sesuaikan_saldo/i.test(String(temuanMinus?.saran ?? '')),
	temuanMinus?.saran,
);

// ---------------------------------------------------------------------------
// 11. G2: pagar penerima jadwalkan_laporan.
await jalankan(tambahPenggunaTool(OWNER), { nomor: '08111222555', peran: 'karyawan' });

const keKaryawan = await jalankan(jadwalkanLaporanTool(OWNER), {
	jenis: 'pengingat_absensi',
	penerima: '08111222555',
});
cek(
	'pengingat_absensi ke karyawan ditolak',
	keKaryawan.output.ok === false && keKaryawan.output.kode === 'penerima_tidak_berhak',
	keKaryawan.output.kode,
);
cek(
	'penolakan menyebut data karyawan',
	/karyawan/i.test(String(keKaryawan.output.alasan ?? '')),
	keKaryawan.output.alasan,
);

const keAdmin = await jalankan(jadwalkanLaporanTool(OWNER), {
	jenis: 'rekap_harian',
	penerima: '08111222444',
});
cek('rekap_harian ke admin diterima', keAdmin.output.ok === true, keAdmin.output.kode);

const kePemilik = await jalankan(jadwalkanLaporanTool(OWNER), { jenis: 'rekap_harian' });
cek('penerima kosong (pemilik) diterima', kePemilik.output.ok === true, kePemilik.output.kode);

// ---------------------------------------------------------------------------
console.log(`\n${lulus} cek lulus, ${gagal} gagal`);

tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-sesuaikan.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-sesuaikan.db${akhiran}`);
	}
}

process.exit(gagal === 0 ? 0 : 1);

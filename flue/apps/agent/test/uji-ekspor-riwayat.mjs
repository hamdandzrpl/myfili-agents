// Uji tabel "Seluruh Transaksi" pada berkas ekspor.
// Jalankan dari sandbox/: node test/uji-ekspor-riwayat.mjs
//
// Latar belakang (kejadian nyata 2026-12-14): user meminta "kirim rekap hari
// ini dalam excel", menerima XLSX berisi tiga baris, lalu panik menyangka
// seluruh data pembukuan hilang. Penyebabnya: `rekap_harian` memang hanya
// memuat transaksi hari itu, dan `rekap_periode` bahkan tidak memuat daftar
// transaksi sama sekali (hanya jumlah per akun).
//
// Perbaikan yang diuji di sini:
//   1. XLSX/CSV/ZIP selalu memuat tabel "Seluruh Transaksi" (semua catatan).
//   2. PDF/PNG tetap ringkas (tidak membengkak jadi puluhan halaman).
//   3. Jenis ekspor `riwayat` memuat seluruh transaksi tanpa ringkasan periode.
//   4. Kalau baris melebihi batas, berkas MENGATAKAN dipotong, tidak diam-diam.

import { existsSync, mkdirSync, rmSync } from 'node:fs';

process.env.BUKU_DB = 'data/uji-ekspor-riwayat.db';
process.env.BUKU_ENABLED = 'true';
process.env.MEMORI_DB = 'data/uji-ekspor-riwayat-agent.db';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-ekspor-riwayat.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
	rmSync(`data/uji-ekspor-riwayat-agent.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}
rmSync('data/ekspor', { recursive: true, force: true });

const { closeMemori } = await import('../src/memori.ts');
const { tutupBukuDb } = await import('../src/buku/db.ts');
const { aturUsahaTool, catatTransaksiTool, eksporLaporanTool } = await import('../src/tools/buku.ts');
const { buatEkspor } = await import('../src/buku/ekspor/laporan.ts');
const { riwayatTransaksi } = await import('../src/buku/laporan.ts');
const { tabelRiwayatPenuh, dokumenRiwayat } = await import('../src/buku/dokumen.ts');

const OWNER = '628111222333@s.whatsapp.net';

let gagal = 0;
function cek(nama, syarat, rincian) {
	const tanda = syarat ? 'LULUS' : 'GAGAL';
	if (!syarat) gagal += 1;
	console.log(`${tanda}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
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

// ---------------------------------------------------------------------------
console.log('\n== siapkan buku dengan transaksi lintas bulan ==');

const setup = await jalankan(aturUsahaTool(OWNER), {
	nama: 'Toko Riwayat',
	saldo_awal: 5_000_000,
});
cek('buku dibuat', setup.output.ok === true, setup.output.nama);

// Tiga transaksi di bulan lalu, dua di bulan ini: rekap harian hanya akan
// memuat satu hari, tetapi riwayat harus memuat semuanya.
const transaksi = [
	{ tanggal: '2026-10-05', keterangan: 'jual bulan lalu', jenis: 'masuk', jumlah: 1_000_000, kategori: 'penjualan' },
	{ tanggal: '2026-10-20', keterangan: 'beli stok bulan lalu', jenis: 'keluar', jumlah: 400_000, kategori: 'pembelian' },
	{ tanggal: '2026-11-02', keterangan: 'jual awal november', jenis: 'masuk', jumlah: 750_000, kategori: 'penjualan' },
	{ tanggal: '2026-11-15', keterangan: 'beli bensin', jenis: 'keluar', jumlah: 50_000, kategori: 'transport' },
	{ tanggal: '2026-11-15', keterangan: 'jual hari ini', jenis: 'masuk', jumlah: 350_000, kategori: 'penjualan' },
];
for (const t of transaksi) {
	const h = await jalankan(catatTransaksiTool(OWNER), t);
	cek(`tercatat: ${t.keterangan}`, h.output.ok === true, h.output.kode ?? h.output.teks?.slice(0, 60));
}

const usahaId = setup.output.usaha_id;

// Saldo awal ikut tercatat sebagai satu jurnal bertanggal hari ini, jadi total
// baris = 5 transaksi uji + 1 saldo awal. Uji menghitungnya secara eksplisit
// supaya tidak pecah saat tanggal uji bergeser.
const JUMLAH_SALDO_AWAL = 1;
const JUMLAH_HARAP = transaksi.length + JUMLAH_SALDO_AWAL;

// ---------------------------------------------------------------------------
console.log('\n== riwayatTransaksi memuat semua, bukan satu periode ==');

const riwayat = riwayatTransaksi(usahaId);
cek(`jumlah transaksi = ${JUMLAH_HARAP} (5 uji + saldo awal)`, riwayat.jumlah === JUMLAH_HARAP, riwayat.jumlah);
cek('semua baris dikembalikan', riwayat.transaksi.length === JUMLAH_HARAP, riwayat.transaksi.length);
cek('tidak dipotong', riwayat.dipotong === false, riwayat.dipotong);
cek('rentang dari tanggal paling awal', riwayat.dari === '2026-10-05', riwayat.dari);
cek(
	'memuat transaksi bulan lalu',
	riwayat.transaksi.some((t) => t.tanggal === '2026-10-05'),
	riwayat.transaksi.map((t) => t.tanggal),
);
cek(
	'semua transaksi uji hadir',
	transaksi.every((t) =>
		riwayat.transaksi.some((r) => r.tanggal === t.tanggal && r.keterangan === t.keterangan),
	),
	riwayat.transaksi.map((r) => `${r.tanggal} ${r.keterangan}`),
);

// ---------------------------------------------------------------------------
console.log('\n== tabel dokumen menyebut nama dan status ==');

const tabel = tabelRiwayatPenuh('Toko Riwayat', riwayat);
cek('judul tabel menyebut usaha', /Seluruh Transaksi/.test(tabel.judul), tabel.judul);
cek('kolom lengkap (8)', tabel.kolom.length === 8, tabel.kolom.map((k) => k.label));
cek('baris sesuai jumlah transaksi', tabel.baris.length === JUMLAH_HARAP, tabel.baris.length);
cek('tidak ada catatan "dipotong" saat utuh', tabel.catatan === undefined, tabel.catatan);

const dokRiwayat = dokumenRiwayat('Toko Riwayat', riwayat);
cek('dokumen riwayat berjudul benar', dokRiwayat.judul === 'Seluruh Transaksi', dokRiwayat.judul);
cek('dokumen riwayat memuat 1 tabel', dokRiwayat.tabel.length === 1, dokRiwayat.tabel.length);
cek(
	'nama berkas memakai Riwayat-Transaksi',
	/^Riwayat-Transaksi_/.test(dokRiwayat.namaBerkas),
	dokRiwayat.namaBerkas,
);

// ---------------------------------------------------------------------------
console.log('\n== XLSX/CSV/ZIP ikut memuat seluruh transaksi ==');

for (const format of ['xlsx', 'csv', 'zip']) {
	const hasil = await buatEkspor({
		usaha: { id: usahaId, nama: 'Toko Riwayat' },
		jenis: 'rekap_harian',
		format,
		dari: '2026-11-15',
		sampai: '2026-11-15',
		tanggal: '2026-11-15',
	});
	cek(`${format}: berkas terbentuk`, existsSync(hasil.berkas.berkas), hasil.berkas.nama);
	const judulTabel = hasil.dokumen.tabel.map((t) => t.judul);
	cek(
		`${format}: ada tabel seluruh transaksi`,
		judulTabel.some((j) => /Seluruh Transaksi/.test(j)),
		judulTabel,
	);
	const penuh = hasil.dokumen.tabel.find((t) => /Seluruh Transaksi/.test(t.judul));
	cek(`${format}: tabel berisi semua transaksi (bukan 1 hari)`, penuh?.baris.length === JUMLAH_HARAP, penuh?.baris.length);
	cek(
		`${format}: ada catatan penjelas berisi seluruh catatan`,
		hasil.dokumen.catatan.some((c) => /seluruh catatan buku/i.test(c)),
		hasil.dokumen.catatan,
	);
	cek(
		`${format}: judul dokumen "Rekap Pembukuan" (bukan Rekap Harian)`,
		hasil.dokumen.judul === 'Rekap Pembukuan',
		hasil.dokumen.judul,
	);
	cek(
		`${format}: nama berkas tidak menyebut harian/periode`,
		/^Rekap_/.test(hasil.dokumen.namaBerkas),
		hasil.dokumen.namaBerkas,
	);
	cek(
		`${format}: ringkasan periode asli tetap ada di atas tabel`,
		hasil.dokumen.catatan.some((c) => /Ringkasan di atas adalah Rekap Harian/i.test(c)),
		hasil.dokumen.catatan,
	);
}

// ---------------------------------------------------------------------------
console.log('\n== PDF/PNG tetap ringkas ==');

for (const format of ['pdf', 'png']) {
	const hasil = await buatEkspor({
		usaha: { id: usahaId, nama: 'Toko Riwayat' },
		jenis: 'rekap_harian',
		format,
		dari: '2026-11-15',
		sampai: '2026-11-15',
		tanggal: '2026-11-15',
	});
	const judulTabel = hasil.dokumen.tabel.map((t) => t.judul);
	cek(
		`${format}: tidak membawa tabel seluruh transaksi`,
		!judulTabel.some((j) => /Seluruh Transaksi/.test(j)),
		judulTabel,
	);
	cek(`${format}: berkas tetap terbentuk`, existsSync(hasil.berkas.berkas), hasil.berkas.nama);
}

// ---------------------------------------------------------------------------
console.log('\n== jenis ekspor "riwayat" lewat tool ==');

const lewatTool = await jalankan(eksporLaporanTool(OWNER), { jenis: 'riwayat', format: 'xlsx' });
cek('tool menerima jenis riwayat', lewatTool.output.ok === true, lewatTool.output.kode ?? lewatTool.output.nama_berkas);
cek(
	'nama berkas Riwayat-Transaksi',
	/^Riwayat-Transaksi_/.test(lewatTool.output.nama_berkas ?? ''),
	lewatTool.output.nama_berkas,
);
cek(
	'ringkasan menyebut jumlah transaksi',
	(lewatTool.output.ringkasan ?? []).some((r) => /Jumlah transaksi/.test(r.label)),
	lewatTool.output.ringkasan,
);

// ---------------------------------------------------------------------------
console.log('\n== batas baris: dipotong tapi diberitahu ==');

const dibatasi = riwayatTransaksi(usahaId, 3);
cek(`jumlah total tetap ${JUMLAH_HARAP}`, dibatasi.jumlah === JUMLAH_HARAP, dibatasi.jumlah);
cek('baris dikembalikan 3', dibatasi.transaksi.length === 3, dibatasi.transaksi.length);
cek('ditandai dipotong', dibatasi.dipotong === true, dibatasi.dipotong);

const tabelDibatasi = tabelRiwayatPenuh('Toko Riwayat', dibatasi);
cek(
	`catatan menyebut dipotong dan jumlahnya (3 dari ${JUMLAH_HARAP})`,
	new RegExp(`Ditampilkan 3 dari ${JUMLAH_HARAP}`).test(tabelDibatasi.catatan ?? ''),
	tabelDibatasi.catatan,
);

// ---------------------------------------------------------------------------
console.log('\n== ringkas ==');
console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);

closeMemori();
tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-ekspor-riwayat.db${akhiran}`, { force: true });
		rmSync(`data/uji-ekspor-riwayat-agent.db${akhiran}`, { force: true });
	} catch {
		console.warn('[uji] file sementara tidak bisa dihapus');
	}
}

process.exit(gagal === 0 ? 0 : 1);

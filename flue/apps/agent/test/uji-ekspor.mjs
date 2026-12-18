// Uji ekspor dan berkas keluar.
// Jalankan dari sandbox/: node test/uji-ekspor.mjs
//
// Yang dibuktikan:
// 1. XLSX/PDF/PNG/CSV/ZIP benar-benar terbentuk dan bisa dibuka.
// 2. Angka di semua format sama dengan angka laporan teks (sumber sama).
// 3. Berkas ditulis di bawah data/, nama aman, path traversal ditolak.
// 4. Antrean berkas: retry saat pengirim gagal, terkirim setelah pulih.
//
// Validasi format memakai Python (openpyxl + Pillow) yang tersedia di
// environment ini; kalau Python tidak ada, uji tetap jalan dengan pemeriksaan
// struktur dan dilaporkan sebagai DILEWATI.

import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

process.env.BUKU_DB = 'data/uji-ekspor.db';
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';
process.env.MEMORI_DB = 'data/uji-ekspor-agent.db';
// Retry setelah gagal tidak perlu ditunggu di uji ini: yang diuji adalah
// penandaan percobaan, pemulihan, dan kabar gagal permanen.
process.env.KIRIM_ULANG_JEDA_MS = '0';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-ekspor.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
	rmSync(`data/uji-ekspor-agent.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}
rmSync('data/ekspor', { recursive: true, force: true });

const { closeMemori, ambilOutbox, masukkanOutbox } = await import('../src/memori.ts');
const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const { aturUsahaTool, catatTransaksiTool, eksporLaporanTool, labaRugiTool, neracaTool, rekapHarianTool } = await import('../src/tools/buku.ts');
const { saldoAwalTool, transferKasTool } = await import('../src/tools/buku-admin.ts');
const { antreBerkas, pasangPengirim, pasangPengirimBerkas, prosesAntrean } = await import('../src/notifikasi.ts');
const {
	BATAS_DOKUMEN,
	BATAS_GAMBAR,
	namaBerkasAman,
	periksaBerkasKeluar,
	tulisEkspor,
	akarData,
} = await import('../src/buku/berkas.ts');
const { buatZip } = await import('../src/buku/ekspor/zip.ts');
const { renderCsv } = await import('../src/buku/ekspor/csv.ts');
const { dokumenRekapHarian, dokumenLabaRugi, dokumenDaftarJurnal, dokumenNeraca, dokumenArusKas, dokumenBukuBesar, dokumenRekapGaji } = await import('../src/buku/dokumen.ts');
const { renderPng } = await import('../src/buku/ekspor/png.ts');
const { renderXlsx } = await import('../src/buku/ekspor/xlsx.ts');
const { chartDonut, chartBar } = await import('../src/buku/ekspor/chart.ts');
const { renderPdf } = await import('../src/buku/ekspor/pdf.ts');
const { rekapHarian, labaRugi, daftarJurnal } = await import('../src/buku/laporan.ts');
const { angka, rupiah } = await import('../src/buku/format.ts');

const OWNER = '628111222333@s.whatsapp.net';
const TGL = '2026-11-15';

let gagal = 0;
let dilewati = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}

function lewati(nama, alasan) {
	dilewati += 1;
	console.log(`DILEWATI  ${nama} -> ${alasan}`);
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

// ---------------------------------------------------------------------------
// Python untuk validasi format.
//
// Sandbox menolak pipa stdio antar-proses, jadi skrip Python menulis hasilnya
// ke berkas JSON dan pengujian membaca berkas itu. Kalau Python tidak ada,
// uji tetap berjalan dengan pemeriksaan struktur dan dilaporkan DILEWATI.
// ---------------------------------------------------------------------------
const PYTHON = process.env.DSH_PYTHON?.trim() || 'python';
const SKRIP_PY = resolve('data', 'cek-python.py');
const HASIL_PY = resolve('data', 'hasil-python.json');

// Menjalankan potongan Python; hasilnya objek dari JSON yang ditulis skrip.
// Galat Python apa pun (termasuk import gagal) muncul sebagai { galat }.
function python(program) {	mkdirSync('data', { recursive: true });
	rmSync(HASIL_PY, { force: true });

	const badan = program
		.split('\n')
		.map((baris) => `    ${baris}`)
		.join('\n');
	const pembungkus = [
		'import json, traceback',
		`HASIL = ${JSON.stringify(HASIL_PY)}`,
		'def simpan(data):',
		'    with open(HASIL, "w", encoding="utf-8") as f:',
		'        json.dump(data, f)',
		'try:',
		badan,
		'except Exception:',
		'    simpan({"galat": traceback.format_exc()})',
	].join('\n');

	writeFileSync(SKRIP_PY, pembungkus, 'utf8');
	const hasil = spawnSync(PYTHON, [SKRIP_PY], { stdio: ['ignore', 'ignore', 'ignore'] });
	if (!existsSync(HASIL_PY)) {
		return { tersedia: false, galat: `python tidak menghasilkan output (status ${hasil.status ?? '?'})`, data: {} };
	}
	try {
		const data = JSON.parse(readFileSync(HASIL_PY, 'utf8'));
		return { tersedia: true, galat: data.galat, data };
	} catch {
		return { tersedia: false, galat: 'hasil python bukan JSON', data: {} };
	}
}

const pyProbe = python('import openpyxl\nfrom PIL import Image\nsimpan({"siap": True})');
const pySiap = pyProbe.tersedia && !pyProbe.galat;

// ---------------------------------------------------------------------------
bagian('data uji');
{
	const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Ekspor', jenis_usaha: 'dagang' });
	cek('usaha dibuat', setup.output.ok === true, setup.output.ok);

	const awal = await jalankan(saldoAwalTool(OWNER), {
		akun: [
			{ nama: 'Kas', jumlah: 4_000_000 },
			{ nama: 'Bank', jumlah: 6_000_000 },
		],
		tanggal: '2026-11-01',
	});
	cek('saldo awal balance', awal.output.ok === true, awal.output.modal);

	const daftar = [
		{ jenis: 'masuk', jumlah: 2_450_000, kategori: 'penjualan', keterangan: 'Penjualan pagi' },
		{ jenis: 'keluar', jumlah: 450_000, kategori: 'pembelian', keterangan: 'Kulakan bahan' },
		{ jenis: 'keluar', jumlah: 125_000, kategori: 'transport', keterangan: 'Bensin' },
		{ jenis: 'keluar', jumlah: 300_000, kategori: 'konsumsi', keterangan: 'Makan tim' },
		{ jenis: 'masuk', jumlah: 750_000, kategori: 'jasa', akun_kas: 'Bank', keterangan: 'Jasa desain' },
	];
	for (const item of daftar) {
		const hasil = await jalankan(catatTransaksiTool(OWNER), { ...item, tanggal: TGL });
		cek(`catat ${item.keterangan}`, hasil.output.ok === true, hasil.output.nomor);
	}

	const transfer = await jalankan(transferKasTool(OWNER), {
		dari: 'Bank',
		ke: 'Kas',
		jumlah: 1_000_000,
		tanggal: '2026-11-16',
		keterangan: 'Tarik tunai',
	});
	cek('transfer tercatat', transfer.output.ok === true, transfer.output.nomor);
}

const angkaSumber = {};
{
	const rekap = rekapHarian(1, TGL);
	const laba = labaRugi(1, '2026-11-01', '2026-11-30');
	angkaSumber.rekap = {
		masuk: rekap.masuk,
		keluar: rekap.keluar,
		sisa: rekap.sisa,
		jumlah: rekap.jumlah_transaksi,
		teks: rekap.teks,
	};
	angkaSumber.laba = {
		pendapatan: laba.pendapatan,
		beban: laba.beban,
		laba_bersih: laba.laba_bersih,
		teks: laba.teks,
	};
	// Rekap menghitung semua akun kas: penjualan 2.450.000 ke Kas dan jasa
	// 750.000 ke Bank, jadi masuk 3.200.000 dari 5 transaksi.
	cek('rekap sumber: masuk 3.200.000', angkaSumber.rekap.masuk === 3_200_000, angkaSumber.rekap.masuk);
	cek('rekap sumber: keluar 875.000', angkaSumber.rekap.keluar === 875_000, angkaSumber.rekap.keluar);
	cek('rekap sumber: 5 transaksi kas', angkaSumber.rekap.jumlah === 5, angkaSumber.rekap.jumlah);
	// Saldo kas akhir: Kas 4.000.000 + 2.450.000 - 450.000 - 125.000 - 300.000
	// + transfer masuk 1.000.000 = 6.575.000; Bank 6.000.000 + 750.000
	// - transfer keluar 1.000.000 = 5.750.000. Total 12.325.000.
	cek('rekap sumber: sisa cocok saldo kas', angkaSumber.rekap.sisa === 12_325_000, angkaSumber.rekap.sisa);
	cek('laba sumber dihitung', typeof angkaSumber.laba.laba_bersih === 'number', angkaSumber.laba.laba_bersih);
}

// ---------------------------------------------------------------------------
bagian('render langsung: dokumen -> XLSX/PDF/PNG/CSV');
const berkasUji = {};
{
	const dokRekap = dokumenRekapHarian('Toko Ekspor', rekapHarian(1, TGL));
	const xlsx = await renderXlsx(dokRekap);
	const pdf = await renderPdf(dokRekap);
	const png = await renderPng(dokRekap);
	const csv = renderCsv(dokRekap);

	berkasUji.xlsx = xlsx;
	berkasUji.pdf = pdf;
	berkasUji.png = png.buffer;
	berkasUji.csv = csv;

	cek('XLSX punya header ZIP', xlsx.subarray(0, 2).toString('hex') === '504b', xlsx.subarray(0, 2).toString('hex'));
	cek('XLSX berukuran wajar', xlsx.length > 3000, xlsx.length);
	cek('PDF diawali %PDF', pdf.subarray(0, 5).toString('ascii') === '%PDF-', pdf.subarray(0, 8).toString('ascii'));
	cek('PDF punya akhir EOF', pdf.subarray(-6).toString('ascii').includes('%%EOF'), pdf.subarray(-8).toString('ascii'));
	cek('PDF berukuran wajar', pdf.length > 1500, pdf.length);
	cek('PNG punya signature', png.buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', png.buffer.subarray(0, 8).toString('hex'));
	cek('PNG lebar 1080', png.lebar === 1080, png.lebar);
	cek('PNG SVG memuat angka masuk', png.svg.includes(angka(2_450_000)), 'angka masuk');
	cek('CSV diawali BOM', csv.subarray(0, 3).toString('hex') === 'efbbbf', csv.subarray(0, 3).toString('hex'));
	cek('CSV memakai titik koma', csv.toString('utf8').includes(';'), 'pemisah');
	cek('CSV memuat nominal mentah', csv.toString('utf8').includes('2450000'), 'angka');
}

// ---------------------------------------------------------------------------
bagian('validasi XLSX dengan openpyxl');
{
	if (!pySiap) {
		lewati('validasi XLSX', 'openpyxl/Pillow tidak tersedia di Python ini');
	} else {
		const jalur = resolve('data', 'ekspor', 'uji-rekap.xlsx');
		mkdirSync(resolve('data', 'ekspor'), { recursive: true });
		writeFileSync(jalur, berkasUji.xlsx);
		const hasil = python(`
import openpyxl
wb = openpyxl.load_workbook(${JSON.stringify(jalur)}, data_only=True)
isi = {}
for nama in wb.sheetnames:
    ws = wb[nama]
    baris = []
    for row in ws.iter_rows(values_only=True):
        baris.append([v for v in row])
    isi[nama] = baris
simpan({"sheet": isi, "nama": list(wb.sheetnames)})
`);
		cek('openpyxl membuka XLSX', hasil.tersedia && !hasil.galat, hasil.galat?.slice(0, 200));
		if (hasil.tersedia && !hasil.galat) {
			const sheet = hasil.data.sheet ?? {};
			const nama = hasil.data.nama ?? [];
			cek('XLSX punya sheet Ringkasan', nama.includes('Ringkasan'), nama);
			cek('XLSX punya sheet tabel Transaksi', nama.includes('Transaksi'), nama);
			const ringkasan = sheet.Ringkasan ?? [];
			const semua = ringkasan.flat().filter((v) => v !== null && v !== '');
			cek('ringkasan memuat judul', semua.includes('Rekap Harian'), semua.slice(0, 6));
			cek(
				'ringkasan memuat angka masuk sebagai angka',
				ringkasan.some((r) => Array.isArray(r) && r.includes(3_200_000)),
				ringkasan.filter((r) => Array.isArray(r) && r.includes(3_200_000)),
			);
			const transaksi = sheet.Transaksi ?? [];
			cek('sheet transaksi punya baris data', transaksi.length >= 5, transaksi.length);
			const header = transaksi[0] ?? [];
			cek('header transaksi benar', header.includes('Nomor') && header.includes('Nominal'), header);
			const nominal = transaksi.slice(1).map((r) => r[3]).filter((v) => typeof v === 'number');
			cek('nominal ditulis sebagai angka', nominal.length >= 4, nominal);
			cek('nominal cocok laporan', nominal.includes(2_450_000) && nominal.includes(125_000), nominal);
		}
	}
}

// ---------------------------------------------------------------------------
bagian('nama berkas: satu tanggal untuk rentang satu hari');
{
	const { periodeBerkas } = await import('../src/buku/dokumen.ts');
	cek('satu hari -> satu tanggal', periodeBerkas('daftar_jurnal', TGL, TGL) === TGL, periodeBerkas('daftar_jurnal', TGL, TGL));
	cek(
		'multi hari tetap dari_sampai',
		periodeBerkas('daftar_jurnal', '2026-11-01', '2026-11-15') === '2026-11-01_2026-11-15',
		periodeBerkas('daftar_jurnal', '2026-11-01', '2026-11-15'),
	);
	cek(
		'sebulan penuh tetap YYYY-MM',
		periodeBerkas('laba_rugi', '2026-11-01', '2026-11-30') === '2026-11',
		periodeBerkas('laba_rugi', '2026-11-01', '2026-11-30'),
	);
	cek('rekap_harian tetap tanggal', periodeBerkas('rekap_harian', TGL, TGL, TGL) === TGL);
	cek('neraca tetap tanggal', periodeBerkas('neraca', TGL, TGL, TGL) === TGL);

	const dok = dokumenDaftarJurnal('Toko Ekspor', {
		dari: TGL,
		sampai: TGL,
		jumlah: 0,
		jumlah_total: 0,
		jurnal: [],
		dipotong: false,
		teks: '',
	});
	cek(
		'nama berkas satu hari tanpa tanggal dobel',
		dok.namaBerkas === `Daftar-Jurnal_${TGL}_Toko-Ekspor`,
		dok.namaBerkas,
	);
}

// ---------------------------------------------------------------------------
bagian('chart PNG di XLSX');
{
	const dokLaba = dokumenLabaRugi('Toko Ekspor', labaRugi(1, '2026-11-01', '2026-11-30'));
	const dokRekap = dokumenRekapHarian('Toko Ekspor', rekapHarian(1, TGL));
	const xlsxLaba = await renderXlsx(dokLaba);
	const xlsxRekap = await renderXlsx(dokRekap);

	// XLSX adalah arsip ZIP: gambar tertanam sebagai media, dan rekap harian
	// tidak boleh punya satu pun.
	const jumlahGambar = (buf) => {
		const teks = buf.toString('latin1');
		return (teks.match(/xl\/media\/image\d+\.png/g) ?? []).length;
	};
	cek('XLSX laba_rugi memuat gambar', jumlahGambar(xlsxLaba) >= 1, jumlahGambar(xlsxLaba));
	cek('XLSX rekap_harian tanpa gambar', jumlahGambar(xlsxRekap) === 0, jumlahGambar(xlsxRekap));

	// Jenis lain yang punya chart, dan jenis yang tidak boleh punya chart.
	const { neraca, arusKas, bukuBesar } = await import('../src/buku/laporan.ts');
	const { cariAkun } = await import('../src/buku/akun.ts');
	const akunKas = cariAkun(1, 'Kas').akun;
	cek('akun Kas ditemukan untuk buku_besar', Boolean(akunKas), akunKas?.kode);
	const dokNeraca = dokumenNeraca('Toko Ekspor', neraca(1, TGL));
	const dokArus = dokumenArusKas('Toko Ekspor', arusKas(1, '2026-11-01', '2026-11-30'));
	const dokBukuBesar = dokumenBukuBesar('Toko Ekspor', bukuBesar(1, akunKas, '2026-11-01', '2026-11-30'));
	cek('XLSX neraca punya gambar', jumlahGambar(await renderXlsx(dokNeraca)) >= 1);
	cek('XLSX arus_kas punya gambar', jumlahGambar(await renderXlsx(dokArus)) >= 1);
	cek('XLSX buku_besar tanpa gambar', jumlahGambar(await renderXlsx(dokBukuBesar)) === 0);
	cek(
		'chart donut/bar kosong mengembalikan undefined',
		(await chartDonut([], 'kosong')) === undefined &&
			(await chartDonut([{ label: 'a', nilai: 0 }], 'nol')) === undefined &&
			(await chartBar([{ label: 'a', nilai: 0 }], 'nol')) === undefined,
	);

	if (!pySiap) {
		lewati('validasi gambar XLSX', 'openpyxl tidak tersedia');
	} else {
		const jalurLaba = resolve('data', 'ekspor', 'uji-laba.xlsx');
		const jalurRekap = resolve('data', 'ekspor', 'uji-rekap-chart.xlsx');
		mkdirSync(resolve('data', 'ekspor'), { recursive: true });
		writeFileSync(jalurLaba, xlsxLaba);
		writeFileSync(jalurRekap, xlsxRekap);
		const hasil = python(`
import openpyxl
from PIL import Image
import io
def hitung(jalur):
    wb = openpyxl.load_workbook(jalur)
    ws = wb['Ringkasan']
    gambar = getattr(ws, '_images', [])
    ukuran = []
    for g in gambar:
        im = Image.open(io.BytesIO(g._data()))
        ukuran.append([im.size[0], im.size[1]])
    return {"jumlah": len(gambar), "ukuran": ukuran}
simpan({"laba": hitung(${JSON.stringify(jalurLaba)}), "rekap": hitung(${JSON.stringify(jalurRekap)})})
`);
		cek('openpyxl membuka XLSX bergambar', hasil.tersedia && !hasil.galat, hasil.galat?.slice(0, 300));
		if (hasil.tersedia && !hasil.galat) {
			cek('laba_rugi punya gambar di sheet Ringkasan', hasil.data.laba.jumlah === 1, hasil.data.laba);
			cek('gambar chart lebar 720 px', hasil.data.laba.ukuran[0]?.[0] === 720, hasil.data.laba.ukuran);
			cek('gambar chart punya tinggi wajar', hasil.data.laba.ukuran[0]?.[1] > 200, hasil.data.laba.ukuran);
			cek('rekap_harian tanpa gambar', hasil.data.rekap.jumlah === 0, hasil.data.rekap);
		}
	}
}

// ---------------------------------------------------------------------------
bagian('validasi PNG dengan Pillow');
{
	if (!pySiap) {
		lewati('validasi PNG', 'Pillow tidak tersedia');
	} else {
		const jalur = resolve('data', 'ekspor', 'uji-rekap.png');
		writeFileSync(jalur, berkasUji.png);
		const hasil = python(`
from PIL import Image
im = Image.open(${JSON.stringify(jalur)})
g = im.convert("L")
judul = g.crop((32, 40, 700, 90))
terang = sum(1 for p in judul.getdata() if p > 200)
baris = g.crop((32, 140, 1040, 260))
gelap = sum(1 for p in baris.getdata() if p < 128)
simpan({"lebar": im.size[0], "tinggi": im.size[1], "judul_terang": terang, "ringkasan_gelap": gelap})
`);
		cek('Pillow membuka PNG', hasil.tersedia && !hasil.galat, hasil.galat?.slice(0, 200));
		if (hasil.tersedia && !hasil.galat) {
			cek('PNG lebar 1080', hasil.data.lebar === 1080, hasil.data.lebar);
			cek('PNG tinggi masuk akal', hasil.data.tinggi > 400, hasil.data.tinggi);
			cek('judul benar-benar tergambar (teks putih di header)', hasil.data.judul_terang > 500, hasil.data.judul_terang);
			cek('ringkasan benar-benar tergambar', hasil.data.ringkasan_gelap > 500, hasil.data.ringkasan_gelap);
		}
	}
}

// ---------------------------------------------------------------------------
bagian('validasi PDF dengan ekstraksi teks');
{
	const jalur = resolve('data', 'ekspor', 'uji-rekap.pdf');
	mkdirSync(resolve('data', 'ekspor'), { recursive: true });
	writeFileSync(jalur, berkasUji.pdf);

	// Struktur dasar bisa diperiksa tanpa Python. Teks di dalam PDFKit
	// dimampatkan (FlateDecode), jadi isi teks dibaca lewat pypdf di bawah.
	cek('PDF diawali %PDF', berkasUji.pdf.subarray(0, 5).toString('ascii') === '%PDF-');
	cek('PDF punya xref/trailer', berkasUji.pdf.toString('latin1').includes('trailer'));
	cek('PDF menyebut FlateDecode', berkasUji.pdf.toString('latin1').includes('FlateDecode'));

	const hasil = python(`
try:
    from pypdf import PdfReader
except ImportError:
    simpan({"pypdf": False})
else:
    r = PdfReader(${JSON.stringify(jalur)})
    halaman = [(p.extract_text() or "") for p in r.pages]
    simpan({"pypdf": True, "jumlah": len(halaman), "teks": halaman})
`);
	if (!hasil.tersedia || hasil.galat) {
		lewati('ekstraksi teks PDF lewat pypdf', hasil.galat?.slice(0, 120) ?? 'tidak tersedia');
	} else if (!hasil.data.pypdf) {
		lewati('ekstraksi teks PDF lewat pypdf', 'pypdf tidak terpasang');
	} else {
		const teks = (hasil.data.teks ?? []).join('\n');
		cek('PDF punya minimal satu halaman', hasil.data.jumlah >= 1, hasil.data.jumlah);
		cek('teks PDF memuat judul Rekap Harian', teks.includes('Rekap Harian'), teks.slice(0, 120));
		cek('teks PDF memuat nama usaha', /TOKO EKSPOR/i.test(teks), teks.slice(0, 120));
		cek('teks PDF memuat periode', teks.includes('15 November 2026'), teks.slice(0, 160));
		cek('teks PDF memuat angka masuk', teks.includes('3.200.000'), teks.slice(0, 300));
		cek('teks PDF memuat angka keluar', teks.includes('875.000'), teks.slice(0, 300));
		cek('teks PDF memuat footer halaman', /Halaman 1 dari 1/.test(teks), teks.slice(-160));
	}
}
// ---------------------------------------------------------------------------
bagian('angka sama di semua format');
{
	const dokRekap = dokumenRekapHarian('Toko Ekspor', rekapHarian(1, TGL));
	const csv = renderCsv(dokRekap).toString('utf8');
	const png = await renderPng(dokRekap);

	// Angka rupiah dari laporan teks harus muncul di CSV (kolom Tampilan) dan
	// angka mentahnya muncul di PNG.
	const angkaRekap = [
		['masuk', rupiah(angkaSumber.rekap.masuk)],
		['keluar', rupiah(angkaSumber.rekap.keluar)],
		['sisa', rupiah(angkaSumber.rekap.sisa)],
	];
	for (const [label, nilai] of angkaRekap) {
		cek(`CSV memuat ${label} ${nilai}`, csv.includes(nilai), nilai);
		cek(
			`PNG memuat ${label} ${angka(Number(String(nilai).replace(/[^0-9-]/g, '')))}`,
			png.svg.includes(angka(Number(String(nilai).replace(/[^0-9-]/g, '')))),
			nilai,
		);
	}

	// Nilai ringkasan di dokumen harus sama dengan hasil laporan.
	const masukDok = dokRekap.ringkasan.find((r) => r.label === 'Masuk');
	cek('ringkasan dokumen = laporan teks (masuk)', masukDok?.angka === angkaSumber.rekap.masuk, masukDok);
	const keluarDok = dokRekap.ringkasan.find((r) => r.label === 'Keluar');
	cek('ringkasan dokumen = laporan teks (keluar)', keluarDok?.angka === angkaSumber.rekap.keluar, keluarDok);

	const dokLaba = dokumenLabaRugi('Toko Ekspor', labaRugi(1, '2026-11-01', '2026-11-30'));
	const bersihDok = dokLaba.ringkasan.find((r) => r.label === 'Laba bersih');
	cek(
		'ringkasan laba bersih = laporan teks',
		bersihDok?.angka === angkaSumber.laba.laba_bersih,
		{ dok: bersihDok?.angka, teks: angkaSumber.laba.laba_bersih },
	);
	const csvLaba = renderCsv(dokLaba).toString('utf8');
	cek('CSV laba memuat angka bersih', csvLaba.includes(String(angkaSumber.laba.laba_bersih)), angkaSumber.laba.laba_bersih);
}

// ---------------------------------------------------------------------------
bagian('ZIP');
{
	const entri = [
		{ nama: 'rekap/x.xlsx', data: berkasUji.xlsx },
		{ nama: 'rekap/x.pdf', data: berkasUji.pdf },
		{ nama: 'rekap/x.png', data: berkasUji.png },
		{ nama: 'rekap/x.csv', data: berkasUji.csv },
	];
	const zip = buatZip(entri);
	cek('ZIP signature', zip.subarray(0, 2).toString('hex') === '504b', zip.subarray(0, 2).toString('hex'));
	cek('ZIP punya end-of-central-directory', zip.subarray(-22, -18).toString('hex') === '504b0506', zip.subarray(-22, -18).toString('hex'));
	cek('ZIP memuat nama entri', zip.toString('latin1').includes('rekap/x.xlsx'), 'nama entri');

	const jalur = resolve('data', 'ekspor', 'uji-paket.zip');
	writeFileSync(jalur, zip);

	if (!pySiap) {
		lewati('validasi ZIP', 'Python tidak tersedia');
	} else {
		const hasil = python(`
import zipfile
with zipfile.ZipFile(${JSON.stringify(jalur)}) as z:
    rusak = z.testzip()
    nama = sorted(z.namelist())
    simpan({"rusak": rusak, "nama": nama, "ukuran": [len(z.read(n)) for n in nama]})
`);
		cek('zipfile membuka ZIP', hasil.tersedia && !hasil.galat, hasil.galat?.slice(0, 200));
		if (hasil.tersedia && !hasil.galat) {
			cek('ZIP tidak korup', hasil.data.rusak === null, hasil.data.rusak);
			cek('ZIP memuat keempat berkas', hasil.data.nama.length === 4, hasil.data.nama);
			cek('entri ZIP tidak nol', hasil.data.ukuran.every((u) => u > 0), hasil.data.ukuran);
			cek('nama entri memakai pemisah /', hasil.data.nama.every((n) => !n.includes('\\')), hasil.data.nama);
		}
	}

	// Nama entri traversal harus dibersihkan, bukan menghasilkan entri keluar
	// dari folder tujuan saat diekstrak.
	const zipTraversal = buatZip([{ nama: '../keluar.txt', data: Buffer.from('x') }]);
	cek('traversal dibersihkan dari nama entri', !zipTraversal.toString('latin1').includes('../'), 'nama entri aman');
	let tolakKosong = false;
	try {
		buatZip([]);
	} catch {
		tolakKosong = true;
	}
	cek('ZIP tanpa entri ditolak', tolakKosong);
}

// ---------------------------------------------------------------------------
bagian('keamanan path dan batas ukuran');
{
	cek('nama berkas aman', namaBerkasAman('Laba-Rugi_2026-11_Toko.xlsx') === 'Laba-Rugi_2026-11_Toko.xlsx');

	let tolakNama = false;
	try {
		namaBerkasAman('../../etc/passwd');
	} catch {
		tolakNama = true;
	}
	cek('nama tanpa ekstensi/traversal ditolak', tolakNama);

	const hasilTulis = tulisEkspor(1, 'Uji-Aman.csv', Buffer.from('a;b\r\n1;2\r\n', 'utf8'));
	cek('tulisEkspor menaruh di data/ekspor', hasilTulis.relatif.startsWith('data/ekspor/1/'), hasilTulis.relatif);
	cek('tulisEkspor mengembalikan sha256', /^[0-9a-f]{64}$/.test(hasilTulis.sha256), hasilTulis.sha256.slice(0, 12));
	cek('sha256 deterministik', hasilTulis.sha256 === (await import('node:crypto')).createHash('sha256').update(Buffer.from('a;b\r\n1;2\r\n', 'utf8')).digest('hex'));

	const periksaOk = periksaBerkasKeluar(hasilTulis.berkas, 'dokumen');
	cek('berkas sah diterima', periksaOk.nama === 'Uji-Aman.csv', periksaOk);
	cek('mime CSV benar', periksaOk.mime === 'text/csv', periksaOk.mime);

	const tolakPath = [
		['/etc/passwd', 'path absolut'],
		['C:\\Windows\\win.ini', 'path Windows absolut'],
		['data/../package.json', 'keluar dari data/'],
		['package.json', 'di luar data/'],
		['data/ekspor/1/tidak-ada.csv', 'berkas tidak ada'],
		['data/uji-ekspor.db', 'file database'],
		['data/ekspor/1/../1/ok.csv\0', 'null byte'],
	];
	for (const [jalur, label] of tolakPath) {
		let ditolak = false;
		let kode = '';
		try {
			periksaBerkasKeluar(jalur, 'dokumen');
		} catch (error) {
			ditolak = true;
			kode = error?.kode ?? '';
		}
		cek(`berkas ${label} ditolak`, ditolak, kode);
	}

	// Jenis berkas harus cocok dengan ekstensi.
	let tolakJenis = false;
	try {
		periksaBerkasKeluar(hasilTulis.berkas, 'gambar');
	} catch (error) {
		tolakJenis = error?.kode === 'jenis_berkas_tidak_didukung';
	}
	cek('CSV tidak bisa dikirim sebagai gambar', tolakJenis);

	// Batas ukuran.
	const besar = Buffer.alloc(BATAS_GAMBAR + 1024, 0x41);
	const besarHasil = tulisEkspor(1, 'Kebesaran.png', besar);
	let tolakBesar = false;
	let kodeBesar = '';
	try {
		periksaBerkasKeluar(besarHasil.berkas, 'gambar');
	} catch (error) {
		tolakBesar = true;
		kodeBesar = error?.kode ?? '';
	}
	cek('PNG melebihi 5 MB ditolak', tolakBesar && kodeBesar === 'berkas_terlalu_besar', kodeBesar);

	const dokumenBesar = Buffer.alloc(BATAS_DOKUMEN + 1024, 0x41);
	const dokumenHasil = tulisEkspor(1, 'Kebesaran.pdf', dokumenBesar);
	let tolakDok = false;
	try {
		periksaBerkasKeluar(dokumenHasil.berkas, 'dokumen');
	} catch (error) {
		tolakDok = error?.kode === 'berkas_terlalu_besar';
	}
	cek('PDF melebihi 20 MB ditolak', tolakDok);

	// Berkas kosong ditolak.
	const kosongHasil = tulisEkspor(1, 'Kosong.csv', Buffer.alloc(0));
	let tolakKosong = false;
	try {
		periksaBerkasKeluar(kosongHasil.berkas, 'dokumen');
	} catch (error) {
		tolakKosong = error?.kode === 'berkas_kosong';
	}
	cek('berkas kosong ditolak', tolakKosong);

	cek('akarData menunjuk folder data', akarData().endsWith('data'), akarData().slice(-12));
}

// ---------------------------------------------------------------------------
bagian('ekspor lewat tool + antrean berkas');
{
	const ekspor = await jalankan(eksporLaporanTool(OWNER), {
		jenis: 'rekap_harian',
		format: 'pdf',
		tanggal: TGL,
	});
	cek('ekspor_laporan ok', ekspor.output.ok === true, ekspor.output);
	cek('nama berkas .pdf', String(ekspor.output.nama_berkas).endsWith('.pdf'), ekspor.output.nama_berkas);
	cek('berkas benar-benar ada', existsSync(resolve(ekspor.output.berkas_relatif ?? '')) || existsSync(resolve('data', 'ekspor', '1', ekspor.output.nama_berkas)), ekspor.output.nama_berkas);
	cek('ukuran > 0', ekspor.output.ukuran > 0, ekspor.output.ukuran);
	cek('ringkasan ikut dikembalikan', Array.isArray(ekspor.output.ringkasan) && ekspor.output.ringkasan.length > 0, ekspor.output.ringkasan);
	cek('teks tool tanpa kata antrean', !/antrean|outbox|queue/i.test(ekspor.output.teks), ekspor.output.teks);
	cek('teks tool menyebut judul laporan', ekspor.output.teks.startsWith('Rekap Harian '), ekspor.output.teks.slice(0, 40));
	cek('teks tool menyebut format dan ukuran', /PDF \(\d+ KB\)/.test(ekspor.output.teks), ekspor.output.teks.slice(0, 80));

	const antrean = ambilOutbox(5);
	const baris = antrean.find((i) => i.jenis === 'dokumen');
	cek('baris antrean berkas dibuat', Boolean(baris), antrean.map((i) => i.jenis));
	cek('baris antrean menyimpan path relatif', String(baris?.berkas ?? '').startsWith('data/ekspor/'), baris?.berkas);
	cek('baris antrean menyimpan mime', baris?.mime === 'application/pdf', baris?.mime);
	cek('baris antrean menyimpan nama', String(baris?.nama ?? '').endsWith('.pdf'), baris?.nama);

	const pngEkspor = await jalankan(eksporLaporanTool(OWNER), {
		jenis: 'rekap_harian',
		format: 'png',
		tanggal: TGL,
	});
	cek('ekspor PNG tercatat sebagai gambar', pngEkspor.output.ok === true, pngEkspor.output.nama_berkas);
	const barisGambar = ambilOutbox(10).find((i) => i.jenis === 'gambar');
	cek('baris antrean gambar ada', Boolean(barisGambar), barisGambar?.nama);

	const zipEkspor = await jalankan(eksporLaporanTool(OWNER), {
		jenis: 'laba_rugi',
		format: 'zip',
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('ekspor ZIP ok', zipEkspor.output.ok === true, zipEkspor.output);
	cek('ZIP berukuran lebih besar dari isi tunggal', zipEkspor.output.ukuran > 4000, zipEkspor.output.ukuran);

	const xlsxEkspor = await jalankan(eksporLaporanTool(OWNER), {
		jenis: 'neraca',
		format: 'xlsx',
		tanggal: TGL,
	});
	cek('ekspor neraca xlsx ok', xlsxEkspor.output.ok === true, xlsxEkspor.output.nama_berkas);

	const csvEkspor = await jalankan(eksporLaporanTool(OWNER), {
		jenis: 'daftar_jurnal',
		format: 'csv',
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('ekspor daftar_jurnal csv ok', csvEkspor.output.ok === true, csvEkspor.output.nama_berkas);

	const bukuBesarTanpaAkun = await jalankan(eksporLaporanTool(OWNER), { jenis: 'buku_besar', format: 'pdf' });
	cek(
		'buku_besar tanpa akun ditolak',
		bukuBesarTanpaAkun.output.ok === false && bukuBesarTanpaAkun.output.kode === 'akun_wajib',
		bukuBesarTanpaAkun.output,
	);

	const bukuBesarOk = await jalankan(eksporLaporanTool(OWNER), {
		jenis: 'buku_besar',
		format: 'pdf',
		akun: 'Kas',
		dari: '2026-11-01',
		sampai: '2026-11-30',
	});
	cek('ekspor buku_besar ok', bukuBesarOk.output.ok === true, bukuBesarOk.output.nama_berkas);

	const akunSalah = await jalankan(eksporLaporanTool(OWNER), {
		jenis: 'buku_besar',
		format: 'pdf',
		akun: 'Ngawur',
	});
	cek('akun ngawur ditolak dengan pilihan', akunSalah.output.ok === false && Array.isArray(akunSalah.output.pilihan), akunSalah.output.alasan);

	const akunBerlebih = await jalankan(eksporLaporanTool(OWNER), {
		jenis: 'laba_rugi',
		format: 'pdf',
		akun: 'Kas',
	});
	cek(
		'akun pada jenis lain ditolak',
		akunBerlebih.output.ok === false && akunBerlebih.output.kode === 'akun_tidak_perlu',
		akunBerlebih.output,
	);

	// Berkas harus benar-benar bisa dibuka dari yang ditulis.
	const isiPdf = readFileSync(resolve('data', 'ekspor', '1', ekspor.output.nama_berkas));
	cek('PDF di disk bisa dibaca', isiPdf.subarray(0, 5).toString('ascii') === '%PDF-', isiPdf.subarray(0, 5).toString('ascii'));
}

// ---------------------------------------------------------------------------
bagian('retry: berkas terkirim setelah pengirim pulih');
{
	// Antrean sekarang punya jeda per tujuan + batas global 1 pesan/detik
	// (rancangan §9). Uji tidak boleh mengandalkan satu panggilan prosesAntrean:
	// ia harus memompa antrean sampai kondisinya terpenuhi.
	process.env.KIRIM_JEDA_MS = '0';
	const pompa = async (syarat, batasMs = 60_000) => {
		const akhir = Date.now() + batasMs;
		while (Date.now() < akhir) {
			await prosesAntrean();
			if (syarat()) return true;
			await new Promise((lanjut) => setTimeout(lanjut, 150));
		}
		return syarat();
	};

	// Kosongkan antrean dulu supaya perhitungan bersih.
	const tersisa = ambilOutbox(20);
	cek('antrean berisi berkas dan teks', tersisa.length > 0, tersisa.map((i) => i.jenis));

	const terkirim = [];
	const gagalDulu = [];
	let pulih = false;

	pasangPengirim(async (tujuan, teks) => {
		terkirim.push({ jenis: 'teks', tujuan, teks });
	});
	pasangPengirimBerkas(async (item) => {
		if (!pulih) {
			gagalDulu.push(item.id);
			throw new Error('socket putus (uji)');
		}
		// Periksa ulang path seperti channel sungguhan.
		const info = periksaBerkasKeluar(item.berkas, item.jenis === 'gambar' ? 'gambar' : 'dokumen');
		terkirim.push({ jenis: item.jenis, nama: info.nama, tujuan: item.tujuan, ukuran: info.ukuran });
	});

	// Fase 1: pengirim masih rusak. Berhenti begitu satu berkas sudah dicoba
	// dan percobaannya tercatat, supaya tidak berputar sampai batas 5x.
	const tercatat = await pompa(() => {
		const baris = ambilOutbox(20);
		const dicoba = baris.find((i) => i.berkas && i.percobaan >= 1);
		return Boolean(dicoba);
	});
	cek('pengiriman pertama gagal pada berkas', gagalDulu.length >= 1, gagalDulu);
	const setelah = ambilOutbox(20);
	const tertahan = setelah.find((i) => i.berkas && i.percobaan >= 1);
	cek('berkas gagal TIDAK ditandai terkirim', Boolean(tertahan), tertahan?.id);
	cek('percobaan bertambah', Boolean(tercatat) && (tertahan?.percobaan ?? 0) >= 1, tertahan?.percobaan);

	// Fase 2: pengirim pulih. Semua baris berkas harus habis dari antrean.
	pulih = true;
	const kosong = await pompa(() => ambilOutbox(20).filter((i) => i.berkas).length === 0);
	const sisaAkhir = ambilOutbox(20);
	cek('antrean berkas kosong setelah pulih', kosong, sisaAkhir.map((i) => i.jenis));
	const berkasTerkirim = terkirim.filter((t) => t.jenis !== 'teks');
	cek('berkas benar-benar terkirim', berkasTerkirim.length > 0, berkasTerkirim.length);
	cek('berkas terkirim punya ukuran', berkasTerkirim.every((t) => t.ukuran > 0), berkasTerkirim.map((t) => t.ukuran));

	// Tanpa pengirim berkas, baris berkas harus menunggu, bukan hilang.
	pasangPengirimBerkas(undefined);
	const menunggu = tulisEkspor(1, 'Menunggu-Uji.csv', Buffer.from('a;b\r\n1;2\r\n', 'utf8'));
	antreBerkas(OWNER, { berkas: menunggu.berkas, jenis: 'dokumen', nama: 'Menunggu-Uji.csv' });
	const tetapMenunggu = ambilOutbox(20).find((i) => i.nama === 'Menunggu-Uji.csv');
	cek('berkas menunggu saat pengirim berkas belum siap', Boolean(tetapMenunggu) && tetapMenunggu?.percobaan === 0, tetapMenunggu);
}

// ---------------------------------------------------------------------------
bagian('berkas gagal 5x: satu kabar ke dev, tidak dikirim ulang');
{
	const { daftarGagalPermanen, ambilOutbox: ambil } = await import('../src/memori.ts');
	const simpanDev = process.env.WA_DEV_NUMBER;
	process.env.WA_DEV_NUMBER = '628000111222';
	process.env.KIRIM_JEDA_MS = '0';

	const teksDev = [];
	const berkasDicoba = [];
	pasangPengirim(async (tujuan, teks) => {
		teksDev.push({ tujuan, teks });
	});
	pasangPengirimBerkas(async (item) => {
		berkasDicoba.push(item.id);
		throw new Error('paket selalu ditolak (uji)');
	});

	const selalu = tulisEkspor(1, 'Selalu-Gagal.csv', Buffer.from('a;b\r\n', 'utf8'));
	antreBerkas(OWNER, { berkas: selalu.berkas, jenis: 'dokumen', nama: 'Selalu-Gagal.csv' });

	const idBaris = ambil(50).find((i) => i.nama === 'Selalu-Gagal.csv')?.id;
	cek('baris berkas masuk antrean', Boolean(idBaris), idBaris);

	const pompaLokal = async (syarat, batasMs = 60_000) => {
		const akhir = Date.now() + batasMs;
		while (Date.now() < akhir) {
			await prosesAntrean();
			if (syarat()) return true;
			await new Promise((lanjut) => setTimeout(lanjut, 120));
		}
		return syarat();
	};

	// Pompa sampai baris berkas keluar dari daftar menunggu (gagal permanen).
	const selesai = await pompaLokal(() => !ambil(50).some((i) => i.id === idBaris), 120_000);
	cek('baris berhenti dicoba setelah batas', selesai);

	// Beri satu putaran lagi: tidak boleh ada percobaan ke-6.
	const sebelum = berkasDicoba.length;
	await prosesAntrean();
	cek('tidak dicoba ulang setelah gagal permanen', berkasDicoba.length === sebelum, {
		sebelum,
		sesudah: berkasDicoba.length,
	});

	const gagal = daftarGagalPermanen(20).filter((g) => g.nama === 'Selalu-Gagal.csv');
	cek('tercatat gagal_permanen', gagal.length === 1, gagal);

	// Kabar ke dev masuk antrean yang sama dengan kabar ke user, dan antrean
	// tetap kena batas global 1 pesan/detik: pompa sampai keduanya terkirim.
	const pompaKabar = async (syarat, batasMs = 20_000) => {
		const akhir = Date.now() + batasMs;
		while (Date.now() < akhir) {
			await prosesAntrean();
			if (syarat()) return true;
			await new Promise((lanjut) => setTimeout(lanjut, 120));
		}
		return syarat();
	};
	const kabarDev = () =>
		teksDev.filter((t) => t.teks.startsWith('[KIRIM]') && t.teks.includes('Selalu-Gagal.csv'));
	const kabarUser = () =>
		teksDev.filter((t) => !t.teks.startsWith('[KIRIM]') && t.teks.includes('Selalu-Gagal.csv'));

	await pompaKabar(() => kabarDev().length > 0, 30_000);

	cek('tepat satu kabar ke dev', kabarDev().length === 1, kabarDev().map((k) => k.teks.slice(0, 60)));
	cek('kabar ke nomor dev', kabarDev()[0]?.tujuan === '628000111222@s.whatsapp.net', kabarDev()[0]?.tujuan);
	cek('kabar menyebut jumlah percobaan', /5x/.test(kabarDev()[0]?.teks ?? ''), kabarDev()[0]?.teks);
	cek('kabar menyebut alasan terakhir', (kabarDev()[0]?.teks ?? '').includes('paket selalu ditolak'), kabarDev()[0]?.teks);

	// User (pemilik berkas) juga diberi tahu, supaya tidak menunggu selamanya.
	await pompaKabar(() => kabarUser().length > 0, 20_000);
	cek('user diberi tahu berkasnya batal', kabarUser().length === 1, kabarUser().map((k) => k.teks.slice(0, 60)));
	cek('kabar user ke nomor pemilik', kabarUser()[0]?.tujuan === OWNER, kabarUser()[0]?.tujuan);
	cek(
		'kabar user tanpa istilah teknis',
		!/gagal_permanen|outbox|percobaan/i.test(kabarUser()[0]?.teks ?? ''),
		kabarUser()[0]?.teks,
	);
	cek('kabar user menyuruh minta ulang', /minta ulang/i.test(kabarUser()[0]?.teks ?? ''), kabarUser()[0]?.teks);

	// Putaran berikutnya tidak menambah kabar kedua.
	await prosesAntrean();
	cek('tidak ada kabar kedua', kabarDev().length === 1, kabarDev().length);

	pasangPengirimBerkas(undefined);
	if (simpanDev === undefined) delete process.env.WA_DEV_NUMBER;
	else process.env.WA_DEV_NUMBER = simpanDev;
}

// ---------------------------------------------------------------------------
bagian('antreBerkas menolak path tidak aman sebelum masuk antrean');
{
	const { tulisEkspor: tulis } = await import('../src/buku/berkas.ts');
	const sah = tulis(1, 'Aman-Uji.csv', Buffer.from('a;b\r\n', 'utf8'));

	let tolak = false;
	let kode = '';
	try {
		antreBerkas(OWNER, { berkas: '/etc/passwd', jenis: 'dokumen' });
	} catch (error) {
		tolak = true;
		kode = error?.kode ?? '';
	}
	cek('antreBerkas menolak path di luar data/', tolak && kode === 'path_tidak_aman', kode);

	const jumlahSebelum = ambilOutbox(50).length;
	antreBerkas(OWNER, { berkas: sah.berkas, jenis: 'dokumen', nama: 'Aman-Uji.csv', teks: 'caption uji' });
	const jumlahSesudah = ambilOutbox(50).length;
	cek('antreBerkas sah menambah satu baris', jumlahSesudah === jumlahSebelum + 1, { jumlahSebelum, jumlahSesudah });

	let tolakBesar = false;
	try {
		const besar = tulis(1, 'Besar-Uji.png', Buffer.alloc(BATAS_GAMBAR + 512, 0x42));
		antreBerkas(OWNER, { berkas: besar.berkas, jenis: 'gambar' });
	} catch (error) {
		tolakBesar = error?.kode === 'berkas_terlalu_besar';
	}
	cek('antreBerkas menolak gambar kebesaran', tolakBesar);
}

// ---------------------------------------------------------------------------
bagian('rekap gaji: ekspor XLSX/PDF/CSV dari rekapGaji yang sama');
{
	const { tambahKaryawanTool, catatAbsensiTool, eksporGajiTool, rekapGajiTool } = await import('../src/tools/gaji.ts');
	const { rekapGaji } = await import('../src/buku/gaji.ts');

	const k1 = await jalankan(tambahKaryawanTool(OWNER), { nama: 'Rina Ekspor', gaji_pokok: 4_000_000 });
	cek('karyawan rekap ditambahkan', k1.output.ok === true, k1.output.kode);
	const hadir = await jalankan(catatAbsensiTool(OWNER), {
		karyawan: 'Rina Ekspor',
		tanggal: '2026-11-02',
		sampai: '2026-11-21',
		status: 'hadir',
	});
	cek('absensi rekap 20 hari', hadir.output.ok === true && hadir.output.jumlah === 20, hadir.output.jumlah);
	const alfa = await jalankan(catatAbsensiTool(OWNER), {
		karyawan: 'Rina Ekspor',
		tanggal: '2026-11-24',
		status: 'alfa',
	});
	cek('absensi alfa rekap', alfa.output.ok === true, alfa.output.kode);

	// Sumber angka: rekapGaji() langsung. Ekspor harus sama persis.
	const sumber = rekapGaji(1, '2026-11');
	const rekapTeks = await jalankan(rekapGajiTool(OWNER), { periode: '2026-11' });
	cek('rekap_gaji teks ok', rekapTeks.output.ok === true, rekapTeks.output.kode);

	const alat = eksporGajiTool(OWNER);
	const dok = dokumenRekapGaji('Toko Ekspor', sumber);
	cek('judul pratinjau diberi tanda PRATINJAU', dok.judul.includes('PRATINJAU'), dok.judul);
	const barisRina = dok.tabel[0].baris.find((b) => b[0] === 'Rina Ekspor');
	cek('baris karyawan = rekapGaji', barisRina?.[8] === sumber.baris[0].neto, {
		dok: barisRina?.[8],
		rekap: sumber.baris[0].neto,
	});
	const total = dok.tabel[0].baris[dok.tabel[0].baris.length - 1];
	cek('baris TOTAL ada', total[0] === 'TOTAL', total[0]);
	cek('TOTAL bruto = rekapGaji', total[6] === sumber.total_bruto, { dok: total[6], rekap: sumber.total_bruto });
	cek('TOTAL potongan = rekapGaji', total[7] === sumber.total_potongan, { dok: total[7], rekap: sumber.total_potongan });
	cek('TOTAL neto = rekapGaji', total[8] === sumber.total_neto, { dok: total[8], rekap: sumber.total_neto });

	// Versi final (buatan, tanpa menyentuh DB) tidak bertanda PRATINJAU.
	const final = dokumenRekapGaji('Toko Ekspor', { ...sumber, final: true, nomor: 'G-2026-11' });
	cek('judul final tanpa PRATINJAU', !final.judul.includes('PRATINJAU'), final.judul);

	// Dokumen yang sama bisa dirender ke tiga format yang diizinkan.
	const xlsx = await renderXlsx(dok);
	const pdf = await renderPdf(dok);
	const csv = renderCsv(dok).toString('utf8');
	cek('rekap gaji XLSX punya header ZIP', xlsx.subarray(0, 2).toString('hex') === '504b');
	cek('rekap gaji PDF diawali %PDF', pdf.subarray(0, 5).toString('ascii') === '%PDF-');
	cek('rekap gaji CSV memuat neto mentah', csv.includes(String(sumber.baris[0].neto)), sumber.baris[0].neto);
	cek('rekap gaji CSV memuat TOTAL', csv.includes('TOTAL'));

	// Tool: tiga format, masuk antrean berkas; png/zip ditolak.
	for (const format of ['xlsx', 'pdf', 'csv']) {
		const hasil = await jalankan(alat, { periode: '2026-11', format });
		cek(`ekspor_gaji ${format} ok`, hasil.output.ok === true, hasil.output);
		cek(`ekspor_gaji ${format} pratinjau`, hasil.output.pratinjau === true, hasil.output.pratinjau);
		cek(`ekspor_gaji ${format} nama berkas`, String(hasil.output.nama_berkas).endsWith(`.${format}`), hasil.output.nama_berkas);
		cek(`ekspor_gaji ${format} masuk antrean`, Number(hasil.output.antrean_id) > 0, hasil.output.antrean_id);
	}

	const barisAntre = ambilOutbox(50).find((i) => String(i.nama ?? '').startsWith('Rekap-Gaji_'));
	cek('antrean berkas rekap gaji ada', Boolean(barisAntre), barisAntre?.nama);
	cek('rekap gaji berkas di data/ekspor', String(barisAntre?.berkas ?? '').startsWith('data/ekspor/'), barisAntre?.berkas);

	const png = await jalankan(alat, { periode: '2026-11', format: 'png' });
	cek('ekspor_gaji menolak png', png.output.ok === false, png.output.kode);
	const zip = await jalankan(alat, { periode: '2026-11', format: 'zip' });
	cek('ekspor_gaji menolak zip', zip.output.ok === false, zip.output.kode);
}

// ---------------------------------------------------------------------------
bagian('daftar jurnal: kolom rincian dan sheet rincian');
{
	// File harus bisa diperiksa ulang: selain ringkasan per jurnal, ada kolom
	// Kas/Bank, akun lawan, status, dan tabel Rincian dengan debit/kredit.
	// Blok ini harus jalan SEBELUM database uji ditutup dan dihapus.
	const { rincianJurnal } = await import('../src/buku/laporan.ts');
	const { dokumenRincianJurnal } = await import('../src/buku/dokumen.ts');

	const rinc = rincianJurnal(1, '2026-11-01', '2026-11-30');
	cek('rincian jurnal terisi', rinc.baris.length > 0, rinc.baris.length);
	cek(
		'rincian seimbang debit = kredit',
		rinc.baris.reduce((n, b) => n + b.debit, 0) === rinc.baris.reduce((n, b) => n + b.kredit, 0),
		{
			debit: rinc.baris.reduce((n, b) => n + b.debit, 0),
			kredit: rinc.baris.reduce((n, b) => n + b.kredit, 0),
		},
	);
	cek(
		'setiap baris rincian punya kode akun',
		rinc.baris.every((b) => /^\d{4}$/.test(b.kode_akun)),
		rinc.baris.map((b) => b.kode_akun),
	);

	const dokRinc = dokumenRincianJurnal('Toko Ekspor', rinc);
	cek('judul dokumen rincian', dokRinc.judul === 'Rincian Jurnal', dokRinc.judul);
	cek('nama berkas rincian', dokRinc.namaBerkas.startsWith('Rincian-Jurnal_'), dokRinc.namaBerkas);
	cek('tabel rincian 7 kolom', dokRinc.tabel[0]?.kolom.length === 7, dokRinc.tabel[0]?.kolom.length);

	// Dokumen daftar jurnal sekarang memuat kolom yang bisa diperiksa.
	const dokJurnal = dokumenDaftarJurnal('Toko Ekspor', daftarJurnal(1, '2026-11-01', '2026-11-30'));
	const label = dokJurnal.tabel[0].kolom.map((k) => k.label);
	cek('kolom Kas/Bank ada', label.includes('Kas/Bank'), label);
	cek('kolom Akun lawan ada', label.includes('Akun lawan'), label);
	// Kolom Status hanya dipasang kalau ada jurnal yang dibalik/dikoreksi.
	// Data uji ini tidak punya keduanya, jadi kolomnya tidak boleh muncul:
	// kolom kosong sepanjang tabel memakan lebar Keterangan.
	cek('kolom Status tidak ada kalau tak ada pembalikan', !label.includes('Status'), label);
	cek(
		'kolom Status muncul kalau ada pembalikan',
		dokumenDaftarJurnal('Toko Ekspor', {
			...daftarJurnal(1, '2026-11-01', '2026-11-30'),
			jurnal: [
				{
					nomor: 'T-2026-000099',
					tanggal: '2026-11-05',
					jenis: 'umum',
					keterangan: 'uji',
					total: 1000,
					nilai: 1000,
					akun_kas: ['Kas'],
					lawan: ['Beban Lain'],
					dibalik_oleh: 'T-2026-000100',
				},
			],
		}).tabel[0].kolom.some((k) => k.label === 'Status'),
		true,
	);
	cek(
		'jurnal diurut tanggal naik',
		(() => {
			const tgl = dokJurnal.tabel[0].baris.map((b) => String(b[1]));
			return tgl.every((t, i) => i === 0 || tgl[i - 1] <= t);
		})(),
		dokJurnal.tabel[0].baris.map((b) => b[1]),
	);

	// "Nilai" harus uang yang berpindah, bukan SUM(debit). Jurnal penjualan
	// ber-HPP punya empat baris: SUM(debit) = omzet + HPP, jadi angkanya
	// terlihat dua kali lipat omzet.
	const barisPenjualan = dokJurnal.tabel[0].baris.find((b) => String(b[2]) === 'masuk');
	const rekapHari = rekapHarian(1, String(barisPenjualan?.[1] ?? '').split('/').reverse().join('-'));
	const nominalRekap = rekapHari.daftar.find((d) => d.nomor === barisPenjualan?.[0]);
	cek(
		'nilai jurnal = nominal kas rekapHarian',
		nominalRekap !== undefined && barisPenjualan?.[6] === nominalRekap.nominal,
		{ dok: barisPenjualan?.[6], rekap: nominalRekap?.nominal },
	);

	const buf = await renderXlsx(dokJurnal);
	cek('XLSX daftar jurnal dibuat', buf.length > 4000, buf.length);
}

// ---------------------------------------------------------------------------
bagian('ringkas');
console.log(`Berkas di data/ekspor: ${(() => {
		try {
			return readFileSync(resolve('data', 'ekspor', '1', 'aman-uji.csv')) ? 'ada' : 'ada';
		} catch {
			return 'tidak terbaca';
		}
	})()}`);
console.log(`Ukuran XLSX ${berkasUji.xlsx.length} B, PDF ${berkasUji.pdf.length} B, PNG ${berkasUji.png.length} B, CSV ${berkasUji.csv.length} B`);
if (dilewati > 0) console.log(`${dilewati} pemeriksaan dilewati (tanpa Python/pypdf)`);
console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);

pasangPengirim(undefined);
pasangPengirimBerkas(undefined);
tutupBukuDb();
closeMemori();

for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-ekspor.db${akhiran}`, { force: true });
		rmSync(`data/uji-ekspor-agent.db${akhiran}`, { force: true });
	} catch {
		// File terkunci; bukan kegagalan uji.
	}
}

rmSync('data/ekspor', { recursive: true, force: true });

process.exit(gagal === 0 ? 0 : 1);

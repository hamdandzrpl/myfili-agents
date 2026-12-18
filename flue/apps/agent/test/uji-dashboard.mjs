// Uji dashboard gambar keuangan (Sesi D). Jalankan dari sandbox/:
//   node test/uji-dashboard.mjs
//
// Kenapa uji ini memanggil modul pengiriman langsung, bukan lewat model:
// aturan anti-spam ada di kode (penanda per pesan + sekali ambil), jadi yang
// dibuktikan adalah perilaku kode itu, bukan kepatuhan model. Kepatuhan model
// diuji terpisah lewat uji model sungguhan, sekali saja.
//
// Yang dibuktikan:
// 1. PNG valid, terbuka di Pillow, lebar 1080 px.
// 2. Angka di dashboard sama dengan laporan teks pada data yang sama.
// 3. Dashboard TIDAK terkirim kalau pencatatan gagal.
// 4. Dua pencatatan berturut-turut (bahkan 5 transaksi dalam satu balasan)
//    hanya menghasilkan SATU dashboard.
// 5. Mode mati (dashboard kirim: false) benar-benar tidak mengirim apa pun.
// 6. Penanda milik user lain tidak dipakai, jadi gambar tidak salah alamat.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

process.env.BUKU_DB = 'data/uji-dashboard.db';
process.env.BUKU_ENABLED = 'true';
process.env.MEMORI_DB = 'data/uji-dashboard-agent.db';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-dashboard.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
	rmSync(`data/uji-dashboard-agent.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { koneksiBuku, tutupBukuDb, bacaPengaturan } = await import('../src/buku/db.ts');
const { ambilOutbox, closeMemori } = await import('../src/memori.ts');
const { saldoKas, rekapHarian, rekapPeriode, labaRugi } = await import('../src/buku/laporan.ts');
const { awalBulan, akhirBulan, rupiah } = await import('../src/buku/format.ts');
const { dataDashboard, renderDashboard, svgDashboard } = await import('../src/buku/ekspor/dashboard.ts');
const {
	dashboardAktif,
	setDashboardAktif,
	adaPenandaDashboard,
	tandaiDashboard,
	kirimDashboardSekali,
} = await import('../src/buku/dashboard.ts');
const { dashboardTool } = await import('../src/tools/dashboard.ts');
const { aturUsahaTool, catatTransaksiTool } = await import('../src/tools/buku.ts');
const { saldoAwalTool } = await import('../src/tools/buku-admin.ts');
const { periksaBerkasKeluar } = await import('../src/buku/berkas.ts');

const OWNER = '628111222333@s.whatsapp.net';
const LAIN = '628444555666@s.whatsapp.net';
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
// Python + Pillow untuk membuktikan PNG benar-benar terbuka dan lebarnya 1080.
// ---------------------------------------------------------------------------
const PYTHON = process.env.DSH_PYTHON?.trim() || 'python';
const SKRIP_PY = resolve('data', 'cek-dashboard-python.py');
const HASIL_PY = resolve('data', 'cek-dashboard-python.json');

function python(program) {
	mkdirSync('data', { recursive: true });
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

const pyProbe = python('from PIL import Image\nsimpan({"siap": True})');
const pySiap = pyProbe.tersedia && !pyProbe.galat;

// ---------------------------------------------------------------------------
// Berapa gambar yang benar-benar masuk antrean kirim untuk satu nomor.
// ---------------------------------------------------------------------------
function jumlahGambar(tujuan) {
	return ambilOutbox(200).filter((i) => i.jenis === 'gambar' && i.tujuan === tujuan).length;
}

// ---------------------------------------------------------------------------
bagian('data uji: usaha, saldo awal, 5 transaksi di satu hari');
let usahaId = 0;
{
	const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Dashboard', jenis_usaha: 'dagang' });
	cek('usaha dibuat', setup.output.ok === true, setup.output);
	usahaId = setup.output.usaha_id;

	const awal = await jalankan(saldoAwalTool(OWNER), {
		akun: [{ nama: 'Kas', jumlah: 5_000_000 }],
		tanggal: '2026-11-01',
	});
	cek('saldo awal tercatat', awal.output.ok === true, awal.output?.modal);

	const daftar = [
		{ jenis: 'masuk', jumlah: 1_500_000, kategori: 'penjualan', keterangan: 'Penjualan pagi' },
		{ jenis: 'masuk', jumlah: 900_000, kategori: 'penjualan', keterangan: 'Penjualan siang' },
		{ jenis: 'keluar', jumlah: 250_000, kategori: 'transport', keterangan: 'Bensin' },
		{ jenis: 'keluar', jumlah: 180_000, kategori: 'konsumsi', keterangan: 'Makan' },
		{ jenis: 'keluar', jumlah: 320_000, kategori: 'listrik', keterangan: 'Token listrik' },
	];
	for (const item of daftar) {
		const hasil = await jalankan(catatTransaksiTool(OWNER), { ...item, tanggal: TGL });
		cek(`catat ${item.keterangan}`, hasil.output.ok === true, hasil.output?.nomor);
	}
}

// ---------------------------------------------------------------------------
bagian('angka dashboard = angka laporan teks');
{
	const data = dataDashboard(usahaId, 'Toko Dashboard', TGL);
	const kas = saldoKas(usahaId, TGL);
	const hari = rekapHarian(usahaId, TGL);
	const laba = labaRugi(usahaId, awalBulan(TGL), akhirBulan(TGL));

	cek('kas dashboard = saldoKas', data.kas === kas.total, { dashboard: data.kas, laporan: kas.total });
	// "Uang masuk hari ini" dipisah dari saldo awal: angka yang tampil adalah
	// masuk bersih, dan modal dicatat terpisah. Totalnya tetap harus sama
	// dengan rekapHarian supaya tidak ada angka yang hilang.
	cek(
		'masuk bersih + saldo awal = rekapHarian',
		data.masuk_hari_ini + data.masuk_modal === hari.masuk,
		{ bersih: data.masuk_hari_ini, modal: data.masuk_modal, laporan: hari.masuk },
	);
	cek('masuk bersih tidak pernah minus', data.masuk_hari_ini >= 0, data.masuk_hari_ini);
	cek('keluar hari ini = rekapHarian', data.keluar_hari_ini === hari.keluar, {
		dashboard: data.keluar_hari_ini,
		laporan: hari.keluar,
	});
	cek('laba bulan ini = labaRugi', data.laba_bulan_ini === laba.laba_bersih, {
		dashboard: data.laba_bulan_ini,
		laporan: laba.laba_bersih,
	});
	cek('masuk bersih bukan nol', data.masuk_hari_ini > 0, data.masuk_hari_ini);
	cek('keluar hari ini bukan nol', data.keluar_hari_ini > 0, data.keluar_hari_ini);
	cek('akun kas terdaftar di dashboard', data.akun_kas.length > 0, data.akun_kas);
	cek('log hari ini terisi', data.log.length > 0, data.log.length);
	cek(
		'log memakai nomor jurnal asli',
		data.log.every((l) => /^[A-Z]-\d{4}-\d{6}$/.test(l.nomor)),
		data.log.map((l) => l.nomor),
	);
	cek(
		'saldo awal di log tidak diberi arah masuk',
		data.log.filter((l) => l.nomor.startsWith('S-')).every((l) => l.arah === 'lain'),
		data.log.filter((l) => l.nomor.startsWith('S-')),
	);
	// Nominal di log harus sebesar perpindahan kas/bank, bukan SUM(debit) jurnal.
	// Jurnal penjualan ber-HPP punya empat baris; kalau memakai SUM(debit),
	// angkanya jadi omzet + HPP dan terlihat seperti uang masuk dua kali.
	const nominalRekap = new Map(hari.daftar.map((d) => [d.nomor, d.nominal]));
	cek(
		'nominal log = nominal kas rekapHarian',
		data.log.every((l) => nominalRekap.get(l.nomor) === l.nominal),
		data.log.map((l) => ({ nomor: l.nomor, log: l.nominal, rekap: nominalRekap.get(l.nomor) })),
	);

	// Angka yang dicetak di teks dashboard harus memakai rupiah() yang sama
	// dengan balasan chat, bukan format lain.
	const teks = data.teks.join('\n');
	cek('teks dashboard memuat kas yang sama', teks.includes(`Kas dan bank: ${rupiah(kas.total)}`), kas.total);
	cek('teks dashboard memuat laba yang sama', teks.includes(`Laba bulan ini: ${rupiah(laba.laba_bersih)}`), laba.laba_bersih);

	// Bar 7 hari: hari ini harus ada di posisi terakhir dan nilainya sama.
	const terakhir = data.hari[data.hari.length - 1];
	cek('7 batang hari', data.hari.length === 7, data.hari.length);
	cek('batang terakhir = hari ini', terakhir?.tanggal === TGL, terakhir?.tanggal);
	cek('batang terakhir masuk = rekap', terakhir?.masuk === hari.masuk, terakhir?.masuk);
	cek('batang terakhir keluar = rekap', terakhir?.keluar === hari.keluar, terakhir?.keluar);

	// Donut: beban bulan ini, urut menurun, maksimal 5.
	const turun = data.beban.every((b, i) => i === 0 || data.beban[i - 1].nilai >= b.nilai);
	cek('kategori beban urut menurun', turun, data.beban);
	cek('kategori beban maksimal 5', data.beban.length <= 5, data.beban.length);
	cek('kategori beban cocok dengan labaRugi', data.beban.every((b) => laba.beban_akun.some((a) => a.nama === b.label && a.jumlah === b.nilai)), data.beban);
}

// ---------------------------------------------------------------------------
bagian('pengeluaran persediaan ikut tampil (bukan hanya akun beban)');
{
	// Kasus nyata dari panel: 5 transaksi pengeluaran kategori "Pembelian"
	// (akun Persediaan 1301, tipe aset) total Rp2.977.000. Dashboard lama
	// memakai labaRugi().beban_akun yang hanya memuat tipe beban/hpp,
	// sehingga blok "Pengeluaran terbesar bulan ini" berbunyi "Belum ada
	// pengeluaran bulan ini" padahal uangnya jelas keluar.
	const daftar = [
		{ jumlah: 977_000, keterangan: 'Kulakan 1' },
		{ jumlah: 500_000, keterangan: 'Kulakan 2' },
		{ jumlah: 700_000, keterangan: 'Kulakan 3' },
		{ jumlah: 400_000, keterangan: 'Kulakan 4' },
		{ jumlah: 400_000, keterangan: 'Kulakan 5' },
	];
	for (const item of daftar) {
		const hasil = await jalankan(catatTransaksiTool(OWNER), {
			jenis: 'keluar',
			kategori: 'pembelian',
			tanggal: '2026-11-03',
			...item,
		});
		cek(`catat ${item.keterangan}`, hasil.output.ok === true, hasil.output?.kode ?? hasil.output?.nomor);
	}

	const laba = labaRugi(usahaId, awalBulan(TGL), akhirBulan(TGL));
	const periode = rekapPeriode(usahaId, awalBulan(TGL), akhirBulan(TGL));
	const data = dataDashboard(usahaId, 'Toko Dashboard', TGL);

	cek('labaRugi memang tidak memuat Persediaan (tipe aset)', !laba.beban_akun.some((a) => a.nama === 'Persediaan'), laba.beban_akun.map((a) => a.nama));
	cek('rekapPeriode mencatat uang keluar 2.977.000', periode.keluar >= 2_977_000, periode.keluar);
	cek('dashboard memuat Persediaan di blok pengeluaran', data.beban.some((b) => b.label === 'Persediaan' && b.nilai === 2_977_000), data.beban);
	cek('dashboard tidak lagi bilang belum ada pengeluaran', data.beban.length > 0, data.beban.length);
	// Baris "Pengeluaran terbesar" pada rekap periode juga harus memakai
	// sumber yang sama, bukan daftar beban/hpp saja.
	cek(
		'teks rekap periode menyebut Persediaan sebagai pengeluaran terbesar',
		periode.teks.includes('Pengeluaran terbesar: Persediaan'),
		periode.teks.split('\n').filter((b) => b.startsWith('Pengeluaran')),
	);

	const svg = svgDashboard(data);
	cek('svg tidak mencetak "Belum ada pengeluaran bulan ini"', !svg.svg.includes('Belum ada pengeluaran bulan ini'), true);
	cek('svg mencetak Persediaan di legenda', svg.svg.includes('Persediaan'), true);
}

// ---------------------------------------------------------------------------
bagian('SVG dashboard: kartu, bar, donut, footer');
{
	const data = dataDashboard(usahaId, 'Toko Dashboard', TGL);
	const svg = svgDashboard(data);
	cek('svg punya lebar 1080', svg.lebar === 1080, svg.lebar);
	cek('svg lebih tinggi dari 700 px', svg.tinggi > 700, svg.tinggi);
	cek('svg memakai font yang sama dengan png.ts', svg.svg.includes("font-family=\"DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif\""), true);
	cek('svg memuat empat kartu', ['Kas &amp; bank sekarang', 'Uang masuk hari ini', 'Uang keluar hari ini', 'Laba bulan ini'].every((l) => svg.svg.includes(l)), true);
	cek('svg memuat bagian catatan hari ini', svg.svg.includes('Catatan hari ini'), true);
	cek('svg memuat judul bar', svg.svg.includes('7 hari terakhir'), true);
	cek('svg memuat judul donut', svg.svg.includes('Pengeluaran terbesar bulan ini'), true);
	cek('svg memuat nama usaha di footer', svg.svg.includes('Toko Dashboard'), true);
	// Hari tanpa transaksi tidak dicetak sebagai deretan Rp0 yang membingungkan.
	cek('hari kosong diberi keterangan', svg.svg.includes('tidak ada transaksi'), true);
	cek('hari kosong tidak mencetak Rp0 berulang', (svg.svg.match(/>Rp0</g) ?? []).length === 0, (svg.svg.match(/>Rp0</g) ?? []).length);
	cek('svg memuat path donut (bukan cuma teks)', (svg.svg.match(/<path /g) ?? []).length >= 3, (svg.svg.match(/<path /g) ?? []).length);
	cek('svg memuat batang bar', (svg.svg.match(/<rect /g) ?? []).length >= 10, (svg.svg.match(/<rect /g) ?? []).length);
	// Catatan kartu memakai rupiah ringkas supaya tidak terpotong di tengah
	// angka; angka utama kartu tetap utuh.
	cek('kartu kas menyebut saldo per akun', /Kas Rp\d+/.test(svg.svg), (svg.svg.match(/Kas Rp[^<]*/) ?? [])[0]);
	// Nama usaha di-escape supaya karakter aneh tidak merusak XML.
	const aneh = svgDashboard(dataDashboard(usahaId, 'Toko <A&B>', TGL));
	cek('nama usaha di-escape', aneh.svg.includes('Toko &lt;A&amp;B&gt;') && !aneh.svg.includes('<A&B>'), true);
}

// ---------------------------------------------------------------------------
bagian('PNG benar-benar terbentuk, 1080 px, terbuka di Pillow');
let berkasPng = '';
{
	const hasil = await renderDashboard(dataDashboard(usahaId, 'Toko Dashboard', TGL));
	cek('buffer PNG tidak kosong', hasil.buffer.length > 10_000, hasil.buffer.length);
	cek('tanda tangan PNG', hasil.buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', hasil.buffer.subarray(0, 8).toString('hex'));

	// Tulis lewat jalur berkas keluar yang sama dengan ekspor lain.
	const { tulisEkspor } = await import('../src/buku/berkas.ts');
	const tulis = tulisEkspor(usahaId, 'dashboard-uji.png', hasil.buffer);
	berkasPng = tulis.berkas;
	cek('berkas ditulis di data/ekspor/<usaha_id>', tulis.relatif === `data/ekspor/${usahaId}/dashboard-uji.png`, tulis.relatif);
	cek('berkas lolos pemeriksaan gambar keluar', periksaBerkasKeluar(tulis.berkas, 'gambar').mime === 'image/png', periksaBerkasKeluar(tulis.berkas, 'gambar').mime);

	if (!pySiap) {
		lewati('PNG terbuka di Pillow', 'Python + Pillow tidak tersedia');
	} else {
		const cekPy = python(`from PIL import Image
im = Image.open(${JSON.stringify(berkasPng)})
im.load()
simpan({"lebar": im.width, "tinggi": im.height, "mode": im.mode, "format": im.format})`);
		cek('Pillow bisa membuka PNG', !cekPy.galat, cekPy.galat);
		cek('PNG lebar 1080 px', cekPy.data?.lebar === 1080, cekPy.data?.lebar);
		cek('PNG tinggi wajar (> 700 px)', (cekPy.data?.tinggi ?? 0) > 700, cekPy.data?.tinggi);
		cek('PNG mode RGB/RGBA', ['RGB', 'RGBA'].includes(cekPy.data?.mode ?? ''), cekPy.data?.mode);
		cek('PNG format benar', cekPy.data?.format === 'PNG', cekPy.data?.format);
	}
}

// ---------------------------------------------------------------------------
bagian('pencatatan gagal: tidak ada penanda, tidak ada gambar');
{
	// Penanda sisa dari pencatatan data uji dibersihkan dulu, supaya yang
	// diperiksa benar-benar pengaruh tool yang gagal.
	koneksiBuku().prepare("DELETE FROM pengaturan WHERE usaha_id = ? AND kunci = 'dashboard_pending'").run(usahaId);
	cek('penanda awal kosong', !adaPenandaDashboard(usahaId), bacaPengaturan(usahaId, 'dashboard_pending'));

	// Kategori tidak dikenal -> tool membalas ok:false dan tidak menulis apa pun.
	const gagalTool = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'keluar',
		jumlah: 50_000,
		kategori: 'kategori-yang-tidak-ada-xyz',
		tanggal: TGL,
	});
	cek('tool gagal membalas ok:false', gagalTool.output.ok === false, gagalTool.output.kode);
	cek('tidak ada penanda setelah gagal', !adaPenandaDashboard(usahaId), bacaPengaturan(usahaId, 'dashboard_pending'));
	const kirim = await kirimDashboardSekali(usahaId, OWNER, TGL);
	cek('tidak ada gambar setelah gagal', kirim.terkirim === false && kirim.alasan === 'tidak_ada_pencatatan', kirim);
	cek('antrean gambar tetap kosong', jumlahGambar(OWNER) === 0, jumlahGambar(OWNER));
}

// ---------------------------------------------------------------------------
bagian('lima transaksi dalam satu balasan -> satu dashboard');
{
	// Bersihkan penanda sisa supaya hitungan mulai dari nol.
	const hapus = koneksiBuku().prepare("DELETE FROM pengaturan WHERE usaha_id = ? AND kunci = 'dashboard_pending'").run(usahaId);
	cek('penanda dibersihkan', hapus.changes >= 0, hapus.changes);

	// Lima pencatatan lewat tool sungguhan. Setiap tool yang berhasil menulis
	// penanda (di dalam kode tool), tetapi penanda itu hanya diambil SEKALI.
	const sebelum = jumlahGambar(OWNER);
	for (let i = 0; i < 5; i += 1) {
		const hasil = await jalankan(catatTransaksiTool(OWNER), {
			jenis: 'masuk',
			jumlah: 10_000 + i,
			kategori: 'penjualan',
			tanggal: TGL,
			keterangan: `Seri ${i + 1}`,
		});
		cek(`pencatatan seri ${i + 1} berhasil`, hasil.output.ok === true, hasil.output?.nomor);
	}
	cek('penanda ada setelah lima pencatatan', adaPenandaDashboard(usahaId), bacaPengaturan(usahaId, 'dashboard_pending'));

	const pertama = await kirimDashboardSekali(usahaId, OWNER, TGL);
	cek('dashboard pertama terkirim', pertama.terkirim === true, pertama);
	cek('satu gambar di antrean', jumlahGambar(OWNER) === sebelum + 1, jumlahGambar(OWNER));
	cek('penanda terhapus setelah kirim', !adaPenandaDashboard(usahaId), bacaPengaturan(usahaId, 'dashboard_pending'));

	const kedua = await kirimDashboardSekali(usahaId, OWNER, TGL);
	cek('panggilan kedua tidak mengirim apa pun', kedua.terkirim === false && kedua.alasan === 'tidak_ada_pencatatan', kedua);
	cek('antrean gambar tetap satu', jumlahGambar(OWNER) === sebelum + 1, jumlahGambar(OWNER));
}

// ---------------------------------------------------------------------------
bagian('penanda milik user lain tidak dipakai');
{
	tandaiDashboard(usahaId, OWNER);
	const lain = await kirimDashboardSekali(usahaId, LAIN, TGL);
	cek('user lain tidak mengirim', lain.terkirim === false && lain.alasan === 'bukan_pesan_ini', lain);
	cek('penanda pemilik tidak dihapus oleh user lain', adaPenandaDashboard(usahaId), bacaPengaturan(usahaId, 'dashboard_pending'));
	cek('antrean gambar user lain kosong', jumlahGambar(LAIN) === 0, jumlahGambar(LAIN));

	// Penanda kedaluwarsa: sisa balasan yang lama tidak boleh menempel.
	const tua = Date.now() - 10 * 60 * 1000;
	koneksiBuku()
		.prepare("UPDATE pengaturan SET nilai = ? WHERE usaha_id = ? AND kunci = 'dashboard_pending'")
		.run(`${tua}|${OWNER}`, usahaId);
	const kadaluwarsa = await kirimDashboardSekali(usahaId, OWNER, TGL);
	cek('penanda kedaluwarsa dibuang', kadaluwarsa.terkirim === false && kadaluwarsa.alasan === 'penanda_kedaluwarsa', kadaluwarsa);
	cek('penanda lama sudah hilang', !adaPenandaDashboard(usahaId), bacaPengaturan(usahaId, 'dashboard_pending'));
}

// ---------------------------------------------------------------------------
bagian('mode mati: benar-benar tidak mengirim');
{
	const sebelum = jumlahGambar(OWNER);
	const matikan = await jalankan(dashboardTool(OWNER), { kirim: false });
	cek('tool dashboard kirim:false berhasil', matikan.output.ok === true && matikan.output.aktif === false, matikan.output);
	cek('pengaturan tersimpan mati', dashboardAktif(usahaId) === false, bacaPengaturan(usahaId, 'dashboard_kirim'));
	cek('audit mencatat pematian', Boolean(
		koneksiBuku().prepare("SELECT id FROM audit WHERE usaha_id = ? AND aksi = 'dashboard:mati'").get(usahaId),
	), true);

	// Pencatatan tetap jalan; penanda tidak boleh muncul.
	const transaksi = await jalankan(catatTransaksiTool(OWNER), {
		jenis: 'masuk',
		jumlah: 100_000,
		kategori: 'penjualan',
		tanggal: TGL,
		keterangan: 'Setelah mode mati',
	});
	cek('pencatatan tetap berhasil', transaksi.output.ok === true, transaksi.output?.nomor);
	cek('tidak ada penanda saat mati', !adaPenandaDashboard(usahaId), bacaPengaturan(usahaId, 'dashboard_pending'));

	const kirim = await kirimDashboardSekali(usahaId, OWNER, TGL);
	cek('tidak ada gambar saat mati', kirim.terkirim === false, kirim);
	cek('antrean gambar tidak bertambah', jumlahGambar(OWNER) === sebelum, jumlahGambar(OWNER));

	// Nyalakan lagi: dashboard kembali terkirim.
	const nyalakan = await jalankan(dashboardTool(OWNER), { kirim: true });
	cek('tool dashboard kirim:true berhasil', nyalakan.output.ok === true && nyalakan.output.aktif === true, nyalakan.output);
	tandaiDashboard(usahaId, OWNER);
	const lagi = await kirimDashboardSekali(usahaId, OWNER, TGL);
	cek('gambar terkirim lagi setelah dinyalakan', lagi.terkirim === true, lagi);
	cek('antrean gambar bertambah satu', jumlahGambar(OWNER) === sebelum + 1, jumlahGambar(OWNER));
}

// ---------------------------------------------------------------------------
bagian('tool dashboard menolak nomor tak terdaftar');
{
	const asing = await jalankan(dashboardTool(LAIN), { kirim: false });
	cek('nomor asing ditolak', asing.output.ok === false && asing.output.kode === 'belum_terdaftar', asing.output);
	cek('pilihan pemilik tidak berubah', dashboardAktif(usahaId) === true, bacaPengaturan(usahaId, 'dashboard_kirim'));
}

// ---------------------------------------------------------------------------
bagian('kesimpulan');
console.log(`\n${gagal === 0 ? 'SEMUA LULUS' : 'ADA YANG GAGAL'} — gagal: ${gagal}, dilewati: ${dilewati}`);
try {
	tutupBukuDb();
} catch {
	// sudah tertutup
}
try {
	closeMemori();
} catch {
	// sudah tertutup
}
process.exit(gagal === 0 ? 0 : 1);

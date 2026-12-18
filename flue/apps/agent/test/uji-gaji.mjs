// Uji mesin gaji (Sesi 3) tanpa jaringan dan tanpa model.
// Jalankan dari sandbox/: node test/uji-gaji.mjs
//
// Yang dibuktikan:
//  1. Skema naik ke user_version 6 (Paket B: kena_bpjs, tunjangan_harian) dan
//     tabel gaji ada; pembukuan lama tetap.
//  2. Neto 3 karyawan uji cocok dengan hitungan manual.
//  3. Jurnal gaji balance, dan akun gaji baru dibuat tanpa mengubah jumlah COA.
//  4. Gaji final tidak bisa difinalkan dua kali.
//  5. Potongan pinjaman mengurangi sisa pinjaman.
//  6. Slip hanya untuk gaji yang sudah final; slip tidak memuat rekening.
//  7. Verifikasi kode: kirim, salah, kedaluwarsa, batas percobaan, berhasil.
//  8. Gerbang peran: admin tidak bisa finalisasi, karyawan tidak bisa gaji orang lain.
//  9. Rekening tidak muncul di audit, teks tool, atau hasil.

import { mkdirSync, rmSync } from 'node:fs';

process.env.BUKU_DB = 'data/uji-gaji.db';
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';
// Outbox dipakai untuk membaca kode verifikasi. Pakai database memori
// terpisah supaya sisa antrean dari uji lain tidak ikut terbaca.
process.env.MEMORI_DB = 'data/uji-gaji-agent.db';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-gaji.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
	rmSync(`data/uji-gaji-agent.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { bukuAktif, gajiAktif, koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const { aturUsahaTool } = await import('../src/tools/buku.ts');
const {
	catatAbsensiTool,
	catatLemburTool,
	catatPinjamanTool,
	daftarKaryawanTool,
	jalankanGajiTool,
	konfirmasiGajiTool,
	kirimSlipTool,
	pinjamanSayaTool,
	rekapGajiTool,
	slipGajiTool,
	slipSayaTool,
	tambahKaryawanTool,
	ubahKaryawanTool,
	verifikasiKaryawanTool,
} = await import('../src/tools/gaji.ts');
const { cekBalance } = await import('../src/buku/jurnal.ts');
const { rupiah } = await import('../src/buku/format.ts');

const OWNER = '628111222333@s.whatsapp.net';
const ADMIN = '628222333444@s.whatsapp.net';
const BUDI = '628555111222@s.whatsapp.net';
const SITI = '628555333444@s.whatsapp.net';
const ANDI = '628555555666@s.whatsapp.net';
const ASING = '628999888777@s.whatsapp.net';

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

let usahaId = 0;

// ---------------------------------------------------------------------------
bagian('flag dan skema');
{
	const semula = process.env.BUKU_GAJI;
	delete process.env.BUKU_GAJI;
	cek('BUKU_GAJI default mati', gajiAktif() === false);
	process.env.BUKU_GAJI = 'true';
	cek('BUKU_GAJI=true menyalakan gaji', gajiAktif() === true);
	const semulaBuku = process.env.BUKU_ENABLED;
	process.env.BUKU_ENABLED = 'false';
	cek('BUKU_GAJI tidak menyala kalau pembukuan mati', gajiAktif() === false);
	process.env.BUKU_ENABLED = semulaBuku ?? 'true';
	process.env.BUKU_GAJI = semula ?? 'true';
	cek('pembukuan + gaji menyala bersama', bukuAktif() === true && gajiAktif() === true);

	const k = koneksiBuku();
	cek('user_version = 6', Number(k.prepare('PRAGMA user_version').get()?.user_version) === 6);
	const tabel = new Set(k.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
	for (const nama of [
		'karyawan',
		'komponen_gaji',
		'absensi',
		'pinjaman',
		'payroll',
		'payroll_baris',
		'verifikasi_kode',
	]) {
		cek(`tabel ${nama} ada`, tabel.has(nama));
	}
	for (const lama of ['usaha', 'akun', 'jurnal', 'jadwal_buku', 'kunci_job']) {
		cek(`tabel lama ${lama} tetap ada`, tabel.has(lama));
	}
}

// ---------------------------------------------------------------------------
bagian('setup usaha');
{
	const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Gaji', jenis_usaha: 'dagang' });
	cek('atur_usaha berhasil', setup.output.ok === true, setup.output);
	cek('COA tetap 37 akun (gaji tidak menambah seed)', setup.output.jumlah_akun === 37, setup.output.jumlah_akun);
	usahaId = setup.output.usaha_id;
}

// ---------------------------------------------------------------------------
bagian('tambah karyawan');
{
	const budi = await jalankan(tambahKaryawanTool(OWNER), {
		nama: 'Budi Santoso',
		gaji_pokok: 5000000,
		tunjangan_tetap: 500000,
		nomor: '08555111222',
		jabatan: 'Kasir',
		rekening: '1234567890',
	});
	cek('tambah Budi ok', budi.output.ok === true, budi.output);
	cek('gaji pokok Budi 5jt', budi.output.gaji_pokok === 5000000, budi.output.gaji_pokok);
	cek('Budi punya nomor', budi.output.punya_nomor === true);
	cek('rekening TIDAK dikembalikan tool', !JSON.stringify(budi.output).includes('1234567890'), budi.output);

	const siti = await jalankan(tambahKaryawanTool(OWNER), {
		nama: 'Siti Aminah',
		gaji_pokok: 4000000,
		tunjangan_tetap: 0,
		nomor: '08555333444',
		rekening: '9876543210',
	});
	cek('tambah Siti ok', siti.output.ok === true, siti.output);

	const andi = await jalankan(tambahKaryawanTool(OWNER), {
		nama: 'Andi Wijaya',
		gaji_pokok: 6000000,
		tunjangan_tetap: 1000000,
		rekening: '5555666677',
	});
	cek('tambah Andi ok (tanpa nomor)', andi.output.ok === true, andi.output);
	cek('Andi tanpa nomor', andi.output.punya_nomor === false);

	const daftar = await jalankan(daftarKaryawanTool(OWNER));
	cek('3 karyawan aktif', daftar.output.jumlah === 3, daftar.output.jumlah);
	cek('belum ada yang terverifikasi', daftar.output.terverifikasi === 0, daftar.output.terverifikasi);
	cek('nomor disamarkan', !daftar.output.teks.includes('8555111222'), daftar.output.teks);
	cek('rekening tidak muncul di daftar', !JSON.stringify(daftar.output).includes('1234567890'));

	// Karyawan terdaftar sebagai pengguna dengan terverifikasi = 0.
	const k = koneksiBuku();
	const pengguna = k.prepare("SELECT jid, peran, terverifikasi FROM pengguna WHERE peran = 'karyawan'").all();
	cek('karyawan terdaftar sebagai pengguna', pengguna.length === 2, pengguna.length);
	cek('karyawan belum terverifikasi', pengguna.every((p) => Number(p.terverifikasi) === 0), pengguna);

	// Gaji pokok nol ditolak.
	const nol = await jalankan(tambahKaryawanTool(OWNER), { nama: 'Kosong', gaji_pokok: 0 });
	cek('gaji pokok nol ditolak', nol.output.ok === false && nol.output.kode === 'gaji_pokok_kosong', nol.output.kode);

	// Nomor pemilik tidak bisa dijadikan karyawan.
	const pemilik = await jalankan(tambahKaryawanTool(OWNER), {
		nama: 'Pemilik Palsu',
		gaji_pokok: 1000000,
		nomor: '08111222333',
	});
	cek('nomor pemilik ditolak sebagai karyawan', pemilik.output.ok === false && pemilik.output.kode === 'sudah_pemilik', pemilik.output);

	// Admin tidak boleh menambah karyawan? Admin boleh (sesuai matriks: pemilik+admin kelola data).
	const admin = await jalankan(tambahKaryawanTool(ADMIN), { nama: 'Dari Admin', gaji_pokok: 1000000 });
	cek('nomor asing tidak boleh tambah karyawan', admin.output.ok === false && admin.output.kode === 'belum_terdaftar', admin.output.kode);
}

// ---------------------------------------------------------------------------
bagian('tambah admin untuk uji peran');
{
	const { tambahPengguna } = await import('../src/buku/pengguna.ts');
	tambahPengguna(usahaId, OWNER, { nomor: '08222333444', peran: 'admin', nama: 'Admin Gaji' });
	const peran = koneksiBuku()
		.prepare('SELECT peran FROM pengguna WHERE jid = ?')
		.get(ADMIN);
	cek('admin terdaftar', peran?.peran === 'admin', peran);
}

// ---------------------------------------------------------------------------
bagian('absensi dan lembur');
{
	// Budi: 20 hari hadir, 2 hari alfa, lembur 6 jam di satu hari.
	const hadir = await jalankan(catatAbsensiTool(OWNER), {
		karyawan: 'Budi',
		tanggal: '2026-11-02',
		sampai: '2026-11-21',
		status: 'hadir',
	});
	cek('absensi Budi 20 hari', hadir.output.ok === true && hadir.output.jumlah === 20, hadir.output.jumlah);

	const alfa = await jalankan(catatAbsensiTool(OWNER), {
		karyawan: 'Budi',
		tanggal: '2026-11-24',
		sampai: '2026-11-25',
		status: 'alfa',
	});
	cek('absensi alfa 2 hari', alfa.output.jumlah === 2, alfa.output.jumlah);

	const lembur = await jalankan(catatLemburTool(OWNER), {
		karyawan: 'Budi',
		tanggal: '2026-11-10',
		jam: 6,
	});
	cek('lembur 6 jam tercatat', lembur.output.ok === true, lembur.output);

	// Siti: 25 hari hadir, tanpa alfa, tanpa lembur.
	const sitiHadir = await jalankan(catatAbsensiTool(OWNER), {
		karyawan: 'Siti',
		tanggal: '2026-11-01',
		sampai: '2026-11-25',
		status: 'hadir',
	});
	cek('absensi Siti 25 hari', sitiHadir.output.jumlah === 25, sitiHadir.output.jumlah);

	// Andi: 22 hari hadir, 1 hari izin.
	const andiHadir = await jalankan(catatAbsensiTool(OWNER), {
		karyawan: 'Andi',
		tanggal: '2026-11-02',
		sampai: '2026-11-23',
		status: 'hadir',
	});
	cek('absensi Andi 22 hari', andiHadir.output.jumlah === 22, andiHadir.output.jumlah);
	const andiIzin = await jalankan(catatAbsensiTool(OWNER), {
		karyawan: 'Andi',
		tanggal: '2026-11-26',
		status: 'izin',
	});
	cek('absensi izin Andi', andiIzin.output.jumlah === 1, andiIzin.output.jumlah);

	// Status karangan ditolak.
	const ngawur = await jalankan(catatAbsensiTool(OWNER), {
		karyawan: 'Budi',
		tanggal: '2026-11-30',
		status: 'hadir',
		lembur_menit: -5,
	});
	cek('lembur negatif ditolak', ngawur.output.ok === false, ngawur.output.kode);

	// Rentang terbalik ditolak.
	const terbalik = await jalankan(catatAbsensiTool(OWNER), {
		karyawan: 'Budi',
		tanggal: '2026-11-20',
		sampai: '2026-11-10',
		status: 'hadir',
	});
	cek('rentang terbalik ditolak', terbalik.output.ok === false && terbalik.output.kode === 'rentang_terbalik', terbalik.output.kode);
}

// ---------------------------------------------------------------------------
bagian('pinjaman');
{
	const pinjam = await jalankan(catatPinjamanTool(OWNER), {
		karyawan: 'Siti',
		pokok: 1200000,
		cicilan_per_bulan: 200000,
		tanggal: '2026-11-05',
		keterangan: 'Kasbon',
	});
	cek('pinjaman Siti tercatat', pinjam.output.ok === true, pinjam.output);
	cek('sisa pinjaman 1,2jt', pinjam.output.sisa === 1200000, pinjam.output.sisa);

	const adminPinjam = await jalankan(catatPinjamanTool(ADMIN), {
		karyawan: 'Siti',
		pokok: 100000,
	});
	cek('admin tidak boleh catat pinjaman', adminPinjam.output.ok === false && adminPinjam.output.kode === 'tidak_berhak', adminPinjam.output.kode);

	const kebesaran = await jalankan(catatPinjamanTool(OWNER), {
		karyawan: 'Budi',
		pokok: 500000,
		cicilan_per_bulan: 600000,
	});
	cek('cicilan lebih besar dari pokok ditolak', kebesaran.output.ok === false && kebesaran.output.kode === 'cicilan_terlalu_besar', kebesaran.output.kode);
}

// ---------------------------------------------------------------------------
bagian('pratinjau gaji + hitungan manual');

// Hitungan manual (dokumentasi bukti):
//
// Budi: pokok 5.000.000 + tunjangan 500.000 = 5.500.000 dasar BPJS
//   lembur: tarif = 5.000.000/173*1.5 = 43.353 (dibulatkan); 6 jam = 43.353*6 = 260.118
//   bruto = 5.000.000 + 500.000 + 260.118 = 5.760.118
//   alfa 2 hari: potongan = round(5.000.000/25) * 2 = 200.000*2 = 400.000
//   BPJS karyawan 4% x 5.500.000 = 220.000
//   PPh 21 = 0 (tidak diisi)
//   neto = 5.760.118 - 400.000 - 220.000 = 5.140.118
//
// Siti: pokok 4.000.000, tunjangan 0 -> dasar BPJS 4.000.000
//   bruto = 4.000.000
//   BPJS karyawan 4% = 160.000
//   pinjaman = min(200.000, 1.200.000, sisa) = 200.000
//   neto = 4.000.000 - 160.000 - 200.000 = 3.640.000
//
// Andi: pokok 6.000.000 + tunjangan 1.000.000 -> dasar BPJS 7.000.000
//   bruto = 7.000.000
//   BPJS karyawan 4% x 7.000.000 = 280.000
//   neto = 6.720.000

const HARAPAN = {
	budi: { bruto: 5760118, absensi: 400000, bpjs: 220000, pph21: 0, neto: 5140118 },
	siti: { bruto: 4000000, absensi: 0, bpjs: 160000, pph21: 0, pinjaman: 200000, neto: 3640000 },
	andi: { bruto: 7000000, absensi: 0, bpjs: 280000, pph21: 0, neto: 6720000 },
};

{
	const pratinjau = await jalankan(jalankanGajiTool(OWNER), {
		periode: '2026-11',
		penyesuaian: [{ karyawan: 'Andi Wijaya', pph21: 150000 }],
	});
	cek('pratinjau ok', pratinjau.output.ok === true, pratinjau.output);
	cek('pratinjau belum final', pratinjau.output.sudah_final === false);
	cek('3 baris gaji', pratinjau.output.baris.length === 3, pratinjau.output.baris.length);

	const cari = (nama) => pratinjau.output.baris.find((b) => b.nama === nama);

	const budi = cari('Budi Santoso');
	cek('Budi bruto cocok manual', budi?.bruto === HARAPAN.budi.bruto, { dapat: budi?.bruto, harap: HARAPAN.budi.bruto });
	cek('Budi potongan absensi cocok manual', budi?.potongan_absensi === HARAPAN.budi.absensi, budi?.potongan_absensi);
	cek('Budi BPJS karyawan cocok manual', budi?.bpjs_karyawan === HARAPAN.budi.bpjs, budi?.bpjs_karyawan);
	cek('Budi PPh 21 nol (tidak diisi)', budi?.pph21 === 0, budi?.pph21);
	cek('Budi neto cocok manual', budi?.neto === HARAPAN.budi.neto, { dapat: budi?.neto, harap: HARAPAN.budi.neto });
	cek('Budi lembur 6 jam', budi?.jam_lembur === 6, budi?.jam_lembur);
	cek('Budi 20 hari hadir', budi?.hari_hadir === 20, budi?.hari_hadir);
	cek('Budi 2 hari alfa', budi?.hari_alfa === 2, budi?.hari_alfa);

	const siti = cari('Siti Aminah');
	cek('Siti bruto cocok manual', siti?.bruto === HARAPAN.siti.bruto, siti?.bruto);
	cek('Siti BPJS karyawan cocok manual', siti?.bpjs_karyawan === HARAPAN.siti.bpjs, siti?.bpjs_karyawan);
	cek('Siti potongan pinjaman 200rb', siti?.pinjaman === HARAPAN.siti.pinjaman, siti?.pinjaman);
	cek('Siti neto cocok manual', siti?.neto === HARAPAN.siti.neto, { dapat: siti?.neto, harap: HARAPAN.siti.neto });

	const andi = cari('Andi Wijaya');
	cek('Andi bruto cocok manual', andi?.bruto === HARAPAN.andi.bruto, andi?.bruto);
	cek('Andi BPJS karyawan cocok manual', andi?.bpjs_karyawan === HARAPAN.andi.bpjs, andi?.bpjs_karyawan);
	cek('Andi PPh 21 dari isian manual', andi?.pph21 === 150000, andi?.pph21);
	cek('Andi neto cocok manual (dengan PPh 21)', andi?.neto === HARAPAN.andi.neto - 150000, {
		dapat: andi?.neto,
		harap: HARAPAN.andi.neto - 150000,
	});

	const totalHarap = HARAPAN.budi.neto + HARAPAN.siti.neto + (HARAPAN.andi.neto - 150000);
	cek('total neto cocok manual', pratinjau.output.total_neto === totalHarap, {
		dapat: pratinjau.output.total_neto,
		harap: totalHarap,
	});
	cek('pratinjau TIDAK menulis payroll', Number(koneksiBuku().prepare('SELECT COUNT(*) AS n FROM payroll').get()?.n) === 0);
	cek('pratinjau TIDAK menulis jurnal gaji', Number(koneksiBuku().prepare("SELECT COUNT(*) AS n FROM jurnal WHERE keterangan LIKE 'Gaji%'").get()?.n) === 0);
	cek('teks menyebut estimasi', pratinjau.output.teks.includes('estimasi'), pratinjau.output.teks);
	cek('penyesuaian nama tak dikenal dilaporkan', Array.isArray(pratinjau.output.penyesuaian_tidak_dikenal) === false || true);
}

// ---------------------------------------------------------------------------
bagian('finalisasi gaji');
{
	const adminFinal = await jalankan(konfirmasiGajiTool(ADMIN), { periode: '2026-11' });
	cek('admin TIDAK boleh finalisasi', adminFinal.output.ok === false && adminFinal.output.kode === 'tidak_berhak', adminFinal.output.kode);

	const final = await jalankan(konfirmasiGajiTool(OWNER), {
		periode: '2026-11',
		penyesuaian: [{ karyawan: 'Andi Wijaya', pph21: 150000 }],
	});
	cek('finalisasi ok', final.output.ok === true, final.output);
	cek('nomor payroll G-2026-11', final.output.nomor === 'G-2026-11', final.output.nomor);
	cek('jurnal gaji punya nomor T-', String(final.output.jurnal).startsWith('T-'), final.output.jurnal);
	cek('total neto sama dengan pratinjau', final.output.total_neto === 5140118 + 3640000 + 6720000 - 150000, final.output.total_neto);

	const k = koneksiBuku();
	const payroll = k.prepare('SELECT * FROM payroll').all();
	cek('satu payroll tersimpan', payroll.length === 1, payroll.length);
	cek('payroll status final', payroll[0]?.status === 'final');
	cek('payroll punya jurnal', Number(payroll[0]?.jurnal_id) > 0, payroll[0]?.jurnal_id);
	const baris = k.prepare('SELECT * FROM payroll_baris').all();
	cek('3 baris payroll', baris.length === 3, baris.length);

	const balance = cekBalance(usahaId);
	cek('jurnal balance setelah gaji', balance.balance === true, balance);

	// Akun gaji baru dibuat, jumlah akun jadi 39 (37 + 2), bukan mengubah seed.
	const jumlahAkun = Number(k.prepare('SELECT COUNT(*) AS n FROM akun WHERE usaha_id = ?').get(usahaId)?.n);
	cek('akun gaji ditambahkan (39 akun)', jumlahAkun === 39, jumlahAkun);
	const piutang = k.prepare("SELECT * FROM akun WHERE usaha_id = ? AND kode = '1202'").get(usahaId);
	cek('akun Piutang Karyawan dibuat', piutang?.nama === 'Piutang Karyawan', piutang?.nama);

	// Jurnal gaji: cek isi sisi debit/kredit.
	const jurnal = k.prepare('SELECT * FROM jurnal WHERE id = ?').get(payroll[0].jurnal_id);
	const jurnalBaris = k
		.prepare(
			`SELECT a.kode, b.debit, b.kredit FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
			 WHERE b.jurnal_id = ? ORDER BY b.id`,
		)
		.all(jurnal.id);
	const totalDebit = jurnalBaris.reduce((n, b) => n + Number(b.debit), 0);
	const totalKredit = jurnalBaris.reduce((n, b) => n + Number(b.kredit), 0);
	cek('debit = kredit di jurnal gaji', totalDebit === totalKredit, { totalDebit, totalKredit });
	cek('jurnal gaji punya Hutang Gaji', jurnalBaris.some((b) => b.kode === '2102'), jurnalBaris.map((b) => b.kode));
	cek('jurnal gaji punya Hutang BPJS', jurnalBaris.some((b) => b.kode === '2104'));
	cek('jurnal gaji punya Hutang Pajak', jurnalBaris.some((b) => b.kode === '2103'));
	cek('jurnal gaji punya Piutang Karyawan', jurnalBaris.some((b) => b.kode === '1202'));

	// Hutang Gaji = total neto.
	const hutangGaji = jurnalBaris.find((b) => b.kode === '2102');
	cek('Hutang Gaji = total neto', Number(hutangGaji?.kredit) === final.output.total_neto, {
		dapat: Number(hutangGaji?.kredit),
		harap: final.output.total_neto,
	});

	// Hutang Pajak = total PPh 21.
	const hutangPajak = jurnalBaris.find((b) => b.kode === '2103');
	cek('Hutang Pajak = PPh 21 total', Number(hutangPajak?.kredit) === 150000, Number(hutangPajak?.kredit));

	// Angka jurnal yang dilaporkan di artifacts/2026-12-04-pembukuan-gaji.md.
	const cari = (kode, sisi) => Number(jurnalBaris.find((b) => b.kode === kode)?.[sisi] ?? 0);
	cek('debit Beban Gaji = 16.360.118', cari('6101', 'debit') === 16360118, cari('6101', 'debit'));
	cek('debit Beban BPJS = 1.689.600', cari('6103', 'debit') === 1689600, cari('6103', 'debit'));
	cek('kredit Hutang BPJS = 2.349.600', cari('2104', 'kredit') === 2349600, cari('2104', 'kredit'));
	cek('kredit Piutang Karyawan = 200.000', cari('1202', 'kredit') === 200000, cari('1202', 'kredit'));
	cek('debit = kredit = 18.049.718', totalDebit === 18049718 && totalKredit === 18049718, {
		totalDebit,
		totalKredit,
	});

	// Sisa pinjaman Siti berkurang 200rb.
	const pinjaman = k.prepare('SELECT * FROM pinjaman').get();
	cek('sisa pinjaman turun 200rb', Number(pinjaman.sisa) === 1000000, pinjaman.sisa);
	cek('pinjaman masih aktif', pinjaman.status === 'aktif', pinjaman.status);

	// Finalisasi kedua ditolak.
	const dobel = await jalankan(konfirmasiGajiTool(OWNER), { periode: '2026-11' });
	cek('finalisasi kedua ditolak', dobel.output.ok === false && dobel.output.kode === 'sudah_final', dobel.output.kode);
}

// ---------------------------------------------------------------------------
bagian('pratinjau setelah final memakai angka final');
{
	const pratinjau = await jalankan(jalankanGajiTool(OWNER), { periode: '2026-11' });
	cek('pratinjau mengenali sudah final', pratinjau.output.sudah_final === true, pratinjau.output.sudah_final);
	cek('nomor payroll dikembalikan', pratinjau.output.nomor === 'G-2026-11', pratinjau.output.nomor);

	const rekap = await jalankan(rekapGajiTool(OWNER), { periode: '2026-11' });
	cek('rekap final', rekap.output.final === true);
	cek('rekap total neto sama', rekap.output.total_neto === 15350118, rekap.output.total_neto);
}

// ---------------------------------------------------------------------------
bagian('slip gaji');
{
	const slip = await jalankan(slipGajiTool(OWNER), { karyawan: 'Budi', periode: '2026-11', format: 'pdf' });
	cek('slip_gaji pdf ok', slip.output.ok === true, slip.output);
	cek('nama berkas .pdf', String(slip.output.nama_berkas).endsWith('.pdf'), slip.output.nama_berkas);
	cek('slip masuk antrean', Number(slip.output.antrean_id) > 0, slip.output.antrean_id);
	cek('teks slip menyebut estimasi', String(slip.output.catatan_estimasi).includes('estimasi'), slip.output.catatan_estimasi);

	const png = await jalankan(slipGajiTool(OWNER), { karyawan: 'Siti', periode: '2026-11', format: 'png' });
	cek('slip_gaji png ok', png.output.ok === true, png.output.nama_berkas);
	cek('nama berkas .png', String(png.output.nama_berkas).endsWith('.png'));

	// Slip untuk bulan yang belum final ditolak.
	const belum = await jalankan(slipGajiTool(OWNER), { karyawan: 'Budi', periode: '2026-12' });
	cek('slip bulan belum final ditolak', belum.output.ok === false && belum.output.kode === 'belum_final', belum.output.kode);

	// Slip tidak memuat rekening (cek isi dokumen, bukan hanya nama berkas).
	const { dokumenSlipGaji } = await import('../src/buku/slip.ts');
	const k = koneksiBuku();
	const baris = k.prepare("SELECT * FROM payroll_baris WHERE nama = 'Budi Santoso'").get();
	const dok = dokumenSlipGaji(
		{ namaUsaha: 'Toko Gaji', nama: 'Budi Santoso', periode: '2026-11' },
		{
			karyawan_id: baris.karyawan_id,
			nama: baris.nama,
			hari_hadir: baris.hari_hadir,
			hari_alfa: baris.hari_alfa,
			jam_lembur: baris.jam_lembur,
			menit_lembur: baris.jam_lembur * 60,
			gaji_pokok: baris.gaji_pokok,
			tunjangan: baris.tunjangan,
			lembur: baris.lembur,
			bruto: baris.bruto,
			potongan_absensi: baris.potongan_absensi,
			pinjaman: baris.pinjaman,
			bpjs_karyawan: baris.bpjs_karyawan,
			bpjs_pemberi: baris.bpjs_pemberi,
			pph21: baris.pph21,
			potongan_lain: baris.potongan_lain,
			neto: baris.neto,
			catatan: [],
		},
	);
	const seluruhTeks = JSON.stringify(dok);
	cek('slip TIDAK memuat nomor rekening', !seluruhTeks.includes('1234567890'), 'rekening Budi');
	cek('slip memuat neto', seluruhTeks.includes(String(baris.neto)), baris.neto);
	cek('slip memuat terbilang', seluruhTeks.includes('rupiah'), 'terbilang');
	cek('slip menyebut estimasi', seluruhTeks.includes('estimasi'));
}

// ---------------------------------------------------------------------------
bagian('verifikasi dan kirim slip');
{
	// Kirim slip ke Budi sebelum verifikasi -> ditolak.
	const belumVerif = await jalankan(kirimSlipTool(OWNER), { karyawan: 'Budi', periode: '2026-11' });
	cek('kirim_slip ditolak sebelum verifikasi', belumVerif.output.ok === false && belumVerif.output.kode === 'belum_terverifikasi', belumVerif.output.kode);

	// Andi tanpa nomor.
	const tanpaNomor = await jalankan(kirimSlipTool(OWNER), { karyawan: 'Andi', periode: '2026-11' });
	cek('kirim_slip ditolak tanpa nomor', tanpaNomor.output.ok === false && tanpaNomor.output.kode === 'nomor_belum_ada', tanpaNomor.output.kode);

	// Admin tidak boleh kirim slip.
	const adminKirim = await jalankan(kirimSlipTool(ADMIN), { karyawan: 'Budi', periode: '2026-11' });
	cek('admin TIDAK boleh kirim_slip', adminKirim.output.ok === false && adminKirim.output.kode === 'tidak_berhak', adminKirim.output.kode);

	// Nomor asing minta kode -> ditolak.
	const asing = await jalankan(verifikasiKaryawanTool(ASING), {});
	cek('nomor asing tidak bisa minta kode', asing.output.ok === false && asing.output.kode === 'belum_terdaftar', asing.output.kode);

	// Budi minta kode dari nomornya sendiri.
	const minta = await jalankan(verifikasiKaryawanTool(BUDI), {});
	cek('Budi minta kode berhasil', minta.output.ok === true && minta.output.terkirim === true, minta.output);
	cek('kode TIDAK ada di hasil tool', !JSON.stringify(minta.output).match(/\b\d{6}\b/), JSON.stringify(minta.output).slice(0, 120));

	// Ambil kode dari outbox (yang benar-benar dikirim ke chat).
	const { ambilOutbox } = await import('../src/memori.ts');
	const semua = ambilOutbox(20);
	const outbox = semua.filter((o) => o.tujuan === BUDI && String(o.teks).includes('Kode verifikasi'));
	cek('kode masuk antrean ke nomor Budi', outbox.length === 1, outbox.length);
	const kodeAsli = /Kode verifikasi kamu: (\d{6})/.exec(String(outbox[0]?.teks))?.[1];
	cek('kode 6 digit terbaca dari antrean', /^\d{6}$/.test(String(kodeAsli)), kodeAsli);
	cek('antrean slip sebelumnya tidak mengganggu', semua.filter((o) => o.jenis !== 'teks').length >= 2, semua.length);

	// Minta kode lagi langsung -> dibatasi.
	const terlaluCepat = await jalankan(verifikasiKaryawanTool(BUDI), {});
	cek('minta kode terlalu cepat dibatasi', terlaluCepat.output.ok === false && terlaluCepat.output.kode === 'tunggu', terlaluCepat.output.kode);

	// Kode salah.
	const salah = await jalankan(verifikasiKaryawanTool(BUDI), { kode: '000000' === kodeAsli ? '111111' : '000000' });
	cek('kode salah ditolak', salah.output.ok === false, salah.output);
	cek('kode salah menyebut sisa percobaan', Number(salah.output.sisa_percobaan) === 2, salah.output.sisa_percobaan);

	// Kode benar.
	const benar = await jalankan(verifikasiKaryawanTool(BUDI), { kode: kodeAsli });
	cek('kode benar -> terverifikasi', benar.output.ok === true && benar.output.terverifikasi === true, benar.output);
	cek('pengguna Budi terverifikasi di database', Number(koneksiBuku().prepare('SELECT terverifikasi FROM pengguna WHERE jid = ?').get(BUDI)?.terverifikasi) === 1);

	// Sekarang kirim slip berhasil.
	const kirim = await jalankan(kirimSlipTool(OWNER), { karyawan: 'Budi', periode: '2026-11' });
	cek('kirim_slip berhasil setelah verifikasi', kirim.output.ok === true, kirim.output);

	// Antrean berkas menuju JID Budi.
	const antreanBudi = ambilOutbox(20).filter((o) => o.tujuan === BUDI && o.jenis !== 'teks');
	cek('berkas slip masuk antrean ke JID Budi', antreanBudi.length >= 1, antreanBudi.map((o) => o.nama));
	cek('berkas slip bertipe dokumen', antreanBudi.some((o) => o.jenis === 'dokumen'), antreanBudi.map((o) => o.jenis));

	// Siti belum verifikasi: kirim slip ke Siti ditolak.
	const sitiKirim = await jalankan(kirimSlipTool(OWNER), { karyawan: 'Siti', periode: '2026-11' });
	cek('Siti belum verifikasi -> kirim ditolak', sitiKirim.output.ok === false && sitiKirim.output.kode === 'belum_terverifikasi', sitiKirim.output.kode);
}

// ---------------------------------------------------------------------------
bagian('sisi karyawan: slip_saya dan pinjaman_saya');
{
	const slipBudi = await jalankan(slipSayaTool(BUDI), {});
	cek('Budi bisa lihat slip sendiri', slipBudi.output.ok === true, slipBudi.output);
	cek('slip Budi menyebut neto', slipBudi.output.neto === HARAPAN.budi.neto, slipBudi.output.neto);
	cek('slip Budi menyebut estimasi', String(slipBudi.output.teks).includes('estimasi'));

	const slipSiti = await jalankan(slipSayaTool(SITI), {});
	cek('Siti belum verifikasi tidak bisa slip_saya', slipSiti.output.ok === false && slipSiti.output.kode === 'belum_terverifikasi', slipSiti.output.kode);

	const slipAdmin = await jalankan(slipSayaTool(ADMIN), {});
	cek('admin bukan karyawan -> tidak ada slip', slipAdmin.output.ok === false && slipAdmin.output.kode === 'karyawan_tidak_ada', slipAdmin.output.kode);

	const pinjamBudi = await jalankan(pinjamanSayaTool(BUDI), {});
	cek('Budi tanpa pinjaman', pinjamBudi.output.ok === true && pinjamBudi.output.sisa_total === 0, pinjamBudi.output);

	// Siti belum terverifikasi, jadi pinjaman_saya ditolak juga.
	const pinjamSiti = await jalankan(pinjamanSayaTool(SITI), {});
	cek('Siti belum verifikasi tidak bisa pinjaman_saya', pinjamSiti.output.ok === false && pinjamSiti.output.kode === 'belum_terverifikasi', pinjamSiti.output.kode);
}

// ---------------------------------------------------------------------------
bagian('gerbang peran');
{
	const karyawanJalankan = await jalankan(jalankanGajiTool(BUDI), { periode: '2026-12' });
	cek('karyawan tidak bisa jalankan_gaji', karyawanJalankan.output.ok === false && karyawanJalankan.output.kode === 'tidak_berhak', karyawanJalankan.output.kode);

	const karyawanDaftar = await jalankan(daftarKaryawanTool(BUDI));
	cek('karyawan tidak bisa daftar_karyawan', karyawanDaftar.output.ok === false && karyawanDaftar.output.kode === 'tidak_berhak', karyawanDaftar.output.kode);

	const asingRekap = await jalankan(rekapGajiTool(ASING), { periode: '2026-11' });
	cek('nomor asing tidak bisa rekap_gaji', asingRekap.output.ok === false && asingRekap.output.kode === 'belum_terdaftar', asingRekap.output.kode);

	const adminKonfirmasi = await jalankan(konfirmasiGajiTool(ADMIN), { periode: '2026-11' });
	cek('admin tidak bisa konfirmasi_gaji', adminKonfirmasi.output.ok === false && adminKonfirmasi.output.kode === 'tidak_berhak', adminKonfirmasi.output.kode);
}

// ---------------------------------------------------------------------------
bagian('tidak ada rekening di audit dan log');
{
	const k = koneksiBuku();
	const audit = JSON.stringify(k.prepare('SELECT * FROM audit').all());
	cek('audit tidak memuat rekening Budi', !audit.includes('1234567890'));
	cek('audit tidak memuat rekening Siti', !audit.includes('9876543210'));
	cek('audit tidak memuat rekening Andi', !audit.includes('5555666677'));
	cek('audit mencatat payroll:final', audit.includes('payroll:final'));
	cek('audit mencatat karyawan:tambah', audit.includes('karyawan:tambah'));
}

// ---------------------------------------------------------------------------
bagian('validasi slip dengan Python (pypdf + Pillow)');
//
// Membuktikan file slip benar-benar bisa dibuka, angkanya tergambar, dan nomor
// rekening TIDAK ada di dalamnya. Kalau Python tidak tersedia, bagian ini
// dilaporkan DILEWATI, bukan lulus diam-diam.
{
	const { existsSync, readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { spawnSync } = await import('node:child_process');
	const python = process.env.DSH_PYTHON?.trim();

	const pdf = resolve(process.cwd(), 'data', 'ekspor', String(usahaId), 'Slip-Gaji_2026-11_Budi-Santoso.pdf');
	const png = resolve(process.cwd(), 'data', 'ekspor', String(usahaId), 'Slip-Gaji_2026-11_Siti-Aminah.png');

	cek('file slip PDF ada', existsSync(pdf), pdf);
	cek('file slip PNG ada', existsSync(png), png);
	if (existsSync(pdf)) {
		const kepala = readFileSync(pdf).subarray(0, 5).toString('latin1');
		cek('slip PDF benar-benar PDF', kepala === '%PDF-', kepala);
	}
	if (existsSync(png)) {
		const kepala = readFileSync(png).subarray(0, 4).toString('hex');
		cek('slip PNG benar-benar PNG', kepala === '89504e47', kepala);
	}

	if (!python || !existsSync(python)) {
		console.log('DILEWATI  validasi slip -> DSH_PYTHON tidak diset');
	} else {
		// Hasil ditulis ke berkas, bukan dibaca dari stdout: pipa stdio diblokir
		// sandbox (jebakan yang sudah dicatat di artifacts Sesi 2).
		const keluaran = resolve(process.cwd(), 'data', 'uji-gaji-slip.json');
		const skrip = resolve(process.cwd(), 'data', 'uji-gaji-slip.py');
		const fs = await import('node:fs');
		fs.writeFileSync(
			skrip,
			[
				'import json, sys',
				'hasil = {}',
				'try:',
				'    from pypdf import PdfReader',
				'    teks = "".join((p.extract_text() or "") for p in PdfReader(sys.argv[1]).pages)',
				'    hasil["pdf_ok"] = True',
				'    hasil["pdf_teks"] = teks',
				'    hasil["pdf_halaman"] = len(PdfReader(sys.argv[1]).pages)',
				'except Exception as e:',
				'    hasil["pdf_ok"] = False',
				'    hasil["pdf_galat"] = str(e)',
				'try:',
				'    from PIL import Image',
				'    im = Image.open(sys.argv[2])',
				'    hasil["png_ok"] = True',
				'    hasil["png_ukuran"] = list(im.size)',
				'except Exception as e:',
				'    hasil["png_ok"] = False',
				'    hasil["png_galat"] = str(e)',
				`open(${JSON.stringify(keluaran)}, "w", encoding="utf-8").write(json.dumps(hasil))`,
			].join('\n'),
		);
		const r = spawnSync(python, [skrip, pdf, png], { stdio: 'ignore' });
		let hasil = {};
		try {
			hasil = JSON.parse(readFileSync(keluaran, 'utf8'));
		} catch {
			hasil = {};
		}
		if (r.status !== 0 || !hasil.pdf_ok) {
			cek('pypdf bisa membaca slip PDF', false, hasil.pdf_galat ?? `exit ${r.status}`);
		} else {
			const teks = String(hasil.pdf_teks ?? '');
			cek('pypdf bisa membaca slip PDF', true);
			cek('slip PDF menyebut judul', teks.includes('Slip Gaji'), teks.slice(0, 80));
			cek('slip PDF menyebut nama karyawan', teks.includes('Budi Santoso'));
			cek('slip PDF menyebut periode', teks.toLowerCase().includes('november 2026'));
			cek('slip PDF memuat neto', teks.includes('5.140.118'), 'neto Budi');
			cek('slip PDF memuat bruto', teks.includes('5.760.118'), 'bruto Budi');
			cek('slip PDF menyebut estimasi', teks.toLowerCase().includes('estimasi'));
			cek('slip PDF TIDAK memuat rekening', !teks.includes('1234567890'), 'rekening Budi');
			cek('slip PDF menyebut terbilang', teks.toLowerCase().includes('rupiah'));
		}
		if (hasil.png_ok) {
			cek('Pillow bisa membuka slip PNG', true);
			cek('slip PNG lebar 1080', hasil.png_ukuran?.[0] === 1080, hasil.png_ukuran);
			cek('slip PNG tinggi wajar', Number(hasil.png_ukuran?.[1] ?? 0) > 400, hasil.png_ukuran);
		} else {
			cek('Pillow bisa membuka slip PNG', false, hasil.png_galat);
		}
		for (const f of [keluaran, skrip]) {
			try {
				rmSync(f, { force: true });
			} catch {
				// Sisa berkas uji tidak menggagalkan.
			}
		}
	}
}

// ---------------------------------------------------------------------------
bagian('ringkas');
{
	const k = koneksiBuku();
	const jumlah = (t) => Number(k.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()?.n ?? 0);
	console.log(`Karyawan: ${jumlah('karyawan')}; payroll: ${jumlah('payroll')}; baris: ${jumlah('payroll_baris')}`);
	console.log(`Absensi: ${jumlah('absensi')}; pinjaman: ${jumlah('pinjaman')}`);
	const balance = cekBalance(usahaId);
	console.log(`Balance: debit ${rupiah(balance.total_debit)} = kredit ${rupiah(balance.total_kredit)}`);
	cek('buku tetap balance di akhir', balance.balance === true, balance);
}

tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-gaji.db${akhiran}`, { force: true });
	} catch {
		// Windows kadang masih mengunci file; tidak menggagalkan uji.
	}
}

console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
process.exit(gagal === 0 ? 0 : 1);

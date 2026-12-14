// Pembuat DATA DUMMY untuk uji cermin Google Sheets.
//
// Bukan bagian app; sekali pakai. Semua data ditulis lewat tool asli
// (atur_usaha, catat_transaksi, catat_penjualan, catat_faktur, ...), bukan
// INSERT tangan, supaya bentuknya sama persis dengan hasil chat sungguhan.
//
// Jalankan dari sandbox/: node buat-dummy.mjs

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const KELUAR = resolve('..', 'artifacts', 'data-dummy-2026-12-14');
rmSync(KELUAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(KELUAR, { recursive: true });

process.env.BUKU_DB = resolve(KELUAR, 'pembukuan.db');
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';
process.env.BUKU_SHEETS = 'false';

const OWNER1 = '628119356210@s.whatsapp.net'; // Warung Bu Sari (+ Dompet Pribadi)
const OWNER2 = '6282115426229@s.whatsapp.net'; // Kebun Pak Andi

const { aturUsahaTool, catatTransaksiTool, catatPenjualanTool, catatFakturTool, pilihBukuTool } =
	await import('./src/tools/buku.ts');
const { tambahPenggunaTool, saldoAwalTool, transferKasTool } = await import('./src/tools/buku-admin.ts');
const {
	tambahKaryawanBatchTool,
	catatAbsensiTool,
	catatLemburTool,
	catatPinjamanTool,
	konfirmasiGajiTool,
} = await import('./src/tools/gaji.ts');
const { tutupBukuDb, koneksiBuku } = await import('./src/buku/db.ts');

let gagal = 0;
function ok(label, hasil) {
	const o = hasil?.output ?? {};
	if (o.ok === true) {
		console.log(`OK   ${label}`);
		return o;
	}
	gagal += 1;
	console.log(`GAGAL ${label} -> ${JSON.stringify(o)}`);
	return o;
}
function judul(t) {
	console.log(`\n=== ${t} ===`);
}

// ---------------------------------------------------------------------------
judul('Buku 1: Warung Bu Sari (pemilik 628119356210)');
// ---------------------------------------------------------------------------
const b1 = ok(
	'atur_usaha baru',
	await aturUsahaTool(OWNER1).run({
		data: { nama: 'Warung Bu Sari', jenis_usaha: 'dagang', tipe_buku: 'usaha', baru: true },
	}),
);
const ID1 = b1.usaha_id;

ok(
	'admin 6282115426229 di buku 1',
	await tambahPenggunaTool(OWNER1).run({
		data: { nomor: '6282115426229', peran: 'admin', nama: 'Andi' },
	}),
);

// Saldo awal wajib lewat tool saldo_awal dengan tanggal lampau: `saldo_awal` di
// atur_usaha selalu bertanggal hari ini, sehingga transaksi November ditolak
// "saldo_minus".
ok(
	'saldo awal Kas 5.000.000 per 2026-11-01',
	await saldoAwalTool(OWNER1).run({
		data: {
			akun: [{ nama: 'Kas', jumlah: 15_000_000 }, { nama: 'Bank', jumlah: 45_000_000 }],
			tanggal: '2026-11-01',
			keterangan: 'modal awal warung',
		},
	}),
);

// --- November 2026 ---
ok(
	'beli kulakan 2026-11-02',
	await catatTransaksiTool(OWNER1).run({
		data: {
			jenis: 'keluar',
			jumlah: 12_000_000,
				kategori: 'Pembelian',
			tanggal: '2026-11-02',
			keterangan: 'kulakan sembako awal bulan',
		},
	}),
);
for (const [tgl, omzet, hpp, ket] of [
	['2026-11-05', 7_250_000, 4_900_000, 'jualan minggu pertama'],
	['2026-11-12', 7_850_000, 5_300_000, 'jualan pasar'],
	['2026-11-19', 7_420_000, 5_000_000, 'jualan minggu ketiga'],
	['2026-11-26', 8_100_000, 5_500_000, 'jualan akhir bulan'],
]) {
	ok(
		`penjualan ${tgl}`,
		await catatPenjualanTool(OWNER1).run({ data: { omzet, hpp, tanggal: tgl, keterangan: ket } }),
	);
}
ok(
	'listrik 2026-11-08',
	await catatTransaksiTool(OWNER1).run({
		data: { jenis: 'keluar', jumlah: 385_000, kategori: 'Listrik dan Air', tanggal: '2026-11-08' },
	}),
);
ok(
	'sewa 2026-11-10',
	await catatTransaksiTool(OWNER1).run({
		data: { jenis: 'keluar', jumlah: 1_500_000, kategori: 'Sewa', tanggal: '2026-11-10', keterangan: 'sewa kios November' },
	}),
);
ok(
	'transport 2026-11-20',
	await catatTransaksiTool(OWNER1).run({
		data: { jenis: 'keluar', jumlah: 240_000, kategori: 'Transport', tanggal: '2026-11-20', keterangan: 'bensin motor' },
	}),
);
ok(
	'faktur utang CV Sumber Makmur',
	await catatFakturTool(OWNER1).run({
		data: {
			arah: 'utang',
			pihak: 'CV Sumber Makmur',
			jumlah: 2_400_000,
			kategori: 'Pembelian',
			tanggal: '2026-11-15',
			tempo: '2026-12-15',
			keterangan: 'kulakan beras 20 karung',
		},
	}),
);

// --- Desember 2026 ---
ok(
	'beli kulakan 2026-12-01',
	await catatTransaksiTool(OWNER1).run({
		data: {
			jenis: 'keluar',
			jumlah: 13_000_000,
				kategori: 'Pembelian',
			tanggal: '2026-12-01',
			keterangan: 'kulakan awal Desember',
		},
	}),
);
for (const [tgl, omzet, hpp, ket] of [
	['2026-12-03', 7_975_000, 6_210_000, 'jualan ramai'],
	['2026-12-07', 7_480_000, 5_840_000, 'jualan mingguan'],
	['2026-12-10', 8_140_000, 6_330_000, 'jualan pasar'],
	['2026-12-13', 7_650_000, 5_970_000, 'jualan akhir pekan'],
]) {
	ok(
		`penjualan ${tgl}`,
		await catatPenjualanTool(OWNER1).run({ data: { omzet, hpp, tanggal: tgl, keterangan: ket } }),
	);
}
ok(
	'sewa 2026-12-09',
	await catatTransaksiTool(OWNER1).run({
		data: { jenis: 'keluar', jumlah: 1_500_000, kategori: 'Sewa', tanggal: '2026-12-09', keterangan: 'sewa kios Desember' },
	}),
);
ok(
	'listrik 2026-12-08',
	await catatTransaksiTool(OWNER1).run({
		data: { jenis: 'keluar', jumlah: 410_000, kategori: 'Listrik dan Air', tanggal: '2026-12-08' },
	}),
);
ok(
	'faktur piutang Toko Jaya',
	await catatFakturTool(OWNER1).run({
		data: {
			arah: 'piutang',
			pihak: 'Toko Jaya',
			jumlah: 1_800_000,
			kategori: 'Penjualan',
			tanggal: '2026-12-05',
			tempo: '2026-12-25',
			keterangan: 'bon sembako',
		},
	}),
);
ok(
	'transfer Bank -> Kas',
	await transferKasTool(OWNER1).run({
		data: { dari: 'Bank', ke: 'Kas', jumlah: 3_000_000, biaya_admin: 6_500, tanggal: '2026-12-11' },
	}),
);

// ---------------------------------------------------------------------------
judul('Karyawan + absensi + gaji (buku 1)');
// ---------------------------------------------------------------------------
ok(
	'3 karyawan',
	await tambahKaryawanBatchTool(OWNER1).run({
		data: {
			karyawan: [
				{
					nama: 'Siti Aminah',
					gaji_pokok: 2_100_000,
					tunjangan_tetap: 150_000,
					jabatan: 'Kasir',
					tanggal_masuk: '2025-03-01',
					tipe: 'bulanan',
					tarif_lembur: 18_000,
					status_ptkp: 'TK/0',
				},
				{
					nama: 'Budi Santoso',
					gaji_pokok: 2_300_000,
					jabatan: 'Pengangkut barang',
					tanggal_masuk: '2025-06-15',
					tipe: 'bulanan',
					tarif_lembur: 20_000,
					status_ptkp: 'K/1',
				},
				{
					nama: 'Rina Wati',
					gaji_pokok: 2_050_000,
					jabatan: 'Pramuniaga',
					tanggal_masuk: '2026-01-10',
					tipe: 'bulanan',
					tarif_lembur: 18_000,
					status_ptkp: 'TK/0',
				},
			],
		},
	}),
);
ok(
	'absensi November (Senin-Sabtu hadir, Minggu libur)',
	await catatAbsensiTool(OWNER1).run({
		data: {
			semua_karyawan: true,
			tanggal: '2026-11-01',
			sampai: '2026-11-30',
			pola: [
				{ hari: ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'], status: 'hadir' },
				{ hari: ['minggu'], status: 'libur' },
			],
			simpan: true,
		},
	}),
);
ok(
	'absensi Desember (sampai 13)',
	await catatAbsensiTool(OWNER1).run({
		data: {
			semua_karyawan: true,
			tanggal: '2026-12-01',
			sampai: '2026-12-13',
			pola: [
				{ hari: ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'], status: 'hadir' },
				{ hari: ['minggu'], status: 'libur' },
			],
			simpan: true,
		},
	}),
);
ok(
	'Rina alfa 2026-11-24',
	await catatAbsensiTool(OWNER1).run({
		data: { karyawan: 'Rina Wati', tanggal: '2026-11-24', status: 'alfa' },
	}),
);
ok(
	'lembur Budi 2026-11-14',
	await catatLemburTool(OWNER1).run({
		data: { karyawan: 'Budi Santoso', tanggal: '2026-11-14', jam: 3 },
	}),
);
ok(
	'pinjaman Siti',
	await catatPinjamanTool(OWNER1).run({
		data: {
			karyawan: 'Siti Aminah',
			pokok: 1_200_000,
			cicilan_per_bulan: 200_000,
			tanggal: '2026-11-10',
			keterangan: 'kasbon biaya sekolah',
		},
	}),
);
ok(
	'finalkan gaji November',
	await konfirmasiGajiTool(OWNER1).run({ data: { periode: '2026-11' } }),
);

// ---------------------------------------------------------------------------
judul('Buku 2: Kebun Pak Andi (pemilik 6282115426229)');
// ---------------------------------------------------------------------------
const b2 = ok(
	'atur_usaha baru (buku sendiri, walau admin di buku lain)',
	await aturUsahaTool(OWNER2).run({
		data: { nama: 'Kebun Pak Andi', jenis_usaha: 'dagang', tipe_buku: 'usaha', baru: true },
	}),
);
const ID2 = b2.usaha_id;

ok(
	'saldo awal Kas 2.500.000 per 2026-11-01',
	await saldoAwalTool(OWNER2).run({
		data: {
			akun: [{ nama: 'Kas', jumlah: 2_500_000 }],
			tanggal: '2026-11-01',
			keterangan: 'modal awal kebun',
		},
	}),
);
ok(
	'beli pupuk 2026-11-06',
	await catatTransaksiTool(OWNER2).run({
		data: { jenis: 'keluar', jumlah: 450_000, kategori: 'pupuk', tanggal: '2026-11-06', keterangan: 'pupuk urea 3 karung' },
	}),
);
ok(
	'beli bibit 2026-11-07',
	await catatTransaksiTool(OWNER2).run({
		data: { jenis: 'keluar', jumlah: 320_000, kategori: 'bibit', tanggal: '2026-11-07', keterangan: 'bibit padi 10 kg' },
	}),
);
ok(
	'panen 2026-11-18',
	await catatTransaksiTool(OWNER2).run({
		data: { jenis: 'masuk', jumlah: 8_200_000, kategori: 'panen', tanggal: '2026-11-18', keterangan: 'jual gabah kering' },
	}),
);
ok(
	'upah panen 2026-11-18',
	await catatTransaksiTool(OWNER2).run({
		data: { jenis: 'keluar', jumlah: 1_400_000, kategori: 'Gaji', tanggal: '2026-11-18', keterangan: 'upah 4 orang panen' },
	}),
);
ok(
	'beli pestisida 2026-12-02',
	await catatTransaksiTool(OWNER2).run({
		data: { jenis: 'keluar', jumlah: 185_000, kategori: 'pestisida', tanggal: '2026-12-02' },
	}),
);
ok(
	'panen 2026-12-10',
	await catatTransaksiTool(OWNER2).run({
		data: { jenis: 'masuk', jumlah: 6_450_000, kategori: 'panen', tanggal: '2026-12-10', keterangan: 'jual gabah' },
	}),
);
ok(
	'transfer Kas -> Bank',
	await transferKasTool(OWNER2).run({
		data: { dari: 'Kas', ke: 'Bank', jumlah: 4_000_000, tanggal: '2026-12-11' },
	}),
);

// ---------------------------------------------------------------------------
judul('Buku 3: Dompet Pribadi Sari (nomor SAMA dengan buku 1)');
// ---------------------------------------------------------------------------
const b3 = ok(
	'atur_usaha baru tipe pribadi',
	await aturUsahaTool(OWNER1).run({
		data: { nama: 'Dompet Pribadi Sari', tipe_buku: 'pribadi', jenis_usaha: 'campuran', baru: true },
	}),
);
const ID3 = b3.usaha_id;

ok(
	'saldo awal dompet 750.000',
	await saldoAwalTool(OWNER1).run({
		data: { akun: [{ nama: 'Kas', jumlah: 750_000 }], tanggal: '2026-11-01', keterangan: 'uang pribadi' },
	}),
);
ok(
	'prive 2026-11-25',
	await catatTransaksiTool(OWNER1).run({
		data: { jenis: 'keluar', jumlah: 300_000, kategori: 'Prive', tanggal: '2026-11-25', keterangan: 'keperluan rumah' },
	}),
);
ok(
	'prive 2026-12-06',
	await catatTransaksiTool(OWNER1).run({
		data: { jenis: 'keluar', jumlah: 175_000, kategori: 'Prive', tanggal: '2026-12-06', keterangan: 'bayar sekolah' },
	}),
);
// Kembali ke buku usaha supaya buku_aktif nomor 1 menunjuk buku usaha
// (kondisi yang paling sering dipakai saat uji di panel).
ok('pilih_buku kembali ke Warung Bu Sari', await pilihBukuTool(OWNER1).run({ data: { id: ID1 } }));

// ---------------------------------------------------------------------------
judul('Ringkasan isi database');
// ---------------------------------------------------------------------------
tutupBukuDb();
const k = koneksiBuku();
for (const t of [
	'usaha',
	'pengguna',
	'buku_aktif',
	'akun',
	'kategori',
	'jurnal',
	'jurnal_baris',
	'karyawan',
	'absensi',
	'pinjaman',
	'payroll',
	'payroll_baris',
	'faktur',
	'periode',
	'nomor_urut',
]) {
	const n = Number(k.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()?.n ?? 0);
	console.log(`  ${t.padEnd(16)} ${n}`);
}
for (const u of k.prepare('SELECT id, nama, pemilik_jid, tipe_buku FROM usaha ORDER BY id').all()) {
	console.log(`  buku #${u.id} ${u.nama} <- ${u.pemilik_jid} (${u.tipe_buku})`);
}
for (const j of k
	.prepare(
		`SELECT j.usaha_id AS id, COUNT(*) AS n, MIN(j.tanggal) AS dari, MAX(j.tanggal) AS sampai
		 FROM jurnal j GROUP BY j.usaha_id ORDER BY j.usaha_id`,
	)
	.all()) {
	console.log(`  jurnal buku #${j.id}: ${j.n} jurnal, ${j.dari} s/d ${j.sampai}`);
}
const tak = k
	.prepare(
		`SELECT j.id FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
		 GROUP BY j.id HAVING SUM(b.debit) <> SUM(b.kredit)`,
	)
	.all();
console.log(`  jurnal tidak balance: ${tak.length}`);
console.log(`  sidik integritas: ${k.prepare('PRAGMA integrity_check').get().integrity_check}`);
k.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
tutupBukuDb();

console.log(`\nSELESAI. gagal=${gagal}`);
console.log(`DB: ${resolve(KELUAR, 'pembukuan.db')}`);
console.log(`Buku: #${ID1} Warung Bu Sari, #${ID2} Kebun Pak Andi, #${ID3} Dompet Pribadi Sari`);
process.exit(gagal === 0 ? 0 : 1);





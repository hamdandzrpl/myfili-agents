// Bukti sebelum/sesudah untuk bug HPP.
// Jalankan dari sandbox/: node test/bukti-sebelum-sesudah-hpp.mjs
//
// Ini BUKAN uji lulus/gagal. Tujuannya menghasilkan angka pembanding untuk
// laporan artifacts/.
//
//   SEBELUM (cara lama yang dipakai model): penjualan dicatat lewat DUA
//   catat_transaksi — satu masuk omzet, satu keluar HPP. Kas berkurang dua
//   kali dan Persediaan tidak pernah turun.
//
//   SESUDAH (catat_penjualan): satu jurnal empat baris. Kas bertambah omzet,
//   Persediaan berkurang HPP.
//
// Setiap skenario dijalankan di PROSES TERPISAH, karena modul database
// menyimpan koneksi di level modul: mengganti BUKU_DB di tengah proses tidak
// mengganti koneksi yang sudah terbuka.

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const OMZET = 2_750_000;
const HPP = 2_100_000;
const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'bukti-hpp');

// ---------------------------------------------------------------------------
// Mode anak: jalankan satu skenario, cetak JSON hasilnya.
// ---------------------------------------------------------------------------
if (process.argv[2] === '--anak') {
	const skenario = process.argv[3];
	const OWNER = '628111222333@s.whatsapp.net';

	const toko = await import('../src/tools/buku.ts');
	const admin = await import('../src/tools/buku-admin.ts');
	const laporan = await import('../src/buku/laporan.ts');
	const jurnal = await import('../src/buku/jurnal.ts');
	const db = await import('../src/buku/db.ts');

	// Flue 3: run() mengembalikan string JSON, bukan { output }. Satu pembungkus di
	// sini menjaga semua asersi `.output` di bawah tetap berlaku; di Flue 2
	// hasilnya sudah { output } sehingga diteruskan apa adanya.
	const baca = (r) => {
		if (r === undefined) return {};
		if (typeof r !== 'string') return r;
		try {
			return { output: JSON.parse(r) };
		} catch {
			return { output: r };
		}
	};

	const jalankan = async (tool, data = {}) => baca(await tool.run({ data }));

	await jalankan(toko.aturUsahaTool(OWNER), { nama: `Bukti ${skenario}`, jenis_usaha: 'dagang' });
	await jalankan(admin.saldoAwalTool(OWNER), {
		akun: [
			{ nama: 'Kas', jumlah: 10_000_000 },
			{ nama: 'Persediaan', jumlah: 5_000_000 },
		],
		tanggal: '2026-11-01',
	});

	if (skenario === 'sebelum') {
		// Cara lama: omzet sebagai transaksi masuk, HPP sebagai transaksi keluar.
		await jalankan(toko.catatTransaksiTool(OWNER), {
			jenis: 'masuk',
			jumlah: OMZET,
			kategori: 'penjualan',
			tanggal: '2026-11-10',
			keterangan: 'Jual sembako (omzet)',
		});
		await jalankan(toko.catatTransaksiTool(OWNER), {
			jenis: 'keluar',
			jumlah: HPP,
			kategori: 'hpp',
			tanggal: '2026-11-10',
			keterangan: 'HPP barang terjual',
		});
	} else {
		await jalankan(toko.catatPenjualanTool(OWNER), {
			omzet: OMZET,
			hpp: HPP,
			tanggal: '2026-11-10',
			keterangan: 'Jual sembako (omzet + HPP)',
		});
	}

	const usahaId = 1;
	const saldo = (kode) =>
		Number(
			laporan.saldoAkun(usahaId, { sampai: '2026-11-30' }).find((a) => a.kode === kode)?.saldo ?? 0,
		);
	const lp = laporan.labaRugi(usahaId, '2026-11-01', '2026-11-30');
	const nr = laporan.neraca(usahaId, '2026-11-30');
	const balance = jurnal.cekBalance(usahaId);

	const hasil = {
		skenario,
		kas: saldo('1101'),
		persediaan: saldo('1301'),
		hpp: lp.hpp,
		laba_kotor: lp.laba_kotor,
		laba_bersih: lp.laba_bersih,
		total_aset: nr.total_aset,
		neraca_balance: nr.balance,
		selisih_neraca: nr.selisih,
		jurnal: balance.jumlah_jurnal,
		debit: balance.total_debit,
		kredit: balance.total_kredit,
	};

	db.tutupBukuDb();
	// Hasil ditulis ke BERKAS, bukan stdout: sandbox memblokir pipa stdio proses
	// anak (lihat artifacts/2026-12-03-pembukuan-fase2.md jebakan nomor 1).
	writeFileSync(resolve(AKAR, 'bukti-hpp', `${skenario}.json`), JSON.stringify(hasil, null, 2));	process.exit(0);
}

// ---------------------------------------------------------------------------
// Mode induk: jalankan dua skenario, bandingkan.
// ---------------------------------------------------------------------------
rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });

function jalankanSkenario(skenario) {
	const dbPath = `bukti-hpp/${skenario}.db`;
	const hasil = spawnSync(
		process.execPath,
		[resolve(AKAR, 'test', 'bukti-sebelum-sesudah-hpp.mjs'), '--anak', skenario],
		{
			cwd: AKAR,
			env: { ...process.env, BUKU_ENABLED: 'true', BUKU_GAJI: 'false', BUKU_DB: dbPath },
			stdio: 'inherit',
		},
	);
	if (hasil.status !== 0) {
		console.error(`skenario ${skenario} gagal dengan status ${hasil.status}`);
		process.exit(1);
	}
	try {
		return JSON.parse(readFileSync(resolve(DIR, `${skenario}.json`), 'utf8'));
	} catch (error) {
		console.error(`hasil ${skenario} tidak terbaca:`, error instanceof Error ? error.message : error);
		process.exit(1);
	}
}

const sebelum = jalankanSkenario('sebelum');
const sesudah = jalankanSkenario('sesudah');

function baris(label, a, b) {
	const selisih = Number(b) - Number(a);
	console.log(
		`${label.padEnd(22)} ${String(a).padStart(12)} ${String(b).padStart(12)} ${String(selisih).padStart(12)}`,
	);
}

console.log('\n=== SEBELUM vs SESUDAH: penjualan 2.750.000 dengan HPP 2.100.000 ===');
console.log('(saldo awal sama di kedua skenario: Kas 10.000.000 + Persediaan 5.000.000)\n');
console.log(
	`${'ukuran'.padEnd(22)} ${'SEBELUM'.padStart(12)} ${'SESUDAH'.padStart(12)} ${'SELISIH'.padStart(12)}`,
);
console.log('-'.repeat(22 + 1 + 12 + 1 + 12 + 1 + 12));
baris('Kas (1101)', sebelum.kas, sesudah.kas);
baris('Persediaan (1301)', sebelum.persediaan, sesudah.persediaan);
baris('HPP (5101)', sebelum.hpp, sesudah.hpp);
baris('Laba kotor', sebelum.laba_kotor, sesudah.laba_kotor);
baris('Laba bersih', sebelum.laba_bersih, sesudah.laba_bersih);
baris('Total aset', sebelum.total_aset, sesudah.total_aset);
baris('Neraca balance', sebelum.neraca_balance, sesudah.neraca_balance);
baris('Selisih neraca', sebelum.selisih_neraca, sesudah.selisih_neraca);
baris('Jumlah jurnal', sebelum.jurnal, sesudah.jurnal);
baris('Total debit', sebelum.debit, sesudah.debit);
baris('Total kredit', sebelum.kredit, sesudah.kredit);

console.log('\nKesimpulan:');
console.log('- Neraca SEIMBANG di kedua skenario (Kas dan Persediaan sama-sama aset).');
console.log('  Itu sebabnya bug ini tidak tertangkap uji balance.');
console.log(`- Kas SEBELUM ${sebelum.kas} vs SESUDAH ${sesudah.kas}: selisih ${sesudah.kas - sebelum.kas}.`);
console.log(
	`- Persediaan SEBELUM ${sebelum.persediaan} vs SESUDAH ${sesudah.persediaan}: selisih ${
		sesudah.persediaan - sebelum.persediaan
	}.`,
);
console.log('- Total aset sama, tapi komposisinya salah: uang tunai hilang ke HPP.');

rmSync(DIR, { recursive: true, force: true });

// Skrip bukti: mencetak isi database hasil uji model sungguhan.
// Jalankan dari sandbox/: node test/bukti-query-hpp.mjs
//
// Ini BUKAN uji (tidak ada cek lulus/gagal). Tujuannya menghasilkan angka
// sebelum/sesudah dan bukti query yang bisa ditempel ke laporan artifacts/.

import { resolve } from 'node:path';

const { DatabaseSync } = await import('node:sqlite');

const sumber = process.argv[2] ?? 'uji-nyata/data/pembukuan.db';
const jalur = resolve(process.cwd(), sumber);
const db = new DatabaseSync(jalur);

function tabel(judul, kueri, ...args) {
	console.log(`\n### ${judul}`);
	const baris = db.prepare(kueri).all(...args);
	if (baris.length === 0) {
		console.log('(kosong)');
		return;
	}
	const kolom = Object.keys(baris[0]);
	const lebar = kolom.map((k) =>
		Math.max(k.length, ...baris.map((b) => String(b[k] ?? '').length)),
	);
	console.log(kolom.map((k, i) => k.padEnd(lebar[i])).join(' | '));
	console.log(lebar.map((w) => '-'.repeat(w)).join('-+-'));
	for (const b of baris) {
		console.log(kolom.map((k, i) => String(b[k] ?? '').padEnd(lebar[i])).join(' | '));
	}
}

console.log(`database: ${sumber}`);
console.log(`user_version: ${db.prepare('PRAGMA user_version').get().user_version}`);

tabel(
	'usaha',
	'SELECT id, nama, jenis_usaha, pkp, pemilik_jid FROM usaha',
);

tabel(
	'semua jurnal + baris (bukti jurnal penjualan HPP)',
	`SELECT j.nomor, j.tanggal, j.jenis, a.kode, a.nama AS akun, b.debit, b.kredit
	 FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id JOIN akun a ON a.id = b.akun_id
	 ORDER BY j.id ASC, b.id ASC`,
);

tabel(
	'saldo per akun (hanya yang tidak nol)',
	`SELECT a.kode, a.nama, a.tipe, COALESCE(SUM(b.debit - b.kredit), 0) AS signed
	 FROM akun a LEFT JOIN jurnal_baris b ON b.akun_id = a.id
	 GROUP BY a.id
	 HAVING signed != 0
	 ORDER BY a.kode ASC`,
);

const balance = db
	.prepare('SELECT COALESCE(SUM(debit),0) AS d, COALESCE(SUM(kredit),0) AS k FROM jurnal_baris')
	.get();
console.log(
	`\nbalance: debit ${balance.d} = kredit ${balance.k} -> ${
		Number(balance.d) === Number(balance.k) ? 'SEIMBANG' : 'TIDAK SEIMBANG'
	}`,
);

tabel(
	'karyawan (bukti batch/impor)',
	'SELECT id, nama, gaji_pokok, tunjangan_tetap, jabatan, tanggal_masuk, tipe FROM karyawan ORDER BY id',
);

tabel(
	'pengguna peran karyawan',
	'SELECT jid, peran, terverifikasi FROM pengguna ORDER BY jid',
);

db.close();

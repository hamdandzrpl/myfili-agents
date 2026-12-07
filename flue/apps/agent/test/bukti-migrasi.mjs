// Bandingkan isi database sebelum/sesudah migrasi v3 -> v5 lalu cetak tabel.
// Jalankan: node test/bukti-migrasi.mjs <db-lama> [db-hasil]
// (dipakai untuk laporan artifacts; tidak menulis apa pun ke db asli)
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const asal = process.argv[2];
if (!asal) {
	console.error('pemakaian: node test/bukti-migrasi.mjs <db-lama> [db-hasil]');
	process.exit(1);
}
const tujuan = resolve(process.argv[3] ?? 'data/bukti-migrasi.db');
mkdirSync(dirname(tujuan), { recursive: true });
rmSync(tujuan, { force: true });
copyFileSync(asal, tujuan);

const { DatabaseSync } = await import('node:sqlite');

function potret(jalur) {
	const db = new DatabaseSync(jalur, { readOnly: true });
	const angka = (kueri, ...a) => {
		try {
			return Number(db.prepare(kueri).get(...a)?.n ?? 0);
		} catch {
			return 'tidak ada';
		}
	};
	const kas = db
		.prepare(
			`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS total
			 FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.status = 'final' AND a.is_kas = 1`,
		)
		.get();
	const hasil = {
		user_version: Number(db.prepare('PRAGMA user_version').get()?.user_version),
		usaha: angka('SELECT COUNT(*) AS n FROM usaha'),
		pengguna: angka('SELECT COUNT(*) AS n FROM pengguna'),
		akun: angka('SELECT COUNT(*) AS n FROM akun'),
		kategori: angka('SELECT COUNT(*) AS n FROM kategori'),
		jurnal: angka('SELECT COUNT(*) AS n FROM jurnal'),
		jurnal_baris: angka('SELECT COUNT(*) AS n FROM jurnal_baris'),
		karyawan: angka('SELECT COUNT(*) AS n FROM karyawan'),
		faktur: angka('SELECT COUNT(*) AS n FROM faktur'),
		audit: angka('SELECT COUNT(*) AS n FROM audit'),
		saldo_kas: Number(kas?.total ?? 0),
		id_usaha: db.prepare('SELECT id FROM usaha ORDER BY id').all().map((r) => r.id),
		nomor_jurnal: db.prepare('SELECT nomor FROM jurnal ORDER BY id').all().map((r) => r.nomor),
	};
	db.close();
	return hasil;
}

const sebelum = potret(tujuan);

process.env.BUKU_DB = tujuan;
process.env.BUKU_ENABLED = 'true';
const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
koneksiBuku();
tutupBukuDb();

const sesudah = potret(tujuan);

const kolom = [
	['user_version', sebelum.user_version, sesudah.user_version],
	['usaha', sebelum.usaha, sesudah.usaha],
	['pengguna', sebelum.pengguna, sesudah.pengguna],
	['akun', sebelum.akun, sesudah.akun],
	['kategori', sebelum.kategori, sesudah.kategori],
	['jurnal', sebelum.jurnal, sesudah.jurnal],
	['jurnal_baris', sebelum.jurnal_baris, sesudah.jurnal_baris],
	['karyawan', sebelum.karyawan, sesudah.karyawan],
	['faktur', sebelum.faktur, sesudah.faktur],
	['audit', sebelum.audit, sesudah.audit],
	['saldo_kas', sebelum.saldo_kas, sesudah.saldo_kas],
	['id usaha', sebelum.id_usaha.join(','), sesudah.id_usaha.join(',')],
	['nomor jurnal', sebelum.nomor_jurnal.join(' '), sesudah.nomor_jurnal.join(' ')],
];

const lebar = (s) => String(s).length;
const w0 = Math.max(...kolom.map((k) => lebar(k[0])));
const w1 = Math.max(...kolom.map((k) => lebar(k[1])));
console.log(`| ${'Data'.padEnd(w0)} | ${'Sebelum (v3)'.padEnd(w1)} | Sesudah (v5) |`);
console.log(`| ${'-'.repeat(w0)} | ${'-'.repeat(w1)} | --- |`);
for (const [nama, a, b] of kolom) {
	console.log(`| ${nama.padEnd(w0)} | ${String(a).padEnd(w1)} | ${b} |`);
}
// user_version memang berubah (3 -> 5); itu satu-satunya perbedaan yang
// diharapkan. Tabel yang tidak ada di database lama dianggap 0 baris.
const sama = kolom
	.filter(([nama]) => nama !== 'user_version')
	.every(([, a, b]) => String(a).replace('tidak ada', '0') === String(b));
console.log(`\n${sama ? 'SEMUA DATA SAMA' : 'ADA PERBEDAAN'}`);

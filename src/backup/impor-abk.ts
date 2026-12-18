import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { BATAS_DOKUMEN } from '../buku/berkas.ts';
import { akarBackup, ukuranTeks } from './paket.ts';

// Penerimaan paket backup (.abk) yang dikirim nomor dev lewat WhatsApp.
//
// Sebelum ini channel hanya menerima CSV/XLSX untuk impor karyawan, sehingga
// berkas .abk dari dev dibuang diam-diam: tidak ada pesan, tidak ada galat.
// Modul ini menutup jalur itu tanpa melonggarkan aturan:
//   1. Nama wajib hasil buatPaket: backup-(ringkas|lengkap|folder)-<stamp>.abk.
//   2. Ukuran 1..20 MB (batas dokumen WhatsApp yang sudah dipakai aplikasi).
//   3. Empat byte pertama wajib "BKP1": berkas tidak terenkripsi ditolak.
//   4. Disimpan ke data/backup/ TANPA menimpa paket bernama sama (akhiran -2,
//      -3, ...). Paket asli di server tidak pernah tertimpa unggahan.
//
// Setelah tersimpan, jalur pemulihan yang sudah ada dipakai apa adanya:
// rencana_pulihkan -> terapkan_pulihkan -> restart.

export const POLA_NAMA = /^backup-(memori|ringkas|lengkap|folder)-\d{8}-\d{6}(?:-\d+)?\.abk$/;
export const KEPALA_BKP1 = Buffer.from('BKP1', 'latin1');

export type HasilImporAbk =
	| { ok: true; nama: string; ukuran: number }
	| { ok: false; alasan: string };

// Satu-satunya tempat aturan paket masuk: nama, ukuran, kepala BKP1.
// Dipakai jalur WhatsApp (simpanPaketMasuk) DAN folder data/import/
// (impor-folder.ts) supaya tidak ada aturan kedua yang bisa berbeda.
export function validasiPaket(namaAsli: string, data: Buffer): string | undefined {
	const nama = basename(String(namaAsli ?? '').trim());
	if (!POLA_NAMA.test(nama)) {
		return (
			'Nama berkas harus berbentuk backup-memori-YYYYMMDD-HHMMSS.abk ' +
			'(atau ringkas/lengkap/folder). JANGAN mengubah nama berkas; kirim apa adanya seperti yang diterima. ' +
			'Nama lain ditolak supaya paket asli tidak tertimpa dan paket berisi kredensial tidak tersamar.'
		);
	}
	if (!data || data.length === 0) return 'Berkas kosong.';
	if (data.length > BATAS_DOKUMEN) {
		return `Berkas ${data.length} byte melebihi batas ${BATAS_DOKUMEN} byte (20 MB).`;
	}
	if (data.length < 4 || !data.subarray(0, 4).equals(KEPALA_BKP1)) {
		return 'Berkas bukan paket backup terenkripsi (kepala BKP1 tidak ada).';
	}
	return undefined;
}

export function namaUnik(dir: string, nama: string): string {
	if (!existsSync(resolve(dir, nama))) return nama;
	const ext = extname(nama);
	const dasar = nama.slice(0, nama.length - ext.length);
	for (let n = 2; n < 100; n += 1) {
		const calon = `${dasar}-${n}${ext}`;
		if (!existsSync(resolve(dir, calon))) return calon;
	}
	// Praktis tidak tercapai; tetap jangan menimpa.
	return `${dasar}-${Date.now()}${ext}`;
}

export function simpanPaketMasuk(namaAsli: string, data: Buffer): HasilImporAbk {
	const nama = basename(String(namaAsli ?? '').trim());
	const alasan = validasiPaket(nama, data);
	if (alasan) return { ok: false, alasan };

	const dir = akarBackup();
	mkdirSync(dir, { recursive: true });
	const tujuan = namaUnik(dir, nama);
	writeFileSync(resolve(dir, tujuan), data, { flag: 'wx' });
	return { ok: true, nama: tujuan, ukuran: data.length };
}

// Teks untuk body pesan. Channel adalah pipa: kalimat akhirnya disusun model,
// tetapi model harus tahu persis apa yang terjadi supaya tidak mengarang.
export function keteranganPaketMasuk(hasil: HasilImporAbk): string {
	if (!hasil.ok) {
		return `(paket backup ditolak: ${hasil.alasan})`;
	}
	return (
		`(paket backup diterima: ${hasil.nama}, ${ukuranTeks(hasil.ukuran)}, ` +
		'tersimpan di data/backup/ pada server. ' +
		`Kalau dev minta dipulihkan, panggil rencana_pulihkan dengan nama ${hasil.nama}, ` +
		'sebutkan pratinjaunya, lalu terapkan_pulihkan memakai kode dari hasilnya tanpa meminta dev mengetik kode.)'
	);
}

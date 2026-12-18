// Pembatas hasil tool besar.
//
// Sebagian tool mengembalikan daftar yang panjangnya mengikuti data user
// (mis. mutasi buku besar yang bisa sampai 500 baris). Semua baris itu dikirim
// ke model sebagai JSON, jadi percakapan bisa membengkak tanpa manfaat: model
// hampir selalu cukup membaca ringkasan angka dan beberapa baris teratas.
//
// Helper ini memotong daftar di SALINAN output saja. Data di database tidak
// disentuh, dan ekspor file (XLSX/PDF/CSV) tetap memakai data lengkap karena
// memanggil fungsi laporan langsung.
//
// Penanda yang dipakai sengaja TIDAK memakai nama `dipotong` atau `jumlah_total`
// karena beberapa hasil tool sudah punya field itu dengan arti lain:
//   { ..., baris_dipotong: { mutasi: 500 }, catatan_baris: '...' }

export type HasilDipotong<T> = T & {
	baris_dipotong?: Record<string, number>;
	catatan_baris?: string;
};

// Batas bawaan: cukup untuk melihat pola, jauh dari cukup untuk membanjiri prompt.
export const BATAS_BARIS_BAWAAN = 25;

/**
 * Potong array di `kunci` sampai `maks` baris.
 *
 * Mengembalikan objek yang sama persis kalau tidak ada yang perlu dipotong,
 * jadi hasil pendek tidak mendapat penanda palsu.
 */
export function potongDaftar<T extends Record<string, unknown>>(
	hasil: T,
	kunci: string,
	maks = BATAS_BARIS_BAWAAN,
): HasilDipotong<T> {
	const batas = Math.max(1, Math.trunc(maks));
	const nilai = hasil[kunci];
	if (!Array.isArray(nilai) || nilai.length <= batas) return hasil;

	const total = nilai.length;
	return {
		...hasil,
		[kunci]: nilai.slice(0, batas),
		baris_dipotong: { [kunci]: total },
		catatan_baris:
			`Daftar ${kunci} dipotong: ditampilkan ${batas} dari ${total} baris supaya hemat. ` +
			'Angka ringkas di field "teks" tetap lengkap. Kalau user perlu semua baris, persempit rentang tanggal atau pakai ekspor file; jangan mengarang baris yang tidak tampil.',
	};
}
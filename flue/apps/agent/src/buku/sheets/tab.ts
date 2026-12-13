// Nama tab cermin Google Sheets.
//
// Satu spreadsheet boleh memuat BEBERAPA buku, dan setiap buku menulis ke tab
// miliknya sendiri: `_data#1`, `Buku#1`, `Rekap#1`, `Status#1` untuk buku 1.
//
// Kenapa harus dipisah: `tulisTab()` mengosongkan SELURUH tab sebelum menulis.
// Kalau semua buku berbagi tab `_data`, buku kedua menghapus isi buku pertama —
// itulah yang terjadi saat pemilik membuat buku kedua dan buku pertamanya
// "hilang" dari sheet. Nama tab sekarang memuat id buku, jadi dua buku tidak
// pernah menyentuh tab yang sama.
//
// Id buku dipakai, bukan namanya: nama buku bisa diubah, mengandung spasi, dan
// bisa bentrok.
//
// Tab `Daftar` adalah peta id -> nama untuk dibaca manusia, sekaligus daftar
// buku yang harus dipulihkan saat database kosong. Tanpa tab ini, pemulihan
// otomatis saat boot tidak tahu ada berapa buku di dalam spreadsheet.
export const TAB_DAFTAR = 'Daftar';

// Tab format lama: satu spreadsheet = satu buku, nama tanpa akhiran. Masih
// dibaca supaya panel yang belum pernah sinkron setelah pembaruan tetap bisa
// dipulihkan.
export const TAB_DATA_LAMA = '_data';
export const TAB_BUKU_LAMA = 'Buku';
export const TAB_REKAP_LAMA = 'Rekap';
export const TAB_STATUS_LAMA = 'Status';

export const tabData = (usahaId: number) => `${TAB_DATA_LAMA}#${usahaId}`;
export const tabBuku = (usahaId: number) => `${TAB_BUKU_LAMA}#${usahaId}`;
export const tabRekap = (usahaId: number) => `${TAB_REKAP_LAMA}#${usahaId}`;
export const tabStatus = (usahaId: number) => `${TAB_STATUS_LAMA}#${usahaId}`;

export function tabCermin(usahaId: number): string[] {
	return [tabData(usahaId), tabBuku(usahaId), tabRekap(usahaId), tabStatus(usahaId)];
}

// Judul tab `Status#12` -> 12. Dipakai saat membaca `Daftar` gagal.
export function idDariTabStatus(judul: string): number | null {
	const m = /^Status#(\d+)$/.exec(judul.trim());
	return m ? Number(m[1]) : null;
}

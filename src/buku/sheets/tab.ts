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
//
// SEJAK 2026-12-14 `Daftar` BUKAN sumber kebenaran. Sumbernya adalah judul tab
// `_data#N` yang benar-benar ada di spreadsheet; `Daftar` hanya pintasan yang
// boleh dihapus pemilik kapan saja dan akan dibangun ulang otomatis. Latar
// belakangnya kejadian nyata: penanda lokal satu buku hilang, buku itu lenyap
// dari `Daftar` padahal tabnya utuh, lalu pemulihan hanya membawa buku yang
// masih terdaftar. Lihat artifacts/2026-12-14-desain-sheets.md.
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

// Awalan tab arsip. Dipakai `rapikan_sheets` saat pemilik memutuskan membuang
// buku yatim dari pandangan tanpa menghapus isinya. TIDAK PERNAH dipasang
// otomatis oleh sinkron: mengganti nama tab bisa gagal separuh jalan (izin,
// kuota, tab tujuan sudah ada), dan kegagalan diam-diam saat sinkron rutin
// membuat pemilik kehilangan jejak bukunya.
export const AWALAN_ARSIP = 'arsip_';

function idDariJudul(judul: string, awalan: string): number | null {
	const m = new RegExp(`^${awalan}#(\\d+)$`).exec(judul.trim());
	return m ? Number(m[1]) : null;
}

// Judul tab `Status#12` -> 12. Dipakai saat membaca `Daftar` gagal.
export function idDariTabStatus(judul: string): number | null {
	return idDariJudul(judul, TAB_STATUS_LAMA);
}

// Judul tab `_data#12` -> 12. Ini tab yang PALING AWAL dibuat saat sinkron,
// jadi paling andal dipakai untuk mendeteksi "buku ini ada di spreadsheet".
export function idDariTabData(judul: string): number | null {
	return idDariJudul(judul, TAB_DATA_LAMA);
}

// Id buku dari tab apa pun yang namanya berakhiran `#<id>` (`_data#3`,
// `Buku#3`, `Rekap#3`, `Status#3`, `arsip__data#3`).
//
// Dipakai untuk menyusun `Daftar` dari judul tab yang benar-benar ada, bukan
// dari berkas penanda lokal. Urutan pemanggil menentukan prioritas: `_data`
// dulu karena tab itu yang menentukan sebuah buku benar-benar punya isi.
export function idDariTabBuku(judul: string): number | null {
	return (
		idDariTabData(judul) ??
		idDariTabStatus(judul) ??
		idDariJudul(judul, TAB_BUKU_LAMA) ??
		idDariJudul(judul, TAB_REKAP_LAMA) ??
		// Tab yang sudah diarsipkan tetap dikenali sebagai arsip, bukan buku hidup.
		idDariJudul(judul, `${AWALAN_ARSIP}${TAB_DATA_LAMA}`) ??
		idDariJudul(judul, `${AWALAN_ARSIP}${TAB_STATUS_LAMA}`) ??
		idDariJudul(judul, `${AWALAN_ARSIP}${TAB_BUKU_LAMA}`) ??
		idDariJudul(judul, `${AWALAN_ARSIP}${TAB_REKAP_LAMA}`)
	);
}

// Tab ini sudah diarsipkan? Dipakai `Daftar` supaya buku arsip tidak dianggap
// buku hidup yang harus dipulihkan.
export function tabDiarsipkan(judul: string): boolean {
	return judul.trim().startsWith(AWALAN_ARSIP);
}

export function tabDataArsip(usahaId: number): string {
	return `${AWALAN_ARSIP}${tabData(usahaId)}`;
}

export function tabBukuArsip(usahaId: number): string {
	return `${AWALAN_ARSIP}${tabBuku(usahaId)}`;
}

export function tabRekapArsip(usahaId: number): string {
	return `${AWALAN_ARSIP}${tabRekap(usahaId)}`;
}

export function tabStatusArsip(usahaId: number): string {
	return `${AWALAN_ARSIP}${tabStatus(usahaId)}`;
}

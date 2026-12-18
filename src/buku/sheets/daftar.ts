import { SheetsError, bacaTab, type Baris } from './google.ts';
import {
	TAB_DAFTAR,
	idDariTabBuku,
	idDariTabData,
	idDariTabStatus,
	tabDiarsipkan,
} from './tab.ts';

// Tab `Daftar`: peta buku -> tab miliknya.
//
// Satu spreadsheet boleh memuat beberapa buku (masing-masing di tab `_data#<id>`,
// `Buku#<id>`, `Rekap#<id>`, `Status#<id>`). Tanpa tab ini, pemulihan otomatis
// saat boot hanya bisa menebak satu buku, dan buku lain hilang begitu database
// kosong. Tab ini juga yang dibaca manusia untuk tahu tab mana milik buku apa.
//
// SEJAK 2026-12-14 tab ini BUKAN sumber kebenaran. Sumbernya adalah judul tab
// yang benar-benar ada di spreadsheet; `Daftar` hanya pintasan. Isinya selalu
// GABUNGAN (database + penanda + tab yang ada), tidak pernah hasil penyaringan.
// Jadi pemilik boleh menghapus tab ini kapan saja dan ia akan dibangun ulang
// pada sinkron berikutnya. Lihat artifacts/2026-12-14-desain-sheets.md.
//
// Kolomnya sengaja sederhana dan stabil. Kolom `keadaan` ditambahkan supaya buku
// yang tidak lengkap DITAMPILKAN sebagai tidak lengkap, bukan disembunyikan.

// Keadaan sebuah buku menurut isi spreadsheet.
//
//   lengkap       _data#N ada, Status#N ada, dan sidiknya terisi -> boleh dipulihkan
//   tanpa_status  _data#N ada, tetapi Status#N tidak ada / tanpa sidik -> TIDAK
//   kosong        _data#N ada tetapi tidak memuat satu baris pun -> TIDAK
//   yatim         tabnya ada, tetapi buku itu tidak ada di database -> pemilik memutuskan
//   arsip         tabnya sudah diberi awalan `arsip_` oleh rapikan_sheets -> TIDAK
export type KeadaanBuku = 'lengkap' | 'tanpa_status' | 'kosong' | 'yatim' | 'arsip';

export type BukuDaftar = {
	usaha_id: number;
	nama: string;
	pemilik_jid: string;
	tipe_buku: string;
	terakhir: string;
	keadaan: KeadaanBuku;
	tab_data: string;
	jumlah_jurnal: number | null;
};

// Bentuk baris yang ditulis bot. `keadaan` sengaja ikut supaya pemilik bisa
// melihat sendiri buku mana yang belum lengkap tanpa membuka tool apa pun.
export const JUDUL_DAFTAR = [
	'usaha_id',
	'nama',
	'pemilik_jid',
	'tipe_buku',
	'keadaan',
	'jumlah_jurnal',
	'terakhir_sinkron',
	'tab_data',
];

export function susunDaftar(daftar: BukuDaftar[]): Baris[] {
	const hasil: Baris[] = [JUDUL_DAFTAR];
	for (const b of daftar) {
		hasil.push([
			b.usaha_id,
			b.nama,
			b.pemilik_jid,
			b.tipe_buku,
			b.keadaan,
			b.jumlah_jurnal ?? '',
			b.terakhir,
			b.tab_data,
		]);
	}
	return hasil;
}

// Baca tab `Daftar`. Kalau tabnya belum ada (sheet versi lama) atau isinya tidak
// terbaca, kembali ke daftar kosong; pemanggil lalu memakai judul tab sebagai
// cadangan.
export async function bacaDaftar(id: string, tabTersedia?: string[]): Promise<BukuDaftar[]> {
	if (tabTersedia && !tabTersedia.includes(TAB_DAFTAR)) return [];
	let baris: Baris[];
	try {
		baris = await bacaTab(id, TAB_DAFTAR);
	} catch (error) {
		// Tab tidak ada = sheet belum pernah sinkron dengan versi ini.
		if (error instanceof SheetsError) return [];
		throw error;
	}
	return uraiDaftar(baris);
}

function keadaanSah(nilai: string): KeadaanBuku | undefined {
	const sah: KeadaanBuku[] = ['lengkap', 'tanpa_status', 'kosong', 'yatim', 'arsip'];
	return (sah as string[]).includes(nilai) ? (nilai as KeadaanBuku) : undefined;
}

// Baris yang tidak masuk akal dilewati, bukan menggagalkan pemulihan: tab ini
// ditulis bot sendiri, tetapi pemilik bisa menyuntingnya untuk membuang buku
// yang tidak ingin dipulihkan.
//
// `Daftar` versi lama hanya punya 5 kolom; `keadaan` dan `tab_data` yang kosong
// diisi nilai aman supaya sheet lama tetap terbaca.
export function uraiDaftar(baris: Array<Array<unknown>>): BukuDaftar[] {
	const hasil: BukuDaftar[] = [];
	const terlihat = new Set<number>();
	for (let i = 1; i < baris.length; i += 1) {
		const r = baris[i] ?? [];
		const id = Number(r[0]);
		if (!Number.isInteger(id) || id <= 0 || terlihat.has(id)) continue;
		terlihat.add(id);
		const jurnal = Number(r[5]);
		hasil.push({
			usaha_id: id,
			nama: String(r[1] ?? '').trim(),
			pemilik_jid: String(r[2] ?? '').trim(),
			tipe_buku: String(r[3] ?? '').trim() || 'usaha',
			keadaan: keadaanSah(String(r[4] ?? '').trim()) ?? 'lengkap',
			jumlah_jurnal: Number.isFinite(jurnal) && String(r[5] ?? '').trim() !== '' ? jurnal : null,
			terakhir: String(r[6] ?? '').trim(),
			tab_data: String(r[7] ?? '').trim() || `_data#${id}`,
		});
	}
	return hasil;
}

// Buku yang ada di spreadsheet menurut JUDUL TAB, bukan menurut berkas lokal.
//
// Inilah pengganti "Daftar adalah sumber kebenaran". Setiap `_data#N` yang ada
// berarti buku N punya isi di sini; `Status#N`/`Buku#N`/`Rekap#N` hanya dipakai
// kalau `_data#N` tidak ada (mis. tab data terhapus tetapi status tertinggal).
//
// Nama/pemilik/keadaan tidak bisa diketahui dari judul saja; pemanggil
// melengkapinya dari `Daftar` atau dari tab `Status#N` (lihat `lengkapiDariStatus`).
export function daftarDariTab(tabTersedia: string[]): BukuDaftar[] {
	const hasil = new Map<number, BukuDaftar>();

	for (const judul of tabTersedia) {
		const arsip = tabDiarsipkan(judul);
		// `_data#N` lebih dipercaya daripada `Status#N`: kalau keduanya ada,
		// keadaan sebenarnya baru bisa ditentukan setelah Status dibaca.
		const idData = idDariTabData(judul);
		const idStatus = idDariTabStatus(judul);
		const id = idData ?? idStatus ?? idDariTabBuku(judul);
		if (id === null) continue;

		const ada = hasil.get(id);
		if (ada) {
			// Sudah tercatat dari tab lain. `_data` menang untuk keadaan awal.
			if (idData !== null && !ada.tab_data.includes('data')) ada.tab_data = judul;
			if (arsip) ada.keadaan = 'arsip';
			continue;
		}

		hasil.set(id, {
			usaha_id: id,
			nama: '',
			pemilik_jid: '',
			tipe_buku: 'usaha',
			terakhir: '',
			// Keadaan sementara: pemanggil memutuskan setelah membaca `Status#N`.
			// Kalau `_data#N` ada, buku ini setidaknya "kosong" sampai terbukti
			// berisi; kalau hanya `Status#N`/`Buku#N`, tab datanya hilang.
			keadaan: arsip ? 'arsip' : idData !== null ? 'kosong' : 'tanpa_status',
			tab_data: idData !== null ? judul : `_data#${id}`,
			jumlah_jurnal: null,
		});
	}

	return [...hasil.values()].sort((a, b) => a.usaha_id - b.usaha_id);
}

// Gabungkan `Daftar` (kaya nama/pemilik) dengan judul tab (otoritatif soal
// keberadaan). Hasilnya memuat SEMUA buku dari kedua sumber: buku yang ada di
// Daftar tetapi tabnya hilang tetap muncul, dan buku yang tabnya ada tetapi
// tidak terdaftar juga muncul.
//
// `database` = id buku yang benar-benar ada di SQLite. Dipakai menandai `yatim`
// (tab ada, buku sudah dihapus) supaya tidak dihidupkan diam-diam.
export function gabungDaftar(
	dariDaftar: BukuDaftar[],
	dariTab: BukuDaftar[],
	database: number[],
): BukuDaftar[] {
	const db = new Set(database);
	const hasil = new Map<number, BukuDaftar>();

	for (const b of dariTab) hasil.set(b.usaha_id, { ...b });

	for (const b of dariDaftar) {
		const ada = hasil.get(b.usaha_id);
		if (!ada) {
			// Terdaftar tetapi tabnya sudah tidak ada: tetap ditampilkan supaya
			// pemilik tahu buku ini hilang dari spreadsheet, bukan hilang dari
			// daftar.
			hasil.set(b.usaha_id, { ...b, keadaan: b.keadaan === 'arsip' ? 'arsip' : 'kosong' });
			continue;
		}
		// Daftar lebih kaya untuk identitas; keadaan tetap dari tab.
		hasil.set(b.usaha_id, {
			...ada,
			nama: b.nama || ada.nama,
			pemilik_jid: b.pemilik_jid || ada.pemilik_jid,
			tipe_buku: b.tipe_buku || ada.tipe_buku,
			terakhir: b.terakhir || ada.terakhir,
			jumlah_jurnal: b.jumlah_jurnal ?? ada.jumlah_jurnal,
		});
	}

	for (const b of hasil.values()) {
		if (b.keadaan === 'arsip') continue;
		if (!db.has(b.usaha_id)) b.keadaan = 'yatim';
	}

	return [...hasil.values()].sort((a, b) => a.usaha_id - b.usaha_id);
}

// Lengkapi identitas + keadaan dari tab `Status#<id>`.
//
// `Status#N` hanya ~15 baris, jadi membaca satu tab per buku jauh lebih murah
// daripada membaca `_data#N` yang bisa ribuan baris. Inilah yang membuat
// `Daftar` bisa dibangun ulang tanpa berkas lokal.
export type RingkasStatus = {
	nama?: string;
	pemilik_jid?: string;
	tipe_buku?: string;
	terakhir?: string;
	jumlah_jurnal?: number;
	sidik?: string;
	jumlah_baris_data?: number;
	usaha_id?: number;
};

export function uraiStatus(baris: Array<Array<unknown>>): RingkasStatus {
	const hasil: RingkasStatus = {};
	for (const r of baris) {
		const kunci = String(r?.[0] ?? '').trim();
		const nilai = String(r?.[1] ?? '').trim();
		if (!kunci) continue;
		switch (kunci) {
			case 'nama':
				hasil.nama = nilai;
				break;
			case 'pemilik_jid':
				hasil.pemilik_jid = nilai;
				break;
			case 'tipe_buku':
				hasil.tipe_buku = nilai;
				break;
			case 'terakhir_sinkron':
				hasil.terakhir = nilai;
				break;
			case 'jumlah_jurnal':
				hasil.jumlah_jurnal = Number(nilai);
				break;
			case 'jumlah_baris_data':
				hasil.jumlah_baris_data = Number(nilai);
				break;
			case 'sidik':
				hasil.sidik = nilai;
				break;
			case 'usaha_id':
				hasil.usaha_id = Number(nilai);
				break;
			default:
				break;
		}
	}
	if (hasil.jumlah_jurnal !== undefined && !Number.isFinite(hasil.jumlah_jurnal)) delete hasil.jumlah_jurnal;
	return hasil;
}

// Terapkan hasil bacaan `Status#N` ke satu baris `Daftar`.
export function lengkapiDariStatus(b: BukuDaftar, s: RingkasStatus, adaData: boolean): BukuDaftar {
	const hasil: BukuDaftar = {
		...b,
		nama: b.nama || s.nama || '',
		pemilik_jid: b.pemilik_jid || s.pemilik_jid || '',
		tipe_buku: b.tipe_buku || s.tipe_buku || 'usaha',
		terakhir: b.terakhir || s.terakhir || '',
		jumlah_jurnal: b.jumlah_jurnal ?? s.jumlah_jurnal ?? null,
	};
	if (hasil.keadaan === 'arsip' || hasil.keadaan === 'yatim') return hasil;
	if (!adaData) {
		hasil.keadaan = 'tanpa_status';
		return hasil;
	}
	if (!s.sidik) {
		hasil.keadaan = 'tanpa_status';
		return hasil;
	}
	if ((s.jumlah_baris_data ?? 0) === 0) {
		hasil.keadaan = 'kosong';
		return hasil;
	}
	hasil.keadaan = 'lengkap';
	return hasil;
}

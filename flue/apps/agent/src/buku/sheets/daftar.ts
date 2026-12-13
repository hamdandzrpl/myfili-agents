import { SheetsError, bacaTab, type Baris } from './google.ts';
import { TAB_DAFTAR, idDariTabStatus } from './tab.ts';

// Tab `Daftar`: peta buku -> tab miliknya.
//
// Satu spreadsheet boleh memuat beberapa buku (masing-masing di tab `_data#<id>`,
// `Buku#<id>`, `Rekap#<id>`, `Status#<id>`). Tanpa tab ini, pemulihan otomatis
// saat boot hanya bisa menebak satu buku, dan buku lain hilang begitu database
// kosong. Tab ini juga yang dibaca manusia untuk tahu tab mana milik buku apa.
//
// Kolomnya sengaja sederhana dan stabil: id, nama, pemilik, tab. Kalau suatu saat
// ada buku yang tabnya belum pernah ditulis, `bacaDaftar` tetap bisa menemukannya
// dari judul tab `Status#<id>`.

export type BukuDaftar = {
	usaha_id: number;
	nama: string;
	pemilik_jid: string;
	tipe_buku: string;
	terakhir: string;
};

export const JUDUL_DAFTAR = ['usaha_id', 'nama', 'pemilik_jid', 'tipe_buku', 'terakhir_sinkron'];

export function susunDaftar(daftar: BukuDaftar[]): Baris[] {
	const hasil: Baris[] = [JUDUL_DAFTAR];
	for (const b of daftar) {
		hasil.push([b.usaha_id, b.nama, b.pemilik_jid, b.tipe_buku, b.terakhir]);
	}
	return hasil;
}

// Baca tab `Daftar`. Kalau tabnya belum ada (sheet versi lama) atau isinya tidak
// terbaca, kembali ke daftar kosong; pemanggil lalu memakai judul tab
// `Status#<id>` sebagai cadangan.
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

// Baris yang tidak masuk akal dilewati, bukan menggagalkan pemulihan: tab ini
// ditulis bot sendiri, tetapi pemilik bisa menyuntingnya untuk membuang buku
// yang tidak ingin dipulihkan.
export function uraiDaftar(baris: Array<Array<unknown>>): BukuDaftar[] {
	const hasil: BukuDaftar[] = [];
	const terlihat = new Set<number>();
	for (let i = 1; i < baris.length; i += 1) {
		const r = baris[i] ?? [];
		const id = Number(r[0]);
		if (!Number.isInteger(id) || id <= 0 || terlihat.has(id)) continue;
		terlihat.add(id);
		hasil.push({
			usaha_id: id,
			nama: String(r[1] ?? '').trim(),
			pemilik_jid: String(r[2] ?? '').trim(),
			tipe_buku: String(r[3] ?? '').trim() || 'usaha',
			terakhir: String(r[4] ?? '').trim(),
		});
	}
	return hasil;
}

// Daftar buku yang ada di spreadsheet menurut judul tab `Status#<id>`.
// Dipakai kalau `Daftar` kosong atau hilang.
export function daftarDariTab(tabTersedia: string[]): BukuDaftar[] {
	const hasil: BukuDaftar[] = [];
	for (const judul of tabTersedia) {
		const id = idDariTabStatus(judul);
		if (id === null) continue;
		hasil.push({ usaha_id: id, nama: '', pemilik_jid: '', tipe_buku: 'usaha', terakhir: '' });
	}
	return hasil.sort((a, b) => a.usaha_id - b.usaha_id);
}

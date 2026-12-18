import { bacaTab, SheetsError } from '../buku/sheets/google.ts';
import { tanggalWib } from '../waktu.ts';
import { idProyek, namaProyek, spreadsheetMasaAktif, tabMasaAktif } from './pengaturan.ts';
import { bacaCache, simpanCache, type DataMasaAktif } from './status.ts';

// Membaca satu baris tracker masa aktif dari Google Sheet.
//
// Sheet adalah sumber kebenaran: pemilik memperpanjang hosting dengan mengubah
// satu sel tanggal, dan bot ikut tanpa restart. Karena itu bentuk kolomnya
// dibuat toleran — huruf besar/kecil, spasi, dan beberapa nama alternatif
// diterima, karena sheet ditulis manusia.
//
// Hasil yang berhasil dibaca SELALU disalin ke data/masa-aktif.json. Kalau
// Google sedang tidak bisa dihubungi, salinan itulah yang dipakai (ditandai
// `sumber: 'cadangan'`) supaya pengingat tidak hilang hanya karena jaringan.

const KOLOM = {
	project: ['project_id', 'projectid', 'project', 'id_project', 'id', 'proyek'],
	nama: ['nama_agent', 'namaagent', 'nama', 'agent', 'project_name', 'nama_project'],
	tanggal: [
		'tanggal_habis',
		'tanggalhabis',
		'tanggal',
		'habis',
		'expired',
		'expire',
		'masa_aktif',
		'berakhir',
		'aktif_sampai',
	],
	penerima: ['penerima', 'nomor', 'whatsapp', 'no_wa', 'wa'],
	catatan: ['catatan', 'keterangan', 'note', 'notes'],
} as const;

function normalkan(teks: unknown): string {
	return String(teks ?? '')
		.trim()
		.toLowerCase()
		.replace(/[\s-]+/g, '_');
}

function cariKolom(judul: string[], daftar: readonly string[]): number {
	const rapi = judul.map(normalkan);
	for (const nama of daftar) {
		const i = rapi.indexOf(nama);
		if (i >= 0) return i;
	}
	return -1;
}

// Google Sheets mengembalikan sel bertipe tanggal sebagai angka serial (hari
// sejak 1899-12-30) karena bacaTab memakai UNFORMATTED_VALUE. Pemilik juga
// sering menulis tanggal sebagai teks "2027-01-20" atau "20/01/2027".
// Ketiganya diterima; hasilnya selalu "YYYY-MM-DD".
export function bacaTanggal(sel: unknown): string | undefined {
	if (typeof sel === 'number' && Number.isFinite(sel) && sel > 0 && sel < 200_000) {
		const ms = Math.round(sel) * 86_400_000 + Date.UTC(1899, 11, 30);
		const d = new Date(ms);
		if (Number.isNaN(d.getTime())) return undefined;
		return d.toISOString().slice(0, 10);
	}

	const teks = String(sel ?? '').trim();
	if (!teks) return undefined;

	const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(teks);
	if (iso) {
		return `${iso[1]}-${iso[2]!.padStart(2, '0')}-${iso[3]!.padStart(2, '0')}`;
	}

	// 20/01/2027 — hari dulu, kebiasaan Indonesia.
	const lokal = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(teks);
	if (lokal) {
		return `${lokal[3]}-${lokal[2]!.padStart(2, '0')}-${lokal[1]!.padStart(2, '0')}`;
	}

	return undefined;
}

export type HasilBaca =
	| { ok: true; data: DataMasaAktif }
	| { ok: false; kode: string; alasan: string };

// Cari baris milik project ini. Baris lain diabaikan: satu sheet dipakai semua
// project, dan bot hanya boleh membaca barisnya sendiri.
export async function bacaDariSheet(): Promise<HasilBaca> {
	const sheet = spreadsheetMasaAktif();
	if (!sheet) {
		return { ok: false, kode: 'sheet_kosong', alasan: 'MASA_AKTIF_SHEET_ID belum diisi di .env.' };
	}
	const proyek = idProyek();
	if (!proyek) {
		return { ok: false, kode: 'id_kosong', alasan: 'MASA_AKTIF_ID belum diisi di .env.' };
	}

	let baris: unknown[][];
	try {
		baris = (await bacaTab(sheet, tabMasaAktif())) as unknown[][];
	} catch (error) {
		if (error instanceof SheetsError) return { ok: false, kode: error.kode, alasan: error.message };
		throw error;
	}

	if (baris.length === 0) {
		return {
			ok: false,
			kode: 'tab_kosong',
			alasan: `Tab "${tabMasaAktif()}" kosong. Baris pertama harus berisi judul kolom.`,
		};
	}

	const judul = (baris[0] ?? []).map((s) => String(s ?? ''));
	const iProject = cariKolom(judul, KOLOM.project);
	const iTanggal = cariKolom(judul, KOLOM.tanggal);
	if (iProject < 0 || iTanggal < 0) {
		return {
			ok: false,
			kode: 'kolom_kurang',
			alasan:
				`Tab "${tabMasaAktif()}" harus punya kolom project_id dan tanggal_habis. ` +
				`Judul yang terbaca: ${judul.filter(Boolean).join(', ') || '(kosong)'}.`,
		};
	}

	const iNama = cariKolom(judul, KOLOM.nama);
	const iPenerima = cariKolom(judul, KOLOM.penerima);

	const rapikanId = (v: unknown) => normalkan(v).replace(/_/g, '-');
	const cocok = baris.slice(1).find((r) => rapikanId(r?.[iProject]) === rapikanId(proyek));

	if (!cocok) {
		return {
			ok: false,
			kode: 'project_tidak_ada',
			alasan: `Baris dengan project_id "${proyek}" tidak ada di tab "${tabMasaAktif()}".`,
		};
	}

	const tanggal = bacaTanggal(cocok[iTanggal]);
	if (!tanggal) {
		return {
			ok: false,
			kode: 'tanggal_tidak_sah',
			alasan:
				`Kolom tanggal_habis untuk "${proyek}" tidak bisa dibaca sebagai tanggal ` +
				`(isinya: ${JSON.stringify(cocok[iTanggal] ?? null)}). Contoh yang benar: 2027-01-20.`,
		};
	}

	const data: DataMasaAktif = {
		tanggal_habis: tanggal,
		nama: iNama >= 0 ? String(cocok[iNama] ?? '').trim() || undefined : undefined,
		penerima: iPenerima >= 0 ? String(cocok[iPenerima] ?? '').trim() || undefined : undefined,
		sumber: 'sheet',
		dibaca: new Date().toISOString(),
	};

	// Disimpan SEBELUM dipakai: kalau proses mati sesudah ini, tick berikutnya
	// tetap punya angka terakhir yang diketahui.
	simpanCache(data);
	return { ok: true, data };
}

// Baca dengan cadangan: coba sheet, kalau gagal pakai salinan terakhir.
export async function bacaData(): Promise<HasilBaca & { dariCadangan?: boolean }> {
	const hasil = await bacaDariSheet();
	if (hasil.ok) return hasil;

	const cache = bacaCache();
	if (cache?.tanggal_habis) {
		return { ok: true, dariCadangan: true, data: { ...cache, sumber: 'cadangan' } };
	}
	return hasil;
}

// Selisih hari antara hari ini (WIB) dan tanggal habis. Positif = masih ada
// sisa hari; 0 = hari ini hari terakhir; negatif = sudah lewat.
export function sisaHari(tanggalHabis: string, sekarang: Date = new Date()): number {
	const hariIni = tanggalWib(sekarang);
	const keMs = (t: string) =>
		Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1, Number(t.slice(8, 10)));
	return Math.round((keMs(tanggalHabis) - keMs(hariIni)) / 86_400_000);
}

export function namaUntukPesan(data: DataMasaAktif): string {
	return data.nama?.trim() || namaProyek();
}

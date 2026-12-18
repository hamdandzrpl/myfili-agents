import { koneksiBuku } from '../db.ts';
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { tanggalWib } from '../../waktu.ts';
import { antreBerkas } from '../../notifikasi.ts';
import { akarEkspor, tulisEkspor } from '../berkas.ts';
import { MIME_XLSX, SheetsError, eksporXlsx, sheetsAktif } from './google.ts';
import { bacaPenanda, simpanPenanda } from './penanda.ts';
import { spreadsheetTersimpan } from './sinkron.ts';

// Kirim salinan Google Sheets sebagai berkas .xlsx ke WhatsApp pemilik.
//
// Sejak cermin Sheets memegang pembukuan, `.abk` tidak perlu lagi membawa
// pembukuan.db: yang dibutuhkan saat data hilang adalah spreadsheet-nya
// sendiri. Berkas .xlsx hasil ekspor Drive bisa dibuka langsung di Google
// Sheets (File > Import) atau di Excel, jadi pemilik punya salinan yang bisa
// dipulihkan tanpa server.
//
// Aturannya:
//   - Sumber: spreadsheet yang SAMA dengan cermin (penanda / BUKU_SHEETS_ID).
//     Tidak ada pembuatan spreadsheet baru di sini, dan tidak ada data yang
//     ditulis ke sheet — hanya dibaca.
//   - Satu spreadsheet bisa memuat beberapa buku (tab per buku). Karena itu
//     pengiriman dikelompokkan per spreadsheet: satu berkas per pemilik, bukan
//     satu berkas per buku (kalau tidak, pemilik menerima berkas kembar).
//   - Tujuan: pemilik buku (usaha.pemilik_jid). Kalau tidak ada, dilewati —
//     jangan kirim data pembukuan ke nomor yang tidak jelas.
//   - Jarak kirim: BACKUP_XLSX_HARI hari (default **1** = sehari sekali) sejak
//     kiriman sukses terakhir untuk spreadsheet itu, dicatat di penanda (berkas),
//     bukan DB, supaya tidak mengubah sidik cermin.
//   - Berkas ditulis lewat tulisEkspor, jadi pagar path/ukuran di berkas.ts
//     tetap berlaku. Tidak ada berkas mentah dari luar yang dikirim.

const MAKS_SPREADSHEET = 10;

export type HasilXlsx = {
	usaha_id: number;
	ok: boolean;
	dilewati?: boolean;
	kode?: string;
	alasan?: string;
	nama?: string;
	ukuran?: number;
	tujuan?: string;
};

// Jarak hari antar kiriman .xlsx. Default **1 hari** (sehari sekali). Nilai
// 1..30; selain itu 1.
//
// Dulu bawaannya 2 hari. Diubah 2026-12-14 atas permintaan pemilik: salinan
// pembukuan di WhatsApp diinginkan sehari sekali, bukan dua hari sekali.
// Perhatikan retensinya: `simpanXlsx()` bawaan 8, jadi dengan kiriman harian
// riwayat di disk tinggal 8 hari (dulu 16). Naikkan `BACKUP_SIMPAN_XLSX` kalau
// ingin riwayat lebih panjang.
export function setiapHariXlsx(): number {
	const teks = process.env.BACKUP_XLSX_HARI?.trim();
	if (!teks) return 1;
	const n = Number(teks);
	if (!Number.isInteger(n) || n < 1 || n > 30) {
		console.warn(`[sheets] BACKUP_XLSX_HARI tidak sah (${teks}); memakai 1.`);
		return 1;
	}
	return n;
}

export function xlsxAktif(): boolean {
	return sheetsAktif();
}

// Berapa berkas .xlsx disimpan per buku. Default 8 (kira-kira **8 hari** pada
// kiriman harian sejak bawaan setiapHariXlsx() = 1). Berkas lama dihapus supaya
// disk panel tidak penuh — yang dikirim sudah ada di WhatsApp pemilik.
// Naikkan ke 14 kalau ingin riwayat dua minggu.
export function simpanXlsx(): number {
	const teks = process.env.BACKUP_SIMPAN_XLSX?.trim();
	if (!teks) return 8;
	const n = Number(teks);
	if (!Number.isInteger(n) || n < 2 || n > 30) {
		console.warn(`[sheets] BACKUP_SIMPAN_XLSX tidak sah (${teks}); memakai 8.`);
		return 8;
	}
	return n;
}

// Buang berkas Pembukuan-*.xlsx tertua di folder usaha. Hanya berkas dengan
// pola nama kita sendiri yang disentuh; hasil ekspor laporan lain tidak.
function rawatXlsx(usahaId: number): void {
	const dir = resolve(akarEkspor(), String(Math.trunc(usahaId)));
	if (!existsSync(dir)) return;
	const berkas = readdirSync(dir)
		.filter((n) => /^Pembukuan-.+\.xlsx$/.test(n))
		.map((n) => ({ n, waktu: statSync(resolve(dir, n)).mtimeMs }))
		.sort((a, b) => b.waktu - a.waktu);
	for (const lama of berkas.slice(simpanXlsx())) {
		try {
			rmSync(resolve(dir, lama.n));
		} catch {
			// Berkas mungkin sedang dibaca antrean kirim; biarkan tick berikutnya.
		}
	}
}

// Satu baris log saat boot. Hanya angka; tanpa ID spreadsheet.
export function logKonfigurasiXlsx(): void {
	if (!sheetsAktif()) {
		console.log('[sheets] salinan .xlsx ke WhatsApp: mati (BUKU_SHEETS=false)');
		return;
	}
	console.log(
		`[sheets] salinan .xlsx ke WhatsApp pemilik tiap ${setiapHariXlsx()} hari (dicek tiap jam), ` +
			'sumber = spreadsheet cermin',
	);
}

function jarakHari(hari: number): number {
	// Toleransi satu menit, sama seperti paket backup: penjadwal berdetak tiap
	// menit sehingga "tepat N hari" bisa meleset beberapa detik.
	return hari * 24 * 3_600_000 - 60_000;
}

// Jam WIB dua digit, untuk nama berkas yang tidak menimpa berkas hari yang sama.
function jamWib(d: Date): string {
	const bagian = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Asia/Jakarta',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	}).formatToParts(d);
	const p: Record<string, string> = {};
	for (const x of bagian) p[x.type] = x.value;
	return `${p.hour ?? '00'}${p.minute ?? '00'}`;
}

function namaBerkas(namaUsaha: string, d: Date): string {
	const bersih = String(namaUsaha || 'Buku')
		.replace(/[^A-Za-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40);
	const tanggal = tanggalWib(d).replace(/-/g, '');
	return `Pembukuan-${bersih || 'Buku'}-${tanggal}-${jamWib(d)}.xlsx`;
}

type BarisUsaha = { id: number; nama: string; pemilik_jid: string | null };

function daftarUsahaPemilik(): BarisUsaha[] {
	try {
		return koneksiBuku()
			.prepare('SELECT id, nama, pemilik_jid FROM usaha ORDER BY id')
			.all() as BarisUsaha[];
	} catch {
		// Pembukuan mati atau skema belum siap: tidak ada yang dikirim.
		return [];
	}
}

// Kelompokkan buku yang menulis ke spreadsheet yang SAMA. Satu ekspor melayani
// semua buku di dalamnya, jadi berkas tidak dikirim berulang. Buku yang belum
// punya spreadsheet dipisahkan supaya bisa dilaporkan "belum_ada_sheet" dan
// tidak diam-diam hilang dari hasil.
type Kelompok = {
	id: string;
	usaha: BarisUsaha[];
};

function kelompokkan(daftar: BarisUsaha[]): { kelompok: Kelompok[]; tanpaSheet: BarisUsaha[] } {
	const peta = new Map<string, Kelompok>();
	const tanpaSheet: BarisUsaha[] = [];
	for (const u of daftar) {
		const id = spreadsheetTersimpan(u.id);
		if (!id) {
			tanpaSheet.push(u);
			continue;
		}
		const ada = peta.get(id);
		if (ada) ada.usaha.push(u);
		else peta.set(id, { id, usaha: [u] });
	}
	return { kelompok: [...peta.values()].slice(0, MAKS_SPREADSHEET), tanpaSheet };
}

// Kirim satu spreadsheet. `paksa` melewati gerbang jarak hari (dipakai manual).
async function kirimKelompok(
	k: Kelompok,
	opsi: { sekarang?: Date; paksa?: boolean },
): Promise<HasilXlsx[]> {
	const d = opsi.sekarang ?? new Date();
	const utama = k.usaha[0];

	// Satu tujuan per pemilik; buku milik nomor yang sama cukup sekali.
	const tujuanPer = new Map<string, BarisUsaha>();
	for (const u of k.usaha) {
		const jid = u.pemilik_jid?.trim();
		if (jid && !tujuanPer.has(jid)) tujuanPer.set(jid, u);
	}
	if (tujuanPer.size === 0) {
		return [{ usaha_id: utama.id, ok: false, dilewati: true, alasan: 'tanpa_pemilik' }];
	}

	if (!opsi.paksa) {
		const terakhir = Date.parse(bacaPenanda(utama.id).xlsx_terakhir ?? '');
		if (Number.isFinite(terakhir) && d.getTime() - terakhir < jarakHari(setiapHariXlsx())) {
			return [{ usaha_id: utama.id, ok: false, dilewati: true, alasan: 'belum_jatuh_tempo' }];
		}
	}

	let isi: Buffer;
	try {
		isi = await eksporXlsx(k.id);
	} catch (error) {
		if (error instanceof SheetsError) {
			return [{ usaha_id: utama.id, ok: false, kode: error.kode, alasan: error.message }];
		}
		throw error;
	}

	const judul = k.usaha.length === 1 ? (utama.nama ?? '') : k.usaha.map((u) => u.nama).join(' + ');
	const berkas = tulisEkspor(utama.id, namaBerkas(judul, d), isi);

	const hasil: HasilXlsx[] = [];
	for (const [jid, u] of tujuanPer) {
		const bukuPemilik = k.usaha.filter((x) => x.pemilik_jid?.trim() === jid);
		try {
			const antrean = antreBerkas(jid, {
				berkas: berkas.relatif,
				nama: berkas.nama,
				mime: MIME_XLSX,
				teks:
					`Salinan pembukuan ${judul} dalam bentuk Excel. ` +
					'Buka di Google Sheets (File > Import) atau di Excel untuk memulihkan data.',
			});
			for (const b of bukuPemilik.length > 0 ? bukuPemilik : [u]) {
				hasil.push({
					usaha_id: b.id,
					ok: true,
					nama: antrean.nama,
					ukuran: antrean.ukuran,
					tujuan: jid,
				});
			}
		} catch (error) {
			hasil.push({
				usaha_id: u.id,
				ok: false,
				kode: 'galat_antre',
				alasan: error instanceof Error ? error.message : String(error),
				tujuan: jid,
			});
		}
	}

	// Penanda ditulis SETELAH berkas masuk antrean: kalau antre gagal seluruhnya,
	// tick berikutnya mencoba lagi alih-alih menunggu dua hari.
	if (hasil.some((h) => h.ok)) {
		for (const u of k.usaha) simpanPenanda(u.id, { xlsx_terakhir: d.toISOString() });
		rawatXlsx(utama.id);
	}

	return hasil;
}

// Semua spreadsheet milik pemilik. Dipakai job terjadwal dan `jalan_job sheets-xlsx`.
export async function kirimXlsxSemua(
	opsi: { sekarang?: Date; paksa?: boolean } = {},
): Promise<HasilXlsx[]> {
	if (!xlsxAktif()) return [];
	const { kelompok, tanpaSheet } = kelompokkan(daftarUsahaPemilik());
	const hasil: HasilXlsx[] = tanpaSheet.map((u) => ({
		usaha_id: u.id,
		ok: false,
		dilewati: true,
		alasan: 'belum_ada_sheet',
	}));
	for (const k of kelompok) {
		try {
			hasil.push(...(await kirimKelompok(k, opsi)));
		} catch (error) {
			hasil.push({
				usaha_id: k.usaha[0].id,
				ok: false,
				kode: 'galat_berkas',
				alasan: error instanceof Error ? error.message : String(error),
			});
		}
	}
	return hasil;
}

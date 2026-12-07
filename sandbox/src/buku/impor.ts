import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { basename, extname, resolve, sep } from 'node:path';
import ExcelJS from 'exceljs';
import { BukuError } from './db.ts';
import { validasiTanggal } from './format.ts';
import type { MasukanKaryawan } from './gaji.ts';

// Berkas MASUK dari user (CSV/XLSX daftar karyawan).
//
// Aturan yang dipegang modul ini:
//   1. Berkas hanya boleh CSV atau XLSX, maksimal 5 MB.
//   2. Path dibuat SISTEM, bukan model: data/masuk/<cap JID>/<stempel>-<nama aman>.
//      Tool tidak menerima path dari model sama sekali; model hanya boleh
//      menyebut id berkas yang sudah dicatat sistem untuk chat itu.
//   3. Path absolut, `..`, dan symlink keluar data/masuk ditolak.
//   4. Parser tidak menulis apa pun ke database. Pratinjau dulu, simpan setelah
//      konfirmasi (dilakukan tool lewat tambahKaryawanBatch).

export const BATAS_BERKAS_MASUK = 5 * 1024 * 1024;
const EKSTENSI_DIIZINKAN = new Set(['.csv', '.xlsx']);
const MAKS_BARIS = 500;

function akarMasuk(): string {
	return resolve(process.cwd(), 'data', 'masuk');
}

function diDalam(akar: string, jalur: string): boolean {
	const a = resolve(akar);
	const j = resolve(jalur);
	return j === a || j.startsWith(a + sep);
}

function gagal(kode: string, pesan: string, rincian?: Record<string, unknown>): never {
	throw new BukuError(kode, pesan, rincian);
}

// Folder per chat: hash JID, bukan JID mentah (tidak ada nomor di nama folder).
function capJid(jid: string): string {
	return createHash('sha256').update(jid).digest('hex').slice(0, 16);
}

function namaAman(nama: string): string {
	const dasar = basename(String(nama ?? 'berkas')).replace(/[^A-Za-z0-9._-]+/g, '-');
	const bersih = dasar.replace(/^[.-]+/, '').slice(0, 100);
	const ekstensi = extname(bersih).toLowerCase();
	if (!EKSTENSI_DIIZINKAN.has(ekstensi)) {
		gagal(
			'jenis_berkas_tidak_didukung',
			`Berkas ${ekstensi || '(tanpa ekstensi)'} tidak bisa dibaca. Kirim daftar karyawan sebagai CSV atau XLSX.`,
		);
	}
	return bersih;
}

export type BerkasMasuk = {
	id: string;
	relatif: string;
	nama: string;
	jenis: 'csv' | 'xlsx';
	ukuran: number;
	diterima: string;
};

function folderChat(jid: string): string {
	return resolve(akarMasuk(), capJid(jid));
}

// Nomor urut berkas per chat. Dipakai sebagai awalan nama supaya urutan
// alfabetis = urutan kedatangan. Ini penting karena dua berkas bisa dikirim
// pada detik yang sama; kalau hanya memakai stempel waktu, "berkas terbaru"
// menjadi tidak deterministik.
function urutBerikut(dir: string): number {
	let isi: string[];
	try {
		isi = readdirSync(dir);
	} catch {
		return 1;
	}
	let maks = 0;
	for (const nama of isi) {
		const cocok = /^(\d{6})-/.exec(nama);
		if (!cocok) continue;
		maks = Math.max(maks, Number(cocok[1]));
	}
	return maks + 1;
}

// Menyimpan berkas masuk. Path dan nama dibuat di sini; pemanggil (channel)
// tidak menentukan lokasi. Nama asli disanitasi dan tetap dipertahankan supaya
// model bisa menyebut nama berkas yang dikenal user.
export function simpanBerkasMasuk(
	jid: string,
	berkas: { nama: string; data: Buffer; mime?: string },
): BerkasMasuk {
	const data = berkas.data;
	if (!data || data.length === 0) gagal('berkas_kosong', 'Berkas yang dikirim kosong.');
	if (data.length > BATAS_BERKAS_MASUK) {
		gagal(
			'berkas_terlalu_besar',
			`Berkas ${Math.round(data.length / 1024 / 1024)} MB melebihi batas ${Math.round(
				BATAS_BERKAS_MASUK / 1024 / 1024,
			)} MB.`,
			{ ukuran: data.length, batas: BATAS_BERKAS_MASUK },
		);
	}

	const nama = namaAman(berkas.nama);
	const jenis = extname(nama).slice(1).toLowerCase() as 'csv' | 'xlsx';
	const dir = folderChat(jid);
	mkdirSync(dir, { recursive: true });

	const stempel = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
	let urut = urutBerikut(dir);
	let namaSimpan = `${String(urut).padStart(6, '0')}-${stempel}-${nama}`;
	let jalur = resolve(dir, namaSimpan);
	while (existsSync(jalur)) {
		urut += 1;
		namaSimpan = `${String(urut).padStart(6, '0')}-${stempel}-${nama}`;
		jalur = resolve(dir, namaSimpan);
	}
	if (!diDalam(dir, jalur)) gagal('path_tidak_aman', 'Berkas masuk di luar folder data/masuk.');

	writeFileSync(jalur, data);
	return {
		id: namaSimpan,
		relatif: `data/masuk/${capJid(jid)}/${namaSimpan}`,
		nama,
		jenis,
		ukuran: data.length,
		diterima: new Date().toISOString(),
	};
}

function infoBerkas(jid: string, namaSimpan: string): BerkasMasuk | undefined {
	const dir = folderChat(jid);
	const jalur = resolve(dir, namaSimpan);
	if (!diDalam(dir, jalur)) return undefined;
	let info;
	try {
		info = statSync(jalur);
	} catch {
		return undefined;
	}
	if (!info.isFile()) return undefined;
	// Bentuk nama: <6 digit urut>-<14 digit stempel>-<nama asli>
	const cocok = /^(\d{6})-(\d{14})-(.+)$/.exec(namaSimpan);
	if (!cocok) return undefined;
	const namaAsli = cocok[3];
	const ekstensi = extname(namaAsli).toLowerCase();
	if (!EKSTENSI_DIIZINKAN.has(ekstensi)) return undefined;
	return {
		id: namaSimpan,
		relatif: `data/masuk/${capJid(jid)}/${namaSimpan}`,
		nama: namaAsli,
		jenis: ekstensi === '.xlsx' ? 'xlsx' : 'csv',
		ukuran: info.size,
		diterima: info.mtime.toISOString(),
	};
}

// Daftar berkas masuk milik chat ini, terbaru dulu. Urutan memakai nomor urut
// sistem (bukan mtime) supaya deterministik walau dua berkas datang berdekatan.
export function daftarBerkasMasuk(jid: string): BerkasMasuk[] {
	let isi: string[];
	try {
		isi = readdirSync(folderChat(jid));
	} catch {
		return [];
	}
	return isi
		.map((n) => infoBerkas(jid, n))
		.filter((x): x is BerkasMasuk => Boolean(x))
		.sort((a, b) => b.id.localeCompare(a.id));
}

// Berkas yang dimaksud. `id` berasal dari sistem (daftar berkas masuk untuk
// chat ini), bukan path dari model. Kalau id kosong, dipakai yang terbaru.
export function ambilBerkasMasuk(jid: string, id?: string): { berkas: BerkasMasuk; data: Buffer } {
	const daftar = daftarBerkasMasuk(jid);
	if (daftar.length === 0) {
		gagal(
			'berkas_masuk_tidak_ada',
			'Belum ada berkas CSV/XLSX yang dikirim ke chat ini. Kirim dulu daftar karyawannya sebagai file, lalu panggil tool ini lagi.',
		);
	}
	const dipilih = id?.trim() ? daftar.find((b) => b.id === id.trim()) : daftar[0];
	if (!dipilih) {
		gagal('berkas_masuk_tidak_ada', `Berkas "${id}" bukan berkas yang dikirim ke chat ini.`, {
			berkas_tersedia: daftar.map((b) => ({ id: b.id, nama: b.nama, diterima: b.diterima })),
		});
	}

	const jalur = resolve(folderChat(jid), dipilih.id);
	// realpath menutup celah symlink: path boleh terlihat di data/masuk tetapi
	// menunjuk ke luar.
	let nyata: string;
	try {
		nyata = realpathSync(jalur);
	} catch {
		gagal('berkas_masuk_tidak_ada', 'Berkas tidak bisa dibuka.');
	}
	if (!diDalam(akarMasuk(), nyata)) {
		gagal('path_tidak_aman', 'Berkas masuk menunjuk ke luar folder data/masuk.');
	}
	return { berkas: dipilih, data: readFileSync(jalur) };
}

// ---------------------------------------------------------------------------
// Angka dan tanggal
// ---------------------------------------------------------------------------

// Uang integer rupiah. Menerima "5000000", "5.000.000", "5,000,000",
// "Rp 5.000.000", "5.000.000,00". Aturan: pemisah yang muncul terakhir dan
// diikuti 1-2 digit dianggap desimal; sisanya pemisah ribuan.
export function bacaRupiah(nilai: unknown): number | undefined {
	if (nilai === null || nilai === undefined) return undefined;
	if (typeof nilai === 'number') {
		if (!Number.isFinite(nilai)) return undefined;
		return Math.trunc(nilai);
	}
	const teks = String(nilai).trim();
	if (!teks) return undefined;
	const bersih = teks.replace(/[^\d.,-]/g, '');
	if (!bersih || !/\d/.test(bersih)) return undefined;

	const negatif = bersih.startsWith('-');
	const angka = bersih.replace(/-/g, '');
	const titik = angka.lastIndexOf('.');
	const koma = angka.lastIndexOf(',');
	const posisiDesimal = Math.max(titik, koma);
	let utuh = angka;
	if (posisiDesimal >= 0) {
		const ekor = angka.slice(posisiDesimal + 1);
		const adaPemisahLain = angka.slice(0, posisiDesimal).match(/[.,]/);
		// "5.000" -> ribuan; "5.000,50" -> desimal; "5,000" -> ribuan.
		if (ekor.length === 3 && !adaPemisahLain) utuh = angka;
		else if (ekor.length > 0 && ekor.length <= 2) utuh = angka.slice(0, posisiDesimal);
	}
	utuh = utuh.replace(/[.,]/g, '');
	if (!/^\d+$/.test(utuh)) return undefined;
	const n = Number(utuh);
	if (!Number.isFinite(n)) return undefined;
	return negatif ? -n : n;
}

// Tanggal "YYYY-MM-DD". Menerima ISO, "DD/MM/YYYY", "DD-MM-YYYY", dan objek
// Date dari ExcelJS. Tanggal yang tidak ada di kalender (31 Februari, bulan 13)
// dikembalikan undefined supaya baris itu dilaporkan sebagai bermasalah, bukan
// lolos ke database dan gagal di tengah proses simpan.
export function bacaTanggal(nilai: unknown): string | undefined {
	if (nilai === null || nilai === undefined) return undefined;
	let teks: string;
	if (nilai instanceof Date) {
		if (Number.isNaN(nilai.getTime())) return undefined;
		const y = nilai.getUTCFullYear();
		const m = String(nilai.getUTCMonth() + 1).padStart(2, '0');
		const d = String(nilai.getUTCDate()).padStart(2, '0');
		teks = `${y}-${m}-${d}`;
	} else {
		const mentah = String(nilai).trim();
		if (!mentah) return undefined;
		const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(mentah);
		if (iso) {
			teks = `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
		} else {
			const lokal = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(mentah);
			if (!lokal) return undefined;
			teks = `${lokal[3]}-${lokal[2].padStart(2, '0')}-${lokal[1].padStart(2, '0')}`;
		}
	}
	try {
		return validasiTanggal(teks);
	} catch {
		return undefined;
	}
}

// ---------------------------------------------------------------------------
// Parser tabel
// ---------------------------------------------------------------------------

type Kolom = keyof MasukanKaryawan | 'nip';

const ALIAS: Record<string, Kolom> = {
	nama: 'nama',
	'nam a': 'nama',
	name: 'nama',
	'karyawan': 'nama',
	'pegawai': 'nama',
	gaji: 'gaji_pokok',
	'gaji pokok': 'gaji_pokok',
	'gaji_pokok': 'gaji_pokok',
	pokok: 'gaji_pokok',
	'upah': 'gaji_pokok',
	tunjangan: 'tunjangan_tetap',
	'tunjangan tetap': 'tunjangan_tetap',
	'tunjangan_tetap': 'tunjangan_tetap',
	nomor: 'nomor',
	'no hp': 'nomor',
	hp: 'nomor',
	wa: 'nomor',
	whatsapp: 'nomor',
	telepon: 'nomor',
	telp: 'nomor',
	jabatan: 'jabatan',
	posisi: 'jabatan',
	'tanggal masuk': 'tanggal_masuk',
	'tgl masuk': 'tanggal_masuk',
	'tanggal_masuk': 'tanggal_masuk',
	masuk: 'tanggal_masuk',
	tipe: 'tipe',
	jenis: 'tipe',
	'jenis gaji': 'tipe',
	'tarif lembur': 'tarif_lembur',
	'tarif_lembur': 'tarif_lembur',
	lembur: 'tarif_lembur',
	ptkp: 'status_ptkp',
	'status ptkp': 'status_ptkp',
	'status_ptkp': 'status_ptkp',
	nip: 'nip',
	nik: 'nip',
	'id karyawan': 'nip',
	rekening: 'rekening',
	'no rekening': 'rekening',
};

function kunciKolom(teks: string): string {
	return teks
		.toLowerCase()
		.replace(/[_\-.]+/g, ' ')
		.replace(/[^a-z0-9 ]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

export type BarisKaryawan = MasukanKaryawan & { baris: number };

export type HasilBacaTabel = {
	kolom: string[];
	kolom_tidak_dikenal: string[];
	baris: BarisKaryawan[];
	baris_gagal: Array<{ baris: number; nama: string; alasan: string }>;
	jumlah_baris: number;
	dipotong: boolean;
	teks: string;
};

function selTeks(nilai: unknown): string {
	if (nilai === null || nilai === undefined) return '';
	if (nilai instanceof Date) return bacaTanggal(nilai) ?? '';
	if (typeof nilai === 'object') {
		const isi = nilai as { text?: string; result?: unknown; richText?: Array<{ text?: string }> };
		if (Array.isArray(isi.richText)) return isi.richText.map((x) => x.text ?? '').join('');
		if (isi.text !== undefined) return String(isi.text);
		if (isi.result !== undefined) return String(isi.result);
		return '';
	}
	return String(nilai);
}

// Deteksi pemisah CSV: hitung `;` dan `,` pada baris judul.
export function deteksiPemisah(teks: string): ';' | ',' {
	const barisJudul = teks.split(/\r?\n/, 1)[0] ?? '';
	const titikKoma = (barisJudul.match(/;/g) ?? []).length;
	const koma = (barisJudul.match(/,/g) ?? []).length;
	return titikKoma >= koma && titikKoma > 0 ? ';' : ',';
}

// Pemisah baris CSV dengan tanda kutip. Ditulis manual karena berkas klien
// sering memuat koma di dalam nama ("Budi, S.Pd").
export function bacaCsv(teks: string, pemisah: ';' | ','): string[][] {
	const baris: string[][] = [];
	let sel: string[] = [];
	let isi = '';
	let dalamKutip = false;

	for (let i = 0; i < teks.length; i += 1) {
		const c = teks[i];
		if (dalamKutip) {
			if (c === '"') {
				if (teks[i + 1] === '"') {
					isi += '"';
					i += 1;
				} else dalamKutip = false;
			} else isi += c;
			continue;
		}
		if (c === '"') {
			dalamKutip = true;
		} else if (c === pemisah) {
			sel.push(isi);
			isi = '';
		} else if (c === '\n') {
			sel.push(isi);
			baris.push(sel);
			sel = [];
			isi = '';
		} else if (c !== '\r') {
			isi += c;
		}
	}
	if (isi.length > 0 || sel.length > 0) {
		sel.push(isi);
		baris.push(sel);
	}
	return baris.filter((b) => b.some((x) => x.trim() !== ''));
}

async function tabelDariXlsx(data: Buffer): Promise<string[][]> {
	const wb = new ExcelJS.Workbook();
	try {
		await wb.xlsx.load(data as unknown as ArrayBuffer);
	} catch {
		gagal('berkas_tidak_terbaca', 'File XLSX tidak bisa dibuka. Pastikan file benar-benar Excel (.xlsx).');
	}
	const ws = wb.worksheets[0];
	if (!ws) gagal('berkas_tidak_terbaca', 'File XLSX tidak punya lembar kerja.');

	const hasil: string[][] = [];
	const lebar = Math.max(1, ws.columnCount);
	ws.eachRow({ includeEmpty: false }, (row) => {
		const baris: string[] = [];
		for (let c = 1; c <= lebar; c += 1) baris.push(selTeks(row.getCell(c).value));
		if (baris.some((x) => x.trim() !== '')) hasil.push(baris);
	});
	return hasil;
}

function rapikanBaris(
	nilai: string[],
	peta: Map<number, Kolom>,
	nomorBaris: number,
): BarisKaryawan | { galat: string } {
	const ambil = (kolom: Kolom): string => {
		for (const [indeks, k] of peta) {
			if (k === kolom) return (nilai[indeks] ?? '').trim();
		}
		return '';
	};

	const nama = ambil('nama');
	if (nama.length < 2) return { galat: 'Nama kosong atau kurang dari 2 karakter.' };

	const pokok = bacaRupiah(ambil('gaji_pokok'));
	if (pokok === undefined || pokok <= 0) {
		return { galat: `Gaji pokok "${ambil('gaji_pokok')}" tidak terbaca sebagai angka rupiah.` };
	}

	const tunjangan = bacaRupiah(ambil('tunjangan_tetap')) ?? 0;
	if (tunjangan < 0) return { galat: 'Tunjangan tetap tidak boleh negatif.' };
	const tarif = bacaRupiah(ambil('tarif_lembur'));
	if (tarif !== undefined && tarif < 0) return { galat: 'Tarif lembur tidak boleh negatif.' };

	const tanggalMasuk = bacaTanggal(ambil('tanggal_masuk'));
	if (ambil('tanggal_masuk') && !tanggalMasuk) {
		return { galat: `Tanggal masuk "${ambil('tanggal_masuk')}" tidak dikenali.` };
	}

	const tipeTeks = kunciKolom(ambil('tipe'));
	let tipe: 'bulanan' | 'harian' | undefined;
	if (tipeTeks) {
		if (tipeTeks.startsWith('har')) tipe = 'harian';
		else if (tipeTeks.startsWith('bul')) tipe = 'bulanan';
		else return { galat: `Tipe "${ambil('tipe')}" tidak dikenal (pakai bulanan atau harian).` };
	}

	return {
		baris: nomorBaris,
		nama,
		gaji_pokok: pokok,
		tunjangan_tetap: tunjangan,
		...(ambil('nomor') ? { nomor: ambil('nomor') } : {}),
		...(ambil('jabatan') ? { jabatan: ambil('jabatan') } : {}),
		...(tanggalMasuk ? { tanggal_masuk: tanggalMasuk } : {}),
		...(tipe ? { tipe } : {}),
		...(tarif !== undefined ? { tarif_lembur: tarif } : {}),
		...(ambil('status_ptkp') ? { status_ptkp: ambil('status_ptkp') } : {}),
		...(ambil('nip') ? { nip: ambil('nip') } : {}),
		...(ambil('rekening') ? { rekening: ambil('rekening') } : {}),
	};
}

export async function bacaDaftarKaryawan(berkas: BerkasMasuk, data: Buffer): Promise<HasilBacaTabel> {
	let tabel: string[][];
	if (berkas.jenis === 'xlsx') {
		tabel = await tabelDariXlsx(data);
	} else {
		const teks = data.toString('utf8').replace(/^\uFEFF/, '');
		tabel = bacaCsv(teks, deteksiPemisah(teks));
	}

	if (tabel.length === 0) gagal('berkas_kosong', 'Isi berkas kosong; tidak ada baris yang bisa dibaca.');

	const judul = tabel[0] ?? [];
	const peta = new Map<number, Kolom>();
	const kolom: string[] = [];
	const tidakDikenal: string[] = [];
	judul.forEach((sel, indeks) => {
		const kunci = kunciKolom(sel);
		if (!kunci) return;
		const kolomDikenal = ALIAS[kunci];
		if (!kolomDikenal) {
			tidakDikenal.push(sel.trim());
			return;
		}
		if ([...peta.values()].includes(kolomDikenal)) return;
		peta.set(indeks, kolomDikenal);
		kolom.push(kolomDikenal);
	});

	if (!peta.size) {
		gagal(
			'judul_kolom_tidak_dikenal',
			'Baris pertama tidak memuat kolom yang dikenal. Minimal butuh kolom "nama" dan "gaji_pokok".',
			{ judul: judul.map((x) => x.trim()).filter(Boolean).slice(0, 20) },
		);
	}
	if (![...peta.values()].includes('nama')) {
		gagal('kolom_nama_tidak_ada', 'Kolom "nama" tidak ditemukan di baris pertama.', {
			judul: judul.map((x) => x.trim()).filter(Boolean).slice(0, 20),
		});
	}
	if (![...peta.values()].includes('gaji_pokok')) {
		gagal('kolom_gaji_tidak_ada', 'Kolom "gaji_pokok" tidak ditemukan di baris pertama.', {
			judul: judul.map((x) => x.trim()).filter(Boolean).slice(0, 20),
		});
	}

	const isi = tabel.slice(1);
	const dipotong = isi.length > MAKS_BARIS;
	const baris: BarisKaryawan[] = [];
	const gagalBaris: HasilBacaTabel['baris_gagal'] = [];

	for (const [indeks, nilai] of isi.slice(0, MAKS_BARIS).entries()) {
		const nomorBaris = indeks + 2; // baris 1 = judul
		const hasil = rapikanBaris(nilai, peta, nomorBaris);
		if ('galat' in hasil) {
			const namaSel = [...peta.entries()].find(([, k]) => k === 'nama')?.[0];
			gagalBaris.push({
				baris: nomorBaris,
				nama: String(namaSel === undefined ? '' : (nilai[namaSel] ?? '')).trim(),
				alasan: hasil.galat,
			});
			continue;
		}
		baris.push(hasil);
	}

	const teks = [
		`Berkas ${berkas.nama} (${berkas.jenis.toUpperCase()}): ${baris.length} baris terbaca${
			gagalBaris.length > 0 ? `, ${gagalBaris.length} baris bermasalah` : ''
		}${dipotong ? `, dipotong pada ${MAKS_BARIS} baris` : ''}.`,
		`Kolom terbaca: ${kolom.join(', ') || '-'}.`,
		...(tidakDikenal.length > 0 ? [`Kolom diabaikan: ${tidakDikenal.join(', ')}.`] : []),
	].join('\n');

	return {
		kolom,
		kolom_tidak_dikenal: tidakDikenal,
		baris,
		baris_gagal: gagalBaris,
		jumlah_baris: isi.length,
		dipotong,
		teks,
	};
}

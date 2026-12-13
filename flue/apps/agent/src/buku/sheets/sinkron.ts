import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { koneksiBuku, kolomTabel, waktuIso } from '../db.ts';
import { bacaPenanda, simpanPenanda } from './penanda.ts';
import { TABEL_SIDIK } from '../../backup/sidik.ts';
import { tanggalPendek } from '../format.ts';
import { tanggalWib } from '../../waktu.ts';
import {
	SheetsError,
	bagikanDrive,
	buatSpreadsheet,
	cekSpreadsheetMilikPemilik,
	folderIdSheets,
	idSheetsDipaksa,
	infoSpreadsheet,
	kosongkanTab,
	pastikanTab,
	sheetsAktif,
	tambahBaris,
	tulisTab,
	type Baris,
	type InfoSpreadsheet,
} from './google.ts';

// Cermin Google Sheets untuk pembukuan. Arahnya SATU: SQLite -> Sheets.
//
// Buku tetap ditulis di SQLite, karena hanya di sana ada transaksi dan jaminan
// balance. Sheet adalah salinan yang selalu ada, bisa dibuka dari mana saja, dan
// cukup untuk membangun ulang database kalau server lenyap.
//
// Empat tab:
//   _data  satu baris = satu baris database, disimpan sebagai JSON.
//          Bentuk JSON dipilih supaya pemulihan tidak bergantung pada skema:
//          kolom yang ditambahkan versi baru cukup muncul di baris baru, dan
//          pemulih versi lama tidak gagal karenanya.
//   Buku   jurnal rapi untuk dibaca manusia.
//   Rekap  ringkasan per bulan + saldo kas.
//   Status kunci kejujuran: waktu sinkron, jumlah baris, dan sidik isi data.
//
// Semua tab ditulis ULANG PENUH, bukan ditambahi. Alasannya: jurnal di app ini
// tidak pernah dihapus tetapi bisa bertambah dalam satu transaksi, dan tulis
// ulang bersifat idempoten — mustahil menghasilkan baris dobel. Biayanya dijaga
// oleh sidik: kalau isi data tidak berubah, sinkron dilewati tanpa satu pun
// permintaan ke Google.

export const TAB_CERMIN = ['_data', 'Buku', 'Rekap', 'Status'] as const;
export const TAB_DATA = '_data';
export const TAB_BUKU = 'Buku';
export const TAB_REKAP = 'Rekap';
export const TAB_STATUS = 'Status';

// Penanda sinkron (id spreadsheet, url, waktu, sidik) disimpan di BERKAS
// data/sheets.json, bukan di tabel pengaturan. Alasannya: tabel pengaturan ikut
// dihitung dalam sidik isi data, jadi menyimpan penanda di sana akan mengubah
// sidiknya sendiri — sinkron tidak akan pernah "tidak ada perubahan" dan
// pemulihan tidak akan pernah cocok. Lihat penanda.ts.

// Urutan sisip saat memulihkan: induk dulu, anak kemudian, supaya foreign key
// tidak dilanggar. Berbeda dari urutan TABEL_SIDIK yang diurut abjad demi hash.
export const URUTAN_PULIH = [
	'usaha',
	'pengguna',
	'buku_aktif',
	'akun',
	'kategori',
	'jurnal',
	'jurnal_baris',
	'audit',
	'periode',
	'nomor_urut',
	'pengaturan',
	'jadwal_buku',
	'karyawan',
	'komponen_gaji',
	'absensi',
	'pinjaman',
	'payroll',
	'payroll_baris',
	'faktur',
	'kunci_job',
] as const;

// Tabel yang dicerminkan: TABEL_SIDIK (definisi "data milik usaha") ditambah dua
// tabel teknis yang wajib ikut supaya pemulihan tidak merusak apa pun:
//   nomor_urut  tanpanya, nomor jurnal setelah pulih mulai dari 1 lagi dan
//               bentrok dengan UNIQUE(usaha_id, nomor).
//   kunci_job   tanpanya, rekap yang sudah terkirim bisa terkirim lagi.
const TAMBAHAN_CERMIN = ['nomor_urut', 'kunci_job'] as const;

export function tabelCermin(): string[] {
	return [...TABEL_SIDIK.pembukuan, ...TAMBAHAN_CERMIN];
}

// Tabel anak tidak punya kolom usaha_id; barisnya disaring lewat induknya.
//
// WAJIB lengkap: setiap tabel cermin yang tidak punya `usaha_id` dan punya
// induk harus terdaftar di sini. Kalau terlewat, tabel itu jatuh ke cabang
// "tanpa penyaring" dan SEMUA baris dari SEMUA buku ikut tercermin. Itu bukan
// sekadar salah hitung: sheet berisi baris anak milik buku lain, dan saat
// dipulihkan `PRAGMA foreign_key_check` menemukan induknya tidak ada, sehingga
// pemulihan ditolak dengan "melanggar relasi antar tabel" padahal pemilik tidak
// menyentuh apa pun. Kasus nyata: `jurnal_baris` pernah terlewat.
const LEWAT_INDUK: Record<string, { kolom: string; induk: string }> = {
	jurnal_baris: { kolom: 'jurnal_id', induk: 'jurnal' },
	absensi: { kolom: 'karyawan_id', induk: 'karyawan' },
	pinjaman: { kolom: 'karyawan_id', induk: 'karyawan' },
	payroll_baris: { kolom: 'payroll_id', induk: 'payroll' },
};

// Satu-satunya tabel yang memang global (tidak dimiliki satu buku) dan boleh
// dicerminkan utuh. Daftar putih, bukan daftar hitam: tabel lain yang tidak
// punya usaha_id DAN tidak punya induk penyaring adalah tanda ada yang lupa
// didaftarkan di LEWAT_INDUK, jadi lebih baik dilewati dengan peringatan
// daripada menulis baris buku lain ke sheet satu buku.
const TABEL_GLOBAL = new Set(['kunci_job']);

function barisUsaha(k: DatabaseSync, tabel: string, usahaId: number): Array<Record<string, unknown>> {
	const kolom = kolomTabel(k, tabel);
	if (kolom.length === 0) return [];

	if (tabel === 'usaha') {
		return k.prepare('SELECT * FROM usaha WHERE id = ? ORDER BY id').all(usahaId) as Array<Record<string, unknown>>;
	}
	if (kolom.includes('usaha_id')) {
		return k.prepare(`SELECT * FROM ${tabel} WHERE usaha_id = ? ORDER BY rowid`).all(usahaId) as Array<
			Record<string, unknown>
		>;
	}

	const lewat = LEWAT_INDUK[tabel];
	if (lewat && kolomTabel(k, lewat.induk).includes('usaha_id')) {
		return k
			.prepare(
				`SELECT * FROM ${tabel} WHERE ${lewat.kolom} IN (SELECT id FROM ${lewat.induk} WHERE usaha_id = ?) ORDER BY rowid`,
			)
			.all(usahaId) as Array<Record<string, unknown>>;
	}

	// Tabel global tanpa usaha_id (mis. kunci_job): semua baris.
	if (TABEL_GLOBAL.has(tabel)) {
		return k.prepare(`SELECT * FROM ${tabel} ORDER BY rowid`).all() as Array<Record<string, unknown>>;
	}

	// Sampai di sini berarti tabel tidak punya usaha_id, tidak punya induk yang
	// bisa dipakai menyaring, dan bukan tabel global. Jangan cerminkan: barisnya
	// tidak bisa dipastikan milik buku ini.
	console.warn(`[sheets] lewati tabel ${tabel}: tidak punya usaha_id maupun induk penyaring.`);
	return [];
}

function jsonAman(b: Record<string, unknown>): string {
	return JSON.stringify(b, (_k, v) => (typeof v === 'bigint' ? Number(v) : v));
}

// Satu baris cermin -> satu baris teks yang stabil. Kunci objek diurutkan
// supaya urutan kolom di JSON (yang bisa berubah antar versi) tidak mengubah
// sidik. Nilai dinormalkan lewat JSON biasa.
export function teksCermin(tabel: string, id: string, data: Record<string, unknown>): string {
	const urut = Object.keys(data).sort();
	const isi: Record<string, unknown> = {};
	for (const k of urut) isi[k] = data[k];
	return `${tabel}|${id}|${JSON.stringify(isi, (_k, v) => (typeof v === 'bigint' ? Number(v) : v))}`;
}

// Sidik isi CERMIN, bukan sidik database utuh.
//
// `hitungSidik()` di backup menghitung seluruh database, sedangkan satu
// spreadsheet hanya memuat SATU buku. Sidik di sini dihitung dari baris yang
// benar-benar ditulis ke tab _data: `tabel|id|json` per baris, diurutkan lalu
// di-hash sha256. Diurutkan karena urutan tabel saat menyusun cermin (sinkron)
// dan saat memulihkan berbeda; urutan tidak boleh menjadi perbedaan palsu.
//
// Dipakai untuk dua hal: (a) mendeteksi "tidak ada perubahan" supaya sinkron
// tidak mengunggah ulang tanpa alasan, (b) memastikan sheet yang dipulihkan
// masih sama dengan yang terakhir ditulis. Untuk (b), kolom yang tidak dikenal
// skema sekarang dibuang lebih dulu (lihat sidikDariSheet di pulihkan.ts),
// jadi sheet dari versi aplikasi lebih baru tetap bisa dipulihkan.
export function sidikCermin(dataBaris: Baris[]): string {
	const teks = dataBaris
		.slice(1) // lewati judul
		.map((r) => {
			const tabel = String(r[0] ?? '');
			const id = String(r[1] ?? '');
			const mentah = String(r[2] ?? '');
			try {
				return teksCermin(tabel, id, JSON.parse(mentah) as Record<string, unknown>);
			} catch {
				return `${tabel}|${id}|${mentah}`;
			}
		})
		.sort()
		.join('\n');
	return createHash('sha256').update(teks).digest('hex');
}

function potong<T>(daftar: T[], ukuran: number): T[][] {
	const hasil: T[][] = [];
	for (let i = 0; i < daftar.length; i += ukuran) hasil.push(daftar.slice(i, i + ukuran));
	return hasil;
}

export type HasilSinkron = {
	ok: boolean;
	usaha_id: number;
	dilewati?: boolean;
	spreadsheet_id?: string;
	url?: string;
	baris_data?: number;
	baris_buku?: number;
	sidik?: string;
	terakhir?: string;
	kode?: string;
	alasan?: string;
};

function judulSpreadsheet(namaUsaha: string): string {
	return `Pembukuan - ${namaUsaha}`;
}

// Tentukan spreadsheet mana yang dipakai untuk satu buku.
//
// Tiga jalur, berurutan:
//   1. BUKU_SHEETS_ID di .env  -> pemilik sudah menyiapkan spreadsheet sendiri.
//      Ini jalur yang benar untuk service account biasa (tanpa kuota Drive).
//   2. Penanda tersimpan       -> spreadsheet yang pernah dibuat/dipakai.
//   3. Buat baru               -> hanya berhasil kalau service account punya
//      kuota Drive; kalau tidak, Google menolak dengan kode `kuota_penuh`.
export async function pastikanSpreadsheet(usahaId: number): Promise<InfoSpreadsheet> {
	const k = koneksiBuku();
	const baris = k.prepare('SELECT nama FROM usaha WHERE id = ?').get(usahaId) as { nama?: string } | undefined;
	if (!baris?.nama) throw new SheetsError('tidak_ditemukan', `Buku usaha ${usahaId} tidak ada.`);

	// 1. Spreadsheet milik pemilik.
	const dipaksa = idSheetsDipaksa();
	if (dipaksa) {
		const tersimpan = bacaPenanda(usahaId).id?.trim();
		if (tersimpan !== dipaksa) {
			// Pastikan dulu berkasnya benar-benar bisa dibuka, baru dicatat.
			// Tanpa ini, ID salah baru ketahuan saat menulis data.
			await cekSpreadsheetMilikPemilik(dipaksa);
			simpanPenanda(usahaId, { id: dipaksa, url: `https://docs.google.com/spreadsheets/d/${dipaksa}/edit` });
		}
		await pastikanTab(dipaksa, [...TAB_CERMIN]);
		return await infoSpreadsheet(dipaksa);
	}

	// 2. Spreadsheet yang sudah pernah dipakai buku ini.
	const tersimpan = bacaPenanda(usahaId).id?.trim();
	if (tersimpan) {
		try {
			await pastikanTab(tersimpan, [...TAB_CERMIN]);
			return await infoSpreadsheet(tersimpan);
		} catch (error) {
			// Spreadsheet dihapus atau ID basi: buat yang baru, jangan berhenti
			// selamanya karena satu ID rusak.
			if (error instanceof SheetsError && error.kode === 'tidak_ditemukan') {
				simpanPenanda(usahaId, { id: '', url: '' });
			} else {
				throw error;
			}
		}
	}

	// 3. Buat baru, taruh di folder kalau BUKU_SHEETS_FOLDER_ID diisi. Untuk
	// service account tanpa kuota ini tetap gagal dengan kode `kuota_penuh`;
	// pesannya menyuruh memakai BUKU_SHEETS_ID.
	const info = await buatSpreadsheet(judulSpreadsheet(baris.nama), [...TAB_CERMIN], folderIdSheets());
	simpanPenanda(usahaId, { id: info.id, url: info.url });

	// Bagikan ke email pemilik lewat BUKU_SHEETS_BAGIKAN (boleh lebih dari satu,
	// pisah koma). Service account tetap pemilik berkas; ini hanya supaya pemilik
	// bisa membukanya tanpa meminta akses.
	const bagikan = (process.env.BUKU_SHEETS_BAGIKAN ?? '')
		.split(',')
		.map((s) => s.trim())
		.filter((s) => s.includes('@'));
	for (const email of bagikan) {
		try {
			await bagikanDrive(info.id, email, 'writer');
		} catch (error) {
			console.warn(
				`[sheets] gagal membagikan spreadsheet ke ${email}:`,
				error instanceof Error ? error.message : error,
			);
		}
	}
	return info;
}

export function spreadsheetTersimpan(usahaId: number): string | undefined {
	const id = bacaPenanda(usahaId).id?.trim();
	return id || undefined;
}

export function tautanSpreadsheet(usahaId: number): string | undefined {
	const url = bacaPenanda(usahaId).url?.trim();
	if (url) return url;
	const id = spreadsheetTersimpan(usahaId);
	return id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : undefined;
}

export function terakhirSinkron(usahaId: number): string | undefined {
	const nilai = bacaPenanda(usahaId).terakhir?.trim();
	return nilai || undefined;
}

function susunBuku(k: DatabaseSync, usahaId: number): Baris[] {
	const hasil: Baris[] = [['tanggal', 'nomor', 'keterangan', 'kode_akun', 'nama_akun', 'debit', 'kredit', 'jenis']];
	const baris = k
		.prepare(
			`SELECT j.tanggal, j.nomor, j.keterangan, a.kode, a.nama AS nama_akun,
			        b.debit, b.kredit, j.jenis
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ?
			 ORDER BY j.tanggal, j.id, b.id`,
		)
		.all(usahaId) as Array<Record<string, unknown>>;

	for (const r of baris) {
		hasil.push([
			String(r.tanggal ?? ''),
			String(r.nomor ?? ''),
			String(r.keterangan ?? ''),
			String(r.kode ?? ''),
			String(r.nama_akun ?? ''),
			Number(r.debit ?? 0),
			Number(r.kredit ?? 0),
			String(r.jenis ?? ''),
		]);
	}
	return hasil;
}

function susunRekap(k: DatabaseSync, usahaId: number): Baris[] {
	const hasil: Baris[] = [['bulan', 'pendapatan', 'beban', 'laba_bersih', 'jumlah_transaksi']];

	const perBulan = k
		.prepare(
			`SELECT substr(j.tanggal, 1, 7) AS bulan,
			        COALESCE(SUM(CASE WHEN a.tipe = 'pendapatan' THEN b.kredit - b.debit ELSE 0 END), 0) AS pendapatan,
			        COALESCE(SUM(CASE WHEN a.tipe IN ('beban', 'hpp') THEN b.debit - b.kredit ELSE 0 END), 0) AS beban,
			        COUNT(DISTINCT j.id) AS jumlah
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final'
			 GROUP BY bulan
			 ORDER BY bulan`,
		)
		.all(usahaId) as Array<Record<string, unknown>>;

	for (const r of perBulan) {
		const pendapatan = Number(r.pendapatan ?? 0);
		const beban = Number(r.beban ?? 0);
		hasil.push([String(r.bulan ?? ''), pendapatan, beban, pendapatan - beban, Number(r.jumlah ?? 0)]);
	}

	// Saldo kas per akun, di bawah ringkasan bulanan dengan penanda sendiri.
	const kas = k
		.prepare(
			`SELECT a.kode, a.nama,
			        COALESCE(SUM(b.debit), 0) - COALESCE(SUM(b.kredit), 0) AS saldo
			 FROM akun a
			 LEFT JOIN jurnal_baris b ON b.akun_id = a.id
			 WHERE a.usaha_id = ? AND a.is_kas = 1
			 GROUP BY a.id
			 ORDER BY a.kode`,
		)
		.all(usahaId) as Array<Record<string, unknown>>;

	hasil.push(['', '', '', '', '']);
	hasil.push(['SALDO KAS', '', '', '', '']);
	let total = 0;
	for (const r of kas) {
		const saldo = Number(r.saldo ?? 0);
		total += saldo;
		hasil.push([`${r.kode} ${r.nama}`, '', '', saldo, '']);
	}
	hasil.push(['TOTAL KAS', '', '', total, '']);
	return hasil;
}

function jumlahJurnal(k: DatabaseSync, usahaId: number): number {
	const b = k.prepare('SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ?').get(usahaId) as { n?: number } | undefined;
	return Number(b?.n ?? 0);
}

// Sinkron satu buku. Idempoten: memanggilnya dua kali menghasilkan sheet yang
// sama, bukan baris dobel.
export async function sinkronUsaha(
	usahaId: number,
	opsi: { paksa?: boolean } = {},
): Promise<HasilSinkron> {
	if (!sheetsAktif()) {
		return { ok: false, usaha_id: usahaId, kode: 'mati', alasan: 'Sinkron Sheets dimatikan (BUKU_SHEETS).' };
	}

	const k = koneksiBuku();

	// Susun isi cermin lebih dulu, lalu hitung sidiknya. Sidik dihitung dari
	// baris yang BENAR-BENAR akan ditulis, bukan dari database utuh, supaya
	// cocok persis dengan yang bisa dipulihkan dari sheet (satu buku saja).
	const { baris: dataBaris, jumlah: jumlahData } = susunDataCermin(k, usahaId);

	const sidik = sidikCermin(dataBaris);
	const sidikTerakhir = bacaPenanda(usahaId).sidik?.trim();

	// Deteksi perubahan: sidik yang sama = tidak ada yang perlu diunggah. Ini
	// yang membuat sinkron tiap 15 menit tidak memakan kuota sama sekali saat
	// tidak ada transaksi baru.
	if (!opsi.paksa && sidikTerakhir === sidik && spreadsheetTersimpan(usahaId)) {
		return {
			ok: true,
			usaha_id: usahaId,
			dilewati: true,
			sidik,
			terakhir: terakhirSinkron(usahaId),
			url: tautanSpreadsheet(usahaId),
			alasan: 'Isi data tidak berubah sejak sinkron terakhir.',
		};
	}

	let info: InfoSpreadsheet;
	try {
		info = await pastikanSpreadsheet(usahaId);
	} catch (error) {
		if (error instanceof SheetsError) {
			return { ok: false, usaha_id: usahaId, kode: error.kode, alasan: error.message };
		}
		throw error;
	}

	const bukuBaris = susunBuku(k, usahaId);
	const rekapBaris = susunRekap(k, usahaId);
	const terakhir = waktuIso();

	const statusBaris: Baris[] = [
		['kunci', 'nilai'],
		['terakhir_sinkron', terakhir],
		['terakhir_sinkron_wib', tanggalPendek(tanggalWib())],
		['jumlah_baris_data', jumlahData],
		['jumlah_baris_buku', Math.max(0, bukuBaris.length - 1)],
		['jumlah_jurnal', jumlahJurnal(k, usahaId)],
		['sidik', sidik],
		['versi_sheets', '1'],
		['catatan', 'Tab _data adalah salinan lengkap. Tab Buku/Rekap hanya untuk dibaca.'],
	];

	try {
		// _data ditulis bertahap: satu permintaan besar ditolak Google.
		await kosongkanTab(info.id, TAB_DATA);
		for (const bagian of potong(dataBaris, 500)) {
			await tambahBaris(info.id, TAB_DATA, bagian);
		}

		await tulisTab(info.id, TAB_BUKU, bukuBaris);
		await tulisTab(info.id, TAB_REKAP, rekapBaris);
		// Status ditulis PALING AKHIR: selama sidik belum tercatat, pemulihan
		// menolak sheet yang isinya belum lengkap.
		await tulisTab(info.id, TAB_STATUS, statusBaris);
	} catch (error) {
		if (error instanceof SheetsError) {
			return {
				ok: false,
				usaha_id: usahaId,
				kode: error.kode,
				alasan: error.message,
				spreadsheet_id: info.id,
				url: info.url,
			};
		}
		throw error;
	}

	simpanPenanda(usahaId, { id: info.id, url: info.url, terakhir, sidik });

	return {
		ok: true,
		usaha_id: usahaId,
		spreadsheet_id: info.id,
		url: info.url,
		baris_data: jumlahData,
		baris_buku: Math.max(0, bukuBaris.length - 1),
		sidik,
		terakhir,
	};
}

// Susun baris _data dari database mana pun (DB live atau DB hasil pulih).
// Dipakai sinkron (untuk menulis) dan pemulihan (untuk memverifikasi bahwa
// database yang dibangun ulang menghasilkan sidik yang sama dengan sheet).
export function susunDataCermin(k: DatabaseSync, usahaId: number): { baris: Baris[]; jumlah: number } {
	const dataBaris: Baris[] = [['tabel', 'id', 'json']];
	let jumlah = 0;
	for (const nama of tabelCermin()) {
		let isi: Array<Record<string, unknown>>;
		try {
			isi = barisUsaha(k, nama, usahaId);
		} catch (error) {
			console.warn(`[sheets] lewati tabel ${nama}:`, error instanceof Error ? error.message : error);
			continue;
		}
		for (const b of isi) {
			const id = b.id ?? b.kunci ?? b.jid ?? b.bulan ?? '';
			dataBaris.push([nama, String(id), jsonAman(b)]);
			jumlah += 1;
		}
	}
	return { baris: dataBaris, jumlah };
}

export function daftarUsaha(): Array<{ id: number; nama: string }> {
	return koneksiBuku().prepare('SELECT id, nama FROM usaha ORDER BY id').all() as Array<{ id: number; nama: string }>;
}

// Sinkron semua buku. Satu buku gagal tidak menghentikan yang lain.
export async function sinkronSemua(opsi: { paksa?: boolean } = {}): Promise<HasilSinkron[]> {
	if (!sheetsAktif()) return [];
	const hasil: HasilSinkron[] = [];
	for (const u of daftarUsaha()) {
		try {
			hasil.push(await sinkronUsaha(u.id, opsi));
		} catch (error) {
			hasil.push({
				ok: false,
				usaha_id: u.id,
				kode: 'galat',
				alasan: error instanceof Error ? error.message : String(error),
			});
		}
	}
	return hasil;
}

export function ringkasSinkron(hasil: HasilSinkron): string {
	if (!hasil.ok) return `Buku ${hasil.usaha_id}: gagal (${hasil.kode}) — ${hasil.alasan ?? ''}`;
	if (hasil.dilewati) return `Buku ${hasil.usaha_id}: tidak ada perubahan.`;
	return `Buku ${hasil.usaha_id}: ${hasil.baris_data} baris data, ${hasil.baris_buku} baris buku -> ${hasil.url}`;
}

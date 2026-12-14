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
	bacaTab,
	buatSpreadsheet,
	cekSpreadsheetMilikPemilik,
	folderIdSheets,
	gantiNamaTab,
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
import {
	TAB_BUKU_LAMA,
	TAB_DATA_LAMA,
	TAB_DAFTAR,
	TAB_REKAP_LAMA,
	TAB_STATUS_LAMA,
	tabBuku,
	tabCermin,
	tabData,
	tabRekap,
	tabStatus,
} from './tab.ts';
import { bacaDaftar, daftarDariTab, gabungDaftar, lengkapiDariStatus, susunDaftar, uraiStatus, type BukuDaftar } from './daftar.ts';
import { uraiData } from './data-tab.ts';

// Cermin Google Sheets untuk pembukuan. Arahnya SATU: SQLite -> Sheets.
//
// Buku tetap ditulis di SQLite, karena hanya di sana ada transaksi dan jaminan
// balance. Sheet adalah salinan yang selalu ada, bisa dibuka dari mana saja, dan
// cukup untuk membangun ulang database kalau server lenyap.
//
// Empat tab per buku:
//   _data#<id>  satu baris = satu baris database, disimpan sebagai JSON.
//               Bentuk JSON dipilih supaya pemulihan tidak bergantung pada
//               skema: kolom yang ditambahkan versi baru cukup muncul di baris
//               baru, dan pemulih versi lama tidak gagal karenanya.
//   Buku#<id>   jurnal rapi untuk dibaca manusia.
//   Rekap#<id>  ringkasan per bulan + saldo kas.
//   Status#<id> kunci kejujuran: waktu sinkron, jumlah baris, dan sidik isi data.
//
// Ditambah satu tab `Daftar` untuk seluruh spreadsheet: peta id buku -> nama,
// sekaligus daftar buku yang dipulihkan otomatis saat database kosong.
//
// Semua tab ditulis ULANG PENUH, bukan ditambahi. Alasannya: jurnal di app ini
// tidak pernah dihapus tetapi bisa bertambah dalam satu transaksi, dan tulis
// ulang bersifat idempoten — mustahil menghasilkan baris dobel. Biayanya dijaga
// oleh sidik: kalau isi data tidak berubah, sinkron dilewati tanpa satu pun
// permintaan ke Google.

// Empat tab per buku (lihat tab.ts). Namanya memuat id buku, jadi beberapa buku
// boleh berbagi satu spreadsheet tanpa saling menimpa. Konstanta lama
// (`TAB_DATA` dll.) dipertahankan sebagai nama TANPA akhiran hanya untuk membaca
// sheet versi lama; jangan dipakai untuk menulis.
export {
	TAB_BUKU_LAMA as TAB_BUKU,
	TAB_DATA_LAMA as TAB_DATA,
	TAB_DAFTAR,
	TAB_REKAP_LAMA as TAB_REKAP,
	TAB_STATUS_LAMA as TAB_STATUS,
	tabBuku,
	tabCermin,
	tabData,
	tabRekap,
	tabStatus,
} from './tab.ts';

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

// Dipakai pulihkan.ts: baris tabel global datang dari setiap buku, jadi saat
// beberapa buku dipulihkan bersama, duplikatnya harus diabaikan.
export function tabelGlobal(): Set<string> {
	return TABEL_GLOBAL;
}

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

// Pemilik tab format lama. Namanya tidak memuat id buku, jadi pemiliknya harus
// dibaca dari isinya: baris `usaha` di `_data`, atau kunci `usaha_id` di `Status`.
//
// Hasilnya tiga kemungkinan:
//   ada=false          -> tidak ada tab lama, tidak perlu dijaga.
//   ada=true, id=null  -> tab lama ada tetapi pemiliknya TIDAK PASTI (kosong,
//                         rusak, atau berisi beberapa buku sekaligus).
//   ada=true, id=n     -> tab lama milik buku n.
//
// Pemanggil hanya memindahnamakan tab lama kalau pemiliknya PASTI buku yang
// sedang disinkronkan. Selain itu tab lama dibiarkan: lebih baik ada tab sisa
// yang tidak dipakai daripada salinan sebuah buku ditimpa buku lain.
async function pemilikTabLama(
	id: string,
	info: InfoSpreadsheet,
): Promise<{ ada: boolean; id: number | null }> {
	const adaData = info.tab.includes(TAB_DATA_LAMA);
	const adaStatus = info.tab.includes(TAB_STATUS_LAMA);
	if (!adaData && !adaStatus) return { ada: false, id: null };

	if (adaData) {
		try {
			const usaha = uraiData(await bacaTab(id, TAB_DATA_LAMA)).perTabel.get('usaha') ?? [];
			const kandidat = new Set<number>();
			for (const b of usaha) {
				const n = Number(b.data.id);
				if (Number.isInteger(n) && n > 0) kandidat.add(n);
			}
			// Lebih dari satu buku = cermin versi lama yang menulis semua buku ke
			// satu tab. Tab itu tidak boleh diklaim buku mana pun.
			if (kandidat.size === 1) return { ada: true, id: [...kandidat][0]! };
			if (kandidat.size > 1) return { ada: true, id: null };
		} catch {
			return { ada: true, id: null };
		}
	}

	if (adaStatus) {
		try {
			for (const r of await bacaTab(id, TAB_STATUS_LAMA)) {
				if (String(r[0] ?? '').trim() !== 'usaha_id') continue;
				const n = Number(r[1]);
				if (Number.isInteger(n) && n > 0) return { ada: true, id: n };
			}
		} catch {
			return { ada: true, id: null };
		}
	}
	return { ada: true, id: null };
}

// Pastikan spreadsheet siap untuk satu buku: tab per buku ada, dan tab lama
// (`_data`, `Buku`, `Rekap`, `Status`) dipindahkan ke nama berakhiran id buku —
// tetapi HANYA kalau tab lama itu benar-benar milik buku ini.
//
// Migrasi hanya MENGUBAH NAMA tab, tidak pernah menghapus isi. Kalau penggantian
// nama gagal (izin, kuota, tab tujuan sudah ada), tab lama dibiarkan apa adanya
// dan sinkron tetap menulis ke tab baru — tidak ada data yang hilang, hanya
// pemilik mungkin melihat tab lama yang sudah tidak dipakai.
async function siapkanTab(id: string, usahaId: number): Promise<void> {
	// Urutannya penting: tab lama harus DIGANTI NAMA sebelum `pastikanTab` membuat
	// tab baru. Kalau dibalik, tab `_data#1` sudah ada saat migrasi diperiksa,
	// migrasi dilewati, dan pemilik melihat dua tab mirip selamanya.
	const info = await infoSpreadsheet(id);
	const lama = await pemilikTabLama(id, info);
	if (lama.ada && lama.id !== usahaId) {
		// Tab lama tidak bisa diklaim buku ini: isinya milik buku LAIN, atau berisi
		// beberapa buku sekaligus (sisa cermin versi lama), atau tidak terbaca.
		// Kalau dipindahnamakan, sinkron berikutnya akan menimpanya dan pemiliknya
		// kehilangan salinan. Tab lama dibiarkan sebagai arsip; buku pemiliknya
		// memindahkannya sendiri saat giliran sinkronnya.
		console.warn(
			`[sheets] tab lama di spreadsheet ${id} bukan milik buku ${usahaId} ` +
				`(terbaca: ${lama.id ?? 'tidak pasti'}); migrasi dilewati.`,
		);
		await pastikanTab(id, [TAB_DAFTAR, ...tabCermin(usahaId)]);
		return;
	}
	for (const [lama2, baru] of [
		[TAB_DATA_LAMA, tabData(usahaId)],
		[TAB_BUKU_LAMA, tabBuku(usahaId)],
		[TAB_REKAP_LAMA, tabRekap(usahaId)],
		[TAB_STATUS_LAMA, tabStatus(usahaId)],
	] as const) {
		if (!info.tab.includes(lama2) || info.tab.includes(baru)) continue;
		try {
			await gantiNamaTab(id, lama2, baru);
		} catch (error) {
			console.warn(
				`[sheets] gagal memindahkan tab lama "${lama2}" ke "${baru}":`,
				error instanceof Error ? error.message : error,
			);
		}
	}

	await pastikanTab(id, [TAB_DAFTAR, ...tabCermin(usahaId)]);
}

// Susun isi tab `Daftar` untuk satu spreadsheet.
//
// SEJAK 2026-12-14 daftar ini GABUNGAN, bukan hasil penyaringan. Tiga sumber:
//   1. judul tab yang benar-benar ada (`_data#N`, `Status#N`, ...) — otoritatif
//   2. berkas penanda lokal — untuk nama/pemilik yang belum tertulis di sheet
//   3. database — untuk menandai buku yang tabnya ada tetapi sudah dihapus
//
// Versi lama hanya memakai sumber 2, sehingga penanda yang hilang membuat buku
// lenyap dari daftar padahal tabnya utuh. Itu penyebab laporan "data buku 7
// hilang dari Daftar" pada 2026-12-14. Sekarang tidak mungkin mengecil lagi.
//
// Biaya: satu permintaan `infoSpreadsheet` (sudah dimiliki pemanggil) + satu
// bacaan `Status#N` per buku. `Status#N` hanya ~15 baris, jadi jauh lebih murah
// daripada membaca `_data#N` yang bisa ribuan baris.
async function susunDaftarLengkap(id: string, info: InfoSpreadsheet, usahaId: number): Promise<BukuDaftar[]> {
	const k = koneksiBuku();
	const database = daftarUsaha();

	const dariTab = daftarDariTab(info.tab);
	const dariPenanda: BukuDaftar[] = [];
	for (const u of database) {
		const penanda = bacaPenanda(u.id);
		if (penanda.id?.trim() !== id) continue;
		const b = k.prepare('SELECT pemilik_jid, tipe_buku FROM usaha WHERE id = ?').get(u.id) as
			| { pemilik_jid?: string; tipe_buku?: string }
			| undefined;
		dariPenanda.push({
			usaha_id: u.id,
			nama: u.nama,
			pemilik_jid: String(b?.pemilik_jid ?? penanda.pemilik_jid ?? '').trim(),
			tipe_buku: String(b?.tipe_buku ?? penanda.tipe_buku ?? '').trim() || 'usaha',
			terakhir: penanda.terakhir?.trim() ?? '',
			keadaan: 'lengkap',
			tab_data: tabData(u.id),
			jumlah_jurnal: null,
		});
	}

	const gabung = gabungDaftar(dariPenanda, dariTab, database.map((u) => u.id));

	// Lengkapi identitas + keadaan dari `Status#N`. Buku yang tab statusnya tidak
	// ada tetap ditampilkan dengan keadaan apa adanya — bukan dibuang.
	const hasil: BukuDaftar[] = [];
	for (const b of gabung) {
		if (b.keadaan === 'arsip') {
			hasil.push(b);
			continue;
		}
		const adaData = info.tab.includes(tabData(b.usaha_id));
		const adaStatus = info.tab.includes(tabStatus(b.usaha_id));
		if (!adaStatus) {
			hasil.push({ ...b, keadaan: b.keadaan === 'yatim' ? 'yatim' : 'tanpa_status' });
			continue;
		}
		try {
			const status = uraiStatus(await bacaTab(id, tabStatus(b.usaha_id)));
			const lengkap = lengkapiDariStatus(b, status, adaData);
			hasil.push(b.usaha_id === usahaId ? { ...lengkap, terakhir: waktuIso() } : lengkap);
		} catch (error) {
			// Satu tab status tidak terbaca tidak boleh menggagalkan seluruh daftar.
			console.warn(
				`[sheets] gagal membaca ${tabStatus(b.usaha_id)}:`,
				error instanceof Error ? error.message : error,
			);
			hasil.push({ ...b, keadaan: b.keadaan === 'yatim' ? 'yatim' : 'tanpa_status' });
		}
	}

	return hasil.sort((a, b) => a.usaha_id - b.usaha_id);
}

// Tulis tab `Daftar`. Ditulis setiap sinkron supaya pemulihan otomatis saat boot
// tahu ada berapa buku di spreadsheet ini. Kegagalannya tidak boleh
// menggagalkan cermin: tab ini hanya peta.
//
// `pastikanTab` WAJIB dipanggil lebih dulu. `tulisTab` selalu membersihkan tab
// sebelum menulis, dan Google menolak `:clear` untuk range yang tabnya tidak ada
// (400 "Unable to parse range"). Tanpa baris ini, `Daftar` yang DIHAPUS pemilik
// tidak pernah kembali: penulisan gagal, galatnya ditelan `catch` di bawah, dan
// pemanggil mengira semuanya beres. Ditemukan 2026-12-14 saat menguji justru
// skenario "pemilik menghapus tab Daftar".
//
// Mengembalikan `true` kalau tab benar-benar tertulis, supaya pemanggil
// (`bangunUlangDaftar`) tidak melaporkan sukses palsu.
async function tulisDaftar(id: string, info: InfoSpreadsheet, usahaId: number): Promise<boolean> {
	try {
		// Tab mungkin sudah dihapus pemilik. `tulisTab` selalu membersihkan tab
		// lebih dulu, dan Google menolak `:clear` untuk tab yang tidak ada
		// (400 "Unable to parse range"), jadi tabnya harus dibuat dulu.
		await pastikanTab(id, [TAB_DAFTAR]);
		const infoBaru = info.tab.includes(TAB_DAFTAR) ? info : await infoSpreadsheet(id);
		const baris = await susunDaftarLengkap(id, infoBaru, usahaId);
		await tulisTab(id, TAB_DAFTAR, susunDaftar(baris));
		return true;
	} catch (error) {
		console.warn(`[sheets] gagal menulis tab ${TAB_DAFTAR}:`, error instanceof Error ? error.message : error);
		return false;
	}
}

// Tulis ulang `Daftar` tanpa menyentuh data buku. Dipakai `rapikan_sheets`
// (aksi bangun_ulang_daftar) untuk memperbaiki spreadsheet yang daftarnya sudah
// terlanjur mengecil. Tidak menghitung sidik dan tidak mengunggah `_data`.
//
// Mengembalikan `false` kalau tab gagal ditulis. Pemanggil harus melaporkan
// kegagalan itu, bukan "berhasil" — lihat `bangunUlangDaftar`.
export async function tulisDaftarSekarang(id: string, usahaId: number): Promise<boolean> {
	const info = await infoSpreadsheet(id);
	return await tulisDaftar(id, info, usahaId);
}

// Tentukan spreadsheet mana yang dipakai untuk satu buku.
//
// Tiga jalur, berurutan:
//   1. BUKU_SHEETS_ID di .env  -> pemilik sudah menyiapkan spreadsheet sendiri.
//      Ini jalur yang benar untuk service account biasa (tanpa kuota Drive).
//      Beberapa buku boleh berbagi spreadsheet ini: masing-masing punya tab
//      sendiri (`_data#1`, `_data#2`, ...), jadi tidak saling menimpa.
//   2. Penanda tersimpan       -> spreadsheet yang pernah dibuat/dipakai.
//   3. Buat baru               -> hanya berhasil kalau service account punya
//      kuota Drive; kalau tidak, Google menolak dengan kode `kuota_penuh`.
export async function pastikanSpreadsheet(usahaId: number): Promise<InfoSpreadsheet> {
	const k = koneksiBuku();
	const baris = k.prepare('SELECT nama, tipe_buku, pemilik_jid FROM usaha WHERE id = ?').get(usahaId) as
		| { nama?: string; tipe_buku?: string; pemilik_jid?: string }
		| undefined;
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
		try {
			await siapkanTab(dipaksa, usahaId);
		} catch (error) {
			// ID dari `.env` rusak atau berkasnya hilang. `lupakan_spreadsheet`
			// TIDAK menolong di sini karena env selalu menang, jadi pesannya
			// menyuruh memperbaiki `.env` — bukan menghapus penanda.
			if (error instanceof SheetsError && error.kode === 'tidak_ditemukan') {
				throw new SheetsError(
					'spreadsheet_hilang',
					`Spreadsheet BUKU_SHEETS_ID (${dipaksa}) tidak bisa dibuka lagi. Periksa nilainya di .env: ` +
						'kalau berkasnya dihapus atau dipindah, isi dengan ID spreadsheet yang masih ada. ' +
						'Bot TIDAK membuat spreadsheet baru, supaya data tidak terpecah ke dua berkas.',
					{ spreadsheet_id: dipaksa },
				);
			}
			throw error;
		}
		// Simpan identitas buku di penanda: dipakai tab `Daftar` dan pagar
		// pemulihan otomatis (hanya buku milik nomor dev).
		simpanPenanda(usahaId, {
			pemilik_jid: baris.pemilik_jid ?? '',
			tipe_buku: baris.tipe_buku ?? 'usaha',
			nama: baris.nama,
		});
		return await infoSpreadsheet(dipaksa);
	}

	// 2. Spreadsheet yang sudah pernah dipakai buku ini.
	const tersimpan = bacaPenanda(usahaId).id?.trim();
	if (tersimpan) {
		try {
			await siapkanTab(tersimpan, usahaId);
			return await infoSpreadsheet(tersimpan);
		} catch (error) {
			if (error instanceof SheetsError && error.kode === 'tidak_ditemukan') {
				// SEBELUMNYA: penanda dihapus lalu spreadsheet BARU dibuat. Itu
				// memecah data ke dua berkas tanpa memberi tahu siapa pun: buku
				// yang tabnya masih ada di spreadsheet lama tidak pernah disinkron
				// lagi, dan pemilik mengira datanya hilang.
				//
				// Sekarang berhenti dan menyebut jalan keluarnya. Membuat
				// spreadsheet baru hanya boleh terjadi kalau memang belum pernah
				// ada penanda (lihat cabang 3 di bawah).
				throw new SheetsError(
					'spreadsheet_hilang',
					`Spreadsheet ${tersimpan} tidak bisa dibuka lagi (mungkin dihapus atau dipindah). ` +
						'Bot TIDAK membuat spreadsheet baru, supaya data tidak terpecah ke dua berkas. ' +
						'Kalau berkasnya memang sudah tidak ada, jalankan rapikan_sheets dengan aksi ' +
						'"lupakan_spreadsheet", lalu sinkron ulang.',
					{ spreadsheet_id: tersimpan },
				);
			}
			throw error;
		}
	}

	// 3. Buat baru, taruh di folder kalau BUKU_SHEETS_FOLDER_ID diisi. Untuk
	// service account tanpa kuota ini tetap gagal dengan kode `kuota_penuh`;
	// pesannya menyuruh memakai BUKU_SHEETS_ID.
	const info = await buatSpreadsheet(judulSpreadsheet(baris.nama), [TAB_DAFTAR, ...tabCermin(usahaId)], folderIdSheets());
	simpanPenanda(usahaId, {
		id: info.id,
		url: info.url,
		pemilik_jid: baris.pemilik_jid ?? '',
		tipe_buku: baris.tipe_buku ?? 'usaha',
		nama: baris.nama,
	});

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

// Identitas buku dari DATABASE, bukan dari penanda: penanda bisa belum memuatnya
// (buku yang disinkronkan sebelum versi ini), sedangkan database selalu punya.
function identitasBuku(k: DatabaseSync, usahaId: number): { pemilik_jid: string; tipe_buku: string } {
	const b = k.prepare('SELECT pemilik_jid, tipe_buku FROM usaha WHERE id = ?').get(usahaId) as
		| { pemilik_jid?: string; tipe_buku?: string }
		| undefined;
	return {
		pemilik_jid: String(b?.pemilik_jid ?? '').trim(),
		tipe_buku: String(b?.tipe_buku ?? '').trim() || 'usaha',
	};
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
		['usaha_id', String(usahaId)],
		// Empat baris identitas. Tanpa ini, untuk tahu nama/pemilik sebuah buku
		// `Daftar` harus membaca `_data#N` yang bisa ribuan baris — itu sebabnya
		// versi lama bergantung pada berkas penanda lokal dan bukunya bisa
		// "hilang" dari daftar. `Status#N` hanya ~15 baris, jadi membaca satu tab
		// per buku sangat murah.
		['nama', String(k.prepare('SELECT nama FROM usaha WHERE id = ?').get(usahaId)?.nama ?? '')],
		['pemilik_jid', String(bacaPenanda(usahaId).pemilik_jid || identitasBuku(k, usahaId).pemilik_jid)],
		['tipe_buku', String(bacaPenanda(usahaId).tipe_buku || identitasBuku(k, usahaId).tipe_buku)],
		// Deteksi data terpecah: buku ini terakhir ditulis ke spreadsheet mana.
		['spreadsheet_id', info.id],
		['terakhir_sinkron', terakhir],
		['terakhir_sinkron_wib', tanggalPendek(tanggalWib())],
		['jumlah_baris_data', jumlahData],
		['jumlah_baris_buku', Math.max(0, bukuBaris.length - 1)],
		['jumlah_jurnal', jumlahJurnal(k, usahaId)],
		['sidik', sidik],
		['versi_sheets', '3'],
		[
			'catatan',
			`Tab ${tabData(usahaId)} adalah salinan lengkap buku ini. Tab ${tabBuku(usahaId)}/${tabRekap(usahaId)} hanya untuk dibaca.`,
		],
	];

	try {
		// _data ditulis bertahap: satu permintaan besar ditolak Google.
		await kosongkanTab(info.id, tabData(usahaId));
		for (const bagian of potong(dataBaris, 500)) {
			await tambahBaris(info.id, tabData(usahaId), bagian);
		}

		await tulisTab(info.id, tabBuku(usahaId), bukuBaris);
		await tulisTab(info.id, tabRekap(usahaId), rekapBaris);
		// Status ditulis PALING AKHIR: selama sidik belum tercatat, pemulihan
		// menolak sheet yang isinya belum lengkap.
		await tulisTab(info.id, tabStatus(usahaId), statusBaris);
		// Daftar terakhir sekali lagi: `terakhir_sinkron` buku ini ikut segar.
		await tulisDaftar(info.id, info, usahaId);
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

// Semua buku milik nomor ini yang menulis ke spreadsheet yang SAMA.
//
// Dipakai pemulihan: satu spreadsheet memuat tab per buku, jadi memulihkan satu
// buku saja akan membuang buku lain yang salinannya ada di sana. Sumbernya
// penanda (lokal, cepat) digabung isi tab `Daftar` (otoritatif, tapi butuh
// jaringan). Buku yang tidak menulis ke spreadsheet ini tidak ikut.
export async function bukuDiSpreadsheet(usahaId: number): Promise<number[]> {
	const id = spreadsheetTersimpan(usahaId);
	if (!id) return [usahaId];

	const hasil = new Set<number>([usahaId]);
	for (const u of daftarUsaha()) {
		if (bacaPenanda(u.id).id?.trim() === id) hasil.add(u.id);
	}
	try {
		for (const b of await bacaDaftar(id)) {
			if (daftarUsaha().some((u) => u.id === b.usaha_id)) hasil.add(b.usaha_id);
		}
	} catch {
		// `Daftar` tidak terbaca: penanda sudah cukup untuk memulihkan.
	}
	return [...hasil].sort((a, b) => a - b);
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

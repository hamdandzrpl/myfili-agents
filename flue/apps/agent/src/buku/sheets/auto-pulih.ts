import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { tutupBukuDb } from '../db.ts';
import { jalurDb } from '../../backup/salinan.ts';
import { normalisasiIzin } from '../../izin.ts';
import { SheetsError, bacaTab, idSheetsDipaksa, infoSpreadsheet, sheetsAktif } from './google.ts';
import { TAB_DATA, TAB_STATUS } from './sinkron.ts';
import { adaRencanaPulihSheet, terapkanPulihSheet, uraiData } from './pulihkan.ts';
import { simpanPenanda } from './penanda.ts';
import { bacaDaftar, daftarDariTab, type BukuDaftar } from './daftar.ts';
import { tabStatus } from './tab.ts';

// Pemulihan otomatis dari Google Sheets saat boot.
//
// Hanya berjalan kalau database pembukuan KOSONG (`usaha` = 0). Saat itu semua
// tool Sheets tidak terpasang (gerbangnya di `pengguna`), jadi `pulihkan_dari_sheets`
// tidak bisa dipakai justru saat paling dibutuhkan. Di sini lubang itu ditutup
// sebelum server hidup.
//
// Sejak tab per buku, SATU spreadsheet boleh memuat BEBERAPA buku (`_data#1`,
// `_data#2`, ...). Tab `Daftar` menyebut buku mana saja yang ada di sana, jadi
// pemulihan otomatis memulihkan semuanya — bukan hanya buku pertama.
//
// Pagar (docs/DECISIONS.md, "Pemulihan otomatis dari Sheets saat boot"):
//   1. Kosong berarti `usaha` = 0 saja. Buku baru yang belum dipakai TIDAK dipulihkan.
//   2. `data/ctl/jangan-pulih.json` (ditulis reset_data) menghentikan pemulihan.
//   3. Hanya buku milik WA_DEV_NUMBER yang dipulihkan otomatis.
//   4. Sidik dari `_data` diverifikasi `sidikDariDb()` sebelum tukar (di dalam
//      terapkanPulihSheet); Status tanpa sidik ditolak.
//
// Fungsi ini hanya MENYIAPKAN rencana. Penukaran berkas tetap dilakukan
// pulihkan-boot.mjs, jadi gagal di tengah tidak merusak apa pun.

export type HasilAutoPulih = {
	ok: boolean;
	kode: string;
	alasan?: string;
	usaha_id?: number;
	usaha_ids?: number[];
	stamp?: string;
	dibuang?: Array<{ tabel: string; induk: string; jumlah: number; usaha_id?: number }>;
	dilewati?: Array<{ usaha_id: number; kode: string; alasan: string }>;
};

export function autoPulihAktif(): boolean {
	if (!/^(1|true|ya)$/i.test(process.env.BUKU_ENABLED?.trim() ?? '')) return false;
	return /^(1|true|ya)$/i.test(process.env.BUKU_SHEETS_AUTO_PULIH?.trim() ?? '');
}

function jalurJanganPulih(): string {
	return resolve(process.cwd(), 'data', 'ctl', 'jangan-pulih.json');
}

function adaRencanaAbk(): boolean {
	return existsSync(resolve(process.cwd(), 'data', 'restore', 'rencana.json'));
}

function jumlahUsaha(): number {
	const jalur = jalurDb('pembukuan');
	if (!existsSync(jalur)) return 0;
	let db: DatabaseSync | undefined;
	try {
		db = new DatabaseSync(jalur, { readOnly: true });
		const b = db.prepare('SELECT COUNT(*) AS n FROM usaha').get() as { n?: number } | undefined;
		return Number(b?.n ?? 0);
	} catch {
		return 0;
	} finally {
		db?.close();
	}
}

// Isi data/sheets.json: { "<usaha_id>": { id, url, ... } }.
function bacaPenanda(): Record<string, { id?: string }> {
	const jalur = resolve(process.cwd(), 'data', 'sheets.json');
	if (!existsSync(jalur)) return {};
	try {
		const isi = JSON.parse(readFileSync(jalur, 'utf8')) as unknown;
		if (!isi || typeof isi !== 'object' || Array.isArray(isi)) return {};
		return isi as Record<string, { id?: string }>;
	} catch {
		return {};
	}
}

function sidikStatus(baris: Array<Array<unknown>>): string {
	for (const r of baris) {
		if (String(r?.[0] ?? '').trim() === 'sidik') return String(r?.[1] ?? '').trim();
	}
	return '';
}

// Buku mana saja yang ada di spreadsheet ini.
//
// SEJAK 2026-12-14 ini GABUNGAN, bukan "Daftar dulu, tab kalau Daftar kosong".
// Versi lama mempercayai `Daftar` sepenuhnya, jadi buku yang tab `_data#N`-nya
// utuh tetapi tidak terdaftar TIDAK PERNAH dipulihkan. Kejadian nyata: Daftar
// hanya memuat buku 3/5/6 sementara tab #7 ada, sehingga restore meninggalkan
// buku 7 di sheet dan menimpa database dengan data yang lebih sedikit.
//
// Daftar tetap dipakai untuk melengkapi nama/pemilik (judul tab tidak
// menyimpannya), tetapi keberadaan buku ditentukan judul tab.
async function kandidatBuku(sheetId: string, tabTersedia: string[]): Promise<BukuDaftar[]> {
	const dariTab = daftarDariTab(tabTersedia);
	if (dariTab.length === 0) return [];
	const dariDaftar = await bacaDaftar(sheetId, tabTersedia);
	const hasil = new Map(dariTab.map((b) => [b.usaha_id, b]));
	for (const b of dariDaftar) {
		const ada = hasil.get(b.usaha_id);
		if (!ada) {
			hasil.set(b.usaha_id, b);
			continue;
		}
		hasil.set(b.usaha_id, {
			...ada,
			nama: b.nama || ada.nama,
			pemilik_jid: b.pemilik_jid || ada.pemilik_jid,
			tipe_buku: b.tipe_buku || ada.tipe_buku,
			terakhir: b.terakhir || ada.terakhir,
			jumlah_jurnal: b.jumlah_jurnal ?? ada.jumlah_jurnal,
		});
	}
	return [...hasil.values()].sort((a, b) => a.usaha_id - b.usaha_id);
}

export async function autoPulihSheets(): Promise<HasilAutoPulih> {
	if (!autoPulihAktif()) return { ok: false, kode: 'mati' };
	if (!sheetsAktif()) {
		return { ok: false, kode: 'sheets_mati', alasan: 'BUKU_SHEETS tidak menyala.' };
	}
	if (existsSync(jalurJanganPulih())) {
		return {
			ok: false,
			kode: 'jangan_pulih',
			alasan: 'data/ctl/jangan-pulih.json ada (data dihapus dengan sengaja). Hapus berkas itu untuk mengizinkan pemulihan.',
		};
	}
	if (adaRencanaPulihSheet()) {
		return { ok: false, kode: 'sudah_ada_rencana', alasan: 'Sudah ada rencana pemulihan Sheets yang menunggu boot.' };
	}
	if (adaRencanaAbk()) {
		return { ok: false, kode: 'rencana_abk', alasan: 'Ada pemulihan .abk yang menunggu boot; itu yang didahulukan.' };
	}
	if (jumlahUsaha() > 0) return { ok: false, kode: 'tidak_kosong' };

	// Spreadsheet mana yang dipakai untuk memulihkan.
	//
	// Urutannya HARUS sama dengan `pastikanSpreadsheet()` di sinkron.ts:
	// BUKU_SHEETS_ID di .env MENANG atas penanda lokal. Dulu penanda lokal
	// dibaca lebih dulu, sehingga panel yang baru diisi BUKU_SHEETS_ID tetap
	// menunjuk spreadsheet lama di data/sheets.json (kosong/hilang): sinkron
	// menulis ke spreadsheet baru, pemulihan membaca yang lama.
	const dipaksa = idSheetsDipaksa();
	let sheetId: string;
	if (dipaksa) {
		sheetId = dipaksa;
	} else {
		const penanda = bacaPenanda();
		const kunci = Object.keys(penanda).filter((k) => Number.isInteger(Number(k)) && Number(k) > 0);
		const sheetDariPenanda = kunci
			.map((k) => penanda[k]?.id?.trim())
			.filter((id): id is string => Boolean(id));

		// Semua penanda harus menunjuk spreadsheet yang sama: pemulihan ini menukar
		// SATU database, jadi buku dari dua spreadsheet berbeda tidak bisa digabung
		// tanpa menebak buku mana yang benar.
		const unik = [...new Set(sheetDariPenanda)];
		if (unik.length > 1) {
			return {
				ok: false,
				kode: 'spreadsheet_ganda',
				alasan:
					`data/sheets.json menunjuk ${unik.length} spreadsheet berbeda; pemulihan otomatis hanya bisa memakai satu. ` +
					'Isi BUKU_SHEETS_ID dengan spreadsheet yang benar.',
			};
		}
		if (unik.length === 0) {
			return {
				ok: false,
				kode: 'tanpa_penanda',
				alasan: 'Belum pernah sinkron dan BUKU_SHEETS_ID kosong; tidak ada spreadsheet untuk dipulihkan.',
			};
		}
		sheetId = unik[0]!;
	}

	let info: { tab: string[] };
	try {
		info = await infoSpreadsheet(sheetId);
	} catch (error) {
		if (error instanceof SheetsError) return { ok: false, kode: error.kode, alasan: error.message };
		throw error;
	}

	const kandidat = await kandidatBuku(sheetId, info.tab);
	if (kandidat.length === 0) {
		// Sheet versi lama tanpa Daftar dan tanpa Status#<id>: coba baca `_data`
		// apa adanya, seperti perilaku sebelum tab per buku.
		return await pulihkanSheetLama(sheetId);
	}

	const dev = normalisasiIzin(process.env.WA_DEV_NUMBER ?? '');
	if (!dev) {
		return { ok: false, kode: 'tanpa_dev', alasan: 'WA_DEV_NUMBER kosong; pemulihan otomatis hanya untuk nomor dev.' };
	}

	// Periksa pemilik tiap buku. `Status#N`/`Daftar` memuatnya; kalau kosong
	// (sheet lama), dibaca dari `_data#<id>` baris `usaha`.
	//
	// Buku yang tabnya tidak lengkap DILEWATI dengan alasan yang disebut, bukan
	// menggagalkan seluruh pemulihan. Satu tab rusak tidak boleh membuat buku
	// lain ikut tertinggal — kehilangan buku kedua hanya karena buku pertama
	// tidak lengkap adalah kegagalan yang lebih besar.
	const milikDev: number[] = [];
	const dilewati: Array<{ usaha_id: number; kode: string; alasan: string }> = [];
	for (const b of kandidat) {
		if (b.keadaan === 'arsip') {
			dilewati.push({
				usaha_id: b.usaha_id,
				kode: 'arsip',
				alasan: 'Tabnya sudah diarsipkan pemilik, jadi tidak dipulihkan otomatis.',
			});
			continue;
		}
		let pemilik = normalisasiIzin(b.pemilik_jid);
		if (!pemilik) {
			try {
				const data = await bacaTab(sheetId, info.tab.includes(`_data#${b.usaha_id}`) ? `_data#${b.usaha_id}` : TAB_DATA);
				const usaha = uraiData(data).perTabel.get('usaha') ?? [];
				pemilik = normalisasiIzin(String(usaha[0]?.data.pemilik_jid ?? ''));
			} catch {
				// Tidak bisa dibaca: buku ini dianggap bukan milik dev.
			}
		}
		if (!pemilik || pemilik !== dev) {
			dilewati.push({
				usaha_id: b.usaha_id,
				kode: 'bukan_pemilik',
				alasan: 'Pemiliknya bukan WA_DEV_NUMBER; pemulihan otomatis hanya untuk pemilik yang sama.',
			});
			continue;
		}
		milikDev.push(b.usaha_id);
	}

	if (milikDev.length === 0) {
		return {
			ok: false,
			kode: 'bukan_pemilik',
			alasan: 'Tidak ada buku di spreadsheet ini yang pemiliknya WA_DEV_NUMBER; pemulihan otomatis hanya untuk pemilik yang sama.',
			dilewati,
		};
	}

	// Sidik wajib ada untuk setiap buku yang akan dipulihkan: tanpa itu, isi
	// sheet belum lengkap dan tidak bisa diverifikasi. Buku tanpa sidik
	// dikeluarkan dari daftar pulih (bukan menggagalkan semuanya).
	const siap: number[] = [];
	for (const id of milikDev) {
		const tab = info.tab.includes(tabStatus(id)) ? tabStatus(id) : TAB_STATUS;
		let status: Array<Array<unknown>>;
		try {
			status = await bacaTab(sheetId, tab);
		} catch (error) {
			if (error instanceof SheetsError) return { ok: false, kode: error.kode, alasan: error.message, dilewati };
			throw error;
		}
		if (!sidikStatus(status)) {
			dilewati.push({
				usaha_id: id,
				kode: 'tanpa_sidik',
				alasan: `Tab ${tab} tidak memuat sidik; isi sheet belum lengkap sehingga tidak bisa diverifikasi.`,
			});
			continue;
		}
		siap.push(id);
	}
	if (siap.length === 0) {
		return {
			ok: false,
			kode: 'tanpa_sidik',
			alasan: 'Tidak ada buku yang isinya lengkap di spreadsheet ini. Jalankan sinkron_sheets supaya sheet ditulis ulang.',
			dilewati,
		};
	}

	try {
		const hasil = await terapkanPulihSheet(siap, { sheetId });
		if (!hasil.ok) {
			return {
				ok: false,
				kode: hasil.kode ?? 'gagal',
				alasan: hasil.alasan,
				usaha_id: hasil.usaha_id,
				usaha_ids: hasil.usaha_ids,
				dilewati: [...dilewati, ...(hasil.dilewati ?? [])],
			};
		}
		// Baru setelah staging terbukti sah: catat penanda supaya boot dan
		// sinkron berikutnya tahu buku ini memakai spreadsheet itu.
		for (const id of hasil.usaha_ids ?? siap) {
			simpanPenanda(id, { id: sheetId, url: `https://docs.google.com/spreadsheets/d/${sheetId}/edit` });
		}
		return {
			ok: true,
			kode: 'siap',
			usaha_id: hasil.usaha_id,
			usaha_ids: hasil.usaha_ids,
			stamp: hasil.stamp,
			dibuang: hasil.dibuang,
			dilewati: [...dilewati, ...(hasil.dilewati ?? [])],
		};
	} finally {
		// Tutup database live: pulihkan-boot.mjs harus bisa memindah berkasnya
		// (Windows mengunci berkas yang masih terbuka).
		tutupBukuDb();
	}
}

// Sheet versi lama: hanya `_data`/`Status` tanpa akhiran, satu buku. Dipakai
// panel yang belum pernah sinkron setelah pembaruan.
async function pulihkanSheetLama(sheetId: string): Promise<HasilAutoPulih> {
	let data: Array<Array<unknown>>;
	let status: Array<Array<unknown>>;
	try {
		[data, status] = await Promise.all([bacaTab(sheetId, TAB_DATA), bacaTab(sheetId, TAB_STATUS)]);
	} catch (error) {
		if (error instanceof SheetsError) return { ok: false, kode: error.kode, alasan: error.message };
		throw error;
	}

	const { perTabel } = uraiData(data);
	const usahaSheet = perTabel.get('usaha') ?? [];
	const ids = new Set(usahaSheet.map((b) => Number(b.data.id)));
	if (ids.size === 0) return { ok: false, kode: 'sheet_kosong', alasan: 'Tab _data tidak memuat baris usaha.' };
	if (ids.size > 1) {
		return { ok: false, kode: 'multi_buku', alasan: 'Tab _data memuat lebih dari satu usaha; belum didukung.' };
	}
	const usahaId = [...ids][0]!;
	if (!Number.isInteger(usahaId) || usahaId <= 0) {
		return { ok: false, kode: 'penanda_rusak', alasan: 'Isi tab _data tidak bisa dipakai.' };
	}

	const dev = normalisasiIzin(process.env.WA_DEV_NUMBER ?? '');
	if (!dev) {
		return { ok: false, kode: 'tanpa_dev', alasan: 'WA_DEV_NUMBER kosong; pemulihan otomatis hanya untuk nomor dev.' };
	}
	const pemilik = normalisasiIzin(String(usahaSheet[0]!.data.pemilik_jid ?? ''));
	if (pemilik !== dev) {
		return {
			ok: false,
			kode: 'bukan_pemilik',
			alasan: 'pemilik_jid di sheet bukan WA_DEV_NUMBER; pemulihan otomatis hanya untuk pemilik yang sama.',
		};
	}
	if (!sidikStatus(status)) {
		return {
			ok: false,
			kode: 'tanpa_sidik',
			alasan: 'Tab Status tidak memuat sidik; isi sheet belum lengkap sehingga tidak bisa diverifikasi.',
		};
	}

	try {
		const hasil = await terapkanPulihSheet(usahaId, { sheetId });
		if (!hasil.ok) {
			return { ok: false, kode: hasil.kode ?? 'gagal', alasan: hasil.alasan, usaha_id: usahaId };
		}
		simpanPenanda(usahaId, { id: sheetId, url: `https://docs.google.com/spreadsheets/d/${sheetId}/edit` });
		return { ok: true, kode: 'siap', usaha_id: usahaId, stamp: hasil.stamp, dibuang: hasil.dibuang };
	} finally {
		tutupBukuDb();
	}
}

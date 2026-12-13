import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { tutupBukuDb } from '../db.ts';
import { jalurDb } from '../../backup/salinan.ts';
import { normalisasiIzin } from '../../izin.ts';
import { SheetsError, bacaTab, idSheetsDipaksa, sheetsAktif } from './google.ts';
import { TAB_DATA, TAB_STATUS } from './sinkron.ts';
import { adaRencanaPulihSheet, terapkanPulihSheet, uraiData } from './pulihkan.ts';
import { simpanPenanda } from './penanda.ts';

// Pemulihan otomatis dari Google Sheets saat boot.
//
// Hanya berjalan kalau database pembukuan KOSONG (`usaha` = 0). Saat itu semua
// tool Sheets tidak terpasang (gerbangnya di `pengguna`), jadi `pulihkan_dari_sheets`
// tidak bisa dipakai justru saat paling dibutuhkan. Di sini lubang itu ditutup
// sebelum server hidup.
//
// Pagar (docs/DECISIONS.md, "Pemulihan otomatis dari Sheets saat boot"):
//   1. Kosong berarti `usaha` = 0 saja. Buku baru yang belum dipakai TIDAK dipulihkan.
//   2. `data/ctl/jangan-pulih.json` (ditulis reset_data) menghentikan pemulihan.
//   3. Multi-buku ditolak: satu spreadsheet hanya memuat satu buku, dan jalur ini
//      belum bisa menggabungkan beberapa buku ke satu database kosong.
//   4. Sidik dari `_data` diverifikasi `sidikDariDb()` sebelum tukar (di dalam
//      terapkanPulihSheet); Status tanpa sidik ditolak.
//   5. Hanya untuk WA_DEV_NUMBER; `pemilik_jid` di sheet harus nomor itu.
//
// Fungsi ini hanya MENYIAPKAN rencana. Penukaran berkas tetap dilakukan
// pulihkan-boot.mjs, jadi gagal di tengah tidak merusak apa pun.

export type HasilAutoPulih = {
	ok: boolean;
	kode: string;
	alasan?: string;
	usaha_id?: number;
	stamp?: string;
	dibuang?: Array<{ tabel: string; induk: string; jumlah: number }>;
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

	// Panel yang benar-benar fresh belum punya data/sheets.json. Di situ
	// BUKU_SHEETS_ID di .env dipakai sebagai penunjuk spreadsheet, supaya
	// pemulihan tidak bergantung pada berkas yang ikut hilang bersama data/.
	const penanda = bacaPenanda();
	const kunci = Object.keys(penanda);
	if (kunci.length > 1) {
		return {
			ok: false,
			kode: 'multi_buku',
			alasan: `data/sheets.json memuat ${kunci.length} buku; pemulihan otomatis belum mendukung multi-buku.`,
		};
	}

	const dariEnv = kunci.length === 0;
	const sheetId = (dariEnv ? undefined : penanda[kunci[0]]?.id?.trim()) || idSheetsDipaksa();
	if (!sheetId) {
		return dariEnv
			? {
					ok: false,
					kode: 'tanpa_penanda',
					alasan: 'Belum pernah sinkron dan BUKU_SHEETS_ID kosong; tidak ada spreadsheet untuk dipulihkan.',
				}
			: { ok: false, kode: 'penanda_rusak', alasan: 'Isi data/sheets.json tidak bisa dipakai.' };
	}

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
	// Dari penanda, buku yang dimaksud sudah pasti; dari env, satu-satunya usaha
	// di _data itulah yang dipulihkan.
	const usahaId = dariEnv ? [...ids][0]! : Number(kunci[0]);
	if (!Number.isInteger(usahaId) || usahaId <= 0) {
		return { ok: false, kode: 'penanda_rusak', alasan: 'Isi data/sheets.json tidak bisa dipakai.' };
	}
	if (!ids.has(usahaId)) {
		return { ok: false, kode: 'tidak_cocok', alasan: 'usaha_id di penanda tidak sama dengan isi _data.' };
	}

	const dev = normalisasiIzin(process.env.WA_DEV_NUMBER ?? '');
	if (!dev) {
		return { ok: false, kode: 'tanpa_dev', alasan: 'WA_DEV_NUMBER kosong; pemulihan otomatis hanya untuk nomor dev.' };
	}
	const pemilik = normalisasiIzin(String(usahaSheet[0].data.pemilik_jid ?? ''));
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
		// Baru setelah staging terbukti sah: catat penanda supaya boot dan
		// sinkron berikutnya tahu buku ini memakai spreadsheet itu.
		if (dariEnv) {
			simpanPenanda(usahaId, { id: sheetId, url: `https://docs.google.com/spreadsheets/d/${sheetId}/edit` });
		}
		return { ok: true, kode: 'siap', usaha_id: usahaId, stamp: hasil.stamp, dibuang: hasil.dibuang };
	} finally {
		// Tutup database live: pulihkan-boot.mjs harus bisa memindah berkasnya
		// (Windows mengunci berkas yang masih terbuka).
		tutupBukuDb();
	}
}

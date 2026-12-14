import { createSign } from 'node:crypto';

// Klien Google Sheets + Drive TANPA dependency baru.
//
// Service account menghasilkan JWT RS256 yang ditandatangani node:crypto, ditukar
// jadi access token di oauth2.googleapis.com, lalu semua permintaan memakai fetch
// bawaan Node. Tidak ada googleapis (puluhan MB) sehingga node_modules di sandbox
// dan di server tidak perlu diutak-atik.
//
// Kredensial dibaca dari env GOOGLE_SA_JSON: boleh JSON utuh, boleh base64 dari
// JSON itu. Base64 dipakai karena private key berisi newline yang sering rusak
// saat ditempel ke env panel.
//
// Modul ini hanya transport HTTP. Yang memutuskan tab apa yang ditulis adalah
// sinkron.ts.

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive';
const URL_TOKEN = 'https://oauth2.googleapis.com/token';
const URL_SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const URL_DRIVE = 'https://www.googleapis.com/drive/v3/files';

const BATAS_MS = 30_000;

export type KodeSheets =
	| 'mati'
	| 'kredensial_kosong'
	| 'kredensial_rusak'
	| 'api_belum_aktif'
	| 'tidak_ada_akses'
	| 'tidak_ditemukan'
	| 'batas_laju'
	| 'kredensial_salah'
	| 'kuota_penuh'
	| 'folder_tidak_siap'
	| 'spreadsheet_hilang'
	| 'belum_pernah_sinkron'
	| 'jaringan'
	| 'galat_google';

// Galat yang bisa dijelaskan ke user. Dilempar dari sini, ditangkap tool dan
// dijadikan { ok: false, kode, alasan } — bukan crash.
export class SheetsError extends Error {
	kode: KodeSheets;
	rincian: Record<string, unknown> | undefined;

	constructor(kode: KodeSheets, pesan: string, rincian?: Record<string, unknown>) {
		super(pesan);
		this.name = 'SheetsError';
		this.kode = kode;
		this.rincian = rincian;
	}
}

export type Kredensial = {
	client_email: string;
	private_key: string;
	token_uri: string;
};

let kredensialCache: Kredensial | undefined | null = null;
let tokenCache: { token: string; kedaluwarsa: number } | undefined;

// Gerbang fitur. Default mati, pola sama seperti BUKU_GAJI: fitur yang menyentuh
// layanan luar tidak boleh menyala sendiri.
export function sheetsAktif(): boolean {
	if (!/^(1|true|ya)$/i.test(process.env.BUKU_SHEETS?.trim() ?? '')) return false;
	return true;
}

// Lama jeda antar sinkron otomatis (menit). 0 = hanya lewat tool/perintah manual.
export function jedaMenitSheets(): number {
	const teks = process.env.BUKU_SHEETS_MENIT?.trim();
	if (!teks) return 15;
	const n = Number(teks);
	if (!Number.isInteger(n) || n < 0) {
		console.warn(`[sheets] BUKU_SHEETS_MENIT tidak sah (${teks}); memakai 15.`);
		return 15;
	}
	return n;
}

// ID folder Drive tempat spreadsheet baru ditaruh (opsional). Service account
// biasa tidak punya kuota Drive, jadi membuat berkas baru bisa ditolak Google.
// Kalau folder dibagikan ke robot sebagai Editor, membuat lalu memindahkan
// berkas ke folder itu biasanya berhasil.
export function folderIdSheets(): string | undefined {
	const nilai = process.env.BUKU_SHEETS_FOLDER_ID?.trim();
	if (!nilai) return undefined;
	// Orang sering menempel URL folder utuh; ambil bagian setelah /folders/.
	const dariUrl = /\/folders\/([A-Za-z0-9_-]+)/.exec(nilai);
	return (dariUrl?.[1] ?? nilai).trim() || undefined;
}

// ID spreadsheet yang sudah ada (opsional). Kalau diisi, bot memakai spreadsheet
// itu dan tidak pernah membuat baru. Ini jalan keluar yang paling pasti untuk
// service account: pemilik membuat spreadsheet kosong sendiri, membagikannya ke
// email robot sebagai Editor, lalu menempel ID-nya di sini.
export function idSheetsDipaksa(): string | undefined {
	const nilai = process.env.BUKU_SHEETS_ID?.trim();
	if (!nilai) return undefined;
	const dariUrl = /\/spreadsheets\/d\/([A-Za-z0-9_-]+)/.exec(nilai);
	return (dariUrl?.[1] ?? nilai).trim() || undefined;
}

function rapikanKunci(kunci: string): string {
	// Env yang ditempel lewat panel kadang mengubah newline jadi dua karakter
	// "\n". Private key dengan bentuk itu gagal ditandatangani.
	return kunci.includes('\\n') ? kunci.replace(/\\n/g, '\n') : kunci;
}

// Baca + validasi kredensial. Hasil di-cache; mengubah env perlu restart, sama
// seperti env lain di app ini.
export function bacaKredensial(): Kredensial {
	if (kredensialCache !== null) {
		if (!kredensialCache) {
			throw new SheetsError(
				'kredensial_kosong',
				'GOOGLE_SA_JSON belum diisi. Isi berkas .env dengan JSON service account (atau base64-nya).',
			);
		}
		return kredensialCache;
	}

	const mentah = process.env.GOOGLE_SA_JSON?.trim();
	if (!mentah) {
		kredensialCache = undefined;
		throw new SheetsError(
			'kredensial_kosong',
			'GOOGLE_SA_JSON belum diisi. Isi berkas .env dengan JSON service account (atau base64-nya).',
		);
	}

	let isi: string = mentah;
	if (!mentah.startsWith('{')) {
		// Base64 yang sah selalu bisa didekode; Buffer tidak melempar galat untuk
		// teks acak, jadi validitasnya diperiksa dari hasilnya: harus JSON.
		isi = Buffer.from(mentah, 'base64').toString('utf8');
	}

	let data: Record<string, unknown>;
	try {
		data = JSON.parse(isi) as Record<string, unknown>;
	} catch {
		kredensialCache = undefined;
		throw new SheetsError(
			'kredensial_rusak',
			'GOOGLE_SA_JSON tidak bisa dibaca sebagai JSON. Kalau diisi di berkas .env, tempel base64-nya (SATU baris); JSON berbaris-baris akan terpotong di baris pertama.',
		);
	}

	const email = typeof data.client_email === 'string' ? data.client_email.trim() : '';
	const kunci = typeof data.private_key === 'string' ? rapikanKunci(data.private_key) : '';
	if (!email || !kunci.includes('BEGIN PRIVATE KEY')) {
		kredensialCache = undefined;
		throw new SheetsError(
			'kredensial_rusak',
			'GOOGLE_SA_JSON tidak memuat client_email dan private_key yang sah. Pastikan memakai berkas JSON kunci service account, bukan kunci OAuth lain.',
		);
	}

	const hasil: Kredensial = {
		client_email: email,
		private_key: kunci,
		token_uri: typeof data.token_uri === 'string' && data.token_uri.trim() ? data.token_uri.trim() : URL_TOKEN,
	};
	kredensialCache = hasil;
	return hasil;
}

// Uji saja: lupakan cache supaya uji bisa berganti kredensial di satu proses.
export function lupakanKredensial(): void {
	kredensialCache = null;
	tokenCache = undefined;
}

export function emailServiceAccount(): string | undefined {
	try {
		return bacaKredensial().client_email;
	} catch {
		return undefined;
	}
}

function b64url(teks: string): string {
	return Buffer.from(teks, 'utf8').toString('base64url');
}

function buatJwt(kred: Kredensial, sekarangDetik: number): string {
	const kepala = { alg: 'RS256', typ: 'JWT' };
	const klaim = {
		iss: kred.client_email,
		scope: SCOPE,
		aud: kred.token_uri,
		iat: sekarangDetik,
		exp: sekarangDetik + 3600,
	};
	const isi = `${b64url(JSON.stringify(kepala))}.${b64url(JSON.stringify(klaim))}`;
	const tanda = createSign('RSA-SHA256').update(isi).sign(kred.private_key);
	return `${isi}.${tanda.toString('base64url')}`;
}

async function ambilToken(): Promise<string> {
	if (tokenCache && tokenCache.kedaluwarsa > Date.now() + 60_000) return tokenCache.token;

	const kred = bacaKredensial();
	const sekarang = Math.floor(Date.now() / 1000);
	let jwt: string;
	try {
		jwt = buatJwt(kred, sekarang);
	} catch (error) {
		throw new SheetsError(
			'kredensial_rusak',
			`Private key service account tidak bisa dipakai menandatangani permintaan: ${
				error instanceof Error ? error.message : String(error)
			}`,
		);
	}

	let res: Response;
	try {
		res = await fetch(kred.token_uri, {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({
				grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
				assertion: jwt,
			}).toString(),
			signal: AbortSignal.timeout(BATAS_MS),
		});
	} catch (error) {
		throw new SheetsError(
			'jaringan',
			`Tidak bisa menghubungi Google (${error instanceof Error ? error.message : String(error)}). Periksa koneksi server.`,
		);
	}

	const teks = await res.text();
	if (!res.ok) {
		// invalid_grant paling sering berarti private key dan client_email tidak
		// sepasang, atau jam server meleset jauh.
		throw new SheetsError(
			'kredensial_salah',
			`Google menolak kredensial service account (HTTP ${res.status}). Pastikan client_email dan private_key berasal dari berkas JSON yang sama, dan jam server benar.`,
			{ balasan: teks.slice(0, 300) },
		);
	}

	let isi: { access_token?: string; expires_in?: number };
	try {
		isi = JSON.parse(teks) as { access_token?: string; expires_in?: number };
	} catch {
		throw new SheetsError('galat_google', 'Balasan token dari Google tidak bisa dibaca.');
	}
	if (!isi.access_token) throw new SheetsError('kredensial_salah', 'Google tidak mengembalikan access token.');

	const umur = Number(isi.expires_in ?? 3600);
	tokenCache = { token: isi.access_token, kedaluwarsa: Date.now() + umur * 1000 };
	return isi.access_token;
}

function pesanGalat(status: number, badan: string): { kode: KodeSheets; pesan: string } {
	let rinci = badan;
	try {
		const j = JSON.parse(badan) as { error?: { message?: string; status?: string } };
		if (j.error?.message) rinci = j.error.message;
	} catch {
		// Bukan JSON: pakai badan mentah.
	}

	if (status === 401) {
		return { kode: 'kredensial_salah', pesan: `Google menolak token (401): ${rinci}` };
	}
	if (status === 429) {
		return {
			kode: 'batas_laju',
			pesan: 'Google membatasi permintaan (429). Sinkron berikutnya akan menyusul; tidak ada data yang hilang.',
		};
	}
	if (status === 404) {
		return {
			kode: 'tidak_ditemukan',
			pesan: 'Spreadsheet atau tab tidak ditemukan. Mungkin berkasnya dihapus atau ID-nya salah.',
		};
	}
	if (status === 403) {
		if (/has not been used in project|is disabled|API has not been enabled|accessNotConfigured/i.test(rinci)) {
			return {
				kode: 'api_belum_aktif',
				pesan: `API Google belum diaktifkan di project: ${rinci}. Aktifkan "Google Sheets API" dan "Google Drive API" di Google Cloud Console.`,
			};
		}
		// Akun robot (service account) tidak punya kuota Drive sendiri, jadi
		// membuat spreadsheet baru SELALU ditolak, bahkan kalau ada folder yang
		// sudah dibagikan: Sheets API membuat berkas atas nama robot, dan folder
		// milik pemilik tidak menambah kuota robot.
		if (/storage quota|storageQuotaExceeded|does not have storage quota/i.test(rinci)) {
			return {
				kode: 'kuota_penuh',
				pesan:
					'Akun robot tidak punya tempat penyimpanan di Google Drive, jadi tidak bisa membuat spreadsheet baru. ' +
					'Yang perlu dilakukan: buat spreadsheet kosong sendiri di Drive, bagikan ke email service account sebagai Editor, ' +
					'lalu isi BUKU_SHEETS_ID di .env dengan ID spreadsheet itu. Bot akan mengisi spreadsheet tersebut.',
			};
		}
		return {
			kode: 'tidak_ada_akses',
			pesan: `Service account tidak punya izin (403): ${rinci}. Bagikan spreadsheet atau folder tujuannya ke email service account sebagai Editor.`,
		};
	}
	return { kode: 'galat_google', pesan: `Google menolak permintaan (HTTP ${status}): ${rinci}` };
}

async function minta<T>(url: string, init: RequestInit = {}, bolehUlang = true): Promise<T> {
	const token = await ambilToken();
	let res: Response;
	try {
		res = await fetch(url, {
			...init,
			headers: {
				...(init.headers ?? {}),
				authorization: `Bearer ${token}`,
				...(init.body ? { 'content-type': 'application/json' } : {}),
			},
			signal: AbortSignal.timeout(BATAS_MS),
		});
	} catch (error) {
		throw new SheetsError(
			'jaringan',
			`Tidak bisa menghubungi Google (${error instanceof Error ? error.message : String(error)}).`,
		);
	}

	// Token bisa dicabut sebelum waktunya (mis. kunci diputar). Coba sekali lagi
	// dengan token baru sebelum menyerah.
	if (res.status === 401 && bolehUlang) {
		tokenCache = undefined;
		return minta<T>(url, init, false);
	}

	const teks = await res.text();
	if (!res.ok) {
		const g = pesanGalat(res.status, teks);
		throw new SheetsError(g.kode, g.pesan, { status: res.status });
	}
	if (!teks) return {} as T;
	try {
		return JSON.parse(teks) as T;
	} catch {
		throw new SheetsError('galat_google', 'Balasan Google tidak bisa dibaca sebagai JSON.');
	}
}

// ---------------------------------------------------------------------------
// Spreadsheet
// ---------------------------------------------------------------------------

export type InfoSpreadsheet = { id: string; judul: string; url: string; tab: string[] };

function keInfo(j: {
	spreadsheetId?: string;
	spreadsheetUrl?: string;
	properties?: { title?: string };
	sheets?: Array<{ properties?: { title?: string } }>;
}): InfoSpreadsheet {
	const id = String(j.spreadsheetId ?? '');
	return {
		id,
		judul: String(j.properties?.title ?? ''),
		url: String(j.spreadsheetUrl ?? (id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : '')),
		tab: (j.sheets ?? []).map((s) => String(s.properties?.title ?? '')).filter(Boolean),
	};
}

// Buat spreadsheet baru berisi tab yang diminta. Dipakai sekali per buku; ID
// hasilnya disimpan di penanda supaya tidak pernah dibuat dua kali.
//
// Kalau `folderId` diisi, spreadsheet dipindah ke folder itu setelah dibuat.
// Tanpa folder, service account yang tidak punya kuota Drive akan ditolak
// Google (kode `kuota_penuh`), dan pemilik harus memakai BUKU_SHEETS_ID.
export async function buatSpreadsheet(
	judul: string,
	tab: string[],
	folderId?: string,
): Promise<InfoSpreadsheet> {
	const body = {
		properties: { title: judul, locale: 'id_ID', timeZone: 'Asia/Jakarta' },
		sheets: tab.map((t) => ({ properties: { title: t } })),
	};
	const hasil = await minta<Parameters<typeof keInfo>[0]>(URL_SHEETS, {
		method: 'POST',
		body: JSON.stringify(body),
	});
	const info = keInfo(hasil);
	if (!info.id) throw new SheetsError('galat_google', 'Google tidak mengembalikan ID spreadsheet.');

	if (folderId) {
		try {
			await pindahkanDrive(info.id, folderId);
		} catch (error) {
			// Berkasnya sudah ada di Drive robot dan tidak akan terlihat pemilik.
			// Lebih jujur menyebut folder sebagai penyebab daripada membiarkan
			// pemilik mencari berkas yang tidak bisa ia temukan.
			const sebab = error instanceof Error ? error.message : String(error);
			throw new SheetsError(
				'folder_tidak_siap',
				`Spreadsheet dibuat tetapi gagal dipindah ke folder BUKU_SHEETS_FOLDER_ID (${folderId}): ${sebab}. ` +
					'Pastikan folder itu ada dan sudah dibagikan ke email service account sebagai Editor.',
				{ spreadsheet_id: info.id },
			);
		}
	}

	return info;
}

// Pastikan spreadsheet yang diberikan pemilik bisa dibuka dan bisa ditulis.
// Dipanggil saat BUKU_SHEETS_ID diisi, supaya galatnya jelas di awal (sebelum
// sinkron mencoba menulis data).
export async function cekSpreadsheetMilikPemilik(id: string): Promise<InfoSpreadsheet> {
	let info: InfoSpreadsheet;
	try {
		info = await infoSpreadsheet(id);
	} catch (error) {
		if (error instanceof SheetsError && error.kode === 'tidak_ditemukan') {
			throw new SheetsError(
				'tidak_ditemukan',
				`Spreadsheet dengan ID "${id}" tidak ditemukan. Pastikan ID benar dan berkasnya tidak dihapus.`,
			);
		}
		if (error instanceof SheetsError && error.kode === 'tidak_ada_akses') {
			throw new SheetsError(
				'tidak_ada_akses',
				`Spreadsheet "${id}" tidak bisa dibuka oleh service account. Bagikan berkas itu ke email service account sebagai Editor, lalu jalankan sinkron lagi.`,
			);
		}
		throw error;
	}
	if (!info.id) {
		throw new SheetsError('tidak_ditemukan', `Spreadsheet dengan ID "${id}" tidak bisa dibaca.`);
	}
	return info;
}

export async function infoSpreadsheet(id: string): Promise<InfoSpreadsheet> {
	const url = `${URL_SHEETS}/${encodeURIComponent(id)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`;
	return keInfo(await minta<Parameters<typeof keInfo>[0]>(url));
}

// Ganti nama tab. Dipakai SEKALI saat migrasi tab lama (`_data`) ke tab per buku
// (`_data#1`), supaya pemilik tidak melihat dua tab mirip dan bingung mana yang
// dipakai. Best-effort: pemanggil mengabaikan `false`.
//
// Google minta sheetId numerik, bukan judul, jadi judul dicari dulu.
export async function gantiNamaTab(id: string, dari: string, ke: string): Promise<boolean> {
	const url = `${URL_SHEETS}/${encodeURIComponent(id)}?fields=sheets.properties(sheetId,title)`;
	const info = await minta<{ sheets?: Array<{ properties?: { sheetId?: number; title?: string } }> }>(url);
	const cari = (judul: string) =>
		(info.sheets ?? []).find((s) => String(s.properties?.title ?? '') === judul)?.properties?.sheetId;
	const sheetId = cari(dari);
	// Tab tujuan sudah ada: jangan menimpa, cukup lewati.
	if (sheetId === undefined || cari(ke) !== undefined) return false;

	await minta(`${URL_SHEETS}/${encodeURIComponent(id)}:batchUpdate`, {
		method: 'POST',
		body: JSON.stringify({
			requests: [{ updateSheetProperties: { properties: { sheetId, title: ke }, fields: 'title' } }],
		}),
	});
	return true;
}

// Tambah tab yang belum ada. Tidak pernah menghapus tab: isi tab lama yang tidak
// dikenal dibiarkan supaya tidak ada data user yang hilang karena perubahan kode.
export async function pastikanTab(id: string, tab: string[]): Promise<string[]> {
	const info = await infoSpreadsheet(id);
	const kurang = tab.filter((t) => !info.tab.includes(t));
	if (kurang.length === 0) return info.tab;

	await minta(`${URL_SHEETS}/${encodeURIComponent(id)}:batchUpdate`, {
		method: 'POST',
		body: JSON.stringify({
			requests: kurang.map((t) => ({ addSheet: { properties: { title: t } } })),
		}),
	});
	return [...info.tab, ...kurang];
}

// ---------------------------------------------------------------------------
// Nilai sel
// ---------------------------------------------------------------------------

export type Nilai = string | number | boolean | null;
export type Baris = Nilai[];

function rentang(tab: string): string {
	return encodeURIComponent(`${tab}!A1`);
}

export async function tulisTab(id: string, tab: string, baris: Baris[]): Promise<void> {
	// Selalu bersihkan dulu: menulis di A1 saja akan meninggalkan baris lama di
	// bawah kalau isinya menyusut (mis. jurnal dibalik).
	await kosongkanTab(id, tab);
	if (baris.length === 0) return;
	await minta(`${URL_SHEETS}/${encodeURIComponent(id)}/values/${rentang(tab)}?valueInputOption=RAW`, {
		method: 'PUT',
		body: JSON.stringify({ values: baris }),
	});
}

export async function tambahBaris(id: string, tab: string, baris: Baris[]): Promise<void> {
	if (baris.length === 0) return;
	await minta(
		`${URL_SHEETS}/${encodeURIComponent(id)}/values/${rentang(tab)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
		{ method: 'POST', body: JSON.stringify({ values: baris }) },
	);
}

export async function kosongkanTab(id: string, tab: string): Promise<void> {
	await minta(`${URL_SHEETS}/${encodeURIComponent(id)}/values/${encodeURIComponent(`${tab}!A:ZZ`)}:clear`, {
		method: 'POST',
		body: '{}',
	});
}

export async function bacaTab(id: string, tab: string): Promise<Baris[]> {
	const url = `${URL_SHEETS}/${encodeURIComponent(id)}/values/${encodeURIComponent(`${tab}!A:ZZ`)}?valueRenderOption=UNFORMATTED_VALUE`;
	const hasil = await minta<{ values?: unknown[][] }>(url);
	return (hasil.values ?? []).map((r) => r.map((sel) => (sel === null || sel === undefined ? null : (sel as Nilai))));
}

// ---------------------------------------------------------------------------
// Drive
// ---------------------------------------------------------------------------

// MIME berkas Excel. Dipakai endpoint Drive `files.export`: Google Sheets
// diekspor jadi .xlsx yang bisa langsung dibuka pemilik (dan diimpor balik ke
// Google Sheets kalau sheet-nya rusak).
export const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Unduh spreadsheet sebagai .xlsx. Ini BUKAN pembacaan tab: Drive mengekspor
// seluruh berkas apa adanya (semua tab, format, lebar kolom), jadi hasilnya
// salinan yang bisa dipakai memulihkan sheet.
//
// Berbeda dari `minta()` yang selalu JSON, balasan di sini biner. Token tetap
// lewat ambilToken() supaya penyegaran token/401 ditangani satu tempat.
export async function eksporXlsx(id: string): Promise<Buffer> {
	const token = await ambilToken();
	const url =
		`${URL_DRIVE}/${encodeURIComponent(id)}/export?mimeType=${encodeURIComponent(MIME_XLSX)}` +
		'&supportsAllDrives=true';
	let res: Response;
	try {
		res = await fetch(url, {
			headers: { authorization: `Bearer ${token}` },
			signal: AbortSignal.timeout(120_000),
		});
	} catch (error) {
		throw new SheetsError(
			'jaringan',
			`Tidak bisa mengunduh spreadsheet sebagai .xlsx (${error instanceof Error ? error.message : String(error)}).`,
		);
	}
	if (!res.ok) {
		const teks = await res.text();
		const g = pesanGalat(res.status, teks);
		throw new SheetsError(g.kode, g.pesan, { status: res.status });
	}
	const isi = Buffer.from(await res.arrayBuffer());
	if (isi.length === 0) {
		throw new SheetsError('galat_google', 'Google mengembalikan berkas .xlsx kosong.');
	}
	return isi;
}

// Bagikan spreadsheet/folder ke email. Dipakai supaya pemilik bisa membukanya
// sendiri; service account tetap pemilik berkasnya.
export async function bagikanDrive(berkasId: string, email: string, peran: 'reader' | 'writer' = 'writer'): Promise<void> {
	await minta(`${URL_DRIVE}/${encodeURIComponent(berkasId)}/permissions?sendNotificationEmail=false`, {
		method: 'POST',
		body: JSON.stringify({ type: 'user', role: peran, emailAddress: email }),
	});
}

// Pindahkan berkas ke folder Drive tertentu. Sheets API tidak punya parameter
// induk saat membuat spreadsheet, jadi langkahnya: buat dulu, lalu PATCH
// addParents. Folder harus sudah dibagikan ke service account sebagai Editor.
export async function pindahkanDrive(berkasId: string, folderId: string): Promise<void> {
	await minta(
		`${URL_DRIVE}/${encodeURIComponent(berkasId)}?addParents=${encodeURIComponent(folderId)}` +
			'&supportsAllDrives=true&fields=id,parents',
		{ method: 'PATCH', body: JSON.stringify({}) },
	);
}

// Satu folder Drive untuk menaruh semua paket .abk. Dicari dulu, baru dibuat,
// supaya tidak menumpuk folder bernama sama tiap restart.
export async function folderDrive(nama: string): Promise<string> {
	const kueri = encodeURIComponent(
		`name = '${nama.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
	);
	const cari = await minta<{ files?: Array<{ id?: string }> }>(
		`${URL_DRIVE}?q=${kueri}&fields=files(id)&pageSize=1&supportsAllDrives=true`,
	);
	const ada = cari.files?.[0]?.id;
	if (ada) return ada;

	const buat = await minta<{ id?: string }>(`${URL_DRIVE}?fields=id&supportsAllDrives=true`, {
		method: 'POST',
		body: JSON.stringify({ name: nama, mimeType: 'application/vnd.google-apps.folder' }),
	});
	if (!buat.id) throw new SheetsError('galat_google', 'Google tidak mengembalikan ID folder Drive.');
	return buat.id;
}

export type HasilUnggah = { id: string; url: string };

// Unggah satu berkas (multipart/related, tanpa dependency). Dipakai untuk paket
// .abk supaya salinan utuh yang bisa dipulihkan ikut tersimpan di Drive.
export async function unggahDrive(opsi: {
	folderId?: string;
	nama: string;
	data: Buffer;
	mime?: string;
}): Promise<HasilUnggah> {
	const token = await ambilToken();
	const batas = '----batas-flue-sheets-' + Math.random().toString(36).slice(2);
	const meta = {
		name: opsi.nama,
		...(opsi.folderId ? { parents: [opsi.folderId] } : {}),
	};
	const kepala = Buffer.from(
		`--${batas}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
			`--${batas}\r\ncontent-type: ${opsi.mime ?? 'application/octet-stream'}\r\n\r\n`,
		'utf8',
	);
	const ekor = Buffer.from(`\r\n--${batas}--`, 'utf8');
	const badan = Buffer.concat([kepala, opsi.data, ekor]);

	let res: Response;
	try {
		res = await fetch(
			'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink&supportsAllDrives=true',
			{
				method: 'POST',
				headers: {
					authorization: `Bearer ${token}`,
					'content-type': `multipart/related; boundary=${batas}`,
				},
				body: badan,
				signal: AbortSignal.timeout(120_000),
			},
		);
	} catch (error) {
		throw new SheetsError(
			'jaringan',
			`Tidak bisa mengunggah ke Drive (${error instanceof Error ? error.message : String(error)}).`,
		);
	}

	const teks = await res.text();
	if (!res.ok) {
		const g = pesanGalat(res.status, teks);
		throw new SheetsError(g.kode, g.pesan, { status: res.status });
	}
	let isi: { id?: string; webViewLink?: string };
	try {
		isi = JSON.parse(teks) as { id?: string; webViewLink?: string };
	} catch {
		throw new SheetsError('galat_google', 'Balasan unggah Drive tidak bisa dibaca.');
	}
	if (!isi.id) throw new SheetsError('galat_google', 'Drive tidak mengembalikan ID berkas.');
	return { id: isi.id, url: String(isi.webViewLink ?? `https://drive.google.com/file/d/${isi.id}/view`) };
}

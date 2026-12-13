import { normalisasiIzin } from '../izin.ts';
import { bacaNamaAgent } from '../memori.ts';

// Konfigurasi pengingat masa aktif server.
//
// Semua nilai datang dari .env supaya satu kode yang sama bisa dipakai di
// banyak project: tiap deployment mengisi MASA_AKTIF_ID dan MASA_AKTIF_NAMA
// miliknya sendiri, dan hanya baris dengan ID itu yang dibacanya dari sheet.
//
// Tidak ada nilai rahasia di sini. Isi berkas ini hanya pembaca env + aturan
// bawaan, tanpa jaringan dan tanpa database (kecuali nama agent, yang memang
// disimpan di pengaturan bot).

const BENAR = /^(1|true|ya)$/i;

// Fitur ini menyentuh layanan luar (Google Sheets), jadi defaultnya MATI —
// sama seperti BUKU_SHEETS dan BUKU_GAJI.
export function masaAktifAktif(): boolean {
	return BENAR.test(process.env.MASA_AKTIF_ENABLED?.trim() ?? '');
}

// ID project. Inilah yang dicocokkan dengan kolom `project_id` di sheet.
// Kosong = fitur tidak bisa jalan: lebih baik diam daripada mengingatkan
// project yang salah.
export function idProyek(): string {
	return (process.env.MASA_AKTIF_ID?.trim() ?? '').toLowerCase();
}

// Nama yang muncul di pesan pengingat. Kalau tidak diisi, pakai nama panggilan
// bot (yang bisa diganti lewat chat), jadi tidak ada dua sumber nama.
export function namaProyek(): string {
	const sendiri = process.env.MASA_AKTIF_NAMA?.trim();
	if (sendiri) return sendiri;
	try {
		return bacaNamaAgent();
	} catch {
		return 'agent';
	}
}

// Spreadsheet tracker masa aktif. Boleh ID saja, boleh URL utuh hasil salin
// dari address bar Google Sheets.
export function spreadsheetMasaAktif(): string | undefined {
	const nilai = process.env.MASA_AKTIF_SHEET_ID?.trim();
	if (!nilai) return undefined;
	const dariUrl = /\/spreadsheets\/d\/([A-Za-z0-9_-]+)/.exec(nilai);
	return (dariUrl?.[1] ?? nilai).trim() || undefined;
}

// Nama tab. Bawaan "MasaAktif" supaya tracker dan cermin pembukuan tidak
// bertabrakan kalau kebetulan memakai spreadsheet yang sama.
export function tabMasaAktif(): string {
	return process.env.MASA_AKTIF_TAB?.trim() || 'MasaAktif';
}

// Jam kirim pengingat (WIB). Satu kali sehari, bukan tiap jam: isinya tanggal,
// bukan peristiwa.
export function jamKirim(): { jam: number; menit: number } {
	const teks = process.env.MASA_AKTIF_JAM?.trim();
	const n = Number(teks);
	if (!teks || !Number.isInteger(n) || n < 0 || n > 23) return { jam: 8, menit: 0 };
	return { jam: n, menit: 0 };
}

// Titik pengingat dalam hari sebelum tanggal habis. "0" berarti hari-H.
// Diurutkan menurun supaya yang paling awal diketahui lebih dulu.
export function hariPengingat(): number[] {
	const teks = process.env.MASA_AKTIF_HARI?.trim();
	const bawaan = [30, 14, 7, 3, 1, 0];
	if (!teks) return bawaan;

	const hasil = teks
		.split(/[,;\s]+/)
		.map((s) => Number(s))
		.filter((n) => Number.isInteger(n) && n >= 0 && n <= 365);

	if (hasil.length === 0) {
		console.warn(`[masa-aktif] MASA_AKTIF_HARI tidak sah (${teks}); memakai 30,14,7,3,1,0.`);
		return bawaan;
	}
	return [...new Set(hasil)].sort((a, b) => b - a);
}

// Setelah tanggal lewat, pengingat diulang tiap N hari. 0 = berhenti di hari-H.
export function lewatHari(): number {
	const n = Number(process.env.MASA_AKTIF_LEWAT_HARI?.trim());
	if (!Number.isInteger(n) || n < 0 || n > 30) return 3;
	return n;
}

// Batas umur pengingat setelah lewat (hari). Lewat dari ini, bot berhenti
// mengingatkan: tanggalnya mungkin salah tulis, dan mengingatkan selamanya
// hanya jadi gangguan.
export function lewatMaks(): number {
	const n = Number(process.env.MASA_AKTIF_LEWAT_MAKS?.trim());
	if (!Number.isInteger(n) || n < 1 || n > 365) return 30;
	return n;
}

// Nomor tujuan pengingat, dalam JID WhatsApp.
//
// Bawaan: dua slot nomor klien yang sudah ada (WA_IZIN_1, WA_IZIN_2) ditambah
// WA_DEV_NUMBER. MASA_AKTIF_PENERIMA (pisah koma) menimpa daftar itu kalau
// suatu project perlu nomor lain. Kolom `penerima` di sheet juga bisa menimpa,
// per baris.
export function penerimaBawaan(): string[] {
	const sendiri = process.env.MASA_AKTIF_PENERIMA?.trim();
	if (sendiri) {
		return sendiri
			.split(/[,;\s]+/)
			.map((s) => normalisasiIzin(s))
			.filter((s): s is string => Boolean(s))
			.map((nomor) => `${nomor}@s.whatsapp.net`);
	}

	const daftar: string[] = [];
	for (const nama of ['WA_IZIN_1', 'WA_IZIN_2', 'WA_DEV_NUMBER']) {
		const nomor = normalisasiIzin(process.env[nama] ?? '');
		if (!nomor) continue;
		const jid = `${nomor}@s.whatsapp.net`;
		if (!daftar.includes(jid)) daftar.push(jid);
	}
	return daftar;
}

// Nomor yang disebut di pesan "kalau ternyata belum diperpanjang". Bisa diganti
// per project; kalau kosong, dipakai nomor dev (kalau ada).
export function kontakDarurat(): string | undefined {
	const sendiri = process.env.MASA_AKTIF_KONTAK?.trim();
	if (sendiri) return sendiri;

	const dev = normalisasiIzin(process.env.WA_DEV_NUMBER ?? '');
	if (!dev) return undefined;
	// Tampilkan seperti nomor Indonesia yang biasa dibaca orang.
	return `0${dev.slice(2)}`;
}

// Satu baris saat boot: nyala/mati, ID project, dan tujuan. Tanpa nomor utuh.
export function ringkasBoot(): string {
	if (!masaAktifAktif()) return '[masa-aktif] mati (MASA_AKTIF_ENABLED=false)';
	if (!idProyek()) {
		return '[masa-aktif] NYALA tetapi MASA_AKTIF_ID kosong: pengingat tidak akan pernah dikirim.';
	}
	if (!spreadsheetMasaAktif()) {
		return `[masa-aktif] NYALA untuk "${idProyek()}" tetapi MASA_AKTIF_SHEET_ID kosong: tidak ada sumber tanggal.`;
	}
	return `[masa-aktif] "${idProyek()}" (${namaProyek()}): sheet ${tabMasaAktif()}, titik ${hariPengingat().join('/')}, jam ${String(
		jamKirim().jam,
	).padStart(2, '0')}:00 WIB, ${penerimaBawaan().length} nomor tujuan`;
}

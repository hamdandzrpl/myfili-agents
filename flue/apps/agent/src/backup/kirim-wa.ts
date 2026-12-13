import { existsSync, realpathSync, statSync } from 'node:fs';
import { basename, resolve, sep } from 'node:path';
import { BATAS_DOKUMEN } from '../buku/berkas.ts';
import { ukuranTeks } from './paket.ts';
import { masukkanOutboxBerkas } from '../memori.ts';
import { antreKirim, jidDev } from '../notifikasi.ts';

// Satu-satunya jalan paket backup keluar dari server lewat WhatsApp.
//
// Berbeda dari berkas bisnis (src/buku/berkas.ts), paket backup SENGAJA boleh
// dibaca dari data/backup/ — tapi dengan pagar sendiri:
//   1. Hanya paket hasil buatPaket (pola backup-<mode>-<stamp>.abk).
//   2. Hanya mode 'memori' dan 'ringkas'. Mode 'lengkap' memuat auth_state/
//      (kredensial sesi WhatsApp): siapa pun yang memegang berkas itu bisa
//      mengambil alih akun bot. Karena itu mode lengkap tidak pernah dikirim
//      ke chat.
//   3. Wajib BACKUP_PASSPHRASE. Tanpa itu paket dienkripsi dengan kunci yang
//      tinggal di server (data/.backup-key), jadi berkasnya tidak bisa dibuka
//      lagi begitu server hilang — salinan yang tampak aman tapi tidak berguna.
//   4. Batas 20 MB (batas dokumen WhatsApp yang sudah dipakai aplikasi ini).
//
// Pemanggil tidak perlu menebak: fungsi ini mengembalikan alasan penolakan
// supaya dev bisa diberi tahu, bukan gagal diam-diam.

// Akhiran `-2`, `-3`, dst. muncul kalau dua paket dibuat dalam detik yang sama
// (lihat jalurUnik di paket.ts). Memori adalah jalur utama; ringkas tetap sah
// untuk keadaan darurat.
const POLA_PAKET_TERKIRIM = /^backup-(memori|ringkas)-\d{8}-\d{6}(-\d+)?\.abk$/;

export type HasilAntreBackup =
	| { ok: true; nama: string; ukuran: number }
	| { ok: false; alasan: string };

function diDalam(akar: string, jalur: string): boolean {
	const a = resolve(akar);
	const j = resolve(jalur);
	return j === a || j.startsWith(a + sep);
}

export function passphraseAda(): boolean {
	return Boolean(process.env.BACKUP_PASSPHRASE?.trim());
}

export function siapKirimBackupWa(): boolean {
	return Boolean(jidDev() && passphraseAda());
}

// Diperiksa dua kali: saat masuk antrean (di sini) dan saat benar-benar
// dikirim (channels/whatsapp.ts). Kalau salah satu jalur lupa memeriksa, jalur
// lain tetap menolak.
export function periksaPaketBackup(jalur: string): HasilAntreBackup {
	const nama = basename(jalur);
	if (!POLA_PAKET_TERKIRIM.test(nama)) {
		return { ok: false, alasan: 'Hanya paket mode memori/ringkas yang boleh dikirim ke WhatsApp.' };
	}

	const akar = resolve(process.cwd(), 'data', 'backup');
	const mutlak = resolve(process.cwd(), jalur);
	if (!diDalam(akar, mutlak)) {
		return { ok: false, alasan: 'Paket backup harus berada di data/backup/.' };
	}
	if (!existsSync(mutlak)) {
		return { ok: false, alasan: 'Paket backup tidak ditemukan.' };
	}

	const info = statSync(mutlak);
	if (!info.isFile()) {
		return { ok: false, alasan: 'Paket backup bukan berkas biasa.' };
	}
	if (info.size <= 0) {
		return { ok: false, alasan: 'Paket backup kosong.' };
	}
	if (info.size > BATAS_DOKUMEN) {
		return {
			ok: false,
			alasan: `Paket ${ukuranTeks(info.size)} melebihi batas ${ukuranTeks(BATAS_DOKUMEN)} untuk WhatsApp.`,
		};
	}

	// realpath menutup celah symlink: path boleh terlihat di data/backup tetapi
	// menunjuk ke luar.
	const nyata = realpathSync(mutlak);
	if (!diDalam(akar, nyata)) {
		return { ok: false, alasan: 'Paket backup menunjuk ke luar data/backup/.' };
	}

	return { ok: true, nama, ukuran: info.size };
}

// Menaruh paket di antrean kirim yang sama dengan pesan lain. Dikembalikan
// segera; pengiriman sebenarnya terjadi di worker antrean.
export function antrePaketBackupWa(jalur: string, teks?: string): HasilAntreBackup {
	if (!passphraseAda()) {
		return {
			ok: false,
			alasan:
				'BACKUP_PASSPHRASE belum diisi, jadi paket tidak bisa dibuka kalau server hilang. ' +
				'Isi dulu, lalu paket berikutnya bisa dikirim.',
		};
	}
	const tujuan = jidDev();
	if (!tujuan) {
		return { ok: false, alasan: 'WA_DEV_NUMBER kosong; tidak ada tujuan kirim.' };
	}

	const cek = periksaPaketBackup(jalur);
	if (!cek.ok) return cek;

	masukkanOutboxBerkas({
		tujuan,
		berkas: jalur,
		mime: 'application/octet-stream',
		nama: cek.nama,
		teks,
		jenis: 'backup',
	});
	return { ok: true, nama: cek.nama, ukuran: cek.ukuran };
}

// Kabar teks tanpa berkas: dipakai tiap hari supaya dev tahu backup berjalan,
// tanpa mengirim database ke WhatsApp.
export function kabarBackup(namaJob: string, teks: string): void {
	if (!jidDev()) {
		console.warn('[backup] WA_DEV_NUMBER kosong; kabar backup tidak dikirim');
		return;
	}
	antreKirim(jidDev()!, `[BACKUP] ${namaJob}\n${teks}`);
}

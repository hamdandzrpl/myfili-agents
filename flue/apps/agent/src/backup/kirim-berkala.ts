import { basename } from 'node:path';
import { BATAS_DOKUMEN } from '../buku/berkas.ts';
import {
	catatBackup,
	daftarBackupTercatat,
	jumlahBackupTercatat,
	outboxMenungguBerkas,
	type BarisBackupTerkirim,
} from '../memori.ts';
import { antreKeDev } from '../notifikasi.ts';
import { daftarPaket, ukuranTeks, type PaketLokal } from './paket.ts';
import { antrePaketBackupWa, passphraseAda, siapKirimBackupWa } from './kirim-wa.ts';
import { backupAktif } from './tujuan.ts';

// Pengiriman paket backup berkala lewat WhatsApp.
//
// Job `backup-kirim` memanggil `kirimBerkala()` tiap 1 jam (dijadwalkan
// sesudah `backup-harian`, jadi paket yang baru dibuat tick ini langsung
// terpilih). Aturannya:
//   1. Hanya paket mode RINGKAS yang utuh (bukan `.rusak`). Mode lengkap/folder
//      tidak pernah keluar dari server.
//   2. Satu berkas per putaran. Kalau ada 4 paket baru, satu dikirim sekarang
//      dan sisanya menunggu putaran berikutnya — mencegah blokir WhatsApp dan
//      lonjakan kuota.
//   3. Tanpa paket baru: tidak ada pesan, tidak ada baris antrean, nol kuota.
//   4. Run pertama (tabel kosong) menandai paket lama sebagai `dasar` dan hanya
//      mengirim yang paling baru. Tanpa ini, dev langsung dibanjiri seluruh
//      arsip setelah fitur dinyalakan.
//   5. Catatan disimpan di tabel `backup_terkirim` (data/agent.db), bukan
//      memori proses, supaya restart tidak mengirim ulang paket yang sama.
//
// Status yang dipakai: 'antre' | 'terkirim' | 'gagal' | 'terlalu_besar' | 'dasar'.
// `terkirim` diubah oleh channel WhatsApp setelah sendMessage benar-benar sukses
// (lihat src/channels/whatsapp.ts), bukan di sini.

const BATAS_BASI_MS = 6 * 60 * 60 * 1000;
const MAKS_PERCOBAAN = 3;

export type HasilKirimBerkala =
	| { dikirim: false; alasan: string; nama?: string }
	| { dikirim: true; nama: string; ukuran: number; dasar: number };

function pilihKandidat(paket: PaketLokal[], catatan: Map<string, BarisBackupTerkirim>): PaketLokal[] {
	return paket.filter((p) => {
		const baris = catatan.get(p.nama);
		if (!baris) return true;
		if (baris.status === 'gagal' && baris.percobaan < MAKS_PERCOBAAN) return true;
		return false;
	});
}

// Baris 'antre' yang menggantung (proses mati sebelum sendMessage sempat jalan)
// tidak boleh menahan paket selamanya. Kalau lebih dari 6 jam dan tidak ada
// baris outbox yang menunggu, anggap gagal dan tambah hitungan percobaan.
// Setelah 3 percobaan, kirim SATU pemberitahuan lalu berhenti mencoba.
function bersihkanAntreBasi(sekarangMs: number, catatan: BarisBackupTerkirim[]): number {
	let diberitahu = 0;
	for (const baris of catatan) {
		if (baris.status !== 'antre') continue;
		if (sekarangMs - Date.parse(baris.terakhir) < BATAS_BASI_MS) continue;
		if (outboxMenungguBerkas(baris.nama)) continue;

		const percobaan = baris.percobaan + 1;
		catatBackup(baris.nama, 'gagal', percobaan);
		if (percobaan >= MAKS_PERCOBAAN) {
			antreKeDev(
				`[BACKUP] Paket ${baris.nama} gagal terkirim ${percobaan}x dan dihentikan. ` +
					'Paketnya tetap ada di data/backup/ di server; minta `daftar_backup` untuk melihat.',
			);
			diberitahu += 1;
		}
	}
	return diberitahu;
}

export function kirimBerkala(opsi: { sekarang?: Date; dirTujuan?: string } = {}): HasilKirimBerkala {
	if (!backupAktif()) return { dikirim: false, alasan: 'backup_mati' };
	// Tanpa passphrase atau nomor dev, paket tidak berguna setelah server hilang
	// (atau tidak ada tujuan). Jangan menulis apa pun, jangan mengantre.
	if (!passphraseAda()) return { dikirim: false, alasan: 'tanpa_passphrase' };
	if (!siapKirimBackupWa()) return { dikirim: false, alasan: 'tanpa_tujuan' };

	const sekarangMs = (opsi.sekarang ?? new Date()).getTime();
	const semua = daftarPaket(opsi.dirTujuan);

	// Hanya ringkas yang utuh. Mode lengkap memuat auth_state/ dan tidak pernah
	// dikirim; paket `.rusak` tidak layak dikirim.
	const ringkas = semua.filter((p) => p.mode === 'ringkas' && !p.rusak);
	if (ringkas.length === 0) return { dikirim: false, alasan: 'tidak_ada_paket' };

	// Catatan dibaca ulang dari DB tiap putaran: restart tidak boleh mengulang.
	const catatan = new Map(daftarBackupTercatat().map((b) => [b.nama, b]));
	bersihkanAntreBasi(sekarangMs, [...catatan.values()]);

	// `ringkas` sudah terurut terbaru-dulu dari daftarPaket().
	let kandidat: PaketLokal[];
	let dasar = 0;

	if (jumlahBackupTercatat() === 0) {
		// Run pertama: tandai semua paket lama sebagai dasar (tidak dikirim),
		// kecuali yang paling baru — hanya satu yang benar-benar dikirim.
		const [terbaru, ...lama] = ringkas;
		for (const p of lama) {
			catatBackup(p.nama, 'dasar');
			dasar += 1;
		}
		kandidat = [terbaru];
	} else {
		kandidat = pilihKandidat(ringkas, catatan);
	}

	if (kandidat.length === 0) return { dikirim: false, alasan: 'tidak_ada_baru' };

	const paket = kandidat[0];
	if (paket.ukuran > BATAS_DOKUMEN) {
		catatBackup(paket.nama, 'terlalu_besar');
		antreKeDev(
			`[BACKUP] Paket ${paket.nama} (${ukuranTeks(paket.ukuran)}) melebihi batas ` +
				`${ukuranTeks(BATAS_DOKUMEN)} WhatsApp, jadi tidak dikirim. Unduh manual lewat File Manager panel.`,
		);
		return { dikirim: false, alasan: 'terlalu_besar', nama: paket.nama };
	}

	// Baris 'antre' ditulis SEBELUM masuk outbox, supaya dua putaran tidak
	// mengantre berkas yang sama.
	catatBackup(paket.nama, 'antre');
	const hasil = antrePaketBackupWa(
		paket.jalur,
		`Backup otomatis (${ukuranTeks(paket.ukuran)}). Simpan berkas ini di luar server. ` +
			'Dibuka dengan BACKUP_PASSPHRASE yang Anda isi di .env.',
	);
	if (!hasil.ok) {
		// Gagal mengantre bukan alasan menandai terkirim. Naikkan percobaan
		// supaya tidak dicoba selamanya.
		catatBackup(paket.nama, 'gagal', (catatan.get(paket.nama)?.percobaan ?? 0) + 1);
		antreKeDev(`[BACKUP] Paket ${paket.nama} tidak bisa masuk antrean WhatsApp: ${hasil.alasan}`);
		return { dikirim: false, alasan: hasil.alasan, nama: paket.nama };
	}

	return { dikirim: true, nama: basename(paket.jalur), ukuran: paket.ukuran, dasar };
}

// Nama paket yang baris antreannya sudah terkirim — dipakai channel WhatsApp
// sesudah sendMessage sukses untuk memindahkan status 'antre' -> 'terkirim'.
export function namaPaketDariJalur(berkas: string | null | undefined): string | undefined {
	if (!berkas) return undefined;
	return basename(berkas);
}

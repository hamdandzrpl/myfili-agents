import { basename, resolve } from 'node:path';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { BATAS_DOKUMEN } from '../buku/berkas.ts';
import {
	catatBackup,
	daftarBackupTercatat,
	jumlahBackupTercatat,
	outboxMenungguBerkas,
	type BarisBackupTerkirim,
} from '../memori.ts';
import { antreKeDev } from '../notifikasi.ts';
import { akarBackup, bacaManifest, daftarPaket, ukuranTeks, type PaketLokal } from './paket.ts';
import { antrePaketBackupWa, passphraseAda, siapKirimBackupWa } from './kirim-wa.ts';
import { hitungSidik } from './sidik.ts';
import { backupAktif } from './tujuan.ts';

// Pengiriman paket backup berkala lewat WhatsApp.
//
// Job `backup-kirim` memanggil `kirimBerkala()` tiap 1 jam (dijadwalkan
// sesudah `backup-memori`, jadi paket yang baru dibuat tick ini langsung
// terpilih). Aturannya:
//   1. Hanya paket mode MEMORI dan RINGKAS yang utuh (bukan `.rusak`). Mode
//      memori adalah jalur utama sejak Sheets memegang pembukuan; mode ringkas
//      tetap boleh keluar untuk keadaan darurat. Mode lengkap/folder tidak
//      pernah keluar dari server.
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

// Berapa jam sekali berkas paket dikirim ke WhatsApp. Paket tetap dibuat tiap
// BACKUP_JAM_PAKET; yang dijarangkan hanya pengirimannya. Default 24 = sekali
// sehari. Nilai di luar 1..24 tidak sah -> 24.
export function jamKirimBackup(): number {
	const teks = process.env.BACKUP_KIRIM_JAM?.trim();
	if (!teks) return 24;
	const n = Number(teks);
	if (!Number.isInteger(n) || n < 1 || n > 24) {
		console.warn(`[backup] BACKUP_KIRIM_JAM tidak sah (${teks}); memakai 24.`);
		return 24;
	}
	return n;
}

// Apakah sudah waktunya mengirim lagi?
//
// Aturan lama salah: `jam % BACKUP_KIRIM_JAM === 0` membuat default 24 hanya
// cocok saat pukul 00:00, jadi paket dibuat tiap jam tetapi tidak pernah
// terkirim di tick lain. Sekarang dihitung dari WAKTU kiriman sukses terakhir:
// "sudah lewat N jam sejak kiriman terakhir". Jam berapa pun boleh, asal
// jaraknya cukup.
//
// Belum pernah ada kiriman sukses -> langsung boleh (jangan menunggu 24 jam
// hanya karena server baru dipasang).
// Diekspor supaya uji bisa memeriksa keputusannya tanpa menyentuh berkas.
export function jatuhTempoKirim(
	sekarangMs: number,
	catatan: BarisBackupTerkirim[],
	jamKirim = jamKirimBackup(),
): boolean {
	if (jamKirim <= 1) return true;
	return jatuhTempoHari(sekarangMs, catatan, jamKirim / 24);
}

// Versi berbasis hari: dipakai `backup-memori` (default tiap 2 hari) dan
// pengiriman berkala. Dihitung dari kiriman sukses TERAKHIR, bukan tanggal
// kalender, supaya server yang baru dipasang tidak menunggu berhari-hari.
export function jatuhTempoHari(sekarangMs: number, catatan: BarisBackupTerkirim[], hari: number): boolean {
	if (!Number.isFinite(hari) || hari <= 0) return true;
	let terakhir = 0;
	for (const baris of catatan) {
		if (baris.status !== 'terkirim') continue;
		const waktu = Date.parse(baris.terakhir);
		if (Number.isFinite(waktu) && waktu > terakhir) terakhir = waktu;
	}
	if (!terakhir) return true;
	// Toleransi 1 menit: job berjalan tiap jam pada menit yang sama, jadi jarak
	// persis N jam bisa meleset beberapa detik karena jitter penjadwal.
	const batas = hari * 24 * 3_600_000 - 60_000;
	return sekarangMs - terakhir >= batas;
}

// Catatan sidik paket yang terakhir BENAR-BENAR terkirim (bukan antre). Tanpa
// perubahan skema: berkas kecil di data/backup/. Nama tidak cocok POLA_PAKET
// jadi tidak pernah dianggap paket. Isi: { berkas, sidik, waktu }.
type CatatanKirim = { berkas: string; sidik: string; waktu: string };

function jalurCatatanKirim(dirTujuan?: string): string {
	return resolve(dirTujuan ?? akarBackup(), '.terkirim-sidik.json');
}

function bacaCatatanKirim(dirTujuan?: string): CatatanKirim | undefined {
	try {
		const isi = JSON.parse(readFileSync(jalurCatatanKirim(dirTujuan), 'utf8')) as Partial<CatatanKirim>;
		if (typeof isi.sidik === 'string' && typeof isi.berkas === 'string') {
			return { berkas: isi.berkas, sidik: isi.sidik, waktu: String(isi.waktu ?? '') };
		}
	} catch {
		// Tidak ada atau rusak: kemampuan membandingkan hilang, kirim seperti biasa.
	}
	return undefined;
}

// Tulis atomik (.tmp lalu rename). Dipanggil channel WhatsApp SETELAH
// sendMessage sukses, di tempat `terkirim` sudah dicatat.
export function catatKirimSukses(jalurBerkas: string, dirTujuan?: string): void {
	const manifest = bacaManifest(jalurBerkas);
	if (!manifest?.sidik_data) return; // paket lama tanpa sidik: tidak bisa dicatat
	const jalur = jalurCatatanKirim(dirTujuan);
	const sementara = `${jalur}.tmp`;
	try {
		const isi: CatatanKirim = {
			berkas: basename(jalurBerkas),
			sidik: manifest.sidik_data,
			waktu: new Date().toISOString(),
		};
		writeFileSync(sementara, JSON.stringify(isi, null, 2), 'utf8');
		renameSync(sementara, jalur);
	} catch (error) {
		console.warn('[backup] gagal menulis catatan sidik terkirim:', error instanceof Error ? error.message : String(error));
	}
}

// Satu baris label perbandingan untuk caption kiriman. Gagal baca manifest ->
// kirim tanpa label (jangan gagalkan pengiriman karena tidak bisa membandingkan).
function labelPerbandingan(jalurBerkas: string, umurJam: number | null): string | undefined {
	const manifest = bacaManifest(jalurBerkas);
	if (!manifest) {
		console.warn(`[backup] manifest ${basename(jalurBerkas)} tidak terbaca; kirim tanpa label.`);
		return undefined;
	}
	if (!manifest.sidik_data) {
		const umur = umurJam === null || umurJam === undefined ? '?' : String(Math.max(0, Math.round(umurJam)));
		return `Paket lama tanpa sidik; umur paket ${umur} jam.`;
	}
	try {
		if (manifest.sidik_data === hitungSidik()) {
			return 'Isi paket sama dengan data usaha di server saat ini.';
		}
	} catch {
		// Sidik live tidak terbaca: jangan menebak "sama".
	}
	return 'Paket lebih lama dari server: ada perubahan data usaha setelah paket ini dibuat.';
}

function umurJamPaket(p: PaketLokal, sekarangMs: number): number | null {
	const m = /^backup-(?:memori|ringkas|lengkap|folder)-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(p.nama);
	if (!m) return null;
	const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+07:00`);
	return Number.isFinite(ms) ? (sekarangMs - ms) / 3_600_000 : null;
}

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

	// Hanya paket memori/ringkas yang utuh. Mode lengkap memuat auth_state/ dan
	// tidak pernah dikirim; paket `.rusak` tidak layak dikirim.
	const layak = semua.filter((p) => (p.mode === 'memori' || p.mode === 'ringkas') && !p.rusak);
	if (layak.length === 0) return { dikirim: false, alasan: 'tidak_ada_paket' };

	// Catatan dibaca ulang dari DB tiap putaran: restart tidak boleh mengulang.
	const catatan = new Map(daftarBackupTercatat().map((b) => [b.nama, b]));
	bersihkanAntreBasi(sekarangMs, [...catatan.values()]);

	// Jendela kirim: paket tetap dibuat tiap BACKUP_JAM_PAKET; hanya pengiriman
	// yang dijarangkan, dihitung dari kiriman sukses TERAKHIR (bukan dari jam
	// bulat). Dengan begitu BACKUP_KIRIM_JAM=24 benar-benar "sekali sehari",
	// bukan "hanya pukul 00:00".
	if (!jatuhTempoKirim(sekarangMs, [...catatan.values()])) {
		return { dikirim: false, alasan: 'bukan_jadwal_kirim' };
	}

	// `layak` sudah terurut terbaru-dulu dari daftarPaket().
	let kandidat: PaketLokal[];
	let dasar = 0;

	if (jumlahBackupTercatat() === 0) {
		// Run pertama: tandai semua paket lama sebagai dasar (tidak dikirim),
		// kecuali yang paling baru — hanya satu yang benar-benar dikirim.
		const [terbaru, ...lama] = layak;
		for (const p of lama) {
			catatBackup(p.nama, 'dasar');
			dasar += 1;
		}
		kandidat = [terbaru];
	} else {
		kandidat = pilihKandidat(layak, catatan);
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

	// Jangan kirim paket yang isinya identik dengan kiriman SUKSES terakhir.
	// Hanya alasan ini yang boleh menahan pengiriman; paket lama tanpa sidik
	// atau catatan yang tak terbaca tetap dikirim.
	const catatanKirim = bacaCatatanKirim(opsi.dirTujuan);
	if (catatanKirim) {
		const manifest = bacaManifest(paket.jalur);
		if (manifest?.sidik_data && manifest.sidik_data === catatanKirim.sidik) {
			catatBackup(paket.nama, 'dasar');
			console.log(`[backup] ${paket.nama} dilewati: isi sama dengan kiriman sukses terakhir (${catatanKirim.berkas}).`);
			return { dikirim: false, alasan: 'sidik_sama_terkirim', nama: paket.nama };
		}
	}

	// Baris 'antre' ditulis SEBELUM masuk outbox, supaya dua putaran tidak
	// mengantre berkas yang sama.
	catatBackup(paket.nama, 'antre');
	const label = labelPerbandingan(paket.jalur, umurJamPaket(paket, sekarangMs));
	const hasil = antrePaketBackupWa(
		paket.jalur,
		`Backup otomatis (${ukuranTeks(paket.ukuran)}). Simpan berkas ini di luar server. ` +
			'Dibuka dengan BACKUP_PASSPHRASE yang Anda isi di .env.' +
			(label ? `\n${label}` : ''),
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

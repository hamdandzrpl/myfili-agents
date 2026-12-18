import { existsSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';

// Tujuan backup: antarmuka netral. Saat ini hanya 'lokal'; jalur keluar lewat
// WhatsApp ada di kirim-wa.ts karena butuh antrean kirim, bukan kirim langsung.
// Modul ini hanya mengantar berkas; tidak menyusun isi paket dan tidak
// memutuskan retensi.

export type BerkasKirim = { nama: string; data: Buffer; jalur?: string };

export type HasilKirim = { ok: boolean; alasan?: string; id?: string };

export type TujuanBackup = {
	nama: string;
	siap(): boolean;
	kirim(berkas: BerkasKirim): Promise<HasilKirim>;
};

// Lokal: selalu siap, nol konfigurasi. Paket sudah ditulis ke data/backup/ oleh
// buatPaket(); tujuan ini hanya mengonfirmasi berkasnya ada di jalur itu.
export function tujuanLokal(): TujuanBackup {
	return {
		nama: 'lokal',
		siap: () => true,
		async kirim(berkas) {
			const jalur = berkas.jalur
				? resolve(berkas.jalur)
				: resolve(process.cwd(), 'data', 'backup', basename(berkas.nama));
			if (!existsSync(jalur)) return { ok: false, alasan: 'berkas_lokal_hilang' };
			const ukuran = statSync(jalur).size;
			if (ukuran !== berkas.data.length) return { ok: false, alasan: 'ukuran_tidak_cocok' };
			return { ok: true, id: jalur };
		},
	};
}

// Daftar tujuan aktif dari BACKUP_TUJUAN (pisah koma). Default 'lokal'.
export function daftarTujuan(): string[] {
	const mentah = process.env.BACKUP_TUJUAN?.trim();
	if (!mentah) return ['lokal'];
	return mentah
		.split(',')
		.map((s) => s.trim().toLowerCase())
		.filter(Boolean);
}

// Tujuan sesuai nama di BACKUP_TUJUAN. Nama tak dikenal diabaikan (dicatat
// pemanggil) supaya salah ketik di .env tidak menggagalkan backup lokal.
export function buatTujuan(nama: string): TujuanBackup | undefined {
	if (nama === 'lokal') return tujuanLokal();
	return undefined;
}

export function backupAktif(): boolean {
	return /^(1|true|ya)$/i.test(process.env.BACKUP_ENABLED?.trim() ?? '');
}

import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import { BukuError } from '../buku/db.ts';
import { konteksKeuangan } from '../buku/akun.ts';
import { dashboardAktif, setDashboardAktif } from '../buku/dashboard.ts';

// Tool kontrol gambar dashboard. Kode hanya menyimpan pilihan di tabel
// pengaturan; model yang memutuskan kapan user minta dinyalakan/dimatikan.

function galatBisnis(error: unknown) {
	if (error instanceof BukuError) {
		return {
			output: {
				ok: false,
				kode: error.kode,
				alasan: error.message,
				...(error.rincian ?? {}),
			},
		};
	}
	throw error;
}

export function dashboardTool(jid: string) {
	return defineTool({
		name: 'dashboard',
		description:
			'Nyalakan atau matikan gambar ringkasan keuangan yang dikirim otomatis setelah user mencatat transaksi. Defaultnya NYALA. Pakai kirim: false kalau user minta berhenti menerima gambar ("jangan kirim gambar terus", "jangan pakai gambar"), dan kirim: true kalau user minta dinyalakan lagi. Jangan memanggil tool ini tanpa permintaan user. Setelah berhasil, konfirmasi singkat sesuai nilai "aktif" yang dikembalikan.',
		input: v.object({
			kirim: v.boolean(),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const aktif = setDashboardAktif(pengguna.usaha_id, data.kirim, jid);
				return {
					output: {
						ok: true,
						aktif,
						teks: aktif
							? 'Gambar ringkasan keuangan akan dikirim lagi setelah pencatatan berikutnya.'
							: 'Gambar ringkasan keuangan dimatikan. Angka tetap dilaporkan sebagai teks.',
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// Dipakai instruksi dan uji: nilai pilihan sekarang untuk satu usaha.
export function statusDashboard(usahaId: number): { aktif: boolean } {
	return { aktif: dashboardAktif(usahaId) };
}

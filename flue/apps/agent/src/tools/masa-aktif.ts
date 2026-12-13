import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import { devJid } from '../notifikasi.ts';
import { periksaSekarang, statusMasaAktif } from '../masa-aktif/kelola.ts';
import { masaAktifAktif } from '../masa-aktif/pengaturan.ts';

// Tool masa aktif server. Hanya untuk nomor dev, karena isinya menyangkut
// tagihan hosting dan nomor tujuan pengingat.
//
// Tool ini hanya membaca status dan memicu pemeriksaan. Tanggal tetap diubah
// di Google Sheet oleh pemilik — satu sumber, tidak ada dua angka yang bisa
// berbeda.

function bukanDev() {
	return {
		output: {
			ok: false,
			kode: 'bukan_dev',
			alasan: 'Tool ini hanya untuk pemilik bot.',
		},
	};
}

export function statusMasaAktifTool(jid: string) {
	return defineTool({
		name: 'status_masa_aktif',
		description:
			'Tampilkan sisa masa aktif server/hosting project ini: tanggal habis, sisa hari, titik pengingat, jam kirim, dan jumlah nomor tujuan. Pakai saat pemilik bertanya kapan hosting habis, kapan pengingat berikutnya, atau kenapa pengingat tidak datang. Angka dibaca langsung dari Google Sheet; kalau sheet tidak terbaca, hasilnya menyebut sebabnya. Jangan menebak tanggal.',
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev();
			const status = await statusMasaAktif();
			return {
				output: {
					ok: status.aktif && !status.galat,
					aktif: status.aktif,
					project_id: status.id || null,
					nama: status.nama,
					tanggal_habis: status.data?.tanggal_habis ?? null,
					sisa_hari: status.sisa_hari ?? null,
					dari_salinan_terakhir: status.dari_cadangan ?? false,
					titik_pengingat: status.titik,
					jam_kirim: status.jam,
					jumlah_penerima: status.jumlah_penerima,
					...(status.galat ? { kode: status.galat.kode, alasan: status.galat.alasan } : {}),
					catatan:
						'Tanggal diubah di Google Sheet (kolom tanggal_habis), bukan lewat chat. Perubahan terbaca pada pemeriksaan berikutnya.',
				},
			};
		},
	});
}

export function cekMasaAktifTool(jid: string) {
	return defineTool({
		name: 'cek_masa_aktif',
		description:
			'Periksa masa aktif sekarang tanpa menunggu jam kirim, lalu laporkan apakah pengingat dikirim. Pakai setelah pemilik mengubah tanggal di sheet dan ingin memastikan terbaca, atau saat pemilik minta "cek sekarang". Pengingat yang sudah terkirim untuk tanggal yang sama tidak dikirim ulang.',
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev();
			if (!masaAktifAktif()) {
				return {
					output: {
						ok: false,
						kode: 'mati',
						alasan: 'MASA_AKTIF_ENABLED belum dinyalakan di .env.',
					},
				};
			}
			const hasil = await periksaSekarang();
			return {
				output: {
					ok: hasil.jalan,
					diperiksa: true,
					sisa_hari: hasil.sisa_hari ?? null,
					terkirim_ke: hasil.terkirim ?? 0,
					alasan: hasil.alasan ?? null,
					dari_salinan_terakhir: hasil.dari_cadangan ?? false,
					pesan: hasil.teks ?? null,
				},
			};
		},
	});
}

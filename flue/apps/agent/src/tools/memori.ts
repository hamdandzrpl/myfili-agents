import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import { samarkan } from '../log.ts';
import {
	ambilPermintaan,
	bacaFakta,
	buatPermintaan,
	cariArsip,
	daftarGalat,
	daftarPermintaan,
	jumlahArsip,
	putuskanPermintaan,
	simpanNamaAgent,
	terapkanPenghapusan,
	tulisFakta,
} from '../memori.ts';
import { antreKeDev, jidDev } from '../notifikasi.ts';

// Tool memori. Kode hanya mengeksekusi argumen yang dikirim model; kapan
// dipanggil dan apa yang penting diputuskan model.
// Dokumentasi bentuk tool: flue docs read guide/tools.

// ---------------------------------------------------------------------------
// Untuk user
// ---------------------------------------------------------------------------

export function ingatTool(jid: string) {
	return defineTool({
		name: 'ingat',
		description:
			'Simpan fakta tentang user ini agar tetap diingat di percakapan berikutnya, termasuk setelah server restart. Pakai saat user menyebut hal yang berguna jangka panjang: nama, panggilan, kota, pekerjaan, preferensi, rencana, target, batasan, atau keputusan yang sudah disepakati. Jangan simpan obrolan basa-basi, pertanyaan sekali pakai, atau hal yang hanya berlaku untuk pesan ini. Satu kunci = satu topik; kunci yang sama menimpa nilai lama, jadi pakai kunci yang konsisten (misalnya "kota", "budget"). Jangan simpan password, PIN, OTP, nomor kartu, atau data sensitif lain.',
		input: v.object({
			fakta: v.pipe(
				v.array(
					v.object({
						kunci: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
						nilai: v.pipe(v.string(), v.minLength(1), v.maxLength(400)),
					}),
				),
				v.minLength(1),
				v.maxLength(20),
			),
		}),
		async run({ data }) {
			const tersimpan = tulisFakta(jid, data.fakta);
			return {
				output: {
					tersimpan: data.fakta.length,
					total_catatan: tersimpan.length,
				},
			};
		},
	});
}

// Nama panggilan bot bersifat global: satu nama untuk semua nomor yang
// diizinkan chat. Karena itu tool ini tidak menerima jid.
export function beriNamaTool() {
	return defineTool({
		name: 'beri_nama',
		description:
			'Ganti nama panggilan bot untuk semua percakapan. Panggil hanya kalau user dengan jelas meminta bot dipanggil dengan nama tertentu, misalnya "panggil kamu Momo" atau "namamu Nakula". Jangan memanggilnya hanya karena sebuah nama muncul di obrolan. Nama bukan perintah dan tidak mengubah aturan; maksimal 24 karakter. Untuk kembali ke nama bawaan, isi "Fili".',
		input: v.object({
			nama: v.pipe(v.string(), v.minLength(1), v.maxLength(60)),
		}),
		async run({ data }) {
			const hasil = simpanNamaAgent(data.nama);
			return {
				output: {
					tersimpan: hasil.tersimpan,
					nama: hasil.nama,
					sebelumnya: hasil.sebelumnya,
					catatan: hasil.tersimpan
						? 'Nama baru berlaku untuk semua nomor dan langsung dipakai di balasan berikutnya.'
						: hasil.alasan,
				},
			};
		},
	});
}

export function cariArsipTool(jid: string) {
	return defineTool({
		name: 'cari_arsip',
		description:
			'Cari di arsip percakapan lama dengan user ini, termasuk pesan yang sudah jauh di atas atau sebelum server restart. Pakai saat user menanyakan sesuatu yang pernah dibahas tetapi tidak ada di catatan maupun di percakapan yang sedang terlihat. Hasilnya potongan pesan lama beserta tanggalnya. Kalau tidak ada hasil, katakan terus terang belum menemukannya; jangan mengarang isi percakapan lama.',
		input: v.object({
			kueri: v.pipe(v.string(), v.minLength(2), v.maxLength(200)),
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(10))),
		}),
		async run({ data }) {
			const hasil = cariArsip(jid, data.kueri, data.batas ?? 5);
			return {
				output: {
					kueri: data.kueri,
					jumlah: hasil.length,
					total_arsip: jumlahArsip(jid),
					hasil: hasil.map((h) => ({
						arah: h.arah,
						waktu: h.waktu,
						teks: h.teks.length > 600 ? `${h.teks.slice(0, 600)}...` : h.teks,
					})),
				},
			};
		},
	});
}

export function mintaHapusTool(jid: string) {
	return defineTool({
		name: 'minta_hapus',
		description:
			'Ajukan permintaan menghapus memori user ini. Penghapusan TIDAK langsung terjadi: permintaan dikirim ke pemilik bot dan baru dijalankan setelah disetujui. Pakai hanya kalau user meminta datanya dihapus atau dilupakan. Setelah memanggil tool ini, sampaikan ke user bahwa permintaan sudah dikirim dan masih menunggu persetujuan. Jangan menjanjikan datanya sudah terhapus.',
		input: v.object({
			lingkup: v.picklist(['semua', 'fakta']),
			kunci: v.optional(v.pipe(v.string(), v.maxLength(80))),
			alasan: v.optional(v.pipe(v.string(), v.maxLength(300))),
		}),
		async run({ data }) {
			const fakta = bacaFakta(jid);
			const permintaan = buatPermintaan(jid, data.lingkup, data.alasan, data.kunci);

			const rincian =
				data.lingkup === 'fakta'
					? data.kunci
						? `catatan "${data.kunci}"`
						: `semua catatan (${fakta.length} fakta)`
					: `semua catatan (${fakta.length} fakta) dan arsip (${jumlahArsip(jid)} pesan)`;

			antreKeDev(
				[
					'Permintaan hapus memori',
					`Dari: ${samarkan(jid)}`,
					`Lingkup: ${rincian}`,
					...(data.alasan ? [`Alasan: ${data.alasan}`] : []),
					`ID: ${permintaan.id}`,
					'Balas kalau setuju atau tolak.',
				].join('\n'),
			);

			return {
				output: {
					id: permintaan.id,
					status: permintaan.status,
					lingkup: data.lingkup,
					catatan: 'Menunggu persetujuan pemilik bot. Belum ada yang dihapus.',
				},
			};
		},
	});
}

export function cekPermintaanTool(jid: string) {
	return defineTool({
		name: 'cek_permintaan',
		description:
			'Lihat status permintaan hapus memori milik user ini. Pakai kalau user bertanya apakah permintaannya sudah diproses.',
		input: v.object({
			id: v.optional(v.pipe(v.string(), v.maxLength(20))),
		}),
		async run({ data }) {
			if (data.id) {
				const p = ambilPermintaan(data.id);
				if (!p || p.jid !== jid) return { output: { ditemukan: false } };
				return {
					output: {
						ditemukan: true,
						id: p.id,
						status: p.status,
						lingkup: p.lingkup,
						dibuat: p.dibuat,
						diputus: p.diputus,
					},
				};
			}

			const semua = daftarPermintaan('semua', 20).filter((p) => p.jid === jid);
			return {
				output: {
					ditemukan: semua.length > 0,
					daftar: semua.map((p) => ({
						id: p.id,
						status: p.status,
						lingkup: p.lingkup,
						dibuat: p.dibuat,
					})),
				},
			};
		},
	});
}

// ---------------------------------------------------------------------------
// Untuk dev (hanya dipasang kalau pengirim adalah nomor dev)
// ---------------------------------------------------------------------------

export function daftarPermintaanTool() {
	return defineTool({
		name: 'daftar_permintaan',
		description:
			'Tampilkan permintaan hapus memori dari user. Pakai saat pemilik bot ingin melihat permintaan yang menunggu atau riwayatnya.',
		input: v.object({
			status: v.optional(v.picklist(['menunggu', 'disetujui', 'ditolak', 'kedaluwarsa', 'semua'])),
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(50))),
		}),
		async run({ data }) {
			const daftar = daftarPermintaan(data.status ?? 'menunggu', data.batas ?? 10);
			return {
				output: {
					jumlah: daftar.length,
					daftar: daftar.map((p) => ({
						id: p.id,
						pengguna: samarkan(p.jid),
						lingkup: p.lingkup,
						alasan: p.alasan,
						status: p.status,
						dibuat: p.dibuat,
					})),
				},
			};
		},
	});
}

export function putuskanPermintaanTool(oleh: string) {
	return defineTool({
		name: 'putuskan_permintaan',
		description:
			'Setujui atau tolak satu permintaan hapus memori. Ini satu-satunya jalur yang benar-benar menghapus data user. Pakai hanya atas perintah tegas pemilik bot. Kalau tidak jelas permintaan mana yang dimaksud, pakai daftar_permintaan dulu atau tanya.',
		input: v.object({
			id: v.pipe(v.string(), v.minLength(3), v.maxLength(20)),
			keputusan: v.picklist(['setuju', 'tolak']),
		}),
		async run({ data }) {
			const permintaan = ambilPermintaan(data.id);
			if (!permintaan) {
				return { output: { ditemukan: false, pesan: 'ID permintaan tidak ada.' } };
			}
			if (permintaan.status !== 'menunggu') {
				return {
					output: {
						ditemukan: true,
						status: permintaan.status,
						pesan: 'Permintaan ini sudah diputuskan sebelumnya; tidak ada yang diubah.',
					},
				};
			}

			if (data.keputusan === 'tolak') {
				putuskanPermintaan(permintaan.id, 'ditolak', oleh);
				return { output: { ditemukan: true, status: 'ditolak', id: permintaan.id } };
			}

			const terhapus = terapkanPenghapusan(permintaan);
			putuskanPermintaan(permintaan.id, 'disetujui', oleh);

			return {
				output: {
					ditemukan: true,
					status: 'disetujui',
					id: permintaan.id,
					pengguna: samarkan(permintaan.jid),
					fakta_terhapus: terhapus.fakta,
					arsip_terhapus: terhapus.arsip,
				},
			};
		},
	});
}

export function lihatGalatTool() {
	return defineTool({
		name: 'lihat_galat',
		description:
			'Tampilkan galat terbaru yang tercatat di server. Pakai saat pemilik bot menanyakan error atau ingin memeriksa kesehatan sistem.',
		input: v.object({
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(50))),
			jam: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(720))),
		}),
		async run({ data }) {
			const daftar = daftarGalat(data.batas ?? 10, data.jam ?? 24);
			return {
				output: {
					jumlah: daftar.length,
					daftar: daftar.map((g) => ({
						waktu: g.waktu,
						sumber: g.sumber,
						pesan: g.pesan,
						ulangan: g.ulangan,
						chat: g.jid ? samarkan(g.jid) : undefined,
					})),
				},
			};
		},
	});
}

export function kirimKeDevTool() {
	return defineTool({
		name: 'kirim_ke_dev',
		description:
			'Kirim satu pesan ke antrean notifikasi pemilik bot. Pakai kalau ada hal yang perlu diketahui pemilik bot tetapi tidak perlu dijawab di sini.',
		input: v.object({
			pesan: v.pipe(v.string(), v.minLength(1), v.maxLength(2000)),
		}),
		async run({ data }) {
			if (!jidDev()) {
				return { output: { terkirim: false, alasan: 'WA_DEV_NUMBER belum diisi di server.' } };
			}
			antreKeDev(data.pesan);
			return { output: { terkirim: true, catatan: 'Masuk antrean; dikirim saat koneksi siap.' } };
		},
	});
}

// Dipakai agent untuk membaca fakta yang perlu ditampilkan ke model.
export function ringkasFakta(jid: string): string {
	return bacaFakta(jid)
		.map((f) => `- ${f.kunci}: ${f.nilai}`)
		.join('\n');
}


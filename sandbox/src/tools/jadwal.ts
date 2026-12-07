import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import {
	MAKS_TUGAS_AKTIF,
	ambilTugas,
	batalkanTugas,
	buatTugas,
	daftarTugas,
	hitungTugasAktif,
	type UlangTugas,
} from '../memori.ts';
import { formatWib, parseWaktuLokal, sekarangWib } from '../waktu.ts';

// Tool pengingat terjadwal. Kode hanya menyimpan waktu + instruksi apa adanya;
// model yang menghitung tanggal dari "waktu sekarang" dan memutuskan ulang.
// Pengirimannya dilakukan src/jadwal.ts lewat antrean WhatsApp biasa.

const AKTIF = new Set(['menunggu', 'diproses']);

function majukan(waktu: Date, ulang: UlangTugas): Date {
	const d = new Date(waktu);
	const langkah = ulang === 'mingguan' ? 7 : 1;
	while (d.getTime() <= Date.now()) d.setUTCDate(d.getUTCDate() + langkah);
	return d;
}

export function jadwalkanTool(jid: string) {
	return defineTool({
		name: 'jadwalkan',
		description:
			'Buat pengingat terjadwal untuk user ini. WAJIB dipakai saat user minta diingatkan pada jam atau tanggal tertentu ("jam 7 ingatkan kasih makan kucing", "besok pagi ingatkan telepon ibu"), atau minta pengingat berulang ("setiap hari jam 8", "tiap Senin"). Jangan pernah bilang tidak bisa membuat jadwal: tool ini yang melakukannya. Waktu memakai WIB (Asia/Jakarta). Paling aman: "YYYY-MM-DD HH:mm" yang kamu hitung sendiri dari waktu sekarang di instruksi. "HH:mm" saja juga diterima (dipakai hari ini kalau belum lewat, besok kalau sudah). Jangan mengirim kata seperti "besok pagi" — hitung tanggalnya. Ulang: "sekali", "harian", atau "mingguan". Setelah tool berhasil, konfirmasi ke user dengan bahasa manusia: sebut waktunya dan isi pengingatnya, serta ID-nya kalau user mau membatalkan nanti. Kalau tool menolak, baca alasannya dan perbaiki argumennya sekali; jangan mengulang berkali-kali.',
		input: v.object({
			waktu: v.pipe(v.string(), v.minLength(3), v.maxLength(40)),
			instruksi: v.pipe(v.string(), v.minLength(1), v.maxLength(800)),
			ulang: v.optional(v.picklist(['sekali', 'harian', 'mingguan'])),
		}),
		async run({ data }) {
			const ulang: UlangTugas = data.ulang ?? 'sekali';
			let waktu = parseWaktuLokal(data.waktu);

			if (!waktu) {
				return {
					output: {
						tersimpan: false,
						alasan:
							'Waktu tidak dikenali. Kirim "YYYY-MM-DD HH:mm" (WIB) atau "HH:mm" saja; jangan kirim kata seperti "besok pagi".',
						waktu_sekarang: sekarangWib(),
					},
				};
			}

			let disesuaikan = false;
			if (waktu.getTime() <= Date.now() + 5_000) {
				if (ulang === 'sekali') {
					return {
						output: {
							tersimpan: false,
							alasan:
								'Waktu yang diminta sudah lewat. Untuk pengingat sekali, pakai waktu di masa depan.',
							waktu_sekarang: sekarangWib(),
						},
					};
				}
				waktu = majukan(waktu, ulang);
				disesuaikan = true;
			}

			if (hitungTugasAktif(jid) >= MAKS_TUGAS_AKTIF) {
				return {
					output: {
						tersimpan: false,
						alasan: `Batas ${MAKS_TUGAS_AKTIF} pengingat aktif sudah tercapai. Batalkan salah satu dulu.`,
					},
				};
			}

			const tugas = buatTugas(jid, waktu.toISOString(), data.instruksi, ulang);
			console.log(
				`[jadwal] pengingat ${tugas.id} dibuat untuk ${formatWib(tugas.waktu)} (${tugas.ulang}): ${tugas.instruksi.slice(0, 80)}`,
			);
			return {
				output: {
					tersimpan: true,
					id: tugas.id,
					waktu_lokal: formatWib(tugas.waktu),
					waktu_iso: tugas.waktu,
					ulang: tugas.ulang,
					instruksi: tugas.instruksi,
					...(disesuaikan
						? { disesuaikan: 'Waktu yang diminta sudah lewat, jadi dijadwalkan ke periode berikutnya.' }
						: {}),
					catatan: 'Pengingat akan dikirim ke chat ini pada waktu tersebut.',
				},
			};
		},
	});
}

export function daftarJadwalTool(jid: string) {
	return defineTool({
		name: 'daftar_jadwal',
		description:
			'Tampilkan pengingat aktif milik user ini (yang belum dikirim atau yang berulang). Pakai saat user bertanya jadwal atau pengingat apa saja yang tersimpan, atau sebelum membatalkan supaya ID-nya benar.',
		input: v.object({}),
		async run() {
			const aktif = daftarTugas(jid, 50).filter((t) => AKTIF.has(t.status));
			return {
				output: {
					jumlah: aktif.length,
					jadwal: aktif.map((t) => ({
						id: t.id,
						waktu_lokal: formatWib(t.waktu),
						instruksi: t.instruksi,
						ulang: t.ulang,
						status: t.status,
					})),
				},
			};
		},
	});
}

export function batalJadwalTool(jid: string) {
	return defineTool({
		name: 'batal_jadwal',
		description:
			'Batalkan satu pengingat milik user ini berdasarkan ID (misalnya T-1A2B). Pakai hanya kalau user minta membatalkan pengingat. Kalau ID tidak disebut, panggil daftar_jadwal dulu atau tanya. Pengingat yang sudah terkirim tidak bisa dibatalkan.',
		input: v.object({
			id: v.pipe(v.string(), v.minLength(3), v.maxLength(20)),
		}),
		async run({ data }) {
			const kode = String(data?.id ?? '').trim().toUpperCase();
			if (!kode) {
				return { output: { ditemukan: false, pesan: 'ID pengingat kosong.' } };
			}
			const ada = ambilTugas(kode);
			if (!ada || ada.jid !== jid) {
				return { output: { ditemukan: false, pesan: 'ID pengingat tidak ada di daftar user ini.' } };
			}
			if (ada.status === 'selesai' || ada.status === 'gagal' || ada.status === 'dibatalkan') {
				return {
					output: {
						ditemukan: true,
						dibatalkan: false,
						status: ada.status,
						pesan: 'Pengingat ini sudah tidak aktif; tidak ada yang diubah.',
					},
				};
			}

			const hasil = batalkanTugas(jid, kode);
			return {
				output: {
					ditemukan: true,
					dibatalkan: hasil?.status === 'dibatalkan',
					id: ada.id,
					waktu_lokal: formatWib(ada.waktu),
					instruksi: ada.instruksi,
				},
			};
		},
	});
}
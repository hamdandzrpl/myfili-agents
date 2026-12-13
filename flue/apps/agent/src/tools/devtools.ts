import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import { devJid } from '../notifikasi.ts';
import { ringkasPemakaian } from '../memori.ts';
import { samarkan } from '../log.ts';
import { diagnosa, statusSistem } from '../devtools/status.ts';
import { AksiError, batalkanRestart, matikanServer, restartServer, statusBoot } from '../devtools/aksi.ts';
import { BerkasError, hapusBersih, pratinjauBersih } from '../devtools/berkas.ts';
import { LajuError } from '../laju.ts';
import { FRASA_RESET, ResetError, rencanaReset, siapkanReset } from '../backup/reset.ts';
import { daftarJob, jalankanJobSekarang } from '../jadwal.ts';
import { jalankanJobBackup, type JenisJobBackup } from '../backup/jadwal.ts';
import { jalankanSheetsSekarang, jalankanXlsxSekarang } from '../buku/sheets/jadwal.ts';
import { jalankanJenisJadwalSekarang } from '../buku/jadwal.ts';
import { periksaSekarang as periksaMasaAktifSekarang } from '../masa-aktif/kelola.ts';

// Tool devtools. Semua hanya untuk nomor dev, dan gerbang yang sama diulang di
// dalam `run` (tool hanya dipasang untuk admin, tapi jangan bergantung pada itu).
// Kode tidak menyusun kalimat: model membaca keluaran dan menjelaskannya.

function bukanDev() {
	return { output: { ok: false, kode: 'tidak_berhak', alasan: 'Hanya nomor dev yang boleh memakai tool ini.' } };
}

function galat(error: unknown, kodeBawaan: string) {
	if (
		error instanceof AksiError ||
		error instanceof ResetError ||
		error instanceof BerkasError ||
		error instanceof LajuError
	) {
		return { output: { ok: false, kode: error.kode, alasan: error.message } };
	}
	return {
		output: { ok: false, kode: kodeBawaan, alasan: error instanceof Error ? error.message : String(error) },
	};
}

export function statusSistemTool(jid: string) {
	return defineTool({
		name: 'status_sistem',
		description:
			'Tampilkan kondisi server: uptime, RAM, ukuran dan jumlah baris tiap database, status WhatsApp, job terakhir, waktu build, sisa disk. Pakai saat dev bertanya "server sehat?" atau sebelum tindakan berisiko. Angka apa adanya, jangan dikarang.',
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev();
			return { output: { ok: true, ...statusSistem() } };
		},
	});
}

export function diagnosaTool(jid: string) {
	return defineTool({
		name: 'diagnosa',
		description:
			'Periksa kesehatan sistem: quick_check tiap database, antrean pesan keluar yang menumpuk, galat 24 jam, ada tidaknya auth_state, dan daftar NAMA env yang terisi (nilainya tidak pernah ditampilkan). Pakai saat ada gejala aneh atau sebelum melapor bug.',
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev();
			return { output: { ok: true, ...diagnosa() } };
		},
	});
}

export function rencanaResetTool(jid: string) {
	return defineTool({
		name: 'rencana_reset',
		description:
			'Langkah 1 reset total. Tampilkan apa yang akan hilang (jumlah usaha, jurnal, arsip, profil, ukuran data) lalu beri kode 6 angka berlaku 10 menit. Belum menghapus apa pun. Jangan sebut frasa konfirmasi pada langkah ini.',
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev();
			try {
				const hasil = rencanaReset(jid);
				return {
					output: {
						ok: true,
						kode: hasil.kode,
						kedaluwarsa: hasil.kedaluwarsa,
						akan_hilang: hasil.akan_hilang,
						catatan:
							'Belum ada data yang dihapus. auth_state (kredensial WhatsApp) tidak pernah ikut dihapus.',
					},
				};
			} catch (error) {
				return galat(error, 'reset_gagal');
			}
		},
	});
}

export function resetDataTool(jid: string) {
	return defineTool({
		name: 'reset_data',
		description:
			'Langkah 2 reset total. Butuh kode dari rencana_reset DAN frasa konfirmasi yang diminta dev sendiri. Sistem membuat backup lengkap lebih dulu; kalau backup gagal, reset batal. Data tidak langsung hilang: dipindah ke folder sampah saat server restart. Maksimal 1x per 24 jam.',
		input: v.object({
			kode: v.pipe(v.string(), v.minLength(6), v.maxLength(6)),
			frasa: v.pipe(v.string(), v.minLength(1), v.maxLength(60)),
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev();
			try {
				const hasil = siapkanReset({
					kode: data.kode,
					jid,
					frasa: data.frasa,
					wajibFrasa: true,
					oleh: jid,
				});
				return {
					output: {
						ok: true,
						stamp: hasil.stamp,
						backup: hasil.paket,
						ukuran_backup: hasil.ukuran,
						catatan: hasil.catatan,
					},
				};
			} catch (error) {
				return galat(error, 'reset_gagal');
			}
		},
	});
}

export function restartServerTool(jid: string) {
	return defineTool({
		name: 'restart_server',
		description:
			'Jadwalkan restart server 30-300 detik lagi (default 60). Alasan wajib. Dev menerima pesan hitung mundur dan bisa membatalkan dengan batal_restart. Kalau server sedang boot loop, tool ini ditolak.',
		input: v.object({
			tunda_detik: v.optional(v.pipe(v.number(), v.integer(), v.minValue(30), v.maxValue(300))),
			alasan: v.pipe(v.string(), v.minLength(3), v.maxLength(200)),
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev();
			try {
				const hasil = restartServer(data.tunda_detik ?? 60, data.alasan);
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galat(error, 'restart_gagal');
			}
		},
	});
}

export function batalRestartTool(jid: string) {
	return defineTool({
		name: 'batal_restart',
		description: 'Batalkan hitung mundur restart yang sedang berjalan. Pakai kalau dev berubah pikiran.',
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev();
			const hasil = batalkanRestart();
			return { output: { ok: true, ...hasil, boot: statusBoot() } };
		},
	});
}

export function matikanServerTool(jid: string) {
	return defineTool({
		name: 'matikan_server',
		description:
			'Matikan server. Boot berikutnya tidak menyalakan channel sampai data/ctl/mati.json dihapus lewat File Manager. Alasan wajib. Ditolak kalau boot loop terdeteksi.',
		input: v.object({
			alasan: v.pipe(v.string(), v.minLength(3), v.maxLength(200)),
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev();
			try {
				const hasil = matikanServer(data.alasan);
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galat(error, 'matikan_gagal');
			}
		},
	});
}

export function jalanJobTool(jid: string) {
	return defineTool({
		name: 'jalan_job',
		description:
			'Jalankan satu job jadwal sekarang, tanpa menunggu jamnya. Nama job: lihat daftar_job di hasil. Job pembukuan berawalan "buku-", job backup berawalan "backup-" atau "rawat-backup", sinkron Google Sheets: "sheets-sinkron", kirim salinan pembukuan .xlsx ke WhatsApp pemilik: "sheets-xlsx", pengingat masa aktif hosting: "masa-aktif". Pakai saat dev minta memicu rekap/backup/sinkron/pengingat segera.',
		input: v.object({
			nama: v.pipe(v.string(), v.minLength(3), v.maxLength(40)),
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev();
			const nama = data.nama.trim();

			if (nama.startsWith('buku-')) {
				const ok = await jalankanJenisJadwalSekarang(nama);
				return { output: { ok, nama, dijalankan: ok, alasan: ok ? undefined : 'jenis tidak ada atau pembukuan mati' } };
			}
			if (nama.startsWith('backup-') || nama === 'rawat-backup') {
				const hasil = await jalankanJobBackup(nama as JenisJobBackup);
				return { output: { ok: hasil.dijalankan, ...hasil } };
			}
			if (nama === 'sheets-sinkron') {
				const hasil = await jalankanSheetsSekarang();
				return {
					output: {
						ok: hasil.jalan,
						nama,
						alasan: hasil.alasan,
						hasil: hasil.hasil?.map((h) => ({
							usaha_id: h.usaha_id,
							ok: h.ok,
							kode: h.kode ?? null,
							url: h.url ?? null,
							baris_data: h.baris_data ?? null,
						})),
					},
				};
			}
			if (nama === 'sheets-xlsx') {
				const hasil = await jalankanXlsxSekarang();
				return {
					output: {
						ok: hasil.jalan,
						nama,
						alasan: hasil.alasan,
						hasil: hasil.hasil?.map((h) => ({
							usaha_id: h.usaha_id,
							ok: h.ok,
							dilewati: h.dilewati ?? false,
							alasan: h.alasan ?? null,
							nama_berkas: h.nama ?? null,
							ukuran: h.ukuran ?? null,
						})),
					},
				};
			}
			if (nama === 'masa-aktif') {
				const hasil = await periksaMasaAktifSekarang();
				return {
					output: {
						ok: hasil.jalan,
						nama,
						alasan: hasil.alasan ?? null,
						sisa_hari: hasil.sisa_hari ?? null,
						terkirim_ke: hasil.terkirim ?? 0,
						dari_salinan_terakhir: hasil.dari_cadangan ?? false,
						pesan: hasil.teks ?? null,
					},
				};
			}
			const ok = await jalankanJobSekarang(nama);
			return { output: { ok, nama, dijalankan: ok, daftar: daftarJob() } };
		},
	});
}

export function pemakaianTokenTool(jid: string) {
	return defineTool({
		name: 'pemakaian_token',
		description:
			'Tampilkan pemakaian token model beberapa hari terakhir: jumlah balasan, token masuk/keluar, token yang terbaca dari cache, rata-rata token masuk per balasan, dan nomor yang paling banyak memakai. Pakai saat pemilik bot menanyakan biaya atau mau menghemat. Angka apa adanya dari catatan; jangan mengarang.',
		input: v.object({
			hari: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(90))),
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev();
			const hasil = ringkasPemakaian(data.hari ?? 7);
			return {
				output: {
					ok: true,
					hari: hasil.hari,
					balasan: hasil.balasan,
					input: hasil.input,
					output: hasil.output,
					cache_read: hasil.cache_read,
					cache_write: hasil.cache_write,
					total: hasil.total,
					rata_input_per_balasan: hasil.rata_input,
					per_nomor: hasil.per_jid.map((p) => ({
						nomor: p.jid === 'internal' ? 'internal' : samarkan(p.jid),
						balasan: p.balasan,
						input: p.input,
						total: p.total,
					})),
				},
			};
		},
	});
}

export function bersihkanBerkasTool(jid: string) {
	return defineTool({
		name: 'bersihkan_berkas',
		description:
			'Bersihkan berkas kiriman user (data/masuk) dan hasil ekspor (data/ekspor) yang lebih tua dari N hari. Panggilan pertama hanya pratinjau dan memberi kode; panggilan kedua dengan kode yang sama menghapus. Tanpa kode, tidak ada yang dihapus.',
		input: v.object({
			hari: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(3650)),
			kode: v.optional(v.pipe(v.string(), v.minLength(6), v.maxLength(6))),
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev();
			try {
				if (!data.kode) {
					const hasil = pratinjauBersih(data.hari);
					return {
						output: {
							ok: true,
							tahap: 'pratinjau',
							hari: hasil.hari,
							jumlah: hasil.berkas.length,
							total_byte: hasil.total_byte,
							berkas: hasil.berkas.slice(0, 50).map((b) => b.relatif),
							kode: hasil.kode,
							kedaluwarsa: hasil.kedaluwarsa,
							catatan: 'Belum ada yang dihapus. Panggil lagi dengan kode ini untuk menghapus.',
						},
					};
				}
				const hasil = hapusBersih(data.kode);
				return { output: { ok: true, tahap: 'hapus', ...hasil } };
			} catch (error) {
				return galat(error, 'bersih_gagal');
			}
		},
	});
}

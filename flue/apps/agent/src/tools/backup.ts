import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import { basename, resolve } from 'node:path';
import { devJid } from '../notifikasi.ts';
import { buatPaket, daftarPaket, ukuranTeks, type ModePaket } from '../backup/paket.ts';
import { PulihError, rencanaPulihkan, terapkanPulihkan } from '../backup/pulihkan.ts';
import { jamPaketBackup, simpanRingkasBackup } from '../backup/jadwal.ts';
import { bacaSidik, paksaJam } from '../backup/sidik.ts';
import { cocokkanPaket } from '../backup/cocokkan.ts';
import { backupAktif } from '../backup/tujuan.ts';
import { antrePaketBackupWa } from '../backup/kirim-wa.ts';
import { catatBackup, daftarBackupTercatat, daftarGagalPermanen } from '../memori.ts';
import { catatLaju } from '../laju.ts';

// Tool backup/pemulihan. Hanya dipasang untuk nomor dev (lihat agent.ts) dan
// gerbang yang sama diulang di dalam `run`, sama seperti tool admin lain.
//
// Kode hanya menjalankan perintah; model yang memilih kapan memakainya dan
// menjelaskan hasilnya. Pemulihan sengaja dua langkah: rencana + kode, lalu
// terapkan; data baru benar-benar ditukar saat boot berikutnya.

function bukanDev(jid: string) {
	return { output: { ok: false, kode: 'tidak_berhak', alasan: 'Hanya nomor dev yang boleh memakai tool ini.' } };
}

function galatPulih(error: unknown) {
	if (error instanceof PulihError) {
		return { output: { ok: false, kode: error.kode, alasan: error.message } };
	}
	if (error instanceof Error && error.name === 'LajuError') {
		return { output: { ok: false, kode: 'batas_laju', alasan: error.message } };
	}
	throw error;
}

const MODE = v.picklist(['ringkas', 'lengkap', 'folder']);

export function backupPaketTool(jid: string) {
	return defineTool({
		name: 'backup_paket',
		description:
			'Buat paket backup seluruh aplikasi sekarang dan kembalikan lokasinya di server. Mode ringkas = 3 database saja (dikirim juga ke WhatsApp Anda kalau BACKUP_PASSPHRASE diisi); lengkap = ikut kredensial WhatsApp (butuh BACKUP_PASSPHRASE, TIDAK pernah dikirim ke chat); folder = berkas terpisah tanpa enkripsi. Pakai saat dev minta backup segera atau sebelum tindakan berisiko.',
		input: v.object({
			mode: v.optional(MODE),
			media: v.optional(v.boolean()),
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev(jid);
			if (!backupAktif()) {
				return {
					output: {
						ok: false,
						kode: 'backup_mati',
						alasan: 'Backup dimatikan. Nyalakan BACKUP_ENABLED dulu di .env lalu restart.',
					},
				};
			}
			try {
				catatLaju('backup');
				const hasil = buatPaket({ mode: (data.mode ?? 'ringkas') as ModePaket, media: data.media });
				// Paket dibuat lokal. Berkas ke WhatsApp hanya untuk mode ringkas,
				// hanya kalau BACKUP_PASSPHRASE ada, dan hanya lewat periksaPaketBackup
				// (lihat src/backup/kirim-wa.ts). Kegagalan kirim bukan kegagalan backup.
				const kirim = hasil.mode === 'ringkas' ? antrePaketBackupWa(hasil.jalur) : undefined;
				// Catat 'antre' supaya job `backup-kirim` tidak mengirim paket yang
				// sama sekali lagi. Hanya kalau benar-benar masuk antrean: kegagalan
				// kirim tidak boleh tampak seperti sudah terkirim.
				if (kirim?.ok) catatBackup(kirim.nama, 'antre');
				return {
					output: {
						ok: true,
						mode: hasil.mode,
						berkas: `data/backup/${basename(hasil.jalur)}`,
						ukuran: hasil.ukuran,
						ukuran_teks: ukuranTeks(hasil.ukuran),
						terverifikasi: hasil.terverifikasi,
						ringkas_db: hasil.manifest.ringkas_db,
						...(kirim
							? kirim.ok
								? { dikirim_ke_wa: true, catatan: 'Paket masuk antrean WhatsApp dan dikirim ke nomor dev.' }
								: { dikirim_ke_wa: false, alasan_tidak_dikirim: kirim.alasan }
							: {}),
					},
				};
			} catch (error) {
				if (error instanceof Error && error.name === 'LajuError') {
					return { output: { ok: false, kode: 'batas_laju', alasan: error.message } };
				}
				return {
					output: {
						ok: false,
						kode: 'backup_gagal',
						alasan: error instanceof Error ? error.message : String(error),
					},
				};
			}
		},
	});
}

export function cocokkanPaketTool(jid: string) {
	return defineTool({
		name: 'cocokkan_paket',
		description:
			'Bandingkan isi satu paket backup (nama berkas dari daftar_backup) dengan data usaha di server SEKARANG: jumlah baris per tabel dan selisihnya, plus apakah isi paket identik dengan data saat ini. Hanya membaca, tidak mengubah apa pun. Pakai kalau dev bertanya "paket ini masih sama dengan data sekarang atau sudah basi".',
		input: v.object({
			berkas: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev(jid);
			const hasil = cocokkanPaket(basename(data.berkas));
			return { output: hasil };
		},
	});
}

// Stempel nama paket: `YYYYMMDD-HHMMSS` dalam WIB (lihat stempel() di
// backup/paket.ts). Dikembalikan sebagai epoch ms supaya bisa dihitung umurnya.
function waktuPaketMs(stempel: string): number | null {
	const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(stempel);
	if (!m) return null;
	const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+07:00`);
	return Number.isFinite(ms) ? ms : null;
}

export function daftarBackupTool(jid: string) {
	return defineTool({
		name: 'daftar_backup',
		description:
			'Lihat paket backup yang ada di server: nama, mode, ukuran, waktu, plus ringkasan "terakhir kapan dibuat" dan mana yang belum terkirim ke WhatsApp. Pakai saat dev bertanya "backup terakhir kapan" atau ingin memilih paket untuk dipulihkan. Tidak membaca isi paket.',
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev(jid);
			const semua = daftarPaket();
			const daftar = semua.map((p) => ({
				nama: p.nama,
				mode: p.mode,
				ukuran: p.ukuran,
				waktu: p.waktu,
				rusak: p.rusak,
			}));
			// Berkas yang berhenti terkirim tetap punya jejak; sebutkan di sini
			// supaya dev tidak menebak kenapa sebuah paket tidak pernah sampai.
			// Dibaca dengan penjagaan: daftar paket tetap harus bisa dilihat
			// walau tabel outbox tidak terbaca (mis. DB memori rusak).
			let gagal: Array<{ nama: string | null; percobaan: number; alasan: string | null; waktu: string }> = [];
			try {
				gagal = daftarGagalPermanen(20, 'backup').map((g) => ({
					nama: g.nama,
					percobaan: g.percobaan,
					alasan: g.galat_terakhir,
					waktu: g.dibuat,
				}));
			} catch (error) {
				console.warn('[backup] daftar berkas gagal terbaca:', error instanceof Error ? error.message : String(error));
			}

			// Ringkasan untuk menjawab "terakhir kapan" tanpa menebak. Status kirim
			// dibaca dengan penjagaan yang sama: kalau tabel tidak terbaca, daftar
			// paket tetap tampil.
			const ringkas = semua.filter((p) => p.mode === 'ringkas' && !p.rusak);
			const terbaru = ringkas[0];
			const waktuTerbaru = terbaru ? waktuPaketMs(terbaru.waktu) : null;
			const umurJam =
				waktuTerbaru === null ? null : Math.round(((Date.now() - waktuTerbaru) / 3_600_000) * 10) / 10;

			let belumTerkirim: string[] = [];
			try {
				belumTerkirim = daftarBackupTercatat()
					.filter((b) => b.status === 'antre' || b.status === 'gagal')
					.map((b) => b.nama)
					.filter((nama) => ringkas.some((p) => p.nama === nama));
			} catch (error) {
				console.warn(
					'[backup] status kirim tidak terbaca:',
					error instanceof Error ? error.message : String(error),
				);
			}

			const jam = jamPaketBackup();
			const paksa = paksaJam();
			const jadwal =
				`tiap ${jam} jam (dicek), dibuat hanya kalau data berubah; ` +
				`paket dibuat ulang tiap ${paksa} jam walau tidak berubah`;

			return {
				output: {
					ok: true,
					jumlah: daftar.length,
					paket: daftar,
					gagal_kirim: gagal,
					ringkas: {
						terakhir_dibuat: terbaru?.nama ?? null,
						umur_jam: umurJam,
						jumlah_ringkas: ringkas.length,
						belum_terkirim: belumTerkirim,
						jadwal,
						retensi_ringkas: simpanRingkasBackup(),
					},
				},
			};
		},
	});
}

export function rencanaPulihkanTool(jid: string) {
	return defineTool({
		name: 'rencana_pulihkan',
		description:
			'Langkah 1 pemulihan. Periksa satu paket backup (nama berkas dari daftar_backup), tampilkan pratinjau jumlah baris backup vs sekarang, lalu beri kode 6 angka berlaku 10 menit. Belum mengubah data apa pun. Pakai hanya kalau dev jelas minta memulihkan data.',
		input: v.object({
			berkas: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev(jid);
			try {
				// Hanya nama berkas di data/backup: jangan biarkan model menunjuk
				// path sembarang.
				const nama = basename(data.berkas);
				const hasil = rencanaPulihkan(resolve('data', 'backup', nama), jid);
				return {
					output: {
						ok: true,
						kode: hasil.kode,
						kedaluwarsa: hasil.kedaluwarsa,
						mode: hasil.manifest?.mode,
						dengan_auth: hasil.manifest?.dengan_auth,
						pratinjau: hasil.pratinjau,
						catatan:
							'Belum ada data yang berubah. Kode hanya dipakai sekali dan berlaku 10 menit. Data baru benar-benar ditukar saat server restart.',
					},
				};
			} catch (error) {
				return galatPulih(error);
			}
		},
	});
}

export function terapkanPulihkanTool(jid: string) {
	return defineTool({
		name: 'terapkan_pulihkan',
		description:
			'Langkah 2 pemulihan. Pakai kode dari rencana_pulihkan untuk menyiapkan pemulihan. Data lama belum hilang: isi paket disalin ke tempat penampungan dan baru dipakai saat server restart. Sesudah ini minta dev me-restart server.',
		input: v.object({
			kode: v.pipe(v.string(), v.minLength(6), v.maxLength(6)),
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev(jid);
			try {
				catatLaju('pulihkan');
				const hasil = terapkanPulihkan(data.kode, jid);
				return {
					output: {
						ok: true,
						disiapkan: hasil.direktori,
						catatan:
							'Pemulihan disiapkan. Data sekarang belum berubah. Restart server untuk menukar data; kalau gagal, data lama dikembalikan utuh.',
					},
				};
			} catch (error) {
				return galatPulih(error);
			}
		},
	});
}

import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import { BukuError } from '../buku/db.ts';
import { konteksKeuangan, konteksPemilik } from '../buku/akun.ts';
import {
	SheetsError,
	bacaKredensial,
	emailServiceAccount,
	jedaMenitSheets,
	sheetsAktif,
} from '../buku/sheets/google.ts';
import {
	ringkasSinkron,
	sinkronSemua,
	sinkronUsaha,
	spreadsheetTersimpan,
	tautanSpreadsheet,
	terakhirSinkron,
} from '../buku/sheets/sinkron.ts';
import {
	adaRencanaPulihSheet,
	pratinjauPulihSheet,
	terapkanPulihSheet,
} from '../buku/sheets/pulihkan.ts';

// Tool Google Sheets: sinkron cermin, cek status, dan pemulihan dari sheet.
// Hanya untuk pemilik: sheet berisi seluruh buku usaha, dan pemulihan menukar
// database saat boot. Karyawan/akuntan tidak mendapatkannya.
//
// Kode hanya menjalankan perintah; model memilih kapan memakainya dan
// menjelaskan hasilnya. Tidak ada angka yang dihitung di sini.

function galat(error: unknown) {
	if (error instanceof BukuError) {
		return { output: { ok: false, kode: error.kode, alasan: error.message, ...(error.rincian ?? {}) } };
	}
	if (error instanceof SheetsError) {
		return { output: { ok: false, kode: error.kode, alasan: error.message, ...(error.rincian ?? {}) } };
	}
	throw error;
}

function bukanPemilik() {
	return {
		output: {
			ok: false,
			kode: 'tidak_berhak',
			alasan: 'Sinkron Google Sheets dan pemulihan hanya untuk pemilik buku.',
		},
	};
}

export function statusSheetsTool(jid: string) {
	return defineTool({
		name: 'status_sheets',
		description:
			'Tampilkan keadaan sinkron Google Sheets untuk buku ini: aktif atau tidak, tautan spreadsheet, waktu sinkron terakhir, dan apakah kredensial Google sudah terbaca. Pakai saat user bertanya "sheet saya sudah jalan belum", "data pembukuan saya di mana", atau sebelum menyuruh sinkron. Sampaikan field "teks" apa adanya; jangan mengarang tautan.',
		input: v.object({}),
		async run() {
			try {
				const pengguna = konteksKeuangan(jid);
				const usahaId = pengguna.usaha_id;
				const aktif = sheetsAktif();

				let kredensial: { ok: boolean; alasan?: string; email?: string } = { ok: false };
				if (aktif) {
					try {
						bacaKredensial();
						kredensial = { ok: true, email: emailServiceAccount() };
					} catch (error) {
						kredensial = {
							ok: false,
							alasan: error instanceof Error ? error.message : String(error),
						};
					}
				}

				const url = tautanSpreadsheet(usahaId);
				const terakhir = terakhirSinkron(usahaId);
				const baris = [
					`Sinkron Sheets: ${aktif ? 'menyala' : 'mati (BUKU_SHEETS=false)'}`,
					`Jeda sinkron otomatis: ${jedaMenitSheets() === 0 ? 'tidak otomatis' : `tiap ${jedaMenitSheets()} menit`}`,
					`Kredensial Google: ${kredensial.ok ? `terbaca (${kredensial.email})` : `belum siap — ${kredensial.alasan ?? '-'}`}`,
					`Spreadsheet: ${url ?? 'belum dibuat (jalankan sinkron_sheets)'}`,
					`Sinkron terakhir: ${terakhir ?? 'belum pernah'}`,
				];

				return {
					output: {
						ok: true,
						aktif,
						url: url ?? null,
						terakhir_sinkron: terakhir ?? null,
						jeda_menit: jedaMenitSheets(),
						kredensial,
						teks: baris.join('\n'),
					},
				};
			} catch (error) {
				return galat(error);
			}
		},
	});
}

export function sinkronSheetsTool(jid: string) {
	return defineTool({
		name: 'sinkron_sheets',
		description:
			'Kirim data pembukuan buku ini ke Google Sheets sekarang. Aman dipanggil berkali-kali: kalau isi data tidak berubah, tidak ada yang diunggah. Pakai saat user minta "sinkron sekarang", "simpan ke sheet", atau setelah mencatat transaksi penting. Sebutkan tautan spreadsheet dari hasil tool.',
		input: v.object({
			semua_buku: v.optional(
				v.pipe(v.boolean(), v.description('true = sinkron semua buku milik nomor ini, bukan hanya buku aktif.')),
			),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				if (!sheetsAktif()) {
					return {
						output: {
							ok: false,
							kode: 'mati',
							alasan: 'Sinkron Sheets dimatikan. Set BUKU_SHEETS=true di .env lalu restart server.',
						},
					};
				}

				if (data.semua_buku) {
					const hasil = await sinkronSemua({ paksa: true });
					return {
						output: {
							ok: hasil.every((h) => h.ok),
							jumlah: hasil.length,
							hasil: hasil.map((h) => ({
								usaha_id: h.usaha_id,
								ok: h.ok,
								kode: h.kode ?? null,
								url: h.url ?? null,
								baris_data: h.baris_data ?? null,
								teks: ringkasSinkron(h),
							})),
						},
					};
				}

				const hasil = await sinkronUsaha(pengguna.usaha_id, { paksa: true });
				return {
					output: {
						...hasil,
						teks: ringkasSinkron(hasil),
					},
				};
			} catch (error) {
				return galat(error);
			}
		},
	});
}

export function pratinjauPulihSheetsTool(jid: string) {
	return defineTool({
		name: 'pratinjau_pulih_sheets',
		description:
			'Langkah 1 pemulihan dari Google Sheets. Tampilkan isi sheet vs database sekarang: waktu sinkron terakhir, jumlah jurnal di sheet dan di server, serta peringatan kalau sheet LEBIH TUA. Belum mengubah data apa pun. Pakai hanya kalau pemilik benar-benar ingin memulihkan dari sheet.',
		input: v.object({}),
		async run() {
			try {
				const pengguna = konteksPemilik(jid);
				const hasil = await pratinjauPulihSheet(pengguna.usaha_id);
				if (!hasil.ok) return { output: hasil };
				return {
					output: {
						...hasil,
						catatan: hasil.lebih_tua
							? 'PERHATIAN: sheet lebih tua daripada data server. Pemulihan akan menolak kecuali diminta paksa.'
							: 'Sheet sama atau lebih baru daripada data server.',
					},
				};
			} catch (error) {
				return galat(error);
			}
		},
	});
}

export function pulihkanDariSheetsTool(jid: string) {
	return defineTool({
		name: 'pulihkan_dari_sheets',
		description:
			'Langkah 2 pemulihan dari Google Sheets. Bangun ulang database pembukuan dari isi sheet ke tempat penampungan, setelah itu minta pemilik me-restart server. Data sekarang TIDAK hilang: database lama disimpan sebagai pembukuan.sebelum-pulih-<waktu>.db saat boot. Ditolak kalau sheet lebih tua, kecuali paksa=true dan pemilik sudah menyetujuinya dengan sadar.',
		input: v.object({
			paksa: v.optional(
				v.pipe(
					v.boolean(),
					v.description(
						'true = tetap pulihkan walau sheet lebih tua dari data sekarang. Hanya setelah pemilik menyetujui dengan sadar bahwa data terbaru akan hilang.',
					),
				),
			),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				if (adaRencanaPulihSheet()) {
					return {
						output: {
							ok: false,
							kode: 'sudah_ada_rencana',
							alasan:
								'Sudah ada rencana pemulihan yang menunggu restart. Restart server dulu, atau batalkan dengan menghapus data/restore-sheets/rencana.json.',
						},
					};
				}

				const hasil = await terapkanPulihSheet(pengguna.usaha_id, { paksa: data.paksa === true });
				if (!hasil.ok) return { output: hasil };
				return {
					output: {
						...hasil,
						catatan:
							'Database baru sudah disiapkan dan sidiknya cocok. Belum ada data yang ditukar. Minta pemilik me-restart server; saat boot, database lama disimpan ke pembukuan.sebelum-pulih-<waktu>.db dan yang baru dipakai.',
					},
				};
			} catch (error) {
				return galat(error);
			}
		},
	});
}

// Ringkas untuk instruksi model: apakah fitur menyala dan di mana spreadsheetnya.
export function ringkasSheetsUntukInstruksi(jid: string): string | undefined {
	if (!sheetsAktif()) return undefined;
	try {
		const pengguna = konteksKeuangan(jid);
		const url = tautanSpreadsheet(pengguna.usaha_id);
		const terakhir = terakhirSinkron(pengguna.usaha_id);
		return [
			'GOOGLE SHEETS',
			`Data pembukuan buku ini dicerminkan ke Google Sheets${url ? `: ${url}` : ' (belum dibuat; panggil sinkron_sheets sekali)'}.`,
			`Sinkron terakhir: ${terakhir ?? 'belum pernah'}. Sinkron berjalan otomatis ${
				jedaMenitSheets() === 0 ? 'hanya lewat tool' : `tiap ${jedaMenitSheets()} menit`
			}.`,
			'Kalau pemilik bertanya di mana datanya: berikan tautan di atas apa adanya, jangan mengarang.',
			'Sheet adalah SALINAN, bukan tempat menulis. Pencatatan tetap lewat tool pembukuan biasa.',
		].join('\n');
	} catch {
		return undefined;
	}
}

export function spreadsheetIdUntuk(jid: string): string | undefined {
	try {
		return spreadsheetTersimpan(konteksKeuangan(jid).usaha_id);
	} catch {
		return undefined;
	}
}

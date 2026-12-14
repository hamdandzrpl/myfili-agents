import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import { BukuError } from '../buku/db.ts';
import { konteksKeuangan, konteksPemilik } from '../buku/akun.ts';
import {
	SheetsError,
	bacaKredensial,
	emailServiceAccount,
	folderIdSheets,
	idSheetsDipaksa,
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
	bukuDiSpreadsheet,
} from '../buku/sheets/sinkron.ts';
import {
	adaRencanaPulihSheet,
	pratinjauPulihSheet,
	terapkanPulihSheet,
} from '../buku/sheets/pulihkan.ts';
import { arsipkanYatim, bangunUlangDaftar, lupakanSpreadsheet, periksaSheets, pulihkanYatim } from '../buku/sheets/rapikan.ts';
import { tabData, tabStatus } from '../buku/sheets/tab.ts';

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
				// Tujuan spreadsheet: pemilik menyiapkan sendiri (BUKU_SHEETS_ID)
				// atau bot membuat baru di folder pemilik (BUKU_SHEETS_FOLDER_ID).
				// Keduanya kosong = bot mencoba membuat di Drive robot, yang untuk
				// service account biasa pasti ditolak (tidak punya kuota).
				const idPemilik = idSheetsDipaksa();
				const folder = folderIdSheets();
				const tujuan = idPemilik
					? `spreadsheet milik Anda (BUKU_SHEETS_ID)`
					: folder
						? `folder Drive Anda (BUKU_SHEETS_FOLDER_ID)`
						: 'Drive akun robot — biasanya DITOLAK Google; isi BUKU_SHEETS_ID';

				// Satu spreadsheet boleh memuat beberapa buku. Tab milik buku ini
				// disebut namanya supaya pemilik tahu baris mana yang ia lihat.
				const tab = `${tabData(usahaId)}, ${tabStatus(usahaId)}`;

				const baris = [
					`Sinkron Sheets: ${aktif ? 'menyala' : 'mati (BUKU_SHEETS=false)'}`,
					`Jeda sinkron otomatis: ${jedaMenitSheets() === 0 ? 'tidak otomatis' : `tiap ${jedaMenitSheets()} menit`}`,
					`Kredensial Google: ${kredensial.ok ? `terbaca (${kredensial.email})` : `belum siap — ${kredensial.alasan ?? '-'}`}`,
					`Tujuan spreadsheet: ${tujuan}`,
					`Spreadsheet: ${url ?? 'belum ada (jalankan sinkron_sheets)'}`,
					`Tab buku ini: ${tab} (tab Daftar memuat semua buku di spreadsheet)`,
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
						tab_buku: { data: tabData(usahaId), status: tabStatus(usahaId) },
						tujuan_spreadsheet: {
							id_pemilik: idPemilik ?? null,
							folder_id: folder ?? null,
							catatan: tujuan,
						},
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

				const hasil = await terapkanPulihSheet(await bukuDiSpreadsheet(pengguna.usaha_id), {
					paksa: data.paksa === true,
				});
				if (!hasil.ok) return { output: hasil };
				const jumlahBuku = hasil.usaha_ids?.length ?? 1;
				const catatanBuku =
					jumlahBuku > 1
						? ` Spreadsheet ini memuat ${jumlahBuku} buku (${hasil.usaha_ids?.join(', ')}), semuanya ikut dipulihkan.`
						: '';
				const catatanDibuang =
					hasil.dibuang && hasil.dibuang.length > 0
						? ` Sebanyak ${hasil.dibuang.reduce((n, d) => n + d.jumlah, 0)} baris sisa cermin lama ` +
							`(${hasil.dibuang.map((d) => `${d.tabel}: ${d.jumlah}`).join(', ')}) dibuang karena induknya ` +
							'tidak ada di sheet — baris itu bukan milik buku ini.'
						: '';
				const catatanDilewati =
					hasil.dilewati && hasil.dilewati.length > 0
						? ` Buku ${hasil.dilewati.map((d) => d.usaha_id).join(', ')} dilewati: ${hasil.dilewati
								.map((d) => `${d.usaha_id} (${d.kode})`)
								.join(', ')}.`
						: '';
				return {
					output: {
						...hasil,
						catatan:
							'Database baru sudah disiapkan dan sidiknya cocok. Belum ada data yang ditukar. Minta pemilik me-restart server; saat boot, database lama disimpan ke pembukuan.sebelum-pulih-<waktu>.db dan yang baru dipakai.' +
							catatanBuku +
							catatanDibuang +
							catatanDilewati,
					},
				};
			} catch (error) {
				return galat(error);
			}
		},
	});
}

export function rapikanSheetsTool(jid: string) {
	return defineTool({
		name: 'rapikan_sheets',
		description:
			'Periksa dan rapikan tab "Daftar" di Google Sheets. Aksi "periksa" (bawaan) hanya MEMBACA: menampilkan setiap buku yang tabnya ada beserta keadaannya (lengkap / tanpa_status / kosong / yatim / arsip), plus catatan kalau ada buku yang tabnya utuh tetapi tidak terdaftar. Aksi "bangun_ulang_daftar" menulis ulang tab Daftar dari tab yang benar-benar ada — pakai ini kalau pemilik mengeluh "buku saya hilang dari daftar sheet" padahal tabnya masih ada; tab data tidak disentuh. Aksi "arsipkan_yatim" mengganti nama tab buku yang sudah dihapus dari database menjadi berawalan "arsip_" (isi tidak dihapus, wajib konfirmasi=true). Aksi "pulihkan_yatim" menghidupkan kembali buku yatim ke database dari tabnya (wajib konfirmasi=true, tidak menimpa buku yang sudah ada). Aksi "lupakan_spreadsheet" menghapus penanda lokal supaya sinkron boleh membuat spreadsheet baru — HANYA setelah pemilik memastikan berkas lama benar-benar hilang (wajib konfirmasi=true).',
		input: v.object({
			aksi: v.optional(
				v.picklist(['periksa', 'bangun_ulang_daftar', 'arsipkan_yatim', 'pulihkan_yatim', 'lupakan_spreadsheet']),
			),
			konfirmasi: v.optional(
				v.pipe(
					v.boolean(),
					v.description('Wajib true untuk aksi yang mengubah sesuatu. Jangan diisi tanpa persetujuan pemilik.'),
				),
			),
			usaha_ids: v.optional(
				v.pipe(
					v.array(v.number()),
					v.description('Batasi aksi ke id buku tertentu. Kosong = semua buku yang cocok.'),
				),
			),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const aksi = data.aksi ?? 'periksa';
				const usahaId = pengguna.usaha_id;

				if (!sheetsAktif()) {
					return {
						output: {
							ok: false,
							kode: 'mati',
							alasan: 'Sinkron Sheets dimatikan. Set BUKU_SHEETS=true di .env lalu restart server.',
						},
					};
				}

				if (aksi === 'periksa') {
					const k = await periksaSheets(usahaId);
					const baris = [
						`Spreadsheet: ${k.url}`,
						`Buku menurut tab: ${k.buku.length} (${Object.entries(k.ringkas)
							.map(([a, n]) => `${a} ${n}`)
							.join(', ') || 'tidak ada'})`,
						...k.buku.map(
							(b) =>
								`- buku ${b.usaha_id} "${b.nama || '-'}": ${b.keadaan}` +
								(b.jumlah_jurnal !== null ? `, ${b.jumlah_jurnal} jurnal` : '') +
								(b.terakhir ? `, sinkron ${b.terakhir}` : ''),
						),
						...(k.tab_lain.length > 0 ? [`Tab lain (bukan milik bot): ${k.tab_lain.join(', ')}`] : []),
						...k.catatan,
					];
					return { output: { ...k, teks: baris.join('\n') } };
				}

				if (aksi === 'bangun_ulang_daftar') {
					const hasil = await bangunUlangDaftar(usahaId);
					return { output: hasil };
				}

				if (aksi === 'arsipkan_yatim') {
					const hasil = await arsipkanYatim(usahaId, {
						konfirmasi: data.konfirmasi === true,
						usaha_ids: data.usaha_ids,
					});
					return { output: hasil };
				}

				if (aksi === 'pulihkan_yatim') {
					const hasil = await pulihkanYatim(usahaId, {
						konfirmasi: data.konfirmasi === true,
						usaha_ids: data.usaha_ids,
					});
					return { output: hasil };
				}

				const hasil = lupakanSpreadsheet(usahaId, { konfirmasi: data.konfirmasi === true });
				return { output: hasil };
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
		const idPemilik = idSheetsDipaksa();
		const folder = folderIdSheets();
		const tujuan = idPemilik
			? `spreadsheet milik pemilik (BUKU_SHEETS_ID=${idPemilik})`
			: folder
				? `folder Drive pemilik (BUKU_SHEETS_FOLDER_ID=${folder})`
				: 'Drive akun robot — biasanya DITOLAK Google karena akun robot tidak punya kuota; ' +
					'isi BUKU_SHEETS_ID atau BUKU_SHEETS_FOLDER_ID di .env';
		return [
			'GOOGLE SHEETS',
			`Data pembukuan buku ini dicerminkan ke Google Sheets${url ? `: ${url}` : ' (belum ada; panggil sinkron_sheets sekali)'}.`,
			`Tujuan spreadsheet: ${tujuan}.`,
			`Sinkron terakhir: ${terakhir ?? 'belum pernah'}. Sinkron berjalan otomatis ${
				jedaMenitSheets() === 0 ? 'hanya lewat tool' : `tiap ${jedaMenitSheets()} menit`
			}.`,
			'Kalau pemilik bertanya di mana datanya: berikan tautan di atas apa adanya, jangan mengarang.',
			'Kalau pemilik bilang buku tertentu tidak muncul di tab Daftar padahal tabnya ada, JANGAN menyimpulkan datanya hilang:',
			'jalankan rapikan_sheets aksi "periksa" dulu, lalu "bangun_ulang_daftar" kalau memang daftarnya tidak lengkap.',
			'Tab Daftar hanya peta; tab data (#id) adalah isinya. Tab Daftar boleh dihapus pemilik dan akan dibangun ulang.',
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

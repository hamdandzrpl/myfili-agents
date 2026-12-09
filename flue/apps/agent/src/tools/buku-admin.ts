import { defineTool } from '@flue/runtime';
import { potongDaftar } from './ringkas.ts';
import * as v from 'valibot';
import { BukuError } from '../buku/db.ts';
import {
	cariAkun,
	cariAkunKas,
	konteksKelola,
	konteksPemilik,
	konteksKeuangan,
	normalisasi,
	type Akun,
} from '../buku/akun.ts';
import {
	backupBuku,
	periksaBuku,
	saldoAwal,
	sesuaikanSaldo,
	transferKas,
} from '../buku/administrasi.ts';
import {
	daftarPengguna,
	lihatUsaha,
	normalisasiNomor,
	samarkanNomor,
	statusSetup,
	tambahPengguna,
	type PeranBuku,
} from '../buku/pengguna.ts';
import { bukaPeriode, daftarPeriode, tutupPeriode, validasiBulan } from '../buku/periode.ts';
import { bukuBesar, daftarJurnal, saldoKas } from '../buku/laporan.ts';
import {
	batalkanJadwalBuku,
	daftarJenisJadwal,
	jadwalkanBuku,
	ringkasJadwal,
} from '../buku/jadwal.ts';
import { akunDariKode } from '../buku/akun.ts';
import {
	akhirBulan,
	awalBulan,
	bulanPanjang,
	rupiah,
	tanggalPendek,
	validasiTanggal,
} from '../buku/format.ts';
import { tanggalWib } from '../waktu.ts';

// Tool pengelolaan pembukuan: profil usaha, pengguna, saldo awal, transfer,
// buku besar, daftar jurnal, tutup/buka buku, periksa buku, dan jadwal.
// Kode hanya mengeksekusi argumen; model memilih kapan memanggil dan bagaimana
// menjelaskan hasilnya. Pengecekan peran diulang di dalam `run`.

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

const NOMINAL = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(999_999_999_999));

function rentangAtauBulanIni(dari?: string, sampai?: string): { dari: string; sampai: string } {
	if (dari || sampai) {
		const a = validasiTanggal(dari ?? (sampai ? awalBulan(validasiTanggal(sampai)) : tanggalWib()));
		const b = validasiTanggal(sampai ?? (dari ? akhirBulan(validasiTanggal(dari)) : tanggalWib()));
		return { dari: a, sampai: b };
	}
	const hari = validasiTanggal(tanggalWib());
	return { dari: awalBulan(hari), sampai: akhirBulan(hari) };
}

// ---------------------------------------------------------------------------
// lihat_usaha
// ---------------------------------------------------------------------------

export function lihatUsahaTool(jid: string) {
	return defineTool({
		name: 'lihat_usaha',
		description:
			'Tampilkan profil usaha dan ringkasan keadaannya: nama, jenis, status PKP/NPWP, peran nomor ini, jumlah akun/kategori/jurnal, saldo kas sekarang, dan jumlah jadwal aktif. Pakai saat user bertanya "usaha saya apa", "pembukuan saya sudah siap belum", atau sebelum menyarankan langkah berikutnya. Sampaikan field "teks" apa adanya; jangan menghitung atau menambah angka sendiri.',
		input: v.object({}),
		async run() {
			try {
				const pengguna = konteksKeuangan(jid);
				const hasil = lihatUsaha(pengguna);
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// status_setup
// ---------------------------------------------------------------------------

export function statusSetupTool(jid: string) {
	return defineTool({
		name: 'status_setup',
		description:
			'Tampilkan checklist kesiapan pembukuan: apa yang sudah lengkap dan apa yang belum (kas, kategori, saldo awal, pengguna lain, tutup buku, jadwal rekap). Pakai saat pemilik baru menyiapkan pembukuan, atau bertanya "apalagi yang kurang". Sebutkan satu per satu yang belum selesai beserta sarannya; jangan mengarang item di luar hasil tool.',
		input: v.object({}),
		async run() {
			try {
				const pengguna = konteksKelola(jid);
				const hasil = statusSetup(pengguna.usaha_id);
				return { output: { ok: true, nama_usaha: pengguna.usaha.nama, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// tambah_pengguna
// ---------------------------------------------------------------------------

export function tambahPenggunaTool(jid: string) {
	return defineTool({
		name: 'tambah_pengguna',
		description:
			'Daftarkan nomor WhatsApp lain sebagai admin, akuntan, atau karyawan usaha ini. Hanya pemilik yang bisa. Admin dan akuntan boleh mencatat transaksi dan melihat laporan; karyawan belum mendapat tool keuangan (dipakai nanti untuk slip gaji). Nomor boleh ditulis "0812...", "62812...", atau "+62 812-...". Jangan mengarang nomor: kalau user tidak menyebut nomor yang jelas, tanya dulu. Peran pemilik tidak bisa ditambahkan karena satu usaha hanya punya satu pemilik.',
		input: v.object({
			nomor: v.pipe(v.string(), v.minLength(6), v.maxLength(24)),
			peran: v.picklist(['admin', 'akuntan', 'karyawan']),
			nama: v.optional(v.pipe(v.string(), v.maxLength(80))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const hasil = tambahPengguna(pengguna.usaha_id, jid, {
					nomor: data.nomor,
					peran: data.peran as PeranBuku,
					nama: data.nama,
				});
				return {
					output: {
						ok: true,
						sudah_ada: hasil.sudah_ada,
						nomor: hasil.nomor,
						peran: hasil.peran,
						nama: hasil.nama,
						teks: hasil.teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function daftarPenggunaTool(jid: string) {
	return defineTool({
		name: 'daftar_pengguna',
		description:
			'Tampilkan nomor yang terdaftar di pembukuan usaha ini beserta perannya. Pakai saat pemilik bertanya siapa saja yang punya akses, atau sebelum menambah/mengubah orang. Nomor ditampilkan dalam bentuk tersamarkan; jangan menyebutkan nomor lengkap orang lain ke user yang bukan pemilik.',
		input: v.object({}),
		async run() {
			try {
				const pengguna = konteksKelola(jid);
				const daftar = daftarPengguna(pengguna.usaha_id);
				const baris = daftar.map((p) => ({
					nomor: samarkanNomor(p.jid),
					nama: p.nama ?? '',
					peran: p.peran,
					aktif: Boolean(p.aktif),
				}));
				const teks =
					baris.length === 0
						? 'Belum ada pengguna terdaftar.'
						: [
								`${baris.length} nomor terdaftar:`,
								...baris.map((b) => `- ${b.nomor}${b.nama ? ` ${b.nama}` : ''} (${b.peran})`),
							].join('\n');
				return { output: { ok: true, jumlah: baris.length, pengguna: baris, teks } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// saldo_awal
// ---------------------------------------------------------------------------

export function saldoAwalTool(jid: string) {
	return defineTool({
		name: 'saldo_awal',
		description:
			'Catat saldo awal usaha dalam satu jurnal balance: kas, bank, piutang, persediaan, hutang, dan seterusnya. Pakai sekali saat memulai pembukuan dari nol, saat user menyebut saldo kas/bank/hutang awal. Isi "akun" dengan daftar nama akun dan jumlahnya; selisih antara aset dan hutang otomatis menjadi Modal, jadi tidak perlu menghitung sendiri. Kalau aset lebih kecil daripada hutang, tool menolak dan user perlu memeriksa angkanya. Kalau saldo awal sudah pernah dicatat, tool menolak dan menyebut nomornya — jangan memaksa; gunakan catat_transaksi atau koreksi_transaksi.',
		input: v.object({
			akun: v.pipe(
				v.array(
					v.object({
						nama: v.pipe(v.string(), v.minLength(2), v.maxLength(80)),
						jumlah: NOMINAL,
					}),
				),
				v.minLength(1),
				v.maxLength(20),
			),
			modal: v.optional(NOMINAL),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const daftar: Array<{ akun: Akun; jumlah: number }> = [];
				const pilihanSemua: string[] = [];

				for (const item of data.akun) {
					const hasil = cariAkun(pengguna.usaha_id, item.nama);
					pilihanSemua.push(...hasil.pilihan);
					if (!hasil.akun) {
						throw new BukuError(
							'akun_tidak_dikenal',
							hasil.alasan ?? `Akun "${item.nama}" tidak dikenal.`,
							{ pilihan: [...new Set(hasil.pilihan)] },
						);
					}
					if (hasil.akun.tipe === 'pendapatan' || hasil.akun.tipe === 'beban' || hasil.akun.tipe === 'hpp') {
						throw new BukuError(
							'bukan_akun_neraca',
							`"${hasil.akun.nama}" adalah akun ${hasil.akun.tipe}, bukan akun neraca. Saldo awal hanya untuk aset, hutang, dan modal.`,
						);
					}
					if (daftar.some((a) => a.akun.id === hasil.akun!.id)) {
						throw new BukuError('akun_ganda', `Akun "${hasil.akun.nama}" disebut dua kali.`);
					}
					daftar.push({ akun: hasil.akun, jumlah: item.jumlah });
				}

				const hasil = saldoAwal({
					usaha_id: pengguna.usaha_id,
					oleh: jid,
					tanggal: validasiTanggal(data.tanggal ?? tanggalWib()),
					akun: daftar,
					modal: data.modal,
					keterangan: data.keterangan,
				});

				const kas = saldoKas(pengguna.usaha_id, tanggalWib());
				return {
					output: {
						ok: true,
						nomor: hasil.jurnal.nomor,
						tanggal: hasil.jurnal.tanggal,
						total_debit: hasil.total_debit,
						total_kredit: hasil.total_kredit,
						modal: hasil.modal,
						saldo_kas_sekarang: kas.total,
						teks: `Saldo awal tercatat sebagai ${hasil.jurnal.nomor}. Aset ${rupiah(
							hasil.total_debit,
						)}, hutang + modal ${rupiah(hasil.total_kredit)} (modal ${rupiah(
							hasil.modal,
						)}). Saldo kas sekarang ${rupiah(kas.total)}.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// sesuaikan_saldo
// ---------------------------------------------------------------------------

export function sesuaikanSaldoTool(jid: string) {
	return defineTool({
		name: 'sesuaikan_saldo',
		description:
			'Samakan saldo kas/bank dengan uang yang SEBENARNYA ada hari ini (rekonsiliasi/stock opname). Pakai saat user bilang catatan saldo tidak cocok dengan uang fisik, misalnya "uang di kas sekarang 2 juta tapi catatanmu 500 ribu". Isi jumlah_sebenarnya dengan angka hasil hitung hari ini dan sebab yang sesuai: modal (uang pemilik yang dulu dipakai), pendapatan (penjualan yang belum tercatat), beban (pengeluaran yang belum tercatat), atau prive (uang diambil pemilik). Jangan tanyakan saldo tanggal lampau; cukup angka hari ini. Selisih ditulis sebagai satu jurnal bertanggal hari ini, dan laporan bulan sebelumnya TIDAK berubah. Hanya pemilik yang bisa memakai tool ini.',
		input: v.object({
			akun_kas: v.optional(v.pipe(v.string(), v.maxLength(80))),
			jumlah_sebenarnya: v.pipe(
				v.number(),
				v.integer(),
				v.minValue(0),
				v.maxValue(999_999_999_999),
			),
			sebab: v.picklist(['modal', 'pendapatan', 'beban', 'prive']),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			catatan: v.optional(v.pipe(v.string(), v.maxLength(250))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const kas = cariAkunKas(pengguna.usaha_id, data.akun_kas);
				if (!kas.akun) {
					throw new BukuError(
						'akun_kas_tidak_dikenal',
						kas.alasan ?? `Akun kas "${data.akun_kas}" tidak dikenal.`,
						{ pilihan: kas.pilihan },
					);
				}
				const hasil = sesuaikanSaldo({
					usaha_id: pengguna.usaha_id,
					oleh: jid,
					tanggal: data.tanggal ? validasiTanggal(data.tanggal) : tanggalWib(),
					akun: kas.akun,
					jumlah_sebenarnya: data.jumlah_sebenarnya,
					sebab: data.sebab,
					catatan: data.catatan,
				});
				const saldoSekarang = saldoKas(pengguna.usaha_id, tanggalWib());
				return {
					output: {
						ok: true,
						nomor: hasil.jurnal.nomor,
						tanggal: hasil.tanggal,
						akun_kas: { kode: hasil.akun.kode, nama: hasil.akun.nama },
						saldo_catatan: hasil.saldo_catatan,
						saldo_sebenarnya: hasil.saldo_sebenarnya,
						selisih: hasil.selisih,
						sebab: hasil.sebab,
						saldo_kas_sekarang: saldoSekarang.total,
						teks: hasil.teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// transfer_kas
// ---------------------------------------------------------------------------

export function transferKasTool(jid: string) {
	return defineTool({
		name: 'transfer_kas',
		description:
			'Pindahkan uang antar kas/bank/e-wallet milik usaha ini, misalnya "pindah 5jt dari BCA ke kas". Masukkan nama kas asal dan tujuan seperti yang user sebut; tool mencocokkan dengan akun kas yang ada dan mengembalikan pilihan kalau tidak cocok. Biaya admin opsional: isi kalau user menyebut biaya transfer; biaya dicatat sebagai Beban Administrasi Bank. Setelah berhasil, sebut nomor transaksi dan saldo kas dari tool apa adanya.',
		input: v.object({
			dari: v.pipe(v.string(), v.minLength(2), v.maxLength(80)),
			ke: v.pipe(v.string(), v.minLength(2), v.maxLength(80)),
			jumlah: NOMINAL,
			biaya_admin: v.optional(NOMINAL),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const asal = cariAkunKas(pengguna.usaha_id, data.dari);
				if (!asal.akun) {
					throw new BukuError(
						'akun_kas_tidak_dikenal',
						asal.alasan ?? `Akun kas "${data.dari}" tidak dikenal.`,
						{ pilihan: asal.pilihan },
					);
				}
				const tujuan = cariAkunKas(pengguna.usaha_id, data.ke);
				if (!tujuan.akun) {
					throw new BukuError(
						'akun_kas_tidak_dikenal',
						tujuan.alasan ?? `Akun kas "${data.ke}" tidak dikenal.`,
						{ pilihan: tujuan.pilihan },
					);
				}

				const tanggal = validasiTanggal(data.tanggal ?? tanggalWib());
				const hasil = transferKas({
					usaha_id: pengguna.usaha_id,
					oleh: jid,
					dari_id: asal.akun.id,
					ke_id: tujuan.akun.id,
					jumlah: data.jumlah,
					biaya_admin: data.biaya_admin,
					tanggal,
					keterangan: data.keterangan,
				});

				const saldo = saldoKas(pengguna.usaha_id, tanggalWib());
				const perAkun = saldo.per_akun
					.filter((a) => a.kode === hasil.dari.kode || a.kode === hasil.ke.kode)
					.map((a) => `${a.nama} ${rupiah(a.saldo)}`)
					.join(', ');

				return {
					output: {
						ok: true,
						sudah_ada: hasil.sudah_ada,
						nomor: hasil.jurnal.nomor,
						tanggal: hasil.jurnal.tanggal,
						dari: { kode: hasil.dari.kode, nama: hasil.dari.nama },
						ke: { kode: hasil.ke.kode, nama: hasil.ke.nama },
						jumlah: hasil.jumlah,
						biaya_admin: hasil.biaya_admin,
						saldo_kas_sekarang: saldo.total,
						teks: `Transfer ${hasil.jurnal.nomor}: ${rupiah(hasil.jumlah)} dari ${hasil.dari.nama} ke ${
							hasil.ke.nama
						}${hasil.biaya_admin > 0 ? `, biaya admin ${rupiah(hasil.biaya_admin)}` : ''}. ${
							perAkun || `Saldo kas ${rupiah(saldo.total)}`
						}.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// buku_besar + daftar_jurnal
// ---------------------------------------------------------------------------

export function bukuBesarTool(jid: string) {
	return defineTool({
		name: 'buku_besar',
		description:
			'Tampilkan mutasi satu akun dalam satu periode: saldo awal, setiap transaksi yang menyentuh akun itu, total debit/kredit, dan saldo akhir. Pakai saat user bertanya "mutasi kas bulan ini", "kenapa saldo bank segini", atau ingin menelusuri akun tertentu. Sebut nama akun seperti yang user pakai; kalau tidak cocok tool mengembalikan daftar pilihan. Sampaikan field "teks" apa adanya; jangan menghitung ulang saldo.',
		input: v.object({
			akun: v.pipe(v.string(), v.minLength(2), v.maxLength(80)),
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const hasilAkun = cariAkun(pengguna.usaha_id, data.akun);
				if (!hasilAkun.akun) {
					throw new BukuError(
						'akun_tidak_dikenal',
						hasilAkun.alasan ?? `Akun "${data.akun}" tidak dikenal.`,
						{ pilihan: hasilAkun.pilihan },
					);
				}
				const r = rentangAtauBulanIni(data.dari, data.sampai);
				const hasil = bukuBesar(pengguna.usaha_id, hasilAkun.akun, r.dari, r.sampai);
				// `mutasi` bisa berisi sampai 500 baris, padahal field "teks" hanya
				// memuat 30 baris pertama dan itu yang dibaca model. Batas 30 dibuat
				// sama dengan MAKS_BARIS_TEKS di laporan.ts supaya tidak ada dua
				// jumlah baris berbeda dalam satu balasan tool.
				return { output: { ok: true, ...potongDaftar(hasil, 'mutasi', 30) } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function daftarJurnalTool(jid: string) {
	return defineTool({
		name: 'daftar_jurnal',
		description:
			'Tampilkan daftar jurnal/transaksi pada satu periode, terbaru lebih dulu, beserta tandanya kalau sudah dibalik atau dikoreksi. Pakai saat user minta "daftar transaksi bulan ini", "semua jurnal November", atau ingin melihat catatan apa saja yang pernah dibuat. Untuk mencari transaksi tertentu berdasarkan nominal atau kata, pakai cari_transaksi.',
		input: v.object({
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10))),
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(50))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const r = rentangAtauBulanIni(data.dari, data.sampai);
				const hasil = daftarJurnal(pengguna.usaha_id, r.dari, r.sampai, data.batas ?? 30);
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// tutup_buku + buka_buku
// ---------------------------------------------------------------------------

export function tutupBukuTool(jid: string) {
	return defineTool({
		name: 'tutup_buku',
		description:
			'Tutup satu bulan pembukuan supaya catatannya tidak bisa berubah lagi. Pakai setelah user menyatakan pembukuan bulan itu selesai, atau saat minta "tutup buku November". Bulan dalam format "YYYY-MM"; kalau user hanya menyebut nama bulan, hitung tahunnya dari tanggal hari ini. Setelah ditutup, entri bertanggal bulan itu ditolak sampai dibuka kembali. Sebut bulan dan bahwa buku sudah terkunci; jangan bilang data dihapus.',
		input: v.object({
			bulan: v.pipe(v.string(), v.minLength(7), v.maxLength(7)),
			alasan: v.optional(v.pipe(v.string(), v.maxLength(500))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const bulan = validasiBulan(data.bulan);
				const hasil = tutupPeriode(pengguna.usaha_id, bulan, jid, data.alasan);
				return {
					output: {
						ok: true,
						sudah: hasil.sudah,
						bulan: hasil.periode.bulan,
						status: hasil.periode.status,
						teks: hasil.sudah
							? `Buku ${bulanPanjang(bulan)} memang sudah ditutup sejak ${
									hasil.periode.ditutup_pada ? tanggalPendek(hasil.periode.ditutup_pada.slice(0, 10)) : '-'
								}.`
							: `Buku ${bulanPanjang(bulan)} sudah ditutup. Entri bertanggal bulan itu akan ditolak sampai dibuka kembali.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function bukaBukuTool(jid: string) {
	return defineTool({
		name: 'buka_buku',
		description:
			'Buka kembali bulan yang sudah ditutup, supaya koreksi atau catatan terlambat bisa masuk. Hanya pemilik, dan alasan wajib. Pakai hanya kalau user memang perlu mencatat sesuatu di bulan itu; jangan membuka buku tanpa alasan yang jelas. Bulan format "YYYY-MM". Alasan ikut tercatat di jejak audit.',
		input: v.object({
			bulan: v.pipe(v.string(), v.minLength(7), v.maxLength(7)),
			alasan: v.pipe(v.string(), v.minLength(3), v.maxLength(500)),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const alasan = data.alasan?.trim();
				if (!alasan) {
					throw new BukuError(
						'alasan_wajib',
						'Membuka buku yang sudah ditutup butuh alasan. Tanyakan alasannya ke pemilik, lalu panggil lagi.',
					);
				}
				const bulan = validasiBulan(data.bulan);
				const hasil = bukaPeriode(pengguna.usaha_id, bulan, jid, alasan);
				return {
					output: {
						ok: true,
						sudah: hasil.sudah,
						bulan: hasil.periode.bulan,
						status: hasil.periode.status,
						alasan: hasil.periode.alasan,
						teks: hasil.sudah
							? `Buku ${bulanPanjang(bulan)} memang sudah terbuka; tidak ada yang diubah.`
							: `Buku ${bulanPanjang(bulan)} dibuka kembali. Alasan tercatat. Entri bertanggal bulan itu bisa dicatat lagi.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function daftarPeriodeTool(jid: string) {
	return defineTool({
		name: 'daftar_periode',
		description:
			'Tampilkan status tutup/buka setiap bulan pembukuan. Pakai saat user bertanya "bulan apa saja yang sudah ditutup" atau sebelum menutup buku untuk memastikan belum pernah. Sampaikan hasilnya apa adanya.',
		input: v.object({}),
		async run() {
			try {
				const pengguna = konteksKeuangan(jid);
				const daftar = daftarPeriode(pengguna.usaha_id);
				const teks =
					daftar.length === 0
						? 'Belum ada bulan yang pernah ditutup atau dibuka.'
						: [
								'Status periode:',
								...daftar.map(
									(p) =>
										`- ${bulanPanjang(p.bulan)}: ${p.status}${
											p.alasan ? ` (${p.alasan})` : ''
										}`,
								),
							].join('\n');
				return {
					output: {
						ok: true,
						jumlah: daftar.length,
						periode: daftar.map((p) => ({ bulan: p.bulan, status: p.status, alasan: p.alasan })),
						teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// periksa_buku
// ---------------------------------------------------------------------------

export function periksaBukuTool(jid: string) {
	return defineTool({
		name: 'periksa_buku',
		description:
			'Periksa kesehatan buku: apakah debit dan kredit seimbang, ada jurnal tanpa baris, jurnal tidak balance, pembalik/koreksi yatim, transaksi dobel, atau saldo kas/bank minus. Pakai saat user bertanya "buku saya sehat?", "ada yang salah?", atau sebelum menutup buku. Sampaikan temuan apa adanya; jangan menyimpulkan penyebab yang tidak ada di hasil. Kalau bersih, katakan bersih.',
		input: v.object({
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const hasil = periksaBuku(pengguna.usaha_id, data.tanggal);
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// backup
// ---------------------------------------------------------------------------

export function backupBukuTool(jid: string) {
	return defineTool({
		name: 'backup_sekarang',
		description:
			'Buat salinan database pembukuan di server. Pakai saat pemilik minta backup atau sebelum tutup buku besar. Backup TIDAK dikirim lewat WhatsApp karena berisi seluruh buku; sebut lokasinya saja. Jangan menjanjikan file apa pun terkirim ke chat.',
		input: v.object({}),
		async run() {
			try {
				konteksPemilik(jid);
				const hasil = backupBuku();
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// panduan_pembukuan
// ---------------------------------------------------------------------------

const PANDUAN = [
	{
		kode: 'mulai',
		judul: 'Awal memakai',
		langkah: [
			'Buat usaha sekali dengan atur_usaha; nomor yang membuat menjadi pemilik.',
			'Catat saldo awal kas/bank/hutang lewat saldo_awal supaya neraca langsung balance.',
			'Tambahkan admin/akuntan dengan tambah_pengguna kalau ada yang ikut mencatat.',
		],
	},
	{
		kode: 'harian',
		judul: 'Rutinitas harian',
		langkah: [
			'Catat setiap uang masuk dan keluar lewat catat_transaksi, lengkap dengan kategori.',
			'Cek saldo_kas di akhir hari; bandingkan dengan uang fisik dan mutasi bank.',
			'Pakai transfer_kas untuk perpindahan antar kas/bank, jangan dicatat sebagai pemasukan.',
		],
	},
	{
		kode: 'bulanan',
		judul: 'Tutup bulan',
		langkah: [
			'Jalankan periksa_buku; selesaikan temuan sebelum menutup.',
			'Periksa laba_rugi dan neraca bulan itu; neraca harus balance.',
			'Bandingkan buku besar kas/bank dengan rekening koran.',
			'Tutup dengan tutup_buku. Koreksi setelah itu butuh buka_buku plus alasan.',
		],
	},
	{
		kode: 'koreksi',
		judul: 'Kalau ada yang salah',
		langkah: [
			'Cari transaksinya dengan cari_transaksi, lalu perbaiki dengan koreksi_transaksi.',
			'Koreksi tidak menghapus: catatan lama dibatalkan jurnal pembalik, entri baru dicatat.',
			'Kalau bulannya sudah ditutup, buka dulu dengan buka_buku dan alasan.',
		],
	},
	{
		kode: 'ekspor',
		judul: 'Mengirim laporan ke akuntan',
		langkah: [
			'Pakai ekspor_laporan untuk mendapat file XLSX, PDF, PNG, CSV, atau paket ZIP.',
			'Angka di file sama dengan yang di chat karena dihitung dari sumber yang sama.',
			'File besar lebih baik XLSX; untuk dibaca di HP pakai PNG.',
		],
	},
];

export function panduanPembukuanTool(jid: string) {
	return defineTool({
		name: 'panduan_pembukuan',
		description:
			'Tampilkan prosedur pembukuan: langkah awal, rutinitas harian, tutup bulan, cara koreksi, dan cara ekspor. Pakai saat user bertanya "mulai dari mana", "caranya bagaimana", "apa yang harus saya lakukan tiap bulan", atau saat baru pertama memakai pembukuan. Pilih bagian yang relevan saja kalau user menanyakan hal tertentu; jangan membacakan semuanya kecuali diminta.',
		input: v.object({
			bagian: v.optional(v.picklist(['mulai', 'harian', 'bulanan', 'koreksi', 'ekspor'])),
		}),
		async run({ data }) {
			try {
				konteksKeuangan(jid);
				const pilih = data.bagian ? PANDUAN.filter((p) => p.kode === data.bagian) : PANDUAN;
				const teks = pilih
					.map((p) => [`${p.judul}:`, ...p.langkah.map((l) => `- ${l}`)].join('\n'))
					.join('\n\n');
				return {
					output: {
						ok: true,
						bagian: pilih.map((p) => p.kode),
						panduan: pilih,
						teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// Jadwal pembukuan
// ---------------------------------------------------------------------------

export function jadwalkanLaporanTool(jid: string) {
	return defineTool({
		name: 'jadwalkan_laporan',
		description:
			'Buat jadwal laporan atau pengingat pembukuan otomatis. Jenis yang tersedia hanya yang dikembalikan tool ini: rekap_harian (rekap uang tiap hari, bawaan 20:00), pengingat_absensi (ingatkan karyawan yang belum dicatat absensinya, bawaan 17:00), pengingat_gaji (ingatkan gaji bulanan pada tanggal jatuh tempo, bawaan tanggal 25 pukul 09:00), dan rekap_gaji_bulanan (kirim rekap gaji bulan lalu sebagai XLSX tiap tanggal 1 pukul 09:00, hanya kalau gaji bulan itu sudah final). Pakai saat user minta rekap otomatis tiap hari, misalnya "kirim rekap tiap jam 8 malam", atau minta diingatkan soal absensi/gaji, atau minta rekap gaji dikirim otomatis tiap awal bulan. Jam WIB 0-23 dan menit 0-59; kalau user tidak menyebut jam, pakai bawaan registry. Lampiran opsional (png, pdf, xlsx) hanya untuk rekap_harian dan hanya kalau user minta file. Pengingat dan rekap_gaji_bulanan hanya memberi tahu/mengirim berkas; tidak menulis absensi dan tidak memfinalkan gaji.',
		input: v.object({
			jenis: v.picklist(['rekap_harian', 'pengingat_absensi', 'pengingat_gaji', 'rekap_gaji_bulanan']),
			jam: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(23))),
			menit: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(59))),
			penerima: v.optional(v.pipe(v.string(), v.maxLength(24))),
			format: v.optional(v.array(v.picklist(['png', 'pdf', 'xlsx']))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				let penerima = data.penerima?.trim();
				if (penerima) penerima = normalisasiNomor(penerima).jid;
				// Pagar penerima: pengingat absensi menyebut nama karyawan lain, dan
				// rekap gaji memuat gaji orang lain. Keduanya tidak boleh dikirim ke
				// nomor karyawan. rekap_harian hanya berisi ringkasan kas, jadi boleh
				// ke admin lain. Penerima kosong = pemilik sendiri, selalu boleh.
				if (penerima && penerima !== pengguna.usaha.pemilik_jid && data.jenis !== 'rekap_harian') {
					const terdaftar = daftarPengguna(pengguna.usaha_id).find(
						(p) => p.jid === penerima && p.aktif === 1,
					);
					if (!terdaftar || (terdaftar.peran !== 'pemilik' && terdaftar.peran !== 'admin')) {
						throw new BukuError(
							'penerima_tidak_berhak',
							`Jadwal ${data.jenis} tidak boleh dikirim ke nomor karyawan: isinya menyebut nama atau gaji karyawan lain. Kirim ke pemilik atau admin saja.`,
						);
					}
				}
				const hasil = jadwalkanBuku(pengguna.usaha_id, jid, {
					jenis: data.jenis,
					jam: data.jam,
					menit: data.menit,
					penerima,
					format: data.format,
				});
				return {
					output: {
						ok: true,
						sudah_ada: hasil.sudah_ada,
						id: hasil.jadwal.id,
						jenis: hasil.jadwal.jenis,
						jam: hasil.jadwal.jam,
						menit: hasil.jadwal.menit,
						penerima: hasil.jadwal.penerima_jid,
						teks: hasil.teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function daftarJadwalBukuTool(jid: string) {
	return defineTool({
		name: 'daftar_jadwal_buku',
		description:
			'Tampilkan jadwal laporan pembukuan yang tersimpan beserta status aktif dan waktu jalan terakhir. Pakai saat user bertanya jadwal apa yang ada, atau sebelum membatalkan jadwal. Jangan mengarang jadwal yang tidak ada di hasil.',
		input: v.object({}),
		async run() {
			try {
				const pengguna = konteksKeuangan(jid);
				const ringkas = ringkasJadwal(pengguna.usaha_id);
				return {
					output: {
						ok: true,
						aktif: ringkas.aktif,
						total: ringkas.total,
						jenis_tersedia: daftarJenisJadwal(),
						teks: ringkas.teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function batalJadwalBukuTool(jid: string) {
	return defineTool({
		name: 'batal_jadwal_buku',
		description:
			'Batalkan satu jadwal laporan pembukuan berdasarkan ID-nya (misalnya JB-1234). Kalau ID belum diketahui, panggil daftar_jadwal_buku dulu. Jangan mengarang ID; kalau tidak yakin, tanya user.',
		input: v.object({
			id: v.pipe(v.string(), v.minLength(3), v.maxLength(20)),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const hasil = batalkanJadwalBuku(pengguna.usaha_id, jid, data.id);
				return {
					output: {
						ok: true,
						sudah: hasil.sudah,
						id: hasil.jadwal.id,
						teks: hasil.teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// Dipakai agent.ts untuk menentukan tool mana yang dipasang berdasarkan peran.
export const TOOL_PEMILIK = [
	'tambah_pengguna',
	'saldo_awal',
	'sesuaikan_saldo',
	'tutup_buku',
	'buka_buku',
	'periksa_buku',
	'backup_sekarang',
	'jadwalkan_laporan',
	'batal_jadwal_buku',
];

export const TOOL_KELOLA = ['lihat_usaha', 'status_setup', 'daftar_pengguna', 'daftar_periode'];

export const TOOL_KEUANGAN = ['transfer_kas', 'buku_besar', 'daftar_jurnal', 'daftar_jadwal_buku', 'panduan_pembukuan'];

// Normalisasi nama akun dipakai uji untuk memastikan pencocokan konsisten.
export const normalisasiAkun = normalisasi;

// Akun bank default untuk tindakan yang butuh akun kas tetap.
export function akunKasDefault(usahaId: number): Akun | undefined {
	return akunDariKode(usahaId, '1101');
}
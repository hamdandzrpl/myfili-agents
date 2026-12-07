import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import { BukuError, bacaPengaturan, simpanPengaturan } from '../buku/db.ts';
import { konteksKeuangan, konteksPemilik, peranBuku, type KonteksPengguna } from '../buku/akun.ts';
import {
	absensiMassal,
	barisPayroll,
	barisPayrollKaryawan,
	buatKodeVerifikasi,
	catatAbsensi,
	catatLembur,
	catatPinjaman,
	cariKaryawan,
	daftarKaryawan,
	daftarPayroll,
	hitungGaji,
	karyawanDariJid,
	karyawanTerverifikasi,
	konfirmasiGaji,
	payrollPeriode,
	periksaKonflikKaryawan,
	pinjamanAktif,
	rekapGaji,
	ringkasKaryawan,
	statusVerifikasi,
	tambahKaryawan,
	tambahKaryawanBatch,
	totalSisaPinjaman,
	ubahKaryawan,
	verifikasiKode,
	type Karyawan,
	type MasukanKaryawan,
	type Penyesuaian,
	type StatusAbsensi,
} from '../buku/gaji.ts';
import { ambilBerkasMasuk, bacaDaftarKaryawan } from '../buku/impor.ts';
import { dokumenSlipGaji, teksSlip } from '../buku/slip.ts';
import { buatSlip } from '../buku/ekspor/slip.ts';
import { buatEkspor } from '../buku/ekspor/laporan.ts';
import { antreBerkas, antreKirim } from '../notifikasi.ts';
import { akhirBulan, bulanPanjang, rupiah, validasiTanggal } from '../buku/format.ts';
import { validasiBulan } from '../buku/periode.ts';
import { tanggalWib } from '../waktu.ts';

// Tool gaji (Sesi 3). Gerbang peran diulang di dalam setiap `run` karena
// `defineTool.run()` dipanggil langsung oleh uji tanpa validasi skema runtime.
//
// Aturan yang dipegang:
//   - Gaji hanya pemilik/admin; finalisasi HANYA pemilik.
//   - Slip hanya dikirim ke JID karyawan yang sudah terverifikasi.
//   - Nomor rekening tidak pernah masuk hasil tool, log, atau teks balasan.
//   - BPJS/PPh 21 selalu disebut "estimasi".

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

const NOMINAL = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(999_999_999_999));
const NOMINAL_POSITIF = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(999_999_999_999));

function periodeAtauBulanIni(nilai?: string): string {
	return validasiBulan(nilai ?? tanggalWib().slice(0, 7));
}

function cariKaryawanWajib(usahaId: number, nama: string): Karyawan {
	const hasil = cariKaryawan(usahaId, nama);
	if (!hasil.karyawan) {
		throw new BukuError('karyawan_tidak_ada', hasil.alasan ?? `Karyawan "${nama}" tidak ditemukan.`, {
			pilihan: hasil.pilihan,
		});
	}
	return hasil.karyawan;
}

// Penyesuaian manual per karyawan (PPh 21 dan potongan lain). Nama karyawan
// harus cocok; yang tidak cocok dilewati supaya model tidak bisa diam-diam
// memberi potongan ke orang lain. Dikembalikan juga daftar nama yang tidak
// dikenal supaya tool bisa memberi tahu model.
function bacaPenyesuaian(
	usahaId: number,
	daftar: Array<{ karyawan: string; pph21?: number; potongan_lain?: number }> | undefined,
): { penyesuaian: Penyesuaian[]; tidak_dikenal: string[] } {
	if (!daftar || daftar.length === 0) return { penyesuaian: [], tidak_dikenal: [] };
	const namaResmi = new Map(
		karyawanTerverifikasi(usahaId).map((k) => [k.nama.toLowerCase().replace(/\s+/g, ' ').trim(), k.nama]),
	);
	const penyesuaian: Penyesuaian[] = [];
	const tidakDikenal: string[] = [];
	for (const item of daftar) {
		const kunci = item.karyawan.toLowerCase().replace(/\s+/g, ' ').trim();
		const nama = namaResmi.get(kunci);
		if (!nama) {
			tidakDikenal.push(item.karyawan);
			continue;
		}
		penyesuaian.push({ karyawan: nama, pph21: item.pph21, potongan_lain: item.potongan_lain });
	}
	return { penyesuaian, tidak_dikenal: tidakDikenal };
}

// ---------------------------------------------------------------------------
// Karyawan
// ---------------------------------------------------------------------------

export function tambahKaryawanTool(jid: string) {
	return defineTool({
		name: 'tambah_karyawan',
		description:
			'Tambahkan karyawan ke usaha ini, atau perbarui data karyawan yang sudah ada (dicocokkan lewat nama). Hanya pemilik. Isi gaji pokok dalam rupiah utuh. Nomor WhatsApp opsional: kalau diisi, nomor itu terdaftar sebagai karyawan tetapi BELUM terverifikasi, jadi slip belum boleh dikirim ke sana sampai karyawan itu memverifikasi kode. Jangan mengarang nomor, NIP, atau nominal; kalau user tidak menyebut gaji pokok, tanya dulu. Jangan menyebut nomor rekening di balasan.',
		input: v.object({
			nama: v.pipe(v.string(), v.minLength(2), v.maxLength(80)),
			gaji_pokok: NOMINAL_POSITIF,
			nomor: v.optional(v.pipe(v.string(), v.maxLength(24))),
			nip: v.optional(v.pipe(v.string(), v.maxLength(30))),
			jabatan: v.optional(v.pipe(v.string(), v.maxLength(60))),
			tanggal_masuk: v.optional(v.pipe(v.string(), v.maxLength(10))),
			tipe: v.optional(v.picklist(['bulanan', 'harian', 'per_jam'])),
			tunjangan_tetap: v.optional(NOMINAL),
			tarif_lembur: v.optional(NOMINAL),
			status_ptkp: v.optional(v.pipe(v.string(), v.maxLength(10))),
			rekening: v.optional(v.pipe(v.string(), v.maxLength(40))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const hasil = tambahKaryawan(pengguna.usaha_id, jid, {
					nama: data.nama,
					gaji_pokok: data.gaji_pokok,
					nomor: data.nomor,
					nip: data.nip,
					jabatan: data.jabatan,
					tanggal_masuk: data.tanggal_masuk,
					tipe: data.tipe,
					tunjangan_tetap: data.tunjangan_tetap,
					tarif_lembur: data.tarif_lembur,
					status_ptkp: data.status_ptkp,
					rekening: data.rekening,
				});
				return {
					output: {
						ok: true,
						sudah_ada: hasil.sudah_ada,
						id: hasil.karyawan.id,
						nama: hasil.karyawan.nama,
						gaji_pokok: hasil.karyawan.gaji_pokok,
						tunjangan_tetap: hasil.karyawan.tunjangan_tetap,
						punya_nomor: Boolean(hasil.karyawan.jid),
						teks: hasil.teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function ubahKaryawanTool(jid: string) {
	return defineTool({
		name: 'ubah_karyawan',
		description:
			'Ubah data karyawan yang sudah ada: nama, jabatan, gaji pokok, tunjangan, tarif lembur, nomor WhatsApp, atau status aktif. Hanya pemilik. Isi hanya field yang berubah; yang kosong memakai nilai lama. Pakai aktif: false untuk menonaktifkan karyawan yang sudah keluar (data dan riwayat gajinya tetap ada). Jangan mengarang nilai.',
		input: v.object({
			karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			nama: v.optional(v.pipe(v.string(), v.minLength(2), v.maxLength(80))),
			gaji_pokok: v.optional(NOMINAL_POSITIF),
			nomor: v.optional(v.pipe(v.string(), v.maxLength(24))),
			nip: v.optional(v.pipe(v.string(), v.maxLength(30))),
			jabatan: v.optional(v.pipe(v.string(), v.maxLength(60))),
			tipe: v.optional(v.picklist(['bulanan', 'harian', 'per_jam'])),
			tunjangan_tetap: v.optional(NOMINAL),
			tarif_lembur: v.optional(NOMINAL),
			status_ptkp: v.optional(v.pipe(v.string(), v.maxLength(10))),
			rekening: v.optional(v.pipe(v.string(), v.maxLength(40))),
			kena_bpjs: v.optional(v.boolean()),
			aktif: v.optional(v.boolean()),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const hasil = ubahKaryawan(pengguna.usaha_id, jid, data);
				return {
					output: {
						ok: true,
						id: hasil.karyawan.id,
						nama: hasil.karyawan.nama,
						gaji_pokok: hasil.karyawan.gaji_pokok,
						kena_bpjs: Number(hasil.karyawan.kena_bpjs ?? 1) !== 0,
						aktif: Boolean(hasil.karyawan.aktif),
						teks: hasil.teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function daftarKaryawanTool(jid: string) {
	return defineTool({
		name: 'daftar_karyawan',
		description:
			'Tampilkan karyawan aktif beserta gaji pokok, status verifikasi nomor, dan sisa pinjaman. Pakai saat pemilik/admin bertanya siapa karyawannya, siapa yang belum verifikasi, atau sebelum menjalankan gaji. Nomor ditampilkan tersamarkan; jangan menyebut nomor lengkap orang lain. Jangan menghitung total gaji sendiri â€” pakai rekap_gaji atau jalankan_gaji.',
		input: v.object({}),
		async run() {
			try {
				const pengguna = konteksKeuangan(jid);
				const hasil = ringkasKaryawan(pengguna.usaha_id);
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// tambah_karyawan_batch + impor_karyawan
// ---------------------------------------------------------------------------
//
// Keduanya memanggil inti yang sama dengan tambah_karyawan
// (`tambahKaryawanBatch` -> validasi per baris + tulis satu transaksi), jadi
// aturan nama/gaji/nomor tidak bercabang dua.

const BARIS_KARYAWAN = v.object({
	nama: v.pipe(v.string(), v.minLength(2), v.maxLength(80)),
	gaji_pokok: NOMINAL_POSITIF,
	tunjangan_tetap: v.optional(NOMINAL),
	nomor: v.optional(v.pipe(v.string(), v.maxLength(24))),
	nip: v.optional(v.pipe(v.string(), v.maxLength(30))),
	jabatan: v.optional(v.pipe(v.string(), v.maxLength(60))),
	tanggal_masuk: v.optional(v.pipe(v.string(), v.maxLength(10))),
	tipe: v.optional(v.picklist(['bulanan', 'harian', 'per_jam'])),
	tarif_lembur: v.optional(NOMINAL),
	status_ptkp: v.optional(v.pipe(v.string(), v.maxLength(10))),
	rekening: v.optional(v.pipe(v.string(), v.maxLength(40))),
});

const DESKRIPSI_BATCH =
	'Simpan BANYAK karyawan sekaligus dari daftar yang sudah dibaca. Hanya pemilik. Semua baris diperiksa lebih dulu: kalau satu baris salah, TIDAK ADA yang tersimpan. Kalau ada nama yang sudah terdaftar atau mirip dengan karyawan lain (misalnya "Budi" dan "Budi Santoso"), tool membalas kode "konflik_nama" beserta daftarnya dan belum menyimpan apa pun — tunjukkan konflik itu ke user dan minta konfirmasi; baru kirim ulang dengan konfirmasi_timpa: true kalau user memang setuju menimpa. Nominal rupiah utuh. Jangan mengarang nomor, NIP, atau gaji; kalau daftar dari foto dan ada angka yang tidak jelas, tanya dulu.';

function ringkasBatch(hasil: {
	jumlah: number;
	jumlah_tersimpan?: number;
	total_gaji_pokok: number;
	total_tunjangan: number;
	konflik: unknown[];
	karyawan?: Karyawan[];
}) {
	return {
		jumlah: hasil.jumlah,
		jumlah_tersimpan: hasil.jumlah_tersimpan ?? hasil.karyawan?.length ?? hasil.jumlah,
		total_gaji_pokok: hasil.total_gaji_pokok,
		total_tunjangan: hasil.total_tunjangan,
		jumlah_konflik: hasil.konflik.length,
		konflik: hasil.konflik,
	};
}

export function tambahKaryawanBatchTool(jid: string) {
	return defineTool({
		name: 'tambah_karyawan_batch',
		description: DESKRIPSI_BATCH,
		input: v.object({
			karyawan: v.pipe(v.array(BARIS_KARYAWAN), v.minLength(1), v.maxLength(100)),
			konfirmasi_timpa: v.optional(v.boolean()),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const hasil = tambahKaryawanBatch(
					pengguna.usaha_id,
					jid,
					data.karyawan as MasukanKaryawan[],
					{ konfirmasi_timpa: data.konfirmasi_timpa === true },
				);
				return {
					output: {
						ok: true,
						...ringkasBatch(hasil),
						karyawan: hasil.karyawan,
						teks: hasil.teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function imporKaryawanTool(jid: string) {
	return defineTool({
		name: 'impor_karyawan',
		description:
			'Baca daftar karyawan dari FILE CSV/XLSX yang dikirim user ke chat ini, lalu tampilkan pratinjau. Hanya pemilik. Tool ini TIDAK menerima path: berkas diambil otomatis dari berkas terakhir yang dikirim ke chat ini, atau dari "berkas_id" yang disebut di daftar. Panggil tanpa simpan untuk pratinjau; setelah user menyetujui isi pratinjau, panggil lagi dengan simpan: true (dan konfirmasi_timpa: true kalau pratinjau menandai konflik nama). Kalau berkas belum ada, minta user mengirim filenya. Jangan mengarang isi berkas; sampaikan angka dari tool.',
		input: v.object({
			berkas_id: v.optional(v.pipe(v.string(), v.maxLength(160))),
			simpan: v.optional(v.boolean()),
			konfirmasi_timpa: v.optional(v.boolean()),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const { berkas, data: isi } = ambilBerkasMasuk(jid, data.berkas_id);
				const tabel = await bacaDaftarKaryawan(berkas, isi);

				const dasar = {
					berkas: {
						id: berkas.id,
						nama: berkas.nama,
						jenis: berkas.jenis,
						ukuran: berkas.ukuran,
						diterima: berkas.diterima,
					},
					kolom: tabel.kolom,
					kolom_diabaikan: tabel.kolom_tidak_dikenal,
					jumlah_baris: tabel.jumlah_baris,
					jumlah_terbaca: tabel.baris.length,
					baris_gagal: tabel.baris_gagal,
					dipotong: tabel.dipotong,
				};

				if (data.simpan !== true) {
					// Pratinjau: baca + deteksi konflik, tanpa menulis apa pun.
					const konflik = periksaKonflikKaryawan(
						pengguna.usaha_id,
						tabel.baris as MasukanKaryawan[],
					);
					const totalPokok = tabel.baris.reduce((n, b) => n + b.gaji_pokok, 0);
					const totalTunjangan = tabel.baris.reduce(
						(n, b) => n + (b.tunjangan_tetap ?? 0),
						0,
					);
					return {
						output: {
							ok: true,
							pratinjau: true,
							tersimpan: false,
							...dasar,
							karyawan: tabel.baris,
							jumlah_konflik: konflik.length,
							konflik,
							total_gaji_pokok: totalPokok,
							total_tunjangan: totalTunjangan,
							teks: `${tabel.teks}\nTotal gaji pokok ${rupiah(totalPokok)}, total tunjangan ${rupiah(
								totalTunjangan,
							)}. ${
								konflik.length > 0
									? `Ada ${konflik.length} nama yang bentrok dengan data lama; minta konfirmasi dulu.`
									: 'Tidak ada nama yang bentrok.'
							} Belum ada yang disimpan — kirim ulang dengan simpan: true setelah user setuju.`,
						},
					};
				}

				if (tabel.baris.length === 0) {
					throw new BukuError(
						'tidak_ada_baris_valid',
						'Tidak ada baris yang bisa disimpan dari berkas itu. Periksa kolom nama dan gaji pokok.',
						{ baris_gagal: tabel.baris_gagal },
					);
				}

				const hasil = tambahKaryawanBatch(
					pengguna.usaha_id,
					jid,
					tabel.baris as MasukanKaryawan[],
					{ konfirmasi_timpa: data.konfirmasi_timpa === true },
				);
				return {
					output: {
						ok: true,
						pratinjau: false,
						tersimpan: true,
						...dasar,
						...ringkasBatch(hasil),
						karyawan: hasil.karyawan,
						teks: `${tabel.teks}\n${hasil.teks}`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// Absensi dan lembur
// ---------------------------------------------------------------------------

export function catatAbsensiTool(jid: string) {
	return defineTool({
		name: 'catat_absensi',
		description:
			'Catat kehadiran karyawan. Tiga cara: (a) satu/beberapa karyawan untuk satu hari atau rentang dengan status sama; (b) pola sebulan — isi `pola` berisi hari apa statusnya apa (mis. Senin–Sabtu hadir, Minggu libur); (c) salin bulan lalu — isi `salin_dari` dengan bulan sumber "YYYY-MM". Isi `semua_karyawan: true` atau daftar nama di `karyawan` untuk banyak orang sekaligus. PENTING: pola dan salin selalu PRATINJAU dulu (simpan: false, bawaan); tunjukkan ringkasannya ke user dan baru kirim ulang dengan simpan: true setelah user setuju. Tanggal yang sudah punya absensi TIDAK ditimpa; tool menyebut mana yang dilewati. Status: hadir, izin, sakit, alfa, cuti, libur. Tanggal "YYYY-MM-DD" WIB. Jangan menghitung potongan sendiri.',
		input: v.object({
			karyawan: v.optional(
				v.union([
					v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
					v.array(v.pipe(v.string(), v.minLength(1), v.maxLength(80))),
				]),
			),
			semua_karyawan: v.optional(v.boolean()),
			tanggal: v.pipe(v.string(), v.minLength(10), v.maxLength(10)),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10))),
			status: v.optional(v.picklist(['hadir', 'izin', 'sakit', 'alfa', 'cuti', 'libur'])),
			pola: v.optional(
				v.array(
					v.object({
						hari: v.array(v.pipe(v.string(), v.maxLength(10))),
						status: v.picklist(['hadir', 'izin', 'sakit', 'alfa', 'cuti', 'libur']),
					}),
				),
			),
			salin_dari: v.optional(v.pipe(v.string(), v.maxLength(7))),
			simpan: v.optional(v.boolean()),
			jam_masuk: v.optional(v.pipe(v.string(), v.maxLength(5))),
			jam_keluar: v.optional(v.pipe(v.string(), v.maxLength(5))),
			lembur_menit: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(1440))),
			catatan: v.optional(v.pipe(v.string(), v.maxLength(200))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const daftarNama = data.semua_karyawan || !data.karyawan
					? daftarKaryawan(pengguna.usaha_id, true).map((k) => k.nama)
					: Array.isArray(data.karyawan)
						? data.karyawan
						: [data.karyawan];

				const massal =
					data.semua_karyawan === true ||
					!data.karyawan ||
					Array.isArray(data.karyawan) ||
					(data.pola?.length ?? 0) > 0 ||
					Boolean(data.salin_dari);

				if (massal) {
					const karyawan = daftarNama.map((nama) =>
						cariKaryawanWajib(pengguna.usaha_id, nama),
					);
					// Pola dan salinan selalu pratinjau dulu; daftar karyawan biasa
					// dengan satu status boleh langsung disimpan.
					const butuhPratinjau = (data.pola?.length ?? 0) > 0 || Boolean(data.salin_dari);
					// Tanpa pola/salinan, status yang diisi berlaku untuk semua hari.
					const pola =
						(data.pola?.length ?? 0) > 0
							? data.pola
							: [
									{
										hari: ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu'],
										status: data.status ?? 'hadir',
									},
								];
					const hasil = absensiMassal({
						usahaId: pengguna.usaha_id,
						oleh: jid,
						karyawan,
						dari: data.tanggal,
						sampai: data.sampai ?? data.tanggal,
						pola: data.salin_dari ? undefined : pola,
						salinDari: data.salin_dari,
						jam_masuk: data.jam_masuk,
						jam_keluar: data.jam_keluar,
						simpan: data.simpan ?? !butuhPratinjau,
					});
					return {
						output: {
							ok: true,
							pratinjau: !hasil.tersimpan,
							tersimpan: hasil.tersimpan,
							jumlah: hasil.jumlah,
							per_status: hasil.per_status,
							dilewati: hasil.dilewati,
							teks: hasil.teks,
						},
					};
				}

				if (daftarNama.length !== 1) {
					throw new BukuError(
						'karyawan_kosong',
						'Sebut satu karyawan, daftar nama, atau semua_karyawan: true.',
					);
				}
				if (!data.status) {
					throw new BukuError('status_kosong', 'Status absensi wajib diisi.');
				}
				const karyawan = cariKaryawanWajib(pengguna.usaha_id, daftarNama[0]);
				const hasil = catatAbsensi({
					usahaId: pengguna.usaha_id,
					oleh: jid,
					karyawan,
					dari: data.tanggal,
					sampai: data.sampai,
					status: data.status as StatusAbsensi,
					jam_masuk: data.jam_masuk,
					jam_keluar: data.jam_keluar,
					lembur_menit: data.lembur_menit,
					catatan: data.catatan,
				});
				return {
					output: {
						ok: true,
						karyawan: hasil.karyawan.nama,
						jumlah: hasil.jumlah,
						tanggal: hasil.tanggal,
						teks: hasil.teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function catatLemburTool(jid: string) {
	return defineTool({
		name: 'catat_lembur',
		description:
			'Catat lembur karyawan pada satu tanggal, dalam jam (boleh desimal, misalnya 1.5). Pakai saat pemilik/admin menyebut lembur. Tool ini juga menandai hari itu hadir kalau belum ada absensinya. Jangan mengalikan tarif lembur sendiri; jalankan_gaji yang menghitung rupiahnya.',
		input: v.object({
			karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			tanggal: v.pipe(v.string(), v.minLength(10), v.maxLength(10)),
			jam: v.pipe(v.number(), v.minValue(0.25), v.maxValue(24)),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const karyawan = cariKaryawanWajib(pengguna.usaha_id, data.karyawan);
				const hasil = catatLembur({
					usahaId: pengguna.usaha_id,
					oleh: jid,
					karyawan,
					tanggal: validasiTanggal(data.tanggal),
					jam: data.jam,
				});
				return {
					output: {
						ok: true,
						karyawan: hasil.karyawan.nama,
						tanggal: hasil.tanggal,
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
// Pinjaman
// ---------------------------------------------------------------------------

export function catatPinjamanTool(jid: string) {
	return defineTool({
		name: 'catat_pinjaman',
		description:
			'Catat kasbon/pinjaman karyawan yang akan dipotong dari gaji. Hanya pemilik. Isi pokok pinjaman dan cicilan per bulan (opsional; tanpa cicilan, pinjaman tidak dipotong otomatis). jalankan_gaji memotong cicilan sampai sisanya habis, dan konfirmasi_gaji mengurangi sisa pinjaman. Jangan menghitung sisa sendiri; sebut angka dari tool.',
		input: v.object({
			karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			pokok: NOMINAL_POSITIF,
			cicilan_per_bulan: v.optional(NOMINAL),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(200))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const karyawan = cariKaryawanWajib(pengguna.usaha_id, data.karyawan);
				const hasil = catatPinjaman({
					usahaId: pengguna.usaha_id,
					oleh: jid,
					karyawan,
					pokok: data.pokok,
					cicilan_per_bulan: data.cicilan_per_bulan,
					tanggal: data.tanggal,
					keterangan: data.keterangan,
				});
				return {
					output: {
						ok: true,
						id: hasil.pinjaman.id,
						karyawan: karyawan.nama,
						pokok: hasil.pinjaman.pokok,
						sisa: hasil.pinjaman.sisa,
						cicilan_per_bulan: hasil.pinjaman.cicilan_per_bulan,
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
// Pratinjau dan finalisasi
// ---------------------------------------------------------------------------

export function jalankanGajiTool(jid: string) {
	return defineTool({
		name: 'jalankan_gaji',
		description:
			'Hitung pratinjau gaji satu bulan TANPA menyimpan apa pun. Pakai saat pemilik/admin minta "gaji bulan ini" atau sebelum finalisasi. Tool menghitung gaji pokok, tunjangan, lembur, potongan absensi, cicilan pinjaman, BPJS karyawan, PPh 21 manual, dan gaji bersih per karyawan, lalu menandai anomali (neto minus, absensi belum lengkap, lembur tinggi). BPJS dan PPh 21 adalah ESTIMASI; jangan menyebutnya hitungan resmi. Bulan "YYYY-MM"; kosong berarti bulan berjalan. Setelah ini, minta konfirmasi pemilik sebelum memanggil konfirmasi_gaji. Jangan menghitung ulang angka sendiri.',
		input: v.object({
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
			penyesuaian: v.optional(
				v.array(
					v.object({
						karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
						pph21: v.optional(NOMINAL),
						potongan_lain: v.optional(NOMINAL),
					}),
				),
			),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const periode = periodeAtauBulanIni(data.periode);
				const { penyesuaian, tidak_dikenal } = bacaPenyesuaian(pengguna.usaha_id, data.penyesuaian);

				const sudah = payrollPeriode(pengguna.usaha_id, periode);
				if (sudah) {
					const baris = barisPayroll(sudah.id);
					return {
						output: {
							ok: true,
							periode,
							sudah_final: true,
							nomor: sudah.nomor,
							total_bruto: sudah.total_bruto,
							total_neto: sudah.total_neto,
							baris: baris.map((b) => ({
								nama: b.nama,
								bruto: b.bruto,
								neto: b.neto,
								pph21: b.pph21,
								bpjs_karyawan: b.bpjs_karyawan,
							})),
							teks: `Gaji ${bulanPanjang(periode)} sudah difinalkan sebagai ${
								sudah.nomor
							}. Bruto ${rupiah(sudah.total_bruto)}, neto ${rupiah(
								sudah.total_neto,
							)}. Gaji final tidak dihitung ulang.`,
						},
					};
				}

				const hasil = hitungGaji({ usahaId: pengguna.usaha_id, periode, penyesuaian });
				return {
					output: {
						ok: true,
						periode: hasil.periode,
						sudah_final: false,
						hari_kerja: hasil.hari_kerja,
						baris: hasil.baris.map((b) => ({
							nama: b.nama,
							tipe: b.tipe,
							hari_hadir: b.hari_hadir,
							hari_alfa: b.hari_alfa,
							jam_lembur: b.jam_lembur,
							jam_kerja: b.jam_kerja,
							gaji_pokok: b.gaji_pokok,
							tunjangan: b.tunjangan,
							tunjangan_harian: b.tunjangan_harian,
							lembur: b.lembur,
							bruto: b.bruto,
							potongan_absensi: b.potongan_absensi,
							pinjaman: b.pinjaman,
							bpjs_karyawan: b.bpjs_karyawan,
							pph21: b.pph21,
							potongan_lain: b.potongan_lain,
							neto: b.neto,
							rincian: b.rincian,
							catatan: b.catatan,
						})),
						total_bruto: hasil.total_bruto,
						total_potongan: hasil.total_potongan,
						total_neto: hasil.total_neto,
						total_bpjs_pemberi: hasil.total_bpjs_pemberi,
						anomali: hasil.anomali,
						...(tidak_dikenal.length > 0 ? { penyesuaian_tidak_dikenal: tidak_dikenal } : {}),
						catatan_estimasi:
							'BPJS dan PPh 21 adalah estimasi, bukan hitungan resmi dan bukan bukti kepatuhan pajak.',
						teks: hasil.teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// P1d: satu-satunya cara mengisi angka pengaturan gaji yang selama ini hanya
// dibaca hitungGaji. Hanya pemilik; nilai kosong berarti tidak diubah.
export function aturGajiTool(jid: string) {
	return defineTool({
		name: 'atur_gaji',
		description:
			'Atur angka pengaturan gaji untuk buku ini: gaji_hari_kerja (pembagi potongan alfa, default 25), gaji_batas_upah_bpjs (batas upah BPJS, default 10000000), dan tunjangan_harian (tunjangan rupiah per hari hadir, default 0). Hanya pemilik. Isi hanya yang berubah. Angka baru langsung dipakai jalankan_gaji berikutnya. Jangan mengarang nilai; tanya pemilik.',
		input: v.object({
			gaji_hari_kerja: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(31))),
			gaji_batas_upah_bpjs: v.optional(NOMINAL_POSITIF),
			tunjangan_harian: v.optional(NOMINAL),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const isi: Array<[string, number]> = [];
				if (data.gaji_hari_kerja !== undefined) isi.push(['gaji_hari_kerja', data.gaji_hari_kerja]);
				if (data.gaji_batas_upah_bpjs !== undefined) {
					isi.push(['gaji_batas_upah_bpjs', data.gaji_batas_upah_bpjs]);
				}
				if (data.tunjangan_harian !== undefined) isi.push(['tunjangan_harian', data.tunjangan_harian]);
				if (isi.length === 0) {
					throw new BukuError(
						'tidak_ada_perubahan',
						'Tidak ada angka yang diisi. Sebut minimal satu: gaji_hari_kerja, gaji_batas_upah_bpjs, atau tunjangan_harian.',
					);
				}

				for (const [kunci, nilai] of isi) simpanPengaturan(pengguna.usaha_id, kunci, String(nilai));

				// Pengaturan kosong tersimpan sebagai string kosong, jadi cek
				// kekosongan dulu supaya bawaan tidak berubah jadi 0.
				const angka = (kunci: string, bawaan: number) => {
					const teks = String(bacaPengaturan(pengguna.usaha_id, kunci) ?? '').trim();
					if (teks === '') return bawaan;
					const n = Number(teks);
					return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : bawaan;
				};
				return {
					output: {
						ok: true,
						gaji_hari_kerja: angka('gaji_hari_kerja', 25),
						gaji_batas_upah_bpjs: angka('gaji_batas_upah_bpjs', 10_000_000),
						tunjangan_harian: angka('tunjangan_harian', 0),
						teks: `Pengaturan gaji disimpan: ${isi
							.map(([kunci, nilai]) => `${kunci} = ${nilai}`)
							.join(', ')}. Angka baru berlaku di jalankan_gaji berikutnya.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function konfirmasiGajiTool(jid: string) {
	return defineTool({
		name: 'konfirmasi_gaji',
		description:
			'Finalkan gaji satu bulan dan posting jurnalnya. HANYA pemilik, dan hanya setelah pemilik menyatakan setuju atas pratinjau. Tool menghitung ulang dengan argumen yang sama seperti jalankan_gaji, menulis rincian gaji, lalu membuat satu jurnal gaji yang balance. Setelah final, gaji bulan itu tidak bisa diubah; kekeliruan diselesaikan lewat penyesuaian di periode berikutnya. Jangan memanggil tanpa persetujuan tegas pemilik, dan jangan menjanjikan bahwa pajak sudah benar: BPJS dan PPh 21 tetap estimasi.',
		input: v.object({
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
			penyesuaian: v.optional(
				v.array(
					v.object({
						karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
						pph21: v.optional(NOMINAL),
						potongan_lain: v.optional(NOMINAL),
					}),
				),
			),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const periode = periodeAtauBulanIni(data.periode);
				const { penyesuaian } = bacaPenyesuaian(pengguna.usaha_id, data.penyesuaian);
				const hasil = konfirmasiGaji({
					usahaId: pengguna.usaha_id,
					oleh: jid,
					periode,
					penyesuaian,
				});
				return {
					output: {
						ok: true,
						periode: hasil.payroll.periode,
						nomor: hasil.payroll.nomor,
						jurnal: hasil.jurnal.nomor,
						jumlah_karyawan: hasil.baris.length,
						total_bruto: hasil.payroll.total_bruto,
						total_potongan: hasil.payroll.total_potongan,
						total_neto: hasil.payroll.total_neto,
						catatan_estimasi:
							'BPJS dan PPh 21 adalah estimasi, bukan hitungan resmi dan bukan bukti kepatuhan pajak.',
						teks: hasil.teks,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function rekapGajiTool(jid: string) {
	return defineTool({
		name: 'rekap_gaji',
		description:
			'Tampilkan ringkasan gaji satu bulan: per karyawan neto, total bruto, total potongan, dan total neto. Pakai saat pemilik/admin bertanya "total gaji bulan ini" atau ingin melihat gaji yang sudah difinalkan. Kalau bulan itu belum difinalkan, hasilnya adalah pratinjau. Sebut angkanya apa adanya; jangan menjumlah sendiri.',
		input: v.object({
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const periode = periodeAtauBulanIni(data.periode);
				const hasil = rekapGaji(pengguna.usaha_id, periode);
				return {
					output: {
						ok: true,
						periode: hasil.periode,
						final: hasil.final,
						nomor: hasil.nomor,
						total_bruto: hasil.total_bruto,
						total_potongan: hasil.total_potongan,
						total_neto: hasil.total_neto,
						baris: hasil.baris.map((b) => ({ nama: b.nama, neto: b.neto })),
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
// Ekspor rekap gaji
// ---------------------------------------------------------------------------

// Satu dokumen untuk semua karyawan; angkanya dari rekapGaji() lewat
// dokumenRekapGaji(), jadi tidak ada hitungan kedua. Berkas masuk antrean
// yang sama dengan slip dan laporan.
export function eksporGajiTool(jid: string) {
	return defineTool({
		name: 'ekspor_gaji',
		description:
			'Buat file rekap gaji satu bulan (XLSX, PDF, atau CSV) berisi tabel semua karyawan: nama, hadir, alfa, lembur, gaji pokok, tunjangan, bruto, potongan, neto, dan baris TOTAL, lalu masukkan ke antrean kirim ke nomor pemilik/admin yang meminta. Angkanya sama persis dengan rekap_gaji; kalau bulan belum difinalkan judul file bertanda PRATINJAU. Pakai saat user minta "Excel rekap gaji", "rekap gaji PDF", atau file gaji untuk akuntan. Bukan untuk slip per karyawan (pakai slip_gaji). Setelah berhasil sebut nama file dari tool; jangan bilang sudah diterima.',
		input: v.object({
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
			format: v.optional(v.picklist(['xlsx', 'pdf', 'csv'])),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const periode = periodeAtauBulanIni(data.periode);
				const format = data.format ?? 'xlsx';
				if (format !== 'xlsx' && format !== 'pdf' && format !== 'csv') {
					throw new BukuError(
						'format_tidak_didukung',
						'Rekap gaji hanya bisa XLSX, PDF, atau CSV.',
					);
				}
				const hasil = await buatEkspor({
					usaha: { id: pengguna.usaha_id, nama: pengguna.usaha.nama },
					jenis: 'rekap_gaji',
					format,
					dari: `${periode}-01`,
					sampai: akhirBulan(`${periode}-01`),
				});

				const antrean = antreBerkas(jid, {
					berkas: hasil.berkas.berkas,
					jenis: 'dokumen',
					nama: hasil.berkas.nama,
					teks: `${hasil.dokumen.judul} ${hasil.dokumen.periode}`,
				});

				const pratinjau = hasil.dokumen.judul.includes('PRATINJAU');
				return {
					output: {
						ok: true,
						periode,
						final: !pratinjau,
						pratinjau,
						format,
						nama_berkas: hasil.berkas.nama,
						ukuran: hasil.berkas.ukuran,
						antrean_id: antrean.id,
						teks: `${hasil.teks} Nama berkasnya ${hasil.berkas.nama}.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// Slip gaji
// ---------------------------------------------------------------------------

async function siapkanSlip(
	pengguna: KonteksPengguna,
	karyawan: Karyawan,
	periode: string,
	format: 'pdf' | 'png',
) {
	const payroll = payrollPeriode(pengguna.usaha_id, periode);
	if (!payroll) {
		throw new BukuError(
			'belum_final',
			`Gaji ${bulanPanjang(periode)} belum difinalkan. Jalankan dan finalkan gaji dulu sebelum membuat slip.`,
		);
	}
	const baris = barisPayroll(payroll.id).find((b) => b.karyawan_id === karyawan.id);
	if (!baris) {
		throw new BukuError(
			'baris_tidak_ada',
			`${karyawan.nama} tidak ada di rincian gaji ${bulanPanjang(periode)}.`,
		);
	}

	const dok = dokumenSlipGaji(
		{
			namaUsaha: pengguna.usaha.nama,
			nama: karyawan.nama,
			jabatan: karyawan.jabatan,
			nip: karyawan.nip,
			periode,
			nomorPayroll: payroll.nomor,
		},
		{
			karyawan_id: karyawan.id,
			nama: karyawan.nama,
			hari_hadir: baris.hari_hadir,
			hari_alfa: baris.hari_alfa,
			jam_lembur: baris.jam_lembur,
			menit_lembur: baris.jam_lembur * 60,
			gaji_pokok: baris.gaji_pokok,
			tunjangan: baris.tunjangan,
			tunjangan_harian: baris.tunjangan_harian,
			lembur: baris.lembur,
			bruto: baris.bruto,
			potongan_absensi: baris.potongan_absensi,
			pinjaman: baris.pinjaman,
			bpjs_karyawan: baris.bpjs_karyawan,
			bpjs_pemberi: baris.bpjs_pemberi,
			pph21: baris.pph21,
			potongan_lain: baris.potongan_lain,
			neto: baris.neto,
			catatan: baris.catatan ? baris.catatan.split('; ').filter(Boolean) : [],
		},
	);

	const hasil = await buatSlip(pengguna.usaha_id, dok, format);
	return { payroll, baris, dok, hasil };
}

export function slipGajiTool(jid: string) {
	return defineTool({
		name: 'slip_gaji',
		description:
			'Buat slip gaji PDF atau PNG untuk satu karyawan pada bulan yang sudah difinalkan, lalu masukkan ke antrean kirim ke nomor pemilik/admin yang meminta (BUKAN ke karyawan). Pakai saat pemilik/admin minta slip untuk dilihat atau diteruskan sendiri. Untuk mengirim ke karyawan, pakai kirim_slip. Kalau bulan belum difinalkan, tool menolak. Sebut nama file dari tool; jangan mengarang isi slip.',
		input: v.object({
			karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
			format: v.optional(v.picklist(['pdf', 'png'])),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const karyawan = cariKaryawanWajib(pengguna.usaha_id, data.karyawan);
				const periode = periodeAtauBulanIni(data.periode);
				const format = data.format ?? 'pdf';
				const { hasil } = await siapkanSlip(pengguna, karyawan, periode, format);

				const antrean = antreBerkas(jid, {
					berkas: hasil.berkas.berkas,
					jenis: format === 'png' ? 'gambar' : 'dokumen',
					nama: hasil.berkas.nama,
					teks: `Slip gaji ${karyawan.nama} â€” ${bulanPanjang(periode)}`,
				});

				return {
					output: {
						ok: true,
						karyawan: karyawan.nama,
						periode,
						format,
						nama_berkas: hasil.berkas.nama,
						ukuran: hasil.berkas.ukuran,
						antrean_id: antrean.id,
						catatan_estimasi:
							'BPJS dan PPh 21 di slip adalah estimasi, bukan hitungan resmi.',
						teks: `Slip gaji ${karyawan.nama} ${bulanPanjang(periode)} siap (${
							format.toUpperCase()
						}). File ${hasil.berkas.nama} masuk antrean kirim.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function kirimSlipTool(jid: string) {
	return defineTool({
		name: 'kirim_slip',
		description:
			'Kirim slip gaji ke nomor WhatsApp karyawan itu sendiri. Hanya pemilik. Tool menolak kalau karyawan belum punya nomor atau nomornya belum terverifikasi â€” slip tidak boleh dikirim ke nomor yang belum memverifikasi kode. Slip tidak memuat nomor rekening. Kalau belum tahu siapa yang sudah terverifikasi, panggil daftar_karyawan dulu. Sebut nama karyawan dan bahwa slip masuk antrean kirim; jangan bilang sudah diterima.',
		input: v.object({
			karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
			format: v.optional(v.picklist(['pdf', 'png'])),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const karyawan = cariKaryawanWajib(pengguna.usaha_id, data.karyawan);
				const periode = periodeAtauBulanIni(data.periode);

				if (!karyawan.jid) {
					throw new BukuError(
						'nomor_belum_ada',
						`${karyawan.nama} belum punya nomor WhatsApp terdaftar. Tambahkan nomornya dengan ubah_karyawan.`,
					);
				}
				if (!statusVerifikasi(pengguna.usaha_id, karyawan.jid)) {
					throw new BukuError(
						'belum_terverifikasi',
						`Nomor ${karyawan.nama} belum terverifikasi. Slip hanya dikirim ke nomor yang sudah memverifikasi kode; minta karyawan itu menghubungi bot dan memasukkan kodenya.`,
					);
				}

				const format = data.format ?? 'pdf';
				const { hasil } = await siapkanSlip(pengguna, karyawan, periode, format);

				const antrean = antreBerkas(karyawan.jid, {
					berkas: hasil.berkas.berkas,
					jenis: format === 'png' ? 'gambar' : 'dokumen',
					nama: hasil.berkas.nama,
					teks: `Slip gaji ${bulanPanjang(periode)}`,
				});

				return {
					output: {
						ok: true,
						karyawan: karyawan.nama,
						periode,
						format,
						nama_berkas: hasil.berkas.nama,
						antrean_id: antrean.id,
						catatan_estimasi:
							'BPJS dan PPh 21 di slip adalah estimasi, bukan hitungan resmi.',
						teks: `Slip gaji ${karyawan.nama} ${bulanPanjang(periode)} masuk antrean kirim ke nomor karyawan yang sudah terverifikasi.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// Sisi karyawan
// ---------------------------------------------------------------------------

export function slipSayaTool(jid: string) {
	return defineTool({
		name: 'slip_saya',
		description:
			'Tampilkan slip gaji milik nomor ini sendiri untuk satu bulan, atau minta file slip dikirim ke chat ini. Hanya untuk karyawan yang sudah terverifikasi. Jangan pernah memakai tool ini untuk melihat gaji orang lain; kalau user bertanya gaji karyawan lain, jelaskan bahwa itu hanya bisa dilihat pemilik. Bulan "YYYY-MM"; kosong berarti bulan terakhir yang sudah difinalkan.',
		input: v.object({
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
			format: v.optional(v.picklist(['pdf', 'png'])),
		}),
		async run({ data }) {
			try {
				const pengguna = peranBuku(jid);
				if (!pengguna) {
					throw new BukuError('belum_terdaftar', 'Nomor ini belum terdaftar di pembukuan usaha mana pun.');
				}
				const karyawan = karyawanDariJid(pengguna.usaha_id, jid);
				if (!karyawan) {
					throw new BukuError(
						'karyawan_tidak_ada',
						'Nomor ini belum terdaftar sebagai karyawan, jadi belum ada slip untuknya.',
					);
				}
				if (!statusVerifikasi(pengguna.usaha_id, jid)) {
					throw new BukuError(
						'belum_terverifikasi',
						'Nomor ini belum terverifikasi. Minta kode verifikasi dulu, lalu masukkan 6 angkanya.',
					);
				}

				const periode = data.periode
					? validasiBulan(data.periode)
					: (daftarPayroll(pengguna.usaha_id, 1)[0]?.periode ??
						tanggalWib().slice(0, 7));

				const payroll = payrollPeriode(pengguna.usaha_id, periode);
				if (!payroll) {
					throw new BukuError(
						'belum_final',
						`Gaji ${bulanPanjang(periode)} belum difinalkan, jadi slip belum tersedia.`,
					);
				}
				const baris = barisPayrollKaryawan(pengguna.usaha_id, karyawan.id, periode);
				if (!baris) {
					throw new BukuError(
						'baris_tidak_ada',
						`Tidak ada rincian gaji untuk nomor ini pada ${bulanPanjang(periode)}.`,
					);
				}

				const identitas = {
					namaUsaha: pengguna.usaha.nama,
					nama: karyawan.nama,
					jabatan: karyawan.jabatan,
					nip: karyawan.nip,
					periode,
					nomorPayroll: payroll.nomor,
				};

				if (!data.format) {
					const barisGaji = {
						karyawan_id: karyawan.id,
						nama: karyawan.nama,
						hari_hadir: baris.baris.hari_hadir,
						hari_alfa: baris.baris.hari_alfa,
						jam_lembur: baris.baris.jam_lembur,
						menit_lembur: baris.baris.jam_lembur * 60,
						gaji_pokok: baris.baris.gaji_pokok,
						tunjangan: baris.baris.tunjangan,
						tunjangan_harian: baris.baris.tunjangan_harian,
						lembur: baris.baris.lembur,
						bruto: baris.baris.bruto,
						potongan_absensi: baris.baris.potongan_absensi,
						pinjaman: baris.baris.pinjaman,
						bpjs_karyawan: baris.baris.bpjs_karyawan,
						bpjs_pemberi: baris.baris.bpjs_pemberi,
						pph21: baris.baris.pph21,
						potongan_lain: baris.baris.potongan_lain,
						neto: baris.baris.neto,
						catatan: baris.baris.catatan ? baris.baris.catatan.split('; ').filter(Boolean) : [],
					};
					return {
						output: {
							ok: true,
							periode,
							nama: karyawan.nama,
							bruto: baris.baris.bruto,
							potongan: baris.baris.bruto - baris.baris.neto,
							neto: baris.baris.neto,
							catatan_estimasi:
								'BPJS dan PPh 21 adalah estimasi, bukan hitungan resmi.',
							teks: teksSlip(identitas, barisGaji),
						},
					};
				}

				const format = data.format;
				const { hasil } = await siapkanSlip(pengguna, karyawan, periode, format);
				const antrean = antreBerkas(jid, {
					berkas: hasil.berkas.berkas,
					jenis: format === 'png' ? 'gambar' : 'dokumen',
					nama: hasil.berkas.nama,
					teks: `Slip gaji ${bulanPanjang(periode)}`,
				});

				return {
					output: {
						ok: true,
						periode,
						format,
						nama_berkas: hasil.berkas.nama,
						antrean_id: antrean.id,
						catatan_estimasi:
							'BPJS dan PPh 21 di slip adalah estimasi, bukan hitungan resmi.',
						teks: `Slip gaji ${bulanPanjang(periode)} siap dan masuk antrean kirim ke chat ini.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function pinjamanSayaTool(jid: string) {
	return defineTool({
		name: 'pinjaman_saya',
		description:
			'Tampilkan sisa pinjaman/kasbon milik nomor ini sendiri beserta cicilannya. Hanya untuk karyawan terverifikasi; jangan menampilkan pinjaman orang lain. Sebut angka dari tool apa adanya.',
		input: v.object({}),
		async run() {
			try {
				const pengguna = peranBuku(jid);
				if (!pengguna) {
					throw new BukuError('belum_terdaftar', 'Nomor ini belum terdaftar di pembukuan usaha mana pun.');
				}
				const karyawan = karyawanDariJid(pengguna.usaha_id, jid);
				if (!karyawan) {
					throw new BukuError(
						'karyawan_tidak_ada',
						'Nomor ini belum terdaftar sebagai karyawan, jadi belum ada pinjaman untuknya.',
					);
				}
				if (!statusVerifikasi(pengguna.usaha_id, jid)) {
					throw new BukuError(
						'belum_terverifikasi',
						'Nomor ini belum terverifikasi. Minta kode verifikasi dulu, lalu masukkan 6 angkanya.',
					);
				}

				const daftar = pinjamanAktif(karyawan.id);
				const sisa = totalSisaPinjaman(karyawan.id);
				return {
					output: {
						ok: true,
						nama: karyawan.nama,
						sisa_total: sisa,
						jumlah_pinjaman: daftar.length,
						pinjaman: daftar.map((p) => ({
							tanggal: p.tanggal,
							pokok: p.pokok,
							sisa: p.sisa,
							cicilan_per_bulan: p.cicilan_per_bulan,
						})),
						teks:
							daftar.length === 0
								? 'Tidak ada pinjaman aktif atas nama nomor ini.'
								: [
										`Sisa pinjaman: ${rupiah(sisa)}.`,
										...daftar.map(
											(p) =>
												`- ${p.tanggal}: pokok ${rupiah(p.pokok)}, sisa ${rupiah(
													p.sisa,
												)}, cicilan ${rupiah(p.cicilan_per_bulan)} per bulan`,
										),
									].join('\n'),
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// Verifikasi karyawan
// ---------------------------------------------------------------------------

export function verifikasiKaryawanTool(jid: string) {
	return defineTool({
		name: 'verifikasi_karyawan',
		description:
			'Cocokkan kode 6 digit yang dikirim ke nomor ini. Dipakai karyawan untuk membuktikan bahwa nomor WhatsApp ini benar miliknya, sehingga slip gaji boleh dikirim. Tanpa argumen: tool mengirim kode baru ke chat ini. Dengan argumen kode: tool mencocokkan kode itu. Kode berlaku 48 jam dan maksimal 3 percobaan. Jangan menebak kode dan jangan meminta kode orang lain; kalau user bukan pemilik nomor karyawan itu, jelaskan bahwa verifikasi harus dilakukan dari nomor karyawan sendiri.',
		input: v.object({
			kode: v.optional(v.pipe(v.string(), v.maxLength(12))),
		}),
		async run({ data }) {
			try {
				const pengguna = peranBuku(jid);
				if (!pengguna) {
					throw new BukuError('belum_terdaftar', 'Nomor ini belum terdaftar di pembukuan usaha mana pun.');
				}

				if (data.kode?.trim()) {
					const hasil = verifikasiKode(pengguna.usaha_id, jid, data.kode);
					return {
						output: {
							ok: hasil.berhasil,
							terverifikasi: hasil.berhasil,
							...(hasil.sisa_percobaan !== undefined
								? { sisa_percobaan: hasil.sisa_percobaan }
								: {}),
							...(hasil.berhasil
								? {}
								: { kode: 'kode_tidak_cocok', alasan: hasil.teks }),
							teks: hasil.teks,
						},
					};
				}

				const { kode, hasil } = buatKodeVerifikasi(pengguna.usaha_id, jid);
				if (!hasil.terkirim || !kode) {
					return {
						output: {
							ok: false,
							kode: 'tunggu',
							alasan: hasil.teks,
							...(hasil.sisa_detik !== undefined ? { sisa_detik: hasil.sisa_detik } : {}),
							teks: hasil.teks,
						},
					};
				}

				// Kode dikirim lewat antrean yang sama dengan pesan lain. Kode
				// TIDAK dimasukkan ke hasil tool, supaya model tidak pernah
				// melihatnya dan tidak bisa menyebutkannya di chat.
				antreKirim(jid, `Kode verifikasi kamu: ${kode}\nBerlaku 48 jam. Jangan berikan kode ini ke siapa pun.`);

				return {
					output: {
						ok: true,
						terkirim: true,
						kedaluwarsa: hasil.kedaluwarsa,
						teks: 'Kode verifikasi sudah dikirim ke chat ini. Masukkan 6 angka dari pesan itu untuk menyelesaikan verifikasi.',
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// Dipakai uji dan dokumentasi: daftar tool gaji per tingkat akses. Pemasangan
// sebenarnya ada di agent.ts, yang memasang satu per satu supaya jelas.
export const TOOL_GAJI_KELOLA = [
	'tambah_karyawan',
	'tambah_karyawan_batch',
	'impor_karyawan',
	'ubah_karyawan',
	'daftar_karyawan',
	'catat_absensi',
	'catat_lembur',
	'catat_pinjaman',
	'jalankan_gaji',
	'rekap_gaji',
	'ekspor_gaji',
	'slip_gaji',
	'kirim_slip',
];

export const TOOL_GAJI_PEMILIK = [
	'tambah_karyawan',
	'tambah_karyawan_batch',
	'impor_karyawan',
	'ubah_karyawan',
	'catat_pinjaman',
	'atur_gaji',
	'konfirmasi_gaji',
	'kirim_slip',
];

export const TOOL_GAJI_KARYAWAN = ['verifikasi_karyawan', 'slip_saya', 'pinjaman_saya'];

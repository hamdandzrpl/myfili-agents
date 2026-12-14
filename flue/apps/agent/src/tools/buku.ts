import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import {
	BukuError,
	catatAudit,
	denganTransaksi,
	koneksiBuku,
	waktuIso,
} from '../buku/db.ts';
import {
	aksesBuku,
	akunDariKode,
	cariAkun,
	cariAkunKas,
	cariKategori,
	daftarBukuMilik,
	konteksKeuangan,
	peranBuku,
	pilihBuku,
	seedCoa,
} from '../buku/akun.ts';
import {
	cariJurnal,
	koreksiJurnal,
	postingJurnal,
	totalJurnal,
} from '../buku/jurnal.ts';
import {
	arusKas,
	cariTransaksi,
	labaRugi,
	neraca,
	rekapHarian,
	rekapPeriode,
	rentangBulanIni,
	saldoAkun,
	saldoKas,
} from '../buku/laporan.ts';
import { saldoAwal } from '../buku/administrasi.ts';
import {
	bacaFaktur,
	catatFaktur,
	fakturTerbuka,
	lunasiFaktur,
	KODE_HUTANG_USAHA,
	KODE_PIUTANG_USAHA,
} from '../buku/faktur.ts';
import { akhirBulan, awalBulan, rupiah, validasiTanggal } from '../buku/format.ts';
import { buatEkspor } from '../buku/ekspor/laporan.ts';
import { tandaiDashboard } from '../buku/dashboard.ts';
import { antreBerkas } from '../notifikasi.ts';
import { tanggalWib } from '../waktu.ts';

// Tool pembukuan untuk model. Kode hanya mengeksekusi argumen; model memilih
// kapan memanggil, kategori apa, dan bagaimana menjelaskan hasilnya. Semua
// total dihitung modul buku, bukan model.
//
// Bentuk tool: flue docs read guide/tools (defineTool, useTool).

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

const NOMINAL = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(1),
	v.maxValue(999_999_999_999),
);

function tanggalAtauHariIni(nilai: string | undefined): string {
	return validasiTanggal(nilai ?? tanggalWib());
}

function rentangAtauBulanIni(dari?: string, sampai?: string): { dari: string; sampai: string } {
	const bawaan = rentangBulanIni();
	const a = validasiTanggal(dari ?? (sampai ? awalBulan(validasiTanggal(sampai)) : bawaan.dari));
	const b = validasiTanggal(sampai ?? (dari ? akhirBulan(validasiTanggal(dari)) : bawaan.sampai));
	return { dari: a, sampai: b };
}

// ---------------------------------------------------------------------------
// atur_usaha
// ---------------------------------------------------------------------------

// Catat saldo awal kas/bank lewat jalur saldoAwal yang sudah ada, supaya
// aturan jurnal tetap satu tempat. Dipakai atur_usaha (setup satu langkah).
function catatSaldoAwalKas(
	usahaId: number,
	jid: string,
	jumlah: number,
	akunKas?: string,
): { nomor: string; akun: string } {
	const kas = cariAkunKas(usahaId, akunKas);
	if (!kas.akun) {
		throw new BukuError(
			'akun_tidak_dikenal',
			kas.alasan ?? `Akun kas "${akunKas}" tidak dikenal.`,
			{ pilihan: kas.pilihan },
		);
	}
	const hasil = saldoAwal({
		usaha_id: usahaId,
		oleh: jid,
		tanggal: tanggalWib(),
		akun: [{ akun: kas.akun, jumlah }],
	});
	return { nomor: hasil.jurnal.nomor, akun: `${kas.akun.nama} (${kas.akun.kode})` };
}

export function aturUsahaTool(jid: string) {
	return defineTool({
		name: 'atur_usaha',
		description:
			'Buat buku baru atau perbarui profil buku yang sedang aktif untuk nomor ini, lalu siapkan daftar akun dan kategori pembukuan. Panggil saat user meminta mengaktifkan pembukuan atau menyebut nama buku pertama kali. Nomor yang membuat buku menjadi pemilik buku itu. Satu nomor boleh punya beberapa buku terpisah (misalnya buku usaha dan buku pribadi): kalau user minta buku BARU, panggil dengan "baru" = true dan sebut "tipe_buku". Nomor yang terdaftar sebagai admin/akuntan di buku orang lain JUGA boleh membuat buku sendiri dengan "baru" = true; yang tidak boleh bagi mereka hanya mengubah profil buku bersama. Tanpa "baru", tool ini hanya mengubah profil buku yang sedang aktif dan itu hanya untuk pemiliknya. Cukup tanyakan nama bukunya dan berapa uang di kas/bank sekarang; isi "saldo_awal" dengan angka itu supaya buku langsung siap dipakai. Jangan menanyakan jenis usaha, PKP, atau NPWP. Kalau saldo_awal kosong, buku tetap dibuat dan saldo bisa dicatat belakangan lewat saldo_awal.',
		input: v.object({
			nama: v.pipe(v.string(), v.minLength(2), v.maxLength(120)),
			saldo_awal: v.optional(
				v.pipe(v.number(), v.integer(), v.maxValue(999_999_999_999)),
			),
			akun_kas: v.optional(v.pipe(v.string(), v.maxLength(80))),
			jenis_usaha: v.optional(v.picklist(['dagang', 'jasa', 'campuran'])),
			pkp: v.optional(v.boolean()),
			npwp: v.optional(v.pipe(v.string(), v.maxLength(30))),
			baru: v.optional(v.boolean()),
			tipe_buku: v.optional(v.picklist(['usaha', 'pribadi'])),
		}),
		async run({ data }) {
			try {
				const akses = aksesBuku(jid);
				const nama = data.nama.trim();
				if (nama.length < 2) {
					throw new BukuError('nama_tidak_valid', 'Nama usaha minimal 2 karakter.');
				}
				const tahun = tanggalWib().slice(0, 4);
				const tipe = data.tipe_buku ?? 'usaha';

				const buatBuku = () =>
					denganTransaksi(() => {
						const k = koneksiBuku();
						const simpan = k
							.prepare(
								`INSERT INTO usaha
								   (nama, pemilik_jid, jenis_usaha, npwp, pkp, tarif_ppn_bp,
								    zona, tahun_buku_mulai, dibuat, tipe_buku)
								 VALUES (?, ?, ?, ?, ?, 1100, 'Asia/Jakarta', ?, ?, ?)`,
							)
							.run(
								nama,
								jid,
								data.jenis_usaha ?? 'campuran',
								data.npwp?.trim() || null,
								data.pkp ? 1 : 0,
								`${tahun}-01-01`,
								waktuIso(),
								tipe,
							);
						const usahaId = Number(simpan.lastInsertRowid);
						const seed = seedCoa(usahaId);
						k.prepare(
							`INSERT INTO pengguna (usaha_id, jid, nama, peran, aktif, terverifikasi, dibuat)
							 VALUES (?, ?, ?, 'pemilik', 1, 1, ?)`,
						).run(usahaId, jid, null, waktuIso());
						catatAudit({
							usaha_id: usahaId,
							jid,
							aksi: 'usaha:buat',
							entitas: 'usaha',
							entitas_id: usahaId,
							data: {
								nama,
								tipe_buku: tipe,
								jenis_usaha: data.jenis_usaha ?? 'campuran',
								pkp: Boolean(data.pkp),
								akun: seed.akun,
								kategori: seed.kategori,
							},
						});
						// Saldo awal ikut transaksi yang sama: kalau gagal, buku juga
						// tidak terbentuk setengah jadi.
						const saldo =
							data.saldo_awal === undefined
								? undefined
								: catatSaldoAwalKas(usahaId, jid, data.saldo_awal, data.akun_kas);
						// Buku baru langsung dipakai nomor ini, supaya balasan
						// berikutnya tidak mencampur dengan buku lama.
						k.prepare(
							`INSERT INTO buku_aktif (jid, usaha_id) VALUES (?, ?)
							 ON CONFLICT(jid) DO UPDATE SET usaha_id = excluded.usaha_id`,
						).run(jid, usahaId);
						return { usahaId, seed, saldo };
					});

				const jawabBukuBaru = (hasil: ReturnType<typeof buatBuku>, bukuBaru: boolean) => {
					const saldoTeks = hasil.saldo
						? `Saldo awal ${rupiah(data.saldo_awal!)} tercatat sebagai ${hasil.saldo.nomor} di ${hasil.saldo.akun}.`
						: 'Saldo awal belum dicatat.';
					const langkah = hasil.saldo
						? 'Langkah berikutnya: catat pemasukan atau pengeluaran pertama.'
						: 'Langkah berikutnya: tanyakan berapa uang di kas/bank sekarang, lalu catat lewat saldo_awal.';
					return {
						output: {
							ok: true,
							buku_baru: bukuBaru,
							usaha_id: hasil.usahaId,
							nama,
							tipe_buku: tipe,
							peran: 'pemilik',
							jumlah_akun: hasil.seed.akun,
							jumlah_kategori: hasil.seed.kategori,
							kas_default: 'Kas (1101)',
							saldo_awal: hasil.saldo?.nomor ?? null,
							saldo_kas: hasil.saldo ? data.saldo_awal : null,
							teks: `Buku "${nama}" siap dipakai dan sekarang aktif. ${saldoTeks} ${langkah}`,
						},
					};
				};

				if (!akses.ada_usaha) {
					return jawabBukuBaru(buatBuku(), false);
				}

				if (!akses.terdaftar) {
					throw new BukuError(
						'usaha_sudah_ada',
						'Buku sudah terdaftar untuk nomor lain. Hanya pemilik yang bisa mengubah profilnya.',
					);
				}
				// Membuat buku baru selalu boleh untuk nomor terdaftar: pembuatnya
				// langsung jadi pemilik buku itu. Yang tetap hanya-pemilik adalah
				// mengubah profil buku yang SUDAH ada, karena itu menyentuh buku
				// bersama. Dulu keduanya digerbang sama, sehingga admin yang
				// didaftarkan di buku orang lain terkunci dan tidak bisa punya
				// buku sendiri.
				if (!data.baru && akses.peran !== 'pemilik') {
					throw new BukuError(
						'usaha_sudah_ada',
						'Hanya pemilik yang bisa mengubah profil buku. Untuk membuat buku BARU milik Anda sendiri, panggil lagi dengan baru: true.',
					);
				}

				if (data.baru) {
					const punya = daftarBukuMilik(jid).map((b) => b.usaha.nama.trim().toLowerCase());
					if (punya.includes(nama.toLowerCase())) {
						throw new BukuError(
							'buku_sudah_ada',
							`Nomor ini sudah punya buku bernama "${nama}". Pilih nama lain.`,
						);
					}
					return jawabBukuBaru(buatBuku(), true);
				}

				const lama = akses.pengguna!.usaha;
				const baru = {
					nama,
					jenis_usaha: data.jenis_usaha ?? lama.jenis_usaha,
					npwp: data.npwp === undefined ? lama.npwp : data.npwp.trim() || null,
					pkp: data.pkp === undefined ? Boolean(lama.pkp) : data.pkp,
					tipe_buku: data.tipe_buku ?? lama.tipe_buku ?? 'usaha',
				};
				denganTransaksi(() => {
					koneksiBuku()
						.prepare(
							`UPDATE usaha SET nama = ?, jenis_usaha = ?, npwp = ?, pkp = ?, tipe_buku = ?
							 WHERE id = ?`,
						)
						.run(
							baru.nama,
							baru.jenis_usaha,
							baru.npwp,
							baru.pkp ? 1 : 0,
							baru.tipe_buku,
							lama.id,
						);

					catatAudit({
						usaha_id: lama.id,
						jid,
						aksi: 'usaha:ubah',
						entitas: 'usaha',
						entitas_id: lama.id,
						data: {
							sebelum: {
								nama: lama.nama,
								jenis_usaha: lama.jenis_usaha,
								npwp: lama.npwp,
								pkp: Boolean(lama.pkp),
								tipe_buku: lama.tipe_buku,
							},
							sesudah: baru,
						},
					});
				});

				return {
					output: {
						ok: true,
						sudah_ada: true,
						usaha_id: lama.id,
						nama: baru.nama,
						tipe_buku: baru.tipe_buku,
						jenis_usaha: baru.jenis_usaha,
						pkp: baru.pkp,
						npwp: baru.npwp,
						kas_default: 'Kas (1101)',
						teks: `Profil buku "${baru.nama}" diperbarui.${
							data.saldo_awal === undefined
								? ''
								: ' Saldo awal tidak diubah di sini; kalau belum pernah dicatat, pakai saldo_awal.'
						}`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// daftar_buku / pilih_buku (Sesi E)
// ---------------------------------------------------------------------------

export function daftarBukuTool(jid: string) {
	return defineTool({
		name: 'daftar_buku',
		description:
			'Tampilkan semua buku yang terdaftar untuk nomor WhatsApp ini: nama, tipe (usaha atau pribadi), saldo kas sekarang, dan mana yang sedang aktif. Panggil saat user bertanya buku apa saja yang dia punya, atau saat perlu memastikan buku mana yang aktif sebelum mencatat. Jangan mengarang nama buku; sebutkan persis yang dikembalikan tool ini.',
		input: v.object({}),
		async run() {
			try {
				const milik = daftarBukuMilik(jid);
				if (milik.length === 0) {
					return {
						output: {
							ok: true,
							jumlah: 0,
							buku: [],
							teks: 'Nomor ini belum punya buku.',
						},
					};
				}
				const aktif = peranBuku(jid)?.usaha_id;
				const buku = milik.map((b) => {
					const kas = saldoKas(b.usaha.id);
					return {
						usaha_id: b.usaha.id,
						nama: b.usaha.nama,
						tipe_buku: b.usaha.tipe_buku ?? 'usaha',
						peran: b.peran,
						saldo_kas: kas.total,
						aktif: b.usaha.id === aktif,
					};
				});
				const baris = buku.map(
					(b) =>
						`- ${b.nama} (${b.tipe_buku === 'pribadi' ? 'pribadi' : 'usaha'}) — kas ${rupiah(
							b.saldo_kas,
						)}${b.aktif ? ' — *aktif*' : ''}`,
				);
				return {
					output: {
						ok: true,
						jumlah: buku.length,
						aktif: buku.find((b) => b.aktif)?.nama ?? null,
						buku,
						teks: `Buku nomor ini:\n${baris.join('\n')}`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function pilihBukuTool(jid: string) {
	return defineTool({
		name: 'pilih_buku',
		description:
			'Ganti buku yang sedang aktif untuk nomor ini. Sebut nama buku (atau id-nya kalau user menyebut angka). Hanya buku milik nomor ini yang bisa dipilih. Setelah pindah buku, SEMUA laporan, jurnal, dan gaji mengikuti buku itu. Jangan memilih buku tanpa permintaan jelas dari user, dan jangan pernah memindahkan transaksi antar buku.',
		input: v.object({
			nama: v.optional(v.pipe(v.string(), v.maxLength(120))),
			id: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
		}),
		async run({ data }) {
			try {
				if (!data.nama && data.id === undefined) {
					throw new BukuError('acuan_kosong', 'Sebut nama atau id buku yang mau dipilih.');
				}
				const milik = daftarBukuMilik(jid);
				if (milik.length === 0) {
					throw new BukuError('belum_terdaftar', 'Nomor ini belum terdaftar di buku mana pun.');
				}
				const hasil = pilihBuku(jid, { nama: data.nama, id: data.id });
				return {
					output: {
						ok: true,
						usaha_id: hasil.usaha.id,
						nama: hasil.usaha.nama,
						tipe_buku: hasil.usaha.tipe_buku ?? 'usaha',
						peran: hasil.peran,
						teks: `Sekarang aktif buku "${hasil.usaha.nama}". Semua catatan dan laporan berikutnya memakai buku ini.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// catat_transaksi
// ---------------------------------------------------------------------------

// Perkiraan saldo satu akun kas SETELAH transaksi ini, tanpa menulis apa pun.
// Dihitung dari saldo akun itu per tanggal transaksi (inklusif) ditambah efek
// transaksi. Dipakai catat_transaksi dan catat_penjualan untuk menolak
// transaksi yang membuat kas/bank minus sebelum jurnalnya terbentuk.
function saldoSetelah(usahaId: number, kode: string, tanggal: string, delta: number) {
	const posisi = saldoKas(usahaId, tanggal);
	const akun = posisi.per_akun.find((a) => a.kode === kode);
	const sebelum = Number(akun?.saldo ?? 0);
	return { saldo_sebelum: sebelum, saldo_sesudah: sebelum + delta };
}

// Saran sekali saja saat pengeluaran dicatat padahal saldo awal belum ada.
// Hanya muncul pada transaksi kas PERTAMA buku ini, supaya tidak diulang di
// setiap transaksi berikutnya.
function saranSaldoAwal(usahaId: number): string | undefined {
	const k = koneksiBuku();
	const adaSaldoAwal = k
		.prepare("SELECT 1 FROM jurnal WHERE usaha_id = ? AND kunci_unik = 'saldo_awal' LIMIT 1")
		.get(usahaId);
	if (adaSaldoAwal) return undefined;
	const jumlahKas = k
		.prepare(
			`SELECT COUNT(DISTINCT j.id) AS n FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND a.is_kas = 1`,
		)
		.get(usahaId) as { n?: number } | undefined;
	if (Number(jumlahKas?.n ?? 0) > 1) return undefined;
	return 'Belum ada saldo awal yang dicatat. Kalau uang di kas memang ada sejak awal, catat dulu saldo awalnya supaya laporan tidak terlihat minus.';
}

// Saldo satu akun APA PUN (bukan hanya akun kas) sampai tanggal tertentu.
// Dipakai untuk memeriksa Persediaan, yang bukan akun kas.
function saldoAkunSampai(usahaId: number, kode: string, tanggal: string): number {
	const baris = saldoAkun(usahaId, { sampai: tanggal }).find((a) => a.kode === kode);
	return Number(baris?.saldo ?? 0);
}

function jawabSaldoMinus(
	posisi: { saldo_sebelum: number; saldo_sesudah: number },
	akun: { kode: string; nama: string },
	tanggal: string,
) {
	return {
		output: {
			ok: false,
			kode: 'saldo_minus',
			alasan: `Transaksi ini membuat saldo ${akun.nama} menjadi ${rupiah(
				posisi.saldo_sesudah,
			)} per ${tanggal}. Belum ada yang dicatat.`,
			akun: { kode: akun.kode, nama: akun.nama },
			saldo_sebelum: posisi.saldo_sebelum,
			saldo_sesudah: posisi.saldo_sesudah,
			butuh: ['izinkan_saldo_minus'],
		},
	};
}

function sudahAdaDuplikat(opsi: {
	usaha_id: number;
	tanggal: string;
	jenis: 'masuk' | 'keluar';
	jumlah: number;
	akun_kas_id: number;
	lawan_akun_id: number;
	keterangan: string;
}): string | undefined {
	const sisiKas = opsi.jenis === 'masuk' ? 'debit' : 'kredit';
	const sisiLawan = opsi.jenis === 'masuk' ? 'kredit' : 'debit';
	const baris = koneksiBuku()
		.prepare(
			`SELECT j.nomor FROM jurnal j
			 WHERE j.usaha_id = ? AND j.tanggal = ? AND j.jenis = ? AND j.status = 'final'
			   AND lower(trim(j.keterangan)) = lower(trim(?))
			   AND (SELECT COALESCE(SUM(debit), 0) FROM jurnal_baris b WHERE b.jurnal_id = j.id) = ?
			   AND EXISTS (SELECT 1 FROM jurnal_baris b WHERE b.jurnal_id = j.id AND b.akun_id = ? AND b.${sisiKas} = ?)
			   AND EXISTS (SELECT 1 FROM jurnal_baris b WHERE b.jurnal_id = j.id AND b.akun_id = ? AND b.${sisiLawan} = ?)
			   AND NOT EXISTS (SELECT 1 FROM jurnal j2 WHERE j2.reversal_dari = j.id)
			 LIMIT 1`,
		)
		.get(
			opsi.usaha_id,
			opsi.tanggal,
			opsi.jenis,
			opsi.keterangan,
			opsi.jumlah,
			opsi.akun_kas_id,
			opsi.jumlah,
			opsi.lawan_akun_id,
			opsi.jumlah,
		) as { nomor?: string } | undefined;
	return baris?.nomor;
}

export function catatTransaksiTool(jid: string) {
	return defineTool({
		name: 'catat_transaksi',
		description:
			'Catat satu transaksi uang masuk atau keluar ke buku usaha ini. Pakai saat user mengatakan uang masuk, uang keluar, beli, jual, bayar, terima, atau transfer. Jangan menghitung total atau saldo sendiri; tool ini yang menghitung dan mengembalikan saldo. Jumlah dalam rupiah utuh (150000, bukan "150rb" atau "1,5jt"). Tanggal "YYYY-MM-DD" WIB; kalau user tidak menyebut tanggal, kosongkan dan tool memakai hari ini. Kategori wajib; kalau tidak yakin, panggil dengan kategori yang paling dekat — tool akan mengembalikan daftar pilihan kalau tidak cocok. Pilih akun kas/bank lewat "akun_kas" kalau user menyebutnya (misalnya "BCA"); kalau tidak, dipakai kas default. Kalau tool membalas kode "duplikat", tanyakan dulu atau kirim izinkan_duplikat: true kalau user memang mencatat transaksi yang sama dua kali. Kalau tool membalas kode "saldo_minus", transaksi TIDAK tersimpan: tanyakan dulu ke user, dan hanya kirim izinkan_saldo_minus: true setelah user menyetujui. Untuk penjualan yang ada harga pokoknya (HPP), jangan pakai tool ini dua kali — pakai catat_penjualan.',
		input: v.object({
			jenis: v.picklist(['masuk', 'keluar']),
			jumlah: NOMINAL,
			kategori: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			akun_kas: v.optional(v.pipe(v.string(), v.maxLength(80))),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300))),
			kunci_unik: v.optional(v.pipe(v.string(), v.maxLength(100))),
			izinkan_duplikat: v.optional(v.boolean()),
			izinkan_saldo_minus: v.optional(v.boolean()),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const kategori = cariKategori(pengguna.usaha_id, data.kategori, data.jenis);
				if (!kategori.kategori) {
					throw new BukuError(
						'kategori_tidak_dikenal',
						kategori.alasan ?? `Kategori "${data.kategori}" tidak dikenal.`,
						{ pilihan: kategori.pilihan },
					);
				}
				const kas = cariAkunKas(pengguna.usaha_id, data.akun_kas);
				if (!kas.akun) {
					throw new BukuError(
						'akun_kas_tidak_dikenal',
						kas.alasan ?? `Akun kas "${data.akun_kas}" tidak dikenal.`,
						{ pilihan: kas.pilihan },
					);
				}
				const akunKategori = kategori.kategori;
				const akunKas = kas.akun;

				const tanggal = tanggalAtauHariIni(data.tanggal);
				const keterangan = data.keterangan?.trim().slice(0, 300) || akunKategori.nama;

				const duplikat = data.kunci_unik
					? undefined
					: sudahAdaDuplikat({
							usaha_id: pengguna.usaha_id,
							tanggal,
							jenis: data.jenis,
							jumlah: data.jumlah,
							akun_kas_id: akunKas.id,
							lawan_akun_id: akunKategori.akun.id,
							keterangan,
						});
				if (duplikat && !data.izinkan_duplikat) {
					return {
						output: {
							ok: false,
							kode: 'duplikat',
							alasan: `Transaksi yang sama sudah tercatat sebagai ${duplikat} pada tanggal itu.`,
							transaksi: { nomor: duplikat },
							butuh: ['izinkan_duplikat'],
						},
					};
				}

				const baris =
					data.jenis === 'masuk'
						? [
								{ akun_id: akunKas.id, debit: data.jumlah },
								{ akun_id: akunKategori.akun.id, kredit: data.jumlah },
							]
						: [
								{ akun_id: akunKategori.akun.id, debit: data.jumlah },
								{ akun_id: akunKas.id, kredit: data.jumlah },
							];

				// Kas/bank tidak boleh diam-diam menjadi minus. Perkiraan dihitung
				// sebelum menulis; kalau minus dan user belum mengizinkan, tidak ada
				// yang tersimpan dan tool meminta konfirmasi.
				if (!data.izinkan_saldo_minus) {
					const deltaKas = data.jenis === 'masuk' ? data.jumlah : -data.jumlah;
					const posisi = saldoSetelah(pengguna.usaha_id, akunKas.kode, tanggal, deltaKas);
					if (posisi.saldo_sesudah < 0) {
						return jawabSaldoMinus(posisi, akunKas, tanggal);
					}
				}

				const hasil = postingJurnal({
					usaha_id: pengguna.usaha_id,
					tanggal,
					jenis: data.jenis,
					keterangan,
					baris,
					kunci_unik: data.kunci_unik,
					oleh: jid,
				});

				const saldoSekarang = saldoKas(pengguna.usaha_id, tanggalWib());
				const saldoTanggal = saldoKas(pengguna.usaha_id, tanggal);
				const saldoAkun = saldoTanggal.per_akun.find((a) => a.kode === akunKas.kode);
				const peringatan =
					saldoAkun && saldoAkun.saldo < 0
						? `Saldo ${akunKas.nama} menjadi minus ${rupiah(saldoAkun.saldo)}. Periksa lagi kalau ini tidak disengaja.`
						: undefined;

				// Penanda dashboard hanya kalau benar-benar ada pencatatan baru.
				// Baris "sudah tercatat" (kunci unik sama) tidak menambah data.
				if (!hasil.sudah_ada) tandaiDashboard(pengguna.usaha_id, jid);

				const saran =
					!hasil.sudah_ada && data.jenis === 'keluar'
						? saranSaldoAwal(pengguna.usaha_id)
						: undefined;

				return {
					output: {
						ok: true,
						sudah_ada: hasil.sudah_ada,
						nomor: hasil.jurnal.nomor,
						id: hasil.jurnal.id,
						tanggal,
						jenis: data.jenis,
						jumlah: data.jumlah,
						akun_kas: { kode: akunKas.kode, nama: akunKas.nama },
						kategori: {
							nama: akunKategori.nama,
							akun_kode: akunKategori.akun.kode,
							akun_nama: akunKategori.akun.nama,
						},
						keterangan,
						saldo_kas_sekarang: saldoSekarang.total,
						saldo_kas_per_tanggal: saldoTanggal.total,
						...(peringatan ? { peringatan } : {}),
						...(saran ? { saran } : {}),
						teks: `${hasil.sudah_ada ? 'Sudah tercatat' : 'Tercatat'} ${hasil.jurnal.nomor}: ${
							data.jenis
						} ${rupiah(data.jumlah)} lewat ${akunKas.nama} untuk ${akunKategori.nama}. Saldo kas sekarang ${rupiah(
							saldoSekarang.total,
						)}.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// catat_penjualan — satu jurnal empat baris (omzet + HPP)
// ---------------------------------------------------------------------------
//
// catat_transaksi hanya bisa menulis dua baris (kas <-> satu lawan). Penjualan
// yang punya harga pokok butuh empat baris sekaligus: kas masuk sebesar omzet,
// pendapatan diakui sebesar omzet, HPP diakui, dan PERSEDIAAN berkurang sebesar
// HPP. Kalau HPP ditulis lewat catat_transaksi, lawannya menjadi kas sehingga
// kas berkurang dua kali dan persediaan tidak pernah turun — neraca tetap
// balance karena keduanya aset, jadi kesalahannya tidak kelihatan dari balance.
// Tool ini menutup jalur itu: satu jurnal, satu transaksi database, atomik.

const KODE_PERSEDIAAN = '1301';

function jurnalDenganKunci(usahaId: number, kunci?: string) {
	if (!kunci?.trim()) return undefined;
	return koneksiBuku()
		.prepare('SELECT * FROM jurnal WHERE usaha_id = ? AND kunci_unik = ?')
		.get(usahaId, kunci.trim().slice(0, 100)) as
		| { id: number; nomor: string; tanggal: string; keterangan: string }
		| undefined;
}

export function catatPenjualanTool(jid: string) {
	return defineTool({
		name: 'catat_penjualan',
		description:
			'Catat SATU penjualan lengkap dengan harga pokoknya (HPP) dalam satu jurnal empat baris: kas/bank bertambah sebesar omzet, pendapatan diakui sebesar omzet, HPP diakui, dan PERSEDIAAN berkurang sebesar HPP. WAJIB dipakai untuk setiap penjualan barang yang ada HPP-nya; jangan memecahnya menjadi dua kali catat_transaksi, karena HPP yang dicatat lewat catat_transaksi akan mengurangi kas (salah) dan persediaan tidak pernah turun. Kalau tidak ada HPP (mis. jasa), isi hpp: 0 atau kosongkan dan hanya dua baris yang ditulis. Nominal rupiah utuh. Tanggal "YYYY-MM-DD" WIB; kosongkan untuk hari ini. Setelah berhasil, sebut nomor transaksi, omzet, HPP, laba kotor, dan saldo kas dari tool apa adanya; jangan menghitung sendiri. Kalau tool memberi "peringatan" (mis. HPP lebih besar dari omzet, atau persediaan jadi minus), sampaikan apa adanya tanpa menutupinya.',
		input: v.object({
			omzet: NOMINAL,
			hpp: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(999_999_999_999))),
			akun_kas: v.optional(v.pipe(v.string(), v.maxLength(80))),
			kategori_pendapatan: v.optional(v.pipe(v.string(), v.maxLength(80))),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300))),
			kunci_unik: v.optional(v.pipe(v.string(), v.maxLength(100))),
			izinkan_saldo_minus: v.optional(v.boolean()),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const omzet = data.omzet;
				const hpp = Number(data.hpp ?? 0);

				// Idempotensi: kunci yang sama tidak boleh menulis jurnal kedua.
				// Dibalas lebih dulu supaya pemeriksaan saldo tidak menghitung
				// jurnal yang sudah ada dua kali.
				const lama = jurnalDenganKunci(pengguna.usaha_id, data.kunci_unik);
				if (lama) {
					const saldoSekarang = saldoKas(pengguna.usaha_id, tanggalWib());
					return {
						output: {
							ok: true,
							sudah_ada: true,
							nomor: lama.nomor,
							tanggal: lama.tanggal,
							omzet,
							hpp,
							laba_kotor: omzet - hpp,
							jumlah_baris: hpp > 0 ? 4 : 2,
							saldo_kas_sekarang: saldoSekarang.total,
							teks: `Sudah tercatat ${lama.nomor}: penjualan ${rupiah(omzet)}${
								hpp > 0 ? ` dengan HPP ${rupiah(hpp)}` : ''
							}. Saldo kas sekarang ${rupiah(saldoSekarang.total)}.`,
						},
					};
				}

				// Kategori pendapatan: default Penjualan. Akunnya wajib bertipe
				// pendapatan supaya "modal" atau "hpp" tidak bisa dipakai di sini.
				const kategori = cariKategori(
					pengguna.usaha_id,
					data.kategori_pendapatan?.trim() || 'Penjualan',
					'masuk',
				);
				if (!kategori.kategori) {
					throw new BukuError(
						'kategori_tidak_dikenal',
						kategori.alasan ??
							`Kategori pendapatan "${data.kategori_pendapatan}" tidak dikenal.`,
						{ pilihan: kategori.pilihan },
					);
				}
				const akunPendapatan = kategori.kategori.akun;
				if (akunPendapatan.tipe !== 'pendapatan') {
					throw new BukuError(
						'kategori_bukan_pendapatan',
						`Kategori "${kategori.kategori.nama}" memakai akun ${akunPendapatan.nama} (${akunPendapatan.kode}) yang bukan akun pendapatan. Untuk penjualan, pakai kategori pendapatan seperti Penjualan atau Pendapatan Jasa.`,
						{ pilihan: kategori.pilihan },
					);
				}

				const kas = cariAkunKas(pengguna.usaha_id, data.akun_kas);
				if (!kas.akun) {
					throw new BukuError(
						'akun_kas_tidak_dikenal',
						kas.alasan ?? `Akun kas "${data.akun_kas}" tidak dikenal.`,
						{ pilihan: kas.pilihan },
					);
				}
				const akunKas = kas.akun;

				const akunHpp = akunDariKode(pengguna.usaha_id, '5101');
				if (!akunHpp) {
					throw new BukuError(
						'akun_hpp_tidak_ada',
						'Akun Harga Pokok Penjualan (5101) tidak ditemukan di daftar akun usaha ini.',
					);
				}
				const akunPersediaan = akunDariKode(pengguna.usaha_id, KODE_PERSEDIAAN);
				if (hpp > 0 && !akunPersediaan) {
					throw new BukuError(
						'akun_persediaan_tidak_ada',
						'Akun Persediaan (1301) tidak ditemukan, jadi HPP tidak bisa dicatat dengan benar. Catat penjualan tanpa HPP, atau periksa daftar akun.',
					);
				}

				const tanggal = tanggalAtauHariIni(data.tanggal);
				const keterangan =
					data.keterangan?.trim().slice(0, 300) || `Penjualan ${akunPendapatan.nama}`;

				// Kas/bank tidak boleh diam-diam menjadi minus (sama seperti
				// catat_transaksi). Diperiksa sebelum menulis.
				if (!data.izinkan_saldo_minus) {
					const posisi = saldoSetelah(pengguna.usaha_id, akunKas.kode, tanggal, omzet);
					if (posisi.saldo_sesudah < 0) {
						return jawabSaldoMinus(posisi, akunKas, tanggal);
					}
				}

				const baris = [
					{ akun_id: akunKas.id, debit: omzet },
					{ akun_id: akunPendapatan.id, kredit: omzet },
					...(hpp > 0 && akunPersediaan
						? [
								{ akun_id: akunHpp.id, debit: hpp },
								{ akun_id: akunPersediaan.id, kredit: hpp },
							]
						: []),
				];

				const hasil = postingJurnal({
					usaha_id: pengguna.usaha_id,
					tanggal,
					jenis: 'masuk',
					keterangan,
					baris,
					kunci_unik: data.kunci_unik,
					oleh: jid,
				});

				// Peringatan: bukan penolakan. Rugi dan persediaan minus tetap
				// dicatat, tapi model harus menyampaikannya ke user.
				const peringatan: string[] = [];
				if (hpp > omzet) {
					peringatan.push(
						`HPP ${rupiah(hpp)} lebih besar dari omzet ${rupiah(omzet)}: penjualan ini rugi ${rupiah(
							hpp - omzet,
						)}.`,
					);
				}
				if (hpp > 0 && akunPersediaan) {
					const saldoPersediaan = saldoAkunSampai(
						pengguna.usaha_id,
						akunPersediaan.kode,
						tanggal,
					);
					if (saldoPersediaan < hpp) {
						peringatan.push(
							`${
								saldoPersediaan < 0
									? `Saldo Persediaan sudah minus ${rupiah(saldoPersediaan)} sebelum penjualan ini`
									: `Saldo Persediaan per ${tanggal} hanya ${rupiah(saldoPersediaan)}`
							}, sedangkan HPP ${rupiah(hpp)}. Persediaan menjadi ${rupiah(
								saldoPersediaan - hpp,
							)}; periksa apakah pembelian barang sudah dicatat.`,
						);
					}
				}

				const saldoSekarang = saldoKas(pengguna.usaha_id, tanggalWib());
				const saldoTanggal = saldoKas(pengguna.usaha_id, tanggal);
				const saldoAkun = saldoTanggal.per_akun.find((a) => a.kode === akunKas.kode);
				if (saldoAkun && saldoAkun.saldo < 0) {
					peringatan.push(
						`Saldo ${akunKas.nama} menjadi minus ${rupiah(saldoAkun.saldo)}. Periksa lagi kalau ini tidak disengaja.`,
					);
				}

				if (!hasil.sudah_ada) tandaiDashboard(pengguna.usaha_id, jid);

				const saran = !hasil.sudah_ada ? saranSaldoAwal(pengguna.usaha_id) : undefined;

				return {
					output: {
						ok: true,
						sudah_ada: hasil.sudah_ada,
						nomor: hasil.jurnal.nomor,
						id: hasil.jurnal.id,
						tanggal,
						omzet,
						hpp,
						laba_kotor: omzet - hpp,
						jumlah_baris: baris.length,
						akun_kas: { kode: akunKas.kode, nama: akunKas.nama },
						kategori: {
							nama: kategori.kategori.nama,
							akun_kode: akunPendapatan.kode,
							akun_nama: akunPendapatan.nama,
						},
						...(akunPersediaan
							? {
									persediaan: {
										kode: akunPersediaan.kode,
										nama: akunPersediaan.nama,
										berkurang: hpp,
									},
								}
							: {}),
						keterangan,
						saldo_kas_sekarang: saldoSekarang.total,
						saldo_kas_per_tanggal: saldoTanggal.total,
						...(peringatan.length > 0 ? { peringatan } : {}),
						...(saran ? { saran } : {}),
						teks: `${hasil.sudah_ada ? 'Sudah tercatat' : 'Tercatat'} ${
							hasil.jurnal.nomor
						}: penjualan ${rupiah(omzet)} lewat ${akunKas.nama} untuk ${
							kategori.kategori.nama
						}${
							hpp > 0
								? `, HPP ${rupiah(hpp)} mengurangi Persediaan`
								: ', tanpa HPP'
						}. Laba kotor ${rupiah(omzet - hpp)}. Saldo kas sekarang ${rupiah(
							saldoSekarang.total,
						)}.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// catat_faktur + catat_pelunasan — utang/piutang tanpa menyentuh kas
// ---------------------------------------------------------------------------
//
// Model sebelumnya menjawab benar "invoice kredit belum bisa dibukukan sebagai
// utang" karena memang tidak ada alatnya. Faktur kredit bukan transaksi kas:
// barang/beban sudah berpindah, uangnya belum. Kalau dicatat lewat
// catat_transaksi, kas langsung berkurang padahal uang belum keluar dan
// utangnya tidak pernah muncul. Dua tool di bawah menutup jalur itu.
// Kode akun lawan (2101 Hutang Usaha, 1201 Piutang Usaha) diimpor dari modul
// faktur supaya hanya ada satu sumber angka.

export function catatFakturTool(jid: string) {
	return defineTool({
		name: 'catat_faktur',
		description:
			'Catat faktur/nota/invoice KREDIT yang belum dibayar — baik kita beli dari pemasok (arah "utang") maupun kita jual ke pelanggan (arah "piutang"). Tool ini TIDAK menyentuh kas: uang baru bergerak saat pelunasan dicatat dengan catat_pelunasan. Pakai tool ini kalau user menyebut faktur, nota, invoice, bon, atau pembelian/penjualan dengan tempo atau kata "kredit"/"ngutang"/"belum dibayar". JANGAN memakai catat_transaksi untuk faktur kredit, karena catat_transaksi mengurangi kas padahal uangnya belum keluar. Isi: arah, pihak (nama pemasok/pelanggan), jumlah rupiah utuh, dan kategori barang/beban (untuk utang) atau pendapatan (untuk piutang). Kategori yang tidak cocok dikembalikan sebagai daftar pilihan; tanyakan satu hal saja ke user. Tanggal dan tempo format "YYYY-MM-DD"; kosongkan tanggal untuk hari ini.',
		input: v.object({
			arah: v.picklist(['utang', 'piutang']),
			pihak: v.pipe(v.string(), v.minLength(1), v.maxLength(120)),
			jumlah: NOMINAL,
			kategori: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			tempo: v.optional(v.pipe(v.string(), v.maxLength(10))),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300))),
			kunci_unik: v.optional(v.pipe(v.string(), v.maxLength(100))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const arah = data.arah;
				const jenisKategori = arah === 'utang' ? 'keluar' : 'masuk';

				const kategori = cariKategori(pengguna.usaha_id, data.kategori, jenisKategori);
				if (!kategori.kategori) {
					throw new BukuError(
						'kategori_tidak_dikenal',
						kategori.alasan ??
							`Kategori "${data.kategori}" tidak dikenal untuk faktur ${arah}.`,
						{ pilihan: kategori.pilihan },
					);
				}
				const akunKategori = kategori.kategori.akun;

				// Akun lawan tetap: Hutang Usaha untuk utang, Piutang Usaha untuk
				// piutang. Buku lama juga punya akun ini karena seed sejak awal.
				const kodeKontra = arah === 'utang' ? KODE_HUTANG_USAHA : KODE_PIUTANG_USAHA;
				const akunKontra = akunDariKode(pengguna.usaha_id, kodeKontra);
				if (!akunKontra) {
					throw new BukuError(
						'akun_kontra_tidak_ada',
						`Akun ${arah === 'utang' ? 'Hutang Usaha' : 'Piutang Usaha'} (${kodeKontra}) tidak ditemukan di daftar akun usaha ini.`,
					);
				}

				const tanggal = tanggalAtauHariIni(data.tanggal);

				const hasil = catatFaktur({
					usaha_id: pengguna.usaha_id,
					oleh: jid,
					arah,
					pihak: data.pihak,
					jumlah: data.jumlah,
					tanggal,
					tempo: data.tempo,
					keterangan: data.keterangan,
					kunci_unik: data.kunci_unik,
					akun_kategori: akunKategori,
					akun_kontra: akunKontra,
				});

				const saldoKontra = saldoAkunSampai(
					pengguna.usaha_id,
					akunKontra.kode,
					tanggal,
				);
				const saldoKasSekarang = saldoKas(pengguna.usaha_id, tanggalWib()).total;
				if (!hasil.sudah_ada) tandaiDashboard(pengguna.usaha_id, jid);

				return {
					output: {
						ok: true,
						sudah_ada: hasil.sudah_ada,
						nomor: hasil.faktur.nomor,
						nomor_jurnal: hasil.jurnal.nomor,
						arah,
						pihak: hasil.faktur.pihak,
						jumlah: hasil.faktur.jumlah,
						tanggal: hasil.faktur.tanggal,
						tempo: hasil.faktur.tempo,
						status: hasil.faktur.status,
						kategori: {
							nama: kategori.kategori.nama,
							akun_kode: akunKategori.kode,
							akun_nama: akunKategori.nama,
						},
						akun_kontra: { kode: akunKontra.kode, nama: akunKontra.nama },
						saldo_kontra: saldoKontra,
						saldo_kas_sekarang: saldoKasSekarang,
						teks: `${hasil.sudah_ada ? 'Sudah tercatat' : 'Tercatat'} faktur ${
							hasil.faktur.nomor
						} (${arah}): ${hasil.faktur.pihak} ${rupiah(hasil.faktur.jumlah)} untuk ${
							kategori.kategori.nama
						}${hasil.faktur.tempo ? `, tempo ${hasil.faktur.tempo}` : ''}. Kas belum berubah; ${
							akunKontra.nama
						} sekarang ${rupiah(saldoKontra)}.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function catatPelunasanTool(jid: string) {
	return defineTool({
		name: 'catat_pelunasan',
		description:
			'Catat pembayaran/pelunasan satu faktur yang sebelumnya dibuat dengan catat_faktur. Tool ini memindahkan kas: untuk faktur utang, kas/bank berkurang dan Hutang Usaha turun; untuk faktur piutang, kas/bank bertambah dan Piutang Usaha turun. Status faktur berubah menjadi lunas, dan faktur yang sudah lunas akan DITOLAK kalau dibayar lagi. Pakai saat user bilang "faktur X sudah dibayar/lunas", "transfer ke pemasok", atau "pelanggan sudah bayar". Kalau nomor fakturnya belum diketahui, tanyakan satu hal saja ke user — jangan menebak nomor. Kalau tool membalas "saldo_minus", belum ada yang tersimpan: tanyakan dulu ke user.',
		input: v.object({
			faktur_nomor: v.pipe(v.string(), v.minLength(1), v.maxLength(30)),
			akun_kas: v.optional(v.pipe(v.string(), v.maxLength(80))),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300))),
			kunci_unik: v.optional(v.pipe(v.string(), v.maxLength(100))),
			izinkan_saldo_minus: v.optional(v.boolean()),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const tanggal = tanggalAtauHariIni(data.tanggal);

				const faktur = bacaFaktur(pengguna.usaha_id, data.faktur_nomor);
				if (!faktur) {
					throw new BukuError('faktur_tidak_ada', 'Nomor faktur itu tidak ditemukan.', {
						pilihan: fakturTerbuka(pengguna.usaha_id).map(
							(f) => `${f.nomor} — ${f.pihak} (${f.arah}) ${rupiah(f.jumlah)}`,
						),
					});
				}
				if (faktur.status === 'lunas') {
					throw new BukuError(
						'faktur_sudah_lunas',
						`Faktur ${faktur.nomor} sudah lunas. Tidak dibayar dua kali.`,
						{ nomor: faktur.nomor, tanggal_lunas: faktur.tanggal_lunas },
					);
				}

				const kas = cariAkunKas(pengguna.usaha_id, data.akun_kas);
				if (!kas.akun) {
					throw new BukuError(
						'akun_kas_tidak_dikenal',
						kas.alasan ?? `Akun kas "${data.akun_kas}" tidak dikenal.`,
						{ pilihan: kas.pilihan },
					);
				}
				const akunKas = kas.akun;

				const kodeKontra =
					faktur.arah === 'utang' ? KODE_HUTANG_USAHA : KODE_PIUTANG_USAHA;
				const akunKontra = akunDariKode(pengguna.usaha_id, kodeKontra);
				if (!akunKontra) {
					throw new BukuError(
						'akun_kontra_tidak_ada',
						`Akun ${faktur.arah === 'utang' ? 'Hutang Usaha' : 'Piutang Usaha'} (${kodeKontra}) tidak ditemukan di daftar akun usaha ini.`,
					);
				}

				// Kas tidak boleh diam-diam minus saat membayar utang.
				if (faktur.arah === 'utang' && !data.izinkan_saldo_minus) {
					const posisi = saldoSetelah(
						pengguna.usaha_id,
						akunKas.kode,
						tanggal,
						-faktur.jumlah,
					);
					if (posisi.saldo_sesudah < 0) {
						return jawabSaldoMinus(posisi, akunKas, tanggal);
					}
				}

				const hasil = lunasiFaktur({
					usaha_id: pengguna.usaha_id,
					oleh: jid,
					nomor_faktur: faktur.nomor,
					tanggal,
					akun_kas: akunKas,
					akun_kontra: akunKontra,
					keterangan: data.keterangan,
					kunci_unik: data.kunci_unik,
				});

				const saldoKasSekarang = saldoKas(pengguna.usaha_id, tanggalWib()).total;
				const saldoKontra = saldoAkunSampai(pengguna.usaha_id, akunKontra.kode, tanggal);

				if (!hasil.sudah_ada) tandaiDashboard(pengguna.usaha_id, jid);

				return {
					output: {
						ok: true,
						sudah_ada: hasil.sudah_ada,
						nomor: hasil.faktur.nomor,
						nomor_jurnal: hasil.jurnal.nomor,
						arah: hasil.faktur.arah,
						pihak: hasil.faktur.pihak,
						jumlah: hasil.faktur.jumlah,
						tanggal,
						status: hasil.faktur.status,
						akun_kas: { kode: akunKas.kode, nama: akunKas.nama },
						akun_kontra: { kode: akunKontra.kode, nama: akunKontra.nama },
						saldo_kontra: saldoKontra,
						saldo_kas_sekarang: saldoKasSekarang,
						teks: `${hasil.sudah_ada ? 'Sudah tercatat' : 'Tercatat'} pelunasan ${
							hasil.faktur.nomor
						}: ${rupiah(hasil.faktur.jumlah)} lewat ${akunKas.nama}. Faktur ${hasil.faktur.nomor} lunas; ${akunKontra.nama} sekarang ${rupiah(
							saldoKontra,
						)}. Saldo kas ${rupiah(saldoKasSekarang)}.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// koreksi_transaksi
// ---------------------------------------------------------------------------

export function koreksiTransaksiTool(jid: string) {
	return defineTool({
		name: 'koreksi_transaksi',
		description:
			'Koreksi transaksi yang sudah tercatat. Tool membuat jurnal pembalik untuk transaksi lama lalu mencatat entri baru; tidak ada yang dihapus. Pakai kalau user bilang nominal, tanggal, kategori, akun, atau keterangannya salah. Panggil cari_transaksi dulu kalau nomornya belum diketahui. Isi hanya field yang berubah; field yang kosong memakai nilai lama. Jangan menyebut "dihapus" ke user — jelaskan bahwa catatan lama dibatalkan dan yang baru dicatat. Kalau tool membalas "sudah_dikoreksi", transaksi itu sudah pernah dikoreksi dan tidak bisa dikoreksi dua kali.',
		input: v.object({
			nomor: v.pipe(v.string(), v.minLength(3), v.maxLength(30)),
			jumlah: v.optional(NOMINAL),
			kategori: v.optional(v.pipe(v.string(), v.maxLength(80))),
			akun_kas: v.optional(v.pipe(v.string(), v.maxLength(80))),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300))),
			alasan: v.optional(v.pipe(v.string(), v.maxLength(300))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const lama = cariJurnal(pengguna.usaha_id, data.nomor);
				if (!lama) {
					throw new BukuError(
						'jurnal_tidak_ada',
						`Transaksi ${data.nomor} tidak ditemukan. Cari dulu nomornya dengan cari_transaksi.`,
					);
				}

				const kasLama = lama.baris.find((b) => b.is_kas === 1);
				if (!kasLama) {
					throw new BukuError(
						'koreksi_multi_baris',
						'Transaksi ini tidak punya satu akun kas yang bisa dikoreksi otomatis.',
					);
				}
				const jenis = kasLama.debit > 0 ? 'masuk' : 'keluar';

				let lawanAkunId: number | undefined;
				if (data.kategori !== undefined) {
					const kategori = cariKategori(pengguna.usaha_id, data.kategori, jenis);
					if (!kategori.kategori) {
						throw new BukuError(
							'kategori_tidak_dikenal',
							kategori.alasan ?? `Kategori "${data.kategori}" tidak dikenal.`,
							{ pilihan: kategori.pilihan },
						);
					}
					lawanAkunId = kategori.kategori.akun.id;
				}

				let akunKasId: number | undefined;
				if (data.akun_kas !== undefined) {
					const kas = cariAkunKas(pengguna.usaha_id, data.akun_kas);
					if (!kas.akun) {
						throw new BukuError(
							'akun_kas_tidak_dikenal',
							kas.alasan ?? `Akun kas "${data.akun_kas}" tidak dikenal.`,
							{ pilihan: kas.pilihan },
						);
					}
					akunKasId = kas.akun.id;
				}

				const hasil = koreksiJurnal({
					usaha_id: pengguna.usaha_id,
					jurnal_id: lama.id,
					oleh: jid,
					tanggal: data.tanggal,
					jumlah: data.jumlah,
					akun_kas_id: akunKasId,
					lawan_akun_id: lawanAkunId,
					keterangan: data.keterangan,
					alasan: data.alasan,
				});

				const saldo = saldoKas(pengguna.usaha_id, tanggalWib());
				// Koreksi menulis jurnal baru, jadi ada perubahan angka.
				tandaiDashboard(pengguna.usaha_id, jid);

				return {
					output: {
						ok: true,
						lama: { nomor: hasil.lama.nomor, tanggal: hasil.lama.tanggal, jumlah: totalJurnal(hasil.lama.id) },
						pembalik: { nomor: hasil.pembalik.nomor, tanggal: hasil.pembalik.tanggal },
						baru: {
							nomor: hasil.baru.nomor,
							tanggal: hasil.baru.tanggal,
							jumlah: totalJurnal(hasil.baru.id),
						},
						saldo_kas_sekarang: saldo.total,
						teks: `Transaksi ${hasil.lama.nomor} dibatalkan dengan jurnal pembalik ${hasil.pembalik.nomor}, lalu dicatat entri baru ${hasil.baru.nomor}. Saldo kas sekarang ${rupiah(
							saldo.total,
						)}.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// Laporan
// ---------------------------------------------------------------------------

export function saldoKasTool(jid: string) {
	return defineTool({
		name: 'saldo_kas',
		description:
			'Tampilkan saldo kas, bank, dan QRIS/e-wallet pada tanggal tertentu. Pakai saat user bertanya "saldo kas berapa", "uang di BCA berapa", atau sebelum mencatat pengeluaran besar. Tanggal "YYYY-MM-DD" WIB; kosongkan untuk saldo hari ini. Jangan menjumlahkan sendiri; pakai angka dari tool.',
		input: v.object({
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const hasil = saldoKas(
					pengguna.usaha_id,
					data.tanggal ? tanggalAtauHariIni(data.tanggal) : tanggalWib(),
				);
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function rekapHarianTool(jid: string) {
	return defineTool({
		name: 'rekap_harian',
		description:
			'Rekap uang masuk, uang keluar, sisa kas, jumlah transaksi, dan pengeluaran terbesar pada satu hari. Pakai saat user minta rekap hari ini atau tanggal tertentu. Tanggal "YYYY-MM-DD" WIB; kosongkan untuk hari ini. Sampaikan isi field "teks" apa adanya; jangan menambah atau menghitung ulang angka.',
		input: v.object({
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const hasil = rekapHarian(pengguna.usaha_id, tanggalAtauHariIni(data.tanggal));
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function rekapPeriodeTool(jid: string) {
	return defineTool({
		name: 'rekap_periode',
		description:
			'Rekap uang masuk, keluar, neto, sisa kas, jumlah transaksi, dan kategori terbesar untuk satu rentang tanggal. Pakai untuk "rekap bulan ini", "minggu ini", atau rentang yang disebut user. Tanggal "YYYY-MM-DD" WIB. Kalau hanya satu tanggal diisi, tool memakai awal/akhir bulan tanggal itu. Sampaikan field "teks" apa adanya; jangan menghitung ulang.',
		input: v.object({
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const r = rentangAtauBulanIni(data.dari, data.sampai);
				const hasil = rekapPeriode(pengguna.usaha_id, r.dari, r.sampai);
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function labaRugiTool(jid: string) {
	return defineTool({
		name: 'laba_rugi',
		description:
			'Hitung laba rugi satu periode: pendapatan, HPP, laba kotor, beban per akun, dan laba bersih. Pakai saat user bertanya untung/rugi, pemasukan vs pengeluaran usaha, atau minta laporan laba rugi. Tanggal "YYYY-MM-DD" WIB; kalau hanya satu diisi, dipakai awal/akhir bulan tanggal itu; kalau kosong, bulan berjalan. Sampaikan field "teks" apa adanya. Jangan menjumlahkan atau mengarang angka.',
		input: v.object({
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const r = rentangAtauBulanIni(data.dari, data.sampai);
				const hasil = labaRugi(pengguna.usaha_id, r.dari, r.sampai);
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function neracaTool(jid: string) {
	return defineTool({
		name: 'neraca',
		description:
			'Tampilkan neraca pada satu tanggal: aset lancar, aset tetap, liabilitas, ekuitas, dan laba berjalan. Pakai saat user minta posisi keuangan, "aset saya berapa", atau "hutang saya berapa". Tanggal "YYYY-MM-DD" WIB; kosongkan untuk hari ini. Sampaikan field "teks" apa adanya; jangan menghitung ulang.',
		input: v.object({
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const hasil = neraca(pengguna.usaha_id, tanggalAtauHariIni(data.tanggal));
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function arusKasTool(jid: string) {
	return defineTool({
		name: 'arus_kas',
		description:
			'Tampilkan arus kas satu periode: saldo awal, arus operasi, investasi, pendanaan, kas masuk/keluar, dan saldo akhir. Pakai saat user minta arus kas atau "uang mengalir ke mana". Tanggal "YYYY-MM-DD" WIB; kalau hanya satu diisi, dipakai awal/akhir bulan tanggal itu; kalau kosong, bulan berjalan. Sampaikan field "teks" apa adanya.',
		input: v.object({
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const r = rentangAtauBulanIni(data.dari, data.sampai);
				const hasil = arusKas(pengguna.usaha_id, r.dari, r.sampai);
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

export function cariTransaksiTool(jid: string) {
	return defineTool({
		name: 'cari_transaksi',
		description:
			'Cari transaksi berdasarkan tanggal, jenis, nominal, atau teks. Pakai sebelum koreksi kalau nomor transaksi belum diketahui, atau saat user bertanya "transaksi apa saja", "yang 150rb itu apa", "beli bensin kapan". Tanggal "YYYY-MM-DD" WIB. Hasil maksimal 50 baris; kalau terlalu banyak, persempit tanggal atau nominal. Jangan mengarang nomor transaksi yang tidak ada di hasil.',
		input: v.object({
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10))),
			jenis: v.optional(v.picklist(['masuk', 'keluar', 'pembalik', 'koreksi'])),
			nominal_min: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
			nominal_max: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
			teks: v.optional(v.pipe(v.string(), v.maxLength(100))),
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(50))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const hasil = cariTransaksi(pengguna.usaha_id, {
					dari: data.dari,
					sampai: data.sampai,
					jenis: data.jenis,
					nominal_min: data.nominal_min,
					nominal_max: data.nominal_max,
					teks: data.teks,
					batas: data.batas,
				});
				return { output: { ok: true, ...hasil } };
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}

// ---------------------------------------------------------------------------
// ekspor_laporan
// ---------------------------------------------------------------------------

const JENIS_EKSPOR = [
	'rekap_harian',
	'rekap_periode',
	'laba_rugi',
	'neraca',
	'arus_kas',
	'buku_besar',
	'daftar_jurnal',
	'riwayat',
] as const;

export function eksporLaporanTool(jid: string) {
	return defineTool({
		name: 'ekspor_laporan',
		description:
			'Buat file laporan (XLSX, PDF, PNG, CSV, atau paket ZIP berisi keempat-empatnya) lalu kirim sebagai lampiran WhatsApp. Pakai saat user minta "kirim Excel", "pdfnya", "screenshot laporan", atau minta file untuk akuntan. Angkanya diambil dari laporan yang sama dengan tool teks, jadi tidak ada hitungan kedua. Untuk buku_besar, isi "akun". Tanggal "YYYY-MM-DD" WIB; kalau hanya satu diisi, dipakai awal/akhir bulan tanggal itu; kalau kosong, bulan berjalan. PENTING: untuk XLSX/CSV/ZIP, berkasnya SELALU berisi SELURUH catatan buku (judul "Rekap Pembukuan"), bukan hanya periode yang diminta — ringkasan periode tetap ada di atas tabel. Jadi kalau user bilang "rekap harian", berkasnya tetap memuat semua transaksi; sebutkan itu apa adanya. PDF dan PNG tetap ringkas sesuai periode. Pakai jenis "riwayat" kalau user minta tanpa ringkasan periode sama sekali.',
		input: v.object({
			jenis: v.picklist(JENIS_EKSPOR),
			format: v.picklist(['xlsx', 'pdf', 'png', 'csv', 'zip']),
			akun: v.optional(v.pipe(v.string(), v.maxLength(80))),
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10))),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(2000))),
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const r = rentangAtauBulanIni(data.dari, data.sampai);
				const tanggal = data.tanggal ? tanggalAtauHariIni(data.tanggal) : tanggalWib();

				let akun;
				if (data.jenis === 'buku_besar') {
					if (!data.akun?.trim()) {
						throw new BukuError(
							'akun_wajib',
							'Untuk buku besar, sebutkan nama akun yang mau diekspor (misalnya "Kas" atau "Bank").',
						);
					}
					const hasilAkun = cariAkun(pengguna.usaha_id, data.akun);
					if (!hasilAkun.akun) {
						throw new BukuError(
							'akun_tidak_dikenal',
							hasilAkun.alasan ?? `Akun "${data.akun}" tidak dikenal.`,
							{ pilihan: hasilAkun.pilihan },
						);
					}
					akun = hasilAkun.akun;
				} else if (data.akun?.trim()) {
					throw new BukuError(
						'akun_tidak_perlu',
						`Akun hanya dipakai untuk jenis buku_besar, bukan "${data.jenis}".`,
					);
				}

				const hasil = await buatEkspor({
					usaha: { id: pengguna.usaha_id, nama: pengguna.usaha.nama },
					jenis: data.jenis,
					format: data.format,
					dari: r.dari,
					sampai: r.sampai,
					tanggal,
					akun,
					batas: data.batas,
					batasRiwayat: data.batas,
				});

				// Berkas masuk antrean yang sama dengan pesan lain. Kalau socket
				// sedang putus, baris ini menunggu dan terkirim saat pulih.
				const antrean = antreBerkas(jid, {
					berkas: hasil.berkas.berkas,
					jenis: data.format === 'png' ? 'gambar' : 'dokumen',
					nama: hasil.berkas.nama,
					teks: `${hasil.dokumen.judul} ${hasil.dokumen.periode}`,
				});

				return {
					output: {
						ok: true,
						jenis: data.jenis,
						format: data.format,
						nama_berkas: hasil.berkas.nama,
						ukuran: hasil.berkas.ukuran,
						jumlah_baris: hasil.jumlah_baris,
						antrean_id: antrean.id,
						ringkasan: hasil.dokumen.ringkasan.map((x) => ({ label: x.label, nilai: x.nilai })),
						teks: `${hasil.teks} Nama berkasnya ${hasil.berkas.nama}.`,
					},
				};
			} catch (error) {
				return galatBisnis(error);
			}
		},
	});
}
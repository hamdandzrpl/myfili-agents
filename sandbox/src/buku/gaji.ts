import { createHash, randomInt } from 'node:crypto';
import {
	BukuError,
	catatAudit,
	denganTransaksi,
	koneksiBuku,
	waktuIso,
} from './db.ts';
import { akunDariKode, type Akun } from './akun.ts';
import { postingJurnal, type Jurnal } from './jurnal.ts';
import { bulanPanjang, rupiah, tanggalPendek, validasiTanggal } from './format.ts';
import { validasiBulan } from './periode.ts';
import { normalisasiNomor, samarkanNomor } from './pengguna.ts';
import { tanggalWib } from '../waktu.ts';

// Mesin gaji (Sesi 3). Semua nominal integer rupiah, sama seperti jurnal.
//
// Batas yang dipegang di modul ini:
//   1. Hanya menghitung, tidak memutuskan kalimat ke user.
//   2. Pratinjau (`hitungGaji`) tidak menulis apa pun ke database.
//   3. Finalisasi (`konfirmasiGaji`) menulis payroll + jurnal dalam SATU
//      transaksi: tidak ada jurnal setengah jadi.
//   4. Nomor rekening tidak pernah masuk log, pesan galat, atau audit.
//   5. BPJS dan PPh 21 adalah ESTIMASI, bukan kepatuhan pajak. Tarifnya
//      konstanta di bawah supaya bisa ditelusuri dan diganti saat aturan
//      berubah; angkanya tidak dijanjikan benar menurut peraturan terbaru.

// ---------------------------------------------------------------------------
// Tarif estimasi (bukan nasihat pajak)
// ---------------------------------------------------------------------------

// BPJS Ketenagakerjaan + Kesehatan, porsi karyawan: JHT 2% + JP 1% + Kesehatan 1%.
export const BPJS_KARYAWAN_BP = 400; // 4,00 %
// Porsi pemberi kerja: JHT 3,7% + JP 2% + Kesehatan 4% + JKK 0,24% + JKM 0,3%.
export const BPJS_PEMBERI_BP = 1024; // 10,24 %
// Batas upah BPJS yang dipakai sebagai default. Batas resmi berubah; pemilik
// bisa mengubahnya lewat pengaturan `gaji_batas_upah_bpjs`.
export const BATAS_UPAH_BPJS = 10_000_000;
// Pembagi hari untuk potongan absensi. Bisa diubah lewat `gaji_hari_kerja`.
export const HARI_KERJA_DEFAULT = 25;
// Pembagi lembur per jam menurut kebiasaan umum (173 jam/bulan).
export const PEMBAGI_LEMBUR = 173;

const MAKS_NOMINAL = 999_999_999_999;
const MAKS_HARI_ALFA = 31;
const KODE_KEDALUWARSA_JAM = 48;
const KODE_MAKS_PERCOBAAN = 3;
const KODE_JEDA_KIRIM_DETIK = 60;

export const STATUS_ABSENSI = ['hadir', 'izin', 'sakit', 'alfa', 'cuti', 'libur'] as const;
export type StatusAbsensi = (typeof STATUS_ABSENSI)[number];

// ---------------------------------------------------------------------------
// Akun gaji (dibuat saat gaji pertama dipakai)
// ---------------------------------------------------------------------------
//
// Akun ini sengaja TIDAK masuk AKUN_SEED: menambahkannya ke seed akan mengubah
// jumlah akun usaha baru (37 -> 39) dan itu bukan bagian dari Sesi 3. Usaha
// yang sudah ada maupun baru mendapatkannya saat gaji pertama dipakai, jadi
// perilaku pembukuan Sesi 1/2 tidak berubah sama sekali.

const AKUN_GAJI_SEED = [
	{ kode: '1202', nama: 'Piutang Karyawan', tipe: 'aset', saldo_normal: 'debit' },
	{ kode: '2106', nama: 'Hutang Lain-lain', tipe: 'liabilitas', saldo_normal: 'kredit' },
];

export function pastikanAkunGaji(usahaId: number): void {
	const k = koneksiBuku();
	for (const item of AKUN_GAJI_SEED) {
		k.prepare(
			`INSERT INTO akun (usaha_id, kode, nama, tipe, saldo_normal, is_kas, aktif)
			 VALUES (?, ?, ?, ?, ?, 0, 1)
			 ON CONFLICT(usaha_id, kode) DO NOTHING`,
		).run(usahaId, item.kode, item.nama, item.tipe, item.saldo_normal);
	}
}

function akunWajib(usahaId: number, kode: string, label: string): Akun {
	const akun = akunDariKode(usahaId, kode);
	if (!akun) {
		throw new BukuError(
			'akun_gaji_tidak_ada',
			`Akun ${label} (${kode}) tidak ditemukan. Jalankan ulang gaji setelah memeriksa daftar akun.`,
		);
	}
	return akun;
}

// ---------------------------------------------------------------------------
// Pengaturan angka
// ---------------------------------------------------------------------------

function angkaPengaturan(usahaId: number, kunci: string, bawaan: number): number {
	const baris = koneksiBuku()
		.prepare('SELECT nilai FROM pengaturan WHERE usaha_id = ? AND kunci = ?')
		.get(usahaId, kunci) as { nilai?: string } | undefined;
	const n = Number(baris?.nilai ?? '');
	return Number.isFinite(n) && n > 0 ? Math.trunc(n) : bawaan;
}

// ---------------------------------------------------------------------------
// Karyawan
// ---------------------------------------------------------------------------

export type Karyawan = {
	id: number;
	usaha_id: number;
	nama: string;
	jid: string | null;
	nip: string | null;
	jabatan: string | null;
	tanggal_masuk: string | null;
	tipe: string;
	gaji_pokok: number;
	tunjangan_tetap: number;
	tarif_lembur: number;
	status_ptkp: string | null;
	rekening: string | null;
	// 0 = tidak ikut BPJS. Lihat P13.
	kena_bpjs: number;
	aktif: number;
	dibuat: string;
};

function rapikanNominal(nilai: number | undefined, label: string): number {
	const n = Number(nilai ?? 0);
	if (!Number.isInteger(n) || n < 0) {
		throw new BukuError('nominal_tidak_valid', `${label} harus bilangan bulat positif.`);
	}
	if (n > MAKS_NOMINAL) {
		throw new BukuError('nominal_tidak_valid', `${label} melebihi batas nominal.`);
	}
	return n;
}

export function daftarKaryawan(usahaId: number, hanyaAktif = true): Karyawan[] {
	const kueri = hanyaAktif
		? 'SELECT * FROM karyawan WHERE usaha_id = ? AND aktif = 1 ORDER BY nama ASC'
		: 'SELECT * FROM karyawan WHERE usaha_id = ? ORDER BY nama ASC';
	return koneksiBuku().prepare(kueri).all(usahaId) as Karyawan[];
}

export type HasilCariKaryawan = { karyawan?: Karyawan; pilihan: string[]; alasan?: string };

// Pencocokan sengaja deterministik: id angka, NIP persis, lalu nama persis
// (tanpa beda huruf besar/spasi). Kalau lebih dari satu cocok, kembalikan
// pilihan — jangan menebak orang.
export function cariKaryawan(usahaId: number, kueri: string): HasilCariKaryawan {
	const daftar = daftarKaryawan(usahaId, false);
	const pilihan = daftar.map((k) => k.nama);
	const isi = kueri.trim();
	if (!isi) return { pilihan, alasan: 'Nama karyawan kosong.' };

	const kunci = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim();

	if (/^\d+$/.test(isi)) {
		const lewatId = daftar.find((k) => k.id === Number(isi));
		if (lewatId) return { karyawan: lewatId, pilihan };
	}

	const lewatNip = daftar.find((k) => k.nip && kunci(k.nip) === kunci(isi));
	if (lewatNip) return { karyawan: lewatNip, pilihan };

	const persis = daftar.filter((k) => kunci(k.nama) === kunci(isi));
	if (persis.length === 1) return { karyawan: persis[0], pilihan };

	const memuat = daftar.filter((k) => kunci(k.nama).includes(kunci(isi)));
	if (memuat.length === 1) return { karyawan: memuat[0], pilihan };

	return {
		pilihan,
		alasan:
			persis.length > 1 || memuat.length > 1
				? `Nama "${isi}" cocok dengan lebih dari satu karyawan.`
				: `Karyawan "${isi}" belum ada.`,
	};
}

export type MasukanKaryawan = {
	nama: string;
	nomor?: string;
	nip?: string;
	jabatan?: string;
	tanggal_masuk?: string;
	tipe?: 'bulanan' | 'harian' | 'per_jam';
	gaji_pokok: number;
	tunjangan_tetap?: number;
	tarif_lembur?: number;
	status_ptkp?: string;
	rekening?: string;
};

export type HasilTambahKaryawan = {
	karyawan: Karyawan;
	sudah_ada: boolean;
	teks: string;
};

// Validasi satu baris karyawan tanpa menulis apa pun. Dipakai tambahKaryawan
// (satu orang) dan tambahKaryawanBatch (banyak orang), supaya aturannya persis
// sama: kalau satu jalur melonggar, jalur lain tidak ikut melonggar.
type MasukanTervalidasi = {
	nama: string;
	gajiPokok: number;
	tunjangan: number;
	tarifLembur: number;
	tanggalMasuk: string;
	jid: string | null;
};

function validasiMasukanKaryawan(masukan: MasukanKaryawan): MasukanTervalidasi {
	const nama = String(masukan.nama ?? '').trim().slice(0, 80);
	if (nama.length < 2) {
		throw new BukuError('nama_tidak_valid', 'Nama karyawan minimal 2 karakter.');
	}
	const gajiPokok = rapikanNominal(masukan.gaji_pokok, 'Gaji pokok');
	if (gajiPokok <= 0) {
		throw new BukuError('gaji_pokok_kosong', 'Gaji pokok harus lebih dari nol.');
	}
	const tunjangan = rapikanNominal(masukan.tunjangan_tetap, 'Tunjangan tetap');
	const tarifLembur = rapikanNominal(masukan.tarif_lembur, 'Tarif lembur');
	const tanggalMasuk = masukan.tanggal_masuk
		? validasiTanggal(masukan.tanggal_masuk)
		: tanggalWib();

	// Nomor karyawan opsional. Kalau diisi, nomor itu juga didaftarkan sebagai
	// pengguna peran karyawan supaya bisa meminta slip sendiri nanti. Statusnya
	// BELUM terverifikasi: slip tidak boleh dikirim sebelum kode diverifikasi.
	let jid: string | null = null;
	if (masukan.nomor?.trim()) {
		jid = normalisasiNomor(masukan.nomor).jid;
	}

	return { nama, gajiPokok, tunjangan, tarifLembur, tanggalMasuk, jid };
}

export function tambahKaryawan(
	usahaId: number,
	oleh: string,
	masukan: MasukanKaryawan,
): HasilTambahKaryawan {
	const { nama, gajiPokok, tunjangan, tarifLembur, tanggalMasuk, jid } =
		validasiMasukanKaryawan(masukan);

	return denganTransaksi(() => {
		const k = koneksiBuku();
		const lama = k
			.prepare('SELECT * FROM karyawan WHERE usaha_id = ? AND lower(trim(nama)) = lower(trim(?))')
			.get(usahaId, nama) as Karyawan | undefined;

		if (lama) {
			k.prepare(
				`UPDATE karyawan SET jid = COALESCE(?, jid), nip = COALESCE(?, nip),
				   jabatan = COALESCE(?, jabatan), tanggal_masuk = COALESCE(?, tanggal_masuk),
				   tipe = COALESCE(?, tipe), gaji_pokok = ?, tunjangan_tetap = ?,
				   tarif_lembur = ?, status_ptkp = COALESCE(?, status_ptkp),
				   rekening = COALESCE(?, rekening), aktif = 1
				 WHERE id = ?`,
			).run(
				jid,
				masukan.nip?.trim() || null,
				masukan.jabatan?.trim() || null,
				masukan.tanggal_masuk ? tanggalMasuk : null,
				masukan.tipe ?? null,
				gajiPokok,
				tunjangan,
				tarifLembur,
				masukan.status_ptkp?.trim() || null,
				masukan.rekening?.trim() || null,
				lama.id,
			);
		} else {
			k.prepare(
				`INSERT INTO karyawan
				   (usaha_id, nama, jid, nip, jabatan, tanggal_masuk, tipe, gaji_pokok,
				    tunjangan_tetap, tarif_lembur, status_ptkp, rekening, aktif, dibuat)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
			).run(
				usahaId,
				nama,
				jid,
				masukan.nip?.trim() || null,
				masukan.jabatan?.trim() || null,
				tanggalMasuk,
				masukan.tipe ?? 'bulanan',
				gajiPokok,
				tunjangan,
				tarifLembur,
				masukan.status_ptkp?.trim() || null,
				masukan.rekening?.trim() || null,
				waktuIso(),
			);
		}

		if (jid) daftarkanPenggunaKaryawan(usahaId, jid, nama);

		const hasil = k
			.prepare('SELECT * FROM karyawan WHERE usaha_id = ? AND lower(trim(nama)) = lower(trim(?))')
			.get(usahaId, nama) as Karyawan;

		// Rekening sengaja tidak ikut audit maupun teks balasan.
		catatAudit({
			usaha_id: usahaId,
			jid: oleh,
			aksi: lama ? 'karyawan:ubah' : 'karyawan:tambah',
			entitas: 'karyawan',
			entitas_id: hasil.id,
			data: {
				nama,
				jabatan: hasil.jabatan,
				gaji_pokok: gajiPokok,
				tunjangan_tetap: tunjangan,
				punya_nomor: Boolean(jid),
				punya_rekening: Boolean(hasil.rekening),
			},
		});

		return {
			karyawan: hasil,
			sudah_ada: Boolean(lama),
			teks: `${lama ? 'Data' : 'Karyawan'} ${nama} ${lama ? 'diperbarui' : 'ditambahkan'}. Gaji pokok ${rupiah(
				gajiPokok,
			)}${tunjangan > 0 ? `, tunjangan tetap ${rupiah(tunjangan)}` : ''}${
				jid ? ', nomor sudah terdaftar tetapi belum terverifikasi' : ', belum ada nomor WhatsApp'
			}.`,
		};
	});
}

// Pengguna peran karyawan selalu mulai dari terverifikasi = 0. Pemilik yang
// menambahkan nomor tidak membuat nomor itu bisa menerima slip sebelum kode
// verifikasi dicocokkan oleh karyawannya sendiri.
function daftarkanPenggunaKaryawan(usahaId: number, jid: string, nama: string): void {
	const k = koneksiBuku();
	const lama = k
		.prepare('SELECT peran, terverifikasi FROM pengguna WHERE usaha_id = ? AND jid = ?')
		.get(usahaId, jid) as { peran?: string; terverifikasi?: number } | undefined;
	if (lama?.peran === 'pemilik') {
		throw new BukuError(
			'sudah_pemilik',
			'Nomor itu adalah pemilik usaha ini, jadi tidak bisa didaftarkan sebagai karyawan.',
		);
	}
	k.prepare(
		`INSERT INTO pengguna (usaha_id, jid, nama, peran, aktif, terverifikasi, dibuat)
		 VALUES (?, ?, ?, 'karyawan', 1, 0, ?)
		 ON CONFLICT(usaha_id, jid) DO UPDATE SET nama = COALESCE(excluded.nama, pengguna.nama),
		   peran = 'karyawan', aktif = 1`,
	).run(usahaId, jid, nama, waktuIso());
}

// ---------------------------------------------------------------------------
// Tambah karyawan massal (batch)
// ---------------------------------------------------------------------------
//
// Aturan yang dipegang:
//   1. SEMUA baris divalidasi lebih dulu. Kalau satu baris gagal, tidak ada satu
//      pun yang tersimpan (atomik): satu transaksi database, rollback penuh.
//   2. Nama yang sudah ada dan nama yang MIRIP tidak ditimpa diam-diam. Konflik
//      dikembalikan sebagai daftar, dan penyimpanan hanya lanjut kalau pemanggil
//      mengirim konfirmasi_timpa: true.
//   3. Ringkasan (jumlah, total gaji pokok, total tunjangan, daftar konflik)
//      dihitung di sini, bukan oleh model.
//   4. Baris yang sama-sama ada di dalam satu kiriman juga dianggap konflik:
//      dua "Budi" dalam satu daftar tidak boleh menghasilkan dua baris.

export type KonflikKaryawan = {
	nama: string;
	jenis: 'sudah_ada' | 'mirip' | 'dobel_di_kiriman' | 'nomor_sama';
	dengan: string;
	karyawan_id?: number;
	gaji_pokok_lama?: number;
};

export type HasilBatchKaryawan = {
	jumlah: number;
	jumlah_tersimpan: number;
	total_gaji_pokok: number;
	total_tunjangan: number;
	konflik: KonflikKaryawan[];
	tersimpan: Array<{ id: number; nama: string; gaji_pokok: number; tunjangan_tetap: number }>;
	teks: string;
};

// Nama dibandingkan tanpa beda huruf besar, tanda baca, dan spasi berlebih.
function kunciNama(nama: string): string {
	return nama
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[^a-z0-9 ]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

// "Mirip" = salah satu nama memuat nama yang lain sebagai kata utuh, atau
// hanya berbeda satu kata. Sengaja konservatif: lebih baik meminta konfirmasi
// daripada menggabungkan dua orang yang berbeda.
function namaMirip(a: string, b: string): boolean {
	const ka = kunciNama(a);
	const kb = kunciNama(b);
	if (!ka || !kb) return false;
	if (ka === kb) return true;
	const pa = ka.split(' ');
	const pb = kb.split(' ');
	const pendek = pa.length <= pb.length ? pa : pb;
	const panjang = pa.length <= pb.length ? pb : pa;
	// Semua kata nama pendek muncul di nama panjang: "Budi" vs "Budi Santoso".
	if (pendek.every((kata) => panjang.includes(kata))) return true;
	// Beda satu kata saja, mis. "Budi Santoso" vs "Budi Santosa".
	if (pa.length === pb.length && pa.length >= 2) {
		let beda = 0;
		for (let i = 0; i < pa.length; i += 1) {
			if (pa[i] !== pb[i]) beda += 1;
			if (beda > 1) return false;
		}
		return beda === 1;
	}
	return false;
}

export function periksaKonflikKaryawan(
	usahaId: number,
	daftar: MasukanKaryawan[],
): KonflikKaryawan[] {
	const lama = daftarKaryawan(usahaId, false);
	const konflik: KonflikKaryawan[] = [];
	const nomorDipakai = new Map<string, string>();

	for (const item of daftar) {
		const nama = String(item.nama ?? '').trim();
		if (!nama) continue;

		const persis = lama.find((k) => kunciNama(k.nama) === kunciNama(nama));
		if (persis) {
			konflik.push({
				nama,
				jenis: 'sudah_ada',
				dengan: persis.nama,
				karyawan_id: persis.id,
				gaji_pokok_lama: persis.gaji_pokok,
			});
		} else {
			const mirip = lama.filter((k) => namaMirip(k.nama, nama));
			for (const k of mirip) {
				konflik.push({
					nama,
					jenis: 'mirip',
					dengan: k.nama,
					karyawan_id: k.id,
					gaji_pokok_lama: k.gaji_pokok,
				});
			}
		}

		// Dua baris di kiriman yang sama dengan nama yang sama/mirip.
		for (const lain of daftar) {
			if (lain === item) continue;
			const namaLain = String(lain.nama ?? '').trim();
			if (!namaLain) continue;
			if (kunciNama(namaLain) === kunciNama(nama)) {
				// Cukup catat sekali per pasangan.
				const sudah = konflik.some(
					(c) =>
						c.jenis === 'dobel_di_kiriman' &&
						kunciNama(c.nama) === kunciNama(nama) &&
						kunciNama(c.dengan) === kunciNama(namaLain),
				);
				if (!sudah) {
					konflik.push({
						nama,
						jenis: 'dobel_di_kiriman',
						dengan: namaLain,
					});
				}
				break;
			}
		}

		// Nomor WhatsApp yang sama untuk dua karyawan berbeda.
		const nomor = item.nomor?.trim();
		if (nomor) {
			let jid = '';
			try {
				jid = normalisasiNomor(nomor).jid;
			} catch {
				jid = '';
			}
			if (jid) {
				const pemilikNomor =
					lama.find((k) => k.jid === jid && kunciNama(k.nama) !== kunciNama(nama))?.nama ??
					nomorDipakai.get(jid);
				if (pemilikNomor) {
					konflik.push({ nama, jenis: 'nomor_sama', dengan: pemilikNomor });
				}
				nomorDipakai.set(jid, nama);
			}
		}
	}

	return konflik;
}

export function tambahKaryawanBatch(
	usahaId: number,
	oleh: string,
	daftar: MasukanKaryawan[],
	opsi: { konfirmasi_timpa?: boolean } = {},
): HasilBatchKaryawan {
	if (!Array.isArray(daftar) || daftar.length === 0) {
		throw new BukuError('daftar_kosong', 'Daftar karyawan kosong.');
	}
	if (daftar.length > 200) {
		throw new BukuError(
			'daftar_terlalu_banyak',
			'Maksimal 200 karyawan sekali kirim. Pecah menjadi beberapa kiriman.',
			{ jumlah: daftar.length },
		);
	}

	// Tahap 1: validasi SEMUA baris. Tidak ada yang ditulis di tahap ini.
	const tervalidasi: MasukanTervalidasi[] = [];
	const gagal: Array<{ baris: number; nama: string; kode: string; alasan: string }> = [];
	daftar.forEach((item, indeks) => {
		try {
			tervalidasi.push(validasiMasukanKaryawan(item));
		} catch (error) {
			if (!(error instanceof BukuError)) throw error;
			gagal.push({
				baris: indeks + 1,
				nama: String(item?.nama ?? '').slice(0, 80),
				kode: error.kode,
				alasan: error.message,
			});
		}
	});
	if (gagal.length > 0) {
		throw new BukuError(
			'baris_tidak_valid',
			`${gagal.length} dari ${daftar.length} baris belum benar, jadi tidak ada yang disimpan. Perbaiki dulu baris yang disebut.`,
			{ baris_gagal: gagal, tersimpan: 0 },
		);
	}

	// Tahap 2: konflik nama/nomor. Tanpa konfirmasi, tidak ada yang disimpan.
	const konflik = periksaKonflikKaryawan(usahaId, daftar);
	if (konflik.length > 0 && !opsi.konfirmasi_timpa) {
		throw new BukuError(
			'konflik_nama',
			`Ada ${konflik.length} nama yang sudah terdaftar atau mirip dengan karyawan yang ada. Belum ada yang disimpan. Tunjukkan daftar konflik ke user dan minta konfirmasi sebelum menyimpan.`,
			{
				konflik,
				tersimpan: 0,
				jumlah: daftar.length,
				total_gaji_pokok: tervalidasi.reduce((n, x) => n + x.gajiPokok, 0),
				total_tunjangan: tervalidasi.reduce((n, x) => n + x.tunjangan, 0),
				butuh: ['konfirmasi_timpa'],
			},
		);
	}

	// Tahap 3: simpan semuanya dalam SATU transaksi. Kalau satu gagal (mis.
	// nomor milik pemilik), seluruh kiriman batal.
	return denganTransaksi(() => {
		const k = koneksiBuku();
		const tersimpan: HasilBatchKaryawan['tersimpan'] = [];

		daftar.forEach((item, indeks) => {
			const v = tervalidasi[indeks];
			const lama = k
				.prepare(
					'SELECT * FROM karyawan WHERE usaha_id = ? AND lower(trim(nama)) = lower(trim(?))',
				)
				.get(usahaId, v.nama) as Karyawan | undefined;

			if (lama) {
				k.prepare(
					`UPDATE karyawan SET jid = COALESCE(?, jid), nip = COALESCE(?, nip),
					   jabatan = COALESCE(?, jabatan), tanggal_masuk = COALESCE(?, tanggal_masuk),
					   tipe = COALESCE(?, tipe), gaji_pokok = ?, tunjangan_tetap = ?,
					   tarif_lembur = ?, status_ptkp = COALESCE(?, status_ptkp),
					   rekening = COALESCE(?, rekening), aktif = 1
					 WHERE id = ?`,
				).run(
					v.jid,
					item.nip?.trim() || null,
					item.jabatan?.trim() || null,
					item.tanggal_masuk ? v.tanggalMasuk : null,
					item.tipe ?? null,
					v.gajiPokok,
					v.tunjangan,
					v.tarifLembur,
					item.status_ptkp?.trim() || null,
					item.rekening?.trim() || null,
					lama.id,
				);
			} else {
				k.prepare(
					`INSERT INTO karyawan
					   (usaha_id, nama, jid, nip, jabatan, tanggal_masuk, tipe, gaji_pokok,
					    tunjangan_tetap, tarif_lembur, status_ptkp, rekening, aktif, dibuat)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
				).run(
					usahaId,
					v.nama,
					v.jid,
					item.nip?.trim() || null,
					item.jabatan?.trim() || null,
					v.tanggalMasuk,
					item.tipe ?? 'bulanan',
					v.gajiPokok,
					v.tunjangan,
					v.tarifLembur,
					item.status_ptkp?.trim() || null,
					item.rekening?.trim() || null,
					waktuIso(),
				);
			}

			if (v.jid) daftarkanPenggunaKaryawan(usahaId, v.jid, v.nama);

			const hasil = k
				.prepare(
					'SELECT * FROM karyawan WHERE usaha_id = ? AND lower(trim(nama)) = lower(trim(?))',
				)
				.get(usahaId, v.nama) as Karyawan;

			tersimpan.push({
				id: hasil.id,
				nama: hasil.nama,
				gaji_pokok: hasil.gaji_pokok,
				tunjangan_tetap: hasil.tunjangan_tetap,
			});
		});

		const totalGajiPokok = tersimpan.reduce((n, x) => n + x.gaji_pokok, 0);
		const totalTunjangan = tersimpan.reduce((n, x) => n + x.tunjangan_tetap, 0);

		// Satu baris audit untuk seluruh kiriman; rekening tidak pernah masuk.
		catatAudit({
			usaha_id: usahaId,
			jid: oleh,
			aksi: 'karyawan:batch',
			entitas: 'karyawan',
			entitas_id: `${tersimpan.length} baris`,
			data: {
				jumlah: tersimpan.length,
				total_gaji_pokok: totalGajiPokok,
				total_tunjangan: totalTunjangan,
				konflik_ditimpa: opsi.konfirmasi_timpa ? konflik.length : 0,
				nama: tersimpan.map((x) => x.nama),
			},
		});

		return {
			jumlah: daftar.length,
			jumlah_tersimpan: tersimpan.length,
			total_gaji_pokok: totalGajiPokok,
			total_tunjangan: totalTunjangan,
			konflik,
			tersimpan,
			teks: `${tersimpan.length} karyawan disimpan. Total gaji pokok ${rupiah(
				totalGajiPokok,
			)}, total tunjangan tetap ${rupiah(totalTunjangan)}.${
				konflik.length > 0 ? ` ${konflik.length} konflik nama ditimpa atas konfirmasi.` : ''
			}`,
		};
	});
}

export type MasukanUbahKaryawan = Partial<MasukanKaryawan> & {
	karyawan: string;
	aktif?: boolean;
	// P13: false berarti karyawan ini tidak dipotong BPJS.
	kena_bpjs?: boolean;
};

export function ubahKaryawan(
	usahaId: number,
	oleh: string,
	masukan: MasukanUbahKaryawan,
): HasilTambahKaryawan {
	const cari = cariKaryawan(usahaId, masukan.karyawan);
	if (!cari.karyawan) {
		throw new BukuError('karyawan_tidak_ada', cari.alasan ?? 'Karyawan tidak ditemukan.', {
			pilihan: cari.pilihan,
		});
	}
	const lama = cari.karyawan;
	const nama = masukan.nama?.trim().slice(0, 80) || lama.nama;

	const gajiPokok =
		masukan.gaji_pokok === undefined ? lama.gaji_pokok : rapikanNominal(masukan.gaji_pokok, 'Gaji pokok');
	if (gajiPokok <= 0) {
		throw new BukuError('gaji_pokok_kosong', 'Gaji pokok harus lebih dari nol.');
	}
	const tunjangan =
		masukan.tunjangan_tetap === undefined
			? lama.tunjangan_tetap
			: rapikanNominal(masukan.tunjangan_tetap, 'Tunjangan tetap');
	const tarifLembur =
		masukan.tarif_lembur === undefined
			? lama.tarif_lembur
			: rapikanNominal(masukan.tarif_lembur, 'Tarif lembur');

	let jid = lama.jid;
	if (masukan.nomor !== undefined) {
		jid = masukan.nomor.trim() ? normalisasiNomor(masukan.nomor).jid : null;
	}

	return denganTransaksi(() => {
		const k = koneksiBuku();
		k.prepare(
			`UPDATE karyawan SET nama = ?, jid = ?, nip = ?, jabatan = ?, tipe = ?,
			   gaji_pokok = ?, tunjangan_tetap = ?, tarif_lembur = ?, status_ptkp = ?,
			   rekening = ?, kena_bpjs = ?, aktif = ?
			 WHERE id = ?`,
		).run(
			nama,
			jid,
			masukan.nip?.trim() || lama.nip,
			masukan.jabatan?.trim() || lama.jabatan,
			masukan.tipe ?? lama.tipe,
			gajiPokok,
			tunjangan,
			tarifLembur,
			masukan.status_ptkp?.trim() || lama.status_ptkp,
			masukan.rekening?.trim() || lama.rekening,
			masukan.kena_bpjs === undefined ? Number(lama.kena_bpjs ?? 1) : masukan.kena_bpjs ? 1 : 0,
			masukan.aktif === undefined ? lama.aktif : masukan.aktif ? 1 : 0,
			lama.id,
		);

		if (jid) daftarkanPenggunaKaryawan(usahaId, jid, nama);

		const hasil = k.prepare('SELECT * FROM karyawan WHERE id = ?').get(lama.id) as Karyawan;

		catatAudit({
			usaha_id: usahaId,
			jid: oleh,
			aksi: 'karyawan:ubah',
			entitas: 'karyawan',
			entitas_id: lama.id,
			data: {
				sebelum: { nama: lama.nama, gaji_pokok: lama.gaji_pokok, aktif: lama.aktif },
				sesudah: { nama: hasil.nama, gaji_pokok: hasil.gaji_pokok, aktif: hasil.aktif },
			},
		});

		return {
			karyawan: hasil,
			sudah_ada: true,
			teks: `Data ${hasil.nama} diperbarui. Gaji pokok ${rupiah(hasil.gaji_pokok)}${
				hasil.aktif ? '' : ' (nonaktif)'
			}.`,
		};
	});
}

// ---------------------------------------------------------------------------
// Absensi dan lembur
// ---------------------------------------------------------------------------

export type Absensi = {
	id: number;
	karyawan_id: number;
	tanggal: string;
	status: string;
	jam_masuk: string | null;
	jam_keluar: string | null;
	lembur_menit: number;
	catatan: string | null;
	dibuat: string;
};

export type HasilAbsensi = {
	karyawan: Karyawan;
	jumlah: number;
	tanggal: string[];
	teks: string;
};

// Satu panggilan bisa mengisi satu hari atau satu rentang hari. Untuk rentang,
// semua hari diisi dengan status yang sama; hari yang sudah ada ditimpa
// (absensi bukan jurnal, jadi boleh diperbarui sebelum gaji difinalkan).
// catatLembur bergantung pada perilaku "timpa" ini untuk menambah lembur ke
// hari yang sudah hadir; penulis massal (P14) sengaja memakai aturan berbeda.
export function catatAbsensi(opsi: {
	usahaId: number;
	oleh: string;
	karyawan: Karyawan;
	dari: string;
	sampai?: string;
	status: StatusAbsensi;
	jam_masuk?: string;
	jam_keluar?: string;
	lembur_menit?: number;
	catatan?: string;
}): HasilAbsensi {
	const dari = validasiTanggal(opsi.dari);
	const sampai = validasiTanggal(opsi.sampai ?? opsi.dari);
	if (sampai < dari) {
		throw new BukuError('rentang_terbalik', 'Tanggal "sampai" tidak boleh sebelum tanggal "dari".');
	}
	if (!STATUS_ABSENSI.includes(opsi.status)) {
		throw new BukuError(
			'status_tidak_valid',
			`Status absensi "${opsi.status}" tidak dikenal. Pilihan: ${STATUS_ABSENSI.join(', ')}.`,
			{ pilihan: [...STATUS_ABSENSI] },
		);
	}

	const lembur = Number(opsi.lembur_menit ?? 0);
	if (!Number.isInteger(lembur) || lembur < 0 || lembur > 24 * 60) {
		throw new BukuError('lembur_tidak_valid', 'Lembur harus bilangan bulat 0-1440 menit per hari.');
	}

	const hari: string[] = [];
	for (let t = dari; t <= sampai; ) {
		hari.push(t);
		if (hari.length > 62) {
			throw new BukuError('rentang_terlalu_panjang', 'Satu panggilan maksimal 62 hari.');
		}
		const d = new Date(`${t}T00:00:00Z`);
		d.setUTCDate(d.getUTCDate() + 1);
		t = d.toISOString().slice(0, 10);
	}

	return denganTransaksi(() => {
		const k = koneksiBuku();
		const waktu = waktuIso();
		for (const t of hari) {
			k.prepare(
				`INSERT INTO absensi
				   (karyawan_id, tanggal, status, jam_masuk, jam_keluar, lembur_menit, catatan, dibuat)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(karyawan_id, tanggal) DO UPDATE SET
				   status = excluded.status,
				   jam_masuk = COALESCE(excluded.jam_masuk, absensi.jam_masuk),
				   jam_keluar = COALESCE(excluded.jam_keluar, absensi.jam_keluar),
				   lembur_menit = excluded.lembur_menit,
				   catatan = COALESCE(excluded.catatan, absensi.catatan)`,
			).run(
				opsi.karyawan.id,
				t,
				opsi.status,
				opsi.jam_masuk?.trim() || null,
				opsi.jam_keluar?.trim() || null,
				lembur,
				opsi.catatan?.trim() || null,
				waktu,
			);
		}

		catatAudit({
			usaha_id: opsi.usahaId,
			jid: opsi.oleh,
			aksi: 'absensi:catat',
			entitas: 'absensi',
			entitas_id: opsi.karyawan.id,
			data: { dari, sampai, status: opsi.status, lembur_menit: lembur, hari: hari.length },
		});

		return {
			karyawan: opsi.karyawan,
			jumlah: hari.length,
			tanggal: hari,
			teks:
				hari.length === 1
					? `Absensi ${opsi.karyawan.nama} ${tanggalPendek(dari)}: ${opsi.status}${
							lembur > 0 ? `, lembur ${lembur} menit` : ''
						}.`
					: `Absensi ${opsi.karyawan.nama} ${hari.length} hari (${tanggalPendek(dari)}–${tanggalPendek(
							sampai,
						)}): ${opsi.status}${lembur > 0 ? `, lembur ${lembur} menit per hari` : ''}.`,
		};
	});
}

// Lembur dicatat sebagai absensi hari itu dengan status 'hadir' kalau belum
// ada. Kalau sudah ada, status lama dipertahankan dan hanya lembur yang diubah.
export function catatLembur(opsi: {
	usahaId: number;
	oleh: string;
	karyawan: Karyawan;
	tanggal: string;
	jam: number;
}): HasilAbsensi {
	const menit = Math.round(Number(opsi.jam) * 60);
	if (!Number.isFinite(menit) || menit <= 0) {
		throw new BukuError('lembur_tidak_valid', 'Jam lembur harus lebih dari nol.');
	}
	return catatAbsensi({
		usahaId: opsi.usahaId,
		oleh: opsi.oleh,
		karyawan: opsi.karyawan,
		dari: opsi.tanggal,
		status: 'hadir',
		lembur_menit: menit,
	});
}


export function absensiBulan(usahaId: number, periode: string): Absensi[] {
	const bulan = validasiBulan(periode);
	return koneksiBuku()
		.prepare(
			`SELECT a.* FROM absensi a JOIN karyawan k ON k.id = a.karyawan_id
			 WHERE k.usaha_id = ? AND substr(a.tanggal, 1, 7) = ?
			 ORDER BY a.tanggal ASC`,
		)
		.all(usahaId, bulan) as Absensi[];
}

// ---------------------------------------------------------------------------
// P14: absensi massal (banyak karyawan, pola sebulan, salin bulan lalu)
// ---------------------------------------------------------------------------
//
// Tiga pagar yang dipegang:
//   1. `simpan` default false -> hanya pratinjau, tidak menulis apa pun.
//   2. Tanggal yang sudah punya absensi TIDAK ditimpa; dilewati dan disebut.
//   3. Salin bulan lalu menyebut sumbernya di teks pratinjau.

export type BarisAbsensiMassal = {
	karyawan_id: number;
	nama: string;
	tanggal: string;
	status: StatusAbsensi;
	jam_masuk?: string;
	jam_keluar?: string;
};

export type HasilAbsensiMassal = {
	jumlah: number;
	per_status: Record<string, number>;
	dilewati: string[];
	tersimpan: boolean;
	teks: string;
};

const NAMA_HARI = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'] as const;

function hariDari(tanggal: string): string {
	return NAMA_HARI[new Date(`${tanggal}T00:00:00Z`).getUTCDay()];
}

export function absensiMassal(opsi: {
	usahaId: number;
	oleh: string;
	karyawan: Karyawan[];
	dari: string;
	sampai: string;
	pola?: Array<{ hari: string[]; status: StatusAbsensi }>;
	salinDari?: string;
	jam_masuk?: string;
	jam_keluar?: string;
	simpan?: boolean;
}): HasilAbsensiMassal {
	const dari = validasiTanggal(opsi.dari);
	const sampai = validasiTanggal(opsi.sampai);
	if (sampai < dari) {
		throw new BukuError('rentang_terbalik', 'Tanggal "sampai" tidak boleh sebelum tanggal "dari".');
	}
	if (opsi.karyawan.length === 0) {
		throw new BukuError('belum_ada_karyawan', 'Belum ada karyawan aktif untuk diisi absensinya.');
	}
	const pola = (opsi.pola ?? []).map((p) => ({
		hari: p.hari.map((h) => h.trim().toLowerCase()),
		status: p.status,
	}));
	if (pola.length === 0 && !opsi.salinDari) {
		throw new BukuError(
			'pola_kosong',
			'Isi "pola" (hari apa statusnya apa) atau "salin_dari" (bulan sumber "YYYY-MM").',
		);
	}
	for (const p of pola) {
		if (!STATUS_ABSENSI.includes(p.status)) {
			throw new BukuError(
				'status_tidak_valid',
				`Status absensi "${p.status}" tidak dikenal. Pilihan: ${STATUS_ABSENSI.join(', ')}.`,
				{ pilihan: [...STATUS_ABSENSI] },
			);
		}
		for (const h of p.hari) {
			if (!(NAMA_HARI as readonly string[]).includes(h)) {
				throw new BukuError('hari_tidak_valid', `Hari "${h}" tidak dikenal. Pakai nama hari Indonesia.`);
			}
		}
	}
	const salinDari = opsi.salinDari ? validasiBulan(opsi.salinDari) : undefined;
	if (salinDari && salinDari >= dari.slice(0, 7)) {
		throw new BukuError('salin_bukan_bulan_lalu', 'Bulan sumber salinan harus sebelum bulan tujuan.');
	}

	const tanggal: string[] = [];
	for (let t = dari; t <= sampai; ) {
		tanggal.push(t);
		if (tanggal.length > 62) {
			throw new BukuError('rentang_terlalu_panjang', 'Satu panggilan maksimal 62 hari.');
		}
		const d = new Date(`${t}T00:00:00Z`);
		d.setUTCDate(d.getUTCDate() + 1);
		t = d.toISOString().slice(0, 10);
	}

	const k = koneksiBuku();
	const ada = new Set(
		(
			k
				.prepare('SELECT karyawan_id, tanggal FROM absensi WHERE tanggal BETWEEN ? AND ?')
				.all(dari, sampai) as Array<{ karyawan_id: number; tanggal: string }>
		).map((r) => `${r.karyawan_id}|${r.tanggal}`),
	);

	// Sumber salinan: status + jam per (karyawan, tanggal) bulan lalu.
	const sumber = new Map<string, Absensi>();
	if (salinDari) {
		for (const a of absensiBulan(opsi.usahaId, salinDari)) sumber.set(`${a.karyawan_id}|${a.tanggal}`, a);
	}

	const baris: BarisAbsensiMassal[] = [];
	const dilewati: string[] = [];
	for (const karyawan of opsi.karyawan) {
		for (const t of tanggal) {
			if (ada.has(`${karyawan.id}|${t}`)) {
				dilewati.push(`${karyawan.nama} ${tanggalPendek(t)}`);
				continue;
			}
			let status: StatusAbsensi | undefined;
			let jamMasuk = opsi.jam_masuk?.trim() || undefined;
			let jamKeluar = opsi.jam_keluar?.trim() || undefined;
			if (salinDari) {
				const asal = sumber.get(`${karyawan.id}|${salinDari}-${t.slice(8, 10)}`);
				if (!asal) continue; // tanggal itu tidak ada di bulan sumber
				status = asal.status as StatusAbsensi;
				jamMasuk = asal.jam_masuk ?? jamMasuk;
				jamKeluar = asal.jam_keluar ?? jamKeluar;
			} else {
				const hari = hariDari(t);
				status = pola.find((p) => p.hari.includes(hari))?.status ?? 'libur';
			}
			baris.push({
				karyawan_id: karyawan.id,
				nama: karyawan.nama,
				tanggal: t,
				status,
				jam_masuk: status === 'hadir' ? jamMasuk : undefined,
				jam_keluar: status === 'hadir' ? jamKeluar : undefined,
			});
		}
	}

	const perStatus: Record<string, number> = {};
	for (const b of baris) perStatus[b.status] = (perStatus[b.status] ?? 0) + 1;
	const ringkasStatus = Object.entries(perStatus)
		.map(([s, n]) => `${n} ${s}`)
		.join(', ');

	const teks = [
		`${opsi.simpan ? 'Tercatat' : 'Akan tercatat'} ${baris.length} hari${
			baris.length > 0 ? `: ${ringkasStatus}` : ''
		}.${opsi.simpan ? '' : ' Lanjut?'}`,
		...(salinDari
			? [`Disalin dari absensi ${bulanPanjang(salinDari)} (${sumber.size} baris).`]
			: []),
		...(dilewati.length > 0
			? [`Dilewati karena sudah ada catatan: ${dilewati.length} (${dilewati.slice(0, 8).join(', ')}${
					dilewati.length > 8 ? ', ...' : ''
				}).`]
			: []),
	].join(' ');

	if (!opsi.simpan) return { jumlah: baris.length, per_status: perStatus, dilewati, tersimpan: false, teks };

	return denganTransaksi(() => {
		const koneksi = koneksiBuku();
		const waktu = waktuIso();
		for (const b of baris) {
			koneksi
				.prepare(
					`INSERT INTO absensi
					   (karyawan_id, tanggal, status, jam_masuk, jam_keluar, lembur_menit, catatan, dibuat)
					 VALUES (?, ?, ?, ?, ?, 0, NULL, ?)
					 ON CONFLICT(karyawan_id, tanggal) DO NOTHING`,
				)
				.run(b.karyawan_id, b.tanggal, b.status, b.jam_masuk ?? null, b.jam_keluar ?? null, waktu);
		}

		catatAudit({
			usaha_id: opsi.usahaId,
			jid: opsi.oleh,
			aksi: 'absensi:massal',
			entitas: 'absensi',
			entitas_id: opsi.karyawan[0]?.id ?? 0,
			data: {
				dari,
				sampai,
				karyawan: opsi.karyawan.length,
				hari: baris.length,
				dilewati: dilewati.length,
				salin_dari: salinDari ?? null,
				pola: pola.length > 0 ? pola : null,
			},
		});

		return { jumlah: baris.length, per_status: perStatus, dilewati, tersimpan: true, teks };
	});
}

// ---------------------------------------------------------------------------
// Pinjaman (kasbon)
// ---------------------------------------------------------------------------

export type Pinjaman = {
	id: number;
	karyawan_id: number;
	tanggal: string;
	pokok: number;
	sisa: number;
	cicilan_per_bulan: number;
	keterangan: string | null;
	status: string;
	dibuat: string;
};

export type HasilPinjaman = { pinjaman: Pinjaman; teks: string };

export function catatPinjaman(opsi: {
	usahaId: number;
	oleh: string;
	karyawan: Karyawan;
	pokok: number;
	cicilan_per_bulan?: number;
	tanggal?: string;
	keterangan?: string;
}): HasilPinjaman {
	const pokok = rapikanNominal(opsi.pokok, 'Pokok pinjaman');
	if (pokok <= 0) throw new BukuError('pinjaman_kosong', 'Pokok pinjaman harus lebih dari nol.');
	const cicilan = rapikanNominal(opsi.cicilan_per_bulan, 'Cicilan per bulan');
	if (cicilan > pokok) {
		throw new BukuError('cicilan_terlalu_besar', 'Cicilan per bulan tidak boleh melebihi pokok pinjaman.');
	}
	const tanggal = validasiTanggal(opsi.tanggal ?? tanggalWib());

	return denganTransaksi(() => {
		const k = koneksiBuku();
		k.prepare(
			`INSERT INTO pinjaman
			   (karyawan_id, tanggal, pokok, sisa, cicilan_per_bulan, keterangan, status, dibuat)
			 VALUES (?, ?, ?, ?, ?, ?, 'aktif', ?)`,
		).run(
			opsi.karyawan.id,
			tanggal,
			pokok,
			pokok,
			cicilan,
			opsi.keterangan?.trim() || null,
			waktuIso(),
		);
		const pinjaman = k
			.prepare('SELECT * FROM pinjaman WHERE id = last_insert_rowid()')
			.get() as Pinjaman;

		catatAudit({
			usaha_id: opsi.usahaId,
			jid: opsi.oleh,
			aksi: 'pinjaman:catat',
			entitas: 'pinjaman',
			entitas_id: pinjaman.id,
			data: { karyawan: opsi.karyawan.nama, pokok, cicilan, tanggal },
		});

		return {
			pinjaman,
			teks: `Pinjaman ${opsi.karyawan.nama} dicatat: ${rupiah(pokok)}${
				cicilan > 0 ? `, cicilan ${rupiah(cicilan)} per bulan` : ', tanpa cicilan otomatis'
			}. Sisa ${rupiah(pokok)}.`,
		};
	});
}

export function pinjamanAktif(karyawanId: number): Pinjaman[] {
	return koneksiBuku()
		.prepare("SELECT * FROM pinjaman WHERE karyawan_id = ? AND status = 'aktif' ORDER BY tanggal ASC")
		.all(karyawanId) as Pinjaman[];
}

export function totalSisaPinjaman(karyawanId: number): number {
	return pinjamanAktif(karyawanId).reduce((n, p) => n + Number(p.sisa), 0);
}

// ---------------------------------------------------------------------------
// Perhitungan gaji
// ---------------------------------------------------------------------------

export type Penyesuaian = {
	karyawan: string;
	pph21?: number;
	potongan_lain?: number;
};

export type BarisGaji = {
	karyawan_id: number;
	nama: string;
	tipe?: string;
	hari_hadir: number;
	hari_alfa: number;
	jam_lembur: number;
	menit_lembur: number;
	// P2: jam kerja bulan itu, hanya terisi untuk tipe 'per_jam'.
	jam_kerja: number;
	gaji_pokok: number;
	tunjangan: number;
	tunjangan_harian?: number;
	lembur: number;
	bruto: number;
	potongan_absensi: number;
	pinjaman: number;
	bpjs_karyawan: number;
	bpjs_pemberi: number;
	pph21: number;
	potongan_lain: number;
	neto: number;
	catatan: string[];
	// Rincian rumus untuk pratinjau (mis. "Rp100.000 x 20 hari = ...").
	rincian?: string[];
};

export type HasilHitungGaji = {
	usaha_id: number;
	periode: string;
	tanggal_jurnal: string;
	hari_kerja: number;
	baris: BarisGaji[];
	total_bruto: number;
	total_potongan: number;
	total_neto: number;
	total_beban_gaji: number;
	total_bpjs_karyawan: number;
	total_bpjs_pemberi: number;
	total_pph21: number;
	total_pinjaman: number;
	total_potongan_lain: number;
	total_potongan_absensi: number;
	anomali: Array<{ kode: string; label: string; karyawan: string[] }>;
	teks: string;
};

function tarifLemburPerJam(k: Karyawan): number {
	if (Number(k.tarif_lembur) > 0) return Number(k.tarif_lembur);
	return Math.round((Number(k.gaji_pokok) / PEMBAGI_LEMBUR) * 1.5);
}

// P2: jam kerja dalam menit dari dua jam "HH:MM". Kosong atau tidak masuk akal = 0.
function menitKerja(masuk: string | null, keluar: string | null): number {
	const baca = (t: string | null) => {
		const c = /^(\d{1,2}):(\d{2})$/.exec((t ?? '').trim());
		if (!c) return undefined;
		const jam = Number(c[1]);
		const menit = Number(c[2]);
		if (jam > 23 || menit > 59) return undefined;
		return jam * 60 + menit;
	};
	const a = baca(masuk);
	const b = baca(keluar);
	if (a === undefined || b === undefined || b <= a) return 0;
	return b - a;
}

function hariDalamBulan(periode: string): number {
	return new Date(Date.UTC(Number(periode.slice(0, 4)), Number(periode.slice(5, 7)), 0)).getUTCDate();
}

// P12: bulan pertama kerja dihitung proporsional sejak tanggal masuk. Bulan
// lain tetap penuh, supaya angka karyawan bulanan yang sudah berjalan tidak
// berubah hanya karena kolom tanggal_masuk baru dibaca.
function gajiPokokPeriode(
	k: Karyawan,
	periode: string,
): { pokok: number; hari: number | null; total: number } {
	const total = hariDalamBulan(periode);
	const penuh = Number(k.gaji_pokok);
	const masuk = k.tanggal_masuk ?? '';
	if (masuk.slice(0, 7) !== periode) return { pokok: penuh, hari: null, total };
	const mulai = Number(masuk.slice(8, 10));
	if (!(mulai >= 1 && mulai <= total)) return { pokok: penuh, hari: null, total };
	const hari = total - mulai + 1;
	if (hari >= total) return { pokok: penuh, hari: null, total };
	return { pokok: Math.round((penuh * hari) / total), hari, total };
}

function cariPenyesuaian(daftar: Penyesuaian[], nama: string): Penyesuaian | undefined {
	const kunci = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim();
	return daftar.find((p) => kunci(p.karyawan) === kunci(nama));
}

// Pratinjau: hanya membaca. Tidak menulis payroll, jurnal, atau audit.
export function hitungGaji(opsi: {
	usahaId: number;
	periode: string;
	penyesuaian?: Penyesuaian[];
}): HasilHitungGaji {
	const periode = validasiBulan(opsi.periode);
	const hariKerja = angkaPengaturan(opsi.usahaId, 'gaji_hari_kerja', HARI_KERJA_DEFAULT);
	const batasUpah = angkaPengaturan(opsi.usahaId, 'gaji_batas_upah_bpjs', BATAS_UPAH_BPJS);
	const tanggalJurnal = `${periode}-${String(
		new Date(Date.UTC(Number(periode.slice(0, 4)), Number(periode.slice(5, 7)), 0)).getUTCDate(),
	).padStart(2, '0')}`;

	const karyawan = daftarKaryawan(opsi.usahaId, true);
	if (karyawan.length === 0) {
		throw new BukuError(
			'belum_ada_karyawan',
			'Belum ada karyawan aktif. Tambahkan karyawan dulu dengan tambah_karyawan.',
		);
	}

	const semuaAbsensi = absensiBulan(opsi.usahaId, periode);
	const penyesuaian = opsi.penyesuaian ?? [];
	// Tunjangan per hari hadir (P1a): satu angka per buku, diisi lewat atur_gaji.
	const tarifTunjanganHarian = angkaPengaturan(opsi.usahaId, 'tunjangan_harian', 0);

	// CATATAN PENTING: `karyawan.gaji_pokok` dipakai GANDA.
	//   - tipe 'bulanan' -> gaji pokok satu bulan (arti aslinya).
	//   - tipe 'harian'  -> TARIF HARIAN; gaji = tarif x hari hadir.
	//   - tipe 'per_jam' -> TARIF PER JAM; gaji = tarif x jam kerja absensi.
	// Kalau nanti v1.1 menambah kolom `tarif_satuan`/`satuan`, pindahkan tarif
	// ke sana dan kembalikan arti gaji_pokok. Lihat docs/CODE-MAP.md.
	const baris: BarisGaji[] = karyawan.map((k) => {
		const absensiKaryawan = semuaAbsensi.filter((a) => a.karyawan_id === k.id);
		const hariHadir = absensiKaryawan.filter((a) => a.status === 'hadir').length;
		const hariAlfa = absensiKaryawan.filter((a) => a.status === 'alfa').length;
		const menitLembur = absensiKaryawan.reduce((n, a) => n + Number(a.lembur_menit ?? 0), 0);
		const jamLembur = Math.floor(menitLembur / 60);

		const tipe = (k.tipe ?? 'bulanan').trim() || 'bulanan';
		const harian = tipe === 'harian';
		const perJam = tipe === 'per_jam';
		const gajiPokokPenuh = Number(k.gaji_pokok);
		const tunjangan = Number(k.tunjangan_tetap);
		const tarif = tarifLemburPerJam(k);
		const lembur = Math.round((tarif * menitLembur) / 60);

		// P2: jam kerja dihitung dari absensi (jam_masuk..jam_keluar), tidak
		// disimpan sebagai kolom baru.
		const jamKerja = perJam
			? absensiKaryawan.reduce((n, a) => n + menitKerja(a.jam_masuk, a.jam_keluar), 0) / 60
			: 0;

		const proporsional = harian
			? { pokok: gajiPokokPenuh * hariHadir, hari: null, total: hariDalamBulan(periode) }
			: perJam
				? { pokok: Math.round(gajiPokokPenuh * jamKerja), hari: null, total: hariDalamBulan(periode) }
				: gajiPokokPeriode(k, periode);
		const gajiPokok = proporsional.pokok;
		const tunjanganHarian = tarifTunjanganHarian * hariHadir;

		// Harian dan per jam dibayar dari kehadiran/jam, jadi tanpa potongan alfa.
		const potonganAbsensi =
			!harian && !perJam && hariKerja > 0
				? Math.round(gajiPokok / hariKerja) * Math.min(hariAlfa, MAKS_HARI_ALFA)
				: 0;

		const bruto = gajiPokok + tunjangan + tunjanganHarian + lembur;
		// Tunjangan harian tidak masuk dasar BPJS (sifatnya pengganti biaya).
		const kenaBpjs = Number(k.kena_bpjs ?? 1) !== 0;
		const dasarBpjs = kenaBpjs ? Math.min(gajiPokok + tunjangan, batasUpah) : 0;
		const bpjsKaryawan = Math.round((dasarBpjs * BPJS_KARYAWAN_BP) / 10_000);
		const bpjsPemberi = Math.round((dasarBpjs * BPJS_PEMBERI_BP) / 10_000);

		// Rincian rumus: wajib muncul di pratinjau supaya perubahan angka
		// karyawan harian terlihat sebelum finalisasi (lihat 14.10).
		const catatan: string[] = [];
		const rincian: string[] = [];
		if (harian) {
			rincian.push(`${rupiah(gajiPokokPenuh)} x ${hariHadir} hari = ${rupiah(gajiPokok)}`);
			catatan.push(`Upah harian: ${rupiah(gajiPokokPenuh)} x ${hariHadir} hari`);
		}
		if (perJam) {
			rincian.push(`${rupiah(gajiPokokPenuh)} x ${jamKerja} jam = ${rupiah(gajiPokok)}`);
			catatan.push(`Upah per jam: ${rupiah(gajiPokokPenuh)} x ${jamKerja} jam`);
			if (jamKerja === 0) catatan.push('Belum ada jam masuk-keluar di absensi');
		}
		if (proporsional.hari !== null) {
			rincian.push(
				`Gaji pokok diprorata ${proporsional.hari}/${proporsional.total} hari sejak ${tanggalPendek(
					k.tanggal_masuk ?? '',
				)}`,
			);
			catatan.push(
				`Prorata bulan pertama: masuk ${tanggalPendek(k.tanggal_masuk ?? '')}, ${proporsional.hari}/${
					proporsional.total
				} hari`,
			);
		}
		if (tarifTunjanganHarian > 0 && hariHadir > 0) {
			rincian.push(
				`Tunjangan harian ${rupiah(tarifTunjanganHarian)} x ${hariHadir} hari = ${rupiah(
					tunjanganHarian,
				)}`,
			);
		}
		if (!kenaBpjs) catatan.push('BPJS tidak dipotong (kena_bpjs = 0)');

		// Cicilan pinjaman: potong sekecil-kecilnya antara cicilan dan sisa,
		// supaya sisa pinjaman tidak pernah minus.
		let sisaPotong = Math.max(0, bruto - potonganAbsensi - bpjsKaryawan);
		let potonganPinjaman = 0;
		for (const p of pinjamanAktif(k.id)) {
			const cicilan = Number(p.cicilan_per_bulan);
			if (cicilan <= 0) continue;
			const ambil = Math.min(cicilan, Number(p.sisa), sisaPotong);
			if (ambil <= 0) continue;
			potonganPinjaman += ambil;
			sisaPotong -= ambil;
		}

		const sesuaikan = cariPenyesuaian(penyesuaian, k.nama);
		const pph21 = rapikanNominal(sesuaikan?.pph21, 'PPh 21');
		const potonganLain = rapikanNominal(sesuaikan?.potongan_lain, 'Potongan lain');

		const totalPotongan =
			potonganAbsensi + potonganPinjaman + bpjsKaryawan + pph21 + potonganLain;
		const neto = bruto - totalPotongan;

		if (absensiKaryawan.length === 0) catatan.push('Belum ada absensi bulan ini');
		if (menitLembur > 4 * 60 * Math.max(1, hariHadir)) catatan.push('Lembur sangat tinggi');
		if (pph21 === 0) catatan.push('PPh 21 belum diisi (estimasi 0)');

		return {
			karyawan_id: k.id,
			nama: k.nama,
			tipe,
			hari_hadir: hariHadir,
			hari_alfa: hariAlfa,
			jam_lembur: jamLembur,
			menit_lembur: menitLembur,
			jam_kerja: jamKerja,
			gaji_pokok: gajiPokok,
			// `tunjangan` = tunjangan tetap + tunjangan harian, supaya payroll
			// dan rekap tetap satu angka yang sama dengan bruto. Slip memisahkannya
			// lagi lewat `tunjangan_harian`.
			tunjangan: tunjangan + tunjanganHarian,
			tunjangan_harian: tunjanganHarian,
			lembur,
			bruto,
			potongan_absensi: potonganAbsensi,
			pinjaman: potonganPinjaman,
			bpjs_karyawan: bpjsKaryawan,
			bpjs_pemberi: bpjsPemberi,
			pph21,
			potongan_lain: potonganLain,
			neto,
			catatan,
			rincian,
		};
	});

	const jumlah = (f: (b: BarisGaji) => number) => baris.reduce((n, b) => n + f(b), 0);
	const totalBruto = jumlah((b) => b.bruto);
	const totalPotongan = jumlah((b) => b.bruto - b.neto);
	const totalNeto = jumlah((b) => b.neto);
	const totalAbsensi = jumlah((b) => b.potongan_absensi);
	const totalBpjsKaryawan = jumlah((b) => b.bpjs_karyawan);
	const totalBpjsPemberi = jumlah((b) => b.bpjs_pemberi);
	const totalPph21 = jumlah((b) => b.pph21);
	const totalPinjaman = jumlah((b) => b.pinjaman);
	const totalLain = jumlah((b) => b.potongan_lain);

	// Beban gaji yang benar-benar menjadi biaya = bruto dikurangi potongan
	// absensi (karyawan tidak menerima bagian itu, jadi bukan biaya).
	const totalBebanGaji = totalBruto - totalAbsensi;

	const anomali: HasilHitungGaji['anomali'] = [];
	const negatif = baris.filter((b) => b.neto < 0).map((b) => b.nama);
	if (negatif.length > 0) {
		anomali.push({ kode: 'neto_negatif', label: 'Gaji bersih minus', karyawan: negatif });
	}
	const tanpaAbsensi = baris.filter((b) => b.hari_hadir === 0 && b.hari_alfa === 0).map((b) => b.nama);
	if (tanpaAbsensi.length > 0) {
		anomali.push({
			kode: 'absensi_belum_lengkap',
			label: 'Belum ada absensi bulan ini',
			karyawan: tanpaAbsensi,
		});
	}
	const lemburTinggi = baris
		.filter((b) => b.menit_lembur > 4 * 60 * Math.max(1, b.hari_hadir))
		.map((b) => b.nama);
	if (lemburTinggi.length > 0) {
		anomali.push({ kode: 'lembur_tinggi', label: 'Lembur melebihi 4 jam per hari hadir', karyawan: lemburTinggi });
	}

	const teks = [
		`Pratinjau gaji ${bulanPanjang(periode)} (belum difinalkan)`,
		`Karyawan: ${baris.length}; hari kerja pembagi: ${hariKerja}`,
		...baris.flatMap((b) => [
			`- ${b.nama}: bruto ${rupiah(b.bruto)}, potongan ${rupiah(b.bruto - b.neto)}, neto ${rupiah(
				b.neto,
			)}`,
			...(b.rincian.length > 0 ? [`  ${b.nama} (${b.tipe}): ${b.rincian.join('; ')}`] : []),
		]),
		`Total bruto ${rupiah(totalBruto)}; total potongan ${rupiah(totalPotongan)}; total neto ${rupiah(
			totalNeto,
		)}.`,
		`BPJS karyawan ${rupiah(totalBpjsKaryawan)} dan BPJS pemberi ${rupiah(
			totalBpjsPemberi,
		)} adalah estimasi. PPh 21 ${rupiah(totalPph21)} dari isian manual, bukan hitungan resmi.`,
		...(anomali.length > 0
			? ['', 'Perlu diperiksa:', ...anomali.map((a) => `- ${a.label}: ${a.karyawan.join(', ')}`)]
			: []),
	].join('\n');

	return {
		usaha_id: opsi.usahaId,
		periode,
		tanggal_jurnal: tanggalJurnal,
		hari_kerja: hariKerja,
		baris,
		total_bruto: totalBruto,
		total_potongan: totalPotongan,
		total_neto: totalNeto,
		total_beban_gaji: totalBebanGaji,
		total_bpjs_karyawan: totalBpjsKaryawan,
		total_bpjs_pemberi: totalBpjsPemberi,
		total_pph21: totalPph21,
		total_pinjaman: totalPinjaman,
		total_potongan_lain: totalLain,
		total_potongan_absensi: totalAbsensi,
		anomali,
		teks,
	};
}

// ---------------------------------------------------------------------------
// Finalisasi
// ---------------------------------------------------------------------------

export type Payroll = {
	id: number;
	usaha_id: number;
	periode: string;
	nomor: string;
	status: string;
	total_bruto: number;
	total_potongan: number;
	total_neto: number;
	total_bpjs_pemberi: number;
	jurnal_id: number | null;
	kunci: string | null;
	dibuat: string;
	dibuat_oleh: string;
};

export type PayrollBaris = {
	id: number;
	payroll_id: number;
	karyawan_id: number;
	nama: string;
	hari_hadir: number;
	hari_alfa: number;
	jam_lembur: number;
	gaji_pokok: number;
	tunjangan: number;
	tunjangan_harian: number;
	lembur: number;
	bruto: number;
	potongan_absensi: number;
	pinjaman: number;
	bpjs_karyawan: number;
	bpjs_pemberi: number;
	pph21: number;
	potongan_lain: number;
	neto: number;
	catatan: string | null;
};

export type HasilKonfirmasi = {
	payroll: Payroll;
	baris: PayrollBaris[];
	jurnal: Jurnal;
	teks: string;
};

export function konfirmasiGaji(opsi: {
	usahaId: number;
	oleh: string;
	periode: string;
	penyesuaian?: Penyesuaian[];
}): HasilKonfirmasi {
	const periode = validasiBulan(opsi.periode);
	const hitung = hitungGaji({
		usahaId: opsi.usahaId,
		periode,
		penyesuaian: opsi.penyesuaian,
	});

	if (hitung.total_bruto <= 0) {
		throw new BukuError('gaji_nol', 'Total gaji bernilai nol; tidak ada yang bisa difinalkan.');
	}
	if (hitung.total_neto < 0) {
		throw new BukuError(
			'neto_negatif',
			'Ada karyawan dengan gaji bersih minus. Perbaiki pinjaman atau potongan sebelum finalisasi.',
			{ karyawan: hitung.baris.filter((b) => b.neto < 0).map((b) => b.nama) },
		);
	}

	const sudah = koneksiBuku()
		.prepare('SELECT * FROM payroll WHERE usaha_id = ? AND periode = ?')
		.get(opsi.usahaId, periode) as Payroll | undefined;
	if (sudah) {
		throw new BukuError(
			'sudah_final',
			`Gaji ${bulanPanjang(periode)} sudah difinalkan sebagai ${sudah.nomor}. Gaji final tidak bisa diubah; kalau ada kekeliruan, buat penyesuaian di periode berikutnya.`,
			{ nomor: sudah.nomor },
		);
	}

	return denganTransaksi(() => {
		pastikanAkunGaji(opsi.usahaId);
		const k = koneksiBuku();

		const akunBebanGaji = akunWajib(opsi.usahaId, '6101', 'Beban Gaji');
		const akunBebanBpjs = akunWajib(opsi.usahaId, '6103', 'Beban BPJS');
		const akunHutangGaji = akunWajib(opsi.usahaId, '2102', 'Hutang Gaji');
		const akunHutangPajak = akunWajib(opsi.usahaId, '2103', 'Hutang Pajak');
		const akunHutangBpjs = akunWajib(opsi.usahaId, '2104', 'Hutang BPJS');
		const akunPiutangKaryawan = akunWajib(opsi.usahaId, '1202', 'Piutang Karyawan');
		const akunHutangLain = akunWajib(opsi.usahaId, '2106', 'Hutang Lain-lain');

		const nomor = `G-${periode}`;
		k.prepare(
			`INSERT INTO payroll
			   (usaha_id, periode, nomor, status, total_bruto, total_potongan, total_neto,
			    total_bpjs_pemberi, jurnal_id, kunci, dibuat, dibuat_oleh)
			 VALUES (?, ?, ?, 'final', ?, ?, ?, ?, NULL, ?, ?, ?)`,
		).run(
			opsi.usahaId,
			periode,
			nomor,
			hitung.total_bruto,
			hitung.total_potongan,
			hitung.total_neto,
			hitung.total_bpjs_pemberi,
			`payroll:${periode}`,
			waktuIso(),
			opsi.oleh,
		);
		const payrollId = Number(
			(k.prepare('SELECT id FROM payroll WHERE usaha_id = ? AND periode = ?').get(opsi.usahaId, periode) as {
				id?: number;
			})?.id ?? 0,
		);

		for (const b of hitung.baris) {
			k.prepare(
				`INSERT INTO payroll_baris
				   (payroll_id, karyawan_id, nama, hari_hadir, hari_alfa, jam_lembur, gaji_pokok,
				    tunjangan, tunjangan_harian, lembur, bruto, potongan_absensi, pinjaman, bpjs_karyawan,
				    bpjs_pemberi, pph21, potongan_lain, neto, catatan)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			).run(
				payrollId,
				b.karyawan_id,
				b.nama,
				b.hari_hadir,
				b.hari_alfa,
				b.jam_lembur,
				b.gaji_pokok,
				b.tunjangan,
				b.tunjangan_harian,
				b.lembur,
				b.bruto,
				b.potongan_absensi,
				b.pinjaman,
				b.bpjs_karyawan,
				b.bpjs_pemberi,
				b.pph21,
				b.potongan_lain,
				b.neto,
				b.catatan.join('; ') || null,
			);
		}

		// Jurnal gaji: debit = kredit secara konstruksi. Baris nol dilewati
		// karena mesin jurnal menolak baris tanpa sisi.
		const barisJurnal: Array<{ akun_id: number; debit?: number; kredit?: number }> = [];
		if (hitung.total_beban_gaji > 0) {
			barisJurnal.push({ akun_id: akunBebanGaji.id, debit: hitung.total_beban_gaji });
		}
		if (hitung.total_bpjs_pemberi > 0) {
			barisJurnal.push({ akun_id: akunBebanBpjs.id, debit: hitung.total_bpjs_pemberi });
		}
		if (hitung.total_neto > 0) {
			barisJurnal.push({ akun_id: akunHutangGaji.id, kredit: hitung.total_neto });
		}
		if (hitung.total_pph21 > 0) {
			barisJurnal.push({ akun_id: akunHutangPajak.id, kredit: hitung.total_pph21 });
		}
		const totalHutangBpjs = hitung.total_bpjs_karyawan + hitung.total_bpjs_pemberi;
		if (totalHutangBpjs > 0) {
			barisJurnal.push({ akun_id: akunHutangBpjs.id, kredit: totalHutangBpjs });
		}
		if (hitung.total_pinjaman > 0) {
			barisJurnal.push({ akun_id: akunPiutangKaryawan.id, kredit: hitung.total_pinjaman });
		}
		if (hitung.total_potongan_lain > 0) {
			barisJurnal.push({ akun_id: akunHutangLain.id, kredit: hitung.total_potongan_lain });
		}

		const jurnal = postingJurnal({
			usaha_id: opsi.usahaId,
			tanggal: hitung.tanggal_jurnal,
			jenis: 'umum',
			keterangan: `Gaji ${bulanPanjang(periode)}`,
			baris: barisJurnal,
			kunci_unik: `payroll:${periode}`,
			oleh: opsi.oleh,
		});

		// Sisa pinjaman berkurang sesuai yang benar-benar dipotong.
		let sisaPotong = hitung.total_pinjaman;
		if (sisaPotong > 0) {
			for (const b of hitung.baris) {
				if (b.pinjaman <= 0) continue;
				let sisaBaris = b.pinjaman;
				for (const p of pinjamanAktif(b.karyawan_id)) {
					if (sisaBaris <= 0) break;
					const ambil = Math.min(Number(p.sisa), sisaBaris);
					if (ambil <= 0) continue;
					const sisaBaru = Number(p.sisa) - ambil;
					k.prepare("UPDATE pinjaman SET sisa = ?, status = ? WHERE id = ?").run(
						sisaBaru,
						sisaBaru <= 0 ? 'lunas' : 'aktif',
						p.id,
					);
					sisaBaris -= ambil;
					sisaPotong -= ambil;
				}
			}
		}

		k.prepare('UPDATE payroll SET jurnal_id = ? WHERE id = ?').run(jurnal.jurnal.id, payrollId);

		const payroll = k.prepare('SELECT * FROM payroll WHERE id = ?').get(payrollId) as Payroll;
		const barisDb = k
			.prepare('SELECT * FROM payroll_baris WHERE payroll_id = ? ORDER BY id ASC')
			.all(payrollId) as PayrollBaris[];

		catatAudit({
			usaha_id: opsi.usahaId,
			jid: opsi.oleh,
			aksi: 'payroll:final',
			entitas: 'payroll',
			entitas_id: nomor,
			data: {
				periode,
				jurnal: jurnal.jurnal.nomor,
				karyawan: barisDb.length,
				total_bruto: hitung.total_bruto,
				total_neto: hitung.total_neto,
				total_bpjs_pemberi: hitung.total_bpjs_pemberi,
				total_pph21: hitung.total_pph21,
			},
		});

		return {
			payroll,
			baris: barisDb,
			jurnal: jurnal.jurnal,
			teks: `Gaji ${bulanPanjang(periode)} difinalkan sebagai ${nomor} dengan jurnal ${
				jurnal.jurnal.nomor
			}. Bruto ${rupiah(hitung.total_bruto)}, potongan ${rupiah(hitung.total_potongan)}, neto ${rupiah(
				hitung.total_neto,
			)}. BPJS dan PPh 21 masih estimasi.`,
		};
	});
}

// ---------------------------------------------------------------------------
// Membaca payroll yang sudah final
// ---------------------------------------------------------------------------

export function payrollPeriode(usahaId: number, periode: string): Payroll | undefined {
	return koneksiBuku()
		.prepare('SELECT * FROM payroll WHERE usaha_id = ? AND periode = ?')
		.get(usahaId, validasiBulan(periode)) as Payroll | undefined;
}

export function barisPayroll(payrollId: number): PayrollBaris[] {
	return koneksiBuku()
		.prepare('SELECT * FROM payroll_baris WHERE payroll_id = ? ORDER BY id ASC')
		.all(payrollId) as PayrollBaris[];
}

export function barisPayrollKaryawan(
	usahaId: number,
	karyawanId: number,
	periode: string,
): { payroll: Payroll; baris: PayrollBaris } | undefined {
	const payroll = payrollPeriode(usahaId, periode);
	if (!payroll) return undefined;
	const baris = barisPayroll(payroll.id).find((b) => b.karyawan_id === karyawanId);
	if (!baris) return undefined;
	return { payroll, baris };
}

export function daftarPayroll(usahaId: number, batas = 12): Payroll[] {
	return koneksiBuku()
		.prepare('SELECT * FROM payroll WHERE usaha_id = ? ORDER BY periode DESC LIMIT ?')
		.all(usahaId, Math.max(1, Math.min(60, batas))) as Payroll[];
}

export type HasilRekapGaji = {
	periode: string;
	final: boolean;
	nomor: string | null;
	baris: PayrollBaris[] | BarisGaji[];
	total_bruto: number;
	total_potongan: number;
	total_neto: number;
	teks: string;
};

// Rekap memakai data payroll final kalau ada; kalau belum, memakai pratinjau.
// Dengan begitu angka yang dibaca selalu berasal dari satu sumber.
export function rekapGaji(usahaId: number, periode: string): HasilRekapGaji {
	const bulan = validasiBulan(periode);
	const payroll = payrollPeriode(usahaId, bulan);
	if (payroll) {
		const baris = barisPayroll(payroll.id);
		return {
			periode: bulan,
			final: true,
			nomor: payroll.nomor,
			baris,
			total_bruto: Number(payroll.total_bruto),
			total_potongan: Number(payroll.total_potongan),
			total_neto: Number(payroll.total_neto),
			teks: [
				`Rekap gaji ${bulanPanjang(bulan)} (final, ${payroll.nomor})`,
				...baris.map((b) => `- ${b.nama}: neto ${rupiah(b.neto)}`),
				`Total bruto ${rupiah(payroll.total_bruto)}; potongan ${rupiah(
					payroll.total_potongan,
				)}; neto ${rupiah(payroll.total_neto)}.`,
			].join('\n'),
		};
	}

	const hitung = hitungGaji({ usahaId, periode: bulan });
	return {
		periode: bulan,
		final: false,
		nomor: null,
		baris: hitung.baris,
		total_bruto: hitung.total_bruto,
		total_potongan: hitung.total_potongan,
		total_neto: hitung.total_neto,
		teks: hitung.teks,
	};
}

// ---------------------------------------------------------------------------
// Verifikasi karyawan (kode 6 digit)
// ---------------------------------------------------------------------------
//
// Alur yang sengaja dipilih: kode HANYA dibuat ketika karyawan sendiri
// menghubungi bot. Bot tidak pernah mengirim pesan pembuka ke nomor yang belum
// pernah menyapa — cold message berisiko membuat nomor WhatsApp diblokir.
// Yang disimpan hanya hash; kode asli tidak masuk database atau log.

export type KaryawanTerverifikasi = Karyawan & { terverifikasi: boolean; pengguna_ada: boolean };

export function karyawanDariJid(usahaId: number, jid: string): Karyawan | undefined {
	return koneksiBuku()
		.prepare('SELECT * FROM karyawan WHERE usaha_id = ? AND jid = ? LIMIT 1')
		.get(usahaId, jid) as Karyawan | undefined;
}

export function statusVerifikasi(usahaId: number, jid: string): boolean {
	const baris = koneksiBuku()
		.prepare('SELECT terverifikasi FROM pengguna WHERE usaha_id = ? AND jid = ?')
		.get(usahaId, jid) as { terverifikasi?: number } | undefined;
	return Number(baris?.terverifikasi ?? 0) === 1;
}

function hashKode(jid: string, kode: string): string {
	return createHash('sha256').update(`${jid}:${kode}`).digest('hex');
}

export type HasilMintaKode = {
	terkirim: boolean;
	kedaluwarsa?: string;
	sisa_detik?: number;
	teks: string;
};

// Membuat kode baru untuk JID pemanggil. Tidak ada parameter nomor: tujuan
// selalu JID karyawan yang meminta, jadi tidak ada jalan untuk mengirim kode
// ke orang lain.
//
// Kode asli dikembalikan ke pemanggil untuk dimasukkan ke antrean kirim, dan
// TIDAK pernah masuk hasil tool yang bisa dibaca model. Yang disimpan di
// database hanya hash.
export function buatKodeVerifikasi(usahaId: number, jid: string): { kode?: string; hasil: HasilMintaKode } {
	const karyawan = karyawanDariJid(usahaId, jid);
	if (!karyawan) {
		throw new BukuError(
			'karyawan_tidak_ada',
			'Nomor ini belum terdaftar sebagai karyawan. Minta pemilik menambahkan nomor ini dulu.',
		);
	}
	if (statusVerifikasi(usahaId, jid)) {
		return { hasil: { terkirim: false, teks: 'Nomor ini sudah terverifikasi; tidak perlu kode lagi.' } };
	}

	const k = koneksiBuku();
	const lama = k.prepare('SELECT dibuat FROM verifikasi_kode WHERE jid = ?').get(jid) as
		| { dibuat: string }
		| undefined;
	if (lama) {
		const umurDetik = (Date.now() - new Date(lama.dibuat).getTime()) / 1000;
		if (umurDetik < KODE_JEDA_KIRIM_DETIK) {
			const sisa = Math.ceil(KODE_JEDA_KIRIM_DETIK - umurDetik);
			return { hasil: { terkirim: false, sisa_detik: sisa, teks: `Kode baru bisa diminta lagi dalam ${sisa} detik.` } };
		}
	}

	const kode = String(randomInt(0, 1_000_000)).padStart(6, '0');
	const kedaluwarsa = new Date(Date.now() + KODE_KEDALUWARSA_JAM * 3600 * 1000).toISOString();

	k.prepare(
		`INSERT INTO verifikasi_kode (jid, karyawan_id, usaha_id, kode_hash, kedaluwarsa, percobaan, dibuat)
		 VALUES (?, ?, ?, ?, ?, 0, ?)
		 ON CONFLICT(jid) DO UPDATE SET karyawan_id = excluded.karyawan_id,
		   usaha_id = excluded.usaha_id, kode_hash = excluded.kode_hash,
		   kedaluwarsa = excluded.kedaluwarsa, percobaan = 0, dibuat = excluded.dibuat`,
	).run(jid, karyawan.id, usahaId, hashKode(jid, kode), kedaluwarsa, waktuIso());

	catatAudit({
		usaha_id: usahaId,
		jid,
		aksi: 'karyawan:kode',
		entitas: 'karyawan',
		entitas_id: karyawan.id,
		data: { kedaluwarsa },
	});

	return {
		kode,
		hasil: {
			terkirim: true,
			kedaluwarsa,
			teks: `Kode verifikasi dikirim ke nomor ini. Berlaku ${KODE_KEDALUWARSA_JAM} jam.`,
		},
	};
}

export type HasilVerifikasi = { berhasil: boolean; karyawan?: Karyawan; sisa_percobaan?: number; teks: string };

export function verifikasiKode(usahaId: number, jid: string, kode: string): HasilVerifikasi {
	const isi = kode.trim().replace(/\s/g, '');
	if (!/^\d{6}$/.test(isi)) {
		throw new BukuError('kode_tidak_valid', 'Kode verifikasi terdiri dari 6 angka.');
	}

	const k = koneksiBuku();
	const baris = k.prepare('SELECT * FROM verifikasi_kode WHERE jid = ?').get(jid) as
		| { karyawan_id: number; kode_hash: string; kedaluwarsa: string; percobaan: number }
		| undefined;
	if (!baris) {
		return {
			berhasil: false,
			teks: 'Belum ada kode untuk nomor ini. Minta kode dulu sebelum memverifikasi.',
		};
	}
	if (new Date(baris.kedaluwarsa).getTime() < Date.now()) {
		return { berhasil: false, teks: 'Kode sudah kedaluwarsa. Minta kode baru.' };
	}
	if (Number(baris.percobaan) >= KODE_MAKS_PERCOBAAN) {
		return {
			berhasil: false,
			teks: 'Kode sudah dicoba terlalu banyak kali. Minta kode baru.',
		};
	}

	if (baris.kode_hash !== hashKode(jid, isi)) {
		const percobaan = Number(baris.percobaan) + 1;
		k.prepare('UPDATE verifikasi_kode SET percobaan = ? WHERE jid = ?').run(percobaan, jid);
		catatAudit({
			usaha_id: usahaId,
			jid,
			aksi: 'karyawan:verifikasi_gagal',
			entitas: 'karyawan',
			entitas_id: baris.karyawan_id,
			data: { percobaan },
		});
		return {
			berhasil: false,
			sisa_percobaan: Math.max(0, KODE_MAKS_PERCOBAAN - percobaan),
			teks:
				percobaan >= KODE_MAKS_PERCOBAAN
					? 'Kode salah dan percobaan sudah habis. Minta kode baru.'
					: `Kode tidak cocok. Sisa ${KODE_MAKS_PERCOBAAN - percobaan} percobaan.`,
		};
	}

	return denganTransaksi(() => {
		k.prepare('UPDATE pengguna SET terverifikasi = 1, aktif = 1 WHERE usaha_id = ? AND jid = ?').run(
			usahaId,
			jid,
		);
		k.prepare('DELETE FROM verifikasi_kode WHERE jid = ?').run(jid);
		const karyawan = k.prepare('SELECT * FROM karyawan WHERE id = ?').get(baris.karyawan_id) as Karyawan;

		catatAudit({
			usaha_id: usahaId,
			jid,
			aksi: 'karyawan:verifikasi',
			entitas: 'karyawan',
			entitas_id: karyawan.id,
			data: { nama: karyawan.nama },
		});

		return {
			berhasil: true,
			karyawan,
			teks: `Nomor ini terverifikasi sebagai ${karyawan.nama}. Slip gaji boleh dikirim ke nomor ini.`,
		};
	});
}

export function karyawanTerverifikasi(usahaId: number): Array<Karyawan & { terverifikasi: boolean }> {
	const daftar = daftarKaryawan(usahaId, true);
	return daftar.map((k) => ({
		...k,
		terverifikasi: Boolean(k.jid) && statusVerifikasi(usahaId, k.jid!),
	}));
}

// Dipakai tool daftar_karyawan: nomor selalu disamarkan.
export function ringkasKaryawan(usahaId: number): {
	jumlah: number;
	terverifikasi: number;
	baris: Array<{
		id: number;
		nama: string;
		jabatan: string | null;
		nomor: string | null;
		terverifikasi: boolean;
		gaji_pokok: number;
		sisa_pinjaman: number;
	}>;
	teks: string;
} {
	const daftar = karyawanTerverifikasi(usahaId);
	const baris = daftar.map((k) => ({
		id: k.id,
		nama: k.nama,
		jabatan: k.jabatan,
		nomor: k.jid ? samarkanNomor(k.jid) : null,
		terverifikasi: k.terverifikasi,
		gaji_pokok: Number(k.gaji_pokok),
		sisa_pinjaman: totalSisaPinjaman(k.id),
	}));
	const terverifikasi = baris.filter((b) => b.terverifikasi).length;
	const teks =
		baris.length === 0
			? 'Belum ada karyawan aktif.'
			: [
					`${baris.length} karyawan aktif; ${terverifikasi} nomor terverifikasi.`,
					...baris.map(
						(b) =>
							`- ${b.nama}${b.jabatan ? ` (${b.jabatan})` : ''}: gaji pokok ${rupiah(b.gaji_pokok)}${
								b.nomor ? `, ${b.nomor} ${b.terverifikasi ? 'terverifikasi' : 'belum verifikasi'}` : ', tanpa nomor'
							}${b.sisa_pinjaman > 0 ? `, sisa pinjaman ${rupiah(b.sisa_pinjaman)}` : ''}`,
					),
				].join('\n');
	return { jumlah: baris.length, terverifikasi, baris, teks };
}

// ---------------------------------------------------------------------------
// Catatan untuk slip
// ---------------------------------------------------------------------------

export const CATATAN_ESTIMASI =
	'BPJS dan PPh 21 di slip ini adalah estimasi, bukan hitungan resmi dan bukan bukti kepatuhan pajak.';

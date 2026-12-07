import { randomUUID } from 'node:crypto';
import {
	BukuError,
	bukuAktif,
	catatAudit,
	gajiAktif,
	koneksiBuku,
	sejarahJalan,
	sudahJalan,
	tandaiJalan,
	waktuIso,
} from './db.ts';
import { adaUsaha, ambilUsaha } from './akun.ts';
import type { PeranBuku } from './pengguna.ts';
import { rekapHarian } from './laporan.ts';
import { payrollPeriode } from './gaji.ts';
import { akhirBulan, bulanPanjang, tanggalPanjang } from './format.ts';
import { jamMenitWib, tanggalWib } from '../waktu.ts';
import { antreBerkas, antreKeDev, antreKirim } from '../notifikasi.ts';
import { simpanArsip } from '../memori.ts';
import { buatEkspor, type FormatEkspor } from './ekspor/laporan.ts';

// Jadwal pembukuan: tabel jadwal_buku + registry jenis + handler. Menambah
// jenis baru = satu entri registry + satu handler; skema dan penjadwal tidak
// berubah. Jenis divalidasi registry, jadi model tidak bisa mengarang jenis.
//
// Job di sini tidak memanggil model: isinya angka yang sudah dihitung tool.
// Kunci idempotensi disimpan di database pembukuan (tabel kunci_job), jadi
// rekap tidak dikirim dua kali walau proses restart atau job dipanggil manual.

export type JenisJadwalBuku =
	| 'rekap_harian'
	| 'pengingat_absensi'
	| 'pengingat_gaji'
	| 'rekap_gaji_bulanan';

export type JadwalBuku = {
	id: string;
	usaha_id: number;
	jenis: string;
	jam: number;
	menit: number;
	penerima_jid: string;
	opsi: string;
	aktif: number;
	gagal: number;
	terakhir_jalan: string | null;
	dibuat: string;
};

type EntriRegistry = {
	label: string;
	jam: number;
	menit: number;
	peran: PeranBuku[];
	deskripsi: string;
	format: FormatEkspor[];
	/** Tanggal jatuh tempo bulanan; disimpan di opsi JSON, bukan kolom baru. */
	tanggal?: number;
};

export const REGISTRY: Record<JenisJadwalBuku, EntriRegistry> = {
	rekap_harian: {
		label: 'Rekap harian',
		jam: 20,
		menit: 0,
		peran: ['pemilik', 'admin'],
		deskripsi: 'Mengirim rekap uang masuk, keluar, dan sisa kas setiap hari pada jam yang dipilih.',
		format: ['png', 'pdf', 'xlsx'],
	},
	pengingat_absensi: {
		label: 'Pengingat absensi',
		jam: 17,
		menit: 0,
		peran: ['pemilik', 'admin'],
		deskripsi:
			'Mengingatkan karyawan yang belum punya catatan absensi hari itu. Hanya memberi tahu; absensi tidak ditulis sendiri.',
		format: [],
	},
	pengingat_gaji: {
		label: 'Pengingat gaji',
		jam: 9,
		menit: 0,
		peran: ['pemilik', 'admin'],
		deskripsi:
			'Mengingatkan gaji bulanan pada tanggal jatuh tempo kalau payroll belum final. Tidak menghitung dan tidak memfinalkan gaji.',
		format: [],
		tanggal: 25,
	},
	rekap_gaji_bulanan: {
		label: 'Rekap gaji bulanan',
		jam: 9,
		menit: 0,
		peran: ['pemilik', 'admin'],
		deskripsi:
			'Mengirim rekap gaji bulan lalu sebagai XLSX setiap tanggal 1 kalau payroll bulan itu sudah final. Tidak menghitung dan tidak memfinalkan gaji.',
		format: ['xlsx'],
		tanggal: 1,
	},
};

export const MAKS_JADWAL_AKTIF = 10;
const TOLERANSI_MENIT = 5;
const MAKS_GAGAL = 3;

export function daftarJenisJadwal(): Array<{ jenis: JenisJadwalBuku; label: string; jam: string; deskripsi: string }> {
	return (Object.keys(REGISTRY) as JenisJadwalBuku[]).map((jenis) => ({
		jenis,
		label: REGISTRY[jenis].label,
		jam: `${String(REGISTRY[jenis].jam).padStart(2, '0')}:${String(REGISTRY[jenis].menit).padStart(2, '0')}`,
		deskripsi: REGISTRY[jenis].deskripsi,
	}));
}

export function jenisJadwalValid(jenis: string): jenis is JenisJadwalBuku {
	return Object.prototype.hasOwnProperty.call(REGISTRY, jenis);
}

function bacaOpsi(jadwal: JadwalBuku): { format: Array<'teks' | FormatEkspor>; tanggal?: number } {
	let isi: unknown;
	try {
		isi = JSON.parse(jadwal.opsi || '{}');
	} catch {
		throw new BukuError('opsi_jadwal_rusak', `Opsi jadwal "${jadwal.id}" bukan JSON yang sah.`);
	}
	const mentah = (isi as { format?: unknown }).format;
	const format: Array<'teks' | FormatEkspor> = Array.isArray(mentah)
		? mentah.filter((f): f is FormatEkspor => typeof f === 'string' && (['png', 'pdf', 'xlsx'] as string[]).includes(f))
		: [];
	const tgl = (isi as { tanggal?: unknown }).tanggal;
	return { format: ['teks', ...format], tanggal: typeof tgl === 'number' ? tgl : undefined };
}

// ---------------------------------------------------------------------------
// CRUD jadwal
// ---------------------------------------------------------------------------

export type HasilJadwal = {
	jadwal: JadwalBuku;
	sudah_ada: boolean;
	teks: string;
};

export function jadwalkanBuku(
	usahaId: number,
	oleh: string,
	masukan: {
		jenis: string;
		jam?: number;
		menit?: number;
		penerima?: string;
		format?: string[];
	},
): HasilJadwal {
	if (!jenisJadwalValid(masukan.jenis)) {
		throw new BukuError(
			'jenis_jadwal_tidak_dikenal',
			`Jenis jadwal "${masukan.jenis}" tidak dikenal. Pilihan: ${Object.keys(REGISTRY).join(', ')}.`,
			{ pilihan: Object.keys(REGISTRY) },
		);
	}
	const entri = REGISTRY[masukan.jenis];
	const usaha = ambilUsaha(usahaId);
	if (!usaha) throw new BukuError('usaha_tidak_ada', 'Usaha tidak ditemukan.');

	const jam = masukan.jam ?? entri.jam;
	const menit = masukan.menit ?? entri.menit;
	if (!Number.isInteger(jam) || jam < 0 || jam > 23) {
		throw new BukuError('jam_tidak_valid', 'Jam harus bilangan bulat 0-23.');
	}
	if (!Number.isInteger(menit) || menit < 0 || menit > 59) {
		throw new BukuError('menit_tidak_valid', 'Menit harus bilangan bulat 0-59.');
	}

	const penerima = masukan.penerima?.trim() || usaha.pemilik_jid;

	const format = (masukan.format ?? [])
		.map((f) => f.trim().toLowerCase())
		.filter((f): f is FormatEkspor => (entri.format as string[]).includes(f));

	// Tanggal jatuh tempo bulanan disimpan di kolom opsi (JSON), bukan kolom baru.
	const tanggal = entri.tanggal;
	const opsi = JSON.stringify(tanggal === undefined ? { format } : { format, tanggal });

	const aktif = koneksiBuku()
		.prepare('SELECT COUNT(*) AS n FROM jadwal_buku WHERE usaha_id = ? AND aktif = 1')
		.get(usahaId) as { n?: number } | undefined;
	if (Number(aktif?.n ?? 0) >= MAKS_JADWAL_AKTIF) {
		throw new BukuError(
			'jadwal_penuh',
			`Maksimal ${MAKS_JADWAL_AKTIF} jadwal aktif per usaha. Batalkan salah satu dulu.`,
		);
	}

	const lama = koneksiBuku()
		.prepare(
			`SELECT * FROM jadwal_buku
			 WHERE usaha_id = ? AND jenis = ? AND jam = ? AND menit = ? AND penerima_jid = ? AND opsi = ? AND aktif = 1
			 LIMIT 1`,
		)
		.get(usahaId, masukan.jenis, jam, menit, penerima, opsi) as JadwalBuku | undefined;
	if (lama) {
		return {
			jadwal: lama,
			sudah_ada: true,
			teks: `Jadwal ${entri.label} ${jadwalKapan(jam, menit, tanggal)} untuk ${penerima} sudah ada (${lama.id}).`,
		};
	}

	const data: JadwalBuku = {
		id: `JB-${randomUUID().slice(0, 4).toUpperCase()}`,
		usaha_id: usahaId,
		jenis: masukan.jenis,
		jam,
		menit,
		penerima_jid: penerima,
		opsi,
		aktif: 1,
		gagal: 0,
		terakhir_jalan: null,
		dibuat: waktuIso(),
	};

	koneksiBuku()
		.prepare(
			`INSERT INTO jadwal_buku
			   (id, usaha_id, jenis, jam, menit, penerima_jid, opsi, aktif, gagal, terakhir_jalan, dibuat)
			 VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, NULL, ?)`,
		)
		.run(data.id, data.usaha_id, data.jenis, data.jam, data.menit, data.penerima_jid, data.opsi, data.dibuat);

	catatAudit({
		usaha_id: usahaId,
		jid: oleh,
		aksi: 'jadwal:tambah',
		entitas: 'jadwal_buku',
		entitas_id: data.id,
		data: { jenis: data.jenis, jam, menit, penerima, format, tanggal },
	});

	return {
		jadwal: data,
		sudah_ada: false,
		teks: `Jadwal ${entri.label} dibuat (${data.id}): ${jadwalKapan(jam, menit, tanggal)} WIB, dikirim ke ${penerima}${
			format.length > 0 ? ` dengan lampiran ${format.join(', ')}` : ''
		}.`,
	};
}

// "setiap hari pukul 20:00" atau "setiap tanggal 25 pukul 09:00".
function jadwalKapan(jam: number, menit: number, tanggal?: number): string {
	return tanggal === undefined
		? `setiap hari pukul ${dua(jam)}:${dua(menit)}`
		: `setiap tanggal ${tanggal} pukul ${dua(jam)}:${dua(menit)}`;
}

export function daftarJadwalBuku(usahaId: number): JadwalBuku[] {
	return koneksiBuku()
		.prepare('SELECT * FROM jadwal_buku WHERE usaha_id = ? ORDER BY aktif DESC, jam ASC, menit ASC')
		.all(usahaId) as JadwalBuku[];
}

export function teksDaftarJadwal(usahaId: number): string {
	const daftar = daftarJadwalBuku(usahaId);
	if (daftar.length === 0) return 'Belum ada jadwal pembukuan.';
	const baris = daftar.map((j) => {
		const label = jenisJadwalValid(j.jenis) ? REGISTRY[j.jenis].label : j.jenis;
		const status = j.aktif ? 'aktif' : 'nonaktif';
		const terakhir = j.terakhir_jalan ? `; terakhir ${j.terakhir_jalan}` : '';
		return `- ${j.id} ${label} ${dua(j.jam)}:${dua(j.menit)} -> ${j.penerima_jid} (${status}${terakhir})`;
	});
	return ['Jadwal pembukuan:', ...baris].join('\n');
}

export type HasilBatalJadwal = { jadwal: JadwalBuku; sudah: boolean; teks: string };

export function batalkanJadwalBuku(usahaId: number, oleh: string, id: string): HasilBatalJadwal {
	const data = koneksiBuku()
		.prepare('SELECT * FROM jadwal_buku WHERE usaha_id = ? AND id = ?')
		.get(usahaId, id.trim().toUpperCase()) as JadwalBuku | undefined;
	if (!data) throw new BukuError('jadwal_tidak_ada', `Jadwal "${id}" tidak ditemukan.`);
	if (!data.aktif) {
		return { jadwal: data, sudah: true, teks: `Jadwal ${data.id} sudah nonaktif.` };
	}

	koneksiBuku().prepare('UPDATE jadwal_buku SET aktif = 0 WHERE id = ?').run(data.id);
	catatAudit({
		usaha_id: usahaId,
		jid: oleh,
		aksi: 'jadwal:batal',
		entitas: 'jadwal_buku',
		entitas_id: data.id,
		data: { jenis: data.jenis, jam: data.jam, menit: data.menit },
	});

	return {
		jadwal: { ...data, aktif: 0 },
		sudah: false,
		teks: `Jadwal ${data.id} dibatalkan.`,
	};
}

function dua(n: number): string {
	return String(n).padStart(2, '0');
}

// ---------------------------------------------------------------------------
// Menjalankan jadwal
// ---------------------------------------------------------------------------

async function jalankanRekapHarian(jadwal: JadwalBuku, d: Date): Promise<boolean> {
	const tanggal = tanggalWib(d);
	const kunci = `harian:${jadwal.usaha_id}:${tanggal}`;
	if (sudahJalan(kunci)) return false;

	const usaha = ambilUsaha(jadwal.usaha_id);
	if (!usaha) throw new BukuError('usaha_tidak_ada', 'Usaha jadwal tidak ditemukan.');

	const opsi = bacaOpsi(jadwal);
	const rekap = rekapHarian(jadwal.usaha_id, tanggal);
	const tujuan = jadwal.penerima_jid || usaha.pemilik_jid;

	antreKirim(tujuan, rekap.teks);
	simpanArsip(tujuan, 'keluar', rekap.teks);

	for (const format of opsi.format) {
		if (format === 'teks') continue;
		const hasil = await buatEkspor({
			usaha: { id: jadwal.usaha_id, nama: usaha.nama },
			jenis: 'rekap_harian',
			format,
			dari: tanggal,
			sampai: tanggal,
			tanggal,
		});
		antreBerkas(tujuan, {
			berkas: hasil.berkas.berkas,
			mime: mimeDari(format),
			nama: hasil.berkas.nama,
			teks: `Rekap harian ${tanggalPanjang(tanggal)}`,
			jenis: format === 'png' ? 'gambar' : 'dokumen',
		});
	}

	tandaiJalan(kunci);
	koneksiBuku()
		.prepare('UPDATE jadwal_buku SET terakhir_jalan = ?, gagal = 0 WHERE id = ?')
		.run(waktuIso(), jadwal.id);

	catatAudit({
		usaha_id: jadwal.usaha_id,
		jid: null,
		aksi: 'jadwal:jalan',
		entitas: 'jadwal_buku',
		entitas_id: jadwal.id,
		data: { tanggal, format: opsi.format, kunci },
	});

	console.log(`[buku] rekap harian ${tanggal} dikirim ke ${samarkanJid(tujuan)}`);
	return true;
}

// Pengingat absensi: hanya MEMBACA lalu memberi tahu siapa yang belum punya
// catatan hari ini. Tidak menulis absensi dan tidak memanggil model.
async function jalankanPengingatAbsensi(jadwal: JadwalBuku, d: Date): Promise<boolean> {
	if (!gajiAktif()) return false;
	const tanggal = tanggalWib(d);
	const kunci = `absensi:${jadwal.usaha_id}:${tanggal}`;
	if (sudahJalan(kunci)) return false;

	const usaha = ambilUsaha(jadwal.usaha_id);
	if (!usaha) throw new BukuError('usaha_tidak_ada', 'Usaha jadwal tidak ditemukan.');

	const k = koneksiBuku();
	const karyawan = k
		.prepare('SELECT id, nama FROM karyawan WHERE usaha_id = ? AND aktif = 1 ORDER BY nama ASC')
		.all(jadwal.usaha_id) as Array<{ id: number; nama: string }>;
	if (karyawan.length === 0) return false;

	const sudah = k
		.prepare(
			`SELECT a.karyawan_id FROM absensi a JOIN karyawan c ON c.id = a.karyawan_id
			 WHERE c.usaha_id = ? AND a.tanggal = ?`,
		)
		.all(jadwal.usaha_id, tanggal) as Array<{ karyawan_id: number }>;
	const ada = new Set(sudah.map((s) => Number(s.karyawan_id)));
	const belum = karyawan.filter((c) => !ada.has(Number(c.id)));
	if (belum.length === 0) return false;

	const periode = tanggal.slice(0, 7);
	const hariKerja = Number(
		(
			k
				.prepare(
					`SELECT COUNT(DISTINCT a.tanggal) AS n FROM absensi a JOIN karyawan c ON c.id = a.karyawan_id
					 WHERE c.usaha_id = ? AND substr(a.tanggal, 1, 7) = ?`,
				)
				.get(jadwal.usaha_id, periode) as { n?: number } | undefined
		)?.n ?? 0,
	);
	const teks =
		`Absensi ${bulanPanjang(periode)} baru tercatat ${hariKerja} hari kerja. ` +
		`Yang belum ada catatan hari ini (${tanggalPanjang(tanggal)}): ${belum.map((c) => c.nama).join(', ')}. ` +
		'Kalau semua hadir, bilang "hari ini semua hadir".';

	const tujuan = jadwal.penerima_jid || usaha.pemilik_jid;
	antreKirim(tujuan, teks);
	simpanArsip(tujuan, 'keluar', teks);
	tandaiJalan(kunci);

	k.prepare('UPDATE jadwal_buku SET terakhir_jalan = ?, gagal = 0 WHERE id = ?').run(waktuIso(), jadwal.id);
	catatAudit({
		usaha_id: jadwal.usaha_id,
		jid: null,
		aksi: 'jadwal:jalan',
		entitas: 'jadwal_buku',
		entitas_id: jadwal.id,
		data: { tanggal, kunci, belum: belum.map((c) => c.nama) },
	});
	console.log(`[buku] pengingat absensi ${tanggal} dikirim ke ${samarkanJid(tujuan)}`);
	return true;
}

// Pengingat gaji: hanya pada tanggal jatuh tempo (dari opsi JSON), dan diam
// kalau payroll periode itu sudah final. Tidak memanggil jalankan_gaji.
async function jalankanPengingatGaji(jadwal: JadwalBuku, d: Date): Promise<boolean> {
	if (!gajiAktif()) return false;
	const tanggal = tanggalWib(d);
	const opsi = bacaOpsi(jadwal);
	const jatuhTempo = opsi.tanggal ?? REGISTRY.pengingat_gaji.tanggal ?? 25;
	if (Number(tanggal.slice(8, 10)) !== jatuhTempo) return false;

	const periode = tanggal.slice(0, 7);
	const kunci = `gaji:${jadwal.usaha_id}:${periode}`;
	if (sudahJalan(kunci)) return false;

	const usaha = ambilUsaha(jadwal.usaha_id);
	if (!usaha) throw new BukuError('usaha_tidak_ada', 'Usaha jadwal tidak ditemukan.');

	const k = koneksiBuku();
	const final = k.prepare('SELECT id FROM payroll WHERE usaha_id = ? AND periode = ?').get(jadwal.usaha_id, periode);
	if (final) return false;

	const hadir = Number(
		(
			k
				.prepare(
					`SELECT COUNT(DISTINCT a.tanggal) AS n FROM absensi a JOIN karyawan c ON c.id = a.karyawan_id
					 WHERE c.usaha_id = ? AND substr(a.tanggal, 1, 7) = ? AND a.status = 'hadir'`,
				)
				.get(jadwal.usaha_id, periode) as { n?: number } | undefined
		)?.n ?? 0,
	);

	const teks =
		`Gaji ${bulanPanjang(periode)} belum dihitung. Absensi sudah lengkap ${hadir} hari. ` +
		'Mau saya siapkan hitungannya sekarang? (ya / tidak)';

	const tujuan = jadwal.penerima_jid || usaha.pemilik_jid;
	antreKirim(tujuan, teks);
	simpanArsip(tujuan, 'keluar', teks);
	tandaiJalan(kunci);

	k.prepare('UPDATE jadwal_buku SET terakhir_jalan = ?, gagal = 0 WHERE id = ?').run(waktuIso(), jadwal.id);
	catatAudit({
		usaha_id: jadwal.usaha_id,
		jid: null,
		aksi: 'jadwal:jalan',
		entitas: 'jadwal_buku',
		entitas_id: jadwal.id,
		data: { tanggal, kunci, hari_hadir: hadir },
	});
	console.log(`[buku] pengingat gaji ${periode} dikirim ke ${samarkanJid(tujuan)}`);
	return true;
}

// Rekap gaji bulanan: setiap tanggal 1 pagi mengirim XLSX rekap gaji BULAN
// LALU, hanya kalau payroll bulan itu sudah final. Tidak pernah memfinalkan.
async function jalankanRekapGajiBulanan(jadwal: JadwalBuku, d: Date): Promise<boolean> {
	if (!gajiAktif()) return false;
	const tanggal = tanggalWib(d);
	const opsi = bacaOpsi(jadwal);
	const jatuhTempo = opsi.tanggal ?? REGISTRY.rekap_gaji_bulanan.tanggal ?? 1;
	if (Number(tanggal.slice(8, 10)) !== jatuhTempo) return false;

	const periode = bulanLalu(tanggal.slice(0, 7));
	const kunci = `rekap_gaji_bulanan:${jadwal.usaha_id}:${periode}`;
	if (sudahJalan(kunci)) return false;

	const usaha = ambilUsaha(jadwal.usaha_id);
	if (!usaha) throw new BukuError('usaha_tidak_ada', 'Usaha jadwal tidak ditemukan.');

	// Hanya payroll yang sudah final (baris payroll dibuat saat finalisasi).
	if (!payrollPeriode(jadwal.usaha_id, periode)) return false;

	const hasil = await buatEkspor({
		usaha: { id: jadwal.usaha_id, nama: usaha.nama },
		jenis: 'rekap_gaji',
		format: 'xlsx',
		dari: `${periode}-01`,
		sampai: akhirBulan(`${periode}-01`),
	});

	const tujuan = jadwal.penerima_jid || usaha.pemilik_jid;
	const teks = `Rekap gaji ${bulanPanjang(periode)} (final)`;
	antreBerkas(tujuan, {
		berkas: hasil.berkas.berkas,
		mime: mimeDari('xlsx'),
		nama: hasil.berkas.nama,
		teks,
		jenis: 'dokumen',
	});
	simpanArsip(tujuan, 'keluar', `${teks}: ${hasil.berkas.nama}`);
	tandaiJalan(kunci);

	koneksiBuku()
		.prepare('UPDATE jadwal_buku SET terakhir_jalan = ?, gagal = 0 WHERE id = ?')
		.run(waktuIso(), jadwal.id);

	catatAudit({
		usaha_id: jadwal.usaha_id,
		jid: null,
		aksi: 'jadwal:jalan',
		entitas: 'jadwal_buku',
		entitas_id: jadwal.id,
		data: { tanggal, periode, kunci, nama_berkas: hasil.berkas.nama },
	});
	console.log(`[buku] rekap gaji bulanan ${periode} dikirim ke ${samarkanJid(tujuan)}`);
	return true;
}

// "2026-12" -> "2026-11".
function bulanLalu(periode: string): string {
	const tahun = Number(periode.slice(0, 4));
	const bulan = Number(periode.slice(5, 7));
	const d = new Date(Date.UTC(tahun, bulan - 2, 1));
	return `${d.getUTCFullYear()}-${dua(d.getUTCMonth() + 1)}`;
}

function mimeDari(format: FormatEkspor): string {
	const peta: Record<string, string> = {
		png: 'image/png',
		pdf: 'application/pdf',
		xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
		csv: 'text/csv',
		zip: 'application/zip',
	};
	return peta[format] ?? 'application/octet-stream';
}

function samarkanJid(jid: string): string {
	const nomor = jid.split('@')[0] ?? jid;
	return nomor.length > 7 ? `${nomor.slice(0, 4)}****${nomor.slice(-3)}` : nomor;
}

async function jalankanSatu(jadwal: JadwalBuku, d: Date, paksa = false): Promise<boolean> {
	try {
		if (!jenisJadwalValid(jadwal.jenis)) {
			throw new BukuError('jenis_jadwal_tidak_dikenal', `Jenis jadwal "${jadwal.jenis}" tidak ada di registry.`);
		}
		if (jadwal.jenis === 'rekap_harian') return await jalankanRekapHarian(jadwal, d);
		if (jadwal.jenis === 'pengingat_absensi') return await jalankanPengingatAbsensi(jadwal, d);
		if (jadwal.jenis === 'pengingat_gaji') return await jalankanPengingatGaji(jadwal, d);
		if (jadwal.jenis === 'rekap_gaji_bulanan') return await jalankanRekapGajiBulanan(jadwal, d);
		return false;
	} catch (error) {
		const pesan = error instanceof Error ? error.message : String(error);
		const gagal = Number(jadwal.gagal ?? 0) + 1;
		const menyerah = gagal >= MAKS_GAGAL;
		koneksiBuku()
			.prepare('UPDATE jadwal_buku SET gagal = ?, aktif = ? WHERE id = ?')
			.run(gagal, menyerah ? 0 : jadwal.aktif, jadwal.id);
		console.error(`[buku] jadwal ${jadwal.id} gagal (${gagal}/${MAKS_GAGAL}):`, pesan);

		if (menyerah) {
			antreKeDev(
				`[JADWAL BUKU] ${jadwal.id} (${jadwal.jenis}) dimatikan setelah ${MAKS_GAGAL} kali gagal.\nSebab: ${pesan}`,
			);
		}
		if (paksa) throw error;
		return false;
	}
}

// Dipanggil penjadwal tiap menit. `awal` = catch-up saat boot: hanya edisi
// terakhir yang dijalankan, dan kunci idempotensi tetap mencegah dobel.
export async function periksaJadwalBuku(
	d: Date = new Date(),
	opsi: { awal?: boolean } = {},
): Promise<string[]> {
	if (!bukuAktif() || !adaUsaha()) return [];

	const { jam, menit } = jamMenitWib(d);
	const sekarang = jam * 60 + menit;
	const daftar = koneksiBuku()
		.prepare('SELECT * FROM jadwal_buku WHERE aktif = 1 ORDER BY jam ASC, menit ASC')
		.all() as JadwalBuku[];

	const jalan: string[] = [];
	for (const jadwal of daftar) {
		const target = jadwal.jam * 60 + jadwal.menit;
		const boleh = opsi.awal ? sekarang >= target : sekarang >= target && sekarang <= target + TOLERANSI_MENIT;
		if (!boleh) continue;
		const hasil = await jalankanSatu(jadwal, d);
		if (hasil) jalan.push(jadwal.id);
	}
	return jalan;
}

// JADWAL_UJI=buku-rekap-harian (atau rekap_harian) menjalankan semua jadwal
// jenis itu sekarang. Kunci idempotensi tetap dihormati.
export async function jalankanJenisJadwalSekarang(jenis: string): Promise<boolean> {
	const nama = jenis.startsWith('buku-') ? jenis.slice(5) : jenis;
	const kunciJenis = nama.replace(/-/g, '_');
	if (!jenisJadwalValid(kunciJenis)) return false;
	if (!bukuAktif() || !adaUsaha()) return false;

	const daftar = koneksiBuku()
		.prepare('SELECT * FROM jadwal_buku WHERE jenis = ? AND aktif = 1')
		.all(kunciJenis) as JadwalBuku[];
	for (const jadwal of daftar) {
		await jalankanSatu(jadwal, new Date(), true);
	}
	return true;
}

export function riwayatJadwal(batas = 10): Array<{ kunci: string; waktu: string }> {
	return sejarahJalan(batas);
}

// Dipakai tool daftar_jadwal_buku: status singkat tanpa membuka banyak baris.
export function ringkasJadwal(usahaId: number): { aktif: number; total: number; teks: string } {
	const daftar = daftarJadwalBuku(usahaId);
	const aktif = daftar.filter((j) => j.aktif === 1).length;
	return { aktif, total: daftar.length, teks: teksDaftarJadwal(usahaId) };
}
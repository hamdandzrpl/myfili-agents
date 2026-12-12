import { statfsSync } from 'node:fs';
import { basename } from 'node:path';
import { daftarBackupTercatat } from '../memori.ts';
import { antreKeDev } from '../notifikasi.ts';
import { hariMingguWib, jamMenitWib, tanggalWib } from '../waktu.ts';
import { buatPaket, rawatPaket, ukuranTeks, type HasilPaket, type ModePaket } from './paket.ts';
import { kabarBackup } from './kirim-wa.ts';
import { jamKirimBackup, kirimBerkala } from './kirim-berkala.ts';
import { backupAktif, daftarTujuan } from './tujuan.ts';
import { bacaSidik, hitungSidik, hanyaJikaBerubah, paksaJam, tulisSidik } from './sidik.ts';

// Autobackup: TIGA job — backup-harian, rawat-backup, backup-kirim. Semua
// keputusan deterministik, tanpa panggilan model.
//
// Job `backup-mingguan` dan `backup-bulanan` (mode lengkap) tidak lagi
// dijadwalkan: paket mode lengkap memuat auth_state/ dan TIDAK pernah dikirim
// ke mana pun, jadi hanya menumpuk disk. Kode buatPaket mode lengkap sengaja
// tetap ada supaya `jalan_job` manual masih bisa memakainya.
//
// Urutan wajib: tulis -> verifikasi (sudah di dalam buatPaket) -> baru hapus
// yang lama. Paket terbaru yang lolos verifikasi tidak pernah dihapus.
// Paket yang belum terkirim (status antre/gagal) juga tidak dihapus retensi.
// Penjaga disk: sisa < 500 MB -> batal dan dev diberi tahu.
//
// Keluar dari server:
//   - Setiap paket terverifikasi -> kabar TEKS ke WhatsApp dev (tanpa berkas).
//   - Job `backup-kirim` tiap 1 jam -> BERKAS .abk ringkas yang belum terkirim,
//     maks 20 MB, hanya kalau BACKUP_PASSPHRASE diisi (lihat kirim-berkala.ts).
//     Job ini ditaruh PALING AKHIR supaya dalam satu tick paket yang baru dibuat
//     `backup-harian` langsung terpilih dan terkirim.
//   - Mode lengkap dan folder tidak pernah dikirim ke chat.

export const SISA_DISK_MINIMUM = 500 * 1024 * 1024;

export type JenisJobBackup =
	| 'backup-harian'
	| 'backup-mingguan'
	| 'backup-bulanan'
	| 'rawat-backup'
	| 'backup-kirim';

export type KonfigurasiJob = {
	nama: JenisJobBackup;
	jam: number;
	menit: number;
	// hariMinggu: 1=Senin..7=Minggu; tanggal: 1..28 (aman untuk semua bulan).
	hariMinggu?: number;
	tanggal?: number;
	// Job berulang tiap N jam (bukan jam tetap): dipakai `backup-kirim` tiap 2 jam.
	setiapJam?: number;
	mode?: ModePaket;
	retensi?: Record<ModePaket, number>;
};

export const JOB_BACKUP: KonfigurasiJob[] = konfigurasiJobBackup();

// Job yang TIDAK lagi dijadwalkan tetapi masih bisa dipanggil manual lewat
// `jalan_job` (mis. sebelum tindakan berisiko). Mode lengkap memuat auth_state/
// dan tidak pernah dikirim ke mana pun, jadi tidak lagi berjalan otomatis.
const JOB_MANUAL: Record<'backup-mingguan' | 'backup-bulanan', KonfigurasiJob> = {
	'backup-mingguan': { nama: 'backup-mingguan', jam: 2, menit: 30, hariMinggu: 7, mode: 'lengkap' },
	'backup-bulanan': { nama: 'backup-bulanan', jam: 3, menit: 0, tanggal: 1, mode: 'lengkap' },
};

function cariJob(nama: JenisJobBackup): KonfigurasiJob | undefined {
	const terjadwal = konfigurasiJobBackup().find((j) => j.nama === nama);
	if (terjadwal) return terjadwal;
	if (nama === 'backup-mingguan' || nama === 'backup-bulanan') {
		return { ...JOB_MANUAL[nama], retensi: { ringkas: simpanRingkasBackup(), lengkap: 4, folder: 3 } };
	}
	return undefined;
}

// Frekuensi paket ringkas. Tanpa env (atau nilai di luar 1..23) default-nya
// 1 = dicek tiap jam (slot 00:00, 01:00, ...); paket tetap hanya dibuat kalau
// data berubah (lihat sidik.ts). `BACKUP_JAM` diterima sebagai alias baru yang
// lebih gampang diingat; `BACKUP_JAM_PAKET` tetap dibaca supaya .env lama utuh.
export function jamPaketBackup(): number {
	for (const nama of ['BACKUP_JAM', 'BACKUP_JAM_PAKET']) {
		const teks = process.env[nama]?.trim();
		if (!teks) continue;
		const n = Number(teks);
		if (Number.isInteger(n) && n >= 1 && n <= 23) return n;
	}
	return 1;
}

// Retensi paket ringkas. Default 24 (satu hari riwayat kalau dicek tiap jam).
// Batas 3..72 supaya paket per jam tidak langsung terhapus dan folder tidak
// membengkak.
export function simpanRingkasBackup(): number {
	const teks = process.env.BACKUP_SIMPAN_RINGKAS?.trim();
	// Kosong = tidak diisi = default. Tanpa cek ini, Number('') = 0 dan
	// nilainya terjepit jadi 3, bukan 24.
	if (!teks) return 24;
	const n = Number(teks);
	if (!Number.isInteger(n)) return 24;
	return Math.max(3, Math.min(72, n));
}

// Daftar job dibangun dari env tiap kali dipanggil, supaya uji bisa mengubah
// env tanpa memuat ulang modul.
//
// Tiga job, urutannya penting: paket dulu, kirim paling akhir, supaya dalam satu
// tick `backup-harian` membuat paket lalu `backup-kirim` mengantrekannya.
export function konfigurasiJobBackup(): KonfigurasiJob[] {
	const jam = jamPaketBackup();
	const retensi = { ringkas: simpanRingkasBackup(), lengkap: 4, folder: 3 };
	const harian: KonfigurasiJob = {
		nama: 'backup-harian',
		jam: 0,
		menit: 0,
		setiapJam: jam,
		mode: 'ringkas',
		retensi,
	};
	return [
		harian,
		{ nama: 'rawat-backup', jam: 4, menit: 0 },
		// Kirim paket ringkas baru ke WhatsApp dev tiap 1 jam. Tidak membuat paket;
		// hanya mengantrekan satu berkas yang belum terkirim (lihat kirim-berkala.ts).
		{ nama: 'backup-kirim', jam: 0, menit: 0, setiapJam: 1 },
	];
}

// Satu baris log saat boot. Hanya angka konfigurasi, tanpa nilai rahasia.
export function logKonfigurasiBackup(): void {
	const jam = jamPaketBackup();
	const kirim = jamKirimBackup();
	// Jangan tulis "01:00": dengan setiapJam, paket DIPERIKSA tiap N jam mulai
	// 00:00, bukan dibuat pada satu jam tertentu. Format lama menyesatkan.
	const cek = jam === 1 ? 'tiap jam' : `tiap ${jam} jam`;
	const jadwalKirim = kirim === 1 ? 'tiap jam' : `tiap ${kirim} jam`;
	console.log(
		`[backup] paket dicek ${cek}, simpan ${simpanRingkasBackup()}, kirim ${jadwalKirim}, ` +
			`hanya-jika-berubah=${hanyaJikaBerubah() ? 'ya' : 'tidak'}, paksa tiap ${paksaJam()} jam`,
	);
}

function cocokJadwal(job: KonfigurasiJob, d: Date): boolean {
	if (job.setiapJam) {
		const { jam } = jamMenitWib(d);
		return jam % job.setiapJam === 0;
	}
	if (job.hariMinggu && hariMingguWib(d) !== job.hariMinggu) return false;
	if (job.tanggal && Number(tanggalWib(d).slice(8, 10)) !== job.tanggal) return false;
	return true;
}

// Kunci per periode: harian per tanggal, mingguan per minggu, bulanan per bulan,
// berulang per slot jam (mis. backup-kirim:2026-12-05T14).
export function kunciPeriode(job: KonfigurasiJob, d = new Date()): string {
	const tanggal = tanggalWib(d);
	if (job.setiapJam) {
		const { jam } = jamMenitWib(d);
		const slot = Math.floor(jam / job.setiapJam) * job.setiapJam;
		return `${job.nama}:${tanggal}T${String(slot).padStart(2, '0')}`;
	}
	if (job.tanggal) return `${job.nama}:${tanggal.slice(0, 7)}`;
	if (job.hariMinggu) return `${job.nama}:${tanggal}-${job.hariMinggu}`;
	return `${job.nama}:${tanggal}`;
}

export function sisaDisk(): number {
	try {
		const info = statfsSync(process.cwd());
		return Number(info.bavail) * Number(info.bsize);
	} catch {
		// statfs tidak tersedia: jangan memblokir backup karena ketidaktahuan.
		return Number.POSITIVE_INFINITY;
	}
}

// Nama paket yang status kirimnya `antre` atau `gagal` — artinya belum sampai
// ke WhatsApp dev. Paket ini dilindungi dari retensi supaya tidak terhapus
// sebelum terkirim. Kalau tabel `backup_terkirim` tidak terbaca, jangan
// gagalkan job: kembalikan daftar kosong (perilaku lama) dan cuma peringatkan.
function paketBelumTerkirim(): string[] {
	try {
		return daftarBackupTercatat()
			.filter((b) => b.status === 'antre' || b.status === 'gagal')
			.map((b) => b.nama);
	} catch (error) {
		console.warn(
			'[backup] daftar kiriman tidak terbaca, retensi jalan tanpa perlindungan:',
			error instanceof Error ? error.message : String(error),
		);
		return [];
	}
}

export type HasilJobBackup = {
	nama: JenisJobBackup;
	dijalankan: boolean;
	alasan?: string;
	paket?: HasilPaket;
	dihapus?: string[];
};

// Satu job backup. Dipisah dari penjadwal supaya uji bisa memanggilnya
// langsung dengan `sekarang` palsu dan folder sementara.
export async function jalankanJobBackup(
	nama: JenisJobBackup,
	opsi: { dirTujuan?: string; sekarang?: Date; dirData?: string; dirAuth?: string } = {},
): Promise<HasilJobBackup> {
	if (!backupAktif()) return { nama, dijalankan: false, alasan: 'backup_mati' };

	const job = cariJob(nama);
	if (!job) return { nama, dijalankan: false, alasan: 'job_tidak_ada' };

	if (nama === 'rawat-backup') {
		const hasil = rawatPaket({ dir: opsi.dirTujuan, janganHapus: paketBelumTerkirim() });
		return { nama, dijalankan: true, dihapus: hasil.dihapus };
	}

	// Kirim berkala: tidak membuat paket, hanya mengantrekan satu paket ringkas
	// yang belum terkirim. Tidak ada paket baru -> tidak ada pesan sama sekali.
	if (nama === 'backup-kirim') {
		const hasil = kirimBerkala({ sekarang: opsi.sekarang, dirTujuan: opsi.dirTujuan });
		return { nama, dijalankan: hasil.dikirim, alasan: hasil.dikirim ? undefined : hasil.alasan };
	}

	// Cek sidik HANYA untuk paket ringkas harian. Ditaruh sebelum cek disk supaya
	// "disk penuh" tidak terkirim tiap jam padahal tidak ada yang berubah.
	// Job rawat/kirim tidak ikut cek ini.
	if (nama === 'backup-harian' && (job.mode ?? 'ringkas') === 'ringkas' && hanyaJikaBerubah()) {
		const lama = bacaSidik(opsi.dirTujuan);
		if (lama) {
			const umurJam = (Date.now() - Date.parse(lama.waktu)) / (60 * 60 * 1000);
			const sama = lama.sidik === hitungSidik({ dirData: opsi.dirData });
			if (sama && Number.isFinite(umurJam) && umurJam < paksaJam()) {
				return { nama, dijalankan: false, alasan: 'tidak_ada_perubahan' };
			}
		}
	}

	const sisa = sisaDisk();
	if (sisa < SISA_DISK_MINIMUM) {
		antreKeDev(
			`[BACKUP] ${nama} dibatalkan: sisa disk ${Math.round(sisa / 1024 / 1024)} MB < ${Math.round(
				SISA_DISK_MINIMUM / 1024 / 1024,
			)} MB.`,
		);
		return { nama, dijalankan: false, alasan: 'disk_penuh' };
	}

	const paket = buatPaket({
		mode: job.mode ?? 'ringkas',
		dirTujuan: opsi.dirTujuan,
		dirData: opsi.dirData,
		dirAuth: opsi.dirAuth,
	});

	// Paket sudah ditulis dan diverifikasi di dalam buatPaket. Kegagalan kabar
	// TIDAK menghapus paket lokal: itu satu-satunya salinan pasti.
	if (paket.terverifikasi && paket.mode !== 'folder') {
		const ukuranMb = ukuranTeks(paket.ukuran);
		const nama = basename(paket.jalur);

		// Tujuan di BACKUP_TUJUAN selain 'lokal' tidak punya pengirim. Beri tahu
		// sekali per job, jangan diam.
		for (const namaTujuan of daftarTujuan()) {
			if (namaTujuan === 'lokal') continue;
			antreKeDev(
				`[BACKUP] BACKUP_TUJUAN memuat "${namaTujuan}", tetapi tujuan itu tidak tersedia lagi. ` +
					'Paket tetap tersimpan lokal di data/backup/.',
			);
		}

		kabarBackup(
			nama,
			`${job.nama} selesai: ${ukuranMb}, terverifikasi.\nTersimpan di data/backup/ pada server.`,
		);
		// Pengiriman berkas ke WhatsApp TIDAK dilakukan di sini. Satu-satunya
		// jalur keluar adalah job `backup-kirim` (src/backup/kirim-berkala.ts),
		// supaya tidak ada kiriman ganda antara cabang harian dan cabang mingguan.
	}

	// Sidik baru ditulis SETELAH paket terverifikasi. Kalau paket gagal, sidik
	// lama dibiarkan, jadi percobaan berikutnya tetap membuat paket.
	if (nama === 'backup-harian' && paket.terverifikasi && (job.mode ?? 'ringkas') === 'ringkas') {
		tulisSidik(
			{ sidik: hitungSidik({ dirData: opsi.dirData }), waktu: new Date().toISOString() },
			opsi.dirTujuan,
		);
	}

	// Baru sesudah paket terverifikasi: retensi. Paket yang belum terkirim
	// (antre/gagal) tidak boleh ikut terhapus.
	const retensi = rawatPaket({
		dir: opsi.dirTujuan,
		retensi: job.retensi,
		terbaru: paket.jalur,
		janganHapus: paketBelumTerkirim(),
	});

	return { nama, dijalankan: true, paket, dihapus: retensi.dihapus };
}

// Dipanggil penjadwal tiap menit (pola yang sama dengan periksaJadwalBuku).
// `dijalankan` disediakan pemanggil supaya kunci idempotensi memakai tabel job
// yang sudah ada di agent.db.
export async function periksaJadwalBackup(
	d: Date,
	opsi: {
		awal?: boolean;
		sudahJalan: (kunci: string) => boolean;
		tandai: (kunci: string) => void;
		// Uji: arahkan job ke folder sementara.
		dirTujuan?: string;
		dirData?: string;
		dirAuth?: string;
	},
): Promise<void> {
	if (!backupAktif()) return;
	const menit = jamMenitWib(d).jam * 60 + jamMenitWib(d).menit;

	for (const job of konfigurasiJobBackup()) {
		if (!cocokJadwal(job, d)) continue;

		// Job berulang: jalan pada menit 0 tiap kelipatan jam, dengan jendela
		// toleransi 5 menit. Saat boot, slot yang baru lewat tetap dikejar sekali.
		const kunci = kunciPeriode(job, d);
		if (opsi.sudahJalan(kunci)) continue;

		let boleh: boolean;
		if (job.setiapJam) {
			const { jam, menit } = jamMenitWib(d);
			const slotSekarang = Math.floor(jam / job.setiapJam) * job.setiapJam;
			const menitSejakSlot = (jam - slotSekarang) * 60 + menit;
			boleh = opsi.awal ? true : menitSejakSlot <= 5;
		} else {
			const target = job.jam * 60 + job.menit;
			// Catch-up saat boot hanya untuk edisi yang jamnya sudah lewat hari itu.
			boleh = opsi.awal ? menit >= target : menit >= target && menit <= target + 5;
		}
		if (!boleh) continue;

		try {
			const hasil = await jalankanJobBackup(job.nama, {
				dirTujuan: opsi.dirTujuan,
				dirData: opsi.dirData,
				dirAuth: opsi.dirAuth,
				sekarang: d,
			});
			// Kunci ditulis setelah job selesai: proses yang mati di tengah
			// akan dicoba lagi pada menit berikutnya dalam jendela toleransi.
			opsi.tandai(kunci);
			if (hasil.paket?.terverifikasi) {
				console.log(
					`[backup] ${job.nama} ok: ${basename(hasil.paket.jalur)} (${Math.round(hasil.paket.ukuran / 1024)} KB)`,
				);
			} else if (hasil.alasan) {
				console.log(`[backup] ${job.nama} dilewati: ${hasil.alasan}`);
			}
		} catch (error) {
			console.error(`[backup] ${job.nama} gagal:`, error);
			// Kunci periode TETAP ditulis walau job gagal. Tanpa ini, kegagalan
			// yang pasti berulang (mis. passphrase kosong, disk penuh) dicoba
			// ulang tiap menit selama jendela toleransi dan membanjiri nomor dev
			// dengan pesan yang sama. Proses yang mati di tengah job tidak sampai
			// ke sini, jadi percobaan ulang setelah crash tetap berjalan.
			opsi.tandai(kunci);
			antreKeDev(
				`[BACKUP] ${job.nama} gagal\nPesan: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	}
}

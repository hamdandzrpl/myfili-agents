import { statfsSync } from 'node:fs';
import { basename } from 'node:path';
import { daftarBackupTercatat } from '../memori.ts';
import { antreKeDev } from '../notifikasi.ts';
import { hariMingguWib, jamMenitWib, tanggalWib } from '../waktu.ts';
import { buatPaket, daftarPaket, rawatPaket, ukuranTeks, type HasilPaket, type ModePaket } from './paket.ts';
import { kabarBackup } from './kirim-wa.ts';
import { jamKirimBackup, kirimBerkala } from './kirim-berkala.ts';
import { backupAktif, daftarTujuan } from './tujuan.ts';
import { bacaSidik, hitungSidik, hanyaJikaBerubah, paksaJam, tulisSidik } from './sidik.ts';

// Autobackup: DUA job — backup-memori, rawat-backup. Semua keputusan
// deterministik, tanpa panggilan model.
//
// Sejak Google Sheets memegang pembukuan, paket `.abk` tiap jam tidak lagi
// dibuat: isinya (pembukuan + flue.db) sudah ada di tempat lain, jadi paket
// hanya memboroskan disk dan kuota. Yang tersisa adalah MEMORI agent
// (profil, pengingat, permintaan, nama bot) — satu-satunya data yang tidak
// punya salinan lain.
//
// Job `backup-mingguan` dan `backup-bulanan` (mode lengkap) tidak dijadwalkan:
// paket mode lengkap memuat auth_state/ dan TIDAK pernah dikirim ke mana pun.
// Kode buatPaket mode lengkap sengaja tetap ada supaya `jalan_job` manual masih
// bisa memakainya. Mode `ringkas` (3 database) juga masih bisa dipanggil manual.
//
// Urutan wajib: tulis -> verifikasi (sudah di dalam buatPaket) -> baru hapus
// yang lama. Paket terbaru yang lolos verifikasi tidak pernah dihapus.
// Paket yang belum terkirim (status antre/gagal) juga tidak dihapus retensi.
// Penjaga disk: sisa < 500 MB -> batal dan dev diberi tahu.
//
// Keluar dari server:
//   - Setiap paket memori terverifikasi -> kabar TEKS ke WhatsApp dev.
//   - Job `backup-kirim` tiap 1 jam -> BERKAS .abk memori yang belum terkirim,
//     maks 20 MB, hanya kalau BACKUP_PASSPHRASE diisi (lihat kirim-berkala.ts).
//     Job ini ditaruh PALING AKHIR supaya dalam satu tick paket yang baru dibuat
//     `backup-memori` langsung terpilih dan terkirim.

export const SISA_DISK_MINIMUM = 500 * 1024 * 1024;

export type JenisJobBackup =
	| 'backup-memori'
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
	// Job berulang tiap N hari, dihitung dari kiriman sukses terakhir (bukan
	// tanggal kalender): dipakai `backup-memori` tiap 2 hari.
	setiapHari?: number;
	mode?: ModePaket;
	retensi?: Partial<Record<ModePaket, number>>;
};

export const JOB_BACKUP: KonfigurasiJob[] = konfigurasiJobBackup();

// Job yang TIDAK lagi dijadwalkan tetapi masih bisa dipanggil manual lewat
// `jalan_job` (mis. sebelum tindakan berisiko). Mode lengkap memuat auth_state/
// dan tidak pernah dikirim ke mana pun, jadi tidak lagi berjalan otomatis.
const JOB_MANUAL: Record<'backup-harian' | 'backup-mingguan' | 'backup-bulanan', KonfigurasiJob> = {
	// Jalur lama (3 database). Masih sah untuk keadaan darurat: pembukuan ikut
	// di dalam paket, tidak bergantung pada Google Sheets.
	'backup-harian': { nama: 'backup-harian', jam: 2, menit: 0, mode: 'ringkas' },
	'backup-mingguan': { nama: 'backup-mingguan', jam: 2, menit: 30, hariMinggu: 7, mode: 'lengkap' },
	'backup-bulanan': { nama: 'backup-bulanan', jam: 3, menit: 0, tanggal: 1, mode: 'lengkap' },
};

function cariJob(nama: JenisJobBackup): KonfigurasiJob | undefined {
	const terjadwal = konfigurasiJobBackup().find((j) => j.nama === nama);
	if (terjadwal) return terjadwal;
	if (nama === 'backup-harian' || nama === 'backup-mingguan' || nama === 'backup-bulanan') {
		return { ...JOB_MANUAL[nama], retensi: { memori: simpanMemoriBackup(), ringkas: simpanRingkasBackup(), lengkap: 4, folder: 3 } };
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

// Retensi paket ringkas (jalur lama). Default 24 (satu hari riwayat kalau
// dicek tiap jam). Batas 3..72 supaya paket per jam tidak langsung terhapus
// dan folder tidak membengkak.
export function simpanRingkasBackup(): number {
	const teks = process.env.BACKUP_SIMPAN_RINGKAS?.trim();
	// Kosong = tidak diisi = default. Tanpa cek ini, Number('') = 0 dan
	// nilainya terjepit jadi 3, bukan 24.
	if (!teks) return 24;
	const n = Number(teks);
	if (!Number.isInteger(n)) return 24;
	return Math.max(3, Math.min(72, n));
}

// Retensi paket memori. Default 8 = sekitar dua minggu riwayat dengan jadwal
// tiap 2 hari. Batas 2..30 supaya tidak langsung terhapus dan tidak menumpuk.
export function simpanMemoriBackup(): number {
	const teks = process.env.BACKUP_SIMPAN_MEMORI?.trim();
	if (!teks) return 8;
	const n = Number(teks);
	if (!Number.isInteger(n)) return 8;
	return Math.max(2, Math.min(30, n));
}

// Jarak hari antar paket memori. Default 2 hari. Nilai 1..30; selain itu 2.
// Dihitung dari KIRIMAN SUKSES TERAKHIR, bukan tanggal kalender, supaya server
// yang baru dipasang langsung membuat paket pertama tanpa menunggu.
export function setiapHariMemori(): number {
	const teks = process.env.BACKUP_MEMORI_HARI?.trim();
	if (!teks) return 2;
	const n = Number(teks);
	if (!Number.isInteger(n) || n < 1 || n > 30) return 2;
	return n;
}

// Daftar job dibangun dari env tiap kali dipanggil, supaya uji bisa mengubah
// env tanpa memuat ulang modul.
//
// Dua job, urutannya penting: paket dulu, kirim paling akhir, supaya dalam satu
// tick `backup-memori` membuat paket lalu `backup-kirim` mengantrekannya.
export function konfigurasiJobBackup(): KonfigurasiJob[] {
	const retensi = { memori: simpanMemoriBackup(), ringkas: simpanRingkasBackup(), lengkap: 4, folder: 3 };
	const memori: KonfigurasiJob = {
		nama: 'backup-memori',
		// Dicek tiap jam pada menit 0; pembuatan paket sendiri dijaga
		// setiapHariMemori() dari kiriman sukses terakhir.
		jam: 0,
		menit: 0,
		setiapJam: 1,
		setiapHari: setiapHariMemori(),
		mode: 'memori',
		retensi,
	};
	return [
		memori,
		{ nama: 'rawat-backup', jam: 4, menit: 0 },
		// Kirim paket memori baru ke WhatsApp dev tiap 1 jam. Tidak membuat paket;
		// hanya mengantrekan satu berkas yang belum terkirim (lihat kirim-berkala.ts).
		{ nama: 'backup-kirim', jam: 0, menit: 0, setiapJam: 1 },
	];
}

// Satu baris log saat boot. Hanya angka konfigurasi, tanpa nilai rahasia.
export function logKonfigurasiBackup(): void {
	const kirim = jamKirimBackup();
	const jadwalKirim = kirim === 1 ? 'tiap jam' : `tiap ${kirim} jam`;
	console.log(
		`[backup] memori tiap ${setiapHariMemori()} hari (dicek tiap jam), simpan ${simpanMemoriBackup()}, ` +
			`kirim ${jadwalKirim}, hanya-jika-berubah=${hanyaJikaBerubah() ? 'ya' : 'tidak'}, paksa tiap ${paksaJam()} jam`,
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

// Waktu (epoch ms) paket memori terbaru di folder tujuan. Dipakai gerbang
// "tiap N hari": yang dihitung adalah kapan paket terakhir DIBUAT, bukan kapan
// job terakhir dicek. Paket dengan nama berakhiran `-2` dst. ikut terbaca
// karena stempelnya tetap delapan+enam angka.
function terakhirMemoriMs(dirTujuan?: string): number | null {
	let terbaru = 0;
	for (const p of daftarPaket(dirTujuan)) {
		if (p.mode !== 'memori' || p.rusak) continue;
		const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(p.waktu);
		if (!m) continue;
		const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+07:00`);
		if (Number.isFinite(ms) && ms > terbaru) terbaru = ms;
	}
	return terbaru || null;
}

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

	// Cek sidik: paket memori/ringkas hanya dibuat kalau isinya berubah. Ditaruh
	// sebelum cek disk supaya "disk penuh" tidak dikirim tiap jam padahal tidak
	// ada yang berubah. Job rawat/kirim tidak ikut cek ini.
	const modeJob = job.mode ?? 'ringkas';
	if ((nama === 'backup-memori' || nama === 'backup-harian') && modeJob !== 'folder' && hanyaJikaBerubah()) {
		const lama = bacaSidik(opsi.dirTujuan);
		if (lama) {
			const umurJam = (Date.now() - Date.parse(lama.waktu)) / (60 * 60 * 1000);
			const sama = lama.sidik === hitungSidik({ dirData: opsi.dirData });
			if (sama && Number.isFinite(umurJam) && umurJam < paksaJam()) {
				return { nama, dijalankan: false, alasan: 'tidak_ada_perubahan' };
			}
		}
	}

	// Jarak hari paket memori: dicek tiap jam, tetapi paket hanya dibuat kalau
	// sudah lewat N hari sejak paket terakhir dibuat ATAU kiriman sukses
	// terakhir. Tanpa gerbang ini paket akan lahir tiap jam.
	if (nama === 'backup-memori') {
		const terakhir = terakhirMemoriMs(opsi.dirTujuan);
		const jarak = setiapHariMemori() * 24 * 3_600_000 - 60_000;
		if (terakhir && (opsi.sekarang ?? new Date()).getTime() - terakhir < jarak) {
			return { nama, dijalankan: false, alasan: 'belum_jatuh_tempo' };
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
	if ((nama === 'backup-memori' || nama === 'backup-harian') && paket.terverifikasi && modeJob !== 'folder') {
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

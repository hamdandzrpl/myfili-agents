import { createFlueClient } from '@flue/sdk';
import { laporBalasanGagal, samarkan } from './log.ts';
import {
	ambilTugasJatuhTempo,
	bacaJob,
	daftarGalat,
	daftarPermintaan,
	gagalTugas,
	pulihkanTugasMacet,
	rawatDb,
	ringkasGalat,
	selesaikanTugas,
	simpanArsip,
	tandaiKedaluwarsa,
	tandaiTugasDiproses,
	tulisJob,
	ukuranDb,
	type Tugas,
} from './memori.ts';
import { antreKeDev, antreKirim } from './notifikasi.ts';
import { jalankanJenisJadwalSekarang, periksaJadwalBuku } from './buku/jadwal.ts';
import { jalankanJobBackup, periksaJadwalBackup, type JenisJobBackup } from './backup/jadwal.ts';
import {
	jalankanSheetsSekarang,
	jalankanXlsxSekarang,
	periksaJadwalSheets,
	periksaJadwalXlsx,
} from './buku/sheets/jadwal.ts';
import { rawatSampah } from './backup/reset.ts';
import {
	periksaJadwalMasaAktif,
	periksaSekarang as periksaMasaAktifSekarang,
} from './masa-aktif/kelola.ts';
import { sekarangWib } from './waktu.ts';

// Jadwal di dalam proses. Flue tidak punya scheduler sendiri; pola resminya
// scheduler apa pun di app.ts yang memanggil dispatch(). Dokumentasi:
// flue read guide/schedules ("Scheduling on Node.js").
//
// Tanpa dependency: timer 1 menit + jam WIB dari Intl.
//
// Job yang perlu kalimat model memakai JALUR HTTP yang sama dengan channel
// WhatsApp (createFlueClient -> app.fetch), bukan dispatch() langsung.
// Alasannya: dispatch() mencocokkan agent lewat identitas fungsi, dan hasil
// build memuat dua salinan modul agent (satu dari app.ts, satu dari scan
// 'use agent'), sehingga panggilan dari sini ditolak "not registered". Route
// HTTP lewat router yang memakai salinan terdaftar, jadi aman. Ini juga jalur
// yang didokumentasikan untuk scheduler eksternal (guide/schedules,
// "External schedulers").
//
// Kalau model tidak bisa dipakai, job laporan tetap mengirim angka apa adanya;
// tugas user diulang beberapa kali lalu dev diberi tahu.

const ZONA = 'Asia/Jakarta';
const INTERVAL_MS = 60_000;
const MENIT_TOLERANSI = 5;
const MOUNT = '/agents/agent';
const BATAS_MODEL_MS = 90_000;
// Pengingat user tidak boleh tertahan lama oleh model yang lambat atau mati:
// kalau lewat batas ini, instruksi asli user langsung dikirim.
const BATAS_MODEL_TUGAS_MS = 60_000;

type Fetcher = { fetch: (request: Request) => Response | Promise<Response> };

// App dipasang oleh app.ts. Dipakai untuk memanggil route agent lewat HTTP
// internal, sama seperti channel WhatsApp.
let ambilApp: Fetcher | undefined;

// Kirim satu sinyal ke sebuah percakapan, tunggu jawaban model.
// Mengembalikan undefined kalau model tidak bisa dipakai (tanpa key, kuota
// habis, timeout).
async function panggilModel(
	id: string,
	pesan: { type: string; body: string; attributes?: Record<string, string> },
	batasMs = BATAS_MODEL_MS,
): Promise<string | undefined> {
	if (!ambilApp) return undefined;

	const token = process.env.AGENT_TOKEN?.trim();
	const klien = createFlueClient({
		url: `http://flue.local${MOUNT}/${encodeURIComponent(id)}`,
		fetch: (input, init) => ambilApp!.fetch(new Request(input, init)),
		...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
	});

	const pembatal = new AbortController();
	const jam = setTimeout(() => pembatal.abort(), batasMs);
	jam.unref?.();

	try {
		const terima = await klien.dispatch(
			{
				message: {
					kind: 'signal',
					type: pesan.type,
					body: pesan.body,
					attributes: pesan.attributes,
				},
			},
			// Tanpa signal, POST yang menggantung membuat pengingat tertahan
			// selamanya (bukan cuma bacaannya yang dibatasi).
			{ signal: pembatal.signal },
		);
		const balasan = await klien.read(terima, { signal: pembatal.signal });
		// Flue 3: balasan yang tidak selesai tidak lagi melempar; statusnya
		// 'unanswered' dengan sebabnya. Pemanggil sudah memperlakukan teks kosong
		// sebagai "model tidak bisa dipakai", tetapi sebabnya perlu terlihat di log
		// — dulu hilang tanpa jejak. Percakapan jadwal bersifat internal, jadi
		// laporBalasanGagal hanya menulis console (tidak mengirim WhatsApp).
		if (balasan.status !== 'done') {
			laporBalasanGagal(id, balasan.reason, balasan.detail);
			return undefined;
		}
		const teks = (balasan.text ?? '').trim();
		return teks || undefined;
	} catch (error) {
		console.warn(
			`[jadwal] model tidak bisa dipakai (${pesan.type}):`,
			error instanceof Error ? error.message : error,
		);
		return undefined;
	} finally {
		clearTimeout(jam);
	}
}

type Job = {
	nama: string;
	jam: number;
	menit: number;
	hari?: number; // 1=Senin ... 7=Minggu; kosong = tiap hari
	jalankan: () => Promise<void> | void;
};

let timer: ReturnType<typeof setInterval> | undefined;
const berjalan = new Set<string>();

function bagianWaktu(d: Date): Record<string, string> {
	const daftar = new Intl.DateTimeFormat('en-GB', {
		timeZone: ZONA,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		weekday: 'short',
		hour12: false,
	}).formatToParts(d);
	const hasil: Record<string, string> = {};
	for (const p of daftar) hasil[p.type] = p.value;
	return hasil;
}

const HARI: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

function kunciHari(d: Date): string {
	const b = bagianWaktu(d);
	return `${b.year}-${b.month}-${b.day}`;
}

// Kunci sekali-jalan per hari (atau per minggu untuk job berhari).
function kunciJalan(job: Job, d: Date): string {
	return job.hari ? `${kunciHari(d)}-${job.hari}` : kunciHari(d);
}

function menitSekarang(d: Date): number {
	const b = bagianWaktu(d);
	return Number(b.hour) * 60 + Number(b.minute);
}

function cocokHari(job: Job, d: Date): boolean {
	if (!job.hari) return true;
	const b = bagianWaktu(d);
	return HARI[b.weekday ?? ''] === job.hari;
}

async function jalankanJob(job: Job, d: Date): Promise<void> {
	const kunci = kunciJalan(job, d);
	if (bacaJob(job.nama) === kunci) return; // sudah jalan hari ini
	if (berjalan.has(job.nama)) return;

	berjalan.add(job.nama);
	try {
		await job.jalankan();
		tulisJob(job.nama, kunci);
	} catch (error) {
		console.error(`[jadwal] ${job.nama} gagal:`, error);
		// Kunci tetap ditulis walau gagal. Tanpa ini, job dicoba ulang tiap menit
		// selama jendela toleransi dan dev menerima lima pesan galat identik
		// (terjadi pada laporan-mingguan 2026-12-14). Satu kegagalan per hari
		// dengan satu kabar lebih baik daripada lima kabar yang sama; job
		// berikutnya tetap jalan pada jadwalnya sendiri.
		tulisJob(job.nama, kunci);
		antreKeDev(
			`[JADWAL] ${job.nama} gagal\nPesan: ${error instanceof Error ? error.message : String(error)}`,
		);
	} finally {
		berjalan.delete(job.nama);
	}
}

function periksa(awal = false): void {
	const d = new Date();
	const menit = menitSekarang(d);

	// Saat boot tidak ada proses lain yang memegang tugas: yang tertinggal di
	// status 'diproses' berarti proses mati di tengah jalan, jadi pulihkan
	// segera. Pemeriksaan menit berikutnya hanya job harian.
	if (awal) {
		const pulih = pulihkanTugasMacet(0);
		if (pulih > 0) console.log(`[jadwal] ${pulih} pengingat macet dipulihkan`);
	}

	for (const job of JOBS) {
		if (!cocokHari(job, d)) continue;
		const target = job.jam * 60 + job.menit;

		// Saat boot (catch-up): job yang jadwalnya hari ini sudah lewat tetap
		// dijalankan sekali, karena timer tidak hidup selama server mati.
		// Sesudah itu hanya jendela toleransi sempit, supaya job tidak
		// terulang di menit-menit berikutnya.
		const boleh = awal ? menit >= target : menit >= target && menit <= target + MENIT_TOLERANSI;
		if (!boleh) continue;
		void jalankanJob(job, d);
	}

	// Pengingat buatan user tidak punya jam tetap: setiap menit cek yang sudah
	// jatuh tempo. Ini terpisah dari JOBS perawatan di atas.
	void kirimTugasJatuhTempo().catch((error) => {
		console.error('[jadwal] gagal memeriksa pengingat:', error);
	});

	// Jadwal pembukuan (rekap harian). Modulnya memeriksa sendiri apakah
	// BUKU_ENABLED menyala dan apakah usaha sudah ada, jadi aman dipanggil
	// walau fitur pembukuan mati.
	void periksaJadwalBuku(d, { awal }).catch((error) => {
		console.error('[jadwal] gagal memeriksa jadwal pembukuan:', error);
	});

	// Autobackup. Sama seperti pembukuan: modulnya sendiri yang tahu apakah
	// BACKUP_ENABLED menyala. Kunci idempotensi memakai tabel job yang sama.
	void periksaJadwalBackup(d, {
		awal,
		sudahJalan: (kunci) => bacaJob(kunci) === kunci,
		tandai: (kunci) => tulisJob(kunci, kunci),
	}).catch((error) => {
		console.error('[jadwal] gagal memeriksa jadwal backup:', error);
	});

	// Cermin Google Sheets. Modulnya sendiri yang tahu apakah BUKU_SHEETS
	// menyala; saat mati fungsi ini langsung kembali tanpa biaya.
	void periksaJadwalSheets(d, {
		awal,
		sudahJalan: (kunci) => bacaJob(kunci) === kunci,
		tandai: (kunci) => tulisJob(kunci, kunci),
	}).catch((error) => {
		console.error('[jadwal] gagal memeriksa jadwal sheets:', error);
	});

	// Salinan pembukuan (.xlsx) ke WhatsApp pemilik. Jarak hari dijaga per buku
	// di modulnya; fungsi ini hanya menentukan jam kirim.
	void periksaJadwalXlsx(d, {
		awal,
		sudahJalan: (kunci) => bacaJob(kunci) === kunci,
		tandai: (kunci) => tulisJob(kunci, kunci),
	}).catch((error) => {
		console.error('[jadwal] gagal memeriksa jadwal xlsx:', error);
	});

	// Pengingat masa aktif server dari Google Sheet. Modulnya sendiri yang tahu
	// apakah MASA_AKTIF_ENABLED menyala; saat mati fungsi ini langsung kembali.
	void periksaJadwalMasaAktif(d, {
		awal,
		sudahJalan: (kunci) => bacaJob(kunci) === kunci,
		tandai: (kunci) => tulisJob(kunci, kunci),
	}).catch((error) => {
		console.error('[jadwal] gagal memeriksa masa aktif:', error);
	});
}

// ---------------------------------------------------------------------------
// Pengingat buatan user
// ---------------------------------------------------------------------------

// Minta model menyusun kalimat pengingat. Percakapan internal per tugas + per
// hari supaya riwayatnya tidak menumpuk dan tidak bercampur dengan chat user.
// Kalau model tidak bisa dipakai, instruksi asli user yang dikirim — jangan
// mengarang isi pengingat.
async function susunPengingat(tugas: Tugas): Promise<string> {
	const disusun = await panggilModel(
		`jadwal-tugas-${tugas.id}-${kunciHari(new Date())}`,
		{
			type: 'jadwal.pengingat',
			body: [
				`Saat ini ${sekarangWib()}.`,
				'Susun satu pesan pengingat singkat untuk user berdasarkan permintaan di bawah ini.',
				'Tulis sebagai pesan langsung ke user: satu sampai dua kalimat, bahasa Indonesia yang santai dan jelas.',
				'Jangan menambah informasi baru, jangan menyebut sistem, jadwal, database, atau tool.',
				'Jangan memakai salam pembuka yang panjang.',
				'',
				`Pengingat yang diminta: ${tugas.instruksi}`,
				...(tugas.ulang !== 'sekali' ? [`Jenis: berulang ${tugas.ulang}.`] : []),
			].join('\n'),
			attributes: { sumber: 'jadwal' },
		},
		BATAS_MODEL_TUGAS_MS,
	);

	return disusun ?? tugas.instruksi;
}

async function kirimTugasJatuhTempo(): Promise<void> {
	const daftar = ambilTugasJatuhTempo(new Date().toISOString(), 10);
	if (daftar.length > 0) console.log(`[jadwal] ${daftar.length} pengingat jatuh tempo`);

	for (const tugas of daftar) {
		const kunci = `tugas:${tugas.id}`;
		if (berjalan.has(kunci)) continue;
		berjalan.add(kunci);

		try {
			tandaiTugasDiproses(tugas.id);
			const teks = await susunPengingat(tugas);

			// Masuk antrean yang sama dengan pesan WhatsApp lain; kalau socket
			// sedang putus, pesan menunggu di SQLite dan terkirim saat pulih.
			antreKirim(tugas.jid, teks);
			simpanArsip(tugas.jid, 'keluar', teks);
			selesaikanTugas(tugas);

			console.log(`[jadwal] pengingat ${tugas.id} dikirim ke ${samarkan(tugas.jid)}`);
		} catch (error) {
			const hasil = gagalTugas(tugas.id);
			const pesan = error instanceof Error ? error.message : String(error);
			console.error(`[jadwal] pengingat ${tugas.id} gagal (${hasil.percobaan}/5):`, pesan);

			if (hasil.menyerah) {
				antreKeDev(
					`[JADWAL] Pengingat ${tugas.id} gagal 5 kali dan dihentikan.\n` +
						`Isi: ${tugas.instruksi.slice(0, 200)}\n` +
						`Sebab: ${pesan}`,
				);
			}
		} finally {
			berjalan.delete(kunci);
		}
	}
}

// ---------------------------------------------------------------------------
// Isi job
// ---------------------------------------------------------------------------

async function laporanGalat(): Promise<void> {
	const ringkas = ringkasGalat(24);
	if (ringkas.length === 0) return;

	const baris = ringkas.map((g) => `- ${g.sumber}: ${g.pesan} (${g.jumlah}x)`);
	const data = [`Ringkasan galat 24 jam (${baris.length} jenis):`, ...baris].join('\n');

	// Kalau model bisa dipakai, minta ringkasan yang enak dibaca. Kalau tidak,
	// angka mentahnya tetap terkirim.
	const disusun = await panggilModel(`jadwal-galat-${kunciHari(new Date())}`, {
		type: 'jadwal.laporan',
		body: [
			'Susun laporan singkat untuk pemilik bot berdasarkan data di bawah ini.',
			'Sebutkan hal yang perlu diperhatikan, jangan mengarang di luar data.',
			'Jangan sebut istilah teknis yang tidak perlu, dan jangan pakai daftar bernomor.',
			'',
			data,
		].join('\n'),
		attributes: { sumber: 'jadwal' },
	});
	antreKeDev(disusun ?? data);
}

function ingatkanPermintaan(): void {
	const menunggu = daftarPermintaan('menunggu', 10);
	if (menunggu.length === 0) return;

	const baris = menunggu.map((p) => `- ${p.id} ${samarkan(p.jid)} ${p.lingkup}`);
	antreKeDev(
		[`${menunggu.length} permintaan hapus memori masih menunggu persetujuan:`, ...baris].join('\n'),
	);

	const kedaluwarsa = tandaiKedaluwarsa(7);
	if (kedaluwarsa.length > 0) {
		antreKeDev(
			`${kedaluwarsa.length} permintaan kedaluwarsa setelah 7 hari: ${kedaluwarsa
				.map((p) => p.id)
				.join(', ')}`,
		);
	}
}

function perawatan(): void {
	const hasil = rawatDb();
	console.log(
		`[jadwal] rawat db: outbox dibersihkan ${hasil.outbox}, galat dibersihkan ${hasil.galat}, ukuran ${Math.round(
			ukuranDb() / 1024,
		)} KB`,
	);
}

// Sampah reset: folder data.sampah-<stamp> dibuang setelah 7 hari. Deterministik,
// tanpa model. Folder yang lebih baru dibiarkan supaya dev masih bisa
// mengembalikan data lama setelah reset.
function rawatSampahJob(): void {
	const hasil = rawatSampah();
	if (hasil.dihapus.length > 0) console.log(`[jadwal] rawat-sampah: dibuang ${hasil.dihapus.join(', ')}`);
}

async function laporanMingguan(): Promise<void> {
	const galat = daftarGalat(20, 24 * 7);
	const menunggu = daftarPermintaan('menunggu', 20);
	const angka = [
		`Galat 7 hari: ${galat.length}`,
		`Permintaan hapus menunggu: ${menunggu.length}`,
		`Ukuran DB: ${Math.round(ukuranDb() / 1024)} KB`,
		...(galat.length > 0
			? ['Contoh galat terakhir:', ...galat.slice(0, 5).map((g) => `- ${g.sumber}: ${g.pesan}`)]
			: []),
		...(menunggu.length > 0
			? ['Permintaan menunggu:', ...menunggu.slice(0, 5).map((p) => `- ${p.id} ${samarkan(p.jid)} ${p.lingkup}`)]
			: []),
	];

	// Sama seperti laporanGalat: kalau model tidak bisa dipakai, angka mentahnya
	// tetap terkirim. Nama fungsinya `panggilModel`; dulu baris ini memanggil
	// `mintaModel` yang tidak pernah ada, sehingga job gagal tiap Senin 08:00
	// dan diulang tiap menit selama jendela toleransi (lima pesan galat).
	const disusun = await panggilModel(`jadwal-laporan-${kunciHari(new Date())}`, {
		type: 'jadwal.laporan',
		body: [
			'Susun laporan mingguan singkat untuk pemilik bot berdasarkan data di bawah ini.',
			'Sebutkan hal yang perlu diperhatikan, jangan mengarang di luar data.',
			'Jangan sebut istilah teknis yang tidak perlu, dan jangan pakai daftar bernomor.',
			'',
			angka.join('\n'),
		].join('\n'),
		attributes: { sumber: 'jadwal' },
	});
	antreKeDev(disusun ?? ['Laporan mingguan', ...angka].join('\n'));
}

const JOBS: Job[] = [
	{ nama: 'galat-harian', jam: 8, menit: 0, jalankan: laporanGalat },
	{ nama: 'permintaan-hapus', jam: 9, menit: 0, jalankan: ingatkanPermintaan },
	{ nama: 'rawat-db', jam: 3, menit: 0, jalankan: perawatan },
	{ nama: 'rawat-sampah', jam: 4, menit: 30, jalankan: rawatSampahJob },
	{ nama: 'laporan-mingguan', jam: 8, menit: 0, hari: 1, jalankan: laporanMingguan },
];

export function mulaiJadwal(app: Fetcher): void {
	if (timer) return;
	if (process.env.JADWAL_ENABLED === 'false') {
		console.log('[jadwal] dimatikan lewat JADWAL_ENABLED=false');
		return;
	}

	ambilApp = app;

	// app.ts diimpor SEBELUM runtime Flue dikonfigurasi oleh entry hasil build,
	// jadi panggilan pertama ditunda beberapa detik; timer berkala menyusul.
	const TUNDA_AWAL_MS = 5_000;
	setTimeout(() => {
		periksa(true);
		timer = setInterval(() => periksa(false), INTERVAL_MS);
		timer.unref?.();
	}, TUNDA_AWAL_MS).unref?.();

	console.log('[jadwal] aktif (Asia/Jakarta)');

	// Uji manual dari panel: JADWAL_UJI=<nama job> menjalankan job itu sekali
	// setelah runtime siap. Kunci harian tetap dihormati, jadi tidak dobel.
	const uji = process.env.JADWAL_UJI?.trim();
	if (uji) {
		setTimeout(() => {
			// Nama job pembukuan (mis. "buku-rekap-harian") diarahkan ke registry
			// pembukuan, bukan ke JOBS perawatan di atas.
			if (uji.startsWith('buku-')) {
				void jalankanJenisJadwalSekarang(uji).then((ok) => {
					console.log(ok ? `[jadwal] uji ${uji} dijalankan` : `[jadwal] uji: jenis "${uji}" tidak ada atau pembukuan mati`);
				});
				return;
			}
			// Nama job backup (backup-memori, backup-harian, backup-mingguan,
			// backup-bulanan, rawat-backup) diarahkan ke modul backup. Kunci periode tidak
			// ditulis supaya uji tidak memblokir jadwal sungguhan hari itu.
			if (uji.startsWith('backup-') || uji === 'rawat-backup') {
				void jalankanJobBackup(uji as JenisJobBackup).then((hasil) => {
					console.log(`[jadwal] uji ${uji}: ${hasil.dijalankan ? 'dijalankan' : `dilewati (${hasil.alasan})`}`);
				});
				return;
			}
			// Sinkron Google Sheets: JADWAL_UJI=sheets-sinkron menjalankannya
			// sekarang, memaksa unggah walau isi data tidak berubah.
			if (uji === 'sheets-sinkron') {
				void jalankanSheetsSekarang().then((hasil) => {
					const n = hasil.hasil?.length ?? 0;
					console.log(
						hasil.jalan
							? `[jadwal] uji sheets-sinkron: ${n} buku diperiksa`
							: `[jadwal] uji sheets-sinkron dilewati (${hasil.alasan})`,
					);
				});
				return;
			}
			// Salinan pembukuan .xlsx: JADWAL_UJI=sheets-xlsx mengirim sekarang,
			// melewati jarak hari.
			if (uji === 'sheets-xlsx') {
				void jalankanXlsxSekarang().then((hasil) => {
					const n = hasil.hasil?.filter((h) => h.ok).length ?? 0;
					console.log(
						hasil.jalan
							? `[jadwal] uji sheets-xlsx: ${n} berkas diantrekan`
							: `[jadwal] uji sheets-xlsx dilewati (${hasil.alasan})`,
					);
				});
				return;
			}
			// Pengingat masa aktif: JADWAL_UJI=masa-aktif memeriksa sekarang,
			// tanpa menunggu jam kirim. Titik yang sudah terkirim tetap dilewati.
			if (uji === 'masa-aktif') {
				void periksaMasaAktifSekarang().then((hasil) => {
					console.log(
						hasil.jalan
							? `[jadwal] uji masa-aktif: sisa ${hasil.sisa_hari ?? '?'} hari, ${hasil.terkirim ?? 0} nomor`
							: `[jadwal] uji masa-aktif dilewati (${hasil.alasan})`,
					);
				});
				return;
			}
			void jalankanJobSekarang(uji).then((ok) => {
				console.log(ok ? `[jadwal] uji ${uji} dijalankan` : `[jadwal] uji: job "${uji}" tidak ada`);
			});
		}, TUNDA_AWAL_MS + 1_000).unref?.();
	}
}

export function hentikanJadwal(): void {
	if (timer) clearInterval(timer);
	timer = undefined;
}

// Jalankan satu job sekarang, tanpa menunggu jadwal. Dipakai untuk uji dan
// untuk memicu job manual dari konsol. Kunci harian tetap dihormati supaya
// tidak dobel dengan jadwal otomatis.
export async function jalankanJobSekarang(nama: string): Promise<boolean> {
	const job = JOBS.find((j) => j.nama === nama);
	if (!job) return false;
	await jalankanJob(job, new Date());
	return true;
}

export function daftarJob(): Array<{ nama: string; jam: string; hari?: number }> {
	return JOBS.map((j) => ({
		nama: j.nama,
		jam: `${String(j.jam).padStart(2, '0')}:${String(j.menit).padStart(2, '0')}`,
		...(j.hari ? { hari: j.hari } : {}),
	}));
}

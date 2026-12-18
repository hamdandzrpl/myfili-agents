import { jedaMenitSheets, sheetsAktif } from './google.ts';
import { sinkronSemua } from './sinkron.ts';
import { kirimXlsxSemua } from './xlsx.ts';
import { antreKeDev } from '../../notifikasi.ts';
import { jamMenitWib, tanggalWib } from '../../waktu.ts';

// Job `sheets-sinkron`: cermin Google Sheets otomatis.
//
// Tidak memanggil model dan tidak menyentuh data: hanya membaca SQLite lalu
// mengunggah ke sheet kalau isinya berubah (sidik berbeda). Saat tidak ada
// transaksi baru, nol permintaan ke Google — jadi jeda 15 menit tidak boros
// kuota.
//
// Kegagalan tidak mematikan pembukuan: buku tetap ditulis ke SQLite. Yang
// dilakukan hanya mencatat dan memberi tahu dev, lalu tick berikutnya mencoba
// lagi. Status per buku disimpan di tabel pengaturan (sheets_terakhir), jadi
// tidak perlu skema baru.

const TOLERANSI_MENIT = 5;

// Kunci idempotensi per slot waktu. Jeda 15 menit berarti slot 00:00, 00:15,
// 00:30, 00:45; memakai jam*4+menit//15 supaya satu slot tidak jalan dua kali.
export function kunciSlotSheets(sekarang: Date, jeda = jedaMenitSheets()): string {
	if (jeda <= 0) return '';
	const { jam, menit } = jamMenitWib(sekarang);
	const slot = Math.floor((jam * 60 + menit) / jeda);
	return `sheets-${tanggalWib(sekarang)}-${slot}`;
}

export type HasilJobSheets = {
	jalan: boolean;
	alasan?: string;
	hasil?: Awaited<ReturnType<typeof sinkronSemua>>;
};

// Dipanggil penjadwal tiap menit. `sudahJalan`/`tandai` disuntikkan penjadwal
// supaya kunci memakai tabel job yang sudah ada (agent.db).
export async function periksaJadwalSheets(
	sekarang: Date,
	opsi: {
		awal?: boolean;
		sudahJalan: (kunci: string) => boolean;
		tandai: (kunci: string) => void;
	},
): Promise<HasilJobSheets> {
	if (!sheetsAktif()) return { jalan: false, alasan: 'BUKU_SHEETS mati' };

	const jeda = jedaMenitSheets();
	if (jeda <= 0) return { jalan: false, alasan: 'jeda 0 (hanya manual)' };

	const { jam, menit } = jamMenitWib(sekarang);
	// Saat boot, jangan langsung menyinkron: biarkan server hidup dulu. Sesudah
	// itu hanya di menit yang merupakan kelipatan jeda.
	if (!opsi.awal) {
		const slot = jam * 60 + menit;
		if (slot % jeda > TOLERANSI_MENIT) return { jalan: false, alasan: 'bukan slot' };
	}

	const kunci = kunciSlotSheets(sekarang, jeda);
	if (!kunci) return { jalan: false, alasan: 'jeda tidak sah' };
	if (opsi.sudahJalan(kunci)) return { jalan: false, alasan: 'sudah jalan di slot ini' };

	// Ditandai SEBELUM sinkron: kalau sinkron lambat atau proses mati, slot ini
	// tidak diulang terus-menerus. Kegagalan dilaporkan, bukan diulang agresif.
	opsi.tandai(kunci);

	const hasil = await sinkronSemua();

	const gagal = hasil.filter((h) => !h.ok);
	const berubah = hasil.filter((h) => h.ok && !h.dilewati);
	if (berubah.length > 0) {
		console.log(`[sheets] ${berubah.length} buku tersinkron (${berubah.map((h) => h.usaha_id).join(', ')})`);
	}
	if (gagal.length > 0) {
		// Satu pesan per tick, bukan satu per buku, supaya dev tidak dibanjiri.
		antreKeDev(
			[
				'[SHEETS] sinkron gagal',
				...gagal.slice(0, 5).map((h) => `- buku ${h.usaha_id}: ${h.kode} ${h.alasan ?? ''}`),
				...(gagal.length > 5 ? [`- dan ${gagal.length - 5} buku lain`] : []),
			].join('\n'),
		);
	}

	return { jalan: true, hasil };
}

// Versi manual untuk `jalan_job sheets-sinkron`.
export async function jalankanSheetsSekarang(): Promise<HasilJobSheets> {
	if (!sheetsAktif()) return { jalan: false, alasan: 'BUKU_SHEETS mati' };
	return { jalan: true, hasil: await sinkronSemua({ paksa: true }) };
}

// ---------------------------------------------------------------------------
// Job `sheets-xlsx`: kirim salinan spreadsheet sebagai berkas .xlsx ke pemilik.
// ---------------------------------------------------------------------------

export type HasilJobXlsx = {
	jalan: boolean;
	alasan?: string;
	hasil?: Awaited<ReturnType<typeof kirimXlsxSemua>>;
};

// Dipanggil penjadwal tiap menit. Dicek tiap jam (menit 0), dan sekali saat
// boot supaya server yang baru hidup tidak menunggu sampai menit 0 berikutnya.
// Jarak hari sebenarnya dijaga per spreadsheet di xlsx.ts (penanda
// `xlsx_terakhir`), jadi tick yang tidak perlu tidak mengunduh apa pun dari
// Google — tanpa jaringan sama sekali.
export async function periksaJadwalXlsx(
	sekarang: Date,
	opsi: { awal?: boolean; sudahJalan: (kunci: string) => boolean; tandai: (kunci: string) => void },
): Promise<HasilJobXlsx> {
	if (!sheetsAktif()) return { jalan: false, alasan: 'BUKU_SHEETS mati' };

	const { jam, menit } = jamMenitWib(sekarang);
	if (!opsi.awal && menit !== 0) return { jalan: false, alasan: 'bukan slot jam' };

	const kunci = `sheets-xlsx:${tanggalWib(sekarang)}-${jam}`;
	if (opsi.sudahJalan(kunci)) return { jalan: false, alasan: 'sudah jalan di jam ini' };
	opsi.tandai(kunci);

	const hasil = await kirimXlsxSemua({ sekarang });
	const terkirim = hasil.filter((h) => h.ok);
	const gagal = hasil.filter((h) => !h.ok && !h.dilewati);
	if (terkirim.length > 0) {
		console.log(
			`[sheets] ${terkirim.length} berkas .xlsx diantrekan (${terkirim.map((h) => h.usaha_id).join(', ')})`,
		);
	}
	if (gagal.length > 0) {
		antreKeDev(
			[
				'[SHEETS] kirim .xlsx gagal',
				...gagal.slice(0, 5).map((h) => `- buku ${h.usaha_id}: ${h.kode ?? '-'} ${h.alasan ?? ''}`),
				...(gagal.length > 5 ? [`- dan ${gagal.length - 5} buku lain`] : []),
			].join('\n'),
		);
	}
	return { jalan: true, hasil };
}

// Versi manual: `jalan_job sheets-xlsx` mengirim sekarang, melewati jarak hari.
export async function jalankanXlsxSekarang(): Promise<HasilJobXlsx> {
	if (!sheetsAktif()) return { jalan: false, alasan: 'BUKU_SHEETS mati' };
	return { jalan: true, hasil: await kirimXlsxSemua({ paksa: true }) };
}

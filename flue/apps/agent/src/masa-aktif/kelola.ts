import { antreKeDev, antreKirim } from '../notifikasi.ts';
import { jamMenitWib, tanggalWib } from '../waktu.ts';
import { putuskan, tujuanKirim } from './logika.ts';
import {
	hariPengingat,
	idProyek,
	jamKirim,
	masaAktifAktif,
	namaProyek,
	penerimaBawaan,
	spreadsheetMasaAktif,
} from './pengaturan.ts';
import { bacaData, sisaHari } from './sumber.ts';
import { bacaGalatTerakhir, tandaiGalat, tandaiKirim, type DataMasaAktif } from './status.ts';

// Perakitan: baca sheet -> putuskan -> kirim -> tandai.
//
// Kegagalan membaca sheet TIDAK diam: nomor dev diberi tahu. Kalau masih ada
// salinan terakhir, pengingat tetap dikirim dengan angka simpanan itu, ditandai
// "(catatan terakhir)" supaya pemilik tahu angkanya mungkin basi.

const TOLERANSI_MENIT = 5;

export type HasilMasaAktif = {
	jalan: boolean;
	alasan?: string;
	data?: DataMasaAktif;
	sisa_hari?: number;
	terkirim?: number;
	teks?: string;
	dari_cadangan?: boolean;
};

// Dipanggil penjadwal tiap menit. Jam kirim diatur MASA_AKTIF_JAM (bawaan 08:00
// WIB). Saat boot, server yang baru hidup ikut memeriksa supaya pengingat tidak
// menunggu sampai jam 8 berikutnya — tapi kunci harian tetap dihormati, jadi
// restart berkali-kali tidak mengirim berkali-kali.
export async function periksaJadwalMasaAktif(
	sekarang: Date,
	opsi: { awal?: boolean; sudahJalan: (kunci: string) => boolean; tandai: (kunci: string) => void },
): Promise<HasilMasaAktif> {
	if (!masaAktifAktif()) return { jalan: false, alasan: 'MASA_AKTIF_ENABLED mati' };
	if (!spreadsheetMasaAktif()) return { jalan: false, alasan: 'MASA_AKTIF_SHEET_ID kosong' };
	if (!idProyek()) return { jalan: false, alasan: 'MASA_AKTIF_ID kosong' };

	const { jam, menit } = jamMenitWib(sekarang);
	const target = jamKirim().jam * 60;
	const sekarangMenit = jam * 60 + menit;

	// Tanpa `awal`, hanya jendela sempit di sekitar jam kirim.
	if (!opsi.awal && (sekarangMenit < target || sekarangMenit > target + TOLERANSI_MENIT)) {
		return { jalan: false, alasan: 'bukan jam kirim' };
	}

	const kunci = `masa-aktif:${tanggalWib(sekarang)}`;
	if (opsi.sudahJalan(kunci)) return { jalan: false, alasan: 'sudah diperiksa hari ini' };

	const hasil = await periksaSekarang(sekarang);
	// Ditandai apa pun hasilnya: pemeriksaan harian cukup sekali. Kalau sheet
	// sedang tidak bisa dibaca, besok dicoba lagi (bukan tiap menit).
	opsi.tandai(kunci);
	return hasil;
}

// Inti yang dipakai baik oleh jadwal maupun oleh `jalan_job masa-aktif`.
export async function periksaSekarang(sekarang: Date = new Date()): Promise<HasilMasaAktif> {
	if (!masaAktifAktif()) return { jalan: false, alasan: 'MASA_AKTIF_ENABLED mati' };
	if (!idProyek()) return { jalan: false, alasan: 'MASA_AKTIF_ID kosong' };

	let baca: Awaited<ReturnType<typeof bacaData>>;
	try {
		baca = await bacaData();
	} catch (error) {
		return {
			jalan: false,
			alasan: `gagal membaca sheet: ${error instanceof Error ? error.message : String(error)}`,
		};
	}

	if (!baca.ok) {
		// Satu kabar per hari, bukan per tick: tanpa pagar ini `cek_masa_aktif`
		// yang dipanggil berulang akan membanjiri nomor dev dengan pesan sama.
		const hariIni = tanggalWib(new Date());
		if (bacaGalatTerakhir() !== hariIni) {
			antreKeDev(
				[
					`[MASA-AKTIF] tidak bisa membaca catatan masa aktif (${baca.kode}).`,
					`ID project: ${idProyek() || '(kosong)'}.`,
					`Sebab: ${baca.alasan}`,
					'Periksa MASA_AKTIF_SHEET_ID, nama tab, dan pembagian akses sheet ke email service account.',
				].join('\n'),
			);
			tandaiGalat(hariIni);
		}
		return { jalan: false, alasan: `${baca.kode}: ${baca.alasan}` };
	}

	const data = baca.data;
	const sisa = sisaHari(data.tanggal_habis ?? '', sekarang);
	const putusan = putuskan(data, sekarang);

	if (!putusan.kirim) {
		return {
			jalan: true,
			alasan: putusan.alasan,
			data,
			sisa_hari: sisa,
			dari_cadangan: baca.dariCadangan,
		};
	}

	const tujuan = tujuanKirim(data);
	if (tujuan.length === 0) {
		return {
			jalan: false,
			alasan:
				'tidak ada nomor tujuan: isi WA_IZIN_1/WA_IZIN_2, WA_DEV_NUMBER, MASA_AKTIF_PENERIMA, atau kolom penerima di sheet',
			data,
			sisa_hari: sisa,
		};
	}

	const teks = baca.dariCadangan
		? `${putusan.teks}\n(catatan terakhir — sheet belum bisa dibaca hari ini)`
		: putusan.teks;

	for (const jid of tujuan) antreKirim(jid, teks);

	// Penanda ditulis SETELAH pesan masuk antrean, supaya percobaan yang gagal
	// sebelum ini tidak menghalangi pengiriman berikutnya.
	tandaiKirim(putusan.kunci);

	console.log(
		`[masa-aktif] ${putusan.judul} untuk ${idProyek()} -> ${tujuan.length} nomor` +
			(baca.dariCadangan ? ' (dari salinan terakhir)' : ''),
	);

	return {
		jalan: true,
		data,
		sisa_hari: sisa,
		terkirim: tujuan.length,
		teks,
		dari_cadangan: baca.dariCadangan,
	};
}

export type StatusMasaAktif = {
	aktif: boolean;
	id: string;
	nama: string;
	titik: number[];
	jam: string;
	jumlah_penerima: number;
	data?: DataMasaAktif;
	sisa_hari?: number;
	dari_cadangan?: boolean;
	galat?: { kode: string; alasan: string };
};

// Status untuk tool/chat: selalu baca sheet dulu, lalu jatuh ke salinan.
export async function statusMasaAktif(): Promise<StatusMasaAktif> {
	const dasar: StatusMasaAktif = {
		aktif: masaAktifAktif(),
		id: idProyek(),
		nama: namaProyek(),
		titik: hariPengingat(),
		jam: `${String(jamKirim().jam).padStart(2, '0')}:00`,
		jumlah_penerima: penerimaBawaan().length,
	};
	if (!dasar.aktif) return dasar;
	if (!spreadsheetMasaAktif()) {
		return {
			...dasar,
			galat: { kode: 'sheet_kosong', alasan: 'MASA_AKTIF_SHEET_ID belum diisi di .env.' },
		};
	}

	let baca: Awaited<ReturnType<typeof bacaData>>;
	try {
		baca = await bacaData();
	} catch (error) {
		return {
			...dasar,
			galat: { kode: 'jaringan', alasan: error instanceof Error ? error.message : String(error) },
		};
	}
	if (!baca.ok) return { ...dasar, galat: { kode: baca.kode, alasan: baca.alasan } };

	return {
		...dasar,
		data: baca.data,
		sisa_hari: sisaHari(baca.data.tanggal_habis ?? ''),
		dari_cadangan: baca.dariCadangan,
	};
}

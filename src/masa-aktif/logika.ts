import {
	hariPengingat,
	kontakDarurat,
	lewatHari,
	lewatMaks,
	penerimaBawaan,
} from './pengaturan.ts';
import { namaUntukPesan, sisaHari } from './sumber.ts';
import { bacaStatusKirim, type DataMasaAktif } from './status.ts';

// Memutuskan APAKAH hari ini perlu mengirim pengingat, dan apa isinya.
//
// Modul ini tidak menyentuh jaringan, tidak menulis berkas, dan tidak memanggil
// model: masukannya data + waktu, keluarannya keputusan. Karena itu seluruh
// aturan pengingat bisa diuji tanpa Google dan tanpa WhatsApp.
//
// Aturan yang dipegang:
//   - Satu pengingat per titik per tanggal habis. Memperpanjang tanggal
//     mengulang semua titik dari awal (memang seharusnya begitu).
//   - Kalau server sempat mati beberapa hari, titik yang terlewat tidak
//     dikirim berturut-turut; hanya titik yang paling dekat yang dikirim.
//   - Sesudah tanggal lewat, pengingat diulang tiap N hari (bawaan 3) sampai
//     batas umur, lalu berhenti. Isinya menyebut kemungkinan tanggalnya salah
//     catat, karena memang itu yang paling sering terjadi.

export type Keputusan =
	| { kirim: false; alasan: string }
	| { kirim: true; kunci: string; judul: string; teks: string };

const BULAN = [
	'Januari',
	'Februari',
	'Maret',
	'April',
	'Mei',
	'Juni',
	'Juli',
	'Agustus',
	'September',
	'Oktober',
	'November',
	'Desember',
];

export function formatTanggalIndonesia(tanggal: string): string {
	const t = Number(tanggal.slice(0, 4));
	const b = Number(tanggal.slice(5, 7));
	const h = Number(tanggal.slice(8, 10));
	if (!t || !b || !h) return tanggal;
	return `${h} ${BULAN[b - 1] ?? b} ${t}`;
}

// Titik yang berlaku hari ini. Kalau beberapa titik terlewat sekaligus (server
// lama mati), pilih yang paling dekat ke tanggal habis supaya pesannya paling
// mendesak dan tidak beruntun.
export function titikHariIni(sisa: number, titikDaftar = hariPengingat()): number | undefined {
	const kandidat = titikDaftar.filter((t) => sisa <= t);
	if (kandidat.length === 0) return undefined;
	return Math.min(...kandidat);
}

function kalimatSisa(sisa: number): string {
	if (sisa === 0) return 'masa aktifnya berakhir HARI INI';
	if (sisa === 1) return 'masa aktifnya tinggal 1 hari lagi';
	return `masa aktifnya tinggal ${sisa} hari lagi`;
}

function kontak(): string {
	const nomor = kontakDarurat();
	return nomor
		? `segera hubungi ${nomor} atau langsung ke developer`
		: 'segera hubungi developer';
}

function pesanSebelum(data: DataMasaAktif, sisa: number, nama: string, id: string): string {
	const habis = formatTanggalIndonesia(data.tanggal_habis ?? '');
	const kepala = `[${id} · ${nama}] ${kalimatSisa(sisa)} — habis ${habis}.`;

	if (sisa === 0) {
		return [
			kepala,
			'Kalau hari ini sudah diperpanjang, abaikan pesan ini.',
			`Kalau belum, ${kontak()} supaya layanan tidak berhenti.`,
		].join('\n');
	}
	if (sisa <= 3) {
		return [kepala, `Kalau belum diperpanjang, ${kontak()} sekarang.`].join('\n');
	}
	return [kepala, `Kalau belum diperpanjang, ${kontak()} kalau perlu bantuan.`].join('\n');
}

function pesanLewat(data: DataMasaAktif, sisa: number, nama: string, id: string): string {
	const habis = formatTanggalIndonesia(data.tanggal_habis ?? '');
	const lewat = Math.abs(sisa);
	return [
		`[${id} · ${nama}] Catatan masa aktif: tanggal ${habis} sudah lewat ${lewat} hari.`,
		'Kalau ternyata sudah diperpanjang, abaikan pesan ini — mungkin tanggal di catatan belum diperbarui.',
		`Kalau belum, ${kontak()}.`,
	].join('\n');
}

export function putuskan(data: DataMasaAktif, sekarang: Date = new Date()): Keputusan {
	const id = (process.env.MASA_AKTIF_ID ?? '').trim() || 'project';
	const nama = namaUntukPesan(data);
	const tanggal = data.tanggal_habis ?? '';
	if (!tanggal) return { kirim: false, alasan: 'tanggal habis kosong' };

	const sisa = sisaHari(tanggal, sekarang);
	const terakhir = bacaStatusKirim();

	// Sudah lewat: pengingat berkala, bukan tiap hari.
	if (sisa < 0) {
		const jarak = lewatHari();
		if (jarak <= 0) return { kirim: false, alasan: 'pengingat sesudah lewat dimatikan' };

		const lewat = Math.abs(sisa);
		if (lewat > lewatMaks()) {
			return {
				kirim: false,
				alasan: `sudah lewat ${lewat} hari, melewati batas ${lewatMaks()} hari`,
			};
		}
		// Satu kali per kelipatan jarak. Server yang sempat mati sehari tidak
		// membuat pesan menumpuk: hari berikutnya bukan kelipatan, jadi diam.
		if (lewat % jarak !== 0) {
			return { kirim: false, alasan: `bukan jadwal lewat (${lewat} hari, tiap ${jarak} hari)` };
		}

		const kunci = `${tanggal}:lewat-${lewat}`;
		if (terakhir.kunci === kunci) return { kirim: false, alasan: 'pengingat ini sudah dikirim' };
		return {
			kirim: true,
			kunci,
			judul: `masa aktif lewat ${lewat} hari`,
			teks: pesanLewat(data, sisa, nama, id),
		};
	}

	const titik = titikHariIni(sisa);
	if (titik === undefined) {
		return { kirim: false, alasan: `sisa ${sisa} hari, belum masuk titik pengingat` };
	}

	const kunci = `${tanggal}:h${titik}`;
	if (terakhir.kunci === kunci) {
		return { kirim: false, alasan: `titik H-${titik} sudah dikirim untuk tanggal ini` };
	}

	return {
		kirim: true,
		kunci,
		judul: titik === 0 ? 'masa aktif habis hari ini' : `masa aktif tinggal ${titik} hari`,
		teks: pesanSebelum(data, sisa, nama, id),
	};
}

// Daftar nomor tujuan. Kolom `penerima` di sheet menang kalau ada isinya;
// kalau tidak, pakai daftar dari .env.
export function tujuanKirim(data: DataMasaAktif): string[] {
	const dariSheet = data.penerima?.trim();
	if (dariSheet) {
		return dariSheet
			.split(/[,;\s]+/)
			.map((s) => s.replace(/\D/g, ''))
			.filter((s) => s.length >= 8)
			.map((s) => (s.startsWith('0') ? `62${s.slice(1)}` : s.startsWith('8') ? `62${s}` : s))
			.map((s) => `${s}@s.whatsapp.net`);
	}
	return penerimaBawaan();
}

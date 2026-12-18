import { masukkanOutbox, masukkanOutboxBerkas, type ItemOutbox } from './memori.ts';
import { periksaBerkasKeluar, type JenisBerkas } from './buku/berkas.ts';
import {
	hentikanAntrean,
	mulaiAntrean,
	prosesAntrean,
} from './kirim/antrean.ts';
import {
	pasangTransport,
	transportSiap,
	type Pengirim,
	type PengirimBerkas,
} from './kirim/transport.ts';
import { nomorIzin } from './izin.ts';
import { ringkasBoot as ringkasMasaAktif } from './masa-aktif/pengaturan.ts';

// Pembungkus tipis di atas antrean kirim (src/kirim/antrean.ts). API publiknya
// sengaja tetap sama supaya pemanggil lama (jadwal, pembukuan, gaji, devtools)
// tidak perlu berubah: semuanya hanya menaruh pesan di outbox, dan antrean
// yang mengatur jeda, penggabungan, dan pemilihan transport.
//
// Modul ini transport saja: tidak menyusun kalimat, tidak membaca isi berkas.

// Nomor dev dalam bentuk JID WhatsApp. Diterima dari .env supaya tidak ada
// nomor yang ditanam di kode.
export function jidDev(): string | undefined {
	const nomor = process.env.WA_DEV_NUMBER?.replace(/\D/g, '');
	if (!nomor) return undefined;
	return `${nomor}@s.whatsapp.net`;
}

export function devAktif(): boolean {
	const wa = jidDev();
	return Boolean(wa && transportSiap(wa, 'teks'));
}

// Nomor disamarkan untuk log: 4 digit tengah jadi bintang. Nomor utuh tidak
// pernah dicetak ke console.
export function samarNomor(nomor: string): string {
	const angka = nomor.replace(/\D/g, '');
	if (angka.length <= 8) return `${angka.slice(0, 2)}****`;
	return `${angka.slice(0, 5)}****${angka.slice(-3)}`;
}

// Satu baris saat boot supaya diagnosis nomor dev selesai hanya dengan melihat
// log panel: kalau nomornya salah/bentuknya LID, kelihatan dari sini.
export function logNomorDev(): void {
	const dev = jidDev();
	if (!dev) {
		console.log('[dev] WA_DEV_NUMBER kosong; fitur admin tidak aktif');
		return;
	}
	console.log(`[dev] nomor dev: ${samarNomor(dev.split('@')[0] ?? '')}`);
}

// Satu baris saat boot: nyala/mati tiap fitur. Tujuannya supaya "kenapa fitur X
// tidak ada" bisa dijawab dari log panel tanpa menebak isi .env. Hanya
// nyala/mati yang dicetak; nilai env rahasia tidak pernah keluar.
function hidup(nama: string, bawaanNyala = false): string {
	const nilai = process.env[nama]?.trim();
	if (!nilai) return bawaanNyala ? 'nyala(default)' : 'mati(default)';
	return /^(1|true|ya)$/i.test(nilai) ? 'nyala' : 'mati';
}

export function logFitur(): void {
	console.log(
		[
			'[fitur]',
			`WA=${hidup('WA_ENABLED', true)}`,
			`JADWAL=${hidup('JADWAL_ENABLED', true)}`,
			`BUKU=${hidup('BUKU_ENABLED')}`,
			`BUKU_GAJI=${hidup('BUKU_GAJI')}`,
			`SHEETS=${hidup('BUKU_SHEETS')}`,
			`MASA_AKTIF=${hidup('MASA_AKTIF_ENABLED')}`,
			`BACKUP=${hidup('BACKUP_ENABLED')}`,
			`DEVTOOLS=${hidup('DEVTOOLS_ENABLED')}`,
			`VISION=${process.env.CUSTOM_VISION === 'false' ? 'mati' : 'nyala'}`,
			`PASSPHRASE=${process.env.BACKUP_PASSPHRASE?.trim() ? 'terisi' : 'kosong'}`,
			`IZIN=${nomorIzin().jid.length}`,
		].join(' '),
	);
	if (nomorIzin().jid.length === 0) {
		console.warn('[fitur] WA_IZIN_1, WA_IZIN_2, dan WA_DEV_NUMBER kosong: agent melayani SEMUA nomor.');
	}
	if (!/^(1|true|ya)$/i.test(process.env.BUKU_ENABLED?.trim() ?? '')) {
		console.warn('[fitur] BUKU_ENABLED tidak nyala: tool pembukuan dan gaji tidak dipasang.');
	}
	if (!process.env.BACKUP_PASSPHRASE?.trim()) {
		console.warn('[fitur] BACKUP_PASSPHRASE kosong: paket backup tidak bisa dikirim ke WhatsApp.');
	}
	// Sheets: kalau dinyalakan tapi kuncinya kosong, sinkron akan gagal tiap tick
	// dengan kode yang sama. Lebih baik ketahuan dari log boot.
	if (/^(1|true|ya)$/i.test(process.env.BUKU_SHEETS?.trim() ?? '') && !process.env.GOOGLE_SA_JSON?.trim()) {
		console.warn(
			'[fitur] BUKU_SHEETS nyala tapi GOOGLE_SA_JSON kosong: sinkron Sheets akan gagal (kredensial_kosong). Isi berkas .env.',
		);
	}
	if (/^(1|true|ya)$/i.test(process.env.BUKU_SHEETS?.trim() ?? '') && !process.env.BUKU_SHEETS_BAGIKAN?.trim()) {
		console.warn(
			'[fitur] BUKU_SHEETS nyala tapi BUKU_SHEETS_BAGIKAN kosong: spreadsheet dibuat atas nama robot, Anda tidak bisa membukanya. Isi email Google Anda.',
		);
	}
	// Service account tidak punya kuota Drive: tanpa BUKU_SHEETS_ID atau folder
	// tujuan, sinkron pertama akan gagal 403. Lebih baik ketahuan dari log boot.
	if (
		/^(1|true|ya)$/i.test(process.env.BUKU_SHEETS?.trim() ?? '') &&
		!process.env.BUKU_SHEETS_ID?.trim() &&
		!process.env.BUKU_SHEETS_FOLDER_ID?.trim()
	) {
		console.warn(
			'[fitur] BUKU_SHEETS nyala tapi BUKU_SHEETS_ID dan BUKU_SHEETS_FOLDER_ID kosong: akun robot tidak punya ruang Drive, jadi membuat spreadsheet baru akan ditolak Google (403). Buat spreadsheet sendiri, bagikan ke email robot sebagai Editor, lalu isi BUKU_SHEETS_ID.',
		);
	}
	// Masa aktif: fiturnya bisa nyala tapi tidak pernah mengirim apa pun kalau
	// ID project atau ID sheet kosong. Sebut di boot, jangan biarkan diam.
	if (/^(1|true|ya)$/i.test(process.env.MASA_AKTIF_ENABLED?.trim() ?? '')) {
		console.log(`[fitur] ${ringkasMasaAktif()}`);
		if (!process.env.MASA_AKTIF_ID?.trim()) {
			console.warn('[fitur] MASA_AKTIF_ENABLED nyala tapi MASA_AKTIF_ID kosong: pengingat masa aktif tidak akan dikirim.');
		}
		if (!process.env.MASA_AKTIF_SHEET_ID?.trim()) {
			console.warn('[fitur] MASA_AKTIF_ENABLED nyala tapi MASA_AKTIF_SHEET_ID kosong: tidak ada sumber tanggal.');
		}
	}
	// Flue 3: CompactionPolicy tidak lagi punya `model`, jadi env pemilih model
	// peringkas tidak berpengaruh apa pun. Sebut sekali di boot supaya yang masih
	// mengisinya di .env tahu kenapa tidak ada efeknya (tidak ada galat, hanya
	// perilaku yang berbeda dari Flue 2).
	if (process.env.CUSTOM_KOMPAKSI_MODEL?.trim()) {
		console.warn(
			'[fitur] CUSTOM_KOMPAKSI_MODEL diabaikan di Flue 3: kompaksi selalu memakai model agent sendiri. Hapus baris itu dari .env.',
		);
	}
}

// Gerbang tool admin (backup, devtools, permintaan hapus memori). Satu tempat,
// supaya pemasangan tool di agent.ts dan pemeriksaan di dalam tool tidak pernah
// berbeda. Hanya nomor WA_DEV_NUMBER.
export function devJid(jid: string): boolean {
	const dev = jidDev();
	return Boolean(dev) && jid === dev;
}

// Dipanggil channel setelah socket WhatsApp siap. Memasang pengirim juga
// menyalakan pompa antrean, supaya pesan yang menunggu (termasuk sisa restart
// sebelumnya) bergerak tanpa harus menunggu pesan baru datang.
export function pasangPengirim(fn: Pengirim | undefined): void {
	pasangTransport('whatsapp', { teks: fn });
	if (fn) mulaiAntrean();
}

// Pengirim berkas didaftarkan terpisah karena butuh socket dan fungsi
// sendMessage dokumen/gambar. Tanpa pengirim ini, baris berkas tetap menunggu
// di antrean dan tidak ditandai terkirim.
export function pasangPengirimBerkas(fn: PengirimBerkas | undefined): void {
	pasangTransport('whatsapp', { berkas: fn });
	if (fn) mulaiAntrean();
}

export function antreKeDev(teks: string): void {
	const tujuan = jidDev();
	if (!tujuan) {
		console.warn('[notif] WA_DEV_NUMBER kosong; pesan untuk dev tidak dikirim');
		return;
	}
	antreKirim(tujuan, teks);
}

// Tujuan bisa JID WhatsApp apa pun: nomor dev, user yang punya jadwal, atau
// karyawan yang menerima slip. Isi pesan selalu sudah jadi (disusun model atau
// data), modul ini tidak menyusun kalimat.
export function antreKirim(tujuan: string, teks: string): void {
	if (!tujuan) return;
	masukkanOutbox(tujuan, teks);
	void prosesAntrean();
}

export type OpsiBerkas = {
	berkas: string;
	jenis?: JenisBerkas;
	nama?: string;
	mime?: string;
	teks?: string;
};

// Validasi path + ukuran terjadi di sini SEBELUM masuk antrean. Kalau tidak
// lolos, BukuError dilempar ke tool supaya model bisa menjelaskan; tidak ada
// baris antrean yang tertinggal.
export function antreBerkas(tujuan: string, opsi: OpsiBerkas): { id: number; nama: string; ukuran: number } {
	if (!tujuan) throw new Error('Tujuan berkas kosong.');
	const jenis: JenisBerkas = opsi.jenis === 'gambar' ? 'gambar' : 'dokumen';
	const info = periksaBerkasKeluar(opsi.berkas, jenis);

	const id = masukkanOutboxBerkas({
		tujuan,
		berkas: info.relatif,
		mime: opsi.mime?.trim() || info.mime,
		nama: opsi.nama?.trim() || info.nama,
		teks: opsi.teks,
		jenis,
	});
	void prosesAntrean();
	return { id, nama: info.nama, ukuran: info.ukuran };
}

export type { ItemOutbox };
export { mulaiAntrean, hentikanAntrean, prosesAntrean };
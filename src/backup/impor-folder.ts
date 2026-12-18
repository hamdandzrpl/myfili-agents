import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { BATAS_DOKUMEN } from '../buku/berkas.ts';
import { namaUnik, validasiPaket } from './impor-abk.ts';
import { akarBackup, akarData, buatPaket, verifikasiPaket } from './paket.ts';
import { rencanaPulihkan, terapkanPulihkan } from './pulihkan.ts';

// Impor paket .abk lewat folder data/import/ di server (File Manager panel),
// tanpa lewat WhatsApp.
//
// Tingkat A: berkas .abk biasa hanya DIPINDAH ke data/backup/ tanpa menimpa.
// Tingkat B: nama berakhiran `.abk.pulihkan` memicu pemulihan otomatis saat
// boot, dan WAJIB membuat paket `lengkap` pengaman lebih dulu. Pemulihan tetap
// memakai jalur teruji: rencanaPulihkan -> terapkanPulihkan -> pulihkan-boot.
//
// Aturan nama/ukuran/kepala BKP1 TIDAK ditulis ulang di sini: semuanya lewat
// validasiPaket() di impor-abk.ts, jalur yang sama dengan WhatsApp.
//
// Berkas yang ditolak tidak pernah dihapus; dipindah ke data/import/ditolak/
// beserta berkas `.alasan.txt`.
//
// Kegagalan apa pun tidak boleh menggagalkan boot: pemanggil (boot.mjs)
// membungkus ini dengan try/catch.

const AKHIRAN_PULIHKAN = '.pulihkan';
// JID palsu: rencanaPulihkan/terapkanPulihkan hanya memakai JID untuk mencocokkan
// rencana dengan yang menerapkannya, dan di sini keduanya satu pihak.
const JID_IMPOR = 'impor-folder';

export type RingkasanImpor = {
	dipindah: string[];
	ditolak: { nama: string; alasan: string }[];
	pemulihan?: { paket: string; pengaman: string; staging: string };
};

function log(pesan: string): void {
	console.log(`[impor] ${pesan}`);
}

function akarImport(): string {
	return resolve(akarData(), 'import');
}

function akarDitolak(): string {
	return resolve(akarImport(), 'ditolak');
}

function pindah(sumber: string, tujuan: string): void {
	mkdirSync(resolve(tujuan, '..'), { recursive: true });
	try {
		renameSync(sumber, tujuan);
	} catch (error) {
		// Lintas volume (jarang di panel): rename ditolak OS, salin lalu buang.
		if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
		copyFileSync(sumber, tujuan);
		rmSync(sumber, { force: true });
	}
}

function tolak(sumber: string, nama: string, alasan: string, ringkasan: RingkasanImpor): void {
	const dir = akarDitolak();
	mkdirSync(dir, { recursive: true });
	const tujuan = namaUnik(dir, nama);
	pindah(sumber, resolve(dir, tujuan));
	writeFileSync(resolve(dir, `${tujuan}.alasan.txt`), `${alasan}\n`, 'utf8');
	log(`ditolak: ${nama} -> data/import/ditolak/${tujuan} (${alasan})`);
	ringkasan.ditolak.push({ nama, alasan });
}

// Baca berkas hanya kalau ukurannya wajar. Batasnya tetap BATAS_DOKUMEN dari
// modul berkas; pemeriksaan stat di sini hanya supaya berkas 500 MB tidak
// dimuat ke memori sebelum ditolak.
function periksa(jalur: string, nama: string): { alasan?: string; data?: Buffer } {
	const ukuran = statSync(jalur).size;
	if (ukuran > BATAS_DOKUMEN) {
		return { alasan: `Berkas ${ukuran} byte melebihi batas ${BATAS_DOKUMEN} byte (20 MB).` };
	}
	const data = readFileSync(jalur);
	const alasan = validasiPaket(nama, data);
	return alasan ? { alasan } : { data };
}

function simpanKeBackup(sumber: string, nama: string): string {
	const dir = akarBackup();
	mkdirSync(dir, { recursive: true });
	const tujuan = namaUnik(dir, nama);
	pindah(sumber, resolve(dir, tujuan));
	return tujuan;
}

// Paket `lengkap` pengaman: wajib dibuat DAN diverifikasi sebelum data ditukar.
// Gagal -> lempar, pemanggil membatalkan pemulihan tanpa menyentuh data.
function buatPengaman(): string {
	const hasil = buatPaket({ mode: 'lengkap' });
	const cek = verifikasiPaket(hasil.jalur);
	if (!hasil.terverifikasi || !cek.ok) {
		throw new Error(cek.alasan ?? 'paket pengaman gagal verifikasi');
	}
	log(`paket pengaman lengkap terverifikasi: ${hasil.jalur.split(/[\\/]/).pop()}`);
	return hasil.jalur;
}

function pulihkanOtomatis(sumber: string, namaAsli: string, ringkasan: RingkasanImpor): void {
	const namaPaket = namaAsli.slice(0, -AKHIRAN_PULIHKAN.length);
	const cek = periksa(sumber, namaPaket);
	if (cek.alasan) {
		tolak(sumber, namaAsli, cek.alasan, ringkasan);
		return;
	}

	if (existsSync(resolve(akarData(), 'restore', 'rencana.json'))) {
		tolak(sumber, namaAsli, 'Sudah ada rencana pemulihan yang menunggu boot berikutnya.', ringkasan);
		return;
	}

	let pengaman: string;
	try {
		pengaman = buatPengaman();
	} catch (error) {
		const alasan = `Paket pengaman lengkap gagal (${error instanceof Error ? error.message : error}); data tidak disentuh.`;
		tolak(sumber, namaAsli, alasan, ringkasan);
		return;
	}

	const namaTersimpan = simpanKeBackup(sumber, namaPaket);
	const jalurPaket = resolve(akarBackup(), namaTersimpan);
	log(`pemulihan diminta: ${namaTersimpan}`);

	try {
		const rencana = rencanaPulihkan(jalurPaket, JID_IMPOR);
		if (!rencana.ok || !rencana.kode) throw new Error(rencana.alasan ?? 'rencana pemulihan gagal');
		const terapkan = terapkanPulihkan(rencana.kode, JID_IMPOR);
		if (!terapkan.ok) throw new Error(terapkan.alasan ?? 'staging pemulihan gagal');
		ringkasan.pemulihan = {
			paket: namaTersimpan,
			pengaman: pengaman.split(/[\\/]/).pop() ?? pengaman,
			staging: terapkan.direktori ?? '',
		};
		log(`staging siap: ${terapkan.direktori}; data ditukar oleh pulihkan-boot`);
	} catch (error) {
		// Paket tetap di data/backup/ (bisa dipakai rencana_pulihkan manual).
		const alasan = `Pemulihan dibatalkan (${error instanceof Error ? error.message : error}); data tidak disentuh.`;
		log(`${alasan} Paket tetap di data/backup/${namaTersimpan}.`);
		ringkasan.ditolak.push({ nama: namaAsli, alasan });
	}
}

export function imporFolder(): RingkasanImpor {
	const ringkasan: RingkasanImpor = { dipindah: [], ditolak: [] };
	const dir = akarImport();
	if (!existsSync(dir)) return ringkasan;

	const berkas = readdirSync(dir, { withFileTypes: true })
		.filter((e) => e.isFile() && e.name.toLowerCase().includes('.abk'))
		.map((e) => e.name)
		.filter((n) => {
			const kecil = n.toLowerCase();
			return kecil.endsWith('.abk') || kecil.endsWith(AKHIRAN_PULIHKAN);
		})
		.sort();
	if (berkas.length === 0) return ringkasan;

	const pulih = berkas.filter((n) => n.toLowerCase().endsWith(AKHIRAN_PULIHKAN));
	const pulihSet = new Set(pulih);
	const biasa = berkas.filter((n) => !pulihSet.has(n));

	for (const nama of biasa) {
		const sumber = resolve(dir, nama);
		const cek = periksa(sumber, nama);
		if (cek.alasan) {
			tolak(sumber, nama, cek.alasan, ringkasan);
			continue;
		}
		const tujuan = simpanKeBackup(sumber, nama);
		ringkasan.dipindah.push(tujuan);
		log(`dipindah: ${nama} -> data/backup/${tujuan}`);
	}

	if (pulih.length > 1) {
		// Dua penanda pemulihan dalam satu boot = hampir pasti salah taruh.
		// Semua ditolak supaya tidak ada pemulihan yang tidak disengaja.
		for (const nama of pulih) {
			tolak(
				resolve(dir, nama),
				nama,
				'Hanya satu berkas .abk.pulihkan yang boleh ada per boot.',
				ringkasan,
			);
		}
		return ringkasan;
	}

	if (pulih.length === 1) pulihkanOtomatis(resolve(dir, pulih[0]!), pulih[0]!, ringkasan);

	return ringkasan;
}

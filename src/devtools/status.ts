import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { daftarJobTerakhir, daftarGagalPermanen, hitungOutboxMenunggu, ringkasGalat } from '../memori.ts';
import { daftarDb, jalurDb, ringkasSekarang } from '../backup/salinan.ts';
import { sisaDisk } from '../backup/jadwal.ts';
import { devAktif } from '../notifikasi.ts';
import { sisaLaju } from '../laju.ts';

// Status dan diagnosa sistem untuk dev. Hanya membaca; tidak mengubah apa pun.
// Nama env yang dilaporkan adalah DAFTAR NAMA, bukan nilainya: nilai env berisi
// kunci API dan tidak pernah boleh kembali lewat tool.

const ENV_DIPANTAU = [
	'CUSTOM_BASE_URL',
	'CUSTOM_API_KEY',
	'JINA_API_KEY',
	'WA_ENABLED',
	'WA_PAIRING_NUMBER',
	'WA_DEV_NUMBER',
	'WA_IZIN_1',
	'WA_IZIN_2',
	'AGENT_TOKEN',
	'JADWAL_ENABLED',
	'BUKU_ENABLED',
	'BUKU_GAJI',
	'BACKUP_ENABLED',
	'BACKUP_PASSPHRASE',
	'BACKUP_TUJUAN',
	'BACKUP_JAM_PAKET',
	'BACKUP_SIMPAN_RINGKAS',
	'BACKUP_MEMORI_HARI',
	'BACKUP_SIMPAN_MEMORI',
	'BACKUP_XLSX_HARI',
	'BACKUP_PAKSA_JAM',
	'BACKUP_HANYA_JIKA_BERUBAH',
	'BACKUP_KIRIM_JAM',
	'BUKU_SHEETS',
	'BUKU_SHEETS_ID',
	'BUKU_SHEETS_AUTO_PULIH',
	'MASA_AKTIF_ENABLED',
	'MASA_AKTIF_ID',
	'MASA_AKTIF_NAMA',
	'MASA_AKTIF_SHEET_ID',
	'MASA_AKTIF_TAB',
	'MASA_AKTIF_HARI',
	'MASA_AKTIF_JAM',
	'MASA_AKTIF_PENERIMA',
	'MASA_AKTIF_KONTAK',
	'DEVTOOLS_ENABLED',
];

export type StatusDb = {
	nama: string;
	jalur: string;
	ukuran: number;
	baris: Record<string, number>;
};

export type GagalKirim = {
	nama: string | null;
	tujuan: string;
	jenis: string;
	percobaan: number;
	galat_terakhir: string | null;
	dibuat: string;
};

export type StatusSistem = {
	uptime_detik: number;
	ram_rss: number;
	ram_heap: number;
	wa: { diaktifkan: boolean; pengirim_siap: boolean };
	job_terakhir: Array<{ nama: string; terakhir: string }>;
	build: { berkas: string; mtime: string | null };
	sisa_disk: number;
	db: StatusDb[];
	auth_state: boolean;
	jatah_aksi: Record<string, number>;
	gagal_kirim: GagalKirim[];
};

export function statusSistem(): StatusSistem {
	const ringkas = ringkasSekarang();
	const mem = process.memoryUsage();

	let buildMtime: string | null = null;
	try {
		buildMtime = statSync(resolve(process.cwd(), 'dist', 'server.mjs')).mtime.toISOString();
	} catch {
		buildMtime = null;
	}

	const db: StatusDb[] = daftarDb().map((nama) => {
		const jalur = jalurDb(nama);
		let ukuran = 0;
		try {
			ukuran = statSync(jalur).size;
		} catch {
			ukuran = 0;
		}
		return { nama, jalur, ukuran, baris: ringkas[nama] ?? {} };
	});

	return {
		uptime_detik: Math.round(process.uptime()),
		ram_rss: mem.rss,
		ram_heap: mem.heapUsed,
		wa: {
			diaktifkan: process.env.WA_ENABLED !== 'false',
			pengirim_siap: devAktif(),
		},
		job_terakhir: daftarJobTerakhir(),
		build: { berkas: 'dist/server.mjs', mtime: buildMtime },
		sisa_disk: sisaDisk(),
		db,
		auth_state: existsSync(resolve(process.cwd(), 'auth_state')),
		jatah_aksi: sisaLaju(),
		gagal_kirim: daftarGagalPermanen(20),
	};
}

export type Diagnosa = {
	db: Array<{ nama: string; quick_check: string }>;
	outbox_menunggu: number;
	galat_24jam: Array<{ sumber: string; pesan: string; jumlah: number }>;
	auth_state: boolean;
	env_ada: string[];
	env_hilang: string[];
	catatan: string[];
};

export function diagnosa(): Diagnosa {
	const db: Array<{ nama: string; quick_check: string }> = [];
	const catatan: string[] = [];

	for (const nama of daftarDb()) {
		const jalur = jalurDb(nama);
		if (!existsSync(jalur)) {
			db.push({ nama, quick_check: 'tidak_ada' });
			continue;
		}
		let hasil = 'gagal_dibuka';
		try {
			const koneksi = new DatabaseSync(jalur, { readOnly: true });
			try {
				const b = koneksi.prepare('PRAGMA quick_check').all() as Array<{ quick_check?: string }>;
				hasil = b.map((r) => String(r.quick_check ?? '')).join('; ') || 'ok';
			} finally {
				koneksi.close();
			}
		} catch (error) {
			hasil = error instanceof Error ? error.message : String(error);
		}
		db.push({ nama, quick_check: hasil });
		if (hasil !== 'ok' && hasil !== 'tidak_ada') catatan.push(`Database ${nama} tidak sehat: ${hasil}`);
	}

	const outbox = hitungOutboxMenunggu();
	if (outbox > 20) catatan.push(`${outbox} pesan menumpuk di antrean keluar; cek koneksi WhatsApp.`);

	const gagalPermanen = daftarGagalPermanen(20);
	if (gagalPermanen.length > 0) {
		catatan.push(`${gagalPermanen.length} berkas berhenti terkirim (gagal_permanen); lihat status_sistem.`);
	}

	const galat = ringkasGalat(24).map((g) => ({ sumber: g.sumber, pesan: g.pesan, jumlah: g.jumlah }));
	if (galat.length > 0) catatan.push(`${galat.length} jenis galat dalam 24 jam.`);

	const envAda = ENV_DIPANTAU.filter((nama) => (process.env[nama] ?? '').trim() !== '');
	const envHilang = ENV_DIPANTAU.filter((nama) => !envAda.includes(nama));

	return {
		db,
		outbox_menunggu: outbox,
		galat_24jam: galat,
		auth_state: existsSync(resolve(process.cwd(), 'auth_state')),
		env_ada: envAda,
		env_hilang: envHilang,
		catatan,
	};
}

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { jalurDb } from './salinan.ts';

// Sidik isi data: dipakai autobackup supaya paket hanya dibuat kalau ada yang
// benar-benar berubah.
//
// Yang dihitung HANYA tabel data milik usaha. Tabel yang ditulis proses
// internal sengaja TIDAK dihitung (flue.db seluruhnya, agent.arsip/outbox/
// kirim/backup_terkirim/job/galat, pembukuan.kunci_job/nomor_urut/
// verifikasi_kode): kalau ikut dihitung, sidik tidak pernah diam dan outbox
// malah membuat backup memicu backup sendiri.
//
// Berkas simpan: data/backup/.sidik.json. Nama itu tidak cocok pola paket
// (POLA_PAKET di paket.ts), jadi tidak pernah dianggap paket.

export const TABEL_SIDIK: Record<'pembukuan' | 'agent', string[]> = {
	pembukuan: [
		'usaha',
		'buku_aktif',
		'pengguna',
		'akun',
		'kategori',
		'jurnal',
		'jurnal_baris',
		'audit',
		'periode',
		'pengaturan',
		'jadwal_buku',
		'karyawan',
		'komponen_gaji',
		'absensi',
		'pinjaman',
		'payroll',
		'payroll_baris',
		'faktur',
	],
	agent: ['profil', 'tugas', 'permintaan'],
};

function sidikSatuDb(nama: 'pembukuan' | 'agent', sumber?: string): string[] {
	const jalur = sumber ?? jalurDb(nama);
	if (!existsSync(jalur)) return [`${nama}:tidak_ada`];
	let db: DatabaseSync;
	try {
		db = new DatabaseSync(jalur, { readOnly: true });
	} catch {
		return [`${nama}:gagal_buka`];
	}
	const hasil: string[] = [];
	try {
		for (const tabel of TABEL_SIDIK[nama]) {
			let baris = 'tidak_ada';
			try {
				const b = db.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get() as { n?: number } | undefined;
				let maks = '';
				const kolom = db.prepare(`PRAGMA table_info(${tabel})`).all() as Array<{ name?: string }>;
				if (kolom.some((k) => k.name === 'id')) {
					const m = db.prepare(`SELECT MAX(id) AS m FROM ${tabel}`).get() as { m?: number } | undefined;
					maks = `:${m?.m ?? 0}`;
				}
				baris = `${Number(b?.n ?? 0)}${maks}`;
			} catch {
				baris = 'tidak_ada';
			}
			hasil.push(`${tabel}=${baris}`);
		}
	} finally {
		db.close();
	}
	return hasil;
}

// Satu teks gabungan -> sha256. Opsi dirData hanya untuk uji; produksi memakai
// jalurDb (yang menghormati MEMORI_DB / BUKU_DB).
export function hitungSidik(opsi: { dirData?: string } = {}): string {
	const sumber = (nama: 'pembukuan' | 'agent'): string | undefined =>
		opsi.dirData ? resolve(opsi.dirData, `${nama}.db`) : undefined;
	const teks = [
		...sidikSatuDb('pembukuan', sumber('pembukuan')),
		...sidikSatuDb('agent', sumber('agent')),
	].join('|');
	return createHash('sha256').update(teks).digest('hex');
}

export type Sidik = { sidik: string; waktu: string };

export function jalurSidik(dirTujuan?: string): string {
	return resolve(dirTujuan ?? resolve(process.cwd(), 'data', 'backup'), '.sidik.json');
}

export function bacaSidik(dirTujuan?: string): Sidik | undefined {
	const jalur = jalurSidik(dirTujuan);
	try {
		const isi = JSON.parse(readFileSync(jalur, 'utf8')) as Partial<Sidik>;
		if (typeof isi.sidik === 'string' && typeof isi.waktu === 'string') {
			return { sidik: isi.sidik, waktu: isi.waktu };
		}
	} catch {
		// Berkas tidak ada atau rusak: anggap belum pernah ada sidik.
	}
	return undefined;
}

// Tulis atomik: berkas sementara lalu rename, supaya proses yang mati di tengah
// tidak meninggalkan sidik setengah jadi.
export function tulisSidik(sidik: Sidik, dirTujuan?: string): void {
	const jalur = jalurSidik(dirTujuan);
	mkdirSync(resolve(jalur, '..'), { recursive: true });
	const sementara = `${jalur}.tmp`;
	writeFileSync(sementara, JSON.stringify(sidik, null, 2), 'utf8');
	renameSync(sementara, jalur);
}

export function hanyaJikaBerubah(): boolean {
	const nilai = process.env.BACKUP_HANYA_JIKA_BERUBAH?.trim();
	if (!nilai) return true;
	return /^(1|true|ya)$/i.test(nilai);
}

// Berapa jam sekali paket tetap dibuat walau tidak ada perubahan. Batas 1..168.
export function paksaJam(): number {
	const teks = process.env.BACKUP_PAKSA_JAM?.trim();
	if (!teks) return 24;
	const n = Number(teks);
	if (!Number.isInteger(n)) return 24;
	return Math.max(1, Math.min(168, n));
}

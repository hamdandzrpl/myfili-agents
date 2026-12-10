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

// Versi format sidik. Sidik lama (tanpa penanda `v`) dianggap tidak ada supaya
// setelah upgrade dibuat satu paket baru, bukan dianggap sama terus.
export const VERSI_SIDIK = 2;

// Batas baris per potong saat menghitung hash. Tabel besar dibaca bertahap
// (LIMIT/OFFSET) supaya seluruh isinya tidak dimuat ke memori sekaligus.
const BATAS_BARIS_HASH = 50_000;

// Hash ISI satu tabel, bukan jumlah barisnya. Dulu COUNT(*)+MAX(id) saja, jadi
// UPDATE (absensi ulang, faktur lunas, ubah_karyawan, tutup periode, `ingat`)
// tidak pernah mengubah sidik dan harinya dilewati sebagai "tidak_ada_perubahan".
// JSON per baris dipisah \n supaya batas antar-baris tidak ambigu.
// JSON.stringify tidak bisa menulis BigInt; node:sqlite bisa mengembalikan BigInt
// untuk kolom INTEGER yang besar. Diubah ke string supaya hash tidak melempar.
function keJson(b: Record<string, unknown>): string {
	return JSON.stringify(b, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
}

function hashIsiTabel(db: DatabaseSync, tabel: string): string {
	let siap: ReturnType<DatabaseSync['prepare']>;
	try {
		// ORDER BY rowid: urutan stabil walau tabel tidak punya kolom id.
		siap = db.prepare(`SELECT * FROM ${tabel} ORDER BY rowid LIMIT ? OFFSET ?`);
	} catch {
		// Tabel tanpa rowid (WITHOUT ROWID): jangan diam-diam berhenti memantau
		// perubahan. Urutan tidak dijamin, tetapi isi tetap ikut di-hash.
		try {
			siap = db.prepare(`SELECT * FROM ${tabel} LIMIT ? OFFSET ?`);
		} catch {
			return `${tabel}:tidak_ada`;
		}
	}
	const hash = createHash('sha256');
	let jumlah = 0;
	try {
		for (let offset = 0; ; offset += BATAS_BARIS_HASH) {
			const baris = siap.all(BATAS_BARIS_HASH, offset) as Array<Record<string, unknown>>;
			if (baris.length === 0) break;
			for (const b of baris) hash.update(`${keJson(b)}\n`);
			jumlah += baris.length;
			if (baris.length < BATAS_BARIS_HASH) break;
		}
	} catch {
		return `${tabel}:gagal_baca`;
	}
	return `${tabel}:${jumlah}:${hash.digest('hex')}`;
}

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
		// Tabel kosong tetap ikut: nama tabel + 0 baris, jadi tabel yang baru
		// dibuat atau dikosongkan juga mengubah sidik.
		for (const tabel of TABEL_SIDIK[nama]) hasil.push(`${nama}.${hashIsiTabel(db, tabel)}`);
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

export type Sidik = { sidik: string; waktu: string; v: number };

export function jalurSidik(dirTujuan?: string): string {
	return resolve(dirTujuan ?? resolve(process.cwd(), 'data', 'backup'), '.sidik.json');
}

export function bacaSidik(dirTujuan?: string): Sidik | undefined {
	const jalur = jalurSidik(dirTujuan);
	try {
		const isi = JSON.parse(readFileSync(jalur, 'utf8')) as Partial<Sidik>;
		// Sidik format lama (tanpa `v` atau versi berbeda) diperlakukan sebagai
		// "tidak ada sidik": setelah upgrade dibuat satu paket baru.
		if (isi.v !== VERSI_SIDIK) return undefined;
		if (typeof isi.sidik === 'string' && typeof isi.waktu === 'string') {
			return { sidik: isi.sidik, waktu: isi.waktu, v: VERSI_SIDIK };
		}
	} catch {
		// Berkas tidak ada atau rusak: anggap belum pernah ada sidik.
	}
	return undefined;
}

// Tulis atomik: berkas sementara lalu rename, supaya proses yang mati di tengah
// tidak meninggalkan sidik setengah jadi.
export function tulisSidik(sidik: Omit<Sidik, 'v'>, dirTujuan?: string): void {
	const jalur = jalurSidik(dirTujuan);
	mkdirSync(resolve(jalur, '..'), { recursive: true });
	const sementara = `${jalur}.tmp`;
	writeFileSync(sementara, JSON.stringify({ ...sidik, v: VERSI_SIDIK }, null, 2), 'utf8');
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

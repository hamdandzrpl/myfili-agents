import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Salinan konsisten tiap database tanpa menghentikan proses:
//   - VACUUM INTO dari koneksi readOnly terpisah (WAL mengizinkan pembaca
//     bersamaan dengan penulis runtime).
//   - Kalau VACUUM INTO gagal, fallback: salin .db + -wal + -shm sebagai satu
//     set, lalu buka dengan SQLite (quick_check) supaya salinannya terbukti sah.
// Sesudah disalin: quick_check + hitung baris tabel kunci. Gagal -> dilempar,
// pemanggil membatalkan paket (tidak ada berkas setengah jadi yang dipakai).

// Flue 3 menyimpan percakapan sebagai satu berkas per percakapan di dalam
// folder `data/agents/`, bukan satu `flue.db`. Folder itu sengaja TIDAK ikut
// paket backup: isinya riwayat percakapan (ratusan berkas kecil), sedangkan
// paket ini untuk MEMORI agent + pembukuan. Konsekuensinya disebut di
// `artifacts/2026-12-18-upgrade-flue3.md`: kalau disk server hilang, riwayat
// percakapan ikut hilang. Keputusan ini sudah dikonfirmasi user.
export type NamaDb = 'agent' | 'pembukuan';

export type HasilSalinan = {
	nama: NamaDb;
	jalur: string;
	ukuran: number;
	sha256: string;
	quick_check: string;
	baris: Record<string, number>;
	metode: 'vacuum' | 'copy';
};

export const TABEL_KUNCI: Record<NamaDb, string[]> = {
	agent: ['profil', 'arsip', 'outbox', 'tugas', 'job'],
	pembukuan: ['usaha', 'akun', 'jurnal', 'jurnal_baris', 'pengguna'],
};

export function daftarDb(): NamaDb[] {
	return ['agent', 'pembukuan'];
}

export function jalurDb(nama: NamaDb): string {
	if (nama === 'agent') return resolve(process.cwd(), process.env.MEMORI_DB?.trim() || 'data/agent.db');
	return resolve(process.cwd(), process.env.BUKU_DB?.trim() || 'data/pembukuan.db');
}

function sha256Berkas(jalur: string): string {
	return createHash('sha256').update(readFileSync(jalur)).digest('hex');
}

function hitungBaris(db: DatabaseSync, tabel: string[]): Record<string, number> {
	const hasil: Record<string, number> = {};
	for (const t of tabel) {
		try {
			const b = db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n?: number } | undefined;
			hasil[t] = Number(b?.n ?? 0);
		} catch {
			// Tabel tidak ada di database ini (mis. pembukuan belum pernah dibuat).
			hasil[t] = -1;
		}
	}
	return hasil;
}

function quickCheck(db: DatabaseSync): string {
	const b = db.prepare('PRAGMA quick_check').all() as Array<{ quick_check?: string }>;
	return b.map((r) => String(r.quick_check ?? '')).join('; ') || 'ok';
}

// Menyalin satu database ke `tujuan`. `sumber` hanya dipakai uji supaya data
// asli tidak tersentuh; produksi selalu memakai jalurDb().
export function salinDb(nama: NamaDb, tujuan: string, sumber?: string): HasilSalinan {
	const asli = sumber ?? jalurDb(nama);
	mkdirSync(dirname(tujuan), { recursive: true });

	if (!existsSync(asli)) throw new Error(`Database ${nama} belum ada: ${asli}`);

	let metode: 'vacuum' | 'copy' = 'vacuum';
	try {
		const baca = new DatabaseSync(asli, { readOnly: true });
		try {
			const untukSql = tujuan.replace(/\\/g, '/').replace(/'/g, "''");
			baca.exec(`VACUUM INTO '${untukSql}'`);
		} finally {
			baca.close();
		}
	} catch {
		metode = 'copy';
	}

	if (metode === 'copy' || !existsSync(tujuan)) {
		copyFileSync(asli, tujuan);
		for (const akhiran of ['-wal', '-shm']) {
			if (existsSync(asli + akhiran)) copyFileSync(asli + akhiran, tujuan + akhiran);
		}
		metode = 'copy';
	}

	const cek = new DatabaseSync(tujuan, { readOnly: true });
	let qc: string;
	let baris: Record<string, number>;
	try {
		qc = quickCheck(cek);
		baris = hitungBaris(cek, TABEL_KUNCI[nama]);
	} finally {
		cek.close();
	}

	if (qc !== 'ok') throw new Error(`Salinan ${nama} gagal quick_check: ${qc}`);

	return {
		nama,
		jalur: tujuan,
		ukuran: statSync(tujuan).size,
		sha256: sha256Berkas(tujuan),
		quick_check: qc,
		baris,
		metode,
	};
}

// Ringkasan keadaan database SEKARANG (untuk pratinjau pemulihan: "backup
// punya 140 jurnal, sekarang 12").
export function ringkasSekarang(): Record<string, Record<string, number>> {
	const hasil: Record<string, Record<string, number>> = {};
	for (const nama of daftarDb()) {
		const jalur = jalurDb(nama);
		if (!existsSync(jalur)) {
			hasil[nama] = {};
			continue;
		}
		try {
			const db = new DatabaseSync(jalur, { readOnly: true });
			try {
				hasil[nama] = hitungBaris(db, TABEL_KUNCI[nama]);
			} finally {
				db.close();
			}
		} catch {
			hasil[nama] = {};
		}
	}
	return hasil;
}

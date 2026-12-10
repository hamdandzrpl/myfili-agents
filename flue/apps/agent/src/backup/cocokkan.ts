import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { akarBackup, verifikasiPaket } from './paket.ts';
import { jalurDb } from './salinan.ts';
import { hitungSidik, TABEL_SIDIK } from './sidik.ts';

// Membandingkan isi satu paket backup dengan data server SEKARANG.
//
// Hanya membaca: paket diverifikasi + DB-nya diekstrak ke folder temp, lalu
// dihitung jumlah baris + max(id)/max(tanggal) per tabel TABEL_SIDIK. Folder
// temp dihapus di finally. Tidak menulis ke data/, tidak memanggil model, dan
// tidak mengubah status paket.
//
// Lingkup perbandingan sengaja sempit: hanya tabel data usaha (TABEL_SIDIK),
// bukan seluruh server (flue.db, outbox, arsip, job tidak ikut).

export type StatistikTabel = {
	db: 'pembukuan' | 'agent';
	tabel: string;
	jumlah: number;
	max_id: number | string | null;
	max_tanggal: string | null;
};

function statistik(db: DatabaseSync, nama: 'pembukuan' | 'agent', tabel: string): StatistikTabel {
	const hasil: StatistikTabel = { db: nama, tabel, jumlah: 0, max_id: null, max_tanggal: null };
	try {
		const b = db.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get() as { n?: number } | undefined;
		hasil.jumlah = Number(b?.n ?? 0);
	} catch {
		hasil.jumlah = -1; // tabel tidak ada di DB ini
		return hasil;
	}
	try {
		const b = db.prepare(`SELECT MAX(id) AS m FROM ${tabel}`).get() as { m?: number | string | null } | undefined;
		hasil.max_id = b?.m ?? null;
	} catch {
		// tanpa kolom id (mis. buku_aktif/pengguna)
	}
	try {
		const b = db.prepare(`SELECT MAX(tanggal) AS m FROM ${tabel}`).get() as { m?: string | null } | undefined;
		hasil.max_tanggal = b?.m ?? null;
	} catch {
		// tanpa kolom tanggal
	}
	return hasil;
}

function statistikDb(db: DatabaseSync, nama: 'pembukuan' | 'agent'): StatistikTabel[] {
	return TABEL_SIDIK[nama].map((t) => statistik(db, nama, t));
}

function statistikLive(nama: 'pembukuan' | 'agent'): StatistikTabel[] | 'tidak_ada' {
	const jalur = jalurDb(nama);
	try {
		const db = new DatabaseSync(jalur, { readOnly: true });
		try {
			return statistikDb(db, nama);
		} finally {
			db.close();
		}
	} catch {
		return 'tidak_ada';
	}
}

export type HasilCocokkan = {
	ok: boolean;
	kode?: string;
	alasan?: string;
	berkas?: string;
	dibuat?: string;
	umur_jam?: number | null;
	sidik_paket?: string | null;
	sidik_server?: string;
	sidik_sama?: boolean | null;
	per_tabel?: Array<{
		db: string;
		tabel: string;
		paket: number;
		sekarang: number;
		selisih: number;
	}>;
	terakhir?: Array<{
		db: string;
		tabel: string;
		paket_max: number | string | null;
		sekarang_max: number | string | null;
	}>;
	catatan?: string;
};

const CATATAN_LINGKUP = 'Perbandingan hanya tabel data usaha, bukan seluruh server.';

function kosongkanTemp(dir: string): void {
	rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
}

// `berkas` = nama berkas di data/backup/ (basename). `dirTujuan` hanya untuk uji.
export function cocokkanPaket(
	berkas: string,
	opsi: { dirTujuan?: string; frasa?: string; sekarang?: Date } = {},
): HasilCocokkan {
	const dir = opsi.dirTujuan ?? akarBackup();
	const jalur = resolve(dir, berkas);
	const cek = verifikasiPaket(jalur, opsi.frasa);
	if (!cek.ok || !cek.manifest || !cek.entri) {
		return { ok: false, kode: 'paket_tidak_sah', alasan: cek.alasan ?? 'Paket gagal diverifikasi.' };
	}

	const manifest = cek.manifest;
	const sidikPaket = manifest.sidik_data ?? null;

	// Ekstrak DB paket ke folder temp supaya bisa dihitung.
	const temp = resolve(tmpdir(), `abk-cocok-${process.pid}-${Math.random().toString(36).slice(2)}`);
	mkdirSync(temp, { recursive: true });

	const perTabel: NonNullable<HasilCocokkan['per_tabel']> = [];
	const terakhir: NonNullable<HasilCocokkan['terakhir']> = [];
	const adaDb: Record<'pembukuan' | 'agent', boolean> = { pembukuan: false, agent: false };

	try {
		for (const nama of ['pembukuan', 'agent'] as const) {
			const entri = cek.entri.find((e) => e.nama === `data/${nama}.db`);
			const live = statistikLive(nama);
			if (!entri) {
				if (live !== 'tidak_ada') {
					for (const s of live) {
						perTabel.push({ db: nama, tabel: s.tabel, paket: -1, sekarang: s.jumlah, selisih: 0 });
					}
				}
				continue;
			}
			adaDb[nama] = true;
			const tempDb = resolve(temp, `${nama}.db`);
			writeFileSync(tempDb, entri.data);
			const db = new DatabaseSync(tempDb, { readOnly: true });
			let statPaket: StatistikTabel[];
			try {
				statPaket = statistikDb(db, nama);
			} finally {
				db.close();
			}
			const petaLive = live === 'tidak_ada' ? undefined : new Map(live.map((s) => [s.tabel, s]));
			for (const sp of statPaket) {
				const sekarang = petaLive?.get(sp.tabel)?.jumlah ?? -1;
				perTabel.push({
					db: nama,
					tabel: sp.tabel,
					paket: sp.jumlah,
					sekarang,
					selisih: sekarang < 0 || sp.jumlah < 0 ? 0 : sekarang - sp.jumlah,
				});
				terakhir.push({
					db: nama,
					tabel: sp.tabel,
					paket_max: sp.max_id ?? sp.max_tanggal,
					sekarang_max: petaLive?.get(sp.tabel)?.max_id ?? petaLive?.get(sp.tabel)?.max_tanggal ?? null,
				});
			}
		}
	} finally {
		kosongkanTemp(temp);
	}

	if (!adaDb.pembukuan && !adaDb.agent) {
		return { ok: false, kode: 'tanpa_db', alasan: 'Paket tidak memuat database yang bisa dibandingkan.' };
	}

	const dibuat = manifest.dibuat;
	const umurJam = Number.isFinite(Date.parse(dibuat))
		? Math.round(((opsi.sekarang ?? new Date()).getTime() - Date.parse(dibuat)) / 3_600_000 * 10) / 10
		: null;

	// sidik_sama: null kalau paket tidak punya sidik_data (paket lama).
	let sidikSama: boolean | null = null;
	let sidikServer: string | undefined;
	if (sidikPaket) {
		try {
			sidikServer = hitungSidik();
			sidikSama = sidikServer === sidikPaket;
		} catch {
			// Data server tidak terbaca: jangan menebak, biarkan null.
		}
	}

	return {
		ok: true,
		berkas,
		dibuat,
		umur_jam: umurJam,
		sidik_paket: sidikPaket,
		sidik_server: sidikServer,
		sidik_sama: sidikSama,
		per_tabel: perTabel,
		terakhir,
		catatan: sidikPaket
			? CATATAN_LINGKUP
			: `${CATATAN_LINGKUP} Paket lama tanpa sidik; perbandingan hanya hitungan baris.`,
	};
}

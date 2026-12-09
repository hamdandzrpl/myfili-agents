import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buatPaket, stempel } from './paket.ts';
import { antreKeDev } from '../notifikasi.ts';

// Reset keras. Yang hilang: seluruh isi data/. auth_state/ TIDAK PERNAH disentuh.
//
// Empat lapis pengaman (artifacts/2026-12-05-rencana-backup-devtools.md §7):
//   1. Hanya nomor dev (dipasang di agent.ts + route HTTP).
//   2. Frasa literal HAPUS SEMUA DATA.
//   3. Kode sekali pakai 10 menit dari rencanaReset(), dengan pratinjau apa
//      yang akan hilang.
//   4. Backup mode lengkap WAJIB dan harus lolos verifikasi. Gagal -> batal.
// Plus batas laju 1x/24 jam (data/ctl/reset-terakhir.json).
//
// Reset TIDAK memindahkan data di proses yang sedang hidup: ia hanya menulis
// data/ctl/reset-diminta.json. Pemindahan terjadi saat boot (reset-boot.mjs),
// karena folder data/ dipegang database yang sedang terbuka.
//
// Folder lama jadi `data.sampah-<stamp>/` DI SAMPING data/, bukan
// `data/.sampah-*`: rename folder ke subdirektori dirinya sendiri ditolak OS
// (EINVAL), pelajaran yang sama dengan pemulihan. Job rawatSampah() membuang
// folder itu setelah 7 hari.

export const FRASA_RESET = 'HAPUS SEMUA DATA';
const MASA_KODE_MS = 10 * 60 * 1000;
const JEDA_RESET_MS = 24 * 60 * 60 * 1000;
const HARI_SAMPAH = 7;

export class ResetError extends Error {
	kode: string;
	constructor(kode: string, pesan: string) {
		super(pesan);
		this.name = 'ResetError';
		this.kode = kode;
	}
}

function akar(opsi?: { akar?: string }): string {
	return resolve(opsi?.akar ?? process.cwd());
}

function dirCtl(a: string): string {
	return join(a, 'data', 'ctl');
}

function bacaJson<T>(jalur: string): T | undefined {
	if (!existsSync(jalur)) return undefined;
	try {
		return JSON.parse(readFileSync(jalur, 'utf8')) as T;
	} catch {
		return undefined;
	}
}

function tulisJson(jalur: string, isi: unknown): void {
	mkdirSync(dirname(jalur), { recursive: true });
	writeFileSync(jalur, JSON.stringify(isi, null, 2), 'utf8');
}

function hitung(jalur: string, tabel: string[]): Record<string, number> {
	const hasil: Record<string, number> = {};
	if (!existsSync(jalur)) {
		for (const t of tabel) hasil[t] = -1;
		return hasil;
	}
	let db: DatabaseSync | undefined;
	try {
		db = new DatabaseSync(jalur, { readOnly: true });
		for (const t of tabel) {
			try {
				const b = db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n?: number } | undefined;
				hasil[t] = Number(b?.n ?? 0);
			} catch {
				hasil[t] = -1;
			}
		}
	} catch {
		for (const t of tabel) hasil[t] = -1;
	} finally {
		db?.close();
	}
	return hasil;
}

function ukuranPohon(dir: string): number {
	if (!existsSync(dir)) return 0;
	let total = 0;
	for (const item of readdirSync(dir, { withFileTypes: true })) {
		const penuh = join(dir, item.name);
		try {
			if (item.isDirectory()) total += ukuranPohon(penuh);
			else if (item.isFile()) total += statSync(penuh).size;
		} catch {
			// Berkas terkunci: lewati, ini hanya laporan ukuran.
		}
	}
	return total;
}

export type RingkasHilang = {
	usaha: number;
	jurnal: number;
	arsip: number;
	profil: number;
	ukuran_byte: number;
	auth_state: boolean;
};

// Apa yang akan hilang, dibaca dari folder akar (bukan env DB) supaya pratinjau
// dan uji memakai folder yang sama dengan yang akan dipindah.
export function ringkasHilang(opsi?: { akar?: string }): RingkasHilang {
	const a = akar(opsi);
	const agent = hitung(join(a, 'data', 'agent.db'), ['profil', 'arsip']);
	const buku = hitung(join(a, 'data', 'pembukuan.db'), ['usaha', 'jurnal']);
	return {
		usaha: buku.usaha ?? -1,
		jurnal: buku.jurnal ?? -1,
		arsip: agent.arsip ?? -1,
		profil: agent.profil ?? -1,
		ukuran_byte: ukuranPohon(join(a, 'data')),
		auth_state: existsSync(join(a, 'auth_state')),
	};
}

export type HasilRencanaReset = {
	ok: boolean;
	kode: string;
	kedaluwarsa: string;
	akan_hilang: RingkasHilang;
};

export function rencanaReset(jid: string, opsi?: { akar?: string }): HasilRencanaReset {
	const a = akar(opsi);
	const kode = String(randomInt(0, 1_000_000)).padStart(6, '0');
	const kedaluwarsa = new Date(Date.now() + MASA_KODE_MS).toISOString();
	const akanHilang = ringkasHilang({ akar: a });

	tulisJson(join(dirCtl(a), 'reset-konfirmasi.json'), {
		kode,
		jid,
		kedaluwarsa,
		akan_hilang: akanHilang,
		dibuat: new Date().toISOString(),
	});

	return { ok: true, kode, kedaluwarsa, akan_hilang: akanHilang };
}

export type OpsiSiapkanReset = {
	kode: string;
	jid?: string;
	frasa?: string;
	// Jalur model wajib frasa; route HTTP memakai AGENT_TOKEN + kode.
	wajibFrasa: boolean;
	oleh?: string;
	akar?: string;
	dirBackup?: string;
	dirAuth?: string;
	dirData?: string;
};

export type HasilSiapkanReset = {
	ok: boolean;
	stamp: string;
	paket: string;
	ukuran: number;
	sha256: string;
	catatan: string;
};

// Validasi gerbang -> backup lengkap + verifikasi -> tulis reset-diminta.json.
// Tidak memindahkan data. Satu langkah gagal = reset batal, tanpa penanda.
export function siapkanReset(opsi: OpsiSiapkanReset): HasilSiapkanReset {
	const a = akar(opsi);
	const ctl = dirCtl(a);

	// 1. Batas laju 1x/24 jam.
	const terakhir = bacaJson<{ waktu: string }>(join(ctl, 'reset-terakhir.json'));
	if (terakhir?.waktu) {
		const sisa = JEDA_RESET_MS - (Date.now() - Date.parse(terakhir.waktu));
		if (sisa > 0) {
			throw new ResetError(
				'batas_laju',
				`Reset hanya boleh 1x/24 jam. Coba lagi dalam ${Math.ceil(sisa / 3_600_000)} jam.`,
			);
		}
	}

	// 2. Kode sekali pakai.
	const konfirmasi = bacaJson<{ kode: string; jid: string; kedaluwarsa: string }>(
		join(ctl, 'reset-konfirmasi.json'),
	);
	if (!konfirmasi) throw new ResetError('tidak_ada_rencana', 'Belum ada rencana reset. Panggil rencana_reset dulu.');
	if (Date.parse(konfirmasi.kedaluwarsa) < Date.now()) {
		rmSync(join(ctl, 'reset-konfirmasi.json'), { force: true });
		throw new ResetError('kode_kedaluwarsa', 'Kode reset sudah kedaluwarsa. Minta rencana baru.');
	}
	if (opsi.jid && konfirmasi.jid !== opsi.jid) {
		throw new ResetError('jid_tidak_cocok', 'Rencana reset ini milik nomor lain.');
	}
	if (String(opsi.kode).trim() !== konfirmasi.kode) {
		throw new ResetError('kode_salah', 'Kode reset tidak cocok.');
	}

	// 3. Frasa literal (hanya jalur model).
	if (opsi.wajibFrasa && String(opsi.frasa ?? '').trim() !== FRASA_RESET) {
		throw new ResetError('frasa_salah', `Frasa konfirmasi harus persis "${FRASA_RESET}".`);
	}

	// 4. Backup lengkap wajib, dan paket harus lolos verifikasi. Tujuan di
	// samping data/ (default `backup/`) supaya paket selamat saat data/ pindah.
	const dirTujuan = opsi.dirBackup ?? join(a, 'backup');
	let paket;
	try {
		paket = buatPaket({
			mode: 'lengkap',
			dirTujuan,
			dirData: opsi.dirData ?? join(a, 'data'),
			dirAuth: opsi.dirAuth ?? join(a, 'auth_state'),
		});
	} catch (error) {
		throw new ResetError(
			'backup_gagal',
			`Reset dibatalkan: backup lengkap gagal (${error instanceof Error ? error.message : String(error)}).`,
		);
	}
	if (!paket.terverifikasi) {
		throw new ResetError('backup_gagal', 'Reset dibatalkan: paket backup tidak lolos verifikasi.');
	}

	// 5. Kode sekali pakai, lalu penanda reset. Penanda ditulis paling akhir.
	rmSync(join(ctl, 'reset-konfirmasi.json'), { force: true });
	const stamp = stempel();
	const oleh = opsi.oleh ?? opsi.jid ?? 'tidak_diketahui';

	tulisJson(join(ctl, 'reset-diminta.json'), {
		stamp,
		dibuat: new Date().toISOString(),
		oleh,
		paket: paket.jalur,
		sha256: paket.sha256,
		ukuran: paket.ukuran,
		ringkas_db: paket.manifest.ringkas_db,
	});
	tulisJson(join(ctl, 'reset-terakhir.json'), {
		waktu: new Date().toISOString(),
		oleh,
		paket: paket.jalur,
	});

	antreKeDev(
		`[RESET] Reset disiapkan oleh ${oleh}.\n` +
			`Backup: ${paket.jalur} (${Math.round(paket.ukuran / 1024)} KB, sha256 ${paket.sha256.slice(0, 12)}...).\n` +
			`Data lama dipindah ke data.sampah-${stamp}/ saat boot berikutnya. auth_state tidak disentuh.`,
	);

	return {
		ok: true,
		stamp,
		paket: paket.jalur,
		ukuran: paket.ukuran,
		sha256: paket.sha256,
		catatan:
			'Belum ada data yang dipindah. Restart server untuk menjalankan reset; auth_state tidak disentuh.',
	};
}

// Job rawat-sampah: buang folder data.sampah-<stamp> yang lebih tua dari 7 hari.
// Tidak pernah menyentuh data/ yang hidup.
export function rawatSampah(opsi?: { akar?: string; hari?: number }): { dihapus: string[] } {
	const a = akar(opsi);
	const hari = opsi?.hari ?? HARI_SAMPAH;
	const batas = Date.now() - hari * 24 * 60 * 60 * 1000;
	const dihapus: string[] = [];
	if (!existsSync(a)) return { dihapus };

	for (const nama of readdirSync(a)) {
		const cocok = /^data\.sampah-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(nama);
		if (!cocok) continue;
		const waktu = new Date(
			Number(cocok[1]),
			Number(cocok[2]) - 1,
			Number(cocok[3]),
			Number(cocok[4]),
			Number(cocok[5]),
			Number(cocok[6]),
		).getTime();
		if (!Number.isFinite(waktu) || waktu > batas) continue;
		try {
			rmSync(join(a, nama), { recursive: true, force: true });
			dihapus.push(nama);
		} catch {
			// Terkunci: dicoba lagi pada job berikutnya.
		}
	}
	return { dihapus };
}

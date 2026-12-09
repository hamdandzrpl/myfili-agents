import { createHash, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { ringkasSekarang } from './salinan.ts';
import {
	VERSI_PAKET,
	VERSI_SKEMA_APLIKASI,
	akarData,
	bacaZip,
	stempel,
	verifikasiPaket,
	type EntriBaca,
	type Manifest,
} from './paket.ts';
import { apakahTerenkripsi, dekripsi } from './enkripsi.ts';

// Pemulihan dua tahap:
//   rencanaPulihkan(berkas) -> validasi + pratinjau + kode 6 karakter (10 menit)
//   terapkanPulihkan(kode)  -> ekstrak ke data/restore/<stamp>/ (data TIDAK disentuh)
//   <restart>               -> pulihkan-boot.mjs menukar berkas
//
// Data sekarang tidak pernah disentuh di sini. Satu-satunya penulisan adalah
// staging dan rencana.json yang dibaca boot.

const MASA_KODE_MS = 10 * 60 * 1000;

export class PulihError extends Error {
	kode: string;
	constructor(kode: string, pesan: string) {
		super(pesan);
		this.name = 'PulihError';
		this.kode = kode;
	}
}

function jalurCtl(): string {
	return resolve(akarData(), 'ctl');
}

function jalurKonfirmasi(): string {
	return resolve(jalurCtl(), 'konfirmasi.json');
}

function jalurRestore(): string {
	return resolve(akarData(), 'restore');
}

function sha256(data: Buffer): string {
	return createHash('sha256').update(data).digest('hex');
}

// Entri ZIP boleh berisi path apa pun; hanya yang aman yang diterima. Tolak
// path absolut, drive letter, dan ".." di komponen mana pun.
export function namaEntriAman(nama: string): string | undefined {
	if (!nama || nama.includes('\0')) return undefined;
	const bersih = nama.replace(/\\/g, '/');
	if (bersih.startsWith('/')) return undefined;
	if (/^[A-Za-z]:/.test(bersih)) return undefined;
	const bagian = bersih.split('/').filter((b) => b.length > 0);
	if (bagian.length === 0) return undefined;
	if (bagian.some((b) => b === '..' || b === '.')) return undefined;
	return bagian.join('/');
}

function diDalam(akar: string, jalur: string): boolean {
	const a = resolve(akar);
	const j = resolve(jalur);
	return j === a || j.startsWith(a + sep);
}

function bacaEntriPaket(berkas: string): EntriBaca[] {
	const mentah = readFileSync(berkas);
	const isi = apakahTerenkripsi(mentah) ? dekripsi(mentah) : mentah;
	return bacaZip(isi);
}

export type PratinjauDb = { nama: string; backup: Record<string, number>; sekarang: Record<string, number> };

export type HasilRencana = {
	ok: boolean;
	kode?: string;
	kedaluwarsa?: string;
	manifest?: Manifest;
	pratinjau?: PratinjauDb[];
	alasan?: string;
};

// Validasi + pratinjau + simpan kode. Tidak menulis apa pun ke posisi data.
export function rencanaPulihkan(berkas: string, jid: string): HasilRencana {
	const jalur = resolve(process.cwd(), berkas);
	if (!existsSync(jalur)) throw new PulihError('berkas_tidak_ada', 'Paket backup tidak ditemukan.');

	const cek = verifikasiPaket(jalur);
	if (!cek.ok || !cek.manifest) {
		throw new PulihError('paket_rusak', cek.alasan ?? 'Paket gagal verifikasi.');
	}
	const manifest = cek.manifest;

	if (manifest.versi_paket !== VERSI_PAKET) {
		throw new PulihError('versi_paket', `Versi paket ${manifest.versi_paket} tidak dikenal.`);
	}
	const skemaPaket = Number(manifest.skema?.pembukuan ?? 0);
	if (skemaPaket > VERSI_SKEMA_APLIKASI) {
		throw new PulihError(
			'skema_masa_depan',
			`Paket dibuat aplikasi versi lebih baru (skema ${skemaPaket} > ${VERSI_SKEMA_APLIKASI}). Perbarui aplikasi dulu.`,
		);
	}

	const sekarang = ringkasSekarang();
	const pratinjau: PratinjauDb[] = Object.entries(manifest.ringkas_db).map(([nama, isi]) => ({
		nama,
		backup: isi,
		sekarang: sekarang[nama] ?? {},
	}));

	const sidik = sha256(readFileSync(jalur));
	const kode = String(randomInt(0, 1_000_000)).padStart(6, '0');
	const kedaluwarsa = new Date(Date.now() + MASA_KODE_MS).toISOString();

	mkdirSync(jalurCtl(), { recursive: true });
	writeFileSync(
		jalurKonfirmasi(),
		JSON.stringify({ kode, jid, paket: jalur, sidik, kedaluwarsa }, null, 2),
		'utf8',
	);

	return { ok: true, kode, kedaluwarsa, manifest, pratinjau };
}

// Nama di paket memakai awalan data/ (mis. data/agent.db). Staging memakai
// susunan yang sama dengan folder data/: agent.db, masuk/, ekspor/, ditambah
// auth_state/ di akar. Dengan begitu pulihkan-boot cukup menyalin isi staging.
export function namaStaging(nama: string): string | undefined {
	const bersih = namaEntriAman(nama);
	if (!bersih) return undefined;
	if (bersih === 'manifest.json') return undefined;
	if (bersih.startsWith('data/')) return bersih.slice('data/'.length);
	return bersih;
}

export type HasilTerapkan = {
	ok: boolean;
	stamp?: string;
	direktori?: string;
	alasan?: string;
};

// Wajib kode yang cocok, belum kedaluwarsa, dan milik JID yang sama.
// Ekstrak ke data/restore/<stamp>/ + rencana.json. Tidak menyentuh data asli.
export function terapkanPulihkan(kode: string, jid: string): HasilTerapkan {
	const konfirmasi = jalurKonfirmasi();
	if (!existsSync(konfirmasi)) throw new PulihError('tidak_ada_rencana', 'Belum ada rencana pemulihan.');
	const rencana = JSON.parse(readFileSync(konfirmasi, 'utf8')) as {
		kode: string;
		jid: string;
		paket: string;
		sidik: string;
		kedaluwarsa: string;
	};

	if (Date.parse(rencana.kedaluwarsa) < Date.now()) {
		rmSync(konfirmasi, { force: true });
		throw new PulihError('kode_kedaluwarsa', 'Kode pemulihan sudah kedaluwarsa. Minta rencana baru.');
	}
	if (rencana.jid !== jid) throw new PulihError('jid_tidak_cocok', 'Rencana ini milik nomor lain.');
	if (String(kode).trim() !== rencana.kode) throw new PulihError('kode_salah', 'Kode pemulihan tidak cocok.');

	if (!existsSync(rencana.paket)) throw new PulihError('berkas_tidak_ada', 'Paket backup sudah tidak ada.');
	if (sha256(readFileSync(rencana.paket)) !== rencana.sidik) {
		throw new PulihError('paket_berubah', 'Berkas paket berubah sejak rencana dibuat.');
	}

	// Kode sekali pakai: dihapus sebelum ekstraksi supaya tidak bisa diulang.
	rmSync(konfirmasi, { force: true });

	const entri = bacaEntriPaket(rencana.paket);
	const manifestEntri = entri.find((e) => e.nama === 'manifest.json');
	if (!manifestEntri) throw new PulihError('paket_rusak', 'manifest.json hilang.');
	const manifest = JSON.parse(manifestEntri.data.toString('utf8')) as Manifest;

	const stamp = stempel();
	const dir = resolve(jalurRestore(), stamp);
	if (!diDalam(jalurRestore(), dir)) throw new PulihError('path_tidak_aman', 'Folder staging di luar data/restore.');
	rmSync(dir, { recursive: true, force: true });
	mkdirSync(dir, { recursive: true });

	try {
		for (const e of entri) {
			if (e.nama === 'manifest.json') continue;
			const aman = namaStaging(e.nama);
			if (!aman) throw new PulihError('entri_tidak_aman', `Nama entri ditolak: ${e.nama}`);
			const target = resolve(dir, aman);
			if (!diDalam(dir, target)) throw new PulihError('entri_tidak_aman', `Entri keluar staging: ${e.nama}`);
			mkdirSync(dirname(target), { recursive: true });
			writeFileSync(target, e.data);
		}

		writeFileSync(
			resolve(dir, 'rencana.json'),
			JSON.stringify(
				{
					stamp,
					dibuat: new Date().toISOString(),
					dengan_auth: manifest.dengan_auth,
					mode: manifest.mode,
					berkas: manifest.berkas.map((b) => b.nama),
				},
				null,
				2,
			),
			'utf8',
		);

		// Penanda yang dibaca pulihkan-boot.mjs. Ditulis paling akhir: boot
		// hanya menukar data kalau seluruh staging sudah lengkap.
		mkdirSync(jalurRestore(), { recursive: true });
		writeFileSync(
			resolve(jalurRestore(), 'rencana.json'),
			JSON.stringify({ stamp, mode: manifest.mode, dengan_auth: manifest.dengan_auth }, null, 2),
			'utf8',
		);
	} catch (error) {
		rmSync(resolve(jalurRestore(), 'rencana.json'), { force: true });
		rmSync(dir, { recursive: true, force: true });
		throw error;
	}

	return { ok: true, stamp, direktori: `data/restore/${stamp}` };
}

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, relative, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { inflateRawSync } from 'node:zlib';
import { buatZip, namaEntriZip, type EntriZip } from '../buku/ekspor/zip.ts';
import { apakahTerenkripsi, dekripsi, enkripsi } from './enkripsi.ts';
import { hitungSidik } from './sidik.ts';
import { NAMA_BERKAS_RINGKASAN, buangArsip, ringkasTabelMemori, susunRingkasanMemori } from './memori.ts';
import { daftarDb, jalurDb, salinDb, type NamaDb } from './salinan.ts';

// Paket backup: manifest + kumpulan berkas -> ZIP -> verifikasi ulang.
//
// Empat mode (artifacts/2026-12-05-rencana-backup-devtools.md §4):
//   memori  -> satu .abk terenkripsi berisi agent.db + memori-ringkasan.txt.
//              Mode utama sejak Sheets memegang pembukuan: pembukuan tidak ikut
//              (sudah ada di spreadsheet), flue.db tidak ikut (bisa dibangun
//              ulang), arsip chat tidak ikut (bukan ingatan). Yang tersisa hanya
//              tabel ingatan: profil, tugas, permintaan, pengaturan.
//   ringkas -> satu .abk (ZIP) terenkripsi, 3 DB (jalur lama, masih sah)
//   lengkap -> .abk terenkripsi + auth_state/, WAJIB BACKUP_PASSPHRASE
//   folder  -> direktori berisi berkas terpisah, TANPA enkripsi, tanpa auth
//   media   -> tambahan pada mode mana pun: data/masuk + data/ekspor
//
// Urutan yang tidak boleh dibalik: tulis -> verifikasi -> baru dianggap sah.
// Pemanggil (jadwal) baru menghapus paket lama setelah fungsi ini
// mengembalikan `terverifikasi: true`.

export const VERSI_PAKET = 1;
export const AKHIRAN_PAKET = '.abk';
// Versi skema pembukuan aplikasi. Satu tempat, dipakai paket dan pemulihan.
export const VERSI_SKEMA_APLIKASI = 6;

// Ukuran untuk dibaca manusia: di bawah 1 MB tampil KB supaya paket kecil tidak
// muncul sebagai "0.0 MB".
export function ukuranTeks(byte: number): string {
	if (byte < 1024 * 1024) return `${Math.round(byte / 1024)} KB`;
	return `${(byte / 1024 / 1024).toFixed(1)} MB`;
}

export type ModePaket = 'memori' | 'ringkas' | 'lengkap' | 'folder';

export type BerkasManifest = { nama: string; ukuran: number; sha256: string };

export type Manifest = {
	versi_paket: number;
	dibuat: string;
	mode: ModePaket;
	dengan_auth: boolean;
	dengan_media: boolean;
	app: { nama: string; versi: string };
	skema: Record<string, number>;
	berkas: BerkasManifest[];
	ringkas_db: Record<string, Record<string, number>>;
	// Sidik isi tabel data usaha saat paket dibuat (lihat sidik.ts). Opsional
	// supaya paket lama tanpa field ini tetap sah ("tanpa sidik").
	sidik_data?: string;
	catatan: string;
};

export type HasilPaket = {
	ok: boolean;
	mode: ModePaket;
	jalur: string;
	ukuran: number;
	sha256: string;
	terverifikasi: boolean;
	manifest: Manifest;
};

export class PaketError extends Error {
	kode: string;
	constructor(kode: string, pesan: string) {
		super(pesan);
		this.name = 'PaketError';
		this.kode = kode;
	}
}

export function stempel(d = new Date()): string {
	const bagian = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Asia/Jakarta',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
		hourCycle: 'h23',
	}).formatToParts(d);
	const p: Record<string, string> = {};
	for (const x of bagian) p[x.type] = x.value;
	return `${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}`;
}

// Nama paket hanya sampai DETIK. Kalau dua paket dibuat dalam detik yang sama
// (mis. backup manual tepat sesudah backup terjadwal), nama keduanya sama dan
// berkas pertama akan TERTIMPA — padahal catatan pengiriman menyimpan nama,
// jadi paket yang tertimpa bisa dianggap sudah terkirim. `POLA_PAKET` sudah
// mengenal akhiran `-2`, `-3`, dst., jadi di sini cukup mencari nama bebas.
function jalurUnik(jalur: string): string {
	if (!existsSync(jalur)) return jalur;
	const dir = dirname(jalur);
	const nama = basename(jalur);
	const m = /^(backup-(?:memori|ringkas|lengkap|folder)-\d{8}-\d{6})(?:-\d+)?(\.abk|\.rusak)?$/.exec(nama);
	if (!m) return jalur;
	const akhiran = m[2] ?? '';
	for (let i = 2; i < 1000; i += 1) {
		const calon = resolve(dir, `${m[1]}-${i}${akhiran}`);
		if (!existsSync(calon)) return calon;
	}
	return jalur;
}

export function akarBackup(): string {
	return resolve(process.cwd(), 'data', 'backup');
}

export function akarData(): string {
	return resolve(process.cwd(), 'data');
}

// ---------------------------------------------------------------------------
// Baca ZIP (hanya bentuk yang ditulis buatZip: deflate, tanpa ZIP64)
// ---------------------------------------------------------------------------

export type EntriBaca = { nama: string; data: Buffer };

export function bacaZip(data: Buffer): EntriBaca[] {
	let eocd = -1;
	const batasBawah = Math.max(0, data.length - 22 - 65535);
	for (let i = data.length - 22; i >= batasBawah; i -= 1) {
		if (data.readUInt32LE(i) === 0x06054b50) {
			eocd = i;
			break;
		}
	}
	if (eocd < 0) throw new PaketError('zip_rusak', 'ZIP tidak punya direktori pusat.');

	const jumlah = data.readUInt16LE(eocd + 10);
	let pos = data.readUInt32LE(eocd + 16);
	const hasil: EntriBaca[] = [];

	for (let i = 0; i < jumlah; i += 1) {
		if (pos + 46 > data.length || data.readUInt32LE(pos) !== 0x02014b50) {
			throw new PaketError('zip_rusak', 'Entri direktori ZIP rusak.');
		}
		const metode = data.readUInt16LE(pos + 10);
		const ukuranTerkompresi = data.readUInt32LE(pos + 20);
		const panjangNama = data.readUInt16LE(pos + 28);
		const panjangExtra = data.readUInt16LE(pos + 30);
		const panjangKomentar = data.readUInt16LE(pos + 32);
		const offsetLokal = data.readUInt32LE(pos + 42);
		const nama = data.subarray(pos + 46, pos + 46 + panjangNama).toString('utf8');

		if (offsetLokal + 30 > data.length || data.readUInt32LE(offsetLokal) !== 0x04034b50) {
			throw new PaketError('zip_rusak', `Header lokal ${nama} rusak.`);
		}
		const lokalNama = data.readUInt16LE(offsetLokal + 26);
		const lokalExtra = data.readUInt16LE(offsetLokal + 28);
		const mulai = offsetLokal + 30 + lokalNama + lokalExtra;
		const mentah = data.subarray(mulai, mulai + ukuranTerkompresi);
		if (metode === 0) hasil.push({ nama, data: Buffer.from(mentah) });
		else if (metode === 8) hasil.push({ nama, data: inflateRawSync(mentah) });
		else throw new PaketError('zip_rusak', `Metode kompresi ${metode} tidak didukung.`);

		pos += 46 + panjangNama + panjangExtra + panjangKomentar;
	}

	return hasil;
}

// ---------------------------------------------------------------------------
// Kumpulkan berkas
// ---------------------------------------------------------------------------

function sha256(data: Buffer): string {
	return createHash('sha256').update(data).digest('hex');
}

// Nama di dalam paket selalu lewat namaEntriZip (spasi -> '-', '..' -> '_'),
// supaya manifest dan isi ZIP memakai nama yang sama persis. `sumber` tetap
// jalur asli di disk.
type BerkasSumber = { nama: string; sumber: string };

function daftarBerkas(akar: string, awalan: string): BerkasSumber[] {
	if (!existsSync(akar)) return [];
	const hasil: BerkasSumber[] = [];
	const jelajah = (dir: string) => {
		for (const item of readdirSync(dir, { withFileTypes: true })) {
			const penuh = resolve(dir, item.name);
			if (item.isDirectory()) jelajah(penuh);
			else if (item.isFile()) {
				hasil.push({
					nama: namaEntriZip(awalan + relative(akar, penuh).split(sep).join('/')),
					sumber: penuh,
				});
			}
		}
	};
	jelajah(akar);
	return hasil;
}

// ---------------------------------------------------------------------------
// Buat paket
// ---------------------------------------------------------------------------

export type OpsiPaket = {
	mode?: ModePaket;
	media?: boolean;
	// Uji: arahkan ke folder sementara supaya data asli tidak tersentuh.
	dirData?: string;
	dirAuth?: string;
	dirTujuan?: string;
};

export function buatPaket(opsi: OpsiPaket = {}): HasilPaket {
	const mode: ModePaket = opsi.mode ?? 'ringkas';
	const media = Boolean(opsi.media);
	// dirData hanya untuk uji; tanpa itu, database dibaca dari jalur aslinya
	// (jalurDb menghormati MEMORI_DB/BUKU_DB), dan folder media dari data/.
	const dirData = opsi.dirData;
	const dirAuth = opsi.dirAuth ?? resolve(process.cwd(), 'auth_state');
	const dirTujuan = opsi.dirTujuan ?? akarBackup();
	const dirMedia = dirData ?? akarData();
	const dasar = `backup-${mode}-${stempel()}`;

	mkdirSync(dirTujuan, { recursive: true });

	// Folder kerja di dalam tujuan; dihapus setelah selesai. Sisa .tmp-* tidak
	// pernah dihitung retensi, jadi proses yang mati di tengah tidak merusak.
	const kerja = resolve(dirTujuan, `.tmp-${dasar}`);
	rmSync(kerja, { recursive: true, force: true });
	mkdirSync(kerja, { recursive: true });

	try {
		const entri: EntriZip[] = [];
		const ringkasDb: Record<string, Record<string, number>> = {};

		// Mode `memori` hanya membawa agent.db. Pembukuan sudah tercermin di
		// Google Sheets, flue.db bisa dibangun ulang runtime, dan arsip chat
		// sengaja tidak ikut (lihat src/backup/memori.ts).
		const daftarNama = mode === 'memori' ? (['agent'] as const) : daftarDb();

		for (const nama of daftarNama) {
			// Tanpa dirData eksplisit (produksi), pakai jalur yang sama dengan
			// modul aslinya, termasuk MEMORI_DB / BUKU_DB. Uji bisa menunjuk
			// folder sendiri lewat dirData.
			const sumber = opsi.dirData ? resolve(dirData, `${nama}.db`) : jalurDb(nama);
			if (!existsSync(sumber)) continue;
			const hasil = salinDb(nama, resolve(kerja, `data/${nama}.db`), sumber);

			// Mode memori: riwayat chat dibuang dari SALINAN (bukan dari DB
			// asli), lalu berkas di-VACUUM supaya benar-benar mengecil. Yang
			// tersisa hanya tabel ingatan: profil, tugas, permintaan, pengaturan.
			if (mode === 'memori' && nama === 'agent') {
				buangArsip(hasil.jalur);
				ringkasDb.agent = ringkasTabelMemori(hasil.jalur);
			} else {
				ringkasDb[nama] = hasil.baris;
			}

			// Dibaca SETELAH pembersihan arsip, jadi isi ZIP sama dengan
			// ringkasan yang dibuat di bawah.
			entri.push({ nama: `data/${nama}.db`, data: readFileSync(hasil.jalur) });
		}

		// Berkas teks yang bisa dibaca tanpa alat apa pun. Dibuat dari salinan
		// agent.db yang barusan dibersihkan, jadi isinya pasti sama dengan
		// database yang ikut di paket.
		if (mode === 'memori') {
			const salinanAgent = resolve(kerja, 'data/agent.db');
			if (existsSync(salinanAgent)) {
				entri.push({
					nama: NAMA_BERKAS_RINGKASAN,
					data: Buffer.from(susunRingkasanMemori(salinanAgent), 'utf8'),
				});
			}
		}
		if (entri.length === 0) throw new PaketError('tidak_ada_data', 'Tidak ada database untuk dibackup.');

		// Penanda Google Sheets ikut dibawa. Tanpa berkas ini, setelah memulihkan
		// paket bot lupa spreadsheet mana milik buku mana, lalu membuat spreadsheet
		// BARU — Drive jadi punya dua salinan dan pemilik kembali bingung mana yang
		// terbaru. Isinya hanya ID/URL/sidik, bukan data usaha. Boleh tidak ada
		// (fitur sheets belum dipakai).
		{
			const penanda = resolve(dirData ?? akarData(), 'sheets.json');
			if (existsSync(penanda)) {
				entri.push({ nama: 'data/sheets.json', data: readFileSync(penanda) });
			}
		}

		// Sidik isi data usaha dihitung dari SALINAN yang barusan dibentuk
		// (bukan dari DB live), supaya sidik benar-benar mewakili isi paket.
		// Gagal menghitung tidak boleh menggagalkan paket: pakai undefined.
		let sidikData: string | undefined;
		try {
			sidikData = hitungSidik({ dirData: resolve(kerja, 'data') });
		} catch {
			sidikData = undefined;
		}

		if (mode === 'lengkap') {
			for (const b of daftarBerkas(dirAuth, 'auth_state/')) {
				entri.push({ nama: b.nama, data: readFileSync(b.sumber) });
			}
		}

		if (media) {
			for (const b of daftarBerkas(resolve(dirMedia, 'masuk'), 'data/masuk/')) {
				entri.push({ nama: b.nama, data: readFileSync(b.sumber) });
			}
			for (const b of daftarBerkas(resolve(dirMedia, 'ekspor'), 'data/ekspor/')) {
				entri.push({ nama: b.nama, data: readFileSync(b.sumber) });
			}
		}

		const manifest: Manifest = {
			versi_paket: VERSI_PAKET,
			dibuat: new Date().toISOString(),
			mode,
			dengan_auth: mode === 'lengkap',
			dengan_media: media,
			app: { nama: 'agent-flue', versi: '0.1.0' },
			skema: { agent: 0, pembukuan: VERSI_SKEMA_APLIKASI, flue: 0 },
			berkas: entri.map((e) => ({ nama: e.nama, ukuran: e.data.length, sha256: sha256(e.data) })),
			ringkas_db: ringkasDb,
			...(sidikData ? { sidik_data: sidikData } : {}),
			catatan: [
				'tanpa .env',
				...(media ? [] : ['tanpa data/masuk', 'tanpa data/ekspor']),
				...(mode === 'lengkap' ? [] : ['tanpa auth_state']),
				...(mode === 'memori' ? ['hanya memori agent', 'tanpa arsip chat', 'tanpa pembukuan (ada di Sheets)'] : []),
			].join(', '),
		};

		const manifestData = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
		entri.unshift({ nama: 'manifest.json', data: manifestData });

		// buatZip dibatasi 500 entri. Tanpa pemeriksaan ini, paket media
		// dengan banyak berkas gagal dengan pesan ZIP yang membingungkan.
		if (entri.length > 500) {
			throw new PaketError(
				'terlalu_banyak_berkas',
				`Paket berisi ${entri.length} berkas, batas 500. Matikan media atau kurangi isi data/masuk dan data/ekspor.`,
			);
		}

		let jalur: string;
		if (mode === 'folder') {
			// Berkas terpisah: bisa dibuka SQLite viewer tanpa alat apa pun.
			jalur = jalurUnik(resolve(dirTujuan, dasar));
			rmSync(jalur, { recursive: true, force: true });
			mkdirSync(jalur, { recursive: true });
			for (const e of entri) {
				const target = resolve(jalur, e.nama.replace(/^data\//, ''));
				mkdirSync(dirname(target), { recursive: true });
				writeFileSync(target, e.data);
			}
		} else {
			if (mode === 'lengkap' && !process.env.BACKUP_PASSPHRASE?.trim()) {
				throw new PaketError(
					'butuh_passphrase',
					'Mode lengkap memuat kredensial WhatsApp dan wajib BACKUP_PASSPHRASE. Paket dibatalkan.',
				);
			}
			jalur = jalurUnik(resolve(dirTujuan, `${dasar}${AKHIRAN_PAKET}`));
			writeFileSync(jalur, enkripsi(buatZip(entri)));
		}

		// Verifikasi ulang dari berkas yang benar-benar ditulis.
		const cek = mode === 'folder' ? verifikasiFolder(jalur) : verifikasiPaket(jalur);
		if (!cek.ok) {
			rmSync(jalur, { recursive: true, force: true });
			throw new PaketError('verifikasi_gagal', cek.alasan ?? 'Paket gagal verifikasi.');
		}

		return {
			ok: true,
			mode,
			jalur,
			ukuran: mode === 'folder' ? 0 : statSync(jalur).size,
			sha256: mode === 'folder' ? '' : sha256(readFileSync(jalur)),
			terverifikasi: true,
			manifest,
		};
	} finally {
		rmSync(kerja, { recursive: true, force: true });
	}
}

// ---------------------------------------------------------------------------
// Verifikasi
// ---------------------------------------------------------------------------

export type HasilVerifikasi = { ok: boolean; alasan?: string; manifest?: Manifest; entri?: EntriBaca };

// Ambil manifest saja tanpa memeriksa sha256 seluruh isi (lebih murah dari
// verifikasiPaket). Dipakai jalur kirim untuk membaca `sidik_data`. Gagal
// membuka/dekripsi -> undefined; pemanggil tetap mengirim tanpa label.
export function bacaManifest(jalur: string, frasa?: string): Manifest | undefined {
	try {
		const mentah = readFileSync(jalur);
		const isi = apakahTerenkripsi(mentah) ? dekripsi(mentah, frasa) : mentah;
		const m = bacaZip(isi).find((e) => e.nama === 'manifest.json');
		return m ? (JSON.parse(m.data.toString('utf8')) as Manifest) : undefined;
	} catch {
		return undefined;
	}
}

export function verifikasiPaket(jalur: string, frasa?: string): HasilVerifikasi {
	try {
		const mentah = readFileSync(jalur);
		const isi = apakahTerenkripsi(mentah) ? dekripsi(mentah, frasa) : mentah;
		return periksaEntri(bacaZip(isi));
	} catch (error) {
		return { ok: false, alasan: error instanceof Error ? error.message : String(error) };
	}
}

function verifikasiFolder(jalur: string): HasilVerifikasi {
	try {
		const manifestData = readFileSync(resolve(jalur, 'manifest.json'));
		const entri: EntriBaca[] = [{ nama: 'manifest.json', data: manifestData }];
		const manifest = JSON.parse(manifestData.toString('utf8')) as Manifest;
		for (const b of manifest.berkas) {
			entri.push({ nama: b.nama, data: readFileSync(resolve(jalur, b.nama.replace(/^data\//, ''))) });
		}
		return periksaEntri(entri);
	} catch (error) {
		return { ok: false, alasan: error instanceof Error ? error.message : String(error) };
	}
}

function periksaEntri(entri: EntriBaca[]): HasilVerifikasi {
	const m = entri.find((e) => e.nama === 'manifest.json');
	if (!m) return { ok: false, alasan: 'manifest.json tidak ada di paket.' };

	let manifest: Manifest;
	try {
		manifest = JSON.parse(m.data.toString('utf8')) as Manifest;
	} catch {
		return { ok: false, alasan: 'manifest.json bukan JSON yang sah.' };
	}
	if (manifest.versi_paket !== VERSI_PAKET) {
		return { ok: false, alasan: `versi_paket ${manifest.versi_paket} tidak dikenal.` };
	}

	const peta = new Map(entri.map((e) => [e.nama, e.data]));
	// Entri yang tidak tercatat di manifest ditolak: paket sah hanya berisi
	// berkas yang manifest-nya ikut ditandatangani sha256.
	const tercatat = new Set(manifest.berkas.map((b) => b.nama));
	for (const e of entri) {
		if (e.nama === 'manifest.json') continue;
		if (!tercatat.has(e.nama)) return { ok: false, alasan: `Entri ${e.nama} tidak tercatat di manifest.` };
	}

	for (const b of manifest.berkas) {
		const data = peta.get(b.nama);
		if (!data) return { ok: false, alasan: `Berkas ${b.nama} tidak ada di paket.` };
		if (data.length !== b.ukuran) {
			return { ok: false, alasan: `Ukuran ${b.nama} tidak cocok (${data.length} vs ${b.ukuran}).` };
		}
		if (sha256(data) !== b.sha256) return { ok: false, alasan: `sha256 ${b.nama} tidak cocok.` };
	}

	for (const b of manifest.berkas) {
		if (!b.nama.endsWith('.db')) continue;
		const sementara = resolve(tmpdir(), `abk-cek-${process.pid}-${Math.random().toString(36).slice(2)}.db`);
		try {
			writeFileSync(sementara, peta.get(b.nama)!);
			const db = new DatabaseSync(sementara, { readOnly: true });
			try {
				const qc = db.prepare('PRAGMA quick_check').all() as Array<{ quick_check?: string }>;
				const teks = qc.map((r) => String(r.quick_check ?? '')).join('; ');
				if (teks && teks !== 'ok') return { ok: false, alasan: `quick_check ${b.nama}: ${teks}` };
			} finally {
				db.close();
			}
		} catch (error) {
			return { ok: false, alasan: `Gagal membuka ${b.nama}: ${error instanceof Error ? error.message : error}` };
		} finally {
			for (const akhiran of ['', '-wal', '-shm']) rmSync(sementara + akhiran, { force: true });
		}
	}

	return { ok: true, manifest, entri };
}

// ---------------------------------------------------------------------------
// Daftar paket lokal + retensi
// ---------------------------------------------------------------------------

export type PaketLokal = {
	jalur: string;
	nama: string;
	mode: ModePaket;
	ukuran: number;
	waktu: string;
	rusak: boolean;
};

// Nama paket hasil buatPaket, ditambah akhiran `-2`, `-3`, ... untuk paket
// yang diterima dari WhatsApp dengan nama yang sudah ada di server. Akhiran
// itu tidak mengubah mode maupun stempel waktu.
const POLA_PAKET = /^backup-(memori|ringkas|lengkap|folder)-(\d{8}-\d{6})(-\d+)?(\.abk|\.rusak)?$/;

export function daftarPaket(dir = akarBackup()): PaketLokal[] {
	if (!existsSync(dir)) return [];
	const hasil: PaketLokal[] = [];
	for (const nama of readdirSync(dir)) {
		if (nama.startsWith('.tmp-')) continue;
		const cocok = POLA_PAKET.exec(nama);
		if (!cocok) continue;
		let ukuran = 0;
		try {
			const info = statSync(resolve(dir, nama));
			ukuran = info.isDirectory() ? 0 : info.size;
		} catch {
			continue;
		}
		hasil.push({
			jalur: resolve(dir, nama),
			nama,
			mode: cocok[1] as ModePaket,
			ukuran,
			waktu: cocok[2]!,
			rusak: nama.endsWith('.rusak'),
		});
	}
	return hasil.sort((a, b) => (a.waktu < b.waktu ? 1 : -1));
}

// Buang paket lama sesuai retensi. Paket rusak tidak dihitung; `terbaru`
// (hasil buatPaket) tidak pernah dihapus walau retensinya 0.
// `janganHapus` berisi NAMA berkas yang tidak boleh dihapus (mis. paket yang
// belum terkirim). Dikirim pemanggil supaya modul ini tetap murni dan tidak
// mengimpor memori.ts.
export function rawatPaket(opsi: {
	dir?: string;
	retensi?: Partial<Record<ModePaket, number>>;
	terbaru?: string;
	janganHapus?: string[];
}): { dihapus: string[] } {
	const dir = opsi.dir ?? akarBackup();
	const batas = opsi.retensi ?? { memori: 8, ringkas: 24, lengkap: 4, folder: 3 };
	const lindungi = new Set(opsi.janganHapus ?? []);
	const dihapus: string[] = [];

	for (const mode of ['memori', 'ringkas', 'lengkap', 'folder'] as ModePaket[]) {
		const daftar = daftarPaket(dir).filter((p) => p.mode === mode && !p.rusak);
		for (const p of daftar.slice(batas[mode] ?? 0)) {
			if (opsi.terbaru && resolve(opsi.terbaru) === p.jalur) continue;
			if (lindungi.has(p.nama)) continue;
			try {
				rmSync(p.jalur, { recursive: true, force: true });
				dihapus.push(p.nama);
			} catch {
				// Berkas terkunci: dicoba lagi pada job rawat berikutnya.
			}
		}
	}

	// Folder kerja `.tmp-*` sisa proses yang mati di tengah backup. Tidak pernah
	// dihitung retensi (daftarPaket melewatinya), jadi tanpa ini mereka menumpuk
	// selamanya. Hanya yang lebih tua dari 1 jam: yang baru mungkin masih dipakai
	// job backup yang sedang berjalan.
	const batasUmur = Date.now() - 60 * 60 * 1000;
	for (const nama of readdirSync(dir)) {
		if (!nama.startsWith('.tmp-')) continue;
		const jalur = resolve(dir, nama);
		try {
			if (statSync(jalur).mtimeMs > batasUmur) continue;
			rmSync(jalur, { recursive: true, force: true });
			dihapus.push(nama);
		} catch {
			// Berkas terkunci: dicoba lagi pada job rawat berikutnya.
		}
	}

	return { dihapus };
}

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, relative, resolve, sep } from 'node:path';
import { BukuError } from './db.ts';

// Berkas keluar: satu tempat untuk menulis hasil ekspor dan memeriksa berkas
// yang akan dikirim lewat WhatsApp. Aturan path dipegang di sini, bukan di
// tool atau channel:
//   1. Berkas wajib di bawah data/ (state aplikasi, ikut backup).
//   2. Nama berkas tidak boleh mengandung karakter path; hanya [A-Za-z0-9._-].
//   3. Symlink yang keluar dari data/ ditolak (realpath diperiksa).
//   4. Database dan folder backup tidak boleh dikirim lewat WhatsApp.
//   5. Batas ukuran: dokumen 20 MB, gambar 5 MB.

export const BATAS_DOKUMEN = 20 * 1024 * 1024;
export const BATAS_GAMBAR = 5 * 1024 * 1024;

const EKSTENSI_DOKUMEN = new Set(['.xlsx', '.pdf', '.csv', '.zip']);
const EKSTENSI_GAMBAR = new Set(['.png', '.jpg', '.jpeg']);

export type JenisBerkas = 'dokumen' | 'gambar';

export function akarData(): string {
	return resolve(process.cwd(), 'data');
}

export function akarEkspor(): string {
	return resolve(akarData(), 'ekspor');
}

function diDalam(akar: string, jalur: string): boolean {
	const a = resolve(akar);
	const j = resolve(jalur);
	return j === a || j.startsWith(a + sep);
}

function gagal(kode: string, pesan: string, rincian?: Record<string, unknown>): never {
	throw new BukuError(kode, pesan, rincian);
}

// Nama berkas yang aman untuk filesystem, WhatsApp, dan entri ZIP.
export function namaBerkasAman(nama: string): string {
	const dasar = basename(String(nama)).replace(/[^A-Za-z0-9._-]+/g, '-');
	if (!dasar || dasar.startsWith('.') || dasar.length > 120 || dasar.includes('..')) {
		gagal('nama_berkas_tidak_valid', `Nama berkas "${nama}" tidak aman.`);
	}
	if (!extname(dasar)) gagal('nama_berkas_tidak_valid', 'Nama berkas harus punya ekstensi.');
	return dasar;
}

export type HasilTulis = {
	berkas: string;
	relatif: string;
	nama: string;
	ukuran: number;
	sha256: string;
};

// Menulis hasil ekspor di data/ekspor/<usahaId>/<nama>. Path dibuat kode,
// bukan dari model; nama tetap disanitasi sebagai pertahanan tambahan.
export function tulisEkspor(usahaId: number, nama: string, data: Buffer): HasilTulis {
	const bersih = namaBerkasAman(nama);
	const dir = resolve(akarEkspor(), String(Math.trunc(usahaId)));
	if (!diDalam(akarData(), dir)) {
		gagal('path_tidak_aman', 'Folder ekspor di luar data/.');
	}
	mkdirSync(dir, { recursive: true });
	const jalur = resolve(dir, bersih);
	if (!diDalam(dir, jalur)) {
		gagal('path_tidak_aman', 'Berkas ekspor di luar folder usaha.');
	}
	writeFileSync(jalur, data);
	const relatif = relative(process.cwd(), jalur).split(sep).join('/');
	return {
		berkas: jalur,
		relatif,
		nama: bersih,
		ukuran: data.length,
		sha256: createHash('sha256').update(data).digest('hex'),
	};
}

export type HasilPeriksaBerkas = {
	mutlak: string;
	relatif: string;
	nama: string;
	ukuran: number;
	mime: string;
};

const MIME: Record<string, string> = {
	'.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
	'.pdf': 'application/pdf',
	'.csv': 'text/csv',
	'.zip': 'application/zip',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
};

// Diperiksa dua kali: saat berkas dimasukkan ke antrean (tool) dan saat
// benar-benar dikirim (channel). Kalau salah satu jalur lupa memeriksa, jalur
// lain tetap menolak.
export function periksaBerkasKeluar(berkas: string | null | undefined, jenis: JenisBerkas): HasilPeriksaBerkas {
	if (!berkas || !berkas.trim()) gagal('berkas_kosong', 'Berkas keluar tidak disebutkan.');
	if (berkas.includes('\0')) gagal('path_tidak_aman', 'Path berkas mengandung karakter terlarang.');

	const mutlak = resolve(process.cwd(), berkas);
	if (!diDalam(akarData(), mutlak)) {
		gagal('path_tidak_aman', 'Berkas keluar harus berada di dalam folder data/.');
	}
	if (diDalam(resolve(akarData(), 'backup'), mutlak)) {
		gagal('berkas_terlarang', 'Backup database tidak boleh dikirim lewat WhatsApp.');
	}
	// Staging pemulihan dan rencana boot juga tidak boleh keluar: isinya
	// database mentah dan kode konfirmasi.
	for (const terlarang of ['restore', 'ctl']) {
		if (diDalam(resolve(akarData(), terlarang), mutlak)) {
			gagal('berkas_terlarang', 'Berkas pemulihan tidak boleh dikirim lewat WhatsApp.');
		}
	}

	const nama = basename(mutlak);
	if (nama.startsWith('.') || nama.toLowerCase().endsWith('.db')) {
		gagal('berkas_terlarang', 'Berkas database atau berkas tersembunyi tidak boleh dikirim.');
	}

	const ekstensi = extname(nama).toLowerCase();
	const izin = jenis === 'gambar' ? EKSTENSI_GAMBAR : EKSTENSI_DOKUMEN;
	if (!izin.has(ekstensi)) {
		gagal('jenis_berkas_tidak_didukung', `Berkas ${ekstensi || '(tanpa ekstensi)'} tidak bisa dikirim sebagai ${jenis}.`);
	}

	let info;
	try {
		info = statSync(mutlak);
	} catch {
		gagal('berkas_tidak_ada', 'Berkas yang mau dikirim tidak ditemukan.');
	}
	if (!info.isFile()) gagal('berkas_tidak_ada', 'Berkas yang mau dikirim bukan file biasa.');
	if (info.size <= 0) gagal('berkas_kosong', 'Berkas yang mau dikirim kosong.');

	const batas = jenis === 'gambar' ? BATAS_GAMBAR : BATAS_DOKUMEN;
	if (info.size > batas) {
		gagal(
			'berkas_terlalu_besar',
			`Berkas ${Math.round(info.size / 1024 / 1024)} MB melebihi batas ${Math.round(batas / 1024 / 1024)} MB.`,
			{ ukuran: info.size, batas },
		);
	}

	// realpath menutup celah symlink: path boleh terlihat di data/ tetapi
	// menunjuk ke luar.
	let nyata: string;
	try {
		nyata = realpathSync(mutlak);
	} catch {
		gagal('berkas_tidak_ada', 'Berkas yang mau dikirim tidak bisa dibaca.');
	}
	if (!diDalam(akarData(), nyata)) {
		gagal('path_tidak_aman', 'Berkas keluar menunjuk ke luar folder data/.');
	}

	return {
		mutlak,
		relatif: relative(process.cwd(), mutlak).split(sep).join('/'),
		nama,
		ukuran: info.size,
		mime: MIME[ekstensi] ?? 'application/octet-stream',
	};
}

export function bacaBerkasKeluar(berkas: string | null | undefined, jenis: JenisBerkas): {
	data: Buffer;
	info: HasilPeriksaBerkas;
} {
	const info = periksaBerkasKeluar(berkas, jenis);
	return { data: readFileSync(info.mutlak), info };
}
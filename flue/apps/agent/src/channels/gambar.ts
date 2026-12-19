// Menyiapkan gambar masuk supaya bisa dibaca model.
//
// Kenapa ada berkas ini: Flue 3 membatasi data gambar per pesan sebesar
// 4.718.592 karakter base64 (dulu 14 MiB di Flue 2). Foto kamera HP biasa
// 4-8 MB, jadi tanpa pengecilan banyak gambar tidak akan pernah sampai ke
// model. Alih-alih membuang gambar, ukurannya dikecilkan lebih dulu.
//
// Aturan runtime yang harus dipatuhi (diperiksa dari kode runtime Flue 3, bukan
// tebakan):
//   - `mimeType` wajib salah satu image/jpeg, image/png, image/gif, image/webp
//   - isi base64 harus benar-benar cocok dengan mimeType (tanda tangan berkas
//     diperiksa), jadi mimeType WAJIB mengikuti FORMAT ASLI berkas, bukan
//     mime yang diklaim WhatsApp
//   - gambar yang sudah muat TIDAK diubah: kualitas asli dipertahankan
//
// `sharp` bukan dependency baru: sudah dipakai ekspor PNG/dashboard dan sudah
// terbukti jalan di panel.

import sharp from 'sharp';

// Sama dengan `MAX_IMAGE_DATA_LENGTH` di runtime Flue 3.
export const BATAS_GAMBAR_BASE64 = 4_718_592;

// Batas sisi dari `DEFAULT_IMAGE_LIMITS` Pi (2000 px). Lebih besar dari ini
// tidak menambah informasi yang bisa dipakai model, hanya memakan kuota.
const SISI_MAKS = 2000;

// Format yang diterima runtime, dipetakan dari format ASLI yang dibaca sharp.
// Mime yang diklaim WhatsApp tidak dipercaya: berkas harus benar-benar format
// itu, karena runtime memeriksa tanda tangannya.
const MIME_DARI_FORMAT = {
	jpeg: 'image/jpeg',
	png: 'image/png',
	gif: 'image/gif',
	webp: 'image/webp',
} as const;

// Dicoba berurutan: sisi dulu, lalu mutu. Urutan ini membuat hasil pertama yang
// muat masih terlihat tajam; menurunkan mutu JPEG lebih dulu biasanya membuat
// teks kecil di screenshot jadi kabur.
const SISI_COBA = [SISI_MAKS, 1600, 1280, 1024, 800, 640];
const MUTU_COBA = [88, 78, 70, 62, 54, 46, 38];

export type GambarSiap = {
	data: string;
	mimeType: string;
	/** true kalau gambar benar-benar dikecilkan (bukan sekadar lolos apa adanya). */
	dikecilkan: boolean;
	/** Ukuran berkas asli dalam byte, untuk keterangan ke model. */
	ukuranAsli: number;
};

function panjangBase64(byte: number): number {
	return Math.ceil(byte / 3) * 4;
}

/**
 * Ubah buffer gambar jadi data base64 yang muat dikirim ke model.
 *
 * Mengembalikan `undefined` kalau gambarnya benar-benar tidak bisa dipakai:
 * berkas kosong/rusak, atau tetap terlalu besar setelah semua percobaan.
 * Pemanggil yang memberi tahu user, bukan fungsi ini.
 */
export async function siapkanGambar(
	buffer: Buffer,
	mimeDiklaim: string,
): Promise<GambarSiap | undefined> {
	const ukuranAsli = buffer.length;
	if (ukuranAsli === 0) return undefined;

	// Baca kepala berkas untuk tahu format ASLINYA. `failOn: 'none'` membuat
	// sharp tidak menolak gambar yang sedikit cacat; berkas yang benar-benar
	// bukan gambar tetap melempar di sini, dan itu yang kita butuhkan supaya
	// tidak meneruskan sampah ke runtime (runtime akan menolaknya dan seluruh
	// pesan ikut gagal).
	let meta: sharp.Metadata;
	try {
		meta = await sharp(buffer, { failOn: 'none' }).metadata();
	} catch {
		return undefined;
	}

	const mimeAsli = MIME_DARI_FORMAT[meta.format as keyof typeof MIME_DARI_FORMAT];

	// Jalur cepat: format sudah diterima runtime dan ukurannya sudah muat.
	// Byte dikirim apa adanya supaya gambar kecil tidak kehilangan kualitas
	// tanpa alasan. GIF animasi ikut jalur ini: frame pertamanya sudah cukup
	// untuk model, dan mengubahnya justru merusak animasinya.
	if (mimeAsli && panjangBase64(ukuranAsli) <= BATAS_GAMBAR_BASE64) {
		return { data: buffer.toString('base64'), mimeType: mimeAsli, dikecilkan: false, ukuranAsli };
	}

	// Selain itu: dikecilkan (atau dikonversi kalau formatnya tidak diterima,
	// mis. HEIC dari iPhone atau TIFF).
	for (const sisi of SISI_COBA) {
		for (const mutu of MUTU_COBA) {
			let hasil: Buffer;
			try {
				hasil = await sharp(buffer, { animated: false, failOn: 'none' })
					// rotate() tanpa argumen menormalkan orientasi EXIF, supaya foto
					// potret dari HP tidak sampai ke model dalam keadaan miring.
					.rotate()
					.resize({
						width: sisi,
						height: sisi,
						fit: 'inside',
						withoutEnlargement: true,
					})
					// PNG transparan jadi hitam kalau langsung di-JPEG-kan. Latar putih
					// lebih aman untuk screenshot dan dokumen.
					.flatten({ background: '#ffffff' })
					.jpeg({ quality: mutu, mozjpeg: true })
					.toBuffer();
			} catch {
				return undefined;
			}

			if (panjangBase64(hasil.length) <= BATAS_GAMBAR_BASE64) {
				return {
					data: hasil.toString('base64'),
					mimeType: 'image/jpeg',
					dikecilkan: true,
					ukuranAsli,
				};
			}
		}
	}

	return undefined;
}

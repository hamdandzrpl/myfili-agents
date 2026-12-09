import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// Enkripsi paket backup. Format BKP1:
//   [4 byte "BKP1"][16 salt][12 IV][ciphertext + 16 tag]
// scrypt N=2^15, r=8, p=1 -> kunci AES-256-GCM.
//
// Kunci diambil dari BACKUP_PASSPHRASE; kalau kosong, dipakai kunci acak di
// data/.backup-key yang dibuat sekali. Tanpa passphrase di env, paket tetap
// terenkripsi — kunci ikut tinggal di server, jadi keamanannya setara dengan
// file database aslinya, bukan lebih lemah.
//
// Tidak ada dependency: node:crypto sudah cukup.

export const KEPALA = Buffer.from('BKP1', 'latin1');
const N = 1 << 15;
const R = 8;
const P = 1;
const PANJANG_KUNCI = 32;

export function jalurKunci(): string {
	return resolve(process.cwd(), 'data', '.backup-key');
}

export function frasaBackup(): string {
	const env = process.env.BACKUP_PASSPHRASE?.trim();
	if (env) return env;

	const berkas = jalurKunci();
	if (existsSync(berkas)) {
		const isi = readFileSync(berkas, 'utf8').trim();
		if (isi) return isi;
	}

	mkdirSync(dirname(berkas), { recursive: true });
	const baru = randomBytes(32).toString('hex');
	writeFileSync(berkas, baru, { mode: 0o600 });
	try {
		chmodSync(berkas, 0o600);
	} catch {
		// Windows tidak selalu mendukung chmod; bukan kegagalan.
	}
	return baru;
}

function kunci(frasa: string, salt: Buffer): Buffer {
	return scryptSync(frasa.normalize('NFKC'), salt, PANJANG_KUNCI, {
		N,
		r: R,
		p: P,
		maxmem: 128 * 1024 * 1024,
	});
}

export function apakahTerenkripsi(data: Buffer): boolean {
	return data.length > 32 && data.subarray(0, 4).equals(KEPALA);
}

export function enkripsi(data: Buffer, frasa = frasaBackup()): Buffer {
	const salt = randomBytes(16);
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', kunci(frasa, salt), iv);
	const isi = Buffer.concat([cipher.update(data), cipher.final()]);
	return Buffer.concat([KEPALA, salt, iv, isi, cipher.getAuthTag()]);
}

// Melempar kalau frasa salah atau berkas diubah: GCM memverifikasi tag.
export function dekripsi(data: Buffer, frasa = frasaBackup()): Buffer {
	if (!apakahTerenkripsi(data)) throw new Error('Berkas bukan paket BKP1.');
	const salt = data.subarray(4, 20);
	const iv = data.subarray(20, 32);
	const tag = data.subarray(data.length - 16);
	const isi = data.subarray(32, data.length - 16);
	const decipher = createDecipheriv('aes-256-gcm', kunci(frasa, salt), iv);
	decipher.setAuthTag(tag);
	return Buffer.concat([decipher.update(isi), decipher.final()]);
}

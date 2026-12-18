// Pembaca berkas .env untuk boot.mjs.
//
// Di panel Pterodactyl ini tab Startup terkunci, jadi berkas .env adalah
// SATU-SATUNYA jalan konfigurasi. Karena itu pembacanya dipisah ke modul
// sendiri supaya bisa diuji tanpa menyalakan server.
//
// Aturan yang disengaja:
//   - Hanya baris `KEY=value`. Baris lain (komentar, sampah) dilewati diam-diam.
//   - Nilai yang sudah ada di process.env TIDAK ditimpa (`??=`). Env asli proses
//     selalu menang, jadi uji bisa memaksa nilai lewat env.
//   - Tanda kutip di ujung nilai dibuang (menyalin dari dokumentasi sering
//     membawa kutip).
//   - Nilai TIDAK di-trim di tengah; hanya spasi di ujung.
//
// Berkas tidak ada / tidak terbaca = bukan galat. Server harus tetap hidup
// dengan env yang ada di proses saja.

import { readFileSync } from 'node:fs';

const POLA = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;

export function uraiEnv(isi) {
	const hasil = {};
	for (const baris of String(isi).split(/\r?\n/)) {
		const cocok = POLA.exec(baris);
		if (!cocok) continue;
		const nilai = cocok[2].trim().replace(/^["']|["']$/g, '');
		// Baris pertama menang, sama seperti ??= di bawah.
		if (!Object.prototype.hasOwnProperty.call(hasil, cocok[1])) hasil[cocok[1]] = nilai;
	}
	return hasil;
}

export function muatEnv(jalur, env = process.env) {
	let isi;
	try {
		isi = readFileSync(jalur, 'utf8');
	} catch {
		return { dibaca: false, jumlah: 0 };
	}

	const nilai = uraiEnv(isi);
	let jumlah = 0;
	for (const [kunci, isinya] of Object.entries(nilai)) {
		if (env[kunci] === undefined) {
			env[kunci] = isinya;
			jumlah += 1;
		}
	}
	return { dibaca: true, jumlah };
}

// Entry point untuk Pterodactyl egg Node.js.
// Dist server Flue tidak membaca .env dan tidak tahu SERVER_PORT, jadi disamakan di sini.

// Penangkap log ke berkas dipasang PALING AWAL: semua yang tampil di console
// (termasuk galat WhatsApp dan crash saat boot) ikut tersimpan di logs/.
// User bisa mengunduh berkas itu lewat File Manager panel tanpa console.
import './catat-log.mjs';

import { readFileSync } from 'node:fs';
import { batalkanAksiMenggantung, catatBoot, matiDiminta } from './jaga-boot.mjs';
import { jalankanResetBoot } from './reset-boot.mjs';

if (!process.env.PORT && process.env.SERVER_PORT) {
	process.env.PORT = process.env.SERVER_PORT;
}

try {
	const raw = readFileSync(new URL('./.env', import.meta.url), 'utf8');
	for (const line of raw.split(/\r?\n/)) {
		const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
		if (!match) continue;
		const value = match[2].trim().replace(/^["']|["']$/g, '');
		process.env[match[1]] ??= value;
	}
} catch {
	// .env opsional: di server bisa diganti CUSTOM_ENVIRONMENT_VARIABLES.
}

// Penjaga boot-loop + pembatalan hitung mundur yang tertinggal. Ditulis paling
// awal supaya crash sebelum server siap tetap terhitung.
try {
	catatBoot(process.cwd());
	batalkanAksiMenggantung(process.cwd());
} catch (error) {
	console.error('[dev] gagal menyiapkan penjaga boot:', error instanceof Error ? error.message : error);
}

// matikan_server: boot berikutnya hanya log, channel tidak dinyalakan. Berkas
// dibiarkan supaya tetap mati walau panel menyalakan ulang proses; hapus manual
// lewat File Manager kalau ingin menyalakan lagi.
if (matiDiminta(process.cwd())) {
	console.log('[dev] data/ctl/mati.json ada: channel tidak dinyalakan. Hapus berkas itu untuk menyalakan lagi.');
	process.env.WA_ENABLED = 'false';
}

// Reset keras: tool/endpoint hanya menulis data/ctl/reset-diminta.json. Folder
// data/ dipindah di sini, sebelum database dibuka. auth_state/ TIDAK disentuh.
try {
	jalankanResetBoot(process.cwd());
} catch (error) {
	console.error('[reset] gagal:', error instanceof Error ? error.message : error);
}

// Impor paket .abk lewat folder data/import/ (File Manager panel), tanpa
// WhatsApp. Tingkat A: berkas dipindah ke data/backup/. Tingkat B: nama
// berakhiran .abk.pulihkan menyiapkan staging pemulihan SETELAH paket lengkap
// pengaman terverifikasi. Berjalan sebelum pulihkan-boot supaya penukaran data
// terjadi di boot yang sama. Kegagalan di sini tidak boleh mematikan server.
try {
	const { imporFolder } = await import('./src/backup/impor-folder.ts');
	const hasil = imporFolder();
	if (hasil.dipindah.length > 0 || hasil.ditolak.length > 0 || hasil.pemulihan) {
		console.log(
			`[impor] ringkasan: ${hasil.dipindah.length} dipindah, ${hasil.ditolak.length} ditolak` +
				(hasil.pemulihan ? `, pemulihan ${hasil.pemulihan.paket}` : ''),
		);
	}
} catch (error) {
	console.error('[impor] gagal:', error instanceof Error ? error.message : error);
}

// Pemulihan dua tahap: tool hanya menaruh isi paket di data/restore/<stamp>/.
// Penukaran berkas terjadi di sini, SEBELUM dist/server.mjs diimpor, karena
// flue.db dipegang runtime Flue saat hidup.
await import('./pulihkan-boot.mjs');

await import('./dist/server.mjs');

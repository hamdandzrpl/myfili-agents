// Entry point untuk Pterodactyl egg Node.js.
// Dist server Flue tidak membaca .env dan tidak tahu SERVER_PORT, jadi disamakan di sini.

// Penangkap log ke berkas dipasang PALING AWAL: semua yang tampil di console
// (termasuk galat WhatsApp dan crash saat boot) ikut tersimpan di logs/.
// User bisa mengunduh berkas itu lewat File Manager panel tanpa console.
import './catat-log.mjs';

import { batalkanAksiMenggantung, catatBoot, matiDiminta } from './jaga-boot.mjs';
import { muatEnv } from './baca-env.mjs';
import { jalankanResetBoot } from './reset-boot.mjs';

if (!process.env.PORT && process.env.SERVER_PORT) {
	process.env.PORT = process.env.SERVER_PORT;
}

// .env opsional: di panel ini tab Startup terkunci, jadi berkas inilah satu-satunya
// jalan konfigurasi. Env yang sudah ada di proses tetap menang (`??=`).
muatEnv(new URL('./.env', import.meta.url));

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

// Pemulihan otomatis dari Google Sheets saat database kosong. Berjalan setelah
// reset/impor, SEBELUM pulihkan-boot: fungsi ini hanya menyiapkan rencana, dan
// pulihkan-boot yang menukar berkasnya di boot yang sama. Hanya untuk nomor dev,
// hanya kalau BUKU_SHEETS_AUTO_PULIH=true, dan berhenti kalau ada penanda
// jangan-pulih. Kegagalan tidak boleh mematikan server.
try {
	const { autoPulihSheets } = await import('./src/buku/sheets/auto-pulih.ts');
	const hasil = await autoPulihSheets();
	if (hasil.ok) {
		const dibuang = hasil.dibuang ?? [];
		const jumlah = dibuang.reduce((n, d) => n + d.jumlah, 0);
		const buku = hasil.usaha_ids ?? (hasil.usaha_id ? [hasil.usaha_id] : []);
		const dilewati = hasil.dilewati ?? [];
		console.log(
			`[sheets] database kosong; pemulihan disiapkan dari sheet (buku ${buku.join(', ')}, ${hasil.stamp})` +
				(jumlah > 0
					? `; ${jumlah} baris sisa cermin lama dibuang (${dibuang.map((d) => `${d.tabel}: ${d.jumlah}`).join(', ')})`
					: '') +
				(dilewati.length > 0
					? `; dilewati: ${dilewati.map((d) => `buku ${d.usaha_id} (${d.kode})`).join(', ')}`
					: ''),
		);
	} else if (hasil.kode !== 'mati' && hasil.kode !== 'tidak_kosong') {
		console.log(`[sheets] pemulihan otomatis tidak jalan (${hasil.kode})${hasil.alasan ? `: ${hasil.alasan}` : ''}`);
	}
} catch (error) {
	console.error('[sheets] pemulihan otomatis gagal:', error instanceof Error ? error.message : error);
}

// Tarik update dari branch `deploy` — HANYA kalau diminta lewat
// data/ctl/update.json. Ditaruh SEBELUM dist/server.mjs diimpor supaya kode
// baru langsung terpakai pada boot ini juga. Tidak pernah melempar: gagal
// update tidak boleh membuat bot mati, bot tetap jalan dengan kode di disk.
try {
	const { tarikUpdateAman } = await import('./src/deploy/tarik.ts');
	tarikUpdateAman(process.cwd());
} catch (error) {
	console.error('[update] gagal:', error instanceof Error ? error.message : error);
}

// Pemulihan dua tahap: tool hanya menaruh isi paket di data/restore/<stamp>/.
// Penukaran berkas terjadi di sini, SEBELUM dist/server.mjs diimpor, karena
// database runtime Flue (data/agents/) dipegang runtime saat hidup.
await import('./pulihkan-boot.mjs');

// Server. Kalau impornya gagal (modul hilang, node_modules tidak lengkap,
// versi @flue/runtime tidak cocok, modul native seperti sharp/libsignal tidak
// termuat di platform server), jangan mati diam-diam: tulis sebabnya ke console
// lalu keluar dengan kode 1, supaya panel menampilkan galat yang bisa dibaca
// dan tidak hanya "server marked as offline".
console.log('[boot] memuat dist/server.mjs...');
try {
	await import('./dist/server.mjs');
} catch (error) {
	console.error(
		'[boot] gagal memuat dist/server.mjs:',
		error instanceof Error ? (error.stack ?? error.message) : error,
	);
	process.exit(1);
}

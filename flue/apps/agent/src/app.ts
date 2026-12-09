import { startWhatsApp } from './channels/whatsapp.ts';
import { pasangPenangkapGalat } from './log.ts';
import { mulaiJadwal } from './jadwal.ts';
import { logKonfigurasiBackup } from './backup/jadwal.ts';
import { laporkanAksiDibatalkan } from './devtools/aksi.ts';
import { logFitur, logNomorDev } from './notifikasi.ts';
import { ringkasIzin } from './izin.ts';
import { app } from './server.ts';

// Penangkap galat dipasang paling awal supaya kegagalan saat start ikut
// tercatat, bukan hanya hilang di console.
pasangPenangkapGalat();

// Aksi restart yang tertinggal dari proses sebelumnya sudah dibatalkan boot.mjs;
// di sini dev diberi tahu lewat antrean yang sama dengan notifikasi lain.
laporkanAksiDibatalkan();

// Satu baris supaya diagnosis nomor dev cukup dari log panel (nomor disamarkan).
logNomorDev();
// Satu baris ringkas supaya status fitur tidak perlu ditebak dari balasan model.
// Hanya nyala/mati; nilai env rahasia tidak pernah dicetak.
logFitur();
// Satu baris pintu izin chat: jumlah dan slot saja, tanpa nomor utuh.
console.log(ringkasIzin());
// Satu baris konfigurasi backup: berapa sering paket dibuat, berapa yang
// disimpan. Hanya angka; tanpa passphrase atau nomor.
logKonfigurasiBackup();

startWhatsApp(app);
mulaiJadwal(app);

export default app;

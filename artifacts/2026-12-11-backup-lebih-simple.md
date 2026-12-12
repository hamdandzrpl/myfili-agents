# Backup jadi lebih sederhana — 2026-12-11

## Keluhan
"Buat backup data aja ribet." User minta desain alur backup yang lebih simple, dari sisi manual,
autobackup, dan restore, supaya minim masalah ke depan.

## Diagnosis (dari kode, bukan tebakan)
Kerumitan bukan di cara pakai, tapi di banyak lapisan yang saling menutupi:

| Lapisan | Sebelum | Masalah |
|---|---|---|
| Pilihan mode | 3 (ringkas/lengkap/folder) | Model harus memilih; 2 di antaranya tidak pernah dikirim ke chat |
| Tool model | 5 | Model sering salah pilih; `cocokkan_paket` isinya sudah ada di pratinjau `rencana_pulihkan` |
| Langkah restore | 3-4 (kirim berkas → rencana → kode → terapkan → restart) | Dev harus mengetik kode 6 angka |
| Env | 8 (`BACKUP_JAM_PAKET`, `BACKUP_KIRIM_JAM`, dst.) | Saling memengaruhi, sulit dijelaskan |

## Yang diubah (ruang lingkup kecil, sengaja)
1. **`tools/backup.ts` — `backup_paket` jadi satu perintah.** Input `{}`. Tidak ada pilihan mode;
   selalu `ringkas`, selalu langsung masuk antrean kirim WA kalau `BACKUP_PASSPHRASE` diisi.
   Hasil tidak lagi memuat field `mode`. Pesan caption menyebut "Backup sekarang".
2. **`agents/agent.ts` — instruksi model dirapikan.** Menyebut "TIDAK ada pilihan mode; cukup
   panggil tanpa argumen". Ditambah aturan: kalau dev baru mengirim `.abk` dan minta dipulihkan,
   model merangkai `rencana_pulihkan` + `terapkan_pulihkan` sendiri **tanpa meminta dev mengetik
   kode**. Ditambah catatan jalur panel `data/import/`.
3. **`backup/impor-abk.ts` — pesan penolakan lebih jelas.** Menyuruh "kirim apa adanya, jangan ubah
   nama", dan menyebut alasan keamanan (paket berisi kredensial tidak boleh tersamar). Aturan nama
   TIDAK dilonggarkan (itu pagar keamanan, bukan kerumitan).
4. **`backup/jadwal.ts` — alias env `BACKUP_JAM`.** Dibaca sebelum `BACKUP_JAM_PAKET`; perilaku
   default tidak berubah (tetap tiap jam dicek, saring "hanya jika berubah").

**Tidak diubah**: mesin paket/enkripsi BKP1, verifikasi sha256 + quick_check, penyusunan sidik,
`pulihkan.ts`, `pulihkan-boot.mjs`, `impor-folder.ts`, retensi, dan penanda anti-kirim-ulang.
Semua pagar keamanan yang sudah terbukti tetap utuh. Skema DB tidak berubah. Tanpa dependency baru.

## Alur sesudah perubahan

### Backup manual
"backup sekarang" → `backup_paket` (tanpa argumen) → 1 paket `.abk` terenkripsi → langsung
dikirim ke WhatsApp nomor dev + kalimat ukuran. Kalau `BACKUP_PASSPHRASE` kosong: paket tetap
dibuat di server, tetapi TIDAK dikirim, dengan alasan yang jelas.

### Autobackup
Tidak berubah mekanismenya: `backup-harian` (dicek tiap jam / `BACKUP_JAM`) membuat paket hanya
kalau isi data berubah; `backup-kirim` mengirim berkas ringkas yang belum terkirim sekali sehari
(`BACKUP_KIRIM_JAM`); `rawat-backup` 04:00. Ini sudah "tanpa sentuhan tangan" dan terbukti.

### Restore lewat chat
Kirim `.abk` ke bot → bot menyebut pratinjau ("paket punya X jurnal, sekarang Y") → bot menyiapkan
pemulihan sendiri → restart → data kembali. Data lama disimpan `data.sebelum-pulih-<stamp>/`.

### Restore lewat panel (tanpa chat)
Taruh berkas di `data/import/`. Nama `.abk` biasa: dipindah ke `data/backup/`. Nama `.abk.pulihkan`:
pemulihan otomatis saat boot, membuat paket `lengkap` pengaman lebih dulu. Berkas ditolak pindah ke
`data/import/ditolak/` + `.alasan.txt` (tidak dihapus).

## Bukti
- Uji backup tunggal: 10 berkas `uji-backup*.mjs` semua LULUS.
- Uji tool versi baru: `uji-backup-tool.mjs` LULUS, termasuk cek "tool tidak lagi menawarkan mode",
  "tanpa passphrase: tidak dikirim", "dengan passphrase: masuk antrean WA".
- Suite penuh `test\jalankan-semua-uji.cmd`: **2392 LULUS / 0 GAGAL / 37 DILEWATI** (exit 0).
- `npx vite build` sukses (warning `use agent` pre-existing).
- Boot nyata `node boot.mjs` dengan `PORT=3998 WA_ENABLED=false BACKUP_ENABLED=true`:
  `/healthz` → **200**, log `[backup] paket tiap 1 jam ...` dan `[fitur] ... BACKUP=nyala` muncul.

## Belum terbukti
- Belum diuji di panel Pterodactyl.
- Belum diuji lewat chat WhatsApp sungguhan (butuh server + nomor).

## Cara verifikasi ulang
```
cmd /c sync.cmd
cd sandbox
node test/uji-backup-tool.mjs
cmd /c test\jalankan-semua-uji.cmd
npx vite build
```
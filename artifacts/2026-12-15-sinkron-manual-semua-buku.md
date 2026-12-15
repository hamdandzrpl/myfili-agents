# Sinkron manual "sinkron sekarang" hanya menyentuh buku aktif

Tanggal: 2026-12-15. Branch: `batas-expired`.

## Yang dilaporkan pemilik

> "oh wait, ternyata berfungsi untuk yg 15 menit, tapi kalau command manual, model bilang sudah
> tetapi tidak ter singkron, jadi masalahnya cuma di bagian manual singkron"

Artinya: sinkron otomatis tiap 15 menit benar-benar menulis ke Google Sheets, tetapi saat minta
lewat chat, model menjawab "sudah sinkron" padahal isi sheet tidak berubah.

## Sebabnya (terbukti, bukan dugaan)

Ada dua jalur sinkron yang **berbeda cakupannya**:

| Jalur | Fungsi | Cakupan |
|---|---|---|
| Job otomatis `sheets-sinkron` tiap 15 menit | `sinkronSemua()` di `src/buku/sheets/jadwal.ts:67` | **semua** buku (`daftarUsaha()`) |
| Tool manual `sinkron_sheets` (dipanggil model) | `src/tools/sheets.ts` | **satu** buku: `konteksPemilik(jid).usaha_id` |

Di `src/tools/sheets.ts` versi lama, cakupan semua buku hanya terjadi **kalau** model kebetulan
mengisi argumen `semua_buku: true`. Kalau model memanggil tanpa argumen — dan itu yang wajar,
karena pemilik hanya bilang "sinkron sekarang" — kode menjalankan `sinkronUsaha(pengguna.usaha_id)`.
Buku lain milik nomor yang sama tidak disentuh.

Kenapa ini terasa seperti "tidak tersinkron": pemilik memakai **satu spreadsheet** untuk beberapa
buku (`BUKU_SHEETS_ID` di `.env` berlaku untuk semua buku). Ia mencatat transaksi di buku
"Pertanian", lalu minta sinkron saat buku aktif di chat adalah "Toko". Tab `_data#Pertanian`
tetap basi. Tool mengembalikan `ok: true` untuk buku Toko, model membacanya sebagai keberhasilan,
lalu menjawab "sudah sinkron" — secara teknis benar untuk satu buku, menyesatkan untuk yang
dimaksud pemilik.

Cacat kedua yang memperkuat salah paham: pada cabang `semua_buku: true`, tiap buku diringkas
dengan `ringkasSinkron()` yang **hanya mengembalikan kalimat**, tanpa nama buku. Kegagalan
sebagian mudah tenggelam.

## Perbaikan

`src/tools/sheets.ts`, fungsi `sinkronSheetsTool`:

1. Sinkron manual selalu mencakup **semua** buku yang perannya `pemilik` untuk nomor itu,
   bukan hanya buku aktif. Ini menyamakan manual dan otomatis, jadi tidak ada lagi keadaan
   "sudah sinkron" yang hanya benar untuk satu buku.
2. Dibatasi peran `pemilik`: buku tempat nomor ini hanya admin/akuntan tidak ikut ditimpa
   lewat perintah manual (perilaku lama juga menolaknya lewat `konteksPemilik`).
3. Output memuat ringkasan **per buku**: `usaha_id`, `nama`, `ok`, `dilewati`, `kode`, `url`,
   `baris_data`, `terakhir`, plus `jumlah`, `jumlah_gagal`, dan `teks` satu baris per buku.
4. Argumen `semua_buku` tetap diterima supaya pemanggil lama tidak gagal validasi, tetapi
   deskripsinya menyatakan ia **tidak lagi mengubah perilaku**.
5. `ringkasSheetsUntukInstruksi()` mendapat 3 baris aturan untuk model: sinkron mencakup semua
   buku; jangan bilang "sudah sinkron" sebelum tool dijalankan pada permintaan itu; kalau ada
   buku gagal, sebutkan nama dan kodenya.

Tidak ada skema DB baru, tidak ada dependency baru, tidak ada env baru.

## Bukti

`test/uji-sheets-manual.mjs` (baru, **20 cek lulus / 0 gagal**), Google ditiru tanpa jaringan:

- Menyiapkan 2 buku ("Toko" id 1, "Pertanian" id 2) di **satu** spreadsheet pemilik.
- Job otomatis: menyentuh 2 buku, sidik `Status#1` dan `Status#2` cocok dengan database.
- Transaksi baru **hanya** di Pertanian, lalu buku aktif dikembalikan ke Toko.
- **Sebelum perbaikan** uji ini mencatat: `manual hanya menyentuh buku aktif -> 1` dan
  `manual TIDAK menyinkronkan buku Pertanian` (sidik sheet tetap `eee5217...` sementara database
  sudah `4439ced...`). Itu reproduksi bug yang dilaporkan.
- **Sesudah perbaikan**: `manual menyentuh 2 buku -> 2`, sidik `Status#2` menjadi
  `346fcf9...` sama dengan database, dan `teks` memuat kedua nama buku.
- `semua_buku: true` tetap diterima dan hasilnya sama.

Suite penuh: `cmd /c test\jalankan-semua-uji.cmd` -> **exit code 0**, 0 baris `GAGAL`
(3165 baris LULUS). Uji Sheets lain tidak berubah: `uji-sheets.mjs` 137, `uji-sheets-daftar.mjs`
65, `uji-sheets-xlsx.mjs` 62.

Build: `npx vite build` sukses.

Boot nyata: `node boot.mjs` dengan `PORT=8099 WA_ENABLED=false BUKU_SHEETS=true` ->
`/healthz` **200 ok**, log `[fitur] ... SHEETS=nyala`, `[flue] Server listening`.

## Yang belum terbukti

- **Belum diuji di panel.** Semua bukti di atas lokal dengan Google tiruan.
- Belum ada laporan log panel setelah perbaikan ini dipasang.
- Kalau di panel ternyata masih tidak berubah, langkah berikutnya: kirim "sinkron sekarang" lalu
  **teruskan jawaban bot apa adanya**. Jawaban baru kini menyebut nama buku dan kode galat per
  buku, jadi sebabnya langsung terlihat (mis. `tidak_ada_akses`, `kredensial_kosong`,
  `spreadsheet_hilang`).

## Berkas yang berubah

- `flue/apps/agent/src/tools/sheets.ts` — inti perbaikan.
- `flue/apps/agent/test/uji-sheets-manual.mjs` — uji baru (20 cek).
- `flue/apps/agent/test/jalankan-semua-uji.cmd` — mendaftarkan uji baru.
- `flue/apps/agent/.env.example` — dirapikan terpisah (61 kunci tetap, 138 baris).
- `docs/STATUS.md` — dua entri ringkas baru.

# Paket upload + panduan tes WhatsApp pekerja

Tanggal: 2026-12-07. Tidak ada perubahan kode di sesi ini — hanya build, paket, dan dokumen.

## Yang dibuat

1. `artifacts/pterodactyl-upload-2026-12-07.zip` — 787,4 KB, 85 entry, `dist/` 6 berkas,
   `src/` 67 berkas, `.npmrc`, `boot.mjs` + 3 berkas boot lain, `.env.example`, `ENV-CONTOH.txt`,
   `BACA-INI.txt`, `logs/BACA-INI.txt`. Dibuat lewat `pack.cmd` (sync -> vite build -> zip dengan
   entry `/`).
2. `docs/TES-WHATSAPP-PEKERJA.md` — panduan uji untuk user: perintah WhatsApp siap kirim,
   hasil yang diharapkan, dan tabel "kalau tidak sesuai".

## Fakta yang perlu dicatat

- Build: `npx vite build` sukses (75 modul). Peringatan `[MODULE_LEVEL_DIRECTIVE]` untuk
  `"use agent"` sudah ada sebelumnya dan tidak mengubah hasil.
- `src/` ikut zip karena `boot.mjs` mengimpor `src/backup/impor-folder.ts` saat start.
- `.env.example` di app sudah `BUKU_ENABLED=true`, `BUKU_GAJI=true`, `JADWAL_ENABLED=true`,
  `BACKUP_ENABLED=true`, `DEVTOOLS_ENABLED=true`. Jadi upload + rename `.env` cukup.
- Job `pengingat_absensi` bisa dipaksa hari ini lewat `JADWAL_UJI=buku-pengingat-absensi`.
  `pengingat_gaji` (tanggal 25) dan `rekap_gaji_bulanan` (tanggal 1) **tidak bisa dipaksa** —
  keduanya memeriksa tanggal. Pengiriman sungguhannya baru terbukti pada tanggal tersebut.
- Baseline suite tetap **1936 cek / 0 gagal / 6 dilewati**; tidak ada suite yang dijalankan
  ulang di sesi ini karena tidak ada kode yang berubah.

## Status

Terbukti lokal: build + paket. Belum diuji di panel Pterodactyl.

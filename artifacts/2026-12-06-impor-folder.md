# 2026-12-06 — Impor paket backup lewat folder `data/import/` (Sesi 6)

Tujuan: paket `.abk` bisa dimasukkan lewat File Manager panel, **tanpa** lewat WhatsApp.
Rancangan Tingkat A + B dari `artifacts/2026-12-06-rekap-backup-dan-rencana.md` bagian 3.
Tingkat C (pemulihan otomatis untuk semua `.abk`) **tidak** dikerjakan.

## Yang berubah

| Berkas | Perubahan |
|---|---|
| `src/backup/impor-folder.ts` | **Baru.** `imporFolder()`: baca `data/import/*.abk`, validasi, pindah ke `data/backup/`; `.abk.pulihkan` memicu pemulihan dengan paket pengaman wajib. |
| `src/backup/impor-abk.ts` | Aturan validasi diangkat ke `validasiPaket()` (nama, ukuran, kepala `BKP1`) + `namaUnik()` diekspor. `simpanPaketMasuk` memakainya, jadi jalur WhatsApp dan folder memakai **satu** aturan. |
| `boot.mjs` | Memanggil `imporFolder()` **sebelum** `await import('./pulihkan-boot.mjs')`, di dalam try/catch. Kegagalan impor tidak mematikan boot. |
| `pack-upload.ps1` | `src/` ikut di zip + validasi `src/backup/impor-folder.ts`; bagian 12 di `BACA-INI.txt`. |
| `docs/DEPLOY-PTERODACTYL.md` | `src/` sekarang wajib di upload (sebelumnya "tidak perlu"). |
| `test/uji-impor-folder.mjs` | **Baru**, 35 cek. Didaftarkan di `test/jalankan-semua-uji.cmd`. |

`pulihkan.ts` dan `pulihkan-boot.mjs` **tidak diubah**: impor folder hanya menyiapkan staging
lewat fungsi yang sudah teruji, lalu boot yang menukar data seperti biasa.

## Alur saat boot

```
boot.mjs
  catatBoot / batalkanAksiMenggantung
  jalankanResetBoot
  imporFolder()            <- BARU: data/import/ -> data/backup/ (+ staging bila .pulihkan)
  pulihkan-boot.mjs        <- tukar data bila ada data/restore/rencana.json
  dist/server.mjs
```

## Aturan yang dipegang

1. **Satu aturan validasi.** Nama wajib `backup-(ringkas|lengkap|folder)-YYYYMMDD-HHMMSS.abk`,
   maks 20 MB (`BATAS_DOKUMEN`), kepala `BKP1`. Berkas > 20 MB ditolak dari `statSync` **tanpa**
   dibaca ke memori.
2. **Tidak menimpa.** `namaUnik()` memberi akhiran `-2`, `-3`, ...
3. **Tidak menghapus.** Berkas ditolak dipindah ke `data/import/ditolak/` + `<nama>.alasan.txt`.
4. **Pemulihan hanya dengan penanda eksplisit.** `.abk.pulihkan` saja. `.abk` biasa = pindah.
5. **Paket pengaman wajib.** Mode `lengkap` dibuat dan diverifikasi (`verifikasiPaket`) sebelum
   `rencanaPulihkan`. Gagal (mis. `BACKUP_PASSPHRASE` kosong) -> pemulihan batal, data tidak
   disentuh, penanda ditolak dengan alasan.
6. **Satu penanda per boot.** Lebih dari satu `.abk.pulihkan` -> semuanya ditolak.
7. **Tidak menimpa rencana yang menunggu.** Kalau `data/restore/rencana.json` sudah ada,
   penanda ditolak supaya dua pemulihan tidak bertumpuk.
8. Semua langkah dicatat dengan awalan `[impor]`.

## Bukti (lokal, tanpa jaringan)

`node test/uji-impor-folder.mjs` — 35 cek LULUS:

- nama salah / bukan `BKP1` / > 20 MB ditolak, dipindah ke `ditolak/`, `.alasan.txt` ada;
- `.txt` di folder tidak disentuh;
- `.abk` biasa hanya dipindah, database aplikasi **byte-identik** sebelum/sesudah;
- nama sama -> `-2.abk`, paket asli utuh;
- `.abk.pulihkan` + passphrase kosong -> batal, database utuh, tidak ada staging;
- `.abk.pulihkan` normal -> paket `lengkap` pengaman dibuat + terverifikasi, staging siap,
  lalu `pulihkan-boot.mjs` (dijalankan terpisah, cwd folder kerja) menukar data:
  `profil` 11 dan `jurnal` 21 sesuai isi paket, data lama di `data.sebelum-pulih-<stamp>/`.

Suite penuh: `cmd /c "test\jalankan-semua-uji.cmd"` -> **1788 cek LULUS / 0 GAGAL / 6 dilewati**
(baseline 1753; +35 cek baru). Yang dilewati hanya validasi Python (openpyxl/Pillow/pypdf tidak
terpasang). `uji-panel.mjs` LULUS: `boot.mjs` yang sekarang mengimpor `src/` tetap hidup.

Paket upload: `artifacts/pterodactyl-upload-2026-12-06.zip`, 760 KB, 85 entry, `src/` ikut
(diverifikasi: `src/backup/impor-folder.ts` ada di dalam zip).

## Yang belum terbukti / risiko

- **Belum diuji di panel Pterodactyl.** Yang perlu dicek pertama kali: baris `[impor]` di log
  setelah upload paket, dan bahwa `npm install` di server tidak menyentuh `src/`.
- `src/` ikut upload menambah ~709 KB source (zip 760 KB, sebelumnya ~100 KB). Isinya tidak
  rahasia (tidak ada `.env`), tetapi perlu diketahui saat menghitung kuota upload.
- Node di image server harus menjalankan `.ts` (type stripping). Itu fitur Node 22.6+ dan image
  yang dipakai `nodejs_26`; kalau suatu saat image diganti ke Node < 22.6, `boot.mjs` akan gagal
  mengimpor `src/backup/impor-folder.ts`.
- Pemulihan dari paket `ringkas`/`folder` tidak membawa `auth_state/`; setelah pulih, WhatsApp
  perlu pairing ulang. Sudah ditulis di `BACA-INI.txt`.

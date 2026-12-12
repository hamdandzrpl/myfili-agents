# Perbaikan pengiriman berkas & backup — 2026-12-12

Lanjutan `artifacts/2026-12-11-backup-lebih-simple.md`. Laporan ini menutup kasus
nyata dari panel: **data berubah, autobackup jalan, tapi tidak ada satu berkas pun
sampai**, dan ekspor Excel/gambar juga tidak sampai.

## Gejala di panel (dari `app-2026-12-11.log`)

| Bukti | Arti |
|---|---|
| 72 baris `[kirim]`, **0 sukses** | Semua kiriman gagal, bukan hanya berkas |
| `bad-request` pada pesan id 1 | Gagal sejak kiriman pertama, bukan setelah beberapa |
| `[wa] unexpected error in 'init queries'` tiap ~60 dtk | Sesi WhatsApp tidak sehat |
| `Over 2000 messages into the future!` + `Failed to decrypt ...` | Kunci sesi basi/tidak sinkron |
| `backup-kirim dilewati: bukan_jadwal_kirim` di 19:xx, 20:xx | Gerbang kirim hanya terbuka pukul 00:00 |
| 5 percobaan habis dalam 1,5 detik | Retry tanpa jeda |

## Tiga akar masalah dan perbaikannya

### 1. Retry tanpa jeda membuang berkas (kode)

`src/kirim/antrean.ts` dulu hanya mencatat jeda **setelah kirim sukses**. Saat gagal,
baris dicoba lagi tiap 500 ms; lima percobaan habis dalam ~1,5 detik lalu berkasnya
dibuang permanen. Gangguan sesi yang pulih dalam beberapa detik pun sudah cukup untuk
menghilangkan berkas.

Perbaikan:
- `tungguUlang` (peta id → waktu boleh coba lagi) + `tahanUlang()`.
- `jedaUlangMs()` tumbuh dua kali lipat: 15s, 30s, 60s, ... berhenti di 5 menit.
  Bisa ditimpa `KIRIM_ULANG_JEDA_MS` untuk uji.
- Batas percobaan tetap **5** supaya perilaku terbukti tidak berubah.

### 2. Kegagalan permanen tidak meninggalkan jejak (kode)

Dulu baris hanya ditandai terkirim lalu dilewati. User sudah diberi tahu "sedang
dikirim", lalu berkasnya hilang tanpa kabar.

Perbaikan:
- `catatGalat({ sumber: 'kirim:gagal_permanen', ... })` untuk jalur **teks maupun
  berkas** — terlihat lewat `status_sistem` / `lihat_galat`.
- Kabar ke dev tetap dicoba, tapi **tidak** boleh memicu kabar baru kalau ia sendiri
  gagal (`sudahPemberitahuan()` + `PENANDA_LAPOR`). Tanpa penjaga ini antrean berputar
  tanpa henti: pemberitahuan → gagal → pemberitahuan → ...

### 3. Gerbang kirim hanya pukul 00:00 (kode)

`jamKirimBackup()` default 24, dan implementasinya `jam % 24 === 0` — praktis hanya
pukul 00:00 WIB. Paket dibuat tiap jam tetapi tidak pernah terkirim.

Perbaikan (`src/backup/kirim-berkala.ts`):
- `jatuhTempoKirim(sekarang, catatan, jamKirim)` — "sudah lewat N jam sejak kiriman
  **sukses terakhir**". Jam berapa pun boleh. Toleransi 1 menit untuk jitter penjadwal.
- Belum pernah ada kiriman sukses → langsung boleh (server baru tidak menunggu 24 jam).
- `BACKUP_KIRIM_JAM` tetap 1..24; nilai tidak sah → 24 + peringatan.

### 4. Log boot menyesatkan (kode)

`paket tiap 1 jam (01:00)` dibaca sebagai "dibuat pukul 01:00". Sekarang:
`paket dicek tiap jam, simpan 24, kirim tiap 6 jam, ...`.

### 5. Detail galat WhatsApp hilang (kode)

Hanya `error.message` dicatat, jadi `bad-request` muncul tanpa sebab. Sekarang
`pesan(error)` ikut menyertakan `data=<kode WA>`, `kode=<errno>`, `status=<HTTP>` bila
ada. Diagnosis berikutnya cukup satu baris log.

### 6. Jeda 5 detik tetap diganti adaptif (kode)

Permintaan user: 5 detik terasa lambat, tapi takut ban kalau dihapus.

`src/kirim/antrean.ts` sekarang:
- dasar **1,2 detik** (`KIRIM_JEDA_MS`, bisa diubah);
- kalau satu nomor sudah dikirimi >3 kali dalam 1 menit, jeda berlipat otomatis
  1,2 → 2,4 → 4,8 → 5 detik (berhenti di 5 detik);
- `KIRIM_JEDA_ADAPTIF=0` mematikan pelipatan;
- pagar anti-ban sebenarnya tetap: **1 pesan/detik** dan **30 pesan/menit** global.

Bukti dari uji: jarak kiriman beruntun ke satu nomor = `1223, 1218, 2439, 4824` ms.

## Bukti

- Suite penuh: **2442 LULUS / 0 GAGAL / 7 DILEWATI** di **54 berkas** (baseline 2392), exit 0.
  Angka 2442 = 2431 + 11 cek `uji-antrean-adaptif.mjs` yang baru masuk daftar suite.
- Uji baru:
  - `test/uji-antrean-ulang.mjs` — 11 cek: tidak dihantam ulang, jeda tumbuh, pulih,
    habis percobaan tercatat, pemberitahuan tidak berputar.
  - `test/uji-antrean-adaptif.mjs` — 11 cek: balasan kedua ~1,2 dtk, banjir melipat
    sampai 4,8 dtk, nomor lain tidak ikut lambat, `KIRIM_JEDA_ADAPTIF=0` mematikan.
- `test/uji-memori.mjs` diperbaiki: ia **sudah gagal pada kode lama** (throttle global
  1/dtk + timer latar membuat hasilnya tidak deterministik) dan tidak terdaftar di
  suite. Sekarang lulus dan terdaftar.
- `npx vite build` sukses; boot nyata `/healthz` 200 dengan log
  `[backup] paket dicek tiap jam, simpan 24, kirim tiap 24 jam, hanya-jika-berubah=ya, paksa tiap 24 jam`.
- Paket upload: `cmd /c pack.cmd` exit 0 → `artifacts/pterodactyl-upload-2026-12-12.zip`
  (868,5 KB, 92 entry, `dist/` 6 file).

## Yang BUKAN bug kode

`bad-request` adalah teks galat mentah server WhatsApp
(`baileys/lib/WABinary/generic-utils.js:46`), bukan pesan dari kode kita. Artinya
WhatsApp menolak kiriman. Penyebabnya sesi `auth_state/` yang tidak sehat (dan
kemungkinan dua proses memakai nomor yang sama). Perbaikannya di panel, bukan di kode:
pastikan **satu container** saja, lalu hapus `auth_state/` dan pairing ulang sekali.

`auth_state/` **jangan** di-zip lalu dipulihkan: itu sesi hidup yang terus maju. Itu
sebabnya mode `ringkas` sengaja tidak memuatnya.

## Belum diuji

- Belum diuji di panel setelah perbaikan ini.
- Kiriman WhatsApp sungguhan belum diuji ulang (butuh sesi sehat di server).

## Langkah di panel (untuk user)

1. Upload `artifacts/pterodactyl-upload-2026-12-12.zip`, restart.
2. Pastikan **hanya satu container** memakai nomor itu.
3. Hapus `auth_state/` lewat File Manager, restart, lalu pairing ulang (QR / kode).
4. Di `.env`, set `BACKUP_KIRIM_JAM=1` kalau ingin paket baru langsung dikirim.
5. Uji: minta backup lewat chat → berkas `.abk` harus masuk. Lalu kirim pesan biasa;
   balasan kedua seharusnya terasa cepat (~1,2 detik), bukan 5 detik.

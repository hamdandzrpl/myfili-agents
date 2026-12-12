# Server mati setelah auto-pulih Sheets: diagnosis dan perbaikan (2026-12-12)

## Gejala di panel

```
[sheets] database kosong; pemulihan disiapkan dari sheet (usaha 1, 20261212-182659)
[pulih] rencana sheets ditemukan: 20261212-182659 (20 tabel)
[pulih] selesai; database lama disimpan di pembukuan.sebelum-pulih-20261212-182659.db

container@pterodactyl~ Server marked as offline...
```

Pemulihan **berhasil**. Yang gagal adalah langkah sesudahnya: proses berhenti tanpa satu
baris pun penjelasan.

## Diagnosis

### 1. Penukaran database bukan penyebabnya

Direproduksi lokal dengan kondisi panel: `data/pembukuan.db` ada tetapi kosong (`usaha` = 0),
staging `data/restore-sheets/<stamp>/pembukuan.db` berisi satu buku, `rencana.json` valid.

Hasil: `[pulih] selesai`, lalu server **hidup**, `/healthz` **200**. Jadi `pulihkan-boot.mjs`
sehat.

### 2. Penyebab: galat saat memuat `dist/server.mjs` DITELAN

`catat-log.mjs` memasang:

```js
process.on('uncaughtException', (error) => { catat(...); });   // hanya mencatat
process.on('unhandledRejection', (alasan) => { catat(...); }); // hanya mencatat
```

Begitu handler `uncaughtException` terpasang, Node **tidak lagi** mengakhiri proses dengan
galat. Tetapi galat pada `await import('./dist/server.mjs')` di top-level `boot.mjs` tetap
membuat modul boot gagal, dan **proses keluar dengan kode 0** — tanpa mencetak apa pun.

Dibuktikan dengan reproduksi minimal (sekarang jadi uji `test/uji-boot-galat.mjs` §2):

```
sebelum import
[tertangkap] gagal saat modul dimuat
exit=0            <-- tidak ada pesan galat, kode keluar 0
```

Inilah yang membuat panel menampilkan "Server marked as offline" tanpa sebab, dan membuat
penyebab aslinya **hanya** ada di `logs/galat-*.log` — bukan di console panel.

Karena galatnya tertelan, isi galat aslinya (yang akan menyebut modul mana yang gagal) tidak
pernah sampai ke kita. Tersangka paling masuk akal untuk panel: modul native
(`sharp`, `libsignal`) yang gagal dimuat di image Linux — tetapi **belum terbukti**, karena
pesannya hilang.

### 3. Catatan `logs/` di server

`catat-log.mjs` sebenarnya sudah menulis galat itu ke `logs/galat-YYYY-MM-DD.log`. Jadi
penyebab asli kemungkinan besar **sudah tercatat** di berkas itu pada boot yang gagal. Berkas
itu yang perlu dibaca (File Manager -> `logs/galat-2026-12-12.log`), bukan console.

## Perbaikan

| Berkas | Perubahan |
|---|---|
| `boot.mjs` | `await import('./dist/server.mjs')` dibungkus `try/catch`: galat dicetak lengkap ke console lalu `process.exit(1)`. Ditambah `[boot] memuat dist/server.mjs...` sebelum impor, jadi terlihat tahap mana yang berhenti. |
| `catat-log.mjs` | `uncaughtException`/`unhandledRejection` kini juga meneruskan satu baris `[fatal] ...` ke **stderr asli**, tidak hanya ke berkas. Handler tetap mencatat, jadi perilaku lama tidak berubah. |
| `catat-log.mjs` | `process.on('exit')` menulis `=== proses berhenti (kode N) ===`. Proses yang mati diam-diam sekarang meninggalkan kode keluar di log. |
| `test/uji-boot-galat.mjs` (baru) | 13 cek: galat terlihat + kode 1 + tercatat di log; bentuk lama terbukti keluar kode 0 (akar masalah); baris penutup kode keluar. |

Tidak ada perubahan skema DB, tidak ada dependency baru, tidak ada perubahan pada
`pulihkan-boot.mjs`.

## Bukti

- `test/uji-boot-galat.mjs`: **13 cek lulus, 0 gagal**.
- Suite penuh: **2615 LULUS / 0 GAGAL** (baseline 2602; +13).
- `npx vite build` sukses.
- Reproduksi lokal kondisi panel (DB lama kosong + staging 20 tabel): server **hidup**,
  `/healthz` **200** — membuktikan penukaran DB bukan penyebab.
- `pack.cmd` sukses: `artifacts/pterodactyl-upload-2026-12-12.zip` (939,8 KB, 100 entry).

## Yang perlu dilakukan di panel

1. Unggah zip baru, unarchive (timpa). `.env` dan `data/` tidak tersentuh.
2. Restart. Kalau masih mati, console sekarang akan menampilkan
   `[boot] gagal memuat dist/server.mjs: ...` dengan galat lengkap.
3. Kalau console tetap kosong, buka File Manager -> `logs/galat-2026-12-12.log`; baris
   `[fatal] ...` di sana menyebut penyebab aslinya.

## Belum terbukti

- Penyebab asli kegagalan memuat `dist/server.mjs` di image panel **belum diketahui** — hanya
  jalur pelaporannya yang diperbaiki. Setelah zip ini dipakai, pesan galatnya baru akan
  terlihat.
- Perbaikan ini belum diuji di panel.

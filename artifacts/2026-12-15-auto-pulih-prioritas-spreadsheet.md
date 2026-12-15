# Pemulihan otomatis Sheets: `BUKU_SHEETS_ID` kalah oleh penanda lokal

**Tanggal:** 2026-12-15
**Branch kerja:** `batas-expired` (jangan commit/push ke `main`)
**Status:** perbaikan kode + uji lokal **terbukti**; **belum diuji di panel** (Google tiruan).

## Masalah

User melaporkan panduan uji dummy di panel (`artifacts/data-dummy-2026-12-14/UJI-DI-PANEL.md`)
"file buatan dia aja ga jalan". User juga lupa memasang `BUKU_SHEETS_AUTO_PULIH=true` di `.env`
panel. Saat menyusun langkah manual, ditemukan **dua** hal yang menghalangi pemulihan dari
spreadsheet yang sudah berisi data.

## Bukti 1 — urutan prioritas spreadsheet tidak konsisten

- Sinkron: `pastikanSpreadsheet()` (`flue/apps/agent/src/buku/sheets/sinkron.ts` L482-517)
  memakai **`BUKU_SHEETS_ID` dari `.env` lebih dulu**, baru penanda `data/sheets.json`.
- Pemulihan otomatis: `autoPulihSheets()` (`flue/apps/agent/src/buku/sheets/auto-pulih.ts`
  L150-171, versi lama) membaca **penanda lokal lebih dulu**:
  `const sheetId = unik[0] || idSheetsDipaksa();`

Akibatnya, panel yang `data/sheets.json`-nya masih menunjuk spreadsheet lama (kosong atau sudah
dihapus) tetap mencoba memulihkan dari spreadsheet lama walau `BUKU_SHEETS_ID` sudah diganti ke
spreadsheet baru yang berisi data. Dibuktikan dengan `sandbox/cek-auto-pulih-prioritas.mjs`
(Google tiruan): penanda `sheet-lama-kosong` + env `sheet-baru-berisi-data` ->
`autoPulihSheets` mengembalikan `{ ok: false, kode: 'tidak_ditemukan',
alasan: 'Spreadsheet atau tab tidak ditemukan...' }` dan tidak ada `rencana.json`.

## Perbaikan

`flue/apps/agent/src/buku/sheets/auto-pulih.ts`: `autoPulihSheets()` kini memakai
`idSheetsDipaksa()` (`BUKU_SHEETS_ID`) lebih dulu, sama seperti `pastikanSpreadsheet()`.
Penanda lokal hanya dipakai kalau env kosong (perilaku lama dipertahankan: `spreadsheet_ganda`,
`tanpa_penanda`, dll.).

Uji baru bagian **4k** di `flue/apps/agent/test/uji-auto-pulih.mjs`: penanda lokal menunjuk
spreadsheet kosong, env menunjuk spreadsheet berisi data -> `autoPulihSheets()` `ok: true`,
`usaha_id` benar, dan penanda ditulis ulang ke ID dari env.

## Bukti 2 — sheet format lama multi-buku masih ditolak (`multi_buku`)

`pulihkanSheetLama()` (`auto-pulih.ts` L317-369) membaca tab `_data`/`Status` tanpa akhiran
(format sebelum commit `d959bd9`, 2026-12-13). Kalau tab `_data` memuat lebih dari satu baris
`usaha` (semua buku dulu ditulis ke satu tab), fungsi ini mengembalikan
`kode: 'multi_buku'`, `alasan: 'Tab _data memuat lebih dari satu usaha; belum didukung.'`
(L331-333). Sheet satu buku format lama **berhasil** dipulihkan (diuji lokal:
`sandbox/cek-auto-pulih-lama-murni.mjs` -> `ok: true`, `kode: 'siap'`).

**Belum diperbaiki** — apakah sheet asli user format lama multi-buku atau sudah punya tab
`_data#N` belum diketahui; perlu dilihat nama tab di spreadsheet. Kalau ternyata format lama
multi-buku, perlu keputusan desain terpisah (membagi baris per `usaha_id` dari satu tab `_data`).

## Bukti uji lokal

- `node test/uji-auto-pulih.mjs` -> **44 cek lulus, 0 gagal** (sebelumnya 41 cek; +3 cek 4k).
- `test\jalankan-semua-uji.cmd` -> exit 0, `SEMUA UJI PEMBUKUAN LULUS`.
- `npx vite build` sukses.
- Boot nyata `node boot.mjs` (WA/JADWAL/BUKU mati) -> `/healthz` **200 ok**.

## Yang belum terbukti

- Belum diuji dengan Google Sheets sungguhan maupun di panel Pterodactyl.
- Format tab spreadsheet pemilik belum diketahui (perlu bukti dari user).

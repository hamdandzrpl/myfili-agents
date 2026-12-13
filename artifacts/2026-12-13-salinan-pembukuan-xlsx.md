# Salinan pembukuan `.xlsx` ke WhatsApp pemilik

Tanggal: 2026-12-13 (sesi kesepuluh)
Status: **terbukti lokal, belum diuji di panel**

## 1. Masalah yang diselesaikan

Sebelum sesi ini, backup berjalan dua cara:

1. paket `.abk` tiap jam yang memuat `pembukuan.db` + `flue.db` + seluruh arsip chat (mahal,
   dan sudah diganti mode `memori` di sesi kesembilan), dan
2. cermin Google Sheets tiap 15 menit.

Cermin Sheets membuat data **hidup** di luar server, tetapi pemilik tidak punya salinan berkas
yang bisa dibuka tanpa masuk ke akun Google. Kalau akun/spreadsheet hilang atau rusak, tidak ada
berkas cadangan pembukuan yang berdiri sendiri.

Sesi ini menambah salinan ketiga: **berkas `.xlsx` hasil ekspor spreadsheet** yang dikirim ke
WhatsApp pemilik tiap 2 hari.

## 2. Keputusan rancangan

| Keputusan | Alasan |
|---|---|
| Sumber = spreadsheet cermin, bukan `pembukuan.db` | SQLite sudah bukan buku asli untuk pembukuan; yang dipakai pemilik adalah Sheets. Ekspor Drive menghasilkan berkas yang persis sama dengan yang dilihat pemilik. |
| Ekspor lewat `GET drive/v3/files/<id>/export?mimeType=...spreadsheetml.sheet` | API Drive yang sama yang sudah dipakai modul `google.ts`; tanpa dependency baru (cukup `fetch` + token JWT yang sudah ada). |
| Dikelompokkan **per spreadsheet**, bukan per buku | Satu spreadsheet boleh memuat beberapa buku (tab `_data#<id>`). Satu ekspor melayani semuanya → satu berkas, bukan berkas kembar. |
| Satu berkas per **pemilik** | Kalau dua buku dalam satu spreadsheet dimiliki nomor yang sama, tetap satu kiriman. |
| Gerbang jarak hari di `data/sheets.json` (`xlsx_terakhir`), bukan tabel `pengaturan` | Tabel `pengaturan` ikut sidik cermin; menulis penanda di sana membuat sidik berubah sendiri dan memicu sinkron palsu. |
| Penanda ditulis **setelah** berkas masuk antrean | Kalau antre gagal seluruhnya, tick berikutnya mencoba lagi alih-alih menunggu 2 hari. |
| Tidak ada kode impor XLSX | Pemulihan = pemilik membuka/impor `.xlsx` ke Google Sheets, lalu sinkron/pulihkan Sheets yang sudah ada. |
| Hanya **membaca** spreadsheet | Tidak ada satu pun penulisan balik ke Google dari modul ini. |

## 3. Berkas yang berubah

Baru:

- `flue/apps/agent/src/buku/sheets/xlsx.ts` — inti: `setiapHariXlsx()`, `simpanXlsx()`,
  `xlsxAktif()`, `logKonfigurasiXlsx()`, `kirimXlsxSemua()`, `kelompokkan()`,
  `kirimKelompok()`, `rawatXlsx()`, `namaBerkas()`.
- `flue/apps/agent/test/uji-sheets-xlsx.mjs` — 58 cek, Google tiruan.
- `artifacts/2026-12-13-salinan-pembukuan-xlsx.md` — laporan ini.

Diubah:

- `src/buku/sheets/google.ts` — `MIME_XLSX`, `eksporXlsx(id)` (fetch biner mentah, `supportsAllDrives=true`,
  batas 120 dtk, badan kosong → `galat_google`).
- `src/buku/sheets/penanda.ts` — `xlsx_terakhir?: string`.
- `src/buku/sheets/jadwal.ts` — `periksaJadwalXlsx()` (tiap jam menit 0, kunci
  `sheets-xlsx:<tanggal>-<jam>`), `jalankanXlsxSekarang()`.
- `src/jadwal.ts` — panggilan tiap tick + cabang `JADWAL_UJI=sheets-xlsx`.
- `src/tools/devtools.ts` — `jalan_job sheets-xlsx`.
- `src/app.ts` — satu baris log boot `[sheets] salinan .xlsx ...`.
- `src/devtools/status.ts` — `BACKUP_XLSX_HARI` masuk daftar env yang dipantau.
- `test/jalankan-semua-uji.cmd` — `uji-sheets-xlsx.mjs` terdaftar.

## 4. Alur satu kiriman

1. Tick penjadwal tiap menit. Hanya jalan kalau menit 0 (atau `awal` saat boot) dan
   `BUKU_SHEETS` nyala.
2. Kunci `sheets-xlsx:<tanggal>-<jam>` ditandai lebih dulu → restart di jam yang sama tidak
   menggandakan.
3. `kirimXlsxSemua()`: ambil semua buku pemilik, kelompokkan per `spreadsheetTersimpan(usaha_id)`.
   Buku tanpa spreadsheet dilaporkan `belum_ada_sheet` (tidak hilang diam-diam).
4. Per kelompok: kalau bukan `paksa` dan `xlsx_terakhir` masih di dalam `BACKUP_XLSX_HARI` hari,
   lewati (`belum_jatuh_tempo`) **tanpa memanggil Google** — tick per jam tidak boros kuota.
5. Ekspor Drive → tulis `data/ekspor/<usaha_id>/Pembukuan-<nama>-<YYYYMMDD>-<HHMM>.xlsx` lewat
   `tulisEkspor`.
6. `antreBerkas(pemilik_jid, ...)` → masuk antrean kirim yang sama dengan ekspor laporan.
7. Kalau minimal satu antrean sukses: tulis `xlsx_terakhir` untuk semua buku di kelompok itu, lalu
   `rawatXlsx()` membuang berkas `Pembukuan-*.xlsx` di luar `BACKUP_SIMPAN_XLSX` terbaru.
8. Kegagalan Google/berkas dikembalikan sebagai `{ok:false, kode, alasan}` dan dev diberi tahu
   satu kali lewat `periksaJadwalXlsx()`; penanda tidak dimajukan.

## 5. Env baru

| Env | Default | Batas | Arti |
|---|---|---|---|
| `BACKUP_XLSX_HARI` | 2 | 1..30 | Jarak hari antar kiriman `.xlsx`. Nilai tidak sah → 2 + peringatan. |
| `BACKUP_SIMPAN_XLSX` | 8 | 2..30 | Berapa berkas `Pembukuan-*.xlsx` disimpan per buku di server. |

Tanpa env apa pun, perilaku bawaan = kirim tiap 2 hari, simpan 8 berkas. Tidak ada env wajib baru.

## 6. Bukti

- `node test/uji-sheets-xlsx.mjs` → **58 LULUS / 0 GAGAL**. Cakupan: MIME + id ekspor benar,
  berkas ditulis di folder yang benar, antrean ke pemilik, tidak ada penulisan ke sheet, gerbang
  2 hari tanpa memanggil Google, `paksa`, dua buku satu spreadsheet = satu ekspor, `BUKU_SHEETS`
  mati, buku tanpa sheet, galat Google jadi `{ok:false,kode}` tanpa memajukan penanda, penjadwal
  per jam + kunci, retensi.
- `cmd /c test\jalankan-semua-uji.cmd` → **2835 LULUS / 0 GAGAL** (baseline sebelum sesi: 2777).
- `npx vite build` → sukses.
- Boot nyata `node boot.mjs` (`PORT`, `WA_ENABLED=false`, `BUKU_SHEETS=false`) → `/healthz` **200**
  dan log:
  ```
  [backup] memori tiap 2 hari (dicek tiap jam), simpan 8, kirim tiap 24 jam, ...
  [sheets] salinan .xlsx ke WhatsApp: mati (BUKU_SHEETS=false)
  ```

## 7. Yang belum terbukti

- **Belum diuji di panel.** Belum ada bukti berkas `.xlsx` benar-benar sampai ke WhatsApp pemilik
  dari server.
- **Belum dengan Google sungguhan.** Semua cek memakai Google tiruan. Ekspor Drive nyata baru
  terbukti pada pemakaian manual berikutnya (cermin Sheets sendiri sudah berhasil di panel
  2026-12-12).
- Pemulihan (impor `.xlsx` balik ke Sheets) belum dicoba pemilik.

## 8. Cara memverifikasi ulang

```powershell
cd "C:\Users\ACER\Downloads\agent project"
cmd /c sync.cmd
cd sandbox
node test/uji-sheets-xlsx.mjs
cmd /c test\jalankan-semua-uji.cmd
npx vite build
```

Uji job secara manual (di server, lewat chat nomor dev): `jalan_job` dengan nama `sheets-xlsx`.

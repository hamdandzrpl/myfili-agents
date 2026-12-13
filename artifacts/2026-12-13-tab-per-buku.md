# Cermin Sheets: tab per buku supaya beberapa buku tidak saling menimpa

Tanggal: 2026-12-13 (Asia/Jakarta)

## Gejala

Pemilik punya dua buku (`Toko` dan buku kedua). Setelah buku kedua dibuat, isi buku pertama
"hilang" dari Google Sheets. Database SQLite tetap utuh — yang hilang hanya salinan di sheet.

## Akar masalah

Dua hal bertemu:

1. `BUKU_SHEETS_ID` memaksa **semua** buku menulis ke **satu** spreadsheet.
2. `tulisTab()` mengosongkan **seluruh** tab sebelum menulis.

Jadi ketika buku kedua disinkronkan, ia menulis ke tab `_data` yang sama dan menghapus isi buku
pertama. Nama tab tidak memuat identitas buku, jadi tidak ada cara dua buku hidup berdampingan.

`BUKU_SHEETS_FOLDER_ID` (tiap buku punya spreadsheet sendiri) tidak bisa dipakai di panel ini:
service account tidak punya kuota Drive, sehingga `POST /v4/spreadsheets` selalu ditolak
`storageQuotaExceeded`.

## Perbaikan

Setiap buku menulis ke tabnya sendiri, memakai **id buku** (bukan namanya, karena nama bisa
diubah dan mengandung spasi):

| Tab | Isi |
|---|---|
| `Daftar` | peta id buku -> nama/pemilik/tipe/waktu sinkron; juga daftar buku yang dipulihkan saat boot |
| `_data#<id>` | salinan mentah satu baris = satu baris database (JSON) |
| `Buku#<id>` | jurnal rapi untuk dibaca manusia |
| `Rekap#<id>` | ringkasan bulanan + saldo kas |
| `Status#<id>` | waktu sinkron, jumlah baris, sidik isi data |

`Daftar` ditulis paling akhir setiap sinkron; `Status#<id>` tetap yang paling akhir per buku,
supaya pemulihan tidak pernah memakai sheet yang isinya belum lengkap.

### Migrasi otomatis dari sheet versi lama

Sheet lama hanya punya `_data`/`Buku`/`Rekap`/`Status` tanpa akhiran. Saat sinkron berikutnya,
tab itu **dipindahnamakan** (`gantiNamaTab`, satu `batchUpdate`), bukan diduplikasi, supaya
pemilik tidak melihat dua tab mirip.

**Pagar penting:** pemilik tab lama dibaca dulu dari isinya (`usaha_id` di `Status`, atau baris
`usaha` di `_data`). Tab lama hanya dipindahnamakan kalau pemiliknya **pasti** buku yang sedang
disinkronkan. Kalau tab lama milik buku lain, berisi beberapa buku sekaligus (sisa cermin versi
lama), atau tidak terbaca, tab itu **dibiarkan utuh** dan buku ini hanya membuat tabnya sendiri.
Tanpa pagar ini, buku kedua akan memindahnamakan `_data` milik buku pertama lalu menimpanya pada
sinkron yang sama — persis bug yang mau diperbaiki, cuma berpindah tempat.

### Pemulihan multi-buku

`terapkanPulihSheet()` sekarang menerima `number | number[]` dan membangun **satu** database
staging dari semua buku. Setiap buku dibaca dan diperiksa sendiri-sendiri (`siapkanBuku`), jadi
satu buku yang sheetnya tidak lengkap **dilewati** dan dilaporkan, sementara buku lain tetap
dipulihkan. Baris anak yatim dibuang per buku (`buangAnakYatim`), dan pagar hitungan
(`periksaHitungan`) tetap berlaku per buku. `rencana.json` memuat `usaha_ids`, `sidik_per_buku`,
dan `dilewati`.

Pemulihan otomatis saat boot (`auto-pulih.ts`) memakai tab `Daftar` untuk tahu ada berapa buku,
memeriksa pemilik tiap buku, dan memulihkan semuanya sekaligus. Sheet versi lama tanpa `Daftar`
jatuh ke `pulihkanSheetLama()` seperti sebelumnya.

## Bukti

- `test/uji-sheets.mjs`: **131 cek lulus / 0 gagal**, termasuk bagian 16 baru (dua buku dalam
  satu spreadsheet tidak saling menimpa, `Daftar` memuat keduanya, pemulihan mengembalikan
  keduanya, migrasi tab lama, dan tab milik buku lain tidak diklaim).
- `test/uji-auto-pulih.mjs`: **41 cek lulus / 0 gagal** (`multi_buku` -> `spreadsheet_ganda`,
  tab `Status#<id>`).
- Suite penuh `test/jalankan-semua-uji.cmd`: **SEMUA UJI PEMBUKUAN LULUS** (exit 0).
- `npx vite build` sukses; boot nyata `PORT`/`WA_ENABLED=false` -> `/healthz` 200.

Semua uji memakai Google tiruan (offline). **Belum diuji dengan Google sungguhan, belum di panel.**

## Berkas yang berubah

- Baru: `src/buku/sheets/tab.ts` (nama tab + `idDariTabStatus`), `src/buku/sheets/daftar.ts`
  (tab `Daftar`), `src/buku/sheets/data-tab.ts` (`uraiData`, memutus impor melingkar).
- `src/buku/sheets/sinkron.ts`: `pemilikTabLama`, `siapkanTab`, `tulisDaftar`, penulisan per buku,
  `bukuDiSpreadsheet`, `tabelGlobal`.
- `src/buku/sheets/pulihkan.ts`: `pilihTab` (cadangan tab lama), `siapkanBuku`, pemulihan
  multi-buku.
- `src/buku/sheets/auto-pulih.ts`: pemulihan per buku lewat `Daftar`.
- `src/buku/sheets/google.ts`: `gantiNamaTab`.
- `src/buku/sheets/penanda.ts`: `pemilik_jid`/`tipe_buku`/`nama`.
- `boot.mjs`, `pulihkan-boot.mjs`: log `usaha_ids` + `dilewati`.
- `src/tools/sheets.ts`: `status_sheets` menampilkan nama tab per buku.

Tidak ada dependency baru, tidak ada env baru, skema database tidak berubah.

## Tindakan di panel

Upload zip baru, unarchive (timpa), restart. Setelah boot, jalankan `sinkron_sheets` sekali
supaya tab per buku terbentuk dan tab lama dipindahnamakan. Buku pertama dan kedua harus muncul
bersamaan di spreadsheet yang sama.

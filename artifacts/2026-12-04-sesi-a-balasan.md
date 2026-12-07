# Sesi A — Balasan berstruktur + model jadi pemandu (2026-12-04)

Sesi prompt: tidak ada tool baru, tidak ada perubahan skema, gaji tidak disentuh.

## Yang berubah

Hanya **satu file sumber**: `src/agents/instruksi-buku.ts`.
Plus dua file uji: `test/stub-buku.mjs` dan `test/e2e-buku.mjs`.

### Blok baru `ATURAN_BALASAN`

Satu blok teks yang dipakai di **dua** tempat:

1. `ATURAN_UMUM` (dipakai `blokBuku`, yaitu saat buku sudah ada dan nomor berhak).
2. `blokBukuBelumAda()` (saat usahanya belum dibuat).

Dipakai di dua tempat karena keluhan "bot menanyakan PKP + jenis usaha + nama sekaligus"
terjadi justru **sebelum** buku ada, dan waktu itu `blokBuku` tidak masuk prompt sama sekali.
Kalau aturan hanya ditaruh di `ATURAN_UMUM`, gejalanya tidak akan berubah.

Isi blok:

| Bagian | Aturan |
|---|---|
| Format WhatsApp | tebal pakai SATU bintang, larangan dua bintang, larangan `#`, larangan tabel, daftar `-` maks 5 poin, maks satu emoji per paragraf (aturan emoji lama dipertahankan) |
| Struktur | inti 1-2 baris, rincian maks 5 poin hanya kalau perlu, satu penutup berisi tawaran langkah berikutnya, boleh panjang kalau user minta rincian, larangan pembuka basa-basi ("Tentu!"), larangan mengulang angka hasil tool |
| Satu pertanyaan | maksimal satu pertanyaan per balasan; kalau ada dua hal belum jelas, tanya yang paling penting dulu |
| Pemandu | setelah mencatat berhasil sebut SATU langkah berikutnya; buku baru dibuat -> pandu maks 3 langkah; jangan menawarkan fitur yang tidak diminta berulang |
| Istilah teknis | larangan menyebut PKP/NPWP/dagang-jasa-campuran/jurnal/debit/kredit/akun/database kecuali user memakainya lebih dulu |

### Perubahan kecil lain di file yang sama

- `blokBukuBelumAda`: dulu tertulis "jenis usaha dan status PKP boleh ditanyakan sekalian".
  Sekarang: **hanya tanya nama buku**, jenis/PKP/NPWP diisi nilai bawaan. Ini akar masalah
  nomor 3 di laporan user. Aman karena `atur_usaha` memang punya default:
  `jenis_usaha ?? 'campuran'`, `pkp ? 1 : 0`, `npwp` null (`src/tools/buku.ts:116-118`).
- `blokBukuBelumAda`: langkah saldo awal dijadikan satu pertanyaan dan panduan dibatasi 3 langkah.
- Baris "sebut nomor transaksi, jumlah, dan saldo kas" diperjelas: sebut sekali apa adanya,
  jangan diulang dengan kalimat lain (mendukung aturan larangan mengulang angka).

## Cara membuktikan

`test/stub-buku.mjs` (PROBE) sekarang melaporkan sidik aturan balasan. Caranya: memeriksa
system prompt yang benar-benar diterima model untuk potongan kalimat yang harus ada, lalu
mengembalikan daftar nama aturan yang ditemukan di field `balasan=`.

16 potongan diperiksa: format tebal, larangan bintang ganda, larangan `#`, larangan tabel,
batas 5 poin, struktur inti, struktur penutup, larangan basa-basi, larangan ulang angka,
satu pertanyaan, satu langkah pemandu, tiga langkah pemandu, larangan tawaran berulang,
jargon PKP, jargon database, dan syarat "user memakainya lebih dulu".

`test/e2e-buku.mjs` menambah **3 cek**:

1. `aturan balasan masuk prompt sebelum usaha ada` (7 aturan inti, termasuk jargon).
2. `aturan format + struktur + jargon masuk prompt pemilik` (16 aturan).
3. `aturan balasan tidak memakai dua bintang di instruksi` (penjaga regresi).

## Hasil uji

- Sebelum sesi: **999 cek** (993 LULUS + 6 DILEWATI karena Python tanpa openpyxl/Pillow/pypdf),
  0 gagal. Angka 999 lebih rendah dari 1036 di `STATUS.md` karena baseline dijalankan tanpa
  `DSH_PYTHON`; 6 cek validasi format dilewati.
- Sesudah, dengan `DSH_PYTHON` diarahkan ke venv berisi openpyxl/Pillow/pypdf:
  **1039 cek, 0 gagal, 0 dilewati**.
- Selisih dari 1036: **+3** cek baru. Tidak ada cek lama yang hilang.
- `npx vite build` sukses (`✓ built`).

## Yang belum terbukti

Perilaku model sungguhan. Sesi ini sengaja tidak memanggil model berbayar: yang dibuktikan
adalah **aturan benar-benar sampai ke prompt**, bukan bahwa model mematuhinya. Uji model
sungguhan tetap di sesi panel.

## Catatan untuk sesi berikutnya

- `docs/RENCANA-REVISI-2026-12-04.md` SESI B bergantung pada aturan "satu pertanyaan per
  balasan" dan larangan jargon; keduanya sekarang ada di `ATURAN_BALASAN` dan diuji.
- Kalau nanti muncul lagi `**tebal**` mentah di WhatsApp, periksa apakah blok `ATURAN_BALASAN`
  masih terpasang di `blokBuku` **dan** `blokBukuBelumAda`.

# Sesi E — satu nomor, banyak buku (2026-12-05)

**Status: selesai lokal, teruji di build produksi.** Fitur tetap di belakang
`BUKU_ENABLED` (default mati). Skema naik `user_version` 4 -> 5.

## Tujuan

Satu nomor WhatsApp boleh memiliki beberapa buku terpisah, misalnya "Toko Dbg"
(usaha) dan "Buku Pertanian" (pribadi). Data antar buku **tidak boleh tercampur**,
dan model harus mudah memilih serta menyebut buku yang aktif.

## Yang berubah

| Berkas | Perubahan | Alasan |
|---|---|---|
| `src/buku/db.ts` | `VERSI_SKEMA` 4 -> 5; `DDL` `usaha` tanpa `UNIQUE` + kolom `tipe_buku`; tabel baru `buku_aktif`; fungsi `migrasiUsahaMultiBuku()` | Hapus kunci satu-buku-per-nomor, simpan pilihan buku aktif |
| `src/buku/akun.ts` | `Usaha.tipe_buku`; `peranBuku()` baca `buku_aktif` dulu lalu jatuh ke buku pertama; `daftarBukuMilik()`, `pilihBuku()`, `aksesBuku().jumlah_buku` | Satu pintu pemilihan buku; semua tool lama tetap memakai `usaha_id` yang dikembalikan |
| `src/tools/buku.ts` | `atur_usaha` dapat `baru` + `tipe_buku`; tool baru `daftar_buku` dan `pilih_buku` | Buat buku kedua, lihat daftar, pindah buku |
| `src/agents/agent.ts` | Pasang `daftar_buku` untuk semua nomor terdaftar, `pilih_buku` kecuali karyawan; blok gaji menyebut nama buku | Karyawan terikat ke bukunya |
| `src/agents/instruksi-buku.ts` | Blok multi-buku: sebut buku aktif saat ambigu, larang pindah diam-diam, larang pindah transaksi antar buku; blok gaji menyebut buku | Aturan untuk model, bukan template balasan |
| `test/uji-multibuku.mjs` | **Baru**: 66 cek migrasi + isolasi | Bukti wajib |
| `test/fixture/usaha-lama-v3.db` | Salinan database v3 asli | Bahan uji migrasi |
| `test/bukti-migrasi.mjs` | **Baru**: cetak tabel sebelum/sesudah migrasi | Laporan artifacts |
| `test/uji-buku.mjs`, `uji-backup.mjs`, `uji-gaji.mjs` | Ekspektasi `user_version` 5 | Skema baru |
| `test/stub-buku.mjs` | Sidik blok pembukuan memakai kalimat baru | Blok instruksi berubah |

Tidak ada tabel/kolom berisi data yang dihapus, tidak ada nomor jurnal yang
diubah, dan tidak ada jalur tulis jurnal baru.

## Migrasi v4 -> v5

`usaha.pemilik_jid` dulu `UNIQUE`; UNIQUE tidak bisa dilepas tanpa membangun ulang
tabel. Langkah di `migrasiUsahaMultiBuku()`:

1. `PRAGMA foreign_keys = OFF` (SQLite tidak mengizinkannya di dalam transaksi).
2. `BEGIN IMMEDIATE`.
3. Buat `usaha_baru` tanpa UNIQUE + kolom `tipe_buku` (default `'usaha'`).
4. `INSERT INTO usaha_baru SELECT id, ... FROM usaha` — **id disalin apa adanya**.
5. `DROP TABLE usaha`, `ALTER TABLE usaha_baru RENAME TO usaha`, buat ulang index
   `usaha_pemilik`.
6. `PRAGMA foreign_key_check`; ada pelanggaran -> `ROLLBACK` + `BukuError`
   (`migrasi_gagal`), versi tidak diset. Tidak ada skema setengah jadi.
7. `COMMIT`, lalu `PRAGMA foreign_keys = ON`.

**Idempoten:** kalau kolom `tipe_buku` sudah ada, fungsi langsung kembali. Tabel
`buku_aktif` dibuat dengan `IF NOT EXISTS`.

## Bukti migrasi pada salinan database asli (v3, hasil Sesi D)

`node test/bukti-migrasi.mjs <db-lama> <db-hasil>` — output:

| Data         | Sebelum (v3)                | Sesudah (v5) |
| ------------ | --------------------------- | --- |
| user_version | 3                           | 5 |
| usaha        | 1                           | 1 |
| pengguna     | 1                           | 1 |
| akun         | 37                          | 37 |
| kategori     | 23                          | 23 |
| jurnal       | 2                           | 2 |
| jurnal_baris | 4                           | 4 |
| karyawan     | 0                           | 0 |
| faktur       | tidak ada                   | 0 |
| audit        | 5                           | 5 |
| saldo_kas    | 3875000                     | 3875000 |
| id usaha     | 1                           | 1 |
| nomor jurnal | S-2026-000001 T-2026-000002 | S-2026-000001 T-2026-000002 |

Satu-satunya perbedaan: `user_version` (3 -> 5) dan tabel `faktur` yang memang
dibuat `CREATE TABLE IF NOT EXISTS`. Tidak ada baris hilang, id tetap, nomor
jurnal tetap, saldo kas sama persis.

## Yang dibuktikan uji (`test/uji-multibuku.mjs`, 66 cek)

1. **Migrasi:** 16 cek — versi, jumlah baris tiap tabel, id usaha, nomor jurnal,
   saldo kas; migrasi kedua tidak mengubah skema/versi.
2. **Dua buku satu nomor:** buku kedua dibuat, ditandai `buku_baru`, langsung
   aktif, nama dobel ditolak, buku pribadi memakai 37 akun + 23 kategori yang sama.
3. **Isolasi antar buku:** tulis 1.000.000 di buku B -> laporan buku A tetap
   Rp3.875.000 dan tidak memuat transaksi itu; pindah ke B -> laporan memuat
   1 transaksi; neraca dan `konteksKeuangan` mengikuti buku aktif.
4. **Isolasi antar nomor:** nomor asing melihat 0 buku dan tidak bisa memilih;
   admin yang diundang ke buku B hanya melihat B, tidak bisa masuk A.
5. **Karyawan:** ditolak pindah buku (`karyawan_tidak_boleh_pindah`), tetap bisa
   melihat daftar.
6. **Ekspor:** mengikuti buku aktif; nama berkas dan angka buku A tidak memuat B.
7. **Gaji:** karyawan buku B hanya ada di B, buku A kosong.
8. **Perilaku lama:** tanpa baris `buku_aktif`, `peranBuku` jatuh ke buku pertama
   seperti sebelum Sesi E.
9. **Balance:** jurnal tiap buku tetap debit = kredit.
10. **Proses baru:** file bisa dibuka ulang, versi 5, dua buku terbaca.

## Hasil `jalankan-semua-uji.cmd`

- **1239 cek lolos, 0 gagal, 6 dilewati** (baseline Sesi D 1173 + 66 cek baru).
- Berkas uji jadi **16** (ditambah `uji-multibuku.mjs`; `bukti-migrasi.mjs` alat
  laporan, bukan uji otomatis).
- 6 yang dilewati adalah validasi format XLSX/PNG/PDF/ZIP lewat Python
  (`openpyxl`/`Pillow`/`pypdf` tidak terpasang di mesin ini), sama seperti sesi
  sebelumnya.

## Uji build produksi

- `npx vite build` sukses (`dist/server.mjs` 6.68 kB).
- `node boot.mjs` dengan `BUKU_DB` menunjuk **salinan** database v3, `WA_ENABLED=false`:
  `/healthz` -> 200; satu pesan lewat SDK -> model membalas daftar buku
  ("Toko Dbg (usaha) — kas Rp3.875.000 — *aktif*"); setelah itu `PRAGMA user_version`
  di file itu **5** dan `usaha.tipe_buku = 'usaha'`. Migrasi berjalan otomatis saat
  pembukuan pertama dipakai.

## Batasan yang masih berlaku

- **Belum diuji di panel Pterodactyl** dengan WhatsApp sungguhan. Bukti di atas
  dari build produksi lokal + SDK.
- Buku pribadi memakai COA/kategori yang sama dengan buku usaha (37 akun, 23
  kategori). COA khusus pribadi belum dibuat; itu di luar lingkup sesi ini.
- Laporan gabungan lintas buku (total semua buku sekaligus) belum ada. `daftar_buku`
  menampilkan saldo kas per buku, bukan laporan gabungan.
- Gaji tetap di belakang `BUKU_GAJI` terpisah.

## Cadangan sebelum perubahan

`artifacts/cadangan-2026-12-05/pembukuan-sebelum-sesi-e.db` (dan `dbg-sebelum-sesi-e.db`).

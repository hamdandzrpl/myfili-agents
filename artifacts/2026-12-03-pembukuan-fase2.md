# PEMBUKUAN FASE 2 — EKSPOR, BERKAS, JADWAL, DAN UTANG SESI 1

Tanggal: **2026-12-03**
Status: **Sesi 2 selesai lokal. Belum diuji di panel, belum dinyalakan untuk user sungguhan.**
Rencana induk: `artifacts/2026-12-03-pembukuan-rencana.md`.
Hasil Sesi 1: `artifacts/2026-12-03-pembukuan-fase1.md`.

## 0. Ringkas untuk sesi berikutnya

Sesi 2 menutup utang Sesi 1, menambah ekspor file, berkas keluar, dan rekap harian
terjadwal. **Gaji belum dikerjakan** (Sesi 3, sesuai perintah).

Prasyarat yang diminta user sudah dijalankan **sebelum** menambah kode:
`test/uji-buku.mjs` 139 cek lolos dan `test/e2e-buku.mjs` 20 cek lolos — tidak ada
regresi Sesi 1 saat Sesi 2 dimulai.

Hasil akhir: **603 cek, 0 gagal, 0 dilewati** di 8 berkas uji. Cara menjalankan:

```cmd
cmd /c sync.cmd
cd sandbox
npx vite build
test\jalankan-semua-uji.cmd
```

Untuk validasi XLSX/PNG/PDF, uji memakai Python dengan `openpyxl`, `Pillow`, dan `pypdf`.
Kalau Python bawaan PATH tidak punya paket itu, set `DSH_PYTHON` ke Python yang punya;
tanpa itu pemeriksaan format dilaporkan **DILEWATI** (bukan lulus diam-diam).

## 1. Yang dikerjakan

### A. Utang inti Sesi 1 (17 tool baru di `buku-admin.ts` + `ekspor_laporan`)

| Tool | Peran | Isi |
|---|---|---|
| `tambah_pengguna` | pemilik | Daftarkan nomor admin/akuntan/karyawan; nomor dinormalkan (`0812...`, `+62 812-...`, JID) |
| `daftar_pengguna` | pemilik/admin | Siapa yang punya akses (nomor disamarkan) |
| `lihat_usaha` | semua keuangan | Profil + jumlah akun/kategori/jurnal + saldo kas + jumlah jadwal |
| `status_setup` | pemilik/admin | Checklist wajib (usaha, kas, kategori, saldo awal) + disarankan (pengguna lain, tutup buku, jadwal) |
| `saldo_awal` | pemilik | Multi-akun, harus balance; selisih aset-vs-hutang otomatis jadi Modal; sekali saja |
| `transfer_kas` | semua keuangan | Pindah antar kas/bank; biaya admin opsional (Beban Administrasi Bank) |
| `buku_besar` | semua keuangan | Mutasi satu akun: saldo awal, tiap transaksi, total, saldo akhir |
| `daftar_jurnal` | semua keuangan | Jurnal satu periode + tanda dibalik/dikoreksi |
| `tutup_buku` | pemilik | Kunci satu bulan (pakai `periode.ts` yang sudah ada) |
| `buka_buku` | pemilik | Buka kembali; alasan wajib, tercatat di audit |
| `daftar_periode` | semua keuangan | Status tutup/buka tiap bulan |
| `periksa_buku` | pemilik | Balance, jurnal yatim, jurnal tidak balance, pembalik/koreksi yatim, duplikat, saldo negatif |
| `backup_sekarang` | pemilik | `VACUUM INTO` ke `data/backup/`, retensi 30 berkas |
| `panduan_pembukuan` | semua keuangan | Checklist prosedur (mulai, harian, tutup bulan, koreksi, ekspor) |
| `ekspor_laporan` | semua keuangan | XLSX/PDF/PNG/CSV/ZIP, langsung masuk antrean kirim |
| `jadwalkan_laporan` | pemilik | Jadwal rekap harian (jam/menit WIB, lampiran opsional) |
| `daftar_jadwal_buku` | semua keuangan | Jadwal tersimpan + status |
| `batal_jadwal_buku` | pemilik | Batalkan satu jadwal |

Ditambah `ekspor_laporan` yang juga tersedia untuk admin/akuntan. Total tool pembukuan: **28**.

### B. Ekspor

- `exceljs` 4.4.0 (XLSX), `pdfkit` 0.21.0 (PDF), `sharp` 0.35.6 (PNG) — **dipin persis**,
  di-install **hanya di `sandbox/`**, `package-lock.json` disalin balik ke `flue/apps/agent/`.
- CSV dan ZIP ditulis sendiri (tanpa dependency tambahan): CSV UTF-8 BOM + pemisah `;`,
  ZIP writer dengan CRC32 + deflate + nama entri `/`.
- `terbilang()` dan `terbilangRupiah()` di `src/buku/format.ts` (dipakai slip gaji nanti).
- Satu struktur `Dokumen` (`src/buku/dokumen.ts`) untuk semua format, jadi angka di XLSX/PDF/
  PNG/CSV mustahil berbeda dari laporan teks.

### C. Berkas keluar

- `outbox` di `data/agent.db` dapat kolom baru (`jenis`, `berkas`, `mime`, `nama`); migrasi
  `tambahKolom` membuat baris lama otomatis `jenis='teks'`.
- `antreBerkas()` + `pasangPengirimBerkas()` di `src/notifikasi.ts`; channel mengirim
  `document`/`image` dengan caption.
- Path safety di `src/buku/berkas.ts`: wajib di bawah `data/`, `realpath` diperiksa, backup dan
  `.db` diblokir, ekstensi harus cocok dengan jenis, batas 20 MB (dokumen) / 5 MB (gambar),
  file kosong ditolak. Diperiksa **dua kali**: saat antre dan saat kirim.

### D. Jadwal

- Tabel `jadwal_buku` + `kunci_job` (skema naik ke `user_version = 2`).
- `src/buku/jadwal.ts`: `REGISTRY` jenis + `periksaJadwalBuku()` + `jalankanJenisJadwalSekarang()`.
- `src/jadwal.ts` memanggil `periksaJadwalBuku()` tiap menit; `JADWAL_UJI=buku-rekap-harian`
  menjalankan rekap sekali saat boot.
- Rekap harian 20:00 WIB, kunci `harian:<usaha>:<tanggal>`; jendela toleransi 5 menit (kecuali
  catch-up); gagal 3x mematikan jadwal dan melapor ke dev.

### E. Uji

8 berkas, semuanya memakai data uji dan database sementara:

| Berkas | Cek | Isi |
|---|---:|---|
| `uji-buku.mjs` | 141 | Sesi 1 (mesin, jurnal, laporan, periode) + tabel baru |
| `uji-periksa-buku.mjs` | 15 | `periksa_buku` pada buku yang sengaja dirusak |
| `uji-buku-sesi2.mjs` | 153 | Semua tool A, terbilang, peran |
| `uji-ekspor.mjs` | 118 | XLSX (openpyxl), PNG (Pillow), PDF (pypdf), CSV, ZIP (zipfile), path safety, retry berkas |
| `uji-jadwal-buku.mjs` | 59 | Registry, jam WIB, idempotensi, catch-up, lampiran, gagal 3x |
| `uji-backup.mjs` | 35 | Backup, restore ke folder bersih, retensi, blokir kirim backup |
| `e2e-buku.mjs` | 50 | Model stub: setup → saldo awal → transfer → buku besar → periksa → ekspor → jadwal → tambah pengguna → tutup buku |
| `uji-panel.mjs` | 32 | Build produksi: `boot.mjs` + `SERVER_PORT`, flag mati/nyala, ekspor file, `JADWAL_UJI`, restart |

## 2. File yang ditambahkan / diubah

Baru:

```
flue/apps/agent/src/buku/pengguna.ts
flue/apps/agent/src/buku/administrasi.ts
flue/apps/agent/src/buku/dokumen.ts
flue/apps/agent/src/buku/berkas.ts
flue/apps/agent/src/buku/jadwal.ts
flue/apps/agent/src/buku/ekspor/xlsx.ts
flue/apps/agent/src/buku/ekspor/pdf.ts
flue/apps/agent/src/buku/ekspor/png.ts
flue/apps/agent/src/buku/ekspor/csv.ts
flue/apps/agent/src/buku/ekspor/zip.ts
flue/apps/agent/src/buku/ekspor/laporan.ts
flue/apps/agent/src/tools/buku-admin.ts
flue/apps/agent/test/uji-buku-sesi2.mjs
flue/apps/agent/test/uji-periksa-buku.mjs
flue/apps/agent/test/uji-ekspor.mjs
flue/apps/agent/test/uji-jadwal-buku.mjs
flue/apps/agent/test/uji-backup.mjs
flue/apps/agent/test/uji-panel.mjs
flue/apps/agent/test/jalankan-semua-uji.cmd
```

Diubah:

```
flue/apps/agent/package.json              + exceljs, pdfkit, sharp (pin persis)
flue/apps/agent/package-lock.json         hasil npm install di sandbox
flue/apps/agent/src/buku/db.ts            user_version 2, jadwal_buku, kunci_job, sudahJalan/tandaiJalan
flue/apps/agent/src/buku/akun.ts          daftarAkun, cariAkun, konteksPemilik, konteksKelola
flue/apps/agent/src/buku/format.ts        terbilang/terbilangRupiah; perbaikan -Rp0
flue/apps/agent/src/buku/laporan.ts       bukuBesar, daftarJurnal
flue/apps/agent/src/tools/buku.ts         + ekspor_laporan
flue/apps/agent/src/tools/buku-admin.ts   (baru, 17 tool)
flue/apps/agent/src/agents/agent.ts       pasang tool per peran (keuangan/kelola/pemilik)
flue/apps/agent/src/agents/instruksi-buku.ts  aturan ekspor + jadwal + saldo awal + transfer
flue/apps/agent/src/notifikasi.ts         antreBerkas, pasangPengirimBerkas, proses teks+berkas
flue/apps/agent/src/memori.ts             outbox: jenis/berkas/mime/nama + migrasi
flue/apps/agent/src/channels/whatsapp.ts  daftarkan pengirim berkas saat socket open
flue/apps/agent/src/jadwal.ts             panggil periksaJadwalBuku + JADWAL_UJI buku-*
flue/apps/agent/src/waktu.ts              jamMenitWib, hariMingguWib
flue/apps/agent/test/uji-buku.mjs         user_version 2 + tabel baru
flue/apps/agent/test/stub-buku.mjs        resep perintah Sesi 2
flue/apps/agent/test/e2e-buku.mjs         diperluas
```

Tidak diubah: `src/app.ts`, `src/server.ts`, `boot.mjs`, route agent, startup Pterodactyl,
`flue/packages/`, kontrak `DeliveredMessage`.

## 3. Angka uji yang dipakai sebagai bukti

Data uji `uji-ekspor.mjs` ("Toko Ekspor", saldo awal 1 Nov):

| Tahap | Nilai |
|---|---|
| Saldo awal | Kas Rp4.000.000 + Bank Rp6.000.000 |
| Transaksi 15 Nov | masuk Kas Rp2.450.000; keluar Rp450.000 (Persediaan), Rp125.000 (Transport), Rp300.000 (Konsumsi); masuk Bank Rp750.000 (Jasa) |
| Rekap 15 Nov | masuk **Rp3.200.000**, keluar **Rp875.000**, sisa kas **Rp12.325.000**, 5 transaksi |
| Laba rugi November | pendapatan Rp3.200.000, beban Rp425.000, laba bersih **Rp2.775.000** |

Angka-angka ini muncul di **CSV**, **PNG** (SVG yang diraster), **PDF** (dibaca pypdf), dan
**XLSX** (dibaca openpyxl) — uji membandingkannya dengan hasil `rekapHarian()`/`labaRugi()`,
bukan dengan angka yang ditulis ulang di uji.

Data uji `uji-backup.mjs` ("Toko Backup"): 5 jurnal, 13 baris, 7 audit, 37 akun, 23 kategori,
1 pengguna, saldo kas **Rp11.002.500**, debit = kredit **Rp12.497.500**. Setelah restore ke
folder bersih, **semua angka itu sama** dan database hasil restore bisa dipakai aplikasi
(`periksaBuku` tetap bersih).

## 4. Keputusan teknis yang diambil

Rinciannya di `docs/DECISIONS.md` (empat entri 2026-12-03):

1. Berkas keluar lewat outbox sendiri, bukan `DeliveredMessage`.
2. Ekspor memakai satu struktur `Dokumen` + lima renderer.
3. `exceljs`/`pdfkit`/`sharp` dipin dan di-import eksternal (bukan di-bundle).
4. Rekap harian memakai registry jenis + kunci idempotensi di database pembukuan.

## 5. Yang belum dibuktikan / batasan

- **Belum diuji di panel Pterodactyl.** `uji-panel.mjs` menjalankan `boot.mjs` + `SERVER_PORT`
  lokal dengan build produksi, bukan di container sungguhan.
- **Belum dengan model sungguhan.** Semua uji model memakai stub. Belum terbukti apakah model
  memilih jenis ekspor, format, dan argumen jadwal dengan benar pada percakapan nyata.
- **Berkas belum pernah terkirim lewat WhatsApp sungguhan.** Yang terbukti: baris antrean,
  pemanggilan pengirim saat socket `open`, retry setelah gagal, dan pemeriksaan path/ukuran
  ulang saat kirim.
- **PNG di panel belum diuji dengan font server.** Lokal memakai DejaVu/Liberation/Arial.
  Fallback: PDF (sudah jalan dan teruji).
- **`npm audit` setelah install: 5 advisory** (3 moderate, 2 high) dari
  `@modelcontextprotocol/*` (lewat `@flue/runtime`) dan `uuid` (lewat `exceljs`). Tidak ada dari
  `pdfkit`/`sharp`. Penambalan butuh downgrade framework, jadi **belum ditambal** dan dicatat.
- **Retensi berkas ekspor belum ada.** `data/ekspor/` tumbuh terus; rencana menyebut hapus
  setelah 30 hari, belum diimplementasikan.
- **Rate limit ekspor belum ada.** Rencana menyebut maks 10 ekspor/jam per user.
- **Verifikasi nomor karyawan (kode 6 digit) belum ada.** `tambah_pengguna` menandai
  `terverifikasi = 0`, tapi belum ada alur verifikasi; itu bagian Sesi 3 (slip gaji).
- **Gaji belum ada sama sekali** (Sesi 3).
- **`laba_rugi` masih memperlakukan semua pendapatan sebagai operasi**; `arus_kas` masih
  mengklasifikasi lewat tipe/kode akun (`15xx` investasi, `2105` pendanaan). Sama seperti
  Sesi 1.
- **Satu database = satu usaha.** Nomor pertama yang memanggil `atur_usaha` menjadi pemilik.

## 6. Jebakan yang ditemui di sesi ini (penting untuk sesi berikutnya)

1. **`spawnSync` + pipa stdio diblokir sandbox.** Uji yang butuh menjalankan proses anak
   (validasi Python, restore database) harus menulis hasil ke **berkas**, bukan membaca
   stdout. Kalau tidak, `status` jadi `null` dan hasilnya kosong tanpa pesan galat.
2. **Junction ke `node_modules` lalu menghapusnya mengosongkan `node_modules` asli di Windows.**
   Sudah terjadi di sesi ini; dipulihkan dengan `npm ci --ignore-scripts --cache .npm-cache`
   di `sandbox/`. Jangan membuat symlink/junction ke `node_modules` di uji.
3. **`VACUUM INTO` menolak menimpa berkas yang sudah ada.** Dua backup dalam detik yang sama
   bertabrakan namanya. Sekarang nama diberi akhiran `-2`, `-3`, dst.
4. **`Math.trunc(-0.5)` menghasilkan `-0`,** dan `Intl` mencetaknya `Rp-0`. Sudah diperbaiki
   di `rupiah()`/`angka()`.
5. **PDFKit memampatkan content stream (FlateDecode),** jadi mencari teks PDF mentah dengan
   `toString('latin1')` tidak menemukan apa pun. Pakai pypdf untuk mengekstrak teks.
6. **`run()` tool melewati validasi valibot.** Validasi skema hanya terjadi di runtime Flue.
   Karena itu setiap gerbang bisnis diulang **di dalam `run`** — dan uji harus memeriksa
   gerbang itu, bukan mengandalkan skema.
7. **Trigger append-only membuat database yang dirusak tidak bisa dibersihkan.** Uji
   `periksa_buku` pada buku rusak karena itu memakai **berkas uji terpisah**.
8. **`prosesAntrean()` dipicu sendiri oleh `antreKirim()`** dan berjalan asinkron; uji harus
   menunggu antrean kosong, bukan memanggilnya sekali.
9. **Skrip batch harus `cd` ke akar app, bukan folder skrip,** kalau ujinya butuh
   `node_modules`/`dist/`. Menaruh skrip di `test\` dan `cd /d "%~dp0"` membuat path uji jadi
   ganda dan semua uji "dilewati".
10. **PowerShell menulis BOM dengan `Set-Content -Encoding utf8`.** Untuk file app, tulis
    UTF-8 **tanpa** BOM (`UTF8Encoding($false)`). BOM di `package.json` merusak build dengan
    galat yang menyesatkan.
11. **Uji dengan tanggal mati akan busuk (time-rot).** `test/uji-jadwal.mjs` menulis
    `'2026-12-03 19:00'` sebagai "masa depan"; begitu tanggal itu lewat, tool yang **benar**
    menolaknya dan uji tampak gagal padahal kodenya tidak berubah. Sudah diperbaiki: waktu
    dihitung dari `Date.now()` + offset hari (`waktuWibMaju()`), dan nama hari diambil dari
    `Intl` berzona WIB (bukan `getUTCDay()`, yang bisa jatuh ke hari sebelumnya untuk tanggal
    ber-offset `+07:00`). Sesi berikutnya: **jangan menulis tanggal mati di uji.**

## 8. Verifikasi regresi terakhir

Dijalankan setelah semua perubahan selesai, dari `sandbox/`:

| Berkas uji | Cek | Hasil |
|---|---:|---|
| `uji-jina.mjs` | 39 | lolos |
| `uji-typing.mjs` | 6 | lolos |
| `uji-jadwal.mjs` | 38 | lolos (setelah perbaikan tanggal relatif) |
| `uji-memori.mjs` | 21 | lolos |
| `uji-buku.mjs` | 141 | lolos |
| `uji-buku-sesi2.mjs` | 153 | lolos |
| `uji-periksa-buku.mjs` | 15 | lolos |
| `uji-ekspor.mjs` | 118 | lolos |
| `uji-jadwal-buku.mjs` | 59 | lolos |
| `uji-backup.mjs` | 35 | lolos |
| `e2e-memori.mjs` | 33 | lolos |
| `e2e-jadwal.mjs` | 23 | lolos |
| `e2e-buku.mjs` | 50 | lolos |
| `uji-panel.mjs` | 32 | lolos |
| **Total** | **763** | **0 gagal** |

Artinya: Sesi 2 tidak merusak Sesi 1, memori, jadwal pengingat, maupun tool internet.

## 7. Langkah berikut

1. **Jangan lanjut ke gaji** sebelum pembukuan diuji di panel (lihat `docs/STATUS.md`
   "Langkah berikut" nomor 10).
2. Uji di panel urutannya: `BUKU_ENABLED=false` → pastikan mati; nyalakan → setup → saldo awal
   → transaksi → **kirim Excel** (ini yang belum pernah diuji sungguhan) → rekap PNG (cek font)
   → `JADWAL_UJI=buku-rekap-harian` → `backup_sekarang` lalu unduh DB-nya.
3. Kalau PNG jadi kotak di panel, pakai PDF dan catat di `artifacts/`.
4. Sesi 3 (gaji) baru dimulai setelah langkah 2 bersih.

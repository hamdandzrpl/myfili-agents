# PEMBUKUAN FASE 1 — MESIN + LAPORAN TEKS

Tanggal: **2026-12-03**
Status: **Sesi 1 selesai lokal. Belum diuji di panel, belum dinyalakan untuk user
sungguhan.**
Rencana induk: `artifacts/2026-12-03-pembukuan-rencana.md`.

## 1. Ruang lingkup yang dikerjakan

Sesi 1 hanya mesin dan laporan teks:

- Skema `data/pembukuan.db`, migrasi, audit append-only, periode, nomor urut.
- COA 37 akun + 23 kategori seed.
- Jurnal double-entry, posting, balance, reversal, koreksi.
- 10 tool inti: `atur_usaha`, `catat_transaksi`, `koreksi_transaksi`,
  `cari_transaksi`, `saldo_kas`, `rekap_harian`, `rekap_periode`, `laba_rugi`,
  `neraca`, `arus_kas`.
- Blok instruksi per peran di `src/agents/agent.ts`.
- Feature flag `BUKU_ENABLED` (default **false**).
- Uji unit `test/uji-buku.mjs` dan e2e model stub `test/e2e-buku.mjs`.

**Tidak dikerjakan (sesuai perintah):** ekspor XLSX/PDF/PNG/CSV, pengirim file,
outbox file, channel, jadwal pembukuan, gaji, `tambah_pengguna`, `saldo_awal`,
`transfer_kas`, `buku_besar`, `daftar_jurnal`, tool tutup/buka buku.

## 2. File yang ditambahkan / diubah

Baru:

```
flue/apps/agent/src/buku/db.ts
flue/apps/agent/src/buku/akun.ts
flue/apps/agent/src/buku/jurnal.ts
flue/apps/agent/src/buku/periode.ts
flue/apps/agent/src/buku/laporan.ts
flue/apps/agent/src/buku/format.ts
flue/apps/agent/src/tools/buku.ts
flue/apps/agent/src/agents/instruksi-buku.ts
flue/apps/agent/test/uji-buku.mjs
flue/apps/agent/test/stub-buku.mjs
flue/apps/agent/test/e2e-buku.mjs
```

Diubah:

```
flue/apps/agent/src/agents/agent.ts       pasang tool + instruksi per peran
flue/apps/agent/src/waktu.ts              tambah tanggalWib()
flue/apps/agent/.env.example              BUKU_ENABLED, BUKU_DB
flue/apps/agent/.gitignore                komentar data/pembukuan.db
```

Tidak diubah: `src/app.ts`, `src/server.ts`, `src/channels/whatsapp.ts`,
`boot.mjs`, route agent, startup Pterodactyl, `flue/packages/`.
Tidak ada dependency baru; `npm install` tidak dipanggil.

## 3. Skema dan aturan data

Database: `data/pembukuan.db` (bisa dioverride `BUKU_DB`). Dibuat otomatis saat
modul pertama dipakai. `PRAGMA user_version = 1`, WAL, `foreign_keys=ON`,
`busy_timeout=5000`.

Tabel: `usaha`, `pengguna`, `akun`, `kategori`, `jurnal`, `jurnal_baris`,
`audit`, `periode`, `nomor_urut`, `pengaturan`.

Aturan yang dipegang:

- Uang **integer rupiah**. Tidak ada float.
- `tanggal` = `YYYY-MM-DD` kalender WIB. Timestamp teknis = ISO UTC.
- `jurnal.status` = `final` (belum ada draft/batal di Sesi 1).
- `jurnal.nomor` = `T-YYYY-NNNNNN`, pembalik `B-...`, koreksi `K-...`.
- `kunci_unik` unik per usaha untuk idempotensi.
- Trigger SQLite menolak UPDATE/DELETE `jurnal_baris`, DELETE `jurnal`, dan
  UPDATE/DELETE `audit`.
- Koreksi = jurnal pembalik + entri baru. Baris asli tidak pernah diubah.
- Periode tertutup menolak entri baru. Buka kembali wajib alasan dan tercatat di
  audit.
- `denganTransaksi()` memakai `BEGIN IMMEDIATE`; posting + audit + nomor urut
  selalu satu transaksi.

### COA dan kategori

- 37 akun: aset 8, liabilitas 5, ekuitas 3, pendapatan 4, HPP 1, beban 16.
- 3 akun kas: Kas (1101), Bank (1102), QRIS/E-wallet (1103).
- Kas default disimpan di `pengaturan` = `1101`.
- 23 kategori: 4 masuk (Penjualan, Pendapatan Jasa, Pendapatan Lain-lain, Modal)
  dan 19 keluar (Transport, Listrik/Air, Telepon/Internet, Sewa, Gaji, THR, BPJS,
  Perlengkapan/ATK, Konsumsi, Pengiriman, Pemasaran, Administrasi Bank, Pajak,
  Penyusutan, Beban Lain-lain, HPP, Pembelian, Peralatan, Prive).
- Resolusi kategori deterministik: cocok nama/alias; kalau ambigu, tool
  mengembalikan `pilihan` dan tidak menebak.
- Resolusi akun kas hanya cocok kode/nama persis atau nama akun memuat kata
  kueri. Arah sebaliknya sengaja tidak dipakai supaya "Bank Syariah" tidak
  diam-diam menjadi "Bank".

## 4. Tool dan peran

Tool terpasang lewat `aksesBuku(jid)` di `src/agents/agent.ts`:

| Peran | Tool pembukuan |
|---|---|
| Pemilik | 10 tool (termasuk `atur_usaha` untuk ubah profil) |
| Admin / akuntan | 9 tool keuangan (tanpa `atur_usaha`) |
| Karyawan | 0 |
| Nomor asing | 0 |
| Sebelum usaha ada | hanya `atur_usaha` |
| `BUKU_ENABLED=false` | 0 (dan tidak membuka database pembukuan) |

Pengecekan peran diulang di dalam `run` (`konteksKeuangan`) sebagai pertahanan
kedua, bukan hanya di pemasangan tool.

Tool mengembalikan `{ ok: false, kode, alasan, pilihan? }` untuk kesalahan bisnis.
Model diinstruksikan tidak mengaku mencatat kalau `ok` bukan `true`, dan tidak
menghitung total sendiri. Field `teks` pada tool laporan adalah representasi
angka yang sudah dihitung tool, bukan balasan otomatis; model tetap memilih
kapan memanggil tool dan bagaimana menyampaikannya ke user.

## 5. Hasil uji

### 5.1 Unit — `test/uji-buku.mjs`

**139 cek, 0 gagal.**

Data uji: usaha "Toko Uji", pemilik `628111222333@s.whatsapp.net`, nomor asing
`628999888777@s.whatsapp.net`, karyawan uji `628777666555@s.whatsapp.net`.
Database sementara `data/uji-buku.db`, dihapus setelah uji.

Angka utama:

| Tahap | Jurnal | Total kas | Pendapatan | HPP | Beban | Laba bersih |
|---|---:|---:|---:|---:|---:|---:|
| Setelah 9 transaksi | 9 | Rp8.600.000 | Rp5.750.000 | Rp300.000 | Rp1.850.000 | Rp3.600.000 |
| Setelah koreksi T-2026-000003 | 14 | Rp8.500.000 | Rp5.750.000 | Rp300.000 | Rp1.950.000 | Rp3.500.000 |

Rincian yang lolos:

- Skema 10 tabel, `user_version=1`.
- Seed 37 akun, 3 akun kas, 23 kategori, kas default 1101, seed idempoten.
- 9 jurnal balance: debit = kredit = Rp12.900.000; nomor berurutan
  `T-2026-000001` sampai `T-2026-000009`.
- Saldo sebelum koreksi: Kas Rp5.850.000, Bank Rp2.000.000,
  QRIS/E-wallet Rp750.000, total Rp8.600.000.
- Rekap 15 November sebelum koreksi: masuk Rp5.750.000, keluar Rp2.150.000,
  sisa Rp8.600.000, 8 transaksi, pengeluaran terbesar Beban Gaji Rp1.000.000.
- Laba rugi November sebelum koreksi: laba kotor Rp5.450.000, laba bersih
  Rp3.600.000.
- Neraca 15 November: aset Rp8.600.000 = liabilitas Rp0 + ekuitas
  Rp8.600.000 (modal Rp5.000.000 + laba berjalan Rp3.600.000), balance.
- Arus kas November: operasi Rp3.600.000, pendanaan Rp5.000.000, saldo akhir
  Rp8.600.000, selisih 0.
- Duplikat: transaksi sama pada tanggal sama ditolak; setelah
  `izinkan_duplikat: true` diterima.
- Idempotensi: `kunci_unik` yang sama menulis satu jurnal dan mengembalikan
  nomor yang sama.
- Koreksi `T-2026-000003` Rp150.000 -> Rp250.000:
  pembalik `B-2026-000013`, entri baru `K-2026-000014`; baris asli tetap
  Rp150.000; balance tetap; total jurnal 14.
- Setelah koreksi: rekap 15 November masuk Rp5.900.000, keluar Rp2.400.000,
  sisa Rp8.500.000, 10 transaksi; rekap periode masuk Rp10.900.000, keluar
  Rp2.400.000, neto Rp8.500.000, 11 transaksi.
- Setelah koreksi: laba bersih Rp3.500.000; Beban Transport Rp250.000; neraca
  aset Rp8.500.000, balance.
- Arus kas setelah koreksi: operasi Rp3.500.000, masuk bruto Rp10.900.000,
  keluar bruto Rp2.400.000, saldo akhir Rp8.500.000.
- Arus kas investasi Desember: beli peralatan Rp200.000 -> investasi
  -Rp200.000; operasi -Rp150.000; saldo akhir Rp8.150.000.
- Koreksi dua kali ditolak `sudah_dikoreksi`; koreksi tanpa perubahan ditolak
  `tanpa_perubahan`.
- Kategori/akun kas asing ditolak dengan daftar pilihan; tanggal 31 Februari
  ditolak.
- Trigger: baris jurnal tidak bisa diubah/dihapus, jurnal tidak bisa dihapus,
  audit tidak bisa diubah.
- Periode November ditutup -> entri 20 November ditolak `periode_tertutup`;
  buka kembali tanpa alasan ditolak; buka dengan alasan diterima; audit
  mencatat `periode:tutup` dan `periode:buka`.
- Saldo "sekarang" dibatasi hari ini WIB; uji memakai tanggal eksplisit supaya
  hasilnya tidak berubah tergantung tanggal dijalankan. Transaksi bertanggal
  masa depan terlihat lewat argumen tanggal.

### 5.2 E2E model stub — `test/e2e-buku.mjs`

**20 cek, 0 gagal.** Memakai `dist/server.mjs`, `BUKU_ENABLED=true` per proses,
database sementara `e2e-buku/data/pembukuan.db`.

- Sebelum setup: hanya `atur_usaha` yang terpasang; blok instruksi
  `belum_ada`.
- `atur_usaha` dipanggil model -> `{ok:true, jumlah_akun:37, jumlah_kategori:23}`.
- Setelah setup: pemilik mendapat 10 tool pembukuan dan blok instruksi
  `terdaftar`.
- Nomor asing: `buku_tools=-`, blok instruksi `tidak_terdaftar`.
- `catat_transaksi` lewat model -> `T-2026-000001`, Rp1.000.000, kategori
  Penjualan.
- `laba_rugi` lewat model -> laba bersih Rp1.000.000.
- Database: 1 usaha, 1 pengguna (pemilik), 37 akun, 23 kategori, 1 jurnal,
  2 baris, debit = kredit = Rp1.000.000.

### 5.3 Build

`npx vite build` di `sandbox/`: **sukses**, 34 modul.

```
dist/app.mjs                   5,83 kB
dist/server.mjs                6,53 kB
dist/providers-*.mjs         211,65 kB
```

Warning `[MODULE_LEVEL_DIRECTIVE] use agent` muncul dari rolldown dan sudah ada
sebelum perubahan ini; build tetap sukses.

## 6. Cara menjalankan uji

Dari root workspace:

```cmd
cmd /c sync.cmd
cd sandbox
npx vite build
node test/uji-buku.mjs
node test/e2e-buku.mjs
```

- `uji-buku.mjs` tidak butuh jaringan/model; memakai `data/uji-buku.db` dan
  menghapusnya setelah selesai.
- `e2e-buku.mjs` menyalakan stub model di port 4015 dan server di port 5016;
  hasil sementara di `sandbox/e2e-buku/` (log + database uji) boleh dihapus.
- Uji pembukuan **menyalakan `BUKU_ENABLED=true` hanya di proses uji**. Default
  produksi tetap `false` di `.env.example`.
- Jangan menjalankan uji dengan `data/pembukuan.db` milik klien. Kedua uji
  memakai file terpisah.

## 7. Yang belum dibuktikan / batasan

- Belum diuji di panel Pterodactyl, belum dengan model sungguhan.
- Belum ada ekspor XLSX/PDF/PNG/CSV, file keluar, channel file, jadwal
  pembukuan, gaji, atau slip.
- Belum ada tool `tambah_pengguna`; peran admin/akuntan/karyawan sudah dikenali
  skema dan gerbang akses, tetapi belum bisa ditambahkan lewat chat.
- Belum ada tool `saldo_awal`. Saldo awal dicatat sebagai transaksi masuk
  kategori `Modal` (di instruksi).
- Satu database = satu usaha. Nomor pertama yang memanggil `atur_usaha`
  menjadi pemilik; jangan nyalakan flag untuk user sungguhan sebelum alur
  onboarding dikontrol.
- `laba_rugi` memperlakukan semua pendapatan sebagai operasi; belum memisahkan
  pendapatan/beban lain-lain.
- `arus_kas` memakai metode langsung dengan klasifikasi tipe/kode akun
  (`15xx` = investasi, `2105` = pendanaan, sisanya operasi/pendanaan).
- Koreksi default memakai tanggal jurnal asli. Kalau argumen tanggal diisi,
  reversal dan entri baru memakai tanggal itu. Kalau periodenya tertutup,
  periode harus dibuka dulu (pemilik + alasan).
- Belum ada draft jurnal; semua entri langsung `final`.
- Backup/restore `data/pembukuan.db` belum diuji.

## 8. Catatan git dan kebersihan

- Working tree `flue/` **sudah kotor sebelum sesi ini** (rename
  `apps/pembukuan` -> `apps/agent`, file memori/jadwal dari sesi sebelumnya,
  `flue.zip`/`fl.zip`). Karena itu `git -C flue diff` menampilkan perubahan
  lama + baru dan bukan ukuran bersih untuk sesi ini.
- Perubahan sesi ini terbatas pada daftar di bagian 2. Tidak ada perubahan di
  `flue/packages/`, `node_modules/`, `dist/` manual, `boot.mjs`, `src/app.ts`,
  `src/server.ts`, `src/channels/whatsapp.ts`, atau startup Pterodactyl.
- Tidak ada dependency baru dan tidak ada `npm install`. Diff `package.json`
  yang terlihat berasal dari sesi sebelumnya (rename paket + `qrcode-terminal`).

## 9. Langkah berikut (Sesi 2)

1. Baca dokumen ini dan jalankan ulang `test/uji-buku.mjs` sebelum menambah kode.
2. Minta izin user untuk `exceljs` + `pdfkit` (+ `sharp` eksplisit) sebelum
   menulis ekspor.
3. Implementasikan ekspor XLSX/PDF/PNG/CSV, `antreBerkas`, pengirim file di
   channel, dan uji validasi file.
4. Tambah rekap harian terjadwal (`jadwal_buku`) dengan kunci idempotensi.
5. Uji di panel dengan data uji, backup/restore, baru pertimbangkan
   `BUKU_ENABLED=true` untuk user sungguhan.
6. Gaji tetap di Sesi 3; jangan dicampur dengan ekspor.
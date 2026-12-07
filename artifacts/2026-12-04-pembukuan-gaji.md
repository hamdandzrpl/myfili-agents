# PEMBUKUAN FASE 3 — GAJI

Tanggal: **2026-12-04**
Status: **Sesi 3 selesai lokal. Belum diuji di panel, belum dinyalakan untuk user sungguhan.**
Rencana induk: `artifacts/2026-12-03-pembukuan-rencana.md`.
Hasil Sesi 1: `artifacts/2026-12-03-pembukuan-fase1.md`.
Hasil Sesi 2: `artifacts/2026-12-03-pembukuan-fase2.md`.

## 0. Ringkas untuk sesi berikutnya

Sesi 3 mengerjakan gaji sesuai scope yang diminta: karyawan, komponen gaji, absensi, lembur,
pinjaman, `jalankan_gaji` (pratinjau), `konfirmasi_gaji` (pemilik), jurnal gaji, BPJS/PPh 21
estimasi/manual, slip PDF/PNG, `kirim_slip` hanya ke JID terverifikasi, `verifikasi_karyawan`,
`slip_saya`, `pinjaman_saya`, plus `uji-gaji.mjs` dan `e2e-gaji.mjs`.

**Prasyarat dijalankan lebih dulu dan lulus** sebelum menambah kode: `test/jalankan-semua-uji.cmd`
dari Sesi 2 -> **603 cek, 0 gagal**, dengan validasi Python (openpyxl/Pillow/pypdf) aktif. Itu
mencakup `tambah_pengguna`, pengirim file PDF/PNG, dan ekspor. Tidak ada perbaikan yang perlu
dilakukan pada Sesi 2.

Hasil akhir: **814 cek, 0 gagal, 0 dilewati** di 10 berkas uji.

```cmd
cmd /c sync.cmd
cd sandbox
npx vite build
test\jalankan-semua-uji.cmd
```

Kalau Python bawaan PATH tidak punya `openpyxl`/`Pillow`/`pypdf`, set `DSH_PYTHON`. Tanpa itu,
validasi format dilaporkan **DILEWATI** (bukan lulus diam-diam).

## 1. Keputusan yang ditanyakan ke user lebih dulu

Tiga hal tidak jelas dari dokumen dan **tidak ditebak**:

| Pertanyaan | Jawaban user | Akibat |
|---|---|---|
| Flag gaji terpisah atau ikut `BUKU_ENABLED`? | **Flag terpisah `BUKU_GAJI`** | `gajiAktif()` di `db.ts`; gaji tidak menyala kalau pembukuan mati |
| Kapan kode verifikasi boleh dikirim? | **Hanya setelah karyawan menghubungi bot** | `verifikasi_karyawan` tanpa parameter nomor; tidak ada cold message |
| Default PPh 21 kalau tidak diisi? | **0% + isi manual, label estimasi** | PPh 21 hanya dari `penyesuaian`; tidak ada tarif karangan |

## 2. Yang dikerjakan

### A. Skema (`user_version = 3`)

Tujuh tabel baru, semuanya `CREATE TABLE IF NOT EXISTS` (migrasi aman diulang, tidak ada kolom
lama yang diubah atau dihapus):

| Tabel | Isi |
|---|---|
| `karyawan` | nama, jid, nip, jabatan, tanggal_masuk, tipe, gaji_pokok, tunjangan_tetap, tarif_lembur, status_ptkp, rekening, aktif |
| `komponen_gaji` | komponen berulang (skema disiapkan; tool-nya belum ada) |
| `absensi` | per karyawan per tanggal: status, jam masuk/keluar, lembur_menit |
| `pinjaman` | pokok, sisa, cicilan_per_bulan, status |
| `payroll` | satu run per periode, unik `(usaha_id, periode)`, nomor `G-YYYY-MM`, `jurnal_id` |
| `payroll_baris` | rincian per karyawan (semua komponen + neto) |
| `verifikasi_kode` | hash kode per JID, kedaluwarsa, percobaan |

Tabel Sesi 1/2 (`usaha`, `akun`, `jurnal`, `jurnal_baris`, `audit`, `periode`, `jadwal_buku`,
`kunci_job`, dst.) **tidak berubah** dan tetap terbaca. Uji memeriksa keduanya.

### B. Mesin gaji (`src/buku/gaji.ts`)

- `tambahKaryawan` / `ubahKaryawan` / `cariKaryawan` (cocok id, NIP, nama persis, lalu nama
  memuat; kalau ambigu kembalikan pilihan).
- `catatAbsensi` (satu hari atau rentang, status hadir/izin/sakit/alfa/cuti/libur),
  `catatLembur` (jam -> menit, sekaligus menandai hadir).
- `catatPinjaman`, `pinjamanAktif`, `totalSisaPinjaman`.
- `hitungGaji` — **pratinjau, tidak menulis apa pun**.
- `konfirmasiGaji` — menulis `payroll` + `payroll_baris` + jurnal dalam **satu transaksi**,
  mengurangi sisa pinjaman, mencatat audit.
- `rekapGaji`, `payrollPeriode`, `barisPayroll`, `barisPayrollKaryawan`, `daftarPayroll`.
- `buatKodeVerifikasi`, `verifikasiKode`, `statusVerifikasi`, `karyawanDariJid`,
  `karyawanTerverifikasi`, `ringkasKaryawan`.

**Rumus yang dipakai** (semua integer rupiah):

```
lembur        = (tarif_lembur atau round(pokok/173*1.5)) * menit / 60
bruto         = pokok + tunjangan_tetap + lembur
dasar_bpjs    = min(pokok + tunjangan_tetap, batas_upah)      batas default 10.000.000
bpjs_karyawan = round(dasar_bpjs * 400 / 10000)                4,00 %
bpjs_pemberi  = round(dasar_bpjs * 1024 / 10000)               10,24 %
pot_absensi   = round(pokok / hari_kerja) * hari_alfa          hari_kerja default 25
pinjaman      = min(cicilan, sisa, sisa_setelah_potongan_lain)
pph21         = penyesuaian manual, default 0
neto          = bruto - (pot_absensi + pinjaman + bpjs_karyawan + pph21 + potongan_lain)
```

### C. Jurnal gaji

Satu jurnal per run, keterangan `Gaji <Bulan> <Tahun>`, `kunci_unik = payroll:<periode>`:

| Sisi | Akun | Nilai |
|---|---|---|
| Debit | `6101` Beban Gaji | bruto − potongan absensi |
| Debit | `6103` Beban BPJS | BPJS pemberi |
| Kredit | `2102` Hutang Gaji | total neto |
| Kredit | `2103` Hutang Pajak | total PPh 21 |
| Kredit | `2104` Hutang BPJS | BPJS karyawan + pemberi |
| Kredit | `1202` Piutang Karyawan | potongan pinjaman |
| Kredit | `2106` Hutang Lain-lain | potongan lain |

Debit = kredit secara konstruksi; baris nol dilewati. Uji memeriksa `cekBalance` dan setiap
kredit terhadap totalnya.

### D. Slip (`src/buku/slip.ts`, `src/buku/ekspor/slip.ts`)

- Memakai struktur `Dokumen` yang sama dengan laporan; render lewat `renderPdf`/`renderPng`.
- Isi: identitas (nama, jabatan, NIP, periode, kehadiran, nomor slip), tabel Pendapatan,
  tabel Potongan, ringkasan bruto/potongan/neto, terbilang, catatan "estimasi".
- **Tidak memuat nomor rekening** — diperiksa di isi dokumen, teks tool, dan audit.
- Nama berkas `Slip-Gaji_<periode>_<Nama>.pdf|png` (ASCII-safe, dipakai juga oleh WhatsApp).

### E. Tool (`src/tools/gaji.ts`, 14 tool)

| Tool | Pemilik | Admin | Karyawan |
|---|:--:|:--:|:--:|
| `tambah_karyawan`, `ubah_karyawan` | ya | ya | — |
| `daftar_karyawan`, `catat_absensi`, `catat_lembur`, `jalankan_gaji`, `rekap_gaji`, `slip_gaji` | ya | ya | — |
| `catat_pinjaman`, `konfirmasi_gaji`, `kirim_slip` | ya | — | — |
| `verifikasi_karyawan`, `slip_saya`, `pinjaman_saya` | ya | ya | ya (selalu milik sendiri) |

Gerbang peran diulang **di dalam `run`**, bukan hanya saat pemasangan tool.

### F. Instruksi (`src/agents/instruksi-buku.ts`)

`blokGaji(peran)` berisi daftar tool yang benar-benar terpasang, alur yang benar (data ->
absensi -> pratinjau -> persetujuan -> finalisasi -> slip), dan aturan keras: gaji hanya
pemilik/admin, finalisasi hanya pemilik, slip hanya ke nomor terverifikasi, verifikasi hanya dari
nomor sendiri, BPJS/PPh 21 wajib disebut "estimasi", rekening tidak pernah ditulis, gaji final
tidak bisa diubah, jangan menghitung sendiri.

## 3. Angka uji sebagai bukti

Data uji `uji-gaji.mjs` ("Toko Gaji", November 2026, hari kerja 25):

| Karyawan | Pokok | Tunjangan | Lembur | Bruto | Pot. absensi | BPJS kary. | Pinjaman | PPh 21 | Neto |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Budi (20 hadir, 2 alfa, 6 jam lembur) | 5.000.000 | 500.000 | 260.118 | 5.760.118 | 400.000 | 220.000 | 0 | 0 | **5.140.118** |
| Siti (25 hadir, pinjaman 1,2 jt) | 4.000.000 | 0 | 0 | 4.000.000 | 0 | 160.000 | 200.000 | 0 | **3.640.000** |
| Andi (22 hadir, 1 izin) | 6.000.000 | 1.000.000 | 0 | 7.000.000 | 0 | 280.000 | 0 | 150.000 | **6.570.000** |

Total neto **Rp15.350.118**. Angka-angka ini **dihitung ulang terpisah** dengan skrip mandiri
tanpa memakai kode aplikasi, dan hasilnya sama persis. Rincian Budi:

```
tarif lembur = round(5.000.000 / 173 * 1.5) = 43.353
lembur       = round(43.353 * 6)            = 260.118
bruto        = 5.000.000 + 500.000 + 260.118 = 5.760.118
pot absensi  = round(5.000.000 / 25) * 2    = 400.000
bpjs         = round(5.500.000 * 400/10000) = 220.000
neto         = 5.760.118 - 400.000 - 220.000 = 5.140.118
```

Jurnal gaji hasil finalisasi (dihitung ulang terpisah):

| Sisi | Akun | Nilai |
|---|---|---:|
| Debit | `6101` Beban Gaji | **16.360.118** |
| Debit | `6103` Beban BPJS (pemberi) | **1.689.600** |
| Kredit | `2102` Hutang Gaji | **15.350.118** |
| Kredit | `2103` Hutang Pajak | **150.000** |
| Kredit | `2104` Hutang BPJS (karyawan + pemberi) | **2.349.600** |
| Kredit | `1202` Piutang Karyawan | **200.000** |
| **Total** | | **debit = kredit = Rp18.049.718** |

## 4. Uji

| Berkas | Cek | Isi |
|---|---:|---|
| `uji-gaji.mjs` | 165 | skema v3, neto 3 karyawan vs hitungan manual, pratinjau tidak menulis, jurnal balance, gaji final tidak bisa diulang, potongan pinjaman, slip (pypdf/Pillow), verifikasi kode, gerbang peran, rekening tidak bocor |
| `e2e-gaji.mjs` | 46 | model stub: `BUKU_GAJI=false` tanpa tool, alur lengkap lewat HTTP, admin tanpa finalisasi, slip hanya ke JID terverifikasi, jurnal balance |
| `uji-buku.mjs` | 141 | Sesi 1 (disesuaikan: `user_version` 2 -> 3) |
| `uji-buku-sesi2.mjs` | 153 | Sesi 2, tidak berubah |
| `uji-ekspor.mjs` | 118 | Sesi 2, tidak berubah |
| `uji-jadwal-buku.mjs` | 59 | Sesi 2, tidak berubah |
| `uji-backup.mjs` | 35 | Sesi 2 (`user_version` 2 -> 3) |
| `uji-periksa-buku.mjs` | 15 | Sesi 2, tidak berubah |
| `e2e-buku.mjs` | 50 | Sesi 2, tidak berubah |
| `uji-panel.mjs` | 32 | Sesi 2, tidak berubah |
| **Total** | **814** | **0 gagal, 0 dilewati** |

Regresi lintas fitur dijalankan ulang: `uji-jina` 39, `uji-typing` 6, `uji-jadwal` 38,
`uji-memori` 21, `e2e-memori` 33, `e2e-jadwal` 23 — **semua lolos**. Total gabungan **974 cek,
0 gagal**.

Satu-satunya perubahan pada uji lama adalah angka `user_version` (2 -> 3), yang memang naik
karena migrasi gaji. Itu bukan regresi: uji `uji-buku.mjs` juga memeriksa bahwa seluruh tabel
Sesi 1/2 masih ada.

## 5. File yang ditambahkan / diubah

Baru:

```
flue/apps/agent/src/buku/gaji.ts
flue/apps/agent/src/buku/slip.ts
flue/apps/agent/src/buku/ekspor/slip.ts
flue/apps/agent/src/tools/gaji.ts
flue/apps/agent/test/uji-gaji.mjs
flue/apps/agent/test/e2e-gaji.mjs
flue/apps/agent/test/stub-gaji.mjs
```

Diubah:

```
flue/apps/agent/src/buku/db.ts              user_version 3, 7 tabel gaji, gajiAktif()
flue/apps/agent/src/agents/agent.ts         pasang 14 tool gaji per peran + blokGaji
flue/apps/agent/src/agents/instruksi-buku.ts  blokGaji(peran) + aturan keras gaji
flue/apps/agent/.env.example                BUKU_GAJI + catatan gaji
flue/apps/agent/test/jalankan-semua-uji.cmd + uji-gaji, + e2e-gaji
flue/apps/agent/test/uji-buku.mjs           user_version 3
flue/apps/agent/test/uji-backup.mjs         user_version 3
```

Tidak diubah: `src/app.ts`, `src/server.ts`, `boot.mjs`, `src/channels/whatsapp.ts`,
`src/notifikasi.ts`, `src/memori.ts`, `src/jadwal.ts`, `flue/packages/`, route agent, startup
Pterodactyl, kontrak `DeliveredMessage`. Tidak ada dependency baru dan tidak ada `npm install`.

## 6. Keputusan teknis yang diambil

Rinciannya di `docs/DECISIONS.md` (empat entri 2026-12-04):

1. Gaji punya flag sendiri (`BUKU_GAJI`), terpisah dari `BUKU_ENABLED`.
2. Kode verifikasi hanya dibuat saat karyawan menghubungi bot (bukan cold message).
3. PPh 21 default 0 dan manual; BPJS estimasi sebagai konstanta bernama.
4. Akun gaji (`1202`, `2106`) dibuat saat gaji pertama dipakai, bukan lewat seed COA.

## 7. Yang belum dibuktikan / batasan

- **Belum diuji di panel Pterodactyl** dan **belum dengan model sungguhan.** Semua uji model
  memakai stub. Belum terbukti apakah model memilih karyawan, periode, dan nominal dengan benar
  pada percakapan nyata.
- **Kode verifikasi belum pernah sampai ke HP karyawan.** Yang terbukti: baris `outbox`, hash
  tersimpan, kode salah/benar/kedaluwarsa/percobaan habis berperilaku benar.
- **Slip belum pernah terkirim lewat WhatsApp sungguhan.** Sama seperti berkas Sesi 2: yang
  terbukti adalah baris antrean dan pemanggilan pengirim saat socket `open`.
- **Tarif BPJS/PPh 21 adalah estimasi, bukan aturan resmi.** 4%, 10,24%, batas upah Rp10 juta,
  pembagi 25 hari, dan pembagi lembur 173 jam adalah konstanta yang **wajib direview** sebelum
  dipakai untuk penggajian sungguhan. PPh 21 belum punya PTKP/TER.
- **`komponen_gaji` ada di skema tapi belum ada tool-nya.** Tunjangan tetap memakai kolom
  `karyawan.tunjangan_tetap`; komponen berulang per karyawan belum bisa diatur lewat chat.
- **Belum ada rate limit slip** (rencana menyebut maks 5 slip/menit).
- **Sengaja di luar scope Sesi 3:** THR otomatis, pesangon, bank transfer, PPN/PPh 23, cuti dan
  prorata kompleks, UMP/UMK, hari libur nasional, `bayar_gaji` (pembayaran hutang gaji).
- **Gaji final tidak bisa diubah.** Koreksi hanya lewat penyesuaian periode berikutnya; belum ada
  tool khusus untuk itu (bisa memakai `konfirmasi_gaji` bulan berikutnya dengan `penyesuaian`).
- **PNG slip di panel belum diuji dengan font server.** Fallback: PDF.

## 8. Jebakan yang ditemui di sesi ini

1. **Backtick di dalam template literal SQL.** Komentar DDL yang memakai `` `payroll` `` menutup
   template literal dan build gagal dengan pesan menyesatkan
   (`Expected a semicolon ... at src/buku/db.ts:212`). Pakai kata biasa di komentar SQL.
2. **`Set-Content -Encoding utf8` di PowerShell 5.1 menulis BOM.** File `.ts` berawalan BOM tetap
   lolos build di sini, tapi melanggar aturan workspace dan bisa merusak `package.json`. Setelah
   menulis file dari PowerShell, periksa tiga byte pertama dan tulis ulang dengan
   `UTF8Encoding($false)`.
3. **Uji yang membaca `outbox` harus memakai `MEMORI_DB` sendiri.** Tanpa itu, uji membaca
   `data/agent.db` bersama dan sisa antrean dari uji lain membuat hitungan "satu kode" gagal.
4. **`pajak`/`konfirmasi` sebagai kata pemicu di stub model bisa bentrok.** Resep stub dicocokkan
   berurutan; taruh awalan yang lebih spesifik lebih dulu.
5. **Angka harapan di uji harus dihitung dari rumus, bukan ditebak.** Dua kegagalan pertama sesi
   ini adalah salah tulis angka harapan di uji (kode benar). Hitungan manual terpisah dipakai
   untuk memastikan mana yang salah.

## 9. Langkah berikut

1. Jalankan `test\jalankan-semua-uji.cmd` di lokal sebelum tiap upload (kini 10 berkas).
2. Uji di panel dengan data uji, urutannya:
   1. `BUKU_GAJI=false` -> pastikan tidak ada tool gaji dan bot tidak menawarkan slip.
   2. Nyalakan `BUKU_GAJI=true` -> `tambah_karyawan` -> `catat_absensi` -> `jalankan_gaji`.
   3. **Cocokkan angka dengan hitungan manual** sebelum `konfirmasi_gaji`.
   4. `konfirmasi_gaji` -> cek jurnal balance dan saldo Hutang Gaji.
   5. Karyawan menghubungi bot -> `verifikasi_karyawan` -> masukkan kode.
   6. `kirim_slip` -> **pastikan file slip benar-benar masuk di HP karyawan** (ini yang belum
      pernah diuji sama sekali).
   7. Cek slip PDF tidak berisi nomor rekening dan menyebut "estimasi".
3. Sebelum dipakai untuk penggajian sungguhan: review tarif BPJS dan cara mengisi PPh 21 dengan
   akuntan. Angka di kode adalah estimasi, bukan kepatuhan pajak.
4. Jangan nyalakan `BUKU_GAJI=true` untuk user sungguhan sebelum langkah 2 bersih.

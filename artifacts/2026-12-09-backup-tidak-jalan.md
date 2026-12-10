# Backup berhenti 15:00–20:39 WIB — diagnosis + perbaikan sidik

Tanggal: 2026-12-09 (Asia/Jakarta). Semua bukti di bawah **lokal**. Panel **belum diuji**.

## 1. Yang user laporkan

Tidak ada paket backup baru di panel antara **2026-12-09 15:00** dan **20:39 WIB**.
Data **tidak hilang**: paket lama masih ada, DB server utuh.

## 2. Kesimpulan singkat

Dua hal terpisah, jangan dicampur:

| # | Hal | Status |
|---|---|---|
| A | **Penyebab paket berhenti di panel** | **BELUM DIPASTIKAN.** Log panel `logs/app-2026-12-09.log` belum diterima. Yang ada hanya log lokal dev. |
| B | **Bug sidik: UPDATE tidak pernah mengubah sidik** | **Terbukti, sudah diperbaiki, lulus uji lokal.** |

Bug B **tidak** menjelaskan hilangnya paket 15:00–20:39. Ia menjelaskan masalah lain yang lebih
halus: hari yang isinya hanya UPDATE (absensi ulang, faktur lunas, ubah karyawan, tutup periode,
`ingat`) dilewati sebagai `tidak_ada_perubahan` **selamanya** (sampai `BACKUP_PAKSA_JAM` habis).
Perbaikan B tetap perlu, dan justru **mengubah cara membaca gejala A** — lihat bagian 5.

## 3. Bukti dari dua paket asli

Berkas: `backup-ringkas-20261209-160043.abk` (16:00:43 WIB) dan
`backup-ringkas-20261209-172207.abk` (17:22:07 WIB), passphrase `ubah-passphrase-ini`.

### 3.1 Isi kedua paket identik

- Semua tabel `agent.db` dan `pembukuan.db` dibandingkan baris-per-baris: **tidak ada satu baris pun
  yang berbeda**.
- Di `flue.db`, tidak ada submission/stream baru setelah `2026-12-09T01:00:43Z`.
- Satu-satunya perbedaan byte: **1 byte** di offset 43 tiap database — yaitu *schema cookie*
  SQLite di header (`PRAGMA schema_version`), naik +1 (agent 28→29, pembukuan 49→50, flue 16→17).
  Ini artefak `VACUUM INTO` (lihat §3.4), bukan perubahan data.

Artinya: antara 16:00 dan 17:22 **tidak ada satu pun data usaha yang berubah**. Paket 17:22
dibuat semata karena `BACKUP_PAKSA_JAM` (jaring pengaman), bukan karena ada perubahan.

### 3.2 Jejak job berhenti di slot 15

Di `agent.db` kedua paket, kunci `job`:

```
backup-harian:2026-12-09T00 .. T15   (16 kunci, slot 00..15)
backup-kirim:2026-12-09T00,02,...,14 (8 kunci)
rawat-backup:2026-12-09, rawat-db=2026-12-09, rawat-sampah=2026-12-09,
galat-harian=2026-12-09, permintaan-hapus=2026-12-09
```

`rawat-db` (03:00) dan `rawat-sampah` (04:30) dan `galat-harian` (08:00) semuanya tercatat
**2026-12-09**. Jadi **penjadwal memang hidup** pada 09 Desember; ia tidak mati di awal hari.

Tapi tidak ada `backup-harian:2026-12-09T16` atau sesudahnya. Dengan `BACKUP_JAM_PAKET` di panel
= 1 (slot tiap jam, terlihat dari 16 kunci `T00..T15`), **slot 16, 17, 18, 19, 20 tidak pernah
ditandai**. Sementara `backup-harian` dan `rawat-backup` berbagi penjadwal yang sama, dan
`rawat-backup` **tidak** muncul untuk 2026-12-09T04 — ia hanya punya kunci harian, jadi tidak
bisa dipakai sebagai pembanding per jam.

### 3.3 Outbox juga berhenti di 15:00

```
outbox 199  2026-12-09T08:00:43.922Z  "[BACKUP] backup-ringkas-20261209-150043.abk ..."
outbox 198  2026-12-09T07:13:20.257Z  "[GALAT] 09-12 14:13 Sumber: whatsapp Pesan: koneksi terputus"
```

Tidak ada baris outbox sesudah 08:00:43Z (= 15:00:43 WIB). `backup_terkirim` juga berhenti di
`2026-12-09T07:00:49Z`. `kirim.terakhir` = `2026-12-09T08:00:43.984Z`.

**Penting:** paket 16:00 dan 17:22 **tidak meninggalkan** kunci `job` maupun baris `outbox`.
Padahal jalur normal (`jalankanJobBackup` → `buatPaket` → `kabarBackup` → `opsi.tandai(kunci)`)
selalu menulis keduanya. Jadi **kedua paket itu tidak lahir dari job terjadwal di instance yang
sama yang menulis `agent.db` itu** — atau `kabarBackup` diam karena `WA_DEV_NUMBER` kosong
(`kirim-wa.ts` hanya `console.warn`, tanpa baris outbox). Ini salah satu dari dua kemungkinan
yang belum bisa dipisahkan tanpa log panel.

### 3.4 Kenapa hanya 1 byte berbeda (bukan bug)

`VACUUM INTO` menaikkan `schema_version` di salinan sebesar 1, sedangkan `copyFileSync` tidak:

```
sumber: 1 | raw copy: 1 | VACUUM INTO: 2
```

`VACUUM INTO` dijalankan berulang pada sumber yang sama tetap memberi `2` (stabil), jadi tidak
menumpuk. **Tidak ada dampak** ke sidik, karena sidik lama memakai `COUNT(*)`+`MAX(id)` dan sidik
baru memakai hash isi baris — keduanya tidak membaca header SQLite.

## 4. Bug yang terbukti dan diperbaiki: sidik buta terhadap UPDATE

### 4.1 Sebab

`src/backup/sidik.ts` lama menghitung sidik sebagai:

```
COUNT(*) + MAX(id)  per tabel
```

`UPDATE` tidak mengubah jumlah baris dan tidak mengubah `MAX(id)` → sidik **tidak berubah** →
`jalankanJobBackup` mengembalikan `tidak_ada_perubahan` → paket dilewati.

Yang terkena (semua jalur UPDATE nyata di app):

| Jalur | Tabel | Kenapa UPDATE |
|---|---|---|
| absensi ulang / koreksi jam | `absensi` | `ON CONFLICT DO UPDATE` |
| faktur dilunasi | `faktur` | status berubah |
| `ubah_karyawan` / `atur_gaji` | `karyawan` | nama/tarif berubah |
| tutup periode | `periode` | status berubah |
| `ingat` (memori user) | `profil` | upsert fakta per nomor |
| setelan usaha / nama bot | `pengaturan` | nilai berubah |
| ubah pengguna / peran | `pengguna` | peran berubah |

Karena `BACKUP_PAKSA_JAM` default 24 jam, hari yang isinya hanya UPDATE bisa **terlewat sampai
24 jam** — dan kalau UPDATE terjadi tiap hari tepat sebelum jadwal, bisa terlewat terus.

### 4.2 Perbaikan

`src/backup/sidik.ts`:

- Hash **isi baris**: `SELECT * FROM t ORDER BY rowid LIMIT ? OFFSET ?` → `JSON.stringify` per
  baris → digabung `\n` → `sha256` per tabel → `sha256` gabungan.
- `ORDER BY rowid` supaya urutan stabil walau tabel tidak punya kolom `id`. Tabel `WITHOUT ROWID`
  jatuh ke `SELECT *` tanpa urutan (isi tetap ikut di-hash, tidak diam-diam berhenti memantau).
- Tabel kosong tetap ikut (`nama:0:<hash kosong>`), jadi tabel baru/dikosongkan juga mengubah sidik.
- Tabel > 50.000 baris dibaca bertahap (`BATAS_BARIS_HASH = 50_000`) supaya tidak memuat seluruh
  tabel ke memori.
- `JSON.stringify` tidak bisa menulis `BigInt`; `node:sqlite` bisa mengembalikan `BigInt` untuk
  INTEGER besar → `keJson()` mengubahnya ke string.
- Format berkas naik ke **`v: 2`**. `bacaSidik()` menolak berkas tanpa `v` atau `v` berbeda →
  dianggap "belum pernah ada sidik" → **satu paket baru** dibuat sesudah upgrade (tidak langsung
  dianggap sama terus).
- `TABEL_SIDIK` **tidak diubah** (tabel dan komentar tetap persis).

### 4.3 Bukti uji

`test/uji-backup-sidik.mjs`: **60 LULUS / 0 GAGAL**, exit 0.

Cek baru yang ditambahkan (+20 dibanding sebelumnya):

- UPDATE `jurnal` (isi berubah, jumlah baris sama) → paket dibuat.
- UPDATE `karyawan` → paket dibuat.
- UPDATE `absensi` (jalur absensi ulang) → paket dibuat.
- UPDATE `pengaturan` → paket dibuat.
- Sesudah UPDATE, tanpa perubahan lagi → `tidak_ada_perubahan` (tidak memicu paket sia-sia).
- Berkas sidik format lama (tanpa `v`) → dianggap tidak ada → satu paket dibuat, berkas baru `v=2`.
- Tabel 50.001 baris: hash selesai tanpa melempar, stabil untuk data sama, dan **mengubah baris
  ke-50.001 (potongan kedua) mengubah sidik** → bukti pembacaan bertahap tidak memotong data.

### 4.4 Bukti pada database asli dari paket panel

`pembukuan.db` + `agent.db` dari `backup-ringkas-20261209-172207.abk` diekstrak, lalu:

```
sidik awal                        : 5c9343aa25a0023d0119af0d4e8af9fc1dcd66fa16df3616f6321c2d1b91c206
sesudah UPDATE karyawan (1 baris) : 3a93fa11008aa73f96248a21e5fe80a5d749ae73166a0b457d0f51a9cac41cc6
BERUBAH? true
dikembalikan seperti semula       : sidik sama lagi (true)
```

Jadi perbaikan bekerja pada **data asli user**, bukan hanya pada data uji buatan.

### 4.5 Uji penuh

`cmd /c test\jalankan-semua-uji.cmd` → **2261 LULUS / 0 GAGAL / 7 DILEWATI**
(baseline 2241; +20 cek baru). 7 yang dilewati semuanya karena Python/openpyxl/Pillow/pypdf
tidak tersedia di mesin ini — bukan kegagalan.

### 4.6 Build + boot

- `npx vite build` di `sandbox/` → `✓ built`.
- `node boot.mjs` dengan `PORT=8792 WA_ENABLED=false BACKUP_ENABLED=true JADWAL_ENABLED=false`
  → `[backup] paket tiap 24 jam (02:00), simpan 7, kirim tiap 2 jam, hanya-jika-berubah=ya,
  paksa tiap 24 jam`, `/healthz` → `200 ok`.

## 5. Kenapa bug B belum menjelaskan gejala A

Kalau bug B yang menyebabkan paket 16:00–20:39 hilang, gejalanya harus:

1. `job` berisi kunci `backup-harian:2026-12-09T16..T20`, dan
2. `outbox` berisi baris "dilewati: tidak_ada_perubahan" atau setidaknya kunci `job` tertulis
   (karena `opsi.tandai(kunci)` dipanggil **sebelum** log, bahkan untuk job yang dilewati).

Kenyataannya **tidak ada kunci `job` untuk slot 16..20 sama sekali**, dan outbox berhenti di
08:00:43Z. Artinya pada slot-slot itu `periksaJadwalBackup` **tidak sampai ke `opsi.tandai`** —
atau penjadwal/instance-nya memang berhenti, atau `agent.db` yang dipaketkan bukan `agent.db`
yang ditulis instance yang sedang jalan.

Tiga kandidat yang **belum bisa dipisahkan tanpa log panel**:

| Kandidat | Cara memastikan |
|---|---|
| (a) Proses panel berhenti/restart-loop 15:00–20:39, lalu start ulang 20:39 | log panel: baris `[flue] Server listening` dan jam boot |
| (b) `WA_DEV_NUMBER` kosong di panel → `kabarBackup` hanya `console.warn`, dan paket 16:00/17:22 lahir dari jalur manual/`backup_paket` | log panel: cari `WA_DEV_NUMBER kosong` dan `[backup] backup-harian ok` |
| (c) `data/` di panel dipulihkan/dipindah sehingga `agent.db` yang dipaketkan bukan yang aktif | log panel: baris `[pulihkan]` / `[impor]` / `[reset]` |

**Bukti yang dibutuhkan:** `logs/app-2026-12-09.log` dari panel (File Manager), seluruh hari itu.

## 6. Saran setelan panel (bukan perbaikan bug)

Sesudah perbaikan ini, `BACKUP_PAKSA_JAM` menjadi **jaring pengaman**, bukan penutup bug. Saran:

- `BACKUP_HANYA_JIKA_BERUBAH=true` (biarkan) — sekarang aman karena UPDATE ikut terdeteksi.
- `BACKUP_PAKSA_JAM=24` (biarkan) — cukup sebagai jaring pengaman.
- `BACKUP_JAM_PAKET=1` hanya kalau user memang ingin paket tiap jam; konsekuensinya
  `BACKUP_SIMPAN_RINGKAS` harus dinaikkan (mis. `72`) supaya tidak cepat terhapus.
- Pastikan `BACKUP_PASSPHRASE` di panel **bukan** nilai contoh `ubah-passphrase-ini`.
- Pastikan `WA_DEV_NUMBER` terisi, kalau tidak kabar backup hanya masuk console (tanpa outbox).

## 7. Batas klaim

- Terbukti **lokal**: bug UPDATE, perbaikan, 60 cek sidik, suite 2261, build, boot, `/healthz`,
  dan perbaikan bekerja pada DB asli dari paket panel.
- **Belum diuji di panel.** Penyebab paket berhenti 15:00–20:39 **belum dipastikan**.
- Tidak ada perubahan skema DB, tidak ada dependency baru, `TABEL_SIDIK` tidak disentuh.

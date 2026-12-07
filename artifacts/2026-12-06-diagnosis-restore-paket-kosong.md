# 2026-12-06 — Diagnosis dari log panel: "sudah .pulihkan, hasilnya sama saja"

Ditulis oleh **sesi diskusi**. Tidak ada kode yang diubah. Sumber: `app-2026-12-06 (1).log`
(945 baris) dan `galat-2026-12-06 (1).log`.

## Kesimpulan satu paragraf

Pemulihan **berhasil dijalankan**. Yang dipulihkan adalah **paket yang salah**: paket 12 KB
yang dibuat 8 detik *sesudah* sebuah **reset keras** menghapus data. Jadi server bekerja benar —
ia mengembalikan data kosong, persis seperti isi paketnya. Data asli tidak hilang; ia dipindahkan
ke dua folder cadangan yang masih ada di server.

## Kronologi (dari log, bukan dugaan)

| Waktu | Kejadian | Bukti di log |
|---|---|---|
| 13:02:16 | Boot pertama | `=== proses mulai` |
| 13:02:23 | Backup otomatis **12 KB** (data masih kosong) | `backup-harian ok: ...130223.abk (12 KB)` |
| **14:00:05** | Backup otomatis **306 KB** ← **data asli user ada di sini** | `backup-harian ok: ...140004.abk (306 KB)` |
| ~14:14:14 | **Reset diminta** (frasa `HAPUS SEMUA DATA` + kode) | nama folder sampah `20261206-141414` |
| **14:18:21** | Boot → **reset dijalankan**, seluruh `data/` dipindah | `[reset] selesai; data lama di data.sampah-20261206-141414/` |
| 14:18:29 | Backup otomatis **12 KB** — karena `data/` baru saja dikosongkan | `backup-harian ok: ...141829.abk (12 KB)` |
| 14:49:54 | Boot → impor memindah paket **306 KB (bagus)** ke `data/backup/` | `[impor] dipindah: ...140004.abk` |
| 14:54:17 | Boot → impor memindah paket **12 KB (kosong)** jadi `...141829-2.abk` | `[impor] dipindah: ...141829-2.abk` |
| 15:00:24 | Backup otomatis 43 KB (sedikit data baru) | `backup-harian ok: ...150024.abk (43 KB)` |
| **15:11:30** | Boot → impor memulihkan `...141829-3.abk` = **paket 12 KB kosong** | `pemulihan diminta: backup-ringkas-20261206-141829-3.abk` |
| 15:11:31 | Pemulihan **berhasil**; seluruh `data/` lama (termasuk `data/backup/`) dipindah | `[pulih] selesai; data lama disimpan di data.sebelum-pulih-20261206-151131/` |
| 15:11:38 | Backup otomatis **12 KB** lagi — data memang kosong | `backup-harian ok: ...151138.abk (12 KB)` |

## Tiga fakta yang menjelaskan semuanya

### 1. Paket yang dipulihkan memang kosong (12 KB)

`backup-ringkas-20261206-141829.abk` dibuat **8 detik sesudah reset**. Isinya = `data/` yang
baru dikosongkan. Ukurannya 12 KB, sama dengan backup pertama saat aplikasi masih perawan
(13:02:23). Paket yang berisi data asli adalah `backup-ringkas-20261206-140004.abk` — **306 KB**.

User meng-upload paket 12 KB itu **tiga kali** (`-2`, `-3`), jadi jelas yang diunduh dari
WhatsApp adalah paket terbaru, dan paket terbaru itu kosong.

### 2. Pemulihan memindahkan SELURUH `data/`, termasuk `data/backup/`

Di `pulihkan-boot.mjs` baris 81: `renameSync(data, lama)`. Artinya setelah setiap pemulihan,
folder `data/backup/` **ikut pindah** ke `data.sebelum-pulih-<stamp>/data/backup/`, dan
`data/backup/` yang baru kosong. Inilah sebabnya `daftar_backup` terlihat kosong setelah
pemulihan: paket-paketnya bukan hilang, hanya berpindah tempat.

### 3. Reset tidak menyentuh `auth_state/`, dan tidak menghapus apa pun

`[reset] selesai; data lama di data.sampah-20261206-141414/ (auth_state tidak disentuh)`.
Reset hanya **memindah** `data/` ke folder sampah di sampingnya. Tidak ada `rm`.

## Di mana data asli sekarang (di server)

Dua lokasi, keduanya masih utuh:

| Lokasi | Isi |
|---|---|
| `/home/container/data.sampah-20261206-141414/` | `pembukuan.db`, `agent.db`, `flue.db` **asli per 14:14** (sebelum reset) — **plus** `data/backup/backup-ringkas-20261206-140004.abk` (paket 306 KB, dibuat 14:00, ikut terbawa saat reset) |
| `/home/container/data.sebelum-pulih-20261206-151131/data/backup/` | salinan **paket 306 KB** yang di-upload 14:49 + paket 12 KB + paket pengaman |

Jadi paket 306 KB itu ada **dua salinan** di server. Keduanya aman.

## Cara memulihkan data asli (paling aman, tanpa ubah kode)

Pakai paket **306 KB** lewat jalur yang ada pratinjaunya, supaya bisa dipastikan dulu isinya benar.

1. File Manager panel → buka `/home/container/data.sebelum-pulih-20261206-151131/data/backup/`.
2. **Copy** (bukan move) `backup-ringkas-20261206-140004.abk` ke `/home/container/data/backup/`.
   Salinan asli tetap di tempatnya sebagai cadangan.
3. Dari WhatsApp ke bot: **`daftar backup`** → harus muncul paket 306 KB itu.
4. **`pulihkan backup-ringkas-20261206-140004.abk`** → bot menampilkan pratinjau jumlah baris
   (usaha/jurnal/akun) backup vs sekarang. **Periksa angkanya masuk akal** sebelum lanjut.
5. Kirim **kode 6 angka** → bot menyiapkan pemulihan.
6. **Restart** di panel → data ditukar saat boot. Log harus memuat
   `[pulih] rencana ditemukan` lalu `[pulih] selesai`.

Alternatif (kalau langkah 3 tidak menemukan paket): taruh paket yang sama di
`data/import/` dengan nama berakhiran `.abk.pulihkan`, lalu restart. Tapi jalur ini **tanpa
pratinjau** — itu yang bikin kesalahan tadi tidak terlihat.

Jalur cadangan terakhir: **Stop** server, salin `pembukuan.db`/`agent.db`/`flue.db` dari
`data.sampah-20261206-141414/` ke `data/`, lalu **Start**. Jangan menyalin saat server hidup.

## Temuan tambahan: dua timer yang membatasi umur cadangan

Ditemukan saat memeriksa retensi, bukan dari laporan user. Keduanya penting untuk sesi berikutnya.

### 1. `data.sampah-*` dihapus otomatis setelah 7 hari

`src/backup/reset.ts` baris 30 (`HARI_SAMPAH = 7`) dan `rawatSampah()` baris 273-300. Job
`rawat-sampah` berjalan tiap hari **04:30** (`src/jadwal.ts:379`). Regex hanya cocok untuk
`^data\.sampah-\d{8}-\d{6}$`.

Folder `data.sampah-20261206-141414/` (data asli user + paket 306 KB) akan dihapus pada
**sekitar 2026-12-14 04:30 WIB**. Bukan 13 Des, karena di 13 Des pukul 04:30 umurnya baru
6 hari 14 jam.

`data.sebelum-pulih-*` **tidak** ikut regex itu, jadi tidak pernah dihapus otomatis. Salinan
paket 306 KB di `data.sebelum-pulih-20261206-151131/data/backup/` aman permanen.

### 2. `BACKUP_JAM_PAKET=1` + `BACKUP_SIMPAN_RINGKAS=7` = riwayat hanya 7 jam

`rawatPaket()` (`src/backup/paket.ts:443-463`) menyimpan hanya N paket **per mode**, bukan per
hari. Dengan paket tiap 1 jam dan retensi 7, paket tertua dihapus setelah **7 jam**.

Log panel user menunjukkan konfigurasi itu aktif:
`[backup] paket tiap 1 jam (01:00), simpan 7, kirim tiap 2 jam`

Artinya paket 306 KB dari 14:00 akan terhapus sekitar pukul 21:00 hari yang sama kalau tidak
sempat diunduh. Perbaikannya **cukup env, tanpa ubah kode**: `BACKUP_SIMPAN_RINGKAS=72`
(3 hari) atau `BACKUP_JAM_PAKET=24` (kembali sekali sehari 02:00).

## Jangan lakukan

- Jangan reset lagi (batas 1x/24 jam, dan akan membuat folder sampah baru).
- Jangan hapus `data.sampah-20261206-141414/` atau `data.sebelum-pulih-20261206-151131/`.
  Keduanya satu-satunya sumber data asli.

## Perbaikan yang perlu direncanakan (Sesi 8)

Empat celah yang terlihat dari kejadian ini:

| Butir | Masalah | Usul |
|---|---|---|
| A | Pemulihan memindah `data/backup/` → daftar backup kosong setelah restore | Jangan ikut pindahkan `data/backup/`; salin paket ke `data/` baru sesudah tukar, atau taruh `backup/` di luar `data/` |
| B | `.abk.pulihkan` memulihkan **tanpa pratinjau** | Tulis `data/import/*.pulihkan` → staging + `rencana.json` saja, JANGAN langsung tukar; beri kabar ke dev berisi jumlah baris, minta konfirmasi lewat chat |
| C | Paket kosong (12 KB) diterima sebagai pemulihan sah | Tolak/peringatkan kalau paket berisi 0 baris di tabel kunci, atau kalau jumlah baris turun drastis |
| D | `status_sistem`/`daftar_backup` tidak menampilkan folder `data.sampah-*` dan `data.sebelum-pulih-*` | Tampilkan supaya user tahu datanya ada di mana |

Butir B dan C yang paling penting: keduanya mencegah "memulihkan data kosong" terulang tanpa
disadari.

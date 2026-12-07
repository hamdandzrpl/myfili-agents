# 2026-12-06 — Rekap backend backup + rencana sesi berikutnya

Ditulis oleh **sesi diskusi**. Tidak ada kode yang diubah di sesi ini.
Isi: rekap apa saja yang sudah dibangun di sisi backup, penjelasan kenapa kiriman tidak
berjarak 2 jam, penilaian usulan impor lewat folder, dan ringkasan dua sesi berikutnya.

---

## 1. Rekap: apa saja yang dibangun di backend backup

### 1.1 Paket dan isinya

| Berkas | Isi |
|---|---|
| `src/backup/salinan.ts` | Salinan konsisten tiap DB **tanpa menghentikan proses**: `VACUUM INTO` dari koneksi readOnly; kalau gagal, fallback salin `.db`+`-wal`+`-shm`. Sesudahnya `quick_check` + hitung baris tabel kunci. |
| `src/backup/enkripsi.ts` | Format `BKP1` = `"BKP1"` + 16 salt + 12 IV + ciphertext + 16 tag. scrypt N=2^15, r=8, p=1 → AES-256-GCM. Kunci dari `BACKUP_PASSPHRASE`; kalau kosong, kunci acak di `data/.backup-key`. Tanpa dependency. |
| `src/backup/paket.ts` | `buatPaket` (`ringkas`/`lengkap`/`folder`, opsi `+media`), manifest (versi paket, mode, `dengan_auth`, `user_version`, sha256 tiap berkas, hitung baris DB), `bacaZip`, `verifikasiPaket`, `daftarPaket`, `rawatPaket` (retensi + bersih `.tmp-*`). |
| `src/backup/tujuan.ts` | Antarmuka `TujuanBackup { nama, siap(), kirim() }`. Sekarang hanya `lokal`; tujuan Telegram sudah dihapus. |

Empat mode:

| Mode | Isi | Enkripsi | `auth_state` | Dikirim ke WhatsApp? |
|---|---|---|---|---|
| `ringkas` | 3 DB + manifest | ya | tidak | **ya** |
| `lengkap` | 3 DB + manifest | wajib passphrase | ya | **tidak pernah** |
| `folder` | salinan `data/` apa adanya | tidak | tidak | **tidak pernah** |
| `+media` | tambahan `data/masuk/`, `data/ekspor/` | ikut mode | ikut mode | ikut mode |

### 1.2 Penjadwalan (`src/backup/jadwal.ts`, dipanggil `src/jadwal.ts` tiap menit)

| Job | Waktu (WIB) | Mode | Retensi |
|---|---|---|---|
| `backup-harian` | 02:00 tiap hari | `ringkas` | 7 |
| `backup-mingguan` | Minggu 02:30 | `lengkap` | 4 |
| `backup-bulanan` | tgl 1, 03:00 | `lengkap` | 3 |
| `rawat-backup` | 04:00 | — (retensi + `.tmp-*`) | — |
| `backup-kirim` | tiap 2 jam (00,02,04,…) | — (hanya mengantrekan) | — |

Penjaga: sisa disk < 500 MB → batal + kabari dev. Kunci periode ditulis **setelah** job
selesai, dan sejak 2026-12-06 juga di blok `catch` supaya kegagalan berulang tidak dicoba
tiap menit (itu bug "banjir notifikasi").

### 1.3 Keluar dari server

- Setiap paket terverifikasi → **kabar teks** ke `WA_DEV_NUMBER` (tanpa berkas).
- `backup-kirim` → **satu** paket `ringkas` yang belum terkirim, maks 20 MB.
- Catatan di tabel **`backup_terkirim`** (`data/agent.db`), status
  `antre|terkirim|gagal|terlalu_besar|dasar`. `terkirim` ditulis channel **setelah**
  `sendMessage` sukses, jadi restart tidak mengirim ulang.
- Run pertama (tabel kosong) menandai semua paket lama `dasar`, hanya yang terbaru dikirim.
- Antre basi > 6 jam tanpa baris outbox → `gagal`, berhenti di 3 percobaan dengan satu
  pemberitahuan.
- `src/backup/kirim-wa.ts` menolak apa pun yang bukan pola
  `backup-ringkas-YYYYMMDD-HHMMSS.abk` di dalam `data/backup/`.

### 1.4 Pemulihan

| Bagian | Isi |
|---|---|
| `src/backup/pulihkan.ts` | Dua tahap. `rencanaPulihkan` = verifikasi paket, tolak skema masa depan, pratinjau jumlah baris lama vs sekarang, kode 6 angka 10 menit. `terapkanPulihkan` = ekstrak ke `data/restore/<stamp>/` + `rencana.json`; data asli belum disentuh. |
| `pulihkan-boot.mjs` | Dipanggil `boot.mjs` **sebelum** `dist/server.mjs` (flue.db dipegang runtime). Tanpa `rencana.json` → selesai tanpa biaya. Ada → tukar isi `data/` all-or-nothing; data lama ke `data.sebelum-pulih-<stamp>/` (saudara `data/`, bukan di dalamnya). |
| `src/backup/impor-abk.ts` | `.abk` dari WhatsApp: **hanya nomor dev**, nama wajib pola paket, maks 20 MB, kepala `BKP1` wajib, disimpan ke `data/backup/` tanpa menimpa (`-2`, `-3`). |
| `src/tools/backup.ts` | 4 tool admin: `backup_paket`, `daftar_backup`, `rencana_pulihkan`, `terapkan_pulihkan`. |

### 1.5 Reset keras + devtools (sesi lain, satu paket)

- `src/backup/reset.ts`: frasa `HAPUS SEMUA DATA` + kode 6 angka 10 menit + backup `lengkap`
  wajib terverifikasi + batas 1×/24 jam.
- `reset-boot.mjs`: memindah `data/` → `data.sampah-<stamp>/` saat boot; `auth_state/` tidak
  disentuh.
- `jaga-boot.mjs`: penghitung boot-loop (≥3 mati cepat < 90 detik → restart/matikan
  dimatikan untuk boot itu) + pembatal aksi menggantung.
- `src/devtools/{status,aksi,berkas}.ts`: 9 tool admin + `POST /dev/reset` bergerbang
  `AGENT_TOKEN`.

### 1.6 Jalur kirim bersama (dipakai semua fitur)

`src/kirim/antrean.ts` + `src/kirim/transport.ts`: jeda per tujuan (`KIRIM_JEDA_MS`, default
5 dtk), gabung teks `\n\n` maks 4000 char, berkas tidak digabung, batas global 1/dtk &
30/menit, waktu kirim terakhir disimpan di tabel `kirim` supaya restart tidak burst, maks 5
percobaan per baris.

---

## 2. Kenapa kiriman tidak berjarak 2 jam

Ini bukan bug. Ada dua hal berbeda yang mudah tertukar:

| | Yang berjalan tiap 2 jam | Yang membuat paket baru |
|---|---|---|
| Job | `backup-kirim` | `backup-harian` |
| Waktu | 00:00, 02:00, 04:00, … | **02:00 sekali sehari** |
| Tugas | mengantrekan paket yang **belum** terkirim | membuat paket `ringkas` baru |

Aturannya memang: tanpa paket baru → nol pesan, nol baris antrean. Jadi pemeriksa 2 jam
sebagian besar putaran **tidak punya apa pun untuk dikirim**. Paket baru lahir sekali sehari
pukul 02:00, atau saat manual `backup_paket`.

**Konsekuensi penting:** mengubah `setiapJam: 2` menjadi `1` **tidak** membuat backup datang
tiap jam. Ia hanya memeriksa lebih sering pada isi yang sama. Untuk benar-benar dapat paket
tiap jam, yang harus diubah adalah **pembuat paketnya**, bukan pemeriksanya.

### 2.1 Bukti dari screenshot user

Berkas yang masuk pukul 10:00 bernama `backup-ringkas-20261206-095443.abk`, caption
"Backup otomatis (12 KB). Simpan berkas ini di luar server."

- Stempel `095443` = paket **dibuat** 09:54:43.
- Caption itu berasal dari `src/backup/kirim-berkala.ts` (jalur `backup-kirim`), **bukan**
  dari tool manual — tool `backup_paket` mengantrekan tanpa caption.

Jadi: **backup manual TETAP masuk chat.** Bedanya, yang benar-benar mengirimkannya adalah
putaran `backup-kirim` pukul 10:00, bukan antrean langsung pukul 09:54. User melihat
"Backup otomatis", padahal asalnya dari perintah manualnya sendiri.

### 2.2 Celah yang perlu diperbaiki (belum terbukti, tapi jalurnya terbuka)

`src/tools/backup.ts` memanggil `antrePaketBackupWa()` tetapi **tidak** menulis baris ke
tabel `backup_terkirim`. Akibatnya `kirimBerkala()` tidak tahu paket itu sudah dikirim dan
memasukkannya sebagai kandidat lagi. Kalau tabel masih kosong (deploy baru), run pertama
justru mengirim paket terbaru — persis pola 09:54 → 10:00. Perbaikannya kecil: tulis
`catatBackup(nama, 'antre')` juga di tool manual.

### 2.3 `backup_sekarang` tidak pernah masuk chat — memang desain

Ini tool **pembukuan** (bukan backup aplikasi): `VACUUM INTO` ke
`data/backup/pembukuan-YYYYMMDD-HHMMSS.db`. Jalur kirim menolak `.db` dan seluruh isi
`data/backup/` untuk berkas bisnis. Jadi kalau user minta "kirim backup buku", yang benar
adalah `ekspor_laporan` (XLSX/PDF/CSV), bukan `backup_sekarang`.

---

## 3. Penilaian usulan impor lewat folder `data/import/`

**Setuju pada idenya. Tidak setuju pada "restart langsung memulihkan".**

Alasan menolak pemulihan otomatis untuk semua `.abk` di folder: `data/` adalah seluruh state
aplikasi. Satu berkas salah taruh atau sisa uji akan menimpa data produksi pada restart
berikutnya, tanpa konfirmasi. Risiko itu jauh lebih besar daripada manfaat menghemat satu
langkah chat.

### Rancangan yang disarankan

**Tingkat A — folder hanya untuk menaruh (paling aman).**
1. `.abk` ditaruh di `data/import/`.
2. Saat boot, **sebelum** `pulihkan-boot.mjs`: validasi nama + kepala `BKP1` + maks 20 MB,
   lalu **pindahkan** ke `data/backup/` tanpa menimpa.
3. Satu baris log `[impor] 1 paket dipindah ke data/backup/: …`.
4. Pemulihan tetap lewat `rencana_pulihkan` + `terapkan_pulihkan` + restart — jalur yang
   sudah teruji, lengkap dengan pratinjau dan kode 6 angka.

**Tingkat B — penanda eksplisit untuk langsung memulihkan.**
Hanya nama berakhiran `.abk.pulihkan` yang memicu pemulihan otomatis saat boot, dan wajib
membuat paket `lengkap` pengaman lebih dulu (gagal → batal). Nama `.abk` biasa hanya
dipindah ke `data/backup/`.

Yang tetap berlaku di kedua tingkat: pola nama wajib, `BKP1` wajib, maks 20 MB, tidak
menimpa, `auth_state/` hanya ikut pada mode `lengkap`, dan kegagalan impor **tidak boleh**
menggagalkan boot.

---

## 4. Dua prompt sesi berikutnya

Prompt lengkap siap tempel ada di **`docs/NEXT-SESSION.md`**, bagian "Sesi 5 + 6 backup".
Sengaja tidak disalin di sini supaya tidak ada dua versi yang berbeda.

Ringkasnya:

| Sesi | Tujuan | Isi |
|---|---|---|
| **Sesi 5** | backup benar-benar sampai | catat paket manual di `backup_terkirim`, `BACKUP_JAM_PAKET` + `BACKUP_SIMPAN_RINGKAS`, berkas gagal 5x memberi kabar ke dev + status `gagal_permanen`, perbaiki kalimat instruksi "file sedang dikirim" |
| **Sesi 6** | impor tanpa WhatsApp | folder `data/import/`, Tingkat A (pindah ke `data/backup/`) + Tingkat B (akhiran `.abk.pulihkan` memicu pemulihan dengan paket pengaman wajib) |

Sesi 5 wajib dulu. Sesi 5 menyentuh jalur kirim yang dipakai semua fitur; Sesi 6 menyentuh
boot. Kalau digabung dan salah satunya gagal, penyebabnya jadi susah dipisah.

---

## 5. Ringkasan untuk user

Backup manual **memang masuk chat**. Yang Anda lihat pukul 10:00 adalah paket buatan 09:54,
dikirim oleh pemeriksa 2 jam — itu sebabnya captionnya "Backup otomatis". Yang tidak terjadi
adalah kiriman **tiap 2 jam**, dan itu bukan bug: paket baru hanya dibuat sekali sehari pukul
02:00, jadi pemeriksa 2 jam sebagian besar putaran tidak punya apa-apa untuk dikirim.
Menurunkan 2 jam jadi 1 jam tidak mengubah apa pun kecuali paketnya juga dibuat tiap jam —
itu dua tombol berbeda. Usulan folder `data/import/` bagus dan saya dukung, dengan satu
koreksi: berkas di folder sebaiknya **dipindahkan ke `data/backup/`** dulu, bukan langsung
menukar seluruh `data/` saat boot, karena satu berkas salah taruh bisa menghapus data yang
sedang jalan.

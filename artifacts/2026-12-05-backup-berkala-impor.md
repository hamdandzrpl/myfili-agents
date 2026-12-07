# Sesi 2 perbaikan backup: kirim berkala + impor `.abk` (2026-12-06)

Status: **selesai lokal, belum diuji di panel.** Semua uji lolos; zip upload baru ada.

## Masalah yang ditutup

1. Paket backup ringkas hanya dikirim ke WhatsApp **hari Minggu**. Dev yang kehilangan server
   di hari Rabu tidak punya salinan terbaru di ponsel.
2. Berkas `.abk` yang dikirim balik ke bot **dibuang diam-diam**: `simpanDokumenMasuk` hanya
   menerima CSV/XLSX dan hanya jalan saat `gajiAktif()`. Jadi paket yang diunduh dari server
   tidak bisa dipulihkan lewat chat — harus lewat File Manager panel.

## Bagian B — job `backup-kirim` tiap 2 jam

Berkas: `src/backup/kirim-berkala.ts` (baru), `src/backup/jadwal.ts`, `src/memori.ts`,
`src/channels/whatsapp.ts`, `src/agents/agent.ts`.

- `JOB_BACKUP` bertambah satu entri `{ nama: 'backup-kirim', jam: 0, menit: 0, setiapJam: 2 }`.
  `cocokJadwal()` mengenali `setiapJam` (menit 0 tiap kelipatan 2 jam), `kunciPeriode()` memakai
  `backup-kirim:<tanggal>-<jam>` supaya satu slot hanya jalan sekali.
- Tabel baru di `data/agent.db`:
  `backup_terkirim (nama TEXT PRIMARY KEY, status TEXT, percobaan INTEGER, terakhir TEXT)`,
  status `antre|terkirim|gagal|terlalu_besar|dasar`. Helper: `bacaBackupTerkirim`,
  `daftarBackupTercatat`, `jumlahBackupTercatat`, `catatBackup`, `tandaiBackupTerkirim`,
  `outboxMenungguBerkas`.
- `kirimBerkala()`:
  - Hanya `mode === 'ringkas'` dan bukan `.rusak`. `lengkap`/`folder` tidak pernah diambil.
  - Tanpa `BACKUP_PASSPHRASE` atau tanpa `WA_DEV_NUMBER` -> tidak menulis apa pun.
  - **Satu berkas per putaran.** Empat paket baru = empat putaran, bukan satu burst.
  - Run pertama (tabel kosong) menandai semua paket lama `dasar` dan mengirim **hanya** yang
    terbaru.
  - `> 20 MB` -> `terlalu_besar` + satu pemberitahuan teks, tidak masuk antrean.
  - Baris `antre` lebih tua dari 6 jam dan tidak ada outbox menunggu -> `gagal`,
    `percobaan + 1`; setelah 3 percobaan kirim **satu** pemberitahuan lalu berhenti.
  - Baris `antre` ditulis **sebelum** masuk outbox; `terkirim` ditulis di
    `src/channels/whatsapp.ts` **sesudah** `sendMessage` sukses. Catatan ada di database, bukan
    memori proses: restart tidak mengirim ulang.
- Cabang "hanya hari Minggu" di `jalankanJobBackup` **dihapus**. Field `kirim_wa` pada
  `HasilJobBackup` juga dihapus. Retensi tidak berubah (ringkas 7, lengkap 4, folder 3).
- Instruksi admin di `src/agents/agent.ts` diperbarui: ringkas dikirim otomatis tiap 2 jam, dan
  dev boleh mengirim balik `.abk`.

## Bagian C — terima `.abk` dari WhatsApp

Berkas: `src/backup/impor-abk.ts` (baru), `src/channels/whatsapp.ts`.

- `terimaPaketBackup()` di channel: hanya untuk `documentMessage` berakhiran `.abk`.
  **Hanya dari `WA_DEV_NUMBER`** (`devJid`); nomor lain dapat balasan penolakan.
- `simpanPaketMasuk()` memeriksa:
  1. Nama `^backup-(ringkas|lengkap|folder)-\d{8}-\d{6}\.abk$` (nama lain ditolak dengan alasan).
  2. Ukuran 1..20 MB.
  3. Empat byte pertama `BKP1` (berkas tidak terenkripsi ditolak).
  4. Disimpan ke `data/backup/` dengan `flag: 'wx'`, nama bentrok memakai akhiran `-2`, `-3`.
- `POLA_PAKET` di `src/backup/paket.ts` diperluas menerima akhiran `-\d+` supaya paket impor
  tetap terlihat di `daftar_backup` dengan mode dan stempel waktu yang benar.
- Hasilnya dilampirkan ke body pesan sebagai keterangan teks untuk model (tetap tanpa path
  filesystem). Pemulihan memakai jalur lama: `rencana_pulihkan` -> `terapkan_pulihkan` ->
  restart (`pulihkan-boot.mjs`).

## Bukti uji

- `test/uji-backup-kirim-berkala.mjs` — 38 cek: run pertama + `dasar`, diam total tanpa paket
  baru, satu berkas per putaran untuk 4 paket, `lengkap` tidak pernah diambil, tanpa passphrase,
  `terlalu_besar`, batas 3 percobaan dengan satu pemberitahuan, restart membaca database,
  `backup_mati`, `tanpa_tujuan`.
- `test/uji-impor-abk.mjs` — 37 cek: validasi nama/kosong/`BKP1`/20 MB, simpan tanpa menimpa
  (`-2`, `-3`), muncul di `daftar_backup`, `rencana_pulihkan` (kode 6 angka + pratinjau),
  kode salah ditolak tanpa mengubah data, staging `data/restore/<stamp>/`, **pemulihan nyata
  lewat `pulihkan-boot.mjs`** dengan `data.sebelum-pulih-<stamp>/` berisi data lama, dan
  **jumlah baris tiap tabel sama dengan `manifest.ringkas_db`** (10 tabel dibandingkan), serta
  passphrase berbeda ditolak.
- `test/jalankan-semua-uji.cmd`: **1703 cek / 0 gagal / 6 dilewati** (6 dilewati = validasi
  Python/pypdf yang tidak terpasang di mesin uji, bukan fitur backup).
- `test/uji-backup-jadwal.mjs` disesuaikan: 5 job, `backup-kirim` tiap 2 jam, `kirim_wa` dihapus.

## Zip

`artifacts/pterodactyl-upload-2026-12-06.zip` — 514,9 KB, 15 entry, `dist/` 6 file,
entry ber-pemisah `/`, tanpa backslash. Dibuat dengan `pack.cmd`.

## Yang belum terbukti (jangan diklaim jalan di panel)

1. Job `backup-kirim` belum pernah berjalan 2 jam di server panel, dan berkas `.abk` sungguhan
   belum pernah diterima WhatsApp dev.
2. Unduhan `documentMessage` `.abk` sungguhan lewat baileys di panel belum diuji.
3. Batas 20 MB WhatsApp untuk berkas sungguhan belum dicoba.

## Tiga uji manual yang diminta

1. Kirim satu berkas `.abk` (hasil `backup_paket` mode ringkas) ke bot dari nomor dev. Harapan:
   bot membalas "Paket diterima, … Minta `rencana_pulihkan` dengan nama ini …".
2. Jalankan `rencana_pulihkan` -> `terapkan_pulihkan` -> restart. Harapan: jumlah baris tiap
   tabel sama dengan laporan pratinjau, dan `data.sebelum-pulih-<stamp>/` muncul di samping
   `data/`.
3. Tunggu 2 jam (atau jalankan `jalan_job` `backup-kirim` kalau devtools nyala). Harapan: satu
   berkas `.abk` baru masuk, dan putaran berikutnya diam kalau tidak ada paket baru.

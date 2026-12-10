# Backup dua jalur: otomatis tiap jam + manual — 2026-12-10

Status: **terbukti lokal**. **Belum diuji di panel.**

## Masalah yang diselesaikan

User berulang kali merasa data tidak dibackup karena paket tidak muncul/tidak sampai. Potret
kode sebelum perubahan:

1. `backup-harian` hanya diperiksa tiap **24 jam** (`BACKUP_JAM_PAKET` default 24). Jadi satu
   hari cuma satu kesempatan paket.
2. `backup-kirim` jalan tiap 2 jam dan **tidak** menjamin paket yang baru dibuat langsung
   terkirim tick itu.
3. `backup-mingguan` + `backup-bulanan` (mode `lengkap`) tetap dijadwalkan tiap pekan/bulan
   padahal mode `lengkap` **tidak pernah dikirim** ke mana pun — hanya menumpuk disk.
4. Retensi `ringkas` hanya 7 paket, dan `rawatPaket()` **tidak tahu** paket mana yang masih
   menunggu kirim, sehingga bisa menghapus paket yang belum terkirim.

## Yang diubah

### `src/backup/jadwal.ts`
- **Tiga job** (bukan empat): `backup-harian` → `rawat-backup` → `backup-kirim`, urutan ini
  wajib karena `backup-kirim` harus paling akhir supaya paket yang lahir tick itu langsung
  terpilih.
- `backup-harian`: `setiapJam = jamPaketBackup()`, default sekarang **1** (dicek tiap jam).
  Nilai 24 tidak lagi sah; jatuh ke 1.
- `backup-kirim`: `setiapJam` 2 → **1**.
- `backup-mingguan`/`backup-bulanan` dikeluarkan dari `konfigurasiJobBackup()`, tetapi tetap
  ada di `JOB_MANUAL` + `cariJob()`, jadi `jalan_job` manual (`backup-mingguan`,
  `backup-bulanan`) masih jalan.
- `simpanRingkasBackup()` default 7 → **24** (batas 3..72).
- Fungsi baru `paketBelumTerkirim()`: memakai `daftarBackupTercatat()` dan membuang status
  `terkirim`/`dasar`/`terlalu_besar`; kalau tabel tidak terbaca → `console.warn` + daftar
  kosong (job tidak pernah gagal karena ini).
- Kedua panggilan `rawatPaket()` (di cabang `rawat-backup` dan di akhir job) sekarang
  meneruskan `janganHapus: paketBelumTerkirim()`.

### `src/backup/paket.ts`
- `rawatPaket()` menerima `janganHapus?: string[]` → dibentuk `Set`, dilewati sebelum
  `rmSync`. Default retensi `ringkas` 7 → 24.
- `paket.ts` **tidak** mengimpor `memori.ts`; daftar pelindung disuplai pemanggil. Ini
  menjaga modul paket tetap bebas ketergantungan ke penyimpanan memori.

### `src/tools/backup.ts`
- `daftar_backup` menambah field `ringkas`:
  `{ terakhir_dibuat, umur_jam, jumlah_ringkas, belum_terkirim, jadwal, retensi_ringkas }`.
  Bentuk lama (`paket`, `gagal_kirim`) tidak berubah.
- Helper `waktuPaketMs()`: ubah stempel nama paket (WIB) → epoch ms untuk `umur_jam`.

### `src/devtools/status.ts`
- `ENV_DIPANTAU` menambah 4 nama env backup: `BACKUP_JAM_PAKET`, `BACKUP_SIMPAN_RINGKAS`,
  `BACKUP_PAKSA_JAM`, `BACKUP_HANYA_JIKA_BERUBAH` (nama saja, nilai tidak dibaca).

### Uji
- `test/uji-backup-jadwal.mjs`: 3-job + urutan, default 1 jam, retensi 24, `jam=24` jatuh ke 1,
  kunci periode per slot, plus perbaikan harness (DB memori terpisah + `closeMemori` sebelum
  hapus folder supaya Windows tidak EPERM).
- `test/uji-backup-sidik.mjs`: harness sama (DB memori terpisah + `closeMemori`); tidak ada
  perubahan pada logika sidik maupun `TABEL_SIDIK`.
- **Baru** `test/uji-backup-alur-jam.mjs`: tiga jam berurutan (dibuat → `tidak_ada_perubahan` →
  dibuat lagi setelah satu jurnal baru), kirim di tick yang sama (tepat satu baris outbox
  `jenis='backup'`, status `antre`, tick berikutnya nol baru), retensi melindungi paket
  `antre`, dan field `ringkas` di `daftar_backup`. Terdaftar di `test/jalankan-semua-uji.cmd`.

Tidak ada perubahan skema DB. Tidak ada dependency baru.

## Bukti

| Pemeriksaan | Hasil |
|---|---|
| Suite penuh | **2330 LULUS / 0 GAGAL / 7 DILEWATI** (baseline 2261, +69) |
| `test/uji-backup-jadwal.mjs` | exit 0, 63 LULUS |
| `test/uji-backup-alur-jam.mjs` | exit 0 |
| `test/uji-backup-sidik.mjs` | exit 0 |
| `npx vite build` | sukses (exit 0) |
| Boot nyata (`PORT=8792 WA_ENABLED=false BACKUP_ENABLED=true`) | `/healthz` = `200 ok` |
| Log boot | `[backup] paket tiap 1 jam (01:00), simpan 24, kirim tiap 1 jam, hanya-jika-berubah=ya, paksa tiap 24 jam` |
| `pack.cmd` | `artifacts/pterodactyl-upload-2026-12-10.zip` 835.5 KB, 89 entry, `dist/` 6 file |
| Isi zip | 0 backslash, 0 `.env`, 0 `.db`, 0 `auth_state`, 0 `node_modules`; `src/backup/jadwal.ts` + `sidik.ts` ikut |

## Catatan penting untuk panel

1. **Kode ini belum pernah jalan di panel.** Semua bukti di atas dari mesin lokal.
2. **`BACKUP_JAM_PAKET` tidak perlu diisi** untuk perilaku baru; defaultnya sudah 1. Kalau di
   panel `.env` masih berisi `BACKUP_JAM_PAKET=24`, nilai itu **tidak lagi sah** dan otomatis
   jatuh ke 1 — tetapi lebih rapi kalau barisnya dihapus/diubah.
3. **Risiko disk jujur.** Paket `ringkas` ±0,9 MB (data asli 874 KB). Kalau data berubah terus
   tiap jam → ±21 MB/hari. Retensi 24 paket ≈ **±21 MB total** (bukan per hari), jadi aman;
   paket yang belum terkirim ikut ditahan dan bisa menambah beberapa MB sampai terkirim.
4. `backup-kirim` hanya mengirim kalau `BACKUP_PASSPHRASE` terisi dan `WA_DEV_NUMBER` benar.
   Tanpa passphrase lognya `backup-kirim dilewati: tanpa_passphrase` — itu bukan kerusakan.

## Skrip uji 10 menit untuk user (sesudah upload)

1. `status_sistem` di chat dev → lihat `ringkas.terakhir_dibuat` dan `belum_terkirim`.
2. Tunggu pergantian jam berikutnya (WIB).
3. Cek log panel: harus ada **dua** baris `[backup] backup-harian ok: ...` atau
   `[backup] backup-harian dilewati: tidak_ada_perubahan`, lalu `[backup] backup-kirim ok ...`
   (kalau passphrase terisi) pada tick yang sama.
4. Kalau ada perubahan data: satu berkas `.abk` masuk ke WhatsApp nomor dev pada tick itu.
5. Tanpa perubahan data: tidak ada berkas, dan itu **benar** — data tidak berubah = tidak perlu
   paket baru.

## Yang masih terbuka

- Penyebab insiden 2026-12-09 15:00–20:39 (paket 13 KB lalu restore 20:42) **belum dipastikan**;
  butuh `logs/app-2026-12-09.log.1` (jam 00:00–20:36) dari panel. Perbaikan sidik v2 nyata
  tetapi **bukan** penyebab insiden itu.
- `git push origin main` gagal **403** (`Permission to hamdandzrpl/myfili-agents.git denied to
  alifsmkn1kawali`). Commit lokal sudah ada; perlu kredensial akun yang punya akses tulis.

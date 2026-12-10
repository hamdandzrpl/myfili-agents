# 2026-12-10 — Sidik di manifest, `cocokkan_paket`, kirim dijarangkan

Sesi kerja: **2026-12-10 (ketiga)**. Tujuan: user tidak bisa tahu paket backup mana yang
mewakili kondisi server terkini. Solusi bukan mengganti format berkas (`.abk` tetap apa
adanya), tetapi menambah **sidik isi paket**, **perbandingan paket vs server lewat chat**, dan
**pengurangan kebisingan kiriman**.

Semua bukti di bawah **lokal**. **Belum diuji di panel Pterodactyl.**

## Yang berubah

| # | Berkas | Isi |
|---|---|---|
| 1 | `src/backup/paket.ts` | `sidik_data` dihitung dari **folder salinan DB** di dalam `buatPaket` (sebelum ZIP dibuat), disimpan ke `manifest.sidik_data`. Field opsional — paket lama tanpa field ini tetap sah. Fungsi baru `bacaManifest()` membaca manifest tanpa memeriksa sha256 seluruh isi (dipakai jalur kirim). |
| 2 | `src/backup/cocokkan.ts` (baru) | `cocokkanPaket(berkas)`: verifikasi paket, ekstrak DB ke folder temp, hitung COUNT + `max(id)`/`max(tanggal)` per tabel `TABEL_SIDIK`, bandingkan dengan `jalurDb()` live. Folder temp dihapus di `finally`. **Baca saja** — tidak menulis ke `data/`, tidak memanggil model, tidak mengubah status paket. |
| 3 | `src/tools/backup.ts` | Tool admin **`cocokkan_paket`** (`berkas`, wajib `basename`). Keluaran: `sidik_paket`, `sidik_server`, `sidik_sama` (`true`/`false`/`null`), `per_tabel[{db,tabel,paket,sekarang,selisih}]`, `terakhir[{paket_max,sekarang_max}]`, `catatan`. |
| 4 | `src/backup/kirim-berkala.ts` | `jamKirimBackup()` (`BACKUP_KIRIM_JAM`, default 24, 1..24, tidak sah → 24 + `console.warn`). Gerbang di `kirimBerkala()`: kalau `>1` dan jam WIB bukan kelipatan → keluar `bukan_jadwal_kirim`. Catatan `.terkirim-sidik.json` (tulis atomik) + `catatKirimSukses()`. Paket yang `sidik_data`-nya sama dengan catatan → dilewati (`sidik_sama_terkirim`). Label perbandingan satu baris di caption. |
| 5 | `src/channels/whatsapp.ts` | Setelah `sendMessage` berkas backup sukses: `tandaiBackupTerkirim` **lalu** `catatKirimSukses(...)` — catatan sidik hanya ditulis setelah kiriman benar-benar sukses. |
| 6 | `src/backup/jadwal.ts`, `src/devtools/status.ts` | Log boot menyebut jadwal kirim (`kirim tiap N jam`); `BACKUP_KIRIM_JAM` masuk `ENV_DIPANTAU`. |

Tidak ada tabel/kolom DB baru. `TABEL_SIDIK` **tidak diubah**. Format `.abk` **tidak diubah**.
Alur staging `pulihkan.ts` tidak disentuh.

## Uji

| Uji | Isi | Hasil |
|---|---|---|
| `test/uji-cocokkan-paket.mjs` (**baru**) | sidik paket == sidik live saat data diam; tambah 1 jurnal → `sidik_sama` false + `selisih` +1; paket tanpa `sidik_data` → `sidik_sama` null tanpa error; tidak ada sisa folder temp | 20 LULUS |
| `test/uji-backup-saring-kirim.mjs` (**baru**) | `BACKUP_KIRIM_JAM` default/tidak sah; `=24` melewati tick 13:00; tick 00:00 kirim; label "sama"/"lebih lama"; sidik sama catatan → tidak diantre; catatan rusak/hilang → tetap kirim; paket lama → label "tanpa sidik" + tetap kirim | 22 LULUS |
| `test/uji-backup-sidik.mjs` | +2 cek: `sidik_data` di manifest == `hitungSidik` live; manifest tanpa sidik tetap benar | 62 LULUS |
| `test/uji-backup-alur-jam.mjs` | ditambah `BACKUP_KIRIM_JAM=1` (uji ini memang menguji kirim di tick yang sama) | 25 LULUS |

**Suite penuh (`test\jalankan-semua-uji.cmd`): 2326 LULUS / 0 GAGAL / 7 DILEWATI**
(baseline 2330 — lihat catatan di bawah). Log: `artifacts/suite-cocokkan.log`.

Catatan jujur soal angka: baseline `2330` (2026-12-10 sesi sebelumnya) dihitung dari log
`suite-token.log` yang isinya versi `uji-backup-jadwal.mjs` **lama** (66 cek, "lima job").
Versi `uji-backup-jadwal.mjs` yang sekarang (sudah 3 job) hanya 62 cek, jadi total **turun 4**
bukan karena regresi tetapi karena uji lama itu sudah dipangkas di sesi sebelumnya. Tabungan
cek baru sesi ini: `20 + 22 + 2` = **+44**. Rincian per berkas ada di `suite-cocokkan.log`.

## Build + boot + paket

- `cmd /c sync.cmd` -> `npx vite build` sukses (`dist/server.mjs` 6.687 byte).
- Boot nyata `PORT=8792 WA_ENABLED=false BACKUP_ENABLED=true DEVTOOLS_ENABLED=true`:
  `/healthz` = **200 ok**, log boot
  `[backup] paket tiap 1 jam (01:00), simpan 24, kirim tiap 24 jam, hanya-jika-berubah=ya, paksa tiap 24 jam`,
  lalu `[backup] backup-kirim dilewati: bukan_jadwal_kirim` — **gerbang jadwal kirim terbukti
  hidup di proses nyata**, bukan hanya di uji.
- `cmd /c pack.cmd` -> `artifacts/pterodactyl-upload-2026-12-10.zip`
  (**847,0 KB / 90 entry**; memuat `src/backup/cocokkan.ts`).

## TIDAK dikerjakan beserta alasannya

- **Migrasi `.zip`:** format `.abk` (BKP1 + enkripsi) sengaja dipertahankan. Mengganti ke `.zip`
  menghilangkan enkripsi dan membuat berkas di chat terbaca sebagai arsip rusak.
- **`dump.sql` native:** SQLite tidak punya alat dump bawaan tanpa dependency; menambah
  dependency ditolak aturan workspace, dan `.abk` (SQLite utuh) sudah bisa dibuka viewer mana pun
  setelah di-dekripsi.
- **`clients/<client_id>/`:** `client_id` tidak ada di model data; model bisnisnya **satu klien =
  satu workspace** (`duplikat-workspace.cmd`). Menambah folder per klien akan mengarang konsep
  yang belum ada.
- **Gerbang baru untuk `reset_data`:** ditunda sesuai keputusan sesi. Tidak ada gerbang tambahan
  di sesi ini.

## Risiko yang harus diketahui

- Semua perubahan **belum diuji di panel**. Label "sama" hanya untuk **data usaha** (tabel
  `TABEL_SIDIK`), **bukan seluruh server** — flue.db, outbox, arsip, job tidak ikut dibandingkan.
- `cocokkan_paket` mengekstrak DB paket ke folder temp OS; pada paket besar ini butuh ruang
  sementara sebesar isi DB (paket ringkas ~7 MB). Folder dibersihkan di `finally`.
- `catatKirimSukses` menulis `.terkirim-sidik.json` di `data/backup/`. Berkas ini bukan paket
  (nama tidak cocok `POLA_PAKET`), jadi tidak ikut retensi maupun `daftar_backup`.

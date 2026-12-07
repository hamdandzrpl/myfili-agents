# Sesi 2 devtools — reset keras, devtools admin, batas laju

Tanggal: 2026-12-05
Rencana acuan: `artifacts/2026-12-05-rencana-backup-devtools.md` §7, §8, §11, §12, §14
Ruang kerja: `flue/apps/agent/` (sync ke `sandbox/` untuk build + uji).

## Yang dibangun

### 1. Reset keras (`src/backup/reset.ts`, `reset-boot.mjs`)

Alur dua langkah, semua gerbang berurutan dan tidak bisa dilonggarkan:

1. `rencanaReset()` — hanya nomor dev. Menampilkan `ringkasHilang` (jumlah usaha, jurnal, arsip,
   profil, ukuran DB) dan membuat kode 6 angka berlaku 10 menit.
2. `siapkanReset()` — wajib: kode benar, frasa literal `HAPUS SEMUA DATA`, lalu **membuat backup
   mode `lengkap` dan memverifikasinya**. Backup gagal -> `backup_gagal`, tidak ada penanda reset.
   Batas 1x/24 jam lewat `data/ctl/reset-terakhir.json`.
3. Penanda `data/ctl/reset-diminta.json` ditulis. **Data tidak dipindah saat server hidup.**
4. Boot berikutnya, `reset-boot.mjs` (dipanggil `boot.mjs` sebelum `dist/server.mjs`):
   `data/` di-rename ke `data.sampah-<stamp>/` **di samping** `data/`, `data/` baru dibuat kosong,
   `reset-terakhir.json` ditulis ulang di data baru supaya batas 24 jam bertahan.
   `auth_state/` tidak pernah disentuh.
5. Job `rawat-sampah` (04:30) membuang `data.sampah-*` yang lebih tua dari 7 hari.

Jalur non-model: `POST /dev/reset`, wajib `AGENT_TOKEN` + header `x-kode-reset` 6 angka. Tanpa
`AGENT_TOKEN` endpoint mati (503). Endpoint hanya menulis penanda; reset tetap terjadi saat boot.

**Penyimpangan dari rencana:** folder sampah `data.sampah-<stamp>/` (saudara `data/`), bukan
`data/.sampah-*` di dalamnya. Rename folder ke subdirektori sendiri ditolak OS (`EINVAL` di
Windows dan Linux) — pelajaran yang sama dengan `data.sebelum-pulih-*` di Sesi 1. `rawatSampah`
dan job `rawat-sampah` mencari pola `data.sampah-*` di akar app.

### 2. Devtools admin (`src/devtools/`, `src/tools/devtools.ts`)

9 tool, hanya dipasang kalau `DEVTOOLS_ENABLED=true` **dan** nomor = `WA_DEV_NUMBER`; gerbang
`jidDev()` diulang di setiap `run`.

| Tool | Isi |
|---|---|
| `status_sistem` | uptime, RAM, ukuran + jumlah baris DB, status WA, job terakhir, waktu build, sisa disk, jatah aksi |
| `diagnosa` | `PRAGMA quick_check` per DB, antrean outbox, galat 24 jam, ada/tidak `auth_state`, daftar **nama** env yang terisi — tidak pernah nilainya |
| `rencana_reset` | pratinjau + kode 6 angka 10 menit |
| `reset_data` | kode + frasa -> backup lengkap -> penanda reset |
| `restart_server` | hitung mundur 30-300 dtk, alasan wajib, ditulis ke `data/ctl/aksi.json` |
| `batal_restart` | membatalkan hitung mundur |
| `matikan_server` | menulis `data/ctl/mati.json`; boot berikutnya `WA_ENABLED=false` |
| `jalan_job` | menjalankan satu job jadwal sekarang |
| `bersihkan_berkas` | pratinjau dulu + kode 10 menit; hanya `data/masuk`/`data/ekspor` lebih tua dari N hari |

Hitung mundur **tertulis di berkas**, bukan `setTimeout` saja: proses yang mati di tengah
membatalkan aksinya. `jaga-boot.mjs` memindah `aksi.json` yang tertinggal ke `aksi-batal.json`,
dan app melaporkannya ke dev sekali lewat `laporkanAksiDibatalkan()`.

Penjaga boot-loop: `data/ctl/boot.json {terakhir, beruntun}`. Proses hidup < 90 dtk lalu mati ->
`beruntun++`; `>= 3` -> restart/matikan ditolak untuk boot itu, console menulis
`[dev] boot loop terdeteksi`.

### 3. Batas laju (`src/laju.ts`)

Jendela 1 jam di `data/ctl/laju.json`: backup 20, pulihkan 3, restart 5, matikan 5, bersihkan 5.
`catatLaju` melempar `LajuError` (kode `batas_laju`). Dicatat **setelah** gerbang lain lolos,
supaya penolakan karena alasan kosong tidak menghabiskan jatah. Dipakai `src/tools/backup.ts`
(backup + pulihkan) dan `src/devtools/aksi.ts`/`berkas.ts`.

### 4. Flag & env

`DEVTOOLS_ENABLED=false` (default). `BACKUP_ENABLED=false` sudah ada dari Sesi 1.
`pack-upload.ps1` `$wajib` diperluas: `pulihkan-boot.mjs`, `jaga-boot.mjs`, `reset-boot.mjs`;
`BACA-INI.txt` dan `ENV-CONTOH.txt` menyebut `BACKUP_*` dan `DEVTOOLS_ENABLED`.

### 5. Instruksi agent

Blok devtools di `src/agents/agent.ts` hanya masuk prompt kalau `admin && DEVTOOLS_ENABLED`.
Blok itu menyebut frasa reset dan aturan tegas: **jangan sebut frasa sebelum user memintanya dua
kali dengan tegas**. Model yang menjelaskan; kode hanya transport dan gerbang.

## Bukti uji

Dijalankan di `sandbox/` setelah `cmd /c sync.cmd` dan `npx vite build`:

- `node test/uji-devtools-aksi.mjs` -> **55 LULUS / 0 GAGAL**
- `node test/uji-reset.mjs` -> **52 LULUS / 0 GAGAL**
- `node test/uji-backup-tool.mjs` -> 34 LULUS / 0 GAGAL (regresi batas laju)
- `test\jalankan-semua-uji.cmd` -> **1536 cek / 0 gagal / 6 dilewati, 22 berkas**

6 dilewati = validasi format ekspor yang butuh Python (`openpyxl`/`Pillow`/`pypdf`), bukan
kegagalan.

Cakupan `uji-reset.mjs` (52): tanpa frasa/kode ditolak; kode salah, JID lain, tanpa frasa, "ya",
huruf kecil ditolak; backup `lengkap` tanpa passphrase -> `backup_gagal`; `reset-diminta.json`
ditulis; kode sekali pakai; reset kedua <24 jam -> `batas_laju`; boot reset memindah `data/` ke
`data.sampah-*` sementara `auth_state/creds.json` identik byte-per-byte; `laju.json` ikut ke
sampah; `rawatSampah` hanya membuang >7 hari; stamp `../jahat` ditolak.

Cakupan `uji-devtools-aksi.mjs` (55): `boot.json` beruntun 0/1/2/3 lalu reset setelah >90 dtk;
`restart` menulis `aksi.json` + batal + `aksi_berjalan`; boot loop >=3 menolak restart & matikan;
alasan wajib; `mati.json`; aksi menggantung -> `aksi-batal.json` lalu dilaporkan sekali; batas
laju 5/jam menolak yang ke-6; `pratinjauBersih`/`hapusBersih` (kode wajib, kode salah,
kedaluwarsa, berkas baru tidak ikut).

Asap manual: `status_sistem`/`diagnosa` (hanya nama env), dan `POST /dev/reset` -> 401 tanpa auth,
400 kode bukan 6 angka, 409 tanpa rencana.

## Jebakan yang ditemukan

- `jalankan-semua-uji.cmd` semula berakhir LF, sehingga `cmd.exe` melewati baris `call` pertama
  dan suite tidak lengkap. Dikonversi ke CRLF di `flue/apps/agent/test/` dan `sandbox/test/`.
  Kalau berkas ini diedit lagi, pastikan CRLF.
- `src/laju.ts` dipindah dari `src/devtools/` ke `src/` supaya `src/backup/pulihkan.ts` bisa
  mengimpornya tanpa siklus lintas lapisan.

## Belum terbukti (jujur)

- Semua ini **lokal**, belum di panel Pterodactyl. Reset boot, penjaga boot-loop, dan hitung
  mundur restart belum diuji dengan proses server sungguhan.
- Belum ada percakapan WhatsApp nyata yang memakai tool devtools.
- Tidak dibuat (sesuai batas): tool pengubah `.env`, shell bebas, penghapusan data di luar folder
  uji sementara.

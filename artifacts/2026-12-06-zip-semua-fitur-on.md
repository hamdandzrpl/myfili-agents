# 2026-12-06 — Zip "semua fitur ON" (siap uji panel)

Permintaan user: buat zip baru dengan **semua saklar `true`**, sertakan `.env.example` di
dalam zip, supaya pekerjaan user hanya mengisi `.env` lalu start server.

---

## 1. Yang berubah

### 1.1 `.env.example` di app (`flue/apps/agent/.env.example`)

Ditulis ulang total. Semua fitur sekarang **aktif**, bukan dikomentari:

| Env | Nilai | Arti |
|---|---|---|
| `WA_ENABLED` | `true` | WhatsApp hidup |
| `JADWAL_ENABLED` | `true` | rekap harian + pengingat |
| `BUKU_ENABLED` | `true` | **pembukuan** (sebelumnya dikomentari = mati) |
| `BUKU_GAJI` | `true` | gaji + slip |
| `BACKUP_ENABLED` | `true` | backup otomatis + tool backup |
| `BACKUP_PASSPHRASE` | `ubah-passphrase-ini` | **terisi**, supaya backup mingguan/bulanan dan kirim `.abk` jalan |
| `BACKUP_TUJUAN` | `lokal` | tidak ada tujuan luar |
| `DEVTOOLS_ENABLED` | `true` | status/diagnosa/restart untuk nomor dev |
| `CUSTOM_VISION` | `true` | bot membaca gambar |
| `CUSTOM_MAX_TOKENS` | `8192` | |
| `CUSTOM_CONTEXT_WINDOW` | `128000` | |
| `CUSTOM_REASONING` | `false` | |
| `KIRIM_JEDA_MS` / `KIRIM_GABUNG_MS` | `5000` / `4000` | default antrean |

Yang **harus** diisi user (3 baris):
`CUSTOM_API_KEY`, `WA_DEV_NUMBER`, `BACKUP_PASSPHRASE` (ganti dari placeholder).

Opsional: `JINA_API_KEY` (untuk `web_search`), `AGENT_TOKEN`, `WA_PAIRING_NUMBER`,
`WA_WEB_VERSION`, `JADWAL_UJI`.

### 1.2 `pack-upload.ps1`

- `ENV-CONTOH.txt` di zip disamakan isinya dengan `.env.example` (teks identik, hanya beda
  akhir baris CRLF vs LF — sudah dicek byte-per-byte, bedanya hanya di `\r`).
- **`.env.example` sekarang ikut masuk zip** (sebelumnya tidak ada di zip sama sekali).
- `BACA-INI.txt` bagian 3 ditulis ulang: menyebut `.env.example`, cara `cp .env.example .env`,
  daftar yang wajib diisi.
- `BACA-INI.txt` bagian 9 (baru): daftar fitur yang aktif di contoh `.env`, supaya tidak ada
  yang menyala diam-diam.

### 1.3 `src/app.ts` + `src/notifikasi.ts` — log status fitur

Satu baris saat boot:

```
[fitur] WA=nyala JADWAL=nyala BUKU=nyala BUKU_GAJI=nyala BACKUP=nyala DEVTOOLS=nyala VISION=nyala PASSPHRASE=terisi
```

Plus peringatan eksplisit kalau `BUKU_ENABLED` mati atau `BACKUP_PASSPHRASE` kosong. Hanya
nyala/mati yang dicetak — nilai env rahasia tidak pernah keluar. Tujuannya: kalau nanti ada
fitur yang "tidak muncul", penyebabnya terbaca dari log panel tanpa menebak isi `.env`.

Terbukti lokal (satu run `boot.mjs` dengan env uji):

```
[dev] nomor dev: 62811****111
[fitur] WA=mati JADWAL=mati BUKU=nyala BUKU_GAJI=nyala BACKUP=nyala DEVTOOLS=nyala VISION=nyala PASSPHRASE=terisi
```

### 1.4 `src/backup/jadwal.ts` — penahan banjir notifikasi

Karena `BACKUP_ENABLED=true` sekarang benar-benar menyala, bug lama (kegagalan backup dicoba
ulang tiap menit dan mengirim `[GALAT]` berulang) akan langsung terpicu. Perbaikannya:
`opsi.tandai(kunci)` sekarang juga dipanggil di blok `catch`, jadi kunci periode tetap tertulis
walau job gagal. Proses yang mati di tengah job tidak sampai ke `catch`, jadi percobaan ulang
setelah crash tetap berjalan.

---

## 2. Bukti

| Uji | Hasil |
|---|---|
| `test/jalankan-semua-uji.cmd` (dari `sandbox/`) | **1718 LULUS / 0 GAGAL / 12 DILEWATI**, 30 berkas, exit 0 |
| `node test/uji-panel.mjs` | **SEMUA CEK LULUS** |
| `uji-backup-jadwal.mjs` (setelah perubahan `tandai` di catch) | lulus, exit 0 |
| `uji-buku`, `uji-backup-tool`, `uji-backup-kirim-berkala`, `uji-gaji`, `uji-multibuku` | exit 0 |
| Boot uji dengan semua flag nyala | baris `[fitur]` muncul, tidak ada error |

Log mentah: `artifacts/uji-final-2026-12-06.log`.

12 "DILEWATI" itu bukan kegagalan: 6 di antaranya validasi XLSX/PNG/PDF/ZIP yang butuh
Python+openpyxl/Pillow/pypdf yang tidak terpasang di mesin ini, sisanya penanda jalur uji
yang memang dilewati (`BACKUP_ENABLED=false`, "tanpa nomor dev", dsb).

**Belum diuji di panel.** Yang terbukti hanya lokal.

---

## 3. Isi zip

`artifacts/pterodactyl-upload-2026-12-06.zip` — **525,2 KB / 537.778 byte**, **18 entry**,
dibuat 09:40.

```
.env.example          <- BARU di zip
.npmrc
BACA-INI.txt
ENV-CONTOH.txt
boot.mjs
catat-log.mjs
jaga-boot.mjs
pulihkan-boot.mjs
reset-boot.mjs
package.json
package-lock.json
dist/app.mjs (+map)
dist/server.mjs (+map)
dist/providers-DEpGMQT5.mjs (+map)   <- cocok dengan import di server.mjs
logs/BACA-INI.txt
```

Diverifikasi ulang: `dist/server.mjs` mengimpor `providers-DEpGMQT5.mjs`, dan berkas itu
memuat `logFitur` serta `opsi.tandai(kunci)` di dalam `catch`. Tidak ada entry ber-backslash,
`dist/` berupa folder.

---

## 4. Langkah user di panel

1. Upload zip ke `/home/container`, Unarchive (timpa).
2. `cp .env.example .env` (atau salin `ENV-CONTOH.txt`).
3. Isi 3 baris: `CUSTOM_API_KEY`, `WA_DEV_NUMBER`, `BACKUP_PASSPHRASE`.
4. Start. Tunggu `[flue] Server listening`.
5. Cek log panel memuat baris `[fitur]` — kalau `BUKU=nyala`, pembukuan siap dipakai.

Yang **jangan** diubah: `.npmrc` (harus ada `allow-git=all`), `CMD_RUN` (tetap `npm start`).

---

## 5. Risiko yang perlu diketahui

- `DEVTOOLS_ENABLED=true` memasang tool restart/matikan/reset untuk `WA_DEV_NUMBER`. Untuk
  uji ini memang diinginkan; sebelum dipakai klien sungguhan, matikan lagi.
- `BACKUP_PASSPHRASE=ubah-passphrase-ini` adalah placeholder. Kalau dibiarkan, paket backup
  terenkripsi dengan kata yang diketahui publik. **Wajib diganti.**
- Job `backup-mingguan` (Minggu 02:30) dan `backup-bulanan` (tgl 1 03:00) memakai mode
  `lengkap` (memuat `auth_state/`). Sekarang passphrase terisi, jadi keduanya bisa jalan.
  Paketnya **tidak pernah dikirim ke WhatsApp** — hanya tersimpan di `data/backup/`.
- Uji ini menyalakan semua fitur sekaligus, jadi kalau ada yang gagal, penyebabnya dibaca dari
  baris `[fitur]` + `logs/galat-*.log`, bukan dari menebak.

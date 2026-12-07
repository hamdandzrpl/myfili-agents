# Laporan — Duplikat workspace untuk klien

Tanggal: 2026-12-02 (Asia/Jakarta)
Status: **terbukti lokal**.

## Yang user mau (koreksi dari pendekatan sebelumnya)

Bukan potongan source saja, tapi **salinan utuh workspace ini** termasuk `sandbox/`, dokumen, dan
semua script. Yang tidak mau dibawa: barang berat hasil download.

Pendekatan pertama saya (template source-only + ganti nama paket) **salah sasaran**: user ingin
workspace apa adanya sebagai "pack awal" yang nanti ditambahi role sesuai permintaan klien.
Script `buat-template`/`buat-klien` sudah dihapus supaya tidak ada dua cara yang bersaing.

## Perhitungan ukuran

Total workspace: **334,8 MB**, 26.873 file. Yang berat cuma tiga:

| Item | Ukuran |
|---|---|
| `sandbox/node_modules` | 219,5 MB |
| `flue/fl.zip` + `flue.zip` | 54,5 MB |
| `flue/.git` | 47,6 MB |
| **Jumlah berat** | **321,5 MB** |
| **Sisa (layak disalin)** | **13,3 MB** |

## Yang dibuat: `duplikat-workspace.cmd` / `.ps1`

```cmd
duplikat-workspace.cmd nama-klien
```

Menyalin seluruh workspace dengan `robocopy /MIR`, melewati:

| Dilewati | Alasan |
|---|---|
| `node_modules/` | dibuat ulang `npm install` |
| `.git/` | riwayat upstream, tidak perlu per klien |
| `fl.zip`, `flue.zip` | arsip sisa, bukan bagian project |
| `.env` | **rahasia** (API key asli) |
| `auth_state/` | **rahasia** (sesi WhatsApp) |
| `dist/` | hasil build, dibuat ulang |
| `backup/`, `_stage_pack/`, `*.log` | sisa generate |

Setelah menyalin, script membuat `sandbox\.env` dari `.env.example` (kosong) supaya project hasil
klon bisa langsung dipakai setelah `npm install`.

### Opsi

| Opsi | Arti |
|---|---|
| `-IkutkanRahasia` | ikutkan `.env` + `auth_state/` — **hanya untuk cadangan pribadi** |
| `-IkutkanDist` | ikutkan `dist/` |
| `-IkutkanBerat` | ikutkan `node_modules/` + `.git/` (tambah 267 MB) |
| `-Force` | timpa folder tujuan |

### Pengaman

- Menolak kalau tujuan sama dengan workspace ini.
- Menolak menimpa folder tidak kosong tanpa `-Force`.
- Setelah salin, memeriksa `node_modules`, `.git`, `.env`, `auth_state` **tidak** ikut; kalau ikut,
  proses dibatalkan dengan pesan jelas.
- `sandbox\.env` yang dibuat sendiri juga diperiksa: kalau `.env.example` ternyata berisi key,
  file itu dihapus dan proses dibatalkan.

## Bukti uji

1. `duplikat-workspace.cmd klien-uji` -> **1044 file, 13,06 MB**.
   Pemeriksaan: `node_modules` 0, `.git` 0, `auth_state` 0, `dist` 0. `sandbox\.env` ada dan
   **tanpa key**.
2. Klon diuji berfungsi: `sync.cmd` -> `synced apps/agent -> sandbox`; `package.json` utuh
   (`name: agent-flue`, `start: node boot.mjs`); `src/tools/{search,fetch,http}.ts` lengkap;
   `docs/` dan 22 file `artifacts/` ikut.
3. `duplikat-workspace.cmd cadangan-uji -IkutkanRahasia` -> `.env` berisi key **ikut**,
   `auth_state/` **ikut**, `node_modules` tetap tidak ikut. Sesuai maksud mode cadangan.
4. Semua folder uji (`klien-uji`, `cadangan-uji`, `toko-baju`, `template-agent-v1`) dihapus.

## Bug yang ditemukan saat menguji

| Gejala | Sebab | Perbaikan |
|---|---|---|
| Verifikasi menolak hasil klon yang sebenarnya bersih | `.env` kosong buatan script diperiksa sebagai kebocoran | verifikasi dijalankan **sebelum** `.env` dibuat |

## Batasan

- `npm install` **tidak** dijalankan otomatis (butuh izin user, ~220 MB). Tanpa itu
  `node boot.mjs` gagal `ERR_MODULE_NOT_FOUND` — itu wajar dan tercantum sebagai langkah manual.
- `flue/packages/`, `flue/examples/`, `flue/apps/docs`, `flue/apps/www` ikut tersalin (~9 MB).
  Itu bagian dari workspace apa adanya; user minta salinan utuh. Bisa dikecualikan kalau nanti
  dirasa mengganggu.
- Duplikat dibuat dari kondisi workspace saat ini. Perbaikan setelahnya tidak otomatis masuk ke
  klon yang sudah ada.

## Soal role

Satu klien = satu workspace. Role di dalamnya lewat instruksi agent, `useSkill`, atau
`useSubagent` — ketiganya fitur resmi Flue dan tidak menambah folder.

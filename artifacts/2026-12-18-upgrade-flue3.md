# 2026-12-18 — Upgrade Flue 2.3.1 -> 3.0.0-beta.4

Branch: `upgrade-flue3`. `main` **tidak disentuh** (masih v2.3.1 yang terbukti jalan di panel).
Batal = `git switch main`.

## 1. Kenapa

User minta app naik ke Flue 3 tanpa merusak proyek yang sudah jalan dan tanpa risiko data klien.
Karena itu pekerjaan dilakukan di branch terpisah: kalau ada yang salah, `git switch main` dan
semuanya kembali seperti semula. Tidak ada data klien yang disentuh — semua uji memakai data uji
di `sandbox/`, dan `.env` tidak pernah dibaca atau ditulis.

## 2. Yang berubah (dan kenapa itu wajib)

| Perubahan | Sebab |
|---|---|
| `src/db.ts` -> `sqlite('./data/agents')` | Flue 3 menyimpan **satu berkas SQLite per percakapan**; argumen `sqlite()` adalah **folder**. Nama `flue.db` tidak bisa dipakai: di panel sudah ada **berkas** bernama itu, dan `mkdir` untuk nama yang sama akan gagal (`EEXIST`). |
| 149 hasil tool -> `return JSON.stringify(X)` (13 berkas) | v3 memakai **string** sebagai hasil tool. `return { output }` (gaya v2) dianggap hasil yang salah bentuk. `JSON.stringify(undefined)` = `undefined` = hasil kosong, jadi cabang tanpa hasil tetap aman. |
| `src/tools/fetch.ts` + `search.ts`: `signal` dari `context.abortSignal`; `timeoutMs`, `annotations` dihapus | v3 memindahkan pembatalan ke konteks tool dan tidak punya dua opsi itu. |
| `src/log.ts` ditulis ulang: `onReport()` menggantikan `observe()` | `observe()` dan `FlueObservation` **dihapus** di v3. Penggantinya `onReport(handler)` dengan tipe `Report`. |
| `src/tools/jaga.ts` (`jagaTool()`) + `pasangTool()` di `agent.ts` (91 tool) | Pi v3 **tidak** melaporkan tool yang melempar galat biasa lewat `onReport` — hanya `cancel` dan pelanggaran structured output (`harness/tool.js:828`). Fitur "riwayat galat tool" akan hilang tanpa pembungkus ini. |
| `klien.send()` -> `dispatch()` + `read()` di channel & jadwal | v3 memisahkan **mengantar** pesan dari **membaca** jawaban. `read()` juga **tidak lagi melempar** saat gagal: ia mengembalikan `{ status: 'unanswered', reason, detail }`. |
| `laporBalasanGagal()` di `log.ts` | Pengganti event `submission_settled` v2. `reason: 'aborted'` (batas waktu, restart) sengaja **tidak** dikirim ke dev supaya restart tidak menghasilkan GALAT palsu. |
| `response.usage` -> jumlahkan `usage` pesan asisten di `response.messages` | v3 menghapus `response.usage`. |
| `BATAS_GAMBAR_BASE64` 14 MiB -> `4_718_592` | Batas `MAX_IMAGE_DATA_LENGTH` v3. Gambar lebih besar ditolak framework. |
| Backup: `daftarDb()` = `agent` + `pembukuan`; `TABEL_KUNCI` tanpa `flue`; manifest `skema` tanpa `flue` | `flue.db` tidak ada lagi. `data/agents/` **sengaja tidak ikut paket** (satu berkas per percakapan; paket memori hanya membawa `agent.db` + ringkasan teks). |
| `CUSTOM_KOMPAKSI_MODEL` dihapus dari kode + `.env.example` | `CompactionPolicy` v3 tidak punya `model`; ringkasan selalu memakai model agent. Bot memberi **satu** peringatan saat boot kalau barisnya masih diisi, supaya tidak jadi misteri "kenapa tidak berpengaruh". |

Tidak ada fitur bisnis baru, tidak ada perubahan skema database aplikasi
(`VERSI_SKEMA_APLIKASI` tetap), tidak ada dependency baru di luar paket Flue itu sendiri.

## 3. Uji

- Suite penuh: **3215 LULUS / 0 GAGAL / 72 berkas**, exit 0.
  (`test/jalankan-semua-uji.cmd`, dari `sandbox/`.)
- Uji baru `test/uji-log-v3.mjs`: **36 cek**, sudah terdaftar di suite.
  Menguji pemetaan `Report`, `jagaTool` (mencatat + melempar ulang + tidak mencatat saat abort),
  dan `laporBalasanGagal` (internal & `aborted` tidak membanjiri dev).
- `npx vite build` sukses: `dist/app.mjs` 3,92 kB, `dist/server.mjs` 4,64 kB,
  chunk provider ~808 kB. Satu-satunya peringatan: `MODULE_LEVEL_DIRECTIVE` untuk `"use agent"`
  (sama seperti v2).
- Boot nyata (bukan hanya build) dengan semua fitur penting nyala: `/healthz` 200,
  `POST /agents/agent/<id>` 202, 90 tool terpasang tanpa galat.
- Jalur gagal diuji nyata: model diarahkan ke port mati -> `read` mengembalikan
  `{"status":"unanswered","reason":"model_error","detail":"Connection error.: connect ECONNREFUSED ..."}`.
  Artinya `laporBalasanGagal` menerima sebab yang benar, bukan diam.
- Uji lama tidak diubah logikanya: 24 berkas mendapat pembungkus `baca()` (toleran Promise/
  `undefined`/string/objek) supaya ~905 asersi `.output` tetap sah, ditambah 53 panggilan `.run()`
  langsung; 14 berkas `klien.send(` -> `klien.dispatch(` (15 titik).

## 4. Yang **belum** terbukti

- **Tidak ada satu pun yang diuji di panel Pterodactyl.** `npm install` di server belum dicoba
  dengan versi baru; jumlah paket berubah besar (12 masuk, 83 keluar — keluarga Express hilang
  dari `@flue/runtime`). Jangan kirim zip sebelum user memutuskan.
- WhatsApp sungguhan belum diuji di v3 (di lokal `WA_ENABLED=false`). Yang terbukti hanya jalur
  HTTP agent + channel lewat uji, bukan socket Baileys nyata.
- Tipe tidak diperiksa oleh build (tidak ada `tsc` di `sandbox/`). Verifikasi tipe dilakukan
  manual: membaca `.d.mts` v3 + boot nyata. Menambah `typescript` butuh izin user (+~22 MB).
- Riwayat percakapan Flue 2 (`flue.db`) **tidak terbaca** di v3. Data lama dibiarkan di disk
  (tidak dihapus), tetapi bot mulai dengan riwayat kosong setelah deploy.

## 5. Risiko yang perlu diketahui user

1. **Riwayat chat hilang setelah deploy.** Bukan bug: format penyimpanan percakapan berubah dan
   v3 tidak bisa membaca `flue.db`. Memori jangka panjang (`agent.db`: fakta, pengingat, nama bot)
   dan pembukuan (`pembukuan.db` + Sheets) **tidak** terpengaruh.
2. **`data/agents/` tidak ikut paket backup.** Kalau server rusak, riwayat percakapan Flue 3 hanya
   ada di disk server. Pembukuan tetap aman (Sheets + `.xlsx` harian). Bisa ditambahkan nanti
   kalau user mau, dengan biaya ukuran paket.
3. **Pemulihan penuh menukar seluruh `data/`**, jadi `data/agents/` pindah ke
   `data.sebelum-pulih-<stamp>/`. Bot mulai dari percakapan kosong. Perilaku ini sama dengan
   `flue.db` di v2; sekarang hanya disebut di log.
4. **`npm audit` melaporkan 8 kerentanan** (6 moderate, 2 high) setelah install. Belum ditelusuri;
   tidak ada yang berubah di `package.json` selain versi Flue.

## 5b. Bug yang ditemukan & ditutup pada sesi ini: lock tertinggal di v2.3.1

Ditemukan tepat sebelum commit, saat memeriksa ulang berkas yang akan dikirim ke server.

**Gejalanya:** `package.json` sudah `3.0.0-beta.4`, tetapi `package-lock.json` masih `2.3.1`
(17 kemunculan, 0 kemunculan `3.0.0-beta.4`). Build lokal **tetap sukses** karena `vite build`
tidak membaca lock sama sekali — jadi bug ini tidak terlihat dari build maupun suite uji.

**Sebabnya:** `sync.cmd` memakai `robocopy /MIR` dari `flue/apps/agent/` ke `sandbox/`, jadi berkas
lock **lama dari source** disalin menimpa lock baru yang baru ditulis `npm install` di sandbox.
Urutan yang benar adalah: `npm install` -> salin lock balik ke source. Saat install dilakukan,
langkah salin balik itu terlewat, sehingga lock v2 tetap jadi "kebenaran" di source.

**Kenapa berbahaya:** di panel, `npm install` dijalankan setiap boot. Dengan lock v2 dan
`package.json` v3, npm menolak dengan `EUSAGE`/`lock file does not satisfy`, `node_modules` tidak
lengkap, dan bot **tidak pernah hidup**. Ini akan tampak seperti "upgrade gagal", padahal kodenya
benar — jenis kegagalan yang paling membuang waktu karena tidak ada hubungannya dengan perubahan.

**Perbaikannya:**
- `npm install --package-lock-only --ignore-scripts` di `sandbox/` (tanpa mengunduh ulang apa pun;
  `npm install --dry-run` sesudahnya melaporkan `up to date`), lalu lock disalin balik ke
  `flue/apps/agent/package-lock.json`.
- Pagar baru `cek-lock.mjs`: membandingkan **setiap** dependency langsung (14) antara `package.json`
  dan `package-lock.json`, termasuk memastikan tiap paket benar-benar ada di
  `packages["node_modules/<nama>"]`. Dipanggil `pack-upload.ps1` **sebelum** zip dibuat, jadi paket
  yang tidak konsisten tidak akan pernah terbentuk.
- Pagar kedua `cek-zip.mjs`, dipanggil sesudah zip: berkas wajib harus ada dan `.env`, `data/`,
  `auth_state/`, `node_modules/`, `.git/` harus tidak ada (zip yang melanggar dihapus). Zip lama
  hanya memeriksa backslash dan `dist/`, jadi `.env`/`data/` bisa lolos tanpa ketahuan. Pagar ini
  diuji menolak zip yang sengaja dibuat salah (`terlarang tapi ada: .env, data/`, exit 1), termasuk
  zip ber-entry backslash seperti hasil `Compress-Archive` Windows.
- Pagar itu diuji dua arah: lock benar -> `lock cocok dengan package.json (14 dependency langsung)`
  exit 0; lock sengaja dirusak menjadi 2.3.1 -> ditolak dengan pesan
  `@flue/runtime: package.json 3.0.0-beta.4, lock 2.3.1` + langkah perbaikannya, exit 1.
- `AGENTS.md` alur kerja langkah 3 + tabel peta folder menyebut pagar ini.

**Yang tidak berubah:** semua dependency langsung tetap di versi yang sudah diuji (`baileys`
6.7.24, `libsignal` 6.0.0, `sharp` 0.35.6, `exceljs` 4.4.0, `pdfkit` 0.21.0, `hono` 4.13.23,
`valibot` 1.5.0, `vite` 8.4.0). Yang bergeser hanya paket **transitif** milik Flue/Pi dan alat
build (mis. `express`, `esbuild`, `@modelcontextprotocol/sdk` keluar karena tidak lagi dipakai
`@flue/runtime` v3). Efeknya: lock lebih kecil 1890 baris.

## 5c. Paket deploy yang dihasilkan sesi ini

`cmd /c pack.cmd` -> `artifacts/pterodactyl-upload-2026-12-18.zip`
(**1.081,4 KB, 114 entry, dist/ 6 berkas**), lolos dua pagar:
`lock cocok dengan package.json (14 dependency langsung)` + `entry 114, dist/ 6 berkas isi paket sah`.
Tidak memuat `.env`, `data/`, `auth_state/`, `node_modules/`. **Belum diunggah.**

## 6. Cara memverifikasi ulang

```cmd
cd sandbox
cmd /c "test\jalankan-semua-uji.cmd"          :: harus 0 GAGAL
node test\uji-log-v3.mjs                       :: 36 cek
npx vite build                                 :: dist/ terbit
:: dari root workspace:
node cek-lock.mjs sandbox                       :: "lock cocok dengan package.json"
node cek-zip.mjs artifacts\pterodactyl-upload-YYYY-MM-DD.zip   :: "isi paket sah"
set SERVER_PORT=5060&& set WA_ENABLED=false&& node boot.mjs
:: lalu GET http://localhost:5060/healthz -> "ok"
```

Rollback: `git switch main` lalu `cmd /c sync.cmd` + `npx vite build` (kembali ke v2.3.1).

# 2026-12-19 — Server panel berhenti saat boot: dua sebab terpisah

Log panel yang dikirim user memperlihatkan **dua kegagalan berbeda** dalam satu boot. Yang
penting: keduanya bukan satu bug. Salah satunya murni salah kita dan sudah ditutup; yang lain
belum bisa dipastikan sebabnya hanya dari log itu.

```
[08:50:23] npm error code EALLOWGIT
[08:50:23] npm error Fetching packages of type "git" have been disabled
[08:50:23] npm error Refusing to fetch "libsignal@git+ssh://git@github.com/..."
[08:50:23] Error: Cannot find module '/home/container/index.js'
```

## Sebab 1 — `Cannot find module '/home/container/index.js'` (SALAH KITA, sudah diperbaiki)

`docs/DEPLOY-PTERODACTYL.md` mencatat `CMD_RUN` panel ini = `npm start` (dikonfirmasi
2026-12-02). Log ini membuktikan **panel ini memakai `node index.js`**. Kita tidak pernah punya
berkas `index.js`, jadi Node mencari berkas yang tidak ada dan keluar.

Startup command dan tab Startup **terkunci**, jadi meminta user mengubahnya bukan pilihan.
Perbaikannya: sediakan berkas yang dicari.

`flue/apps/agent/index.js`:

```js
import './boot.mjs';
```

**Wajib `import`, bukan `require`.** `boot.mjs` memakai top-level await
(`await import('./pulihkan-boot.mjs')`, `await import('./dist/server.mjs')`). Diuji di lokal:

- `require('./boot.mjs')` -> `ERR_REQUIRE_ASYNC_MODULE`:
  "require() cannot be used on an ESM graph with top-level await"
- `import './boot.mjs'` -> boot normal

`package.json` sudah `"type": "module"`, jadi `index.js` otomatis ESM.

Efek samping menguntungkan: **`npm start` dan `node index.js` dua-duanya jalan**, jadi panel mana
pun cocok tanpa mengubah setelan. Sudah diuji keduanya: `/healthz` 200.

Pagar ikut diperketat: `index.js` sekarang masuk daftar `$wajib` di `pack-upload.ps1` dan
`buat-deploy.ps1`, serta daftar wajib `cek-zip.mjs`. Zip 2026-12-18 (114 entry) **ditolak** pagar
karena belum punya `index.js` — itu perilaku yang benar.

Zip baru: `artifacts/pterodactyl-upload-2026-12-19.zip` (116 entry, 1.085,0 KB, lolos pagar).
Branch `deploy` = `56c376c` (isi root sekarang 11 berkas, termasuk `index.js`).

## Sebab 2 — `EALLOWGIT` (BELUM PASTI sebabnya)

Fakta yang bisa dipastikan:

1. `.npmrc` kita **sudah benar dan ikut terkirim**:
   ```
   ignore-scripts=true
   allow-git=all
   ```
   Diperiksa di branch `deploy` (`git show a7bb3d6:.npmrc`) dan di `upgrade-flue3`.
2. npm 12 mengubah default `allow-git` menjadi `none`. npm 11 default-nya `all`. Jadi perilaku
   ini baru muncul karena image sekarang membawa **npm 12** (Node 26.13.0 di log; `npm view npm
   version` = 12.2.3).
3. Pesan "Fetching packages of type **git** have been disabled" (tanpa kata `non-root`) menurut
   dokumentasi npm berarti `allow-git` **masih `none`** — artinya `.npmrc` kita **tidak terbaca**
   oleh perintah `npm install` itu.

### Dugaan paling kuat

Panel menjalankan `npm install` di folder yang **bukan** folder app, sehingga `.npmrc` app tidak
terbaca. Kandidat: user meng-upload/menarik **seluruh repo** (root workspace) ke
`/home/container`, bukan isi `flue/apps/agent/`. Dugaan ini sejalan dengan fakta bahwa
`/home/container/index.js` juga tidak ada — kalau yang terpasang adalah app, keduanya ada.

**Belum bisa dibuktikan dari gambar log saja.** Yang perlu diperiksa di File Manager
`/home/container`:

- Ada berkas `boot.mjs`? (kalau tidak ada, yang terpasang bukan app)
- Ada folder `flue/`? (kalau ada, yang terpasang repo root)
- Isi `.npmrc` — apakah benar `allow-git=all`?
- Apakah ada `node_modules` parsial dari percobaan sebelumnya?

### Kalau ternyata yang terpasang memang app (`.npmrc` ada tapi tetap ditolak)

Cadangan yang tidak bergantung pada `.npmrc`: berkas `.npmrc` di **folder kerja** `npm install`
selalu menang. Kalau tidak bisa dipastikan, jalan terakhir adalah memasang paket `libsignal` dari
registry resmi alih-alih dari git, lewat `overrides` di `package.json`:

```json
"overrides": { "libsignal": "7.0.1" }
```

`npm view libsignal version` -> `7.0.1` (tersedia di registry). **Ini belum dicoba** dan
mengubah paket yang dipakai WhatsApp, jadi harus diuji penuh sebelum dipakai.

## Yang TIDAK berubah

- Tidak ada env baru. `.env` tidak perlu diisi apa pun untuk kedua masalah ini.
- Isi `.npmrc` tetap `ignore-scripts=true` + `allow-git=all` (sudah benar).
- `data/`, `auth_state/`, `.env` di server tidak tersentuh oleh perbaikan ini.

## Bukti

- `node index.js` di `sandbox/`: server listening, `/healthz` **200** (3 kali berturut-turut).
- `npm start` di `sandbox/`: `/healthz` **200**.
- `require()` pada modul ber-TLA: `ERR_REQUIRE_ASYNC_MODULE`; `import`: jalan.
- `cek-zip.mjs` menolak zip 2026-12-18 (`wajib tapi hilang: index.js`, exit 1); zip baru lolos
  (`entry 116, dist/ 6 berkas isi paket sah`).
- Branch `deploy` = `56c376c`, terverifikasi di remote.

## Yang perlu dilakukan user

1. Upload `artifacts/pterodactyl-upload-2026-12-19.zip` ke `/home/container` (unarchive, timpa).
   Ini memasang `index.js`, jadi `node index.js` tidak lagi gagal.
2. Sebelum/sesudahnya, periksa File Manager `/home/container`: ada `boot.mjs`? ada folder
   `flue/`? isi `.npmrc`? — untuk memastikan sebab `EALLOWGIT`.
3. Kirim hasilnya (atau tangkapan layar isi folder), supaya sebab kedua bisa dipastikan, bukan
   ditebak.

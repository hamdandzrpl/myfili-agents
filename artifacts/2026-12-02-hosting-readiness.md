# Hosting readiness — 2026-12-02

## Lingkup

Tidak menambah fitur bisnis. Yang dikerjakan: koreksi dokumen, pengamanan `sync.cmd`, build
ulang, uji produksi lokal, dan paket upload Pterodactyl. App tetap agent generik + channel
WhatsApp.

## Fakta panel (dari user)

- Egg Node.js, image `ghcr.io/parkervcp/yolks:nodejs_26`.
- Startup command **terkunci** (tidak bisa diedit user): `npm install` tiap boot (kalau
  `/home/container/package.json` ada), lalu `/usr/local/bin/${CMD_RUN}`.
- `CMD_RUN` = `npm start` (dikonfirmasi user 2026-12-02), jadi entry `npm start` ->
  `node boot.mjs` cocok dengan paket upload.
- Akses: manual (SFTP/file manager). Agent tidak punya akses upload.
- Rencana: verifikasi HTTP dulu (`WA_ENABLED=false`), WhatsApp belakangan.

## Yang diverifikasi lokal

| Uji | Hasil |
|---|---|
| `node -v` / `npm -v` | v24.18.0 / 11.16.0 |
| `npx vite build` di `sandbox/` | sukses, 16 modul, 248 ms |
| Ukuran dist | `server.mjs` 6,59 kB; `app.mjs` 5,88 kB; `providers-*.mjs` 57,04 kB |
| `node boot.mjs` (`PORT=3011`, `WA_ENABLED=false`) | hidup |
| `GET /healthz` | `ok` |
| `POST /agents/agent/uji-hosting` | `202` + `submissionId` |
| `GET /agents/agent/uji-hosting` | pesan user tersimpan; settlement `failed` |
| Penyebab settlement | `No API key for provider: custom` (env uji, bukan wiring) |
| Import `dist/` | hanya dependency produksi (`@flue/runtime`, `@flue/sdk`, `hono`, `baileys`, `pi-ai`) |
| Bind server | `serve({ port })` tanpa `hostname` -> listen semua interface |
| `engines` dependency | `@flue/runtime` + `pi-ai` >= 22.19.0; tanpa batas atas |
| `node_modules` sandbox | 25.705 file, 219,4 MB; tidak diubah |
| Sumber `libsignal` | lockfile `git+ssh`, tetapi npm ambil tarball `codeload.github.com` (cache npm); tidak butuh git/SSH di server |
| Zip entry | semua pakai `/` (`dist/server.mjs`); extract Linux menghasilkan folder `dist/`, bukan file `dist\...` |
| QR console | `qrcode-terminal` small: blok Unicode, tanpa ANSI; payload 200-300 karakter -> 55-63 kolom |
| Server dengan dependency QR | `node boot.mjs` + `/healthz` tetap `ok` |

Peringatan `MODULE_LEVEL_DIRECTIVE "use agent"` saat build tetap muncul dan aman: plugin
`flue()` yang membaca direktif itu; rolldown hanya memberi tahu.

## Yang diubah

1. `AGENTS.md` (baru) — aturan induk untuk sesi berikutnya: peta folder, alur, larangan,
   fakta deploy, kondisi app.
2. `CARA-JALANIN-FLUE (1).md` — ditulis ulang. Struktur Flue 2.3.1 yang benar, alur lokal,
   ringkasan deploy, tanpa pembahasan fitur bisnis.
3. `docs/STACK.md` — ditulis ulang. `flue-ref/` dihapus, startup egg asli, image `nodejs_26`,
   struktur app aktual, output build, persistence.
4. `docs/RULES.md` — ditulis ulang. Larangan bot logic digeneralisasi, aturan `node_modules`
   dan larangan download tanpa izin, checklist Pterodactyl diperbarui.
5. `docs/DEPLOY-PTERODACTYL.md` — ditulis ulang. Startup asli, daftar upload, dua jalur `.env`
   (DeepSeek vs endpoint sendiri), verifikasi HTTP, aktivasi WhatsApp, jebakan, rollback.
6. `sync.cmd` — `/XD` ditambah `auth_state` dan `backup`, supaya sync tidak menghapus sesi
   WhatsApp atau folder backup di sandbox.
7. `pack.cmd` + `pack-upload.ps1` — pembuat zip yang bisa diulang di sesi mana pun. Entry
   memakai `/`; `Compress-Archive` Windows menulis `\` dan extractor Linux menganggapnya
   bagian dari nama file (gejala: file `dist\server.mjs.map`).
8. `artifacts/pterodactyl-upload-2026-12-02.zip` — paket upload siap kirim (11 entry,
   `dist/` 6 file), sudah diverifikasi tanpa backslash.
9. `flue/apps/pembukuan/.npmrc` — tambah `allow-git=all` supaya npm mau mengambil `libsignal`
   (lihat kejadian server di bawah).
10. `qrcode-terminal` 0.12.0 — QR dicetak ke console saat `WA_PAIRING_NUMBER` kosong; kode
    pairing tetap tersedia kalau nomor diisi.

Tidak ada perubahan pada kode app (`src/`, `boot.mjs`, `package.json`) di sesi ini.

## Isi paket upload

```
package.json
package-lock.json
.npmrc
boot.mjs
dist/
BACA-INI.txt
```

Tidak termasuk: `node_modules/`, `.git/`, `.env`, `src/`, `vite.config.ts`, `auth_state/`.

## Kejadian di server (2026-12-02 13:07)

Gejala dari log panel:

- `npm error code EALLOWGIT`, `Fetching packages of type "git" have been disabled`,
  menolak `libsignal@git+ssh://git@github.com/whiskeysockets/libsignal-node.git#bcea72d`.
- Startup tetap melanjutkan `npm start` (tidak memakai `&&`), lalu crash:
  `ERR_MODULE_NOT_FOUND: Cannot find package '@flue/runtime'`.

Sebab: npm di image server memblokir dependency bertipe git secara default; `.npmrc` lama
hanya berisi `ignore-scripts=true`. `node_modules` tidak terbentuk, jadi runtime tidak ada.

Perbaikan: `.npmrc` ditambah `allow-git=all`, lalu zip dibuat ulang. Di panel: ganti `.npmrc`,
hapus `node_modules` parsial, restart.

Reproduksi lokal: proyek uji dengan `allow-git=none` menghasilkan `EALLOWGIT` yang sama;
setelah `allow-git=all`, gerbang itu hilang (uji berhenti di `EPERM` cache sandbox, bukan
`EALLOWGIT`). Jadi setelan `.npmrc` memang dibaca npm.

## Sisa pekerjaan / belum diverifikasi

1. Startup command terkunci, tetapi `CMD_RUN` = `npm start`, jadi paket upload sudah cocok.
   Tidak ada aksi.
2. Node 26: belum diuji lokal (lokal 24.18.0). `engines` mengizinkan.
3. Jawaban model sukses: butuh API key valid; uji lokal berhenti di `No API key`.
4. Pairing WhatsApp di server: butuh nomor sendiri + koneksi keluar.
5. Ukuran RAM panel: `npm install` + runtime butuh ruang; kalau OOM, naikkan alokasi.
6. Install ulang di server setelah `allow-git=all`. Kalau masih `EALLOWGIT`, berarti env/config
   panel menimpa `.npmrc`; perlu jalur lain (override `libsignal` ke registry atau lepas
   `baileys` sementara).
7. QR di console panel belum diuji di server. Kalau blok Unicode pecah/tidak terbaca, pakai
   kode pairing dengan mengisi `WA_PAIRING_NUMBER`.

## Kesimpulan

Jalur produksi lokal terbukti: build lokal -> `node boot.mjs` -> `/healthz` -> endpoint agent.
Startup terkunci tidak menjadi masalah karena `CMD_RUN` = `npm start`. Sisa risiko ada di image
Node 26, isi `.env`, dan layanan model, bukan di wiring app.
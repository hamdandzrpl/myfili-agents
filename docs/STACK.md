# STACK & TUJUAN

## Tujuan

Mengoprek `withastro/flue` (framework agent TypeScript) sebagai fork pribadi, lalu menjalankan
satu app Flue di Pterodactyl egg Node.js. Fokus sekarang: app bisa hidup di server, bukan
menambah fitur bisnis.

## Source of truth

| Folder | Peran | Boleh diedit? |
|---|---|---|
| `flue/` | Clone upstream `withastro/flue` @ `129c679` (v2.3.1) sebagai riwayat + app di `flue/apps/agent/`. Sejak 2026-12-07 repo root workspace yang memegang git; riwayat upstream di `.git-upstream/`. | Ya |
| `sandbox/` | Salinan test hasil `sync.cmd` + `node_modules` (~272 MB sejak Flue 3) + `dist/` + `.env` + `auth_state/` (setelah pairing). | Tidak; hasil generate |
| `docs/` | Dokumen formal: stack, aturan, deploy. | Ya, kalau keputusan berubah |
| `artifacts/` | Laporan bertanggal dan zip siap upload. | Ya, hasil generate |

Alur: edit `flue/apps/agent/` -> `cmd /c sync.cmd` -> build/run/test di `sandbox/`.
`node_modules` hanya ada di `sandbox/` dan tidak pernah ikut tersalin.

## Framework vs app

- `flue/packages/` berisi source `@flue/runtime`, `@flue/vite`, `@flue/cli`, dan adapter.
- App memakai `@flue/runtime` **dari npm**, bukan dari `flue/packages/`. Jadi mengedit
  framework tidak otomatis mengubah app; menyambungkannya butuh build/link terpisah.
- Yang menentukan perilaku app: `flue/apps/agent/src/` + `package.json` + versi dependency.

## Isi app (`flue/apps/agent/`)

```
package.json          dependency + script start/main
package-lock.json     versi terkunci; wajib ikut upload
.npmrc                ignore-scripts=true; allow-git=all (libsignal)
boot.mjs              entry: baca .env, PORT=SERVER_PORT, import dist/server.mjs
.env.example          template env, boleh masuk git
.env                  nilai asli; TIDAK masuk git, TIDAK ikut sync
vite.config.ts        plugin flue()
src/app.ts            export Hono app + start channel WhatsApp
src/server.ts         route map: /healthz + /agents/agent
src/provider.ts       endpoint OpenAI-compatible (CUSTOM_*), satu-satunya jalur
src/agents/agent.ts  agent dengan direktif 'use agent'
src/channels/whatsapp.ts transport baileys; bukan tempat logika jawaban
test/stub-openai.mjs  stub model untuk uji lokal
```

- Nama agent: `agent`; route: `/agents/agent`.
- Instruksi agent masih generik; belum ada tool.
- `dist/` dihasilkan di `sandbox/`, bukan di `flue/apps/agent/`.

Kalau `package.json` berubah: `npm install --ignore-scripts` di `sandbox/` (dengan izin user),
lalu salin `sandbox/package-lock.json` balik ke app.

## Stack

- Node.js **24.18.0** lokal; image server `ghcr.io/parkervcp/yolks:nodejs_26`.
- Syarat minimum dependency: Node **>= 22.19.0** (`@flue/runtime`, `@earendil-works/pi-ai`).
- npm 11.16.0, lockfile v3.
- TypeScript, Vite 8, Hono 4, `@flue/runtime` + `@flue/sdk` + `@flue/vite` + `@flue/cli`
  **3.0.0-beta.4** (branch `upgrade-flue3`; `main` masih 2.3.1).
- Model: protokol provider Pi, `@earendil-works/pi-ai` **1.8.0**; **hanya** endpoint
  OpenAI-compatible sendiri (`CUSTOM_BASE_URL` + `CUSTOM_MODEL`).
- WhatsApp: `baileys` 6.7.24 (library tidak resmi) + `qrcode-terminal` 0.12.0 untuk QR di console.
- Deploy: Pterodactyl egg Node.js, SFTP/manual upload.

## Target deploy: Pterodactyl egg Node.js

Startup command dari panel (dipatok admin, jangan diedit di app):

```sh
if [[ -d .git ]] && [[ {{AUTO_UPDATE}} == "1" ]]; then git pull; fi;
if [[ ! -z ${NODE_PACKAGES} ]]; then /usr/local/bin/npm install ${NODE_PACKAGES}; fi;
if [[ ! -z ${UNNODE_PACKAGES} ]]; then /usr/local/bin/npm uninstall ${UNNODE_PACKAGES}; fi;
if [ -f /home/container/package.json ]; then /usr/local/bin/npm install; fi;
if [[ ! -z ${CUSTOM_ENVIRONMENT_VARIABLES} ]]; then
  vars=$(echo ${CUSTOM_ENVIRONMENT_VARIABLES} | tr ";" " ");
  for line in $vars; do export $line; done
fi;
/usr/local/bin/${CMD_RUN};
```

Implikasi:

1. **`npm install` jalan tiap boot** selama `package.json` ada. Jadi `node_modules` tidak
   di-upload; cukup `package.json` + `package-lock.json`. Server butuh internet.
2. **Tidak ada flag `--ignore-scripts`.** Penangkalnya `.npmrc` di root project:
   `ignore-scripts=true`. Tanpa ini, `baileys`, `esbuild`, `core-js-pure`, dan `protobufjs`
   menjalankan script saat install. `.npmrc` juga berisi `allow-git=all`, karena npm di image
   server memblokir dependency git (`libsignal`) secara default.
3. **Startup command terkunci; entry point = `/usr/local/bin/${CMD_RUN}`.** Di panel ini
   `CMD_RUN` = `npm start` (dikonfirmasi 2026-12-02), jadi jalurnya `npm start` ->
   `node boot.mjs`. `package.json` menyediakan `"start": "node boot.mjs"` dan
   `"main": "boot.mjs"` sebagai cadangan. Kalau `CMD_RUN` suatu saat berbeda, tambahkan file
   entry yang cocok, bukan mengubah startup.
4. **Port:** panel memberi `SERVER_PORT`; Flue membaca `PORT`. `boot.mjs` menyamakan keduanya
   sebelum mengimpor `dist/server.mjs`.
5. **Tidak ada shell untuk build.** Console panel hanya log dan stdin. `dist/` dibangun lokal,
   lalu di-upload.
6. **Tidak ada HTTPS publik** (hanya `IP:port`). Channel berbasis webhook (WhatsApp Cloud API,
   Telegram, Slack) tidak bisa dipakai. `baileys` (koneksi keluar) bisa.
7. **`/home/container`** satu-satunya penyimpanan persisten. `auth_state/` WhatsApp harus di
   situ. Reinstall panel menghapusnya.
8. **Jangan upload `.git`.** Kalau `AUTO_UPDATE=1`, egg akan menjalankan `git pull`.
9. **`CUSTOM_ENVIRONMENT_VARIABLES`** dipisah `;` lalu di-`export`. Nilai berspasi rawan pecah;
   lebih aman isi env di panel atau `.env`.

## Local vs server

| | Local (`sandbox/`) | Server (Pterodactyl) |
|---|---|---|
| Sumber | hasil sync dari `flue/` | upload `package.json`, lock, `.npmrc`, `boot.mjs`, `dist/` |
| Tujuan | ngoprek, break things | stabil, dipakai |
| Node | 24.18.0 | 26 (image `nodejs_26`) |
| Env | `sandbox/.env` | `.env` di `/home/container` atau env panel |
| Install | sudah ada, jangan install ulang tanpa izin | `npm install` otomatis tiap boot |
| Build | `vite dev` / `vite build` | tidak pernah; `dist/` dari lokal |
| Persistence | in-memory SQLite, `auth_state/` | `/home/container` |

## Output build

`npx vite build` di `sandbox/` menghasilkan:

```
dist/server.mjs               entry produksi
dist/app.mjs                  app Hono
dist/providers-*.mjs          chunk provider + bootstrap
*.map                         source map
```

Import runtime di `dist/` hanya dependency produksi: `@flue/runtime/*`, `@flue/sdk`, `hono`,
`baileys`, `@earendil-works/pi-ai`. `vite` dan `@flue/vite` tidak dibutuhkan saat runtime.

Bootstrap memanggil `serve({ port })` tanpa `hostname`, jadi Node listen di semua interface.
`/healthz` bisa diakses dari luar container selama alokasi port panel benar.

## Persistence

- Sesi percakapan agent: adapter SQLite default Flue, in-memory selama belum ada `db.ts`.
  Hilang saat restart; riwayat chat WhatsApp tetap ada di HP.
- `auth_state/`: kredensial WhatsApp, relatif ke CWD (`/home/container`).
- Tidak ada database/file data bisnis saat ini.

## Catatan keamanan (hasil scan awal)

Scan awal repo Flue (framework): bersih — 0 install script di source, 0 binary, 0 obfuscation,
0 env-dump, lockfile framework 100% npmjs, action CI di-pin SHA. Sisa risiko: transitive
dependency, `flue add` yang menarik Markdown dari remote, dan `baileys` sebagai library tidak
resmi (risiko ban nomor).

Catatan dependency `baileys`: `libsignal` berasal dari GitHub, bukan npmjs. Lockfile mencatatnya
sebagai `git+ssh`, dan npm di image server memblokir dependency git secara default (`EALLOWGIT`).
Karena itu `.npmrc` berisi `allow-git=all`. Setelah diizinkan, npm mengambil tarball dari
`codeload.github.com` (terbukti di cache npm lokal); tidak perlu SSH key.

## Yang belum diverifikasi

- Node 26: image server belum diuji lokal; secara `engines` memenuhi (tanpa batas atas).
  Modul channel meng-import `baileys` saat load, jadi kalau ada ketidakcocokan, proses gagal
  **sebelum** server listen; stack trace-nya muncul di log start.
- `CMD_RUN` default di panel: harus dicek di tab Startup.
- Jawaban model sungguhan: butuh API key valid.
- Pairing WhatsApp di server: butuh nomor sendiri dan koneksi keluar.

Dokumen terkait: `docs/RULES.md`, `docs/DEPLOY-PTERODACTYL.md`, `AGENTS.md`.
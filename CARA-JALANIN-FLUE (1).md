# CARA MENJALANKAN FLUE

Panduan cepat. Dokumen rinci ada di `docs/`; kalau dua dokumen berbeda, `docs/` yang menang.

## 1. Apa isi project ini

Fork pribadi `withastro/flue` **v2.3.1** + satu app Flue di `flue/apps/agent/`.

App-nya masih **skeleton**: satu agent generik ("Kamu adalah asisten AI...") dan satu channel
WhatsApp sebagai transport. Belum ada tool dan belum ada fitur bisnis. Nama folder/package
`agent-flue` hanya nama warisan.

## 2. Peta folder

| Folder | Isi | Boleh diedit? |
|---|---|---|
| `flue/` | Clone upstream + app. Git sendiri. **Satu-satunya tempat menulis kode.** | Ya |
| `flue/apps/agent/` | App: agent, channel, provider, `boot.mjs`, `package.json`. | Ya |
| `flue/packages/` | Framework Flue. App memakai `@flue/runtime` dari npm, jadi edit di sini tidak otomatis masuk ke app. | Ya, hati-hati |
| `sandbox/` | Salinan hasil `sync.cmd` + `node_modules` (219,4 MB) + `dist/` + `.env`. Tempat build/run/test. | Tidak, hasil generate |
| `docs/` | Stack, aturan, deploy. | Ya, kalau keputusan berubah |
| `artifacts/` | Laporan dan zip hasil generate. | Ya, hasil generate |

Contoh: ubah agent di `flue/apps/agent/src/agents/agent.ts` -> `sync.cmd` ->
build/run di `sandbox/`.

## 3. Prasyarat

- Node.js **>= 22.19**. Lokal sekarang 24.18.0; image server `nodejs_26`.
- `node_modules` sudah ada di `sandbox/` (219,4 MB). **Jangan install ulang tanpa izin user.**
- API key model: endpoint OpenAI-compatible via `CUSTOM_BASE_URL` + `CUSTOM_API_KEY` +
  `CUSTOM_MODEL`. Itu satu-satunya jalur; tidak ada provider cadangan. Isi di `sandbox/.env`,
  jangan di kode.

## 4. Jalan di lokal

```powershell
# dari root workspace
cmd /c sync.cmd

# build di sandbox (bukan di flue/)
cd sandbox
npx vite build

# jalankan hasil produksi tanpa WhatsApp
$env:PORT='3011'; $env:WA_ENABLED='false'; node boot.mjs
```

Cek di terminal lain:

```powershell
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:3011/healthz
# -> ok

Invoke-RestMethod -Method Post `
  -Uri http://127.0.0.1:3011/agents/agent/uji-1 `
  -ContentType 'application/json' `
  -Body '{"kind":"user","body":"halo"}'
# -> 202 + submissionId

Invoke-RestMethod -Uri http://127.0.0.1:3011/agents/agent/uji-1
# -> percakapan; jawaban muncul setelah model selesai
```

`vite dev` hanya untuk HMR saat ngoprek. Untuk uji yang mewakili server, pakai
`npx vite build` + `node boot.mjs`.

## 5. Deploy ke Pterodactyl (ringkas)

Kontrak lengkap: `docs/DEPLOY-PTERODACTYL.md`.

- Egg: Node.js, image `ghcr.io/parkervcp/yolks:nodejs_26`.
- Startup command **terkunci**: `npm install` tiap boot, lalu `/usr/local/bin/${CMD_RUN}`.
  Di panel ini `CMD_RUN` = `npm start` (dikonfirmasi), jadi jalurnya `npm start` ->
  `node boot.mjs`. Kalau nilainya berubah, tambahkan file entry yang cocok; startup tidak bisa
  diubah.
- `package.json` wajib punya `"start": "node boot.mjs"` dan `"main": "boot.mjs"`.
- Upload: `package.json`, `package-lock.json`, `.npmrc`, `boot.mjs`, `dist/`, lalu buat `.env`
  di server. **Jangan** upload `node_modules/`, `.git/`, `backup/`, `auth_state/`.
- `dist/` dibangun di lokal, bukan di server.
- Paket upload: `cmd /c pack.cmd` (sync + build + zip). Entry zip memakai `/`, jadi extract di
  Linux menghasilkan folder `dist/`, bukan file `dist\...`.
- Port: panel memberi `SERVER_PORT`; `boot.mjs` menyalinnya ke `PORT`.

## 6. Larangan

1. Jangan `npm install` / download dependency tanpa izin user.
2. Jangan edit atau hapus `node_modules/`; jangan salin balik ke `flue/`.
3. Jangan hardcode API key. Pakai `.env`; jangan commit `.env`.
4. Jangan bikin bot logic: parsing command, keyword routing, balasan template, menu bernomor.
   Agent yang memutuskan, kode hanya memindahkan pesan.
5. Jangan upload `.git/` (bisa memicu `git pull`), `node_modules/`, atau `.env` lokal.
6. Jangan build di server.

## 7. Checklist

```
[ ] Node lokal >= 22.19 ?
[ ] flue/apps/agent sudah diedit, bukan sandbox ?
[ ] cmd /c sync.cmd sukses ?
[ ] npx vite build sukses di sandbox ?
[ ] /healthz -> ok ?
[ ] POST /agents/agent/<id> -> 202 ?
[ ] git -C flue diff sudah direview ?
[ ] package.json + package-lock.json + .npmrc + boot.mjs + dist siap upload ?
```
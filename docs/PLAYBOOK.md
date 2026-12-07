# PLAYBOOK — MENIRU ALUR KE PROJECT LAIN

Untuk user yang tidak membaca source: ikuti urutan ini, jangan copy seluruh folder. Tujuannya
supaya project baru tidak kacau karena sisa file, nama yang tidak cocok, atau aturan deploy yang
terlewat.

## Yang ditiru dan yang tidak

| Ditiru | Kenapa |
|---|---|
| Struktur `flue/apps/<app>/` + `sandbox/` | Source dan test terpisah; `node_modules` tidak menumpuk di repo |
| `sync.cmd` | Menyalin source ke sandbox tanpa menyentuh `node_modules`, `dist`, `.env` |
| `pack.cmd` / `pack-upload.ps1` | Zip dengan path `/`, aman diekstrak di Linux |
| Dokumen `AGENTS.md`, `STATUS`, `CODE-MAP`, `RULES`, `DECISIONS`, `DEPLOY` | Sesi baru tidak menebak |
| Kontrak deploy | `boot.mjs`, `start`/`main`, `.npmrc`, `dist` lokal |
| Prinsip tanpa bot logic | Agent yang memutuskan, kode hanya transport |

| Jangan ditiru | Kenapa |
|---|---|
| `node_modules/` | 219 MB, binary Windows tidak jalan di Linux |
| `.env` | Berisi secret; buat baru di server |
| `auth_state/` | Kredensial WhatsApp milik nomor lain |
| `dist/` lama | Dibangun ulang dari source baru |
| Nama `agent-flue` | Ganti nama app dan agent sesuai project baru |
| Seluruh folder `flue/` | Monorepo framework; `npm install` root gagal (`workspace:*`) |
| `.git/` repo lama | Bikin bingung; mulai repo baru |

## Langkah project baru

### 1. Siapkan workspace
```
project-baru/
  flue/            clone framework (untuk referensi/edit)
  flue/apps/<app>/ app baru
  sandbox/         salinan test
  docs/
  artifacts/
  sync.cmd
  pack.cmd
  pack-upload.ps1
```

### 2. Tentukan domain dan nama
- Nama app: `<app>` (huruf kecil, tanpa spasi).
- Nama agent: `<agent>`; route `/agents/<agent>`.
- Ganti di **semua** tempat:
  - `package.json` -> `"name"`
  - agent -> `agentName = '<agent>'`
  - `src/server.ts` -> `app.route('/agents/<agent>', ...)`
  - channel -> `MOUNT = '/agents/<agent>'`
  - `src/agents/<agent>.ts` -> nama file dan fungsi

Kalau satu tempat terlewat, pesan masuk ke route yang tidak ada.

### 3. Salin kerangka app
Ambil dari `flue/apps/agent/`:
```
package.json          ganti nama + dependency
vite.config.ts        plugin flue()
boot.mjs              baca .env, PORT=SERVER_PORT, import dist
.npmrc                ignore-scripts=true + allow-git=all (kalau pakai baileys)
.env.example          template env
src/app.ts            wiring channel
src/server.ts         route /healthz + /agents/<agent>
src/provider.ts       model endpoint sendiri (CUSTOM_*), satu-satunya jalur
src/agents/<agent>.ts instruksi agent
src/channels/         opsional; transport saja
```

Hapus `package-lock.json` lama, lalu `npm install` di sandbox dengan izin user untuk membuat
lock baru.

### 4. Mulai dari yang paling kecil
- Agent tanpa tool dulu: pastikan `/healthz` dan `POST /agents/<agent>/uji-1` jalan.
- Baru tambah tool setelah HTTP terbukti.
- WhatsApp paling akhir; jangan bawa `auth_state`.

### 5. Kontrak deploy (jangan diubah)
- `package.json`: `"start": "node boot.mjs"`, `"main": "boot.mjs"`.
- `boot.mjs`: `.env` + `PORT` dari `SERVER_PORT`.
- `.npmrc`: `ignore-scripts=true`; `allow-git=all` kalau dependency memakai git (`baileys`).
- `dist/` dibangun lokal, di-upload.
- Startup Pterodactyl terkunci: `CMD_RUN=npm start`.
- Jangan upload `node_modules`, `.git`, `.env`, `auth_state`.

### 6. Uji sebelum upload
1. `cmd /c sync.cmd`
2. `cd sandbox && npx vite build`
3. `node boot.mjs` (`PORT`, `WA_ENABLED=false`)
4. `GET /healthz` -> `ok`
5. `POST /agents/<agent>/uji-1` -> `202`
6. `cmd /c pack.cmd`

## Kalau yang ditiru adalah perilaku agent, bukan deploy

- Salin `src/agents/<agent>.ts` lalu ganti **instruksi** dan `agentName`.
- Salin tool yang relevan; jangan bawa tool domain lama.
- Jangan copy aturan bisnis mentah; sesuaikan dengan domain baru.
- Jangan copy channel WhatsApp tanpa `auth_state` baru; pairing ulang.

## Bagian yang paling sering bikin kacau

1. Ganti nama app/agent di sebagian tempat -> route 404.
2. Lupa `.npmrc allow-git=all` -> `EALLOWGIT`, `@flue/runtime` hilang.
3. Upload `node_modules` Windows -> binary tidak cocok.
4. Upload `dist` lama -> perubahan tidak muncul.
5. Copy `.env`/`auth_state` -> secret dan sesi salah nomor.
6. Menambah fitur sebelum HTTP terbukti -> sulit mencari sumber error.
7. Menaruh `if`/regex di channel -> jadi bot logic, bukan agent.

## Checklist "aman"

```
[ ] Nama app + agent sudah diganti di semua tempat
[ ] package.json start/main benar
[ ] .npmrc: ignore-scripts=true (+ allow-git=all kalau baileys)
[ ] boot.mjs membaca .env dan PORT
[ ] dist dibangun lokal, bukan di server
[ ] /healthz dan POST agent terbukti lokal
[ ] pack.cmd menghasilkan zip dengan path "/"
[ ] Tidak ada node_modules/.env/auth_state di upload
[ ] Docs baru: AGENTS, STATUS, CODE-MAP, RULES, DECISIONS, DEPLOY
```
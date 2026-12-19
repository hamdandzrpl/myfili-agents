# myfili-agents

Agent WhatsApp untuk pembukuan + gaji, dibangun di atas fork [Flue](https://github.com/withastro/flue) — **Flue 3 (`3.0.0-beta.4`)** di branch `upgrade-flue3`; `main` masih v2.3.1 yang terbukti jalan di panel.

**Baca `AGENTS.md` lebih dulu.** Dokumen itu berisi aturan kerja, larangan, dan fakta deploy.
Jangan menyentuh kode sebelum membacanya.

---

## Untuk builder: mulai dari mana

Urutan baca wajib:

| # | Berkas | Isi |
|---|---|---|
| 1 | `AGENTS.md` | aturan kerja, larangan, fakta deploy Pterodactyl |
| 2 | `HANDOFF.md` | konteks kerja terakhir: apa yang terbukti, apa yang terbuka |
| 3 | `docs/STATUS.md` | kondisi terakhir + langkah berikut |
| 4 | `docs/CODE-MAP.md` | fungsi tiap file, dan di mana mengubah |
| 5 | `docs/RULES.md` | aturan kerja dan keamanan |
| 6 | `docs/DECISIONS.md` | alasan keputusan yang sudah diambil |
| 7 | `pembahasan1.md` | rencana induk; **bagian 15-17 = pekerjaan berikutnya** |

**Tugas yang sedang menunggu ada di `pembahasan1.md` bagian 17.1** — satu blok prompt, tiga tahap.

---

## Peta folder

```
.
├── flue/                     # fork Flue + app. Satu-satunya tempat menulis kode.
│   ├── apps/agent/           # APP YANG DIPAKAI (semua agent, channel, tool, test)
│   ├── packages/             # framework Flue (app memakai @flue/runtime dari npm)
│   └── examples/, demo/      # contoh upstream, tidak dipakai
├── docs/                     # dokumen formal
├── artifacts/                # laporan bertanggal (bukan source)
├── sandbox/                  # TIDAK di-commit. Salinan hasil sync.cmd + node_modules
├── .git-upstream/            # TIDAK di-commit. Riwayat git upstream flue 47 MB
├── sync.cmd                  # salin flue/apps/agent/ -> sandbox/
├── pack.cmd                  # cadangan: sync + build + zip upload Pterodactyl
├── buat-deploy.cmd           # deploy utama: rakit + push branch deploy
└── JALANKAN.cmd              # untuk user: cek env -> sync -> build -> start
```

`flue/apps/agent/` adalah app-nya. `flue/packages/` adalah framework — **mengedit di sana
tidak berpengaruh ke app**, karena app memakai `@flue/runtime` dari npm.

---

## Menyiapkan lingkungan

Repo ini **tidak memuat** `node_modules` (219 MB) maupun `.env`.

```cmd
:: 1. Buat sandbox (menyalin source app ke sandbox/)
cmd /c sync.cmd

:: 2. Pasang dependency — HANYA dengan izin pemilik repo
cd sandbox
npm install --ignore-scripts
```

Setelah `npm install`, salin `sandbox/package-lock.json` balik ke `flue/apps/agent/`.

Lalu buat `sandbox/.env` dari `flue/apps/agent/.env.example`. Minimal yang wajib:

```
CUSTOM_BASE_URL=https://.../v1
CUSTOM_MODEL=nama-model-persis
CUSTOM_API_KEY=...
WA_DEV_NUMBER=628...
```

---

## Alur setiap perubahan

```cmd
:: 1. edit di flue/apps/agent/
cmd /c sync.cmd

:: 2. build
cd sandbox
npx vite build

:: 3. uji
node test/jalankan-semua-uji.cmd      :: atau: cmd /c test\jalankan-semua-uji.cmd

:: 4. jalankan hasil produksi
set PORT=3000
set WA_ENABLED=false
node boot.mjs
```

Buka `http://localhost:3000/healthz` — harus `ok`.

Baseline terakhir: **1936 cek / 0 gagal / 6 dilewati**.

---

## Larangan singkat

- **Branch kerja = `main`** (sejak 2026-12-19), berisi Flue 3 (`3.0.0-beta.4`). `upgrade-flue3`
  sudah di-merge dan tidak dihapus. Lihat `AGENTS.md` bagian "Aturan git: branch kerja".
- Jangan `npm install` / `npm create` tanpa izin. Kuota mahal.
- Jangan edit `node_modules/`.
- Jangan taruh API key di file yang masuk git. `.env` hanya di `sandbox/` dan server.
- Jangan bikin bot logic: parsing command, routing kata kunci, template balasan.
  Keputusan ada di model, kode hanya transport.
- Jangan build di server. `dist/` dibangun lokal.
- Jangan upload `.git/`, `node_modules/`, atau `.env` ke server.
- **Ikuti dokumentasi Flue; jangan mengarang API.** Kalau API tidak ada di docs, catat di
  `artifacts/` dan tanya.

Detail lengkap: `docs/RULES.md` dan `docs/DEPLOY-PTERODACTYL.md`.

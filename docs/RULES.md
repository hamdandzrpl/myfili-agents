# ATURAN KERJA

## 0. Branch kerja git (WAJIB sejak 2026-12-13)

> **STATUS BRANCH (2026-12-18): `upgrade-flue3` — JANGAN commit ke `main` dulu.**
> App sedang dipindah ke Flue 3 (`3.0.0-beta.4`). `main` = v2.3.1 yang sudah terbukti jalan di
> panel, jadi `main` sengaja dibiarkan sebagai jalan pulang. Batal = `git switch main`.
> Sebelumnya (2026-12-15): `batas-expired` sudah di-merge ke `main` (`f0353a3`, ter-push).

- Cek dulu: `git branch --show-current`. Selama upgrade, branch kerja **`upgrade-flue3`**.
- Simpan hasil kerja: `git add ...` -> `git commit -m "..."` -> `git push origin upgrade-flue3`.
- Dilarang tanpa perintah user: merge, rebase/reset branch, atau memindahkan commit lama.
- Setelah upgrade terbukti di panel dan user menyuruh merge: `git switch main` ->
  `git merge upgrade-flue3` -> `git push origin main`, lalu perbarui **STATUS BRANCH** di
  `AGENTS.md`, `HANDOFF.md` bagian 0, `docs/STATUS.md`, `docs/NEXT-SESSION.md`, `README.md`,
  dan file ini.
- Satu branch = satu rangkaian pekerjaan. Jangan membuat branch baru lain tanpa perintah user.

## 1. Wilayah edit

- `flue/` = **satu-satunya tempat menulis kode**. Repo root workspace yang memegang git
  (riwayat upstream di `.git-upstream/`, tidak ikut commit). Semua agent, tool,
  channel, `boot.mjs`, dan `package.json` ditulis di sini.
- `flue/apps/agent/` = app yang dipakai.
- `flue/packages/` = framework. Perubahan di sini tidak otomatis masuk ke app, karena app
  memakai `@flue/runtime` dari npm.
- `sandbox/` = **salinan test** hasil `sync.cmd`. Isinya `node_modules` (219,4 MB), `dist/`,
  `.env`, `auth_state/`. Jangan diedit sebagai master.
- `docs/` diubah kalau keputusan/stack berubah, bukan tiap kali ngoprek.
- `artifacts/` **hanya** berisi hasil generate (log, patch, laporan, zip). Jangan copy-paste
  source code ke sini.

## 2. Alur per perubahan

1. Tulis agent/tool/channel di `flue/apps/agent/`.
2. Sync: `cmd /c sync.cmd` dari root workspace.
3. Install **hanya kalau `package.json` berubah**, dan **hanya dengan izin user**:
   `npm install --ignore-scripts` di `sandbox/`, lalu salin `sandbox/package-lock.json` balik
   ke `flue/apps/agent/`.
4. Build di `sandbox/`: `npx vite build`.
5. Jalankan hasil produksi di `sandbox/`: `node boot.mjs` dengan `PORT` dari env dan
   `WA_ENABLED=false` untuk uji tanpa WhatsApp.
6. Test pakai data uji, bukan data klien.
7. Sebelum dianggap selesai: review `git diff -- flue/apps/agent`; **typecheck tidak tersedia**
   (tidak ada `tsc` di `sandbox/`), jadi tipe diverifikasi lewat boot nyata + baca `.d.mts`.
8. Commit + push ke branch kerja **`upgrade-flue3`** (lihat bagian 0), bukan `main`.

## 3. LARANGAN: logika bot yang menggantikan agent

Nomor satu, di atas kenyamanan. Project ini **agent**, bukan bot. Kode hanya boleh memindahkan
pesan, bukan memutuskan jawabannya.

**Dilarang** (semua ini bot logic, walaupun kelihatan rapi):

- Parsing command/prefix: `/start`, `!help`, `#menu`, atau `startsWith('/')`.
- Routing berbasis kata kunci: `if (text.includes('help')) kirimMenu()`,
  `if (/promo|diskon/i.test(text))`, intent classifier manual, regex pengenalan niat.
- Balasan template/canned: `helpText`, menu bernomor, daftar perintah, "kirim 1 untuk ...".
- Quick-reply atau tombol yang memaksa user memilih jalur yang sudah ditentukan kode.
- Pesan yang tidak cocok pola lalu diabaikan, ditolak, atau dibalas "format salah".
  Model yang memutuskan pesan itu tidak jelas, bukan kode.
- Fungsi yang isinya `if` untuk menebak maksud user sebelum memanggil model.
- Menulis ulang atau memformat ulang jawaban model menjadi kalimat buatan kode.

**Boleh** (tugas transport, bukan kecerdasan):

- Terima update dari channel, buat/selesaikan conversation, teruskan ke agent.
- Teruskan output agent ke chat apa adanya; potong hanya kalau melebihi batas panjang pesan,
  tanpa mengubah isi.
- Pemetaan identitas: nomor pengirim ke id conversation, sesi, antrean, retry, dedup pesan.
- Auth, koneksi ulang, QR, penyimpanan kredensial.
- Tool sebagai kemampuan yang **dipilih model**; tool hanya mengeksekusi argumen yang dikirim
  model, tidak menebak maksud.
- System prompt/role/skill sebagai instruksi ke model - di situ tempat aturan bisnis.

Uji cepat: hapus model, ganti dengan string kosong. Kalau aplikasi masih bisa "menjawab" user,
berarti ada bot logic - itu yang dilarang.

## 4. Secret & kredensial

- Tidak ada API key/token di file mana pun yang masuk git (termasuk `sandbox/`).
- Pakai `.env` (sudah di-ignore) atau env var OS/panel.
- Kalau tidak sengaja ke-commit: rotasi key dulu, baru bersihkan history. Jangan cuma hapus file.
- Jangan pernah menaruh `.env` di zip upload; `.env` dibuat di server.

## 5. WAJIB: ikut dokumentasi resmi Flue, jangan mengarang API

Ini aturan kedua terpenting setelah larangan bot logic. Tujuannya: kalau Flue resmi merilis versi
baru dengan breaking change, kita bisa membedakan **kesalahan kita** dari **perubahan mereka**.

### 5.1 Sumber kebenaran

Dokumentasi resmi ikut terpasang di `@flue/cli`, jadi selalu cocok dengan versi yang dipakai
(tidak perlu internet):

```cmd
cd sandbox
npx flue docs                          # daftar semua halaman
npx flue docs read guide/channels      # baca satu halaman
npx flue docs search "attachment"      # cari
```

Salinan lengkap juga ada di `flue/apps/docs/src/content/docs/` (sumber yang sama, dipakai untuk
membaca tanpa CLI).

Catatan: `npx flue docs` mencetak daftar halaman ke **stderr**, bukan stdout. Kalau perlu di-pipe,
alihkan `2>&1`.

Halaman yang paling mengikat untuk app ini:

| Kebutuhan | Halaman |
|---|---|
| Bentuk pesan, `DeliveredMessage`, `dispatch` | `reference/agent-api.md` |
| Hook agent (`useModel`, `useTool`, `useDelivery`) | `reference/agent-hooks-api.md` |
| Bentuk tool, `defineTool`, skema input | `guide/tools.md` |
| Channel, sinyal vs pesan user | `guide/channels.md` |
| Provider, modality input (`text`/`image`) | `guide/models.md`, `reference/provider-api.md` |
| Route HTTP, protokol stream | `guide/routing.md`, `reference/streaming-protocol.md` |

### 5.2 Cara menambah kemampuan baru

1. **Baca dokumentasi dulu**, sebelum menulis kode. Cari nama API yang akan dipakai.
2. Kalau API-nya ada: **pakai apa adanya**. Jangan bungkus, jangan "perbaiki", jangan bikin
   varian sendiri.
3. Kalau API-nya **tidak ada**: jangan mengarang. Tulis di `artifacts/` apa yang dicari dan apa
   yang tidak ditemukan, lalu tanya user.
4. Kalau butuh workaround: catat di `docs/DECISIONS.md` — apa yang didokumentasikan, kenapa
   workaround dipilih, dan apa risikonya saat Flue berubah.

### 5.3 Dilarang

- Mengarang field/opsi yang tidak ada di dokumentasi (mis. menambah properti ke
  `DeliveredMessage` karena "kelihatannya perlu").
- Meniru bentuk API dari framework lain (AI SDK, LangChain, Vercel AI) lalu menganggapnya ada
  di Flue.
- Menyentuh `flue/packages/` untuk "memperbaiki" framework. App memakai `@flue/runtime` dari
  npm; mengedit source framework **tidak berpengaruh** ke app dan menyembunyikan masalah.
- Menyalin kode dari `flue/examples/` tanpa memeriksa apakah contoh itu memakai versi yang sama.
  Contoh bisa lebih baru atau lebih lama dari `3.0.0-beta.4`.
- Menghapus atau mengakali validasi runtime (mis. melewati skema `valibot` karena "susah").

### 5.4 Kalau Flue rilis versi baru

1. **Jangan upgrade langsung.** Versi dipin persis (`3.0.0-beta.4`, tanpa `^`) — itu sengaja.
2. Baca dulu changelog rilis + halaman yang terdampak (`npx flue docs read ...`).
   `guide/migration` membahas lompatan yang sudah terjadi (v1-beta -> v2.0.0, v2 -> v3);
   untuk 3.0.0-beta.x ke beta.y panduannya changelog rilis, bukan halaman itu.
3. Cek daftar permukaan Flue yang benar-benar dipakai app ini (`docs/FLUE-CONTRACT.md` §1):
   `useModel`, `useTool`, `defineTool` (`run` mengembalikan **string**), `onReport`,
   `createAgentRouter`, `setProvider`, `createFlueClient` (`dispatch` + `read`),
   `DeliveredMessage` (`kind`, `body`, `attachments`), `context.abortSignal`,
   dan field model `input`/`contextWindow`/`maxTokens`.
4. Uji ulang **semua** yang tercatat di `docs/STATUS.md` sebelum naik versi.
5. Catat hasilnya di `artifacts/` + `docs/DECISIONS.md`.

Kalau setelah upgrade ada yang rusak: **curigai perubahan framework dulu**, bukan kode kita.
Bandingkan dengan dokumentasi versi baru sebelum menambal.

### 5.5 Uji cepat kepatuhan

Sebelum menyatakan selesai, jawab tiga pertanyaan:

1. Nama API yang saya pakai — ada di halaman dokumentasi mana? (sebutkan)
2. Kalau ada yang tidak ada di dokumentasi, apakah sudah dicatat di `DECISIONS.md`?
3. Apakah saya mengubah sesuatu di `flue/packages/`? Kalau ya, kenapa?

## 6. Jalankan kode orang lain

- `npm install --ignore-scripts` di `sandbox/`. `.npmrc` harus tetap berisi `ignore-scripts=true`
  **dan** `allow-git=all` (dibutuhkan `libsignal`). Jangan hapus keduanya.
- Jangan pernah mengaktifkan `enable-pre-post-scripts` atau `--allow-all-builds`.
- Perintah `flue add <blueprint>` mengambil Markdown dari remote saat runtime: baca isinya
  sebelum dipakai.
- Jangan menambah dependency baru tanpa izin user (kuota + supply chain).

## 7. Syarat mutlak: jalan di Pterodactyl egg Node.js

Fakta panel (dikonfirmasi user): image `ghcr.io/parkervcp/yolks:nodejs_26`; startup menjalankan
`npm install` tiap boot lalu `/usr/local/bin/${CMD_RUN}`. Checklist yang mengikat setiap
perubahan:

1. `package.json` punya `"start": "node boot.mjs"` **dan** `"main": "boot.mjs"`.
2. `boot.mjs` ada di root: baca `.env`, set `PORT=${SERVER_PORT}`, lalu import
   `./dist/server.mjs`. Tidak boleh bergantung pada console atau env panel.
3. `.npmrc` berisi `ignore-scripts=true` **dan** `allow-git=all` - egg menjalankan `npm install`
   tanpa flag apa pun.
4. `dist/` dihasilkan **di lokal** (`sandbox/`). Build di server dilarang: tidak ada console,
   dan RAM/CPU panel terbatas.
5. Upload = `package.json`, `package-lock.json`, `.npmrc`, `boot.mjs`, `dist/`, `.env` (dibuat
   di server). `node_modules/`, `.git/`, `backup/`, `auth_state/` tidak pernah ikut.
6. Semua state (`auth_state/`, file SQLite) ditulis relatif ke `/home/container`, tidak pernah
   ke `/tmp` atau path absolut di luar itu.
7. Tidak memakai channel berbasis webhook (WhatsApp Cloud API, Telegram, Slack) - panel tidak
   menyediakan HTTPS publik.
8. Startup command terkunci. Di panel ini `CMD_RUN` = `npm start` (dikonfirmasi), jadi entry
   `npm start` -> `node boot.mjs` sudah cocok. Kalau nilainya berubah, tambahkan file entry yang
   cocok dan catat di `artifacts/`; jangan mengubah startup.
9. Sebelum dinyatakan siap: `node boot.mjs` dites **di lokal** dengan `PORT` dari env, bukan
   `vite dev`.
10. Node image harus >= 22.19. Kalau image diganti ke versi lebih lama, `@flue/runtime` gagal.

Kalau satu poin tidak bisa dipenuhi, tulis alasannya di `artifacts/` - jangan diakali diam-diam.

## 8. Promosi local ke server

Syarat minimal sebelum naik:

1. `vite build` sukses di `sandbox/` dan `node boot.mjs` hidup lokal.
2. Checklist poin 7 terpenuhi semua.
3. `npm audit` sudah dilihat; tidak ada high/critical yang belum dijawab.
4. Secret tidak menumpang di zip/repo - `.env` hanya di server.
5. Ada jalur balik: simpan salinan `package-lock.json` + `dist/` versi yang sedang jalan.
6. Server dites nyata, bukan cuma hidup: `GET /healthz` dan `POST /agents/agent/<id>`.

## 9. Batasan

- PR ke upstream tidak diterima (maintainer auto-close). Ini fork pribadi.
- **Branch kerja `upgrade-flue3` sejak 2026-12-18** (lihat bagian 0); `main` = v2.3.1 yang
  terbukti di panel, sengaja tidak disentuh selama upgrade Flue 3.
- Satu perubahan = satu tujuan. Jangan campur refactor dengan fitur.
- Jangan menambah fitur bisnis sebelum diminta; app masih skeleton.
- Kalau macet, tulis yang sudah dicoba di `artifacts/` sebelum tanya.

## 10. Artefak

Nama file: `<tanggal>-<topik>-<jenis>.md`, mis. `2026-12-02-hosting-readiness.md`.
Isinya harus bisa dibaca ulang tanpa konteks chat.
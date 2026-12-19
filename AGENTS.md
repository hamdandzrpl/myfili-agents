# AGENTS.md — aturan workspace

Bacanya sebelum menyentuh file. Dokumen ini yang mencegah sesi berikutnya salah paham.

## Apa isi workspace

Fork pribadi `withastro/flue` **v2.3.1** (framework agent TypeScript) plus satu app Flue yang
akan dijalankan di Pterodactyl egg Node.js. **App sudah dipindah ke Flue 3 (`3.0.0-beta.4`) di
branch `upgrade-flue3`**; `main` masih v2.3.1. Lihat butir teratas `## Kondisi app saat ini`.

App adalah **agent umum** (satu agent, bukan kumpulan app per role): satu agent generik +
transport WhatsApp + dua tool internet (`web_search`, `web_fetch`) + input gambar. Sejak
2026-12-03 ada **role pembukuan** di belakang flag `BUKU_ENABLED=false` (mesin, laporan teks,
29 tool, ekspor XLSX/PDF/PNG/CSV/ZIP, berkas keluar, rekap harian terjadwal). Sejak
2026-12-04 ada **gaji** di belakang flag sendiri `BUKU_GAJI=false` (18 tool, slip PDF/PNG,
verifikasi karyawan, impor karyawan CSV/XLSX). Sejak 2026-12-12 ada **cermin Google Sheets**
di belakang `BUKU_SHEETS=false` (4 tool pemilik, sinkron otomatis, pemulihan dari sheet):
**SQLite tetap buku asli**, Sheets hanya salinan yang bisa dibaca dan dimuat balik.
Fitur bisnis lain tetap jangan ditambah sebelum diminta.
Folder/package bernama `agent` / `agent-flue`; itu nama netral, bukan tanda semua fitur bisnis
sudah ada.

## Peta folder

| Path | Isi | Boleh diedit? |
|---|---|---|
| `flue/` | Clone upstream + app. Dulu git sendiri; sejak 2026-12-07 **repo root workspace** yang memegang git, dan riwayat upstream flue dipindah ke `.git-upstream/` (tidak ikut commit). **Satu-satunya tempat menulis kode.** | Ya |
| `flue/apps/agent/` | App yang dipakai. Semua agent, channel, provider, `boot.mjs`, `package.json` di sini. | Ya |
| `flue/packages/` | Framework Flue. App memakai `@flue/runtime` **dari npm**, jadi edit di sini tidak otomatis berpengaruh ke app. | Ya, sadar konsekuensinya |
| `sandbox/` | Salinan hasil `sync.cmd`. Isinya `node_modules` (219,4 MB), `dist/`, `.env`, dan `auth_state/` setelah pairing WhatsApp. Tempat build, run, test. | **Tidak** — hasil generate |
| `docs/` | Dokumen formal: stack, aturan, deploy. | Ya, kalau keputusan berubah |
| `artifacts/` | Laporan, zip, output build. Bukan tempat source. | Ya, hasil generate |
| `sync.cmd` | Salin `flue/apps/agent/` ke `sandbox/`. | Ya |
| `HANDOFF.md` | Konteks kerja terakhir untuk sesi planner: bukti, masalah terbuka, cara verifikasi. | Ya, tiap akhir sesi |
| `JALANKAN.cmd` | **Untuk user.** Double-click: cek env -> sync -> build -> start -> buka browser. | Ya |
| `run-local.cmd` | Versi ringkas sync + build + start (tanpa cek env). | Ya |
| `pack.cmd` / `pack-upload.ps1` | **Cadangan saja sejak 2026-12-19.** Sync + build + zip upload dengan entry ber-pemisah `/`. | Ya |
| `buat-deploy.cmd` / `buat-deploy.ps1` | **Cara deploy utama.** Rakit branch **`deploy`** (9 berkas root + `src/` + `dist/`) lalu push + verifikasi ke `origin/deploy`. Server menariknya saat diminta (`data/ctl/update.json` + restart). Cara kerja: `docs/DEPLOY-GIT.md`. | Ya |
| `cek-lock.mjs` | Pagar: `package.json` dan `package-lock.json` harus sepakat. Dipanggil `pack-upload.ps1` sebelum zip; jalankan manual `node cek-lock.mjs sandbox`. Dibuat 2026-12-18 setelah lock tertinggal di v2.3.1. | Ya |
| `cek-zip.mjs` | Pagar isi paket upload: berkas wajib (`package.json`, `boot.mjs`, `src/backup/impor-folder.ts`, dll) harus ada; `.env`, `data/`, `auth_state/`, `node_modules/`, `.git/` harus **tidak** ada. Dipanggil `pack-upload.ps1` sesudah zip; zip yang tidak sah dihapus. | Ya |
| `buat-template.cmd` / `buat-template.ps1` | **Dihapus 2026-12-02.** Diganti `duplikat-workspace` yang menyalin seluruh workspace, bukan hanya source. | — |
| `duplikat-workspace.cmd` / `.ps1` | Klon **seluruh workspace** ke `..\<nama>` untuk klien baru. Tanpa `node_modules`, `.git`, `fl.zip`, `.env`, `auth_state`, `dist` -> 13 MB, bukan 335 MB. `-IkutkanRahasia` untuk cadangan pribadi. | Ya |

`node_modules` hanya ada di `sandbox/` dan tidak pernah ikut tersalin ke `flue/`.

## Aturan git: branch kerja (WAJIB, dibaca sebelum commit)

> **STATUS BRANCH (2026-12-19): `upgrade-flue3` SUDAH DI-MERGE ke `main`. Branch kerja = `main`.**
> `main` sekarang berisi Flue 3 (`3.0.0-beta.4`) — hasil merge `db78698` (fast-forward, tanpa
> konflik). `upgrade-flue3` **tidak dihapus**, jadi `git switch upgrade-flue3` masih mungkin
> kalau perlu membandingkan.
>
> **PERHATIAN — versi lama tidak lagi tersedia sebagai jalan pulang di branch.** Jalan pulang
> sekarang hanya `artifacts/pterodactyl-upload-2026-12-*.zip` versi Flue 2 yang lama, atau
> `git switch` ke commit lama secara eksplisit. Commit terakhir v2.3.1 di `main` adalah
> `dffb5f3` (sekarang jadi induk merge).
>
> Sebelumnya (2026-12-18): upgrade Flue 3 dikerjakan di branch `upgrade-flue3`.
> Sebelumnya (2026-12-15): `batas-expired` sudah di-merge ke `main` (`f0353a3`, ter-push).

- Sebelum kerja, pastikan branch benar: `git branch --show-current`. Branch kerja **`main`**.
- Selesai kerja: `git add` -> `git commit` -> `git push origin main`.
- Kalau perlu branch percobaan yang berisiko, buat branch sendiri dari `main` lalu merge setelah
  terbukti — jangan taruh percobaan berisiko langsung di `main`.
- **Setelah merge (sudah dilakukan 2026-12-19):** `main` = Flue 3. Kalau nanti perlu merge lagi
  (mis. branch percobaan), tetap perbarui blok **STATUS BRANCH** ini
  dan baris `Branch kerja` di `HANDOFF.md` beserta blok serupa di `docs/STATUS.md`,
  `docs/RULES.md`, `docs/NEXT-SESSION.md`, dan `README.md`.
- Jangan rebase/reset branch tanpa perintah user.
- Branch **`deploy`** adalah hasil rakitan otomatis (`buat-deploy.ps1`): hanya 112 berkas yang
  dijalankan server. **Jangan edit langsung** dan jangan merge ke `main` — isinya dibangun ulang
  tiap rilis. Detail: `docs/DEPLOY-GIT.md`.
- Kalau ragu status branch, baca `HANDOFF.md` bagian **0** — di situ selalu ada baris
  `Branch kerja` yang paling baru.

## Alur setiap perubahan

1. Edit di `flue/apps/agent/`.
2. `cmd /c sync.cmd` dari root workspace.
3. `npm install --ignore-scripts` **hanya** kalau `package.json` berubah, dan **hanya dengan izin user**.
   Lalu salin `sandbox/package-lock.json` balik ke `flue/apps/agent/`.
   **Perhatikan:** `sync.cmd` menyalin lock dari `flue/apps/agent/` ke `sandbox/`, jadi kalau
   lupa menyalin balik, `npm install` berikutnya akan memakai lock lama. Pagar `cek-lock.mjs`
   (dipanggil `pack-upload.ps1`) menolak zip kalau isi lock tidak cocok dengan `package.json`.
   Cek manual kapan saja: `node cek-lock.mjs sandbox` dari root workspace.
4. Build di sandbox: `npx vite build`.
5. Jalankan hasil produksi: `node boot.mjs` dengan `PORT` dan `WA_ENABLED=false`.
6. Uji `/healthz` lalu endpoint agent. Pakai data uji, bukan data klien.
7. Review `git diff -- flue/apps/agent` dari root workspace. Satu perubahan = satu tujuan.
8. Commit ke branch kerja **`main`** (lihat bagian "Aturan git: branch kerja" di atas).
9. Deploy ke panel: `cmd /c buat-deploy.cmd` -> push branch `deploy`. Di panel: buat
   `data/ctl/update.json` (isinya `{}`) lewat File Manager, lalu Restart. Bot menarik
   branch `deploy` saat boot dan melanjutkan memakai kode baru. Detail: `docs/DEPLOY-GIT.md`.
   Zip (`pack.cmd`) hanya cadangan kalau penarik git gagal.

## Larangan

- **Ikut dokumentasi resmi Flue; jangan mengarang API.** Baca `npx flue docs read <halaman>`
  sebelum memakai API baru. Kalau API tidak ada di dokumentasi, catat di `artifacts/` dan
  tanya — jangan dikarang. Detail: `docs/RULES.md` bagian 5.
- **Jangan `npm install`, `npm create`, atau download dependency tanpa izin user.** Kuota mahal
  dan `node_modules` 219 MB sudah ada di `sandbox/`.
- Jangan edit, hapus, atau patch `node_modules/`. Jangan salin balik ke `flue/`.
- Jangan taruh API key/token di file yang masuk git. `.env` hanya di sandbox dan di server.
- Jangan bikin bot logic: parsing command, routing kata kunci, balasan template, menu bernomor,
  atau menolak pesan yang tidak cocok pola. Keputusan ada di model, kode hanya transport.
- Jangan upload `.git/`, `node_modules/`, atau `.env` ke server.
- Jangan build di server. `dist/` dibangun lokal di `sandbox/`.
- Jangan mengedit `sandbox/` sebagai master; semua perubahan kembali ke `flue/`.

## Fakta deploy (sudah dikonfirmasi user)

- Panel: Pterodactyl, egg Node.js, Docker image `ghcr.io/parkervcp/yolks:nodejs_26`.
- Startup command egg **terkunci** (tidak bisa diedit user): `npm install` dijalankan **setiap
  boot** kalau `/home/container/package.json` ada, lalu `/usr/local/bin/${CMD_RUN}`.
  Entry yang dijalankan ditentukan nilai `CMD_RUN`, bukan `package.json` saja.
  **Di panel ini `CMD_RUN` = `npm start` (dikonfirmasi 2026-12-02)**, jadi jalurnya
  `npm start` -> `node boot.mjs` dan paket upload sudah cocok. Kalau suatu saat nilainya
  berbeda, tambahkan file entry yang cocok; jangan mencoba mengubah startup.
- **Tab Startup juga tidak bisa diedit user** (dikonfirmasi 2026-12-12), jadi env panel
  tidak bisa dipakai. **Satu-satunya jalan konfigurasi = berkas `/home/container/.env`**
  yang dibaca `boot.mjs` baris 17-27 (pola `KEY=value`, `process.env[KEY] ??= value`,
  jadi env asli panel menang kalau ada). Karena itu:
  - Semua dokumentasi user harus menyebut File Manager + `.env`, **jangan** "isi di tab
    Startup".
  - `GOOGLE_SA_JSON` wajib **satu baris** (base64). JSON berbaris-baris di `.env` hanya
    terbaca `{` di baris pertama lalu gagal `kredensial_rusak`; pesannya sudah menyebut base64.
  - Zip upload **tidak** memuat `.env`, `data/`, `auth_state/`, jadi unarchive (timpa) tidak
    menghapus konfigurasi atau data. Jangan pernah menambahkan `.env` ke `$wajib` di
    `pack-upload.ps1`.
- `SERVER_PORT` dari panel dipetakan ke `PORT` oleh `boot.mjs`.
- `dist/` dibangun lokal; server tidak punya console untuk build.
- Jangan upload seluruh `flue/`: itu monorepo framework (`private`, pnpm, `@flue/runtime:
  "workspace:*"`), `npm install` di root gagal dan root tidak punya script `start`. Yang
  di-deploy hanya app (`flue/apps/agent`) + `dist/`; framework datang dari npm.
- `.npmrc` wajib berisi `ignore-scripts=true` **dan** `allow-git=all`. Tanpa `allow-git`,
  npm di image server menolak `libsignal` (`EALLOWGIT`), `node_modules` tidak terbentuk, dan
  `dist/server.mjs` gagal dengan `ERR_MODULE_NOT_FOUND @flue/runtime`.
- Detail lengkap: `docs/DEPLOY-PTERODACTYL.md`.

## Kondisi app saat ini

- **Upgrade ke Flue 3 (`3.0.0-beta.4`) di branch `upgrade-flue3` (2026-12-18)**: app dipindah dari
  Flue 2.3.1 ke 3.0.0-beta.4 **tanpa menyentuh `main`**. Yang berubah di sisi app (semua karena
  framework berganti, bukan fitur baru):
  - `src/db.ts` -> `sqlite('./data/agents')`. Flue 3 menyimpan **satu berkas per percakapan**
    di folder itu, bukan satu `flue.db`. Nama `flue.db` tidak bisa dipakai karena di panel sudah
    ada **berkas** bernama itu (mkdir gagal). Riwayat Flue 2 dibiarkan di disk: tidak dibaca,
    tidak dihapus, dan **tidak bisa dibaca v3**.
  - Semua tool sekarang `return JSON.stringify(...)`, bukan `return { output: ... }` (149 titik,
    13 berkas). `json.stringify(undefined)` = hasil kosong, jadi aman.
  - `src/tools/fetch.ts` + `search.ts`: `signal` dari `context.abortSignal`; `timeoutMs` dan
    `annotations` dihapus (tidak ada di v3).
  - `src/log.ts` ditulis ulang: `observe()` sudah tidak ada, diganti `onReport(handler)`. Laporan
    `task_faulted`/`storage_failed`/`task_interrupted`/`migration_failed`/`task_outdated` dikirim
    ke dev; `extension_error`/`host_error`/`task_error`/`listener_error` hanya dicatat lokal.
  - Galat per-tool tidak lagi dilaporkan framework, jadi ada pembungkus `src/tools/jaga.ts`
    (`jagaTool()`), dipasang lewat `pasangTool()` di `src/agents/agent.ts` (91 tool). Perilakunya
    sama: galat tetap dilempar ke model, hanya dicatat lebih dulu.
  - `klien.send()` -> `klien.dispatch(req, { signal })` + `klien.read(terima, { signal })` di
    channel dan jadwal. `read()` **tidak lagi melempar** saat gagal; ia mengembalikan
    `{ status: 'unanswered', reason, detail }`, jadi kegagalan dilaporkan lewat
    `laporBalasanGagal()`. `reason: 'aborted'` hanya dicatat lokal (itu bukan cacat).
  - `response.usage` dihapus; token dijumlah dari `usage` pesan asisten di `response.messages`.
  - `BATAS_GAMBAR_BASE64` 14 MiB -> `4_718_592` (batas `MAX_IMAGE_DATA_LENGTH` v3).
  - Backup: `daftarDb()` sekarang hanya `agent` + `pembukuan` (tidak ada `flue.db`), dan
    `data/agents/` sengaja tidak ikut paket. Pemulihan penuh tetap menukar seluruh `data/`, jadi
    riwayat percakapan pindah ke `data.sebelum-pulih-<stamp>/` — sama seperti `flue.db` di v2,
    sekarang cuma disebut di log.
  - `CUSTOM_KOMPAKSI_MODEL` tidak berpengaruh lagi (v3 selalu memakai model agent sendiri);
    barisnya dihapus dari `.env.example` dan bot memberi tahu sekali saat boot kalau masih diisi.
  - Uji baru `test/uji-log-v3.mjs` (36 cek) untuk `log.ts` + `jagaTool`. Suite penuh
    **3179 LULUS / 0 GAGAL / 71 berkas**, `npx vite build` sukses, boot nyata `/healthz` 200.
  - **Belum diuji di panel.** Laporan: `artifacts/2026-12-18-upgrade-flue3.md`.
- **Sambung ulang Baileys diperbaiki (2026-12-19)**: screenshot dev `koneksi terputus (kode 408)`
  (screenshot di chat; sebelumnya tiap 408 = 1 alert dev + jeda sambung ulang yang tidak pernah
  pulih). Tiga cacat di `sambung()` yang lama: (1) penghitung `percobaan` tidak pernah di-nol-kan
  saat `open`, jadi setelah beberapa hari setiap putus selalu menunggu 60 dtk; (2) SEMUA kode
  putus dilaporkan ke dev, termasuk 408 sekali saja yang memang pulih sendiri; (3) 403
  `forbidden` dan 440 `connectionReplaced` ikut disambung ulang seperti 408 biasa
  (440 = sesi lain mengambil alih nomor, sambung cepat membuat dua sesi saling tendang).
  Perbaikan di `src/channels/whatsapp.ts`: fungsi murni **`rencanaSambungUlang(kode, percobaan)`**
  mengklasifikasi kode: 401/403 berhenti + lapor; 515 sambung 200 ms tanpa lapor; 440 tunggu
  5 menit; sisanya backoff `1s, 2s, 5s, 10s, 20s, 30s, 60s`, lapor dev hanya mulai percobaan
  ke-3. Penghitung di-nol-kan di `connection === 'open'`. `makeWASocket` dapat
  **`keepAliveIntervalMs` 20 dtk** (env `WA_KEEPALIVE_MS`, 5..120 dtk) + `connectTimeoutMs`
  30 dtk (`WA_CONNECT_TIMEOUT_MS`) supaya socket mati terdeteksi lebih cepat. 405 tetap
  punya pesan khususnya. Uji baru `test/uji-wa-sambung-ulang.mjs` (**19 cek**, tanpa jaringan),
  suite penuh tetap **SEMUA LULUS**, build sukses, boot nyata `/healthz` 200. Commit `3aad169`.
  **Belum diuji di panel** (perlu menunggu gangguan nyata untuk melihat 408 tidak lagi
  membanjiri alert dan pulih dalam hitungan detik).
- **`BUKU_SHEETS_ID` menang atas penanda lokal saat pemulihan otomatis (2026-12-15)**: `autoPulihSheets()`
  (`src/buku/sheets/auto-pulih.ts`) dulu membaca `data/sheets.json` lebih dulu, sedangkan
  `pastikanSpreadsheet()` di `sinkron.ts` memakai `BUKU_SHEETS_ID` dari `.env` lebih dulu. Panel
  yang penandanya masih menunjuk spreadsheet lama (kosong/hilang) gagal memulihkan (`tidak_ditemukan`)
  walau env sudah menunjuk spreadsheet berisi data. Perbaikan: urutan disamakan (env dulu, penanda
  cadangan). Uji baru bagian 4k di `test/uji-auto-pulih.mjs` (44 cek / 0 gagal), suite penuh LULUS,
  build sukses, boot `/healthz` 200. Catatan: sheet format lama (`_data`/`Status` tanpa `#N`)
  multi-buku masih ditolak `multi_buku`; satu buku format lama terbukti bisa. Laporan:
  `artifacts/2026-12-15-auto-pulih-prioritas-spreadsheet.md`. **Belum diuji di panel.**
- **`bangun_ulang_daftar` kini benar-benar membuat ulang tab `Daftar` (2026-12-14 kelimabelas)**:
  ditemukan saat menyusun panduan uji panel, bukan saat menguji panel. `tulisTab()` selalu
  membersihkan tab dulu, dan Google menolak `:clear` untuk tab yang tidak ada
  (`400 Unable to parse range`); galatnya ditelan `catch` di `tulisDaftar()`, lalu
  `bangunUlangDaftar()` tetap `ok: true`. Perbaikan: `tulisDaftar()` memanggil
  `pastikanTab(id, [TAB_DAFTAR])` sebelum menulis dan mengembalikan `boolean`;
  `bangunUlangDaftar()` memberi `ok: false` + kode **`gagal_tulis_daftar`** kalau gagal dan
  menghitung `sesudah` dengan membaca ulang tab. Sinkron rutin kini juga memulihkan `Daftar`
  yang dihapus pemilik. Uji lama tak menangkapnya karena tiruan Google **membuat** tab yang
  tidak ada pada `:clear`; tiruan itu sekarang **ketat** (400). `uji-sheets-daftar.mjs`
  **65 cek**, suite **70 berkas / 0 GAGAL**, build sukses, boot `/healthz` 200. Laporan:
  `artifacts/2026-12-14-bangun-ulang-daftar.md`. **Belum diuji di panel.**
- **Tab `Daftar` Sheets tidak lagi mengecil (2026-12-14 keempatbelas)**: pemilik melihat
  `Daftar` hanya memuat buku 3/5/6 padahal `_data#7` dkk. ada. Tiga cacat: `tulisDaftar()`
  menyaring lewat berkas penanda lokal (`data/sheets.json`), `auto-pulih.ts` berhenti di
  `Daftar` selama tidak kosong, dan `pastikanSpreadsheet()` menghapus penanda lalu membuat
  spreadsheet baru diam-diam. Perbaikan: **judul tab jadi sumber kebenaran**; `Daftar` selalu
  GABUNGAN (tab + penanda + database) sehingga tidak bisa mengecil dan boleh dihapus pemilik;
  `Status#N` dapat `nama`/`pemilik_jid`/`tipe_buku`/`spreadsheet_id` + `versi_sheets=3`; kolom
  `keadaan` (`lengkap`/`tanpa_status`/`kosong`/`yatim`/`arsip`) + `tab_data` di `Daftar`; ID
  rusak → kode **`spreadsheet_hilang`** (bot berhenti, tidak membuat berkas baru); tool baru
  pemilik **`rapikan_sheets`** (aksi `periksa`/`bangun_ulang_daftar`/`arsipkan_yatim`/
  `pulihkan_yatim`/`lupakan_spreadsheet`, semua aksi perusak wajib `konfirmasi: true`, tidak
  ada rename tab otomatis saat sinkron rutin). Format `_data#N`, `sidikCermin()`, `.abk`,
  `.xlsx`, dan skema DB **tidak berubah**. Uji baru `test/uji-sheets-daftar.mjs` (**64 cek**),
  `uji-sheets.mjs` 137 cek, suite **66 berkas LULUS / 0 GAGAL**, build sukses, boot nyata
  `/healthz` 200. Laporan: `artifacts/2026-12-14-sheets-daftar-lengkap.md`. **Belum diuji di
  panel.** Jangan jalankan `pulihkan_dari_sheets` pada data pemilik sebelum perbaikan ini
  terpasang.
- **Admin di buku orang lain bisa punya buku sendiri (2026-12-13 ketigabelas)**: nomor yang
  didaftarkan sebagai **admin** di buku orang lain (mis. "Pertanian") sebelumnya **terkunci
  total** — bot menjawab "buku baru belum bisa saya buat dari sini". Sebabnya satu bendera
  dipakai untuk dua hak: `boleh_atur = !ada_usaha || peran === 'pemilik'`, dan `atur_usaha`
  hanya dipasang kalau `boleh_atur`. Perbaikan: bendera baru **`boleh_buat_buku`** di
  `AksesBuku` (`src/buku/akun.ts`) = `!ada_usaha || Boolean(pengguna)`; `agent.ts` memasang
  `atur_usaha` kalau `boleh_atur || boleh_buat_buku`; `aturUsahaTool` menggerbang **hanya
  cabang ubah-profil** dengan `peran === 'pemilik'`, sedangkan `baru: true` selalu boleh untuk
  nomor terdaftar (pembuatnya langsung jadi pemilik buku itu). Pesan galatnya menyebut jalan
  keluarnya. Instruksi `blokBuku` punya cabang untuk admin. Bukti: `test/uji-buku-admin-sendiri.mjs`
  (**28 cek**), `e2e-buku.mjs` diperbaiki (admin **dapat** `atur_usaha`, tetap tidak dapat
  `tambah_pengguna`/`tutup_buku`), suite penuh **0 gagal**, build sukses, boot nyata
  `/healthz` 200. Laporan: `artifacts/2026-12-13-admin-buku-sendiri.md`. **Belum diuji di panel.**
- **Identitas `@lid` + tool `diagnosa_akses` (2026-12-13 keduabelas)**: klien yang **sudah**
  didaftarkan (`tambah_pengguna`) tetap hanya dapat chat biasa karena WhatsApp memberi
  `remoteJid "<angka>@lid"` **tanpa** `key.senderPn`; identitas jatuh ke `@lid` sementara tabel
  `pengguna` menyimpan nomor telepon, jadi `peranBuku()` tidak menemukan apa pun.
  Perbaikan: `jidDariAlamat(balas)` di `src/memori.ts` (kebalikan `alamatKirim()`),
  `peranBuku()` = `cariPeran(jid) ?? peranBukuLewatAlamat(jid)` (cadangan dipasang di
  `peranBuku`, bukan `aksesBuku`, supaya `konteksPemilik`/`konteksKeuangan`/`konteksKelola`
  dan tool gaji ikut tertutup), dan `identitasPesan()` memulihkan nomor dari `alamat_kirim`
  kalau `senderPn` kosong (urutan: `senderPn` dulu, lid tak dikenal tidak ditebak, nomor biasa
  tidak tersentuh). Tool baru khusus nomor dev, **hanya membaca**: `diagnosa_akses(nomor)`
  (izin chat, terdaftar/tidak, peran, pembukuan nyala/mati, bentuk `@lid`, daftar nomor di buku
  yang sama) dan `daftar_alamat_kirim(batas)`. Nomor yang benar-benar tidak terdaftar tetap
  ditolak. Uji baru `test/uji-identitas-lid.mjs` (**31 cek**, tanpa jaringan), suite penuh
  **0 gagal**, `npx vite build` sukses, boot nyata `/healthz` 200. Laporan:
  `artifacts/2026-12-13-klien-lid-tidak-terbaca.md`. **Belum diuji di panel.**
- **Pengingat masa aktif server dari Google Sheet (2026-12-13 kesebelas)**: modul baru
  `src/masa-aktif/` (`pengaturan`, `status`, `sumber`, `logika`, `kelola`) membaca **satu baris**
  milik deployment ini dari tab Google Sheet (`project_id` dicocokkan dengan `MASA_AKTIF_ID`),
  menghitung sisa hari, lalu mengantrekan pengingat WhatsApp ke nomor klien. Titik bawaan
  **H-30/H-14/H-7/H-3/H-1/H-0** (`MASA_AKTIF_HARI`); sesudah lewat diulang tiap 3 hari
  (`MASA_AKTIF_LEWAT_HARI`) sampai batas 30 hari (`MASA_AKTIF_LEWAT_MAKS`), dengan kalimat
  "kalau ternyata sudah diperpanjang, abaikan — mungkin tanggal di catatan belum diperbarui".
  Identitas pesan `[project_id · nama_agent]` supaya satu nomor bisa menerima beberapa bot.
  Sumber kebenaran tetap **sheet**; tanggal **tidak** bisa diubah lewat chat. Hasil bacaan disalin
  ke berkas `data/masa-aktif.json` (bukan tabel DB, supaya sidik backup tidak berubah) dan dipakai
  sebagai cadangan kalau Google gagal; kegagalan sheet memberi tahu dev **sekali per hari**.
  Penerima: `MASA_AKTIF_PENERIMA`, kalau kosong `WA_IZIN_1`+`WA_IZIN_2`+`WA_DEV_NUMBER`; kolom
  `penerima` di sheet menimpa. Job dicek tiap menit, mengirim pada `MASA_AKTIF_JAM` (bawaan 08:00
  WIB) dengan kunci harian; `JADWAL_UJI=masa-aktif` dan `jalan_job masa-aktif` memeriksa sekarang.
  Dua tool khusus nomor dev: `status_masa_aktif`, `cek_masa_aktif`. Flag
  **`MASA_AKTIF_ENABLED=false`** (default mati). Env: `MASA_AKTIF_ID`, `MASA_AKTIF_NAMA`,
  `MASA_AKTIF_SHEET_ID`, `MASA_AKTIF_TAB`, `MASA_AKTIF_HARI`, `MASA_AKTIF_JAM`,
  `MASA_AKTIF_LEWAT_HARI`, `MASA_AKTIF_LEWAT_MAKS`, `MASA_AKTIF_PENERIMA`, `MASA_AKTIF_KONTAK`.
  Uji baru `test/uji-masa-aktif.mjs` (**66 cek**, Google ditiru), suite penuh **0 gagal**,
  build sukses, boot nyata `/healthz` 200 + log `[masa-aktif] ...`. Laporan:
  `artifacts/2026-12-13-masa-aktif.md`. **Belum diuji di panel** dan **sheet pemilik masih
  private (HTTP 401)** — harus dibagikan ke email service account sebagai Viewer.
- **Salinan pembukuan `.xlsx` ke WhatsApp pemilik (2026-12-13 kesepuluh)**: lanjutan backup memori.
  Sekarang ada dua salinan terpisah: (a) pembukuan → spreadsheet cermin Google Sheets, dan pemilik
  menerima **berkas `.xlsx` hasil ekspor Drive** (`GET drive/v3/files/<id>/export`, MIME
  spreadsheetml) setiap `BACKUP_XLSX_HARI` hari (default **1** = sehari sekali), dikirim ke nomor **pemilik**
  (`usaha.pemilik_jid`) lewat antrean berkas yang sama. Pemulihan = pemilik membuka/impor `.xlsx` itu
  ke Google Sheets, lalu sinkron/pulihkan seperti biasa — **tidak ada kode impor XLSX baru**. Modul:
  `src/buku/sheets/xlsx.ts` (+ `eksporXlsx()` di `google.ts`, `MIME_XLSX`), job **`sheets-xlsx`** di
  `src/buku/sheets/jadwal.ts` (dicek tiap jam pada menit 0, kunci `sheets-xlsx:<tanggal>-<jam>`),
  wiring di `src/jadwal.ts`, `jalan_job sheets-xlsx` + `JADWAL_UJI=sheets-xlsx` di devtools/jadwal,
  satu baris log boot `[sheets] salinan .xlsx ...`. Dikelompokkan **per spreadsheet**: satu ekspor
  melayani semua buku di dalamnya → satu berkas per pemilik (tidak ada berkas kembar). Gerbang jarak
  hari di penanda `xlsx_terakhir` (`data/sheets.json`, **bukan** DB, supaya sidik cermin tidak
  berubah); penanda baru ditulis setelah berkas masuk antrean. Retensi `BACKUP_SIMPAN_XLSX` (default
  8) hanya menyentuh `Pembukuan-*.xlsx` di `data/ekspor/<usaha_id>/`. **Hanya membaca sheet**; tidak
  ada data baru yang ditulis ke Google. Env baru `BACKUP_XLSX_HARI` (**1**, 1..30; diubah dari 2
  pada 2026-12-14 atas permintaan pemilik) + `BACKUP_SIMPAN_XLSX`
  (8, 2..30). Uji baru `test/uji-sheets-xlsx.mjs` (58 cek). Suite **2835 LULUS / 0 GAGAL**, build
  sukses, boot nyata `/healthz` 200 + log `[sheets] salinan .xlsx ke WhatsApp: mati (BUKU_SHEETS=false)`
  saat fitur mati. Laporan: `artifacts/2026-12-13-salinan-pembukuan-xlsx.md`. **Belum diuji di panel.**
- **Backup memori menggantikan `.abk` tiap jam (2026-12-13 kesembilan)**: karena pembukuan sudah
  punya cermin Google Sheets, paket `.abk` tiap jam menjadi duplikat mahal (isi `pembukuan.db` +
  `flue.db` + seluruh arsip chat). Sekarang mode paket baru **`memori`** (`src/backup/memori.ts`)
  hanya berisi `data/agent.db` (salinan `VACUUM INTO`, lalu `DELETE FROM arsip` + `VACUUM` **pada
  salinan**) + `memori-ringkasan.txt` (teks biasa: per nomor → fakta, pengingat, permintaan hapus,
  nama bot; tanpa isi arsip chat). Tidak ada `pembukuan.db`/`flue.db`/`auth_state/`. Jadwal jadi
  **2 job**: `backup-memori` (dicek tiap jam, tetapi hanya membuat paket kalau sudah lewat
  `BACKUP_MEMORI_HARI` hari — default 2 — sejak paket memori terakhir **dan** sidik data berubah)
  + `rawat-backup`; `backup-kirim` tetap ada untuk mengantrekan paket memori yang belum terkirim.
  `backup-harian`/`backup-mingguan`/`backup-bulanan` keluar dari jadwal tapi masih bisa dipanggil
  manual lewat `jalan_job`. `pulihkan-boot.mjs` dapat cabang **`pulihkanMemori()`** yang HANYA
  menukar `agent.db` (+`-wal`/`-shm`) ke `agent.sebelum-pulih-<stamp>.db`, **tidak** menyentuh
  `pembukuan.db`/`flue.db` (paket memori tidak memuatnya). Pola nama `memori` diterima di
  `paket.ts`, `kirim-wa.ts`, `impor-abk.ts`, `kirim-berkala.ts`. `backup_paket` (chat "backup
  sekarang") sekarang membuat mode `memori`. Env baru `BACKUP_MEMORI_HARI` (default 2, 1..30) +
  `BACKUP_SIMPAN_MEMORI` (default 8, 2..30). Uji baru `test/uji-backup-memori.mjs` (35 cek). Suite
  **2777 LULUS / 0 GAGAL**, build sukses, boot nyata `/healthz` 200 + log
  `[backup] memori tiap 2 hari (dicek tiap jam), simpan 8, kirim tiap 24 jam ...`.
  Laporan: `artifacts/2026-12-13-backup-memori.md`. **Belum diuji di panel.**
- **Cermin Google Sheets (2026-12-12)**: `src/buku/sheets/` (google, sinkron, penanda, pulihkan,
  jadwal) + `src/tools/sheets.ts` (4 tool pemilik: `status_sheets`, `sinkron_sheets`,
  `pratinjau_pulih_sheets`, `pulihkan_dari_sheets`), cabang pemulihan di `pulihkan-boot.mjs`,
  wiring di `src/jadwal.ts` (`JADWAL_UJI=sheets-sinkron`) dan `src/tools/devtools.ts`
  (`jalan_job sheets-sinkron`). **SQLite tetap buku asli**; Sheets hanya cermin yang ditimpa
  penuh tiap sinkron, tab `Status` ditulis paling akhir. Tanpa dependency baru (JWT RS256 via
  `node:crypto` + `fetch`). Penanda sinkron di **berkas** `data/sheets.json`, bukan tabel
  `pengaturan` (tabel itu ikut sidik, jadi penanda di sana membuat sidik berubah sendiri).
  Pemulihan: pagar monoton (sheet lebih tua ditolak kecuali `paksa`), bangun DB di
  `data/restore-sheets/<stamp>/`, verifikasi sidik dari **database hasil** vs `Status`,
  `rencana.json` paling akhir, tukar saat boot dengan cadangan `pembukuan.sebelum-pulih-<stamp>.db`.
  Dua bug nyata ditemukan uji: penanda-di-`pengaturan` di atas, dan `buatPaket` menimpa paket
  bernama sama dalam detik yang sama (diperbaiki `jalurUnik()`; `POLA_PAKET_RINGKAS` dan
  `POLA_NAMA` menerima akhiran `-2`). Uji baru `test/uji-sheets.mjs` (90 cek, Google tiruan),
  suite **2558 LULUS / 0 GAGAL / 7 DILEWATI**, build sukses, boot nyata `/healthz` 200.
  **Kuota Drive service account (2026-12-12)**: akun robot tidak punya ruang Drive, jadi
  `POST /v4/spreadsheets` ditolak 403 `storageQuotaExceeded`. Kode galat baru `kuota_penuh`
  (pesannya menyuruh `BUKU_SHEETS_ID`) dan `folder_tidak_siap`. Jalur yang terbukti:
  `BUKU_SHEETS_ID` (pemilik membuat spreadsheet sendiri, bagikan ke robot sebagai Editor,
  bot mengisi; `cekSpreadsheetMilikPemilik()` memeriksa lebih dulu, `pastikanSpreadsheet()`
  memakai ID itu dan **tidak pernah** membuat baru) atau `BUKU_SHEETS_FOLDER_ID` (bot membuat
  lalu `pindahkanDrive()` PATCH `addParents`). `status_sheets` menampilkan `Tujuan spreadsheet`
  supaya "kenapa 403" bisa dijawab tanpa log. Semua teruji dengan Google tiruan; **belum
  dengan Google sungguhan**.
  Panduan pemilik: `docs/GOOGLE-SHEETS.md`. Laporan: `artifacts/2026-12-12-sheets.md`.
  **SUDAH DIPAKAI PEMILIK DAN BERHASIL** (2026-12-12): spreadsheet dibuat pemilik,
  `BUKU_SHEETS_ID` diisi, bot mengisi 4 tab, `_data` berisi seluruh tabel. **Belum
  diuji di panel** (berjalan di panel tapi belum ada laporan log).
  **Lubang pemulihan (belum diperbaiki):** saat `usaha`/`pengguna` kosong, tool Sheets
  tidak dipasang sama sekali (`src/agents/agent.ts`), jadi `pulihkan_dari_sheets`
  tidak bisa dipakai justru saat paling dibutuhkan. Lihat
  `artifacts/2026-12-12-diagnosis-buku-hilang.md`.
- **Kirim berkas & backup diperbaiki + jeda kirim dihapus (2026-12-12)**: `src/kirim/antrean.ts` kini
  menahan baris yang gagal (`tungguUlang` + `jedaUlangMs` tumbuh 15s→5m; batas percobaan tetap 5),
  mencatat kegagalan permanen ke tabel `galat` untuk teks **dan** berkas, dan tidak membuat
  pemberitahuan baru kalau pemberitahuan itu sendiri gagal (dulu berputar tanpa henti).
  `pesan(error)` ikut mencatat `data`/`kode`/`status` dari Boom. `src/backup/kirim-berkala.ts`:
  `jatuhTempoKirim()` = "sudah lewat N jam sejak kiriman sukses terakhir" (bukan `jam % 24 === 0`
  yang hanya jalan pukul 00:00). Log boot jadi `paket dicek tiap jam`. **Jeda per tujuan dihapus
  (2026-12-12 lanjutan)**: `KIRIM_JEDA_MS` bawaan 0 (tanpa jeda tambahan; Baileys sudah punya jeda
  alaminya, dan pagar global 1/dt & 30/menit tetap berlaku). Env itu masih dibaca sebagai jalan
  darurat. Berkas gagal permanen kini memberi tahu **user** juga (satu kalimat "silakan minta ulang"),
  bukan hanya dev; kiriman berkas sukses menulis satu baris `[kirim] berkas terkirim: <nama>`.
  **Alamat kirim (2026-12-12 kelima)**: tabel `alamat_kirim` di `src/memori.ts` menyimpan
  identitas nomor -> alamat balas yang benar-benar bisa dipakai WhatsApp (mis. `@lid`). Semua jalur
  keluar (teks, dokumen, gambar, paket backup) memakai alamat itu lewat `buatPengirimTeks`/
  `buatPengirimBerkas` di `src/channels/whatsapp.ts`; dulu hanya teks yang memakainya sehingga
  berkas ekspor ditolak `bad-request`. **Identitas di DB tetap nomor telepon**, jadi tidak ada
  migrasi dan tidak ada user ganda.
  Uji baru `test/uji-antrean-ulang.mjs` (11) + `test/uji-antrean-jeda.mjs` (11, menggantikan
  `uji-antrean-adaptif.mjs`) + `test/uji-alamat-kirim.mjs` (9) + `test/uji-kirim-alamat-e2e.mjs`
  (11); `test/uji-memori.mjs` diperbaiki (sudah gagal pada kode lama) dan
  didaftarkan. Suite **2634 LULUS / 0 GAGAL / 7 DILEWATI**. Laporan:
  `artifacts/2026-12-12-hapus-jeda-kirim.md` + `artifacts/2026-12-12-alamat-kirim-berkas.md`.
  **Belum diuji di panel.** Catatan: `bad-request` di panel adalah galat server WhatsApp (sesi
  `auth_state/` tidak sehat), bukan kode kita — perlu pairing ulang, jangan zip/pulihkan `auth_state/`.
- **Kategori usaha fleksibel (2026-12-11)**: `src/buku/akun.ts` mendapat alias pertanian/peternakan
  pada kategori **bawaan** (Penjualan: `panen`/`gabah`/`hasil kebun`; Pembelian: `pupuk`/`bibit`/
  `benih`/`pakan`/`pestisida`/`obat hama`/`saprodi`/`ayam`/`sapi`/`kambing`/`ikan`/`lele` dll),
  **tanpa kategori baru** (tetap 23) dan tanpa skema baru. `barisKategori()` menggabung alias
  bawaan saat dibaca, jadi buku lama ikut mengenali kata baru tanpa migrasi dan alias tambahan
  pemilik tidak hilang. Uji baru `test/uji-kategori-usaha.mjs` (40 cek). Suite penuh
  **2393 LULUS / 0 GAGAL / 7 DILEWATI**. Laporan: `artifacts/2026-12-11-kategori-pertanian.md`.
  **Belum diuji di panel / chat nyata.**
- **Log WhatsApp rapi + format chat (2026-12-11)**: `src/channels/log-wa.ts` (baru) menjadi
  penyaring log Baileys lewat opsi `logger` di `makeWASocket`; kebisingan normal (`failed to
  decrypt`, `No matching sessions`, `Over 2000 messages into the future`, `retry receipt`,
  pergantian sesi) tidak dicetak satu per satu, hanya dihitung lalu diringkas tiap 5 menit
  dengan kalimat manusia ("bukan kegagalan bot"); galat yang benar-benar baru tetap muncul satu
  baris tanpa JSON. `WA_LOG_LEVEL` (default `warn`; `silent`/`error`/`warn`/`info`/`debug`).
  Sebelumnya console panel penuh JSON mentah sehingga galat sungguhan tenggelam. Uji baru
  `test/uji-log-wa.mjs` (20 cek). Pada sesi yang sama: `src/agents/format-wa.ts` (baru) satu
  sumber aturan bentuk balasan WhatsApp (dipakai blok pembukuan **dan** percakapan umum),
  `ATURAN_UMUM` dapat **JANGAN MENEBAK MODAL** + **URUTAN PENCATATAN**. Skema DB tidak berubah,
  tanpa dependency baru. Bukti: suite **2353 LULUS / 0 GAGAL / 7 DILEWATI**, `npx vite build`
  sukses, boot nyata `/healthz` 200. Laporan: `artifacts/2026-12-11-log-wa-dan-format-chat.md`.
  **Belum diuji di panel.**
- **Sidik di manifest + `cocokkan_paket` + kirim dijarangkan (2026-12-10 ketiga)**: `buatPaket`
  menghitung `manifest.sidik_data` dari **folder salinan DB** (bukan dari DB live, bukan dari ZIP);
  `verifikasiPaket` TIDAK menghitung ulang, paket lama tanpa field = sah ("tanpa sidik"). Fungsi
  `bacaManifest()` (manifest saja, lebih murah) dipakai jalur kirim. Modul baru
  `src/backup/cocokkan.ts` + tool admin **`cocokkan_paket`** (baca saja): ekstrak DB paket ke temp,
  hitung COUNT + `max(id)`/`max(tanggal)` per `TABEL_SIDIK`, bandingkan dengan `jalurDb()` live,
  hapus temp di `finally`. `kirimBerkala()` dapat gerbang **`BACKUP_KIRIM_JAM`** (default 24 = sekali
  sehari; paket tetap dibuat tiap `BACKUP_JAM_PAKET`) dan melewati paket yang `sidik_data`-nya sama
  dengan kiriman sukses terakhir (`data/backup/.terkirim-sidik.json`, ditulis atomik, HANYA setelah
  `sendMessage` sukses). Satu baris label perbandingan di caption. Bukti: suite **2326 LULUS /
  0 GAGAL / 7 DILEWATI** (cek baru +44: `uji-cocokkan-paket` 20, `uji-backup-saring-kirim` 22,
  `uji-backup-sidik` +2; total turun dari 2330 karena `uji-backup-jadwal` versi lama 66 cek sudah
  jadi 62), `npx vite build` sukses, boot nyata `/healthz` 200 + `[backup] ... kirim tiap 24 jam`
  + `backup-kirim dilewati: bukan_jadwal_kirim`, zip `pterodactyl-upload-2026-12-10.zip`
  (847 KB, 90 entry). Skema DB tidak berubah; `TABEL_SIDIK`/format `.abk` tidak berubah.
  Laporan: `artifacts/2026-12-10-cocokkan-paket.md`. **Belum diuji di panel.**
- **Nametag + paket hemat token (2026-12-09)**: (1) Nama panggilan bot disimpan di tabel
  `pengaturan` (`data/agent.db`), tool `beri_nama`, `bacaNamaAgent`/`simpanNamaAgent`/`blokNama`
  di `src/memori.ts`; `blokNama()` ditempel selalu (juga di percakapan internal), bawaan
  **"Fili"**, global untuk semua nomor, sanitasi 24 code point. `Agent.agentName` tidak disentuh.
  (2) Pengukuran token: tabel `pemakaian` + `catatPemakaian`/`ringkasPemakaian`, dicatat dari
  `useResponseFinish`, dibaca lewat tool dev `pemakaian_token`. (3) "Waktu sekarang" dipindah ke
  **akhir** instruksi supaya prefix prompt stabil untuk cache. (4) Kompaksi lewat env
  `CUSTOM_KOMPAKSI_*` (`opsiModel()` di `src/provider.ts`), kosong = perilaku lama. (5) Deskripsi
  tool diramping hanya untuk kalimat yang sudah ada di blok instruksi (−639 char; `atur_usaha`
  dikembalikan utuh). (6) `src/tools/ringkas.ts` (`potongDaftar`) memotong salinan output
  `buku_besar` ke 30 baris dengan penanda `baris_dipotong`/`catatan_baris`; data dan ekspor file
  tidak berubah. Bukti: suite **2241 LULUS / 0 GAGAL / 7 DILEWATI**, `artifacts/2026-12-09-paket-token.md`.
  **Belum diuji di panel.**
- **Pintu izin chat + autobackup hanya kalau berubah (2026-12-08)**: `src/izin.ts` membaca
  `WA_IZIN_1`/`WA_IZIN_2`/`WA_DEV_NUMBER`, menormalkan nomor seperti `normalisasiNomor`, dan
  memberi `bolehChat()`. Di `teruskan()` (`src/channels/whatsapp.ts`) cek ini berjalan tepat
  setelah `identitasPesan()` dan SEBELUM unduh media/arsip/model: nomor di luar daftar tidak
  memanggil model, tidak mengarsipkan, tidak `readMessages`, dan hanya dapat satu balasan
  penolakan per nomor per 24 jam lewat antrean kirim. Daftar kosong = perilaku lama (semua
  boleh). Autobackup: `src/backup/sidik.ts` menghitung hash **isi baris** tabel data usaha saja
  (tanpa flue.db, arsip/outbox/job, kunci_job/nomor_urut/verifikasi_kode), disimpan di
  `data/backup/.sidik.json` (tulis atomik, format `v: 2`). Dulu hanya `COUNT(*)`+`MAX(id)`, jadi
  UPDATE tidak terdeteksi; diganti 2026-12-10. Job `backup-harian` ringkas melewati pembuatan paket
  kalau sidik sama dan umur < `BACKUP_PAKSA_JAM`; sidik baru ditulis hanya setelah paket
  terverifikasi. Bukti: `test/uji-izin-chat.mjs` (39 cek) + `test/uji-backup-sidik.mjs` (60 cek),
  suite penuh **2330 cek / 0 gagal / 7 dilewati**. Belum diuji di panel.
- **Backup dua jalur: otomatis tiap jam + manual (2026-12-10)**: `konfigurasiJobBackup()` di
  `src/backup/jadwal.ts` sekarang **3 job** — `backup-harian` (setiap jam, `setiapJam = jamPaketBackup()`),
  `rawat-backup` (04:00), `backup-kirim` (setiap jam, **paling akhir** supaya paket yang baru dibuat
  tick itu langsung terpilih). `backup-mingguan`/`backup-bulanan` tidak lagi dijadwalkan (mode
  `lengkap` tidak pernah dikirim, hanya menumpuk disk); keduanya masih bisa dipanggil lewat
  `jalan_job` karena `cariJob()` menyediakan versi manualnya. Default baru: `jamPaketBackup()` **1**
  (bukan 24; nilai 24 tidak lagi sah dan jatuh ke 1), `simpanRingkasBackup()` **24** (bukan 7),
  `rawatPaket()` ikut default 24. `rawatPaket({ janganHapus })` + `paketBelumTerkirim()` di
  jadwal.ts: paket berstatus `antre`/`gagal` tidak dihapus retensi; kalau tabel `backup_terkirim`
  tidak terbaca, job tetap jalan dengan daftar kosong + satu `console.warn`. `daftar_backup` dapat
  field baru `ringkas` (`terakhir_dibuat`, `umur_jam`, `jumlah_ringkas`, `belum_terkirim`, `jadwal`,
  `retensi_ringkas`) — bentuk `paket`/`gagal_kirim` tidak berubah. `src/devtools/status.ts`
  memantau 4 env backup (`BACKUP_JAM_PAKET`, `BACKUP_SIMPAN_RINGKAS`, `BACKUP_PAKSA_JAM`,
  `BACKUP_HANYA_JIKA_BERUBAH`) hanya sebagai nama. Uji baru `test/uji-backup-alur-jam.mjs`
  (3 jam berurutan + kirim di tick yang sama + retensi + ringkas `daftar_backup`). Bukti: suite
  **2330 cek / 0 gagal / 7 dilewati** (baseline 2261), `npx vite build` sukses, boot nyata mencetak
  `[backup] paket tiap 1 jam (01:00), simpan 24, kirim tiap 1 jam`. Skema DB tidak berubah.
  Laporan: `artifacts/2026-12-10-backup-dua-jalur.md`. Belum diuji di panel.
- **Saldo minus + gaya bicara (Tahap 1 & 2 `pembahasan1.md` 17.1, 2026-12-08)**: `catatanSaldoMinus()`
  di `src/buku/format.ts` dipasang ke `saldoKas`/`rekapHarian`/`rekapPeriode` + label pendek di
  dashboard; field `saran` sekali di `catat_transaksi`/`catat_penjualan` selama belum ada
  `kunci_unik='saldo_awal'`; tool baru **`sesuaikan_saldo`** (khusus pemilik) — satu jurnal `umum`
  bertanggal hari ini, arah baris mengikuti sebab, laporan bulan lama tidak berubah; `saran` pada
  temuan `saldo_negatif`; pagar penerima `jadwalkan_laporan` (karyawan ditolak kecuali
  `rekap_harian`); 5 baris instruksi rekonsiliasi; `samplingParams.temperature` dari
  `CUSTOM_TEMPERATURE` (default 0.9); blok "Contoh nada" + 7 emoji yang diizinkan. Skema tidak
  berubah. Bukti: **2092 cek / 0 gagal / 6 dilewati** pada tahap ini (suite penuh setelah Tahap 3:
  **2114**), `artifacts/2026-12-08-saldo-minus-gaya-bicara.md`. Belum diuji di panel.
- **Pesan suara (Tahap 3 `pembahasan1.md` 17.1, 2026-12-08)**: `src/channels/suara.ts` (`transkripSuara`,
  `pesanSuaraKeBody`, `suaraAktif`) memakai `fetch` + `FormData` + `Blob` bawaan Node, endpoint
  `https://api.groq.com/openai/v1/audio/transcriptions`, model dari `STT_MODEL`, batas waktu 45 dtk,
  batas ukuran `STT_MAKS_MB` (default 16). `src/channels/whatsapp.ts` punya satu cabang
  `audioMessage`: berhasil → body `(pesan suara: "...")`; gagal/STT mati → satu kalimat sopan supaya
  bot tidak diam. Audio mentah TIDAK diteruskan ke model. Env baru: `STT_ENABLED` (default false),
  `GROQ_API_KEY`, `STT_MODEL`, `STT_MAKS_MB`. Bukti: `test/uji-suara.mjs` 22 cek; uji nyata ke Groq
  HTTP 200 dengan `whisper-large-v3`; suite penuh **2114 cek / 0 gagal / 6 dilewati**. Belum diuji
  lewat voice note WhatsApp sungguhan.
- **Paket C pekerja: P14 absensi massal + P2 upah per jam (2026-12-07)**: `catat_absensi` satu tool
  tiga cara — banyak karyawan (`semua_karyawan`/daftar nama), pola sebulan (`pola`), salin bulan
  lalu (`salin_dari`). Inti `absensiMassal()` di `src/buku/gaji.ts`; **pola dan salin selalu
  pratinjau** (`simpan` bawaan false), **tidak menimpa** tanggal yang sudah ada (dilewati +
  disebut), salin menyebut sumbernya. Tipe `per_jam` di picklist: gaji = `gaji_pokok` × jam dari
  `absensi.jam_masuk`..`jam_keluar`, tanpa kolom baru. Skema tidak berubah. Bukti: **1936 cek /
  0 gagal / 6 dilewati**, `artifacts/2026-12-07-paket-c-absensi-per-jam.md`. Belum diuji di panel.
- Agent: `src/agents/agent.ts`, nama agent `agent`, route `/agents/agent`.
- Instruksi: asisten AI umum + aturan pemakaian `web_search`/`web_fetch` + aturan membaca gambar
  + aturan memori (kapan `ingat`, `cari_arsip`, `minta_hapus`) + aturan pengingat terjadwal
  + aturan admin untuk nomor dev. Waktu sekarang (WIB) ditempel tiap turn.
- Tool: `src/tools/search.ts` (`web_search` -> `https://s.jina.ai/<kueri>`), `src/tools/fetch.ts`
  (`web_fetch` -> `https://r.jina.ai/<url>`), `src/tools/http.ts` (utilitas transport Jina).
  Keduanya butuh env `JINA_API_KEY`; balasan Jina berupa Markdown bersih
  (`X-Retain-Images: none` untuk hemat token). Tanpa dependency baru.
- **Memori jangka panjang** (`src/memori.ts`, `src/tools/memori.ts`): SQLite `data/agent.db` dengan
  tabel `profil` (fakta per nomor), `arsip` (+FTS5), `permintaan`, `outbox`, `galat`, `job`.
  Tool user: `ingat`, `cari_arsip`, `minta_hapus`, `cek_permintaan`. Tool admin (hanya untuk
  `WA_DEV_NUMBER`): `daftar_permintaan`, `putuskan_permintaan`, `lihat_galat`, `kirim_ke_dev`.
  Penghapusan memori **wajib disetujui dev**.
- **Percakapan durabel**: `src/db.ts` -> `sqlite('./data/agents')` dari `@flue/runtime/node`.
  Flue 3 menyimpan satu berkas SQLite per percakapan di folder itu (bukan satu `flue.db`).
- **Notifikasi ke dev**: `src/notifikasi.ts` (antrean `outbox`, retry, batas percobaan).
- **Penangkap galat**: `src/log.ts` (`onReport()` + `jagaTool()` + `uncaughtException`/
  `unhandledRejection`). `observe()` tidak ada lagi di Flue 3: laporan latar belakang datang lewat
  `onReport(handler)`, galat per-tool lewat pembungkus `src/tools/jaga.ts`. Hanya kegagalan
  terminal yang dikirim ke dev; galat per-turn/per-tool dicatat lokal.
- **Jadwal**: `src/jadwal.ts`, 4 job perawatan (tanpa dependency, tanpa panggilan model) **plus
  pengirim pengingat buatan user**: tiap menit mengambil `tugas` yang jatuh tempo, menyusun
  kalimat lewat model di percakapan internal, lalu menaruhnya di `outbox`. Juga memanggil
  `periksaJadwalBuku()` untuk rekap harian pembukuan. Tanpa dependency baru
  (lihat `docs/DECISIONS.md`). `JADWAL_ENABLED=false` mematikan semuanya; `JADWAL_UJI=<nama>`
  untuk uji satu job (`buku-rekap-harian` menjalankan rekap pembukuan).
- **Pengingat user**: tool `jadwalkan`, `daftar_jadwal`, `batal_jadwal`
  (`src/tools/jadwal.ts`), waktu WIB (`src/waktu.ts`), tabel `tugas`. Tool ini hanya dipasang
  untuk JID WhatsApp.
- **Pembukuan (Sesi 1 + Sesi 2, `BUKU_ENABLED=false`)**: `src/buku/` (db, akun, jurnal, periode,
  laporan, format, pengguna, administrasi, dokumen, berkas, jadwal, `ekspor/{xlsx,pdf,png,csv,zip,laporan}.ts`),
  **11 tool** di `src/tools/buku.ts` + 17 tool di `src/tools/buku-admin.ts`, blok instruksi per peran di
  `src/agents/instruksi-buku.ts`, database `data/pembukuan.db`, berkas ekspor di `data/ekspor/`.
  Berkas keluar lewat outbox yang sama dengan notifikasi (`antreBerkas` + `pasangPengirimBerkas`
  di channel); rekap harian 20:00 lewat tabel `jadwal_buku` + kunci `kunci_job`.
  Bukti: **603 cek** di `test/` (lihat `artifacts/2026-12-03-pembukuan-fase2.md`).
  Caranya: `test/jalankan-semua-uji.cmd`.
- **Gaji (Sesi 3, `BUKU_GAJI=false` terpisah dari `BUKU_ENABLED`)**: `src/buku/gaji.ts` (karyawan,
  absensi, lembur, pinjaman, hitung, finalisasi, verifikasi kode, rekap), `src/buku/slip.ts`
  (dokumen slip), `src/buku/ekspor/slip.ts` (render PDF/PNG), **17 tool** di `src/tools/gaji.ts`,
  blok instruksi gaji di `src/agents/instruksi-buku.ts`. Skema `user_version = 3` (7 tabel gaji).
  Gaji hanya pemilik/admin; **finalisasi, kirim slip, dan pinjaman hanya pemilik**; karyawan hanya
  `verifikasi_karyawan`/`slip_saya`/`pinjaman_saya`. **Slip hanya ke nomor terverifikasi**; kode
  hanya dibuat saat karyawan sendiri menghubungi bot. **BPJS/PPh 21 estimasi**, bukan kepatuhan
  pajak. Nomor rekening tidak pernah masuk log/audit/slip. Bukti: **211 cek**
  (`uji-gaji.mjs` 165 + `e2e-gaji.mjs` 46), lihat `artifacts/2026-12-04-pembukuan-gaji.md`.
- **Perbaikan HPP + batch karyawan + saldo minus (Sesi 4, 2026-12-04)**: tool baru
  **`catat_penjualan`** (`src/tools/buku.ts`) menulis SATU jurnal empat baris — Kas debit omzet,
  Penjualan kredit omzet, HPP debit, **Persediaan (1301) kredit** — karena `catat_transaksi` hanya
  bisa dua baris dan dulu mengkredit Kas untuk HPP (Kas berkurang dua kali, Persediaan tidak turun;
  neraca tetap balance sehingga tidak terlihat). Tool baru **`tambah_karyawan_batch`** +
  **`impor_karyawan`** (`src/buku/gaji.ts`, `src/buku/impor.ts`) untuk daftar karyawan massal
  (atomik, deteksi konflik nama, CSV/XLSX dari `data/masuk/`). Gerbang **`saldo_minus`** di
  `catat_transaksi`/`catat_penjualan`: tolak dulu, simpan hanya dengan `izinkan_saldo_minus`.
  Skema tidak berubah (`user_version = 3`). Bukti: **1015 cek** di 12 berkas + 3 uji model
  sungguhan, lihat `artifacts/2026-12-04-perbaikan-hpp-batch.md`.
- **Backup + pemulihan + autobackup (Sesi 1 devtools, 2026-12-05)**: `src/backup/` (salinan,
  enkripsi BKP1 AES-256-GCM, paket, tujuan lokal, jadwal 4 job, pulihkan dua tahap),
  `pulihkan-boot.mjs` (dipanggil `boot.mjs` **sebelum** `dist/server.mjs`), **4 tool admin** di
  `src/tools/backup.ts` (`backup_paket`, `daftar_backup`, `rencana_pulihkan`, `terapkan_pulihkan`).
  Mode `ringkas`/`lengkap` (wajib `BACKUP_PASSPHRASE`)/`folder` (tanpa enkripsi, tanpa
  `auth_state`)/`+media`. Urutan wajib tulis -> verifikasi -> baru hapus. Pemulihan menukar data
  saat boot, all-or-nothing; data lama di `data.sebelum-pulih-<stamp>/` (saudara `data/`, bukan di
  dalamnya). Flag `BACKUP_ENABLED=false`. Skema tidak berubah. Bukti: **1437 cek / 0 gagal / 6
  dilewati**, `artifacts/2026-12-05-sesi-1-backup.md`.
- **Backup berkala + impor `.abk` (Sesi 2 backup v2, 2026-12-06)**: job **`backup-kirim`** tiap
  2 jam (`src/backup/kirim-berkala.ts`) mengirim SATU paket `ringkas` yang belum terkirim ke
  `WA_DEV_NUMBER`; catatan di tabel `backup_terkirim` (`data/agent.db`) supaya restart tidak
  mengirim ulang; `terkirim` ditulis di `src/channels/whatsapp.ts` setelah `sendMessage` sukses;
  tanpa paket baru = nol pesan/kuota; run pertama menandai paket lama `dasar`; `lengkap`/`folder`
  tidak pernah dikirim; cabang "hari Minggu saja" dihapus. Berkas `.abk` dari nomor dev kini
  diterima (`src/backup/impor-abk.ts` + `terimaPaketBackup`): nama wajib
  `backup-(ringkas|lengkap|folder)-YYYYMMDD-HHMMSS.abk`, maks 20 MB, kepala `BKP1`, disimpan ke
  `data/backup/` tanpa menimpa. Bukti: `jalankan-semua-uji.cmd` **1703 cek / 0 gagal / 6
  dilewati**, `artifacts/2026-12-05-backup-berkala-impor.md`. Belum diuji di panel.
- **Jujur soal kiriman + jadwal paket fleksibel (2026-12-06)**: (A) `backup_paket` manual kini
  menulis `catatBackup(nama,'antre')` hanya kalau paket benar-benar masuk antrean, jadi
  `backup-kirim` tidak mengirim paket yang sama dua kali; (B) env **`BACKUP_JAM_PAKET`**
  (default 24 = 02:00 sekali sehari; 1..23 = paket ringkas tiap N jam lewat `setiapJam` yang
  sudah ada) dan **`BACKUP_SIMPAN_RINGKAS`** (default 7, batas 3..72) — tanpa env perilakunya
  sama persis seperti sebelumnya; (C) satu baris log boot
  `[backup] paket tiap 24 jam (02:00), simpan 7, kirim tiap 2 jam`; (D) berkas yang gagal 5x
  tidak hilang diam-diam: kolom baru `outbox.galat_terakhir` + `outbox.status`, baris ditandai
  `terkirim` **dan** `status='gagal_permanen'`, dev menerima TEPAT SATU pesan (nama, tujuan,
  jumlah percobaan, alasan terakhir) tanpa berkasnya, dan `status_sistem`/`daftar_backup`
  menampilkannya; instruksi pembukuan diganti: kiriman bisa gagal dan model tidak boleh
  menjanjikan berkas sampai. Bukti: **1753 cek / 0 gagal / 6 dilewati** (baseline 1718),
  `uji-panel.mjs` LULUS, log boot nyata. `artifacts/2026-12-06-jujur-kiriman-jadwal-paket.md`.
  Belum diuji di panel.
- **Impor `.abk` lewat folder `data/import/` (Sesi 6, 2026-12-06)**: `src/backup/impor-folder.ts`
  (`imporFolder()`) dipanggil `boot.mjs` **sebelum** `pulihkan-boot.mjs`, dalam try/catch.
  `.abk` biasa divalidasi (nama/maks 20 MB/kepala `BKP1` lewat `validasiPaket()` di
  `impor-abk.ts`, satu aturan dengan jalur WhatsApp) lalu **dipindah** ke `data/backup/` tanpa
  menimpa; berkas ditolak dipindah ke `data/import/ditolak/` + `.alasan.txt` (tidak dihapus).
  Hanya nama berakhiran **`.abk.pulihkan`** yang memicu pemulihan otomatis, dan wajib membuat
  paket `lengkap` pengaman terverifikasi lebih dulu (gagal -> batal, data utuh). `pulihkan.ts`
  tidak diubah. **`src/` sekarang wajib ikut zip upload** karena `boot.mjs` mengimpornya
  (Node image menjalankan `.ts` langsung); `pack-upload.ps1` sudah menyalinnya dan `BACA-INI.txt`
  punya bagian 12. Bukti: `uji-impor-folder.mjs` 35 cek, suite **1788 cek / 0 gagal / 6 dilewati**,
  `artifacts/2026-12-06-impor-folder.md`. Belum diuji di panel.
- **Reset keras + devtools (Sesi 2 devtools, 2026-12-05)**: `src/backup/reset.ts` (frasa
  `HAPUS SEMUA DATA` + kode 6 angka 10 menit + backup `lengkap` wajib terverifikasi + batas
  1x/24 jam), `reset-boot.mjs` (memindah `data/` ke `data.sampah-<stamp>/` **saat boot**;
  `auth_state/` tidak disentuh), `jaga-boot.mjs` (penghitung boot-loop + pembatal aksi
  menggantung), `src/laju.ts` (batas laju 1 jam), `src/devtools/{status,aksi,berkas}.ts`, **9 tool
  admin** di `src/tools/devtools.ts` (`status_sistem`, `diagnosa`, `rencana_reset`, `reset_data`,
  `restart_server`, `batal_restart`, `matikan_server`, `jalan_job`, `bersihkan_berkas`) + `POST
  /dev/reset` bergerbang `AGENT_TOKEN`. Flag `DEVTOOLS_ENABLED=false`. Skema tidak berubah. Bukti:
  **1536 cek / 0 gagal / 6 dilewati**, `artifacts/2026-12-05-sesi-2-reset-devtools.md`.
- Multi-buku (Sesi E, 2026-12-05): satu nomor boleh punya beberapa buku terpisah (misalnya
  "Toko" usaha + "Pertanian" pribadi). Skema naik `user_version = 5`: tabel `usaha` dibangun ulang
  tanpa `UNIQUE(pemilik_jid)` + kolom `tipe_buku`, tabel baru `buku_aktif (jid, usaha_id)`.
  `peranBuku()` membaca `buku_aktif` dulu lalu jatuh ke buku pertama (perilaku lama), jadi semua
  tool lama tetap memakai `usaha_id` dari situ. Tool baru **`daftar_buku`** + **`pilih_buku`**
  (karyawan tidak bisa pindah buku); `atur_usaha` dapat `baru` + `tipe_buku`. Isolasi per buku
  berlaku untuk laporan, jurnal, gaji, ekspor, dan jadwal. Bukti: **66 cek baru**,
  `jalankan-semua-uji.cmd` **1239 cek lolos / 0 gagal / 6 dilewati**, migrasi diuji pada salinan
  database v3 asli tanpa kehilangan baris: `artifacts/2026-12-05-sesi-e-multibuku.md`.
- Antrean kirim + gabung pesan masuk (Sesi 3 devtools, 2026-12-05): satu jalur kirim keluar di
  `src/kirim/` (`antrean.ts` **tanpa** jeda tambahan per tujuan — `KIRIM_JEDA_MS` bawaan 0, hanya
  jalan darurat; Baileys punya jeda alaminya sendiri + gabung teks `\n\n`
  maks 4000 char + berkas tidak digabung + batas global 1/dt & 30/menit + tabel `kirim` di
  `agent.db` supaya restart tidak burst; `transport.ts` registry per awalan JID). `notifikasi.ts`
  jadi pembungkus tipis dengan API sama + `devJid()`. `whatsapp.ts` menggabung
  pesan masuk per JID (`KIRIM_GABUNG_MS` default 4 dtk, batas keras 12 dtk) dan balasan agent
  lewat antrean. Channel Telegram **sudah dihapus** (lihat butir berikut).
- **Telegram dihapus + backup lewat WhatsApp (2026-12-05)**: `src/channels/telegram.ts`,
  `src/backup/tujuan-telegram.ts`, `uji-telegram-polling.mjs`, `uji-telegram-flag.mjs` dihapus,
  bersama seluruh env `TELEGRAM_*`. Transport sekarang hanya WhatsApp; `namaTransport()` tidak
  punya cabang `tg:` lagi dan baris `tg:` lama cukup disaring `polaTujuanSiap()` (tidak membuang
  data, hanya tidak memakan jatah ambil). Jalur backup keluar: `src/backup/kirim-wa.ts` —
  setiap paket terverifikasi -> **kabar teks** ke `WA_DEV_NUMBER`; paket **ringkas hari Minggu**
  -> berkas `.abk` ke nomor dev, wajib `BACKUP_PASSPHRASE`, maks 20 MB. **Mode `lengkap`
  (memuat `auth_state/`) tidak pernah dikirim.** `BACKUP_TUJUAN` kini hanya `lokal`. Bukti:
  `jalankan-semua-uji.cmd` **1607 cek / 0 gagal / 6 dilewati** (26 berkas),
  `artifacts/2026-12-05-hapus-telegram-backup-wa.md`. Belum diuji di panel.
- **Versi klien WhatsApp (2026-12-06)**: `src/channels/versi-wa.ts` memilih versi klien
  handshake dengan urutan `fetchLatestWaWebVersion()` (langsung dari `web.whatsapp.com/sw.js`)
  -> `fetchLatestBaileysVersion()` (hanya kalau `isLatest`) -> versi bawaan + peringatan log.
  Sebabnya: `fetchLatestBaileysVersion()` membaca konstanta repo (URL-nya kini 404) dan
  nilainya `2.3000.1043857760` ditolak WhatsApp dengan **405 client_too_old** sejak
  2026-11-30, sehingga QR tidak pernah muncul. Kode 405 kini punya pesan sendiri ("jangan
  hapus auth_state"). Env darurat `WA_WEB_VERSION=2.3000.<angka>`. Cache 1 jam di memori,
  tidak ditulis ke disk. Bukti lokal: versi basi -> 405, versi live -> QR diterima;
  `uji-versi-wa.mjs` 15 cek; suite **1718 cek / 0 gagal / 6 dilewati** (30 berkas),
  `artifacts/2026-12-06-whatsapp-405-versi-klien.md`. Belum diuji di panel.
- Gambar: channel mengunduh `imageMessage` -> `attachments`. Vision **aktif secara default**;
  matikan dengan `CUSTOM_VISION=false`. Gambar yang pernah masuk di-cache (maks 20, 30 menit)
  supaya balasan atas gambar bisa membacanya ulang.
- Reply: channel membaca `contextInfo.quotedMessage` lalu menambahkan blok kutipan ke `body`.
  Tetap `kind: 'user'` (lihat `docs/DECISIONS.md`).
- Channel: `src/channels/whatsapp.ts` (baileys), transport saja + arsip masuk/keluar.
  `WA_ENABLED=false` mematikan.
- QR: kalau `WA_PAIRING_NUMBER` kosong, `qrcode-terminal` mencetak QR blok Unicode ke console;
  kalau nomor diisi, jalur kode pairing yang dipakai.
- Provider: `src/provider.ts`. Model **hanya** lewat endpoint OpenAI-compatible sendiri
  (`CUSTOM_BASE_URL` + `CUSTOM_MODEL` + `CUSTOM_API_KEY`). Tidak ada fallback ke provider
  bawaan Pi. Kalau env itu kosong, server tetap hidup dan `/healthz` tetap `ok`, tapi setiap
  pesan gagal dengan pesan yang menyebut env yang kurang.
- Build: `npx vite build` -> `dist/server.mjs`, `dist/app.mjs`, `dist/providers-*.mjs`.
  Semua import runtime hanya dependency produksi.
- Env baru: `WA_DEV_NUMBER` (wajib untuk fitur dev), `AGENT_TOKEN` (opsional, kunci route
  `/agents/*`), `WA_WEB_VERSION` (opsional, `2.3000.<angka>`; jalan darurat kalau WhatsApp
  menolak versi klien dengan kode 405), `WA_LOG_LEVEL` (default `warn`; `silent`/`error`/`warn`/
  `info`/`debug` — mengatur kerapian log Baileys lewat `src/channels/log-wa.ts`: kebisingan
  normal diringkas tiap 5 menit, galat baru tetap muncul satu baris), `JADWAL_ENABLED`, `JADWAL_UJI` (uji satu job), `MEMORI_DB` (opsional, path DB memori),
  `BUKU_ENABLED` (default false; menyalakan role pembukuan), `BUKU_DB` (opsional, path DB pembukuan),
  `BUKU_GAJI` (default false; menyalakan gaji, hanya berlaku kalau `BUKU_ENABLED` juga nyala),
  `BACKUP_ENABLED` (default false; menyalakan autobackup + tool backup dev), `BACKUP_PASSPHRASE`
  (wajib untuk paket mode `lengkap` **dan** untuk mengirim paket ringkas ke WhatsApp),
  `BACKUP_TUJUAN` (default `lokal`; tujuan luar sudah dihapus),
  `BACKUP_MEMORI_HARI` (default **2** = paket memori dibuat tiap 2 hari; 1..30, selain itu 2) +
  `BACKUP_SIMPAN_MEMORI` (default **8**, batas 2..30; retensi paket memori),
  `BACKUP_XLSX_HARI` (default **1** = salinan pembukuan `.xlsx` dikirim ke WhatsApp pemilik **sehari
  sekali**; 1..30, selain itu 1; diubah dari 2 pada 2026-12-14 atas permintaan pemilik) +
  `BACKUP_SIMPAN_XLSX` (default **8**, batas 2..30; retensi berkas
  `Pembukuan-*.xlsx` di `data/ekspor/`),
  `BACKUP_JAM_PAKET` (default **1** = dicek tiap jam; 1..23 = diperiksa tiap N jam;
  alias baru yang lebih mudah: **`BACKUP_JAM`**, dibaca lebih dulu; **kini hanya memengaruhi
  jalur `ringkas` manual**, bukan jadwal otomatis),
  `BACKUP_KIRIM_JAM` (default **24** = kirim berkas sekali sehari; 1..24; nilai tidak sah -> 24 +
  peringatan; paket tetap dibuat tiap `BACKUP_JAM_PAKET`, yang dijarangkan hanya pengiriman),
  `BACKUP_SIMPAN_RINGKAS` (default **24**, batas 3..72; retensi paket ringkas),
  `BACKUP_HANYA_JIKA_BERUBAH` (default true; paket ringkas harian hanya dibuat kalau data
  berubah), `BACKUP_PAKSA_JAM` (default 24, batas 1..168; paket tetap dibuat walau tidak ada
  perubahan), `WA_IZIN_1` + `WA_IZIN_2` (opsional; nomor yang boleh chat; ketiganya kosong
  bersama `WA_DEV_NUMBER` = bot melayani semua),
  `DEVTOOLS_ENABLED` (default false; menyalakan 9 tool devtools untuk nomor dev), `KIRIM_JEDA_MS`
  (default **0** = tanpa jeda tambahan per tujuan; Baileys sudah punya jeda alaminya dan pagar
  global 1/dt & 30/menit tetap berlaku; isi angka >0 hanya sebagai jalan darurat),
  `KIRIM_ULANG_JEDA_MS`
  (khusus uji; jeda dasar percobaan ulang setelah gagal), `KIRIM_GABUNG_MS` (default 4000; jendela
  gabung pesan masuk WhatsApp), `CUSTOM_KOMPAKSI_RESERVE` + `CUSTOM_KOMPAKSI_SIMPAN` (opsional; token
  sisa sebelum meringkas / token riwayat terbaru yang utuh; kosong = perilaku lama persis),
  `CUSTOM_KOMPAKSI_MODEL` (**tidak berlaku di Flue 3**; diabaikan, bot memberi tahu sekali saat
  boot kalau barisnya masih diisi — v3 selalu memakai model agent sendiri),
  `BUKU_SHEETS` (default false; cermin Google Sheets + 4 tool pemilik),
  `GOOGLE_SA_JSON` (isi JSON service account, boleh utuh boleh base64),
  `BUKU_SHEETS_ID` (opsional; ID spreadsheet milik pemilik — **wajib untuk service
  account biasa** karena akun robot tidak punya kuota Drive sehingga tidak bisa
  membuat berkas baru; boleh tempel URL utuh),
  `BUKU_SHEETS_FOLDER_ID` (opsional; ID folder Drive yang dibagikan ke robot, bot
  membuat spreadsheet lalu memindahkannya ke sana),
  `BUKU_SHEETS_MENIT` (default 15; `0` = hanya lewat perintah chat),
  `BUKU_SHEETS_BAGIKAN` (email pemilik yang diberi akses, pisah koma),
  `MASA_AKTIF_ENABLED` (default false; menyalakan pengingat masa aktif server),
  `MASA_AKTIF_ID` (ID project, dicocokkan dengan kolom `project_id` di sheet),
  `MASA_AKTIF_NAMA` (opsional; kosong = pakai nama panggilan bot),
  `MASA_AKTIF_SHEET_ID` (ID atau URL spreadsheet tracker),
  `MASA_AKTIF_TAB` (default `MasaAktif`),
  `MASA_AKTIF_HARI` (default `30,14,7,3,1,0`; titik pengingat dalam hari),
  `MASA_AKTIF_JAM` (default 8; jam kirim WIB, satu kali sehari),
  `MASA_AKTIF_LEWAT_HARI` (default 3; ulang tiap N hari sesudah tanggal lewat),
  `MASA_AKTIF_LEWAT_MAKS` (default 30; berhenti setelah N hari lewat),
  `MASA_AKTIF_PENERIMA` (opsional; kosong = WA_IZIN_1/WA_IZIN_2/WA_DEV_NUMBER),
  `MASA_AKTIF_KONTAK` (opsional; nomor yang disebut di pesan; kosong = WA_DEV_NUMBER).
- Kontrak API Flue yang dipakai: `docs/FLUE-CONTRACT.md`.

## Dokumen

Urutan baca untuk sesi baru:

1. `AGENTS.md` (file ini) — aturan kerja, larangan, fakta deploy.
2. `HANDOFF.md` — konteks kerja terakhir: apa yang terbukti, apa yang masih terbuka, dan cara
   memverifikasi ulang setiap klaim. **Wajib dibaca sesi planner.**
3. `docs/STATUS.md` — kondisi terakhir: apa yang sudah terbukti dan belum, langkah berikut.
4. `docs/CODE-MAP.md` — fungsi tiap file dalam bahasa manusia, dan di mana mengubah.
5. `docs/RULES.md` — aturan kerja dan keamanan.
6. `docs/DECISIONS.md` — alasan keputusan yang sudah diambil.
7. `docs/DEPLOY-PTERODACTYL.md` — kontrak upload, env, start, verifikasi.
8. `docs/DUPLIKAT-KLIEN.md` — cara duplikat seluruh workspace per klien (satu klien = satu workspace).
9. `docs/DEPLOY-GIT.md` — update tanpa zip lewat branch `deploy` (tarik hanya saat diminta).

Pelengkap:

- `docs/NEXT-SESSION.md` — prompt siap tempel untuk membuka sesi baru.
- `docs/GOOGLE-SHEETS.md` — **untuk user**: panduan dari nol (Google Cloud → API → service
  account → kunci JSON → base64 → panel), arti tiap kode galat, dan cara memulihkan dari sheet.
- `docs/TES-BACKUP-WHATSAPP.md` — **untuk user**: langkah uji backup lewat WhatsApp dari lokal
  sampai panel, lengkap dengan keluaran yang diharapkan dan cara membuka berkas `.abk`.
- `docs/PLAYBOOK.md` — cara meniru alur ini ke project lain tanpa kacau.
- `docs/STACK.md` — stack, struktur, target deploy.
- `CARA-JALANIN-FLUE (1).md` — quickstart untuk manusia.
- `artifacts/` — laporan bertanggal; bisa dibaca ulang tanpa konteks chat.

## Cara kerja dengan user

- User paham alur agent, **bukan** source. Jelaskan dengan analogi dan langkah konkret; jangan
  minta user menilai kode atau memilih implementasi teknis.
- Bedakan tegas "terbukti lokal" vs "belum diuji di server". Jangan klaim jalan di server tanpa
  log panel.
- Sebelum mengubah file: sebut dampaknya dalam 1-2 kalimat. Sebelum menambah dependency: minta
  izin, sebut ukuran dan fungsinya.
- Akhir sesi: perbarui `docs/STATUS.md` dan tulis laporan di `artifacts/` kalau ada perubahan
  besar.

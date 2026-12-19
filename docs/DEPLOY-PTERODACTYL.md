# Deploy ke Pterodactyl (egg Node.js) â€” paket & langkah

Dokumen ini manual. Agent tidak bisa upload ke panel; semua langkah di sini dilakukan user.
Kalau ada yang berbeda dengan panel, panel yang benar â€” catat selisihnya di `artifacts/`.

## Ringkasan

Server **tidak perlu menerima `node_modules`**. Egg menjalankan `npm install` sendiri tiap boot
dari `package.json` + `package-lock.json`. `dist/` dibangun di lokal, lalu di-upload.
`boot.mjs` membaca `.env` dan menyamakan `PORT` dengan `SERVER_PORT`.

Fakta panel (dikonfirmasi user):

- Image: `ghcr.io/parkervcp/yolks:nodejs_26`
- Startup: `npm install` tiap boot, lalu `/usr/local/bin/${CMD_RUN}`
- Tidak ada shell untuk build; Console panel hanya log dan stdin

## 0. Cek panel sekali

Startup command **terkunci**; jangan mencoba mengubahnya. File yang dijalankan ditentukan nilai
variabel `CMD_RUN`.

Di tab **Startup**:

1. Nilai `CMD_RUN` di panel ini **`npm start`** (dikonfirmasi 2026-12-02). Jalurnya
   `npm start` -> `node boot.mjs`; paket ini cocok tanpa perubahan.
2. Kalau suatu saat nilainya beda (mis. `node index.js`), jangan ubah startup: tambahkan file
   entry dengan nama itu di root, isinya cukup `import('./boot.mjs');`. Minta saya siapkan
   kalau perlu.
3. Docker image harus `nodejs_26` (atau Node >= 22.19).
4. Allocation/port utama panel dipakai sebagai `SERVER_PORT`. Jangan hardcode port.

## 1. Build lokal

```powershell
# dari root workspace
cmd /c sync.cmd
cd sandbox
npx vite build
```

Hasil yang harus ada:

```
dist/server.mjs
dist/app.mjs
dist/providers-*.mjs
```

Build ulang setiap kali source berubah. `dist/` yang basi adalah penyebab paling umum
"perubahan tidak muncul di server".

## 2. Paket upload

Upload ke `/home/container`:

```
package.json          start -> "node boot.mjs", main -> "boot.mjs"
package-lock.json     versi terkunci
.npmrc                ignore-scripts=true; allow-git=all (libsignal dari git)
boot.mjs              baca .env, PORT=SERVER_PORT, impor folder, import dist/server.mjs
baca-env.mjs          pembaca .env (dipakai boot.mjs; wajib ikut, kalau tidak boot gagal)
src/                  dipakai boot.mjs: src/backup/impor-folder.ts (impor folder)
dist/                 hasil vite build
```

**`src/` wajib ikut sejak 2026-12-06.** `boot.mjs` mengimpor `./src/backup/impor-folder.ts`
untuk memindahkan paket dari `data/import/`. Node di image `nodejs_26` menjalankan `.ts`
langsung (type stripping), jadi `src/` tidak perlu di-build. Tanpa `src/`, boot gagal dengan
`ERR_MODULE_NOT_FOUND` dan impor folder tidak pernah jalan. `pack-upload.ps1` sudah
menyalinnya otomatis; ini hanya berlaku kalau upload manual.

Dibuat di server, bukan di-upload:

```
.env                  isi API key + setelan WhatsApp
```

Tidak perlu di-upload (opsional, hanya untuk debug):

```
vite.config.ts        tidak dipakai server
.env.example          template, aman tapi tidak wajib
```

**Jangan pernah upload:** `node_modules/` (besar, dan binary Windows tidak jalan di Linux),
`.git/` (memicu `git pull` kalau `AUTO_UPDATE=1`), `backup/`, `auth_state/`, `.env` lokal.

Zip siap upload: `artifacts/pterodactyl-upload-2026-12-02.zip` (isinya daftar di atas tanpa
`.env`, ditambah `BACA-INI.txt`). Ukurannya ~100 KB karena **tidak** memuat `node_modules` dan
tidak memuat source framework `flue/`.

Buat ulang kapan saja dengan `pack.cmd` dari root: sync -> `vite build` -> zip. Script memakai
entry ber-pemisah `/`, jadi extract di Linux menghasilkan folder `dist/`, bukan file bernama
`dist\...`.

Framework tidak perlu ikut: app memakai `@flue/runtime` dari npm, dan paket itu diunduh saat
`npm install` di server. Folder `flue/` tetap tinggal di lokal sebagai workspace edit.

### Kenapa folder `flue/` tidak ikut

`flue/` adalah monorepo framework, bukan app. `package.json` root-nya `private`, memakai
pnpm + turbo, dan dependensinya `@flue/runtime: "workspace:*"`. Egg menjalankan `npm install`
di root; npm tidak mengenal `workspace:*`, jadi install gagal sebelum app sempat jalan. Root
juga tidak punya script `start`.

App yang di-deploy adalah `flue/apps/agent/`: proyek npm biasa dengan dependency
`@flue/runtime` **3.0.0-beta.4**. Saat `npm install`, npm mengunduh paket framework itu. Jadi
framework tetap "dibawa", tetapi sebagai paket npm, bukan source. Ini sesuai docs Flue: build
mengeksternalkan dependency, lalu `dist/` dijalankan dengan `node_modules` terpasang.

Tidak ada bagian framework yang ditulis ulang. App hanya memakai API `@flue/runtime`, dan
versinya dipin persis **3.0.0-beta.4** di `package.json` + `package-lock.json`, jadi server
memakai kode framework yang sama dengan lokal.

> **Penting saat pindah dari 2.3.1 ke 3.0.0-beta.4 di server:** `npm install` di panel akan
> **menghapus 83 paket** dan menambah 12 (Express family keluar dari `@flue/runtime`). Jangan
> unarchive zip baru di atas `node_modules` lama; biarkan `npm install` panel yang merapikan.
> `data/` dan `auth_state/` tidak tersentuh (tidak ada di zip).

## 3. Upload manual

Lewat SFTP atau file manager panel:

1. Masuk ke `/home/container`.
2. Upload `package.json`, `package-lock.json`, `.npmrc`, `boot.mjs`.
3. Upload folder `dist/` beserta isinya (jangan hanya file `.mjs`; chunk provider ikut).
4. Aktifkan "show hidden files" supaya `.npmrc` terlihat.
5. Jangan menimpa `auth_state/` kalau sudah pernah pairing.

### Kalau memakai zip

1. Upload zip ke `/home/container`, lalu **Unarchive** di folder itu.
2. Pastikan hasilnya mendarat di root: `/home/container/package.json`,
   `/home/container/boot.mjs`, `/home/container/dist/`. Kalau panel membuat subfolder
   (mis. `pterodactyl-upload-.../`), pindahkan isinya ke atas.
3. `BACA-INI.txt` boleh dihapus setelah dibaca.
4. Zip tidak berisi `.env`; `.env` tetap dibuat manual di langkah 4. Sejak 2026-12-06 zip
   **memuat `src/`** karena `boot.mjs` memakainya untuk impor folder `data/import/`.
5. Kalau pernah mengekstrak zip lama dan muncul file aneh bernama `dist\server.mjs.map`
   (backslash ikut di nama), itu zip versi lama. Hapus file-file itu; pakai zip baru.
6. Setelah extract, cek `/home/container/dist/server.mjs` ada. Kalau `dist` tidak ada atau
   malah jadi file `dist\...`, ekstraksi gagal; ulangi dengan zip baru.
7. Cek `.npmrc` ada (aktifkan hidden files). Tanpa file itu, `npm install` menjalankan script
   dependency.

## 4. Isi `.env` di server

> **Tab Startup di panel ini terkunci** (tidak bisa diedit), jadi env panel tidak
> tersedia. Konfigurasi **hanya** lewat berkas `.env` di `/home/container`. Ini bukan
> masalah: `boot.mjs` membaca `.env` setiap boot, dan zip upload tidak memuat `.env`
> sehingga update aplikasi tidak menghapus pengaturan.

### Membuat `.env` di panel

Lewat file manager:

1. Masuk `/home/container`.
2. **New File**, nama persis `.env` (titik di depan; bukan `.env.txt`).
3. Tempel isi dari salah satu template di bawah, lalu **Save**.
4. Aktifkan "show hidden files" untuk memastikan `.env` ada.
5. Restart server dari panel supaya `boot.mjs` membacanya.

Lewat SFTP: buat file teks bernama `.env` di `/home/container`, isi sama, upload. Di Windows,
matikan "hide known file extensions" atau pilih Save As -> All Files, supaya tidak tersimpan
sebagai `.env.txt`.

Format:

- Satu `KEY=VALUE` per baris.
- Komentar hanya di baris sendiri. `#` di belakang nilai ikut terbaca sebagai bagian nilai.
- Tanpa `export`, tanpa tanda kutip; kutip di sekitar nilai akan dibuang oleh `boot.mjs`.
- Env yang sudah ada di proses panel **menang** atas `.env` (`boot.mjs` memakai `??=`).

Untuk verifikasi HTTP dulu:

```dotenv
WA_ENABLED=false
CUSTOM_BASE_URL=https://api.endpointmu.com/v1
CUSTOM_API_KEY=isi_key_asli
CUSTOM_MODEL=nama-model
```

Model **hanya** lewat endpoint sendiri (OpenAI-compatible). Tidak ada jalur lain dan tidak ada
`DEEPSEEK_API_KEY`. Kalau `CUSTOM_BASE_URL` atau `CUSTOM_MODEL` kosong, server tetap start dan
`/healthz` tetap `ok`, tapi setiap pesan gagal dan console menulis:

```
[provider] CUSTOM_BASE_URL dan CUSTOM_MODEL kosong. Model tidak akan bisa menjawab ...
```

Itu disengaja: gagal-jelas lebih baik daripada diam-diam memakai provider lain yang kuncinya
mungkin sudah tidak diisi.

Syarat `CUSTOM_BASE_URL`: harus berakhiran `/v1`. `CUSTOM_MODEL` harus nama model **persis**
dari penyedia (bukan nama tampilan; pakai `CUSTOM_MODEL_NAME` untuk itu).

Tool internet (`web_search`, `web_fetch`) memakai Jina AI Reader, jadi `.env` juga perlu
`JINA_API_KEY=isi_key_jina` (ambil di https://jina.ai/reader). Tanpa key, `web_search`
mengembalikan `hasil: []` + catatan (Jina membalas 401), sedangkan `web_fetch` masih bisa jalan
lewat akses anonim dengan kuota kecil. Ini rahasia baru: jangan ikut di zip/git.

Kalau `CUSTOM_BASE_URL` + `CUSTOM_MODEL` terisi tapi `CUSTOM_API_KEY` kosong, server tetap start
dan `/healthz` tetap `ok`, tapi setiap pesan gagal dengan `No API key for provider: custom`. Ini
sudah terbukti saat uji lokal.

### Backup keluar dari server (tanpa Telegram)

Telegram sudah dihapus dari kode. Paket backup sekarang keluar lewat WhatsApp nomor dev,
dengan dua bentuk:

| Bentuk | Kapan | Isi | Syarat |
|---|---|---|---|
| Kabar teks | setiap paket terverifikasi | nama job, ukuran, "tersimpan di server" | `WA_DEV_NUMBER` diisi |
| Berkas `.abk` | paket **memori** baru (default tiap 2 hari) | `agent.db` tanpa arsip chat + ringkasan teks, maks 20 MB | `WA_DEV_NUMBER` + `BACKUP_PASSPHRASE` |
| Berkas `.xlsx` | salinan pembukuan (default tiap 2 hari) | ekspor spreadsheet cermin Google Sheets | `BUKU_SHEETS` nyala + spreadsheet sudah tersimpan |

Sejak 2026-12-13 paket otomatis memakai mode **`memori`**: hanya ingatan agent (`agent.db`
tanpa riwayat chat) + `memori-ringkasan.txt` yang bisa dibaca di HP. `pembukuan.db`
**tidak** ikut karena pembukuan sudah punya cermin Google Sheets. Sejak Flue 3, `flue.db` tidak
ada lagi — riwayat percakapan disimpan per berkas di `data/agents/` dan **tidak** ikut paket.
Paket dibuat tiap `BACKUP_MEMORI_HARI` hari (default 2) dan hanya kalau datanya berubah.

Salinan **pembukuan** tidak ikut di paket `.abk`. Pembukuan disalin terpisah: bot mengekspor
spreadsheet cermin dari Google Drive sebagai `.xlsx` lalu mengirimnya ke nomor **pemilik buku**
(`usaha.pemilik_jid`), tiap `BACKUP_XLSX_HARI` hari (default 1 = sehari sekali). Satu berkas per spreadsheet, jadi
buku yang berbagi satu spreadsheet tidak mengirim berkas kembar. Untuk memulihkan: buka `.xlsx`
itu di Google Sheets (File > Import), lalu jalankan sinkron/pulihkan seperti biasa. Bot **hanya
membaca** spreadsheet; tidak ada data yang ditulis balik ke Google.

Berkas yang dikirim hanya **mode memori/ringkas**. Mode `lengkap` memuat `auth_state/`
(kredensial sesi WhatsApp bot) dan **tidak pernah** dikirim ke chat: siapa pun yang memegang
berkas itu bisa mengambil alih akun bot. Mode `folder` juga tidak dikirim (tanpa enkripsi).

`BACKUP_PASSPHRASE` wajib kalau ingin berkas dikirim. Tanpa itu paket tetap dienkripsi, tapi
kuncinya ada di server (`data/.backup-key`) — jadi berkasnya tidak bisa dibuka lagi kalau
server hilang. Karena itu pengiriman berkas ditolak dan dev diberi tahu alasannya.

`BACKUP_TUJUAN` sekarang hanya mengenal `lokal`. Kalau masih berisi `telegram`, job tetap
jalan dan dev diberi tahu sekali bahwa tujuan itu tidak tersedia lagi.

Contoh `.env` untuk mengaktifkan:

```dotenv
BACKUP_ENABLED=true
BACKUP_PASSPHRASE=kalimat_panjang_yang_anda_ingat
WA_DEV_NUMBER=628xxxxxxxxxx
# opsional
BACKUP_MEMORI_HARI=1
BACKUP_SIMPAN_MEMORI=8
BACKUP_XLSX_HARI=1
BACKUP_SIMPAN_XLSX=8
```

Peringatan yang nyata:

- **`BACKUP_PASSPHRASE` yang hilang = paket tidak bisa dibuka.** Tidak ada pemulihan.
  Simpan passphrase di tempat lain, bukan hanya di server.
- **Backup hanya berguna kalau disimpan di luar server.** Berkas yang dikirim ke WhatsApp
  Anda adalah salinan kedua; tanpa itu, satu server hilang = semua data hilang.
- Batas 20 MB mengikuti batas dokumen WhatsApp yang sudah dipakai aplikasi ini. Paket memori
  hanya berisi `agent.db` tanpa arsip + satu berkas teks, jadi jauh di bawah batas.
Catatan:

- `boot.mjs` memakai `??=`, jadi env yang sudah ada di proses/panel **menang** atas `.env`.
- `CUSTOM_ENVIRONMENT_VARIABLES` dipisah `;` lalu di-`export`; nilai berspasi rawan pecah.
  Pakai `.env` kalau nilainya panjang.
- Jangan taruh `.env` di zip atau git.

## 5. Start

Tekan **Start** di panel. Urutan yang terjadi:

1. `npm install` â€” mengunduh sekitar 220 MB dependency dari `registry.npmjs.org` dan
   `codeload.github.com`, **bukan dari zip**. Boot pertama paling lama; `node_modules` disimpan
   di `/home/container` dan dipakai ulang, tetapi `npm install` tetap dijalankan tiap boot.
2. `/usr/local/bin/npm start` -> `node boot.mjs`.
3. `boot.mjs` membaca `.env`, menyamakan `PORT`, mengimpor `dist/server.mjs`.

Log yang benar:

```
[flue] Server listening on http://localhost:<SERVER_PORT>
```

Karena `WA_ENABLED=false`, tidak ada baris `[wa]`. Kalau proses mati tanpa log itu:

1. Cari `npm error` di log. `EALLOWGIT` = `.npmrc` belum berisi `allow-git=all`.
2. `ERR_MODULE_NOT_FOUND @flue/runtime` = `npm install` gagal. Perbaiki penyebab install, hapus
   `node_modules` parsial, lalu restart.
3. Nilai `CMD_RUN` berubah, atau image Node tidak cocok.

### Sumber daya

- Disk: `node_modules` sekitar 220 MB + `dist` di bawah 1 MB. Sisakan >= 500 MB.
- RAM: perkiraan 300-500 MB untuk Node + runtime + baileys. Kalau panel hanya 512 MB dan
  proses di-kill, naikkan alokasi.
- Jaringan: `npm install` tiap boot, panggilan model, dan (kalau aktif) WebSocket WhatsApp
  semuanya butuh koneksi keluar. `npm install` menghubungi `registry.npmjs.org` **dan**
  `codeload.github.com` (dependency `libsignal` dari `baileys` diambil sebagai tarball GitHub).

## 6. Verifikasi HTTP

Dari komputer sendiri, pakai IP:port alokasi panel:

```bash
curl http://IP:PORT/healthz
# ok

curl -X POST http://IP:PORT/agents/agent/uji-1 \
  -H "Content-Type: application/json" \
  -d '{"kind":"user","body":"halo"}'
# 202 + submissionId

curl http://IP:PORT/agents/agent/uji-1
# snapshot percakapan; jawaban muncul setelah model selesai
```

Kalau `POST` 202 tapi `GET` tidak pernah berisi jawaban, masalahnya di model/API key
(lihat log: error 401/402/timeout), bukan di transport.

## 7. Aktifkan WhatsApp (setelah HTTP terbukti)

Ada dua cara. Pilih salah satu; jangan isi `WA_PAIRING_NUMBER` kalau mau lewat QR.

### A. QR di console (tanpa `WA_PAIRING_NUMBER`)

1. `.env`:
   ```dotenv
   WA_ENABLED=true
   WA_PAIRING_NUMBER=
   ```
2. Restart dari panel.
3. Console menampilkan:
   ```
   [wa] scan QR ini: WhatsApp > Perangkat tertaut > Tautkan perangkat.
   <QR blok Unicode>
   ```
4. Di HP: WhatsApp > **Setelan/Settings** > **Perangkat tertaut/Linked devices** >
   **Tautkan perangkat/Link a device** > scan QR di layar console.
5. Tunggu log `[wa] tersambung`.

Catatan QR:

- QR dicetak `qrcode-terminal` mode `small` (blok Unicode, tanpa ANSI), lebar ~55-65 kolom.
  Cocok untuk console gelap. Kalau tema console terang, QR bisa terbalik; kalau tidak terbaca,
  pakai cara B.
- QR cepat kedaluwarsa. Kalau hilang/kedaluwarsa, restart untuk QR baru.
- Jangan perkecil jendela console sampai QR terpotong.

### B. Kode pairing (dengan `WA_PAIRING_NUMBER`)

1. `.env`:
   ```dotenv
   WA_ENABLED=true
   WA_PAIRING_NUMBER=628xxxxxxxxxx
   ```
   Nomor ini adalah **akun WhatsApp yang jadi bot**, bukan nomor pelanggan. Format angka,
   tanpa `+`/spasi.
2. Restart dari panel.
3. Console menampilkan:
   ```
   [wa] kode pairing: ABCD-EFGH (masukkan di WhatsApp > Perangkat tertaut)
   ```
4. Di HP: WhatsApp > **Setelan/Settings** > **Perangkat tertaut/Linked devices** >
   **Tautkan perangkat/Link a device** > pilih **"Link with phone number instead"** >
   masukkan kode 8 karakter.
5. Tunggu log `[wa] tersambung`, lalu kirim pesan dari nomor lain ke nomor bot.

Catatan umum:

- `qrcode-terminal` ada di `package.json` + `package-lock.json`. Upload ulang keduanya (atau zip
  baru) supaya `npm install` di server menambahkannya.
- `auth_state/` menyimpan sesi; pairing hanya sekali. Jangan hapus; backup folder itu.
- Kalau sesi logout: hapus `auth_state/` di server, restart, pairing ulang.
- `baileys` bukan library resmi. Risiko nomor diblokir WhatsApp. Uji dengan nomor sendiri.
- Pairing tidak menguji model. Pastikan API key model valid; kalau tidak, pesan masuk tapi
  jawaban gagal (`No API key for provider: ...`).

## 8. Persistence & backup

| Data | Lokasi | Hilang saat |
|---|---|---|
| `auth_state/` WhatsApp | `/home/container/auth_state` | reinstall panel, dihapus manual |
| Sesi percakapan agent | in-memory (belum ada `db.ts`) | restart proses |
| `dist/`, `package.json` | `/home/container` | reinstall panel |

Backup rutin: `auth_state/` + `package-lock.json` + `dist/` versi yang sedang jalan.
Reinstall panel menghapus semuanya.

## 9. Jebakan yang sudah dihindari

| Jebakan | Penanganan |
|---|---|
| Flue baca `PORT`, panel kasih `SERVER_PORT` | `boot.mjs` menyamakan |
| **`CMD_RUN` = `node index.js` di panel** | `index.js` (ESM, `import './boot.mjs'`) ikut di paket sejak 2026-12-19. `npm start` dan `node index.js` dua-duanya jalan. Jangan pakai `require()`: `boot.mjs` ber-top-level await -> `ERR_REQUIRE_ASYNC_MODULE`. |
| `dist/server.mjs` tidak baca `.env` | `boot.mjs` memuat `.env` sebelum import |
| Egg `npm install` tanpa `--ignore-scripts` | `.npmrc` berisi `ignore-scripts=true` |
| `AUTO_UPDATE` + folder `.git` -> `git pull` | `.git` tidak pernah di-upload |
| `node_modules` Windows di-upload ke Linux | jangan upload; biarkan egg install |
| `dist/` basi | build ulang lokal, cek timestamp file |
| QR tidak terlihat di console panel | `WA_PAIRING_NUMBER` |
| Pesan WA > batas | dipotong di batas baris, isi tidak diubah |
| `CMD_RUN` bukan `npm start` | cek tab Startup |
| Image Node < 22.19 | ganti `nodejs_26` |
| `npm install` tiap boot lambat/gagal | butuh internet; cek log install dulu |
| `npm error code EALLOWGIT` | npm 12 memblokir dependency git (`libsignal` dari `baileys`) secara default; `.npmrc` **di folder yang dijalankan `npm install`** harus berisi `allow-git=all`. Kalau `.npmrc` sudah ada tapi pesannya "have been disabled", berarti `npm install` jalan di folder lain (mis. repo root) sehingga `.npmrc` app tidak terbaca. |
| `ERR_MODULE_NOT_FOUND @flue/runtime` | `npm install` gagal; hapus `node_modules` parsial lalu restart |
| Server tidak bisa akses GitHub | `npm install` gagal di `libsignal`; buka `codeload.github.com` |
| `CUSTOM_BASE_URL` terisi, key kosong | `No API key for provider: custom`; isi key atau kosongkan base URL |

## 10. Rollback

Sebelum upload versi baru, simpan:

```
backup-rilis/
  package-lock.json
  dist/
```

Kalau versi baru gagal: upload balik dua item itu, restart. Kalau `package.json` ikut berubah,
simpan juga `package.json` lamanya.

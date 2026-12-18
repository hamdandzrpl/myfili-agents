# 2026-12-18 — Deploy lewat git (branch `deploy`), tarik saat diminta

## 1. Permintaan user

User ingin berhenti upload zip manual dan "koneksikan Pterodactyl ke GitHub biar auto ambil".
Usulannya sendiri: **branch deploy terpisah** dari proyek penuh.

## 2. Koreksi fakta yang harus disampaikan lebih dulu

**Pterodactyl tidak punya fitur "connect to GitHub".** Auto-pull di egg hanyalah satu baris
startup command:

```bash
if [[ -d .git ]] && [[ {{AUTO_UPDATE}} == "1" ]]; then git pull; fi
```

Di panel ini startup command dan tab Startup **terkunci** (dikonfirmasi 2026-12-02 dan
2026-12-12), jadi baris itu tidak bisa dipakai. Penarikan kode karena itu dilakukan oleh
`boot.mjs` milik kita.

Fakta pendukung yang diverifikasi:
- `ghcr.io/parkervcp/yolks:nodejs_26` memasang **git** (`apt -y install ... git ...`).
  Sumber: Dockerfile `parkervcp/yolks/nodejs/26`, dibaca 2026-12-18.
- Repo `hamdandzrpl/myfili-agents` **publik** (GitHub API `visibility: public`), dan klon
  tanpa kredensial berhasil dari mesin lokal. Jadi tidak perlu token di server.

## 3. Keputusan user

| Pertanyaan | Jawaban |
|---|---|
| Cara tarik update | **Tarik hanya saat saya minta** (bukan tiap boot) |
| Repo | **Publik** |

Konsekuensinya: tidak ada `GIT_UPDATE=true` yang menarik kode diam-diam. Bot tidak pernah
berubah versi tanpa diminta. Ini pilihan paling aman karena satu rilis buruk bisa mematikan
bot yang melayani klien, dan bot tidak bisa memperbaiki dirinya sendiri.

## 4. Yang dibuat

| Berkas | Isi |
|---|---|
| `buat-deploy.ps1` + `buat-deploy.cmd` | Rakit branch `deploy` dari source yang lolos uji lalu push + verifikasi remote |
| `flue/apps/agent/src/deploy/tarik.ts` | Penarik kode untuk server (dipanggil `boot.mjs`) |
| `flue/apps/agent/boot.mjs` | Memanggil `tarikUpdateAman()` **sebelum** `dist/server.mjs` diimpor |
| `flue/apps/agent/test/uji-tarik-update.mjs` | 13 cek, terdaftar di `jalankan-semua-uji.cmd` |
| `docs/DEPLOY-GIT.md` | Panduan untuk user |

### Kenapa `dist/` harus di-commit
Server tidak bisa build (tidak ada console untuk itu, dan egg hanya `npm install` + start).
Jadi hasil `vite build` dibangun **lokal** lalu ikut di-commit ke branch `deploy`.
GitHub Actions bisa menggantikan ini, tapi itu lapisan baru yang belum pernah diuji di panel
ini — tidak dipakai dulu.

### Kenapa commit dibuat lewat index sementara
`buat-deploy.ps1` memakai `git --git-dir .git --work-tree <stage> add -A` + `write-tree` +
`commit-tree`. Artinya: branch yang sedang dipakai, berkas yang belum di-commit, dan riwayat
`upgrade-flue3` **tidak tersentuh**. Tidak ada `git checkout`/`git stash` yang bisa
mengacaukan pekerjaan user. Dibuktikan dengan uji kecil sebelum skrip ditulis.

### Isi branch `deploy` (112 berkas)
9 berkas root + `baca-env.mjs` + `src/` (96) + `dist/` (6) + `BACA-DEPLOY.txt`.
Diperiksa dengan `git ls-tree`: **tidak ada** `.env`, `data/`, `auth_state/`, `logs/`,
`node_modules/`, `.git`.

## 5. Titik aman (bagian terpenting)

`git reset --hard` hanya menyentuh berkas yang **dilacak**. Karena branch `deploy` tidak
pernah memuat `data/`, `auth_state/`, `.env`, `logs/`, `node_modules/`, berkas itu **tidak
bisa** tersentuh. Modul juga **tidak memakai `git clean`**.

Kalau penarikan gagal: commit lama dipulihkan (`reset --hard <commit-lama>`) dan bot jalan
dengan versi lama. Berkas permintaan diganti nama **sebelum** mencoba, jadi boot berikutnya
tidak mengulang percobaan yang sama terus-menerus (mencegah boot lambat berulang).

## 6. Bukti

### Uji unit — `test/uji-tarik-update.mjs`, **13 lulus / 0 gagal**
Repo tiruan di folder sementara; `reset --hard` di sana tidak berbahaya.

1. tanpa `update.json` -> `tidak_diminta`, tidak ada berkas hasil ditulis
2. diminta + repo belum ada `.git` -> `ok`, `kode.txt` jadi `versi-1`, `.git` dibuat sendiri
3. `update.json` diganti nama, tidak diulang tiap boot
4. `data/agent.db`, `auth_state/sesi.json`, `.env` **utuh** sesudah `reset --hard`
5. diminta lagi tanpa commit baru -> `sudah_terbaru`
6. `origin` dirusak ke alamat lain -> **dikoreksi sendiri**, update tetap berhasil
7. ada rilis baru -> `versi-2` terpasang, data tetap utuh
8. `git fetch` gagal -> `gagal/tarik`, `dipulihkan: true`, HEAD kembali ke commit lama,
   berkas kode tetap versi lama
9. `update.json` berisi bukan-JSON tetap diproses (hanya keberadaan berkas yang dicek)

Dua kegagalan awal pada uji ini adalah **kesalahan uji**, bukan kode:
`sudah_terbaru` diharapkan pada langkah yang memang belum pernah menarik. Keduanya
diperbaiki. Satu celah nyata ikut ditemukan dan ditutup: remote `origin` tidak pernah
dikoreksi kalau sudah ada tapi menunjuk alamat lain -> sekarang `remote get-url` diperiksa
dan `set-url` dipakai bila berbeda.

### Boot nyata — jalur "diminta tapi gagal"
Sebelum branch `deploy` dibuat, `update.json` ditaruh di `sandbox/data/ctl/` lalu boot:
- `/healthz` **200** (bot tetap hidup — ini yang penting)
- log: `[update] GAGAL (gagal/tarik): ... couldn't find remote ref deploy`
- `update.json` hilang, diganti `update.diproses-1797603322887.json`
- `data/ctl/update-hasil.json` berisi `{"kode":"gagal","tahap":"tarik",...}`
- boot tanpa `update.json` -> **tidak ada baris `[update]` sama sekali** (tidak ada kerja
  sia-sia di setiap boot)

### End-to-end dari GitHub sungguhan
Folder tiruan berisi `data/agent.db`, `auth_state/sesi.json`, `.env` (persis situasi server),
lalu:
1. `git init` + `fetch` + `reset --hard FETCH_HEAD` -> 112 berkas masuk, `boot.mjs`,
   `src/deploy/tarik.ts`, `dist/server.mjs` ada; **`data/`, `auth_state/`, `.env` utuh**
2. boot dengan `update.json` -> `[update] sudah versi terbaru (feb0616)`; `/healthz` 200
3. rilis kedua dipush (`feb0616` -> `40bb61f`), boot lagi ->
   `[update] kode diperbarui: feb0616 -> 40bb61f (branch deploy)`, HEAD di folder itu
   berubah ke `40bb61f`, `/healthz` 200, `data/agent.db` dan `.env` **utuh**

### Bukti lain
- Suite penuh: **3228 LULUS / 0 GAGAL / 73 berkas** (naik 13 cek, 1 berkas)
- `npx vite build` sukses (`dist/server.mjs` 4,64 kB)
- Branch `deploy` di remote = `40bb61f`, induk tersambung (`feb0616`), jadi riwayatnya
  menyambung dan `git revert` mungkin kalau satu rilis jelek

## 7. Bug yang ditemukan saat mengerjakan ini

| Bug | Akibat kalau lolos | Perbaikan |
|---|---|---|
| `buat-deploy.ps1` menghentikan skrip saat `git push` sukses | Rilis terlihat gagal padahal berhasil; user mengulang terus dan bingung. Git menulis progres ke stderr, dan `$ErrorActionPreference='Stop'` menganggap stderr sebagai galat fatal | push lewat `cmd /c` + periksa `$LASTEXITCODE`, lalu **verifikasi `git ls-remote` menunjuk commit itu** |
| `origin` tidak pernah dikoreksi | Repo dipindah / remote salah -> `fetch` gagal terus tanpa sebab jelas | `remote get-url` diperiksa, `set-url` bila berbeda |

Bug pertama terbukti nyata: push pertama dilaporkan selesai padahal remote masih
`feb0616`. Tanpa verifikasi `ls-remote`, user akan mengira rilis terkirim padahal tidak.

## 8. Yang BELUM terbukti

- **Tidak ada satu pun yang diuji di panel Pterodactyl.** Belum ada server yang benar-benar
  membuat `data/ctl/update.json` lewat File Manager lalu restart.
- `git` di image panel belum dipanggil sungguhan dari dalam container (yang terbukti hanya
  isi Dockerfile-nya).
- Pemasangan pertama **tetap manual sekali** (upload zip). Tidak bisa dihindari: server harus
  sudah punya `boot.mjs` berisi logika ini sebelum bisa menarik apa pun.
- Kalau rilis mengubah `boot.mjs`, perlu restart dua kali (pesannya sudah dicetak).
- Belum ada pembatas 1x/24 jam seperti `reset_data`.

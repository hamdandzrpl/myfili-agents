# PANDUAN DEPLOY LEWAT GIT (branch `deploy`)

Cara mengirim versi baru ke panel **tanpa upload zip berulang**. Setelah pemasangan
pertama, update cukup dua langkah: minta update, restart.

Status: **terbukti lokal** (2026-12-18). **Belum diuji di panel Pterodactyl.**
Rincian bukti: `artifacts/2026-12-18-deploy-git.md`. **Dipakai sebagai cara kirim update biasa.**

---

## 1. Kenapa ada branch terpisah

`main` / `upgrade-flue3` itu **bengkel**: source, 73 berkas uji, dokumen. Server tidak
butuh bengkel. Server hanya butuh **kotak kiriman yang sudah dirakit**:

```
package.json  package-lock.json  .npmrc
boot.mjs  baca-env.mjs  catat-log.mjs
pulihkan-boot.mjs  jaga-boot.mjs  reset-boot.mjs
src/    (dipakai boot.mjs saat start)
dist/   (hasil vite build, dibangun di LOKAL)
```

Branch `deploy` berisi **persis** itu (112 berkas). Tidak ada test, tidak ada dokumen,
tidak ada `.env`, `data/`, `auth_state/`, `logs/`, `node_modules/`.

**Jangan pernah mengedit branch `deploy` langsung** — isinya dibangun ulang setiap rilis,
jadi edit di sana akan hilang.

## 2. Yang TIDAK bisa dilakukan panel (jangan dicari tombolnya)

Pterodactyl **tidak punya fitur "connect to GitHub"**. Di egg, auto-pull hanyalah satu
baris di startup command:

```bash
if [[ -d .git ]] && [[ {{AUTO_UPDATE}} == "1" ]]; then git pull; fi
```

Startup command dan tab Startup di panel ini **terkunci** (dikonfirmasi 2026-12-02 dan
2026-12-12). Karena itu penarikan kode dilakukan oleh **`boot.mjs` milik kita**, yang
memang dijalankan panel.

Kabar baik: image `yolks:nodejs_26` **sudah memasang `git`**
(`apt install ... git ...` di Dockerfile-nya), jadi tidak perlu memasang apa pun.

## 3. Pemasangan PERTAMA (sekali saja, tetap manual)

Server harus sudah punya `boot.mjs` yang memuat logika penarik-kode **sebelum** bisa
menarik apa pun. Ini tidak bisa dihindari.

1. Dari root workspace: `cmd /c pack.cmd` (atau pakai zip yang sudah ada di `artifacts/`).
2. Upload zip itu lewat File Manager panel, **unarchive di `/home/container` (timpa)**.
   Aman: zip tidak memuat `.env`, `data/`, `auth_state/`.
3. Pastikan `/home/container/.env` masih ada dan berisi API key Anda.
4. Start server, cek `/healthz` -> `ok`.

Sesudah langkah ini, server sudah bisa menarik update sendiri.

## 4. Rilis versi baru (dua langkah)

Di komputer Anda:

```cmd
cd "C:\Users\ACER\Downloads\agent project"
cmd /c buat-deploy.cmd
```

Skrip itu: sync -> `vite build` -> cek lock -> rakit 112 berkas -> commit -> push ke
`origin/deploy` -> **verifikasi commit benar-benar ada di remote**. Kalau ada yang gagal,
skrip berhenti dengan pesan jelas (tidak diam-diam).

Di panel:

1. File Manager -> masuk `data/ctl/` (buat foldernya kalau belum ada).
2. Buat berkas **`update.json`**, isinya bebas: `{}`
3. Restart server dari panel (tombol Restart, bukan Reinstall).

Saat boot, bot akan:

- mengganti nama `update.json` -> `update.diproses-<angka>.json` (supaya tidak diulang tiap boot)
- `git fetch` branch `deploy` lalu `git reset --hard`
- menulis hasilnya ke `data/ctl/update-hasil.json`
- **melanjutkan boot memakai kode baru** (tidak perlu restart dua kali)

Log yang muncul di console:

```
[update] kode diperbarui: feb0616 -> 40bb61f (branch deploy)
[update] boot lanjut memakai kode baru; boot.mjs sendiri baru berlaku pada restart berikutnya
```

Kalau sudah versi terbaru:

```
[update] sudah versi terbaru (40bb61f); tidak ada yang diubah
```

## 5. Yang PASTI aman (sudah diuji)

`git reset --hard` hanya menyentuh berkas yang **dilacak** git. Karena branch `deploy`
tidak pernah memuat `data/`, `auth_state/`, `.env`, `logs/`, `node_modules/`, berkas-berkas
itu **tidak bisa** tersentuh. Skrip juga **tidak** memakai `git clean`.

Diuji pada folder yang sudah berisi `data/agent.db`, `auth_state/sesi.json`, dan `.env`
lalu ditarik dari GitHub sungguhan: ketiganya utuh, kode ikut berubah, `/healthz` 200.

Kalau `git fetch` gagal (internet putus, branch hilang), kode **dikembalikan** ke commit
sebelumnya dan bot tetap jalan dengan versi lama. Tidak ada keadaan setengah jadi.

## 6. Kalau ada yang salah

| Gejala di log | Artinya | Tindakan |
|---|---|---|
| `[update] GAGAL (git_tidak_ada)` | image server tidak punya git | pakai `yolks:nodejs_26`, atau upload zip manual |
| `[update] GAGAL (gagal/tarik)` + `couldn't find remote ref deploy` | branch `deploy` belum pernah dipush | jalankan `buat-deploy.cmd` |
| `[update] GAGAL (gagal/tarik)` + `Could not resolve host` | server tidak bisa akses internet/GitHub | cek jaringan panel |
| `[update] GAGAL ... dipulihkan: true` | tarik gagal, kode lama dipakai | baca `pesan` di `data/ctl/update-hasil.json` |
| tidak ada baris `[update]` sama sekali | tidak ada `data/ctl/update.json` | buat berkasnya, restart lagi |

Hasil lengkap setiap percobaan selalu ada di **`data/ctl/update-hasil.json`** — bisa diunduh
lewat File Manager kalau console tidak terlihat.

## 7. Kembali ke cara lama (upload zip)

Tidak ada yang dikunci. `cmd /c pack.cmd` + upload seperti biasa tetap jalan penuh.
Branch `deploy` hanya cara tambahan; kalau server punya `.git`, zip tetap bisa ditimpa
(tapi jangan kirim `.git/` ke server dari sisi lokal).

Sejak 2026-12-19: **zip tidak lagi dipakai untuk deploy biasa**. Rilis = `buat-deploy.cmd`
lalu minta tarik di panel. Zip hanya cadangan kalau penarik git gagal (mis. git tidak ada).

## 8. Batasan yang perlu diketahui

- **Repo harus publik.** Repo ini publik, jadi tidak ada token yang disimpan di server.
  Kalau nanti dijadikan privat, mekanisme ini butuh token (belum dibuat).
- **`boot.mjs` baru berlaku pada restart berikutnya.** Kode app (`src/`, `dist/`) langsung
  berlaku, tetapi `boot.mjs` sudah telanjur dimuat. Kalau rilis mengubah `boot.mjs`,
  restart dua kali. Pesan ini selalu dicetak supaya tidak jadi misteri.
- **`node_modules` tidak ikut ditarik.** Kalau rilis mengubah `package.json`, jalankan
  `npm install` di server (atau restart, karena egg menjalankan `npm install` tiap boot).
- **Belum ada pembatas otomatis 1x/24 jam** seperti `reset_data`. Bisa ditambahkan kalau
  diperlukan.
- **Belum diuji di panel.** Semua bukti di atas dari lokal + repo tiruan + clone GitHub
  sungguhan di folder kosong. Jangan klaim berhasil di panel sebelum ada log panel.

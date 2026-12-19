# 2026-12-19 — `upgrade-flue3` di-merge ke `main`

Perintah user: "udah bgs, merge aja lah". Merge dilakukan di sesi ini, bukan menunggu uji panel.

## Apa yang terjadi

`main` sebelum merge = `dffb5f3` (v2.3.1, Flue 2). `upgrade-flue3` = `db78698` (Flue 3
`3.0.0-beta.4`), 6 commit di depan `main`, dan **0 commit di belakang** `main`.

Hasil: **fast-forward, tanpa konflik.** `git merge-tree --write-tree main upgrade-flue3` keluar
bersih (exit 0) sebelum merge dijalankan, jadi ini diperiksa dulu, bukan diasumsikan.

```
main  dffb5f3  (v2.3.1, Flue 2)
  └── db78698  (Flue 3)  <-- sekarang main
      5636695 Tahap A upgrade Flue 3
      0857d1f Upgrade Flue 3 (3.0.0-beta.4)
      78badc6 Deploy lewat git: branch deploy + penarik update
      7fababe Panel berhenti saat boot: tambah index.js
      6474749 docs: checklist uji panel Flue 3
      db78698 Gambar besar dikecilkan otomatis
```

Rincian: **120 berkas**, +5.862 / −3.674 baris.

## Verifikasi sesudah merge (dari `main`, bukan dari branch)

| Yang diperiksa | Hasil |
|---|---|
| `git rev-parse main` == `git rev-parse upgrade-flue3` | **sama** |
| `@flue/runtime` di `main` | `3.0.0-beta.4` |
| `flue/apps/agent/index.js` ada | **ya** |
| `flue/apps/agent/src/channels/gambar.ts` ada | **ya** |
| `flue/apps/agent/.npmrc` ada | **ya** |
| `npx vite build` | sukses, `dist/` benar-benar ditulis ulang (dicek jam berkas) |
| Suite penuh `test/jalankan-semua-uji.cmd` | **3256 LULUS / 0 GAGAL / 74 berkas** (exit 0) |
| Boot nyata `node index.js` | `/healthz` **200 ok**, tanpa galat |

## Yang HILANG karena merge ini (penting)

Sebelum merge, `main` = v2.3.1 adalah "jalan pulang" yang **sudah terbukti jalan di panel**.
Sekarang `main` berisi Flue 3 yang **belum pernah sekali pun berhasil boot di panel**.

Jalan pulang yang tersisa:

1. `git switch --detach dffb5f3` lalu `git switch -c` dari situ (commit induk merge), atau
2. zip Flue 2 lama di `artifacts/` (mis. `pterodactyl-upload-2026-12-15.zip`).

Keduanya ada, tetapi **tidak lagi semudah `git switch main`**. Ini dicatat di `AGENTS.md`,
`docs/STATUS.md`, `docs/RULES.md`, `docs/NEXT-SESSION.md`, `README.md`, dan `HANDOFF.md` bagian 0.

## Yang belum terbukti (jangan diklaim)

- **Flue 3 belum pernah boot di panel.** `EALLOWGIT` (`.npmrc` tidak terbaca di server) belum
  terpecahkan. Zip `artifacts/pterodactyl-upload-2026-12-19.zip` (117 entry) belum di-upload.
- Kompresi gambar belum diuji dengan foto HP sungguhan lewat WhatsApp.
- Checklist uji panel: `docs/UJI-PANEL-FLUE3.md` (9 kelompok).

## Catatan proses

Saat memperbarui dokumen status, tiga edit sempat menghasilkan baris menggantung
(`AGENTS.md` langkah 8, `docs/NEXT-SESSION.md` blok STATUS BRANCH). Ketiganya sudah diperbaiki
dan diperiksa ulang dengan `Select-String` sampai tidak ada sisa penyebutan aturan lama.

## Berikutnya

1. Upload `artifacts/pterodactyl-upload-2026-12-19.zip` ke panel, restart.
2. Kalau `EALLOWGIT` masih muncul: periksa File Manager `/home/container` (ada `boot.mjs`? ada
   folder `flue/`? isi `.npmrc`?) — lihat `artifacts/2026-12-19-panel-boot-error.md`.
3. Kalau hidup: jalankan `docs/UJI-PANEL-FLUE3.md` berurutan.
4. Rencana user: **pindah provider** (`CUSTOM_BASE_URL` / `CUSTOM_MODEL` / `CUSTOM_API_KEY` di
   `.env`). Tidak perlu ubah kode. Kalau model baru tidak bisa gambar, set `CUSTOM_VISION=false`.

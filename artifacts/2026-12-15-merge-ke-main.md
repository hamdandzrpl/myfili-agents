# Merge `batas-expired` -> `main` + status branch BEBAS (2026-12-15)

## Yang dikerjakan

1. Cek kelayakan merge.
2. Merge `batas-expired` ke `main` (fast-forward).
3. Push `main` ke origin.
4. Ubah status branch di semua dokumen dari **BEKU** menjadi **BEBAS**.

## 1. Bukti sebelum merge

```
$ git rev-parse --short origin/main
40be5db
$ git merge-base --is-ancestor origin/main batas-expired
YA - main adalah leluhur batas-expired, merge akan fast-forward tanpa konflik
```

`main` tertinggal **18 commit** dari `batas-expired`. Working tree bersih; hanya ada satu
berkas untracked milik user (`fortesting.txt`) yang tidak ikut merge.

Uji sebelum merge (di `sandbox/`, commit yang akan di-merge):

| Pemeriksaan | Hasil |
|---|---|
| `cmd /c sync.cmd` | `synced apps/agent -> sandbox` |
| `npx vite build` | `✓ built in 592ms` |
| `test\jalankan-semua-uji.cmd` | exit code **0** |

## 2. Merge (fast-forward, tanpa konflik)

```
$ git switch main          -> Switched to branch 'main'
$ git merge batas-expired  -> Fast-forward, create mode ... (18 commit)
$ git log --oneline -1
f0353a3 fix(sheets): sinkron manual menyinkronkan semua buku, bukan hanya buku aktif
$ git push origin main
   40be5db..f0353a3  main -> main
```

Tidak ada konflik karena `origin/main` adalah leluhur `batas-expired`, jadi git hanya
memajukan penunjuk `main`. Tidak ada commit `main` yang tertimpa.

## 3. Dokumen status branch yang diubah

Aturan di `AGENTS.md` mewajibkan teks STATUS BRANCH diubah setelah merge. Saya cari semua
tempat yang menyebut "BEKU"/"terkunci" dan menemukan **lebih banyak** dari 5 dokumen yang
disebut aturan:

| Berkas | Yang diubah |
|---|---|
| `AGENTS.md` | Blok STATUS BRANCH + 3 butir aturan git |
| `HANDOFF.md` | Blok ATURAN GIT, baris `Branch kerja` bagian 0, baris tabel kondisi, baris `HEAD`/`Remote`/`Working tree`, catatan sesi merge baru |
| `docs/STATUS.md` | Blok STATUS BRANCH, tanggal "terakhir diperbarui", butir Ringkas merge baru |
| `docs/RULES.md` | Bagian 0 (blok + butir aturan), bagian 9 Batasan |
| `docs/NEXT-SESSION.md` | Blok STATUS BRANCH, butir larangan |
| `README.md` | Larangan singkat (**tidak disebut di `AGENTS.md`**, tapi bertentangan kalau dibiarkan) |

Verifikasi tidak ada sisa teks lama:

```
$ grep -E "BEKU DI|main. terkunci|main terkunci|JANGAN ke .main" *.md docs/*.md
No matches found
```

Commit: `8ff9c81 docs: status branch BEBAS sesudah batas-expired di-merge ke main`
(6 berkas, +68 / −64).

## 4. Yang TIDAK berubah

- Kode aplikasi: **nol** perubahan di `flue/apps/agent/src/`. Sesi ini hanya merge + dokumen.
- Skema DB: tidak berubah.
- Env: tidak ada kunci baru.
- Branch `batas-expired` (`f0353a3`) dan `env-sheet-cadangan` (`3c589be`) tetap ada sebagai
  riwayat; tidak dihapus.
- `.env`, `data/`, `auth_state/`, `node_modules/` tidak tersentuh.

## 5. Belum terbukti

- **Tidak ada yang diuji di panel.** Semua bukti di atas lokal.
- Zip upload yang cocok dengan commit ini: `artifacts/pterodactyl-upload-2026-12-15.zip`
  (1.087,9 KB, 113 entry). Sudah diperiksa memuat `src/tools/sheets.ts` versi baru
  (`daftarBukuMilik(jid).filter`).
- `sisatest.txt` (5859 byte) ada di repo sejak commit `fdc4def` — berkas panduan uji manual
  milik user, bukan dibuat sesi ini, dan sengaja tidak dihapus.

## 6. Langkah berikut

1. Upload `artifacts/pterodactyl-upload-2026-12-15.zip` ke panel (unarchive/timpa), restart.
2. Cek `/healthz` di panel.
3. Minta bot "sinkron sekarang" satu kali, lalu teruskan balasannya apa adanya — sekarang
   balasan itu menyebut tiap buku + kode galat kalau ada yang gagal.
4. Kalau sinkron manual terbukti jalan di panel, baru anggap perbaikan `f0353a3` tuntas.

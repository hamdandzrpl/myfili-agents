# 2026-12-11 (keempat) — Paket zip untuk dicoba

Permintaan user: "buatkan saya zip buat cobain".

## Hasil

`artifacts/pterodactyl-upload-2026-12-11.zip` — **860 KB, 92 entry**, dibuat lewat `cmd /c pack.cmd`
dari root workspace (exit code 0).

Isi penting:

- `dist/` (6 berkas, hasil `npx vite build` terbaru) — termasuk `server.mjs`, `app.mjs`,
  `providers-*.mjs`.
- `src/` lengkap, termasuk berkas baru sesi ini: `src/agents/format-wa.ts`,
  `src/channels/log-wa.ts`, dan `src/buku/akun.ts` yang sudah berisi alias pertanian.
- `boot.mjs`, `catat-log.mjs`, `pulihkan-boot.mjs`, `jaga-boot.mjs`, `reset-boot.mjs`,
  `package.json`, `package-lock.json`, `.npmrc`.
- `.env.example` + `ENV-CONTOH.txt` (isi sama, sumber tunggal `flue/apps/agent/.env.example`).
- `BACA-INI.txt` (petunjuk upload, env, pairing, log) dan `logs/BACA-INI.txt`.

Path entry memakai `/` (bukan `\`), jadi aman di-extract di Linux panel. Verifikasi bawaan
`pack-upload.ps1` lolos: tidak ada entry ber-backslash, `dist/` berbentuk folder.

## Perubahan kecil yang ikut

Istilah "bot" diganti "agent" di tiga tempat, karena user menegaskan ini **AI agent**, bukan bot
dengan logika sendiri:

| Berkas | Sebelum | Sesudah |
|---|---|---|
| `pack-upload.ps1` (`BACA-INI.txt`) | "bukan nomor bot", "bot bisa membaca gambar", "bot tidak diam", "bot melayani semua nomor" | "nomor WhatsApp agent", "agent bisa membaca gambar", "agent menjawab", "agent melayani" |
| `src/izin.ts` | `[izin] ... bot melayani semua nomor` | `[izin] ... agent melayani semua nomor` |
| `src/notifikasi.ts` | `[fitur] ... bot melayani SEMUA nomor` | `[fitur] ... agent melayani SEMUA nomor` |

Hanya teks log/petunjuk. Tidak ada perubahan perilaku, skema, atau dependency.

## Bukti

- `cmd /c pack.cmd` → exit **0**, `[pack] OK: ... 860.1 KB, 92 entry, dist/ 6 file`.
- Setelah perubahan istilah: `cmd /c sync.cmd`, `npx vite build` sukses.
- `node test/uji-izin-chat.mjs` → SEMUA LULUS; `node test/uji-kategori-usaha.mjs` → 40/0.
- Suite penuh → **2393 LULUS / 0 GAGAL / 7 DILEWATI**.
- Boot nyata dari `sandbox/` (`WA_ENABLED=false`, `BUKU_ENABLED=true`): `/healthz` → **ok**,
  stderr menampilkan `agent melayani SEMUA nomor`.
- `POST /agents/agent/uji-zip` → **202** dengan `submissionId` (agent terdaftar dan menerima pesan).

## Catatan jujur

- Peringatan vite `[MODULE_LEVEL_DIRECTIVE] ... "use agent" ... may not be preserved` **muncul
  sejak sebelum sesi ini** dan tidak berbahaya: agent tetap terdaftar (dibuktikan dengan POST 202
  dan `/healthz`).
- Zip ini **belum diuji di panel**. Semua bukti dari `sandbox/` lokal.
- Saat mencoba: jangan upload `.env`, `auth_state/`, `data/`, atau `node_modules/`. Isi `.env` di
  panel setelah unarchive.
# 2026-12-02 — Rename app: "pembukuan" -> "agent"

## Permintaan

App ini bukan aplikasi pembukuan; jadikan **agent biasa**. Ganti nama "pembukuan".

## Keputusan nama

Dipilih user: nama **`agent`**, dan route **tetap** `/agents/agent`.

| Sebelum | Sesudah |
|---|---|
| `flue/apps/pembukuan/` | `flue/apps/agent/` |
| paket `pembukuan-flue` | `agent-flue` |
| `src/agents/pembukuan.ts` | `src/agents/agent.ts` |
| `buku.json` (data pembukuan) | dihapus |
| route `/agents/agent` | **tidak berubah** |

Route sengaja tidak diubah: `MOUNT` di channel WhatsApp, `BACA-INI.txt` di paket upload, dan
semua uji lokal memakai `/agents/agent`. Mengubahnya hanya menambah titik gagal tanpa manfaat.

## Yang diubah

- Folder & file dipindah dengan `git mv` supaya riwayat git tidak hilang.
- `src/server.ts`: import `./agents/agent.ts`.
- `package.json` + `package-lock.json`: nama paket `agent-flue`.
- `sync.cmd`, `pack-upload.ps1`: menunjuk `flue\apps\agent`.
- `buku.json` dihapus — **tidak direferensikan kode mana pun** (dicek dengan grep sebelum hapus).
- Dokumentasi (`AGENTS.md`, `docs/*`, `CARA-JALANIN-FLUE`) diperbarui. Laporan di `artifacts/`
  yang lama sengaja **tidak** diubah: itu catatan historis, bukan dokumentasi aktif.

## Jebakan yang ditemui (penting untuk sesi berikutnya)

Rename pertama membuat `vite build` gagal dengan error yang **menyesatkan**:

```
[PARSE_ERROR] '0'-prefixed octal literals ... node_modules/qrcode-terminal/lib/main.js
[UNLOADABLE_DEPENDENCY] sharp-win32-x64 ... stream did not contain valid UTF-8
```

Penyebab sebenarnya: `Set-Content -Encoding utf8` di PowerShell 5 menulis **BOM** ke
`package.json`, `package-lock.json`, dan `src/server.ts`. BOM itulah yang merusak parsing.

Perbaikan: tulis UTF-8 tanpa BOM.

```powershell
[System.IO.File]::WriteAllText($path, $teks, (New-Object System.Text.UTF8Encoding($false)))
```

Sudah dicek ulang: tidak ada BOM di file app mana pun.

## Bukti uji setelah rename (lokal)

| Uji | Hasil |
|---|---|
| `vite build` dari `dist/` kosong | sukses, 6 file `dist/` |
| `GET /healthz` | `ok` |
| `POST /agents/agent/final-1` | `202` |
| Alur tool | `web_search` -> `web_fetch`, settlement `completed` |
| Jalur gambar (`CUSTOM_VISION=true`) | 1 gambar diterima model, 0 placeholder |
| `pack.cmd` | 11 entry, `dist/` folder, exit 0 |

## Yang belum terbukti

Belum diuji di server panel. Rename tidak mengubah kontrak deploy (`npm start` -> `node boot.mjs`,
`dist/` tetap dibangun lokal), tapi upload tetap harus diverifikasi di panel seperti biasa.

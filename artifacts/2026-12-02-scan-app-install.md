# Scan instalasi app `sandbox/` — 2026-12-02

## Yang dipasang
`npm install --ignore-scripts` di `sandbox/` (project `pembukuan-flue`):

| Paket | Versi | Keterangan |
|---|---|---|
| `@flue/runtime` | 2.3.1 | pin persis, tarball signed, maintainer `fredkschott` + `matthewp`, repo `withastro/flue` |
| `@flue/cli` | 2.3.1 | bin `flue` → `bin/flue.mjs` |
| `baileys` | 6.7.24 | WhatsApp unofficial, rilis 2026-07-29 |

Hasil: **356 paket, 217,5 MB**, 0 kode pihak ketiga dieksekusi saat install.

## Script install yang dilewati (dan isinya)
| Paket | Script | Isi | Verdict |
|---|---|---|---|
| `baileys@6.7.24` | preinstall | `engine-requirements.js` — cek `process.versions.node` ≥ 20, exit kalau kurang | aman, tidak perlu dijalankan |
| `core-js-pure@3.51.0` | postinstall | banner donasi | aman, tidak perlu |
| `esbuild@0.28.2` | postinstall | `install.js` — fallback download binary | tidak perlu: `@esbuild/win32-x64` sudah ada |
| `protobufjs@7.6.6` | postinstall | tulis file catatan | tidak perlu |

Verifikasi setelah install tanpa script:
- `require('esbuild').version` → `0.28.2` (binary platform terpasang, esbuild berfungsi)
- `node node_modules/@flue/cli/bin/flue.mjs --version` → `2.3.1`

Kesimpulan: **tidak ada script install yang perlu diaktifkan.**

## `npm audit` (tree app, bukan monorepo)
7 advisory: 0 critical, 4 high, 3 moderate.

Semua rantainya bermuara ke `@modelcontextprotocol/*` yang di-pin oleh `@flue/runtime`:
`@modelcontextprotocol/client@2.0.0`, `sdk@1.31.0`, `server`, plus paket `agents`
yang ikut lewat chain itu. Isu: DoS lewat body request besar, batas batch JSON-RPC,
token OAuth lintas-service, dan SSRF pada transport HTTP.

Relevansi untuk agent pembukuan: **tidak tercapai** selama tidak memasang MCP server.
Kalau nanti mau pakai MCP, batasi dulu ukuran body + jalankan hanya di localhost.

Pembanding: install monorepo sebelumnya menghasilkan 164 advisory (7 critical) karena
ikut membangun `apps/www` (astro, sharp, svgo) dan `apps/docs`.

## Scan pola kredensial
7 file cocok pola `.ssh` / `credentials.json` / cookie browser. Semua diperiksa, semuanya wajar:
`pi-ai/env-api-keys.js` (baca env API key — memang tugasnya), `pi-ai/providers/google-vertex.js`
dan `google-auth-library/*` (baca `GOOGLE_APPLICATION_CREDENTIALS`), `@flue/vite` (teks blueprint
yang menyebut `.ssh`/`credentials.json` sebagai contoh jangan-commit), `agents/chat/react.js`
(frasa "local state"), `baileys/lib/Utils/process-message.js` (isi pesan WhatsApp).
Tidak ada pembacaan diam-diam ke `~/.ssh`, `wallet.dat`, atau cookie browser.

## Host outbound di `baileys`
`web.whatsapp.com`, `mmg.whatsapp.net`, `www.whatsapp.com` + link referensi (github,
wikipedia, stackoverflow). Sesuai fungsi.

## Risiko yang tetap ada
1. `baileys` = library WhatsApp **tidak resmi**. Risiko utama bukan malware, tapi
   nomor di-ban oleh WhatsApp dan pelanggaran ToS. Test pakai nomor sendiri.
2. Versi `6.7.24` sengaja dipilih, bukan `7.0.0` yang rilis 2026-12-01 12:49 (belum 24 jam).
3. Isi `node_modules/@flue/` diperlakukan black box; jangan dipatch manual.
4. `npm` tidak punya gate `minimumReleaseAge` seperti pnpm. Versi dependency di-pin persis
   di `package.json` supaya tidak bergeser diam-diam.

## Antivirus (Windows Defender)
- Status: antivirus aktif, realtime protection aktif, signature `1.463.558.0` (umur 0 hari).
- Custom scan seluruh `C:\Users\ACER\Downloads\agent project` (961 file `flue/` + 380 paket `sandbox/`): **0 deteksi** (`Get-MpThreatDetection` kosong untuk path ini).
- Riwayat deteksi mesin ini: 19 entri, semuanya dari `E:\` (installer driver/Arduino, 2026-11-19). Tidak terkait project ini.
- Karena realtime protection menyala selama proses download, setiap file yang ditulis ke disk sudah difilter saat itu juga.

## DeepSeek sudah didukung
`@earendil-works/pi-ai` mendaftarkan provider `deepseek` dengan env `DEEPSEEK_API_KEY`,
base URL `https://api.deepseek.com`, model `deepseek-flash` (V4.1 Flash) dan
`deepseek-v4-pro`. Jadi `DEEPSEEK_API_KEY` di `.env` langsung terpakai.

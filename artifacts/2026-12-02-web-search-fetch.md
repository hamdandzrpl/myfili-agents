# 2026-12-02 — Pemasangan web search + web fetch (gratis, tanpa API key)

## Permintaan user

Pasang web search, atau kalau tidak bisa pakai fetch, asalkan **gratis** dan **terpasang
dengan benar** serta **support hosting Pterodactyl**.

## Yang dipasang

Dua tool baru untuk agent `agent`:

| Tool | Fungsi | Backend |
|---|---|---|
| `web_search` | Mencari di internet, mengembalikan judul + URL + cuplikan | DuckDuckGo HTML, DuckDuckGo Lite, ulangan DDG, lalu Bing |
| `web_fetch` | Membuka satu URL dan mengubah HTML jadi teks | `fetch` bawaan Node |

File:

- `flue/apps/pembukuan/src/tools/http.ts` — user-agent, batas waktu, decode entitas, HTML->teks,
  jeda antar permintaan.
- `flue/apps/pembukuan/src/tools/search.ts` — `web_search` + parser tiga backend.
- `flue/apps/pembukuan/src/tools/fetch.ts` — `web_fetch`.
- `flue/apps/pembukuan/src/agents/pembukuan.ts` — `useTool(...)` + instruksi kapan memakai tool.
- `flue/apps/pembukuan/test/stub-openai.mjs` — stub model diperbarui (dulu memanggil
  `catat_transaksi` yang tidak ada).

## Kenapa tanpa API key

API pencarian resmi (Brave, Serper, Tavily, Google CSE) semuanya butuh key dan kuota. Library
scraping menambah dependency yang harus lolos `npm install` setiap boot panel. `fetch` sudah
ada di Node 22+, jadi tidak ada dependency baru sama sekali.

## Hasil uji backend (diukur, bukan asumsi)

Diuji dengan `fetch` Node dari mesin lokal, 2026-12-02:

| Backend | Hasil |
|---|---|
| DuckDuckGo HTML | 200, 8-11 hasil, relevan. Membalas **202** kalau dipanggil < ~4 detik |
| DuckDuckGo Lite | 200, hasil relevan, blokir lebih cepat dari versi HTML |
| Bing | 200 stabil, tapi hasil sering meleset (kueri "resep rendang" -> hasil YouTube) |
| Mojeek | Halaman captcha |
| SearXNG publik (searx.be dll) | JSON dimatikan / 403 |
| Brave API, Yep, Qwant | 401/403/422 tanpa key |
| Wikipedia API | 429 |

Kesimpulan: DDG HTML adalah yang terbaik; Bing hanya cadangan terakhir.

## Bukti end-to-end (lokal)

`node boot.mjs` + stub model di `127.0.0.1:4011`, `WA_ENABLED=false`, `PORT=5099`:

```
GET /healthz -> ok
POST /agents/agent/uji-final -> 202
web_search  state=output-available 1425ms
web_fetch   state=output-available  677ms
settlement: completed
```

Jalur gagal juga diuji (tidak crash, model tetap dapat penjelasan):

| Masukan | Hasil |
|---|---|
| `bukan-url` | `catatan: URL tidak valid...` |
| `ftp://contoh.com/x` | `catatan: Hanya http/https yang didukung` |
| `https://httpbin.org/image/png` | `status 200`, `teks: ""`, catatan tipe isi bukan teks |

`web_fetch` pada `https://www.bmkg.go.id/cuaca/prakiraan-cuaca` -> 200, judul terbaca, teks
dipotong di batas karakter. Encoding UTF-8 benar (diperiksa lewat Node, bukan console
PowerShell yang menampilkan mojibake).

Batas total pencarian 45 detik (`BATAS_TOTAL_MS`) supaya empat backend + jeda tidak melewati
timeout tool 60 detik.

## Kesesuaian dengan Pterodactyl

| Syarat | Status |
|---|---|
| Tanpa dependency baru | Ya — `package.json` tidak berubah |
| Tanpa API key / env baru | Ya — tidak ada rahasia baru |
| Jalan di Node >= 22.19 | Ya — `AbortSignal.any` + `fetch` bawaan |
| Tidak butuh build di server | Ya — `dist/` dibangun lokal |
| Tidak menambah channel webhook | Ya |
| Tetap `CMD_RUN=npm start` -> `node boot.mjs` | Ya, tidak disentuh |

## Yang belum terbukti

Belum diuji di server panel. Risiko utamanya: IP server bisa diblokir DuckDuckGo/Bing lebih
cepat daripada IP rumah. Kalau itu terjadi, `web_search` mengembalikan `hasil: []` dengan
`catatan` berisi status tiap backend — tidak mengarang jawaban.

## Cara uji di panel

1. Upload paket (`cmd /c pack.cmd`), restart.
2. Kirim pesan yang butuh data terbaru, mis. "harga emas hari ini".
3. Kalau jawaban menyebut sumber, `web_search` hidup di panel.
4. Kalau balasan bilang tidak bisa mencari, cek console panel untuk baris
   `[web_search] ... tidak memberi hasil (status 202)`.

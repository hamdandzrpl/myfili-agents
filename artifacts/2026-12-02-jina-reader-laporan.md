# Laporan — Tool internet pindah ke Jina AI Reader

Tanggal: 2026-12-02 (Asia/Jakarta)
Status: **terbukti lokal**, belum diuji di panel Pterodactyl.

## Yang diminta

`web_search` dan `web_fetch` memakai Jina AI Reader:

- `web_search` -> `GET https://s.jina.ai/{encoded_query}`
- `web_fetch` -> `GET https://r.jina.ai/{target_url}`
- Header `Authorization: Bearer <JINA_API_KEY>` dari env, plus `X-Retain-Images: none`
- Output Markdown bersih, **tanpa mengubah** struktur parameter input dan bentuk return value
  tool (supaya definisi function calling model tetap sama).

## Yang diubah

| File | Perubahan |
|---|---|
| `flue/apps/agent/src/tools/http.ts` | Ditulis ulang: alamat `s.jina.ai`/`r.jina.ai`, `ambilJina()`, `kunciJina()`, `pesanErrorJina()`. Parser HTML lama (`decodeEntitas`, `hapusTag`, `htmlKeTeks`, `jedaAntarPermintaan`) dihapus. |
| `flue/apps/agent/src/tools/search.ts` | Ditulis ulang: satu permintaan ke Jina, balasan Markdown dipecah jadi `{judul, url, cuplikan}`; cadangan parser JSON. |
| `flue/apps/agent/src/tools/fetch.ts` | Ditulis ulang: satu permintaan ke Jina, `Title:` dipisah dari `Markdown Content:`, dipotong di `batasKarakter`. |
| `flue/apps/agent/.env.example` | Tambah `JINA_API_KEY=` beserta penjelasan. |
| `flue/apps/agent/test/uji-jina.mjs` | **Baru.** 24 cek tanpa jaringan (fetch di-stub dengan bentuk respons nyata Jina). |
| `AGENTS.md`, `docs/STATUS.md`, `docs/CODE-MAP.md`, `docs/DECISIONS.md`, `docs/DEPLOY-PTERODACTYL.md` | Diperbarui mengikuti implementasi baru. |

Tidak ada dependency baru. `package.json` tidak berubah.

## Kontrak tool (tetap)

```
web_search  input : { query: string, jumlah?: 1..10 = 5 }
            output: { kueri, hasil: [{judul, url, cuplikan}], sumber, catatan? }

web_fetch   input : { url: string, batasKarakter?: 500..60000 = 12000 }
            output: { url, status, tipe, judul?, teks, dipotong, catatan? }
```

Satu-satunya nilai yang berubah: `sumber` sekarang selalu `"jina"` (dulu `duckduckgo`, `bing`,
atau `tidak ada`).

## Cara kerja baru

1. Kunci dibaca **saat tool dipanggil** (`process.env.JINA_API_KEY`), bukan saat modul dimuat.
2. `Accept: text/plain` -> Jina membalas Markdown, bukan JSON. Lebih sedikit pembungkus.
3. `X-Retain-Images: none` -> URL gambar dibuang, hemat token.
4. Status non-2xx -> `catatan` berisi pesan dari badan JSON Jina (`message`), bukan exception.
5. Tanpa key: `web_search` berhenti sebelum memanggil jaringan dengan catatan jelas; `web_fetch`
   tetap jalan anonim (Jina masih melayani `r.jina.ai` tanpa key, tapi kuotanya kecil).

## Bukti uji lokal

1. `node test/uji-jina.mjs` (dari `sandbox/`) -> **SEMUA UJI LOLOS** (24 cek):
   URL `s.jina.ai` + kueri ter-encode, header `Authorization`/`X-Retain-Images`/`Accept`,
   pemecahan `[n] Title/URL Source/Description`, entri tanpa URL dilewati, `jumlah` dipatuhi,
   cadangan JSON (isi halaman `content` tidak ikut), 401 -> `hasil: []` + catatan, tanpa key ->
   catatan + tanpa panggilan jaringan, `web_fetch` memisahkan `Markdown Content:`, pemotongan di
   batas, 422 -> catatan "could not be resolved", URL invalid & `ftp://` ditolak tanpa jaringan,
   Markdown polos tanpa header Jina tetap terbaca.
2. `npx vite build` di `sandbox/` -> sukses (`dist/server.mjs`, `dist/app.mjs`,
   `dist/providers-*.mjs`).
3. Uji nyata `r.jina.ai` (bukan stub): `web_fetch` pada `https://example.com` ->
   `status 200`, `judul: "Example Domain"`, isi Markdown, `tipe: text/plain; charset=utf-8`.
   Diuji lewat server produksi (`node boot.mjs`, `PORT=3013`, `WA_ENABLED=false`) dengan stub
   model yang meminta `web_fetch`; settlement `completed`, teks multibahasa (Arab/CJK) utuh tanpa
   mojibake saat dibaca dari snapshot percakapan.
4. Uji jalur gagal di server: `JINA_API_KEY` kosong -> `web_search` mengembalikan
   `{"hasil":[],"sumber":"jina","catatan":"JINA_API_KEY belum diisi ..."}` dan percakapan tetap
   `outcome: completed` (tidak crash).

## Belum terbukti / perlu diuji di panel

- `web_search` **belum pernah dijalankan dengan key asli** (lokal tidak punya `JINA_API_KEY`).
  Bentuk balasan `s.jina.ai` diambil dari kode sumber Jina Reader (`src/api/searcher.ts`,
  `searchResultProto`), dan parsernya menerima bentuk teks maupun JSON — tapi hasil nyata dengan
  key belum dilihat.
- Rate limit / kuota Jina dengan key gratis belum diukur.

## Langkah untuk user

1. Ambil key di https://jina.ai/reader.
2. Di `.env` (lokal dan server) tambah:
   ```dotenv
   JINA_API_KEY=isi_key_jina
   ```
3. Build ulang (`cmd /c sync.cmd` lalu `npx vite build` di `sandbox/`), atau `cmd /c pack.cmd`
   untuk paket upload.
4. Di panel: kirim pesan yang butuh data terbaru. Kalau balasan menyebut sumber, `web_search`
   jalan. Kalau balik `hasil: []`, baca `catatan` di console panel.

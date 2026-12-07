# Uji lokal app pembukuan — 2026-12-02

## Build
```
npx vite build   ->  dist/server.mjs 6.59 kB, dist/app.mjs 5.88 kB, ✓ built in 169 ms
```
Peringatan `[MODULE_LEVEL_DIRECTIVE] "use agent"` muncul dan aman: plugin `flue()` yang
membaca direktif itu, rolldown hanya memberi tahu bahwa string tersebut bisa hilang saat
bundling.

## Uji server tanpa WhatsApp
`PORT=3011 WA_ENABLED=false node boot.mjs`
- `GET /healthz` -> `ok`
- `POST /agents/pembukuan/uji-2` -> `202` + `submissionId`
- `GET /agents/pembukuan/uji-2` -> pesan user tersimpan, lalu settlement `failed` dengan
  pesan `401: Authentication Fails, Your api key: ****alid is invalid`

Kesimpulan: pipa HTTP -> agent -> provider berjalan. Kegagalan hanya karena API key uji
(`sk-test-tidak-valid`), bukan karena wiring.

## Bug yang ketemu dan diperbaiki
`v.pipe(v.number(), v.minValue(1), 'Nominal rupiah...')` membuat konversi Valibot ke JSON
Schema crash:
`TypeError: Cannot use 'in' operator to search for 'pipe' in Nominal rupiah, angka positif.`
Penyebab: pesan error ditaruh sebagai item pipe, bukan argumen action. Perbaikan: hapus
string pesan dari schema; penjelasan tetap ada di `description` tool.

## Yang belum diuji
- Panggilan model sungguhan (butuh `DEEPSEEK_API_KEY` valid).
- Tool `catat_transaksi` / `laporan_buku` sampai menulis `buku.json` (butuh model memutuskan
  memanggil tool).
- Koneksi WhatsApp (`WA_PAIRING_NUMBER` / QR).

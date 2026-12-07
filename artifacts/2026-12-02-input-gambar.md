# 2026-12-02 — Dukungan gambar masuk (WhatsApp -> model)

## Permintaan

User ingin agent bisa menerima **gambar** dari WhatsApp, dikerjakan mengikuti dokumentasi
framework, bukan asal tempel.

## Yang dipelajari dari dokumentasi (bukan tebakan)

Sumber: `flue/apps/docs/src/content/docs/reference/agent-api.md`,
`.../guide/models.md`, `.../sdk/flue-client.md`.

1. **Flue 2.3.1 sudah punya jalur lampiran resmi.** `DeliveredMessage` untuk `kind: 'user'`
   menerima `attachments?: DeliveredAttachment[]`, dengan bentuk
   `{ type: 'image', data: <base64>, mimeType, filename? }`. Tidak perlu dependency baru.
2. **Batas ukuran:** `data` base64 maksimal 14 MiB karakter per lampiran
   (`MAX_IMAGE_DATA_LENGTH = 14 * 1024 * 1024`). Lebih dari itu ditolak `400 invalid_request`.
3. **Model harus dideklarasikan bisa melihat gambar.** Dokumentasi `guide/models.md`:
   *"`input: ['text']` means attached images are replaced with an `(image omitted)`
   placeholder"*. Artinya kode lama (`input: ['text']` di `provider.ts`) akan **membuang**
   gambar diam-diam. Ini yang paling mudah terlewat.
4. **Body tetap string.** `body` adalah `string`, jadi pesan tanpa caption dikirim dengan
   `body: ''` dan gambarnya di `attachments`.

## Yang diubah

| File | Perubahan |
|---|---|
| `src/channels/whatsapp.ts` | `downloadMediaMessage` mengambil `imageMessage`, ubah ke base64, kirim sebagai `attachments`. Gambar > batas dilewati dengan log. Pesan tanpa teks tapi bergambar tetap diteruskan. |
| `src/provider.ts` | `input` jadi `['text']` atau `['text','image']` tergantung `CUSTOM_VISION=true`. Default tetap teks. |
| `src/agents/pembukuan.ts` | Instruksi: lihat gambar dulu, jangan menebak kalau buram, sebut angka persis seperti terbaca. |
| `src/.env.example` | Dokumentasi `CUSTOM_VISION`. |
| `test/stub-openai.mjs` | Dua mode: `tools` (web_search -> web_fetch) dan `image` (hitung blok gambar yang diterima model). |

## Bukti uji (lokal)

Stub model mencatat berapa blok gambar yang benar-benar sampai.

| Skenario | Hasil |
|---|---|
| `CUSTOM_VISION=true` + lampiran PNG | `Terlihat 1 gambar, 0 placeholder` |
| `CUSTOM_VISION=false` (default) + lampiran PNG | `Terlihat 0 gambar, 1 placeholder`, teks `(image omitted: model does not support image input)` |
| Gambar tanpa caption (`body: ''`) | `202` diterima, settlement `completed` |
| Gambar > 14 MiB base64 | `400` dari runtime — batas framework, bukan bug app |

Kedua perilaku penting: dengan vision nyala gambar benar-benar dikirim; dengan vision mati
gambar **tidak** membuat request gagal, hanya jadi placeholder.

## Yang belum terbukti

1. **Jalur WhatsApp sungguhan.** Uji di atas lewat HTTP dengan base64 buatan. Fungsi
   `downloadMediaMessage` dari baileys belum pernah dijalankan dengan pesan WhatsApp nyata.
2. **Model di panel benar-benar vision.** `CUSTOM_VISION=true` hanya deklarasi. Kalau
   `CUSTOM_MODEL` di panel ternyata teks saja, endpoint bisa menolak atau mengabaikan gambar.

## Cara mengaktifkan di server

1. Pastikan model di `CUSTOM_MODEL` mendukung gambar (vision).
2. Tambah di `.env`: `CUSTOM_VISION=true`.
3. Restart, lalu kirim foto ke bot dan tanyakan isinya.

Kalau model tidak vision, biarkan `CUSTOM_VISION` kosong/false. Bot akan menjawab bahwa ia
tidak bisa melihat gambar — itu perilaku yang benar, bukan kerusakan.

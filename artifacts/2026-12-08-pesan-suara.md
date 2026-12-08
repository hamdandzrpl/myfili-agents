# Pesan suara (Tahap 3, `pembahasan1.md` 17.1)

Tanggal: **2026-12-08 (Asia/Jakarta)**. Bukti lokal. **Belum diuji lewat voice note WhatsApp
sungguhan, belum diuji di panel.**

Lanjutan dari `artifacts/2026-12-08-saldo-minus-gaya-bicara.md` (Tahap 1 & 2).

## Hasil suite penuh

`test/jalankan-semua-uji.cmd` dari `sandbox/`, sekali jalan, seri:

- **2114 cek LULUS / 0 gagal / 6 dilewati**
- `SEMUA UJI PEMBUKUAN LULUS` (exit 0)
- Log: `artifacts/_suite-tahap3b.txt`

Sebelum Tahap 3: 2092 cek. Tambahan 22 cek dari `test/uji-suara.mjs`.

Catatan jujur: run pertama Tahap 3 gagal di `uji-backup-jadwal.mjs` dengan `disk_penuh`. Penyebabnya
disk C: benar-benar 0 byte saat uji backup menulis paket besar. Setelah ruang pulih, uji itu lulus
sendiri dan suite penuh lulus.

## Yang dibuat

| Berkas | Isi |
|---|---|
| `src/channels/suara.ts` (baru) | `transkripSuara(buffer, mime)`, `pesanSuaraKeBody(hasil)`, `suaraAktif()` |
| `src/channels/whatsapp.ts` | satu cabang `audioMessage` + import modul suara (27 baris) |
| `.env.example` | `STT_ENABLED=false`, `GROQ_API_KEY=`, `STT_MODEL=`, `STT_MAKS_MB=16` |
| `test/uji-suara.mjs` (baru) | 22 cek, `fetch` ditiru (tanpa jaringan) |
| `test/jalankan-semua-uji.cmd` | mendaftarkan `uji-suara.mjs` |

## Perilaku

- Transkripsi: `POST https://api.groq.com/openai/v1/audio/transcriptions`, header
  `authorization: Bearer <GROQ_API_KEY>`, multipart `model` dari `STT_MODEL`, `language=id`,
  berkas audio dengan nama berakhiran sesuai MIME (`.ogg`/`.m4a`/`.mp3`/`.wav`/`.webm`).
- Batas waktu 45 detik (`AbortSignal.timeout`). Batas ukuran `STT_MAKS_MB`, default 16 MB.
- Tanpa dependency baru: `fetch`, `FormData`, `Blob` bawaan Node 26.
- Tidak pernah melempar: STT mati, env kosong, audio kosong, kebesaran, API menolak, jaringan
  putus, teks kosong → semua jadi `{ ok:false, alasan }`.
- Channel: berhasil → body `(pesan suara: "<teks>")`; gagal → satu kalimat sopan supaya bot
  membalas, bukan diam. Audio mentah **tidak** diteruskan ke model sebagai lampiran.
- `STT_ENABLED` default `false`. Di `sandbox/.env` diisi `true` untuk uji.

## Bukti kunci & model nyata

Satu WAV 1 detik (nada 440 Hz, tanpa suara) dikirim langsung ke endpoint Groq dengan kunci user:
**HTTP 200**, balasan `{"text":" .","x_groq":{"id":"req_01m9af..."}}`. Artinya kunci valid dan
`whisper-large-v3` memang nama model yang diterima. Audio uji tidak disimpan.

Kunci hanya ditulis di `sandbox/.env` (tidak masuk git, tidak ikut zip). `.env.example` tetap
`STT_ENABLED=false` supaya deploy baru tidak menyalakan STT tanpa kunci.

## Belum diuji

- Voice note WhatsApp sungguhan: belum ada satu pun `audioMessage` nyata yang lewat channel
  (unduh media, format ogg/opus dari WhatsApp, lalu transkripsi). Yang terbukti hanya WAV uji
  langsung ke Groq dan tiruan `fetch` di uji unit.
- Belum ada build yang dijalankan di panel Pterodactyl.
- Belum dicek apakah model benar-benar mencatat transaksi setelah menerima body
  `(pesan suara: "...")` — itu perilaku model, bukan transport.

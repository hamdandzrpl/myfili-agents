# 2026-12-11 (kedua) — Console rapi: log WhatsApp disaring, galat asli kelihatan

Keluhan user dari tangkapan layar console panel:

> "ini juga sekalian mau tambahin di console biar gaseberantakan ini, jadi output nya lebih
> rapih dan error lebih jelas terlihat"

Screenshot memperlihatkan puluhan baris JSON mentah Baileys per detik: `"Failed to decrypt
message"`, `"No matching sessions found"`, `"SessionError: Over 2000 messages into the future!"`,
dan sejenisnya, lengkap dengan `{"level":50,"time":1796985726345038,"pid":39,"hostname":...}`.
Baris sepanjang itu menenggelamkan baris penting seperti `[fitur] ...`, `[wa] scan QR`, dan
`[flue] Server listening`.

## Apa arti baris-baris itu

Semuanya **normal**, bukan kerusakan:

| Baris | Arti |
|---|---|
| `Failed to decrypt message` / `No matching sessions found` | Pesan lama yang dikirim ulang WhatsApp; kunci enkripsinya sudah tidak disimpan lagi. |
| `Over 2000 messages into the future` | Stempel waktu pesan dari server tidak cocok dengan jam perangkat (dibungkus Baileys sebagai `SessionError`). |
| `Closing open session in favor of incoming prekey bundle` | Pergantian sesi enkripsi, rutin. |
| `sent retry receipt` | WhatsApp meminta kirim ulang, rutin. |

Bot tetap bekerja; yang penuh hanya layar console.

## Yang diubah

| Berkas | Perubahan |
|---|---|
| `src/channels/log-wa.ts` **(baru)** | Penyaring log Baileys: kebisingan yang dikenal tidak pernah dicetak satu per satu, hanya dihitung lalu diringkas **satu baris tiap 5 menit** dengan kalimat manusia ("pesan lama tidak bisa dibaca (kunci sudah tidak ada, wajar) ... Ini bukan kegagalan bot"). Galat yang belum dikenal tetap muncul, satu baris, tanpa JSON. |
| `src/channels/whatsapp.ts` | `makeWASocket({ ... })` sekarang menerima `logger: buatLoggerWa()` (opsi resmi Baileys bertipe `ILogger`). |
| `test/uji-log-wa.mjs` **(baru)** | 20 cek: 200 galat dekripsi → 0 baris cetak + 1 ringkasan; empat jenis kebisingan digabung; galat baru tampil satu baris tanpa `pid`/`hostname`; galat sama berulang dihitung; `silent` membungkam semua; `debug` menampilkan info/debug; `child()` mewarisi kebijakan; konteks kosong tidak mencetak baris kosong. |
| `test/jalankan-semua-uji.cmd` | Menambah `uji-log-wa.mjs` ke suite. |
| `.env.example` | Mendokumentasikan `WA_LOG_LEVEL` (default `warn`). |

### Env baru

`WA_LOG_LEVEL` — `silent` | `error` | `warn` | `info` | `debug`. Bawaan `warn`:

- kebisingan normal → dihitung, diringkas tiap 5 menit;
- galat asli → dicetak sekali, satu baris, yang sama berulang hanya dihitung;
- `info`/`debug` hanya dipakai saat menelusuri masalah (kalau dinyalakan, log menjadi detail).

Tidak ada perubahan pada perilaku bot, isi pesan, atau database. Modul ini tidak menyentuh isi
percakapan user.

## Bukti

- `node test/uji-log-wa.mjs` → **20 cek lulus, 0 gagal**.
- Suite penuh `test/jalankan-semua-uji.cmd` → **2353 LULUS / 0 GAGAL / 7 DILEWATI**
  (baseline sesi ini 2333; +20 dari `uji-log-wa`).
- `npx vite build` sukses.
- Boot nyata `node boot.mjs` (`WA_ENABLED=false`, `JADWAL_ENABLED=false`): `/healthz` → **200 ok**,
  log boot tetap rapi (`[fitur] ...`, `[backup] ...`, `[flue] Server listening`),
  stderr hanya tiga baris peringatan `[fitur]` yang memang informatif.

## Yang belum

- **Belum diuji di panel.** Belum ada bukti console panel Pterodactyl sendiri lebih tenang;
  yang terbukti adalah penyaring bekerja pada uji dan boot lokal.
- Kalau `WA_LOG_LEVEL` tidak diisi, bawaan `warn` langsung dipakai — tidak perlu mengubah `.env`
  yang sudah ada di server.
- Ringkasan 5 menit memakai `setInterval(...).unref()`, jadi tidak menahan proses tetap hidup.
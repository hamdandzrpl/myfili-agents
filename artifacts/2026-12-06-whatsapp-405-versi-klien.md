# 2026-12-06 — WhatsApp 405: versi klien basi, bukan auth

Gejala dari user: "auth nya ga bisa nyambung, aku hapus folder auth_state juga sama sama
ga munculin QR nya, aneh."

Kesimpulan: **auth_state tidak bersalah**. Yang ditolak WhatsApp adalah versi klien yang
diumumkan saat handshake. Menghapus auth_state justru menghilangkan sesi yang sebenarnya
masih sah.

## Bukti dari log panel (dikirim user)

```
07:28:54  [flue] Server listening on http://localhost:5010
07:28:54  {"class":"baileys","browser":["Ubuntu","Chrome","22.04.4"],"msg":"connected to WA"}
07:28:54  {"appVersion":{"primary":2,"secondary":3000,"tertiary":1043857760}, ...}
07:28:58  {"class":"baileys","trace":"Error: Connection Failure ...","msg":"connection errored"}
07:28:58  [whatsapp] koneksi terputus (kode 405)
07:29:00  ... pola yang sama berulang tiap ~7 detik ...
```

Urutannya penting: WebSocket **berhasil** tersambung ("connected to WA"), lalu server
WhatsApp menutup handshake dengan `CB:failure reason=405`. QR tidak pernah dibuat karena
registrasi belum sampai tahap itu.

Kode 405 = `client_too_old`. Arti lain yang perlu dibedakan:

| Kode | Arti |
|---|---|
| 401 | `loggedOut` — sesi benar-benar dicabut; auth_state harus dihapus |
| 403 | `forbidden` — nomor diblokir |
| 405 | **versi klien terlalu tua** — bukan masalah auth |
| 515 | `restartRequired` — normal setelah pairing |

## Akar masalah

`src/channels/whatsapp.ts` memakai:

```ts
const { version } = await fetchLatestBaileysVersion();
```

Fungsi itu membaca konstanta dari repo Baileys, bukan dari WhatsApp. Tiga cacat:

1. **Lokasinya sudah pindah.** Di Baileys 6.7.24 fungsi ini memanggil
   `https://raw.githubusercontent.com/WhiskeySockets/Baileys/master/src/Defaults/baileys-version.json`.
   Repo sekarang menaruh berkas itu di `packages/baileys/src/Defaults/`, jadi URL lama
   mengembalikan **404**. Terbukti: hasil panggilan berisi `status 404`, lalu fungsi
   mengembalikan versi bawaan.
2. **Gagalnya diam-diam.** Saat fetch gagal, fungsi mengembalikan konstanta bawaan dengan
   `isLatest: false`. Pemanggil yang tidak memeriksa `isLatest` memakai nilai basi tanpa tahu.
3. **Nilainya memang sudah ditolak.** Versi bawaan `2.3000.1043857760` ditolak WhatsApp
   sejak 2026-11-30 ±22:46 UTC. Ini tercatat di issue Baileys #2943 dan PR #2942.

## Bukti eksperimen sisi klien (lokal, 2026-12-06)

Probe identitas kosong (tanpa akun, tanpa auth_state) ke server WhatsApp sungguhan:

| Versi yang diumumkan | Sumber | Hasil |
|---|---|---|
| 2.3000.1043857760 | bawaan / fetchLatestBaileysVersion | **TUTUP kode=405** |
| 2.3000.1057578925 | `fetchLatestWaWebVersion()` (sw.js WhatsApp) | **QR diterima, panjang 237** |

Ini mereproduksi gejala panel persis, dan membuktikan perbaikannya.

## Perbaikan

Modul baru `src/channels/versi-wa.ts`:

1. `fetchLatestWaWebVersion()` — membaca `client_revision` langsung dari
   `web.whatsapp.com/sw.js`. Ini yang mengikuti WhatsApp, bukan repo.
2. `fetchLatestBaileysVersion()` — hanya dipakai kalau `isLatest` benar.
3. Versi bawaan — jaring terakhir, dicatat sebagai peringatan di log.

Tambahan:

- Cache 1 jam di memori, supaya reconnect cepat tidak menembak jaringan berulang.
- `WA_WEB_VERSION=2.3000.<angka>` di `.env` sebagai jalan darurat kalau server tidak bisa
  menghubungi `web.whatsapp.com`.
- Log sumber versi tiap sambungan: `[wa] versi klien 2.3000.1057578925 (waweb)`.
- Kode 405 kini punya pesan sendiri yang menyatakan **jangan hapus auth_state**.

## Berkas yang berubah

| Berkas | Perubahan |
|---|---|
| `src/channels/versi-wa.ts` | baru — pemilihan versi + fallback + `WA_WEB_VERSION` |
| `src/channels/whatsapp.ts` | pakai `versiWhatsApp()`; log sumber; pesan khusus 405 |
| `test/uji-versi-wa.mjs` | baru — 15 cek |
| `test/jalankan-semua-uji.cmd` | mendaftarkan uji baru |

## Hasil uji

- `node test/uji-versi-wa.mjs`: **15 LULUS / 0 GAGAL**
- `test/jalankan-semua-uji.cmd`: **1718 LULUS / 0 GAGAL / 6 DILEWATI**, 30 berkas
  (sebelumnya 1703 / 0 / 6 di 29 berkas)
- Probe jaringan nyata: QR diterima dengan versi live, 405 dengan versi basi
- `node boot.mjs` + `/healthz` = `ok`

## Yang belum terbukti

- **Belum diuji di panel.** Yang terbukti baru di lokal dengan koneksi internet biasa.
- Kalau panel memblokir `web.whatsapp.com` (bukan `web.whatsapp.com/ws`), fallback akan
  memakai versi repo yang masih 405. Jalan keluarnya `WA_WEB_VERSION`.

## Catatan untuk user

- `auth_state` yang sudah terhapus tidak masalah: setelah versi diperbaiki, QR akan muncul
  lagi dan pairing ulang berjalan normal.
- Kalau suatu saat 405 muncul lagi, jangan hapus `auth_state`. Cek baris
  `[wa] versi klien ... (bawaan)` di log; kalau sumbernya `bawaan`, isi `WA_WEB_VERSION`.

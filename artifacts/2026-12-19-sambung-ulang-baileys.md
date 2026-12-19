# Sambung ulang Baileys (2026-12-19)

## Pemicu

Screenshot dari chat dev: `[GALAT] Sumber: whatsapp, Pesan: koneksi terputus (kode 408)`.
Kode 408 = `DisconnectReason.connectionLost` / `timedOut` di Baileys: koneksi tidak
selesai dalam batas waktu atau diam terlalu lama tanpa paket keep-alive. Bukan logout,
`auth_state/` tetap sah.

## Diagnosis: tiga cacat di `sambung()` lama (`src/channels/whatsapp.ts`)

1. **Penghitung `percobaan` tidak pernah di-nol-kan saat `connection === 'open'`.**
   Jeda ulang = `min(60_000, 2_000 * (percobaan + 1))` menumpuk tanpa batas. Setelah
   ~30 putus-pulih, setiap putus berikutnya selalu menunggu 60 detik penuh sebelum
   menyambung lagi, walau gangguannya cuma sesaat.
2. **Semua kode putus dilaporkan ke dev.** `laporGalat('whatsapp', ...)` jalan untuk
   setiap `close`, termasuk 408 yang pertama kali dan memang pulih sendiri dalam
   hitungan detik. Hasilnya alert `[GALAT] ... 408` seperti screenshot, padahal bot
   mungkin sudah nyambung lagi saat pesan itu tiba.
3. **403 `forbidden` dan 440 `connectionReplaced` diperlakukan seperti 408 biasa.**
   403 = akun ditolak WhatsApp (nomor diblokir/kena ban); menyambung ulang tidak
   akan pernah berhasil. 440 = sesi lain mengambil alih nomor ini (mis. WhatsApp
   Web dibuka di tempat lain); menyambung cepat membuat dua sesi saling tendang
   (putus-nyambung tanpa henti).

Diverifikasi dari sumber Baileys 6.7.24 di `sandbox/node_modules/baileys/lib/`:
`Types/index.js` (nomor kode), `Socket/socket.js` (`keepAliveIntervalMs + 5000` =
deteksi koneksi mati, `CODE_MAP` di `Utils/`), `Defaults/index.js`
(`connectTimeoutMs` 20 dtk, `keepAliveIntervalMs` 30 dtk bawaan).

## Perbaikan

Semua di `src/channels/whatsapp.ts`:

- Fungsi murni **`rencanaSambungUlang(kode, percobaan)`** -> `{ ulang, tungguMs, lapor, alasan }`:
  - 401 `loggedOut`: berhenti + lapor (perlu pairing ulang).
  - 403 `forbidden`: berhenti + lapor (baru: dulu disambung terus).
  - 440 `connectionReplaced`: sambung ulang tapi tunggu 5 menit + lapor.
  - 515 `restartRequired`: sambung 200 ms, tanpa lapor (biasanya selesai pairing).
  - 408/428/503/kode tak dikenal: backoff `1s, 2s, 5s, 10s, 20s, 30s, 60s`;
    lapor ke dev hanya mulai percobaan ke-3 berturut-turut.
- Penghitung global `percobaanUlang` di-nol-kan di handler `open`.
- `jadwalkanSambung()` menambah penghitung lalu memanggil `mulaiSambung()` lagi;
  timer sengaja TIDAK di-unref supaya proses yang hanya menunggu sambung ulang
  tidak mati diam-diam.
- `makeWASocket` baru punya `keepAliveIntervalMs` (bawaan baru **20 dtk**, env
  `WA_KEEPALIVE_MS`, batas 5..120 dtk) dan `connectTimeoutMs` (bawaan **30 dtk**,
  env `WA_CONNECT_TIMEOUT_MS`, batas 5..120 dtk). Koneksi mati kini terdeteksi
  paling lambat ~25 dtk, sebelumnya ~35 dtk.
- 405 tetap punya pesan khususnya (jangan hapus `auth_state`, isi `WA_WEB_VERSION`).

## Yang disengaja TIDAK diubah

- Instansi socket lama dibiarkan tergantung setelah putus (Baileys sudah
  `ev.removeAllListeners` di jalur `end`-nya, tidak ada kebocoran listener baru).
- Tidak ada ping manual / heartbeat tambahan: keep-alive Baileys sudah yang
  mengatur; yang kita ubah cuma jeda deteksinya.
- Tidak ada perubahan skema DB, `.env`, backup, atau alur pesan.

## Bukti

- Uji baru `test/uji-wa-sambung-ulang.mjs`: **19 cek, semua lulus** (tanpa jaringan;
  menguji `rencanaSambungUlang` langsung: jeda naik lalu mentok 60 dtk, 408 pertama
  tidak lapor, percobaan ke-3 lapor, 515 cepat, 401/403 berhenti, 440 tunggu 5 menit).
- Suite penuh `test/jalankan-semua-uji.cmd`: **SEMUA UJI PEMBUKUAN LULUS** (0 gagal,
  4 dilewati karena Python tanpa openpyxl/Pillow — sama seperti sebelumnya).
- `npx vite build` sukses.
- Boot nyata `WA_ENABLED=false`: `/healthz` 200, log boot normal.
- Commit `3aad169`, ter-push ke `origin/main`.

## Yang belum terbukti

- **Belum diuji di panel.** Kode ini menunggu gangguan nyata untuk membuktikan:
  408 sesekali tidak lagi menghasilkan alert dev, dan pulihnya dalam 1-5 detik
  (bukan 60 detik). Kalau muncul laporan `koneksi terputus` 3x berturut-turut,
  itu gangguan jaringan sungguhan, bukan banjir alert.
- `WA_KEEPALIVE_MS`/`WA_CONNECT_TIMEOUT_MS` belum diisi di `.env` manapun; bawaan
  baru sudah aktif tanpa env.

## Catatan untuk sesi berikutnya

Pembahasan migrasi ke Evolution API sempat dibuka (README resmi dibaca): butuh
PostgreSQL/MySQL + Redis di server terpisah, wajib aktivasi lisensi sejak v2.4.0,
dan seluruh transport (kirim via REST, masuk via webhook/Socket.io) harus ditulis
ulang. Diputuskan **mundaik dulu ke perbaikan Baileys ini** karena 408 ternyata
cacat kode kita sendiri, bukan keterbatasan Baileys. Kalau suatu saat pindah ke
Evolution, mulai dari `artifacts/` catatan ini + pembahasan README di chat.

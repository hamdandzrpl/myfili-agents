# Sesi 3 devtools — antrean kirim terpadu, gabung pesan masuk, channel Telegram

Tanggal: 2026-12-05
Rancangan acuan: `artifacts/2026-12-05-rencana-backup-devtools.md` §9, §10, §12, §14
Status: **selesai lokal, belum diuji di panel maupun lewat WhatsApp/Telegram sungguhan**

## Apa yang dibuat

### 1. Satu jalur kirim keluar (`src/kirim/`)

Sebelumnya balasan agent memanggil `sock.sendMessage` langsung, sementara notifikasi dev,
pengingat, rekap, dan berkas ekspor lewat outbox dengan jeda sendiri. Dua jalur itu bisa
bertabrakan. Sekarang semuanya lewat satu antrean.

- `src/kirim/transport.ts` — registry pengirim per awalan tujuan:
  `@s.whatsapp.net` / `@lid` / `@c.us` -> `whatsapp`, `tg:` -> `telegram`. Modul ini hanya
  memilih **siapa** yang mengirim. Tidak menyusun kalimat, tidak membaca isi berkas.
- `src/kirim/antrean.ts` — mesin antrean:
  - jeda minimum per tujuan `KIRIM_JEDA_MS` (default 5000 ms);
  - teks yang menunggu untuk tujuan sama digabung `\n\n`, maks 4000 char, dipotong di batas
    baris;
  - berkas **tidak** digabung: dikirim sendiri, tetap kena jeda;
  - batas 20 item per putaran, batas tunggu 5 menit lalu dikirim apa adanya;
  - batas global 1 pesan/detik dan 30 pesan/menit;
  - waktu kirim terakhir disimpan di memori **dan** tabel `kirim (tujuan PRIMARY KEY,
    terakhir TEXT)` di `agent.db`, jadi restart tidak memicu burst;
  - baris yang tujuannya belum punya pengirim (socket putus) **dibiarkan menunggu**, tidak
    ditandai gagal, supaya terkirim saat koneksi pulih.

`agent.db` tidak punya `user_version`, jadi tabel `kirim` dibuat dengan
`CREATE TABLE IF NOT EXISTS` di `koneksi()` (`src/memori.ts`) — tidak ada migrasi nomor versi.

### 2. `src/notifikasi.ts` jadi pembungkus tipis

API publik **tidak berubah**: `antreKeDev`, `antreKirim`, `antreBerkas`, `pasangPengirim`,
`pasangPengirimBerkas`, `prosesAntrean`, `mulaiAntrean`, `hentikanAntrean`. Semua pemanggil
lama (jadwal, pembukuan, gaji, devtools) tetap jalan tanpa disentuh.

Tambahan:

- `jidTelegramDev()` dari `TELEGRAM_DEV_CHAT_ID` -> `tg:<id>`;
- `devAktif()` bernilai true kalau WhatsApp **atau** Telegram punya pengirim;
- `devJid(jid)` — satu gerbang untuk blok admin di `agent.ts` dan tool admin
  (`src/tools/backup.ts`, `src/tools/devtools.ts` sekarang memakai `devJid`).

### 3. Gabung pesan masuk WhatsApp (`src/channels/whatsapp.ts`)

User yang mengetik lima pesan beruntun tidak lagi memicu lima panggilan model.

- `buatPenampung()` — penampung per JID. Jeda `KIRIM_GABUNG_MS` (default 4000 ms) dihitung
  ulang tiap pesan baru, dengan **batas keras 12 detik** dari pesan pertama.
- Isi digabung `\n\n` menjadi **satu** `klien.send`.
- Tiap pesan **tetap diarsipkan saat masuk**, jadi riwayat dan `cari_arsip` utuh.
- Indikator mengetik baru menyala saat pemrosesan benar-benar mulai.
- `gabungDenganBalasan`, cache gambar, `lampiranDariBalasan`, `simpanDokumenMasuk`, dan
  pemotongan panjang di pengirim WhatsApp semuanya dipertahankan.

Balasan agent sekarang masuk antrean sebagai **satu** item utuh; pemecahan 4000 char terjadi
di pengirim WhatsApp, bukan sebelum antrean (kalau dipecah lebih awal, antrean akan
menggabungkannya kembali dengan `\n\n`).

### 4. Channel Telegram (`src/channels/telegram.ts`, baru)

- **Long polling**, bukan webhook: Telegram hanya menerima webhook di port 443/80/88/8443
  dengan sertifikat TLS valid; panel memberi port acak tanpa TLS.
- Nol dependency. Semua panggilan Bot API lewat `fetch`:
  `GET /bot<token>/getUpdates?offset=<n>&timeout=30&allowed_updates=["message"]`.
- Offset disimpan di tabel `job` sebagai `tg:offset`; offset hanya maju, jadi update yang
  dikirim ulang setelah restart tidak diproses dua kali.
- Pesan -> JID sintetis `tg:<chatId>` -> route HTTP internal `/agents/agent/<encoded>`
  (bukan `dispatch()`, yang gagal di proyek ini).
- Balasan lewat antrean yang sama; dipotong di 4096 char.
- Gambar: `getFile` -> unduh -> base64 (batas 14 MiB, sama dengan WhatsApp).
- Dokumen CSV/XLSX: `simpanBerkasMasuk` yang sama dengan WhatsApp (batas 5 MB dari
  `BATAS_BERKAS_MASUK`), hanya saat gaji aktif.
- `TELEGRAM_ALLOWED_CHAT_IDS` **wajib**. Kosong = channel menolak semua pesan dan menulis
  peringatan di console. Chat di luar daftar dicatat, tidak diproses, tidak dibalas.
- Berkas keluar (rekap, slip) juga lewat transport Telegram (`sendPhoto`/`sendDocument`).

### 5. Wiring

- `src/app.ts` memanggil `startTelegram(app)`.
- `src/agents/agent.ts`: `jidWhatsApp()` menerima `tg:`; `admin` = dev WhatsApp **atau**
  dev Telegram.
- `.env.example`: `KIRIM_JEDA_MS`, `KIRIM_GABUNG_MS`, `TELEGRAM_ENABLED`,
  `TELEGRAM_DEV_CHAT_ID`, `TELEGRAM_ALLOWED_CHAT_IDS`.

## Bukti

Tiga uji baru, semuanya offline (tanpa jaringan, tanpa model, tanpa socket):

| Uji | Isi |
|---|---|
| `test/uji-antrean-kirim.mjs` | 18 cek: penggabungan teks, jeda per tujuan, tujuan berbeda tidak saling menunggu, berkas tidak digabung, tahan restart (waktu kirim dari tabel `kirim`), pemotongan di batas baris |
| `test/uji-gabung-masuk.mjs` | 11 cek: lima pesan -> satu kiriman, arsip tetap lima baris, batas keras 12 dtk, lampiran ikut, pesan kosong tidak diteruskan, tujuan berbeda tidak saling menunggu |
| `test/uji-telegram-polling.mjs` | 15 cek: allowlist, allowlist kosong = semua ditolak, offset maju, duplikat diabaikan, pesan kosong diabaikan, arsip masuk tercatat |

Rangkaian penuh `test/jalankan-semua-uji.cmd` (25 berkas):

**1580 cek lolos / 0 gagal / 6 dilewati.**

6 yang dilewati adalah validasi format berkas yang butuh Python (`openpyxl`/`Pillow`/`pypdf`)
dan tidak terpasang di mesin ini — bukan kegagalan.

Dua uji lama ikut disesuaikan **karena perilakunya memang berubah**, bukan untuk menutupi
kegagalan:

- `uji-jadwal-buku.mjs` sudah memakai `tungguSampai()`; sekarang lolos karena
  `pasangPengirim()` menyalakan pompa antrean.
- `uji-ekspor.mjs` bagian retry: dulu memanggil `prosesAntrean()` sekali dan mengharapkan
  antrean langsung kosong. Sekarang memompa sampai kondisi terpenuhi (jeda + batas global
  1 pesan/detik memang bagian dari rancangan). Asersi diperketat: berkas gagal tidak boleh
  hilang, `percobaan` harus bertambah, dan semua baris berkas harus habis setelah pulih.

## Batasan yang harus disebut

- **Long polling hanya boleh satu proses.** Kalau panel menjalankan dua instance dengan token
  yang sama, update terbagi dan sebagian balasan hilang. Ini batasan Telegram.
- **Belum diuji di panel** dan belum pernah menerima pesan Telegram/WhatsApp sungguhan.
- Batas dokumen masuk Telegram 5 MB (mengikuti `BATAS_BERKAS_MASUK`), bukan 20 MB Bot API.
- `BATAS_GABUNG` 4000 char di antrean hanya membatasi berapa banyak yang **digabung**; satu
  pesan yang sendirian sudah lebih panjang tetap dikirim utuh dan dipecah pengirim.

## Berkas yang berubah

Baru:
- `src/kirim/antrean.ts`, `src/kirim/transport.ts`
- `src/channels/telegram.ts`
- `test/uji-antrean-kirim.mjs`, `test/uji-gabung-masuk.mjs`, `test/uji-telegram-polling.mjs`

Diubah:
- `src/notifikasi.ts` (pembungkus), `src/memori.ts` (tabel + helper `kirim`),
  `src/channels/whatsapp.ts`, `src/agents/agent.ts`, `src/app.ts`,
  `src/tools/backup.ts`, `src/tools/devtools.ts`, `.env.example`,
  `test/jalankan-semua-uji.cmd`, `test/uji-ekspor.mjs`

Tidak disentuh: `src/buku/`, `src/backup/`, `src/devtools/` (isi), skema pembukuan.

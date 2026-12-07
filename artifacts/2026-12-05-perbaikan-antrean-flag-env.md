# Perbaikan blokir antrean + parser Telegram + pemisahan .env (2026-12-05)

Sesi ini mengubah kode. Fokusnya tiga hal yang diminta user setelah diagnosa sebelumnya.

## 1. Blokir antrean kirim — diperbaiki

### Masalah

`ambilOutbox` mengambil 20 baris tertua tanpa melihat apakah tujuannya punya transport.
`prosesAntrean` melewati baris seperti itu dengan `continue`, tapi barisnya tidak pernah ditandai
terkirim dan tetap memakan jatah 20. Akibatnya 20 baris `tg:` di depan membuat **semua pesan lain
tidak pernah terlihat** — termasuk balasan WhatsApp.

### Perubahan

`src/kirim/transport.ts` — fungsi baru:

```ts
export function polaTujuanSiap(): string[]
```

Mengembalikan pola LIKE untuk tujuan yang transportnya benar-benar terdaftar saat ini:

| Transport terdaftar | Pola |
|---|---|
| `telegram` | `tg:%` |
| `whatsapp` | `%@s.whatsapp.net`, `%@lid`, `%@c.us` |

`src/memori.ts` — `ambilOutbox(batas, pola?)` menyaring di SQL:

```sql
SELECT ... FROM outbox
WHERE terkirim IS NULL AND (tujuan LIKE ? OR tujuan LIKE ? ...)
ORDER BY id ASC LIMIT ?
```

`src/kirim/antrean.ts` — memanggil `ambilOutbox(BATAS_ITEM, polaTujuanSiap())`.

Baris tujuan mati **tidak dibuang**: tetap menunggu di DB, dan terkirim begitu transportnya
didaftarkan lagi (mis. Telegram dinyalakan ulang).

### Bukti — `test/uji-antrean-blokir.mjs` (14 cek)

```
--- tanpa penyaringan: baris tg: menghabiskan jatah (perilaku lama) ---
LULUS  perilaku lama: 20 baris pertama semuanya tg:
LULUS  perilaku lama: pesan WhatsApp tidak terlihat
--- dengan penyaringan: hanya tujuan yang punya transport ---
LULUS  pola hanya memuat whatsapp -> ["%@s.whatsapp.net","%@lid","%@c.us"]
LULUS  baris tg: tidak ikut terambil -> 1
LULUS  pesan WhatsApp terambil -> 1
--- pengiriman nyata: pesan WhatsApp keluar walau ada 25 baris tg: ---
LULUS  pesan WhatsApp benar-benar terkirim -> [{"tujuan":"628111222333@s.whatsapp.net","teks":"pesan-whatsapp-penting"}]
LULUS  isinya utuh -> "pesan-whatsapp-penting"
LULUS  baris tg: masih menunggu (tidak dibuang diam-diam) -> 25
--- saat Telegram dinyalakan lagi, barisnya ikut terkirim ---
LULUS  ada baris tg: yang terkirim setelah transport pulih -> 2
```

Skenario "pesan WhatsApp di belakang 25 baris `tg:`" adalah persis yang dulu gagal dengan `[]`.

## 2. Parser flag Telegram — diperbaiki

### Masalah

`TELEGRAM_ENABLED` hanya menerima teks persis `'true'`. Flag lain (`DEVTOOLS_ENABLED`,
`BACKUP_ENABLED`, `BUKU_ENABLED`) menerima `1/true/ya`. Jadi `TELEGRAM_ENABLED=TRUE` mematikan
channel tanpa peringatan.

### Perubahan

`src/channels/telegram.ts`:

```ts
export function telegramAktif(): boolean   // 1|true|ya  vs  0|false|off|no|tidak
```

Nilai yang tidak dikenali **tidak lagi diam-diam mati**:

```
[tg] TELEGRAM_ENABLED="ture" tidak dikenali. Pakai true, 1, atau ya untuk menyalakan;
     false untuk mematikan. Channel Telegram TIDAK dinyalakan.
```

### Allowlist dan token kosong sekarang menggagalkan start

Dulu: polling jalan, semua pesan ditolak, user melihat "bot diam".
Sekarang: channel tidak dinyalakan, alasan tercetak di console.

Bukti dari boot terpisah (folder bersih + `dist/` hasil build):

```
[tg] TELEGRAM_ENABLED menyala tapi TELEGRAM_BOT_TOKEN kosong. Channel Telegram TIDAK dinyalakan.
[flue] Server listening on http://localhost:5331
```

```
[tg] TELEGRAM_ALLOWED_CHAT_IDS kosong. Channel Telegram TIDAK dinyalakan karena tanpa daftar izin
     semua pesan akan ditolak. Isi chat ID berupa angka, pisah koma.
[flue] Server listening on http://localhost:5332
```

Server tetap hidup di kedua kasus (`/healthz` tidak terpengaruh).

### Bukti — `test/uji-telegram-flag.mjs` (34 cek)

`true/TRUE/True/1/ya/YA/" true "` menyalakan; `false/FALSE/0/off/no/tidak/(kosong)` mematikan;
`ture/yes/aktif/2` mati **dengan** peringatan yang menyebut nilainya.

## 3. `.env` dipisah wajib / opsional

### `.env.example`

Sekarang **5 baris aktif** saja:

```
CUSTOM_BASE_URL=
CUSTOM_API_KEY=
CUSTOM_MODEL=
WA_PAIRING_NUMBER=
WA_DEV_NUMBER=
```

Sisanya komentar satu baris di bawah judul `OPSIONAL`. Komentar panjang (penjelasan job backup,
aturan long polling, catatan gaji, catatan berkas keluar) **dihapus** dari template dan tetap
tersedia di `docs/DEPLOY-PTERODACTYL.md`.

Default contoh `CUSTOM_BASE_URL` dan `CUSTOM_MODEL` dikosongkan supaya tidak terlihat seperti
nilai yang harus dipakai apa adanya.

### `pack-upload.ps1` (BACA-INI.txt + ENV-CONTOH.txt)

Kedua template disamakan: blok `WAJIB` (5 baris) lalu blok `OPSIONAL`. Template sebelumnya
memuat 24 baris aktif dengan komentar panjang.

### Verifikasi isi zip

```
baris aktif : CUSTOM_BASE_URL, CUSTOM_API_KEY, CUSTOM_MODEL, WA_PAIRING_NUMBER, WA_DEV_NUMBER
jumlah aktif: 5
wajib hilang: (tidak ada)
ada komentar pusing? bersih
```

## 4. Hasil uji

| Item | Hasil |
|---|---|
| `jalankan-semua-uji.cmd` | **1633 cek lolos / 0 gagal / 6 dilewati**, 27 berkas |
| Sebelum sesi ini | 1582 / 0 / 6, 25 berkas |
| `vite build` | sukses |
| `pack.cmd` | `pterodactyl-upload-2026-12-05.zip`, 511,2 KB, 15 entri |
| Boot dari zip di folder bersih | server listening, `data/` terbentuk sendiri |
| Parser flag di boot nyata | `TRUE` dan `1` menyalakan; allowlist/token kosong berhenti dengan pesan jelas |

## 5. Yang belum diuji

- **Telegram sungguhan**: belum ada token/chat ID nyata di sesi ini. Yang terbukti hanya
  keputusan nyala/mati dan pesan console, bukan kirim/terima pesan.
- **Panel Pterodactyl**: belum dijalankan setelah perubahan ini.
- **P2c/P2d/P2e** (status channel di `status_sistem`, log khusus 409, proses update paralel)
  belum dikerjakan — sengaja ditinggal untuk sesi berikutnya.

## 6. File yang berubah

| Berkas | Perubahan |
|---|---|
| `src/kirim/transport.ts` | `polaTujuanSiap()` |
| `src/memori.ts` | `ambilOutbox(batas, pola?)` dengan penyaringan SQL |
| `src/kirim/antrean.ts` | pakai penyaringan |
| `src/channels/telegram.ts` | `telegramAktif()`, allowlist/token kosong = tidak start |
| `.env.example` | dipisah wajib/opsional, 5 baris aktif |
| `pack-upload.ps1` | BACA-INI + ENV-CONTOH disamakan |
| `test/uji-antrean-blokir.mjs` | baru, 14 cek |
| `test/uji-telegram-flag.mjs` | baru, 34 cek |
| `test/jalankan-semua-uji.cmd` | dua uji baru didaftarkan |
| `docs/STATUS.md`, `docs/NEXT-SESSION-TELEGRAM.md` | status + sisa pekerjaan |

Tidak ada dependency baru. Tidak ada perubahan skema database.

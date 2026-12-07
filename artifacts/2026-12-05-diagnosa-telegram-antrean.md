# Diagnosa Telegram + temuan blokir antrean (2026-12-05)

**Sesi ini tidak mengubah kode.** Isinya diagnosa, bukti, dan rencana sesi berikutnya.
Prompt kerja: `docs/NEXT-SESSION-TELEGRAM.md`.

## 1. Log baileys `Timed Out` bukan penyebabnya

Log di panel:

```
class: "baileys", msg: "unexpected error in 'init queries'",
"Timed Out" ... executeInitQueries ... fetchProps
```

Di `baileys/lib/Socket/chats.js` pemicunya dibungkus:

```js
executeInitQueries().catch(error => onUnexpectedError(error, 'init queries'));
```

Jadi hanya dicatat ke logger. Socket **tidak** ditutup. Putus sungguhan ditandai berbeda:
`[wa] terputus (kode n), sambung ulang dalam n ms`.

Fungsi `executeInitQueries` menanyakan daftar chat/kontak setelah handshake. Di jaringan lambat
(panel jauh dari server WhatsApp) ini bisa melewati 60 detik bawaan `defaultQueryTimeoutMs` dan
memunculkan baris itu, lalu selesai sendiri.

**Kesimpulan:** aman diabaikan, tidak berhubungan dengan Telegram.

## 2. Kenapa bot Telegram diam — 3 tersangka

### T1. Parser flag tidak konsisten (paling mungkin)

`src/channels/telegram.ts:316`

```ts
if (process.env.TELEGRAM_ENABLED !== 'true') { ...; return; }
```

Flag lain menerima `1 / true / ya` tanpa peduli huruf besar-kecil:

| Flag | Lokasi | Parser | `TRUE` | `1` | `ya` |
|---|---|---|---|---|---|
| `DEVTOOLS_ENABLED` | `agents/agent.ts:130` | `/^(1\|true\|ya)$/i` | jalan | jalan | jalan |
| `BACKUP_ENABLED` | `backup/tujuan.ts:47` | idem | jalan | jalan | jalan |
| `BUKU_ENABLED` | `buku/db.ts:22` | idem | jalan | jalan | jalan |
| **`TELEGRAM_ENABLED`** | `channels/telegram.ts:316` | `!== 'true'` | **mati** | **mati** | **mati** |

Kalau panel diisi `TELEGRAM_ENABLED=TRUE` atau `=1`, channel mati, dan satu-satunya jejak di
console adalah `[tg] dimatikan lewat TELEGRAM_ENABLED` — terbaca seperti sengaja dimatikan.

### T2. Allowlist kosong menolak semua, bukan gagal-jelas

`chatDiizinkan()` membaca `TELEGRAM_ALLOWED_CHAT_IDS` (pisah koma). Kalau kosong:

- polling tetap dinyalakan (hanya satu `warn` saat start);
- setiap pesan ditolak;
- console: `[tg] chat <id> tidak ada di TELEGRAM_ALLOWED_CHAT_IDS; diabaikan`;
- dari sisi user: bot diam total, tanpa pesan galat.

Chat ID harus **angka** (mis. `123456789`), bukan `@username`, bukan nomor HP.

### T3. Update diproses serial

`prosesDaftarUpdate` melakukan `await prosesUpdate(...)` di dalam `for`, masing-masing dibatasi
4 menit. Satu pesan yang menggantung menahan semua pesan sesudahnya.

## 3. Temuan lebih serius: antrean kirim bisa membeku

Bukan soal Telegram, tapi ketemu saat memeriksanya. Menyangkut WhatsApp sehari-hari.

`src/memori.ts:482`

```sql
SELECT ... FROM outbox WHERE terkirim IS NULL ORDER BY id ASC LIMIT 20
```

`src/kirim/antrean.ts:193-194` melewati tujuan tanpa pengirim:

```ts
if (!pengirimTeks(kelompok.tujuan) && !pengirimBerkas(kelompok.tujuan)) continue;
```

Baris itu tidak ditandai terkirim dan **tetap memakan jatah 20**.

### Bukti (uji nyata; berkas uji sudah dihapus)

Skenario: 25 baris `tg:999` (tidak ada transport Telegram) + 1 pesan WhatsApp masuk terakhir.

```
LULUS  total menunggu                                 -> 26
GAGAL  pesan WhatsApp terkirim walau ada 25 baris tg: -> []
GAGAL  isi yang terkirim benar
LULUS  antrean hanya melihat 20 baris pertama         -> ["tg:999"]
```

**Artinya:** notifikasi dev, pengingat, rekap, slip, dan balasan WhatsApp bisa tertahan
selamanya di belakang baris yang tujuannya tidak pernah bisa dikirim.

### Bagaimana baris seperti itu muncul

Telegram pernah dinyalakan → user mengirim pesan → agent membalas → `antreKirim('tg:<id>')`
menulis baris `outbox`. Kalau pengiriman tidak pernah berhasil (token salah, polling mati), baris
itu tetap `terkirim IS NULL`. Setelah `TELEGRAM_ENABLED` dimatikan, transport `telegram` tidak
pernah didaftarkan, jadi barisnya **tidak akan pernah** terkirim dan tidak pernah dibersihkan:
`bersihkanOutbox(7)` hanya menghapus baris yang **sudah** terkirim.

Risiko: kalau di `agent.db` server sudah ada ≥20 baris `tg:`, balasan WhatsApp **berhenti total**
tanpa pesan galat.

## 4. Devtools untuk nomor dev — sudah sesuai permintaan

`src/agents/agent.ts:137`

```ts
const admin = user && (jid === jidDev() || jid === jidTelegramDev());
```

Tool admin (termasuk 9 tool devtools) hanya dipasang bila JID percakapan = `WA_DEV_NUMBER`.
Nomor lain tidak menerima tool itu dan model tidak melihatnya. Jadi permintaan user **sudah
terpenuhi** di WhatsApp.

Satu-satunya syarat tambahan: `DEVTOOLS_ENABLED=true`. Kalau user mau devtools langsung tersedia
untuk nomor dev tanpa flag, itu perubahan kecil di `devtoolsAktif()` — usulan, bukan permintaan.

## 5. Keputusan user sesi ini

- Telegram **cukup dimatikan lewat flag**. Tidak ada kode yang dihapus; 44 cek
  `uji-telegram-polling.mjs` tetap utuh; bisa dinyalakan lagi kapan saja.
- Pekerjaan lanjutan (T1–T3, blokir antrean, devtools otomatis) dikerjakan **sesi berikutnya**.
- Devtools nomor dev: perilaku sekarang sudah cocok.

## 6. Status verifikasi

| Hal | Status |
|---|---|
| Log baileys bukan penyebab | terbukti dari source baileys 6.7.24 |
| Parser `TELEGRAM_ENABLED` ketat | terbukti dari source |
| Allowlist kosong tidak menggagalkan start | terbukti dari source |
| Blokir antrean 20 baris | terbukti dengan uji nyata (§3) |
| Penyebab Telegram gagal **di panel** | **belum terbukti**; perlu log panel |
| Perbaikan apa pun di laporan ini | **belum dikerjakan** |
| Uji penuh | tidak dijalankan: kode tidak berubah, jadi angka 1582 tetap berlaku |

## 7. Cara memastikan penyebab di panel

Minta user menyalin console setelah boot, lalu cari:

| Yang terlihat | Artinya |
|---|---|
| `[tg] dimatikan lewat TELEGRAM_ENABLED` | nilainya bukan `true` persis → T1 |
| `[tg] long polling aktif` tapi bot diam | allowlist salah/kosong → T2 |
| `[tg] galat polling ... 409` | dua proses memakai token yang sama |
| `[tg] TELEGRAM_ALLOWED_CHAT_IDS kosong` | allowlist tidak diisi |

Untuk blokir antrean, periksa `data/agent.db`:

```sql
SELECT tujuan, COUNT(*) FROM outbox WHERE terkirim IS NULL GROUP BY tujuan;
```

Baris dengan awalan `tg:` dan jumlah besar = calon penyebab WhatsApp diam.

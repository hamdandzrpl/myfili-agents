# Rancangan: Backup, Pemulihan, Autobackup, Reset Keras, Devtools, Antrean Kirim, Channel Telegram

Status: **usulan v2, belum ada kode yang diubah.**
Tanggal: 2026-12-05
Sesi ini **hanya perencanaan**; pengerjaan di sesi berikutnya.

---

## 0. Keputusan yang sudah diambil user

| Pertanyaan | Jawaban (final) |
|---|---|
| Arti "5 detik" pada antrean | **Jarak minimum 5 detik antar pesan + gabung pesan beruntun** — dikonfirmasi |
| Tujuan autobackup | **Lokal + Telegram saja.** R2 **dibatalkan** (lihat §6.0) — dikonfirmasi |
| Telegram sebagai channel chat | **Ya, sekalian** — dikonfirmasi |
| Cara channel Telegram | **Long polling Bot API**, bukan webhook — dikonfirmasi |
| Jumlah sesi kerja | **3 sesi** (bukan 8) — dikonfirmasi |
| Backup mencakup data keuangan/auth/user | Ya — lihat §2 |
| Bentuk berkas backup | Terpisah di dalam paket; ditambah mode folder tanpa enkripsi |

---

## 1. Prinsip yang dipegang

1. **Tidak menambah dependency.** ZIP writer sudah ada (`src/buku/ekspor/zip.ts`, `node:zlib`),
   enkripsi `node:crypto`, HTTP `fetch` bawaan Node. Telegram dipakai lewat Bot API langsung.
2. **Tidak ada logika bot.** Modul menyediakan aksi; model memutuskan kapan memanggil.
3. **Fail closed.** Ragu → batal, bukan lanjut.
4. **Tidak ada penghapusan seketika.** Semua yang merusak data lewat pratinjau, kode sekali
   pakai, dan pemindahan ke folder sampah.
5. **Rahasia tidak pernah keluar.** `.env` tidak pernah masuk paket, tidak masuk log, tidak
   pernah dikembalikan tool.
6. **Build lokal, server tanpa shell.** Yang jalan sebelum runtime Flue ditulis `.mjs` biasa.

---

## 2. Peta data: apa yang dianggap state

| Path | Isi | Dibangun ulang? | Ikut backup |
|---|---|---|---|
| `data/flue.db` | percakapan agent (Flue runtime) | tidak | ya |
| `data/agent.db` | profil, arsip FTS5, permintaan, outbox, galat, `tugas`, `job` | tidak | ya |
| `data/pembukuan.db` | usaha, akun, jurnal, periode, faktur, **gaji**, audit | tidak | ya |
| `auth_state/` | kredensial sesi WhatsApp | tidak (pairing ulang) | ya, **terenkripsi** |
| `data/ekspor/` | hasil laporan (turunan) | bisa | opsional |
| `data/masuk/` | CSV/XLSX kiriman user | tidak (asal user) | opsional |
| `data/backup/` | paket backup | — | **tidak** |
| `data/restore/` | paket menunggu dipulihkan | — | **tidak** |
| `data/ctl/` | flag kendali | — | **tidak** |
| `.env` | API key, nomor, token | tidak, **rahasia** | **tidak pernah** |
| `dist/`, `node_modules/` | hasil build | ya | tidak |

**Catatan penting:** backup bersifat **per-server**, bukan per-user. Ketiga DB adalah satu
berkas utuh. "Backup data satu pengguna" adalah fitur lain (ekspor per `jid`), dicatat di §13
sebagai rencana terpisah, bukan bagian paket ini.

---

## 3. Modul baru

```
flue/apps/agent/
  src/backup/
    paket.ts        # manifest, kumpulkan berkas, ZIP, verifikasi
    enkripsi.ts     # scrypt + AES-256-GCM (format BKP1)
    salinan.ts      # VACUUM INTO per DB + quick_check + hitung baris
    tujuan.ts       # antarmuka tujuan (lokal/telegram)
    tujuan-telegram.ts
    jadwal.ts       # job harian/mingguan/bulanan + retensi
    pulihkan.ts     # validasi, pratinjau, staging
    reset.ts        # reset keras (pindah ke sampah)
  src/kirim/
    antrean.ts      # satu-satunya jalur kirim: jeda 5 dtk + gabung
    transport.ts    # pemilih transport berdasarkan awalan JID
  src/channels/
    telegram.ts     # long polling Bot API, tanpa dependency
  src/devtools/
    status.ts, aksi.ts, berkas.ts
  src/tools/backup.ts
  src/tools/devtools.ts
  pulihkan-boot.mjs  # dipanggil boot.mjs SEBELUM dist/server.mjs
```

File lama yang disentuh: `boot.mjs`, `src/app.ts`, `src/server.ts`,
`src/agents/agent.ts`, `src/channels/whatsapp.ts`, `src/notifikasi.ts`, `src/jadwal.ts`,
`src/buku/berkas.ts`, `src/memori.ts` (tabel `kirim`), `.env.example`, `docs/`.

---

## 4. Fitur 1 — Paket backup terstruktur

### Isi paket

```
manifest.json
data/agent.db
data/pembukuan.db
data/flue.db
auth_state/creds.json
auth_state/app-state-sync-key-*.json
...
```

`manifest.json`:

```json
{
  "versi_paket": 1,
  "dibuat": "2026-12-05T19:40:12+07:00",
  "mode": "lengkap",
  "dengan_auth": true,
  "app": { "nama": "agent-flue", "versi": "0.1.0" },
  "skema": { "agent": 0, "pembukuan": 5 },
  "berkas": [{ "nama": "data/pembukuan.db", "ukuran": 412672, "sha256": "…" }],
  "ringkas_db": {
    "agent": { "profil": 3, "arsip": 812, "outbox": 0, "tugas": 1 },
    "pembukuan": { "usaha": 2, "jurnal": 140, "jurnal_baris": 291, "pengguna": 4 }
  },
  "catatan": "tanpa .env, tanpa data/masuk, tanpa data/ekspor"
}
```

`ringkas_db` dipakai saat pemulihan: "backup punya 140 jurnal, sekarang 12". Tanpa ini
pratinjau buta.

### Empat mode

| Mode | Bentuk | Isi | Untuk |
|---|---|---|---|
| `ringkas` | satu `.abk` terenkripsi | 3 DB | rutin harian, kecil |
| `lengkap` | satu `.abk` terenkripsi | 3 DB + `auth_state/` | sebelum rilis/reset, mingguan |
| `folder` | direktori, **tanpa enkripsi** | 3 DB + manifest | diperiksa manusia lewat File Manager / SQLite viewer |
| `+media` | tambahan pada mode mana pun | `data/masuk`, `data/ekspor` | atas permintaan, sadar ukurannya |

`folder` menjawab "file terpisah": hasilnya
`data/backup/2026-12-05-1940/{manifest.json, agent.db, pembukuan.db, flue.db}` — tiap berkas
bisa dibuka sendiri, tanpa alat apa pun.

### Cara menyalin DB tanpa menghentikan proses

- `agent.db`, `pembukuan.db`: `VACUUM INTO` dari koneksi yang sudah ada (pola terbukti di
  `backupBuku()`).
- `flue.db`: koneksi baca terpisah (`new DatabaseSync(path, { readOnly: true })`) lalu
  `VACUUM INTO`. WAL mengizinkan pembaca bersamaan.
- Sesudah disalin: `PRAGMA quick_check` pada salinan + hitung baris tabel kunci. Gagal →
  paket dibatalkan, tidak ada berkas setengah jadi.

### Enkripsi

```
[4 byte "BKP1"][16 salt][12 IV][ciphertext + 16 tag]
```

scrypt N=2^15, r=8, p=1, AES-256-GCM. Kunci dari `BACKUP_PASSPHRASE` atau `data/.backup-key`.
Mode `lengkap` **wajib** enkripsi (berisi auth). Mode `folder` sengaja tanpa enkripsi —
karena itu tidak boleh memuat `auth_state/`, dan tetap diblokir dari pengiriman WhatsApp.

---

## 5. Fitur 2 — Impor / pemulihan (dua tahap + saat boot)

`flue.db` dipegang runtime Flue. Menimpa DB yang terbuka = korupsi. Jadi:

```
rencana_pulihkan(berkas)  -> validasi + pratinjau + kode 6 karakter (10 menit)
terapkan_pulihkan(kode)   -> ekstrak ke data/restore/<stamp>/ (data sekarang TIDAK disentuh)
<restart>                 -> pulihkan-boot.mjs menukar berkas, lalu server start
```

### `rencana_pulihkan`
1. Buka paket (dekripsi bila perlu), baca manifest.
2. Tolak kalau `versi_paket` tak dikenal, atau `skema.pembukuan` > `user_version` aplikasi
   (DB lama boleh, DB dari masa depan tidak).
3. Verifikasi `sha256` setiap entri — satu saja beda → tolak.
4. Bandingkan `ringkas_db` dengan keadaan sekarang, tampilkan ringkasan.
5. Simpan kode di `data/ctl/konfirmasi.json`: sekali pakai, 10 menit, terikat ke
   sha256 paket + JID peminta.

### `terapkan_pulihkan`
- Wajib kode yang cocok.
- Ekstrak ke `data/restore/<stamp>/` (path entri disanitasi + tolak `..`).
- Tulis `data/restore/rencana.json`.
- Balas: "siap, perlu restart untuk berlaku". Sampai restart, nol perubahan.

### `pulihkan-boot.mjs` (sebelum runtime Flue)
1. Tidak ada `rencana.json` → selesai, nol biaya.
2. `data/` sekarang di-`rename` ke `data/.sebelum-pulih-<stamp>/`.
3. Salin berkas dari staging ke posisi aslinya.
4. `dengan_auth` → `auth_state/` lama dipindah, yang baru disalin. Kalau tidak, biarkan.
5. Tulis `data/restore/laporan.json`, hapus `rencana.json`.
6. Gagal di tengah → balikkan folder lama. All-or-nothing.
7. App hidup → `laporan.json` dibaca sekali → dev menerima hasil.

`boot.mjs` hanya menambah satu baris: `await import('./pulihkan-boot.mjs')` sebelum
`import('./dist/server.mjs')`, dibungkus `try/catch` supaya kegagalan pemulihan tidak
mematikan server.

---

## 6. Fitur 3 — Autobackup

### 6.0 Kenapa R2 dibatalkan

R2 bukan fitur, ia hanya **lokasi salinan ketiga**. Dengan lokal + Telegram, sudah ada dua
salinan, dan keduanya menutup kebutuhan yang berbeda:

| Salinan | Menyelamatkan dari | Cepat dipulihkan? |
|---|---|---|
| Lokal (`data/backup/`) | data rusak, salah hapus, reset, migrasi gagal | ya, detik |
| Telegram | panel reinstall, server hilang, disk mati | menit (unduh lalu unggah balik) |

Yang **tidak** bisa dilakukan lokal: reinstall panel menghapus `/home/container`, jadi
`data/backup/` ikut hilang. Itu satu-satunya alasan backup keluar server ada. Telegram sudah
menutup celah itu.

R2 baru berguna kalau butuh salah satu dari ini:
- **Object Lock** — arsip tidak bisa dihapus bahkan oleh pemilik kredensial.
- **Berkas > 50 MB** — Telegram membatasi unggahan bot.
- **Independen dari akun Telegram** — kalau akun kena limit/blokir.

Tiga hal itu belum dibutuhkan sekarang, dan harganya: aktivasi butuh payment method, SigV4
~100 baris, dan satu titik gagal lagi. Jadi **R2 keluar dari rencana**. Karena `tujuan.ts`
adalah antarmuka, menambahkannya nanti tidak membongkar apa pun (lihat §13).

### 6.1 Antarmuka netral

```ts
type TujuanBackup = {
  nama: string;
  siap(): boolean;
  kirim(berkas: { nama: string; data: Buffer }): Promise<{ ok: boolean; alasan?: string }>;
};
```

Dua implementasi: `lokal` (selalu siap, nol konfigurasi) dan `telegram` (butuh token + chat id).

### 6.2 Telegram (fase utama)

`POST https://api.telegram.org/bot<token>/sendDocument` dengan `FormData` + `Blob`.
Nol dependency. Batas 50 MB → paket di atas 45 MB tetap lokal dan dev diberi tahu.

### 6.3 R2 — dibatalkan, dicatat untuk nanti

Kalau suatu saat dibutuhkan (lihat §6.0), ini desain yang aman:

- R2 = **bucket** (object storage kompatibel S3): nama bucket + objek berkey.
- Kuota 10 GB dihitung dari **byte yang sedang tersimpan**, bukan yang pernah lewat. Berkas
  dihapus → kuota kembali. **Tapi** kalau versioning menyala, versi lama tetap dihitung;
  wajib pasang lifecycle rule untuk membuang versi lama.
- **Token tulis-saja**: izin `PutObject` + `ListBucket`, **tanpa** `DeleteObject`. Kalau
  kredensial bocor, arsip lama tidak bisa dihapus penyerang.
- **Object Lock** 30–90 hari: berkas tidak bisa ditimpa/dihapus dalam jendela itu.
- **Lifecycle rule** yang menghapus otomatis sesuai retensi — pembersihan tidak bergantung
  pada kode kita yang mungkin gagal.
- Enkripsi sisi klien (sudah) + enkripsi R2 bawaan. Dua lapis.
- Satu salinan "dingin" per bulan disimpan selamanya sebagai titik pulih jangka panjang.

Ukuran realistis: ~500 KB/hari → ~180 MB/tahun. 10 GB cukup puluhan tahun dengan retensi wajar.


### 6.4 Jadwal (memakai `src/jadwal.ts` yang sudah ada)

| Job | Waktu | Isi |
|---|---|---|
| `backup-harian` | 02:00 | `ringkas`, retensi 7 |
| `backup-mingguan` | Minggu 02:30 | `lengkap`, retensi 4 |
| `backup-bulanan` | tgl 1, 03:00 | `lengkap`, retensi 3 |
| `rawat-backup` | 04:00 | buang sesuai kebijakan; **tidak pernah** buang paket terbaru yang lolos verifikasi |

Tanpa panggilan model. Semua keputusan deterministik.

### 6.5 Urutan wajib

1. Tulis → 2. Verifikasi (buka ulang, cocokkan sha256, `quick_check`) → 3. Baru hapus yang lama.
Gagal verifikasi → paket ditandai `.rusak`, tidak dihitung retensi, dev diberi tahu.
Penjaga disk: sisa < 500 MB → batalkan, beri tahu dev.

---

## 7. Fitur 4 — Reset keras

Yang dihapus: seluruh `data/` **kecuali** `auth_state/`.

### Empat lapis pengaman
1. **Hanya nomor dev** — tool dipasang hanya untuk `admin`, gerbang diulang di dalam `run`.
2. **Frasa literal** `HAPUS SEMUA DATA` — bukan "ya", bukan "hapus".
3. **Kode sekali pakai** dari `rencana_reset`, berlaku 10 menit, menampilkan apa yang akan hilang.
4. **Pindahkan, jangan hapus** — `data/` di-`rename` ke `data/.sampah-<stamp>/`. Satu rename
   membatalkan segalanya. Isi sampah dibuang job `rawat-sampah` setelah 7 hari.

### Tambahan
- **Backup `lengkap` wajib** dan harus lolos verifikasi sebelum reset. Gagal → reset batal.
- **Batas laju** 1×/24 jam (`data/ctl/reset-terakhir.json`).
- **Audit** dicatat sesudah data baru dibuat, plus pesan ke dev berisi sidik paket backup.
- **Jalur non-model**: `POST /dev/reset` digerbangi `AGENT_TOKEN` + header `x-kode-reset`.
  Endpoint **tidak** menghapus langsung — hanya menulis `data/ctl/reset-diminta.json`.
  Reset terjadi saat boot, sehingga proses yang memegang DB tidak menimpa dirinya sendiri.

---

## 8. Fitur 5 — Devtools untuk model

Semua hanya untuk `admin`, semua tercatat.

| Tool | Fungsi | Gerbang |
|---|---|---|
| `status_sistem` | uptime, RAM, ukuran + jumlah baris tiap DB, status WA/Telegram, job terakhir, mtime build, sisa disk | — |
| `diagnosa` | `quick_check` tiap DB, outbox menumpuk, galat 24 jam, `auth_state` ada/tidak, daftar env yang **ada** (nama saja) | — |
| `backup_sekarang` | buat paket (mode + enkripsi) | — |
| `daftar_backup` | paket lokal + status verifikasi + umur | — |
| `rencana_pulihkan` / `terapkan_pulihkan` | §5 | kode |
| `rencana_reset` / `reset_data` | §7 | frasa + kode |
| `restart_server` | hitung mundur 30–300 dtk (default 60), alasan wajib, pesan hitung mundur ke dev | dev |
| `batal_restart` | batalkan hitung mundur | dev |
| `matikan_server` | tulis `data/ctl/mati.json`; boot berikutnya tidak menyalakan channel | dev |
| `jalan_job` | jalankan satu job jadwal sekarang | dev |
| `bersihkan_berkas` | pratinjau + hapus `data/masuk`/`data/ekspor` lebih tua dari N hari | kode |

### Hitung mundur yang tidak menggantung
Disimpan di `data/ctl/aksi.json` (`{jenis, jatuh_tempo, alasan}`), bukan hanya `setTimeout`.
Kalau proses mati di tengah hitung mundur, saat boot berikutnya aksi itu **dibatalkan**
(bukan dilanjutkan) dan dev diberi tahu. Ini mencegah boot loop.

### Penjaga boot-loop (wajib)
`data/ctl/boot.json` menyimpan `{terakhir, beruntun}`. Proses hidup < 90 dtk lalu mati lagi →
`beruntun++`. `beruntun >= 3` → `restart_server` dan `matikan_server` dinonaktifkan untuk boot
itu, console menulis `[dev] boot loop terdeteksi; devtools restart dimatikan`. Tanpa ini satu
perintah salah bisa membuat server mati-hidup selamanya.

### Yang sengaja TIDAK dibuat
- **Tool mengubah `.env`** — jalan terpendek ke kebocoran kunci.
- **Tool shell bebas** — server tidak punya shell; menambahkannya membuang semua batas.

---

## 9. Fitur 6 — Antrean kirim (anti-spam) — **keputusan: jeda 5 dtk + gabung**

### Temuan dari source

Ada **dua jalur kirim terpisah** sekarang:
- Balasan agent dikirim **langsung** di `whatsapp.ts`:
  `for (const bagian of potong(...)) await sock.sendMessage(...)` — **tanpa jeda**.
- Antrean `notifikasi.ts` punya `JEDA_KIRIM_MS = 1500`, tapi itu interval pemeriksa,
  bukan jarak antar pesan per chat.

Jadi menambal satu tempat tidak berpengaruh. Keduanya harus lewat **satu modul**.

### Tiga lapis

**Lapis 1 — gabung pesan masuk (paling penting).**
User mengetik 10 pesan beruntun → bot **tidak** menjawab 10 kali.

```
buffer per JID: { teks[], lampiran[], timerGabung, waktuPesanPertama }
- pesan masuk -> push, reset timer 4 dtk (maks tunggu 12 dtk dari pesan pertama)
- timer habis -> gabung teks dengan "\n\n" -> SATU klien.send
- arsip: tiap pesan tetap diarsipkan saat masuk (riwayat utuh)
- indikator mengetik baru menyala saat pemrosesan mulai
```

Ini menghilangkan burst di sumbernya, menghemat panggilan model, dan membuat balasan
lebih enak dibaca. Lapis 2 dan 3 jadi jarang aktif — persis yang diinginkan.

**Lapis 2 — jeda minimum antar pesan keluar, per chat.**
```
- satu antrean per tujuan, `terakhirKirim` disimpan di memori + tabel `kirim`
- KIRIM_JEDA_MS default 5000
- teks yang menunggu untuk tujuan yang sama digabung "\n\n" (maks 4000 char, potong di baris)
- berkas TIDAK digabung: dikirim sendiri, tetap kena jeda
- batas antrean 20 item; batas tunggu total 5 menit lalu kirim apa adanya
- setelah kirim, catat `terakhirKirim` supaya restart tidak memicu burst
```

**Lapis 3 — batas global.** Maks 1 pesan/detik di semua chat, dan maks 30 pesan/menit.
Mencegah ledakan kalau banyak chat aktif bersamaan.

### Perubahan struktur

- `src/kirim/antrean.ts` — pengganti peran `prosesAntrean()` di `notifikasi.ts`.
- `src/kirim/transport.ts` — registry pengirim per awalan JID:
  `@s.whatsapp.net|@lid|@c.us` → WhatsApp, `tg:` → Telegram.
- `notifikasi.ts` menjadi pembungkus tipis di atas antrean baru (API publiknya tetap, supaya
  pemanggil lama tidak berubah).
- `whatsapp.ts` tidak lagi memanggil `sock.sendMessage` untuk balasan agent — menyerahkan ke
  antrean.
- Tabel baru `kirim (tujuan PRIMARY KEY, terakhir TEXT)` di `agent.db` untuk ketahanan restart.
  Skema `agent.db` tidak memakai `user_version`, jadi cukup `CREATE TABLE IF NOT EXISTS`.

### Yang perlu diwaspadai
- **Berkas tidak boleh digabung** dan tidak boleh didahulukan melewati antrean teks tanpa jeda.
- Kalau penggabungan teks membuat pesan melebihi 4000 char, potong di batas baris — jangan
  memotong di tengah kata.
- Antrean harus **tahan restart**: kalau proses mati, `terakhirKirim` di tabel mencegah
  burst tepat setelah boot.
- Jujur: baileys bukan library resmi dan heuristik banned WhatsApp tidak dipublikasikan.
  Jeda + penggabungan **mengurangi** risiko, tidak menghilangkan.

---

## 10. Fitur 7 — Channel Telegram

### Kenapa bukan blueprint `flue add channel telegram`

Blueprint resmi memakai `@flue/telegram` + `grammy` dan **webhook HTTPS publik**. Dua
penghalang nyata untuk panel ini:

1. **Telegram hanya menerima webhook di port 443, 80, 88, atau 8443.** Panel memberi
   `IP:port` acak, biasanya bukan salah satu port itu.
2. Webhook butuh sertifikat TLS valid. Panel tidak menyediakannya; `cloudflared` tidak bisa
   dijalankan (tidak ada shell).
3. Blueprint memakai `dispatch()`, yang di proyek ini pernah gagal
   (`target agent is not registered`) karena modul agent ter-bundle dua kali.

### Desain yang dipakai: long polling lewat `fetch`

```
src/channels/telegram.ts
- env: TELEGRAM_ENABLED, TELEGRAM_BOT_TOKEN, TELEGRAM_DEV_CHAT_ID,
       TELEGRAM_ALLOWED_CHAT_IDS (daftar, pisah koma)
- loop: GET /bot<token>/getUpdates?offset=<n>&timeout=30&allowed_updates=["message"]
- offset disimpan di tabel `job` (nama 'tg:offset') -> tidak ada skema baru
- pesan -> jid sintetis `tg:<chatId>` -> route HTTP /agents/agent/<encoded>
  (pola yang SAMA dengan channel WhatsApp, jadi tidak menyentuh dispatch)
- balasan -> POST /bot<token>/sendMessage, dipotong 4096 char
- gambar -> getFile + unduh -> lampiran base64 (batas 14 MB seperti WhatsApp)
- dokumen CSV/XLSX -> getFile + unduh -> simpanBerkasMasuk (batas 20 MB Bot API)
```

Nol dependency, tidak butuh domain, tidak butuh HTTPS, jalan di balik NAT panel.

### Dampak ke kode yang ada

| Bagian | Perubahan |
|---|---|
| `agent.ts` `jidWhatsApp()` | terima awalan `tg:` supaya tool memori/pengingat ikut jalan |
| `agent.ts` admin | `admin = jid === jidDev() \|\| jid === jidTelegramDev()` |
| `notifikasi.ts` `jidDev()` | tetap WhatsApp; tambah `jidTelegramDev()` |
| `src/kirim/transport.ts` | rute `tg:` → Telegram |
| `jadwal.ts` | pengingat dari Telegram tersimpan sebagai `tg:123`, terkirim lewat transport yang benar — **tanpa perubahan di jadwal** |
| `server.ts` | tidak berubah (channel Telegram memanggil route HTTP internal) |

### Keamanan (wajib)

Chat ID Telegram **bukan** nomor telepon. Siapa pun yang menemukan bot bisa mengirim pesan.
Jadi:
- `TELEGRAM_ALLOWED_CHAT_IDS` wajib diisi. Kosong → channel menolak semua, console memberi
  peringatan.
- Chat di luar daftar: dicatat, **tidak** diproses, tidak dibalas.
- Bot Telegram yang dipakai untuk backup **harus berbeda** dari bot chat, atau minimal
  `TELEGRAM_CHAT_ID` (tujuan backup) dikunci ke chat pribadi dev.

---

## 11. Gerbang keamanan (ringkas)

| Aksi | Dev | Frasa | Kode 10 mnt | Backup dulu | Batas laju |
|---|---|---|---|---|---|
| backup | ya | — | — | — | 20/jam |
| pulihkan | ya | — | ya | otomatis saat boot | 3/jam |
| reset | ya | `HAPUS SEMUA DATA` | ya | wajib | 1/24 jam |
| restart | ya | — | — | — | 5/jam |
| matikan | ya | — | — | — | 5/jam |
| bersihkan berkas | ya | — | ya | — | 5/jam |

Kunci laju di `data/ctl/laju.json` (dihapus saat reset).

---

## 12. Env baru

```dotenv
# --- Backup ---
BACKUP_ENABLED=true
BACKUP_PASSPHRASE=
BACKUP_TUJUAN=lokal,telegram     # lokal | telegram (pisah koma). R2 tidak dipakai.
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=

# --- Devtools ---
DEVTOOLS_ENABLED=false

# --- Antrean kirim ---
KIRIM_JEDA_MS=5000
KIRIM_GABUNG_MS=4000

# --- Channel Telegram ---
TELEGRAM_ENABLED=false
TELEGRAM_DEV_CHAT_ID=
TELEGRAM_ALLOWED_CHAT_IDS=
```

`DEVTOOLS_ENABLED=false` by default: tool restart/matikan di produksi adalah risiko yang tidak
perlu sampai penjaga boot-loop terbukti.

---

## 13. Rencana terpisah (dicatat, belum dikerjakan)

- **Ekspor data per pengguna** (user minta datanya sendiri): menyaring `profil`, `arsip`,
  `tugas` berdasarkan `jid`, dan tabel pembukuan berdasarkan `usaha_id`/`pengguna`. Berbeda
  dari backup server. Perlu desain sendiri karena relasi antar tabel pembukuan cukup dalam.
- **Rate limit ekspor** (sudah tercatat belum ada di `STATUS.md`).
- **R2 / object storage** (dibatalkan untuk sekarang, lihat §6.0). Kalau nanti dibutuhkan:
  implementasikan `TujuanBackup` ketiga di `src/backup/tujuan-r2.ts` dengan SigV4
  `node:crypto`. Tidak ada modul lain yang perlu berubah — itu alasan antarmuka dibuat.
  Gunakan token tulis-saja, Object Lock, dan lifecycle rule.

---

## 14. Skenario uji

| Berkas | Yang dibuktikan |
|---|---|
| `uji-backup-paket.mjs` | manifest lengkap, sha256 cocok, `quick_check` lolos; mode `lengkap` tanpa kunci ditolak |
| `uji-backup-enkripsi.mjs` | passphrase salah → gagal; isi paket tidak memuat `SQLite format 3` |
| `uji-backup-folder.mjs` | mode folder menghasilkan berkas terpisah yang bisa dibuka SQLite |
| `uji-backup-pulih.mjs` | buat → ubah → pulihkan → kembali; `.sebelum-pulih-*` ada; gagal di tengah → data lama utuh |
| `uji-backup-jadwal.mjs` | retensi tidak membuang paket terbaru; paket `.rusak` tidak dihitung |
| `uji-backup-tujuan.mjs` | `fetch` tiruan: sukses; gagal kirim tidak menghapus paket lokal; tujuan `lokal` selalu siap |
| `uji-reset.mjs` | tanpa frasa/kode ditolak; `auth_state` utuh; `.sampah-*` berisi data lama; reset kedua <24 jam ditolak |
| `uji-devtools-aksi.mjs` | hitung mundur tertulis; `batal_restart` bekerja; boot loop ≥3 mematikan devtools |
| `uji-boot-pulih.mjs` | jalankan `pulihkan-boot.mjs` di folder sementara |
| `uji-antrean-kirim.mjs` | jeda ≥5 dtk per chat; teks beruntun digabung; berkas tidak digabung; tahan restart |
| `uji-gabung-masuk.mjs` | 5 pesan dalam 4 dtk → satu `klien.send`; arsip tetap 5 baris |
| `uji-telegram-polling.mjs` | `fetch` tiruan: offset maju, duplikat diabaikan, chat di luar allowlist ditolak |

Semua tanpa jaringan.

---

## 15. Urutan pengerjaan

| Sesi | Isi | Hasil yang bisa diperiksa |
|---|---|---|
| **1 — Backup, Autobackup, Pemulihan** | `backup/{paket,enkripsi,salinan,tujuan,tujuan-telegram,jadwal,pulihkan}.ts`, `pulihkan-boot.mjs`, tool `backup_sekarang`/`daftar_backup`/`rencana_pulihkan`/`terapkan_pulihkan` | paket bisa dibuat, dibuka, dipulihkan; autobackup lokal+Telegram jalan |
| **2 — Reset keras + Devtools** | `backup/reset.ts`, `devtools/{status,aksi,berkas}.ts`, `POST /dev/reset`, penjaga boot-loop, tool devtools | reset tidak menyentuh auth; restart/matikan dengan hitung mundur |
| **3 — Antrean kirim + Channel Telegram** | `kirim/{antrean,transport}.ts`, gabung pesan masuk di `whatsapp.ts`, tabel `kirim`, `channels/telegram.ts` | jeda 5 dtk + gabung terbukti; bot menjawab di Telegram |

**Sesi 2 wajib setelah sesi 1** (reset memakai fungsi backup sesi 1).
**Sesi 3 independen**, tapi hanya sesi 3 yang boleh menyentuh `whatsapp.ts` dan
`notifikasi.ts`.

Setiap sesi: edit di `flue/apps/agent/` → `sync.cmd` → `vite build` → uji → laporan di
`artifacts/` → perbarui `docs/STATUS.md`.

### Pembagian uji per sesi

| Sesi | Berkas uji |
|---|---|
| 1 | `uji-backup-paket`, `uji-backup-enkripsi`, `uji-backup-folder`, `uji-backup-pulih`, `uji-backup-jadwal`, `uji-backup-tujuan`, `uji-boot-pulih` |
| 2 | `uji-reset`, `uji-devtools-aksi` |
| 3 | `uji-antrean-kirim`, `uji-gabung-masuk`, `uji-telegram-polling` |

Prompt siap tempel untuk ketiga sesi: `artifacts/2026-12-05-prompt-3-sesi.md`.

---

## 16. Risiko & yang belum terbukti

1. **`process.exit` untuk restart di Pterodactyl belum terbukti.** Perlu satu percobaan di
   panel. Sampai terbukti, anggap "restart" = "matikan + tekan Start".
2. **`VACUUM INTO` pada `flue.db` yang sedang dipakai runtime Flue** belum dicoba. Fallback:
   salin `flue.db` + `-wal` + `-shm` sebagai satu set. Harus diuji sebelum dianggap aman.
3. **Telegram long polling hanya boleh satu proses.** Kalau panel menjalankan dua instance,
   update akan terbagi. Perlu dicatat di dokumentasi deploy.
4. **Batas 50 MB Telegram** bisa berubah; kalau paket membesar, autobackup berhenti berhasil
   diam-diam. Laporan harian ke dev wajib, bukan opsional.
5. **Retensi bisa menghapus backup yang masih dibutuhkan.** Mitigasi: paket terbaru yang lolos
   verifikasi tidak pernah dihapus; penghapusan 24 jam setelah pengganti terverifikasi.
6. **Reset memindahkan `data/backup/` juga** (karena di dalam `data/`). Karena itu paket
   backup dikirim ke tujuan luar dulu kalau autobackup aktif.
7. **Enkripsi menghilangkan kemudahan debug.** Mode `folder` (tanpa auth) disediakan untuk itu.
8. **`TELEGRAM_ALLOWED_CHAT_IDS` kosong = channel mati.** Disengaja; lebih baik mati daripada
   bot terbuka untuk siapa saja.

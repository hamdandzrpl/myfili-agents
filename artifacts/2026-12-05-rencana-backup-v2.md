# Rencana perbaikan backup: LID, pengiriman 2 jam, dan impor yang benar-benar jalan

Tanggal: 2026-12-05. Sesi ini **planning saja**; tidak ada kode yang diubah.
Menggantikan versi pertama `artifacts/2026-12-05-rencana-perbaikan-backup-manual.md`.

## Ringkasan keputusan

| # | Masalah | Perbaikan | Ukuran |
|---|---|---|---|
| A | Tool admin tidak terpasang karena JID masuk berbentuk `@lid` | Normalkan JID masuk di channel pakai `senderPn` | ~20 baris |
| B | Berkas `.abk` hanya dikirim hari Minggu, jadi user tidak pernah dapat | Job `backup-kirim` tiap 2 jam: kirim paket baru yang belum terkirim | ~90 baris |
| C | `.abk` yang dikirim user ke bot **dibuang diam-diam** (impor tidak mungkin dari chat) | Terima `.abk` dari nomor dev, validasi, taruh di `data/backup/` | ~40 baris |
| D | "0.0 MB", agent tidak tahu `.abk` itu apa | Tampilkan KB; satu baris instruksi | ~5 baris |
| E | Diagnosis panel butuh tebak-tebakan | Log boot nomor dev (disamarkan) | ~5 baris |

---

## A. Apa itu LID dan kenapa itu akar masalahnya

**LID = Linked ID.** Alamat internal WhatsApp yang dipakai sejak fitur multi-device dan
*usernames*. Tujuannya menyembunyikan nomor telepon asli dari pihak lain. Bentuknya **bukan**
nomor telepon:

```
remoteJid (JID)      : 192837465019283@s.whatsapp.net   <- nomor telepon, lama
remoteJid (LID)      : 192837465019283@lid              <- alamat LID, baru
```

Yang bikin bingung: keduanya sama-sama "deretan angka + domain", panjangnya mirip. Bedanya hanya
domain di belakang `@`. Angka di `@lid` **bukan** nomormu, jadi tidak bisa dipakai untuk
mencocokkan `WA_DEV_NUMBER` maupun mengirim balasan.

Nomor aslinya tetap dikirim WhatsApp, tapi di tempat lain — `key.senderPn`
(`sandbox/node_modules/baileys/lib/Types/Message.d.ts:17-19`, terisi dari atribut stanza
`sender_pn` di `Utils/decode-wa-message.js`). Versi terpasang: `baileys 6.7.24`.

Jadi yang terjadi di panel:

```
pesan masuk  -> remoteJid = 192837465019283@lid
devJid(jid)  -> membandingkan dengan "62812…@s.whatsapp.net" -> tidak pernah sama
admin = false -> blok tool admin tidak dipasang (agent.ts:264)
model        -> tidak melihat backup_paket daftar_backup -> mengarang jawaban
```

Bukti bahwa env-mu sudah benar: teks `[BACKUP] …` **sampai** di WhatsApp. Artinya `jidDev()`
menghasilkan alamat yang sah dan transport siap. Yang gagal hanya pencocokan arah **masuk**.

**Perbaikan di pintu masuk channel**, bukan di `devJid()`:

```
jidMasuk = remoteJid
kalau jidMasuk berakhir '@lid' dan key.senderPn ada -> pakai senderPn
kalau tidak ada senderPn -> tetap '@lid' (jangan menebak nomor)
```

Alasan: satu perbaikan sekaligus membenahi pembukuan (`pengguna` dicari per `jid`), gaji
(`karyawan.jid`), dan memori (`profil` per jid). Kalau hanya `devJid` yang diakali, data user
tetap terpecah dua kolom antara LID dan nomor.

---

## B. Pengiriman tiap 2 jam (usulan user, disetujui dengan 4 perbaikan)

### Bentuk yang diusulkan

Job baru `backup-kirim`, jalan tiap 2 jam (00:00, 02:00, 04:00, … WIB):

1. Baca `data/backup/` lewat `daftarPaket()`.
2. Ambil paket `mode === 'ringkas'`, tidak `.rusak`, belum pernah terkirim.
3. Kalau tidak ada yang baru -> **tidak melakukan apa pun** (nol pesan, nol kuota).
4. Kalau ada -> antrekan berkas + keterangan singkat ke `WA_DEV_NUMBER`.

### Empat perbaikan dari saya

**(1) Jangan kirim semua saat boot pertama.** Saat job ini pertama kali hidup, `data/backup/`
mungkin sudah berisi 7 paket lama. Kalau buta, dev langsung dibanjiri 7 berkas. Aturan: pada
run pertama, tandai semua paket lama sebagai `dasar` (tidak dikirim), lalu kirim **hanya yang
paling baru satu**. Sesudah itu normal.

**(2) Satu berkas per run.** Kalau server sempat mati 8 jam dan ada 4 paket baru, kirim satu per
2 jam — bukan empat sekaligus. Mencegah blokir WhatsApp dan mencegah kuota habis mendadak.

**(3) Kunci pengiriman hilang saat restart -> pakai tabel, bukan memori.**
Tabel baru di `data/agent.db`:

```sql
CREATE TABLE IF NOT EXISTS backup_terkirim (
  nama TEXT PRIMARY KEY,
  status TEXT NOT NULL,        -- 'antre' | 'terkirim' | 'gagal' | 'terlalu_besar' | 'dasar'
  percobaan INTEGER NOT NULL DEFAULT 0,
  terakhir TEXT NOT NULL
);
```

Status berpindah begini:

- pusher menaruh baris `antre` **sebelum** masuk outbox (supaya dua run tidak mengantre ganda);
- setelah `sendMessage` sukses, `channels/whatsapp.ts` mengubahnya jadi `terkirim`;
- kalau baris `antre` sudah lebih dari 6 jam sementara tidak ada baris outbox yang menunggu,
  anggap `gagal` dan `percobaan + 1`; berhenti di 3 percobaan lalu kirim **satu** pemberitahuan
  teks, tidak mengulang selamanya;
- paket > 20 MB ditandai `terlalu_besar` + satu pemberitahuan (tidak dicoba ulang).

**(4) Aturan "hanya hari Minggu" dihapus.** Kalau dibiarkan, paket hari Minggu bisa terkirim dua
kali (oleh cabang Minggu dan oleh pusher). Satu jalur saja: pusher. Kode jadi lebih pendek dan
tidak ada kiriman ganda.

### Yang tetap berlaku

- `lengkap` dan `folder` **tetap tidak pernah** dikirim.
- Wajib `BACKUP_PASSPHRASE` (tanpa itu berkas tidak berguna setelah server hilang).
- Maks 20 MB (`BATAS_DOKUMEN`).
- Path wajib di dalam `data/backup/`, nama wajib `backup-ringkas-<stamp>.abk`.
- Retensi tidak berubah (ringkas 7, lengkap 4, folder 3). Aman: paket baru dikirim dalam 2 jam,
  jauh sebelum kena retensi 7 hari.

### Biaya nyata

Rata-rata paket ringkas 2–5 MB. 12 kiriman/hari x 3 MB = ~36 MB/hari upload dari VPS. Antrean
sudah membatasi 1 pesan/detik dan 30/menit global, jadi tidak ada risiko blokir.

---

## C. "Pastikan impor beneran bisa jalan" — ini temuan penting

Saya periksa jalur masuk berkas (`src/channels/whatsapp.ts:441-458`):

```ts
const EKSTENSI_DOKUMEN_MASUK = new Set(['.csv', '.xlsx']);
...
console.log(`[wa] dokumen dilewati (bukan CSV/XLSX): ${namaAsli || '(tanpa nama)'}`);
return undefined;
```

dan pemanggilnya hanya jalan kalau gaji menyala (`if (gajiAktif())`). Artinya:

> **Kalau sekarang kamu mengirim balik berkas `.abk` ke bot lewat WhatsApp, berkas itu DIBUANG.**
> Tidak ada pesan, tidak ada galat di chat — hanya satu baris di console.

Jadi "impor" saat ini hanya mungkin lewat File Manager panel: unggah ke `data/backup/`, lalu minta
bot `rencana_pulihkan` -> `terapkan_pulihkan` -> restart. Itu jalur yang sudah ada dan **belum
pernah diuji di panel**.

### Perbaikan yang diusulkan

Terima `.abk` dari nomor dev:

1. Hanya kalau pengirim = `WA_DEV_NUMBER` (sesudah perbaikan A, ini akhirnya benar-benar cocok).
2. Nama wajib cocok `^backup-(ringkas|lengkap|folder)-\d{8}-\d{6}\.abk$`; selain itu ditolak
   dengan alasan di chat.
3. Ukuran <= 20 MB, 4 byte pertama harus `BKP1` (kalau tidak terenkripsi, ditolak).
4. Disimpan ke `data/backup/`, **tidak** menimpa paket dengan nama sama (akhiran `-2`).
5. Balasan: "Paket diterima, N MB. Minta `rencana_pulihkan` dengan nama ini untuk memulihkan."

Setelah itu jalur pemulihan yang sudah ada dipakai apa adanya: verifikasi sha256 per berkas,
pratinjau jumlah baris, kode 6 angka 10 menit, data ditukar saat boot, dan kalau gagal data lama
dikembalikan utuh (`pulihkan-boot.mjs`, all-or-nothing, sudah terbukti di uji lokal 42 cek).

### Uji impor yang harus benar-benar dijalankan (bukan diasumsikan)

| Langkah | Bukti yang harus terlihat |
|---|---|
| Buat paket ringkas berisi data uji | `manifest.json` + 3 DB, sha256 cocok |
| "Kirim" paket lewat jalur masuk baru | baris `[wa] paket backup diterima: …` dan berkas muncul di `daftar backup` |
| `rencana_pulihkan` | pratinjau `backup` vs `sekarang` per tabel + kode 6 angka |
| `terapkan_pulihkan` dengan kode salah | ditolak `kode_salah`, data tidak berubah |
| `terapkan_pulihkan` dengan kode benar | `data/restore/<stamp>/` terisi, `rencana.json` ada |
| Jalankan `pulihkan-boot.mjs` | `data/` tertukar, `data.sebelum-pulih-<stamp>/` berisi data lama |
| Bandingkan jumlah baris | sama dengan `manifest.ringkas_db` |
| Paket dengan passphrase berbeda | ditolak dengan pesan jelas, data tidak berubah |

---

## D. Kecil tapi penting

- **Ukuran paket**: di bawah 1 MB tampilkan KB (`312 KB`), bukan `0.0 MB`.
- **Agent diberi tahu `.abk`**: satu baris di blok instruksi admin — "berkas `.abk` adalah ZIP
  terenkripsi AES-256-GCM, dibuka di komputer dengan `BACKUP_PASSPHRASE`; jangan sebut rusak".
  Tanpa ini user bertanya "abk apaan" dan model mengarang lagi.
- **Log boot**: `[dev] nomor dev: 62812****789 | bentuk: 62812…@s.whatsapp.net` (disamarkan).
  Satu kali lihat panel, diagnosis selesai.

---

## Urutan kerja 2 sesi

### Sesi 1 — bikin benar (tidak menyentuh UI/chat baru)

1. A: normalisasi JID `@lid` di `channels/whatsapp.ts`.
2. D: log boot nomor dev + ukuran KB + instruksi `.abk`.
3. Uji baru `test/uji-jid-lid.mjs` (±14 cek) dan 2 cek tambahan.
4. Build + `jalankan-semua-uji.cmd` (target ±1621 cek, 0 gagal).
5. Pack + minta user cek 1 baris log + chat "buat backup paket ringkas sekarang".

**Kriteria lulus sesi 1:** berkas `.abk` masuk WhatsApp saat diminta manual.

### Sesi 2 — otomatis + impor

1. B: job `backup-kirim` 2 jam + tabel `backup_terkirim` + hapus cabang Minggu.
2. C: jalur masuk `.abk` dari dev + validasi.
3. Uji: `uji-backup-kirim-berkala.mjs` (±20 cek: dedupe, baseline, 1 berkas/run, >20 MB,
   tanpa passphrase, restart tidak mengulang) dan `uji-impor-abk.mjs` (±15 cek, termasuk
   pemulihan nyata ke folder data uji lalu bandingkan jumlah baris).
4. Build + uji penuh + pack + kirim zip baru.

**Kriteria lulus sesi 2:** kirim `.abk` ke bot -> diterima; pulihkan -> jumlah baris cocok;
paket baru berikutnya sampai sendiri tanpa diminta.

Kalau waktu sesi 1 tersisa banyak, B bisa dimulai di sesi 1. Tapi C jangan dipisah dari ujinya —
impor yang tidak diuji nyata sama saja belum ada.

---

## Yang sengaja TIDAK dikerjakan

- Mengganti `.abk` jadi `.zip`: isinya terenkripsi, ganti nama akan memunculkan "corrupt archive"
  dan user mengira backup rusak. Nama `.abk` dipertahankan.
- Melonggarkan gerbang admin (cocokkan 8 digit terakhir): membuka tool reset/restart ke nomor lain.
- Backup tanpa enkripsi.
- Menurunkan retensi sebelum pengiriman 2 jam terbukti jalan.

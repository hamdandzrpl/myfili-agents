# Perbaikan JID `@lid` + tiga perbaikan kecil (Sesi 1 lanjutan, 2026-12-05)

Rencana: `artifacts/2026-12-05-rencana-backup-v2.md` bagian A dan D. Sesi 2
(kirim tiap 2 jam, impor `.abk`) **belum** dikerjakan.

## Masalah

Di panel Pterodactyl, `remoteJid` yang masuk berbentuk `<angka>@lid` (Linked ID,
bukan nomor telepon). Akibatnya:

- `devJid()` tidak pernah cocok -> `admin = false` di `src/agents/agent.ts:132`;
- seluruh blok tool admin (backup + devtools) tidak dipasang;
- model mengarang jawaban soal backup.

Teks `[BACKUP]` tetap sampai ke WhatsApp, jadi `WA_DEV_NUMBER` dan jalur kirim sudah
benar. Yang salah hanya pencocokan arah masuk. Karena itu perbaikan dilakukan di
**pintu masuk channel**, bukan dengan melonggarkan `devJid()`.

## A. Normalisasi JID masuk

`src/channels/whatsapp.ts`:

```
export function identitasPesan(pesan) -> { jid, jidBalas } | undefined
  jidBalas = remoteJid                        (alamat balasan, selalu JID asli)
  tolak: grup (@g.us), status@broadcast, fromMe, remoteJid kosong
  kalau remoteJid '@lid' DAN senderPn ada:
      jid = "<senderPn tanpa @/perangkat>@s.whatsapp.net"
  selain itu: jid = remoteJid (tetap '@lid' kalau memang LID tanpa senderPn)
```

`Gabungan` membawa dua alamat:

- `jid` — identitas untuk sesi `/agents/agent/<jid>`, `simpanArsip`, memori, pembukuan,
  gaji.
- `balas` — `remoteJid` asli, dipakai `mulaiMengetik` dan `antreKirim` supaya balasan
  mendarat di chat yang bisa dibalas.

`PesanMasuk` mendapat field opsional `balas`; `buatPenampung` mengisinya default ke `jid`
supaya pemanggil lama tetap jalan.

`devJid()` **tidak berubah**: tetap pencocokan persis. Tidak ada pencocokan 8 digit.

`senderPn` bisa berbentuk `628…:12@s.whatsapp.net`; akhiran perangkat dibuang supaya
sama dengan `WA_DEV_NUMBER` dan JID lama di database.

## B. Log boot nomor dev

`src/notifikasi.ts`: `samarNomor()` (`628123456789` -> `62812****789`) dan
`logNomorDev()`. Dipanggil dari `src/app.ts` sebelum channel start. Output terbukti:

```
[dev] nomor dev: 62812****789
```

Kalau kosong: `[dev] WA_DEV_NUMBER kosong; fitur admin tidak aktif`. Nomor utuh tidak
pernah dicetak.

## C. Ukuran paket

`src/backup/paket.ts`: `ukuranTeks(byte)` — `< 1 MB` -> `"312 KB"`, selebihnya
`"4.6 MB"`. Dipakai di:

- `src/backup/jadwal.ts` (kabar backup + caption berkas, tidak lagi `"0.0 MB"`);
- `src/tools/backup.ts` (field baru `ukuran_teks`, `ukuran` byte tetap ada);
- `src/backup/kirim-wa.ts` (alasan penolakan >20 MB).

## D. Instruksi admin

`src/agents/agent.ts` blok admin, satu baris baru:

> Berkas .abk ... adalah ZIP terenkripsi AES-256-GCM, dibuka di komputer dengan
> BACKUP_PASSPHRASE; itu bukan berkas rusak, dan berkas backup manual bisa diminta dan
> dikirim pada hari apa pun (bukan hanya hari Minggu).

## Uji

Berkas baru `test/uji-jid-lid.mjs`, terdaftar di `test/jalankan-semua-uji.cmd`.

| Bagian | Cek |
|---|---|
| LID + senderPn | identitas jadi `628…@s.whatsapp.net`, alamat balas tetap `@lid` (2) |
| senderPn ber-perangkat | `:12` dibuang (1) |
| LID tanpa senderPn | tetap `@lid`, balas sama (2) |
| `@s.whatsapp.net` | tidak berubah walau `senderPn` ada (1) |
| grup/status/fromMe/tanpa remoteJid | semuanya ditolak (4) |
| gerbang admin | nomor dev cocok sesudah normalisasi; nomor asing & LID mentah bukan admin (3) |
| pesan dev | identitas = nomor dev, balasan ke JID asli, arsip di bawah nomor dev (4) |
| log | `62812****789`, log tidak memuat nomor utuh (2) |
| ukuran | `312 KB` dan `4.6 MB` (2) |

**21 cek.**

## Hasil

Angka **persis** dari `test\jalankan-semua-uji.cmd` di `sandbox/`:

```
LULUS    : 1628
GAGAL    : 0
DILEWATI : 6     (validasi XLSX/PNG/PDF/ZIP/slip butuh Python ber-openpyxl/Pillow/pypdf)
BERKAS   : 27
```

Baseline sebelum sesi ini: 1607 di 26 berkas. Naik 21, tepat jumlah cek baru.

- `npx vite build` di sandbox: sukses.
- `node boot.mjs` (`WA_ENABLED=false`, `SERVER_PORT=5050`): `/healthz` = **200**,
  console memuat `[dev] nomor dev: 62812****789`, `[wa] dimatikan lewat WA_ENABLED=false`,
  `[jadwal] aktif (Asia/Jakarta)`, `[flue] Server listening`.
- `pack.cmd`: `artifacts/pterodactyl-upload-2026-12-05.zip` **502,2 KB, 15 entry,
  dist/ 6 file**.

## Terbukti lokal vs belum diuji di panel

**Terbukti lokal:** normalisasi LID (unit uji), baris log `[dev]` di console, ukuran KB,
boot + `/healthz`, seluruh 1628 cek, zip baru.

**Belum diuji di panel:**

1. Baris `[dev] nomor dev: 62812****789` di console panel. Kalau yang muncul justru
   `WA_DEV_NUMBER kosong`, env di panel belum terisi.
2. Chat "buat backup paket ringkas sekarang" -> **berkas `.abk`** masuk WhatsApp. Ini
   bukti akhir bahwa `admin` jadi `true`, karena hanya mungkin kalau `senderPn`
   berhasil dicocokkan ke `WA_DEV_NUMBER`.

## Catatan API
`key.senderPn` adalah field tipe baileys (`WAMessageKey.senderPn`, `lib/Types/Message.d.ts:19`),
diisi dari atribut stanza `sender_pn` di `lib/Utils/decode-wa-message.js:91`. Versi
terpasang `baileys 6.7.24`. Tidak ada dependency baru, tidak ada perubahan skema database.

## Sengaja tidak dikerjakan

- Job `backup-kirim` tiap 2 jam + tabel `backup_terkirim` (Sesi 2).
- Jalur masuk `.abk` dari chat (Sesi 2).
- Melonggarkan gerbang admin.
- Mengganti akhiran `.abk`.

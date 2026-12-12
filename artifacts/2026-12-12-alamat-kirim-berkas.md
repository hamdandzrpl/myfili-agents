# Berkas ekspor tidak sampai: alamat kirim salah (2026-12-12)

Laporan sesi. Semua klaim bisa dicek ulang dengan perintah yang disebut.

## Gejala dari panel

Screenshot chat (19:29): balasan teks sampai normal —

> Laporan **Rekap Harian 12 Desember 2026** sedang dikirim sebagai gambar PNG
> (**Rekap-Harian_2026-12-12_Mie-Ayam-Maulana.png**).
> …
> File Excel-nya sedang dikirim: **Rekap-Harian_2026-12-12_Mie-Ayam-Maulana.xlsx**.

tetapi **berkasnya tidak pernah muncul** di chat. Yang terlihat hanya teks
"sudah dikirim".

Log panel yang menyertainya:

```
[19:26:28.248] [kirim] gagal kirim teks, dicoba lagi nanti: bad-request data=400
[19:26:43.708] [kirim] gagal kirim teks, dicoba lagi nanti: bad-request data=400
[19:27:14.059] [kirim] gagal kirim teks, dicoba lagi nanti: bad-request data=400
[19:28:14.127] [kirim] gagal kirim teks, dicoba lagi nanti: bad-request data=400
[19:30:14.262] [kirim] gagal kirim teks, dicoba lagi nanti: bad-request data=400
```

Jaraknya 15s → 30s → 60s → 120s: itu **jeda percobaan ulang** yang memang
dirancang (bukan kiriman baru). Artinya ada kiriman yang **terus ditolak
WhatsApp** dengan `bad-request data=400`, bukan masalah jaringan sesaat.

## Akar masalah

Ada **dua alamat** untuk orang yang sama:

| | Dipakai untuk | Bentuk | Hasil |
|---|---|---|---|
| `jid` (identitas) | sesi agent, memori, izin, pembukuan | `628xxx@s.whatsapp.net` | ditolak `bad-request` |
| `jidBalas` (alamat balas) | balasan teks | `1928…@lid` | **diterima** |

`identitasPesan()` (`src/channels/whatsapp.ts`) sengaja mengubah `@lid` menjadi
nomor telepon supaya memori/izin/pembukuan tidak terpecah dua — itu benar dan
tidak diubah.

Masalahnya: **teks** dikirim ke `balas` (`@lid`, berhasil), sementara **berkas**
dikirim ke `item.tujuan` yang berisi nomor (`@s.whatsapp.net`, ditolak). Jadi
teks "sedang dikirim" sampai, berkasnya tidak. Ini persis yang terlihat di
screenshot.

Kenapa teks di log juga `bad-request`? Karena notifikasi ke dev, pengingat, dan
dashboard memakai nomor (bukan `@lid`) — jalur itu juga kena masalah yang sama.

## Perbaikan

### 1. Peta alamat kirim (`src/memori.ts`)

Tabel baru `alamat_kirim (jid, balas, diperbarui)` + dua fungsi:

- `simpanAlamatKirim(jid, balas)` — dipanggil setiap ada pesan masuk. Tidak
  menyimpan apa pun kalau `balas === jid` (bentuk paling umum).
- `alamatKirim(jid)` — alamat yang harus dipakai; jatuh ke `jid` sendiri kalau
  belum pernah ada pesan masuk.

**Identitas di database tetap nomor telepon.** Yang berubah hanya alamat
tujuan saat `sendMessage`. Jadi memori, izin, pembukuan, dan gaji tetap satu
bentuk — tidak ada migrasi data, tidak ada duplikat user.

### 2. Semua jalur keluar memakai alamat itu (`src/channels/whatsapp.ts`)

Pengirim diekstrak jadi dua fungsi yang bisa diuji tanpa socket:

- `buatPengirimTeks(sock)` — teks + pemotongan 4000 char.
- `buatPengirimBerkas(sock)` — dokumen, gambar, dan paket backup.

Keduanya memanggil `alamatTujuan()` -> `alamatKirim()`. Tidak ada lagi
`sock.sendMessage(item.tujuan, ...)`.

Saat alamat dialihkan, console mencetak satu baris:

```
[kirim] alamat dialihkan ke bentuk yang diterima WhatsApp (@lid)
```

Hanya **bentuk** alamat yang dicetak, bukan nomornya.

## Bukti

Uji baru, keduanya tanpa jaringan dan tanpa model:

| Berkas | Isi | Hasil |
|---|---|---|
| `test/uji-alamat-kirim.mjs` | 9 cek: bawaan = jid sendiri, pemetaan tersimpan, pemetaan bisa berubah, masukan kosong aman | LULUS |
| `test/uji-kirim-alamat-e2e.mjs` | 11 cek: socket tiruan yang **menolak** semua alamat selain `@lid`; membuktikan (a) sebelum ada pesan masuk berkas ditolak `bad-request`, (b) sesudahnya teks **dan** berkas lewat `@lid`, (c) gambar juga, (d) nomor biasa tidak dialihkan | LULUS |

Uji e2e memakai pengirim channel yang asli, bukan tiruan antrean — jadi yang
dibuktikan adalah perilaku produksi.

Suite penuh:

```
LULUS: 2634   GAGAL: 0
```

(sebelumnya 2561; +73 dari dua uji baru dan cek lain). Log:
`artifacts/suite-2026-12-12-alamat.log`.

`npx vite build` sukses, boot nyata `/healthz` **200**.

## Yang belum

- **Belum diuji di panel dengan chat nyata.** Perbaikan terbukti lokal dengan
  socket tiruan yang meniru penolakan server, tetapi belum dengan WhatsApp
  sungguhan.
- Masalah sesi panel yang lain **tidak** disentuh sesi ini: `Over 2000 messages
  into the future`, `Failed to decrypt`, dan `unexpected error in 'init
  queries'`. Itu gejala `auth_state/` yang tidak sehat; perbaikannya pairing
  ulang (hapus `auth_state/`, restart, scan QR).

## Cara memverifikasi di panel

1. Pasang paket upload terbaru, restart.
2. Kirim pesan apa saja dari akun yang biasa dipakai. Console harus mencetak
   `[kirim] alamat dialihkan ke bentuk yang diterima WhatsApp (@lid)` paling
   banyak sekali per kiriman.
3. Minta "export excel". Harus muncul `[kirim] berkas terkirim: <nama>.xlsx`
   **dan** berkasnya benar-benar masuk chat.
4. Kalau masih gagal, jalankan `status_sistem` dan lihat bagian `gagal_kirim`:
   alasannya sekarang tersimpan lengkap (`data`/`kode`/`status`).

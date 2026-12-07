# 2026-12-02 — Fix input gambar + baca ulang gambar lewat balasan

## Masalah yang dilaporkan

1. Agent belum bisa menerima gambar.
2. Model harus bisa membaca ulang gambar yang pernah dikirim, lewat reply.

## Penyebab sebenarnya (ditemukan lewat uji, bukan dugaan)

**Bukan** karena kode channel gagal mengunduh gambar. Ada dua sebab terpisah:

### Sebab 1: vision tidak aktif

`provider.ts` mendeklarasikan `input: ['text']` kecuali `CUSTOM_VISION=true`. Dokumentasi
`guide/models.md` menyebut: *"`input: ['text']` means attached images are replaced with an
`(image omitted)` placeholder"*.

Artinya gambar **sampai** ke server, lalu **dibuang** oleh runtime Flue tanpa pesan error.
Gejalanya menyesatkan — tampak seperti "agent tidak bisa menerima gambar".

Bukti modelnya sebenarnya vision: dengan `CUSTOM_VISION=true`, PNG merah dijawab **"Merah"**,
PNG biru dijawab **"Biru"**.

### Sebab 2: gambar yang di-reply tidak bisa diandalkan

`contextInfo.quotedMessage` hanya **salinan** pesan saat itu. Salinan tidak selalu membawa
`url`/`mediaKey` media, jadi `downloadMediaMessage` sering gagal untuk gambar yang dikutip.

## Perbaikan

### 1. Vision jadi default aktif (`src/provider.ts`)

Sebelumnya: `CUSTOM_VISION === 'true' ? ['text','image'] : ['text']`
Sekarang: default `['text','image']`, dimatikan hanya dengan nilai eksplisit
(`false`/`0`/`off`/`no`).

Alasan: kebanyakan endpoint [OI]-compatible modern sudah vision, dan mode gagal yang lama
(gambar dibuang diam-diam) jauh lebih membingungkan daripada endpoint yang menolak payload.

### 2. Cache gambar di memori (`src/channels/whatsapp.ts`)

Gambar yang masuk disimpan sebentar: **maks 20 gambar, umur 30 menit**.

Saat user membalas pesan gambar, channel mencoba dua jalur berurutan:

1. **Cache** berdasarkan `contextInfo.stanzaId` — tidak butuh jaringan, paling andal
2. **Unduh ulang** dari `quotedMessage` kalau salinannya membawa `url`/`directPath` + `mediaKey`

### 3. Keterangan `(gambar)` dibuang kalau gambarnya berhasil dilampirkan

Kalau gambar yang di-reply berhasil dikirim ke model, keterangan `(gambar)` di body dihapus —
kalau tidak, model akan mengira isinya tidak tersedia padahal ada. Caption tetap dipertahankan.

Kalau gagal dilampirkan, keterangan `(gambar)` **dipertahankan**, dan instruksi agent menyuruh
model jujur minta kirim ulang.

## Bukti uji

### Model benar-benar membaca gambar

| Gambar | Jawaban model |
|---|---|
| PNG merah solid | "Merah" |
| PNG biru solid | "Biru" |

Dua warna berbeda dijawab benar, jadi ini bukan tebakan.

### Vision default aktif

Tanpa menyetel `CUSTOM_VISION` di environment, gambar tetap diterima dan dibaca.

### Logika cache & balasan (4 kasus)

| Kasus | Hasil |
|---|---|
| Cache kosong | `ambilCacheGambar` -> kosong |
| Gambar masuk lalu disimpan | terbaca kembali, mime + panjang benar |
| Balas gambar yang ada di cache | lampiran **ADA**, body bersih tanpa `(gambar)` |
| Balas gambar tidak ada di cache | lampiran TIDAK, body berisi `(gambar)` |

### Batas cache

25 gambar dimasukkan -> cache berhenti di **20**. Memori tidak membengkak.

### Model jujur saat gambar tidak tersedia

Body hanya berisi kutipan `(gambar)` tanpa lampiran, model menjawab:

> "Gambarnya belum ikut terkirim di sini, jadi aku belum bisa melihat warnanya. Bisa kirim
> ulang gambarnya?"

Ini perilaku yang benar: tidak mengarang.

## Yang belum terbukti

1. **Jalur WhatsApp asli.** Semua uji di atas lewat HTTP dan pesan tiruan. Fungsi
   `downloadMediaMessage` dengan pesan WhatsApp sungguhan belum dijalankan.
2. **Balasan lintas perangkat.** Kalau user membalas gambar yang dikirim dari HP lain, apakah
   WhatsApp menyertakan `url`/`mediaKey` di salinannya belum diketahui. Kalau tidak, jalur cache
   tetap menolong selama gambarnya pernah masuk ke bot ini.
3. **Cache hilang saat restart.** Setelah restart, balasan atas gambar lama akan dijawab jujur
   "tidak tersedia". Ini disengaja, bukan bug.

## Cara menguji di server

1. Kirim foto ke bot, tanya "ini gambar apa?" -> harus dijawab berdasarkan isi gambar
2. Balas foto itu dengan "warnanya apa?" -> harus dijawab tanpa minta kirim ulang
3. Restart server, lalu balas foto lama -> harus jujur bilang tidak tersedia

Kalau langkah 1 gagal, cek `CUSTOM_VISION` di `.env` — pastikan **tidak** diset `false`.

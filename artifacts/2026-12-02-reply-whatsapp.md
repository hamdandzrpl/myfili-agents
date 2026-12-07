# 2026-12-02 — Input balasan (reply) chat WhatsApp

## Permintaan

Agent bisa menerima input berupa **reply chat** WhatsApp, dikerjakan sesuai dokumentasi Flue
supaya tidak ada breaking change.

## Jawaban singkat: bisa, dan tanpa mengubah kontrak Flue

Saya baca dulu dokumentasi resmi sebelum memutuskan. Yang menentukan pilihan:

1. `reference/agent-api.md` — `DeliveredMessage` untuk `kind: 'user'` hanya punya
   `body: string` dan `attachments`. **Tidak ada field khusus "reply".**
2. `guide/channels.md` — sinyal (`kind: 'signal'`) boleh membawa `attributes`, tapi ditujukan
   untuk percakapan multi-pihak (Slack/GitHub), bukan chat 1:1.
3. `message-rendering.ts` (sumber runtime) — `signal` dirender ke model sebagai
   `<signal type="..." ...>` di dalam blok user. Artinya memakai `signal` untuk pesan user akan
   mengubah cara model membaca percakapan dan merusak riwayat yang sudah ada.

Karena itu konteks balasan **digabung ke `body`**, tetap `kind: 'user'`. Nol field baru, nol
perubahan wire format, nol breaking change.

## Yang diubah

Hanya `src/channels/whatsapp.ts` dan instruksi agent.

| Fungsi | Tugas |
|---|---|
| `teksDariIsi()` | Ambil teks dari isi pesan apa pun (dipakai untuk pesan yang dikutip) |
| `jenisMedia()` | Kenali jenis media kalau yang dikutip bukan teks |
| `pesanYangDibalas()` | Baca `contextInfo.quotedMessage` dari tipe pesan mana pun |
| `gabungDenganBalasan()` | Gabungkan teks user + blok kutipan |

Bentuk yang dilihat model:

```
ini maksudnya apa?

Pesan yang saya balas:
"""
Harga emas naik 2% hari ini.
"""
```

Instruksi agent (`src/agents/agent.ts`) menjelaskan cara membacanya: "saya" = user, pakai
sebagai rujukan kata "ini/tadi/lanjutkan", jangan mengarang isi media, jangan balas ulang
kutipan seolah pesan baru.

## Bukti uji

### 1. Uji fungsi (7 kasus, pesan WhatsApp tiruan)

| Kasus | Hasil |
|---|---|
| Reply teks biasa | kutipan masuk dengan benar |
| Reply ke gambar tanpa caption | `(gambar)` |
| Reply ke gambar ber-caption | caption dipakai |
| Reply ke stiker | `(stiker)` |
| Bukan reply | body tidak berubah |
| `contextInfo` tanpa `quotedMessage` | body tidak berubah |
| Gambar + caption + reply | caption + kutipan benar |

### 2. Uji end-to-end

Body berisi kutipan dikirim ke `POST /agents/agent/<id>`; stub model menggemakan apa yang
diterimanya, dan kutipan sampai utuh. Settlement `completed`.

## Batasan yang perlu diketahui

1. **`quotedMessage` hanya snapshot.** WhatsApp tidak mengirim ulang pesan lama; yang dikirim
   adalah salinan saat itu. Teks sangat panjang bisa terpotong.
2. **Media yang dikutip tidak ikut terunduh.** Hanya keterangannya (`(gambar)`, `(dokumen)`).
   Model diminta tidak mengarang isinya.
3. **Belum diuji dengan pesan WhatsApp asli.** Bentuk dari WhatsApp sungguhan (reply ke media,
   reply lintas perangkat) belum pernah masuk. Perlu dicek di panel.

## Cara menguji di server

1. Upload paket, restart.
2. Kirim pesan ke bot, mis. "harga emas hari ini" dan tunggu jawabannya.
3. **Balas** jawaban bot itu dengan "jelaskan lebih singkat".
4. Kalau bot memahami kata rujukan (bukan mengulang pertanyaan dari nol), fitur ini jalan.

Kalau bot tampak tidak sadar sedang membalas, cek console panel: pastikan tidak ada error
`[wa] gagal memproses pesan`.

# Laporan — Kalimat "tidak ada sinyal" + indikator mengetik WhatsApp

Tanggal: 2026-12-02 (Asia/Jakarta)
Status: **terbukti lokal**, dua bagian belum bisa diuji penuh (lihat bagian akhir).

## 1. Kuota Jina habis -> model bilang "tidak ada sinyal"

### Masalahnya

Kalau kuota Jina habis, Jina membalas status error. Tanpa penanganan, model akan bilang
"tidak bisa akses internet" dan user mengira aplikasinya rusak.

### Yang dibuat

Kode **tidak** menulis kalimat "tidak ada sinyal". Itu akan jadi balasan template, yang
dilarang `docs/RULES.md` §3. Yang ditambahkan hanya **label fakta**:

Field opsional `keadaan` pada output `web_search` dan `web_fetch`:

| Nilai | Kapan |
|---|---|
| `kuota_habis` | kredit/saldo Jina habis (bisa datang sebagai 401/402/429) |
| `kunci_tidak_valid` | key salah atau belum diisi |
| `dibatasi` | rate limit (bukan kuota) |
| `situs_menolak` | domain diblokir Jina |
| `halaman_tidak_ada` | domain tidak bisa di-resolve / halaman hilang |
| `gangguan` | error lain, termasuk jaringan putus |
| `kosong` | permintaan berhasil tapi tidak ada isi |

Lalu di instruksi agent (`src/agents/agent.ts`) ditambahkan pemetaan:

- `kuota_habis`, `dibatasi`, `gangguan` -> bilang **sedang tidak ada sinyal**, dilarang menyebut
  kuota/kredit/API/key/server/error, tawarkan coba lagi nanti.
- `kunci_tidak_valid` -> perlakukan sama untuk user; itu urusan pemilik bot.
- `halaman_tidak_ada`, `situs_menolak`, `kosong` -> sinyal ada, halaman/hasilnya yang bermasalah;
  bilang terus terang.

Pemisahan `kuota_habis` vs `kunci_tidak_valid` penting: kalau key salah, user tidak perlu
disalahkan, tapi pemilik bot tetap bisa melihat detailnya di console.

### Bukti

- `test/uji-jina.mjs`: 7 kasus klasifikasi lolos (402, 401+credit, 429 rate limit, 429 quota,
  403 blokir, 404, 500).
- Uji end-to-end tanpa key: output tool berisi
  `{"hasil":[],"sumber":"jina","keadaan":"kunci_tidak_valid","catatan":"JINA_API_KEY belum diisi ..."}`,
  percakapan tetap `outcome: completed`.
- Prompt sistem yang benar-benar diterima model (3457 karakter) memuat aturan sinyal dan
  larangan menyebut kuota — diperiksa lewat stub yang membaca `messages[role=system]`.

## 2. Indikator "mengetik" WhatsApp

### Yang dibuat

`src/channels/whatsapp.ts`, fungsi `mulaiMengetik(sock, jid)`:

- Memanggil `sock.sendPresenceUpdate('composing', jid)` -> memunculkan tiga titik beranimasi
  bawaan WhatsApp (bukan bubble teks).
- Disegarkan tiap 8 detik, karena WhatsApp mematikan status itu sendiri setelah beberapa detik.
- Saat jawaban siap, `sendPresenceUpdate('paused', jid)`.
- Interval memakai `unref()` supaya tidak menahan proses saat shutdown.
- Kegagalan presence hanya jadi `console.warn`, tidak menggagalkan pengiriman jawaban.
- Menyala setelah pesan ditandai dibaca, mati tepat sebelum jawaban dikirim.

### Bukti

`test/uji-typing.mjs`, 5 cek lolos: `composing` terkirim ke jid yang benar, `paused` saat selesai,
interval benar-benar berhenti, `selesai()` idempoten (tidak kirim `paused` dua kali), dan error
socket tidak melempar ke pemanggil.

API diverifikasi ada di baileys terpasang:
`sendPresenceUpdate: (type: WAPresence, toJid?: string) => Promise<void>`
(`lib/Socket/index.d.ts:130`), `WAPresence = 'unavailable' | 'available' | 'composing' |
'recording' | 'paused'` (`lib/Types/Chat.d.ts:16`).

## Yang belum terbukti

1. **Kalimat "tidak ada sinyal" belum diuji dengan model sungguhan.** Yang terbukti: label
   `keadaan` keluar benar, dan aturannya sampai ke prompt sistem. Yang belum: apakah model
   benar-benar memilih kalimat itu. Mengujinya butuh kuota Jina yang benar-benar habis.
2. **Animasi mengetik belum terlihat di WhatsApp sungguhan.** Logikanya lolos uji dengan socket
   palsu, tapi tampilannya butuh pairing nyata.

## Perubahan file

| File | Perubahan |
|---|---|
| `src/tools/http.ts` | `type Keadaan`, `klasifikasiStatus()` |
| `src/tools/search.ts` | field `keadaan` pada output |
| `src/tools/fetch.ts` | field `keadaan` pada output |
| `src/agents/agent.ts` | aturan "tidak ada sinyal" + larangan menyebut kuota |
| `src/channels/whatsapp.ts` | `mulaiMengetik()` + pemakaian di `teruskan()` |
| `test/uji-jina.mjs` | +7 cek klasifikasi |
| `test/uji-typing.mjs` | **baru**, 5 cek |
| `docs/*`, `AGENTS.md` | diperbarui |

Tidak ada dependency baru. `package.json` tidak berubah.

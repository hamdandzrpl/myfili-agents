# Saldo minus + gaya bicara (Tahap 1 & 2, `pembahasan1.md` 17.1)

Tanggal: **2026-12-08 (Asia/Jakarta)**. Semua bukti lokal, **belum diuji di panel/WhatsApp**.

## Hasil suite penuh

`test/jalankan-semua-uji.cmd` dari `sandbox/`, sekali jalan, seri:

- **2092 cek LULUS / 0 gagal / 6 dilewati**
- `SEMUA UJI PEMBUKUAN LULUS` (exit 0)
- Log lengkap: `artifacts/_suite-tahap2.txt`

Baseline sebelum sesi ini: 1936 cek. Tambahan 156 cek dari uji baru.

Catatan: percobaan pertama saya menjalankan dua suite bersamaan; keduanya rebutan port dan
`e2e-gaji.mjs` + `uji-panel.mjs` gagal palsu. Dijalankan sekali, seri: lulus semua.

## Tahap 1 — "jangan panik"

| Item | Berkas | Isi |
|---|---|---|
| M1 | `src/buku/format.ts`, `laporan.ts`, `ekspor/dashboard.ts` | `catatanSaldoMinus(total)` → kalimat penjelasan hanya kalau total < 0; dipasang di `saldoKas`, `rekapHarian`, `rekapPeriode`; kartu dashboard pakai label pendek |
| M2 | `src/tools/buku.ts` | `saranSaldoAwal()`: field `saran` saat pengeluaran dicatat dan belum ada jurnal `kunci_unik='saldo_awal'`; hanya pada transaksi kas pertama, tidak diulang |
| R1 | `src/buku/administrasi.ts`, `src/tools/buku-admin.ts` | `sesuaikanSaldo()` + tool `sesuaikan_saldo` (khusus pemilik, masuk `TOOL_PEMILIK` dan blok pemilik di `agent.ts`) |
| R2 | `src/buku/administrasi.ts` | `TemuanPeriksa.saran`; temuan `saldo_negatif` mengarah ke `sesuaikan_saldo` |
| R3 | `src/agents/instruksi-buku.ts` | 3 baris aturan rekonsiliasi + 2 baris "bot tidak pernah memulai chat ke karyawan" |
| G2 | `src/tools/buku-admin.ts` | Pagar penerima `jadwalkan_laporan`: karyawan ditolak kecuali `rekap_harian`; penerima kosong (pemilik) selalu boleh |

Aturan jurnal `sesuaikan_saldo` (satu jurnal `umum`, `postingJurnal`):

| Selisih | Sebab | Baris |
|---|---|---|
| > 0 | `modal` | Kas D / Modal (3101) K |
| > 0 | `pendapatan` | Kas D / Pendapatan Lain-lain (4103) K |
| < 0 | `beban` | Beban Lain-lain (6199) D / Kas K |
| < 0 | `prive` | Prive (3102) D / Kas K |

Kombinasi arah-sebab lain → `sebab_tidak_cocok`. Selisih 0 → `selisih_nol`. Periode tertutup
ditolak `postingJurnal` (`periode_tertutup`). Tidak ada migrasi, tidak ada kolom baru, tidak ada
akun COA baru.

## Tahap 2 — "gaya bicara"

- `src/provider.ts`: `samplingParams: { temperature: suhu() }`; `suhu()` = `CUSTOM_TEMPERATURE`
  (default 0.9; bukan angka → 0.9).
- `src/agents/instruksi-buku.ts`: daftar 7 emoji yang boleh (🙂 👍 ✅ 📝 💰 ⚠️ 🙏) + blok "Contoh
  nada" bertanda POLA. Tiga larangan lama tetap: emoji di angka, di nama berkas, saat galat serius.
- `.env.example`: `CUSTOM_TEMPERATURE=0.9`.

## Uji baru

- `test/uji-saldo-minus.mjs` — 23 cek: penjelasan minus muncul/hilang, `saran` sekali, temperature
  default/env/ngawur, larangan gaya + daftar emoji + contoh nada masih ada.
- `test/uji-sesuaikan-saldo.mjs` — 34 cek: empat kombinasi sebab, selisih nol, arah tak cocok,
  periode tertutup, peran admin, laporan bulan lalu tidak berubah, saran temuan minus, pagar
  penerima jadwal.

Keduanya terdaftar di `test/jalankan-semua-uji.cmd`.

## Tahap 3 — pesan suara (dikerjakan)

- `src/channels/suara.ts` (baru): `transkripSuara()` memakai `fetch` + `FormData` + `Blob` bawaan
  Node (tanpa dependency baru), endpoint `https://api.groq.com/openai/v1/audio/transcriptions`,
  model dari `STT_MODEL`, `language=id`, batas waktu 45 dtk, batas ukuran `STT_MAKS_MB`
  (default 16 MB). Semua kegagalan dikembalikan `{ ok:false, alasan }`, tidak dilempar.
  `pesanSuaraKeBody()` menyusun body untuk model dan selalu memberi kalimat sopan saat gagal.
- `src/channels/whatsapp.ts`: satu cabang `audioMessage` sebelum baris
  `if (!isiPesan && lampiran.length === 0) return;`. Berhasil → body `(pesan suara: "...")`.
  Audio mentah TIDAK diteruskan ke model sebagai lampiran.
- `.env.example`: `STT_ENABLED` (default false), `GROQ_API_KEY`, `STT_MODEL`, `STT_MAKS_MB`.
- `test/uji-suara.mjs` (baru, 22 cek): STT mati, env kosong, berkas kebesaran, API 500, jaringan
  putus, teks kosong, dan jalur sukses (endpoint, metode, header, FormData, model, bahasa, berkas).

Bukti kunci & model nyata: satu WAV uji dikirim ke Groq dengan kunci user → **HTTP 200**,
`whisper-large-v3` diterima. Kunci hanya ditulis di `sandbox/.env` (tidak masuk git/zip);
`.env.example` tetap `STT_ENABLED=false` supaya deploy baru tidak menyalakan STT tanpa kunci.

## Berkas berubah

```
flue/apps/agent/.env.example                 |   2 +
flue/apps/agent/src/agents/agent.ts          |   2 +
flue/apps/agent/src/agents/instruksi-buku.ts |  24 +++-
flue/apps/agent/src/buku/administrasi.ts     | 157 +++++++++++++++++++++++++++
flue/apps/agent/src/buku/ekspor/dashboard.ts |   7 +-
flue/apps/agent/src/buku/format.ts           |  10 ++
flue/apps/agent/src/buku/laporan.ts          |  11 ++
flue/apps/agent/src/provider.ts              |   9 ++
flue/apps/agent/src/tools/buku-admin.ts      |  80 ++++++++++++++
flue/apps/agent/src/tools/buku.ts            |  30 +++++
flue/apps/agent/test/jalankan-semua-uji.cmd  |   2 +
+ test/uji-saldo-minus.mjs        (baru)
+ test/uji-sesuaikan-saldo.mjs    (baru)
```

## Belum diuji

Seluruh perilaku baru hanya terbukti lewat uji lokal (Node di `sandbox/`). Belum ada satu pun
pesan WhatsApp sungguhan yang memicu `sesuaikan_saldo`, belum ada balasan model dengan temperature
0.9 yang diperiksa, dan belum ada build yang dijalankan di panel Pterodactyl. Yang paling perlu
dicek manual di WhatsApp: (1) model benar-benar memakai `sesuaikan_saldo` saat user bilang catatan
tidak cocok dengan uang fisik, dan tidak menanyakan saldo tanggal lampau; (2) gaya balasan dengan
emoji baru tidak berlebihan; (3) pagar penerima jadwal tidak menolak kasus sah (mis. rekap harian
ke admin).

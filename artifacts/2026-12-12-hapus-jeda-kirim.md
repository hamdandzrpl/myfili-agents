# Hapus jeda kirim per tujuan + kabar gagal ke user (2026-12-12)

Laporan sesi. Semua klaim di bawah bisa dicek ulang dengan perintah yang disebut.

## Keluhan yang dijawab

1. "File ekspor tidak masuk chat WhatsApp."
2. "Respons jadi lambat karena ada jeda 5 detik; tanpa jeda tambahan pun aman karena Baileys
   sudah punya delay sendiri."

## Yang ditemukan sebelum mengubah apa pun

- Jeda tetap 5 detik **sudah tidak ada di kode** sejak commit `a7d1c97`: kode memakai
  `JEDA_BAWAAN_MS = 1200` yang berlipat sampai 5000 ms kalau satu nomor dibanjiri.
  Angka 5000 tetap bisa muncul di panel kalau `/home/container/.env` masih memuat baris
  `KIRIM_JEDA_MS=5000` (env mengalahkan bawaan kode).
- Jeda tidak mungkin membuat berkas **hilang**: ia hanya menunda. Baris berkas baru dibuang
  setelah gagal 5 kali.
- Penyebab berkas hilang yang jauh lebih mungkin sudah diperbaiki pada sesi sebelumnya
  (`tungguUlang` + jeda tumbuh 15s→5m; dulu 5 percobaan habis dalam ~1,5 detik), tetapi
  perbaikan itu **belum dipasang/diuji di panel** (lihat `HANDOFF.md`).
- Dua celah diagnosa: tidak ada log saat berkas **berhasil** terkirim, dan user tidak pernah
  diberi tahu kalau berkasnya batal.

## Perubahan kode

### `src/kirim/antrean.ts`

- `JEDA_BAWAAN_MS` = **0**. Tidak ada jeda tambahan per tujuan.
- Dihapus seluruhnya: `JEDA_MAKS_MS`, `CEPAT_AMBANG`, `CEPAT_JENDELA_MS`,
  `riwayatPerTujuan`, `jedaAdaptifAktif()`, env `KIRIM_JEDA_ADAPTIF`.
- `jedaUntuk()` kini hanya mengembalikan `jedaKirimMs()` (bawaan 0, env tetap dibaca sebagai
  jalan darurat).
- Pagar yang **tetap**: batas global 1 pesan/detik + 30 pesan/menit (`GLOBAL_MIN_MS`,
  `GLOBAL_MAKS_MENIT`), jeda percobaan ulang setelah gagal (`ULANG_MIN_MS` 15s → `ULANG_MAKS_MS`
  5m, `BATAS_PERCOBAAN` 5), batas tunggu 5 menit, tabel `kirim` untuk tahan restart.
- Baru: setelah berkas berhasil dikirim, satu baris log
  `[kirim] berkas terkirim: <nama>`.
- `laporGagalPermanen()` kini juga memasukkan satu kalimat ke antrean **tujuan user**:
  `Maaf, berkas <nama> gagal terkirim. Silakan minta ulang berkasnya sebentar lagi.`
  Kabar ke dev (penanda `[KIRIM]`) tetap seperti sebelumnya. Pengecualian: baris berjenis
  `backup` (paket dikirim ke nomor dev) tidak dikirimi kalimat itu, karena penerimanya dev
  dan dev sudah menerima rincian lengkap.

### `.env.example`

Bagian ANTREAN KIRIM ditulis ulang: tidak ada lagi `KIRIM_JEDA_MS=1200`, tidak ada
`KIRIM_JEDA_ADAPTIF`. Hanya catatan bahwa tidak ada jeda tambahan, plus `# KIRIM_JEDA_MS=0`
sebagai jalan darurat (dikomentari).

## Uji

- **Baru** `test/uji-antrean-jeda.mjs` (11 cek), menggantikan `test/uji-antrean-adaptif.mjs`
  yang **dihapus**:
  - balasan kedua ~1,0 detik (bukan 5 detik), total dua balasan < 3 detik;
  - lima pesan beruntun: jarak antar pesan ~1,0 detik semua, tidak ada pelipatan;
  - nomor lain tidak ikut menunggu;
  - `KIRIM_JEDA_MS=2000` tetap dihormati (jarak terukur 2015 ms) → kemampuan darurat tidak hilang.
- `test/uji-ekspor.mjs`: bagian "berkas gagal 5x" menambah 4 cek kabar ke user (tepat satu,
  ke nomor pemilik, tanpa istilah teknis, menyuruh minta ulang). Pemeriksaan kabar dev & user
  kini memompa antrean dulu karena keduanya kena batas global 1 pesan/detik.
- `test/uji-antrean-kirim.mjs`: baris `KIRIM_JEDA_ADAPTIF = '0'` dihapus (env itu sudah tidak ada).
- `test/jalankan-semua-uji.cmd`: `uji-antrean-adaptif.mjs` → `uji-antrean-jeda.mjs`.

Hasil:

| Perintah | Hasil |
|---|---|
| `node test/uji-antrean-jeda.mjs` | SEMUA UJI JEDA ANTREAN LULUS |
| `node test/uji-ekspor.mjs` | SEMUA CEK LULUS (exit 0) |
| `node test/uji-antrean-kirim.mjs` | SEMUA UJI ANTREAN LULUS |
| `node test/uji-antrean-ulang.mjs` | SEMUA UJI ANTREAN ULANG LULUS |
| `node test/uji-antrean-blokir.mjs` | SEMUA UJI BLOKIR ANTREAN LULUS |
| `node test/uji-memori.mjs` | SEMUA CEK LULUS (exit 0) |
| `cmd /c test\jalankan-semua-uji.cmd` | **2561 LULUS / 0 GAGAL / 7 DILEWATI** |
| `npx vite build` | sukses (`dist/server.mjs` dibuat) |

Log suite lengkap: `artifacts/suite-2026-12-12-jeda.log`.
7 yang dilewati adalah validasi berkas dengan Python (openpyxl/Pillow/pypdf tidak terpasang
di mesin ini) — bukan kegagalan.

## Yang harus dilakukan di panel

1. **Hapus baris `KIRIM_JEDA_MS=5000`** (atau jadikan komentar) di `/home/container/.env`.
   Kalau baris itu ada, semua kiriman tetap dijeda 5 detik walau kode sudah bawaan 0.
2. Pasang paket upload terbaru (`cmd /c pack.cmd`), lalu restart.
3. Sesi WhatsApp di panel perlu **pairing ulang** (`bad-request` dari server WhatsApp =
   `auth_state/` tidak sehat). Hapus `auth_state/`, restart, scan QR. Jangan zip/pulihkan
   `auth_state/`.
4. Uji chat nyata: minta ekspor XLSX. Console harus mencetak
   `[kirim] berkas terkirim: <nama>`. Kalau tidak, jalankan `status_sistem` dan lihat bagian
   `gagal_kirim`; kalau berkas batal, user sekarang menerima kalimat "silakan minta ulang".

**Belum diuji di panel / chat nyata.**

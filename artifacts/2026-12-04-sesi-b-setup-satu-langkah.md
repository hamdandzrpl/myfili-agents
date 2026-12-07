# Sesi B — Setup buku satu langkah (2026-12-04)

Laporan hasil kerja. Bisa dibaca ulang tanpa konteks chat.

## Masalah yang diperbaiki

Sebelumnya untuk mulai mencatat, user harus melewati `atur_usaha` -> `saldo_awal` -> baru bisa
mencatat. Bot juga menanyakan jenis usaha dan status PKP ke user yang cuma mau mencatat jajan.
Itu tiga pertanyaan untuk satu kebutuhan.

## Yang berubah

### 1. `atur_usaha` cukup "nama" (`src/tools/buku.ts`)

- Parameter baru, keduanya opsional:
  - `saldo_awal` — integer rupiah, uang di kas/bank saat buku dibuat.
  - `akun_kas` — nama akun kas, bawaan `Kas (1101)`; dicari lewat `cariAkunKas` yang sudah ada.
- Kalau `saldo_awal` diisi, saldo dicatat lewat fungsi `saldoAwal()` di
  `src/buku/administrasi.ts` — **jalur yang sama** dengan tool `saldo_awal`. Tidak ada jurnal
  kedua, tidak ada aturan akuntansi baru.
- Buku, seed COA, pengguna pemilik, audit, dan saldo awal semuanya di dalam **satu**
  `denganTransaksi`. Kalau saldo awal gagal (mis. nominal 0), usaha juga di-rollback: tidak ada
  buku setengah jadi.
- Balasan tool menyebut tiga hal: buku siap, saldo awal tercatat (nominal + nomor jurnal + nama
  akun) atau belum, dan satu langkah berikutnya.
- `jenis_usaha`, `pkp`, `npwp` **tetap ada** sebagai parameter; tidak ada yang dihapus.

### 2. Instruksi: jangan tanya jenis usaha/PKP/NPWP (`src/agents/instruksi-buku.ts`)

- `blokBukuBelumAda` sekarang menyuruh model menanyakan **dua hal dalam satu alur**: nama buku,
  lalu berapa uang di kas/bank sekarang. Kalau user sudah menyebut keduanya, model langsung
  memanggil `atur_usaha` dengan `nama` + `saldo_awal` sekaligus.
- Baris tool `atur_usaha` di `blokBuku` (buku sudah ada) juga diperbarui: sebut `saldo_awal`.
- `ATURAN_BALASAN` dari Sesi A tidak diubah, tetap dipakai di kedua blok.

### 3. `status_setup` satu kalimat (`src/buku/pengguna.ts`)

Saran untuk item `saldo_awal` yang belum selesai sekarang:
"Tanyakan berapa uang di kas/bank sekarang, lalu catat sebagai saldo awal."
Sebelumnya menyebut nama tool (`saldo_awal`, `catat_transaksi`).

### 4. Tidak berubah

COA, aturan jurnal, `catat_transaksi`, `catat_penjualan`, gaji, dan skema database
(`user_version = 3`). Pemanggilan `atur_usaha` kedua untuk buku yang sama tetap berperilaku
seperti sebelumnya (memperbarui profil pemilik; nomor lain ditolak `usaha_sudah_ada`).

## Bukti uji

Berkas baru: `test/uji-setup-satu-langkah.mjs` — **36 cek**, masuk `jalankan-semua-uji.cmd`
sebagai berkas ke-13 (setelah `uji-buku-sesi2.mjs`).

| Bukti | Hasil |
|---|---|
| `atur_usaha` dengan nama saja | `ok: true`, 37 akun + 23 kategori, `saldo_awal: null`, teks menyebut "belum dicatat" + langkah berikutnya |
| `atur_usaha` + `saldo_awal` 750.000 | tepat 1 jurnal `saldo_awal`, debit = kredit 750.000, akun Kas 1101 = 750.000, Modal 3101 = 750.000, `saldoKas` = 750.000 |
| saldo awal kedua | ditolak `sudah_ada`, menyebut nomor jurnal pertama |
| nominal 0 dan -5000 | ditolak `nominal_tidak_valid`, **jumlah usaha tetap 0** (rollback penuh) |
| panggilan `atur_usaha` kedua oleh pemilik | `sudah_ada: true`, `usaha_id` sama, tetap 1 usaha, tidak menambah jurnal |
| nomor lain setelah buku ada | ditolak `usaha_sudah_ada` |
| `akun_kas: 'Bank'` | saldo masuk ke Bank 1102 (2.500.000), Kas 1101 tetap 0, teks menyebut "Bank (1102)" |
| `status_setup` sebelum saldo awal | saran satu kalimat, tidak menyebut nama tool |

Uji aturan prompt (`test/stub-buku.mjs` + `test/e2e-buku.mjs`) ditambah 3 sidik baru:
`setup_satu_langkah`, `setup_larang_tanya`, `setup_dua_hal`. Ketiganya terbukti ada di system
prompt sebelum buku dibuat; `setup_satu_langkah` juga terbukti ada sesudah buku dibuat.

## Angka uji

Mesin ini tidak punya Python ber-`openpyxl`/`Pillow`/`pypdf`, jadi 6 pemeriksaan format
dilewati (5 di `uji-ekspor.mjs`, 1 di `uji-gaji.mjs`).

| | Lolos | Gagal | Dilewati |
|---|---:|---:|---:|
| Baseline sebelum Sesi B (12 berkas) | 996 | 0 | 6 |
| Sesudah Sesi B (13 berkas) | **1032** | **0** | 6 |

Naik tepat 36 cek, sesuai berkas uji baru. `vite build` sukses (dijalankan di `sandbox/`).
`uji-panel.mjs` dan `uji-buku-sesi2.mjs` dijalankan ulang: keduanya "SEMUA CEK LULUS".

## Yang belum

- Perilaku model sungguhan: apakah ia benar-benar berhenti menanyakan PKP/jenis usaha dan
  langsung mengisi `saldo_awal` saat user menyebut nominal di WhatsApp. Baru terbukti sampai
  prompt dan tool, belum lewat percakapan nyata.
- `akun_kas` hanya menerima nama yang cocok dengan akun kas COA. Kalau user menyebut bank yang
  belum ada di COA (mis. "Bank BCA"), tool membalas `akun_tidak_dikenal` + pilihan; menambah akun
  kas baru masih di luar sesi ini.
- Uji model sungguhan (`uji-model-nyata-*`) tidak ikut dijalankan karena memanggil model berbayar.

# Bug hasil uji manual HP — 2026-12-14

Versi yang diuji user: zip `21:55` / commit `b4b9448`.
Laporan user datang lewat catatan di `fortesting.txt` + satu screenshot galat
WhatsApp. Tiga hal diperbaiki di sesi ini; satu hal sengaja belum disentuh.

---

## 1. `[JADWAL] laporan-mingguan gagal — mintaModel is not defined`

**Gejala:** setiap Senin 08:00 dev menerima **lima** pesan galat identik
(08:01, 08:02, 08:03, 08:04, 08:05).

**Sebab (dua bug sekaligus):**

1. `laporanMingguan()` di `src/jadwal.ts:411` memanggil `mintaModel(...)`.
   Fungsi itu **tidak pernah ada**; nama yang benar `panggilModel(...)`
   (`src/jadwal.ts:72`). Ini `ReferenceError` murni, bukan masalah model.
2. `jalankanJob()` hanya menulis kunci harian **setelah** job sukses. Karena
   job selalu melempar, kuncinya tidak pernah ditulis, sehingga job dicoba ulang
   **tiap menit** selama jendela toleransi `MENIT_TOLERANSI = 5`. Itu asal lima
   pesan.

**Kenapa lolos sejak commit awal (`fff9984`):**
`vite build` memakai esbuild/rolldown yang **tidak memeriksa nama tak
terdefinisi** (tidak ada typecheck di proyek: `typescript`/`tsc` tidak
terpasang). Dan `uji-jadwal.mjs` hanya menguji tool jadwal user — job perawatan
di `JOBS` tidak pernah dijalankan uji mana pun, apalagi job yang jadwalnya
mingguan.

**Perbaikan:**

- `mintaModel` → `panggilModel` dengan bentuk argumen yang sama seperti
  `laporanGalat()` (objek `{ type, body, attributes }`, bukan string).
- `jalankanJob()` menulis kunci harian **juga saat gagal**, jadi satu kegagalan
  = satu kabar, bukan lima. Komentar di kode menjelaskan alasannya.
- Uji baru `test/uji-jadwal-mingguan.mjs` (**10 cek**): job benar-benar jalan,
  pesan sampai ke outbox, tidak ada `mintaModel` di isi, panggilan kedua tidak
  menambah pesan, job tak dikenal mengembalikan `false`.
- `uji-jadwal.mjs` yang sudah ada **didaftarkan** ke `jalankan-semua-uji.cmd`
  (sebelumnya tidak pernah ikut suite).

---

## 2. Gambar dashboard terkirim, teks model tidak

**Gejala:** setelah pencatatan, user menerima PNG dashboard tetapi tidak ada
kalimat penjelasan. Muncul-hilang; user sempat mengganti model.

**Sebab:** dua jalur berbeda waktunya.

- Gambar masuk antrean di `useAgentFinish` (`src/agents/agent.ts:222`), yaitu
  **sebelum** balasan selesai.
- Teks jawaban masuk antrean **sesudah** balasan selesai
  (`src/channels/whatsapp.ts:912`).

Jadi kalau balasan selesai tanpa teks, gambar tetap berangkat dan teks tidak
ada. Dua penyebab yang menghasilkan itu, keduanya nyata:

1. **Model berhenti setelah memanggil tool** tanpa menulis kalimat. Perilakunya
   beda per model — cocok dengan "aku ganti model tadi".
2. **`catatPemakaian` melempar di `useResponseFinish`.** Dokumentasi Flue
   menyatakan hook ini *fail-fast*: satu galat menggagalkan seluruh balasan.
   `catatPemakaian` memakai `Math.max(0, Math.trunc(x))`; kalau `x` adalah
   `NaN` (provider melaporkan usage tidak lengkap), hasilnya tetap `NaN`, dan
   `NaN` yang masuk SQLite bisa melempar.

**Perbaikan (tanpa panggilan model tambahan):**

- `catatPemakaian` (`src/memori.ts`) tidak pernah melempar: angka dinormalkan
  lewat `angkaAman()` (`NaN`/`Infinity`/negatif → 0), dan penulisan DB dibungkus
  `try/catch` dengan satu `console.warn`.
- Hook di `agent.ts` juga dibungkus `try/catch` sebagai lapis kedua. Pencatatan
  biaya tidak boleh membunuh jawaban user.
- `src/agents/format-wa.ts`: aturan baru **"SETIAP balasan wajib berisi
  kalimat"** — kalau model memanggil tool, ia harus menutup dengan satu-dua
  baris hasil. Ini instruksi, bukan bot logic.
- Uji baru `test/uji-pemakaian-aman.mjs` (**9 cek**): angka aneh tidak melempar,
  DB tidak bisa ditulisi tidak melempar, aturan instruksi benar-benar ada.

---

## 3. Ekspor terasa "data hilang"

**Gejala:** user minta "rekap hari ini dalam excel", menerima XLSX berisi tiga
baris, lalu panik menyangka seluruh pembukuan hilang.

**Sebab (bukan bug, tapi desain yang menyesatkan):**

- `rekap_harian` memang hanya memuat transaksi hari itu.
- `rekap_periode` bahkan **tidak memuat daftar transaksi sama sekali** — hanya
  jumlah per akun (`src/buku/dokumen.ts:196`).

**Perbaikan:**

- Fungsi baru `riwayatTransaksi()` (`src/buku/laporan.ts`): seluruh jurnal final
  satu buku, urut lama → baru, batas 2000 baris, dengan tanda `dipotong` yang
  **diberitahu** (tidak dibuang diam-diam).
- `tabelRiwayatPenuh()` + `dokumenRiwayat()` (`src/buku/dokumen.ts`).
- Setiap ekspor **XLSX/CSV/ZIP** otomatis ditambah tabel "Seluruh Transaksi"
  beserta satu catatan penjelas. **PDF/PNG tetap ringkas** — menaruh 2000 baris
  di PDF membuat puluhan halaman dan lambat dikirim.
- Jenis ekspor baru **`riwayat`** untuk permintaan "semua data saya" /
  "jangan harian". Batas `batas` di tool naik 500 → 2000.
- Uji baru `test/uji-ekspor-riwayat.mjs` (**30 cek**): 5 transaksi lintas bulan
  + 1 jurnal saldo awal; membuktikan XLSX/CSV/ZIP memuat semuanya, PDF/PNG
  tidak, jenis `riwayat` jalan lewat tool, dan batas baris memberi tahu.

Catatan uji: `atur_usaha` dengan `saldo_awal` menulis **satu jurnal tambahan**
bertanggal hari ini. Uji menghitungnya eksplisit (`JUMLAH_SALDO_AWAL`) supaya
tidak pecah saat tanggal bergeser.

---

## 4. Belum disentuh (sengaja)

- **`Media upload failed on all hosts`** saat kirim slip PDF. Ini galat server
  WhatsApp (unggahan ke CDN mereka), bukan kode kita. Antrean sudah mencoba
  ulang 5x dengan jeda 15s → 5m. Usulan yang menunggu keputusan user: naikkan
  batas percobaan untuk berkas, atau tambahkan jalur cadangan PNG. **Belum
  dikerjakan** karena menunggu pilihan.
- **`koneksi terputus (kode 428)`** di screenshot: 428 = `connectionClosed`
  (koneksi ditutup pihak WhatsApp, biasanya sesi/perangkat). Bukan kode kita;
  `sambung()` sudah menyambung ulang otomatis. Tidak ada perubahan.
- **Log backup yang bikin bingung** (`dilewati: belum_jatuh_tempo`) — memang
  desainnya, belum diubah karena user memilih fokus #1 dan #2.

---

## Bukti

| Hal | Hasil |
|---|---|
| Suite penuh (`test\jalankan-semua-uji.cmd`) | **34 berkas LULUS, 0 GAGAL** (naik dari 30) |
| Uji baru | `uji-jadwal-mingguan` 10, `uji-ekspor-riwayat` 30, `uji-pemakaian-aman` 9 |
| `npx vite build` | sukses (491–865 ms) |
| Boot nyata `PORT=3999` | `/healthz` **200 ok**, log boot bersih |
| `BUKU_ENABLED=true` saat boot | fitur terbaca, tidak ada galat |

**Semua bukti lokal.** Belum ada satu pun diuji di panel.

## Berkas yang berubah

```
flue/apps/agent/src/jadwal.ts                 (bug mintaModel + kunci saat gagal)
flue/apps/agent/src/agents/agent.ts           (hook pemakaian aman)
flue/apps/agent/src/memori.ts                 (catatPemakaian tidak melempar)
flue/apps/agent/src/agents/format-wa.ts       (wajib ada kalimat)
flue/apps/agent/src/buku/laporan.ts           (riwayatTransaksi)
flue/apps/agent/src/buku/dokumen.ts           (tabelRiwayatPenuh, dokumenRiwayat)
flue/apps/agent/src/buku/ekspor/laporan.ts    (pasang tabel ke xlsx/csv/zip)
flue/apps/agent/src/tools/buku.ts             (jenis riwayat, batas 2000)
flue/apps/agent/test/jalankan-semua-uji.cmd   (3 uji baru + uji-jadwal)
flue/apps/agent/test/uji-jadwal-mingguan.mjs  (baru)
flue/apps/agent/test/uji-ekspor-riwayat.mjs   (baru)
flue/apps/agent/test/uji-pemakaian-aman.mjs   (baru)
```

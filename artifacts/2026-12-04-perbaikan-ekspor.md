# PERBAIKAN EKSPOR: KALIMAT, NAMA FILE, CHART, DAN GAYA

Tanggal rencana: **2026-12-04**. Selesai dikerjakan: **2026-12-04 16:45 WIB**.
Status: **SELESAI, terbukti lokal.** Hasil pelaksanaan ada di bagian **0** di bawah; rencana
aslinya dibiarkan utuh sebagai catatan keputusan.
Sumber temuan: laporan user di WhatsApp setelah `BUKU_ENABLED=true`.

---

## 0. HASIL PELAKSANAAN (baca ini dulu)

Empat masalah dikerjakan. Semua uji lama tetap lulus; ada uji baru untuk tiap perbaikan.

| # | Masalah | Perbaikan | Bukti |
|---|---|---|---|
| 1 | Teks tool memakai "masuk antrean kirim"; model mengganti judul | Teks tool + aturan instruksi | `uji-ekspor.mjs` 3 cek + model sungguhan |
| 2 | Nama file dobel tanggal | Satu cabang di `periodeBerkas` | 6 cek + nama nyata dari model |
| 3 | Tidak ada chart di Excel | `chart.ts` + `wb.addImage` di sheet Ringkasan | 8 cek + openpyxl + gambar diperiksa mata |
| 4 | Tidak ada aturan gaya | Blok "Gaya bicara" di `ATURAN_UMUM` | ikut masuk prompt, bukan template |

**Angka uji:** `test\jalankan-semua-uji.cmd` -> **1036 cek, 0 gagal, 0 dilewati** (12 berkas).
Sebelum perubahan: **1015 cek, 0 gagal, 0 dilewati**. Jadi +21 cek baru, tidak ada regresi.
Log: `artifacts/uji-baseline.log` (sebelum) dan `artifacts/uji-sesudah.log` (sesudah).

### Alat yang dipakai untuk uji

Python yang punya `openpyxl` + `Pillow` + `pypdf` di mesin ini:

```
C:\Users\ACER\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe
```

`python` di PATH **tidak** punya paket itu, jadi `DSH_PYTHON` wajib diarahkan ke path di atas:

```cmd
set DSH_PYTHON=C:\Users\ACER\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe
cd sandbox
test\jalankan-semua-uji.cmd
```

### 1. Kalimat ekspor — selesai

- `src/buku/ekspor/laporan.ts`: teks hasil sekarang
  `"Daftar Jurnal 4 Desember 2026 sedang dikirim sebagai XLSX (8 KB). ..."`
  (sebelumnya `"siap (XLSX, 8 KB)"`).
- `src/tools/buku.ts`: hasil tool menambahkan `Nama berkasnya <nama>`. Kata "antrean" hilang
  dari teks yang dilihat model. `description` tool juga dibersihkan: tidak lagi menyuruh model
  "sebut nama file dari tool" dan tidak menyebut antrean.
- `src/agents/instruksi-buku.ts` (`ATURAN_UMUM`): aturan baru — sebut judul laporan persis dari
  tool, larangan kata "antrean/outbox/queue", larangan "sudah diterima", dan kalau user minta
  format lain buat file baru sambil menyebut judul + format.
- **Tidak ada tool baru.** `antrean_id` tetap dikembalikan sebagai field data (tidak tampil ke
  user), jadi uji lama `uji-gaji.mjs` yang memeriksanya tetap lulus.

### 2. Nama file — selesai

`src/buku/dokumen.ts` menambah satu cabang sebelum `return dari_sampai`:

```ts
if (dari === sampai) return dari;
```

Hasil nyata dari model sungguhan: `Daftar-Jurnal_2026-12-04_Toko-Sinar-Jaya.xlsx`.
Rentang multi-hari tetap `2026-11-01_2026-11-30`; `rekap_harian` dan `neraca` tetap satu
tanggal; sebulan penuh tetap `2026-11` — semuanya diperiksa uji.

### 3. Chart PNG di XLSX — selesai

- Modul baru `src/buku/ekspor/chart.ts`: `chartDonut()` dan `chartBar()` merender SVG lalu
  `sharp().png()`. Lebar tetap 720 px, 8 warna kategorikal, angka lewat `rupiah()`, irisan nol
  dilewati, dan `undefined` kalau data kosong atau semua nol.
- `pilihGrafik(dok)` memilih data **dari `dok.ringkasan`/`dok.tabel` yang sudah ada** — tidak ada
  hitungan ulang dari database. Sesuai rencana: `laba_rugi` donut beban, `neraca` donut aset,
  `rekap_periode` bar masuk/keluar, `arus_kas` bar per kategori; `rekap_harian` dan `buku_besar`
  tanpa chart. Maksimal satu gambar per file (batas rencana dua).
- `renderXlsx` menempel gambar di sheet Ringkasan dengan `wb.addImage`. PDF/PNG/CSV tidak berubah.

**Jebakan yang ditemukan (penting untuk sesi berikutnya):** `addImage` dengan jangkar
`tl` + `ext` (oneCellAnchor) **tidak terbaca openpyxl**. ExcelJS selalu menulis atribut
`editAs` pada `oneCellAnchor`, dan `openpyxl` melempar
`TypeError: _AnchorBase.__init__() got an unexpected keyword argument 'editAs'` lalu diam-diam
mengosongkan `ws._images`. Gambarnya tetap ada di dalam ZIP dan tetap tampil di Excel — jadi
"XLSX punya gambar" tidak boleh diperiksa hanya dari byte. Perbaikannya: pakai jangkar
`tl` + `br` (twoCellAnchor). Sudah dikomentari di `xlsx.ts` supaya tidak diubah balik.

### 4. Gaya emoji — selesai

Blok "Gaya bicara" ditambahkan di `ATURAN_UMUM`: santai dan hangat, emoji paling banyak satu per
paragraf, tidak di angka/nama file, tidak saat galat serius, jangan menumpuk, dan penutup
"Ini arahan gaya, bukan pola balasan". Tidak ada kalimat balasan yang ditulis kode — tidak
melanggar larangan bot logic.

### Uji model sungguhan

Berkas baru `test/uji-model-nyata-ekspor.mjs` (tidak masuk `jalankan-semua-uji.cmd` karena
memanggil model berbayar). Hasil: **semua cek lulus**.

- Model menjawab: *"Laporan **Daftar Jurnal** untuk **4 Desember 2026** dalam format Excel (XLSX)
  sedang dikirim. Nama file: **Daftar-Jurnal_2026-12-04_Toko-Sinar-Jaya.xlsx**."*
  — judul benar, tidak ada kata antrean, tidak ada "laporan hari ini".
- Berkas `Laba-Rugi_2026-12_Toko-Sinar-Jaya.xlsx` dibuka openpyxl: `images 1 [('png', 720, 300)]`.
  Donutnya diperiksa dengan mata: "Komposisi beban — Beban Gaji Rp1.500.000, Beban Listrik dan
  Air Rp125.000, Total Rp1.625.000".

**Catatan kejujuran:** model menjawab *"Ekspor tidak menyebutkan adanya grafik"* karena teks tool
tidak menyebut chart. Itu benar dan tidak diubah — instruksi melarang model mengarang isi file.
Kalau nanti user perlu tahu ada grafik, tambahkan kalimatnya di teks tool, bukan di prompt.

### Yang TIDAK berubah

Logika pengiriman, `notifikasi.ts`, `memori.ts`, `whatsapp.ts`, `jadwal.ts`, tool gaji, skema
database (`user_version` tetap 3), `flue/packages/`, `boot.mjs`, `BUKU_ENABLED`/`BUKU_GAJI`
(tetap default `false`), dan tidak ada dependency baru (`sharp`/`exceljs` sudah terpasang).

### Yang belum terbukti

1. **Chart belum dilihat di Excel/LibreOffice sungguhan** — yang terbukti: PNG valid, terbaca
   openpyxl sebagai 1 gambar 720x300, dan XML DrawingML-nya benar. Tampilan aktual di Excel
   belum dicek; satu-satunya risiko nyata adalah posisi gambar menimpa catatan kalau ringkasan
   sangat panjang.
2. **Belum diuji di panel Pterodactyl.** Sama seperti fitur lain: font chart memakai
   `DejaVu Sans, Liberation Sans, Arial`, dan image panel mungkin tidak punya font itu (gejala:
   kotak-kotak). Fallback-nya PDF, yang tidak memakai chart.
3. **Model sungguhan dipanggil lewat HTTP, bukan WhatsApp** (itu batas yang sama dengan Sesi 4).
4. **Emoji belum diamati pada percakapan panjang.** Uji model tidak mengukur nada; yang terbukti
   hanya bahwa aturannya masuk prompt.

---

## 0. Ringkas

Empat masalah, semuanya kecil dan saling lepas:

| # | Masalah | Akar | Perbaikan |
|---|---|---|---|
| 1 | Agent bilang "File Excel laporan hari ini masuk antrean kirim" | Frasa internal bocor + model mengganti judul laporan | Ubah teks tool + aturan instruksi |
| 2 | Nama file `Daftar-Jurnal_2026-12-04_2026-12-04_Pertanian.xlsx` | `periodeBerkas` menggabung `dari_sampai` walau sama | Satu tanggal kalau rentangnya satu hari |
| 3 | Tidak ada pie chart di Excel | ExcelJS tidak punya API chart | Chart PNG ditempel ke sheet Ringkasan |
| 4 | Bot jarang pakai emoji | Tidak ada aturan gaya di prompt | Tambah blok gaya, hemat emoji |

**Yang TIDAK berubah:** logika pengiriman, tabel `outbox`, kontrak `DeliveredMessage`,
`catat_transaksi`, dan semua tool pembukuan lain.

---

## 1. Masalah 1: kalimat "masuk antrean kirim"

### Bukti

Teks yang benar-benar dikirim tool ke model (`src/tools/buku.ts:1030`):

```
`${hasil.teks} File ${hasil.berkas.nama} masuk antrean kirim.`
```

Dan `hasil.teks` (`src/buku/ekspor/laporan.ts:151`):

```
`${dok.judul} ${dok.periode} siap (${FORMAT}, ${KB} KB). ${ringkas}`
```

Jadi teks aslinya:

> Daftar Jurnal 2026-12-04 siap (XLSX, 8 KB). File Daftar-Jurnal_2026-12-04_2026-12-04_Pertanian.xlsx masuk antrean kirim.

Model lalu memparafrase menjadi "File Excel **laporan hari ini** masuk antrean kirim".
Kata "laporan hari ini" **tidak ada di kode mana pun** — itu karangan model.
Rangkanya dari tool, isinya diubah model.

**Kesimpulan:** bukan template, bukan sesi lain, bukan bot yang menyelip. Tapi model
mengganti nama laporan, dan frasa teknis bocor ke user.

### Kenapa "antrean" sebenarnya benar tapi membingungkan

`antreBerkas()` (`src/notifikasi.ts:83`) menulis baris ke tabel `outbox`, lalu langsung
memanggil `prosesAntrean()`. Kalau socket WhatsApp tersambung, file terkirim dalam
hitungan detik. Kalau putus, file menunggu.

Status akhir **tidak pernah dilaporkan balik ke model**. Model hanya tahu "sudah masuk
antrean", jadi ia memakai kata yang terdengar ragu. Itu jujur, bukan salah.

### Perbaikan

**1a.** Ganti teks hasil ekspor di `src/tools/buku.ts:1030` menjadi kalimat manusia:

```
teks: `${hasil.dokumen.judul} ${hasil.dokumen.periode} sedang dikirim sebagai ${format.toUpperCase()} (${KB} KB).`
```

Hilangkan kata "antrean". Sertakan **judul laporan** supaya model tidak perlu mengarang.

**1b.** Tambah aturan di `ATURAN_UMUM` (`src/agents/instruksi-buku.ts`):

```
- Saat menyebut file yang dikirim, sebut JUDUL LAPORAN persis seperti dari tool
  (misalnya "Daftar Jurnal", bukan "laporan hari ini") beserta nama filenya.
  Jangan menyederhanakan atau mengganti nama laporan.
- Jangan memakai kata "antrean", "outbox", "queue", atau istilah sistem lain ke user.
  Bilang "sedang dikirim". Jangan bilang "sudah diterima" karena kamu tidak tahu.
- Kalau user minta format lain setelah file terkirim, buat file BARU untuk format itu
  dan sebut judul + formatnya supaya tidak tertukar dengan file sebelumnya.
```

**1c. (opsional, perlu keputusan user)** Tool baru `status_kirim` yang membaca tabel
`outbox` dan melaporkan apakah berkas terakhir sudah `terkirim`. Ini menambah satu tool.
Tanpa ini, model memang tidak bisa tahu status akhir.

---

## 2. Masalah 2: nama file dobel tanggal

### Bukti

`src/buku/dokumen.ts:77`:

```ts
export function periodeBerkas(jenis, dari, sampai, tanggal?) {
  if (jenis === 'rekap_harian' || jenis === 'neraca') return tanggal ?? dari;
  if (dari.slice(0,7) === sampai.slice(0,7) && dari.endsWith('-01')) {
    // ...kalau sampai = akhir bulan, pakai YYYY-MM
  }
  return `${dari}_${sampai}`;   // <-- satu hari -> "2026-12-04_2026-12-04"
}
```

Untuk `daftar_jurnal` dengan `dari = sampai = 2026-12-04`, hasilnya dobel.

### Perbaikan

Tambah satu cabang sebelum `return`:

```ts
if (dari === sampai) return dari;
```

Efek: `Daftar-Jurnal_2026-12-04_Pertanian.xlsx`. Rentang lebih dari satu hari tetap
`YYYY-MM-DD_YYYY-MM-DD` (memang perlu dua tanggal).

Uji: `uji-ekspor.mjs` tambah pemeriksaan nama berkas untuk rentang satu hari.

---

## 3. Masalah 3: pie chart di Excel

### Fakta teknis

**ExcelJS tidak punya API chart.** Tidak ada `addChart`, tidak ada tipe chart. Ini
bukan keterbatasan konfigurasi, memang belum ada fiturnya.

Dua pilihan:

| Pendekatan | Hasil | Biaya | Risiko |
|---|---|---|---|
| **A. PNG chart ditempel** | Chart terlihat bagus, terbuka di Excel, tapi statis (tidak ikut berubah saat data diedit) | Kecil; renderer SVG→PNG sudah ada | Rendah |
| **B. Chart native XML** | Chart interaktif, ikut berubah, bisa ganti tipe | ~250–350 baris XML manual | Tinggi (rawan rusak, sulit diuji) |

**Rekomendasi: A dulu.** Laporan pembukuan hampir selalu dibaca, bukan diedit ulang.
Kalau klien benar-benar butuh interaktif, baru B.

### Rancangan A

**Modul baru:** `src/buku/ekspor/chart.ts`

```ts
export function chartDonut(data: Array<{label: string; nilai: number}>, judul: string): Buffer
export function chartBar(data: Array<{label: string; nilai: number}>, judul: string): Buffer
```

- Render SVG (sama seperti `png.ts`), lalu `sharp(...).png()`.
- Lebar 720 px, tinggi menyesuaikan jumlah irisan.
- Warna kategorikal 8 warna, teks putih di dalam donut.
- Angka diformat `rupiah()`, tidak ada angka mentah.
- Kalau semua nilai 0 atau data kosong: **jangan** buat chart, kembalikan `undefined`.

**Pemakaian di `renderXlsx`:**

```ts
// Setelah blok ringkasan, sebelum tabel
const komposisi = pilihDataKomposisi(dok); // dari ringkasan/tabel yang ada
if (komposisi) {
  const png = chartDonut(komposisi, 'Komposisi');
  const id = wb.addImage({ buffer: png, extension: 'png' });
  ring.addImage(id, { tl: { col: 3.2, row: 5 }, ext: { width: 420, height: 300 } });
}
```

`wb.addImage` **ada** di ExcelJS (bukan chart, tapi gambar). Ini jalur yang aman.

**Sumber data chart per jenis laporan:**

| Jenis | Pie/donut | Bar |
|---|---|---|
| `laba_rugi` | komposisi beban per kategori | pendapatan vs HPP vs beban |
| `rekap_periode` | komposisi keluar per kategori | masuk vs keluar per hari |
| `arus_kas` | — | operasi / investasi / pendanaan |
| `rekap_harian` | — | — (terlalu kecil) |
| `neraca` | komposisi aset | aset vs liabilitas+ekuitas |

Ambil dari `dok.tabel` yang sudah ada, jangan menghitung ulang dari database. Satu
sumber angka, sesuai prinsip yang sudah dipegang.

**Batas:** chart hanya untuk XLSX. PDF/PNG/CSV tidak berubah di sesi ini.

**Uji:** `uji-ekspor.mjs` — buka XLSX dengan `openpyxl`, pastikan `ws._images` tidak kosong
untuk laporan yang punya chart, dan tetap kosong untuk `rekap_harian`.

---

## 4. Masalah 4: emoji

Saat ini **tidak ada satu pun aturan gaya** di prompt. Model memilih nada netral.

Tambahkan blok kecil di `ATURAN_UMUM`:

```
Gaya bicara:
- Santai dan hangat, seperti admin yang membantu. Boleh pakai emoji secukupnya
  (paling banyak satu per paragraf), misalnya untuk konfirmasi atau peringatan.
- Jangan memakai emoji di angka, nama file, atau saat menyampaikan galat serius.
- Jangan menumpuk emoji di satu kalimat.
```

Batasan penting: ini **arahan gaya**, bukan template balasan. Model tetap memutuskan
kapan dan bagaimana. Tidak melanggar aturan "jangan bikin bot logic" karena tidak ada
kalimat yang ditulis kode.

---

## 5. File yang disentuh

| File | Perubahan |
|---|---|
| `src/tools/buku.ts` | teks hasil ekspor (baris ~1030) |
| `src/buku/dokumen.ts` | `periodeBerkas`: satu tanggal kalau `dari === sampai` |
| `src/agents/instruksi-buku.ts` | aturan sebut judul + larangan kata "antrean" + gaya emoji |
| `src/buku/ekspor/chart.ts` | **baru**: donut + bar PNG |
| `src/buku/ekspor/xlsx.ts` | tempel gambar chart ke sheet Ringkasan |
| `test/uji-ekspor.mjs` | nama file satu hari + gambar ada di XLSX |
| `artifacts/2026-12-04-perbaikan-ekspor.md` | laporan hasil (dibuat sesi pelaksana) |

Tidak disentuh: `notifikasi.ts`, `memori.ts`, `whatsapp.ts`, `jadwal.ts`, tool gaji,
skema database, `flue/packages/`.

---

## 6. Definisi selesai

1. Semua uji lama lulus (1015 cek) + uji baru untuk nama file dan chart.
2. Ekspor satu hari menghasilkan nama `Daftar-Jurnal_2026-12-04_<usaha>.xlsx`.
3. XLSX `laba_rugi` punya gambar chart; `rekap_harian` tidak.
4. XLSX bisa dibuka `openpyxl` tanpa error, dan gambar terhitung.
5. Teks tool tidak lagi memuat kata "antrean".
6. Uji dengan model sungguhan: minta ekspor, pastikan model menyebut judul laporan
   yang benar (bukan "laporan hari ini").
7. `docs/STATUS.md` + `docs/CODE-MAP.md` diperbarui.

---

## 7. Risiko

| Risiko | Mitigasi |
|---|---|
| Gambar chart membuat XLSX besar | Batasi 1–2 chart per file, lebar 720 px, PNG terkompresi |
| Font server tidak ada saat render chart | Sama seperti PNG laporan; uji di panel, fallback tanpa chart |
| Model tetap mengarang judul | Aturan instruksi tegas + teks tool memuat judul asli |
| Nama file berubah, uji lama gagal | Uji lama memakai `startsWith`, periksa dan sesuaikan bila perlu |
| Chart native diminta nanti | Jalur A tidak menghalangi; modul chart terpisah bisa dipakai ulang |

---

## 8. Prompt siap tempel

```text
Perbaiki empat hal pada ekspor laporan pembukuan. Baca AGENTS.md, docs/STATUS.md,
docs/RULES.md, docs/DECISIONS.md, docs/FLUE-CONTRACT.md, dan
artifacts/2026-12-04-perbaikan-ekspor.md (rencana ini).

Prasyarat: jalankan test\jalankan-semua-uji.cmd dengan DSH_PYTHON diarahkan ke Python
yang punya openpyxl + Pillow + pypdf. Semua 1015 cek harus lulus sebelum mengubah kode.

KONTEKS (sudah diverifikasi, jangan investigasi ulang):
- Teks tool ekspor (src/tools/buku.ts ~1030) memakai frasa "masuk antrean kirim" yang
  bocor ke user, dan model mengganti judul laporan menjadi "laporan hari ini".
- periodeBerkas (src/buku/dokumen.ts:77) menghasilkan nama dobel tanggal saat
  dari === sampai, mis. Daftar-Jurnal_2026-12-04_2026-12-04_Pertanian.xlsx.
- ExcelJS tidak punya API chart; yang tersedia hanya wb.addImage.
- Belum ada aturan gaya emoji di prompt.

TUGAS 1 — kalimat ekspor
- Ubah teks hasil di src/tools/buku.ts agar menyebut judul laporan + periode + format,
  tanpa kata "antrean". Contoh: "Daftar Jurnal 2026-12-04 sedang dikirim sebagai XLSX (8 KB)."
- Tambah aturan di ATURAN_UMUM (src/agents/instruksi-buku.ts): sebut judul laporan persis
  dari tool; jangan memakai kata antrean/outbox/queue; jangan bilang "sudah diterima";
  kalau user minta format lain, buat file baru dan sebut judul + formatnya.
- JANGAN menambah tool baru.

TUGAS 2 — nama file
- Di periodeBerkas, kalau dari === sampai kembalikan satu tanggal.
- Rentang multi-hari tetap dari_sampai; rekap_harian dan neraca tetap pakai tanggal.
- Tambah uji di test/uji-ekspor.mjs.

TUGAS 3 — chart PNG di XLSX
- Buat src/buku/ekspor/chart.ts: chartDonut() dan chartBar() menghasilkan Buffer PNG
  dari SVG + sharp. Lebar 720 px. Warna kategorikal. Angka diformat rupiah.
  Kembalikan undefined kalau data kosong atau semua nol.
- Di renderXlsx, tempel chart ke sheet Ringkasan dengan wb.addImage (bukan addChart).
  Pilih data dari dok.ringkasan/dok.tabel yang SUDAH ADA; jangan menghitung ulang dari DB.
- Aturan per jenis: laba_rugi -> donut komposisi beban; rekap_periode -> bar masuk vs keluar;
  arus_kas -> bar operasi/investasi/pendanaan; neraca -> donut komposisi aset;
  rekap_harian -> tanpa chart.
- Maksimal dua gambar per file. PDF/PNG/CSV tidak berubah.
- Tambah uji: XLSX laba_rugi punya gambar, rekap_harian tidak.

TUGAS 4 — gaya emoji
- Tambah blok gaya di ATURAN_UMUM: santai dan hangat, emoji secukupnya (maks satu per
  paragraf), tidak di angka/nama file, tidak saat galat serius.
- Ini arahan gaya, BUKAN template balasan.

ATURAN YANG TIDAK BOLEH DILANGGAR:
- Jangan sentuh notifikasi.ts, memori.ts, whatsapp.ts, jadwal.ts, tool gaji, skema database.
- Jangan install dependency baru.
- Jangan sentuh flue/packages/, node_modules/, dist/ manual, boot.mjs, startup Pterodactyl.
- Jangan mengarang API Flue atau API ExcelJS yang tidak ada.
- BUKU_ENABLED dan BUKU_GAJI tetap default false.
- Jangan bikin bot logic.

DEFINISI SELESAI:
- Semua uji lama lulus + uji baru.
- Ekspor satu hari: Daftar-Jurnal_2026-12-04_<usaha>.xlsx.
- XLSX laba_rugi punya gambar chart yang terbuka benar (cek dengan openpyxl).
- Teks tool tidak memuat "antrean".
- Uji model sungguhan: minta ekspor, pastikan model menyebut judul laporan yang benar.
- Tulis artifacts/2026-12-04-perbaikan-ekspor.md + perbarui docs/STATUS.md.

Kalau ada yang tidak jelas, tanya; jangan menebak.
```

# Desain ulang cermin Google Sheets — "sheet yang bisa menjelaskan dirinya sendiri"

Status: **USULAN, belum ada kode yang diubah.**
Tanggal: 2026-12-14
Pemicu: laporan pemilik — tab `Daftar` hanya memuat buku 3, 5, 6, padahal tab
`_data#7`, `Buku#7`, `Rekap#7`, `Status#7` ada di spreadsheet yang sama.

---

## 1. Masalahnya bukan "data hilang"

Data buku 7 **utuh** di sheet. Yang rusak adalah **daftar isinya**.

Tiga cacat yang saling memperparah:

| # | Cacat | Di mana | Akibat |
|---|---|---|---|
| A | `Daftar` disusun dari berkas lokal `data/sheets.json`, bukan dari tab yang benar-benar ada | `sinkron.ts:361` `tulisDaftar()` | begitu penanda satu buku hilang/berubah, buku itu **lenyap dari Daftar** |
| B | Pemulihan percaya `Daftar` saja; `_data#N` tidak pernah dipindai | `auto-pulih.ts:99` `kandidatBuku()` | restore hanya mengembalikan buku yang terdaftar → buku lain tertinggal di sheet |
| C | ID spreadsheet yang dipaksa gagal dibaca → penanda dihapus → **spreadsheet baru dibuat diam-diam** | `sinkron.ts:437` | data terpecah ke dua berkas, dan tidak ada yang memberi tahu |

Inti masalahnya satu kalimat: **`Daftar` diperlakukan sebagai sumber kebenaran, padahal ia cuma ringkasan.**

---

## 2. Prinsip desain baru

> **Setiap tab buku menjelaskan dirinya sendiri. `Daftar` hanya pintasan yang boleh
> dihapus kapan saja dan akan dibangun ulang otomatis.**

Konsekuensinya:

1. Sumber kebenaran "buku apa saja yang ada di spreadsheet ini" = **judul tab**.
2. `Daftar` **tidak pernah mengecil**. Ia hasil gabungan, bukan hasil penyaringan.
3. Yang tidak lengkap **ditampilkan sebagai tidak lengkap**, bukan disembunyikan.
4. Tidak ada tindakan merusak yang diambil diam-diam.

---

## 3. Bentuk sheet (inilah yang Anda uji)

Satu spreadsheet boleh memuat banyak buku. Untuk buku id 7:

| Tab | Isi | Siapa yang menulis | Boleh dihapus pemilik? |
|---|---|---|---|
| `Daftar` | indeks semua buku | bot, dibangun ulang tiap sinkron | **Ya** — akan dibuat ulang |
| `_data#7` | seluruh isi buku (JSON per baris) | bot | Jangan |
| `Buku#7` | jurnal yang enak dibaca manusia | bot | Boleh (akan ditulis ulang) |
| `Rekap#7` | ringkasan bulanan + saldo kas | bot | Boleh (akan ditulis ulang) |
| `Status#7` | **kartu identitas** + sidik | bot, ditulis paling akhir | Jangan |

### 3a. `Status#7` — ditambah 4 baris identitas

Sekarang `Status` hanya punya angka teknis. Akibatnya, untuk tahu nama & pemilik
sebuah buku, kode harus membaca `_data#7` yang bisa berisi ribuan baris. Itu
sebabnya `Daftar` tidak bisa dibangun ulang dengan murah — dan itu sebabnya
desain lama bergantung pada berkas lokal.

Bentuk baru (`versi_sheets` naik 2 → **3**):

```
kunci                  | nilai
usaha_id               | 7
nama                   | Pertanian            <- BARU
pemilik_jid            | 62812xxxxxxx         <- BARU
tipe_buku              | usaha                <- BARU
spreadsheet_id         | 1AbC...              <- BARU (deteksi data terpecah)
terakhir_sinkron       | 2026-12-14T06:25:00.000Z
terakhir_sinkron_wib   | 2026-12-14 13:25
jumlah_baris_data      | 412
jumlah_baris_buku      | 88
jumlah_jurnal          | 61
sidik                  | a1b2c3...
versi_sheets           | 3
catatan                | ...
```

`Status#N` cuma ~15 baris. Membaca 10 tab `Status` = 150 sel, bukan 10 × 4000 sel.
**Inilah yang membuat `Daftar` bisa dibangun ulang murah tanpa berkas lokal.**

### 3b. `Daftar` — kolom ditambah, dan boleh memuat "yatim"

```
usaha_id | nama           | pemilik_jid   | tipe_buku | keadaan     | jurnal | terakhir_sinkron     | tab_data
3        | Mie Ayam Maula | 62811...      | usaha     | lengkap     | 120    | 2026-12-14T06:45:00Z | _data#3
7        | Pertanian      | 62811...      | usaha     | lengkap     | 61     | 2026-12-14T06:25:00Z | _data#7
1        | -              | -             | -         | yatim       | -      | -                    | _data#1
2        | -              | -             | -         | tanpa_status| -      | -                    | _data#2
```

Arti `keadaan`:

| Nilai | Arti | Boleh dipulihkan? |
|---|---|---|
| `lengkap` | `_data#N` ada dan `Status#N` punya sidik | Ya |
| `tanpa_status` | `_data#N` ada, `Status#N` tidak ada / tanpa sidik | **Tidak** — tetapi tetap terlihat |
| `kosong` | tab `_data#N` ada tetapi tanpa baris | Tidak |
| `yatim` | tab ada, tetapi buku itu **tidak ada di database** | Tidak otomatis — pemilik memutuskan |

`yatim` sengaja ditampilkan: itu sisa buku yang sudah dihapus dari database. Ia
**tidak** dihidupkan kembali diam-diam, tetapi juga tidak boleh hilang dari
pandangan pemilik.

---

## 4. Perubahan kode (5 titik)

### 4.1 `tulisDaftar()` — `src/buku/sheets/sinkron.ts:361`

```ts
// SEBELUM: hanya buku yang penandanya menunjuk ke id ini
const keSini = penanda.id?.trim() === id || u.id === usahaId;

// SESUDAH: gabungan tiga sumber, tidak pernah menyaring
//   1. buku di database yang penandanya menunjuk ke spreadsheet ini
//   2. buku yang sedang disinkronkan sekarang
//   3. SETIAP judul tab `_data#N` yang benar-benar ada di spreadsheet
```

Nama/pemilik/tipe diambil dari `Status#N` (murah) → kalau tidak ada, dari baris
`usaha` di `_data#N` → kalau tidak ada, dari penanda lokal. Tidak ada yang
dibuang karena identitasnya tidak diketahui; kolomnya dibiarkan `-`.

`info.tab` sudah tersedia di `sinkronUsaha` (L614), jadi tidak ada panggilan
Google tambahan.

### 4.2 `daftarDariTab()` — `src/buku/sheets/daftar.ts:73`

Sekarang hanya membaca `Status#<id>`. Diubah supaya mengenali **`_data#<id>`
lebih dulu** (tab itu yang paling awal dibuat saat sinkron), lalu `Status`,
`Buku`, `Rekap`. Hasilnya `BukuDaftar[]` dengan `keadaan` terisi.

### 4.3 `kandidatBuku()` — `src/buku/sheets/auto-pulih.ts:99`

```ts
// SEBELUM
const dariDaftar = await bacaDaftar(sheetId, tabTersedia);
if (dariDaftar.length > 0) return dariDaftar;   // tab #7 diabaikan
return daftarDariTab(tabTersedia);

// SESUDAH: gabungan, Daftar hanya untuk melengkapi nama/pemilik
const hasil = new Map(daftarDariTab(tabTersedia).map(b => [b.usaha_id, b]));
for (const b of await bacaDaftar(sheetId, tabTersedia)) {
    hasil.set(b.usaha_id, { ...hasil.get(b.usaha_id), ...b });   // Daftar menang untuk nama
}
```

Buku ber-`keadaan` selain `lengkap` **dilewati dengan alasan yang disebut**, bukan
membuat seluruh pemulihan gagal (perilaku `dilewati` sudah ada di `pulihkan.ts`).

### 4.4 `pastikanSpreadsheet()` — `src/buku/sheets/sinkron.ts:437`

```ts
// SEBELUM: ID rusak -> hapus penanda -> buat spreadsheet baru (diam-diam)
if (error instanceof SheetsError && error.kode === 'tidak_ditemukan') {
    simpanPenanda(usahaId, { id: '', url: '' });
}
```

Diganti: **berhenti dan beri tahu**.

```
kode: 'spreadsheet_hilang'
alasan: Spreadsheet <id> tidak bisa dibuka lagi. Bot TIDAK membuat yang baru,
        supaya data tidak terpecah ke dua berkas. Kalau memang berkasnya sudah
        dihapus, jalankan rapikan_sheets dengan aksi "lupakan_spreadsheet".
```

Spreadsheet baru hanya dibuat kalau **belum pernah ada penanda sama sekali** dan
`BUKU_SHEETS_ID` kosong.

### 4.5 Tool baru `rapikan_sheets` — `src/tools/sheets.ts` (khusus pemilik)

Satu tool, tiga aksi, semuanya **melaporkan dulu**:

| Aksi | Yang dilakukan |
|---|---|
| `periksa` (bawaan) | pindai tab, tampilkan tabel `keadaan` per buku, tanpa menulis apa pun |
| `bangun_ulang_daftar` | tulis ulang `Daftar` dari tab yang ada (memperbaiki kasus Anda sekarang) |
| `lupakan_spreadsheet` | hapus penanda lokal setelah pemilik mengonfirmasi, supaya sinkron boleh mulai dari spreadsheet baru |

Tidak ada aksi yang menghapus tab. Tab `yatim` dibiarkan; pemilik yang
memutuskan lewat Google Sheets langsung.

---

## 5. Yang TIDAK berubah

Penting supaya tidak ada kejutan:

- Format `_data#N` (tabel/id/json) **tidak berubah** → sheet lama tetap terbaca.
- `sidikCermin()` dan `TABEL_SIDIK` **tidak berubah** → semua sidik yang ada
  sekarang tetap sah. Naiknya `versi_sheets` hanya penanda bacaan, bukan pagar.
- Format `.abk`, backup, dan `.xlsx` **tidak berubah**.
- Tidak ada env baru. Tidak ada dependency baru.
- `Daftar` yang sudah ada **tidak perlu** dimigrasi manual — sinkron pertama
  setelah deploy akan menimpanya dengan versi baru.

---

## 6. Rencana uji di sheet baru (untuk Anda)

Buat spreadsheet kosong, bagikan ke email service account sebagai **Editor**,
isi `BUKU_SHEETS_ID` dengan ID-nya. Lalu:

| # | Tindakan | Yang harus terlihat |
|---|---|---|
| 1 | Sinkron buku 1 | tab `Daftar`, `_data#1`, `Buku#1`, `Rekap#1`, `Status#1` muncul. `Daftar` 1 baris, `keadaan = lengkap` |
| 2 | Tambah buku 2, sinkron semua | `Daftar` **2 baris**. `_data#1` **utuh** (bukan tertimpa) |
| 3 | **Hapus tab `Daftar`** manual, lalu sinkron | `Daftar` kembali, isinya tetap 2 buku |
| 4 | **Hapus tab `Status#2`** manual | `Daftar` menampilkan buku 2 sebagai `tanpa_status`. Buku 2 **tidak hilang dari daftar** |
| 5 | Kosongkan isi `_data#2` (select all → delete) | `Daftar` menampilkan `kosong` |
| 6 | Jalankan pemulihan saat database kosong | Buku 1 kembali. Buku 2 dilewati **dengan alasan disebut** (`tanpa_status`) |
| 7 | Hapus buku 2 dari database, sinkron | `Daftar` menampilkan buku 2 sebagai `yatim` — terlihat, tidak dihidupkan |
| 8 | Ubah `BUKU_SHEETS_ID` ke ID yang tidak ada | Sinkron **gagal** dengan `spreadsheet_hilang`. **Tidak ada spreadsheet baru** di Drive |
| 9 | `rapikan_sheets` aksi `periksa` | tabel keadaan semua buku, tanpa mengubah apa pun |
| 10 | `rapikan_sheets` aksi `bangun_ulang_daftar` | `Daftar` ditulis ulang lengkap, `_data` tidak tersentuh |

Uji nomor **3, 4, dan 8** adalah tiga hal yang paling sering membuat orang panik.
Kalau ketiganya lolos, desain ini sudah jauh lebih tahan daripada yang sekarang.

---

## 7. Perkiraan besar perubahan

| Berkas | Perkiraan |
|---|---|
| `src/buku/sheets/daftar.ts` | +60 baris (tipe `keadaan`, `susunDaftar` kolom baru, `daftarDariTab` gabungan) |
| `src/buku/sheets/sinkron.ts` | ±50 baris (`tulisDaftar` gabungan, `pastikanSpreadsheet` berhenti) |
| `src/buku/sheets/auto-pulih.ts` | ±20 baris (`kandidatBuku` gabungan, lewati yang tidak lengkap) |
| `src/tools/sheets.ts` | +130 baris (`rapikan_sheets` 3 aksi) |
| `test/uji-sheets.mjs` | +40 cek (Daftar tidak mengecil, tab yatim, Status tanpa sidik, spreadsheet hilang) |
| `docs/GOOGLE-SHEETS.md` | bagian baru: arti kolom `keadaan` dan `rapikan_sheets` |

Tanpa perubahan skema database. Tanpa migrasi.

---

## 8. Tiga keputusan yang saya butuh dari Anda

1. **Tab `yatim`** (buku sudah dihapus dari database tetapi tabnya masih ada):
   tampilkan sebagai baris `yatim` di `Daftar` **(usulan saya)**, atau
   pindahkan namanya jadi `arsip_...` supaya `Daftar` bersih?

2. **`rapikan_sheets` boleh memulihkan buku yatim** menjadi buku baru
   (membaca `_data#N` lalu menyisipkannya ke database), atau cukup **melaporkan**
   dan pemilik yang memutuskan? Usulan saya: cukup melaporkan dulu — menghidupkan
   buku yang sudah dihapus tanpa diminta itu berbahaya.

3. **Kolom `spreadsheet_id` di `Status#N`**: ini membuat bot bisa mendeteksi
   "buku ini terakhir ditulis ke spreadsheet lain". Murah dan sangat membantu
   saat data terpecah, tetapi menambah satu baris yang terlihat teknis di sheet.
   Pakai atau tidak?

# Uji cermin Sheets di panel — pakai spreadsheet BARU

Panduan ini untuk orang yang mau menguji tapi bingung "bentuk ujinya seperti apa".
Semua langkah berupa: **kirim pesan apa** → **yang harus terlihat apa**.
Tidak perlu membaca kode.

Yang diuji: apakah bot bisa mengisi spreadsheet kosong dari nol, dan apakah sheet
tetap bisa "menjelaskan dirinya sendiri" saat ada tab yang dihapus orang.

---

## Persiapan (±10 menit, sekali saja)

### 1. Buat spreadsheet kosong

Google Sheets → **Blank spreadsheet** → beri nama misalnya `Uji Pembukuan`.
Jangan diisi apa pun. Tab `Sheet1` bawaan Google **boleh dibiarkan** — bot
mengabaikannya (nanti boleh dihapus sendiri).

### 2. Bagikan ke robot

Tombol **Share** → tempel email service account (yang ada di
`client_email` dalam `GOOGLE_SA_JSON`) → pilih **Editor** → Send.

> Kalau lupa emailnya: kirim **"status sheets"** ke bot, bot menyebut email
> service account yang terbaca.

### 3. Salin ID spreadsheet

Lihat URL-nya:

```
https://docs.google.com/spreadsheets/d/  >>> 1AbCdEfGh...xyz  <<<  /edit
```

Bagian di antara `/d/` dan `/edit` itulah ID-nya.

### 4. Isi `.env` di panel

File Manager → `/home/container/.env`. Tambahkan / perbaiki baris ini:

```
BUKU_ENABLED=true
BUKU_GAJI=true
BUKU_SHEETS=true
BUKU_SHEETS_ID=<ID dari langkah 3>
BUKU_SHEETS_MENIT=0
GOOGLE_SA_JSON=<base64 satu baris>
```

`BUKU_SHEETS_MENIT=0` artinya **sinkron tidak jalan sendiri** — hanya saat Anda
minta lewat chat. Ini penting saat menguji: kalau sinkron jalan tiap 15 menit,
tab yang Anda hapus bisa pulih sendiri sebelum sempat Anda lihat hasilnya.

### 5. Bersihkan sisa uji lama

Di File Manager, hapus kalau ada:

- `data/sheets.json` (penanda spreadsheet lama — kalau tertinggal, bot bisa
  mengira tab di sheet baru itu "yatim")
- `data/pembukuan.db-wal` dan `data/pembukuan.db-shm`

### 6. Pasang data uji

Unggah `pembukuan.db` dari folder ini ke `/home/container/data/pembukuan.db`
(**timpa** yang ada). Isinya 3 buku dummy, jadi hasilnya bisa dibandingkan
dengan `sheets-dummy-2026-12-14.xlsx`.

Lalu **Start** server.

---

## Uji 1 — spreadsheet kosong bisa diisi dari nol

**Kirim** (dari nomor `628119356210`):

> sinkron semua buku ke sheets

> **Penting:** kalimat "semua buku" itu wajib. Kalau hanya bilang "sinkron
> sheets sekarang", bot **hanya** mengisi buku yang sedang aktif (Warung Bu
> Sari) — itu perilaku yang benar, bukan bug. Untuk mengisi 3 buku sekaligus,
> sebut "semua buku". Kalau lupa, kirim lagi dengan "semua buku".

**Yang harus terlihat di Google Sheets:** 13 tab muncul

```
Daftar | _data#1 | Status#1 | Buku#1 | Rekap#1
       | _data#2 | Status#2 | Buku#2 | Rekap#2
       | _data#3 | Status#3 | Buku#3 | Rekap#3
```

Isi tab `Daftar`:

| usaha_id | nama | keadaan |
|---|---|---|
| 1 | Warung Bu Sari | `lengkap` |
| 2 | Kebun Pak Andi | `lengkap` |
| 3 | Dompet Pribadi Sari | `lengkap` |

**Cara memastikan isinya benar tanpa membaca kode:** buka
`sheets-dummy-2026-12-14.xlsx` (di folder ini) dan bandingkan tab per tab.
Harus **sama persis**, kecuali dua baris `terakhir_sinkron` dan
`terakhir_sinkron_wib` di `Status#N` — itu memang berubah tiap sinkron.

Kalau sama, artinya bot menulis ke sheet baru tepat seperti yang seharusnya.

> `Sheet1` bawaan Google tetap ada dan tidak apa-apa. Bot tidak membacanya.

---

## Uji 2 — tab `Daftar` dihapus orang

Ini kejadian yang dulu bikin pemilik panik ("buku saya hilang dari daftar").

**Lakukan:** klik kanan tab `Daftar` → **Delete**.

**Kirim:**

> periksa sheets

**Yang harus terlihat:** bot melaporkan ada **3 buku** yang tabnya masih utuh,
dan menyebut bahwa `Daftar` tidak lengkap / tidak ada. Buku **tidak** dianggap
hilang.

**Kirim:**

> bangun ulang daftar sheets

**Yang harus terlihat:** tab `Daftar` muncul lagi, isinya tetap **3 baris**
dengan keadaan `lengkap`.

> Sejak perbaikan 2026-12-14, "sinkron semua buku ke sheets" pun sudah membuat
> ulang `Daftar` yang terhapus. Jadi kalau Anda tidak sengaja sinkron lebih dulu
> dan tab `Daftar` sudah kembali sendiri, itu **perilaku yang benar**, bukan uji
> yang gagal. Untuk menguji `bangun ulang daftar sheets` secara terpisah, hapus
> lagi tab `Daftar` lalu langsung kirim perintah itu.

**Bukti tab data tidak disentuh:** jumlah baris `_data#1` masih **324**,
`_data#2` **102**, `_data#3` **81**. Kalau angka ini berubah, itu temuan.

---

## Uji 3 — tab `Status#2` dihapus orang

**Lakukan:** hapus tab `Status#2`.

**Kirim:**

> periksa sheets

**Yang harus terlihat:** buku #2 muncul dengan keadaan **`tanpa_status`** —
dan **tetap ada di daftar**. Ini inti perbaikannya: dulu buku seperti ini
lenyap dari `Daftar`.

**Kirim:**

> sinkron semua buku ke sheets

**Yang harus terlihat:** tab `Status#2` kembali, keadaan buku #2 balik jadi
`lengkap`.

> Lagi-lagi harus "semua buku" — kalau tidak, bot hanya menyinkron buku aktif
> (#1) dan `Status#2` tetap hilang.

---

## Uji 4 — ID spreadsheet salah

Ini uji "bot tidak boleh diam-diam membuat spreadsheet baru".

**Lakukan:** di `.env`, ganti `BUKU_SHEETS_ID` menjadi ID palsu, misalnya
`abcdefghijklmnop`. Lalu **Restart**.

**Kirim:**

> sinkron semua buku ke sheets

**Yang harus terlihat:**

- Bot **gagal**, bukan pura-pura sukses.
- Pesannya menyebut spreadsheet tidak bisa dibuka / ID tidak ditemukan
  (kode `tidak_ditemukan`).
- **Tidak ada spreadsheet baru** muncul di Google Drive Anda.

**Lalu kembalikan:** isi lagi `BUKU_SHEETS_ID` dengan ID yang benar → Restart →
sinkron lagi → normal, data lama masih utuh.

> Dua kode galat yang mirip, jangan tertukar:
> - `tidak_ditemukan` → ID di `.env` salah / berkasnya tidak bisa dibuka.
> - `spreadsheet_hilang` → spreadsheet yang **pernah dipakai** (tercatat di
>   `data/sheets.json`) sudah tidak ada, dan `.env` tidak menunjuk ID lain.
>   Bot berhenti dan **tidak** membuat berkas baru.
>
> Kalau ingin menguji `spreadsheet_hilang`: hapus `BUKU_SHEETS_ID` dari `.env`
> sementara (biar penanda lokal yang dipakai), lalu hapus/rename spreadsheet-nya
> di Drive, restart, dan sinkron.

---

## Uji 5 (opsional) — buku "yatim"

Buku yatim = tabnya masih ada di sheet, tapi bukunya sudah tidak ada di
database. Diuji tanpa menyentuh database, cukup ganti nama tab.

**Lakukan:** ganti nama 4 tab buku #3 menjadi nomor 9:

```
_data#3  -> _data#9
Status#3 -> Status#9
Buku#3   -> Buku#9
Rekap#3  -> Rekap#9
```

**Kirim:**

> periksa sheets

**Yang harus terlihat:** muncul buku **#9** dengan keadaan **`yatim`** —
terlihat, tapi bot **tidak** menghidupkannya sendiri.

**Kirim:**

> arsipkan yatim

**Yang harus terlihat:** bot **minta konfirmasi dulu** (karena ini mengubah
sesuatu). Setelah Anda setuju, tab berganti nama jadi `arsip__data#9` dst.
**Isi tab tidak dihapus.**

Untuk mengembalikan: ganti nama tabnya kembali ke `_data#3` dst.

---

## Cara membaca kolom `keadaan` di `Daftar`

| Nilai | Artinya | Perlu tindakan? |
|---|---|---|
| `lengkap` | Tab data + Status ada dan sidiknya cocok | Tidak |
| `tanpa_status` | Tab data ada, `Status#N` hilang → isinya belum bisa diverifikasi | Sinkron ulang |
| `kosong` | Tab data ada tapi tidak ada barisnya | Sinkron ulang |
| `yatim` | Tab ada, bukunya sudah tidak ada di database | Arsipkan, atau pulihkan |
| `arsip` | Tab sudah diganti nama berawalan `arsip_` | Tidak |

---

## Kalau ada yang tidak sesuai

Catat tiga hal ini, lalu kirim ke saya:

1. **Uji nomor berapa** (1–5).
2. **Pesan bot** apa adanya (screenshot paling mudah).
3. **Nama tab** yang benar-benar ada di spreadsheet saat itu.

Jangan hapus spreadsheet atau `.env` dulu — supaya bisa diperiksa ulang.

---

## Ringkasan cepat

| # | Tindakan | Lulus kalau |
|---|---|---|
| 1 | Spreadsheet kosong + "sinkron semua buku ke sheets" | 13 tab muncul, `Daftar` 3 baris `lengkap`, isi sama dengan `.xlsx` |
| 2 | Hapus `Daftar` → "periksa sheets" → "bangun ulang daftar sheets" | `Daftar` balik 3 baris, `_data#N` tidak berubah jumlah barisnya |
| 3 | Hapus `Status#2` → "periksa sheets" | Buku #2 tampil `tanpa_status`, **tidak hilang** |
| 4 | `BUKU_SHEETS_ID` palsu → restart → sinkron | Gagal dengan pesan jelas, **tidak ada spreadsheet baru** |
| 5 | Rename tab #3 jadi #9 → "periksa sheets" | Buku #9 tampil `yatim`, tidak dihidupkan sendiri |

Uji **1, 2, 3** adalah tiga yang paling penting. Kalau ketiganya lolos, perbaikan
ini sudah bekerja untuk kejadian yang paling sering membuat data terlihat hilang.

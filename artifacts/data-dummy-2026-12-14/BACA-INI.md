# Data dummy uji — 2026-12-14

Data **palsu**, dibuat lewat tool asli app (bukan tulis tangan ke database), supaya
bentuknya sama persis dengan hasil chat sungguhan. Aman dipakai di panel uji, **jangan**
dicampur ke data pelanggan.

## Isi folder

| Berkas | Isi |
|---|---|
| `pembukuan.db` | Database pembukuan siap pakai: 3 buku, 31 jurnal, gaji 1 bulan final. |
| `sheets-dummy-2026-12-14.xlsx` | Isi spreadsheet hasil sinkron **asli** dari DB di atas (sidik, `Daftar`, `Status#N` dihitung kode sinkron). Dipakai sebagai **pembanding**, bukan titik awal. |
| `UJI-DI-PANEL.md` | **Baca ini kalau bingung mau uji apa.** 5 skenario uji di spreadsheet baru: pesan yang dikirim + hasil yang diharapkan. |
| `skrip/` | Skrip pembuat/penguji, kalau perlu dibuat ulang. |

## Isi datanya

| Buku | Pemilik (nomor WA) | Tipe | Isi |
|---|---|---|---|
| #1 Warung Bu Sari | `628119356210@s.whatsapp.net` | usaha | 20 jurnal Nov–Des 2026, 3 karyawan, absensi 2 bulan, 1 pinjaman, gaji November final, 2 faktur (1 utang, 1 piutang) |
| #2 Kebun Pak Andi | `6282115426229@s.whatsapp.net` | usaha | 8 jurnal Nov–Des 2026 (pupuk, bibit, pestisida, 2× panen, upah panen, transfer kas) |
| #3 Dompet Pribadi Sari | `628119356210@s.whatsapp.net` | pribadi | 3 jurnal (saldo awal + 2 prive) |

Nomor `6282115426229` sengaja didaftarkan sebagai **admin** di buku #1, sekaligus
**pemilik** buku #2. Itu keadaan yang menguji perbaikan "admin di buku orang lain boleh
punya buku sendiri".

Nomor `628119356210` punya **dua** buku (usaha + pribadi), dan buku aktifnya kembali ke
Warung Bu Sari. Itu menguji `daftar_buku` / `pilih_buku` dan tab per buku dalam satu
spreadsheet.

Ringkasan yang sudah diverifikasi:

- 31 jurnal, semua **balance** (debit = kredit), 0 jurnal tidak balance.
- `PRAGMA integrity_check` = ok, `foreign_key_check` = 0 pelanggaran, `user_version` = 6.
- 129 baris absensi, 1 payroll final (`G-2026-11`), 2 faktur terbuka.
- Total saldo kas seluruh buku: **Rp107.893.500**.

## Cara pakai A — hanya database (uji chat & laporan)

1. Matikan server panel.
2. Unggah `pembukuan.db` ke `/home/container/data/pembukuan.db` lewat File Manager
   (**timpa** yang ada; kalau masih ada `pembukuan.db-wal` / `-shm` lama, hapus dulu).
3. Pastikan `.env` berisi `BUKU_ENABLED=true` (dan `BUKU_GAJI=true` kalau mau uji gaji).
4. Start. Chat dari nomor `628119356210` atau `6282115426229`.

> Catatan: mengganti `pembukuan.db` **tidak** menghapus `data/sheets.json`. Kalau di
> server sudah ada penanda Sheets lama, `rapikan_sheets` bisa mengira tab lama itu yatim.
> Untuk uji Sheets yang bersih, hapus `data/sheets.json` juga.

## Cara pakai B — uji cermin Google Sheets

**Rekomendasi: pakai spreadsheet BARU yang kosong**, jangan impor `.xlsx`.
Dengan sheet kosong, bot harus membangun semua tab dari nol — itu justru yang
ingin diuji. Berkas `sheets-dummy-2026-12-14.xlsx` dipakai sebagai **pembanding**
(hasil yang seharusnya), bukan sebagai titik awal.

Langkah lengkap + 5 skenario uji ada di **`UJI-DI-PANEL.md`** di folder ini.

Ringkasnya:

1. Google Sheets → **Blank spreadsheet** (kosong, jangan diisi).
2. **Share** ke email service account sebagai **Editor**.
3. Salin ID dari URL (antara `/d/` dan `/edit`) ke `BUKU_SHEETS_ID` di `.env`.
4. Set `BUKU_SHEETS=true` dan **`BUKU_SHEETS_MENIT=0`** (supaya sinkron hanya
   jalan saat diminta — penting saat menguji tab yang dihapus).
5. Unggah `pembukuan.db` seperti cara A, hapus `data/sheets.json` lama, start.
6. Kirim **"sinkron semua buku ke sheets"** (kata "semua buku" wajib — tanpa itu
   bot hanya mengisi buku yang aktif).
7. Bandingkan hasilnya dengan isi `sheets-dummy-2026-12-14.xlsx` tab per tab.

Setelah sinkron, tab di Google harus **sama** dengan isi `.xlsx` ini kecuali
`terakhir_sinkron` / `terakhir_sinkron_wib` (berubah tiap sinkron). Kalau berbeda
di bagian lain, itu temuan.

### Urutan uji yang disarankan

Lihat `UJI-DI-PANEL.md` — 5 skenario lengkap dengan pesan yang dikirim dan hasil
yang diharapkan. Tiga yang paling penting:

1. Hapus tab `Daftar` → "periksa sheets" → "bangun ulang daftar sheets".
2. Hapus tab `Status#2` → "periksa sheets" → harus tampil `tanpa_status`,
   **bukan** hilang dari daftar.
3. `BUKU_SHEETS_ID` diisi ID palsu → restart → sinkron harus gagal dengan pesan
   jelas (kode `tidak_ditemukan`) dan **tidak ada** spreadsheet baru muncul di Drive.

## Bukti yang sudah dijalankan (lokal, Google ditiru)

| Uji | Hasil |
|---|---|
| `cek-dummy-pulih` — baca `.xlsx`, pulihkan 3 buku ke DB kosong | **46 LULUS / 0 GAGAL** |
| `cek-dummy-auto-pulih` — jalur boot `autoPulihSheets()` | **18 LULUS / 0 GAGAL** |

Pada uji auto-pulih, buku #2 **dilewati** dengan kode `bukan_pemilik` karena
`WA_DEV_NUMBER` diisi nomor pemilik buku #1/#3 — itu perilaku yang benar (pemulihan
otomatis hanya untuk pemilik yang nomornya nomor dev), bukan kegagalan.

## Skrip pembuatnya (kalau perlu dibuat ulang)

Ada di subfolder `skrip/`. **Bukan bagian app**, tidak ikut zip deploy. Untuk menjalankan,
salin dulu ke `sandbox/` (skrip mengimpor `./src/...` dan `exceljs` dari sana), lalu:

```powershell
copy artifacts\data-dummy-2026-12-14\skrip\*.mjs sandbox\
cd sandbox
node buat-dummy.mjs          # tulis ulang pembukuan.db
node buat-dummy-sheets.mjs   # tulis ulang .xlsx dari sinkron asli
node cek-dummy-pulih.mjs     # 46 cek: .xlsx -> DB kosong
node cek-dummy-auto-pulih.mjs # 18 cek: jalur boot autoPulihSheets()
```

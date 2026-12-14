# Ekspor jadi satu berkas penuh (2026-12-14, lanjutan)

Permintaan pemilik setelah uji HP, di `sisatest.txt` bagian A2:

> comment : ini Namanya rekap harian, harusnya total semuanya.

Dan di `fortesting.txt`:

> tadi sempet panik kirain data ada ilang ilang, ternyata yg di export itu
> harian, saranku ubah jadi full aja jangan ada harian/mingguan/bulanan.

Jadi bukan cuma "tabel tambahan": nama dan bentuk berkasnya sendiri harus
berhenti menyebut harian/periode.

---

## Yang berubah

### 1. Dokumen baru `dokumenPembukuanLengkap()` (`src/buku/dokumen.ts`)

- Judul: **"Rekap Pembukuan"** (bukan "Rekap Harian").
- Nama berkas: **`Rekap_<dari>_<sampai>_<usaha>.xlsx`** (bukan
  `Rekap-Harian_...`). Entri baru di `JUDUL_BERKAS`: `lengkap: 'Rekap'`.
- Tabel pertama **selalu** "Seluruh Transaksi" (semua catatan, urut lama → baru,
  batas 2000 baris, dipotong **diberitahu**).
- Ringkasan laporan asli tetap di atas tabel, dan tabel laporan asli ikut di
  bawah tabel transaksi — jadi pertanyaan "rekap hari ini" tetap terjawab.
- Catatan penjelas: "Berkas ini memuat seluruh catatan buku, bukan hanya satu
  hari atau satu periode."

### 2. `bangunDokumen()` (`src/buku/ekspor/laporan.ts`)

Untuk **XLSX / CSV / ZIP** dengan jenis apa pun kecuali:

- `rekap_gaji` — isinya data karyawan, bukan jurnal;
- `riwayat` — sudah berarti "seluruh catatan tanpa ringkasan periode";

maka dokumen yang dipakai adalah `dokumenPembukuanLengkap()`. Tabel laporan
asli yang isinya sudah tercakup riwayat (tabel berjudul "Transaksi") dibuang
supaya tidak dobel.

**PDF/PNG tetap ringkas** sesuai periode. Alasannya teknis: 2000 baris di PDF
jadi puluhan halaman dan lambat dikirim lewat WhatsApp.

### 3. Deskripsi tool `ekspor_laporan` (`src/tools/buku.ts`)

Model sekarang diberi tahu bahwa XLSX/CSV/ZIP **selalu** berisi seluruh buku,
dan harus menyebut itu apa adanya ke pemilik. Tanpa ini model akan bilang
"ini rekap hari ini saja" padahal berkasnya penuh — persis kebingungan yang
mau dihilangkan.

---

## Bukti

Uji baru di `test/uji-ekspor-riwayat.mjs` (bertambah 9 cek dari 30 → 39):

| Cek | Hasil |
|---|---|
| xlsx/csv/zip: judul dokumen "Rekap Pembukuan" | LULUS |
| xlsx/csv/zip: nama berkas mulai `Rekap_` | LULUS |
| xlsx/csv/zip: catatan "memuat seluruh catatan buku" | LULUS |
| xlsx/csv/zip: catatan "Ringkasan di atas adalah Rekap Harian" | LULUS |
| pdf/png: tetap tanpa tabel seluruh transaksi | LULUS |
| jenis `riwayat`: nama tetap `Riwayat-Transaksi_` | LULUS |

Uji manual lewat tool sungguhan (3 transaksi: saldo awal + 1 bulan lalu + 1 hari
ini), minta `rekap_harian` XLSX tanggal hari ini:

```
nama_berkas: Rekap_2026-10-05_2026-12-14_Toko-Cek.xlsx
judul:       Rekap Pembukuan
ringkasan:   Jumlah transaksi 3 · Baris di berkas 3 · Total nilai Rp3.350.000
             Masuk Rp350.000 · Keluar Rp0 · Sisa kas Rp1.350.000 · Transaksi 1
```

Artinya: berkas memuat **3** transaksi (bukan 1), sementara ringkasan tetap
menjawab "hari ini" (1 transaksi, masuk 350rb).

| Hal | Hasil |
|---|---|
| Suite penuh | **34 berkas LULUS / 0 GAGAL** |
| `npx vite build` | sukses (638 ms) |

**Belum diuji di panel.**

## Berkas yang berubah

```
flue/apps/agent/src/buku/dokumen.ts          (dokumenPembukuanLengkap + JUDUL 'lengkap')
flue/apps/agent/src/buku/ekspor/laporan.ts   (bangunDokumen: xlsx/csv/zip -> penuh)
flue/apps/agent/src/tools/buku.ts            (deskripsi ekspor_laporan)
flue/apps/agent/test/uji-ekspor-riwayat.mjs  (+9 cek)
sisatest.txt                                 (A2 ditulis ulang sesuai perilaku baru)
```

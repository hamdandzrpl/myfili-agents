# Dashboard "Belum ada pengeluaran bulan ini" padahal ada Rp2.977.000 (2026-12-12)

## Gejala

Buku "Pribadi" (usaha_id 2), 5 transaksi pengeluaran kategori **Pembelian** pada 04/12/2026,
total **Rp2.977.000**. Gambar dashboard 12/12/2026 menampilkan:

| Bagian | Isi | Benar? |
|---|---|---|
| Kartu "Kas minus" | -Rp2.977.000 | Benar |
| Kartu "Uang keluar hari ini" | Rp0 | Benar (transaksinya tanggal 4) |
| Grafik 7 hari terakhir | "tidak ada transaksi" | Benar |
| **"Pengeluaran terbesar bulan ini"** | **"Belum ada pengeluaran bulan ini"** | **SALAH** |

Data tidak hilang: `rekap_periode` dan `rekap_harian` sama-sama melaporkan Rp2.977.000 dengan
pengeluaran terbesar **Persediaan**.

## Akar masalah

`src/buku/ekspor/dashboard.ts` mengambil blok "Pengeluaran terbesar bulan ini" dari
`labaRugi().beban_akun`:

```ts
const beban = [...laba.beban_akun]   // hanya akun bertipe 'beban'
```

`labaRugi()` sengaja hanya memuat akun bertipe **beban** dan **hpp** (itu isi laporan laba rugi).
Kategori **Pembelian** dipetakan ke akun **1301 Persediaan**, yang bertipe **aset** — jadi
pembelian persediaan tidak pernah muncul di `beban_akun`, walau uangnya benar-benar keluar dari
kas. Hasilnya dashboard berkata "Belum ada pengeluaran" sementara kartu kas menunjukkan minus.

Jendela waktunya sudah benar (`awalBulan`..`akhirBulan`); yang salah sumber datanya.

Bug yang sama ada di `rekapPeriode()`: baris `Pengeluaran terbesar: ...` juga memakai daftar
beban/hpp, sehingga rekap periode untuk kasus ini tidak menyebut Persediaan sama sekali.

## Perbaikan

Fungsi baru di `src/buku/laporan.ts`:

```ts
export function pengeluaranPeriode(usahaId, dari, sampai): PengeluaranAkun[]
```

Mengambil **akun lawan kas** dari jurnal final yang benar-benar mengeluarkan uang dari kas/bank
(`a.is_kas = 0`, jurnal punya baris kas dengan `kredit > debit`), dikelompokkan per akun,
diurutkan menurun. Ini mencakup beban, hpp, **dan** aset seperti Persediaan/Peralatan.

Dipakai di dua tempat:

| Berkas | Perubahan |
|---|---|
| `src/buku/ekspor/dashboard.ts` | `dataDashboard()` memakai `pengeluaranPeriode(...)` untuk `beban` (donut + legenda), bukan `laba.beban_akun`. |
| `src/buku/laporan.ts` | `rekapPeriode()` memakai `pengeluaranPeriode(...)[0]` untuk baris `Pengeluaran terbesar`. |

Tidak ada perubahan skema DB, tidak ada dependency baru, dan `labaRugi()` tidak diubah (laporan
laba rugi memang tidak boleh memuat akun aset).

## Bukti

- Reproduksi lokal sebelum perbaikan: `labaRugi.beban_akun = []`, `rekapPeriode.keluar = 2977000`,
  `dashboard.beban = []` → gambar mencetak "Belum ada pengeluaran bulan ini".
- Sesudah perbaikan: `dashboard.beban = [{ label: 'Persediaan', nilai: 2977000 }]`,
  `rekapPeriode.teks` memuat `Pengeluaran terbesar: Persediaan Rp2.977.000`.
- Uji baru di `test/uji-dashboard.mjs`, bagian "pengeluaran persediaan ikut tampil": 8 cek
  (5 pencatatan berhasil, labaRugi memang tidak memuat Persediaan, rekapPeriode mencatat
  2.977.000, dashboard memuat Persediaan, dashboard tidak lagi kosong, teks rekap periode
  menyebut Persediaan, SVG tidak mencetak "Belum ada pengeluaran", SVG mencetak Persediaan).
- Suite penuh: **2646 LULUS / 0 GAGAL** (baseline 2634; +8 cek dashboard, +4 dari perubahan
  hitungan cek lain).
- `npx vite build` sukses.

## Catatan untuk sesi berikutnya

- Jangan mengembalikan blok pengeluaran dashboard ke `labaRugi().beban_akun`.
- Kalau nanti ada bagian lain yang butuh "uang keluar per kategori", pakai `pengeluaranPeriode()`
  supaya konsisten dengan `rekapHarian().pengeluaran_terbesar` (yang memang sudah benar karena
  memakai akun lawan kas).
- Belum diuji di panel.

# UX konfirmasi chat, dashboard PNG, dan Excel jurnal

Tanggal: 2026-12-13 (Asia/Jakarta)
Status: **terbukti lokal** (suite + build + boot nyata). Belum diuji di panel / chat WhatsApp nyata.

## Masalah yang dilaporkan

1. Konfirmasi chat bertele-tele: bot mengulang pertanyaan, menanyakan hal yang sudah dijawab,
   dan menampilkan ulang seluruh daftar (mis. daftar karyawan dari foto).
2. Dashboard PNG membingungkan: "uang masuk hari ini" tampak seperti penjualan padahal isinya
   saldo awal (modal), dan nominal di baris log lebih besar dari uang yang benar-benar diterima.
3. Excel kurang detail: tidak ada kolom Kas/Bank, akun lawan, status, dan tidak ada rincian
   debit/kredit sehingga tidak bisa dicocokkan dengan buku besar.

## Perubahan

### 1. Konfirmasi chat (`src/agents/format-wa.ts`, `src/agents/instruksi-buku.ts`)

- Blok baru **"Aturan konfirmasi (berlaku untuk semua hal)"** di `format-wa.ts`: satu balasan =
  satu keputusan; jangan tanya ulang yang sudah jelas; "iya/ok/lanjut" = persetujuan, langsung
  jalankan; bentuk konfirmasi maksimal 5 baris (status, apa yang dicatat, di mana uangnya,
  akibatnya, satu tawaran); kabar gagal di baris pertama; jangan mengulang daftar panjang.
- Batas panjang balasan: inti wajib di 4 baris pertama karena WhatsApp memotong setelahnya.
- `instruksi-buku.ts`: blok **`ATURAN TANYA ULANG`** di `ATURAN_UMUM` — jangan bertanya ulang,
  pakai satu-satunya akun kas yang bersaldo (sebut alasannya satu baris), tanggal default hari ini,
  satu balasan satu keputusan. Aturan yang sama diulang di bagian kebiasaan mencatat.
- Foto daftar karyawan: ringkasan (jumlah orang + total gaji pokok + tunjangan, satu baris per
  nama) dan **bukan** seluruh daftar; >8 orang -> 5 baris + "dan N lainnya". Setelah user
  membenarkan, langsung simpan tanpa konfirmasi kedua.

### 2. Dashboard PNG (`src/buku/ekspor/dashboard.ts`)

- `DataDashboard` diperluas: `kas_tunai`, `kas_bank`, `akun_kas[]`, `masuk_bruto`,
  `masuk_bersih`, `masuk_modal`, `piutang`, `hutang`, `log[]`.
- **Saldo awal dipisah dari pemasukan**: `modalHarian()` menghitung `saldo_awal` yang menyentuh
  akun kas pada tanggal itu. Kartu "Uang masuk hari ini" menampilkan `masuk_bersih`
  (= `rekapHarian.masuk` − modal) dan baris catatan menyebut "+ saldo awal Rp… (bukan
  pemasukan)". Bar 7 hari juga dibersihkan dari modal.
- **Nominal log = perpindahan kas**, bukan `SUM(debit)`. Jurnal penjualan ber-HPP punya empat
  baris (Kas/Penjualan/HPP/Persediaan), jadi `SUM(debit)` = omzet + HPP dan tampil dua kali.
  Query memakai `SUM(CASE WHEN a.is_kas = 1 THEN debit - kredit ELSE 0 END)`.
  Jenis `saldo_awal` diberi arah `lain` agar tidak tampak seperti pemasukan. Jurnal yang tidak
  menyentuh kas sama sekali (mis. penyusutan) juga `lain` dan diberi label "tanpa uang tunai",
  bukan "+Rp0".
- Bagian baru **"Catatan hari ini"**: daftar jurnal hari itu dengan arah dan nominal kas.
- Kartu memakai `rupiahRingkas()` ("Rp7,1 jt") untuk catatan kecil supaya tidak terpotong;
  akun kas bersaldo nol tidak dicetak; hari tanpa transaksi diberi keterangan
  "tidak ada transaksi" alih-alih deretan Rp0 merah.
- `teks[]` ikut memuat per akun kas, piutang, hutang, dan log — angka di gambar sama dengan
  angka di teks.

### 3. Excel & PDF (`src/buku/laporan.ts`, `src/buku/dokumen.ts`, `src/buku/ekspor/*`)

- `daftarJurnal()` dapat field baru **`nilai`** per jurnal: perpindahan kas/bank bila jurnal
  menyentuh kas, selain itu `SUM(debit)`. `total` tetap ada dan diberi komentar bahwa untuk
  jurnal 4 baris nilainya omzet + HPP.
- Batas `daftarJurnal` dinaikkan 50 -> **500** supaya ekspor tidak terpotong; tool chat tetap
  memakai batas 30 (skema tool tidak diubah).
- `rincianJurnal()` (baru) + `dokumenRincianJurnal()`: satu baris per sisi jurnal
  (tanggal, nomor, keterangan, kode akun, nama akun, debit, kredit). Tabelnya ditambahkan ke
  ekspor `daftar_jurnal` sebagai tabel kedua (sheet **Rincian** di XLSX).
- `dokumenDaftarJurnal()`: 8 kolom (Nomor, Tanggal, Jenis, Keterangan, Kas/Bank, Akun lawan,
  Nilai, Status), baris diurut tanggal naik. **Kolom Status hanya dipasang kalau ada jurnal yang
  dibalik/dikoreksi** — kolom kosong sepanjang tabel hanya memakan lebar Keterangan di PDF.
  Akun lawan dipendekkan menjadi dua nama + "+N" (rincian lengkap ada di tabel Rincian).
  Total nilai memakai `nilai`, bukan `total`.
- `xlsx.ts`: kolom "Tampilan" dihapus (menduplikasi angka yang sudah diformat `numFmt`);
  Ringkasan kini dua kolom dengan lebar yang lebih nyaman.

## Bukti

| Pemeriksaan | Hasil |
|---|---|
| `test/jalankan-semua-uji.cmd` | **2719 LULUS / 0 GAGAL / 7 DILEWATI** (baseline 2715) |
| `npx vite build` | sukses |
| Boot nyata `node boot.mjs` (`WA_ENABLED=false`, `BUKU_ENABLED=true`) | `/healthz` **200 ok** |
| Demo visual `sandbox/data/ekspor/1/demo2-dashboard.png` | 1080 px, kartu & catatan utuh, tanpa deretan Rp0 |
| Demo `Daftar-Jurnal_2026-12_Warung-Bu-Sri.xlsx` | Ringkasan 2 kolom, Jurnal 8 kolom, Rincian debit/kredit, nilai penjualan = omzet (bukan omzet+HPP) |

Cek uji baru:

- `uji-dashboard.mjs`: `masuk_bersih + masuk_modal === rekapHarian`, akun kas, log, arah `lain`
  untuk `S-*`, nominal log = nominal kas `rekapHarian`, bagian "Catatan hari ini", kartu kas
  menyebut saldo per akun.
- `uji-ekspor.mjs`: kolom Status tidak ada bila tak ada pembalikan, muncul bila ada; nilai jurnal
  = nominal kas `rekapHarian`; 7 kolom Rincian; XLSX dibuat.
- `uji-saldo-minus.mjs`: 11 cek aturan konfirmasi / tidak-menanya-ulang.

## Angka demo (Warung Bu Sri, 13/12/2026)

```
kas        10.435.000   (Kas 7.135.000 + Bank 3.300.000)
masuk       1.390.000   (bersih; modal 0)
keluar      1.435.000
laba        3.926.000
piutang     2.400.000
hutang      3.100.000
```

## Catatan / belum

- Skema DB tidak berubah, tidak ada dependency baru.
- `daftarJurnal` batas 500 hanya dipakai ekspor; tool chat masih 30 supaya balasan tidak
  kepanjangan.
- Perubahan belum di-commit.
- Belum diuji di panel dan belum diuji lewat chat WhatsApp sungguhan (efek aturan konfirmasi
  bergantung pada model).

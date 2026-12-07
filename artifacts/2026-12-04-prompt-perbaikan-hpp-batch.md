# PROMPT SESI PERBAIKAN — HPP, BATCH KARYAWAN, IMPOR

Tanggal: **2026-12-04**
Status: **prompt siap tempel.** Belum ada kode yang diubah untuk perbaikan ini.
Konteks: temuan dari uji "berperan sebagai akuntan" dengan model sungguhan
(`gpt-6-luna`), database uji `sandbox/data-akuntan/`.

---

## 1. Bukti temuan (jangan diulang dari nol)

Uji peran dijalankan pada build produksi (`node boot.mjs`, `BUKU_ENABLED=true`,
`BUKU_GAJI=false`, `WA_ENABLED=false`, port 5099), model sungguhan, bukan stub.

Urutan yang dicoba:

1. "Mau mulai pembukuan Toko Sinar Jaya, jualan sembako, tidak PKP" -> `atur_usaha` jalan,
   COA 37 akun + 23 kategori dibuat.
2. Saldo awal -> model **bertanya dulu** soal persediaan (perilaku benar).
3. "BCA" -> model menolak menebak, menawarkan akun **Bank (1102)** (perilaku benar).
4. "Beli gula tepung 4.200.000 dari Bank" -> tercatat `T-2026-000001`.
5. "Saldo awal belum masuk" -> `S-2026-000002` tercatat, aset 17.500.000 = modal 17.500.000.
6. "Jual 2.750.000 ke kas, HPP 2.100.000" -> tercatat `T-2026-000003` dan `T-2026-000004`.
7. Minta laba rugi + neraca -> **neraca balance** (18.150.000 = 17.500.000 + 650.000).

### Bug yang terbukti

Jurnal `T-2026-000004` (HPP) berbunyi:

```
5101 Harga Pokok Penjualan   debit  2.100.000
1101 Kas                     kredit 2.100.000   <-- SALAH
```

Seharusnya:

```
5101 Harga Pokok Penjualan   debit  2.100.000
1301 Persediaan              kredit 2.100.000   <-- benar
```

Akibat terukur:

| Akun | Seharusnya | Kenyataan | Selisih |
|---|---:|---:|---:|
| Kas | 13.050.000 | 11.950.000 | -1.100.000 (kas dipotong dua kali) |
| Persediaan | 4.100.000 | 6.200.000 | +2.100.000 (tidak pernah berkurang) |

Laba rugi dan neraca tetap **balance** karena keduanya aset, jadi bug ini tidak
tertangkap oleh pemeriksaan balance. Yang salah adalah komposisi aset dan arus kas.

### Akar masalah (bukan model)

`src/tools/buku.ts` baris ~321-330: `catat_transaksi` hanya menyusun **dua baris**:

```ts
data.jenis === 'masuk'
  ? [ { akun_id: akunKas.id, debit: jumlah },
      { akun_id: akunKategori.akun.id, kredit: jumlah } ]
  : [ { akun_id: akunKategori.akun.id, debit: jumlah },
      { akun_id: akunKas.id, kredit: jumlah } ]
```

Tidak ada parameter untuk akun ketiga/keempat. Model tidak punya jalan menulis
jurnal 4 baris, jadi ia memecah HPP menjadi transaksi "keluar" biasa. Seakurat apa
pun modelnya, hasilnya tetap salah.

Bukti pendukung: `grep "akun_id" src/tools/*.ts` hanya menemukan pola dua baris itu;
tidak ada tool lain yang bisa menulis jurnal non-kas.

### Temuan sekunder

- Saldo awal **tidak otomatis** dipicu saat onboarding; model baru mencatatnya setelah
  diminta eksplisit.
- Saldo jadi minus **tetap dicatat** (hanya ada peringatan di teks balasan).
- `atur_akun` belum ada, jadi "BCA" harus menumpang akun "Bank (1102)".
- Channel hanya meneruskan `imageMessage`. `documentMessage` hanya diambil caption-nya
  (`src/channels/whatsapp.ts:290-297`), filenya tidak diunduh. Jadi klien belum bisa
  mengirim CSV/XLSX berisi daftar karyawan.

---

## 2. Prompt siap tempel

```text
Perbaiki tiga hal pada role pembukuan di workspace ini. Baca dulu AGENTS.md,
docs/STATUS.md, docs/RULES.md, docs/DECISIONS.md, docs/FLUE-CONTRACT.md,
artifacts/2026-12-03-pembukuan-rencana.md, artifacts/2026-12-03-pembukuan-fase1.md,
artifacts/2026-12-03-pembukuan-fase2.md, dan artifacts/2026-12-04-pembukuan-gaji.md.

Prasyarat: jalankan test\jalankan-semua-uji.cmd (10 berkas, 776 cek) dan pastikan
lulus sebelum mengubah apa pun. Untuk validasi XLSX/PNG/PDF, set DSH_PYTHON ke Python
yang punya openpyxl + Pillow + pypdf; tanpa itu validasi dilaporkan DILEWATI.

KONTEKS BUG (sudah dibuktikan dengan model sungguhan, jangan diulang investigasinya):
catat_transaksi di src/tools/buku.ts hanya menulis dua baris jurnal. Saat user mencatat
penjualan dengan HPP, HPP mengkredit Kas (1101) padahal seharusnya Persediaan (1301).
Akibatnya Kas berkurang dua kali dan Persediaan tidak pernah turun. Neraca tetap balance
sehingga bug tidak tertangkap uji balance.

TUGAS 1 (paling penting) — jurnal penjualan dengan HPP
- Tambah tool baru catat_penjualan: satu jurnal empat baris, atomik:
  Kas/Bank debit sebesar omzet; Penjualan kredit sebesar omzet;
  HPP debit sebesar hpp; Persediaan kredit sebesar hpp.
- Parameter: omzet, hpp (opsional, default 0), akun_kas, kategori_pendapatan,
  tanggal, keterangan, kunci_unik. Kalau hpp = 0, tulis dua baris saja.
- Kalau hpp > omzet, tetap boleh (rugi), tapi kembalikan peringatan di output.
- Kalau saldo Persediaan jadi minus, kembalikan peringatan (jangan tolak otomatis).
- Validasi: total debit = total kredit, semua akun milik usaha yang sama, periode terbuka.
- JANGAN hapus atau ubah perilaku catat_transaksi yang sudah ada. Tool baru berdampingan.
- Perbarui instruksi di src/agents/instruksi-buku.ts: penjualan dengan HPP WAJIB lewat
  catat_penjualan, bukan dua kali catat_transaksi. Sebut bahwa HPP mengurangi Persediaan,
  bukan Kas.
- Tambah uji di test/uji-buku-sesi2.mjs (atau berkas baru test/uji-hpp.mjs):
  * penjualan 2.750.000 dengan HPP 2.100.000 -> Kas +2.750.000, Persediaan -2.100.000
  * laba kotor 650.000, laba bersih 650.000
  * neraca balance dan Persediaan berkurang tepat
  * hpp = 0 -> hanya dua baris
  * hpp > omzet -> peringatan, jurnal tetap balance
  * periode tertutup -> ditolak
  * idempotensi lewat kunci_unik

TUGAS 2 — data karyawan massal (foto dan file)
Saat ini tambah_karyawan mewajibkan nama + gaji_pokok dan dipanggil satu per satu.
Ekspektasi klien: kirim daftar sekaligus, bisa lewat foto atau file.
- Tambah tool tambah_karyawan_batch: array karyawan (nama, gaji_pokok, tunjangan_tetap,
  nomor, jabatan, tanggal_masuk, tipe, tarif_lembur, status_ptkp).
  * Validasi SEMUA baris dulu; kalau satu gagal, tidak ada yang tersimpan (atomik).
  * Deteksi nama yang sudah ada dan nama yang mirip (mis. "Budi" vs "Budi Santoso");
    kembalikan daftar konflik dan minta konfirmasi, jangan menimpa diam-diam.
  * Kembalikan ringkasan: jumlah, total gaji pokok, total tunjangan, daftar konflik.
  * Parameter konfirmasi_timpa (default false).
- Dukungan file masuk: channel mengunduh documentMessage untuk CSV/XLSX (batas ukuran
  wajar, mis. 5 MB), simpan ke data/masuk/, lalu tool impor_karyawan membacanya.
  Pakai ExcelJS yang sudah terpasang untuk XLSX; CSV dibaca manual (UTF-8, delimiter
  ; atau , dideteksi).
  * Tool impor_karyawan menerima path relatif yang diberikan sistem, BUKAN path dari
    model. Jangan pernah menerima path absolut atau di luar data/.
  * Kembalikan pratinjau dulu (belum menyimpan), simpan setelah konfirmasi.
- Instruksi: setelah membaca FOTO daftar karyawan, model WAJIB mengulang daftar ke chat
  dan minta konfirmasi sebelum menyimpan. Jangan menyimpan langsung dari gambar.
  Sebutkan bahwa salah baca angka adalah risiko nyata.
- Jangan mengubah tambah_karyawan yang sudah ada; batch memanggil fungsi inti yang sama.

TUGAS 3 — konfirmasi saldo minus
- Di catat_transaksi dan catat_penjualan: kalau transaksi membuat saldo kas/bank minus,
  kembalikan kode "saldo_minus" dengan detail, dan jangan simpan kecuali
  izinkan_saldo_minus: true.
- Instruksi: kalau tool mengembalikan saldo_minus, tanyakan dulu ke user; jangan
  langsung mengulang dengan izinkan_saldo_minus tanpa persetujuan.

ATURAN YANG TIDAK BOLEH DILANGGAR:
- Uang integer rupiah; semua total dihitung tool, bukan model.
- Jangan hapus tool/jurnal yang ada; perbaikan bersifat menambah.
- Jangan hapus atau ubah baris jurnal lama; koreksi tetap lewat reversal.
- Jangan install dependency baru. exceljs, pdfkit, sharp sudah ada.
- Jangan sentuh flue/packages/, node_modules/, dist/ manual, boot.mjs, startup Pterodactyl.
- Jangan mengarang API Flue; baca dokumentasi terpasang.
- BUKU_ENABLED=false dan BUKU_GAJI=false tetap default. Uji dengan data uji.
- Jangan bikin bot logic: tidak ada parsing perintah atau template balasan.

DEFINISI SELESAI:
- Semua uji lama tetap lulus (776 cek) + uji baru untuk HPP, batch, impor, saldo minus.
- Uji ulang dengan model sungguhan lewat HTTP (bukan stub): catat penjualan dengan HPP,
  lalu pastikan Kas dan Persediaan bergerak benar dan neraca tetap balance.
- Laporan di artifacts/ berisi angka sebelum/sesudah dan bukti query database.
- docs/STATUS.md dan docs/CODE-MAP.md diperbarui.

Kalau ada yang tidak jelas, tanya; jangan menebak.
```

---

## 3. Catatan untuk sesi yang mengerjakan

- Database bukti ada di `sandbox/data-akuntan/` (usaha "Toko Sinar Jaya"). Boleh dipakai
  untuk mereproduksi bug, tapi **jangan** dipakai untuk uji otomatis (uang uji harus
  deterministik dan terpisah).
- Bug ini tidak terdeteksi uji balance karena Kas dan Persediaan sama-sama aset. Uji baru
  **wajib** memeriksa saldo per akun, bukan hanya `debit = kredit`.
- Kalau memilih memperbaiki `catat_transaksi` langsung (bukan tool baru), pastikan
  kompatibilitas argumen lama dan semua 776 cek tetap lulus. Saya tetap menyarankan tool
  baru karena lebih jelas untuk model dan lebih aman untuk regresi.

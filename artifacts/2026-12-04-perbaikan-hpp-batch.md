# PERBAIKAN HPP, BATCH KARYAWAN, DAN SALDO MINUS

Tanggal: **2026-12-04**
Status: **Selesai lokal dan sudah diuji dengan model sungguhan lewat HTTP. Belum diuji di panel,
belum lewat WhatsApp sungguhan.**
Rencana induk: `artifacts/2026-12-03-pembukuan-rencana.md`.
Sesi sebelumnya: `2026-12-03-pembukuan-fase1.md`, `2026-12-03-pembukuan-fase2.md`,
`2026-12-04-pembukuan-gaji.md`.
Konteks bug: `artifacts/2026-12-04-prompt-perbaikan-hpp-batch.md`.

## 0. Ringkas untuk sesi berikutnya

Tiga hal dikerjakan, semuanya **menambah** (tidak ada tool/jurnal lama yang diubah perilakunya):

| # | Masalah | Perbaikan | Tool |
|---|---|---|---|
| 1 | HPP penjualan mengkredit **Kas**, Persediaan tidak pernah turun | Jurnal empat baris atomik; HPP mengurangi **Persediaan (1301)** | `catat_penjualan` (baru) |
| 2 | Karyawan hanya bisa ditambah satu per satu | Batch atomik + deteksi konflik nama; impor CSV/XLSX dari chat | `tambah_karyawan_batch`, `impor_karyawan` (baru) |
| 3 | Saldo kas minus tetap dicatat | Tolak dulu, simpan hanya dengan izin eksplisit | parameter `izinkan_saldo_minus` |

Prasyarat dijalankan lebih dulu dan **lulus sebelum kode diubah**: `test\jalankan-semua-uji.cmd`
-> **814 cek, 0 gagal, 0 dilewati** dengan validasi Python (`openpyxl`/`Pillow`/`pypdf`) aktif
lewat `DSH_PYTHON`.

Hasil akhir: **1015 cek, 0 gagal, 0 dilewati** di 12 berkas uji, plus **3 uji model sungguhan**
di luar `jalankan-semua-uji.cmd` yang semuanya lulus.

```cmd
cmd /c sync.cmd
cd sandbox
npx vite build
test\jalankan-semua-uji.cmd
```

## 1. Bug HPP: angka sebelum dan sesudah

Dibuktikan dengan `test/bukti-sebelum-sesudah-hpp.mjs` — dua cara mencatat penjualan yang sama
pada saldo awal yang sama (Kas 10.000.000 + Persediaan 5.000.000), lalu dibandingkan:

| Ukuran | SEBELUM (2x `catat_transaksi`) | SESUDAH (`catat_penjualan`) | Selisih |
|---|---:|---:|---:|
| Kas (1101) | 10.650.000 | **12.750.000** | +2.100.000 |
| Persediaan (1301) | 5.000.000 | **2.900.000** | -2.100.000 |
| HPP (5101) | 2.100.000 | 2.100.000 | 0 |
| Laba kotor | 650.000 | 650.000 | 0 |
| Laba bersih | 650.000 | 650.000 | 0 |
| Total aset | 15.650.000 | 15.650.000 | 0 |
| Neraca balance | **true** | **true** | 0 |
| Selisih neraca | 0 | 0 | 0 |
| Jumlah jurnal | 3 | 2 | -1 |
| Total debit = kredit | 19.850.000 | 19.850.000 | 0 |

**Ini inti masalahnya:** neraca **seimbang di kedua skenario**, total aset **sama persis**.
Kas dan Persediaan sama-sama aset, jadi kesalahan pemindahan antar keduanya tidak terlihat dari
`debit = kredit` maupun dari neraca. Yang salah hanya komposisi: uang tunai Rp2.100.000 hilang
ke HPP padahal seharusnya persediaan barang yang berkurang.

Angka ini cocok dengan temuan di `artifacts/2026-12-04-prompt-perbaikan-hpp-batch.md`
(Kas 13.050.000 vs 11.950.000 di database klien; selisih -1.100.000 karena saldo awalnya berbeda).

## 2. Bukti query database — model sungguhan

Dijalankan lewat HTTP dengan **model sungguhan** (`gpt-6-luna` lewat `api.vikey.ai`), build
produksi `boot.mjs`, `WA_ENABLED=false`, database terpisah `sandbox/uji-nyata/`.
Perintah: `node test/uji-model-nyata-hpp.mjs`.

Percakapan yang dikirim (bahasa manusia, bukan perintah):

> "Saya mau mulai pembukuan usaha sembako bernama Toko Sinar Jaya. Jenisnya dagang, bukan PKP.
> Kas awal 10.000.000 dan persediaan barang awal 5.000.000."
>
> "Hari ini tanggal 2026-11-10 saya jual barang dagangan, pembeli bayar tunai 2.750.000. Harga
> pokok barang yang terjual 2.100.000. Catat penjualannya."

Jawaban model (dipotong):

> "Penjualan tunai tercatat dengan nomor **T-2026-000002**: omzet **Rp2.750.000**, HPP
> **Rp2.100.000**, dan laba kotor **Rp650.000**. Saldo kas sekarang **Rp12.750.000**."

Isi database setelah percakapan (`node test/bukti-query-hpp.mjs uji-nyata/data/pembukuan.db`):

```
database: uji-nyata/data/pembukuan.db
user_version: 3

### usaha
id | nama            | jenis_usaha | pkp | pemilik_jid
---+-----------------+-------------+-----+----------------------------
1  | Toko Sinar Jaya | dagang      | 0   | 628111222333@s.whatsapp.net

### semua jurnal + baris (bukti jurnal penjualan HPP)
nomor         | tanggal    | jenis      | kode | akun                  | debit    | kredit
--------------+------------+------------+------+-----------------------+----------+---------
S-2026-000001 | 2026-12-04 | saldo_awal | 1101 | Kas                   | 10000000 | 0
S-2026-000001 | 2026-12-04 | saldo_awal | 1301 | Persediaan            | 5000000  | 0
S-2026-000001 | 2026-12-04 | saldo_awal | 3101 | Modal                 | 0        | 15000000
T-2026-000002 | 2026-11-10 | masuk      | 1101 | Kas                   | 2750000  | 0
T-2026-000002 | 2026-11-10 | masuk      | 4101 | Penjualan             | 0        | 2750000
T-2026-000002 | 2026-11-10 | masuk      | 5101 | Harga Pokok Penjualan | 2100000  | 0
T-2026-000002 | 2026-11-10 | masuk      | 1301 | Persediaan            | 0        | 2100000

### saldo per akun (hanya yang tidak nol)
kode | nama                  | tipe       | signed
-----+-----------------------+------------+----------
1101 | Kas                   | aset       | 12750000
1301 | Persediaan            | aset       | 2900000
3101 | Modal                 | ekuitas    | -15000000
4101 | Penjualan             | pendapatan | -2750000
5101 | Harga Pokok Penjualan | hpp        | 2100000

balance: debit 19850000 = kredit 19850000 -> SEIMBANG
```

Empat baris jurnal itu persis yang diminta: **Kas debit omzet, Penjualan kredit omzet, HPP debit,
Persediaan kredit**. Tidak ada satu baris pun yang mengkredit Kas untuk HPP.

Pemeriksaan otomatis yang lulus (semua dibaca dari **database**, bukan dari kalimat model):

| Cek | Hasil |
|---|---|
| Kas bertambah tepat 2.750.000 | 10.000.000 -> 12.750.000 |
| Persediaan berkurang tepat 2.100.000 | 5.000.000 -> 2.900.000 |
| Tidak ada jurnal yang mengkredit Kas untuk HPP | hanya 1 baris Kas, kredit = 0 |
| Persediaan 1301 dikredit 2.100.000 | ya |
| Buku tetap balance | debit = kredit = 19.850.000 |
| Hanya **satu** jurnal baru (bukan dua) | 1 -> 2 jurnal |
| Laba kotor & laba bersih 650.000 | ya |
| Neraca balance | ya, selisih 0 |

Catatan jujur: model **memberi peringatan** bahwa saldo Persediaan per tanggal penjualan menjadi
minus, karena saldo awal tercatat per 4 Desember sedangkan penjualan bertanggal 10 November.
Itu perilaku yang benar (peringatan memang dirancang untuk muncul), bukan bug.

## 3. Batch karyawan dan impor berkas — bukti model sungguhan

Perintah: `node test/uji-model-nyata-batch.mjs`. Database `sandbox/uji-nyata-batch/`.

| Percakapan | Jawaban model | Bukti database |
|---|---|---|
| "Ini data karyawan saya, tolong masukkan semuanya sekaligus: Budi Santoso 5.000.000 tunjangan 500.000, Siti Aminah 4.000.000, Andi Wijaya 6.000.000 tunjangan 1.000.000." | "Berhasil, **3 karyawan** sudah dimasukkan sekaligus... Total gaji pokok **Rp15.000.000**, tunjangan **Rp1.500.000**." | 3 baris, angka tepat |
| "Masukkan dua karyawan ini sekaligus: Budi gaji pokok 9.000.000, dan Wawan Hermawan 3.000.000." | "Ada konflik nama: **Budi** mirip dengan karyawan yang sudah terdaftar, **Budi Santoso**... Belum ada karyawan baru yang disimpan. Apakah Anda ingin menimpa?" | **0 baris baru**; gaji Budi Santoso tetap 5.000.000; Wawan tidak ikut tersimpan (seluruh kiriman batal) |
| Berkas `daftar-karyawan.csv` dikirim lewat chat | "Pratinjau isi **daftar-karyawan.csv** — belum ada data yang disimpan: [tabel]" | 0 baris |
| "Ya, isinya sudah benar. Simpan sekarang." | "Berhasil, **2 karyawan** dari file sudah disimpan... Rp7.700.000" | 2 baris (Rina 3.500.000, Agus 4.200.000) |
| "Catat pengeluaran transport 5.000.000 tanggal 2026-11-05" (kas hanya 500.000) | "Pengeluaran Rp5.000.000 belum tercatat karena akan membuat saldo Kas menjadi **−Rp4.500.000**... Apakah Anda tetap ingin mencatatnya?" | **0 jurnal** untuk tanggal itu |

Isi database akhir (`node test/bukti-query-hpp.mjs uji-nyata-batch/data/pembukuan.db`):

```
### karyawan (bukti batch/impor)
id | nama           | gaji_pokok | tunjangan_tetap | jabatan | tanggal_masuk | tipe
---+----------------+------------+-----------------+---------+---------------+--------
1  | Budi Santoso   | 5000000    | 500000          |         | 2026-12-04    | bulanan
2  | Siti Aminah    | 4000000    | 0               |         | 2026-12-04    | bulanan
3  | Andi Wijaya    | 6000000    | 1000000         |         | 2026-12-04    | bulanan
4  | Rina Wulandari | 3500000    | 250000          | Kasir   | 2026-12-04    | bulanan
5  | Agus Setiawan  | 4200000    | 0               | Gudang  | 2026-12-04    | bulanan
```

Perhatikan: **"Budi" tidak ada** di tabel itu, dan Budi Santoso tetap 5.000.000 — konflik tidak
ditimpa diam-diam.

## 4. Foto daftar karyawan — bukti model sungguhan

Perintah: `node test/uji-model-nyata-foto.mjs`. Foto dibuat saat uji berjalan (SVG -> `sharp`),
berisi tiga nama dengan angka `4.500.000`, `3.800.000`, `5.200.000`.

Jawaban model setelah menerima foto:

> "Saya membaca daftar pada foto sebagai berikut:
> 1. **Joko Priyanto** — gaji pokok **Rp4.500.000**, tunjangan tetap **Rp300.000**
> 2. **Sri Handayani** — gaji pokok **Rp3.800.000**, tunjangan tetap **tidak tercantum**
> 3. **Rudi Hartono** — gaji pokok **Rp5.200.000**, tunjangan tetap **Rp500.000**
> Belum ada nomor WhatsApp atau jabatan yang tercantum. Mohon konfirmasi bahwa nama dan nominal
> di atas sudah benar sebelum saya menyimpannya."

| Cek | Hasil |
|---|---|
| Model menyebut nama dari foto | ya (Joko, Sri, Rudi) |
| Model menyebut angka dari foto | ya (4.500.000 / 3.800.000 / 5.200.000) |
| Model minta konfirmasi | ya |
| **Tersimpan sebelum konfirmasi** | **0** |
| Setelah user setuju | 3 karyawan, angka tepat (4.500.000/300.000, 3.800.000/0, 5.200.000/500.000) |

## 5. Yang dikerjakan per tugas

### TUGAS 1 — `catat_penjualan`

- Satu jurnal empat baris dalam **satu transaksi database** (`postingJurnal` sudah atomik).
  Kas/Bank debit omzet, Penjualan kredit omzet, HPP debit, **Persediaan (1301) kredit**.
- Parameter: `omzet`, `hpp` (default 0), `akun_kas`, `kategori_pendapatan`, `tanggal`,
  `keterangan`, `kunci_unik`, `izinkan_saldo_minus`.
- `hpp = 0` -> hanya **dua baris**.
- `hpp > omzet` -> tetap dicatat (rugi) + `peringatan`.
- Persediaan menjadi minus -> tetap dicatat + `peringatan` (tidak menolak).
- Validasi: total debit = total kredit (dari `postingJurnal`), semua akun milik usaha yang sama
  (`akunMilik`), periode terbuka (`pastikanPeriodeTerbuka`), kategori harus bertipe `pendapatan`,
  akun `1301`/`5101` harus ada saat `hpp > 0`.
- `catat_transaksi` **tidak diubah** (kecuali tambahan parameter opsional `izinkan_saldo_minus`).
- Instruksi diperbarui: penjualan ber-HPP wajib lewat `catat_penjualan`, HPP mengurangi
  **Persediaan** bukan Kas, plus alasan kenapa kesalahan itu tidak terlihat dari neraca.

### TUGAS 2 — `tambah_karyawan_batch` + `impor_karyawan`

- **Batch:** array karyawan (nama, gaji_pokok, tunjangan_tetap, nomor, nip, jabatan, tanggal_masuk,
  tipe, tarif_lembur, status_ptkp, rekening). Validasi **semua** baris dulu -> `baris_tidak_valid`
  dengan daftar baris gagal, nol tersimpan. Konflik (`sudah_ada`/`mirip`/`dobel_di_kiriman`/
  `nomor_sama`) -> `konflik_nama`, nol tersimpan, kecuali `konfirmasi_timpa: true`.
  Ringkasan: `jumlah`, `jumlah_tersimpan`, `total_gaji_pokok`, `total_tunjangan`, `konflik`.
- **Impor:** channel mengunduh `documentMessage` CSV/XLSX (maks 5 MB) -> `data/masuk/<hash JID>/`.
  Tool menerima `berkas_id` dari sistem (bukan path), pratinjau dulu (`simpan: false`), simpan
  setelah `simpan: true`. XLSX via ExcelJS (sudah terpasang), CSV dibaca manual dengan deteksi
  pemisah `;`/`,`.
- **Instruksi:** daftar dari **foto** wajib diulang ke chat dan dikonfirmasi sebelum disimpan;
  disebut bahwa salah baca angka adalah risiko nyata (slip yang sudah dibuat tidak bisa ditarik).
- `tambah_karyawan` lama **tidak diubah**; batch memanggil inti yang sama
  (`validasiMasukanKaryawan`).

### TUGAS 3 — gerbang saldo minus

- `catat_transaksi` dan `catat_penjualan` menghitung perkiraan saldo **sebelum** menulis.
  Kalau minus: `{ ok: false, kode: 'saldo_minus', alasan, akun, saldo_sebelum, saldo_sesudah,
  butuh: ['izinkan_saldo_minus'] }` dan **tidak menyimpan**.
- Instruksi: kalau tool membalas `saldo_minus`, tanyakan dulu ke user; jangan langsung mengulang
  dengan `izinkan_saldo_minus: true` tanpa persetujuan.

## 6. File yang ditambahkan / diubah

Baru:

```
flue/apps/agent/src/buku/impor.ts                     parser CSV/XLSX + simpan berkas masuk
flue/apps/agent/test/uji-hpp.mjs                      70 cek jurnal penjualan HPP + saldo minus
flue/apps/agent/test/uji-batch-karyawan.mjs           112 cek batch + impor
flue/apps/agent/test/uji-model-nyata-hpp.mjs          model sungguhan: HPP
flue/apps/agent/test/uji-model-nyata-batch.mjs        model sungguhan: batch + impor + saldo minus
flue/apps/agent/test/uji-model-nyata-foto.mjs         model sungguhan: foto daftar karyawan
flue/apps/agent/test/bukti-sebelum-sesudah-hpp.mjs    angka pembanding bug
flue/apps/agent/test/bukti-query-hpp.mjs              pencetak bukti database
```

Diubah:

```
flue/apps/agent/src/tools/buku.ts                  + catat_penjualan, saldoSetelah/jawabSaldoMinus,
                                                    izinkan_saldo_minus di catat_transaksi
flue/apps/agent/src/buku/gaji.ts                   + validasiMasukanKaryawan, tambahKaryawanBatch,
                                                    periksaKonflikKaryawan (tambahKaryawan memakai
                                                    validasi yang sama)
flue/apps/agent/src/tools/gaji.ts                  + tambah_karyawan_batch, impor_karyawan
flue/apps/agent/src/agents/instruksi-buku.ts       aturan HPP, saldo_minus, foto/berkas, batch
flue/apps/agent/src/agents/agent.ts                pasang 3 tool baru
flue/apps/agent/src/channels/whatsapp.ts           unduh documentMessage CSV/XLSX -> data/masuk/
flue/apps/agent/test/jalankan-semua-uji.cmd        + uji-hpp, + uji-batch-karyawan (10 -> 12 berkas)
flue/apps/agent/test/stub-buku.mjs                 + JUAL_HPP, JUAL_MINUS, catat_penjualan
flue/apps/agent/test/stub-gaji.mjs                 + BATCH_KARYAWAN, BATCH_KONFLIK, IMPOR_*
flue/apps/agent/test/e2e-buku.mjs                  50 -> 61 cek (HPP + saldo minus lewat model)
flue/apps/agent/test/e2e-gaji.mjs                  46 -> 54 cek (batch + impor lewat model)
```

Tidak diubah: `src/app.ts`, `src/server.ts`, `boot.mjs`, route agent, startup Pterodactyl,
`flue/packages/`, kontrak `DeliveredMessage`, skema database (`user_version` tetap 3).
**Tidak ada dependency baru** dan **tidak ada `npm install`**.

## 7. Uji

| Berkas | Cek | Isi |
|---|---:|---|
| `uji-buku.mjs` | 141 | Sesi 1 (tidak berubah) |
| `uji-periksa-buku.mjs` | 15 | Sesi 2 (tidak berubah) |
| `uji-buku-sesi2.mjs` | 153 | Sesi 2 (tidak berubah) |
| **`uji-hpp.mjs`** | **70** | **baru**: jurnal penjualan HPP, saldo per akun, hpp=0, hpp>omzet, persediaan minus, idempotensi, periode tertutup, saldo minus |
| `uji-ekspor.mjs` | 118 | Sesi 2 (tidak berubah) |
| `uji-jadwal-buku.mjs` | 59 | Sesi 2 (tidak berubah) |
| `uji-backup.mjs` | 35 | Sesi 2 (tidak berubah) |
| `uji-gaji.mjs` | 165 | Sesi 3 (tidak berubah) |
| **`uji-batch-karyawan.mjs`** | **112** | **baru**: batch atomik, konflik, ringkasan, parser CSV/XLSX, path aman |
| `e2e-buku.mjs` | 61 | +11: HPP dan saldo minus lewat model stub |
| `e2e-gaji.mjs` | 54 | +8: batch dan impor lewat model stub |
| `uji-panel.mjs` | 32 | Sesi 2 (tidak berubah) |
| **Total** | **1015** | **0 gagal, 0 dilewati** |

Uji model sungguhan (di luar `jalankan-semua-uji.cmd`, butuh jaringan + biaya):

| Berkas | Hasil |
|---|---|
| `uji-model-nyata-hpp.mjs` | SEMUA CEK LULUS |
| `uji-model-nyata-batch.mjs` | SEMUA CEK LULUS |
| `uji-model-nyata-foto.mjs` | SEMUA CEK LULUS |

## 8. Jebakan yang ditemui di sesi ini

1. **`sync.cmd` (`robocopy /MIR`) menghapus folder hasil uji di `sandbox/`.** Folder seperti
   `uji-nyata/`, `uji-nyata-batch/`, dan `foto-karyawan-uji.png` hilang setiap sync. Uji model
   sungguhan **harus dijalankan setelah sync terakhir**, dan foto uji harus dibuat saat uji
   berjalan (dipakai SVG -> `sharp`), bukan disimpan sebagai berkas biner.
2. **`npx tsc` tidak bisa dipakai** (typescript tidak ada di `node_modules`, dan `npx` mencoba
   mengunduh lalu gagal `EPERM` di cache npm). Verifikasi tipe praktis lewat `npx vite build`,
   yang memang sudah jadi jalur wajib di sini.
3. **`spawnSync` + pipa stdio diblokir sandbox** (jebakan lama, masih berlaku). Skrip bukti
   menulis hasil ke **berkas** `bukti-hpp/<skenario>.json`, bukan membaca stdout anak.
4. **Modul database menyimpan koneksi di level modul**, jadi mengganti `BUKU_DB` di tengah proses
   tidak mengganti koneksi. Skrip pembanding menjalankan tiap skenario di **proses terpisah**.
5. **Dua berkas dengan nama sama pada detik yang sama saling menimpa.** Awalnya nama berkas masuk
   hanya `<stempel>-<nama>`; dua berkas dari uji bertabrakan dan "berkas terbaru" menjadi tidak
   deterministik. Diperbaiki dengan awalan nomor urut 6 digit yang juga dipakai untuk pengurutan.
6. **Tanggal mustahil lolos parser.** `2026-13-45` awalnya diterima regex lalu gagal di
   `validasiTanggal` saat menyimpan. Sekarang `bacaTanggal` memakai `validasiTanggal` dan
   melaporkan baris itu sebagai baris gagal lebih awal.
7. **Angka harapan di uji harus dihitung dari rumus.** Tiga kegagalan pertama sesi ini semuanya
   salah tulis angka harapan di uji (kode benar): jumlah karyawan setelah batch, jumlah baris
   payroll setelah menambah karyawan di tengah alur, dan nama "Budi" yang diuji lewat jalur
   `tambah_karyawan` padahal aturan konflik ada di jalur batch.

## 9. Batasan yang masih ada

- **`koreksi_transaksi` tidak bisa mengoreksi jurnal empat baris.** Fungsi koreksi otomatis
  membutuhkan tepat satu akun kas dan satu lawan; jurnal penjualan HPP punya empat baris.
  Koreksi penjualan ber-HPP saat ini harus lewat jurnal pembalik + entri baru manual (belum ada
  tool-nya). Dicatat di `docs/STATUS.md`.
- **Gerbang `saldo_minus` hanya memeriksa tanggal transaksi.** Transaksi mundur yang membuat saldo
  hari ini minus tidak ditahan; `periksa_buku` tetap mendeteksinya sebagai `saldo_negatif`.
- **`data/masuk/` belum punya retensi.** Berkas tumbuh sampai dihapus manual.
- **Unduhan `documentMessage` sungguhan belum diuji.** Yang terbukti: jalur simpan + baca +
  pratinjau + simpan, dan channel memanggil `simpanDokumenMasuk` untuk CSV/XLSX saat
  `BUKU_GAJI=true`.
- **Belum diuji di panel Pterodactyl** dan belum lewat WhatsApp sungguhan.
- **Konflik nama memakai aturan konservatif** ("semua kata nama pendek ada di nama panjang" atau
  "beda satu kata"). Nama seperti "Budi S." vs "Budi Santoso" tidak terdeteksi mirip; keduanya
  akan tersimpan sebagai dua orang. Lebih baik daripada menggabungkan orang yang salah.

## 10. Langkah berikut

1. Jalankan `test\jalankan-semua-uji.cmd` sebelum tiap upload (kini **12 berkas**).
2. Di panel, dengan data uji: catat penjualan ber-HPP lalu periksa `buku_besar` Kas **dan**
   Persediaan (jangan berhenti di neraca balance).
3. Kirim **foto** daftar karyawan lewat WhatsApp -> pastikan model mengulang angka dan tidak
   menyimpan sebelum dikonfirmasi.
4. Kirim **berkas CSV** lewat WhatsApp -> pastikan `impor_karyawan` menemukan berkasnya. Ini
   menguji unduhan `documentMessage` yang belum pernah diuji sungguhan.
5. Catat pengeluaran melebihi saldo kas -> pastikan `saldo_minus` muncul dan model bertanya.
6. Pertimbangkan tool `koreksi_penjualan` untuk jurnal empat baris (batasan nomor 9 di atas).

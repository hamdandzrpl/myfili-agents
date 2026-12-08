# Pembahasan 1 — Revisi Pembukuan & Pembukuan Pekerja

> **Status dokumen:** **DITUTUP 2026-12-08.** Bagian 15-17 sudah dikerjakan dan di-commit;
> rincian status per kode ada di **bagian 18**. Dokumen ini disimpan sebagai catatan asal-usul
> usulan, bukan daftar tugas aktif.
> Tujuan: jadi acuan sesi pengerjaan berikutnya supaya tidak perlu menebak lagi.
>
> **Cara pakai:** tiap usulan punya kode (mis. `R2`, `B3`, `P4`). Saat sesi pengerjaan,
> sebut kodenya saja: "kerjakan R2 dan B1". Kalau ada yang mau dibuang, sebut kodenya.
>
> **Keputusan 6 Des 2026:** app dibuat **fleksibel untuk semua jenis usaha** — semua skema
> upah dipasang, bukan memilih satu. Absensi **manual**, jadi `P9` ditunda dan `P14`
> (absensi massal) naik prioritas — pola sebulan **dan** salin bulan lalu, dengan pratinjau
> wajib (bagian 9). Lihat bagian 8.
>
> **Urutan kerja terbaru ada di bagian 12**, bukan bagian 5.
>
> **Toping terakhir (2026-12-07) ada di bagian 15**: saldo minus dijelaskan (`M1`/`M2`), pesan
> suara WhatsApp lewat Groq (`S1`), dan gaya bicara + temperatur (`G1`). ±5 jam, dua sesi,
> tanpa migrasi. Prompt siap tempel di 15.6.
>
> **Bagian 16 — user yang terlanjur jauh**: tool `sesuaikan_saldo` (`R1`) untuk membetulkan kas
> hari ini tanpa perlu mengingat saldo masa lalu, plus `saran` di `periksa_buku` (`R2`) dan tiga
> baris instruksi (`R3`). ±2 jam, tanpa migrasi. Prompt di 16.9.
>
> **Bagian 17 — prompt gabungan**: satu blok, tiga tahap (jangan panik → gaya bicara → pesan
> suara), dengan titik berhenti. Kalau mau cepat, ambil Tahap 1 saja.
>
> **Pembukuan pekerja:** jangan baca `P1`–`P14` sebagai daftar tugas. **Versi pertama yang
> disepakati ada di bagian 14** — sepuluh item, ±12 jam, **tiga sesi**, dengan `J1` (jadwal upah)
> dikerjakan lebih dulu karena **tidak butuh migrasi skema**. **Rantai prompt siap tempel per
> sesi ada di 14.12** — itu yang dipakai saat pengerjaan, bukan dokumen ini.
>
> **⚠️ BACA BAGIAN 13 DULU.** Bagian 13 memotong seluruh dokumen ini menjadi pekerjaan yang
> muat untuk anggaran 2 juta dan deadline 3 hari. Bagian lain adalah **peta jalan**, bukan
> daftar tugas. Jangan mengerjakan item di luar Fase 1–3 tanpa keputusan user.

---

## 0. Ringkasan cepat

| Kelompok | Kode | Isi | Berat |
|---|---|---|---|
| Bahasa & konfirmasi | `R2`, `R5b`, `R8a` | Pertanyaan konfirmasi harus berdiri sendiri & tidak bisa terlewat; jangan tanya ya/tidak untuk saldo minus; tanya pribadi/usaha hanya kalau punya dua buku | Ringan |
| Riwayat catatan | `R4` | Tambah waktu + pencatat ke `cari_transaksi`, pakai istilah "riwayat catatan" | Ringan |
| Tampilan | `R1`, `R6` | Buang PNG tabel, ganti gambar dashboard; tambah chart XLSX | Sedang |
| Laporan berguna | `B1`, `B2`, `B3` | Pembanding bulan lalu, untung per Rp100, penanda lonjakan | Ringan |
| Akumulasi tanya-jawab | `R7` | Tabel `draft` + satu pesan ringkas 20:00 | Sedang |
| Akuntansi lanjut | `R8b`, `B4`, `B5`, `B6` | Hutang pemilik, penyusutan, jurnal penutup, target | Sedang–berat |
| **Lubang pencatatan** | `R9a`–`R9e` | Biaya dibayar di muka, stok opname, retur, uang muka, cicilan berbunga | Ringan–sedang |
| **Transparansi transaksi** | `T1`–`T7` | Jumlah penjualan salah tampil, jenis masih kode internal, waktu/pencatat tidak keluar, daftar terpotong, koreksi tidak dijelaskan, daftar utang/piutang | Ringan–sedang |
| **Laporan** | `L1`–`L7` | Istilah akuntan diterjemahkan, pembanding periode, penyebab perubahan, penanda keanehan, nama buku, peringkat pengeluaran, utang lancar/panjang | Ringan–sedang |
| **Pembukuan pekerja** | `P1`–`P14` | Skema upah fleksibel + absensi massal, pesangon, prorata, BPJS per karyawan | Berat |

**Satu temuan penting di luar daftar:** `karyawan.tipe` (`bulanan`/`harian`) **sudah
disimpan tetapi tidak pernah dibaca** saat menghitung gaji. Artinya, kalau sekarang ada
klien bilang "karyawan saya dibayar harian", sistem tetap menghitungnya sebagai gaji
bulanan penuh dikurangi potongan alfa. Ini bukan fitur yang belum ada — ini **hasil yang
salah**. Lihat `P1`.

---

## 1. Penilaian mesin pembukuan yang ada sekarang

Dinilai memakai kerangka penyajian laporan keuangan standar (ASC 220/210/230, IAS 1/7),
tetapi kolom "istilah ke user" sengaja memakai bahasa sehari-hari.

| Yang diharapkan standar | Kondisi di kode | Nilai |
|---|---|---|
| Laba rugi bertingkat: pendapatan → HPP → laba kotor → beban → laba operasi → laba bersih | Sudah benar (`labaRugi`, `laporan.ts:364`) | Baik |
| Neraca: aset lancar/tetap, liabilitas, ekuitas, dengan baris laba berjalan | Sudah benar (`neraca`, `laporan.ts:437`) | Baik |
| Arus kas dipisah operasi/investasi/pendanaan + cek selisih | Sudah benar (`arusKas`, `laporan.ts:536`) | Baik |
| Jurnal berpasangan; tidak bisa dihapus; koreksi lewat jurnal pembalik | Sudah benar (trigger SQLite + `koreksiJurnal`) | Baik |
| Akun kontra & penyusutan tersedia (1502, 6111, 1401) | Akun ada, **tidak ada tool yang mengisinya** | Kurang |
| Tutup periode per bulan | Ada kunci periode (`periode.ts`), **tanpa jurnal penutup**; laba berjalan dihitung ulang dari seluruh riwayat | Cukup |
| Perbandingan periode (bulan ini vs bulan lalu / tahun lalu) | **Belum ada** | Kurang |
| Margin (laba kotor %, laba bersih %) | **Belum ada** — angkanya ada, rasionya tidak dihitung | Kurang |
| Penanda selisih material ("perlu diperiksa") | **Belum ada** | Kurang |
| Anggaran/target sebagai pembanding | Tidak ada | Opsional |

**Kesimpulan:** fondasi akuntansinya sudah standar dan aman. Yang kurang justru bagian
yang membuat user merasa bukunya berguna — pembanding dan penanda "ada yang tidak wajar
bulan ini".

**Catatan kejujuran:** rujukan ASC/IAS di sini hanya untuk **cara menyajikan**, bukan
kewajiban pajak. Sikap yang sudah dipakai untuk BPJS/PPh 21 tetap: estimasi, bukan
kepatuhan.

---

## 2. Delapan poin revisi (dari diskusi awal)

### R1 — Ekspor PNG dihapus, diganti gambar dashboard

**Kondisi kode:** `ekspor_laporan` menerima `xlsx | pdf | png | csv | zip`. PNG-nya
(`buku/ekspor/png.ts`) adalah tangkapan tabel: lebar tetap 1080 px, **maksimal 25 baris**,
lebih dari itu dipotong. Untuk laporan panjang, hasilnya justru tidak lengkap.
Sementara `buku/ekspor/dashboard.ts` sudah ada dan lebih berguna: 4 kartu angka, bar 7
hari, donut pengeluaran terbesar.

**Usulan:**
- Buang `png` dari pilihan `ekspor_laporan`. ZIP menyesuaikan: `xlsx + pdf + csv`.
- Tambah jalan minta gambar dashboard kapan saja (sekarang hanya terkirim otomatis setelah
  mencatat, dan tool `dashboard` cuma nyala/mati). Misalnya `dashboard` dengan
  `kirim_sekarang: true` + tanggal opsional.
- Rekap harian terjadwal yang formatnya `png` dialihkan ke gambar dashboard, supaya tidak
  ada dua jenis gambar berbeda makna.

**Berkas:** `src/tools/buku.ts` (picklist + deskripsi), `src/buku/ekspor/laporan.ts`
(`FormatEkspor`, `entriLengkap`), `src/tools/dashboard.ts`, `src/buku/jadwal.ts`
(`bacaOpsi`, `REGISTRY.format`), `src/agents/instruksi-buku.ts`, `test/uji-ekspor.mjs`.

**Catatan:** `png.ts` jangan langsung dihapus sebelum dipastikan tidak dipakai dashboard.

---

### R2 — Konfirmasi tidak kelihatan jelas, jadi bisa terlewat klien

**Koreksi atas rumusan awal.** Masalahnya **bukan** "model bilang sudah dicatat padahal
belum". Masalah sebenarnya: **model sudah bertanya, tapi pertanyaannya tenggelam** di dalam
paragraf. Klien membacanya sebagai laporan selesai, bukan sebagai pertanyaan, lalu
melewatinya. Akibatnya catatan menggantung tanpa jawaban — dan tidak ada yang menyadarinya.

**Kondisi di kode:** murni soal **tampilan kalimat**, bukan kemampuan sistem.
- `catat_transaksi` sudah memakai hari ini kalau tanggal kosong (`tanggalAtauHariIni`), jadi
  pertanyaan "tanggalnya kapan?" sebenarnya tidak perlu.
- `ATURAN_BALASAN` (`instruksi-buku.ts:12`) sudah mengatur format WhatsApp: tebal = **satu**
  bintang, maksimal 5 poin, satu pertanyaan per balasan. **Tapi tidak ada aturan yang
  mewajibkan pertanyaan konfirmasi punya posisi dan bentuk yang menonjol.** Jadi model bebas
  menaruhnya di tengah paragraf, menyambung kalimat, atau menaruhnya setelah penawaran lain.

**Contoh yang sekarang terjadi (buruk):**

> Saya catat pembelian beras Rp150.000 sebagai pengeluaran kategori Pembelian, tanggal hari
> ini ya. Saldo kas sekarang Rp350.000. Mau saya kirim rekap hari ini juga?

Tiga masalah di satu balasan: (a) tidak ada penanda "belum tersimpan", (b) pertanyaannya
menyatu dengan kalimat lain, (c) ada tawaran kedua setelah pertanyaan, jadi perhatian pecah.

**Usulan: aturan bentuk, bukan template kalimat** (tetap di `instruksi-buku.ts`, tanpa kode
baru). Yang diatur hanya **posisi** dan **penekanan**, isi kalimatnya tetap milik model:

1. **Baris pertama = status, tebal, berdiri sendiri.** `*Belum dicatat*` atau
   `*Sudah tercatat*`. Bukan sisipan di tengah kalimat, bukan di akhir.
2. **Pertanyaan konfirmasi = baris terakhir, dan tidak ada apa pun sesudahnya.** Larang
   menutup balasan dengan tawaran lain ("mau saya kirim rekap juga?") kalau masih ada
   pertanyaan menggantung.
3. **Pisahkan dengan baris kosong.** Status → satu baris penjelasan → pertanyaan. Maksimal
   3 baris. Jangan digabung jadi satu paragraf panjang.
4. **Pertanyaannya harus bisa dijawab satu kata.** "Ya / tidak", "usaha / pribadi",
   "150rb / 160rb". Larang pertanyaan berbentuk "jadi bagaimana?" atau "sudah benar?".
5. **Jangan mengulang angka dua kali** dalam satu balasan; angka yang sama diulang membuat
   balasan panjang dan pertanyaannya makin tenggelam.
6. **Kalau tidak ada keraguan, jangan bertanya sama sekali.** Untuk nominal jelas dan
   tanggal tidak disebut: langsung catat, lalu sebut asumsinya di baris kedua —
   `*Sudah tercatat*` / "beras Rp150.000, hari ini (6 Des). Kalau tanggalnya lain, bilang,
   saya koreksi." Aman karena koreksi tidak menghapus, hanya membalik.

**Contoh setelah aturan ini:**

> *Belum dicatat*
> Beras Rp150.000, kategori Pembelian, kas Toko.
>
> Boleh saya catat sekarang? (ya / tidak)

**Satu risiko teknis yang perlu diketahui:** antrean kirim (`src/kirim/antrean.ts`)
**menggabung teks** ke tujuan yang sama dengan pemisah baris kosong, maksimal 4000 karakter.
Kalau dalam satu putaran ada pesan lain (misalnya keterangan dashboard atau pengingat), pesan
konfirmasi bisa **ikut tergabung** dan kembali tenggelam. Penjagaan opsional: tandai pesan
konfirmasi supaya tidak digabung. Ini perubahan kecil di `antrean.ts` dan sebaiknya
dikerjakan hanya kalau setelah uji nyata masalahnya memang muncul.

**Berkas:** `src/agents/instruksi-buku.ts` (`ATURAN_BALASAN` + `Kebiasaan mencatat`), uji
model nyata. Opsional: `src/kirim/antrean.ts`.

**Kaitan dengan `R7`:** kalau klien tetap melewati konfirmasi, catatannya tidak boleh hilang
begitu saja. Itulah gunanya `R7` (draft + ringkasan 20:00) — pertanyaan yang belum dijawab
dikumpulkan dan ditanyakan sekali lagi. Jadi `R2` memperbaiki **tampilan pertanyaan**,
`R7` menjamin **pertanyaan tidak hilang**.

---

### R3 — Dilewati (salah paham, tidak ada yang dikerjakan).

---

### R4 — Transparansi "log transaksi": istilah dan isinya

**Kondisi kode:** `cari_transaksi` (`laporan.ts:674`) mengembalikan nomor, tanggal, jenis,
keterangan, jumlah, akun kas, akun lawan, dan penanda kalau sudah dibalik/dikoreksi.
Yang **tidak** ada: **waktu pencatatan** dan **siapa yang mencatat** — padahal tabel
`jurnal` sudah menyimpan `dibuat` dan `dibuat_oleh`.

**Usulan istilah:** hindari kata "log". Pakai **"riwayat catatan"** atau
**"catatan terakhir"**. "Riwayat" lebih tepat karena isinya bisa dikoreksi, bukan peristiwa
teknis.

**Usulan isi:** tambahkan `dibuat` dan nama pencatat ke keluaran `cari_transaksi`, lalu
satu baris per catatan: tanggal · arah · nominal · kategori · kas · nomor · penanda koreksi.
Model yang menyusun kalimatnya; kode hanya menyediakan data.

**Berkas:** `src/buku/laporan.ts` (`HasilCariTransaksi` + query), deskripsi tool di
`src/tools/buku.ts`, sedikit di instruksi.

---

### R5 — Cara bertanya: pribadi/usaha, dan saldo minus

**R5a — Pribadi atau usaha.** Sistem sudah mendukung banyak buku dengan `tipe_buku`
(`usaha`/`pribadi`). Masalahnya, blok instruksi hanya menyebut "ada N buku", bukan buku
mana. Usulan: sertakan daftar buku (nama + tipe) di blok instruksi, dan beri aturan:
kalau nomor ini punya buku pribadi **dan** usaha, pengeluaran yang sifatnya ambigu (makan,
bensin, belanja harian) **ditanyakan dulu mau masuk buku mana** — sekali saja, dengan
menyebut nama kedua buku. Kalau hanya punya satu buku, tidak perlu bertanya.

**R5b — Saldo minus.** Pertanyaan "ini gpp dicatat sebagai pengeluaran meski hasilnya
minus?" adalah pertanyaan ya/tidak yang tidak membantu. Tool sudah mengembalikan
`saldo_sebelum`, `saldo_sesudah`, dan nama akun. Usulan aturan: jangan tanya ya/tidak;
jelaskan angkanya dan tawarkan **sebab konkret**, misalnya:

> "Saldo Kas tercatat Rp50.000, pengeluaran ini Rp150.000. Kemungkinan ada pemasukan hari
> ini yang belum dicatat, atau uangnya memang dari dompet pribadi. Mau saya catat
> pemasukannya dulu, atau dicatat sebagai pengeluaran dari uang pribadi?"

**Berkas:** `src/agents/instruksi-buku.ts`, `src/buku/akun.ts` (kalau daftar buku ikut di
`AksesBuku`).

---

### R6 — XLSX tidak ada pie chart

**Kondisi kode — penting supaya tidak salah paham:** XLSX **sudah** punya chart, tetapi
hanya untuk 4 jenis: laba rugi (donut beban), neraca (donut aset), rekap periode (bar
masuk/keluar), arus kas (bar per kategori). **Rekap harian, buku besar, dan daftar jurnal
tidak punya chart sama sekali.** Selain itu chart-nya **gambar PNG yang ditempel**, bukan
chart Excel asli — tidak bisa diklik atau diubah di Excel.

**Usulan:**
- Tambah chart untuk rekap harian (donut pengeluaran per kategori) dan daftar jurnal
  (bar masuk vs keluar). Buku besar paling pas line chart, tetapi line chart belum ada di
  `chart.ts` — perlu ditulis baru.
- Pindahkan gambar ke sheet sendiri bernama "Grafik", supaya sheet Ringkasan tetap bersih.
- **Chart Excel asli** tidak bisa lewat ExcelJS (pustaka itu tidak punya API chart).
  Pilihannya: menulis XML chart sendiri (rapuh, risiko file rusak) atau menambah
  dependency baru (**butuh izin**). Rekomendasi: tetap gambar, tapi lebih banyak jenis.

**Berkas:** `src/buku/ekspor/chart.ts`, `xlsx.ts`, `test/uji-ekspor.mjs`.

---

### R7 — Akumulasi pertanyaan + scheduled task (ide dari user)

**Kondisi kode:** belum ada mekanisme apa pun untuk ini. Kalau model ragu, satu-satunya
pilihan adalah bertanya saat itu juga. Kalau user tidak jawab, catatannya hilang. Kalau
dipaksa, ikut salah.

**Usulan: tabel `draft` (catatan tertunda) + satu pesan ringkas terjadwal.**
1. Model boleh menyimpan keraguan sebagai **draft** — bukan catatan, bukan angka resmi.
   Statusnya jelas: "belum masuk buku".
2. Job 20:00 menyusun **satu pesan ringkas**: "Ada 3 catatan yang belum selesai:
   (1) beras Rp150rb — buku usaha atau pribadi? (2) bensin Rp50rb — kas tercatat kurang;
   (3) listrik Rp300rb — tanggalnya?".
3. User jawab dalam satu balasan, model menyelesaikan semuanya.
4. Draft kedaluwarsa sendiri (7 hari) supaya tidak menumpuk jadi hantu.

| Kelebihan | Risiko | Penjagaan |
|---|---|---|
| Tidak memotong obrolan | User mengira sudah tercatat | Selalu sebut "belum masuk buku"; draft tidak muncul di laporan mana pun |
| Satu kali balas untuk banyak hal | Draft menumpuk & basi | Kedaluwarsa otomatis + batas jumlah |
| Cocok dengan jam sibuk pemilik warung | Dobel catat dengan catatan asli | Kalau catatan asli sudah ada, draft dibuang, bukan dicatat dua kali |

**Batas yang disarankan:** akumulasi **hanya untuk hal yang ambigu**. Transaksi yang sudah
lengkap (nominal, kategori, kas jelas) tetap langsung dicatat — menahannya justru bikin
curiga.

Ini juga jawaban untuk ide "scheduled task + agent tool": job hanya **membaca dan
mengingatkan**, tidak pernah mencatat sendiri tanpa persetujuan. Jadi tidak melanggar aturan
"keputusan ada di model/user, bukan di kode".

---

### R8 — Pengeluaran di awal bikin saldo minus

**Kondisi kode:** gerbang `saldo_minus` sudah ada di `catat_transaksi` dan
`catat_penjualan`. Masalahnya bukan gerbangnya, tetapi **urutan**: kalau `saldo_awal` belum
pernah dicatat (kunci `saldo_awal`), kas memang nol, jadi transaksi pertama apa pun
langsung minus — dan model hanya bertanya "gpp minus?".

**Usulan tiga lapis:**

**R8a — Kode galat baru `saldo_awal_belum` (paling murah).**
Kalau kas akan minus **dan** belum ada jurnal `saldo_awal`, tool membalas kode itu, bukan
`saldo_minus`. Model lalu bertanya satu hal: "Berapa uang di kas sekarang?" — bukan
menawarkan angka minus.

**R8b — Akun `Hutang Pemilik` (2106 sudah dipakai "Hutang Lain-lain", jadi pakai 2107).**
Ini yang menyelesaikan akar masalah: kalau pengeluaran benar-benar dibayar dari uang pribadi
sementara kas usaha kosong, jurnalnya **Beban (debit) ↔ Hutang Pemilik (kredit)** — kas tidak
ikut turun, tidak ada saldo minus, dan catatannya tetap jujur (usaha berutang ke pemilik).
Tool `catat_transaksi` dapat opsi `dibayar_dari: 'kas' | 'pribadi'`.

**Berkas:** `src/tools/buku.ts`, `src/buku/akun.ts` (akun baru), `src/buku/laporan.ts`
(neraca), uji. **Menambah akun = skema naik.**

---

## 3. Usulan dari ilmu laporan keuangan (B)

Semua ini diterjemahkan ke bahasa awam. Jangan pakai istilah "variance", "materiality",
"margin".

| Kode | Usulan | Istilah ke user | Berat |
|---|---|---|---|
| `B1` | Laba rugi dengan pembanding | "Bulan ini untung Rp2,1 jt. Bulan lalu Rp1,8 jt — naik 17%." | Ringan |
| `B2` | Rasio sederhana | "Dari tiap Rp100 penjualan, Rp35 untung kotornya." Jangan sebut "margin". | Ringan |
| `B3` | Penanda lonjakan | "Beban listrik bulan ini Rp850rb, bulan lalu Rp420rb — hampir dua kali." Muncul di rekap, bukan halaman terpisah. | Ringan |
| `B4` | Penyusutan sederhana | "Mesin Rp6 jt, dipakai 5 tahun → tiap bulan Rp100rb dihitung sebagai biaya." Sekali daftar, sisanya otomatis. | Sedang |
| `B5` | Jurnal penutup saat tutup buku | "Buku Desember ditutup, untungnya dipindah ke laba ditahan." | Sedang–berat |
| `B6` | Target bulanan (opsional) | "Target omzet Rp10 jt, tercapai 70%." | Sedang |
| `B7` | Grafik tambahan | Sama dengan `R6`. | Sedang |

`B4` penting: tanpa itu, beli mesin Rp6 jt langsung dihitung sebagai biaya sebulan → laba
bulan itu terlihat rugi padahal cuma salah tempat.

`B1`–`B3` sebaiknya juga masuk ke gambar dashboard supaya kartunya tidak kosong melompong.

---

## 4. Pembukuan pekerja (P) — bagian yang diminta tambahan

### 4.1 Kondisi kode sekarang — tiga fakta yang perlu diketahui

Diperiksa langsung di `src/buku/db.ts`, `src/buku/gaji.ts`, `src/tools/gaji.ts`:

1. **`karyawan.tipe` (`bulanan`/`harian`) disimpan tetapi tidak dibaca.**
   `hitungGaji` (`gaji.ts:1050`) selalu memakai `gaji_pokok` penuh dikurangi potongan alfa.
   Tidak ada cabang untuk `harian`. Artinya label "harian" saat ini hanya hiasan.
2. **`absensi.jam_masuk` dan `jam_keluar` disimpan tetapi tidak dipakai menghitung.**
   Tidak ada upah per jam sama sekali.
3. **Tabel `komponen_gaji` ada di skema tetapi tidak dibaca kode mana pun**
   (hanya muncul di `db.ts` saat membuat tabel dan di komentar migrasi). Jadi tunjangan
   tambahan belum bisa otomatis. **Dan tidak ada tool yang bisa mengisinya** — jadi tabel itu
   benar-benar kosong; tidak cukup "tinggal dibaca".
4. **Pengaturan gaji tidak bisa diubah siapa pun.** `hitungGaji` membaca
   `gaji_hari_kerja` (default 25) dan `gaji_batas_upah_bpjs` (default 10 juta) dari tabel
   `pengaturan`, tetapi **tidak ada tool** yang menulis dua kunci itu. Selama ini nilainya
   selalu default. Ini ditutup oleh `P1d` (`atur_gaji`).

Yang **sudah** jalan: gaji bulanan, potongan alfa (`gaji_pokok / hari_kerja`), lembur
(tarif flat `1,5 × gaji_pokok / 173`), pinjaman + cicilan, BPJS estimasi, PPh 21 manual,
slip PDF/PNG, verifikasi karyawan, finalisasi pemilik, rekap.

Yang **belum ada**: upah harian yang benar, upah per jam, borongan, komisi, tunjangan per
hari hadir, upah hari libur, cuti berbayar vs tidak, THR.

### 4.2 Variasi upah yang umum di UMKM Indonesia

| # | Jenis | Cara hitung | Data yang dibutuhkan | Sekarang |
|---|---|---|---|---|
| 1 | Bulanan tetap | pokok + tunjangan tetap | gaji pokok | Jalan |
| 2 | Bulanan + tunjangan harian (uang makan/transport) | + (hari hadir × tarif tunjangan) | tunjangan per hari | Belum |
| 3 | Harian | hari hadir × tarif harian | tarif harian | **Salah hitung** |
| 4 | Per jam | jam kerja × tarif jam | jam masuk/keluar | Belum |
| 5 | Borongan / satuan hasil | Σ(jumlah hasil × tarif satuan) | hasil per hari (potong/kg/trip) | Belum |
| 6 | Komisi | persen × dasar komisi | omzet per orang | Belum |
| 7 | Campuran | pokok + komisi + lembur | gabungan 1+6 | Belum |
| 8 | Mingguan | akumulasi harian, dibayar tiap minggu | tarif harian + tanggal bayar | Belum |
| 9 | Kerja di hari libur | upah × pengali (umumnya 2×) | daftar hari libur | Belum |
| 10 | Cuti berbayar vs tidak | cuti berbayar = hadir | penanda di absensi | Belum |
| 11 | THR | 1× upah bulan (prorata masa kerja) | tanggal masuk | Belum ada tool |
| 12 | Lepas/kasual (tanpa BPJS) | seperti harian, BPJS 0 | penanda | Sebagian (bisa isi 0) |

### 4.3 Usulan arsitektur: "skema upah" per karyawan

Prinsipnya: **satu rumus tidak mungkin menampung semuanya.** Jadi jangan menambah `if` di
dalam `hitungGaji`; ganti menjadi **pemilihan skema** + tabel komponen.

**a. Perluas `karyawan`** (bukan tabel baru):
- `skema` — `bulanan` | `harian` | `per_jam` | `borongan` | `komisi` | `campuran`
  (kolom `tipe` lama dipakai ulang, isinya diperluas; data lama tetap valid karena
  `bulanan`/`harian` sudah ada)
- `tarif_satuan` — angka per hari / jam / unit
- `satuan` — `hari` | `jam` | `potong` | `kg` | `trip`
- `jam_standar_hari` — default 8, untuk menentukan kapan dihitung lembur
- `upah_libur_bp` — pengali hari libur dalam basis poin, default 200 (= 2×)
- `lembur_bp` — default 150 (= 1,5×)

**b. Perluas `absensi`:**
- `jumlah_hasil` — default 0, untuk borongan
- `libur_berbayar` — default 0 (cuti berbayar = 1)
- `jam_kerja_menit` — dihitung dari `jam_masuk`/`jam_keluar` saat disimpan (jangan hitung
  ulang setiap laporan; simpan hasilnya supaya stabil)

**c. Pakai `komponen_gaji` yang sudah ada** (sekarang menganggur):
- `jenis = 'tunjangan'`, `cara = 'per_hari_hadir'` → uang makan Rp15.000/hari hadir
- `jenis = 'tunjangan'`, `cara = 'tetap'` → tunjangan bulanan
- `jenis = 'potongan'`, `cara = 'tetap'` → potongan bulanan (mis. iuran koperasi)

> **Koreksi (lihat 14.6):** untuk **versi pertama**, tunjangan harian **tidak** memakai
> `komponen_gaji`. Tabel itu tidak punya pembaca dan tidak punya tool pengisi, jadi
> memakainya berarti membuat fitur yang tidak bisa diisi. v1 memakai tabel `pengaturan`
> (kunci `tunjangan_harian`) + tool `atur_gaji`. Rencana `komponen_gaji` di atas tetap berlaku
> untuk **versi lanjutan**, saat tunjangan perlu berbeda per karyawan.

**d. Tabel baru `hari_libur`** — `usaha_id`, `tanggal`, `nama`, `berbayar`.
Diisi pemilik lewat tool `tandai_libur`. Tanpa ini, sistem tidak mungkin tahu 25 Desember
itu libur.

**e. Perluas `payroll_baris`** supaya slip jujur: `upah_dasar`, `upah_satuan`,
`tunjangan_harian`, `upah_libur`, `jam_kerja`. Sekarang semua tunjangan menumpuk di satu
kolom `tunjangan`, jadi slip tidak bisa menjelaskan asalnya.

### 4.4 Rumus per skema (yang dipakai mesin, bukan model)

```
bulanan   = pokok + tunjangan_tetap + (hari_hadir × tunjangan_harian) + lembur
            − (pokok / hari_kerja × hari_alfa) − pinjaman − bpjs − pph21 − potongan_lain

harian    = (hari_hadir × tarif) + (hari_hadir × tunjangan_harian) + lembur
            − pinjaman − bpjs − pph21 − potongan_lain
            CATATAN: potongan alfa TIDAK dipakai. Tidak hadir = tidak dibayar.

per_jam   = (total_menit_kerja / 60 × tarif) + tunjangan_harian
            + lembur − pinjaman − bpjs − pph21 − potongan_lain

borongan  = Σ(jumlah_hasil × tarif_saat_itu) + tunjangan_harian
            − pinjaman − bpjs − pph21 − potongan_lain
            CATATAN: tarif disimpan per baris hasil, bukan dibaca dari data karyawan
            sekarang — supaya tarif lama tidak ikut berubah saat tarif dinaikkan.

komisi    = persen × dasar_komisi (diisi manual per periode lewat penyesuaian)
            CATATAN: tidak dihitung otomatis dari penjualan, karena sistem tidak
            mencatat penjualan per karyawan. Menebak = salah.

hari_libur: kalau tanggal absensi ada di tabel hari_libur → tarif × upah_libur_bp/100
lembur    : hari kerja tarif × lembur_bp/100; hari libur pakai pengali hari libur
```

**Kenapa tarif borongan disimpan per baris:** kalau tarif per potong naik dari Rp2.000 ke
Rp2.500, gaji bulan lalu tidak boleh ikut berubah. Ini prinsip yang sama dengan
`payroll` yang sudah final dan tidak bisa diubah.

### 4.5 Contoh percakapan yang diajarkan ke model (bahasa awam)

**Harian:**
> User: "Dodik kerja 20 hari bulan ini, dibayar 100rb sehari."
> Model: "Saya catat Dodik dibayar per hari Rp100.000. Kalau 20 hari hadir, upahnya
> Rp2.000.000. Mau saya masukkan uang makan Rp15.000 per hari juga, atau upahnya saja?"

**Per jam:**
> User: "Sari dibayar 25rb per jam, minggu ini masuk 32 jam."
> Model: "Sari 32 jam × Rp25.000 = Rp800.000. Saya catat masuk jam 08.00–16.00 tiap hari
> supaya lembur dihitung otomatis, ya?"

**Borongan:**
> User: "Jahit 300 potong, 2.500 per potong."
> Model: "300 potong × Rp2.500 = Rp750.000. Saya catat per hari atau sekaligus untuk
> bulan ini?"

**Hari libur:**
> User: "Tanggal 25 Desember toko buka, karyawan tetap masuk."
> Model: "Saya tandai 25 Desember sebagai hari libur. Karyawan yang masuk dihitung 2×
> upah harian. Mau tetap 2×, atau pakai hitungan lain?"

**Yang tidak boleh dilakukan model:** menyebut "borongan", "piece rate", "basis poin",
"prorata", "PPh 21 final", atau menghitung sendiri angka akhir. Semua angka dari tool.

### 4.6 Batas yang tidak boleh dilanggar (sama seperti sekarang)

- BPJS dan PPh 21 tetap **estimasi**; jangan pernah bilang "sudah sesuai aturan".
- Finalisasi gaji hanya pemilik; payroll final tidak bisa diubah.
- Slip hanya ke nomor terverifikasi.
- Nomor rekening tidak pernah ditulis di balasan, log, atau slip.
- Model tidak menghitung gaji sendiri; semua dari `hitungGaji`.
- Tarif karyawan yang sudah dipakai di payroll final tidak boleh berubah retroaktif.

### 4.7 Urutan pengerjaan P

| Tahap | Isi | Kenapa didahulukan |
|---|---|---|
| `P1` | Perbaiki `harian` yang salah hitung + `tunjangan_harian` | Ini bug yang bisa menghasilkan gaji salah hari ini |
| `P2` | Upah per jam dari `jam_masuk`/`jam_keluar` | Paling sering diminta untuk karyawan toko/kafe |
| `P3` | `hari_libur` + tool `tandai_libur` + pengali upah libur | Diminta langsung oleh user |
| `P4` | Borongan/satuan hasil | Butuh tabel hasil + snapshot tarif |
| `P5` | Cuti berbayar vs tidak | Kecil, tapi sering jadi sengketa |
| `P6` | THR (tool terpisah, prorata masa kerja) | Musiman, tapi ditanya tiap tahun |
| `P7` | Komisi (manual per periode) | Paling tidak bisa otomatis tanpa data penjualan per orang |
| `P8` | Upah mingguan (penjadwalan bayar) | Perlu desain periode berbeda dari bulanan |

`P1`–`P3` sudah menutup mayoritas klien UMKM, **tapi belum lengkap**. Lihat 4.9.

### 4.8 Risiko yang harus disadari

| Risiko | Penanganan |
|---|---|
| Data payroll lama berubah arti setelah skema baru | Skema naik versi; migrasi **wajib** mengisi `skema` lama dari `tipe` dan mengisi `tarif_satuan` dari `gaji_pokok/hari_kerja` supaya angka lama tetap sama |
| Slip lama tidak punya kolom baru | Kolom baru diberi default 0; slip lama tetap bisa dibuka |
| Model memilih skema salah | Tool menolak kalau `skema` butuh tarif tapi `tarif_satuan` kosong, dan membalas pilihan yang jelas |
| Klien mengira ini pengganti aplikasi payroll pajak | Instruksi sudah melarang klaim kepatuhan; tambahkan satu kalimat di `panduan_pembukuan` |
| Uji bertambah banyak | Setiap skema butuh uji angka pasti (bukan sekadar "jalan") |

### 4.9 Tambahan yang belum masuk usulan awal (`P9`–`P13`)

Usulan 4.3–4.7 sudah menjawab "variasi cara membayar". Yang belum terjawab adalah hal-hal
yang **pasti ditanya klien** begitu pembukuan pekerja dipakai sebulan:

| Kode | Celah | Kenapa penting | Berat |
|---|---|---|---|
| `P9` | **Impor absensi dari mesin fingerprint / Excel** | Sekarang `impor_karyawan` hanya untuk data karyawan. Klien yang sudah punya mesin absen punya file sebulan penuh; tanpa impor, pemilik harus mengetik 25 hari × 10 orang lewat WhatsApp. Tidak realistis. | Sedang |
| `P10` | **Pesangon / uang pisah saat karyawan berhenti** | Tidak ada jalurnya. Kalau dicatat lewat `catat_transaksi` kategori Gaji, jurnalnya jadi beban gaji biasa dan kompensasinya tidak terlihat. Juga belum ada cara menonaktifkan karyawan dengan rapi. | Ringan |
| `P11` | **Potongan keterlambatan / disiplin** | Sekarang hanya potongan alfa (tidak masuk) dan `potongan_lain` manual. Klien dengan aturan "telat potong Rp10.000" tidak bisa otomatis. | Sedang |
| `P12` | **Karyawan masuk/keluar di tengah bulan (prorata)** | `karyawan.tanggal_masuk` **sudah disimpan tapi tidak dibaca** — sama jenisnya dengan bug `P1`. Karyawan masuk tanggal 18 tetap dibayar sebulan penuh. | Ringan |
| `P13` | **BPJS bisa dimatikan per karyawan** | Sekarang BPJS dipotong untuk **semua** karyawan aktif. Karyawan harian lepas atau yang sudah punya BPJS sendiri tidak seharusnya dipotong. | Ringan |

**Rincian singkat:**

- **`P9` — `impor_absensi`.** CSV/XLSX dari `data/masuk/`, kolom: nama, tanggal, jam masuk,
  jam keluar, status. Aturan sama dengan `impor_karyawan`: pratinjau dulu → user setuju →
  simpan atomik. Baris tidak valid = tidak ada yang tersimpan, dan model menyebut baris mana.
  Ini juga jalan masuk paling murah untuk `P2` (upah per jam), karena tanpa data jam,
  upah per jam tidak bisa dihitung.
- **`P10` — `catat_pesangon`.** Nama, jumlah, alasan, tanggal → jurnal **Beban Pesangon ↔
  Kas**, plus `karyawan.aktif = 0`. Butuh satu akun baru (`6198` Beban Pesangon) kalau mau
  rapi; kalau tidak, boleh menumpang `6199` Beban Lain-lain.
- **`P11` — keterlambatan.** Dua pilihan: (a) sederhana — cukup instruksi agar model
  **menanyakan alasan** `potongan_lain` dan menuliskannya di keterangan; (b) penuh — kolom
  `menit_terlambat` di `absensi` (dihitung dari jam masuk vs `jam_standar_masuk`) + tarif
  potongan per menit. Mulai dari (a), naik ke (b) hanya kalau diminta.
- **`P12` — prorata.** `hitungGaji` memotong proporsional dari `tanggal_masuk` (dan tanggal
  keluar kalau ada), lalu menampilkan catatan "dihitung 13 hari sejak masuk". Tanpa ini,
  bulan pertama setiap karyawan selalu salah.
- **`P13` — `karyawan.kena_bpjs`** (default 1). `hitungGaji` melewati BPJS kalau 0. Ini yang
  membuat skema `harian` dan `borongan` masuk akal — sekarang karyawan lepas ikut dipotong
  BPJS padahal tidak seharusnya.

**Urutan gabungan P yang disarankan (setelah keputusan user di bagian 9):**
`P1` → `P12` → `P14` → `P2` → `P13` → `P3` → `P10` → `P4` → `P5` → `P6` → `P11` → `P7` →
`P8` → `P9` (ditunda).

### 4.10 `P14` — Absensi manual butuh input cepat (temuan dari keputusan user)

User mengonfirmasi: **absensi dicatat manual, bukan dari mesin fingerprint.** Itu mengubah
masalahnya. Kalau manual, hambatannya bukan "cara memasukkan jam", tapi **jumlah ketikan**:

- 10 karyawan × 25 hari = **250 absensi per bulan**.
- Sekarang `catat_absensi` hanya bisa **satu karyawan** per panggilan (boleh rentang tanggal,
  tapi statusnya sama semua).
- Artinya 250 panggilan tool per bulan, atau 250 baris yang harus diucapkan pemilik di
  WhatsApp. Tidak akan ada yang mau.

**Ini akan jadi alasan utama fitur gaji ditinggalkan klien**, bahkan sebelum soal upah per jam.
Jadi `P14` naik prioritas.

**Usulan `P14` — tiga jalan masuk cepat, semuanya tetap lewat model (bukan template):**

1. **`catat_absensi` menerima banyak karyawan sekaligus.** Ganti `karyawan` (tunggal) menjadi
   `karyawan: string[]` (atau `semua: true`). Contoh ucapan yang harus bisa dilayani:
   "hari ini semua hadir", "Dodik, Sari, dan Budi masuk; Rudi izin".
2. **Pola sebulan (`pola`).** "Senin–Sabtu semua hadir, Minggu libur" → satu panggilan
   mengisi sebulan. Ini yang paling menghemat ketikan.
3. **Salin bulan lalu (`salin_dari`).** "Sama seperti bulan lalu" → sistem menyalin absensi
   bulan sebelumnya, lalu user cukup menyebut yang berbeda.

**Aturan yang tetap dipegang:** kode hanya menyimpan; model yang memutuskan karyawan mana
dan status apa. Tidak ada parsing kata kunci. Tapi bentuk input tool-nya dibuat supaya satu
kalimat user bisa mengisi banyak baris dalam satu panggilan.

**Berkas:** `src/tools/gaji.ts` (`catatAbsensiTool` input + deskripsi),
`src/buku/gaji.ts` (`catatAbsensi` menerima daftar karyawan / pola),
`src/agents/instruksi-buku.ts` (contoh kalimat yang boleh dilayani), uji baru.

**Kaitan dengan `P9`:** kalau nanti klien ternyata punya mesin absen, `P9` tetap berguna.
Tapi karena sekarang manual, `P9` **ditunda** — `P14` yang mengerjakan masalah yang sama
dengan cara yang lebih murah (tanpa file, tanpa parser CSV).



---

## 5. Urutan pengerjaan keseluruhan

| Urutan | Isi | Alasan |
|---|---|---|
| 1 | `R2`, `R5b`, `R8a` | Tanpa dependency, terasa langsung |
| 2 | `B1`, `B2`, `B3` | Membuat laporan terasa berguna |
| 3 | `R7` (draft + ringkasan 20:00) | Menyelesaikan akar "ribet dijawab satu-satu" |
| 4 | `R4`, `R1`, `R6` | Rapikan tampilan & riwayat |
| 5 | **`P1`, `P12`, `P14`** | Bug gaji harian + prorata + absensi massal |
| 6 | `P2`, `P13`, `P3` | Per jam, BPJS per karyawan, hari libur |
| 7 | `R5a`, `R8b`, `B4`, `R9c`, `R9e` | Sekalian naik skema satu kali |
| 8 | `P4`–`P6`, `B5`, `B6`, `R9a`, `R9b`, `R9d` | Berat, paling akhir |
| 9 | `P9` (impor absensi mesin) | Ditunda sampai ada klien yang memang punya mesin absen |

**Skema database:** semua yang menambah kolom/tabel sebaiknya **digabung dalam satu
kenaikan versi** (sekarang `user_version = 5` → `6`), supaya tidak migrasi berkali-kali.
Kandidat isi v6: akun `Hutang Pemilik`, `karyawan.skema`/`tarif_satuan`/`satuan`/
`upah_libur_bp`/`lembur_bp`/`kena_bpjs`, `absensi.jumlah_hasil`/`libur_berbayar`/
`jam_kerja_menit`, tabel `hari_libur`, tabel `draft`, kolom baru `payroll_baris`.

---

## 7. Kelengkapan jenis pencatatan — apa yang bisa dicatat sekarang

Ini jawaban untuk pertanyaan "pembukuan itu catat apa saja, dan mana yang sudah ada".
Dihitung langsung dari daftar tool yang terpasang (`tools/buku.ts` 16 tool +
`tools/buku-admin.ts` 17 tool + `tools/gaji.ts` 16 tool) dan dari `AKUN_SEED`/`KATEGORI_SEED`.

### 7.1 Sudah bisa dicatat sekarang

| # | Jenis kejadian | Tool | Catatan |
|---|---|---|---|
| 1 | Uang masuk / keluar biasa (jual tunai, beli, bayar biaya) | `catat_transaksi` | Hanya **dua baris**: kas ↔ satu lawan |
| 2 | Penjualan barang dengan harga pokok | `catat_penjualan` | Empat baris; HPP mengurangi Persediaan, bukan kas |
| 3 | Faktur/nota kredit (utang ke pemasok, piutang pelanggan) | `catat_faktur` | Kas tidak bergerak |
| 4 | Pelunasan faktur | `catat_pelunasan` | Kas bergerak, status faktur jadi lunas |
| 5 | Pindah uang antar kas/bank/e-wallet | `transfer_kas` | Bukan pemasukan/pengeluaran; biaya admin opsional |
| 6 | Koreksi catatan yang salah | `koreksi_transaksi` | Jurnal pembalik + entri baru, tidak menghapus |
| 7 | Saldo awal kas/bank/hutang | `saldo_awal` | Sekali per buku, harus balance |
| 8 | Tambahan modal dari pemilik | `catat_transaksi` kategori **Modal** | Sudah ada di kategori bawaan |
| 9 | Ambil uang untuk keperluan pribadi (prive) | `catat_transaksi` kategori **Prive** | Akun 3102 sudah ada |
| 10 | Beli stok/persediaan dari pemasok | `catat_transaksi` kategori **Pembelian** | Menambah akun 1301 |
| 11 | Beli peralatan/mesin | `catat_transaksi` kategori **Peralatan** | Masuk akun 1501, **belum** disusutkan otomatis (`B4`) |
| 12 | Gaji karyawan (bulanan, lembur, pinjaman, BPJS estimasi, PPh 21 manual) | `konfirmasi_gaji` | Finalisasi hanya pemilik |
| 13 | Kasbon karyawan + cicilan | `catat_pinjaman` | Potong otomatis dari gaji |
| 14 | Laporan: rekap harian/periode, laba rugi, neraca, arus kas, buku besar, daftar jurnal | 6 tool laporan | Semua sudah standar |
| 15 | Tutup/buka bulan, periksa keseimbangan, backup database buku | `tutup_buku`, `periksa_buku`, `backup_sekarang` | — |
| 16 | Ekspor XLSX/PDF/PNG/CSV/ZIP | `ekspor_laporan` | `R1` mengusulkan PNG dibuang |

**Kategori bawaan yang sudah ada** (bisa langsung dipakai tanpa setup): Penjualan, Pendapatan
Jasa, Pendapatan Lain-lain, Modal, Transport, Listrik dan Air, Telepon dan Internet, Sewa,
Gaji, THR, BPJS, Perlengkapan dan ATK, Konsumsi, Pengiriman, Pemasaran, Administrasi Bank,
Pajak, Penyusutan, Beban Lain-lain, HPP, Pembelian, Peralatan, Prive. Total **23 kategori**,
**37 akun** (`AKUN_SEED`), plus 2 akun gaji yang dibuat saat gaji pertama dipakai.

### 7.2 Belum bisa dicatat — inilah "lubang" yang perlu Anda tahu

| # | Jenis kejadian | Kenapa belum | Usulan |
|---|---|---|---|
| 1 | **Penyusutan aset** (mesin, kendaraan, bangunan) | Akun 1502 & 6111 ada, tapi tidak ada tool yang menghitung per bulan | `B4` |
| 2 | **Biaya dibayar di muka** (sewa setahun dibayar sekali) | Akun 1401 ada, tapi tidak ada cara memindahkan sebagian ke beban tiap bulan | Perlu, belum masuk daftar — lihat 7.3 |
| 3 | **Stok opname / selisih persediaan** | Persediaan bertambah/berkurang hanya lewat jual & beli. Kalau stok fisik beda dengan catatan, tidak ada jalurnya | Perlu, belum masuk daftar — lihat 7.3 |
| 4 | **Retur / diskon penjualan** | Akun 4104 "Diskon Penjualan" ada, tapi tidak ada kategori maupun tool untuk retur | Perlu, belum masuk daftar — lihat 7.3 |
| 5 | **Uang muka / DP pelanggan** | Tidak ada akun "Pendapatan diterima di muka" (liabilitas) | Perlu, belum masuk daftar — lihat 7.3 |
| 6 | **Cicilan pinjaman bank (pokok vs bunga)** | Tidak ada pemisahan; kalau dicatat sebagai pengeluaran biasa, bunganya hilang dari laba rugi | Perlu, belum masuk daftar — lihat 7.3 |
| 7 | **Pengeluaran dibayar dari uang pribadi** | Gerbang saldo minus menolak; tidak ada akun hutang pemilik | `R8b` |
| 8 | **Pajak badan / PPN** | Hanya PPh 21 manual di gaji; tidak ada PPN keluaran/masukan | Di luar cakupan (bukan UMKM sederhana) |
| 9 | **Anggaran / target** | Tidak ada | `B6` |
| 10 | **Rekonsiliasi bank** | `periksa_buku` hanya cek internal, tidak membandingkan dengan rekening koran | `panduan_pembukuan` sudah menyuruh cek manual |
| 11 | **Jurnal penutup** (laba → laba ditahan) | Tutup buku hanya mengunci periode | `B5` |
| 12 | **Upah harian / per jam / borongan / komisi / hari libur / THR / pesangon** | Lihat bagian 4 | `P1`–`P13` |
| 13 | **Absensi massal (10 orang × 25 hari = 250 ketikan/bulan)** | `catat_absensi` hanya satu karyawan per panggilan | `P14` |

### 7.3 Tiga tambahan kecil yang muncul dari daftar ini (`R9`)

Tiga lubang di tabel 7.2 (#2, #3, #4, #5, #6) **sering ditanya klien** dan semuanya masih
murah dikerjakan karena akunnya sudah ada:

| Kode | Usulan | Tool | Berat |
|---|---|---|---|
| `R9a` | **Sewa/biaya dibayar di muka** — catat sekali, lalu dipindah ke beban tiap bulan | `catat_prabayar` (jumlah, bulan mulai, jumlah bulan) + job bulanan | Sedang |
| `R9b` | **Stok opname** — catat jumlah fisik, sistem menghitung selisih | `opname_persediaan` (akun, nilai fisik) → jurnal selisih ke Beban Lain-lain | Sedang |
| `R9c` | **Retur & diskon penjualan** | Kategori baru `Retur Penjualan` → akun 4104 (sudah ada) | Ringan |
| `R9d` | **Uang muka pelanggan** | Akun baru `2107 Pendapatan Diterima di Muka` + `catat_uang_muka` | Sedang |
| `R9e` | **Cicilan pinjaman dengan bunga** | `bayar_cicilan` (pokok, bunga, biaya) → dua baris terpisah | Ringan |

**Saran saya:** `R9c` dan `R9e` dikerjakan lebih dulu (paling ringan dan paling sering
dipakai warung), `R9a`/`R9b`/`R9d` menyusul setelah `B4`/`B5`.

### 7.4 Jawaban singkat: "apakah jenisnya sudah lengkap?"

- **Untuk mencatat uang keluar-masuk sehari-hari: ya, sudah lengkap.** 23 kategori bawaan
  menutup hampir semua pengeluaran warung/toko/jasa.
- **Untuk laporan standar (laba rugi, neraca, arus kas): ya, sudah standar.**
- **Untuk "buku yang benar-benar rapi setahun"**: belum. Yang hilang: penyusutan, biaya
  dibayar di muka, stok opname, retur, uang muka, dan cicilan berbunga (`B4`, `R9a`–`R9e`).
- **Untuk pekerja: belum lengkap** — `P1` bahkan bug, dan `P9`–`P14` belum ada.

---

## 8. Yang perlu keputusan user sebelum sesi pengerjaan

### Sudah diputuskan (6 Des 2026)

| Pertanyaan | Jawaban user | Akibat |
|---|---|---|
| Skema upah mana yang diprioritaskan? | **Terserah — buat fleksibel untuk semua jenis usaha** | Semua skema (`bulanan`, `harian`, `per_jam`, `borongan`, `komisi`, `campuran`) dipasang, bukan dipilih salah satu. `P1` jadi wajib lebih dulu karena `harian` sekarang salah hitung. |
| Absensi dari mesin atau manual? | **Manual** | `P9` (impor mesin) **ditunda**; `P14` (absensi massal) **naik prioritas** — 250 ketikan/bulan kalau tidak. |

**Prinsip "fleksibel untuk semua bisnis" yang disepakati:** jangan mengunci app ke satu jenis
usaha. Semua variasi dipasang, dan model yang memilih sesuai jawaban user. Biaya yang harus
diterima: skema database naik sekali (v6), uji bertambah banyak, dan dokumen ini jadi lebih
panjang. Itu sudah dihitung di bagian 4.8.

### Masih menunggu jawaban

1. `R1`: setuju PNG dihapus dari pilihan, atau tetap ada sebagai opsi?
2. `R6`: cukup gambar (tidak bisa diklik) atau mau chart Excel asli (butuh dependency baru)?
3. `R7`: draft kedaluwarsa 7 hari — cukup, atau lebih pendek?
4. `R8b`: setuju menambah akun `Hutang Pemilik` (skema naik)?
5. `R9a`–`R9e`: mana yang perlu lebih dulu? (Saran: `R9c` dan `R9e`.)
6. Apakah perlu batas "upah di bawah UMK" sebagai peringatan? (Data UMK per daerah berubah
   tiap tahun; kalau dipakai, harus diisi manual per usaha.)
7. `P14`: pola sebulan ("Senin–Sabtu hadir, Minggu libur") cukup, atau perlu juga
   "salin dari bulan lalu"? — **sudah dijawab: keduanya, dengan pagar pengaman. Lihat
   bagian 9.**

---

## 9. `P14` — apa arti "pola sebulan" dan "salin bulan lalu"

Dua-duanya cara mengisi absensi **tanpa mengetik 250 baris**. Bedanya:

### 9.1 Pola sebulan — "aturan, lalu diulang"

Pemilik menyebut **satu aturan**, sistem mengisi seluruh bulan mengikuti aturan itu.

> User: "Bulan Desember Senin sampai Sabtu semua hadir, Minggu libur."
> Sistem mengisi: 1–31 Des → Senin–Sabtu `hadir`, Minggu `libur` → 31 baris per karyawan.

Yang perlu disebut sekali: **siapa** (semua karyawan / nama tertentu), **rentang tanggal**,
**hari apa** statusnya apa. Ini paling stabil karena hasilnya bisa dihitung ulang: aturan yang
sama selalu menghasilkan isi yang sama.

### 9.2 Salin bulan lalu — "contek bulan sebelumnya"

Sistem menyalin **isi absensi bulan sebelumnya** ke bulan ini, tanggal demi tanggal, lalu
user hanya menyebut yang berbeda.

> User: "Absensi Desember sama seperti November, tapi Dodik tanggal 20–24 cuti."
> Sistem menyalin 30 baris November → Desember, lalu menimpa 5 baris itu.

Ini lebih cepat, **tapi juga lebih berbahaya**: kalau bulan lalu ada kesalahan (mis. semua
tercatat `hadir` padahal ada yang alfa), kesalahan itu **ikut tersalin** dan tidak kelihatan.

### 9.3 Rekomendasi: keduanya dipasang, tapi dengan tiga pagar

Anda minta "paling stabil, minim risiko miskom". Karena itu urutannya:

| Pagar | Aturan |
|---|---|
| **1. Pratinjau wajib** | Tidak ada yang langsung tersimpan. Sistem menampilkan ringkasan dulu: "akan tercatat 31 hari: 26 hadir, 4 libur, 1 cuti. Lanjut?" Baru setelah user setuju, disimpan. |
| **2. Jangan menimpa diam-diam** | Kalau tanggal itu **sudah ada** absensinya, tool tidak menimpa. Ia membalas "tanggal ini sudah ada: 3 baris" dan user memutuskan. |
| **3. Salin bulan lalu harus menyebut sumbernya** | Ringkasan pratinjau selalu berbunyi "disalin dari absensi November (30 hari)", supaya user sadar ini contek, bukan hitungan baru. |

**Urutan pengerjaan:** pola sebulan dulu (lebih aman, hasil bisa dihitung ulang), salin bulan
lalu menyusul sebagai jalan pintas. Keduanya tetap di dalam `P14`, jadi tidak menambah kode
baru di luar yang sudah direncanakan.

**Batas yang tetap dipegang:** kode hanya menyimpan hasil; **model** yang membaca kalimat user
dan memutuskan "ini pola" atau "ini salin". Tidak ada parsing kata kunci.

---

## 10. Transparansi transaksi — penilaian jujur

Pertanyaan Anda: "transaksi pembukuan sudah cukup transparan belum?" Jawaban singkat:
**belum.** Ada satu **kesalahan angka** yang lebih serius daripada soal tampilan, dan
beberapa hal yang membuat user tidak bisa menjawab "ini catatan apa?".

### 10.1 `T1` — **Jumlah transaksi penjualan salah tampil** (bukan sekadar kurang transparan)

`cari_transaksi` dan `daftar_jurnal` menghitung "jumlah" sebagai **`SUM(debit)` seluruh baris
jurnal** (`laporan.ts:716` dan `:963`).

Untuk catatan biasa (2 baris: Kas ↔ lawan) hasilnya benar. Tapi `catat_penjualan` menulis
**4 baris**: Kas debit omzet, Penjualan kredit omzet, HPP debit, Persediaan kredit. Jadi
`SUM(debit) = omzet + HPP`.

> Contoh nyata: jual Rp100.000 dengan HPP Rp60.000 → `cari_transaksi` menampilkan
> **Rp160.000**, bukan Rp100.000.

Ini bukan pilihan desain, ini **angka yang salah** di riwayat. Kalau user mengecek "yang
100rb itu apa", ia akan melihat 160rb dan kehilangan kepercayaan pada seluruh buku.

**Perbaikan:** jurnal perlu menyimpan **nilai transaksinya sendiri** (satu kolom `nilai` di
tabel `jurnal`, diisi oleh tool yang membuatnya — tool sudah tahu angkanya). Untuk data lama,
perkiraan terbaik: jurnal ≤2 baris pakai `SUM(debit)`, jurnal >2 baris pakai baris debit
terbesar. Perkiraan itu **ditandai** di keluaran supaya tidak berpura-pura tepat.

### 10.2 `T2` — "jenis" masih kode internal

`cari_transaksi` menampilkan `jenis` apa adanya: `umum`, `penjualan`, `faktur`, `saldo_awal`,
`koreksi`, `gaji`, `transfer`, `pembalik`. Tidak satu pun kata itu berarti apa-apa bagi
pemilik warung.

**Perbaikan:** peta label di kode (`umum` → "catatan biasa", `penjualan` → "penjualan",
`faktur` → "faktur belum dibayar", `pembalik` → "pembatalan"), dan model memakai label itu.

### 10.3 `T3` — Tidak ada waktu dan pencatat (ini `R4`, tapi kurang luas)

Tabel `jurnal` sudah menyimpan `dibuat` (waktu) dan `dibuat_oleh`, **tapi keduanya tidak
pernah dikeluarkan** oleh `cari_transaksi` **maupun** `daftar_jurnal`. Artinya pertanyaan
"ini siapa yang catat?" dan "kapan dimasukkan?" tidak bisa dijawab.

**Perbaikan:** tambahkan di **kedua** tool (bukan hanya `cari_transaksi` seperti usulan awal
`R4`).

### 10.4 `T4` — Rekap harian memotong daftar tanpa memberi tahu

`rekapHarian` menampilkan `Transaksi: 14` tetapi daftarnya dipotong di **10 baris**
(`laporan.ts:242`, `slice(0, 10)`), tanpa kalimat "dan 4 catatan lain". User melihat angka 14
tapi hanya 10 baris → terasa seperti data hilang.

**Perbaikan:** satu baris penutup "…dan 4 catatan lain, minta daftar lengkap kalau perlu",
atau naikkan batas mengikuti jumlah sebenarnya.

### 10.5 `T5` — Koreksi tidak menjelaskan apa yang berubah

Kalau catatan sudah dikoreksi, keluaran hanya menulis "(dikoreksi JV-0012)". Tidak ada
keterangan **kenapa** dan **jadi berapa**. Keterangan koreksi sebenarnya sudah tersimpan di
jurnal koreksinya — hanya tidak diambil.

**Perbaikan:** ikutkan keterangan jurnal koreksi + nilainya, jadi model bisa menjawab
"catatan Rp150rb tadi saya koreksi jadi Rp120rb karena salah ketik".

### 10.6 `T6` — Catatan pembalik muncul sebagai transaksi biasa

Saat koreksi, sistem membuat jurnal pembalik. Jurnal asli ditandai "(dibalik)", **tetapi
jurnal pembaliknya juga tampil sebagai transaksi sendiri**. Pembaca melihat dua baris untuk
satu kejadian dan bisa salah menjumlahkan.

**Perbaikan:** tandai baris pembalik sebagai "pembatalan dari JV-0007" dan sembunyikan dari
daftar default (tetap bisa diminta).

### 10.7 `T7` — Tidak ada daftar utang/piutang yang masih terbuka

`fakturTerbuka()` **sudah ada** di `faktur.ts:63`, tapi hanya dipakai sebagai pilihan saat
pelunasan. Tidak ada tool yang bisa menjawab "hutang saya yang belum dibayar apa saja?".
Yang ada hanya **total** di neraca. Untuk pemilik warung, daftar itu jauh lebih berguna
daripada satu angka.

**Perbaikan:** tool `daftar_faktur` (arah `utang`/`piutang`, status `terbuka`/`lunas`,
opsional lewat tempo). Datanya sudah ada; tinggal dibuka.

### 10.8 Kesimpulan transparansi

| Lapisan | Kondisi |
|---|---|
| Bisa dilihat ulang | Ada (`cari_transaksi`, `daftar_jurnal`, `buku_besar`) — **tapi angkanya salah untuk penjualan** (`T1`) |
| Bisa dijelaskan | Belum: jenis masih kode internal (`T2`), tidak ada waktu/pencatat (`T3`), koreksi tidak dijelaskan (`T5`) |
| Bisa ditelusuri | Sebagian: `buku_besar` per akun sudah bagus |
| Tidak menyesatkan | Belum: daftar terpotong tanpa keterangan (`T4`), pembalik dobel (`T6`) |

Jadi jawabannya: **belum cukup, dan yang paling mendesak bukan tampilan — `T1` adalah salah
angka.**

---

## 11. Laporan — penilaian dan usulan

### 11.1 Yang sudah bagus (jangan diubah)

- Susunan laba rugi bertingkat, neraca dengan cek "Seimbang", arus kas tiga aktivitas dengan
  cek selisih. Ini sudah standar.
- Setiap laporan mengembalikan **`teks` siap kirim** dan **data terstruktur**, jadi model
  tidak perlu menghitung ulang.
- Ekspor XLSX/PDF/CSV/ZIP sudah ada.

### 11.2 Yang kurang

| Kode | Masalah | Bukti di kode |
|---|---|---|
| `L1` | **Istilah akuntan tanpa terjemahan.** Teks laporan memakai "Liabilitas", "Ekuitas", "Laba berjalan (belum ditutup)", "HPP", "Laba operasi" | `laporan.ts:469–483` (neraca), `:386–398` (laba rugi) |
| `L2` | **Tidak ada pembanding periode.** Laba rugi/neraca/rekap hanya satu rentang | `labaRugi(usahaId, dari, sampai)` tidak punya parameter pembanding |
| `L3` | **Tidak ada penjelas "kenapa berubah".** Angka turun 20%, tidak ada penyebab | tidak ada perbandingan per akun |
| `L4` | **Tidak ada penanda keanehan.** Gaji sudah punya `anomali[]`; laporan tidak | `HasilLabaRugi` tidak punya field `anomali` |
| `L5` | **Nama buku tidak dicetak.** Di multi-buku, laporan tidak menyebut ini buku yang mana | `teks` dimulai "Laba rugi 1–31 Des" |
| `L6` | **Tidak ada peringkat pengeluaran** di teks laporan (dashboard punya donut, teks tidak) | `rekapPeriode` hanya daftar akun beban berurutan kode |
| `L7` | **Neraca tidak memisah utang jangka pendek/panjang** | semua liabilitas satu kelompok (`:448`) |

### 11.3 Usulan per kode

| Kode | Usulan | Istilah ke user | Berat |
|---|---|---|---|
| `L1` | Teks dua lapis: kalimat awam dulu, istilah akuntansi dalam tanda kurung. Contoh: "Uang yang harus dibayar (liabilitas): Rp1,2 jt" | — | Ringan |
| `L2` | Samakan dengan `B1`: setiap laporan boleh membawa periode pembanding | "Bulan ini untung Rp2,1 jt, bulan lalu Rp1,8 jt" | Ringan |
| `L3` | Ikutkan **3 akun dengan perubahan terbesar** vs periode pembanding | "Kenaikan terbesar dari listrik (+Rp430rb)" | Sedang |
| `L4` | Tambah `anomali[]` ke laba rugi & rekap: pendapatan 0 tapi beban ada; saldo kas minus; akun beban naik >2× | "Ada yang perlu diperiksa: …" | Ringan |
| `L5` | Baris pertama setiap laporan = nama buku + tipenya | "Buku: Toko Berkah (usaha)" | **Sangat ringan** |
| `L6` | Tambah "5 pengeluaran terbesar" di akhir rekap periode | "Paling besar: belanja stok Rp3,1 jt" | Ringan |
| `L7` | Pisahkan liabilitas lancar/tidak lancar berdasarkan kode (`2101`–`2104` lancar, `2105+` panjang) | — | Ringan |

### 11.4 Apakah laporannya sudah cukup?

- **Untuk menjawab "untung berapa bulan ini":** sudah cukup.
- **Untuk dipakai pemilik mengambil keputusan:** belum. Yang hilang adalah **pembanding**
  (`L2`), **penyebab** (`L3`), dan **penanda bahaya** (`L4`). Tanpa tiga itu, laporan hanya
  potret, bukan alat.
- **Untuk dibaca orang yang tidak mengerti akuntansi:** belum, karena `L1` dan `L5`.

`L1` dan `L5` paling murah dan paling terasa. Saran saya keduanya dikerjakan **bersamaan
dengan `R2`/`R5b`** di urutan pertama, karena sama-sama soal bahasa.

---

## 12. Urutan kerja yang diperbarui

> **Catatan:** tabel di bawah adalah urutan **ideal jangka panjang** (kalau semua item
> dikerjakan). Untuk deadline 3 hari, **pakai bagian 13.4** — urutannya berbeda dan lebih
> pendek. `T1` naik ke urutan pertama di sana karena itu salah angka, bukan kosmetik.

| # | Isi | Alasan |
|---|---|---|
| 1 | `R2`, `R5b`, `R8a`, `L5`, `L1` | Semua soal bahasa; tanpa dependency; terasa langsung |
| 2 | **`T1`** (jumlah penjualan salah), `T2`, `T3`, `T4` | Salah angka + riwayat tidak bisa dijelaskan |
| 3 | `B1`, `B2`, `B3`, `L2`, `L3`, `L4`, `L6` | Membuat laporan jadi alat, bukan potret |
| 4 | `R7` (draft + ringkasan 20:00) | Akar "ribet dijawab satu-satu" |
| 5 | `T5`, `T6`, `T7`, `R4` | Transparansi lanjutan + daftar utang/piutang |
| 6 | `R1`, `R6` | Tampilan & grafik |
| 7 | **`P1`, `P12`, `P14`** (pola sebulan dulu) | Bug gaji harian, prorata, absensi massal |
| 8 | `P2`, `P13`, `P3`, `P14` (salin bulan lalu) | Per jam, BPJS per orang, hari libur |
| 9 | `R5a`, `R8b`, `B4`, `R9c`, `R9e`, `L7` | Naik skema v6 sekaligus |
| 10 | `P4`–`P6`, `B5`, `B6`, `R9a/b/d` | Berat, paling akhir |
| 11 | `P9` (impor mesin absen) | Ditunda |

**Tambahan isi skema v6** (gabung dengan daftar di bagian 5): kolom `jurnal.nilai` (`T1`),
kolom `jurnal.dibuat`/`dibuat_oleh` tetap seperti sekarang (tidak perlu diubah, hanya perlu
dibaca), dan `absensi` tidak berubah untuk `P14`.

---

## 13. Realita anggaran & waktu — jawaban jujur

### 13.1 Apakah ini terlalu detail? Ya.

Dokumen ini berisi **±45 usulan** (`R1`–`R9`, `T1`–`T7`, `L1`–`L7`, `B1`–`B7`, `P1`–`P14`).
Itu wajar sebagai **peta jalan setahun**, tapi **tidak wajar** untuk klien 2 juta yang
katanya "asalkan bisa tercatat saja".

Kalau semua dikerjakan, hasilnya aplikasi pembukuan lengkap — dan itu pekerjaan berbulan-bulan,
bukan 3 hari. Menjanjikannya dalam 3 hari = janji yang tidak bisa ditepati.

**Kesimpulan bagian ini: potong jadi ±10 item. Sisanya ditunda, bukan dibuang.**

### 13.2 Arti "asalkan bisa tercatat" untuk klien 2 juta

Kalau klien benar-benar hanya butuh mencatat, maka yang wajib **hanya empat hal**:

| # | Wajib karena | Item |
|---|---|---|
| 1 | Angka di riwayat **salah** untuk penjualan (160rb padahal 100rb). Ini bukan kosmetik — ini data bohong. | `T1` |
| 2 | Klien awam tidak paham "liabilitas", "ekuitas", "laba berjalan" | `L1` |
| 3 | Laporan tidak menyebut ini buku yang mana | `L5` |
| 4 | Pertanyaan konfirmasi tenggelam di paragraf, klien melewatinya tanpa sadar | `R2` |

Empat itu saja sudah membuat app **layak dipakai**. Sisanya nilai tambah.

### 13.3 Kapasitas nyata per sesi

Satu sesi 6 jam (15:00–21:00) dengan agent, **realistis** menghasilkan:

- **2–3 item sedang**, atau
- **1 item berat** (yang menyentuh skema database)

Bukan 10 item. Sebabnya: setiap perubahan harus lewat `sync.cmd` → `vite build` → jalankan
suite (sekarang **1788 cek**) → review diff. Suite-nya sendiri butuh waktu, dan tiap item
butuh uji baru.

Kalau lancar tanpa kejutan: 6 jam = 3 item sedang. Kalau ada migrasi database yang gagal
sekali saja, separuh sesi habis.

### 13.4 Rencana 4 sesi (hari ini + Senin + Selasa + Rabu)

#### Sesi 0 — hari ini (sisa waktu, target 2–3 jam)

| Item | Isi | Estimasi |
|---|---|---|
| `T1` | Perbaiki jumlah transaksi penjualan | 1,5 jam |
| `T2` | Label jenis ramah ("catatan biasa", "penjualan") | 0,5 jam |
| `T4` | "…dan 4 catatan lain" | 0,3 jam |
| `L5` | Nama buku di awal setiap laporan | 0,5 jam |

Total ±2,8 jam. Kalau hari ini hanya ada 2 jam, kerjakan **`T1` saja** — itu yang paling
penting dari seluruh dokumen ini.

#### Sesi 1 — Senin 15:00–21:00

| Item | Isi | Estimasi |
|---|---|---|
| `T3` | Waktu + pencatat di riwayat | 1,0 jam |
| `R8a` | Kode `saldo_awal_belum` | 1,0 jam |
| `R2` | Pertanyaan konfirmasi berdiri sendiri, tidak bisa terlewat | 1,5 jam |
| `R5b` | Jangan tanya ya/tidak untuk saldo minus | 0,5 jam |
| Verifikasi | build + suite + review | 1,5 jam |

Total ±5,5 jam. Sisa 0,5 jam jadi cadangan.

#### Sesi 2 — Selasa 15:00–21:00

| Item | Isi | Estimasi |
|---|---|---|
| `L1` | Terjemahkan istilah akuntan di 4 laporan | 1,5 jam |
| `L6` | "5 pengeluaran terbesar" di rekap | 0,5 jam |
| `T5` + `T6` | Koreksi dijelaskan, pembalik tidak dobel | 1,5 jam |
| `T7` | Tool `daftar_faktur` (utang/piutang terbuka) | 1,5 jam |
| Verifikasi | build + suite + review | 1,0 jam |

Total ±6 jam. Ini sesi paling padat — kalau `T7` tidak selesai, geser ke Rabu.

#### Sesi 3 — Rabu 15:00–21:00

**Pilih satu, jangan dua-duanya:**

| Opsi | Isi | Untuk siapa |
|---|---|---|
| **A** | `Paket A` pekerja (bagian 14): `J1a` + `J1b` — jadwal upah, **tanpa migrasi** | Kalau klien memakai fitur gaji |
| **B** | `L2` (pembanding bulan lalu) + `L3` (penyebab perubahan) | Kalau klien belum pakai gaji |

Sisanya: `pack.cmd` → **uji di panel Pterodactyl** (1 jam, dan ini bisa gagal).

**Catatan keras:** `P1` menyentuh skema database (naik ke v6) + migrasi. Kalau sisa waktu
Rabu kurang dari 3 jam, **jangan dikerjakan** — lebih baik panel tetap jalan dengan versi
sebelumnya daripada naik versi dengan migrasi setengah jadi. **Rincian paket pekerja yang
sudah dipangkas ada di bagian 14** (dan itu tidak dijadwalkan di Rabu — lihat 14.7).

### 13.5 Yang ditunda (bukan dibuang)

| Item | Alasan ditunda |
|---|---|
| `R1` (buang PNG) | Kosmetik; PNG tidak mengganggu siapa pun |
| `R6` (chart XLSX) | Kosmetik, 2 jam, tidak diminta klien |
| `R7` (draft + ringkasan 20:00) | Fitur baru, 3 jam, risiko tinggi |
| `R8b`, `B4`, `B5` | Menyentuh skema & neraca — jangan di deadline 3 hari |
| `R9a`–`R9e` | Lubang akuntansi lanjut; warung kecil jarang butuh |
| `B1`, `B2`, `B3` | Tertutup sebagian oleh `L1`–`L3` |
| `B6` (target) | Tidak diminta |
| `P2`–`P11`, `P12b`, `P13`, `P14` | Paket pekerja penuh = 3 sesi sendiri. Kontrak terpisah. **Untuk versi pertama, lihat bagian 14 — sepuluh item (termasuk ekspor rekap gaji `E1`), ±12 jam / 3 sesi.** |

### 13.6 Jawaban langsung atas pertanyaan Anda

| Pertanyaan | Jawaban |
|---|---|
| Terlalu detail? | **Ya.** 45 usulan untuk 2 juta dan 3 hari itu tidak sepadan. Yang masuk akal: 10 item. |
| Selesai dalam sehari? | **Tidak.** Satu hari = 2–3 item sedang. Yang bisa selesai hari ini hanya `T1` + 3 item kecil. |
| Butuh berapa sesi? | **4 sesi** (hari ini + Senin + Selasa + Rabu) untuk 10 item. Kalau hanya yang wajib (`T1`, `L1`, `L5`, `R2`): **2 sesi**. |
| Muat di 3,5 hari? | **Muat**, asal cakupannya 10 item dan Rabu menyisakan 1 jam untuk uji panel. Kalau dipaksa 45 item: **tidak akan selesai**, dan yang rusak reputasi Anda. |
| Risiko terbesar | (a) migrasi skema di menit akhir — hindari; (b) uji panel gagal di Rabu malam — sisakan waktu; (c) suite 1788 cek merah karena satu perubahan — jalankan suite **tiap akhir item**, jangan menumpuk. |

### 13.7 Cara menghemat volume OpenCode

Anda bilang pemakaian volume cukup besar. Ini yang paling berpengaruh:

1. **Jangan buka sesi baru untuk tiap item.** Satu sesi = satu hari kerja. Sesi baru berarti
   membaca ulang `AGENTS.md`, `HANDOFF.md`, `docs/*`, dan kode — itu mahal.
2. **Mulai sesi dengan menyebut kode item**, bukan "baca semua file". Contoh prompt pembuka:
   > "Lanjut `pembahasan1.md` bagian 13.4 Sesi 1: kerjakan `T3`, `R8a`, `R2`, `R5b`.
   > Baca hanya `src/buku/laporan.ts` (bagian `cariTransaksi`/`daftarJurnal`),
   > `src/tools/buku.ts` (bagian `catat_transaksi`), dan `src/agents/instruksi-buku.ts`."
3. **Minta uji per item, bukan suite penuh tiap perubahan.** Suite penuh sekali di akhir sesi.
4. **Jangan minta penjelasan kode di sesi pengerjaan.** Penjelasan = sesi diskusi (seperti ini).
5. **Satu item = satu commit**, supaya kalau ada yang salah tidak perlu mengulang dari awal.
6. **Matikan `WA_ENABLED=false` saat uji lokal** supaya tidak ada percakapan nyata yang
   membakar token.

### 13.8 Definisi "selesai" per sesi

Agar tidak ada sesi yang menggantung:

- [ ] Item yang disebut di sesi itu **lulus uji barunya**
- [ ] Suite penuh dijalankan sekali, jumlah cek dicatat (baseline sekarang **1788**)
- [ ] `git -C flue diff` direview, tidak ada perubahan di luar item
- [ ] `docs/STATUS.md` diperbarui
- [ ] Kalau sesi terakhir: `pack.cmd` + uji panel + catat hasilnya

---

## 14. Pekerja v1 — cakupan minimal yang stabil

Jawaban untuk: **"versi pertama dulu aja, asal stabil, memenuhi standar pencatatan upah, dan
bisa upah terjadwal."** Bagian ini memotong `P1`–`P14` menjadi **satu paket v1** yang bisa
dikerjakan tanpa menyentuh yang lain.

### 14.1 Apa arti "standar pencatatan upah" — daftar periksa

Sebuah catatan upah baru bisa disebut **standar** kalau sembilan hal ini ada. Kolom kanan
menunjukkan kondisi sekarang:

| # | Syarat standar | Sekarang |
|---|---|---|
| 1 | Identitas karyawan + cara bayar + tarif | Ada, **tapi cara bayar tidak dibaca** |
| 2 | Periode + jumlah hari/jam kerja | Ada (absensi) |
| 3 | Upah dasar sesuai cara bayar | **Salah untuk harian** |
| 4 | Tunjangan (tetap & per hari hadir) | Tetap ada, **per hari hadir tidak** |
| 5 | Lembur dengan pengali | Ada (1,5×) |
| 6 | Potongan: tidak masuk, pinjaman, BPJS, PPh | Ada, **tapi tidak masuk tengah bulan tidak dihitung** |
| 7 | Neto yang bisa dipertanggungjawabkan di slip | Ada, **tapi asal tunjangan tidak terlihat** |
| 8 | Jurnal: Beban Gaji ↔ Kas/Hutang, BPJS pemberi terpisah | Ada (`6101`, `6103`, `2102`, `2104`) |
| 9 | Final tidak bisa diubah + rekap per periode | Ada |

**Kesimpulan:** yang membuat catatan upah sekarang belum "standar" hanya **#1, #3, #4, #6**.
Empat itu yang wajib. Bukan `P4`–`P11`.

**Satu catatan kejujuran:** syarat #5 (lembur) memakai pembagi **173 jam/bulan** dan pengali
**1,5×** yang ditulis tetap di kode (`gaji.ts:42`, `tarifLemburPerJam`). Itu **kebiasaan
umum**, bukan aturan resmi yang berlaku untuk semua usaha. Untuk v1 dibiarkan, tapi jangan
pernah diklaim ke klien sebagai "sesuai aturan". Kalau nanti perlu diubah per usaha, jadikan
pengaturan — belum masuk v1.

### 14.2 Isi v1 — sepuluh item, tidak lebih

| Kode | Isi | Kenapa masuk v1 |
|---|---|---|
| `J1a` | Jadwal **pengingat absensi** (jam 17:00) | Permintaan langsung Anda: "pembukuan upah terjadwal" |
| `J1b` | Jadwal **pengingat gaji** (tanggal 25) | Sama; menutup siklus bulanan |
| `P1c` | Cara bayar `harian` benar-benar dipakai: hari hadir × tarif, **tanpa** potongan tidak-masuk | Sekarang **hasilnya salah**, bukan kurang fitur |
| `P12` | Prorata karyawan yang masuk tengah bulan (`tanggal_masuk` sudah ada, tidak dibaca) | Bulan pertama setiap karyawan selalu salah |
| `P1a` | Tunjangan per hari hadir (uang makan/transport) — disimpan di tabel `pengaturan` yang sudah ada, **bukan** `komponen_gaji` (tabel itu tanpa tool pengisi, lihat 14.6) | Paling sering diminta; tanpa ini slip tidak masuk akal |
| `P1d` | Tool **`atur_gaji`** untuk mengisi pengaturan yang selama ini tidak bisa diubah siapa pun: `gaji_hari_kerja`, `gaji_batas_upah_bpjs`, `tunjangan_harian` | Tanpa tool ini, `P1a` tidak ada isinya. Sekalian menutup lubang lama: dua pengaturan itu sekarang mustahil diubah lewat chat |
| `P13` | BPJS bisa dimatikan per karyawan (`kena_bpjs`, default 1) | Karyawan harian lepas tidak boleh dipotong BPJS |
| `P14` | Absensi massal (banyak karyawan / pola sebulan / salin bulan lalu, dengan pratinjau) | Tanpa ini 250 ketikan/bulan → fitur ditinggalkan |
| `P2` | Upah per jam dari `jam_masuk`/`jam_keluar` | Anda sebut "kayaknya ada upah per jam"; datanya sudah tersimpan, hanya belum dipakai |
| `E1` | **Rekap gaji bisa diunduh** (Excel/PDF) — daftar gaji satu bulan untuk arsip atau diserahkan ke pembukuan luar | Slip hanya per orang; tanpa ini pemilik menyusun rekap gaji manual di Excel. **Termasuk permintaan ekspor dokumen pekerja.** |

**Di luar v1** (tetap dicatat, bukan dibuang): `P3` hari libur, `P4` borongan, `P5` cuti
berbayar, `P6` THR, `P7` komisi, `P8` mingguan, `P9` impor mesin, `P10` pesangon,
`P11` potongan telat, `P12b` prorata keluar.

**Yang sengaja tidak masuk meski murah:** `P1` versi lengkap (kolom `tarif_satuan` + `satuan`)
— untuk v1 cukup pakai `tipe` yang sudah ada, jadi tidak perlu migrasi. Lihat 14.6.

### 14.3 Kabar baik soal `J1`: **tidak perlu ubah skema database**

Saya periksa `jadwal_buku` (`db.ts:198`) dan `REGISTRY` (`buku/jadwal.ts:54`):

- Tabel `jadwal_buku` **sudah umum**: `jenis TEXT` + `opsi TEXT` (JSON) + `jam`/`menit` +
  `penerima_jid` + `aktif`/`gagal`/`terakhir_jalan`. Tidak ada kolom yang mengunci ke
  `rekap_harian`.
- Menambah jenis baru = **tiga hal saja**:
  1. satu entri di `REGISTRY` (label, jam, peran, deskripsi, format),
  2. satu fungsi handler,
  3. satu cabang `if` di `jalankanSatu` (`jadwal.ts:335`) — sekarang hanya ada satu cabang.
- Penjadwal (`periksaJadwalBuku`) **sudah generik**: membaca semua baris `aktif = 1`, tidak
  peduli jenisnya. Kunci idempotensi (`kunci_job`) juga sudah ada.

**Artinya:** jadwal upah bisa dipasang **tanpa migrasi**, tanpa tabel baru, dan tanpa
menyentuh `gaji.ts`. Risiko paling rendah dari seluruh daftar. Karena itu dikerjakan
**paling awal**.

### 14.4 Usulan isi `J1` — dua jenis jadwal, bukan satu

**`J1a` — `pengingat_absensi` (disarankan jam 17:00, bisa diubah)**

Membaca absensi bulan berjalan lalu mengirim **satu pesan** kalau ada yang belum lengkap:

> Absensi Desember baru tercatat 12 hari kerja. Yang belum ada catatan hari ini:
> Dodik, Sari. Kalau semua hadir, bilang "hari ini semua hadir".

Hanya **membaca dan memberi tahu**. Tidak menulis absensi. User yang memutuskan.

**`J1b` — `pengingat_gaji` (disarankan tanggal 25, jam 09:00)**

> Gaji Desember belum dihitung. Absensi sudah lengkap 25 hari. Mau saya siapkan
> hitungannya sekarang? (ya / tidak)

Kalau payroll periode itu **sudah final**, job tidak mengirim apa pun — jadi tidak jadi
spam tiap bulan.

**Batas yang dipegang (sama seperti `R7`):** job **tidak pernah** memanggil
`jalankan_gaji`/`konfirmasi_gaji` sendiri. Alasannya sama: finalisasi gaji hanya boleh atas
persetujuan pemilik. Job yang menulis data tanpa manusia = melanggar aturan yang sudah ada.

**Peran:** `pemilik` dan `admin` (sama seperti `rekap_harian`).

**Berkas:** `src/buku/jadwal.ts` (REGISTRY + 2 handler + cabang), `src/tools/buku-admin.ts`
(deskripsi `jadwalkan_laporan` supaya model tahu jenis baru ada), `src/agents/instruksi-buku.ts`
(satu kalimat), uji baru. **Tanpa** `db.ts`.

### 14.4b Ekspor dokumen pekerja — apa yang sudah ada dan apa yang kurang

**Pertanyaan Anda: rencana ini termasuk ekspor dokumen pekerja?** Jawaban jujur: **sebagian
kecil sudah ada, dan sisanya belum.** Ini rinciannya — saya sudah buka kodenya, bukan menebak.

| Yang dibutuhkan | Kondisi sekarang | Berkas |
|---|---|---|
| Slip per karyawan (PDF/PNG) | **Sudah ada**, termasuk kirim ke nomor karyawan terverifikasi | `buku/ekspor/slip.ts`, `tools/gaji.ts` (`slip_gaji`, `kirim_slip`, `slip_saya`) |
| Slip ke Excel/CSV | **Sengaja tidak ada.** Alasannya tertulis di kode: spreadsheet slip lebih mudah salah dibaca daripada PDF | `buku/ekspor/slip.ts` baris 9–10 |
| **Rekap gaji satu bulan untuk semua karyawan** (tabel: nama, hari hadir, bruto, potongan, neto) | **Belum bisa diekspor.** `rekap_gaji` hanya mengembalikan **teks** ke chat | `tools/gaji.ts:677` |
| Rekap absensi satu bulan | **Belum ada**, baik teks maupun file | `gaji.ts` (`absensiBulan` hanya dipakai internal) |
| Rekap gaji ikut jadwal otomatis (`jadwalkan_laporan`) | **Belum**, karena `jadwal_buku` hanya mengenal `rekap_harian` | `buku/jadwal.ts:54` |
| Rekap gaji ikut paket ZIP laporan | **Belum.** `JENIS_EKSPOR` hanya 7 laporan keuangan | `tools/buku.ts:1378` |

**Kabar baiknya:** jalur menambah satu jenis ekspor **sudah ada dan sudah terbukti** untuk 7
laporan. Polanya tiga langkah dan tidak menyentuh perhitungan:

1. `buku/dokumen.ts` — fungsi `dokumenRekapGaji()` yang menyusun tabel dari `rekapGaji()`.
   Tambahkan `rekap_gaji: 'Rekap-Gaji'` di `JUDUL_BERKAS` (baris 67) supaya nama berkas rapi.
2. `buku/ekspor/laporan.ts` — satu `case` di `bangunDokumen()` (baris 66) + tambah
   `'rekap_gaji'` ke `JenisDokumenEkspor` (baris 34).
3. `tools/gaji.ts` — tool baru `ekspor_gaji` (atau tambahkan parameter `format` ke `rekap_gaji`).

**Kenapa saya tidak memakai `ekspor_laporan` yang sudah ada:** tool itu ada di berkas
`tools/buku.ts`, dan jenisnya hanya laporan keuangan. Menyisipkan gaji ke situ membuat
`tools/buku.ts` makin besar (sudah 1.400+ baris) dan mencampur dua domain. Lebih bersih
menaruhnya di `tools/gaji.ts`.

**Yang saya sarankan (`E1`), dan bentuknya sengaja sederhana:**

- **Satu jenis saja: `rekap_gaji`.** Isi tabel: nama, hari hadir, alfa, lembur, gaji pokok,
  tunjangan, bruto, potongan, neto, + baris TOTAL di bawah.
- **Format: `xlsx`, `pdf`, `csv`.** **Bukan PNG** (tabel 20 karyawan tidak muat 1 gambar) dan
  **bukan ZIP** (ZIP hanya berguna kalau ada 4 format sekaligus; untuk satu tabel tidak).
- **Sumber angka: `rekapGaji()` yang sudah ada** — jadi pratinjau dan yang final memakai
  hitungan yang sama persis. Tidak ada hitungan kedua.
- **Berkasnya masuk antrean kirim** yang sama dengan slip (`antreBerkas`), jadi tidak ada
  jalur pengiriman baru.
- **Kalau bulan belum final, berkas diberi tanda "PRATINJAU"** di judul dokumen. Ini penting:
  jangan sampai orang menganggap Excel itu angka final padahal masih bisa berubah.

**Perkiraan: 1,5 jam.** Satu dokumen baru, satu `case`, satu tool, satu uji ekspor.
**Tanpa migrasi, tanpa hitungan baru.** Letaknya di **Paket D** (lihat 14.7).

**Batasnya, supaya tidak dijanjikan lebih:** `E1` **tidak** membuat rekap absensi terpisah,
**tidak** membuat slip Excel, dan **tidak** membuat rekap gaji terkirim otomatis tiap bulan.
Yang terakhir itu murah setelah `E1` jadi (cukup tambah jenis di `REGISTRY` jadwal) — tapi
**jangan dijanjikan** sebelum `E1` benar-benar lulus uji.

### 14.5 Urutan dari teringan ke terberat

Satuan jam = kerja bersih termasuk uji. Kolom terakhir menunjukkan **apakah menyentuh
skema database** — itu penentu risiko.

| Urut | Kode | Isi | Jam | Skema? | Berkas utama |
|---|---|---|---|---|---|
| 1 | `J1a` | `pengingat_absensi` (jam 17:00) | 0,7 | **Tidak** | `buku/jadwal.ts` |
| 2 | `J1b` | `pengingat_gaji` (tanggal 25) | 1,0 | **Tidak** | `buku/jadwal.ts` |
| 3 | `P1c` | Cara bayar `harian` benar-benar dipakai | 0,8 | **Tidak** | `gaji.ts` |
| 4 | `P12` | Prorata karyawan masuk tengah bulan | 0,8 | **Tidak** | `gaji.ts` |
| 5 | `P1a` | Tunjangan per hari hadir (tabel `pengaturan`, kunci `tunjangan_harian`) | 1,2 | **Tidak** | `gaji.ts`, `slip.ts` |
| 6 | `P13` | BPJS bisa dimatikan per karyawan | 0,7 | **Ya, 1 kolom** | `gaji.ts`, `db.ts`, `tools/gaji.ts` |
| 7 | `P1d` | Tool `atur_gaji` (isi `gaji_hari_kerja`, `gaji_batas_upah_bpjs`, `tunjangan_harian`) | 1,0 | **Tidak** | `tools/gaji.ts`, `buku/gaji.ts` |
| 8 | `E1` | Rekap gaji bisa diunduh (XLSX/PDF/CSV) | 1,5 | **Tidak** | `dokumen.ts`, `ekspor/laporan.ts`, `tools/gaji.ts` |
| 9 | `P14` | Absensi massal + pratinjau | 2,5 | **Tidak** | `gaji.ts`, `tools/gaji.ts` |
| 10 | `P2` | Upah per jam (dari `jam_masuk`/`jam_keluar`) | 2,0 | **Tidak** | `gaji.ts`, `tools/gaji.ts` |

Total **±12,2 jam**. Dua sesi 6 jam = 12 jam, itu **pas-pasan tanpa sisa** untuk build, suite,
dan review. Lebih aman **3 sesi**: Sesi 1 (A) + Sesi 2 (D) + Sesi 3 (B) = 8,2 jam, lalu Sesi 4
(C) menyusul. Pembagiannya di 14.12.

### 14.6 Kenapa hampir semuanya bisa tanpa migrasi

Ini temuan penting saat memeriksa `db.ts`, dan alasan v1 jadi realistis:

| Yang dibutuhkan | Sudah tersedia? |
|---|---|
| Penanda cara bayar | `karyawan.tipe` — **tanpa CHECK constraint** di database, jadi nilai baru bisa disimpan. Tapi tool masih membatasi `v.picklist(['bulanan','harian'])` (`tools/gaji.ts`), jadi picklist-nya yang perlu ditambah — bukan skema |
| Tarif harian / per jam | Bisa memakai `karyawan.gaji_pokok` sebagai tarif (untuk `harian`/`per_jam`), jadi tidak perlu kolom baru |
| Tunjangan per hari hadir | Disimpan di tabel `pengaturan` yang sudah ada (kunci `tunjangan_harian`), **bukan** `komponen_gaji`. Alasannya di bawah |
| Tanggal masuk (prorata) | `karyawan.tanggal_masuk` sudah ada, hanya belum dibaca |
| Jam kerja (per jam) | `absensi.jam_masuk` & `jam_keluar` sudah ada; menit dihitung saat laporan, tidak perlu disimpan |
| Tanggal jatuh tempo gaji bulanan | Kolom `opsi` di `jadwal_buku` bertipe JSON — cukup simpan `{"tanggal":25}` di situ |
| Angka pengaturan gaji (`gaji_hari_kerja`, `gaji_batas_upah_bpjs`) | Tabel `pengaturan` sudah ada dan **sudah dibaca** `hitungGaji`, tapi **tidak ada tool yang bisa mengisinya** — itu `P1d` |

**Satu-satunya kolom baru di v1: `karyawan.kena_bpjs`** (default 1). Itu satu kolom, bukan
tabel, jadi migrasinya kecil dan aman.

**Koreksi penting — `komponen_gaji` bukan jalan yang saya pakai.** Saat menelusuri kode, tabel
`komponen_gaji` (`db.ts:246`) memang ada, tapi:

- **Tidak ada satu baris pun kode yang membacanya.** Pencarian `komponen_gaji` di seluruh `src/`
  hanya menemukan deklarasi tabel dan komentar. Jadi bukan "sudah ada, tinggal dibaca" — isinya
  memang kosong melompong.
- **Tidak ada tool yang bisa mengisinya.** Jadi kalau v1 bergantung pada tabel itu, pemilik
  tidak akan punya cara mengisi uang makan Rp15.000/hari.

Karena itu tunjangan harian v1 memakai **tabel `pengaturan`** (kunci `tunjangan_harian`), yang
sudah dipakai `kas_default` dan sudah punya `bacaPengaturan`/`simpanPengaturan`. Satu angka per
buku, sama seperti `komponen_gaji` akan berperilaku — tapi **jujur**: satu angka, satu nilai,
tanpa tabel hantu.

**Batasnya jadi jelas dan bisa dijelaskan ke klien:** tunjangan harian berlaku **sama untuk
semua karyawan** (satu angka per buku). Kalau nanti butuh berbeda per orang, itu perlu kolom
penghubung — **di luar v1**. Ini bukan keterbatasan tersembunyi; slip akan menyebut
"Tunjangan harian (Rp15.000 × 20 hari)".

**Kelemahan jalur ini (harus Anda tahu):** memakai `gaji_pokok` sebagai tarif harian/jam
membuat nama kolomnya menyesatkan bagi yang membaca kode nanti. Itu **utang teknis kecil**,
bukan bug. Kalau nanti v1.1 dikerjakan, kolom `tarif_satuan` + `satuan` ditambahkan dan
`gaji_pokok` dikembalikan ke arti aslinya. Untuk v1, ini pilihan yang tepat: **stabil dulu,
rapi kemudian.**

### 14.7 Pengelompokan per sesi — supaya konteks tidak terpotong

Aturannya: **satu sesi = satu berkas utama**. `gaji.ts` itu 56 KB; kalau dibaca empat kali
dalam empat sesi, kuota Anda habis untuk membaca hal yang sama.

#### Paket A — "Jadwal upah" (1,7 jam, nol migrasi, risiko terendah)

`J1a` + `J1b`. Berkas: `src/buku/jadwal.ts` saja (+ deskripsi tool di `buku-admin.ts`,
satu kalimat instruksi, uji baru).

**Kenapa paling awal:** tidak menyentuh `gaji.ts` sama sekali, tidak menyentuh skema, dan
langsung memenuhi permintaan "pembukuan upah terjadwal". Kalau tiga sesi lain gagal, yang ini
tetap jadi dan tetap berguna.

#### Paket B — "Perbaikan hitungan" (5 jam, satu migrasi kecil)

`P1c` + `P12` + `P1a` + `P1d` + `P13`. Berkas: `src/buku/gaji.ts` (utama), `db.ts` (satu
kolom), `tools/gaji.ts` (satu tool baru `atur_gaji`), `slip.ts`.

**Kenapa digabung:** keempatnya mengubah `hitungGaji` yang sama dan berbagi satu migrasi.
Memisahkan berarti migrasi dua kali dan membaca `gaji.ts` dua kali. `P1d` ikut di sini karena
tanpa tool itu, `P1a` (tunjangan_harian) tidak bisa diisi dan `gaji_hari_kerja` tetap mustahil
diubah — fitur setengah jadi.

**Aturan migrasi yang tidak boleh dilanggar:** karyawan bertipe `bulanan` harus menghasilkan
angka **persis sama** seperti sebelum perubahan. Kalau `harian` dulu dihitung sebagai bulanan,
setelah perbaikan **angkanya memang berubah** — dan itu benar. Karena itu uji regresi wajib
dipisah: `bulanan` = sama, `harian` = berubah sesuai rumus baru.

#### Paket C — "Absensi yang bisa dipakai" (4 jam, nol migrasi)

`P14` + `P2`. Berkas: `src/buku/gaji.ts` (`catatAbsensi`), `src/tools/gaji.ts` (bentuk input),
`src/agents/instruksi-buku.ts`.

**Kenapa digabung:** `P2` (upah per jam) baru berguna kalau `P14` membuat jam masuk-keluar
benar-benar tercatat. Memisahkannya menghasilkan fitur per jam yang datanya kosong.

**Kenapa dipisah dari Paket B:** `P14` mengubah **bentuk input tool**, dan itu butuh uji
model nyata ("semua hadir" harus benar-benar jadi 25 baris). Jangan dicampur dengan migrasi —
kalau migrasi bermasalah, `P14` ikut tertahan.

#### Paket D — "Ekspor rekap gaji" (1,5 jam, nol migrasi, nol hitungan baru)

`E1`. Berkas: `src/buku/dokumen.ts` (satu builder + satu entri `JUDUL_BERKAS`),
`src/buku/ekspor/laporan.ts` (satu `case` + satu tipe), `src/tools/gaji.ts` (satu tool baru),
uji ekspor.

**Kenapa dipisah dari Paket B:** `E1` **tidak menyentuh `hitungGaji`** sama sekali — hanya
membaca hasilnya. Jadi bisa dikerjakan tanpa risiko menggeser angka gaji, dan bisa
dikerjakan **sebelum** Paket B kalau urutannya perlu ditukar (misalnya klien minta file lebih
dulu untuk pembukuan luar).

**Satu hal yang harus dicek saat mengerjakan:** `renderPdf` dan `renderXlsx` menerima `Dokumen`
yang `jenis`-nya string bebas. Tapi ada uji ekspor yang mungkin memeriksa daftar jenis. Kalau
uji itu memakai daftar tetap, tambahkan `rekap_gaji` ke daftar di uji — bukan menghapus
pemeriksaannya.

#### Paket E — v1.1, hanya kalau ada waktu

`P3` hari libur (butuh tabel `hari_libur`, jadi skema naik lagi) dan `P4` borongan.
**Jangan dikerjakan di deadline 3 hari.**

#### Bagaimana pekerja masuk ke jadwal yang sama

Pembukuan umum (bagian 13.4) dan pekerja (bagian 14) **berebut waktu yang sama**. Ini
pembagian yang realistis — bukan yang paling ambisius:

| Sesi | Pembukuan umum | Pekerja | Total jam |
|---|---|---|---|
| 0 — hari ini | `T1` (+`T2`,`T4`,`L5` kalau ada waktu) | — | ±2,8 |
| 1 — Senin | `T3`, `R8a`, `R2`, `R5b` | — | ±5,5 |
| 2 — Selasa | `L1`, `L6`, `T5`+`T6` (`T7` geser kalau penuh) | — | ±4,5 |
| 3 — Rabu | `T7` kalau belum + uji panel 1 jam | **Paket A** (`J1a`+`J1b`) | ±2,5 + 1,7 |
| 4 — sesudah | — | **Paket B** (`P1c`+`P12`+`P1a`+`P1d`+`P13`) | 5 |
| 5 — sesudah | — | `E1` (rekap gaji Excel) lalu **Paket C** (`P14`+`P2`) | 1,5 + 4 |

**Yang harus diterima:** rabu tidak cukup untuk Paket B. Jangan paksa. Kalau dipaksa, yang
tumbang `T1` atau uji panel — dua-duanya lebih mahal daripada upah yang tertunda 3 hari.

**Kalau klien ternyata belum punya karyawan sama sekali**, Paket A+B+`E1` digeser keluar,
ganti dengan `L2`+`L3`. Pekerja tidak mendesak kalau tidak ada yang digaji.

### 14.8 Definisi "v1 selesai"

Checklist yang harus lulus sebelum bilang v1 jadi:

- [ ] Karyawan `bulanan` menghasilkan angka **sama persis** seperti sebelum perubahan
      (uji regresi wajib, bukan opsional)
- [ ] Karyawan `harian` dengan 20 hari hadir & 5 alfa dibayar 20 × tarif, **tanpa** potongan alfa
- [ ] Karyawan yang masuk tanggal 18 dihitung ±13 hari, dengan catatan di slip
- [ ] Tunjangan per hari hadir muncul sebagai baris sendiri di slip
- [ ] `atur_gaji` bisa mengubah `gaji_hari_kerja`, `gaji_batas_upah_bpjs`, `tunjangan_harian`, dan perubahannya **terlihat** di hitungan berikutnya
- [ ] Karyawan `kena_bpjs = 0` tidak dipotong BPJS
- [ ] Karyawan `per_jam` dengan 32 jam kerja dihitung 32 × tarif
- [ ] "hari ini semua hadir" mengisi absensi semua karyawan dalam **satu** panggilan
- [ ] Pola sebulan menampilkan pratinjau sebelum menyimpan
- [ ] Salin bulan lalu **tidak** menimpa tanggal yang sudah ada
- [ ] `pengingat_absensi` & `pengingat_gaji` terkirim, dan **tidak** mengirim saat payroll sudah final
- [ ] Rekap gaji bisa diunduh XLSX/PDF/CSV, angkanya **sama** dengan `rekap_gaji` teks
- [ ] Rekap gaji bulan yang belum final diberi tanda "PRATINJAU" di judul berkas
- [ ] Payroll final tetap tidak bisa diubah
- [ ] Suite penuh hijau, jumlah cek dicatat (baseline **1788**)

### 14.9 Yang sengaja **tidak** masuk v1, dan alasannya

| Ditunda | Alasan jujur |
|---|---|
| `P3` hari libur | Butuh tabel baru + kalender libur per usaha. Tanpa data libur yang diisi, fitur ini diam saja. |
| `P4` borongan | Butuh tabel hasil per hari + snapshot tarif. Berat, dan hanya relevan untuk konveksi/pertanian. |
| `P5` cuti berbayar | Kecil, tapi butuh keputusan kebijakan klien dulu. |
| `P6` THR | Musiman. Bisa dicatat manual sebagai `catat_transaksi` kategori THR yang **sudah ada** — jadi tidak mendesak. |
| `P9` impor mesin absen | Absensi manual (keputusan Anda). `P14` menutup masalah yang sama lebih murah. |
| `P10` pesangon | Bisa sementara lewat `catat_transaksi` kategori Gaji dengan keterangan. Tidak rapi, tapi tidak salah. |
| `P11` potongan telat | `potongan_lain` manual sudah cukup untuk v1. |

**Yang juga sengaja tidak masuk `E1`** (ekspor pekerja):

| Tidak dibuat | Alasan |
|---|---|
| Slip gaji versi Excel/CSV | Keputusan lama di kode: slip per orang lebih aman PDF. Mengubahnya butuh alasan kuat dari klien. |
| Rekap absensi terpisah (file sendiri) | Kalau nanti dibutuhkan, tambah satu builder lagi. Untuk v1, angka absensi sudah ada di kolom rekap gaji. |
| Rekap gaji otomatis tiap bulan lewat jadwal | Murah **setelah** `E1` jadi (satu entri `REGISTRY`), tapi jangan dijanjikan sebelum lulus uji. |
| Rekap gaji masuk paket ZIP laporan keuangan | Tidak lazim; gaji bukan laporan keuangan untuk akuntan luar. |

### 14.10 Risiko v1 dan cara menutupnya

| Risiko | Penutup |
|---|---|
| Migrasi mengubah angka payroll lama | Uji regresi "bulanan harus sama persis" sebelum & sesudah perubahan |
| **Karyawan `harian` yang sudah ada, `gaji_pokok`-nya berisi gaji bulanan** — setelah `P1c`, angkanya berubah 25× | `P1c` **wajib** menampilkan rincian di pratinjau `jalankan_gaji`: "Dodik (harian): Rp100.000 × 20 hari = Rp2.000.000". Pemilik melihat angkanya sebelum finalisasi, jadi kesalahan ketaranya kelihatan. Jangan menaikkan versi tanpa pratinjau ini |
| Slip lama tidak punya kolom baru | Tidak ada kolom slip baru di v1, jadi slip lama otomatis aman |
| Model memilih `harian` untuk karyawan yang sebenarnya bulanan | Tool membalas pilihan yang jelas saat `tipe` diisi `harian` tapi `gaji_pokok` = 0 |
| Job terjadwal mengirim tiap menit | `kunci_job` + toleransi 5 menit + `gagal` maks 3 (semua sudah ada) |
| `P14` salah mengisi sebulan | Pratinjau wajib + tidak menimpa tanggal yang sudah ada |
| `gaji_pokok` dipakai ganda (gaji bulanan & tarif harian) membingungkan pembaca kode | Beri komentar jelas di `gaji.ts`, dan tambahkan catatan di `docs/CODE-MAP.md` |

### 14.11 Ringkasan jawaban

| Pertanyaan Anda | Jawaban |
|---|---|
| Versi pertama pekerja: bisa? | **Bisa.** Sepuluh item, ±12,2 jam, **3 sesi realistis** (±4,2 jam per sesi karena item berat butuh sisa waktu). |
| Apakah perlu migrasi besar? | **Tidak.** Hampir semuanya memakai kolom yang sudah ada. Satu-satunya kolom baru: `karyawan.kena_bpjs`. |
| Upah terjadwal bisa? | **Bisa, dan paling murah.** Tabel `jadwal_buku` + `REGISTRY` sudah generik. Cukup 2 entri + 2 handler. **Tidak menyentuh `gaji.ts` sama sekali.** |
| Ekspor dokumen pekerja termasuk? | **Sebagian sudah ada** (slip PDF/PNG per orang). Yang ditambah di v1 hanya **rekap gaji sebulan** (`E1`, XLSX/PDF/CSV, 1,5 jam). Slip Excel & rekap absensi terpisah **tidak** dibuat. Lihat 14.4b. |
| Urutan teringan → terberat | `J1a` → `J1b` → `P1c` → `P12` → `P1a` → `P13` → `P1d` → `E1` → `P14` → `P2` |
| Cara mengelompokkan agar konteks tidak terpotong | Empat paket: **A** (`jadwal.ts`), **B** (`gaji.ts` + satu migrasi), **C** (`gaji.ts` bentuk input), **D** (`E1`, dokumen ekspor). Lihat 14.7. |
| Temuan baru saat memeriksa kode | `komponen_gaji` **tidak pernah dibaca dan tidak bisa diisi**; `gaji_hari_kerja`/`gaji_batas_upah_bpjs` dibaca tapi **tidak ada tool** untuk mengubahnya. Karena itu ada `P1d` (`atur_gaji`) dan tunjangan harian pindah ke tabel `pengaturan`. Lihat 14.6. |
| Apakah v1 sudah "standar"? | Ya untuk 4 syarat wajib (#1, #3, #4, #6). **Bukan** kepatuhan pajak — BPJS & PPh tetap estimasi. |

---

### 14.12 Rantai prompt pengerjaan (berurutan)

Ini yang Anda minta: prompt **siap tempel**, satu per sesi, **berurutan**. Aturannya:

- **Satu sesi = satu prompt. Jangan gabung dua paket dalam satu sesi** — itu yang membuat
  konteks terpotong.
- **Jalankan sesuai urutan.** Urutan ini dipilih karena makin ke belakang makin berat, dan
  paket berat butuh sisa waktu lebih panjang.

**Urutan ringkas — cetak satu tabel ini saja:**

| Sesi | Paket | Isi | Jam | Syarat mulai |
|---|---|---|---|---|
| 1 | **A** | `J1a` + `J1b` — jadwal upah | 1,7 | apa saja |
| 2 | **D** | `E1` — rekap gaji bisa diunduh | 1,5 | sesi 1 selesai |
| 3 | **B** | `P1c`+`P12`+`P1a`+`P1d`+`P13` — hitungan benar + 1 migrasi | 5 | **sisa waktu ≥ 4,5 jam, build hijau** |
| 4 | **C** | `P14`+`P2` — absensi massal + upah per jam | 4 | sesi 3 selesai |
| 5 | bonus | rekap gaji terjadwal | 0,5 | `E1` lulus uji |

**Total 12,2 jam.** Kalau waktu Anda hanya 2 sesi (12 jam), Sesi 1+2+3 sudah 8,2 jam dan itu
sudah memenuhi "stabil + standar + terjadwal"; Sesi 4 bisa menyusul.

**Cara memakai:** buka sesi OpenCode baru, salin **satu blok** di bawah (blok abu-abu), tempel,
kirim. Tidak perlu tempel apa pun lagi — setiap blok sudah memuat aturan main dan batas
berkasnya sendiri. **Jangan tempel dua blok sekaligus.**

---

#### Sesi 1 — Paket A: `J1a` + `J1b` (jadwal upah, ±1,7 jam)

```
Baca pembahasan1.md bagian 14 saja (jangan seluruh file) dan AGENTS.md.

Kerjakan Paket A dari bagian 14.7: J1a (pengingat_absensi, jam 17:00) dan
J1b (pengingat_gaji, tanggal 25 jam 09:00).

Berkas yang boleh dibuka:
- src/buku/jadwal.ts (tipe JenisJadwalBuku baris 29, REGISTRY baris 54,
  dua handler baru, cabang if di jalankanSatu baris 335)
- src/tools/buku-admin.ts (deskripsi dan picklist jadwalkan_laporan baris 669)
- src/agents/instruksi-buku.ts (satu kalimat)
- test/uji-jadwal-gaji.mjs (berkas uji BARU)
- test/jalankan-semua-uji.cmd (daftarkan uji baru)

Jangan buka gaji.ts. Jangan ubah db.ts atau skema database.

Batas yang harus dipegang:
- Kedua job hanya MEMBACA data lalu mengirim pengingat.
- Tidak boleh memanggil jalankan_gaji atau konfirmasi_gaji.
- pengingat_gaji tidak mengirim apa pun kalau payroll periode itu sudah final.
- Simpan tanggal jatuh tempo di kolom opsi (JSON), bukan kolom baru.

Aturan kerja:
- Sebelum mengubah berkas, sebut dampaknya dalam 2 kalimat.
- Setiap selesai satu item: cmd /c sync.cmd, lalu npx vite build, lalu uji
  item itu saja.
- Suite penuh satu kali saja di akhir sesi.
- Jangan npm install. Jangan ubah node_modules. Jangan hapus uji yang ada.
- Kalau dokumen tidak sesuai kode, berhenti dan tanya. Jangan mengarang API.
- Akhiri dengan jumlah cek suite apa adanya (baseline 1788).
```

---

#### Sesi 2 — Paket D: `E1` (rekap gaji bisa diunduh, ±1,5 jam)

```
Baca pembahasan1.md bagian 14.4b dan 14.7 (Paket D) saja, dan AGENTS.md.

Kerjakan E1: rekap gaji satu bulan bisa diunduh sebagai XLSX, PDF, atau CSV.

Berkas yang boleh dibuka:
- src/buku/dokumen.ts (fungsi baru dokumenRekapGaji + entri
  rekap_gaji: 'Rekap-Gaji' di JUDUL_BERKAS baris 67)
- src/buku/ekspor/laporan.ts (tambah 'rekap_gaji' ke JenisDokumenEkspor
  baris 34 + satu case di bangunDokumen baris 66)
- src/tools/gaji.ts (satu tool baru ekspor_gaji)
- test/uji-ekspor.mjs (tambah uji untuk jenis baru)

Jangan buka hitungGaji. Jangan ubah db.ts. Jangan pakai ekspor_laporan di
tools/buku.ts.

Batas yang harus dipegang:
- Sumber angka WAJIB rekapGaji() yang sudah ada. Jangan menghitung ulang
  gaji di modul ekspor. Angka di berkas harus sama dengan angka di teks.
- Kalau bulan belum final, judul dokumen diberi tanda "PRATINJAU".
- Format hanya xlsx, pdf, csv. Bukan png, bukan zip.
- Berkas masuk antrean lewat antreBerkas yang sudah ada.
- Tabel: nama, hari hadir, alfa, lembur, gaji pokok, tunjangan, bruto,
  potongan, neto, plus baris TOTAL.

Aturan kerja:
- Sebelum mengubah berkas, sebut dampaknya dalam 2 kalimat.
- Setiap selesai satu item: cmd /c sync.cmd, lalu npx vite build, lalu uji
  item itu saja.
- Suite penuh satu kali saja di akhir sesi.
- Jangan npm install. Jangan ubah node_modules.
- Kalau renderPdf/renderXlsx menolak jenis baru, laporkan — jangan hack.
- Akhiri dengan jumlah cek suite apa adanya (baseline 1788).
```

---

#### Sesi 3 — Paket B: `P1c` + `P12` + `P1a` + `P1d` + `P13` (±5 jam, **satu** migrasi)

⚠️ **Jangan mulai kalau sisa waktu < 4,5 jam** atau build sedang merah.

```
Baca pembahasan1.md bagian 14.6, 14.7 (Paket B), dan 14.10 saja, dan AGENTS.md.

Kerjakan Paket B: P1c, P12, P1a, P1d, P13.

Berkas yang boleh dibuka:
- src/buku/gaji.ts — baca SEKALI saja. Fokus: hitungGaji baris 1050,
  tarifLemburPerJam baris 1039, catatAbsensi, barisGaji.
- src/buku/db.ts — VERSI_SKEMA baris 14 dan migrasiUsahaMultiBuku
  (ikuti polanya untuk migrasi baru).
- src/tools/gaji.ts — tool karyawan dan daftar TOOL_GAJI_*.
- src/buku/slip.ts — baris tunjangan.
- src/buku/ekspor/slip.ts hanya kalau perlu.
- test/uji-gaji.mjs (uji baru) + test/jalankan-semua-uji.cmd.

Satu migrasi kecil SAJA: kolom karyawan.kena_bpjs INTEGER NOT NULL
DEFAULT 1. Naikkan VERSI_SKEMA ke 6, langkah migrasi idempoten.

Isi tiap item:
- P1c: karyawan.tipe 'harian' benar-benar dipakai. harian = hari hadir x
  gaji_pokok (gaji_pokok dipakai sebagai tarif harian), TANPA potongan alfa.
  Tambah per_jam ke picklist tipe HANYA kalau P2 dikerjakan — di sesi ini
  cukup 'bulanan' dan 'harian'.
- P12: baca karyawan.tanggal_masuk. Untuk bulan pertama, hitung proporsional
  sejak tanggal masuk, dan catat di slip.
- P1a: tunjangan per hari hadir. Sumbernya tabel pengaturan kunci
  'tunjangan_harian'. BUKAN komponen_gaji (tabel itu tanpa pembaca dan tanpa
  tool pengisi). Tampil sebagai baris sendiri di slip.
- P1d: tool baru atur_gaji untuk mengisi gaji_hari_kerja,
  gaji_batas_upah_bpjs, dan tunjangan_harian lewat simpanPengaturan yang
  sudah ada. Hanya pemilik. Daftarkan di TOOL_GAJI_PEMILIK.
- P13: kalau kena_bpjs = 0, jangan potong BPJS karyawan maupun BPJS pemberi.

Aturan yang tidak boleh dilanggar:
- Karyawan bertipe 'bulanan' harus menghasilkan angka PERSIS SAMA seperti
  sebelum perubahan. Tulis uji regresi yang membandingkan sebelum vs sesudah.
- Karyawan 'harian' memang berubah angkanya — itu benar, tapi WAJIB muncul
  rincian rumus di pratinjau jalankan_gaji, misalnya:
  "Dodik (harian): Rp100.000 x 20 hari = Rp2.000.000".
- Tambah komentar di gaji.ts bahwa gaji_pokok dipakai ganda (gaji bulanan dan
  tarif harian). Catat juga di docs/CODE-MAP.md.
- Payroll final tetap tidak bisa diubah.

Aturan kerja:
- Sebelum mengubah berkas, sebut dampaknya dalam 2 kalimat.
- Kalau migrasi gagal, JANGAN naikkan VERSI_SKEMA dan jangan lanjut. Berhenti
  dan lapor.
- Suite penuh satu kali saja di akhir sesi.
- Jangan npm install. Jangan ubah node_modules. Jangan hapus atau longgarkan
  uji lama supaya hijau.
- Akhiri dengan jumlah cek suite apa adanya (baseline 1788).
```

---

#### Sesi 4 — Paket C: `P14` + `P2` (±4 jam, nol migrasi)

```
Baca pembahasan1.md bagian 9 (P14 pola sebulan dan salin bulan lalu),
14.7 (Paket C), dan 14.10 saja, dan AGENTS.md.

Kerjakan Paket C: P14 (absensi massal) dan P2 (upah per jam).

Berkas yang boleh dibuka:
- src/buku/gaji.ts — fokus catatAbsensi.
- src/tools/gaji.ts — bentuk input tool catat_absensi dan picklist tipe.
- src/agents/instruksi-buku.ts — cara model mengisi absensi massal.
- test/stub-gaji.mjs + satu berkas uji baru + jalankan-semua-uji.cmd.

Jangan ubah db.ts. Jangan menambah kolom.

Isi P14 — tiga cara masuk, semuanya dalam satu tool:
a) Banyak karyawan dalam satu panggilan.
b) Pola sebulan, misalnya Senin sampai Sabtu hadir, Minggu libur.
c) Salin bulan lalu.

Tiga pagar wajib untuk P14:
- Pratinjau SEBELUM menyimpan. Tampilkan "akan tercatat 31 hari: 26 hadir,
  4 libur, 1 cuti. Lanjut?" dan baru simpan setelah user setuju.
- JANGAN menimpa tanggal yang sudah punya catatan. Lewati dan sebutkan mana
  yang dilewati.
- Kalau menyalin bulan lalu, sebut sumbernya secara eksplisit.

Isi P2:
- Hitung jam kerja dari absensi.jam_masuk dan jam_keluar saat menghitung.
  Jangan menyimpan kolom menit baru.
- Tambah 'per_jam' ke picklist tipe.
- per_jam = total jam x gaji_pokok (gaji_pokok sebagai tarif per jam).

Uji yang wajib ada:
- Uji model nyata: kirim kalimat "hari ini semua hadir" ke stub model dan
  pastikan benar-benar terurai menjadi beberapa baris absensi, bukan satu.
- Uji bahwa pola sebulan menampilkan pratinjau dan tidak menyimpan sebelum
  disetujui.
- Uji bahwa salin bulan lalu tidak menimpa tanggal yang sudah ada.

Aturan kerja:
- Sebelum mengubah berkas, sebut dampaknya dalam 2 kalimat.
- Setiap selesai satu item: cmd /c sync.cmd, lalu npx vite build, lalu uji
  item itu saja.
- Suite penuh satu kali saja di akhir sesi.
- Jangan npm install. Jangan ubah node_modules.
- Jangan menambah bot logic (parsing kata kunci atau template balasan).
  Keputusan tetap di model.
- Akhiri dengan jumlah cek suite apa adanya (baseline 1788).
```

---

#### Sesi 5 — bonus: rekap gaji terjadwal (0,5 jam)

Hanya setelah `E1` lulus uji.

```
Baca pembahasan1.md bagian 14.4 dan 14.4b saja, dan AGENTS.md.

Tambahkan jenis jadwal rekap_gaji_bulanan ke REGISTRY di src/buku/jadwal.ts,
tanggal 1 jam 09:00. Job mengirim rekap gaji bulan sebelumnya sebagai XLSX
kalau payroll bulan itu sudah final. Kalau belum final, tidak mengirim apa pun.

Berkas: src/buku/jadwal.ts saja, plus satu uji. Jangan ubah db.ts.
Ikuti pola rekap_harian yang sudah ada: entri REGISTRY, satu handler, satu
cabang di jalankanSatu. Job hanya membaca dan mengirim berkas, tidak pernah
memfinalkan gaji.

Setelah selesai: cmd /c sync.cmd, npx vite build, lalu suite penuh sekali.
Akhiri dengan jumlah cek suite apa adanya (baseline 1788).
```

---

### 14.13 Kalau satu sesi gagal di tengah jalan

Yang harus dilakukan, dalam urutan ini:

1. **Jangan** `pack.cmd`. Jangan build ulang untuk deploy.
2. `git -C flue status` dan `git -C flue diff` — lihat apa yang setengah jadi.
3. Kalau perubahan menyentuh migrasi dan `VERSI_SKEMA` sudah naik tapi tidak yakin benar:
   **kembalikan `VERSI_SKEMA` dulu**, jangan biarkan database naik versi dengan migrasi ragu.
4. `git -C flue stash` atau buang perubahan yang belum jelas, lalu ulangi paket itu di sesi
   baru dengan prompt yang sama.
5. Tulis apa yang terjadi ke `HANDOFF.md` supaya sesi berikutnya tidak mengulang kesalahan.

**Aturan yang paling penting:** satu paket yang **selesai dan teruji** lebih berharga daripada
dua paket yang setengah jadi. Jangan pernah menumpuk dua paket dalam satu build.

---

## 15. Toping terakhir — saldo minus, pesan suara, dan gaya bicara

Tiga permintaan Anda, plus beberapa usulan saya. Semua diperiksa di kode, bukan ditebak.
Ringkasnya: **ketiganya bisa, tidak ada yang butuh migrasi database, dan totalnya ±5 jam.**

| Kode | Isi | Jam | Skema? |
|---|---|---|---|
| `M1` | Laporan menjelaskan **kenapa** saldo minus | 1,0 | Tidak |
| `M2` | Peringatan sekali saat pengeluaran dicatat tanpa saldo awal | 0,5 | Tidak |
| `S1` | Pesan suara WhatsApp → teks (Groq STT) | 2,0 | Tidak |
| `G1` | Nada bicara lebih hidup + `CUSTOM_TEMPERATURE` | 1,0 | Tidak |
| `G2` | Pagar `penerima` jadwal (dari sesi sebelumnya) | 0,5 | Tidak |

---

### 15.1 Saldo minus — apa yang sebenarnya terjadi

Saya cek `catat_transaksi`, `catat_penjualan`, dan `catat_faktur`. Gerbang `saldo_minus`
**sudah ada dan sudah bekerja**: transaksi yang membuat kas minus **ditolak dulu**, dan model
diminta bertanya. Jadi user tidak bisa diam-diam jatuh ke minus — dia harus menyetujui dulu.

Artinya yang Anda lihat saat uji kemungkinan salah satu dari tiga ini:

| Kemungkinan | Tanda |
|---|---|
| User menyetujui "izinkan saldo_minus" | transaksi tercatat, saldo jadi minus |
| Saldo awal belum pernah dicatat, lalu pengeluaran dicatat | `status_setup` bilang "saldo awal belum" |
| Pembelian **kredit** dicatat sebagai pengeluaran kas | seharusnya `catat_faktur`, bukan `catat_transaksi` |

**Masalah sesungguhnya bukan angkanya, tapi penjelasannya.** Laporan sekarang hanya menulis
`Sisa kas: -Rp50.000`. Tidak ada satu kalimat pun yang memberi tahu *mengapa*. Itu yang membuat
orang panik.

#### `M1` — laporan menjelaskan minus (1 jam, tanpa migrasi)

Satu fungsi kecil di `src/buku/format.ts` (atau `laporan.ts`), misalnya
`catatanSaldoMinus(total)`, yang mengembalikan satu kalimat **hanya kalau total < 0**:

> Saldo kas minus Rp50.000. Artinya pengeluaran yang tercatat lebih besar daripada uang masuk
> yang tercatat — bukan berarti uang Anda benar-benar habis. Biasanya karena saldo awal belum
> dicatat, atau pembelian kredit dicatat sebagai pengeluaran tunai.

Dipasang di tiga tempat yang memakai angka saldo:
`saldoKas` (`laporan.ts:103`), `rekapHarian` (baris 228), dan `rekapPeriode`. Ketiganya
mengembalikan `teks`, jadi satu fungsi dipakai ulang.

**Dashboard PNG terpisah.** `ekspor/dashboard.ts` memakai `saldoKas()` hanya untuk angkanya
(baris 66), lalu menggambar sendiri. Kalau mau kalimat minus ikut terlihat di gambar, tambah
satu baris di sana — **jangan** dimasukkan ke `saldoKas` sebagai field baru yang dipakai
gambar, karena gambar tidak bisa menampilkan paragraf panjang. Cukup label pendek:
"Kas minus — cek saldo awal" di bawah kartu Kas.

**Kenapa di lapisan laporan, bukan di tool:** semua tool (`saldo_kas`, `rekap_harian`,
`rekap_periode`, ekspor) memakai fungsi yang sama. Satu perubahan menutup semuanya.

#### `M2` — peringatan sekali, saat akar masalahnya muncul (0,5 jam)

Kalau user mencatat pengeluaran **sebelum** saldo awal pernah dicatat, tambahkan satu field
`saran` di hasil tool:

> Belum ada saldo awal yang dicatat. Kalau uang di kas memang ada sejak awal, catat dulu saldo
> awalnya supaya laporan tidak terlihat minus.

Pengecekannya murah: `SELECT nomor FROM jurnal WHERE usaha_id = ? AND kunci_unik = 'saldo_awal'`
— query yang sudah dipakai `saldoAwal` (`administrasi.ts:52`) dan `statusSetup`
(`pengguna.ts:254`). Tampil **sekali**, bukan setiap transaksi.

#### Yang **tidak** saya usulkan

**Membuat kas minus jadi mustahil.** Itu salah. Ada usaha yang memang menalangi dulu dari uang
pribadi; memblokir total akan membuat mereka tidak bisa mencatat kenyataan. Yang benar:
boleh minus, tapi **dijelaskan**.

---

### 15.2 Pesan suara (VN) — bisa, dan tidak butuh dependency baru

**Kondisi sekarang:** VN **dibuang diam-diam.** Di `whatsapp.ts:336` VN dikenali sebagai
"pesan suara", tapi isinya kosong, lalu baris 735 membuang pesan yang tidak punya teks:

```ts
if (!isiPesan && lampiran.length === 0) return;
```

Jadi user kirim VN, bot diam. Bukan salah model — transportnya memang berhenti di situ.

**Rencananya:**

1. Modul baru `src/channels/suara.ts`, satu fungsi `transkripSuara(buffer, mime)`.
2. Di `whatsapp.ts`, sebelum baris 735: kalau `isi.audioMessage` ada, unduh
   (`downloadMediaMessage`, pola yang sama dengan gambar di baris 464), kirim ke Groq, lalu
   tempel hasilnya ke body: `(pesan suara: "hari ini semua karyawan hadir")`.
3. Model menerima teks biasa — **tidak ada perubahan di agent, tool, atau instruksi.**

**Cara memanggil Groq tanpa dependency baru:** Node 22 sudah punya `FormData`, `Blob`, dan
`fetch`. Cukup `POST` ke endpoint transkripsi Groq dengan `file` + `model`. Tidak perlu
`npm install`. Ini penting karena `node_modules` Anda 219 MB dan kuota mahal.

**Env baru:**

| Env | Isi |
|---|---|
| `STT_ENABLED` | `true` untuk menyalakan. Default `false` supaya perilaku lama tidak berubah |
| `GROQ_API_KEY` | kunci dari console Groq |
| `STT_MODEL` | nama model persis dari console Groq (jangan ditebak; salin dari sana) |
| `STT_MAKS_MB` | batas ukuran, default 16 |

**Batas yang harus dipegang:**

- Batas waktu 45 detik (sama dengan `BATAS_WAKTU_MS` di `tools/http.ts`). Kalau Groq lambat,
  jangan menggantung percakapan.
- Kalau transkripsi gagal, **jangan diam**. Balas: "Suaranya belum bisa saya dengar. Coba kirim
  ulang atau ketik saja." Ini yang membedakan "fitur belum ada" dari "fitur rusak".
- Format VN WhatsApp adalah `audio/ogg` (opus). Groq menerima ogg — tapi **verifikasi sekali**
  dengan VN sungguhan sebelum dijanjikan ke klien.
- Kalau `STT_ENABLED` mati dan user kirim VN, balas satu kalimat yang sama. Lebih baik daripada
  diam.

**Biaya:** Groq punya kuota gratis yang cukup untuk uji. Untuk pemakaian produksi, hitung dulu
berapa VN per hari. Kalau klien mengirim 100 VN/hari, itu tetap murah, tapi bukan nol.

**Risiko yang jujur:** akurasi STT turun kalau ada dialek kuat, banyak angka, atau nama orang.
Untuk "hari ini semua hadir" aman. Untuk "catat pengeluaran empat ratus lima puluh ribu" —
angka bisa salah dengar. Karena itu **jangan pernah** memakai transkrip untuk mencatat nominal
tanpa konfirmasi. Model sudah punya aturan konfirmasi; pastikan tetap berlaku.

---

### 15.3 Kenapa terasa seperti robot

Saya hitung isi `instruksi-buku.ts`: **81 kali "jangan"**, **11 kali "wajib/harus"**. Rasio
7:1. Instruksi yang isinya hampir semua larangan menghasilkan model yang defensif: jawaban
pendek, tanpa warna, tanpa emoji. Emoji sebenarnya **sudah diizinkan** (baris 15 dan 68), tapi
tenggelam di antara 81 larangan.

Tiga penyebab, dan tiga perbaikannya:

#### `G1a` — temperatur (0,3 jam)

`provider.ts` sekarang tidak mengisi `samplingParams` sama sekali, jadi model memakai bawaan
penyedia (biasanya 0,7–1,0, tapi tidak dijamin). Endpoint bisa berbeda-beda.

Perbaikannya satu blok di definisi model (`provider.ts`), memakai field `samplingParams` yang
memang ada di tipe `Model` pi-ai:

```ts
samplingParams: { temperature: Number(process.env.CUSTOM_TEMPERATURE ?? 0.9) },
```

Dampaknya nyata dan murah: kalimat lebih bervariasi, tidak mengulang pola yang sama. Kalau
terlalu liar, tinggal turunkan ke 0,7 lewat env tanpa menyentuh kode.

#### `G1b` — contoh, bukan hanya larangan (0,5 jam)

Ganti sebagian larangan dengan **contoh konkret**. Ini yang paling berpengaruh, dan tidak
menambah token banyak:

```
Contoh nada yang saya mau (bukan untuk disalin, tapi untuk dirasakan):
- "Sudah tercatat ya. Kas sekarang Rp1.250.000 🙂"
- "Hmm, ini bikin kas minus Rp50.000. Biasanya karena saldo awal belum dicatat — mau saya bantu catat?"
- "Rekap hari ini: masuk Rp300.000, keluar Rp120.000. Sisa Rp180.000 👍"
```

Bedanya: model meniru **pola**, bukan mematuhi daftar. Emoji jadi wajar, bukan dipaksa.

Yang **tetap** dilarang: emoji di angka, nama berkas, atau saat menyampaikan galat serius. Itu
jangan dilonggarkan — salah satu-satunya aturan gaya yang benar-benar perlu keras.

#### `G1c` — daftar emoji yang boleh (0,2 jam)

Bukan wajib, tapi murah dan mencegah emoji aneh (💀, 🔥, 🤖) muncul di laporan keuangan. Cukup
sebut 6–8 emoji yang cocok: 🙂 👍 ✅ 📝 💰 ⚠️ 🙏.

**Batasnya:** jangan sampai jadi spam emoji. Satu per paragraf tetap berlaku. Untuk aplikasi
pembukuan, "hangat tapi tidak lebay" adalah target yang benar.

---

### 15.4 Usulan saya sendiri

Kalau ini memang planning terakhir, tiga hal ini yang saya nilai paling layak, berurutan:

| Prioritas | Item | Alasan |
|---|---|---|
| 1 | `M1` + `M2` + `R1`/`R2`/`R3` (saldo minus) | Ini yang benar-benar membuat user panik — dan `R1` satu-satunya jalan keluarnya. Bukan bug, tapi **pengalaman**. |
| 2 | `G1` (gaya bicara) | Murah, dan menyentuh **setiap** balasan. Efeknya terasa paling luas per jam kerja. |
| 3 | `S1` (pesan suara) | Fitur baru yang paling sering diminta orang WhatsApp. Tapi juga yang paling banyak titik gagalnya. |

Dan dua hal kecil yang **sudah** tertunda dari sesi sebelumnya, sebaiknya digabung ke sini
karena sama-sama murah:

- **`G2` — pagar `penerima` jadwal.** `jadwalkan_laporan` sekarang menerima nomor apa saja di
  kolom `penerima`. Artinya rekap keuangan bisa dikirim ke nomor karyawan. Untuk
  `pengingat_absensi`, pesannya bahkan menyebut nama karyawan lain yang belum absen. Tutup
  dengan: penerima wajib pemilik/admin, kecuali `jenis` = `rekap_harian` dan pemilik memang
  menyebut nomor admin lain.
- **Kalimat "nanti saya kabari karyawannya".** Tambah satu baris di instruksi: bot **tidak
  pernah** memulai chat ke karyawan. Yang ada hanya `kirim_slip`, dan itu pun atas perintah
  pemilik.

**Yang saya sarankan ditunda lagi:** rekap absensi tersendiri (kalender siapa masuk hari apa).
Bukan karena sulit, tapi karena angka absensi sudah muncul sebagai kolom di rekap gaji. Kalau
klien benar-benar menagih, baru dibuat — satu builder dokumen, ±1,5 jam, pola yang sama dengan
`E1`.

---

### 15.5 Urutan pengerjaan

Dua sesi, masing-masing pendek. Tidak ada yang menyentuh `db.ts`.

#### Sesi 1 — "Jangan panik" (±2 jam)

`M1` + `M2` + `G2` + satu baris instruksi soal karyawan.

Berkas: `src/buku/format.ts` atau `laporan.ts` (fungsi catatan minus), `src/tools/buku.ts`
(field `saran` di `catat_transaksi`/`catat_penjualan`), `src/tools/buku-admin.ts` (pagar
`penerima` di `jadwalkan_laporan` baris 672), `src/agents/instruksi-buku.ts` (2 baris), dan uji
baru.

Uji wajib: saldo minus → teks laporan memuat kalimat penjelasan; saldo normal → **tidak** ada
kalimat itu; pengeluaran tanpa saldo awal → field `saran` muncul **sekali**; jadwal dengan
penerima karyawan → ditolak.

#### Sesi 2 — "Suara dan gaya" (±3 jam)

`S1` + `G1a` + `G1b` + `G1c`.

Berkas: `src/channels/suara.ts` (**baru**), `src/channels/whatsapp.ts` (satu cabang sebelum
baris 735), `src/provider.ts` (satu baris `samplingParams`), `src/agents/instruksi-buku.ts`
(blok contoh nada), `.env.example` (4 env baru), dan uji baru.

Uji wajib: VN tanpa `STT_ENABLED` → balasan sopan, bukan diam; transkripsi gagal → balasan
sopan; `CUSTOM_TEMPERATURE` terbaca; instruksi masih memuat larangan emoji di angka.

⚠️ **Sebelum sesi 2:** pastikan `GROQ_API_KEY` sudah ada dan **nama model STT disalin dari
console Groq**, bukan ditebak. Kalau belum ada kuncinya, kerjakan `G1` dulu dan tunda `S1`.

---

### 15.6 Prompt siap tempel

#### Sesi 1 — saldo minus + pagar jadwal

```
Baca pembahasan1.md bagian 15.1, 15.4, dan 15.5 saja, dan AGENTS.md.

Kerjakan M1, M2, G2, dan satu baris instruksi soal karyawan.

Berkas yang boleh dibuka:
- src/buku/format.ts dan src/buku/laporan.ts (fungsi catatanSaldoMinus)
- src/tools/buku.ts (field saran di catat_transaksi dan catat_penjualan)
- src/tools/buku-admin.ts (pagar penerima di jadwalkan_laporan, baris 672)
- src/agents/instruksi-buku.ts (2 baris)
- test/uji-saldo-minus.mjs (BARU) + test/jalankan-semua-uji.cmd

Jangan ubah db.ts. Jangan menambah kolom. Jangan menambah tool baru.

M1: satu fungsi yang mengembalikan kalimat penjelasan HANYA kalau total kas < 0.
Kalimatnya menjelaskan bahwa minus berarti pengeluaran tercatat lebih besar daripada
uang masuk yang tercatat, bukan uangnya habis. Pasang di saldoKas, rekapHarian, dan
rekapPeriode. Di ekspor/dashboard.ts cukup label pendek di kartu Kas, bukan paragraf.

M2: kalau pengeluaran dicatat sementara belum ada jurnal saldo_awal, tambahkan field
saran di hasil tool. Cek lewat kunci_unik = 'saldo_awal'. Tampil sekali, bukan tiap
transaksi.

G2: di jadwalkan_laporan, tolak penerima yang bukan pemilik/admin, KECUALI jenis
rekap_harian. Pengingat absensi dan pengingat gaji tidak boleh dikirim ke nomor
karyawan karena isinya menyebut nama karyawan lain.

Instruksi: tambah satu baris bahwa bot tidak pernah memulai chat ke karyawan.

Uji: minus -> ada kalimat; normal -> tidak ada; tanpa saldo awal -> saran muncul;
penerima karyawan -> ditolak.

Aturan kerja: sync.cmd, npx vite build, uji item, suite penuh sekali di akhir.
Jangan npm install. Jangan ubah node_modules. Akhiri dengan jumlah cek apa adanya.
```

#### Sesi 2 — pesan suara + gaya bicara

```
Baca pembahasan1.md bagian 15.2, 15.3, dan 15.5 saja, dan AGENTS.md.

Kerjakan S1, G1a, G1b, G1c.

Berkas yang boleh dibuka:
- src/channels/suara.ts (BARU)
- src/channels/whatsapp.ts (cabang audioMessage sebelum baris 735)
- src/provider.ts (samplingParams)
- src/agents/instruksi-buku.ts (blok contoh nada + daftar emoji)
- .env.example (STT_ENABLED, GROQ_API_KEY, STT_MODEL, STT_MAKS_MB, CUSTOM_TEMPERATURE)
- test/uji-suara.mjs (BARU) + test/jalankan-semua-uji.cmd

Jangan npm install. Pakai fetch + FormData + Blob bawaan Node 22.
Jangan ubah db.ts.

S1: unduh audioMessage, kirim ke Groq, tempel hasilnya ke body sebagai
(pesan suara: "..."). Kalau STT_ENABLED mati atau gagal, balas satu kalimat sopan;
JANGAN diam. Batas waktu 45 detik, batas ukuran dari STT_MAKS_MB.
Nama model disalin dari console Groq; jangan mengarang nama model.

G1a: samplingParams { temperature } dari CUSTOM_TEMPERATURE, default 0.9.
G1b: ganti sebagian larangan dengan 3 contoh nada di instruksi.
G1c: sebut 6-8 emoji yang boleh. Larangan emoji di angka dan galat tetap ada.

Uji: VN tanpa STT_ENABLED -> balasan sopan; gagal transkripsi -> balasan sopan;
temperature terbaca.

Aturan kerja: sync.cmd, npx vite build, uji item, suite penuh sekali di akhir.
Jangan ubah node_modules. Akhiri dengan jumlah cek apa adanya.
```

---

## 16. User yang terlanjur jauh — "kok saldonya ngawur, tapi saya lupa masa itu"

Ini pertanyaan yang paling penting dari semuanya, dan jawabannya bukan "cari data lama".
Jawabannya: **jangan merekonstruksi masa lalu, betulkan hari ini.**

### 16.1 Kenapa pertanyaan ini wajar muncul

Bayangkan pemilik warung. Sudah tiga bulan mencatat di bot: "beli gula 50rb", "jual 300rb",
"bayar listrik 120rb". Tapi dia **tidak pernah** mencatat saldo awal, karena dulu dia tidak
tahu itu perlu.

Sekarang dia minta rekap, dan yang muncul `Sisa kas: -Rp1.240.000`. Dia panik. Lalu dia sadar
masalahnya, dan berpikir: *"Berarti saya harus ingat tanggal 1 September uang saya berapa."*

Dia **tidak akan ingat**. Tidak ada manusia yang ingat. Dan kalau dia menebak, angkanya jadi
karangan — lebih buruk daripada minus, karena terlihat benar padahal salah.

**Yang sebenarnya dia butuhkan bukan ingatan, tapi hitungan hari ini.** Uang di kas dan di
rekening **sekarang** bisa dia hitung dalam 5 menit. Itu fakta. Itu titik jangkar yang benar.

### 16.2 Prinsipnya: rekonsiliasi, bukan rekonstruksi

Akuntansi punya nama untuk ini: **stock opname / rekonsiliasi kas**. Bukan hal baru, bukan
trik. Setiap toko melakukannya: hitung uang fisik, bandingkan dengan catatan, selisihnya
dicatat dengan alasan.

Bedanya dengan yang sekarang ada di bot:

| Sekarang | Yang dibutuhkan |
|---|---|
| `saldo_awal` hanya **sekali**, di tanggal lampau | penyesuaian **kapan saja**, di tanggal hari ini |
| Kalau sudah ada, ditolak (`sudah_ada`) | boleh berulang, karena hitungan fisik boleh berulang |
| Model tidak boleh menghitung saldo sendiri | tool yang menghitung selisihnya |

Jadi user **tidak perlu ingat "masa itu"**. Dia cukup bilang:

> "Uang di kas sekarang sebenarnya 2 juta, tapi catatanmu bilang 500 ribu."

Bot menghitung selisihnya (Rp1.500.000) dan mencatat satu jurnal penyesuaian bertanggal
**hari ini**. Laporan bulan-bulan lalu tetap seperti adanya — memang tidak bisa diperbaiki tanpa
data — tapi **mulai hari ini angkanya benar**, dan itu yang dipakai orang untuk mengambil
keputusan.

### 16.3 `R1` — tool `sesuaikan_saldo` (±1,5 jam, tanpa migrasi)

Satu tool baru di `src/tools/buku-admin.ts`, inti fungsinya di `src/buku/administrasi.ts`.
Hanya pemilik (sama seperti `saldo_awal`), karena menyentuh Modal.

**Masukan:**

| Field | Isi |
|---|---|
| `akun_kas` | "Kas" atau "BCA". Kosong = kas default |
| `jumlah_sebenarnya` | angka hasil hitung fisik hari ini |
| `sebab` | `modal` \| `pendapatan` \| `beban` \| `prive` |
| `tanggal` | default hari ini |
| `catatan` | opsional, masuk keterangan jurnal |

**Cara kerjanya:**

1. Baca saldo akun itu sampai tanggal yang diminta (`saldoAkun` di `laporan.ts:29`).
2. `selisih = jumlah_sebenarnya - saldo_catatan`. Kalau nol → tolak, tidak ada yang perlu
   disesuaikan.
3. Tulis **satu** jurnal `jenis: 'umum'` (jenis ini sudah ada di `JenisJurnal`, tidak perlu
   skema baru), lewat `postingJurnal` yang sudah menangani kunci unik dan
   `pastikanPeriodeTerbuka`.

**Arah jurnalnya ditentukan oleh `sebab`, bukan ditebak:**

| Selisih | `sebab` | Jurnal | Artinya |
|---|---|---|---|
| + | `modal` | Kas **D** / Modal **K** (3101) | uang pribadi yang dulu dipakai, belum tercatat |
| + | `pendapatan` | Kas **D** / Pendapatan Lain-lain **K** (4103) | penjualan yang belum tercatat |
| − | `beban` | Beban Lain-lain **D** (6199) / Kas **K** | pengeluaran yang belum tercatat |
| − | `prive` | Prive **D** (3102) / Kas **K** | uang diambil pemilik |

Semua akun itu **sudah ada** di COA seed (`akun.ts:65-110`). Tidak perlu akun baru, tidak perlu
migrasi, tidak perlu `npm install`.

**Kenapa `sebab` penting, bukan asal satu akun:** kalau semua selisih dilempar ke Modal, laba
rugi jadi bohong — penjualan yang belum tercatat tidak akan pernah muncul sebagai pendapatan.
Kalau semua dilempar ke Pendapatan, laba jadi kelihatan lebih besar dari kenyataan. Empat pilihan
itu menutup empat sebab yang benar-benar terjadi di warung.

**Keluarannya** menyebut apa adanya: saldo catatan, saldo sebenarnya, selisih, nomor jurnal,
dan satu kalimat "laporan bulan-bulan sebelumnya tidak berubah".

### 16.4 `R2` — `periksa_buku` menunjukkan jalan keluarnya (±0,3 jam)

Sekarang `periksa_buku` (`administrasi.ts:264`) menemukan `saldo_negatif`, tapi berhenti di situ:
"Saldo kas/bank minus". User tidak tahu harus apa.

Tambahkan satu field `saran` per temuan. Untuk `saldo_negatif`:

> Hitung uang di kas dan rekening hari ini, lalu samakan dengan `sesuaikan_saldo`. Tidak perlu
> ingat saldo di masa lalu — cukup angka hari ini.

Ini yang mengubah temuan jadi tindakan. Tanpa ini, `R1` tidak akan pernah ditemukan user.

### 16.5 `R3` — cara model bertanya (±0,3 jam, hanya instruksi)

Tiga baris di `src/agents/instruksi-buku.ts`:

- Kalau saldo terlihat aneh, **jangan** tanya "berapa saldo kas tanggal 1 September". Tanya
  **"sekarang uang di kas dan rekening ada berapa?"** — itu yang bisa dijawab orang.
- Jangan menyuruh user mengingat masa lalu, dan jangan menebak angka untuknya.
- Sebutkan bahwa penyesuaian hanya memperbaiki hitungan **mulai hari ini**; laporan lama tidak
  berubah. Jangan menjanjikan laporan lama jadi benar.

### 16.6 Yang **tidak** saya usulkan, dan alasannya

| Usulan | Kenapa ditolak |
|---|---|
| Menghapus/menulis ulang jurnal lama | Merusak audit. Semua laporan yang pernah dikirim jadi tidak bisa dipertanggungjawabkan |
| Membolehkan `saldo_awal` kedua | Menulis di tanggal lampau → mengubah semua laporan historis sekaligus, tanpa jejak |
| Model menebak saldo awal dari pola transaksi | Itu karangan. Angka salah yang terlihat rapi lebih berbahaya daripada minus yang jujur |
| Mewajibkan saldo awal sebelum boleh mencatat | Warung akan berhenti memakai bot di menit pertama |

### 16.7 Kasus paling parah: catatan sudah kacau total

Kalau selisihnya besar dan user sudah tidak percaya catatan lama sama sekali, jawabannya bukan
tool baru — cukup **dua tool yang sudah ada**:

1. `sesuaikan_saldo` hari ini ke angka yang benar.
2. `tutup_buku` untuk bulan-bulan sebelumnya, supaya tidak ada yang mengubahnya lagi.

Hasilnya: buku lama tetap ada sebagai arsip (jujur bahwa isinya tidak lengkap), dan mulai hari
ini buku baru bersih. Ini yang dilakukan akuntan sungguhan. Tidak perlu kode tambahan — cukup
disebut di instruksi supaya model tahu urutannya.

### 16.8 Hubungannya dengan bagian 15

Ketiganya satu paket, dan urutannya masuk akal:

| Kode | Peran |
|---|---|
| `M1` | laporan **menjelaskan** kenapa minus |
| `M2` | **mengingatkan** saat akar masalahnya muncul (saldo awal belum ada) |
| `R1`/`R2`/`R3` | **jalan keluarnya** saat user sudah terlanjur jauh |

Tanpa `R1`, `M1` dan `M2` hanya membuat user paham masalahnya tanpa bisa berbuat apa-apa. Itu
lebih menyakitkan daripada tidak tahu.

### 16.9 Prompt siap tempel

```
Baca pembahasan1.md bagian 16 dan AGENTS.md.

Kerjakan R1, R2, R3.

Berkas yang boleh dibuka:
- src/buku/administrasi.ts (fungsi sesuaikanSaldo)
- src/tools/buku-admin.ts (tool sesuaikan_saldo, dan field saran di periksa_buku)
- src/agents/instruksi-buku.ts (3 baris di R3)
- test/uji-sesuaikan-saldo.mjs (BARU) + test/jalankan-semua-uji.cmd

Jangan ubah db.ts. Jangan menambah akun, kolom, atau migrasi. Jangan menambah tool selain
sesuaikan_saldo.

R1: tool sesuaikan_saldo, hanya pemilik. Input: akun_kas, jumlah_sebenarnya, sebab
(modal|pendapatan|beban|prive), tanggal, catatan. Hitung selisih dari saldoAkun sampai
tanggal itu, tolak kalau nol, lalu tulis SATU jurnal jenis 'umum' lewat postingJurnal.
Arah baris mengikuti tabel di 16.3:
  selisih + dan sebab modal      -> Kas D / Modal K
  selisih + dan sebab pendapatan -> Kas D / Pendapatan Lain-lain K
  selisih - dan sebab beban      -> Beban Lain-lain D / Kas K
  selisih - dan sebab prive      -> Prive D / Kas K
Tolak kombinasi arah dan sebab yang tidak masuk akal. Sebut di teks keluaran bahwa laporan
bulan sebelumnya tidak berubah.

R2: temuan saldo_negatif di periksa_buku dapat field saran yang mengarahkan ke sesuaikan_saldo
dan menyarankan menghitung uang hari ini, bukan mengingat masa lalu.

R3: tiga baris instruksi: jangan tanya saldo tanggal lampau; tanya uang hari ini; jangan
menjanjikan laporan lama berubah.

Uji: selisih positif sebab modal -> Kas bertambah, Modal bertambah; selisih negatif sebab
beban -> Kas berkurang, Beban bertambah; selisih nol -> ditolak; periode tertutup -> ditolak;
bukan pemilik -> ditolak; neraca tetap balance setelah penyesuaian.

Aturan kerja: sync.cmd, npx vite build, uji item, suite penuh sekali di akhir.
Jangan npm install. Jangan ubah node_modules. Akhiri dengan jumlah cek apa adanya.
```

**Total: ±2 jam, satu sesi, tanpa migrasi database.** Bisa digabung ke Sesi 1 bagian 15
(sekaligus dengan `M1`, `M2`, `G2`) kalau mau satu build saja — totalnya jadi ±4 jam.

---

## 17. Prompt gabungan — satu blok, tiga tahap

Semua usulan dari bagian 15 dan 16 kalau dikerjakan sekaligus: **±7 jam**. Itu terlalu panjang
untuk satu build yang aman. Satu build gagal di tengah = `dist/` setengah jadi + `src/` setengah
jadi, dan `pack.cmd` tidak boleh dipakai (bagian 14.13).

Jadi prompt di bawah **satu blok**, tapi di dalamnya ada tiga tahap dengan aturan berhenti.
Sesi boleh mengerjakan ketiganya kalau lancar. Kalau tahap 1 saja sudah makan waktu lama atau
ada uji yang gagal, **berhenti setelah tahap 1** dan laporkan. Itu bukan kegagalan — itu cara
benar.

| Tahap | Isi | Jam | Risiko |
|---|---|---|---|
| 1 | `M1` `M2` `R1` `R2` `R3` `G2` + 3 baris instruksi | ±4 | rendah, tanpa migrasi |
| 2 | `G1a` `G1b` `G1c` (gaya bicara) | ±1 | sangat rendah |
| 3 | `S1` (pesan suara Groq) | ±2 | **paling tinggi** — butuh kunci & nama model |

Tahap 3 paling akhir justru karena itu: kalau gagal, tahap 1 dan 2 sudah aman dan bisa
di-deploy.

### 17.1 Prompt — salin seluruh blok ini

```
Baca pembahasan1.md bagian 15, 16, dan 17, lalu AGENTS.md dan docs/RULES.md.

Kerjakan tiga tahap berurutan. Setelah SETIAP tahap: sync.cmd, npx vite build, jalankan
uji tahap itu, lalu suite penuh sekali. Kalau suite gagal, perbaiki dulu sebelum lanjut
ke tahap berikutnya. Jangan menumpuk dua tahap dalam satu build yang belum lulus uji.

Berkas yang boleh dibuka dan diubah (jangan menyentuh yang lain):
- src/buku/format.ts            (fungsi catatanSaldoMinus)
- src/buku/laporan.ts           (pasang catatan di saldoKas, rekapHarian, rekapPeriode)
- src/buku/administrasi.ts      (fungsi sesuaikanSaldo + saran di periksaBuku)
- src/tools/buku.ts             (field saran di catat_transaksi & catat_penjualan)
- src/tools/buku-admin.ts       (tool sesuaikan_saldo, pagar penerima jadwalkan_laporan,
                                 field saran di periksa_buku)
- src/agents/instruksi-buku.ts  (baris R3 + blok contoh nada + daftar emoji)
- src/provider.ts               (samplingParams temperature)
- src/channels/suara.ts         (BARU, tahap 3)
- src/channels/whatsapp.ts      (satu cabang audioMessage, tahap 3)
- .env.example                  (env baru)
- test/uji-saldo-minus.mjs      (BARU)
- test/uji-sesuaikan-saldo.mjs  (BARU)
- test/uji-suara.mjs            (BARU, tahap 3)
- test/jalankan-semua-uji.cmd   (daftarkan uji baru)

JANGAN: ubah db.ts, menambah kolom, menambah migrasi, menambah akun COA, npm install,
mengubah node_modules, atau membuat tool selain sesuaikan_saldo.

=========================================================================
TAHAP 1 — "jangan panik" (±4 jam, tanpa migrasi)
=========================================================================

M1. Satu fungsi catatanSaldoMinus(total) yang mengembalikan kalimat penjelasan HANYA
kalau total < 0. Isinya: minus berarti pengeluaran yang TERCATAT lebih besar daripada
uang masuk yang TERCATAT, bukan berarti uangnya habis; biasanya karena saldo awal belum
dicatat atau pembelian kredit dicatat sebagai pengeluaran tunai. Pasang di saldoKas,
rekapHarian, dan rekapPeriode (gabungkan ke field teks yang sudah ada; jangan ubah tipe
kembalian yang sudah dipakai tool). Untuk ekspor/dashboard.ts cukup label pendek
"Kas minus - cek saldo awal" di kartu Kas, bukan paragraf.

M2. Kalau pengeluaran dicatat sementara belum ada jurnal saldo_awal, tambahkan field
saran di hasil catat_transaksi dan catat_penjualan. Cek lewat kunci_unik = 'saldo_awal'.
Tampil sekali, jangan diulang di setiap transaksi berikutnya.

R1. Tool baru sesuaikan_saldo, HANYA pemilik (konteksPemilik).
Input: akun_kas (opsional), jumlah_sebenarnya (wajib), sebab (modal|pendapatan|beban|
prive, wajib), tanggal (opsional, default hari ini), catatan (opsional).
Cara kerja:
  - baca saldo akun kas itu sampai tanggal yang diminta (saldoAkun di laporan.ts)
  - selisih = jumlah_sebenarnya - saldo_catatan; kalau 0 -> tolak, tidak ada yang
    perlu disesuaikan
  - tulis SATU jurnal jenis 'umum' lewat postingJurnal (kunci unik opsional, jangan
    pakai 'saldo_awal' karena kunci itu sekali pakai)
  - arah baris mengikuti sebab, BUKAN ditebak:
      selisih > 0 dan sebab modal      -> Kas D / Modal (3101) K
      selisih > 0 dan sebab pendapatan -> Kas D / Pendapatan Lain-lain (4103) K
      selisih < 0 dan sebab beban      -> Beban Lain-lain (6199) D / Kas K
      selisih < 0 dan sebab prive      -> Prive (3102) D / Kas K
  - kombinasi arah dan sebab yang tidak masuk akal (mis. selisih > 0 dengan sebab
    beban) harus DITOLAK dengan pesan jelas, bukan diam-diam dibalik
  - periode tertutup otomatis ditolak oleh postingJurnal; jangan menembusnya
Keluaran menyebut: saldo catatan, saldo sebenarnya, selisih, nomor jurnal, dan satu
kalimat bahwa laporan bulan-bulan sebelumnya TIDAK berubah.

R2. Temuan saldo_negatif di periksa_buku dapat field saran yang mengarahkan ke
sesuaikan_saldo dan menyarankan menghitung uang hari ini, bukan mengingat masa lalu.
Temuan lain boleh dapat saran kalau memang ada tindakan jelas; jangan mengarang.

R3. Tiga baris di instruksi-buku.ts:
  - Kalau saldo terlihat aneh, jangan tanya saldo tanggal lampau. Tanya berapa uang di
    kas dan rekening SEKARANG.
  - Jangan menyuruh user mengingat masa lalu dan jangan menebak angka untuknya.
  - Sebut bahwa penyesuaian hanya memperbaiki hitungan mulai hari ini; laporan lama
    tidak berubah. Jangan menjanjikan laporan lama jadi benar.

G2. Di jadwalkan_laporan, tolak penerima yang bukan pemilik/admin, KECUALI jenis
rekap_harian. Alasan: pengingat_absensi menyebut nama karyawan lain yang belum absen,
dan rekap gaji memuat gaji orang lain. Pesan penolakan menyebut bahwa data itu tidak
boleh dikirim ke nomor karyawan. Jangan menolak kalau penerima kosong (berarti pemilik).
Cek peran penerima lewat daftarPengguna(usaha_id) di src/buku/pengguna.ts (baris 138);
penerima yang belum terdaftar sama sekali juga ditolak, karena itu bukan pemilik/admin.

Instruksi tambahan (2 baris):
  - Bot tidak pernah memulai chat ke karyawan. Jangan bilang akan menghubungi atau
    mengabari karyawan. Satu-satunya kiriman ke karyawan adalah kirim_slip, dan itu
    pun atas perintah pemilik.
  - Kalau karyawan belum punya nomor atau belum terverifikasi, cukup sebut itu sebagai
    fakta. Jangan menawarkan "nanti saya kabari".

Uji tahap 1:
  test/uji-saldo-minus.mjs
    - total kas minus -> teks laporan memuat kalimat penjelasan
    - total kas normal -> kalimat itu TIDAK ada
    - pengeluaran tanpa saldo awal -> field saran muncul
    - pengeluaran kedua -> saran tidak diulang
  test/uji-sesuaikan-saldo.mjs
    - selisih positif sebab modal -> Kas bertambah, Modal bertambah, neraca balance
    - selisih negatif sebab beban -> Kas berkurang, Beban bertambah, neraca balance
    - selisih positif sebab pendapatan -> Pendapatan Lain-lain bertambah
    - selisih negatif sebab prive -> Prive bertambah
    - selisih nol -> ditolak
    - arah dan sebab tidak cocok -> ditolak
    - periode tertutup -> ditolak
    - peran admin -> ditolak
    - laporan bulan sebelumnya tidak berubah setelah penyesuaian
  uji jadwal: penerima karyawan untuk pengingat_absensi -> ditolak;
              penerima admin untuk rekap_harian -> diterima

=========================================================================
TAHAP 2 — "gaya bicara" (±1 jam)
=========================================================================

G1a. Di src/provider.ts, tambahkan samplingParams pada definisi model:
       samplingParams: { temperature: Number(process.env.CUSTOM_TEMPERATURE ?? 0.9) }
     Jangan mengubah field lain. Kalau CUSTOM_TEMPERATURE bukan angka, pakai 0.9.

G1b. Di instruksi-buku.ts, tambahkan blok "Contoh nada" berisi 3 contoh kalimat pendek
     (konfirmasi pencatatan, penjelasan saldo minus, ringkasan rekap). Tandai jelas
     bahwa itu contoh POLA, bukan untuk disalin. Tujuannya supaya emoji yang sudah
     diizinkan tidak tenggelam di antara larangan.

G1c. Sebut 6-8 emoji yang boleh dipakai: 🙂 👍 ✅ 📝 💰 ⚠️ 🙏.
     Larangan lama TETAP: emoji di angka, nama berkas, dan saat menyampaikan galat
     serius. Jangan melonggarkan tiga larangan itu.

Jangan menghapus aturan yang sudah ada. Tahap ini hanya menambah dan menyeimbangkan,
bukan menulis ulang instruksi.

Uji tahap 2:
  - CUSTOM_TEMPERATURE terbaca (0.9 default, nilai env dipakai)
  - instruksi masih memuat larangan emoji di angka dan galat serius
  - suite penuh tetap lulus

=========================================================================
TAHAP 3 — "pesan suara" (±2 jam) — OPSIONAL
=========================================================================

Prasyarat: GROQ_API_KEY ada di .env DAN nama model STT disalin dari console Groq.
Kalau salah satu belum ada, LEWATI tahap ini dan laporkan bahwa tahap 3 ditunda.
Jangan mengarang nama model.

S1. Modul baru src/channels/suara.ts dengan satu fungsi transkripSuara(buffer, mime).
    - pakai fetch + FormData + Blob bawaan Node 22; TIDAK perlu npm install
    - kirim ke endpoint transkripsi Groq, model dari STT_MODEL
    - batas waktu 45 detik, batas ukuran dari STT_MAKS_MB (default 16)
    - kembalikan { ok, teks?, alasan? }; jangan melempar ke pemanggil

Di whatsapp.ts, SEBELUM baris yang membuang pesan tanpa teks
(if (!isiPesan && lampiran.length === 0) return;):
    - kalau ada audioMessage: unduh lewat downloadMediaMessage (pola sama dengan
      lampiranGambar), lalu transkrip
    - berhasil -> tempel ke body sebagai: (pesan suara: "hasil transkrip")
    - gagal atau STT_ENABLED mati -> isiPesan diisi satu kalimat sopan supaya bot
      TIDAK diam. Contoh: "Suaranya belum bisa saya dengar. Coba kirim ulang atau
      ketik saja."
    - jangan meneruskan buffer audio ke model sebagai lampiran

Env baru di .env.example: STT_ENABLED=false, GROQ_API_KEY=, STT_MODEL=, STT_MAKS_MB=16,
CUSTOM_TEMPERATURE=0.9

Uji tahap 3 (test/uji-suara.mjs):
  - STT_ENABLED mati -> balasan sopan, bukan diam
  - transkripsi gagal -> balasan sopan
  - transkripsi berhasil -> body memuat (pesan suara: "...")
  - berkas melebihi STT_MAKS_MB -> ditolak dengan pesan, bukan crash

=========================================================================
PENUTUP
=========================================================================

Setelah selesai, laporkan apa adanya:
- jumlah cek lulus / gagal / dilewati dari suite penuh
- tahap mana yang selesai, tahap mana yang ditunda dan kenapa
- berkas yang berubah (git -C flue diff --stat)
- satu paragraf: apa yang belum diuji di panel/WhatsApp sungguhan

Jangan pakai pack.cmd kalau suite belum lulus. Jangan klaim jalan di server.
```

### 17.2 Kalau mau lebih pendek

Kalau Anda ingin satu build kecil saja hari ini, potong prompt di atas dan ambil **hanya Tahap 1**.
Itu bagian yang paling terasa ke user (±4 jam). Tahap 2 dan 3 bisa sesi berikutnya tanpa
mengubah apa pun dari Tahap 1.

---

## 18. Penutup — status per kode (2026-12-08)

Bagian 15, 16, dan 17 **sudah dikerjakan** di sesi builder 2026-12-08. Semua ada di commit
`d917f46` (repo `myfili-agents`, branch `main`). Tidak ada migrasi skema.

| Kode | Isi | Status |
|---|---|---|
| `M1` | Saldo minus dijelaskan di laporan | **selesai** — `catatanSaldoMinus()` di `src/buku/format.ts`, dipasang ke `saldoKas`/`rekapHarian`/`rekapPeriode` + label pendek dashboard |
| `M2` | Field `saran` sekali saat pengeluaran tanpa saldo awal | **selesai** — `catat_transaksi`/`catat_penjualan`, berhenti setelah jurnal `kunci_unik='saldo_awal'` ada |
| `R1` | Tool `sesuaikan_saldo` | **selesai** — khusus pemilik, satu jurnal `umum` bertanggal hari ini, laporan bulan lama tidak berubah |
| `R2` | `periksa_buku` menunjukkan jalan keluar | **selesai** — temuan `saldo_negatif` membawa `saran` |
| `R3` | Cara model bertanya saat catatan kacau | **selesai** — 5 baris instruksi rekonsiliasi |
| `G1` | Gaya bicara (`G1a`/`G1b`/`G1c`) | **selesai** — `CUSTOM_TEMPERATURE` (default 0.9) + blok "Contoh nada" + 7 emoji yang diizinkan |
| `G2` | Pagar `penerima` di `jadwalkan_laporan` | **selesai** — karyawan ditolak kecuali `rekap_harian` |
| — | Bot tidak pernah memulai chat ke karyawan | **selesai** — 2 baris instruksi |
| `S1` | Pesan suara WhatsApp lewat Groq | **selesai di kode**, **belum diuji voice note sungguhan** |

Bukti: **2114 cek / 0 gagal / 6 dilewati** (`artifacts/_suite-tahap3b.txt`). Rincian:
`artifacts/2026-12-08-saldo-minus-gaya-bicara.md` (Tahap 1-2) dan
`artifacts/2026-12-08-pesan-suara.md` (Tahap 3).

**Yang masih terbuka** (jangan dianggap beres):

1. Belum diuji di **panel Pterodactyl**; belum ada zip upload yang memuat Tahap 3.
2. `S1` belum dicoba lewat **voice note WhatsApp sungguhan** — yang terbukti hanya HTTP 200 ke
   Groq dengan `whisper-large-v3`.
3. Belum dipastikan model benar-benar mencatat transaksi setelah menerima body
   `(pesan suara: "...")`.

Dokumen ini ditutup di sini. Kalau ada kebutuhan baru, buat catatan baru; jangan menambah
bagian 19 ke dokumen ini.

---

## Lampiran — istilah teknis vs istilah ke user

| Jangan dipakai | Pakai ini |
|---|---|
| jurnal, debit, kredit, akun | catatan, uang masuk, uang keluar |
| variance, materiality | selisih, lonjakan, "beda jauh" |
| margin | "untung per Rp100 penjualan" |
| piece rate, borongan | "dibayar per hasil (per potong/kg)" |
| prorata | "dihitung sesuai lama kerja" |
| akrual, deferral | "biaya yang belum dibayar", "biaya dibayar di muka" |
| depresiasi | "penyusutan" atau "biaya pemakaian barang" |
| log, antrean, outbox, queue | "riwayat catatan", "sedang dikirim" |

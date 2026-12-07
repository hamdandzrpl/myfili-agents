# RENCANA ROLE PEMBUKUAN

Tanggal: **2026-12-03**
Status: **rencana, belum ada kode**. Dokumen ini untuk dibaca sesi implementasi berikutnya.
Sifat: usulan yang sudah dicek terhadap Flue 2.3.1, channel WhatsApp yang ada, dan batasan
Pterodactyl. Bukan janji tanggal.

## Cara pakai dokumen ini (handoff)

- **Pembagian sesi yang disarankan: 2 sesi untuk Fase 1.**
  - **Sesi 1 — mesin + laporan teks:** skema `data/pembukuan.db`, COA, kategori, jurnal
    double-entry, audit, periode, tool inti (`atur_usaha`, `catat_transaksi`, `saldo_kas`,
    `rekap_harian`, `rekap_periode`, `laba_rugi`, `neraca`, `arus_kas`, `cari_transaksi`,
    `koreksi_transaksi`), dan `test/uji-buku.mjs`. **Tanpa dependency baru.**
  - **Sesi 2 — penyajian:** ekspor XLSX/PDF/PNG/CSV, outbox file, pengirim file di channel,
    rekap harian terjadwal, e2e, dan uji panel. Dependency `exceljs`/`pdfkit`/`sharp` hanya
    setelah izin.
  - **Sesi 3 (nanti):** gaji (Fase 2).
- Kalau Sesi 1 kehabisan ruang, checkpoint minimumnya: skema + jurnal + `catat_transaksi` +
  `laba_rugi` + tes. `neraca`/`arus_kas` dan sisanya pindah ke Sesi 2; jangan memaksakan
  semuanya sampai kualitas turun.
- Akhir Sesi 1 **wajib** memperbarui `docs/STATUS.md` dan menulis
  `artifacts/<tanggal>-pembukuan-fase1.md` berisi yang lolos/gagal. Sesi 2 mulai dengan
  membaca itu dan menjalankan ulang `test/uji-buku.mjs` sebelum menambah kode.
- Default yang dipakai kecuali user mengatakan lain: satu usaha per nomor, UMKM dagang/jasa,
  WIB, uang integer rupiah, feature flag `BUKU_ENABLED=false`, data uji, tanpa hapus jurnal.
- **Jangan install dependency di Sesi 1.** Fondasi + laporan teks dulu. Izin `exceljs`,
  `pdfkit`, dan `sharp` diminta di awal Sesi 2. Addendum 19 menjelaskan pilihan library dan
  cadangan manual.
- Kalau jenis usaha klien bukan UMKM umum (konstruksi, manufaktur, nonprofit, multi-currency),
  berhenti dan tanya; COA default belum tentu cocok.
- Yang belum diputuskan dan tidak boleh ditebak: impor data lama, jam laporan, siapa boleh
  melihat gaji, dan penggunaan API WhatsApp resmi. Default ada di bagian 16.

---

## 0. Ringkas

Role pembukuan ditambahkan ke **agent yang sama** (`/agents/agent`), bukan app baru, bukan
workspace baru. Prinsip `docs/STATUS.md` tetap: satu klien = satu workspace; role diatur lewat
instruksi + tool yang dipasang per nomor WhatsApp.

Isi fitur:

1. **Buku kas/bank** dengan mesin double-entry di belakang layar, bahasa sederhana di chat.
2. **Laporan**: rekap harian, laba rugi, neraca, arus kas, buku besar, daftar jurnal.
3. **Ekspor**: XLSX, PDF, PNG (tabel/grafik), CSV, dan paket ZIP.
4. **Gaji**: karyawan, absensi/lembur, komponen gaji, BPJS/PPh 21 sebagai estimasi yang bisa
   diisi, slip gaji PDF/PNG, kirim ke karyawan yang sudah terverifikasi.
5. **Jadwal**: rekap harian/bulanan, pengingat gaji, jatuh tempo, pajak, backup, transaksi
   berulang.
6. **Peran**: pemilik, admin, akuntan, karyawan, dev. Gaji tidak terlihat oleh yang tidak berhak.
7. **Jejak audit**: tidak ada hapus permanen; koreksi memakai jurnal pembalik; periode bisa
   ditutup.

Urutan pengerjaan: Fase 1 inti (kas + laporan + ekspor + jadwal) → Fase 2 gaji → Fase 3
lanjutan (piutang/hutang, anggaran, aset, inventori, tutup buku) → Fase 4 pajak, impor,
multi-usaha.

Keputusan teknis besar:

- Uang disimpan sebagai **integer rupiah**, bukan float.
- Semua angka laporan dihitung **tool**, bukan model. Model hanya memilih kata.
- File keluar dikirim lewat **outbox WhatsApp sendiri** (Flue tidak punya API file-out).
- XLSX/PDF memakai library ringan (`exceljs` + `pdfkit`) — rekomendasi baru; opsi tulis sendiri
  tetap ada di addendum. PNG memakai `sharp` yang sudah ada.
- Data di `data/pembukuan.db`; lampiran di `data/lampiran/`; keduanya ikut backup.

---

## 1. Batasan yang mengikat

| Batas | Konsekuensi untuk desain |
|---|---|
| Flue 2.3.1. `DeliveredMessage` untuk user hanya `body` + `attachments` (gambar/PDF). | Tidak ada field "file keluar". File dikirim lewat transport WhatsApp sendiri, bukan mengarang API. |
| `defineTool` hanya mengembalikan JSON ke model. | Tool tidak bisa "menempelkan" file ke jawaban model. Tool menaruh file di outbox, lalu model menjawab teks. |
| Channel WhatsApp sekarang hanya `sock.sendMessage(jid, { text })`. | Perlu pengirim dokumen/gambar baru + antrean file yang tahan socket putus. |
| Pterodactyl menjalankan `npm install` tiap boot; `CMD_RUN=npm start`; `dist/` dibangun lokal. | Jangan tambah dependency berat tanpa izin. Build tetap di lokal. Jangan build di server. |
| Node 26, `node:sqlite` sudah dipakai. | Tidak perlu server database. Cukup file SQLite + WAL. |
| Satu proses Node. | Tulis SQLite pendek-pendek; `busy_timeout`; tidak ada worker terpisah. |
| Tidak boleh bot logic (RULES §3). | Tidak ada parser perintah, menu, template balasan. Model memutuskan; tool hanya mengeksekusi argumen. |
| Satu klien = satu workspace; role lewat instruksi/tool. | Tidak menambah agent/route baru. Tool dipasang kondisional per JID/peran. |
| `data/` tidak ikut sync/zip. | DB baru otomatis aman dari sync; backup harus mencakupnya. |
| `auth_state/` berisi kredensial sesi. | Jangan pernah mengirim `auth_state` lewat WhatsApp. Backup lokal boleh, backup yang dikirim tidak. |

Catatan Flue yang sudah diverifikasi di dokumentasi terpasang:

- `defineTool({ name, description, input, run, timeoutMs })` — `guide/tools`.
- `useTool` boleh kondisional; tool yang tidak dipasang tidak terlihat model — `guide/tools`
  bagian "Conditional tools".
- `send`/`read` hanya membawa teks balasan; `file` part berasal dari lampiran user, bukan tool
  — `reference/agent-api`, `sdk/flue-client`.
- Scheduler: timer apa pun di `app.ts` + panggil agent lewat route HTTP — `guide/schedules`.
  Jangan memakai `dispatch()` dari `app.ts` (sudah terbukti gagal; lihat `DECISIONS.md`).

---

## 2. Prinsip akuntansi yang dipegang

1. **Double-entry tersembunyi.** Setiap transaksi punya dua sisi: uang keluar dari kas/bank dan
   masuk ke kategori beban/aset; uang masuk ke kas/bank dan keluar dari pendapatan/piutang.
   User tidak perlu tahu istilah debit/kredit. Contoh:
   - "Beli bensin 150rb dari kas" → Kas −Rp150.000, Beban Transport +Rp150.000.
   - "Terima bayaran jasa 2jt masuk BCA" → Bank BCA +Rp2.000.000, Pendapatan Jasa +Rp2.000.000.
2. **Uang integer rupiah.** Tidak ada float untuk uang. Kuantitas disimpan dalam satuan mili
   (`qty_milli`) supaya perkalian tidak menghasilkan desimal biner.
3. **Jurnal wajib balance.** Total debit = total kredit. Selisih pembulatan masuk akun
   "Selisih Pembulatan", bukan dibiarkan.
4. **Tidak ada hapus permanen.** Koreksi = jurnal pembalik + jurnal baru. Baris jurnal tidak
   boleh di-update/delete (trigger SQLite). Jejak lama tetap ada.
5. **Periode bisa ditutup.** Entri bertanggal di bulan tertutup ditolak. Buka kembali hanya
   pemilik, dengan alasan, tercatat di audit.
6. **Audit append-only.** Siapa (JID), kapan, aksi apa, data sebelum/sesudah. Tidak ada tool
   untuk mengubah audit.
7. **Satu sumber angka.** Laporan chat, PNG, PDF, dan XLSX memakai struktur data yang sama.
   Tidak ada hitungan terpisah per format.
8. **Tool menghitung, model memilih kata.** Model dilarang menjumlahkan, mengalikan, atau
   mengarang saldo. Kalau tool gagal, model bilang gagal, bukan menebak.
9. **Idempotency.** Transaksi boleh punya kunci unik; job terjadwal memakai kunci periode
   (`harian:usaha:2026-12-03`) supaya tidak dobel setelah restart.
10. **Privasi berlapis.** Gaji hanya untuk pemilik/admin yang diizinkan; karyawan hanya slip
    sendiri; dev hanya diagnostik tanpa nominal.

---

## 3. Model data

Database baru: `data/pembukuan.db` (bisa dioverride `BUKU_DB`). Dibuat otomatis saat modul
pertama dipakai. `PRAGMA user_version` untuk versi skema.

### 3.1 Tabel inti

| Tabel | Isi | Kolom kunci |
|---|---|---|
| `usaha` | Satu bisnis/klien | `id`, `nama`, `pemilik_jid`, `npwp`, `pkp`, `tarif_ppn_bp`, `zona`, `tahun_buku_mulai` |
| `pengguna` | Nomor yang boleh memakai fitur | `jid`, `usaha_id`, `nama`, `peran`, `aktif`, `terverifikasi` |
| `akun` | Chart of Accounts | `id`, `usaha_id`, `kode`, `nama`, `tipe`, `saldo_normal`, `is_kas`, `induk_id` |
| `kategori` | Pemetaan bahasa user → akun | `id`, `usaha_id`, `nama`, `jenis`, `akun_id`, `aliases` |
| `jurnal` | Header transaksi | `id`, `usaha_id`, `nomor`, `tanggal`, `jenis`, `keterangan`, `status`, `kunci_unik`, `lampiran_id` |
| `jurnal_baris` | Debit/kredit per akun | `id`, `jurnal_id`, `akun_id`, `debit`, `kredit` |
| `lampiran` | Bukti/slip/ekspor | `id`, `usaha_id`, `jid`, `path`, `mime`, `ukuran`, `sha256`, `jenis` |
| `audit` | Jejak tindakan | `id`, `usaha_id`, `jid`, `aksi`, `entitas`, `entitas_id`, `data`, `waktu` |
| `periode` | Status tutup buku | `usaha_id`, `bulan`, `status`, `ditutup_oleh`, `ditutup_pada` |
| `pengaturan` | Setelan per bisnis | `usaha_id`, `kunci`, `nilai` |
| `nomor_urut` | Penomoran manusiawi | `usaha_id`, `jenis`, `tahun`, `nilai` |
| `jadwal_buku` | Jadwal otomatis | `id`, `usaha_id`, `jenis`, `jam`, `menit`, `hari`, `tanggal`, `penerima_jid`, `opsi`, `aktif`, `terakhir_jalan` |
| `transaksi_berulang` | Template biaya rutin | `id`, `usaha_id`, `nama`, `jenis`, `jumlah`, `akun_id`, `frekuensi`, `tanggal_mulai`, `aktif` |

### 3.2 Tabel gaji

| Tabel | Isi | Kolom kunci |
|---|---|---|
| `karyawan` | Master karyawan | `id`, `usaha_id`, `nama`, `jid`, `nip`, `jabatan`, `tanggal_masuk`, `tipe`, `gaji_pokok`, `tunjangan_tetap`, `tarif_lembur`, `status_ptkp`, `rekening`, `terverifikasi`, `aktif` |
| `komponen_gaji` | Tunjangan/potongan berulang | `id`, `usaha_id`, `nama`, `jenis`, `nilai`, `cara`, `kena_pajak`, `kena_bpjs`, `urutan` |
| `absensi` | Kehadiran/lembur | `id`, `karyawan_id`, `tanggal`, `status`, `jam_masuk`, `jam_keluar`, `lembur_menit` |
| `payroll` | Satu run gaji | `id`, `usaha_id`, `periode`, `status`, `total_bruto`, `total_potongan`, `total_neto`, `diposting_jurnal_id`, `kunci` |
| `payroll_baris` | Rincian per karyawan | `id`, `payroll_id`, `karyawan_id`, `hari_hadir`, `jam_lembur`, `gaji_pokok`, `tunjangan`, `lembur`, `bruto`, `potongan_absensi`, `pinjaman`, `bpjs_karyawan`, `pph21`, `potongan_lain`, `neto` |
| `pinjaman` | Kasbon/pinjaman karyawan | `id`, `karyawan_id`, `tanggal`, `pokok`, `sisa`, `cicilan_per_bulan`, `status` |

### 3.3 Tabel fase lanjutan

`pelanggan`, `pemasok`, `faktur`, `faktur_baris`, `pembayaran`, `anggaran`, `aset`, `barang`,
`stok_mutasi`, `hari_libur`, `tarif_berlaku`, `kontrak`.

### 3.4 Aturan data

- Semua tabel transaksi punya `usaha_id`; query wajib memfilternya.
- `tanggal` disimpan `YYYY-MM-DD` (kalender WIB). `dibuat_pada` ISO UTC.
- `jurnal.status`: `draft`, `final`, `batal`. Hanya `draft` yang boleh diubah.
- `jurnal.kunci_unik` unik per usaha; dipakai idempotency.
- Index: `jurnal(usaha_id, tanggal)`, `jurnal_baris(jurnal_id)`, `jurnal_baris(akun_id)`,
  `payroll(usaha_id, periode)`, `jadwal_buku(aktif)`.
- Trigger: `jurnal_baris` tidak boleh UPDATE/DELETE; `jurnal` tidak boleh DELETE.
- `VACUUM INTO` untuk backup konsisten; WAL + `busy_timeout=5000`.

### 3.5 COA awal (seed)

Aset: Kas, Bank, QRIS/E-wallet, Piutang Usaha, Persediaan, Sewa Dibayar Dimuka, Peralatan,
Akumulasi Penyusutan. Liabilitas: Hutang Usaha, Hutang Gaji, Hutang Pajak, Hutang BPJS, Hutang
Bank. Ekuitas: Modal, Prive, Laba Ditahan. Pendapatan: Penjualan, Jasa, Lain-lain, Diskon
Penjualan. HPP. Beban: Gaji, THR, BPJS, Sewa, Listrik/Air, Telepon/Internet, Transport,
Perlengkapan, Pemasaran, Administrasi Bank, Penyusutan, Pajak, Lain-lain, Selisih Pembulatan.

Kategori awal + alias: bensin/transport, listrik/air, pulsa/internet, sewa, gaji, ATK,
makan/konsumsi, ongkir, iklan, admin bank, pajak. Owner bisa menambah.

---

## 4. Peran dan keamanan

### 4.1 Matriks izin

| Kemampuan | Pemilik | Admin | Akuntan | Karyawan | Dev |
|---|---|---|---|---|---|
| Catat/koreksi transaksi | ya | ya | ya | tidak | tidak |
| Lihat laporan keuangan | ya | ya | ya | tidak | tidak |
| Ekspor laporan | ya | ya | ya | tidak | tidak |
| Lihat gaji semua orang | ya | ya | tidak | tidak | tidak |
| Jalankan pratinjau gaji | ya | ya | tidak | tidak | tidak |
| Finalisasi/bayar gaji | ya | tidak | tidak | tidak | tidak |
| Slip gaji sendiri | ya | ya | ya | ya | tidak |
| Kelola pengguna | ya | tidak | tidak | tidak | tidak |
| Tutup/buka buku | ya | tidak | tidak | tidak | tidak |
| Backup | ya | tidak | tidak | tidak | tidak |
| Audit log | ya | ya | tidak | tidak | ya (ringkas, tanpa nominal) |

Tool dipasang berdasarkan peran **dan** dicek ulang di dalam `run` (defense in depth). Nomor yang
tidak terdaftar hanya mendapat asisten umum, bukan tool pembukuan.

### 4.2 Verifikasi karyawan

1. Pemilik menambah karyawan + nomor WhatsApp.
2. Bot mengirim kode 6 digit ke nomor itu (lewat outbox).
3. Karyawan membalas kode; model memanggil `verifikasi_karyawan`.
4. Setelah cocok, baris `pengguna` aktif dan tool karyawan muncul.
5. Slip gaji hanya dikirim ke JID yang `terverifikasi=1`.

Kode berlaku 48 jam, maksimal 3 percobaan, bisa dikirim ulang. Ini mencegah slip gaji salah
nomor — insiden yang tidak bisa ditarik kembali setelah terkirim.

### 4.3 Batas dev

Dev (nomor `WA_DEV_NUMBER`) hanya mendapat diagnostik: jumlah baris, status job, galat, saldo
tidak balance. **Tidak** mendapat nominal gaji, isi jurnal, atau file slip. Kalau perlu bantuan
pemilik, pemilik yang mengirim file, bukan dev yang mengambil.

### 4.4 Privasi dan risiko yang harus disadari

- Database plaintext. Siapa pun yang memegang file server bisa membaca gaji. Backup harus
  disimpan di tempat terkontrol.
- `arsip` menyimpan percakapan; pembahasan gaji di chat ikut tersimpan. Jangan bahas gaji di
  grup; grup memang diabaikan channel.
- File yang dikirim lewat WhatsApp tersimpan di HP penerima dan backup WhatsApp. Untuk slip
  gaji, karyawan harus tahu dan setuju.
- `auth_state` = kredensial sesi WhatsApp. Jangan pernah masuk zip backup yang dikirim lewat
  WhatsApp.
- Nomor bot sebaiknya nomor terpisah, bukan nomor pribadi pemilik.
- **UU PDP**: karyawan harus diberi tahu data apa yang disimpan (gaji, absensi, pinjaman), untuk
  apa, dan berapa lama. Simpan status persetujuan di `pengguna`/`karyawan`. Jangan mengumpulkan
  data yang tidak dipakai.
- **Hak akses fisik**: siapa pun yang memegang HP bot bisa membuka chat. Pakai kunci layar,
  verifikasi dua langkah WhatsApp, dan jangan menyimpan file backup di folder publik.
- **Rate limit**: maks 10 ekspor per jam per user, maks 60 transaksi per jam per user, maks 5
  slip per menit. Tujuannya mencegah loop model dan ban WhatsApp, bukan membatasi pemakaian wajar.

---

## 5. Tool untuk model

Tool dikelompokkan per fase. Fase 1 dipasang kalau `BUKU_ENABLED=true`; tool gaji hanya kalau
`BUKU_GAJI=true`.

### 5.1 Fase 1 — inti

| Tool | Peran | Fungsi |
|---|---|---|
| `atur_usaha` | pemilik | Buat bisnis, seed COA, set kas default, NPWP/PKP |
| `lihat_usaha` | semua yang terdaftar | Profil bisnis + status setup |
| `status_setup` | pemilik/admin | Apa yang belum lengkap (kas, saldo awal, karyawan) |
| `daftar_akun` | pemilik/admin/akuntan | COA + saldo |
| `atur_akun` | pemilik | Tambah/ubah akun/kategori |
| `saldo_awal` | pemilik | Saldo awal per akun, harus balance |
| `tambah_pengguna` | pemilik | Undang admin/akuntan/karyawan |
| `catat_transaksi` | pemilik/admin/akuntan | Catat masuk/keluar/transfer |
| `catat_batch` | pemilik/admin/akuntan | Beberapa transaksi sekaligus (all-or-nothing) |
| `koreksi_transaksi` | pemilik/admin/akuntan | Reversal + entri baru |
| `batalkan_transaksi` | pemilik | Batalkan dengan alasan |
| `cari_transaksi` | pemilik/admin/akuntan | Cari berdasarkan periode/nominal/teks |
| `transfer_kas` | pemilik/admin/akuntan | Pindah kas/bank, biaya admin opsional |
| `saldo_kas` | pemilik/admin/akuntan | Saldo kas/bank sekarang |
| `rekap_harian` | pemilik/admin/akuntan | Masuk/keluar/sisa hari ini |
| `rekap_periode` | pemilik/admin/akuntan | Rekap bulan/minggu, per kategori |
| `laba_rugi` | pemilik/admin/akuntan | Laba rugi periode, dasar kas/akrual |
| `neraca` | pemilik/admin/akuntan | Aset/liabilitas/ekuitas |
| `arus_kas` | pemilik/admin/akuntan | Operasi/investasi/pendanaan |
| `buku_besar` | pemilik/admin/akuntan | Mutasi per akun |
| `daftar_jurnal` | pemilik/admin/akuntan | Daftar jurnal periode |
| `ekspor_laporan` | pemilik/admin/akuntan | XLSX/PDF/PNG/CSV + kirim |
| `panduan_pembukuan` | semua | Checklist prosedur (tutup bulan, gaji, koreksi) |
| `periksa_buku` | pemilik | Cek balance, jurnal yatim, duplikat, saldo negatif |
| `tutup_buku` / `buka_buku` | pemilik | Kunci/buka periode |
| `backup_sekarang` | pemilik | Backup lokal + opsi kirim |
| `audit_log` | pemilik | Jejak tindakan |
| `jadwalkan_laporan` | pemilik | Jadwal rekap/laporan |
| `daftar_jadwal_buku` | pemilik | Lihat jadwal |
| `batal_jadwal_buku` | pemilik | Batalkan jadwal |

### 5.2 Fase 2 — gaji

| Tool | Peran | Fungsi |
|---|---|---|
| `tambah_karyawan` / `ubah_karyawan` | pemilik | Master karyawan |
| `daftar_karyawan` | pemilik/admin | Daftar + status verifikasi |
| `verifikasi_karyawan` | semua | Cocokkan kode dari karyawan |
| `catat_absensi` | pemilik/admin | Hadir/izin/sakit/alfa, jam lembur |
| `catat_lembur` | pemilik/admin | Lembur per hari |
| `catat_pinjaman` | pemilik | Kasbon + cicilan |
| `jalankan_gaji` | pemilik/admin | Pratinjau run gaji (tidak menulis) |
| `konfirmasi_gaji` | pemilik | Finalisasi + posting jurnal |
| `rekap_gaji` | pemilik/admin | Ringkasan periode |
| `slip_gaji` | pemilik/admin | PDF/PNG slip |
| `kirim_slip` | pemilik | Kirim ke karyawan terverifikasi |
| `slip_saya` | karyawan | Slip sendiri |
| `pinjaman_saya` | karyawan | Sisa pinjaman sendiri |

### 5.3 Aturan tool

- Output kecil dan terstruktur. Untuk daftar panjang, kembalikan 20 baris + total + tawaran file.
- Selalu echo nilai yang ditafsirkan: `jumlah`, `tanggal`, `akun`, `kategori`, `jumlah_teks`.
- Error bisnis memakai `{ ok: false, alasan, pilihan? }`, bukan throw. Throw hanya untuk bug.
- `timeoutMs` 15 detik untuk CRUD, 60 detik untuk ekspor, 30 detik untuk payroll.
- Tool tidak boleh menebak maksud user; kalau argumen kurang, kembalikan `butuh: [...]`.
- Tool tidak boleh mengirim ke nomor selain JID percakapan, kecuali `kirim_slip` (karyawan
  terverifikasi) dan `tambah_pengguna` (kode verifikasi) — keduanya dengan pengecekan peran.
- Deskripsi tool adalah satu-satunya dokumentasi model. Tulis kapan dipakai, kapan tidak,
  dan apa yang dikembalikan.

Contoh deskripsi `catat_transaksi` (ringkas):

> Catat satu transaksi keuangan ke buku bisnis ini. Pakai saat user mengatakan uang masuk,
> uang keluar, beli, jual, bayar, terima, atau transfer. Jangan menghitung total sendiri;
> tool ini yang menghitung dan mengembalikan saldo. Jumlah dalam rupiah utuh (150000, bukan
> "150rb"). Tanggal "YYYY-MM-DD" WIB; kalau tidak disebut, pakai hari ini. Pilih kategori dari
> daftar yang ada; kalau tidak yakin, tool akan mengembalikan pilihan. Setelah berhasil, sebut
> ID, jumlah, dan saldo kas apa adanya. Jangan bilang "sudah dicatat" kalau `ok` bukan true.

---

## 6. Alur percakapan

### 6.1 Onboarding

1. User baru: "saya mau pembukuan usaha saya".
2. Model memanggil `atur_usaha` (nama bisnis, jenis, PKP/tidak, kas/bank).
3. Tool membuat bisnis + COA + kategori + kas default. Pemilik = JID pertama.
4. Model menanyakan saldo awal (kas, bank, piutang, hutang, modal) satu per satu; `saldo_awal`
   memvalidasi balance.
5. Model menawarkan `tambah_karyawan` kalau user menyebut karyawan.
6. `status_setup` menunjukkan yang belum lengkap.

Tidak ada menu bernomor. Model bertanya dalam kalimat biasa, satu hal per pesan.

### 6.2 Mencatat

- "Beli bensin 150rb" → `catat_transaksi` (keluar, 150000, kategori Transport, kas default).
- "Terima 2jt dari Bu Ani buat jasa desain, masuk BCA" → `catat_transaksi` (masuk, 2000000,
  Pendapatan Jasa, Bank BCA, lawan Bu Ani).
- "Pindah 5jt dari BCA ke kas" → `transfer_kas`.
- "Jual 750rb, tapi 500rb belum dibayar" → fase 3: `catat_faktur` + `bayar_piutang`; fase 1
  catat kas 250rb + piutang 500rb lewat `catat_transaksi` dengan lawan piutang (kalau tool
  mendukung) atau tunda.

Kebijakan konfirmasi:

- Langsung catat kalau nominal, tanggal, akun, dan kategori jelas.
- Tanya satu hal kalau ada yang ambigu (biasanya akun kas atau kategori).
- Konfirmasi dulu kalau nominal > Rp10 juta, negatif, atau > 5x rata-rata transaksi terakhir.
- Jangan menanyakan ulang semua field hanya karena satu field kurang.

### 6.3 Mengoreksi

- "Yang tadi salah, harusnya 1,5jt" → `cari_transaksi` dulu, lalu `koreksi_transaksi`.
- Tool membuat jurnal pembalik + jurnal baru, mengembalikan ID lama dan ID baru.
- Model menjelaskan: "Yang lama saya batalkan, yang baru sudah dicatat. Saldo sekarang ...".
- Tidak ada hapus. Kalau user minta hapus, jelaskan bahwa catatan lama tetap ada untuk audit.

### 6.4 Laporan

- "Rekap hari ini" → `rekap_harian`; jawaban teks pendek; tawarkan gambar.
- "Laba rugi bulan ini" → `laba_rugi`; teks ringkas + tawarkan PDF/XLSX.
- "Kirim Excel" → `ekspor_laporan` format xlsx; file masuk outbox; model menjawab singkat.
- "Bandingkan dengan bulan lalu" → tool mengembalikan dua periode; model menyebut selisih.

### 6.5 Gaji

1. "Gaji bulan ini" → `jalankan_gaji` pratinjau.
2. Tool mengembalikan ringkasan + anomali (neto negatif, lembur > cap, absensi belum lengkap).
3. Model menampilkan ringkasan; minta konfirmasi.
4. "Lanjut" → `konfirmasi_gaji`; jurnal diposting; status final.
5. "Kirim slip ke karyawan" → `kirim_slip`; hanya ke yang terverifikasi.
6. "Gaji Budi berapa?" dari karyawan → `slip_saya`, bukan `slip_gaji`.

### 6.6 Format jawaban

- Rupiah: `Rp1.250.000` (tanpa spasi setelah Rp; konsisten).
- Tanggal: `3 Desember 2026` di chat, `03/12/2026` di tabel.
- ID: `T-2026-000123` untuk transaksi, `G-2026-11` untuk payroll.
- Bahasa Indonesia sopan-santai; hindari istilah akuntansi kecuali user memakainya.
- Jangan membuka jawaban dengan daftar laporan; jawab dulu, detail di file.

---

## 7. Ekspor dan gambar

### 7.1 Format

| Format | Dipakai untuk | Catatan |
|---|---|---|
| XLSX | kerja ulang, audit, kirim ke akuntan | multi-sheet, formula SUM, freeze header, autofilter, number format |
| PDF | laporan resmi, arsip, cetak | A4, header berulang, nomor halaman, terbilang di slip |
| PNG | dilihat cepat di HP, lampiran chat | 1080 px, tabel + grafik, maks 25 baris per gambar |
| CSV | impor ke aplikasi lain | UTF-8 BOM, delimiter `;` untuk Excel Indonesia |
| ZIP | paket laporan + bukti | zip writer sendiri, path `/` |

### 7.2 XLSX: ExcelJS (rekomendasi) atau tulis sendiri

**Rekomendasi sekarang: `exceljs`.** Library ini menulis XLSX lengkap (style, formula, merge,
freeze, autofilter) dan **membaca** XLSX untuk impor data lama. Itu menghapus ~350 baris kode
OOXML yang rawan salah dan sekaligus memberi jalur impor. Perlu izin install; versi dipin.

Kalau dependency ditolak, opsi cadangan adalah menulis sendiri:

- ZIP: `zlib.deflateRawSync` + CRC32 + local file header + central directory.
- XML: `[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`,
  `xl/styles.xml`, `xl/worksheets/sheetN.xml`.
- String inline (`t="inlineStr"`) supaya tidak perlu sharedStrings.
- Style: font bold, fill header, border tipis, numFmt `#,##0;[Red](#,##0)`, tanggal
  `dd/mm/yyyy`, persen `0.0%`.
- Formula: `<f>SUM(...)</f>` + `<v>` hasil hitung sendiri, `fullCalcOnLoad="1"`.
- Fitur: freeze panes, autofilter, column width, merge cell, wrap text.
- Nama sheet maks 31 karakter, tanpa `[]:*?/\`.

Validasi: buka dengan Python `openpyxl` (tersedia di environment ini) — cek nama sheet, nilai,
formula, format angka. Ini bagian dari test, bukan runtime.

### 7.3 PDF: PDFKit (rekomendasi) atau tulis sendiri

**Rekomendasi sekarang: `pdfkit`.** PDFKit menangani font, ukuran teks, wrap, gambar, dan
metadata; kita hanya perlu kode tabel + pagination (~150–250 baris), bukan seluruh format PDF.
Kalau ingin paling sedikit kode tabel, `pdfmake` bisa jadi alternatif, tapi paketnya lebih besar
dan lebih kaku; saya belum merekomendasikannya.

Kalau dependency ditolak, opsi cadangan adalah menulis sendiri:

- PDF 1.4, objek: catalog, pages, page, contents, font Helvetica/Helvetica-Bold/Courier.
- Teks WinAnsi; karakter Indonesia aman. Emoji/karakter CJK di luar cakupan (fase 4 bisa
  embed TTF).
- Ukuran teks memakai tabel lebar Helvetica (ASCII) supaya wrap dan rata kanan presisi.
- Tabel: background header, garis, padding, tinggi baris dihitung dari wrap, pagination.
- Header bisnis + judul + periode di setiap halaman; footer "Halaman x/y" + disclaimer.
- `terbilang()` untuk slip gaji dan invoice.
- Metadata: title, author, creator.

Validasi: cek struktur (`%PDF`, xref, EOF), jumlah halaman, teks bisa diekstrak; buka manual di
viewer. Kalau ada `pdftotext`/`pypdf`, pakai untuk test tambahan.

### 7.4 PNG

- Render SVG (rect, line, text, path) lalu `sharp(Buffer.from(svg)).png()`.
- `sharp` sudah ada sebagai dependency `baileys` (0.35.6). Tambahkan eksplisit di
  `package.json` supaya tidak bergantung pada dependency orang lain (perlu izin user; tidak
  menambah unduhan baru karena versi sama).
- Font: `DejaVu Sans, Liberation Sans, Arial, sans-serif`. **Risiko**: image server mungkin
  tidak punya font yang sama. Uji di panel dengan gambar teks sebelum menjanjikan PNG.
- Fallback: kalau `sharp` gagal, kirim PDF + jelaskan gambar tidak bisa dibuat. Jangan
  mengarang gambar.
- Layout: 1080 px lebar, padding 32, header gelap, baris selang-seling, angka rata kanan,
  warna negatif merah, positif hijau tua (tetap ada tanda +/-).
- Grafik: bar horizontal (top 5 kategori), line (saldo harian), donut (komposisi). Tanpa 3D.
- Pecah jadi beberapa gambar kalau tinggi > 4000 px.

### 7.5 Pengiriman file

Flue tidak punya file-out. Solusi:

1. Tool membuat file di `data/ekspor/` (atau `data/slip/`), lalu `antreBerkas` menulis baris ke
   tabel `outbox` dengan `jenis='dokumen'|'gambar'`, `berkas`, `mime`, `nama`, `teks` (caption).
2. Channel mendaftarkan `pasangPengirimBerkas` saat socket `open`:
   - dokumen: `sock.sendMessage(jid, { document: buffer, mimetype, fileName, caption })`
   - gambar: `sock.sendMessage(jid, { image: buffer, caption })`
3. `prosesAntrean` memproses teks dan file dalam urutan id. Kalau socket putus, berhenti tanpa
   menandai terkirim; percobaan berikutnya melanjutkan.
4. Batas: dokumen 20 MB (WhatsApp biasanya 100 MB; kita pakai batas aman), gambar 5 MB.
5. Path wajib di bawah `data/`; `realpath` + prefix check; tidak ada input path dari model.
6. File dihapus setelah 30 hari atau setelah terkirim + 7 hari; job cleanup.

Urutan pesan: file bisa tiba sebelum teks balasan model. Caption file sudah berisi ringkasan,
jadi tidak membingungkan. Jangan menahan file menunggu model.

### 7.6 Isi laporan

- **Rekap harian PNG**: judul, tanggal, kartu masuk/keluar/sisa, tabel 10 transaksi, footer.
- **Laba rugi PDF**: pendapatan, HPP, laba kotor, beban per kategori, laba operasi, lain-lain,
  laba bersih, perbandingan periode sebelumnya.
- **Neraca PDF**: aset lancar/tetap, liabilitas, ekuitas; total harus balance.
- **Arus kas PDF**: operasi, investasi, pendanaan, saldo awal/akhir.
- **Payroll XLSX**: sheet Ringkasan, Rincian, Potongan, BPJS, PPh 21.
- **Slip gaji PDF/PNG**: identitas, periode, komponen, potongan, neto, terbilang, catatan
  "dokumen internal".
- **Paket ZIP**: semua file + CSV jurnal + daftar bukti.

File name: `Laba-Rugi_2026-11_NamaUsaha.xlsx`, ASCII-safe, tanpa karakter path.

---

## 8. Tugas terjadwal

### 8.1 Job

| Job | Waktu (WIB) | Isi | Kunci idempotency |
|---|---|---|---|
| `buku-rekap-harian` | 20:00 | masuk/keluar/sisa + transaksi terbesar; tawarkan catat yang terlewat | `harian:<usaha>:<tanggal>` |
| `buku-rekap-mingguan` | Senin 08:00 | posisi kas, top beban, piutang/hutang jatuh tempo | `mingguan:<usaha>:<tahun-minggu>` |
| `buku-bulanan` | tanggal 1 07:00 | ringkasan bulan lalu + file + checklist tutup buku | `bulanan:<usaha>:<YYYY-MM>` |
| `buku-pengingat-gaji` | tanggal 25 09:00 | absensi lengkap? pratinjau gaji | `gaji:<usaha>:<YYYY-MM>` |
| `buku-jatuh-tempo` | 08:00 | faktur/piutang/hutang jatuh tempo (fase 3) | `jatuh:<usaha>:<tanggal>` |
| `buku-pajak` | tanggal 10/15/20, April | pengingat + estimasi (fase 4) | `pajak:<usaha>:<jenis>:<YYYY-MM>` |
| `buku-backup` | 02:00 | backup lokal, retensi 30 hari | `backup:<tanggal>` |
| `buku-berulang` | 06:00 | posting template biaya rutin | `berulang:<template>:<tanggal>` |
| `buku-penyusutan` | tanggal 1 03:00 | penyusutan aset (fase 3) | `susut:<usaha>:<YYYY-MM>` |
| `buku-cek-integrity` | Minggu 03:00 | `periksa_buku` otomatis; lapor dev kalau tidak balance | `integrity:<usaha>:<tanggal>` |

### 8.2 Aturan

- Semua waktu WIB; jangan pakai jam server.
- Job deterministik (posting, backup, cek) **tidak** memanggil model. Job laporan boleh meminta
  satu-dua kalimat narasi lewat percakapan internal `buku-<usaha>-<periode>`; percakapan itu
  tidak mendapat tool pembukuan, jadi tidak bisa mengubah data.
- Kalau model mati, kirim angka apa adanya. Jangan mengarang.
- Catch-up saat boot: hanya edisi terakhir, jangan kirim 3 rekap sekaligus. Tandai yang terlewat.
- Quiet hours 21:00–07:00; hanya pengingat yang diminta user dan kegagalan kritis yang boleh
  lewat.
- Maks 2 pesan otomatis per user per hari selain laporan yang diminta.
- Job yang gagal 3x: berhenti, catat, kirim ke dev. Jangan retry tanpa batas.
- Jadwal buatan user disimpan di `jadwal_buku`, maks 10 aktif; konfirmasi menyebut ID.
- `JADWAL_UJI=buku-rekap-harian` untuk uji satu job saat boot.

### 8.3 Contoh isi rekap harian

> Hari ini: masuk Rp2.450.000, keluar Rp875.000, sisa kas Rp3.125.000. 6 transaksi.
> Pengeluaran terbesar: bahan baku Rp450.000. Besok ada 1 tagihan jatuh tempo.

Kalimat disusun model dari angka tool; kalau model gagal, angka + label tetap dikirim.

---

## 9. Gaji

### 9.1 Komponen

| Komponen | Rumus/aturan awal | Catatan |
|---|---|---|
| Gaji pokok | tetap, atau harian × hari hadir | prorata untuk masuk/keluar tengah bulan |
| Tunjangan tetap | tetap | jabatan, transport, makan |
| Tunjangan tidak tetap | per hari/kehadiran | bisa dari `komponen_gaji` |
| Lembur | (gaji pokok / 173) × pengali × jam | pengali 1.5 jam pertama, 2.0 berikutnya; hari libur beda |
| Bonus/komisi | nominal atau persen | bisa manual |
| Potongan absensi | (gaji pokok / pembagi) × hari absen | pembagi 25/26/hari kerja; bisa diatur |
| Pinjaman | cicilan | mengurangi neto, mengurangi piutang karyawan |
| BPJS karyawan | % × dasar | JHT 2%, JP 1%, Kesehatan 1% (cek tarif berlaku) |
| PPh 21 | estimasi/TER/manual | fase 2 estimasi; fase 4 tabel TER resmi |
| Potongan lain | nominal | koperasi, denda, dll. |
| BPJS pemberi | JKK, JKM, JHT 3.7%, JP 2%, Kesehatan 4% | beban perusahaan, bukan potongan karyawan |
| THR | 1 bulan (≥12 bulan) atau prorata | run terpisah |

**Angka tarif di atas adalah default yang harus diverifikasi**, bukan nasihat legal. Tarif
BPJS, batas upah, PTKP, dan TER berubah. Simpan di tabel `tarif_berlaku` dengan
`mulai_berlaku`; jangan hardcode di kode.

### 9.2 Alur

1. `tambah_karyawan`: nama, nomor, jabatan, tanggal masuk, gaji pokok, tunjangan, PTKP,
   rekening, status.
2. `catat_absensi` / `catat_lembur`: per hari; bisa batch.
3. `jalankan_gaji` dengan `periode` dan `pratinjau: true`:
   - hitung per karyawan;
   - tandai anomali: neto negatif, lembur > 4 jam/hari, absensi belum lengkap, gaji pokok < UMP;
   - kembalikan ringkasan + `payroll_id` draft.
4. `konfirmasi_gaji`: validasi ulang, posting jurnal dalam satu transaksi, status final.
5. `slip_gaji`: PDF/PNG per karyawan.
6. `kirim_slip`: hanya JID terverifikasi; konfirmasi kalau > 1 penerima.
7. Pembayaran: `bayar_gaji` (fase 2) mengurangi Hutang Gaji dan kas/bank; status `dibayar`.

### 9.3 Jurnal gaji

Satu jurnal per run:

- Debit Beban Gaji (bruto)
- Debit Beban BPJS Pemberi (JKK/JKM/JHT/JP/Kesehatan pemberi)
- Kredit Hutang Gaji (neto)
- Kredit Hutang PPh 21
- Kredit Hutang BPJS (karyawan + pemberi)
- Kredit Piutang Karyawan (cicilan)
- Kredit Hutang Lain (potongan lain)

Total debit = total kredit secara konstruksi. Selisih pembulatan ke akun khusus.

### 9.4 Aturan keras

- Finalisasi hanya pemilik; admin hanya pratinjau.
- Payroll final tidak bisa diedit; koreksi = run adjustment periode berikutnya + jurnal
  pembalik.
- Slip tidak boleh dikirim ke nomor yang belum verifikasi.
- Jangan pernah menampilkan gaji karyawan lain di chat karyawan.
- Jangan menyimpan nomor rekening di log atau pesan galat.
- Sebut "estimasi" untuk BPJS/PPh 21; jangan menjanjikan kepatuhan pajak.

### 9.5 Fase

- Fase 2: gaji pokok, tunjangan, absensi, lembur, pinjaman, BPJS dasar, PPh 21 manual/estimasi,
  slip, kirim, verifikasi.
- Fase 3: THR otomatis, cuti, prorata kompleks, UMP/UMK, hari libur, kontrak.
- Fase 4: PPh 21 TER resmi, 1721-A1, pesangon, bank transfer file, e-wallet.

---

## 10. Pajak

- **PPN**: tarif configurable (default 11%, cek perubahan), akun PPN Masukan/Keluaran, dasar
  inklusif/eksklusif, faktur pajak tidak dibuat (e-Faktur terpisah).
- **PPh 21**: fase 2 estimasi + input manual; fase 4 tabel TER resmi per kategori PTKP.
- **PPh 23**: 2% untuk jasa; opsional fase 3.
- **PPh final UMKM**: 0.5% omzet, opsional; hanya kalau skema user memakainya.
- **Kalender**: PPN/PPh 21/PPh 23 bulanan, SPT Tahunan April; tanggal bisa diatur, jangan
  dianggap tanggal resmi.
- **Laporan pajak**: ringkasan per periode, ekspor XLSX/CSV untuk akuntan.
- **Disclaimer**: bot bukan konsultan pajak; angka adalah estimasi berdasarkan tarif yang diisi
  user. Jangan pernah bilang "sudah lapor pajak".
- **Retensi**: dokumen perpajakan umumnya 10 tahun; jangan hapus jurnal/nota sebelum itu.

---

## 11. Hal yang biasanya terlewat

1. **Peran dan privasi gaji.** Satu nomor bot dipakai banyak orang. Tanpa peran, karyawan bisa
   melihat gaji semua orang. Solusi: `pengguna` + matriks izin + tool dipasang per peran.
2. **Verifikasi nomor karyawan.** Slip gaji salah nomor tidak bisa ditarik. Solusi: kode 6
   digit, baru slip boleh dikirim.
3. **Saldo awal.** Tanpa saldo awal, neraca tidak balance dan laba bulan pertama menyesatkan.
   Solusi: `saldo_awal` wajib balance; `status_setup` mengingatkan.
4. **Tutup buku.** Tanpa kunci periode, laporan bulan lalu bisa berubah diam-diam. Solusi:
   `periode` + `tutup_buku`; buka kembali hanya pemilik + alasan.
5. **Koreksi vs hapus.** Menghapus jurnal merusak audit. Solusi: reversal + entri baru; trigger
   DB menolak update/delete baris.
6. **Duplikat.** WhatsApp bisa mengirim ulang; model bisa memanggil tool dua kali. Solusi:
   `kunci_unik`, deteksi kemiripan (tanggal + nominal + keterangan) dan konfirmasi.
7. **Bukti/nota.** Foto nota penting untuk audit tapi mudah hilang. Solusi: simpan gambar masuk
   ke `data/lampiran/`, hubungkan ke jurnal, jangan simpan hanya di cache 30 menit.
8. **Backup dan restore.** DB + lampiran adalah state yang tidak bisa dibangun ulang. Solusi:
   backup harian, retensi 30 hari + 12 bulan, uji restore, jangan kirim `auth_state`.
9. **Retensi 10 tahun.** Jangan ikut membersihkan jurnal saat `rawat-db`. Solusi: cleanup hanya
   file sementara/ekspor.
10. **Hari libur dan hari kerja.** Prorata gaji salah kalau tidak tahu hari libur nasional/cuti
    bersama. Solusi: tabel `hari_libur` + `hari_kerja_bulan`.
11. **UMP/UMK.** Gaji di bawah minimum adalah risiko legal. Solusi: simpan UMP per region,
    beri peringatan (bukan blokir).
12. **BPJS cap dan tarif berubah.** Hardcode = salah tahun depan. Solusi: `tarif_berlaku`
    dengan tanggal berlaku.
13. **PPh 21 bukan sekadar persen.** Ada PTKP, TER, annual reconciliation. Solusi: fase 2
    estimasi + input manual; fase 4 tabel resmi.
14. **THR prorata.** Karyawan <12 bulan tetap berhak prorata. Solusi: run THR terpisah.
15. **Lembur hari libur.** Pengali beda. Solusi: konfigurasi pengali per jenis hari.
16. **Kasbon/pinjaman karyawan.** Sering terlewat; memotong gaji tanpa jejak piutang. Solusi:
    tabel `pinjaman`, otomatis potong, sisa terlihat.
17. **Prive vs beban.** Belanja pribadi pemilik bukan beban usaha. Solusi: akun Prive + tool
    `catat_prive`; tanyakan kalau ragu.
18. **Kas negatif.** Pembayaran bisa membuat kas minus. Solusi: peringatan, bukan blokir;
    tampilkan di rekap.
19. **Rekonsiliasi bank.** Saldo buku bisa drift dari mutasi bank. Solusi: fase 3 impor CSV +
    cocokkan; tanpa itu, jangan percaya saldo mutlak.
20. **Opname kas.** Uang fisik beda dengan buku. Solusi: `opname_kas` + akun Selisih Kas.
21. **Marketplace/QRIS.** Fee, settlement, dan pajak marketplace sering tidak dicatat. Solusi:
    akun per platform + fase 3.
22. **Data lama di Excel.** Klien biasanya sudah punya spreadsheet. Solusi: impor CSV dulu
    (UTF-8 BOM, delimiter `;`), XLSX kemudian; jangan paksa mulai dari nol.
23. **Model mati.** Jangan sampai user mengira transaksi tercatat padahal tidak. Solusi: tool
    `ok` eksplisit; fallback job tanpa model; pesan jujur.
24. **Server mati saat payroll.** Jangan ada jurnal setengah jadi. Solusi: satu transaksi
    SQLite; idempotency; recovery.
25. **Disk penuh.** Ekspor/lampiran bisa memenuhi kuota. Solusi: cleanup, batas ukuran, alert.
26. **File besar.** PDF 10 ribu baris bisa lambat. Solusi: cap baris, summary + file detail.
27. **CSV locale.** Excel Indonesia memakai `;` dan BOM. Solusi: default `;` + BOM; opsi `,`.
28. **Prompt injection dari nota.** Gambar/teks pihak ketiga bisa berisi instruksi jahat.
    Solusi: instruksi agent memperlakukan isi nota sebagai data, bukan perintah.
29. **Dev melihat gaji.** Dukungan teknis tidak perlu nominal. Solusi: tool dev tanpa nominal.
30. **Nomor pemilik hilang.** Kalau nomor berganti, akses hilang. Solusi: prosedur pemulihan
    lewat dev + verifikasi; catat di docs.
31. **Ban WhatsApp.** Baileys bukan API resmi; kirim massal ke pelanggan berisiko ban. Solusi:
    hanya kirim ke pemilik/karyawan terverifikasi; jangan cold-message pelanggan.
32. **Tagihan ke pelanggan.** Mengirim tagihan ke nomor pelanggan tanpa izin = spam. Solusi:
    pemilik yang meneruskan file, atau fitur terpisah dengan consent.
33. **Multi-usaha.** Satu nomor untuk dua bisnis bisa mencampur laporan. Solusi: `usaha_id` di
    semua tabel; satu usaha aktif per user; fase 4.
34. **Pergantian pemilik/admin.** Perlu prosedur, bukan sekadar tambah baris. Solusi: audit +
    konfirmasi dev.
35. **Data portability.** Klien harus bisa keluar. Solusi: `ekspor_data` (ZIP CSV/JSON) +
    prosedur hapus.
36. **Uji paralel.** Jangan langsung menggantikan Excel. Solusi: satu bulan paralel, rekonsiliasi
    mingguan.
37. **Bahasa dan format.** Laporan harus konsisten: Rp, tanggal, istilah. Solusi: satu modul
    format, bukan string di banyak tempat.
38. **Angka beda antar format.** PNG/PDF/XLSX harus sama. Solusi: satu struktur laporan + uji
    golden.
39. **Zona waktu.** Panel UTC, user WIB. Solusi: semua tanggal bisnis WIB, jangan `Date` lokal.
40. **Pajak dan legal.** Bot bukan pengganti akuntan. Solusi: disclaimer + review manusia.

---

## 12. Arsitektur file

Baru:

```
src/buku/
  db.ts            koneksi, skema, migrasi, transaksi, audit
  akun.ts          COA seed, kategori, validasi akun
  jurnal.ts        posting, reversal, nomor, balance
  laporan.ts       laba rugi, neraca, arus kas, rekap, buku besar
  periode.ts       tutup/buka buku, saldo awal
  gaji.ts          mesin payroll
  pajak.ts         tarif, PPN, PPh 21 estimasi
  ekspor/
    zip.ts         ZIP writer + CRC32
    xlsx.ts        pembungkus ExcelJS (atau writer sendiri)
    pdf.ts         pembungkus PDFKit + tabel/pagination (atau writer sendiri)
    png.ts         SVG/PNG + grafik
    csv.ts         CSV writer
    format.ts      rupiah, tanggal, terbilang
  lampiran.ts      simpan/cari bukti, cleanup
  berkas.ts        antrean file keluar, path safety
src/tools/
  buku.ts          tool inti
  gaji.ts          tool payroll
  buku-admin.ts    tool pemilik (tutup buku, backup, audit)
src/agents/
  instruksi-buku.ts blok instruksi per peran + blok profil usaha
src/jadwal-buku.ts job terjadwal pembukuan
test/
  uji-buku.mjs, uji-gaji.mjs, uji-ekspor.mjs, uji-jadwal-buku.mjs,
  uji-berkas.mjs, uji-peran.mjs, e2e-buku.mjs, stub-buku.mjs
```

Diubah:

- `src/memori.ts`: tambah kolom `jenis`, `berkas`, `mime`, `nama` di `outbox` (migrasi
  `tambahKolom`).
- `src/notifikasi.ts`: `antreBerkas`, `pasangPengirimBerkas`, proses teks + file.
- `src/channels/whatsapp.ts`: daftarkan pengirim file saat `open`; simpan gambar masuk ke
  `data/lampiran/`; (fase 2) unduh dokumen CSV/XLSX.
- `src/agents/agent.ts`: pasang tool per peran, `blokUsaha(jid)`, instruksi pembukuan.
- `src/jadwal.ts`: panggil `periksaJadwalBuku()`.
- `src/waktu.ts`: `tanggalWib()`, `akhirBulan()`, `daftarHariKerja()`.
- `package.json`: tambah `sharp` eksplisit (izin user).
- `docs/STATUS.md`, `docs/CODE-MAP.md`, `docs/FLUE-CONTRACT.md`, `docs/DECISIONS.md`,
  `docs/DEPLOY-PTERODACTYL.md`, `AGENTS.md` (kondisi app).

Tidak diubah: route agent, `db.ts` Flue, `boot.mjs`, startup Pterodactyl, `flue/packages/`.

---

## 13. Fase dan kriteria selesai

| Fase | Isi | Selesai berarti | Perkiraan kasar |
|---|---|---|---|
| 0 | Skema, COA, jurnal, tes unit, feature flag | jurnal balance, trigger audit, 50+ cek lolos | 1–2 hari |
| 1 | Kas/bank, laporan, ekspor XLSX/PDF/PNG, pengirim file, rekap harian | 10 transaksi uji → laporan benar; file sampai di WhatsApp; rekap 20:00 idempotent | 5–8 hari |
| 2 | Gaji, karyawan, absensi, lembur, pinjaman, slip, verifikasi | 3 karyawan uji → payroll balance; slip hanya ke nomor terverifikasi | 4–6 hari |
| 3 | Piutang/hutang, faktur, anggaran, aset, inventori, tutup buku, rekonsiliasi | aging benar; tutup buku menolak entri; penyusutan balance | 8–12 hari |
| 4 | PPN/PPh 21 TER/PPh 23, impor CSV/XLSX, multi-usaha, bank transfer | laporan pajak cocok dengan hitungan manual; impor tidak duplikat | 5–8 hari |

Perkiraan ini untuk pengembangan manusia; dengan agent bisa lebih cepat, tapi jangan
menjanjikan tanggal sebelum Fase 1 lolos di panel.

Kriteria global:

- Semua jurnal balance; `periksa_buku` bersih.
- Laporan chat/PNG/PDF/XLSX menunjukkan angka yang sama.
- Tidak ada akses gaji oleh peran yang salah.
- File terkirim setelah socket putus dan pulih.
- Restore backup berhasil di folder bersih.

---

## 14. Uji

1. **Unit** (`test/uji-buku.mjs`): jurnal balance, reversal, saldo awal, tutup buku, koreksi,
   idempotency, nomor urut, trigger.
2. **Payroll** (`test/uji-gaji.mjs`): prorata, lembur, BPJS, PPh 21 manual, pinjaman, neto,
   jurnal balance, anomali.
3. **Ekspor** (`test/uji-ekspor.mjs`): generate XLSX/PDF/PNG/CSV; validasi XLSX dengan
   `openpyxl`, PNG dengan `Pillow`; cek angka sama dengan laporan.
4. **Berkas** (`test/uji-berkas.mjs`): outbox teks + file, sender palsu, retry, path traversal
   ditolak, batas ukuran.
5. **Peran** (`test/uji-peran.mjs`): karyawan tidak bisa `slip_gaji` orang lain, admin tidak bisa
   finalisasi, nomor asing tidak dapat tool.
6. **Jadwal** (`test/uji-jadwal-buku.mjs`): kunci periode, catch-up, quiet hours, gagal 3x.
7. **E2E** (`test/e2e-buku.mjs`): model stub memicu `atur_usaha` → `catat_transaksi` →
   `laba_rugi` → `ekspor_laporan`; cek DB + outbox + file.
8. **Beban**: 10.000 jurnal; laporan < 3 detik; ekspor 1.000 baris < 10 detik.
9. **Restore**: backup → folder baru → buka DB → jumlah dan saldo sama.
10. **Keamanan**: SQL injection di keterangan, path traversal, prompt injection di nota,
    akses lintas JID.

Uji memakai data uji, bukan data klien. Hapus DB uji setelah selesai.

---

## 15. Risiko

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Model salah memanggil tool | jurnal salah | schema ketat, echo nilai, konfirmasi nominal besar, audit, koreksi |
| Model menghitung sendiri | angka salah | instruksi tegas + tool mengembalikan semua total |
| Slip salah nomor | privasi gaji bocor | verifikasi kode, konfirmasi, audit |
| File gagal terkirim | user mengira selesai | outbox + status, model bilang "sedang dikirim" kalau belum |
| `sharp`/font di server | PNG rusak | uji preflight di panel; fallback PDF |
| XLSX/PDF writer bug | file tidak bisa dibuka | validasi openpyxl/Pillow + uji manual |
| Baileys logout/ban | bot mati | backup `auth_state`, pairing ulang, jangan spam |
| Disk penuh | DB rusak | cleanup, batas, alert, backup |
| Server reinstal | data hilang | backup harian + unduh berkala |
| Pajak/BPJS berubah | salah hitung | `tarif_berlaku`, disclaimer, review akuntan |
| Akses dev | gaji terlihat | tool dev tanpa nominal |
| Data lama tidak cocok | laporan kacau | impor bertahap + uji paralel |
| Fitur terlalu besar | tidak selesai | fase; Fase 1 berguna tanpa gaji |

---

## 16. Keputusan yang perlu Anda jawab

1. **Jenis usaha dan skala**: dagang/jasa/produksi, kira-kira berapa karyawan dan transaksi per
   bulan? Ini menentukan COA, kategori, dan apakah payroll perlu absensi/lembur.
2. **Satu usaha atau beberapa**: satu nomor untuk satu bisnis (rekomendasi) atau perlu pindah
   bisnis dalam satu chat?
3. **Karyawan chat sendiri?**: apakah slip gaji dikirim ke nomor karyawan (perlu verifikasi),
   atau cukup pemilik yang meneruskan?
4. **Data lama**: sudah ada Excel/CSV? Kalau ya, impor jadi prioritas Fase 1 atau Fase 3?
5. **Prioritas**: mulai dari kas + laporan dulu (rekomendasi), atau langsung gaji?
6. **Dependency**: setuju menambah `exceljs` + `pdfkit` (pure JS, perkiraan 15–30 MB) untuk
   XLSX/PDF yang lebih andal? Alternatif: tulis sendiri tanpa dependency (lebih banyak kode,
   lebih rawan bug).
7. **Pajak sekarang atau nanti**: PPN/PPh 21 di Fase 1/2, atau estimasi manual dulu?
8. **Siapa boleh lihat gaji**: hanya pemilik, atau ada admin/akuntan?
9. **Jam laporan**: rekap harian 20:00 dan bulanan tanggal 1 07:00 (rekomendasi) atau jam lain?
10. **Gaya bahasa**: sopan-santai (rekomendasi) atau formal?

Default yang saya sarankan kalau Anda tidak menjawab: satu usaha per nomor, Fase 1 kas+laporan,
`exceljs` + `pdfkit` + `sharp`, gaji hanya pemilik, rekap 20:00, bulanan tanggal 1 07:00, bahasa
sopan-santai, pajak estimasi manual dulu.

---

## 17. Langkah pertama setelah disetujui

1. Buat `src/buku/db.ts` + skema + seed COA + `src/buku/jurnal.ts`; tes unit balance.
2. Buat `catat_transaksi`, `saldo_kas`, `rekap_harian`, `laba_rugi` (teks dulu).
3. Buat pembungkus `xlsx.ts` (ExcelJS), `pdf.ts` (PDFKit), `png.ts` (sharp), `zip.ts`; tes
   generate + validasi. Kalau dependency ditolak, ganti dengan writer sendiri.
4. Tambah outbox file + pengirim di channel; tes dengan socket palsu.
5. Tambah `jadwal_buku` + rekap harian; tes idempotency.
6. Pasang tool + instruksi per peran; tes e2e model stub.
7. Uji di panel dengan data uji; baru Fase 2 gaji.

Jangan mengaktifkan `BUKU_ENABLED=true` untuk user sungguhan sebelum Fase 1 lolos di panel dan
backup/restore diuji.

---

## 18. Glosarium singkat

- **Jurnal**: satu transaksi dengan dua sisi (debit/kredit).
- **Buku besar**: kumpulan mutasi per akun.
- **Neraca**: aset, liabilitas, ekuitas pada satu tanggal.
- **Laba rugi**: pendapatan − beban pada satu periode.
- **Arus kas**: uang masuk/keluar nyata, dibagi operasi/investasi/pendanaan.
- **Piutang**: uang yang orang lain hutang ke usaha.
- **Hutang**: uang yang usaha hutang ke pihak lain.
- **Prive**: pengambilan pribadi pemilik, bukan beban.
- **HPP**: harga pokok penjualan.
- **Akrual**: dicatat saat terjadi, bukan saat dibayar.
- **Tutup buku**: mengunci periode supaya tidak berubah.

---

## 19. Addendum 2026-12-03 — library, jadwal, dan batas "pembukuan apapun"

### 19.1 Klarifikasi: model tidak menulis file

Model **tidak** menyusun XLSX/PDF dari nol tiap kali. Model hanya memanggil tool
`ekspor_laporan` dengan parameter (jenis, periode, format). Kode yang mengambil data dari
database dan menulis file secara deterministik. Jadi:

- Tidak ada biaya token per baris tabel.
- Hasil sama kalau dipanggil dua kali dengan data yang sama.
- Kalau tool gagal, model tidak bisa "mengarang" file.

Yang menjadi pertanyaan hanyalah apakah **kita** menulis generator XLSX/PDF sendiri atau memakai
library. Itu keputusan pengembangan, bukan keputusan model.

### 19.2 Keputusan XLSX/PDF: pakai library

Rekomendasi baru: **`exceljs` untuk XLSX, `pdfkit` untuk PDF**. Alasan:

- `exceljs` menulis XLSX lengkap (style, formula, merge, freeze, autofilter) **dan membaca**
  XLSX untuk impor data lama. Menulis sendiri berarti ~350 baris OOXML yang rawan salah dan
  tidak memberi kemampuan impor.
- `pdfkit` menangani font, ukuran teks, wrap, gambar, dan metadata. Kode tabel + pagination
  tetap ada (~150–250 baris), tapi jauh lebih sedikit daripada menulis format PDF dari nol.
- Keduanya pure JavaScript, tidak butuh compiler/native build, dan tidak menjalankan install
  script. Cocok dengan `ignore-scripts=true`.
- `sharp` untuk PNG sudah ada lewat `baileys`; tambahkan eksplisit di `package.json`.

Biaya:

- Perkiraan tambahan `node_modules` 15–30 MB (ukur saat install). Panel menginstal ulang tiap
  boot, jadi waktu start bisa bertambah beberapa detik.
- Perlu izin install, versi dipin persis, dan `npm audit` dilihat. Kalau ada high/critical yang
  belum dijawab, jangan dipakai.
- `pdfkit` butuh `@types/pdfkit` sebagai devDependency (hanya untuk TypeScript, tidak ikut
  runtime).

Cadangan kalau dependency ditolak: writer sendiri seperti bagian 7.2/7.3. Fungsinya sama, tapi
lebih banyak kode dan lebih rawan bug di edge case (merge, wrap, pagination). Saya tidak
menyarankan ini kalau tujuannya cepat dan andal.

`pdfmake` adalah alternatif yang lebih declarative untuk tabel, tapi paketnya lebih besar, gaya
laporannya lebih kaku, dan integrasi CJS/TypeScript lebih ribet. Belum saya rekomendasikan.

### 19.3 Jadwal yang bisa ditingkatkan tanpa bongkar ulang

Desain yang saya sarankan:

- Tabel `jadwal_buku` menyimpan `jenis` + `opsi` (JSON), bukan kolom per fitur.
- `src/jadwal-buku.ts` punya `JOB_REGISTRY`: `jenis` → `{ label, jamDefault, handler, peran }`.
- Menambah jenis jadwal baru = tambah satu entri registry + satu handler. Skema dan scheduler
  tidak berubah.
- Tool `jadwalkan_laporan` memvalidasi `jenis` dari registry, jadi model tidak bisa membuat
  jenis karangan.
- `daftar_jadwal_buku` menampilkan: jenis, jadwal berikutnya, terakhir jalan, status, penerima.
- `jalankan_jadwal_sekarang` (pemilik) untuk uji tanpa menunggu jam.
- Job yang **mengubah uang** (transaksi berulang, penyusutan) dijalankan kode deterministik,
  bukan model. Job yang hanya **melaporkan** boleh minta satu-dua kalimat narasi ke model.
- Kunci idempotency per jenis + periode; catch-up hanya edisi terakhir; gagal 3x → lapor dev.

Dengan pola ini, "nanti ditingkatkan" berarti menambah jenis: rekap mingguan, aging piutang,
budget alert, stok menipis, kontrak habis, jatuh tempo pajak, pengingat gaji, backup, dan
sebagainya. Tidak perlu migrasi tabel.

### 19.4 Seberapa generik "pembukuan apapun"

Yang generik dan bisa diikuti tanpa ubah kode:

- Chart of Accounts dan kategori bisa ditambah/diubah.
- Tarif PPN/PPh/BPJS dan komponen gaji bisa diisi per bisnis, dengan tanggal berlaku.
- Satu usaha atau beberapa usaha per workspace (skema `usaha_id` sudah disiapkan).
- Dagang, jasa, produksi kecil, warung, bengkel, klinik kecil — selama pola transaksinya
  kas/bank + pendapatan + beban + piutang/hutang.

Yang **bukan** jaminan MVP dan butuh fase/desain tambahan:

- Konsolidasi grup usaha, multi-currency, manufaktur (BOM, work order), konstruksi
  (percentage-of-completion), nonprofit (fund accounting), entitas publik/IFRS.
- Inventory dan aset tetap sudah masuk Fase 3, bukan Fase 1.
- Pajak resmi (e-Faktur, e-Bupot, SPT) tidak diintegrasikan; kita hanya membuat ringkasan.
- Audit eksternal/opini akuntan bukan output bot.

Jadi "bisa follow up pembukuan apapun" saya artikan: **bisa mengikuti pembukuan UMKM dan
menengah yang polanya umum**, dengan COA dan laporan yang bisa disesuaikan. Bukan klaim bisa
menggantikan semua sistem akuntansi.

### 19.5 Yang belum masuk rencana, tapi perlu diputuskan

1. **Snapshot laporan.** File PDF/XLSX yang sudah dikirim adalah snapshot. Kalau ada koreksi
   bulan lama, laporan yang di-generate ulang akan berbeda. Perlu tabel `laporan_arsip`
   (file, hash, periode, waktu, pembuat) supaya laporan lama bisa dibuktikan.
2. **Impor data lama.** Klien yang sudah punya Excel/CSV butuh jalur pindah. Tanpa ini,
   adopsi tersendat. Prioritas: CSV dulu, XLSX via ExcelJS.
3. **Review manusia.** Payroll dan pajak sebaiknya direview akuntan sebelum final. Perlu status
   "direview" + catatan review, bukan hanya audit.
4. **Backup offsite.** Backup di panel yang sama tidak selamat kalau panel hilang. Perlu unduh
   berkala atau backup panel.
5. **Kebijakan hapus/retensi.** Retensi pajak 10 tahun vs permintaan hapus data. Perlu prosedur
   dan persetujuan dev.
6. **Fallback WhatsApp.** Baileys bisa logout/ban. Perlu prosedur pairing ulang, backup
   `auth_state`, dan rencana jangka panjang (API resmi/web dashboard) kalau dipakai untuk
   bisnis kritis.

### 19.6 Status sesi ini

Tidak ada kode yang ditulis, tidak ada `npm install`, tidak ada build. Yang berubah hanya
dokumen rencana ini dan catatan status di `docs/STATUS.md`.
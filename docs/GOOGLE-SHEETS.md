# Google Sheets — panduan dari nol sampai jalan

Dokumen ini untuk pemilik. Tidak perlu paham kode. Ikuti urutannya; setiap langkah
menyebut apa yang harus terlihat di layar supaya Anda tahu langkahnya berhasil.

---

## 0. Apa yang sebenarnya terjadi (baca 1 menit)

Bayangkan buku kas Anda punya **dua tempat**:

| Tempat | Perannya |
|---|---|
| Database di server (`data/pembukuan.db`) | **Buku asli.** Semua pencatatan masuk ke sini. Ini yang dipakai bot untuk menjawab. |
| Google Sheets | **Fotokopi rapi.** Bot menyalin isi buku asli ke sini tiap beberapa menit. |

Kenapa bukan Sheets yang jadi buku asli? Karena kalau dua orang (atau bot dan Anda)
menulis di tempat yang sama, angkanya bisa tidak seimbang tanpa ada yang sadar.
Dengan cara ini, Sheets selalu **salinan** — tidak mungkin merusak pembukuan.

Kegunaan Sheets:

1. **Anda bisa melihat** pembukuan dari HP kapan saja, tanpa buka panel server.
2. **Tahu data mana yang terbaru.** Tab `Status#<nomor buku>` di sheet menunjukkan kapan
   terakhir sinkron dan berapa jurnal saat itu. Tidak perlu menebak "ini data yang mana".
3. **Pemulihan.** Kalau server hilang total, isi sheet bisa dimuat kembali menjadi
   database. Ini jalur kedua; jalur pertama tetap berkas `.abk` (lebih lengkap).

Kalau Sheets mati atau kredensialnya salah, **pembukuan tetap jalan normal**. Yang
hilang hanya salinan dan kemampuan memulihkan dari sheet.

**Satu hal yang perlu Anda tahu dari awal:** spreadsheet-nya **Anda** yang membuat
(sekali saja), bukan bot. Bukan karena bot malas — akun robot Google memang tidak
punya ruang penyimpanan sendiri, jadi Google menolak kalau bot yang membuat berkas.
Caranya ada di langkah 7, dan hanya butuh 2 menit.

---

## 1. Buat project di Google Cloud

1. Buka <https://console.cloud.google.com/>. Login dengan akun Google Anda.
2. Di bar atas ada pemilih project. Klik, lalu **New Project**.
3. Nama project: misalnya `pembukuan-fili`. Lokasi biarkan default. Klik **Create**.
4. Tunggu beberapa detik, lalu **pilih project itu** di pemilih project.

Yang harus terlihat: nama project Anda di bar atas, bukan "My First Project".

---

## 2. Aktifkan dua API

Bot butuh dua layanan Google: **Sheets** (untuk menulis tab) dan **Drive** (untuk
memeriksa dan membagikan berkas spreadsheet).

1. Buka <https://console.cloud.google.com/apis/library>.
2. Cari **Google Sheets API** → klik → **Enable**.
3. Kembali ke halaman library, cari **Google Drive API** → klik → **Enable**.

Yang harus terlihat: kedua halaman menampilkan tombol **Manage**, bukan **Enable**
(artinya sudah aktif). Kalau lupa langkah ini, bot akan menjawab
`api_belum_aktif` dan menyebut nama API yang kurang.

---

## 3. Buat "service account" (akun robot)

Ini akun khusus untuk bot, bukan akun Anda. Bot menulis ke Sheets **sebagai** akun
robot ini, lalu file-nya dibagikan ke email Anda supaya Anda bisa membukanya.

1. Buka <https://console.cloud.google.com/iam-admin/serviceaccounts>.
2. Klik **Create Service Account**.
3. Nama: `pembukuan-bot`. Klik **Create and Continue**.
4. Bagian "Grant this service account access to project" — **lewati saja**, klik
   **Continue**, lalu **Done**. Tidak perlu peran apa pun di project.
5. Di daftar, klik service account yang baru dibuat (emailnya seperti
   `pembukuan-bot@pembukuan-fili.iam.gserviceaccount.com`).

Yang harus terlihat: halaman detail service account dengan tab **Keys**.

---

## 4. Buat kunci JSON

1. Di halaman service account, buka tab **Keys**.
2. **Add Key** → **Create new key** → pilih **JSON** → **Create**.
3. Berkas `.json` otomatis terunduh. **Simpan baik-baik**, isinya kunci rahasia.
   Kalau hilang, buat kunci baru; jangan bagikan berkas ini ke siapa pun.

Isi berkas itu kurang lebih:

```json
{
  "type": "service_account",
  "project_id": "pembukuan-fili",
  "private_key_id": "...",
  "private_key": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n",
  "client_email": "pembukuan-bot@pembukuan-fili.iam.gserviceaccount.com",
  "client_id": "..."
}
```

Yang penting: `client_email` dan `private_key`. Itu yang dipakai bot.

---

## 5. Ubah jadi base64 (supaya tidak rusak di `.env`)

`private_key` berisi banyak baris baru. Kalau ditempel langsung ke `.env`, baris
barunya memecah variabel jadi beberapa baris dan kunci jadi tidak sah. Base64
menghilangkan masalah itu.

**Di Windows** (PowerShell), dari folder tempat berkas JSON tadi disimpan:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("pembukuan-fili-abc123.json")) | Set-Clipboard
```

Ganti nama berkasnya sesuai yang terunduh. Perintah itu menyalin hasil base64 ke
clipboard — tempel nanti di langkah 6. Bentuknya satu baris panjang huruf/angka
tanpa spasi.

**Alternatif tanpa PowerShell:** buka berkas JSON di Notepad, lalu jadikan **satu
baris** (hapus semua baris baru). Bot menerima JSON utuh juga, tetapi di dalam
`.env` JSON harus satu baris — kalau tidak, baris kedua dan seterusnya dianggap
variabel baru. Karena itu base64 tetap paling aman: hasilnya memang sudah satu
baris.

---

## 6. Isi lewat berkas `.env` (bukan tab Startup)

Di panel ini tab **Startup** tidak bisa diedit, jadi semua pengaturan dibaca dari
**berkas `.env`** di folder server. Berkas itu dibaca otomatis setiap kali server
menyala — tidak perlu menyentuh Startup sama sekali.

Caranya, semuanya lewat **File Manager** panel:

1. Buka File Manager, masuk ke `/home/container`.
2. Kalau belum ada `.env`: klik kanan **`.env.example`** → **Rename** → `.env`
   (kalau berkas berawalan titik tidak terlihat, aktifkan "Show hidden files").
3. Klik kanan `.env` → **Edit**, lalu isi baris-baris ini:

| Variabel | Nilai | Wajib? |
|---|---|---|
| `BUKU_SHEETS` | `true` | Ya, untuk menyalakan fitur |
| `GOOGLE_SA_JSON` | hasil base64 dari langkah 5 | Ya |
| `BUKU_SHEETS_MENIT` | `15` (sinkron tiap 15 menit). `0` = hanya lewat perintah chat | Tidak |
| `BUKU_SHEETS_BAGIKAN` | email Google Anda, mis. `nama@gmail.com` (pisah koma kalau lebih dari satu) | Disarankan |
| `BUKU_SHEETS_ID` | ID spreadsheet yang Anda buat sendiri (langkah 7) | Ya, untuk service account biasa |
| `BUKU_SHEETS_FOLDER_ID` | ID folder Drive tujuan (alternatif `BUKU_SHEETS_ID`) | Tidak |

4. **Save**, lalu **Restart** server.

Contoh tiga baris yang benar di dalam `.env` (satu baris per variabel):

```
BUKU_SHEETS=true
GOOGLE_SA_JSON=eyJ0eXBlIjoic2VydmljZV9hY2NvdW50Iiwi...
BUKU_SHEETS_ID=
BUKU_SHEETS_BAGIKAN=nama@gmail.com
```

`BUKU_SHEETS_ID` dibiarkan kosong dulu — diisi di langkah 7 setelah Anda membuat
spreadsheet-nya.

**Penting:** di dalam `.env` setiap variabel harus **satu baris**. Jangan tempel
JSON utuh yang berbaris-baris — di `.env` baris keduanya akan dianggap variabel
baru dan kuncinya rusak. Itu sebabnya langkah 5 memakai base64: hasilnya satu
baris panjang yang aman.

Catatan: `BUKU_ENABLED` harus sudah `true` (pembukuan menyala). Sheets menumpang
pada pembukuan; tanpa pembukuan tidak ada yang dicerminkan.

Mengunggah zip baru **tidak** menghapus `.env`, karena zip hanya berisi
`.env.example`. Tetap aman memperbarui aplikasi tanpa mengisi ulang kredensial.

---

## 7. Buat spreadsheet-nya (langkah yang wajib, sekali saja)

Setelah kredensial terbaca, langkah berikutnya **tidak bisa otomatis** — dan ini
bukan kesalahan pengaturan Anda.

**Kenapa:** akun robot (service account) tidak punya ruang penyimpanan di Google
Drive. Kalau bot mencoba membuat spreadsheet baru, Google menolak dengan pesan
"akun robot tidak punya tempat penyimpanan". Ini berlaku untuk semua orang yang
memakai service account, bukan cuma Anda.

Jadi berkasnya harus **Anda** yang buat, lalu bot diberi izin mengisinya.

### 7a. Buat spreadsheet kosong

1. Buka [sheets.new](https://sheets.new) di browser (harus login akun Google Anda).
2. Beri nama, misalnya `Pembukuan Fili`.
3. Klik **Bagikan** (kanan atas).
4. Tempel email robot dari hasil `cek status sheets`, contohnya:
   `pembukuan-bot@pembukuan-fili.iam.gserviceaccount.com`
5. Pilih peran **Editor**, hilangkan centang "kirim email", klik **Bagikan**.
6. Lihat URL di address bar:
   `https://docs.google.com/spreadsheets/d/1AbCdEf.../edit`
   Bagian `1AbCdEf...` itulah **ID spreadsheet**-nya.

### 7b. Beri tahu bot

Buka `.env` di File Manager, isi satu baris (boleh tempel URL utuh, bot mengambil
ID-nya sendiri):

```
BUKU_SHEETS_ID=1AbCdEfGhIjKlMnOpQrStUvWxYz
```

Save, lalu **restart** server.

### 7c. Jalankan sinkron

Kirim ke bot:

> sinkron sheets sekarang

Bot mengisi tab `Daftar` + empat tab per buku ke spreadsheet yang Anda buat, lalu mengirim
tautannya. Tidak ada spreadsheet baru yang dibuat — yang dipakai adalah berkas Anda.

**Alternatif (kalau ingin bot yang membuat berkasnya):** buat **folder** di Drive,
bagikan folder itu ke email robot sebagai Editor, lalu isi `BUKU_SHEETS_FOLDER_ID`
dengan ID folder (bagian setelah `/folders/` di URL). Bot membuat spreadsheet di
dalam folder itu. Ini lebih rapi kalau Anda punya banyak buku, tetapi jalur
`BUKU_SHEETS_ID` lebih pasti.

Yang harus terlihat di spreadsheet setelah sinkron:

| Tab | Isi |
|---|---|
| `Daftar` | peta buku: id, nama, pemilik, **keadaan**, jumlah jurnal, waktu sinkron terakhir, nama tab data |
| `Status#1` | kapan terakhir sinkron, jumlah jurnal, sidik data buku 1, nama/pemilik buku, id spreadsheet |
| `Buku#1` | daftar jurnal buku 1 yang bisa dibaca manusia (tanggal, keterangan, debit, kredit) |
| `Rekap#1` | rekap per bulan + saldo kas buku 1 |
| `_data#1` | data mentah buku 1 untuk pemulihan. **Jangan diedit.** |

Angka di belakang `#` adalah **nomor buku**, bukan urutan tab. Kalau Anda punya dua buku
(misalnya "Toko" dan "Pertanian") dan keduanya memakai spreadsheet yang sama, buku kedua
punya tab sendiri `_data#2`, `Buku#2`, `Rekap#2`, `Status#2`. Kedua buku **tidak saling
menimpa**; tab `Daftar` menunjukkan nomor mana milik buku apa.

Spreadsheet yang dibuat sebelum pembaruan ini hanya punya tab tanpa akhiran (`_data`,
`Buku`, `Rekap`, `Status`). Setelah sinkron berikutnya, tab itu **dipindahnamakan**
otomatis ke `#<nomor buku>`, bukan diduplikasi — jadi Anda tidak perlu memindahkan apa pun.

Sinkron berikutnya berjalan otomatis tiap 15 menit (kalau `BUKU_SHEETS_MENIT` diisi).
Kalau data tidak berubah, bot tidak mengunggah ulang — hemat kuota.

### 7d. Arti kolom `keadaan` di tab `Daftar`

Sejak 2026-12-14, `Daftar` memuat **semua** buku yang tabnya ada di spreadsheet, dan
menuliskan keadaannya. Tidak ada buku yang disembunyikan.

| `keadaan` | Arti | Bisa dipulihkan? |
|---|---|---|
| `lengkap` | Tab data ada, tab Status ada dan bersidik | Ya |
| `tanpa_status` | Tab datanya ada, tetapi `Status#N` tidak ada atau tanpa sidik | Tidak — isinya belum bisa diverifikasi. Jalankan sinkron supaya Status ditulis ulang |
| `kosong` | Tab datanya ada tetapi tidak memuat satu baris pun | Tidak |
| `yatim` | Tabnya masih ada, tetapi bukunya sudah tidak ada di database | Hanya lewat `rapikan_sheets` dengan `konfirmasi` |
| `arsip` | Tabnya sudah diganti nama berawalan `arsip_` | Tidak (memang disengaja) |

**Penting:** tab `Daftar` hanya **peta**, bukan sumber kebenaran. Sumber kebenarannya
adalah judul tab `_data#N` yang benar-benar ada. Kalau `Daftar` terhapus atau isinya
mengecil, bot membangunnya ulang dari tab yang ada — data buku tidak ikut hilang.

### 7e. Kalau `Daftar` terlihat tidak lengkap

Kirim ke bot:

> periksa sheets

Bot menampilkan setiap buku yang tabnya ada beserta keadaannya, plus catatan kalau ada
buku yang tabnya utuh tetapi tidak terdaftar. Kalau memang daftarnya tidak lengkap:

> bangun ulang daftar sheets

Yang dilakukan: menulis ulang tab `Daftar` dari tab yang benar-benar ada. Tab `_data`,
`Buku`, `Rekap`, `Status` **tidak disentuh sama sekali**. Ini aman dan boleh diulang.

Untuk buku `yatim` (sudah dihapus dari database tetapi tabnya masih ada), bot menanyakan
dulu. Dua pilihan:

- **arsipkan** — tab diganti nama menjadi berawalan `arsip_`. Isinya **tidak dihapus**,
  hanya tidak lagi dianggap buku hidup.
- **pulihkan** — buku dihidupkan kembali ke database dari isi tabnya. Tidak menimpa buku
  yang sudah ada; kalau nomor bukunya bentrok, dilewati dengan alasan.

Keduanya wajib Anda setujui lebih dulu; bot tidak melakukannya sendiri.

---

## 8. Kalau ada masalah

Bot selalu menyebut kode dan penjelasan. Artinya:

| Kode | Arti | Yang dilakukan |
|---|---|---|
| `mati` | `BUKU_SHEETS` belum `true` | Isi `BUKU_SHEETS=true`, restart |
| `kredensial_kosong` | `GOOGLE_SA_JSON` kosong | Isi dari langkah 5 |
| `kredensial_rusak` | JSON/base64 tidak terbaca | Ulangi langkah 5, tempel ulang base64 satu baris |
| `api_belum_aktif` | Sheets/Drive API belum diaktifkan | Ulangi langkah 2 |
| `kuota_penuh` | Akun robot tidak punya ruang Drive | Lakukan langkah 7 (buat spreadsheet sendiri, isi `BUKU_SHEETS_ID`) |
| `folder_tidak_siap` | Folder tujuan tidak bisa dipakai | Pastikan folder dibagikan ke email robot sebagai Editor |
| `tidak_ada_akses` | Spreadsheet ada tapi belum dibagikan | Bagikan spreadsheet ke email robot sebagai Editor (langkah 7a) |
| `tidak_ditemukan` | ID spreadsheet salah atau berkasnya dihapus | Periksa `BUKU_SHEETS_ID`, atau buat spreadsheet baru |
| `spreadsheet_hilang` | Spreadsheet yang pernah dipakai sudah tidak bisa dibuka | Bot **sengaja berhenti** dan tidak membuat berkas baru, supaya data tidak terpecah. Kalau `BUKU_SHEETS_ID` diisi, perbaiki nilainya di `.env`. Kalau tidak, pastikan dulu berkas lama memang hilang, lalu jalankan `rapikan_sheets` aksi `lupakan_spreadsheet` |
| `batas_laju` | Google menolak karena terlalu sering | Tunggu beberapa menit, coba lagi |
| `kredensial_salah` | Kunci ditolak Google | Kunci sudah dicabut/dihapus; buat kunci baru (langkah 4) |
| `jaringan` | Server tidak bisa menghubungi Google | Cek koneksi server, coba lagi |

---

## 9. Memulihkan dari Sheets (hati-hati)

Ini **bukan** langkah sehari-hari. Pakai hanya kalau database di server rusak atau
hilang dan Anda ingin kembali ke isi sheet.

1. **Pratinjau dulu** — chat: `pratinjau pulih sheets`. Bot membandingkan isi sheet
   dengan database sekarang dan memberi tahu mana yang lebih baru.
2. Kalau sheet **lebih tua** (jumlah jurnal di sheet lebih sedikit), bot **menolak**
   secara default. Ini pagar supaya data terbaru tidak hilang tanpa sadar.
3. Kalau Anda yakin: `pulihkan dari sheets`. Bot membangun database baru di tempat
   penampungan, memeriksa isinya, lalu meminta Anda **restart server**.
4. Saat restart, database lama **tidak dihapus**: disimpan sebagai
   `pembukuan.sebelum-pulih-<waktu>.db`. Jadi masih bisa kembali.

Yang tidak dipulihkan dari Sheets: memori chat (`agent.db`), `.env`, dan `auth_state/`.
Untuk itu gunakan paket `.abk`.

### 9b. Pemulihan otomatis saat server kosong

Kalau server baru di-reinstall atau `data/` hilang, tabel `pengguna` ikut kosong, sehingga
**tool Sheets tidak terpasang** dan `pulihkan dari sheets` tidak bisa dipakai. Untuk kasus
itu ada pemulihan otomatis saat boot. Isi `.env`:

```
BUKU_SHEETS=true
BUKU_SHEETS_AUTO_PULIH=true
WA_DEV_NUMBER=62812xxxxxxx      (harus nomor pemilik yang sama dengan di sheet)
```

Lalu restart. Saat start, bot memeriksa: kalau tabel `usaha` benar-benar kosong, ia membangun
database baru dari tab `_data`, memverifikasi sidiknya dengan tab `Status`, lalu menukarnya.
Database lama (kalau ada) disimpan sebagai `pembukuan.sebelum-pulih-<waktu>.db`.

**Panel yang benar-benar baru (belum ada `data/` sama sekali) juga bisa.** Bot mencari
spreadsheet dari `BUKU_SHEETS_ID` di `.env` kalau `data/sheets.json` belum ada, lalu menulis
penanda itu setelah pemulihan berhasil. Jadi cukup isi `.env` dan restart — tidak perlu
mengunggah `.abk` atau menyalin berkas apa pun.

Pagar yang berlaku (semua disengaja):

- Hanya `usaha` = 0 yang dianggap kosong. Buku yang baru dibuat tetapi belum dipakai
  **tidak** dipulihkan.
- Data yang Anda hapus lewat `reset_data` **tidak** kembali sendiri: reset menulis
  `data/ctl/jangan-pulih.json`. Hapus berkas itu kalau memang ingin memulihkan.
- **Beberapa buku sekaligus sekarang didukung**, asalkan semuanya ada di satu spreadsheet
  (buku yang menunjuk ke spreadsheet berbeda membuat bot menolak: `spreadsheet_ganda`). Bot
  menentukan ada berapa buku dari **judul tab** (`_data#N`) yang benar-benar ada, lalu
  memakai tab `Daftar` dan `Status#N` untuk nama/pemiliknya. Jadi `Daftar` yang hilang atau
  tidak lengkap tidak lagi membuat buku tertinggal. Kalau satu buku tabnya tidak lengkap,
  buku itu **dilewati dan dilaporkan**, buku lain tetap dipulihkan.
- Kalau tidak ada `data/sheets.json` **dan** `BUKU_SHEETS_ID` kosong, tidak ada yang bisa
  dipulihkan (`tanpa_penanda`). Isi salah satunya.
- `pemilik_jid` di sheet harus sama dengan `WA_DEV_NUMBER` untuk setiap buku yang dipulihkan.
- Tab `Status#<nomor buku>` harus punya `sidik`; sheet yang belum lengkap ditolak (buku itu
  dilewati, bukan menggagalkan semua).

Kalau pemulihan otomatis tidak jalan, alasannya tercetak di log sebagai
`[sheets] pemulihan otomatis tidak jalan (<kode>): <alasan>` — buka File Manager → `logs/`.

**Penting soal isi sheet:** karena sheet adalah salinan lengkap buku, tab `_data` ikut
memuat **semua** tabel buku — termasuk data gaji (karyawan, absensi, payroll) dan
**nomor rekening karyawan**. Ini disengaja: tanpa itu, pemulihan dari sheet akan
menghapus data gaji. Karena itu:

- Jangan bagikan spreadsheet ini ke siapa pun selain pemilik.
- Jangan jadikan sheet "public" atau "anyone with the link".
- Kalau ada karyawan/akuntan yang perlu melihat, buat spreadsheet terpisah untuk
  mereka, jangan pakai yang ini.

Nomor rekening **tidak** muncul di tab `Buku` atau `Rekap` (keduanya hanya jurnal dan
ringkasan). Ia hanya ada di `_data`, yang memang data mentah untuk pemulihan dan
sebaiknya tidak dibuka-buka.

---

## 10. Salinan `.xlsx` di WhatsApp dan bedanya dengan `.abk`

Selain menyimpan data ke Google Sheets, bot juga mengirim **berkas `.xlsx`** hasil ekspor
spreadsheet itu ke WhatsApp **pemilik buku**, tiap `BACKUP_XLSX_HARI` hari (default 2). Itu salinan
pembukuan Anda dalam bentuk yang bisa dibuka di Excel atau diimpor balik ke Google Sheets.
Mengaturnya: `BACKUP_XLSX_HARI` (1..30) dan `BACKUP_SIMPAN_XLSX` (berapa berkas disimpan di server,
default 8). Tidak perlu tindakan lain: begitu Sheets sudah jalan, salinan ini ikut berjalan.

| | Google Sheets | Berkas `.xlsx` di WhatsApp | Paket `.abk` |
|---|---|---|---|
| Isi | Satu spreadsheet: jurnal, akun, usaha, gaji, absensi, faktur | Sama dengan spreadsheet itu (ekspor) | **Semua** database memori agent + pengaturan |
| Cara lihat | Buka di HP, langsung terbaca | Buka di Excel / impor ke Sheets | Perlu dibuka dengan `BACKUP_PASSPHRASE` |
| Kapan terbaru | Tiap 15 menit | Tiap 2 hari | Tiap 2 hari (dibuat), dikirim sekali sehari |
| Kegunaan utama | Melihat & memulihkan pembukuan | Salinan pembukuan di luar server | Pemulihan ingatan agent kalau server hilang |

Ketiganya berjalan bersamaan. Sheets membuat Anda **tahu posisi data**; `.xlsx` adalah salinan
pembukuan di luar server; `.abk` menjadi jaring pengaman ingatan agent.

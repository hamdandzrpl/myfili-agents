# 2026-12-13 — Cermin Sheets memuat baris jurnal buku lain

## Gejala di panel

Pemulihan otomatis dari Google Sheets berhenti dengan pesan:

```
[auto-pulih] gagal: Data sheet melanggar relasi antar tabel (16 baris). Pemulihan dibatalkan.
```

Pemilik berkata tidak menyentuh spreadsheet sama sekali.

## Jawaban singkat

Bukan spreadsheet-nya, bukan pula "ada yang mengedit". **Kode kita** yang menulis isi
spreadsheet salah: tab `_data` untuk satu buku ikut memuat baris jurnal milik **buku lain**.
Saat sheet itu dipulihkan, baris-baris itu menunjuk induk yang tidak ada di sheet yang sama,
sehingga pagar `PRAGMA foreign_key_check` menolaknya. Pagar itu bekerja benar; yang salah
adalah isi sheet.

## Akar masalah

`src/buku/sheets/sinkron.ts` menyusun baris cermin lewat `barisUsaha()`. Urutan cabangnya:

1. `usaha` -> satu baris,
2. tabel yang punya kolom `usaha_id` -> disaring `WHERE usaha_id = ?`,
3. tabel anak tanpa `usaha_id` -> disaring lewat induk (`LEWAT_INDUK`),
4. sisanya -> **semua baris** (`SELECT * FROM tabel`).

`jurnal_baris` tidak punya kolom `usaha_id` (lihat `src/buku/db.ts`: kolomnya hanya
`jurnal_id`, `akun_id`, `debit`, `kredit`), tetapi **tidak terdaftar** di `LEWAT_INDUK`.
Jadi ia jatuh ke cabang 4 dan seluruh `jurnal_baris` dari semua buku masuk ke sheet satu buku.

Akibat berantai:

- Sinkron berhasil, sidiknya konsisten, tab `Status` tampak wajar — tidak ada tanda bahaya.
- Pemulihan membangun DB dari sheet itu, lalu `foreign_key_check` menemukan baris
  `jurnal_baris` yang `jurnal_id`-nya tidak ada di sheet -> ditolak.
- Angka **16** di panel cocok dengan jumlah baris jurnal buku lain saat itu.

Bukti lokal (dua buku dalam satu database):

```
DB total jurnal_baris: 22
BUKU 1: jurnal=3 jurnal_baris=22 (harusnya 6)   yatim=16
BUKU 2: jurnal=8 jurnal_baris=22 (harusnya 16)  yatim=6
```

Setelah perbaikan:

```
BUKU 1: jurnal=3 jurnal_baris=6  (harus 6)  yatim=0  -> BENAR
BUKU 2: jurnal=8 jurnal_baris=16 (harus 16) yatim=0  -> BENAR
```

## Perbaikan

`src/buku/sheets/sinkron.ts`

1. `jurnal_baris: { kolom: 'jurnal_id', induk: 'jurnal' }` ditambahkan ke `LEWAT_INDUK`.
2. Cabang "semua baris" tidak lagi menjadi default. Tabel tanpa `usaha_id` yang bukan tabel
   global sekarang **dilewati** dengan satu peringatan:
   `[sheets] lewati tabel <nama>: tidak punya usaha_id maupun induk penyaring.`
   Daftar putih `TABEL_GLOBAL` hanya berisi `kunci_job` (satu-satunya tabel yang memang tidak
   dimiliki satu buku).
3. Komentar di atas `LEWAT_INDUK` menjelaskan kenapa daftar itu wajib lengkap dan apa akibatnya
   kalau terlewat — supaya tabel baru tidak mengulang kesalahan yang sama.

`src/buku/sheets/pulihkan.ts`

Pesan galat `foreign_key_check` sekarang menyebut **tabel anak -> induk dan jumlahnya**, bukan
hanya total baris, dan menyarankan langkah konkret (sinkron ulang lalu pulihkan). Contoh:

```
Data sheet melanggar relasi antar tabel (16 baris): jurnal_baris -> jurnal (16).
Pemulihan dibatalkan. Jalankan sinkron_sheets dulu supaya sheet ditulis ulang dari database
yang sekarang, lalu ulangi pemulihan.
```

## Uji

`test/uji-sheets.mjs` bagian **14** (11 cek baru):

- buku kedua dibuat dengan `baru: true`, transaksi dicatat di buku kedua, lalu kembali ke buku
  pertama dan mencatat transaksi lagi;
- untuk **kedua** buku: jumlah `jurnal_baris` di cermin sama dengan jumlah baris milik buku itu
  di database, dan nol baris yatim;
- sinkron + `terapkanPulihSheet` buku pertama lolos (sebelum perbaikan ditolak
  `foreign_key_check`);
- database hasil pulih: `jurnal_baris` = 2 x `jurnal`, dan debit = kredit.

Bukti bahwa uji ini benar-benar menangkap bug: entri `jurnal_baris` di `LEWAT_INDUK` dihapus
sementara -> 4 cek GAGAL (`cermin:0` vs `harap:10`, dst). Dikembalikan -> 101 cek lulus,
0 gagal.

Suite penuh: **2657 LULUS / 0 GAGAL / 43 dilewati**. `npx vite build` sukses
(exit 1 hanya karena peringatan `MODULE_LEVEL_DIRECTIVE` yang sudah diketahui).

## Tindakan di panel

Sheet yang sekarang masih berisi baris buku lain. Urutannya:

1. Upload zip terbaru, unarchive (timpa), restart.
2. Jalankan `sinkron_sheets` (atau tunggu job `sheets-sinkron`) supaya tab `_data` **ditulis
   ulang** dari database yang benar. Sinkron hanya berjalan kalau sidik berubah; kalau perlu
   paksa, `sinkron_sheets` memakai `paksa: true`.
3. Baru pemulihan akan lolos. Sheet lama yang belum ditulis ulang tetap akan ditolak — itu
   memang disengaja, karena isinya memang tidak konsisten.

## Tambahan: kenapa langkah 2 di atas ternyata mustahil (2026-12-13 lanjutan)

Langkah "sinkron ulang dulu" **tidak bisa dijalankan** saat database kosong. Sinkron membaca
daftar buku dari database (`daftarUsaha()`); database kosong = daftar kosong = tidak ada yang
diunggah, tanpa log apa pun. Jadi urutan di atas hanya berlaku kalau database masih berisi data.
Di panel, database kosong **dan** sheet kotor, sehingga:

- pemulihan ditolak karena sheet memuat baris yatim,
- sinkron tidak bisa membersihkan sheet karena database kosong,
- dan tidak ada jalur ketiga.

Itu lingkaran mati: server tidak akan pernah bisa pulih sendiri, berapa kali pun di-restart.
Terbukti dari log panel 2026-12-13: dua boot (06:35 dan 06:36) menghasilkan pesan identik, dan
tidak ada satu pun baris `[sheets] ... tersinkron`.

### Perbaikan: baris yatim dibuang, bukan membatalkan seluruh pemulihan

`src/buku/sheets/pulihkan.ts`:

1. `buangAnakYatim()` — sebelum menyisip, setiap baris anak yang nilai kunci asingnya tidak ada
   di baris induk **dibuang** dan dicatat. Induk dibaca dari `PRAGMA foreign_key_list`, jadi tabel
   baru ikut terlindungi tanpa didaftarkan. Diulang sampai 3 putaran supaya cucu (mis.
   `payroll` → `payroll_baris`) ikut bersih saat induknya dibuang.
2. **Pagar pengganti** (penting, ini yang menjaga agar tidak jadi longgar): karena tab `Status`
   ditulis cermin versi lama yang ikut menghitung baris yatim, sidiknya tidak mungkin cocok lagi.
   Pembanding yang dipakai adalah hitungan yang benar-benar mengikat:
   - jumlah baris `_data` **sebelum** dibersihkan harus sama dengan `jumlah_baris_data` di
     `Status`;
   - jumlah baris `jurnal` harus sama dengan `jumlah_jurnal` di `Status`.

   Kalau ada baris sah yang hilang (sheet terpotong, seseorang menghapus baris), salah satu
   hitungan itu tidak cocok dan pemulihan **tetap ditolak**. Yang dimaafkan hanya baris yatim.
3. Hasil (`dibuang`) dilaporkan ke pemanggil: tool `pulihkan_dari_sheets` menambahkan satu
   kalimat ("N baris sisa cermin lama dibuang ..."), dan `boot.mjs` mencetak hal yang sama di log.

Uji `uji-sheets.mjs` bagian 15 diperluas (6 cek): sheet berisi baris yatim tetap bisa dipulihkan,
baris yatim tidak masuk database, baris sah tetap utuh (2 baris per jurnal), dan **baris sah yang
hilang tetap ditolak** dengan alasan yang menyebut jumlah baris.

Suite penuh: **2665 LULUS / 0 GAGAL**, `uji-sheets.mjs` 109 cek lulus, `npx vite build` sukses,
boot nyata `/healthz` 200.

## Belum diuji

- Belum diuji di panel dengan Google sungguhan.
- Belum dipastikan apakah kasus di panel memang dua buku atau satu buku + sisa baris lama;
  penyebab kodenya sama untuk keduanya.

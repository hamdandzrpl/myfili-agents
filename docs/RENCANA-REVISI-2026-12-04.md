# RENCANA REVISI — UX pembukuan (disusun 2026-12-04)

Dokumen ini adalah **rencana kerja untuk sesi-sesi berikutnya**, bukan catatan hasil. Setiap
sesi punya blok prompt siap tempel. Aturan main tetap `AGENTS.md`; dokumen ini hanya memecah
pekerjaan supaya tiap sesi kecil, bisa diuji, dan tidak saling menimpa.

## Masalah yang dilaporkan user

1. Pembuatan buku pembukuan terlalu ribet. User menamai usahanya "Pertanian" dan bot malah
   menanyakan jenis dagang/jasa/campuran dan status PKP.
2. Satu nomor ingin punya beberapa buku (pribadi + usaha) yang tetap terpisah.
3. Uji kirim 3 gambar: 2 tercatat, 1 (invoice kredit) ditanyakan. Model **tidak salah** —
   tidak ada tool untuk faktur/utang. Yang salah: alatnya belum ada dan bahasanya terlalu berat.
4. Model perlu jadi pemandu sedikit-sedikit, bukan menunggu ditanya.
5. Balasan model terlalu pendek dan tidak berstruktur; juga muncul `**tebal**` yang di WhatsApp
   tampil sebagai bintang mentah.
6. (Usulan baru) Kirim **dashboard keuangan sebagai gambar** setiap habis mencatat.

## Pembagian sesi (urut, satu sesi satu tujuan)

| # | Sesi | Berat | Menyentuh skema? | Kenapa urutan ini |
|---|---|---|---|---|
| A | Balasan & pemandu | ringan | tidak | Paling murah, langsung terasa, tidak berisiko |
| B | Setup satu langkah | ringan–sedang | tidak | Menghapus jargon; bergantung aturan bahasa dari A |
| C | Faktur utang/piutang | sedang | tidak | Menutup "belum dibukukan sebagai utang" |
| D | Dashboard PNG | sedang | tidak | Butuh data C supaya kartu "utang" ada isinya |
| E | Banyak buku per nomor | **berat** | **ya (migrasi)** | Refactor paling luas; terakhir, setelah ada cadangan |

Jangan gabungkan dua sesi dalam satu proses. Kalau satu sesi menemukan bug di luar lingkupnya,
catat di `artifacts/` dan serahkan ke sesi yang memilikinya.

Aturan umum semua sesi:

- Jalankan `test\jalankan-semua-uji.cmd` (12 berkas) sebelum dan sesudah; jangan menurunkan
  jumlah cek.
- Build wajib: `cmd /c sync.cmd` lalu `npx vite build` di `sandbox/`.
- Satu perubahan satu tujuan. `git -C flue diff` harus bisa dijelaskan baris per baris.
- Jangan mengubah angka, aturan pajak, atau gerbang peran tanpa diminta.
- Kalau butuh dependency baru: **berhenti dan tanya user** (kuota + `node_modules` 219 MB).

---

## SESI A — Balasan berstruktur + model jadi pemandu

**Prompt siap tempel:**

```text
Saya melanjutkan project Flue di workspace ini. Saya tidak membaca source, jadi jelaskan dalam
bahasa sederhana; jangan minta saya menilai kode.

Baca berurutan: AGENTS.md, docs/STATUS.md, docs/CODE-MAP.md, docs/RULES.md, docs/DECISIONS.md,
lalu docs/RENCANA-REVISI-2026-12-04.md bagian "SESI A".

Tugas sesi ini HANYA perbaikan gaya dan struktur balasan pembukuan. Ini sesi prompt, bukan sesi
fitur: idealnya yang berubah hanya src/agents/instruksi-buku.ts. Jangan menambah tool, jangan
mengubah skema, jangan menyentuh gaji.

Masalah nyata yang harus beres:
1. Model menulis **tebal** (dua bintang) dan hasilnya di WhatsApp tampil sebagai bintang mentah.
2. Balasan terlalu pendek: hanya inti, tanpa tawaran langkah berikutnya.
3. Model menanyakan beberapa hal sekaligus (PKP + jenis usaha + nama).
4. Model tidak memandu; menunggu ditanya.

Yang saya minta:
a. Tambahkan aturan format WhatsApp ke ATURAN_UMUM: tebal pakai SATU bintang (*teks*), tidak
   pakai **, tidak pakai #, tidak pakai tabel, tidak pakai daftar bernomor panjang. Maksimal
   satu emoji per paragraf (aturan lama dipertahankan).
b. Tambahkan aturan struktur balasan: (1) inti 1-2 baris, (2) rincian singkat maksimal 5 poin
   HANYA kalau perlu, (3) satu penutup berisi tawaran atau pilihan langkah berikutnya. Boleh
   lebih panjang kalau user minta rincian. Larang pembuka basa-basi seperti "Tentu!".
   Larang mengulang angka yang sudah ada di hasil tool.
c. Tambahkan aturan "satu pertanyaan per balasan". Kalau ada dua hal yang belum jelas, tanya
   yang paling penting dulu.
d. Tambahkan aturan pemandu: setelah pencatatan berhasil, sebut SATU langkah berikutnya yang
   relevan (mis. "mau saya kirim rekap hari ini?"). Saat buku baru dibuat, pandu maksimal 3
   langkah, jangan menyebut semua fitur. Jangan menawarkan fitur yang tidak diminta berulang.
e. Larang menyebut istilah pajak/teknis (PKP, NPWP, dagang/jasa/campuran, jurnal, debit, kredit,
   akun, database) kecuali user sendiri yang memakainya lebih dulu.

Cara membuktikan: tambah cek di test yang memeriksa isi prompt sistem (pola: lihat test
e2e-buku.mjs / stub-buku.mjs PROBE) bahwa aturan format, struktur, dan larangan jargon benar
masuk ke instruksi. Jangan menguji perilaku model sungguhan di sesi ini.

Selesai kalau: jalankan-semua-uji.cmd hijau dengan jumlah cek >= 1036 (sebut angka barunya),
vite build sukses, dan git -C flue diff hanya menyentuh instruksi + uji.
```

---

## SESI B — Setup buku satu langkah

**Prompt siap tempel:**

```text
Saya melanjutkan project Flue di workspace ini. Saya tidak membaca source; jelaskan sederhana.

Baca berurutan: AGENTS.md, docs/STATUS.md, docs/CODE-MAP.md, docs/RULES.md,
docs/RENCANA-REVISI-2026-12-04.md bagian "SESI B". Pastikan SESI A sudah selesai (aturan bahasa
dan "satu pertanyaan per balasan" harus sudah ada di instruksi).

Tugas: membuat pembuatan buku jadi SATU langkah untuk orang awam.

Masalah: untuk mulai mencatat, user harus melewati atur_usaha -> saldo_awal -> baru bisa
mencatat. Bot juga menanyakan jenis usaha dan status PKP ke user yang cuma mau mencatat jajan.

Yang saya minta:
1. atur_usaha: cukup "nama". Tambah parameter opsional saldo_awal (integer rupiah) dan
   akun_kas (nama akun kas, default Kas 1101). Kalau saldo_awal diisi, tool langsung mencatat
   saldo awal lewat jalur saldoAwal yang sudah ada (jangan menulis jurnal sendiri), dalam satu
   transaksi database. Balasannya harus menyebut: buku siap, saldo awal tercatat atau tidak,
   dan satu langkah berikutnya.
2. jenis_usaha, pkp, npwp TETAP ADA sebagai parameter (kompatibilitas), tapi instruksi melarang
   menanyakannya. Cukup tanya nama buku dan "uang di kas/bank sekarang berapa?".
3. atur_usaha tidak boleh dipanggil dua kali untuk buku yang sama; kalau sudah ada, perilaku
   sekarang dipertahankan.
4. status_setup: kalau saldo awal belum ada, sarannya harus satu kalimat sederhana, bukan
   daftar tool.

Jangan: mengubah COA, mengubah aturan jurnal, menghapus parameter lama, atau menyentuh gaji.

Bukti yang harus ada di uji: atur_usaha dengan nama saja berhasil; atur_usaha + saldo_awal
menghasilkan jurnal saldo_awal yang balance dan saldo kas benar; saldo_awal kedua ditolak;
nominal 0/negatif ditolak; nomor lain tidak bisa memakai tool ini setelah buku ada.

Selesai kalau: jumlah cek naik dari sesi sebelumnya, jalankan-semua-uji.cmd hijau, vite build
sukses, dan saya dikirimi 2 kalimat ringkas tentang apa yang berubah untuk user awam.
```

---

## SESI C — Faktur utang/piutang

**Prompt siap tempel:**

```text
Saya melanjutkan project Flue di workspace ini. Saya tidak membaca source; jelaskan sederhana.

Baca berurutan: AGENTS.md, docs/STATUS.md, docs/CODE-MAP.md, docs/RULES.md, docs/DECISIONS.md,
docs/RENCANA-REVISI-2026-12-04.md bagian "SESI C".

Tugas: menutup celah yang membuat model menjawab "invoice kredit belum dibukukan sebagai utang".
Itu jawaban yang BENAR secara akuntansi, tetapi alatnya memang belum ada. Jangan mengubah
perilaku model; tambahkan alat yang benar.

Yang saya minta:
1. Tool baru catat_faktur, ditaruh di file tool yang sudah memuat catat_transaksi dan
   catat_penjualan supaya konteksnya dekat. Parameter:
   - arah: 'utang' (kita beli kredit) | 'piutang' (kita jual kredit)
   - pihak: nama pemasok/pelanggan (teks pendek)
   - jumlah: integer rupiah
   - kategori: teks (resolusi lewat cariKategori yang sudah ada; untuk arah utang jenis 'keluar',
     untuk piutang jenis 'masuk')
   - tempo: opsional "YYYY-MM-DD"
   - tanggal: opsional, default hari ini WIB
   - keterangan, kunci_unik: opsional seperti tool lain
2. Jurnal yang ditulis (satu jurnal, satu transaksi database, lewat postingJurnal):
   - utang: akun kategori (mis. Persediaan 1301 atau Beban) DEBIT, Hutang Usaha 2101 KREDIT.
   - piutang: Piutang Usaha 1201 DEBIT, akun pendapatan kategori KREDIT.
   Keduanya tidak menyentuh kas.
3. Tool kedua untuk pelunasan: tambahkan mode di tool yang sama (mis. bayar: true dengan
   faktur_nomor) ATAU tool terpisah catat_pelunasan — pilih yang paling sedikit kode; yang
   penting: jurnalnya Kas <-> Hutang Usaha (utang) atau Kas <-> Piutang Usaha (piutang), dan
   status faktur berubah jadi lunas supaya tidak dibayar dua kali.
   Kalau butuh tabel status faktur, pakai migrasi user_version +1 dengan CREATE TABLE IF NOT
   EXISTS saja; jangan mengubah tabel lama.
4. Tambah kategori seed: 'Hutang' dan 'Piutang' (kalau perlu) supaya model tidak menebak akun.
   Seed hanya jalan untuk buku baru; buku lama tetap harus bisa memakai tool ini lewat nama akun.
5. Instruksi: kalau user menyebut faktur/nota/invoice dengan tempo atau kata "kredit", pakai
   catat_faktur, jangan catat_transaksi. Kalau ada yang belum jelas, tanya satu hal saja.

Jangan: memakai catat_transaksi untuk menulis utang, mengurangi kas pada saat faktur dibuat,
atau mengubah catat_transaksi/catat_penjualan yang sudah terbukti.

Bukti wajib di uji (uji baru, pola uji-hpp.mjs): saldo PER AKUN setelah setiap operasi, bukan
hanya debit = kredit — kas tidak berubah saat faktur dibuat; hutang/piutang bertambah tepat;
pelunasan mengubah kas dan mengurangi hutang/piutang tepat; pelunasan dua kali ditolak; periode
tertutup ditolak; kunci_unik idempoten; kategori tidak dikenal mengembalikan pilihan.

Selesai kalau: jalankan-semua-uji.cmd hijau dengan jumlah cek baru disebutkan, vite build sukses,
dan laporan di artifacts/ memuat angka saldo per akun sebelum/sesudah.
```

---

## SESI D — Dashboard keuangan sebagai gambar

**Prompt siap tempel:**

```text
Saya melanjutkan project Flue di workspace ini. Saya tidak membaca source; jelaskan sederhana.

Baca berurutan: AGENTS.md, docs/STATUS.md, docs/CODE-MAP.md, docs/RULES.md,
docs/RENCANA-REVISI-2026-12-04.md bagian "SESI D". Pastikan SESI C selesai (dashboard memuat
kartu utang/piutang).

Tugas: setiap habis mencatat, user menerima GAMBAR dashboard keuangan — seperti tampilan
website tapi berupa PNG. Ini usulan user, bukan permintaan wajib tiap transaksi; atur supaya
tidak spam.

Yang saya minta:
1. Modul baru src/buku/ekspor/dashboard.ts: bangun SVG lalu rasterkan dengan sharp, lebar 1080
   px, gaya kartu (rounded rect, angka besar). WAJIB memakai pola yang sudah ada di
   src/buku/ekspor/png.ts (font 'DejaVu Sans, Liberation Sans, Arial') — jangan menambah
   dependency baru dan jangan memakai puppeteer/canvas.
2. Isi dashboard (semua angka dari modul laporan yang sudah ada, JANGAN menghitung ulang):
   - Kartu: Kas/bank sekarang, Uang masuk hari ini, Uang keluar hari ini, Laba bulan ini.
   - Bar 7 hari terakhir: masuk vs keluar.
   - Donut: 5 kategori pengeluaran terbesar bulan ini.
   - Footer kecil: nama buku + tanggal WIB.
3. Pengiriman: lewat jalur berkas keluar yang sudah ada (tulisEkspor + antreBerkas), format PNG.
   Path tetap di dalam data/ekspor/<usaha_id>/.
4. Batas anti-spam (penting, ini yang mudah salah): kirim otomatis PALING BANYAK satu kali per
   satu pesan user yang berisi pencatatan, dan JANGAN dikirim kalau transaksinya gagal. Kalau
   user mencatat 5 transaksi sekaligus, tetap satu dashboard. Simpan penanda di tabel pengaturan
   atau pakai kunci_unik — jangan menambah dependency.
5. Tool baru/Kontrol: user harus bisa mematikan, mis. tool "dashboard" dengan parameter
   kirim: true|false (pilihan disimpan di tabel pengaturan), dan model wajib mengikuti pilihan
   itu. Default: nyala. Kalau user bilang "jangan kirim gambar terus", matikan.
6. Instruksi: sebutkan bahwa gambar sedang dikirim, jangan bilang "sudah diterima". Jangan
   memakai kata antrean/outbox.

Risiko yang harus dicatat di laporan, bukan disembunyikan: font bisa tidak ada di image panel
(teks jadi kotak — fallback: matikan dashboard lewat pengaturan), dan dashboard menambah beban
render (sharp) tiap pencatatan.

Bukti wajib di uji: PNG valid dan terbuka di Pillow (1080 px), angka di dashboard sama dengan
hasil laporan teks pada data yang sama, dashboard tidak terkirim saat tool gagal, dua pencatatan
berturut-turut hanya menghasilkan satu dashboard, dan mode mati benar-benar tidak mengirim.

Selesai kalau: jalankan-semua-uji.cmd hijau dengan jumlah cek baru, vite build sukses,
test/uji-model-nyata-*.mjs (model sungguhan) dicoba SEKALI untuk melihat model memanggil tool
yang benar, dan hasilnya dilaporkan apa adanya.
```

---

## SESI E — Banyak buku dalam satu nomor (pribadi + usaha)

**Prompt siap tempel:**

```text
Saya melanjutkan project Flue di workspace ini. Saya tidak membaca source; jelaskan sederhana.
Sesi ini yang paling berisiko karena menyentuh SKEMA DATA USER. Kerjakan pelan-pelan, jelaskan
dampaknya ke saya sebelum menyimpan file.

Baca berurutan: AGENTS.md, docs/STATUS.md, docs/CODE-MAP.md, docs/RULES.md, docs/DECISIONS.md,
docs/RENCANA-REVISI-2026-12-04.md bagian "SESI E".

Tugas: satu nomor WhatsApp boleh punya beberapa buku (mis. "Pribadi" dan "Pertanian") yang
datanya TETAP TERPISAH dan mudah dipilih model.

Kondisi sekarang yang mengunci: kolom usaha.pemilik_jid bertipe UNIQUE dan fungsi peranBuku()
di src/buku/akun.ts mengambil LIMIT 1 ORDER BY usaha_id ASC. Selama itu, satu nomor hanya bisa
punya satu buku.

Rencana yang saya setujui (boleh diubah kalau ada cara yang lebih sedikit kodenya, tapi
jelaskan dulu):
1. Migrasi user_version +1:
   - bangun ulang tabel usaha tanpa UNIQUE pada pemilik_jid (SQLite: buat tabel baru, salin
     data, rename; simpan id apa adanya supaya semua usaha_id di tabel lain tetap cocok),
   - tambah kolom tipe_buku ('usaha'|'pribadi', default 'usaha'),
   - tabel baru buku_aktif (jid, usaha_id) untuk mengingat pilihan terakhir.
   Migrasi WAJIB idempoten dan tidak boleh kehilangan satu baris pun.
2. peranBuku() membaca buku_aktif dulu; kalau kosong, pakai buku pertama milik nomor itu
   (perilaku lama). Semua tool tetap memakai usaha_id dari hasil ini — jangan mengubah tanda
   tangan fungsi tool lain.
3. Tool baru: daftar_buku (nama, tipe, saldo kas, mana yang aktif) dan pilih_buku (nama atau
   id). Keduanya hanya untuk nomor yang terdaftar. Karyawan tetap tidak boleh mengganti buku.
4. atur_usaha boleh membuat buku kedua, dengan tipe_buku. Buku pribadi boleh memakai COA yang
   sama (37 akun) — jangan bikin COA terpisah di sesi ini.
5. Instruksi: kalau user punya lebih dari satu buku dan menyebut hal yang bisa masuk dua-duanya,
   model WAJIB menyebut buku aktif dan menawarkan pindah. Jangan ganti buku diam-diam. Jangan
   memindahkan transaksi antar buku.
6. Isolasi wajib: laporan, buku besar, gaji, ekspor, dan jadwal harus tetap per buku. Jangan ada
   query yang lupa usaha_id.

Jangan: menghapus tabel/kolom berisi data, mengubah nomor jurnal yang sudah ada, atau membuat
jalur tulis jurnal kedua.

Bukti wajib di uji:
- Migrasi: buka salinan database lama (buat salinan di folder uji), jalankan migrasi, lalu
  bandingkan jumlah jurnal/baris/audit/akun/kategori/pengguna dan saldo kas SEBELUM vs SESUDAH.
- Dua buku untuk satu nomor: catat di buku A, laporan buku B tidak melihatnya; pindah buku
  mengubah hasil semua tool laporan; gaji dan ekspor ikut buku aktif.
- Nomor lain tidak bisa melihat atau berpindah ke buku orang lain.
- Perilaku lama (satu buku) tetap sama persis untuk database yang belum dimigrasi.

Sebelum menulis apa pun: buat cadangan data/pembukuan.db ke artifacts/, dan laporkan ke saya
rencana migrasinya dalam 5 kalimat sebelum eksekusi.

Selesai kalau: jalankan-semua-uji.cmd hijau dengan jumlah cek baru, uji backup/restore tetap
lolos, vite build sukses, dan laporan di artifacts/ memuat hasil perbandingan sebelum/sesudah
migrasi dalam bentuk tabel.
```

---

## Catatan lintas sesi

- Nomor `0t` di `docs/STATUS.md` (rate limit ekspor) makin relevan setelah SESI D: dashboard
  menambah satu file per pencatatan. Kalau nanti `data/ekspor/` tumbuh, bersihkan lewat job
  `rawat-db` — jangan tambah dependency.
- `docs/STATUS.md` harus diperbarui oleh **setiap** sesi; jangan biarkan hanya sesi terakhir
  yang menulis.
- Kalau satu sesi gagal di tengah: revert dengan `git -C flue checkout -- <file>` dan tulis
  temuannya di `artifacts/`. Jangan meninggalkan skema setengah jadi (SESI E).
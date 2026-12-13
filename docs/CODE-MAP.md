# PETA KODE — versi bahasa manusia

Untuk sesi baru yang belum membaca source. Tujuannya: tahu **fungsi tiap file** dan **di mana
mengubah**, tanpa harus paham framework dari nol.

## Konsep Flue 2.3.1 (cukup 5 poin)

1. **Agent = fungsi TypeScript** di file yang diawali direktif `'use agent'`. Fungsi itu
   mengembalikan **string instruksi** (system prompt). Fungsi dijalankan ulang tiap turn.
2. **Hook** dipanggil di dalam fungsi agent untuk memberi kemampuan: `useModel` (model),
   `useTool` (tool), `useSandbox`, `useSkill`.
3. **Identitas agent** = nama agent (`agentName`) + URL percakapan `/agents/<nama>/<id>`.
   Di project ini namanya `agent`, jadi route-nya `/agents/agent/<id>`.
4. **Build** memakai Vite + plugin `flue()` -> `dist/server.mjs`. Dependency seperti
   `@flue/runtime` **tidak dibundel**; dipasang dari npm saat `npm install`.
5. **Channel** (WhatsApp) hanya transport: terima pesan, kirim ke agent, balas apa adanya.
   Keputusan jawaban ada di model, bukan di kode channel.

## Alur satu pesan

```
WhatsApp masuk
  -> src/channels/whatsapp.ts (baileys)
  -> gabung pesan beruntun per JID (WhatsApp) -> satu body
  -> simpanArsip(jid, 'masuk', isi)          [memori.ts]  (per pesan, bukan per gabungan)
  -> createFlueClient(...).send({ kind:'user', body })
  -> POST /agents/agent/<jid> (Hono, src/server.ts)
  -> Flue runtime: session -> agent function -> model
     (instruksi agent menyertakan blokMemori(jid))
  -> (kalau model memilih tool) tool dijalankan
        ingat / cari_arsip / minta_hapus / cek_permintaan
        atau tool admin untuk nomor dev
  -> jawaban model
  -> simpanArsip(jid, 'keluar', jawaban)     [memori.ts]
  -> antreKirim(jid, jawaban) -> antrean kirim -> channel sesuai awalan JID
```

Alur notifikasi ke dev:

```
galat / permintaan hapus / ringkasan jadwal
  -> antreKeDev(teks)                         [notifikasi.ts]
  -> tabel outbox                             [memori.ts]
  -> prosesAntrean()                          [kirim/antrean.ts]
  -> transport per awalan tujuan              [kirim/transport.ts]
     @s.whatsapp.net / @lid / @c.us -> WhatsApp
```

Alur pengingat terjadwal:

```
user: "jam 19.30 ingatkan kasih makan kucing"
  -> model (instruksi memuat "Waktu sekarang" WIB) memanggil jadwalkan
  -> tabel tugas (status menunggu, waktu ISO UTC)
  -> src/jadwal.ts tiap menit: ambilTugasJatuhTempo
  -> panggilModel ke percakapan internal jadwal-tugas-<id>-<tanggal>
  -> antreKirim(jid, teks) + simpanArsip(jid, 'keluar', teks)
  -> antrean kirim (jeda per tujuan, gabung teks) -> WhatsApp
  -> sekali: status selesai; harian/mingguan: dijadwalkan ulang
```

## File demi file

| File | Fungsi | Kalau mau ubah |
|---|---|---|
| `src/agents/agent.ts` | Identitas agent + **instruksi** (kalimat "Kamu adalah...") + pemasangan tool (`useTool`). Ini yang menentukan gaya dan aturan jawaban. Tool pembukuan dipasang kondisional dari `BUKU_ENABLED` + `aksesBuku(jid)`. | Ubah string instruksi. Jangan taruh `if` untuk menebak maksud user. |
| `src/tools/search.ts` | Tool `web_search`: GET `https://s.jina.ai/<kueri ter-encode>` (Jina AI Reader), lalu pecah balasan Markdown jadi `judul`/`url`/`cuplikan`. Butuh `JINA_API_KEY`. | Ubah `PANJANG_CUPLIKAN` atau parser kalau format teks Jina berubah. |
| `src/tools/fetch.ts` | Tool `web_fetch`: GET `https://r.jina.ai/<url>` (Jina AI Reader), ambil `judul` + isi Markdown, potong di batas karakter. | Ubah batas karakter atau cara memisahkan judul dari isi. |
| `src/tools/http.ts` | Utilitas transport Jina: alamat `s.jina.ai`/`r.jina.ai`, header (`Authorization: Bearer`, `X-Retain-Images: none`), batas waktu, pembaca pesan error JSON. | Jarang disentuh; tidak berisi aturan jawaban. |
| `src/server.ts` | Route HTTP: `/healthz` dan `/agents/agent`. Kalau `AGENT_TOKEN` diisi, route `/agents/*` dikunci header `Authorization: Bearer`. | Tambah route kalau menambah agent. |
| `src/app.ts` | Wiring: pasang penangkap galat, nyalakan channel WhatsApp, nyalakan jadwal. | Hanya wiring; jangan taruh logika bisnis. |
| `src/db.ts` | Adapter penyimpanan Flue (`sqlite('./data/flue.db')`). Percakapan, submission, state. | Jangan dihapus; tanpa ini semua hilang saat restart. |
| `src/memori.ts` | Penyimpanan aplikasi di `data/agent.db`: fakta per nomor, arsip pesan + FTS5, permintaan hapus, outbox, galat, status job, **waktu kirim terakhir per tujuan (`kirim`)** dan **peta alamat kirim (`alamat_kirim`: identitas nomor -> alamat balas yang benar-benar bisa dipakai WhatsApp, mis. `@lid`)**. Semua fungsi sinkron. | Ini tempat skema dan query. Jangan taruh aturan jawaban. |
| `src/notifikasi.ts` | Pembungkus tipis antrean kirim: `antreKeDev`, `antreKirim`, `antreBerkas`, `pasangPengirim`, `pasangPengirimBerkas`, `prosesAntrean`. Juga `jidDev`, `devJid`, `devAktif`, `samarNomor` + `logNomorDev` (satu baris boot `[dev] nomor dev: 62812****789`). | Isi pesan disusun pemanggil; modul ini hanya menaruh di outbox. Aturan jeda/penggabungan ada di `src/kirim/antrean.ts`. |
| `src/kirim/antrean.ts` | Mesin antrean keluar: TANPA jeda tambahan per tujuan (`KIRIM_JEDA_MS` bawaan 0, hanya jalan darurat), gabung teks `\n\n` maks 4000 char, berkas tidak digabung, batas global 1/dt + 30/menit, tabel `kirim` untuk tahan restart. Berkas yang gagal 5x tidak hilang diam-diam: baris ditandai `terkirim` + `status='gagal_permanen'`, `galat_terakhir` disimpan, user dapat satu kalimat "silakan minta ulang", dan dev menerima SATU pesan lewat outbox (berkasnya tidak dikirim). | Satu-satunya tempat aturan jeda. Jangan menambah jalur kirim lain di channel. |
| `src/kirim/transport.ts` | Registry pengirim per awalan tujuan: `@s.whatsapp.net`/`@lid`/`@c.us` -> `whatsapp`. | Hanya memilih pengirim; tidak menyusun kalimat, tidak membaca berkas. |
| `src/log.ts` | `pasangPenangkapGalat()`: `observe()` + `uncaughtException`/`unhandledRejection`. `laporGalat()` untuk channel. Menyaring galat per-turn supaya tidak membanjiri dev. | Ubah di sini kalau ingin event lain dilaporkan. |
| `src/jadwal.ts` | Cron dalam proses tanpa dependency: 4 job perawatan, catch-up saat boot, kunci harian, `JADWAL_UJI` untuk uji. Juga memanggil `periksaJadwalBackup()` tiap menit (autobackup: harian/mingguan/bulanan/rawat) dan **pengirim pengingat buatan user**: tiap menit mengambil tugas jatuh tempo, menyusun kalimat lewat model (percakapan internal `jadwal-tugas-*`), lalu menaruhnya di `outbox`. Job yang butuh kalimat memanggil model lewat **route HTTP** (`createFlueClient` + `app.fetch`), bukan `dispatch()`. Kalau model gagal, kirim angka/instruksi apa adanya. | Job **tidak boleh** memakai `dispatch()`/`init()` — lihat DECISIONS. |
| `src/waktu.ts` | Utilitas waktu WIB: `formatWib`, `sekarangWib`, `tanggalWib` (YYYY-MM-DD WIB), `parseWaktuLokal` (input "YYYY-MM-DD HH:mm" dibaca WIB, bukan zona server; offset ISO dihormati; tanggal mustahil ditolak). | Ubah di sini kalau format waktu user berubah. Jangan pakai `new Date('...')` mentah untuk waktu lokal. |
| `src/tools/memori.ts` | Tool `ingat`, `beri_nama`, `cari_arsip`, `minta_hapus`, `cek_permintaan` + tool admin `daftar_permintaan`, `putuskan_permintaan`, `lihat_galat`, `kirim_ke_dev`. | `description` adalah tempat model belajar kapan tool dipakai. |
| `src/tools/ringkas.ts` | Helper `potongDaftar(hasil, kunci, maks)`: memotong daftar panjang di **salinan** output tool, menambah `baris_dipotong` + `catatan_baris`. Dipakai `buku_besar` (30 baris). | Jangan potong data sumber; ekspor file harus tetap lengkap. Penanda sengaja bukan `dipotong`/`jumlah_total` yang sudah dipakai tool lain. |
| `src/tools/jadwal.ts` | Tool `jadwalkan`, `daftar_jadwal`, `batal_jadwal`. Kode hanya memvalidasi waktu dan menyimpan; model yang menghitung tanggal dari "Waktu sekarang" yang ada di instruksi. | Jangan menambah parser bahasa ("jam 7 malam") di sini; itu tugas model. Validasi format saja. |
| `src/buku/db.ts` | Koneksi + skema `data/pembukuan.db` (usaha, buku_aktif, pengguna, akun, kategori, jurnal, jurnal_baris, audit, periode, nomor_urut, pengaturan, jadwal, gaji, faktur), migrasi `user_version` (kini 5), `denganTransaksi`, audit append-only, nomor urut, pengaturan. `migrasiUsahaMultiBuku()` membangun ulang tabel `usaha` tanpa `UNIQUE(pemilik_jid)` + kolom `tipe_buku`, menyalin **id apa adanya**, lalu `PRAGMA foreign_key_check`; idempoten lewat pemeriksaan kolom. Semua nominal integer rupiah. | Tambah tabel/kolom lewat migrasi; jangan hapus tabel/kolom yang berisi data. Rebuild tabel hanya untuk melepas constraint, dan harus menyalin id. |
| `src/buku/akun.ts` | Seed COA 37 akun + 23 kategori, resolver kategori/akun kas yang deterministik, `aksesBuku(jid)` untuk gerbang peran, dan pemilihan buku: `peranBuku()` membaca tabel `buku_aktif` dulu lalu jatuh ke buku pertama (perilaku lama), `daftarBukuMilik(jid)`, `pilihBuku(jid, { id, nama })`. Hanya buku milik nomor itu yang bisa dipilih; karyawan tidak bisa berpindah buku. | Tambah akun/kategori di `AKUN_SEED`/`KATEGORI_SEED`; jangan taruh aturan jawaban di sini. Semua tool tetap memakai `usaha_id` dari `peranBuku`/`aksesBuku`, jangan baca tabel `usaha` sendiri. |
| `src/buku/jurnal.ts` | Mesin jurnal double-entry: posting, cek balance, reversal, koreksi (pembalik + entri baru), `cekBalance`. Baris jurnal tidak boleh di-update/di-delete. | Koreksi lewat fungsi ini; jangan menghapus jurnal. |
| `src/buku/faktur.ts` | Faktur utang/piutang: `catatFaktur` (akun kategori <-> Hutang Usaha 2101 / Piutang Usaha 1201, **tanpa menyentuh kas**), `lunasiFaktur` (Kas <-> Hutang/Piutang, status jadi `lunas`), `bacaFaktur`, `fakturTerbuka`. Tabel `faktur`, `user_version = 4`. | Faktur kredit jangan pernah ditulis lewat `catat_transaksi`; kas hanya bergerak saat pelunasan. |
| `src/buku/periode.ts` | Tutup/buka periode dan `pastikanPeriodeTerbuka`. Buka kembali wajib alasan + audit. | Jangan longgarkan tanpa alasan/audit. |
| `src/buku/laporan.ts` | Hitung saldo kas, rekap harian/periode, **`pengeluaranPeriode()`**, laba rugi, neraca, arus kas, dan cari transaksi. Semua angka + `teks` laporan dibuat di sini. | Ubah logika hitung di sini; tool tidak boleh menjumlah sendiri. **"Pengeluaran terbesar" wajib memakai `pengeluaranPeriode()`** (akun lawan kas yang uangnya benar-benar keluar), bukan `labaRugi().beban_akun` yang hanya bertipe beban/hpp — pembelian persediaan (1301, tipe aset) dulu hilang sehingga dashboard berkata "Belum ada pengeluaran" padahal ada. |
| `src/buku/format.ts` | Format rupiah, tanggal panjang/pendek, periode, validasi tanggal, helper teks laporan. | Satu sumber format; jangan memformat angka di tool. |
| `src/buku/pengguna.ts` | Peran per nomor (`tambahPengguna`, `daftarPengguna`), normalisasi nomor Indonesia -> JID, `lihatUsaha`, `statusSetup` (checklist wajib/disarankan). | Tambah peran baru di `PERAN_DAPAT_DITAMBAH` + matriks tool di `agent.ts`. |
| `src/buku/administrasi.ts` | `saldoAwal` (multi-akun, selisih jadi Modal), `transferKas` (biaya admin opsional), `periksaBuku` (balance/yatim/ganda/minus), `backupBuku` (`VACUUM INTO` + retensi 30). | Operasi tulis tetap lewat `postingJurnal`; jangan bikin jalur tulis kedua. |
| `src/buku/dokumen.ts` | Satu struktur `Dokumen` (ringkasan + tabel + catatan + nama berkas) untuk semua format ekspor. Builder per jenis laporan. | Menambah jenis laporan = tambah builder di sini + entri di `bangunDokumen`. |
| `src/buku/berkas.ts` | Aturan path berkas keluar: wajib di `data/`, `realpath` diperiksa, `.db`/`data/backup/` diblokir, ekstensi vs jenis, batas 20 MB/5 MB, `tulisEkspor`. | Satu-satunya tempat aturan path; jangan longgarkan di tool/channel. |
| `src/buku/jadwal.ts` | Tabel `jadwal_buku` + `REGISTRY` jenis + `periksaJadwalBuku` + `jalankanJenisJadwalSekarang`. Kunci idempotensi di `kunci_job`. | Jenis baru = satu entri registry + satu handler; skema tidak berubah. |
| `src/buku/ekspor/xlsx.ts` | ExcelJS: sheet Ringkasan + satu sheet per tabel, angka sebagai angka, format ribuan, freeze/autofilter, plus **chart PNG ditempel di sheet Ringkasan**. | Angka dari `Dokumen`; jangan menghitung ulang di sini. Chart **wajib** pakai jangkar `tl`+`br`, bukan `tl`+`ext`: ExcelJS selalu menulis `editAs` pada `oneCellAnchor` dan openpyxl gagal membacanya. |
| `src/buku/ekspor/chart.ts` | `chartDonut()` + `chartBar()`: SVG -> sharp -> PNG lebar 720 px, 8 warna kategorikal, angka `rupiah()`. `pilihGrafik(dok)` memilih data dari `dok.ringkasan`/`dok.tabel` (laba_rugi -> donut beban, neraca -> donut aset, rekap_periode -> bar masuk/keluar, arus_kas -> bar kategori; rekap_harian & buku_besar tanpa chart). | `undefined` kalau data kosong/semua nol. ExcelJS tidak punya API chart — jangan cari `addChart`. Hanya dipakai XLSX. |
| `src/buku/ekspor/pdf.ts` | PDFKit: tabel + pagination + header berulang + footer "Halaman x/y". Teks dimampatkan (FlateDecode). | Uji teks PDF lewat pypdf, bukan `latin1`. |
| `src/buku/ekspor/png.ts` | SVG -> sharp -> PNG 1080 px, maks 25 baris per gambar. Font `DejaVu Sans, Liberation Sans, Arial`. | Risiko font di panel; fallback PDF. |
| `src/buku/ekspor/dashboard.ts` | Dashboard keuangan sebagai PNG 1080 px: 4 kartu, bar 7 hari, donut 5 beban terbesar, footer nama usaha + tanggal. Semua angka dari `saldoKas`/`rekapHarian`/`labaRugi` (tidak dihitung ulang). | Jangan menambah perhitungan akuntansi di sini; risiko font sama seperti `png.ts`. |
| `src/buku/dashboard.ts` | Pengaturan nyala/mati + penanda `dashboard_pending` (isi `<epoch>|<jid>`, kedaluwarsa 5 menit) + `kirimDashboardSekali` lewat `tulisEkspor` + `antreBerkas`. | Penanda harus diambil sekali per balasan; jangan panggil dari dua tempat. |
| `src/buku/ekspor/csv.ts` | CSV UTF-8 BOM + pemisah `;`, angka mentah + kolom Tampilan. | Untuk Excel Indonesia; jangan ganti ke `,`. |
| `src/buku/ekspor/zip.ts` | ZIP writer sendiri (CRC32 + deflate), nama entri `/`, traversal dibersihkan. | Tanpa ZIP64; batas 500 entri. |
| `src/buku/ekspor/laporan.ts` | Orkestrasi: `Dokumen` -> renderer -> `data/ekspor/<usaha>/` -> `HasilEkspor`. | Menambah format = tambah case di `render()`. |
| `src/tools/buku-admin.ts` | 17 tool: pengguna, lihat_usaha, status_setup, saldo_awal, transfer_kas, buku_besar, daftar_jurnal, tutup/buka buku, daftar_periode, periksa_buku, backup, panduan, jadwal. | Gerbang peran diulang di `run` (skema valibot hanya jalan di runtime). |
| `src/tools/buku.ts` | 14 tool inti: `atur_usaha`, **`daftar_buku`**, **`pilih_buku`**, `catat_transaksi`, **`catat_penjualan`**, `koreksi_transaksi`, `cari_transaksi`, `saldo_kas`, `rekap_harian`, `rekap_periode`, `laba_rugi`, `neraca`, `arus_kas`, `ekspor_laporan`. `atur_usaha` cukup `nama`; `baru` + `tipe_buku` membuat buku kedua; `saldo_awal` + `akun_kas` opsional mencatat saldo awal lewat `saldoAwal()` dalam transaksi yang sama dengan pembuatan buku (gagal -> rollback). `daftar_buku` menampilkan semua buku nomor ini + saldo kas + yang aktif; `pilih_buku` mengganti buku aktif dan menolak karyawan. Resolusi kategori/akun, validasi, output `ok`/`teks`. `catat_penjualan` menulis SATU jurnal empat baris (Kas debit omzet, Penjualan kredit omzet, HPP debit, **Persediaan** kredit); `hpp = 0` -> dua baris. Gerbang `saldo_minus` (`saldoSetelah` + `jawabSaldoMinus`) dipakai `catat_transaksi` dan `catat_penjualan`. Tool pencatatan yang berhasil memanggil `tandaiDashboard` (bukan untuk baris `sudah_ada`). | `description` adalah dokumentasi model; jangan menebak maksud user di kode. **Jangan** menulis HPP lewat `catat_transaksi` - lawannya akan menjadi Kas dan Persediaan tidak pernah turun. Tool baru tetap memakai `konteksKeuangan(jid)`/`aksesBuku(jid)` supaya otomatis mengikuti buku aktif. |
| `src/tools/dashboard.ts` | Tool `dashboard` (`kirim: true\|false`) untuk menyalakan/mematikan gambar ringkasan; pilihan disimpan di `pengaturan` (`dashboard_kirim`). | Jangan memanggil ini otomatis; hanya saat user minta. |
| `src/buku/impor.ts` | Berkas MASUK: `simpanBerkasMasuk` (path dibuat sistem di `data/masuk/<cap JID>/`, maks 5 MB, hanya CSV/XLSX), `ambilBerkasMasuk` (id dari sistem, bukan path dari model), `bacaDaftarKaryawan` (parser CSV `;`/`,` + XLSX via ExcelJS), `bacaRupiah`/`bacaTanggal` (integer rupiah; tanggal mustahil ditolak). | Jangan menerima path absolut atau `..`; `realpath` wajib diperiksa. Parser tidak boleh menulis ke database. |
| `src/buku/gaji.ts` | Mesin gaji: `tambahKaryawan`, **`tambahKaryawanBatch`**, **`periksaKonflikKaryawan`**, `ubahKaryawan`, `cariKaryawan`, `catatAbsensi`, `catatLembur`, `catatPinjaman`, `hitungGaji` (pratinjau, tidak menulis), `konfirmasiGaji` (payroll + jurnal dalam satu transaksi), `rekapGaji`, `buatKodeVerifikasi`, `verifikasiKode`, `ringkasKaryawan`. Tarif BPJS/PPh 21 estimasi sebagai konstanta di atas file. **Paket B (2026-12-06):** `karyawan.gaji_pokok` dipakai **GANDA** — tipe `bulanan` = gaji sebulan, tipe `harian` = **tarif harian** (gaji = tarif × hari hadir, tanpa potongan alfa). `gajiPokokPeriode()` memprorata **hanya bulan pertama** sejak `tanggal_masuk`. Tunjangan per hari hadir dibaca dari `pengaturan` kunci `tunjangan_harian` dan disimpan di `tunjangan_harian` (dipisah dari `tunjangan` tetap). `kena_bpjs = 0` mematikan BPJS karyawan **dan** pemberi. | Pratinjau **tidak boleh** menulis; finalisasi tetap lewat `postingJurnal`. Jangan pernah mengembalikan/melog `karyawan.rekening`. Batch: validasi semua baris dulu (atomik), konflik nama/nomor wajib `konfirmasi_timpa`. Karyawan `bulanan` tanpa prorata/tunjangan harian **wajib** menghasilkan angka yang sama persis seperti sebelum Paket B (ada uji regresinya). Kalau nanti ada kolom `tarif_satuan`, pindahkan tarif harian ke sana. |
| `src/buku/slip.ts` | `dokumenSlipGaji` (identitas, pendapatan, potongan, neto, terbilang, catatan estimasi) + `teksSlip` untuk chat. Memakai struktur `Dokumen` yang sama. | Slip **tidak memuat nomor rekening**; jangan menambahkannya. |
| `src/buku/ekspor/slip.ts` | `buatSlip(usahaId, dok, 'pdf'\|'png')`: render lewat `renderPdf`/`renderPng` lalu tulis ke `data/ekspor/<usaha>/`. | Format lain sengaja tidak didukung untuk slip. |
| `src/tools/gaji.ts` | 18 tool gaji: karyawan (`tambah_karyawan`, **`tambah_karyawan_batch`**, **`impor_karyawan`**, `ubah_karyawan` — termasuk `kena_bpjs`, `daftar_karyawan`), absensi, lembur, pinjaman, **`atur_gaji`** (pemilik: `gaji_hari_kerja`, `gaji_batas_upah_bpjs`, `tunjangan_harian` lewat `simpanPengaturan`), `jalankan_gaji`, `konfirmasi_gaji`, `rekap_gaji`, `ekspor_gaji`, `slip_gaji`, `kirim_slip`, `verifikasi_karyawan`, `slip_saya`, `pinjaman_saya`. | Gerbang peran diulang di `run`; `kirim_slip` wajib cek `terverifikasi`. `impor_karyawan` **tidak** menerima path — hanya `berkas_id` dari sistem. `jalankan_gaji` wajib mengirim `rincian` per baris supaya rumus karyawan harian/prorata terlihat sebelum finalisasi. |
| `src/buku/sheets/google.ts` | Klien Google tanpa dependency: JWT RS256 (`node:crypto`), cache token, `SheetsError` + peta galat (`api_belum_aktif`, `tidak_ada_akses`, `kuota_penuh`, `folder_tidak_siap`, `batas_laju`, `kredensial_salah`, `jaringan`, …), buat/info/pastikan tab, tulis/baca/kosongkan tab, Drive share/folder/pindah/upload, `folderIdSheets()`, `idSheetsDipaksa()`, `cekSpreadsheetMilikPemilik()`. | Jangan tambah dependency; semua lewat `fetch`. Kode galat dipakai model untuk menjelaskan, jadi jangan diganti jadi pesan bebas. **Service account tidak punya kuota Drive**: membuat spreadsheet baru selalu 403 `storageQuotaExceeded`, bahkan dengan folder yang dibagikan. Karena itu `BUKU_SHEETS_ID` (spreadsheet milik pemilik) adalah jalur utama; folder hanya memindahkan berkas yang sudah berhasil dibuat. |
| `src/buku/sheets/tab.ts` | Nama tab cermin: `TAB_DAFTAR` (`Daftar`), `tabData/tabBuku/tabRekap/tabStatus(id)` -> `_data#<id>` dll., `tabCermin(id)`, konstanta `*_LAMA` (tanpa akhiran, hanya untuk membaca sheet versi lama), `idDariTabStatus()` (judul `Status#12` -> 12). | Nama tab **wajib** memuat id buku: `tulisTab()` mengosongkan seluruh tab, jadi tab bersama = buku kedua menimpa buku pertama. Jangan pakai nama buku (bisa diubah/spasi/bentrok). |
| `src/buku/sheets/daftar.ts` | Tab `Daftar`: `JUDUL_DAFTAR`, `BukuDaftar`, `susunDaftar()`, `bacaDaftar(id, tabTersedia?)` (kembali `[]` kalau tab belum ada), `uraiDaftar()` (baris tak masuk akal dilewati), `daftarDariTab()` (cadangan: tebak buku dari judul `Status#<id>`). | Tab ini yang dibaca `auto-pulih.ts` untuk tahu ada berapa buku. Pemilik boleh menyuntingnya untuk membuang buku dari pemulihan otomatis. |
| `src/buku/sheets/data-tab.ts` | `uraiData(baris)` -> `{ perTabel, rusak }` untuk isi `_data` (kolom tabel/id/json). | Dipisah dari `pulihkan.ts` supaya `sinkron.ts` bisa membacanya tanpa impor melingkar (`pulihkan` -> `sinkron`). Jangan impor `pulihkan.ts` dari `sinkron.ts`. |
| `src/buku/sheets/sinkron.ts` | `URUTAN_PULIH` (induk dulu), `tabelCermin()` = `TABEL_SIDIK.pembukuan` + `nomor_urut` + `kunci_job`, `barisUsaha()` (usaha_id / lewat induk / global), `susunDataCermin()`, `sidikCermin()`, `sinkronUsaha()` (lewati kalau sidik sama), `sinkronSemua()`, `tautanSpreadsheet()`, `terakhirSinkron()`, `pastikanSpreadsheet()` (`BUKU_SHEETS_ID` -> penanda -> buat baru di `BUKU_SHEETS_FOLDER_ID`), `pemilikTabLama()` + `siapkanTab()` (migrasi tab lama, hanya kalau pemiliknya pasti buku ini), `tulisDaftar()`, `bukuDiSpreadsheet()`, `tabelGlobal()`. | `Status#<id>` **selalu ditulis paling akhir**. Jangan simpan penanda sinkron di tabel `pengaturan` (ikut sidik -> sinkron tak pernah "tidak berubah"). `BUKU_SHEETS_ID` diisi = **tidak boleh** membuat spreadsheet baru. **`LEWAT_INDUK` wajib memuat semua tabel anak** (`jurnal_baris` pernah terlewat -> sheet satu buku memuat baris buku lain -> pemulihan ditolak `foreign_key_check`); tabel tanpa `usaha_id` yang tidak terdaftar di sana maupun di `TABEL_GLOBAL` dilewati dengan peringatan. Jangan pindahnamakan tab lama tanpa memeriksa `pemilikTabLama`. |
| `src/buku/sheets/penanda.ts` | Penanda sinkron di berkas `data/sheets.json` (tulis atomik `.tmp` + rename). | Bukan di database; lihat alasan di `sinkron.ts`. |
| `src/buku/sheets/pulihkan.ts` | `akarRestoreSheets()` (saudara `BUKU_DB`), `uraiData()` (re-export dari `data-tab.ts`), `pratinjauPulihSheet(usahaId, { sheetId })`, `terapkanPulihSheet(usahaId \| usahaId[], { paksa, sheetId })` - pagar monoton (sheet lebih tua ditolak kecuali `paksa`), `pilihTab()` (tab per buku, cadangan `_data`/`Status` lama), `siapkanBuku()` (baca + periksa satu buku), `buangAnakYatim()` (baris anak tanpa induk dibuang + dicatat, induk dari `PRAGMA foreign_key_list`), `periksaHitungan()` (pagar pengganti saat ada baris dibuang), bangun DB staging dari SEMUA buku, `PRAGMA foreign_key_check` (pesan menyebut tabel anak -> induk), verifikasi `sidikDariDb()` per buku vs `Status#<id>`, `rencana.json` (`usaha_ids`, `sidik_per_buku`, `dilewati`) ditulis paling akhir, `adaRencanaPulihSheet()`. | Verifikasi sidik dihitung dari **database hasil**, bukan teks sheet, supaya kolom baru tidak menggagalkan pemulihan. Data sekarang tidak boleh disentuh; hanya `pulihkan-boot.mjs` yang menukar. `sheetId` opsional dipakai auto-pulih saat `data/sheets.json` belum ada. **Kalau ada baris yatim yang dibuang**, sidik Status tidak dipakai (Status versi lama ikut menghitung yatim); gantinya jumlah baris `_data` sebelum dibersihkan vs `jumlah_baris_data` dan jumlah `jurnal` vs `jumlah_jurnal` - baris sah yang hilang tetap ditolak. Buku yang sheetnya tidak lengkap **dilewati**, bukan menggagalkan semua. |
| `src/buku/sheets/auto-pulih.ts` | `autoPulihSheets()` dipanggil `boot.mjs` **sebelum** `pulihkan-boot.mjs`, hanya kalau `BUKU_SHEETS_AUTO_PULIH=true` dan `usaha` = 0. Sumber spreadsheet: `data/sheets.json`; kalau berkas itu tidak ada (panel fresh), jatuh ke `BUKU_SHEETS_ID` dan penanda ditulis ulang setelah staging terverifikasi. Daftar buku dari tab `Daftar` (`kandidatBuku`), periksa pemilik tiap buku, wajib ada sidik di `Status#<id>`, panggil `terapkanPulihSheet(usaha_ids, { sheetId })`, lalu `tutupBukuDb()`. Sheet tanpa `Daftar` jatuh ke `pulihkanSheetLama()`. | Hanya **menyiapkan** rencana; penukaran tetap di `pulihkan-boot.mjs`. Pagar `data/ctl/jangan-pulih.json` (ditulis `reset-boot.mjs` saat reset_data). Penanda yang menunjuk lebih dari satu spreadsheet ditolak `spreadsheet_ganda`. Kegagalan tidak boleh mematikan server (dibungkus try/catch di `boot.mjs`). |
| `src/buku/sheets/jadwal.ts` | `periksaJadwalSheets()` (slot `sheets-<tanggal>-<slot>`, toleransi 5 menit, lewati tick pertama saat boot kecuali `awal`), `jalankanSheetsSekarang()`. | Slot berbasis kunci supaya restart tidak menggandakan sinkron. |
| `src/tools/sheets.ts` | 4 tool **pemilik**: `status_sheets`, `sinkron_sheets` (`semua_buku`), `pratinjau_pulih_sheets`, `pulihkan_dari_sheets` (`paksa`), plus `ringkasSheetsUntukInstruksi()`. | Jangan pasang untuk karyawan: sheet memuat seluruh buku termasuk data gaji. |
| `src/agents/instruksi-buku.ts` | Blok aturan pembukuan per peran: pemilik/admin/akuntan, belum ada usaha, nomor tidak terdaftar, peran tidak berhak, **blok multi-buku** (jika nomor punya >1 buku: sebut buku aktif saat ambigu, larang pindah diam-diam, larang pindah transaksi antar buku), dan **blok gaji** (`blokGaji`) berisi aturan keras gaji + nama buku aktif. `ATURAN_BALASAN` (format WhatsApp satu bintang, struktur inti/rincian/penutup, satu pertanyaan per balasan, pemandu, larangan jargon) dipakai di `ATURAN_UMUM` **dan** `blokBukuBelumAda`. | Aturan bisnis ke model ada di sini, bukan di kode tool. Kalau mengubah gaya balasan, ubah `ATURAN_BALASAN` — jangan menyalinnya ke dua tempat. |
| `src/backup/salinan.ts` | Salinan konsisten tiap DB tanpa menghentikan proses: `VACUUM INTO` dari koneksi readOnly terpisah; fallback salin `.db`+`-wal`+`-shm`. Sesudah itu `quick_check` + hitung baris tabel kunci. `jalurDb()` menghormati `MEMORI_DB`/`BUKU_DB`. | Gagal `quick_check` -> lempar, jangan pernah anggap paket sah. `flue.db` dipegang runtime Flue, jadi hanya boleh dibaca lewat koneksi readOnly baru. |
| `src/backup/enkripsi.ts` | Format `BKP1`: `[4 "BKP1"][16 salt][12 IV][ciphertext][16 tag]`, scrypt N=2^15/r=8/p=1 -> AES-256-GCM. Kunci dari `BACKUP_PASSPHRASE`, kalau kosong kunci acak `data/.backup-key`. | Frasa salah / ciphertext diubah -> GCM menolak. Jangan ganti format tanpa menaikkan `VERSI_PAKET`. |
| `src/backup/paket.ts` | `buatPaket({mode, media})` untuk `ringkas`/`lengkap`/`folder` (+media), manifest (versi, mode, `dengan_auth`, skema, sha256 tiap berkas, hitung baris DB), `bacaZip`, `verifikasiPaket` (sha256 + `quick_check` + tolak entri tak tercatat), `daftarPaket`, `rawatPaket` (retensi; paket terbaru tak pernah dibuang), `ukuranTeks` (KB di bawah 1 MB), `jalurUnik()` (akhiran `-2`, `-3`, … kalau nama sudah terpakai). | Urutan wajib **tulis -> verifikasi -> baru hapus**. `lengkap` wajib `BACKUP_PASSPHRASE`. `folder` tanpa enkripsi dan tanpa `auth_state`. Jangan menaikkan `VERSI_SKEMA_APLIKASI` tanpa migrasi. Stempel hanya sampai **detik**: `jalurUnik()` wajib dipakai supaya paket kedua di detik yang sama tidak menimpa yang pertama. |
| `src/backup/tujuan.ts` | Antarmuka `TujuanBackup {nama, siap(), kirim()}`; `lokal` selalu siap. `daftarTujuan()` membaca `BACKUP_TUJUAN`; `buatTujuan()` hanya mengenal `lokal` (tujuan luar sudah dihapus). | Kegagalan kirim **tidak** menghapus paket lokal. Tujuan tak dikenal diabaikan, bukan menggagalkan backup. |
| `src/backup/kirim-wa.ts` | Satu-satunya jalan paket backup keluar lewat WhatsApp: `periksaPaketBackup` (hanya pola `backup-ringkas-<stamp>.abk`, wajib di dalam `data/backup/`, tolak symlink keluar, maks 20 MB `BATAS_DOKUMEN`), `antrePaketBackupWa` (wajib `BACKUP_PASSPHRASE` + `WA_DEV_NUMBER`), `kabarBackup` (pesan teks tanpa berkas). `jenis: 'backup'` diterima transport WhatsApp dengan aturan sendiri. | **Mode `lengkap` tidak pernah dikirim** (memuat `auth_state/` = kredensial sesi bot). Tanpa passphrase paket tidak berguna kalau server hilang, jadi ditolak. Kegagalan kirim bukan kegagalan backup. |
| `src/backup/jadwal.ts` | Lima job (`backup-harian` ringkas/`BACKUP_SIMPAN_RINGKAS`, `backup-mingguan` Minggu 02:30 lengkap/4, `backup-bulanan` tgl 1 03:00 lengkap/3, `rawat-backup` 04:00, `backup-kirim` tiap 2 jam lewat `setiapJam`), kunci periode (`<nama>:<tanggal>` atau `<nama>:<tanggal>T<jam>`), penjaga disk <500 MB, `periksaJadwalBackup` dipanggil `src/jadwal.ts` tiap menit. **`BACKUP_JAM_PAKET` (default 24)**: 24 = `backup-harian` 02:00 sekali sehari (perilaku lama); 1..23 = job yang sama lewat `setiapJam` (slot 00:00, N:00, 2N:00). `BACKUP_SIMPAN_RINGKAS` (default 7, batas 3..72) mengatur retensi ringkas. `logKonfigurasiBackup()` mencetak satu baris saat boot. Tiap paket terverifikasi -> `kabarBackup` (teks saja). | Tanpa panggilan model. Kunci ditulis **setelah** job selesai. Disk kurang -> batal + kabari dev. Jangan tambah jalur kirim berkas kedua di sini. |
| `src/backup/kirim-berkala.ts` | `kirimBerkala()`: satu paket `ringkas` utuh per putaran, lewati `lengkap`/`folder`/`.rusak`, wajib `BACKUP_PASSPHRASE` + `WA_DEV_NUMBER`, run pertama menandai paket lama `dasar`, `>20 MB` -> `terlalu_besar` + satu pemberitahuan, baris `antre` basi >6 jam -> `gagal` dan berhenti di 3 percobaan dengan satu pemberitahuan. `namaPaketDariJalur()` dipakai channel untuk menandai `terkirim`. | Status disimpan di tabel `backup_terkirim`, bukan memori: restart tidak boleh mengirim ulang. `terkirim` ditulis di channel sesudah `sendMessage` sukses. |
| `src/backup/impor-abk.ts` | `simpanPaketMasuk()` untuk `.abk` dari WhatsApp dev: nama wajib `backup-(ringkas\|lengkap\|folder)-YYYYMMDD-HHMMSS.abk`, 1..20 MB, kepala `BKP1`, simpan ke `data/backup/` dengan `flag: 'wx'` (nama bentrok -> `-2`, `-3`). `keteranganPaketMasuk()` menyusun teks untuk model. | Hanya nomor dev (gerbangnya di `src/channels/whatsapp.ts`). Jangan melonggarkan pola nama: nama bebas berarti paket asli bisa tertimpa. |
| `src/backup/impor-folder.ts` | `imporFolder()` untuk paket di `data/import/`: validasi lewat `validasiPaket()` (aturan yang sama dengan WhatsApp), `.abk` biasa dipindah ke `data/backup/` tanpa menimpa, berkas ditolak dipindah ke `data/import/ditolak/` + `.alasan.txt` (tidak dihapus). Hanya `*.abk.pulihkan` memicu pemulihan, dan **wajib** paket `lengkap` pengaman terverifikasi dulu (gagal -> batal). | Dipanggil `boot.mjs` sebelum `pulihkan-boot.mjs`. Jangan melonggarkan `.pulihkan`: tanpa penanda eksplisit, satu berkas salah taruh bisa menimpa data produksi. |
| `src/backup/pulihkan.ts` | Dua tahap: `rencanaPulihkan` (verifikasi paket, tolak skema masa depan, pratinjau baris backup vs sekarang, kode 6 angka 10 menit di `data/ctl/konfirmasi.json`) dan `terapkanPulihkan` (kode sekali pakai, ekstrak ke `data/restore/<stamp>/` + penanda `data/restore/rencana.json`). | **Jangan** menyentuh database hidup di sini. Nama entri wajib lewat `namaEntriAman`/`namaStaging`. |
| `pulihkan-boot.mjs` | Dipanggil `boot.mjs` sebelum `dist/server.mjs`. Tidak ada `data/restore/rencana.json` -> selesai. Ada -> `data/` di-rename ke `data.sebelum-pulih-<stamp>/` **di samping** data/, isi staging disalin, auth ditukar kalau `dengan_auth`, tulis `laporan.json`. Gagal -> data lama dikembalikan. | Folder cadangan **tidak boleh** di dalam `data/` (rename ke subdirektori sendiri = EINVAL). Kegagalan tidak boleh mematikan server. |
| `src/tools/backup.ts` | 4 tool admin: `backup_paket`, `daftar_backup`, `rencana_pulihkan`, `terapkan_pulihkan`. Gerbang `jidDev()` diulang di `run`. | `backup_sekarang` yang lama tetap milik pembukuan (satu DB). Jangan campur keduanya. |
| `src/backup/reset.ts` | Reset keras: `rencanaReset` (kode 6 angka 10 menit + pratinjau `ringkasHilang`), `siapkanReset` (frasa `HAPUS SEMUA DATA` + kode + backup `lengkap` wajib & harus lolos verifikasi + batas 1x/24 jam lewat `data/ctl/reset-terakhir.json`), `rawatSampah` (buang `data.sampah-*` > 7 hari). **Tidak** memindahkan data; hanya menulis `data/ctl/reset-diminta.json`. | Urutan gerbang jangan dilonggarkan. Backup gagal = reset batal. Frasa literal, bukan "ya". |
| `reset-boot.mjs` | Dipanggil `boot.mjs` sebelum `dist/server.mjs`. Ada `data/ctl/reset-diminta.json` -> `data/` di-rename ke `data.sampah-<stamp>/` **di samping** data/, `data/` baru kosong, catat `reset-terakhir.json` + `reset-laporan.json`. `auth_state/` tidak pernah disentuh. | Stamp divalidasi `^\d{8}-\d{6}$`; folder sampah yang sudah ada = batal. Sama seperti pemulihan: jangan taruh sampah di dalam `data/`. |
| `jaga-boot.mjs` | Berjalan sebelum build. `catatBoot` menulis `data/ctl/boot.json {terakhir, beruntun}` (proses hidup < 90 dtk lalu mati -> `beruntun++`); `batalkanAksiMenggantung` memindah `aksi.json` yang tertinggal ke `aksi-batal.json`; `matiDiminta` membaca `mati.json`. | Jangan menaikkan `BATAS_BOOT_LOOP` tanpa alasan: 3 kali mati cepat = devtools restart dimatikan. |
| `src/laju.ts` | Batas laju jendela 1 jam di `data/ctl/laju.json`: backup 20, pulihkan 3, restart 5, matikan 5, bersihkan 5. `catatLaju` melempar `LajuError` saat jatah habis; `sisaLaju` untuk `status_sistem`. | Dicatat **setelah** gerbang lain lolos, supaya penolakan alasan kosong tidak menghabiskan jatah. Reset otomatis membuang berkas ini karena seluruh `data/` pindah. |
| `src/devtools/status.ts` | `statusSistem()` (uptime, RAM, DB + jumlah baris, WA, job terakhir, mtime build, sisa disk, jatah aksi) dan `diagnosa()` (`PRAGMA quick_check` per DB, outbox menumpuk, galat 24 jam, `auth_state`, daftar **nama** env yang terisi). Hanya membaca. | **Jangan** pernah mengembalikan nilai env: hanya nama. Nilai berisi API key. |
| `src/devtools/aksi.ts` | `restartServer` (hitung mundur 30-300 dtk, alasan wajib, ditulis ke `data/ctl/aksi.json`), `batalkanRestart`, `matikanServer` (tulis `mati.json`), `statusBoot`, `laporkanAksiDibatalkan`. Boot loop / aksi menggantung ditolak. | Hitung mundur **harus** tertulis di berkas, bukan hanya `setTimeout`: proses yang mati di tengah harus membatalkan, bukan melanjutkan. |
| `src/devtools/berkas.ts` | `pratinjauBersih(hari)` (data/masuk + data/ekspor lebih tua dari N hari, kode 10 menit di `data/ctl/bersih.json`) dan `hapusBersih(kode)` (hanya berkas yang tercatat di pratinjau, path wajib di bawah kedua folder itu). | Pratinjau wajib; kode salah/kedaluwarsa tidak menghapus apa pun. Jangan longgarkan pemeriksaan path. |
| `src/tools/devtools.ts` | 9 tool admin: `status_sistem`, `diagnosa`, `pemakaian_token`, `rencana_reset`, `reset_data`, `restart_server`, `batal_restart`, `matikan_server`, `jalan_job`, `bersihkan_berkas`. Dipasang hanya kalau `DEVTOOLS_ENABLED` nyala **dan** nomor dev; gerbang `jidDev()` diulang di `run`. | Kode tidak menyusun kalimat; model yang menjelaskan. Jangan tambah tool pengubah `.env` atau shell bebas. |
| `src/channels/whatsapp.ts` | Transport WhatsApp: pairing/QR, terima pesan **dan gambar**, **normalisasi JID masuk** (`identitasPesan`: `@lid` + `key.senderPn` -> `<nomor>@s.whatsapp.net`; balasan tetap ke JID asli lewat field `balas`), **unduh dokumen CSV/XLSX** ke `data/masuk/` (maks 5 MB, hanya saat `BUKU_GAJI` nyala), **terima paket `.abk` dari nomor dev** (`terimaPaketBackup` -> `simpanPaketMasuk`, hasilnya jadi keterangan teks untuk model), baca **pesan yang di-reply** (`contextInfo.quotedMessage`), tampilkan **indikator mengetik**, simpan **arsip** masuk/keluar, **gabung pesan masuk beruntun per JID** (`buatPenampung`, `KIRIM_GABUNG_MS`, batas keras 12 dtk), panggil agent, serahkan balasan ke **antrean kirim**, potong pesan panjang di pengirim, pasang pengirim saat socket siap, kirim berkas `jenis: 'backup'` lewat `periksaPaketBackup` lalu **`tandaiBackupTerkirim`** sesudah sukses. | Hanya untuk urusan transport. Jangan parsing perintah/kata kunci. Jangan panggil `sock.sendMessage` untuk balasan agent - lewat antrean. Identitas (`jid`) untuk sesi/DB; pengiriman ke alamat yang dicatat `simpanAlamatKirim` dan dibaca `alamatKirim` (SEMUA jalur keluar: teks, berkas, gambar). |
| `src/provider.ts` | Model **hanya** lewat endpoint OpenAI-compatible sendiri (`CUSTOM_BASE_URL` + `CUSTOM_MODEL` + `CUSTOM_API_KEY`); tidak ada fallback ke provider bawaan Pi. `CUSTOM_VISION=true` menambahkan modality `image`. | Biasanya cukup lewat `.env`; edit file hanya kalau menambah provider. |
| `boot.mjs` | Entry produksi: pasang `catat-log.mjs`, muat `.env` lewat `baca-env.mjs`, samakan `PORT` dengan `SERVER_PORT`, jalankan `reset-boot.mjs`, `imporFolder()` (`data/import/`), `autoPulihSheets()`, lalu `pulihkan-boot.mjs`, **sebelum** import `dist/server.mjs` (pemulihan harus selesai sebelum `flue.db` dibuka runtime). Cetak `[boot] memuat dist/server.mjs...`, lalu impor server dalam try/catch: gagal -> galat dicetak lengkap + `process.exit(1)`. | Jangan diubah tanpa alasan; ini kontrak Pterodactyl. Urutan impor -> pemulihan -> server **wajib**. Impor, reset, dan auto-pulih dibungkus try/catch: gagal tidak boleh mematikan server. **Try/catch pada import server jangan dilepas**: tanpa itu galat impor ditelan handler `catat-log.mjs` dan proses keluar kode 0 tanpa pesan (`artifacts/2026-12-12-boot-mati-diam-diam.md`). `src/` ikut upload karena boot mengimpornya. |
| `catat-log.mjs` | Dipasang paling awal oleh `boot.mjs`. Semua console disalin ke `logs/app-YYYY-MM-DD.log` + baris mirip galat ke `logs/galat-YYYY-MM-DD.log` (rotasi 5 MB, simpan 7 hari, rahasia disamarkan). `uncaughtException`/`unhandledRejection` -> `[fatal] ...` ke berkas **dan** stderr asli; `process.on('exit')` menulis `=== proses berhenti (kode N) ===`. | Kegagalan menulis log tidak boleh menjatuhkan app (semua try/catch). **Jangan** menghapus penerusan ke stderr: tanpa itu penyebab crash saat boot hanya terlihat di berkas, console panel tampak mati diam-diam. Diuji `test/uji-boot-galat.mjs` (13 cek). |
| `baca-env.mjs` | `uraiEnv(isi)` + `muatEnv(jalur, env)` untuk berkas `.env`. Komentar/baris kosong dilewati, kutip dibuang, `KEY=value` pertama menang, dan nilai yang sudah ada di `process.env` **tidak** ditimpa (`??=`). Berkas tidak ada = bukan galat. | Tab Startup panel **terkunci**, jadi `.env` satu-satunya jalan konfigurasi. **Wajib ikut zip** (`$wajib` di `pack-upload.ps1`); tanpa berkas ini `boot.mjs` gagal `ERR_MODULE_NOT_FOUND`. Diuji `test/uji-env.mjs` (26 cek). |
| `duplikat-workspace.ps1` / `.cmd` | Klon seluruh workspace ke `..\<nama>` untuk klien baru. Melewati `node_modules`, `.git`, `fl.zip`, `.env`, `auth_state`, `dist` -> 13 MB. `-IkutkanRahasia` untuk cadangan pribadi. | Jarang disentuh; hanya untuk duplikasi. |
| `vite.config.ts` | Build: plugin `flue()`. | Jarang disentuh. |
| `package.json` | Dependency + script `start`/`main`. | Menambah dependency harus dengan izin user. |
| `package-lock.json` | Versi terkunci. | Jangan diedit tangan; hasil `npm install`. |
| `.npmrc` | `ignore-scripts=true` + `allow-git=all`. | Jangan hapus; tanpa `allow-git`, install server gagal. |
| `dist/` | Hasil build. | **Jangan diedit tangan.** Dibangun ulang di sandbox. |
| `test/stub-openai.mjs` | Stub model [OI]-compatible untuk uji tanpa API key: meminta `web_search`, lalu `web_fetch`, lalu membalas teks. | Jalankan `node test/stub-openai.mjs 4011`, arahkan `CUSTOM_BASE_URL` ke `http://127.0.0.1:4011/v1`. |
| `test/uji-jina.mjs` | Uji tool internet tanpa jaringan: `fetch` diganti stub yang membalas bentuk respons nyata Jina. Menguji parser, header, status error, klasifikasi `keadaan`, dan bentuk output. | `node test/uji-jina.mjs` dari `sandbox/`. Tidak butuh `JINA_API_KEY`. |
| `test/uji-typing.mjs` | Uji indikator mengetik dengan socket palsu: `composing` terkirim, `paused` saat selesai, interval berhenti, error presence tidak melempar. | `node test/uji-typing.mjs` dari `sandbox/`. Tidak butuh WhatsApp. |
| `test/uji-antrean-kirim.mjs` | Uji antrean keluar: gabung teks, jeda per tujuan, berkas tidak digabung, tahan restart lewat tabel `kirim`, potong di batas baris. | `node test/uji-antrean-kirim.mjs` dari `sandbox/`. Offline. |
| `test/uji-gabung-masuk.mjs` | Uji gabung pesan masuk: lima pesan -> satu kiriman, arsip tetap per pesan, batas keras 12 dtk, lampiran ikut. | `node test/uji-gabung-masuk.mjs` dari `sandbox/`. Offline. |
| `test/uji-jid-lid.mjs` | Uji normalisasi JID masuk: `@lid` + `senderPn` -> `628…@s.whatsapp.net`, tanpa `senderPn` tetap `@lid`, `@s.whatsapp.net` tidak berubah, grup/status/`fromMe` ditolak, nomor dev cocok setelah normalisasi, balasan tetap ke JID asli, log nomor disamarkan, ukuran `312 KB`. | `node test/uji-jid-lid.mjs` dari `sandbox/`. Offline. |
| `test/uji-backup-kirim-wa.mjs` | Uji gerbang kirim backup ke WhatsApp: hanya `backup-ringkas-*` diterima, `lengkap` ditolak, path di luar `data/backup` ditolak, batas 20 MB, wajib `BACKUP_PASSPHRASE` + `WA_DEV_NUMBER`, kabar teks tanpa berkas. | `node test/uji-backup-kirim-wa.mjs` dari `sandbox/`. Offline. |
| `test/uji-backup-kirim-berkala.mjs` | 38 cek job `backup-kirim`: run pertama `dasar` + satu terbaru, diam total tanpa paket baru, satu berkas per putaran (4 paket = 4 putaran), `lengkap` tidak pernah diambil, tanpa passphrase, `terlalu_besar`, batas 3 percobaan + satu pemberitahuan, restart membaca `backup_terkirim`, `backup_mati`, `tanpa_tujuan`. | `node test/uji-backup-kirim-berkala.mjs` dari `sandbox/`. Offline, DB sendiri. |
| `test/uji-impor-abk.mjs` | 37 cek: validasi nama/kosong/`BKP1`/20 MB, simpan tanpa menimpa (`-2`,`-3`), muncul di `daftar_backup`, `rencana_pulihkan`, kode salah, staging, **pemulihan nyata `pulihkan-boot.mjs`** dengan jumlah baris = `manifest.ringkas_db`, passphrase berbeda. | `node test/uji-impor-abk.mjs` dari `sandbox/`. Menjalankan `pulihkan-boot.mjs` di folder kerja terpisah. |
| `test/uji-impor-folder.mjs` | 35 cek impor folder: nama salah/bukan `BKP1`/>20 MB ditolak + `.alasan.txt`, `.txt` diabaikan, `.abk` biasa hanya dipindah (database byte-identik), nama bentrok `-2`, `.abk.pulihkan` tanpa passphrase -> batal & data utuh, `.abk.pulihkan` normal -> paket pengaman + staging + `pulihkan-boot.mjs` menukar data (profil 11, jurnal 21). | `node test/uji-impor-folder.mjs` dari `sandbox/`. `process.chdir` ke folder kerja sendiri; tidak memakai jaringan. |
| `test/uji-boot-galat.mjs` | 13 cek: galat saat memuat `dist/server.mjs` **tidak** ditelan (kode keluar 1, pesan di stderr, tercatat di `logs/galat-*.log`, penanda `[boot] memuat ...` tercetak); bentuk lama (tanpa try/catch) terbukti keluar kode 0 = akar masalah; `process.on('exit')` menulis kode keluar. | `node test/uji-boot-galat.mjs` dari `sandbox/`. Offline, folder `data/uji-boot-galat/` dibuat dan dihapus sendiri. Latar: `artifacts/2026-12-12-boot-mati-diam-diam.md`. |
| `test/uji-sheets.mjs` | 131 cek cermin + pemulihan Sheets: sinkron, sidik, lewati saat tidak berubah, `LEWAT_INDUK` (bagian 14), baris yatim (bagian 15), dua buku dalam satu spreadsheet + tab per buku + `Daftar` + migrasi tab lama + tab milik buku lain tidak diklaim (bagian 16), penanda ikut paket backup. | `node test/uji-sheets.mjs` dari `sandbox/`. Google tiruan, offline. |
| `test/uji-auto-pulih.mjs` | 41 cek `autoPulihSheets()`: semua kode pagar (`mati`, `tidak_kosong`, `jangan_pulih`, `spreadsheet_ganda`, `bukan_pemilik`, `tanpa_sidik`, `penanda_rusak`, `sheet_kosong`, `tidak_cocok`, `tanpa_dev`), pemulihan penuh dari sheet tiruan, dan panel fresh: tanpa `data/sheets.json` jatuh ke `BUKU_SHEETS_ID` (berhasil, penanda ditulis ulang) atau `tanpa_penanda` kalau keduanya kosong. | `node test/uji-auto-pulih.mjs` dari `sandbox/`. Google tiruan, offline. |
| `test/stub-memori.mjs` | Stub model untuk uji memori: pesan `INGAT`/`CARI`/`HAPUS`/`SETUJU` memaksa pemanggilan tool, lalu melaporkan apakah blok memori masuk system prompt dan tool apa yang terpasang. | `node test/stub-memori.mjs 4012`, lalu `CUSTOM_BASE_URL=http://127.0.0.1:4012/v1`. |
| `test/stub-jadwal.mjs` | Stub model untuk uji pengingat: pesan berisi "kucing" memicu `jadwalkan` (waktu 19:30 WIB pada tanggal dari system prompt); sinyal "pengingat" dibalas kalimat pengingat jadi. | `node test/stub-jadwal.mjs 4013`. |
| `test/uji-jadwal.mjs` | Uji tool jadwal tanpa model: 39 cek (parsing WIB, waktu lampau, harian dimajukan, batas 20, isolasi antar user, batal). Memakai DB sementara `data/uji-jadwal.db`. | `node test/uji-jadwal.mjs` dari `sandbox/`. |
| `test/uji-memori.mjs` | Uji modul memori + antrean dev tanpa model: fakta menimpa, batas 80, FTS terisolasi, pengirim palsu, retry, batas percobaan. | `node test/uji-memori.mjs` dari `sandbox/`. |
| `test/e2e-memori.mjs` | Uji penuh memori + notifikasi dengan model stub di folder `e2e-memori/`: tool per peran, catatan di prompt, permintaan hapus -> outbox dev, persetujuan -> data terhapus, `[GALAT]` dedupe, tool admin. | `node test/e2e-memori.mjs` dari `sandbox/` setelah `vite build`. |
| `test/e2e-jadwal.mjs` | Uji penuh dengan model stub di folder sementara `e2e-jadwal/`: tool terpasang -> `jadwalkan` menyimpan -> tugas jatuh tempo -> `outbox` -> status selesai -> harian dijadwalkan ulang. | `node test/e2e-jadwal.mjs` dari `sandbox/` setelah `vite build`. Tidak butuh WhatsApp/API key. |
| `test/uji-buku.mjs` | Uji unit Sesi 1, 141 cek: skema (user_version 3), COA, jurnal balance, nomor, laporan, koreksi, trigger, periode, duplikat/idempotensi. DB sementara `data/uji-buku.db`. | `node test/uji-buku.mjs` dari `sandbox/`. Tanpa model/jaringan. |
| `test/uji-hpp.mjs` | **70 cek jurnal penjualan dengan HPP**: empat baris (Kas debit, Penjualan kredit, HPP debit, Persediaan kredit), saldo PER AKUN (bukan hanya balance), laba kotor/bersih 650.000, neraca balance, hpp=0 -> dua baris, hpp>omzet -> peringatan, persediaan minus -> peringatan, periode tertutup, idempotensi `kunci_unik`, gerbang `saldo_minus`. DB `data/uji-hpp.db`. | `node test/uji-hpp.mjs` dari `sandbox/`. **Wajib** memeriksa saldo akun; bug HPP tidak terlihat dari debit=kredit. |
| `test/uji-batch-karyawan.mjs` | **112 cek batch + impor**: validasi atomik (satu baris salah -> nol tersimpan), konflik `sudah_ada`/`mirip`/`dobel_di_kiriman`/`nomor_sama`, ringkasan total dari tool, `konfirmasi_timpa`, parser CSV (`;` dan `,`, nama berkutip) + XLSX (sel angka, sel Date), pratinjau tidak menyimpan, path aman (traversal/absolut/ekstensi/ukuran), kolom wajib. DB `data/uji-batch.db` + `data/masuk/`. | `node test/uji-batch-karyawan.mjs` dari `sandbox/`. |
| `test/stub-buku.mjs` | Stub model uji pembukuan: resep perintah (`SETUP`/`CATAT`/`JUAL_HPP`/`JUAL_MINUS`/`SALDO`/`TRANSFER`/`BUKUBESAR`/`PERIKSA`/`EKSPOR`/`JADWAL`/`USER`/`TUTUP`/`LABA`), `PROBE` melaporkan tool, jenis blok instruksi, dan **sidik aturan balasan** (memeriksa 16 potongan kalimat di system prompt). | `node test/stub-buku.mjs 4015`. Alat uji, bukan aplikasi. |
| `test/e2e-buku.mjs` | Uji penuh model stub di `e2e-buku/`, 64 cek: tool per peran, setup, saldo awal, transfer, buku besar, periksa, **penjualan HPP lewat model (empat baris, Kas tidak dikredit)**, **saldo_minus dikembalikan ke model**, ekspor PNG (file dicek ada + signature), jadwal, tambah pengguna, tutup buku, **16 aturan gaya balasan ada di system prompt sebelum & sesudah buku dibuat**. | `node test/e2e-buku.mjs` dari `sandbox/` setelah `vite build`. |
| `test/uji-buku-sesi2.mjs` | Uji tool Sesi 2, 153 cek: tambah/daftar pengguna, lihat_usaha, status_setup, saldo_awal, transfer_kas, buku_besar, daftar_jurnal, tutup/buka buku, daftar_periode, periksa_buku, panduan, jadwal, backup, terbilang, gerbang peran. DB `data/uji-buku-sesi2.db`. | `node test/uji-buku-sesi2.mjs` dari `sandbox/`. |
| `test/uji-setup-satu-langkah.mjs` | 36 cek setup buku satu langkah: `atur_usaha` nama saja, `atur_usaha` + `saldo_awal` -> satu jurnal `saldo_awal` balance + saldo kas benar, saldo awal kedua ditolak, nominal 0/negatif ditolak dengan rollback penuh, nomor lain ditolak, `akun_kas: 'Bank'` masuk ke 1102, saran `status_setup` satu kalimat. Tiap skenario "buku belum ada" dijalankan di proses anak dengan `BUKU_DB` sendiri. | `node test/uji-setup-satu-langkah.mjs` dari `sandbox/`. |
| `test/uji-periksa-buku.mjs` | 15 cek: `periksa_buku` menemukan jurnal tanpa baris, tidak balance, pembalik yatim, duplikat, saldo minus. DB sendiri `data/uji-periksa.db` karena trigger append-only membuat buku rusak tak bisa dibersihkan. | `node test/uji-periksa-buku.mjs` dari `sandbox/`. |
| `test/uji-ekspor.mjs` | 139 cek: XLSX (openpyxl), PNG (Pillow), PDF (pypdf), CSV, ZIP (zipfile), angka sama antar format, path safety, batas ukuran, retry berkas, **nama berkas satu hari tanpa tanggal dobel**, **chart: laba_rugi/neraca/arus_kas bergambar (720 px, dibaca openpyxl), rekap_harian & buku_besar tanpa gambar**, **teks tool tanpa kata antrean**. | Set `DSH_PYTHON` ke Python ber-`openpyxl`/`Pillow`/`pypdf`; tanpa itu validasi format DILEWATI. |
| `test/uji-jadwal-buku.mjs` | 59 cek: registry, jam WIB, idempotensi (kunci menahan dobel + catch-up + manual), jendela toleransi, lampiran, gagal 3x. | `node test/uji-jadwal-buku.mjs` dari `sandbox/`. |
| `test/uji-backup.mjs` | 35 cek: `VACUUM INTO`, restore ke folder bersih (semua angka sama), retensi 30, backup & `auth_state` ditolak sebagai berkas keluar. | `node test/uji-backup.mjs` dari `sandbox/`. |
| `test/uji-reset.mjs` | **52 cek reset keras**: pratinjau `ringkasHilang`, tanpa rencana ditolak, kode salah / JID lain / tanpa frasa / "ya" / huruf kecil ditolak, backup `lengkap` tanpa passphrase -> `backup_gagal` tanpa penanda, siapkan menulis `reset-diminta.json` + kode sekali pakai, reset kedua <24 jam -> `batas_laju`, `jalankanResetBoot` memindah `data/` ke `data.sampah-<stamp>/` dengan **auth_state utuh**, `laju.json` ikut ke sampah, `rawatSampah` hanya membuang >7 hari, stamp tidak sah ditolak. | `node test/uji-reset.mjs` dari `sandbox/`. Tidak menyentuh data sungguhan. |
| `test/uji-devtools-aksi.mjs` | **55 cek devtools**: `boot.json` beruntun 0/1/2/3 lalu kembali 0 setelah >90 dtk, `restart` menulis `aksi.json` (alasan, jatuh tempo) + batal + `aksi_berjalan`, boot loop >=3 menolak restart & matikan, alasan wajib, `mati.json`, aksi menggantung -> `aksi-batal.json` lalu dilaporkan sekali, batas laju 5/jam, `pratinjauBersih`/`hapusBersih` (kode wajib, kode salah, kedaluwarsa, berkas baru tidak ikut). | `node test/uji-devtools-aksi.mjs` dari `sandbox/`. |
| `test/uji-panel.mjs` | 32 cek: build produksi lewat `boot.mjs` + `SERVER_PORT`, flag mati/nyala, alur HTTP lengkap, ekspor file, `JADWAL_UJI`, restart. | `node test/uji-panel.mjs` dari `sandbox/` setelah `vite build`. |
| `test/uji-gaji.mjs` | 165 cek gaji: skema v3, neto 3 karyawan vs hitungan manual, pratinjau tidak menulis, jurnal balance, gaji final tidak bisa diulang, potongan pinjaman, slip (pypdf/Pillow), verifikasi kode, gerbang peran, rekening tidak bocor. DB `data/uji-gaji.db` + `data/uji-gaji-agent.db`. | Set `DSH_PYTHON` untuk validasi slip; tanpa itu bagian itu DILEWATI. |
| `test/stub-gaji.mjs` | Stub model uji gaji: resep `SETUP`/`KARYAWAN_BUDI`/`KARYAWAN_SITI`/`BATCH_KARYAWAN`/`BATCH_KONFLIK`/`IMPOR_PRATINJAU`/`IMPOR_SIMPAN`/`TAMBAH_ADMIN`/`ABSEN`/`PRATINJAU`/`KONFIRMASI`/`KIRIM_SLIP`/`MINTA_KODE`/`KODE <6 digit>`/`SLIP_SAYA`; `PROBE` melaporkan tool gaji + blok. | `node test/stub-gaji.mjs 4016`. Alat uji, bukan aplikasi. |
| `test/e2e-gaji.mjs` | 54 cek model stub di `e2e-gaji/`: `BUKU_GAJI=false` tanpa tool, alur karyawan -> absensi -> pratinjau -> finalisasi -> verifikasi -> kirim slip, admin tidak dapat finalisasi, slip hanya ke JID terverifikasi, jurnal balance, **batch + impor berkas CSV lewat model**. | `node test/e2e-gaji.mjs` dari `sandbox/` setelah `vite build`. |
| `test/uji-model-nyata-hpp.mjs` | **Uji model SUNGGUHAN lewat HTTP** (bukan stub): penjualan 2.750.000 dengan HPP 2.100.000, lalu memeriksa database — Kas +2.750.000, Persediaan -2.100.000, satu jurnal baru, neraca balance. Memakai `boot.mjs` + `.env`. | `node test/uji-model-nyata-hpp.mjs` dari `sandbox/`. **Tidak** masuk `jalankan-semua-uji.cmd` (memanggil model berbayar). |
| `test/uji-model-nyata-batch.mjs` | **Uji model SUNGGUHAN**: batch karyawan sekaligus, konflik nama mirip, impor CSV dari chat, dan `saldo_minus` yang ditanyakan model (bukan diulang sendiri). | `node test/uji-model-nyata-batch.mjs` dari `sandbox/`. Butuh `BUKU_GAJI=true`. |
| `test/uji-model-nyata-foto.mjs` | **Uji model SUNGGUHAN + gambar**: foto daftar karyawan -> model mengulang nama+angka dan minta konfirmasi -> nol tersimpan; setelah user setuju, tiga karyawan tersimpan dengan angka yang benar. Foto dibuat saat uji berjalan (SVG -> `sharp`), bukan berkas biner. | `node test/uji-model-nyata-foto.mjs` dari `sandbox/`. Butuh model vision (`CUSTOM_VISION`). |
| `test/bukti-sebelum-sesudah-hpp.mjs` | Bukti angka sebelum/sesudah bug HPP: dua cara mencatat penjualan yang sama, lalu membandingkan Kas/Persediaan/laba/neraca. Dua skenario dijalankan di proses terpisah. | `node test/bukti-sebelum-sesudah-hpp.mjs` dari `sandbox/`. Bukan uji lulus/gagal. |
| `test/bukti-query-hpp.mjs` | Mencetak isi database (jurnal + baris, saldo per akun, karyawan) sebagai bukti untuk laporan. | `node test/bukti-query-hpp.mjs uji-nyata/data/pembukuan.db` dari `sandbox/`. |
| `test/jalankan-semua-uji.cmd` | Menjalankan **27 berkas uji** berurutan dan berhenti kalau ada yang gagal. Uji model sungguhan **tidak** ikut (butuh jaringan + biaya). | `test\jalankan-semua-uji.cmd` dari akar app (bukan dari `test\`). |

## Di mana menambah sesuatu

### Menambah tool
1. Buat `src/tools/<nama>.ts`, pakai `defineTool({ name, description, input, run })`.
2. Di agent, panggil `useTool(namaTool)`.
3. `description` adalah tempat model belajar kapan tool dipakai. Tool hanya mengeksekusi
   argumen; jangan menebak maksud user.
4. Build + uji. Tool baru belum ada sampai langkah 2.

### Menambah akun/kategori pembukuan
1. Tambah entri di `AKUN_SEED` atau `KATEGORI_SEED` (`src/buku/akun.ts`).
2. Seed hanya berjalan saat `atur_usaha` membuat usaha baru. Database lama perlu penambahan
   data lewat migrasi; jangan mengandalkan seed ulang.
3. Jangan mengubah kode akun yang sudah dipakai jurnal lama.

### Menambah jenis jurnal baru (lebih dari dua baris)
`catat_transaksi` sengaja hanya menulis dua baris. Kalau butuh jurnal dengan baris lebih
banyak (seperti penjualan + HPP), **buat tool baru** yang menyusun `baris[]` lalu memanggil
`postingJurnal` — jangan menambah parameter tersembunyi ke `catat_transaksi`.
Contoh yang sudah ada: `catat_penjualan` di `src/tools/buku.ts`.
1. Susun `baris` dengan `akun_id` + tepat satu sisi (`debit` atau `kredit`) per baris.
2. `postingJurnal` sudah memeriksa: minimal dua baris, satu sisi per baris, akun milik usaha
   yang sama, total debit = total kredit, dan periode terbuka. Jangan mengulang pemeriksaan
   itu di tool; cukup andalkan `BukuError` yang dilempar.
3. Kalau tool bisa membuat saldo akun menjadi minus, kembalikan `kode: 'saldo_minus'` +
   `butuh: ['izinkan_saldo_minus']` **sebelum** menulis (lihat `saldoSetelah`/`jawabSaldoMinus`).
4. Uji wajib memeriksa **saldo per akun**, bukan hanya `debit = kredit`: kesalahan yang
   memindahkan nilai antar dua akun bertipe sama (Kas vs Persediaan) tetap balance.

### Menambah impor berkas masuk
1. `src/buku/impor.ts` sudah memegang aturan path (`data/masuk/<cap JID>/`, maks 5 MB, hanya
   CSV/XLSX). Jangan menambah jalur path baru di tool.
2. Parser mengembalikan baris + daftar baris gagal; **jangan menulis ke database** di parser.
3. Tool memanggil `ambilBerkasMasuk(jid, berkas_id)` — id berasal dari sistem, bukan path dari
   model. Tool tidak boleh menerima path absolut.
4. Pratinjau dulu, simpan setelah konfirmasi (`simpan: true`).

### Mengubah cara pengingat dikirim
- Waktu dan penyimpanan: `src/tools/jadwal.ts` + `src/waktu.ts`.
- Pengiriman: `kirimTugasJatuhTempo` di `src/jadwal.ts` (dipanggil tiap menit dari `periksa`).
- Kalimat pengingat: instruksi `jadwal.pengingat` di `src/jadwal.ts`. Jangan menyusun kalimat
  di kode; kalau model gagal, instruksi user dipakai apa adanya.

### Menambah job terjadwal
1. Tambah entri di `JOBS` (`src/jadwal.ts`): `{ nama, jam, menit, hari?, jalankan }`.
2. Job yang butuh kalimat model memakai `panggilModel(id, pesan)` — itu memanggil route HTTP.
   **Jangan** memanggil `dispatch()`/`init()` dari `app.ts` (lihat `docs/DECISIONS.md`).
3. Selalu sediakan fallback: kalau `panggilModel` mengembalikan `undefined`, kirim data mentah.
4. Uji dengan `JADWAL_UJI=<nama>` saat boot.

### Mengubah aturan gaji
1. Tarif BPJS/PPh 21 ada sebagai konstanta di atas `src/buku/gaji.ts`
   (`BPJS_KARYAWAN_BP`, `BPJS_PEMBERI_BP`, `BATAS_UPAH_BPJS`, `HARI_KERJA_DEFAULT`,
   `PEMBAGI_LEMBUR`). Ubah di sana, lalu jalankan `test/uji-gaji.mjs`; uji memuat hitungan
   manual yang menyebut angkanya, jadi uji akan menunjuk baris yang berubah.
2. Pembagi hari dan batas upah BPJS bisa diubah per usaha lewat tabel `pengaturan`
   (`gaji_hari_kerja`, `gaji_batas_upah_bpjs`) tanpa menyentuh kode.
3. Aturan untuk model (siapa boleh apa, wajib menyebut "estimasi") ada di `blokGaji()`
   (`src/agents/instruksi-buku.ts`), bukan di tool.
4. Jangan menambah THR/pesangon/transfer bank di sini tanpa diminta; itu di luar Sesi 3.

### Menambah tabel/kolom memori
1. Ubah `src/memori.ts`: tambah `CREATE TABLE IF NOT EXISTS` di `koneksi()`.
2. Untuk kolom baru pada tabel lama, pakai `tambahKolom(db, tabel, kolom, jenis)` — migrasi
   otomatis, aman diulang, tidak menghapus data.
3. Jangan hapus tabel/kolom user tanpa migrasi yang memindahkan data.

### Menambah agent
1. Buat `src/agents/<nama>.ts` dengan `'use agent'`, fungsi Kapital, `agentName = '<nama>'`.
2. Tambah route di `src/server.ts`: `app.route('/agents/<nama>', createAgentRouter(Fn))`.
3. Kalau channel perlu memanggil agent itu, ubah `MOUNT` di channel.
4. Satu agent dulu; jangan bikin beberapa sekaligus.

### Mengubah aturan bisnis
- Taruh di **instruksi agent**, bukan di `if`/regex/regex kata kunci.
- Kalau butuh data/aksi, buat tool; model yang memilih kapan memanggilnya.

### Mengganti model
- Cukup `.env`: `CUSTOM_BASE_URL` + `CUSTOM_API_KEY` + `CUSTOM_MODEL` (+ `CUSTOM_MODEL_NAME`).
- Tidak ada jalur cadangan. Ketiganya wajib: kosong = bot tidak bisa menjawab, dengan pesan
  yang menyebut env mana yang kurang.

## Yang tidak boleh disentuh

- `node_modules/` — jangan edit, jangan salin, jangan upload.
- `dist/` — hanya hasil build; edit source lalu build ulang.
- `flue/packages/` — source framework; app memakai paket npm, jadi edit di sini tidak masuk app.
- `.env` — jangan masuk git/zip; dibuat di server.
- `sandbox/` — salinan test, bukan master. Semua perubahan kembali ke `flue/apps/agent/`.
- `data/` — database user (percakapan + memori). Jangan dihapus, jangan di-commit, jangan ikut zip.
- Startup Pterodactyl — terkunci `CMD_RUN=npm start`; sesuaikan app, bukan startup.

## Cara memastikan perubahan tidak merusak

1. `cmd /c sync.cmd`
2. `cd sandbox && npx vite build`
3. `node boot.mjs` dengan `PORT` dan `WA_ENABLED=false`
4. `GET /healthz` -> `ok`; `POST /agents/agent/uji-1` -> `202`
5. `cmd /c pack.cmd` kalau perlu paket upload
6. `git -C flue diff` — satu perubahan satu tujuan.

Kalau salah satu langkah gagal, jangan lanjut upload.

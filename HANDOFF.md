# HANDOFF — konteks lengkap untuk sesi planner

Ditulis **2026-12-06 07:5x WIB** oleh sesi kerja sebelumnya (yang mengerjakan Sesi 1, 2, log,
dan perbaikan 405). File ini untuk **sesi planner baru**: baca ini, `AGENTS.md`, lalu
`docs/STATUS.md`. Jangan mengarang isi di luar yang tertulis di sini.

Tujuan file ini: kalau sesi baru ragu, **semua klaim di bawah punya bukti yang bisa dicek
ulang** (perintah, berkas, atau log). Bagian yang belum terbukti ditandai tegas.

> **ATURAN GIT — STATUS TERBARU 2026-12-19: branch kerja `main`.**
> `upgrade-flue3` sudah di-merge ke `main` (fast-forward, `db78698`). `main` sekarang berisi Flue 3
> (`3.0.0-beta.4`). Jalan pulang ke v2.3.1 = commit `dffb5f3` (induk merge) atau zip Flue 2 lama
> di `artifacts/`. `upgrade-flue3` tidak dihapus.
>
> **Terbaru (2026-12-19, `buat-deploy` + `013e4fa`)**: **cara deploy = branch `deploy`**
> (`cmd /c buat-deploy.cmd` -> `data/ctl/update.json` -> Restart). Zip manual (`pack.cmd`)
> cadangan saja. Branch `deploy` sudah memuat perbaikan sambung ulang Baileys.
>
> **Sebelumnya (2026-12-19, commit `3aad169`)**: sambung ulang Baileys diperbaiki
> (`rencanaSambungUlang()` di `src/channels/whatsapp.ts`) — 408 tidak lagi banjiri dev,
> backoff di-nol-kan saat `open`, 403/440/515 punya perlakuan sendiri, keepAlive 20 dtk.
> Uji baru `test/uji-wa-sambung-ulang.mjs`. **Belum diuji di panel.**

> **PRIORITAS SESI BERIKUTNYA (2026-12-14): Sheets terhubung tapi tidak ada data masuk.**
> Chat umum jalan, spreadsheet ada dan bisa dibuka pemilik, tetapi sinkron tidak menulis
> apa pun. Belum ada perbaikan kode. Diagnosis lengkap + 4 dugaan berperingkat + prompt
> siap tempel ada di **`artifacts/2026-12-14-SESI-BERIKUTNYA-sheets-kosong.md`**.
> Dokumen itu juga memuat **koreksi atas tiga klaim salah** yang saya tulis di sesi
> 2026-12-14 — baca bagian "Koreksi klaim sesi 2026-12-14" sebelum mengutip apa pun.
>
> **Pembaruan terakhir: 2026-12-13 (ketigabelas).** **Admin di buku orang lain bisa punya buku
> sendiri.** Nomor yang didaftarkan sebagai **admin** di buku "Pertanian" terkunci total dan bot
> menjawab "buku baru belum bisa saya buat dari sini". Sebabnya satu bendera dipakai untuk dua
> hak: `boleh_atur = !ada_usaha || peran === 'pemilik'`, dan `atur_usaha` hanya dipasang kalau
> `boleh_atur`. Perbaikan: bendera baru **`boleh_buat_buku`** (`src/buku/akun.ts`),
> `agent.ts` memasang `atur_usaha` kalau `boleh_atur || boleh_buat_buku`, dan `aturUsahaTool`
> hanya menggerbang cabang **ubah profil** dengan `peran === 'pemilik'` — `baru: true` selalu
> boleh untuk nomor terdaftar. Admin tetap tidak bisa mengubah profil buku bersama dan tetap
> tidak dapat `tambah_pengguna`/`tutup_buku`. Uji baru `test/uji-buku-admin-sendiri.mjs`
> (**28 cek**); `e2e-buku.mjs` diperbaiki (dulu memeriksa "admin TIDAK dapat atur_usaha").
> Suite penuh **0 gagal**, build sukses, boot nyata `/healthz` 200. Laporan:
> `artifacts/2026-12-13-admin-buku-sendiri.md`. **Belum diuji di panel.**
>
> **Pembaruan 2026-12-13 (keduabelas).** **Klien terdaftar tetap hanya dapat chat biasa
> (`@lid`).** Sebabnya: WhatsApp kadang mengirim `remoteJid "<angka>@lid"` **tanpa**
> `key.senderPn`, jadi identitas jatuh ke `@lid` sementara tabel `pengguna` menyimpan nomor
> telepon — nomor yang SUDAH didaftarkan tetap dianggap asing. Perbaikan: `jidDariAlamat()` di
> `src/memori.ts`, `peranBuku()` = `cariPeran() ?? peranBukuLewatAlamat()` (dipasang di
> `peranBuku` supaya `konteksPemilik`/`konteksKeuangan`/`konteksKelola` dan tool gaji ikut
> tertutup), dan `identitasPesan()` memulihkan nomor dari `alamat_kirim` kalau `senderPn` kosong.
> Tool baru khusus dev, hanya membaca: `diagnosa_akses(nomor)`, `daftar_alamat_kirim(batas)`.
> Nomor yang benar-benar tidak terdaftar tetap ditolak; lid tak dikenal tidak ditebak. Uji baru
> `test/uji-identitas-lid.mjs` (**31 cek**), suite penuh **0 gagal**, build sukses, boot nyata
> `/healthz` 200. Laporan: `artifacts/2026-12-13-klien-lid-tidak-terbaca.md`. **Belum diuji di
> panel.** Tindakan panel: upload zip baru, restart, lalu dari nomor dev kirim
> "diagnosa akses 0821...".
>
> **Pembaruan 2026-12-13 (kesebelas).** **Pengingat masa aktif server dari Google Sheet.**
> Modul baru `src/masa-aktif/` (`pengaturan`, `status`, `sumber`, `logika`, `kelola`). Membaca **satu
> baris** milik deployment ini dari tab Google Sheet (`project_id` == `MASA_AKTIF_ID`), menghitung
> sisa hari, lalu mengantrekan pengingat WhatsApp ke nomor klien. Titik bawaan
> **H-30/H-14/H-7/H-3/H-1/H-0** (`MASA_AKTIF_HARI`); sesudah lewat diulang tiap 3 hari sampai batas
> 30 hari, kalimatnya menyuruh **abaikan kalau sudah diperpanjang**. Identitas pesan
> `[project_id · nama_agent]`. Sumber kebenaran = **sheet**; tanggal **tidak** bisa diubah lewat chat.
> Hasil bacaan disalin ke berkas `data/masa-aktif.json` (bukan tabel DB — supaya sidik backup tidak
> berubah) dan dipakai sebagai cadangan bila Google gagal; kegagalan sheet memberi tahu dev **sekali
> per hari**. Penerima: `MASA_AKTIF_PENERIMA`, kalau kosong `WA_IZIN_1`+`WA_IZIN_2`+`WA_DEV_NUMBER`;
> kolom `penerima` di sheet menimpa. Job dicek tiap menit, mengirim pada `MASA_AKTIF_JAM` (08:00 WIB)
> dengan kunci harian; `JADWAL_UJI=masa-aktif` dan `jalan_job masa-aktif` memeriksa sekarang. Dua tool
> khusus nomor dev: `status_masa_aktif`, `cek_masa_aktif`. Flag **`MASA_AKTIF_ENABLED=false`** (default
> mati). Env baru: `MASA_AKTIF_ID`, `_NAMA`, `_SHEET_ID`, `_TAB`, `_HARI`, `_JAM`, `_LEWAT_HARI`,
> `_LEWAT_MAKS`, `_PENERIMA`, `_KONTAK`. Bukti: `test/uji-masa-aktif.mjs` (**66 cek**, Google ditiru)
> + suite penuh **0 gagal**, `npx vite build` sukses, boot nyata `/healthz` 200 + log
> `[masa-aktif] "agent-fili-01" (Fili): sheet MasaAktif, titik 30/14/7/3/1/0, jam 08:00 WIB, ...`.
> Laporan: `artifacts/2026-12-13-masa-aktif.md`. **Belum diuji di panel**, dan **spreadsheet pemilik
> masih private (HTTP 401 di semua bentuk ekspor publik)** — harus dibagikan ke email service account
> (lihat `status_sheets`) sebagai **Viewer** dulu. Tindakan panel: isi blok `MASA_AKTIF_*` di `.env`,
> restart, cek log boot, lalu kirim "cek masa aktif" dari nomor dev.
>
> **Pembaruan 2026-12-13 (kesembilan).** **Backup memori menggantikan `.abk` tiap jam.**
> Pembukuan sudah punya cermin Google Sheets, jadi paket `.abk` tiap jam hanya menduplikasi
> `pembukuan.db` + `flue.db` + seluruh arsip chat. Mode paket baru **`memori`**
> (`src/backup/memori.ts`): isinya `data/agent.db` (salinan `VACUUM INTO`, lalu `DELETE FROM arsip`
> + `VACUUM` pada salinan) + `memori-ringkasan.txt` (teks biasa per nomor: fakta, pengingat,
> permintaan hapus, nama bot). Tanpa `pembukuan.db`/`flue.db`/`auth_state/`, tanpa isi arsip chat.
> Jadwal: **2 job** — `backup-memori` (dicek tiap jam, membuat paket hanya kalau sudah lewat
> `BACKUP_MEMORI_HARI` hari — default 2 — sejak paket memori terakhir **dan** sidik berubah) +
> `rawat-backup`; `backup-kirim` tetap mengantrekan paket yang belum terkirim. `backup-harian`/
> `-mingguan`/`-bulanan` keluar dari jadwal, masih bisa `jalan_job`. `pulihkan-boot.mjs` dapat
> `pulihkanMemori()` yang HANYA menukar `agent.db` (+`-wal`/`-shm`) — `pembukuan.db` dan `flue.db`
> tidak disentuh. Env baru `BACKUP_MEMORI_HARI` (2) + `BACKUP_SIMPAN_MEMORI` (8). Bukti:
> `uji-backup-memori.mjs` (35 cek) + suite **2777 LULUS / 0 GAGAL**, `npx vite build` sukses, boot
> nyata `/healthz` 200 + log `[backup] memori tiap 2 hari (dicek tiap jam), simpan 8, kirim tiap
> 24 jam ...`. Laporan: `artifacts/2026-12-13-backup-memori.md`. **Belum diuji di panel.**
> Tindakan panel: pastikan `.env` berisi `BACKUP_ENABLED=true` + `BACKUP_PASSPHRASE=...`, hapus
> `BACKUP_JAM_PAKET` lama (tidak lagi memengaruhi jadwal otomatis), restart, cek log boot, lalu
> kirim "backup sekarang" dari nomor dev.
>
> **Pembaruan 2026-12-13 (keempat).** **UX konfirmasi chat, dashboard PNG, dan Excel.**
> Tiga keluhan pemilik. (1) `src/agents/format-wa.ts` + `instruksi-buku.ts`: aturan konfirmasi
> umum (satu balasan = satu keputusan, jangan tanya ulang, "iya/ok/lanjut" = langsung jalankan,
> maks 5 baris, kabar gagal di baris pertama) dan ringkasan daftar karyawan dari foto (jumlah +
> total + maks 5 baris). (2) `src/buku/ekspor/dashboard.ts`: saldo awal dipisah dari "uang masuk
> hari ini" (`modalHarian()`), bagian "Catatan hari ini", nominal log = perpindahan kas (bukan
> `SUM(debit)` yang membuat penjualan ber-HPP dobel), akun nol tidak dicetak, hari kosong diberi
> keterangan. (3) `laporan.ts` field `nilai` + `rincianJurnal()`; `dokumen.ts` 8 kolom (Status
> hanya bila ada pembalikan) + sheet/tabel Rincian; `xlsx.ts` kolom "Tampilan" dihapus. Skema DB
> tetap. Bukti: suite **2719 LULUS / 0 GAGAL / 7 DILEWATI**, build sukses, `/healthz` 200, demo
> PNG/XLSX diperiksa. Laporan: `artifacts/2026-12-13-ux-konfirmasi-dashboard-excel.md`.
> **Belum diuji di panel / chat nyata.**
>
> **Pembaruan 2026-12-13 (ketiga).** **Buku kedua menghapus buku pertama dari
> Google Sheets.** Bukan data hilang: SQLite utuh, hanya cerminnya. Sebabnya `BUKU_SHEETS_ID`
> memaksa SEMUA buku menulis ke satu spreadsheet, sedangkan `tulisTab()` mengosongkan seluruh tab
> — buku kedua menimpa `_data` buku pertama. `BUKU_SHEETS_FOLDER_ID` tidak bisa dipakai (service
> account tanpa kuota Drive). Perbaikan: **tab per buku** memakai id buku (`_data#1`, `Buku#1`,
> `Rekap#1`, `Status#1`) + tab `Daftar`. Tab lama dipindahnamakan otomatis, tetapi hanya kalau
> isinya memang milik buku yang sedang disinkronkan (`pemilikTabLama`); tab milik buku lain
> dibiarkan utuh. Pemulihan menerima satu/beberapa buku, satu database staging; buku yang sheetnya
> tidak lengkap dilewati tanpa menggagalkan buku lain. Modul baru `src/buku/sheets/tab.ts`,
> `daftar.ts`, `data-tab.ts`. Bukti: `uji-sheets.mjs` **131 cek**, `uji-auto-pulih.mjs` **41 cek**,
> suite penuh **SEMUA UJI PEMBUKUAN LULUS**, `npx vite build` sukses, boot nyata `/healthz` 200.
> Laporan: `artifacts/2026-12-13-tab-per-buku.md`. **Belum diuji dengan Google sungguhan / di
> panel.** Tindakan panel: upload zip baru, restart, lalu `sinkron_sheets` sekali supaya tab per
> buku terbentuk.
>
> **Pembaruan 2026-12-13 (kedua).** **"Melanggar relasi antar tabel (16 baris)" saat pulih
> dari Sheets: bukan spreadsheet-nya, tapi cerminnya.** Pemilik tidak menyentuh apa pun, jadi
> dugaan "ada yang mengedit sheet" salah. `jurnal_baris` tidak punya kolom `usaha_id` dan dulu
> **tidak** terdaftar di `LEWAT_INDUK` (`src/buku/sheets/sinkron.ts`), sehingga `barisUsaha()`
> jatuh ke cabang "semua baris" dan menulis `jurnal_baris` dari **semua buku** ke sheet satu buku.
> Saat dipulihkan, `PRAGMA foreign_key_check` menemukan induknya tidak ada -> ditolak. Angka 16
> cocok dengan jumlah baris jurnal buku lain saat itu. Perbaikan:
> - `jurnal_baris: { kolom: 'jurnal_id', induk: 'jurnal' }` masuk `LEWAT_INDUK`.
> - Cabang "semua baris" tidak lagi default: hanya `TABEL_GLOBAL` (= `kunci_job`). Tabel tanpa
>   `usaha_id` yang tidak terdaftar kini **dilewati** dengan peringatan, bukan menulis data asing.
> - Pesan `foreign_key_check` di `pulihkan.ts` menyebut `tabel anak -> induk (n)` + langkah
>   perbaikan ("jalankan sinkron_sheets dulu").
> Uji baru 11 cek di `test/uji-sheets.mjs` bagian 14 (dua buku, cermin per buku, sinkron +
> pemulihan lolos). Bukti uji menangkap bug: entri `jurnal_baris` dihapus sementara -> 4 GAGAL.
> Suite **2657 LULUS / 0 GAGAL / 43 dilewati**, `npx vite build` sukses. Laporan:
> `artifacts/2026-12-13-cermin-jurnal-baris-buku-lain.md`.
> **Tindakan panel:** sheet yang sekarang masih salah; sinkron ulang dulu (`sinkron_sheets`,
> memakai `paksa: true`) supaya `_data` ditulis ulang, baru pemulihan lolos. **Belum diuji di
> panel.**
>
> **Pembaruan 2026-12-12 (kelima).** **Berkas ekspor tidak sampai: alamat kirim
> salah.** Screenshot panel 19:29: teks "sedang dikirim sebagai PNG/XLSX" sampai, berkasnya
> tidak. Log panel: `[kirim] gagal kirim teks, dicoba lagi nanti: bad-request data=400` berulang
> dengan jeda 15s→30s→60s→120s (itu jeda percobaan ulang, bukan kiriman baru).
> Sebabnya: `identitasPesan()` mengubah `@lid` jadi nomor telepon (benar, supaya memori/izin/
> pembukuan tidak terpecah), tetapi dulu **teks** dikirim ke alamat balas `@lid` (diterima) dan
> **berkas** ke nomor `@s.whatsapp.net` (ditolak `bad-request`). Perbaikan:
> - tabel baru `alamat_kirim (jid, balas)` di `src/memori.ts` + `simpanAlamatKirim()` /
>   `alamatKirim()`. Diisi setiap ada pesan masuk; tidak menyimpan kalau `balas === jid`.
> - `src/channels/whatsapp.ts`: pengirim diekstrak jadi `buatPengirimTeks(sock)` dan
>   `buatPengirimBerkas(sock)` (bisa diuji tanpa socket). Keduanya memakai `alamatTujuan()` ->
>   `alamatKirim()`. Tidak ada lagi `sock.sendMessage(item.tujuan, ...)`.
> - Satu baris log saat alamat dialihkan: `[kirim] alamat dialihkan ke bentuk yang diterima
>   WhatsApp (@lid)` (hanya bentuk, bukan nomor).
> Identitas di DB tetap nomor telepon: tidak ada migrasi, tidak ada user ganda.
> Uji baru `test/uji-alamat-kirim.mjs` (9) + `test/uji-kirim-alamat-e2e.mjs` (11, socket tiruan
> yang menolak semua alamat selain `@lid`). Suite **2634 LULUS / 0 GAGAL**, `npx vite build`
> sukses, boot nyata `/healthz` 200. Laporan: `artifacts/2026-12-12-alamat-kirim-berkas.md`.
> **Belum diuji di panel dengan chat nyata.** Masalah sesi panel (`Over 2000 messages into the
> future`, `init queries`) TIDAK disentuh: itu `auth_state/` tidak sehat, perlu pairing ulang.
>
> **Pembaruan 2026-12-12 (keempat).** **Jeda kirim dihapus + kabar gagal ke user.**
> Keluhan panel: "file ekspor tidak masuk chat" dan "respons terasa lambat karena jeda 5 detik".
> Yang dikerjakan sesi ini:
> - `src/kirim/antrean.ts`: **jeda per tujuan dihapus** — `KIRIM_JEDA_MS` bawaan **0**. Pelipatan
>   adaptif (`JEDA_MAKS_MS`, `CEPAT_AMBANG`, `riwayatPerTujuan`, `KIRIM_JEDA_ADAPTIF`) dibuang
>   seluruhnya. Pagar yang tetap: batas global **1 pesan/detik & 30/menit**, jeda tumbuh untuk
>   percobaan ulang setelah gagal (15s→5m, batas 5 percobaan), dan jeda alami Baileys. `KIRIM_JEDA_MS`
>   masih dibaca sebagai jalan darurat kalau pemilik mengisi angka >0.
> - Kiriman berkas yang **berhasil** kini menulis satu baris log `[kirim] berkas terkirim: <nama>`.
>   Sebelumnya hanya kegagalan yang tercetak, jadi "tidak masuk chat" tidak bisa dibedakan antara
>   "tidak pernah dikirim" dan "terkirim tapi tidak terlihat".
> - Berkas yang habis 5 percobaan kini memberi tahu **user** (satu kalimat "Maaf, berkas X gagal
>   terkirim. Silakan minta ulang berkasnya sebentar lagi."), bukan hanya nomor dev.
> - Uji: `test/uji-antrean-adaptif.mjs` **dihapus**, diganti `test/uji-antrean-jeda.mjs` (11 cek:
>   tanpa jeda tambahan, tidak ada pelipatan, nomor lain tidak menunggu, `KIRIM_JEDA_MS` tetap
>   dihormati). `uji-ekspor.mjs` menambah 4 cek kabar ke user dan memompa antrean sebelum memeriksa
>   kabar (kabar dev & user kena batas global 1/dt). `uji-antrean-kirim.mjs` tidak lagi menyetel
>   `KIRIM_JEDA_ADAPTIF`.
> - Bukti: suite **2561 LULUS / 0 GAGAL / 7 DILEWATI** (log `artifacts/suite-2026-12-12-jeda.log`),
>   `npx vite build` sukses. Laporan: `artifacts/2026-12-12-hapus-jeda-kirim.md`.
>   **Belum diuji di panel / chat nyata.**
> - Kalau `.env` panel masih memuat `KIRIM_JEDA_MS=5000`, **hapus baris itu** (atau jadikan komentar);
>   env mengalahkan bawaan kode, jadi angka 5000 akan tetap memperlambat semua kiriman.
>
> **Pembaruan 2026-12-12 (kesembilan).** **Dashboard "Belum ada
> pengeluaran bulan ini" diperbaiki.** Gambar dashboard bilang belum ada pengeluaran padahal
> 5 transaksi kategori Pembelian (Persediaan 1301, tipe **aset**) total Rp2.977.000 tercatat dan
> kartu kas minus. Akarnya: blok pengeluaran memakai `labaRugi().beban_akun` yang hanya memuat
> beban/hpp. Fungsi baru **`pengeluaranPeriode()`** (`src/buku/laporan.ts`) memakai akun lawan kas
> yang uangnya benar-benar keluar; dipakai `dashboard.ts` **dan** `rekapPeriode()` (baris
> "Pengeluaran terbesar" punya bug yang sama). Uji `test/uji-dashboard.mjs` +8 cek, suite
> **2646 LULUS / 0 GAGAL**, build sukses. Rincian:
> `artifacts/2026-12-12-dashboard-pengeluaran-persediaan.md`.
>
> **Pembaruan 2026-12-12 (kedelapan).** **Berkas ekspor tidak sampai diperbaiki**
> (satu alamat kirim untuk teks + berkas lewat tabel `alamat_kirim`). Rincian:
> `artifacts/2026-12-12-alamat-kirim-berkas.md`.
>
> **Pembaruan 2026-12-12 (ketujuh).** **Boot mati diam-diam diperbaiki.**
> Di panel, setelah `[pulih] selesai` server langsung "marked as offline" tanpa pesan. Diagnosis
> lengkap: `artifacts/2026-12-12-boot-mati-diam-diam.md`. Ringkas:
> - **Penukaran DB bukan penyebab.** Direproduksi lokal dengan kondisi panel (DB lama ada tapi
>   `usaha` = 0, staging 20 tabel): `[pulih] selesai`, server **hidup**, `/healthz` **200**.
> - **Penyebab sebenarnya:** `catat-log.mjs` memasang handler `uncaughtException` /
>   `unhandledRejection` yang hanya *mencatat*. Handler itu membuat Node tidak mengakhiri proses
>   dengan galat, tetapi galat pada `await import('./dist/server.mjs')` di top-level `boot.mjs`
>   tetap menggagalkan modul -> **proses keluar kode 0 tanpa satu baris pun**. Dibuktikan dengan
>   reproduksi minimal (kini uji §2 `test/uji-boot-galat.mjs`).
> - **Perbaikan:** `boot.mjs` membungkus impor `dist/server.mjs` dengan `try/catch` (cetak galat
>   lengkap + `process.exit(1)`) dan mencetak `[boot] memuat dist/server.mjs...` lebih dulu;
>   `catat-log.mjs` meneruskan satu baris `[fatal] ...` ke **stderr asli** dan menulis
>   `=== proses berhenti (kode N) ===` lewat `process.on('exit')`.
> - Uji baru `test/uji-boot-galat.mjs` (**13 cek**), suite **2615 LULUS / 0 GAGAL**, build sukses,
>   zip baru `artifacts/pterodactyl-upload-2026-12-12.zip` (939,8 KB, 100 entry).
> - **Belum terbukti:** penyebab asli kegagalan memuat `dist/server.mjs` di image panel. Yang
>   diperbaiki adalah jalur pelaporannya; pesan aslinya baru akan terlihat setelah zip ini dipakai.
>   Kalau console masih kosong, baca `logs/galat-<tanggal>.log` di File Manager.
>
> **Pembaruan 2026-12-12 (keenam).** **Auto-pulih Sheets saat boot + pesan
> `belum_ada` diperbaiki.** Lubang dari diagnosis `artifacts/2026-12-12-diagnosis-buku-hilang.md`
> ditutup: saat `usaha` = 0 semua tool Sheets tidak terpasang, jadi pemulihan tidak bisa dipakai
> justru saat paling dibutuhkan. Modul baru `src/buku/sheets/auto-pulih.ts` dipanggil `boot.mjs`
> sebelum `pulihkan-boot.mjs`, hanya kalau `BUKU_SHEETS_AUTO_PULIH=true`; membangun DB dari tab
> `_data`, memverifikasi sidik `Status` (`sidikDariDb()`), lalu `pulihkan-boot.mjs` menukarnya
> (DB lama = `pembukuan.sebelum-pulih-<stamp>.db`). **Sumber spreadsheet:** `data/sheets.json`;
> kalau berkas itu tidak ada (panel fresh/reinstall), jatuh ke `BUKU_SHEETS_ID` di `.env` dan
> penanda ditulis ulang setelah staging terverifikasi — jadi reinstall **tidak butuh `.abk`**.
> Pagar: hanya `usaha` = 0;
> `data/ctl/jangan-pulih.json` (ditulis `reset-boot.mjs` saat reset_data) menghentikan;
> multi-buku ditolak; hanya `WA_DEV_NUMBER` dan `pemilik_jid` sheet harus nomor itu; `Status`
> tanpa sidik ditolak. `blokBukuBelumAda()` kini menyebut kemungkinan data server kosong + jalur
> pulih, bukan hanya menawarkan buku baru. Uji baru `test/uji-auto-pulih.mjs` (**41 cek**), suite
> **2602 LULUS / 0 GAGAL**, build sukses, boot nyata `/healthz` 200. Laporan:
> `artifacts/2026-12-12-auto-pulih-sheets.md`. **Belum diuji dengan Google sungguhan / di panel.**
> **Untuk mengaktifkan:** `BUKU_SHEETS=true`, `BUKU_SHEETS_AUTO_PULIH=true`,
> `BUKU_SHEETS_ID=<ID spreadsheet>`, `WA_DEV_NUMBER` = nomor pemilik yang sama dengan di sheet,
> lalu restart. Panduan: `docs/GOOGLE-SHEETS.md` §9b.
>
> **Pembaruan 2026-12-12 (kelima).** **Google Sheets v1 (spreadsheet dibuat pemilik, bot mengisi 4 tab,
> data lengkap terlihat di `_data`). Lalu pemilik mengubah sedikit konfigurasi,
> **redeploy**, dan bot menjawab "di nomor ini belum ada buku".
>
> **Diagnosis lengkap: `artifacts/2026-12-12-diagnosis-buku-hilang.md`.** Ringkasnya:
> bukan salah nomor (LID). Pesan itu hanya muncul saat `adaUsaha() === false`, yaitu
> `SELECT COUNT(*) FROM usaha` = 0 — jadi **`data/pembukuan.db` di server kosong**.
>
> **TEMUAN YANG HARUS DIKERJAKAN SESI BERIKUTNYA:** fitur Sheets **tidak bisa**
> memulihkan saat DB kosong. Semua tool Sheets dipasang di dalam
> `if (buku?.boleh_keuangan && buku.peran === 'pemilik')`, dan kedua nilai itu berasal
> dari tabel `pengguna` — kosong berarti tidak ada tool, dan `konteksPemilik()` melempar
> `belum_terdaftar`. Jadi cermin yang dibuat justru untuk "server hilang" tidak bisa
> dimuat balik lewat chat saat server benar-benar kosong. Jalur tersisa hanya `.abk`,
> dan itu pun butuh `BACKUP_PASSPHRASE` karena `imporFolder()` wajib membuat paket
> `lengkap` pengaman. Prioritas: (a) izinkan `status_sheets` + `pulihkan_dari_sheets`
> untuk `WA_DEV_NUMBER` saat `ada_usaha === false`, atau pemulihan otomatis saat boot
> lewat `data/sheets.json` + env `BUKU_SHEETS_AUTO_PULIH`; (b) ubah blok `belum_ada`
> supaya menyebut kemungkinan data server kosong, bukan hanya menawarkan buat buku baru.
>
> **Rancangan auto-pulih sudah diputuskan** (jangan diperdebatkan ulang): lihat
> `docs/DECISIONS.md` bagian "2026-12-12 - Pemulihan otomatis dari Sheets saat boot
> (BUKAN sinkron dua arah)". Intinya: hanya saat `usaha` = 0, hanya kalau
> `BUKU_SHEETS_AUTO_PULIH=true`, hormati penanda `data/ctl/jangan-pulih.json` dari
> `reset_data`, tangani multi-buku (jangan pulihkan satu buku ke DB kosong kalau `_data`
> memuat lebih dari satu `usaha_id`), dan jangan jadikan pesan pemulihan sebagai template
> balasan.
>
> **MENDESAK untuk pemilik:** selama `BUKU_SHEETS_MENIT` masih > 0, tiap sinkron menulis
> ulang penuh tab `_data`. Kalau pemilik membuat buku baru sekarang, salinan lama
> tertimpa. Set `BUKU_SHEETS_MENIT=0` atau `BUKU_SHEETS=false` sampai pemulihan selesai.
>
> **Pembaruan terakhir: 2026-12-12 (ketiga).** **Kuota Drive service account.** Pemilik
> melaporkan `sinkron sheets sekarang` gagal 403 setelah kredensial terbaca. Sebabnya
> bukan izin: **akun service account tidak punya kuota Google Drive**, jadi
> `POST /v4/spreadsheets` selalu ditolak `storageQuotaExceeded` — membagikan folder ke
> robot tidak menambah kuota robot. Perbaikan:
> - kode galat baru `kuota_penuh` (pesan menyuruh `BUKU_SHEETS_ID`) + `folder_tidak_siap`;
> - `BUKU_SHEETS_ID`: pemilik membuat spreadsheet sendiri, membagikannya ke email robot
>   sebagai Editor; `cekSpreadsheetMilikPemilik()` memeriksa dulu, lalu
>   `pastikanSpreadsheet()` memakai ID itu dan **tidak pernah** membuat berkas baru;
> - `BUKU_SHEETS_FOLDER_ID`: jalur alternatif, bot membuat spreadsheet lalu
>   `pindahkanDrive()` (PATCH `addParents`) ke folder pemilik;
> - `status_sheets` menambah baris `Tujuan spreadsheet` + field `tujuan_spreadsheet`.
> Bukti: `test/uji-sheets.mjs` **90 cek** (bagian 10-12 baru: kuota 403, `BUKU_SHEETS_ID`
> tidak membuat sheet kedua, folder dipindah via PATCH, folder salah -> `folder_tidak_siap`),
> suite **2558 LULUS / 0 GAGAL / 7 DILEWATI**, `npx vite build` sukses. Panduan pemilik
> `docs/GOOGLE-SHEETS.md` bagian 7 ditulis ulang (buat spreadsheet sendiri + isi
> `BUKU_SHEETS_ID`). **Belum diuji dengan Google sungguhan.**
>
> **Pembaruan terakhir: 2026-12-12 (kedua).** Sesi ini: **cermin Google Sheets**. Keluhan
> "lupa data taruh di mana, salah dikit mundur ke data lama, drive tidak menyelesaikan masalah"
> dijawab dengan cermin otomatis: **SQLite tetap buku asli**, Google Sheets hanya salinan yang
> bisa dibuka kapan saja dan dimuat balik. Modul baru `src/buku/sheets/` (google, sinkron,
> penanda, pulihkan, jadwal) + `src/tools/sheets.ts` (4 tool pemilik: `status_sheets`,
> `sinkron_sheets`, `pratinjau_pulih_sheets`, `pulihkan_dari_sheets`) + cabang pemulihan di
> `pulihkan-boot.mjs`. Tab spreadsheet: `_data` (mentah untuk pulih), `Buku` (jurnal terbaca),
> `Rekap` (bulanan + saldo), `Status` (**ditulis paling akhir**, berisi waktu sinkron + sidik).
> Tanpa dependency baru: JWT RS256 lewat `node:crypto` + `fetch`. Env baru `BUKU_SHEETS`
> (default false), `GOOGLE_SA_JSON` (JSON utuh atau base64), `BUKU_SHEETS_MENIT` (15),
> `BUKU_SHEETS_BAGIKAN`.
>
> Dua bug nyata ditemukan uji: (1) penanda sinkron sempat disimpan di tabel `pengaturan`, padahal
> tabel itu ikut dihitung dalam sidik isi data — akibatnya sidik berubah setiap penanda ditulis,
> sinkron tak pernah "tidak berubah", dan pemulihan tak pernah cocok. Dipindah ke berkas
> `data/sheets.json` (`penanda.ts`, tulis atomik). (2) `buatPaket` menamai berkas hanya sampai
> detik; dua paket di detik yang sama **saling menimpa** dan catatan pengiriman menyimpan nama,
> jadi paket bisa dianggap terkirim padahal hilang. Diperbaiki `jalurUnik()` di
> `src/backup/paket.ts` (akhiran `-2`, `-3`, …); `POLA_PAKET_RINGKAS` (`kirim-wa.ts`) dan
> `POLA_NAMA` (`impor-abk.ts`) diperluas menerima akhiran itu.
>
> Bukti: suite **2558 LULUS / 0 GAGAL / 7 DILEWATI**, `test/uji-sheets.mjs` 90 cek (Google
> tiruan, fetch ditambal, kunci RSA dibuat saat uji) didaftarkan ke `jalankan-semua-uji.cmd`,
> `uji-backup-saring-kirim.mjs` lulus 3× berturut, `npx vite build` sukses, boot nyata
> `node boot.mjs` (`WA_ENABLED=false`) `/healthz` 200. Panduan pemilik:
> `docs/GOOGLE-SHEETS.md`. Laporan: `artifacts/2026-12-12-sheets.md`.
>
> **Tab Startup terkunci (dikonfirmasi pemilik 2026-12-12): konfigurasi HANYA lewat berkas
> `.env`.** Karena itu sesi ini juga: memindahkan pembaca `.env` dari `boot.mjs` ke modul
> `baca-env.mjs` supaya bisa diuji (`test/uji-env.mjs`, 26 cek), menambah `SHEETS=` + dua
> peringatan boot saat `BUKU_SHEETS` nyala tapi `GOOGLE_SA_JSON`/`BUKU_SHEETS_BAGIKAN`
> kosong, memperjelas pesan `kredensial_rusak` agar menyebut base64, dan menulis ulang
> `docs/GOOGLE-SHEETS.md` bagian 6 (File Manager + `.env`, bukan tab Startup). `baca-env.mjs`
> masuk `$wajib` di `pack-upload.ps1` — tanpa itu boot gagal `ERR_MODULE_NOT_FOUND`.
> Terbukti: boot nyata dengan **hanya** `.env` (tanpa env proses) menghasilkan
> `WA=mati JADWAL=mati BUKU=nyala BUKU_GAJI=nyala SHEETS=nyala`, `/healthz` 200; zip
> `pterodactyl-upload-2026-12-12.zip` 99 entri, **tanpa** `.env`/`data/`/`auth_state/`,
> memuat `baca-env.mjs` dan `src/buku/sheets/*`.
> **Belum diuji dengan Google sungguhan dan belum diuji di panel.** Langkah pertama setelah
> panel menyala: chat "cek status sheets" lalu "sinkron sheets sekarang", buka tautannya.
>
> **Pembaruan terakhir: 2026-12-12.** Sesi ini: **kirim berkas & backup diperbaiki** setelah
> laporan panel "data berubah, autobackup jalan, tapi tidak ada berkas yang sampai". Tiga akar
> masalah: (1) `src/kirim/antrean.ts` dulu hanya mencatat jeda setelah kirim sukses → 5 percobaan
> habis dalam ~1,5 detik lalu berkas dibuang; sekarang ada `tungguUlang` + jeda tumbuh 15s→5m
> (`jedaUlangMs`, `KIRIM_ULANG_JEDA_MS` untuk uji), batas percobaan tetap 5. (2) Kegagalan
> permanen kini `catatGalat({sumber:'kirim:gagal_permanen'})` untuk teks DAN berkas, dan kabar ke
> dev tidak boleh memicu kabar baru (`PENANDA_LAPOR` + `sudahPemberitahuan`) — dulu berputar tanpa
> henti. (3) `jamKirimBackup()` dulu `jam % 24 === 0` (hanya 00:00); sekarang `jatuhTempoKirim()`
> = "sudah lewat N jam sejak kiriman sukses terakhir". Juga: log boot `paket dicek tiap jam` (bukan
> `(01:00)`), `pesan(error)` menyertakan `data`/`kode`/`status` Boom, dan **jeda 5 dtk diganti
> adaptif** (dasar 1,2 dtk; berlipat sampai 5 dtk hanya kalau >3 kiriman/menit ke nomor yang sama;
> `KIRIM_JEDA_ADAPTIF=0` mematikan — **sudah diganti lagi di pembaruan keempat: jeda per tujuan
> dihapus total**). Bukti: suite **2442 LULUS / 0 GAGAL / 7 DILEWATI** (exit 0),
> uji baru `uji-antrean-ulang.mjs` (11) + `uji-antrean-adaptif.mjs` (11), `uji-memori.mjs`
> diperbaiki (terbukti sudah gagal pada kode lama) dan didaftarkan ke `jalankan-semua-uji.cmd`,
> `npx vite build` sukses, boot nyata `/healthz` 200. Paket upload siap:
> `artifacts/pterodactyl-upload-2026-12-12.zip` (868,5 KB, 92 entry, `cmd /c pack.cmd` exit 0).
> Laporan: `artifacts/2026-12-12-perbaikan-kirim-backup.md`. **Belum diuji di panel.**
>
> **Yang MASIH TERBUKA:** sesi WhatsApp di panel tidak sehat (`bad-request` dari server, `init
> queries` gagal tiap menit, `Over 2000 messages into the future`). Itu bukan kode kita; perlu
> pairing ulang: pastikan hanya **satu container** jalan, hapus `auth_state/`, restart, scan QR.
> `auth_state/` jangan di-zip/dipulihkan (sesi hidup, terus maju). Setelah itu baru uji ulang
> kiriman berkas nyata. Kalau mau paket terkirim tiap jam di panel, set `BACKUP_KIRIM_JAM=1`.
>
> **Pembaruan terakhir: 2026-12-11 (keempat).** Sesi ini: **paket zip coba**
> `artifacts/pterodactyl-upload-2026-12-11.zip` (860 KB, 92 entry) dibuat lewat `cmd /c pack.cmd`
> (exit 0). Berisi `dist/` baru, `src/` (termasuk `format-wa.ts`, `log-wa.ts`, `akun.ts`), dan
> `BACA-INI.txt`. Istilah "bot" diganti "agent" di `BACA-INI.txt`, log `[izin]`/`[fitur]`, dan
> komentar `izin.ts`, supaya tidak salah menggambarkan arsitektur (semua balasan tetap dari model;
> channel cuma transport). Bukti: suite **2393 LULUS / 0 GAGAL / 7 DILEWATI** sesudah perubahan,
> build sukses, boot nyata `/healthz` ok, `POST /agents/agent/uji-zip` menjawab **202**.
>
> **Pembaruan terakhir: 2026-12-11 (ketiga).** Sesi ini: **kategori pertanian/peternakan dikenali**.
> Pertanyaan user "klien pertanian ga bakal ribet?" dijawab dengan **alias pada kategori bawaan**,
> bukan kategori baru: `src/buku/akun.ts` Penjualan dapat `panen`/`gabah`/`hasil kebun`, Pembelian
> dapat `pupuk`/`bibit`/`benih`/`pakan`/`pestisida`/`saprodi`/`ayam`/`lele` dll. Sebelumnya uji
> nyata `cariKategori` membuktikan "beli pupuk", "pakan ternak", "beli ayam", "panen padi" TIDAK
> dikenali (bot akan bolak-balik tanya kategori). `barisKategori()` menggabung alias bawaan saat
> dibaca, jadi buku lama ikut mengenali tanpa migrasi dan alias pemilik tidak hilang. Kategori
> tetap 23, skema tidak berubah, tanpa dependency baru. Bukti: uji baru
> `test/uji-kategori-usaha.mjs` (40 cek), suite **2393 LULUS / 0 GAGAL / 7 DILEWATI**, build
> sukses, boot nyata `/healthz` 200. Laporan: `artifacts/2026-12-11-kategori-pertanian.md`.
> **Belum diuji di panel / chat nyata.**
>
> **Pembaruan terakhir: 2026-12-11 (kedua).** Sesi ini: **console rapi — log WhatsApp disaring**.
> Modul baru `src/channels/log-wa.ts` dipasang lewat opsi `logger` di `makeWASocket`: kebisingan
> normal Baileys (failed to decrypt, no matching sessions, messages into the future, retry receipt,
> pergantian sesi) tidak lagi mencetak JSON mentah satu per satu, hanya diringkas satu baris tiap
> 5 menit dengan kalimat manusia; galat baru tetap tampil satu baris tanpa `pid`/`hostname`. Env
> baru `WA_LOG_LEVEL` (default `warn`). Tanpa dependency baru, skema DB tidak berubah. Uji baru
> `test/uji-log-wa.mjs` (20 cek). Bukti: suite **2353 LULUS / 0 GAGAL / 7 DILEWATI**, build sukses,
> boot nyata `/healthz` 200. Laporan: `artifacts/2026-12-11-log-wa-dan-format-chat.md`. **Belum
> diuji di panel.**
>
> **Pembaruan terakhir: 2026-12-11.** Sesi ini: **feel pencatatan + format chat WhatsApp**.
> Keluhan user dari screenshot (Rp50.000 muncul dua kali di satu pesan; balasan datar tanpa
> penekanan) dijawab tanpa menyentuh data: modul baru `src/agents/format-wa.ts` jadi satu sumber
> aturan bentuk balasan WhatsApp (dipakai blok pembukuan **dan** percakapan umum lewat
> `agent.ts`), `ATURAN_UMUM` dapat aturan **JANGAN MENEBAK MODAL** (HPP hanya dari angka yang
> user sebut/benarkan) dan **URUTAN PENCATATAN** (beli dulu, baru jual; alarm stok tanpa kata
> "sistem"). Skema DB tidak berubah, tanpa dependency baru. Bukti: suite **2333 LULUS / 0 GAGAL /
> 7 DILEWATI**, build sukses, boot nyata `/healthz` 200. Uji rapuh tanggal `uji-sesuaikan-saldo.mjs`
> (gagal tiap tanggal 1–10, terbukti gagal juga sebelum perubahan ini lewat `git stash`) diperbaiki
> jadi 34/0. Laporan: `artifacts/2026-12-11-feel-pencatatan-format-wa.md`. **Belum diuji di panel.**
> Paragraf kembar di screenshot **belum dijelaskan** (butuh log).
>
> **Pembaruan terakhir: 2026-12-10 (kedua).** Sesi ini: **backup dua jalur — otomatis tiap jam
> + manual**. `konfigurasiJobBackup()` sekarang 3 job berurutan (`backup-harian` tiap jam →
> `rawat-backup` 04:00 → `backup-kirim` tiap 1 jam **paling akhir**), `backup-mingguan`/
> `backup-bulanan` keluar dari jadwal tapi masih bisa `jalan_job`. Default `BACKUP_JAM_PAKET`
> jadi **1** dan `BACKUP_SIMPAN_RINGKAS` jadi **24**; `rawatPaket({ janganHapus })` melindungi
> paket `antre`/`gagal` dari retensi; `daftar_backup` dapat blok `ringkas`. Uji baru
> `test/uji-backup-alur-jam.mjs`. Bukti: suite **2330 LULUS / 0 GAGAL / 7 DILEWATI**, build
> sukses, boot nyata mencetak `[backup] paket tiap 1 jam (01:00), simpan 24, kirim tiap 1 jam`,
> zip upload 89 entry bersih. Laporan: `artifacts/2026-12-10-backup-dua-jalur.md`.
> **Belum diuji di panel.** `git push` masih gagal **403** (kredensial beda akun).
>
> **Pembaruan terakhir: 2026-12-10.** Sesi ini: **perbaikan sidik backup yang buta terhadap
> UPDATE**.
>
> `src/backup/sidik.ts` dulu menghitung `COUNT(*)`+`MAX(id)` per tabel, jadi `UPDATE` (absensi
> ulang, faktur lunas, `ubah_karyawan`, tutup periode, `ingat`, ubah setelan) tidak pernah
> mengubah sidik → hari itu dilewati `tidak_ada_perubahan` sampai `BACKUP_PAKSA_JAM` habis.
> Sekarang yang di-hash **isi baris** (`SELECT * ORDER BY rowid`, `JSON` per baris, `sha256` per
> tabel lalu gabungan), bertahap 50.000 baris, aman `BigInt`, tabel kosong tetap ikut. Format
> berkas naik ke **`v: 2`**; sidik lama tanpa `v` dianggap tidak ada → satu paket baru sesudah
> upgrade. `TABEL_SIDIK` **tidak diubah**; skema DB tidak berubah; tanpa dependency baru.
>
> Bukti: `test/uji-backup-sidik.mjs` **60 cek lulus**, suite penuh **2261 LULUS / 0 GAGAL /
> 7 DILEWATI**, `npx vite build` sukses, boot nyata mencetak `[backup]` dan `/healthz` = ok, dan
> perbaikan terbukti pada `pembukuan.db`+`agent.db` **asli** yang diekstrak dari
> `backup-ringkas-20261209-172207.abk` (UPDATE 1 baris karyawan mengubah sidik; dikembalikan →
> sidik sama lagi). Laporan: `artifacts/2026-12-09-backup-tidak-jalan.md`.
>
> **Penyebab paket berhenti di panel 2026-12-09 15:00–20:39 BELUM dipastikan.** Yang terbukti dari
> dua paket asli (16:00:43 dan 17:22:07 WIB): isinya **identik** (hanya 1 byte *schema cookie*
> berbeda karena `VACUUM INTO`), kunci `job` `backup-harian` berhenti di slot `T15`, dan
> `outbox`/`backup_terkirim`/`kirim` berhenti di `2026-12-09T08:00:43Z` (= 15:00:43 WIB) — padahal
> `rawat-db` (03:00), `rawat-sampah` (04:30), `galat-harian` (08:00) tetap tercatat 2026-12-09,
> jadi penjadwal **hidup** di awal hari. Paket 16:00 dan 17:22 **tidak** meninggalkan kunci `job`
> maupun baris `outbox`; jalur normal selalu menulis keduanya. Kandidat yang belum bisa dipisahkan
> tanpa log panel: (a) proses restart-loop 15:00–20:39, (b) `WA_DEV_NUMBER` kosong sehingga
> `kabarBackup` hanya `console.warn` dan paket lahir dari jalur manual, (c) `data/` dipulihkan /
> dipindah sehingga `agent.db` yang dipaketkan bukan yang aktif.
> **Yang dibutuhkan:** `logs/app-2026-12-09.log` dari panel (File Manager), seluruh hari itu.
>
> **Belum diuji di panel.**
>
> ---
>
> **Pembaruan 2026-12-09.** Dua pekerjaan selesai di sesi itu.
>
> **1. Nametag** (nama panggilan bot): tabel `pengaturan` di `agent.db`, tool `beri_nama`,
> `blokNama()` yang selalu ditempel, nama bawaan **Fili**, global untuk semua nomor. Bukti:
> `test/uji-nametag.mjs` (27 cek) + `test/e2e-nametag.mjs` (11 cek) + `uji-model-nyata-nametag.mjs`
> (5 cek model sungguhan), laporan `artifacts/2026-12-09-nametag.md`.
>
> **2. Paket hemat token "B. Aman"**: pengukuran `pemakaian` + tool dev `pemakaian_token`,
> urutan prompt untuk cache (Waktu sekarang di akhir), kompaksi lewat env default mati
> (`CUSTOM_KOMPAKSI_*`), ramping deskripsi tool −639 char, batas hasil tool (`src/tools/ringkas.ts`,
> dipakai di `buku_besar`). Ukur: user biasa ~4.559 token/turn; pemilik pembukuan+gaji ~22.534
> token/turn karena 64 tool. Bukti: `test/uji-pemakaian.mjs` (17), `test/e2e-pemakaian.mjs` (14),
> `test/uji-ringkas.mjs` (22), alat ukur `test/ukur-token.mjs`, suite penuh
> **2241 cek / 0 gagal / 7 dilewati** (`artifacts/suite-token.log`), laporan
> `artifacts/2026-12-09-paket-token.md`.
>
> **Belum diuji lewat WhatsApp/panel.** Efek cache prefix belum diukur di provider nyata (kolom
> `cache_read`/`cache_write` sudah ada dan terisi kalau provider mengirimnya). `pack.cmd` masih
> belum dibuat ulang: zip terakhir belum memuat nametag maupun paket token.
>
> **Pembaruan 2026-12-08.** Bagian 15-17 `pembahasan1.md` sudah selesai di kode dan
> di-commit (`d917f46`). Lihat bagian **0** di bawah. Bagian 1-8 di bawah ini ditulis
> 2026-12-06 dan masih berlaku untuk hal-hal di luar pekerjaan 2026-12-07/08.
>
> **Sesi planning backend ditutup 2026-12-08.** Semua kode sudah di-commit dan di-push
> (`86a593e`). Sesi berikutnya membuka **topik baru**, tidak melanjutkan `pembahasan1.md`.
> Satu pekerjaan yang masih menggantung: `cmd /c pack.cmd` (zip upload) belum dibuat ulang
> setelah pesan suara + izin chat + sidik backup.

---

## 0. Kondisi paling baru (2026-12-19) — baca ini dulu

**Branch kerja:** `main` (sejak 2026-12-19, sesudah `upgrade-flue3` di-merge). `main` sekarang
**berisi Flue 3** (`3.0.0-beta.4`), bukan lagi v2.3.1. Jalan pulang ke v2.3.1 = commit `dffb5f3`
(induk merge) atau zip Flue 2 lama di `artifacts/`. Branch **`deploy`** = rakit otomatis untuk
server. Laporan terbaru: `artifacts/2026-12-19-merge-ke-main.md`,
`artifacts/2026-12-19-panel-boot-error.md`, `artifacts/2026-12-19-gambar-dikecilkan.md`.

### Gambar besar dikecilkan otomatis (2026-12-19, sesi kedua)

Flue 3 membatasi data gambar 4.718.592 karakter base64 (~3,4 MB berkas asli; Flue 2: 14 MiB).
Kode lama **membuang** gambar yang lebih besar tanpa memberi tahu user, jadi foto kamera HP
(4-8 MB) tidak pernah sampai ke model.

Sekarang `src/channels/gambar.ts` (`siapkanGambar()`) mengecilkan lebih dulu:
- Gambar yang **sudah muat tidak diubah sama sekali** (byte + format asli, kualitas utuh).
- Gambar besar: sisi `2000→640`, mutu JPEG `88→38`, diturunkan bertahap sampai muat.
- `rotate()` menormalkan EXIF (foto potret tidak miring); PNG transparan jadi **putih**.
- **`mimeType` diambil dari format ASLI** (`sharp.metadata()`), bukan mime kiriman WhatsApp:
  runtime memeriksa tanda tangan berkas (`hasImageSignature`), dan mime palsu membuat **seluruh
  pesan** ditolak. Bug ini ditemukan uji pada percobaan pertama.
- Berkas rusak -> user diberi tahu satu kalimat, bukan diam.
- `sharp` **bukan dependency baru** (sudah dipakai ekspor PNG/chart/dashboard). Tanpa env baru.

Bukti: `test/uji-gambar.mjs` **28 cek**; ke server Flue 3 sungguhan gambar hasil pengecilan
**202 diterima** vs asli **413 ditolak**; suite **3256 LULUS / 0 GAGAL / 74 berkas**; build sukses;
boot nyata `/healthz` 200. **Belum diuji di panel** (belum kirim foto HP sungguhan).

### Sesi 2026-12-19: server panel berhenti saat boot (dua sebab)

Log panel menunjukkan DUA kegagalan berbeda dalam satu boot:

1. **`Cannot find module '/home/container/index.js'`** — **salah kita, sudah ditutup.**
   Panel ini ternyata memakai `CMD_RUN` = `node index.js`, bukan `npm start` seperti yang
   dicatat 2026-12-02. Kita tidak punya `index.js`. Startup terkunci, jadi berkas itu yang
   disediakan: `flue/apps/agent/index.js` isinya `import './boot.mjs';`.
   **Wajib `import`, bukan `require`** — `boot.mjs` ber-top-level await dan `require()` gagal
   `ERR_REQUIRE_ASYNC_MODULE` (sudah diuji dua-duanya). Hasilnya `npm start` **dan**
   `node index.js` dua-duanya jalan (`/healthz` 200).
   Pagar `index.js` ditambahkan ke `pack-upload.ps1`, `buat-deploy.ps1`, `cek-zip.mjs`.
   Zip baru: `artifacts/pterodactyl-upload-2026-12-19.zip` (116 entry). Branch `deploy` = `56c376c`.
2. **`EALLOWGIT`** — **sebab belum pasti.** `.npmrc` kita sudah benar (`allow-git=all`) dan ikut
   terkirim di branch `deploy`. npm 12 sekarang default `none` (npm 11 default `all`; image
   membawa npm 12.2.3 dengan Node 26.13.0). Pesan "have been disabled" (tanpa `non-root`) berarti
   `.npmrc` **tidak terbaca** di folder tempat `npm install` jalan. Dugaan terkuat: yang terpasang
   di `/home/container` adalah **repo root**, bukan isi `flue/apps/agent/` (ini juga menjelaskan
   kenapa `index.js` tidak ada). **Perlu dicek di File Manager dulu** — jangan dianggap pasti.

Suite: **3228 lulus / 0 gagal / 73 berkas** (tidak ada uji baru; `index.js` diuji dengan boot
nyata). Tidak ada env baru.

**Catatan: `CMD_RUN` di panel ini beda dari yang dicatat 2026-12-02.** Jangan lagi menganggap
`npm start` satu-satunya kemungkinan; `index.js` sudah ada supaya dua-duanya jalan.

**Branch kerja:** `main` (sejak 2026-12-19, sesudah `upgrade-flue3` di-merge). `main` sekarang
berisi Flue 3. Jalan pulang ke v2.3.1 = commit `dffb5f3`.
Laporan terbaru: `artifacts/2026-12-19-merge-ke-main.md`.

### Sesi 2026-12-18: upgrade Flue 2.3.1 -> 3.0.0-beta.4

Semua kerja di branch `upgrade-flue3`; `main` tidak disentuh. Yang berubah di app:

- `src/db.ts` -> `sqlite('./data/agents')`. Flue 3 menyimpan satu berkas SQLite **per
  percakapan**; argumen `sqlite()` adalah **folder**, bukan berkas. Nama `flue.db` tidak bisa
  dipakai: di panel sudah ada **berkas** bernama itu dan `mkdir` gagal (`EEXIST`). Riwayat Flue 2
  dibiarkan di disk (tidak dibaca, tidak dihapus) dan **tidak bisa dibaca v3**.
- 149 hasil tool (`return { output: X }`) -> `return JSON.stringify(X)` di 13 berkas. v3
  memakai string sebagai hasil tool; `JSON.stringify(undefined)` = `undefined` = hasil kosong.
- `src/tools/fetch.ts` + `search.ts`: `signal` diambil dari `context.abortSignal`; `timeoutMs` dan
  `annotations` dihapus (tidak ada di v3).
- `src/log.ts` ditulis ulang: `observe()` sudah tidak ada. `onReport(handler)` hanya
  **mendaftarkan** handler; laporan `task_faulted`/`storage_failed`/`task_interrupted`/
  `migration_failed`/`task_outdated` -> kirim ke dev, `extension_error`/`host_error`/
  `task_error`/`listener_error` -> catat lokal.
- **Galat per-tool**: Pi v3 **tidak** melaporkan tool yang melempar galat biasa lewat `onReport`
  (hanya `cancel` dan pelanggaran structured output di `harness/tool.js:828`). Karena fitur
  "riwayat galat tool" tidak boleh hilang, ada pembungkus `src/tools/jaga.ts` (`jagaTool()`)
  yang dipasang lewat `pasangTool()` di `src/agents/agent.ts` (91 tool). Perilaku tetap: galat
  dilempar ulang ke model, hanya dicatat lebih dulu; dilewati kalau `context.abortSignal.aborted`.
- `klien.send()` -> `klien.dispatch(req, { signal })` + `klien.read(terima, { signal })` di
  `src/channels/whatsapp.ts` dan `src/jadwal.ts`. **`read()` tidak lagi melempar saat gagal**: ia
  mengembalikan `{ status: 'unanswered', reason, detail }`. Kegagalan dilaporkan lewat
  `laporBalasanGagal()`; `reason: 'aborted'` (batas waktu/restart) hanya dicatat lokal supaya
  dev tidak menerima GALAT palsu setiap restart.
- `response.usage` dihapus: token dijumlah dari `usage` pesan asisten di `response.messages`.
- `BATAS_GAMBAR_BASE64` 14 MiB -> `4_718_592` (batas `MAX_IMAGE_DATA_LENGTH` v3).
- Backup: `daftarDb()` sekarang hanya `agent` + `pembukuan` (tanpa `flue`), `TABEL_KUNCI` tanpa
  `flue`, manifest `skema: { agent, pembukuan }`. `data/agents/` **sengaja tidak ikut paket**
  (satu berkas per percakapan; paket hanya membawa `agent.db` + `pembukuan.db`).
- Pemulihan **penuh** tetap menukar seluruh `data/`, jadi `data/agents/` pindah ke
  `data.sebelum-pulih-<stamp>/` — tidak hilang, tetapi bot mulai dari percakapan kosong. Ini
  perilaku yang sama dengan `flue.db` di v2; sekarang disebut di log.
- `CUSTOM_KOMPAKSI_MODEL` tidak berlaku lagi (v3 selalu memakai model agent sendiri). Barisnya
  dihapus dari `.env.example`; bot memberi tahu **sekali** saat boot kalau masih diisi, supaya
  yang punya baris itu di `.env` tahu sebabnya.
- Uji: **24 berkas** dapat pembungkus `baca()` (toleran Promise/`undefined`/string/objek) supaya
  ~905 asersi `.output` tetap sah, **53 panggilan `.run()`** langsung dibungkus, **14 berkas**
  `klien.send(` -> `klien.dispatch(` (15 titik). Uji baru `test/uji-log-v3.mjs` (36 cek) sudah
  **terdaftar** di `test/jalankan-semua-uji.cmd`.

**Bukti lokal (2026-12-18):**
- `npm install --ignore-scripts` di `sandbox/`: `added 12, removed 83, changed 44`;
  `node_modules` 264 MB -> 271,9 MB. Terpasang `@flue/runtime|sdk|cli|vite` = `3.0.0-beta.4`,
  `@earendil-works/pi-ai` = `1.8.0`.
- `npx vite build` sukses (`dist/app.mjs` 3,92 kB, `dist/server.mjs` 4,64 kB, chunk provider
  ~808 kB; hanya peringatan `MODULE_LEVEL_DIRECTIVE` untuk `"use agent"`).
- Suite penuh: **3215 LULUS / 0 GAGAL / 72 berkas**, exit 0.
- Boot nyata (`WA_ENABLED=false`, semua fitur penting nyala, 90 tool): `/healthz` 200;
  `POST /agents/agent/...` -> 202; `GET /submissions/<id>?wait=20` dengan model yang tidak bisa
  dihubungi -> `{"status":"unanswered","reason":"model_error","detail":"..."}` (jalur
  `laporBalasanGagal` benar).

**Belum terbukti:** tidak ada satu pun yang diuji di panel Pterodactyl. `npm install` di server
belum dicoba dengan versi baru; `node_modules` server akan berubah besar (12 paket masuk,
83 keluar). **Jangan kirim zip ke server sebelum user memutuskan.**

### Bug yang ditemukan & ditutup: `package-lock.json` tertinggal di 2.3.1

Ditemukan tepat sebelum commit. `package.json` sudah `3.0.0-beta.4`, tetapi `package-lock.json`
masih `2.3.1`. **Build lokal tetap sukses** karena `vite build` tidak membaca lock, jadi tidak
terlihat dari build maupun suite uji.

Sebabnya: `sync.cmd` memakai `robocopy /MIR` dari `flue/apps/agent/` ke `sandbox/`, jadi lock
**lama dari source** menimpa lock baru yang ditulis `npm install` di sandbox. Saat install
dilakukan, langkah "salin lock balik ke source" terlewat.

Akibatnya kalau dikirim: `npm install` di panel menolak (`lock file does not satisfy`),
`node_modules` tidak lengkap, bot **tidak pernah hidup**.

Perbaikan:
- `npm install --package-lock-only --ignore-scripts` di `sandbox/`, lalu lock disalin balik ke
  `flue/apps/agent/package-lock.json`. Sesudah itu `npm install --dry-run` = `up to date`, dan
  `npm ls --depth=0` bersih (tidak ada `invalid`/`missing`).
- Pagar `cek-lock.mjs` (dipanggil `pack-upload.ps1` sebelum zip): 14 dependency langsung harus
  sama persis + tiap paket harus ada di lock. Diuji dua arah: cocok -> exit 0; dirusak -> tolak.
- Pagar `cek-zip.mjs` (dipanggil sesudah zip): berkas wajib harus ada, `.env`/`data/`/
  `auth_state/`/`node_modules/`/`.git/` harus tidak ada; zip melanggar dihapus.
- Dependency langsung **tidak berubah** (baileys 6.7.24, libsignal 6.0.0, sharp 0.35.6,
  exceljs 4.4.0, pdfkit 0.21.0, hono 4.13.23, valibot 1.5.0, vite 8.4.0). Yang bergeser hanya
  transitive Flue/Pi + alat build (`express`, `esbuild`, `@modelcontextprotocol/sdk` keluar).

Sesudah perbaikan: suite **3215 LULUS / 0 GAGAL / 72 berkas** (ulang), build sukses, boot nyata
`/healthz` 200, zip **1.081,4 KB / 114 entry** lolos kedua pagar. **Belum diunggah.**

**Yang perlu diputuskan user sebelum deploy:**
1. Deploy dari `upgrade-flue3` atau tunggu? `main` masih v2.3.1 dan tetap bisa dipakai.
2. `data/agents/` tidak ikut paket backup: kalau server bermasalah, riwayat percakapan Flue 3
   hanya ada di disk server. (Pembukuan tetap aman: ada di Sheets + `.xlsx` harian.)

### Sesi 2026-12-18 (lanjutan): deploy lewat git, branch `deploy`

User ingin berhenti upload zip manual. **Koreksi penting:** Pterodactyl tidak punya fitur
"connect to GitHub"; auto-pull hanya satu baris startup command dan startup di panel ini
**terkunci**. Jadi penarikan dilakukan `boot.mjs` kita (image `yolks:nodejs_26` sudah berisi
`git`; repo publik, jadi tanpa token).

Keputusan user: **tarik hanya saat diminta** (bukan tiap boot), repo **publik**.

- `buat-deploy.ps1`/`.cmd`: sync -> build -> cek lock -> rakit **112 berkas** (9 root +
  `baca-env.mjs` + `src/` 96 + `dist/` 6 + `BACA-DEPLOY.txt`) -> commit lewat index sementara
  (working tree & branch aktif **tidak tersentuh**) -> push -> **verifikasi `git ls-remote`**.
- `src/deploy/tarik.ts` + pemanggilan di `boot.mjs` sebelum `dist/server.mjs`: kalau ada
  `data/ctl/update.json`, berkas itu diganti nama dulu (tidak diulang tiap boot), `git fetch
  --depth 1 origin deploy` -> `reset --hard`, hasil ke `data/ctl/update-hasil.json`. Gagal ->
  commit lama dipulihkan, bot jalan versi lama. Tidak ada `git clean`.
- `test/uji-tarik-update.mjs`: **13 cek**, terdaftar di suite. Suite **3228 / 0 gagal /
  73 berkas**. Build sukses, boot nyata `/healthz` 200 (tanpa `update.json` modul benar-benar
  diam).
- End-to-end: folder tiruan berisi `data/` + `auth_state/` + `.env` -> tarik dari GitHub
  sungguhan -> kode masuk, **data & .env utuh**, lalu rilis kedua (`feb0616` -> `40bb61f`)
  ikut tertarik di boot berikutnya, `/healthz` 200.
- Branch `deploy` di remote = `40bb61f` (induk `feb0616` tersambung, jadi `git revert` mungkin).
- Dua bug ditemukan & ditutup: (a) `git push` menulis ke stderr sehingga
  `$ErrorActionPreference='Stop'` membuat skrip berhenti padahal push **berhasil** -> sekarang
  lewat `cmd /c` + verifikasi remote; (b) remote `origin` yang menunjuk alamat lain tidak pernah
  dikoreksi -> sekarang `remote get-url` diperiksa dan `set-url` bila beda.
- Panduan user: **`docs/DEPLOY-GIT.md`**. Laporan: `artifacts/2026-12-18-deploy-git.md`.
- **Belum diuji di panel.** Pemasangan pertama tetap manual sekali (server harus sudah punya
  `boot.mjs` berisi logika ini sebelum bisa menarik apa pun).

### Sesi 2026-12-15: merge `batas-expired` -> `main` (fast-forward)

Atas perintah user, `batas-expired` di-merge ke `main` dengan fast-forward (`40be5db..f0353a3`)
lalu di-push ke `origin/main`. Tidak ada konflik karena `origin/main` adalah leluhur
`batas-expired`. Sebelum merge: `sync.cmd`, `npx vite build` sukses, suite penuh exit code 0.

Sesudah merge, blok **STATUS BRANCH** di `AGENTS.md`, `HANDOFF.md`, `docs/STATUS.md`,
`docs/RULES.md`, `docs/NEXT-SESSION.md`, dan `README.md` diubah dari "BEKU" menjadi
**"BEBAS — boleh commit ke main lagi"**. Branch `batas-expired` dan `env-sheet-cadangan` tetap
ada sebagai riwayat.

**Belum dibuktikan di panel.** Semua bukti masih lokal dengan Google tiruan.

### Sesi 2026-12-14: `bangun_ulang_daftar` tidak pernah membuat ulang tab `Daftar`

Ditemukan saat menyusun panduan uji untuk pemilik (`artifacts/data-dummy-2026-12-14/`),
bukan saat menguji panel. Skenario: pemilik menghapus tab `Daftar` lalu meminta
"bangun ulang daftar sheets".

Rantai sebabnya:

1. `tulisTab()` selalu memanggil `kosongkanTab()` dulu (supaya baris lama tidak
   tertinggal saat isi menyusut).
2. Google menolak `values/...:clear` untuk tab yang **tidak ada**:
   `400 Unable to parse range: Daftar!A1`.
3. Galat itu ditelan `catch` di `tulisDaftar()` (disengaja: kegagalan menulis peta
   tidak boleh menggagalkan cermin).
4. `bangunUlangDaftar()` **tidak memeriksa** hasilnya, selalu `ok: true`.

Akibatnya pemilik melihat "Tab Daftar ditulis ulang: 0 -> 3 buku" padahal tabnya
masih tidak ada.

Perbaikan:

- `sinkron.ts`: `tulisDaftar()` memanggil `pastikanTab(id, [TAB_DAFTAR])` **sebelum**
  menulis, dan mengembalikan `boolean` (dulu `void`). `tulisDaftarSekarang()` ikut
  `boolean`.
- `rapikan.ts`: `bangunUlangDaftar()` mengembalikan `ok:false` + kode
  **`gagal_tulis_daftar`** kalau penulisan gagal, dan menghitung `sesudah` dengan
  **membaca ulang** tab, bukan menebak dari database.
- Efek samping bagus: sinkron rutin kini juga memulihkan `Daftar` yang dihapus
  pemilik, tanpa aksi manual.

**Kenapa uji lama tidak menangkapnya:** tiruan Google di `test/uji-sheets-daftar.mjs`
melonggarkan `:clear` — tab yang tidak ada justru **dibuat** diam-diam. Sekarang
tiruan itu **ketat** (400 untuk tab yang tidak ada), dengan komentar agar tidak
dilonggarkan lagi, plus cek baru "Daftar benar-benar punya baris".

**Bukti:** `test/uji-sheets-daftar.mjs` **65 cek / 0 gagal** (naik dari 64);
skrip bukti `artifacts/data-dummy-2026-12-14/skrip/bukti-daftar-hapus.mjs`
(tiruan ketat, membuktikan sebelum = gagal / sesudah = 4 baris); suite penuh
**70 berkas / 0 GAGAL**; `npx vite build` sukses; boot nyata `PORT=5099`
`/healthz` **200 ok**.

**Tidak berubah:** format `_data#N`/`Status#N`/`Daftar` 8 kolom, `sidikCermin()`,
`TABEL_SIDIK`, `.abk`, `.xlsx`, skema DB. Tidak ada env/dependency baru.

**Belum diuji di panel maupun Google Sheets sungguhan.**

### Sesi 2026-12-14 (sebelumnya): tab `Daftar` Sheets tidak lagi mengecil

Pemilik melihat tab `Daftar` hanya memuat buku 3/5/6 padahal `_data#7`, `Buku#7`, `Rekap#7`,
`Status#7` ada. Desain lengkap (disetujui pemilik) di
`artifacts/2026-12-14-desain-sheets.md`; laporan hasil kerja di
`artifacts/2026-12-14-sheets-daftar-lengkap.md`.

Tiga cacat, satu keluarga:

1. **`Daftar` disusun hanya dari berkas penanda lokal** `data/sheets.json`
   (`tulisDaftar()` lama menyaring `penanda.id !== spreadsheet_ini -> continue`). Penanda
   hilang/rusak/reinstall = buku lenyap dari daftar walau tabnya utuh.
2. **`auto-pulih.ts` berhenti di `Daftar`** selama daftarnya tidak kosong
   (`if (dariDaftar.length > 0) return dariDaftar;`), jadi buku yang tidak terdaftar **tidak
   pernah dipulihkan** — pemulihan lalu menimpa database dengan data yang lebih sedikit.
3. **`pastikanSpreadsheet()` menghapus penanda lalu membuat spreadsheet baru diam-diam**
   saat ID tidak ditemukan — data terpecah ke dua berkas tanpa pemberitahuan.

Perbaikan (prinsip: **judul tab adalah sumber kebenaran**, `Daftar` hanya peta):

- `tab.ts`: `idDariTabData()`, `idDariTabBuku()`, `AWALAN_ARSIP` (`arsip_`), `tabDataArsip()`
  dkk., `tabDiarsipkan()`.
- `daftar.ts`: `KeadaanBuku` (`lengkap`/`tanpa_status`/`kosong`/`yatim`/`arsip`);
  `JUDUL_DAFTAR` 8 kolom (+`keadaan`, +`tab_data`); `gabungDaftar()`; `uraiStatus()` +
  `lengkapiDariStatus()`.
- `sinkron.ts`: `susunDaftarLengkap()` (gabungan tab + penanda + database, membaca `Status#N`
  ~15 baris per buku); `tulisDaftarSekarang()`; `Status#N` +`nama`/`pemilik_jid`/`tipe_buku`/
  `spreadsheet_id` dan `versi_sheets=3`; `pastikanSpreadsheet()` → `spreadsheet_hilang` di
  **kedua** jalur (`BUKU_SHEETS_ID` dan penanda).
- `auto-pulih.ts`: `kandidatBuku()` = gabungan tab + `Daftar`; buku non-lengkap masuk
  `dilewati[]` dengan alasan, bukan menggagalkan semua.
- `rapikan.ts` (**baru**) + tool **`rapikan_sheets`** (khusus pemilik, 5 aksi): `periksa`
  (baca saja), `bangun_ulang_daftar`, `arsipkan_yatim`, `pulihkan_yatim`, `lupakan_spreadsheet`.
  Semua aksi perusak wajib `konfirmasi: true`. **Tidak ada rename tab otomatis** saat sinkron
  rutin — mengganti nama tab bisa gagal separuh jalan.

**Tidak berubah:** format `_data#N`, `sidikCermin()`, `TABEL_SIDIK`, `.abk`, `.xlsx`, skema DB.
Sheet lama tetap terbaca; tidak perlu migrasi manual.

**Bukti:** `test/uji-sheets-daftar.mjs` **64 cek / 0 gagal** (Google ditiru, tanpa jaringan),
`test/uji-sheets.mjs` **137 cek / 0 gagal** (dua cek lama diubah karena memang disengaja
berubah: `versi_sheets` 2→3, judul `Daftar` 5→8 kolom; uji kini membersihkan
`data/sheets.json` di awal — penanda basi tidak lagi dibuang diam-diam). Suite penuh
**66 berkas / 0 gagal**. `npx vite build` sukses. Boot nyata `/healthz` **200 ok**.

**BAHAYA — jangan jalankan `pulihkan_dari_sheets` pada data pemilik sebelum perbaikan ini
terpasang di panel.** Kode lama hanya memulihkan buku yang ada di `Daftar` lalu menimpa
database.

**Belum diuji di panel maupun di spreadsheet sungguhan.** Urutan uji yang disarankan ada di
`artifacts/2026-12-14-sheets-daftar-lengkap.md` bagian 6 (10 langkah, pakai spreadsheet baru).

### Sesi 2026-12-14 (sebelumnya): tiga bug dari uji manual HP (laporan: `artifacts/2026-12-14-bug-uji-manual-hp.md`)

1. **`[JADWAL] laporan-mingguan gagal — mintaModel is not defined`** (bug kode nyata,
   ada sejak commit awal `fff9984`). `laporanMingguan()` memanggil `mintaModel` yang tidak
   pernah ada; nama benar `panggilModel`. Ikut diperbaiki: `jalankanJob()` kini menulis kunci
   harian **juga saat gagal**, jadi satu kegagalan = satu kabar (dulu 5 pesan, 08:01–08:05,
   karena dicoba ulang tiap menit dalam jendela toleransi 5 menit). Uji baru
   `test/uji-jadwal-mingguan.mjs` (10 cek). **`uji-jadwal.mjs` akhirnya didaftarkan** ke suite —
   sebelumnya tidak pernah ikut, itu sebabnya bug ini lolos.
2. **Gambar dashboard terkirim, teks model tidak.** Gambar masuk antrean di `useAgentFinish`
   (sebelum balasan selesai), teks sesudah balasan selesai — jadi balasan tanpa teks = gambar
   saja. Dua penyebab ditutup: `catatPemakaian` tidak pernah melempar lagi (angka `NaN` →
   `angkaAman()`, penulisan DB `try/catch`; hook `useResponseFinish` fail-fast), hook di
   `agent.ts` dibungkus `try/catch`, dan `format-wa.ts` dapat aturan **"SETIAP balasan wajib
   berisi kalimat"**. Uji baru `test/uji-pemakaian-aman.mjs` (9 cek).
3. **Ekspor terasa "data hilang".** `rekap_periode` tidak punya daftar transaksi sama sekali.
   Sekarang `riwayatTransaksi()` + `tabelRiwayatPenuh()`: setiap XLSX/CSV/ZIP membawa tabel
   "Seluruh Transaksi" (semua catatan, batas 2000, dipotong **diberitahu**); PDF/PNG tetap
   ringkas. Jenis ekspor baru **`riwayat`**; `batas` tool naik 500 → 2000. Uji baru
   `test/uji-ekspor-riwayat.mjs` (30 cek).

**Lanjutan sesi yang sama (`fdc4def`, laporan `artifacts/2026-12-14-ekspor-satu-berkas.md`):**
pemilik menulis di `sisatest.txt` A2 *"ini Namanya rekap harian, harusnya total semuanya"*.
Jadi bukan cuma tabel tambahan — bentuk berkasnya diubah: `dokumenPembukuanLengkap()` memberi
judul **"Rekap Pembukuan"** dan nama berkas **`Rekap_<dari>_<sampai>_<usaha>`**, dengan tabel
"Seluruh Transaksi" di depan. Ringkasan + tabel laporan asli tetap di bawahnya, jadi pertanyaan
"rekap hari ini" tetap terjawab. `bangunDokumen()` memakai dokumen ini untuk semua jenis
XLSX/CSV/ZIP **kecuali** `rekap_gaji` (data karyawan) dan `riwayat` (memang tanpa ringkasan).
PDF/PNG tetap ringkas. `uji-ekspor-riwayat` naik 30 → **39 cek**. Suite tetap **34 berkas
LULUS / 0 GAGAL**, build sukses, boot `/healthz` 200.

**Bukti:** suite penuh **34 berkas LULUS / 0 GAGAL** (naik dari 30), `npx vite build` sukses,
boot nyata `PORT=3999` `/healthz` **200 ok** + log boot bersih. **Belum diuji di panel.**

**Ditunda (menunggu keputusan user):** `Media upload failed on all hosts` saat kirim slip PDF
(galat server WhatsApp, bukan kode kita — antrean sudah retry 5x; usulan: naikkan batas
percobaan berkas atau tambah jalur cadangan PNG). `koneksi terputus (kode 428)` =
`connectionClosed` dari WhatsApp, `sambung()` sudah auto-reconnect. Log backup
`dilewati: belum_jatuh_tempo` memang desainnya.

### Kondisi 2026-12-13 (masih berlaku untuk sisanya)

| Hal | Nilai |
|---|---|
| HEAD ter-push | `f0353a3` "fix(sheets): sinkron manual menyinkronkan semua buku, bukan hanya buku aktif" |
| Remote | `https://github.com/hamdandzrpl/myfili-agents.git`, branch `main` (plus `upgrade-flue3` dan `batas-expired` sebagai riwayat) |
| **Branch kerja** | **`main`** (sejak 2026-12-19, sesudah merge `upgrade-flue3`). `main` berisi Flue 3 (`3.0.0-beta.4`). Jalan pulang ke v2.3.1 = commit `dffb5f3` (induk merge). |
| Working tree | **bersih** (2026-12-15, sesudah merge `f0353a3`); `fortesting.txt` tidak di-track. Zip upload terbaru: `artifacts/pterodactyl-upload-2026-12-15.zip` (1.087,9 KB, 113 entry, isi `dist/` dari `f0353a3`, tanpa `.env`/`data/`/`auth_state/`/`node_modules`). |
| Uji terakhir | **34 berkas LULUS / 0 GAGAL** (2026-12-14, sesudah perbaikan 3 bug uji manual HP) |
| `sandbox/` | **tidak lagi di-track git** (commit `8f34f1d`); `.gitignore` baris 3 `sandbox/` |
| Skema DB | **tidak berubah** oleh backup memori maupun salinan `.xlsx` — tidak perlu migrasi |
| Status panel | **tidak ada yang terbukti di panel.** Semua bukti = lokal |

Dua pekerjaan terbaru (2026-12-13, keduanya **belum di panel**):

1. **Paket `memori`** (`src/backup/memori.ts`) menggantikan `.abk` tiap jam: hanya `agent.db`
   tanpa arsip + `memori-ringkasan.txt`; jadwal `backup-memori` (tiap `BACKUP_MEMORI_HARI` hari,
   default 2) + `rawat-backup` + `backup-kirim`. `pulihkan-boot.mjs` dapat `pulihkanMemori()`.
   Bukti: `artifacts/2026-12-13-backup-memori.md`, `test/uji-backup-memori.mjs` (35 cek).
2. **Salinan pembukuan `.xlsx`** (`src/buku/sheets/xlsx.ts` + `eksporXlsx()`/`MIME_XLSX` di
   `google.ts`): spreadsheet cermin diekspor lewat Drive `files/<id>/export`, ditulis ke
   `data/ekspor/<usaha_id>/`, lalu diantrekan ke WhatsApp **pemilik**. Job `sheets-xlsx` dicek
   tiap jam menit 0; jarak hari dijaga di penanda `xlsx_terakhir` (`data/sheets.json`).
   Satu berkas per spreadsheet (buku satu pemilik tidak mengirim berkas kembar). Env
   `BACKUP_XLSX_HARI` (**1** sejak 2026-12-14; dulu 2) + `BACKUP_SIMPAN_XLSX` (8). Bukti:
   `test/uji-sheets-xlsx.mjs` (62 cek),
   laporan `artifacts/2026-12-13-salinan-pembukuan-xlsx.md`. **Tidak menulis apa pun ke Google.**

Cara verifikasi cepat:

```powershell
cd sandbox
node test/uji-sheets-xlsx.mjs     # 58 LULUS / 0 GAGAL
node test/uji-backup-memori.mjs   # 35 LULUS / 0 GAGAL
cmd /c test\jalankan-semua-uji.cmd   # 2835 LULUS / 0 GAGAL
```

Yang selesai 2026-12-07/08 (kode, teruji lokal, **belum di panel**):

1. **Pekerja v1** — sepuluh item `pembahasan1.md` bagian 14 (jadwal pengingat, rekap gaji
   terjadwal, `hitungGaji` harian/per_jam/prorata, tunjangan harian, `kena_bpjs`, `atur_gaji`,
   `ekspor_gaji`, absensi massal pola + salin bulan lalu). Bukti: `artifacts/2026-12-07-paket-c-absensi-per-jam.md`.
2. **Saldo minus + gaya bicara** — `catatanSaldoMinus()`, `saran` sekali, tool `sesuaikan_saldo`
   (khusus pemilik), `saran` di temuan `saldo_negatif`, pagar `penerima` `jadwalkan_laporan`,
   5 baris instruksi rekonsiliasi, `CUSTOM_TEMPERATURE` (default 0.9), blok "Contoh nada" +
   7 emoji. Bukti: `artifacts/2026-12-08-saldo-minus-gaya-bicara.md`.
3. **Pesan suara WhatsApp** — `src/channels/suara.ts` + cabang `audioMessage` di `whatsapp.ts`,
   Groq `whisper-large-v3` lewat `fetch`+`FormData` (tanpa dependency baru). Env baru:
   `STT_ENABLED`, `GROQ_API_KEY`, `STT_MODEL`, `STT_MAKS_MB`. Bukti:
   `artifacts/2026-12-08-pesan-suara.md`.
4. **Pintu izin chat + autobackup hanya kalau berubah** — `src/izin.ts` (WA_IZIN_1/2/dev,
   penolakan 1x/24 jam sebelum model/arsip/media) dan `src/backup/sidik.ts`
   (`.sidik.json`, `backup-harian` ringkas diam kalau data tidak berubah; `BACKUP_PAKSA_JAM`
   jadi jaring pengaman). Env baru: `WA_IZIN_1`, `WA_IZIN_2`, `BACKUP_HANYA_JIKA_BERUBAH`,
   `BACKUP_PAKSA_JAM`. Bukti: `artifacts/2026-12-08-izin-chat-autobackup-data-baru.md`.
   Catatan: `.gitignore` app diperbaiki — pola `backup/` selama ini ikut menelan `src/backup/`. 

**Masih terbuka, jangan diklaim beres:**

- **Backup panel berhenti 2026-12-09 15:00–20:39**: penyebab **belum dipastikan**. Bug sidik yang
  buta terhadap UPDATE sudah diperbaiki (2026-12-10), tetapi itu **bukan** penyebab hilangnya
  paket di jendela itu (tidak ada kunci `job` untuk slot 16..20 sama sekali, padahal jalur
  "dilewati" tetap menulis kunci). Butuh `logs/app-2026-12-09.log` dari panel. Detail:
  `artifacts/2026-12-09-backup-tidak-jalan.md`.
- `S1` (pesan suara) belum diuji lewat **voice note WhatsApp sungguhan**. Yang terbukti hanya
  HTTP 200 ke Groq.
- Belum dicek apakah model benar-benar **mencatat transaksi** setelah menerima body
  `(pesan suara: "...")`.
- Semua di atas belum diuji di **panel Pterodactyl**; zip upload terakhir masih
  `artifacts/pterodactyl-upload-2026-12-07.zip` (sebelum Tahap 3, pesan suara, izin chat, dan
  sidik backup), jadi **belum ada zip** yang memuat keempat pekerjaan itu. Jalankan
  `cmd /c pack.cmd` sebelum upload.
- `pembahasan1.md` sudah ditutup (bagian 18 = status per kode). Sesi planning berikutnya mulai
  dari kebutuhan baru, bukan dari dokumen itu.

---

## 1. Posisi proyek sekarang

| Hal | Nilai |
|---|---|
| Workspace | `C:\Users\ACER\Downloads\agent project` |
| Kode | `flue/apps/agent/` (satu-satunya tempat menulis) |
| Build/uji | `sandbox/` (hasil `sync.cmd`, bukan master) |
| Zip upload terakhir | **`artifacts/pterodactyl-upload-2026-12-08.zip`** (807 KB, 86 entry) — sudah memuat pesan suara |
| Uji terakhir | **2151 LULUS / 0 GAGAL / 7 DILEWATI** (2026-12-08, sesudah izin chat + sidik backup). Nilai lama 1929 di bawah = 2026-12-06. |
| Status panel | **tidak ada yang terbukti di panel.** Semua bukti di bawah = lokal |

Suite uji dijalankan: `cd sandbox; cmd /c "test\jalankan-semua-uji.cmd"`.
Log mentah sesi terakhir: `artifacts/suite-paketb.log`.

> **Sesi Paket B pekerja (2026-12-06):** lihat `artifacts/2026-12-06-paketb-pekerja.md`.
> Ringkas: gaji tipe `harian` (tarif x hari hadir), prorata bulan pertama, tunjangan harian,
> tool `atur_gaji` (pemilik), `kena_bpjs`, skema `user_version` 6. Karyawan `bulanan`
> angkanya **tidak berubah** (uji regresi).

---

## 2. Yang sudah dikerjakan di sesi ini (urut waktu)

### 2.1 Sesi 1 backup v2 — perbaikan JID `@lid` (dikerjakan sesi lain, sudah selesai)
Foto: tool admin tidak terpasang karena `remoteJid` = `<angka>@lid`, bukan nomor. Sekarang
`identitasPesan()` memakai `key.senderPn`. Bukti: `test/uji-jid-lid.mjs` 21 cek.

### 2.2 Sesi 2 backup v2 — `backup-kirim` tiap 2 jam + impor `.abk` (sesi lain, selesai)
- Job `backup-kirim` (`setiapJam: 2`) mengirim SATU paket `ringkas` baru ke `WA_DEV_NUMBER`.
- Tabel `backup_terkirim` di `data/agent.db`, status `antre|terkirim|gagal|terlalu_besar|dasar`.
- Impor `.abk` dari nomor dev: `src/backup/impor-abk.ts` + `terimaPaketBackup()`.
- Bukti: `artifacts/2026-12-05-backup-berkala-impor.md`.

### 2.3 Sesi ini — audit temuan Sesi 2 (BUKAN menulis fitur)
Saat mengaudit hasil Sesi 2, saya menemukan 2 hal dan **melaporkannya, tidak memperbaikinya**:
1. `impor-abk.ts` menyimpan `...-2.abk` tetapi `POLA_PAKET` di `paket.ts` belum menerima akhiran
   `-2`. **Sudah diperbaiki Sesi 2 sendiri** sebelum sesi itu ditutup.
2. `uji-impor-abk.mjs` gagal 2 cek. **Sudah lolos sekarang**: 37 lulus.
Satu kegagalan yang saya lihat ternyata karena `sandbox/` belum di-sync ulang.

### 2.4 Sesi ini — folder log galat di zip (BARU)
Masalah: saat user dapat error WhatsApp di panel, satu-satunya jejak ada di console panel yang
sulit disalin. Solusi:

- `flue/apps/agent/catat-log.mjs` (baru, 229 baris) — membungkus `process.stdout.write` dan
  `process.stderr.write`, menulis ke `logs/app-YYYY-MM-DD.log` (semua) dan
  `logs/galat-YYYY-MM-DD.log` (hanya baris yang cocok pola galat).
- `boot.mjs` — `import './catat-log.mjs'` sebagai **statement pertama**, sebelum `.env` dan
  sebelum `dist/server.mjs`.
- `sync.cmd` — `logs/` ditambahkan ke `/XD`. **Wajib**: `/MIR` akan menghapus folder asing, jadi
  tanpa ini log hilang tiap sync.
- `pack-upload.ps1` — `catat-log.mjs` masuk daftar `$wajib`; `logs/BACA-INI.txt` dibuat di zip.

Perilaku keamanan:
- `CUSTOM_API_KEY`, `BACKUP_PASSPHRASE`, `AGENT_TOKEN`, `JINA_API_KEY` diganti `***` sebelum
  ditulis. Terbukti dengan uji manual (lihat §5).
- Simpan 7 hari; berkas diputar ke `.1` di 5 MB.
- Pengaman anti-loop 500 baris/detik.

### 2.5 Sesi ini — perbaikan 405 WhatsApp (BARU, ini masalah yang user laporkan)

**Gejala user:** "auth nya ga bisa nyambung, aku hapus folder auth_state juga sama sama ga
munculin QR nya, aneh."

**Diagnosis (dari log panel yang dikirim user, bukan dugaan):**

```
07:28:54  "class":"baileys","msg":"connected to WA"        <- socket BERHASIL
07:28:54  "appVersion":{"tertiary":1043857760}             <- versi yang diklaim
07:28:58  "Connection Failure" -> [whatsapp] koneksi terputus (kode 405)
```

Kode **405** = `client_too_old`. Bukan 401 (`loggedOut`, sesi dicabut), bukan 403 (`forbidden`).
Penolakan terjadi **sebelum** QR dibuat, karena itu QR tidak pernah tampil. Menghapus
`auth_state` tidak menolong — itu justru membuang sesi yang mungkin masih sah.

**Akar masalah:**
- `src/channels/whatsapp.ts` lama memakai `fetchLatestBaileysVersion()`.
- Fungsi itu membaca konstanta dari repo Baileys. URL lamanya
  `raw.githubusercontent.com/.../master/src/Defaults/baileys-version.json` sekarang **404**
  (repo pindah ke `packages/baileys/`). Terbukti: saya panggil fungsinya, hasilnya
  `status 404` lalu mengembalikan versi bawaan dengan `isLatest: false`.
- Versi bawaan `2.3000.1043857760` **ditolak WhatsApp sejak 2026-11-30 ±22:46 UTC**.

**Bukti eksperimen (lokal, identitas baru tanpa akun):**

| Versi diklaim | Sumber | Hasil |
|---|---|---|
| `2.3000.1043857760` | bawaan | **TUTUP kode=405** (persis gejala panel) |
| `2.3000.1057578925` | `fetchLatestWaWebVersion()` | **QR diterima, panjang 237** |

**Perbaikan:**
- `src/channels/versi-wa.ts` (baru, 130 baris). Urutan sumber:
  1. `fetchLatestWaWebVersion()` — `client_revision` dari `web.whatsapp.com/sw.js`
  2. `fetchLatestBaileysVersion()` — hanya kalau `isLatest` **true**
  3. versi bawaan — + peringatan log
  Tambahan: cache 1 jam di memori (tidak ditulis ke disk), dan `WA_WEB_VERSION=2.3000.<angka>`
  sebagai jalan darurat.
- `src/channels/whatsapp.ts` — pakai `versiWhatsApp()`, log `[wa] versi klien X (sumber)`,
  dan pesan khusus 405 yang berbunyi **jangan hapus auth_state**.
- `test/uji-versi-wa.mjs` (baru) — 15 cek, sudah terdaftar di `jalankan-semua-uji.cmd`.

### 2.6 Sesi ini — catatan dokumentasi
- `AGENTS.md`: butir "Versi klien WhatsApp (2026-12-06)" + `WA_WEB_VERSION` di daftar env.
- `artifacts/2026-12-06-whatsapp-405-versi-klien.md`: laporan lengkap.
- `pack-upload.ps1`: `BACA-INI.txt` menjelaskan 405 dan folder `logs/`.

### 2.7 Sesi 5 backup — "jujur soal kiriman" (2026-12-06, SELESAI lokal)

Empat perubahan, satu tujuan: bot tidak boleh membuat user menunggu berkas yang sebenarnya
sudah berhenti dicoba, dan paket manual tidak boleh terkirim dua kali.

| Butir | Berkas | Isi |
|---|---|---|
| A | `src/tools/backup.ts` | `backup_paket` manual menulis `catatBackup(nama,'antre')` **hanya kalau** `antrePaketBackupWa` sukses. Penyebab dua paket beruntun 09:54 -> 10:00 dengan caption "Backup otomatis". |
| B | `src/backup/jadwal.ts` | `BACKUP_JAM_PAKET` (default 24 = 02:00 sekali sehari) + `BACKUP_SIMPAN_RINGKAS` (default 7, batas 3..72). `JOB_BACKUP` sekarang hasil `konfigurasiJobBackup()` yang dibaca ulang tiap panggilan. |
| C | `src/app.ts` + `src/backup/jadwal.ts` | `logKonfigurasiBackup()` saat boot: `[backup] paket tiap 24 jam (02:00), simpan 7, kirim tiap 2 jam`. Hanya angka. |
| D | `src/kirim/antrean.ts`, `src/memori.ts`, `src/devtools/status.ts`, `src/tools/backup.ts` | Berkas gagal 5x: kolom baru `outbox.galat_terakhir` + `outbox.status`; baris ditandai `terkirim` **dan** `gagal_permanen`, dev dapat **tepat satu** pesan (nama, tujuan, percobaan, alasan terakhir), muncul di `status_sistem` (`gagal_kirim`) dan `daftar_backup`. `bersihkanOutbox` tidak membuang baris `gagal_permanen`. |
| D3 | `src/agents/instruksi-buku.ts` | Kalimat "file sedang dikirim" diganti: kiriman **bisa gagal**, sistem memberi tahu dev, model tidak boleh bilang "sudah terkirim". |

Bukti lokal:
- `test/uji-backup-jadwal.mjs`: +17 cek (`jamPaketBackup`, `simpanRingkasBackup`, kunci per slot).
- `test/uji-backup-kirim-berkala.mjs`: +6 cek (paket manual tidak diambil `kirimBerkala`; gagal kirim tidak dicatat `antre`).
- `test/uji-ekspor.mjs`: +7 cek (gagal 5x -> satu kabar dev, tidak dicoba ke-6, alasan asli ikut).
- Log boot nyata: `[backup] paket tiap 24 jam (02:00), simpan 7, kirim tiap 2 jam` dan dengan env `=6`/`24`: `[backup] paket tiap 6 jam (06:00), simpan 24, kirim tiap 2 jam`.
- `jalankan-semua-uji.cmd` -> **1753 LULUS / 0 GAGAL / 6 DILEWATI** (baseline 1718).
- `node test/uji-panel.mjs` -> SEMUA CEK LULUS.

Catatan: dua uji (`uji-backup-tool.mjs`, `uji-impor-abk.mjs`) sempat gagal karena tool
`daftar_backup` kini membuka DB memori; keduanya ditutup dengan `closeMemori()` di blok
pembersihan, dan `daftar_backup` tetap jalan walau tabel outbox tidak terbaca.

Laporan: `artifacts/2026-12-06-jujur-kiriman-jadwal-paket.md`. **Belum diuji di panel.**

### 2.9 Sesi 6 — impor `.abk` lewat folder `data/import/` (2026-12-06)

| Bagian | Berkas | Isi |
|---|---|---|
| A | `src/backup/impor-folder.ts` (baru) | `imporFolder()`: `data/import/*.abk` divalidasi lalu **dipindah** ke `data/backup/` tanpa menimpa. Ditolak -> `data/import/ditolak/` + `.alasan.txt` (tidak dihapus). |
| A | `src/backup/impor-abk.ts` | Aturan nama/ukuran/`BKP1` diangkat ke `validasiPaket()`; `namaUnik()` diekspor. Satu aturan untuk WhatsApp **dan** folder. |
| B | `src/backup/impor-folder.ts` | Hanya `*.abk.pulihkan` memicu pemulihan; **wajib** paket `lengkap` pengaman terverifikasi dulu, gagal -> batal. Jalur `rencanaPulihkan` -> `terapkanPulihkan` -> `pulihkan-boot` dipakai apa adanya (`pulihkan.ts` tidak diubah). |
| C | `boot.mjs` | `imporFolder()` dipanggil sebelum `pulihkan-boot.mjs`, dalam try/catch. |
| D | `pack-upload.ps1` | **`src/` ikut zip** (wajib: `boot.mjs` mengimpornya) + bagian 12 di `BACA-INI.txt`. |

Bukti: `test/uji-impor-folder.mjs` **35 cek**; `jalankan-semua-uji.cmd` **1788 LULUS / 0 GAGAL /
6 DILEWATI**; `uji-panel.mjs` LULUS. Zip 760 KB / 85 entry, `src/backup/impor-folder.ts`
terverifikasi ada di dalam zip.
Laporan: `artifacts/2026-12-06-impor-folder.md`. **Belum diuji di panel.**

Risiko yang perlu diketahui planner: `src/` kini ikut upload dan dijalankan langsung sebagai
`.ts` (butuh Node >= 22.6 di image; sekarang `nodejs_26`).

### 2.10 E1 — ekspor rekap gaji XLSX/PDF/CSV (2026-12-06)

| Bagian | Berkas | Isi |
|---|---|---|
| A | `src/buku/dokumen.ts` | `dokumenRekapGaji()` baru; entri `rekap_gaji: 'Rekap-Gaji'` di `JUDUL_BERKAS`. Angka **hanya** dari `HasilRekapGaji` (`rekapGaji()`); tidak ada hitungan kedua. |
| B | `src/buku/ekspor/laporan.ts` | `'rekap_gaji'` di `JenisDokumenEkspor` + satu `case` di `bangunDokumen()` (`rekapGaji(p.usaha.id, p.dari.slice(0,7))`). |
| C | `src/tools/gaji.ts` | tool `ekspor_gaji` (xlsx/pdf/csv), masuk `antreBerkas`; bukan ke `TOOL_GAJI_PEMILIK` (cukup `TOOL_GAJI_KELOLA` karena pemilik termasuk). |
| D | `src/agents/agent.ts`, `src/agents/instruksi-buku.ts` | tool dipasang di blok `gaji?.boleh_keuangan`; satu baris di daftar tool mode kelola. |
| E | `test/uji-ekspor.mjs` | blok uji baru: angka baris + TOTAL dibandingkan langsung dengan `rekapGaji()`, tiga format, png/zip ditolak, antrean terisi. |

Batas yang dipegang: `png`/`zip` ditolak (`format_tidak_didukung`); bulan belum final => judul
`Rekap Gaji (PRATINJAU)`; skema DB tidak berubah; `hitungGaji`, `db.ts`, dan `tools/buku.ts`
tidak disentuh.

Bukti: `jalankan-semua-uji.cmd` **1865 LULUS / 0 GAGAL / 6 DILEWATI** (baseline 1788);
`e2e-gaji.mjs` LULUS. Laporan: `artifacts/2026-12-06-e1-ekspor-rekap-gaji.md`.
**Belum diuji di panel.**

---

## 3. Masalah yang MASIH TERBUKA (ini yang penting untuk planner)

### 3.001 Pekerjaan 2026-12-07/08 — yang belum terbukti (BACA INI DULU)

Tiga pekerjaan terakhir **lulus uji lokal** tapi **belum satu pun terbukti di panel**. Jangan
memakai bagian 3.000 di bawah sebagai acuan zip; itu zip 2026-12-06.

| Yang belum | Bukti yang ada | Cara menutup |
|---|---|---|
| Tahap 3 (pesan suara) masuk zip upload | **SUDAH** — `artifacts/pterodactyl-upload-2026-12-08.zip` (807 KB, 86 entry, `src/channels/suara.ts` ada di dalam) | — |
| Pesan suara lewat VN WhatsApp sungguhan | hanya HTTP 200 ke Groq + `test/uji-suara.mjs` (fetch ditiru) | kirim VN di panel, lihat balasan bot |
| Model mencatat transaksi dari body `(pesan suara: "...")` | belum dicek | VN berisi "beli galon 20000", lihat jurnal |
| Saldo minus, `sesuaikan_saldo`, pagar `penerima`, temperature | `uji-saldo-minus.mjs` 23, `uji-sesuaikan-saldo.mjs` 34, suite 2114 | uji di panel dengan `BUKU_ENABLED=true` |
| Absensi massal pola/salin, upah per jam | `artifacts/2026-12-07-paket-c-absensi-per-jam.md`, suite 1936 | uji di panel |

Catatan jujur dari laporan Tahap 3: run pertama gagal di `uji-backup-jadwal.mjs` dengan
`disk_penuh` karena disk C: benar-benar 0 byte; setelah ruang pulih, lulus sendiri. Bukan bug kode.

### 3.000 Zip deploy terbaru — SIAP UPLOAD PANEL (2026-12-06 12:50)

**Pakai zip ini, bukan yang 09:40.** Yang 09:40 hanya 18 entry dan **tidak memuat `src/`**,
padahal sejak Sesi 6 `boot.mjs` mengimpor `./src/backup/impor-folder.ts`. Zip lama itu akan
mati dengan `ERR_MODULE_NOT_FOUND` setelah `npm install` selesai.

Zip sekarang: `artifacts/pterodactyl-upload-2026-12-06.zip` —
**761,1 KB / 779.414 byte / 85 entry** (dist/ 6 berkas, src/ 67 berkas `.ts`).
Tidak memuat `data/`, `auth_state/`, `node_modules/`, `.git/`, `.env`.

Isi yang berubah sejak 09:40:
- `pack-upload.ps1`: `ENV-CONTOH.txt` + `.env.example` kini memuat `BACKUP_JAM_PAKET` dan
  `BACKUP_SIMPAN_RINGKAS` (masih dikomentari, default tetap 24/7).
- `BACA-INI.txt` bagian 1 menegaskan **`src/` wajib ikut**; bagian 3 menjelaskan dua env baru;
  bagian 9 menjelaskan beda "frekuensi paket" vs "frekuensi kirim"; bagian 12 cara impor folder.

Bukti lokal (bukan panel): suite **1788 LULUS / 0 GAGAL**, exit 0; hasil ekstrak zip tanpa
`node_modules` berhasil `import('./src/backup/impor-folder.ts')`; boot nyata mencetak
`[fitur]` + `[backup]` dan `/healthz` = ok; impor folder menolak berkas bukan `BKP1` ke
`data/import/ditolak/` + `.alasan.txt`.

### 3.000b Riwayat zip 09:40 (usang — jangan dipakai)

User minta zip baru dengan **semua saklar `true`** + `.env.example` di dalam zip, supaya
pekerjaan user hanya mengisi `.env` lalu start. **Sesi coder ditahan** sampai user selesai uji.

Yang berubah:
- `flue/apps/agent/.env.example`: ditulis ulang, semua fitur `true` (WA, JADWAL, BUKU,
  BUKU_GAJI, BACKUP + passphrase terisi, DEVTOOLS, VISION).
- `pack-upload.ps1`: `ENV-CONTOH.txt` disamakan; **`.env.example` ikut masuk zip**;
  `BACA-INI.txt` bagian 3 ditulis ulang + bagian 9 baru berisi daftar fitur aktif.
- `src/app.ts` + `src/notifikasi.ts`: fungsi `logFitur()`. Saat boot mencetak
  `[fitur] WA=... JADWAL=... BUKU=... BUKU_GAJI=... BACKUP=... DEVTOOLS=... VISION=...
  PASSPHRASE=...`. Hanya nyala/mati, tidak pernah nilai rahasia. Ada peringatan khusus kalau
  `BUKU_ENABLED` mati atau `BACKUP_PASSPHRASE` kosong. **Ini yang menjawab keluhan "kenapa
  fitur tidak muncul" langsung dari log panel.**
- `src/backup/jadwal.ts`: `opsi.tandai(kunci)` dipanggil juga di `catch`, supaya
  `BACKUP_ENABLED=true` tidak memicu banjir notifikasi tiap menit.

Zip 09:40 (USANG): **525,2 KB / 537.778 byte / 18 entry**, `dist/providers-DEpGMQT5.mjs`.
**Jangan dipakai lagi** — tidak memuat `src/`, jadi `boot.mjs` gagal start.

Bukti lokal waktu itu: `jalankan-semua-uji.cmd` → **1718 LULUS / 0 GAGAL / 12 DILEWATI**.
Laporan: `artifacts/2026-12-06-zip-semua-fitur-on.md`.

### 3.0 Pembukuan "tidak bisa" — SUDAH DIDIAGNOSIS, rencana siap (2026-12-06)

Gejala: user bilang model tidak bisa melakukan pembukuan di panel.

Akar yang paling mungkin: **`BUKU_ENABLED` belum pernah dinyalakan di panel.** Default
`false` (`src/buku/db.ts:21`); flag mati berarti nol tool pembukuan **dan** nol blok instruksi,
jadi model benar-benar tidak tahu fitur itu ada. `ENV-CONTOH.txt` di zip 07:53 dan
`.env.example` sama-sama menulis `# BUKU_ENABLED=false` (dikomentari). `docs/STATUS.md`
butir 0m sudah menyatakan flag ini belum pernah dinyalakan untuk user sungguhan.

Yang sudah dibuktikan sesi planner (jangan diulang):
- `test/uji-panel.mjs` lulus: flag mati = `buku_tools=-`; flag nyala = `atur_usaha` lalu tool
  lengkap.
- Kode pembukuan utuh di `sandbox/src` dan di `dist/` build terakhir.
- Migrasi DB asli v3 -> v5 sukses pada salinan; bukan penghalang.
- `buku.json` yang dihapus tidak dirujuk kode mana pun.

Suspek kedua (kalau flag ternyata sudah nyala): JID tidak cocok bentuk (`@lid` vs
`@s.whatsapp.net`), sehingga `peranBuku()` tidak menemukan baris `pengguna` ->
`terdaftar:false` -> tool tidak dipasang. Lihat `src/buku/akun.ts:292-320` dan
`src/channels/whatsapp.ts:649-662`.

Rencana satu batch + prompt siap tempel: `artifacts/2026-12-06-rencana-pembukuan-hilang.md`
dan prompt **Sesi 4** di `docs/NEXT-SESSION.md`.

Catatan: menyalakan `BUKU_ENABLED` adalah **tindakan user di panel**, bukan perubahan kode.

### 3.0b Kode 515 (`restartRequired`) belum ditangani khusus

`src/channels/whatsapp.ts:163-186` hanya mengkhususkan 401 dan 405. Kode 515 (normal setelah
pairing, menurut README baileys) jatuh ke backoff + `laporGalat`, jadi user menerima `[GALAT]`
untuk hal yang bukan galat dan penyambungan tertunda. Masuk paket Sesi 4.

### 3.1 Bug "banjir notifikasi" — DIPERBAIKI 2026-12-06 (perlu verifikasi sesi coder)

**Status:** `opsi.tandai(kunci)` sekarang dipanggil juga di blok `catch`
(`src/backup/jadwal.ts`, sekitar baris 228-238). Kunci periode ditulis walau job gagal,
jadi kegagalan berulang tidak dicoba tiap menit lagi. Proses yang mati di tengah job tidak
sampai ke `catch`, jadi percobaan ulang setelah crash tetap berjalan.

Ini dikerjakan bersama zip "semua fitur ON" karena `BACKUP_ENABLED=true` akan langsung
memicu bug ini kalau dibiarkan.

**Sisa yang belum diputuskan:** job `backup-mingguan` (02:30 Minggu) dan `backup-bulanan`
(03:00 tgl 1) sama-sama `mode: 'lengkap'`. Sekarang `BACKUP_PASSPHRASE` terisi di contoh
`.env`, jadi keduanya bisa jalan. Kalau user mengganti passphrase jadi kosong, keduanya akan
gagal sekali per periode (tidak lagi tiap menit) — itu perilaku yang disengaja.
Uji lama `test/uji-backup-jadwal.mjs:132` (`mingguan tanpa passphrase melempar`) **masih
berlaku dan tidak diubah**.

Riwayat diagnosis lengkap: `artifacts/2026-12-06-bug-backup-banjir-notifikasi.md`.

User melihat di panel: `[BACKUP] backup-mingguan gagal / Pesan: Mode lengkap memuat kredensial
WhatsApp dan wajib BACKUP_PASSPHRASE. Paket dibatalkan.` **berulang tiap menit** 02:30–02:34.

**Status kode saat ini (saya cek langsung, jangan percaya ingatan):**

`src/backup/jadwal.ts` sekitar baris 211–233:
```ts
try {
    const hasil = await jalankanJobBackup(...);
    opsi.tandai(kunci);        // <- MASIH DI DALAM try (baris ~220)
    ...
} catch (error) {
    console.error(...);
    antreKeDev(`[BACKUP] ${job.nama} gagal\nPesan: ...`);   // <- baris ~230
}
```
Artinya **bug-nya masih ada**: kalau `jalankanJobBackup` melempar, `opsi.tandai(kunci)` tidak
pernah jalan, kunci periode tidak tertulis, dan penjadwal mencoba lagi tiap menit dalam jendela
toleransi 5 menit.

**Masalah bawaan yang lebih besar:** job `backup-mingguan` (02:30 Minggu) dan `backup-bulanan`
(03:00 tgl 1) sama-sama `mode: 'lengkap'`. `src/backup/paket.ts:281-284` melempar
`butuh_passphrase` untuk mode lengkap tanpa `BACKUP_PASSPHRASE`. Jadi **dua job itu tidak pernah
menghasilkan paket sama sekali** di server tanpa passphrase. Backup harian (`ringkas`) tetap
jalan, jadi data tidak hilang — tapi user tidak tahu.

**Rencana perbaikan yang sudah ditulis lengkap:** prompt Sesi 3 di `docs/NEXT-SESSION.md`
(mulai sekitar baris 170) dan analisis di `artifacts/2026-12-06-bug-backup-banjir-notifikasi.md`.
Nomor baris di prompt Sesi 3 **sudah saya segarkan** ke kondisi `jadwal.ts` sekarang
(`tandai` ~220, `catch` ~228, `paket.ts:281-284`).

**Satu keputusan yang perlu diambil planner:** uji lama `test/uji-backup-jadwal.mjs:132`
(`mingguan tanpa passphrase melempar`) **bertentangan** dengan rencana "turun otomatis ke
ringkas". Kalau perbaikan itu dipilih, uji tersebut harus **sengaja diubah**, bukan dilonggarkan
diam-diam. Kalau tidak dipilih, biarkan uji itu.

### 3.2 `WA_WEB_VERSION` — belum diuji di panel
Kalau panel memblokir `web.whatsapp.com/sw.js` (berbeda dari `web.whatsapp.com/ws` yang dipakai
socket), versi akan jatuh ke `bawaan` dan 405 bisa muncul lagi. Jalan keluarnya env itu. **Belum
ada bukti di panel.**

### 3.3 Semua fitur backup — belum diuji di panel
Termasuk: `backup-kirim` 2 jam, impor `.abk`, pemulihan, kirim berkas `.abk` ke WhatsApp.

### 3.3b Rencana lanjutan backup — Sesi 7 (2026-12-06, BELUM dikerjakan)

Diagnosis: `artifacts/2026-12-06-diagnosis-impor-tidak-terpulih.md`.
Prompt siap tempel: `docs/NEXT-SESSION.md` bagian "Sesi 7".

**Gejala user di panel:** log `[impor] dipindah: backup-ringkas-20261206-140004.abk` muncul,
tapi data tidak kembali dan bot menjawab "belum ada, masih kosong".

Akar (sudah dibuktikan lewat uji alur penuh, bukan dugaan):
1. `data/import/` **hanya memindahkan** ke `data/backup/`; pemulihan hanya terpicu untuk nama
   berakhiran `.abk.pulihkan`. Uji: sesudah impor `usaha = DB TIDAK ADA`; sesudah
   `rencanaPulihkan` + `terapkanPulihkan` + `pulihkan-boot` baru `usaha = 7, jurnal = 21`.
2. `imporFolder()` tidak membuat folder `data/import/` dan tidak mencetak apa pun kalau
   foldernya tidak ada (`if (!existsSync(dir)) return ringkasan;`).
3. `src/agents/agent.ts` blok instruksi admin **tidak menyebut** `data/import/`, jadi model
   tidak bisa memandu user dan menjawab "kosong" (benar untuk "apakah bukunya ada",
   menyesatkan untuk "apakah backup-nya masuk").

| Butir | Berkas | Isi |
|---|---|---|
| A | `src/backup/impor-folder.ts` | `mkdirSync(akarImport(), { recursive: true })` di awal — folder selalu ada |
| B | `src/backup/impor-folder.ts` | setelah `.abk` dipindah, **satu** kabar ke dev via `antreKeDev`: paket siap, data belum berubah, dua cara memulihkan |
| C | `src/agents/agent.ts` | satu paragraf instruksi admin soal `data/import/` + beda "dipindah" vs "dipulihkan" |
| D | `pack-upload.ps1` §12 | tegaskan urutan: pindah dulu, pulihkan belakangan |

Fakta yang wajib dipegang sebelum menyentuh kode:
- Paket baru lahir dari `backup-harian` (**02:00 sekali sehari**) atau `backup_paket`. `backup-kirim`
  hanya mengantrekan yang belum terkirim → tanpa paket baru nol pesan. Karena itu mengubah
  `setiapJam: 2` → `1` **tidak** membuat backup tiap jam.
- Caption "Backup otomatis (...) Simpan berkas ini di luar server." berasal dari
  `src/backup/kirim-berkala.ts`, bukan dari tool manual.
- `.abk` di `data/backup/` adalah berkas aslinya, bukan tanda gagal kirim.
- Pemulihan otomatis untuk **semua** `.abk` di folder **ditolak** (risiko menimpa data produksi).
- **Sesi 5 dan 6 SUDAH selesai.** Zip `artifacts/pterodactyl-upload-2026-12-06.zip`
  (761 KB / 85 entry) sudah diuji user di panel dan jalan.

### 3.3c Diagnosis dari log panel 2026-12-06 — pemulihan berhasil, paketnya kosong

Laporan: `artifacts/2026-12-06-diagnosis-restore-paket-kosong.md`.
Prompt Sesi 8: `docs/NEXT-SESSION.md` bagian "Sesi 8".

Dari `app-2026-12-06 (1).log` (945 baris):

- 14:00:05 backup **306 KB** `...140004.abk` = data asli user.
- 14:18:21 `[reset] selesai; data lama di data.sampah-20261206-141414/` — `data/` dipindah, bukan dihapus.
- 14:18:29 backup **12 KB** `...141829.abk` = kosong, dibuat 8 detik sesudah reset.
- 14:49:54 impor memindah paket 306 KB (bagus) ke `data/backup/`.
- 15:11:31 pemulihan **berhasil** tetapi memakai `...141829-3.abk` = **paket 12 KB kosong**.
- Akibat `renameSync(data, lama)` di `pulihkan-boot.mjs:81`, `data/backup/` ikut pindah ke
  `data.sebelum-pulih-20261206-151131/data/backup/` → `daftar_backup` tampak kosong.

Kesimpulan: rantai pemulihan **tidak rusak**. User memulihkan paket kosong tanpa pratinjau.
Data asli masih di `data.sampah-20261206-141414/` dan di paket 306 KB. Pemulihan ulang harus
memakai paket 306 KB lewat `rencana_pulihkan` (ada pratinjau jumlah baris) — lihat laporan
bagian "Cara memulihkan data asli".

### 3.4 Temuan yang sengaja TIDAK dikerjakan
Supaya planner tidak mengira ini terlewat:
- Parser `.env` di `boot.mjs` **tidak** membuang komentar inline (`KEY=nilai  # catatan` membuat
  `# catatan` ikut jadi nilai). Bukan bug baru, tapi contoh `.env` di zip sudah saya perbaiki agar
  tidak menyesatkan. Tidak perlu ubah parser kecuali diminta.
- `logs/` tidak ikut di-backup (memang tidak perlu).

---

## 4. Aturan yang tidak boleh dilanggar (dari `AGENTS.md`)

- Edit hanya di `flue/apps/agent/`. `sandbox/` bukan master.
- **Jangan `npm install` tanpa izin user.** `node_modules` 219 MB sudah ada di `sandbox/`.
- Jangan edit `node_modules/`.
- Jangan menambah dependency tanpa izin.
- Jangan bikin logika bot (parsing perintah, routing kata kunci, balasan template).
- Jangan longgarkan gerbang admin. Admin hanya `WA_DEV_NUMBER`.
- Jangan kirim mode `lengkap` ke WhatsApp; kirim berkas butuh `BACKUP_PASSPHRASE`; maks 20 MB.
- Ekstensi `.abk` **jangan** diganti `.zip` (isi terenkripsi akan terbaca "arsip rusak").
- Laporkan angka uji **apa adanya**, jangan dibulatkan.
- Bedakan tegas **"terbukti lokal"** vs **"belum diuji di panel"**.

---

## 5. Cara memverifikasi klaim di file ini (kalau planner ragu)

```powershell
# 1. Kondisi bug banjir masih ada?
Select-String -Path flue\apps\agent\src\backup\jadwal.ts -Pattern "opsi.tandai|catch \(error\)"

# 2. Mode job yang butuh passphrase
Select-String -Path flue\apps\agent\src\backup\jadwal.ts -Pattern "backup-mingguan|backup-bulanan"

# 3. Uji yang bertentangan dengan rencana
Select-String -Path flue\apps\agent\test\uji-backup-jadwal.mjs -Pattern "melempar"

# 4. Uji penuh (dari sandbox, ~3-5 menit)
cd sandbox; cmd /c "test\jalankan-semua-uji.cmd"
# Harus: 1788 LULUS / 0 GAGAL / 6 DILEWATI / 31 berkas

# 5. Versi klien WhatsApp sekarang
cd sandbox; node -e "import('baileys').then(async m=>console.log(JSON.stringify(await m.fetchLatestWaWebVersion())))"

# 6. Isi zip terakhir
Add-Type -A System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::OpenRead('artifacts\pterodactyl-upload-2026-12-06.zip').Entries.FullName
```

Hasil uji log galat yang sudah terbukti (uji manual, bukan bagian suite):
- `[wa] gagal start: EALLOWGIT contoh` → masuk `galat-*.log`
- `pakai key sk-...` → tertulis `pakai key CUSTOM_API_KEY=***`
- `Authorization: Bearer abc...` → tertulis `Authorization: Bearer ***`
- Simulasi pipe putus: log tetap 1 KB, **tidak** loop (percobaan pertama sempat 40 MB, sudah
  diperbaiki dengan mendeteksi event `error` pada stream).

---

## 6. Berkas kunci di sesi ini

| Berkas | Status | Isi |
|---|---|---|
| `flue/apps/agent/catat-log.mjs` | baru | penangkap log + penyamaran rahasia |
| `flue/apps/agent/src/channels/versi-wa.ts` | baru | pemilihan versi klien + fallback |
| `flue/apps/agent/src/channels/whatsapp.ts` | diubah | pakai versi baru, pesan 405 |
| `flue/apps/agent/boot.mjs` | diubah | import catat-log paling awal |
| `flue/apps/agent/test/uji-versi-wa.mjs` | baru | 15 cek |
| `flue/apps/agent/test/jalankan-semua-uji.cmd` | diubah | daftarkan uji baru |
| `sync.cmd` | diubah | kecualikan `logs/` dari `/MIR` |
| `pack-upload.ps1` | diubah | `catat-log.mjs` wajib + `logs/BACA-INI.txt` |
| `artifacts/2026-12-06-whatsapp-405-versi-klien.md` | baru | laporan 405 |
| `artifacts/2026-12-06-bug-backup-banjir-notifikasi.md` | baru | analisis bug banjir |
| `docs/NEXT-SESSION.md` | diubah | prompt Sesi 3 + nomor baris disegarkan |

---

## 7. Langkah berikut yang saya sarankan (planner yang memutuskan)

**Diperbarui 2026-12-08.** Langkah 1-4 di bawah adalah saran lama 2026-12-06; status 405 dan
banjir notifikasi sudah selesai di kode. Urutan yang masuk akal sekarang:

1. **Zip sudah siap**: `artifacts/pterodactyl-upload-2026-12-08.zip` (807 KB, 86 entry). Upload
   ke panel, timpa. `src/channels/suara.ts` sudah ada di dalam zip.
2. **Uji di panel** dengan urutan: `/healthz` → WA tersambung → `BUKU_ENABLED=true` +
   `BUKU_GAJI=true` → saldo minus/`sesuaikan_saldo` → VN WhatsApp (isi `STT_ENABLED=true`,
   `GROQ_API_KEY`, `STT_MODEL=whisper-large-v3`).
3. **Baru putuskan kebutuhan berikutnya** bersama user. `pembahasan1.md` sudah ditutup; jangan
   menambah bagian baru ke dokumen itu.

Hal yang **jangan** dilakukan planner:
- Jangan menganggap pesan suara sudah terbukti hanya karena HTTP 200 ke Groq.
- Jangan menjalankan ulang diagnosis 405 dari nol; sudah ada bukti A/B di §2.5.
- Jangan mengira `impor-abk` masih rusak; sudah lolos 37 cek.
- Jangan menyentuh `jadwal.ts` untuk bug banjir secara paralel dengan sesi lain.

---

## 8. Bahasa dan gaya kerja dengan user

- User paham alur, **bukan** source. Jelaskan dengan analogi dan langkah konkret.
- Jangan minta user menilai kode atau memilih implementasi teknis.
- Sebut dampak perubahan dalam 1–2 kalimat sebelum mengubah berkas.
- Jujur soal apa yang belum terbukti. User **secara eksplisit** mengganti sesi karena khawatir
  halusinasi — jadi setiap klaim di jawaban harus bisa ditunjuk berkasnya.

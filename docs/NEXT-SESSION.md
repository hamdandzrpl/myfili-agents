# MULAI SESI BARU

> **SESI BERIKUTNYA (2026-12-14): Sheets terhubung tapi tidak ada data masuk.**
> Jangan pakai prompt umum di bawah untuk ini. Tempel prompt singkat dari
> **`artifacts/2026-12-14-SESI-BERIKUTNYA-sheets-kosong.md`** — di situ ada 4 dugaan
> berperingkat, bukti yang harus diminta dulu sebelum patch, dan daftar koreksi atas
> klaim yang salah di sesi sebelumnya.

> **STATUS BRANCH (2026-12-18): `upgrade-flue3` — JANGAN commit ke `main` dulu.** App sedang
> dipindah ke Flue 3 (`3.0.0-beta.4`); `main` = v2.3.1 yang terbukti jalan di panel, sengaja
> dibiarkan sebagai jalan pulang. Batal = `git switch main`. Aturan lengkap: `AGENTS.md` bagian
> "Aturan git: branch kerja". Konteks upgrade: `HANDOFF.md` bagian **0** (sesi 2026-12-18) dan
> `artifacts/2026-12-18-upgrade-flue3.md`.

> **2026-12-08 — dokumen ini sebagian besar SUDAH USANG.** Semua sesi 1-8 di bawah sudah
> dikerjakan. Untuk memulai sesi baru sekarang: baca `HANDOFF.md` bagian **0** dan **3.001**,
> lalu `docs/STATUS.md` bagian "Ringkas". `pembahasan1.md` sudah ditutup (bagian 18).
> Jangan menempel prompt lama di dokumen ini tanpa memeriksa statusnya lebih dulu.

Baca file ini dulu, lalu tempel prompt di bawah ke sesi baru. Tujuannya: sesi baru langsung
paham konteks, tidak mengulang kesalahan, dan tidak membuat user menilai source yang tidak
dibacanya.

Untuk revisi UX pembukuan Desember 2026, pakai rencana terpecah di
`docs/RENCANA-REVISI-2026-12-04.md` (sesi A–E) alih-alih prompt umum di bawah.

**Untuk perbaikan backup (LID, kirim 2 jam, impor .abk), jangan pakai prompt umum.**
Pakai salah satu dari dua prompt khusus di bawah (Sesi 1 lalu Sesi 2). Rencananya ada di
`artifacts/2026-12-05-rencana-backup-v2.md` — baca itu dulu sebelum menyentuh kode.

**Sesi 1 dan Sesi 2 sudah selesai.** Untuk pekerjaan backup **berikutnya** (frekuensi paket,
impor lewat folder, berkas gagal kirim), pakai **Sesi 5 + 6** di bagian bawah dokumen ini.
Rekap + analisis: `artifacts/2026-12-06-rekap-backup-dan-rencana.md`.

---

## Prompt Sesi 1 — bikin backup manual benar-benar jalan

```text
Saya melanjutkan project Flue di workspace ini. Saya tidak membaca source code, jadi jelaskan
dalam bahasa sederhana; jangan minta saya menilai kode atau memilih implementasi teknis.

SEBELUM APA PUN, baca berurutan:
1. AGENTS.md
2. artifacts/2026-12-05-rencana-backup-v2.md   <-- rencana kerja sesi ini, wajib
3. docs/STATUS.md
4. docs/CODE-MAP.md
5. docs/RULES.md

MASALAH YANG SUDAH DIAGNOSIS (jangan diagnosis ulang dari nol):
Di panel Pterodactyl, WhatsApp mengirim pesan dengan remoteJid berbentuk "<angka>@lid"
(Linked ID), bukan "628...@s.whatsapp.net". Akibatnya devJid() di src/notifikasi.ts tidak
pernah cocok, `admin` di src/agents/agent.ts:132 jadi false, dan SELURUH blok tool admin
(backup_paket, daftar_backup, rencana_pulihkan, terapkan_pulihkan, devtools) tidak dipasang.
Model lalu mengarang jawaban. Teks [BACKUP] tetap sampai ke WhatsApp, jadi WA_DEV_NUMBER
dan jalur kirim sudah benar; yang salah hanya pencocokan arah masuk.

TUGAS SESI INI (hanya 4 perubahan ini, jangan melebar):

A. Normalisasi JID masuk di src/channels/whatsapp.ts fungsi teruskan().
   - Kalau remoteJid berakhiran '@lid' DAN pesan.key.senderPn ada -> pakai senderPn
     sebagai identitas percakapan (bentuk 628...@s.whatsapp.net).
   - Kalau senderPn tidak ada -> tetap pakai '@lid'. JANGAN menebak nomor.
   - Jangan ubah devJid() jadi pencocokan longgar. Perbaikan harus di pintu masuk channel,
     supaya pembukuan (pengguna.jid), gaji (karyawan.jid), dan memori (profil) tidak
     terpecah antara LID dan nomor.
   - Cek juga: pengiriman balasan (antreKirim) tetap ke JID asli yang bisa dibalas.

B. Log boot nomor dev, disamarkan 4 digit tengah: "[dev] nomor dev: 62812****789".
   Tujuan: sekali lihat log panel, diagnosis selesai. Jangan pernah cetak nomor utuh.

C. Ukuran paket: kalau di bawah 1 MB tampilkan KB ("312 KB"), bukan "0.0 MB".
   Berlaku di src/backup/jadwal.ts (kabarBackup) dan src/tools/backup.ts.

D. Satu baris di blok instruksi admin src/agents/agent.ts: berkas .abk adalah ZIP
   terenkripsi AES-256-GCM, dibuka di komputer dengan BACKUP_PASSPHRASE, bukan berkas
   rusak, dan berkas manual dikirim hari apa pun (bukan hanya Minggu).

UJI YANG HARUS DITAMBAH:
- test/uji-jid-lid.mjs (BARU, sekitar 14 cek): '@lid' + senderPn -> identitas jadi
  628...@s.whatsapp.net; '@lid' tanpa senderPn -> tetap '@lid'; '@s.whatsapp.net' tidak
  berubah; JID grup ditolak; nomor dev cocok setelah normalisasi; nomor asing tetap bukan
  admin; pesan dari nomor dev tetap terkirim ke JID asli.
- Daftarkan di test/jalankan-semua-uji.cmd.
- Target jalankan-semua-uji.cmd: naik dari 1607 ke sekitar 1621, GAGAL tetap 0.

URUTAN KERJA:
1. Edit di flue/apps/agent/ (bukan sandbox).
2. cmd /c sync.cmd
3. cd sandbox && npx vite build
4. test\jalankan-semua-uji.cmd  (laporkan angka PERSIS: LULUS/GAGAL/DILEWATI/berkas)
5. cmd /c pack.cmd -> zip baru di artifacts/
6. Perbarui docs/STATUS.md + tulis artifacts/2026-12-05-backup-lid.md

ATURAN:
- Jangan npm install, jangan edit node_modules, jangan edit sandbox sebagai master.
- Jangan bikin bot logic (parsing command, keyword routing, balasan template).
- Jangan ubah nama ekstensi .abk jadi .zip.
- Jangan longgarkan gerbang admin (jangan cocokkan 8 digit terakhir nomor).
- Jangan menyentuh job backup 2 jam atau jalur impor .abk; itu Sesi 2.
- Satu perubahan satu tujuan. Review `git diff -- flue/apps/agent` sebelum pack.

SELESAI KAPAN:
- Build sukses, uji penuh 0 gagal, zip baru ada.
- Lalu minta saya: (1) lihat 1 baris [dev] nomor dev di console panel,
  (2) chat "buat backup paket ringkas sekarang" -> harus muncul BERKAS .abk di WhatsApp.
Bedakan tegas "terbukti lokal" vs "belum diuji di panel".
```

---

## Prompt Sesi 2 — pengiriman otomatis 2 jam + impor .abk

```text
Sesi 2 perbaikan backup. Sesi 1 sudah selesai: JID '@lid' sudah dinormalkan, log nomor dev
sudah ada, ukuran tampil KB, agent sudah tahu .abk itu ZIP terenkripsi, dan backup manual
sudah mengirim berkas. Verifikasi dulu dengan membaca artifacts/ terbaru sebelum mulai.

SEBELUM APA PUN, baca berurutan:
1. AGENTS.md
2. artifacts/2026-12-05-rencana-backup-v2.md   <-- bagian B dan C, wajib
3. docs/STATUS.md
4. docs/CODE-MAP.md
5. docs/RULES.md

TUGAS SESI INI (dua bagian, keduanya wajib selesai):

B. Job "backup-kirim" tiap 2 jam (00:00, 02:00, 04:00, ... WIB) di src/backup/jadwal.ts.
   Perilaku:
   - Baca paket lewat daftarPaket(). Ambil mode 'ringkas', tidak .rusak, belum terkirim.
   - Tidak ada yang baru -> DIAM TOTAL (nol pesan, nol kuota).
   - Ada -> kirim SATU berkas per run + keterangan singkat ke WA_DEV_NUMBER.
   - Run pertama kali (tabel kosong): tandai semua paket lama 'dasar', JANGAN dikirim;
     kirim hanya yang paling baru satu. Tujuannya tidak membanjiri dev dengan 7 berkas.
   - Satu berkas per run, bukan semua sekaligus, supaya tidak kena blokir WhatsApp.
   - Tabel baru di data/agent.db:
     backup_terkirim (nama TEXT PRIMARY KEY, status TEXT, percobaan INTEGER, terakhir TEXT)
     status: 'antre' | 'terkirim' | 'gagal' | 'terlalu_besar' | 'dasar'
   - Status 'terkirim' diubah di src/channels/whatsapp.ts setelah sendMessage sukses,
     bukan hanya di memori. Restart tidak boleh mengirim ulang.
   - Baris 'antre' menggantung > 6 jam tanpa outbox menunggu -> 'gagal', percobaan + 1,
     berhenti di 3 lalu kirim SATU pemberitahuan teks. Jangan mengulang selamanya.
   - Paket > 20 MB -> 'terlalu_besar' + satu pemberitahuan, tidak dicoba ulang.
   - HAPUS cabang "hanya hari Minggu" di jalankanJobBackup (sekitar baris 136). Satu jalur
     kirim saja, supaya paket Minggu tidak terkirim dua kali.
   - Retensi tidak berubah: ringkas 7, lengkap 4, folder 3.
   - Tetap: mode 'lengkap' dan 'folder' TIDAK PERNAH dikirim; wajib BACKUP_PASSPHRASE.

C. Terima berkas .abk dari chat (src/channels/whatsapp.ts, simpanDokumenMasuk).
   Sekarang EKSTENSI_DOKUMEN_MASUK hanya ['.csv','.xlsx'] dan pemanggilnya hanya jalan
   kalau gajiAktif(), jadi .abk yang saya kirim ke bot DIBUANG diam-diam. Perbaiki:
   - Hanya kalau pengirim adalah WA_DEV_NUMBER.
   - Nama wajib cocok ^backup-(ringkas|lengkap|folder)-\d{8}-\d{6}\.abk$, selain itu tolak
     dengan alasan yang muncul di chat.
   - Ukuran <= 20 MB; 4 byte pertama wajib 'BKP1'; kalau tidak, tolak.
   - Simpan ke data/backup/, JANGAN menimpa nama yang sudah ada (pakai akhiran -2).
   - Balas: "Paket diterima, N MB. Minta rencana_pulihkan dengan nama ini untuk memulihkan."
   - Jangan sentuh bypass keamanan periksaBerkasKeluar untuk berkas bisnis.

UJI YANG HARUS DITAMBAH (bukan diasumsikan, harus benar-benar dijalankan):
- test/uji-backup-kirim-berkala.mjs (sekitar 20 cek): tidak ada paket baru -> tidak ada
  baris outbox; run pertama menandai 'dasar' dan hanya mengirim 1; paket baru -> 1 berkas;
  4 paket baru -> tetap 1 per run; 'lengkap' tidak pernah diambil; tanpa passphrase tidak
  mengantre; >20 MB -> 'terlalu_besar'; percobaan berhenti di 3; restart tidak mengulang
  (baca status dari DB, bukan memori).
- test/uji-impor-abk.mjs (sekitar 15 cek, WAJIB termasuk pemulihan nyata): buat paket
  ringkas berisi data uji -> lolos jalur masuk -> muncul di daftar_backup -> rencana_pulihkan
  memberi kode 6 angka + pratinjau -> kode SALAH ditolak dan data tidak berubah -> kode BENAR
  menyiapkan data/restore/<stamp>/ -> jalankan pulihkan-boot.mjs ke folder data uji ->
  jumlah baris tabel SAMA dengan manifest.ringkas_db -> passphrase berbeda ditolak.
- Daftarkan keduanya di test/jalankan-semua-uji.cmd.
- Target: sekitar 1656 cek, GAGAL 0.

URUTAN KERJA: sama seperti Sesi 1 (edit di flue/apps/agent -> sync -> vite build ->
jalankan-semua-uji -> pack -> perbarui STATUS + artifacts/2026-12-05-backup-berkala-impor.md).

ATURAN:
- Jangan npm install, jangan edit node_modules, jangan edit sandbox sebagai master.
- Jangan bikin bot logic. Jangan ganti ekstensi .abk. Jangan longgarkan gerbang admin.
- Jangan klaim impor "sudah jalan" tanpa bukti jumlah baris cocok setelah pemulihan.

SELESAI KAPAN:
- Uji penuh 0 gagal, zip baru ada.
- Lalu minta saya: kirim satu .abk ke bot (harus diterima), pulihkan (jumlah baris harus
  cocok), dan tunggu 2 jam untuk melihat kiriman otomatis berikutnya tanpa saya minta.
Bedakan tegas "terbukti lokal" vs "belum diuji di panel".
```

---

## Prompt Sesi 3 — hentikan banjir notifikasi gagal (temuan 2026-12-06)

Tempel ini SETELAH Sesi 2, atau segera kalau banjir pesan makin parah. Ini bug terpisah dari
Sesi 1 dan 2; jangan mencampurnya.

```text
Sesi 3. Ini bug baru yang terlihat di panel, bukan bagian dari rencana Sesi 1/2.

GEJALA (dari screenshot WhatsApp dev, 02:30-02:34 WIB):
- 02:00 sekali: "[BACKUP] paket tidak dikirim ke WhatsApp: BACKUP_PASSPHRASE belum diisi..."
- 02:30 s/d 02:34: "[BACKUP] backup-mingguan gagal / Pesan: Mode lengkap memuat kredensial
  WhatsApp dan wajib BACKUP_PASSPHRASE. Paket dibatalkan." -> BERULANG SETIAP MENIT.

DIAGNOSIS YANG SUDAH SAYA LAKUKAN (jangan ulangi dari nol):
1. BANJIR BERULANG. Di src/backup/jadwal.ts, periksaJadwalBackup memanggil
   jalankanJobBackup di dalam try, lalu opsi.tandai(kunci) ada DI DALAM try (kini di
   sekitar baris 220; catch-nya di sekitar baris 228). Kalau
   jalankanJobBackup melempar (PaketError butuh_passphrase dari src/backup/paket.ts:281-284),
   blok catch menangkap, mengirim antreKeDev, dan kunci periode TIDAK PERNAH DITULIS.
   Akibatnya tiap menit berikutnya job dianggap belum jalan dan dicoba lagi -> pesan tiap
   menit. Kuncinya harian (backup-mingguan:<tanggal>-7), jadi seharusnya cukup SEKALI per hari.
   Perbaikan: tulis kunci di blok finally, atau tandai SEBELUM menjalankan job, dengan
   konsekuensi yang dipilih sadar (lihat bawah).

2. PESAN GANDA untuk satu kegagalan. Satu kegagalan mengirim 3 pesan: (a) catch di
   periksaJadwalBackup, (b) antreKeDev di dalam jalankanJobBackup, (c) kabar kirim. Pilih
   SATU jalur pelaporan. Rekomendasi: hapus pelaporan di dalam jalankanJobBackup, biarkan
   pemanggil (periksaJadwalBackup) yang melapor sekali per kegagalan.

3. MODE LENGKAP GAGAL TOTAL tanpa passphrase. src/backup/paket.ts:281 melempar
   butuh_passphrase untuk mode lengkap. Akibatnya backup-mingguan dan backup-bulanan
   TIDAK PERNAH menghasilkan paket. Itu bukan salah user, tapi desain yang tidak ramah:
   user tidak tahu passphrase itu wajib, dan yang ia terima hanya pesan galat berulang.
   Rekomendasi: kalau BACKUP_PASSPHRASE kosong, job mode lengkap TURUN OTOMATIS ke mode
   ringkas (tetap terenkripsi dengan kunci lokal data/.backup-key), catat sekali di console,
   dan kirim SATU pesan teks ke dev: "backup-mingguan dijalankan sebagai ringkas karena
   BACKUP_PASSPHRASE belum diisi; berkas tidak dikirim ke WhatsApp." Jangan gagal.
   Alternatif kalau kamu tidak setuju: biarkan gagal tapi tetap hanya SEKALI per hari.
   Jangan pilih "diam total" karena user tidak akan tahu backup tidak pernah jalan.

4. PESAN 02:00 membingungkan. Bunyinya "paket tidak dikirim ke WhatsApp: BACKUP_PASSPHRASE
   belum diisi, jadi paket tidak bisa dibuka kalau server hilang." Itu benar untuk berkas,
   tetapi paket LOKAL tetap dibuat dan aman. Pesannya harus menyebut bahwa paket lokal
   BERHASIL, hanya kiriman berkas yang dilewati. Tambahkan juga di pesan: cara mengisi
   BACKUP_PASSPHRASE.

TUGAS:
A. Perbaiki idempotensi: satu kegagalan = satu pesan per periode job, bukan per menit.
B. Hapus pelaporan ganda (pilih satu jalur).
C. Terapkan fallback mode lengkap -> ringkas saat passphrase kosong (atau alternatif yang
   kamu usulkan, dengan alasan tertulis).
D. Perjelas teks pesan 02:00 (lokal sukses, kirim berkas dilewati, cara isi passphrase).
E. Tambahkan pengaman umum: job backup apa pun yang gagal 3 kali berturut-turut dalam satu
   hari berhenti dicoba sampai besok, dan hanya mengirim SATU pesan ringkasan.

UJI YANG HARUS DITAMBAH di test/uji-backup-jadwal.mjs:
- job mode lengkap tanpa BACKUP_PASSPHRASE: tidak melempar, hasil paket mode ringkas,
  kirim_wa undefined, ada penanda "turun ke ringkas".
- periksaJadwalBackup yang job-nya melempar: dipanggil 3 kali dalam menit berbeda -> hanya
  SATU baris outbox, dan kunci periode tertulis.
- kegagalan 3x berturut pada satu hari -> percobaan ke-4 tidak jalan.
- pesan kegagalan menyebut bahwa paket lokal tetap ada (kalau paket sempat dibuat).

URUTAN KERJA: sama seperti sesi lain (edit di flue/apps/agent -> sync -> vite build ->
test\jalankan-semua-uji.cmd -> pack -> perbarui docs/STATUS.md +
artifacts/2026-12-06-backup-banjir-notifikasi.md).

ATURAN:
- Jangan npm install. Jangan edit node_modules atau sandbox sebagai master.
- Jangan matikan notifikasi kegagalan sepenuhnya; user harus tetap tahu backup tidak jalan.
- Jangan menurunkan keamanan: mode lengkap tetap butuh passphrase kalau diminta eksplisit
  (backup_paket manual mode lengkap harus TETAP menolak tanpa passphrase).
- Jangan ubah retensi atau jadwal jam job.

SELESAI KAPAN:
- Uji penuh 0 gagal, zip baru ada.
- Kemudian minta saya memantau WhatsApp 10 menit setelah restart: tidak boleh ada pesan
  berulang lebih dari satu kali untuk kegagalan yang sama.
```

## Prompt Sesi 4 — pembukuan "tidak bisa" + kode 515 (temuan 2026-12-06)

Rencana lengkap + bukti ada di `artifacts/2026-12-06-rencana-pembukuan-hilang.md`. **Baca itu
dulu.** Prompt di bawah adalah versi tempel.

Penting: **langkah pertama bukan mengubah kode.** Saklar `BUKU_ENABLED` di panel belum pernah
dinyalakan, dan itu sendiri sudah menjelaskan gejalanya.

```text
Sesi 4. Saya tidak membaca source code: jelaskan dalam bahasa sederhana, jangan minta saya
menilai kode atau memilih implementasi teknis.

MASALAH: model tidak bisa melakukan pembukuan di panel, dan WhatsApp sempat menampilkan
"[GALAT] koneksi terputus (kode 515)".

BACA DULU (jangan mengulang diagnosis dari nol):
1. artifacts/2026-12-06-rencana-pembukuan-hilang.md   <- rencana + semua bukti
2. HANDOFF.md
3. AGENTS.md
4. docs/STATUS.md (butir 0m: BUKU_ENABLED belum pernah dinyalakan)

YANG SUDAH TERBUKTI (jangan diperiksa ulang):
- Kode pembukuan utuh. sandbox/src == flue/apps/agent/src; dist/ hasil build terakhir memuat
  semua tool pembukuan.
- BUKU_ENABLED default false (src/buku/db.ts:21). Flag mati = nol tool + nol blok instruksi.
  Terbukti oleh test/uji-panel.mjs: "BUKU_ENABLED=false: tidak ada tool pembukuan".
- sandbox/.env dan ENV-CONTOH.txt di zip 07:53 sama-sama TIDAK menyalakan BUKU_ENABLED.
- Migrasi database v3 -> v5 berhasil pada salinan data/pembukuan.db asli; bukan penghalang.
- 515 = restartRequired (baileys 6.7.24). whatsapp.ts hanya menangani 401 dan 405; 515 jatuh
  ke backoff + laporGalat, padahal seharusnya sambung ulang segera tanpa laporan galat.

KERJAKAN DALAM SATU BATCH:

A. (KODE) Log flag saat boot di src/app.ts, dekat logNomorDev():
   "[buku] BUKU_ENABLED=false: tool pembukuan tidak dipasang" atau
   "[buku] BUKU_ENABLED=true, BUKU_GAJI=false". Jangan pernah mencetak nilai env rahasia,
   hanya nyala/mati. Tujuannya supaya kasus ini tidak perlu ditebak lagi.

B. (KODE) Kode 515 di src/channels/whatsapp.ts cabang connection==='close':
   sambung ulang SEGERA, tanpa jeda backoff, tanpa laporGalat; cukup console.log.
   401 dan 405 jangan diubah. Pisahkan pemilihan tindakan ke fungsi kecil yang bisa diuji
   (mis. keputusanSambungUlang(kode) -> {tindakan:'segera'|'jeda'|'berhenti', lapor:boolean}).
   Tambah test/uji-sambung-ulang-wa.mjs (tanpa socket, tanpa jaringan) minimal 4 cek:
   515 segera+tanpa lapor, 401 berhenti+lapor, 405 jeda+lapor, 408 jeda+lapor.
   Daftarkan di test/jalankan-semua-uji.cmd.

C. (KODE, hanya kalau saya bilang perlu setelah cek database) Tool dev "perbaiki_akses_buku"
   di src/tools/devtools.ts: gerbang WA_DEV_NUMBER + DEVTOOLS_ENABLED, mode "daftar"
   (usaha + pengguna, JID DISAMARKAN) dan "ganti_pemilik" (pindahkan pemilik_jid + baris
   pengguna pemilik ke nomor dev, satu transaksi + catatAudit). Jangan dikerjakan kalau
   tabel usaha di panel kosong.

D. (DOKUMEN) pack-upload.ps1: tambahkan blok "MENYALAKAN PEMBUKUAN" (BUKU_ENABLED=true,
   BUKU_GAJI=true opsional) di ENV-CONTOH.txt dan BACA-INI.txt. Alasannya: file contoh yang
   diupload sekarang mengomentari baris itu, jadi klien baru akan mengalami hal yang sama.

E. (DOKUMEN) docs/STATUS.md: perbarui butir 0m dan tambahkan cara verifikasi di panel.

BUKTI YANG HARUS SAYA LIHAT:
- cmd /c "test\jalankan-semua-uji.cmd" dari sandbox/ -> 0 GAGAL, angka naik (baseline 1718).
- node test/uji-panel.mjs -> SEMUA CEK LULUS.
- cmd /c pack.cmd -> zip baru.
- Laporkan terpisah: mana yang terbukti lokal, mana yang belum diuji di panel.

JANGAN:
- Jangan sentuh src/backup/jadwal.ts (bug banjir notifikasi punya prompt sendiri).
- Jangan ubah mode backup-mingguan/bulanan.
- Jangan tambah fitur pembukuan baru.
- Jangan npm install tanpa izin saya.
```

**Langkah yang HARUS saya (user) lakukan, bukan sesi coder:** tambahkan
`BUKU_ENABLED=true` (dan `BUKU_GAJI=true` kalau mau gaji) ke `.env` panel, lalu restart.
Uji dengan kalimat konkret: "buat buku usaha Toko Uji, uang di kas 100 ribu".

---

## Sesi 5 + 6 backup (temuan 2026-12-06) — SUDAH DIKERJAKAN

Rekap lengkap + analisis: `artifacts/2026-12-06-rekap-backup-dan-rencana.md`.
Sesi 5 dan 6 **sudah selesai** dan zip-nya sudah diuji user di panel (suite 1788 cek, 0 gagal).
Yang tersisa dari jalur ini adalah **Sesi 7** di bawah (impor folder tidak boleh bisu).

| Sesi | Tujuan | Status |
|---|---|---|
| **Sesi 5** | "Backup benar-benar sampai" | selesai, terbukti lokal |
| **Sesi 6** | "Impor tanpa WhatsApp" | selesai, terbukti lokal |
| **Sesi 7** | "Impor folder tidak boleh bisu" | **belum dikerjakan** — lihat bagian sendiri di bawah |

Fakta yang sering salah dipahami dan harus dipegang sesi berikutnya:

- Paket backup baru hanya lahir dari `backup-harian` (**02:00 sekali sehari**) atau manual
  `backup_paket`. `backup-kirim` hanya **mengantrekan** yang belum terkirim; tanpa paket baru
  = nol pesan. Jadi kiriman tidak pernah benar-benar berjarak 2 jam.
- Caption "Backup otomatis (…) Simpan berkas ini di luar server." berasal dari
  `kirim-berkala.ts`, **bukan** dari tool manual. Melihat caption itu berarti paket dikirim
  oleh putaran `backup-kirim`, bukan langsung saat dibuat.
- `backup_sekarang` (tool pembukuan) **tidak pernah** mengirim ke chat: hanya `VACUUM INTO`
  ke `data/backup/pembukuan-*.db`, dan `.db` diblokir dari jalur kirim.

### Prompt Sesi 5 — backup benar-benar sampai

```text
Saya melanjutkan project Flue di workspace ini. Saya tidak membaca source code, jadi jelaskan
dalam bahasa sederhana; jangan minta saya menilai kode atau memilih implementasi teknis.

BACA DULU:
1. AGENTS.md
2. artifacts/2026-12-06-rekap-backup-dan-rencana.md   <- rekap + analisis, wajib
3. HANDOFF.md
4. docs/CODE-MAP.md (bagian src/backup/* dan src/kirim/*)
5. src/kirim/antrean.ts (BATAS_PERCOBAAN, prosesSatu)
6. src/agents/instruksi-buku.ts (aturan "file sedang dikirim")

YANG SUDAH TERBUKTI (jangan diperiksa ulang):
- Job backup: backup-harian 02:00 ringkas/7, backup-mingguan Minggu 02:30 lengkap/4,
  backup-bulanan tgl 1 03:00 lengkap/3, rawat-backup 04:00, backup-kirim tiap 2 jam.
- Paket baru hanya lahir dari backup-harian (sekali sehari) atau manual backup_paket.
  backup-kirim hanya mengantrekan yang belum terkirim; tanpa paket baru = nol pesan.
- Caption "Backup otomatis ..." berasal dari kirim-berkala.ts, bukan dari tool manual.
- Berkas .abk di data/backup/ adalah aslinya, bukan tanda gagal kirim.

TUJUAN SESI: memastikan kalau bot bilang "sudah dikirim", berkasnya benar-benar sampai atau
user/dev diberi tahu kalau gagal. Sekarang tiga lubang membuat klaim itu tidak bisa dipercaya.

TUGAS (satu batch, empat perubahan; jangan menambah yang lain):

A. Catat paket manual di tabel backup_terkirim.
   src/tools/backup.ts: setelah antrePaketBackupWa berhasil (kirim.ok true), panggil
   catatBackup(nama, 'antre') seperti kirimBerkala. Tujuannya supaya backup-kirim tidak
   mengirim ulang paket yang sudah dikirim manual. Kalau kirim gagal, jangan catat 'antre'.

B. Frekuensi paket bisa diatur tanpa mengubah kode.
   Tambah env BACKUP_JAM_PAKET (default 24 = perilaku sekarang: sekali sehari 02:00).
   Kalau nilainya 1..23, backup-harian berjalan tiap N jam (slot 00:00, N:00, 2N:00, ...).
   Pakai mekanisme setiapJam yang sudah ada di src/backup/jadwal.ts; jangan membuat
   penjadwal kedua. Retensi ringkas ikut menyesuaikan: BACKUP_SIMPAN_RINGKAS (default 7,
   minimal 3, maksimal 72) supaya paket per jam tidak langsung terhapus.
   WAJIB: kalau env tidak diisi, perilaku HARUS sama persis dengan sekarang.

C. Satu baris log saat boot:
   [backup] paket tiap 24 jam (02:00), simpan 7, kirim tiap 2 jam
   Hanya angka konfigurasi, tidak ada nilai rahasia.

D. Berkas yang gagal dikirim tidak boleh hilang diam-diam.
   Sekarang: berkas gagal 5x ditandai terkirim dan dilewati, hanya console.warn
   "[kirim] berkas N dilewati setelah 5 percobaan". Tidak ada kabar ke dev, tidak ada
   koreksi ke user, padahal model sudah bilang "sedang dikirim".
   D1. Saat berkas melewati batas percobaan, kirim SATU pesan ke nomor dev lewat antreKeDev:
       nama berkas, tujuan, jumlah percobaan, dan alasan gagal terakhir. Jangan kirim
       berkasnya. Simpan alasan terakhir di baris outbox (kolom baru atau tabel kecil)
       supaya pesannya menyebut sebab yang sebenarnya, bukan "gagal".
   D2. Jangan hapus jejaknya: tandai terkirim TETAPI catat status 'gagal_permanen' supaya
       status_sistem / daftar_backup bisa menampilkannya.
   D3. Di src/agents/instruksi-buku.ts, ganti aturan yang terlalu yakin ("file sedang
       dikirim") menjadi aturan yang menyebut bahwa kiriman bisa gagal dan user akan
       diberi tahu; model tidak boleh menjanjikan berkas sudah sampai.

UJI:
- test/uji-backup-jadwal.mjs: cek BACKUP_JAM_PAKET=1, =6, dan tidak diisi.
- Cek baru: manual backup_paket tidak dikirim ulang oleh kirimBerkala pada putaran berikutnya.
- test/uji-ekspor.mjs: cek berkas yang gagal 5x memicu tepat satu pesan ke dev dan tidak
  dikirim ulang.
- cmd /c "test\jalankan-semua-uji.cmd" dari sandbox/ harus 0 GAGAL (baseline 1718).
- node test/uji-panel.mjs harus SEMUA CEK LULUS.

JANGAN:
- Jangan ubah mode backup-mingguan/bulanan (tetap lengkap).
- Jangan longgarkan aturan berkas di src/buku/berkas.ts atau src/backup/kirim-wa.ts.
- Jangan menaikkan batas 5 percobaan dan jangan mengubah jeda/kuota kirim.
- Jangan npm install tanpa izin saya.
- Laporkan terpisah: mana terbukti lokal, mana belum diuji di panel.
```

### Prompt Sesi 6 — impor lewat folder `data/import/`

```text
Saya melanjutkan project Flue di workspace ini. Saya tidak membaca source code, jadi jelaskan
dalam bahasa sederhana; jangan minta saya menilai kode atau memilih implementasi teknis.

BACA DULU:
1. AGENTS.md
2. artifacts/2026-12-06-rekap-backup-dan-rencana.md (bagian 3)   <- rancangan, wajib
3. src/backup/impor-abk.ts (aturan yang sudah ada)
4. src/backup/pulihkan.ts + pulihkan-boot.mjs (jalur pemulihan yang sudah teruji)
5. boot.mjs (urutan pemanggilan)

TUJUAN: berkas .abk bisa masuk lewat folder data/import/ di server, tanpa lewat WhatsApp.
Saya capek mengandalkan chat untuk hal sebesar pemulihan data.

TUGAS (rancangan Tingkat A + B di dokumen di atas, JANGAN Tingkat C):

A. Modul baru src/backup/impor-folder.ts, fungsi imporFolder():
   - Membaca data/import/*.abk.
   - Validasi SAMA dengan impor-abk.ts: pola nama, maks 20 MB, kepala BKP1.
     Jangan menulis aturan kedua; pakai ulang fungsi yang sudah ada kalau memungkinkan.
   - Pindahkan ke data/backup/ tanpa menimpa (akhiran -2, -3).
   - Berkas yang ditolak dipindah ke data/import/ditolak/ beserta alasannya. JANGAN dihapus.
   - Mengembalikan ringkasan { dipindah: [], ditolak: [] } untuk log.

B. Penanda pemulihan otomatis yang eksplisit (Tingkat B):
   - Hanya nama berakhiran ".abk.pulihkan" yang memicu pemulihan otomatis saat boot.
   - Sebelum menukar data, WAJIB membuat paket lengkap pengaman ke data/backup/ dan
     memverifikasinya. Gagal -> batal, data tidak disentuh.
   - Tanpa akhiran itu, berkas hanya dipindah ke data/backup/ (Tingkat A).
   - Semua langkah dicatat ke log dengan awalan [impor].

C. Panggil imporFolder() dari boot.mjs SEBELUM pulihkan-boot.mjs, di dalam try/catch.
   Kegagalan impor TIDAK BOLEH menggagalkan boot: server harus tetap hidup.

D. Satu bagian di BACA-INI.txt (pack-upload.ps1): cara memakai folder data/import/,
   termasuk peringatan bahwa auth_state/ hanya ikut pada paket mode lengkap.

UJI (wajib, tanpa jaringan):
- test/uji-impor-folder.mjs: nama salah ditolak, kepala bukan BKP1 ditolak, >20 MB ditolak,
  tidak menimpa nama sama, .abk.pulihkan memicu pemulihan, .abk biasa hanya dipindah,
  paket pengaman gagal -> data utuh.
- Daftarkan di test/jalankan-semua-uji.cmd.
- cmd /c "test\jalankan-semua-uji.cmd" harus 0 GAGAL.

JANGAN:
- Jangan membuat pemulihan otomatis untuk semua .abk (risiko menghapus data produksi).
- Jangan menghapus berkas yang ditolak; pindahkan.
- Jangan ubah pulihkan.ts kalau tidak perlu.
- Jangan npm install tanpa izin saya.
```

---

## Sesi 7 — impor folder tidak boleh bisu (temuan 2026-12-06)

Diagnosis lengkap: `artifacts/2026-12-06-diagnosis-impor-tidak-terpulih.md`.

Fakta yang wajib dipegang (jangan diperiksa ulang, sudah diuji):

- `data/import/` **hanya memindahkan** `.abk` ke `data/backup/`. Pemulihan hanya terpicu kalau
  nama berakhiran `.abk.pulihkan`. `[impor] dipindah:` = berhasil menyimpan, **bukan** berhasil
  memulihkan. Sudah dibuktikan lewat uji alur penuh: sesudah impor `usaha = DB TIDAK ADA`,
  sesudah `rencanaPulihkan` + `terapkanPulihkan` + `pulihkan-boot` baru `usaha = 7`.
- `imporFolder()` **tidak membuat** `data/import/` dan tidak mencetak apa pun kalau folder
  tidak ada (`if (!existsSync(dir)) return ringkasan;`).
- `src/agents/agent.ts` blok instruksi admin **tidak menyebut** folder `data/import/` sama
  sekali, jadi model tidak bisa memandu user ke jalur ini.
- Folder yang tidak ada = nol log = user tidak tahu harus membuatnya.

```text
Saya melanjutkan project Flue di workspace ini. Saya tidak membaca source code, jadi jelaskan
dalam bahasa sederhana; jangan minta saya menilai kode atau memilih implementasi teknis.

BACA DULU:
1. AGENTS.md
2. artifacts/2026-12-06-diagnosis-impor-tidak-terpulih.md   <- diagnosis, wajib
3. src/backup/impor-folder.ts
4. src/agents/agent.ts (blok instruksi admin, sekitar baris 325-340)

MASALAH: user menaruh .abk di data/import/, log menampilkan "[impor] dipindah: ...",
tapi data tidak kembali dan bot menjawab "belum ada, masih kosong". Rantainya sebenarnya
benar (impor -> rencana_pulihkan -> terapkan_pulihkan -> restart terbukti mengembalikan data),
tetapi user tidak tahu harus menjalankan tiga langkah itu, dan model juga tidak tahu folder
impor itu ada.

TUGAS (empat perubahan kecil, jangan menambah yang lain):

A. src/backup/impor-folder.ts: buat folder data/import/ otomatis di awal imporFolder()
   dengan mkdirSync(akarImport(), { recursive: true }). Folder harus SELALU ada supaya user
   tidak perlu klik New Folder, dan supaya tidak ada lagi "diam total".

B. src/backup/impor-folder.ts: setelah satu atau lebih .abk biasa berhasil dipindah,
   kirim TEPAT SATU pesan ke nomor dev lewat antreKeDev yang menyebut:
   - nama paket yang siap,
   - bahwa data BELUM berubah,
   - dua cara memulihkan: balas "pulihkan <nama>" (2 langkah + kode), atau rename jadi
     "<nama>.pulihkan" di data/import/ lalu restart (otomatis, dengan paket pengaman).
   Jangan kirim berkasnya. Kalau antreKeDev gagal (DB terkunci), JANGAN gagalkan impor:
   bungkus try/catch sendiri dan cukup console.warn.

C. src/agents/agent.ts: tambahkan satu paragraf di blok instruksi admin yang menyebut
   folder data/import/ ada, isinya hanya memindahkan, pemulihan tetap lewat
   rencana_pulihkan/terapkan_pulihkan + restart, dan akhiran .abk.pulihkan = otomatis.
   Model harus bisa menjelaskan bedanya "sudah dipindah" vs "sudah dipulihkan".

D. pack-upload.ps1 bagian 12 BACA-INI.txt: tegaskan urutannya (pindah dulu, pulihkan
   belakangan) supaya tidak dibaca sebagai "upload lalu selesai".

UJI:
- test/uji-impor-folder.mjs: cek baru "folder data/import dibuat otomatis", "kabar ke dev
  tepat satu untuk N berkas", "impor tetap sukses walau antreKeDev gagal".
- Cek baru di uji instruksi: system prompt memuat "data/import".
- cmd /c "test\jalankan-semua-uji.cmd" dari sandbox/ harus 0 GAGAL (baseline 1788).
- node test/uji-panel.mjs harus SEMUA CEK LULUS.

JANGAN:
- Jangan membuat pemulihan otomatis untuk semua .abk (risiko menghapus data produksi).
- Jangan ubah pulihkan.ts atau pulihkan-boot.mjs.
- Jangan biarkan DatabaseSync terbuka setelah antreKeDev (impor jalan sebelum dist/server.mjs).
- Jangan npm install tanpa izin saya.
- Laporkan terpisah: mana terbukti lokal, mana belum diuji di panel.
```

---

## Sesi 8 — pemulihan tidak boleh diam-diam mengembalikan data kosong (temuan 2026-12-06)

Diagnosis lengkap dari log panel: `artifacts/2026-12-06-diagnosis-restore-paket-kosong.md`.

Fakta yang wajib dipegang (sudah dibuktikan dari log, jangan diperiksa ulang):

- Pemulihan di 15:11 **berhasil**. Yang dipulihkan adalah paket **12 KB** yang dibuat 8 detik
  sesudah reset keras 14:18. Data asli ada di paket **306 KB** `...140004.abk`.
- `pulihkan-boot.mjs` baris 81 `renameSync(data, lama)` ikut memindahkan `data/backup/`.
  Akibatnya setiap pemulihan membuat daftar backup kosong. Paket lama tidak hilang, hanya
  pindah ke `data.sebelum-pulih-<stamp>/data/backup/`.
- `.abk.pulihkan` memulihkan **tanpa pratinjau** — user tidak melihat jumlah baris sebelum data
  ditukar. Ini yang membuat paket kosong lolos.
- Reset tidak menghapus apa pun; `data/` dipindah ke `data.sampah-<stamp>/`.

```text
Saya melanjutkan project Flue di workspace ini. Saya tidak membaca source code, jadi jelaskan
dalam bahasa sederhana; jangan minta saya menilai kode atau memilih implementasi teknis.

BACA DULU:
1. AGENTS.md
2. artifacts/2026-12-06-diagnosis-restore-paket-kosong.md   <- diagnosis, wajib
3. artifacts/2026-12-06-diagnosis-impor-tidak-terpulih.md    <- diagnosis Sesi 7
4. src/backup/impor-folder.ts
5. pulihkan-boot.mjs
6. src/devtools/status.ts

MASALAH: user memulihkan paket .abk.pulihkan, log bilang pemulihan berhasil, tetapi data tetap
kosong. Sebabnya: paket yang dipulihkan memang paket kosong (12 KB, dibuat sesudah reset), dan
pemulihan otomatis tidak punya pratinjau sehingga kesalahan itu tidak terlihat. Selain itu
pemulihan memindahkan data/backup/ sehingga daftar backup jadi kosong sesudah restore.

TUGAS (empat perubahan, jangan menambah yang lain):

A. pulihkan-boot.mjs: jangan biarkan data/backup/ ikut pindah/hilang. Setelah penukaran,
   paket-paket lama harus tetap terlihat oleh daftar_backup (salin kembali dari folder lama
   sesudah sukses, atau pindahkan data/backup/ ke luar data/ sejak awal — pilih yang paling
   kecil risikonya dan jelaskan pilihan itu).

B. src/backup/impor-folder.ts: .abk.pulihkan TIDAK boleh langsung menukar data. Cukup siapkan
   staging + rencana.json (sama seperti terapkan_pulihkan) lalu kirim SATU kabar ke dev berisi
   jumlah baris backup vs sekarang dan instruksi "restart untuk menerapkan" atau "batalkan".
   Beri jalan batal yang jelas.

C. src/backup/pulihkan.ts (atau pembungkusnya): tolak paket yang berisi 0 baris pada tabel
   kunci (usaha/jurnal/akun/profil), atau minta konfirmasi eksplisit kalau jumlah baris turun
   drastis. Jangan mengubah jalur pemulihan yang sudah teruji lebih dari yang perlu.

D. src/devtools/status.ts: status_sistem menampilkan daftar folder data.sampah-* dan
   data.sebelum-pulih-* beserta ukurannya, supaya user tahu data lamanya ada di mana.

UJI:
- Uji baru: restore dari paket kosong harus ditolak/diperingatkan, bukan diterapkan diam-diam.
- Uji baru: sesudah restore, daftar_backup tetap memuat paket lama.
- Uji baru: .abk.pulihkan hanya menyiapkan staging + mengirim kabar, data belum berubah sebelum
  restart.
- cmd /c "test\jalankan-semua-uji.cmd" dari sandbox/ harus 0 GAGAL.
- node test/uji-panel.mjs harus SEMUA CEK LULUS.

JANGAN:
- Jangan menghapus data.sampah-* atau data.sebelum-pulih-* (satu-satunya sumber data asli).
- Jangan membuat pemulihan otomatis untuk semua .abk.
- Jangan ubah aturan nama/ukuran/kepala BKP1 di impor-abk.ts (dipakai dua jalur).
- Jangan npm install tanpa izin saya.
- Laporkan terpisah: mana terbukti lokal, mana belum diuji di panel.
```

---

## Prompt siap tempel

```text
Saya melanjutkan project Flue di workspace ini. Saya tidak membaca source code, jadi jelaskan
dalam bahasa sederhana; jangan minta saya menilai kode atau memilih implementasi teknis.

Sebelum melakukan apa pun, baca berurutan:
1. AGENTS.md
2. docs/STATUS.md
3. docs/CODE-MAP.md
4. docs/RULES.md
5. docs/DECISIONS.md
6. docs/FLUE-CONTRACT.md
7. docs/DEPLOY-PTERODACTYL.md

Aturan kerja:
- Jangan npm install / download dependency tanpa izin saya.
- Jangan edit node_modules, jangan edit sandbox sebagai master.
- Jangan tambah fitur bisnis tanpa saya minta.
- Jangan bikin bot logic: parsing command, keyword routing, balasan template.
- Satu perubahan satu tujuan; review `git diff -- flue/apps/agent` sebelum upload.
- **Commit/push ke branch `upgrade-flue3`, bukan `main`** (sejak 2026-12-18, upgrade Flue 3).
  Cek `git branch --show-current` dulu. `main` = v2.3.1 yang terbukti di panel.
- Sebelum mengubah file, jelaskan dampaknya dalam 1-2 kalimat.

Status terakhir ada di docs/STATUS.md. Lanjutkan dari bagian "Langkah berikut" di sana, atau
tugas baru yang saya berikan.
```

## 15 menit pertama (checklist agent)

1. Baca 6 dokumen di atas. Jangan mulai dari source.
2. `git status --short` dan `git log --oneline -5` dari root workspace — pastikan tidak ada
   perubahan tak dikenal. Lalu `git branch --show-current`: harus **`upgrade-flue3`**, bukan
   `main`.
3. Cek keberadaan (jangan baca isi `.env`):
   - `sandbox/node_modules/` ada?
   - `sandbox/dist/server.mjs` ada?
   - `sandbox/.env` ada?
   - `artifacts/` laporan terbaru?
4. Ringkas ke user: kondisi sekarang, satu tugas berikutnya, dan risikonya.
5. Jangan jalankan `npm install`, `npm create`, atau `npx flue add` di awal sesi.

## Cara berkomunikasi dengan user

- User paham **alur agent**, bukan source. Pakai analogi dan langkah konkret, bukan dump kode.
- Setiap perubahan: sebut file yang diubah, alasannya, dan cara mengujinya.
- Kalau butuh dependency baru atau download: minta izin dulu, sebut ukuran dan fungsinya.
- Kalau ada dua pilihan: sebut konsekuensinya, beri rekomendasi, jangan menyuruh user memilih
  hal teknis yang tidak ia pahami.
- Jangan mengklaim "sudah jalan di server" tanpa log panel. Bedakan "terbukti lokal" vs
  "belum diuji".

## Kalau dokumen berbeda pendapat

Urutan acuan:

1. `AGENTS.md` — aturan kerja dan larangan.
2. `docs/STATUS.md` — kondisi terakhir.
3. `docs/DEPLOY-PTERODACTYL.md` — kontrak deploy.
4. `docs/STACK.md` — stack dan struktur.
5. `docs/DECISIONS.md` — alasan keputusan lama.

Kalau tetap bertentangan, laporkan ke user sebelum mengubah file.

## Kalau user mau meniru alur ini ke project lain

Jangan copy seluruh folder. Pakai `docs/PLAYBOOK.md`: daftar file yang ditiru, yang tidak boleh
ditiru, dan checklist agar tidak kacau. Ganti nama agent/package; jangan bawa `.env`,
`node_modules`, `auth_state`, atau `dist` lama.

## Akhir setiap sesi

1. Perbarui `docs/STATUS.md` (yang terbukti, yang belum, langkah berikut).
2. Tulis laporan bertanggal di `artifacts/` kalau ada perubahan besar.
3. Kalau perlu paket deploy: `cmd /c pack.cmd`.
4. Commit + push ke branch kerja (`upgrade-flue3`), **bukan** `main`.
5. Tinggalkan catatan singkat: apa yang berubah, apa yang belum, apa risiko berikutnya.
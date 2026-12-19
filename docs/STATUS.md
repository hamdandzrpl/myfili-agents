# STATUS PROYEK

Terakhir diperbarui: **2026-12-19 (Asia/Jakarta)**.

> **STATUS BRANCH (2026-12-19): `upgrade-flue3` SUDAH DI-MERGE ke `main`. Branch kerja = `main`.**
> `main` sekarang berisi Flue 3 (`3.0.0-beta.4`) — merge `db78698`, fast-forward tanpa konflik.
> `upgrade-flue3` tidak dihapus. Jalan pulang ke v2.3.1 = commit `dffb5f3` (induk merge) atau zip
> Flue 2 lama di `artifacts/`.
> Aturan lengkap: `AGENTS.md` bagian "Aturan git: branch kerja" dan `docs/RULES.md` bagian 0.

Dokumen ini yang dibaca pertama di sesi baru. Kalau ada yang berubah, perbarui bagian yang
relevan; jangan biarkan status basi.

> **Sesi planner (2026-12-06):** baca juga `HANDOFF.md` di root workspace. Isinya konteks
> kerja terakhir, bukti tiap klaim, dan daftar masalah yang **masih terbuka** (bug banjir
> notifikasi backup, 405 WhatsApp belum diuji panel).

## Ringkas

- **Deploy sekarang lewat branch `deploy` (2026-12-19)**: zip manual (`pack.cmd`) tidak lagi
  dipakai untuk rilis biasa, hanya cadangan. Alurnya: `cmd /c buat-deploy.cmd` (sync -> build ->
  cek lock -> rakit 9 berkas root + `src/` + `dist/` -> commit -> force-push `origin/deploy` ->
  verifikasi remote). Di panel: buat `data/ctl/update.json` berisi `{}` lewat File Manager, lalu
  Restart; `boot.mjs` menjalankan `tarikUpdateAman()` (`src/deploy/tarik.ts`) yang `git fetch
  deploy` + `reset --hard`, lalu boot lanjut dengan kode baru. `data/`, `auth_state/`, `.env`,
  `logs/`, `node_modules/` tidak pernah ikut branch sehingga tidak tersentuh. Branch `deploy`
  terakhir: `013e4fa`. **Kode penarik git sudah ada di branch `deploy`; pemasangan pertama di
  server tetap butuh zip sekali (lihat `docs/DEPLOY-GIT.md` bagian 3).**

- **Sambung ulang Baileys diperbaiki (2026-12-19, `3aad169`)**: 408 dari screenshot dev
  tidak lagi jadi alert banjir. `rencanaSambungUlang(kode, percobaan)` di
  `src/channels/whatsapp.ts` mengklasifikasi kode putus: 401/403 berhenti, 515 sambung
  200 ms, 440 tunggu 5 menit, sisanya backoff 1 dtk..60 dtk dengan lapor dev mulai
  percobaan ke-3. Penghitung percobaan di-nol-kan saat `open`. `keepAliveIntervalMs`
  20 dtk (env `WA_KEEPALIVE_MS`) + `connectTimeoutMs` 30 dtk (`WA_CONNECT_TIMEOUT_MS`).
  Uji baru `test/uji-wa-sambung-ulang.mjs` (19 cek). Suite penuh LULUS, build sukses,
  boot nyata `/healthz` 200. **Belum diuji di panel** — deploy dulu, lalu pantau
  `lihat_galat`: kalau 408 masih sering tapi bot tetap responsif, itu normal; kalau
  laporan `koneksi terputus` muncul 3x berturut-turut, itu gangguan sungguhan.
- **Upgrade ke Flue 3 `3.0.0-beta.4` di branch `upgrade-flue3` (2026-12-18):** app dipindah dari
  Flue 2.3.1 tanpa menyentuh `main`. Perubahan yang memaksa (semua karena framework, bukan fitur):
  `src/db.ts` -> `sqlite('./data/agents')` (satu berkas per percakapan, bukan `flue.db`);
  149 hasil tool jadi `JSON.stringify(...)`; `observe()` -> `onReport()` + pembungkus
  `src/tools/jaga.ts` untuk galat per-tool; `klien.send()` -> `dispatch()` + `read()` dengan
  `{ status: 'unanswered', reason, detail }` (tidak lagi melempar); `response.usage` dihapus;
  batas gambar `4_718_592`; backup tanpa `flue.db`; `CUSTOM_KOMPAKSI_MODEL` tidak berlaku.
  Bukti: suite penuh **3215 cek / 0 gagal / 72 berkas**, `npx vite build` sukses, boot nyata
  `/healthz` 200 + `POST /agents/agent/...` 202 + `read` mengembalikan `unanswered` saat model
  tidak bisa dihubungi. **Belum diuji di panel.**
  Laporan: `artifacts/2026-12-18-upgrade-flue3.md`.
- **`batas-expired` sudah di-merge ke `main` (2026-12-15):** fast-forward `40be5db..f0353a3`,
  ter-push ke `origin/main`. 18 commit masuk sekaligus (Sheets: Daftar/tab/format, `.env`
  terstruktur, XLSX harian, masa aktif, sinkron manual semua buku, dll). Branch `batas-expired`
  dan `env-sheet-cadangan` tetap ada sebagai riwayat.
  **Tetap belum ada yang terbukti di panel**; zip terbaru `artifacts/pterodactyl-upload-2026-12-15.zip`.
- **Perbaikan: perintah manual "sinkron sekarang" hanya menyinkronkan buku aktif (2026-12-15):**
  job otomatis tiap 15 menit menyinkronkan **semua** buku (`sinkronSemua`), tetapi tool
  `sinkron_sheets` — yang dipanggil model saat pemilik minta "sinkron sekarang" — memakai
  `data.semua_buku`, dan kalau argumen itu tidak diisi ia hanya menyinkronkan `usaha_id` buku
  yang sedang aktif. Akibatnya persis seperti yang dilaporkan pemilik: jawaban model "sudah
  sinkron" padahal tab buku lain di spreadsheet yang sama masih basi, sementara sinkron 15 menit
  berikutnya baru menulisnya. Perbaikan: `sinkron_sheets` selalu menyinkronkan semua buku milik
  nomor itu (dibatasi peran `pemilik`), dan mengembalikan ringkasan **per buku** (nama, jumlah
  baris, url, atau kode gagal) supaya model tidak bisa lagi meringkas "berhasil" untuk kegagalan
  sebagian. Argumen `semua_buku` dipertahankan agar pemanggil lama tidak error, tetapi tidak lagi
  mengubah perilaku. Instruksi model mendapat 3 baris: sinkron mencakup semua buku, jangan bilang
  "sudah sinkron" sebelum tool dijalankan, sebutkan buku yang gagal. Uji baru
  `test/uji-sheets-manual.mjs` (**20 cek**) membuktikan bug dan perbaikannya dengan dua buku di
  satu spreadsheet; `uji-sheets.mjs` 137, `uji-sheets-daftar.mjs` 65, `uji-sheets-xlsx.mjs` 62
  tetap lulus. Suite penuh **exit 0 / 0 GAGAL**, `npx vite build` sukses, boot nyata `/healthz`
  200. **Belum diuji di panel.** Laporan: `artifacts/2026-12-15-sinkron-manual-semua-buku.md`.
- **`.env.example` ditulis ulang lebih terstruktur (2026-12-15):** dari 197 baris jadi 138 baris
  dengan 12 pemisah `# ============ NAMA BAGIAN ============`, komentar dipendekkan satu-dua
  baris, sub-bagian backup diberi `# --- ... ---`. **Tidak ada kunci atau nilai bawaan yang
  berubah**: tetap 61 kunci, semua terbaca. `DEVTOOLS_ENABLED` dipindah dari bagian backup ke
  bagian FITUR. `uji-env.mjs` 26 cek lulus.
- **Perbaikan: `BUKU_SHEETS_ID` kini menang atas penanda lokal saat pemulihan otomatis (2026-12-15):**
  `autoPulihSheets()` (`src/buku/sheets/auto-pulih.ts`) dulu membaca `data/sheets.json` lebih dulu,
  sedangkan `pastikanSpreadsheet()` di `sinkron.ts` memakai `BUKU_SHEETS_ID` dari `.env` lebih
  dulu. Akibatnya panel yang penandanya masih menunjuk spreadsheet lama (kosong/hilang) gagal
  memulihkan (`tidak_ditemukan`) walau env sudah menunjuk spreadsheet berisi data. Perbaikan:
  urutan disamakan dengan sinkron — env dulu, penanda sebagai cadangan. Uji baru bagian 4k di
  `test/uji-auto-pulih.mjs` (44 cek / 0 gagal), suite penuh LULUS, build sukses, boot `/healthz`
  200. Catatan: sheet format lama (`_data`/`Status` tanpa `#N`) multi-buku masih ditolak
  `multi_buku` (satu buku format lama terbukti bisa). Laporan:
  `artifacts/2026-12-15-auto-pulih-prioritas-spreadsheet.md`. **Belum diuji di panel.**
- **MASALAH TERBUKA — Sheets terhubung tapi tidak ada data masuk (dilaporkan 2026-12-14):**
  chat umum jalan, spreadsheet ada dan bisa dibuka pemilik, tetapi sinkron tidak menulis apa pun;
  ganti spreadsheet dan ganti `pembukuan.db` tidak menolong. **Belum ada perbaikan kode.**
  Log panel menunjukkan **tidak ada satu pun baris `[sheets]`**, dua `bad-request` sebelum
  alamat `@lid` tercatat, dan `backup-memori` hanya 4 KB. Empat dugaan berperingkat
  (H1 identitas pemilik tidak dikenali → tool Sheets tidak terpasang; H2 spreadsheet belum
  dibagikan ke email service account → 403 `tidak_ada_akses`; H3 sisa `.db-wal`/`-shm`;
  H4 kredensial rusak) plus prompt siap tempel untuk sesi berikutnya ada di
  **`artifacts/2026-12-14-SESI-BERIKUTNYA-sheets-kosong.md`**.
  Tiga cacat kebisuan yang sudah terbukti: (a) sinkron gagal hanya dilaporkan lewat WhatsApp,
  tidak ke console (`jadwal.ts` L69-83); (b) `[].every()` di `src/tools/sheets.ts` L162
  mengembalikan `true`, jadi 0 buku dilaporkan `ok: true`; (c) `BUKU_SHEETS_MENIT=0`
  mematikan sinkron otomatis tanpa log. Dokumen itu juga mengoreksi tiga klaim salah
  yang ditulis sesi 2026-12-14.
- **Salinan `.xlsx` pembukuan ke WhatsApp kini sehari sekali (2026-12-14, lanjutan 4):** bawaan
  `BACKUP_XLSX_HARI` diturunkan **2 → 1** atas permintaan pemilik (dulu pemilik harus menunggu dua
  hari untuk salinan pembukuan terbaru). Nilai tidak sah (0, 31, bukan angka) jatuh ke **1**, bukan
  2 lagi. Retensi `BACKUP_SIMPAN_XLSX` tetap **8**, jadi dengan kiriman harian riwayat di disk
  menjadi 8 hari (dulu 16) — pemilik bisa menaikkan ke 14 kalau ingin dua minggu. `BACKUP_MEMORI_HARI`
  **tidak** diubah (tetap 2); keempat env backup memori/xlsx sekarang didokumentasikan di
  `.env.example` (sebelumnya hanya di `AGENTS.md`). Uji `uji-sheets-xlsx.mjs` ditulis ulang untuk
  gerbang 1 hari (**62 cek / 0 gagal**), suite penuh 70 berkas / 0 GAGAL, build sukses.
  **Belum diuji di panel.**
- **`bangun_ulang_daftar` tidak pernah membuat ulang tab `Daftar` (2026-12-14, lanjutan 3):**
  ditemukan saat menyusun panduan uji, bukan saat menguji panel. `tulisTab()` selalu
  membersihkan tab dulu, dan Google menolak `:clear` untuk tab yang tidak ada
  (`400 Unable to parse range`); galat itu ditelan `catch` di `tulisDaftar()`, lalu
  `bangunUlangDaftar()` tetap mengembalikan `ok: true`. Jadi pemilik melihat "berhasil"
  padahal tab `Daftar` tidak kembali. Perbaikan: `tulisDaftar()` memanggil
  `pastikanTab(id, [TAB_DAFTAR])` sebelum menulis dan mengembalikan `boolean`;
  `bangunUlangDaftar()` memberi `ok: false` + kode **`gagal_tulis_daftar`** kalau gagal,
  dan menghitung `sesudah` dengan membaca ulang tab. Sinkron rutin kini juga memulihkan
  `Daftar` yang dihapus pemilik. Uji lama tidak menangkapnya karena tiruan Google
  **membuat** tab yang tidak ada pada `:clear`; tiruan itu sekarang **ketat** (400).
  `uji-sheets-daftar.mjs` **65 cek / 0 gagal**, suite **70 berkas / 0 GAGAL**, build
  sukses, boot nyata `/healthz` 200. Laporan: `artifacts/2026-12-14-bangun-ulang-daftar.md`.
  **Belum diuji di panel.**
- **Tab `Daftar` Google Sheets tidak lagi mengecil (2026-12-14, lanjutan 2):** pemilik melihat
  `Daftar` hanya memuat buku 3/5/6 padahal `_data#7`, `Buku#7`, `Rekap#7`, `Status#7` ada.
  Tiga cacat satu keluarga: (1) `Daftar` disusun **hanya dari berkas penanda lokal**
  `data/sheets.json`, jadi penanda yang hilang membuat buku lenyap dari daftar walau tabnya
  utuh; (2) `auto-pulih.ts` berhenti di `Daftar` selama daftarnya tidak kosong, jadi buku yang
  tidak terdaftar **tidak pernah dipulihkan**; (3) `pastikanSpreadsheet()` menghapus penanda
  lalu **membuat spreadsheet baru diam-diam** saat ID rusak, memecah data ke dua berkas.
  Perbaikan: **judul tab jadi sumber kebenaran**; `Daftar` selalu GABUNGAN (tab + penanda +
  database) sehingga tidak bisa mengecil, dan boleh dihapus pemilik. `Status#N` dapat 4 baris
  identitas (`nama`, `pemilik_jid`, `tipe_buku`, `spreadsheet_id`) + `versi_sheets=3` supaya
  daftar bisa dibangun ulang tanpa membaca `_data` yang ribuan baris. Kolom baru `keadaan`
  (`lengkap`/`tanpa_status`/`kosong`/`yatim`/`arsip`) + `tab_data`; buku tidak lengkap
  **ditampilkan**, bukan disembunyikan. ID rusak → kode **`spreadsheet_hilang`**, bot berhenti
  dan tidak membuat berkas baru. Tool baru pemilik **`rapikan_sheets`** (5 aksi: `periksa`,
  `bangun_ulang_daftar`, `arsipkan_yatim`, `pulihkan_yatim`, `lupakan_spreadsheet`) — semua
  aksi perusak wajib `konfirmasi: true`; tidak ada rename tab otomatis saat sinkron rutin.
  Format `_data#N`, `sidikCermin()`, `.abk`, `.xlsx`, dan skema DB **tidak berubah**. Uji baru
  `test/uji-sheets-daftar.mjs` (**64 cek**, Google ditiru), `uji-sheets.mjs` 137 cek; suite
  **66 berkas LULUS / 0 GAGAL**, build sukses, boot nyata `/healthz` 200. Laporan:
  `artifacts/2026-12-14-sheets-daftar-lengkap.md`. **Belum diuji di panel / sheet sungguhan.**
  **Jangan jalankan `pulihkan_dari_sheets` pada data pemilik sebelum perbaikan ini terpasang.**
- **Ekspor rekap jadi SATU berkas penuh (2026-12-14, lanjutan):** permintaan pemilik dari
  `sisatest.txt` A2 — *"ini Namanya rekap harian, harusnya total semuanya"*. Dokumen baru
  `dokumenPembukuanLengkap()` (`src/buku/dokumen.ts`): judul **"Rekap Pembukuan"**, nama berkas
  **`Rekap_<dari>_<sampai>_<usaha>`**, tabel "Seluruh Transaksi" di depan, ringkasan + tabel
  laporan asli tetap di bawahnya. `bangunDokumen()` memakainya untuk semua jenis XLSX/CSV/ZIP
  kecuali `rekap_gaji` (data karyawan) dan `riwayat` (memang tanpa ringkasan). PDF/PNG tetap
  ringkas. Deskripsi `ekspor_laporan` diperbarui supaya model menyebut apa adanya.
  `uji-ekspor-riwayat` 30 → **39 cek**; suite **34 berkas LULUS / 0 GAGAL**, build sukses, boot
  `/healthz` 200. Laporan: `artifacts/2026-12-14-ekspor-satu-berkas.md`. **Belum diuji di panel.**
- **Tiga bug dari uji manual HP (2026-12-14):** user menguji zip `21:55` / `b4b9448` di HP.
  (1) `[JADWAL] laporan-mingguan gagal — mintaModel is not defined`: `laporanMingguan()` di
  `src/jadwal.ts` memanggil fungsi yang tidak pernah ada (nama benar `panggilModel`), ada sejak
  commit awal; `jalankanJob()` kini menulis kunci harian **juga saat gagal** sehingga satu
  kegagalan = satu kabar (dulu 5 pesan 08:01–08:05). (2) **Gambar dashboard terkirim, teks
  model tidak**: gambar masuk antrean di `useAgentFinish` sebelum balasan selesai, teks sesudah;
  `catatPemakaian` sekarang tidak pernah melempar (angka `NaN` → `angkaAman()`, tulis DB
  `try/catch`; hook `useResponseFinish` fail-fast), hook di `agent.ts` dibungkus `try/catch`, dan
  `format-wa.ts` dapat aturan "SETIAP balasan wajib berisi kalimat". (3) **Ekspor terasa data
  hilang**: `rekap_periode` dulu tanpa daftar transaksi; sekarang `riwayatTransaksi()` +
  `tabelRiwayatPenuh()` menambah tabel "Seluruh Transaksi" ke setiap XLSX/CSV/ZIP (PDF/PNG tetap
  ringkas), jenis ekspor baru `riwayat`, `batas` naik 500 → 2000. Uji baru:
  `uji-jadwal-mingguan.mjs` (10), `uji-ekspor-riwayat.mjs` (30), `uji-pemakaian-aman.mjs` (9);
  `uji-jadwal.mjs` akhirnya didaftarkan ke suite. Suite **34 berkas LULUS / 0 GAGAL**, build
  sukses, boot nyata `/healthz` 200. Laporan: `artifacts/2026-12-14-bug-uji-manual-hp.md`.
  **Belum diuji di panel.** Ditunda: `Media upload failed on all hosts` (galat server WhatsApp)
  dan log backup `dilewati: belum_jatuh_tempo` (memang desainnya).
- **Admin di buku orang lain bisa punya buku sendiri (2026-12-13, ketigabelas):** nomor yang
  didaftarkan sebagai **admin** di buku orang lain ("Pertanian") sebelumnya **terkunci total** —
  bot menjawab "buku baru belum bisa saya buat dari sini". Sebabnya satu bendera dipakai untuk
  dua hak: `boleh_atur = !ada_usaha || peran === 'pemilik'`, dan `atur_usaha` hanya dipasang
  kalau `boleh_atur`. Perbaikan: bendera baru **`boleh_buat_buku`** di `AksesBuku`
  (`src/buku/akun.ts`) = `!ada_usaha || Boolean(pengguna)`; `agent.ts` memasang `atur_usaha`
  kalau `boleh_atur || boleh_buat_buku`; `aturUsahaTool` menggerbang **hanya cabang ubah-profil**
  dengan `peran === 'pemilik'`, sedangkan `baru: true` selalu boleh untuk nomor terdaftar
  (pembuatnya langsung jadi pemilik buku itu). Pesan galat menyebut jalan keluarnya; instruksi
  `blokBuku` punya cabang untuk admin. Admin tetap tidak bisa mengubah profil buku bersama dan
  tetap tidak dapat `tambah_pengguna`/`tutup_buku`. Uji baru
  `test/uji-buku-admin-sendiri.mjs` (**28 cek**), `e2e-buku.mjs` diperbaiki, suite penuh
  **0 gagal**, build sukses, boot nyata `/healthz` 200. Laporan:
  `artifacts/2026-12-13-admin-buku-sendiri.md`. **Belum diuji di panel.**
- **Klien terdaftar tetap hanya dapat chat biasa — identitas `@lid` (2026-12-13, keduabelas):**
  klien yang **sudah** didaftarkan lewat `tambah_pengguna` tetap tidak mendapat tool pembukuan
  karena WhatsApp kadang mengirim `remoteJid "<angka>@lid"` **tanpa** `key.senderPn`; identitas
  jatuh ke `@lid` sementara tabel `pengguna` menyimpan nomor telepon, sehingga `peranBuku()`
  tidak menemukan apa pun. Perbaikan: `jidDariAlamat()` di `src/memori.ts` (kebalikan
  `alamatKirim()`), `peranBuku()` = `cariPeran(jid) ?? peranBukuLewatAlamat(jid)` — cadangan
  dipasang di `peranBuku`, bukan `aksesBuku`, supaya `konteksPemilik`/`konteksKeuangan`/
  `konteksKelola` dan tool gaji ikut tertutup — dan `identitasPesan()` memulihkan nomor dari
  `alamat_kirim` bila `senderPn` kosong (urutan tetap: `senderPn` dulu, lid tak dikenal tidak
  ditebak, nomor biasa tidak tersentuh). Tool baru khusus nomor dev, **hanya membaca**:
  `diagnosa_akses(nomor)` dan `daftar_alamat_kirim(batas)`. Nomor yang benar-benar tidak
  terdaftar tetap ditolak. Uji baru `test/uji-identitas-lid.mjs` (**31 cek**, tanpa jaringan),
  suite penuh **0 gagal**, `npx vite build` sukses, boot nyata `/healthz` 200. Laporan:
  `artifacts/2026-12-13-klien-lid-tidak-terbaca.md`. **Belum diuji di panel.**
- **Pengingat masa aktif server dari Google Sheet (2026-12-13, kesebelas):** modul baru
  `src/masa-aktif/` (`pengaturan`, `status`, `sumber`, `logika`, `kelola`) membaca **satu baris**
  milik deployment ini dari tab Google Sheet (`project_id` == `MASA_AKTIF_ID`), menghitung sisa
  hari, lalu mengantrekan pengingat WhatsApp ke nomor klien. Titik bawaan
  **H-30/H-14/H-7/H-3/H-1/H-0**; sesudah lewat diulang tiap 3 hari sampai batas 30 hari dengan
  kalimat "kalau ternyata sudah diperpanjang, abaikan". Identitas pesan
  `[project_id · nama_agent]` supaya satu nomor bisa menerima beberapa bot. **Sumber kebenaran =
  sheet**; tanggal tidak bisa diubah lewat chat. Salinan terakhir disimpan di berkas
  `data/masa-aktif.json` (bukan tabel DB, supaya sidik backup tidak berubah) dan dipakai bila
  Google gagal; kegagalan sheet memberi tahu dev **sekali per hari**. Penerima:
  `MASA_AKTIF_PENERIMA`, kalau kosong `WA_IZIN_1`+`WA_IZIN_2`+`WA_DEV_NUMBER`; kolom `penerima`
  di sheet menimpa. Job dicek tiap menit, mengirim pada `MASA_AKTIF_JAM` (08:00 WIB) dengan kunci
  harian; `JADWAL_UJI=masa-aktif` + `jalan_job masa-aktif` memeriksa sekarang. Tool khusus nomor
  dev: `status_masa_aktif`, `cek_masa_aktif`. Flag `MASA_AKTIF_ENABLED` (default **false**).
  Uji baru `test/uji-masa-aktif.mjs` (**66 cek**, Google ditiru, tanpa jaringan), suite penuh
  **0 gagal**, build sukses, boot nyata `/healthz` 200. Laporan:
  `artifacts/2026-12-13-masa-aktif.md`. **Belum diuji di panel**, dan **spreadsheet pemilik masih
  private (HTTP 401)** sehingga harus dibagikan ke email service account sebagai Viewer.
- **Salinan pembukuan `.xlsx` ke WhatsApp pemilik (2026-12-13, kesepuluh):** pembukuan kini punya
  **dua** salinan terpisah — (a) cermin Google Sheets (sumber data saat pulih) dan (b) berkas
  `.xlsx` hasil **ekspor Drive** yang dikirim ke WhatsApp pemilik tiap `BACKUP_XLSX_HARI` hari
  (default **1** = sehari sekali, diubah dari 2 pada 2026-12-14). Pemulihan cukup: pemilik buka/impor `.xlsx` itu ke Google Sheets, lalu sinkron/pulihkan
  seperti biasa (tidak ada kode impor XLSX). `src/buku/sheets/xlsx.ts` + `eksporXlsx()`/`MIME_XLSX`
  di `google.ts`; job `sheets-xlsx` (tiap jam menit 0); `jalan_job sheets-xlsx` +
  `JADWAL_UJI=sheets-xlsx`. Satu ekspor per **spreadsheet** → satu berkas per pemilik (buku dalam
  satu sheet tidak mengirim berkas kembar). Gerbang jarak hari di penanda `xlsx_terakhir`
  (`data/sheets.json`), penanda ditulis hanya setelah masuk antrean; retensi `BACKUP_SIMPAN_XLSX`
  (8) hanya menyentuh `Pembukuan-*.xlsx`. **Tidak menulis apa pun ke Google.** Bukti:
  `test/uji-sheets-xlsx.mjs` (58 cek) + suite **2835 LULUS / 0 GAGAL**, build sukses, boot nyata
  `/healthz` 200. Laporan: `artifacts/2026-12-13-salinan-pembukuan-xlsx.md`. **Belum diuji di panel.**
- **Backup memori menggantikan `.abk` tiap jam (2026-12-13, kesembilan):** pembukuan sudah punya
  cermin Google Sheets, jadi paket `.abk` tiap jam cuma menduplikasi `pembukuan.db` + `flue.db` +
  seluruh arsip chat. Mode paket baru **`memori`** (`src/backup/memori.ts`) hanya berisi
  `data/agent.db` (salinan `VACUUM INTO`, lalu `DELETE FROM arsip` + `VACUUM` **pada salinan**) +
  `memori-ringkasan.txt` (teks biasa per nomor: fakta, pengingat, permintaan hapus, nama bot).
  Tanpa `pembukuan.db`/`flue.db`/`auth_state/` dan tanpa isi arsip chat. Jadwal jadi **2 job**:
  `backup-memori` (dicek tiap jam, membuat paket hanya kalau sudah lewat `BACKUP_MEMORI_HARI` hari
  — default 2 — sejak paket memori terakhir **dan** sidik berubah) + `rawat-backup`; `backup-kirim`
  tetap ada untuk mengantrekan paket yang belum terkirim. `backup-harian`/`-mingguan`/`-bulanan`
  keluar dari jadwal, masih bisa `jalan_job`. `pulihkan-boot.mjs` dapat **`pulihkanMemori()`** yang
  HANYA menukar `agent.db` (+`-wal`/`-shm`) ke `agent.sebelum-pulih-<stamp>.db` — `pembukuan.db`
  dan `flue.db` tidak disentuh. Env baru `BACKUP_MEMORI_HARI` (2) + `BACKUP_SIMPAN_MEMORI` (8).
  Bukti: `test/uji-backup-memori.mjs` (35 cek) + suite **2777 LULUS / 0 GAGAL**, build sukses,
  boot nyata `/healthz` 200 + log `[backup] memori tiap 2 hari ...`. Laporan:
  `artifacts/2026-12-13-backup-memori.md`. **Belum diuji di panel.**
- **UX konfirmasi chat + dashboard PNG + Excel jurnal (2026-12-13, keempat):** tiga keluhan pemilik
  sekaligus. (1) `src/agents/format-wa.ts` dapat blok **"Aturan konfirmasi"** (satu balasan = satu
  keputusan, jangan tanya ulang, "iya/ok/lanjut" = langsung jalankan, konfirmasi maks 5 baris,
  kabar gagal di baris pertama, inti wajib di 4 baris pertama karena WhatsApp memotong) dan
  `instruksi-buku.ts` dapat **`ATURAN TANYA ULANG`** (pakai satu-satunya akun kas bersaldo,
  tanggal default hari ini). Foto daftar karyawan kini diringkas (jumlah + total + maks 5 baris),
  bukan diulang seluruhnya. (2) `src/buku/ekspor/dashboard.ts`: `DataDashboard` diperluas
  (`kas_tunai`, `kas_bank`, `akun_kas`, `masuk_bruto`/`masuk_bersih`/`masuk_modal`, `piutang`,
  `hutang`, `log`); **saldo awal dipisah** dari "uang masuk hari ini" lewat `modalHarian()`
  (kartu + bar 7 hari), bagian baru **"Catatan hari ini"**, nominal log dihitung dari
  **perpindahan kas** (`SUM(CASE WHEN is_kas=1 THEN debit-kredit)`) bukan `SUM(debit)` yang
  membuat penjualan ber-HPP tampil dobel, akun bersaldo nol tidak dicetak, hari kosong diberi
  keterangan "tidak ada transaksi", catatan kartu memakai `rupiahRingkas()`. (3) `laporan.ts`
  dapat field **`nilai`** per jurnal (kas, bukan SUM debit) + `rincianJurnal()`; `dokumen.ts`
  dapat `dokumenRincianJurnal()` dan `dokumenDaftarJurnal()` 8 kolom dengan **kolom Status hanya
  dipasang bila ada pembalikan/koreksi**, akun lawan diringkas jadi 2 nama + "+N", baris diurut
  tanggal naik; ekspor `daftar_jurnal` menambah sheet **Rincian**; `xlsx.ts` menghapus kolom
  "Tampilan" yang menduplikasi angka ber-`numFmt`. Batas `daftarJurnal` untuk ekspor 50 -> 500
  (tool chat tetap 30). Skema DB tidak berubah, tanpa dependency baru. Bukti: suite
  **2719 LULUS / 0 GAGAL / 7 DILEWATI**, `npx vite build` sukses, boot nyata `/healthz` 200,
  demo `demo2-dashboard.png` + `Daftar-Jurnal_2026-12.xlsx` diperiksa langsung. Laporan:
  `artifacts/2026-12-13-ux-konfirmasi-dashboard-excel.md`. **Belum diuji di panel / chat nyata.**
- **Buku kedua tidak lagi menghapus buku pertama dari Google Sheets (2026-12-13, ketiga):**
  pemilik membuat buku kedua, lalu isi buku pertama "hilang" dari sheet (SQLite tetap utuh).
  Sebabnya `BUKU_SHEETS_ID` memaksa SEMUA buku menulis ke satu spreadsheet, sedangkan
  `tulisTab()` mengosongkan seluruh tab — jadi buku kedua menimpa `_data` buku pertama.
  `BUKU_SHEETS_FOLDER_ID` tidak bisa dipakai (service account tanpa kuota Drive). Perbaikan:
  **tab per buku** memakai id buku — `_data#1`, `Buku#1`, `Rekap#1`, `Status#1` — plus tab
  `Daftar` (peta id -> nama/pemilik, sekaligus daftar buku yang dipulihkan saat boot). Tab lama
  tanpa akhiran **dipindahnamakan otomatis**, tetapi hanya kalau isinya memang milik buku yang
  sedang disinkronkan; tab milik buku lain dibiarkan utuh (pagar `pemilikTabLama`). Pemulihan
  menerima satu atau beberapa buku dan membangun satu database staging; buku yang sheetnya tidak
  lengkap dilewati tanpa menggagalkan buku lain. Modul baru `src/buku/sheets/tab.ts`,
  `daftar.ts`, `data-tab.ts`. `uji-sheets.mjs` **131 cek**, `uji-auto-pulih.mjs` **41 cek**, suite
  penuh **SEMUA UJI PEMBUKUAN LULUS**, build sukses, boot nyata `/healthz` 200.
  Laporan: `artifacts/2026-12-13-tab-per-buku.md`. **Belum diuji dengan Google sungguhan / di
  panel.** Tindakan panel: upload zip baru, restart, lalu `sinkron_sheets` sekali.
- **Pemulihan sheet yang macet total diperbaiki (2026-12-13, lanjutan):** setelah perbaikan cermin
  di bawah, ternyata **tetap tidak bisa pulih** di panel. Sebabnya lingkaran mati: sheet berisi
  baris yatim → pemulihan ditolak; sinkron tidak bisa membersihkan sheet karena sinkron butuh
  daftar buku dari database, dan database kosong. Log panel 2026-12-13 membuktikannya (dua boot,
  pesan identik, nol baris `tersinkron`). Perbaikan di `src/buku/sheets/pulihkan.ts`:
  `buangAnakYatim()` membuang baris anak yang induknya tidak ada di sheet **sebelum** disisip,
  mencatatnya, dan melaporkannya (tool + log boot), bukan membatalkan seluruh pemulihan. Pagar
  diganti dengan hitungan yang tetap mengikat: jumlah baris `_data` sebelum dibersihkan harus
  sama dengan `jumlah_baris_data` di `Status`, dan jumlah `jurnal` harus sama dengan
  `jumlah_jurnal`. Baris sah yang hilang **tetap ditolak**. Uji bagian 15 `uji-sheets.mjs`
  diperluas (+6 cek, 109 total). Suite **2665 LULUS / 0 GAGAL**, build sukses, boot nyata
  `/healthz` 200. Laporan: `artifacts/2026-12-13-cermin-jurnal-baris-buku-lain.md`.
  **Belum diuji di panel.**
- **"Melanggar relasi antar tabel" saat pulih dari Sheets diperbaiki (2026-12-13):** pemulihan
  otomatis ditolak dengan `16 baris melanggar relasi`, padahal pemilik tidak menyentuh apa pun.
  Akar masalah bukan di spreadsheet, tapi di **cermin**: `jurnal_baris` tidak punya kolom
  `usaha_id` dan dulu tidak terdaftar sebagai tabel anak, jadi ia jatuh ke cabang "semua baris"
  dan **seluruh baris jurnal dari semua buku** ikut tertulis ke sheet satu buku. Saat sheet itu
  dipulihkan, `PRAGMA foreign_key_check` menemukan induknya tidak ada → ditolak. Ini juga sebabnya
  angka "16 baris" muncul di panel: buku lain punya 16 baris jurnal. Perbaikan di
  `src/buku/sheets/sinkron.ts`: `jurnal_baris` masuk `LEWAT_INDUK`, dan tabel yang tidak punya
  `usaha_id` maupun induk penyaring kini **dilewati dengan peringatan** (daftar putih
  `TABEL_GLOBAL` hanya `kunci_job`), bukan lagi menulis semua baris. Pesan galat di
  `pulihkan.ts` kini menyebut tabel dan induknya, bukan hanya jumlah baris. Uji baru 11 cek di
  `test/uji-sheets.mjs` (bagian 14). Suite **2657 LULUS / 0 GAGAL**, build sukses.
  Laporan: `artifacts/2026-12-13-cermin-jurnal-baris-buku-lain.md`.
  **Tindakan di panel:** sinkron ulang dulu (`sinkron_sheets`) supaya sheet ditulis ulang dari
  database yang benar, baru pemulihan akan lolos. **Belum diuji di panel.**
- **Dashboard "Belum ada pengeluaran bulan ini" diperbaiki (2026-12-12, kesembilan):** gambar
  dashboard menampilkan "Belum ada pengeluaran bulan ini" padahal 5 transaksi kategori Pembelian
  (Persediaan 1301, tipe **aset**) total Rp2.977.000 sudah tercatat; kartu kas malah minus.
  Akar masalah: blok pengeluaran mengambil `labaRugi().beban_akun` yang hanya memuat tipe
  beban/hpp, jadi pembelian persediaan tidak pernah muncul. Jendela waktunya sudah benar, yang
  salah sumber datanya. Fungsi baru `pengeluaranPeriode()` di `src/buku/laporan.ts` memakai
  **akun lawan kas** yang uangnya benar-benar keluar; dipakai `dashboard.ts` dan juga
  `rekapPeriode()` (baris "Pengeluaran terbesar" punya bug yang sama). Uji baru di
  `test/uji-dashboard.mjs` (+8 cek), suite **2646 LULUS / 0 GAGAL**, build sukses.
  Laporan: `artifacts/2026-12-12-dashboard-pengeluaran-persediaan.md`. **Belum diuji di panel.**
- **Berkas ekspor tidak sampai diperbaiki (2026-12-12, kedelapan):** keluhan panel "teks
  'sedang dikirim sebagai XLSX/PNG' masuk, berkasnya tidak". Log panel menunjukkan
  `[kirim] gagal kirim teks, dicoba lagi nanti: bad-request data=400` berulang dengan jeda
  15s→30s→60s→120s (jeda percobaan ulang, bukan kiriman baru). Sebabnya **dua alamat untuk orang
  yang sama**: `identitasPesan()` mengubah `@lid` menjadi nomor telepon (benar, supaya memori/
  izin/pembukuan tidak terpecah), tetapi dulu teks dikirim ke alamat balas `@lid` (diterima) dan
  berkas ke nomor `@s.whatsapp.net` (ditolak `bad-request`). Perbaikan: tabel `alamat_kirim` di
  `src/memori.ts` + `simpanAlamatKirim()`/`alamatKirim()`; pengirim channel diekstrak jadi
  `buatPengirimTeks(sock)` dan `buatPengirimBerkas(sock)` yang sama-sama memakai alamat itu; satu
  baris log `[kirim] alamat dialihkan ... (@lid)`. **Identitas di DB tetap nomor telepon** — tidak
  ada migrasi. Uji baru `uji-alamat-kirim.mjs` (9) + `uji-kirim-alamat-e2e.mjs` (11, socket tiruan
  yang menolak semua alamat selain `@lid`). Suite **2634 LULUS / 0 GAGAL**, build sukses, boot
  nyata `/healthz` 200. Laporan: `artifacts/2026-12-12-alamat-kirim-berkas.md`.
  **Belum diuji di panel dengan chat nyata.**
- **Boot mati diam-diam diperbaiki (2026-12-12, ketujuh):** setelah auto-pulih Sheets berhasil di
  panel, server langsung "marked as offline" tanpa pesan. Diagnosis
  (`artifacts/2026-12-12-boot-mati-diam-diam.md`): penukaran DB **bukan** penyebab (direproduksi
  lokal, `/healthz` 200). Penyebabnya `catat-log.mjs` memasang handler
  `uncaughtException`/`unhandledRejection` yang hanya mencatat, sehingga galat pada
  `await import('./dist/server.mjs')` di top-level `boot.mjs` membuat proses **keluar kode 0
  tanpa pesan**. Perbaikan: `boot.mjs` membungkus impor server dengan try/catch (cetak galat +
  `exit(1)`) dan mencetak `[boot] memuat dist/server.mjs...`; `catat-log.mjs` meneruskan satu
  baris `[fatal] ...` ke stderr asli dan menulis `=== proses berhenti (kode N) ===`. Uji baru
  `test/uji-boot-galat.mjs` (13 cek), suite **2615 LULUS / 0 GAGAL**. **Penyebab asli kegagalan
  muat server di image panel belum diketahui** — jalur pelaporannya yang diperbaiki.
- **Auto-pulih Sheets saat boot (2026-12-12, keenam):** menutup lubang yang ditemukan setelah
  redeploy: kalau `data/pembukuan.db` kosong (`usaha` = 0), semua tool Sheets tidak terpasang
  (gerbangnya di tabel `pengguna`), jadi `pulihkan_dari_sheets` tidak bisa dipakai justru saat
  paling dibutuhkan. Modul baru `src/buku/sheets/auto-pulih.ts` dipanggil `boot.mjs` **sebelum**
  `pulihkan-boot.mjs`, hanya kalau `BUKU_SHEETS_AUTO_PULIH=true`. **Sumber spreadsheet:**
  `data/sheets.json`; kalau berkas itu tidak ada (panel benar-benar fresh / reinstall),
  jatuh ke `BUKU_SHEETS_ID` di `.env` dan penanda ditulis ulang setelah staging terverifikasi —
  jadi reinstall tidak butuh `.abk` maupun salin berkas manual. Ia membangun database dari tab
  `_data`, memverifikasi sidik `Status` lewat `sidikDariDb()`, lalu menyerahkan penukaran ke
  `pulihkan-boot.mjs` (DB lama jadi `pembukuan.sebelum-pulih-<stamp>.db`). Pagar: hanya
  `usaha` = 0; `data/ctl/jangan-pulih.json` (ditulis `reset-boot.mjs` saat reset_data) menghentikan;
  multi-buku **ditolak**; hanya `WA_DEV_NUMBER` dan `pemilik_jid` di sheet harus nomor itu; `Status`
  tanpa `sidik` ditolak. Blok `blokBukuBelumAda()` kini menyebut kemungkinan data server kosong dan
  jalur pulih, bukan hanya menawarkan buku baru. Uji baru `test/uji-auto-pulih.mjs` (**41 cek**),
  suite **2602 LULUS / 0 GAGAL**, build sukses, boot nyata `/healthz` 200. Laporan:
  `artifacts/2026-12-12-auto-pulih-sheets.md`. **Belum diuji dengan Google sungguhan / di panel.**
- **Cermin Google Sheets (2026-12-12):** keluhan "lupa data taruh di mana, salah dikit
  mundur ke data lama" dijawab dengan cermin otomatis ke Google Sheets. **SQLite tetap buku
  asli**; Sheets hanya salinan yang dibuka-baca dan bisa dimuat balik kalau server hilang.
  Modul baru `src/buku/sheets/` (google, sinkron, penanda, pulihkan, jadwal) + `src/tools/sheets.ts`
  (4 tool pemilik: `status_sheets`, `sinkron_sheets`, `pratinjau_pulih_sheets`,
  `pulihkan_dari_sheets`) + cabang pemulihan di `pulihkan-boot.mjs`. Tab: `_data` (mentah,
  untuk pulih), `Buku` (jurnal terbaca), `Rekap` (bulanan + saldo), `Status` (ditulis paling
  akhir). Env baru `BUKU_SHEETS` (default false), `GOOGLE_SA_JSON`, `BUKU_SHEETS_MENIT` (15),
  `BUKU_SHEETS_BAGIKAN`, `BUKU_SHEETS_ID`, `BUKU_SHEETS_FOLDER_ID`. Tanpa dependency baru:
  JWT RS256 lewat `node:crypto` + `fetch`. Dua bug nyata ditemukan uji: (1) penanda sinkron
  tidak boleh di tabel `pengaturan` karena ikut sidik — dipindah ke berkas `data/sheets.json`;
  (2) `buatPaket` bisa menimpa paket dalam detik yang sama — diperbaiki `jalurUnik()` + pola
  nama menerima akhiran `-2`. **Temuan lapangan:** `sinkron sheets` gagal 403 karena service
  account tidak punya kuota Drive (bukan soal izin; membagikan folder tidak menambah kuota).
  Perbaikan: `BUKU_SHEETS_ID` (pemilik membuat spreadsheet, bot mengisi, tidak pernah membuat
  baru), `BUKU_SHEETS_FOLDER_ID` sebagai alternatif, kode galat `kuota_penuh` /
  `folder_tidak_siap`, dan `status_sheets` menampilkan tujuan spreadsheet. Panduan
  pemilik: `docs/GOOGLE-SHEETS.md`. Bukti: suite **2558 LULUS / 0 GAGAL / 7 DILEWATI**,
  `uji-sheets.mjs` 90 cek, build sukses, boot nyata `/healthz` 200. Laporan:
  `artifacts/2026-12-12-sheets.md`. **Belum diuji dengan Google sungguhan, belum di panel.**
- **Kirim berkas & backup diperbaiki (2026-12-12):** keluhan "data berubah, autobackup jalan, tapi
  tidak ada berkas yang sampai" ternyata **tiga masalah terpisah**. (1) `src/kirim/antrean.ts` dulu
  hanya mencatat jeda setelah kirim sukses, jadi 5 percobaan habis dalam ~1,5 detik lalu berkasnya
  dibuang; sekarang ada `tungguUlang` + jeda tumbuh 15s→5m (batas percobaan tetap 5). (2) Kegagalan
  permanen kini dicatat ke tabel `galat` untuk **teks maupun berkas**, dan pemberitahuan ke dev
  **tidak** boleh memicu pemberitahuan baru (dulu antrean berputar tanpa henti). (3)
  `jamKirimBackup()` dulu `jam % 24 === 0` sehingga paket hanya terkirim pukul 00:00; sekarang
  `jatuhTempoKirim()` menghitung "sudah lewat N jam sejak kiriman sukses terakhir". Bonus: log boot
  `paket tiap 1 jam (01:00)` diganti `paket dicek tiap jam`; `pesan(error)` kini menyertakan
  `data`/`kode`/`status` dari Boom sehingga `bad-request` punya sebab. **Jeda per tujuan dihapus
  total (2026-12-12, lanjutan)**: bawaan `KIRIM_JEDA_MS` = 0; Baileys sudah punya jeda alaminya
  sendiri, dan pagar global 1/dt & 30/menit tetap berlaku. `KIRIM_JEDA_MS` masih dibaca sebagai
  jalan darurat (mis. 2000). Berkas yang gagal permanen kini juga memberi tahu **user** (satu
  kalimat "silakan minta ulang"), bukan hanya dev; kiriman berkas yang berhasil menulis satu baris
  log `[kirim] berkas terkirim: <nama>`. Bukti: suite **2561 LULUS / 0 GAGAL / 7 DILEWATI**,
  `uji-antrean-jeda.mjs` (11) menggantikan `uji-antrean-adaptif.mjs`, `uji-ekspor.mjs` menambah
  4 cek kabar ke user, `npx vite build` sukses. Laporan:
  `artifacts/2026-12-12-hapus-jeda-kirim.md`. Paket upload:
  `artifacts/pterodactyl-upload-2026-12-12.zip` (868,5 KB, 92 entry). **Belum diuji di panel.**
  Catatan penting: `bad-request` adalah galat mentah server WhatsApp, bukan kode kita — penyebabnya
  `auth_state/` tidak sehat; perbaikannya pairing ulang di panel (hapus `auth_state/`, jangan
  di-zip/dipulihkan).

- **Backup dipermudah (2026-12-11 keempat):** keluhan "buat backup data aja ribet" dijawab dengan
  merapikan lapisan yang dilihat user, **tanpa** membongkar mesin yang sudah terbukti. `backup_paket`
  kini **satu perintah tanpa pilihan mode** (selalu ringkas, langsung masuk antrean kirim WA kalau
  `BACKUP_PASSPHRASE` diisi; tanpa passphrase paket tetap dibuat di server tapi tidak dikirim, dengan
  alasan jelas). Instruksi model dirapikan: "jangan tanya mode", dan kalau dev baru mengirim `.abk`
  lalu minta dipulihkan, model merangkai `rencana_pulihkan` + `terapkan_pulihkan` **sendiri tanpa
  meminta dev mengetik kode**. `impor-abk.ts` menyuruh kirim berkas apa adanya dan menyebut alasan
  keamanan; aturan nama TIDAK dilonggarkan (pagar keamanan). Env `BACKUP_JAM` diterima sebagai alias
  `BACKUP_JAM_PAKET`; default tetap tiap jam dicek + saring "hanya jika berubah". Mesin paket,
  enkripsi BKP1, verifikasi sha256+quick_check, sidik, `pulihkan.ts`, `pulihkan-boot.mjs`,
  `impor-folder.ts`, retensi, dan anti-kirim-ulang **tidak diubah**. Skema DB tidak berubah, tanpa
  dependency baru. Bukti: 10 uji `uji-backup*.mjs` LULUS, suite **2392 LULUS / 0 GAGAL / 37
  DILEWATI** (exit 0), `npx vite build` sukses, boot nyata `/healthz` **200**. Laporan:
  `artifacts/2026-12-11-backup-lebih-simple.md`. **Belum diuji di panel / chat nyata.**
- **Kategori pertanian/peternakan dikenali (2026-12-11 ketiga):** pertanyaan user "kelas pertanian
  ga bakal ribet?" dijawab dengan **alias**, bukan kategori baru. `src/buku/akun.ts`: Penjualan
  bertambah `panen`/`gabah`/`hasil kebun`, Pembelian bertambah `pupuk`/`bibit`/`benih`/`pakan`/
  `pestisida`/`obat hama`/`saprodi`/`ayam`/`sapi`/`lele` dll. Sebelum perubahan, uji nyata
  `cariKategori` menunjukkan "beli pupuk", "pakan ternak", "beli ayam", "panen padi" **tidak
  dikenali** (bot akan bolak-balik tanya kategori). `barisKategori` sekarang **menggabung alias
  bawaan saat dibaca**, jadi buku lama tetap mengenali kata baru tanpa migrasi skema dan alias
  tambahan pemilik tidak hilang. **Jumlah kategori tetap 23**, akun standar sama; tidak ada
  kategori per jenis usaha. Bukti: uji baru `test/uji-kategori-usaha.mjs` (40 cek), suite
  **2393 LULUS / 0 GAGAL / 7 DILEWATI** (baseline 2353), `npx vite build` sukses, boot nyata
  `/healthz` 200. Laporan: `artifacts/2026-12-11-kategori-pertanian.md`. **Belum diuji di panel
  atau lewat chat WhatsApp nyata.**

- **Console rapi: log WhatsApp disaring (2026-12-11 kedua):** keluhan user "console gaseberantakan,
  error lebih jelas terlihat" dijawab dengan modul baru `src/channels/log-wa.ts` yang dipasang
  lewat opsi resmi `logger` di `makeWASocket`. Kebisingan normal Baileys (`Failed to decrypt`,
  `No matching sessions`, `Over 2000 messages into the future`, `retry receipt`, pergantian sesi)
  tidak lagi dicetak JSON mentah satu per satu; hanya dihitung lalu diringkas satu baris tiap 5
  menit dengan kalimat manusia ("... wajar. Ini bukan kegagalan bot"). Galat yang benar-benar baru
  tetap muncul satu baris tanpa `pid`/`hostname`. Env **`WA_LOG_LEVEL`** (default `warn`;
  `silent`/`error`/`warn`/`info`/`debug`). Tanpa dependency baru, skema DB tidak berubah, isi pesan
  bot tidak berubah. Uji baru `test/uji-log-wa.mjs` (20 cek). Bukti: suite **2353 LULUS / 0 GAGAL /
  7 DILEWATI** (baseline 2333), `npx vite build` sukses, boot nyata `/healthz` 200 + log boot rapi.
  Laporan: `artifacts/2026-12-11-log-wa-dan-format-chat.md`. **Belum diuji di panel.**

- **Feel pencatatan + format chat WhatsApp (2026-12-11):** keluhan user dari screenshot ("kenapa
  ada 50rb lagi di pesan terakhir?") dijawab dengan tiga hal yang **hanya menyentuh teks
  instruksi** (skema DB tidak berubah, tidak ada dependency baru): (1) modul baru
  `src/agents/format-wa.ts` berisi satu sumber aturan bentuk balasan WhatsApp (tebal satu bintang,
  larangan dua bintang/pagar/tabel, maks 5 poin, satu ide per baris, nominal disebut sekali) yang
  sekarang dipakai blok pembukuan **dan** percakapan umum lewat `agent.ts` (percakapan pembukuan
  tidak dihitung dua kali, hemat token); (2) `ATURAN_UMUM` bertambah **JANGAN MENEBAK MODAL DARI
  TRANSAKSI LAIN** — HPP hanya boleh diisi kalau user menyebutkannya di pesan itu, usulan angka
  dari pembelian sebelumnya wajib disebut sumbernya dan menunggu jawaban, kalau tidak dibenarkan
  dicatat `hpp: 0`; (3) **URUTAN PENCATATAN** — beberapa transaksi dicatat sesuai urutan user
  (beli dulu, baru jual), peringatan stok minus tidak memakai emoji dan tidak dibuka dengan kata
  "sistem". `ATURAN_BALASAN` disusun ulang dari `ATURAN_FORMAT_WA` supaya tidak ada dua versi
  aturan. Bukti: suite **2333 LULUS / 0 GAGAL / 7 DILEWATI** (baseline 2326; +7 cek), `npx vite
  build` sukses, boot nyata `/healthz` 200 + `[fitur] ... BUKU=nyala`. Uji rapuh tanggal
  `uji-sesuaikan-saldo.mjs` ikut diperbaiki (gagal setiap tanggal 1–10 **sebelum** sesi ini —
  dibuktikan dengan `git stash`; sekarang 34/0). Laporan:
  `artifacts/2026-12-11-feel-pencatatan-format-wa.md`. **Belum diuji di panel.** Paragraf kembar
  di screenshot **belum dijelaskan** (butuh log).

- **Sidik di manifest + `cocokkan_paket` + kirim dijarangkan (2026-12-10 ketiga):** `buatPaket`
  menyimpan `manifest.sidik_data` (hash isi tabel data usaha, dihitung dari **folder salinan DB**
  di dalam paket — bukan dari DB live, bukan dari isi ZIP). Paket lama tanpa field ini tetap sah
  ("tanpa sidik"); `verifikasiPaket` tidak menghitung ulang. Modul baru `src/backup/cocokkan.ts` +
  tool admin **`cocokkan_paket`** (baca saja, ekstrak DB ke temp, bandingkan COUNT + `max(id)`/
  `max(tanggal)` per `TABEL_SIDIK` vs `jalurDb()` live, temp dihapus di `finally`). `kirimBerkala()`
  dapat gerbang **`BACKUP_KIRIM_JAM`** (default 24 = sekali sehari; paket tetap dibuat tiap
  `BACKUP_JAM_PAKET`) dan melewati paket yang `sidik_data`-nya sama dengan kiriman sukses terakhir
  (`data/backup/.terkirim-sidik.json`, ditulis atomik, HANYA setelah `sendMessage` sukses). Caption
  kiriman dapat satu baris label ("isi paket sama dengan data usaha di server saat ini" / "paket
  lebih lama dari server" / "paket lama tanpa sidik; umur N jam"). Bukti: suite **2326 LULUS /
  0 GAGAL / 7 DILEWATI** (cek baru +44; total turun dari 2330 karena `uji-backup-jadwal` versi lama
  66 cek sudah jadi 62), `npx vite build` sukses, boot nyata `/healthz` 200 + `kirim tiap 24 jam` +
  `backup-kirim dilewati: bukan_jadwal_kirim`, zip `pterodactyl-upload-2026-12-10.zip` (847 KB,
  90 entry). Skema DB, `TABEL_SIDIK`, format `.abk` tidak berubah. Laporan:
  `artifacts/2026-12-10-cocokkan-paket.md`. **Belum diuji di panel.**
- **Backup dua jalur: otomatis tiap jam + manual (2026-12-10):** `konfigurasiJobBackup()` kini
  **3 job** berurutan — `backup-harian` (`setiapJam = jamPaketBackup()`, cek tiap jam),
  `rawat-backup` (04:00), `backup-kirim` (tiap 1 jam, **paling akhir** supaya paket yang lahir
  tick itu langsung terpilih). `backup-mingguan`/`backup-bulanan` tidak lagi dijadwalkan (mode
  `lengkap` tak pernah dikirim, hanya menumpuk disk) tapi masih bisa lewat `jalan_job` karena
  `JOB_MANUAL` + `cariJob()`. Default baru `jamPaketBackup()` **1** (24 tidak lagi sah, jatuh ke
  1), `simpanRingkasBackup()` **24**, `rawatPaket()` ikut 24. `rawatPaket({ janganHapus })` +
  `paketBelumTerkirim()`: paket `antre`/`gagal` tidak dihapus retensi; kalau tabel tak terbaca,
  job tetap jalan + satu `console.warn`. `daftar_backup` dapat `ringkas`
  (`terakhir_dibuat`, `umur_jam`, `jumlah_ringkas`, `belum_terkirim`, `jadwal`,
  `retensi_ringkas`); bentuk lama tidak berubah. Uji baru `test/uji-backup-alur-jam.mjs`
  (3 jam berurutan + kirim di tick yang sama + retensi + `ringkas`). Bukti: suite
  **2330 LULUS / 0 GAGAL / 7 DILEWATI** (baseline 2261), `npx vite build` sukses, boot nyata
  mencetak `[backup] paket tiap 1 jam (01:00), simpan 24, kirim tiap 1 jam`. Skema DB tidak
  berubah. Laporan: `artifacts/2026-12-10-backup-dua-jalur.md`. **Belum diuji di panel.**
- **Sidik backup buta terhadap UPDATE — diperbaiki (2026-12-09/10):** `src/backup/sidik.ts` dulu
  menghitung sidik sebagai `COUNT(*)` + `MAX(id)` per tabel, jadi `UPDATE` (absensi ulang, faktur
  lunas, `ubah_karyawan`, tutup periode, `ingat`, ubah setelan) **tidak pernah mengubah sidik** dan
  hari itu dilewati sebagai `tidak_ada_perubahan` sampai `BACKUP_PAKSA_JAM` habis. Sekarang yang
  di-hash **isi baris** (`SELECT * ORDER BY rowid`, `JSON` per baris, `sha256` per tabel lalu
  gabungan), bertahap 50.000 baris, aman `BigInt`, tabel kosong tetap ikut. Format berkas naik ke
  **`v: 2`**; sidik lama tanpa `v` dianggap tidak ada sehingga dibuat satu paket baru sesudah
  upgrade. `TABEL_SIDIK` **tidak diubah**. Bukti: `test/uji-backup-sidik.mjs` **60 cek**, suite
  penuh **2261 LULUS / 0 GAGAL / 7 DILEWATI**, dan perbaikan terbukti pada `pembukuan.db`+`agent.db`
  asli yang diekstrak dari `backup-ringkas-20261209-172207.abk`. Laporan:
  `artifacts/2026-12-09-backup-tidak-jalan.md`.
  **Penyebab paket berhenti di panel 2026-12-09 15:00–20:39 BELUM dipastikan** — log panel
  `logs/app-2026-12-09.log` belum diterima. Bukti dari dua paket asli: isinya identik (hanya 1 byte
  *schema cookie* berbeda karena `VACUUM INTO`), kunci `job` `backup-harian` berhenti di slot
  `T15`, `outbox`/`backup_terkirim`/`kirim` berhenti 08:00:43Z (= 15:00:43 WIB), padahal
  `rawat-db`/`rawat-sampah`/`galat-harian` tetap tercatat 2026-12-09 (penjadwal hidup di awal
  hari). Paket 16:00 dan 17:22 **tidak** meninggalkan kunci `job` maupun baris `outbox`, jadi tidak
  lahir dari jalur `jalankanJobBackup` pada instance yang menulis `agent.db` itu. **Belum diuji di
  panel.**

- **Paket hemat token "B. Aman" (2026-12-09):** (a) **pengukuran** — tabel `pemakaian` di
  `data/agent.db` + `catatPemakaian()`/`ringkasPemakaian()` di `src/memori.ts`, dicatat dari
  `useResponseFinish` di `src/agents/agent.ts`, dibaca lewat tool dev **`pemakaian_token`**
  (`src/tools/devtools.ts`); (b) **urutan prompt** — "Waktu sekarang" dipindah ke paling akhir
  supaya prefix prompt stabil untuk cache; (c) **kompaksi lewat env** — `opsiModel()` di
  `src/provider.ts` membaca `CUSTOM_KOMPAKSI_RESERVE`/`_SIMPAN`/`_MODEL`, kosong = perilaku lama
  persis; (d) **ramping deskripsi tool** — hanya membuang kalimat yang sudah ada di blok
  instruksi, total −639 char (~183 token), `atur_usaha` dikembalikan utuh karena kalimatnya tidak
  tercakup aturan lain; (e) **batas hasil tool** — `src/tools/ringkas.ts` (`potongDaftar`) dipakai
  di `buku_besar` (batas 30, sama dengan `MAKS_BARIS_TEKS`), salinan output saja, penanda
  `baris_dipotong` + `catatan_baris` (sengaja bukan `dipotong`/`jumlah_total` yang sudah dipakai
  tool lain). Ukuran terukur: user biasa ~4.559 token/turn, pemilik pembukuan+gaji ~22.534
  token/turn (64 tool — skema tool lebih besar dari seluruh instruksi). Bukti: `test/uji-pemakaian.mjs`
  (17), `test/e2e-pemakaian.mjs` (14), `test/uji-ringkas.mjs` (22), `test/ukur-token.mjs` (alat
  ukur), suite penuh **2241 LULUS / 0 GAGAL / 7 DILEWATI** (`artifacts/suite-token.log`), uji model
  sungguhan HPP + batch LULUS. **Belum diuji di panel; efek cache belum diukur di provider nyata.**
- **Nama panggilan bot / nametag (2026-12-09):** user boleh menamai bot sesuka hati, dan model
  **wajib ingat namanya sendiri** di semua percakapan. Nama bersifat **global** (satu untuk semua
  nomor yang diizinkan lewat `WA_IZIN_*`/`WA_DEV_NUMBER`), bukan per nomor. Nama bawaan **"Fili"**.
  Penyimpanan: tabel baru `pengaturan (kunci, nilai, diperbarui)` di `data/agent.db`
  (`CREATE TABLE IF NOT EXISTS`, skema pembukuan/gaji tidak tersentuh). Kode: `bacaNamaAgent()`,
  `simpanNamaAgent()`, `blokNama()` di `src/memori.ts`; tool **`beri_nama`** di
  `src/tools/memori.ts`; `useInstruction(blokNama(user))` di `src/agents/agent.ts` ditempel
  **selalu** (termasuk percakapan internal pengingat/rekap) supaya nama tidak pernah lupa.
  Sanitasi: karakter kontrol/tak terlihat dibuang, spasi dirapikan, dipotong 24 karakter, nama
  kosong ditolak dan nama lama tetap dipakai. Blok instruksi menegaskan nama hanya panggilan,
  tidak mengubah aturan, dan tidak untuk mengaku sebagai pihak lain. `Agent.agentName` **tidak
  disentuh**. Bukti: `test/uji-nametag.mjs` (27 cek), `test/e2e-nametag.mjs` (11 cek, model stub,
  tanpa biaya token), suite penuh **2189 LULUS / 0 GAGAL / 7 dilewati** (`artifacts/suite-nametag.log`).
  **Belum diuji lewat WhatsApp sungguhan.**
- **Pintu izin chat + autobackup hanya kalau berubah (2026-12-08):** `src/izin.ts` (baru) membaca
  `WA_IZIN_1`/`WA_IZIN_2`/`WA_DEV_NUMBER`, menormalkan nomor (08.. / 8.. / +62 / JID penuh), lalu
  `bolehChat()`. Di `teruskan()` (`src/channels/whatsapp.ts`) cek izin berjalan setelah
  `identitasPesan()` dan **sebelum** unduh media, arsip, dan model: nomor di luar daftar tidak
  memanggil model, tidak mengarsipkan, tidak `readMessages`, dan hanya dapat satu balasan penolakan
  per nomor per 24 jam lewat antrean kirim. Daftar kosong = perilaku lama (semua boleh).
  `logFitur()` menambah `IZIN=<jumlah>` + peringatan kalau 0 nomor. `src/backup/sidik.ts` (baru)
  menghitung hash isi tabel data usaha saja (versi pertama memakai `COUNT(*)`+`MAX(id)`; **diganti
  hash isi baris pada 2026-12-09**, lihat butir teratas), tanpa `flue.db`, `arsip`/`outbox`/
  `job`/`kirim`, `kunci_job`/`nomor_urut`/`verifikasi_kode`, disimpan di `data/backup/.sidik.json`
  (tulis atomik, ikut `opsi.dirTujuan`). Job `backup-harian` ringkas melewati pembuatan paket,
  retensi, dan kabar kalau sidik sama dan umur < `BACKUP_PAKSA_JAM`; sidik baru ditulis hanya
  setelah paket terverifikasi. Env baru: `BACKUP_HANYA_JIKA_BERUBAH` (default true),
  `BACKUP_PAKSA_JAM` (default 24, batas 1..168). Bukti: `test/uji-izin-chat.mjs` (39 cek),
  `test/uji-backup-sidik.mjs` (40 cek), suite penuh **2151 LULUS / 0 GAGAL / 7 dilewati**.
  **Belum diuji di panel Pterodactyl.**
- **Saldo minus + gaya bicara (Tahap 1 & 2 dari `pembahasan1.md` 17.1, 2026-12-08):**
  (a) `catatanSaldoMinus()` di `src/buku/format.ts` dipasang ke `saldoKas`, `rekapHarian`,
  `rekapPeriode`, plus label pendek "Kas minus - cek saldo awal" di kartu dashboard;
  (b) field `saran` di `catat_transaksi`/`catat_penjualan` yang muncul **sekali** selama belum ada
  jurnal `kunci_unik='saldo_awal'`; (c) tool baru **`sesuaikan_saldo`** (khusus pemilik) di
  `src/buku/administrasi.ts` + `src/tools/buku-admin.ts` — satu jurnal `umum` bertanggal hari ini,
  arah baris mengikuti `sebab` (modal/pendapatan → kas bertambah, beban/prive → kas berkurang),
  kombinasi arah-sebab yang tidak masuk akal ditolak, laporan bulan lama tidak berubah;
  (d) temuan `saldo_negatif` di `periksa_buku` kini membawa `saran`; (e) pagar penerima
  `jadwalkan_laporan` (karyawan ditolak kecuali `rekap_harian`); (f) 5 baris instruksi R3 +
  larangan "bot tidak pernah memulai chat ke karyawan"; (g) `samplingParams.temperature` dari
  `CUSTOM_TEMPERATURE` (default 0.9, nilai ngawur → 0.9) di `src/provider.ts`; (h) blok "Contoh
  nada" + 7 emoji yang diizinkan di `instruksi-buku.ts`, tiga larangan emoji lama tetap.
  Bukti: **2092 cek / 0 gagal / 6 dilewati** (`artifacts/_suite-tahap2.txt`, ringkasan di
  `artifacts/2026-12-08-saldo-minus-gaya-bicara.md`). **Belum diuji di panel/WhatsApp.**
- **Pesan suara (Tahap 3 dari `pembahasan1.md` 17.1, 2026-12-08):** `src/channels/suara.ts`
  (`transkripSuara`, `pesanSuaraKeBody`, `suaraAktif`) memakai `fetch` + `FormData` + `Blob` bawaan
  Node, endpoint Groq `https://api.groq.com/openai/v1/audio/transcriptions`, model dari `STT_MODEL`,
  batas waktu 45 dtk, batas ukuran `STT_MAKS_MB` (default 16). `src/channels/whatsapp.ts` punya satu
  cabang `audioMessage`: berhasil → body `(pesan suara: "...")`; gagal/STT mati → satu kalimat sopan
  supaya bot tidak diam. Audio mentah TIDAK diteruskan ke model. Env baru: `STT_ENABLED` (default
  false), `GROQ_API_KEY`, `STT_MODEL`, `STT_MAKS_MB`. Uji nyata ke Groq: HTTP 200 dengan
  `whisper-large-v3`. Bukti: `test/uji-suara.mjs` 22 cek, suite **2114 cek / 0 gagal / 6 dilewati**
  (`artifacts/_suite-tahap3b.txt`). **Belum diuji lewat voice note WhatsApp sungguhan.**
  `pembahasan1.md` sudah **ditutup** (bagian 18 = status per kode); zip upload terakhir
  `artifacts/pterodactyl-upload-2026-12-07.zip` **belum memuat Tahap 3**.
- **Paket upload 2026-12-08:** `artifacts/pterodactyl-upload-2026-12-08.zip` (807 KB, 86 entry,
  `dist/` 6 berkas, `src/` 68 berkas) — **sudah memuat pesan suara** (`src/channels/suara.ts`).
  `pack-upload.ps1` kini menyalin `ENV-CONTOH.txt` langsung dari `.env.example` (satu sumber),
  jadi `CUSTOM_TEMPERATURE` dan `STT_*` tidak bisa ketinggalan lagi. Belum diuji di panel.
- **Paket upload 2026-12-07:** `artifacts/pterodactyl-upload-2026-12-07.zip` (787 KB, 85 entry,
  `dist/` 6 berkas, `src/` 67 berkas) — **tidak memuat Tahap 3**. Build sukses; tidak ada kode
  yang diubah. Panduan uji WhatsApp: `docs/TES-WHATSAPP-PEKERJA.md`.
- **Pekerja v1 selesai di kode (2026-12-07):** sepuluh item dari `pembahasan1.md` bagian 14
  sudah terpasang — jadwal pengingat absensi/gaji, rekap gaji terjadwal, `hitungGaji` untuk
  `harian`/`per_jam`/prorata, tunjangan harian, `kena_bpjs` per karyawan, tool `atur_gaji`,
  `ekspor_gaji` (XLSX/PDF/CSV), dan absensi massal (pola + salin bulan lalu, selalu pratinjau).
  Bukti: **1936 cek / 0 gagal / 6 dilewati**. **Belum diuji di panel dan belum lewat WhatsApp
  sungguhan** — panduan ujinya `docs/TES-WHATSAPP-PEKERJA.md`.
- App Flue **3.0.0-beta.4** (branch `upgrade-flue3`; `main` masih 2.3.1) berupa **agent umum**
  (bukan aplikasi bisnis) + channel WhatsApp saja
  (Telegram sudah dihapus 2026-12-05). Punya
  **dua tool internet** (`web_search`, `web_fetch`), **input gambar**, **memori jangka panjang per
  nomor**, **persetujuan hapus oleh dev**, **laporan galat ke dev**, **4 job terjadwal**, dan
  **pengingat terjadwal buatan user** (`jadwalkan`, `daftar_jadwal`, `batal_jadwal`).
- **Role pembukuan (Sesi 1 + Sesi 2, 2026-12-03):** mesin double-entry + laporan teks + 29 tool
  + ekspor XLSX/PDF/PNG/CSV/ZIP + pengiriman berkas lewat outbox + rekap harian terjadwal, di
  `src/buku/`, `src/tools/buku.ts`, `src/tools/buku-admin.ts`. **Mati secara default**
  (`BUKU_ENABLED=false`). Bukti: `artifacts/2026-12-03-pembukuan-fase2.md`.
- **Gaji (Sesi 3, 2026-12-04):** karyawan, absensi/lembur, pinjaman, pratinjau + finalisasi gaji,
  jurnal gaji, BPJS/PPh 21 estimasi, slip PDF/PNG, verifikasi karyawan, `slip_saya`,
  `pinjaman_saya`, di `src/buku/gaji.ts`, `src/buku/slip.ts`, `src/buku/ekspor/slip.ts`,
  `src/tools/gaji.ts`. **Flag sendiri `BUKU_GAJI=false`** dan tidak menyala kalau pembukuan mati.
  Bukti: `artifacts/2026-12-04-pembukuan-gaji.md`.
- **Perbaikan HPP + batch karyawan + saldo minus (Sesi 4, 2026-12-04):** tool baru
  `catat_penjualan` (satu jurnal empat baris; HPP mengurangi **Persediaan**, bukan Kas),
  `tambah_karyawan_batch` + `impor_karyawan` (CSV/XLSX dari chat), dan gerbang `saldo_minus`
  di `catat_transaksi`/`catat_penjualan`. Bukti: `artifacts/2026-12-04-perbaikan-hpp-batch.md`.
- **Perbaikan ekspor (Sesi 5, 2026-12-04):** kalimat tool ekspor tidak lagi memakai kata
  "antrean" dan menyebut judul laporan + format; nama berkas satu hari tidak lagi dobel tanggal;
  **chart PNG (donut/bar) ditempel di sheet Ringkasan XLSX**; aturan gaya bicara + emoji masuk
  prompt. Bukti: `artifacts/2026-12-04-perbaikan-ekspor.md`.
- **Sesi A revisi UX (2026-12-04):** blok `ATURAN_BALASAN` di `src/agents/instruksi-buku.ts`
  dipasang di **dua** tempat (`ATURAN_UMUM` dan `blokBukuBelumAda`): format WhatsApp (tebal satu
  bintang, tanpa `**`/`#`/tabel), struktur balasan (inti 1-2 baris, rincian maks 5 poin, satu
  penutup), satu pertanyaan per balasan, aturan pemandu, dan larangan jargon. Bot tidak lagi
  menanyakan jenis usaha/PKP saat membuat buku (tool sudah punya nilai bawaan). **Tidak ada tool
  baru, skema tidak berubah.** Bukti: `artifacts/2026-12-04-sesi-a-balasan.md`.
- **Sesi B setup satu langkah (2026-12-04):** `atur_usaha` cukup `nama`; parameter opsional
  `saldo_awal` + `akun_kas` langsung mencatat saldo awal lewat jalur `saldoAwal` yang sama dalam
  satu transaksi database (gagal -> buku tidak terbentuk setengah jadi). Instruksi melarang
  menanyakan jenis usaha/PKP/NPWP; saran `status_setup` untuk saldo awal jadi satu kalimat.
  Bukti: `artifacts/2026-12-04-sesi-b-setup-satu-langkah.md`.
- **Sesi C faktur utang/piutang (2026-12-04):** dua tool baru `catat_faktur` dan
  `catat_pelunasan` di `src/tools/buku.ts`, mesin di `src/buku/faktur.ts` (**baru**), tabel
  `faktur` dengan migrasi `user_version` 3 -> 4. Faktur kredit **tidak menyentuh kas**: utang =
  akun kategori DEBIT + Hutang Usaha 2101 KREDIT, piutang = Piutang Usaha 1201 DEBIT + akun
  pendapatan KREDIT. Kas baru bergerak di `catat_pelunasan`, dan status faktur jadi `lunas`
  supaya tidak dibayar dua kali. Tidak ada akun/kategori seed baru (2101 dan 1201 sudah ada).
  Bukti: `artifacts/2026-12-04-sesi-c-faktur.md`.
- **Sesi D dashboard gambar (2026-12-05):** setelah pencatatan yang BERHASIL, sistem mengirim
  **satu PNG ringkasan keuangan** (kartu Kas/masuk/keluar/laba, bar 7 hari, donut 5 beban
  terbesar, footer nama usaha + tanggal WIB). Modul gambar `src/buku/ekspor/dashboard.ts`
  (SVG -> `sharp`, 1080 px, font sama dengan `png.ts`), pengaturan + pengiriman
  `src/buku/dashboard.ts`, tool kontrol `dashboard` (`kirim: true|false`, default nyala),
  pemicu `useAgentFinish` di `src/agents/agent.ts`. **Anti-spam:** penanda per pesan di tabel
  `pengaturan` (berisi JID + waktu, kedaluwarsa 5 menit) diambil SEKALI di akhir balasan, jadi
  5 transaksi dalam satu pesan tetap satu gambar, dan transaksi gagal tidak menghasilkan gambar.
  **Tidak ada dependency baru, skema tidak berubah.** Bukti: `artifacts/2026-12-05-sesi-d-dashboard.md`.
- **Sesi E multi-buku (2026-12-05):** satu nomor boleh punya beberapa buku
  terpisah (misalnya "Toko Dbg" usaha + "Buku Pertanian" pribadi). Skema naik
  `user_version` 4 -> 5: tabel `usaha` dibangun ulang tanpa `UNIQUE(pemilik_jid)`
  + kolom `tipe_buku`, tabel baru `buku_aktif (jid, usaha_id)`. `peranBuku()`
  membaca `buku_aktif` dulu lalu jatuh ke buku pertama (perilaku lama), jadi
  semua tool lama tetap memakai `usaha_id` dari situ — tidak ada tool yang
  berubah tanda tangan. Tool baru **`daftar_buku`** dan **`pilih_buku`** (karyawan
  hanya boleh melihat daftar, tidak boleh pindah). `atur_usaha` dapat `baru` +
  `tipe_buku` untuk membuat buku kedua. Isolasi per buku berlaku untuk laporan,
  jurnal, gaji, ekspor, dan jadwal. Bukti: **66 cek baru**, `jalankan-semua-uji.cmd`
  **1239 cek lolos / 0 gagal / 6 dilewati**; migrasi diuji pada salinan database
  v3 asli tanpa kehilangan baris. Lihat `artifacts/2026-12-05-sesi-e-multibuku.md`.
- **Perbaikan JID `@lid` + tiga perbaikan kecil (Sesi 1 backup v2, 2026-12-05):**
  penyebab tool admin tidak terpasang di panel: `remoteJid` datang sebagai `<angka>@lid`
  (bukan nomor), jadi `devJid()` tidak pernah cocok. Sekarang `identitasPesan()` di
  `src/channels/whatsapp.ts` memakai `key.senderPn` kalau `remoteJid` berakhiran `@lid`;
  tanpa `senderPn` tetap `@lid` (tidak menebak). Balasan tetap ke JID asli lewat field
  `balas`. Tambahan: log boot `[dev] nomor dev: 62812****789` (disamarkan), ukuran paket
  tampil KB di bawah 1 MB (`ukuranTeks`), dan satu baris instruksi admin soal `.abk`.
  Bukti: `test/uji-jid-lid.mjs` 21 cek; `jalankan-semua-uji.cmd` **1628 cek / 0 gagal /
  6 dilewati / 27 berkas**. **Belum diuji di panel.**
  Lihat `artifacts/2026-12-05-backup-lid.md`.
- **Backup berkala + impor `.abk` (Sesi 2 backup v2, 2026-12-06):** job baru
  **`backup-kirim`** tiap 2 jam (`src/backup/kirim-berkala.ts`, terdaftar di `JOB_BACKUP`
  dengan `setiapJam: 2`) mengirim **satu** paket `ringkas` yang belum terkirim ke
  `WA_DEV_NUMBER`. Tanpa paket baru: **nol pesan, nol baris antrean, nol kuota**. Run pertama
  menandai paket lama `dasar` dan hanya mengirim yang terbaru. Catatan disimpan di tabel baru
  **`backup_terkirim`** (`data/agent.db`), status `antre|terkirim|gagal|terlalu_besar|dasar`;
  `terkirim` ditulis di `src/channels/whatsapp.ts` setelah `sendMessage` sukses, jadi restart
  tidak mengirim ulang. Antre basi > 6 jam tanpa outbox menunggu -> `gagal`, berhenti di 3
  percobaan dengan satu pemberitahuan; paket > 20 MB -> `terlalu_besar` + satu pemberitahuan.
  Cabang "kirim hari Minggu saja" di `jalankanJobBackup` **dihapus**. Mode `lengkap`/`folder`
  tetap tidak pernah dikirim; `BACKUP_PASSPHRASE` tetap wajib. Jalur masuk:
  **`src/backup/impor-abk.ts`** + `terimaPaketBackup()` di channel menerima `.abk` **hanya dari
  nomor dev**, nama wajib `backup-(ringkas|lengkap|folder)-YYYYMMDD-HHMMSS.abk`, maks 20 MB,
  kepala `BKP1` wajib, disimpan ke `data/backup/` tanpa menimpa (akhiran `-2`, `-3`). Pemulihan
  memakai `rencana_pulihkan` + `terapkan_pulihkan` + restart yang sudah ada. Bukti:
  `test/uji-backup-kirim-berkala.mjs` + `test/uji-impor-abk.mjs` (termasuk pemulihan NYATA lewat
  `pulihkan-boot.mjs` dengan jumlah baris tiap tabel dibandingkan ke `manifest.ringkas_db`);
  `jalankan-semua-uji.cmd` **1703 cek / 0 gagal / 6 dilewati**. **Belum diuji di panel.**
  Lihat `artifacts/2026-12-05-backup-berkala-impor.md`.
- **Jujur soal kiriman + jadwal paket fleksibel (2026-12-06):** empat perbaikan supaya bot tidak
  pernah bilang "sudah dikirim" untuk berkas yang sebenarnya berhenti:
  (A) `backup_paket` manual sekarang menulis `catatBackup(nama,'antre')` **hanya kalau** paket
  benar-benar masuk antrean, jadi `backup-kirim` tidak mengirim paket yang sama dua kali
  (penyebab dua paket beruntun 09:54 -> 10:00 dengan caption "Backup otomatis").
  (B) Env baru **`BACKUP_JAM_PAKET`** (default 24 = 02:00 sekali sehari, perilaku lama byte-per-byte)
  dan **`BACKUP_SIMPAN_RINGKAS`** (default 7, batas 3..72); nilai 1..23 memakai `setiapJam` yang
  sudah ada. (C) Satu baris log boot `[backup] paket tiap 24 jam (02:00), simpan 7, kirim tiap 2 jam`.
  (D) Berkas yang gagal 5x **tidak hilang diam-diam**: baris `outbox` ditandai `terkirim` +
  `status='gagal_permanen'`, `galat_terakhir` disimpan, dan dev menerima **tepat satu** pesan
  (nama, tujuan, jumlah percobaan, alasan terakhir); `status_sistem` dan `daftar_backup`
  menampilkannya. Instruksi pembukuan diganti: kiriman **bisa gagal**, model tidak boleh menjanjikan
  berkas sampai. Bukti: **1753 cek / 0 gagal / 6 dilewati** (baseline 1718), `uji-panel.mjs` LULUS.
  Lihat `artifacts/2026-12-06-jujur-kiriman-jadwal-paket.md`.
- **Impor `.abk` lewat folder `data/import/` (Sesi 6, 2026-12-06):** paket backup bisa masuk
  lewat File Manager panel, tanpa WhatsApp. `src/backup/impor-folder.ts` (`imporFolder()`)
  dipanggil `boot.mjs` **sebelum** `pulihkan-boot.mjs`, dibungkus try/catch (gagal impor tidak
  mematikan server). **Tingkat A:** `.abk` biasa divalidasi (nama, maks 20 MB, kepala `BKP1`
  lewat `validasiPaket()` di `impor-abk.ts` — aturan yang sama dengan jalur WhatsApp, tidak ada
  aturan kedua) lalu dipindah ke `data/backup/` tanpa menimpa. Berkas ditolak dipindah ke
  `data/import/ditolak/` + `.alasan.txt`, **tidak dihapus**. **Tingkat B:** hanya nama
  berakhiran `.abk.pulihkan` yang memicu pemulihan otomatis, dan **wajib** paket `lengkap`
  pengaman terverifikasi lebih dulu (gagal -> batal, data utuh). Pemulihan memakai jalur teruji
  `rencanaPulihkan` -> `terapkanPulihkan` -> `pulihkan-boot`. **`src/` sekarang wajib ikut paket
  upload** karena `boot.mjs` mengimpornya; `pack-upload.ps1` sudah menyalinnya. Bukti:
  `test/uji-impor-folder.mjs` 35 cek, `jalankan-semua-uji.cmd` **1788 cek / 0 gagal / 6 dilewati**.
  **Belum diuji di panel.** Lihat `artifacts/2026-12-06-impor-folder.md`.
- **Zip deploy "Sesi 5 + 6" siap upload (2026-12-06 12:50):**
  `artifacts/pterodactyl-upload-2026-12-06.zip` — **761,1 KB / 779.414 byte / 85 entry**,
  `dist/` 6 berkas, `src/` 67 berkas `.ts` identik dengan `flue/apps/agent/src`.
  Tanpa `data/`, `auth_state/`, `node_modules/`, `.git/`, `.env`.
  `pack-upload.ps1` diperbarui: `ENV-CONTOH.txt` + `BACA-INI.txt` kini memuat
  `BACKUP_JAM_PAKET`/`BACKUP_SIMPAN_RINGKAS`, dan bagian 1 menegaskan **`src/` wajib ikut**
  (tanpa itu boot mati `ERR_MODULE_NOT_FOUND`).
  Bukti lokal: `jalankan-semua-uji.cmd` **1788 LULUS / 0 GAGAL**, exit 0;
  boot dari hasil ekstrak zip tanpa `node_modules` berhasil memuat
  `src/backup/impor-folder.ts`; impor folder nyata menolak berkas bukan `BKP1`
  ke `data/import/ditolak/` + `.alasan.txt`; log boot mencetak
  `[backup] paket tiap 1 jam (01:00), simpan 24, kirim tiap 2 jam` saat env diisi.
  **Belum diuji di panel.**
- **E1: ekspor rekap gaji XLSX/PDF/CSV (2026-12-06):** tool baru **`ekspor_gaji`** di
  `src/tools/gaji.ts` + builder `dokumenRekapGaji()` di `src/buku/dokumen.ts` + jenis
  `rekap_gaji` di `src/buku/ekspor/laporan.ts`. Angka **hanya** dibaca dari `rekapGaji()`
  (tidak ada hitungan kedua); bulan belum final => judul bertanda **PRATINJAU**. Tabel: nama,
  hadir, alfa, lembur, gaji pokok, tunjangan, bruto, potongan, neto, + baris TOTAL. Hanya
  `xlsx`/`pdf`/`csv`; `png`/`zip` ditolak. Berkas masuk `antreBerkas` yang sudah ada. Skema tidak
  berubah. Bukti: `jalankan-semua-uji.cmd` **1865 cek / 0 gagal / 6 dilewati** (baseline 1788).
- **Paket B pekerja (P1c/P12/P1a/P1d/P13, 2026-12-06):** mesin gaji mengerti tipe `harian`
  (`gaji_pokok` = **tarif harian**, gaji = tarif × hari hadir, tanpa potongan alfa), prorata
  **bulan pertama** sejak `tanggal_masuk`, dan tunjangan per hari hadir dari `pengaturan`
  `tunjangan_harian` (baris sendiri di slip, tidak masuk dasar BPJS). Tool baru **`atur_gaji`**
  (hanya pemilik) mengisi `gaji_hari_kerja`, `gaji_batas_upah_bpjs`, `tunjangan_harian`.
  Tabrakan nama: `payroll_baris.tunjangan_harian` kini **kolom sendiri** (default 0) karena
  slip perlu memisahkannya dari `tunjangan` tetap. `karyawan.kena_bpjs = 0` mematikan BPJS
  karyawan **dan** pemberi. Skema `user_version` 5 -> 6 (dua kolom, idempoten) dan
  `VERSI_SKEMA_APLIKASI` 6. Karyawan `bulanan` tanpa prorata/tunjangan harian **angkanya tidak
  berubah** (uji regresi menulis ulang rumus lama). Pratinjau `jalankan_gaji` kini mengirim
  `rincian` rumus per baris, mis. `Rp100.000 x 20 hari = Rp2.000.000`. Bukti:
  `test/uji-gaji-paketb.mjs` **53 cek**, `test/uji-migrasi-gaji-v6.mjs` **11 cek** (migrasi nyata
  pada database versi 5: kolom bertambah, tidak ada baris hilang, idempoten),
  `jalankan-semua-uji.cmd` **1929 cek / 0 gagal / 6 dilewati** (baseline 1865). **Belum diuji di
  panel.**
- **Paket C pekerja: P14 absensi massal + P2 upah per jam (2026-12-07):** `catat_absensi`
  sekarang satu tool tiga cara — (a) banyak karyawan satu panggilan (`semua_karyawan: true` atau
  daftar nama), (b) pola sebulan (`pola: [{hari:[...], status}]`), (c) salin bulan lalu
  (`salin_dari: "YYYY-MM"`). Inti di `absensiMassal()` (`src/buku/gaji.ts`). Tiga pagar:
  pratinjau wajib untuk pola/salin (`simpan` bawaan false, teks "… Lanjut?"), tanggal yang sudah
  punya absensi **tidak ditimpa** (dilewati + disebut), salin menyebut sumbernya. Tipe
  **`per_jam`** ditambahkan ke picklist: gaji = `gaji_pokok` (tarif/jam) × jam kerja dari
  `absensi.jam_masuk`..`jam_keluar` (tidak ada kolom menit baru), tanpa potongan alfa. Tidak ada
  perubahan skema. Bukti: `test/uji-absensi-massal.mjs` **30 cek**, `e2e-gaji.mjs` +6 cek
  (kalimat "hari ini semua hadir" jadi satu panggilan 6 baris), `jalankan-semua-uji.cmd`
  **1936 cek / 0 gagal / 6 dilewati** (baseline 1929). **Belum diuji di panel.**
- Nama app: folder `flue/apps/agent/`, paket `agent-flue`, agent `src/agents/agent.ts`,
  route `/agents/agent`.
- **Penyimpanan durabel:** `src/db.ts` -> `sqlite('./data/agents')` (Flue 3: satu berkas per
  percakapan di folder itu; Flue 2 memakai `data/flue.db`),
  `src/memori.ts` -> `data/agent.db` (fakta, arsip, permintaan, outbox, galat, job), dan
  `src/buku/db.ts` -> `data/pembukuan.db` (usaha, jurnal, audit, periode, jadwal buku).
  Semuanya dibuat otomatis saat modul pertama dipakai; **tidak ada setup database di panel**.
- Tool internet memakai **Jina AI Reader** dan butuh env **`JINA_API_KEY`**.
- Server Pterodactyl sudah berhasil `npm install` (**359 paket**) dan start.
- Fitur **QR di console** sudah dibangun lokal, tapi belum dikonfirmasi terpasang dan diuji di panel.
- Pairing WhatsApp dan jawaban model sungguhan **belum terbukti lewat WhatsApp**.
- **Model sungguhan sudah terbukti lewat HTTP** (bukan WhatsApp): penjualan dengan HPP, batch
  karyawan, impor CSV, foto daftar karyawan, dan gerbang saldo minus. Lihat Sesi 4 di bawah.

## Role pembukuan (status)

- **Sesi 1 selesai lokal (2026-12-03):** skema `data/pembukuan.db`, COA 37 akun + 23
  kategori, jurnal double-entry, audit append-only, periode, nomor urut, 10 tool inti,
  laporan teks di chat, dan blok instruksi per peran.
- **Sesi 2 selesai lokal (2026-12-03):** utang inti Sesi 1 ditutup (18 tool baru: 17 di
  `buku-admin.ts` + `ekspor_laporan`), ekspor
  XLSX/PDF/PNG/CSV/ZIP, berkas keluar lewat outbox + pengirim dokumen/gambar di channel,
  rekap harian terjadwal 20:00 dengan kunci idempotensi, dan uji panel/backup/restore.
- **Sesi 3 selesai lokal (2026-12-04):** gaji. 14 tool di `src/tools/gaji.ts`, mesin payroll di
  `src/buku/gaji.ts`, slip PDF/PNG di `src/buku/slip.ts` + `src/buku/ekspor/slip.ts`, skema naik
  ke `user_version = 3` (7 tabel gaji). **Gaji di belakang `BUKU_GAJI=false`**, terpisah dari
  `BUKU_ENABLED`; gaji tidak menyala kalau pembukuan mati.
- **Sesi 4 selesai lokal (2026-12-04):** perbaikan bug HPP + data karyawan massal + konfirmasi
  saldo minus. **Tool pembukuan jadi 29** (`catat_penjualan` baru), **tool gaji jadi 16**
  (`tambah_karyawan_batch` + `impor_karyawan` baru). Skema **tidak berubah** (`user_version = 3`).
  Rincian di `artifacts/2026-12-04-perbaikan-hpp-batch.md`.
- **Feature flag `BUKU_ENABLED=false`, `BUKU_GAJI=false`.** Jangan dinyalakan untuk user sungguhan
  sebelum diuji di panel dengan model sungguhan. Uji menyalakan flag per proses dengan data uji.
- Bukti: **1039 cek lolos** di 12 berkas uji (`test/jalankan-semua-uji.cmd`).
- **Sesi B (2026-12-04):** 36 cek baru di `test/uji-setup-satu-langkah.mjs` (berkas uji jadi 13).
  Di mesin ini (tanpa Python ber-`openpyxl`/`Pillow`/`pypdf`) `jalankan-semua-uji.cmd` memberi
  **1032 cek lolos, 0 gagal, 6 dilewati**; baseline sebelum sesi ini di mesin yang sama **996
  lolos + 6 dilewati**, jadi naik tepat 36. Di mesin Sesi A angka totalnya 1039. Setup buku satu
  langkah; skema tidak berubah (`user_version = 3`).
- **Sesi C (2026-12-04):** 64 cek baru (63 di `test/uji-faktur.mjs` + 1 cek tabel `faktur` di
  `uji-buku.mjs`); berkas uji jadi **14**. Di mesin ini `jalankan-semua-uji.cmd` memberi
  **1096 cek lolos, 0 gagal, 6 dilewati** (baseline 1032 + 6 dilewati). Skema naik ke
  `user_version = 4` (tabel `faktur`); tabel lama tidak diubah.
- **Sesi D (2026-12-05):** 77 cek baru di `test/uji-dashboard.mjs`; berkas uji jadi **15**.
  `jalankan-semua-uji.cmd` memberi **1173 cek lolos, 0 gagal, 6 dilewati** (baseline Sesi C
  1096 + 6 dilewati). Skema **tidak berubah** (`user_version = 4`). Model sungguhan lewat HTTP
  juga mencoba sekali (`test/uji-model-nyata-dashboard.mjs`) dan lulus: 2 transaksi dalam satu
  pesan -> 1 gambar, "jangan kirim gambar terus" -> pengaturan jadi mati, pencatatan berikutnya
  tanpa gambar.
- **Sesi E (2026-12-05):** 66 cek baru di `test/uji-multibuku.mjs`; berkas uji runner jadi
  **16** (ditambah `uji-multibuku.mjs`; `bukti-migrasi.mjs` alat laporan, bukan uji otomatis).
  `jalankan-semua-uji.cmd` memberi **1239 cek lolos, 0 gagal, 6 dilewati** (baseline Sesi D
  1173 + 66). Skema naik ke `user_version = 5`: `usaha` tanpa UNIQUE + `tipe_buku`, tabel
  `buku_aktif`. Migrasi diuji pada salinan database v3 asli: tidak ada baris hilang, id dan
  nomor jurnal tetap, saldo kas sama persis (Rp3.875.000). Bukti:
  `artifacts/2026-12-05-sesi-e-multibuku.md`.
- **Backup + pemulihan + autobackup (Sesi 1 devtools, 2026-12-05):** modul baru
  `src/backup/` (salinan, enkripsi, paket, tujuan, kirim-wa, jadwal, pulihkan),
  `pulihkan-boot.mjs`, dan 4 tool admin di `src/tools/backup.ts`
  (`backup_paket`, `daftar_backup`, `rencana_pulihkan`, `terapkan_pulihkan`).
  Empat mode: `ringkas` / `lengkap` (wajib `BACKUP_PASSPHRASE`) / `folder`
  (tanpa enkripsi, tanpa `auth_state`) / `+media`. Urutan wajib tulis ->
  verifikasi -> baru hapus; paket terbaru tidak pernah dihapus; job batal kalau
  sisa disk < 500 MB. Pemulihan dua langkah + tukar data saat boot, all-or-nothing.
  **Skema tidak berubah.** Flag `BACKUP_ENABLED=false` (default mati).
  Bukti: **1437 cek lolos / 0 gagal / 6 dilewati** di 20 berkas runner (baseline
  Sesi E 1239; 190 cek dari 4 berkas backup baru). Lihat
  `artifacts/2026-12-05-sesi-1-backup.md`. **Belum diuji di server maupun lewat
  WhatsApp sungguhan.**
- **Dependency baru (izin diberikan user):** `exceljs` 4.4.0, `pdfkit` 0.21.0, `sharp` 0.35.6
  (dipin persis). `npm install` hanya dijalankan di `sandbox/`.
- **Sesi 3 selesai lokal:** gaji (lihat bagian Gaji di bawah).
- Rencana lengkap: `artifacts/2026-12-03-pembukuan-rencana.md`. Hasil Sesi 1:
  `artifacts/2026-12-03-pembukuan-fase1.md`. Hasil Sesi 2:
  `artifacts/2026-12-03-pembukuan-fase2.md`. Hasil Sesi 3:
  `artifacts/2026-12-04-pembukuan-gaji.md`. Hasil Sesi 4:
  `artifacts/2026-12-04-perbaikan-hpp-batch.md`. Hasil Sesi 5:
  `artifacts/2026-12-04-perbaikan-ekspor.md`.
- Fitur tetap di agent yang sama, bukan app/workspace baru.

## Sesi 4 — HPP, batch karyawan, saldo minus (status)

- **Bug yang diperbaiki:** `catat_transaksi` hanya bisa menulis dua baris. Saat model mencatat
  penjualan ber-HPP lewat tool itu, HPP mengkredit **Kas** sehingga Kas berkurang dua kali dan
  **Persediaan tidak pernah turun**. Neraca tetap balance (Kas dan Persediaan sama-sama aset),
  jadi bug tidak tertangkap uji `debit = kredit`.
- **Perbaikan:** tool baru **`catat_penjualan`** menulis satu jurnal empat baris dalam satu
  transaksi database: Kas/Bank debit omzet, Penjualan kredit omzet, HPP debit, **Persediaan
  (1301) kredit** sebesar HPP. `hpp = 0` -> dua baris. `catat_transaksi` **tidak diubah**
  perilakunya; keduanya berdampingan.
- **Gerbang `saldo_minus`:** `catat_transaksi` dan `catat_penjualan` menghitung saldo akun kas
  **sebelum** menulis. Kalau jadi minus, tool membalas `kode: "saldo_minus"` + `saldo_sebelum`,
  `saldo_sesudah`, `butuh: ["izinkan_saldo_minus"]` dan **tidak menyimpan apa pun**.
- **Data karyawan massal:** `tambah_karyawan_batch` (array, validasi semua baris dulu -> atomik;
  deteksi `sudah_ada` / `mirip` / `dobel_di_kiriman` / `nomor_sama`; `konfirmasi_timpa`; ringkasan
  jumlah + total gaji pokok + total tunjangan dari tool) dan `impor_karyawan` (CSV/XLSX dari chat,
  pratinjau dulu, path dibuat sistem di `data/masuk/`, maks 5 MB).
- **Channel:** `documentMessage` CSV/XLSX diunduh ke `data/masuk/` saat `BUKU_GAJI` nyala, lalu
  nama + id berkas disebut di body. Model **tidak pernah** menerima path.
- **Instruksi:** penjualan ber-HPP wajib lewat `catat_penjualan` (HPP mengurangi Persediaan,
  bukan Kas); `saldo_minus` harus ditanyakan dulu ke user; daftar dari **foto** wajib diulang ke
  chat dan dikonfirmasi sebelum disimpan (salah baca angka adalah risiko nyata).

## Sesi 5 — perbaikan ekspor (status)

- **Kalimat ekspor:** `src/buku/ekspor/laporan.ts` sekarang menulis
  `"<Judul> <periode> sedang dikirim sebagai XLSX (8 KB). ..."`; `src/tools/buku.ts`
  menambahkan `Nama berkasnya <nama>`. Kata "antrean" hilang dari teks yang dilihat model dan
  dari `description` tool. Aturan di `ATURAN_UMUM` melarang model memakai kata
  antrean/outbox/queue, melarang "sudah diterima", dan mewajibkan menyebut judul laporan persis
  dari tool. **Tidak ada tool baru.**
- **Nama berkas:** `periodeBerkas` mengembalikan satu tanggal kalau `dari === sampai`. Rentang
  multi-hari tetap `dari_sampai`, sebulan penuh tetap `YYYY-MM`, `rekap_harian`/`neraca` tetap
  tanggal.
- **Chart XLSX:** modul baru `src/buku/ekspor/chart.ts` (`chartDonut`, `chartBar`,
  `pilihGrafik`). SVG -> sharp -> PNG 720 px, data dari `dok.ringkasan`/`dok.tabel` yang sudah
  ada (tanpa hitung ulang). `laba_rugi` donut beban, `neraca` donut aset, `rekap_periode` bar
  masuk/keluar, `arus_kas` bar per kategori; `rekap_harian` dan `buku_besar` tanpa chart.
  PDF/PNG/CSV **tidak berubah**.
- **Jebakan chart:** `addImage` dengan `tl`+`ext` **tidak terbaca openpyxl** (ExcelJS menulis
  `editAs` di `oneCellAnchor`; openpyxl melempar `TypeError` lalu mengosongkan `_images`).
  Pakai `tl`+`br`. Sudah dikomentari di `xlsx.ts`.
- **Gaya:** blok "Gaya bicara" di `ATURAN_UMUM` — santai, emoji maks satu per paragraf, tidak di
  angka/nama file, tidak saat galat serius. Arahan gaya, bukan template balasan.
- **Uji:** 1036 cek (dari 1015) di 12 berkas + `test/uji-model-nyata-ekspor.mjs` (model
  sungguhan lewat HTTP, tidak masuk `jalankan-semua-uji.cmd`).

## Faktur utang/piutang (status Sesi C)

- **Mesin:** `src/buku/faktur.ts` — `catatFaktur()` dan `lunasiFaktur()`. Satu faktur = satu baris
  tabel `faktur` + satu jurnal. Semua nominal integer rupiah.
- **Skema:** `user_version = 4`; tabel `faktur` (nomor, arah, pihak, jumlah, tanggal, tempo,
  keterangan, status, jurnal_id, jurnal_lunas_id, tanggal_lunas). Migrasi hanya
  `CREATE TABLE IF NOT EXISTS`, jadi database Sesi 1/2/3 tetap terbaca.
- **Jurnal:** utang = akun kategori DEBIT + Hutang Usaha 2101 KREDIT; piutang = Piutang Usaha 1201
  DEBIT + akun pendapatan KREDIT. **Kas tidak pernah disentuh saat faktur dibuat.**
- **Pelunasan:** Kas <-> Hutang/Piutang Usaha, status faktur jadi `lunas`; faktur lunas ditolak
  kalau dibayar lagi. Arah utang memakai gerbang `saldo_minus`.
- **Tool (2):** `catat_faktur`, `catat_pelunasan` di `src/tools/buku.ts`, dipasang untuk semua
  peran keuangan.
- **Tidak ada akun/kategori seed baru:** 2101 dan 1201 sudah ada sejak seed awal, jadi buku lama
  tetap bisa memakai tool ini.
- **Belum ada pelunasan sebagian (cicilan).** Satu faktur = satu pelunasan penuh.
- **Uji:** `test/uji-faktur.mjs` 63 cek, memeriksa saldo per akun (bukan hanya debit = kredit).
  Total pembukuan jadi 1096 cek lolos di 14 berkas.

## Dashboard gambar (status Sesi D)

- **Gambar:** `src/buku/ekspor/dashboard.ts` — SVG lalu `sharp`, lebar **1080 px**, font
  `'DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif'` (sama persis dengan `png.ts`).
  Isi: 4 kartu (Kas/bank, uang masuk hari ini, uang keluar hari ini, laba bulan ini), bar 7 hari
  masuk vs keluar, donut 5 beban terbesar bulan ini, footer nama usaha + tanggal WIB.
  Hari tanpa transaksi ditulis "tidak ada transaksi", bukan deretan `Rp0`.
- **Sumber angka:** hanya `saldoKas`, `rekapHarian`, `labaRugi` — fungsi yang sama dengan balasan
  chat. Modul gambar tidak menghitung ulang apa pun, jadi angka gambar tidak bisa berbeda.
- **Pengaturan + kirim:** `src/buku/dashboard.ts` — `dashboardAktif`, `setDashboardAktif`,
  `tandaiDashboard`, `kirimDashboardSekali`. Berkas ditulis lewat `tulisEkspor` (path di
  `data/ekspor/<usaha_id>/`) dan dimasukkan lewat `antreBerkas` (`jenis: 'gambar'`,
  `image/png`), jalur yang sama dengan ekspor lain.
- **Anti-spam:** penanda `dashboard_pending` di tabel `pengaturan`, isinya `<epoch ms>|<jid>`.
  Tool pencatatan yang **berhasil menulis data** memanggil `tandaiDashboard`; `useAgentFinish` di
  `src/agents/agent.ts` memanggil `kirimDashboardSekali` **sekali** di akhir balasan. Lima
  transaksi dalam satu pesan = satu gambar; transaksi gagal = tidak ada penanda = tidak ada
  gambar; `sudah_ada` (kunci unik sama) tidak menandai. Penanda lebih tua dari 5 menit dibuang,
  dan penanda milik JID lain tidak dipakai (supaya gambar tidak salah alamat di usaha dengan
  beberapa pengguna).
- **Kontrol:** tool `dashboard` (`kirim: true|false`), default **nyala**. Pilihan disimpan di
  `pengaturan` kunci `dashboard_kirim` (`'0'` = mati) dan dicatat di `audit`. Saat mati,
  `tandaiDashboard` langsung berhenti, jadi benar-benar tidak ada yang dikirim.
- **Instruksi:** `src/agents/instruksi-buku.ts` — sebut gambar sedang menyusul, jangan bilang
  "sudah diterima", jangan pakai kata antrean/outbox, jangan menyebut gambar kalau pencatatan
  gagal, dan ikuti pilihan `dashboard`.
- **Risiko yang diakui:** (1) image panel bisa tidak punya font DejaVu/Liberation/Arial sehingga
  teks jadi kotak — jalannya mematikan gambar lewat tool `dashboard`; (2) render `sharp` menambah
  beban per pencatatan (terukur 0,16–0,35 detik per gambar, 70–95 KB).
- **Belum diuji di WhatsApp sungguhan maupun panel.** Yang terbukti: lokal (uji + model
  sungguhan lewat HTTP dengan `WA_ENABLED=false`, jadi berkas masuk antrean tetapi tidak
  dikirim ke HP).

## Gaji (status Sesi 3)

- **Mesin:** `src/buku/gaji.ts` — karyawan, komponen, absensi, lembur, pinjaman, perhitungan,
  finalisasi, verifikasi kode, rekap. Semua nominal integer rupiah.
- **Skema:** `user_version = 3`; tabel `karyawan`, `komponen_gaji`, `absensi`, `pinjaman`,
  `payroll`, `payroll_baris`, `verifikasi_kode`. Migrasi hanya `CREATE TABLE IF NOT EXISTS`,
  jadi database Sesi 1/2 tetap terbaca.
- **Akun gaji:** `1202 Piutang Karyawan` dan `2106 Hutang Lain-lain` dibuat **saat gaji pertama
  dipakai**, bukan lewat seed. Seed tetap 37 akun supaya perilaku Sesi 1/2 tidak berubah.
- **Tool (14):** `tambah_karyawan`, `ubah_karyawan`, `daftar_karyawan`, `catat_absensi`,
  `catat_lembur`, `catat_pinjaman`, `jalankan_gaji`, `konfirmasi_gaji`, `rekap_gaji`,
  `slip_gaji`, `kirim_slip`, `verifikasi_karyawan`, `slip_saya`, `pinjaman_saya`.
- **Peran:** gaji hanya pemilik/admin; finalisasi + kirim slip + pinjaman hanya pemilik;
  karyawan hanya `verifikasi_karyawan`, `slip_saya`, `pinjaman_saya` (selalu miliknya sendiri).
- **Verifikasi karyawan:** kode 6 digit, **hanya dibuat saat karyawan sendiri menghubungi bot**
  (bukan cold message). Yang disimpan hanya hash; kode asli tidak masuk database, log, atau hasil
  tool. Berlaku 48 jam, maks 3 percobaan, jeda 60 detik antar permintaan.
- **Slip:** PDF/PNG lewat renderer yang sama dengan laporan. **Tidak memuat nomor rekening.**
  Selalu menyebut BPJS/PPh 21 sebagai estimasi.
- **Angka uji 3 karyawan (November 2026, hari kerja 25):**

  | Karyawan | Pokok | Tunjangan | Lembur | Bruto | Absensi | BPJS kary. | Pinjaman | PPh 21 | Neto |
  |---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
  | Budi (20 hadir, 2 alfa, 6 jam) | 5.000.000 | 500.000 | 260.118 | 5.760.118 | 400.000 | 220.000 | 0 | 0 | **5.140.118** |
  | Siti (25 hadir) | 4.000.000 | 0 | 0 | 4.000.000 | 0 | 160.000 | 200.000 | 0 | **3.640.000** |
  | Andi (22 hadir, 1 izin) | 6.000.000 | 1.000.000 | 0 | 7.000.000 | 0 | 280.000 | 0 | 150.000 | **6.570.000** |

  Total neto **Rp15.350.118**; jurnal gaji debit = kredit.
- **Yang belum (sengaja di luar Sesi 3):** THR otomatis, pesangon, bank transfer, PPN/PPh 23,
  PPh 21 TER resmi, cuti/prorata kompleks, UMP/UMK, hari libur nasional.

## Backup dan pemulihan (status Sesi 1 devtools)

- **Mesin:** `src/backup/salinan.ts` (salinan konsisten DB), `enkripsi.ts` (BKP1 +
  AES-256-GCM), `paket.ts` (buat/verifikasi/daftar/rawat), `tujuan.ts` (hanya tujuan
  lokal), `kirim-wa.ts` (kabar teks + berkas ringkas ke WhatsApp dev), `jadwal.ts`
  (4 job), `pulihkan.ts` (dua tahap), `pulihkan-boot.mjs` (tukar data saat boot).
- **Tool (4, hanya nomor dev):** `backup_paket`, `daftar_backup`,
  `rencana_pulihkan`, `terapkan_pulihkan`. `backup_sekarang` yang lama tetap milik
  pembukuan dan **tidak** digabung.
- **Mode:** `ringkas` (3 DB, terenkripsi), `lengkap` (3 DB + `auth_state`, wajib
  `BACKUP_PASSPHRASE`), `folder` (salinan `data/` tanpa enkripsi dan tanpa
  `auth_state`), semuanya bisa `+media` (`data/masuk/`, `data/ekspor/`).
- **Jadwal:** harian 02:00 ringkas (simpan 7), mingguan Minggu 02:30 lengkap (4),
  bulanan tgl 1 03:00 lengkap (3), rawat 04:00. Job batal kalau sisa disk < 500 MB.
- **Urutan wajib:** tulis -> verifikasi -> baru hapus. Paket terbaru tidak pernah
  dihapus.
- **Pemulihan:** `rencana_pulihkan` (kode 6 angka, 10 menit, sekali pakai) ->
  `terapkan_pulihkan` (ekstrak ke `data/restore/<stamp>/`, data belum berubah) ->
  restart -> `pulihkan-boot.mjs` menukar isi `data/` dan menyimpan yang lama di
  `data.sebelum-pulih-<stamp>/`. Gagal -> data lama dikembalikan utuh.
- **Jebakan:** folder cadangan **tidak boleh** di dalam `data/` (`renameSync` ke
  subdirektori sendiri = `EINVAL`). Karena itu `data.sebelum-pulih-*` ada di
  samping `data/`.
- **Flag:** `BACKUP_ENABLED=false` (default mati). `BACKUP_TUJUAN=lokal`
  (tujuan luar sudah dihapus), `BACKUP_PASSPHRASE` untuk mode `lengkap` dan untuk
  mengirim paket ringkas ke WhatsApp.
- **Belum diuji di server maupun lewat WhatsApp sungguhan.** Bukti:
  `artifacts/2026-12-05-sesi-1-backup.md`.

## Antrean kirim + gabung pesan masuk (status Sesi 3 devtools)

- **Satu jalur kirim keluar** (`src/kirim/antrean.ts` + `src/kirim/transport.ts`): balasan
  agent, notifikasi dev, pengingat, rekap, dan berkas ekspor semuanya lewat antrean yang sama.
  Jeda per tujuan **tidak ada** (`KIRIM_JEDA_MS` bawaan 0; hanya jalan darurat kalau diisi),
  teks menunggu digabung `\n\n` (maks 4000
  char), berkas tidak digabung, batas global 1 pesan/dtk + 30/menit, batas tunggu 5 menit.
  Waktu kirim terakhir disimpan di tabel `kirim` di `agent.db`, jadi restart tidak memicu burst.
- **`src/notifikasi.ts` jadi pembungkus tipis**; API publiknya tidak berubah. `devJid(jid)`
  hanya menerima nomor `WA_DEV_NUMBER`.
- **Gabung pesan masuk WhatsApp**: pesan beruntun per JID ditahan `KIRIM_GABUNG_MS` (default
  4 dtk, batas keras 12 dtk) lalu dikirim ke agent sebagai SATU pesan. Tiap pesan tetap
  diarsipkan saat masuk. Indikator mengetik baru menyala saat pemrosesan mulai.
- **Bukti:** `jalankan-semua-uji.cmd` **1607 cek lolos / 0 gagal / 6 dilewati** (26 berkas),
  lihat bagian "Telegram dihapus" di bawah.
- **Belum diuji di panel maupun lewat WhatsApp sungguhan.**

## Telegram dihapus + backup lewat WhatsApp (2026-12-05)

- **Dihapus seluruhnya:** `src/channels/telegram.ts`, `src/backup/tujuan-telegram.ts`,
  `test/uji-telegram-polling.mjs`, `test/uji-telegram-flag.mjs`, `startTelegram` di
  `src/app.ts`, `jidTelegramDev()` di `src/notifikasi.ts`, cabang `tg:` di
  `src/kirim/transport.ts` dan `jidWhatsApp()` di `src/agents/agent.ts`, serta semua env
  `TELEGRAM_*` di kode, `.env.example`, dan `pack-upload.ps1`.
- **Baris `tg:` lama tidak dibuang.** `polaTujuanSiap()` hanya menyaring tujuan yang punya
  transport siap, jadi baris mati tidak lagi memakan jatah 20 slot pengambilan. Tidak ada
  `DELETE` di skema.
- **`buatTujuan()` pindah ke `src/backup/tujuan.ts`** (tempatnya yang wajar sekarang) dan hanya
  mengenal `lokal`. Nama di `BACKUP_TUJUAN` selain `lokal` diabaikan dan dev diberi tahu sekali
  per job, bukan menggagalkan backup.
- **Jalur backup keluar, `src/backup/kirim-wa.ts`:**
  - setiap paket terverifikasi (mode selain `folder`) -> `kabarBackup()`: pesan **teks** ke
    `WA_DEV_NUMBER`, tanpa berkas;
  - paket **ringkas yang jatuh pada hari Minggu** -> `antrePaketBackupWa()`: berkas `.abk` ke
    nomor dev, `jenis: 'backup'` di `outbox`;
  - pagar: hanya nama `backup-ringkas-<stamp>.abk`, path wajib di dalam `data/backup/` (dicek
    dengan `resolve` + `realpath`, menolak symlink keluar), maks 20 MB (`BATAS_DOKUMEN`),
    wajib `BACKUP_PASSPHRASE` dan `WA_DEV_NUMBER`;
  - **mode `lengkap` tidak pernah dikirim** (memuat `auth_state/` = kredensial sesi bot);
  - `channels/whatsapp.ts` memeriksa ulang lewat `periksaPaketBackup()` sebelum benar-benar
    mengirim, jadi baris antrean lama/dimanipulasi tetap ditolak.
- **Kenapa wajib passphrase untuk kirim berkas:** tanpa `BACKUP_PASSPHRASE`, paket dienkripsi
  dengan kunci yang tinggal di server (`data/.backup-key`). Berkasnya terkirim, tapi tidak bisa
  dibuka lagi begitu server hilang — salinan yang tampak aman tapi tidak berguna. Karena itu
  pengiriman ditolak dengan alasan yang menyebut `BACKUP_PASSPHRASE`.
- **Uji baru:** `test/uji-backup-kirim-wa.mjs` (31 cek: hanya ringkas, path, batas 20 MB,
  passphrase, nomor dev, kabar teks tanpa berkas). `uji-antrean-blokir.mjs` ditulis ulang
  memakai tujuan mati netral. `uji-backup-paket.mjs` blok tujuan Telegram dibuang (63 cek).
- **Bukti:** `jalankan-semua-uji.cmd` **1607 cek lolos / 0 gagal / 6 dilewati** (26 berkas);
  `vite build` sukses; `node boot.mjs` + `/healthz` = 200 ok dengan console tanpa baris `[tg]`;
  `pack.cmd` 500,6 KB / 15 entry dan isi `ENV-CONTOH.txt` + `BACA-INI.txt` bersih dari
  `TELEGRAM_*` (diperiksa langsung di dalam zip). Laporan:
  `artifacts/2026-12-05-hapus-telegram-backup-wa.md`.
- **Belum diuji di panel maupun lewat WhatsApp sungguhan.** Langkah uji manual untuk user:
  `docs/TES-BACKUP-WHATSAPP.md` (env wajib, uji A–H, keluaran yang diharapkan, cara membuka
  berkas `.abk` di komputer, tabel gejala).

## Perbaikan pasca-uji 3 sesi (2026-12-05)

- **Kebocoran `.tmp-*` ditutup.** `buatPaket()` menyalin DB ke folder kerja
  `data/backup/.tmp-backup-*` lalu menghapusnya di `finally`. Kalau proses mati di tengah
  backup, folder itu tertinggal dan `daftarPaket()` sengaja melewatinya, jadi tidak pernah
  dihitung retensi maupun dibersihkan — 4,6 MB per kegagalan, menumpuk tanpa batas.
  `rawatPaket()` sekarang ikut membuang `.tmp-*` yang lebih tua dari 1 jam (yang lebih baru
  dibiarkan supaya job backup yang sedang berjalan tidak diganggu).
- **Bukti:** 2 cek baru di `uji-backup-jadwal.mjs` (`.tmp-*` basi dibuang, `.tmp-*` segar
  dipertahankan); `jalankan-semua-uji.cmd` **1582 cek lolos / 0 gagal / 6 dilewati**.
- **Bukti tambahan di sandbox:** `vite build` sukses; `node boot.mjs` + `/healthz` = `ok`;
  job `backup-harian` sungguhan menghasilkan `backup-ringkas-*.abk` **4,6 MB**, header `BKP1`,
  dan pemeriksaan isi membuktikan **tidak ada** teks `SQLite format 3`, `versi_paket`, atau
  nama tabel di dalam berkas terenkripsi.
- **Model hanya lewat endpoint sendiri (2026-12-05).** `src/provider.ts` tidak lagi punya
  fallback ke provider `deepseek` bawaan Pi, dan `DEEPSEEK_API_KEY` dihapus dari
  `.env.example`, `ENV-CONTOH.txt`, `pack-upload.ps1`, `JALANKAN.cmd`,
  `duplikat-workspace.ps1`, `src/devtools/status.ts`, serta dokumentasi. Kalau
  `CUSTOM_BASE_URL` atau `CUSTOM_MODEL` kosong: console menulis
  `[provider] CUSTOM_BASE_URL dan CUSTOM_MODEL kosong...`, server **tetap hidup** dan
  `/healthz` tetap `ok`, lalu tiap pesan gagal dengan pesan yang menyebut env yang kurang.
  Terbukti di folder terpisah: peringatan muncul, server listening. `jalankan-semua-uji.cmd`
  tetap **1582 cek lolos / 0 gagal / 6 dilewati**.
- **Bug lama `JALANKAN.cmd` ditemukan saat itu.** Pengecekan "API key belum diisi"
  **tidak pernah bekerja**: `set "VAR=!VAR: =!"` mengubah nilai kosong menjadi satu spasi,
  sehingga `if not defined VAR` tidak pernah menyala. Bug ini ada sebelum perubahan
  provider (termasuk untuk `DEEPSEEK_API_KEY`) dan berarti user tidak pernah melihat
  peringatan walau `.env`-nya kosong. Sekarang memakai `if "!VAR!"==""` tanpa trim, diuji
  pada 4 kasus: lengkap, model kosong, key kosong, dan semua kosong.

### Diagnosa Telegram + blokir antrean — DIPERBAIKI (2026-12-05)

Laporan lengkap: `artifacts/2026-12-05-diagnosa-telegram-antrean.md`.

- **Log baileys `Timed Out` / `unexpected error in 'init queries'` BUKAN penyebab.** Baileys
  menangkapnya dengan `.catch(... onUnexpectedError(...))`; socket tetap terbuka. Putus
  sungguhan ditandai `[wa] terputus (kode n)`. Aman diabaikan.
- **Blokir antrean kirim — SUDAH DIPERBAIKI.** `ambilOutbox` dulu mengambil 20 baris tertua
  tanpa melihat transportnya, jadi baris tujuan mati (mis. sisa `tg:`) menghabiskan jatah dan
  menahan pesan lain. Sekarang `ambilOutbox(batas, pola)` menyaring di SQL dengan
  `polaTujuanSiap()` (`src/kirim/transport.ts`), dan `prosesAntrean` memakai penyaringan itu.
  Baris tujuan mati tidak lagi memakan jatah 20; saat transportnya pulih, barisnya tetap
  terkirim (tidak dibuang). Uji regresi baru: `test/uji-antrean-blokir.mjs` (14 cek), termasuk
  reproduksi perilaku lama.
- **Parser flag Telegram — moot.** `src/channels/telegram.ts` sudah **dihapus** bersama channel
  Telegram, jadi tidak ada lagi `telegramAktif()` yang perlu diparse. Temuan lama (nilai aneh
  diam-diam mematikan channel, allowlist kosong tetap polling) dicatat sebagai riwayat di
  `artifacts/2026-12-05-diagnosa-telegram-antrean.md`; kodenya tidak ada lagi.
- **`.env.example` + `ENV-CONTOH.txt` dipisah wajib/opsional.** Hanya **5 baris aktif**
  (`CUSTOM_BASE_URL`, `CUSTOM_API_KEY`, `CUSTOM_MODEL`, `WA_PAIRING_NUMBER`, `WA_DEV_NUMBER`);
  sisanya komentar satu baris. Semua baris `TELEGRAM_*` sudah dibuang.
- **Status gate:** `DEVTOOLS_ENABLED` tetap satu-satunya saklar devtools; devtools hanya
  untuk `WA_DEV_NUMBER` (`devJid(jid)`).
- **Uji:** `jalankan-semua-uji.cmd` **1633 cek lolos / 0 gagal / 6 dilewati** di 27 berkas
  pada saat itu. Sesudah Telegram dihapus: **1607 cek / 0 gagal / 6 dilewati** di 26 berkas
  (`uji-telegram-polling.mjs` dan `uji-telegram-flag.mjs` hilang, `uji-backup-kirim-wa.mjs`
  masuk).
- **Belum diuji:** panel.

## Perbaikan JID `@lid` (Sesi 1 backup v2, 2026-12-05)

Rencana: `artifacts/2026-12-05-rencana-backup-v2.md`. Sesi 2 (kirim tiap 2 jam + impor
`.abk`) **belum dikerjakan**.

- **Akar masalah:** di panel, WhatsApp mengirim `remoteJid` = `<angka>@lid` (Linked ID,
  bukan nomor telepon). `devJid()` tidak pernah cocok -> `admin` di `src/agents/agent.ts`
  `false` -> seluruh tool admin (backup + devtools) tidak dipasang, model mengarang
  jawaban. `WA_DEV_NUMBER` dan jalur kirim sudah benar (teks `[BACKUP]` sampai).
- **Perbaikan (A):** fungsi baru `identitasPesan()` di `src/channels/whatsapp.ts`.
  `remoteJid` berakhiran `@lid` + `key.senderPn` ada -> identitas `<senderPn>@s.whatsapp.net`
  (akhiran perangkat `:12` dibuang). Tanpa `senderPn` -> tetap `@lid`, tanpa menebak.
  `devJid()` **tidak** dilonggarkan. Balasan tetap ke `remoteJid` asli: `Gabungan` sekarang
  membawa `balas` (JID asli, untuk `antreKirim`/indikator mengetik) di samping `jid`
  (identitas, untuk arsip + id percakapan). Ini juga menjaga `pengguna.jid`, `karyawan.jid`,
  dan `profil` tidak terpecah dua bentuk.
- **B (log boot):** `logNomorDev()` di `src/notifikasi.ts` dipanggil `src/app.ts`:
  `[dev] nomor dev: 62812****789` (4 digit tengah disamarkan) atau
  `[dev] WA_DEV_NUMBER kosong; fitur admin tidak aktif`. Nomor utuh tidak pernah dicetak.
- **C (ukuran):** `ukuranTeks()` di `src/backup/paket.ts` — di bawah 1 MB jadi `312 KB`,
  bukan `0.0 MB`. Dipakai `src/backup/jadwal.ts`, `src/tools/backup.ts` (field
  `ukuran_teks`), dan alasan tolak di `src/backup/kirim-wa.ts`.
- **D (instruksi):** satu baris di blok admin `src/agents/agent.ts`: `.abk` = ZIP
  terenkripsi AES-256-GCM, dibuka dengan `BACKUP_PASSPHRASE`, bukan berkas rusak; berkas
  manual bisa dikirim hari apa pun.
- **Uji:** `test/uji-jid-lid.mjs` (baru, **21 cek**), terdaftar di
  `test/jalankan-semua-uji.cmd`. Hasil penuh: **1628 cek LULUS / 0 GAGAL / 6 DILEWATI /
  27 berkas** (baseline 1607 + 21). Build sukses, `boot.mjs` + `/healthz` = 200 dengan
  baris `[dev]` benar, `pack.cmd` -> `artifacts/pterodactyl-upload-2026-12-05.zip`
  502,2 KB / 15 entry. Laporan: `artifacts/2026-12-05-backup-lid.md`.
- **Belum diuji di panel.** Yang harus dicek user: (1) baris `[dev] nomor dev:` di console
  panel, (2) chat "buat backup paket ringkas sekarang" -> berkas `.abk` benar-benar masuk
  WhatsApp.

## Reset keras + devtools (status Sesi 2 devtools)

- **Reset keras:** `src/backup/reset.ts` + `reset-boot.mjs`. Yang hilang: seluruh isi
  `data/`. `auth_state/` **tidak pernah** disentuh.
- **Empat lapis:** hanya nomor dev -> frasa literal `HAPUS SEMUA DATA` -> kode 6 angka
  10 menit dari `rencana_reset` (menampilkan apa yang akan hilang) -> backup mode
  `lengkap` **wajib dan harus lolos verifikasi**; gagal = reset batal tanpa penanda.
  Plus batas 1x/24 jam (`data/ctl/reset-terakhir.json`).
- **Tidak memindahkan data saat hidup:** tool/endpoint hanya menulis
  `data/ctl/reset-diminta.json`. `reset-boot.mjs` (dipanggil `boot.mjs` sebelum
  `dist/server.mjs`) me-rename `data/` -> `data.sampah-<stamp>/` **di samping** data/
  (rename ke subdirektori sendiri = `EINVAL`, sama seperti pemulihan), membuat `data/`
  kosong, mencatat laporan. Job `rawat-sampah` membuang folder itu setelah 7 hari.
- **Jalur non-model:** `POST /dev/reset` digerbangi `AGENT_TOKEN` + header
  `x-kode-reset`; tanpa `AGENT_TOKEN` endpoint mati (503).
- **Devtools (9 tool, hanya nomor dev, `DEVTOOLS_ENABLED=true`):** `status_sistem`,
  `diagnosa`, `rencana_reset`, `reset_data`, `restart_server`, `batal_restart`,
  `matikan_server`, `jalan_job`, `bersihkan_berkas`.
- **Diagnosa tidak pernah mengembalikan nilai env**, hanya nama env yang terisi.
- **Hitung mundur tertulis:** `data/ctl/aksi.json`, bukan hanya `setTimeout`. Proses
  yang mati di tengah hitung mundur **membatalkan** aksinya saat boot berikutnya
  (`jaga-boot.mjs` memindah ke `aksi-batal.json`, app memberi tahu dev).
- **Penjaga boot-loop:** `data/ctl/boot.json {terakhir, beruntun}`. Hidup < 90 dtk lalu
  mati -> `beruntun++`; `>= 3` -> restart/matikan ditolak untuk boot itu + console
  `[dev] boot loop terdeteksi`.
- **Batas laju** (`src/laju.ts`, `data/ctl/laju.json`, jendela 1 jam): backup 20,
  pulihkan 3, restart 5, matikan 5, bersihkan 5. Reset otomatis membuangnya.
- **Bersihkan berkas:** pratinjau dulu (tidak menghapus apa pun) + kode 10 menit; hanya
  `data/masuk` dan `data/ekspor` yang lebih tua dari N hari, path diperiksa.
- **Sengaja TIDAK dibuat:** tool pengubah `.env`, tool shell bebas.
- **Bukti:** `uji-reset.mjs` 52 cek + `uji-devtools-aksi.mjs` 55 cek. Total
  `jalankan-semua-uji.cmd` **1536 cek lolos / 0 gagal / 6 dilewati** (22 berkas).
  Laporan: `artifacts/2026-12-05-sesi-2-reset-devtools.md`.
- **Belum diuji di server maupun lewat WhatsApp sungguhan.**

## Jadwal pengingat upah (Paket A, 2026-12-06)

- Dua jenis jadwal baru di `src/buku/jadwal.ts`: **`pengingat_absensi`** (bawaan 17:00) dan
  **`pengingat_gaji`** (bawaan tanggal 25 pukul 09:00). **Tanpa migrasi**, tanpa menyentuh
  `gaji.ts`/`db.ts`: tanggal jatuh tempo disimpan di kolom `opsi` JSON (`{"format":[],"tanggal":25}`).
- Keduanya **hanya membaca** lalu mengirim satu pengingat lewat antrean kirim; tidak menulis
  absensi dan **tidak** memanggil `jalankan_gaji`/`konfirmasi_gaji` (dibuktikan: jumlah baris
  `payroll` dan `jurnal` tidak bertambah).
- `pengingat_absensi` menyebut hanya karyawan buku itu yang belum punya catatan hari tersebut,
  dan diam kalau semua sudah tercatat. `pengingat_gaji` diam kalau tanggal bukan jatuh tempo
  atau payroll periode itu sudah final. Keduanya diam kalau `BUKU_GAJI` mati.
- Deskripsi + picklist `jadwalkan_laporan` (`src/tools/buku-admin.ts`) dan satu kalimat di
  `src/agents/instruksi-buku.ts` ikut diperbarui.
- Bukti: `test/uji-jadwal-gaji.mjs` **46 cek**, suite **1834 LULUS / 0 GAGAL / 6 DILEWATI**
  (log: `artifacts/suite-jadwal-upah.log`). **Belum diuji di panel.**

## Yang sudah terbukti

| Uji | Hasil |
|---|---|
| `npm install` di server setelah `allow-git=all` | 359 paket, 7 advisory (3 moderate, 4 high) |
| Server start | `[flue] Server listening on http://localhost:5010` |
| `GET /healthz` lokal | `ok` |
| `POST /agents/agent/<id>` lokal | `202` + `submissionId` |
| `GET /agents/agent/<id>` lokal | pesan tersimpan; settlement gagal karena API key kosong |
| Build `vite build` | sukses; import runtime hanya dependency produksi |
| QR `qrcode-terminal` | blok Unicode, tanpa ANSI, 200-300 karakter -> 55-63 kolom |
| Zip upload | entry `/`, 11 entry, `dist/` 6 file |
| `web_search` lokal | DuckDuckGo HTML: 3-11 hasil relevan, ~1-4 detik per kueri (implementasi lama) |
| `web_fetch` lokal | halaman HTML/teks/JSON -> teks; 200 + judul + potong di batas karakter (implementasi lama) |
| `web_fetch` + Jina (nyata) | `r.jina.ai/https://example.com` -> `status 200`, `judul: Example Domain`, isi Markdown, `dipotong` sesuai batas |
| Parser Jina (stub, tanpa jaringan) | `test/uji-jina.mjs`: 24 cek lolos - URL `s.jina.ai`+encode, header `Authorization`/`X-Retain-Images`, pemecahan `[n] Title/URL Source/Description`, cadangan JSON, 401/422 -> `catatan`, URL invalid & `ftp://` ditolak tanpa panggilan jaringan |
| Tanpa `JINA_API_KEY` | `web_search` -> `hasil: []` + catatan jelas (tanpa memanggil jaringan); `web_fetch` -> peringatan lalu jalan anonim |
| Field `keadaan` | 7 kasus klasifikasi lolos: 402 saldo habis -> `kuota_habis`, 401 kredit -> `kuota_habis`, 429 rate limit -> `dibatasi`, 429 kuota -> `kuota_habis`, 403 blokir -> `situs_menolak`, 404 -> `halaman_tidak_ada`, 500 -> `gangguan` |
| Instruksi "tidak ada sinyal" sampai ke model | prompt sistem memuat aturan sinyal + larangan sebut kuota |
| Indikator mengetik | 5 cek lolos: `composing` saat mulai, `paused` saat selesai, interval berhenti, `selesai()` idempoten, error presence tidak melempar |
| `duplikat-workspace.cmd` | klon `klien-uji`: **1044 file, 13,06 MB**; 0 `node_modules`/`.git`/`auth_state`/`dist` |
| `duplikat-workspace.cmd -IkutkanRahasia` | mode cadangan: `.env` + `auth_state/` ikut, `node_modules` tidak |
| Alur tool end-to-end | stub model -> `web_search` -> `web_fetch` -> jawaban; settlement `completed` |
| Jalur gagal `web_fetch` | URL salah, `ftp://`, dan `image/png` -> `teks: ""` + `catatan`, tanpa crash |
| Gambar masuk (vision nyala) | `CUSTOM_VISION=true` -> model menerima 1 blok gambar, 0 placeholder |
| Gambar masuk (vision mati) | gambar jadi `(image omitted: model does not support image input)`, bukan error |
| Gambar tanpa caption | `body: ""` + `attachments` diterima `202` |
| Gambar > 14 MiB base64 | ditolak runtime `400 invalid_request` (batas framework) |
| Rename app -> `agent` | build sukses; tool dan gambar tetap jalan; `pack.cmd` -> 11 entry, exit 0 |
| Reply WhatsApp (fungsi) | 7 kasus: reply teks, gambar, caption, stiker, bukan reply, tanpa `quotedMessage`, caption+reply |
| Reply end-to-end | konteks kutipan sampai ke model apa adanya di `body`; `kind: 'user'` tidak berubah |
| Jalan lokal (`npm start`) | server hidup, `healthz` -> `ok`, QR WhatsApp tampil |
| Konsumsi resource | ~105-108 MB RAM, `dist/` 232 KB, CPU ~4 s saat start |
| `JALANKAN.cmd` (double-click) | alur penuh lolos: cek env -> sync -> build -> start -> `healthz` `ok` |
| Model dengan config user | `CUSTOM_MODEL=openai/gpt-6-luna` -> `outcome: completed`, jawaban benar |
| Paket upload disimulasikan | ekstrak ke folder bersih -> `SERVER_PORT=8080` + `npm start` -> `healthz` `ok` |
| Gambar dibaca model (vision) | PNG merah -> "Merah"; PNG biru -> "Biru" |
| Vision default aktif | gambar diterima tanpa menyetel `CUSTOM_VISION` di env |
| Cache gambar untuk balasan | 4 kasus lolos: cache kosong, tersimpan, balas gambar ada/tidak di cache |
| Batas cache | 25 gambar masuk -> cache berhenti di 20 |
| **`db.ts` dibuat otomatis** | Flue 3: folder `data/agents/` + satu berkas `.sqlite` per percakapan muncul saat boot; tanpa setup panel. (Flue 2: `data/flue.db`) |
| **`agent.db` dibuat otomatis** | `data/agent.db` dibuat saat modul memori pertama dipakai |
| **Tool `ingat`** | model memanggil -> `{"tersimpan":2,"total_catatan":2}`; fakta tersimpan per JID |
| **Fakta menimpa, bukan menumpuk** | `kota: Bandung` lalu `kota: Jakarta` -> 1 baris `kota: Jakarta` |
| **Memori masuk prompt** | percakapan berikutnya: `catatan_di_prompt=true` |
| **Tool `cari_arsip`** | FTS5 per JID: `{"jumlah":1,"total_arsip":2}` untuk kueri "warna brand" |
| **Arsip terpisah antar user** | kueri user A tidak mengembalikan pesan user B |
| **Tool `minta_hapus`** | status `menunggu`, ID `H-xxxx`; outbox berisi rincian untuk dev |
| **Tool admin hanya untuk dev** | user biasa: `tool_admin=-`; nomor dev: 4 tool admin terpasang |
| **Persetujuan dev menghapus data** | `putuskan_permintaan` -> `fakta_terhapus:2, arsip_terhapus:2`; setelah itu `catatan_di_prompt=false` dan `cari_arsip` -> `jumlah:0` |
| **Penolakan tidak menghapus** | status `ditolak`, data tetap (terbukti lewat uji modul) |
| **Dedupe galat** | galat sama 3x -> 1 baris dengan `ulangan=3`; `ringkasGalat` menjumlahkan |
| **Laporan galat ke outbox** | settlement gagal -> 1 pesan `[GALAT]` (bukan 5), isi sebab asli (`ECONNREFUSED`), nomor disamarkan |
| **Galat per-turn tidak membanjiri** | 4 turn error -> hanya dicatat + `console.warn`, tidak masuk outbox |
| **Token route** | tanpa header -> `401`; dengan `Bearer` -> `202` |
| **Migrasi skema** | DB lama tanpa kolom `ulangan`/`kunci` tetap terbaca; kolom ditambah otomatis |
| **Jadwal 4 job** | `galat-harian`, `permintaan-hapus`, `rawat-db`, `laporan-mingguan` jalan; kunci harian tersimpan |
| **Tool pengingat buatan user** | `jadwalkan`/`daftar_jadwal`/`batal_jadwal` terpasang untuk JID WhatsApp; aturan jadwal + "Waktu sekarang" WIB masuk instruksi |
| **Parser waktu WIB** | `test/uji-jadwal.mjs`: 30 cek lolos - "YYYY-MM-DD HH:mm" dibaca WIB (bukan jam server), offset dihormati, 31 Februari & jam 25:00 ditolak |
| **Waktu lampau** | pengingat sekali ditolak dengan alasan; pengingat harian/mingguan dimajukan ke periode berikutnya |
| **Batas pengingat** | 20 pengingat aktif diterima; ke-21 ditolak dengan alasan |
| **Isolasi pengingat** | user lain tidak melihat dan tidak bisa membatalkan pengingat orang lain |
| **Pengingat jatuh tempo** | `e2e-jadwal.mjs` (model stub): tugas di `tugas` -> job jadwal -> `outbox` -> diterima tujuan chat; status `selesai` |
| **Pengingat berulang** | harian yang jatuh tempo dijadwalkan ulang ke masa depan, tetap `menunggu`, terkirim dua kali |
| **Isi pengingat dari model** | pesan disusun model lewat percakapan internal `jadwal-tugas-*`; kalau model gagal, instruksi asli user yang dikirim |
| **Chat tidak ikut menggantung** | model pengingat sengaja dibuat lambat 8 detik: pesan user tetap dijawab dalam ~1,2 detik |
| **Batas waktu balasan** | kirim + baca dibatasi 4 menit; lewat batas, percakapan dilepas, indikator "mengetik" berhenti, kegagalan dicatat (tidak ada balasan template) |
| **Format waktu longgar** | "19:30", "jam 19.30", "03/12/2026 19:30", detik, dan akhiran "WIB" diterima; teks seperti "besok pagi" tetap ditolak dengan alasan |
| **Memori utuh setelah perubahan jadwal** | `test/e2e-memori.mjs`: 33 cek lolos - tool memori terpasang untuk user, admin hanya untuk dev, fakta tersimpan, catatan masuk prompt, hapus disetujui benar-benar menghapus fakta + arsip |
| **Fakta menimpa** | `test/uji-memori.mjs`: kunci sama menimpa, nilai kosong diabaikan, hapus satu kunci vs semua, batas 80 fakta |
| **Arsip FTS terisolasi** | kueri user A tidak mengembalikan pesan user B; kueri tanpa kata tidak error |
| **Antrean dev benar-benar mengirim** | pengirim palsu dipanggil dengan JID dev; gagal kirim menaikkan `percobaan` tanpa menandai terkirim, percobaan ulang berhasil, pesan selalu gagal dilewati setelah 5 kali |
| **Laporan [GALAT] satu pesan** | model 500 -> 1 pesan `[GALAT]` ke dev; galat sama berikutnya hanya menambah `ulangan` |
| **`lihat_galat` dan `kirim_ke_dev`** | keduanya jalan untuk nomor dev; hasil terbaca di tool |
| **Catch-up saat boot** | job yang jadwalnya sudah lewat tetap jalan sekali setelah runtime siap (tunda 5 detik) |
| **Jadwal memanggil model** | laporan mingguan lewat route HTTP -> model membalas -> masuk outbox |
| **Fallback model mati** | endpoint model tidak bisa dihubungi -> laporan tetap terkirim berisi angka apa adanya |
| **Percakapan internal bersih** | percakapan `jadwal-*`: `tool_memori=-; tool_admin=-` (tidak dapat tool user) |
| **Galat internal tidak jadi alert** | kegagalan model di percakapan `jadwal-*` hanya `console.warn`, tidak masuk outbox |
| **`sync.cmd` menjaga `data/`** | `/XD data` ditambahkan; database tidak terhapus saat sync |
| **Skema pembukuan** | `data/pembukuan.db` dibuat otomatis; 10 tabel inti + `user_version=1`; trigger baris jurnal/audit append-only |
| **COA + kategori** | 37 akun (3 akun kas) + 23 kategori; kas default 1101; seed idempoten |
| **Jurnal double-entry** | 9 transaksi uji balance (debit = kredit = Rp12.900.000); nomor `T-2026-000001`..`000009` |
| **Laporan teks** | setelah koreksi: masuk Rp10.900.000, keluar Rp2.400.000, laba bersih Rp3.500.000, kas Rp8.500.000, neraca balance |
| **Koreksi** | `T-2026-000003` Rp150.000 -> pembalik `B-...` + entri baru `K-...` Rp250.000; baris asli tidak berubah |
| **Arus kas** | operasi/pendanaan/investasi terpisah; saldo awal, kenaikan, saldo akhir cocok; selisih 0 |
| **Peran pembukuan** | pemilik 10 tool + instruksi; nomor asing 0 tool + instruksi "tidak terdaftar"; karyawan 0 tool |
| **Periode** | bulan tertutup menolak entri; buka kembali wajib alasan; audit mencatat tutup/buka |
| **Duplikat + idempotensi** | duplikat ditolak lalu bisa diizinkan; `kunci_unik` menulis satu jurnal saja |
| **Uji pembukuan** | `test/uji-buku.mjs`: 139 cek lolos; `test/e2e-buku.mjs`: 20 cek lolos (model stub) |
| **Build pembukuan** | `vite build` sukses (34 modul); `dist/server.mjs` 6,53 kB, provider ~212 kB |
| **Ukuran paket** | `dist/` ~250 KB, zip upload ~120 KB, tanpa dependency baru |
| **Tool Sesi 2** | `test/uji-buku-sesi2.mjs`: 153 cek - tambah_pengguna/daftar_pengguna (nomor dinormalkan, peran dijaga, pemilik ditolak, nomor invalid ditolak), lihat_usaha, status_setup (checklist wajib + disarankan), saldo_awal (multi-akun, modal otomatis, tolak hutang > aset, tolak akun beban, tolak saldo awal kedua), transfer_kas (biaya admin, akun sama ditolak), buku_besar (saldo normal kredit dihormati), daftar_jurnal, tutup/buka buku lewat tool, daftar_periode, periksa_buku, panduan_pembukuan, jadwal lewat tool, backup_sekarang |
| **periksa_buku pada buku rusak** | `test/uji-periksa-buku.mjs`: 15 cek - jurnal tanpa baris, jurnal tidak balance, pembalik yatim, transaksi dobel, saldo kas minus semuanya terdeteksi pada database terpisah |
| **Ekspor XLSX** | `test/uji-ekspor.mjs` (118 cek): XLSX dibuka **openpyxl**, sheet Ringkasan + Transaksi, nominal tersimpan sebagai angka (2.450.000 & 125.000) |
| **Ekspor PNG** | Dibuka **Pillow**: 1080 px, tinggi wajar, teks judul benar-benar tergambar (piksel terang di header), ringkasan tergambar (piksel gelap) |
| **Ekspor PDF** | pypdf: 1 halaman, teks berisi judul, nama usaha, periode, angka masuk/keluar, footer "Halaman 1 dari 1" |
| **Ekspor CSV** | UTF-8 BOM, pemisah `;`, angka mentah, nilai rupiah di kolom Tampilan |
| **Ekspor ZIP** | zipfile Python: tidak korup, 4 entri (xlsx/pdf/png/csv), semua entri > 0 byte, nama entri `/`, traversal dibersihkan |
| **Angka sama antar format** | ringkasan dokumen = hasil laporan teks; angka masuk/keluar/sisa muncul di CSV dan PNG |
| **Berkas keluar** | Path di luar `data/` ditolak, symlink keluar ditolak, traversal ditolak, file `.db` & folder backup ditolak, null byte ditolak, jenis tidak cocok ditolak, PNG > 5 MB & dokumen > 20 MB ditolak, file kosong ditolak |
| **Retry berkas** | Pengirim gagal sekali -> baris TIDAK ditandai terkirim, `percobaan` naik; setelah pulih, semua berkas terkirim dan antrean kosong |
| **Jadwal buku** | `test/uji-jadwal-buku.mjs` (59 cek): registry menolak jenis karangan, jam WIB dibaca benar, rekap 20:00 terkirim **sekali**, kunci menahan percobaan kedua & catch-up & pemanggilan manual, tidak jalan di luar jendela toleransi, catch-up menjalankan edisi terlewat, lampiran PNG+PDF masuk antrean, gagal 3x mematikan jadwal + lapor dev, `BUKU_ENABLED=false` menghentikan jadwal |
| **Backup/restore** | `test/uji-backup.mjs` (35 cek): VACUUM INTO menghasilkan SQLite utuh; restore ke folder bersih -> jurnal/baris/audit/akun/kategori/pengguna sama, debit=kredit, saldo kas sama, `user_version` ikut, database hasil restore bisa dipakai aplikasi dan tetap bersih; retensi menyisakan 30; backup & `auth_state` ditolak sebagai berkas keluar |
| **Uji panel (build produksi)** | `test/uji-panel.mjs` (32 cek): `boot.mjs` + `SERVER_PORT` hidup, `BUKU_ENABLED=false` mematikan pembukuan dan tidak membuat DB, dengan flag nyala alur setup → saldo awal → transfer → periksa → ekspor PNG → jadwal jalan lewat HTTP, `JADWAL_UJI=buku-rekap-harian` menjalankan rekap saat boot, restart mempertahankan data & tool |
| **Total uji pembukuan (sesudah Sesi 5)** | **1036 cek, 0 gagal, 0 dilewati** lewat `test/jalankan-semua-uji.cmd` (12 berkas) |
| **Total uji pembukuan (sesudah Sesi A revisi UX)** | **1039 cek, 0 gagal, 0 dilewati** lewat `test/jalankan-semua-uji.cmd` (12 berkas) |
| **Sesi B: setup satu langkah** | `test/uji-setup-satu-langkah.mjs` 36 cek: `atur_usaha` nama saja (37 akun, tanpa jurnal), `atur_usaha` + `saldo_awal` 750.000 -> satu jurnal `saldo_awal` balance (debit = kredit 750.000, Kas 1101 = 750.000, Modal 3101 = 750.000), saldo awal kedua ditolak `sudah_ada`, nominal 0/-5000 ditolak dan **buku di-rollback** (0 usaha), panggilan kedua memperbarui (tetap 1 usaha), nomor lain ditolak, `akun_kas: 'Bank'` masuk ke 1102, saran `status_setup` satu kalimat tanpa nama tool |
| **Sesi B: aturan prompt** | 3 sidik baru di `stub-buku.mjs` (`setup_satu_langkah`, `setup_larang_tanya`, `setup_dua_hal`) terbukti ada di system prompt sebelum buku dibuat; `setup_satu_langkah` juga sesudah buku dibuat |
| **Total uji pembukuan (sesudah Sesi B, 13 berkas)** | **1032 cek lolos, 0 gagal, 6 dilewati** di mesin tanpa Python (baseline 996 + 6 dilewati). Di mesin ber-Python angkanya 1038 |
| **Sesi C: faktur utang/piutang** | `test/uji-faktur.mjs` 63 cek: faktur utang 5jt -> Kas 1101 **tetap** 20jt, Persediaan 1301 = 5jt, Hutang 2101 = 5jt; faktur piutang 3jt -> Kas tetap 20jt, Piutang 1201 = 3jt, Penjualan 4101 = 3jt; pelunasan utang -> Kas 15jt, Hutang 0; pelunasan piutang -> Kas 18jt, Piutang 0; pelunasan kedua ditolak `faktur_sudah_lunas`; `kunci_unik` idempoten; periode tertutup menolak faktur & pelunasan; kategori tidak dikenal memberi `pilihan`; pelunasan yang membuat kas minus ditahan `saldo_minus` |
| **Total uji pembukuan (sesudah Sesi C, 14 berkas)** | **1096 cek lolos, 0 gagal, 6 dilewati** di mesin tanpa Python (baseline 1032 + 6 dilewati). Naik 64 dari Sesi B |
| **Skema faktur** | `user_version = 4`; tabel `faktur` dibuat otomatis; tabel Sesi 1/2/3 tetap ada dan terbaca; tidak ada akun/kategori seed baru |
| **Skema gaji** | `user_version = 3`; 7 tabel gaji dibuat otomatis; tabel Sesi 1/2 tetap ada dan terbaca |
| **Neto 3 karyawan** | `test/uji-gaji.mjs` 165 cek: Budi Rp5.140.118, Siti Rp3.640.000, Andi Rp6.570.000 — **cocok dengan hitungan manual terpisah** |
| **Pratinjau tidak menulis** | `jalankan_gaji` tidak membuat baris `payroll` maupun jurnal; hanya membaca |
| **Jurnal gaji balance** | Debit = kredit; Hutang Gaji = total neto; Hutang Pajak = total PPh 21; Piutang Karyawan = potongan pinjaman |
| **Akun gaji tidak mengubah seed** | `atur_usaha` tetap 37 akun; `1202`/`2106` baru dibuat saat gaji pertama dipakai (jadi 39) |
| **Gaji final tidak bisa diulang** | `konfirmasi_gaji` kedua ditolak `sudah_final`; gaji final dibaca ulang, bukan dihitung ulang |
| **Potongan pinjaman** | Cicilan memotong neto dan **mengurangi sisa pinjaman**; pinjaman lunas berubah status |
| **Slip hanya ke nomor terverifikasi** | `kirim_slip` menolak `belum_terverifikasi` dan `nomor_belum_ada`; setelah verifikasi, berkas masuk antrean ke JID karyawan |
| **Slip tanpa rekening** | Isi dokumen, teks tool, dan audit diperiksa: nomor rekening tidak muncul di mana pun |
| **Slip bisa dibuka** | pypdf: judul, nama, periode, bruto Rp5.760.118, neto Rp5.140.118, kata "estimasi"; Pillow: PNG 1080 px |
| **Verifikasi kode** | Kode hanya di outbox (tidak di hasil tool); kode salah menurunkan sisa percobaan; kode benar menaikkan `terverifikasi`; jeda 60 detik menahan permintaan beruntun |
| **Gerbang peran gaji** | Admin tidak dapat `konfirmasi_gaji`/`kirim_slip`/`catat_pinjaman`; karyawan tidak dapat `jalankan_gaji`/`daftar_karyawan`; nomor asing tidak dapat apa pun |
| **`BUKU_GAJI` terpisah** | `BUKU_GAJI=false` -> tidak ada tool gaji dan blok gaji tidak masuk prompt; gaji tidak menyala kalau `BUKU_ENABLED=false` |
| **Gaji lewat model (stub)** | `e2e-gaji.mjs` 46 cek: tambah karyawan -> absensi -> pratinjau -> finalisasi -> verifikasi -> kirim slip, semuanya lewat HTTP + model stub |
| **Regresi lintas fitur** | Dijalankan ulang setelah Sesi 3: `uji-jina` 39, `uji-typing` 6, `uji-jadwal` 38, `uji-memori` 21, `e2e-memori` 33, `e2e-jadwal` 23 — semua lolos. **Total 969 cek, 0 gagal.** |
| **Uji tanggal relatif** | `uji-jadwal.mjs` tidak lagi menulis tanggal mati; waktu dihitung dari `Date.now()` supaya tidak busuk (time-rot) di sesi berikutnya |
| **Build Sesi 2** | `vite build` sukses (46 modul); `exceljs`/`pdfkit`/`sharp` menjadi **import eksternal**, bukan di-bundle (wajib untuk `sharp` yang native) |
| **Sesi 4: jurnal penjualan HPP** | `test/uji-hpp.mjs` 70 cek: 4 baris (Kas debit 2.750.000, Penjualan kredit 2.750.000, HPP debit 2.100.000, **Persediaan kredit 2.100.000**), Kas +2.750.000, Persediaan -2.100.000, laba kotor & laba bersih 650.000, neraca balance, tidak ada baris yang mengkredit Kas |
| **Sesi 4: hpp = 0** | `catat_penjualan` tanpa HPP menulis **dua baris** saja; Persediaan tidak berubah |
| **Sesi 4: hpp > omzet** | Rugi tetap dicatat, `peringatan` berisi "rugi Rp400.000", jurnal tetap 4 baris dan balance |
| **Sesi 4: persediaan minus** | Penjualan yang membuat Persediaan minus tetap dicatat dengan `peringatan` (bukan penolakan) |
| **Sesi 4: idempotensi penjualan** | `kunci_unik` sama -> satu jurnal, nomor sama, Persediaan hanya berkurang sekali |
| **Sesi 4: validasi penjualan** | Periode tertutup ditolak; kategori beban ditolak untuk penjualan; akun kas asing ditolak; tanggal mustahil ditolak; nomor asing ditolak |
| **Sesi 4: saldo minus** | `catat_transaksi` yang membuat kas minus -> `kode: saldo_minus`, **tidak tersimpan**, `saldo_sebelum`/`saldo_sesudah` dikembalikan; setelah `izinkan_saldo_minus: true` baru tersimpan |
| **Sesi 4: batch atomik** | `test/uji-batch-karyawan.mjs` 112 cek: satu baris salah -> `baris_tidak_valid`, **nol tersimpan** (dua baris yang benar tidak ikut masuk) |
| **Sesi 4: konflik nama** | `sudah_ada` ("Budi Santoso"), `mirip` ("Budi" vs "Budi Santoso"), `dobel_di_kiriman`, `nomor_sama` semuanya ditolak tanpa `konfirmasi_timpa`; gaji lama tidak berubah; setelah konfirmasi baru ditimpa |
| **Sesi 4: ringkasan batch** | `jumlah`, `jumlah_tersimpan`, `total_gaji_pokok` (15.000.000), `total_tunjangan` (1.500.000), daftar `konflik` — semuanya dihitung tool |
| **Sesi 4: impor CSV/XLSX** | CSV `;` dan `,` (nama berkutip utuh "Hartono, S.Pd"), XLSX via ExcelJS (sel angka, sel teks "3.900.000", sel Date), pratinjau **tidak menyimpan**, `simpan: true` baru menyimpan, tanggal mustahil dilaporkan sebagai baris gagal |
| **Sesi 4: keamanan impor** | `berkas_id` traversal (`../../etc/passwd.csv`), path absolut, berkas milik chat lain, `.exe`, > 5 MB, dan berkas kosong semuanya ditolak |
| **Sesi 4: model sungguhan (HTTP)** | `uji-model-nyata-hpp.mjs`: penjualan 2.750.000/HPP 2.100.000 -> **Kas 10.000.000 -> 12.750.000**, **Persediaan 5.000.000 -> 2.900.000**, satu jurnal baru, debit = kredit 19.850.000, laba kotor 650.000, neraca balance |
| **Sesi 4: model sungguhan batch** | `uji-model-nyata-batch.mjs`: 3 karyawan sekaligus, konflik "Budi" dibalas model dengan pertanyaan (nol tersimpan), CSV dari chat dipratinjau lalu disimpan, `saldo_minus` **ditanyakan** model dan transaksi tidak tersimpan |
| **Sesi 4: model sungguhan + foto** | `uji-model-nyata-foto.mjs`: model membaca foto, mengulang nama+angka, minta konfirmasi, **nol tersimpan**; setelah setuju 3 karyawan tersimpan dengan angka tepat |
| **Total uji pembukuan** | **1036 cek, 0 gagal, 0 dilewati** lewat `test/jalankan-semua-uji.cmd` (12 berkas) |
| **Sesi 4: sebelum vs sesudah** | `bukti-sebelum-sesudah-hpp.mjs`: Kas 10.650.000 vs 12.750.000, Persediaan 5.000.000 vs 2.900.000, **total aset & neraca balance sama** — membuktikan bug tidak terlihat dari balance |
| **Sesi 5: teks ekspor tanpa "antrean"** | `uji-ekspor.mjs`: teks hasil tool = `"Rekap Harian 15 November 2026 sedang dikirim sebagai PDF (2 KB). ... Nama berkasnya ....pdf."` — tidak memuat antrean/outbox/queue, menyebut judul + format + ukuran |
| **Sesi 5: nama berkas satu hari** | `periodeBerkas` satu hari -> `2026-11-15`; multi-hari tetap `2026-11-01_2026-11-15`; sebulan penuh tetap `2026-11`; `rekap_harian`/`neraca` tetap tanggal; `dokumenDaftarJurnal` -> `Daftar-Jurnal_2026-11-15_Toko-Ekspor` |
| **Sesi 5: chart di XLSX** | `uji-ekspor.mjs`: laba_rugi, neraca, arus_kas bergambar; rekap_harian & buku_besar **tanpa** gambar. openpyxl membuka `Ringkasan` -> `_images` = 1 gambar `png 720x300` |
| **Sesi 5: chart kosong** | `chartDonut([])`/`chartDonut([{nilai:0}])`/`chartBar([{nilai:0}])` mengembalikan `undefined` — tidak ada gambar di XLSX-nya |
| **Sesi 5: model sungguhan (HTTP)** | `uji-model-nyata-ekspor.mjs`: model menjawab "Laporan **Daftar Jurnal** untuk **4 Desember 2026** ... sedang dikirim. Nama file: Daftar-Jurnal_2026-12-04_Toko-Sinar-Jaya.xlsx" — judul benar, tanpa kata antrean, bukan "laporan hari ini"; XLSX laba rugi berisi 1 gambar 720x300 (donut "Komposisi beban", Total Rp1.625.000) |
| **Sesi A: aturan balasan sampai ke prompt** | `e2e-buku.mjs` 3 cek baru: 16 potongan aturan (format tebal satu bintang, larangan `**`/`#`/tabel, struktur inti/rincian/penutup, larangan basa-basi, larangan ulang angka, satu pertanyaan, pemandu 1 dan 3 langkah, larangan jargon) terdeteksi di system prompt **sebelum** dan **sesudah** buku dibuat |
| **Sesi A: larangan jargon di blok "belum ada"** | 7 aturan inti termasuk jargon PKP masuk prompt saat usahanya belum dibuat — blok yang dulu membuat bot menanyakan PKP + jenis usaha + nama sekaligus |
| **Sesi 1 devtools: paket backup** | `uji-backup-paket.mjs` 63 cek: 3 DB disalin konsisten (`VACUUM INTO`), manifest sha256, verifikasi menolak paket diubah dan entri tak tercatat, `lengkap` tanpa passphrase ditolak, `folder` tanpa `auth_state`, retensi tidak menghapus paket terbaru, `buatTujuan` hanya mengenal `lokal` |
| **Sesi 1 devtools: pemulihan** | `uji-backup-pulih.mjs` 42 cek: kode 6 angka 10 menit terikat sha256+JID, sekali pakai, staging di `data/restore/<stamp>/`, database hidup **tidak** disentuh sampai boot |
| **Sesi 1 devtools: autobackup** | `uji-backup-jadwal.mjs` 47 cek: jendela 02:00/02:30/03:00/04:00, kunci periode tidak dobel, catch-up saat boot, disk < 500 MB membatalkan, `.tmp-*` basi dibuang, `pulihkan-boot.mjs` menukar data dan mengembalikan data lama saat gagal |
| **Backup keluar lewat WhatsApp** | `uji-backup-kirim-wa.mjs` 31 cek: hanya `backup-ringkas-*` diterima; `lengkap` ditolak; path di luar `data/backup/` ditolak; batas 20 MB; tanpa `BACKUP_PASSPHRASE`/`WA_DEV_NUMBER` ditolak tanpa meninggalkan baris antrean; kabar harian masuk sebagai teks tanpa berkas |
| **Sesi 1 devtools: tool admin** | `uji-backup-tool.mjs` 34 cek: 4 tool menolak non-dev, 3 mode jalan, `BACKUP_ENABLED=false` menolak, alur rencana -> kode salah -> kode benar -> kode terpakai |
| **Sesi 2 devtools: reset keras** | `uji-reset.mjs` 52 cek: tanpa rencana ditolak; kode salah, JID lain, tanpa frasa, "ya", dan huruf kecil ditolak; backup `lengkap` tanpa passphrase -> `backup_gagal` **tanpa penanda**; siapkan menulis `reset-diminta.json` + kode sekali pakai; reset kedua <24 jam -> `batas_laju`; boot reset memindah `data/` ke `data.sampah-<stamp>/` sementara **`auth_state/creds.json` identik byte-per-byte** dan `laju.json` ikut ke sampah; `rawatSampah` hanya membuang >7 hari; stamp `../jahat` ditolak |
| **Sesi 2 devtools: hitung mundur + boot loop** | `uji-devtools-aksi.mjs` 55 cek: `boot.json` beruntun 0/1/2/3 lalu kembali 0 setelah jeda >90 dtk; `restart` menulis `aksi.json` (alasan, jatuh tempo), restart kedua `aksi_berjalan`, batal membersihkan; boot loop >=3 menolak restart **dan** matikan; alasan kosong ditolak; `mati.json` ditulis; aksi menggantung -> `aksi-batal.json` lalu dilaporkan tepat sekali; batas laju 5/jam menolak yang ke-6 |
| **Sesi 2 devtools: bersihkan berkas** | `uji-devtools-aksi.mjs`: hapus tanpa pratinjau ditolak; pratinjau tidak menghapus; kode salah/kedaluwarsa tidak menghapus; hanya berkas >N hari di `data/masuk`+`data/ekspor` yang dihapus; berkas baru tetap |

## Yang belum terbukti

0. **Model di lokal sudah menjawab** (`openai/gpt-6-luna` lewat `api.vikey.ai`). Yang belum:
   pairing WhatsApp sungguhan dan uji di panel.
0a. **Job `backup-kirim` belum pernah jalan 2 jam di server panel**, dan pengiriman berkas
   `.abk` sungguhan ke WhatsApp dev belum terlihat. Yang terbukti lokal: pemilihan satu paket
   per putaran, `dasar` pada run pertama, `terlalu_besar`, batas 3 percobaan, dan restart tidak
   mengirim ulang (dibaca dari `backup_terkirim`). Yang belum: apakah WhatsApp menerima berkas
   20 MB, dan apakah `sendMessage` di panel benar-benar memicu `tandaiBackupTerkirim`.
0b. **Impor `.abk` dari WhatsApp sungguhan belum diuji.** Yang terbukti lokal: validasi nama/
   ukuran/kepala `BKP1`, simpan tanpa menimpa, muncul di `daftar_backup`, dan pemulihan NYATA
   lewat `pulihkan-boot.mjs` dengan jumlah baris tiap tabel sama dengan `manifest.ringkas_db`.
   Yang belum: unduhan `documentMessage` `.abk` sungguhan lewat baileys di panel.
0. `web_search`/`web_fetch` **belum diuji di server panel**: yang terbukti baru di lokal.
0a. **Kalimat "tidak ada sinyal" belum diuji dengan model sungguhan.**
0b. **Animasi "mengetik" belum terlihat di WhatsApp sungguhan.**
0b. **Gambar di WhatsApp belum diuji di server.**
0c. **Reply WhatsApp belum diuji dengan pesan asli.**
0d. **Memori, persetujuan, dan galat baru diuji dengan model stub**, bukan model sungguhan.
   Yang belum: apakah model sungguhan benar-benar memanggil `ingat` pada momen yang tepat, dan
   tidak memanggilnya berlebihan. Perlu diamati di panel.
0e. **Notifikasi ke dev belum pernah terkirim lewat WhatsApp sungguhan.** Yang terbukti baru:
   baris masuk `outbox` dan `pasangPengirim` dipanggil saat socket `open`.
0f. **Nomor dev di JID.** Kalau WhatsApp memakai LID, `628xxx@s.whatsapp.net` bisa tidak cocok
   dengan `remoteJid` sebenarnya. Perlu dicek saat pairing nyata; kalau tidak cocok, tool admin
   tidak akan terpasang untuk dev.
0g. **Jadwal di server panel** belum pernah berjalan 24 jam. Yang terbukti: job jalan lokal,
   kunci harian tersimpan, catch-up saat boot, dan laporan mingguan benar-benar lewat model
   (dengan stub). Yang belum: perilaku model sungguhan saat menyusun laporan.
0h. **Pengingat buatan user baru terbukti sampai `outbox`.** Yang belum diuji: pengiriman
   sungguhan ke WhatsApp (butuh pairing) dan apakah model sungguhan menghitung tanggal WIB
   dengan benar tanpa diberi contoh. Uji pertama setelah pairing: minta pengingat 2 menit lagi,
   tunggu, lalu pastikan pesannya masuk.
0i. **Gejala "tidak bisa balik lagi untuk chat" di panel belum direproduksi lokal.** Yang sudah
   dibangun: batas waktu kirim+baca 4 menit, log eksplisit bila turn selesai tanpa teks, dan
   batas 60 detik untuk model yang menyusun pengingat. Kalau masih terjadi, cari baris
   `[wa] agent tidak menyelesaikan balasan` atau `[GALAT]` di console panel.
0j. **Pembukuan belum diuji di panel/server.** Yang terbukti baru lokal dengan model stub.
0k. **Pembukuan belum diuji dengan model sungguhan lewat WhatsApp.** Yang **sudah** terbukti
   (Sesi 4): model sungguhan lewat **HTTP** memilih `catat_penjualan` untuk penjualan ber-HPP,
   memakai `tambah_karyawan_batch` untuk daftar sekaligus, membaca CSV dari chat, mengulang
   daftar dari foto sebelum menyimpan, dan menanyakan `saldo_minus` ke user. Yang belum:
   perilaku yang sama lewat pesan WhatsApp sungguhan (butuh pairing).
0k1. **Dokumen CSV/XLSX belum pernah benar-benar masuk lewat WhatsApp.** Yang terbukti:
   `simpanBerkasMasuk` + `impor_karyawan` bekerja saat berkas diletakkan di `data/masuk/`
   (uji unit dan uji model sungguhan), dan channel memanggil `simpanDokumenMasuk` untuk
   `documentMessage` CSV/XLSX saat `BUKU_GAJI` nyala. Unduhan media sungguhan belum diuji.
0k2. **Rate limit impor belum ada.** Satu user bisa mengirim banyak berkas; `data/masuk/`
   tumbuh tanpa pembersihan otomatis. Batas 5 MB dan 500 baris hanya menahan ukuran sekali baca.
0l. **Ekspor/file/channel/jadwal sudah ada (Sesi 2); gaji sudah ada (Sesi 3).** Laporan teks,
    XLSX, PDF, PNG, CSV, ZIP, dan slip gaji terbukti **lokal**; berkas terkirim lewat antrean
    setelah pengirim pulih (dibuktikan dengan pengirim palsu, **bukan** WhatsApp sungguhan).
0l1. **Gaji belum diuji di panel dan belum dengan model sungguhan.** Yang terbukti baru lokal
    dengan model stub. Belum terbukti: apakah model memilih karyawan, periode, dan nominal
    dengan benar pada percakapan nyata.
0l2. **Tarif BPJS/PPh 21 adalah angka estimasi, bukan aturan resmi.** `BPJS_KARYAWAN_BP` 4%,
    `BPJS_PEMBERI_BP` 10,24%, batas upah Rp10 juta, pembagi absensi 25 hari, dan pembagi lembur
    173 jam adalah **konstanta di `src/buku/gaji.ts`**. Pemilik bisa mengubah batas upah dan
    pembagi hari lewat tabel `pengaturan` (`gaji_batas_upah_bpjs`, `gaji_hari_kerja`), tapi
    persentasenya belum bisa diubah lewat chat. **Wajib direview sebelum dipakai untuk
    penggajian sungguhan.**
0l3. **PPh 21 default 0 dan harus diisi manual.** Belum ada tabel PTKP/TER. Slip selalu menulis
    "estimasi".
0l4. **Verifikasi karyawan belum diuji lewat WhatsApp sungguhan.** Yang terbukti: kode masuk
    `outbox`, hash tersimpan, kode salah/benar/kedaluwarsa/percobaan habis berperilaku benar.
    Yang belum: apakah kode benar-benar sampai ke HP karyawan.
0l5. **Slip belum pernah terkirim lewat WhatsApp sungguhan.** Sama seperti berkas Sesi 2: yang
    terbukti adalah baris antrean dan pemanggilan pengirim saat socket `open`.
0l6. **Belum ada rate limit slip.** Rencana menyebut maks 5 slip/menit; belum diimplementasikan.
0l7. **`komponen_gaji` ada di skema tapi belum ada tool-nya.** Tunjangan tetap saat ini memakai
    kolom `karyawan.tunjangan_tetap`. Komponen berulang per karyawan belum bisa diatur lewat chat.
0m. **`BUKU_ENABLED` belum pernah dinyalakan untuk user sungguhan.** Default `false`; uji
    menyalakannya per proses dengan database sementara.
    **2026-12-06:** user melaporkan "model tidak bisa pembukuan" di panel. Diagnosis sesi
    planner: flag ini belum dinyalakan, dan itulah sebab utamanya (flag mati = nol tool +
    nol blok instruksi, terbukti oleh `test/uji-panel.mjs`). Rencana + prompt:
    `artifacts/2026-12-06-rencana-pembukuan-hilang.md`, prompt **Sesi 4** di
    `docs/NEXT-SESSION.md`. Menyalakan flag adalah tindakan user di panel, bukan kode.
0n. **Backup/restore sudah diuji lokal** di folder bersih (jumlah baris, saldo, dan balance
    sama). Sejak Sesi 1 devtools (2026-12-05) backup seluruh aplikasi punya modul sendiri
    (`src/backup/`): 4 mode, enkripsi BKP1, autobackup 4 job, dan pemulihan dua langkah +
    tukar data saat boot. Semua **terbukti lokal** (1437 cek, 0 gagal). Yang belum: restore di
    panel sungguhan (paling berisiko: `renameSync` folder `data/` di filesystem panel),
    pengiriman berkas backup ke WhatsApp (baru, belum diuji sungguhan), dan perilaku
    autobackup setelah server hidup lebih dari 24 jam.
0o. **`tambah_pengguna` dan verifikasi karyawan sudah ada.** Pemilik bisa menambah
    admin/akuntan/karyawan lewat chat; karyawan memverifikasi nomornya dengan kode 6 digit
    lewat `verifikasi_karyawan` (Sesi 3). Gerbang peran diuji per tool. Yang belum: verifikasi
    lewat WhatsApp sungguhan (lihat 0l4).
0p. **Nomor pertama yang memanggil `atur_usaha` menjadi pemilik.** Pastikan yang melakukan
    setup memang pemilik; jangan nyalakan flag untuk user sungguhan sebelum onboarding diatur.
0q. **Berkas keluar belum pernah dikirim lewat WhatsApp sungguhan.** Yang terbukti: baris
    antrean, `pasangPengirimBerkas` dipanggil saat socket `open`, retry setelah gagal, dan
    path/ukuran diperiksa ulang saat kirim. Uji pertama setelah pairing: minta "kirim Excel laba
    rugi bulan ini" lalu pastikan dokumennya masuk.
0r. **PNG di panel belum diuji dengan font server.** Lokal memakai DejaVu/Liberation/Arial;
    image Pterodactyl bisa punya set font berbeda. Risiko: teks jadi kotak. Fallback-nya PDF.
0s. **Rekap harian terjadwal baru terbukti lokal.** `JADWAL_UJI=buku-rekap-harian` jalan, kunci
    idempotensi menahan dobel, catch-up hanya edisi terakhir. Yang belum: perilaku setelah
    server panel hidup lebih dari 24 jam.
0t. **Rate limit ekspor belum ada.** Rencana menyebut maks 10 ekspor/jam per user; belum
    diimplementasikan. Risiko: model memanggil ekspor berulang saat loop.
0u. **Chart XLSX belum dilihat di Excel/LibreOffice sungguhan.** Yang terbukti: PNG valid
    (720 px), terbaca openpyxl sebagai 1 gambar, dan XML DrawingML-nya benar. Yang belum:
    posisi gambar di sheet saat ringkasan sangat panjang, dan apakah tampil di panel.
0v. **Font chart di panel belum diuji.** Sama seperti PNG laporan: `DejaVu Sans, Liberation Sans,
    Arial`. Kalau image panel tidak punya font itu, teks chart jadi kotak. Fallback: PDF
    (tanpa chart).
0w. **Teks tool tidak menyebut chart.** Model menjawab jujur "ekspor tidak menyebutkan grafik".
    Kalau user perlu tahu ada grafik, tambahkan di teks tool (`laporan.ts`), bukan di prompt.
0w1. **Aturan gaya balasan baru terbukti sampai prompt, belum sampai perilaku model.** Yang
    terbukti (Sesi A): 16 potongan aturan (format satu bintang, struktur, satu pertanyaan,
    pemandu, larangan jargon) benar-benar ada di system prompt sebelum dan sesudah buku dibuat.
    Yang belum: apakah model sungguhan mematuhinya di WhatsApp — terutama apakah ia benar-benar
    berhenti menanyakan PKP/jenis usaha dan berhenti memakai `**`. Perlu diamati di panel.
1. Zip QR terpasang di panel dan `npm install` menambah `qrcode-terminal`.
2. QR terbaca dari console panel (tema gelap) dan pairing berhasil.
3. API key model valid; pesan masuk dijawab model.
4. `auth_state/` tersimpan dan dipakai ulang setelah restart.
5. Backup `auth_state/` + `data/` + lock + dist.

## Langkah berikut (urut)

1. Upload zip baru (`pack.cmd`), Unarchive di `/home/container` (timpa). Pastikan `package.json`,
   `package-lock.json`, dan seluruh `dist/` ikut.
2. `.env` di server:
   ```dotenv
   WA_ENABLED=true
   WA_PAIRING_NUMBER=
   WA_DEV_NUMBER=628xxx
   JADWAL_ENABLED=true
   # AGENT_TOKEN=isi-kalau-port-terbuka
   ```
3. Restart. Pastikan `data/` terbentuk dan console menampilkan `[jadwal] aktif (Asia/Jakarta)`.
4. Scan QR / pakai kode pairing. Cek `[wa] tersambung`.
5. Uji memori dengan model sungguhan: kenalan ("nama saya ..."), restart server, lalu tanya
   "siapa saya?". Kalau lupa, cek apakah `catatan` masuk prompt (lihat `data/agent.db`, tabel
   `profil`).
6. Uji permintaan hapus: minta bot melupakan, lalu balas dari nomor dev. Pastikan data hilang.
7. Uji laporan galat: matikan API key sebentar, kirim pesan, lihat apakah dev menerima `[GALAT]`.
8. Uji pengingat: "jam HH:MM nanti ingatkan saya kasih makan kucing". Pastikan bot membalas
   konfirmasi berisi waktu + ID, lalu pesan pengingat benar-benar masuk pada jam itu. Cek juga
   "pengingat apa saja yang tersimpan" (`daftar_jadwal`) dan pembatalannya.
9. Backup `auth_state/`, `data/`, `package-lock.json`, dan `dist/` versi yang jalan.
10. **Pembukuan di panel (langkah yang belum dikerjakan):** upload zip baru (memuat
    `package.json` + `package-lock.json` dengan `exceljs`/`pdfkit`/`sharp`), biarkan egg
    menjalankan `npm install`, lalu uji dengan data uji sebelum menyalakan untuk user sungguhan:
    1. `BUKU_ENABLED=false` -> minta bot mencatat transaksi; pastikan ia **tidak** punya tool
       pembukuan (default produksi aman).
    2. Nyalakan `BUKU_ENABLED=true`, lalu `atur_usaha` -> `saldo_awal` -> `catat_transaksi`.
    3. Minta "kirim Excel laba rugi bulan ini" -> pastikan **dokumen** benar-benar masuk di
       WhatsApp (ini yang menguji pengirim berkas sungguhan, belum pernah diuji).
    4. Minta rekap harian (`PNG`) -> cek teksnya **tidak menjadi kotak**. Kalau jadi kotak,
       image panel tidak punya font yang dipakai; pakai PDF dan catat di `artifacts/`.
    5. `JADWAL_UJI=buku-rekap-harian` -> pastikan `[buku] rekap harian ... dikirim`.
    6. `backup_sekarang`, lalu unduh `data/backup/*.db` lewat File Manager panel dan buka
       dengan SQLite viewer untuk memastikan bisa dibaca.
    7. Jalankan `test/jalankan-semua-uji.cmd` di lokal sebelum tiap upload.
11. **Sesi 3 (gaji) selesai lokal (2026-12-04).** Sebelum dinyalakan untuk user sungguhan,
    lakukan di panel dengan data uji: `BUKU_GAJI=false` -> pastikan tidak ada tool gaji; nyalakan
    -> `tambah_karyawan` -> `catat_absensi` -> `jalankan_gaji` -> cek angka dengan hitungan
    manual -> `konfirmasi_gaji` -> karyawan `verifikasi_karyawan` -> `kirim_slip` -> pastikan
    **file slip benar-benar masuk di HP karyawan** (ini yang belum pernah diuji). Lihat
    `artifacts/2026-12-04-pembukuan-gaji.md`.
12. **Sesi 4 (HPP/batch/saldo minus) selesai lokal (2026-12-04).** Sebelum upload, jalankan
    `test\jalankan-semua-uji.cmd` (12 berkas, 1036 cek). Di panel, uji dengan data uji:
    1. `BUKU_ENABLED=true` -> catat penjualan ber-HPP -> `buku_besar` Kas dan Persediaan:
       Kas harus bertambah sebesar omzet, Persediaan turun sebesar HPP.
    2. `BUKU_GAJI=true` -> kirim **foto** daftar karyawan -> pastikan model mengulang angka dan
       **tidak menyimpan** sebelum dikonfirmasi.
    3. Kirim **berkas CSV** daftar karyawan lewat WhatsApp -> pastikan `impor_karyawan` menemukan
       berkasnya (ini menguji unduhan `documentMessage` yang belum pernah diuji sungguhan).
    4. Catat pengeluaran melebihi saldo kas -> pastikan tool membalas `saldo_minus` dan model
       bertanya, bukan mencatat.
    Lihat `artifacts/2026-12-04-perbaikan-hpp-batch.md`.
13. **Sesi 5 (perbaikan ekspor) selesai lokal (2026-12-04).** Sebelum upload, jalankan
    `test\jalankan-semua-uji.cmd` dengan `DSH_PYTHON` diarahkan ke Python ber-`openpyxl`/
    `Pillow`/`pypdf` (12 berkas, 1036 cek). Di panel, uji dengan data uji:
    1. Minta "kirim Excel daftar jurnal hari ini" -> pastikan balasan model menyebut
       **"Daftar Jurnal"** (bukan "laporan hari ini") dan **tidak** memuat kata "antrean".
    2. Pastikan nama file yang masuk `Daftar-Jurnal_<tanggal>_<usaha>.xlsx` (bukan tanggal dobel).
    3. Buka XLSX laba rugi -> pastikan **chart donut komposisi beban** terlihat dan angkanya sama
       dengan tabel Beban. Kalau teksnya kotak-kotak, itu masalah font image panel; pakai PDF.
    Lihat `artifacts/2026-12-04-perbaikan-ekspor.md`.
14. **Sesi A revisi UX (balasan & pemandu) selesai lokal (2026-12-04).** Sebelum upload,
    jalankan `test\jalankan-semua-uji.cmd` (12 berkas, **1039 cek**). Di panel, uji dengan
    percakapan sungguhan:
    1. Catat satu transaksi -> balasan harus pendek, memakai *satu bintang* untuk tebal, dan
       diakhiri tawaran satu langkah berikutnya. Tidak boleh ada `**` mentah.
    2. Minta buat buku baru -> bot **hanya** menanyakan nama buku, bukan PKP/jenis usaha.
    3. Perhatikan apakah model masih menanyakan dua hal sekaligus. Kalau ya, aturan "satu
       pertanyaan per balasan" perlu diperkuat.
    Lihat `artifacts/2026-12-04-sesi-a-balasan.md`.
15. **Sesi B setup satu langkah selesai lokal (2026-12-04).** Sebelum upload, jalankan
    `test\jalankan-semua-uji.cmd` (13 berkas, 1032 cek di mesin tanpa Python). Di panel, uji
    dengan percakapan sungguhan:
    1. Minta "mulai catat keuangan saya, nama bukunya Warung Sari" -> bot cukup menanyakan
       uang di kas/bank, lalu **satu** panggilan `atur_usaha` dengan `saldo_awal` harus
       menghasilkan buku siap + saldo tercatat. Pastikan bot **tidak** menanyakan PKP/jenis
       usaha.
    2. Setelah itu langsung catat satu transaksi -> harus berhasil tanpa `saldo_awal` terpisah.
    3. Cek `status_setup` sebelum saldo ada -> saran satu kalimat, bukan daftar tool.
    Lihat `artifacts/2026-12-04-sesi-b-setup-satu-langkah.md`.
16. **Sesi C faktur utang/piutang selesai lokal (2026-12-04).** Sebelum upload, jalankan
    `test\jalankan-semua-uji.cmd` (14 berkas, 1096 cek di mesin tanpa Python). Di panel, uji
    dengan percakapan sungguhan:
    1. "Beli sembako 2 juta dari CV Makmur, kredit tempo 30 hari" -> model harus memanggil
       `catat_faktur` arah utang, **bukan** `catat_transaksi`. Cek `buku_besar` Kas: kas **tidak**
       boleh berubah, Hutang Usaha harus naik 2 juta.
    2. "Warung Bu Siti ambil barang 1,5 juta, bayar bulan depan" -> `catat_faktur` arah piutang;
       Kas tetap, Piutang Usaha naik 1,5 juta.
    3. "Faktur CV Makmur sudah saya bayar" -> `catat_pelunasan`; Kas turun 2 juta, Hutang turun
       2 juta, status faktur lunas. Coba bayar sekali lagi -> harus ditolak.
    4. Pastikan bot **tidak** menanyakan jenis usaha/PKP dan tidak mengarang nomor faktur.
    Lihat `artifacts/2026-12-04-sesi-c-faktur.md`.
17. **Sesi 1 devtools (backup + pemulihan + autobackup) selesai lokal (2026-12-05).**
    Sebelum upload, jalankan `test\jalankan-semua-uji.cmd` (20 berkas, **1437 cek** di mesin
    tanpa Python). Di panel, uji dengan data uji:
    1. `BACKUP_ENABLED=true` -> `backup_paket` mode `ringkas` -> pastikan berkas muncul di
       `data/backup/` lewat File Manager panel, dan `daftar_backup` menyebutnya terverifikasi.
    2. Mode `lengkap` tanpa `BACKUP_PASSPHRASE` -> harus **ditolak** dengan pesan yang
       menyebut `BACKUP_PASSPHRASE`.
    3. Isi `BACKUP_PASSPHRASE` lalu `backup_paket` mode `lengkap` -> pastikan berhasil dan
       paketnya tetap lokal (tidak ada berkas yang dikirim ke chat).
    3b. `backup_paket` mode `ringkas` dengan `BACKUP_PASSPHRASE` + `WA_DEV_NUMBER` ->
        pastikan berkas `.abk` benar-benar sampai di chat WhatsApp dan bisa dibuka dengan
        passphrase itu. Jalur ini **baru dan belum pernah dicoba** dengan WhatsApp sungguhan.
    4. `rencana_pulihkan` pada paket tadi -> kode 6 angka masuk; `terapkan_pulihkan` ->
       restart panel -> pastikan `[pulih] selesai` di console dan folder
       `data.sebelum-pulih-<stamp>/` muncul. Ini jalur yang **paling belum terbukti**.
    5. `JADWAL_UJI=backup-harian` -> pastikan `[backup] backup-harian: ok: ...` di console.
    Lihat `artifacts/2026-12-05-sesi-1-backup.md`.
18. **Sesi 2 devtools (reset keras + devtools) selesai lokal (2026-12-05).** Sebelum upload,
    jalankan `test\jalankan-semua-uji.cmd` (22 berkas, **1536 cek** di mesin tanpa Python).
    Di panel, uji dengan **data uji**:
    1. `DEVTOOLS_ENABLED=true` + `WA_DEV_NUMBER` benar -> chat nomor dev: `status_sistem` harus
       menyebut uptime/database/disk; `diagnosa` hanya nama env, tidak pernah nilainya.
    2. `restart_server` alasan "uji" -> pesan hitung mundur masuk, lalu `batal_restart` harus
       membatalkan tanpa restart. Ulangi lalu biarkan -> server restart dan `data/` utuh.
    3. `rencana_reset` -> kode 6 angka + pratinjau jumlah baris. Kode salah ditolak. Lalu
       `reset_data` dengan kode + frasa -> harus membuat paket backup lebih dulu. Restart
       panel -> console `[reset] selesai`, folder `data.sampah-<stamp>/` muncul, `auth_state/`
       tetap, WhatsApp tetap tersambung tanpa pairing ulang.
    4. Coba `rencana_reset` lagi dalam 24 jam -> harus ditolak `batas_laju`.
    5. `POST /dev/reset` tanpa header `x-kode-reset` -> 400; tanpa `AGENT_TOKEN` -> 503.
    Lihat `artifacts/2026-12-05-sesi-2-reset-devtools.md`.

## Jebakan yang sudah diketahui

| Gejala | Sebab / solusi |
|---|---|
| Takut `JALANKAN.cmd` install ulang | **Tidak.** Skrip itu tidak pernah memanggil `npm install`. `node_modules` 219,5 MB tetap utuh. |
| `npm error code EALLOWGIT` | `.npmrc` belum berisi `allow-git=all` |
| `ERR_MODULE_NOT_FOUND @flue/runtime` | `npm install` gagal; perbaiki install, hapus `node_modules` parsial |
| File `dist\...` setelah extract | zip lama ber-backslash; pakai `pack.cmd` versi baru |
| `No API key for provider: custom` | `CUSTOM_API_KEY` kosong padahal `CUSTOM_BASE_URL` + `CUSTOM_MODEL` terisi |
| `[provider] CUSTOM_BASE_URL dan CUSTOM_MODEL kosong` | isi `CUSTOM_BASE_URL` (akhiran `/v1`) + `CUSTOM_MODEL` di `.env`; tidak ada provider cadangan |
| `JALANKAN.cmd` tidak pernah memperingatkan key kosong | bug lama, sudah diperbaiki 2026-12-05: `!VAR: =!` mengubah nilai kosong jadi satu spasi sehingga `if not defined` tidak menyala |
| QR tidak terbaca | console terang/terlalu sempit; pakai `WA_PAIRING_NUMBER` |
| `web_search` balik `hasil: []` + `JINA_API_KEY` | env belum diisi di server; isi di `.env`, restart |
| `web_search` balik `hasil: []` + status 401/403 | key salah/kedaluwarsa atau kuota Jina habis; lihat `catatan` |
| User tidak melihat animasi "mengetik" | indikator menyala setelah pesan ditandai dibaca |
| `web_fetch` balik `teks: ""` + catatan | Jina tidak bisa membuka halaman (status 4xx/5xx) |
| Startup tidak bisa diubah | memang terkunci; `CMD_RUN=npm start` |
| **Bot lupa setelah restart** | Flue 3: folder `data/agents/` hilang/terhapus. (Flue 2: `data/flue.db`.) Cek folder `data/` ada dan ikut backup. |
| **`no such column: ulangan`** | build lama masih jalan; `vite build` ulang lalu restart |
| **`init() was used before the Flue runtime was configured`** | jadwal dipanggil saat modul dimuat. Pemeriksaan pertama ditunda 5 detik; jangan panggil `dispatch()`/`init()` dari `app.ts`. |
| **`target agent is not registered in this built application`** | `dispatch()`/`init()` dipanggil dari `app.ts`; agent ter-bundle dua kali. Pakai route HTTP (`panggilModel` di `src/jadwal.ts`). |
| **Dev tidak menerima notifikasi** | `WA_DEV_NUMBER` kosong/salah, atau socket belum `open`. Cek `[notif]` di console dan tabel `outbox`. |
| **Tool admin tidak muncul untuk dev** | nomor di `WA_DEV_NUMBER` tidak sama dengan JID pengirim (kemungkinan LID). Cek `remoteJid` di log. |
| **`data/` hilang setelah sync** | `sync.cmd` versi lama (`/MIR` tanpa `/XD data`). Pakai versi baru. |
| **Bot bilang "tidak bisa membuat jadwal"** | versi lama: tool `jadwalkan` belum ada. Pastikan build baru (`dist/` memuat tool jadwal) dan console memuat `[jadwal] aktif`. |
| **Pengingat tidak terkirim padahal jamnya lewat** | `JADWAL_ENABLED=false`, WhatsApp belum tersambung (pesan menunggu di `outbox`), atau `data/` dihapus sehingga tabel `tugas` hilang. Cek console `[jadwal] pengingat ...` dan tabel `outbox`. |
| **Pengingat terkirim di jam yang salah** | server berzona UTC. Jangan pakai jam server; instruksi memberi "Waktu sekarang" WIB dan tool membaca input sebagai WIB. |
| **Memori makin besar** | normal; `rawat-db` membersihkan outbox/galat, arsip hanya dihapus atas permintaan user. |
| **Tool pembukuan tidak muncul** | `BUKU_ENABLED=false` (default) atau nomor belum terdaftar. Cek env dan tabel `pengguna` di `data/pembukuan.db`. |
| **Buku usaha hilang** | `data/pembukuan.db` terhapus. `data/` wajib ikut backup; jangan hanya backup `auth_state/`. |
| **Koreksi ditolak "periode tertutup"** | Buka periode dulu (pemilik + alasan); koreksi memakai tanggal jurnal asli. |
| **Saldo "sekarang" tidak memuat transaksi bertanggal masa depan** | memang begitu: saldo sekarang dibatasi hari ini WIB. Panggil `saldo_kas` dengan tanggal untuk posisi pada tanggal itu. |
| **File ekspor tidak sampai di WhatsApp** | Berkas dikirim lewat antrean yang sama dengan teks. Kalau socket putus, barisnya menunggu (`terkirim IS NULL`) dan terkirim saat pulih. Cek tabel `outbox` di `data/agent.db` (`jenis`, `berkas`, `percobaan`). Setelah 5 percobaan baris dilewati. |
| **"Berkas keluar harus berada di dalam folder data/"** | Path berkas keluar disengaja dibatasi ke `data/`. Jangan menaruh hasil ekspor di luar `data/`; pakai `ekspor_laporan` yang sudah mengatur path. |
| **"Backup database tidak boleh dikirim"** | Aturan itu berlaku untuk jalur ekspor bisnis (`periksaBerkasKeluar`). Paket backup punya jalur sendiri (`src/backup/kirim-wa.ts`) dan hanya **mode ringkas** yang boleh keluar: wajib `BACKUP_PASSPHRASE` + `WA_DEV_NUMBER`, maks 20 MB. Mode `lengkap` tetap diblokir karena memuat `auth_state/`. |
| **Dashboard gambar berisi kotak-kotak, bukan huruf** | Image panel tidak punya font DejaVu/Liberation/Arial. Matikan gambar lewat tool `dashboard` (`kirim: false`); angka tetap dikirim sebagai teks. |
| **Dashboard tidak terkirim setelah mencatat** | Periksa `dashboard_kirim` di tabel `pengaturan` (`'0'` = dimatikan user) dan `dashboard_pending` (kosong = memang tidak ada pencatatan pada balasan itu, atau balasan dikirim oleh proses lain). Galat render hanya muncul di console (`[buku] dashboard gagal dibuat`). |
| **Dashboard terkirim dua kali untuk satu pesan** | Tidak boleh: penanda diambil sekali di `useAgentFinish`. Kalau terjadi, periksa apakah `kirimDashboardSekali` dipanggil di dua tempat. |
| **PNG berisi kotak-kotak, bukan huruf** | image server tidak punya font DejaVu/Liberation/Arial. Pakai PDF, dan catat temuan di `artifacts/`. |
| **Rekap harian tidak terkirim padahal sudah 20:00** | Cek `JADWAL_ENABLED=false`, `BUKU_ENABLED=false`, atau jadwal belum dibuat (`daftar_jadwal_buku`). Kunci `harian:<usaha>:<tanggal>` di tabel `kunci_job` menahan pengiriman ulang hari yang sama. |
| **`npm ci` menghapus isi `node_modules` asli** | Jangan membuat junction/symlink ke `node_modules` lalu menghapus folder yang memuatnya: di Windows penghapusan junction bisa mengosongkan folder tujuan. Pulihkan dengan `npm ci --ignore-scripts --cache .npm-cache` di `sandbox/`. |
| **Tool gaji tidak muncul** | `BUKU_GAJI=false` (default) atau `BUKU_ENABLED=false`. Gaji tidak pernah menyala sendiri. Cek env dan tabel `karyawan` di `data/pembukuan.db`. |
| **`konfirmasi_gaji` ditolak `sudah_final`** | Gaji bulan itu sudah difinalkan. Gaji final sengaja tidak bisa diubah; buat penyesuaian di periode berikutnya. Jangan mencoba menghapus baris `payroll`. |
| **`kirim_slip` ditolak `belum_terverifikasi`** | Karyawan harus menghubungi bot sendiri lalu memanggil `verifikasi_karyawan`; kode tidak bisa dikirim oleh pemilik atas nama karyawan. |
| **Kode verifikasi tidak sampai** | Kode masuk antrean `outbox` ke JID karyawan. Kalau WhatsApp putus, kode menunggu dan baru terkirim saat tersambung; kode berlaku 48 jam. Jangan menambah percobaan dengan meminta kode berulang — ada jeda 60 detik. |
| **`minta kode` ditolak `tunggu`** | Jeda 60 detik antar permintaan kode, untuk mencegah spam. Tunggu, lalu minta lagi. |
| **Neto berbeda dari hitungan manual** | Periksa `gaji_hari_kerja` (default 25) dan `gaji_batas_upah_bpjs` (default Rp10 juta) di tabel `pengaturan`, serta tarif lembur karyawan (`karyawan.tarif_lembur`). Kalau kosong, tarif lembur = pokok/173 × 1,5. |
| **PPh 21 selalu 0** | Memang default: PPh 21 hanya dari isian manual (`penyesuaian`). Belum ada tabel TER/PTKP. |
| **Slip berisi kotak-kotak, bukan huruf** | Sama seperti PNG laporan: image panel tidak punya font. Pakai `format: pdf`. |
| **Nomor rekening muncul di suatu tempat** | Tidak boleh. Rekening hanya disimpan di kolom `karyawan.rekening` dan tidak pernah dikembalikan tool, ditulis audit, atau dicetak di slip. Kalau muncul, itu bug yang harus diperbaiki. |
| **HPP mengurangi Kas, Persediaan tidak turun** | Model memakai `catat_transaksi` dua kali untuk penjualan ber-HPP. Itu bug yang sudah diperbaiki: penjualan ber-HPP **wajib** lewat `catat_penjualan`. Kalau muncul lagi, periksa apakah blok instruksi HPP masih ada di `src/agents/instruksi-buku.ts`. |
| **Balasan tampil `**tebal**` mentah di WhatsApp** | WhatsApp hanya merender **satu** bintang. Periksa apakah `ATURAN_BALASAN` masih terpasang di `ATURAN_UMUM` **dan** di `blokBukuBelumAda` (`src/agents/instruksi-buku.ts`). Kalau hanya di satu tempat, gaya balasan berbeda sebelum vs sesudah buku dibuat. |
| **Bot menanyakan PKP/jenis usaha saat membuat buku** | Itu perilaku lama. Sekarang instruksi melarang; `atur_usaha` memakai nilai bawaan (`campuran`, bukan PKP). Kalau muncul lagi, periksa `blokBukuBelumAda`. |
| **Neraca balance tapi angka aset aneh** | Jangan berhenti di `debit = kredit`. Kas dan Persediaan sama-sama aset, jadi salah pindah antar keduanya tetap balance. Periksa **saldo per akun** (`buku_besar` akun Kas dan Persediaan). |
| **`catat_transaksi` membalas `saldo_minus`** | Memang disengaja: transaksi **tidak** tersimpan. Tanyakan dulu ke user; baru kirim `izinkan_saldo_minus: true` kalau user setuju kas/bank menjadi minus. |
| **`tambah_karyawan_batch` membalas `konflik_nama`** | Ada nama yang sudah terdaftar atau mirip ("Budi" vs "Budi Santoso"), atau nomor yang sudah dipakai, atau nama dobel dalam satu kiriman. Tidak ada yang tersimpan. Tunjukkan daftar `konflik` ke user; baru kirim `konfirmasi_timpa: true` kalau user memilih menimpa. |
| **`impor_karyawan` membalas `berkas_masuk_tidak_ada`** | Belum ada CSV/XLSX yang dikirim ke chat itu. Berkas hanya disimpan kalau `BUKU_GAJI=true` dan ekstensinya `.csv`/`.xlsx` (maks 5 MB). Minta user mengirim ulang sebagai CSV/XLSX. |
| **`impor_karyawan` membalas `kolom_gaji_tidak_ada`** | Baris pertama berkas harus berisi judul kolom; minimal `nama` dan `gaji_pokok`. Kolom yang dikenal: nama, gaji_pokok/gaji, tunjangan_tetap/tunjangan, nomor/no hp/wa, jabatan, tanggal_masuk, tipe, tarif_lembur, status_ptkp, nip/nik, rekening. |
| **`data/masuk/` menumpuk** | Belum ada retensi. Berkas dikelompokkan per chat (hash JID) dan diberi nomor urut. Hapus manual kalau perlu; jangan hapus `data/` seluruhnya. |
| **XLSX punya gambar di ZIP tapi openpyxl bilang `_images` kosong** | `addImage` dengan `tl`+`ext` (oneCellAnchor) tidak terbaca openpyxl: ExcelJS menulis `editAs` dan openpyxl melempar `TypeError`. Pakai jangkar `tl`+`br`. Gambarnya tetap tampil di Excel — jadi jangan simpulkan "tidak ada chart" dari cara ini. |
| **Chart tidak muncul di XLSX padahal jenisnya benar** | `chartDonut`/`chartBar` mengembalikan `undefined` kalau datanya kosong atau semua nol (mis. laba_rugi tanpa satu pun baris beban). Itu disengaja; isi transaksi dulu. `rekap_harian` dan `buku_besar` memang tanpa chart. |
| **Nama file masih dobel tanggal** | `periodeBerkas` hanya menggabung dua tanggal kalau `dari !== sampai`. Kalau masih dobel, berarti `dari` dan `sampai` memang berbeda sehari — periksa argumen tool, bukan namanya. |
| **`pulihkan-boot.mjs` gagal `EINVAL: invalid argument, rename`** | Folder cadangan ditaruh di dalam `data/`. Rename folder ke subdirektori dirinya sendiri ditolak OS. Folder lama harus **saudara** `data/` (`data.sebelum-pulih-<stamp>/`). Jangan ubah kembali ke `data/.sebelum-pulih-*`. |
| **`backup_paket` mode `lengkap` dibatalkan** | `BACKUP_PASSPHRASE` kosong. Itu disengaja: paket `lengkap` memuat `auth_state`. Isi passphrase, atau pakai `ringkas` kalau tidak butuh kredensial WhatsApp. |
| **Paket backup tidak terkirim ke WhatsApp** | Ada empat kemungkinan, dan alasannya selalu disebut di pesan galat: (1) `BACKUP_PASSPHRASE` kosong — tanpa itu paket tidak bisa dibuka kalau server hilang, jadi sengaja ditolak; (2) `WA_DEV_NUMBER` kosong; (3) paket lebih dari 20 MB (batas dokumen WhatsApp); (4) mode bukan `ringkas` — mode `lengkap` memuat `auth_state/` dan tidak pernah dikirim. Paket tetap ada di `data/backup/`. |
| **`terlalu_banyak_berkas` saat backup `+media`** | `buatZip` dibatasi 500 entri. Matikan `media` atau kurangi isi `data/masuk/` dan `data/ekspor/`. |

## Prinsip yang tidak berubah

- **Satu klien = satu workspace.** Role di dalam satu klien diatur lewat instruksi agent,
  `useSkill`, atau `useSubagent` - bukan dengan membuat workspace baru per role.
- Klien baru dibuat dengan `duplikat-workspace.cmd <nama>` (13 MB).
- `flue/` tempat menulis; `sandbox/` hasil sync; `node_modules` hanya di sandbox.
- Framework datang dari npm (`@flue/runtime` `3.0.0-beta.4`), bukan dari upload `flue/`.
- Jangan `npm install`/download tanpa izin user.
- Jangan bikin bot logic; agent yang memutuskan.
- `dist/` dibangun lokal; server tidak punya shell build.
- Startup terkunci: `CMD_RUN=npm start`.
- **`data/` dan `auth_state/` wajib di-backup.** Keduanya state yang tidak bisa dibangun
  ulang. `data/` sekarang memuat `agents/` (percakapan Flue 3), `agent.db`, dan `pembukuan.db`.


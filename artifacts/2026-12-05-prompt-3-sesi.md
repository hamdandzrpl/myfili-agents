# Prompt untuk 3 sesi pengerjaan

Rancangan lengkap: `artifacts/2026-12-05-rencana-backup-devtools.md`.
Baca dokumen itu **dan** `AGENTS.md` sebelum mulai. Jangan mengarang API Flue.

Urutan: **Sesi 1 → Sesi 2** wajib berurutan. **Sesi 3** boleh kapan saja, tapi hanya
sesi 3 yang boleh menyentuh `src/channels/whatsapp.ts` dan `src/notifikasi.ts`.

---

## Sesi 1 — Backup, Autobackup, Pemulihan

```
Kerjakan SESI 1 dari rancangan di artifacts/2026-12-05-rencana-backup-devtools.md
(bagian §4 Paket backup, §5 Pemulihan, §6 Autobackup, §3 Modul baru, §12 Env, §14 Uji).

Baca dulu, berurutan: AGENTS.md, docs/RULES.md, docs/DECISIONS.md,
artifacts/2026-12-05-rencana-backup-devtools.md (§4, §5, §6), lalu source:
src/buku/administrasi.ts (backupBuku — pola VACUUM INTO), src/buku/ekspor/zip.ts
(writer ZIP yang harus dipakai ulang), src/buku/berkas.ts (aturan path),
src/jadwal.ts (pola job), src/notifikasi.ts, boot.mjs, src/buku/db.ts (skema).

YANG DIBANGUN (semua di flue/apps/agent/):
1. src/backup/salinan.ts   — VACUUM INTO per DB (agent.db, pembukuan.db, flue.db),
                             quick_check salinan, hitung baris tabel kunci.
                             flue.db dibaca lewat koneksi readOnly terpisah.
                             Kalau VACUUM INTO gagal, fallback: salin .db + -wal + -shm.
2. src/backup/enkripsi.ts  — scrypt (N=2^15,r=8,p=1) + AES-256-GCM, format BKP1:
                             [4 "BKP1"][16 salt][12 IV][ciphertext+tag]. Kunci dari
                             BACKUP_PASSPHRASE atau data/.backup-key.
3. src/backup/paket.ts     — manifest.json (versi_paket, dibuat, mode, dengan_auth,
                             app, skema, berkas[] dengan sha256, ringkas_db), kumpulkan
                             berkas, ZIP lewat buatZip() dari ekspor/zip.ts, verifikasi
                             ulang (sha256 + quick_check) sebelum paket dianggap sah.
                             Empat mode: ringkas | lengkap | folder | +media.
                             Mode lengkap WAJIB enkripsi. Mode folder tanpa enkripsi dan
                             TIDAK boleh memuat auth_state.
4. src/backup/tujuan.ts    — antarmuka { nama, siap(), kirim(berkas) }.
   src/backup/tujuan-telegram.ts — POST /bot<token>/sendDocument, FormData + Blob,
                             fetch bawaan. Batas 45 MB; di atas itu tetap lokal + lapor dev.
5. src/backup/jadwal.ts    — job backup-harian 02:00 (ringkas, retensi 7),
                             backup-mingguan Minggu 02:30 (lengkap, retensi 4),
                             backup-bulanan tgl 1 03:00 (lengkap, retensi 3),
                             rawat-backup 04:00. Urutan WAJIB: tulis -> verifikasi ->
                             baru hapus yang lama. Paket terbaru yang lolos verifikasi
                             tidak pernah dihapus. Penjaga disk: sisa < 500 MB -> batal.
6. src/backup/pulihkan.ts  — rencanaPulihkan(berkas) -> validasi manifest, tolak
                             skema pembukuan > user_version aplikasi, verifikasi sha256,
                             bandingkan ringkas_db dengan keadaan sekarang, simpan kode
                             6 karakter di data/ctl/konfirmasi.json (10 menit, sekali pakai,
                             terikat sha256 paket + JID).
                             terapkanPulihkan(kode) -> ekstrak ke data/restore/<stamp>/
                             (sanitasi path, tolak ".."), tulis rencana.json.
                             Data sekarang TIDAK disentuh sama sekali.
7. pulihkan-boot.mjs       — dipanggil boot.mjs SEBELUM import('./dist/server.mjs'),
                             dibungkus try/catch. Tidak ada rencana.json -> langsung
                             selesai. Kalau ada: rename data/ ke data/.sebelum-pulih-<stamp>/,
                             salin staging ke posisi asli, tangani auth_state hanya kalau
                             dengan_auth, tulis laporan.json, hapus rencana.json.
                             Gagal di tengah -> balikkan folder lama (all-or-nothing).
8. src/tools/backup.ts     — tool backup_sekarang, daftar_backup, rencana_pulihkan,
                             terapkan_pulihkan. Semua hanya dipasang untuk admin
                             (jidDev()) di src/agents/agent.ts, gerbang diulang di run.
9. src/buku/berkas.ts      — tambahkan data/restore, data/ctl, data/.sebelum-pulih-*
                             ke daftar path yang DITOLAK untuk pengiriman WhatsApp.
10. .env.example           — BACKUP_ENABLED, BACKUP_PASSPHRASE, BACKUP_TUJUAN,
                             TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID.

UJI (test/uji-*.mjs, pola yang sudah ada, semua tanpa jaringan):
uji-backup-paket, uji-backup-enkripsi, uji-backup-folder, uji-backup-pulih,
uji-backup-jadwal, uji-backup-tujuan, uji-boot-pulih.
Daftarkan di test/jalankan-semua-uji.cmd.

LARANGAN: jangan npm install / tambah dependency (ZIP pakai ekspor/zip.ts, enkripsi
node:crypto, HTTP fetch). Jangan ubah skema database. Jangan sentuh
src/channels/whatsapp.ts, src/notifikasi.ts, src/channels/telegram.ts (milik sesi 3).
Jangan hapus data apa pun di luar folder sementara uji.

SELESAI: sync.cmd -> npx vite build di sandbox/ -> jalankan-semua-uji.cmd ->
laporan artifacts/2026-12-05-sesi-1-backup.md -> perbarui docs/STATUS.md dan
docs/CODE-MAP.md. Laporkan angka cek lolos/gagal apa adanya.
```

---

## Sesi 2 — Reset keras + Devtools

```
Kerjakan SESI 2 dari rancangan di artifacts/2026-12-05-rencana-backup-devtools.md
(bagian §7 Reset, §8 Devtools, §11 Gerbang keamanan, §12 Env, §14 Uji).

PRASYARAT: sesi 1 sudah selesai. Fungsi backup (src/backup/paket.ts) dan
pulihkan-boot.mjs sudah ada. Kalau belum, berhenti dan laporkan.

Baca dulu: AGENTS.md, docs/RULES.md, artifacts/2026-12-05-rencana-backup-devtools.md
(§7, §8, §11), src/agents/agent.ts (pola admin), src/tools/buku-admin.ts (pola
gerbang peran), src/buku/dashboard.ts (pola pengaturan di tabel), src/jadwal.ts,
src/server.ts, src/memori.ts.

YANG DIBANGUN (semua di flue/apps/agent/):
1. src/backup/reset.ts     — resetKeras(): WAJIB backup mode lengkap dulu dan harus
                             lolos verifikasi; gagal -> reset dibatalkan. Lalu rename
                             data/ ke data/.sampah-<stamp>/ dan buat data/ baru.
                             auth_state/ TIDAK PERNAH disentuh.
                             Frasa konfirmasi literal "HAPUS SEMUA DATA".
                             Kode sekali pakai 10 menit dari rencanaReset(), yang
                             menampilkan apa yang akan hilang (jumlah usaha, jurnal,
                             arsip, profil, ukuran).
                             Batas laju 1x/24 jam (data/ctl/reset-terakhir.json).
                             Job rawat-sampah: buang isi .sampah-* setelah 7 hari.
2. src/devtools/status.ts  — statusSistem(): uptime, RAM, ukuran + jumlah baris tiap DB,
                             status WA, job terakhir, mtime dist/server.mjs, sisa disk.
                             diagnosa(): quick_check tiap DB, outbox menumpuk, galat
                             24 jam, auth_state ada/tidak, daftar env yang ADA
                             (nama saja, JANGAN nilainya).
3. src/devtools/aksi.ts    — hitung mundur disimpan di data/ctl/aksi.json
                             ({jenis, jatuh_tempo, alasan}), bukan hanya setTimeout.
                             restartServer(tunda, alasan), batalkanRestart(),
                             matikanServer() -> data/ctl/mati.json.
                             Penjaga boot-loop: data/ctl/boot.json {terakhir, beruntun};
                             proses hidup < 90 dtk lalu mati -> beruntun++;
                             beruntun >= 3 -> restart/matikan dinonaktifkan untuk boot itu,
                             console menulis "[dev] boot loop terdeteksi".
                             Pesan hitung mundur dikirim ke dev lewat antrean yang ada.
4. src/devtools/berkas.ts  — pratinjau + hapus data/masuk dan data/ekspor yang lebih tua
                             dari N hari. Pratinjau wajib sebelum hapus, butuh kode.
5. src/tools/devtools.ts   — tool status_sistem, diagnosa, rencana_reset, reset_data,
                             restart_server, batal_restart, matikan_server, jalan_job,
                             bersihkan_berkas. Semua hanya untuk admin (jidDev()),
                             gerbang diulang di run.
6. src/server.ts           — POST /dev/reset, digerbangi AGENT_TOKEN + header
                             x-kode-reset. Endpoint TIDAK menghapus langsung: hanya
                             menulis data/ctl/reset-diminta.json. Reset terjadi saat boot.
7. boot.mjs                — tangani data/ctl/mati.json (boot berikutnya tidak menyalakan
                             channel, hanya log) dan reset-diminta.json (jalankan reset
                             saat boot). Tetap dibungkus try/catch.
8. src/agents/agent.ts     — pasang tool devtools hanya kalau DEVTOOLS_ENABLED=true
                             DAN admin. Blok instruksi devtools: frasa konfirmasi reset
                             tidak boleh disebut sebelum user memintanya dua kali.
9. .env.example            — DEVTOOLS_ENABLED=false.

UJI: uji-reset, uji-devtools-aksi. Daftarkan di test/jalankan-semua-uji.cmd.
uji-reset wajib membuktikan: tanpa frasa/kode ditolak; auth_state utuh setelah reset;
data/.sampah-* berisi data lama; reset kedua dalam 24 jam ditolak.

LARANGAN: jangan npm install. Jangan sentuh src/channels/whatsapp.ts,
src/notifikasi.ts, src/channels/telegram.ts (milik sesi 3). JANGAN buat tool yang
mengubah .env atau menjalankan shell bebas. Jangan hapus data sungguhan di luar
folder sementara uji.

SELESAI: sync.cmd -> npx vite build -> jalankan-semua-uji.cmd ->
laporan artifacts/2026-12-05-sesi-2-reset-devtools.md -> perbarui docs/STATUS.md
dan docs/CODE-MAP.md. Laporkan angka cek apa adanya.
```

---

## Sesi 3 — Antrean kirim + Channel Telegram

```
Kerjakan SESI 3 dari rancangan di artifacts/2026-12-05-rencana-backup-devtools.md
(bagian §9 Antrean kirim, §10 Channel Telegram, §12 Env, §14 Uji).

Sesi ini TIDAK bergantung pada sesi 1/2. Kamu PEMILIK src/channels/whatsapp.ts
dan src/notifikasi.ts selama sesi ini.

Baca dulu: AGENTS.md, docs/RULES.md, docs/DECISIONS.md,
artifacts/2026-12-05-rencana-backup-devtools.md (§9, §10), lalu source:
src/channels/whatsapp.ts (terutama teruskan(), bagian akhir baris 558-572),
src/notifikasi.ts (seluruhnya), src/jadwal.ts (panggilModel, susunPengingat),
src/memori.ts (tabel outbox, simpanArsip, job), src/agents/agent.ts (jidWhatsApp,
admin), flue/apps/docs/src/content/docs/ecosystem/channels/telegram.md.

TEMUAN YANG HARUS DIPERBAIKI: sekarang ada DUA jalur kirim terpisah.
- Balasan agent dikirim langsung di whatsapp.ts dengan loop await sock.sendMessage
  TANPA jeda sama sekali.
- notifikasi.ts punya JEDA_KIRIM_MS=1500 yang itu interval pemeriksa, bukan jarak
  antar pesan per chat.
Keduanya harus lewat satu modul.

YANG DIBANGUN (semua di flue/apps/agent/):
1. src/kirim/antrean.ts    — satu antrean per tujuan. Jeda minimum 5 dtk antar pesan
                             ke tujuan yang sama (KIRIM_JEDA_MS, default 5000).
                             Teks yang menunggu untuk tujuan sama DIGABUNG dengan "\n\n",
                             maks 4000 char, potong di batas baris.
                             Berkas TIDAK digabung: dikirim sendiri, tetap kena jeda.
                             Batas antrean 20 item; batas tunggu total 5 menit lalu
                             kirim apa adanya. Batas global 1 pesan/dtk dan 30 pesan/menit.
                             terakhirKirim disimpan di memori DAN tabel kirim
                             (tujuan PRIMARY KEY, terakhir TEXT) di agent.db supaya
                             restart tidak memicu burst. Tabel dibuat dengan
                             CREATE TABLE IF NOT EXISTS (agent.db tidak pakai user_version).
2. src/kirim/transport.ts  — registry pengirim per awalan JID:
                             @s.whatsapp.net | @lid | @c.us -> WhatsApp; tg: -> Telegram.
                             Modul ini tidak menyusun kalimat dan tidak membaca isi berkas.
3. src/notifikasi.ts       — jadi pembungkus tipis di atas antrean baru. API publik
                             (antreKeDev, antreKirim, antreBerkas, pasangPengirim,
                             pasangPengirimBerkas, prosesAntrean, mulaiAntrean,
                             hentikanAntrean) tetap sama supaya pemanggil lama tidak berubah.
4. src/channels/whatsapp.ts — (a) balasan agent TIDAK lagi memanggil sock.sendMessage
                             langsung; serahkan ke antrean. (b) GABUNG PESAN MASUK:
                             buffer per JID, timer 4 dtk (maks tunggu 12 dtk dari pesan
                             pertama), gabung teks dengan "\n\n" lalu SATU klien.send.
                             Tiap pesan tetap diarsipkan saat masuk. Indikator mengetik
                             baru menyala saat pemrosesan mulai. Dokumen/gambar tetap
                             ditangani seperti sekarang, jangan hilang.
5. src/channels/telegram.ts — LONG POLLING, bukan webhook. Nol dependency.
                             GET /bot<token>/getUpdates?offset=<n>&timeout=30&
                             allowed_updates=["message"] lewat fetch.
                             Offset disimpan di tabel job (nama 'tg:offset'), tanpa skema baru.
                             Pesan -> jid sintetis tg:<chatId> -> route HTTP
                             /agents/agent/<encoded> (jalur yang SAMA dengan WhatsApp,
                             JANGAN pakai dispatch() — di proyek ini pernah gagal
                             "target agent is not registered").
                             Balasan -> POST sendMessage, potong 4096 char.
                             Gambar -> getFile + unduh -> lampiran base64 (batas 14 MB).
                             Dokumen CSV/XLSX -> getFile + unduh -> simpanBerkasMasuk.
                             Allowlist: TELEGRAM_ALLOWED_CHAT_IDS wajib. Kosong ->
                             channel menolak semua + console peringatan. Chat di luar
                             daftar: dicatat, tidak diproses, tidak dibalas.
6. src/agents/agent.ts     — jidWhatsApp() juga menerima awalan tg: supaya tool memori
                             dan pengingat ikut jalan. admin = jid === jidDev() ||
                             jid === jidTelegramDev(). Jangan ubah blok instruksi lain.
7. src/notifikasi.ts       — tambah jidTelegramDev() (dari TELEGRAM_DEV_CHAT_ID).
8. src/app.ts              — mulai channel Telegram kalau TELEGRAM_ENABLED=true.
9. .env.example            — KIRIM_JEDA_MS, KIRIM_GABUNG_MS, TELEGRAM_ENABLED,
                             TELEGRAM_DEV_CHAT_ID, TELEGRAM_ALLOWED_CHAT_IDS.

UJI: uji-antrean-kirim (jeda >=5 dtk per chat, teks beruntun digabung, berkas tidak
digabung, tahan restart), uji-gabung-masuk (5 pesan dalam 4 dtk -> satu klien.send,
arsip tetap 5 baris), uji-telegram-polling (fetch tiruan: offset maju, duplikat
diabaikan, chat di luar allowlist ditolak). Semua tanpa jaringan.
Daftarkan di test/jalankan-semua-uji.cmd.

LARANGAN: jangan npm install (jangan tambah @flue/telegram atau grammy — pakai Bot API
lewat fetch). Jangan pakai webhook. Jangan ubah src/buku/, src/backup/, src/devtools/.
Jangan hapus gabungDenganBalasan, cache gambar, atau penanganan dokumen yang sudah ada.

SELESAI: sync.cmd -> npx vite build -> jalankan-semua-uji.cmd ->
laporan artifacts/2026-12-05-sesi-3-antrean-telegram.md -> perbarui docs/STATUS.md
dan docs/CODE-MAP.md. Laporkan angka cek apa adanya, dan sebut terus terang bahwa
long polling hanya boleh satu proses serta belum diuji di panel.
```

---

## Catatan untuk yang mengeksekusi ketiganya

- Kalau `npx vite build` gagal karena `package.json` berubah, **jangan** `npm install`
  tanpa izin user.
- Jangan menjalankan `test/jalankan-semua-uji.cmd` sambil sesi lain menulis file yang sama.
- Kalau ada yang bertentangan antara rancangan dan source, source yang benar — catat
  selisihnya di laporan sesi.

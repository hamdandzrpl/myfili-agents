# Telegram dihapus, backup keluar lewat WhatsApp

Tanggal: 2026-12-05
Status: **terbukti lokal**, belum diuji di panel.

## Yang diminta

1. Telegram dihapus total (channel chat + tujuan backup).
2. Backup tetap punya jalan keluar dari server, sekarang lewat WhatsApp.

Keputusan user atas dua pertanyaan yang saya ajukan:

- Bentuk kiriman: **kabar teks tiap hari + berkas terenkripsi tiap minggu**.
- Mode `lengkap` (memuat `auth_state/`): **jangan pernah dikirim ke WhatsApp**.

## Kenapa ada pertanyaan itu

Paket backup dienkripsi dengan `BACKUP_PASSPHRASE`. Kalau env itu kosong,
`src/backup/enkripsi.ts` membuat kunci acak dan menyimpannya di `data/.backup-key` —
**di server yang sama**. Berkas terenkripsi + kunci ikut hilang bersama server = salinan
yang tampak aman tetapi tidak bisa dibuka. Jadi mengirim berkas tanpa passphrase bukan
backup, hanya ilusi backup. Karena itu pengiriman berkas **ditolak** kalau passphrase kosong,
dengan alasan yang menyebut env-nya.

Mode `lengkap` memuat `auth_state/`, yaitu kredensial sesi WhatsApp bot. Siapa pun yang
memegang berkas itu plus passphrase bisa mengambil alih akun bot. Karena itu mode lengkap
tidak pernah keluar dari server, bahkan kalau diminta lewat tool.

## Yang dihapus

| Berkas / bagian | Keterangan |
|---|---|
| `src/channels/telegram.ts` | Channel long polling, nol dependency. Hilang seluruhnya. |
| `src/backup/tujuan-telegram.ts` | Tujuan backup Telegram (`sendDocument`, batas 45 MB). |
| `test/uji-telegram-polling.mjs` | 44 cek channel Telegram. |
| `test/uji-telegram-flag.mjs` | 34 cek parser env Telegram. |
| `startTelegram(app)` di `src/app.ts` | Wiring channel. |
| `jidTelegramDev()` di `src/notifikasi.ts` | Identitas dev Telegram. |
| Cabang `tg:` di `src/kirim/transport.ts` | `namaTransport` + `polaTujuanSiap`. |
| Cabang `tg:` di `jidWhatsApp()` (`src/agents/agent.ts`) | Deteksi percakapan user. |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` di `src/devtools/status.ts` | Env yang dipantau. |
| Semua `TELEGRAM_*` di `.env.example` | Blok komentar dihapus. |
| Semua `TELEGRAM_*` di `pack-upload.ps1` | Dua tempat: `BACA-INI.txt` + `ENV-CONTOH.txt`. |
| `docs/NEXT-SESSION-TELEGRAM.md` | Prompt sesi sisa Telegram; tidak relevan lagi. |

`buatTujuan()` dulu tinggal di `tujuan-telegram.ts` walaupun isinya dispatcher umum.
Sekarang pindah ke `src/backup/tujuan.ts` dan hanya mengenal `lokal`.

## Baris lama `tg:` di database

Tidak ada `DELETE`. `ambilOutbox(batas, pola)` menyaring tujuan yang punya transport siap
lewat `polaTujuanSiap()`, jadi baris `tg:*` lama tidak lagi memakan jatah 20 slot dan tidak
menahan pesan lain. Barisnya tetap tersimpan (tidak dibuang diam-diam).

## Jalur backup baru: `src/backup/kirim-wa.ts`

```
buatPaket() -> terverifikasi
  -> mode != folder
       -> kabarBackup()            teks ke WA_DEV_NUMBER, tanpa berkas   (setiap paket)
       -> mode == ringkas && hari Minggu
            -> antrePaketBackupWa() berkas .abk, jenis 'backup'          (mingguan)
```

Pagar `periksaPaketBackup()` — diperiksa **dua kali**, saat masuk antrean dan saat benar-benar
dikirim oleh `channels/whatsapp.ts`:

1. Nama wajib `backup-ringkas-<YYYYMMDD>-<HHMMSS>.abk` (regex). Mode lain ditolak.
2. Path wajib di dalam `data/backup/` — dicek `resolve` lalu `realpathSync`, jadi symlink
   yang menunjuk keluar tetap ditolak.
3. Berkas harus ada, berkas biasa, ukuran > 0, dan <= 20 MB (`BATAS_DOKUMEN` yang sudah
   dipakai ekspor bisnis).
4. `BACKUP_PASSPHRASE` wajib terisi.
5. `WA_DEV_NUMBER` wajib terisi; tujuan selalu nomor dev, bukan nomor lain.

`jenis: 'backup'` adalah nilai ketiga di `MasukanBerkas` (`src/memori.ts`). Alasan tidak
memakai `antreBerkas()` biasa: fungsi itu memanggil `periksaBerkasKeluar()` yang **sengaja**
memblokir `data/backup/`, `data/restore/`, `data/ctl/`, dan semua `.db`. Pagar itu tetap
berlaku untuk ekspor bisnis; paket backup punya aturannya sendiri yang lebih sempit.

## Perubahan perilaku yang perlu diketahui

- `BACKUP_TUJUAN` sekarang hanya mengenal `lokal`. Kalau `.env` masih berisi `telegram`,
  backup tetap jalan dan dev diberi tahu **sekali per job**, bukan gagal diam-diam.
- `backup_paket` di tool admin sekarang mengembalikan `dikirim_ke_wa` +
  `alasan_tidak_dikirim`, jadi model bisa menjelaskan tanpa menebak.
- Blok instruksi admin di `src/agents/agent.ts` menyebut bahwa paket ringkas bisa sampai di
  WhatsApp dan mode lengkap tidak pernah dikirim. Sebelumnya model tidak tahu apa pun soal itu.
- `BACKUP_PASSPHRASE` naik status: dulu hanya wajib untuk mode `lengkap`, sekarang juga
  wajib untuk mengirim berkas ringkas ke WhatsApp.

## Uji

Berkas baru `test/uji-backup-kirim-wa.mjs` — 31 cek:

- hanya `backup-ringkas-*` diterima; `backup-lengkap-*` ditolak dengan alasan yang menyebut
  "ringkas";
- path di luar `data/backup/` ditolak; berkas hilang ditolak; nama benar tapi folder salah
  ditolak;
- tanpa `BACKUP_PASSPHRASE`: ditolak, alasan menyebut env, **tidak ada baris antrean
  tertinggal**;
- tanpa `WA_DEV_NUMBER`: ditolak, kabar teks pun tidak masuk antrean;
- lengkap + passphrase + nomor dev: **tetap ditolak**;
- ringkas + passphrase + nomor dev: masuk antrean dengan `jenis: 'backup'`, tujuan nomor dev,
  teks pengantar ikut;
- berkas > 20 MB ditolak dengan alasan yang menyebut MB;
- kabar harian masuk antrean sebagai teks tanpa berkas.

Uji yang ditulis ulang: `test/uji-antrean-blokir.mjs` (15 cek) memakai tujuan mati netral.
Uji yang dipangkas: `test/uji-backup-paket.mjs` — blok tujuan Telegram dibuang, 70 -> 63 cek.

Hasil `test/jalankan-semua-uji.cmd`:

| Berkas | Cek | Gagal | Dilewati |
|---|---|---|---|
| uji-buku.mjs | 142 | 0 | 0 |
| uji-periksa-buku.mjs | 15 | 0 | 0 |
| uji-buku-sesi2.mjs | 153 | 0 | 0 |
| uji-setup-satu-langkah.mjs | 36 | 0 | 0 |
| uji-hpp.mjs | 70 | 0 | 0 |
| uji-faktur.mjs | 63 | 0 | 0 |
| uji-ekspor.mjs | 108 | 0 | 5 |
| uji-dashboard.mjs | 77 | 0 | 0 |
| uji-jadwal-buku.mjs | 59 | 0 | 0 |
| uji-backup.mjs | 35 | 0 | 0 |
| uji-backup-paket.mjs | 63 | 0 | 0 |
| uji-backup-pulih.mjs | 42 | 0 | 0 |
| uji-backup-jadwal.mjs | 47 | 0 | 0 |
| uji-backup-tool.mjs | 34 | 0 | 0 |
| **uji-backup-kirim-wa.mjs** | **31** | 0 | 0 |
| uji-reset.mjs | 52 | 0 | 0 |
| uji-devtools-aksi.mjs | 55 | 0 | 0 |
| uji-gaji.mjs | 153 | 0 | 1 |
| uji-batch-karyawan.mjs | 112 | 0 | 0 |
| uji-multibuku.mjs | 66 | 0 | 0 |
| uji-antrean-kirim.mjs | 18 | 0 | 0 |
| uji-antrean-blokir.mjs | 15 | 0 | 0 |
| uji-gabung-masuk.mjs | 11 | 0 | 0 |
| e2e-buku.mjs | 64 | 0 | 0 |
| e2e-gaji.mjs | 54 | 0 | 0 |
| uji-panel.mjs | 32 | 0 | 0 |
| **Total** | **1607** | **0** | **6** |

26 berkas. Sebelumnya 1633 cek di 27 berkas.

## Build + paket upload

- `npx vite build` sukses di `sandbox/`.
- `node boot.mjs` + `/healthz` = **200 ok** (port 4121, `WA_ENABLED=false`,
  `JADWAL_ENABLED=false`). Console hanya mencetak
  `[wa] dimatikan lewat WA_ENABLED=false`, `[jadwal] dimatikan lewat JADWAL_ENABLED=false`,
  `[flue] Server listening on http://localhost:4121` — **tidak ada lagi baris `[tg]`**.
  Catatan kecil: percobaan pertama ditolak `[dev] boot loop terdeteksi` karena
  `data/ctl/boot.json` dari sesi sebelumnya masih `beruntun: 3`. Itu penjaga yang bekerja
  sebagaimana mestinya, bukan bug; menghapus berkas itu cukup.
- `pack.cmd` -> `artifacts/pterodactyl-upload-2026-12-05.zip` (500,6 KB, 15 entry).
- Isi zip diperiksa langsung dengan `ZipFile.OpenRead`: `ENV-CONTOH.txt` dan `BACA-INI.txt`
  **tidak memuat satu pun** `TELEGRAM`. Lima baris `WAJIB` tetap utuh
  (`CUSTOM_BASE_URL`, `CUSTOM_API_KEY`, `CUSTOM_MODEL`, `WA_PAIRING_NUMBER`, `WA_DEV_NUMBER`).

## Belum terbukti

- Panel sungguhan.
- WhatsApp sungguhan: pasangan nomor + module backup yang dikirim + dibuka dengan passphrase.
- Keterbatasan nyata yang akan terasa saat mencoba: paket `ringkas` normal 2-5 MB jadi aman
  di bawah batas 20 MB, tetapi paket `+media` bisa melewatinya dan akan ditolak dengan alasan
  yang jelas. Itu memang disengaja — lebih baik ditolak daripada gagal di tengah kiriman.

## Langkah uji di panel

Panduan lengkap untuk user sudah ada di `docs/TES-BACKUP-WHATSAPP.md` (env wajib, uji A–H,
keluaran yang diharapkan, skrip pembuka `.abk` yang sudah diverifikasi, tabel gejala). Ringkasnya:

1. `BACKUP_ENABLED=true`, `BACKUP_PASSPHRASE=<frasa panjang>`, `WA_DEV_NUMBER=<nomor Anda>`.
2. Chat: `backup_paket` mode `ringkas` -> harus ada kabar teks di WhatsApp dan berkas
   `.abk` yang bisa dibuka dengan passphrase itu.
3. `backup_paket` mode `lengkap` -> berhasil di server, **tidak ada berkas** di WhatsApp.
4. Kosongkan `BACKUP_PASSPHRASE` -> `backup_paket` mode `ringkas` -> harus ditolak dengan
   alasan yang menyebut `BACKUP_PASSPHRASE`, paket tetap tersimpan lokal.

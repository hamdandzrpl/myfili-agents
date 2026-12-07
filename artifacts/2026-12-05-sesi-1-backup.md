# Sesi 1 — paket backup, pemulihan, autobackup (2026-12-05)

**Status: selesai lokal, build produksi lolos, uji otomatis 1437 cek / 0 gagal.**
**Belum diuji di server Pterodactyl** (tidak ada akses panel di sesi ini).

Rencana acuan: `artifacts/2026-12-05-rencana-backup-devtools.md` §3–§6, §12, §14.
Sesi 2 (devtools: inspeksi DB, log, diagnostik) **tidak** dikerjakan di sini.

## Tujuan

Satu tombol untuk menyelamatkan seluruh state aplikasi sebelum menyentuh server:
database, berkas masuk/ekspor, dan opsional kredensial WhatsApp — lalu bisa
dipulihkan utuh kalau ada yang rusak.

## Yang dibuat

| Berkas | Isi |
|---|---|
| `src/backup/salinan.ts` | Salinan konsisten tiap DB tanpa menghentikan proses (`VACUUM INTO` dari koneksi readOnly; fallback salin `.db`+`-wal`+`-shm`). Sesudahnya `quick_check` + hitung baris tabel kunci. |
| `src/backup/enkripsi.ts` | Format `BKP1` = `"BKP1"` + 16 salt + 12 IV + ciphertext + 16 tag; scrypt (N=2^15, r=8, p=1) -> AES-256-GCM. Kunci dari `BACKUP_PASSPHRASE`; kalau kosong, kunci acak di `data/.backup-key`. |
| `src/backup/paket.ts` | `buatPaket` (`ringkas`/`lengkap`/`folder`, `+media`), manifest (versi paket, mode, `dengan_auth`, `user_version`, sha256 tiap berkas, hitung baris DB), `bacaZip`, `verifikasiPaket`, `daftarPaket`, `rawatPaket`. |
| `src/backup/tujuan.ts`, `tujuan-telegram.ts` | Antarmuka `TujuanBackup { nama, siap(), kirim() }`; `lokal` selalu siap; `telegram` lewat `sendDocument`, batas 45 MB. |
| `src/backup/jadwal.ts` | 4 job: `backup-harian` 02:00 (ringkas, simpan 7), `backup-mingguan` Minggu 02:30 (lengkap, 4), `backup-bulanan` tgl 1 03:00 (lengkap, 3), `rawat-backup` 04:00. Kunci periode, penjaga disk < 500 MB. |
| `src/backup/pulihkan.ts` | Dua tahap: `rencanaPulihkan` (verifikasi paket, tolak skema masa depan, pratinjau baris lama vs sekarang, kode 6 angka 10 menit) dan `terapkanPulihkan` (kode sekali pakai, ekstrak ke `data/restore/<stamp>/`, tulis penanda). |
| `pulihkan-boot.mjs` | Dipanggil `boot.mjs` **sebelum** `dist/server.mjs`. Tidak ada penanda -> selesai tanpa biaya. Ada -> tukar isi `data/`, all-or-nothing. |
| `src/tools/backup.ts` | 4 tool admin: `backup_paket`, `daftar_backup`, `rencana_pulihkan`, `terapkan_pulihkan`. |

Pemasangan: `boot.mjs` (import `pulihkan-boot.mjs` lebih dulu), `src/jadwal.ts`
(`periksaJadwalBackup` tiap menit + `JADAL_UJI=backup-*`), `src/agents/agent.ts`
(4 tool hanya untuk `jidDev()` + blok instruksi), `src/buku/berkas.ts` (blokir
`data/restore`, `data/ctl`, `data/backup`), `.env.example`.

## Empat mode

| Mode | Isi | Enkripsi | `auth_state` |
|---|---|---|---|
| `ringkas` | 3 DB + manifest | ya (passphrase atau kunci acak) | tidak |
| `lengkap` | 3 DB + manifest | **wajib `BACKUP_PASSPHRASE`**, kalau kosong paket dibatalkan | ya |
| `folder` | salinan folder `data/` apa adanya | **tidak** | **tidak** |
| `+media` | tambahan `data/masuk/`, `data/ekspor/` | ikut mode | ikut mode |

`folder` sengaja tidak dienkripsi: untuk memeriksa isi paket dengan mata sendiri.
Karena itu `auth_state` dilarang di dalamnya.

## Urutan yang tidak boleh dibalik

Setiap job: **tulis paket -> verifikasi (sha256 + `quick_check`) -> baru hapus
yang lama**. Kalau verifikasi gagal, tidak ada yang dihapus. `rawatPaket` tidak
pernah menghapus paket terbaru, bahkan kalau retensinya 0.

Penjaga disk: sisa < 500 MB -> job dibatalkan dan dev dikabari, bukan gagal diam.

## Pemulihan

1. `rencana_pulihkan(berkas)` -> verifikasi paket, pratinjau (jumlah baris paket
   vs sekarang), kode 6 angka berlaku 10 menit, terikat ke sha256 paket + JID dev.
2. `terapkan_pulihkan(kode)` -> ekstrak ke `data/restore/<stamp>/`, tulis
   `data/restore/rencana.json`. **Database hidup belum disentuh.**
3. Restart server -> `pulihkan-boot.mjs` menukar isi `data/`, menulis
   `data/restore/laporan.json`.

Gagal di tengah -> data lama dikembalikan utuh; kegagalan pemulihan **tidak**
mematikan server.

### Jebakan yang ditemukan saat uji

Folder cadangan semula direncanakan `data/.sebelum-pulih-<stamp>/`. `renameSync`
folder ke subdirektori dirinya sendiri ditolak OS (`EINVAL`) di Windows dan
Linux. Sekarang folder cadangan **saudara** `data/`: `data.sebelum-pulih-<stamp>/`.
`auth_state` ditukar dengan pola sama (`auth_state.sebelum-pulih-<stamp>/`).

Kunci `data/.backup-key` sengaja tidak ikut di paket. Saat pemulihan, kunci lama
dibawa ke data baru supaya paket lama tetap terbaca.

## Keamanan

- Nama entri ZIP dinormalkan lewat `namaEntriZip()` (spasi -> `-`, `..` -> `_`)
  sehingga manifest dan ZIP selalu sepakat.
- `verifikasiPaket` menolak entri yang tidak tercatat di manifest (menutup celah
  "berkas tambahan tersembunyi").
- `namaStaging()` memangkas prefiks `data/`; entri yang keluar staging ditolak.
- `.env` **tidak pernah** masuk paket. `data/backup/`, `data/restore/`,
  `data/ctl/`, dan berkas `.sebelum-pulih-*` diblokir dari pengiriman WhatsApp.
- Semua tool backup/pemulihan hanya untuk nomor dev, dengan gerbang yang diulang
  di dalam `run` (bukan hanya saat pemasangan tool).

## Uji

`test/jalankan-semua-uji.cmd` sekarang memuat 4 berkas backup baru:

| Berkas | Cek |
|---|---|
| `test/uji-backup.mjs` (lama, backup pembukuan) | 35 |
| `test/uji-backup-paket.mjs` | 70 |
| `test/uji-backup-pulih.mjs` | 42 |
| `test/uji-backup-jadwal.mjs` | 44 |
| `test/uji-backup-tool.mjs` | 34 |

Hasil runner penuh: **1437 cek lolos, 0 gagal, 6 dilewati** (6 dilewati karena
mesin ini tidak punya Python ber-`openpyxl`/`Pillow`/`pypdf`; tidak terkait
backup). Baseline sesi E 1239 cek; bertambah 190 cek dari empat berkas backup baru.

Build: `npx vite build` sukses di `sandbox/` (hanya peringatan
`MODULE_LEVEL_DIRECTIVE` yang sudah ada sebelumnya). Smoke test:
`PORT=3999 WA_ENABLED=false JADWAL_ENABLED=false node boot.mjs` -> `GET /healthz`
= `ok`, `[pulih]` tidak mencetak apa pun (tidak ada rencana tertunda).

Uji sengaja tidak menyentuh data asli: berkas backup memakai folder sementara
(`data/uji-backup-*`) dan menghapus hanya paket yang dibuatnya sendiri.

## Yang belum / risiko

- **Belum diuji di server.** Tidak ada log panel untuk fitur ini. Yang terbukti
  hanya lokal.
- **Belum diuji lewat WhatsApp sungguhan**; tool dipanggil langsung di uji, bukan
  lewat model.
- **`data.sebelum-pulih-*` menumpuk** setelah beberapa pemulihan; belum ada
  pembersih otomatis (sengaja: data lama jangan dihapus tanpa keputusan dev).
- **`BACKUP_PASSPHRASE` hilang** -> paket `lengkap` lama tidak bisa dibuka. Kunci
  acak `data/.backup-key` hanya menyelamatkan paket `ringkas`/`folder`.
- **Kuota Telegram 45 MB**: paket `lengkap` dengan media bisa melebihi batas dan
  hanya tersimpan lokal.
- **`buatZip` dibatasi 500 entri**; paket `+media` dengan banyak berkas ditolak
  dengan pesan jelas (`terlalu_banyak_berkas`), bukan ZIP rusak.
- **Belum ada enkripsi untuk mode `folder`** — itu memang tujuannya, tapi berarti
  paket `folder` berisi data mentah dan harus disimpan di tempat aman.
- Sesi 2 (devtools: inspeksi DB, log, diagnostik) belum dikerjakan.

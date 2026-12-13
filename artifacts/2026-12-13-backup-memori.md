# Backup memori: `.abk` tiap jam diganti paket memori tiap 2 hari

Tanggal: 2026-12-13 (kesembilan)
Status: **terbukti lokal** (suite + build + boot nyata). **Belum diuji di panel.**

## Masalah yang diselesaikan

Sejak Google Sheets memegang pembukuan, paket `.abk` tiap jam menjadi duplikat yang mahal:

| Isi paket `ringkas` lama | Sudah punya salinan lain? |
|---|---|
| `pembukuan.db` | ya — Google Sheets (cermin + pemulihan otomatis saat boot) |
| `flue.db` | ya — bisa dibangun ulang runtime |
| `agent.db` | **tidak** |

Artinya tiap jam server membuat ZIP terenkripsi berisi 2 database duplikat + seluruh riwayat
chat, menulisnya ke disk, lalu mengirimkannya ke WhatsApp. Yang benar-benar tidak tergantikan
hanya sebagian kecil `agent.db`: tabel `profil`, `tugas`, `permintaan`, `pengaturan`.

## Yang berubah

### 1. Mode paket baru: `memori`

`src/backup/memori.ts` (baru) + cabang di `buatPaket()` (`src/backup/paket.ts`).

Isi paket:

| Entri | Keterangan |
|---|---|
| `data/agent.db` | salinan `VACUUM INTO`, lalu **`DELETE FROM arsip` + `VACUUM`** → hanya tabel ingatan |
| `memori-ringkasan.txt` | teks biasa, dibuka di HP tanpa alat: per nomor → fakta, pengingat, permintaan hapus, nama bot |

Tidak ikut: `arsip` (riwayat chat), `pembukuan.db`, `flue.db`, `auth_state/`, `outbox`/`kirim`/
`galat`/`job`/`pemakaian`/`alamat_kirim`/`backup_terkirim`.

Pembersihan arsip dilakukan pada **salinan**, bukan pada database yang sedang dipakai — trigger
FTS5 ikut menghapus indeks, lalu `VACUUM` supaya berkasnya benar-benar mengecil.

### 2. Jadwal: 2 job `.abk` tiap jam → 1 job memori tiap 2 hari

`src/backup/jadwal.ts`:

- `backup-harian` dan `backup-kirim` lama **keluar dari jadwal**.
- Job baru `backup-memori`: dicek tiap jam, tetapi hanya membuat paket kalau
  **sudah lewat `BACKUP_MEMORI_HARI` hari (default 2)** sejak paket memori terakhir
  **dan** isinya berubah (gerbang sidik yang sudah ada).
- `backup-kirim` tetap ada (dicek tiap jam) untuk mengantrekan paket memori yang belum terkirim.
- `backup-harian`/`backup-mingguan`/`backup-bulanan` masih bisa dipanggil manual lewat
  `jalan_job` — jalur lama tidak dihapus.

Pola "sudah lewat N hari sejak X terakhir" sudah dipakai `jatuhTempoKirim()`; versi hariannya
sekarang diekspor sebagai `jatuhTempoHari()`.

### 3. Pemulihan mode memori tidak menghapus database lain

`pulihkan-boot.mjs` dulu menukar **seluruh** `data/` dengan isi staging. Untuk paket memori itu
bencana: `pembukuan.db` dan `flue.db` tidak ada di paket, jadi keduanya akan hilang.

Sekarang ada cabang `pulihkanMemori()`: hanya `agent.db` (beserta `-wal`/`-shm`) yang ditukar,
lama dipindah ke `agent.sebelum-pulih-<stamp>.db`. Gagal di tengah → yang lama dikembalikan.

### 4. Jalur kirim menerima nama `memori`

`POLA_PAKET_TERKIRIM` di `src/backup/kirim-wa.ts`, `POLA_PAKET` di `paket.ts`, `POLA_NAMA` di
`impor-abk.ts`, dan pola stempel di `kirim-berkala.ts` semuanya menerima `memori`. Paket
`lengkap`/`folder` tetap **tidak pernah** keluar dari server.

### 5. Tool & tampilan

- `backup_paket` (chat "backup sekarang") sekarang membuat mode `memori`.
- `daftar_backup` melaporkan `ringkas` dari paket **memori** (retensi, umur, belum terkirim).
- Env baru dipantau `status_sistem`: `BACKUP_MEMORI_HARI`, `BACKUP_SIMPAN_MEMORI`.

## Env baru

| Env | Default | Arti |
|---|---|---|
| `BACKUP_MEMORI_HARI` | 2 | jarak hari antar paket memori; 1..30, selain itu 2 |
| `BACKUP_SIMPAN_MEMORI` | 8 | jumlah paket memori yang disimpan; 2..30 |

Env lama tetap sah: `BACKUP_ENABLED` (wajib `true`), `BACKUP_PASSPHRASE` (wajib untuk kirim),
`BACKUP_KIRIM_JAM`, `BACKUP_PAKSA_JAM`, `BACKUP_HANYA_JIKA_BERUBAH`.

Log boot sekarang:

```
[backup] memori tiap 2 hari (dicek tiap jam), simpan 8, kirim tiap 24 jam,
         hanya-jika-berubah=ya, paksa tiap 24 jam
```

## Bukti

- Suite penuh `test/jalankan-semua-uji.cmd`: **2777 LULUS / 0 GAGAL**
  (log mentah: `artifacts/uji-penuh-2026-12-13.txt`). Baseline sesi sebelumnya 2719.
- `npx vite build`: sukses.
- Boot nyata (`PORT=8791 WA_ENABLED=false JADWAL_ENABLED=false BACKUP_ENABLED=true`):
  `/healthz` **200** dan baris log di atas tercetak.
- Uji baru `test/uji-backup-memori.mjs` (35 cek): isi ZIP, arsip benar-benar kosong di salinan
  (bukan hanya "tidak disebut"), database asli utuh, ringkasan teks memuat fakta/pengingat/nama
  bot dan **tidak** memuat isi arsip, ringkasan tahan DB rusak/tidak ada, ukuran lebih kecil
  dari `ringkas` (5 KB vs 17 KB pada data uji), pemulihan mode memori tidak menyentuh
  `pembukuan.db`/`flue.db`, retensi 8, impor menerima nama `memori`.
- Uji lama diperbarui: `uji-backup-jadwal` (konfigurasi job + gerbang 2 hari + boot memori),
  `uji-backup-alur-jam` (tick per jam dengan jatuh tempo), `uji-backup-tool`,
  `uji-backup-kirim-berkala`, `uji-backup-sidik`.

## Yang perlu dilakukan di panel

1. Pastikan `/home/container/.env` berisi `BACKUP_ENABLED=true` dan `BACKUP_PASSPHRASE=...`.
2. Hapus/nonaktifkan `BACKUP_JAM_PAKET` lama (tidak lagi dipakai untuk jadwal otomatis).
3. Restart, lalu cek log boot memuat baris `[backup] memori tiap 2 hari ...`.
4. Kirim "backup sekarang" dari nomor dev → harus masuk `backup-memori-<stamp>.abk`.
5. Paket `.abk` lama di `data/backup/` tidak dihapus otomatis (retensi `ringkas` tetap 24).
   Kalau ingin bersih, hapus manual lewat File Manager setelah ada paket memori pertama.

## Catatan terbuka

- Belum diuji dengan data sungguhan di panel; ukuran nyata paket memori baru bisa dilihat setelah
  pemilik mengirim "backup sekarang".
- Ringkasan teks memuat fakta pribadi user dalam bentuk terbaca. Paket tetap terenkripsi BKP1,
  jadi isinya tidak terbaca tanpa `BACKUP_PASSPHRASE`.
- `BACKUP_JAM_PAKET`/`BACKUP_SIMPAN_RINGKAS` masih dibaca (jalur `ringkas` manual), tetapi tidak
  lagi memengaruhi jadwal otomatis.

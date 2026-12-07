# Sesi 5 backup — jujur soal kiriman, jadwal paket fleksibel

Tanggal: 2026-12-06 (Asia/Jakarta)
Status: **selesai lokal, belum diuji di panel**
Suite: `jalankan-semua-uji.cmd` -> **1753 LULUS / 0 GAGAL / 6 DILEWATI** (baseline 1718)
Panel build: `node test/uji-panel.mjs` -> SEMUA CEK LULUS

---

## Masalah yang diperbaiki

### 1. Paket backup manual terkirim dua kali

Gejala yang dilaporkan: dua berkas `.abk` beruntun (09:54 lalu 10:00), yang kedua memakai
caption "Backup otomatis (...) Simpan berkas ini di luar server."

Sebab: `backup_paket` manual membuat paket dan mengantrekannya ke WhatsApp, tetapi **tidak**
mencatat di tabel `backup_terkirim`. Job `backup-kirim` (tiap 2 jam) membaca tabel itu untuk
memilih paket yang belum terkirim, jadi paket manual dianggap belum pernah dikirim.

Perbaikan (`src/tools/backup.ts`):

```ts
const kirim = hasil.mode === 'ringkas' ? antrePaketBackupWa(hasil.jalur) : undefined;
if (kirim?.ok) catatBackup(kirim.nama, 'antre');
```

Hanya dicatat kalau `antrePaketBackupWa` benar-benar berhasil. Kalau kirim gagal, tidak ada
catatan `'antre'`, jadi paketnya masih bisa dicoba jalur berkala.

### 2. Frekuensi paket tidak bisa diatur

Sebelumnya `backup-harian` selalu 02:00 sekali sehari. Sekarang ada dua env:

| Env | Default | Arti |
|---|---|---|
| `BACKUP_JAM_PAKET` | `24` | `24` = sekali sehari 02:00 (perilaku lama). `1..23` = paket ringkas tiap N jam lewat `setiapJam` yang sudah ada. Nilai di luar rentang = kembali ke 24. |
| `BACKUP_SIMPAN_RINGKAS` | `7` | Retensi paket ringkas, dijepit 3..72. |

`JOB_BACKUP` sekarang diekspor sebagai hasil `konfigurasiJobBackup()` (fungsi), dan daftar
itu dibaca ulang di `periksaJadwalBackup` serta `jalankanJobBackup`, sehingga uji bisa
mengubah env tanpa memuat ulang modul. `jamPaketBackup()` dan `simpanRingkasBackup()` juga
diekspor.

Kunci periode untuk job berulang sudah berbentuk `backup-harian:YYYY-MM-DDTHH`, jadi slot per
jam otomatis terpisah tanpa kode baru.

**Perilaku tanpa env tetap sama persis**: `backup-harian` jam 2, menit 0, tanpa `setiapJam`,
retensi ringkas 7.

### 3. Log konfigurasi saat boot

`logKonfigurasiBackup()` dipanggil dari `src/app.ts` setelah `logFitur()`:

```
[backup] paket tiap 24 jam (02:00), simpan 7, kirim tiap 2 jam
```

Dengan `BACKUP_JAM_PAKET=6` dan `BACKUP_SIMPAN_RINGKAS=24`:

```
[backup] paket tiap 6 jam (06:00), simpan 24, kirim tiap 2 jam
```

Hanya angka konfigurasi; tidak ada passphrase, nomor, atau path.

### 4. Berkas yang gagal 5x dulu hilang diam-diam

Dulu `src/kirim/antrean.ts` hanya `tandaiTerkirim()` baris yang sudah 5 percobaan: berkasnya
tidak pernah dikirim, tapi juga tidak ada kabar apa pun. User sudah diberi tahu "sedang
dikirim", lalu tidak pernah menerima apa-apa.

Sekarang:

- Tabel `outbox` mendapat dua kolom baru (`galat_terakhir TEXT`, `status TEXT`) lewat
  `tambahKolom` (aman untuk DB lama).
- `gagalKirim(id, alasan)` menyimpan alasan kegagalan terakhir.
- `gagalPermanen(id, alasan)` menulis `terkirim = sekarang` **dan**
  `status = 'gagal_permanen'` — baris tidak dicoba lagi tetapi jejaknya tetap ada.
- `laporGagalPermanen()` mengirim **tepat satu** pesan ke `WA_DEV_NUMBER` lewat outbox:
  nama berkas, tujuan, jumlah percobaan, alasan terakhir. Berkasnya sendiri tidak dikirim.
- `bersihkanOutbox()` tidak menghapus baris `gagal_permanen`.
- `status_sistem` menambah field `gagal_kirim`, dan `diagnosa()` memberi catatan kalau ada.
- `daftar_backup` menambah field `gagal_kirim` (dibatasi jenis `backup`).

Kalimat instruksi pembukuan juga diganti (`src/agents/instruksi-buku.ts`): kiriman bisa gagal,
sistem memberi tahu dev, dan model tidak boleh bilang "sudah terkirim"/"sudah diterima".

---

## Bukti uji

| Berkas uji | Cek baru | Isi |
|---|---|---|
| `test/uji-backup-jadwal.mjs` | 19 | `jamPaketBackup()` default 24; `=1` -> `setiapJam:1`; `=6` -> slot 12:00; `=0`/`=99` kembali 24; `simpanRingkasBackup()` 3..72; kunci per slot |
| `test/uji-backup-kirim-berkala.mjs` | 6 | `backup_paket` manual tercatat `antre`; `kirimBerkala` berikutnya `tidak_ada_baru`; tetap satu baris antrean; kirim gagal tidak dicatat |
| `test/uji-ekspor.mjs` | 7 | berkas gagal 5x -> satu kabar dev, nomor dev benar, menyebut `5x` dan alasan asli, tidak dicoba ke-6, tidak ada kabar kedua |

Tambahan perbaikan pada uji lama: `uji-backup-tool.mjs` dan `uji-impor-abk.mjs` kini memanggil
`closeMemori()` sebelum menghapus folder uji. Sebelumnya keduanya gagal `EPERM` di Windows
karena `daftar_backup` membuka DB memori dan Windows mengunci folder selama koneksi terbuka.
`daftar_backup` juga menangkap galat saat membaca tabel outbox, supaya daftar paket tetap bisa
dilihat walau DB memori bermasalah.

Hasil akhir:

```
LULUS=1753 GAGAL=0 DILEWATI=6
SEMUA CEK LULUS
SEMUA UJI PEMBUKUAN LULUS
```

6 yang dilewati sama seperti baseline: validasi XLSX/PNG/PDF/ZIP butuh Python ber-`openpyxl`/
`Pillow`/`pypdf` yang tidak ada di mesin ini, plus satu validasi slip.

`uji-panel.mjs` (build produksi `boot.mjs` + `dist/server.mjs`): **SEMUA CEK LULUS**.

---

## Yang belum terbukti

1. **Belum diuji di panel.** Semua bukti di atas lokal.
2. **`BACKUP_JAM_PAKET=1` di server sungguhan** belum dicoba 24 jam: apakah 24 paket ringkas
   per hari benar-benar muat dan apakah retensi 7 cukup (kalau tidak, paket cepat terhapus;
   naikkan `BACKUP_SIMPAN_RINGKAS`).
3. **Kabar `gagal_permanen` ke WhatsApp sungguhan** belum terlihat; yang terbukti baru baris
   outbox + pemanggilan pengirim palsu di uji.
4. **`daftar_backup` di panel** belum dipanggil dengan data `gagal_permanen` nyata.

---

## Berkas yang berubah

- `flue/apps/agent/src/tools/backup.ts` — A + `gagal_kirim` di `daftar_backup`
- `flue/apps/agent/src/backup/jadwal.ts` — B + C
- `flue/apps/agent/src/app.ts` — panggil `logKonfigurasiBackup()`
- `flue/apps/agent/src/kirim/antrean.ts` — D
- `flue/apps/agent/src/memori.ts` — kolom outbox, `gagalPermanen`, `daftarGagalPermanen`
- `flue/apps/agent/src/devtools/status.ts` — `gagal_kirim` + catatan diagnosa
- `flue/apps/agent/src/agents/instruksi-buku.ts` — D3
- `flue/apps/agent/.env.example` — dua env baru (dikomentari)
- `flue/apps/agent/test/uji-backup-jadwal.mjs`, `uji-backup-kirim-berkala.mjs`,
  `uji-ekspor.mjs`, `uji-backup-tool.mjs`, `uji-impor-abk.mjs`
- `docs/STATUS.md`, `docs/CODE-MAP.md`, `AGENTS.md`, `HANDOFF.md`

Tidak ada dependency baru. Skema `pembukuan.db` tidak berubah.

# 2026-12-06 — "Model tidak bisa pembukuan": diagnosis + rencana satu batch

Ditulis oleh **sesi planner**. Sesi ini **tidak mengubah kode**. Isinya: apa yang sudah
diperiksa beserta buktinya, tiga sebab yang mungkin, dan satu paket perbaikan untuk sesi
coder berikutnya.

---

## 1. Gejala yang dilaporkan user

> "sesi sebelumnya mengacaukan beberapa hal, salah satunya model jadi ga bisa melakukan
> pembukuan, ini juga belum benar dari tadi"

Tambahan dari screenshot WhatsApp: `[GALAT] 06-12 07:59 Sumber: whatsapp Pesan: koneksi
terputus (kode 515)`.

---

## 2. Yang sudah diperiksa di sesi ini (semua bisa dicek ulang)

### 2.1 Rantai gerbang pembukuan

```
.env  BUKU_ENABLED
  -> src/buku/db.ts:21  bukuAktif()      default FALSE (regex 1|true|ya)
  -> src/agents/agent.ts:138  buku = bukuAktif() && user ? aksesBuku(jid) : undefined
  -> src/buku/akun.ts:404  aksesBuku()   boleh_keuangan = peran di {pemilik,admin,akuntan}
  -> src/agents/agent.ts:161  tool keuangan dipasang HANYA kalau boleh_keuangan
  -> src/agents/agent.ts:297  blok instruksi pembukuan juga HANYA kalau boleh_keuangan
```

Artinya: **satu env mati = model tidak melihat satu pun tool pembukuan dan tidak menerima
aturan pembukuan.** Bukan "tool gagal", tapi "tool tidak ada".

### 2.2 Bukti lokal bahwa flag mati memang mematikan pembukuan

`test/uji-panel.mjs` (build produksi sungguhan, `boot.mjs` + `dist/server.mjs`):

- `BUKU_ENABLED=false` → `buku_tools=-` (nol tool), tidak ada blok instruksi, database
  pembukuan **tidak dibuat**.
- `BUKU_ENABLED=true` → `atur_usaha` muncul, setelah setup tool lengkap, restart tetap
  terdaftar, `JADWAL_UJI=buku-rekap-harian` jalan.

Hasil: `node test/uji-panel.mjs` → **SEMUA CEK LULUS**.

### 2.3 Env yang benar-benar ada

| Sumber | `BUKU_ENABLED` |
|---|---|
| `sandbox/.env` (env lokal yang dipakai uji) | **tidak ada** |
| `ENV-CONTOH.txt` di `artifacts/pterodactyl-upload-2026-12-06.zip` (07:53) | `# BUKU_ENABLED=false` — **dikomentari** |
| `.env.example` di app | `# BUKU_ENABLED=false` — dikomentari |

`docs/STATUS.md` butir **0m** (baris ~760) sudah menulis sendiri:
"**`BUKU_ENABLED` belum pernah dinyalakan untuk user sungguhan.** Default `false`; uji
menyalakannya per proses dengan database sementara."

Jadi pembukuan **belum pernah** menyala di panel. Bukan rusak oleh sesi kemarin — memang
belum pernah dinyalakan.

### 2.4 Kode pembukuan tidak hilang / tidak rusak

- `sandbox/src` identik dengan `flue/apps/agent/src` (tidak ada drift).
- `dist/providers-DLOUw_c1.mjs` (hasil build terakhir) memuat `bukuAktif`, `BUKU_ENABLED`,
  `pilih_buku`, `daftar_buku`, `catat_penjualan`, `tambah_karyawan_batch`, `impor_karyawan`,
  `periksa_buku`, `ekspor_laporan`, `status_sistem`, `blokBukuBelumAda`, `BUKU_GAJI`.
  Jadi zip 07:53 memang membawa mesin pembukuan utuh.
- `buku.json` yang dihapus (rename 2026-12-02) **tidak dirujuk kode mana pun**; data lama
  format JSON itu tidak pernah dipakai versi SQLite sekarang. Tidak ada migrasi yang
  seharusnya jalan.

### 2.5 Migrasi database bukan penghalang

Disalin `sandbox/data/pembukuan.db` asli (versi skema **3**, isi `usaha` = "Toko Dbg",
`pengguna` = 628111222333 pemilik, tabel `buku_aktif` belum ada), lalu dijalankan
`koneksiBuku()` sungguhan:

- hasil: `user_version` 3 → **5** sukses, `usaha.tipe_buku = 'usaha'`, `pengguna` utuh,
  `buku_aktif` kosong (normal, jatuh ke buku pertama).

Jadi walau di panel ada database lama, ia akan naik sendiri tanpa error.

### 2.6 Kode 515

`baileys@6.7.24` `lib/Types/index.d.ts`: `restartRequired = 515`.
`src/channels/whatsapp.ts:163-186` hanya menangani khusus `loggedOut` (401) dan `405`.
Kode 515 jatuh ke jalur umum: `laporGalat('whatsapp', ...)` (kirim `[GALAT]` ke dev) lalu
reconnect dengan jeda `min(60s, 2s*(n+1))`.

Padahal 515 = "restart required" = WhatsApp minta socket dibuka ulang **segera**; menurut
`README.md` baileys baris 398-401, itu normal setelah pairing pertama. Jeda + laporan galat
untuk kode ini salah: user melihat error padahal bukan error, dan penyambungan tertunda
sampai 2-4 detik (bisa lebih kalau berulang).

---

## 3. Tiga sebab yang mungkin, urut kemungkinan

| # | Sebab | Bukti pendukung | Cara memastikan |
|---|---|---|---|
| **A** | `BUKU_ENABLED` tidak ada / `false` di `.env` panel | §2.2, §2.3, §2.4 — dan STATUS.md 0m | Buka `.env` panel, lihat barisnya |
| **B** | Flag nyala, tapi `data/pembukuan.db` di panel **sudah punya usaha** milik nomor lain (sisa uji, atau JID berubah bentuk LID ↔ nomor) sehingga nomor user "tidak terdaftar" dan `boleh_atur=false` → **jalan buntu permanen**: tidak dapat tool, tidak bisa membuat buku baru | `aksesBuku()`: `boleh_atur = !ada \|\| peran==='pemilik'` | Lihat isi tabel `usaha` + `pengguna` di DB panel |
| **C** | Flag nyala, buku belum ada, tapi model tetap menolak | belum ada bukti | Uji kalimat konkret, lihat log |

Sebab A dan B menghasilkan gejala yang sama persis di chat ("saya belum bisa pembukuan"),
jadi **jangan menebak** — pastikan dulu lewat `.env` dan isi database.

---

## 4. Rencana satu batch untuk sesi coder

Urutannya penting: **langkah 0 dikerjakan user, bukan kode.** Kalau langkah 0 berhasil,
tidak ada kode yang perlu diubah untuk masalah pembukuan.

### Langkah 0 — user: nyalakan flag di panel (bukan perubahan kode)

Di `/home/container/.env` tambahkan:

```env
BUKU_ENABLED=true
BUKU_GAJI=true        # hanya kalau gaji juga mau dipakai
```

Lalu restart. Uji dengan kalimat konkret, bukan "bisa pembukuan?":

> "buat buku usaha Toko Uji, uang di kas 100 ribu"

Yang harus terjadi: bot memanggil `atur_usaha`, membalas nama buku + saldo tercatat.
Lalu "catat penjualan 50 ribu, HPP 30 ribu" → harus ada nomor transaksi.

Kalau berhasil → **masalah selesai**, sesi coder hanya mengerjakan langkah 1-2 (pencegahan).

Kalau **tetap gagal** → lanjut langkah 0b.

### Langkah 0b — bukti untuk membedakan sebab B dan C

Tanpa shell di panel, dua jalan:

1. **File Manager panel**: unduh `data/pembukuan.db`, buka dengan DB Browser for SQLite,
   lihat `SELECT id,nama,pemilik_jid FROM usaha;` dan
   `SELECT usaha_id,jid,peran,aktif FROM pengguna;`.
2. **Backup**: kirim `backup_paket` mode `ringkas` (butuh `BACKUP_PASSPHRASE`) → `.abk`
   masuk WhatsApp dev → buka dengan `node` + `src/backup/` (lihat `docs/TES-BACKUP-WHATSAPP.md`).

Yang dibaca:
- tabel `usaha` kosong → sebab **C** (model/instruksi).
- tabel `usaha` ada isinya, `pengguna` memuat JID yang **berbeda bentuk** dari nomor user
  (mis. `...@lid` vs `628...@s.whatsapp.net`, atau nomor uji) → sebab **B**.

### Langkah 1 — kode: flag kelihatan di log saat boot (kecil, aman)

Masalah sekarang: satu-satunya cara tahu flag mati adalah membaca `.env` atau menebak dari
balasan model. Tambahkan satu baris di `src/app.ts` (dekat `logNomorDev()`):

```
[buku] BUKU_ENABLED=false: tool pembukuan tidak dipasang
[buku] BUKU_ENABLED=true, BUKU_GAJI=false
```

Aturan: **jangan pernah mencetak nilai env rahasia**; hanya nyala/mati. Ini yang membuat
kejadian ini tidak terulang. Tidak menyentuh logika bisnis.

### Langkah 2 — kode: kode 515 (`restartRequired`) diperlakukan benar

Di `src/channels/whatsapp.ts`, cabang `connection === 'close'`:

- `kode === DisconnectReason.restartRequired` (515) → **sambung ulang langsung** (tanpa jeda,
  tanpa `laporGalat`), cukup `console.log('[wa] restart diminta WhatsApp (515), sambung ulang')`.
- 401 dan 405 tetap seperti sekarang.
- Kode lain: perilaku sekarang (backoff + lapor) tidak diubah.

Uji baru (tanpa socket, tanpa jaringan): fungsi pemilih tindakan dipisah supaya bisa diuji —
`{ sambungUlang: 'segera'|'jeda'|'berhenti', lapor: boolean }` untuk 401/405/515/408/440.

### Langkah 3 — kode, HANYA kalau langkah 0b menunjukkan sebab B

Buku yang pemiliknya tidak bisa dijangkau adalah jalan buntu: nomor itu tidak dapat tool,
dan tidak bisa membuat buku baru karena `ada_usaha` sudah true.

Perbaikan paling kecil yang aman: tool dev (bukan user biasa)
**`perbaiki_akses_buku`** di `src/tools/devtools.ts`, gerbang `WA_DEV_NUMBER` +
`DEVTOOLS_ENABLED`, dua mode:

- `daftar`: tampilkan `usaha` (id, nama, pemilik_jid **disamarkan**) dan `pengguna`
  (usaha_id, jid disamarkan, peran, aktif).
- `ganti_pemilik`: pindahkan `pemilik_jid` + baris `pengguna` pemilik dari JID lama ke JID
  nomor dev, dalam satu transaksi, dengan `catatAudit`.

Wajib: hanya JID yang disamarkan yang tampil; nomor penuh tidak pernah dikembalikan ke model.

Kalau langkah 0b menunjukkan sebab **C** (tabel `usaha` kosong tapi model tetap menolak),
**jangan** tambah tool. Yang diperiksa: apakah `atur_usaha` benar-benar terpasang (log
langkah 1 + `uji-panel.mjs`), lalu kualitas model (`CUSTOM_MODEL`) — masalahnya di instruksi
atau model, bukan di kode pembukuan.

### Langkah 4 — dokumen: cara menyalakan pembukuan terlihat

`BUKU_ENABLED` sekarang terkubur sebagai komentar di antara 20 baris opsional. Di
`pack-upload.ps1` (template `ENV-CONTOH.txt` **dan** `BACA-INI.txt`) tambahkan blok kecil:

```
11. MENYALAKAN PEMBUKUAN
    Tambahkan ke .env lalu restart:
      BUKU_ENABLED=true
      BUKU_GAJI=true     (opsional, untuk gaji)
    Setelah restart, chat: "buat buku usaha <nama>, uang di kas <jumlah>".
```

Tanpa ini, kejadian yang sama akan terulang di klien berikutnya (workspace hasil
`duplikat-workspace`).

---

## 5. Bukti yang harus dihasilkan sesi coder

```powershell
# dari sandbox/
cmd /c "test\jalankan-semua-uji.cmd"     # harus tetap 0 GAGAL; angka naik karena uji baru
node test/uji-panel.mjs                  # bukti flag mati vs nyala di build produksi
```

Target: baseline sekarang **1718 cek / 0 gagal / 6 dilewati / 30 berkas** (dari HANDOFF),
ditambah cek baru untuk 515 (≥4 cek) dan log flag (≥2 cek).

Lalu `cmd /c pack.cmd`, dan user menguji di panel:

1. Log panel memuat `[buku] BUKU_ENABLED=...` — **bukti baru**, sebelumnya tidak ada.
2. Chat "buat buku usaha ..." → `atur_usaha` jalan.
3. Chat "catat penjualan ..." → nomor transaksi muncul, gambar ringkasan masuk.
4. Log tidak lagi memuat `[GALAT] ... koneksi terputus (kode 515)`.

---

## 6. Batas lingkup (jangan dikerjakan di batch ini)

- **Bug banjir notifikasi backup** (`src/backup/jadwal.ts`, `tandai` di dalam `try`) —
  sudah punya prompt sendiri di `docs/NEXT-SESSION.md` (Sesi 3). Jangan dicampur.
- **`backup-mingguan`/`backup-bulanan` mode `lengkap` tanpa passphrase** — keputusan produk,
  belum diambil.
- **Restore/pemulihan di panel** — belum pernah diuji, risiko terpisah.
- **Menambah fitur pembukuan baru** — tidak diminta.

---

## 7. Ringkasan untuk user (satu paragraf)

Kode pembukuan tidak hilang dan tidak rusak; bukti lokal menunjukkan mesinnya utuh dan
migrasi database aman. Yang terjadi: **saklarnya belum pernah dinyalakan di server**
(`BUKU_ENABLED` default mati, dan file contoh yang diupload pun mengomentari baris itu).
Karena saklar itu juga yang memutus aturan pembukuan dari model, bot tidak sekadar "gagal
mencatat" — ia benar-benar tidak tahu fitur itu ada. Perbaikannya satu baris di `.env` +
restart; sisanya pekerjaan pencegahan supaya tidak tertukar lagi dengan masalah lain.

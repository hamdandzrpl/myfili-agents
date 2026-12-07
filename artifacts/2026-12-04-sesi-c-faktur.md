# Sesi C — Faktur utang/piutang

Tanggal: 2026-12-04 (lokal, Windows). Status: **selesai lokal, belum diuji di server.**

## Masalah yang ditutup

Model dulu menjawab "invoice kredit belum bisa dibukukan sebagai utang". Itu **benar**:
tidak ada tool untuk mencatat faktur tanpa uang tunai. Satu-satunya jalur waktu itu
`catat_transaksi`, dan tool itu **selalu menyentuh kas**. Kalau faktur kredit dipaksa lewat
`catat_transaksi`, kas langsung berkurang padahal uang belum keluar, dan utangnya tidak pernah
tercatat. Neraca tetap seimbang (Kas turun, Persediaan naik) sehingga kesalahannya tidak
kelihatan dari balance.

## Yang ditambahkan

### 1. Tabel `faktur` (migrasi `user_version` 3 -> 4)

```sql
CREATE TABLE IF NOT EXISTS faktur (
  id, usaha_id, nomor, arah, pihak, jumlah, tanggal, tempo, keterangan,
  status, jurnal_id, jurnal_lunas_id, tanggal_lunas, dibuat, dibuat_oleh,
  UNIQUE (usaha_id, nomor)
);
```

Hanya `CREATE TABLE IF NOT EXISTS` + dua index. **Tidak ada tabel lama yang diubah.** Buku lama
(seed lama) tetap bisa memakai tool ini karena akun `2101 Hutang Usaha` dan `1201 Piutang Usaha`
sudah ada di seed sejak awal — tidak perlu menambah akun maupun kategori seed baru.

### 2. `src/buku/faktur.ts` (mesin)

- `catatFaktur()` — satu jurnal, satu transaksi database, lewat `postingJurnal`:
  - `utang`: akun kategori (Persediaan/Beban) **DEBIT**, Hutang Usaha 2101 **KREDIT**
  - `piutang`: Piutang Usaha 1201 **DEBIT**, akun pendapatan kategori **KREDIT**
  - Kas tidak pernah disentuh. Menolak kategori yang akunnya kas/bank, dan menolak kategori yang
    sama dengan akun lawan.
- `lunasiFaktur()` — satu jurnal Kas <-> Hutang/Piutang Usaha, lalu `status = 'lunas'`.
  Faktur yang sudah lunas **ditolak** (`faktur_sudah_lunas`).

### 3. Dua tool di `src/tools/buku.ts`

| Tool | Fungsi |
|---|---|
| `catat_faktur` | arah, pihak, jumlah, kategori, tempo, tanggal, keterangan, kunci_unik |
| `catat_pelunasan` | faktur_nomor, akun_kas, tanggal, keterangan, kunci_unik, izinkan_saldo_minus |

Keduanya dipasang untuk semua peran keuangan (pemilik/admin/akuntan), sama seperti
`catat_transaksi`. `catat_pelunasan` memakai gerbang `saldo_minus` yang sudah ada untuk arah
utang.

### 4. Instruksi (`src/agents/instruksi-buku.ts`)

Blok baru **FAKTUR KREDIT (utang/piutang) — aturan wajib**: faktur/nota/invoice/tempo/kredit ->
`catat_faktur`, jangan `catat_transaksi`; kas hanya bergerak di `catat_pelunasan`; kalau arah
belum jelas tanya SATU hal. Dua tool baru juga masuk daftar tool dan aturan "ok: false berarti
belum tersimpan".

## Bukti: saldo per akun sebelum/sesudah

Dari `test/uji-faktur.mjs` (63 cek, semua lulus). Saldo diambil dari `saldoAkun()`, fungsi yang
sama dengan laporan — bukan dihitung di uji.

| Langkah | Kas 1101 | Persediaan 1301 | Hutang 2101 | Piutang 1201 | Penjualan 4101 |
|---|---|---|---|---|---|
| Saldo awal | 20.000.000 | 0 | 0 | 0 | 0 |
| Faktur utang 5.000.000 (kredit) | **20.000.000** (tetap) | 5.000.000 | 5.000.000 | 0 | 0 |
| Faktur piutang 3.000.000 (kredit) | **20.000.000** (tetap) | 5.000.000 | 5.000.000 | 3.000.000 | 3.000.000 |
| Pelunasan utang 5.000.000 | 15.000.000 | 5.000.000 | 0 | 3.000.000 | 3.000.000 |
| Pelunasan piutang 3.000.000 | 18.000.000 | 5.000.000 | 0 | 0 | 3.000.000 |

Bukti baris jurnal (query langsung `jurnal_baris`):
- faktur utang: `1301 debit 5.000.000`, `2101 kredit 5.000.000`, **tidak ada baris 1101**
- faktur piutang: `1201 debit 3.000.000`, `4101 kredit 3.000.000`, **tidak ada baris 1101**
- pelunasan utang: `2101 debit 5.000.000`, `1101 kredit 5.000.000`
- pelunasan piutang: `1101 debit 3.000.000`, `1201 kredit 3.000.000`

## Cek lain yang dibuktikan

- `kunci_unik` idempoten: panggilan kedua `sudah_ada: true`, nomor faktur sama, jurnal tidak
  bertambah, hutang tidak bertambah dua kali.
- Pelunasan dua kali ditolak (`faktur_sudah_lunas`) dan kas tidak berubah karena penolakan.
- Periode tertutup menolak faktur **dan** pelunasan; setelah `bukaPeriode`, pelunasan berhasil.
- Kategori tidak dikenal mengembalikan `pilihan` (daftar kategori jenis yang sesuai).
- Nomor faktur tidak ada mengembalikan `faktur_tidak_ada` + daftar faktur terbuka.
- Tanggal tidak ada di kalender ditolak (`tanggal_tidak_valid`).
- Nomor asing ditolak (`belum_terdaftar`).
- Pelunasan utang yang membuat kas minus ditahan (`saldo_minus`), tersimpan hanya setelah
  `izinkan_saldo_minus: true`.
- `catat_transaksi` dan `catat_penjualan` **tidak berubah**; uji lamanya tetap hijau.
- Buku tetap balance di akhir (`selisih 0`), neraca balance.

## Hasil uji

- `test/jalankan-semua-uji.cmd`: **1096 cek lolos, 0 gagal, 6 dilewati** (14 berkas uji).
  Mesin ini tidak punya Python ber-`openpyxl`/`Pillow`/`pypdf`, jadi 6 validasi format ekspor
  dilewati. Baseline sesi sebelumnya 1032 lolos + 6 dilewati; naik 64 (63 cek baru di
  `uji-faktur.mjs` + 1 cek "tabel faktur ada" di `uji-buku.mjs`).
- `npx vite build`: sukses (`dist/server.mjs`, `dist/app.mjs`, `dist/providers-*.mjs`).
  Peringatan `MODULE_LEVEL_DIRECTIVE "use agent"` sudah ada sejak sebelumnya, bukan dari sesi ini.

## Berkas yang berubah

- `src/buku/db.ts` — `VERSI_SKEMA = 4`, DDL tabel `faktur`, catatan migrasi
- `src/buku/faktur.ts` — **baru**
- `src/tools/buku.ts` — `catatFakturTool`, `catatPelunasanTool`
- `src/agents/instruksi-buku.ts` — blok aturan faktur + daftar tool
- `src/agents/agent.ts` — pemasangan dua tool
- `test/uji-faktur.mjs` — **baru** (63 cek)
- `test/jalankan-semua-uji.cmd` — tambah `uji-faktur.mjs`
- `test/uji-buku.mjs`, `test/uji-gaji.mjs`, `test/uji-backup.mjs` — `user_version` 3 -> 4,
  cek tabel `faktur`

## Belum diuji

- Belum dijalankan di panel Pterodactyl.
- Belum diuji dengan model sungguhan lewat WhatsApp (apakah model benar memilih `catat_faktur`
  untuk kalimat "beli kredit tempo 30 hari"). Uji di sini membuktikan **mesin dan tool**, bukan
  perilaku model.
- Faktur belum punya pelunasan sebagian (cicilan). Saat ini satu faktur = satu pelunasan penuh.

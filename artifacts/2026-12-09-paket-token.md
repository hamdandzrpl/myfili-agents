# Paket hemat token "B. Aman" — 2026-12-09

Semua bukti **lokal**. Belum ada yang diuji di panel Pterodactyl maupun lewat WhatsApp
sungguhan. Model sungguhan dipakai hanya untuk uji pemakaian tool (`uji-model-nyata-*`),
bukan untuk uji prompt/cache.

## 1. Ukur dulu: berapa besar yang dikirim tiap turn

Alat ukur baru `test/ukur-token.mjs` (bukan bagian suite; menjalankan server penuh 3 kali
dengan model stub, tanpa biaya). Angkanya dari wire request asli, bukan perkiraan. Stub
`test/stub-memori.mjs` sekarang melaporkan `prompt_chars`, `tools_chars`, `jumlah_tool`.

| Skenario | system prompt | skema tool | total | ≈ token (char/3.5) |
|---|---|---|---|---|
| user biasa (tanpa pembukuan) | 8.675 char | 7.282 char (11 tool) | 15.957 | ~4.559 |
| pemilik pembukuan + gaji | 30.497 char | 48.372 char (64 tool) | 78.869 | ~22.534 |
| nomor dev + devtools | 12.920 char | 14.737 char (29 tool) | 27.657 | ~7.902 |

Temuan: biaya terbesar bukan system prompt, tapi **skema tool**. Pemilik pembukuan+gaji
mengirim 64 tool; skema JSON-nya ~13.800 token, lebih besar dari seluruh instruksi.

## 2. Yang dikerjakan

### a. Pengukuran pemakaian token (`pemakaian`)

- Tabel baru `pemakaian` di `data/agent.db` (`CREATE TABLE IF NOT EXISTS`; skema
  pembukuan/gaji tidak disentuh).
- `catatPemakaian()` + `ringkasPemakaian()` di `src/memori.ts`.
- Dicatat dari `useResponseFinish` di `src/agents/agent.ts` (satu baris per balasan,
  angka dari `response.usage`). Angka 0 dibuang supaya percakapan internal tidak menambah baris.
- Tool dev `pemakaian_token` di `src/tools/devtools.ts` (hanya nomor dev): total per
  N hari, rata-rata input per balasan, dan per-nomor (nomor disamarkan `samarkan()`).
- Bukti: `test/uji-pemakaian.mjs` (17 cek) + `test/e2e-pemakaian.mjs` (14 cek).

### b. Urutan prompt untuk cache prefix

"Waktu sekarang: ..." dipindah ke **paling akhir** blok instruksi. Isinya berubah tiap
menit; kalau di depan, ia memotong cache tepat di tengah blok besar di belakangnya.
Tidak ada perubahan isi, hanya urutan.

### c. Kompaksi lewat env (default MATI)

`opsiModel()` di `src/provider.ts`, dipasang `useModel(modelSpec(), opsiModel())`.

- `CUSTOM_KOMPAKSI_RESERVE` (token sisa sebelum meringkas, 1024..100000)
- `CUSTOM_KOMPAKSI_SIMPAN` (token riwayat terbaru yang utuh, 1024..100000)
- `CUSTOM_KOMPAKSI_MODEL` (model peringkas, "provider/model")

Semua kosong = objek `{}` = perilaku lama **persis**. Nilai di luar batas atau bukan angka
diabaikan (tidak pernah membuat konfigurasi rusak). Satu baris log saat aktif.

### d. Ramping deskripsi tool — hati-hati, dan sebagian dikembalikan

Aturan yang dipakai: hanya membuang kalimat yang **sudah ada** di blok instruksi
(`ATURAN_UMUM`/`ATURAN_BALASAN`/aturan gaji), bukan aturan baru. Penghematan per tool:

| Tool | sebelum | sesudah | selisih |
|---|---|---|---|
| `ekspor_laporan` | 629 | 454 | −175 |
| `catat_penjualan` | 1006 | 856 | −150 |
| `catat_transaksi` | 1198 | 1062 | −136 |
| `catat_faktur` | 886 | 811 | −75 |
| `jadwalkan_laporan` | 1020 | 953 | −67 |
| `catat_absensi` | 726 | 690 | −36 |
| **total** | | | **−639 char (~183 token)** |

`atur_usaha` sempat diramping lalu **dikembalikan utuh** (lihat alasan di bawah).

Saat diperiksa ulang, tiga kalimat ternyata **tidak** sepenuhnya tercakup aturan lain
("Jangan menghitung total atau saldo sendiri", "Sebut nomor, omzet, HPP, laba kotor, saldo",
"Jangan menanyakan jenis usaha, PKP, NPWP"). Ketiganya **dikembalikan** dalam bentuk pendek,
supaya mutu pemakaian tool tidak turun. Penghematan final sengaja kecil: **−639 char** dari
~30.175. Ini keputusan sadar: deskripsi tool adalah tempat model membaca aturan pemakaian,
dan menipiskannya berisiko lebih mahal daripada token yang dihemat.

Verifikasi: model sungguhan tetap memilih `catat_penjualan` (bukan dua `catat_transaksi`),
tetap memakai `tambah_karyawan_batch`, tetap menolak saldo minus lalu bertanya, dan tetap
membaca CSV. Lihat bagian 4.

### e. Batas hasil tool besar (`src/tools/ringkas.ts`)

Helper `potongDaftar(hasil, kunci, maks)` memotong **salinan output** saja. Data di database
tidak disentuh; ekspor file tetap lengkap karena memanggil fungsi laporan langsung.

Dipakai di `buku_besar` (kunci `mutasi`, batas 30 — sama dengan `MAKS_BARIS_TEKS` di
`laporan.ts`, jadi tidak ada dua jumlah baris berbeda dalam satu balasan).

Penanda sengaja **bukan** `dipotong`/`jumlah_total`, karena `buku_besar` dan `daftar_jurnal`
sudah punya field itu dengan arti lain. Yang dipakai: `baris_dipotong: { mutasi: N }` +
`catatan_baris`. Hasil pendek dikembalikan sebagai objek yang sama persis (tanpa penanda palsu).

Yang **tidak** perlu dipotong (sudah dibatasi di sumber): `daftarJurnal` (maks 50),
`cariTransaksi` (maks 50), `rekapHarian` (10 baris di teks), `ekspor_laporan` (maks 500 baris
hanya untuk file). `daftar_karyawan`, `daftar_pengguna`, `daftar_periode` kecil.

Bukti: `test/uji-ringkas.mjs` (22 cek).

## 3. Hasil suite penuh

`cmd /c "test\jalankan-semua-uji.cmd"` dari `sandbox/`:

**2241 LULUS / 0 GAGAL / 7 DILEWATI**, exit code 0 (46 berkas uji).
Log: `artifacts/suite-token.log`.

7 yang dilewati adalah pemeriksaan format berkas yang butuh Python + openpyxl/Pillow/pypdf,
sama seperti baseline sebelumnya.

## 4. Uji model sungguhan (berbayar, manual)

- `test/uji-model-nyata-hpp.mjs` → SEMUA CEK LULUS. Kas +2.750.000, Persediaan −2.100.000,
  laba kotor 650.000, neraca balance, satu jurnal (bukan dua).
- `test/uji-model-nyata-batch.mjs` → SEMUA CEK LULUS. Batch karyawan, konflik nama tidak
  ditimpa, CSV dibaca, saldo minus ditanyakan.
- `test/uji-model-nyata-nametag.mjs` (sesi sebelumnya) → 5 cek LULUS.

## 5. Yang belum terbukti

- Efek cache prefix **belum diukur** di provider sungguhan (butuh akun yang melaporkan
  `cache_read`/`cache_write`; kolomnya sudah ada dan terisi kalau provider mengirimnya).
- Kompaksi env belum pernah dinyalakan di percakapan panjang sungguhan.
- Semua ini belum di panel. Zip upload terakhir belum memuat nametag maupun paket ini.

## 6. Env baru

| Env | Default | Arti |
|---|---|---|
| `CUSTOM_KOMPAKSI_RESERVE` | kosong (mati) | sisa token sebelum meringkas |
| `CUSTOM_KOMPAKSI_SIMPAN` | kosong (mati) | token riwayat terbaru yang utuh |
| `CUSTOM_KOMPAKSI_MODEL` | kosong (mati) | model peringkas "provider/model" |

# Paket B pekerja â€” P1c, P12, P1a, P1d, P13 (2026-12-06)

Status: **terbukti lokal**, belum diuji di panel.

## Yang berubah

| Butir | Perubahan | Bukti |
|---|---|---|
| P1c `harian` | `karyawan.gaji_pokok` dipakai ganda: `bulanan` = gaji sebulan, `harian` = **tarif harian**. Gaji = tarif x hari hadir, potongan alfa 0. Komentar wajib ada di `hitungGaji` (`src/buku/gaji.ts`) + catatan di `docs/CODE-MAP.md`. | uji: pokok 2.000.000 dari 100.000 x 20, potongan 0 |
| P12 prorata | `gajiPokokPeriode()` membaca `karyawan.tanggal_masuk`; **hanya** kalau periodenya bulan masuk: `round(pokok * hari / hariBulan)`. Selain itu penuh (angka lama tidak bergeser). Muncul sebagai catatan + rincian di slip/pratinjau. | 4.000.000 masuk 18/11 (30 hari) -> 1.733.333 (13/30); Desember penuh |
| P1a tunjangan harian | Dibaca dari `pengaturan` kunci `tunjangan_harian` (bukan `komponen_gaji`, yang tidak punya pembaca maupun tool). Disimpan di kolom baru `payroll_baris.tunjangan_harian` supaya slip bisa memisahkannya dari `tunjangan` tetap. Tidak masuk dasar BPJS. | 15.000 x 13 hari = 195.000; baris slip `Tunjangan harian (Rp15.000 Ã— 13 hari)` |
| P1d `atur_gaji` | Tool baru di `src/tools/gaji.ts`, terdaftar di `TOOL_GAJI_PEMILIK` + `src/agents/agent.ts`. Hanya pemilik; memakai `simpanPengaturan`; kosong = tidak diubah; tanpa angka = `tidak_ada_perubahan`. | admin ditolak `tidak_berhak`; `gaji_hari_kerja` 20 mengubah potongan alfa jadi 500.000 |
| P13 `kena_bpjs` | Kolom `karyawan.kena_bpjs` (default 1). `0` -> BPJS karyawan **dan** pemberi 0, catatan menjelaskan alasannya. Bisa diubah lewat `ubah_karyawan` (`kena_bpjs: false`). | BPJS 0/0, bruto tetap penuh |

## Migrasi

`VERSI_SKEMA` 5 -> 6, satu fungsi `migrasiGajiV6()` di `src/buku/db.ts`:
`ALTER TABLE karyawan ADD COLUMN kena_bpjs` dan `ALTER TABLE payroll_baris ADD COLUMN
tunjangan_harian`, masing-masing dijaga `adaKolom()`. Idempoten (dipanggil ulang tidak mengubah
apa pun). `VERSI_SKEMA_APLIKASI` di `src/backup/paket.ts` ikut naik ke 6 supaya paket dari
aplikasi lama tidak dianggap lebih baru.

## Regresi bulanan

Uji `test/uji-gaji-paketb.mjs` menulis ulang **rumus lama** untuk satu karyawan `bulanan`
(pokok 5.000.000, tunjangan 500.000, 20 hadir + 2 alfa) dan membandingkan langsung:
gaji_pokok, tunjangan, bruto, potongan absensi, BPJS, neto â€” semuanya sama persis, dan
`rincian` kosong (tidak ada rumus baru yang bocor ke karyawan bulanan).

## Berkas yang disentuh

- `src/buku/db.ts` â€” versi skema, DDL dua kolom, `migrasiGajiV6` + pemanggilannya.
- `src/buku/gaji.ts` â€” tipe `Karyawan`/`BarisGaji`, `gajiPokokPeriode`, `hitungGaji`,
  `ubahKaryawan` (`kena_bpjs`), insert `payroll_baris`, teks pratinjau.
- `src/buku/slip.ts` â€” baris tunjangan harian + prorata di catatan.
- `src/tools/gaji.ts` â€” `atur_gaji`, `kena_bpjs` di `ubah_karyawan`, `rincian` di pratinjau.
- `src/agents/agent.ts` â€” pasang `aturGajiTool` (pemilik).
- `src/backup/paket.ts` â€” `VERSI_SKEMA_APLIKASI = 6`.
- `test/uji-gaji-paketb.mjs` (baru, 53 cek), `test/uji-migrasi-gaji-v6.mjs` (baru, 11 cek),
  `test/jalankan-semua-uji.cmd`,
  `test/uji-gaji.mjs`, `test/uji-buku.mjs`, `test/uji-multibuku.mjs`, `test/uji-backup.mjs`,
  `test/uji-backup-paket.mjs` (semua hanya menyesuaikan angka `user_version`/skema).
- `docs/CODE-MAP.md`, `docs/STATUS.md`, `AGENTS.md` (jumlah tool gaji 18).

## Hasil suite

`cmd /c test\jalankan-semua-uji.cmd` dari `sandbox/` (build `npx vite build` ulang dulu):

- **1929 LULUS / 0 GAGAL**, 6 baris `DILEWATI` (semuanya validasi Python: openpyxl/Pillow/pypdf
  tidak terpasang di mesin ini), `SEMUA UJI PEMBUKUAN LULUS`.
- Baseline sebelum sesi: 1865. Selisih +64 = `uji-gaji-paketb.mjs` (53) + `uji-migrasi-gaji-v6.mjs` (11).
- Log lengkap: `artifacts/suite-paketb.log`. 34 berkas uji.

## Migrasi diuji pada database lama yang nyata

`test/uji-migrasi-gaji-v6.mjs` membuat database versi 5 **tanpa** `kena_bpjs` /
`tunjangan_harian` (DDL ditulis tangan, sengaja tidak ikut berubah kalau DDL app berubah), mengisi
satu karyawan + satu baris payroll, lalu membukanya lewat `koneksiBuku()`: versi naik ke 6, kedua
kolom muncul, tidak ada baris hilang, `kena_bpjs` = 1 dan `tunjangan_harian` = 0 untuk baris lama,
neto lama utuh, dan pembukaan kedua tidak mengubah skema (idempoten). 11 cek, semua lulus.

## Risiko / sengaja tidak dikerjakan

- `per_jam` tidak ada (sesuai lingkup sesi): tipe hanya `bulanan` dan `harian`.
- **Lembur karyawan `harian` belum punya rumus sendiri.** `tarifLemburPerJam` memakai
  `gaji_pokok / 173 Ã— 1,5`. Untuk karyawan harian, `gaji_pokok` adalah tarif harian, jadi angka
  lembur otomatisnya jadi kecil tak masuk akal. Jalur aman: isi `karyawan.tarif_lembur` eksplisit
  lewat `tambah_karyawan`/`ubah_karyawan`. Tidak saya karang rumus baru karena belum diminta.
- Prorata memakai hari kalender, bukan hari kerja; karyawan masuk tanggal 18 tetap dihitung
  13/30. Belum ada penyesuaian hari kerja (belum diminta).
- `gaji_pokok` ganda adalah utang teknis yang sudah dicatat di komentar + CODE-MAP. Kalau nanti
  ada kolom `tarif_satuan`, pindahkan tarif harian ke sana.
- `payroll_baris` mendapat satu kolom baru. Paket backup lama tetap bisa dipulihkan karena
  `ALTER TABLE ... ADD COLUMN` berjalan saat koneksi pertama.
- Belum diuji di panel Pterodactyl.
- `src/agents/instruksi-buku.ts` sengaja **tidak** diubah (di luar daftar berkas sesi). Model
  mengenal `atur_gaji`, tipe `harian`, dan `kena_bpjs` hanya dari deskripsi tool. Kalau nanti
  balasan model masih bertanya "berapa gaji pokok bulanan" untuk karyawan harian, tambahkan satu
  baris di blok gaji.

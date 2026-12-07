# Paket C — Absensi massal (P14) + upah per jam (P2)

Tanggal: 2026-12-07. Nol migrasi, tidak ada kolom baru.

## Yang dikerjakan

`src/buku/gaji.ts`
- `absensiMassal()`: inti P14. Tiga cara masuk lewat satu fungsi: daftar karyawan, `pola`
  (hari → status), dan `salinDari` (bulan sumber). Pratinjau saat `simpan` bukan true.
  Tanggal yang sudah ada dibaca sekali lalu dilewati (`ON CONFLICT ... DO NOTHING` sebagai
  pengaman kedua). Salin memakai status + jam dari bulan sumber, dan menyebut sumbernya.
- `menitKerja()`: hitung menit dari `jam_masuk`/`jam_keluar` "HH:MM". Kosong atau
  keluar ≤ masuk = 0.
- `hitungGaji()`: tipe `per_jam` → gaji pokok = tarif × jam kerja; tanpa potongan alfa;
  `BarisGaji.jam_kerja` baru (bukan kolom DB), rincian rumus tampil di pratinjau.

`src/tools/gaji.ts`
- `catat_absensi` input diperluas: `karyawan` boleh string atau array, `semua_karyawan`,
  `pola`, `salin_dari`, `simpan`. Pola/salin **selalu** pratinjau dulu; daftar karyawan
  biasa boleh langsung simpan.
- Picklist `tipe` karyawan: `bulanan | harian | per_jam` (tambah, ubah, batch).
- `jalankan_gaji` mengirim `jam_kerja` per baris.

`src/agents/instruksi-buku.ts`
- Blok "MEMASUKKAN ABSENSI BANYAK SEKALIGUS" mengajari model tiga cara + wajib pratinjau,
  tidak menimpa, menyebut sumber salinan. Satu baris daftar tool diperbarui.

## Bukti

- `test/uji-absensi-massal.mjs` (baru, 30 cek): 1 panggilan → 3 karyawan; pola Desember
  93 baris tapi 0 tersimpan saat pratinjau, 93 setelah `simpan: true`; salin November ke
  Desember tidak menambah baris dan status lama tetap `hadir`; per_jam 16 jam × 25.000 =
  400.000 tanpa potongan alfa; admin bukan pengguna ditolak.
- `test/e2e-gaji.mjs` (+6 cek): kalimat bebas "hari ini semua hadir" → model memanggil
  `catat_absensi` **satu kali**, 6 baris (bukan satu per orang); pola sebulan balas
  `"tersimpan":false` + "Lanjut"; salin menyebut November dan 2026-12-01 tetap `hadir`.
- Suite penuh: **1936 cek / 0 gagal / 6 dilewati** (dihitung dari baris `LULUS` di log
  `jalankan-semua-uji.cmd`; baseline yang diminta sesi ini 1788).

## Catatan / risiko

- `catat_absensi` lama (satu orang, `catatAbsensi`) masih menimpa seperti dulu; hanya
  jalur massal yang melewati. `catat_lembur` bergantung pada perilaku lama itu.
- Model harus mengirim `simpan: true` pada panggilan kedua. Instruksi sudah menyatakannya,
  tapi kepatuhan model belum diuji dengan model berbayar.
- Belum diuji di panel Pterodactyl.

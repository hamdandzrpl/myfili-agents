# Paket A — Jadwal pengingat upah (J1a + J1b)

Tanggal: 2026-12-06. Sumber rencana: `pembahasan1.md` bagian 14.7 Paket A.

## Yang dibuat

| Kode | Jenis jadwal | Bawaan | Isi |
|---|---|---|---|
| J1a | `pengingat_absensi` | 17:00 tiap hari | Menyebut karyawan buku itu yang belum punya catatan absensi hari tersebut |
| J1b | `pengingat_gaji` | tanggal 25, 09:00 | Mengingatkan gaji bulanan kalau payroll periode itu belum final |

Berkas yang berubah:

- `src/buku/jadwal.ts` — `JenisJadwalBuku` +3 nilai, `REGISTRY` +2 entri (dengan field opsional
  `tanggal`), `bacaOpsi()` kini juga membaca `tanggal`, `jadwalkanBuku()` menyimpan tanggal ke
  kolom `opsi` JSON, dua handler baru, dua cabang di `jalankanSatu`.
- `src/tools/buku-admin.ts` — deskripsi + picklist `jadwalkan_laporan`.
- `src/agents/instruksi-buku.ts` — satu kalimat di blok "Tentang jadwal laporan".
- `test/uji-jadwal-gaji.mjs` — berkas uji baru, 46 cek.
- `test/jalankan-semua-uji.cmd` — uji baru didaftarkan.

## Batas yang dipegang (dan cara membuktikannya)

1. **Hanya membaca + mengirim.** Tidak ada INSERT/UPDATE ke `absensi`, `payroll`, `payroll_baris`,
   atau `jurnal`. Uji membandingkan jumlah baris `payroll` dan `jurnal` sebelum/sesudah:
   tidak berubah.
2. **Tidak memanggil `jalankan_gaji`/`konfirmasi_gaji`.** Kedua modul itu bahkan tidak diimpor;
   `gaji.ts` tidak disentuh sama sekali.
3. **`pengingat_gaji` diam kalau payroll final.** Uji menyisipkan satu baris payroll final
   `2026-12`, menghapus kuncinya, lalu memastikan job tidak mengirim apa pun dan tidak membuat
   kunci baru.
4. **Tanggal jatuh tempo di kolom `opsi` JSON.** Uji membaca `PRAGMA table_info(jadwal_buku)`
   dan memastikan tidak ada kolom `tanggal`/`jatuh_tempo`.
5. **Gerbang `BUKU_GAJI`.** Kedua handler mengembalikan `false` kalau `gajiAktif()` mati.

## Bukti

- `node test/uji-jadwal-gaji.mjs` → **46 LULUS / 0 GAGAL** (`artifacts/uji-jadwal-gaji.log`).
- `cmd /c test\jalankan-semua-uji.cmd` → **1834 LULUS / 0 GAGAL / 6 DILEWATI**
  (`artifacts/suite-jadwal-upah.log`). Baseline sesi sebelumnya 1788.
- `npx vite build` → sukses.

## Belum terbukti

- Belum dijalankan di panel Pterodactyl.
- Pengingat belum pernah terkirim lewat WhatsApp sungguhan (uji memakai outbox + pengirim tiruan).

## Catatan desain

- Teks pengingat disusun di kode dari angka yang dibaca langsung, bukan lewat model. Alasannya
  sama dengan `rekap_harian`: job terjadwal tidak memanggil model.
- Nama karyawan yang tampil hanya dari buku yang sama (`usaha_id`), dan query absensi di-join ke
  `karyawan` supaya buku lain tidak bocor.
- "Hari kerja tercatat" = jumlah tanggal berbeda yang punya catatan absensi di bulan itu, bukan
  jumlah baris. Dijelaskan di uji.

# E1 — Rekap gaji bisa diunduh (XLSX / PDF / CSV)

Tanggal: 2026-12-06. Paket D dari `pembahasan1.md` §14.4b / §14.7.

## Yang berubah

| Berkas | Perubahan |
|---|---|
| `src/buku/dokumen.ts` | `dokumenRekapGaji()` baru + entri `rekap_gaji: 'Rekap-Gaji'` di `JUDUL_BERKAS` |
| `src/buku/ekspor/laporan.ts` | `'rekap_gaji'` di `JenisDokumenEkspor` + satu `case` di `bangunDokumen()` |
| `src/tools/gaji.ts` | tool baru `ekspor_gaji` (xlsx/pdf/csv), didaftarkan di `TOOL_GAJI_KELOLA` |
| `src/agents/agent.ts` | `eksporGajiTool(jid)` dipasang untuk pemilik/admin (blok `gaji?.boleh_keuangan`) |
| `src/agents/instruksi-buku.ts` | satu baris `ekspor_gaji` di daftar tool mode kelola |
| `test/stub-gaji.mjs` | `ekspor_gaji` di `DAFTAR_GAJI` (untuk PROBE e2e) |
| `test/uji-ekspor.mjs` | blok uji baru "rekap gaji: ekspor XLSX/PDF/CSV dari rekapGaji yang sama" |

`hitungGaji`, `db.ts`, `tools/buku.ts` tidak disentuh.

## Batas yang dipegang

- **Sumber angka tunggal.** `dokumenRekapGaji()` hanya membaca `HasilRekapGaji` dari `rekapGaji()`.
  `bangunDokumen()` memanggil `rekapGaji(p.usaha_id, p.dari.slice(0,7))`; tidak ada perhitungan
  gaji di modul ekspor.
- **PRATINJAU.** Bulan belum final -> judul `Rekap Gaji (PRATINJAU)` dan catatan "belum difinalkan".
- **Format.** Hanya `xlsx`/`pdf`/`csv`. `png`/`zip` ditolak `format_tidak_didukung` (dicek dua kali:
  picklist valibot + pemeriksaan di dalam `run` supaya uji yang memanggil `run()` langsung juga tertutup).
- **Antrean.** Berkas masuk `antreBerkas` (jalur yang sama dengan slip/laporan).
- **Tabel.** nama, hadir, alfa, lembur, gaji pokok, tunjangan, bruto, potongan (`bruto - neto`,
  sama dengan arti "potongan" di `rekapGaji`), neto, + baris `TOTAL` dari `total_bruto` /
  `total_potongan` / `total_neto`.

## Bukti

- `test/uji-ekspor.mjs`: blok baru 148 cek LULUS (0 gagal). Termasuk: baris karyawan dan TOTAL
  dibandingkan langsung dengan `rekapGaji()`; XLSX/PDF/CSV terbentuk; tiga format lewat tool
  masuk antrean; png/zip ditolak.
- `test/e2e-gaji.mjs`: LULUS (tool terpasang lewat PROBE, tidak mengubah perilaku lama).
- Suite penuh `test/jalankan-semua-uji.cmd`: **1865 LULUS / 0 GAGAL / 6 DILEWATI**, exit 0
  (baseline sebelum sesi 1788; +77 cek dari blok baru dan hitungan cek tool).
- Contoh CSV nyata (pratinjau):

```
"Nama";"Hadir";"Alfa";"Lembur";"Gaji pokok";"Tunjangan";"Bruto";"Potongan";"Neto"
"Rina";"20";"0";"0";"4000000";"0";"4000000";"160000";"3840000"
"TOTAL";"";"";"";"";"";"4000000";"160000";"3840000"
```

## Belum

- Belum diuji di panel Pterodactyl.
- Belum masuk ZIP laporan (`JENIS_EKSPOR` di `tools/buku.ts`) dan belum masuk `jadwalkan_laporan`;
  keduanya sengaja di luar E1.

# Auto-pulih dari Google Sheets saat boot + pesan "belum ada buku" (2026-12-12)

## Masalah

Setelah pemilik mengubah konfigurasi lalu redeploy, bot menjawab "di nomor ini belum ada
buku". Diagnosis (`artifacts/2026-12-12-diagnosis-buku-hilang.md`) membuktikan itu artinya
`SELECT COUNT(*) FROM usaha` = 0 — database server kosong, bukan salah nomor.

Lubangnya: semua tool Sheets dipasang di dalam gerbang `boleh_keuangan && peran === 'pemilik'`,
dan keduanya berasal dari tabel `pengguna`. Kosong = tidak ada tool = `pulihkan_dari_sheets`
tidak bisa dipakai saat paling dibutuhkan. Sheet yang dibuat untuk "server hilang" justru mati
saat server hilang.

## Yang dikerjakan

Rancangan dari `docs/DECISIONS.md` ("Pemulihan otomatis dari Sheets saat boot"), tidak diubah.

| Bagian | Berkas | Isi |
|---|---|---|
| A | `src/buku/sheets/auto-pulih.ts` (baru) | `autoPulihSheets()`: tentukan spreadsheet (`data/sheets.json`, atau `BUKU_SHEETS_ID` kalau penanda belum ada), pastikan DB kosong, baca `_data` + `Status`, cek satu usaha + `pemilik_jid` = `WA_DEV_NUMBER`, panggil `terapkanPulihSheet(usahaId, { sheetId })` (yang memverifikasi sidik lewat `sidikDariDb()`), tulis penanda kalau sumbernya env, lalu tutup DB live. Hanya **menyiapkan** rencana. |
| A2 | `src/buku/sheets/pulihkan.ts` | `pratinjauPulihSheet` dan `terapkanPulihSheet` menerima `{ sheetId }` opsional, supaya auto-pulih tidak bergantung pada `data/sheets.json` yang ikut hilang saat reinstall. |
| B | `boot.mjs` | panggil `autoPulihSheets()` setelah impor folder, **sebelum** `pulihkan-boot.mjs`. Dibungkus try/catch: gagal = server tetap hidup. |
| C | `reset-boot.mjs` | menulis `data/ctl/jangan-pulih.json` saat reset_data benar-benar dijalankan (di data/ baru, setelah `data/` lama dipindah). |
| D | `src/agents/instruksi-buku.ts` | `blokBukuBelumAda()` menyebut kemungkinan data server kosong, menyebut jalur pemulihan (Sheets/.abk), dan melarang menjanjikan durasi atau mengarang "data sudah kembali". |
| E | `src/devtools/status.ts` | `BUKU_SHEETS`, `BUKU_SHEETS_ID`, `BUKU_SHEETS_AUTO_PULIH` masuk daftar env yang dipantau (nama saja). |
| F | `.env.example`, `pack-upload.ps1` | `BUKU_SHEETS_AUTO_PULIH` didokumentasikan. |

Penukaran berkas tetap di `pulihkan-boot.mjs` yang sudah ada: DB lama disimpan sebagai
`pembukuan.sebelum-pulih-<stamp>.db`, all-or-nothing.

## Pagar (sesuai DECISIONS.md)

1. **Kosong sempit**: hanya `usaha` = 0. Buku baru yang belum dipakai tidak dipulihkan.
2. **Reset dihormati**: `data/ctl/jangan-pulih.json` menghentikan auto-pulih.
3. **Multi-buku ditolak**: kalau `data/sheets.json` memuat >1 buku atau `_data` memuat >1
   `usaha_id`, pemulihan berhenti dengan kode `multi_buku` (jalur penggabungan belum ada).
4. **Sidik**: `Status` tanpa `sidik` ditolak; sidik DB hasil dibandingkan `Status` sebelum
   tukar (sudah ada di `terapkanPulihSheet`).
5. **Nomor**: hanya `WA_DEV_NUMBER`; `pemilik_jid` di `_data` harus nomor itu.

Kode penolakan yang bisa muncul di log: `mati`, `sheets_mati`, `jangan_pulih`,
`sudah_ada_rencana`, `rencana_abk`, `tidak_kosong`, `tanpa_penanda`, `multi_buku`,
`penanda_rusak`, `sheet_kosong`, `tidak_cocok`, `tanpa_dev`, `bukan_pemilik`, `tanpa_sidik`.
Pesan pemulihan bukan template balasan; ia hanya satu baris log boot.

## Bukti lokal

- `test/uji-auto-pulih.mjs` (baru, **41 cek, 0 gagal**): Google tiruan, kunci RSA dibuat saat
  uji. Membuktikan alur penuh (sinkron → kosongkan DB → auto-pulih → `pulihkan-boot.mjs`
  menukar → usaha/jurnal/nama kembali, cadangan dibuat) dan setiap pagar di atas, termasuk
  `reset-boot.mjs` menulis `jangan-pulih.json`.
- **Kasus panel benar-benar fresh** (4i): `data/sheets.json` dihapus, hanya `BUKU_SHEETS_ID`
  di env → pemulihan tetap berhasil, `usaha_id` diambil dari `_data`, dan penanda ditulis ulang.
  Tanpa keduanya (4j) → `tanpa_penanda`, tidak ada rencana. Inilah yang membuat reinstall
  tidak perlu `.abk` atau salin berkas manual.
- Didaftarkan di `test/jalankan-semua-uji.cmd` setelah `uji-sheets.mjs`.
- Suite penuh: **2602 LULUS / 0 GAGAL** (baseline 2561; +41 dari uji baru).
- `npx vite build` sukses (`dist/server.mjs`, `dist/app.mjs`, `dist/providers-*.mjs`).
- Boot nyata `node boot.mjs` (`WA_ENABLED=false`, `BUKU_ENABLED=true`, `BUKU_SHEETS=true`,
  `BUKU_SHEETS_AUTO_PULIH=true`): `/healthz` **200**, log
  `[sheets] pemulihan otomatis tidak jalan (penanda_rusak)` karena `data/sheets.json` di sandbox
  berisi penanda tanpa id — jalur gagal yang benar, server tetap hidup.

## Belum terbukti

- **Belum dengan Google sungguhan** dan **belum di panel**. Yang terbukti hanya dengan Google
  tiruan.
- Belum ada uji yang membuat `data/ctl/jangan-pulih.json` lewat chat `reset_data` penuh (yang
  diuji: `reset-boot.mjs` menulisnya saat reset dijalankan).

## Cara memakai (pemilik)

```
BUKU_SHEETS=true
BUKU_SHEETS_AUTO_PULIH=true
BUKU_SHEETS_ID=<ID spreadsheet>
WA_DEV_NUMBER=62812xxxxxxx      # nomor pemilik yang sama dengan di sheet
```

Restart. Kalau `usaha` kosong dan sheet lengkap, data kembali otomatis dan DB lama disimpan
sebagai `pembukuan.sebelum-pulih-<waktu>.db`. Panel yang benar-benar fresh juga cukup dengan
`.env` ini: `BUKU_SHEETS_ID` dipakai kalau `data/sheets.json` belum ada, lalu penandanya
ditulis ulang. Panduan pemilik: `docs/GOOGLE-SHEETS.md` §9b.

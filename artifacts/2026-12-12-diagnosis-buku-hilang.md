# Diagnosis 2026-12-12 — "belum ada buku" padahal sheet berisi data

## Gejala

Setelah pemilik mengubah sedikit konfigurasi lalu **redeploy**, bot menjawab:

> Sejauh yang tercatat, di nomor ini belum ada buku yang dibuat. Jadi daftarnya
> masih kosong.

Padahal beberapa jam sebelumnya sheet berisi data lengkap (`usaha` id 1 "Mie Ayam
Maulana", 37 akun, 23 kategori, 2 jurnal, 4 jurnal_baris).

## Kesimpulan: BUKAN salah nomor (LID)

Dugaan "model lupa nomor mana" **tidak terbukti**. Pesan di atas berasal dari blok
`blokBukuBelumAda()` di `src/agents/instruksi-buku.ts`, dan blok itu hanya dipasang
saat `buku.ada_usaha === false` (`src/agents/agent.ts`).

`adaUsaha()` (`src/buku/akun.ts`) adalah:

```sql
SELECT COUNT(*) AS n FROM usaha
```

Artinya: **tabel `usaha` di `data/pembukuan.db` benar-benar kosong (0 baris)**.

Kalau penyebabnya JID berubah bentuk (`@lid` vs `@s.whatsapp.net`), yang muncul adalah
blok **berbeda** — `blokBukuTidakTerdaftar()` — yang bunyinya "Di workspace ini sudah
ada satu usaha… tetapi nomor ini TIDAK terdaftar". Pesan itu tidak muncul di layar.

Bukti tambahan yang menyingkirkan teori LID: `identitasPesan()` di
`src/channels/whatsapp.ts` sudah memakai `key.senderPn` untuk memetakan `@lid` ke
nomor asli, dan jalur itu sudah ada sejak sebelum sesi Sheets.

## Jadi apa yang terjadi

Database pembukuan di server **kosong**, bukan nomornya yang salah. Tiga penyebab
yang mungkin, dari paling sering:

1. **Panel di-reinstall / data/ dihapus.** Zip upload tidak memuat `data/` (sudah
   diperiksa: ketujuh zip di `artifacts/` semuanya `data/ = 0`), jadi unarchive
   (timpa) **tidak** menghapus data. Tapi "reinstall server" di Pterodactyl
   menghapus seluruh `/home/container`.
2. **`reset_data` pernah dijalankan** (butuh frasa `HAPUS SEMUA DATA`). Jejaknya:
   `data.sampah-<stamp>/` di samping `data/`, dan `data/ctl/reset-laporan.json`.
3. **`BUKU_DB` berubah** di `.env` sehingga bot membuka database lain yang masih
   kosong (mis. path salah ketik). Ini yang paling mudah dicek.

## TEMUAN PALING PENTING (untuk sesi berikutnya)

**Fitur Sheets tidak bisa dipakai untuk memulihkan saat database kosong.** Ini
lubang desain, bukan salah pemilik.

Semua tool Sheets dipasang di dalam gerbang ini (`src/agents/agent.ts`):

```ts
if (buku?.boleh_keuangan && buku.peran === 'pemilik') {
    useTool(statusSheetsTool(jid));
    if (sheetsAktif()) {
        useTool(sinkronSheetsTool(jid));
        useTool(pratinjauPulihSheetsTool(jid));
        useTool(pulihkanDariSheetsTool(jid));
    }
}
```

`boleh_keuangan` dan `peran` berasal dari `peranBuku(jid)` yang membaca tabel
`pengguna`. Kalau `usaha`/`pengguna` kosong:

- `peranBuku(jid)` -> `undefined`
- `boleh_keuangan` -> `false`, `peran` -> `undefined`
- **semua tool Sheets tidak dipasang**, termasuk `pulihkan_dari_sheets`
- kalau model memanggilnya pun, `konteksPemilik(jid)` melempar `belum_terdaftar`

Artinya: **cermin Sheets yang dibuat justru untuk kasus "server hilang" tidak bisa
dimuat balik lewat chat saat server benar-benar hilang.** Jalur yang tersisa hanya
impor berkas `.abk`, dan itu pun butuh `BACKUP_PASSPHRASE` karena
`imporFolder()` wajib membuat paket `lengkap` pengaman lebih dulu
(`src/backup/impor-folder.ts` -> `buatPengaman()` -> `buatPaket({mode:'lengkap'})`,
dan `src/backup/paket.ts` menolak mode `lengkap` tanpa passphrase).

Jadi pemulihan dari Sheets saat DB kosong **mustahil** dengan kode sekarang.

## Yang perlu diperbaiki sesi berikutnya

Prioritas 1 — buka jalan pemulihan saat DB kosong:

- Longgarkan gerbang tool Sheets: izinkan `status_sheets` + `pulihkan_dari_sheets`
  saat `ada_usaha === false`, tetapi **hanya untuk `WA_DEV_NUMBER`** atau JID yang
  cocok dengan `pemilik_jid` yang tertulis di tab `_data` sheet (bukan sembarang
  nomor; sheet memuat data gaji).
- Atau: jalur boot. `pulihkan-boot.mjs` sudah punya cabang Sheets yang membaca
  `data/restore-sheets/rencana.json`, tetapi berkas itu hanya ditulis oleh tool.
  Tambahkan: kalau DB kosong DAN penanda `data/sheets.json` ada DAN
  `BUKU_SHEETS_AUTO_PULIH=true`, bangun rencana otomatis saat boot.
- Pesan `belum_ada` sebaiknya menyebut: "kalau sebelumnya sudah punya buku, data
  server kemungkinan kosong — cek `status_sistem` atau pulihkan dari sheet/`.abk`".
  Sekarang model hanya menawarkan membuat buku baru, yang berisiko menimpa ingatan
  pemilik bahwa datanya pernah ada.

Prioritas 2 — kenapa DB kosong:

- `status_sistem` (nomor dev) menampilkan jumlah baris tiap DB; jalankan dulu.
- Cek keberadaan `data/pembukuan.db`, `data.sampah-*`, `data/ctl/reset-laporan.json`,
  dan nilai `BUKU_DB` di `.env`.

## Cara memulihkan sekarang (manual, tanpa ubah kode)

Data masih ada di spreadsheet (tab `_data`). Tiga jalan:

1. **Paket `.abk`** kalau ada di WhatsApp/`data/backup/`: taruh sebagai
   `data/import/backup-ringkas-YYYYMMDD-HHMMSS.abk.pulihkan`, pastikan
   `BACKUP_PASSPHRASE` terisi, restart.
2. **Impor manual dari sheet**: buat ulang buku lewat chat dengan nama yang sama,
   lalu... **tidak bisa** — `_data` tidak bisa "ditempel" ke DB lewat chat.
3. **Ambil `.abk` dari Drive** kalau `unggahDrive` pernah dipakai, lalu langkah 1.

Karena itu prioritas 1 di atas penting: tanpa itu, sheet hanya berguna sebagai
laporan, bukan jaring pemulihan.

## Bukti yang sudah diperiksa di sesi ini

- `blokBukuBelumAda()` vs `blokBukuTidakTerdaftar()` — pesan di layar cocok dengan
  yang pertama (`src/agents/instruksi-buku.ts`).
- `aksesBuku()` -> `ada_usaha: adaUsaha()` -> `COUNT(*) FROM usaha`
  (`src/buku/akun.ts`).
- Gerbang tool Sheets (`src/agents/agent.ts`) dan `konteksPemilik()`
  (`src/buku/akun.ts`).
- `imporFolder()` -> `buatPengaman()` -> `buatPaket({mode:'lengkap'})` dan syarat
  `BACKUP_PASSPHRASE` (`src/backup/impor-folder.ts`, `src/backup/paket.ts`).
- Ketujuh zip di `artifacts/` tidak memuat `data/` (0 entri), jadi unarchive tidak
  menghapus data.
- `identitasPesan()` memakai `senderPn` untuk `@lid` (`src/channels/whatsapp.ts`).

## Belum terbukti

- Penyebab pasti DB kosong. Perlu `status_sistem` dari server atau isi folder
  `/home/container` (ada `data.sampah-*` atau tidak).
- Apakah `.env` di server masih berisi `BUKU_DB` yang sama seperti sebelumnya.

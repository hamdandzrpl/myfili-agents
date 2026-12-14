# Salinan pembukuan `.xlsx` ke WhatsApp: 2 hari -> **1 hari**

Tanggal: 2026-12-14 (keenambelas)
Branch: `batas-expired`
Status: **terbukti lokal, belum diuji di panel** (tidak perlu diuji panjang — perubahannya cuma satu angka)

---

## 1. Permintaan

Pemilik ingin salinan pembukuan dikirim ke WhatsApp **sehari sekali**, bukan dua hari sekali.

Kontekstual: sebelumnya pemilik khawatir backup tambahan tiap sinkron akan jadi spam WA atau
menghabiskan kuota Drive. Kesepakatannya: **tidak ada backup baru**, dan yang diubah hanya
**jarak kirim** salinan `.xlsx` yang sudah ada.

## 2. Yang diubah

### Kode

`src/buku/sheets/xlsx.ts` — `setiapHariXlsx()`

| | Sebelum | Sesudah |
|---|---|---|
| Env kosong (bawaan) | `2` hari | **`1` hari** |
| Nilai tidak sah (0, 31, `abc`) | jatuh ke `2` | jatuh ke **`1`** |

Tidak ada fungsi baru, tidak ada env baru, tidak ada dependency baru. Skema DB tidak berubah,
`sidikCermin()` tidak berubah.

### `.env.example`

Keempat env backup memori/xlsx **belum pernah** didokumentasikan di sana (hanya ada di
`AGENTS.md`). Ini celah dokumentasi yang nyata: orang yang memasang bot dari `.env.example`
tidak akan tahu env itu ada. Sekarang ditambahkan:

```
BACKUP_MEMORI_HARI=2
BACKUP_SIMPAN_MEMORI=8
BACKUP_XLSX_HARI=1
BACKUP_SIMPAN_XLSX=8
```

`BACKUP_MEMORI_HARI` **tidak** diubah nilainya (tetap 2). Yang diturunkan ke 1 hanya `.xlsx`
pembukuan, sesuai permintaan.

### Dokumentasi

`AGENTS.md`, `HANDOFF.md`, `docs/STATUS.md`, `docs/DEPLOY-PTERODACTYL.md` — semua menyebut
default **1** dan mencatat perubahan ini.

## 3. Efek samping yang harus diketahui

`BACKUP_SIMPAN_XLSX` tetap **8**. Karena kiriman sekarang harian, riwayat di disk memendek:

| | Kiriman 2 hari | Kiriman 1 hari |
|---|---|---|
| Retensi default 8 | ~16 hari | **8 hari** |

Kalau ingin riwayat dua minggu: `BACKUP_SIMPAN_XLSX=14`. Ukuran berkas dummy kita ~41 KB,
jadi 14 berkas ≈ 570 KB — tidak signifikan terhadap disk panel.

## 4. Bukti

### Uji yang ditulis ulang

`test/uji-sheets-xlsx.mjs` bagian 2 dulu berjudul "Gerbang 2 hari" dengan asumsi 24 jam
**dilewati**. Sekarang berjudul "Gerbang 1 hari" dan menguji kebalikannya:

```
23 jam  -> dilewati (belum_jatuh_tempo)
24 jam  -> dikirim
paksa   -> tetap dikirim walau belum 1 hari
+23 jam sesudah kiriman terakhir -> dilewati   (gerbang dihitung dari kiriman sukses terakhir)
+24 jam sesudah kiriman terakhir -> dikirim
```

Dua cek lama juga diperbaiki menjadi **relatif** (`panggilanEkspor - eksporSebelum === 1`)
karena angkanya dulu ditulis absolut dan ikut bergeser begitu jumlah kiriman berubah. Uji yang
rapuh seperti itu akan gagal setiap kali perilaku yang sah berubah.

Hasil: **62 LULUS / 0 GAGAL** (naik dari 58).

### Suite penuh

**70 berkas / 0 GAGAL.**

### Build dan boot

`npx vite build` sukses. Boot nyata dengan `BUKU_SHEETS=true`, `/healthz` **200 ok**, dan log:

```
[sheets] salinan .xlsx ke WhatsApp pemilik tiap 1 hari (dicek tiap jam), sumber = spreadsheet cermin
```

Sekaligus membuktikan `logKonfigurasiXlsx()` ikut membaca nilai baru, bukan angka yang
ditanam di tempat lain.

### Zip

`artifacts/pterodactyl-upload-2026-12-14.zip` — **1.089,5 KB, 113 entry**. Isi
`src/buku/sheets/xlsx.ts` di dalam zip sudah diperiksa: `if (!teks) return 1;` dan
`memakai 1.` benar-benar ada (bukan hanya di working tree).

## 5. Tidak berubah

- Format `_data#N`, `Status#N`, `Daftar` 8 kolom — sama.
- `sidikCermin()`, `TABEL_SIDIK`, `.abk`, `.xlsx`, skema DB — sama.
- `BACKUP_MEMORI_HARI` tetap 2, `BACKUP_SIMPAN_MEMORI` tetap 8, `BACKUP_SIMPAN_XLSX` tetap 8.
- `BACKUP_KIRIM_JAM=24` (pengiriman paket backup ke nomor dev) tidak disentuh — sudah harian.
- `BUKU_SHEETS_MENIT` (jadwal sinkron ke sheet) tidak disentuh.

## 6. Kalau pemilik ingin mengembalikan ke 2 hari

Cukup isi `.env` panel:

```
BACKUP_XLSX_HARI=2
```

Tanpa build ulang. Perubahan ini hanya mengubah **bawaan**, bukan menghapus kemampuan
mengaturnya.

## 7. Masih terbuka

- **Belum diuji di panel.** Semua bukti lokal.
- Log boot panel harus dicek memuat `tiap 1 hari` setelah restart; kalau masih `tiap 2 hari`,
  `.env` belum terbaca (biasanya salah ketik nama variabel atau server belum restart).
- **Jangan** menjalankan `pulihkan_dari_sheets` pada data pemilik sebelum zip terbaru terpasang.

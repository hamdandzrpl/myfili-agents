# Pengingat masa aktif server dari Google Sheet (2026-12-13)

## Masalah

Masa aktif hosting/agent bisa habis tanpa ada yang ingat. Pemilik tidak mau mengecek
tanggal manual, dan satu nomor bisa menerima beberapa bot sehingga pesan harus jelas
milik project mana. Fitur harus jalan untuk **banyak project**: satu sheet bersama,
satu baris per deployment, dan tiap deployment hanya membaca barisnya sendiri.

## Keputusan

| Hal | Keputusan | Alasan |
|---|---|---|
| Sumber tanggal | Google Sheet, disalin ke berkas cadangan | Pemilik cukup mengubah satu sel; bot tidak perlu restart. Salinan membuat pengingat tetap jalan walau Google sedang mati. |
| Titik pengingat | H-30, H-14, H-7, H-3, H-1, H-0 (bisa diubah) | Cukup sering untuk tidak kaget, tidak terlalu sering sampai jadi gangguan. |
| Setelah lewat | Diulang tiap 3 hari, berhenti di hari ke-30 | Tanggal bisa salah catat. Kalimatnya menyuruh **abaikan** kalau sudah diperpanjang. |
| Penerima | `MASA_AKTIF_PENERIMA`, kalau kosong `WA_IZIN_1`+`WA_IZIN_2`+`WA_DEV_NUMBER`; kolom `penerima` di sheet menimpa | Nomor klien sudah ada di env; sheet bisa menunjuk nomor lain per project. |
| Identitas pesan | `[project_id · nama_agent]` di setiap pesan | Satu nomor bisa menerima beberapa bot. |
| Penyimpanan status | Berkas `data/masa-aktif.json` | Sama seperti penanda Sheets: menaruhnya di database membuat sidik backup berubah tanpa transaksi baru. |
| Flag | `MASA_AKTIF_ENABLED` (default **false**) | Pola yang sama dengan `BUKU_SHEETS`, `BACKUP_ENABLED`, `DEVTOOLS_ENABLED`. |

Tanggal **tidak** bisa diubah lewat chat. Satu sumber kebenaran: sheet. Tool hanya membaca
status dan memicu pemeriksaan.

## Yang ditambahkan

Modul baru `src/masa-aktif/`:

| Berkas | Isi |
|---|---|
| `pengaturan.ts` | Pembaca env + nilai bawaan (`masaAktifAktif`, `idProyek`, `namaProyek`, `spreadsheetMasaAktif`, `tabMasaAktif`, `jamKirim`, `hariPengingat`, `lewatHari`, `lewatMaks`, `penerimaBawaan`, `kontakDarurat`, `ringkasBoot`). |
| `status.ts` | Berkas `data/masa-aktif.json`: `cache` (tanggal terakhir yang terbaca), `terakhir` (kunci pengingat yang sudah dikirim), `galat` (tanggal terakhir dev diberi tahu). Tulis atomik (`tmp` + `rename`). |
| `sumber.ts` | Baca tab lewat `bacaTab()` milik modul Sheets, cari baris `project_id`, uraikan tanggal (serial Sheets, ISO, `dd/mm/yyyy`), simpan salinan, `sisaHari()`. |
| `logika.ts` | Keputusan murni: titik mana yang berlaku, kunci anti-dobel, susunan kalimat. Tanpa jaringan, tanpa berkas, tanpa model. |
| `kelola.ts` | Perakitan: jadwal harian, kirim ke antrean, kabar ke dev saat sheet gagal, `statusMasaAktif()`. |

Perubahan berkas lain:

- `src/jadwal.ts` — panggil `periksaJadwalMasaAktif()` di tiap tick (modulnya sendiri yang
  tahu apakah fitur nyala), dan `JADWAL_UJI=masa-aktif` untuk memeriksa sekarang.
- `src/tools/masa-aktif.ts` — dua tool **khusus nomor dev**: `status_masa_aktif` (baca status)
  dan `cek_masa_aktif` (periksa sekarang).
- `src/agents/agent.ts` — memasang kedua tool di blok `if (admin)`.
- `src/tools/devtools.ts` — cabang `jalan_job masa-aktif`.
- `src/notifikasi.ts` — `logFitur()` mencetak `MASA_AKTIF=nyala/mati` dan satu baris ringkas;
  peringatan bila flag nyala tetapi ID/sheet kosong.
- `src/devtools/status.ts` — 10 nama env baru masuk daftar pantau.
- `.env.example` — blok baru lengkap dengan komentar.
- `test/uji-masa-aktif.mjs` — 66 cek, Google ditiru, tanpa jaringan.
- `test/jalankan-semua-uji.cmd` — uji baru didaftarkan.

## Bukti

```
node test/uji-masa-aktif.mjs   -> 66 cek lulus, 0 gagal
npx vite build                 -> ✓ built (dist/server.mjs 6.68 kB)
node boot.mjs (PORT=3999)      -> /healthz HTTP 200 "ok"
log boot                       -> [fitur] ... MASA_AKTIF=nyala
                                  [fitur] [masa-aktif] "agent-fili-01" (Fili): sheet MasaAktif,
                                          titik 30/14/7/3/1/0, jam 08:00 WIB, 0 nomor tujuan
suite penuh (59 berkas)        -> 0 gagal
```

Cakupan uji (13 bagian):

1. Tiga bentuk sel tanggal + teks ngawur.
2. Selisih hari termasuk hari yang sama dan negatif.
3. Hanya baris `project_id` sendiri yang dipakai; baris project lain diabaikan.
4. Judul kolom toleran; galat `kolom_kurang`, `tanggal_tidak_sah`, `project_tidak_ada`.
5. Enam titik terkirim tepat sekali; H-29 diam.
6. Server mati 18 hari → hanya H-14 yang dikirim, bukan H-30 beruntun.
7. Tanggal sama tidak dobel; tanggal diperpanjang mengulang dari H-30.
8. Lewat 1 hari diam, lewat 3 hari kirim, lewat 33 hari berhenti.
9. Nomor: env, `MASA_AKTIF_PENERIMA`, kolom sheet; `08..` → `62..`.
10. Alur penuh sheet → antrean → penanda; pemeriksaan kedua tidak dobel.
11. Sheet gagal: dengan salinan tetap kirim + tanda "(catatan terakhir)"; tanpa salinan
    dev diberi tahu **sekali** per hari.
12. Flag mati dan ID kosong memberi alasan yang menyebut nama env.
13. Nilai env tidak sah jatuh ke bawaan tanpa crash.

## Yang belum terbukti

- **Belum diuji di panel.** Belum ada pembacaan dari Google Sheets sungguhan dengan service
  account, dan belum ada kiriman WhatsApp sungguhan dari job ini.
- Spreadsheet pemilik (`1rIZoOa9...`) masih **private**: `export?format=csv`, `gviz/tq`, dan
  `/pub?output=csv` semuanya menjawab HTTP 401. Sheet harus dibagikan ke email service account
  (lihat `status_sheets`) sebagai **Viewer** sebelum fitur bisa membaca apa pun.

## Tindakan di panel

1. Buat tab `MasaAktif` (atau nama lain, lalu isi `MASA_AKTIF_TAB`) dengan baris judul:
   `project_id | nama_agent | tanggal_habis | penerima | catatan`
2. Bagikan spreadsheet ke email service account sebagai Viewer.
3. Isi `.env`:
   ```
   MASA_AKTIF_ENABLED=true
   MASA_AKTIF_ID=agent-fili-01
   MASA_AKTIF_NAMA=Fili
   MASA_AKTIF_SHEET_ID=<id atau URL spreadsheet>
   MASA_AKTIF_PENERIMA=08xxxxxxxxxx,08yyyyyyyyyy
   MASA_AKTIF_KONTAK=08119356210
   ```
4. Restart, lalu cek log boot memuat baris `[masa-aktif] ...`.
5. Dari nomor dev kirim "cek masa aktif" (memanggil `cek_masa_aktif`) atau `jalan_job masa-aktif`.

## Berkas yang berubah

```
baru  flue/apps/agent/src/masa-aktif/{pengaturan,status,sumber,logika,kelola}.ts
baru  flue/apps/agent/src/tools/masa-aktif.ts
baru  flue/apps/agent/test/uji-masa-aktif.mjs
ubah  flue/apps/agent/src/jadwal.ts
ubah  flue/apps/agent/src/agents/agent.ts
ubah  flue/apps/agent/src/tools/devtools.ts
ubah  flue/apps/agent/src/notifikasi.ts
ubah  flue/apps/agent/src/devtools/status.ts
ubah  flue/apps/agent/.env.example
ubah  flue/apps/agent/test/jalankan-semua-uji.cmd
```

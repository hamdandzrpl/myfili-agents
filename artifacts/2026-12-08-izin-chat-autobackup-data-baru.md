# Pintu izin chat + autobackup hanya kalau berubah + data versi baru (2026-12-08)

Kerja di `flue/apps/agent/`. Tanpa dependency baru, tanpa perubahan skema database.

Suite penuh sesudah perubahan: **2151 LULUS / 0 GAGAL / 7 DILEWATI**. Dua berkas uji baru
terdaftar di `jalankan-semua-uji.cmd` dan lulus (`uji-izin-chat.mjs` 39 cek,
`uji-backup-sidik.mjs` 40 cek). Jumlah "dilewati" 6 -> 7 karena satu pemeriksaan
(`PNG terbuka di Pillow`) butuh Python + Pillow yang tidak tersedia di mesin ini — bukan
regresi. Karena pemeriksaan berbasis Python itu bisa menambah/mengurangi jumlah baris LULUS
antar mesin, delta cek tidak dihitung sebagai angka pasti; patokannya: 0 gagal.

## Bagian 1 — pintu izin chat

| Berkas | Perubahan |
|---|---|
| `src/izin.ts` | **Baru.** `nomorIzin()` membaca `WA_IZIN_1`, `WA_IZIN_2`, `WA_DEV_NUMBER`; `bolehChat()`; `ringkasIzin()` (jumlah + slot saja); `pesanPenolakan()`; throttle `bolehKirimPenolakan()` (1 per nomor per 24 jam, di memori proses). |
| `src/channels/whatsapp.ts` | Cek izin di `teruskan()` tepat setelah `identitasPesan()` dan sebelum unduh media/arsip/model. `teruskan` diekspor untuk uji. |
| `src/notifikasi.ts` | `logFitur()` menambah `IZIN=<jumlah>` + peringatan kalau 0 nomor. |
| `src/app.ts` | Satu baris `ringkasIzin()` saat boot. |
| `.env.example`, `pack-upload.ps1` | Dua env opsional `WA_IZIN_1` / `WA_IZIN_2` + penjelasan. |

Aturan:
- Nomor dinormalkan seperti `normalisasiNomor` (`08..` → `628..`, `8..` → `628..`, `+62 812-`,
  JID penuh). Nomor ngawur diabaikan, bukan membuat bot menolak semua.
- Ketiga env kosong = **perilaku lama**: semua nomor dilayani. Ini sengaja, supaya pemilik tidak
  terkunci hanya karena env baru belum diisi.
- LID tanpa `senderPn` tidak punya nomor; ditolak kalau daftar tidak kosong.
- Nomor ditolak: **tidak** memanggil model, **tidak** menulis arsip, **tidak** `readMessages`,
  **tidak** mengunduh media; hanya satu kalimat penolakan lewat `antreKirim()` (antrean kirim
  yang sama), maksimal sekali per 24 jam.
- Nomor utuh tidak pernah dicetak: log boot hanya jumlah + slot, log penolakan memakai
  `samarNomor()`.
- Grup dan `status@broadcast` tetap ditolak oleh `identitasPesan()` sebelum cek izin.
- Pesan keluar ke nomor di luar daftar (laporan, slip, rekap) **tidak** difilter.

## Bagian 2 — autobackup hanya kalau ada perubahan

| Berkas | Perubahan |
|---|---|
| `src/backup/sidik.ts` | **Baru.** `hitungSidik()`, `bacaSidik()`, `tulisSidik()`, `jalurSidik()`, `hanyaJikaBerubah()`, `paksaJam()`. |
| `src/backup/jadwal.ts` | Cek sidik untuk `backup-harian` mode ringkas sebelum cek disk; tulis sidik setelah paket terverifikasi; `logKonfigurasiBackup()` menyebut hanya-jika-berubah + paksa tiap Nh. |
| `.env.example`, `pack-upload.ps1` | `BACKUP_HANYA_JIKA_BERUBAH=true`, `BACKUP_PAKSA_JAM=24`; komentar `BACKUP_JAM_PAKET` diperbarui ("seberapa sering diperiksa"). |

Sidik = sha256 dari `COUNT(*)` dan `MAX(id)` per tabel:
- pembukuan: `usaha, buku_aktif, pengguna, akun, kategori, jurnal, jurnal_baris, audit, periode,
  pengaturan, jadwal_buku, karyawan, komponen_gaji, absensi, pinjaman, payroll, payroll_baris,
  faktur`;
- agent: `profil, tugas, permintaan`.

Sengaja **tidak** dihitung: seluruh `flue.db` (berubah tiap pesan), `agent.arsip/outbox/kirim/
backup_terkirim/job/galat`, `pembukuan.kunci_job/nomor_urut/verifikasi_kode`. Tabel-tabel itu
ditulis proses internal, jadi kalau ikut dihitung fitur ini tidak pernah "diam" — dan `outbox`
malah membuat backup memicu backup sendiri.

Perilaku job `backup-harian` (ringkas):
1. Sidik sama **dan** umur < `BACKUP_PAKSA_JAM` → `{ dijalankan: false, alasan:
   'tidak_ada_perubahan' }`. Tidak ada berkas, tidak ada retensi, tidak ada kabar, dan **tidak**
   ada peringatan "disk penuh".
2. Paket dibuat + terverifikasi → baru `tulisSidik()`. Paket gagal → sidik lama dibiarkan.
3. `.sidik.json` ditulis atomik (`.tmp` → rename) dan ikut `opsi.dirTujuan`.
4. `backup-mingguan`, `backup-bulanan`, `rawat-backup`, `backup-kirim`, dan `backup_paket` manual
   tidak berubah perilakunya (tetap selalu membuat paket).

`test/uji-backup-jadwal.mjs` diberi `BACKUP_HANYA_JIKA_BERUBAH=false` di awal supaya maksud uji
lamanya ("harian selalu membuat paket") tetap utuh.

## Bagian 3 — paket `.abk` di `C:\Users\ACER\Downloads`

Diperiksa dengan cara yang sama seperti 2026-12-08: dibuka (`BKP1`, AES-256-GCM), `manifest.json`
dibaca, database di dalamnya dibuka read-only di folder sementara. Data `data/` aplikasi tidak
disentuh.

| Paket | Ukuran | versi_paket | skema.pembukuan | usaha | jurnal | jurnal_baris | akun | pengguna | karyawan | payroll | absensi |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `backup-ringkas-20261207-180029.abk` | 560 453 B | 1 | 5 | 1 | 7 | 14 | 37 | 1 | 0 | 0 | 0 |
| `backup-ringkas-20261206-140004.abk` | 313 424 B | 1 | 5 | 1 | 4 | 8 | 37 | 1 | 0 | 0 | 0 |

Isi lain paket terbaru: `kategori 23`, `audit 13`, `pengaturan 2`, `faktur 1`, `periode 0`,
`jadwal_buku 0`; `agent.db` → `arsip 22`, `outbox 72`, `job 48`, `profil 0`, `tugas 0`,
`permintaan 0`.

Catatan penting: kedua paket ber-skema **5**, sedangkan aplikasi sekarang memakai skema **6**.
Pemulihan tetap boleh (pemulihan hanya menolak paket yang skemanya LEBIH BARU), dan migrasi v5→v6
berjalan otomatis saat database dibuka. Paket terbaru (2026-12-07 18:00) berisi 7 jurnal dan 1
faktur, jadi lebih baru dari paket 2026-12-06 yang dulu dipulihkan.

### Langkah pemulihan dua tahap (belum dijalankan, butuh persetujuan user)

1. Salin `backup-ringkas-20261207-180029.abk` ke `/home/container/data/import/` lewat File
   Manager (nama sudah sesuai pola, jadi hanya dipindah ke `data/backup/` saat boot).
2. Restart server, lalu cek log `[impor] dipindah: ...`.
3. Dari WhatsApp nomor dev: **`rencana_pulihkan backup-ringkas-20261207-180029.abk`** →
   bot menampilkan pratinjau (jumlah baris paket vs sekarang). **Baca pratinjau dulu**; paket
   ini 7 jurnal, jadi kalau server sekarang punya lebih dari 7 jurnal, pemulihan akan
   MENGHAPUS yang lebih baru.
4. Kalau pratinjau sesuai: **`terapkan_pulihkan <stamp>`** → restart server.
5. Sesudah boot, cek `usaha`/`jurnal` cocok dengan pratinjau dan `/healthz` = ok.

Mode `ringkas` tidak memuat `auth_state/`, jadi sesi WhatsApp tetap memakai `auth_state/` yang
ada di server (tidak perlu pairing ulang).

## Hasil uji

| Berkas | Cek |
|---|---|
| `test/uji-izin-chat.mjs` | **39 LULUS / 0 GAGAL** — env kosong, slot 1, slot 2, dev, slot 1+dev, bentuk nomor (0812 / +62 812- / 8.. / JID penuh / ngawur), LID dengan & tanpa `senderPn`, nomor ditolak tidak memanggil model/arsip/`readMessages`, dua pesan ditolak → satu balasan, throttle 24 jam, grup & status, pesan keluar ke nomor non-izin tetap masuk antrean, log tidak memuat nomor utuh. |
| `test/uji-backup-sidik.mjs` | **40 LULUS / 0 GAGAL** — putaran pertama membuat paket, putaran kedua `tidak_ada_perubahan`, +jurnal/+karyawan/+absensi/−jurnal memicu paket, pesan `flue.db` dan `arsip/outbox/job` tidak memicu, `profil` memicu, paket gagal tidak menulis sidik, `BACKUP_PAKSA_JAM` lewat → paket tetap dibuat, `BACKUP_HANYA_JIKA_BERUBAH=false` → selalu membuat, `.sidik.json` tidak muncul di `daftarPaket()`, mingguan tidak ikut cek sidik, rawat/kirim tidak terpengaruh. |

Keduanya terdaftar di `test/jalankan-semua-uji.cmd`. Tanpa socket, tanpa jaringan, tanpa model;
semua job memakai folder sementara lewat `opsi.dirTujuan`.

Suite penuh: **2151 LULUS / 0 GAGAL / 7 DILEWATI**.

## Berkas lain yang ikut diubah

- `.gitignore` app: pola `backup/` (untuk `data/backup/`) ternyata juga menelan
  `src/backup/`, sehingga **seluruh modul backup tidak pernah masuk git**. Ditambah
  `!src/backup/` supaya `sidik.ts` (dan modul backup lain) bisa di-commit. Ini bukan
  perubahan perilaku runtime.
- `AGENTS.md`: daftar env baru + satu paragraf "Kondisi app saat ini".
- `docs/STATUS.md`: ringkasan sesi ini + apa yang belum terbukti.
- `src/devtools/status.ts`: `WA_IZIN_1`, `WA_IZIN_2`, `BACKUP_HANYA_JIKA_BERUBAH`,
  `BACKUP_PAKSA_JAM` masuk `ENV_DIPANTAU` (hanya "terisi/kosong", tanpa nilai).

## Yang BELUM terbukti

1. **Belum diuji di panel Pterodactyl.** Tidak ada log panel, tidak ada klaim.
2. Izin chat belum diuji dengan pesan WhatsApp sungguhan (LID nyata, `senderPn` nyata).
   Yang terbukti hanya unit + jalur `teruskan()` tanpa socket.
3. Throttle penolakan disimpan di memori proses: restart membuat satu balasan tambahan per
   nomor. Itu disengaja (tidak ada tabel baru).
4. Belum terbukti di server bahwa `backup-harian` benar-benar "diam" berjam-jam; yang terbukti
   hanya pemanggilan langsung `jalankanJobBackup` dengan folder sementara.
5. Paket 2026-12-07 belum dipulihkan; langkah di atas belum dijalankan.
6. Sidik memakai `COUNT(*)` + `MAX(id)`, bukan hash isi baris: perubahan yang mengubah isi tanpa
   menambah/menghapus baris (mis. `UPDATE jurnal SET keterangan=...`) **tidak** terdeteksi.
   Itu batas yang diterima (kolom `dibuat`/`diubah` tidak ada di semua tabel), dan
   `BACKUP_PAKSA_JAM` jadi jaring pengamannya.

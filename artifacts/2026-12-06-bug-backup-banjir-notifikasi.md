# Bug 2026-12-06: banjir notifikasi "backup-mingguan gagal"

Ditemukan dari screenshot WhatsApp dev di panel: pesan yang sama berulang tiap menit
02:30–02:34, setelah satu pesan berbeda di 02:00.

## Bukti dari layar

```
02:00  [BACKUP] paket tidak dikirim ke WhatsApp: BACKUP_PASSPHRASE belum diisi, jadi paket
       tidak bisa dibuka kalau server hilang. Isi dulu, lalu paket berikutnya bisa dikirim.
02:30  [BACKUP] backup-mingguan gagal
       Pesan: Mode lengkap memuat kredensial WhatsApp dan wajib BACKUP_PASSPHRASE. Paket dibatalkan.
02:31  (sama)
02:32  (sama)
02:33  (sama)
02:34  (sama)
```

Dua hal berbeda di layar itu: satu kegagalan **pengiriman berkas** (02:00) dan satu kegagalan
**pembuatan paket** yang berulang tiap menit (02:30 ke atas).

## Penyebab 1 — kunci job tidak pernah ditulis saat job melempar

`src/backup/jadwal.ts:186-208`

```ts
try {
    const hasil = await jalankanJobBackup(...);
    opsi.tandai(kunci);          // <- DI DALAM try
    ...
} catch (error) {
    console.error(...);
    antreKeDev(`[BACKUP] ${job.nama} gagal\n...`);
}
```

`jalankanJobBackup` melempar `PaketError('butuh_passphrase')` (dari
`src/backup/paket.ts:281-284`) karena job `backup-mingguan` bermode `lengkap`. Lemparan itu
melewati `opsi.tandai(kunci)`, jadi kunci periode tidak pernah tersimpan.

`kunciPeriode()` untuk job mingguan menghasilkan `backup-mingguan:<tanggal>-7` — satu kunci per
hari. Tanpa kunci, penjadwal menganggap job belum jalan, dan mencobanya lagi **setiap menit**
selama jendela toleransi (`menit >= target && menit <= target + 5` di jalur normal, dan pada
catch-up boot `menit >= target` tanpa batas atas). Hasilnya pesan tiap menit.

Catatan: di layar, pesan berlanjut sampai 02:34 dan kemungkinan berhenti setelah menit ke-5.
Tapi pada boot berikutnya, catch-up (`awal = true`) akan mengulang lagi. Jadi bukan sekali
seumur hidup.

## Penyebab 2 — satu kegagalan dilaporkan tiga kali

Satu kegagalan bisa memicu:

1. `antreKeDev` di dalam `jalankanJobBackup` saat kirim gagal,
2. `catch` di `periksaJadwalBackup`,
3. `antreKeDev` di cabang `if (!kirimWa.ok)`.

Tidak ada satu pun yang tahu pesan lain sudah dikirim. Dev menerima versi berbeda dari kejadian
yang sama.

## Penyebab 3 — mode `lengkap` mustahil jalan tanpa passphrase

`src/backup/paket.ts:281`

```ts
if (mode === 'lengkap' && !process.env.BACKUP_PASSPHRASE?.trim()) {
    throw new PaketError('butuh_passphrase', '...wajib BACKUP_PASSPHRASE. Paket dibatalkan.');
}
```

Job bawaan `backup-mingguan` (02:30 Minggu) dan `backup-bulanan` (03:00 tgl 1) sama-sama mode
`lengkap`. Jadi **kedua job itu tidak pernah menghasilkan paket** di server tanpa passphrase.
Itu bukan kesalahan user, tapi desain yang menghasilkan kegagalan berulang tanpa jalan keluar.
Backup harian (`ringkas`) tetap jalan, jadi data tidak hilang — tapi user tidak tahu itu.

## Penyebab 4 — pesan 02:00 menakutkan padahal paket lokal aman

Bunyi pesannya menyiratkan gagal total, padahal `buatPaket` sudah sukses dan paket ada di
`data/backup/`. Yang dilewati hanya pengiriman berkas. Pesan tidak menyebut itu, dan tidak
menyebut cara mengisi passphrase.

## Perbaikan yang diusulkan

| # | Perbaikan | Alasan |
|---|---|---|
| 1 | Tulis kunci di blok `finally` (atau tandai sebelum jalan) | satu periode = satu percobaan, bukan satu per menit |
| 2 | Hapus pelaporan di dalam `jalankanJobBackup`; lapor sekali di pemanggil | hilangkan pesan ganda |
| 3 | Passphrase kosong + job `lengkap` -> turun otomatis ke `ringkas`, catat sekali | backup tetap terbuat dan tetap terenkripsi (kunci lokal), tidak gagal |
| 4 | Pesan 02:00 diperjelas: "paket lokal berhasil, kiriman berkas dilewati, isi BACKUP_PASSPHRASE untuk mengaktifkan" | user paham situasinya |
| 5 | Pengaman umum: gagal 3x berturut dalam satu hari -> berhenti sampai besok, satu pesan ringkasan | batas atas untuk kegagalan yang belum terduga |

Perbaikan 3 punya konsekuensi yang harus disadari: paket `lengkap` berisi `auth_state/`
(kredensial sesi WhatsApp). Kalau diturunkan ke `ringkas`, paket **tidak** memuat kredensial —
itu justru lebih aman, dan cocok dengan aturan "mode lengkap tidak pernah dikirim ke chat".
Yang hilang hanya kemampuan memulihkan sesi WhatsApp tanpa pairing ulang.

`backup_paket` **manual** mode `lengkap` tetap harus menolak tanpa passphrase. User yang meminta
eksplisit berarti tahu apa yang ia minta; menurunkan diam-diam justru mengejutkan.

## Uji yang harus ada

1. `jalankanJobBackup('backup-mingguan')` tanpa passphrase: **tidak melempar**, paket
   `mode: 'ringkas'`, ada penanda turun-mode.
2. `periksaJadwalBackup` dengan job yang melempar, dipanggil 3 menit berbeda: hanya **satu**
   baris `outbox`, kunci periode tertulis.
3. Kegagalan 3x berturut: percobaan ke-4 tidak dijalankan.
4. `backup_paket` manual mode `lengkap` tanpa passphrase tetap ditolak `butuh_passphrase`.

## Yang sengaja tidak diubah

- Retensi (ringkas 7, lengkap 4, folder 3).
- Jam job (02:00, 02:30, 03:00, 04:00).
- Larangan mengirim `lengkap` ke WhatsApp.
- Gerbang admin (tetap hanya `WA_DEV_NUMBER`).

## Hubungan dengan rencana lain

- `artifacts/2026-12-05-rencana-backup-v2.md` (Sesi 1 & 2) **tidak** mencakup bug ini.
- Sesi 2 yang sedang berjalan menghapus cabang "hanya hari Minggu" dan menambah job
  `backup-kirim` 2 jam. Itu mengurangi satu sumber pesan (kabar harian), tetapi **tidak**
  memperbaiki kunci job yang tidak tertulis saat melempar. Jadi bug ini tetap perlu sesi
  sendiri.
- Kalau Sesi 2 belum selesai saat bug ini dikerjakan, kerjakan berurutan: selesaikan Sesi 2
  dulu supaya tidak ada dua perubahan menyentuh `jadwal.ts` bersamaan.

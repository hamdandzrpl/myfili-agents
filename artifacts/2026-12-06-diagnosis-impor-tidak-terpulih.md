# 2026-12-06 — Diagnosis: "backup sudah ada di folder tapi data tidak terimpor"

Ditulis oleh **sesi diskusi**. Tidak ada kode yang diubah.

## Gejala yang dilaporkan

Log panel:

```
[impor] dipindah: backup-ringkas-20261206-140004.abk -> data/backup/backup-ringkas-20261206-140004.abk
[impor] ringkasan: 1 dipindah, 0 ditolak
```

Lalu di WhatsApp pukul 14:50 dan 14:52 bot menjawab: *"Belum ada, masih kosong."*

Kesimpulan user: data sudah ada, tapi tidak terimpor.

## Diagnosis: impor folder **bekerja benar**. Yang belum dijalankan adalah pemulihannya.

Ini bukan bug pada mekanisme impor. Ada **tiga hal berbeda** yang tertukar menjadi satu kesan
"gagal":

### 1. `data/import/` hanya MENYIMPAN berkas, tidak memulihkan

Di `src/backup/impor-folder.ts` baris 177-187, berkas `.abk` biasa hanya dipindahkan:

```js
for (const nama of biasa) {
	const cek = periksa(sumber, nama);
	if (cek.alasan) { tolak(...); continue; }
	const tujuan = simpanKeBackup(sumber, nama);   // <- hanya pindah
	log(`dipindah: ${nama} -> data/backup/${tujuan}`);
}
```

Pemulihan hanya dipicu kalau nama berkas berakhiran `.abk.pulihkan` (baris 203):

```js
if (pulih.length === 1) pulihkanOtomatis(...);
```

Jadi `[impor] dipindah:` artinya **berhasil menyimpan**, bukan **berhasil memulihkan**.
Data memang belum kembali. Ini desain yang disengaja: satu berkas salah taruh tidak boleh
menimpa data produksi saat restart.

**Bukti uji (dijalankan di sesi ini, `sandbox/uji-alur-user.mjs`):**

| Langkah | Hasil |
|---|---|
| Buat data: 7 usaha, 21 jurnal | `usaha = 7, jurnal = 21` |
| Backup ringkas | `terverifikasi = true` |
| Hapus 3 DB (simulasi data hilang) | `usaha = DB TIDAK ADA` |
| Taruh `.abk` di `data/import/` + `imporFolder()` | `dipindah = 1`, **`pemulihan = TIDAK ADA`** |
| Sesudah impor | **`usaha = DB TIDAK ADA`** ← inilah yang user lihat |
| `rencanaPulihkan` + `terapkanPulihkan` | `kode = 190096`, staging ok |
| `pulihkan-boot.mjs` (restart) | `[pulih] selesai; data lama disimpan di data.sebelum-pulih-...` |
| Sesudah restart | **`usaha = 7, jurnal = 21`** ← data kembali |

Kesimpulan: rantainya utuh, tapi butuh **tiga langkah tambahan** yang tidak dijalankan.

### 2. Bot tidak tahu folder `data/import/` itu ada

Di `src/agents/agent.ts`, blok instruksi admin menyebut `backup_paket`, `daftar_backup`,
`rencana_pulihkan`, `terapkan_pulihkan`, dan pengiriman `.abk` lewat WhatsApp — tetapi
**tidak satu kata pun** tentang folder `data/import/`.

Akibatnya: kalau user bilang "import backup" atau "cek lagi", model tidak punya cara
menghubungkan ke paket yang baru masuk. Ia hanya memeriksa apakah buku sudah ada
(`status_setup`/`daftar_buku`), lalu menjawab "masih kosong" — jawaban itu **benar** untuk
pertanyaan "apakah bukunya ada", tapi menyesatkan untuk pertanyaan "apakah backup-nya masuk".

### 3. Folder tidak dibuat otomatis, dan kalau tidak ada **nol log**

`imporFolder()` baris 160-161:

```js
const dir = akarImport();
if (!existsSync(dir)) return ringkasan;   // diam total
```

Tidak ada `mkdirSync`, tidak ada pesan. Ini yang membuat user pertama kali tidak menemukan
foldernya sama sekali.

## Yang bisa dilakukan user SEKARANG (tanpa ubah kode)

Paket sudah ada di `data/backup/backup-ringkas-20261206-140004.abk`. Dari WhatsApp:

1. Kirim: **`daftar backup`** → bot menampilkan paket beserta ukuran dan waktu.
2. Kirim: **`pulihkan backup-ringkas-20261206-140004.abk`** → bot menampilkan pratinjau
   jumlah baris backup vs sekarang + kode 6 angka.
3. Kirim kode 6 angka itu → bot menyiapkan pemulihan.
4. **Restart** server di panel → data ditukar saat boot.

Kalau langkah 1 tetap menjawab kosong, berarti `BACKUP_ENABLED` belum nyala atau nomor
pengirim bukan `WA_DEV_NUMBER` — cek baris `[fitur]` dan `[dev]` di log.

## Rencana perbaikan: dua sesi

### Sesi 7 — "impor folder tidak boleh bisu" (kecil, risiko rendah)

Empat perubahan, semuanya menutup kebingungan yang sama:

| Butir | Berkas | Isi |
|---|---|---|
| A | `src/backup/impor-folder.ts` | `mkdirSync(akarImport(), { recursive: true })` di awal `imporFolder()`. Folder selalu ada, tidak perlu New Folder manual. |
| B | `src/backup/impor-folder.ts` | Saat berkas `.abk` biasa dipindah, kirim **satu** pesan ke dev lewat `antreKeDev`: "Paket X siap. Balas 'pulihkan X' untuk memulihkan, atau restart dengan nama `.abk.pulihkan` untuk otomatis." Tanpa berkas. |
| C | `src/agents/agent.ts` | Satu baris di blok instruksi admin: folder `data/import/` ada, hanya memindahkan, pemulihan tetap lewat `rencana_pulihkan`/`terapkan_pulihkan`, dan `.abk.pulihkan` = otomatis. Model jadi bisa memandu. |
| D | `pack-upload.ps1` (`BACA-INI.txt` §12) | Tegaskan urutan: **pindah dulu, pulihkan belakangan**. Sekarang §12 bisa dibaca sebagai "upload lalu selesai". |

Uji: `test/uji-impor-folder.mjs` + cek baru "folder dibuat otomatis", "kabar ke dev tepat satu",
"instruksi memuat data/import". Suite harus tetap 0 GAGAL (baseline 1788).

### Sesi 8 — "pemulihan satu langkah" (opsional, perlu keputusan user)

Sekarang pemulihan butuh 3 langkah + kode 6 angka. Kalau user mau lebih pendek, ada dua opsi:

- **Opsi 1 (disarankan):** tool `pulihkan_dari` yang menggabungkan `rencana_pulihkan` +
  `terapkan_pulihkan` dengan **satu** konfirmasi ya/tidak, tetap menampilkan pratinjau baris,
  dan tetap mewajibkan restart. Kode 6 angka dihapus hanya untuk jalur ini karena dev sudah
  menyebut nama paket secara eksplisit.
- **Opsi 2:** jangan diubah. Cukup perbaiki Sesi 7, karena masalah sebenarnya adalah
  komunikasi, bukan jumlah langkah.

**Jangan** memilih "semua `.abk` di folder langsung memulihkan". Itu sudah ditolak di
`artifacts/2026-12-06-rekap-backup-dan-rencana.md` bagian 3.

## Risiko yang perlu diingat sesi coder

- `impor-folder.ts` berjalan **sebelum** `dist/server.mjs`, jadi `antreKeDev` (yang memakai
  `agent.db`) harus dipanggil dengan hati-hati. `antreKeDev` menulis ke outbox; itu aman karena
  hanya SQLite, tapi DB dibuka dua kali (boot dan runtime). Pastikan tidak ada `DatabaseSync`
  yang dibiarkan terbuka.
- Kalau `antreKeDev` gagal (DB terkunci), impor **tidak boleh** ikut gagal. Bungkus sendiri.
- Jangan ubah `pulihkan.ts`; jalur itu sudah teruji.

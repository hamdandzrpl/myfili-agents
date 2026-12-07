# Tes WhatsApp — pembukuan pekerja (P14/P2, P1c/P12/P1a/P1d/P13, E1, J1)

Untuk **Anda**, bukan untuk model. Isinya: apa yang diketik di WhatsApp dan hasil yang harus
muncul. Kerjakan berurutan; jangan lompat.

Status jujur: semua ini **lulus di komputer** (1936 cek / 0 gagal / 6 dilewati), tetapi
**belum pernah dijalankan di panel Pterodactyl dan belum lewat WhatsApp sungguhan**. Bagian ini
yang membuktikannya.

---

## 0. Sebelum mengetik apa pun

1. Upload `artifacts/pterodactyl-upload-2026-12-07.zip` ke `/home/container`, **Unarchive**,
   timpa. Jangan hanya upload `dist/`.
2. Pastikan `.env` di server berisi:
   ```
   BUKU_ENABLED=true
   BUKU_GAJI=true
   JADWAL_ENABLED=true
   ```
3. **Restart.**
4. `https://domain-anda/healthz` → harus `ok`.
5. Console panel harus memuat `[wa] tersambung` dan `[jadwal] aktif (Asia/Jakarta)`.
6. Dari nomor **Anda** (sama dengan `WA_DEV_NUMBER`), kirim `halo`.

**Harapan:** bot membalas. Kalau tidak balas, **berhenti** — jangan lanjut.

> Semua perintah di bawah adalah kalimat biasa. Bot tidak punya daftar kata kunci; model yang
> memilih tool. Kalau balasannya menyimpang, itu soal instruksi model, bukan tombol yang salah.

---

## 1. Siapkan data (5 menit)

```
buat buku usaha Toko Uji
```
**Harapan:** buku dibuat, tidak menanyakan jenis usaha/PKP.

```
tambah karyawan Budi, gaji pokok 4500000, bulanan
```
```
tambah karyawan Sari, upah harian 120000, tipe harian
```
```
tambah karyawan Joko, tarif per jam 25000, tipe per_jam
```
**Harapan tiap pesan:** "Karyawan … ditambahkan. Gaji pokok Rp…".

```
daftar karyawan
```
**Harapan:** tiga nama dengan gaji pokok masing-masing.

```
atur hari kerja sebulan 26 hari, tunjangan harian 15000
```
**Harapan:** mengonfirmasi hari kerja 26 dan tunjangan harian Rp15.000.
Ini bukti `atur_gaji` jalan — sebelumnya angka ini **tidak bisa diubah siapa pun**.

---

## 2. Absensi

### 2.1 Semua hadir, satu pesan
```
hari ini semua karyawan hadir
```
**Harapan:** **satu** balasan "Tercatat 3 hari". **Bukan** tiga balasan per orang.

### 2.2 Pola sebulan — wajib pratinjau
```
catat absensi Desember 2026: Senin sampai Sabtu hadir, Minggu libur
```
**Harapan:** bot **belum** menyimpan, balasannya seperti:
> Akan tercatat 93 hari: 81 hadir, 12 libur. Lanjut?

(Karena 3 karyawan × 31 hari. Desember 2026 punya 4 hari Minggu.)

Lalu:
```
ya, simpan
```
**Harapan:** baru sekarang "Tercatat 93 hari".

**Kalau langsung tersimpan tanpa tanya → bug, laporkan, jangan dipakai.**

### 2.3 Tidak menimpa
Ulangi perintah 2.2.
**Harapan:** menyebut "Dilewati karena sudah ada catatan: 93". Tanggal lama tidak berubah.

### 2.4 Salin bulan lalu
```
salin absensi November 2026 ke Desember 2026
```
**Harapan:** pratinjau **menyebut sumbernya** ("Disalin dari absensi November 2026") dan
menyebut yang dilewati. Tidak menimpa.

### 2.5 Jam masuk-keluar (untuk per jam)
```
catat absensi Joko tanggal 2 Desember 2026 jam masuk 08:00 jam keluar 16:00
```
Ulangi untuk tanggal 3 dan 4 Desember.
**Harapan:** tercatat; bot tidak menghitung rupiah sendiri.

---

## 3. Hitung gaji

```
hitung gaji Desember 2026
```
**Harapan di pratinjau:**
- Budi (bulanan) → wajar, **tanpa** potongan alfa
- Sari (harian) → rincian **"Rp120.000 × N hari = Rp…"**, **tanpa** potongan alfa
- Joko (per_jam) → **"Rp25.000 × N jam = Rp…"**
- Baris tunjangan harian: "Rp15.000 × N hari"
- Ada catatan BPJS & PPh 21 **estimasi**

Kalau Sari masih dipotong alfa atau angkanya seperti gaji bulanan penuh → update belum terpakai,
cek `dist/` di server.

### 3.1 Prorata masuk tengah bulan
```
tambah karyawan Sari2, gaji pokok 3100000, bulanan, masuk 18 Desember 2026
hitung gaji Desember 2026
```
**Harapan:** gaji pokok diprorata ±13/31 hari, ada catatan "Prorata bulan pertama".

### 3.2 BPJS bisa dimatikan
```
karyawan Joko jangan ikut BPJS
hitung gaji Desember 2026
```
**Harapan:** BPJS Joko **Rp0** + catatan "BPJS tidak dipotong". Budi & Sari tetap dipotong.

### 3.3 Finalisasi
```
ya, finalkan gaji Desember 2026
```
**Harapan:** menyebut nomor payroll dan jurnalnya.

```
hitung gaji Desember 2026
```
**Harapan:** "sudah difinalkan", angka **tidak dihitung ulang**.

### 3.4 Karyawan bulanan tidak boleh berubah
Kalau di server **sudah ada** karyawan bulanan sebelum update: catat netonya sebelum, hitung
bulan yang sama sesudah update. **Harus sama persis.** Kalau berubah → regresi, laporkan dan
**jangan finalkan gaji**.

---

## 4. Rekap dan berkas

```
total gaji Desember 2026 berapa?
```
**Harapan:** total bruto, potongan, neto.

```
kirim rekap gaji Desember 2026 dalam Excel
```
**Harapan:** masuk **berkas `.xlsx`** + nama berkas. Isinya kolom nama, hadir, alfa, lembur,
gaji pokok, tunjangan, bruto, potongan, neto, dan **baris TOTAL**.

```
kirim rekap gaji Desember 2026 PDF
```
```
kirim rekap gaji Desember 2026 CSV
```
**Harapan:** dua berkas berbeda, **angka sama** dengan teks di atas.

```
kirim rekap gaji Januari 2026 dalam Excel
```
**Harapan:** bulan belum final → judul berkas bertanda **PRATINJAU**.

```
kirim rekap gaji Desember 2026 format PNG
```
**Harapan:** ditolak — hanya XLSX, PDF, atau CSV.

```
buat slip gaji Budi Desember 2026
```
**Harapan:** berkas PDF slip, berisi gaji pokok, tunjangan, potongan, neto, dan rincian rumus.

---

## 5. Jadwal otomatis

```
ingatkan saya soal absensi tiap hari jam 5 sore
```
```
ingatkan gaji tanggal 25 jam 9 pagi
```
```
kirim rekap gaji otomatis tiap tanggal 1
```
**Harapan:** tiga balasan menyebut ID (`JB-XXXX`) dan jam yang benar.

```
jadwal apa saja yang aktif?
```
**Harapan:** tiga jadwal dengan jam 17:00, 09:00 tanggal 25, 09:00 tanggal 1.

### 5.1 Uji pengingat absensi hari ini
Di panel tambahkan env, lalu **Restart**:
```
JADWAL_UJI=buku-pengingat-absensi
```
Dalam ±1 menit harus masuk:
> Absensi Desember baru tercatat N hari kerja. Yang belum ada catatan hari ini (…): Nama.

Kalau **semua** karyawan sudah punya absensi hari ini, bot sengaja **diam** — itu benar.
Setelah selesai, **kosongkan lagi** `JADWAL_UJI` dan restart.

### 5.2 Yang tidak bisa dipaksa hari ini
`pengingat_gaji` hanya jalan **tanggal 25** dan `rekap_gaji_bulanan` hanya **tanggal 1** — keduanya
memeriksa tanggal, jadi `JADWAL_UJI` juga tidak menembusnya. Yang bisa dibuktikan sekarang:
jadwalnya tersimpan dan muncul di daftar. Pengiriman sungguhan baru terbukti 25 Desember dan
1 Januari.

### 5.3 Harus diam kalau sudah final
Kalau gaji bulan itu sudah final, pengingat gaji **tidak boleh** mengirim apa pun.

---

## 6. Yang harus ditolak

Dari nomor **karyawan** (bukan pemilik/admin):

| Kirim | Harapan |
|---|---|
| `hitung gaji Desember` | ditolak — bukan hak karyawan |
| `finalkan gaji Desember` | ditolak |
| `kirim rekap gaji Desember` | ditolak |
| `slip saya` | boleh, tapi hanya setelah verifikasi kode |

Kalau karyawan bisa memfinalkan gaji → masalah serius, laporkan.

---

## 7. Kalau tidak sesuai

| Gejala | Cek dulu |
|---|---|
| Bot tidak balas sama sekali | `[wa] tersambung`? `WA_ENABLED=true`? |
| "Belum ada karyawan" | buat karyawan dulu; absensi butuh karyawan aktif |
| Pola sebulan langsung tersimpan | bug — laporkan, jangan dipakai |
| Karyawan harian dipotong alfa | update belum terpakai — cek `dist/` di server |
| Angka karyawan bulanan berubah | regresi — **jangan finalkan gaji**, lapor |
| Berkas rekap tidak masuk | unduh `logs/galat-YYYY-MM-DD.log`, kirim berkasnya |
| Jadwal tidak jalan | jam server WIB? `JADWAL_ENABLED=true`? cari `[buku]` di log |

Saat ada masalah: ambil `logs/galat-YYYY-MM-DD.log` lewat File Manager panel. Jangan menyalin
console mentah — bisa kepotong dan memuat info sensitif.

---

## 8. Ringkas: 12 perintah terpenting

Kalau waktu Anda hanya 20 menit, kirim ini saja:

1. `buat buku usaha Toko Uji`
2. `tambah karyawan Sari, upah harian 120000, tipe harian`
3. `atur hari kerja sebulan 26 hari, tunjangan harian 15000`
4. `hari ini semua karyawan hadir`
5. `catat absensi Desember 2026: Senin sampai Sabtu hadir, Minggu libur` → lalu `ya, simpan`
6. `salin absensi November 2026 ke Desember 2026`
7. `hitung gaji Desember 2026` (lihat rincian rumus Sari)
8. `ya, finalkan gaji Desember 2026`
9. `kirim rekap gaji Desember 2026 dalam Excel`
10. `buat slip gaji Sari Desember 2026`
11. `ingatkan saya soal absensi tiap hari jam 5 sore`
12. `jadwal apa saja yang aktif?`

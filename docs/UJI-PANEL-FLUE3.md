# Checklist uji panel — Flue 3

Dibuat 2026-12-19. Untuk menguji hasil upgrade Flue 2.3.1 -> 3.0.0-beta.4 di panel.
Kerjakan **berurutan**: kalau kelompok 1 gagal, berhenti, jangan lanjut.

Cara menandai: `[ ]` belum, `[x]` lulus, `[!]` gagal (catat apa yang terjadi).

---

## 1. Wajib dulu — kalau ini gagal, jangan lanjut

### 1.1 Server hidup
- [ ] Upload `artifacts/pterodactyl-upload-2026-12-19.zip`, unarchive di `/home/container`
- [ ] Restart
- [ ] Console tidak berhenti di `Cannot find module`
- [ ] Muncul `[flue] Server listening on ...`
- [ ] Buka `http://<alamat-panel>:<port>/healthz` -> `ok`

**Gagal kalau:** masih `Cannot find module '/home/container/index.js'` (zip lama), atau
`EALLOWGIT` (`.npmrc` tidak terbaca — lihat `artifacts/2026-12-19-panel-boot-error.md`).

### 1.2 Log boot rapi (tidak ada galat penangkap)
- [ ] Console memuat `[fitur] WA=... JADWAL=... BUKU=...`
- [ ] TIDAK ada `[dev] gagal menyiapkan penjaga boot`
- [ ] TIDAK ada `GALAT` di 30 detik pertama

### 1.3 Chat paling dasar
- [ ] Kirim "halo" dari nomor yang diizinkan -> bot membalas
- [ ] Kirim pertanyaan lanjutan ("tadi aku bilang apa?") -> bot ingat konteks
- [ ] Nomor yang TIDAK diizinkan -> ditolak (kalau `WA_IZIN_1/2` diisi)

**Kenapa diuji:** seluruh jalur kirim-ke-model berubah (`send()` -> `dispatch()` +
`read()`). Kalau ini gagal, semua fitur lain tidak ada artinya.

### 1.4 Data lama TIDAK hilang
- [ ] `lihat_galat` (nomor dev) -> jalan, tidak kosong
- [ ] `pemakaian_token` (nomor dev) -> keluar angka
- [ ] Sebutkan fakta yang dulu pernah disimpan ("ingat nggak ...") -> bot masih tahu
- [ ] Buka buku (`rekap_harian` / `saldo_kas`) -> angka lama masih ada

**Kenapa diuji:** `agent.db` dan `pembukuan.db` **tidak** diubah formatnya. Kalau angka
pembukuan berubah/ kosong, berarti ada yang salah, bukan "fitur baru".

### 1.5 Riwayat chat mulai dari nol (INI NORMAL, bukan bug)
- [ ] Tanya "apa yang kita bicarakan kemarin?" -> bot TIDAK ingat percakapan lama

**Harapan:** begini memang seharusnya. Flue 3 menyimpan percakapan dengan format berbeda dan
tidak bisa membaca `flue.db` lama. **Memori** (fakta, pengingat, nama bot) dan **pembukuan**
tetap ada. Jangan panik, ini bukan kerusakan.

---

## 2. Gambar (batas ukuran turun, tapi sekarang dikecilkan otomatis)

Flue 3 membatasi data gambar **4.718.592 karakter base64 (~3,4 MB berkas asli)**; di Flue 2
batasnya 14 MiB. Sejak 2026-12-19 gambar yang terlalu besar **dikecilkan dulu** (sharp), bukan
dibuang. Gambar yang sudah muat **tidak diubah sama sekali** — kualitas asli dipertahankan.

### 2.1 Gambar kecil (pasti lolos)
- [ ] Kirim screenshot kecil / foto < 2 MB -> bot membacanya dan menjawab isinya

### 2.2 Foto kamera HP resolusi penuh (4-8 MB) — **ini yang dulu gagal**
- [ ] Kirim foto besar dari kamera HP -> bot **tetap membacanya** dan menjawab isinya
- [ ] Console memuat `[wa] gambar dikecilkan agar bisa dibaca model (asli ... byte -> jpeg)`
- [ ] Kualitas jawabannya masih masuk akal (tidak kabur sampai salah baca)

### 2.3 Gambar yang benar-benar rusak tetap diberi tahu
- [ ] Kalau ada gambar yang gagal dibuka, bot menjawab satu kalimat: "gambar yang dikirim tidak
      bisa saya buka..." — **bukan diam**

### 2.4 Reply gambar
- [ ] Kirim gambar, lalu balas gambar itu ("warna apa?") -> bot membacanya lagi

### 2.5 Yang TIDAK berubah
- [ ] Gambar kecil/PNG/GIF tidak berubah format dan tidak kehilangan kualitas

**Bukti lokal (2026-12-19):** foto 8,8 MB -> base64 1.192.068 (muat); dikirim ke server Flue 3
sungguhan -> **202 diterima**; gambar asli tanpa pengecilan -> **413 ditolak**. 28 cek di
`test/uji-gambar.mjs`.

---

## 3. Pesan suara & dokumen (transport berubah)

- [ ] Kirim voice note -> bot menjawab isinya (butuh `STT_ENABLED=true` + `GROQ_API_KEY`)
- [ ] Kalau STT mati: bot menjawab satu kalimat sopan, **bukan diam**
- [ ] Kirim CSV karyawan -> masuk `data/masuk/`, bot memberi tahu nama berkas
- [ ] Kirim XLSX karyawan -> sama
- [ ] Kirim dokumen selain CSV/XLSX (mis. PDF) -> bot tidak crash

---

## 4. Yang paling mungkin rusak: hal terjadwal & galat

Mekanisme "kirim pesan lalu baca jawaban" berubah total. Ini yang paling perlu diuji.

### 4.1 Pengingat
- [ ] `jadwalkan` "ingatkan saya 5 menit lagi untuk X"
- [ ] Tunggu -> pesan pengingat benar-benar masuk
- [ ] `daftar_jadwal` -> tugas tampil
- [ ] `batal_jadwal` -> tugas hilang dan tidak dikirim

### 4.2 Rekap harian buku
- [ ] Kalau `BUKU_ENABLED=true` dan jam rekap sudah lewat: rekap harian masuk
- [ ] Kalau belum, paksa lewat devtools: `jalan_job buku-rekap-harian`

### 4.3 Riwayat galat tool (fitur yang saya bikin ulang)
- [ ] Sengaja picu galat tool, mis. `catat_transaksi` dengan nominal bukan angka
- [ ] Bot menjawab dengan pesan galat (bukan diam / bukan crash)
- [ ] `lihat_galat` (nomor dev) -> galat itu **tercatat**

**Kenapa diuji:** Flue 3 tidak lagi melaporkan galat tool. Saya bikin pembungkus
(`jagaTool`) supaya riwayat galat tetap ada. Ini fitur yang paling banyak saya sentuh.

### 4.4 Kegagalan model tidak membanjiri WhatsApp dev
- [ ] Kalau model sempat gagal (internet putus), dev **tidak** menerima GALAT berulang tiap restart

---

## 5. Pembukuan (logika TIDAK berubah, hanya bentuk hasilnya)

Semua tool pembukuan sekarang mengembalikan teks JSON, bukan objek. Isinya sama.

- [ ] `catat_transaksi` penjualan -> jurnal masuk, saldo benar
- [ ] `catat_penjualan` (dengan HPP) -> 4 baris jurnal, Persediaan turun
- [ ] `rekap_harian` -> angka cocok
- [ ] `buku_besar` -> baris tampil (dipotong 30 baris dengan penanda, itu normal)
- [ ] Ekspor: `ekspor_xlsx` -> berkas masuk WhatsApp
- [ ] Ekspor: `ekspor_pdf` / `ekspor_png` -> berkas masuk
- [ ] `sesuaikan_saldo` -> satu jurnal koreksi, bukan mengubah jurnal lama
- [ ] `daftar_backup` -> tampil
- [ ] `status_sistem` (dev) -> tampil

---

## 6. Gaji

- [ ] `slip_saya` (dari nomor karyawan terverifikasi) -> slip masuk
- [ ] `hitung_gaji` (pemilik) -> angka benar
- [ ] `impor_karyawan` dari CSV -> karyawan masuk
- [ ] `catat_absensi` massal -> pratinjau dulu, tidak langsung simpan

---

## 7. Backup & Sheets

### 7.1 Backup
- [ ] `backup_paket` -> paket dibuat
- [ ] Paket memuat **hanya** `manifest.json` + `data/agent.db` + `data/pembukuan.db`
- [ ] Paket **TIDAK** memuat `flue.db` (sudah tidak ada) dan **tidak** memuat `data/agents/`
- [ ] Paket `.abk` terkirim ke nomor dev (butuh `BACKUP_PASSPHRASE`)

### 7.2 Google Sheets
- [ ] `sinkron_sheets` -> `ok: true`
- [ ] `status_sheets` -> tampil, termasuk tab `Daftar`
- [ ] Buka spreadsheet -> data buku terisi

---

## 8. Deploy lewat git (fitur baru 2026-12-18)

Butuh zip 2026-12-19 terpasang lebih dulu (itu yang memuat penarik kode).

- [ ] Buat `data/ctl/update.json` isi `{}` lewat File Manager
- [ ] Restart
- [ ] Console memuat `[update] sudah versi terbaru (...)` atau `[update] kode diperbarui: ...`
- [ ] `data/ctl/update.json` **hilang**, diganti `update.diproses-<angka>.json`
- [ ] `data/ctl/update-hasil.json` ada dan isinya masuk akal
- [ ] **Yang paling penting:** setelah restart, chat masih jalan dan data masih ada

**Kalau muncul `[update] GAGAL (git_tidak_ada)`:** image panel tidak punya git. Pakai zip
manual seperti biasa; tidak ada yang rusak.

---

## 9. Yang TIDAK perlu diuji (sengaja tidak berubah)

- Skema database (`VERSI_SKEMA_APLIKASI` tetap), format `_data#N` Sheets, format `.abk`
- Isi `.env` — **tidak ada env baru**
- Logika 91 tool: yang berubah hanya bentuk hasil (teks JSON) dan pembungkus galat

---

## Kalau ada yang gagal

Kirim tiga hal ini, jangan console mentah:

1. Berkas `logs/galat-YYYY-MM-DD.log` dari File Manager (nilai rahasia sudah disamarkan `***`)
2. Langkah nomor berapa yang gagal
3. Apa yang Anda lihat vs apa yang Anda harapkan

Untuk deploy: `data/ctl/update-hasil.json`.

# Sesi D — Dashboard keuangan sebagai gambar (2026-12-05)

Ringkas: setelah user mencatat transaksi yang **berhasil**, sistem mengirim **satu gambar PNG**
ringkasan keuangan. Tidak spam: satu gambar per satu pesan user, dan tidak ada gambar kalau
pencatatannya gagal. User bisa mematikan gambar lewat tool `dashboard`.

---

## 1. Yang dibangun

### 1.1 Penggambar — `src/buku/ekspor/dashboard.ts` (baru)

- SVG disusun manual lalu dirasterkan dengan `sharp`. **Tidak ada dependency baru**, tidak ada
  puppeteer/canvas.
- Lebar tetap **1080 px**, font `'DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif'`,
  pola yang sama dengan `src/buku/ekspor/png.ts`.
- Isi:
  - 4 kartu: Kas & bank sekarang, uang masuk hari ini, uang keluar hari ini, laba bulan ini.
  - Bar 7 hari terakhir: masuk (hijau) vs keluar (merah) per hari. Hari kosong ditulis
    "tidak ada transaksi" (dulu deretan `Rp0` yang membingungkan).
  - Donut 5 beban terbesar bulan ini + legenda dengan nilai.
  - Footer: nama usaha, tanggal WIB, dan keterangan bahwa angkanya dari catatan yang sama
    dengan chat.
- **Semua angka berasal dari `saldoKas`, `rekapHarian`, `labaRugi`** — fungsi laporan yang sama
  dengan balasan chat. Modul gambar tidak menghitung ulang apa pun.

### 1.2 Pengaturan + pengiriman — `src/buku/dashboard.ts` (baru)

| Fungsi | Tugas |
|---|---|
| `dashboardAktif(usahaId)` | Baca pilihan user (default **nyala**) |
| `setDashboardAktif(...)` | Simpan pilihan + catat audit |
| `tandaiDashboard(usahaId, jid)` | Dipanggil tool pencatatan **hanya setelah data tersimpan** |
| `kirimDashboardSekali(...)` | Dipanggil **sekali** di akhir balasan |

Pengiriman memakai jalur berkas keluar yang sudah ada: `tulisEkspor` (path
`data/ekspor/<usaha_id>/`) + `antreBerkas` (`jenis: 'gambar'`, `image/png`). Batas 5 MB gambar
di `berkas.ts` tetap berlaku — berkas nyata 70-95 KB, jadi aman.

### 1.3 Pemicu — `src/agents/agent.ts`

`useAgentFinish` dipasang hanya untuk nomor yang punya akses keuangan. Isinya satu panggilan
`kirimDashboardSekali`. Tool pencatatan yang berhasil memanggil `tandaiDashboard`:
`catat_transaksi`, `catat_penjualan`, `catat_faktur`, `catat_pelunasan`, `koreksi_transaksi`.
Catatan: penanda **tidak** ditulis untuk baris `sudah_ada` (kunci unik sama), karena tidak ada
data baru.

### 1.4 Kontrol — `src/tools/dashboard.ts` (baru)

Tool `dashboard` dengan parameter `kirim: true|false`. Default nyala. Pilihan disimpan di tabel
`pengaturan` kunci `dashboard_kirim`. Saat dimatikan, `tandaiDashboard` langsung berhenti, jadi
mode mati **benar-benar** tidak menghasilkan gambar.

### 1.5 Instruksi — `src/agents/instruksi-buku.ts`

Blok baru "Tentang gambar ringkasan otomatis": sebut gambar sedang menyusul, **jangan** bilang
"sudah diterima", **jangan** memakai kata antrean/outbox, jangan menyebut gambar kalau
pencatatan gagal, satu gambar per pesan, dan patuhi pilihan `dashboard`.

---

## 2. Anti-spam: bagaimana tepatnya

Penanda `dashboard_pending` di tabel `pengaturan`, isinya `<epoch ms>|<jid>`.

1. Setiap tool pencatatan yang **berhasil menulis** memanggil `tandaiDashboard`. Lima transaksi
   dalam satu pesan menulis penanda lima kali — tapi isinya tetap satu baris.
2. Di akhir balasan, `useAgentFinish` memanggil `kirimDashboardSekali` **sekali**. Penanda
   dibaca, diperiksa, **dihapus lebih dulu**, lalu gambar dibuat dan dimasukkan ke antrean.
3. Balasan berikutnya di pesan yang sama (kalau hook terpanggil lagi) menemukan penanda sudah
   kosong -> tidak mengirim.

Pengaman tambahan:
- **Penanda kedaluwarsa 5 menit.** Sisa balasan yang sempat gagal tidak menempel ke pesan lain
  berjam-jam kemudian.
- **Penanda menyimpan JID.** Satu usaha bisa punya beberapa pengguna (pemilik + admin). Tanpa
  JID, balasan admin yang selesai belakangan bisa memakai penanda milik pemilik dan mengirim
  gambar ke orang yang salah.
- **Transaksi gagal tidak menandai apa pun**, jadi tidak ada gambar (diuji langsung).

---

## 3. Bukti uji

### 3.1 `test/uji-dashboard.mjs` — 77 cek, semua lulus

| Yang dibuktikan | Hasil |
|---|---|
| PNG valid, tanda tangan PNG, terbuka di Pillow, **lebar 1080 px**, mode RGBA | LULUS |
| Angka dashboard = `saldoKas`, `rekapHarian`, `labaRugi` pada data yang sama | LULUS (kas, masuk, keluar, laba, batang hari terakhir, daftar beban) |
| 7 batang hari, hari ini di posisi terakhir | LULUS |
| Kategori beban urut menurun, maksimal 5, cocok dengan `labaRugi` | LULUS |
| SVG: 4 kartu, judul bar, judul donut, footer, path donut, batang bar, escape nama usaha | LULUS |
| Prompt gagal (`kategori_tidak_dikenal`) -> tidak ada penanda, tidak ada gambar | LULUS |
| 5 pencatatan lewat tool sungguhan -> **tepat satu** gambar; panggilan kedua diam | LULUS |
| Penanda milik JID lain tidak dipakai dan tidak dihapus | LULUS |
| Penanda kedaluwarsa dibuang | LULUS |
| Mode mati: pencatatan tetap jalan, **tidak ada** penanda, **tidak ada** gambar, antrean tidak bertambah | LULUS |
| Nyalakan lagi: gambar terkirim lagi | LULUS |
| Nomor asing ditolak `belum_terdaftar`; pilihan pemilik tidak berubah | LULUS |

### 3.2 Seluruh uji

`test/jalankan-semua-uji.cmd` (15 berkas): **1173 cek lolos, 0 gagal, 6 dilewati**.
Baseline sebelum sesi ini **1096 lolos + 6 dilewati**, jadi naik **+77 cek**.
6 yang dilewati adalah validasi format Python di mesin tanpa `openpyxl`/`Pillow` (sudah ada
sebelum sesi ini); di mesin ini `DSH_PYTHON` menunjuk Python ber-Pillow sehingga validasi PNG
dashboard benar-benar jalan.

### 3.3 `npx vite build` — sukses

`dist/server.mjs`, `dist/app.mjs`, `dist/providers-*.mjs` terbentuk; tidak ada galat tipe.

### 3.4 Model sungguhan — `test/uji-model-nyata-dashboard.mjs` (dijalankan **sekali**)

| Langkah | Hasil |
|---|---|
| Setup buku lewat model | LULUS (buku Toko Kilat, saldo awal Rp8.000.000) |
| Pesan berisi **dua** transaksi (jual 450.000 + bensin 60.000) | LULUS: 3 jurnal, **tepat 1** gambar di antrean |
| Berkas gambar PNG ada di disk, tanda tangan benar | LULUS (73.747 byte) |
| Model menanggapi "jangan kirim gambar terus" | LULUS: pengaturan `dashboard_kirim = '0'`, balasan menyebut gambar dimatikan |
| Pencatatan berikutnya saat mode mati | LULUS: jurnal bertambah, **tidak ada** gambar baru |

Catatan jujur: uji ini berjalan dengan `WA_ENABLED=false`, jadi gambar masuk **antrean** dan
berkasnya benar-benar dibuat, tetapi **tidak dikirim ke WhatsApp**. Pengiriman nyata lewat
WhatsApp dan panel **belum terbukti**.

---

## 4. Risiko yang diakui (tidak disembunyikan)

1. **Font bisa tidak ada di image panel.** Kalau `ghcr.io/parkervcp/yolks:nodejs_26` tidak
   memuat DejaVu/Liberation/Arial, teks di SVG akan jadi kotak. Ini sama dengan risiko PNG
   laporan yang sudah ada. Jalan keluar: user mematikan gambar lewat tool `dashboard`
   (`kirim: false`); angka tetap dikirim sebagai teks. Kalau ini terjadi di panel, catat
   temuannya dan **jangan** menganggap dashboard rusak total.
2. **Beban render `sharp` per pencatatan.** Setiap pencatatan sukses memicu satu render 1080 px.
   Di mesin ini terukur **0,16–0,35 detik** (render pertama paling lambat) dan 70–95 KB per
   gambar. Pada VPS kecil ini menambah beban CPU sesaat setelah balasan; kalau terasa berat,
   matikan lewat `dashboard`.
3. **Gambar diskalakan WhatsApp.** WhatsApp mengecilkan gambar besar; teks detail (legenda donut)
   masih terbaca pada 1080 px, tetapi di layar kecil bisa perlu dibuka penuh.

---

## 5. File yang disentuh

| Berkas | Perubahan |
|---|---|
| `src/buku/ekspor/dashboard.ts` | **baru** — SVG + `sharp`, 1080 px |
| `src/buku/dashboard.ts` | **baru** — pengaturan, penanda, pengiriman |
| `src/tools/dashboard.ts` | **baru** — tool `dashboard` |
| `src/tools/buku.ts` | panggil `tandaiDashboard` setelah pencatatan berhasil (5 tool) |
| `src/agents/agent.ts` | pasang tool `dashboard` + `useAgentFinish` pengiriman |
| `src/agents/instruksi-buku.ts` | blok aturan gambar ringkasan + daftar tool |
| `test/uji-dashboard.mjs` | **baru** — 77 cek |
| `test/uji-model-nyata-dashboard.mjs` | **baru** — uji model sungguhan (tidak masuk `jalankan-semua-uji.cmd`) |
| `test/jalankan-semua-uji.cmd` | tambah `uji-dashboard.mjs` |

Skema database **tidak berubah** (`user_version = 4`). Tidak ada dependency baru.

# 2026-12-11 (ketiga) — Kategori pertanian/peternakan dikenali (fleksibel untuk klien lain)

Pertanyaan user: "untuk klien pembukuan pertanian (juga fleksibel buat klien lain) itu ga bakal
seribet pembukuan perusahaan istilahnya dan lainnya?"

## Jawaban singkat

**Tidak ribet, dan sengaja tanpa daftar kategori per jenis usaha.** Semua usaha memakai satu
daftar kategori bawaan yang sama (23 kategori, akun standar). Bedanya hanya kata yang dikenali:
"pupuk", "bibit", "pakan", "panen" sekarang masuk ke kategori yang sudah ada, bukan membuat
kategori baru.

Prinsipnya: **petani tidak perlu tahu istilah akuntansi.** Dia cukup bilang "beli pupuk 200rb" atau
"jual panen 3jt", bot yang memetakan ke Persediaan/Pendapatan. User tidak pernah melihat "debit",
"kredit", "jurnal", atau nomor akun.

## Masalah yang ditemukan sebelum diubah

Saya jalankan pengecekan nyata (`cariKategori` pada buku uji baru), bukan menebak. Hasilnya:

| Kalimat user | Sebelum | Sesudah |
|---|---|---|
| beli pupuk | **tidak dikenali** | Pembelian (1301) |
| pupuk urea | **tidak dikenali** | Pembelian (1301) |
| beli bibit | **tidak dikenali** | Pembelian (1301) |
| pakan ternak | **tidak dikenali** | Pembelian (1301) |
| beli pestisida | **tidak dikenali** | Pembelian (1301) |
| beli ayam | **tidak dikenali** | Pembelian (1301) |
| jual panen | Penjualan | Penjualan |
| panen padi | **tidak dikenali** | Penjualan (4101) |
| jual gabah | Penjualan | Penjualan |
| beli solar | Transport | Transport (tetap) |
| upah buruh tani | Gaji | Gaji (tetap) |

Jadi untuk klien pertanian, bot **akan bolak-balik bertanya** ("kategori apa?") untuk pembelian
saprodi — persis yang dikeluhkan soal "ribet".

## Yang diubah

| Berkas | Perubahan |
|---|---|
| `src/buku/akun.ts` | Alias kategori **Penjualan** bertambah: `panen`, `hasil panen`, `gabah`, `hasil kebun`, `setoran penjualan`. Alias **Pembelian** bertambah: `pupuk`, `bibit`, `benih`, `pakan`, `pakan ternak`, `pestisida`, `obat hama`, `obat ternak`, `saprodi`, `anakan`, `ayam`, `sapi`, `kambing`, `ikan`, `lele`, `nila`, `bibit ayam`, `bibit ikan`. **Tidak ada kategori baru** (tetap 23). |
| `src/buku/akun.ts` (`barisKategori`) | Alias bawaan untuk nama kategori yang sama **digabung saat dibaca**. Ini yang membuat buku yang sudah terlanjur dibuat tetap mengenali kata baru **tanpa migrasi skema**, dan alias tambahan pemilik tidak hilang. |
| `test/uji-kategori-usaha.mjs` **(baru)** | 40 cek: 19 kata pertanian/peternakan masuk kategori benar, akun benar (1301/4101), kata usaha lain tidak berubah arti, kata asing tetap ditolak (tidak ditebak), buku lama tanpa alias tersimpan tetap mengenali kata baru, alias pemilik tidak hilang, jumlah kategori tetap 23, `seedCoa` idempoten. |
| `test/jalankan-semua-uji.cmd` | Menambah `uji-kategori-usaha.mjs`. |

### Kenapa tidak dibuat kategori per jenis usaha

Kategori terpisah per jenis usaha ("Pupuk", "Pakan", "Panen") akan membuat daftar makin panjang,
laporan makin bercabang, dan pemilik tetap harus memilih. Pendekatan alias membuat **satu buku
standar** yang mengerti bahasa petani, pedagang, dan jasa sekaligus. Petani tetap mendapat
Persediaan (barang yang dibeli untuk dijual/dipakai) dan Pendapatan (hasil panen) yang benar.

## Bukti

- `node test/uji-kategori-usaha.mjs` → **40 cek lulus, 0 gagal**.
- Suite penuh → **2393 LULUS / 0 GAGAL / 7 DILEWATI** (baseline sesi ini 2353; +40).
- `npx vite build` sukses.
- Boot nyata dengan `BUKU_ENABLED=true`: `/healthz` → **200 ok**.
- Skema DB tidak berubah, jumlah kategori tetap 23, tidak ada dependency baru.

## Yang belum

- **Belum diuji di panel** dan belum dicoba lewat chat WhatsApp sungguhan dengan model asli.
- Kalau nanti ada klien dengan istilah daerah yang sangat khusus (misal "gaduh", "maro"),
  penambahannya cukup satu baris alias; tidak perlu ubah skema.
- Laporan tetap memakai akun standar, jadi untuk usaha pertanian murni angka "Persediaan" akan
  berisi saprodi. Itu benar secara akuntansi sederhana; kalau kelak perlu pemisahan pupuk vs bibit
  di laporan, itu perubahan kategori terpisah yang harus diminta lebih dulu.
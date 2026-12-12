# 2026-12-11 — Feel pencatatan: modal jangan ditebak, urutan dicatat, format chat WhatsApp

Sesi ini menjawab keluhan user dari tangkapan layar WhatsApp:

> "aku mintanya 50rb pengeluaran dan kenapa ada 50rb lagi di pesan terakhir ini? jadi ada 2
> 50rb di 1 pesan" — dan "harusnya disetiap pesan kurang ekspresi modelnya kayak emoji",
> "kalau pesan panjang itu susah buat liat poin pentingnya, saranku tambahin perintah buat kasih
> tau format chat whatsapp, bold pakai *text*".

## Diagnosis

Screenshot yang dikirim memperlihatkan tiga masalah berbeda. Yang penting: **angka di buku tidak
salah**, jadi ini bukan bug data.

1. **Modal ditebak dari transaksi lain tanpa diberi tahu.** User cuma menulis "jual mie ayam 130
   hari ini". Model memakai Rp50.000 dari pembelian ayam sebelumnya sebagai HPP, lalu menyebutnya
   di balasan tanpa menjelaskan sumbernya. Dari sisi user, Rp50.000 muncul dua kali di satu pesan
   seolah uang keluar dua kali.
2. **Urutan pencatatan terbalik.** Penjualan dicatat lebih dulu daripada pembelian, sehingga
   `catat_penjualan` mengembalikan peringatan "saldo Persediaan minus". Alarmnya benar secara
   teknis, tapi menakutkan padahal penyebabnya hanya urutan. Ditambah kalimat "Ada peringatan dari
   sistem" yang terdengar seperti kerusakan.
3. **Gaya balasan datar.** Aturan format (`*tebal satu bintang*`, larangan `**dua bintang**`, maks
   5 poin, satu emoji per paragraf) sebenarnya **sudah ada**, tetapi hanya di dalam blok pembukuan
   dan bunyinya "boleh", bukan "pakai". Percakapan umum (tanpa pembukuan) tidak punya aturan
   format sama sekali.

Satu hal yang **tidak** terbukti dan tidak diklaim: paragraf kembar ("Maksudnya Rp130.000 ya?"
dua kali) di screenshot. Bisa dari model mengulang, bisa dari jalur kirim menggabung dua balasan.
Tidak ada log yang dikirim, jadi **belum dipastikan**.

## Yang diubah

| Berkas | Perubahan |
|---|---|
| `src/agents/format-wa.ts` **(baru)** | Satu sumber aturan bentuk balasan WhatsApp: tebal satu bintang, larangan dua bintang/pagar/tabel, maks 5 poin, satu ide per baris, nominal disebut sekali, pola ringkas (ringkasan → angka kunci → penjelasan → tawaran). |
| `src/agents/instruksi-buku.ts` | `ATURAN_BALASAN` sekarang menyusun ulang dari `ATURAN_FORMAT_WA` + aturan khusus pembukuan, jadi tidak ada dua versi aturan yang bisa berbeda. `ATURAN_UMUM` bertambah dua blok: **JANGAN MENEBAK MODAL DARI TRANSAKSI LAIN** dan **URUTAN PENCATATAN**. |
| `src/agents/agent.ts` | `ATURAN_FORMAT_WA` ditempel ke instruksi percakapan **user** yang tidak memakai blok pembukuan lengkap. Percakapan pembukuan tidak dihias dua kali (hemat token). |
| `test/uji-saldo-minus.mjs` | +7 cek: format dipakai blok pembukuan, larangan dua bintang, "satu ide per baris", batas 5 poin, aturan modal wajib menyebut sumber, urutan pembelian dulu, peringatan stok tidak menyebut kata "sistem". |
| `test/uji-sesuaikan-saldo.mjs` | Perbaikan uji rapuh tanggal, lihat bagian bawah. |

### Isi aturan baru (ringkas)

- Modal (HPP) hanya boleh diisi kalau user menyebutkannya **di pesan itu** atau sudah membenarkan
  usulan bot. Bot boleh mengusulkan angka dari pembelian sebelumnya, tapi wajib menyebut sumbernya
  dan menunggu jawaban: "Modal ayamnya saya pakai Rp50.000 dari pembelian tadi, ya?" Kalau tidak
  dibenarkan, penjualan dicatat dengan `hpp: 0` dan modal ditanyakan sekali.
- Kalau angka modal memang dari transaksi lain, balasan wajib menyebut itu, plus satu baris
  penjelas bahwa Rp50.000 kedua bukan uang keluar lagi.
- Beberapa transaksi dalam satu pesan dicatat **sesuai urutan** user menyebutnya. "beli ayam" dulu,
  baru "jual", supaya stok sudah ada dan peringatan minus tidak muncul.
- Peringatan stok tidak memakai emoji dan tidak dibuka dengan kata "sistem".

## Bukti

- `npx vite build` sukses.
- Suite penuh: **2333 LULUS / 0 GAGAL / 7 DILEWATI** (baseline 2326; +7 cek baru di
  `uji-saldo-minus.mjs`, dan `uji-sesuaikan-saldo.mjs` naik 29→34 cek karena 5 cek yang dulu gagal
  kini terbukti). 7 yang dilewati semuanya uji Python/Pillow/openpyxl yang memang tidak ada di
  mesin ini.
- Boot nyata `node boot.mjs` dengan `BUKU_ENABLED=true`, `WA_ENABLED=false`:
  `/healthz` → **200 ok**, log `[fitur] ... BUKU=nyala`, `[flue] Server listening`.
- Skema DB **tidak berubah**. Tidak ada dependency baru. Tidak ada perubahan pada tool atau angka
  yang dihitung.

## Uji rapuh tanggal yang ikut diperbaiki

`test/uji-sesuaikan-saldo.mjs` gagal 5 cek **sebelum** perubahan sesi ini (dibuktikan dengan
`git stash` + jalankan ulang: tetap 5 gagal). Penyebabnya: bulan sumber diambil dari
`hari(-10).slice(0,7)`, jadi pada tanggal 1–10 bulan itu sama dengan bulan berjalan; `tutup_buku`
lalu menutup bulan berjalan dan semua cek sesudahnya ikut meleset. Diganti `hariBulan(-40)`.
Sesudah perbaikan: 34 cek lulus / 0 gagal.

## Yang belum

- **Belum diuji di panel.** Semua bukti di atas lokal (`sandbox/`).
- **Paragraf kembar di screenshot belum dijelaskan.** Butuh log contoh dari panel atau reproduksi
  manual; jangan mengklaim sudah beres.
- Perubahan ini hanya mengubah teks instruksi. Kalau model tetap memakai modal tanpa bertanya,
  penyebabnya ada di kepatuhan model terhadap instruksi, bukan di kode; langkah berikutnya adalah
  menambah pagar di tool (`catat_penjualan` menolak HPP yang tidak disebut di pesan yang sama
  tidak mungkin, karena tool tidak melihat pesan user) atau memeriksa ulang dengan uji model
  sungguhan.
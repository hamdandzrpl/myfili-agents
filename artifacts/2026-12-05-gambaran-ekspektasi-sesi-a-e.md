# Gambaran ekspektasi Sesi A–E (chat WhatsApp + backend)

Disusun 2026-12-05 setelah Sesi A–E selesai lokal. Isinya **ekspektasi**, bukan hasil uji
lapangan: angka waktu/token di bawah adalah perkiraan kasar dari perilaku yang sudah terbukti
lokal, bukan janji. Bagian "batas" di akhir menyebut apa yang belum dibuktikan.

Acuan bukti: `artifacts/2026-12-04-sesi-a-balasan.md`, `...-sesi-b-setup-satu-langkah.md`,
`...-sesi-c-faktur.md`, `artifacts/2026-12-05-sesi-d-dashboard.md`,
`artifacts/2026-12-05-sesi-e-multibuku.md`. Skema `user_version = 5`.

---

## 1. Peta singkat: apa yang berubah dari sisi user

| Dulu | Sekarang |
|---|---|
| Tiga langkah untuk mulai (atur usaha → saldo awal → catat) | Satu pesan: nama buku + uang di kas → langsung bisa mencatat |
| Ditanya PKP / NPWP / dagang-jasa | Tidak pernah ditanya; diisi bawaan |
| Satu nomor = satu buku | Satu nomor boleh punya beberapa buku, terpisah |
| Invoice kredit dijawab "belum bisa dibukukan" | Dicatat sebagai utang/piutang, kas tidak bergerak |
| Balasan pendek, `**tebal**` tampil sebagai bintang mentah | `*tebal*`, berstruktur: inti → rincian → tawaran |
| Harus minta rekap sendiri | Satu gambar dashboard otomatis setelah mencatat (bisa dimatikan) |

---

## 2. Skenario chat WhatsApp (sudut pandang user)

### 2.1 Pertama kali: bikin buku (Sesi B)

```
User  : bikin buku dong, namanya Pertanian
Bot   : Buku *Pertanian* siap dipakai. Berapa uang di kas/bank sekarang?

User  : 3.875.000
Bot   : Siap. Buku *Pertanian* tercatat dengan saldo awal *Rp3.875.000*.
        Sekarang kamu bisa langsung bilang misalnya "beli pupuk 150rb".
        Mau saya catat satu transaksi dulu?
```

Yang **tidak** muncul lagi: "jenis usahanya dagang, jasa, atau campuran?", "sudah PKP?", "NPWP?".

Backend:

1. `atur_usaha` dipanggil dengan `nama` saja (belum ada `saldo_awal`) → tabel `usaha` + seed
   37 akun + 23 kategori + baris `pengguna` peran `pemilik` + audit `usaha:buat`.
2. User menyebut nominal → `atur_usaha` dipanggil lagi dengan `saldo_awal: 3875000`.
   Tapi karena buku sudah ada, jalur yang dipakai `saldo_awal` (tool) / `saldoAwal()`:
   jurnal `S-2026-000001` debit Kas 1101 / kredit Modal 3101, balance.
3. Instruksi melarang menyebut jargon; `ATURAN_BALASAN` menahan balasan jadi 2–3 baris.

Perkiraan: 2 turn model, ±3–6 detik per balasan, ±1.500–2.500 token per turn.

### 2.2 Buku kedua: pribadi + usaha (Sesi E)

```
User  : aku mau buku terpisah buat pribadi
Bot   : Buku sekarang ada 1: *Pertanian* (usaha). Mau saya buatkan buku pribadi
        terpisah? Sebut namanya dan uang di kas pribadi sekarang.

User  : Pribadi, 500rb
Bot   : Buku *Pribadi* dibuat dan langsung aktif.
        Kas *Pribadi*: Rp500.000. Buku *Pertanian* tidak berubah.
        Semua catatan berikutnya masuk ke *Pribadi* sampai kamu pindah lagi.

User  : balik ke pertanian
Bot   : Oke, sekarang aktif *Pertanian* (kas Rp3.875.000).
```

Backend:

1. `atur_usaha` dengan `baru: true`, `tipe_buku: 'pribadi'`, `saldo_awal: 500000` → baris
   `usaha` baru + seed + `pengguna` + `buku_aktif(jid, usaha_id_baru)`.
2. `pilih_buku` → tulis `buku_aktif`. Semua tool berikutnya membaca `usaha_id` dari situ lewat
   `peranBuku()`; tidak ada tool yang perlu diubah.
3. Isolasi: `jurnal`, `akun`, `karyawan`, `faktur`, `pengaturan` semuanya berkunci `usaha_id`.

Perkiraan: 1 buku tambah ±0,3 detik (seed 37 akun + 23 kategori dalam satu transaksi).

### 2.3 Mencatat pengeluaran biasa + dashboard (Sesi A + D)

```
User  : beli pupuk 150rb
Bot   : Tercatat T-2026-000004: keluar *Rp150.000* lewat Kas untuk Pembelian.
        Saldo kas sekarang *Rp3.725.000*.
        Ringkasan keuangannya saya kirim bersama balasan ini.
        Mau saya kirim rekap hari ini juga?

[GAMBAR 1080x... : Ringkasan Keuangan — Pertanian]
 Kas & bank sekarang   Rp3.725.000
 Uang masuk hari ini   Rp0
 Uang keluar hari ini  Rp150.000
 Laba bulan ini        -Rp150.000
 [bar 7 hari terakhir]  [donut 5 pengeluaran terbesar]
 footer: Pertanian · 5 Desember 2026 · WIB
```

Backend:

1. Model memanggil `catat_transaksi` (`jenis: keluar`, `jumlah: 150000`,
   `kategori: 'Pembelian'`). Tool: resolusi kategori → cek duplikat → cek `saldo_minus` →
   `postingJurnal` (Kas kredit / Persediaan 1301 debit) → audit.
2. Karena `ok: true` dan bukan `sudah_ada`, tool memanggil `tandaiDashboard(usahaId, jid)` →
   satu baris `pengaturan` kunci `dashboard_pending` isi `<epoch>|<jid>`.
3. Balasan model selesai → `useAgentFinish` → `kirimDashboardSekali`:
   penanda dibaca, **dihapus lebih dulu**, `dataDashboard()` memanggil `saldoKas`, `rekapHarian`,
   `labaRugi` → `svgDashboard` → `sharp` PNG 1080 px (perkiraan 70–95 KB) →
   `tulisEkspor` ke `data/ekspor/<usaha_id>/dashboard-2026-12-05-...png` → `antreBerkas`
   (`jenis: 'gambar'`, `image/png`) → channel mengirim saat socket siap.

Perkiraan: render 0,16–0,35 detik; tambahan ±200–400 token prompt (blok dashboard); user
menerima 1 teks + 1 gambar.

Anti-spam yang berlaku: 5 transaksi dalam satu pesan → tetap **satu** gambar; transaksi gagal →
tidak ada gambar; penanda milik nomor lain tidak dipakai; penanda lebih tua 5 menit dibuang.

### 2.4 Penjualan dengan HPP (Sesi 4, tetap berlaku)

```
User  : jual gula 2.750.000, modalnya 2.100.000
Bot   : Tercatat T-2026-000005: omzet *Rp2.750.000*, HPP *Rp2.100.000*,
        laba kotor *Rp650.000*. Kas sekarang *Rp6.475.000*.
        Persediaan turun jadi *Rp2.900.000*.
        [gambar dashboard]
```

Backend: `catat_penjualan` → satu jurnal empat baris (Kas debit omzet, Penjualan kredit omzet,
HPP debit, Persediaan 1301 kredit) dalam satu transaksi DB, lalu `tandaiDashboard`.

### 2.5 Faktur kredit — kasus invoice Rp12.500.000 (Sesi C)

```
User  : ini invoice CV Sumber Makmur 12,5 juta, tempo 30 hari, belum dibayar
        [foto struk]
Bot   : Saya baca dari struk: *CV Sumber Makmur*, total *Rp12.500.000*,
        4 Desember 2026, kredit 30 hari.
        Saya catat sebagai utang usaha — kas belum berkurang.
        Nomor faktur: *F-2026-000001*, jatuh tempo 3 Januari 2027.
        Mau saya ingatkan saat temponya dekat?

User  : iya ingatkan
Bot   : Pengingat dibuat untuk 2 Januari 2027. ID: *J-xxxx*.
```

Backend:

1. `catat_faktur` (`arah: 'utang'`, `pihak`, `jumlah: 12500000`, `kategori: 'Pembelian'`,
   `tempo: '2027-01-03'`) → `catatFaktur()`: jurnal Persediaan 1301 **debit** /
   Hutang Usaha 2101 **kredit**; **tidak ada baris Kas**. Baris `faktur` status `terbuka`,
   nomor dari `nomorBerikut(..., 'faktur', ..., 'F')`.
2. `tandaiDashboard` tetap dipanggil (faktur = pencatatan baru).
3. Pengingat memakai tool `jadwalkan` yang sudah ada (tabel `tugas`).

Saat dibayar:

```
User  : utang CV Sumber Makmur sudah saya bayar
Bot   : Pelunasan *F-2026-000001* tercatat. Kas keluar *Rp12.500.000*,
        hutang berkurang jadi *Rp0*. Saldo kas sekarang *Rp1.225.000*.
```

Backend: `catat_pelunasan` (`faktur_nomor`) → `lunasiFaktur()`: jurnal Hutang Usaha debit /
Kas kredit + `status = 'lunas'` + `tanggal_lunas`. Pelunasan kedua ditolak `faktur_sudah_lunas`;
kalau kas jadi minus, gerbang `saldo_minus` menahan lebih dulu.

### 2.6 Pertanyaan laporan & ekspor

```
User  : laba bulan ini berapa
Bot   : Laba rugi November 2026
        Pendapatan   Rp10.900.000
        HPP          Rp2.100.000
        Beban        Rp1.625.000
        Laba bersih  Rp7.175.000
        Mau saya kirim sebagai Excel atau PNG?

User  : excel aja
Bot   : Laba Rugi November 2026 sedang dikirim sebagai XLSX (9 KB).
        Nama berkasnya Laba-Rugi_2026-11_Pertanian.xlsx.
```

Backend: `laba_rugi` → field `teks` disampaikan apa adanya; `ekspor_laporan` →
`buatEkspor()` → `renderXlsx` (termasuk chart donut) → `tulisEkspor` → `antreBerkas`.

### 2.7 Mematikan dashboard

```
User  : jangan kirim gambar terus, ganggu
Bot   : Oke, gambar ringkasan saya matikan. Angka tetap saya laporkan sebagai teks.
```

Backend: tool `dashboard` (`kirim: false`) → `pengaturan.dashboard_kirim = '0'` + audit
`dashboard:mati` + penanda dihapus. Setelah itu `tandaiDashboard` langsung `return false`,
jadi tidak ada render dan tidak ada berkas baru.

---

## 3. Alur backend satu pesan (gambaran utuh)

```
WhatsApp masuk
  └─ src/channels/whatsapp.ts
       - unduh gambar / dokumen bila ada
       - simpanArsip(jid, 'masuk', isi)                     [memori.ts]
       - POST /agents/agent/<jid ter-encode>                [server.ts]
            └─ Agent() dijalankan tiap turn                  [agents/agent.ts]
                 ├─ aksesBuku(jid) -> buku_aktif / buku pertama   [buku/akun.ts]
                 ├─ pasang tool sesuai peran + flag BUKU_ENABLED / BUKU_GAJI
                 ├─ useInstruction(blokBuku / blokGaji + ATURAN_BALASAN)
                 ├─ useInstruction("Waktu sekarang: ... WIB")
                 ├─ model memilih tool
                 │    ├─ catat_transaksi  -> postingJurnal -> tandaiDashboard
                 │    ├─ catat_penjualan  -> 4 baris       -> tandaiDashboard
                 │    ├─ catat_faktur     -> jurnal utang/piutang (tanpa kas)
                 │    ├─ catat_pelunasan  -> jurnal kas + status lunas
                 │    ├─ pilih_buku       -> tabel buku_aktif
                 │    └─ ekspor_laporan   -> renderer -> tulisEkspor -> antreBerkas
                 ├─ model menyusun balasan (format WhatsApp, 1 pertanyaan, 1 tawaran)
                 └─ useAgentFinish -> kirimDashboardSekali (maks 1 gambar/pesan)
  └─ channel mengirim teks + berkas dari outbox (retry, batas 5 percobaan)
```

Penyimpanan:

| Berkas | Isi | Bertambah karena sesi ini |
|---|---|---|
| `data/pembukuan.db` | usaha, pengguna, akun, kategori, jurnal, jurnal_baris, audit, periode, faktur, gaji, pengaturan, buku_aktif | tabel `faktur`, kolom `tipe_buku`, tabel `buku_aktif`, baris `dashboard_kirim`/`dashboard_pending` |
| `data/agent.db` | fakta, arsip, outbox (teks + berkas), galat | baris outbox jenis `gambar` |
| `data/flue.db` | percakapan durabel | — |
| `data/ekspor/<usaha_id>/` | XLSX/PDF/PNG/CSV/ZIP + `dashboard-*.png` | satu PNG per pesan yang mencatat |

---

## 4. Perkiraan kasar (semua angka = perkiraan, bukan SLA)

| Hal | Perkiraan |
|---|---|
| Balasan teks satu turn | 2–6 detik (model), +0,2–0,4 detik dashboard |
| Token prompt pembukuan | ±2.500–3.500 (blok peran + aturan balasan + aturan dashboard) |
| Token tambahan multi-buku | ±150–250 hanya kalau nomor punya >1 buku |
| Ukuran dashboard PNG | 70–95 KB, 1080 px lebar |
| Ukuran XLSX laba rugi | 8–15 KB (dengan chart) |
| Waktu `atur_usaha` + saldo awal | ±0,3 detik (seed + 1 jurnal) |
| Waktu `catat_faktur` | ±0,05 detik (1 jurnal, 2 baris) |
| Uji otomatis | 1239 cek, 16 berkas, 6 dilewati (Python format) |
| Berkas build | `dist/server.mjs` ±6,7 kB, provider ±212 kB |

---

## 5. Batas yang masih berlaku (jangan diklaim sudah jalan)

1. **Belum ada yang diuji lewat WhatsApp sungguhan.** Semua bukti dari build produksi lokal,
   SDK, dan model lewat HTTP. Pairing dan pengiriman nyata belum.
2. **Belum di panel Pterodactyl.** Font dashboard/PNG bisa jadi kotak di image server; jalan
   keluarnya matikan dashboard.
3. **Perilaku model sungguhan** untuk aturan gaya (Sesi A) belum diuji — yang terbukti hanya
   bahwa aturannya sampai ke prompt.
4. **Faktur tanpa cicilan.** Satu faktur = satu pelunasan penuh.
5. **Tidak ada laporan gabungan lintas buku.** `daftar_buku` hanya menampilkan saldo kas per buku.
6. **Buku pribadi memakai COA yang sama** dengan usaha (37 akun, 23 kategori).
7. **Rate limit ekspor/dashboard belum ada.** `data/ekspor/` tumbuh satu berkas per pesan yang
   mencatat; belum ada pembersihan otomatis.
8. **Dashboard memakai `sharp` setiap pencatatan.** Di VPS kecil ini beban CPU sesaat; ukur di
   panel sebelum menyalakan untuk banyak user.
# Klien terdaftar tetap hanya dapat chat biasa — identitas "@lid"

Tanggal: 2026-12-13 (keduabelas)
Branch: `batas-expired`
Status: **terbukti lokal**, belum diuji di panel.

## Laporan yang masuk

Nomor klien sudah dimasukkan lewat `tambah_pengguna` (terlihat di layar: peran
`admin` untuk `6282115426229`), tetapi saat klien chat, bot menjawab seperti
percakapan umum: tidak ada tool pembukuan, tidak ada pencatatan transaksi.
Dari sisi klien ini terlihat sama dengan "belum didaftarkan".

## Sebab

Ada dua pintu yang sering tertukar:

| Pintu | Fungsi | Diisi lewat |
|---|---|---|
| `WA_IZIN_1` / `WA_IZIN_2` / `WA_DEV_NUMBER` | boleh **chat** dengan bot | `.env` |
| tabel `pengguna` di `pembukuan.db` | boleh **mencatat transaksi** | tool `tambah_pengguna` |

Tetapi kasus ini **bukan** salah pintu: barisnya memang sudah ada. Sebab
sebenarnya ada di pembacaan identitas pesan.

`src/channels/whatsapp.ts` menyusun identitas dari `key.senderPn`:

```
const pn = pesan.key.senderPn?.trim();
if (!jidBalas.endsWith('@lid') || !pn) return { jid: jidBalas, jidBalas };
```

WhatsApp multi-device kadang mengirim `remoteJid` sebagai `"<angka>@lid"` —
LID, bukan nomor telepon — dan **tidak selalu** menyertakan `senderPn`. Pada
kondisi itu `jid` jatuh ke bentuk `@lid`. Seluruh pencocokan di bawahnya
(`peranBuku`, `aksesBuku`, gerbang tool gaji, `konteksPemilik`) memakai jid
itu, sedangkan tabel `pengguna` menyimpan nomor telepon. Hasilnya: nomor yang
SUDAH terdaftar tetap dianggap asing.

Pemetaan yang dibutuhkan sebenarnya sudah ada: tabel `alamat_kirim` mencatat
pasangan nomor -> alamat balas setiap ada pesan masuk. Hanya saja peta itu
dipakai satu arah (keluar) saja, tidak pernah dibaca balik.

## Perbaikan

1. `src/memori.ts` — fungsi baru `jidDariAlamat(balas)`: kebalikan
   `alamatKirim()`. Dari alamat balas (`@lid`) kembali ke nomor telepon yang
   tersimpan. Plus `daftarAlamatKirim(batas)` untuk tool diagnosa.
2. `src/buku/akun.ts` — `peranBuku()` sekarang:
   `cariPeran(jid) ?? peranBukuLewatAlamat(jid)`.
   Cadangannya **dipasang di `peranBuku`**, bukan hanya di `aksesBuku`, karena
   `konteksKeuangan`/`konteksPemilik`/`konteksKelola` dan tool gaji juga
   memanggil `peranBuku`. Satu titik menutup semua gerbang.
   `cariPeran()` adalah isi lama fungsi itu, dipisah supaya cadangan tidak
   rekursi.
3. `src/channels/whatsapp.ts` — `identitasPesan()`: kalau `remoteJid` berbentuk
   `@lid` **dan** `senderPn` kosong, coba pulihkan nomor lewat `jidDariAlamat`.
   Urutan tetap: `senderPn` lebih dulu, LID tak dikenal tidak ditebak, nomor
   biasa tidak tersentuh.
4. `src/tools/diagnosa-akses.ts` (baru) — dua tool **khusus nomor dev, hanya
   membaca**:
   - `diagnosa_akses(nomor)`: apakah nomor ada di daftar izin chat, apakah
     terdaftar di tabel pengguna, perannya apa, apakah pembukuan menyala, dan
     apakah nomor itu datang sebagai `@lid`. Mengembalikan `temuan` (masalah
     nyata) terpisah dari `catatan` (informasi, bukan masalah), plus daftar
     nomor yang terdaftar di buku yang sama (tersamarkan) supaya salah ketik
     seperti 821 vs 851 langsung kelihatan.
   - `daftar_alamat_kirim(batas)`: pasangan identitas <-> alamat balas.
5. `src/agents/agent.ts` — kedua tool dipasang di blok `if (admin)` dan
   disebut di blok instruksi admin.

## Yang TIDAK dilonggarkan

- Nomor yang benar-benar tidak terdaftar tetap `terdaftar: false`.
- `@lid` yang belum pernah tercatat tidak ditebak; tetap `@lid` seperti dulu.
- `senderPn` tetap dipakai lebih dulu kalau ada.
- Tool diagnosa hanya untuk `WA_DEV_NUMBER` (diperiksa ulang di dalam `run`).
- Tidak ada dependency baru, tidak ada perubahan skema DB.

## Bukti

`test/uji-identitas-lid.mjs` — **31 cek**, tanpa jaringan dan tanpa model:

- usaha + klien `admin` dibuat lewat tool sungguhan (`atur_usaha`,
  `tambah_pengguna`, `daftar_pengguna`);
- sebelum pemetaan: `peranBuku(lid)` kosong, `aksesBuku(lid).terdaftar` false
  (perilaku lama terbukti);
- sesudah `simpanAlamatKirim(nomor, lid)`: `peranBuku(lid)` = `admin`,
  `aksesBuku(lid)` terdaftar + `boleh_keuangan`;
- nomor asing dengan lid tetap ditolak;
- `identitasPesan`: lid tanpa `senderPn` -> nomor, `senderPn` menang,
  lid tak dikenal tidak ditebak, nomor biasa tidak berubah;
- `diagnosa_akses`: nomor terdaftar -> tanpa temuan, nomor asing -> disebut
  belum terdaftar, bukan dev -> `tidak_berhak`, nomor ngawur ->
  `nomor_tidak_valid`, `0821...` dinormalkan.

Suite penuh: **0 gagal** (60 berkas, termasuk berkas uji baru).
`npx vite build` sukses. Boot nyata `PORT=3999` -> `/healthz` **200**.

## Tindakan di panel

1. Upload zip baru (unarchive, timpa). `src/` ikut karena `boot.mjs`
   mengimpornya.
2. Restart.
3. Dari nomor dev kirim: **"diagnosa akses 082115426229"** (pakai nomor klien).
   Hasilnya menyebut langsung apakah masalahnya izin chat, pendaftaran, peran,
   atau bentuk `@lid`.
4. Kalau hasilnya `terdaftar: false` padahal sudah didaftarkan: bandingkan
   daftar `terdaftar_di_buku` dengan nomor asli klien.

Catatan penting: perbaikan ini hanya menolong kalau klien **pernah** menghubungi
bot sebelum pesan yang gagal (supaya pasangan alamatnya tercatat). Untuk nomor
yang sama sekali baru, `senderPn` hampir selalu ada pada pesan pertama.

## Berkas

- `src/memori.ts` — `jidDariAlamat`, `daftarAlamatKirim`
- `src/buku/akun.ts` — `cariPeran`, `peranBukuLewatAlamat`
- `src/channels/whatsapp.ts` — `identitasPesan`
- `src/tools/diagnosa-akses.ts` — baru
- `src/agents/agent.ts` — wiring + instruksi admin
- `test/uji-identitas-lid.mjs` — baru, didaftarkan di `jalankan-semua-uji.cmd`

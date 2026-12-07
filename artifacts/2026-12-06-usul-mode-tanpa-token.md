# 2026-12-06 — Usul: perilaku saat saldo model habis (tanpa melanggar aturan "jangan bikin bot logic")

Ditulis oleh **sesi diskusi**. Tidak ada kode yang diubah. Status: usulan, menunggu keputusan user.

## Masalah yang mau dicegah

Sekarang, kalau endpoint model menolak karena saldo/kuota habis:

1. `src/channels/whatsapp.ts` `prosesPesan()` menangkap galat → `laporGalat()` → `return`.
2. Dev menerima satu pesan `[GALAT]` lewat outbox.
3. **User tidak menerima apa pun.** Pesannya juga tidak disimpan di mana pun.
4. Kalimat user hilang. Kalau itu catatan penjualan, angkanya harus diingat ulang manual.

Jadi risiko sebenarnya bukan "bot berhenti menjawab", tapi **"pesan masuk hilang tanpa jejak"**.

## Aturan yang tidak boleh dilanggar

`AGENTS.md` bagian Larangan: *"Jangan bikin bot logic: parsing command, routing kata kunci, balasan
template, menu bernomor, atau menolak pesan yang tidak cocok pola. Keputusan ada di model, kode
hanya transport."*

Konsekuensi: usulan **tidak boleh** berbentuk "kalau saldo habis, ketik `laporan` / `1` / `menu`".
Itu dua otak yang bisa saling bertentangan, dan user akan bingung ketika otak kedua hilang.

## Empat lapis usulan (urut dari risiko terkecil)

### Lapis 1 — Gagal jujur ke user, bukan diam (kecil, wajib)

Di `prosesPesan()`, blok `catch` sekarang hanya melapor ke dev. Tambahkan **satu** pesan ke user:

> "Layanan otak bot sedang tidak bisa dipakai (saldo/kuota). Pesan Anda sudah disimpan dan akan
> dijawab otomatis begitu layanan pulih."

Ini **pesan galat transport**, bukan balasan template atas pertanyaan. Tidak ada routing, tidak ada
pencocokan kata kunci. Aman terhadap aturan.

Berkas: `src/channels/whatsapp.ts` (satu blok `catch`).

### Lapis 2 — Antrean pesan + coba ulang otomatis (sedang, paling berharga)

Tabel baru `tertunda (id, jid, body, lampiran_json, percobaan, dibuat, terakhir_coba, alasan)`.

- Pesan yang gagal diproses **disimpan utuh** (teks + gambar).
- Job tiap 5 menit mencoba ulang, maksimal mis. 2 jam / 20 percobaan.
- Berhasil → user menerima jawaban asli, bukan jawaban pengganti.
- Habis percobaan → dev diberi kabar berisi isi pesan yang belum terjawab (supaya tidak hilang).

Manfaat: `beli 2 sabun 50rb` yang dikirim saat saldo kosong tetap tercatat, hanya tertunda.
Tidak ada keputusan model yang diambil alih kode; kode hanya **menunda** dan **mengulang**.

Berkas: `src/memori.ts` (tabel), `src/channels/whatsapp.ts` (simpan saat gagal), `src/jadwal.ts`
(job ulang).

### Lapis 3 — Model cadangan (sedang, jawaban terbaik untuk "saldo habis")

Env baru: `CUSTOM_FALLBACK_BASE_URL`, `CUSTOM_FALLBACK_MODEL`, `CUSTOM_FALLBACK_API_KEY`.

- `modelSpec()` di `src/provider.ts` membaca satu flag kesehatan di memori (bukan DB).
- Flag dinyalakan kalau endpoint utama membalas 402 / 429 `insufficient_quota` / 401.
- Selama flag menyala, agent memakai model cadangan. Job pemeriksa tiap 10 menit mencoba model
  utama lagi; berhasil → flag dimatikan.
- `useModel(modelSpec())` dipanggil di badan agent, jadi nilainya dibaca ulang setiap percakapan
  baru — tidak perlu restart.

Ini **masih model**, jadi aturan "keputusan ada di model" tetap utuh. Tidak ada dua otak.

Saran isi cadangan: model murah (bukan gratis tanpa batas) dengan kredit kecil, karena model
cadangan yang juga habis hanya memindahkan masalah.

Berkas: `src/provider.ts` (flag + pilihan), `src/jadwal.ts` (job pemeriksa), `src/log.ts` (kabar
sekali saat berpindah).

### Lapis 4 — Yang sudah jalan tanpa model (nol perubahan, tinggal dijelaskan)

Ini kabar baik dan perlu user tahu. Saat saldo habis, hal-hal berikut **tetap berjalan** karena
tidak memanggil model:

| Fitur | Bukti |
|---|---|
| Backup harian 02:00, paket lengkap mingguan, kirim paket tiap 2 jam | `src/backup/jadwal.ts` |
| Rawat DB / bersihkan outbox | `src/jadwal.ts` |
| **Rekap harian pembukuan 20:00** | `src/buku/jadwal.ts:25` — *"Job di sini tidak memanggil model: isinya angka yang sudah dihitung tool."* |
| Reset + pemulihan + impor folder | `reset-boot.mjs`, `pulihkan-boot.mjs` |
| Ekspor XLSX/PDF/PNG/CSV/ZIP | `src/buku/ekspor/*` (deterministik) |

Artinya: **catatan dan laporan tidak hilang saat saldo habis.** Yang berhenti hanya percakapan.

## Yang sengaja DITOLAK

| Usul | Alasan ditolak |
|---|---|
| Menu darurat bernomor di WhatsApp ("ketik 1 untuk laporan") | Melanggar larangan bot logic. Dua sumber keputusan. |
| Parser kata kunci untuk `catat ...` tanpa model | Sama: logika bisnis pindah ke kode, dan bisa berbeda dari aturan model. |
| Membalas dengan template "maaf sedang gangguan" untuk semua pesan | Menutupi pesan yang seharusnya disimpan; user tidak tahu catatannya hilang. |
| Memakai model gratis publik sebagai cadangan | Kuota tidak bisa diandalkan, dan data pembukuan keluar ke pihak tak jelas. |

## Opsi tambahan yang tidak menyentuh model sama sekali

Halaman baca-saja `GET /darurat` (digerbangi `AGENT_TOKEN`, sama seperti `/dev/reset`):
menampilkan status fitur, saldo kas per buku, 10 jurnal terakhir, dan tautan berkas ekspor terbaru.
Diakses dari browser HP, **tanpa WhatsApp dan tanpa model**. Berguna justru saat saldo kosong.

Berkas: `src/devtools/` (baru satu modul) + satu route di `app.ts`.

## Urutan pengerjaan yang disarankan

| Urutan | Lapis | Kenapa duluan |
|---|---|---|
| 1 | Lapis 2 (antrean pesan) | Satu-satunya yang mencegah **kehilangan data** |
| 2 | Lapis 1 (kabar jujur) | Sangat kecil, langsung menghilangkan "bot diam" |
| 3 | Lapis 3 (model cadangan) | Butuh env baru + keputusan user soal penyedia |
| 4 | Lapis 4 (halaman `/darurat`) | Opsional, untuk kenyamanan |

## Pertanyaan untuk user

1. Pesan yang gagal: **disimpan lalu dijawab belakangan** (Lapis 2), atau cukup diberi tahu
   "gagal, kirim ulang nanti" (Lapis 1 saja)?
2. Model cadangan: mau pakai penyedia yang sama dengan model murah, atau penyedia lain?
3. Perlu halaman `/darurat` di browser, atau cukup WhatsApp?

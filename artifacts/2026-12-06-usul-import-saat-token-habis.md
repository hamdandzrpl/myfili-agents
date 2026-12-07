# 2026-12-06 — Usul: import/pulihkan backup saat token model habis

Ditulis oleh **sesi diskusi**. Tidak ada kode diubah. Status: usulan, menunggu keputusan user.

## Pertanyaan user

"Kalau import kan pakai model, kan? Jadi kalau token habis, gimana cara import-nya?"

## Jawaban faktanya: import TIDAK memakai model

Sudah diperiksa langsung di kode. Pencarian `useModel|modelSpec|createFlueClient|antreKeDev`
pada keempat berkas jalur impor/pemulihan hasilnya **nol**:

| Berkas | Fungsi | Panggil model? |
|---|---|---|
| `src/backup/impor-folder.ts` | memindah `.abk`, memicu `.abk.pulihkan` | **tidak** |
| `src/backup/pulihkan.ts` | `rencanaPulihkan` + `terapkanPulihkan` (fungsi murni, argumen `jid` berupa string biasa) | **tidak** |
| `pulihkan-boot.mjs` | menukar `data/` saat boot | **tidak** |
| `src/backup/paket.ts` | baca/tulis/verifikasi ZIP terenkripsi | **tidak** |

Yang butuh model hanya **tiga tool chat** (`daftar_backup`, `rencana_pulihkan`,
`terapkan_pulihkan`) — bukan karena pemulihannya butuh model, tapi karena **model-lah yang
memanggil tool itu** dari percakapan WhatsApp.

Bukti dari log panel kemarin (15:11:31), pemulihan berjalan penuh tanpa satu pun panggilan model:

```
[impor] paket pengaman lengkap terverifikasi: backup-lengkap-20261206-151130.abk
[impor] pemulihan diminta: backup-ringkas-20261206-141829-3.abk
[impor] staging siap: data/restore/20261206-151131; data ditukar oleh pulihkan-boot
[pulih] selesai; data lama disimpan di data.sebelum-pulih-20261206-151131/
```

**Kesimpulan: dengan token nol, import sudah bisa dilakukan hari ini.** Caranya:

1. File Manager → taruh `.abk` di `/home/container/data/import/`
2. Ganti nama jadi `nama.abk.pulihkan`
3. Restart

## Tapi ada satu kekurangan serius di jalur tanpa model itu

Jalur `.abk.pulihkan` **tidak menampilkan pratinjau**. Data langsung ditukar saat boot.
Itulah persis penyebab kejadian kemarin: paket 12 KB kosong ikut dipulihkan tanpa terlihat.

Kalau jalur tanpa-model ini dijadikan satu-satunya andalan saat token habis, risiko yang sama
akan terulang — dan justru saat Anda paling tidak bisa memeriksa lewat chat.

## Usulan: tiga jalur, semuanya tanpa model

### Jalur A — sudah ada, nol pekerjaan

`data/import/` + akhiran `.abk.pulihkan`. Jalan sekarang juga. Cocok kalau Anda sudah yakin
100% nama paketnya benar.

### Jalur B — `POST /dev/pulihkan` (disarankan)

Meniru pola `/dev/reset` yang **sudah ada** di `src/server.ts` (baris 31-46), termasuk trik
`wajibFrasa: false` untuk jalur HTTP. Dua langkah, keduanya tanpa model:

**Langkah 1 — pratinjau (data belum berubah)**
```
POST /dev/pulihkan/rencana
Authorization: Bearer <AGENT_TOKEN>
Content-Type: application/json

{ "berkas": "backup-ringkas-20261206-140004.abk" }
```
Balasan:
```json
{
  "ok": true,
  "kode": "190096",
  "kedaluwarsa": "2026-12-06T15:30:00.000Z",
  "mode": "ringkas",
  "pratinjau": [
    { "nama": "pembukuan",
      "backup":   { "usaha": 7, "jurnal": 21, "akun": 37 },
      "sekarang": { "usaha": 1, "jurnal": 0,  "akun": 37 } }
  ]
}
```

Di sini Anda bisa melihat **paket berisi 21 jurnal, sedangkan sekarang 0** — persis informasi yang
tidak ada di jalur `.pulihkan`.

**Langkah 2 — terapkan (masih belum menukar data)**
```
POST /dev/pulihkan/terapkan
Authorization: Bearer <AGENT_TOKEN>
x-kode-pulihkan: 190096
```
Balasan: `{ "ok": true, "staging": "data/restore/20261206-151131", "catatan": "restart untuk menerapkan" }`

Lalu **Restart** di panel. Penukaran terjadi saat boot lewat `pulihkan-boot.mjs` yang sudah teruji.

Implementasi kecil: `src/server.ts` +-60 baris, memanggil `rencanaPulihkan()` dan
`terapkanPulihkan()` yang sudah ada dengan `jid` tetap (mis. `'http-dev'`), persis seperti
`impor-folder.ts` memakai `JID_IMPOR = 'impor-folder'`. **Tidak ada model, tidak ada tool baru.**

Bisa diuji dari HP dengan browser biasa? Tidak — ini POST. Tapi cukup dengan satu perintah
`curl`, atau tombol di halaman `/darurat`. Kalau Anda mau tanpa curl, saya bisa buat halaman HTML
sederhana dengan dua tombol.

### Jalur C — `.abk.pulihkan` dua tahap (tanpa HTTP sama sekali)

Ubah perilaku `.abk.pulihkan` supaya **tidak langsung menukar data**:

1. Boot: paket diperiksa, staging disiapkan, pratinjau jumlah baris **dicetak ke log panel**.
2. Data **belum** ditukar. Ditulis `data/restore/menunggu-persetujuan.json`.
3. Kalau Anda setuju, buat berkas kosong `data/import/setuju.txt` lalu restart.
4. Boot berikutnya baru menukar.

Semuanya lewat File Manager, tanpa chat, tanpa model, tanpa curl. Kelemahannya: menambah satu
langkah manual dan satu berkas penanda baru.

## Perbandingan

| | A: `.abk.pulihkan` sekarang | B: `POST /dev/pulihkan` | C: `.pulihkan` dua tahap |
|---|---|---|---|
| Butuh model | tidak | tidak | tidak |
| Ada pratinjau jumlah baris | **tidak** | **ya** | ya (di log) |
| Butuh curl/terminal | tidak | ya | tidak |
| Butuh restart | ya | ya | ya (dua kali) |
| Risiko pulihkan paket kosong | **tinggi** | rendah | rendah |
| Perubahan kode | 0 | +-60 baris di `server.ts` | sedang, sentuh boot |

## Yang perlu diputuskan

1. **`AGENT_TOKEN` sekarang kosong** di `.env.example` (baris 55). Tanpa itu, Jalur B mati total
   (sengaja — sama seperti `/dev/reset`). Perlu diisi dulu.
2. Pilih **B** (curl), **B + halaman tombol**, atau **C** (File Manager saja)?
3. Perlukah Jalur B juga menolak paket yang berisi 0 baris? (Ini butir C dari Sesi 8; sebaiknya
   digabung supaya satu kali kerja.)

## Catatan penting

Jalur B dan C **tidak menggantikan** jalur chat. Saat token hidup, `rencana_pulihkan` lewat
WhatsApp tetap lebih nyaman. Yang ditambahkan hanyalah **jalan darurat** untuk saat model mati.
Tidak ada dua otak yang bisa bertentangan, karena keduanya memanggil fungsi yang sama persis
(`rencanaPulihkan` → `terapkanPulihkan` → `pulihkan-boot`).

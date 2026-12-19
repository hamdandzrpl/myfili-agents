# 2026-12-19 — Gambar besar dikecilkan, bukan dibuang (Flue 3)

## Masalah

Flue 3 membatasi data gambar per pesan **4.718.592 karakter base64**
(`MAX_IMAGE_DATA_LENGTH`, dari `DEFAULT_IMAGE_LIMITS.maxBytes` = 4,5 MiB di
`@earendil-works/pi-durable`). Di Flue 2 batasnya 14 MiB.

Kode lama menyaring gambar lebih dulu:

```ts
if (base64.length > BATAS_GAMBAR_BASE64) {
    console.warn('[wa] gambar dilewati: melebihi batas ukuran lampiran');
    return undefined;   // <-- gambar hilang, user tidak diberi tahu
}
```

Akibatnya **foto kamera HP biasa (4-8 MB) tidak pernah sampai ke model**, dan user tidak menerima
penjelasan apa pun. Di Flue 2 ini hampir tidak pernah terjadi.

## Perbaikan

Modul baru `src/channels/gambar.ts` (`siapkanGambar()`), dipakai `src/channels/whatsapp.ts`.

Aturan yang dipatuhi — **diperiksa dari kode runtime, bukan tebakan**:

| Aturan runtime | Konsekuensi di kode |
|---|---|
| `mimeType` wajib `image/jpeg`, `image/png`, `image/gif`, `image/webp` | Format lain (HEIC iPhone, TIFF, BMP) dikonversi ke JPEG |
| `hasImageSignature()` mencocokkan isi berkas dengan `mimeType` | `mimeType` diambil dari format **asli** hasil `sharp.metadata()`, **bukan** mime yang diklaim WhatsApp |
| Batas 4.718.592 karakter base64 | Dicek dengan `Math.ceil(byte/3)*4` sebelum dikirim |

Perilaku:

1. **Gambar yang sudah muat tidak diubah sama sekali** — byte asli, mime asli. Kualitas tidak
   turun tanpa alasan. Ini juga menjaga GIF animasi tetap utuh.
2. **Gambar besar** dikecilkan bertahap: sisi `2000 → 1600 → 1280 → 1024 → 800 → 640`, mutu JPEG
   `88 → 78 → 70 → 62 → 54 → 46 → 38`. Sisi diturunkan lebih dulu supaya teks kecil di screenshot
   tidak langsung kabur.
3. `rotate()` menormalkan orientasi EXIF: foto potret dari HP tidak sampai ke model dalam keadaan
   miring.
4. `.flatten({ background: '#ffffff' })`: PNG transparan jadi **putih**, bukan hitam.
5. Berkas rusak/kosong -> `undefined`, dan **user diberi tahu satu kalimat** lewat body
   (`KETERANGAN_GAMBAR_GAGAL`), bukan dibiarkan diam.

`sharp` **bukan dependency baru**: sudah dipakai `src/buku/ekspor/png.ts`, `chart.ts`, dan
`dashboard.ts`, jadi sudah terbukti jalan di panel. Tidak ada env baru.

## Bug yang ditemukan uji (dan diperbaiki)

Percobaan pertama memakai mime kiriman WhatsApp apa adanya untuk jalur cepat. Uji menunjukkan
berkas **rusak berlabel `image/jpeg`** lolos tanpa diperiksa, dan **PNG berlabel `image/jpeg`**
ikut lolos. Keduanya akan ditolak runtime `hasImageSignature()` → **seluruh pesan gagal**, bukan
cuma gambarnya.

Perbaikan: format asli dibaca dulu lewat `sharp(buffer).metadata()`, dan mime selalu diturunkan
dari situ.

## Bukti

- `test/uji-gambar.mjs` — **28 cek / 0 gagal**. Yang dibuktikan: gambar kecil tidak diubah byte-nya,
  foto 8,8 MB dikecilkan sampai muat, sisi <= 2000 px, rasio aspek tetap, tanda tangan berkas cocok
  dengan mimeType, TIFF/HEIC dikonversi, PNG transparan jadi putih, berkas rusak/kosong tidak
  melempar, mime palsu diikuti isi berkas.
- **Uji ke server Flue 3 sungguhan** (bukan tiruan), `POST /agents/agent/<id>`:
  - gambar hasil pengecilan -> **`202` + `{"submissionId":9}`** (diterima)
  - gambar asli tanpa pengecilan -> **`413 payload_too_large`** (ditolak)
- `npx vite build` sukses; `dist/providers-*.mjs` memuat `dikecilkan` (3x) dan teks pemberitahuan
  gambar gagal — kode baru benar-benar masuk bundle.
- Boot nyata `node index.js` + `npm start`: `/healthz` **200**, tanpa galat.
- Suite penuh: **3256 LULUS / 0 GAGAL / 74 berkas** (sebelumnya 3228 / 73; +28 cek baru).

## Yang TIDAK berubah

- Tidak ada dependency baru, tidak ada env baru.
- Gambar kecil: byte dan format persis seperti sebelumnya.
- Jalur gambar-dari-balasan ("gambar tadi warnanya apa?") tetap memakai cache yang sama.
- `BATAS_GAMBAR_BASE64` pindah ke `src/channels/gambar.ts`; nilainya sama.

## Catatan untuk uji panel

Kirim **foto kamera HP resolusi penuh** (biasanya 4-8 MB). Harapan: bot membacanya dan menjawab
isinya, dan console menampilkan
`[wa] gambar dikecilkan agar bisa dibaca model (asli ... byte -> jpeg)`.

Kalau muncul `[wa] gambar tidak bisa disiapkan`, berarti berkasnya rusak atau tetap terlalu besar
setelah semua percobaan — beri tahu saya isi pesannya.

# 2026-12-02 — Menjalankan agent di lokal

## Ringan atau tidak

Diukur langsung di mesin ini (Windows, Node v24.18.0), satu instance berjalan:

| Kondisi | RAM (working set) | Private bytes | CPU |
|---|---|---|---|
| WhatsApp aktif (QR) | ~108 MB | ~106 MB | ~4 s saat start |
| WhatsApp dimatikan (`WA_ENABLED=false`) | ~105 MB | ~72 MB | ~4 s saat start |

Ukuran di disk: `dist/` **232 KB** (6 file). `node_modules` 219 MB, tapi itu hanya disk dan
tidak ikut ter-load ke RAM.

Artinya: **ringan**. ~100 MB RAM itu sebanding dengan satu tab browser. Yang membuat berat
hanya `node_modules` saat `npm install`, bukan saat jalan.

Catatan: angka RAM di atas untuk satu proses. Kalau `npm start` dijalankan dua kali, dua
instance akan berebut port 3000 dan salah satunya gagal — hentikan yang lama dulu.

## Cara menjalankan sendiri

### Cara tercepat (kode tidak berubah)

```cmd
cd sandbox
npm start
```

Selesai. Server jalan di `http://localhost:3000`, QR WhatsApp muncul di console.

Hentikan dengan **Ctrl+C**.

### Kalau baru mengubah kode di `flue\apps\agent`

Dari root workspace:

```cmd
run-local.cmd
```

Skrip itu melakukan tiga hal: sync source -> build -> start. Sama dengan yang biasa saya
lakukan, tapi Anda tidak perlu mengingat urutannya.

Kalau mau manual, urutannya:

```cmd
cmd /c sync.cmd
cd sandbox
npx vite build
npm start
```

**Penting:** `sandbox/` adalah hasil salinan. Mengedit file di `sandbox/src/` akan hilang saat
`sync.cmd` berikutnya. Selalu edit di `flue\apps\agent\`.

## Sebelum model bisa menjawab

Saat dicoba, server hidup dan `/healthz` menjawab `ok`, tapi saat pesan dikirim hasilnya:

```
settlement: failed
error: "No API key for provider: custom"
```

Penyebabnya `.env` di `sandbox/` masih berisi nilai contoh:

```
CUSTOM_BASE_URL = https://api.endpointmu.com/v1
CUSTOM_API_KEY  = (kosong)
CUSTOM_MODEL    = model-kamu
WA_ENABLED      = true
```

Isi `CUSTOM_API_KEY` dengan key sungguhan dan `CUSTOM_MODEL` dengan nama model yang benar
(mis. `deepseek-chat`). Kalau endpoint-nya mendukung gambar, tambahkan juga:

```
CUSTOM_VISION=true
```

Alternatif: kosongkan `CUSTOM_BASE_URL` lalu isi `DEEPSEEK_API_KEY` untuk memakai DeepSeek
bawaan. **Jangan campur dua jalur itu.**

## Cara memeriksa server hidup

Buka browser ke `http://localhost:3000/healthz` -> harus muncul `ok`.

Atau lewat PowerShell:

```powershell
Invoke-WebRequest http://localhost:3000/healthz -UseBasicParsing | Select-Object -Expand Content
```

## WhatsApp

`WA_ENABLED=true` dan `WA_PAIRING_NUMBER` kosong -> QR dicetak di console. Scan lewat
WhatsApp > Perangkat tertaut > Tautkan perangkat.

Kalau QR sulit dibaca, isi `WA_PAIRING_NUMBER` dengan nomor bot (format `628xxx`) lalu restart;
console akan menampilkan kode pairing sebagai gantinya.

Setelah pairing berhasil, `auth_state/` terbentuk di `sandbox/`. Jangan hapus folder itu kecuali
ingin login ulang. **Jangan upload `auth_state/` ke server.**

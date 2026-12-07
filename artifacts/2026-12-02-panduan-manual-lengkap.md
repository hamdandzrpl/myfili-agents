# CARA LENGKAP MENJALANKAN SENDIRI (MANUAL)

## Cara tercepat: double-click `JALANKAN.cmd`

Di root workspace ada file **`JALANKAN.cmd`**. Double-click file itu, dan semuanya jalan
sendiri: cek Node -> cek `.env` -> sync -> build -> start -> buka browser.

Kalau API key belum diisi, file itu memberi peringatan dan menunggu 10 detik sebelum lanjut.
Kalau port 3000 masih dipakai server lama, file itu berhenti dan memberi tahu caranya.

Setelah jendela server terbuka, QR WhatsApp muncul di situ — scan seperti biasa.

Sisanya di bawah ini hanya perlu kalau Anda mau melakukan semuanya manual, atau kalau
`JALANKAN.cmd` gagal.

---

Semua dijalankan dari **root workspace**: `C:\Users\ACER\Downloads\agent project`

Urutan besarnya:
1. Isi `.env` (API key + model)
2. Build
3. Start
4. Pairing WhatsApp
5. Tes kirim pesan

---

## LANGKAH 1 — Isi `.env`

File: `sandbox\.env`

Buka dengan Notepad:

```cmd
notepad sandbox\.env
```

Isi lengkapnya seperti ini. Pilih **salah satu** jalur model (A atau B), jangan dua-duanya.

### Pilihan A — pakai endpoint sendiri

```dotenv
# --- Model ---
CUSTOM_BASE_URL=https://api.endpointmu.com/v1
CUSTOM_API_KEY=ISI_KEY_ASLI_DI_SINI
CUSTOM_MODEL=deepseek-chat

# Opsional, biarkan dikomentari kalau tidak perlu
# CUSTOM_MODEL_NAME=Nama Tampilan Model
# CUSTOM_CONTEXT_WINDOW=128000
# CUSTOM_MAX_TOKENS=8192
# CUSTOM_REASONING=false
# CUSTOM_VISION=true

# --- WhatsApp ---
WA_PAIRING_NUMBER=
WA_ENABLED=true
```

### Pilihan B — pakai DeepSeek resmi

```dotenv
# --- Model ---
CUSTOM_BASE_URL=

# DEEPSEEK_API_KEY=ISI_KEY_DEEPSEEK_DI_SINI

# --- WhatsApp ---
WA_PAIRING_NUMBER=
WA_ENABLED=true
```

### Yang perlu diperhatikan

| Hal | Aturan |
|---|---|
| `CUSTOM_BASE_URL` | Harus diakhiri `/v1`. Kalau diisi, `CUSTOM_API_KEY` **wajib** terisi. |
| `CUSTOM_MODEL` | Nama model **persis** seperti yang didaftarkan penyedia. Salah nama = error saat menjawab. |
| `CUSTOM_VISION` | Isi `true` **hanya** kalau modelnya memang bisa membaca gambar. |
| Campur jalur | Jangan isi `CUSTOM_BASE_URL` **dan** `DEEPSEEK_API_KEY` sekaligus. |
| Tanda kutip | Tidak perlu. Tulis `CUSTOM_API_KEY=sk-abc123` tanpa tanda kutip. |
| Spasi | Jangan ada spasi di sekitar `=`. |

Simpan (Ctrl+S), tutup Notepad.

**Catatan:** `.env` hanya ada di `sandbox/`. File ini tidak ikut git dan tidak boleh di-upload
ke server. Untuk server, `.env` dibuat ulang di panel.

---

## LANGKAH 2 — Build

Dari root workspace:

```cmd
cmd /c sync.cmd
cd sandbox
npx vite build
```

Yang benar: muncul `✓ built in ...ms` dan folder `sandbox\dist` berisi 6 file.

Kalau Anda **belum** mengubah kode apa pun, langkah ini boleh dilewati — `dist/` sudah ada.
Tapi kalau ragu, jalankan saja; aman dan cepat (~1 detik).

Kembali ke root:

```cmd
cd ..
```

---

## LANGKAH 3 — Start server

```cmd
cd sandbox
npm start
```

Yang akan muncul:

```
[flue] Server listening on http://localhost:3000
[wa] scan QR ini: WhatsApp > Perangkat tertaut > Tautkan perangkat.
<QR blok-blok di sini>
```

Server sekarang hidup. **Biarkan jendela ini terbuka.** Ctrl+C untuk berhenti.

Cek dari jendela Command Prompt **baru** (jangan tutup yang tadi):

```cmd
curl http://localhost:3000/healthz
```

Harus menjawab `ok`.

---

## LANGKAH 4 — Pairing WhatsApp

### Cara QR (default)

Lihat QR di jendela server. Di HP:

1. Buka **WhatsApp**
2. **Perangkat tertaut** (Linked devices)
3. **Tautkan perangkat** (Link a device)
4. Scan QR di layar komputer

Kalau berhasil, console menampilkan:

```
[wa] tersambung
```

dan folder `sandbox\auth_state\` terbentuk. Setelah itu **tidak perlu scan lagi** — sesi
tersimpan di folder itu.

### Kalau QR tidak terbaca

Console panel/CMD terkadang membuat QR gepeng. Pakai kode pairing:

1. Ctrl+C untuk hentikan server
2. Buka `sandbox\.env`, isi nomor bot:

   ```dotenv
   WA_PAIRING_NUMBER=6281234567890
   ```

   Format: `628...`, tanpa `+`, tanpa spasi, tanpa tanda hubung.
3. `npm start` lagi
4. Console menampilkan kode 8 karakter, mis. `ABCD-1234`
5. Di HP: WhatsApp > Perangkat tertaut > **Tautkan dengan nomor telepon** > masukkan kode

Kode cepat kedaluwarsa (hitungan menit). Kalau gagal, restart dan ulangi.

### Kalau mau login ulang dari nol

Hentikan server, hapus folder sesi, start lagi:

```cmd
rmdir /s /q sandbox\auth_state
```

---

## LANGKAH 5 — Tes

### Tes tanpa WhatsApp (paling cepat)

Di Command Prompt baru:

```cmd
curl -X POST http://localhost:3000/agents/agent/tes-1 ^
  -H "Content-Type: application/json" ^
  -d "{\"kind\":\"user\",\"body\":\"halo, siapa kamu?\"}"
```

Jawaban `202` artinya diterima. Baca hasilnya:

```cmd
curl http://localhost:3000/agents/agent/tes-1
```

Cari di output:

- `"outcome":"completed"` -> model menjawab, API key benar
- `"outcome":"failed"` -> lihat `"reason"` di bawahnya

Kalau muncul `No API key for provider: custom` -> `CUSTOM_API_KEY` masih kosong.
Kalau muncul error model tidak dikenal -> `CUSTOM_MODEL` salah nama.

### Tes lewat WhatsApp

Kirim pesan ke nomor bot dari nomor lain. Bot harus membalas.

Coba juga:
- **Gambar**: kirim foto, tanya isinya (perlu `CUSTOM_VISION=true` + model vision)
- **Reply**: balas pesan bot dengan "jelaskan lebih singkat"
- **Internet**: tanya "harga emas hari ini"

---

## DAFTAR MASALAH UMUM

| Gejala | Sebab | Solusi |
|---|---|---|
| `No API key for provider: custom` | `CUSTOM_API_KEY` kosong | Isi key di `.env` |
| `EADDRINUSE` / port 3000 dipakai | Server lama masih jalan | Tutup jendela lamanya, atau `taskkill /F /IM node.exe` |
| QR tidak muncul | `WA_ENABLED=false` | Set `WA_ENABLED=true` |
| QR gepeng / tidak terbaca | Console sempit | Pakai `WA_PAIRING_NUMBER` |
| `[wa] sesi logout` | Sesi tidak valid lagi | Hapus `sandbox\auth_state`, start ulang, scan lagi |
| Bot diam saja | Model error | Cek console, lihat `settlement: failed` |
| `ERR_MODULE_NOT_FOUND` | `dist/` belum dibangun | Ulangi Langkah 2 |
| Perubahan kode tidak berpengaruh | Lupa sync+build | `cmd /c sync.cmd` lalu `npx vite build` |

---

## RINGKASAN PERINTAH

```cmd
REM --- build (kalau kode berubah) ---
cmd /c sync.cmd
cd sandbox
npx vite build
cd ..

REM --- jalankan ---
cd sandbox
npm start

REM --- cek (jendela lain) ---
curl http://localhost:3000/healthz
```

Atau satu perintah untuk sync + build + start:

```cmd
run-local.cmd
```

---

## ATURAN PENTING

1. **Edit kode selalu di `flue\apps\agent\`**, jangan di `sandbox\`. Isi `sandbox\` tertimpa
   setiap kali `sync.cmd` jalan.
2. **`.env` hanya di `sandbox\`** (lokal) dan dibuat ulang di panel (server). Jangan pernah
   ikutkan ke zip upload.
3. **`auth_state\` jangan di-upload** ke server — itu kredensial WhatsApp Anda.
4. Jangan jalankan `npm start` dua kali; port 3000 hanya bisa dipakai satu proses.

# Sesi berikutnya — Sheets terhubung tapi tidak ada data masuk

**Tanggal:** 2026-12-14 (ditulis di akhir sesi)
**Branch kerja:** `batas-expired` (HEAD `e403193`) — **jangan** commit/push ke `main`.
**Status:** **BELUM ADA PERBAIKAN KODE.** Ini dokumen diagnosis + prompt, bukan laporan perbaikan.

Gejala yang dilaporkan user:

> "Aku test kenapa ga ada data dari sheets yg masuk? apa kau memasang terlalu
> ketat? atau bugs? aku dah ganti ke sheets yg berbeda tetap aja ga mempan,
> bahkan kucoba ikutin uji di panel, aku ganti pembukuan.db tetap ga bisa tuh."
> "Nah itu yg aneh, aku tanya luar topik dia bisa, sheets nya yg terhubung?
> ada nih, justru itu titik aneh nya"

Artinya: chatbot umum **jalan**, spreadsheet **ada** dan bisa dibuka pemilik,
tapi sinkron **tidak menulis apa pun**.

---

## PROMPT SINGKAT (tempel ini di sesi baru)

```text
Lanjutkan project Flue di workspace ini. Saya tidak membaca source, jelaskan dengan
analogi dan langkah konkret; jangan minta saya menilai kode.

SEBELUM APA PUN, baca berurutan:
1. AGENTS.md
2. HANDOFF.md bagian 0
3. artifacts/2026-12-14-SESI-BERIKUTNYA-sheets-kosong.md   <-- ini fokus sesi ini, WAJIB
4. artifacts/2026-12-14-desain-sheets.md   <-- desain Sheets yang sudah jadi kode; petunjuk metode
5. docs/STATUS.md bagian Ringkas

Branch kerja WAJIB `batas-expired`. Jangan commit/push ke main.

TUGAS: cari tahu kenapa sinkron Google Sheets tidak menulis data di panel, lalu perbaiki.
Gejalanya: chat umum jalan, spreadsheet ada & bisa dibuka pemilik, tapi tidak ada data masuk.
Ganti spreadsheet dan ganti pembukuan.db tidak menolong.

ATURAN KERJA SESI INI:
- DIAGNOSA DULU, JANGAN LANGSUNG PATCH. Dokumen itu berisi 4 dugaan berperingkat.
  Sebelum menyentuh kode, buktikan dugaan mana yang benar. Kalau bukti tidak ada,
  bilang "belum tahu", jangan mengarang.
- Anggap SEMUA klaim di dokumen itu sebagai HIPOTESIS yang harus diuji, termasuk
  yang ditulis sebagai "terbukti" — saya minta kamu cek ulang, siapa tahu sesi
  sebelumnya halusinasi. Laporkan mana yang benar dan mana yang salah.
- Jangan menambah dependency. Jangan menambah env baru kecuali benar-benar perlu.
- Jangan bikin bot logic (parsing command / routing kata kunci).
- Setiap klaim sertakan bukti: nomor baris file, keluaran perintah, atau kutipan log.
- Jangan menjalankan `pulihkan_dari_sheets` pada data pemilik.

YANG SUDAH DIKETAHUI DARI LOG PANEL (2026-12-14 20:08-20:09):
- boot normal, WA tersambung, 2 nomor diizinkan
- TIDAK ADA satu pun baris `[sheets] ...` di log
- ada `[kirim] gagal kirim teks ... bad-request data=400` dua kali, lalu berhasil
  setelah alamat dialihkan ke `@lid`
- `backup-memori` hanya 4 KB

BUKTI YANG SAYA BUTUHKAN SEBELUM KODE DIUBAH (minta saya lakukan di panel):
1. Tab apa yang benar-benar ada di spreadsheet itu sekarang? (hanya `Sheet1`?
   ada `_data#1` tapi kosong? ada `_data#1` berisi?)
2. Ketik ulang jawaban bot untuk "status sheets" — di situ ada email service
   account, ID spreadsheet yang dipakai, dan waktu sinkron terakhir.
3. Ketik ulang jawaban bot untuk "sinkron semua buku ke sheets".

Setelah bukti itu ada, baru tentukan perbaikan. Kalau ternyata cuma satu baris
salah, bilang begitu — jangan membesar-besarkan.

Di akhir: update docs/STATUS.md, tulis laporan di artifacts/, commit ke batas-expired.
```

---

## PETUNJUK dari user — baca dokumen desain ini juga

User mengingatkan sendiri (dan itu benar): sebelum commit `e403193`, ia mengajukan
**redesign sistem simpan di Sheets**, dan redesign itu **sudah jadi kode**. Dokumennya:

> **`artifacts/2026-12-14-desain-sheets.md`** — "Desain ulang cermin Google Sheets —
> sheet yang bisa menjelaskan dirinya sendiri", 11 KB.
> Masuk commit **`704523d`** (dan lanjutannya `2edae63`).

Inti prinsipnya:

> **Setiap tab buku menjelaskan dirinya sendiri. `Daftar` hanya pintasan yang boleh
> dihapus kapan saja dan akan dibangun ulang otomatis.**

Kenapa ini penting untuk masalah sekarang — bukan karena desain itu penyebabnya,
tetapi karena **metodenya**:

- Masalah `Daftar` (2026-12-14) terpecahkan karena **user membuka spreadsheet dan
  membandingkan sendiri**, bukan dari log. Log panel tidak pernah menunjukkan apa pun.
- Masalah sekarang berpola sama: user memegang bukti ("sheet terhubung, ada nih"),
  sedangkan log hanya 62 detik dan kosong.
- **Karena itu: langkah pertama sesi baru = lihat isi spreadsheet, bukan log.**

Pemetaan tab yang **seharusnya** ada (dari desain itu, untuk buku id 7) — pakai ini
sebagai daftar periksa saat user melaporkan "tab apa yang terlihat":

| Tab | Isi | Boleh dihapus pemilik? |
|---|---|---|
| `Daftar` | indeks semua buku | **Ya** — dibuat ulang tiap sinkron |
| `_data#7` | seluruh isi buku (JSON per baris) | Jangan |
| `Buku#7` | jurnal enak dibaca | Boleh (ditulis ulang) |
| `Rekap#7` | ringkasan bulanan + saldo kas | Boleh (ditulis ulang) |
| `Status#7` | kartu identitas + sidik, ditulis **paling akhir** | Jangan |

`Status#N` (versi_sheets = 3) memuat `nama`, `pemilik_jid`, `tipe_buku`,
`spreadsheet_id`, `terakhir_sinkron`, `sidik`. **Kalau `Status#1` ada dan bisa
dibaca, kredensial + izin Google sudah benar** — itu memisahkan H4 dari H2 dengan
satu tatapan.

Satu hal yang perlu diwaspadai: desain itu **mengubah perilaku** `pastikanSpreadsheet()`
— sekarang ia **berhenti** dengan `spreadsheet_hilang` alih-alih membuat spreadsheet
baru diam-diam. Jadi kalau user mengganti `BUKU_SHEETS_ID` ke ID yang salah/hilang,
sinkron **sengaja** gagal dan tidak menulis apa pun. Perilaku ini benar, tapi mudah
disalahartikan sebagai "tidak ada data masuk". **Periksa H2 lebih dulu sebelum
menganggap ini bug.**

---

## Ringkasan jalur kode (supaya sesi baru tidak tersesat)

| Berkas | Perannya |
|---|---|
| `src/buku/sheets/jadwal.ts` | Penjadwal sinkron. `periksaJadwalSheets()` |
| `src/buku/sheets/sinkron.ts` | `sinkronUsaha()`, `sinkronSemua()`, `pastikanSpreadsheet()`, `siapkanTab()` |
| `src/buku/sheets/google.ts` | HTTP ke Google, `cekSpreadsheetMilikPemilik()`, `pesanGalat()` |
| `src/buku/sheets/penanda.ts` | `data/sheets.json` (id/url/sidik per buku) |
| `src/tools/sheets.ts` | 5 tool pemilik; `sinkron_sheets` |
| `src/agents/agent.ts` L252-274 | Tool Sheets **hanya** dipasang kalau `peran === 'pemilik'` |

---

## Dugaan berperingkat (semua harus diuji)

### H1 — Nomor tidak dikenali sebagai pemilik, jadi tool Sheets tidak dipasang

**Ini dugaan terkuat, dan paling cocok dengan "off-topic jalan, Sheets tidak".**

Fact yang mendukung:
- `src/agents/agent.ts` L252: semua tool Sheets ada di dalam
  `if (buku?.boleh_keuangan && buku.peran === 'pemilik')`.
- Kalau identitas gagal dikenali, `buku` undefined → **tidak ada tool pemilik sama
  sekali** → model menjawab umum, seolah fiturnya tidak ada. Chat umum tetap jalan
  karena itu tidak butuh peran.
- `peranBuku()` (`src/buku/akun.ts` L321) = `cariPeran(jid) ?? peranBukuLewatAlamat(jid)`.
  Cadangan `@lid` **butuh** baris di tabel `alamat_kirim`.
- `simpanAlamatKirim()` (`src/memori.ts` L661) **melewatkan** pencatatan kalau
  `jid === balas`. Pada `pembukuan.db` dummy yang baru diunggah, tabel
  `alamat_kirim` **kosong** → cadangan `@lid` tidak punya apa pun untuk dicari.
- `bolehChat()` (`src/izin.ts` L52) **menolak semua `@lid`** selama daftar izin
  tidak kosong. Log: `IZIN=2`.

**Cara menguji (paling murah):**
Kirim "status sheets" ke bot. Kalau jawabannya "nomor belum terdaftar" /
"tidak berhak" / bot mengaku tidak punya tool itu → **H1 benar**.
Cek juga di DB: `SELECT * FROM alamat_kirim;` — kalau kosong padahal sudah chat,
berarti ada pesan yang jatuh ke `@lid` tanpa nomor.

### H2 — Spreadsheet baru belum dibagikan ke email service account (403)

`pastikanSpreadsheet()` memanggil `cekSpreadsheetMilikPemilik(dipaksa)` lebih dulu.
`google.ts` L430-434: 403 → kode **`tidak_ada_akses`** dengan pesan "Bagikan berkas
itu ke email service account sebagai Editor".

Cocok dengan "aku ganti ke sheets yg berbeda tetap aja ga mempan".

**Cara menguji:** `status_sheets` menyebut email service account. Bagikan
spreadsheet baru itu ke email tersebut sebagai **Editor** (bukan Viewer).

> **KOREKSI untuk sesi lalu:** di sesi 2026-12-14 saya menulis bahwa kasus ini
> menghasilkan `spreadsheet_hilang`. Itu **SALAH**. `spreadsheet_hilang` hanya
> muncul dari `tidak_ditemukan` (404), bukan 403. 403 = `tidak_ada_akses`.

### H3 — `pembukuan.db` tidak benar-benar terpakai (sisa `-wal`/`-shm`)

`BUKU_DB`/`BUKU_DB` dibaca sekali saat modul dimuat (`src/buku/db.ts` L13, L469).
`pembukuan.db-wal` + `-shm` lama yang tertinggal bisa membuat SQLite memakai state
lama dan mengabaikan `.db` yang baru diunggah.

Petunjuk pendukung: `backup-memori` hanya **4 KB** — konsisten dengan data praktis
kosong.

**Cara menguji:** hapus `data/pembukuan.db-wal` + `data/pembukuan.db-shm` (jangan
`.db`-nya), restart, lalu kirim "sinkron semua buku". Cek `data/pembukuan.db`
±292 KB (dummy 3 buku).

### H4 — Kredensial Google rusak

`GOOGLE_SA_JSON` harus **satu baris base64**. JSON berbaris-baris hanya terbaca `{`
di baris pertama → `kredensial_rusak`. `status_sheets` menyebut
`Kredensial Google: terbaca / belum siap — <alasan>`.

---

## Cacat kode yang SUDAH TERBUKTI (bukan dugaan)

Ini terpisah dari penyebab di atas. Semuanya membuat kegagalan **bisu** — dan
itulah kenapa kasus ini butuh berhari-hari untuk disadari.

### 1. Sinkron gagal hanya dilaporkan lewat WhatsApp, tidak pernah ke console

`src/buku/sheets/jadwal.ts` L69-83: berhasil+berubah → `console.log('[sheets] ...')`.
Gagal → **hanya** `antreKeDev(...)`. Tidak ada `console.error`. Jadi console panel
bersih walau sinkron gagal setiap tick.

### 2. `[].every()` mengembalikan `true` → tool melaporkan sukses palsu

`src/tools/sheets.ts` L162:

```ts
ok: hasil.every((h) => h.ok)
```

Diverifikasi di mesin ini: `[].every(x=>x) === true`. Jadi kalau **tidak ada buku
sama sekali**, tool mengembalikan `ok: true, jumlah: 0` dan model bilang
"sudah disinkronkan". Ini kebohongan yang persis dikeluhkan user.

### 3. `BUKU_SHEETS_MENIT=0` mematikan sinkron otomatis dengan alasan tanpa log

`jadwal.ts` L48-49: `jeda <= 0` → `{ jalan: false, alasan: 'jeda 0 (hanya manual)' }`,
tidak dicetak. Panduan uji kita sendiri menyuruh `BUKU_SHEETS_MENIT=0`, jadi
**tidak adanya baris `[sheets]` di log itu NORMAL**, bukan bukti apa pun.

### 4. Rekap yang tidak ada bukunya: `sinkronSemua()` kembali `[]` tanpa log

`src/buku/sheets/sinkron.ts` L861-877: kalau tabel `usaha` kosong, hasil `[]`.
Tidak ada peringatan, tidak ada galat.

---

## Koreksi klaim sesi 2026-12-14 (mohon diverifikasi ulang)

Sesi lalu sempat menulis beberapa hal yang **tidak benar**. Daftar ini supaya
kesalahannya tidak diwarisi:

| Klaim sesi lalu | Status sebenarnya |
|---|---|
| "`rawat db` tidak ada di source kita" | **SALAH.** Ada di `src/jadwal.ts` L388. Pencarian sesi lalu memakai glob PowerShell yang tidak rekursif. |
| "share belum → `tidak_ditemukan` → `spreadsheet_hilang`" | **SALAH.** 403 → `tidak_ada_akses` (`google.ts` L430-434). |
| "dua `bad-request` itu kemungkinan besar laporan galat Sheets" | **TIDAK TERBUKTI.** Waktunya (20:08:24) justru tepat setelah `backup-memori ok` (20:08:23.9), jadi lebih mungkin notifikasi backup. Hanya dugaan. |
| "`[].every()` = `true` saat 0 buku" | **BENAR**, diverifikasi. |
| "sinkron gagal tanpa baris console" | **BENAR**, `jadwal.ts` L69-83. |
| "`BUKU_SHEETS_MENIT=0` → tidak ada baris `[sheets]` saat boot" | **BENAR**, `jadwal.ts` L48-49. |

---

## Urutan kerja yang disarankan untuk sesi baru

1. Baca dokumen ini + `HANDOFF.md` bagian 0.
2. **Jangan patch dulu.** Minta user 3 bukti di bagian "BUKTI YANG SAYA BUTUHKAN".
3. Tentukan H1/H2/H3/H4 dari bukti itu. Kalau ragu, bilang belum tahu.
4. Perbaiki **penyebabnya** dulu, baru cacat kebisuan (1-4 di atas) sebagai
   perubahan terpisah: satu commit = satu tujuan.
5. Uji baru di `test/uji-sheets-daftar.mjs` / `uji-sheets.mjs` untuk `ok:false`
   saat 0 buku + satu baris console saat gagal.
6. `cmd /c sync.cmd` → `npx vite build` → boot `/healthz` → suite penuh.
7. Commit ke `batas-expired`, laporan di `artifacts/`, update `docs/STATUS.md`.

## Ingat

Semua yang kita punya sampai sekarang **terbukti lokal dengan Google tiruan**.
Belum ada satu pun bukti bahwa Google sungguhan setuju. Jangan pernah menulis
"jalan di panel" tanpa baris log panel.
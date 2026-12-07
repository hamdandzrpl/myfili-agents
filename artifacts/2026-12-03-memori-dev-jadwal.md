# 2026-12-03 — Memori jangka panjang, persetujuan dev, laporan galat, jadwal

Laporan ini bisa dibaca ulang tanpa konteks chat.

## Yang diminta

1. Sistem ingatan untuk satu nomor WhatsApp bot yang melayani banyak user, tanpa sesi ganda.
2. Jangan jadi bot: semua input/output lewat model.
3. Penghapusan memori harus lewat izin dev, dan dev harus bisa menerima laporan galat.
4. Rencanakan cron job.
5. Ikut dokumentasi resmi Flue supaya aman saat ada breaking change.

## Yang dibangun

| File | Isi |
|---|---|
| `src/db.ts` | Adapter `sqlite('./data/flue.db')` — percakapan Flue jadi durabel |
| `src/memori.ts` | Skema + query: `profil`, `arsip` (FTS5), `permintaan`, `outbox`, `galat`, `job` |
| `src/notifikasi.ts` | Antrean kirim ke `WA_DEV_NUMBER`, retry maks 5, diproses tiap 1,5 detik |
| `src/log.ts` | `observe()` + `uncaughtException`/`unhandledRejection`, dedupe, samarkan nomor |
| `src/jadwal.ts` | 4 job, catch-up saat boot, kunci harian, `JADWAL_UJI`. Job yang butuh kalimat memanggil model lewat route HTTP |
| `src/tools/memori.ts` | 4 tool user + 4 tool admin |
| `src/agents/agent.ts` | Blok memori di instruksi + tool kondisional (admin hanya untuk dev) |
| `src/channels/whatsapp.ts` | Arsip masuk/keluar, pasang pengirim notifikasi saat socket open, lapor galat |
| `src/server.ts` | `AGENT_TOKEN` opsional mengunci `/agents/*` |
| `src/app.ts` | Urutan start: penangkap galat -> WhatsApp -> jadwal |
| `test/stub-memori.mjs` | Stub model untuk uji tool memori tanpa API key |

Tanpa dependency baru. `package.json` tidak berubah.

## Bukti lokal (model stub)

Semua dijalankan di `sandbox/` dengan `node boot.mjs`, `WA_ENABLED=false`.

| Uji | Hasil |
|---|---|
| `ingat` | `{"tersimpan":2,"total_catatan":2}` |
| Fakta menimpa | `kota: Bandung` -> `kota: Jakarta`, tetap 1 baris |
| Memori di prompt | percakapan berikutnya: `catatan_di_prompt=true` |
| `cari_arsip` | `{"jumlah":1,"total_arsip":2}` untuk "warna brand" |
| Isolasi antar user | kueri user B tidak mengembalikan pesan user A |
| `minta_hapus` | status `menunggu`, ID `H-xxxx`, outbox berisi rincian |
| Tool admin | user biasa `tool_admin=-`; nomor dev 4 tool admin |
| `putuskan_permintaan` | `fakta_terhapus:2, arsip_terhapus:2`; sesudahnya `catatan_di_prompt=false`, `cari_arsip` -> `jumlah:0` |
| Dedupe galat | 3 kemunculan -> 1 baris `ulangan=3` |
| Laporan galat | 1 pesan `[GALAT]` berisi sebab asli (`ECONNREFUSED`), bukan 5 pesan |
| Galat per-turn | hanya `console.warn` + catatan lokal, tidak ke outbox |
| `AGENT_TOKEN` | tanpa header `401`, dengan `Bearer` `202` |
| Migrasi skema | DB lama tanpa `ulangan`/`kunci` tetap terbaca |
| Jadwal | 4 job jalan; kunci harian tersimpan (`2026-12-03`, `2026-12-03-1`) |
| Catch-up boot | job yang jadwalnya lewat tetap jalan sekali |
| Jadwal pakai model | laporan mingguan lewat route HTTP -> model -> outbox |
| Fallback model mati | endpoint mati -> laporan angka apa adanya tetap terkirim, tanpa alert palsu |
| Percakapan internal | `tool_memori=-; tool_admin=-` untuk `jadwal-*` |
| `sync.cmd` | `/XD data` — database tidak terhapus |
| `duplikat-workspace.ps1` | `data/` selalu dikecualikan — klien baru tidak mewarisi memori klien lain |

## Dua bug yang ditemukan dan diperbaiki

1. **`init()` dipanggil sebelum runtime siap.** `app.ts` dieksekusi sebelum entry hasil build
   mengonfigurasi runtime. Perbaikan: jadwal menunda pemeriksaan pertama 5 detik.
2. **`dispatch()` dari `app.ts` ditolak.** Agent di `app.ts` adalah salinan modul berbeda dari
   hasil scan `'use agent'`, sehingga muncul `target agent is not registered in this built
   application`. Perbaikan: job memakai **route HTTP** (`createFlueClient` + `app.fetch`) — jalur
   yang sama dengan channel WhatsApp dan yang didokumentasikan untuk scheduler eksternal. Fallback:
   kalau model gagal, laporan tetap terkirim berisi angka apa adanya.

Efek samping yang ikut diperbaiki: percakapan jadwal sempat mendapat tool memori user, dan
kegagalan model di sana sempat memicu alert galat. Sekarang tool memori hanya dipasang untuk JID
WhatsApp, dan galat percakapan internal hanya `console.warn`.

## Yang belum diuji

- Model sungguhan: apakah benar memanggil `ingat` pada momen tepat dan tidak berlebihan.
- Notifikasi lewat WhatsApp sungguhan (baru terbukti masuk `outbox`).
- JID nomor dev kalau WhatsApp memakai LID.
- Jadwal berjalan 24 jam di panel.
- Semua yang menyangkut panel (pairing, API key, `npm install`).

## Perubahan skrip

- `sync.cmd`: tambah `/XD data`.
- `pack-upload.ps1`: `WA_DEV_NUMBER`, `AGENT_TOKEN`, `JADWAL_ENABLED` di template `.env`;
  langkah verifikasi menyebut `data/` terbentuk sendiri; peringatan agar `data/` tidak diunggah
  tetapi wajib di-backup.

## Dokumen

- Baru: `docs/FLUE-CONTRACT.md` — daftar API Flue yang dipakai + halaman dokumentasinya.
- Diperbarui: `AGENTS.md`, `docs/STATUS.md`, `docs/CODE-MAP.md`, `docs/DECISIONS.md`.

# Admin di buku orang lain tidak bisa punya buku sendiri

Tanggal: 2026-12-13 (ketigabelas)
Branch: `batas-expired`
Status: **terbukti lokal**, belum diuji di panel.

## Gejala

Nomor klien didaftarkan sebagai **admin** di buku "Pertanian" (mengikuti saran
sebelumnya). Saat nomor itu minta dibuatkan buku untuk usahanya sendiri
("Bikin pembukuan web dev"), bot menjawab:

> Buku baru belum bisa saya buat dari sini, ya 🙏 Nomor ini terikat ke satu buku,
> yaitu Pertanian, dan dari chat saya cuma bisa memilih di antara buku yang sudah
> ada — bukan membuat yang baru.
> Kalau memang perlu buku terpisah untuk usaha web dev, biasanya harus
> didaftarkan dulu oleh pemilik layanan.

Jawaban itu **salah**. Membuat buku baru milik sendiri seharusnya selalu boleh;
yang memang bukan hak admin adalah mengubah buku bersama.

## Sebab — ini kesalahan desain, bukan salah model

Di `src/buku/akun.ts`:

```ts
boleh_atur: !ada || pengguna?.peran === 'pemilik',
```

Satu bendera dipakai untuk **dua hak yang berbeda**:

1. mengubah **profil** buku yang sudah ada (nama, jenis, PKP) — ini menyentuh buku
   bersama, wajar hanya pemilik;
2. membuat **buku baru milik sendiri** — ini tidak menyentuh siapa pun, dan
   pembuatnya langsung menjadi pemilik buku itu.

Karena `agent.ts` hanya memasang `atur_usaha` kalau `boleh_atur`, admin tidak
mendapat tool itu **sama sekali**. Model lalu menyimpulkan dari instruksinya
("hanya pemilik") bahwa memang tidak bisa, dan mengarang saran "didaftarkan dulu
oleh pemilik layanan" — yang tidak ada jalurnya.

Ironisnya `aturUsahaTool` sendiri **sudah** bisa membuat buku untuk siapa pun
(`INSERT ... pemilik_jid = jid`), hanya saja gerbangnya menolak lebih dulu.

## Perbaikan

1. `src/buku/akun.ts` — field baru `boleh_buat_buku` di `AksesBuku`:
   ```ts
   boleh_atur: !ada || pengguna?.peran === 'pemilik',        // ubah profil
   boleh_buat_buku: !ada || Boolean(pengguna),               // buku baru
   ```
2. `src/tools/buku.ts` (`aturUsahaTool`) — gerbang dipindah ke cabang yang tepat:
   `!data.baru && akses.peran !== 'pemilik'` ditolak. `baru: true` selalu boleh
   untuk nomor terdaftar. Pesan galatnya sekarang menyebut jalan keluarnya:
   *"Untuk membuat buku BARU milik Anda sendiri, panggil lagi dengan baru: true."*
3. `src/agents/agent.ts` — `atur_usaha` dipasang kalau `boleh_atur || boleh_buat_buku`.
4. `src/agents/instruksi-buku.ts` — `blokBuku` punya cabang untuk admin: tool
   hanya untuk buku baru, dan instruksi melarang model menjawab "tidak bisa".

## Yang TIDAK dilonggarkan

- Admin tetap **tidak** bisa mengubah profil buku bersama.
- Admin tetap tidak mendapat `tambah_pengguna`, `tutup_buku`, `buka_buku`,
  `backup_sekarang`, `periksa_buku`, `saldo_awal`, `sesuaikan_saldo`.
- Nomor asing (tidak terdaftar) tetap `boleh_buat_buku: false`.
- Satu nomor tetap tidak bisa "masuk" ke buku orang lain; `pilih_buku` hanya
  menerima buku yang benar-benar diikuti nomor itu.
- Tidak ada dependency baru, skema DB tidak berubah.

## Bukti

`test/uji-buku-admin-sendiri.mjs` — **28 cek**, tanpa jaringan:

- pemilik membuat "Pertanian" lalu mendaftarkan ADMIN sebagai admin;
- `boleh_atur` false, `boleh_buat_buku` true (inti perbaikan);
- admin membuat "Web Dev" dengan `baru: true` → berhasil, peran `pemilik`;
- daftar bukunya jadi `["Pertanian:admin", "Web Dev:pemilik"]`;
- admin **ditolak** mengubah profil "Pertanian" (`usaha_sudah_ada`), alasannya
  menyebut "pemilik" dan menyebut `baru: true`;
- nama "Pertanian" terbukti tidak berubah setelah percobaan itu;
- admin bisa bolak-balik `pilih_buku` antara Pertanian (admin) dan Web Dev
  (pemilik) tanpa kehilangan peran;
- nomor asing tetap ditolak di ketiga pintu.

`test/e2e-buku.mjs` diperbarui: dulu memeriksa "admin TIDAK dapat atur_usaha"
(perilaku lama yang salah); sekarang memeriksa admin **dapat** `atur_usaha`
sementara `tambah_pengguna` dan `tutup_buku` tetap tertutup.

Suite penuh: **0 gagal**. `npx vite build` sukses. Boot nyata `PORT=3999` ->
`/healthz` **200**.

## Tindakan di panel

1. Upload zip baru (unarchive, timpa), restart.
2. Dari nomor klien, minta lagi: **"buat buku web dev"** (atau sebut nama bukunya).
   Bot akan memanggil `atur_usaha` dengan `baru: true` dan langsung menjadikan
   nomor itu pemilik buku baru.
3. Kalau bot masih menolak, kirim **"diagnosa akses 0821..."** dari nomor dev —
   hasilnya menunjukkan apakah nomornya benar-benar terdaftar.

Catatan: buku "Pertanian" tetap ada dan tidak tersentuh. Klien bisa berpindah
antara keduanya dengan `daftar_buku` / `pilih_buku`.

## Berkas

- `src/buku/akun.ts` — `boleh_buat_buku`
- `src/tools/buku.ts` — gerbang `aturUsahaTool` + description
- `src/agents/agent.ts` — wiring
- `src/agents/instruksi-buku.ts` — cabang admin
- `test/uji-buku-admin-sendiri.mjs` — baru
- `test/e2e-buku.mjs` — pemeriksaan lama diperbaiki

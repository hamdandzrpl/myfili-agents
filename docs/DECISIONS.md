# CATATAN KEPUTUSAN

Alasan di balik pilihan yang sudah diambil. Sesi baru tidak perlu mengulang debat yang sama;
kalau mau membalik keputusan, baca konsekuensinya dulu.

<!-- Entri terbaru di AKHIR berkas (urut waktu). Lihat "Prinsip tetap" di bawah. -->

## 2026-12-01 — App dipisah dari monorepo

- **Keputusan:** App ada di `flue/apps/agent/` sebagai proyek npm biasa, bukan menjalankan
  seluruh repo `flue/` di server.
- **Alasan:** root `flue/package.json` adalah monorepo (`private`, pnpm, turbo,
  `@flue/runtime: "workspace:*"`). Egg menjalankan `npm install` di root; npm tidak mengenal
  `workspace:*`, dan root tidak punya script `start`.
- **Konsekuensi:** framework diambil dari npm (`@flue/runtime` 2.3.1), bukan dari upload.
- **Kalau dibalik:** perlu pnpm/turbo di server dan build saat start — tidak mungkin di panel.

## 2026-12-01 — `flue/` untuk edit, `sandbox/` untuk jalankan

- **Keputusan:** source ditulis di `flue/apps/agent/`; `sync.cmd` menyalin ke `sandbox/`;
  build/run/test di `sandbox/`.
- **Alasan:** `node_modules` 219 MB hanya di sandbox; repo `flue/` tetap bersih dan bisa
  di-review/di-rollback lewat git.
- **Konsekuensi:** jangan edit `sandbox/` sebagai master.

## 2026-12-01 — npm, bukan pnpm, untuk app

- **Alasan:** egg Pterodactyl memakai `npm install` + `npm start`; pnpm hanya dipakai repo
  framework.
- **Konsekuensi:** `package-lock.json` wajib ikut upload.

## 2026-12-02 — `.npmrc` berisi `ignore-scripts=true` dan `allow-git=all`

- **Alasan:** egg `npm install` tanpa flag; `ignore-scripts` mencegah script dependency.
  `baileys` menarik `libsignal` dari git, dan npm di image server memblokir dependency git
  secara default (`EALLOWGIT`).
- **Konsekuensi:** `allow-git` wajib; tanpa itu `node_modules` tidak terbentuk dan server crash
  `ERR_MODULE_NOT_FOUND @flue/runtime`.
- **Kalau dibalik:** harus override `libsignal` ke registry atau melepas `baileys`.

## 2026-12-02 — `boot.mjs` menjembatani env dan port

- **Keputusan:** `boot.mjs` membaca `.env`, menyalin `SERVER_PORT` -> `PORT`, lalu import
  `dist/server.mjs`.
- **Alasan:** build Flue hanya membaca env proses dan `PORT`; panel memberi `SERVER_PORT` dan
  tidak punya shell untuk `export`.
- **Konsekuensi:** jangan menghapus `boot.mjs` atau mengubah kontrak `start`/`main`.

## 2026-12-02 — Startup terkunci, `CMD_RUN=npm start`

- **Fakta:** startup tidak bisa diedit user; nilainya `npm start` (dikonfirmasi).
- **Konsekuensi:** entry harus lewat `package.json` `start` -> `node boot.mjs`. Kalau suatu saat
  `CMD_RUN` berubah, tambah file entry yang cocok; jangan mengubah startup.

## 2026-12-02 — QR di console + kode pairing

- **Keputusan:** `qrcode-terminal` mencetak QR blok Unicode saat `WA_PAIRING_NUMBER` kosong;
  kalau nomor diisi, pakai kode pairing.
- **Alasan:** console panel hanya teks; QR lebih cepat daripada mengetik kode, tapi tidak selalu
  terbaca (tema terang/console sempit). Kode pairing jadi cadangan.
- **Konsekuensi:** `qrcode-terminal` harus ikut di `package.json` + lock; upload `dist/` penuh.

## 2026-12-02 — Zip memakai pemisah `/`

- **Alasan:** `Compress-Archive` Windows menulis `\`; extractor Linux menganggapnya bagian nama
  file (gejala: file `dist\server.mjs.map`).
- **Konsekuensi:** selalu buat zip lewat `pack.cmd`/`pack-upload.ps1`, jangan `Compress-Archive`
  manual.

## 2026-12-02 — Kegagalan tool diberi label `keadaan`, kalimatnya disusun model

- **Keputusan:** output `web_search`/`web_fetch` mendapat field opsional `keadaan` berisi
  `kuota_habis` | `kunci_tidak_valid` | `dibatasi` | `situs_menolak` | `halaman_tidak_ada` |
  `gangguan` | `kosong`. Instruksi agent memetakan label itu ke kalimat: untuk `kuota_habis`,
  `dibatasi`, dan `gangguan`, model bilang **"sedang tidak ada sinyal"** dan dilarang menyebut
  kuota/kredit/API/key/server/error.
- **Alasan:** permintaan user — kalau kuota Jina habis, user jangan mengira aplikasinya rusak.
  Tapi kalimatnya **tidak** ditulis di kode: itu akan jadi balasan template yang dilarang
  `docs/RULES.md` §3. Jadi kode hanya memberi label fakta, model yang memilih kata.
- **Konsekuensi:**
  - Field `keadaan` hanya muncul saat gagal; jalur sukses tidak berubah sama sekali.
  - `catatan` tetap berisi pesan teknis asli Jina. Model diinstruksikan tidak meneruskan detail
    itu ke user, tapi nilainya tetap ada untuk diagnosis di console/snapshot.
  - Kalau Jina mengubah kode statusnya, `klasifikasiStatus()` di `src/tools/http.ts` yang perlu
    disesuaikan. Klasifikasi memeriksa kata `credit`/`quota`/`balance` lebih dulu karena Jina
    bisa mengirim kredit habis dengan 401, 402, atau 429.
  - `kunci_tidak_valid` sengaja dipisah: itu masalah pemilik bot, bukan user.
- **Kalau dibalik:** menulis kalimat "tidak ada sinyal" di kode berarti bot logic — melanggar
  §3, dan model tidak bisa menyesuaikan nada saat konteksnya berbeda.

## 2026-12-02 — Indikator "mengetik" WhatsApp lewat `sendPresenceUpdate`

- **Keputusan:** selama agent bekerja, channel memanggil
  `sock.sendPresenceUpdate('composing', jid)` lalu `'paused'` setelah selesai, disegarkan tiap
  8 detik. Fungsi `mulaiMengetik()` di `src/channels/whatsapp.ts`.
- **Alasan:** permintaan user — animasi titik-titik bawaan WhatsApp, bukan bubble teks
  "typing...". API-nya ada di baileys terpasang: `sendPresenceUpdate(type: WAPresence, toJid?)`
  dengan `WAPresence = 'unavailable' | 'available' | 'composing' | 'recording' | 'paused'`
  (`baileys/lib/Socket/index.d.ts`, `lib/Types/Chat.d.ts`). Tidak ada dependency baru.
- **Konsekuensi:**
  - WhatsApp mematikan status composing sendiri setelah beberapa detik, jadi harus disegarkan;
    interval `unref()` supaya tidak menahan proses saat shutdown.
  - `paused` dikirim tepat sebelum jawaban, dan hanya sekali walau `selesai()` dipanggil dua kali
    (jalur sukses + jalur error).
  - Kegagalan presence di-`catch` dan hanya jadi `console.warn`; tidak boleh menggagalkan
    pengiriman jawaban.
  - Indikator menyala setelah pesan ditandai dibaca, jadi jeda sebelum itu tetap tanpa animasi.
- **Kalau dibalik:** mengirim pesan teks "sedang mengetik..." adalah bubble chat (bukan yang
  diminta) dan menambah pesan palsu ke riwayat percakapan.

## 2026-12-02 — Web search & fetch pindah ke Jina AI Reader (Markdown bersih)

- **Keputusan:** `web_search` = GET `https://s.jina.ai/<kueri ter-encode>`, `web_fetch` = GET
  `https://r.jina.ai/<url>`, keduanya dengan `Authorization: Bearer $JINA_API_KEY` dan
  `X-Retain-Images: none`. Balasan diambil sebagai `text/plain` (Markdown), bukan JSON.
  Backend DuckDuckGo/Bing dan pembersih HTML dibuang dari `src/tools/`.
- **Alasan:** permintaan user. Jina Reader sudah merender JavaScript, membaca PDF/Office, dan
  mengembalikan Markdown bersih, jadi parser HTML yang rapuh dan jeda antar-percobaan tidak
  perlu lagi. `X-Retain-Images: none` membuang URL gambar dari output sehingga token hemat.
- **Konsekuensi:**
  - Ada **env baru** `JINA_API_KEY` (wajib untuk `web_search`). Tanpa key, `s.jina.ai` membalas
    401 dan tool mengembalikan `hasil: []` + `catatan`; `r.jina.ai` masih bisa anonim.
  - Bentuk parameter dan output tool **tidak berubah** (`{query, jumlah}` -> `{kueri, hasil[],
    sumber, catatan?}` dan `{url, batasKarakter}` -> `{url, status, tipe, judul?, teks,
    dipotong, catatan?}`), jadi definisi function calling untuk model tetap sama.
  - `sumber` sekarang selalu `'jina'`; nilai lama (`duckduckgo`, `bing`, `tidak ada`) tidak
    pernah muncul lagi.
  - Timeout tool dinaikkan (`web_search` 90 dtk, `web_fetch` 60 dtk, batas transport 45 dtk)
    karena Jina yang mengunjungi halaman, bukan kita.
  - Kuota dan rate limit Jina menggantikan risiko blokir IP DuckDuckGo.
  - Kalau balasan bukan bentuk yang dikenal, tool tetap mengembalikan `hasil: []`/`teks: ""` +
    `catatan`, bukan error, supaya model bisa menjawab jujur.
- **Kalau dibalik:** parser HTML lama masih ada di riwayat git
  (`apps/agent/src/tools/{search,fetch,http}.ts` sebelum commit ini).

## 2026-12-02 — Web search & fetch tanpa API key, tanpa dependency baru (DIGANTIKAN)

- **Keputusan:** `web_search` dan `web_fetch` memakai `fetch` bawaan Node. Pencarian memakai
  HTML DuckDuckGo (utama), DuckDuckGo Lite, ulangan DuckDuckGo, lalu Bing sebagai cadangan.
- **Alasan:** user minta gratis dan harus jalan di egg Pterodactyl. API pencarian resmi
  (Brave, Serper, Tavily) butuh key dan kuota; library scraping menambah dependency baru yang
  harus lolos `npm install` tiap boot panel. `fetch` sudah ada di Node 22+.
- **Konsekuensi:**
  - Tidak ada key di `.env`, jadi tidak ada rahasia baru yang bocor.
  - Hasil bergantung pada HTML mesin pencari. Kalau markup berubah, parser di
    `src/tools/search.ts` harus disesuaikan.
  - Mesin pencari bisa membalas 202/429 kalau dipanggil rapat. Tool memberi jeda, mencoba
    backend berikutnya, dan mengembalikan `hasil: []` + `catatan` alih-alih mengarang.
  - Bing dipakai paling akhir karena hasilnya kadang meleset dari kueri.
- **Kalau dibalik:** tambah provider ber-key (Brave/Tavily) berarti menambah env var dan
  dependency; catat izin user dulu.
- **Catatan:** bagian ini **tidak berlaku lagi** sejak 2026-12-02; lihat entri di atas
  (Jina AI Reader).

## 2026-12-02 — Gambar masuk lewat lampiran, vision diaktifkan lewat env

- **Keputusan:** channel WhatsApp mengunduh `imageMessage` lalu mengirimnya sebagai
  `attachments: [{ type:'image', data:<base64>, mimeType }]`. `provider.ts` hanya mendeklarasikan
  modality `image` kalau `CUSTOM_VISION=true`.
- **Alasan:** Flue 2.3.1 sudah punya jalur lampiran gambar resmi (`DeliveredAttachment`), jadi
  tidak perlu dependency baru atau konversi manual. Tapi runtime **membuang gambar** kalau model
  dideklarasikan `input: ['text']` — gambar diganti placeholder "(image omitted)". Default harus
  teks supaya endpoint yang tidak mendukung vision tidak menerima payload yang ditolaknya.
- **Konsekuensi:**
  - Model teks saja tetap aman: gambar jadi placeholder, tidak error.
  - Untuk benar-benar melihat gambar, `CUSTOM_VISION=true` **dan** modelnya harus vision.
  - Batas 14 MiB base64 per lampiran dari framework; gambar lebih besar ditolak `400`. Channel
    melewati gambar yang melebihi batas supaya tidak memutus percakapan.
  - Hanya `image/*`. Dokumen/video belum diteruskan.
- **Kalau dibalik:** menambah dukungan PDF butuh `type: 'document'` dan hanya jalan di
  Anthropic/Google/[OI] Responses, bukan di `openai-completions` biasa.

## 2026-12-02 — App dinamai ulang `pembukuan` -> `agent`

- **Keputusan:** folder `flue/apps/pembukuan/` -> `flue/apps/agent/`, paket `pembukuan-flue` ->
  `agent-flue`, file agent `src/agents/pembukuan.ts` -> `src/agents/agent.ts`. Route **tetap**
  `/agents/agent`. `buku.json` dihapus.
- **Alasan:** app ini agent umum, bukan aplikasi pembukuan. Nama lama menyesatkan sesi berikutnya
  dan membuat orang mengira fitur pembukuan sudah ada.
- **Konsekuensi:**
  - `sync.cmd` dan `pack-upload.ps1` menunjuk `flue\apps\agent`.
  - Route tidak berubah, jadi `MOUNT` di channel WhatsApp dan `BACA-INI.txt` tetap benar.
  - `buku.json` aman dihapus: tidak direferensikan kode mana pun.
- **Jebakan yang ditemui:** `Set-Content -Encoding utf8` di PowerShell 5 menulis **BOM**.
  BOM di `package.json`/`server.ts` membuat `vite build` gagal dengan error menyesatkan
  (`qrcode-terminal` octal, `sharp` "stream did not contain valid UTF-8"). Kalau mengedit file
  app dari PowerShell, tulis UTF-8 **tanpa BOM** (`[System.IO.File]::WriteAllText` +
  `UTF8Encoding($false)`).

## 2026-12-02 — Pesan yang di-reply digabung ke `body`, bukan `signal`

- **Keputusan:** channel membaca `contextInfo.quotedMessage` lalu menambahkan konteksnya ke
  akhir `body` sebagai blok kutipan. Tetap `kind: 'user'`.
- **Alasan:** `DeliveredMessage` untuk `kind: 'user'` hanya punya `body: string` + `attachments`.
  Jalur `kind: 'signal'` memang bisa membawa `attributes`, tapi sinyal dirender ke model sebagai
  blok `<signal type="...">` — bukan giliran chat user. Memakainya untuk pesan user akan
  mengubah cara model membaca percakapan dan merusak riwayat yang sudah ada.
- **Konsekuensi:**
  - Nol perubahan kontrak: tidak ada field baru, tidak ada perubahan wire, tidak ada breaking
    change. Server lama tetap menerima body yang sama (hanya isinya lebih panjang).
  - Model melihat kutipan sebagai bagian pesan user, dengan penanda `Pesan yang saya balas:`
    dan pagar `"""`. Instruksi agent menjelaskan cara membacanya.
  - `quotedMessage` hanya snapshot: teks panjang bisa terpotong dan media tidak ikut terunduh.
    Untuk media, yang dikirim hanya keterangan `(gambar)`/`(dokumen)`/dst — model diminta tidak
    mengarang isinya.
- **Kalau dibalik:** memakai `signal` berarti memisahkan jalur transport jadi dua bentuk pesan,
  menambah percabangan di agent, dan mengubah rendering konteks model. Tidak sepadan untuk satu
  fitur.

## 2026-12-02 — Gambar aktif secara default, + cache gambar untuk balasan

- **Keputusan 1:** `CUSTOM_VISION` sekarang **default aktif**. Dimatikan dengan
  `CUSTOM_VISION=false`.
- **Alasan:** sebelumnya default `['text']`, dan runtime Flue **membuang gambar tanpa pesan
  apa pun** (diganti placeholder `(image omitted)`). Gejalanya menyesatkan: bot tampak "tidak
  bisa menerima gambar" padahal modelnya vision. Dibuktikan: dengan vision aktif, PNG merah
  dijawab "Merah" dan PNG biru dijawab "Biru".
- **Konsekuensi:** endpoint yang tidak mendukung vision bisa menolak payload gambar. Kalau itu
  terjadi, set `CUSTOM_VISION=false` — bukan mengubah kode.

- **Keputusan 2:** gambar yang pernah masuk disimpan di cache memori (maks 20 gambar, umur 30
  menit), dan dipakai saat user **membalas** pesan gambar.
- **Alasan:** `contextInfo.quotedMessage` hanya salinan saat itu. Salinan itu tidak selalu
  membawa `url`/`mediaKey` media, jadi unduh ulang sering gagal. Cache membuat balasan seperti
  "gambar tadi warnanya apa?" tetap terbaca tanpa bergantung pada WhatsApp.
- **Konsekuensi:**
  - Ada dua jalur: cache dulu, lalu unduh ulang dari `quotedMessage` kalau datanya lengkap.
  - Cache hilang saat restart. Setelah restart, balasan atas gambar lama akan jujur bilang
    gambarnya tidak tersedia (bukan mengarang).
  - Memori bertambah maksimal ~20 gambar. Batas ini sengaja supaya tidak membengkak.
  - Kalau gambar berhasil dilampirkan, keterangan `(gambar)` di body **dibuang** supaya model
    tidak mengira isinya hilang. Caption tetap dipertahankan.

## 2026-12-02 — Aturan baru: ikut dokumentasi resmi Flue, jangan mengarang API

- **Keputusan:** `docs/RULES.md` bagian 5 berisi aturan wajib: baca dokumentasi resmi sebelum
  memakai API, pakai apa adanya, dan jangan mengarang field/opsi yang tidak ada.
- **Alasan:** tujuan user jelas — supaya kalau Flue resmi rilis versi baru dengan breaking change,
  bisa dibedakan mana **kesalahan kita** dan mana **perubahan mereka**. Tanpa aturan ini,
  workaround karangan akan tampak seperti "bug Flue" padahal buatan sendiri.
- **Sumber kebenaran yang dipakai:** `npx flue docs` (dokumentasi ikut terpasang di `@flue/cli`,
  jadi selalu cocok dengan versi terpasang dan tidak butuh internet). Diverifikasi bekerja:
  `flue docs`, `flue docs read guide/channels`, `flue docs search "attachment"`.
- **Konsekuensi:**
  - Setiap API baru harus bisa ditunjuk halaman dokumentasinya.
  - Workaround wajib dicatat di `DECISIONS.md` beserta risikonya.
  - `flue/packages/` tidak boleh disentuh untuk "memperbaiki" framework.
  - Versi tetap dipin persis (`2.3.1`), bukan `^2.3.1`.
- **Catatan teknis yang ditemukan saat verifikasi:** `npx flue docs` mencetak daftar halaman ke
  **stderr**; `guide/migration` hanya membahas v1-beta -> v2.0.0, bukan upgrade 2.x -> 2.y.

## 2026-12-03 — Memori jangka panjang per nomor + persetujuan dev

- **Keputusan:** memori disimpan di SQLite sendiri (`data/agent.db`), bukan `usePersistentState`.
  Tiga lapis: percakapan berjalan (Flue), buku catatan fakta (tabel `profil`), dan arsip pesan
  (tabel `arsip` + FTS5). Tool: `ingat`, `cari_arsip`, `minta_hapus`, `cek_permintaan`. Tool admin
  (`daftar_permintaan`, `putuskan_permintaan`, `lihat_galat`, `kirim_ke_dev`) hanya dipasang kalau
  pengirim adalah `WA_DEV_NUMBER`.
- **Alasan:** permintaan user — satu nomor WhatsApp bot, tapi tiap user tetap punya ingatan
  sendiri. Percakapan sebenarnya sudah dipisah per JID; yang kurang adalah ingatan yang tidak
  hilang saat restart dan tidak hilang saat compaction. Penghapusan harus lewat izin dev.
- **Konsekuensi:**
  - `src/db.ts` (percakapan) dan `src/memori.ts` (memori) membuat file otomatis di `data/`.
    Tidak ada setup database di panel.
  - `data/` dikecualikan dari `sync.cmd` dan tidak masuk zip upload.
  - Hapus memori hanya terjadi lewat `putuskan_permintaan` setelah dev menyetujui. User tidak bisa
    menghapus sendiri; `minta_hapus` hanya mengajukan.
  - Arsip disimpan per JID. Grup dan voice note belum diarsipkan.
  - Fakta dibatasi 80 kunci, 400 karakter per nilai; yang tampil di prompt maksimal 40 baris.
  - Jangan simpan password/PIN/OTP/data kartu — dilarang di deskripsi tool dan instruksi.

## 2026-12-03 — Laporan galat ke dev, bukan balasan ke user

- **Keputusan:** `observe()` menangkap `submission_settled` gagal, `submission_recovery`,
  `turn`, `tool`, dan `compaction`; channel melaporkan kegagalan koneksi/media. Yang dikirim ke dev
  hanya kegagalan terminal (settlement gagal, compaction gagal, recovery non-`process_submission`).
  Galat per-turn dan per-tool hanya dicatat lokal + `console.warn`.
- **Alasan:** satu kegagalan bisa memicu beberapa event. Tanpa filter, dev menerima 3-5 pesan
  untuk satu masalah yang sama. Dedupe 10 menit + kolom `ulangan` mencegah banjir saat WhatsApp
  putus-nyambung.
- **Konsekuensi:** nomor dev wajib diisi (`WA_DEV_NUMBER`). Pesan masuk antrean `outbox` dulu,
  dikirim saat socket siap; kalau WhatsApp putus, laporan menunggu, tidak hilang.
- **Kalau dibalik:** mengirim langsung dari penangkap galat berarti laporan hilang saat socket
  putus, dan berpotensi rekursi (gagal kirim → galat → kirim lagi).

## 2026-12-03 — Cron tanpa dependency; job boleh memakai model lewat route HTTP

- **Keputusan:** `src/jadwal.ts` memakai `setInterval` 1 menit + jam WIB dari `Intl`. Job:
  `galat-harian` (08.00), `permintaan-hapus` (09.00), `rawat-db` (03.00), `laporan-mingguan`
  (Senin 08.00). Tidak ada `croner`, `package.json` tidak berubah.
- **Alasan:** user menolak tambahan paket dan khawatir berat zip. Dokumentasi Flue
  (`guide/schedules`) memang membolehkan scheduler apa pun.
- **Cara job memanggil model — JANGAN pakai `dispatch()`/`init()` dari `app.ts`:**
  `dispatch()` mencocokkan agent lewat **identitas fungsi**, sedangkan hasil build memuat dua
  salinan modul agent (satu diimpor `app.ts`, satu dari scan `'use agent'`). Salinan yang dipanggil
  bukan yang terdaftar, jadi ditolak `target agent is not registered in this built application`.
  Sudah dicoba dan dibuktikan gagal.
  Job karena itu memakai **jalur HTTP yang sama dengan channel WhatsApp**:
  `createFlueClient({ url: /agents/agent/<id>, fetch: app.fetch })` lalu `send()` + `read()`.
  Router memakai salinan yang terdaftar, jadi berhasil. Ini juga jalur yang didokumentasikan
  untuk scheduler eksternal (`guide/schedules`, "External schedulers").
- **Konsekuensi:**
  - `mulaiJadwal(app)` menerima app dari `app.ts`; tanpa itu job model dilewati.
  - Percakapan terjadwal memakai id sendiri per hari (`jadwal-laporan-YYYY-MM-DD`), jadi riwayat
    tidak bercampur dengan chat user dan tidak tumbuh tanpa batas.
  - **Tool memori user hanya dipasang untuk JID WhatsApp.** Percakapan internal (`jadwal-*`)
    tidak mendapat `ingat`/`cari_arsip`/`minta_hapus` — tidak ada user untuk diingat.
  - **Kegagalan model di percakapan internal tidak dikirim sebagai alert galat** ke dev; job
    sudah punya fallback (kirim angka apa adanya). Hanya `console.warn`.
  - Catch-up saat boot berjalan 5 detik setelah start, karena runtime belum siap sebelumnya.
    Kunci `job.terakhir` per hari mencegah job terulang.
  - `JADWAL_UJI=<nama>` menjalankan satu job sekali saat boot untuk pengujian.

## 2026-12-03 — `data/` dikecualikan dari sync dan zip

- **Keputusan:** `sync.cmd` menambah `/XD data`; zip upload tidak memuat `data/`.
- **Alasan:** `data/` berisi `flue.db` (percakapan) dan `agent.db` (memori). Robocopy `/MIR` akan
  menghapusnya kalau tidak dikecualikan, dan mengunggahnya akan menimpa data server dengan data uji
  lokal.
- **Konsekuensi:** backup server harus mencakup `data/` selain `auth_state/`. Kehilangan
  `data/` = kehilangan seluruh ingatan user dan riwayat percakapan.

## 2026-12-03 — Pengingat terjadwal milik user

- **Keputusan:** pengingat disimpan di tabel `tugas` (`data/agent.db`) lewat tool `jadwalkan`,
  dilihat dengan `daftar_jadwal`, dibatalkan dengan `batal_jadwal`. Waktu dari user selalu
  dibaca sebagai **WIB**, bukan zona server. Pengiriman dilakukan `src/jadwal.ts` tiap menit:
  ambil tugas yang `waktu <= sekarang`, susun kalimat lewat model di percakapan internal
  `jadwal-tugas-<id>-<tanggal>`, masukkan ke `outbox`, arsipkan sebagai pesan keluar, lalu
  `selesai` (sekali) atau dijadwalkan ulang (harian/mingguan).
- **Alasan:** permintaan user — "jam sekian ingatkan kasih makan kucing" dijawab "tidak bisa
  membuat jadwal". Saat itu tabel dan helper tugas sudah ada, tetapi tidak ada tool yang
  dipasang ke model dan tidak ada loop yang mengirim tugas jatuh tempo. Tanpa tool, model
  memang tidak punya cara membuat jadwal; jawabannya benar untuk keadaan waktu itu.
- **Konsekuensi:**
  - Tool jadwal hanya dipasang untuk JID WhatsApp, sama seperti tool memori. Percakapan
    internal `jadwal-*` tidak mendapatkannya.
  - Model menghitung tanggal dari baris "Waktu sekarang" (WIB) yang ditempel ke instruksi tiap
    turn. Kode hanya mem-validasi format dan menolak waktu lampau untuk pengingat sekali.
  - Pengingat berulang yang jamnya sudah lewat dimajukan ke periode berikutnya saat dibuat, dan
    dimajukan lagi setiap kali terkirim. Tidak ada penumpukan walau server mati lama.
  - Kalau model tidak bisa dipakai saat mengirim, instruksi asli user dikirim apa adanya —
    pengingat tidak pernah hilang karena model mati.
  - Pengiriman memakai `outbox` yang sama dengan notifikasi dev, jadi pengingat tetap terkirim
    setelah WhatsApp tersambung kembali.
  - Pengingat macet di status `diproses` (proses mati di tengah jalan) dipulihkan saat boot.
  - `JADWAL_ENABLED=false` mematikan pengiriman pengingat juga; tugas tetap tersimpan dan baru
    terkirim setelah dinyalakan lagi.

## 2026-12-03 — Berkas keluar lewat outbox sendiri, bukan `DeliveredMessage`

- **Keputusan:** file hasil ekspor ditulis ke `data/ekspor/<usaha>/`, lalu didaftarkan sebagai baris
  tabel `outbox` (`jenis` = `dokumen`/`gambar`, kolom `berkas`, `mime`, `nama`, `teks`). Channel
  mendaftarkan `pasangPengirimBerkas()` saat socket `open` dan mengirim dengan
  `sock.sendMessage(jid, { document | image })`. Kontrak `DeliveredMessage` **tidak diubah**.
- **Alasan:** Flue 2.3.1 tidak punya jalur file keluar; `defineTool` hanya mengembalikan JSON ke
  model, dan `send`/`read` hanya membawa teks balasan. Menambah field ke `DeliveredMessage` akan
  melanggar `docs/RULES.md` §5.3 (mengarang API). Antrean yang sudah ada untuk notifikasi dev
  dipakai ulang supaya berkas tidak hilang saat socket putus.
- **Konsekuensi:**
  - Urutan pesan mengikuti `id` outbox. File bisa tiba sebelum teks jawaban model; caption file
    sudah memuat ringkasan, jadi tidak membingungkan.
  - Path diperiksa **dua kali** (saat `antreBerkas` dan saat kirim): wajib di bawah `data/`,
    bukan `data/backup/`, bukan `.db`, ekstensi cocok dengan jenis, ukuran di bawah batas, dan
    `realpath` tidak keluar dari `data/`. Kalau salah satu jalur lupa memeriksa, jalur lain
    menolak.
  - Batas: dokumen 20 MB, gambar 5 MB. Lewat batas, tool mengembalikan `ok: false` dengan
    `berkas_terlalu_besar` — model bisa menjelaskan, bukan crash.
  - Setelah 5 percobaan gagal, baris dilewati (perilaku sama dengan antrean teks) supaya
    antrean tidak macet.
  - Berkas ekspor **tidak** dihapus otomatis; retensi file belum ada (lihat `STATUS.md` 0t).
- **Kalau dibalik:** menaruh file di jawaban model berarti model harus membawa base64 —
  mahal, rawan salah, dan tidak bisa diuji deterministik.

## 2026-12-03 — Ekspor: satu struktur `Dokumen`, lima renderer

- **Keputusan:** semua laporan punya satu bentuk `Dokumen` (`src/buku/dokumen.ts`) berisi
  ringkasan + tabel + catatan. XLSX/PDF/PNG/CSV/ZIP hanya **menggambar** struktur itu. Angka
  diambil dari fungsi laporan yang sama dengan balasan chat.
- **Alasan:** permintaan user — "XLSX/PDF/PNG terbuka dan angkanya sama dengan laporan teks".
  Kalau tiap format menghitung sendiri, cepat atau lambat angkanya beda. Dengan satu struktur,
  kesamaan angka jadi sifat bawaan, dan uji bisa membandingkan `ringkasan` dokumen dengan hasil
  fungsi laporan.
- **Konsekuensi:**
  - Menambah jenis laporan = satu builder dokumen + satu entri di `bangunDokumen()`. Renderer
    tidak berubah.
  - Nama berkas dibuat dari jenis + periode + nama usaha (`Laba-Rugi_2026-11_Toko.xlsx`),
    di-ASCII-kan supaya aman di WhatsApp, filesystem, dan entri ZIP.
  - PNG dibatasi 25 baris per gambar (dipotong dengan catatan "buka XLSX/PDF"), XLSX menulis
    angka sebagai angka dengan format ribuan, CSV memakai BOM + `;` untuk Excel Indonesia.
  - `terbilang()` ada di `format.ts` dan diuji terpisah untuk slip gaji nanti.
- **Kalau dibalik:** menghitung per format berarti tiga sumber kebenaran dan tidak ada cara
  murah membuktikan angkanya sama.

## 2026-12-03 — `exceljs` + `pdfkit` + `sharp` dipin, di-import eksternal

- **Keputusan:** tambah `exceljs` 4.4.0, `pdfkit` 0.21.0, `sharp` 0.35.6 (pin persis, tanpa
  `^`). Ketiganya menjadi **import eksternal** di hasil build, bukan di-bundle.
- **Alasan:** menulis XLSX/PDF sendiri ~350 + ~500 baris OOXML/PDF yang rawan salah, dan tidak
  memberi kemampuan impor. `sharp` wajib eksternal karena binary native — mem-bundle-nya
  merusak loader. Ketiganya pure JS kecuali `sharp` yang sudah ada lewat `baileys`
  (0.35.6), jadi menambahkannya eksplisit tidak mengunduh versi baru.
- **Konsekuensi:**
  - `node_modules` naik dari 219 MB ke ~264 MB; `dist/` hampir tidak berubah (provider bundle
    naik karena kode kita, bukan library).
  - `npm audit` setelah install: **5 advisory** (3 moderate, 2 high) — semuanya dari
    `@modelcontextprotocol/*` (lewat `@flue/runtime`) dan `uuid` (lewat `exceljs`). Tidak ada
    yang berasal dari `pdfkit`/`sharp`. Belum ditambal karena perbaikannya butuh downgrade
    framework (`npm audit fix --force` menurunkan `@flue/runtime` ke 0.11.1) — dicatat, bukan
    diabaikan diam-diam.
  - Server menjalankan `npm install` tiap boot; tambahan 179 paket memperlambat start beberapa
    detik. Diterima karena `dist/` tidak perlu di-build di server.
- **Kalau dibalik:** kembali ke penulis OOXML/PDF manual (lebih banyak kode, lebih rawan bug).

## 2026-12-03 — Rekap harian: registry jenis + kunci idempotensi di database pembukuan

- **Keputusan:** tabel `jadwal_buku` menyimpan `jenis` + `opsi` (JSON). `jenis` divalidasi
  `REGISTRY` di `src/buku/jadwal.ts`, jadi model tidak bisa membuat jenis karangan. Kunci
  idempotensi disimpan di tabel `kunci_job` (`harian:<usaha>:<tanggal>`), **bukan** di `job` milik
  `data/agent.db`.
- **Alasan:** rencana meminta "rekap harian idempotent". Kunci di database pembukuan ikut
  backup dan tidak bisa hilang saat tabel memori dibersihkan `rawat-db`. Registry membuat
  penambahan jenis baru (mingguan, bulanan, pengingat gaji) cukup satu entri + satu handler.
- **Konsekuensi:**
  - Job rekap **tidak memanggil model**: isinya angka dari `rekapHarian()`. Karena itu hasilnya
    deterministik dan tidak bergantung kuota model.
  - Catch-up saat boot hanya menjalankan edisi yang jamnya sudah lewat hari itu, dan kunci
    tetap menahan pengiriman ganda. Pemanggilan manual (`JADWAL_UJI`, atau tool) juga
    menghormati kunci.
  - Jadwal gagal 3x otomatis dimatikan (`aktif = 0`) dan dev diberi tahu, supaya tidak
    mengulang selamanya.
  - Lampiran (png/pdf/xlsx) ikut masuk antrean berkas, jadi penerima mendapat teks + file.
- **Kalau dibalik:** menyimpan kunci di memori proses berarti restart mengirim rekap dua kali.

## 2026-12-04 — Gaji punya flag sendiri (`BUKU_GAJI`), terpisah dari `BUKU_ENABLED`

- **Keputusan:** gaji hanya menyala kalau `BUKU_GAJI=true` **dan** `BUKU_ENABLED=true`. Default
  keduanya `false`.
- **Alasan:** data gaji, pinjaman, dan nomor rekening adalah data paling sensitif di aplikasi ini.
  Pembukuan biasa (kas, laporan) berguna tanpa gaji, dan pemilik mungkin ingin menyalakan
  pembukuan lebih dulu sambil menunggu alur verifikasi karyawan diuji. Satu flag untuk keduanya
  berarti tidak ada cara mematikan gaji tanpa mematikan seluruh pembukuan.
- **Konsekuensi:**
  - `gajiAktif()` di `src/buku/db.ts` mengembalikan `false` kalau `BUKU_ENABLED` mati, walau
    `BUKU_GAJI=true`. Gaji tidak pernah jadi satu-satunya fitur yang menyala.
  - Tool gaji tidak dipasang sama sekali kalau flag mati; model tidak melihatnya, jadi tidak
    bisa "menawarkan" gaji yang tidak ada.
  - Blok instruksi gaji juga tidak masuk prompt saat flag mati.
- **Kalau dibalik:** menggabungkan ke `BUKU_ENABLED` membuat satu kesalahan konfigurasi
  mengekspos gaji ke seluruh nomor yang punya akses keuangan.

## 2026-12-04 — Kode verifikasi hanya dibuat saat karyawan menghubungi bot

- **Keputusan:** `verifikasi_karyawan` tanpa argumen membuat kode 6 digit untuk **JID pemanggil**,
  lalu menaruhnya di `outbox`. Tidak ada parameter nomor, dan pemilik tidak bisa memicu kode
  untuk nomor orang lain.
- **Alasan:** pilihan user. Mengirim pesan pembuka ke nomor yang belum pernah menyapa bot adalah
  cold message; baileys bukan API resmi, dan nomor yang dianggap spam bisa diblokir. Alur ini
  juga membuat bukti kepemilikan nomor lebih kuat: hanya orang yang benar-benar memegang nomor
  itu yang bisa membaca kodenya.
- **Konsekuensi:**
  - Karyawan harus menghubungi bot lebih dulu. Pemilik yang menambahkan nomor tidak membuat
    nomor itu bisa menerima slip.
  - Kode asli hanya ada di variabel sesaat dan di baris `outbox`. Yang disimpan di database hanya
    `sha256(jid:kode)`. Kode **tidak** masuk hasil tool, jadi model tidak bisa menyebutkannya.
  - Berlaku 48 jam, maksimal 3 percobaan, jeda 60 detik antar permintaan kode.
  - `kirim_slip` menolak dengan `belum_terverifikasi` — bukan sekadar memperingatkan.
- **Kalau dibalik:** mengirim kode otomatis saat pendaftaran lebih cepat, tapi berisiko ban dan
  membocorkan keberadaan bot ke nomor acak yang salah ketik.

## 2026-12-04 — PPh 21 default 0 dan manual; BPJS estimasi

- **Keputusan:** PPh 21 tidak dihitung otomatis. Kalau pemilik tidak mengisi `penyesuaian.pph21`,
  nilainya 0 dan slip menulis "estimasi". BPJS memakai persentase tetap sebagai konstanta di
  `src/buku/gaji.ts`.
- **Alasan:** pilihan user. PPh 21 yang benar butuh PTKP, tabel TER, dan rekonsiliasi tahunan —
  bukan satu persen flat. Menghitung 5% dari bruto akan terlihat resmi padahal salah, dan slip
  gaji adalah dokumen yang sering disimpan karyawan.
- **Konsekuensi:**
  - Angka BPJS (4% karyawan, 10,24% pemberi, batas upah Rp10 juta) dan pembagi lembur (173 jam)
    adalah **default yang harus diverifikasi**, bukan nasihat legal. Semuanya konstanta bernama
    di satu tempat supaya mudah ditelusuri dan diganti.
  - Batas upah BPJS dan pembagi hari kerja bisa diubah per usaha lewat tabel `pengaturan`.
  - Semua teks gaji (tool, slip, instruksi) wajib memuat kata "estimasi". Uji memeriksa ini.
- **Kalau dibalik:** mengarang tarif PPh 21 membuat bot terlihat seperti penasihat pajak, padahal
  jelas bukan. Kesalahan pajak tidak bisa ditarik setelah slip terkirim.

## 2026-12-04 — Akun gaji dibuat saat dipakai, bukan lewat seed COA

- **Keputusan:** `1202 Piutang Karyawan` dan `2106 Hutang Lain-lain` ditambahkan oleh
  `pastikanAkunGaji()` saat gaji pertama difinalkan. `AKUN_SEED` tetap 37 akun.
- **Alasan:** menambah ke seed akan mengubah jumlah akun usaha baru (37 -> 39) dan memaksa
  menyesuaikan uji Sesi 1/2 yang mengunci angka 37 — perubahan itu tidak ada hubungannya dengan
  gaji. Usaha yang sudah ada juga tidak akan pernah mendapat seed ulang.
- **Konsekuensi:**
  - Usaha yang belum pernah menjalankan gaji tetap 37 akun; setelah gaji pertama, 39 akun.
  - Uji memeriksa kedua keadaan itu, jadi perilaku "seed tidak berubah" terbukti, bukan diasumsikan.
  - Kalau suatu saat akun gaji perlu ada sejak awal, pindahkan ke `AKUN_SEED` **dan** perbarui
    uji Sesi 1/2 secara sadar.
- **Kalau dibalik:** menaruh di seed berarti setiap usaha baru membawa akun gaji walau gajinya
  tidak pernah dipakai.

## 2026-12-04 — Penjualan ber-HPP lewat tool baru `catat_penjualan`, bukan `catat_transaksi`

- **Keputusan:** tambah tool **`catat_penjualan`** yang menulis satu jurnal **empat baris**
  dalam satu transaksi database: Kas/Bank debit sebesar omzet, Penjualan kredit sebesar omzet,
  HPP debit, dan **Persediaan (1301) kredit** sebesar HPP. `hpp = 0` -> hanya dua baris.
  `catat_transaksi` **tidak diubah** sama sekali; keduanya berdampingan.
- **Alasan:** bug yang terbukti dengan model sungguhan. `catat_transaksi` hanya bisa menulis dua
  baris, jadi model memecah penjualan ber-HPP menjadi dua transaksi. HPP sebagai transaksi
  "keluar" mengkredit **Kas**, sehingga Kas berkurang dua kali dan **Persediaan tidak pernah
  turun**. Neraca tetap balance karena Kas dan Persediaan sama-sama aset — kesalahannya tidak
  terlihat dari `debit = kredit`, hanya dari saldo per akun.
  Angka pembanding (saldo awal Kas 10 jt + Persediaan 5 jt, penjualan 2,75 jt HPP 2,1 jt):
  Kas **10.650.000 (salah)** vs **12.750.000 (benar)**; Persediaan **5.000.000 (salah)** vs
  **2.900.000 (benar)**; total aset dan neraca balance **sama** di keduanya.
- **Konsekuensi:**
  - Instruksi (`src/agents/instruksi-buku.ts`) menyebut aturan ini eksplisit: penjualan ber-HPP
    **wajib** lewat `catat_penjualan`, dan HPP mengurangi **Persediaan**, bukan Kas.
  - `catat_penjualan` menolak kategori yang akunnya bukan bertipe `pendapatan`, dan menolak bila
    akun `1301`/`5101` tidak ada saat `hpp > 0`.
  - `hpp > omzet` **tetap dicatat** (rugi nyata boleh) dengan `peringatan`; Persediaan minus juga
    hanya diberi `peringatan`, tidak menolak transaksi.
  - Uji wajib memeriksa **saldo per akun**, bukan hanya balance. `test/uji-hpp.mjs` melakukannya.
  - `koreksi_transaksi` **tidak** bisa mengoreksi jurnal empat baris (butuh satu kas + satu lawan);
    koreksinya harus lewat jurnal pembalik manual di masa depan. Dicatat sebagai batasan.
- **Kalau dibalik:** memaksa `catat_transaksi` menulis empat baris berarti mengubah arti argumen
  lamanya (`jenis`, `jumlah`, `kategori`) dan berisiko merusak semua transaksi yang sudah ada.

## 2026-12-04 — Gerbang `saldo_minus` di tool tulis, bukan di laporan

- **Keputusan:** `catat_transaksi` dan `catat_penjualan` menghitung perkiraan saldo akun kas
  **sebelum** menulis. Kalau menjadi minus, tool membalas `{ ok: false, kode: 'saldo_minus',
  saldo_sebelum, saldo_sesudah, butuh: ['izinkan_saldo_minus'] }` dan **tidak menyimpan apa pun**.
  Menyimpan hanya kalau pemanggil mengirim `izinkan_saldo_minus: true`.
- **Alasan:** sebelumnya saldo minus tetap dicatat dan hanya diberi kalimat peringatan di output.
  Untuk kas/bank, minus hampir selalu berarti salah catat (pembayaran dari akun lain, nominal
  salah, transaksi ganda). Membiarkannya lolos membuat laporan tunai tidak bisa dipercaya.
- **Konsekuensi:**
  - Pemeriksaan memakai `saldoKas(usaha, tanggal)` (sampai tanggal transaksi) + delta transaksi;
    tidak ada yang ditulis saat menolak, jadi tidak ada jejak setengah jadi.
  - Instruksi mewajibkan model **menanyakan dulu** ke user; model tidak boleh langsung mengulang
    dengan `izinkan_saldo_minus: true`. Diuji dengan model sungguhan.
  - Transaksi yang **mengurangi** saldo di masa lalu bisa membuat saldo hari ini minus tanpa
    ditahan (gerbang hanya memeriksa tanggal transaksi itu). `periksa_buku` tetap mendeteksi
    `saldo_negatif` untuk kondisi ini.
- **Kalau dibalik:** menolak total tanpa jalan keluar akan memblokir kasus nyata (mis. kas kecil
  yang memang minus sementara). Karena itu ada parameter izin eksplisit, bukan larangan mutlak.

## 2026-12-04 — Impor karyawan: path dibuat sistem, model tidak pernah menerima path

- **Keputusan:** channel mengunduh `documentMessage` CSV/XLSX (maks 5 MB) dan menyimpannya lewat
  `simpanBerkasMasuk` ke `data/masuk/<hash JID>/<6 digit urut>-<stempel>-<nama aman>`.
  Tool `impor_karyawan` **tidak punya parameter path**: ia memakai `berkas_id` dari sistem atau
  berkas terbaru untuk chat itu. Pratinjau dulu (tidak menulis), simpan setelah `simpan: true`.
- **Alasan:** path dari model adalah permukaan serangan yang tidak perlu. Model bisa salah ketik,
  hallucinate, atau dibujuk user untuk membaca berkas lain. Dengan id dari sistem, tool hanya bisa
  membaca berkas yang benar-benar dikirim ke chat itu.
- **Konsekuensi:**
  - Path absolut, `..`, ekstensi lain, berkas > 5 MB, berkas kosong, dan berkas milik chat lain
    ditolak. `realpath` diperiksa supaya symlink tidak bisa keluar dari `data/masuk/`.
  - Nama folder memakai hash JID, bukan JID mentah: tidak ada nomor di nama berkas.
  - Nomor urut di awalan nama membuat "berkas terbaru" deterministik walau dua berkas datang pada
    detik yang sama (mtime saja tidak cukup).
  - Parser hanya membaca; keputusan menyimpan ada di tool. Tanggal mustahil (31 Februari, bulan 13)
    dilaporkan sebagai baris gagal, bukan lolos ke database.
  - Unduhan `documentMessage` sungguhan lewat WhatsApp **belum diuji**; yang terbukti adalah jalur
    simpan + baca + pratinjau + simpan.
- **Kalau dibalik:** menerima path dari model menghapus satu lapis pertahanan dan membuat
  `data/masuk/` tidak bisa dijamin hanya berisi berkas yang dikirim user chat itu.

## 2026-12-04 — Batch karyawan: atomik + konflik wajib dikonfirmasi

- **Keputusan:** `tambah_karyawan_batch` memvalidasi **semua** baris lebih dulu; kalau satu baris
  gagal, tidak ada yang tersimpan (`baris_tidak_valid` + daftar `baris_gagal`). Konflik nama/nomor
  (`sudah_ada`, `mirip`, `dobel_di_kiriman`, `nomor_sama`) membalas `konflik_nama` dan **tidak
  menyimpan apa pun** kecuali `konfirmasi_timpa: true`.
- **Alasan:** klien mengirim daftar sekaligus (kadang dari foto). Menyimpan sebagian membuat
  pemilik tidak tahu baris mana yang masuk. Menimpa diam-diam pada nama yang mirip bisa
  menggabungkan dua orang berbeda dan merusak riwayat gaji.
- **Konsekuensi:**
  - "Mirip" = semua kata nama pendek muncul di nama panjang ("Budi" vs "Budi Santoso") atau beda
    satu kata pada nama dua kata. Sengaja konservatif: lebih baik bertanya.
  - Batch memanggil inti yang sama dengan `tambah_karyawan` (`validasiMasukanKaryawan`), jadi
    aturan nama/gaji/nomor tidak bercabang dua. `tambah_karyawan` sendiri **tidak diubah**:
    perilakunya tetap menimpa berdasarkan nama persis.
  - Satu baris audit per kiriman (`karyawan:batch`), bukan satu per karyawan. Rekening tidak
    pernah masuk audit.
  - Ringkasan (jumlah, total gaji pokok, total tunjangan) dihitung tool, bukan model.
- **Kalau dibalik:** tanpa konfirmasi, kiriman dari foto yang salah baca langsung merusak data
  gaji yang sudah ada; tanpa atomik, kegagalan di tengah meninggalkan data separuh.

## 2026-12-04 — Chart XLSX sebagai gambar PNG berjangkar dua sel

- **Keputusan:** chart di XLSX digambar sebagai PNG (`src/buku/ekspor/chart.ts`, SVG -> `sharp`,
  lebar 720 px) lalu ditempel ke sheet Ringkasan dengan `wb.addImage({ buffer, extension: 'png' })`
  memakai jangkar `tl` + `br`. Bukan chart native OOXML.
- **Alasan:** ExcelJS 4.4.0 **tidak punya API chart** — tidak ada `addChart`, tidak ada tipe
  chart. Itu bukan soal konfigurasi. Menulis chart native sendiri berarti ~250-350 baris XML
  DrawingML yang rawan rusak dan sulit diuji. Laporan pembukuan hampir selalu dibaca, bukan
  diedit ulang, jadi chart statis sudah cukup.
- **Konsekuensi:**
  - **Chart tidak ikut berubah saat sel diedit.** Kalau klien benar-benar butuh chart interaktif,
    jalur native harus dibangun dari nol; modul chart terpisah tidak menghalangi.
  - **Jangkar `tl`+`br`, bukan `tl`+`ext`.** ExcelJS selalu menulis atribut `editAs` pada
    `oneCellAnchor`, dan openpyxl 3.1.5 menolaknya
    (`TypeError: _AnchorBase.__init__() got an unexpected keyword argument 'editAs'`), lalu
    mengosongkan `ws._images`. Gambarnya tetap ada di ZIP dan tetap tampil di Excel, jadi
    kegagalan ini hanya terlihat saat memeriksa dengan openpyxl. twoCellAnchor terbaca benar.
    Sudah dikomentari di `xlsx.ts` supaya tidak "disederhanakan" balik.
  - Sumber angka chart adalah `dok.ringkasan`/`dok.tabel` yang sudah ada, bukan query baru —
    satu sumber angka, jadi chart tidak mungkin berbeda dari tabel di sheet lain.
  - `undefined` kalau data kosong atau semua nol: laporan tanpa beban tidak mendapat donut kosong
    yang menyesatkan. Maksimal satu gambar per file (rencana membolehkan dua).
  - Hanya XLSX. PDF/PNG/CSV tidak berubah, dan `png.ts` tetap mandiri.
- **Kalau dibalik:** memaksa chart native berarti dua jalur gambar yang harus dijaga, dan risiko
  file XLSX rusak yang tidak bisa dibuka Excel — kegagalan yang jauh lebih mahal daripada chart
  yang statis.

## 2026-12-04 — Aturan gaya balasan dipasang di dua blok, bukan satu

- **Keputusan:** `ATURAN_BALASAN` (format WhatsApp, struktur balasan, satu pertanyaan per balasan,
  pemandu, larangan jargon) adalah satu konstanta yang diinterpolasi ke `ATURAN_UMUM` **dan** ke
  `blokBukuBelumAda()`. Tidak ada file atau tool baru.
- **Alasan:** keluhan user "bot menanyakan PKP + jenis usaha + nama sekaligus" dan "balasan
  pendek tanpa tawaran" muncul justru **sebelum** buku dibuat. Saat itu `blokBukuBelumAda` yang
  dipakai, dan `ATURAN_UMUM` tidak masuk prompt sama sekali. Menaruh aturan hanya di
  `ATURAN_UMUM` akan membuat gejalanya tidak berubah. Dulu `blokBukuBelumAda` bahkan **menyuruh**
  menanyakan jenis usaha dan PKP sekalian.
- **Konsekuensi:**
  - Teks aturan muncul dua kali di prompt pada percakapan yang sama hanya kalau kedua blok
    terpasang — dan itu tidak terjadi: `agent.ts` memilih satu blok saja (`if/else if`).
  - Jargon (PKP/NPWP/dagang-jasa-campuran/jurnal/debit/kredit/akun/database) dilarang di kedua
    blok, jadi menghapusnya dari satu tempat saja akan lolos dari uji `e2e-buku.mjs`.
  - `atur_usaha` **tidak berubah**: `jenis_usaha` default `campuran`, `pkp` default false, `npwp`
    default null. Instruksi baru hanya berhenti menanyakannya, bukan mengubah arti argumen.
  - Bukti uji memeriksa **isi system prompt**, bukan perilaku model: 16 potongan kalimat harus
    ditemukan di prompt. Perilaku model sungguhan tetap belum diuji (lihat `STATUS.md` 0w1).
- **Kalau dibalik:** menaruh aturan hanya di `ATURAN_UMUM` berarti pengguna baru — yang justru
  paling sering mengeluh soal jargon — tidak mendapat aturannya.

## 2026-12-06 - `gaji_pokok` dipakai ganda; tunjangan harian di `pengaturan`

- **Keputusan:** untuk Paket B pekerja, `karyawan.gaji_pokok` tetap satu kolom dan artinya
  bergantung `tipe`: `bulanan` = gaji sebulan, `harian` = **tarif harian**. Tunjangan per hari
  hadir disimpan sebagai satu angka per buku di tabel `pengaturan` (kunci `tunjangan_harian`),
  **bukan** di `komponen_gaji`.
- **Alasan:** menambah kolom `tarif_satuan` berarti migrasi gaji kedua dan menyentuh semua
  pemasukan karyawan; sesi ini diminta satu migrasi kecil. `komponen_gaji` (dibuat Sesi 3) tidak
  punya pembaca dan tidak punya tool, jadi memakainya berarti membangun jalur tulis kedua tanpa
  manfaat.
- **Konsekuensi:**
  - Karyawan `bulanan` **wajib** menghasilkan angka identik dengan sebelum perubahan; itu diuji
    dengan menulis ulang rumus lama di `test/uji-gaji-paketb.mjs`.
  - `tarifLemburPerJam` memakai `gaji_pokok / 173 x 1,5`; untuk karyawan `harian` angka itu tidak
    bermakna, jadi `karyawan.tarif_lembur` harus diisi eksplisit (tidak dikarang rumus baru).
  - `payroll_baris.tunjangan_harian` dipisah dari `tunjangan` supaya slip bisa menampilkan baris
    sendiri; `tunjangan` yang disimpan sudah termasuk tunjangan harian agar bruto tetap konsisten.
- **Kalau dibalik:** menambah `tarif_satuan` adalah jalur bersih jangka panjang; pindahkan tarif
  harian ke situ dan kembalikan arti `gaji_pokok` ke satu arti.

## 2026-12-12 - Google Sheets jadi cermin, bukan tempat menulis

- **Keputusan:** pembukuan tetap ditulis ke SQLite (`data/pembukuan.db`) dan hanya ke sana.
  Google Sheets adalah **salinan** yang ditimpa penuh tiap sinkron; pemulihan hanya lewat
  permintaan eksplisit pemilik, dan selalu lewat database staging + tukar saat boot.
- **Alasan:** dua penulis pada satu buku bisa menghasilkan jurnal tidak seimbang tanpa ada yang
  sadar. Database asli punya trigger append-only dan pemeriksaan debit = kredit; Sheets tidak
  punya keduanya. Yang dibutuhkan pemilik bukan "mengedit di sheet", melainkan **tahu di mana
  datanya dan mana yang terbaru** — itu dijawab tab `Status` + tautan spreadsheet.
- **Konsekuensi:**
  - Sinkron menulis semua tab lalu `Status` **paling akhir**; sheet setengah jadi tidak pernah
    terlihat "bisa dipulihkan".
  - Penanda sinkron (spreadsheet_id, sidik terakhir) disimpan di **berkas** `data/sheets.json`,
    bukan tabel `pengaturan`, karena `pengaturan` ikut dihitung dalam sidik isi data.
  - Pemulihan menolak kalau sheet memuat lebih sedikit jurnal daripada database sekarang,
    kecuali `paksa=true` — pagar terhadap "salah dikit, mundur ke data lama".
  - Verifikasi sidik dihitung dari **database hasil**, bukan teks sheet, supaya sheet dari versi
    aplikasi lebih baru (kolom tambahan) tetap bisa dipulihkan.
  - Cermin memuat **semua** tabel buku termasuk gaji dan nomor rekening karyawan; itu disengaja
    supaya pemulihan tidak menghapus data gaji. Konsekuensinya sheet hanya dibagikan ke email
    pemilik, tidak pernah publik.
- **Ditolak dengan sadar:** sinkron dua arah, dan membiarkan pemilik mengetik transaksi di tab
  `Buku`. Kalau nanti dibutuhkan, bentuk yang aman adalah tab `Catatan` terpisah yang dibaca bot
  lalu ditulis lewat jalur normal.
- **Kalau dibalik:** memindahkan sumber kebenaran ke Sheets berarti membangun ulang jaminan
  balance, audit, dan nomor urut di luar SQLite — jauh lebih besar daripada manfaatnya.

## 2026-12-12 - Service account tidak punya kuota Drive: pemilik yang membuat spreadsheet

- **Keputusan:** jalur utama di produksi adalah `BUKU_SHEETS_ID` — pemilik membuat
  spreadsheet kosong sendiri, membagikannya ke email service account sebagai Editor, dan
  bot hanya **mengisi**. Bot tidak pernah membuat spreadsheet baru kalau env itu diisi.
  `BUKU_SHEETS_FOLDER_ID` tetap ada sebagai alternatif (bot membuat lalu memindahkan),
  tetapi bukan jaminan.
- **Alasan:** service account tidak punya kuota Google Drive. `POST /v4/spreadsheets`
  ditolak `403 storageQuotaExceeded` karena berkas baru akan dimiliki akun robot. Ini
  bukan soal izin, jadi membagikan folder ke robot **tidak** memperbaikinya — folder milik
  pemilik tidak menambah kuota robot. Pesan galat lama ("bagikan folder ke service account")
  menyesatkan; pemilik mengikuti saran itu dan tetap gagal.
- **Konsekuensi:**
  - `cekSpreadsheetMilikPemilik()` memeriksa ID sebelum dipakai, supaya ID salah atau berkas
    yang belum dibagikan ketahuan sebagai `tidak_ditemukan` / `tidak_ada_akses`, bukan
    sebagai kegagalan saat menulis data.
  - `pastikanSpreadsheet()` berurutan: `BUKU_SHEETS_ID` -> penanda tersimpan -> buat baru
    (di folder kalau `BUKU_SHEETS_FOLDER_ID` diisi). Dengan `BUKU_SHEETS_ID`, membuat berkas
    baru **mustahil** — itu pagar terhadap Drive berisi banyak salinan.
  - `status_sheets` menampilkan `Tujuan spreadsheet` supaya pertanyaan "kenapa 403" bisa
    dijawab tanpa membuka log panel.
  - Kode galat baru: `kuota_penuh`, `folder_tidak_siap`. Keduanya menyebut env yang harus
    diisi, bukan sekadar "tidak ada akses".
- **Kalau dibalik:** memaksa bot membuat berkas sendiri berarti memakai akun berkuota
  (domain Workspace dengan Shared Drive) — perubahan besar di sisi Google, bukan di kode.

## 2026-12-12 - Pemulihan otomatis dari Sheets saat boot (BUKAN sinkron dua arah)

- **Keputusan:** kalau server start dan **database pembukuan kosong** (`SELECT COUNT(*)
  FROM usaha` = 0), `boot.mjs` boleh membangun ulang database dari tab `_data` di Google
  Sheets, lalu menukarnya sebelum `dist/server.mjs` diimpor. Dikendalikan env
  `BUKU_SHEETS_AUTO_PULIH` (default **false**).
- **Alasan:** cermin Sheets dibuat untuk kasus "server hilang", tetapi saat `usaha` dan
  `pengguna` kosong semua tool Sheets tidak terpasang (`src/agents/agent.ts` memasangnya di
  dalam gerbang `boleh_keuangan && peran === 'pemilik'`), sehingga `pulihkan_dari_sheets`
  tidak bisa dipakai justru saat paling dibutuhkan. Pemulihan saat boot menutup lubang itu
  tanpa menunggu tick sinkron.
- **Ditolak dengan sadar: sinkron dua arah rutin.** Sheets tidak punya trigger append-only
  dan tidak memeriksa debit = kredit. Kalau sheet boleh menulis ke buku asli secara rutin,
  satu sel salah edit bisa merusak pembukuan tanpa terdeteksi. Yang dibutuhkan bukan
  "sheet bisa menulis", melainkan "database kosong bisa dibangun ulang dari salinan".
- **Pagar yang WAJIB ada sebelum kode ini ditulis:**
  1. **Definisi kosong sempit**: hanya `usaha` = 0. `usaha` ada tetapi jurnal kosong =
     buku baru yang memang belum dipakai; **jangan** dipulihkan.
  2. **Reset yang disengaja dihormati**: `reset_data` menulis penanda
     `data/ctl/jangan-pulih.json`; auto-pulih berhenti kalau penanda itu ada. Tanpa ini,
     data yang sengaja dihapus akan kembali sendiri.
  3. **Multi-buku**: `susunDataCermin()` dan `terapkanPulihSheet()` bekerja per `usaha_id`.
     Memulihkan satu buku ke database kosong **menghilangkan buku lain**. Auto-pulih harus
     memulihkan SEMUA buku yang ada di tab `_data`, atau menolak jalan kalau `_data` memuat
     lebih dari satu `usaha_id` sampai jalur itu diperbaiki.
  4. **Kejujuran waktu**: saat DB kosong tidak ada pembanding, jadi pagar monoton tidak
     berfungsi. Waktu `Status` harus ditampilkan/dicatat, dan sidik dari `_data` tetap
     diverifikasi lewat `sidikDariDb()` sebelum tukar.
  5. **Bukan untuk sembarang nomor**: sheet memuat gaji dan nomor rekening. Auto-pulih
     hanya untuk `WA_DEV_NUMBER`, atau setelah `pemilik_jid` di `_data` cocok dengan
     pengirim.
- **Konsekuensi:** setelah tukar, database lama tetap disimpan sebagai
  `pembukuan.sebelum-pulih-<stamp>.db` (mekanisme `pulihkan-boot.mjs` yang sudah ada).
  Kegagalan di tengah tidak boleh mematikan server: dibungkus try/catch seperti
  `imporFolder()`.
- **Pesan ke pemilik:** jangan dijadikan balasan template. Munculkan hanya kalau memang ada
  rencana pemulihan yang menunggu restart, dan jangan menjanjikan durasi yang tidak pasti.
  Contoh: "Datanya kosong di server, tapi salinan terakhir masih ada di sheet. Aku siapkan
  pemulihannya; perlu restart sekali, sekitar 1-2 menit. Lanjut?"
- **Status:** **sudah ditulis (2026-12-12)** di `src/buku/sheets/auto-pulih.ts` + `boot.mjs` +
  `reset-boot.mjs`, diuji `test/uji-auto-pulih.mjs` (35 cek). Catatan implementasi: penanda
  `jangan-pulih.json` ditulis `reset-boot.mjs` (bukan `reset.ts`), karena penanda yang ditulis
  sebelum boot ikut pindah bersama `data/` lama ke `data.sampah-<stamp>/`. Multi-buku ditolak
  (`multi_buku`) karena belum ada jalur penggabungan. Lihat
  `artifacts/2026-12-12-diagnosis-buku-hilang.md`.

## 2026-12-12 — Galat saat boot tidak boleh ditelan penangkap log

**Masalah:** `catat-log.mjs` memasang `process.on('uncaughtException')` dan
`process.on('unhandledRejection')` yang hanya mencatat. Handler `uncaughtException` membuat Node
tidak lagi mengakhiri proses dengan galat; tetapi galat pada `await import('./dist/server.mjs')`
di top-level `boot.mjs` tetap menggagalkan modul, dan proses keluar **kode 0 tanpa satu baris
pun**. Di panel ini tampil sebagai "Server marked as offline" tanpa sebab.

**Keputusan:**
- `boot.mjs` membungkus impor server dengan `try/catch`: cetak galat lengkap ke console lalu
  `process.exit(1)`, plus penanda `[boot] memuat dist/server.mjs...` sebelum impor.
- `catat-log.mjs` meneruskan `[fatal] ...` ke stderr asli, bukan hanya ke berkas.
- `catat-log.mjs` menulis `=== proses berhenti (kode N) ===` lewat `process.on('exit')`.

**Alasan:** penangkap log ada untuk memberi keterangan, bukan menyembunyikan kegagalan. Server
yang mati harus selalu meninggalkan sebab yang bisa dibaca dari console panel, karena user tidak
punya akses ke console Node dan sering tidak membuka `logs/`.

**Konsekuensi:** jangan melepas try/catch itu atau menghapus penerusan ke stderr. Diuji
`test/uji-boot-galat.mjs` (13 cek), termasuk pembanding yang membuktikan bentuk lama keluar kode 0.
Laporan: `artifacts/2026-12-12-boot-mati-diam-diam.md`.

## 2026-12-12 — "Pengeluaran terbesar" dihitung dari uang yang benar-benar keluar

**Masalah:** dashboard dan rekap periode mengambil "pengeluaran terbesar" dari
`labaRugi().beban_akun`. Laporan laba rugi sengaja hanya memuat akun bertipe **beban** dan
**hpp**. Kategori **Pembelian** dipetakan ke akun 1301 Persediaan yang bertipe **aset**, jadi
pembelian persediaan — uang yang jelas keluar dari kas — tidak pernah muncul. Akibatnya
dashboard berkata "Belum ada pengeluaran bulan ini" padahal kas minus Rp2.977.000.

**Keputusan:** tambah `pengeluaranPeriode()` di `src/buku/laporan.ts`: akun lawan kas dari
jurnal final yang punya baris kas `kredit > debit`, dikelompokkan per akun, urut menurun.
Dashboard dan `rekapPeriode()` memakai fungsi itu.

**Alasan:** pertanyaan "pengeluaran terbesar" adalah pertanyaan tentang **arus kas keluar**, bukan
tentang beban akuntansi. Beban dan hpp hanya sebagian dari uang keluar; pembelian aset juga.
`rekapHarian()` sudah benar sejak awal karena memakai akun lawan kas — fungsi baru ini menyamakan
sumbernya untuk periode.

**Konsekuensi:** jangan mengembalikan blok pengeluaran dashboard ke `beban_akun`, dan jangan
mengubah `labaRugi()` agar memuat akun aset (itu akan merusak laporan laba rugi). Diuji
`test/uji-dashboard.mjs`. Laporan: `artifacts/2026-12-12-dashboard-pengeluaran-persediaan.md`.

## 2026-12-13 — Cermin satu buku tidak boleh memuat baris buku lain

- **Keputusan:** `jurnal_baris` masuk `LEWAT_INDUK` di `src/buku/sheets/sinkron.ts`; tabel yang
  tidak punya `usaha_id` dan tidak punya induk penyaring **dilewati dengan peringatan**; daftar
  putih `TABEL_GLOBAL` hanya memuat `kunci_job`.
- **Alasan:** satu spreadsheet = satu buku. `jurnal_baris` tidak punya kolom `usaha_id`; dulu ia
  tidak terdaftar sebagai tabel anak, sehingga jatuh ke cabang "semua baris" dan seluruh baris
  jurnal dari **semua buku** ikut tertulis. Saat sheet dipulihkan, `PRAGMA foreign_key_check`
  menemukan induknya tidak ada dan pemulihan ditolak ("melanggar relasi antar tabel") padahal
  pemilik tidak menyentuh apa pun. Itu juga sebabnya angka "16 baris" muncul: buku lain punya 16
  baris jurnal.
- **Konsekuensi:** tabel baru yang tidak punya `usaha_id` **wajib** didaftarkan di `LEWAT_INDUK`
  (kalau punya induk) atau di `TABEL_GLOBAL` (kalau benar-benar global). Kalau lupa, tabelnya
  dilewati dan muncul peringatan `[sheets] lewati tabel ...`, bukan diam-diam menulis data asing.
- **Pemulihan sheet lama:** sheet yang sudah terlanjur berisi baris buku lain tetap bisa dipulihkan.
  Baris anak yang induknya tidak ada di sheet **dibuang dan dilaporkan**, bukan membatalkan seluruh
  pemulihan. Pagarnya bukan lagi sidik (sidik Status versi lama ikut menghitung baris yatim), tapi
  hitungan: jumlah baris `_data` sebelum dibersihkan harus sama dengan `jumlah_baris_data`, dan
  jumlah `jurnal` harus sama dengan `jumlah_jurnal`. Baris sah yang hilang tetap ditolak.
- Diuji bagian 14 dan 15 `test/uji-sheets.mjs`. Laporan:
  `artifacts/2026-12-13-cermin-jurnal-baris-buku-lain.md`.

## 2026-12-13 — Satu spreadsheet boleh memuat beberapa buku: tab per buku

- **Keputusan:** setiap buku menulis ke tab sendiri bernama `_data#<id>`, `Buku#<id>`,
  `Rekap#<id>`, `Status#<id>`, ditambah satu tab `Daftar` (peta id -> nama/pemilik/tipe/waktu).
  Tab format lama (`_data`, `Buku`, `Rekap`, `Status`) **dipindahnamakan** otomatis, bukan
  diduplikasi.
- **Alasan:** `BUKU_SHEETS_ID` memaksa semua buku menulis ke satu spreadsheet, sedangkan
  `tulisTab()` mengosongkan seluruh tab. Buku kedua menimpa cermin buku pertama. Pemisahan per
  spreadsheet tidak mungkin di panel ini karena service account tidak punya kuota Drive
  (`storageQuotaExceeded`). Id buku dipakai, bukan nama, karena nama bisa diubah/diisi spasi/bentrok.
- **Pagar migrasi:** pemilik tab lama dibaca dari isinya (`usaha_id` di `Status`, baris `usaha` di
  `_data`). Tab lama hanya dipindahnamakan kalau pemiliknya **pasti** buku yang sedang disinkronkan.
  Tab milik buku lain, berisi beberapa buku, atau tidak terbaca **dibiarkan utuh** — lebih baik ada
  tab sisa yang tidak dipakai daripada salinan sebuah buku ditimpa buku lain.
- **Konsekuensi:** `Status#<id>` tetap ditulis paling akhir per buku. `Daftar` ditulis paling akhir
  sekali lagi setelah semua tab buku itu selesai. Pemulihan otomatis saat boot membaca `Daftar`
  untuk tahu ada berapa buku; tanpa `Daftar` (sheet versi lama) jatuh ke `pulihkanSheetLama()`.
- **Pemulihan multi-buku:** `terapkanPulihSheet()` menerima `number | number[]`; satu buku yang
  sheetnya tidak lengkap dilewati dan dilaporkan, buku lain tetap dipulihkan. Batas praktis: 10 juta
  sel per spreadsheet, cukup untuk ~5–10 buku.
- Diuji bagian 16 `test/uji-sheets.mjs` (131 cek) dan `test/uji-auto-pulih.mjs` (41 cek). Laporan:
  `artifacts/2026-12-13-tab-per-buku.md`.

## 2026-12-18 — Upgrade ke Flue 3 di branch sendiri

- **Keputusan:** app naik dari Flue 2.3.1 ke `3.0.0-beta.4` di branch `upgrade-flue3`. `main`
  tetap v2.3.1 dan **tidak** disentuh selama upgrade.
- **Alasan:** v2.3.1 sudah terbukti jalan di panel. Upgrade menyentuh 54 berkas + seluruh cara
  kerja framework (penyimpanan percakapan, bentuk hasil tool, event galat, SDK klien). Kalau
  dikerjakan langsung di `main`, jalan pulang hilang. Dengan branch, batal = `git switch main`.
- **Konsekuensi:** dua versi hidup berdampingan; dokumen harus menyebut branch. Riwayat percakapan
  `flue.db` Flue 2 **tidak terbaca** di v3 (format berubah) — data lama dibiarkan di disk, bot
  mulai dari riwayat kosong. Memori (`agent.db`) dan pembukuan (`pembukuan.db` + Sheets) tidak
  terpengaruh.
- **Kalau dibalik:** `git switch main` + `cmd /c sync.cmd` + `npx vite build`.

## 2026-12-18 — `data/agents/` sengaja TIDAK ikut paket backup

- **Keputusan:** `daftarDb()` hanya `agent` + `pembukuan`; riwayat percakapan Flue 3
  (`data/agents/`, satu berkas per percakapan) tidak disalin ke `.abk`.
- **Alasan:** paket `.abk` dikirim lewat WhatsApp (maks 20 MB); ratusan berkas percakapan akan
  membengkakkan paket tanpa menambah nilai pemulihan — yang tidak bisa dibangun ulang hanyalah
  **ingatan** (fakta, pengingat, nama bot) dan **pembukuan**. Pembukuan sudah punya cermin Google
  Sheets + `.xlsx` harian.
- **Konsekuensi:** kalau disk server hilang, riwayat percakapan hilang. Disebut tegas di
  `artifacts/2026-12-18-upgrade-flue3.md` §5 dan `HANDOFF.md`.
- **Kalau dibalik:** tambahkan penyalinan folder (bukan satu DB) di `paket.ts` + perlakuan khusus
  di `pulihkan-boot.mjs`, dan siap-siap paket membesar.

## 2026-12-18 — Galat per-tool dibungkus sendiri (`jagaTool`)

- **Keputusan:** setiap tool dibungkus `jagaTool()` sebelum `useTool()`, bukan membuang fitur
  riwayat galat tool.
- **Alasan:** Flue 3 menghapus `observe()`; `onReport()` **tidak** melaporkan tool yang melempar
  galat biasa (hanya `cancel` dan pelanggaran structured output di `harness/tool.js:828`).
  Tanpa pembungkus, `lihat_galat` kehilangan seluruh riwayat galat tool — justru yang paling
  berguna saat memeriksa masalah di panel.
- **Konsekuensi:** satu pembungkus tipis di jalur semua tool; galat tetap dilempar ulang (perilaku
  tidak berubah), `assertKnownKeys` tetap lolos karena kunci tidak bertambah.
- **Kalau dibalik:** hapus `pasangTool()` -> `useTool()` dan terima hilangnya riwayat galat tool.

## 2026-12-18 — Update deploy lewat branch `deploy`, ditarik HANYA saat diminta

- **Keputusan:** `buat-deploy.ps1` merakit branch `deploy` (112 berkas: 9 berkas root + `src/` +
  `dist/` + catatan) lalu push. Server menariknya **hanya** kalau ada `data/ctl/update.json`,
  lalu berkas itu diganti nama dan hasilnya ditulis ke `data/ctl/update-hasil.json`.
- **Alasan:** Pterodactyl tidak punya fitur "connect to GitHub"; auto-pull di egg hanyalah satu
  baris startup command, dan startup command di panel ini terkunci. Penarikan karena itu lewat
  `boot.mjs` milik kita (image `yolks:nodejs_26` sudah berisi `git`). Tidak ditarik tiap boot
  karena bot ini melayani klien: satu rilis buruk akan mematikan bot, dan bot tidak bisa
  memperbaiki dirinya sendiri karena kodenya yang rusak.
- **Konsekuensi:** `dist/` **wajib** di-commit ke branch `deploy` (server tidak bisa build).
  Pemasangan pertama tetap manual sekali: server harus sudah punya `boot.mjs` berisi logika ini
  sebelum bisa menarik apa pun. Kalau rilis mengubah `boot.mjs`, perlu restart dua kali.
  Repo harus publik (tidak ada token di server).
- **Kenapa aman:** `reset --hard` hanya menyentuh berkas yang dilacak, dan branch `deploy` tidak
  pernah memuat `data/`, `auth_state/`, `.env`, `logs/`, `node_modules/`. Tidak ada `git clean`.
  Kalau `fetch` gagal, commit lama dipulihkan dan bot jalan dengan versi lama.
- **Kalau dibalik:** hapus pemanggilan `tarikUpdateAman()` di `boot.mjs`; `pack.cmd` + upload zip
  tetap jalan penuh tanpa bergantung pada git.

## Prinsip tetap

- **Tanpa bot logic:** tidak ada parsing command, keyword routing, template, menu bernomor.
  Model yang memutuskan; kode hanya transport.
- **Sesi percakapan** disimpan di `data/agents/` (Flue 3, SQLite satu berkas per percakapan),
  bukan in-memory. Restart tidak menghapus konteks agent. Sebelumnya (sampai 2026-12-02)
  in-memory; lalu `data/flue.db` (Flue 2).
- **`auth_state/` + `data/`** adalah state yang harus dijaga; backup rutin keduanya.
- **Satu perubahan satu tujuan**; review `git diff -- flue/apps/agent` sebelum upload.
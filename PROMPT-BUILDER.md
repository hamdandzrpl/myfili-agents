# Prompt untuk builder — satu sesi, tiga tahap

Salin seluruh blok di bagian **"Prompt"** di bawah ini, tempel ke sesi builder baru.
Tidak perlu menambahkan apa pun.

**Ringkasnya:** satu sesi builder, satu prompt. Di dalamnya ada tiga tahap dengan titik
berhenti — builder boleh menyelesaikan ketiganya kalau lancar, dan berhenti setelah Tahap 1
kalau sudah terlalu panjang atau ada uji yang gagal. Itu bukan kegagalan.

| Tahap | Isi | Jam | Risiko |
|---|---|---|---|
| 1 | `M1` `M2` `R1` `R2` `R3` `G2` + 3 baris instruksi | ±4 | rendah, tanpa migrasi |
| 2 | `G1a` `G1b` `G1c` (gaya bicara) | ±1 | sangat rendah |
| 3 | `S1` (pesan suara Groq) | ±2 | **paling tinggi** — butuh kunci & nama model |

Tahap 3 paling akhir justru karena itu: kalau gagal, Tahap 1 dan 2 sudah aman dan bisa
di-deploy.

---

## Prompt

```
Kamu bekerja di repo myfili-agents. Baca dulu, berurutan:
- AGENTS.md
- README.md
- pembahasan1.md bagian 15, 16, dan 17 (bagian 17.1 adalah tugasmu)
- docs/RULES.md

Kerjakan dari flue/apps/agent/ (semua path di bawah relatif terhadap folder itu).
Build dan uji dijalankan di sandbox/ lewat sync.cmd, sesuai AGENTS.md.

Kerjakan tiga tahap berurutan. Setelah SETIAP tahap: sync.cmd, npx vite build, jalankan
uji tahap itu, lalu suite penuh sekali. Kalau suite gagal, perbaiki dulu sebelum lanjut
ke tahap berikutnya. Jangan menumpuk dua tahap dalam satu build yang belum lulus uji.

Berkas yang boleh dibuka dan diubah (jangan menyentuh yang lain):
- src/buku/format.ts            (fungsi catatanSaldoMinus)
- src/buku/laporan.ts           (pasang catatan di saldoKas, rekapHarian, rekapPeriode)
- src/buku/administrasi.ts      (fungsi sesuaikanSaldo + saran di periksaBuku)
- src/buku/ekspor/dashboard.ts  (label pendek di kartu Kas)
- src/tools/buku.ts             (field saran di catat_transaksi & catat_penjualan)
- src/tools/buku-admin.ts       (tool sesuaikan_saldo, pagar penerima jadwalkan_laporan,
                                 field saran di periksa_buku)
- src/agents/instruksi-buku.ts  (baris R3 + blok contoh nada + daftar emoji)
- src/provider.ts               (samplingParams temperature)
- src/channels/suara.ts         (BARU, tahap 3)
- src/channels/whatsapp.ts      (satu cabang audioMessage, tahap 3)
- .env.example                  (env baru)
- test/uji-saldo-minus.mjs      (BARU)
- test/uji-sesuaikan-saldo.mjs  (BARU)
- test/uji-suara.mjs            (BARU, tahap 3)
- test/jalankan-semua-uji.cmd   (daftarkan uji baru)

JANGAN: ubah db.ts, menambah kolom, menambah migrasi, menambah akun COA, npm install,
mengubah node_modules, atau membuat tool selain sesuaikan_saldo.

=========================================================================
TAHAP 1 — "jangan panik" (±4 jam, tanpa migrasi)
=========================================================================

M1. Satu fungsi catatanSaldoMinus(total) yang mengembalikan kalimat penjelasan HANYA
kalau total < 0. Isinya: minus berarti pengeluaran yang TERCATAT lebih besar daripada
uang masuk yang TERCATAT, bukan berarti uangnya habis; biasanya karena saldo awal belum
dicatat atau pembelian kredit dicatat sebagai pengeluaran tunai. Pasang di saldoKas,
rekapHarian, dan rekapPeriode (gabungkan ke field teks yang sudah ada; jangan ubah tipe
kembalian yang sudah dipakai tool). Untuk ekspor/dashboard.ts cukup label pendek
"Kas minus - cek saldo awal" di kartu Kas, bukan paragraf.

M2. Kalau pengeluaran dicatat sementara belum ada jurnal saldo_awal, tambahkan field
saran di hasil catat_transaksi dan catat_penjualan. Cek lewat kunci_unik = 'saldo_awal'.
Tampil sekali, jangan diulang di setiap transaksi berikutnya.

R1. Tool baru sesuaikan_saldo, HANYA pemilik (konteksPemilik).
Input: akun_kas (opsional), jumlah_sebenarnya (wajib), sebab (modal|pendapatan|beban|
prive, wajib), tanggal (opsional, default hari ini), catatan (opsional).
Cara kerja:
  - baca saldo akun kas itu sampai tanggal yang diminta (saldoAkun di laporan.ts)
  - selisih = jumlah_sebenarnya - saldo_catatan; kalau 0 -> tolak, tidak ada yang
    perlu disesuaikan
  - tulis SATU jurnal jenis 'umum' lewat postingJurnal (kunci unik opsional, jangan
    pakai 'saldo_awal' karena kunci itu sekali pakai)
  - arah baris mengikuti sebab, BUKAN ditebak:
      selisih > 0 dan sebab modal      -> Kas D / Modal (3101) K
      selisih > 0 dan sebab pendapatan -> Kas D / Pendapatan Lain-lain (4103) K
      selisih < 0 dan sebab beban      -> Beban Lain-lain (6199) D / Kas K
      selisih < 0 dan sebab prive      -> Prive (3102) D / Kas K
  - kombinasi arah dan sebab yang tidak masuk akal (mis. selisih > 0 dengan sebab
    beban) harus DITOLAK dengan pesan jelas, bukan diam-diam dibalik
  - periode tertutup otomatis ditolak oleh postingJurnal; jangan menembusnya
Keluaran menyebut: saldo catatan, saldo sebenarnya, selisih, nomor jurnal, dan satu
kalimat bahwa laporan bulan-bulan sebelumnya TIDAK berubah.

R2. Temuan saldo_negatif di periksa_buku dapat field saran yang mengarahkan ke
sesuaikan_saldo dan menyarankan menghitung uang hari ini, bukan mengingat masa lalu.
Temuan lain boleh dapat saran kalau memang ada tindakan jelas; jangan mengarang.

R3. Tiga baris di instruksi-buku.ts:
  - Kalau saldo terlihat aneh, jangan tanya saldo tanggal lampau. Tanya berapa uang di
    kas dan rekening SEKARANG.
  - Jangan menyuruh user mengingat masa lalu dan jangan menebak angka untuknya.
  - Sebut bahwa penyesuaian hanya memperbaiki hitungan mulai hari ini; laporan lama
    tidak berubah. Jangan menjanjikan laporan lama jadi benar.

G2. Di jadwalkan_laporan, tolak penerima yang bukan pemilik/admin, KECUALI jenis
rekap_harian. Alasan: pengingat_absensi menyebut nama karyawan lain yang belum absen,
dan rekap gaji memuat gaji orang lain. Pesan penolakan menyebut bahwa data itu tidak
boleh dikirim ke nomor karyawan. Jangan menolak kalau penerima kosong (berarti pemilik).
Cek peran penerima lewat daftarPengguna(usaha_id) di src/buku/pengguna.ts (baris 138);
penerima yang belum terdaftar sama sekali juga ditolak, karena itu bukan pemilik/admin.

Instruksi tambahan (2 baris):
  - Bot tidak pernah memulai chat ke karyawan. Jangan bilang akan menghubungi atau
    mengabari karyawan. Satu-satunya kiriman ke karyawan adalah kirim_slip, dan itu
    pun atas perintah pemilik.
  - Kalau karyawan belum punya nomor atau belum terverifikasi, cukup sebut itu sebagai
    fakta. Jangan menawarkan "nanti saya kabari".

Uji tahap 1:
  test/uji-saldo-minus.mjs
    - total kas minus -> teks laporan memuat kalimat penjelasan
    - total kas normal -> kalimat itu TIDAK ada
    - pengeluaran tanpa saldo awal -> field saran muncul
    - pengeluaran kedua -> saran tidak diulang
  test/uji-sesuaikan-saldo.mjs
    - selisih positif sebab modal -> Kas bertambah, Modal bertambah, neraca balance
    - selisih negatif sebab beban -> Kas berkurang, Beban bertambah, neraca balance
    - selisih positif sebab pendapatan -> Pendapatan Lain-lain bertambah
    - selisih negatif sebab prive -> Prive bertambah
    - selisih nol -> ditolak
    - arah dan sebab tidak cocok -> ditolak
    - periode tertutup -> ditolak
    - peran admin -> ditolak
    - laporan bulan sebelumnya tidak berubah setelah penyesuaian
  uji jadwal: penerima karyawan untuk pengingat_absensi -> ditolak;
              penerima admin untuk rekap_harian -> diterima

=========================================================================
TAHAP 2 — "gaya bicara" (±1 jam)
=========================================================================

G1a. Di src/provider.ts, tambahkan samplingParams pada definisi model:
       samplingParams: { temperature: Number(process.env.CUSTOM_TEMPERATURE ?? 0.9) }
     Jangan mengubah field lain. Kalau CUSTOM_TEMPERATURE bukan angka, pakai 0.9.

G1b. Di instruksi-buku.ts, tambahkan blok "Contoh nada" berisi 3 contoh kalimat pendek
     (konfirmasi pencatatan, penjelasan saldo minus, ringkasan rekap). Tandai jelas
     bahwa itu contoh POLA, bukan untuk disalin. Tujuannya supaya emoji yang sudah
     diizinkan tidak tenggelam di antara larangan.

G1c. Sebut 6-8 emoji yang boleh dipakai: 🙂 👍 ✅ 📝 💰 ⚠️ 🙏.
     Larangan lama TETAP: emoji di angka, nama berkas, dan saat menyampaikan galat
     serius. Jangan melonggarkan tiga larangan itu.

Jangan menghapus aturan yang sudah ada. Tahap ini hanya menambah dan menyeimbangkan,
bukan menulis ulang instruksi.

Uji tahap 2:
  - CUSTOM_TEMPERATURE terbaca (0.9 default, nilai env dipakai)
  - instruksi masih memuat larangan emoji di angka dan galat serius
  - suite penuh tetap lulus

=========================================================================
TAHAP 3 — "pesan suara" (±2 jam) — OPSIONAL
=========================================================================

Prasyarat: GROQ_API_KEY ada di .env DAN nama model STT disalin dari console Groq.
Kalau salah satu belum ada, LEWATI tahap ini dan laporkan bahwa tahap 3 ditunda.
Jangan mengarang nama model.

S1. Modul baru src/channels/suara.ts dengan satu fungsi transkripSuara(buffer, mime).
    - pakai fetch + FormData + Blob bawaan Node 22; TIDAK perlu npm install
    - kirim ke endpoint transkripsi Groq, model dari STT_MODEL
    - batas waktu 45 detik, batas ukuran dari STT_MAKS_MB (default 16)
    - kembalikan { ok, teks?, alasan? }; jangan melempar ke pemanggil

Di whatsapp.ts, SEBELUM baris yang membuang pesan tanpa teks
(if (!isiPesan && lampiran.length === 0) return;):
    - kalau ada audioMessage: unduh lewat downloadMediaMessage (pola sama dengan
      lampiranGambar), lalu transkrip
    - berhasil -> tempel ke body sebagai: (pesan suara: "hasil transkrip")
    - gagal atau STT_ENABLED mati -> isiPesan diisi satu kalimat sopan supaya bot
      TIDAK diam. Contoh: "Suaranya belum bisa saya dengar. Coba kirim ulang atau
      ketik saja."
    - jangan meneruskan buffer audio ke model sebagai lampiran

Env baru di .env.example: STT_ENABLED=false, GROQ_API_KEY=, STT_MODEL=, STT_MAKS_MB=16,
CUSTOM_TEMPERATURE=0.9

Uji tahap 3 (test/uji-suara.mjs):
  - STT_ENABLED mati -> balasan sopan, bukan diam
  - transkripsi gagal -> balasan sopan
  - transkripsi berhasil -> body memuat (pesan suara: "...")
  - berkas melebihi STT_MAKS_MB -> ditolak dengan pesan, bukan crash

=========================================================================
PENUTUP
=========================================================================

Setelah selesai, laporkan apa adanya:
- jumlah cek lulus / gagal / dilewati dari suite penuh
- tahap mana yang selesai, tahap mana yang ditunda dan kenapa
- berkas yang berubah (git diff --stat -- flue/apps/agent)
- satu paragraf: apa yang belum diuji di panel/WhatsApp sungguhan

Jangan pakai pack.cmd kalau suite belum lulus. Jangan klaim jalan di server.
```

---

## Kalau mau lebih pendek

Kalau ingin satu build kecil saja, potong blok di atas dan ambil **hanya Tahap 1**. Itu bagian
yang paling terasa ke user (±4 jam). Tahap 2 dan 3 bisa sesi berikutnya tanpa mengubah apa pun
dari Tahap 1.

## Sebelum builder mulai

- `node_modules` **tidak** ada di repo. Builder perlu `cmd /c sync.cmd` lalu
  `npm install --ignore-scripts` di `sandbox/` — itu perlu izin pemilik.
- `sandbox/.env` harus dibuat dari `flue/apps/agent/.env.example`.
- Baseline uji terakhir: **1936 cek / 0 gagal / 6 dilewati**. Kalau angka itu berubah sebelum
  Tahap 1 dimulai, ada yang salah di lingkungan, bukan di kode.

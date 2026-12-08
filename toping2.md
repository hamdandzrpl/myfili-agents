# toping2.md — Tiga pekerjaan: data versi baru, izin chat 3 nomor, autobackup hemat

Dokumen ini **rencana**, bukan laporan pekerjaan. Tidak ada satu baris kode yang diubah saat
dokumen ini ditulis. Semua angka di bawah berasal dari pemeriksaan langsung berkas di workspace
dan di `C:\Users\ACER\Downloads` pada 2026-12-08.

---

## 0. Ringkasan

1. **Bagian A** — kode sekarang sudah bisa memakai data "versi baru" (paket backup 7 Desember
   yang skemanya 5), dan itu **sudah saya buktikan hari ini** dengan memigrasikan salinan
   database aslinya: semua baris utuh. Yang belum: paket terbaru dari panel (yang katanya sudah
   ada 2 karyawan) belum ada di komputer ini, jadi data lokal masih ketinggalan satu langkah.
2. **Bagian B** — memasang **pintu izin chat**: hanya 3 nomor yang boleh bicara dengan AI
   (2 slot baru yang opsional + nomor dev yang sudah ada). Nomor lain tidak bisa chat sama
   sekali, tidak memakai kuota model, dan tidak membuat centang biru.
3. **Bagian C** — autobackup diubah jadi **"cek dulu, baru backup"**: setiap jadwal tiba, sistem
   memeriksa apakah **data usaha** berubah. Tidak berubah → **tidak ada berkas dibuat, tidak ada
   kabar dikirim, nol kuota**. Ada jaring pengaman: tetap dibuat satu paket kalau sudah lewat
   24 jam tanpa perubahan.
4. **Bagian D** — jawaban atas "kok 300 KB jadi 500 KB". Sudah saya ukur: **data pembukuan Anda
   tidak bertambah satu byte pun.** Yang membengkak adalah riwayat obrolan dan gambar, bukan
   transaksi.

---

## 1. Apa yang saya periksa (bukti, bukan dugaan)

| Yang diperiksa | Hasil |
|---|---|
| `backup-ringkas-20261207-180029.abk` (560.453 byte, dibuat 7 Des 18:00 WIB) | Bisa dibuka. Isi: `agent.db` 167.936 B, `pembukuan.db` 258.048 B, `flue.db` 1.855.488 B. Manifest: `versi_paket 1`, `skema.pembukuan = 5` |
| Isi `pembukuan.db` paket itu | 1 usaha ("Pertanian Udin", pemilik `628119356210`), **7 jurnal**, 14 baris jurnal, 37 akun, 1 pengguna (pemilik). **0 karyawan, 0 payroll, 0 absensi** |
| Skema kode sekarang | `VERSI_SKEMA = 6` (`src/buku/db.ts`), `VERSI_SKEMA_APLIKASI = 6` (`src/backup/paket.ts`) |
| Uji migrasi v5 → v6 pada salinan paket asli (dijalankan hari ini) | **SEBELUM**: v5, 1 usaha / 7 jurnal / 14 baris / 37 akun, kolom `kena_bpjs` belum ada. **SESUDAH**: v6, **angka sama persis**, kolom `kena_bpjs` + `tunjangan_harian` bertambah |
| `Rekap-Gaji_2026-12_Pertanian-Udin.xlsx` (7 Des 19:43) | Berisi **2 karyawan (Budi, Joko)**, total bruto Rp4.639.032, potongan Rp153.161, neto Rp4.485.871, status **PRATINJAU**, belum difinalkan |
| Kode sekarang: jumlah tool | `buku.ts` 16, `gaji.ts` 18, `buku-admin.ts` 18 → **52 tool** |
| Folder `..\agent pembukuan` (versi lama, 1 Des) | Sistem **lain**: data JSON (`books/*.json`, 48 transaksi + 7 kebun, bon, 10 struk JPG, log obrolan). Tidak dibaca oleh app Flue sekarang |

### Arti dari temuan itu

- **Kabar baik:** paket data 7 Desember **tidak akan ditolak** saat dipulihkan. Pemeriksaan di
  `src/backup/pulihkan.ts` hanya menolak paket yang skemanya **lebih baru** dari aplikasi
  (`skemaPaket > VERSI_SKEMA_APLIKASI`). Paket skema 5 di aplikasi skema 6 = naik versi otomatis,
  dan itu sudah terbukti tanpa kehilangan satu baris pun.
- **Yang perlu dijelaskan:** file Excel rekap gaji 19:43 menunjukkan panel **sudah** punya
  2 karyawan dan hitungan payroll, sedangkan paket backup terakhir yang kita pegang (18:00)
  masih **0 karyawan**. Kesimpulannya: **data di panel lebih maju daripada paket yang ada di
  komputer ini.** Selama paket terbaru belum diunduh, "menyamakan dengan data versi baru" belum
  bisa tuntas — bukan karena kode, tapi karena berkasnya belum ada di sini.
- **Folder `agent pembukuan` bukan "data versi baru".** Itu aplikasi versi lama dengan bentuk
  penyimpanan berbeda (JSON per buku). Isinya tidak otomatis masuk ke pembukuan Flue. Kalau yang
  dimaksud adalah **memindahkan** 48 transaksi + 7 kebun dari sana, itu pekerjaan tersendiri
  (impor), bukan "menyesuaikan". Lihat bagian 7.

> **Kalau maksud "data versi baru" Anda ternyata hal lain** (misalnya paket `.abk` baru yang
> belum dikirim, atau data dari aplikasi lama yang mau dipindah), cukup bilang satu kalimat dan
> bagian A saya sesuaikan. Bagian B (izin chat) tidak terpengaruh.

---

## 2. Bagian A — menyamakan kode dengan data versi baru

Tujuannya satu: **data terbaru bisa dipakai, dan semua alat untuk data itu benar-benar ada.**

### A1. Yang sudah aman (tidak perlu dikerjakan)

| Hal | Status |
|---|---|
| Paket skema 5 dibuka di aplikasi skema 6 | **terbukti hari ini** (angka baris utuh) |
| Migrasi v5 → v6 berjalan sendiri saat database dibuka | ya — `koneksiBuku()` menjalankan `migrasiUsahaMultiBuku` + `migrasiGajiV6` |
| Migrasi tidak menghapus baris | terbukti: 1 usaha / 7 jurnal / 14 baris / 37 akun tetap |
| Paket yang skemanya **lebih baru** dari aplikasi | ditolak dengan pesan jelas ("Perbarui aplikasi dulu") — ini pagar yang benar, jangan dihapus |

### A2. Yang harus dikerjakan (urut)

1. **Unduh paket terbaru dari panel** (yang memuat 2 karyawan). Caranya lewat chat ke nomor dev:
   minta `backup_paket` mode `ringkas`, lalu berkas `.abk` masuk ke WhatsApp dev. Simpan ke
   `C:\Users\ACER\Downloads`.
2. **Periksa isinya sebelum dipulihkan** (tanpa menyentuh data yang jalan): jalankan pemeriksa
   paket yang sudah dipakai hari ini — hasilnya harus menyebut jumlah `karyawan`, `payroll`,
   `absensi` yang masuk akal (bukan 0).
3. **Pulihkan dua tahap** seperti biasa: `rencana_pulihkan` (lihat pratinjau baris per database)
   → `terapkan_pulihkan` dengan kode 6 angka → restart. Pratinjau inilah yang membedakan paket
   berisi data dari paket kosong.
4. **Cocokkan sesudah pulih**: `status_sistem` + `rekap_periode` + `daftar_karyawan` harus
   menunjukkan angka yang sama dengan paket.
5. **Samakan `.env` panel** dengan `.env.example` yang sekarang. Yang sering tertinggal:
   `STT_ENABLED`, `GROQ_API_KEY`, `STT_MODEL`, `CUSTOM_TEMPERATURE`, `BACKUP_JAM_PAKET`,
   `BACKUP_SIMPAN_RINGKAS`, `JINA_API_KEY`.
6. **Atur frekuensi backup** — baca bagian C dulu. Setelah Bagian C terpasang, setelan yang
   dianjurkan `BACKUP_JAM_PAKET=1` (periksa tiap jam) + `BACKUP_SIMPAN_RINGKAS=72` (simpan
   banyak paket) + `BACKUP_PAKSA_JAM=24` (jaring pengaman). Selama Bagian C **belum** terpasang,
   `BACKUP_JAM_PAKET=1` berarti 24 paket sehari; itu sebabnya riwayat Anda sekarang cuma ~7 jam.

### A3. Checklist "data baru punya alatnya"

Ini daftar yang harus ada di zip dan benar-benar jalan setelah data baru masuk. Semua **sudah
ada di kode**, yang belum adalah pembuktian di panel:

| Fitur | Alat | Bukti lokal |
|---|---|---|
| Gaji lengkap | 18 tool di `src/tools/gaji.ts` | `uji-gaji.mjs`, `e2e-gaji.mjs` |
| Absensi massal (pola / salin bulan lalu) | `catat_absensi` | `uji-absensi-massal.mjs` |
| Upah per jam | tipe `per_jam` | `uji-gaji-paketb.mjs` |
| Saldo minus dijelaskan + `sesuaikan_saldo` | `catat_transaksi`, `sesuaikan_saldo` | `uji-saldo-minus.mjs`, `uji-sesuaikan-saldo.mjs` |
| Pesan suara (STT Groq) | `src/channels/suara.ts` | `uji-suara.mjs` (belum lewat VN asli) |
| Rekap harian terjadwal | `jadwalkan_laporan` + `periksaJadwalBuku` | `uji-jadwal-rekap-gaji.mjs` |

**Jujur:** tidak satu pun di atas terbukti di panel. Yang ada hanya bukti lokal
(**2114 cek / 0 gagal / 6 dilewati**). Jangan ada kalimat "sudah jalan di server" sebelum ada
log panel.

---

## 3. Bagian B — izin chat: 3 nomor, 2 di antaranya baru

### B1. Aturan mainnya (dalam bahasa manusia)

Bayangkan pintu masuk ke AI punya **tiga slot nama tamu**. Kalau sebuah nomor tidak ada di
daftar tamu, pintunya tidak terbuka — bukan "ditolak dengan kalimat", tapi **tidak dilayani**.

| Slot | Env | Wajib? | Isi |
|---|---|---|---|
| 1 | `WA_IZIN_1` | tidak | nomor orang biasa (mis. pemilik usaha) |
| 2 | `WA_IZIN_2` | tidak | nomor orang biasa kedua (mis. pasangan / admin) |
| 3 | `WA_DEV_NUMBER` | **sudah ada** | nomor dev — tetap dapat semua tool admin |

Yang penting: **boleh isi satu saja, boleh dua, boleh tiga.** Mengisi satu slot tidak membuat
slot lain wajib.

### B2. Perilaku yang saya usulkan (perlu persetujuan Anda)

| Keadaan | Perilaku | Alasan |
|---|---|---|
| **Ketiga slot kosong** | bot melayani **semua** nomor + satu baris peringatan di log | supaya deploy baru tidak mengunci Anda sendiri. Sama seperti perilaku hari ini |
| **Minimal satu slot terisi** | hanya nomor di daftar yang dilayani | ini inti fiturnya |
| Nomor **tidak** terdaftar | pesan **tidak** diteruskan ke model, media tidak diunduh, centang biru tidak dikirim. Dibalas **satu kali** per 24 jam: "Nomor ini belum terdaftar di asisten. Hubungi pemilik." | kalau didiamkan total, orang mengira bot rusak. Kalau dibalas tiap pesan, jadi spam dan tetap memakan kuota |
| Nomor tidak terdaftar **mencoba lagi** | diam, hanya dicatat di log (nomor disamarkan) | mencegah loop |
| Nomor dev | selalu boleh, apa pun isi slot 1 & 2 | dev harus selalu bisa masuk untuk memulihkan keadaan |
| Pesan dari grup / status | tetap ditolak seperti sekarang (sudah ada di `identitasPesan`) | tidak berubah |
| Pesan keluar (jadwal, slip, notifikasi) | **tidak** terpengaruh | izin hanya untuk pesan masuk |

**Satu hal yang saya sengaja TIDAK masukkan di putaran pertama:** pemberitahuan ke dev tiap ada
nomor asing mencoba. Alasannya: setiap pemberitahuan memakai kuota WhatsApp dan menambah satu
jalur yang harus diuji. Cukup log di server — kalau nanti Anda merasa perlu tahu langsung, itu
tambahan kecil dan bisa dikerjakan terpisah.

**Poin yang perlu Anda putuskan** (default saya: seperti tabel di atas):
- Kalau semua slot kosong, apakah bot **terbuka untuk semua** (default saya) atau **menolak
  semua**? Menolak semua lebih aman tapi berisiko mengunci diri sendiri setelah upload.
- Nomor tak dikenal dibalas sekali, atau **diam total**?

### B3. Kenapa gerbangnya di pintu masuk, bukan di instruksi model

Sekarang pesan masuk lewat satu pintu: `teruskan()` di `src/channels/whatsapp.ts`. Di situ
identitas nomor sudah dinormalkan (`identitasPesan`: LID WhatsApp diubah jadi nomor telepon
lewat `senderPn`). Gerbang dipasang **tepat setelah** identitas diketahui dan **sebelum**:

- mengunduh gambar / dokumen / voice note (hemat kuota & disk),
- menyimpan arsip percakapan,
- memanggil model (hemat token — ini yang Anda bayar),
- mengirim centang biru (`readMessages`).

Kalau gerbangnya ditaruh di instruksi model, nomornya **tetap** memakai kuota model dan tetap
masuk riwayat. Itu bukan izin, itu sekadar sopan santun. Jadi: **satu gerbang di transport.**

Catatan penting yang harus ikut dikerjakan: route `/agents/agent` bisa dipanggil langsung lewat
HTTP kalau `AGENT_TOKEN` kosong (sekarang kosong). Izin chat tidak menutup lubang itu. Solusinya
**tanpa kode**: isi `AGENT_TOKEN` di `.env` panel.

### B4. Berkas yang disentuh

| Berkas | Perubahan |
|---|---|
| `src/izin.ts` (**baru**) | `nomorIzin()` (baca 3 env, normalkan), `bolehChat(jid)`, `ringkasIzin()` untuk log, `pesanPenolakan()` |
| `src/channels/whatsapp.ts` | satu pemeriksaan di `teruskan()` setelah `identitasPesan`; balasan penolakan lewat antrean kirim yang sudah ada |
| `src/notifikasi.ts` | `logFitur()` menambah `IZIN=<jumlah>`; satu baris `[izin]` saat boot |
| `.env.example` | dua baris baru `WA_IZIN_1` / `WA_IZIN_2` (kosong, dengan komentar) |
| `pack-upload.ps1` | `BACA-INI.txt` bagian env menyebut dua baris baru |
| `test/uji-izin-chat.mjs` (**baru**) | uji perilaku tabel B2 |
| `test/jalankan-semua-uji.cmd` | mendaftarkan uji baru |
| `src/devtools/status.ts` | nama env baru masuk `ENV_DIPANTAU` (hanya "terisi/kosong") |
| `docs/STATUS.md`, `AGENTS.md` | daftar env + kondisi app |

**Tidak** mengubah skema database, tidak menambah dependency, tidak menyentuh `node_modules`.

### B5. Uji yang wajib ada (dan wajib lulus)

| Uji | Yang dibuktikan |
|---|---|
| ketiga env kosong | semua nomor dilayani (perilaku lama tidak berubah) |
| hanya `WA_IZIN_1` | nomor itu boleh, nomor lain ditolak |
| hanya `WA_IZIN_2` | idem, slot 1 kosong tidak bikin error |
| hanya `WA_DEV_NUMBER` | dev boleh, nomor lain ditolak |
| `WA_IZIN_1` + `WA_DEV_NUMBER` | dua-duanya boleh |
| nomor ditulis `0812...` / `+62 812-...` / JID penuh | semuanya dinormalkan ke `62812...` dan cocok |
| LID (`<angka>@lid`) dengan `senderPn` | cocok ke nomor asli, bukan ditolak karena bentuk LID |
| nomor ditolak | **tidak** memanggil model, **tidak** menyimpan arsip, **tidak** `readMessages` |
| nomor ditolak mengirim 2 pesan | hanya **satu** balasan penolakan (jendela 24 jam) |
| grup & status | tetap ditolak |
| pesan keluar ke nomor non-izin | tetap terkirim (jadwal/slip tidak rusak) |

Tambahan: `uji-jid-lid.mjs` dan `uji-panel.mjs` **harus tetap lulus** (regresi).

### B6. Risiko dan cara menutupnya

| Risiko | Cara menutup |
|---|---|
| Salah ketik nomor di `.env` → pemilik terkunci | log boot mencetak `[izin] 2 nomor diizinkan (slot 1, dev)` **tanpa** nomor utuh; kalau 0, peringatan besar. Uji dulu di lokal sebelum upload |
| Nomor karyawan ikut terkunci padahal butuh `verifikasi_karyawan` | slot 2 disediakan untuk itu. Kalau nanti butuh lebih dari 2, itu perubahan kecil (tambah slot 3) — jangan sekarang |
| Balasan penolakan jadi spam | satu per 24 jam per nomor + diam sesudahnya |
| Data lama hilang saat pulihkan | pratinjau `rencana_pulihkan` wajib dibaca dulu; data lama otomatis dipindah ke `data.sebelum-pulih-<stamp>/` |
| Sisa: route HTTP terbuka | isi `AGENT_TOKEN` (env saja) |

---

## 4. Bagian C — autobackup "cek dulu, baru backup"

### C1. Masalahnya sekarang

Yang jalan sekarang: tiap jam (kalau `BACKUP_JAM_PAKET=1`) **selalu** dibuat paket baru, apa pun
isinya. Hasilnya seperti yang Anda alami: 7 paket berisi data yang hampir sama, ukurannya besar,
dan yang terkirim ke WhatsApp pun berkas yang isinya nyaris tidak berubah.

### C2. Yang Anda minta (dan yang saya usulkan)

Yang diperiksa sidik hanya job **`backup-harian`** (paket ringkas). Job lain tidak disentuh.

| Waktu | Perilaku baru |
|---|---|
| Setiap kali jadwal `backup-harian` tiba (mis. tiap jam kalau `BACKUP_JAM_PAKET=1`, atau 02:00 kalau `24`) | **periksa sidik data** dulu. Tidak ada perubahan → **tidak buat berkas, tidak kirim kabar, nol kuota**. Log satu baris: `[backup] backup-harian dilewati: tidak_ada_perubahan` |
| Jadwal tiba, **ada** perubahan | buat **satu** paket ringkas, verifikasi, lalu antrekan kirim seperti sekarang |
| Perubahan yang **hanya** obrolan biasa | **tidak** dihitung sebagai perubahan data (lihat C4) — kalau dihitung, tiap sapaan "halo" akan memicu backup |
| Tidak ada perubahan lebih lama dari `BACKUP_PAKSA_JAM` (default 24 jam) | tetap dibuat **satu** paket sebagai jaring pengaman |
| `backup-mingguan` / `backup-bulanan` (mode `lengkap`) | **tidak** ikut aturan ini — selalu dibuat seperti sekarang |
| `rawat-backup` dan `backup-kirim` | tidak berubah sama sekali |

Kalau tidak ada paket baru, job `backup-kirim` juga tidak mengirim apa pun — aturannya sudah ada
di `kirim-berkala.ts` ("tanpa paket baru = nol pesan"). Jadi bagian kirim **tidak perlu diubah**.

Satu detail urutan yang penting: pemeriksaan sidik harus dilakukan **sebelum** pemeriksaan sisa
disk (`SISA_DISK_MINIMUM`). Kalau tidak, saat disk menipis Anda akan dapat peringatan
"[BACKUP] dibatalkan: sisa disk ..." setiap jam padahal memang tidak ada data baru yang perlu
dibackup. Urutan: `rawat-backup` → `backup-kirim` → **cek sidik** → cek disk → buat paket.

### C3. Bagaimana "ada perubahan" diukur

Bukan dari jam berkas (jam berkas berubah terus karena WhatsApp menulis ke database). Yang dipakai
**sidik isi**: untuk tiap tabel dihitung `jumlah baris` + `id terbesar`, lalu digabung dan di-hash
jadi satu teks pendek. Biayanya beberapa `COUNT(*)` pada tabel kecil — jauh lebih murah daripada
menulis lalu mengenkripsi paket 500 KB.

| Database | Tabel yang dihitung |
|---|---|
| `pembukuan.db` | `usaha`, `buku_aktif`, `pengguna`, `akun`, `kategori`, `jurnal`, `jurnal_baris`, `audit`, `periode`, `pengaturan`, `jadwal_buku`, `karyawan`, `komponen_gaji`, `absensi`, `pinjaman`, `payroll`, `payroll_baris`, `faktur` |
| `agent.db` | `profil`, `tugas`, `permintaan` |

**Tabel yang sengaja TIDAK dihitung, dan alasannya** (ini bagian paling penting supaya fiturnya
tidak "menipu diri sendiri"):

| Tabel | Kalau dihitung, apa yang terjadi |
|---|---|
| `flue.db` (semua tabel) | berubah tiap pesan masuk/keluar → backup tiap jam lagi (lihat C4) |
| `agent.db` `arsip` | berubah tiap obrolan → backup tiap jam lagi |
| `agent.db` `outbox` | berubah **karena** backup mengirim kabar → backup memicu backup, berputar terus |
| `agent.db` `kirim`, `backup_terkirim` | sama: ditulis oleh proses backup sendiri |
| `agent.db` `job` | ditulis tiap jam oleh penjadwal (kunci idempotensi) → selalu "berubah" |
| `agent.db` `galat` | galat sesekali akan memicu backup tanpa ada data usaha baru |
| `pembukuan.db` `kunci_job`, `nomor_urut`, `verifikasi_kode` | ditulis oleh proses internal, bukan data usaha |

Cara ini menangkap tiga jenis perubahan sekaligus: **tambah** (jumlah naik), **hapus** (jumlah
turun), dan **id terbesar mundur** (baris dihapus lalu dibuat ulang). Perubahan isi teks tanpa
mengubah jumlah baris **tidak** tertangkap — itu ditutup oleh pagar `BACKUP_PAKSA_JAM` (C2) dan
oleh tool manual `backup_paket` yang selalu membuat paket.

Sidik terakhir disimpan di berkas `data/backup/.sidik.json` (isi: `{ sidik, waktu }`). Berkas
biasa — **bukan** tabel baru, **bukan** migrasi skema. Namanya tidak cocok pola `backup-*` yang
dipakai `daftarPaket()`, jadi tidak pernah dihitung sebagai paket dan tidak pernah kena retensi.
Jalurnya harus mengikuti `opsi.dirTujuan` (bukan hardcode `data/backup/`), supaya uji bisa
memakai folder sementara tanpa menyentuh data asli.

Catatan pemulihan: `pulihkan-boot.mjs` menukar **seluruh** isi `data/`, jadi setelah pemulihan
berkas `.sidik.json` ikut hilang. Itu perilaku yang benar — sesudah pulih, backup berikutnya
langsung membuat paket baru karena dianggap belum pernah ada sidik.

### C4. Kenapa `flue.db` tidak ikut dihitung

`flue.db` adalah riwayat percakapan runtime Flue. Isinya berubah **setiap** kali ada pesan
masuk atau keluar — termasuk sapaan basa-basi. Kalau ikut dihitung, autobackup akan kembali
"selalu backup" seperti sekarang, dan tujuan Anda tidak tercapai. Riwayat obrolan tetap ikut
**tersimpan di dalam paket** kalau paket dibuat; ia hanya tidak dipakai sebagai pemicu.

Kalau Anda ingin riwayat obrolan juga memicu backup, cukup bilang — tapi konsekuensinya
kembali ke "hampir tiap jam ada paket baru".

### C5. Env baru

| Env | Default | Arti |
|---|---|---|
| `BACKUP_HANYA_JIKA_BERUBAH` | `true` | `false` = perilaku lama (selalu backup tiap jadwal) |
| `BACKUP_PAKSA_JAM` | `24` | Umur maksimum backup. Lewat dari ini, paket dibuat walau tidak ada perubahan. Batas 1..168 |

Tanpa mengisi keduanya, perilakunya **berubah** (ini yang Anda minta). Kalau suatu saat ingin
kembali ke perilaku lama, cukup `BACKUP_HANYA_JIKA_BERUBAH=false`.

Catatan penting: dengan fitur ini, `BACKUP_JAM_PAKET=1` jadi **aman dan disarankan** —
pemeriksaan tiap jam, paket hanya saat ada isi baru. Ini sekaligus memperbaiki masalah
"riwayat cuma 7 jam" dari laporan sebelumnya: 7 paket kini mewakili 7 **perubahan nyata**,
bukan 7 jam terakhir.

**Hubungan dua env itu, supaya tidak salah setel:**

| Env | Artinya |
|---|---|
| `BACKUP_JAM_PAKET` | **seberapa sering sistem memeriksa** ("cek ada perubahan atau tidak") |
| `BACKUP_PAKSA_JAM` | **seberapa lama boleh tidak ada backup baru** sebelum dipaksa satu |

Jadi kalau Anda ingin "dicek tiap jam, backup hanya kalau ada data baru", setel
`BACKUP_JAM_PAKET=1` **dan** `BACKUP_PAKSA_JAM=24`. Kalau `BACKUP_JAM_PAKET=24` (sekali sehari
pukul 02:00), pemeriksaannya juga cuma sekali sehari — tidak ada gunanya memeriksa perubahan
kalau pemeriksaannya sendiri jarang.

### C6. Berkas yang disentuh

| Berkas | Perubahan |
|---|---|
| `src/backup/sidik.ts` (**baru**) | `hitungSidik()`, `bacaSidik()`, `tulisSidik()`, `hanyaJikaBerubah()`, `paksaJam()` |
| `src/backup/jadwal.ts` | di `jalankanJobBackup`, **hanya** untuk job ber-mode `ringkas` (`backup-harian`): hitung sidik, bandingkan, lewati dengan alasan `tidak_ada_perubahan`; tulis sidik **hanya setelah paket terverifikasi**. Job `lengkap` (mingguan/bulanan), `rawat-backup`, dan `backup-kirim` tidak disentuh |
| `src/backup/jadwal.ts` | `logKonfigurasiBackup()` menambah `hanya-jika-berubah=ya/tidak, paksa tiap Nh` |
| `src/tools/backup.ts` | **tidak perlu diubah** — `backup_paket` memanggil `buatPaket()` langsung, jadi sudah otomatis melewati cek sidik |
| `.env.example` | dua baris baru + komentar |
| `test/uji-backup-sidik.mjs` (**baru**) | uji perilaku di C7 |

**Tidak** mengubah skema database, tidak menambah dependency.

Sidik terakhir disimpan di berkas `data/backup/.sidik.json` — berkas biasa, bukan tabel baru.
Nama itu tidak cocok pola `backup-*` yang dipakai `daftarPaket()`, jadi tidak akan pernah
dihitung sebagai paket dan tidak pernah dihapus retensi.

### C7. Uji yang wajib ada

| Uji | Yang dibuktikan |
|---|---|
| putaran pertama (belum ada `.sidik.json`) | paket dibuat |
| putaran kedua tanpa perubahan | **tidak ada** berkas baru, **tidak ada** pesan kabar, alasan `tidak_ada_perubahan` |
| tambah 1 baris jurnal | paket dibuat |
| tambah 1 karyawan | paket dibuat |
| paket gagal verifikasi | sidik **tidak** ditulis (percobaan berikutnya tetap jalan) |
| lewat `BACKUP_PAKSA_JAM` tanpa perubahan | paket tetap dibuat |
| `BACKUP_HANYA_JIKA_BERUBAH=false` | selalu membuat paket (perilaku lama) |
| `backup_paket` manual | selalu membuat paket walau sidik sama |
| `.sidik.json` | tidak muncul di `daftarPaket()`, tidak dihapus retensi |
| boot/catch-up dua kali dalam satu slot | hanya satu paket (kunci idempotensi tidak memicu paket kedua) |
| `backup-mingguan` (mode lengkap) | tetap membuat paket tanpa cek sidik |
| retensi (`rawat-backup`) saat job dilewati | paket lama **tidak** ikut terhapus hanya karena job dilewati |
| `pulihkan-boot` menukar `data/` | `.sidik.json` ikut hilang, backup berikutnya membuat paket baru |

**Penting untuk builder:** `test/uji-backup-jadwal.mjs` yang sekarang menganggap `backup-harian`
**selalu** membuat paket. Uji lama itu harus diberi `BACKUP_HANYA_JIKA_BERUBAH=false` atau
menghapus `.sidik.json` di awal, supaya tidak gagal karena alasan yang salah. Jangan mengubah
maksud uji lamanya.

### C8. Yang akan Anda lihat di log sesudah terpasang

Ini cara Anda memastikan fiturnya benar-benar bekerja, tanpa membaca kode:

| Kejadian | Baris log yang muncul |
|---|---|
| boot | `[backup] paket tiap 1 jam (01:00), simpan 72, kirim tiap 2 jam, hanya-jika-berubah=ya, paksa tiap 24h` |
| cek tiap jam, tidak ada data baru | `[backup] backup-harian dilewati: tidak_ada_perubahan` |
| ada transaksi baru lalu cek jalan | `[backup] backup-harian ok: backup-ringkas-20261209-140012.abk (561 KB)` |
| 24 jam tanpa perubahan | paket tetap dibuat, lalu log `ok:` seperti biasa |

Kalau Anda melihat `dilewati: tidak_ada_perubahan` **terus-menerus padahal Anda baru mencatat
transaksi**, berarti ada tabel yang belum ikut dihitung — itu bug, bukan perilaku normal. Uji
`uji-backup-sidik.mjs` dirancang untuk menangkapnya sebelum sampai ke panel.

---

## 5. Bagian D — kenapa 300 KB jadi 500 KB

Saya buka dua paket dan mengukur isinya satu per satu. Ini hasilnya:

| Isi paket | 6 Des 14:00 (313 KB) | 7 Des 18:00 (560 KB) | Selisih |
|---|---|---|---|
| `agent.db` | 151.552 B | 167.936 B | +16 KB |
| `pembukuan.db` | 258.048 B | 258.048 B | **+0 B** |
| `flue.db` | 1.044.480 B | 1.855.488 B | **+792 KB** |
| Total mentah | 1,45 MB | 2,28 MB | +811 KB |
| Setelah di-zip+enkripsi | 313 KB | 560 KB | +247 KB |

**Jawabannya: pembukuan Anda sama sekali tidak bertambah.** Database pembukuan **persis sama
ukurannya**, 258.048 byte di kedua paket. Yang bertambah hanya isinya sedikit: 4 → 7 jurnal,
8 → 14 baris jurnal, 9 → 13 baris audit — itu masih di dalam halaman yang sama, jadi ukuran
file tidak naik.

Yang membengkak adalah **`flue.db`, riwayat percakapan**:

| Isi `flue.db` | 6 Des | 7 Des |
|---|---|---|
| Potongan riwayat obrolan (`stream_batches`) | 90 baris | 175 baris |
| Ukuran data obrolan | 540 KB | 1.043 KB |
| Gambar yang disimpan (`attachments`) | 3 berkas, 89 KB | 6 berkas, 183 KB |

Jadi tambahan ~790 KB itu **obrolan + gambar**, bukan transaksi. Obrolan ikut tersimpan di
paket karena paket memuat seluruh `flue.db` apa adanya.

### Yang bisa dilakukan (pilih satu)

| Pilihan | Efek | Risiko |
|---|---|---|
| **A. Biarkan** (default saya) | paket tetap besar, tapi riwayat obrolan ikut terselamatkan | paket makin besar seiring waktu |
| **B. Ringkas `flue.db` sebelum masuk paket** | paket kembali kecil | kalau nanti mau memulihkan, riwayat obrolan lama bisa hilang — hanya data pembukuan yang selamat |
| **C. Keluarkan `flue.db` dari paket ringkas** | paket paling kecil (hanya ± 200 KB) | sama seperti B, dan pemulihan tidak mengembalikan riwayat percakapan |

**Rekomendasi saya: A sekarang, B nanti kalau paket sudah menyentuh batas 20 MB WhatsApp.**
Alasan: yang Anda takutkan hilang adalah data pembukuan, dan itu ada di `pembukuan.db` yang
ukurannya stabil. Memotong riwayat obrolan tidak membuat data pembukuan lebih aman, dan
menambah satu jalur yang bisa salah.

Kalau Anda mau B, itu pekerjaan terpisah dan harus punya uji khusus (memastikan data pembukuan
utuh setelah pemulihan paket yang `flue.db`-nya dikosongkan).

---

## 6. Urutan kerja (satu sesi, tiga tahap)

| Tahap | Isi | Perkiraan | Selesai kalau |
|---|---|---|---|
| **1** | Bagian B: `src/izin.ts` + gerbang di `whatsapp.ts` + log + `.env.example` + uji baru | 1,5–2 jam | suite penuh lulus, termasuk uji baru |
| **2** | Bagian C: `src/backup/sidik.ts` + cek sidik di `backup-harian` + pagar `BACKUP_PAKSA_JAM` + uji | 1–1,5 jam | uji sidik lulus, suite penuh lulus |
| **3** | Bagian A: pemeriksa paket terbaru → pulihkan → cocokkan angka → checklist `.env` | 0,5–1 jam (menunggu berkas dari Anda) | angka paket = angka sesudah pulih |

Tahap 1 dan 2 tidak bergantung pada Tahap 3. Bagian D (ukuran paket) **tidak dikerjakan** —
sudah dijelaskan bahwa penyebabnya riwayat obrolan, bukan data pembukuan.

---

## 7. Yang **tidak** saya usulkan sekarang (dan alasannya)

| Usulan | Alasan ditunda |
|---|---|
| Impor 48 transaksi + 7 kebun dari folder `agent pembukuan` | bentuk datanya beda total (JSON per buku vs SQLite jurnal). Butuh pemetaan akun dan tidak boleh dikerjakan sambil menunggu data panel |
| Menambah slot izin ke-4 dan seterusnya | Anda minta 2 slot baru + dev. Tambah kalau benar-benar perlu |
| Gerbang izin juga di `agent.ts` | satu pintu lebih mudah diuji; dua pintu mudah berbeda perilaku. Cukup di transport |
| Menolak semua kalau env kosong | berisiko mengunci diri sendiri setelah upload; saya usulkan terbuka + peringatan |
| Mengubah `VERSI_SKEMA_APLIKASI` jadi 5 | salah arah: aplikasi sudah 6, dan migrasi 5→6 terbukti aman |
| Menghapus pagar "skema masa depan" | pagar itu yang mencegah paket lebih baru merusak database lama |

---

## 8. Prompt siap tempel

Salin seluruh blok di bawah ke sesi builder baru. Cukup satu sesi, tiga bagian.

```
Kerjakan tiga bagian di flue/apps/agent/. Ikuti AGENTS.md di root workspace. Jangan npm install,
jangan tambah dependency, jangan ubah skema database. Satu perubahan = satu tujuan.

BAGIAN 1 — pintu izin chat (kerjakan dulu, tidak bergantung pada berkas luar).

Buat src/izin.ts:
- nomorIzin(): baca WA_IZIN_1, WA_IZIN_2, WA_DEV_NUMBER. Buang semua non-angka. Normalkan
  seperti src/buku/pengguna.ts normalisasiNomor (08.. -> 628.., 8.. -> 628..). Abaikan yang
  kosong. Kembalikan daftar JID "<nomor>@s.whatsapp.net" + keterangan slot mana yang terisi.
- bolehChat(jid): true kalau daftar kosong (perilaku lama, supaya tidak mengunci pemilik),
  atau jid ada di daftar. JID "@lid" tanpa nomor: tolak kalau daftar tidak kosong.
- ringkasIzin(): untuk log boot, HANYA jumlah dan slot ("[izin] 2 nomor diizinkan (slot 1, dev)").
  Nomor utuh tidak boleh dicetak.
- pesanPenolakan(): satu kalimat sopan bahwa nomor ini belum terdaftar.

Di src/channels/whatsapp.ts, di teruskan(), TEPAT setelah identitasPesan() berhasil dan SEBELUM
unduh media/arsip/model:
- kalau !bolehChat(jid): catat log samar, kirim balasan penolakan paling banyak SATU kali per
  nomor per 24 jam (simpan waktu di memori proses), jangan panggil readMessages, jangan unduh
  apa pun, jangan teruskan ke model, lalu return.
- kirim balasan lewat jalur antrean kirim yang sudah ada (src/kirim/antrean.ts), bukan
  sock.sendMessage langsung.

Di src/notifikasi.ts logFitur(): tambah IZIN=<jumlah> dan satu peringatan kalau 0 nomor terisi.

.env.example: tambah dua baris opsional WA_IZIN_1= dan WA_IZIN_2= dengan komentar singkat
("nomor yang boleh chat; kosong = tidak dipakai; kalau ketiganya kosong bot melayani semua").

pack-upload.ps1: sebut dua env baru di BACA-INI.txt bagian env.

Tulis test/uji-izin-chat.mjs dan daftarkan di test/jalankan-semua-uji.cmd. Uji wajib mencakup:
ketiga env kosong -> semua boleh; hanya slot 1; hanya slot 2; hanya dev; slot 1 + dev; nomor
ditulis 0812 / +62 812- / JID penuh; LID dengan senderPn; nomor ditolak tidak memanggil model,
tidak menyimpan arsip, tidak readMessages; dua pesan dari nomor ditolak hanya dapat satu
balasan; grup dan status tetap ditolak; pesan keluar ke nomor non-izin tetap terkirim.
Tanpa socket dan tanpa jaringan.

BAGIAN 2 — autobackup hanya kalau ada perubahan.

Buat src/backup/sidik.ts:
- hitungSidik(): untuk pembukuan.db hitung tabel data usaha saja: usaha, buku_aktif, pengguna,
  akun, kategori, jurnal, jurnal_baris, audit, periode, pengaturan, jadwal_buku, karyawan,
  komponen_gaji, absensi, pinjaman, payroll, payroll_baris, faktur. Untuk agent.db hitung
  HANYA profil, tugas, permintaan. Untuk tiap tabel: COUNT(*) dan MAX(id) kalau ada kolom id.
  Gabungkan jadi satu teks, hash dengan node:crypto.
  JANGAN sertakan: flue.db (berubah tiap pesan), agent.db arsip/outbox/kirim/backup_terkirim/job/
  galat, pembukuan kunci_job/nomor_urut/verifikasi_kode. Alasannya: tabel-tabel itu ditulis oleh
  proses internal (penjadwal, pengiriman, obrolan) sehingga kalau ikut dihitung fitur ini tidak
  pernah "diam" — dan outbox malah membuat backup memicu backup sendiri.
- bacaSidik()/tulisSidik(): simpan di data/backup/.sidik.json berisi { sidik, waktu }. Berkas
  biasa, bukan tabel, bukan migrasi. Nama itu tidak cocok pola backup-* jadi tidak akan pernah
  dianggap paket.
- hanyaJikaBerubah(): baca BACKUP_HANYA_JIKA_BERUBAH (default true).
- paksaJam(): baca BACKUP_PAKSA_JAM (default 24, jepit 1..168).

Di src/backup/jadwal.ts, di jalankanJobBackup, HANYA untuk job `backup-harian` (mode ringkas):
- Taruh cek sidik SEBELUM cek sisa disk (`SISA_DISK_MINIMUM`) dan sebelum buatPaket, tetapi
  SESUDAH cabang rawat-backup dan backup-kirim. Kalau tidak ada perubahan, jangan sampai
  peringatan "disk penuh" ikut terkirim tiap jam.
- kalau hanyaJikaBerubah() dan sidik sama dengan yang tersimpan DAN umur sidik < paksaJam():
  return { nama, dijalankan: false, alasan: 'tidak_ada_perubahan' } TANPA membuat berkas, TANPA
  retensi, dan TANPA mengirim kabar.
- kalau paket dibuat dan terverifikasi: BARU tulisSidik(). Jangan menulis sidik kalau paket
  gagal, supaya percobaan berikutnya tetap jalan.
- Job backup-mingguan, backup-bulanan (mode lengkap), rawat-backup, dan backup-kirim TIDAK
  boleh ikut cek sidik. Jangan mengubah perilakunya.
- logKonfigurasiBackup(): tambah hanya-jika-berubah=ya/tidak dan paksa tiap Nh.
- Jalur .sidik.json harus mengikuti opsi.dirTujuan (bukan hardcode data/backup/) supaya uji bisa
  memakai folder sementara. Tulis atomik: .sidik.json.tmp lalu rename, supaya proses yang mati di
  tengah tidak meninggalkan berkas sidik setengah jadi.

src/tools/backup.ts TIDAK perlu diubah: backup_paket memanggil buatPaket() langsung, jadi sudah
otomatis melewati cek sidik. Cukup pastikan tidak ada yang menyisipkan cek sidik ke sana.

.env.example: BACKUP_HANYA_JIKA_BERUBAH=true dan BACKUP_PAKSA_JAM=24 dengan komentar singkat.
Sekalian perbarui komentar BACKUP_JAM_PAKET di .env.example: sekarang artinya "seberapa sering
diperiksa", bukan "seberapa sering paket dibuat".

Tulis test/uji-backup-sidik.mjs dan daftarkan di test/jalankan-semua-uji.cmd. Uji wajib:
putaran pertama membuat paket; putaran kedua tanpa perubahan tidak membuat paket dan alasan
'tidak_ada_perubahan'; tambah 1 jurnal -> paket dibuat; tambah 1 karyawan -> paket dibuat;
tambah 1 absensi -> paket dibuat; hapus 1 jurnal -> paket dibuat; pesan obrolan baru di flue.db
TIDAK memicu paket; paket gagal verifikasi tidak menulis sidik; lewat BACKUP_PAKSA_JAM -> paket
tetap dibuat; BACKUP_HANYA_JIKA_BERUBAH=false -> selalu membuat paket; .sidik.json tidak muncul
di daftarPaket(); backup-mingguan tetap membuat paket tanpa cek sidik. Pakai folder sementara
lewat opsi.dirTujuan, tanpa jaringan, tanpa model, tanpa socket.

PENTING: test/uji-backup-jadwal.mjs sekarang menganggap backup-harian SELALU membuat paket.
Beri uji itu BACKUP_HANYA_JIKA_BERUBAH=false atau hapus .sidik.json di awal, tanpa mengubah
maksud uji lamanya.

BAGIAN 3 — menyamakan dengan data versi baru (hanya kalau berkas paket tersedia).

1. Periksa paket .abk terbaru yang ada di C:\Users\ACER\Downloads dengan cara yang sama seperti
   pemeriksaan 2026-12-08: buka (BKP1), baca manifest, laporkan versi_paket, skema.pembukuan,
   dan jumlah baris tiap tabel kunci (usaha, jurnal, jurnal_baris, akun, pengguna, karyawan,
   payroll, absensi). Jangan menyentuh data/ aplikasi.
2. Kalau isinya masuk akal, tulis langkah pemulihan dua tahap (rencana_pulihkan -> lihat
   pratinjau -> terapkan_pulihkan -> restart) di laporan. Jangan pulihkan tanpa persetujuan user.
3. Tulis artifacts/2026-12-08-izin-chat-autobackup-data-baru.md: apa yang diubah, hasil uji,
   angka sebelum/sesudah, dan daftar yang BELUM terbukti di panel.

Verifikasi:
- cmd /c sync.cmd dari root workspace
- cd sandbox; cmd /c "test\jalankan-semua-uji.cmd"  (baseline 2114 cek / 0 gagal / 6 dilewati;
  jumlah harus naik, gagal harus 0)
- git diff -- flue/apps/agent dari root workspace

Dokumentasi wajib ikut diperbarui (bagian dari pekerjaan, bukan opsional):
- AGENTS.md: daftar env baru (WA_IZIN_1, WA_IZIN_2, BACKUP_HANYA_JIKA_BERUBAH, BACKUP_PAKSA_JAM)
  + satu paragraf di "Kondisi app saat ini".
- docs/STATUS.md: apa yang berubah dan apa yang belum terbukti di panel.
- src/devtools/status.ts: tambahkan env baru ke ENV_DIPANTAU supaya status_sistem melaporkannya
  (cukup "terisi/kosong", jangan pernah cetak nomor utuh).
- .env.example dan ENV-CONTOH.txt di pack-upload.ps1 harus memuat baris yang sama.

Jangan mengklaim apa pun terbukti di panel Pterodactyl. Tidak ada log panel, tidak ada klaim.
```

---

## 9. Satu hal yang harus Anda tahu sekarang

Data di panel **lebih baru** daripada paket backup terakhir yang ada di komputer ini (Excel rekap
gaji 19:43 menyebut 2 karyawan; paket 18:00 masih 0 karyawan). Selama paket terbaru belum
diunduh dan diperiksa, "menyamakan dengan data versi baru" belum bisa dinyatakan selesai —
bukan karena kode menolak, tapi karena berkasnya belum ada di sini.

---

## 10. Setelan `.env` yang saya anjurkan sesudah ketiga bagian selesai

Ini untuk panel, bukan lokal. Tanpa mengubah ini, autobackup hemat tetap bekerja, tetapi Anda
tidak mendapat manfaat penuhnya.

| Env | Nilai | Alasan |
|---|---|---|
| `WA_IZIN_1` | nomor pemilik (mis. `628119356210`) | supaya bot hanya melayani Anda |
| `WA_IZIN_2` | nomor kedua, **boleh dikosongkan** | slot tambahan kalau perlu |
| `WA_DEV_NUMBER` | nomor dev (sudah ada) | selalu boleh, tetap dapat tool admin |
| `BACKUP_JAM_PAKET` | `1` | periksa tiap jam (murah, tidak membuat paket kalau tidak berubah) |
| `BACKUP_PAKSA_JAM` | `24` | jaring pengaman: tetap ada paket baru tiap hari |
| `BACKUP_SIMPAN_RINGKAS` | `72` | simpan banyak paket; sekarang 7 |
| `BACKUP_HANYA_JIKA_BERUBAH` | `true` | saklar fitur ini |
| `AGENT_TOKEN` | isi dengan teks acak | menutup route `/agents/*` dari luar |

**Peringatan urutan pemasangan:** isi `WA_IZIN_1`/`WA_IZIN_2` **bersamaan** dengan upload kode
baru. Kalau kode baru naik tetapi kedua env itu kosong, bot tetap melayani semua nomor (sesuai
default yang saya usulkan) — jadi tidak ada yang rusak, hanya fiturnya belum aktif.

**Peringatan kedua:** jangan isi `WA_IZIN_1` dengan nomor yang salah ketik. Sesudah fitur aktif,
nomor yang tidak ada di daftar **tidak dilayani sama sekali**. Cara memeriksanya: kirim satu
pesan dari nomor Anda sendiri setelah restart; kalau dibalas, berarti nomor itu terbaca benar.

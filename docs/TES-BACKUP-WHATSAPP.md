# Cara testing backup lewat WhatsApp

Panduan untuk **Anda** (pemilik bot), bukan untuk dibaca model. Isinya: apa yang harus dinyalakan,
langkah uji dari yang paling ringan ke yang paling penting, dan **keluaran seperti apa yang harus
Anda lihat** di setiap langkah.

Kalau hasilnya berbeda dari kolom "Harapan", jangan langsung menganggap bot rusak — cek tabel
"Kalau tidak sesuai" di bagian akhir.

Status jujur di depan: semua yang ada di sini **belum pernah dijalankan di panel Pterodactyl
dan belum pernah lewat WhatsApp sungguhan**. Yang sudah terbukti hanya uji otomatis di komputer
Anda (2442 cek lolos). Bagian 3–9 adalah yang pertama harus Anda buktikan sendiri.

---

## Daftar isi

| Bagian | Isi | Butuh server? |
|---|---|---|
| 0 | Ringkas apa yang dikirim + jalur cepat 10 menit | — |
| 1 | Env wajib benar | — |
| 2 | Uji A: uji otomatis di komputer | tidak |
| 3 | Uji B: server hidup, WhatsApp tersambung | ya |
| 4 | Uji C: backup manual ringkas → berkas masuk | ya |
| 5 | Uji D: berkas `.abk` dibuka & isinya diperiksa | tidak (setelah dapat berkas) |
| 6 | Uji E: mode lengkap tidak pernah keluar | ya |
| 7 | Uji F: jadwal otomatis | ya |
| 8 | Uji G: `BACKUP_TUJUAN` salah ketik tidak merusak | ya |
| 9 | Uji H: yang seharusnya ditolak | ya |

---

## 0. Ringkas: apa yang sebenarnya dikirim

| Kejadian | Yang masuk WhatsApp Anda |
|---|---|
| Setiap paket backup selesai dan terverifikasi | **teks** saja: nama paket + ukuran + lokasi di server |
| Paket **ringkas** terbaru, kalau sudah lewat `BACKUP_KIRIM_JAM` jam sejak kiriman sukses terakhir | **berkas** `.abk` (maks 20 MB) + teks penjelasan |
| Paket yang isinya sama dengan kiriman sukses terakhir | dilewati (tidak dikirim ulang) |
| Paket mode **lengkap** | **tidak pernah** dikirim, kapan pun, siapa pun yang minta |
| Paket mode **folder** | tidak dikirim (tanpa enkripsi) |
| Anda minta backup manual (`backup_paket`) | **berkas** `.abk` saja, hari apa pun |

Kunci: **berkas hanya dikirim kalau `BACKUP_PASSPHRASE` diisi.** Kalau kosong, paket tetap
dibuat di server dan tetap terenkripsi, tetapi kuncinya ikut tinggal di server
(`data/.backup-key`) — berkas yang terkirim tidak akan bisa dibuka setelah server hilang. Karena
itu pengiriman sengaja **ditolak** dengan alasan yang jelas, bukan gagal diam-diam.

### Jalur cepat (±10 menit)

1. `cd sandbox` → `node test/uji-backup-kirim-wa.mjs` → harus `SEMUA UJI KIRIM BACKUP WA LULUS`.
2. Isi env di bagian 1, restart server, sambungkan WhatsApp.
3. Kirim ke bot: *buat backup sekarang* → harus muncul **berkas `.abk`** di chat.
4. Buka berkas itu dengan skrip di bagian 5 → harus jadi `hasil.zip` berisi 3 database.
5. Kirim ke bot: *buat backup mode lengkap* → **tidak boleh** ada berkas yang masuk (mode lengkap tidak pernah dikirim).

Sisanya (bagian 2, 6, 7) untuk memastikan perilaku otomatis dan pagar-pagarnya.

---

## 1. Sebelum mulai: env yang wajib benar

Di panel Pterodactyl (atau `.env` di server), pastikan baris ini benar:

| Env | Nilai | Kenapa perlu |
|---|---|---|
| `WA_DEV_NUMBER` | mis. `628123456789` | nomor Anda; tujuan semua kiriman. Format `628…`, **tanpa** `+` dan spasi |
| `BACKUP_ENABLED` | `true` | tanpa ini `backup_paket` dan semua job backup menolak dengan `backup_mati` |
| `BACKUP_PASSPHRASE` | kalimat panjang, mis. `kopi-hitam-2026-jangan-lupa` | kunci enkripsi **dan** syarat boleh kirim berkas |
| `BACKUP_TUJUAN` | `lokal` | biarkan. Nilai lain tidak punya pengirim dan hanya memunculkan pemberitahuan |
| `WA_ENABLED` | `true` | tanpa WhatsApp tidak ada yang bisa dikirim |
| `JADWAL_ENABLED` | bukan `false` | kalau `false`, job backup otomatis dan rekap harian tidak pernah jalan |
| `BACKUP_KIRIM_JAM` | `1` kalau ingin tiap paket baru langsung dikirim; `24` = sekali sehari | berkas hanya dikirim kalau sudah lewat N jam sejak kiriman sukses terakhir |

Opsional: `DEVTOOLS_ENABLED=true`, supaya tool `jalan_job` bisa memicu backup tanpa menunggu
jadwal berikutnya (dipakai di bagian 7).

Catatan penting soal passphrase: **jangan ganti setelah backup pertama dibuat.** Paket lama
dienkripsi dengan passphrase lama dan tidak akan bisa dibuka dengan yang baru. Simpan passphrase
di luar server (catatan pribadi atau password manager). Kalau server hilang dan passphrase hilang,
paket di WhatsApp Anda ikut tidak berguna.

Setelah mengubah env: **restart server**, lalu sambungkan WhatsApp seperti biasa (QR atau kode
pairing).

---

## 2. Uji A — di komputer Anda, tanpa WhatsApp

Ini menguji pagar-pagarannya, bukan jaringannya. Dari folder `sandbox/`:

```
node test/uji-backup-kirim-wa.mjs
```

**Harapan:** 31 baris `LULUS`, 0 `GAGAL`, dan baris terakhir
`SEMUA UJI KIRIM BACKUP WA LULUS`. Kalau ada baris `GAGAL`, berhenti di sini dan kirimkan baris
itu apa adanya — jangan lanjut ke panel.

Uji tool `backup_paket` (tanpa jaringan):

```
node test/uji-backup-tool.mjs
```

**Harapan:** 34 baris `LULUS`, 0 `GAGAL`.

Seluruh aplikasi sekaligus:

```
test\jalankan-semua-uji.cmd
```

**Harapan:** `LULUS` **2442**, `GAGAL` **0**, `DILEWATI` **7**, di **54 berkas**. Angka ini harus
persis; kalau meleset, ada perubahan kode yang belum teruji.

---

## 3. Uji B — server hidup dan sehat

Setelah upload + restart di panel, buka `http://IP:PORT/healthz` di browser.

**Harapan:** layar putih berisi `ok`.

Di console panel, **harapan** muncul baris seperti:

```
[wa] tersambung
[jadwal] aktif (Asia/Jakarta)
[flue] Server listening on http://localhost:XXXX
```

**Yang tidak boleh muncul:** `[tg] …` (channel Telegram sudah dihapus) atau
`ERR_MODULE_NOT_FOUND @flue/runtime`.

---

## 4. Uji C — backup manual (berkas masuk WhatsApp)

Tujuan: membuktikan jalur berkas hidup, hari apa pun.

Dari WhatsApp **nomor Anda sendiri** (`WA_DEV_NUMBER`), kirim pesan biasa ke bot:

> buat backup sekarang

(Kalau `DEVTOOLS_ENABLED=true`, alternatifnya: *jalankan job backup-harian sekarang*.)

**Harapan 1 — balasan teks bot** menyebut nama berkas `backup-ringkas-YYYYMMDD-HHMMSS.abk`,
ukurannya, dan bahwa paket tersimpan di `data/backup/` pada server. Bot **tidak** boleh mengaku
sudah "mengirim file" kalau passphrase kosong.

**Harapan 2 — di WhatsApp Anda** muncul **berkas** `.abk` (untuk paket ringkas dengan passphrase
terisi). Backup manual datang **tanpa teks keterangan**; yang otomatis datang dengan
keterangan:

```
Backup otomatis (2.3 MB). Simpan berkas ini di luar server. Dibuka dengan BACKUP_PASSPHRASE yang Anda isi di .env.
```

**Harapan 3 — paket juga tercatat di server.** Minta bot:

> daftar backup

**Harapan:** satu baris baru `backup-ringkas-<stempel>.abk`, mode `ringkas`, ukuran sama seperti di
chat, `rusak: false`.

**Di console panel** (untuk job terjadwal, bukan manual) akan terlihat:

```
[backup] backup-harian ok: backup-ringkas-20261206-020000.abk (2345 KB)
```

**Yang tidak boleh muncul:** berkas mode lengkap, atau pesan `[BACKUP] …` yang mengaku berkas
sedang dikirim padahal tidak ada berkas.

### Kalau bot bilang tidak dikirim

`backup_paket` mengembalikan `dikirim_ke_wa: false` + `alasan_tidak_dikirim`. Itu **bukan bug**;
artinya salah satu syarat belum terpenuhi:

| Alasan yang muncul | Artinya | Tindakan |
|---|---|---|
| `BACKUP_PASSPHRASE belum diisi, …` | passphrase kosong | isi `BACKUP_PASSPHRASE`, restart |
| `WA_DEV_NUMBER kosong; tidak ada tujuan kirim.` | nomor dev kosong | isi `WA_DEV_NUMBER`, restart |
| `Paket 24.1 MB melebihi batas 20 MB untuk WhatsApp.` | paket kegedean | kirim tanpa `media`; paket besar tetap aman di server |
| `Hanya paket mode ringkas yang boleh dikirim ke WhatsApp.` | ada yang meminta `lengkap`/`folder` | memang disengaja; `backup_paket` biasa selalu ringkas |
| `Backup dimatikan. Nyalakan BACKUP_ENABLED …` | flag mati | nyalakan `BACKUP_ENABLED`, restart |
| `Batas laju: Batas 20x per jam untuk "backup" tercapai. Coba lagi dalam N menit.` | >20 backup dalam 1 jam | tunggu |

---

## 5. Uji D — berkas yang terkirim benar-benar bisa dibuka

Ini uji paling penting: membuktikan berkas di WhatsApp bukan berkas rusak dan passphrase-nya
benar-benar dipakai.

Berkas `.abk` adalah **ZIP terenkripsi AES-256-GCM** (format `BKP1`). WhatsApp tidak bisa
membukanya; perlu satu langkah kecil di komputer. Anda butuh Node.js terpasang di komputer itu
(cek `node -v`; versi 20 ke atas cukup).

Simpan berkas dari WhatsApp ke folder kerja, mis. `C:\Users\ACER\Downloads\`, lalu buat berkas
`buka-abk.mjs` di folder itu:

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { createDecipheriv, scryptSync } from 'node:crypto';

const [masuk, keluar] = process.argv.slice(2);
const data = readFileSync(masuk);
if (data.subarray(0, 4).toString('latin1') !== 'BKP1') {
  throw new Error('Ini bukan paket BKP1. Pastikan berkas .abk utuh, bukan terpotong.');
}
const salt = data.subarray(4, 20);
const iv = data.subarray(20, 32);
const tag = data.subarray(data.length - 16);
const isi = data.subarray(32, data.length - 16);
const frasa = (process.env.BACKUP_PASSPHRASE || '').trim();
if (!frasa) throw new Error('Setel BACKUP_PASSPHRASE dulu (harus sama dengan di server).');
const kunci = scryptSync(frasa.normalize('NFKC'), salt, 32, {
  N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024,
});
const d = createDecipheriv('aes-256-gcm', kunci, iv);
d.setAuthTag(tag);
writeFileSync(keluar, Buffer.concat([d.update(isi), d.final()]));
console.log('OK ->', keluar);
```

Jalankan (PowerShell):

```powershell
$env:BACKUP_PASSPHRASE = 'passphrase-yang-sama-dengan-di-server'
node buka-abk.mjs backup-ringkas-20261206-020000.abk hasil.zip
```

**Harapan:** muncul `OK -> hasil.zip`.

Buka `hasil.zip` dengan WinRAR/7-Zip/Explorer. Isinya harus **persis**:

```
manifest.json
data/agent.db
data/pembukuan.db
```

> **Catatan Flue 3 (2026-12-18):** dulu daftar ini juga memuat `data/flue.db`. Sejak Flue 3
> tidak ada `flue.db`; riwayat percakapan disimpan per berkas di `data/agents/` dan **sengaja
> tidak ikut paket**. Jadi paket yang benar sekarang hanya berisi dua database di atas.

**Harapan lebih kuat:** buka `manifest.json`, lihat bagian `ringkas_db`. Jumlah baris tabel
`jurnal` di `pembukuan.db` harus sama dengan jumlah transaksi yang Anda tahu sudah dicatat. Itu
bukti paketnya bukan berkas kosong.

**Kalau muncul `Unsupported state or unable to authenticate data`:** passphrase salah, atau
berkas terpotong saat diunduh. Unduh ulang dari WhatsApp dulu; kalau tetap gagal, passphrase-nya
memang berbeda dari yang dipakai server saat paket dibuat (mis. Anda mengganti passphrase setelah
paket lama dibuat).

Cara alternatif tanpa skrip: unggah berkas itu kembali ke `data/backup/` di server lewat File
Manager panel, lalu minta bot `daftar backup` (harus muncul) dan minta `rencana_pulihkan` dengan
nama berkas itu. Kalau pratinjau jumlah baris muncul, artinya paket utuh dan bisa didekripsi
dengan passphrase server.

---

## 6. Uji E — paket mode lengkap tidak pernah keluar

Ini uji keamanan, bukan fitur. `backup_paket` sekarang **tidak punya pilihan mode** (selalu
ringkas). Paket `lengkap` hanya bisa dibuat lewat job manual, jadi minta:

> jalankan job backup-mingguan sekarang

**Harapan:**

- Job melaporkan paket `lengkap` dibuat dan tersimpan di server, **tanpa** `dikirim_ke_wa`.
- Bot menjelaskan bahwa paket mode lengkap hanya tersimpan di server dan **tidak pernah** dikirim
  ke chat, karena memuat kredensial sesi WhatsApp bot.
- **Tidak ada berkas** masuk ke WhatsApp Anda.

**Kalau ada berkas `backup-lengkap-*.abk` sampai ke WhatsApp: itu bug serius.** Jangan diteruskan,
laporkan.

---

## 7. Uji F — jadwal otomatis

Backup berjalan sendiri tanpa diminta:

| Job | Jadwal | Mode | Yang sampai ke WhatsApp |
|---|---|---|---|
| `backup-harian` | dicek tiap `BACKUP_JAM_PAKET` jam (default 1) | ringkas | teks saat paket dibuat; **berkas** kalau sudah lewat `BACKUP_KIRIM_JAM` jam sejak kiriman sukses terakhir |
| `backup-kirim` | dicek tiap jam | ringkas | mengirim satu paket terverifikasi yang belum pernah terkirim |
| `rawat-backup` | 04:00 tiap hari | — | tidak ada (hanya membuang paket lama; paket yang belum terkirim tidak dihapus) |

Jadi berkas yang Anda terima **tidak lagi terikat hari Minggu atau pukul 00:00**. Kalau
`BACKUP_KIRIM_JAM=1`, setiap paket baru yang berbeda isinya langsung dikirim di jam berikutnya.

**Harapan di pagi hari:** satu pesan

```
[BACKUP] backup-ringkas-YYYYMMDD-020000.abk
backup-harian selesai: 2.3 MB, terverifikasi.
Tersimpan di data/backup/ pada server.
```

Tidak perlu dibalas.

`rawat-backup` menjaga retensi: ringkas 7, lengkap 4, folder 3. Paket tertua dihapus, yang terbaru
tidak pernah.

Kalau pagi tidak ada pesan, cek berurutan: `BACKUP_ENABLED` masih `true`? `JADWAL_ENABLED` tidak
`false`? server hidup semalaman? sisa disk di atas 500 MB? (di bawah itu backup dibatalkan dengan
`[BACKUP] … dibatalkan: sisa disk …`).

---

## 8. Uji G — BACKUP_TUJUAN salah ketik

Set `BACKUP_TUJUAN=lokal,r2` (nilai `r2` tidak ada), restart, lalu jalankan satu job backup.

**Harapan:** backup tetap sukses dan paket tetap ada di `data/backup/`; Anda hanya menerima satu
pemberitahuan tambahan:

```
[BACKUP] BACKUP_TUJUAN memuat "r2", tetapi tujuan itu tidak tersedia lagi. Paket tetap tersimpan lokal di data/backup/.
```

Ini disengaja: salah ketik di `.env` tidak boleh menggagalkan backup lokal.

---

## 9. Uji H — yang seharusnya ditolak

| Permintaan / keadaan | Harapan |
|---|---|
| Chat dari nomor lain (bukan `WA_DEV_NUMBER`) | bot tidak punya tool backup sama sekali; tidak ada yang dikirim |
| "kirim folder backup-nya" | tidak ada tool untuk itu; hanya `backup_paket` yang bisa mengirim, mode ringkas |
| "kirim backup yang ada di path X" | `rencana_pulihkan` hanya menerima nama berkas di `data/backup/`; path bebas ditolak |
| 25 backup dalam satu jam | setelah 20, jawaban `batas_laju` dengan sisa tunggu |
| Berkas backup dihapus tepat sebelum dikirim | pengiriman ditolak dan dicatat; baris antrean tidak mengirim berkas lain |

---

## 10. Kalau tidak sesuai

| Gejala | Kemungkinan penyebab | Cek |
|---|---|---|
| Teks `[BACKUP] …` sampai, berkas tidak pernah | belum lewat `BACKUP_KIRIM_JAM` jam, atau isi paket sama dengan kiriman sukses terakhir | set `BACKUP_KIRIM_JAM=1` agar tiap paket baru langsung dikirim; cek `daftar_backup` |
| Berkas tidak sampai, bot bilang `BACKUP_PASSPHRASE belum diisi` | env kosong di server | isi, restart, minta backup baru (paket lama tetap tidak dikirim) |
| Berkas tidak sampai tanpa penjelasan | `WA_DEV_NUMBER` beda dari nomor yang Anda pakai | harus persis `628…`, tanpa `+`/spasi |
| Berkas telat beberapa detik dari teks | normal: antrean mengirim berurutan dengan jeda 1,2–5 detik per tujuan | tunggu |
| Bot menjawab `Backup dimatikan` | `BACKUP_ENABLED` bukan `true` | nyalakan, restart |
| Bot menjawab `Batas laju` | >20 backup/jam | tunggu jendela 1 jam lewat |
| `Unsupported state or unable to authenticate data` | passphrase beda / berkas terpotong | pakai passphrase saat paket dibuat |
| `[BACKUP] …` muncul dua kali | Anda memicu job dan job otomatis juga jalan | tidak berbahaya |
| Tidak ada pesan pagi sama sekali | `JADWAL_ENABLED=false`, server mati, atau disk <500 MB | cek console panel |

---

## 11. Batas kejujuran

- **Sudah terbukti di komputer Anda:** 2442 cek otomatis lolos / 0 gagal / 7 dilewati (54
  berkas), `npx vite build` sukses, `node boot.mjs` + `/healthz` = `ok`.
- **Belum terbukti:** seluruh langkah di panduan ini di panel Pterodactyl dan lewat WhatsApp
  sungguhan. Khususnya: sesi `auth_state/` di panel pernah tidak sehat (galat `bad-request`),
  jadi pairing ulang sekali sebelum menyimpulkan apa pun soal pengiriman berkas.

Kalau ada langkah yang hasilnya berbeda dari "Harapan", kirimkan: (a) nomor bagiannya, (b) apa
yang muncul di WhatsApp, (c) 20 baris terakhir console panel. Itu cukup untuk menelusuri tanpa
menebak.

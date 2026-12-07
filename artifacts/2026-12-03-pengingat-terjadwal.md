# 2026-12-03 — Pengingat terjadwal ("jam sekian ingatkan kasih makan kucing")

Laporan ini bisa dibaca ulang tanpa konteks chat.

## Keluhan yang dilaporkan

Di WhatsApp, user meminta "jam sekian ingatkan kasih makan kucing". Bot menjawab **tidak bisa
membuat scheduled task**. Itu bukan model yang malas: saat itu memang belum ada tool jadwal
yang dipasang, dan tidak ada loop yang mengirim tugas pada waktunya. Tabel `tugas` dan beberapa
helper-nya sudah ada, tetapi tidak tersambung ke apa pun.

## Yang diperbaiki

| Bagian | Sebelum | Sesudah |
|---|---|---|
| Tool untuk model | tidak ada | `jadwalkan`, `daftar_jadwal`, `batal_jadwal` (`src/tools/jadwal.ts`) |
| Instruksi agent | tidak menyebut jadwal | blok "TENTANG PENGINGAT TERJADWAL" + larangan menjawab tidak bisa |
| Waktu sekarang | tidak ada di prompt | ditempel tiap turn: `Waktu sekarang: Kamis, 3 Desember 2026 pukul 11.36 WIB` |
| Zona waktu | input model bisa dibaca zona server (UTC) | `src/waktu.ts`: input "YYYY-MM-DD HH:mm" selalu WIB; offset ISO dihormati |
| Pengiriman | tidak ada | `kirimTugasJatuhTempo` di `src/jadwal.ts`, jalan tiap menit |
| Kalimat pengingat | tidak ada | disusun model di percakapan internal `jadwal-tugas-<id>-<tanggal>`; fallback instruksi user |
| Pengingat berulang | tersimpan, tapi tidak pernah dijadwalkan ulang | harian/mingguan dimajukan setiap selesai dikirim |
| Pengingat macet | `pulihkanTugasMacet` tidak pernah dipanggil | dipanggil saat boot |

Tanpa dependency baru. `package.json` tidak berubah.

## Bukti lokal

Semua dijalankan di `sandbox/`, `WA_ENABLED=false`, model stub (tanpa API key).

### Tool + waktu — `node test/uji-jadwal.mjs` (30 cek, semua lolos)

- "2026-12-03 19:00" dibaca sebagai WIB -> `2026-12-03T12:00:00.000Z`; jam server tidak dipakai.
- ISO ber-offset dihormati; `2026-02-31 08:00`, `25:00`, dan "besok pagi" ditolak.
- Pengingat sekali di masa lampau ditolak dengan alasan; harian yang lampau dimajukan ke besok.
- Batas 20 pengingat aktif; ke-21 ditolak dengan alasan yang bisa dibaca model.
- User lain tidak bisa melihat atau membatalkan pengingat orang lain.
- Batal dua kali tidak mengubah status; ID asing ditolak.
- Tampilan waktu: `Kamis, 3 Desember 2026 pukul 19:00 WIB`.

### Rantai penuh — `node test/e2e-jadwal.mjs` (21 cek, semua lolos)

Model stub menerima "jam 19.30 nanti ingatkan saya kasih makan kucing ya":

1. Instruksi memuat aturan jadwal, waktu sekarang (WIB), dan tiga tool jadwal.
2. Model memanggil `jadwalkan` -> baris `tugas` tersimpan, instruksi "kasih makan kucing",
   waktu `2026-12-03T12:30:00.000Z` (= 19:30 WIB), status `menunggu`.
3. Waktu tugas dimundurkan lalu server di-restart: job jadwal (catch-up 5 detik) mengambil tugas,
   model menyusun kalimat pengingat, hasilnya masuk `outbox` dengan tujuan chat user, status
   tugas menjadi `selesai`, arsip keluar bertambah.
4. Pengingat harian yang jatuh tempo: terkirim, lalu dijadwalkan ulang ke masa depan dan tetap
   `menunggu` (tidak hilang, tidak menumpuk).

## Catatan teknis

- Pengiriman memakai `outbox` yang sama dengan notifikasi dev: kalau WhatsApp sedang putus,
  pengingat menunggu di SQLite dan terkirim saat socket pulih.
- `JADWAL_ENABLED=false` juga mematikan pengiriman pengingat. Tugas tetap tersimpan.
- Waktu berulang dihitung dengan aritmetika UTC hari; Asia/Jakarta tidak memakai DST, jadi aman.
- `closeMemori()` ditambahkan untuk menutup koneksi SQLite (dipakai uji; berguna saat shutdown).

## Tambahan 12:05 — "tidak bisa balik lagi untuk chat"

Keluhan lanjutan: pengingat bisa dibuat, tetapi bot tidak kembali ke chat. Penyebab yang bisa
dipastikan dari kode: jalur balasan tidak punya batas waktu, jadi satu submission yang macet
membuat indikator "mengetik" menyala terus dan user tidak pernah dapat balasan. Selain itu,
model yang gagal menghitung tanggal bisa mengulang tool sampai turn habis.

Yang diperbaiki:

| Masalah | Perbaikan |
|---|---|
| `klien.send`/`klien.read` tanpa batas waktu | keduanya dibatasi 4 menit (`BATAS_BALASAN_MS`); lewat batas: indikator berhenti, log `[wa] agent tidak menyelesaikan balasan`, kegagalan dicatat |
| Turn selesai tanpa teks | dicatat `[wa] agent selesai tanpa teks balasan` supaya kelihatan di panel |
| Model pengingat lambat/mati menahan pengiriman | batas 60 detik, lalu instruksi asli user dikirim |
| `klien.send` model jadwal tanpa signal | signal abort sekarang ikut ke `send`, bukan hanya `read` — pengingat tidak bisa tertahan selamanya |
| Model mengulang tool karena format ditolak | format longgar: "19:30", "jam 19.30", "03/12/2026 19:30", detik, akhiran "WIB"; instruksi menyuruh berhenti setelah satu perbaikan |
| Chat menunggu di belakang model pengingat | diuji: model pengingat dibuat lambat 8 detik, balasan chat tetap ~1,2 detik |

Bukti baru: `e2e-jadwal.mjs` 23 cek lolos (termasuk chat tetap dijawab saat pengingat diproses);
`uji-jadwal.mjs` 39 cek lolos.

Yang tetap belum bisa dibuktikan dari sini: perilaku model sungguhan di panel dan pengiriman
WhatsApp nyata. Kalau gejala berulang, baris console yang menentukan: `[wa] agent tidak
menyelesaikan balasan`, `[wa] agent selesai tanpa teks balasan`, `[GALAT] ...`, atau
`[jadwal] pengingat ... gagal`.

## Pemeriksaan 12:30 — memori dan notifikasi ke dev

Permintaan: pastikan memori dan jalur chat ke dev (laporan galat, notifikasi hapus) masih
berjalan setelah perubahan jadwal.

Dua uji baru, keduanya lolos:

**`test/uji-memori.mjs` (21 cek)** — modul tanpa model:
- kunci fakta sama menimpa nilai lama; nilai kosong diabaikan; hapus satu kunci vs semua kunci
- batas 80 fakta, yang terbaru dipertahankan
- arsip FTS terisolasi antar nomor; kueri tanpa kata tidak error
- antrean dev memanggil pengirim dengan JID dev; gagal kirim menaikkan `percobaan` tanpa
  menandai terkirim; percobaan ulang berhasil; pesan yang selalu gagal dilewati setelah 5 kali

**`test/e2e-memori.mjs` (33 cek)** — rantai penuh dengan model stub:
- user biasa: `tool_memori=ingat,cari_arsip,minta_hapus,cek_permintaan`, `tool_admin=-`
- `ingat` menyimpan 2 fakta per nomor; percakapan berikutnya `catatan_di_prompt=true`
- `minta_hapus` -> permintaan `menunggu` + notifikasi outbox ke `WA_DEV_NUMBER` berisi ID
- nomor dev: 4 tool admin terpasang; `putuskan_permintaan` -> `fakta_terhapus:2, arsip_terhapus:2`,
  data benar-benar hilang dan `catatan_di_prompt=false` di pesan berikutnya
- `kirim_ke_dev` menaruh pesan ke outbox tujuan dev
- model 500 -> tepat 1 pesan `[GALAT]` ke dev; galat sama berikutnya hanya menambah `ulangan`
  (bukan pesan baru); `lihat_galat` menampilkan keduanya

Catatan: arsip pesan ditulis oleh channel WhatsApp, bukan route agent. Uji e2e menyisipkan dua
baris arsip seperti yang dilakukan channel supaya penghapusan arsip ikut terbukti.

Belum berubah: pengiriman WhatsApp sungguhan tetap belum diuji di panel; yang terbukti adalah
baris outbox dan pemanggilan pengirim.

## Yang belum diuji (jujur)

- Pengiriman sungguhan ke WhatsApp: baru terbukti sampai `outbox` (butuh pairing).
- Apakah model sungguhan menghitung tanggal WIB dengan benar tanpa contoh. Instruksi sudah
  memberi waktu sekarang dan contoh format; kalau model tetap salah, `jadwalkan` menolak dengan
  alasan dan model diminta memperbaiki.
- Perilaku 24 jam di panel (timer, restart, zona waktu server).

## File yang berubah

Baru: `src/waktu.ts`, `src/tools/jadwal.ts`, `test/uji-jadwal.mjs`, `test/stub-jadwal.mjs`,
`test/e2e-jadwal.mjs`.

Diubah: `src/agents/agent.ts` (tool + instruksi + waktu), `src/jadwal.ts` (pengirim pengingat,
pemulihan tugas macet), `src/memori.ts` (`closeMemori`), `.env.example` (arti
`JADWAL_ENABLED`), `docs/STATUS.md`, `docs/CODE-MAP.md`, `docs/DECISIONS.md`, `AGENTS.md`.
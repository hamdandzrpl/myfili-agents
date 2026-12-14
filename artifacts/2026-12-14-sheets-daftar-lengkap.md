# Tab `Daftar` Google Sheets tidak lagi mengecil — 2026-12-14

Status: **terbukti lokal** (66 berkas uji lulus, build sukses, boot nyata `/healthz` 200).
**Belum diuji di panel dan belum diuji di spreadsheet sungguhan.**

## 1. Masalah yang dilaporkan

Pemilik membuka spreadsheet dan melihat tab `Daftar` hanya memuat buku 3, 5, 6 — padahal
tab `_data#7`, `Buku#7`, `Rekap#7`, `Status#7` ada semua di spreadsheet yang sama.
Kesan pemilik: "data saya mundur".

## 2. Penyebab (tiga cacat, satu keluarga)

### Cacat 1 — `Daftar` disusun dari berkas lokal, bukan dari sheet

`sinkron.ts` lama menyusun isi `Daftar` begini:

```
for (usaha of daftarUsaha()):
    penanda = bacaPenanda(usaha.id)      // berkas data/sheets.json
    if (penanda.id !== spreadsheet_ini) continue   // <-- penyaring
    baris.push(usaha)
```

Artinya: buku hanya masuk `Daftar` kalau **berkas penanda lokalnya** menunjuk ke
spreadsheet itu. Kalau `data/sheets.json` hilang, rusak, atau ditimpa, atau server
di-reinstall tanpa membawa berkas itu — buku yang tabnya **utuh di sheet** langsung lenyap
dari daftar. Data tidak hilang; hanya petanya yang rusak.

Ini juga menjelaskan kenapa masalahnya muncul persis setelah pemilik membuat buku baru:
membuat buku baru menulis ulang `data/sheets.json`, dan setiap penulisan adalah kesempatan
kehilangan entri.

### Cacat 2 — pemulihan hanya percaya `Daftar`

`auto-pulih.ts` lama:

```ts
const dariDaftar = await bacaDaftar(sheetId, tabTersedia);
if (dariDaftar.length > 0) return dariDaftar;   // <-- berhenti di sini
return daftarDariTab(tabTersedia);              // hanya kalau Daftar KOSONG
```

Jadi kalau `Daftar` memuat 3 buku (bukan kosong), buku ke-4 yang tabnya ada **tidak pernah
dipulihkan**. Setelah database kosong, pemulihan akan membangun database berisi 3 buku
lalu menukarnya — buku ke-4 tertinggal di sheet, dan dari sudut pandang pemilik datanya
benar-benar hilang.

### Cacat 3 — spreadsheet yang hilang diganti diam-diam

`pastikanSpreadsheet()` lama:

```ts
catch (error) {
    if (error.kode === 'tidak_ditemukan') simpanPenanda(usahaId, { id: '', url: '' });
}
```

Penanda dihapus, lalu cabang "buat baru" berjalan. Akibatnya data terpecah ke dua berkas:
buku yang tabnya masih ada di spreadsheet lama tidak pernah disinkron lagi, dan pemilik
tidak pernah diberi tahu.

## 3. Prinsip perbaikan

**Judul tab adalah sumber kebenaran.** Sebuah buku "ada di spreadsheet" kalau tab `_data#N`
ada. `Daftar` hanya peta untuk dibaca manusia dan pintasan — boleh dihapus pemilik kapan
saja, dan akan dibangun ulang.

Turunan prinsipnya:

1. `Daftar` **selalu gabungan** tiga sumber (judul tab, penanda lokal, database). Tidak
   pernah hasil penyaringan. Jadi ia tidak bisa mengecil lagi.
2. Buku yang tidak lengkap **ditampilkan dengan keadaannya**, bukan disembunyikan.
3. Tidak ada tindakan merusak yang terjadi diam-diam saat sinkron rutin. Rename tab,
   hapus penanda, dan pemulihan buku yatim hanya lewat tool manual `rapikan_sheets` yang
   wajib `konfirmasi: true`.

## 4. Yang berubah

| Berkas | Perubahan |
|---|---|
| `src/buku/sheets/tab.ts` | `idDariTabData()`, `idDariTabBuku()`, `AWALAN_ARSIP` (`arsip_`), `tabDataArsip()` dkk., `tabDiarsipkan()` |
| `src/buku/sheets/daftar.ts` | `KeadaanBuku` (`lengkap`/`tanpa_status`/`kosong`/`yatim`/`arsip`); `JUDUL_DAFTAR` 8 kolom (+`keadaan`, +`tab_data`); `gabungDaftar()`; `uraiStatus()` + `lengkapiDariStatus()` |
| `src/buku/sheets/sinkron.ts` | `susunDaftarLengkap()` (gabungan, membaca `Status#N` per buku); `tulisDaftar(id, info, usahaId)`; `tulisDaftarSekarang()`; `Status#N` +4 baris identitas + `versi_sheets=3`; `pastikanSpreadsheet()` melempar `spreadsheet_hilang` (dua jalur: `BUKU_SHEETS_ID` dan penanda) |
| `src/buku/sheets/auto-pulih.ts` | `kandidatBuku()` = gabungan tab + `Daftar`; buku non-lengkap masuk `dilewati[]` dengan alasan; `simpanPenanda` hanya untuk buku yang benar-benar dipulihkan |
| `src/buku/sheets/google.ts` | kode galat baru `spreadsheet_hilang` dan `belum_pernah_sinkron` |
| `src/buku/sheets/rapikan.ts` | **baru**: `periksaSheets()`, `bangunUlangDaftar()`, `arsipkanYatim()`, `pulihkanYatim()`, `lupakanSpreadsheet()` |
| `src/tools/sheets.ts` | tool baru **`rapikan_sheets`** (khusus pemilik, 5 aksi) + aturan di ringkasan instruksi |
| `src/agents/agent.ts` | `rapikan_sheets` dipasang saat `sheetsAktif()` |

Yang **tidak** berubah: format `_data#N`, `sidikCermin()`, `TABEL_SIDIK`, format `.abk`,
format `.xlsx`, skema database. Sheet lama tetap terbaca; tidak ada migrasi manual.

## 5. Bukti

`test/uji-sheets-daftar.mjs` — **64 cek, 0 gagal**, tanpa jaringan (Google ditiru):

| Bagian | Yang dibuktikan |
|---|---|
| 2 | Dua buku berbagi satu spreadsheet; `Daftar` memuat keduanya, keadaan `lengkap` |
| 3 | **Penanda lokal buku 1 dihapus → `Daftar` TETAP memuat 2 buku** (bug aslinya) |
| 4 | Tab `Daftar` dihapus pemilik → `bangun_ulang_daftar` memulihkannya dari tab, termasuk nama |
| 5 | `Status#2` dihapus → buku 2 tampil `tanpa_status`, tidak hilang |
| 6 | Database diganti berkas kosong → semua buku tampil `yatim`, nama tetap terbaca dari `Status#N` |
| 7 | `pulihkan_yatim` menolak tanpa `konfirmasi`; dengan konfirmasi 2 buku kembali + jurnalnya |
| 8 | `arsipkan_yatim` wajib konfirmasi; tab jadi `arsip__data#2`; isi tidak dihapus; buku 1 tidak ikut |
| 9 | Spreadsheet hilang → `spreadsheet_hilang` di **kedua** jalur, **nol** spreadsheet baru, penanda utuh |
| 10 | `lupakan_spreadsheet` wajib konfirmasi dan mencocokkan `harap_id` |
| 11 | `daftarDariTab` + `gabungDaftar` murni: buku 7 yang hanya ada di tab tetap muncul, ditandai `yatim` |

`test/uji-sheets.mjs` diperbaiki: **137 cek, 0 gagal**.
Dua cek lama diubah karena memang disengaja berubah (`versi_sheets` 2→3, judul `Daftar`
5→8 kolom), dan uji kini membersihkan `data/sheets.json` di awal — dulu sisa run sebelumnya
membuatnya gagal, karena penanda basi sekarang tidak lagi dibuang diam-diam.

Suite penuh: **66 berkas, 0 gagal**. `npx vite build` sukses (544 ms).
Boot nyata: `/healthz` → 200, log `[sheets] salinan .xlsx ke WhatsApp: mati (BUKU_SHEETS=false)`.

## 6. Yang harus diuji di panel / spreadsheet sungguhan

Belum satu pun. Urutan yang disarankan (pakai spreadsheet **baru** supaya data asli aman):

1. Buat spreadsheet kosong, isi `BUKU_SHEETS_ID`, restart.
2. Buat dua buku, sinkron, pastikan `Daftar` memuat dua baris `lengkap`.
3. **Hapus tab `Daftar`** → kirim "bangun ulang daftar sheets" → tab kembali, dua buku ada.
4. **Hapus `Status#2`** → kirim "periksa sheets" → buku 2 muncul `tanpa_status`, bukan hilang.
5. Jalankan sinkron → `Status#2` kembali, keadaan jadi `lengkap`.
6. Hapus satu buku lewat tool → "periksa sheets" → buku itu `yatim`.
7. "arsipkan buku yatim" → tab berganti nama `arsip_*`, isi masih ada.
8. Isi `BUKU_SHEETS_ID` dengan ID palsu → sinkron gagal `spreadsheet_hilang`, **tidak**
   ada spreadsheet baru di Drive.
9. Kembalikan ID benar → sinkron jalan lagi.
10. Setelah semua hijau, baru pertimbangkan `pulihkan_dari_sheets` pada data asli.

## 7. Catatan untuk sesi berikutnya

- **Jangan** menjalankan `pulihkan_dari_sheets` pada data pemilik sebelum perbaikan ini
  terpasang di panel. Kode lama hanya memulihkan buku yang ada di `Daftar` lalu menimpa
  database — itu justru memperbesar kehilangan.
- `Daftar` sekarang boleh dihapus pemilik kapan saja. Jangan menambahkan kode yang
  menganggapnya wajib ada.
- Kalau suatu saat ada buku yang tabnya ada tetapi `Daftar` tidak memuatnya, itu bug baru,
  bukan perilaku yang diharapkan.

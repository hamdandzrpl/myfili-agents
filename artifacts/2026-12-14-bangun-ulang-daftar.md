# `bangun_ulang_daftar` tidak pernah membuat ulang tab `Daftar` — bug ditemukan saat menyiapkan uji panel

Tanggal: 2026-12-14 (kelimabelas)
Branch: `batas-expired`
Status: **diperbaiki, terbukti lokal, belum diuji di panel**

---

## 1. Temuan

Saat menyusun panduan uji untuk pemilik ("spreadsheet baru"), saya memeriksa ulang
skenario yang justru paling sering membuat pemilik panik:

> Pemilik menghapus tab `Daftar` di Google Sheets, lalu mengirim
> "bangun ulang daftar sheets".

Kode lama **melaporkan berhasil** tetapi tab `Daftar` **tidak pernah muncul kembali**.

### Rantai sebabnya

```
bangunUlangDaftar()
  -> tulisDaftarSekarang()
       -> tulisDaftar()
            -> tulisTab(id, 'Daftar', ...)
                 -> kosongkanTab(id, 'Daftar')   <-- 400 "Unable to parse range"
```

1. `tulisTab()` **selalu** memanggil `kosongkanTab()` lebih dulu (supaya baris lama
   tidak tertinggal saat isi menyusut).
2. Google **menolak** `values/...:clear` untuk range yang tabnya tidak ada:
   `400 Unable to parse range: Daftar!A1`.
3. Galat itu ditelan `catch` di `tulisDaftar()` (memang disengaja: kegagalan menulis
   peta tidak boleh menggagalkan cermin).
4. `bangunUlangDaftar()` **tidak memeriksa** hasilnya dan selalu mengembalikan
   `ok: true, sesudah: keadaan.buku.length`.

Jadi pemilik melihat "Tab Daftar ditulis ulang: 0 -> 3 buku", padahal tabnya masih
tidak ada. Persis jenis kebohongan yang membuat orang berhenti percaya pada bot.

## 2. Kenapa uji lama tidak menangkapnya

Tiruan Google di `test/uji-sheets-daftar.mjs` terlalu permisif:

```js
// SEBELUM
if (u.includes(':clear')) {
    sheet.get(id)?.tab.set(tab, []);   // tab yang tidak ada DIBUAT diam-diam
    return json({});
}
```

Karena `:clear` pada tab yang tidak ada justru **membuat** tab itu, uji bagian 4
("Tab Daftar dihapus pemilik -> bangun ulang dari tab") selalu lulus. Bug tidak
pernah terlihat selama uji itu ada.

**Pelajaran:** tiruan pihak ketiga harus menolak hal yang ditolak pihak ketiga
aslinya. Tiruan yang lebih longgar dari kenyataan menyembunyikan bug, bukan
mengujinya.

## 3. Perbaikan

### `src/buku/sheets/sinkron.ts`

`tulisDaftar()` sekarang **membuat tabnya dulu** sebelum menulis, dan melaporkan
hasil sebenarnya:

```ts
async function tulisDaftar(id, info, usahaId): Promise<boolean> {
    try {
        await pastikanTab(id, [TAB_DAFTAR]);   // <-- baris baru
        const infoBaru = info.tab.includes(TAB_DAFTAR) ? info : await infoSpreadsheet(id);
        const baris = await susunDaftarLengkap(id, infoBaru, usahaId);
        await tulisTab(id, TAB_DAFTAR, susunDaftar(baris));
        return true;                            // <-- sebelumnya void
    } catch (error) {
        console.warn(...);
        return false;
    }
}
```

`tulisDaftarSekarang()` ikut mengembalikan `boolean`.

### `src/buku/sheets/rapikan.ts`

`bangunUlangDaftar()` berhenti mengarang hasil:

```ts
const tertulis = await tulisDaftarSekarang(keadaan.spreadsheet_id, usahaId);
if (!tertulis) {
    return { ok: false, kode: 'gagal_tulis_daftar', alasan: '...', ... };
}
const sesudah = (await bacaDaftar(keadaan.spreadsheet_id)).length;  // dibaca ulang
```

Dua perubahan penting:
- gagal menulis = `ok: false` dengan kode `gagal_tulis_daftar` (bukan sukses palsu);
- `sesudah` **dibaca ulang dari sheet**, bukan ditebak dari jumlah buku di database.

Efek samping yang bagus: sinkron rutin juga jadi memulihkan `Daftar` yang dihapus
pemilik, tanpa perlu aksi manual. `rapikan_sheets` tetap berguna untuk kasus
`Daftar` yang sudah terlanjur mengecil.

## 4. Bukti

Skrip bukti memakai Google tiruan **ketat** (menolak tulis/clear ke tab yang tidak
ada, persis Google asli): `artifacts/data-dummy-2026-12-14/skrip/bukti-daftar-hapus.mjs`
(salinan di `sandbox/` saat dijalankan).

| Tahap | Sebelum perbaikan | Sesudah perbaikan |
|---|---|---|
| Sinkron awal | 13 tab, `Daftar` 4 baris | sama |
| Pemilik hapus `Daftar` | tab hilang | tab hilang |
| `periksaSheets(1)` | 3 buku, catatan "Daftar memuat 0 buku" | sama |
| `bangunUlangDaftar(1)` | `ok: true`, **tab tidak dibuat** | `ok: true`, **tab dibuat, 4 baris** |
| Log | `[sheets] gagal menulis tab Daftar: ... 400` | bersih |

Keluaran sesudah perbaikan:

```
4) bangunUlangDaftar: {"ok":true,"kode":null,"sebelum":0,"sesudah":3}
5) HASIL: tab Daftar dibuat ulang? YA | baris: 4 (harus 4)
=== BENAR: Daftar berhasil dibangun ulang ===
```

### Uji regresi

`test/uji-sheets-daftar.mjs`:
- tiruan Google **diketatkan** (`:clear`/`:append`/`PUT`/`GET` pada tab yang tidak
  ada -> `400`), dengan komentar agar tidak dilonggarkan lagi;
- cek baru: *"Daftar benar-benar punya baris, bukan cuma tab kosong"*.
- **65 cek / 0 gagal** (naik dari 64).

Suite penuh: **70 berkas / 0 GAGAL**. `npx vite build` sukses. Boot nyata
`PORT=5099 WA_ENABLED=false BUKU_ENABLED=true` -> `/healthz` **200 ok**.

## 5. Yang tidak berubah

- Format `_data#N`, `Status#N`, `Daftar` 8 kolom: sama.
- `sidikCermin()`, `TABEL_SIDIK`, format `.abk` / `.xlsx`, skema DB: sama.
- Tidak ada env baru, tidak ada dependency baru.
- `rapikan_sheets` tetap 5 aksi dengan pagar `konfirmasi: true` yang sama.

## 6. Dampak ke panduan uji

Skenario uji #2 di `artifacts/data-dummy-2026-12-14/UJI-DI-PANEL.md`
("hapus tab `Daftar`") sekarang **benar-benar bisa lulus**. Sebelum perbaikan ini,
skenario tersebut pasti gagal di panel — dan itulah gunanya menyusun panduan uji
sebelum menguji: menuliskan "yang seharusnya terjadi" membuat kode diperiksa ulang.

## 7. Masih terbuka

- **Belum diuji di panel.** Semua bukti di atas lokal dengan Google tiruan.
- Belum diuji dengan Google Sheets sungguhan sejak perbaikan ini.
- **Jangan** menjalankan `pulihkan_dari_sheets` pada data pemilik sebelum zip
  terbaru terpasang di panel.

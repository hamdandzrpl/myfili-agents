# 2026-12-02 — Aturan baru: ikut dokumentasi resmi Flue

## Permintaan user

Bikin aturan baru di markdown rules: **jangan menambah sesuatu asal-asalan tanpa mengikuti
saran resmi Flue**, supaya tidak panik kalau Flue resmi update dengan breaking change.

## Yang ditambahkan

`docs/RULES.md` bagian **5** (baru), berisi lima sub-bagian:

| Sub | Isi |
|---|---|
| 5.1 | Sumber kebenaran: `npx flue docs`, plus tabel halaman yang mengikat app ini |
| 5.2 | Prosedur menambah kemampuan baru (baca docs -> pakai apa adanya -> kalau tidak ada, catat & tanya) |
| 5.3 | Daftar larangan konkret |
| 5.4 | Prosedur kalau Flue rilis versi baru |
| 5.5 | Uji cepat kepatuhan (3 pertanyaan sebelum selesai) |

Section lama digeser: 6 -> 7, 7 -> 8, 8 -> 9, 9 -> 10. Rujukan "Checklist poin 6" ikut
diperbarui jadi "poin 7".

Rujukan aturan ini juga ditambahkan di `AGENTS.md` bagian **Larangan**, supaya sesi baru
langsung melihat sebelum menulis kode.

## Kenapa pakai `npx flue docs`

Dari `cli/docs.md`: dokumentasi ikut terpasang di paket `@flue/cli`, dan *"reads from the local
installation and makes no network requests, so the content always matches the installed CLI
version rather than the live website."*

Artinya dokumen yang dibaca **selalu** cocok dengan versi yang dipakai (2.3.1), bukan versi
terbaru di internet. Ini persis yang dibutuhkan untuk membedakan kesalahan kita dari perubahan
framework.

## Verifikasi (bukan asumsi)

### Perintah benar-benar jalan

```
npx flue docs                          -> "Pages (95)"
npx flue docs read guide/channels      -> "# Channels ..."
npx flue docs search "attachment"      -> JSON results
```

### API yang disebut di aturan ada di dokumentasi

| API | Ditemukan di |
|---|---|
| `useModel` | docs (guide/ecosystem) |
| `useTool` | docs |
| `defineTool` | docs |
| `createAgentRouter` | docs |
| `setProvider` | docs |
| `createFlueClient` | docs |
| `DeliveredMessage` | `guide/channels.md` |
| `PromptImage` | `reference/agent-api.md` |

### Dua koreksi yang ditemukan saat menulis aturan

1. Saya awalnya menulis "93 halaman" — hasil sebenarnya **95**. Sudah diperbaiki dengan tidak
   menyebut angka (angka berubah tiap versi).
2. Saya awalnya menaruh `renderSignalMessage` di daftar API yang dipantau. Itu fungsi internal
   framework (dibaca dari source `packages/runtime`), **tidak** dipakai app dan tidak ada di
   dokumentasi publik. Sudah dihapus dari daftar.

Dua hal ini contoh persis dari masalah yang aturan ini cegah.

## Catatan teknis

- `npx flue docs` mencetak daftar halaman ke **stderr**, bukan stdout. Untuk pipe, pakai `2>&1`.
- `guide/migration` **hanya** membahas lompatan v1-beta -> v2.0.0. Untuk upgrade 2.x -> 2.y,
  panduannya changelog rilis, bukan halaman itu. Sudah dicatat di aturan agar tidak salah rujuk.

## Batas aturan ini

Aturan hanya mengikat **kode app** (`flue/apps/agent/`). Membaca source framework di
`flue/packages/` tetap **boleh dan dianjurkan** untuk memahami perilaku — yang dilarang adalah
mengeditnya untuk "memperbaiki", karena app memakai `@flue/runtime` dari npm sehingga edit di
sana tidak berpengaruh.

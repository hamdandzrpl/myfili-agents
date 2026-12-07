# CARA DUPLIKAT WORKSPACE — untuk klien baru

Panduan singkat. Tidak perlu membaca source code.

## Analoginya

Workspace ini adalah **satu set lengkap**: kode, alat build, dokumen, dan kotak `sandbox/` tempat
semuanya dirakit. Anda mau menyalin seluruh set itu untuk klien baru, tapi tanpa barang bawaan
berat hasil download.

## Satu perintah

```cmd
duplikat-workspace.cmd nama-klien
```

Hasil: folder `..\nama-klien\` berisi **salinan utuh** workspace ini.

Ukurannya **13 MB**, bukan 335 MB, karena empat hal ini tidak ikut:

| Tidak ikut | Ukuran | Kenapa |
|---|---|---|
| `sandbox\node_modules/` | 219,5 MB | dibuat ulang dengan `npm install` |
| `flue\.git/` | 47,6 MB | riwayat framework upstream, tidak perlu per klien |
| `flue\fl.zip` + `flue.zip` | 54,5 MB | arsip sisa, bukan bagian project |
| `sandbox\.env` + `auth_state/` | kecil | **rahasia**: API key asli & sesi WhatsApp |

`dist/` juga tidak ikut (hasil build, dibuat ulang oleh `pack.cmd`).

## Setelah duplikat

1. `cd ..\nama-klien`
2. Isi `sandbox\.env` — `CUSTOM_API_KEY`, `JINA_API_KEY`, `WA_*`
   (script sudah membuat file ini dari `.env.example`, isinya kosong)
3. `cd sandbox` lalu `npm install --ignore-scripts` — sekali saja, ~220 MB, 1-3 menit
4. Ubah peran agent di `flue\apps\agent\src\agents\agent.ts`
5. `JALANKAN.cmd` untuk uji lokal, `pack.cmd` untuk paket upload

## Cadangan pribadi (ikut rahasia)

Kalau yang Anda mau bukan project klien, tapi **cadangan lengkap** termasuk key dan sesi
WhatsApp:

```cmd
duplikat-workspace.cmd backup-2026-12-02 -IkutkanRahasia
```

Hasilnya membawa `.env` dan `auth_state/`. **Jangan berikan folder ini ke siapa pun**, dan jangan
simpan di tempat yang bisa diakses publik.

## Opsi lain

| Opsi | Arti |
|---|---|
| `-IkutkanRahasia` | ikutkan `.env` + `auth_state/` (hanya untuk cadangan pribadi) |
| `-IkutkanDist` | ikutkan `dist/` hasil build lama |
| `-IkutkanBerat` | ikutkan `node_modules/` + `.git/` (tambah 267 MB, hampir tidak pernah perlu) |
| `-Force` | timpa folder tujuan yang sudah ada |

## Soal role: JANGAN bikin workspace baru per role

**Satu klien = satu workspace.** Kalau klien punya beberapa peran kecil, semuanya di dalam satu
project. Tiga cara, dari paling simpel:

| Kebutuhan | Cara | Di mana |
|---|---|---|
| 1 peran, aturan sedikit | ubah teks instruksi | `src/agents/agent.ts` |
| Beberapa peran, banyak prosedur | skill per peran | `useSkill` |
| Perlu delegasi ("ahli stok", "ahli pajak") | subagent | `useSubagent` |

Ketiganya tidak menambah folder project. Dokumentasi resmi:
`npx flue docs read guide/subagents` dan `npx flue docs read guide/skills`.

Kalau Anda bikin workspace per role, Anda akan mengurus 3 `.env`, 3 `npm install`, 3 zip upload —
padahal cukup 1.

## Yang perlu diingat

- Script **membatalkan diri** kalau hasil salinan masih memuat `node_modules`, `.git`,
  `.env`, atau `auth_state/` di luar maksud. Jadi rahasia tidak lolos diam-diam.
- Kalau workspace ini nanti berubah (mis. perbaikan di channel WhatsApp), buat duplikat **baru**
  untuk klien berikutnya. Klien lama tidak ikut berubah.
- `npm install` **tidak** dijalankan otomatis oleh script ini. Itu langkah manual di atas.

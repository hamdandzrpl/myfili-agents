# Rencana upgrade Flue 2.3.1 -> 3.0.0-beta.4

Tanggal: 2026-12-18
Status: **RENCANA. Belum ada kode yang diubah.**
Sumber pembanding: `flue terbaru/` (clone `withastro/flue`, commit `ef08216`, tag `v3.0.0-beta.4`).
Target lama: `flue/apps/agent/` versi `2.3.1` yang sekarang jalan di panel.

Dokumen ini bisa dibaca ulang tanpa konteks chat. Semua angka dihitung dari kode kita sendiri,
bukan perkiraan.

---

## 0. Keputusan yang sudah diambil user (2026-12-18)

| Pertanyaan | Jawaban |
|---|---|
| Riwayat percakapan Flue 2 (`data/flue.db`) tidak terbaca di v3 | **Boleh kosong.** Yang penting tidak ada risiko ke klien. |
| Jalur kerja | **Branch `upgrade-flue3`.** `main` tetap 2.3.1 yang jalan. |
| Langkah pertama | **Dokumen rencana ini** sebelum menyentuh kode. |

Konsekuensi penting dari "boleh kosong": modul backup tidak perlu dibuat bisa membaca
satu-file-per-percakapan. Ini menghapus satu tahap kerja paling berisiko (lihat Tahap C).

---

## 1. Apa yang TIDAK berubah (jadi tidak perlu takut)

Upgrade ini **bukan** penggantian app. `flue/apps/agent/` bukan salinan upstream; itu app kita
sendiri dengan framework dari npm. Jadi tidak ada file kita yang "tertimpa" kecuali kita sengaja
menyalinnya.

| Tetap utuh | Bukti |
|---|---|
| Persona, nada bicara, `ATURAN_UMUM`, semua blok `useInstruction` | `src/agents/agent.ts` (502 baris), `instruksi-buku.ts`, `format-wa.ts` |
| Nama, deskripsi, dan skema `input` semua 91 tool | `defineTool(` 91 kali; hanya bentuk **return** yang berubah |
| Seluruh logika bisnis: pembukuan, gaji, sheets, backup, memori, devtools | `src/buku/`, `src/backup/`, `src/memori.ts` (94 file, 28.361 baris) |
| Skema SQLite milik kita: `agent.db`, `pembukuan.db` | Tidak disentuh framework, tidak ada migrasi |
| Model tetap lewat endpoint sendiri (`CUSTOM_BASE_URL`/`CUSTOM_MODEL`) | `src/provider.ts`; `setProvider` masih ada di v3 |
| Data klien di panel | Tidak ada yang di-upload; `data/` tidak ikut zip |

Yang berubah adalah **kabel** antara app dan framework, bukan isi app.

---

## 2. Perubahan yang WAJIB (kalau tidak, build/boot gagal)

Empat hal di bawah ini **fail keras** di v3, bukan sekadar berbeda perilaku.

### 2.1 `return { output: ... }` -> string

149 tempat di 13 file. Di v3, objek yang dikembalikan `run` dianggap *tool result envelope*, dan
`output` harus array content block (`{type:'text',text}`), bukan objek JSON.
Sumber: `packages/runtime/src/tool.ts` baris 159-235 (`resolveToolRun`, `checkOutput`).

Gejala kalau dibiarkan: setiap tool yang dipanggil model gagal dengan
`Tool "X" run() returned an invalid output`.

| File | Jumlah |
|---|---|
| `src/tools/gaji.ts` | 25 |
| `src/tools/buku.ts` | 22 |
| `src/tools/devtools.ts` | 19 |
| `src/tools/buku-admin.ts` | 19 |
| `src/tools/sheets.ts` | 17 |
| `src/tools/memori.ts` | 15 |
| `src/tools/backup.ts` | 11 |
| `src/tools/jadwal.ts` | 9 |
| `src/tools/masa-aktif.ts` | 4 |
| `src/tools/diagnosa-akses.ts` | 4 |
| `src/tools/dashboard.ts` | 2 |
| `src/tools/fetch.ts` | 1 |
| `src/tools/search.ts` | 1 |
| **Total** | **149** |

Perbaikan paling aman dan tidak mengubah apa yang dibaca model: `return JSON.stringify(hasil)`.
Model tetap menerima teks JSON yang sama persis seperti sekarang.

**Mengapa "sama persis" bukan klaim kosong:** saya baca mesin tool v2 yang sekarang jalan di
`sandbox/node_modules/@flue/runtime/dist/conversation-stream-store-BJbg7IHa.mjs` baris 2733:

```js
resolveToolRun(toolDef, await toolDef.run(parsed.context));
buildOutcome(false, resolved.output === void 0 ? "null" : JSON.stringify(resolved.output), ...)
```

Artinya **v2 pun sudah mengubah `output` menjadi `JSON.stringify`** sebelum diberikan ke model.
Jadi memindahkan `JSON.stringify` ke dalam tool kita menghasilkan string yang identik — bukan
sekadar mirip. Satu-satunya selisih di v2 adalah `output: undefined` menjadi `"null"`; di kode
kita tidak ada satu pun `output: undefined` atau `output: null` (sudah diperiksa), jadi tidak ada
perubahan perilaku sama sekali.


**Kabar baik yang sudah dipastikan (2026-12-18):** di seluruh `src/` kita **tidak ada** satu pun
`terminate: true`, `structuredOutput`, `isError`, atau skema `output:` di `defineTool`. Jadi
perubahan ini murni mekanis: ganti bungkus `{ output: X }` menjadi `JSON.stringify(X)`, tidak ada
logika yang perlu dipikirkan ulang. Hitungan `149` sudah diverifikasi dengan pencocokan regex
`return { output:`, bukan perkiraan.

### 2.2 `timeoutMs` dan `annotations` di definisi tool harus dihapus

v3 menolak key yang tidak dikenal (`assertKnownKeys`, `TOOL_DEFINITION_FIELDS`).
Key yang diizinkan hanya: `name`, `description`, `input`, `structuredOutput`, `harness`,
`sandbox`, `replay`, `run`.
Sumber: `packages/runtime/src/tool.ts` baris 44-53 dan 58-63.

Lokasi kita: `src/tools/fetch.ts:146-147` dan `src/tools/search.ts:176-177` (4 baris).
Pengganti deadline: gabungkan `AbortSignal.timeout(ms)` dengan `context.abortSignal` di `run`.

Yang sudah dipastikan aman: **hanya dua tool itu** yang memakai `timeoutMs`/`annotations`.
`src/tools/http.ts` (transport Jina) sudah lebih dulu memakai `AbortSignal.any([...])` +
`AbortSignal.timeout()`, jadi pola penggantinya **sudah ada di kode kita sendiri** dan tinggal
dipakai di dua tempat itu.

### 2.3 `signal` di `run` -> `context.abortSignal`

v3 menghapus `signal` dari context tool (`ToolContext` di `packages/runtime/src/types.ts`:
`toolCallId`, `taskId`, `context`, `log`).
Lokasi kita: `src/tools/fetch.ts:148`, `src/tools/search.ts:178`. Hanya dua tempat itu yang
destrukturisasi `run({ ..., signal })`; tidak ada `signal` di tool lain (sudah diperiksa semua 13
file `src/tools/*.ts`).

Bentuk pengganti (persis seperti v3): tipe `ToolContext` v3 berisi `toolCallId`, `taskId`,
`context`, `log` — dan `context.abortSignal` adalah sinyal Pi untuk panggilan itu
(`packages/runtime/src/types.ts`).

### 2.4 `db.ts` harus menunjuk **folder**, bukan berkas

`sqlite('./data/flue.db')` di v3 akan mencoba **mkdir** direktori bernama `flue.db`, dan itu
**gagal** karena di panel sudah ada **berkas** bernama `data/flue.db`. Jadi selain harus berupa
folder, namanya juga **harus baru** — tidak boleh memakai nama lama.

v3 memakai satu file SQLite per percakapan: `<directory>/<agent>/<id>.sqlite`.
Sumber: `packages/runtime/src/node/start.ts` (`export function sqlite(directory)`).

Lokasi kita: `src/db.ts:6`. Rencana: `sqlite('./data/agents')`.

**Detail yang perlu diketahui (dari `fileSegment()` di `start.ts`):** nama berkas adalah
`encodeURIComponent(<instance id>)` dengan `.` → `%2E` dan `*` → `%2A`. Instance id kita adalah
JID WhatsApp, jadi berkas akan bernama seperti
`data/agents/agent/628123456789%40s.whatsapp.net.sqlite`. Ini **tidak masalah** — hanya perlu
diketahui supaya tidak bingung saat melihat isi folder `data/agents/` di panel.

Berkas lama `data/flue.db` dibiarkan apa adanya (tidak dibaca, tidak dihapus). Tidak ada risiko
ke data klien.

---

## 3. Perubahan yang mengubah perilaku (tidak fail, tapi harus dikerjakan)

### 3.1 `src/log.ts` ditulis ulang (174 baris)

`observe()`, `FlueObservation`, `FlueErrorInfo` **dihapus** di v3. Penggantinya `onReport(report)`
yang hanya membawa `kind` + `error`.

Bukti dari `packages/runtime/src/report.ts` (seluruh isi file itu ~46 baris, sudah dibaca):
- `onReport(next: (report: Report) => void)` — satu handler untuk seluruh proses, **setiap
  pemanggilan menimpa handler sebelumnya** (sama seperti registry provider).
- `report.kind` bertipe `Report.kind` dari `@earendil-works/pi-durable`, isinya `kind` + `error`.
- Handler yang melempar error akan **dibuang diam-diam** oleh framework, jadi penanganan kita
  wajib punya `try/catch` sendiri.

Yang hilang bersamanya: pembedaan kita atas `submission_settled`, `submission_recovery`,
`turn`, `tool`, `compaction` — termasuk kebijakan "galat per-turn hanya dicatat lokal,
hanya settlement gagal yang dikirim ke dev".

Karena `onReport` didaftarkan di `app.ts`, dan `pasangPenangkapGalat()` **sudah dipanggil dari
`app.ts:13`** (bukan dari `boot.mjs`), titik pasangnya aman dan tidak perlu dipindah.

Rencana pengganti: `onReport` untuk kegagalan latar + tetap pertahankan
`uncaughtException`/`unhandledRejection`. Detail per-turn/per-tool **tidak bisa lagi** diambil
dari framework; kalau masih dibutuhkan, harus ditangkap di dalam tool kita sendiri.
Ini keputusan terpisah (lihat bagian 7).

**Daftar `kind` resmi v3** (dibaca dari `docs/reference/agent-api.md`): `storage_failed`,
`task_faulted`, `task_interrupted`, `migration_failed`, `task_outdated`, `task_error`,
`extension_error`, `host_error`, `listener_error`.

Yang penting untuk `src/log.ts`:

1. **`instanceId` tidak ada di `Report`.** `observe()` dulu memberi `obs.instanceId` (JID), dan
   log kita memakainya untuk (a) menyamarkan nomor dan (b) membedakan percakapan internal
   `jadwal-*` supaya kegagalannya tidak dikirim ke dev sebagai alert. Di v3, yang tersedia hanya
   `task.conversationId` untuk jenis task. **Cara memulihkan JID harus diputuskan** — kalau
   tidak, `percakapanInternal()` mati dan tiap kegagalan job jadwal akan mengirim alert ke dev.
2. **Tidak ada `isError`.** Semua report adalah kegagalan; tidak perlu lagi menyaring
   `if (!obs.isError) return`.
3. **Tidak ada `turn`/`tool`/`compaction`/`submission_settled`.** Jadi empat dari lima jenis
   pencatatan kita hilang. `catatSaja('model', …)` dan `catatSaja('tool:…', …)` — yang mengisi
   `lihat_galat` — tidak punya sumber lagi.
4. **`type ToolOutputSerializationError` dkk. dihapus**, dan galat tool sekarang muncul sebagai
   `extension_error`. Pemetaan kode di `pesanGalat()` perlu diperiksa.

### 3.2 `response.usage` dihapus dari `useResponseFinish`

Lokasi kita: `src/agents/agent.ts:174` (`const u = response.usage;`) dan blok `catatPemakaian`.

Di v3, `useResponseFinish` menerima `{ metadata, response, log }`, dan `response` hanya berisi
`messages: readonly Message[]`. Sumber: `packages/runtime/src/types.ts`
(`interface AgentResponse { readonly messages: readonly Message[] }`).

Bentuk `Usage` pi-ai (sudah dibaca dari `pi-ai` 1.7 yang terpasang di `sandbox/`, dan 1.8 tidak
mengubahnya karena tipe ini milik pi-ai, bukan Flue):
`{ input, output, cacheRead, cacheWrite, cacheWrite1h?, reasoning?, imageOutput?, totalTokens, cost }`.

Artinya penggantinya bisa **persis** mempertahankan angka yang sekarang dicatat:

```ts
useResponseFinish(({ response }) => {
  const u = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0 };
  for (const m of response.messages) {
    if (m.role !== 'assistant') continue;
    u.input += m.usage.input;
    u.output += m.usage.output;
    u.cacheRead += m.usage.cacheRead;
    u.cacheWrite += m.usage.cacheWrite;
    u.totalTokens += m.usage.totalTokens;
  }
  // lalu catatPemakaian({ ..., ...u }) seperti sekarang
});
```

Catatan penting: callback ini **sinkron** di v3 — mengembalikan Promise = throw
(`ResponseMetadataCallback` di `types.ts`). Blok kita sekarang sinkron dan tetap sinkron setelah
diubah, jadi aman. Tetap pertahankan `try/catch` supaya pencatatan biaya tidak membunuh balasan.

`useAgentFinish` (dipakai di `agent.ts:236`) **boleh async** — tanda tangan v3:
`useAgentFinish(run: (ctx: AgentFinishContext) => void | Promise<void>)`
(`packages/runtime/src/lifecycle.ts:311`). Jadi blok dashboard kita tidak perlu diubah.

### 3.3 SDK: `send()` -> `dispatch()`, `read()` tidak lagi melempar

Lokasi produksi: **dua** pemakai `createFlueClient` — `src/channels/whatsapp.ts:881/889` dan
`src/jadwal.ts:91/102`. Keduanya memakai pola `send({ message, signal })`, jadi keduanya kena
perpindahan posisi `signal` yang sama.

Perbedaan bentuk panggilan yang paling mudah terlewat: **`signal` pindah posisi.**
Di v2 `signal` ada **di dalam** objek yang dikirim; di v3 `signal` menjadi argumen **kedua**
(`RequestOptions`). Kalau ini tidak diubah, `signal` akan ditolak sebagai key tak dikenal.

```ts
// Flue 2 (kode kita sekarang)
const diterima = await klien.send({ message: {...}, signal: pembatal.signal });
balasan = await klien.read(diterima, { signal: pembatal.signal });

// Flue 3
const diterima = await klien.dispatch({ message: {...} }, { signal: pembatal.signal });
balasan = await klien.read(diterima, { signal: pembatal.signal });
```

`read()` di v3 mengembalikan reply dengan `status: 'done' | 'unanswered'` dan **tidak** melempar
untuk submission yang tidak terjawab. Bentuk balasan v3:
`{ submissionId, requestId?, text, data, metadata?, status, reason?, detail? }`.
`text` **selalu ada** (string kosong kalau tidak ada) — jadi baris `(balasan.text ?? '')` kita
tetap aman. Yang **wajib** ditambah: cabang `status === 'unanswered'` yang mencatat `reason`
(`'aborted' | 'faulted' | 'reset' | 'turn_limit' | …`) ke `laporGalat`, supaya kegagalan tidak
berubah menjadi "agent selesai tanpa teks" yang membingungkan.

Isi lengkap permukaan SDK v3 (dibaca dari `packages/sdk/src/client.ts`) — inilah **semua** yang
tersedia: `dispatch`, `read`, `abortSubmission`, `abort`, `view`, `watch`, `entries`.
Yang hilang: `send`, `history`, `historyBefore`, `observe`, `attachmentUrl`.
Catatan: `FlueApiError` **tetap ada**; `FlueExecutionError`/`AgentRunError` yang dihapus.

Lokasi uji: **15 file** memakai `send`/`read` (dihitung langsung, bukan perkiraan):
`e2e-buku`, `e2e-gaji`, `e2e-jadwal`, `e2e-memori`, `e2e-nametag`, `e2e-pemakaian`,
`uji-ekspor`, `uji-model-nyata-batch`, `uji-model-nyata-dashboard`, `uji-model-nyata-ekspor`,
`uji-model-nyata-foto`, `uji-model-nyata-hpp`, `uji-model-nyata-nametag`, `uji-panel`,
`ukur-token`.

### 3.4 `compaction.model` dihapus

`CUSTOM_KOMPAKSI_MODEL` tidak berlaku lagi; ringkasan selalu memakai model agent.
`reserveTokens` dan `keepRecentTokens` tetap ada.
Lokasi kita: `src/provider.ts` fungsi `opsiModel()` baris 98-122.
Sumber: `migration.md` bagian "Other changes"; `packages/runtime/src/types.ts:457`.

### 3.5 Batas gambar 14 MiB -> ~4.5 MiB

v3: `MAX_IMAGE_DATA_LENGTH = DEFAULT_IMAGE_LIMITS.maxBytes` (4.718.592 karakter base64).
Kita masih memakai `BATAS_GAMBAR_BASE64 = 14 * 1024 * 1024`
(`src/channels/whatsapp.ts`, sekitar baris 452).
Sumber: `packages/runtime/src/entries.ts:362`; CHANGELOG 3.0.0-beta.4.

Akibat kalau tidak diubah: gambar 5-14 MB lolos pemeriksaan kita lalu ditolak runtime
dengan 400. Turunkan batas kita, dan sebut angka barunya di pesan ke user.

### 3.6 Pesan yang datang saat agent sibuk

v2: pesan bergabung ke respons yang sedang berjalan.
v3: menunggu respons selesai, lalu dapat respons sendiri (`whenBusy` default `followUp`).
Kita sudah menggabungkan pesan masuk per JID (`KIRIM_GABUNG_MS`), jadi dampaknya kecil, tetapi
interaksi dengan batas balasan 4 menit perlu diuji ulang: `abort` pada `read()` hanya
menghentikan pembacaan, bukan submission-nya.

### 3.7 Uji kita membaca `.output` 907 kali — tapi hampir semuanya lewat satu pintu

Ini temuan yang **mengubah besar perkiraan beban** dan tidak ada di perkiraan awal.

Karena tool v3 mengembalikan **string**, setiap `hasil.output.foo` di uji akan menjadi
`undefined` dan seluruh 2.835 cek gagal. Angkanya besar: **907 rujukan `.output` di 36 file** —
dari jumlah itu, 2 bukan output tool (`e2e-pemakaian.mjs:128` dan `uji-pemakaian.mjs:101` membaca
`usage` model), jadi **±905 milik tool**.

Kabar baiknya, polanya seragam. **23 file** memakai satu pembungkus yang sama:

```js
const jalankan = (tool, data = {}) => tool.run({ data });
```

Karena itu, semua 907 pembacaan bisa diselamatkan dengan **satu baris per file**:

```js
const jalankan = async (tool, data = {}) => {
  const r = await tool.run({ data });
  return { output: typeof r === 'string' ? JSON.parse(r) : r };
};
```

Cek asersi tidak perlu disentuh sama sekali — `hasil.output.foo` tetap bekerja, dan nilainya
sama persis karena isi JSON-nya memang data yang sama.

**Sisanya 14 file** memanggil `tool.run({ data })` langsung lalu membaca `.output`
(`e2e-pemakaian`, `uji-auto-pulih`, `uji-backup-alur-jam`, `uji-backup-kirim-berkala`,
`uji-buku-admin-sendiri`, `uji-identitas-lid`, `uji-impor-abk`, `uji-kategori-usaha`,
`uji-nametag`, `uji-pemakaian`, `uji-sheets`, `uji-sheets-daftar`, `uji-sheets-manual`,
`uji-sheets-xlsx`). Di sini pembungkus yang sama ditambahkan, lalu pemanggilan langsungnya
dialihkan ke pembungkus itu.

**Peringatan:** `JSON.parse` di pembungkus hanya untuk uji. Tool produksi **tidak** perlu
membungkus apa pun — cukup `return JSON.stringify(...)`. Jangan sampai pola uji ikut masuk ke `src/`.

Satu pengecualian yang harus diperiksa manual: `e2e-pemakaian.mjs:128` membaca
`satu[0]?.output === 10`, dan itu **bukan** output tool melainkan `usage` dari model. Jangan
ikut diubah.

---

## 4. Dependency (`flue/apps/agent/package.json`)

Syarat v3 dibaca dari `packages/runtime/package.json` dan `packages/vite/package.json`
(`dependencies` + `peerDependencies`), lalu dibandingkan dengan versi yang **benar-benar
terpasang** di `sandbox/node_modules/` — bukan dengan angka di `package.json`.

| Paket | Di `package.json` | Terpasang di sandbox | Syarat v3 | Perlu diubah? |
|---|---|---|---|---|
| `@flue/runtime` | `2.3.1` | `2.3.1` | `3.0.0-beta.4` | **Ya** |
| `@flue/sdk` | `2.3.1` | `2.3.1` | `3.0.0-beta.4` | **Ya** |
| `@flue/cli` (dev) | `2.3.1` | `2.3.1` | `3.0.0-beta.4` | **Ya** |
| `@flue/vite` (dev) | `2.3.1` | `2.3.1` | `3.0.0-beta.4` | **Ya** |
| `@earendil-works/pi-ai` | `1.7.0` | `1.7.0` | **`1.8.0` persis** | **Ya** |
| `hono` | `^4.12.32` | `4.13.23` | `^4.13.13` | **Tidak** — sudah memenuhi |
| `vite` (dev) | `^8.1.2` | `8.4.0` | peer `^8.0.0` | **Tidak** — sudah memenuhi |
| `valibot` | `^1.1.0` | `1.5.0` | `^1.5.0` | **Tidak** — sudah memenuhi |

Jadi yang berubah **hanya lima baris**, bukan delapan. Ini mengecilkan risiko: `hono` tidak ikut
naik, sehingga tidak ada perubahan perilaku Hono yang perlu diuji ulang.

`pi-ai` **wajib `1.8.0` tanpa `^`**: dokumentasi v3 menyebut proyek dan Flue harus memakai satu
salinan pi-ai yang sama persis, kalau tidak tipe `Provider`/`Usage` bisa berbeda.

npm dist-tag saat ini: `latest = 2.3.1`, `next = 3.0.0-beta.4`.
Artinya `npm i @flue/runtime` **tidak** akan mengambil v3; harus pin eksplisit.

**Install butuh izin user** (`AGENTS.md`). Karena `@flue/vite` 3.0.0-beta.4 menarik
`agents`, `@cloudflare/vite-plugin`, dan `tinyglobby` (dependency build-nya), perkiraan tambahan
disk lebih besar daripada upgrade biasa — puluhan hingga ~100 MB di `sandbox/node_modules`.
Angka tepatnya baru diketahui setelah install.

---

## 5. Tahapan kerja

### Progres (diperbarui saat kerja)

| Tahap | Status 2026-12-18 |
|---|---|
| A — mekanis | **SELESAI**, commit `5636695` di `upgrade-flue3`. Suite **3177 cek LULUS / 0 GAGAL / 71 berkas** (masih di Flue 2, jadi bukti bahwa perubahan tidak merusak apa pun). |
| B — butuh install | **MENUNGGU IZIN** `npm install`. |
| C — backup + uji | belum |
| D — dokumen | belum |

### Tahap A — mekanis, tanpa install
1. `git switch -c upgrade-flue3` dari `main`.
2. Tambah `flue terbaru/` ke `.gitignore` (30 MB, jangan sampai ikut `git add -A`).
3. Ubah **lima baris** `package.json`: empat paket `@flue/*` -> `3.0.0-beta.4` (pin tanpa `^`),
   `@earendil-works/pi-ai` `1.7.0` -> `1.8.0` (pin tanpa `^`). `hono`, `vite`, `valibot`
   **tidak disentuh** (sudah memenuhi syarat v3, lihat bagian 4).
4. `src/db.ts` -> `sqlite('./data/agents')`.
5. **Sekaligus, sebagai satu pasangan:** 149 `return { output: ... }` -> `JSON.stringify(...)`
   **dan** pembungkus uji `.output` (bagian 3.7). Jangan dipisah.
6. Hapus `timeoutMs` + `annotations`, ganti `signal` -> `context.abortSignal` (2 tool).
7. `opsiModel()`: buang cabang `model`.

Verifikasi Tahap A tanpa install: `grep -c "return { output"` di `src/` harus **0**, dan suite uji
harus **tetap LULUS di v2** (pembungkus `JSON.parse` juga bekerja untuk v2 karena v2 memberi
`{ output: {...} }` — jadi jaring pengaman tetap utuh sampai v3 terpasang).

### Tahap B — butuh install (izin dulu)
8. `npm install --ignore-scripts` di `sandbox/`, lalu salin `package-lock.json` balik.
9. `src/log.ts` ditulis ulang dengan `onReport`.
10. `src/agents/agent.ts`: usage dari `response.messages`.
11. `src/channels/whatsapp.ts` + `src/jadwal.ts`: `dispatch`/`read` + cabang `status`,
    batas gambar 4.5 MiB.
12. `npx vite build`. Perbaiki galat tipe sampai bersih.

### Tahap C — backup dan uji

**C.1 Membuang `flue` dari modul backup.** Enam titik, semuanya di `src/backup/salinan.ts`
(diperiksa satu per satu, bukan perkiraan):

| Baris | Isi sekarang | Menjadi |
|---|---|---|
| 14 | `export type NamaDb = 'agent' \| 'pembukuan' \| 'flue';` | `'agent' \| 'pembukuan'` |
| 26-31 | `TABEL_KUNCI` punya kunci `flue: []` | hapus kunci itu |
| 33-35 | `daftarDb()` mengembalikan `['agent','pembukuan','flue']` | `['agent','pembukuan']` |
| 37-41 | `jalurDb()` punya cabang `return ... 'data/flue.db'` | hapus cabang itu |

Sisanya ikut otomatis karena semuanya memakai `daftarDb()`:
- `salinan.ts:122` `ringkasSekarang()` — pratinjau pemulihan tidak lagi menyebut flue.
- `paket.ts` — `daftarNama = mode === 'memori' ? ['agent'] : daftarDb()`; `.abk` tidak lagi
  membawa `data/flue.db`.
- `paket.ts:328` `skema: { agent: 0, pembukuan: …, flue: 0 }` — kunci `flue: 0` sebaiknya
  dihapus juga supaya manifest tidak menyebut DB yang tidak ada. **Catatan kompatibilitas:**
  paket lama tetap terbaca karena pembaca hanya memakai `manifest.skema.pembukuan`.

`pulihkan-boot.mjs` **tidak perlu diubah** untuk ini: hanya komentar yang menyebut flue.db
(baris 2, 86, 175-176). Logikanya menukar folder `data/` utuh untuk mode non-memori, dan untuk
mode `memori` hanya menukar `agent.db` — keduanya tetap benar setelah flue dibuang.

**C.2 Uji.** 12 file menyebut `flue.db` (dihitung langsung):
`e2e-jadwal`, `uji-backup-alur-jam`, `uji-backup-jadwal`, `uji-backup-memori`,
`uji-backup-paket`, `uji-backup-pulih`, `uji-backup-sidik`, `uji-backup-tool`,
`uji-cocokkan-paket`, `uji-impor-abk`, `uji-impor-folder`, `uji-reset`.
Karena `uji-backup-*` menguji **isi paket**, cek-nya diubah menjadi "flue **tidak** ada di paket",
bukan dihapus begitu saja.

15 file uji lain memakai SDK `send`/`read` (daftar di bagian 3.3).

**C.2b Pembungkus uji untuk `.output` (bagian 3.7).** Kerjakan **bersamaan** dengan langkah 5
(mengubah `return { output }`), bukan sesudahnya. Kalau tidak, suite langsung merah dan tidak
bisa dipakai sebagai jaring pengaman untuk langkah-langkah berikutnya. 23 file mendapat pembungkus
`jalankan` baru; 14 file pemanggil langsung dialihkan ke pembungkus.

**C.3 Bukti wajib.**
16. `test/jalankan-semua-uji.cmd` harus LULUS (baseline sekarang 2.835 cek).
17. Boot nyata: `node boot.mjs` dengan `WA_ENABLED=false`, cek `/healthz` 200, dan pastikan
    `data/agents/` terbentuk saat percakapan pertama.
18. Uji satu percakapan nyata dengan data uji, bukan data klien.

### Tahap D — dokumen
19. Perbarui `docs/FLUE-CONTRACT.md` (tabel permukaan API berubah besar).
20. Perbarui `docs/DECISIONS.md`, `docs/STATUS.md`, `AGENTS.md` bagian "Kondisi app".
21. Laporan `artifacts/2026-12-xx-upgrade-flue3.md`.

---

## 6. Yang belum terbukti dan harus diverifikasi saat implementasi

Jangan dikarang. Kalau salah satu ini ternyata berbeda, catat dan tanya.

| # | Belum terbukti | Cara verifikasi | Status 2026-12-18 |
|---|---|---|---|
| 1 | `samplingParams` (temperature) masih diterima di objek Model pi-ai 1.8 | Baca tipe `Model` setelah install | **Sebagian terbukti**: `samplingParams` ada di tipe `Model` pi-ai **1.7** yang terpasang (`sandbox/node_modules/@earendil-works/pi-ai/dist/types.d.ts:696`), dan tipe `Model` milik pi-ai bukan Flue, jadi v3 tidak mengubahnya. Dikonfirmasi ulang setelah install. |
| 2 | `openAICompletionsApi` dari `@earendil-works/pi-ai/api/openai-completions.lazy` masih ada di 1.8 | Cek export paket setelah install | **Terbukti dari dokumentasi v3**: `apps/docs/.../guide/models.md:173` dan `reference/provider-api.md:53` memakai import yang **sama persis** untuk custom provider. Provider kita tidak perlu diubah. |
| 3 | `flue.config.ts` tidak wajib untuk target Node | Buktikan lewat build | **Terbukti**: dokumentasi menyebut opsional, `src/` adalah source root, dan entry `app`/`db` dicari otomatis sebagai `<sourceRoot>/app.ts` + `<sourceRoot>/db.ts` (`config.ts:237-251`). Kita punya `src/app.ts` dan `src/db.ts` — persis nama yang dicari. Hanya **satu** modul `'use agent'` (`src/agents/agent.ts:1`), dan default scan = seluruh source root. Jadi `vite.config.ts` kita tidak perlu diubah. |
| 4 | `onReport` cukup menggantikan seluruh kebutuhan `src/log.ts` | Uji dengan galat yang disengaja | **Belum terbukti** — ini keputusan bagian 7 nomor 1. |
| 5 | Tool `input` skema Valibot masih kompatibel (Standard Schema) | Buktikan dengan build | **Sebagian terbukti**: `ToolInputSchema = StandardSchemaV1<...>` di `types.ts` v3, dan Valibot mengimplementasikan Standard Schema. Kita pakai `v` (valibot) di semua 91 tool. |
| 6 | `useAgentFinish` boleh `async` di v3 | Baca tanda tangan | **Terbukti**: `useAgentFinish(run: (ctx) => void \| Promise<void>)`, `lifecycle.ts:311`. |
| 7 | `createAgentRouter` masih ada & bentuknya sama | Baca `packages/runtime/src/routing.ts` | **Terbukti**: `export function createAgentRouter(agent: Agent): Hono` — sama seperti v2. `src/server.ts` tidak perlu diubah. |
| 8 | `setProvider` masih ada | Baca `packages/runtime/src/index.ts:38` | **Terbukti**: masih diekspor dari `./model.ts`. |
| 9 | Entry build tetap `dist/server.mjs` dan membaca `PORT` | Baca `packages/vite/src/bootstrap/node-entry.ts` | **Terbukti**: `port: Number.parseInt(process.env.PORT \|\| '3000', 10)`. `boot.mjs` + `pack-upload.ps1` tidak berubah. |

---

## 7. Keputusan yang masih terbuka

1. **`src/log.ts` setelah `onReport`.** Ini keputusan **produk**, bukan teknis, dan harus dijawab
   sebelum Tahap B karena menyangkut "apakah kamu masih akan diberi tahu kalau bot rusak".

   Yang **pasti hilang** di v3 (tidak bisa dipulihkan dari framework):
   - catatan `turn` (galat model per balasan) → sekarang mengisi `lihat_galat`
   - catatan `tool:<nama>` (galat tool per panggilan) → sekarang mengisi `lihat_galat`
   - `submission_settled` (satu-satunya sinyal "user tidak dapat jawaban") → **digantikan** oleh
     `task_faulted` / `task_interrupted` / `storage_failed` di `onReport`, jadi bagian ini
     sebenarnya **lebih baik** di v3.

   Yang **masih bisa dipertahankan** dengan kerja tambahan: catatan tool — caranya lihat pilihan B.

   Tiga pilihan:

   **A. Cukup `onReport` saja (paling sederhana).** Galat fatal tetap sampai ke dev lewat
   WhatsApp. Yang hilang: riwayat galat per-turn/per-tool di `lihat_galat`. Bot tetap jujur ke
   user; diagnosis lewat log panel jadi lebih terbatas.

   **B. `onReport` + pembungkus `run` di `defineTool` (rekomendasi).** Tambah satu modul kecil
   `src/tools/define.ts` yang mengekspor `defineTool` versi terbungkus, lalu ganti **13 baris
   import** (satu per file) dari `import { defineTool } from '@flue/runtime'` menjadi
   `import { defineTool } from './define.ts'`. Semua **91** `defineTool(...)` otomatis ikut tanpa
   disentuh. Biaya: ~30 baris di satu tempat. Ini mempertahankan hampir seluruh nilai
   `lihat_galat`.

      Dua detail v3 yang **wajib diperhatikan** saat menulis pembungkus itu (dibaca dari
      `packages/runtime/src/tool.ts`):
      - `defineTool` mengembalikan `Object.freeze({ ...definition })`, jadi `run` **tidak bisa**
        ditimpa setelah pemanggilan. Pembungkusan harus terjadi **sebelum** `defineTool` dipanggil:
        ambil `definition.run`, ganti dengan versi terbungkus, lalu serahkan ke `defineTool` asli.
      - `assertKnownKeys` menolak key tak dikenal. Pembungkus **tidak boleh** menambah key baru ke
        definisi (mis. `namaAsli`); cukup bungkus `run`.
      - Tanda tangan `run` generik mengikuti lima parameter tipe `ToolDefinition`. Pembungkus harus
        meneruskan generik itu apa adanya, atau memakai `any` sempit dengan komentar alasan.
        Ini satu-satunya bagian yang berpotensi memakan waktu karena galat tipe, bukan logika.

   **C. Tunda.** Pakai A dulu untuk naik versi, tambahkan B setelah v3 terbukti stabil di panel.

2. **Backup: buang `flue` seluruhnya, atau simpan folder `data/agents/` sebagai arsip?**
   Rekomendasi: buang. Paket `.abk` jadi lebih kecil dan pemulihan lebih sederhana.
   (Kalau kamu pilih menyimpan, biayanya besar: `data/agents/` berisi satu berkas per nomor,
   jadi paket harus di-zip per folder, dan `pulihkan-boot.mjs` harus bisa menukar banyak berkas.)

3. **`CUSTOM_KOMPAKSI_MODEL`.** Env ini akan berhenti berpengaruh. Hapus dari dokumentasi
   atau biarkan dengan peringatan log saat boot?

---

## 8. Risiko, diurutkan dari yang paling berbahaya

| # | Risiko | Mitigasi |
|---|---|---|
| 1 | v3 masih **beta**; API bisa berubah lagi sebelum stabil | Semua `@flue/*` dipin tanpa `^`. `main` tetap 2.3.1 yang terbukti jalan. |
| 2 | 149 titik `return { output }` — satu terlewat = tool mati saat dipanggil model | Ganti mekanis semua, lalu uji tiap tool yang terpasang. Bisa diperiksa sekali jalan: `grep -c "return { output"` harus **0** setelah selesai. |
| 3 | ±905 pembacaan `.output` tool di uji (bagian 3.7) — kalau dikerjakan setelah kode diubah, suite merah dan jaring pengaman hilang | Kerjakan pembungkus uji **bersamaan** dengan langkah 5, bukan sesudahnya |
| 4 | `log.ts` kehilangan detail diagnosis | Putuskan bagian 7 nomor 1 sebelum Tahap B |
| 5 | 2.835 cek uji harus dibuktikan ulang; 40+ file menyentuh area yang berubah | Kerjakan Tahap C sebagai blok tersendiri, jangan dicampur |
| 6 | Batas gambar turun 3x | Sebut angka baru di pesan ke user |
| 7 | Belum diuji di panel | Jangan klaim jalan di server tanpa log panel |

---

## 9. Cara membatalkan

```
git switch main
```
`main` tidak disentuh sama sekali oleh rencana ini. Tidak ada file di `flue/apps/agent/` yang
hilang selama semua perubahan ada di branch `upgrade-flue3`.

`flue terbaru/` boleh dihapus kapan saja setelah upgrade selesai; ia hanya bahan rujukan.

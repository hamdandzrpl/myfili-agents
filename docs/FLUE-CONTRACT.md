# KONTRAK FLUE

Daftar **permukaan Flue yang benar-benar dipakai app ini**, beserta halaman dokumentasi
resminya. Tujuannya: kalau Flue rilis versi baru dan ada yang rusak, kita bisa langsung menunjuk
API mana yang berubah, bukan menebak dari seluruh kode.

Aturan pemakaiannya ada di `docs/RULES.md` §5. Versi dipin **`3.0.0-beta.4`** (tanpa `^`),
di branch `upgrade-flue3`. `main` masih `2.3.1` (yang terbukti jalan di panel).

Cara memeriksa ulang setelah upgrade:

```cmd
cd sandbox
node node_modules\@flue\cli\bin\flue.mjs docs read reference/agent-hooks-api
node node_modules\@flue\cli\bin\flue.mjs docs search "nama api yang dicurigai"
```

(`npx flue` tetap jalan; perintah di atas dipakai karena `npx` tidak selalu ada di PATH.)

## 1. Permukaan yang dipakai

| # | Kemampuan | API resmi | Halaman dokumentasi | Dipakai di |
|---|---|---|---|---|
| 1 | Model | `useModel(spec, { thinkingLevel?, compaction? })` — **tanpa `compaction.model`** di v3 | `reference/agent-hooks-api` §useModel | `src/agents/agent.ts` |
| 2 | Tool | `defineTool({ name, description, input, run })` + `useTool`; `run` **mengembalikan string** (bukan `{ output }`) | `guide/tools`, `reference/agent-api` §definetool | `src/tools/*.ts` |
| 3 | Instruksi tambahan | `useInstruction(text)` | `reference/agent-hooks-api` §useinstruction | `src/agents/agent.ts` |
| 4 | Props agent | `AgentProps { id }` | `reference/agent-api` §agentprops | `src/agents/agent.ts` |
| 5 | Identitas agent | `Agent.agentName = 'agent'` | `reference/agent-api` §agent-statics | `src/agents/agent.ts` |
| 6 | Route agent | `createAgentRouter(Agent)` | `reference/agent-api` §createagentrouter | `src/server.ts` |
| 7 | Penyimpanan percakapan | `sqlite(folder)` dari `@flue/runtime/node` — argumen **folder**, satu berkas per percakapan | `guide/database`, `reference/data-persistence-api` §sqlite | `src/db.ts` |
| 8 | Laporan latar belakang | `onReport(handler)` + `Report` (`task_faulted`, `storage_failed`, ...). **`observe()` sudah dihapus.** Ginjal: hanya *mendaftarkan* handler | `reference/agent-api` §onReport | `src/log.ts` |
| 9 | Konteks tool | `context.abortSignal` (pengganti `signal` per tool); `harness` tidak lagi ada di konteks tool | `guide/migration`, `reference/agent-api` §toolcontext | `src/tools/fetch.ts`, `src/tools/search.ts`, `src/tools/jaga.ts` |
| 10 | Jenis pesan | `DeliveredMessage`: `kind: 'user'` / `kind: 'signal'` | `reference/agent-api` §deliveredmessage | `src/channels/whatsapp.ts` |
| 11 | Lampiran | `DeliveredAttachment` (`type: 'image'`, base64) — batas v3 `MAX_IMAGE_DATA_LENGTH` = **4.718.592** karakter | `reference/agent-api` §deliveredattachment | `src/channels/whatsapp.ts` |
| 12 | Klien SDK | `createFlueClient({ url, fetch, headers?, token? })` → `dispatch(request, options?)` + `read(receipt, options?)` | `sdk/create-flue-client`, `sdk/flue-client` | `src/channels/whatsapp.ts`, `src/jadwal.ts` |
| 13 | Balasan agent | `AgentReply`: `{ status: 'done', text, data }` atau `{ status: 'unanswered', reason, detail }` — `read()` **tidak melempar** saat gagal | `sdk/flue-client` §AgentReply | `src/channels/whatsapp.ts`, `src/jadwal.ts` |
| 14 | Provider custom | `setProvider(createProvider({...}))` | `guide/models` §custom-providers, `reference/provider-api` | `src/provider.ts` |
| 15 | Metadata model | field `input`, `contextWindow`, `maxTokens`, `reasoning`, `cost` | `guide/models` §custom-providers | `src/provider.ts` |
| 16 | Middleware route | Hono `app.use('/agents/*', ...)` | `guide/routing` §protecting-your-agents | `src/server.ts` |
| 17 | Scheduler | Scheduler apa pun di `app.ts` + panggil agent lewat route HTTP | `guide/schedules` §scheduling-on-nodejs, §external-schedulers | `src/jadwal.ts` |
| 18 | Pemakaian token | `useResponseFinish` / `useAgentFinish`: `response.usage` **dihapus**; jumlahkan `usage` pesan asisten di `response.messages` | `guide/migration`, `reference/agent-hooks-api` | `src/agents/agent.ts` |

## 2. Yang SENGAJA tidak dipakai

| Kemampuan | Alasan |
|---|---|
| `dispatch()` / `init()` dari `app.ts` | Agent di `app.ts` adalah salinan modul yang berbeda dari hasil scan `'use agent'`, jadi ditolak `target agent is not registered in this built application`. Job terjadwal memakai route HTTP (`createFlueClient` + `app.fetch`) seperti channel. Lihat `docs/DECISIONS.md`. |
| `usePersistentState` | Memori lintas user butuh satu penyimpanan yang bisa dibaca dari chat dev. State per instance tidak bisa. Dipakai SQLite sendiri (`src/memori.ts`). |
| **File keluar lewat `DeliveredMessage` / tool** | Flue 3 tidak punya jalur file keluar: `defineTool.run` mengembalikan string, dan `dispatch`/`read` hanya membawa teks balasan (`file` part berasal dari lampiran **user**). Berkas dikirim lewat antrean `outbox` sendiri + `sock.sendMessage({ document | image })` di channel — **tanpa** menambah field ke `DeliveredMessage`. Lihat `docs/DECISIONS.md`. |
| `jagaTool()` untuk galat per-tool | Di Flue 3, Pi **tidak** melaporkan tool yang melempar galat biasa lewat `onReport` (hanya `cancel` dan pelanggaran structured output). Jadi galat per-tool dibungkus sendiri di `src/tools/jaga.ts`, dipasang lewat `pasangTool()`. Ini bukan API Flue. |
| `useSandbox`, `useSkill`, `useSubagent`, `useMcpConnection` | Belum dibutuhkan. Menambah tool/kemampuan harus lewat permintaan. |
| Cloudflare target, Durable Object | Deploy di Pterodactyl (Node), bukan Cloudflare. |
| Channel blueprint WhatsApp (`flue add channel whatsapp`) | Blueprint itu untuk WhatsApp Cloud API (webhook). Panel tidak punya HTTPS publik. Channel di sini memakai baileys. |

## 3. Batas yang dipegang app

- **`body` tetap string** pada `kind: 'user'`. Konteks pesan yang di-reply digabung ke `body`, bukan
  field baru. Field karangan tidak pernah ditambahkan ke `DeliveredMessage`.
- **`attachments` hanya gambar** (`image/*`) untuk jalur masuk ke model. **Dokumen masuk
  (CSV/XLSX) TIDAK diteruskan sebagai lampiran**: channel mengunduhnya sendiri lewat baileys,
  menyimpannya ke `data/masuk/`, lalu hanya menyebut nama + id berkas di `body`. Alasannya:
  `DeliveredDocumentAttachment` di SDK hanya menerima `application/pdf`, dan model tidak perlu
  menerima byte CSV/XLSX — tool `impor_karyawan` yang membacanya dari disk.
- **Satu percakapan per nomor** (JID ter-encode di URL). Bukan satu sesi untuk semua user.
- **Tool tidak memutuskan jawaban.** Tool hanya mengeksekusi argumen model.
- **Cron tidak menjawab user.** Isinya perawatan dan antrean notifikasi.
- **File keluar bukan bagian kontrak Flue.** Berkas ditulis kode ke `data/ekspor/`, didaftarkan
  di `outbox`, lalu channel mengirimnya lewat baileys. Kontrak `DeliveredMessage` tidak berubah.

## 3a. Dependency non-Flue yang dipakai untuk ekspor

Bukan API Flue, jadi tidak ada halamannya di dokumentasi Flue. Dicatat di sini supaya jelas
apa yang bukan bagian framework:

| Paket | Versi (pin) | Dipakai di | Alasan |
|---|---|---|---|
| `exceljs` | 4.4.0 | `src/buku/ekspor/xlsx.ts`, `src/buku/impor.ts` | XLSX lengkap (style, freeze, autofilter); juga dipakai membaca XLSX daftar karyawan |
| `pdfkit` | 0.21.0 | `src/buku/ekspor/pdf.ts` | font, wrap, pagination, metadata |
| `sharp` | 0.35.6 | `src/buku/ekspor/png.ts` | SVG -> PNG; sudah ada lewat `baileys`, kini eksplisit |

CSV dan ZIP **tidak** memakai dependency (ditulis sendiri, termasuk parser CSV impor).
Ketiganya di-import eksternal (bukan di-bundle); `sharp` wajib begitu karena binary native.

## 4. Kalau Flue rilis versi baru

1. Jangan upgrade langsung. Baca changelog + halaman yang terdampak.
2. Bandingkan tabel §1 dengan dokumentasi baru. Yang berubah, catat.
3. Uji ulang semua baris di `docs/STATUS.md` bagian "Yang sudah terbukti".
4. Perbarui file ini + `docs/DECISIONS.md` + `docs/STATUS.md`.
5. Kalau ada yang rusak: curigai perubahan framework dulu, bukan kode kita.

## 5. Uji cepat kepatuhan (sebelum menyatakan selesai)

1. Nama API yang saya pakai — ada di halaman dokumentasi mana? (tabel §1)
2. Kalau ada yang tidak ada di dokumentasi, apakah sudah dicatat di `DECISIONS.md`?
3. Apakah saya mengubah `flue/packages/`? (harusnya tidak)

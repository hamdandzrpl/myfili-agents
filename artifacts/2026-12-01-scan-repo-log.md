# Scan keamanan `withastro/flue` — 2026-12-01

## Verdict
Bersih. Clone lokal identik dengan upstream, tidak ada jejak tamper.

- Repo: `withastro/flue` — "The sandbox agent framework", Apache-2.0, 8.7k star / 530 fork,
  dibuat 2026-02-07, maintainer Fred K. Schott (tim Astro).
- HEAD lokal `129c6796fca8ea9b64fcfc86211b0dff5cfe05df` = tag `v2.3.1`
- Tree lokal `9d5b1916b62da63a83e787670c1e459e99b410e6` = tree upstream (sama persis)
- 961 file tracked, 27 author, working tree bersih, tanpa file untracked mencurigakan
- Commit unsigned (normal, GitHub squash)

## Hasil per kategori
| Pemeriksaan | Hasil |
|---|---|
| Lifecycle script (`preinstall`/`install`/`postinstall`/`prepare`/`prepublish`) di semua package.json | 0 |
| Binary / executable (`exe dll so dylib wasm jar ps1 cmd bat msi vbs`) | 0 |
| `eval` / `new Function` / `Function()` | 0 (hit hanya `redis.eval()` = Lua script & `atob()` = decode signature webhook) |
| `child_process` | 1: `spawnSync('bash', ['-c','command -v bash'])` di `packages/runtime/src/node/local-env.ts` — probe shell, wajar |
| Obfuscation (`\xNN\xNN`, `\u00NN\u00NN`) | 0 |
| Baris > 400 char | 26, semua SVG string, Tailwind class, DDL SQL, teks markdown |
| Env dump (`JSON.stringify/Object.keys/Object.entries(process.env)`) | 0 |
| Host outbound di `packages/**/*.ts` | semua sah: `api.botframework.com`, `login.botframework.com`, `accounts.google.com`, `www.googleapis.com`, `developers.notion.com`, `developer.zendesk.com`, `mcp.linear.app`, `pi.dev`, `flueframework.com`, `modelcontextprotocol.io` |
| Lockfile | 0 `tarball:`, 0 `git+`, 0 registry non-npmjs → 100% npmjs |
| `.github/workflows` | 2 file; action di-pin ke SHA penuh; `permissions: {}` default; bot approval pakai `github-script` yang membaca permission level collaborator |

## Hygiene supply chain (positif)
- `pnpm-workspace.yaml` → `allowBuilds` mematikan build script hampir semua dep
  (`esbuild`, `sharp`, `workerd`, `protobufjs` dst), hanya `msgpackr-extract` + `sharp` yang `true`.
- `minimumReleaseAge: 1440` — dependency ditahan 24 jam sebelum boleh dipakai.
- Tidak ada `patchedDependencies`.

## Sisa risiko (tidak bisa dijawab scan statis)
1. Transitive dependency di lockfile (ribuan paket) — jalankan `pnpm audit` setelah install.
2. `flue add <blueprint>` menarik Markdown dari remote saat runtime.
3. Repo masih muda (Feb 2026), track record pendek.
4. Scan ini pola-match, bukan analisis semantik penuh; tidak menggantikan antivirus.

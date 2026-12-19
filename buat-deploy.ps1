# Rakit branch `deploy` dari source yang sudah lolos uji, lalu push ke GitHub.
#
# Kenapa branch terpisah:
#   `main`/`upgrade-flue3` = bengkel (source, test, dokumen). Server tidak butuh
#   bengkel; server butuh isi zip yang sudah dirakit: package.json + boot.mjs +
#   src/ + dist/. Branch `deploy` berisi PERSIS itu, tidak lebih.
#
# Kenapa bukan GitHub Actions:
#   Server tidak bisa build. Jadi `dist/` harus di-commit. Skrip ini yang
#   membangun dan meng-commit-nya dari lokal, sekali jalan.
#
# Kenapa aman untuk working tree Anda:
#   Commit dibuat lewat "index sementara" (git --git-dir ... --work-tree <stage>),
#   jadi branch yang sedang Anda pakai, berkas yang belum di-commit, dan riwayat
#   `upgrade-flue3` tidak tersentuh sama sekali.
#
# Pakai:
#   powershell -NoProfile -File buat-deploy.ps1                  (rakit + push)
#   powershell -NoProfile -File buat-deploy.ps1 -TanpaPush       (rakit saja)
#   powershell -NoProfile -File buat-deploy.ps1 -Pesan "..."     (pesan commit)

param(
	[string]$Pesan,
	[switch]$TanpaPush
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Definition
$app = Join-Path $root 'flue\apps\agent'
$sandbox = Join-Path $root 'sandbox'
$branchDeploy = 'deploy'

function Langkah($teks) { Write-Host "[deploy] $teks" }

# 1. Sync + build (sama seperti pack.cmd; server tidak bisa build)
Langkah 'sync...'
Push-Location $root
try {
	cmd /c sync.cmd
	if ($LASTEXITCODE -ne 0) { throw "sync gagal (exit $LASTEXITCODE)" }
} finally { Pop-Location }

Langkah 'build...'
Push-Location $sandbox
try {
	npx vite build
	if ($LASTEXITCODE -ne 0) { throw "vite build gagal (exit $LASTEXITCODE)" }
} finally { Pop-Location }

# 2. Pagar: lock harus cocok. Tanpa ini npm install di panel gagal dan bot mati.
Langkah 'cek lock...'
$cekLock = node (Join-Path $root 'cek-lock.mjs') $sandbox 2>&1
if ($LASTEXITCODE -ne 0) { throw "lock tidak cocok:`n$cekLock" }
Write-Host "[deploy] $cekLock"

# 3. Stage: PERSIS berkas yang dijalankan server, sama seperti isi zip upload.
$wajib = @(
	'package.json',
	'package-lock.json',
	'.npmrc',
	'boot.mjs',
	# index.js: entry untuk panel yang CMD_RUN-nya `node index.js`. Tanpa ini
	# server berhenti dengan Cannot find module '/home/container/index.js'.
	'index.js',
	'baca-env.mjs',
	'catat-log.mjs',
	'pulihkan-boot.mjs',
	'jaga-boot.mjs',
	'reset-boot.mjs'
)

$stage = Join-Path $root 'artifacts\_stage_deploy'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage | Out-Null

Langkah 'rakit isi branch...'
foreach ($nama in $wajib) {
	$asal = Join-Path $app $nama
	if (-not (Test-Path $asal)) { throw "berkas wajib hilang: $nama" }
	Copy-Item $asal $stage
}
if (-not (Test-Path (Join-Path $app 'src\backup\impor-folder.ts'))) {
	throw 'berkas wajib hilang: src/backup/impor-folder.ts'
}
Copy-Item (Join-Path $app 'src') (Join-Path $stage 'src') -Recurse

$dist = Join-Path $sandbox 'dist'
if (-not (Test-Path $dist)) { throw 'dist tidak ada; build gagal?' }
if (-not (Get-ChildItem $dist -Recurse -File)) { throw 'dist kosong' }
Copy-Item $dist (Join-Path $stage 'dist') -Recurse

# Catatan singkat di root branch deploy, supaya orang yang membuka branch ini
# di GitHub langsung paham isinya dan tidak mengeditnya langsung.
$catatan = @'
BRANCH DEPLOY — JANGAN EDIT DI SINI
===================================

Branch ini berisi HANYA berkas yang dijalankan server:
  package.json, package-lock.json, .npmrc,
  boot.mjs, baca-env.mjs, catat-log.mjs,
  pulihkan-boot.mjs, jaga-boot.mjs, reset-boot.mjs,
  src/   (dipakai boot.mjs saat start)
  dist/  (hasil vite build, dibangun di lokal)

Branch ini dihasilkan otomatis oleh buat-deploy.ps1. Edit di sini akan hilang
pada rilis berikutnya. Source yang sebenarnya ada di branch upgrade-flue3 / main.

TIDAK PERNAH ada di branch ini: .env, data/, auth_state/, logs/, node_modules/.
Karena itu `git reset --hard` di server tidak bisa menyentuh data atau rahasia.

Server menarik branch ini HANYA saat diminta:
  1. buat berkas  data/ctl/update.json  (isinya bebas)
  2. restart server dari panel
'@
[System.IO.File]::WriteAllText((Join-Path $stage 'BACA-DEPLOY.txt'), $catatan, (New-Object System.Text.UTF8Encoding($false)))

# 4. Commit lewat index sementara. Working tree & branch aktif tidak disentuh.
Langkah 'buat commit...'
$gitDir = Join-Path $root '.git'
$idx = Join-Path $env:TEMP ("deploy-idx-{0}" -f ([guid]::NewGuid().ToString('N')))
$env:GIT_INDEX_FILE = $idx
try {
	cmd /c "git --git-dir=`"$gitDir`" --work-tree=`"$stage`" add -A 2>&1" | Out-Null
	if ($LASTEXITCODE -ne 0) { throw 'git add gagal' }
	$tree = (cmd /c "git --git-dir=`"$gitDir`" --work-tree=`"$stage`" write-tree 2>&1").Trim()
	if ($LASTEXITCODE -ne 0) { throw "git write-tree gagal: $tree" }
} finally {
	Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue
	Remove-Item $idx -Force -ErrorAction SilentlyContinue
}

# Induk commit = ujung branch deploy yang sudah ada di remote, supaya riwayatnya
# menyambung dan `git revert` bisa dipakai kalau satu rilis jelek.
$induk = ''
Push-Location $root
try {
	$induk = (cmd /c "git rev-parse --verify --quiet origin/$branchDeploy 2>nul" | Out-String).Trim()
} finally { Pop-Location }

$isiPesan = if ($Pesan) { $Pesan } else { "deploy: rilis $(Get-Date -Format 'yyyy-MM-dd HH:mm')" }
$isiPesan += "`n`nDirakit buat-deploy.ps1 dari branch $(git -C $root rev-parse --abbrev-ref HEAD).`nIsi: 9 berkas root + src/ + dist/. Tanpa .env, data/, auth_state/."

$argCommit = @('commit-tree', $tree, '-m', $isiPesan)
if ($induk) { $argCommit += @('-p', $induk) }
$commit = (& git -C $root @argCommit | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or -not $commit) { throw 'git commit-tree gagal' }
Write-Host "[deploy] commit $($commit.Substring(0,7))$(if ($induk) { " (induk $($induk.Substring(0,7)))" })"

Remove-Item $stage -Recurse -Force

if ($TanpaPush) {
	Write-Host "[deploy] -TanpaPush: commit dibuat tapi tidak dikirim."
	Write-Host "[deploy] kirim manual: git push origin ${commit}:refs/heads/$branchDeploy"
	exit 0
}

# 5. Push. Force karena branch ini hasil rakitan, bukan hasil merge.
#
# Lewat `cmd /c` dan bukan memanggil git langsung: git menulis progres ke stderr,
# dan dengan $ErrorActionPreference='Stop' PowerShell menganggapnya galat fatal —
# skrip berhenti padahal push-nya berhasil. Pernah terjadi pada uji 2026-12-18.
Langkah "push ke origin/$branchDeploy..."
Push-Location $root
try {
	$keluaranPush = cmd /c "git push --force origin `"${commit}:refs/heads/$branchDeploy`" 2>&1"
	$kodePush = $LASTEXITCODE
	foreach ($baris in $keluaranPush) { Write-Host $baris }
	if ($kodePush -ne 0) { throw "git push gagal (exit $kodePush)" }
} finally { Pop-Location }

# Pastikan remote benar-benar sudah memakai commit ini, bukan hanya "tidak error".
$remoteSekarang = (cmd /c "git ls-remote --heads origin $branchDeploy 2>nul" | Out-String).Trim()
if (-not $remoteSekarang.StartsWith($commit)) {
	throw "remote origin/$branchDeploy tidak menunjuk commit $($commit.Substring(0,7) ) (dapat: $remoteSekarang)"
}

Langkah "OK. Branch $branchDeploy = $($commit.Substring(0,7)) (terverifikasi di remote)"
Langkah 'Di server: buat data/ctl/update.json lalu restart untuk menariknya.'

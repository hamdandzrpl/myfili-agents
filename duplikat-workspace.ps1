# duplikat-workspace.ps1 - klon SELURUH workspace ini jadi folder baru untuk klien.
#
# Yang DISALIN: semuanya (flue/, sandbox/ strukturnya, docs/, artifacts/, script .cmd/.ps1).
# Yang TIDAK disalin (default): barang berat hasil download + rahasia.
#
#   node_modules/   219,5 MB  dibuat ulang dengan npm install
#   .git/            47,6 MB  riwayat repo (sejak 2026-12-07 ada di root workspace)
#   fl.zip/flue.zip  54,5 MB  arsip sisa, bukan bagian project
#   .env                      berisi API key asli
#   auth_state/               sesi WhatsApp yang sudah terpasang
#   dist/                     hasil build, dibuat ulang
#
# Total: 334,8 MB -> sekitar 13 MB per klien.
#
# Jalankan:  .\duplikat-workspace.cmd nama-klien
# Cadangan lengkap (termasuk .env + auth_state): .\duplikat-workspace.cmd backup -IkutkanRahasia
#
# Catatan: file ini ASCII saja, karena PowerShell 5 salah membaca non-ASCII tanpa BOM.

[CmdletBinding()]
param(
	[Parameter(Mandatory = $true, Position = 0)]
	[string]$Nama,

	[string]$Tujuan = '',

	# Ikutkan .env dan auth_state/. Hanya untuk cadangan pribadi, JANGAN untuk klien.
	[switch]$IkutkanRahasia,

	# Ikutkan dist/ (hasil build lama).
	[switch]$IkutkanDist,

	# Ikutkan node_modules/ dan .git/ (menyalin 267 MB). Hampir tidak pernah perlu.
	[switch]$IkutkanBerat,

	[switch]$Force
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
if (-not $root) { $root = (Get-Location).Path }

if (-not (Test-Path (Join-Path $root 'sync.cmd'))) {
	throw "script ini harus dijalankan dari root workspace (tidak menemukan sync.cmd di $root)."
}

$namaFolder = ($Nama.ToLower() -replace '[^a-z0-9-]', '-') -replace '-+', '-'
$namaFolder = $namaFolder.Trim('-')
if ([string]::IsNullOrWhiteSpace($namaFolder)) {
	throw "nama '$Nama' tidak sah. Pakai huruf/angka, mis. klien-toko-baju."
}

if (-not $Tujuan) { $Tujuan = Join-Path (Split-Path $root -Parent) $namaFolder }
$Tujuan = [System.IO.Path]::GetFullPath($Tujuan)

if ($Tujuan.TrimEnd('\') -eq $root.TrimEnd('\')) {
	throw "tujuan sama dengan workspace ini. Pilih nama/folder lain."
}
if (Test-Path $Tujuan) {
	$isi = @(Get-ChildItem $Tujuan -Force)
	if ($isi.Count -gt 0 -and -not $Force) {
		throw "folder tujuan sudah ada dan tidak kosong: $Tujuan. Pakai nama lain, atau -Force untuk menimpa."
	}
	if ($Force) { Remove-Item $Tujuan -Recurse -Force }
}

# ---------- Daftar yang dikecualikan ----------
# data/ = database SQLite (percakapan + memori user). SELALU dikecualikan:
# klien baru tidak boleh mewarisi ingatan atau riwayat klien lain.
$xd = @('node_modules', 'backup', '_stage_pack', 'data')
$xf = @('fl.zip', 'flue.zip', '*.log')

# Sejak 2026-12-07 git ada di root workspace, bukan di flue/. Dua-duanya
# dikecualikan: .git = riwayat repo klien ini, .git-upstream = riwayat
# framework upstream 47 MB yang tidak perlu ikut ke klien baru.
if (-not $IkutkanBerat) { $xd += '.git'; $xd += '.git-upstream' }
if (-not $IkutkanRahasia) { $xd += 'auth_state'; $xf += '.env' }
if (-not $IkutkanDist) { $xd += 'dist' }

Write-Host "[duplikat] sumber : $root"
Write-Host "[duplikat] tujuan : $Tujuan"
Write-Host ("[duplikat] dilewati: {0}" -f ($xd -join ', '))

# ---------- Salin ----------
New-Item -ItemType Directory -Path $Tujuan -Force | Out-Null
$arg = @($root, $Tujuan, '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/XD') + $xd + @('/XF') + $xf
& robocopy @arg | Out-Null
# robocopy: 0-7 = sukses (ada/tidak ada file disalin), >=8 = gagal.
if ($LASTEXITCODE -ge 8) { throw "robocopy gagal (exit $LASTEXITCODE)" }

# ---------- Verifikasi hasil salinan ----------
# Dilakukan SEBELUM sandbox\.env dibuat, supaya .env kosong buatan script ini
# tidak ikut tertandai sebagai kebocoran.
$bocor = @()
if (-not $IkutkanRahasia) {
	foreach ($pola in @('.env', 'auth_state')) {
		$calon = @(Get-ChildItem $Tujuan -Recurse -Force -Filter $pola -ErrorAction SilentlyContinue |
			Where-Object { $_.FullName -notmatch '\\\.env\.example$' })
		if ($calon.Count -gt 0) { $bocor += "$pola ($($calon.Count))" }
	}
}
if (-not $IkutkanBerat) {
	foreach ($pola in @('node_modules', '.git', '.git-upstream')) {
		$calon = @(Get-ChildItem $Tujuan -Recurse -Force -Filter $pola -ErrorAction SilentlyContinue)
		if ($calon.Count -gt 0) { $bocor += "$pola ($($calon.Count))" }
	}
}
if ($bocor.Count -gt 0) {
	throw "hasil klon masih memuat: $($bocor -join ', '). Hapus folder hasil lalu ulangi."
}

# ---------- .env kosong untuk sandbox ----------
# Tanpa ini, project hasil klon tidak bisa start sama sekali. Isinya contoh tanpa key.
if (-not $IkutkanRahasia) {
	$contoh = Join-Path $Tujuan 'sandbox\.env.example'
	$envTujuan = Join-Path $Tujuan 'sandbox\.env'
	if (Test-Path $contoh) {
		Copy-Item $contoh $envTujuan -Force
		# Pastikan contohnya memang tanpa key; kalau tidak, jangan diteruskan.
		$isi = [System.IO.File]::ReadAllText($envTujuan)
		if ($isi -match '(?m)^[ \t]*(CUSTOM_API_KEY|JINA_API_KEY)[ \t]*=[ \t]*\S') {
			Remove-Item $envTujuan -Force
			throw "sandbox\.env.example ternyata berisi key. Dibatalkan supaya rahasia tidak ikut."
		}
		Write-Host '[duplikat] sandbox\.env dibuat dari .env.example (masih kosong)'
	} else {
		Write-Host '[duplikat] PERINGATAN: sandbox\.env.example tidak ada, .env tidak dibuat'
	}
}

# ---------- Laporan ----------
$semua = @(Get-ChildItem $Tujuan -Recurse -File -Force)
$mb = [math]::Round((($semua | Measure-Object Length -Sum).Sum / 1MB), 2)

Write-Host ''
Write-Host "[duplikat] OK: $Tujuan"
Write-Host ("[duplikat] {0} file, {1} MB" -f $semua.Count, $mb)
Write-Host ("[duplikat] rahasia   : {0}" -f $(if ($IkutkanRahasia) { 'IKUT (.env + auth_state)' } else { 'tidak ikut' }))
Write-Host ("[duplikat] node_modules: {0}" -f $(if ($IkutkanBerat) { 'IKUT' } else { 'tidak ikut' }))
Write-Host ''
Write-Host 'Langkah berikutnya:'
Write-Host "  1. cd `"$Tujuan`""
if (-not $IkutkanRahasia) {
	Write-Host '  2. isi sandbox\.env  (CUSTOM_API_KEY, JINA_API_KEY, WA_*)'
	Write-Host '  3. cd sandbox  lalu  npm install --ignore-scripts   (sekali saja, sekitar 220 MB)'
} else {
	Write-Host '  2. cd sandbox  lalu  npm install --ignore-scripts   (sekali saja, sekitar 220 MB)'
}
Write-Host '  4. ubah peran agent di flue\apps\agent\src\agents\agent.ts'
Write-Host '  5. JALANKAN.cmd untuk uji lokal, pack.cmd untuk paket upload'

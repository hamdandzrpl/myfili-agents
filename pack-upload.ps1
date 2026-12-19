# pack-upload.ps1 - build app lalu buat zip upload Pterodactyl dengan path "/" (bukan "\").
# Jalankan dari root workspace: .\pack.cmd   (atau: powershell -File .\pack-upload.ps1)
#
# Kenapa tidak pakai Compress-Archive: di Windows, entry-nya memakai backslash. Extract
# di Linux (file manager panel) menganggapnya bagian dari nama file, sehingga muncul file
# bernama "dist\server.mjs.map" alih-alih folder dist/.

[CmdletBinding()]
param(
	[string]$ZipPath
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$app = Join-Path $root 'flue\apps\agent'
$sandbox = Join-Path $root 'sandbox'

if (-not $ZipPath) {
	$ZipPath = Join-Path $root ("artifacts\pterodactyl-upload-{0}.zip" -f (Get-Date -Format 'yyyy-MM-dd'))
}
$ZipPath = [System.IO.Path]::GetFullPath($ZipPath)

# 1. Sync source flue/apps/agent -> sandbox
Write-Host '[pack] sync...'
Push-Location $root
try {
	cmd /c sync.cmd
	if ($LASTEXITCODE -ne 0) { throw "sync gagal (exit $LASTEXITCODE)" }
} finally {
	Pop-Location
}

# 2. Build di sandbox (bukan di server)
Write-Host '[pack] build...'
Push-Location $sandbox
try {
	npx vite build
	if ($LASTEXITCODE -ne 0) { throw "vite build gagal (exit $LASTEXITCODE)" }
} finally {
	Pop-Location
}

# 3. Validasi file wajib
# boot.mjs mengimpor berkas .mjs lain di root (pulihkan-boot, jaga-boot,
# reset-boot). Semua harus ikut zip, kalau tidak server gagal start dengan
# ERR_MODULE_NOT_FOUND tepat setelah npm install selesai.
# src/ juga wajib: boot.mjs mengimpor ./src/backup/impor-folder.ts (Node di
# image nodejs_26 menjalankan .ts langsung) untuk impor folder data/import/.
$wajib = @(
	'package.json',
	'package-lock.json',
	'.npmrc',
	'boot.mjs',
	# index.js: entry untuk panel yang CMD_RUN-nya `node index.js`, bukan `npm start`.
	# Tanpa berkas ini server berhenti: Cannot find module '/home/container/index.js'.
	'index.js',
	'baca-env.mjs',
	'catat-log.mjs',
	'pulihkan-boot.mjs',
	'jaga-boot.mjs',
	'reset-boot.mjs'
)
foreach ($nama in $wajib) {
	if (-not (Test-Path (Join-Path $app $nama))) { throw "file wajib hilang: $nama" }
}
$src = Join-Path $app 'src'
if (-not (Test-Path (Join-Path $src 'backup\impor-folder.ts'))) { throw 'file wajib hilang: src/backup/impor-folder.ts' }

# 3b. package.json dan package-lock.json harus sepakat.
# Pernah terjadi (2026-12-18): package.json sudah 3.0.0-beta.4 tetapi lock masih 2.3.1
# karena sync.cmd menyalin lock lama dari source menimpa lock baru hasil npm install.
# Server akan gagal `npm install` ("lock file does not satisfy") dan bot tidak pernah
# hidup. Pagar ini menolak zip sebelum terlanjur dikirim.
Push-Location $sandbox
try {
	$cekLock = node (Join-Path $root 'cek-lock.mjs') $sandbox 2>&1
	if ($LASTEXITCODE -ne 0) { throw "package-lock.json tidak cocok dengan package.json:`n$cekLock`nJalankan: cd sandbox; npm install --package-lock-only --ignore-scripts; lalu salin sandbox\package-lock.json ke flue\apps\agent." }
	Write-Host "[pack] $cekLock"
} finally {
	Pop-Location
}
$dist = Join-Path $sandbox 'dist'
if (-not (Test-Path $dist)) { throw 'dist tidak ada; build gagal?' }
if (-not (Get-ChildItem $dist -Recurse -File)) { throw 'dist kosong' }

# 4. Stage
$stage = Join-Path $root 'artifacts\_stage_pack'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage | Out-Null

foreach ($nama in $wajib) {
	Copy-Item (Join-Path $app $nama) $stage
}
Copy-Item $dist (Join-Path $stage 'dist') -Recurse
# src/ dibutuhkan saat boot (impor-folder.ts). Tanpa ini, boot.mjs gagal
# mengimpor modul dan impor folder tidak pernah jalan.
Copy-Item $src (Join-Path $stage 'src') -Recurse

# Folder logs/ ikut di zip supaya jelas tempat berkas galat. Isinya dibuat
# aplikasi sendiri saat jalan (catat-log.mjs); di zip hanya ada petunjuk.
$logStage = Join-Path $stage 'logs'
New-Item -ItemType Directory -Path $logStage | Out-Null
$bacaLog = @'
FOLDER LOG

Aplikasi menulis semua yang tampil di console panel ke folder ini.

Berkas yang muncul:
  app-YYYY-MM-DD.log    semua keluaran (info, peringatan, galat)
  galat-YYYY-MM-DD.log  hanya peringatan + galat (untuk laporan)

CARA MENGAMBIL SAAT ADA MASALAH:
1. Buka File Manager panel, masuk ke /home/container/logs.
2. Unduh berkas galat-YYYY-MM-DD.log (atau app-... kalau galat kosong).
3. Kirim berkas itu, jangan menyalin console mentah.

CATATAN:
- Berkas baru dibuat saat aplikasi start. Folder kosong berarti belum pernah
  jalan sejak versi ini dipasang.
- Disimpan 7 hari terakhir, tiap berkas dipotong kalau lewat 5 MB.
- Nilai CUSTOM_API_KEY, BACKUP_PASSPHRASE, dan AGENT_TOKEN disamarkan (***)
  supaya aman dikirim.
- Folder ini TIDAK perlu di-backup dan boleh dihapus kapan saja.
'@
[System.IO.File]::WriteAllText((Join-Path $logStage 'BACA-INI.txt'), $bacaLog, (New-Object System.Text.UTF8Encoding($false)))

$bacaIni = @'
PAKET UPLOAD PTERODACTYL
=======================

1. UPLOAD
   Upload zip ini ke /home/container, lalu Unarchive di folder itu (timpa).
   Hasil akhir di root harus ada SEMUA ini:
     package.json, package-lock.json, .npmrc, boot.mjs, baca-env.mjs,
     catat-log.mjs, jaga-boot.mjs, pulihkan-boot.mjs, reset-boot.mjs,
     folder dist/  dan  folder src/

   AMAN: zip ini TIDAK memuat .env, data/, atau auth_state/. Meng-unarchive
   (timpa) tidak menghapus berkas-berkas itu. Tab Startup tidak perlu disentuh
   sama sekali: SEMUA pengaturan dibaca dari berkas .env di folder ini.

   JANGAN hanya meng-upload dist/. Sejak versi ini boot.mjs membaca
   src/backup/impor-folder.ts saat start. Tanpa folder src/, server mati
   dengan ERR_MODULE_NOT_FOUND.

   Cek: dist/ harus FOLDER berisi server.mjs.
   Kalau yang muncul file bernama "dist\server.mjs", itu zip lama ber-backslash.
   Kalau panel membuat subfolder, pindahkan isinya naik ke root.

2. .npmrc  (sudah ikut di zip, jangan dihapus)
   ignore-scripts=true
   allow-git=all        <- WAJIB. baileys menarik libsignal dari git.
                           Tanpa ini: EALLOWGIT, node_modules gagal,
                           lalu ERR_MODULE_NOT_FOUND @flue/runtime.

3. BUAT /home/container/.env  (JANGAN upload dari lokal)

   Paket ini membawa dua contoh yang isinya sama:
     .env.example     (di root)  <- titik di depan, nama tersembunyi
     ENV-CONTOH.txt   (di root)  <- salinan, mudah dibaca

   CARA TERCEPAT (File Manager panel, tanpa terminal):
     Klik kanan .env.example  ->  Rename  ->  .env
     (kalau .env.example tidak terlihat, aktifkan "Show hidden files")
   Lalu buka .env dan isi 3 baris di bawah.

   Lewat terminal (kalau ada):
     cp .env.example .env

   SEMUA FITUR SUDAH AKTIF di contoh itu (BUKU_ENABLED=true, BUKU_GAJI=true,
   BACKUP_ENABLED=true, DEVTOOLS_ENABLED=true). Tidak ada saklar tersembunyi.

   Yang WAJIB Anda isi:
     CUSTOM_API_KEY=ISI_KEY_DI_SINI
     WA_DEV_NUMBER=628xxxxxxxxxx      (nomor ANDA, bukan nomor bot)
     BACKUP_PASSPHRASE=...            (ganti "ubah-passphrase-ini")

   OPSIONAL tapi penting untuk backup (baris sudah terisi di contoh):
     BACKUP_JAM_PAKET=1        1..23 = paket ringkas dibuat tiap N jam.
                               Kosong/tidak sah = 1.
     BACKUP_KIRIM_JAM=24       berapa jam sekali berkas dikirim ke WhatsApp (1..24,
                               default 24 = sekali sehari). Dihitung dari kiriman
                               sukses terakhir, jadi jam berapa pun boleh. Set 1
                               kalau ingin tiap paket baru langsung dikirim.
     BACKUP_SIMPAN_RINGKAS=24  berapa paket ringkas disimpan (3..72).
     BACKUP_PAKSA_JAM=24       walau data tidak berubah, paket tetap dibuat tiap N jam.
   Ini hanya mengatur seberapa sering PAKET DIBUAT dan DIKIRIM. Paket yang isinya
   sama dengan kiriman sukses terakhir dilewati otomatis (tidak dikirim dua kali).

   Yang sudah benar dan biasanya tidak perlu diubah:
     CUSTOM_BASE_URL=https://api.vikey.ai/v1
     CUSTOM_MODEL=openai/gpt-6-luna
     WA_PAIRING_NUMBER=               (kosong = QR; isi 628xxx = kode pairing)
     JINA_API_KEY=                    (isi kalau mau web_search)

   Aturan:
   - CUSTOM_BASE_URL harus berakhiran /v1
   - CUSTOM_MODEL harus nama model PERSIS dari penyedia
   - tanpa tanda kutip, tanpa spasi di sekitar "="
   - komentar diawali # dan boleh dihapus

4. STARTUP
   Tab Startup: CMD_RUN sudah "npm start" (terkunci, jangan diubah).
   Image: nodejs_26.

5. START
   Tekan Start. npm install jalan otomatis tiap boot (359 paket, ~1-3 menit).
   Tunggu sampai muncul:
     [flue] Server listening on http://localhost:<SERVER_PORT>

6. VERIFIKASI
   Buka https://domain-panel/healthz  -> harus "ok"
   Atau lewat console: curl http://localhost:$SERVER_PORT/healthz

   Setelah start, folder data/ harus terbentuk sendiri (flue.db + agent.db).
   Tidak ada database yang perlu dibuat di panel.

   Tes model tanpa WhatsApp:
     curl -X POST http://localhost:$SERVER_PORT/agents/agent/uji-1 \
       -H "Content-Type: application/json" \
       -d '{"kind":"user","body":"balas: ok"}'
     lalu:
     curl http://localhost:$SERVER_PORT/agents/agent/uji-1
   Cari "outcome":"completed" = model jalan.
   Kalau "failed" + "No API key" = .env belum benar.

   Kalau AGENT_TOKEN diisi, tambahkan header:
     -H "Authorization: Bearer <AGENT_TOKEN>"

7. PAIRING WHATSAPP
   QR:   WA_PAIRING_NUMBER kosong, restart, scan QR di console panel.
         QR cepat kedaluwarsa - scan langsung.
   Kode: WA_PAIRING_NUMBER=628..., restart, masukkan kode 8 karakter
         di WhatsApp > Perangkat tertaut > Tautkan dengan nomor telepon.

   Berhasil = muncul "[wa] tersambung" dan folder auth_state/ terbentuk.
   Setelah itu tidak perlu scan lagi (sesi tersimpan di auth_state/).

   KALAU MUNCUL KODE 405 (QR tidak pernah tampil):
     Itu BUKAN masalah auth_state. JANGAN hapus folder auth_state.
     405 = WhatsApp menolak versi klien, bukan sesi.
     Aplikasi otomatis mengambil versi terbaru dari WhatsApp dan menulis:
       [wa] versi klien 2.3000.xxxxxxxxx (waweb)
     Kalau baris itu menyebut (bawaan), server gagal menghubungi WhatsApp.
     Jalan keluar: isi WA_WEB_VERSION di .env dengan angka 2.3000.xxxx
     yang sedang dipakai WhatsApp Web, lalu restart.

8. LOG / GALAT
   Semua keluaran console ditulis ke folder logs/:
     logs/app-YYYY-MM-DD.log    semua keluaran
     logs/galat-YYYY-MM-DD.log  hanya peringatan + galat
   Saat ada masalah: unduh logs/galat-*.log lewat File Manager, kirim berkasnya.
   API key, passphrase, dan token disamarkan (***) di dalam log.
   Disimpan 7 hari, tiap berkas dipotong di 5 MB.

9. FITUR YANG SUDAH AKTIF DI CONTOH .env
   BUKU_ENABLED=true        pembukuan + laporan + ekspor
   BUKU_GAJI=true           gaji, slip, karyawan
   BACKUP_ENABLED=true      backup otomatis + tool backup
   DEVTOOLS_ENABLED=true    status, diagnosa, restart (khusus nomor dev)
   JADWAL_ENABLED=true      rekap harian + pengingat
   WA_ENABLED=true          WhatsApp
   CUSTOM_VISION=true       bot bisa membaca gambar

   Kalau ingin mematikan salah satunya, ubah jadi false lalu restart.
   Tidak ada fitur yang menyala diam-diam di luar daftar ini.

   PESAN SUARA (baca voice note) - MATI secara bawaan karena butuh kunci
   dari layanan lain (Groq). Untuk menyalakan, isi tiga baris ini di .env:
     STT_ENABLED=true
     GROQ_API_KEY=...          (buat di https://console.groq.com/keys)
     STT_MODEL=whisper-large-v3   (salin PERSIS dari console Groq)
   Selama STT_ENABLED=false, voice note dijawab satu kalimat sopan
   ("belum bisa mendengar pesan suara"), bot tidak diam.

   SUHU JAWABAN MODEL: CUSTOM_TEMPERATURE=0.9 (0 = kaku, 1 = lebih bebas).
   Kosongkan = 0.9. Turunkan kalau jawaban terlalu melebar.

   CERMIN GOOGLE SHEETS (opsional, mati secara bawaan):
     BUKU_SHEETS=true
     GOOGLE_SA_JSON=...            (base64 berkas kunci service account, SATU baris)
     BUKU_SHEETS_ID=...            (WAJIB untuk service account biasa: buat spreadsheet
                                   kosong sendiri di Drive, bagikan ke email robot sebagai
                                   Editor, lalu tempel ID/URL-nya di sini)
     BUKU_SHEETS_BAGIKAN=email@gmail.com   (supaya Anda bisa membuka sheet-nya)
     BUKU_SHEETS_MENIT=15          (0 = hanya lewat perintah chat)
     BUKU_SHEETS_AUTO_PULIH=false  (true = kalau database kosong saat start,
                                   bangun ulang dari tab _data. Hanya untuk
                                   WA_DEV_NUMBER. Data yang dihapus lewat
                                   reset_data TIDAK dipulihkan sendiri.)
   Panduan lengkap dari nol (Google Cloud sampai panel): docs/GOOGLE-SHEETS.md
   di workspace. Ringkasnya: isi .env lewat File Manager, jangan lewat tab
   Startup (tab itu terkunci di panel ini).
   PENTING: akun robot Google TIDAK punya ruang Drive, jadi bot tidak bisa
   membuat spreadsheet baru (403). Berkasnya Anda yang buat, bot hanya mengisi.
   BUKU_SHEETS_FOLDER_ID boleh dipakai sebagai alternatif BUKU_SHEETS_ID.

   JADWAL PAKET BACKUP DAN PENGIRIMAN (baris di .env):
     BACKUP_JAM_PAKET      berapa jam sekali paket ringkas dibuat (1..23, default 1).
     BACKUP_KIRIM_JAM      berapa jam sekali berkas dikirim ke WhatsApp (1..24,
                           default 24 = sekali sehari, hanya di jam kelipatan N).
     BACKUP_SIMPAN_RINGKAS berapa paket ringkas disimpan (default 24, batas 3..72).
                           Paket yang belum terkirim tidak dihapus retensi.
     BACKUP_HANYA_JIKA_BERUBAH  true (default) = paket ringkas hanya dibuat
                           kalau ada data berubah; false = selalu membuat paket.
     BACKUP_PAKSA_JAM      walau tidak ada perubahan, paket tetap dibuat tiap N jam
                           (1..168, default 24).
   Karena BACKUP_HANYA_JIKA_BERUBAH=true, pemeriksaan yang tidak menemukan
   perubahan tidak membuat paket, tidak menghapus paket lama, dan tidak mengirim
   kabar. Paket yang isinya identik dengan kiriman SUKSES terakhir juga dilewati,
   jadi kotak masuk Anda tidak penuh salinan yang sama.
   PERINGATAN jujur: dengan default ini, kiriman otomatis hanya lolos sekali
   sehari (jam 00:00 WIB). Untuk menguji hari ini juga, set BACKUP_KIRIM_JAM=1
   sementara, lalu kembalikan ke 24. Uji manual (`backup paket ringkas` di chat)
   tidak terpengaruh jadwal ini.

   NOMOR YANG BOLEH CHAT (opsional, dua baris di .env):
     WA_IZIN_1=628xxx
     WA_IZIN_2=628xxx
   Nomor di luar daftar (WA_IZIN_1, WA_IZIN_2, WA_DEV_NUMBER) ditolak dengan
   satu kalimat sopan, maksimal sekali per nomor per 24 jam. Kalau KETIGANYA
   kosong, bot melayani semua nomor (perilaku lama).

10. YANG TIDAK BOLEH DIUPLOAD
   .env, auth_state/, node_modules/, .git/  -> jangan pernah ikut.

11. BACKUP setelah jalan
   auth_state/  (kredensial WhatsApp - kalau hilang harus pairing ulang)
   data/        (flue.db = percakapan, agent.db = memori user; kalau hilang
                semua ingatan user lenyap dan tidak bisa dibangun ulang)
   package-lock.json + dist/ versi yang sedang jalan

   JANGAN ikutkan data/ ke zip upload: data lokal akan menimpa data server.

12. IMPOR PAKET BACKUP TANPA WHATSAPP (folder data/import/)
   Paket .abk bisa dimasukkan lewat File Manager, tidak perlu chat.

   CARA PAKAI:
   1. Di File Manager panel, buka /home/container/data/import/
      (kalau folder belum ada, buat: klik kanan -> New Folder -> import).
   2. Upload berkas .abk ke folder itu. Nama WAJIB berbentuk:
        backup-ringkas-YYYYMMDD-HHMMSS.abk
        backup-lengkap-YYYYMMDD-HHMMSS.abk
        backup-folder-YYYYMMDD-HHMMSS.abk
   3. Restart server (tombol Restart di panel).

   SAAT BOOT, aplikasi:
   - Hanya memindahkan .abk biasa ke data/backup/ (tidak menimpa; kalau nama
     sudah ada, jadi ...-2.abk). Data TIDAK berubah. Paket lalu bisa dipulihkan
     seperti biasa lewat rencana_pulihkan.
   - Berkas yang ditolak (nama salah, bukan paket, lebih dari 20 MB) dipindah
     ke data/import/ditolak/ beserta berkas .alasan.txt. Tidak ada yang dihapus.
   - Melihat log: cari baris berawalan [impor].

   PEMULIHAN OTOMATIS (hati-hati):
   Kalau ingin server LANGSUNG memulihkan dari paket saat boot, beri nama
   berkas dengan akhiran tambahan .pulihkan, contoh:
        backup-lengkap-20261206-120000.abk.pulihkan
   Sebelum menukar data, aplikasi WAJIB membuat paket lengkap pengaman
   (backup-lengkap-...abk) dan memverifikasinya. Kalau pengaman gagal
   (mis. BACKUP_PASSPHRASE kosong), pemulihan DIBATALKAN dan data tidak
   disentuh. Data lama selalu disimpan di data.sebelum-pulih-<stamp>/.

   PERINGATAN:
   - Hanya beri akhiran .pulihkan kalau Anda BENAR-BENAR ingin menimpa data
     yang sedang jalan. Tanpa akhiran itu, berkas hanya disimpan.
   - auth_state/ (sesi WhatsApp) HANYA ikut pada paket mode "lengkap".
     Paket ringkas/folder tidak membawa auth_state, jadi setelah pulih dari
     paket itu WhatsApp perlu pairing ulang.
   - Satu folder data/import/ hanya boleh berisi SATU berkas .pulihkan per boot.

Detail lengkap: docs/DEPLOY-PTERODACTYL.md
'@
# UTF-8 tanpa BOM: BOM merusak beberapa tool pembaca di Linux.
[System.IO.File]::WriteAllText((Join-Path $stage 'BACA-INI.txt'), $bacaIni, (New-Object System.Text.UTF8Encoding($false)))

# Contoh .env siap-salin (TANPA key asli). User menyalin ini lalu mengisi key di panel.
# SUMBER TUNGGAL = flue/apps/agent/.env.example. Jangan tulis ulang isinya di sini:
# dulu blok ini disalin manual dan ketinggalan env baru (CUSTOM_TEMPERATURE, STT_*).
$envExample = Join-Path $app '.env.example'
if (-not (Test-Path $envExample)) { throw 'file wajib hilang: .env.example' }
$envContoh = [System.IO.File]::ReadAllText($envExample)
[System.IO.File]::WriteAllText((Join-Path $stage 'ENV-CONTOH.txt'), $envContoh, (New-Object System.Text.UTF8Encoding($false)))

# .env.example ikut di zip supaya bisa diunduh/dibaca langsung dari panel.
# Isinya SAMA dengan ENV-CONTOH.txt karena keduanya berasal dari berkas yang sama.
Copy-Item $envExample (Join-Path $stage '.env.example') -Force

# 5. Zip dengan entry memakai "/"
Write-Host '[pack] zip...'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$folderZip = Split-Path -Parent $ZipPath
if (-not (Test-Path $folderZip)) { New-Item -ItemType Directory -Path $folderZip | Out-Null }
if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }

$stream = [System.IO.File]::Open($ZipPath, [System.IO.FileMode]::CreateNew)
$arsip = New-Object System.IO.Compression.ZipArchive($stream, [System.IO.Compression.ZipArchiveMode]::Create)
try {
	Get-ChildItem $stage -Recurse -File | ForEach-Object {
		$relatif = $_.FullName.Substring($stage.Length + 1).Replace('\', '/')
		$entry = $arsip.CreateEntry($relatif, [System.IO.Compression.CompressionLevel]::Optimal)
		$tujuan = $entry.Open()
		$sumber = [System.IO.File]::OpenRead($_.FullName)
		try {
			$sumber.CopyTo($tujuan)
		} finally {
			$sumber.Dispose()
			$tujuan.Dispose()
		}
	}
} finally {
	$arsip.Dispose()
	$stream.Dispose()
}
Remove-Item $stage -Recurse -Force

# 6. Verifikasi: tidak boleh ada backslash, dan dist/ harus berupa folder
$cek = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
try {
	$salah = @($cek.Entries | Where-Object { $_.FullName.Contains('\') })
	$punyaDist = @($cek.Entries | Where-Object { $_.FullName -like 'dist/*' }).Count
	$jumlah = $cek.Entries.Count
} finally {
	$cek.Dispose()
}
if ($salah.Count -gt 0) { throw "entry masih memakai backslash: $($salah[0].FullName)" }
if ($punyaDist -eq 0) { throw 'tidak ada entry dist/ di zip' }

# 6b. Isi paket: berkas wajib ada, berkas rahasia/state tidak boleh ikut.
# Pemeriksaan di atas hanya melihat backslash dan dist/. Ini menutup sisanya:
# .env, data/, auth_state/, node_modules/ tidak boleh ada di zip (kalau ada,
# unarchive di panel akan menimpa data atau membocorkan rahasia).
$cekIsi = node (Join-Path $root 'cek-zip.mjs') $ZipPath 2>&1
if ($LASTEXITCODE -ne 0) {
	Remove-Item $ZipPath -Force -ErrorAction SilentlyContinue
	throw "isi paket tidak sah (zip dihapus supaya tidak terlanjur dikirim):`n$cekIsi"
}
Write-Host "[pack] $cekIsi"

$ukuran = (Get-Item $ZipPath).Length
Write-Host ("[pack] OK: {0} ({1:N1} KB, {2} entry, dist/ {3} file)" -f $ZipPath, ($ukuran / 1KB), $jumlah, $punyaDist)

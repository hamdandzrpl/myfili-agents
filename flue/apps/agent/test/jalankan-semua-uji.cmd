@echo off
rem Jalankan seluruh uji pembukuan berurutan. Berhenti kalau ada yang gagal.
rem Dipakai sesi berikutnya untuk membuktikan tidak ada regresi.
rem
rem Catatan: uji ekspor memakai Python untuk memvalidasi XLSX/PNG/PDF.
rem Set DSH_PYTHON ke python yang punya openpyxl + Pillow + pypdf kalau
rem python bawaan PATH tidak punya paket itu. Tanpa Python, uji ekspor tetap
rem jalan tetapi pemeriksaan formatnya DILEWATI.
setlocal
rem Skrip ini ada di test\, sedangkan uji harus dijalankan dari akar app
rem (butuh node_modules dan dist\). Naik satu tingkat.
cd /d "%~dp0.."
set GAGAL=0

call :jalankan uji-buku.mjs
call :jalankan uji-kategori-usaha.mjs
call :jalankan uji-periksa-buku.mjs
call :jalankan uji-buku-sesi2.mjs
call :jalankan uji-setup-satu-langkah.mjs
call :jalankan uji-hpp.mjs
call :jalankan uji-saldo-minus.mjs
call :jalankan uji-sesuaikan-saldo.mjs
call :jalankan uji-faktur.mjs
call :jalankan uji-ekspor.mjs
call :jalankan uji-ekspor-riwayat.mjs
call :jalankan uji-dashboard.mjs
call :jalankan uji-jadwal-buku.mjs
call :jalankan uji-jadwal-gaji.mjs
call :jalankan uji-jadwal-rekap-gaji.mjs
call :jalankan uji-jadwal.mjs
call :jalankan uji-jadwal-mingguan.mjs
call :jalankan uji-backup.mjs
call :jalankan uji-backup-paket.mjs
call :jalankan uji-backup-pulih.mjs
call :jalankan uji-backup-jadwal.mjs
call :jalankan uji-backup-alur-jam.mjs
call :jalankan uji-backup-sidik.mjs
call :jalankan uji-backup-memori.mjs
call :jalankan uji-backup-tool.mjs
call :jalankan uji-backup-kirim-wa.mjs
call :jalankan uji-backup-kirim-berkala.mjs
call :jalankan uji-backup-saring-kirim.mjs
call :jalankan uji-cocokkan-paket.mjs
call :jalankan uji-sheets.mjs
call :jalankan uji-sheets-daftar.mjs
call :jalankan uji-sheets-xlsx.mjs
call :jalankan uji-sheets-manual.mjs
call :jalankan uji-masa-aktif.mjs
call :jalankan uji-auto-pulih.mjs
call :jalankan uji-boot-galat.mjs
call :jalankan uji-env.mjs
call :jalankan uji-impor-abk.mjs
call :jalankan uji-impor-folder.mjs
call :jalankan uji-reset.mjs
call :jalankan uji-devtools-aksi.mjs
call :jalankan uji-gaji.mjs
call :jalankan uji-migrasi-gaji-v6.mjs
call :jalankan uji-gaji-paketb.mjs
call :jalankan uji-absensi-massal.mjs
call :jalankan uji-batch-karyawan.mjs
call :jalankan uji-multibuku.mjs
call :jalankan uji-antrean-kirim.mjs
call :jalankan uji-antrean-ulang.mjs
call :jalankan uji-antrean-jeda.mjs
call :jalankan uji-antrean-blokir.mjs
call :jalankan uji-memori.mjs
call :jalankan uji-gabung-masuk.mjs
call :jalankan uji-jid-lid.mjs
call :jalankan uji-alamat-kirim.mjs
call :jalankan uji-identitas-lid.mjs
call :jalankan uji-buku-admin-sendiri.mjs
call :jalankan uji-kirim-alamat-e2e.mjs
call :jalankan uji-izin-chat.mjs
call :jalankan uji-versi-wa.mjs
call :jalankan uji-log-wa.mjs
call :jalankan uji-log-v3.mjs
call :jalankan uji-tarik-update.mjs
call :jalankan uji-suara.mjs
call :jalankan uji-gambar.mjs
call :jalankan uji-nametag.mjs
call :jalankan uji-pemakaian.mjs
call :jalankan uji-pemakaian-aman.mjs
call :jalankan uji-ringkas.mjs
call :jalankan e2e-buku.mjs
call :jalankan e2e-gaji.mjs
call :jalankan e2e-nametag.mjs
call :jalankan e2e-pemakaian.mjs
call :jalankan uji-panel.mjs

echo.
if "%GAGAL%"=="0" (
  echo SEMUA UJI PEMBUKUAN LULUS
  exit /b 0
)
echo %GAGAL% UJI GAGAL
exit /b 1

:jalankan
echo.
echo === %~1 ===
if not exist "test\%~1" (
  echo DILEWATI: test\%~1 tidak ada
  exit /b 0
)
node "test\%~1"
if errorlevel 1 (
  echo GAGAL: %~1
  set /a GAGAL+=1
)
exit /b 0

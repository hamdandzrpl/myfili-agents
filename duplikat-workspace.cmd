@echo off
rem Duplikat SELURUH workspace ini untuk klien baru, tanpa barang berat hasil download.
rem Pakai:  duplikat-workspace.cmd nama-klien
rem Cadangan lengkap (ikut .env + auth_state): duplikat-workspace.cmd backup -IkutkanRahasia
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0duplikat-workspace.ps1" %*
if errorlevel 1 (
  echo.
  echo GAGAL menduplikat workspace.
  pause
  exit /b 1
)
echo.
pause

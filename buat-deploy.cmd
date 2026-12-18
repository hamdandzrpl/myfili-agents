@echo off
rem Rakit branch `deploy` lalu push ke GitHub. Lihat buat-deploy.ps1 untuk alasannya.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0buat-deploy.ps1" %*
if errorlevel 1 (
  echo.
  echo GAGAL. Baca pesan di atas.
  exit /b 1
)

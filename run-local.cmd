@echo off
rem Jalankan agent di lokal: sync source -> build -> start.
rem Pakai ini kalau baru mengubah kode di flue\apps\agent.
rem Kalau kode tidak berubah dan cuma mau start ulang, cukup: cd sandbox ^&^& npm start

setlocal
cd /d "%~dp0"

echo [1/3] sync source...
cmd /c sync.cmd
if errorlevel 1 (
  echo sync GAGAL
  exit /b 1
)

echo [2/3] build...
pushd sandbox
call npx vite build
if errorlevel 1 (
  echo build GAGAL
  popd
  exit /b 1
)

echo [3/3] start (Ctrl+C untuk berhenti)...
call npm start
popd

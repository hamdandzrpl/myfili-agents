@echo off
rem ===================================================================
rem  JALANKAN.cmd - double-click file ini untuk menjalankan agent lokal.
rem  Melakukan: cek lingkungan -> sync -> build -> start -> buka browser.
rem ===================================================================
setlocal enabledelayedexpansion
title Agent Lokal
cd /d "%~dp0"

rem QR WhatsApp dicetak sebagai blok Unicode. Tanpa UTF-8, console menampilkannya
rem sebagai karakter rusak (Γûä...) dan QR tidak bisa di-scan.
chcp 65001 >nul 2>nul

echo.
echo ==========================================
echo   MENJALANKAN AGENT DI LOKAL
echo ==========================================
echo.

rem ---------- 1. Cek Node.js ----------
where node >nul 2>nul
if errorlevel 1 (
  echo [X] Node.js tidak ditemukan.
  echo     Install dulu dari https://nodejs.org  ^(pilih versi LTS^).
  echo.
  pause
  exit /b 1
)
for /f "delims=" %%V in ('node -v') do set "NODEV=%%V"
echo [ok] Node.js !NODEV!

rem ---------- 2. Cek folder sandbox ----------
if not exist "sandbox\" (
  echo [X] Folder sandbox tidak ada.
  echo     Jalankan sync.cmd sekali dulu dari folder ini.
  echo.
  pause
  exit /b 1
)
if not exist "sandbox\node_modules\" (
  echo [X] sandbox\node_modules belum ada.
  echo     Jalankan sekali:  cd sandbox  lalu  npm install --ignore-scripts
  echo.
  pause
  exit /b 1
)
echo [ok] sandbox siap

rem ---------- 3. Cek .env ----------
if not exist "sandbox\.env" (
  echo [!] sandbox\.env belum ada. Membuat dari contoh...
  copy /y "sandbox\.env.example" "sandbox\.env" >nul 2>nul
  if errorlevel 1 (
    copy /y "flue\apps\agent\.env.example" "sandbox\.env" >nul 2>nul
  )
  echo     File dibuat. Isi API key dulu sebelum dipakai.
)
echo [ok] .env ditemukan

rem ---------- 4. Cek API key ----------
rem Dibaca langsung ke variabel dengan for /f. Cara findstr sempat gagal diam-diam
rem karena escape di dalam if/for, jadi pola ini yang dipakai.
set "KEYVAL="
set "BASEVAL="
set "MODELVAL="
for /f "usebackq tokens=1,* delims==" %%A in ("sandbox\.env") do (
  if /i "%%A"=="CUSTOM_API_KEY" set "KEYVAL=%%B"
  if /i "%%A"=="CUSTOM_BASE_URL" set "BASEVAL=%%B"
  if /i "%%A"=="CUSTOM_MODEL" set "MODELVAL=%%B"
)
rem Model hanya lewat endpoint sendiri. Tidak ada jalur cadangan: kalau salah satu
rem dari tiga nilai ini kosong, bot tidak bisa menjawab.
rem JANGAN pakai !VAR: =! untuk trim: substitusi pada nilai kosong menghasilkan satu
rem spasi, sehingga `if not defined` tidak pernah menyala. Bandingkan dengan "" saja.
rem Satu baris per cek: if/else bersarang di dalam blok tidak sah di cmd.
set "PERINGATAN="
set "KURANG="
if "!BASEVAL!"=="" set "KURANG=!KURANG! CUSTOM_BASE_URL"
if "!MODELVAL!"=="" set "KURANG=!KURANG! CUSTOM_MODEL"
if not "!BASEVAL!"=="" if "!KEYVAL!"=="" set "KURANG=!KURANG! CUSTOM_API_KEY"
if defined KURANG set "PERINGATAN=Belum diisi:!KURANG!."

if defined PERINGATAN (
  echo.
  echo ==========================================
  echo   PERHATIAN: API KEY BELUM DIISI
  echo ==========================================
  echo   !PERINGATAN!
  echo.
  echo   Server tetap dijalankan, TAPI bot tidak bisa menjawab.
  echo   Gejalanya: "No API key for provider: custom"
  echo.
  echo   Isi dulu:  notepad sandbox\.env
  echo.
  echo   Lanjut dalam 10 detik...  ^(Ctrl+C untuk batal^)
  ping -n 11 127.0.0.1 >nul
)

rem ---------- 5. Sync + build ----------
echo.
echo [1/3] Menyalin source...
cmd /c sync.cmd >nul 2>nul
if errorlevel 1 (
  echo [X] Gagal menyalin source.
  echo.
  pause
  exit /b 1
)
echo       selesai

echo [2/3] Build...
pushd sandbox
call npx vite build >"%TEMP%\agent-build.log" 2>&1
if errorlevel 1 (
  echo [X] Build GAGAL. Isi log:
  echo.
  type "%TEMP%\agent-build.log"
  popd
  echo.
  pause
  exit /b 1
)
popd
echo       selesai

rem ---------- 6. Cek port ----------
rem Cari baris LISTENING dengan port 3000. Pola dicocokkan ke ":3000" saja
rem supaya tidak ikut menangkap 30001/13000.
set "PORTDIPAKAI="
for /f "tokens=*" %%L in ('netstat -ano ^| findstr /c:"LISTENING" ^| findstr /c:":3000 "') do set "PORTDIPAKAI=1"

if defined PORTDIPAKAI (
  echo.
  echo [!] Port 3000 sedang dipakai.
  echo     Kemungkinan server lama masih jalan.
  echo.
  echo     Pilihan:
  echo       1. Tutup jendela server lama, lalu jalankan file ini lagi.
  echo       2. Hentikan semua proses Node:
  echo          taskkill /F /IM node.exe
  echo.
  pause
  exit /b 1
)

rem ---------- 7. Jalankan ----------
echo [3/3] Menjalankan server...
echo.
echo ==========================================
echo   Server : http://localhost:3000
echo   Health : http://localhost:3000/healthz
echo   Berhenti: tekan Ctrl+C
echo ==========================================
echo.
echo   Browser akan terbuka otomatis.
echo   Kalau QR WhatsApp muncul di bawah, scan lewat:
echo   WhatsApp - Perangkat tertaut - Tautkan perangkat
echo.

rem Buka browser setelah server siap (jeda 8 detik), tanpa menahan jendela ini.
start "" /b cmd /c "ping -n 8 127.0.0.1 >nul & start """" http://localhost:3000/healthz"

cd sandbox
call npm start

echo.
echo Server berhenti.
pause

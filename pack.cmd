@echo off
rem Build app lalu buat zip upload Pterodactyl. Bisa dijalankan dari sesi mana pun.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0pack-upload.ps1" %*
if errorlevel 1 exit /b 1
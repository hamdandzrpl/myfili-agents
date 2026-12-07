@echo off
rem Salin source apps/agent -> sandbox\. node_modules, dist, .env, auth_state, backup, data, logs tidak disentuh.
rem data\ berisi database SQLite (flue.db + agent.db) dan harus tetap hidup antar sync.
rem logs\ berisi berkas galat yang ditulis catat-log.mjs; /MIR akan menghapusnya
rem kalau tidak dikecualikan, jadi harus ada di daftar /XD.
rem Catatan: /XD dengan nama saja juga membuang folder bernama sama di dalam src\
rem (mis. src\backup), jadi folder state memakai jalur absolut.
robocopy "%~dp0flue\apps\agent" "%~dp0sandbox" /MIR /XD "%~dp0sandbox\node_modules" "%~dp0sandbox\dist" "%~dp0sandbox\auth_state" "%~dp0sandbox\backup" "%~dp0sandbox\data" "%~dp0sandbox\logs" /XF .env >nul
if errorlevel 8 (
  echo sync GAGAL, robocopy exit %errorlevel%
  exit /b 1
)
echo synced apps/agent -^> sandbox

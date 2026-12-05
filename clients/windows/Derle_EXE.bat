@echo off
title KDYS Windows Kurulum Dosyasi (.EXE) Derleyici
cd /d "%~dp0"

echo ========================================================
echo   KDYS WINDOWS MASAUSTU KURULUM DOSYASI (.EXE) DERLEME
echo ========================================================
echo.

if not exist "node_modules" (
    echo [1/2] Bagimliliklar yukleniyor...
    call npm install
)

echo [2/2] Kurulum (Setup.exe) ve Tasinabilir (.exe) uretiliyor...
call npm run build:win

echo.
echo Tamamlandi! Ciktilar "dist" klasorunde olusturuldu.
pause

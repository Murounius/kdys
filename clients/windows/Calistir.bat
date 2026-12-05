@echo off
title KDYS Windows Masaustu Uygulamasi - Calistirici
cd /d "%~dp0"

if not exist "node_modules" (
    echo [1/2] Gerekli masaustu bilesenleri ilk kez yukleniyor...
    call npm install
)

echo [2/2] KDYS Masaustu Uygulamasi baslatiliyor...
call npm start

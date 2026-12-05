@echo off
title KDYS Sunucu Kurulumu (Windows Docker Desktop)
cd /d "%~dp0\.."

echo ==================================================
echo   KDYS Sunucu Kurulumu (Windows)
echo ==================================================
echo.

where docker >nul 2>&1
if %errorlevel% neq 0 (
    echo Docker Desktop bulunamadi. Lutfen once Docker Desktop kurun.
    pause
    exit /b 1
)

if not exist "infra\.env" (
    copy /Y ".env.example" "infra\.env" >nul
)

cd /d "%~dp0\..\infra"
echo Konteynerler baslatiliyor...
docker compose up -d --build

echo.
echo Kurulum tamamlandi!
echo Yonetim Paneli: http://localhost/admin/
echo Yayin Ekrani  : http://localhost/player/
pause

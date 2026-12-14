@echo off
setlocal enabledelayedexpansion

set "ADB=C:\AndroidTools\platform-tools\adb.exe"
if not exist "%ADB%" set "ADB=adb"
set "IPLIST=%~dp0tv_ip_listesi.txt"

echo ====================================================================
echo   KDYS Arcelik Google TV - Baslangicta Otomatik Acilma ve Uyku Kapatma
echo ====================================================================
echo.

for /f "usebackq tokens=* delims=" %%A in ("%IPLIST%") do (
  set "LINE=%%A"
  if not "!LINE!"=="" (
    if not "!LINE:~0,1!"=="#" (
      echo ------------------------------------------------------------
      echo [BAGLANIYOR] !LINE!:5555 ...
      "%ADB%" connect !LINE!:5555
      echo [1/5] Acilista otomatik baslatma izni veriliyor...
      "%ADB%" -s !LINE!:5555 shell appops set tr.kdys.client SYSTEM_ALERT_WINDOW allow
      "%ADB%" -s !LINE!:5555 shell dumpsys deviceidle whitelist +tr.kdys.client
      echo [2/5] Uyku, bekleme modu ve ekran koruyucu kapatiliyor...
      "%ADB%" -s !LINE!:5555 shell settings put global stay_on_while_plugged_in 7
      "%ADB%" -s !LINE!:5555 shell settings put secure sleep_timeout 0
      "%ADB%" -s !LINE!:5555 shell settings put system screen_off_timeout 2147483647
      "%ADB%" -s !LINE!:5555 shell settings put secure screensaver_enabled 0
      echo [3/5] KDYS varsayilan acilis Home/Kiosk ekrani yapiliyor...
      "%ADB%" -s !LINE!:5555 shell cmd package set-home-activity tr.kdys.client/.MainActivity
      echo [4/5] KDYS baslatiliyor...
      "%ADB%" -s !LINE!:5555 shell am start -n tr.kdys.client/.MainActivity
      echo [TAMAM] !LINE! Kiosk ve kesintisiz acilis moduna alindi!
    )
  )
)

echo.
echo Tum TV ler yapilandirildi. Artik TV kapansa da acilinca direkt KDYS acilir.
pause

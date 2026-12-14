@echo off
setlocal enabledelayedexpansion

set "ADB=C:\AndroidTools\platform-tools\adb.exe"
if not exist "%ADB%" set "ADB=adb"
set "APK=%~dp0KDYS-Android-GoogleTV.apk"
set "IPLIST=%~dp0tv_ip_listesi.txt"

echo ====================================================================
echo   KDYS Google TV / Android TV - Agdan Toplu Sessiz APK Guncelleyici
echo ====================================================================
echo.

if not exist "%APK%" (
  echo [HATA] APK dosyasi bulunamadi: %APK%
  echo Once build_apk_yerel.bat ile APK derleyin.
  pause
  exit /b 1
)

if not exist "%IPLIST%" (
  echo [HATA] tv_ip_listesi.txt bulunamadi.
  pause
  exit /b 1
)

set "FOUND=0"
for /f "usebackq tokens=* delims=" %%A in ("%IPLIST%") do (
  set "LINE=%%A"
  if not "!LINE!"=="" (
    if not "!LINE:~0,1!"=="#" (
      set "FOUND=1"
      echo ------------------------------------------------------------
      echo [BAGLANIYOR] !LINE!:5555 ...
      "%ADB%" connect !LINE!:5555
      echo [YUKLENIYOR] KDYS-Android-GoogleTV.apk sessiz kuruluyor...
      "%ADB%" -s !LINE!:5555 install -r -d "%APK%"
      if errorlevel 1 (
        echo [UYARI] !LINE! guncellenemedi. TV de Ag Hata Ayiklama acik mi kontrol edin.
      ) else (
        echo [BASLATILIYOR] KDYS uygulamasi yeniden aciliyor...
        "%ADB%" -s !LINE!:5555 shell am start -n tr.kdys.client/.MainActivity
        echo [TAMAM] !LINE! basariyla guncellendi!
      )
    )
  )
)

if "%FOUND%"=="0" (
  echo [BILGI] tv_ip_listesi.txt dosyasinda henuz aktif bir TV IP adresi yok.
  echo Lutfen tv_ip_listesi.txt dosyasini acip TV IP adreslerini alt alta yazin.
)

echo.
echo Islem tamamlandi.
pause

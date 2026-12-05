@echo off
echo ========================================================
echo   KDYS WINDOWS 11 EKRAN KILIDI VE KIOSK KURULUMU (v2)
echo ========================================================
echo.

echo [1/4] Tum Uyku, Ekran Kapatma ve Ekran Koruyucu Modlari Kapatiliyor...
powercfg /change monitor-timeout-ac 0
powercfg /change monitor-timeout-dc 0
powercfg /change standby-timeout-ac 0
powercfg /change standby-timeout-dc 0
powercfg /change hibernate-timeout-ac 0
powercfg /change hibernate-timeout-dc 0
powercfg /setacvalueindex SCHEME_CURRENT SUB_VIDEO VIDEOCONLOCK 0 >nul 2>&1
powercfg /setactive SCHEME_CURRENT >nul 2>&1
reg add "HKCU\Control Panel\Desktop" /v ScreenSaveActive /t REG_SZ /d "0" /f >nul 2>&1
reg add "HKCU\Control Panel\Desktop" /v ScreenSaveTimeOut /t REG_SZ /d "0" /f >nul 2>&1

echo [2/4] Ekran Kilitleme Kalkani Kuruluyor...
set "SCRIPT_DIR=%~dp0"
set "SHIELD_DEST=%APPDATA%\KDYS_Kiosk_Kalkan.ps1"
set "USER_STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\KDYS_Kiosk.bat"
set "DESKTOP_SHORTCUT=%USERPROFILE%\Desktop\KDYS_Kiosk_Baslat.bat"

if exist "%SCRIPT_DIR%KDYS_Kiosk_Kalkan.ps1" (
    copy /Y "%SCRIPT_DIR%KDYS_Kiosk_Kalkan.ps1" "%SHIELD_DEST%" >nul
)

echo [3/4] Baslangic ve Masaustu Kisayollari Olusturuluyor...
(
echo @echo off
echo powercfg /change monitor-timeout-ac 0
echo powercfg /change monitor-timeout-dc 0
echo powercfg /change standby-timeout-ac 0
echo powercfg /change standby-timeout-dc 0
echo reg add "HKCU\Control Panel\Desktop" /v ScreenSaveActive /t REG_SZ /d "0" /f ^>nul 2^>^&1
echo if exist "%%APPDATA%%\KDYS_Kiosk_Kalkan.ps1" ^(
echo     start "" powershell.exe -WindowStyle Hidden -ExecutionPolicy Bypass -File "%%APPDATA%%\KDYS_Kiosk_Kalkan.ps1"
echo ^) else ^(
echo     start "" msedge --kiosk "http://10.100.1.49/player/?device=KDYS-DINE-01" --edge-kiosk-type=fullscreen --no-first-run --disable-pinch
echo ^)
) > "%USER_STARTUP%"

copy /Y "%USER_STARTUP%" "%DESKTOP_SHORTCUT%" >nul 2>&1

echo.
echo [4/4] KURULUM BASARIYLA TAMAMLANDI!
echo - Otomatik Baslangic: %USER_STARTUP%
echo - Masaustu Baslatici: %DESKTOP_SHORTCUT%
echo - Varsayilan PIN Sifresi: 1453 (Ekranin sol ust kosesine 5 kez dokunun)
echo - Masaustune gectiginizde sag ustte "YAYINI AC VE EKRANI KILITLE" butonu hazir bekler!
echo.
echo Simdi Kiosk ve Ekran Kilidini baslatmak icin bir tusa basin...
pause >nul
if exist "%SHIELD_DEST%" (
    start "" powershell.exe -WindowStyle Hidden -ExecutionPolicy Bypass -File "%SHIELD_DEST%"
) else (
    start "" msedge --kiosk "http://10.100.1.49/player/?device=KDYS-DINE-01" --edge-kiosk-type=fullscreen --no-first-run --disable-pinch
)

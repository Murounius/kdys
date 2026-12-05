@echo off
title KDYS Acil Durum Sabit Kiosk Baslatici (Yemekhane: KDYS-DINE-01)
color 0E

echo ============================================================================
echo   KDYS - ACIL DURUM SABIT EKRAN KODU MODU (KDYS-DINE-01)
echo   (MAC eslestirmesi beklenmeden dogrudan Yemekhane ekrani olarak acilir)
echo ============================================================================
echo.

set "PS_SCRIPT=%~dp0KDYS_Kiosk_Kalkan.ps1"
start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%PS_SCRIPT%" -EmergencyFixedMode -FixedDeviceCode "KDYS-DINE-01"
exit

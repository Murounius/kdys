@echo off
setlocal enabledelayedexpansion
set "ADB=C:\AndroidTools\platform-tools\adb.exe"
if not exist "%ADB%" set "ADB=adb"
set "IPLIST=%~dp0tv_ip_listesi.txt"
for /f "usebackq tokens=* delims=" %%A in ("%IPLIST%") do (
  set "LINE=%%A"
  if not "!LINE!"=="" if not "!LINE:~0,1!"=="#" (
    "%ADB%" connect !LINE!:5555
    "%ADB%" -s !LINE!:5555 shell pm clear-package-preferred-activities tr.kdys.client
    "%ADB%" -s !LINE!:5555 shell cmd package set-home-activity com.google.android.apps.tv.launcherx/.home.HomeActivity
    echo [GERI ALINDI] !LINE! standart Google TV ana ekranina donduruldu.
  )
)
pause

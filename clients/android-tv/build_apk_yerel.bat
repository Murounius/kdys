@echo off
setlocal
for /d %%D in ("C:\Program Files\Eclipse Adoptium\jdk-17*") do set "JAVA_HOME=%%D"
set "ANDROID_HOME=C:\AndroidTools"
set "ANDROID_SDK_ROOT=C:\AndroidTools"
set "PATH=%JAVA_HOME%\bin;%ANDROID_HOME%\platform-tools;C:\AndroidTools\gradle-8.7\bin;%PATH%"

cd /d "%~dp0"
call gradle assembleDebug --no-daemon
if errorlevel 1 (
  echo.
  echo [HATA] APK derleme basarisiz oldu.
  pause
  exit /b 1
)

copy /Y "app\build\outputs\apk\debug\app-debug.apk" "KDYS-Android-GoogleTV.apk" >nul
echo.
echo [BASARILI] APK olusturuldu: %~dp0KDYS-Android-GoogleTV.apk
pause

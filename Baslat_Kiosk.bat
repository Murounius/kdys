@echo off
powercfg /change monitor-timeout-ac 0
powercfg /change standby-timeout-ac 0
timeout /t 4 /nobreak >nul
start "" msedge.exe --kiosk "http://10.100.1.49/player/?device=KDYS-DINE-01" --edge-kiosk-type=fullscreen --no-first-run --disable-pinch

@echo off
cd /d D:\SPNC
powershell.exe -NoProfile -ExecutionPolicy Bypass -File D:\SPNC\scripts\public-demo\start.ps1
if errorlevel 1 pause

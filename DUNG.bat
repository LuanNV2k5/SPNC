@echo off
cd /d D:\SPNC
powershell.exe -NoProfile -ExecutionPolicy Bypass -File D:\SPNC\scripts\public-demo\stop.ps1
if errorlevel 1 pause

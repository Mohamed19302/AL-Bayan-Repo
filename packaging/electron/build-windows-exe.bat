@echo off
echo ============================================
echo  Al-Bayan Quran - Windows (.exe) Builder
echo ============================================
echo.
echo Step 1: Building web bundle (run from project root)...
cd /d "%~dp0..\.."
call npm install
if errorlevel 1 goto :err
call npm run build
if errorlevel 1 goto :err

echo.
echo Step 2: Installing Electron & electron-builder...
call npm --prefix packaging/electron install
if errorlevel 1 goto :err

echo.
echo Step 3: Compiling Windows NSIS + Portable .exe...
call npm --prefix packaging/electron run build:win
if errorlevel 1 goto :err

echo.
echo Done! Check release\windows\ for your .exe installer.
pause
exit /b 0

:err
echo Build failed. Make sure Node.js 20+ is installed.
pause
exit /b 1

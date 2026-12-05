@echo off
echo ============================================
echo  Al-Bayan Quran - Android (.apk) Builder
echo ============================================
echo.
echo Requires Node.js 20+, Java JDK 17+, and Android SDK.
cd /d "%~dp0..\.."
call npm install
if errorlevel 1 goto :err
call npm run build
if errorlevel 1 goto :err

cd /d "%~dp0"
if not exist package.json call npm init -y
call npm install @capacitor/core @capacitor/cli @capacitor/android
if errorlevel 1 goto :err

if not exist android (
  call npx cap add android
  if errorlevel 1 goto :err
)
call npx cap sync android
if errorlevel 1 goto :err

cd android
call gradlew.bat assembleDebug
if errorlevel 1 goto :err

echo.
echo Done! APK located at:
echo packaging\capacitor\android\app\build\outputs\apk\debug\app-debug.apk
pause
exit /b 0

:err
echo Build failed. Check Node.js, JDK 17+, and ANDROID_HOME.
pause
exit /b 1

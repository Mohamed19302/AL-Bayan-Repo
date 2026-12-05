# Building Windows (.exe) & Android (.apk) Native Packages

## Option 1: Instant Installation (Zero Build Required)
Al-Bayan Quran is a full **Progressive Web App (PWA)** with offline IndexedDB & Service Worker caching:
- **Windows / macOS Desktop (Chrome or Edge)**: Open the app and click **Install** in the top bar (or browser address bar).
- **Android Phone (Chrome)**: Open the app and tap **Install** or Chrome Menu -> **Install app**.
- **iPhone / iPad (Safari)**: Tap **Share** -> **Add to Home Screen**.

---

## Option 2: Automated Cloud Build via GitHub Actions (Recommended for `.exe` & `.apk`)
Push this repository to GitHub and run the included workflow:
`.github/workflows/build-native-apps.yml`

It automatically compiles and attaches downloadable artifacts:
- `Al-Bayan-Quran-Windows-exe` (`.exe` NSIS installer + portable `.exe`)
- `Al-Bayan-Quran-Android-apk` (`.apk` Android package)

---

## Option 3: Local Build Commands

### Build Windows Installer (`.exe`)
Requires Node.js 20+ on Windows (or Wine on Linux/macOS):
```bash
npm install
npm run build
npm --prefix packaging/electron install
npm --prefix packaging/electron run build:win
```
Output files will be created in `release/windows/`.

### Build Android Package (`.apk`)
Requires Node.js 20+, Java JDK 17+, and Android SDK (`ANDROID_HOME`):
```bash
npm install
npm run build
cd packaging/capacitor
npm init -y
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap sync android
cd android && ./gradlew assembleDebug
```
Output APK: `packaging/capacitor/android/app/build/outputs/apk/debug/app-debug.apk`

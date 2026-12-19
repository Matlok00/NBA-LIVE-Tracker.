# NBA LIVE Tracker

The repository contains the original web prototype and the new Android application.

## Android app (primary development)
The Expo / React Native project is in [mobile/](mobile/).

- Android APK build instructions: [mobile/README.md](mobile/README.md)
- Main app: [mobile/App.tsx](mobile/App.tsx)
- EAS build profile: [mobile/eas.json](mobile/eas.json)

Current MVP supports manual NBA player-prop entry, local persistence, manual stat updates, and settlement as won/lost/void. Automatic NBA live data, OCR, cloud sync, and notifications are planned but are not connected yet.

## Legacy web prototype
The root `index.html` and `main.py` are retained as the earlier prototype. The Android app is now the primary product.

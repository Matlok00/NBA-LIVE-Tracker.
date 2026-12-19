# NBA LIVE Tracker — Android

Mobile app built with Expo / React Native.

## Current MVP
- Add NBA player-prop selections (PTS, REB, AST, PRA, PR, PA, 3PM, FGA, STL, BLK).
- Track manual current statistics and settle picks as won, lost, or void.
- Persist picks locally with AsyncStorage.
- Dark purple mobile UI.

**Important:** live sports data and Betclic OCR are not connected yet. The app does not fabricate live scores.

## Local development
```bash
cd mobile
npm install
npx expo start
```

## Build an Android APK
1. Install EAS CLI: `npm install -g eas-cli`
2. Log in: `eas login`
3. In `app.json`, replace the empty `extra.eas.projectId` after running `eas build:configure`.
4. Run: `eas build --platform android --profile preview`
5. Download the APK from the EAS build page and install it on Android.

The current data store is local to the device. Cloud sync (Supabase) is a later step and requires project credentials.

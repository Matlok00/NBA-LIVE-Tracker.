# NBA LIVE Tracker — Android

Expo / React Native Android app. The project root documentation is in [../README.md](../README.md).

## Current features

- ESPN NBA scoreboard and live scores; 5-second refresh during live games and 60-second refresh otherwise. Scoreboard polling pauses in the background and refreshes when the app returns.
- ESPN player box scores and selected-game refresh every 10 seconds.
- Player props: PTS, REB, AST, PRA, 3PM, STL and BLK; OVER / UNDER; line and odds.
- Betclic screenshot OCR with multi-candidate review. OCR results must be checked before saving.
- Automatic live stat tracking every 10 seconds while the app is active, with player minutes, update timestamp and a simple 48-minute pace estimate.
- Player on-court state based on ESPN starter metadata and play-by-play: ON COURT, BENCH or NO DATA.
- Automatic settlement when final player stats are available; pushes and players with no recorded minutes are void. Missing final data leaves a pick pending for review.
- Local history, win rate, unit profit, ROI for picks with odds, and market-level results.
- JSON backup export and validated restore.
- Optional local alerts; no remote push service or reliable background polling.

## Quality checks

From this directory:

```bash
npm install
npm run typecheck
npx expo-doctor
npx expo export --platform android
```

GitHub Actions runs the checks when mobile files change.

## Android APK

The EAS preview profile produces an installable APK:

```bash
EAS_SKIP_AUTO_FINGERPRINT=1 eas build --platform android --profile preview
```

The current release configuration is version 1.2.0, Android versionCode 3. Native dependency or configuration changes require a new APK. Compatible JavaScript and asset updates can use EAS Update after the matching preview APK is installed.

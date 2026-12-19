# NBA LIVE Tracker — Android

Mobile application built with Expo / React Native. The source of truth is the code in this directory.

## Current implementation

- ESPN NBA scoreboard with game status, score, quarter and clock.
- Automatic scoreboard refresh: every 5 seconds while at least one game is live; every 60 seconds otherwise.
- ESPN game summary with player minutes, points, rebounds, assists, steals, blocks, turnovers, fouls and shooting splits.
- Selected live-game box score refreshes every 10 seconds.
- Player-prop tracker with local persistence through AsyncStorage.
- Automatic tracking for picks with player name, team and opponent matched to the correct game; active picks refresh every 10 seconds while the app is active.
- Automatic settlement after a game is final; players who did not appear are marked void.
- 48-minute pace extrapolation is shown as a pace estimate, not a predictive model.
- Configurable local notifications: half-line milestone, OVER line reached / UNDER line crossed, favourable or adverse pace, and final settlement. Settings and one-time alert flags are stored locally.
- Betclic screenshot OCR runs on-device and attempts to prefill one selection. The user must verify every field; multi-selection parsing is not implemented.

## Data limitations

- Scoreboard and box score use ESPN public endpoints. ESPN may delay or change its response structure; no data freshness guarantee is provided.
- A player statistic can update only after ESPN publishes the relevant box-score update.
- Picks and notification settings are stored locally on this device. Remote push alerts while the app is closed, cloud sync, multi-device accounts, historical analytics and advanced player profiles are not implemented.
- Android may pause polling while the app is backgrounded or closed; local alerts are not guaranteed outside an active app session.
- OCR is heuristic and may misread text, odds, market or line.

## Quality checks

From this directory:

```bash
npm install
npm run typecheck
npx expo-doctor
```

GitHub Actions runs these checks when mobile files change.

## Android APK

The EAS preview profile creates an installable APK:

```bash
EAS_SKIP_AUTO_FINGERPRINT=1 eas build --platform android --profile preview
```

After installing the first APK that includes `expo-updates`, compatible JavaScript and asset updates can be delivered over the air on the preview channel. Native dependency or native configuration changes require a new APK.

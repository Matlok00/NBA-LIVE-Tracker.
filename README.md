# NBA LIVE Tracker

The Android app is the primary product. Expo / React Native source is in [mobile/](mobile/).

## Current implementation

- ESPN NBA scoreboard: games, scores, game state, quarter and clock; refreshes every 5 seconds while any game is live and every 60 seconds otherwise.
- ESPN game summary: player box score with minutes, points, rebounds, assists, steals, blocks, turnovers, fouls and shooting splits.
- Bet tracker: manual prop entry, local persistence, manual stat correction and manual settlement.
- Live prop tracking: for saved picks with a matching player name and team/opponent, the app polls ESPN game summaries every 10 seconds while the app is active and updates the current stat; completed games are settled automatically when the player appeared. A player with no minutes is marked void.
- Live pace indicator: simple 48-minute pace projection, displayed as a pace estimate rather than a prediction model.
- Betclic screenshot import: on-device OCR reads screenshot text and attempts to prefill one detected player prop. The user must verify and correct all fields before adding it; multi-pick extraction is not yet implemented.
- Local notifications: configurable alerts for 50% of a line, OVER line reached / UNDER line crossed, favourable or adverse pace, quarter changes, and final settlement. Notification preferences are saved locally.
- EAS Update: preview channel and runtime version are configured. OTA delivery becomes available after a new APK containing expo-updates is built and installed.

## Known limitations / next work

- ESPN endpoints are public, undocumented endpoints and availability / response structure can change. No SLA is provided by ESPN.
- Box score availability depends on ESPN publishing player statistics for that event. A selected live game's box score refreshes every 10 seconds.
- Automatic team/opponent matching checks that the two entered teams are the two distinct teams in the game.
- OCR parsing is heuristic. It is not guaranteed to recognize every Betclic layout or multiple selections in one screenshot.
- Player matching currently requires an exact player name and team/opponent identifiers for automatic tracking.
- Pace projection is a simple per-minute extrapolation to 48 minutes; it is not a betting recommendation or a minutes-adjusted predictive model.
- Picks and notification preferences are stored locally on this device. Cloud sync, multi-device accounts, remote push alerts while the app is closed, historical analytics and advanced player profiles are not implemented yet.
- Local prop alerts require the app to be open and active with ESPN data available. Android may pause polling when the app is backgrounded or closed.

## Build

From mobile/:

```bash
npm install
EAS_SKIP_AUTO_FINGERPRINT=1 eas build --platform android --profile preview
```

The preview profile produces an installable APK. Once the first APK with EAS Update is installed, compatible JavaScript / asset updates can be published to the preview channel without reinstalling the APK. Native dependency or native configuration changes still require a new build.

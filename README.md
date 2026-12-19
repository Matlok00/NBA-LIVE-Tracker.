# NBA LIVE Tracker

Android app built with Expo / React Native. Source code is in [mobile/](mobile/).

## Implemented

- **NBA scoreboard:** ESPN game list, scores, game state, quarter and clock. Refreshes every 5 seconds while games are live and every 60 seconds otherwise; polling pauses while the app is in the background and refreshes on return.
- **Player box scores:** ESPN minutes, points, rebounds, assists, steals, blocks, turnovers, fouls and shooting splits. A selected live game's box score refreshes every 10 seconds.
- **Player props:** manual entry for PTS, REB, AST, PRA, 3PM, STL and BLK; OVER / UNDER; line and odds validation; local persistence.
- **Betclic screenshot OCR:** on-device OCR reads a screenshot and proposes multiple possible player props when it can identify them. Each candidate must be checked before it is added. OCR is heuristic and can misread names, markets, lines or odds.
- **Live tracking:** saved pending picks are matched against ESPN games using player name and both teams. Current stats, minutes, update time and a simple 48-minute pace estimate are displayed. Tracking polls ESPN every 10 seconds while the app is active.
- **On-court status:** shows ON COURT, BENCH or NO DATA. It uses ESPN starter metadata and substitution play-by-play; missing lineup data is not guessed.
- **Automatic settlement:** completed games are settled when the player's final box score is available. Exact-line results are pushes (void); players with no recorded minutes are void. If ESPN does not return the player or final stats, the pick remains pending for manual review.
- **History and analytics:** settled win/loss record, win rate, unit profit, ROI for picks with recorded odds, and market-level results.
- **Backup and restore:** exports picks and history as JSON through Android's share sheet and restores a validated JSON backup after confirmation.
- **Optional local alerts:** configurable alerts for selected live events. These require the app to be active and ESPN data to be available; remote push while the app is closed is not implemented.

## Important limitations

- ESPN endpoints are public and undocumented. ESPN can change their response format, delay box scores or become temporarily unavailable; the app has no data-service SLA.
- Automatic tracking requires the player's name and the correct two teams. Check the matchup and all OCR fields before saving a pick.
- OCR does not guarantee complete or correct recognition of every Betclic screenshot. Always verify player, market, direction, line and odds.
- The 48-minute pace figure is a simple extrapolation, not a predictive model or a betting recommendation.
- Player on-court status can show NO DATA if ESPN does not provide starter or play-by-play information.
- Picks and preferences are stored locally on the device. Backups must be exported and stored by the user; cloud sync and multi-device accounts are not implemented.
- Live polling and local alerts stop or may be suspended when Android backgrounds or terminates the app.

## Build an installable Android APK

From the `mobile/` directory:

```bash
npm install
EAS_SKIP_AUTO_FINGERPRINT=1 eas build --platform android --profile preview
```

The `preview` profile creates an installable APK. A new APK is required after native dependency or native configuration changes. Compatible JavaScript and asset updates can use EAS Update after an APK containing `expo-updates` has been installed and the update is published to the matching channel.

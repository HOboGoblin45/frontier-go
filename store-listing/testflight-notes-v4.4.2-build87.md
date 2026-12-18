# TestFlight — What to Test, 4.4.2 (build 87)

Paste into App Store Connect → TestFlight → build 87 → "What to Test".
Build 87 is the same app as build 86, rebuilt on 2026-12-05 so testers keep
a current build after build 86 expires on 2026-12-23. It carries the newer
catalog (7,175 clips).

```
frontier go 4.4.2, build 87. Same app as build 86, with this week's footage.

Please check, in this order
1. Profile -> Diagnostics -> Player reads "Native AVFoundation - active". If it says "Web fallback", stop and tell me.
2. AirPlay to a TV from the button at the top right. The PICTURE should move to the TV, not only the sound. Profile -> Diagnostics -> AirPlay says which happened.
3. Picture in Picture: start it, leave the app, come back.
4. Lock the screen while something plays: sound should continue, and the lock screen should show the title and controls.
5. Explore -> globe -> filter to Animals -> tap a place -> play something from the list.
6. Play a national park clip, a space clip and a deep-sea clip. Any that will not play, tell me the title.
7. Leave it running for twenty minutes. It should keep moving somewhere new by itself.
```

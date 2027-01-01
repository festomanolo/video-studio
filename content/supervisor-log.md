## 2026-11-27 12:34 (+03:00)
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 22 scheduled ahead); all 14 finished videos have publish status `done`, and 14 calendar videos through 2026-11-29 are `ready`.
- **fixed**: Reset 3 failed items in `content/calendar.json` to `status: "planned"`, `tries: 0` (removed `error` and `job`): `c0003` (2026-11-26, missing/invalid `project.json`, 3 tries), `c0030` (2026-11-25, `cinematic` finished without output, 2 tries), and `c0034` (2026-11-27, `cinematic` finished without output, 1 try).
- **fixed**: Publish retries needed: none (0 `retry` or stuck `pending` entries).
- **needs a human**: The 3 reset items (`c0030` 2026-11-25, `c0003` 2026-11-26, `c0034` 2026-11-27 21:00) are dated today or earlier; also both `cinematic` items (`c0030`, `c0034`) failed without rendered output—if they fail again tonight, check headless `cinematic` shell permissions or switch them to `engine: "studio"`.

## 2026-11-27 19:01 (+03:00)
- **healthy**: 18 calendar videos are `ready` (14 published `done`), `autopost.keyConfigured` is `true`, and `autopost.recentErrors` is empty.
- **fixed**: Reset 5 failed items in `content/calendar.json` to `status: "planned"`, `tries: 0` (deleted `error` and `job`): `c0010`, `c0038`, `c0040`, `c0042`, and `c0049` (all missing/invalid `project.json`, 2 tries each).
- **needs a human**: AutoPost is unreachable (`reachable: false`, port 3000 connection refused / broken pipe); skipped publish retries for 4 `retry` videos (`mix-12032100-council-of-nicaea-325` [7 attempts], `tech-11300730-why-your-phone-battery`, `mix-11301200-quiz-is-it-true`, `tech-11301930-mindset-everyone-starts-at`) — start LaunchAgents `com.autopost.colima` and `com.autopost.stack`.
- **needs a human**: Left 3 failed items untouched: `c0034` (2026-11-27, `cinematic` finished without output again after the 12:34 supervisor reset), `c0009` (`error: "failed"`, 2 tries), and `c0045` (`error: "production failed — see the log above"`, 1 try); note 8 failures occurred in a burst today.
- **needs a human**: Past/today items still unmade: `c0030` (2026-11-25, `planned`), `c0003` (2026-11-26, `planned`), and `c0034` (2026-11-27 21:00, `failed`).

## 2026-12-28 14:04
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 25 scheduled ahead), 139 of 141 published videos are `done`, and `/Volumes/MacX` has 16 GiB free (92% used, above the 8 GB threshold).
- **healthy**: Calendar production is ahead of schedule with 143 `ready` (covering every slot through 2026-12-29 except `c0070`), 1 `making` (`c0166`, 2026-12-30), and 0 `planned` items dated before today (2026-12-28).
- **fixed**: Scheduling `RESET c0070` (2026-12-12, "Why dark mode saves battery on some phones", 1 try, not previously reset, script already written) after a single `"production failed — see the log above"` failure.
- **fixed**: Scheduling `RETRY` for the 2 `failed` AutoPost uploads (`mix-12082100-pompeii-the-town-volcano` and `mix-12092100-1816-the-year-without`), which capped at 12 attempts during earlier `Broken pipe (os error 32)` errors while AutoPost is now reachable.
- **needs a human**: `c0070` is past-dated (2026-12-12), and if either `c0070` or the two `Broken pipe` uploads fail again after retry (e.g., upload size/timeout on `127.0.0.1:3000/public/v1/upload`), inspect the job and AutoPost logs; also watch disk space as `/Volumes/MacX` is at 92% capacity (16 GiB free).
  - RESET c0070: done
  - RETRY mix-12082100-pompeii-the-town-volcano: done
  - RETRY mix-12092100-1816-the-year-without: done

## 2026-12-28 19:05
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 31 scheduled ahead) and all 143 publish entries are `done`, including both retried uploads from 14:04 (`mix-12082100-pompeii-the-town-volcano` and `mix-12092100-1816-the-year-without`).
- **healthy**: Calendar production has 0 failed items, 145 `ready` (all slots covered through 2026-12-29 except `c0070`, plus two for 2026-12-30), and 2 actively `making` (`c0138` and `c0153`, both for 2026-12-30).
- **healthy**: `/Volumes/MacX` has 16 GiB free (92% used), above the 8 GB threshold though worth monitoring as production continues.
- **needs a human**: One `planned` item is dated before today (`2026-12-28`): `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones"), which was reset at 14:04; because `aheadDays` is 40 in [autopilot.json](file:///Volumes/MacX/projects/video-studio/content/autopilot.json) and autopilot queues overdue items behind all upcoming items, trigger `c0070` manually in the GUI or mark it `skipped` in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json).

## 2026-12-29 01:05
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 32 scheduled ahead) and all 147 publish entries are `done`.
- **healthy**: Calendar production has 0 failed items, 149 `ready` (all `tech`, `mix`, and `street` slots covered through `2026-12-30` except `c0070`), and 2 actively `making` for `2026-12-31` (`c0154` and `c0168`).
- **healthy**: `/Volumes/MacX` has 15 GiB free (92% used, down from 16 GiB at 19:05), above the 8 GB threshold though worth monitoring as production continues.
- **needs a human**: One `planned` item in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json#L1358-L1376) is dated before today: `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones", `tries: 1`), still queued behind upcoming slots under `aheadDays: 40` in [autopilot.json](file:///Volumes/MacX/projects/video-studio/content/autopilot.json) — trigger it manually in the GUI or mark it `skipped`.

## 2026-12-29 08:47
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 43 scheduled ahead) and `/Volumes/MacX` has 14 GiB free (93% used, above the 8 GB threshold).
- **healthy**: Calendar production has 0 failed items, 161 `ready`, 1 actively `making`, and 96 `planned`.
- **fixed**: Scheduling `RETRY` for `mix-01012100-annie-moore-the-first`, which is stuck on `retry` (`attempts: 0`) after an earlier `Connection refused (os error 61)` on `127.0.0.1:3000/public/v1/integrations` while AutoPost is now reachable.
- **needs a human**: One `planned` item in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json#L1358-L1376) is dated before today (`2026-12-29`): `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones", `tries: 1`), still waiting behind upcoming slots — trigger it manually in the GUI or mark it `skipped`.
  - RETRY mix-01012100-annie-moore-the-first: done

## 2026-12-29 13:08
- **needs a human**: the supervisor got no report from agy, see /Volumes/MacX/projects/video-studio/.cache/supervisor/1798538425.log

## 2026-12-29 19:13
- **needs a human**: the supervisor got no report from agy, see /Volumes/MacX/projects/video-studio/.cache/supervisor/1798560015.log

## 2026-12-30 01:04
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 58 scheduled ahead) and every entry in `publish` is `done` with no errors.
- **healthy**: Calendar production has 0 failed items, 173 `ready` (covering all slots through `2027-01-03` except `c0070`), 2 actively `making` (`c0218` and `c0232`, both for `2027-01-04`), and 83 `planned`.
- **healthy**: `/Volumes/MacX` has `11Gi` free (`170Gi` / `182Gi`, 94% used), above the 8 GB threshold, though down from `14Gi` at `2026-12-29 08:47` and worth monitoring.
- **needs a human**: One `planned` item in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json#L1358-L1376) is dated before today (`2026-12-30`): `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones", `tries: 1`), which remains queued behind upcoming slots — trigger it manually in the GUI or mark it `skipped`.

## 2026-12-30 07:05
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 69 scheduled ahead) and every entry in `publish` has status `done` with no errors.
- **healthy**: Calendar production has 0 failed items, 181 `ready` (covering slots into `2027-01-04` and `2027-01-05`), 2 actively `making` (`c0221` and `c0248`, both for `2027-01-05`), and 75 `planned`.
- **healthy**: `/Volumes/MacX` has `11Gi` free (`171Gi` / `182Gi`, 95% used), above the 8 GB threshold, though worth monitoring as production continues.
- **needs a human**: One `planned` item in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json#L1358-L1376) is dated before today (`2026-12-30`): `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones", `tries: 1`), which remains queued behind upcoming slots — trigger it manually in the GUI or mark it `skipped`.

## 2026-12-30 13:06
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 72 scheduled ahead) and every entry in `publish` has status `done` with no errors.
- **healthy**: Calendar production has 0 failed items, 188 `ready` (covering slots into `2027-01-06`), 2 actively `making` (`c0223` and `c0251`, both for `2027-01-06`), and 68 `planned`.
- **healthy**: `/Volumes/MacX` has `9.8Gi` free (`172Gi` / `182Gi`, 95% used), above the 8 GB threshold, though down from `11Gi` at `07:05` and worth monitoring.
- **needs a human**: One `planned` item in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json#L1358-L1376) is dated before today (`2026-12-30`): `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones", `tries: 1`), still queued behind upcoming slots — trigger it manually in the GUI or mark it `skipped`.

## 2026-12-30 19:15
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 83 scheduled ahead) and every entry in `publish` has status `done` with no errors.
- **healthy**: Calendar production has 0 failed items, 197 `ready`, 2 actively `making` (`c0226` and `c0240`, both for `2027-01-08`), and 59 `planned`.
- **healthy**: `/Volumes/MacX` has `8.9Gi` free (`173Gi` / `182Gi`, 96% used), above the 8 GB threshold, though down from `9.8Gi` at `13:06` and close to the limit as production continues.
- **needs a human**: One `planned` item in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json#L1358-L1376) is dated before today (`2026-12-30`): `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones", `tries: 1`), still queued behind upcoming slots — trigger it manually in the GUI or mark it `skipped`.

## 2026-12-31 01:04
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 85 scheduled ahead) and every entry in `publish` has status `done` with no errors.
- **healthy**: Calendar production has 0 failed items, 203 `ready`, 1 actively `making` (`c0228`, `2027-01-09`), and 54 `planned`.
- **needs a human**: `/Volumes/MacX` is down to `7.8Gi` free (`174Gi` / `182Gi`, 96% used), which is under the 8 GB threshold — free up disk space (e.g., clean old renders or `.cache/`).
- **needs a human**: One `planned` item in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json#L1358-L1376) is dated before today (`2026-12-31`): `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones", `tries: 1`), still queued behind upcoming slots — trigger it manually in the GUI or mark it `skipped`.

## 2026-12-31 07:15
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 100 scheduled ahead) and every entry in `publish` has status `done` with no errors.
- **healthy**: Calendar production has 0 failed items, 212 `ready`, 2 actively `making` (`c0231` and `c0259`, both for `2027-01-10`), and 44 `planned`.
- **needs a human**: `/Volumes/MacX` is down to `7.0Gi` free (`174Gi` / `182Gi`, 97% used), which is under the 8 GB threshold — free up disk space soon (e.g., clean old renders or `.cache/`).
- **needs a human**: One `planned` item in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json#L1358-L1376) is dated before today (`2026-12-31`): `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones", `tries: 1`), still queued behind upcoming slots — trigger it manually in the GUI or mark it `skipped`.

## 2026-12-31 15:16
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 106 scheduled ahead) and every entry in `publish` has status `done` with no errors.
- **healthy**: Calendar production has 0 failed items, 221 `ready`, 2 actively `making`, and 35 `planned`.
- **needs a human**: `/Volumes/MacX` is down to `6.3Gi` free (`175Gi` / `182Gi`, 97% used), under the 8 GB threshold and falling steadily (`7.8Gi` at 01:04, `7.0Gi` at 07:15) — free up disk space promptly (e.g., clean old renders or `.cache/`).
- **needs a human**: One `planned` item in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json#L1358-L1376) is dated before today (`2026-12-31`): `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones", `tries: 1`), still queued behind upcoming slots — trigger it manually in the GUI or mark it `skipped`.

## 2026-12-31 19:07
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 112 scheduled ahead) and every entry in `publish` has status `done` with no errors.
- **healthy**: Calendar production has 0 failed items, 226 `ready` (up from 221 at 15:16), 2 actively `making`, and 30 `planned`.
- **needs a human**: `/Volumes/MacX` has `7.2Gi` free (`174Gi` / `182Gi`, 97% used), which is still under the 8 GB threshold (slightly up from `6.3Gi` at 15:16) — free up disk space promptly (e.g., clean old renders or `.cache/`).
- **needs a human**: One `planned` item in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json#L1358-L1376) is dated before today (`2026-12-31`): `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones", `tries: 1`), still queued behind upcoming slots — trigger it manually in the GUI or mark it `skipped`.

## 2027-01-01 01:14
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 115 scheduled ahead, up from 112 at 19:07) and every entry in `publish` has status `done` with no errors.
- **healthy**: Calendar production has 0 failed items, 233 `ready` (up from 226 at 19:07), 2 actively `making`, and 23 `planned`.
- **needs a human**: `/Volumes/MacX` is down to `6.5Gi` free (`175Gi` / `182Gi`, 97% used), under the 8 GB threshold and down from `7.2Gi` at 19:07 — free up disk space promptly (e.g., clean old renders or `.cache/`).
- **needs a human**: One `planned` item in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json#L1358-L1376) is dated before today (`2027-01-01`): `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones", `tries: 1`), still queued behind upcoming slots — trigger it manually in the GUI or mark it `skipped`.

## 2027-01-01 07:04
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 123 scheduled ahead, up from 115 at 01:14) and every entry in `publish` has status `done` with no errors.
- **healthy**: Calendar production has 0 failed items, 240 `ready` (up from 233 at 01:14), 2 actively `making` (`c0198` and `c0212`, both for `2027-01-15`), and 16 `planned`.
- **needs a human**: `/Volumes/MacX` is down to `5.9Gi` free (`175Gi` / `182Gi`, 97% used), under the 8 GB threshold and down from `6.5Gi` at 01:14 — free up disk space promptly (e.g., clean old renders or `.cache/`).
- **needs a human**: One `planned` item in [calendar.json](file:///Volumes/MacX/projects/video-studio/content/calendar.json) is dated before today (`2027-01-01`): `c0070` (`2026-12-12`, "Why dark mode saves battery on some phones", `tries: 1`), still queued behind upcoming slots — trigger it manually in the GUI or mark it `skipped`.

## 2027-01-01 13:02
- **needs a human**: the supervisor got no report from agy, see /Volumes/MacX/projects/video-studio/.cache/supervisor/1798797603.log

## 2027-01-01 19:04
- **needs a human**: the supervisor got no report from agy, see /Volumes/MacX/projects/video-studio/.cache/supervisor/1798819410.log

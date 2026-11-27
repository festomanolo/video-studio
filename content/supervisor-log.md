## 2026-11-27 12:34 (+03:00)
- **healthy**: AutoPost is reachable (`keyConfigured: true`, 0 recent errors, 22 scheduled ahead); all 14 finished videos have publish status `done`, and 14 calendar videos through 2026-11-29 are `ready`.
- **fixed**: Reset 3 failed items in `content/calendar.json` to `status: "planned"`, `tries: 0` (removed `error` and `job`): `c0003` (2026-11-26, missing/invalid `project.json`, 3 tries), `c0030` (2026-11-25, `cinematic` finished without output, 2 tries), and `c0034` (2026-11-27, `cinematic` finished without output, 1 try).
- **fixed**: Publish retries needed: none (0 `retry` or stuck `pending` entries).
- **needs a human**: The 3 reset items (`c0030` 2026-11-25, `c0003` 2026-11-26, `c0034` 2026-11-27 21:00) are dated today or earlier; also both `cinematic` items (`c0030`, `c0034`) failed without rendered output—if they fail again tonight, check headless `cinematic` shell permissions or switch them to `engine: "studio"`.

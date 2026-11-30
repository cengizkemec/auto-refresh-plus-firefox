# Changelog

## 2.0.0 — 2026-11-30

- Migrated the extension from Manifest V2 to Manifest V3.
- Replaced the persistent background ticker with Firefox `browser.alarms` one-time alarms, so the event page can sleep when idle.
- Preserved 1-second intervals: Firefox one-time alarms support sub-minute delays.
- Moved active sessions, rule suppression and reload errors into extension session storage so schedules survive the MV3 event page being suspended.
- Added adaptive countdown alarms: every second for short intervals, less often for long intervals.
- Background tabs keep refreshing without being active; the popup does not need to stay open.
- Changed `browser_action` to the MV3 `action` API and the menu context from `browser_action` to `action`.
- Added the `alarms` permission.
- Raised the minimum Firefox version to 115 for `storage.session`.
- Still no host permissions, no content scripts, and no page-content access.
- Existing auto-start rules, random intervals, hard refresh, menus, shortcuts and English/Turkish UI are preserved.
- Verified with `web-ext lint` (0 errors), automated MV3 alarm/session tests, and real Firefox end-to-end tests, including a 90-second background-tab run where the event page was suspended and alarms continued the schedule.

## 1.1.0 — 2026-11-30

- URL-based auto-start rules: save a page address and an interval, and every matching tab starts refreshing automatically.
- Add, pause/resume, and delete multiple rules from the new **Auto-start rules** section in the popup.
- Quick **This page** button to fill the address from the current tab.
- Matching supports full URLs, partial addresses (for example `google.com/drive`), and `*` wildcards.
- Rules apply to tabs that are already open and to tabs opened later.
- Leaving a matching page stops the rule timer; returning starts it again.
- Stopping a rule-started session suppresses that rule on the current page until you leave it.
- Rules are stored locally, synced through Firefox extension storage, and never transmitted.
- English and Turkish strings for the new rules interface.

## 1.0.0 — 2026-11-25

Initial public Firefox release.

- Per-tab auto refresh with 1–86,400 second intervals.
- Quick presets: 5 s, 10 s, 30 s, 1 min, 5 min, 15 min.
- Random interval mode with minimum and maximum delays.
- Live countdown badge, progress ring, next refresh time, and reload counter.
- Hard refresh option (`bypassCache`).
- Start/stop from the popup, the `Alt+Shift+R` shortcut, or the toolbar icon context menu.
- Toolbar context menu with quick start intervals.
- Automatic cleanup when a tab closes; clear error state and `!` badge on failure.
- English and Turkish UI, following the Firefox interface language.
- Dark and light themes.
- No telemetry, no analytics, no network requests.

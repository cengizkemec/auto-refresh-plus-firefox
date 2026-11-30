# Changelog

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

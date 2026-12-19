# Munster Rugby Supporter Hub development prototype

Run Node 24, `npm run build`, `npm test`, `npm start` from the repository root. `/` serves the supporter hub and `/domestic` serves the domestic application. The hub shares favourite club preferences and saved league data with the domestic page.

The Domestic tab integrates the original domestic match centre inside the hub, including all 12 competition choices, original club crests, score colours and published try counts, grouped standings, per-competition favourites, and saved paired team sheets with replacements. It uses the original storage keys and bundled snapshots. Club profile links stay within the hub. `/domestic` remains available for compatibility.

Senior fixtures, results, standings, opponent form and match summaries use configured feeds with source and freshness labels. ESPN access is controlled by `ESPN_FEED_AUTHORIZED=true`. Schedule refresh checks the previous two months and the next three months for newly announced matches, including play-offs, while retaining published fixtures when a source fails. Discovered past matches are limited to the last 45 days. Match summaries show supplied lineups, events and statistics. Missing data stays labelled unavailable. Retrieved match summaries add verified prior results to Form and H2H. Saved summaries survive reloads and remain labelled saved during outages. Timeline checks have their own freshness labels, and failed event requests retry without erasing earlier events.

The men’s directory contains 42 named players checked against the official squad page on 15 December 2026. There are 40 official portrait links and factual details from 40 individual profiles. Profiles show their source and check date. They are saved reference data and need refreshing as the official directory changes. Senior women’s and academy directories add 30 and 18 named players, with 29 and 18 portraits respectively. Official individual profiles provide further facts where available. Positions are shown only where the source publishes them. Individual career totals are unavailable from the current feeds.

Calendar exports support optional alarms at 15, 30 or 60 minutes, or one day before confirmed kick-off. Set the preference under More → Reminders & notifications. Import the event into a calendar with alerts enabled. Unconfirmed times export an all-day event without an alarm. Exported events do not subscribe to later fixture changes. Match reminders, favourites, saved items and the checklist are stored on-device. If saving the reminder choice fails, the app keeps it for the current page session and shows a storage warning. Push delivery needs configured infrastructure and explicit permission.

Verification uses `npm test` and `node munster-junior/browser-smoke.mjs` with Playwright installed. The browser check covers navigation, saved preferences and storage failures, profile facts, persisted match summaries and previous results, unconfirmed kick-off calendar exports, domestic team sheets, narrow tables and score corrections after reload. CI runs mobile Chromium and WebKit. Use `SMOKE_BROWSER=webkit` to choose WebKit or `SMOKE_CHANNEL=msedge` to use installed Edge locally.

The repository objective is tracked in [issue 2](https://github.com/Dogden7/munster-junior/issues/2). Outstanding verification includes an actual in-play fixture and physical iPhone Safari. Comprehensive provider statistics and career totals, publication permissions and public-launch review are outside the current development-prototype release. No paid services have been added.

## Original domestic documentation

# Munster Junior Rugby

## Install on your phone

This app is now a PWA: it includes a web app manifest, Android and iPhone icons, an install button where the browser supports one, and an offline service worker. Your favourite club and saved results remain available offline after your first successful visit. Offline data is labelled; live updates resume when connected and the app is open.

Phone installation requires serving the complete app from an HTTPS website. The in-chat file preview cannot install the app or provide live data. Sites hosting is currently blocked because its required publishing helpers are absent in this environment.

Once hosted:

- Android: open the HTTPS link in Chrome and tap **Install app**, or use the browser menu to install it.
- iPhone: open the HTTPS link in Safari, tap **Share**, then **Add to Home Screen**.

Keep the Node server running behind the HTTPS website. Static hosting alone will show the saved snapshot but cannot fetch live results. The service worker works on localhost for development, but a phone's localhost refers to the phone itself.

The PWA does not include background checks or push alerts. Installing it does not change that.

Run with Node 24 or later:

```sh
npm start
```

Open http://localhost:3000. Run parser checks with `npm test`.

For the in-chat file preview, open `public/index.html`. It embeds its styles, scripts and a saved data snapshot, so the club filter and all tabs work without the server. It explicitly labels the data as saved when the live API is unavailable. Live updates require the running Node server. Rebuild this preview after changes with `node build-preview.mjs`; edit `page-template.html` for page markup.

Use the league dropdown at the top to choose Junior League Division 1 or South - Junior 2 League. Both competitions use the same results, fixtures, standings, club filtering and team sheet views. Club preferences, saved data and team sheets are stored separately for each league.

Reads the 2026–2027 competitions from SportLoMo. Results, fixtures and league standings come from the source; cup matches are excluded. The server caches successful checks for one minute; the browser checks every five minutes while visible and on return to the tab. A manual Refresh checks immediately subject to the server cache.

Favourite club and detected changes are stored in the browser. The server keeps the last successful data in snapshot.json (Division 1) or snapshot-south-junior-2.json (South Junior 2) and labels it stale if the source cannot be reached. This file is a fallback, not live data. A season rollover requires updating the competition URL in divisions.mjs and season label in data.mjs.

This version does not send background push notifications or run unattended checks. Hosting and a notification service are needed for that functionality. Sites publishing was blocked because its required source and packaging helpers are absent in the workspace.

## Score recovery

The hosted ESPN configuration also checks the public URC match centre for the 2026/27 season and Munster Rugby’s senior men's fixtures and results. The URC rounds query and season ID in `urc-scores.mjs` must be checked at season rollover. Each provider has a separate cache. The score endpoint groups fixtures by competition, Dublin day and home/away pairing. It keeps ESPN summary identifiers separate from the score provider.

A visible app checks roughly every minute during play. The refresh button requests the latest server observation, respecting upstream cache intervals. The client also checks after reconnecting, restoring a page or returning to the app. A saved observation retains its original timestamp and cannot trigger score alerts. The public scoreboard uses a separate `hub:scores:v1:<day>` key with a 24-hour expiry on the existing Redis connection when configured. Without Redis the service keeps the current day's rows in memory. An idle free web service can sleep, so continuous background notifications depend on host availability.

Inspect `/api/live-rugby` to see the ESPN check status, league observation time and current club score check in `checks`. A competition can be unavailable even while another is healthy. The current score source and check time are attached to each row. Check the in-play feed against the official centre on matchday, including a score change and full time.

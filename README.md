# keel

The shared layer under Daniel's no-build apps (Waypage, LifeLog, and the
next ones): the files that were being copied between them by hand, kept
in one place.

Each app pulls keel's files in as **plain committed files**, pinned to a
release. Nothing is a submodule or a package, so the web copy still
serves straight from the repo and the native builds need no extra step.

## What's in it

| File | What it does |
| --- | --- |
| `server.js` | Local static server: this computer only, its own folder only |
| `src/keel/qr.js` | QR encoder for a sync setup link, on `window.Keel.qr` |
| `src/keel/github.js` | The GitHub calls a sync makes, on `window.Keel.github`: read a file (blob past 1 MB, ETag), write with a stale-sha merge hook, many files in one commit, errors with a `kind`. Each app keeps its own merge |
| `src/keel/drive.js` | Google Drive backups, on `window.Keel.drive.create(...)`: sign-in (Android plugin, browser window, computer loopback), the app's folder, resumable uploads, keep the newest three, list, restore, delete. Each app makes the backup itself |
| `src/keel/errlog.js` | The errors this device hit, on `window.Keel.errlog`: loaded first, set up by its own tag (`data-key`, `data-keep`, `data-console`), tokens and address queries cut, repeats counted |
| `src/keel/platform.js` | Where the app runs, on `window.Keel.platform`: phone (`native`, `os`, `plugin()`), desktop (Tauri), browser, the device (`device`, `phone`); `app-build.json`; links to other sites go to the device's browser; `deadline()`. Each app's platform.js keeps the rest |
| `src/keel/motion.js` | Springs sampled into CSS `linear()` and the moves made with them, on `window.Keel.motion.create({touch, desktop, ...})`: screens, sheets, menus, dialogs, lists, press feedback; reduced motion and Animations off handled; sideways moves mirror right to left (`rtl()`, `x(n)`); a menu can open the way Android's do (`dropIn`). Each app passes its own springs |
| `src/keel/i18n.js` | The reader's language, on `window.Keel.i18n.create({key, langs})`: `t("English")` keyed by the English (shown as is until a table has it), plurals, `{name}` filling, `data-t` markup, `lang` and `dir="rtl"` on `<html>`, the device's language or a saved choice, dates, numbers and lists through `Intl`. Each app keeps its tables in `src/lang/<code>.js` |
| `src/keel/releases.js` | The app's own releases, on `window.Keel.releases`: the latest one (update check), the test builds list, opening a test build in the browser, and the channel (`channel()`, `setChannel()`, `check(mine, kind)`: release, or unreleased for the newest build of main). Its home is owner.github.io/repo/, or index.html's `keel-site` and `keel-repo` metas. Each app keeps its screens |
| `src/keel/update.js` | Installing the app's own update, on `window.Keel.update.create({name})`: on Android the APK downloads into the app's cache with its progress (Capacitor Filesystem, or the app's own `fetch`) and opens Android's installer (FileOpener), kept so Install reopens it; old APKs cleared at launch; on the desktop app Tauri's updater (`findDesktop()`, `installDesktop()`, or the app's own `desktop` hook), restarting when done; `offer()` is the whole update bar (Update, %, Install, Try again, × until a newer one) on both, and an app with its own bar uses the parts. iOS gets the release page |
| `src/keel/changelog.js` | The app's CHANGELOG.md read for its What's new and changelog screens, on `window.Keel.changelog`: `parse(md)` into versions of headed lists, `load(url)` (cached, tried again after a failure), `mine(entries, version)` (the `## [Unreleased]` a build of main ships on top, else the version's own), `between(entries, from, to)` for what an update brings. Each app keeps its screens and words |
| `src/keel/syncguard.js` | What a sync checks before it believes this device, on `window.Keel.syncguard` (and in Node): `guardMissing()` stops one where a big share of what was synced is missing here, `guardFormat()` one whose data a newer release wrote. Each app keeps its merge, its words and what it asks |
| `src/keel/place.js` | On `window.Keel.place`: `menu(el, at)` puts a menu by its button or a point, clear of the phone's status and navigation bars (`safeInsets()`); `sideRows(selector)` lets a mouse's wheel and drag move rows that hide their scroll bar |
| `src/keel/phonebackup.js` | On `window.Keel.phoneBackup`: the copy of the app, secrets already out, that Android's Google backup takes when `keel.config.json` has `"phoneBackup"`; found again on a new phone |
| `src/keel/lock.js` | What an app lock's strength rests on, on `window.Keel.lock.create({ read, write })`: the passcode as a slow salted hash (PBKDF2), checked, and the wait after five wrong ones. A record is checked the way it was made. Each app keeps its screen, fingerprint or face, and where the record is stored |
| `src/keel/setuplink.js` | On `window.Keel.setupLink`: the link (or QR code) that connects another device to the same sync. `make()`, `read()`, and `take()`, which gets the token out of the address bar first. Each app asks before it connects |
| `src/keel/share.js` | Things out of the app, on `window.Keel.share`: `send()` is the share sheet, `save()` a file by the phone's share sheet, the desktop app's Save dialog or a browser's download. The phone apps need `@capacitor/share` |
| `src/keel/mcp.js` | An MCP server's protocol half, for Node and Workers: `create({ tools, call, ... })` answers a message, `stdio()` serves it to a local AI app. Never loaded by the page |
| `src/keel/sw-preview.js` | The service worker's half of a test build in the browser (`importScripts`): that commit's files, the Back to the release bar |
| `tools/release.js` | `node tools/release.js x.y.z`: bumps APP_VERSION, `?v=` tags and the sw.js cache, folds `changes/*.md` into CHANGELOG.md. `withPending()` is CHANGELOG.md as a build ships it, with what's merged and not released yet on top as `## [Unreleased]` |
| `tools/note.js` | `node tools/note.js fixed "..."`: adds a line to this branch's `changes/<branch>.md`; with nothing, checks it |
| `tools/cut-release.js` | `node tools/cut-release.js minor`: picks the next version no release or open release PR has, runs release.js with it and moves to `release/<version>` |
| `tools/status.js` | `node tools/status.js [PR, branch or main]`: its checks, runs, test build and release with file sizes, in one read-only go. No `gh` |
| `tools/github.js` | The GitHub reads behind those two: a token is optional for a public repo |
| `tools/match-release.js` | Gives a branch's test build the latest release's version on the runner, so Android takes it over the released app |
| `tools/rebuild-test-builds.js` | After a minor or major release, starts every open pull request's Android test build again (which workflows, from the app's test-builds.yml) |
| `tools/unreleased.js` | The unreleased channel: `note` in a build of main writes what it is beside the APK or installer (the artifact `unreleased-<kind>`); `fetch <dir>` in the Pages deploy puts the newest of each, with `build.json`, under the site's `unreleased/`. Not on the Releases page; hidden, not private |
| `tools/app-config.js` | What the build tools ask about the app: `keel.config.json` with its defaults (file name, key alias, what the `test` label builds, the test build's notes), and `tools/app-build.js`, the app's own code for what a value can't say |
| `tools/build-www.js` | Copies sw.js's ASSETS into `www/` (phones) or `www-desktop/` (`--desktop`), with `app-build.json`; `page()` in the app's app-build.js has the last word on index.html |
| `tools/android-manifest.js` | The generated Android project: no cloud backup and the updater's permission for every app, then the app's own entries |
| `tools/ios-project.js` | The generated iOS project: the version, and the app's own Info.plist keys, oldest iOS and file changes |
| `tools/desktop-files.js` | The desktop app's files under fixed names, and the updater's latest.json |
| `tools/sign-apk.sh` | Signs the APK with the release key (checked for the right alias) or a throwaway one; one APK per CPU type if the app asks |
| `tools/sign-ipa.sh` | Signs the iOS app ad hoc, each extension with its own entitlements (`"iosEntitlements"`), checking the App Group survived |
| `tools/test-labels.js` | Which platforms a pull request's labels ask a test build of: the shared workflows' gate, and what test-builds.yml starts |
| `tools/test-build.sh` | A labelled pull request's build on its `test-<branch>` pre-release |
| `tools/android-version.js` | Stamps APP_VERSION into the Android project's versionCode |
| `tools/keel-sync.js` | Pulls a keel release into an app and checks it |
| `tools/keel-checks.js` | Checks for an app's tests: WCAG contrast between theme tokens read from its CSS, its Content-Security-Policy and the code under it, each language's table against the words the code uses (missing, stale, broken `{name}`) and UI text set from an English literal, RULES.md's motion rules in its CSS (curves are tokens, nothing animates font-size, padding or margin), long fixed waits in its tests, dead code (CSS classes and functions nothing uses, a function defined in two files), left and right in CSS that don't turn round in Hebrew, and rules that bring the system's scroll bar back |
| `RULES.md` | The rules that stop bugs and drift: every language and screen, motion, components, looks that read as machine-made, nothing left behind, words, saving, state, timers, tests. The app's own DESIGN.md and CONTRIBUTING.md name its classes and helpers |
| `test/keel.test.js` | Fails an app's tests if a keel file was edited there |
| `test/run-all.js` | Runs every `test/*.test.js`, each in its own process; `TEST_SHARD=i/n` runs one slice |
| `.claude/skills/github-pages` | The GitHub Pages skill |

`keel.files.json` is that list, with keel's version.

## Using it in an app

1. Add `keel.config.json` at the app's root:

   ```json
   { "name": "LifeLog" }
   ```

2. Copy `tools/keel-sync.js` in once, then run
   `node tools/keel-sync.js v0.1.0`. It writes the files and
   `keel.lock.json` (the release and a hash per file).
3. Commit. From then on `test/keel.test.js` runs with the app's tests.

To update: `node tools/keel-sync.js v0.2.0`, look at the diff, commit.

keel expects `APP_VERSION` in `src/app.js`, and `const ASSETS = [...]` and
`const CACHE = "<app>-v<n>"` in `sw.js`.

`keel.config.json` takes a few more values for the native builds, all with
defaults (`tools/app-config.js` lists them): Waypage's key is under another
alias, for one. What takes code (manifest entries, Info.plist keys, a change
to the bundled page) goes in the app's own `tools/app-build.js`, which keel
never writes.

### The build workflows

Optional: `"use": ["workflows"]` in `keel.config.json` brings the files of
`workflows/` into the app's `.github/workflows/`. The app keeps a small
workflow per platform that says when it runs and what it may do, and calls
keel's:

```yaml
name: Android app
on:
  push:
    branches: ["**"]
    paths-ignore: ["**.md", "test/**"]
  workflow_dispatch:
permissions:
  contents: write
  pull-requests: read
  actions: write
jobs:
  android:
    uses: ./.github/workflows/keel-android.yml
    secrets: inherit
```

It must be `android.yml`, `ios.yml`, `desktop.yml` and `pages.yml`, since
labels start them by name, and the app needs its own `tests.yml` with
`workflow_call`. No `concurrency` in the caller: keel's has it. They are the
app's own files, not `uses: danielnoam/keel/...`: the secrets stay in its
repo, a build never depends on another one, and `test/keel.test.js` checks
them like the rest.

An app's own build steps are commands in `keel.config.json`'s `"steps"`
(LifeLog's widget tests, Waypage's speech engine), and its iOS extensions'
entitlements are `"iosEntitlements"`; `tools/app-config.js` says when each
runs. `with: { test-builds-wait: false }` in `android.yml` or `ios.yml`
starts a test build without waiting for the tests.

## Starting a new app

```sh
node tools/keel-new.js "Trail Notes" ../trail-notes [--owner danielnoam]
```

writes `template/` into the folder with the app's name in it (title,
`trail-notes` for caches and keys, `TrailNotes` for its global and its
release assets, `io.github.<owner>.trailnotes` for the phone and desktop
app id), then brings in keel's shared files as a sync would, lock and all.
What comes out is an app on the web, Android and iOS (Capacitor), and
Windows and Linux (Tauri), shaped like LifeLog:

- `index.html` with a strict Content-Security-Policy, `manifest.json`, `icon.svg`
- `sw.js`: offline for the web copy, and test builds through `sw-preview.js`
- `src/app.js` (APP_VERSION, the theme, the update check, motion) and `src/styles.css` (tokens per theme)
- tests: the CSP and contrast checks, index.html against sw.js's ASSETS and the
  version places, keel's files unedited
- CLAUDE.md, CONTRIBUTING.md, ARCHITECTURE.md, README.md (with the
  one-time setup: Pages source, the Android key, the desktop updater key,
  the test labels), CHANGELOG.md, DROPPED.md, `changes/`
- the native side: `package.json` and its lock (Capacitor 8, Tauri 2),
  `capacitor.config.json`, `src-tauri/` (one window, single instance,
  updater), `assets/logo.svg`, and `tools/app-build.js` for what the app
  adds to the builds (the tools that run them are keel's, above)
- the workflows: Tests, Pages after the tests (with the unreleased
  channel's files), Android (the release, and every merge's unreleased build),
  Desktop (Windows, Linux by hand), iOS (by hand), and test builds by
  pull request label

`template/` and `tools/keel-new.js` stay in keel: they are never synced
into an app, and an app made from them is its own from then on.
`test/template.test.js` makes an app and runs its tests, its build tools
and its first release; `.github/workflows/template-native.yml` builds that
app's APK, Windows and Linux app and iOS app for real on any pull request
that touches the template.

## Moving an app to a custom domain or an organization

GitHub redirects a moved repo, its API and its release downloads, but
not its Pages address: `owner.github.io/repo/` stops answering. An
installed copy keeps the address it was built with, so the new one has
to ship first:

1. In index.html, add `<meta name="keel-site" content="https://<new address>/">`
   and `<meta name="keel-repo" content="<owner>/<repo>">`, and the site's
   origin to `connect-src` (`csp.check` fails until it's there).
2. Point anything else that names the old address (share links, sign-in
   origins) at the new one, release, and give the release time to reach
   people.
3. Then set the custom domain or move the repo.

## Changing a shared file

Never in the app: its tests fail. Change it here, add a line to
CHANGELOG.md, bump `version` in keel.files.json and merge: the merge
tags `v<version>` (tag.yml). Then sync each app in its own PR.

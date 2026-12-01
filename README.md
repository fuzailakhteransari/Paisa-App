<div align="center">
  <img src="docs/images/paisa-mark.svg" width="80" height="80" alt="Paisa logo">
  <h1>Paisa</h1>
  <p><strong>Your money, made clear.</strong></p>
  <p>A local-first Android expense tracker for everyday spending, budgets and bills.</p>
  <p>
    <strong><a href="../../releases/latest">Download the Android APK</a></strong>
    · <a href="docs/USER_GUIDE.md">User guide</a>
    · <a href="#build-from-source">Build from source</a>
  </p>
  <p><sub>Android 8+ · On-device processing · Optional Google sync</sub></p>
</div>

<p align="center">
  <img src="docs/images/app-preview.png" width="840" alt="Three Paisa screens showing monthly spending, searchable activity with report export, and budget progress">
  <br>
  <sub>Actual app screens with fictional transactions.</sub>
</p>

## What you can do

| Feature | How it helps |
| --- | --- |
| **Capture and review payments** | Capture supported bank SMS and selected bank, payment app or Gmail notifications. Add a category and a note, remember a merchant or review a possible duplicate. |
| **See where your money went** | Check spending by day, week, month or custom date range. Search notes and tags to see matching totals, and set monthly limits for overall spending, a category, or a note or tag. |
| **Track accounts, loans and bills** | View bank, card and cash history. Link loan repayments and transfers, and set reminders for bills and subscriptions. |
| **Export and recover your records** | Export filtered activity to Excel, PDF or CSV, correct entries in bulk, and save full password-encrypted backups on Android. |

## Local by default

Start with manual entries and enable SMS or notification access whenever you need it. Supported alerts are parsed on the phone. Gmail capture uses visible notifications or email text you choose to share. [Privacy and permissions](docs/PRIVACY.md)

With a configured Paisa cloud service, sign in with Google to use the same records on Android and in your browser. The first connection merges eligible records and flags uncertain matches for review. Offline edits sync when you reconnect. [Cloud sync and deployment](docs/CLOUD_SYNC.md)

## Get started

1. Open the [latest release](../../releases/latest) and download the APK for Android 8 or later.
2. Install it and add your first entry. To enable automatic capture, open **App settings → Tracking & reminders** and choose which permissions to grant.
3. Find totals in **Home**, search and export from **Activity**, and set limits in **Budget**.

The public APK is development-signed and works in local mode out of the box. An in-place update requires a matching signing certificate. [Install and update guide](docs/USER_GUIDE.md#install-or-update)

## Build from source

**Android** requires JDK 17 and Android SDK 35.

```sh
./gradlew --no-daemon :app:assembleDebug :app:lintDebug
```

On Windows, use `gradlew.bat`. Find the APK at `app/build/outputs/apk/debug/app-debug.apk`.

**Web and desktop checks** require Node.js 22 or later.

```sh
npm ci
npm run build:web
npx playwright install chromium
npm test
```

The web build is written to `web/dist`. Host it on HTTPS or localhost. The independent sync backend and storage setup are included in the [deployment guide](docs/CLOUD_SYNC.md#deploy-your-own-sync-service).

## Project resources

[Changelog](CHANGELOG.md) · [Architecture](docs/ARCHITECTURE.md) · [Testing](docs/TESTING.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

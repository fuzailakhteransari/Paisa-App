# Paisa App

Paisa is a local-first Android expense tracker with a web companion and optional Google sync. It records supported bank alerts on your phone and lets you review payments before categorizing or linking them.

- Track recorded spending, income, budgets, loans, bills and subscription renewals.
- Search notes, filter by account and compare custom date ranges.
- Link debit card alerts to their bank account and review duplicate payments.
- Export Excel, PDF and CSV reports or create a password-encrypted backup.
- Use a configured cloud service for optional Android and browser sync.

The standard Android build works offline and lets you choose SMS and notification permissions. Android 8 or later is required. Download the development APK from **Releases**, or build it from this repository.

## Build from source

Use JDK 17 and Android SDK 35. Set `JAVA_HOME` and `ANDROID_HOME` as needed, then run these commands at the repository root.

```sh
./gradlew --no-daemon :app:assembleDebug :app:lintDebug
```

On Windows, use `gradlew.bat`. The APK is written to `app/build/outputs/apk/debug/app-debug.apk`.

The web frontend builds with Node.js 22 or later.

```sh
npm ci
npm run build:web
```

The result is in `web/dist`. Serve the directory over HTTPS or localhost for browser storage and offline support. See [cloud setup](docs/CLOUD_SYNC.md) for deploying sync, including an independent storage Worker and its schema.

## Check a change

```sh
npx playwright install chromium
npm test
```

The regression suite covers parsing, accounting, encrypted backups, sync, reports and browser flows. Public tests use synthetic data. GitHub Actions runs Android and browser checks from this repository.

[User guide](docs/USER_GUIDE.md) · [Architecture](docs/ARCHITECTURE.md) · [Privacy](docs/PRIVACY.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

# Account profile and synchronization

The header avatar opens Paisa's account panel. App settings and the existing Account & sync screen remain available. Local use never requires Google sign-in.

Verified Google ID-token claims supply the display name, email and photo URL. The server stores the name and trusted picture URL in `paisa_profiles`, keyed by Google subject; sessions and paired phones read the same profile. Older sessions have no saved name/photo: **Refresh Google profile** confirms Google once without disabling a same-account sync setup. On Android this opens the companion in the browser; confirm the same Google account, then return to Paisa.

`GET /api/paisa?action=avatar` authenticates the session and, for browsers, verifies the expected owner. It retrieves only HTTPS Googleusercontent photos with redirects disabled, a timeout, a 512 KiB cap and PNG/JPEG/WebP signature validation. A failed image fetch leaves initials visible and does not change financial sync state. The WebView never receives a remote photo URL to load.

Web photos are cached in IndexedDB under the Google subject and verified picture URL. Android stores the current photo in an AES-GCM CloudVault file separate from the financial database. Both preserve a cached photo offline, discard mismatched identity results and refresh periodically. Photos and tokens are excluded from financial snapshots and exports.

The panel derives status from the existing engine: conflicts/account mismatch, active work, offline status, errors, setup/paused state, pending changes and acknowledged successful sync. Last-sync time is shown only for the authenticated workspace owner. Sync now invokes the actual engine. A new verified Google login automatically starts safe union synchronization. Existing connected sessions that never enabled sync show an explicit Enable automatic sync action. Individual alternatives remain reviewable while unrelated records continue to sync. Account switching opens an explicitly selected separate workspace and protects the current records first.

Sign-out preserves local records and workspace ownership. Android removes the encrypted session and avatar. Web persists a signed-out marker so an offline logout cannot silently reconnect via an old HttpOnly cookie after a restart; only a new verified Google login clears it.

## Storage deployment

Deploy the additive `paisa_profiles` table before the API update. The private Sites storage worker uses its generated Drizzle migration; `cloud/migrations/0001_profiles.sql` describes the equivalent additive change for another D1 host. Existing revisions, sessions and financial tables are retained. Public assets contain no storage credentials.

## Verification

`npm run test:account` covers fresh/cancelled/failed/verified login, trusted photo retrieval, paired identity, all status labels, real manual/automatic sync, offline cached restart, failure/retry, sign-out, offline sign-out, account switching, Settings access and financial-form isolation. Google is stubbed with synthetic identities; storage, API, local persistence and sync run normally on localhost. Existing real-data sync, SMS/accounting, reports and Android build/lint checks run separately. Interactive Google consent and the physical-phone UI need device verification; browser mocks do not claim to replace those checks.

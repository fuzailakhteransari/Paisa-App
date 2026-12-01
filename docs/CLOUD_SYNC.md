# Optional Google sync

Local mode remains fully functional without login. A new verified Google login starts automatic synchronization. Android requires system-browser phone approval; selecting a Google preference alone is not authentication. An older connected session that never enabled sync needs one **Enable automatic sync** action.

## Everyday flow

Tap the profile avatar → Continue with Google. On Android, match the connection code in the system browser, sign in and approve the phone. Return to Paisa. On a computer, open the configured Paisa web address and use the same Google account.

The first connection combines local and cloud records. It protects local/cloud recovery points first, consolidates proven compatible captures, and displays a completion summary. There is no routine first-backup-versus-restore choice. Exact capture identity or a specific bank reference also requires compatible amount, direction and account. Merchant, amount or date alone does not prove duplication.

Independent changes synchronize. Conflicting values, uncertain matches and account-name matches become individual **Needs a look** items; unrelated valid records continue syncing. Two separately recorded similar payments remain counted until confirmed as one. Changes that violate financial validation remain stored in a hold outside active totals until corrected or rejected. Consolidation preserves notes, source evidence and links, with guarded undo while its records remain unchanged.

**Sync now** invokes real synchronization. Checks run after edits and about every 30 seconds while open. Android background scheduling depends on network/battery policy. Offline edits remain local and retry after reconnecting.

## Ownership and capture routing

- Google subject owns the workspace. First upload persists a claim before transport so lost acknowledgement cannot leave those records available to another account.
- Same-account login resumes its workspace. A different account pauses until the user opens its separate workspace. Old databases, pending operations and unsynced changes remain preserved.
- Android uses separate SQLite/vault files per workspace. Original `paisa.db` remains the first local/claimed workspace. Background capture stays assigned to its previous workspace until explicitly enabled for the new one. Notifications for an inactive capture workspace are suppressed.
- Web keeps owner-scoped IndexedDB workspaces, baselines, journals, recoveries and photo caches. Web Locks permits one writable tab. Account switching does not copy financial data to another owner.
- Sign-out removes the session and active photo without deleting financial records. Browser offline sign-out persists a marker; a surviving cookie cannot silently reconnect after restart.

## Merge and interrupted operations

The version-3 financial snapshot and existing three-way merge remain. Shared `sync.format:2` metadata adds aliases, individual reviews, decisions, explicit deletion approvals and device provenance. Missing rows preserve their baseline instead of implying deletion; deletion uses `deleted:true` tombstones.

Uploads are chunked, hash-verified and sealed, then committed with revision compare-and-swap. Clients journal candidates and random operation IDs before uploading. Lost commit responses recover by operation lookup. Intervening edits/captures are rebased before advancing the baseline. Android uses guarded SQLite transactions; web updates workspace/baseline/journal together in IndexedDB. Concurrent revision races receive bounded retries.

Unchanged revisions/local state skip full downloads. Large browser merges use the same engine in a worker. The 16 MiB decoded snapshot limit remains; oversized ledgers show a local-preserving error and can use encrypted file backup.

## Recovery and deliberate destructive actions

- Local snapshots are authenticated and owner-scoped: five rolling points plus pinned points for 30 days. Workspace databases do not rotate out with recovery history.
- Cloud history keeps five recent revisions, daily checkpoints for seven days, weekly checkpoints for four weeks and protected points for 30 days. Pruning runs during subsequent activity.
- **Recover missing records** preserves newer work. Deleted rows need individual confirmation, preventing silent resurrection. Recently deleted entries can be restored individually.
- **Full rollback** is an advanced confirmed action. It protects local/current cloud copies before publishing history. Removed newer records receive tombstones and a deletion manifest. History predating active consolidation requires missing-record recovery or undoing consolidation first.
- **Delete cloud copies** separately removes history/sessions and rotates the generation. Local databases remain. Recreating cloud data after a deliberate reset needs **Back up again** confirmation.
- File recovery pauses cloud access first. New encrypted exports use PAISA4; this release also imports PAISA3 files. Older apps cannot safely read PAISA4 exports.

## Authentication and deployment boundaries


`api/paisa.mjs` delegates to `cloud/paisa-api.mjs`. Google verification checks audience, issuer, expiration, verified email and nonce. Browser sessions use Secure/HttpOnly/SameSite=Lax cookies, CSRF protection and expected Google subject. Android pairing uses a random S256 verifier, ten-minute link, six-digit code and explicit phone approval. The custom URI conveys no credentials.

The storage service accepts authenticated server-to-server requests. Ledger authorization derives from session ownership. Paisa stores financial snapshots in its own database and uses Google for identity. Financial snapshots are not end-to-end encrypted.

Android tokens/baselines/journals use Keystore AES-GCM files. The WebView never navigates to OAuth/cloud endpoints; native HTTPS handles transport. Browser tokens remain HttpOnly. Tokens and photos are excluded from exports.

Raw SMS/email, OTPs and device permissions are excluded from shared snapshots. Recorded financial descriptions, notes, account labels, amounts, links, capture fingerprints, budgets, rules and schedules do sync. Gmail capture remains selected notification/shared-text processing, without mailbox OAuth.

## Deploy your own sync service

1. Create a Cloudflare D1 database with `npx wrangler d1 create paisa-storage`. Copy `worker.wrangler.toml.example` to `worker.wrangler.toml` and add your database ID in that private file.
2. For a new database, apply the schema with `npx wrangler d1 execute paisa-storage --remote --file cloud/schema.sql --config worker.wrangler.toml`. For an existing database, apply only its missing migrations.
3. Generate a random storage bearer token of at least 32 characters. Set it with `npx wrangler secret put PAISA_STORAGE_TOKEN --config worker.wrangler.toml`, then run `npx wrangler deploy --config worker.wrangler.toml`. Use the resulting HTTPS origin for `PAISA_STORAGE_URL`.
4. Deploy the web app and API with the included Vercel configuration. Create a Google Web application OAuth client and register your canonical HTTPS site as an Authorized JavaScript origin. This sign-in flow uses the client ID.
5. Configure the variables below on the web host and redeploy. To use the same service on Android, build with `./gradlew :app:assembleDebug -PpaisaSyncOrigin=https://paisa.example` and replace the example with your HTTPS origin. The default APK supports local mode.

| Variable | Purpose |
|---|---|
| `PAISA_ORIGIN` | Canonical HTTPS web origin without a trailing slash |
| `PAISA_GOOGLE_CLIENT_ID` | Google Web application client ID |
| `PAISA_SESSION_SECRET` | Independent random session secret of at least 32 characters |
| `PAISA_STORAGE_URL` | Trusted HTTPS storage origin |
| `PAISA_STORAGE_TOKEN` | Same server-only bearer token configured on the storage service |

Keep environment values in the host's secret settings. Run `npm run build:web` to prepare static assets. The service worker excludes API responses. See [Testing](TESTING.md) for coverage and the device checklist.

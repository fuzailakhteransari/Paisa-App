# Architecture

Paisa is a single-module Android app: native Java handles permissions, capture, persistence and file operations; a local WebView renders the interface. Capture and accounting run locally. Optional Google identity and the Paisa cloud service synchronize financial snapshots; the web companion uses the same accounting and merge rules. Android test dependencies are not packaged as runtime SDKs.

```mermaid
flowchart TD
    SMS[Bank SMS] --> Capture
    Alerts[Selected Gmail and bank alerts] --> Capture
    Email[Shared or imported email text] --> Capture
    Capture[Local parsing and duplicate matching] --> Store[SQLite ledger]
    UI[Local English WebView UI] <--> Bridge[NativeBridge validation]
    Bridge <--> Store
    Store --> Reminders[Bill, renewal and budget checks]
    Store <--> Backup[Encrypted file export and restore]
```

## Source map

| Area | Files | Responsibility |
|---|---|---|
| UI | `index.html`, `style.css`, `app-v3.js` | Four main destinations, optional Settings tools, forms and accessibility |
| Browser accounting | `finance.js` | Preview accounting, dates, budgets and repayment allocation |
| Native bridge | `NativeBridge.java`, `MainActivity.java` | Validated mutations, permission disclosures and document picker |
| Ledger | `Ledger.java`, `Store.java` | Domain rules, SQLite migration, atomic changes and Undo |
| Capture | `Capture.java`, `SmsParser.java`, `CaptureMatcher.java` | Conservative parsing, identity matching, deduplication and category rules |
| Inputs | `SmsReceiver.java`, `CaptureService.java`, `EmailText.java`, `NoticeParser.java` | SMS, selected notification apps and common email/bill formats |
| Recovery | `BackupCipher.java`, `MutationGuard.java` | Authenticated encrypted backups and conflict-aware Undo |
| Alerts | `Reminders.java` | Inexact daily bill, subscription and budget checks |

## Accounting invariants

- Store money as integer paise. Never calculate stored amounts with floating-point currency arithmetic.
- Purchases minus refunds form net expenses. Loans, repayments and own transfers are excluded from ordinary income/expense totals.
- A card purchase is an expense. Paying its statement changes cash flow and card liability without adding another expense.
- ATM withdrawals transfer money from a bank account to Cash. Later cash spending is recorded separately.
- A linked repayment reuses the original captured payment. Partial repayments cannot exceed the corresponding loan balance.
- Subscription schedules predict dates; they do not invent completed payments.
- Possible duplicates remain visible for review and outside totals. Strong compatible reference matches can merge source evidence.

## Persistence and recovery

SQLite database version 2 upgrades previous records without dropping entries or bills. App version 1.0.0 retains the schema and application ID. Account workspaces use separate SQLite files; the original local database is retained when first claimed. Existing user notes, titles and categories are not translated or rewritten.

Mutations validate the prospective ledger before committing. Undo retains up to 20 actions, preserves later capture-source evidence and rejects conflicting later edits. Backups include the dataset and capture fingerprints; Undo history is excluded.

Backups use AES-256-GCM, PBKDF2-HMAC-SHA256 with 600,000 iterations, a random salt and nonce, and size limits. File recovery authenticates and validates the file, preserves a protected local copy and adds recoverable records without removing newer records. Deliberately deleted records require individual review. New exports use the PAISA4 authenticated header; this app also reads existing PAISA3 files. Older apps cannot safely read PAISA4 exports. A guarded snapshot retries if new captures arrive during preparation.

## Platform boundaries

Gmail support reads visible selected-app notification text or explicitly shared/imported content. There is no mailbox OAuth or full inbox synchronization. Parsers support common English INR formats and require real-device checks for bank-specific variations.

The WebView loads bundled assets with a restrictive CSP, network loads blocked and file/content access disabled. JavaScript is enabled for the bundled UI. The APK grants INTERNET for native HTTPS sync. The bundled WebView remains blocked from direct network loads; Google authentication opens the system browser. Background scheduling and permission behaviour still depend on Android and the device vendor.

## Note search and report periods

`finance.js` derives tags from original note text and matches normalized search tokens across notes, names, descriptions, categories and accounts. Optional hashtags require no separate database field. Fuel/Petrol aliases are handled locally. Full notes remain the backup/export source of truth; tags are recalculated after loading or restoring older records.

Search summaries aggregate matched active transactions, separating net expenses, loans, repayments, income and own transfers. Possible duplicates are excluded from counted totals. These are transaction-period summaries rather than a second loan balance calculation.

The custom reporting range is view state shared by Home and Activity/account-history reports. It uses local calendar midnights, an inclusive selected end date and an exclusive next-day boundary, rather than fixed 24-hour offsets. Monthly budgets and reminder due dates retain their existing domain rules.

## Conservative SMS rescans

`PreviousSmsParser` is frozen fingerprint compatibility code for 0.4. New classification uses `SmsParser` only. Inbox import uses the sender timestamp when available and also supplies the exact receipt timestamp for old-fingerprint lookup. No fuzzy time-window matching is used to identify an old import. `CapturePolicy` repairs the sender timestamp as well as accounting fields only on untouched pending SMS and flags unsupported old captures instead of deleting them. Source-only metadata enrichment remains compatible with Undo through `MutationGuard`.

`TransferLink` suggests unique opposite bank legs with exact references and amounts, then requires the user to confirm ownership. A single atomic, reversible commit retains the debit as a transfer and archives the matching credit source. `creditDate` preserves the destination leg's snapshot timing. Reference matching recognizes either leg of a confirmed transfer on later captures.

Real-data runners live in `tests/` and `scripts/`; private corpus files and generated financial states live outside the checkout. See `AGENTS.md` and `docs/TESTING.md`.

## Optional account synchronization

See [CLOUD_SYNC.md](CLOUD_SYNC.md) for the protocol-2 rollout and recovery rules. `SyncCore` provides snapshot/three-way merge in Java and JavaScript; `SafeSync` adds identity proofs, explicit deletion, per-item alternatives and financial validation. `CloudSync`/`sync-operations.js` persist upload intentions before transport, recover committed operation IDs and rebase intervening edits before acknowledging a baseline. Large browser merges run in a worker. `CloudRecovery` keeps authenticated, owner-scoped recovery copies.

A missing row is not a deletion. Entries with a financial integrity hold remain stored and visible for review but are excluded from balances, budgets and exports. Two separately recorded, merely similar payments remain counted until confirmed as the same payment. Exact SMS/reference proofs also require compatible amount, direction and account.

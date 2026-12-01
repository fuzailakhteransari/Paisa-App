# Activity reports

Open **Activity**, choose **Today**, **Week**, **Month**, **Range** or **All**, and optionally search notes/tags or filter an account. Select **Export**, review the displayed period and filters, then choose **Excel (.xlsx)** or **PDF (.pdf)**.

**Month** follows the configured salary/month start day. **Range** includes both selected dates. Reports use the device/browser timezone shown in the file. They include every matching entry, not just the rows visible on screen or selected for bulk editing.

Excel contains a Summary sheet with totals and category breakdowns, followed by a sortable Transactions sheet with dates, types, descriptions, categories, accounts, people, notes, derived note tags, numeric INR amounts and review status. Text beginning with `=` stays text, not a spreadsheet formula.

PDF contains the same summary, category totals and detailed payments, with repeated table headings and page numbers. English and Devanagari fonts are bundled for offline use.

Report totals use the existing app accounting rules: refunds reduce net spending; loans, repayments, own transfers and card bill payments are shown separately. Unconfirmed captures and possible duplicates remain visible with an exclusion status and do not affect totals. A category-pending payment can still count if its capture is confirmed.

On Android choose the destination in the system file picker. On web the browser downloads the file. Generation is local and works without Google login. Reports are readable financial documents, not full encrypted app backups. Raw inbox messages and sync credentials are never included.

## Development

Exact dependency versions are recorded in `package-lock.json`. Run `npm ci --ignore-scripts`, then `npm run vendor:reports` to regenerate the committed offline bundles. Noto source revisions and font checksums are in `scripts/report-fonts/source.json`; licenses are included with the vendored assets.

Run `npm run test:reports`. Where the approved corpus exists in the sibling private folder, this also generates and validates actual-data reports there. Require it with `node scripts/test-reports-ui.cjs --required-private`. No actual records or exported personal reports belong in Git, release archives or CI artifacts.

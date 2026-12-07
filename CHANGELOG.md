# Changelog

## 1.2.5

- Sort the filtered entries on Home and Activity by time or amount. Newest first remains the default.

## 1.2.4

- Send an Android review prompt for each new live payment capture, including repeat merchants and incoming payments.
- Offer saved merchant categories as suggestions and show frequently used notes and tags in the payment form.
- Keep newly captured expenses and income uncategorized until the user chooses a category.

## 1.2.3

- Show a compact Home reminder beneath Net Spending until Android payment capture is active.
- Refresh setup sheets and add illustrated Android permission help with App Info and retry actions.
- Let users defer tracking setup and return later for their first two-month SMS scan.

## 1.2.2

- Offer returning Android users Google restore before the first bank SMS scan.
- Keep the saved transaction when the original SMS proves an import is a replay, even after account linking or reclassification.
- Preview and repair proven SMS duplicates from Needs a look.

## 1.2.1

- Automatically import two months of supported bank SMS after inbox access is granted in Android onboarding.
- Show scan status during setup and make interrupted imports safe to resume or retry.

## 1.2.0

- Recognize more Indian bank, card and payment service SMS senders and common INR transaction formats.
- Read more bank email layouts, including alerts with labeled amount and direction fields.
- Preserve duplicate detection when an updated parser extracts a new reference from previously captured SMS.

## 1.1.1

- Guide fresh Android installs through optional SMS capture, Gmail payment alerts, and Paisa notification access.

## 1.1.0

- Add a dedicated Budget tab with overall, category, and note or tag limits.
- Show low balances at 10% remaining, warn on Android, and show the amount over budget.

## 1.0.3

- Show captured entries awaiting review for the selected period.
- Show recorded transaction dates and times and allow time corrections in the entry form.

## 1.0.2

- Make the Android and web build configurable for independent deployments.
- Include a protected storage Worker and D1 schema for optional cloud sync.
- Document release builds, safety boundaries and public contribution checks.

## 1.0.1

- Link debit card alerts and duplicate bank rows to their confirmed funding account.
- Group ambiguous bank rows for review and recheck older card receipts against matching Android inbox messages.

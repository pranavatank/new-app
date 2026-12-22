# Rojnishi app guide

Rojnishi is a household cash book in Gujarati and English. The app keeps the wallet and home locker separate and works offline. The floating dock has icons for Today, Month, Tasks, and Tools. The central **+** opens a new expense. The cloud icon in the main screen headers opens Sync status.

## Wallet and home locker

1. Open **Settings → Cash book** to set cash that was already in the locker before the first entry. Enter 0 if the locker started empty.
2. **લોકરમાં રોકડ મૂકો** records new cash received from an ATM or another person. The money goes into the locker.
3. **અંદરથી રોકડ લો** moves cash from the locker to the wallet. The maximum withdrawal also accounts for later withdrawals already recorded.
4. Choose wallet, locker, or online for a quick expense. Direct locker purchases work for milk bills and other larger amounts. Online payments stay as notes and leave both cash balances unchanged.
5. Open **More** on Today and choose **Forgotten expense** when you can’t account for missing wallet cash. Enter what you counted, review the suggested difference, and save to record it as a wallet expense.

For example, putting ₹8,000 in the locker and taking ₹2,000 leaves ₹6,000 in the locker and ₹2,000 in the wallet. A ₹200 wallet expense leaves ₹1,800 in the wallet. A ₹1,200 bill paid directly from the locker leaves ₹4,800 there. Older cash adjustments remain readable in the ledger.

## Daily and monthly use

- **Today** shows the wallet and locker balances and the selected day’s cash spending. Tap the date for the calendar or use the arrows. Expand the balance breakdown below the card. Row actions support editing and deleting individual entries. Undo is available after deletion.
- Tap **+** in the floating dock from any tab to add an expense for the selected day. Enter the amount, then choose the category and payment source. You can add item amounts, a note, or a saved place. An expense with a place marks that place as visited on the expense date. Previously used places are suggested for the selected category.
- **Tools → Original expense grid** keeps the date and day total in view while the category cards scroll. The **−₹10** and **+₹10** buttons edit the same Quick wallet amount shown inside the category. Item amounts and separately entered expenses count towards the category total.
- **Month** keeps Summary and Analytics under one month picker. Summary shows wallet and locker balances, cash movements, and daily entries. Analytics shows spending comparisons, weekly totals, category shares, and the highest-spending days. The current month compares the same elapsed dates last month. Tap a day in either view to open it in Today.
- Expand the daily overview to find other daily shortcuts. **Settings → Appearance** switches between light, dark, and the phone’s theme.

## Device unlock and sync

- After signing in online, turn on **Settings → Unlock on this device** to use your PIN locally on later launches. Enabling fingerprint or face recognition also shows the phone’s biometric prompt on launch. Switching off device unlock requires online sign-in on the next launch.
- **Settings → Data sync → Automatic sync** offers After each change, Every 5, 15 or 30 minutes, and Manual only. Ledger and task sync runs while the app is open. The cloud button runs an immediate sync. Private SMS uses its own opt-in and follows the chosen frequency while the SMS screen is open.
- Separate expenses created offline can upload together. If two devices change the same expense before either syncs, use the conflict screen to review the two versions. For tasks, a conflicting sync keeps the server’s version and shows a notice.

## Tools

| Tool | What it does |
| --- | --- |
| Tasks | Create and complete dated tasks. Pending tasks carry forward on Today. |
| Places | Save and favorite places and mark them visited on a selected date. |
| Purchases | Keep a separate record with category, date, optional price, shop, details, and photo. It sits outside the wallet and locker ledger. |
| Expense items | Set up reusable items and icons within each category. |
| Recurring expenses | Set a schedule, select a payment source, and review posting history. |
| Vehicle | Log fuel and odometer readings. Settings can show mileage and fuel on Today. |
| Notes | Save and find daily notes. An expense can also carry its own optional note. |
| Search | Find entries and jump to the day they were recorded. |
| Settings | Choose system, light, or dark appearance, change language and text size, set starting locker cash, and manage backups. |

## Appearance and backups

- Choose light, dark, or system appearance in **Settings → Appearance**.
- Choose **Family** or **Personal** in **Settings → Account and ledger**. Both ledgers work offline and sync separately. The title on Today shows the active ledger.
- Export JSON for a complete copy of the selected ledger with local images, Excel for a spreadsheet or supported merge, and PDF for monthly reports. A JSON restore and a ledger-tagged Excel import require the corresponding ledger. Open Family to import backups made before the ledger switch was added. Import saves a local recovery copy before changing the book.
- Android accounts use a mobile number and an 8–12 digit PIN. Choose **Create account** on first use. Sign in with the same number and PIN on another phone. Manage supported fingerprint or face unlock in **Settings → Account and ledger → Biometric Lock** on each phone.
- Open **Settings → Family sharing** to create a family or enter an invite from the family owner. Your mom creates her own account, joins your family, and can assign a task to herself or any other member. Use **Settings → Account and ledger** to switch between Family and Personal.
- The **Sync** button at the bottom sends ledger changes immediately when pressed. Expenses, cash movements, categories and items, notes, places and visits, recurring rules, fuel, purchase details, and tasks also queue automatically. Use the button to review conflicting edits. Photos stay on the device. Use local JSON export for a backup with photos.
- The ledger supports historical records and backdated balance corrections. Multi-item expense posting and related balance updates use one database transaction.

## Development reference

- Shared colors and layout are in `src/constants/theme.js`. Reusable controls live under `src/components/common`, and Gujarati and English text live in `src/locales`.
- `src/db/ledger.js` handles cash rules and entry editing. `src/db/queries.js` provides database queries and Analytics totals. Local appearance and language preferences are separate from transactions.
- Run `npm run check:source`, `npm run test:entry-form`, and `npm run test:ledger`. The [README](../README.md#building) covers builds. Android automatic appearance uses Expo SystemUI. [Expo color themes](https://docs.expo.dev/develop/user-interface/color-themes/)
- The [notebook interpretation](../PUBLIC_README.md) records the meaning of the original handwritten cash-book terms.

## Private Android SMS build

Use the `codex/rojanishi-sms` branch or select the `private-sms` build profile. The generated app is named **Rojnishi SMS** and uses the separate package `com.rojnishi.app.smstest`. In the app, enable **Settings → Private SMS**, open the inbox, and tap **Read SMS** to request Android's SMS permission.

Once Android has granted access, Rojnishi refreshes the inbox the next time you open it or return to it from another app. Use the refresh button to check while staying on the screen. Imported messages and sender exclusions are stored in Android's app-private directory.

Turn on **Settings → Private SMS → Sync financial SMS** on a phone that should upload recognized alerts. Open Private SMS to sync. Amounts, dates, categories, merchant details, and masked account information are visible to the same signed-in account on another SMS-enabled phone. Original message bodies, verification codes, and full account and transaction reference numbers stay off the cloud. The financial feed stays separate from shared Family expenses.

In **Private SMS**, tap **Export SMS** and choose a folder in Android's save dialog. The JSON file contains every stored message, including its sender and original text. It uses `schemaVersion: 1` and a `messages` array with `sourceId`, `receivedAtEpochMs`, `sender`, and `body`. The source ID stays the same across exports from the same inbox, so a laptop importer can use it to skip duplicate records.

**Banks** and **Accounts** summarize recognized debit and credit alerts from the full archive. Tap a group to see individual alerts and open the original SMS. The account view uses the most recent balance report for each identified account. Balance labels retain distinctions such as available and ledger balance.

**Spending** labels recognized electricity and gas bills, mobile recharges, fuel, and online payments. **Under ₹100** filters identified outgoing payments. A bill notice can appear before any payment is made.

The app flags a possible internal transfer when it finds a debit and a credit with the same reference and amount, on two different identified accounts, within 24 hours.

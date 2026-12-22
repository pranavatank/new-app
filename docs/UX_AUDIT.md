# Rojnishi SMS UX audit

The SMS app contains both the Family and Personal ledgers. Keep the active ledger clear wherever someone adds money, assigns a task, or restores a backup. Make one action easy to find on each screen, then make the less frequent actions available through named controls.

## Patterns from similar apps

| App | What makes its workflow easier | How to apply it to Rojnishi |
| --- | --- | --- |
| Splitwise | The group gives people a clear context. Add expense starts with the amount, payer, and date. [Splitwise getting started](https://kb.splitwise.com/getting-started/how-do-i-use-splitwise) | Show Family or Personal beside the entry. Make Add expense the primary action. Show the payment source before saving. |
| tricount | Money entries have a type, and people can change the details of a specific transaction. [tricount expense guide](https://help.tricount.com/articles/how-can-i-manage-my-tricounts-and-expenses) | Keep the everyday expense form short. Put locker transfers, forgotten cash, and notes behind a named menu. Make edits open the entry the person tapped. |
| YNAB | The spending breakdown links a total to the transactions that produced it. [YNAB Spending Breakdown](https://support.ynab.com/en_us/spending-breakdown-H1H7YxmD0?mobile-help=true) | Keep Summary and Analytics in Month. Make a day expandable, with a direct route to its entries. Keep cash and recorded online spending distinct wherever the comparison depends on them. |

## Screen review

| Screen | Finding and direction |
| --- | --- |
| **Sign in, registration, and unlock** | The mobile number identifies the account. The PIN works on another phone, and biometrics are an optional unlock method for an enrolled device. Keep Sign in and Create account explicit and tell people when they are setting a PIN. Use the device language for errors and make the keyboard leave the primary button reachable. |
| **Today** | Cash controls were competing with the most common action. Give Add expense the large button, identify the current ledger in the title, and group occasional actions under the adjacent menu. Place cash details beside the control that expands them so the page stays in context. Keep Search and Settings as labeled icons and the date switcher compact. |
| **Expense grid** | **Tools → Original expense grid** opens the compact daily grid. Each category shows its total with a single row of ₹10 cash controls. Tap the category to edit or clear its quick amounts. The options button opens cash balances, category and item management, and help. |
| **Expense items** | Long category chip rows make a category hard to find. Provide search for categories and items and keep the selected category clear. Category and item icons should safely display either an emoji or a photo. Archived items need an explicit restore action. |
| **Month** | Show the selected period and make it possible to jump to another month. Summary and Analytics share the same date selection. Start each day with its total and entry count, then expand when people want the entries. Keep the selected month when someone opens a day and returns. |
| **Analytics** | Clearly name the amounts included in each comparison. Include recorded online spending in the visible totals even when the cash comparison has no activity. Pair charts with amount labels and keep the next step clear for each category or day. |
| **Tasks** | The two questions are who the task is for and whether it is done. Put Mine and Everyone above the Family task list and show the selected assignee in both the form and the task row. Give Add task one visible home and distinguish pending tasks from completed ones. |
| **Tools** | Use groups based on what someone wants to do. Keep Expense grid, Notes, Purchases, Places, Vehicle, Recurring, Search, and Settings reachable. Surface Family sharing and SMS spending directly where available so people can find them without opening unrelated settings. |
| **Search** | Preserve the search and filters when someone opens a result. Distinguish a search failure from a search with zero matches. Group results by type and make the destination clear. Future paging and opening the exact record matter more once there are many results. |
| **Notes** | The first field should accept the note. Mood or other details can follow. Keep the date in context, protect a draft when the sheet closes, and provide a path to previous notes. |
| **Places** | A visit belongs to the selected date, including a historical date. Show that date and use a checked state for visits. Put editing on its own visible control so a visit tap has a predictable effect. |
| **Purchases** | A purchase record and a posted expense have distinct roles. State the difference near the form and explain when a photo stays on this phone. Support filtering older entries by date or category as the list grows. |
| **Vehicle** | Lead with the recorded fill-up and the mileage result. Show the payment source and whether the fuel amount also affects the ledger. Keep the reading and its units together. New fill-ups each have a linked expense, and the amount can be edited from Vehicle or from **Edit fill-up** in the ledger. |
| **Recurring** | Show the next due date and frequency in plain language. Indicate which account pays and whether the rule is active. Keep the edit form compact until a less common scheduling option is needed. |
| **Settings** | Start with the active ledger and Family sharing. Place backups and data controls behind a named disclosure. A restore or clear prompt should tell people which ledger it affects and whether it will reach other members. |

## SMS review

| View | Finding and direction |
| --- | --- |
| **Spending** | Open here first. Lead with identified outgoing spending, then give due bills, confirmed payments, and credits a clear status. Use separate labels for electricity, gas, recharge, fuel, and online debits. The Under ₹100 filter applies to outgoing items. Keep filter counts consistent with the displayed results. |
| **Messages** | Keep original sender, date, and message behind the relevant record so someone can check why it was categorized. Show dedicated permission, empty inbox, and loading states. Keep export as a deliberate action and explain that it includes raw message text. |
| **Banks** | Use institution names and identify the period or latest alert used for the figure. Keep a route from a bank total to its corresponding notifications. |
| **Accounts** | Label balances as last reported by SMS. Include the date and identify the account using masked digits so amounts from different accounts remain easy to distinguish. |
| **Unclear messages** | Leave ambiguous matches in review. Let people open the source text, and require an explicit choice before adding a future manual correction to the ledger. A bill due reminder and a successful payment should read as different events. |

The Android inbox refreshes on open or return to the app after permission is granted. The optional cloud feed stores recognized financial records under the signed-in account. The original message stays in the phone's private archive.

## Shared components

| Component | Review |
| --- | --- |
| `AppTabBar` | Today, Month, Tasks, and Tools are destinations. Sync stays within reach with its own status control. Preserve tab labels and accessible names. |
| `LedgerSelector` | Keep the switch inside Account and ledger. Explain how to join a Family ledger when it is unavailable. Show the current ledger on the screens where its identity matters. |
| `DayNavigator` | Announce the full date and selected state. Keep previous, next, and jump to today accessible on short screens. |
| `CashBalanceCard` and `SummaryRow` | Give the wallet, locker, and spending amounts explicit labels. Use signs and wording for cash movement as well as color. |
| `DayOverview` | Make task completion an accessible checkbox. Keep category, note, place, and fuel summaries secondary to the ledger entries. |
| `LedgerEntryForm`, `AmountInput`, and `OdometerInput` | Put a large rupee amount at the top when the task is entering money. Use the standard input height for supporting amounts, liters, and odometer readings. Keep itemized rows stationary as focus moves and preserve itemization when editing. |
| `LedgerEntryRow` | Show the description, amount, and payment source in a consistent order. Make edit and delete actions discoverable and provide undo where the action supports it. |
| `AccountGate` and `FamilyAccountPanel` | Make biometrics opt-in. Explain create versus join and use member names and roles. An invite is single-use and expires after 24 hours. |
| `SyncStatusSheet` and `SyncConflictSheet` | Show ledger and task status separately and expose last check, retry, and review. Conflict rows need plain before-and-after details and the affected ledger. |
| `CloudBackupSheet` | Display the backup scope and date before applying it. Keep the recovery copy available and explain the impact of restoring the Family ledger. |
| `Button`, `IconButton`, `FAB`, `ActionTile`, and `Row` | Give each screen one obvious primary action. Use readable labels for unfamiliar icons, a generous tap area, and a consistent busy state. |
| `Input`, `DateField`, `Chip`, and `Badge` | Give standard fields a shared height, persistent labels, and a visible underline. Use the same calendar in Today, Purchases, and Vehicle. Expose selected filter states, pair badge color with meaning, and allow long Gujarati labels to wrap. |
| `Card`, `Sheet`, `SectionHeader`, `ScreenHeader`, `EmptyState`, and `IconBadge` | Group related information with space and headings. Keep dismissal reachable with the keyboard open. Use an empty state that explains what can be added. Keep icons decorative when the adjacent text already identifies the action. |

Use Android’s 48 dp touch-target guidance for shared controls. Treat 4.5:1 as the contrast target for ordinary text, and check field boundaries and focus against their actual surfaces. Keep the underline the same thickness when a field takes focus. [Android accessibility guidance](https://developer.android.com/guide/topics/ui/accessibility/apps) · [W3C text contrast guidance](https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html)

**Settings → Text size → Extra large** increases app text while keeping the bottom tab labels visible. Single-line inputs share a 52 dp minimum editing area and long text has more room to write. Focus keeps the existing layout, loading keeps the button footprint, and changing the day uses a short fade that honors the device’s reduced-motion setting.

## Financial and sync behavior to verify

- **Fuel and ledger totals.** The app saves a separate expense with each new fill-up. The pair moves, syncs, or deletes together. Older unlinked fuel history stays as recorded. The SQLite and Supabase checks cover two fills on the same date, stale edits, retries, and deletion.
- **Shared backup and clear.** A bulk restore or clear writes local changes that can sync to Family members. Verify on two accounts with synthetic data before changing the meaning of these actions. A device cache reset and a shared ledger deletion need distinct behavior.
- **Locker withdrawals.** Validate two simultaneous withdrawals against the shared balance. A balance that is current on one phone can be stale on another.
- **SMS matching.** Use fixtures for a bill due, a successful debit, a refund, a duplicate alert, a recharge, and a small payment. An outgoing total should only include qualifying expenses for the chosen filter.

For the phone walkthrough, verify one-handed entry, the Family and Personal scope, Month-to-day navigation, a task assigned by another account, offline and retry status, SMS permission and empty views, and both English and Gujarati at larger text sizes. Use the SMS development client and Metro for UI iterations. [Android development workflow](ANDROID_BUILD.md)

The [two-device record test](../scripts/all-data-e2e-check.cjs) exercises cash, expenses, categories and items, notes, visits, purchases, recurring rules, fuel, and assigned tasks in independent SQLite stores. It checks that Family and Personal records stay separate and that purchase photo paths stay on the device that owns them.

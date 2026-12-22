# Rojnishi Android UI walkthrough

Astra reviewed 46 Android screenshots covering the demo Home, cash and expense flows, Month, Analytics, Tasks, Tools, Settings, Family sharing, backup, Vehicle, and the SMS views. The review used an isolated account, fictional ledger entries, and a demo SMS archive. The Android keyboard autofill strip was omitted from the shareable gallery.

## Everyday entry and navigation

| Screen or flow | What changed |
| --- | --- |
| Unlock and account | The native biometric prompt successfully unlocked the test account. The Settings switch uses the same visual treatment as the SMS switches. |
| Today and cash | Wallet cash stays prominent. The lower card uses a divider and plain labels. Cash breakdown and Day activity have distinct names. Sync has a cloud indicator beside the destination tabs. |
| Add expense | The large rupee amount is centered as a single group above the underline. Category and payment choices are visible below it. A few categories from the current ledger are offered as shortcuts. |
| Category selection and draft | The picker shows the entered amount as context and uses neutral category colors. Returning preserves the draft. Switching to a forgotten expense carries the amount and optional note. Browsing categories with an empty draft can be closed directly. |
| Original expense grid | The original entry point remains in Tools. The grid distinguishes the total from editable quick cash and retains the ₹10 controls. Options use named list rows. |
| Month and Analytics | Summary and Analytics share a selection control. Day summaries label Cash and Online separately. Tap a cash category to see its dates and open the corresponding day. Fractional rupees use two digits. |
| Tasks | A single New task action leads to the form. The start date uses the same calendar as Purchases and Vehicle. Pending and Completed use the same selection control as Month. |
| Notes, Places, and Expense items | Notes has one compact add action and larger edit and delete targets. A place appears once with its visit state, and visit counts use singular and plural forms. The name comes first in place and item forms, with icon and photo options available underneath. |
| Purchases | Required details align with the other forms, and category selection has a full touch target. Purchase photos stay on the phone. |
| Recurring | The form shows the current category, payment source, frequency, and day. Open the category and day lists as needed. Edit and Pause or Resume stay on each rule, with deletion available in the edit form. |
| Vehicle | The form keeps the odometer, liters, price, and amount together. The save area identifies the linked Fuel expense. Mileage is shown when enough fill-ups exist. |
| Search, Settings, and sync | Search filters have larger targets. Settings has a back action, one appearance control, and a clearly named Cloud backup. Sync status shows ledger and task health in one group. |
| SMS | Spending, Messages, Banks, and Accounts are all visible in the tab switcher. Bill previews show amount and due date when recognized. Transaction references stay in the expanded details. Account groups lead with the last reported balance. |

## Shared controls

`Input` owns the underline, focus, text and number sizing. `AmountInput` adds the rupee symbol, quick choices, and item steppers. `DateField` and `CalendarPicker` handle date selection across the entry forms. `SegmentedControl` gives Month, Tasks, Places, Recurring, Settings, and SMS the same selected state. The shared currency formatter keeps grouping and fractional digits consistent in the ledger, search, and reports.

## Market workflows reviewed

- Google Pay India puts the amount ahead of the payment source. Rojnishi uses the same order for manual expense entry and keeps its ledger context visible. [Google Pay India](https://support.google.com/pay/india/answer/11428814?hl=en-IN)
- Splitwise makes the group, amount, and payer part of the entry context. Rojnishi identifies Family or Personal and shows the payment source alongside category selection. [Splitwise](https://kb.splitwise.com/getting-started/how-do-i-use-splitwise)
- YNAB links a category total to the transactions behind it. Rojnishi links the cash category breakdown to the relevant days. [YNAB spending breakdown](https://support.ynab.com/en_us/spending-breakdown-H1H7YxmD0?mobile-help=true)
- Tricount provides editing on an individual transaction. Rojnishi keeps the named edit action on the entry and routes linked fuel edits to the fill-up. [tricount expense guide](https://help.tricount.com/articles/how-can-i-manage-my-tricounts-and-expenses)

## Data and verification

The physical Android phone confirmed native biometric unlock and imported 3,327 SMS messages. The permission flow and categorized archive were exercised. New SMS arriving while the view remains open and TalkBack navigation still need separate device checks. The app refreshes the inbox on open or resume after permission is granted.

Ledger records and tasks sync through Supabase. **Settings → Private SMS → Sync financial SMS** enables upload of recognized financial details to the same signed-in account. The database tests checked duplicate retries, pagination, account isolation, and rejection of original message text. Photos and original SMS remain local.

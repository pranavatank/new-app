# Rojnishi — Family Cash & Expense Ledger

A React Native (Expo) cash book with separate wallet and home-locker balances, online payment notes, tasks, places, and bike mileage. Data is stored offline in a local SQLite database.

**લોકરમાં રોકડ મૂકો** records outside cash in the home locker. **અંદરથી રોકડ લો** transfers it to the wallet. Pay cash expenses from the wallet or directly from the locker, and use **યાદ નથી** to record a wallet cash shortfall. Online payments are kept as notes. See the [app guide](docs/APP_GUIDE.md).

## Tech stack

| Layer         | Choice                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Framework     | Expo SDK 51, React Native 0.74                                                                                           |
| Navigation    | React Navigation (bottom tabs, custom floating tab bar)                                                                  |
| Database      | `expo-sqlite` (native), `sql.js` fallback on web                                                                         |
| State         | Zustand (`useAppStore`) for the selected day/date; React Context (`ThemeContext`) for theme/language/text-scale/settings |
| i18n          | `react-i18next`, English + Gujarati (`src/locales/`)                                                                     |
| Icons         | `@expo/vector-icons` (`Ionicons` primary, `MaterialCommunityIcons` fallback)                                             |
| Styling       | Plain `StyleSheet.create`, no CSS-in-JS library                                                                          |
| Export/Import | `xlsx` (Excel), `expo-print` (PDF), `expo-file-system` (JSON backup)                                                     |
| Auth          | `expo-local-authentication` (biometric app-lock)                                                                         |

## Getting started

With Node.js on your PATH, install the locked dependencies and start Expo.

```bash
npm ci
npm run start
```

If PowerShell cannot find `npm` and this checkout has the portable toolchain in `.tmp/toolchain`, run these commands from the repository root.

```powershell
$env:Path = "$($PWD.Path)\.tmp\toolchain\node\package\bin;$env:Path"
node .tmp/toolchain/npm/package/bin/npm-cli.js run start
```

The app works offline with two local books. **Family** opens the existing SQLite ledger. **Personal** starts with its own categories and empty records. The ledger switch above the app tabs applies to entry forms, balances, monthly reports, search, and local exports.

### Optional Supabase backup

1. Create a Supabase project and run [the backup migration](supabase/migrations/202612150001_ledger_backups.sql) in its SQL editor or apply it through the Supabase CLI.
2. Copy `.env.example` to `.env.local` in this Expo project. Set `EXPO_PUBLIC_SUPABASE_URL` to the project's HTTPS `supabase.co` URL and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to its `sb_publishable_…` key. For a hosted Expo build, set the same two public variables in its build environment. Keep database passwords and Supabase secret or service-role keys server-side.
3. Enable Supabase email/password sign-in and create a confirmed user in **Authentication → Users**. Restart Expo or rebuild the app with the variables set.
4. In the Android app, choose **Family** or **Personal**, then open **Tools → Settings → Supabase backup**. Sign in, make a backup, and use the same account to restore that ledger on another phone. The app keeps the cloud session in memory until sign-out or app restart.

Each Supabase account has one snapshot per ledger. Upload and restore are manual. A replacement requires confirmation and is rejected if another device changes that snapshot before the operation completes. Supabase backups include ledger records and exclude images. Use local JSON export to back up photos. Restore saves a local recovery copy and preserves on-device images for matching records. Supabase sign-in controls access to cloud data. The phone's Family and Personal ledgers remain available locally. The project administrator can access cloud snapshots. Raw SMS and the device's SMS settings stay on the phone.

Run `npm run test:ledger` to verify local ledger isolation and restores, and `npm run test:cloud-backup` to check requests and revision handling against a mocked Supabase API.

### Sync tasks between Android phones

Apply [the task sync migration](supabase/migrations/202612160001_ledger_task_sync.sql) after setting up backups. Sign in on both phones with the same Supabase account under **Tools → Settings → Supabase backup**, and select the same ledger. Create a task on one phone and leave Rojnishi open on the other. New changes are sent after an edit, and an open app checks for updates about every eight seconds. Offline changes made after sign-in are saved locally and sent after reconnecting. After restarting the app, sign in again to resume sync.

Task creation, changes, completion, reopening, and deletion sync independently for Family and Personal. Tasks already on the phone before the first sign-in stay local until edited. Use the manual Supabase backup controls for expenses and other ledger records. Use local JSON export for photos. JSON restore, Excel import, and Clear Data preserve tasks in a ledger that has started syncing.

Each phone reads task lists from SQLite. Supabase keeps structured task rows in `public.ledger_tasks` and returns only changes since the phone's last successful sync. If two phones edit the same task while disconnected, the first accepted change is shown on both and the other phone reports the conflict. The SMS archive stays on the phone in the SMS build.

### Browse Supabase in Prisma Studio

1. In this Expo project, run `npm install --prefix prisma` to install the local Prisma 7 CLI.
2. Copy `prisma/.env.example` to `prisma/.env` if it does not exist. Set `DIRECT_URL` using **Connect → Session pooler** in Supabase. Use port `5432` and URL-encode special characters in your database password. Store the database connection string in `prisma/.env`. The mobile build uses the public configuration in `.env.local`.
3. Run `npm run db:studio` from the Expo project. `public.ledger_tasks` lists the tasks synced from Android. `public.ledger_backups` stores one backup per account and ledger. Expenses and other entries are inside the `snapshot` JSON.

Prisma Studio connects with the database role in `DIRECT_URL`. Keep Studio local to your computer. The SQL under `supabase/migrations` defines the table, access policies, and revision trigger. The [Prisma schema](prisma/schema.prisma) describes the table for development tooling.

## Project structure

```
App.js                      — navigation root, floating tab bar, biometric lock screen
src/
  screens/                  — one file per tab/route (see Screens below)
  components/
    DayNavigator.jsx        — shared prev/next-day header used on most screens
    common/                 — shared UI kit: Card, Button, IconBadge, Sheet, Input,
                               Chip, Badge, EmptyState, Row, SectionHeader,
                               ScreenHeader, FAB (see Shared component library)
  constants/
    theme.js                — design tokens: colors (light/dark), typography,
                               spacing, radius, gradients, `scaleTheme(scale)`
    defaultCategories.js     — seed data for the default expense categories
  store/
    ThemeContext.js          — theme/language/text-scale/settings provider
    useAppStore.js            — zustand store for the currently selected date/day
  db/
    schema.js                — SQLite table definitions + safe migrations
    queries.js                — every DB read/write the app performs
  services/
    backupService.js          — JSON export/import
    excelService.js           — Excel (.xlsx) export/import
    pdfService.js              — PDF analytics report
    prefs.js                   — tiny JSON-file key/value store for settings
  i18n.js, locales/en.json, locales/gu.json
```

## Screens

| Screen           | Purpose                                                                                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Today**        | Wallet and locker balances, daily entries, quick actions, and previews of tasks, places, notes, and fuel                                                      |
| **Month**        | Summary and Analytics for the same selected month, with links to daily entries, balance breakdowns, spending trends, and categories                              |
| **Tools**        | Entry points for less frequent work, reports, and app preferences                                                                                               |
| **Expense**      | Category grid for entering cash/online spend (tap for exact amount, +/- stepper for quick adjustments, long-press to clear), deposit entry, category management |
| **ExpenseItems** | Per-category sub-items (e.g. "Rice" under "Grains") with custom emoji-or-photo icons                                                                            |
| **Tasks**        | Pending/completed task list with overdue tracking                                                                                                               |
| **Places**       | Saved places, mark visited for the day, favorites, custom emoji-or-photo icons                                                                                  |
| **Notes**        | Daily journal entries with a mood tag                                                                                                                           |
| **Vehicle**      | Bike fuel log and mileage tracking, with an optional preview on Today                                                                                           |
| **Recurring**    | Scheduled cash expenses and online payment notes                                                                                                               |
| **Purchases**    | Purchase records with optional photos                                                                                                                          |
| **Search**       | Find matching expenses, notes, and tasks                                                                                                                       |
| **Settings**     | Theme, language, text size, biometric toggle, bike-mileage toggle, JSON/Excel/PDF export & import, clear data                                                   |

The bottom bar has four destinations (**Today**, **Expenses**, **Month**, and **Tools**). Expenses opens the category grid. Today keeps the two locker actions and a floating **+** for quick expenses. Small shortcuts at the bottom open add forms for tasks, places, purchases, and notes.

## Shared component library (`src/components/common/`)

Every screen is built from the same small kit rather than hand-rolling its own cards/modals:

- **Card** — surface container, optional gradient fill
- **Button** — primary (gradient) / secondary / ghost / danger variants
- **IconBadge** — circular icon container that renders **emoji**, a **custom photo** (`icon_type: 'image'`), or a vector icon — this is the one place the emoji-vs-photo pattern is handled, reused by categories, category items, and places
- **Sheet** — bottom-sheet modal (replaces what used to be duplicated per-screen)
- **Input**, **Chip**, **Badge**, **Row**, **SectionHeader**, **ScreenHeader**, **EmptyState**, **FAB**

All of them read `useTheme()` internally and call `scaleTheme(scale)` themselves, so screens don't need to thread theme tokens through props by hand.

## Theming & text size

`src/constants/theme.js` exports:

- `LightColors` / `DarkColors` — full palettes (background, brand, semantic income/expense/online colors, text, borders, per-section accents, an `accents` array used to cycle colors across categories/charts, and `gradients`)
- `scaleTheme(scale)` — returns `Typography` / `Spacing` / `Radius` scaled by the user's text-size preference (`0.9` small / `1.0` medium / `1.1` large, set in Settings)
- `makeShadow(C)` — theme-aware shadow presets (`sm`, `md`, `lg`, `primary`)

**Rule of thumb when touching UI code:** always get `Typography`/`Spacing`/`Radius` via `scaleTheme(scale)` inside a component (or a small factory function called with the scaled values), never via a static top-level import — a static import can't react to the user changing the text-size setting.

## Database

SQLite tables (see `src/db/schema.js` for exact DDL and migrations):

- `days` — one row per date; stores `deposit_today` and a persisted `closing_balance`
- `categories` / `category_items` — user-editable expense categories and their optional sub-items; both carry `icon` + `icon_type` (`'emoji' | 'image'`)
- `expenses` — the core transaction table (`day_id`, `category_id`, optional `item_id`, `amount`, `payment_type`, optional `note`)
- `places` / `day_places` — saved places and which ones were visited on which day; places carry `icon` + `icon_type` just like categories
- `notes` — daily journal entries with a `mood`
- `tasks` — pending/completed tasks with a `start_date`
- `vehicle_records` — bike fuel-up log (`date`, odometer `reading`, `liters`, `price_per_liter`, `amount`, `payment_type`)

### Balance calculation

A day's `closing_balance = opening_balance + deposit_today − cash_spent` (online spend doesn't touch the cash balance). `opening_balance` is always the previous day's stored `closing_balance` (`getPreviousClosingBalance`). Because `closing_balance` is persisted rather than computed live, editing a **past** day's deposit or expenses recalculates that day and then cascades forward (`cascadeBalanceForward` in `queries.js`), re-chaining every later day that already exists in the `days` table — otherwise those later balances would silently go stale.

### Vehicle mileage calculation

Mileage is attributed to **legs between fill-ups**, not to the fill-up itself:

> The distance ridden between fill-up _N−1_ and fill-up _N_ was powered by the fuel put in **at fill-up N−1** — the fuel added at fill-up _N_ hasn't been ridden on yet; it pays for the _next_ leg.

So for consecutive fill-ups (oldest → newest), `mileage = (readingN − readingN−1) / litersN−1`, and the same rule applies to the running "Overall Avg" and "Last 10 Fills Avg" stats (`getVehicleStats` in `queries.js`) and to the live estimate shown while adding a new fill-up record (`Vehicle.jsx`). The very latest fill-up's liters are always excluded from the completed-legs total, since no leg after it exists yet.

## Known intentional design choices (not bugs)

- A category can have **both** a non-itemized "common" amount and itemized sub-amounts at once (via the "Common Item" toggle in the amount sheet) — both legitimately add up to the category's total.
- The floating bottom tab bar reserves space in the navigator and accounts for the device's bottom safe area.

## Localization

`src/locales/en.json` and `gu.json` mirror each other key-for-key. When adding user-facing text, add the key to both files rather than hardcoding a literal string in a screen.

## Building

The two Git branches share the ledger and sync code. `variant.json` sets each branch's Android default. The EAS profiles also select a variant explicitly.

| Git branch | Android default | EAS APK profile |
| --- | --- | --- |
| `codex/rojanishi-main` | Rojnishi (`com.rojnishi.app.nosms`) | `private-no-sms` |
| `codex/rojanishi-sms` | Rojnishi SMS (`com.rojnishi.app.smstest`) | `private-sms` |

Run the build from `.sms-work/expo-source`. The two application IDs allow side-by-side installation on Android.

For local Android development, an existing `android/` directory retains the variant that generated it. Use a fresh checkout for each branch, or regenerate the native project when switching variants in the same checkout.

```bash
npx eas-cli@latest build --platform android --profile private-no-sms
npx eas-cli@latest build --platform android --profile private-sms
```

With the portable PowerShell toolchain above, run the build through its bundled npx.

```powershell
$env:Path = "$($PWD.Path)\.tmp\toolchain\node\package\bin;$env:Path"
node .tmp/toolchain/npm/package/bin/npx-cli.js eas-cli@latest build --platform android --profile private-no-sms
```

Sign into the Expo account that has access to this project when prompted. To update an installed copy in place, use the same Android signing key as that copy and an equal or higher version code. The production profile is for Play Store builds.

The Android launcher keeps the notebook artwork at its existing size on a white adaptive-icon background.

The Android EAS post-install hook checks the SHA-256 of the bundled [SQLite 3.45.3 amalgamation](https://www.sqlite.org/2024/sqlite-amalgamation-3450300.zip) and points the Gradle extraction task directly to it. The SQLite source is available locally during the build. For a local Gradle build, run `npm run eas-build-post-install` after installing dependencies.

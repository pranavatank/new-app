# Rojnishi Android APKs

## Live development on the connected phone

Use the `codex/rojanishi-sms` branch. Build and install the SMS development client once for this set of native dependencies.

```powershell
Set-Location .sms-work/expo-source
npm install
npx eas-cli@latest build --platform android --profile sms-development
```

Start Metro with the phone connected through USB and USB debugging enabled.

```powershell
$adb = "$env:LOCALAPPDATA\Android\platform-tools\adb.exe"
& $adb reverse tcp:8081 tcp:8081
$env:ROJNISHI_VARIANT = 'sms'
$env:ROJNISHI_SMS_DEV_CLIENT = '1'
npx expo start --dev-client --localhost --port 8081
```

Open **Rojnishi SMS Dev** and connect to `http://localhost:8081`. Fast Refresh loads screen and JavaScript changes from Metro. Build a fresh development client when a native dependency or Android permission changes.

## Build a standalone SMS APK on Expo EAS

From the repository root in PowerShell, run:

```powershell
Set-Location .sms-work/expo-source
npm ci
npx eas-cli@latest whoami
npx eas-cli@latest build --platform android --profile private-sms
```

Use `npx eas-cli@latest login` if Expo asks you to sign in. If EAS asks about signing, use the existing keystore for that application ID or generate one for a fresh test application ID. Open each finished build in the [Expo builds dashboard](https://expo.dev/accounts/pranav.tank/projects/hisab/builds) to download its APK.

Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the EAS environment used by each profile. These are the public app values from `.env.local`. Keep the database URL and password in `prisma/.env` on your computer.

| App | Git branch | EAS profile |
| --- | --- | --- |
| Rojnishi Main | `codex/rojanishi-main` | `private-no-sms` |
| Rojnishi SMS | `codex/rojanishi-sms` | `private-sms` |

## Build locally on this Windows workspace

Run from the repository root, with the existing JDK, Android SDK, Gradle, Expo SDK 51 template, and Maven cache under `.sms-work`:

```powershell
# Both APKs
& .\.sms-work\build-variants-local.ps1 -Offline

# Main only
& .\.sms-work\build-variants-local.ps1 -OnlyVariant no-sms -Offline

# SMS only, reusing the generated SMS Android project
& .\.sms-work\build-variants-local.ps1 -OnlyVariant sms -ResumeSms -Offline
```

Set the two public Supabase values in `.sms-work/expo-source/.env.local` before running the script. Omit `-ResumeSms` to generate a fresh SMS Android project. Omit `-Offline` to let Gradle resolve missing dependencies online. APKs and per-variant logs go to `.sms-work/output`.

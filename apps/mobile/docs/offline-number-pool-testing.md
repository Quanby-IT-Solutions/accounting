# Offline invoice number pool: how it works and how to test it on a real phone

Covers RON-456 (pool screen) and RON-457 (issue offline, then sync).

> **Do not test on production (`https://invoices.ph`).** A reserved or issued number is a real official invoice number. It cannot be voided, released or reused, so test numbers would leave permanent entries and gaps in the real series.

## How it works

1. **Reserve (online).** The phone asks the server for a block of **20 official numbers**. The block is tied to this user, this branch, this phone and one invoice type.
2. **Store.** The numbers are kept in the phone's encrypted database. The server's online numbering skips them.
3. **Capture (offline).** You make a draft with no connection. It has no number yet.
4. **Issue (offline).** You tap **Issue invoice**. The phone takes the lowest unused number, prints today's Philippine date, and locks the draft. You can print or share it.
5. **Sync (online).** The phone sends the issued invoice. The server records it with the same number and date, then posts it.
6. **Refill.** After a sync, the phone asks for a new block only when the old one has no unused number left. This happens automatically for sales invoices only. Reserve service and commercial invoice blocks by hand.

### Rules to know

- The server feature is **off by default**. It needs `OFFLINE_NUMBER_RESERVATION_ENABLED=true`.
- One open block per phone, user, branch and invoice type.
- A specific branch must be selected. "All branches" cannot reserve or issue.
- Issuing needs both the invoice create and invoice post permissions.
- An issued invoice cannot be edited, removed or cancelled on the phone.
- Uninstalling the app or clearing its data loses the unused numbers for good. They leave a gap.
- If the server disagrees with the printed totals or date, the invoice shows **Needs review**. The printed number and figures do not change.

## Set up a test server

You need a server with a **disposable database** and the flag on. Use a staging server if you have one. Otherwise use the built-in sandbox, which creates a throwaway database and test accounts.

The sandbox needs Docker Desktop running. It runs on Linux, macOS and Windows.

```bash
# From the repository root. Stop any backend already on port 3000.
pnpm install
OFFLINE_NUMBER_RESERVATION_ENABLED=true pnpm --filter @repo/e2e-web sandbox
```

Those lines are for Git Bash, Linux or macOS. In PowerShell, use:

```powershell
pnpm install
$env:OFFLINE_NUMBER_RESERVATION_ENABLED = "true"
pnpm --filter @repo/e2e-web sandbox
```

This is a command to type in a terminal at the repository root (`D:\projects\accounting`). Do not paste it into a file in the backend, mobile or web app.

Leave it running. `Ctrl+C` stops it and deletes the data.

Test logins are written to `packages/e2e-web/.auth/sandbox-accounts.json`. Use the **business-admin** account (`admin@north.demo.quanby.example`). Passwords change on every run.

## Install on the phone (Android, USB cable)

1. On the phone, turn on **Developer options** and **USB debugging**, then plug it in.
2. In PowerShell:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices                        # the phone must show as "device"
& $adb reverse tcp:3000 tcp:3000      # the phone's localhost:3000 now reaches this PC

cd apps\mobile
flutter build apk --debug --dart-define=API_BASE_URL=http://localhost:3000/api
& $adb install -r build\app\outputs\flutter-apk\app-debug.apk
```

This APK is different from the one that uses `.env`: it talks to your test server only. If the phone reports a signature or update error, uninstall the old **invoices.ph** `.dev` app first (this deletes its local data).

Run `adb reverse` again after unplugging the cable.

## Cut the connection for the offline steps

The app learns that it is offline from a failed request, so the server must really be out of reach.

- **Phone on USB with `adb reverse`:** airplane mode is not enough, because the reverse tunnel runs over the cable. Run `& $adb reverse --remove tcp:3000`, or unplug the cable.
- **Android emulator (`http://10.0.2.2:3000/api`):** airplane mode alone leaves the app online. Turn **Wi-Fi** and **mobile data** off too.

To go online again, undo the same step (`& $adb reverse tcp:3000 tcp:3000` for the phone).

## Test steps

### A. Prepare (online)

| # | Do | Expect |
|---|----|--------|
| 1 | Sign in and choose a company and **one branch** | Dashboard opens |
| 2 | Open **Invoices** and wait a few seconds. Tap **New invoice** once, then go back. Then open **Invoices → ⋯ → Prepare for offline** | "Offline capture is ready." The app prepares this by itself while online; if it says capture is off, tap **Prepare for offline**. The phone has saved customers, items, taxes and seller details |
| 3 | Open **Invoices → ⋯ → Offline Number Pool** | Pool screen with the device ID filled in |
| 4 | Choose **Sales invoice**, tap **Reserve 20 numbers** | Message "Reserved 20 numbers (first–last)" and "20 of 20 unused" |
| 5 | Look at the Reserve button | Disabled: the device still has unused numbers |

Write down the first and last number.

If step 4 says reservations are turned off, the server was started without the flag. If it says no number series is configured, set one up for the branch in **Branch & Numbering**.

### B. Issue offline

| # | Do | Expect |
|---|----|--------|
| 6 | Cut the connection as above (keep the app open) | |
| 7 | Tap **New invoice**, enter a customer and a line with a tax treatment, save the draft | Draft under "Waiting to sync", no number |
| 8 | On the draft, tap **Issue invoice** | Confirmation shows the first reserved number, total and today's date |
| 9 | Confirm | Invoice is issued; Print / Share are offered |
| 10 | Share the PDF | Number, date and totals are correct |
| 11 | Look under **Issued on this phone** | No edit, remove or discard buttons |
| 12 | Make and issue a second invoice | It gets the **next** number |
| 13 | Force-close the app and open it again, still offline | Both issued invoices are still there |

### C. Sync

| # | Do | Expect |
|---|----|--------|
| 14 | Restore the connection | Syncs by itself, or tap **Sync now** |
| 15 | Check the two invoices | Status **Synced**, with a server invoice and **View invoice** |
| 16 | Open each one | Same number and date as printed; posted |
| 17 | Check the invoice register | Each appears **once** |
| 18 | Create and post an invoice online | Its number is **after** the reserved block (not one of the 20) |

### D. Edge cases

| # | Do | Expect |
|---|----|--------|
| 19 | Switch to **All branches**, open the pool screen | Asks you to select a branch |
| 20 | Issue until all 20 are used | **Issue invoice** is disabled with "No reserved invoice number is left"; the draft stays a draft |
| 21 | Go online and sync | A new block of 20 is reserved automatically |
| 22 | Sync, and turn the connection off while it runs; sync again | The invoice is recorded **once**, same number |
| 23 | Restart the sandbox **without** the flag (fresh data), reinstall the app | No **Issue invoice** button; pool says reservations are turned off |

## If something fails

Record the step number, a screenshot, the invoice number and the exact message on screen. Keep the app installed until you have checked it, because unsynced invoices exist only on the phone.

## Before turning this on in production

- Someone who owns BIR compliance should accept that unused or lost numbers leave gaps.
- Set `OFFLINE_NUMBER_RESERVATION_ENABLED=true` on the production backend and restart it. Turning it off later stops new reservations and syncing, so sync every phone first.

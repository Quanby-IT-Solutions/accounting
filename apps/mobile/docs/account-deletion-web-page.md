# Account deletion web page and support procedure (STR-2)

Google Play's Data safety form asks for a web link where a user can ask for
their account to be deleted without the app. Option A (chosen): the page lives
on quanbyit.com, outside this repo, and `apps/web` is unchanged. This file is
the text to publish and the procedure support follows.

Before publishing, fill in every **TO CONFIRM** (`apps/mobile/DEPLOYMENT.md`,
D-7 and D-9) and record the live URL there. The same text goes into the
privacy policy.

- Suggested URL: `https://quanbyit.com/invoices-ph/delete-account` (**TO CONFIRM**).
- Developer name: exactly as on the store listing, **TO CONFIRM** against the
  SEC certificate (D-9).
- Support email: **TO CONFIRM** (D-7).

---

## Page text

### Delete your invoices.ph account

invoices.ph is published by **[developer name, D-9]**.

#### In the app

1. Open invoices.ph and sign in.
2. Go to **Setup → Account → Delete my account**.
3. Type your email and your current password, then confirm.

Your login is closed at once and you are signed out on every device.

If you are the only administrator of a company that has other active users,
the app asks you to make another user an administrator first.

#### Without the app

Email **[support email, D-7]** from the address you sign in with, with the
subject "Delete my invoices.ph account". We confirm the request with you and
close your login within **[reply time, TO CONFIRM]**.

#### What is removed

- Your login: you can no longer sign in, and every session ends.
- Your optional profile details: phone number, address, nationality,
  birthdate, gender, profile photo and signature.

#### What is kept, and why

Philippine tax rules (BIR) require businesses to keep their invoice records.
Your company keeps the invoices, credit memos, collections and other records
you created, with your name and email on them as the person who made them.
The company's administrators can see that your account was closed.

---

## Support procedure (emailed requests)

| Step | Who | What |
|---|---|---|
| 1 | Support | Reply only to the address the account signs in with. A request from any other address is refused, and the sender is told to write from their sign-in address. |
| 2 | Support | Find the account's company and its administrators in the platform user list. Never give the requester data about the company or other users. |
| 3 | Company administrator, or a platform administrator when the company has none | Deactivate the account in **User Management** (`/accounting/user-management`, SET-9): the same suspension the in-app request makes. Nothing is erased (BIR retention). |
| 4 | Support | If the requester is the company's last active administrator and the company has other active users, ask them to name another administrator first (the same rule as the app, D-4). |
| 5 | Support | Confirm to the requester that the login is closed, and list what was kept and why (the "What is kept" text above). |
| 6 | Support | Record the request, the date it was answered and who deactivated the account in the support log. |

Reply time: **TO CONFIRM** (product).

Clearing the optional profile details (D-5) happens automatically only for an
in-app request (ACC-5B). For an emailed request the administrator also clears
those fields on the user's record while deactivating it. Only then does the
"What is removed" text hold.

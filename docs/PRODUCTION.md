# Allyfe production: setup and backups

Staging stays as it is: the test copy with demo accounts, deployed from `claude/allyfe-app`.
Production is a separate copy with its own database, real people only, deployed from the `production` branch.
New work goes to staging first. When it has been checked there, it is released by moving `production` forward.

## What production does differently (already in the code)

Production is any service with `APP_ENV=production`. There:

- A new database starts **empty**: no demo people, posts or money. Only the staff in `ADMIN_ACCOUNTS` exist.
- Demo sign-in, "Reset demo data", "Simulate offline" and the other testing shortcuts are off.
- Sign-in codes are sent by SMS only (Termii); they are never shown on screen.
- When an update changes the data format, the data is **kept**. Staging starts again from the demo data instead.
  If the database was saved by a newer build than the one running, the server refuses to start rather than overwrite it.
- The log warns at start-up about anything missing: no admin, no SMS, no photo storage, no backups, or a Paystack test key.

## 1. Cloudflare R2 (photos and backups)

In Cloudflare → R2, create three buckets:

| Bucket | Access | Holds |
|---|---|---|
| `allyfe-media` | Public (connect a custom domain such as `media.allyfe.app`, or turn on the r2.dev URL) | Job photos, feed posts, voice notes |
| `allyfe-private` | Private | ID cards, selfies, CAC certificates |
| `allyfe-backups` | **Private** | The nightly database backups |

Then R2 → Manage API tokens → Create token: permission **Object Read & Write**, limited to these three buckets.
Copy the Access Key ID, the Secret Access Key and your Account ID. Put them only in Railway, never in a chat or a file.

## 2. The production environment in Railway

1. Open the Allyfe project → the environment menu at the top → **New environment** → name it `production`.
   Choose to duplicate staging, so the app service and a Postgres database are created for it.
2. Check that production's Postgres is its own database: production's `DATABASE_URL` must point at the Postgres
   **in the production environment**, not staging's.
3. App service → Settings → Source: deploy from the branch **`production`**.
4. App service → Variables. Remove anything left over from staging (test keys), then set:

| Variable | Value |
|---|---|
| `APP_ENV` | `production` |
| `DATABASE_URL` | Reference production's Postgres (`${{Postgres.DATABASE_URL}}`) |
| `ADMIN_ACCOUNTS` | `Full Name\|phone\|City`, several separated by `;` (e.g. `Ada Obi\|0803 000 0000\|Aba`). Cities: Port Harcourt, Lagos, Abuja, Aba. These people sign in with an SMS code like everyone else. |
| `PUBLIC_URL` | The address people use, e.g. `https://app.allyfe.app` (Paystack sends people back here) |
| `WEBSITE_HOSTS` | `allyfe.app,www.allyfe.app` if the website is served by this service |
| `TERMII_API_KEY`, `TERMII_SENDER_ID`, `TERMII_BASE_URL` | From the Termii dashboard (the default transactional sender ID until "Allyfe" is approved) |
| `PAYSTACK_SECRET_KEY` | The **live** key (`sk_live_…`), once Paystack has verified the business |
| `PAYSTACK_TRANSFERS` | `on` once live payouts have been tested with a small amount |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | From step 1 |
| `R2_PUBLIC_BUCKET`, `R2_PUBLIC_URL` | `allyfe-media` and its public address |
| `R2_PRIVATE_BUCKET` | `allyfe-private` |
| `R2_BACKUP_BUCKET` | `allyfe-backups` |
| `SMTP_USER`, `SMTP_PASS` | `admin@allyfe.app` and a Zoho app password (problem emails) |
| `ALERT_EMAIL` | Optional: who receives problem emails (default `SMTP_USER`) |

5. Settings → Networking → add the custom domain (e.g. `app.allyfe.app`) and create the DNS record Railway shows.
6. Deploy. Then open `/api/health` on the production address. It should show `"env":"production"`,
   `"backups":"on"`, `"alerts":"email"` and, once keys are in, `"payments":"paystack-live"`.
7. Read the deploy log for lines starting with `WARNING`.

## 3. Backups

**Automatic:** every night at about 02:00 (Nigeria time), and once soon after a start if that day has none,
the server writes the whole database to `allyfe-backups` as
`backups/production/allyfe-production-<date>-rev<n>.json.gz`, opens it again to check it, then deletes old ones.
It keeps every backup from the last 30 days, plus the first of each month for a year.
A failed backup is emailed to the team.

**Back up now:** sign in as an admin → Home → System → **Back up now**. Do this before any risky change.

**Second layer (recommended):** in Railway, open production's Postgres → its volume → Backups, and turn on
scheduled backups if your Railway plan offers them. These are separate from the R2 backups.

### Restoring a backup

Only do this if data was lost or damaged. Everything saved after the backup is replaced.

1. In Cloudflare → R2 → `allyfe-backups`, find the backup (the newest from before the problem). Copy its full name,
   e.g. `backups/production/allyfe-production-2027-02-03-rev1234.json.gz`.
2. Railway → production app → Variables → add `RESTORE_FROM` with that name. Railway restarts the app.
3. The log shows `RESTORED … (n people, n jobs)`. Before replacing anything, the server saves what was there as
   `before-restore-<time>.json.gz`, so a wrong choice can be undone the same way.
4. Remove `RESTORE_FROM`. (If it is left, later restarts only print a reminder; it is never restored twice.)
5. Ask people to sign in again if they were signed out.

### Restore test

Do one restore test after production is set up, and again every few months:
create a temporary Railway environment with its own Postgres, set `APP_ENV=production`, the same R2 variables,
`BACKUPS=off` (so the copy never writes or deletes backups) and `RESTORE_FROM` to last night's backup.
Leave out the Termii, Paystack and SMTP keys so the copy can't text, charge or email anyone.
Deploy, sign in as an admin, check the people and jobs are there, then delete that environment.

## 4. Releasing an update

1. The change is deployed to staging and checked there.
2. Admin on production: **Back up now**.
3. Move the `production` branch to the checked commit (ask Claude to "release to production").
4. Watch `/api/health` and the deploy log.

To undo a release: move `production` back to the previous commit. The data stays as it is.

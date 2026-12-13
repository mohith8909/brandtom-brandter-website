# BeeBird setup

BeeBird is the staff-only deal-closing assistant on the Lead Radar.

- **Deal score** (0–100) on every lead, a **Your top deals today** view, and **deal value** and **next step** on every lead and opportunity, with open-pipeline and won totals.
- **Staff › BeeBird** (`/staff/beebird`): your outreach queue, your own Outlook connection, the AI test, the sending rules with a **Pause all sending** switch, and the **Playbook** BeeBird sells with.
- **Assign to BeeBird** on any lead: a lead brief, three emails and a page of ideas made for that company (`/for/...`). A staff member edits and approves; the first email goes from their Outlook, follow-ups go on day 3 and 7, and replies are sorted.

Nothing is ever emailed without a staff approval.

Running cost: ₹0 with the Gemini free tier, the MySQL database that comes with the GoDaddy app, and Microsoft 365, which you already pay for.

---

## 1. Microsoft 365: let BeeBird send from staff mailboxes (admin, 5 minutes)

BeeBird uses the **same app registration** as staff sign-in, so nothing new is created.

1. Go to the **Microsoft Entra admin center** › **App registrations** › open the app used for staff sign-in (its Application ID is the `MS_CLIENT_ID` setting).
2. **API permissions** › **Add a permission** › **Microsoft Graph** › **Delegated permissions**. Tick:
   - `User.Read`
   - `Mail.Send`
   - `Mail.ReadWrite` (BeeBird needs this to send in a way it can track, and later to read replies)
   - `offline_access`
3. Click **Grant admin consent for Brandtom & Brandter** and confirm. All four should show a green tick.
4. You don't need a new redirect URI. BeeBird returns through `https://<your domain>/api/staff/callback`, which is already registered.

*Delegated* means BeeBird can only use the mailbox of someone who clicks **Connect Outlook** themselves. It can't open anyone else's mailbox.

## 2. Keep your emails out of spam (admin, 10 minutes)

- **Microsoft Defender portal** › Email & collaboration › Policies › **DKIM**: make sure DKIM signing is **enabled** for brandtomandbrandter.com.
- **GoDaddy DNS** for brandtomandbrandter.com should have:
  - **SPF** (TXT): `v=spf1 include:spf.protection.outlook.com -all`. Keep any other senders you already list, such as GoDaddy's.
  - **DMARC** (TXT at `_dmarc`): start with `v=DMARC1; p=none; rua=mailto:<an address you read>`.

## 3. Database (nothing to do)

The site runs on GoDaddy **Apps** hosting, which comes with a MySQL database. GoDaddy sets `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD` automatically (Settings › Hosted Database), and BeeBird uses them as they are. Don't add or change them.

The preview and the live site **share this database**, so anything entered while testing the preview is real data.

## 4. Free keys

- **Gemini** (BeeBird's AI, free tier): sign in at Google AI Studio (aistudio.google.com) › **Get API key** › create a key. Use a company Google account.
- **Reoon** (email address checks, needed before outreach): create a free account at reoon.com and copy its API key.

## 5. Secrets on GoDaddy

GoDaddy › **My Apps** › Brandtom & Brandter › **Settings** › **Secrets**. Add:

| Name | Value | Needed |
|---|---|---|
| `GEMINI_API_KEY` | the key from Google AI Studio | yes |
| `BEEBIRD_SECRET_KEY` | any long random text (40+ characters) | recommended |
| `REOON_API_KEY` | the key from Reoon | yes, for outreach |
| `BEEBIRD_TICK_KEY` | any long random text (16+ characters), for the scheduler in step 8 | recommended |
| `BEEBIRD_DAILY_CAP` | most emails per mailbox per day, default `25` | optional |
| `BEEBIRD_AI_DAILY_LIMIT` | e.g. `200` (the default) | optional |
| `BEEBIRD_AI` | `claude` to switch to Claude instead of Gemini | optional |
| `ANTHROPIC_API_KEY` | only if `BEEBIRD_AI=claude` (paid per use) | optional |
| `BEEBIRD_GEMINI_MODEL` / `BEEBIRD_CLAUDE_MODEL` | to pick a different model | optional |

`MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` and `STAFF_SESSION_SECRET` are already there for staff sign-in.

`BEEBIRD_SECRET_KEY` encrypts the saved Outlook keys. Without it, BeeBird derives its key from `STAFF_SESSION_SECRET`. If either one changes later, staff just connect Outlook again.

A random value for it, from PowerShell:

```
-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 48 | ForEach-Object {[char]$_})
```

## 6. Deploy

GoDaddy Apps deploys from GitHub (`mohith8909/brandtom-brandter-website`, branch `main`).

1. Push the code to `main`.
2. GoDaddy › My Apps › Brandtom & Brandter › **Overview** › **Update Preview**, and test on the preview address.
3. When it's right, click **Publish to Live**.

## 7. Check it works

1. Sign in to the staff pages and open **BeeBird** in the top bar.
2. **Your Outlook** › **Connect Outlook** › sign in with your own account › **Send me a test email**. It should arrive in your inbox within a minute.
3. **BeeBird's AI** › **Test the AI**. You should get a one-line greeting.
4. **Where BeeBird saves things** should say **Database**.
5. On the **Lead Radar**, leads now show a deal score and sort best deals first. Try **Your top deals today**, and give one lead a deal value (e.g. `4.5 L`) and a next step.
6. **Playbook** (on the BeeBird page): fill in at least *What we sell* and *Work we can point to*, then **Save playbook**. BeeBird uses only what's written here, and never invents prices or clients.
7. On the Lead Radar, open a lead › **Assign to BeeBird**. In about half a minute you get a brief, three emails and a page of ideas. Check the address, edit anything, open **Preview** on the pitch page, then **Approve and send from my Outlook**.

## 8. Keep BeeBird running between visits (5 minutes, free)

GoDaddy Apps has no scheduled jobs, so BeeBird sends due follow-ups and reads replies whenever a staff member opens the staff pages. To have it run every 15 minutes even when nobody is on the site:

1. Add the secret `BEEBIRD_TICK_KEY` (step 5) and update the preview / publish.
2. Create a free account at cron-job.org › **Create cronjob**.
3. URL: `https://brandtomandbrandter.com/api/beebird/tick?key=` followed by your `BEEBIRD_TICK_KEY`. Schedule: every 15 minutes. Save.
4. The BeeBird page's **Sending** card then shows "A scheduler calls BeeBird every 15 minutes" and the time of the last round.

## 9. Send leads to the agency CRM (5 minutes, optional)

When a lead on the Lead Radar moves to Contacted, In talks, Won or Not a fit (by hand or by BeeBird), it can appear as a deal in the CRM's **New business** pipeline, with its value, owner and next step. Repeated changes update the same deal, and a deal never moves back a stage.

1. In the CRM: **Settings › API keys › New key**, tick **deals:write**, and copy the key.
2. In the CRM: make sure there's a pipeline called **New business** (otherwise the oldest pipeline is used).
3. GoDaddy › My Apps › Brandtom & Brandter › **Settings › Secrets**: add `CRM_URL` (the CRM's address, like `https://crm.brandtomandbrandter.com`) and `CRM_API_KEY` (the key from step 1). Update the preview, test, then publish.

Without both secrets nothing is sent. If the CRM is down, the Lead Radar carries on and the reason shows in the Logs as `[crm]`.

## How sending works

- Nothing is sent until a staff member approves it, and it goes from **their** Outlook.
- Monday to Saturday, 10 am to 6 pm India time; at most 25 emails per mailbox a day (`BEEBIRD_DAILY_CAP`).
- Only to addresses Reoon says exist (catch-all addresses are allowed and marked "risky").
- Follow-ups on day 3 and day 7 go as replies in the same thread, and stop the moment anyone replies. Out-of-office replies don't count.
- "Not interested / remove me" replies add the address to the do-not-contact list for good.
- **Pause all sending** on the BeeBird page stops everything, for everyone, until someone restarts it. Nothing is lost.
- Every lead keeps a history of who edited, approved and sent what.
- `BEEBIRD_ANY_HOUR=1` lets BeeBird send outside office hours. For testing only.

## If something goes wrong

| What you see | What to do |
|---|---|
| "Microsoft didn't give BeeBird the mail permissions" | Step 1 wasn't finished: add the four permissions and click **Grant admin consent** |
| "That Microsoft account isn't yours" | Pick the same account you use for the staff pages on Microsoft's screen |
| "Needs reconnecting" | Click **Connect again**. Microsoft asks for this after a password change, or if the account went unused for 90 days |
| "Gemini's free quota is used up" | Wait until tomorrow, or set `BEEBIRD_AI=claude` with an `ANTHROPIC_API_KEY` |
| "File only" under storage | The hosted database isn't attached, or can't be reached. The card shows the database error, if any |
| "Fill in the playbook first" on a lead | Fill in *What we sell* and *Work we can point to* on the BeeBird page |
| A lead stuck on "Waiting for office hours / daily limit" | That's the rules working: it sends on its own at the next chance |
| A lead in "Needs attention" | The message says why (e.g. Outlook needs reconnecting). Fix it, then approve again |

Server messages from BeeBird start with `[beebird]` in GoDaddy › My Apps › Brandtom & Brandter › **Logs** (or Runtime Logs).

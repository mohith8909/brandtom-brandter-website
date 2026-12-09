# BeeBird setup (Phase 1)

BeeBird is the staff-only deal-closing assistant on the Lead Radar. Phase 1 adds:

- **Deal score** (0–100) on every lead, a **Your top deals today** view, and **deal value** and **next step** on every lead and opportunity, with open-pipeline and won totals.
- **Staff › BeeBird** (`/staff/beebird`): each staff member connects their own Outlook, sends themselves a test email, and tests the AI.

Nothing is emailed to a client yet. That starts in Phase 2, and every email will need a staff approval.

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
- **Reoon** (email address checks, used from Phase 2): create a free account at reoon.com and copy its API key.

## 5. Secrets on GoDaddy

GoDaddy › **My Apps** › Brandtom & Brandter › **Settings** › **Secrets**. Add:

| Name | Value | Needed |
|---|---|---|
| `GEMINI_API_KEY` | the key from Google AI Studio | yes |
| `BEEBIRD_SECRET_KEY` | any long random text (40+ characters) | recommended |
| `REOON_API_KEY` | the key from Reoon | before Phase 2 |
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

## If something goes wrong

| What you see | What to do |
|---|---|
| "Microsoft didn't give BeeBird the mail permissions" | Step 1 wasn't finished: add the four permissions and click **Grant admin consent** |
| "That Microsoft account isn't yours" | Pick the same account you use for the staff pages on Microsoft's screen |
| "Needs reconnecting" | Click **Connect again**. Microsoft asks for this after a password change, or if the account went unused for 90 days |
| "Gemini's free quota is used up" | Wait until tomorrow, or set `BEEBIRD_AI=claude` with an `ANTHROPIC_API_KEY` |
| "File only" under storage | The hosted database isn't attached, or can't be reached. The card shows the database error, if any |

Server messages from BeeBird start with `[beebird]` in GoDaddy › My Apps › Brandtom & Brandter › **Logs** (or Runtime Logs).

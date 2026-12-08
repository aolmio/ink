# Inkloom sign-in service (Cloudflare Worker, free)

Why: Google gives a web page only a 1 hour token. This tiny service keeps a long-lived Google refresh token for you (encrypted) and hands the iPhone a fresh 1 hour token whenever it needs one, so you stay signed in for months.

Free plan limit is 100,000 requests a day. Inkloom uses a few per hour.

## 1. Google Cloud (one change)

1. Google Cloud Console, APIs & Services, Credentials, open your **Web application** OAuth client (the one the iPhone uses).
2. Under Authorized redirect URIs make sure your PWA address is listed exactly as shown in the iPhone settings sheet (for example `https://yourname.github.io/inkloom/`).
3. Copy the **Client ID** and the **Client secret**. Keep the consent screen on "In production".

## 2. Create the Worker (dashboard, no tools needed)

1. Sign up free at dash.cloudflare.com. Open Workers & Pages, Create, Create Worker. Name it `inkloom-auth`, Deploy.
2. Press Edit code, delete everything, paste all of `worker/src/index.js`, Deploy.
3. Open the Worker, Settings, Variables and Secrets, add:
   - `ALLOWED_ORIGIN` (Text): your PWA origin only, no path, for example `https://yourname.github.io`
   - `GOOGLE_CLIENT_ID` (Secret): the client ID
   - `GOOGLE_CLIENT_SECRET` (Secret): the client secret
   - `SESSION_KEY` (Secret): any long random text, 40 or more characters. Never change it later or everyone has to sign in again.
4. Deploy again. Your address is shown at the top, like `https://inkloom-auth.yourname.workers.dev`.
5. Check it: open that address in a browser. You should see `{"name":"inkloom-auth","ok":true}`.

## 2b. Same thing with the command line

```
cd worker
npm install -g wrangler
wrangler login
wrangler secret put GOOGLE_CLIENT_ID
wrangler secret put GOOGLE_CLIENT_SECRET
wrangler secret put SESSION_KEY
wrangler deploy
```
Edit `ALLOWED_ORIGIN` in `wrangler.toml` first.

## 3. Use it in the iPhone app

Open Settings in Inkloom, paste the Worker address into "Sign-in service address", Save and sync, and sign in to Google once. The client ID box can stay empty. To avoid typing it, put the address in `js/config.js` as `workerUrl`.

## Notes

- Sign-in now asks for consent once and does not expire hourly. It ends only if you remove Inkloom at myaccount.google.com/permissions, change your Google password, or do not use it for 6 months.
- The iPhone stores only an encrypted blob. Without your Worker it is useless.
- Sign out in settings also revokes the token at Google.
- Windows is separate and already stays signed in.

## If sign-in or sync fails

1. Open your worker address in a browser. It should show `"ok":true` and `"missing":[]`. If it lists missing names, run `wrangler secret put GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `SESSION_KEY` for each, then `wrangler deploy`.
2. `ALLOWED_ORIGIN` in `wrangler.toml` must be only the site address, for example `https://yourname.github.io`. No path, no trailing slash. Several addresses can be separated with commas. Redeploy after changing it.
3. In Google Cloud, the OAuth client must be a Web application with the PWA address (for example `https://yourname.github.io/inkloom/`) as an authorized redirect URI.
4. On the Google consent screen tick the Google Drive box before pressing Continue.
5. In the PWA open Settings, Advanced and troubleshooting, press Test connection and read the result.

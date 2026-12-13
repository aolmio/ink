# Inkloom iPhone sync and setup

Free, encrypted, no server of your own. Notebooks and Second Brain data go to the hidden app folder of your own Google Drive. Everything is encrypted on the device with your passphrase (AES-256-GCM, PBKDF2 200000 rounds) before upload. Google only sees random bytes. Lost passphrase means lost data, unless a recovery key was saved on Windows.

The Windows side of sync, recovery keys and error fixes are in the SYNC.md of the Windows project. How to use the app is in README.md here.

## One-time Google setup (about 10 minutes)

1. Go to console.cloud.google.com and create a project named Inkloom.
2. APIs & Services > Library > enable **Google Drive API**.
3. APIs & Services > OAuth consent screen: User type External, fill the app name and your email, add scope `.../auth/drive.appdata`, add yourself as a test user, then press **Publish app** so it is "In production". Without this, sign-ins expire after 7 days. The scope is non-sensitive, so no verification is needed.
4. APIs & Services > Credentials > Create credentials > OAuth client ID > **Web application**. Add:
   - Authorized redirect URI: `http://localhost:53682/`
   - Authorized redirect URI: your PWA address, for example `https://YOURNAME.github.io/inkloom/`
   - Authorized JavaScript origin: `https://YOURNAME.github.io`
5. Copy the client ID and client secret. Use this one client on both devices.

## Host the PWA free

1. Create a public GitHub repository named `inkloom` and upload the contents of the Inkloom-PWA folder to its root.
2. Settings > Pages > deploy from branch main, folder root.
3. Open `https://YOURNAME.github.io/inkloom/` in Safari on the iPhone, then Share > Add to Home Screen.
4. After each update upload the new files and open the app, then Settings > App > Check for update and reload. The Version line shows which build is running.

## Connect the devices

- Windows: File > Sync with Google Drive. Enter client ID, client secret and a passphrase, press Sign in, then Sync now.
- iPhone: open Inkloom, tap the gear, paste the client ID (or use the built-in sign-in below), tap the cloud, sign in to Google, enter the **same passphrase**.

## Built-in sign-in (no typing on the phone)

Open `js/config.js` and fill the public values once:

```
export const CONFIG = {
  workerUrl: 'https://inkloom-auth.yourname.workers.dev',
  clientId: '',
  version: '2026.12.10-1'
};
```

When `workerUrl` is set, the settings sheet hides the sign-in service and client ID fields and only asks for the passphrase. Leave `clientId` empty when you use the Worker, since the Worker supplies it. Set `clientId` only if you do not use a Worker.

The worker address and the client ID are public by design. The client secret and the session key must never go in this folder; they stay inside the Cloudflare Worker as secrets. The passphrase is never embedded, because it decrypts your notes.

Without the Worker, the iPhone token lasts one hour and has no refresh, so you tap the cloud to sign in again when it expires. For the Worker, see `worker/README.md`. Bump `version` in `config.js` each time you publish.

## How sync works

- Lazy sync: each page, the notebook structure, the Second Brain file (`life.enc`) and each memory photo (`ph-<id>.enc`) is sent or fetched only if it changed. Local revision tokens and Drive's file modified time decide this. A repeat sync with nothing changed sends and receives nothing.
- Page order and subpage level are part of a page's structure and sync like any edit.
- If only one side changed, it wins. If both changed the same page, the newer one stays and the other is saved as a page named "(conflict copy)". A move on one device and an edit on another are both kept.
- Second Brain records merge one by one, newest edit wins.
- Deletions sync too. Panning and zooming do not count as changes.
- Sync runs when you tap Sync now, when the app opens while signed in, and about 15 seconds after a save when signed in.

## Sync status

Tap the cloud button in the top bar. The sheet shows whether you are signed in, when you last synced, the last result (sent, received, removed, conflict copies, or nothing changed), how many changes are waiting to upload, and any error. Choose Sync now or Sync settings.

- A dot on the cloud means changes are waiting.
- The cloud turns red after a failed sync.
- Settings repeats the last result and the waiting count under the sign-in state.

## Backup

Settings > Backup.

- Export backup (v2) saves pages, Second Brain records (tasks, habits, goals, diary, captures, languages, words, memories, collections) and memory photos in one `.inkbackup` file. It is encrypted with your passphrase if you have synced. The share sheet lets you save it to Files.
- Import backup merges: items newer in the file replace older ones on the phone, and anything newer on the phone is kept. An encrypted backup needs the same passphrase saved on the device, so sync once first. Older v1 backups (pages only) still import.
- Settings shows when you last exported, and asks for a new backup after 30 days.
- A backup is separate from Drive. Sync copies deletions to every device, a backup does not.

## Search

The magnifier searches pages by title and text, and Second Brain records: tasks, habits, goals, diary, memories, captures, words and collections. Results are grouped under Pages and Second Brain. Tapping a page jumps to the match and highlights it. Tapping a record opens its screen.

## Fixing a 401 or "could not sync"

- **PWA cannot sync:** open the gear, expand Advanced and troubleshooting, press Test connection. It reports whether the sign-in service is reachable, whether your address is allowed, and whether Drive answers.
- **Windows says Google Drive error 401:** see the Windows SYNC.md.
- **"Google has revoked this sign-in":** signing out now only forgets the sign-in on that device. Sign in again on both devices once. If it keeps happening, check the OAuth consent screen is set to In production.
- Use the same Google Cloud project and client on both devices, and the same passphrase.
- iOS standalone mode and the Google redirect may behave differently from Safari. If sign-in fails, open the PWA in Safari once to sign in.

## Limits

- Cross-device behaviour of lazy sync, page-tree levels and order changes has not been tested on real devices together, and Drive's modified-time behaviour is assumed.
- The PWA's handwriting recognition calls Google's handwriting endpoint from the browser, which may be blocked by CORS. If so, strokes stay pending and the Windows app converts them after sync.
- The PWA cannot show a home-screen widget or send reminders while closed, because iOS needs a push server for that. Open the app to see what is due.

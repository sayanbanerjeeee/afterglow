# Shared Google Drive storage

Start with [Supabase setup](../README.md#connect-a-dedicated-supabase-project). Development without Supabase stays in the local demo and never contacts Drive. Use a dedicated staging Supabase database, Google Cloud project, OAuth credentials, test Drive and encryption key for integration testing. Keep production separate.

## Database upgrade

Back up the database. Apply [202612190002_drive.sql](../supabase/migrations/202612190002_drive.sql) after the collection migration, before deploying the app. It requires one or fewer Drive connections per couple. Resolve conflicting legacy rows before migration. The old manual file IDs were never verified. The migration moves them to `legacy_drive_id`, preserving existing memories and previews. Use Picker to import originals as new memories and transfer any desired album memberships or notes before removing old references.

## Google Cloud setup

1. In [Google Cloud Console](https://console.cloud.google.com/projectcreate), choose **New project**, enter a name such as Afterglow Staging, choose your organisation if required and click **Create**. Select the new project. Copy its numeric **Project number** from the project dashboard.
2. Under **APIs & Services → Library**, enable [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) and [Google Picker API](https://console.cloud.google.com/apis/library/picker.googleapis.com) in this project. Afterglow calls Drive v3.
3. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview) and choose **Get started**. Set the app name, support email and developer contact. For personal accounts choose **External**. Under **Audience → Test users**, add the existing Google account that will own the shared files. Under **Branding** add the production domain, homepage, privacy policy and terms as applicable. Follow [Google's consent configuration](https://developers.google.com/workspace/guides/configure-oauth-consent).
4. Under **Data Access → Add or remove scopes**, select only `https://www.googleapis.com/auth/drive.file`. Save. External apps in Testing using this scope can have [refresh tokens expire in seven days](https://developers.google.com/identity/protocols/oauth2#expiration). For production, review **Verification Center**, complete any requested branding or domain checks, then publish from **Audience**.
5. Under **Clients → Create client**, choose **Web application**. Add the matching origin and redirect below. Replace the example production hostname with your real domain. Match scheme, hostname, port, case and path exactly. Leave off trailing slashes. Save and copy the client ID and secret to server configuration. See [Google web server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server).

| Environment | Authorised JavaScript origin | Authorised redirect URI |
| --- | --- | --- |
| npm run dev | `http://localhost:3000` | `http://localhost:3000/api/drive/callback` |
| Alternate local port | `http://127.0.0.1:3418` | `http://127.0.0.1:3418/api/drive/callback` |
| Production | `https://afterglow.example.com` | `https://afterglow.example.com/api/drive/callback` |

6. Under **APIs & Services → Credentials → Create credentials → API key**, create a browser key for [Google Picker](https://developers.google.com/workspace/drive/picker/guides/web-picker). Set application restrictions to **Websites**, allowing both the matching application referrer (e.g. `http://localhost:3000/*` or `https://afterglow.example.com/*`) and `https://docs.google.com/*`. Google hosts Picker inside a frame on that domain. Omitting it causes the “API developer key is invalid” error. Under **API restrictions** choose **Restrict key → Google Picker API**. Save. The project number, browser key and OAuth client must belong to the same Cloud project.

## Environment

Copy [.env.example](../.env.example) to `.env.local`. Keep the three Supabase login settings described in the README. Supply these additional values.

| Variable | Value |
| --- | --- |
| SUPABASE_SECRET_KEY | Supabase project Settings → API Keys → server secret key starting with `sb_secret_`. This bypasses RLS and must stay private. |
| DRIVE_OWNER_SLOT | `1` for Sayan (default) or `2` for Bhumika, matching the provisioned membership slot. |
| DRIVE_ENCRYPTION_KEY | Stable, randomly generated 32-byte key encoded as base64. Generate once per environment using the command below. |
| GOOGLE_CLIENT_ID | Web client ID ending in `.apps.googleusercontent.com`. |
| GOOGLE_CLIENT_SECRET | Secret from that web client. |
| GOOGLE_REDIRECT_URI | Exact redirect URI from the matching table row. Open Afterglow at the corresponding origin. |
| GOOGLE_PICKER_KEY | Restricted browser API key. |
| GOOGLE_PROJECT_NUMBER | Numeric project number, distinct from the project ID. |

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Keep the encryption key in a secret manager with a secure backup. Never commit it, log OAuth callback queries or expose secrets using NEXT_PUBLIC variables. A lost key makes existing encrypted records unreadable. Disconnect before planned key rotation, change the key on all instances together and reconnect. For a lost key, revoke access in [Google Account connections](https://myaccount.google.com/connections), then reconnect under the new key.

Restart `npm run dev`. For Vercel, set the variables under **Project → Settings → Environment Variables** for Production and redeploy. Use a stable HTTPS domain for production and separate registered domains for staging. Avoid unregistered preview hostnames. Confirm streaming responses, function durations and bandwidth allowances with your host.

## Using the connection

- Sign in as the designated owner. Open **Settings → Google Drive → Connect Google Drive**, choose your existing account and grant offline access. The server validates the member, origin, expiring state and PKCE challenge. It encrypts tokens with AES-256-GCM and refreshes them before expiry or after a 401. The connection is pinned to the Google account ID. The app creates or reuses its tagged Afterglow folder and Photos, Videos and Vault subfolders. Keep folder sharing private. Afterglow leaves existing Drive sharing permissions unchanged.
- Both members can upload, sync and view linked media. Only the owner can connect, import, trash originals or disconnect. Vault is a shared organisational flag. Uploading to Vault chooses that folder. Editing an existing flag changes the database record only.
- **Choose from Drive** opens Picker for the owner. Allow popups and choose the same Google account. Picker uses a separate short-lived Google Identity Services grant in browser memory. The browser receives the restricted Picker key, project number and public client ID. The shared server tokens and resumable URLs stay on the server. Review the selection, deselect unwanted files and import. Imports and albums reference the same Drive file.
- [drive.file](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) covers app-created or individually authorised files. Folder selection traverses accessible descendants only. Select any missing files directly with multi-select. Automatic discovery of arbitrary folder contents would require broader restricted permissions such as `drive.readonly` for reading or `drive` for writing arbitrary files. These are disabled. Evaluate Google restricted-scope verification, applicable exceptions and any required security assessment for server-side data processing before expanding access.
- Select or drop JPEG, PNG, WebP, GIF, AVIF, MP4, WebM or QuickTime files. Browser decoding depends on the codec. The browser reads metadata and hashes the original in chunks. The server checks file signatures and forwards unchanged [resumable chunks](https://developers.google.com/workspace/drive/api/guides/manage-uploads) of at most 2 MiB, below [Vercel's request limit](https://vercel.com/docs/functions/limitations). This consumes server bandwidth and one request per chunk. Retry or reselect the same file under the same user within six days to resume. Cancellation stops future chunks and drops the local session when possible. A completed original can remain in Drive after cancellation or a connection failure. Import it with Picker if necessary.
- **Sync changes** processes the saved [Drive change cursor](https://developers.google.com/workspace/drive/api/guides/manage-changes) for linked files. **Check all files** also rechecks every linked ID. Keep the page open until completion. Sync runs on demand. A custom title survives Drive renames. Missing, trashed or unsupported files keep their records. Restore access or untrash in Drive and check all files again. Reconnect the same account after revocation or to recreate missing app folders. Retry after quota cooldown or free storage when full.
- The authenticated media routes resolve [short-lived thumbnails](https://developers.google.com/workspace/drive/api/reference/rest/v3/files) on demand and stream originals, including single byte ranges. Google may need time to generate previews. Removing an Afterglow reference deletes its notes, favourites and album links while keeping the original. The separate owner-only trash action also moves the original to Google Drive trash, affecting other Drive users with access. Disconnect clears server credentials and attempts Google revocation. If revocation fails, remove access in Google Account connections.

## Live verification

Use disposable media in staging. Local automated tests use simulated services.

1. Check both member accounts and an unauthenticated browser. Verify owner-only controls, cancelled consent, reconnect, token refresh after expiry and refusal of a different Google account.
2. Upload a portrait and a video larger than 4.5 MB together. Interrupt the network, resume, cancel another transfer and retry. Compare downloaded file hashes to originals. Test duplicate selection and mobile input.
3. Pick existing files and an authorised folder. Confirm preview, duplicate detection, one Drive object per original and visibility to both members across gallery, museum, albums and fullscreen. Seek in a video and verify a 206 response. Confirm signed-out media requests return 401.
4. Rename, trash and restore a test file in Drive. Run both sync modes. Verify a custom title survives. Check reference removal and owner trash separately using disposable files.
5. Disconnect, confirm private media is inaccessible, reconnect and run a full check. Revoke access at Google and confirm the app prompts for reconnection.


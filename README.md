# Afterglow

A private museum for Sayan and Bhumika. Next.js App Router, Three.js, Supabase Auth and PostgreSQL. Use Node.js 24 and npm.

## Run the local demo

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). With all Supabase and allowlist settings absent, local development uses 13 fictional photos and one animated video. The demo label is visible throughout. Data lives in tab memory and resets on reload. Demo writes never reach PostgreSQL.

Production builds, Vercel deployments and partial configurations fail closed. Without configuration, private pages redirect to a locked login page and preview requests return 401. There is no URL or cookie switch into demo mode.

## Connect a dedicated Supabase project

1. Enable email and password authentication. In [Auth general configuration](https://supabase.com/docs/guides/auth/general-configuration), **disable Allow new users to sign up**, anonymous sign-ins and unused providers. Set the site URL to your HTTPS deployment. The application provides no public registration. The dashboard setting closes the separate provider signup endpoint.
2. Apply [the collection migration](supabase/migrations/202612190001_private_collection.sql) followed by [the Drive migration](supabase/migrations/202612190002_drive.sql), [the couple space migration](supabase/migrations/202612190003_story.sql) and [the vault RLS migration](supabase/migrations/202612190004_vault_rls.sql) followed by [the adaptive soundtrack migration](supabase/migrations/20261220093731_adaptive_soundtracks.sql) once in the Supabase SQL editor or use `supabase db push` against the intended linked project. Existing installations only need outstanding migrations. Use PostgreSQL 15 or newer. Keep the Data API enabled for `public`. Leave `afterglow_private` outside exposed schemas. Keep the API row limit at 500 or higher.
3. In Auth → Users create the two email/password accounts as administrator. Verify address ownership and confirm both users. In the SQL editor paste [provision.sql](supabase/provision.sql), replace the two placeholders with the confirmed addresses in Sayan, Bhumika order and run once. This transaction creates profiles, one couple and the two membership slots. It refuses existing memberships or unconfirmed accounts. Do not commit the edited script.
4. Configure the **Reset password** [email template](https://supabase.com/docs/guides/auth/auth-email-templates) to include the numeric code `{{ .Token }}`. For example, use `<p>Your Afterglow recovery code is <strong>{{ .Token }}</strong>.</p>`. Use a 6–10 digit code. Configure production SMTP and test delivery to both addresses. Choose Forgot password → Send code → Enter recovery code, then enter the new password and sign in again. The app requires at least 12 characters for resets.
5. Copy `.env.example` to `.env.local`. Set the project URL, publishable key and the same two emails. Example values follow.

```dotenv
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
AFTERGLOW_ALLOWED_EMAILS=sayan@example.invalid,bhumika@example.invalid
```

6. Restart Next.js. On Vercel set these server environment variables for each connected deployment and redeploy. Serve production over HTTPS for Secure cookies. Follow the [Google Drive setup and deployment guide](docs/google-drive.md) to enable media storage. Never place secrets in a public variable.

## Access model

- [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/nextjs) keeps sessions in HTTP-only, SameSite Lax cookies. The Next.js proxy refreshes cookies, verifies the current user with Auth and checks the allowlist and membership. The private layout, server actions and preview route independently verify access. Sign out through the profile drawer or Settings.
- [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) checks the signed-in ID and live confirmed email against the administrator-provisioned profile. Composite foreign keys prevent cross-couple links. To revoke access, block the account in Auth, revoke sessions and remove its address from the application allowlist. To change an email, update the confirmed Auth account, corresponding profile email as administrator and environment together.
- Shared memories and albums can be edited by either member. Favourites are personal. Notes, journal entries, special dates and timeline events are editable by their author. Letters remain private to the writer until delivery. Only the recipient can mark a delivered letter read. Drive credentials and upload session URLs are encrypted on the server. Only the designated owner can connect, import, disconnect or trash originals.
- A successful favourite change reloads only personal favourites. Other writes refresh the current collection. Refresh to see changes made elsewhere. The vault flag organises shared files. To restrict access, set a PIN on an album in Vault.

## Couple space

Apply all four migrations before deploying. The third uses PostgreSQL [pgcrypto](https://www.postgresql.org/docs/current/pgcrypto.html) in the extensions schema and the [Supabase session ID](https://supabase.com/docs/guides/auth/sessions). No additional environment variables are needed. The local demo simulates the PIN interface in memory. Use fictional codes there.

- Open **Our Story → Profiles** to set your name, bio, preferred date format and portrait. Choose the shared cover and start date together. Photos come from the collection and can be added with Upload. Each member edits their own profile. The shared fields are editable by either member.
- The timeline includes photographs, journal pages, the relationship start date and dated events. Journal writing uses Markdown with a formatting toolbar and preview. Up to 24 existing memories can be attached. Calendar dates and retrospectives use the browser's local calendar. Yearly February 29 dates are observed on February 28 in shorter years.
- Drafts are sender-only. Sending finalises a letter. The optional local delivery time is stored as an absolute timestamp. PostgreSQL checks the release time on each recipient read and when marking mail read. No scheduled job is required. Visible inbox and story pages check for changes every 30 seconds. Use **Check mail** for immediate refresh.
- In **Vault**, select an existing album and set a shared 6–12 digit PIN. Its title remains visible. All its media and notes are restricted across Afterglow, including in other albums. If multiple protected albums contain a memory, unlock each one. Grants are tied to the member and session and expire after five minutes without activity. Five incorrect attempts pause verification for 15 minutes. Remove a PIN with the current code. Removing a photo from its last protected album or deleting that album ends its PIN protection.
- This is access control. It does not encrypt files, change Drive permissions, or retract previously downloaded media. A shared journal's written content remains visible even if an attachment is locked. Keep the private schema out of the Data API. Test lock, idle expiry and direct media access from two independent signed-in browsers before deployment.

## Media and navigation

Connected mode starts empty. Open **Settings → Google Drive** to link the shared account or import existing media with Picker. Upload keeps originals in Drive. The uploader checks image signatures and corrects a mismatched MIME type and filename extension without re-encoding the original. After an interrupted upload, reselect the same file to resume. Gallery and museum previews use authenticated thumbnail endpoints. The viewer streams full media on demand. Supabase holds references and metadata. Legacy previews remain viewable. The local demo uses bundled files and temporary browser URLs.

Walk with the mouse wheel, drag, touch or arrows. Tab to the museum canvas and use Enter or Space to focus the nearest visible print, then press again to open it. Hidden rooms suspend rendering. The renderer loads up to three preview textures at once. Reduced motion also skips page, drawer and letter animations. Select a print to focus and select it again to open. Escape, drag, scroll or select empty space to resume walking. Returning restores the focused print. Each room holds up to 30 memories. Reduced motion skips the handoff. Browsers without WebGL get the gallery.

The museum and its fallback display photos only. Videos stay available in the gallery. Museum plaques show only the date. Focus any exhibit and choose **Edit name** to update the shared title without renaming the original in Drive.

The gallery groups memories by day, newest first. Newest/Oldest reverses the full order. Camera-local timestamps stay local. Absolute timestamps, including MP4 and MOV creation times, use India Standard Time. Fallback labels identify times inferred from filenames, file modification or Drive creation. Run **Settings → Google Drive → Check all files** once for older imports. Only bounded video header ranges are requested for timestamp detection. Manual date edits take priority.

The gallery loads 12 items at a time and supports filters, bulk selection and keyboard navigation in the fullscreen viewer. Album membership links originals by ID. Deleting an album keeps its memories. Deleting a memory removes its notes, favourites and album links.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm start
```

Database tests run migrations against isolated PGlite PostgreSQL with simulated Supabase roles and Auth identities. Drive tests use simulated HTTP responses. Before deployment, verify login, recovery email delivery, session refresh and logout with each account. Complete the [live Drive checklist](docs/google-drive.md#live-verification). Create a memory and album, reload, then check the partner can see the shared memory but cannot see the first user's favourites or draft letters.

## Deploy on Vercel

1. Choose a stable HTTPS hostname and a separate staging environment. Back up existing data and the Drive encryption key. Apply pending migrations in order and provision the two users as described above. Confirm public registration is off.
2. Run the verification commands above from the repository root. Stop the development server if it already uses port 3000. Without credentials, `npm start` should show a locked login page. Use the [audit record](docs/production-audit.md) to track the remaining live checks.
3. Review `git status --short --untracked-files=all`. Include application files, migrations, public demo assets, tests, lockfile, docs and only the blank `.env.example` template. Keep personal photos, local provisioning SQL, credentials and private keys out of Git. For Git deployment, commit the reviewed source to a private repository and import it via **Vercel → Add New → Project**.
4. Select **Next.js**, the directory containing `package.json`, [Node.js 24.x](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), `npm ci` and `npm run build`. Keep the framework output setting. Add the domain in **Settings → Domains** and configure DNS as prompted.
5. Set all eleven variables from [.env.example](.env.example) under **Settings → Environment Variables** for Production. Register the same origin with Google, including the [OAuth callback and Picker referrer](docs/google-drive.md#google-cloud-setup). Set the Supabase Auth site URL to that origin. Keep secrets out of previews and use separate staging credentials for a fixed staging domain. Redeploy after changes.
6. Check [function limits](https://vercel.com/docs/functions/limitations), streaming and bandwidth for the selected plan. Uploads relay at most 2 MiB per request. Media routes request up to 300 seconds. Keep private routes uncached. Avoid logging cookies, authorization headers, callback queries or resumable URLs.
7. Run the live checks in staging before promoting. Check anonymous denial, both accounts and an original download again on the production domain. For rollback, restore the last compatible deployment and matching settings. Application rollback does not undo migrations. Use a reviewed database recovery plan before reverting data.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Locked login or unexpected demo | Check the three login variables together, two distinct confirmed emails, publishable key prefix and HTTPS project URL. Restart or redeploy. Only unconfigured local development runs the demo. |
| Sign-in returns to login | Check the Auth email, confirmed status, provisioned profile and membership, allowlist and HTTPS cookies. Verify migrations ran on the same project. Keep RLS enabled. |
| Recovery code missing | Check SMTP delivery, spam, Auth rate limits and the numeric token in the reset email template. Request a fresh code after expiry. |
| Drive origin or redirect mismatch | Open the registered hostname. Compare scheme, host, port and callback path exactly. Check owner slot, consent test users and API activation. |
| Picker empty or blocked | Allow popups, verify that the Picker key allows both your site and `https://docs.google.com/*`, check the project number, choose the connected account and select individual files. |
| An old tab reports a file format error after a deployment | Reload the tab and reselect the original. A successful upload now refreshes through the authenticated, uncached `/api/collection` route. Failed uploads leave the queue available for retry. |
| Missing previews or interrupted uploads | Unlock any protected albums. Check Drive permissions, quota and file status. Let Google generate thumbnails, reconnect if revoked and run **Check all files**. Reselect the same original to resume. |
| PIN rejected | Use the current PIN and session. Wait 15 minutes after five failed attempts. A PIN does not change access on Google Drive. |

## Structure

- `src/app/(private)` contains protected routes. `src/app/login` contains the public login and recovery forms.
- `src/server` contains server configuration, session verification, database reads and validated actions. `supabase` contains the schema and provisioning script.
- `src/components` contains the collection provider, navigation and shared UI. `src/museum` contains the camera, projected image transition and Three.js scene.
- `public` contains only fictional media and site assets. Never place private media there.


## Adaptive soundtracks

Open **Settings → Soundtracks** to upload authorised recordings. See the [setup guide, playback instructions, file inventory and 37-song checklist](docs/soundtracks.md). Adaptive is the default for the managed library. If the browser blocks entrance music, tap the speaker beside the film controls. Continuous and Manual modes are available in Music. No additional environment variables are required.

## Entrance film and music

Public checkouts use the bundled demo film. To use a private film, supply both files below in the build workspace before starting Next.js or deploying from the local folder. Git excludes the personalised films and posters. GitHub-only deployments use the demo unless the private assets are supplied separately.

The opening slide loops a silent copy of the supplied 24-second 848×480 film at 24 fps, pauses offscreen and uses a still poster for reduced motion. The personalised film and poster use the signed-in application routes. The embedded audio is excluded. Enna Sona plays separately through the private music player.

The active assets are `public/entrance-film.mp4` and `public/entrance-film.webp`. To regenerate the previous Three.js film separately, install Chrome and FFmpeg, make `playwright-core` and `esbuild` available to Node, run `node tools/film/render.mjs` and extract the poster with `ffmpeg -y -ss 1 -i public/our-hall.mp4 -frames:v 1 -quality 91 public/our-hall.webp`.

Open Music in the header, paste a full Spotify or Apple Music share URL, select Load and press play in the official player. The default is Spotify's Peaceful Piano playlist. The browser remembers the last link per user. Minimise to keep the player mounted across internal navigation. Reloading the page or signing out ends the session. Providers control playback, account requirements and preview limits. Streaming is independent of photo selection.

For temporary local playback choose Match my audio to photos, select permitted unprotected files (up to 64 MB each) and press play. The browser analyses 15-second windows at 8-second intervals. After a photo stays selected for 950 ms, it matches thumbnail contrast, saturation, light and descriptive keywords to audio level, attack count and high-frequency energy. A matched passage plays onwards. This heuristic cannot identify lyrics or guarantee an emotional match. Files stay on the device for the current session. No streaming audio is analysed or extracted.


Automatic photo soundtracks use mood-matched lyric start times when available. Adaptive playback prepares up to four nearby lyric starts and reuses recent audio buffers within the signed-in tab. No additional storage service or configuration is needed. Use the memory soundtrack editor to override the selection or timing.

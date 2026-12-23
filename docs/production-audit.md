# Production readiness record

**Local verification passed. Live release approval is pending.** This audit used Node.js 24, Chrome with software WebGL and emulated touch, isolated PostgreSQL via PGlite and local service fixtures. No real accounts, private media or cloud deployments were used.

## User journey

| Steps | Passed locally | Required in staging |
| --- | --- | --- |
| 1 and 18. Sign in and out | Production server with simulated Auth and membership responses. Checked allowlist, changed email denial, HTTP-only session cookie, reload, sign-out and subsequent API denial. | Test both confirmed users, an unauthorised account, token expiry, SMTP recovery and revocation against hosted Auth. |
| 2–7. Museum to gallery | Demo browser session. Entered the room, used wheel, drag, mobile swipe and arrow keys, focused a print, opened its page, returned to focus and switched to gallery. | Confirm private textures load and touch works on physical phones. |
| 8. Connect Drive | Simulated signed-in owner. Checked authorisation redirect, owner restriction, origin checks and invalid OAuth state rejection. | Complete real consent, callback, refresh, disconnect and reconnect. |
| 9. Import | Simulated metadata preview, attachment by Drive ID and duplicate detection. | Exercise the browser Picker, folder permissions and shared visibility. |
| 10 and 17. Upload and download | Demo browser selected a photo and video. Both downloaded copies matched the source bytes. Simulated services exercised resumable transfer, file validation, quota errors, expired previews and video range handling. | Interrupt and resume a large transfer through Vercel. Compare originals and seek through a real video. |
| 11–12. Albums and favourites | Created an album, saved a favourite and cancelled membership removal. Database tests checked personal favourites and deletion cascades. | Verify persistence in separate sessions and the partner's view. |
| 13–15. Correspondence and dates | Saved and sent a draft, wrote a journal entry with a memory and added a birthday. Database tests covered scheduled delivery and attachment isolation. | Verify recipient inbox, read receipt, shared journal and date after reload. |
| 16. Vault | Set a PIN, unlocked an album and opened a photograph. Database tests exercised session isolation and access restrictions. | Confirm inactivity lock and direct media denial in two independent browsers. |

## Security and build checks

- The local production build without credentials redirected 16 private page requests to login and returned 401 for 14 API requests. All included a demo query and cookie. Denials carried no-store caching and frame protection.
- All four migrations applied to a fresh local database. The suite checks RLS on 14 public and two private tables, direct access restrictions, membership, cross-couple isolation and access after an email change. Repeat with actual hosted roles and the deployed Data API.
- Reviewed destructive controls, including reference removal versus Drive trash. Browser cancellation kept the selected album item and love note intact.
- Scanned the built browser chunks for server credential identifiers and checked Git exclusion rules. Picker uses a separate short-lived browser grant. Shared refresh tokens and resumable URLs are sealed on the server. Review staged files before publishing and keep private data out of public assets.
- ESLint, TypeScript, the database suite, 13 Node tests and the optimized Next.js build passed. npm audit reported no known vulnerabilities at the time of the check. The browser exercises were run separately from npm test.

During browser retesting, one download comparison failed before the harness verified the destination page. After waiting for the gallery route and each memory heading, the full journey and three more alternating photo/video download cycles passed with identical bytes and filenames. An intermittent development console 404 had no matching failed page request in the response log and did not recur in the final run. Monitor the network log during hosted verification.

Use the [deployment guide](../README.md#deploy-on-vercel) and [live media checklist](google-drive.md#live-verification). Record the deployed revision and staging results before releasing. No hosted database, Google API or Vercel result is implied by this record.


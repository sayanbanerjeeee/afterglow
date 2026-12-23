# Adaptive soundtrack guide

## First use

1. Sign in to Afterglow. In **Settings → Google Drive**, confirm the shared account is connected. No additional Google scopes or environment variables are required.
2. Open **Settings → Soundtracks** or **Music → Manage soundtracks**. The first scan creates or finds **Afterglow / Soundtracks** directly under the connected root. Use **Open Soundtracks in Drive** to locate this exact folder. Keep it private.
3. Select **Upload recordings** and choose all your authorised files together. MP3 or AAC in M4A are recommended. WAV, FLAC, Ogg, AAC and WebM audio depend on the browser, container and available metadata. Each file can be up to 128 MB. Uploads use the same server-mediated resumable chunks as photographs. Reselect interrupted files to resume. Original recordings stay in Google Drive.
4. Alternatively, place recordings directly inside that folder, without subfolders. Under the existing drive.file permission, files added outside Afterglow may be invisible to the app. The Drive owner can use **Choose from Drive** and select those individual songs to grant access, then **Scan and match files**. The existing Google Picker obtains a temporary browser grant directly from Google. Shared account credentials and refresh tokens remain server-side.
5. Use the exact titles below where possible. Extensions, leading track numbers, case, spaces, underscores and punctuation are ignored. The matcher also accepts Title - Artist filenames with a leading site label or a parenthesised film or featured artist credit. Film or version suffixes in the registry may be omitted. An ambiguous match is left for review. Check the unmatched list and use **Edit → Recording → Save** to map or replace a recording. Duplicate checks use the file ID and available SHA-256 checksum. When replacing a recording, check any custom cue times against its new duration. Unlinking or removing a song keeps the original file in Drive.
6. Preview each linked song and review artist, film, intensity, moods, volume and default start/end. **Prefer** gives a song extra weight for the current user. Use **Add song** for more entries. The connection count includes linked disabled recordings. Disabled, missing and removed entries cannot be selected for playback.
7. The home page and museum try to start music automatically unless paused or muted. If autoplay is blocked, tap the entrance speaker or open Music. Adaptive playback starts with Enna Sona when available and continues between photographs. In Adaptive mode select a photograph, open a fullscreen gallery item or visit a memory. Rapid swipes cancel pending playback for skipped photos.

## Playback and privacy

Adaptive mode uses saved cues, immediate selection and a 320 ms crossfade once the incoming recording is ready. The browser prepares nearby lyric starts in two stages. After 100 ms it prioritises the next and previous photos, skipping videos. After 850 ms it can prepare two more ahead. Reported 3G limits this to one. Data Saver and reported 2G disable speculative loads. Recent audio elements and their seek buffers stay in a tab-local cache limited to seven inactive entries and 64 MiB of estimated source sizes. The browser may discard buffered data under memory pressure. Stopping the engine or leaving the signed-in app releases the cache. No public or persistent HTTP caching is enabled. A matching recording continues when its cue is unchanged. Different start times trigger a new seek even on the same recording. Automatic photo cues use local mood tags and line timestamps derived from [LRCLIB](https://lrclib.net/) for 29 duration-matched versions. Each entry in src/types/lyric-times.json identifies its source record. Hindi, Punjabi and English keywords group lines by theme. These are approximate matches. No lyrics or photos are sent to a matching service at playback. Unmatched versions fall back to track defaults. Manual times take priority. A custom start applies when the recording starts, or when previewing a cue. The optional end loops to the selected start. ReplayGain tags when available, a compressor and per-song gain help even out levels. Playing an unmuted video lowers this soundtrack and removing, pausing or ending the video restores its level.

Continuous mode carries the music through navigation. Manual mode lets you choose a specific connected recording. Pause, volume, mute, preferences, recent songs and mode are per user in this browser. A reload requires fresh playback permission. Crossfades, video ducking and private cue controls operate on the managed audio library. Spotify and Apple Music remain independent embeds with their own playback restrictions. Loading an embed or temporary local playlist stops the managed soundtrack.

On a memory, expand **Soundtrack**, choose a mood or song and enter times as mm:ss or whole seconds. Use **Preview** and **Save**. **Regenerate** avoids the current song when compatible alternatives exist. **Remove assignment** clears the link and suppresses automatic reassignment. **Disable music** requests silence. **Restore automatic** returns to suggestions. Album settings apply inside the album and provide context for new assignments. Manual song choices and disabled memories take precedence. A continuous album keeps one song across its photos.

Mood profiles are suggestions. The browser uses tags, captions, titles, story, location, time and album text. It samples brightness, warmth, contrast and colour locally on upload. Opening management refines low-confidence unassigned suggestions from small private previews in batches. There is no face identification, expression or body-language model, paid service or external photo analysis. A stored cue follows the memory ID through renames and album edits. If the player has no compatible song, it can stay silent. To improve a suggestion, update the mood or tags and regenerate. Retry after signing in again if your session expires.

## Database and deployment

Apply [the soundtrack migration](../supabase/migrations/20261220093731_adaptive_soundtracks.sql) after the four existing migrations, once per project. Use the Supabase SQL editor on a new installation or the project's normal migration workflow. Check the remote migration history before applying a file already installed by a management tool. This migration was applied to the live project. Both tables use RLS.

- `soundtracks` stores couple-scoped stable song IDs, metadata, defaults and a unique recording reference. The server seeds missing registry rows on first load. Removed entries are tombstoned to prevent accidental reseeding.
- `soundtrack_cues` stores a memory or album foreign key, song reference, profile with primary and secondary moods, confidence, intensity, assignment method, generated override flag, continuous mode, timestamps and cue bounds. Parent deletion cascades. Visibility follows parent RLS including vault locks. Writes use verified membership, origin checks and a parent visibility lookup.
- Run the existing project checks. For authenticated verification upload authorised files, seek past the start, confirm a 206 response, revisit a saved cue from the second account and test an actual iPhone and Android device. Never commit recordings or provider credentials.

## Initial recording checklist

All 37 entries were awaiting audio at setup. The live page is authoritative for later changes.

1. Pal (Jalebi)
2. Kaabil Hoon
3. Tenu Sang Rakhna
4. Enna Sona
5. Darkhaast
6. Preet Re
7. Aakhri Saans
8. Jeene Laga Hoon
9. Jaise Mera Tu
10. Jab Mila Tu
11. Lae Dooba
12. Tuu
13. Tere Do Naina
14. Meri Banogi Kya
15. Sweetheart
16. Khuda Jaane
17. Ik Vaari Aa
18. Janiye
19. Aaj Ke Baad
20. Phir Aur Kya Chahiye
21. Tu Aashiqui Hai
22. Itni Si Baat Hain
23. Tujhko (Cocktail 2)
24. Kaafi Hai Na
25. Gehra Hua
26. Kaahe Mose
27. Qayde Se
28. Dil Hi Toh Hai
29. Theher Ja
30. Daryaa
31. Khat
32. Rehbara
33. Leja
34. Muskurane (Romantic)
35. Aa Jao Meri Tamanna
36. Toota Jo Kabhi Tara
37. Ishq Di Baajiyaan

## File inventory

New files
- `src/types/score.ts`
- `src/components/score-engine.ts`, `src/components/score-provider.tsx`, `src/components/score-controls.tsx`
- `src/server/drive/soundtracks.ts`
- `src/app/api/soundtracks/route.ts`, `src/app/api/soundtracks/[id]/route.ts`
- `src/app/(private)/settings/soundtracks/page.tsx`
- `supabase/migrations/20261220093731_adaptive_soundtracks.sql`
- `docs/soundtracks.md`

Updated files
- `package.json`, `package-lock.json`, `README.md`
- `src/app/(private)/settings/page.tsx`, `src/app/globals.css`, `src/museum/entrance.tsx`
- `src/components/music.tsx`, `src/components/detail.tsx`, `src/components/albums.tsx`, `src/components/upload.tsx`, `src/components/drive/picker.tsx`, `src/components/drive/transfer.ts`
- `src/server/drive/google.ts`, `src/server/drive/oauth.ts`, `src/server/drive/uploads.ts`
- `tests/database.mjs`, `tests/drive.test.ts`, `tests/soundtrack.test.ts`



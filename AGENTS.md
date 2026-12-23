# AFTERGLOW — MASTER PROJECT SPECIFICATION

## Product vision

Build Afterglow, a premium digital couple space and immersive 3D memory museum exclusively for two users, Sayan and Bhumika.

Afterglow is not a conventional photo storage application. It is a personal museum of a relationship, combining an immersive architectural experience with practical cloud-based photo and video management.

Tagline: "Some moments deserve to last forever."

## Technical stack

- Next.js with App Router
- TypeScript with strict mode
- React
- Three.js
- Tailwind CSS
- GSAP for cinematic animations
- Framer Motion for interface transitions
- Supabase PostgreSQL
- Supabase Auth
- Google Drive API v3
- Google OAuth 2.0
- Lucide icons
- Vercel-compatible deployment

## Design identity

The visual direction is a luxurious romantic European art museum.

Colour tokens:

- Ivory: #FCEFE2
- Burgundy: #722F37
- Antique Gold: #C99A63
- Deep Cocoa: #2E120D
- Soft Blush: #F1BBA8
- Page Background: #FDF3E8
- Muted Cream: #F8E6D6

Typography:

- Oswald: oversized editorial headlines
- Newsreader: logo, serif typography, captions and romantic editorial content
- DM Mono: dates, metadata, navigation labels and microcopy

Design principles:

- Premium editorial aesthetic
- Architectural realism
- Warm and nostalgic atmosphere
- Generous whitespace
- Sophisticated typography
- Restrained romantic details
- Smooth cinematic transitions
- Minimal interface chrome

Avoid:

- Generic SaaS dashboard designs
- Excessive rounded cards
- Excessive heart decorations
- Neon gradients
- Unnecessary glassmorphism
- Emoji-based interface icons
- Cheap romantic templates
- Unnecessary animations

## Core features

1. Interactive 3D memory museum
2. Conventional photo and video gallery
3. Photo albums
4. Individual memory pages
5. Google Drive uploads and imports
6. Original-quality downloads
7. Favourites
8. Relationship timeline
9. Shared journal
10. Digital love letters
11. Special dates and countdowns
12. On This Day memories
13. Private albums with optional PIN protection
14. Search and filtering
15. Couple profiles
16. Authentication for two authorised users
17. Mobile and desktop responsiveness

## Architecture requirements

Google Drive is the primary storage provider for original photos and videos. Do not store original media in Supabase Storage unless explicitly instructed.

Supabase stores lightweight metadata, user profiles, journals, letters, favourites, album relationships and special dates.

Google Drive credentials and refresh tokens must remain server-side.

Implement authentication and server-side authorisation for every private resource.

Use environment variables for credentials. Never hardcode secrets.

Provide a fully functional demonstration mode using local sample media when external credentials are unavailable.

Clearly distinguish demonstration data from real connected data.

## Development rules

- Inspect the existing repository before making changes.
- Preserve working features when implementing new phases.
- Use reusable, modular components.
- Avoid unnecessary dependencies.
- Do not create duplicate implementations.
- Do not leave decorative buttons without functionality.
- Include loading, empty and error states.
- Support reduced-motion preferences.
- Optimise mobile performance.
- Maintain consistent visual design across all pages.
- Run linting, type checking and production builds after each phase.
- Fix introduced errors before reporting completion.
- Update README.md with setup instructions.
- Maintain .env.example with required variables and no secrets.
- Never claim that an external integration works unless it has actually been tested.

Build Afterglow as a real, maintainable application rather than a disposable visual prototype.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Norfolk FWD directory: how it's wired

- **Site:** static pages on GitHub Pages (this repo) at norfolkfwd.com.
  `/` front door · `/join` key-holder sign-up · `/find` gate-crasher search and knock (off until launch) ·
  `/council` approvals · `/knock` the page key-holders land on from a knock email · `/deck` the pitch · `/demo` the prototype.
- **Database and sign-in:** Supabase. Run `schema.sql` once in the SQL editor. Sign-in is by emailed magic link.
- **Email:** Resend, sending from knock@norfolkfwd.com. Also set as Supabase's SMTP so sign-in links come from Norfolk FWD.
- **Functions:** `send-knock` and `knock-action`, both with Verify JWT off (the site uses the publishable key, which is not a JWT). Secrets: `RESEND_API_KEY`,
  `CREATOR_DOOR_OPEN` ("true" at launch), optional `KNOCK_FROM`, `SITE_URL`.
- **Settings:** `assets/config.js` holds the Supabase URL and anon key (both safe to publish) and the `CREATOR_DOOR_OPEN` flag.
- **Lists:** `assets/lists.js` is the one place to edit categories.
- **Council:** add members with the insert at the bottom of `schema.sql`; set `active = false` when a term ends.

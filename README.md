# Newsly

A private newspaper for one reader. It shows the publisher's own words first, then a separate, checked explanation.

- **Original** shows exactly what the publisher's feed sent. The database refuses any edit to it.
- **Newsly's version** is written by AI from that text alone. Code removes any sentence with a figure, date or name that is not in the source.
- **Compare** shows both side by side, so you can approve Newsly's version or keep only the original.

Built with Next.js, Supabase, Gemini and Groq (backup). It is meant for personal, non-commercial use.

## Set up

### 1. Supabase

1. Open **SQL Editor**, paste `supabase/01_setup.sql`, replace `YOUR_EMAIL_HERE` with your sign-in email, and run it. It should report "Newsly database is ready" and 19 feeds.
2. Open **Authentication > Users > Add user**. Create a user with the same email and a strong password, and tick auto-confirm.
3. In the Authentication sign-in settings, switch off new sign-ups.

### 2. Vercel

Import the repository and add these environment variables before deploying:

| Name | Where to find it |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project settings: Project URL, such as `https://yourprojectid.supabase.co` (not the dashboard link) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase API keys: publishable key (the older anon key also works) |
| `SUPABASE_SECRET_KEY` | Supabase API keys: secret key (the older service_role key also works) |
| `GEMINI_API_KEY` | Google AI Studio |
| `GROQ_API_KEY` | Groq console |
| `CRON_SECRET` | Make up a long random text, at least 16 characters, letters and numbers only |

`SUPABASE_SECRET_KEY` gives full access to the database. Never add `NEXT_PUBLIC_` to its name.

### 3. First edition and schedule

1. Open the site, sign in and press **Collect news now**.
2. In Supabase **SQL Editor**, paste `supabase/02_schedule.sql`, replace the two placeholders and run it. News then arrives every 30 minutes.
3. Open the allowance page (top right on Home) to see which feeds worked and to set your real AI limits.

## This repository is public

Never commit real keys, your email or an edited copy of the SQL files. `.env` files are ignored by Git.

## Work on it locally

```
npm install
cp .env.example .env.local   # then fill it in
npm run dev
npm test
```

## Where things are

| Path | Holds |
| --- | --- |
| `lib/feed.ts` | Reads RSS and Atom feeds |
| `lib/sort.ts` | Categories, places and story grouping, without AI |
| `lib/check.ts` | Checks on figures, dates and names |
| `lib/analysis.ts` | AI instructions and the wording comparison |
| `lib/ai.ts` | Gemini, Groq backup and daily limits |
| `lib/collect.ts` | The news collection run |

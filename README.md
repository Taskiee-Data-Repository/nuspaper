# Nuspaper

A private newspaper for one reader. Every story is a complete English article with the publisher's photo, followed by a separate, checked version.

- **Full article** shows the publisher's whole article, unchanged. Subscriber-only pages and sites whose `robots.txt` refuses readers are not opened; those appear only as links under More headlines.
- **Nuspaper's version** is a full story written by AI from that text alone, ready ahead of time for top stories and written automatically when you open any other. Code removes any sentence with a figure, date or name that is not in the source.
- **Ask about this story** answers questions from the open article, and labels its own reasoning.

- **Upload PDF** in a newspaper's section turns your own e-paper into complete articles. The text is read on your device, Gemini only says which numbered blocks belong together, and photos go into a private Supabase storage bucket. Papers whose letters are scrambled, or whose pages are pictures, are read on your device too, which takes a few minutes and uses no Gemini. For picture papers the printed page is kept for a month, so you can check a figure.

- **Notepad** opens beside any story (N on a keyboard). Pages save by themselves, can link to stories, and are never sent to an AI.
- **Finish the paper** picks five stories a day from different sections. Reading all five completes the day and keeps the streak, with one rest day a week. A day runs from 4 am to 4 am.
- **Highlights** come in four colours. Tap one to change its colour or remove it.
- **On every device:** next story by swipe or keys, a listening queue, highlights inside articles, notes as Word or PDF, hidden topics, offline download and a morning notification. Wide screens show the list beside the article.
- **Looks after itself:** Vercel calls `/api/cron/daily` once a day (see `vercel.json`) to notice a stopped schedule and to keep a weekly backup. Notification keys are worked out from `CRON_SECRET`, so changing it means switching notifications on again.

Built with Next.js, Supabase, Gemini and Groq (backup). It is meant for personal, non-commercial use.

## Set up

### 1. Supabase

1. Open **SQL Editor**, paste `supabase/01_setup.sql`, replace `YOUR_EMAIL_HERE` with your sign-in email, and run it. It should report "Newsly database is ready" and 19 feeds.
2. Paste and run `supabase/03_full_articles.sql`. There is nothing to edit in it.
3. Open **Authentication > Users > Add user**. Create a user with the same email and a strong password, and tick auto-confirm.
4. In the Authentication sign-in settings, switch off new sign-ups.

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
3. Open the usage page (link at the bottom of Home) to see which feeds worked and to set your real AI limits.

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
| `lib/page.ts` | Reads the full article and photo from a publisher's page, and detects language |
| `lib/prepare.ts` | Fetches full articles, translates important official releases, writes stories ahead |
| `lib/print.ts`, `lib/print-read.ts` | Turn a newspaper PDF page into articles, word for word |
| `lib/print-scan.ts`, `lib/print-ocr.ts`, `lib/rupee.ts` | Read pages whose text cannot be copied: scrambled letters, or pictures |
| `lib/print-server.ts` | Page arranging, private photos and saved editions |
| `lib/sort.ts` | Categories, places and story grouping, without AI |
| `lib/check.ts` | Checks on figures, dates and names |
| `lib/analysis.ts` | AI instructions and answers |
| `lib/ai.ts` | Gemini, Groq backup and daily limits |
| `lib/collect.ts` | The news collection run |

## Signing in with Google (optional)

The button appears by itself once Google is on in Supabase.

1. In Google Cloud Console, create an OAuth client of type Web application. Under Authorised redirect URIs, add `https://YOUR_PROJECT_ID.supabase.co/auth/v1/callback`.
2. In Supabase, open Authentication, then the Google provider. Switch it on and paste the client ID and secret there. Do not put them in this repository.
3. In Supabase, under Authentication, URL Configuration, add `https://YOUR_APP_ADDRESS/auth/callback` to Redirect URLs.

Use the Google account whose email is in `01_setup.sql`. Any other account is refused.

# HoHo LLP Secret Santa (obviously, HoHoHo LLP)

A Christmas site for the articling class, styled like a law-firm website, with three parts:

1. **Wishlists**: each student files up to 10 items (with links and sizes) and a secret PIN.
2. **The draw**: the organizer runs one random loop through everyone, so nobody gets themselves and nobody simply swaps. Each student signs in with name + PIN to see their giftee and that person's list.
3. **Lowlight docket**: anonymous articling lowlights with "I felt that" reactions and a live ticker. Each one shows a reaction meme. It starts with 32 sample entries, which the organizer can delete. A floating **Share a lowlight** button on every page jumps straight to the posting box.

There are no frameworks and no npm dependencies. It's static HTML/CSS/JS in `public/` plus Vercel serverless functions in `api/`, with data stored in Upstash Redis.

## Deploy to Vercel

1. Push this folder to a GitHub repo, then in Vercel choose **Add New → Project** and import it. The defaults are fine: `vercel.json` already points the output at `public/`.
2. In the project, open **Storage**, create a free **Upstash for Redis** (or **Redis**) database, and click **Connect Project** for this project. Any of the variable names Vercel creates will work: `KV_REST_API_URL`/`KV_REST_API_TOKEN` (with or without a custom prefix), `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN`, or `REDIS_URL`. **Redeploy afterwards**, because variables only apply to new deployments.
   - Check it worked by opening `https://<your-site>/api/health`. It should say `"ok": true`. It lists only variable names, never secrets.
3. Under **Settings → Environment Variables**, add:
   | Name | Required | Value |
   |---|---|---|
   | `ADMIN_KEY` | yes | A long password for the organizer page (`/#admin`) |
   | `ROSTER` | recommended | Comma-separated class list, e.g. `Jane Doe, John Smith, ...`. Students then pick their name from a dropdown, which avoids typos and duplicates. |
   | `CLASS_SIZE` | no | Defaults to `24` |
   | `MIN_PARTICIPANTS` | no | Critical mass: the draw stays locked until this many wishlists are filed. Defaults to the full class (`CLASS_SIZE`). Set it lower, e.g. `22`, if a couple of people are opting out. |
4. Redeploy so the variables take effect.

## Customize

At the top of `public/app.js`, set the budget, the exchange date and time, and the wishlist deadline in `EVENT`.

## Memes

The meme images live in `public/memes/` and are listed in `public/memes.js`, where each one has keyword tags. Each starter lowlight has a hand-picked meme. New posts get a meme automatically by matching their text against the tags, and the poster can shuffle to another one or choose none. Visitors can switch memes off with the toggle on the docket page.

To add a meme:
1. Save it as `.webp` in `public/memes/`. Keep it under about 760px wide.
2. Add an entry to `window.MEMES` with an `id` (the filename), `alt` text and `tags`.

The raw `images/` folder isn't committed.

## Running the draw

1. Go to `https://<your-site>/#admin` and enter `ADMIN_KEY`.
2. The draw button stays locked until `MIN_PARTICIPANTS` wishlists are filed (all 24 by default), and the home and giftee pages show the progress. Once quorum is reached, click **Run the draw**. If someone never files, there's a deliberate two-click **Draw anyway** option. Everyone can then open their envelope under **Your Giftee**.
3. From the same page you can reset a forgotten PIN, remove a filing, undo or re-run the draw, and delete lowlights.

New sign-ups are blocked after the draw. To add a late student, undo the draw, have them file, and run it again. Everyone gets a new giftee when you do this.

## Local preview

```
npm run dev     # http://localhost:3000, organizer key: local-admin
```

This uses an in-memory store that resets when you restart it.

## Privacy notes

- PINs are stored hashed (scrypt), and the organizer page never shows who has whom.
- Anyone with direct access to the Redis database could read the pairings. Keep the Vercel project to the organizer.
- Lowlights store no name, email or IP. The "I felt that" button is limited to once per browser, not strictly per person.
- Encourage PINs longer than 4 digits. There's no lockout, so a short PIN could be guessed by a determined classmate.

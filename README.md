# HoHoHo LLP Secret Santa

A Christmas site for the articling class, styled like a law-firm website, with two parts:

1. **Wishlists**: each student files up to 10 items (with links and sizes) and a secret PIN.
2. **The draw**: the organizer runs one random loop through everyone, so nobody gets themselves and nobody simply swaps. Each student signs in with name + PIN to see their giftee and that person's list.

After the draw, the envelope page also has an **anonymous chat**: one thread with your giftee and one with your own Santa (shown as "🎅 Your Secret Santa"). The browser checks for new messages every 4 seconds while the tab is open (30 seconds in the background). It also shows unread badges, an unread count in the tab title, an optional chime ("🔔 Enable sounds") and optional desktop alerts. The server only ever sends "mine"/"theirs", never who the Santa is, and "Seen" receipts only go to the Santa. There are no push notifications while the site is closed. Re-running or undoing the draw clears all chats; an early first pass, completing it, or matching late filers keeps them.

Filing or loading a wishlist carries your name and PIN over to **Your Giftee**, so after the draw it opens your envelope without retyping.

There are no frameworks and no npm dependencies. It's static HTML/CSS/JS in `public/` plus Vercel serverless functions in `api/`, with data stored in Upstash Redis.

## Deploy to Vercel

1. Push this folder to a GitHub repo, then in Vercel choose **Add New → Project** and import it. The defaults are fine: `vercel.json` already points the output at `public/`.
2. In the project, open **Storage**, create a free **Upstash for Redis** (or **Redis**) database, and click **Connect Project** for this project. Any of the variable names Vercel creates will work: `KV_REST_API_URL`/`KV_REST_API_TOKEN` (with or without a custom prefix), `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN`, or `REDIS_URL`. **Redeploy afterwards**, because variables only apply to new deployments.
   - Check it worked by opening `https://<your-site>/api/health`. It should say `"ok": true`. It lists only variable names, never secrets.
3. Under **Settings → Environment Variables**, add:
   | Name | Required | Value |
   |---|---|---|
   | `ADMIN_KEY` | yes | A long password for the organizer page (`/#admin`) |
   | `ROSTER` | no | Comma-separated class list. Overrides the built-in list of 24 names in `api/_lib.js`. Students pick their name from a dropdown. |
   | `CLASS_SIZE` | no | Defaults to the number of names on the roster |
   | `MIN_PARTICIPANTS` | no | Critical mass: the draw stays locked until this many wishlists are filed. Defaults to the full class (`CLASS_SIZE`). Set it lower, e.g. `22`, if a couple of people are opting out. |
4. Redeploy so the variables take effect.

## Customize

At the top of `public/app.js`, set the budget, the exchange date and time, and the wishlist deadline in `EVENT`.

## Running the draw

1. Go to `https://<your-site>/#admin` and enter `ADMIN_KEY`.
2. The draw button stays locked until `MIN_PARTICIPANTS` wishlists are filed (all 24 by default), and the home and giftee pages show the progress. Once quorum is reached, click **Run the draw**. If someone never files, there's a deliberate two-click **Draw anyway** option. Everyone can then open their envelope under **Your Giftee**.
3. From the same page you can reset a forgotten PIN, remove a filing, and undo or re-run the draw.

**Early first pass.** Before quorum, the organizer page offers **Early first pass**: everyone filed so far except one gets a giftee right away (an open chain A → B → … → K). Nothing changes publicly: the site still shows the draw as pending, sign-ups stay open, and anyone not yet matched just sees "pending" on their envelope. Once all 24 have filed, click **Match the remaining** to close the loop through the late filers (K → late filers → A). Nobody's existing giftee changes. You can also complete it early with a two-click confirm.

**Late filers after a full draw.** Sign-ups stay open after the draw; late filers see "pending" on their envelope. When 3 or more are waiting, click **Match the remaining N (separate loop)** on the organizer page: they form their own loop, and nobody already matched changes. (Fewer than 3 can't form a loop without someone drawing themselves or a straight swap.)

## Local preview

```
npm run dev     # http://localhost:3000, organizer key: local-admin
```

This uses an in-memory store that resets when you restart it.

## Privacy notes

- PINs are stored hashed (scrypt), and the organizer page never shows who has whom.
- Anyone with direct access to the Redis database could read the pairings. Keep the Vercel project to the organizer.
- Encourage PINs longer than 4 digits. There's no lockout, so a short PIN could be guessed by a determined classmate.

# Articling Class Secret Santa

A Christmas site for the articling class, styled like a law-firm website, with three parts:

1. **Wishlists**: each student files up to 10 items (with links and sizes) and a secret PIN.
2. **The draw**: the organizer runs one random loop through everyone, so nobody gets themselves and nobody simply swaps. Each student signs in with name + PIN to see their giftee and that person's list.
3. **Lowlight docket**: anonymous articling lowlights with "I felt that" reactions and a live ticker. It starts with 22 sample entries, which the organizer can delete.

There are no frameworks and no npm dependencies. It's static HTML/CSS/JS in `public/` plus Vercel serverless functions in `api/`, with data stored in Upstash Redis.

## Deploy to Vercel

1. Push this folder to a GitHub repo, then in Vercel choose **Add New → Project** and import it. The defaults are fine: `vercel.json` already points the output at `public/`.
2. In the project, open **Storage → Create / Connect → Upstash (Redis)**, create a free database and connect it to the project. This sets `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically.
3. Under **Settings → Environment Variables**, add:
   | Name | Required | Value |
   |---|---|---|
   | `ADMIN_KEY` | yes | A long password for the organizer page (`/#admin`) |
   | `ROSTER` | recommended | Comma-separated class list, e.g. `Jane Doe, John Smith, ...`. Students then pick their name from a dropdown, which avoids typos and duplicates. |
   | `CLASS_SIZE` | no | Defaults to `24` |
4. Redeploy so the variables take effect.

## Customize

At the top of `public/app.js`, set the budget, the exchange date and time, and the wishlist deadline in `EVENT`.

## Running the draw

1. Go to `https://<your-site>/#admin` and enter `ADMIN_KEY`.
2. Once everyone has filed, click **Run the draw**. Everyone can then open their envelope under **Your Giftee**.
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

const crypto = require('crypto');
const { KEYS, store, cleanText, body, send, route } = require('./_lib');

const CATEGORIES = ['Drafting', 'Email', 'Billing', 'Court', 'Diligence', 'Partners', 'Tech', 'Other'];

// Starter entries so the docket isn't empty on day one. The organizer can delete any of them.
// Listed newest first: the first one leads the docket and the ticker.
const SEEDS = [
  ['Partners', 'Got so drunk at the Christmas party that I told a partner I would steal his suit if it fit me. He has worn a different suit every day since.'],
  ['Other', 'Accidentally called an OWT "mommy." Out loud. In the middle of the floor.'],
  ['Email', 'Wrote "Please see attached." Nothing was attached. Sent "Apologies, please see attached." Also nothing attached.'],
  ['Tech', 'Fought the printer for 40 minutes over a 300-page binder. It had been printing to the 22nd floor the whole time. The 22nd floor has questions.'],
  ['Billing', 'Docketed 0.1 to read an email asking us to stop docketing 0.1s for reading emails.'],
  ['Partners', 'A partner said "pull the file." I pulled the file. They meant one case. I wheeled six bankers boxes into their office.'],
  ['Email', 'Signed off an email to a partner with "Love,". Muscle memory from texting my mom.'],
  ['Diligence', 'Spent two days on the corporate search summary. Every search was in Ontario. The target is a federal corporation.'],
  ['Court', 'Lined up for 35 minutes to file at the wrong courthouse. Found out when I reached the front.'],
  ['Partners', 'Introduced myself to a partner at the holiday party. They supervised my summer.'],
  ['Billing', 'Docketed 2.3 hours as "considering file." It came back from billing with one comment: "Considering what?"'],
  ['Tech', 'Thought I was muted while explaining to my cat that the call "could have been an email." I was not muted.'],
  ['Drafting', 'Sent "Final." Then "Final FINAL." Then "FINAL v7 (USE THIS ONE)." The client signed v3.'],
  ['Email', 'Put "URGENT" in a subject line. The reply came three days later: "Was it?"'],
  ['Other', 'Replied to the firm-wide "whose lunch is in the 14th floor fridge" email to say it was mine. It was a reply-all. It was not my lunch.'],
  ['Partners', 'A partner asked for "that case from the 80s." I came back with 80 cases.'],
  ['Drafting', 'Spent an hour fixing the table of contents. Word undid it when I hit save. I have made my peace with this.'],
  ['Email', 'Set my out-of-office for "the holidays." I forgot to turn it off. It replied to the partner on January 9th.'],
  ['Diligence', 'Built a beautiful index of the data room. It was the index for a different deal.'],
  ['Court', 'Read the motion date off the wrong endorsement and showed up a week early. The courtroom was lovely and very empty.'],
  ['Partners', 'My memo was called "a good start." It was the final version. It had been through four reviews.'],
  ['Tech', 'Shared my whole screen on a client call instead of the one document. My open tabs included "what is a tickler system."'],
  ['Email', 'Typed "Michael" and let autocomplete pick. There are eleven Michaels at the firm. I have now met three of them.'],
  ['Other', 'Left my security pass at my desk to grab a coffee. Spent 25 minutes in the stairwell learning that every door only opens one way.'],
  ['Billing', 'Docketed 3.4 hours to the wrong matter number. One digit off. The client\'s accountant caught it before we did.'],
  ['Drafting', 'Cited the dissent. Confidently. In bold.'],
  ['Partners', 'Stayed until 11 p.m. on a Saturday so the partner would see me working. The partner was in Mexico.'],
  ['Other', 'Booked the boardroom for the closing. Right room, right time, right date. Wrong year.'],
  ['Email', 'Replied "Thanks!" to a partner\'s email that only said "See me."'],
  ['Tech', 'Hit Save instead of Save As on the firm precedent. Our go-to share purchase agreement now belongs to a dental practice in Oshawa.'],
  ['Diligence', 'Read all 90 pages of a lease for diligence. The question was about the renewal option. It was on page 3.'],
  ['Partners', 'A partner said "no rush." I believed them. There was a rush.'],
  ['Other', 'Ate a sandwich off the boardroom tray. It was for the client meeting starting in five minutes.'],
  ['Drafting', 'Find-and-replaced "Art" (the client\'s first name) with "Arthur." The agreement now refers to "state of the arthur technology."'],
];

async function seedBatch(flag, batch, prefix, startIndex, spacingHours, offsetHours) {
  if (await store.get(flag)) return;
  const now = Date.now();
  await Promise.all(
    batch.map(([category, text], i) => {
      const id = `${prefix}${startIndex + i}`;
      const ts = new Date(now - (offsetHours + i * spacingHours) * 3600 * 1000).toISOString();
      return Promise.all([
        store.hset(KEYS.lowlights, id, JSON.stringify({ id, category, text, ts, seed: true })),
        store.hset(KEYS.felt, id, String(2 + ((i * 5 + startIndex) % 19))),
      ]);
    })
  );
  await store.set(flag, '1');
}

async function ensureSeeded() {
  const flag = KEYS.seeded + ':v3';
  if (await store.get(flag)) return;
  // Clear starter entries from earlier versions; posts by real people are kept.
  const raw = (await store.hgetall(KEYS.lowlights)) || {};
  const old = Object.entries(raw).filter(([, v]) => { try { return JSON.parse(v).seed; } catch (_) { return false; } });
  await Promise.all(old.map(([k]) => Promise.all([store.hdel(KEYS.lowlights, k), store.hdel(KEYS.felt, k)])));
  await seedBatch(flag, SEEDS, 'seed-', 1, 6, 2);
}
module.exports = route(async (req, res) => {
  if (req.method === 'GET') {
    await ensureSeeded();
    const [raw, felt] = await Promise.all([store.hgetall(KEYS.lowlights), store.hgetall(KEYS.felt)]);
    const list = Object.values(raw)
      .map((v) => {
        try {
          const o = JSON.parse(v);
          return { id: o.id, category: o.category, text: o.text, ts: o.ts, meme: o.meme || null, felt: Number(felt[o.id] || 0) };
        } catch (_) {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => (a.ts < b.ts ? 1 : -1));
    return send(res, 200, { categories: CATEGORIES, lowlights: list });
  }

  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const b = body(req);

  if (b.action === 'felt') {
    const id = String(b.id || '');
    if (!(await store.hget(KEYS.lowlights, id))) return send(res, 404, { error: 'Not found' });
    const n = await store.hincrby(KEYS.felt, id, b.undo ? -1 : 1);
    return send(res, 200, { felt: Math.max(0, Number(n)) });
  }

  const text = cleanText(b.text, 500).trim();
  if (text.length < 10) return send(res, 400, { error: 'Give us a little more detail (at least 10 characters).' });
  const category = CATEGORIES.includes(b.category) ? b.category : 'Other';
  const id = crypto.randomBytes(6).toString('hex');
  const meme = /^[a-z0-9-]{1,40}$/.test(String(b.meme || '')) ? b.meme : null;
  const entry = { id, category, text, meme, ts: new Date().toISOString() };
  await store.hset(KEYS.lowlights, id, JSON.stringify(entry));
  return send(res, 201, { lowlight: { ...entry, felt: 0 } });
});

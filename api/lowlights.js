const crypto = require('crypto');
const { KEYS, store, cleanText, body, send, route } = require('./_lib');

const CATEGORIES = ['Drafting', 'Email', 'Billing', 'Court', 'Diligence', 'Partners', 'Tech', 'Other'];

// Starter entries so the docket isn't empty on day one. The organizer can delete any of them.
const SEEDS = [
  ['Drafting', 'Sent my draft to a senior lawyer, who sent it straight to the client. I was so proud. The client promptly fired us.'],
  ['Email', 'Replied-all to a 40-person deal list with "lol is he serious". He was serious. He was also on the list.'],
  ['Drafting', 'Spent 11 hours on a research memo that concluded "it depends." The partner said, "I know."'],
  ['Billing', 'Docketed 0.1 to read an email asking us to stop docketing 0.1s for reading emails.'],
  ['Drafting', 'Hit "Accept All Changes" on the redline. Not our redline. Theirs.'],
  ['Partners', 'Introduced myself to the managing partner in the elevator. For the third time. They were very gracious about it. The second and third times, less so.'],
  ['Court', 'Got to the filing counter at 4:58. The registry clock said 5:01. The registry clock always wins.'],
  ['Email', 'Called the client by the opposing party\'s name for an entire 45-minute call. Nobody corrected me until the follow-up email.'],
  ['Diligence', 'Flagged in my diligence memo that the target had been dissolved since 2014. Big moment. I was looking at the wrong numbered company.'],
  ['Drafting', 'Find-and-replaced "Art" (the client\'s first name) with "Arthur." The agreement now refers to "state of the arthur technology."'],
  ['Billing', 'Docketed 2.3 hours as "considering file." It came back from billing with one comment: "Considering what?"'],
  ['Tech', 'Thought I was muted while explaining to my cat that the call "could have been an email." I was not muted. The cat was not on the call.'],
  ['Drafting', 'Sent "Final." Then "Final FINAL." Then "FINAL v7 (USE THIS ONE)." The client signed v3.'],
  ['Partners', 'A partner asked for "that case from the 80s." I came back with 80 cases.'],
  ['Court', 'Found the perfect case for our factum. So did opposing counsel. It had been overturned in 2019.'],
  ['Partners', 'My memo was called "a good start." It was the final version. It had been through four reviews.'],
  ['Tech', 'Printed a 600-page closing book single-sided, and the stapler jammed on page 3. Records has not spoken to me since.'],
  ['Other', 'Booked a boardroom for the closing. Right date, right time, right floor. Wrong city.'],
  ['Email', 'Got a "quick question" at 6:47 p.m. on a Friday. It was not quick. It was not a question. It was a factum.'],
  ['Diligence', 'Ran a data room review for three days before realizing I had been given view-only access to the vendor\'s holiday party photos folder.'],
  ['Other', 'Commissioned an affidavit with total confidence, then remembered I was not a commissioner yet.'],
  ['Email', 'Set my out-of-office for "the holidays." I forgot to turn it off. It replied to the partner on January 9th.'],
];

// Second batch, inspired by the classic junior-lawyer confessions that circulate online.
// Kept as its own batch so it's added to a database that already has the first batch.
const SEEDS_V2 = [
  ['Email', 'Forwarded a brutal critique of another firm\'s memo to two students as a "what not to do" example. Autocomplete picked the recipient. It went to the other firm.'],
  ['Diligence', 'Nodded confidently when the senior said "just send them the VDR pack." I did not know what that meant. The bidder now has everything. Including our valuations.'],
  ['Court', 'Showed up to court without my gown. The judge politely could not hear me for twenty minutes. My solution was to talk louder.'],
  ['Tech', 'Sent a "you are the GOAT" GIF meant for my seatmate to the client on Teams. The client wrote back: "Thank you, that means a lot."'],
  ['Partners', 'Spent the whole networking reception giving a kind older gentleman tips on surviving the summer program. He chairs the firm.'],
  ['Other', 'Left the folder of signed originals on top of the recycling bin "just for the night." Facilities was extremely efficient that night.'],
  ['Drafting', 'Left a margin comment that said "is this argument even real??" and sent the draft to opposing counsel. They agreed it was not.'],
  ['Billing', 'Docketed 3.4 hours to the wrong client. The wrong client paid it. Accounts receivable has never been more confused.'],
  ['Court', 'Called the judge "Your Worship" in Superior Court, corrected myself to "Your Majesty," and then simply stopped talking.'],
  ['Email', 'Asked a senior counsel at another firm for "a quick no-names view" on a niche point. He replied-all to my principal. His firm acts for the other side.'],
  ['Email', 'Sent the confidential draft to the client with the similar-sounding name. Both clients found it very interesting.'],
  ['Drafting', 'Misspelled the client\'s name in the closing agenda, every share certificate, and the minute book. Consistently, at least.'],
  ['Tech', 'Joined my first virtual hearing with my niece\'s kitten filter still on. The first thing I said on the record was "I am not a cat."'],
  ['Other', 'Couriered the whole file, privileged notes included, to opposing counsel with a two-line cover letter. A senior associate chased the courier van down Bay Street.'],
  ['Court', 'Won my first motion. Stood up to say thank you and accidentally re-argued it. Lost on costs.'],
  ['Partners', 'Waited three weeks for feedback on my research memo. It came back with one comment on page one: "See me."'],
  ['Partners', 'Stayed until 11 p.m. on a Saturday so the partner would see me working. The partner was in Mexico.'],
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
  // First seed of each batch is the most recent, so it leads the docket and the ticker.
  await seedBatch(KEYS.seeded, SEEDS, 'seed-', 1, 7, 7);
  await seedBatch(KEYS.seeded + ':v2', SEEDS_V2, 'seed-', SEEDS.length + 1, 9, 2);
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

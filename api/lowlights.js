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

async function ensureSeeded() {
  if (await store.get(KEYS.seeded)) return;
  // First seed is the most recent, so it leads the docket and the ticker.
  const now = Date.now();
  await Promise.all(
    SEEDS.map(([category, text], i) =>
      store.hset(
        KEYS.lowlights,
        `seed-${i + 1}`,
        JSON.stringify({ id: `seed-${i + 1}`, category, text, ts: new Date(now - (i + 1) * 3600 * 1000 * 7).toISOString(), seed: true })
      )
    )
  );
  await Promise.all(
    SEEDS.map((_, i) => store.hset(KEYS.felt, `seed-${i + 1}`, String(3 + ((i * 7) % 17))))
  );
  await store.set(KEYS.seeded, '1');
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

const { KEYS, store, ROSTER, keyFor, checkPin, sessionToken, getDraw, body, send, route } = require('./_lib');

// POST { name, pin } -> the student's giftee and that giftee's wishlist.
module.exports = route(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const b = body(req);
  const key = keyFor(b.name);
  const raw = key ? await store.hget(KEYS.students, key) : null;
  if (!raw) return send(res, 404, { error: 'No wishlist on file under that name. Submit yours first.' });
  const me = JSON.parse(raw);
  if (!checkPin(me, b.pin)) return send(res, 403, { error: 'Incorrect PIN. Objection sustained.' });

  const view = await envelopeFor(key, await getDraw());
  if (view.giftee) view.token = sessionToken(key, me); // for the chat
  return send(res, 200, view);
});

// What this person's envelope holds. Also used by the organizer's master view.
async function envelopeFor(key, draw) {
  if (!draw) return { drawn: false };

  const gifteeKey = draw.pairs[key];
  if (!gifteeKey) return { drawn: false }; // not matched yet: shows as pending
  const gRaw = await store.hget(KEYS.students, gifteeKey);
  if (!gRaw) {
    // Matched ahead of time with someone who hasn't filed yet: show the name now, the list once it's in.
    const name = ROSTER.find((r) => keyFor(r) === gifteeKey);
    if (!name) return { drawn: true, missing: true };
    return { drawn: true, giftee: { name, items: [], note: '', updatedAt: null, unfiled: true } };
  }
  const g = JSON.parse(gRaw);
  return {
    drawn: true,
    giftee: { name: g.name, items: g.items, note: g.note, updatedAt: g.updatedAt },
  };
}

module.exports.envelopeFor = envelopeFor;

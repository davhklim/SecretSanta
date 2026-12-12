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

  const draw = await getDraw();
  if (!draw) return send(res, 200, { drawn: false });

  const gifteeKey = draw.pairs[key];
  if (!gifteeKey) return send(res, 200, { drawn: false }); // not matched yet: shows as pending
  const gRaw = await store.hget(KEYS.students, gifteeKey);
  if (!gRaw) {
    // Matched ahead of time with someone who hasn't filed yet: show the name now, the list once it's in.
    const name = ROSTER.find((r) => keyFor(r) === gifteeKey);
    if (!name) return send(res, 200, { drawn: true, missing: true });
    return send(res, 200, { drawn: true, token: sessionToken(key, me), giftee: { name, items: [], note: '', updatedAt: null, unfiled: true } });
  }
  const g = JSON.parse(gRaw);
  return send(res, 200, {
    drawn: true,
    token: sessionToken(key, me), // for the chat
    giftee: { name: g.name, items: g.items, note: g.note, updatedAt: g.updatedAt },
  });
});

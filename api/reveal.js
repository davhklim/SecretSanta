const { KEYS, store, keyFor, checkPin, getDraw, body, send, route } = require('./_lib');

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
  if (!gifteeKey && draw.partial) return send(res, 200, { drawn: false }); // not matched yet: looks like no draw
  if (!gifteeKey) {
    return send(res, 200, { drawn: true, missing: true });
  }
  const gRaw = await store.hget(KEYS.students, gifteeKey);
  if (!gRaw) return send(res, 200, { drawn: true, missing: true });
  const g = JSON.parse(gRaw);
  return send(res, 200, {
    drawn: true,
    giftee: { name: g.name, items: g.items, note: g.note, updatedAt: g.updatedAt },
  });
});

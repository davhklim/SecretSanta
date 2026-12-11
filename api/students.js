const {
  KEYS, store, CLASS_SIZE, MIN_PARTICIPANTS, ROSTER, keyFor, cleanText, hashPin, newSalt, checkPin,
  getStudents, getDraw, body, send, route,
} = require('./_lib');

const MAX_ITEMS = 10;

function cleanItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .slice(0, MAX_ITEMS)
    .map((it) => {
      let link = cleanText(it && it.link, 500).trim();
      if (link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
      return {
        title: cleanText(it && it.title, 120).trim(),
        link,
        detail: cleanText(it && it.detail, 200).trim(),
      };
    })
    .filter((it) => it.title);
}

function publicWishlist(s) {
  return { name: s.name, items: s.items, note: s.note, updatedAt: s.updatedAt };
}

module.exports = route(async (req, res) => {
  if (req.method === 'GET') {
    const students = await getStudents();
    const draw = await getDraw();
    return send(res, 200, {
      classSize: CLASS_SIZE,
      minForDraw: MIN_PARTICIPANTS,
      roster: ROSTER,
      drawn: Boolean(draw && !draw.partial), // an early first pass stays invisible to the public
      drawnAt: draw && !draw.partial ? draw.drawnAt : null,
      filed: Object.keys(students).length, // a tally only: who has filed is not public
    });
  }

  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });

  const b = body(req);
  const name = cleanText(b.name, 60).trim();
  const pin = String(b.pin || '');
  const key = keyFor(name);
  if (!name) return send(res, 400, { error: 'Please enter your name.' });
  if (pin.length < 4) return send(res, 400, { error: 'Your secret PIN must be at least 4 characters.' });

  if (ROSTER.length && !ROSTER.some((r) => keyFor(r) === key)) {
    return send(res, 400, { error: 'That name is not on the class roster. Pick your name from the list.' });
  }

  const existingRaw = await store.hget(KEYS.students, key);
  const existing = existingRaw ? JSON.parse(existingRaw) : null;

  if (b.action === 'load') {
    if (!existing) return send(res, 404, { error: 'No wishlist on file under that name yet.' });
    if (!checkPin(existing, pin)) return send(res, 403, { error: 'Incorrect PIN. Objection sustained.' });
    return send(res, 200, { wishlist: publicWishlist(existing) });
  }

  // save
  const items = cleanItems(b.items);
  if (!items.length) return send(res, 400, { error: 'Add at least one item. Even "a nap" counts.' });
  const note = cleanText(b.note, 600).trim();

  if (existing) {
    if (!checkPin(existing, pin)) {
      return send(res, 403, {
        error: 'A wishlist already exists under that name and the PIN does not match. Ask the organizer to reset it if needed.',
      });
    }
    existing.items = items;
    existing.note = note;
    existing.updatedAt = new Date().toISOString();
    await store.hset(KEYS.students, key, JSON.stringify(existing));
    return send(res, 200, { ok: true, updated: true, wishlist: publicWishlist(existing) });
  }

  const draw = await getDraw();
  if (draw && !draw.partial) {
    return send(res, 409, { error: 'The draw has already happened. Ask the organizer to add you and re-run it.' });
  }
  const students = await getStudents();
  if (Object.keys(students).length >= CLASS_SIZE) {
    return send(res, 409, { error: `All ${CLASS_SIZE} spots are taken. Check the spelling of your name if you already signed up.` });
  }

  const salt = newSalt();
  const display = ROSTER.find((r) => keyFor(r) === key) || name;
  const student = {
    name: display,
    salt,
    pinHash: hashPin(pin, salt),
    items,
    note,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await store.hset(KEYS.students, key, JSON.stringify(student));
  return send(res, 201, { ok: true, created: true, wishlist: publicWishlist(student) });
});

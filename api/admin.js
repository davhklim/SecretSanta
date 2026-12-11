const crypto = require('crypto');
const {
  KEYS, store, CLASS_SIZE, MIN_PARTICIPANTS, keyFor, hashPin, newSalt, isAdmin, getStudents, getDraw, body, send, route,
} = require('./_lib');

// Builds one big gift-giving loop: A -> B -> C -> ... -> A.
// Nobody draws themselves and no two people simply swap gifts.
function makePairs(keys) {
  const a = keys.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  const pairs = {};
  a.forEach((k, i) => {
    pairs[k] = a[(i + 1) % a.length];
  });
  return pairs;
}

// All requests need the x-admin-key header to match the ADMIN_KEY env var.
// POST { action: 'status' | 'draw' | 'undraw' | 'removeStudent' | 'resetPin' | 'deleteLowlight', ... }
module.exports = route(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!process.env.ADMIN_KEY) return send(res, 500, { error: 'ADMIN_KEY is not set in the environment.' });
  if (!isAdmin(req)) return send(res, 403, { error: 'Wrong organizer key.' });

  const b = body(req);
  const students = await getStudents();
  const draw = await getDraw();

  switch (b.action) {
    case 'status':
      return send(res, 200, {
        drawn: Boolean(draw),
        drawnAt: draw ? draw.drawnAt : null,
        classSize: CLASS_SIZE,
        minForDraw: MIN_PARTICIPANTS,
        students: Object.entries(students).map(([key, s]) => ({
          key,
          name: s.name,
          itemCount: s.items.length,
          inDraw: draw ? Boolean(draw.pairs[key]) : false,
        })),
      });

    case 'draw': {
      const keys = Object.keys(students);
      if (keys.length < 3) return send(res, 400, { error: 'You need at least 3 people for a draw.' });
      if (keys.length < MIN_PARTICIPANTS && !b.override) {
        return send(res, 409, {
          error: `Quorum not met: ${keys.length} of ${CLASS_SIZE} filed. The draw unlocks at ${MIN_PARTICIPANTS}.`,
        });
      }
      if (draw && !b.force) return send(res, 409, { error: 'A draw already exists. Undo it first or confirm a re-draw.' });
      const next = { drawnAt: new Date().toISOString(), pairs: makePairs(keys) };
      await store.set(KEYS.draw, JSON.stringify(next));
      return send(res, 200, { ok: true, count: keys.length });
    }

    case 'undraw':
      await store.del(KEYS.draw);
      return send(res, 200, { ok: true });

    case 'removeStudent': {
      const key = keyFor(b.key || b.name);
      if (!students[key]) return send(res, 404, { error: 'No such student.' });
      if (draw && draw.pairs[key]) {
        return send(res, 409, { error: 'That person is in the current draw. Undo the draw first.' });
      }
      await store.hdel(KEYS.students, key);
      return send(res, 200, { ok: true });
    }

    case 'resetPin': {
      const key = keyFor(b.key || b.name);
      const s = students[key];
      if (!s) return send(res, 404, { error: 'No such student.' });
      const pin = String(b.pin || '');
      if (pin.length < 4) return send(res, 400, { error: 'The new PIN must be at least 4 characters.' });
      s.salt = newSalt();
      s.pinHash = hashPin(pin, s.salt);
      await store.hset(KEYS.students, key, JSON.stringify(s));
      return send(res, 200, { ok: true });
    }

    case 'deleteLowlight':
      await store.hdel(KEYS.lowlights, String(b.id));
      await store.hdel(KEYS.felt, String(b.id));
      return send(res, 200, { ok: true });

    default:
      return send(res, 400, { error: 'Unknown action.' });
  }
});

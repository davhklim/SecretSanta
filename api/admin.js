const crypto = require('crypto');
const {
  KEYS, store, CLASS_SIZE, MIN_PARTICIPANTS, ROSTER, keyFor, hashPin, newSalt, isAdmin, isMaster, getStudents, getDraw, inDraw, clearChat, threadKey, body, send,
  route,
} = require('./_lib');
const { envelopeFor } = require('./reveal');
const { chatFor } = require('./chat');

// Builds one big gift-giving loop: A -> B -> C -> ... -> A.
// Nobody draws themselves and no two people simply swap gifts.
function shuffle(keys) {
  const a = keys.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makePairs(keys) {
  const a = shuffle(keys);
  const pairs = {};
  a.forEach((k, i) => {
    pairs[k] = a[(i + 1) % a.length];
  });
  return pairs;
}

// Early first pass: an open chain A -> B -> ... -> K. Everyone but K has a giftee; nobody has A yet.
// Completing it later runs K -> late1 -> ... -> lateN -> A, so no early assignment ever changes.
function makeChain(keys) {
  const a = shuffle(keys);
  const pairs = {};
  for (let i = 0; i < a.length - 1; i++) pairs[a[i]] = a[i + 1];
  return { pairs, head: a[0], tail: a[a.length - 1] };
}

// Roster names with no place in a completed draw, whether or not they have filed.
function lastOut(draw) {
  return draw && !draw.partial ? ROSTER.filter((n) => !inDraw(draw, keyFor(n))) : [];
}

// All requests need the x-admin-key header to match the ADMIN_KEY env var.
// POST { action: 'status' | 'draw' | 'earlyDraw' | 'completeDraw' | 'matchRemaining' | 'spliceRemaining' | 'pairLast' | 'undraw' | 'removeStudent' | 'resetPin', ... }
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
        ...(isMaster(req) ? { master: true } : {}),
        drawn: Boolean(draw),
        drawnAt: draw ? draw.drawnAt : null,
        partial: Boolean(draw && draw.partial),
        leftOut: lastOut(draw),
        classSize: CLASS_SIZE,
        minForDraw: MIN_PARTICIPANTS,
        students: Object.entries(students).map(([key, s]) => ({
          key,
          name: s.name,
          itemCount: s.items.length,
          inDraw: inDraw(draw, key),
        })),
      });

    // Master key only, view-only: one person's screen exactly as the site builds it for them.
    case 'persona': {
      if (!isMaster(req)) return send(res, 400, { error: 'Unknown action.' });
      const key = keyFor(b.key);
      const name = (students[key] && students[key].name) || ROSTER.find((r) => keyFor(r) === key);
      if (!name) return send(res, 404, { error: 'No such student.' });
      const santaKey = draw && Object.keys(draw.pairs).find((k) => draw.pairs[k] === key);
      const me = students[key];
      return send(res, 200, {
        key,
        name,
        filed: Boolean(me),
        wishlist: me ? { items: me.items, note: me.note, updatedAt: me.updatedAt } : null,
        santa: santaKey ? { key: santaKey, name: (students[santaKey] && students[santaKey].name) || ROSTER.find((r) => keyFor(r) === santaKey) || santaKey } : null,
        envelope: me ? await envelopeFor(key, draw) : null,
        chat: me ? await chatFor(key, draw) : null,
      });
    }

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
      await clearChat(draw); // new pairs, fresh threads
      return send(res, 200, { ok: true, count: keys.length });
    }

    case 'earlyDraw': {
      const keys = Object.keys(students);
      if (keys.length < 3) return send(res, 400, { error: 'You need at least 3 people for an early draw.' });
      if (draw) return send(res, 409, { error: 'A draw already exists. Undo it first.' });
      const chain = makeChain(keys);
      const next = { drawnAt: new Date().toISOString(), partial: true, ...chain };
      await store.set(KEYS.draw, JSON.stringify(next));
      await clearChat(draw);
      return send(res, 200, { ok: true, count: keys.length - 1 });
    }

    case 'completeDraw': {
      if (!draw || !draw.partial) return send(res, 409, { error: 'There is no early draw to complete.' });
      const keys = Object.keys(students);
      if (keys.length < CLASS_SIZE && !b.override) {
        return send(res, 409, { error: `Only ${keys.length} of ${CLASS_SIZE} filed. Confirm to complete the draw anyway.` });
      }
      if (!students[draw.head] || !students[draw.tail]) {
        return send(res, 409, { error: 'Someone in the early draw is no longer on file. Undo the draw and run it again.' });
      }
      const late = shuffle(keys.filter((k) => !inDraw(draw, k)));
      const order = [draw.tail, ...late, draw.head];
      const pairs = { ...draw.pairs };
      for (let i = 0; i < order.length - 1; i++) pairs[order[i]] = order[i + 1];
      const next = { drawnAt: draw.drawnAt, completedAt: new Date().toISOString(), pairs };
      await store.set(KEYS.draw, JSON.stringify(next)); // existing question threads are kept
      return send(res, 200, { ok: true, count: late.length + 1 });
    }

    // After a full draw: everyone filed but not yet matched gets their own separate loop.
    // Nobody already in the draw changes. A loop needs 3+ so nobody draws themselves or simply swaps.
    case 'matchRemaining': {
      if (!draw || draw.partial) return send(res, 409, { error: 'Complete the draw first.' });
      const late = Object.keys(students).filter((k) => !inDraw(draw, k));
      if (late.length < 3) {
        return send(res, 409, { error: `Only ${late.length} unmatched. A separate loop needs at least 3 so nobody draws themselves or simply swaps.` });
      }
      const pairs = { ...draw.pairs, ...makePairs(late) };
      const rounds = (draw.rounds || []).concat({ at: new Date().toISOString(), count: late.length });
      await store.set(KEYS.draw, JSON.stringify({ ...draw, pairs, rounds })); // existing question threads are kept
      return send(res, 200, { ok: true, count: late.length });
    }

    // For 1-2 late filers (too few for their own loop): split one existing pair X -> Y into X -> late... -> Y.
    // Only X's giftee changes. b.via picks X; otherwise a random Santa who hasn't chatted with their giftee yet.
    case 'spliceRemaining': {
      if (!draw || draw.partial) return send(res, 409, { error: 'Complete the draw first.' });
      const late = shuffle(Object.keys(students).filter((k) => !inDraw(draw, k)));
      if (!late.length) return send(res, 409, { error: 'Everyone is already matched.' });
      let via = b.via ? keyFor(b.via) : '';
      if (via && !draw.pairs[via]) return send(res, 400, { error: 'That person is not in the draw.' });
      if (!via) {
        const santas = Object.keys(draw.pairs);
        const quiet = [];
        for (const k of santas) if ((await store.llen(KEYS.chat + threadKey(k, draw.pairs[k]))) === 0) quiet.push(k);
        const pool = quiet.length ? quiet : santas;
        via = pool[crypto.randomInt(pool.length)];
      }
      const oldGiftee = draw.pairs[via];
      const order = [via, ...late, oldGiftee];
      const pairs = { ...draw.pairs };
      for (let i = 0; i < order.length - 1; i++) pairs[order[i]] = order[i + 1];
      const rounds = (draw.rounds || []).concat({ at: new Date().toISOString(), count: late.length, spliced: true });
      await store.set(KEYS.draw, JSON.stringify({ ...draw, pairs, rounds })); // chats are kept
      return send(res, 200, { ok: true, count: late.length, changed: students[via] ? students[via].name : via });
    }

    // The last two people on the roster get each other, even before they file: each sees their giftee as soon
    // as their own wishlist is in. The site never tells either of them who their Santa is.
    case 'pairLast': {
      if (!draw || draw.partial) return send(res, 409, { error: 'Complete the draw first.' });
      const left = lastOut(draw);
      if (left.length !== 2) return send(res, 409, { error: `This needs exactly 2 unmatched people; there are ${left.length}.` });
      const [x, y] = left.map(keyFor);
      const pairs = { ...draw.pairs, [x]: y, [y]: x };
      const rounds = (draw.rounds || []).concat({ at: new Date().toISOString(), count: 2, paired: true });
      await store.set(KEYS.draw, JSON.stringify({ ...draw, pairs, rounds })); // chats are kept
      return send(res, 200, { ok: true, count: 2, names: left });
    }

    case 'undraw':
      await store.del(KEYS.draw);
      await clearChat(draw);
      return send(res, 200, { ok: true });

    case 'removeStudent': {
      const key = keyFor(b.key || b.name);
      if (!students[key]) return send(res, 404, { error: 'No such student.' });
      if (inDraw(draw, key)) {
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

    default:
      return send(res, 400, { error: 'Unknown action.' });
  }
});

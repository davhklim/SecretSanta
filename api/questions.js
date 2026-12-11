const crypto = require('crypto');
const { KEYS, store, keyFor, cleanText, checkPin, getDraw, body, send, route } = require('./_lib');

// Anonymous questions between a Santa and their giftee.
// POST { name, pin, action: 'list' | 'ask' | 'answer', text?, id? }
// One thread per Santa -> giftee pair, so a re-draw starts fresh threads.
const MAX_LEN = 300;
const MAX_QUESTIONS = 30;
const threadKey = (santa, giftee) => `${santa}>${giftee}`;

async function getThread(field) {
  const raw = await store.hget(KEYS.questions, field);
  try {
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

module.exports = route(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const b = body(req);
  const me = keyFor(b.name);
  const raw = me ? await store.hget(KEYS.students, me) : null;
  if (!raw) return send(res, 404, { error: 'No wishlist on file under that name.' });
  if (!checkPin(JSON.parse(raw), b.pin)) return send(res, 403, { error: 'Incorrect PIN. Objection sustained.' });

  const draw = await getDraw();
  if (!draw) return send(res, 409, { error: 'Questions open once the draw is done.' });

  const giftee = draw.pairs[me];
  const santa = Object.keys(draw.pairs).find((k) => draw.pairs[k] === me);
  const askedField = giftee ? threadKey(me, giftee) : null; // I am the Santa
  const receivedField = santa ? threadKey(santa, me) : null; // I am the giftee

  if (b.action === 'ask') {
    if (!askedField) return send(res, 409, { error: "You don't have a giftee in this draw." });
    const text = cleanText(b.text, MAX_LEN).trim();
    if (text.length < 2) return send(res, 400, { error: 'Type a question first.' });
    const thread = await getThread(askedField);
    if (thread.length >= MAX_QUESTIONS) return send(res, 409, { error: 'That is plenty of questions. Time to go shopping.' });
    thread.push({ id: crypto.randomBytes(6).toString('hex'), q: text, a: '', askedAt: new Date().toISOString(), answeredAt: null });
    await store.hset(KEYS.questions, askedField, JSON.stringify(thread));
  } else if (b.action === 'answer') {
    if (!receivedField) return send(res, 409, { error: "You don't have a Santa in this draw." });
    const thread = await getThread(receivedField);
    const item = thread.find((t) => t.id === b.id);
    if (!item) return send(res, 404, { error: 'That question is no longer on file.' });
    item.a = cleanText(b.text, MAX_LEN).trim();
    item.answeredAt = item.a ? new Date().toISOString() : null;
    await store.hset(KEYS.questions, receivedField, JSON.stringify(thread));
  } else if (b.action && b.action !== 'list') {
    return send(res, 400, { error: 'Unknown action.' });
  }

  return send(res, 200, {
    asked: askedField ? await getThread(askedField) : [],
    received: receivedField ? await getThread(receivedField) : [],
  });
});

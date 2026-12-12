const crypto = require('crypto');
const { KEYS, store, cleanText, checkSession, getDraw, threadKey, body, send, route } = require('./_lib');

// Anonymous Santa <-> giftee chat. Polled by the browser every few seconds.
// POST { token, action: 'sync' | 'send' | 'read', thread?: 'giftee' | 'santa', text?, cid? }
//   thread 'giftee' = the chat with the person I'm buying for (I'm their Santa)
//   thread 'santa'  = the chat with my Secret Santa (I'm their giftee)
// Anonymity: every message goes out as { mine: true|false }; the Santa's name or key is never sent to the giftee.
// Read receipts go one way only: the Santa sees when the giftee read, never the reverse.
const MAX_LEN = 500;
const MAX_MSGS = 300;

// Drops anything unreadable and any duplicate id (two first-time loads can migrate the same thread at once).
function parse(list) {
  const seen = new Set();
  return list
    .map((raw) => { try { return JSON.parse(raw); } catch (_) { return null; } })
    .filter((m) => m && !seen.has(m.id) && seen.add(m.id));
}

// Old Q&A threads are copied into the chat once per thread, before anything else touches it.
// The originals are never deleted, so nothing is lost even if a copy fails halfway; it is retried next time.
const migrated = new Set(); // per warm server instance, saves a lookup on every poll
async function ensureMigrated(field) {
  if (migrated.has(field)) return;
  const flag = `${field}|m`;
  if (await store.hget(KEYS.chatRead, flag)) return void migrated.add(field);
  const raw = await store.hget(KEYS.questions, field);
  let qs = [];
  try { qs = raw ? JSON.parse(raw) : []; } catch (_) {}
  if (qs.length) {
    const listKey = KEYS.chat + field;
    const have = new Set(parse(await store.lrange(listKey, 0, -1)).map((m) => m.id));
    const out = [];
    for (const q of qs) {
      if (!have.has(q.id + 'q')) out.push(JSON.stringify({ id: q.id + 'q', by: 's', t: q.q, at: q.askedAt }));
      if (q.a && !have.has(q.id + 'a')) out.push(JSON.stringify({ id: q.id + 'a', by: 'g', t: q.a, at: q.answeredAt || q.askedAt }));
    }
    if (out.length) await store.rpush(listKey, ...out);
    // The giftee already read every question they answered.
    const answered = qs.filter((q) => q.a).map((q) => q.answeredAt || q.askedAt).sort().pop();
    const myRead = (await store.hget(KEYS.chatRead, `${field}|g`)) || '';
    if (answered && answered > myRead) await store.hset(KEYS.chatRead, `${field}|g`, answered);
  }
  await store.hset(KEYS.chatRead, flag, new Date().toISOString());
  migrated.add(field);
}

async function loadThread(field, side) {
  const msgs = parse(await store.lrange(KEYS.chat + field, 0, -1)).sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0));
  const other = side === 's' ? 'g' : 's';
  const myRead = (await store.hget(KEYS.chatRead, `${field}|${side}`)) || '';
  const out = {
    msgs: msgs.map((m) => ({ id: m.id, mine: m.by === side, t: m.t, at: m.at })),
    unread: msgs.filter((m) => m.by === other && m.at > myRead).length,
  };
  if (side === 's') out.seenAt = (await store.hget(KEYS.chatRead, `${field}|g`)) || null;
  return out;
}

// The two threads a person can see, and which side of each they are on.
function threadsFor(me, draw) {
  const giftee = draw && draw.pairs[me];
  const santa = draw && Object.keys(draw.pairs).find((k) => draw.pairs[k] === me);
  return {
    giftee: giftee ? { field: threadKey(me, giftee), side: 's' } : null,
    santa: santa ? { field: threadKey(santa, me), side: 'g' } : null,
  };
}

// Both threads as this person sees them. Never marks anything read. Also used by the organizer's master view.
async function chatFor(me, draw) {
  const threads = threadsFor(me, draw);
  for (const th of Object.values(threads)) if (th) await ensureMigrated(th.field);
  const giftee = draw && draw.pairs[me];
  let gifteeName = null;
  if (giftee) {
    const g = await store.hget(KEYS.students, giftee);
    try { gifteeName = JSON.parse(g).name; } catch (_) {}
  }
  return {
    giftee: threads.giftee ? { name: gifteeName, ...(await loadThread(threads.giftee.field, 's')) } : null,
    santa: threads.santa ? await loadThread(threads.santa.field, 'g') : null,
  };
}

module.exports = route(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const b = body(req);
  const session = await checkSession(b.token);
  if (!session) return send(res, 403, { error: 'Please open your envelope again to chat.', signedOut: true });
  const me = session.key;

  const draw = await getDraw();
  const threads = threadsFor(me, draw);

  for (const th of Object.values(threads)) if (th) await ensureMigrated(th.field);

  if (b.action === 'send' || b.action === 'read') {
    const th = threads[b.thread];
    if (!th) return send(res, 409, { error: b.thread === 'santa' ? 'Your Secret Santa has not been assigned yet.' : 'You have no giftee yet.' });
    if (b.action === 'send') {
      const t = cleanText(b.text, MAX_LEN).trim();
      if (!t) return send(res, 400, { error: 'Type a message first.' });
      const listKey = KEYS.chat + th.field;
      if ((await store.llen(listKey)) >= MAX_MSGS) return send(res, 409, { error: 'This chat is full. Time to go shopping.' });
      const id = /^[a-z0-9]{6,24}$/i.test(b.cid || '') ? b.cid : crypto.randomBytes(8).toString('hex');
      const at = new Date().toISOString();
      await store.rpush(listKey, JSON.stringify({ id, by: th.side, t, at }));
      await store.hset(KEYS.chatRead, `${th.field}|${th.side}`, at); // sending counts as having read the thread
    } else {
      await store.hset(KEYS.chatRead, `${th.field}|${th.side}`, new Date().toISOString());
    }
  } else if (b.action && b.action !== 'sync') {
    return send(res, 400, { error: 'Unknown action.' });
  }

  return send(res, 200, await chatFor(me, draw));
});

module.exports.chatFor = chatFor;

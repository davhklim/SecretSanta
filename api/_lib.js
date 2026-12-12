// Shared helpers for the API routes. Files starting with "_" are not exposed as routes by Vercel.
const crypto = require('crypto');

const KEYS = {
  students: 'ss:students', // hash: key -> JSON student
  draw: 'ss:draw', // string: JSON { drawnAt, pairs: { santaKey: gifteeKey }, partial?, head?, tail? }
  questions: 'ss:questions', // legacy Q&A, migrated into chat on first read: 'santaKey>gifteeKey' -> JSON [{ id, q, a, askedAt, answeredAt }]
  chat: 'ss:chat:', // prefix: list per thread 'ss:chat:santaKey>gifteeKey' of JSON { id, by: 's'|'g', t, at }
  chatRead: 'ss:chatread', // hash: 'santaKey>gifteeKey|s' or '|g' -> ISO time that side last read the thread
};

/* ---------------- storage ---------------- */
// Works with whichever Redis Vercel connected:
//  1. Upstash / Vercel KV over REST: *KV_REST_API_URL + *KV_REST_API_TOKEN (any prefix),
//     or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN.
//  2. Any Redis over TCP: REDIS_URL / KV_URL (any prefix), e.g. Vercel's "Redis" integration.
//  3. Local development only: an in-memory store.

function findEnv(re) {
  const key = Object.keys(process.env).find((k) => re.test(k) && process.env[k]);
  return key ? { key, value: process.env[key] } : null;
}

const restUrl = findEnv(/(^|_)KV_REST_API_URL$/) || findEnv(/UPSTASH_REDIS_REST_URL$/);
const restToken = restUrl
  ? findEnv(new RegExp('^' + restUrl.key.replace(/URL$/, 'TOKEN') + '$')) ||
    findEnv(/(^|_)KV_REST_API_TOKEN$/) || findEnv(/UPSTASH_REDIS_REST_TOKEN$/)
  : null;
const tcpUrl = findEnv(/(^|_)REDIS_URL$/) || findEnv(/(^|_)KV_URL$/);

const MODE = restUrl && restToken ? 'rest' : tcpUrl ? 'tcp' : process.env.VERCEL ? 'missing' : 'memory';

let tcpClient;
function getTcp() {
  if (!tcpClient) {
    const { createClient } = require('redis');
    const c = createClient({
      url: tcpUrl.value,
      socket: { connectTimeout: 5000, reconnectStrategy: (n) => (n > 2 ? new Error('Redis unreachable') : 300) },
    });
    c.on('error', (e) => console.error('Redis error', e.message));
    tcpClient = c.connect().then(() => c).catch((e) => {
      tcpClient = null; // retry on the next request
      throw e;
    });
  }
  return tcpClient;
}

async function redis(command) {
  const cmd = command.map(String);
  if (MODE === 'rest') {
    const r = await fetch(restUrl.value, {
      method: 'POST',
      headers: { Authorization: `Bearer ${restToken.value}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cmd),
    });
    const data = await r.json();
    if (data.error) throw new Error(data.error);
    return data.result;
  }
  const c = await getTcp();
  return c.sendCommand(cmd);
}

// In-memory store for local development only (data is lost on restart).
const mem = globalThis.__ssMem || (globalThis.__ssMem = { strings: new Map(), hashes: new Map(), lists: new Map() });
function memHash(k) {
  if (!mem.hashes.has(k)) mem.hashes.set(k, new Map());
  return mem.hashes.get(k);
}

function storageReady() {
  return MODE !== 'missing';
}

const useRedis = () => MODE === 'rest' || MODE === 'tcp';

const store = {
  async get(k) {
    if (useRedis()) return redis(['GET', k]);
    return mem.strings.has(k) ? mem.strings.get(k) : null;
  },
  async set(k, v) {
    if (useRedis()) return redis(['SET', k, v]);
    mem.strings.set(k, v);
  },
  async del(k) {
    if (useRedis()) return redis(['DEL', k]);
    mem.strings.delete(k);
    mem.hashes.delete(k);
    mem.lists.delete(k);
  },
  async hgetall(k) {
    if (useRedis()) {
      const arr = (await redis(['HGETALL', k])) || [];
      if (!Array.isArray(arr)) return arr; // some clients already return an object
      const out = {};
      for (let i = 0; i < arr.length; i += 2) out[arr[i]] = arr[i + 1];
      return out;
    }
    return Object.fromEntries(memHash(k));
  },
  async hget(k, f) {
    if (useRedis()) return redis(['HGET', k, f]);
    const v = memHash(k).get(f);
    return v === undefined ? null : v;
  },
  async hset(k, f, v) {
    if (useRedis()) return redis(['HSET', k, f, v]);
    memHash(k).set(f, v);
  },
  async hdel(k, f) {
    if (useRedis()) return Number(await redis(['HDEL', k, f]));
    return memHash(k).delete(f) ? 1 : 0;
  },
  async rpush(k, ...vals) {
    if (useRedis()) return Number(await redis(['RPUSH', k, ...vals]));
    const l = mem.lists.get(k) || [];
    l.push(...vals.map(String));
    mem.lists.set(k, l);
    return l.length;
  },
  async lrange(k, a, b) {
    if (useRedis()) return (await redis(['LRANGE', k, a, b])) || [];
    const l = mem.lists.get(k) || [];
    return l.slice(a, b === -1 ? undefined : b + 1);
  },
  async llen(k) {
    if (useRedis()) return Number(await redis(['LLEN', k]));
    return (mem.lists.get(k) || []).length;
  },
  async hincrby(k, f, n) {
    if (useRedis()) return Number(await redis(['HINCRBY', k, f, n]));
    const h = memHash(k);
    const v = Number(h.get(f) || 0) + n;
    h.set(f, String(v));
    return v;
  },
};

// Safe summary for /api/health: which variable names were found, never their values.
function storageInfo() {
  return {
    mode: MODE,
    using: MODE === 'rest' ? [restUrl.key, restToken.key] : MODE === 'tcp' ? [tcpUrl.key] : [],
    redisLikeEnvNames: Object.keys(process.env).filter((k) => /REDIS|KV_|UPSTASH/.test(k)).sort(),
  };
}

/* ---------------- helpers ---------------- */

// The class list. A ROSTER env var in Vercel (comma-separated) overrides it.
const DEFAULT_ROSTER = [
  'Amanda', 'Haben', 'Emma', 'Sam', 'Frank', 'Adriana', 'Flora', 'Charlotte', 'Cameron', 'Sarrah', 'Kate', 'Chloe',
  'David', 'Jane', 'Gal', 'Ryan', 'Emily', 'Yuval', 'Allie', 'Patrick', 'Betel', 'Rita', 'Sarah', 'Muyang',
];
const envRoster = (process.env.ROSTER || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const ROSTER = envRoster.length ? envRoster : DEFAULT_ROSTER;
const CLASS_SIZE = Number(process.env.CLASS_SIZE || ROSTER.length);
// "Critical mass": the draw stays locked until this many wishlists are filed. Defaults to the whole class.
const MIN_PARTICIPANTS = Math.max(3, Math.min(CLASS_SIZE, Number(process.env.MIN_PARTICIPANTS || CLASS_SIZE)));

function keyFor(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function cleanText(s, max) {
  return String(s == null ? '' : s).replace(/\s+$/g, '').slice(0, max);
}

function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 32).toString('hex');
}

function newSalt() {
  return crypto.randomBytes(16).toString('hex');
}

function checkPin(student, pin) {
  if (!student || !pin) return false;
  const a = Buffer.from(hashPin(pin, student.salt), 'hex');
  const b = Buffer.from(student.pinHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Session token, so chat polling doesn't re-run the (deliberately slow) PIN hash every few seconds.
// Signed with a server secret and bound to the PIN hash, so a PIN reset signs the person out.
const SESSION_SECRET = process.env.SESSION_SECRET || process.env.ADMIN_KEY || 'local-dev-secret';
function sign(key, student) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(key + '\n' + student.pinHash).digest('base64url');
}
function sessionToken(key, student) {
  return Buffer.from(key).toString('base64url') + '.' + sign(key, student);
}
async function checkSession(token) {
  const [k64, sig] = String(token || '').split('.');
  if (!k64 || !sig) return null;
  const key = Buffer.from(k64, 'base64url').toString();
  const raw = await store.hget(KEYS.students, key);
  if (!raw) return null;
  const student = JSON.parse(raw);
  const a = Buffer.from(sig), b = Buffer.from(sign(key, student));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? { key, student } : null;
}

// Strips stray spaces and invisible characters that sneak in when a key is copied and pasted.
const cleanKey = (s) => String(s || '').normalize('NFKC').replace(/[\s\u200B-\u200D\u2060\uFEFF]/g, '');

function keyMatches(req, expected) {
  const key = cleanKey(expected);
  if (!key) return false;
  let given = req.headers['x-admin-key'] || '';
  try { given = decodeURIComponent(given); } catch (_) {}
  const a = Buffer.from(cleanKey(given));
  const b = Buffer.from(key);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// MASTER_KEY (optional) does everything ADMIN_KEY does and also unlocks the view-only master view.
// Unset means the master view is off.
const isMaster = (req) => keyMatches(req, process.env.MASTER_KEY);
const isAdmin = (req) => keyMatches(req, process.env.ADMIN_KEY) || isMaster(req);

async function getStudents() {
  const raw = await store.hgetall(KEYS.students);
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    try {
      out[k] = JSON.parse(v);
    } catch (_) {}
  }
  return out;
}

async function getDraw() {
  const raw = await store.get(KEYS.draw);
  return raw ? JSON.parse(raw) : null;
}

// An early (partial) draw is an open chain head -> ... -> tail. The tail has no giftee and the head no Santa
// until the organizer completes it. Everyone in the chain, tail included, is "in the draw".
function inDraw(draw, key) {
  if (!draw) return false;
  return Boolean(draw.pairs[key]) || draw.tail === key;
}

const threadKey = (santa, giftee) => `${santa}>${giftee}`;

// Wipes every chat thread of a draw (on undo / re-draw).
async function clearChat(draw) {
  if (!draw) return;
  for (const [santa, giftee] of Object.entries(draw.pairs)) await store.del(KEYS.chat + threadKey(santa, giftee));
  await store.del(KEYS.chatRead);
  await store.del(KEYS.questions);
}

function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try {
    return JSON.parse(req.body || '{}');
  } catch (_) {
    return {};
  }
}

function send(res, status, data) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(data);
}

// Wraps a handler with storage checks + error handling.
// Site-wide passcode ("unwrap the present"). Every data route needs it; SITE_PASSCODE in Vercel overrides it.
const SITE_PASSCODE = String(process.env.SITE_PASSCODE || 'snackroom').trim().toLowerCase();
function hasPass(req) {
  let given = req.headers['x-site-pass'] || '';
  try { given = decodeURIComponent(given); } catch (_) {}
  return given.trim().toLowerCase() === SITE_PASSCODE;
}

function route(handler) {
  return async (req, res) => {
    if (!hasPass(req)) return send(res, 401, { error: 'Unwrap the present first.', gate: true });
    if (!storageReady()) {
      console.error('No Redis connection variables found. See /api/health and the README.');
      return send(res, 503, {
        error: "The site's database isn't connected yet. Please let the organizer know.",
      });
    }
    try {
      await handler(req, res);
    } catch (err) {
      console.error(err);
      send(res, 500, { error: 'Something went wrong. Even the server needs a holiday.' });
    }
  };
}

module.exports = {
  KEYS,
  store,
  CLASS_SIZE,
  MIN_PARTICIPANTS,
  ROSTER,
  keyFor,
  cleanText,
  hashPin,
  newSalt,
  checkPin,
  sessionToken,
  checkSession,
  isAdmin,
  isMaster,
  getStudents,
  getDraw,
  inDraw,
  threadKey,
  clearChat,
  body,
  send,
  route,
  storageInfo,
};

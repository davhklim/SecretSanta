// Shared helpers for the API routes. Files starting with "_" are not exposed as routes by Vercel.
const crypto = require('crypto');

const KEYS = {
  students: 'ss:students', // hash: key -> JSON student
  draw: 'ss:draw', // string: JSON { drawnAt, pairs: { santaKey: gifteeKey } }
  lowlights: 'ss:lowlights', // hash: id -> JSON lowlight
  felt: 'ss:felt', // hash: id -> count
  seeded: 'ss:seeded', // string flag
};

/* ---------------- storage ---------------- */

const REST_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REST_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(command) {
  const r = await fetch(REST_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  const data = await r.json();
  if (data.error) throw new Error(data.error);
  return data.result;
}

// In-memory store for local development only (data is lost on restart).
const mem = globalThis.__ssMem || (globalThis.__ssMem = { strings: new Map(), hashes: new Map() });
function memHash(k) {
  if (!mem.hashes.has(k)) mem.hashes.set(k, new Map());
  return mem.hashes.get(k);
}

function storageReady() {
  return Boolean(REST_URL && REST_TOKEN) || !process.env.VERCEL;
}

const store = {
  async get(k) {
    if (REST_URL) return redis(['GET', k]);
    return mem.strings.has(k) ? mem.strings.get(k) : null;
  },
  async set(k, v) {
    if (REST_URL) return redis(['SET', k, v]);
    mem.strings.set(k, v);
  },
  async del(k) {
    if (REST_URL) return redis(['DEL', k]);
    mem.strings.delete(k);
    mem.hashes.delete(k);
  },
  async hgetall(k) {
    if (REST_URL) {
      const arr = (await redis(['HGETALL', k])) || [];
      const out = {};
      for (let i = 0; i < arr.length; i += 2) out[arr[i]] = arr[i + 1];
      return out;
    }
    return Object.fromEntries(memHash(k));
  },
  async hget(k, f) {
    if (REST_URL) return redis(['HGET', k, f]);
    const v = memHash(k).get(f);
    return v === undefined ? null : v;
  },
  async hset(k, f, v) {
    if (REST_URL) return redis(['HSET', k, f, v]);
    memHash(k).set(f, v);
  },
  async hdel(k, f) {
    if (REST_URL) return redis(['HDEL', k, f]);
    memHash(k).delete(f);
  },
  async hincrby(k, f, n) {
    if (REST_URL) return redis(['HINCRBY', k, f, n]);
    const h = memHash(k);
    const v = Number(h.get(f) || 0) + n;
    h.set(f, String(v));
    return v;
  },
};

/* ---------------- helpers ---------------- */

const CLASS_SIZE = Number(process.env.CLASS_SIZE || 24);
// "Critical mass": the draw stays locked until this many wishlists are filed. Defaults to the whole class.
const MIN_PARTICIPANTS = Math.max(3, Math.min(CLASS_SIZE, Number(process.env.MIN_PARTICIPANTS || CLASS_SIZE)));
const ROSTER = (process.env.ROSTER || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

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

function isAdmin(req) {
  const key = process.env.ADMIN_KEY;
  const given = req.headers['x-admin-key'] || '';
  if (!key) return false;
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(key));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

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
function route(handler) {
  return async (req, res) => {
    if (!storageReady()) {
      return send(res, 500, {
        error:
          'Storage is not configured. Add an Upstash Redis database in Vercel (Storage tab) so KV_REST_API_URL and KV_REST_API_TOKEN are set, then redeploy.',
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
  isAdmin,
  getStudents,
  getDraw,
  body,
  send,
  route,
};

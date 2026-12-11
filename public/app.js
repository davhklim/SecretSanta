/* =========================================================
   EVENT SETTINGS: edit these for your class
   ========================================================= */
const EVENT = {
  budget: '$100 CAD',
  exchangeDate: '2026-12-17T12:00:00-05:00', // Thursday, Dec 17, 12:00 p.m. Toronto time (EST)
  exchangeLabel: 'Gift exchange at the articling holiday social',
  wishlistDeadline: 'Friday, December 11',
};

/* ========================================================= */

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
};

async function api(path, opts = {}) {
  const res = await fetch('/api/' + path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch (_) {}
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 3200);
}

function setMsg(el, text, kind) {
  el.textContent = text || '';
  el.className = 'form-msg' + (kind ? ' ' + kind : '');
}

function fmtDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}

/* ---------------- state ---------------- */
const state = {
  registry: null, // { classSize, roster, drawn, students }
  lowlights: [],
  categories: [],
  filter: 'All',
  q: '',
  sort: 'new',
  felt: new Set(ls.get('ss_felt', [])),
  adminKey: '',
};

/* ---------------- routing ---------------- */
const VIEWS = ['home', 'wishlist', 'giftee', 'lowlights', 'rules', 'admin'];
function route() {
  const v = (location.hash || '#home').slice(1);
  const view = VIEWS.includes(v) ? v : 'home';
  $$('.view').forEach((s) => (s.hidden = s.dataset.view !== view));
  document.body.dataset.view = view;
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === view));
  $('#mainNav').classList.remove('open');
  $('#navToggle').setAttribute('aria-expanded', 'false');
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (view === 'giftee') renderDrawStatus();
}
window.addEventListener('hashchange', route);

$('#navToggle').addEventListener('click', (e) => {
  const open = $('#mainNav').classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded', String(open));
});
$('#langBtn').addEventListener('click', () =>
  toast('Traduction en cours. The translator is docketing it at 0.1 per word. Joyeuses fêtes!')
);
$('#year').textContent = new Date().getFullYear();

/* ---------------- countdown ---------------- */
function tickCountdown() {
  const el = $('#countdown');
  const diff = new Date(EVENT.exchangeDate) - new Date();
  if (isNaN(diff)) return (el.hidden = true);
  if (diff <= 0) {
    el.innerHTML = `<p class="countdown__what" style="margin:0">The exchange has closed. Gifts were exchanged and representations survive. Happy holidays.</p>`;
    return;
  }
  const d = Math.floor(diff / 864e5), h = Math.floor((diff / 36e5) % 24), m = Math.floor((diff / 6e4) % 60);
  const billable = (diff / 36e5).toFixed(1);
  el.innerHTML = `
    <p class="countdown__what">${esc(EVENT.exchangeLabel)} · ${new Date(EVENT.exchangeDate).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Toronto' })}</p>
    <div class="countdown__unit"><span class="countdown__n">${d}</span><span class="countdown__l">Days</span></div>
    <div class="countdown__unit"><span class="countdown__n">${h}</span><span class="countdown__l">Hours</span></div>
    <div class="countdown__unit"><span class="countdown__n">${m}</span><span class="countdown__l">Minutes</span></div>
    <div class="countdown__unit"><span class="countdown__n">${billable}</span><span class="countdown__l">Potentially billable hours</span></div>`;
}

/* ---------------- snow ---------------- */
function snow() {
  const c = $('#snow');
  if (!c || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = c.getContext('2d');
  let w, h, flakes;
  const resize = () => {
    const r = c.getBoundingClientRect();
    w = c.width = r.width * devicePixelRatio;
    h = c.height = r.height * devicePixelRatio;
    flakes = Array.from({ length: Math.round((r.width * r.height) / 9000) }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: (Math.random() * 1.8 + 0.6) * devicePixelRatio,
      s: Math.random() * 0.5 + 0.2, d: Math.random() * Math.PI * 2,
    }));
  };
  resize();
  addEventListener('resize', resize);
  (function frame() {
    if (!c.offsetParent) return requestAnimationFrame(frame);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (const f of flakes) {
      f.y += f.s * devicePixelRatio; f.d += 0.01; f.x += Math.sin(f.d) * 0.3;
      if (f.y > h) { f.y = -5; f.x = Math.random() * w; }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill();
    }
    requestAnimationFrame(frame);
  })();
}

/* ---------------- registry / names ---------------- */
function nameControl(id) {
  const r = state.registry;
  const saved = ls.get('ss_name', '');
  if (r && r.roster && r.roster.length) {
    return `<select id="${id}" required><option value="">Select your name</option>${r.roster
      .map((n) => `<option ${n === saved ? 'selected' : ''}>${esc(n)}</option>`)
      .join('')}</select>`;
  }
  return `<input type="text" id="${id}" maxlength="60" placeholder="First and last name" value="${esc(saved)}" required />`;
}

function renderNameControls() {
  const a = $('#wishName') ? $('#wishName').value : null;
  $('#nameSlot').innerHTML = nameControl('wishName');
  $('#revealNameSlot').innerHTML = nameControl('revealName');
  if (a) $('#wishName').value = a;
}

async function loadRegistry() {
  try {
    state.registry = await api('students');
  } catch (e) {
    $('#filedNote').textContent = e.message;
    return;
  }
  const r = state.registry;
  $$('[data-class-size]').forEach((el) => (el.textContent = r.classSize));
  $('#statFiled').textContent = r.students.length;
  $('#filedList').innerHTML = r.students.map((s) => `<li>${esc(s.name)}</li>`).join('');
  const n = r.students.length;
  const need = Math.max(0, r.minForDraw - n);
  $('#filedNote').innerHTML = (r.drawn
    ? `The draw is done. ${n} Santas have their assignments. Check yours under "Your Giftee."`
    : n === 0
    ? 'Nobody has filed yet. Be the first. Partners love initiative.'
    : need === 0
    ? `Quorum reached: ${n} of ${r.classSize} filed. The organizer can now run the draw.`
    : `${n} of ${r.classSize} filed. The draw unlocks at ${r.minForDraw}, so we need ${need} more. Nudge a classmate. Wishlist deadline: ${EVENT.wishlistDeadline}.`)
    + quorumBar(n, r.minForDraw, r.classSize);
  renderNameControls();
  renderDrawStatus();
  renderAgreement();
}

// Progress toward "critical mass": the draw stays locked until minForDraw wishlists are filed.
function quorumBar(n, min, size) {
  const pct = Math.min(100, Math.round((n / size) * 100));
  const mark = Math.round((min / size) * 100);
  return `<span class="quorum" role="progressbar" aria-valuemin="0" aria-valuemax="${size}" aria-valuenow="${n}" aria-label="${n} of ${size} wishlists filed">
    <span class="quorum__fill ${n >= min ? 'is-met' : ''}" style="width:${pct}%"></span>
    ${min < size ? `<span class="quorum__mark" style="left:${mark}%" title="Draw unlocks at ${min}"></span>` : ''}
  </span>`;
}

function renderDrawStatus() {
  const r = state.registry;
  const el = $('#drawStatus');
  if (!r) return (el.innerHTML = '');
  el.innerHTML = r.drawn
    ? `<span class="tag tag--ok">Drawn</span><span><strong>The draw has been made.</strong> Sign in below to open your envelope.</span>`
    : r.students.length < r.minForDraw
    ? `<span class="tag">Pending</span><span><strong>The draw is locked until ${r.minForDraw} of ${r.classSize} wishlists are in.</strong> ${r.students.length} filed so far. No quorum, no Santa. Status: pending, like your call to the bar.</span>`
    : `<span class="tag">Pending</span><span><strong>Quorum reached.</strong> ${r.students.length} of ${r.classSize} filed. Waiting on the organizer to run the draw.</span>`;
}

/* ---------------- wishlist ---------------- */
const PRECEDENTS = [
  ['Noise-cancelling headphones', 'For the bullpen. And for "quick calls."'],
  ['A nice notebook and a pen that is not from a client', 'Partners notice the pen.'],
  ['Coffee shop gift card', 'Fuel for the 8:57 a.m. sprint to the elevator.'],
  ['Blue-light glasses', 'Document review is a contact sport.'],
  ['A very good water bottle', 'Hydration is billable to your future self.'],
  ['Desk plant (low maintenance)', 'Something else in the office that needs to survive the year.'],
  ['Cozy socks', 'For the 11 p.m. closing call with your camera off.'],
  ['Phone stand for the desk', 'So you can watch Teams notifications in landscape.'],
  ['Hot sauce or snack box', 'The late-night boardroom food runs out at 7:30.'],
  ['A book that is not a statute', 'Fiction. Remember fiction?'],
];

function itemRow(it = {}) {
  const li = document.createElement('li');
  li.className = 'item';
  li.innerHTML = `
    <div class="item__fields">
      <input type="text" class="it-title" maxlength="120" placeholder="Item (e.g. Wireless earbuds)" value="${esc(it.title)}" aria-label="Item" />
      <input type="text" class="it-link" maxlength="500" placeholder="Link (optional)" value="${esc(it.link)}" aria-label="Link" inputmode="url" />
      <input type="text" class="it-detail" maxlength="200" placeholder="Size, colour, notes (optional)" value="${esc(it.detail)}" aria-label="Details" />
    </div>
    <button type="button" class="item__rm" aria-label="Remove item" title="Remove">×</button>`;
  $('.item__rm', li).addEventListener('click', () => {
    li.remove();
    if (!$('#items').children.length) $('#items').appendChild(itemRow());
    countItems();
  });
  $('.it-title', li).addEventListener('input', countItems);
  return li;
}

function countItems() {
  const n = $$('#items .item').length;
  $('#itemCount').textContent = `${n} of 10`;
  $('#addItem').disabled = n >= 10;
}

function setItems(items) {
  const ol = $('#items');
  ol.innerHTML = '';
  (items && items.length ? items : [{}, {}, {}]).forEach((it) => ol.appendChild(itemRow(it)));
  countItems();
}

function collectItems() {
  return $$('#items .item')
    .map((li) => ({
      title: $('.it-title', li).value.trim(),
      link: $('.it-link', li).value.trim(),
      detail: $('.it-detail', li).value.trim(),
    }))
    .filter((it) => it.title);
}

function renderPrecedents() {
  $('#precedents').innerHTML = PRECEDENTS.map(
    ([t, why], i) => `<li><button type="button" data-i="${i}"><span><strong>${esc(t)}</strong><span class="why">${esc(why)}</span></span><span class="plus">+</span></button></li>`
  ).join('');
  $('#precedents').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (!b) return;
    const [title] = PRECEDENTS[b.dataset.i];
    const empty = $$('#items .item').find((li) => !$('.it-title', li).value.trim());
    if (empty) $('.it-title', empty).value = title;
    else if ($$('#items .item').length < 10) $('#items').appendChild(itemRow({ title }));
    else return toast('Schedule "A" is full. 10 items max.');
    countItems();
    toast(`Added "${title}" to your schedule.`);
  });
}

$('#addItem').addEventListener('click', () => {
  if ($$('#items .item').length >= 10) return;
  const li = itemRow();
  $('#items').appendChild(li);
  $('.it-title', li).focus();
  countItems();
});

$('#loadWish').addEventListener('click', async () => {
  const msg = $('#wishMsg');
  const name = $('#wishName').value.trim();
  const pin = $('#wishPin').value;
  if (!name || pin.length < 4) return setMsg(msg, 'Enter your name and PIN first, then load.', 'err');
  try {
    const { wishlist } = await api('students', { body: { action: 'load', name, pin } });
    setItems(wishlist.items);
    $('#wishNote').value = wishlist.note || '';
    $('#wishMode').textContent = 'Amending filing';
    ls.set('ss_name', name);
    setMsg(msg, `Loaded. Last amended ${fmtDate(wishlist.updatedAt)}.`, 'ok');
  } catch (e) {
    setMsg(msg, e.message, 'err');
  }
});

$('#wishForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#wishMsg');
  const btn = $('#wishSubmit');
  const name = $('#wishName').value.trim();
  const pin = $('#wishPin').value;
  const items = collectItems();
  if (!name) return setMsg(msg, 'Your name, please. Even Santa needs a style of cause.', 'err');
  if (pin.length < 4) return setMsg(msg, 'Your PIN must be at least 4 characters.', 'err');
  if (!items.length) return setMsg(msg, 'Add at least one item. Even "a nap" counts.', 'err');
  btn.disabled = true;
  setMsg(msg, 'Filing…');
  try {
    const r = await api('students', { body: { action: 'save', name, pin, items, note: $('#wishNote').value } });
    ls.set('ss_name', name);
    $('#wishMode').textContent = 'Amending filing';
    setMsg(msg, r.created ? 'Filed and stamped. Remember your PIN!' : 'Amended. Your Santa will see the latest version.', 'ok');
    toast(r.created ? 'Wishlist filed with the registry.' : 'Wishlist amended.');
    loadRegistry();
  } catch (err) {
    setMsg(msg, err.message, 'err');
  } finally {
    btn.disabled = false;
  }
});

/* ---------------- reveal ---------------- */
$('#revealForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#revealMsg');
  const out = $('#revealOut');
  const name = $('#revealName').value.trim();
  const pin = $('#revealPin').value;
  if (!name || !pin) return setMsg(msg, 'Name and PIN, please.', 'err');
  setMsg(msg, 'Breaking the seal…');
  out.innerHTML = '';
  try {
    const r = await api('reveal', { body: { name, pin } });
    ls.set('ss_name', name);
    setMsg(msg, '');
    if (!r.drawn) {
      out.innerHTML = `<div class="draw-status"><span class="tag">Pending</span><span>You're on file, but the draw hasn't happened yet. Check back once all wishlists are in.</span></div>`;
      return;
    }
    if (r.missing) {
      out.innerHTML = `<div class="draw-status"><span class="tag">Hmm</span><span>You joined after the draw, so you don't have an assignment yet. Let the organizer know so they can re-run it.</span></div>`;
      return;
    }
    const g = r.giftee;
    out.innerHTML = `
      <article class="envelope">
        <div class="envelope__top">
          <span class="envelope__stamp">Privileged &amp; confidential</span>
          <p class="envelope__to">You are the Secret Santa for</p>
          <h2 class="envelope__name">${esc(g.name)}</h2>
        </div>
        <div class="envelope__body">
          <p class="eyebrow">Schedule "A": requested items</p>
          <ol class="gifts">${g.items
            .map((it) => {
              const u = safeUrl(it.link);
              return `<li><div><strong>${esc(it.title)}</strong>${it.detail ? `<span class="detail">${esc(it.detail)}</span>` : ''}${
                u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer nofollow">View link ↗</a>` : ''
              }</div></li>`;
            })
            .join('')}</ol>
          ${g.note ? `<p class="eyebrow">Notes for Santa</p><p class="santa-note">${esc(g.note)}</p>` : ''}
          <p class="envelope__foot">Budget: ${esc(EVENT.budget)}. List last amended ${fmtDate(g.updatedAt)}; check back, it may change. Do not forward, reply-all or discuss in the bullpen.</p>
        </div>
      </article>`;
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    setMsg(msg, err.message, 'err');
  }
});

/* ---------------- lowlights ---------------- */
async function loadLowlights() {
  try {
    const r = await api('lowlights');
    state.lowlights = r.lowlights;
    state.categories = r.categories;
  } catch (e) {
    $('#lowGrid').innerHTML = `<p class="muted">${esc(e.message)}</p>`;
    $('#chyron').innerHTML = `<span class="chyron__item">The docket is temporarily sealed.</span>`;
    return;
  }
  $('#statLow').textContent = state.lowlights.length;
  renderLowlights();
  renderChyron();
}

// Search box on the docket page (the red band on the home page feeds the same search).
let searchTimer;
$('#lowSearch').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.q = e.target.value.trim();
    renderLowlights();
  }, 150);
});
$('#sortSel').addEventListener('change', (e) => {
  state.sort = e.target.value;
  renderLowlights();
});

/* ---------------- memes ---------------- */
const MEMES = window.MEMES || [];
const MEME_BY_ID = Object.fromEntries(MEMES.map((m) => [m.id, m]));
const hashStr = (str) => { let h = 0; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

// Scores every meme against the story: 2 points per matching tag, 1 for the practice area.
function rankMemes(text, category) {
  const t = ' ' + String(text || '').toLowerCase() + ' ';
  return MEMES.map((m) => ({
    m,
    hits: m.tags.filter((tag) => t.includes(tag)),
    s: m.tags.reduce((n, tag) => n + (t.includes(tag) ? 2 : 0), 0) + (m.cats.includes(category) ? 1 : 0),
  })).sort((a, b) => b.s - a.s);
}

function memeFor(l) {
  if (l.meme === 'none') return null;
  if (l.meme && MEME_BY_ID[l.meme]) return MEME_BY_ID[l.meme];
  const seeded = (window.SEED_MEMES || {})[l.id];
  if (seeded && MEME_BY_ID[seeded]) return MEME_BY_ID[seeded];
  if (!MEMES.length) return null;
  const ranked = rankMemes(l.text, l.category);
  const top = ranked[0].s;
  const pool = top > 0 ? ranked.filter((r) => r.s === top) : ranked;
  return pool[hashStr(l.id) % pool.length].m;
}

function memeFigure(m, cls = 'low__img') {
  if (!m) return '';
  return `<figure class="${cls} ${m.fit === 'contain' ? cls + '--contain' : ''}"><img src="/memes/${esc(m.id)}.webp" alt="${esc(m.alt)}" loading="lazy" /></figure>`;
}

state.memesOn = ls.get('ss_memes', true);
state.pick = { idx: 0, none: false, ranked: [] };

function updateMemeToggle() {
  const b = $('#memeToggle');
  b.setAttribute('aria-pressed', String(state.memesOn));
  b.textContent = state.memesOn ? 'Exhibits: on' : 'Exhibits: off';
}
$('#memeToggle').addEventListener('click', () => {
  state.memesOn = !state.memesOn;
  ls.set('ss_memes', state.memesOn);
  updateMemeToggle();
  renderLowlights();
});

function currentPick() {
  if (state.pick.none || !state.pick.ranked.length) return null;
  return state.pick.ranked[state.pick.idx % state.pick.ranked.length];
}

function renderMemePick() {
  const text = $('#lowText').value;
  const r = currentPick();
  $('#memePreview').innerHTML = r ? memeFigure(r.m, 'meme-pick__fig') : '<span class="meme-pick__empty">No exhibit</span>';
  $('#memeWhy').textContent = state.pick.none
    ? 'Filed without an exhibit. Shuffle to bring one back.'
    : text.trim().length < 10
    ? "Start typing and we'll match an exhibit to your story."
    : r && r.hits.length
    ? `Matched on: ${r.hits.slice(0, 3).join(', ')}`
    : 'No obvious match, so here is a classic. Shuffle for another.';
}

let pickTimer;
function rematch() {
  clearTimeout(pickTimer);
  pickTimer = setTimeout(() => {
    state.pick.ranked = rankMemes($('#lowText').value, '');
    state.pick.idx = 0;
    renderMemePick();
  }, 250);
}
$('#lowText').addEventListener('input', rematch);
$('#memeShuffle').addEventListener('click', () => {
  if (!state.pick.ranked.length) state.pick.ranked = rankMemes($('#lowText').value, '');
  if (state.pick.none) state.pick.none = false;
  else state.pick.idx++;
  renderMemePick();
});
$('#memeNone').addEventListener('click', () => {
  state.pick.none = true;
  renderMemePick();
});

function renderCollage() {
  const ids = MEMES.map((m) => m.id).sort((a, b) => hashStr(a + 'c') - hashStr(b + 'c')).slice(0, 12);
  $('#collage').innerHTML = ids.map((id) => `<img src="/memes/${id}.webp" alt="" loading="lazy" />`).join('');
}

function renderLowlights(newId) {
  const q = state.q.toLowerCase();
  let list = state.lowlights.filter(
    (l) => !q || l.text.toLowerCase().includes(q)
  );
  const note = $('#searchNote');
  note.hidden = !q;
  if (q) note.innerHTML = `${list.length} result${list.length === 1 ? '' : 's'} for <strong>“${esc(state.q)}”</strong> <button type="button" class="link link--btn" id="clearSearch">Clear search</button>`;
  list = list.slice().sort((a, b) => (state.sort === 'felt' ? b.felt - a.felt : a.ts < b.ts ? 1 : -1));
  const total = state.lowlights.length;
  $('#lowGrid').innerHTML = list.length
    ? list
        .map((l) => {
          const idx = total - state.lowlights.indexOf(l);
          const on = state.felt.has(l.id);
          const meme = state.memesOn ? memeFor(l) : null;
          return `<article class="low ${l.id === newId ? 'new' : ''} ${meme ? 'low--img' : ''}">
            ${memeFigure(meme)}
            <div class="low__meta"><p class="eyebrow">Anonymous</p><span class="low__date">${fmtDate(l.ts)}</span></div>
            <p class="low__text">${esc(l.text)}</p>
            <div class="low__foot">
              <span class="low__file">Court file no. LL-${String(idx).padStart(3, '0')}</span>
              <button type="button" class="felt" data-id="${esc(l.id)}" aria-pressed="${on}"><span class="ic">${on ? '♥' : '♡'}</span> I felt that · ${l.felt}</button>
            </div>
          </article>`;
        })
        .join('')
    : `<p class="muted">Nothing filed in this practice area yet. Lucky them.</p>`;
}

$('#lowGrid').addEventListener('click', async (e) => {
  const b = e.target.closest('.felt');
  if (!b) return;
  const id = b.dataset.id;
  const l = state.lowlights.find((x) => x.id === id);
  const undo = state.felt.has(id);
  b.disabled = true;
  try {
    const r = await api('lowlights', { body: { action: 'felt', id, undo } });
    l.felt = r.felt;
    undo ? state.felt.delete(id) : state.felt.add(id);
    ls.set('ss_felt', [...state.felt]);
    renderLowlights();
  } catch (err) {
    toast(err.message);
    b.disabled = false;
  }
});

function renderChyron() {
  const items = state.lowlights.slice(0, 14);
  if (!items.length) return;
  const html = items
    .map((l) => `<span class="chyron__item">${esc(l.text)}</span>`)
    .join('');
  const el = $('#chyron');
  el.innerHTML = html + html; // duplicated for a seamless loop
  const chars = items.reduce((n, l) => n + l.text.length, 0);
  el.style.setProperty('--dur', Math.max(60, Math.round(chars / 9)) + 's');
}

$('#lowText').addEventListener('input', (e) => ($('#lowCount').textContent = e.target.value.length));
$('#lowForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#lowMsg');
  const text = $('#lowText').value.trim();
  if (text.length < 10) return setMsg(msg, 'A little more detail, counsel (10+ characters).', 'err');
  const btn = $('button[type=submit]', e.target);
  btn.disabled = true;
  try {
    const pick = currentPick();
    const meme = state.pick.none ? 'none' : pick ? pick.m.id : undefined;
    const { lowlight } = await api('lowlights', { body: { text, meme } });
    state.lowlights.unshift(lowlight);
    state.q = '';
    $('#lowSearch').value = '';
    state.sort = 'new';
    $('#sortSel').value = 'new';
    $('#lowText').value = '';
    $('#lowCount').textContent = '0';
    state.pick = { idx: 0, none: false, ranked: [] };
    renderMemePick();
    $('#statLow').textContent = state.lowlights.length;
      renderLowlights(lowlight.id);
    renderChyron();
    setMsg(msg, 'Filed. Your secret is safe with the docket.', 'ok');
    if (matchMedia('(max-width: 1000px)').matches) $('#lowGrid').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    setMsg(msg, err.message, 'err');
  } finally {
    btn.disabled = false;
  }
});

/* ---------------- rules ---------------- */
function renderAgreement() {
  const A = [
    ['Definitions', [
      ['1.1', '"Gift" means any tangible item, gift card or experience delivered in good faith, excluding any precedent, binder, or highlighter set taken from the supply room.'],
      ['1.2', '"Santa" means the student assigned by the Draw to a Giftee. "Giftee" means the student on the receiving end. Everyone is both. Do not overthink it; you will be tempted to.'],
      ['1.3', '"Lowlight" means an articling moment that felt like a career-ending event at the time and is now, with the benefit of hindsight, content.'],
    ]],
    ['The wishlist', [
      ['2.1', `Each student shall file a wishlist no later than ${EVENT.wishlistDeadline}. Late filings may be accepted at the organizer's discretion and with a sincere apology.`],
      ['2.2', 'Wishlists may be amended at any time. Santas are deemed to have notice of the most recent version only.'],
      ['2.3', 'Each Giftee represents and warrants that the items on their list are actually wanted, and not listed purely to seem interesting.'],
    ]],
    ['The draw', [
      ['3.1', `Quorum. The Draw shall not be held until at least ${(state.registry && state.registry.minForDraw) || 24} wishlists have been filed. A Secret Santa among four people is just a group chat with extra steps.`],
      ['3.1A', 'The Draw is conducted by randomized algorithm in a single loop. No student shall draw themselves, and no two students shall simply swap gifts.'],
      ['3.2', 'Assignments are privileged and confidential. Waiver occurs only by voluntary disclosure, typically after the second eggnog.'],
      ['3.3', 'Conflicts have been cleared. If you believe you have a conflict, you do not. Buy the gift.'],
    ]],
    ['Consideration', [
      ['4.1', `Gifts shall not exceed ${EVENT.budget}. Spending more is not a flex. It is a breach.`],
      ['4.2', 'Regifting is permitted, provided the original card is removed and the gift is not from a client.'],
      ['4.3', 'Gifts shall be delivered at the exchange. Time is of the essence, unlike your last memo.'],
    ]],
    ['The lowlight docket', [
      ['5.1', 'All Lowlights are posted anonymously and without prejudice. Nothing posted shall be used against the poster in any performance review, hireback discussion or group chat.'],
      ['5.2', 'Posters shall not name or identify clients, matters, colleagues or opposing counsel. We laugh at ourselves, not anyone else.'],
      ['5.3', 'Clicking "I felt that" constitutes a binding acknowledgment of shared suffering.'],
    ]],
    ['General', [
      ['6.1', 'This Agreement is governed by the laws of the North Pole and the federal laws of holiday cheer applicable therein.'],
      ['6.2', 'This Agreement may be executed in counterparts, by electronic signature, or by nodding enthusiastically at the holiday social.'],
      ['6.3', 'Nothing in this Agreement constitutes legal advice. Nothing in this Agreement is billable.'],
    ]],
  ];
  $('#agreement').innerHTML =
    A.map(([h, cl]) => `<h3>${esc(h)}</h3><ol>${cl.map(([n, t]) => `<li><b>${n}</b><span>${esc(t)}</span></li>`).join('')}</ol>`).join('') +
    `<div class="sig"><div>HoHo LLP (obviously, HoHoHo LLP)<br />Per: The Articling Class, authorized signatories (all 24 of us)</div><div>Per: Santa Claus<br />I have authority to bind the North Pole</div></div>`;
}

/* ---------------- admin ---------------- */
async function adminCall(action, extra = {}) {
  return api('admin', { body: { action, ...extra }, headers: { 'x-admin-key': state.adminKey } });
}

$('#adminLogin').addEventListener('submit', async (e) => {
  e.preventDefault();
  state.adminKey = $('#adminKey').value;
  try {
    await renderAdmin();
    $('#adminLogin').hidden = true;
  } catch (err) {
    setMsg($('#adminMsg'), err.message, 'err');
  }
});

async function renderAdmin() {
  const s = await adminCall('status');
  const p = $('#adminPanel');
  p.hidden = false;
  const lows = state.lowlights;
  p.innerHTML = `
    <div class="admin-grid">
      <div class="panel">
        <div class="panel__head"><h2 class="h3">The draw</h2>${s.drawn ? '<span class="tag tag--ok">Drawn ' + fmtDate(s.drawnAt) + '</span>' : '<span class="tag">Not drawn</span>'}</div>
        <p class="muted">${s.students.length} of ${s.classSize} wishlists on file. The draw unlocks at <strong>${s.minForDraw}</strong> (set <code>MIN_PARTICIPANTS</code> in Vercel to change it). It makes one loop through everyone, so nobody gets themselves and nobody simply swaps. You never see who has whom.</p>
        ${quorumBar(s.students.length, s.minForDraw, s.classSize)}
        <div class="admin-actions">
          ${s.drawn
            ? `<button class="btn btn--ghost" data-a="redraw">Re-run draw (new assignments)</button><button class="btn btn--ghost" data-a="undraw">Undo draw</button>`
            : s.students.length >= s.minForDraw
            ? `<button class="btn btn--red" data-a="draw">Run the draw</button>`
            : `<button class="btn btn--red" disabled>Locked: ${s.minForDraw - s.students.length} more needed</button>${
                s.students.length >= 3 ? `<button class="btn btn--ghost" data-a="drawanyway">Draw anyway with ${s.students.length} (not recommended)</button>` : ''}`}
        </div>
      </div>
      <div class="panel">
        <h2 class="h3">Filings</h2>
        <div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Items</th><th>${s.drawn ? 'In draw' : ''}</th><th></th></tr></thead><tbody>
          ${s.students
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((st) => `<tr><td>${esc(st.name)}</td><td>${st.itemCount}</td><td>${s.drawn ? (st.inDraw ? 'Yes' : '<strong>No</strong>') : ''}</td>
              <td><button class="mini" data-a="pin" data-k="${esc(st.key)}">Reset PIN</button><button class="mini" data-a="rm" data-k="${esc(st.key)}">Remove</button></td></tr>`)
            .join('') || '<tr><td colspan="4" class="muted">No filings yet.</td></tr>'}
        </tbody></table></div>
      </div>
      <div class="panel">
        <h2 class="h3">Moderate the lowlight docket</h2>
        <div class="table-wrap"><table class="table"><tbody>
          ${lows.map((l) => `<tr><td>${esc(l.text)}</td><td><button class="mini" data-a="dl" data-k="${esc(l.id)}">Delete</button></td></tr>`).join('')}
        </tbody></table></div>
      </div>
    </div>`;
}

$('#adminPanel').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const a = b.dataset.a, k = b.dataset.k;
  try {
    if (a === 'draw') await adminCall('draw');
    if (a === 'drawanyway') {
      if (!confirmInline(b, 'Click again: late filers will be left out.')) return;
      await adminCall('draw', { override: true });
    }
    if (a === 'redraw') {
      if (!confirmInline(b, 'Click again to confirm. Everyone gets a new giftee.')) return;
      await adminCall('draw', { force: true, override: true });
    }
    if (a === 'undraw') {
      if (!confirmInline(b, 'Click again to confirm undo.')) return;
      await adminCall('undraw');
    }
    if (a === 'rm') {
      if (!confirmInline(b, 'Confirm?')) return;
      await adminCall('removeStudent', { key: k });
    }
    if (a === 'pin') {
      const row = b.closest('td');
      if (!row.querySelector('input')) {
        row.insertAdjacentHTML('beforeend', `<div style="margin-top:8px;display:flex;gap:6px"><input type="text" placeholder="New PIN" style="max-width:140px;padding:6px 10px" /><button class="mini" data-a="pinsave" data-k="${esc(k)}">Save</button></div>`);
      }
      return;
    }
    if (a === 'pinsave') {
      const pin = b.previousElementSibling.value;
      await adminCall('resetPin', { key: k, pin });
      toast('PIN reset. Tell the student their new PIN privately.');
    }
    if (a === 'dl') {
      if (!confirmInline(b, 'Confirm?')) return;
      await adminCall('deleteLowlight', { id: k });
      state.lowlights = state.lowlights.filter((l) => l.id !== k);
      renderLowlights(); renderChyron();
    }
    await loadRegistry();
    await renderAdmin();
    if (a === 'draw' || a === 'redraw' || a === 'drawanyway') toast('Draw complete. Everyone can now open their envelope.');
  } catch (err) {
    toast(err.message);
  }
});

// Two-click confirmation without browser dialogs.
function confirmInline(btn, text) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1';
  const orig = btn.innerHTML;
  btn.textContent = text;
  setTimeout(() => { delete btn.dataset.armed; btn.innerHTML = orig; }, 4000);
  return false;
}

$('#searchBand').addEventListener('submit', (e) => {
  e.preventDefault();
  state.q = $('#searchInput').value.trim();
  $('#lowSearch').value = state.q;
  renderLowlights();
  location.hash = '#lowlights';
});
$('#searchNote').addEventListener('click', (e) => {
  if (!e.target.closest('#clearSearch')) return;
  state.q = '';
  $('#searchInput').value = '';
  $('#lowSearch').value = '';
  renderLowlights();
});

$('#lowText').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    $('#lowForm').requestSubmit();
  }
});
function focusComposer() {
  $('#lowForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  $('#lowText').focus({ preventScroll: true });
}
$('#fab').addEventListener('click', (e) => {
  e.preventDefault();
  if (location.hash !== '#lowlights') location.hash = '#lowlights';
  setTimeout(focusComposer, 60);
});

/* ---------------- init ---------------- */
$$('[data-budget]').forEach((el) => (el.textContent = EVENT.budget));
updateMemeToggle();
renderMemePick();
renderCollage();
setItems();
renderPrecedents();
renderAgreement();
renderNameControls();
route();
tickCountdown();
setInterval(tickCountdown, 30000);
snow();
loadRegistry();
loadLowlights();

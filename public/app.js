/* =========================================================
   EVENT SETTINGS: edit these for your class
   ========================================================= */
const EVENT = {
  budget: '$100 CAD',
  exchangeDate: '2026-12-16T12:00:00-05:00', // Wednesday, Dec 16, 12:00 p.m. Toronto time (EST)
  exchangeLabel: 'Gift exchange at the articling holiday social',
  wishlistDeadline: 'Saturday, December 12',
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
    headers: { 'Content-Type': 'application/json', 'x-site-pass': encodeURIComponent(sitePass), ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch (_) {}
  if (res.status === 401 && data.gate && !opts.gateCheck) showGate();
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

/* ---------------- passcode gate ---------------- */
// Visiting with ?wrap forgets the saved passcode and shows the present again.
if (/[?&]wrap\b/.test(location.search)) {
  try { localStorage.removeItem('ss_pass'); } catch (_) {}
  history.replaceState(null, '', location.pathname + location.hash);
}
let sitePass = ls.get('ss_pass', '');

function showGate() {
  document.documentElement.classList.remove('unwrapped');
  const g = $('#gate');
  g.hidden = false;
  g.classList.remove('is-open', 'is-gone');
  document.body.classList.add('gated');
  setTimeout(() => $('#gatePass').focus(), 50);
}

function hideGate() {
  const g = $('#gate');
  g.hidden = true;
  document.body.classList.remove('gated');
  document.documentElement.classList.add('unwrapped');
}

$('#gateForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const tryPass = $('#gatePass').value.trim();
  if (!tryPass) return;
  const prev = sitePass;
  sitePass = tryPass;
  try {
    await api('students', { gateCheck: true });
  } catch (err) {
    sitePass = prev;
    const gift = $('#gift');
    gift.classList.remove('is-wrong'); void gift.offsetWidth; gift.classList.add('is-wrong');
    $('#gateMsg').textContent = /unwrap/i.test(err.message) ? "That's not it. Hint: where the free food is." : err.message;
    $('#gatePass').select();
    return;
  }
  ls.set('ss_pass', sitePass);
  $('#gateMsg').textContent = '';
  const g = $('#gate');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    hideGate();
  } else {
    g.classList.add('is-open');
    setTimeout(() => g.classList.add('is-gone'), 700);
    setTimeout(hideGate, 1300);
  }
  loadRegistry();
});

/* ---------------- state ---------------- */
const state = {
  registry: null, // { classSize, minForDraw, roster, drawn, filed }
  adminKey: '',
};

/* ---------------- routing ---------------- */
const VIEWS = ['home', 'wishlist', 'giftee', 'rules', 'admin'];
function route() {
  const v = (location.hash || '#home').slice(1);
  const view = VIEWS.includes(v) ? v : 'home';
  $$('.view').forEach((s) => (s.hidden = s.dataset.view !== view));
  document.body.dataset.view = view;
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === view));
  $('#mainNav').classList.remove('open');
  $('#navToggle').setAttribute('aria-expanded', 'false');
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (view === 'giftee') {
    renderDrawStatus();
    autoReveal();
  }
}

// If the name and PIN are already filled in this session (e.g. right after filing a wishlist), open the envelope straight away.
function autoReveal() {
  const r = state.registry;
  if (!r || !r.drawn || $('#revealOut').innerHTML.trim()) return;
  if ($('#revealName') && $('#revealName').value && $('#revealPin').value.length >= 4) $('#revealForm').requestSubmit();
}

// Carry the name and PIN over to the giftee form so nobody has to type them twice.
function carryCredentials(name, pin) {
  ls.set('ss_name', name);
  if ($('#revealName')) $('#revealName').value = name;
  $('#revealPin').value = pin;
}
window.addEventListener('hashchange', route);

$('#navToggle').addEventListener('click', (e) => {
  const open = $('#mainNav').classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded', String(open));
});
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
  if (!c) return;
  // With "reduce motion" on (e.g. Windows animation effects off), draw still snow instead of none.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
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
  const draw = (move) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    for (const f of flakes) {
      if (move) {
        f.y += f.s * devicePixelRatio; f.d += 0.01; f.x += Math.sin(f.d) * 0.3;
        if (f.y > h) { f.y = -5; f.x = Math.random() * w; }
      }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill();
    }
  };
  // Re-measure whenever the canvas changes size, including when the home page is shown after
  // landing on another page (a hidden canvas measures 0 x 0 and would otherwise get no flakes).
  const fit = () => { resize(); if (still) draw(false); };
  fit();
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(c);
  else addEventListener('resize', fit);
  if (still) return;
  (function frame() {
    if (c.offsetParent && w) draw(true);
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
  const n = r.filed;
  const need = Math.max(0, r.minForDraw - n);
  $('#filedNote').innerHTML = (r.drawn
    ? `The draw is done. ${n} of ${r.classSize} have filed. Check yours under "Your Giftee." Haven't filed yet? You still can.`
    : n === 0
    ? 'Nobody has filed yet. Be the first. Partners love initiative.'
    : need === 0
    ? `Quorum reached: ${n} of ${r.classSize} filed. The organizer can now run the draw.`
    : `${n} of ${r.classSize} filed. The draw unlocks at ${r.minForDraw}, so we need ${need} more. Nudge a classmate. Wishlist deadline: ${EVENT.wishlistDeadline}.`)
    + quorumBar(n, r.minForDraw, r.classSize);
  const p = $('#ctaPrimary'), s = $('#ctaSecondary');
  if (r.drawn) {
    p.href = '#giftee'; p.textContent = 'Open your envelope';
    s.href = '#wishlist'; s.textContent = 'Update your wishlist';
  }
  renderNameControls();
  renderDrawStatus();
  renderAgreement();
  if (location.hash === '#giftee') autoReveal();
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
    : r.filed < r.minForDraw
    ? `<span class="tag">Pending</span><span><strong>The draw is locked until ${r.minForDraw} of ${r.classSize} wishlists are in.</strong> ${r.filed} filed so far. No quorum, no Santa. Status: pending, like your hireback.</span>`
    : `<span class="tag">Pending</span><span><strong>Quorum reached.</strong> ${r.filed} of ${r.classSize} filed. Waiting on the organizer to run the draw.</span>`;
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
    carryCredentials(name, pin);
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
    carryCredentials(name, pin);
    $('#wishMode').textContent = 'Amending filing';
    const drawn = state.registry && state.registry.drawn;
    msg.className = 'form-msg ok';
    msg.innerHTML = (r.created ? 'Filed and stamped. Remember your PIN!' : 'Amended. Your Santa will see the latest version.') +
      (drawn ? ' <a href="#giftee">See your giftee →</a>' : '');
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
    if (!$('#wishPin').value) $('#wishPin').value = pin;
    setMsg(msg, '');
    out.innerHTML = envelopeHtml(r);
    if (!r.giftee) return;
    out.insertAdjacentHTML('beforeend', '<section class="chat" id="chat" aria-label="Anonymous chat"><p class="muted">Opening the chat…</p></section>');
    state.me = { name, pin, giftee: r.giftee.name };
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    startChat(r.token);
  } catch (err) {
    setMsg(msg, err.message, 'err');
  }
});

// Shared by the envelope page and the master view, so both always show the same thing.
function envelopeHtml(r) {
  if (!r.drawn) return `<div class="draw-status"><span class="tag">Pending</span><span>You're on file, but your assignment isn't ready yet. Check back soon.</span></div>`;
  if (r.missing) return `<div class="draw-status"><span class="tag">Hmm</span><span>You joined after the draw, so you don't have an assignment yet. Let the organizer know so they can re-run it.</span></div>`;
  const g = r.giftee;
  return `
      <article class="envelope">
        <div class="envelope__top">
          <span class="envelope__stamp">Privileged &amp; confidential</span>
          <p class="envelope__to">You are the Secret Santa for</p>
          <h2 class="envelope__name">${esc(g.name)}</h2>
        </div>
        <div class="envelope__body">
          <p class="eyebrow">Schedule "A": requested items</p>
          ${g.unfiled ? `<p>${esc(g.name)} hasn't filed a wishlist yet. Open your envelope again later to see it.</p>` : ''}
          <ol class="gifts">${g.items
            .map((it) => {
              const u = safeUrl(it.link);
              return `<li><div><strong>${esc(it.title)}</strong>${it.detail ? `<span class="detail">${esc(it.detail)}</span>` : ''}${
                u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer nofollow">View link ↗</a>` : ''
              }</div></li>`;
            })
            .join('')}</ol>
          ${g.note ? `<p class="eyebrow">Notes for Santa</p><p class="santa-note">${esc(g.note)}</p>` : ''}
          <p class="envelope__foot">Budget: ${esc(EVENT.budget)}. ${g.unfiled ? '' : `List last amended ${fmtDate(g.updatedAt)}; check back, it may change. `}Do not forward, reply-all or discuss in the bullpen.</p>
        </div>
      </article>`;
}

/* ---------------- anonymous chat ---------------- */
// Polls /api/chat. The server labels every message mine/theirs, so the Santa's identity never reaches the giftee's browser.
const BASE_TITLE = document.title;
const chat = { token: '', data: null, known: { giftee: new Set(), santa: new Set() }, pending: { giftee: [], santa: [] },
  timer: 0, synced: false, reading: {}, busy: false };
const THREADS = ['giftee', 'santa'];
const SANTA_LABEL = '🎅 Your Secret Santa';

function startChat(token) {
  chat.token = token;
  chat.synced = false;
  chat.known = { giftee: new Set(), santa: new Set() };
  chat.pending = { giftee: [], santa: [] };
  chatShell();
  chatSync();
}

function chatShell() {
  const el = $('#chat');
  if (!el) return;
  el.innerHTML = chatShellHtml(state.me.giftee);
  renderAlerts();
}

// pre keeps element ids unique when the master view shows someone else's chat.
function chatShellHtml(gifteeName, pre = '') {
  return `
    <div class="chat__bar">
      <div><p class="eyebrow">Off the record</p><h2 class="h3">Anonymous chat</h2>
        <p class="muted small">Your giftee sees "${SANTA_LABEL}", never your name. New messages arrive on their own.</p></div>
      <div class="chat__alerts" id="${pre}chatAlerts"></div>
    </div>
    <div class="chat__grid">${THREADS.map((t) => `
      <div class="panel chat__panel" data-thread="${t}">
        <div class="chat__head"><h3 class="chat__who" id="${pre}chatWho-${t}">${t === 'santa' ? SANTA_LABEL : esc(gifteeName)}</h3><span class="chat__badge" id="${pre}chatBadge-${t}" hidden></span></div>
        <p class="chat__sub">${t === 'santa' ? 'The person buying for you. You never see who it is.' : 'You are their Secret Santa. They never see your name.'}</p>
        <div class="chat__log" id="${pre}chatLog-${t}" role="log" aria-live="polite"><p class="muted small">Loading…</p></div>
        <form class="chat__form" data-thread="${t}">
          <textarea rows="1" maxlength="500" placeholder="${t === 'santa' ? 'Reply to your Santa…' : 'Ask about sizes, colours, "do you already own this?"…'}" aria-label="Message"></textarea>
          <button class="btn" type="submit">Send</button>
        </form>
      </div>`).join('')}
    </div>`;
}

async function chatCall(action, extra = {}) {
  return api('chat', { body: { token: chat.token, action, ...extra } });
}

async function chatSync() {
  clearTimeout(chat.timer);
  if (!chat.token || !$('#chat')) return;
  try {
    applyChat(await chatCall('sync'));
  } catch (err) {
    if (/open your envelope again/i.test(err.message)) { chat.token = ''; $('#chat').innerHTML = `<p class="muted">${esc(err.message)}</p>`; updateUnread(0); return; }
  }
  chat.timer = setTimeout(chatSync, document.hidden ? 30000 : 4000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && chat.token) chatSync(); });

function applyChat(d) {
  chat.data = d;
  const incoming = [];
  for (const t of THREADS) {
    const th = d[t];
    if (!th) continue;
    for (const m of th.msgs) {
      if (!m.mine && !chat.known[t].has(m.id) && chat.synced) incoming.push({ t, m });
      chat.known[t].add(m.id);
    }
    chat.pending[t] = chat.pending[t].filter((p) => !th.msgs.some((m) => m.id === p.id));
  }
  chat.synced = true;
  renderChat();
  if (incoming.length) {
    chime();
    const last = incoming[incoming.length - 1];
    if (document.hidden || location.hash !== '#giftee') {
      notify(last.t === 'santa' ? SANTA_LABEL : d.giftee.name, last.m.t);
    }
  }
  markRead();
}

function renderChat() {
  const d = chat.data;
  if (!d) return;
  let total = 0;
  for (const t of THREADS) {
    const log = $('#chatLog-' + t);
    if (!log) continue;
    const th = d[t];
    const form = $(`.chat__form[data-thread="${t}"]`);
    if (!th) {
      log.innerHTML = noThreadHtml(t);
      form.hidden = true;
      continue;
    }
    form.hidden = false;
    total += th.unread;
    const badge = $('#chatBadge-' + t);
    badge.hidden = !th.unread;
    badge.textContent = th.unread;
    const msgs = th.msgs.concat(chat.pending[t]);
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    const html = msgsHtml(t, th, msgs);
    if (log._html !== html) { log.innerHTML = html; log._html = html; }
    if (nearBottom || chat.stick === t || !log.dataset.init) { log.scrollTop = log.scrollHeight; log.dataset.init = '1'; }
  }
  chat.stick = '';
  updateUnread(total);
}

const noThreadHtml = (t) => `<p class="muted small chat__empty">${t === 'santa' ? 'Your Secret Santa has not been assigned yet. Check back soon.' : 'You have no giftee yet.'}</p>`;

function msgsHtml(t, th, msgs) {
  const lastMine = [...msgs].reverse().find((m) => m.mine && !m.pending && !m.failed);
  return msgs.length ? msgs.map((m) => `
      <div class="msg ${m.mine ? 'msg--mine' : 'msg--them'}${m.pending ? ' msg--pending' : ''}${m.failed ? ' msg--failed' : ''}">
        <p>${esc(m.t)}</p>
        <span class="msg__meta">${m.failed ? `Not sent. <button type="button" class="link link--btn" data-retry="${t}" data-id="${esc(m.id)}">Retry</button>` : m.pending ? 'Sending…' : msgTime(m.at)}${
          t === 'giftee' && m === lastMine && th.seenAt && th.seenAt >= m.at ? ' · Seen' : ''}</span>
      </div>`).join('') : `<p class="muted small chat__empty">${t === 'santa' ? 'No messages yet. Your Santa may reach out with a question.' : 'Say hello. Ask anything that helps you shop.'}</p>`;
}

function msgTime(iso) {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return d.toLocaleString('en-CA', today ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function updateUnread(n) {
  document.title = n ? `(${n}) ${BASE_TITLE}` : BASE_TITLE;
  const nav = $('[data-nav="giftee"]');
  let b = nav && nav.querySelector('.nav__badge');
  if (nav && n && !b) { b = document.createElement('span'); b.className = 'nav__badge'; nav.append(b); }
  if (b) { b.hidden = !n; b.textContent = n; }
}

// Marks a thread read only while someone can actually see it.
function markRead() {
  const d = chat.data;
  if (!d || document.hidden || location.hash !== '#giftee') return;
  for (const t of THREADS) {
    if (!d[t] || !d[t].unread || chat.reading[t]) continue;
    chat.reading[t] = true;
    chatCall('read', { thread: t }).then(applyChat).catch(() => {}).finally(() => { chat.reading[t] = false; });
  }
}
window.addEventListener('hashchange', () => setTimeout(markRead, 300));

async function sendMsg(t, text, id) {
  const p = { id: id || Math.random().toString(36).slice(2, 14), mine: true, t: text, at: new Date().toISOString(), pending: true };
  chat.pending[t] = chat.pending[t].filter((x) => x.id !== p.id).concat(p);
  chat.stick = t;
  renderChat();
  try {
    applyChat(await chatCall('send', { thread: t, text, cid: p.id }));
  } catch (err) {
    p.pending = false;
    p.failed = true;
    renderChat();
    toast(err.message);
  }
}

$('#revealOut').addEventListener('submit', (e) => {
  const f = e.target.closest('.chat__form');
  if (!f) return;
  e.preventDefault();
  const ta = f.querySelector('textarea');
  const text = ta.value.trim();
  if (!text) return;
  ta.value = '';
  ta.style.height = '';
  sendMsg(f.dataset.thread, text);
});
$('#revealOut').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('.chat__form textarea')) {
    e.preventDefault();
    e.target.closest('form').requestSubmit();
  }
});
$('#revealOut').addEventListener('input', (e) => {
  if (!e.target.matches('.chat__form textarea')) return;
  e.target.style.height = 'auto';
  e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px';
});
$('#revealOut').addEventListener('click', (e) => {
  const r = e.target.closest('[data-retry]');
  if (r) {
    const t = r.dataset.retry;
    const p = chat.pending[t].find((x) => x.id === r.dataset.id);
    if (p) sendMsg(t, p.t, p.id);
    return;
  }
  const a = e.target.closest('[data-alert]');
  if (a) {
    if (a.dataset.alert === 'sound') { ls.set('ss_sound', !soundOn()); if (soundOn()) { unlockAudio(); chime(true); } }
    if (a.dataset.alert === 'notify') Notification.requestPermission().then(renderAlerts);
    renderAlerts();
  }
});

/* chime + desktop alerts */
let audioCtx = null;
const soundOn = () => ls.get('ss_sound', false) === true;
function unlockAudio() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (_) {}
}
// Browsers block audio until the person interacts with the page, so re-unlock on the first click after a reload.
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => { if (soundOn()) unlockAudio(); }, { once: true, capture: true }));

function chime(force) {
  if (!soundOn() || !audioCtx || (!force && audioCtx.state !== 'running')) return;
  const now = audioCtx.currentTime;
  [[1318.5, 0], [1760, 0.12]].forEach(([f, dt]) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, now + dt);
    g.gain.exponentialRampToValueAtTime(0.18, now + dt + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dt + 0.6);
    o.connect(g).connect(audioCtx.destination);
    o.start(now + dt);
    o.stop(now + dt + 0.65);
  });
}

function notify(title, text) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(title, { body: text.length > 120 ? text.slice(0, 117) + '…' : text, tag: 'ss-chat', icon: '/favicon.svg' });
    n.onclick = () => { window.focus(); location.hash = '#giftee'; n.close(); };
  } catch (_) {}
}

function renderAlerts() {
  const el = $('#chatAlerts');
  if (!el) return;
  const hasN = 'Notification' in window;
  const perm = hasN ? Notification.permission : 'unsupported';
  el.innerHTML = `
    <button type="button" class="mini" data-alert="sound" aria-pressed="${soundOn()}">${
      ls.get('ss_sound', null) === null ? '🔔 Enable sounds' : soundOn() ? '🔔 Sound on' : '🔕 Muted'}</button>${
    perm === 'default' ? '<button type="button" class="mini" data-alert="notify">🖥️ Desktop alerts</button>'
      : perm === 'granted' ? '<span class="chat__ok small">🖥️ Desktop alerts on</span>'
      : perm === 'denied' ? '<span class="muted small">Desktop alerts are blocked in your browser settings.</span>' : ''}`;
}

/* ---------------- rules ---------------- */
function renderAgreement() {
  const A = [
    ['Definitions', [
      ['1.1', '"Gift" means any tangible item, gift card or experience delivered in good faith, excluding any precedent, binder, or highlighter set taken from the supply room.'],
      ['1.2', '"Santa" means the student assigned by the Draw to a Giftee. "Giftee" means the student on the receiving end. Everyone is both. Do not overthink it; you will be tempted to.'],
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
      ['4.2', 'Regifting is strictly prohibited and constitutes a punishable offence. Any Santa found to have regifted shall, upon conviction by the class, be sentenced to 100 hours of mandatory AI training, to be served consecutively and without the possibility of docketing.'],
      ['4.3', 'Gifts shall be delivered at the exchange. Time is of the essence, unlike your last memo.'],
    ]],
    ['General', [
      ['5.1', 'This Agreement is governed by the laws of the North Pole and the federal laws of holiday cheer applicable therein.'],
      ['5.2', 'This Agreement may be executed in counterparts, by electronic signature, or by nodding enthusiastically at the holiday social.'],
      ['5.3', 'Nothing in this Agreement constitutes legal advice. Nothing in this Agreement is billable.'],
    ]],
  ];
  $('#agreement').innerHTML =
    A.map(([h, cl]) => `<h3>${esc(h)}</h3><ol>${cl.map(([n, t]) => `<li><b>${n}</b><span>${esc(t)}</span></li>`).join('')}</ol>`).join('') +
    `<div class="sig"><div>HoHoHo LLP<br />Per: The Articling Class, authorized signatories (all ${(state.registry && state.registry.classSize) || 24} of us)</div><div>Per: Santa Claus<br />I have authority to bind the North Pole</div></div>`;
}

/* ---------------- admin ---------------- */
async function adminCall(action, extra = {}) {
  return api('admin', { body: { action, ...extra }, headers: { 'x-admin-key': encodeURIComponent(state.adminKey.trim()) } });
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
  const filed = new Set(s.students.map((st) => st.name.toLowerCase()));
  const unmatched = s.students.filter((st) => !st.inDraw).length + (s.partial ? 1 : 0); // + the chain's open end
  // (after a full draw, unmatched = late filers waiting for "Match the remaining")
  const lateNames = s.students.filter((st) => !st.inDraw).map((st) => st.name).join(' and ');
  const missing = ((state.registry && state.registry.roster) || []).filter((n) => !filed.has(n.toLowerCase()));
  p.innerHTML = `
    <div class="admin-grid">
      <div class="panel">
        <div class="panel__head"><h2 class="h3">The draw</h2>${s.partial ? '<span class="tag">First pass ' + fmtDate(s.drawnAt) + '</span>' : s.drawn ? '<span class="tag tag--ok">Drawn ' + fmtDate(s.drawnAt) + '</span>' : '<span class="tag">Not drawn</span>'}</div>
        <p class="muted">${s.students.length} of ${s.classSize} wishlists on file. The draw unlocks at <strong>${s.minForDraw}</strong>.</p>
        ${quorumBar(s.students.length, s.minForDraw, s.classSize)}
        ${missing.length ? `<p class="small"><strong>Not filed yet (${missing.length}):</strong> ${missing.map(esc).join(', ')}</p>` : ''}
        <div class="admin-actions">
          ${s.partial
            ? `${s.students.length >= s.classSize
                ? `<button class="btn btn--red" data-a="complete">Match the remaining ${unmatched} (complete the draw)</button>`
                : `<button class="btn btn--ghost" data-a="completeanyway">Match the remaining ${unmatched} now (${s.classSize - s.students.length} still unfiled)</button>`}<button class="btn btn--ghost" data-a="undraw">Undo draw</button>`
            : s.drawn
            ? `${unmatched >= 3 ? `<button class="btn btn--red" data-a="remaining">Match the remaining ${unmatched} (separate loop)</button>` : ''}${unmatched ? `
              <div class="splice">
                <label class="small" for="spliceVia">Add ${esc(lateNames)} to the loop. Whose giftee changes?</label>
                <select id="spliceVia"><option value="">Random (someone who hasn't chatted yet)</option>${s.students.filter((st) => st.inDraw)
                  .sort((x, y) => x.name.localeCompare(y.name)).map((st) => `<option value="${esc(st.key)}">${esc(st.name)}</option>`).join('')}</select>
                <button class="btn btn--red" data-a="splice">Add to the loop</button>
              </div>` : ''}${(s.leftOut || []).length === 2 ? `<button class="btn btn--red" data-a="pairlast">Match ${s.leftOut.map(esc).join(' and ')} with each other</button>` : ''}<button class="btn btn--ghost" data-a="redraw">Re-run draw (new assignments)</button><button class="btn btn--ghost" data-a="undraw">Undo draw</button>`
            : s.students.length >= s.minForDraw
            ? `<button class="btn btn--red" data-a="draw">Run the draw</button>`
            : `<button class="btn btn--red" disabled>Locked: ${s.minForDraw - s.students.length} more needed</button>${
                s.students.length >= 3 ? `<button class="btn btn--ghost" data-a="early">Early first pass: match ${s.students.length - 1} of ${s.students.length} now, rest later</button><button class="btn btn--ghost" data-a="drawanyway">Draw anyway with ${s.students.length} (not recommended)</button>` : ''}`}
        </div>
        ${s.partial ? `<p class="small muted">First pass is in: ${s.students.length - unmatched} have a giftee. Late filers can still sign up. Nothing changes publicly until you complete the draw, and nobody's existing giftee changes then either.</p>` : ''}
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
    </div>${s.master ? masterHtml() : ''}`;
  if (s.master && state.persona) await showPersona(state.persona);
}

/* master view: unlocked only by the MASTER_KEY, view-only */
function masterHtml() {
  const names = ((state.registry && state.registry.roster) || []).slice().sort((x, y) => x.localeCompare(y));
  return `
    <section class="panel master">
      <div class="panel__head"><h2 class="h3">Master view</h2><span class="tag">View only</span></div>
      <p class="muted small">Pick a person to see their screen as it stands. Nothing you open here is marked as read.</p>
      <div class="master__names">${names.map((n) => `<button class="mini" data-a="persona" data-k="${esc(n.toLowerCase())}">${esc(n)}</button>`).join('')}</div>
      <div id="personaOut"></div>
    </section>`;
}

async function showPersona(key) {
  const p = await adminCall('persona', { key });
  state.persona = key;
  const out = $('#personaOut');
  if (!out) return;
  $('#adminPanel').querySelectorAll('[data-a="persona"]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.k === key)));
  const g = p.envelope && p.envelope.giftee;
  const jump = (k, n) => `<button class="link link--btn" data-a="persona" data-k="${esc(k)}">${esc(n)}</button>`;
  const w = p.wishlist;
  out.innerHTML = `
    <div class="master__facts">
      <h3 class="h3">${esc(p.name)}</h3>
      <p class="small">Santa: ${p.santa ? jump(p.santa.key, p.santa.name) : 'none yet'} · Giftee: ${g ? jump(g.name.toLowerCase(), g.name) : p.filed ? 'none yet' : 'hidden until they file'} <button class="mini" data-a="persona" data-k="${esc(key)}">Refresh</button></p>
      <p class="small"><strong>Their own wishlist:</strong> ${w ? w.items.map((it) => esc(it.title) + (it.detail ? ` (${esc(it.detail)})` : '')).join('; ') + (w.note ? `. Note: ${esc(w.note)}` : '') : 'not filed'}</p>
    </div>
    <p class="eyebrow">What ${esc(p.name)} sees</p>
    ${p.filed ? envelopeHtml(p.envelope) : '<p class="form-msg err">No wishlist on file under that name. Submit yours first.</p>'}
    ${g ? `<div class="chat">${chatShellHtml(g.name, 'm-')}</div>` : ''}`;
  if (!g) return;
  out.querySelectorAll('.chat__form').forEach((f) => f.querySelectorAll('textarea, button').forEach((x) => { x.disabled = true; }));
  for (const t of THREADS) {
    const th = p.chat[t];
    const log = $('#m-chatLog-' + t);
    log.innerHTML = th ? msgsHtml(t, th, th.msgs) : noThreadHtml(t);
    log.scrollTop = log.scrollHeight;
    if (!th) { out.querySelector(`.chat__form[data-thread="${t}"]`).hidden = true; continue; }
    const badge = $('#m-chatBadge-' + t);
    badge.hidden = !th.unread;
    badge.textContent = th.unread;
  }
}

$('#adminPanel').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const a = b.dataset.a, k = b.dataset.k;
  try {
    if (a === 'persona') return await showPersona(k);
    if (a === 'draw') await adminCall('draw');
    if (a === 'drawanyway') {
      if (!confirmInline(b, 'Click again: late filers will be left out.')) return;
      await adminCall('draw', { override: true });
    }
    if (a === 'early') {
      if (!confirmInline(b, 'Click again: everyone filed so far but one gets a giftee now.')) return;
      await adminCall('earlyDraw');
    }
    if (a === 'complete') await adminCall('completeDraw');
    if (a === 'splice') {
      if (!confirmInline(b, 'Click again: one person gets a new giftee.')) return;
      const r = await adminCall('spliceRemaining', { via: $('#spliceVia').value });
      toast(`Added. ${r.changed} now has a new giftee; let them know to reopen their envelope.`);
    }
    if (a === 'pairlast') {
      if (!confirmInline(b, 'Click again: these two get each other. Nobody else changes.')) return;
      const r = await adminCall('pairLast');
      toast(`${r.names.join(' and ')} are matched. Each sees their giftee once they file.`);
    }
    if (a === 'remaining') {
      if (!confirmInline(b, 'Click again: the unmatched people form their own loop. Nobody else changes.')) return;
      await adminCall('matchRemaining');
    }
    if (a === 'completeanyway') {
      if (!confirmInline(b, 'Click again: anyone who files after this is left out.')) return;
      await adminCall('completeDraw', { override: true });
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
    await loadRegistry();
    await renderAdmin();
    if (a === 'draw' || a === 'redraw' || a === 'drawanyway' || a === 'complete' || a === 'completeanyway' || a === 'remaining') toast('Draw complete. Everyone can now open their envelope.');
    if (a === 'early') toast('First pass done. Matched people can open their envelopes; sign-ups stay open.');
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

/* ---------------- init ---------------- */
if (sitePass) hideGate();
else showGate();
$$('[data-budget]').forEach((el) => (el.textContent = EVENT.budget));
setItems();
renderPrecedents();
renderAgreement();
renderNameControls();
route();
tickCountdown();
setInterval(tickCountdown, 30000);
snow();
loadRegistry();

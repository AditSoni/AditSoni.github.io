// Aim trainer: shoot robbers, never civilians. Mouse or touch. Start from the top bar or /#play.
(function () {
  'use strict';
  const TOUCH = !matchMedia('(pointer: fine)').matches;   // phones/tablets: bigger targets, a bit more time

  const BEST_KEY = 'aim.best';
  const svg = (body, color) =>
    `<svg viewBox="0 0 40 48" aria-hidden="true"><g fill="${color}">${body}</g></svg>`;
  // Original, minimal figures: head + shoulders.
  const ROBBER = svg(
    '<circle cx="20" cy="14" r="11"/><path d="M2 48c0-12 8-20 18-20s18 8 18 20z"/>' +
    '<rect x="8" y="10" width="24" height="7" rx="3" fill="#07090d"/>' +
    '<circle cx="15" cy="13.5" r="2" fill="#ff3b5c"/><circle cx="25" cy="13.5" r="2" fill="#ff3b5c"/>', '#ff3b5c');
  const CIVILIAN = svg(
    '<circle cx="20" cy="14" r="11"/><path d="M2 48c0-12 8-20 18-20s18 8 18 20z"/>' +
    '<circle cx="16" cy="12" r="1.6" fill="#07090d"/><circle cx="24" cy="12" r="1.6" fill="#07090d"/>' +
    '<path d="M15 17q5 4 10 0" stroke="#07090d" stroke-width="1.6" fill="none"/>', '#29e7ff');

  // ---------- UI ----------
  const nav = document.querySelector('.topbar nav');
  const startBtn = document.createElement('button');
  startBtn.className = 'aim-start';
  startBtn.innerHTML = '<span class="aim-dot"></span>Aim trainer';
  nav.prepend(startBtn);

  const layer = document.createElement('div');
  layer.className = 'aim-layer';
  layer.hidden = true;
  layer.innerHTML = `
    <div class="aim-hud">
      <div><span>SCORE</span><b id="aim-score">0</b></div>
      <div><span>COMBO</span><b id="aim-combo">x1</b></div>
      <div><span>LIVES</span><b id="aim-lives">♥♥♥</b></div>
      <div><span>BEST</span><b id="aim-best">0</b></div>
      <div class="aim-tip">Shoot <i class="r">robbers</i> · never <i class="c">civilians</i> · Esc to quit</div>
    </div>
    <div class="aim-center" id="aim-center"></div>`;
  document.body.appendChild(layer);
  const $ = id => document.getElementById(id);

  // ---------- state ----------
  let st = null;

  function reset() {
    st = { score: 0, combo: 1, streak: 0, lives: 3, hits: 0, shots: 0, running: false, timers: new Set(), alive: new Set() };
    $('aim-best').textContent = (+localStorage.getItem(BEST_KEY) || 0).toLocaleString('en-US');
    hud();
  }
  function hud() {
    $('aim-score').textContent = st.score.toLocaleString('en-US');
    $('aim-combo').textContent = 'x' + st.combo;
    $('aim-lives').textContent = '♥'.repeat(st.lives) + '♡'.repeat(3 - st.lives);
  }
  const later = (fn, ms) => { const t = setTimeout(() => { st.timers.delete(t); fn(); }, ms); st.timers.add(t); return t; };
  function clearAll() {
    st.timers.forEach(clearTimeout); st.timers.clear();
    st.alive.forEach(el => el.remove()); st.alive.clear();
  }

  // difficulty ramps with score
  const level = () => Math.min(12, Math.floor(st.score / 1200));
  const spawnEvery = () => Math.max(380, 900 - level() * 45);
  const lifeMs = () => Math.max(700, 1700 - level() * 85) * (TOUCH ? 1.2 : 1);
  const civChance = () => Math.min(0.32, 0.16 + level() * 0.015);

  function spawn() {
    if (!st.running) return;
    const civ = Math.random() < civChance();
    const size = (TOUCH ? 46 : 34) + Math.random() * 14 - level() * (TOUCH ? 0.5 : 1);
    const el = document.createElement('button');
    el.className = 'aim-target ' + (civ ? 'civ' : 'rob');
    el.innerHTML = (civ ? CIVILIAN : ROBBER) + (civ ? '<span class="aim-tag">HOSTAGE</span>' : '');
    el.style.width = size + 'px';
    el.style.height = size * 1.2 + 'px';
    const pad = TOUCH ? 12 : 40;
    const top = layer.querySelector('.aim-hud').getBoundingClientRect().bottom + 24;  // stay below the HUD
    el.style.left = pad + Math.random() * (innerWidth - 2 * pad - size) + 'px';
    el.style.top = top + Math.random() * Math.max(10, innerHeight - top - 30 - size * 1.2) + 'px';
    el.addEventListener('pointerdown', e => { e.stopPropagation(); shoot(el, civ, e); });
    layer.appendChild(el);
    st.alive.add(el);
    const life = civ ? lifeMs() * 1.3 : lifeMs();
    el.style.setProperty('--life', life + 'ms');
    later(() => {
      if (!st.alive.has(el)) return;
      st.alive.delete(el); el.classList.add('gone'); setTimeout(() => el.remove(), 200);
      if (!civ) { // a robber escaped
        st.lives--; st.combo = 1; st.streak = 0; hud(); flash('ESCAPED', 'r', el);
        if (st.lives <= 0) gameOver('The robbers got away.');
      }
    }, life);
    later(spawn, spawnEvery() * (0.7 + Math.random() * 0.6));
  }

  function shoot(el, civ, e) {
    if (!st.running || !st.alive.has(el)) return;
    st.shots++;
    st.alive.delete(el);
    if (civ) { el.classList.add('down'); setTimeout(() => el.remove(), 900); return gameOver('You shot a civilian.'); }
    st.hits++; st.streak++;
    st.combo = Math.min(8, 1 + Math.floor(st.streak / 4));
    const pts = 100 * st.combo;
    st.score += pts; hud();
    el.classList.add('down'); setTimeout(() => el.remove(), 250);
    flash('+' + pts, 'y', null, e.clientX, e.clientY);
  }

  function flash(text, cls, el, x, y) {
    const f = document.createElement('div');
    f.className = 'aim-pop ' + cls; f.textContent = text;
    const r = el ? el.getBoundingClientRect() : null;
    f.style.left = (r ? r.left + r.width / 2 : x) + 'px';
    f.style.top = (r ? r.top : y) + 'px';
    layer.appendChild(f); setTimeout(() => f.remove(), 700);
  }

  function center(html) { $('aim-center').innerHTML = html; }

  function start() {
    if (st && st.running) return;
    reset(); clearAll();
    layer.hidden = false; document.body.classList.add('aim-on');
    let n = 3;
    const tick = () => {
      if (n === 0) { center(''); st.running = true; spawn(); return; }
      center(`<div class="aim-count">${n}</div><p>Shoot the <i class="r">robbers</i>. Never shoot <i class="c">civilians</i>.</p>`);
      n--; later(tick, 700);
    };
    tick();
  }

  function gameOver(reason) {
    st.running = false; clearAll();
    const best = Math.max(st.score, +localStorage.getItem(BEST_KEY) || 0);
    const record = st.score > 0 && st.score >= best && st.score > (+localStorage.getItem(BEST_KEY) || 0);
    localStorage.setItem(BEST_KEY, best);
    $('aim-best').textContent = best.toLocaleString('en-US');
    const acc = st.shots ? Math.round((st.hits / st.shots) * 100) : 0;
    center(`
      <div class="aim-over panel">
        <div class="slot-k">${record ? 'New record' : 'Game over'}</div>
        <h3>${reason}</h3>
        <div class="aim-res">
          <div><b>${st.score.toLocaleString('en-US')}</b><span>Score</span></div>
          <div><b>${st.hits}</b><span>Robbers down</span></div>
          <div><b>${acc}%</b><span>Accuracy</span></div>
          <div><b>${best.toLocaleString('en-US')}</b><span>Best</span></div>
        </div>
        <div class="actions"><button class="btn primary" data-a="again">Play again</button><button class="btn" data-a="exit">Exit</button></div>
      </div>`);
  }

  function exit() {
    if (st) { st.running = false; clearAll(); }
    layer.hidden = true; document.body.classList.remove('aim-on'); center('');
    if (location.hash === '#play') history.replaceState(null, '', location.pathname);
  }

  // empty-space click = missed shot (breaks combo)
  layer.addEventListener('pointerdown', e => {
    if (TOUCH) { const h = document.createElement('div'); h.className = 'hit'; h.style.left = e.clientX + 'px'; h.style.top = e.clientY + 'px';
      document.body.appendChild(h); setTimeout(() => h.remove(), 300); }
    const a = e.target.closest('[data-a]');
    if (a) { a.dataset.a === 'again' ? start() : exit(); return; }
    if (!st || !st.running || e.target.closest('.aim-target')) return;
    st.shots++; st.streak = 0; st.combo = 1; hud();
    flash('MISS', 'm', null, e.clientX, e.clientY);
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !layer.hidden) exit(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && st && st.running) gameOver('Paused: you left the tab.'); });
  startBtn.addEventListener('click', start);
  if (location.hash === '#play') start();
})();

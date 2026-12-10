// Daily digest reader. Data: ../digests.json (built by the ai-run bridge on every save).
// Routes: #/YYYY-MM-DD (a digest) · #/search?q=...  · #/archive.  ?s=AI,Money filters sections.
(function (root) {
  'use strict';

  // ---------- pure helpers (also unit-tested in node) ----------
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function inline(text) {
    let t = esc(text);
    t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, url) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`);
    t = t.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, pre, url) =>
      `${pre}<a href="${url}" target="_blank" rel="noopener noreferrer">${url.length > 60 ? url.slice(0, 57) + '…' : url}</a>`);
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,:;!?]|$)/g, '$1<em>$2</em>');
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    return t;
  }

  // Small Markdown renderer for the digest format: headings, nested -/*/• and 1. lists, paragraphs, rules.
  function markdown(md) {
    const out = [], stack = []; // stack of {type:'ul'|'ol', indent}
    let para = [];
    const flushPara = () => { if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; } };
    const closeLists = (indent) => {
      while (stack.length && stack[stack.length - 1].indent >= indent) out.push(`</li></${stack.pop().type}>`);
    };
    for (const raw of md.replace(/\r/g, '').split('\n')) {
      const line = raw.replace(/\t/g, '    ');
      if (!line.trim()) { flushPara(); continue; }
      const h = line.match(/^(#{1,6})\s+(.*)$/);
      const li = line.match(/^(\s*)([-*•]|\d+[.)])\s+(.*)$/);
      if (h) { flushPara(); closeLists(0); const n = Math.min(6, h[1].length + 1); out.push(`<h${n}>${inline(h[2])}</h${n}>`); continue; }
      if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) { flushPara(); closeLists(0); out.push('<hr>'); continue; }
      if (li) {
        flushPara();
        const indent = li[1].length, type = /\d/.test(li[2]) ? 'ol' : 'ul';
        const top = stack[stack.length - 1];
        if (!top || indent > top.indent) { out.push(`<${type}><li>`); stack.push({ type, indent }); }
        else {
          closeLists(indent + 1);
          const cur = stack[stack.length - 1];
          if (cur && cur.indent === indent && cur.type === type) out.push('</li><li>');
          else { closeLists(indent); out.push(`<${type}><li>`); stack.push({ type, indent }); }
        }
        out.push(inline(li[3]));
        continue;
      }
      if (stack.length && /^\s+/.test(line)) { out.push(' ' + inline(line.trim())); continue; } // continuation
      closeLists(0);
      para.push(line.trim());
    }
    flushPara(); closeLists(0);
    return out.join('');
  }

  const sectionKey = name => name.replace(/\s*\(\d+ items?\)\s*$/, '').trim();

  // Search: every word must appear in the section (case-insensitive). Returns [{date, section, snippet}].
  function search(digests, query, sections) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const hits = [];
    for (const d of digests) {
      for (const s of d.sections) {
        if (sections && sections.length && !sections.includes(sectionKey(s.name))) continue;
        const text = s.md.toLowerCase();
        if (!words.every(w => text.includes(w))) continue;
        const lines = s.md.split('\n').filter(l => words.some(w => l.toLowerCase().includes(w)));
        hits.push({ date: d.date, section: sectionKey(s.name), snippet: lines.slice(0, 3).join('\n'),
                    score: words.reduce((n, w) => n + text.split(w).length - 1, 0) });
      }
    }
    return hits.sort((a, b) => b.date.localeCompare(a.date) || b.score - a.score);
  }

  function highlight(html, query) {
    const words = query.split(/\s+/).filter(w => w.length > 1).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!words.length) return html;
    const re = new RegExp('(' + words.join('|') + ')', 'gi');
    return html.split(/(<[^>]+>)/).map(p => p.startsWith('<') ? p : p.replace(re, '<mark>$1</mark>')).join('');
  }

  const api = { esc, inline, markdown, search, highlight, sectionKey };
  if (typeof module !== 'undefined') { module.exports = api; return; }

  // ---------- browser app ----------
  const $ = sel => document.querySelector(sel);
  let DATA = [];                // newest first
  let ALL_SECTIONS = [];

  const fmtDate = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined,
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const shortDate = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

  function parseRoute() {
    const h = location.hash.slice(1) || '/';
    const cut = h.indexOf('?');
    const path = decodeURIComponent(cut < 0 ? h : h.slice(0, cut)), qs = cut < 0 ? '' : h.slice(cut + 1);
    const params = new URLSearchParams(qs || '');
    const sections = (params.get('s') || '').split(',').filter(Boolean);
    return { path, q: params.get('q') || '', sections };
  }
  function go(path, q, sections) {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (sections && sections.length) p.set('s', sections.join(','));
    const s = p.toString();
    location.hash = path + (s ? '?' + s : '');
  }

  function renderFilters(active) {
    $('#filters').innerHTML = ALL_SECTIONS.map(s =>
      `<button class="chip${active.includes(s) ? ' on' : ''}" data-s="${esc(s)}">${esc(s)}</button>`).join('') +
      (active.length ? '<button class="chip clear" data-s="">Show all</button>' : '');
  }

  function renderDigest(date, sections, q) {
    const i = DATA.findIndex(d => d.date === date);
    const d = DATA[i];
    if (!d) { $('#main').innerHTML = `<p class="empty">No digest for ${esc(date)}.</p>`; return; }
    const newer = DATA[i - 1], older = DATA[i + 1];
    const shown = d.sections.filter(s => !sections.length || sections.includes(sectionKey(s.name)));
    let body = shown.map(s => `<section><h2>${inline(s.name)}</h2>${markdown(s.md)}</section>`).join('');
    if (q) body = highlight(body, q);
    $('#main').innerHTML =
      `<nav class="pager">
         ${older ? `<a href="#/${older.date}" class="btn">← ${shortDate(older.date)}</a>` : '<span></span>'}
         <input type="date" id="jump" value="${d.date}" min="${DATA[DATA.length - 1].date}" max="${DATA[0].date}">
         ${newer ? `<a href="#/${newer.date}" class="btn">${shortDate(newer.date)} →</a>` : '<span class="btn ghost">Latest</span>'}
       </nav>
       <h1>${fmtDate(d.date)}</h1>
       ${body || '<p class="empty">No sections match the filter.</p>'}
       ${d.footer ? `<p class="footer">${inline(d.footer)}</p>` : ''}`;
    $('#jump').onchange = e => {
      const want = e.target.value;
      const near = DATA.find(x => x.date <= want) || DATA[DATA.length - 1];  // nearest earlier digest
      go('/' + near.date, '', sections);
    };
    document.title = `Digest · ${shortDate(d.date)}`;
    window.scrollTo(0, 0);
  }

  function renderSearch(q, sections) {
    const hits = search(DATA, q, sections);
    $('#main').innerHTML = `<h1>${hits.length} result${hits.length === 1 ? '' : 's'} for “${esc(q)}”</h1>` +
      (hits.map(h => `<a class="hit" href="#/${h.date}?q=${encodeURIComponent(q)}${sections.length ? '&s=' + encodeURIComponent(sections.join(',')) : ''}">
          <div class="hit-head"><strong>${shortDate(h.date)}</strong> · ${esc(h.section)}</div>
          <div class="hit-body">${highlight(markdown(h.snippet), q)}</div></a>`).join('') ||
       '<p class="empty">Nothing found. Try fewer words or clear the section filter.</p>');
    document.title = `Search: ${q}`;
  }

  function renderArchive() {
    let html = '<h1>All digests</h1>', month = '';
    for (const d of DATA) {
      const m = d.date.slice(0, 7);
      if (m !== month) {
        if (month) html += '</ul>';
        html += `<h2>${new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2><ul class="archive">`;
        month = m;
      }
      const big = d.sections.find(s => /big picture/i.test(s.name));
      const teaser = big ? (big.md.match(/\*\*([^*]+)\*\*/) || [])[1] || '' : '';
      html += `<li><a href="#/${d.date}">${shortDate(d.date)}</a>${teaser ? ` <span class="muted">· ${esc(teaser)}</span>` : ''}</li>`;
    }
    $('#main').innerHTML = html + '</ul>';
    document.title = 'All digests';
  }

  function route() {
    const { path, q, sections } = parseRoute();
    renderFilters(sections);
    $('#q').value = q;
    if (path === '/search' && q) return renderSearch(q, sections);
    if (path === '/archive') return renderArchive();
    const m = path.match(/^\/(\d{4}-\d{2}-\d{2})$/);
    renderDigest(m ? m[1] : DATA[0].date, sections, q);
  }

  async function start() {
    try {
      const r = await fetch('digests.json', { cache: 'no-cache' });
      DATA = (await r.json()).digests;
    } catch (e) {
      $('#main').innerHTML = '<p class="empty">Could not load digests.json.</p>'; return;
    }
    if (!DATA.length) { $('#main').innerHTML = '<p class="empty">No digests yet.</p>'; return; }
    const seen = new Set();
    DATA.forEach(d => d.sections.forEach(s => seen.add(sectionKey(s.name))));
    ALL_SECTIONS = [...seen];

    $('#search').onsubmit = e => {
      e.preventDefault();
      const q = $('#q').value.trim();
      go(q ? '/search' : '/' + DATA[0].date, q, parseRoute().sections);
    };
    $('#filters').onclick = e => {
      const b = e.target.closest('.chip'); if (!b) return;
      const { path, q, sections } = parseRoute();
      const s = b.dataset.s;
      const next = !s ? [] : sections.includes(s) ? sections.filter(x => x !== s) : [...sections, s];
      go(path === '/' ? '/' + DATA[0].date : path, q, next);
    };
    window.addEventListener('hashchange', route);
    document.addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === '/') { e.preventDefault(); $('#q').focus(); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const a = [...document.querySelectorAll('.pager a')].find(x => x.textContent.includes(e.key === 'ArrowLeft' ? '←' : '→'));
        if (a) location.hash = a.getAttribute('href').slice(1);
      }
    });
    route();
  }
  start();
})(this);

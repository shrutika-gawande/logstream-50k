'use strict';
/* Virtualization: a FIXED POOL of .log-row nodes (never more than HARD_CAP) is re-bound to the
   visible slice of `view` on every scroll/data change. A spacer gives the scrollbar its true height. */
const ROW_H = 22, OVERSCAN = 4, HARD_CAP = 60, INITIAL = 50000, RATE = 25, MAX_TOTAL = 150000, TRIM = 10000;
document.documentElement.style.setProperty('--row', ROW_H + 'px');

const $ = id => document.getElementById(id);
const vp = $('viewport'), spacer = $('spacer'), slice = $('slice'), jump = $('jump');
const LEVELS = ['INFO', 'WARN', 'ERROR', 'DEBUG'];

/* adapter: change only this if your starter generator.js has another shape */
const adapt = l => ({
  id: l.id, ts: l.ts, level: l.level, svc: l.svc, msg: l.msg,
  hay: (l.level + ' ' + l.svc + ' ' + l.msg).toLowerCase()
});

let all = [];                  // every log, oldest first (ids ascending)
let view = [];                 // logs passing the level filter (same order)
const levels = new Set(LEVELS);
let matches = [], matchPos = -1, testFn = null, hlRe = null, hlVersion = 0;
let pinned = true, expectedTop = 0, lastTop = 0, running = false, loaded = false;
let rafId = 0, streamTimer = 0, lastTick = performance.now(), carry = 0, ro = null;
const pool = [];

/* ---------- row pool (hard DOM cap) ---------- */
function makeRow() {
  const r = document.createElement('div'); r.className = 'log-row'; r.hidden = true;
  for (const c of ['t', 'l', 's', 'm']) { const s = document.createElement('span'); s.className = c; r.append(s); }
  r._cells = r.children; return r;
}
function ensurePool() {
  // Even when zoomed out, .terminal has max-height = 48 rows, so we never need more than 48 + 2*OVERSCAN.
  const need = Math.min(Math.ceil(vp.clientHeight / ROW_H) + OVERSCAN * 2 + 1, HARD_CAP);
  while (pool.length < need) { const r = makeRow(); pool.push(r); slice.append(r); }
  while (pool.length > need) pool.pop().remove();
}
const pad = (n, w) => String(n).padStart(w, '0');
function fmtTime(ts) { const d = new Date(ts); return `${pad(d.getHours(), 2)}:${pad(d.getMinutes(), 2)}:${pad(d.getSeconds(), 2)}.${pad(d.getMilliseconds(), 3)}`; }
function fill(el, text) {                    // textContent / DOM nodes only: no innerHTML, no XSS
  if (!hlRe) { el.textContent = text; return; }
  const frag = document.createDocumentFragment(); let last = 0, m; hlRe.lastIndex = 0;
  while ((m = hlRe.exec(text))) {
    if (m[0] === '') { hlRe.lastIndex++; continue; }
    if (m.index > last) frag.append(text.slice(last, m.index));
    const mk = document.createElement('mark'); mk.textContent = m[0]; frag.append(mk); last = m.index + m[0].length;
  }
  frag.append(text.slice(last)); el.replaceChildren(frag);
}
function bind(row, idx) {
  const l = view[idx], cur = matchPos >= 0 && matches[matchPos] === idx;
  if (row._id === l.id && row._hl === hlVersion && row._cur === cur) return;     // already showing this row
  row._id = l.id; row._hl = hlVersion; row._cur = cur;
  row.className = 'log-row lv-' + l.level + (cur ? ' current' : '');
  const c = row._cells;
  c[0].textContent = fmtTime(l.ts); fill(c[1], l.level); fill(c[2], l.svc); fill(c[3], l.msg);
}

/* ---------- render (batched in rAF) ---------- */
const maxTop = () => Math.max(0, view.length * ROW_H - vp.clientHeight);
function setTop(v) { expectedTop = Math.min(Math.max(0, v), maxTop()); vp.scrollTop = expectedTop; }   // remember what WE wrote
function requestRender() { if (!rafId) rafId = requestAnimationFrame(render); }
function render() {
  rafId = 0;
  ensurePool();
  spacer.style.height = view.length * ROW_H + 'px';
  if (pinned) setTop(maxTop());                                                  // sticky auto-scroll
  const start = Math.max(0, Math.floor(vp.scrollTop / ROW_H) - OVERSCAN);
  slice.style.transform = `translateY(${start * ROW_H}px)`;
  for (let k = 0; k < pool.length; k++) {
    const idx = start + k, row = pool[k];
    if (idx < view.length) { bind(row, idx); row.hidden = false; } else row.hidden = true;
  }
  jump.hidden = pinned || !view.length;
  $('sTotal').textContent = all.length.toLocaleString();
  $('sFiltered').textContent = view.length.toLocaleString();
  $('sNodes').textContent = document.querySelectorAll('.log-row').length;
  $('matchCount').textContent = `${matchPos >= 0 ? matchPos + 1 : '–'} / ${matches.length}`;
}

/* ---------- data ---------- */
function lowerBound(arr, id) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].id < id) lo = m + 1; else hi = m; } return lo; }
function rebuildMatches() {
  matches = []; matchPos = -1;
  if (testFn) for (let i = 0; i < view.length; i++) if (testFn(view[i])) matches.push(i);
}
function rebuildView() {                       // filter changed or history trimmed
  const topIdx = Math.min(Math.floor(vp.scrollTop / ROW_H), view.length - 1);
  const anchor = view[topIdx];
  view = all.filter(l => levels.has(l.level));
  rebuildMatches(); hlVersion++;
  spacer.style.height = view.length * ROW_H + 'px';
  if (!pinned && anchor) setTop(lowerBound(view, anchor.id) * ROW_H);          // keep the same log at the top
  requestRender();
}
function ingest(raw) {
  const l = adapt(raw); all.push(l);
  if (levels.has(l.level)) { view.push(l); if (testFn && testFn(l)) matches.push(view.length - 1); }
}
function tick() {
  const now = performance.now(); carry += (now - lastTick) * RATE / 1000; lastTick = now;
  if (!running) return;
  let n = Math.min(Math.floor(carry), 100); carry -= Math.floor(carry);
  if (!n) return;
  while (n--) ingest(LogGenerator.next());
  if (all.length > MAX_TOTAL) { all.splice(0, TRIM); rebuildView(); } else requestRender();   // bounded memory
}

/* ---------- scrolling: user vs auto ---------- */
vp.addEventListener('scroll', () => {
  const t = vp.scrollTop, ours = Math.abs(t - expectedTop) < 1.5;               // did WE just write this position?
  if (!ours && t < lastTop - 0.5) pinned = false;                               // a position we didn't write, and it moved up
  if (vp.scrollHeight - t - vp.clientHeight < 3) pinned = true;                 // back at the bottom
  lastTop = t; requestRender();
});
vp.addEventListener('wheel', e => { if (e.deltaY < 0) { pinned = false; requestRender(); } }, { passive: true });  // immediate pause
vp.addEventListener('keydown', e => {
  if (['ArrowUp', 'PageUp', 'Home'].includes(e.key)) { pinned = false; requestRender(); }
  if (e.key === 'End') { pinned = true; requestRender(); }
});
jump.addEventListener('click', () => { pinned = true; requestRender(); vp.focus({ preventScroll: true }); });

/* ---------- filters ---------- */
$('levels').addEventListener('click', e => {
  const b = e.target.closest('[data-level]'); if (!b) return;
  const on = !levels.has(b.dataset.level);
  on ? levels.add(b.dataset.level) : levels.delete(b.dataset.level);
  b.setAttribute('aria-pressed', on); rebuildView();
});
$('pause').addEventListener('click', e => {
  running = !running; lastTick = performance.now(); carry = 0;
  e.currentTarget.setAttribute('aria-pressed', !running);
  e.currentTarget.textContent = running ? 'Pause stream' : 'Resume stream';
  $('sState').textContent = running ? 'live' : 'paused';
});

/* ---------- search + jump to match ---------- */
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let searchTimer = 0;
function applySearch() {
  const q = $('q').value; $('err').textContent = ''; testFn = null; hlRe = null;
  if (q) {
    try {
      if ($('rx').checked) { const re = new RegExp(q, 'i'); testFn = l => re.test(l.hay); hlRe = new RegExp(q, 'gi'); }
      else { const lq = q.toLowerCase(); testFn = l => l.hay.includes(lq); hlRe = new RegExp(escapeRe(q), 'gi'); }
    } catch { $('err').textContent = 'Invalid regular expression'; }
  }
  rebuildMatches(); hlVersion++; requestRender();
}
$('q').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(applySearch, 120); });
$('rx').addEventListener('change', applySearch);
function go(dir) {
  if (!matches.length) return;
  if (matchPos < 0) {                          // first press: nearest match from the current top row
    const top = Math.floor(vp.scrollTop / ROW_H);
    if (dir > 0) { matchPos = matches.findIndex(i => i >= top); if (matchPos < 0) matchPos = 0; }
    else { let p = matches.length - 1; while (p > 0 && matches[p] > top) p--; matchPos = p; }
  } else matchPos = (matchPos + dir + matches.length) % matches.length;
  pinned = false;
  const viewIdx = matches[matchPos];           // index into the FILTERED view, so scrollTop already accounts for the level filter
  setTop(viewIdx * ROW_H - vp.clientHeight / 2 + ROW_H / 2);
  hlVersion++; requestRender();
}
$('next').addEventListener('click', () => go(1));
$('prev').addEventListener('click', () => go(-1));
$('searchForm').addEventListener('submit', e => { e.preventDefault(); go(1); });
$('q').addEventListener('keydown', e => { if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); go(-1); } });

/* ---------- boot + teardown ---------- */
async function load() {
  const raw = LogGenerator.generate(INITIAL);
  for (let i = 0; i < raw.length; i += 10000) {                 // chunked so the first paint never blocks
    raw.slice(i, i + 10000).forEach(ingest);
    $('sState').textContent = `loading ${Math.min(i + 10000, INITIAL).toLocaleString()} / ${INITIAL.toLocaleString()}`;
    requestRender(); await new Promise(requestAnimationFrame);
  }
  loaded = true; running = true; lastTick = performance.now();
  $('sState').textContent = 'live'; requestRender();
  streamTimer = setInterval(tick, 100);
}
ro = new ResizeObserver(requestRender); ro.observe(vp);
window.addEventListener('beforeunload', () => { clearInterval(streamTimer); clearTimeout(searchTimer); cancelAnimationFrame(rafId); ro.disconnect(); });
render(); load();

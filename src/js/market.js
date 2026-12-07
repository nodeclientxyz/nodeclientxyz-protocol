import config from './config.js';
import { selectTop, pickPair, toRow, trendingRows, logoChain, price, money, percent, num } from './market-core.js';
import { poll, getJson } from './poll.js';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const BRAND = 'assets/logo-mark.png';
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const $ = (id) => document.getElementById(id);

function setIcon(box, letter, chain, force) {
  const key = chain.join('|');
  if (!force && box.dataset.key === key) return;
  box.dataset.key = key;
  let i = 0;
  const next = () => {
    if (i >= chain.length) { box.replaceChildren(letter); return; }
    const img = new Image();
    const src = chain[i++];
    img.alt = ''; img.width = 36; img.height = 36; img.referrerPolicy = 'no-referrer';
    if (src === BRAND) img.className = 'brandimg';
    img.onerror = next;
    img.src = src;
    box.replaceChildren(img);
  };
  next();
}

// Count up from the previous figure and flash the cell. First paint and reduced motion are instant.
function setNumber(node, value, format) {
  const had = node.dataset.v !== undefined && node.dataset.v !== '';
  const from = had ? Number(node.dataset.v) : null;
  node.dataset.v = value === null ? '' : String(value);
  const out = node.querySelector('span');
  cancelAnimationFrame(node._raf);
  if (!had || value === null || from === value || still) { out.textContent = format(value); return; }
  node.classList.remove('flash'); void node.offsetWidth; node.classList.add('flash');
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 600);
    out.textContent = format(from + (value - from) * (1 - (1 - k) ** 3));
    if (k < 1) node._raf = requestAnimationFrame(step); else out.textContent = format(value);
  };
  node._raf = requestAnimationFrame(step);
}

function cell(cls, label) {
  const c = el('span', 'num r ' + cls);
  if (label) c.append(el('small', null, label));
  c.append(el('span', null, '—'));
  return c;
}

function buildRow(rank, extra = '') {
  const row = el('a', 'brow spot ' + extra);
  const tok = el('span', 'tok');
  const names = el('span', 'names');
  names.append(el('b'), el('span'));
  tok.append(el('span', 'ico'), names);
  row.append(el('span', 'rank', String(rank)), tok, cell('price'), cell('chg'), cell('vol', 'vol'), cell('liq', 'liq'));
  return row;
}

function fillRow(row, data, chain) {
  const [sym, name] = row.querySelector('.names').children;
  sym.textContent = data.symbol; name.textContent = data.name;
  setIcon(row.querySelector('.ico'), (data.symbol || '?').charAt(0).toUpperCase(), chain);
  setNumber(row.querySelector('.price'), data.price, price);
  const chg = row.querySelector('.chg');
  chg.classList.toggle('up', data.change > 0);
  chg.classList.toggle('dn', data.change < 0);
  setNumber(chg, data.change, percent);
  setNumber(row.querySelector('.vol'), data.volume, money);
  setNumber(row.querySelector('.liq'), data.liquidity, money);
  if (data.url && data.url.startsWith('https://dexscreener.com/')) { row.href = data.url; row.target = '_blank'; row.rel = 'noopener noreferrer'; }
  else row.removeAttribute('href');
}

function skeleton(rank) {
  const row = el('div', 'brow skel');
  row.setAttribute('aria-hidden', 'true');
  const tok = el('span', 'tok');
  const names = el('span', 'names');
  names.append(el('i'), el('i'));
  tok.append(el('span', 'ico'), names);
  row.append(el('span', 'rank', String(rank)), tok);
  for (const c of ['price', 'chg', 'vol', 'liq']) { const s = el('span', 'num ' + c); const i = el('i'); i.style.width = '64px'; i.style.marginLeft = 'auto'; s.append(i); row.append(s); }
  return row;
}

function blankRow(rank) {
  const row = buildRow(rank);
  row.querySelector('.names b').textContent = '—';
  row.querySelector('.ico').textContent = '–';
  return row;
}

/* ---------- trending: governed by the market-source record alone */
function setPill(state, text) {
  const pill = $('pill');
  pill.dataset.state = state;
  $('pill-text').textContent = text;
}
function feedError(message) {
  const box = $('feed-error');
  box.hidden = !message;
  box.textContent = message || '';
}

const live = new Map();       // address -> row element
let lastRows = [];            // last good data, in rank order
let ownAddress = null;        // only used to drop a duplicate from rows 2-10

function drawTrending() {
  const host = $('rows');
  const wanted = trendingRows(lastRows, ownAddress);
  host.querySelectorAll('.brow:not(.own)').forEach((n) => { if (!n.dataset.addr || !wanted.some((r) => r.address === n.dataset.addr)) n.remove(); });
  wanted.forEach((data, i) => {
    let row = live.get(data.address);
    const fresh = !row || !row.isConnected;
    if (!row) { row = buildRow(i + 2); row.dataset.addr = data.address; live.set(data.address, row); }
    row.querySelector('.rank').textContent = String(i + 2);
    fillRow(row, data, logoChain(data.image));
    if (fresh && !still) { row.style.setProperty('--d', i * 60 + 'ms'); row.classList.add('fadein'); row.addEventListener('animationend', (e) => { if (e.animationName === 'fadein') row.classList.remove('fadein'); }); }
    if (host.children[i + 1] !== row) host.insertBefore(row, host.children[i + 1] || null);
  });
}

function drawTicker() {
  const track = $('ticker');
  const make = (d, hidden) => {
    const t = el('span', 'tick');
    t.append(el('b', null, d.symbol), el('em', null, price(d.price)), el('span', null, percent(d.change)));
    if (hidden) t.setAttribute('aria-hidden', 'true');
    return t;
  };
  track.replaceChildren(...lastRows.map((d) => make(d, false)), ...lastRows.map((d) => make(d, true)));
  track.classList.toggle('run', !still && lastRows.length > 0);
}

function bars(id, key) {
  const list = lastRows.filter((r) => r[key] !== null).sort((a, b) => b[key] - a[key]);
  const max = Math.max(1, ...list.map((r) => r[key]));
  const total = list.reduce((sum, r) => sum + r[key], 0) || 1;
  $(id).replaceChildren(...list.map((r) => {
    const row = el('div', 'bar-row');
    const track = el('div', 'track'), fill = el('div', 'fill');
    fill.style.width = ((100 * r[key]) / max).toFixed(1) + '%';
    track.append(fill);
    const qty = el('span', 'qty');
    qty.append(el('b', null, money(r[key])), ` ${((100 * r[key]) / total).toFixed(0)}%`);
    row.append(el('span', 'name', r.symbol), track, qty);
    return row;
  }));
}

function drawHighlights() {
  const by = (key) => lastRows.filter((r) => r[key] !== null).sort((a, b) => b[key] - a[key])[0];
  const up = by('change'), deep = by('liquidity');
  const put = (id, text) => { $(id).textContent = text; };
  put('top-sym', up ? up.symbol : '—');
  put('top-sub', up ? `${percent(up.change)} across a day` : 'no movement figures');
  put('top-price', price(up?.price ?? null)); put('top-vol', money(up?.volume ?? null)); put('top-liq', money(up?.liquidity ?? null));
  put('deep-sym', deep ? deep.symbol : '—');
  put('deep-sub', deep ? `${money(deep.liquidity)} parked inside whichever pair trades most` : 'no liquidity figures');
  put('deep-price', price(deep?.price ?? null)); put('deep-move', percent(deep?.change ?? null)); put('deep-vol', money(deep?.volume ?? null));
  bars('bars-vol', 'volume');
  bars('bars-liq', 'liquidity');
  $('chips-boost').replaceChildren(...lastRows.map((r) => {
    const chip = el('span', 'chip');
    chip.append(r.symbol + ' ', el('b', null, r.boost === null ? '—' : r.boost.toLocaleString('en-US')));
    return chip;
  }));
}

async function loadTrending() {
  const src = config['market-source'];
  try {
    const top = selectTop(await getJson(src.boostsUrl));
    if (!top.length) throw new Error('no Solana entries');
    const settled = await Promise.allSettled(top.map((t) => getJson(src.tokenUrl + encodeURIComponent(t.tokenAddress))));
    let failed = 0;
    const rows = top.map((t, i) => {
      const s = settled[i];
      const pair = s.status === 'fulfilled' ? pickPair(s.value, t.tokenAddress) : null;
      if (pair) return toRow(t.tokenAddress, pair);
      failed += 1;
      return lastRows.find((r) => r.address === t.tokenAddress) || toRow(t.tokenAddress, null);
    });
    if (failed === top.length) throw new Error('every price lookup failed');
    lastRows = rows.map((row, i) => ({ ...row, boost: num(top[i].totalAmount) }));
    drawTrending(); drawTicker(); drawHighlights();
    feedError(failed ? `${failed} price lookup(s) failed; those rows show dashes or earlier figures.` : '');
    setPill('live', 'market feed live');
  } catch (err) {
    if (lastRows.length) {
      feedError('DexScreener stopped answering. Holding earlier good figures while retrying.');
      setPill('down', 'feed retrying');
    } else {
      feedError('DexScreener stopped answering. Retrying with growing pauses.');
      setPill('down', 'feed offline');
      const host = $('rows');
      host.querySelectorAll('.brow:not(.own)').forEach((n) => n.remove());
      for (let i = 2; i <= 10; i++) host.append(blankRow(i));
      $('ticker').replaceChildren(el('span', 'tick', 'prices unavailable —'));
    }
    throw err;
  }
}

/* ---------- own token: governed by the CA record alone */
function startOwn(ca) {
  const src = config['market-source'];
  const slot = document.querySelector('.own');
  const row = buildRow(1, 'own');
  slot.replaceWith(row);
  const state = { dex: null, pump: null };
  const draw = () => {
    const d = state.dex ? toRow(ca, state.dex) : toRow(ca, null);
    if (!state.dex && state.pump) { d.symbol = state.pump.symbol || d.symbol; d.name = state.pump.name || d.name; }
    fillRow(row, d, logoChain(state.pump?.image_uri, d.image, BRAND));
  };
  draw();
  // two independent loops: neither source ever waits for the other
  poll(async () => {
    const body = await getJson(src.pairUrl + ca);
    const pair = pickPair(body?.pairs, ca);
    if (!pair) throw new Error('no pair yet');
    state.dex = pair; draw();
  });
  poll(async () => {
    const coin = await getJson(src.pumpUrl + ca);
    if (!coin || typeof coin !== 'object') throw new Error('no coin record');
    state.pump = coin; draw();
  });
}

export function startMarket() {
  const source = config['market-source'];
  if (source.state !== 'stated') { setPill('down', 'feed not configured'); return; }
  if (config.ca.state === 'stated') { ownAddress = config.ca.value; startOwn(ownAddress); }
  const host = $('rows');
  for (let i = 2; i <= 10; i++) host.append(skeleton(i));
  poll(loadTrending);
}

/* ---------- chain strip: governed by the rpc record */
export function startChain() {
  if (config.rpc.state !== 'stated') return;
  const state = (s, text) => { $('rpc-state').dataset.state = s; $('rpc-text').textContent = text; };
  const whole = (v) => (v === null ? '—' : Math.round(v).toLocaleString('en-US'));
  const set = (id, v, format = whole) => {
    const node = $(id);
    if (!node.firstElementChild) node.replaceChildren(el('span'));
    node.classList.add('num');
    setNumber(node, v, format);
  };
  poll(async () => {
    try {
      const body = JSON.stringify([
        { jsonrpc: '2.0', id: 1, method: 'getEpochInfo' },
        { jsonrpc: '2.0', id: 2, method: 'getRecentPerformanceSamples', params: [1] },
      ]);
      const out = await getJson(config.rpc.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      const info = out.find((r) => r.id === 1)?.result;
      const sample = out.find((r) => r.id === 2)?.result?.[0];
      if (!info) throw new Error('no epoch info');
      set('r-epoch', num(info.epoch));
      set('r-slot', num(info.absoluteSlot));
      set('r-height', num(info.blockHeight));
      set('r-tps', sample?.samplePeriodSecs ? (sample.numNonVoteTransactions ?? sample.numTransactions) / sample.samplePeriodSecs : null);
      set('r-pct', num((100 * info.slotIndex) / info.slotsInEpoch), (v) => (v === null ? '—' : v.toFixed(1) + '%'));
      state('live', 'answering');
    } catch (err) {
      state('down', 'no answer, retrying');
      throw err;
    }
  });
}

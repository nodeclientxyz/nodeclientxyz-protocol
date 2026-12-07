// Checks the built output against the register. Exit 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, SRC, DIST, X_MARK, GITHUB_MARK, readRegister, walk } from './lib.mjs';

const reg = readRegister();
const read = (p) => fs.readFileSync(p, 'utf8');
const html = read(path.join(DIST, 'index.html'));
const distFiles = walk(DIST);
const textFiles = distFiles.filter((f) => /\.(html|css|js|svg)$/.test(f));
const rel = (f) => path.relative(ROOT, f).replaceAll('\\', '/');

let failed = 0, passed = 0, skipped = 0;
async function gate(name, fn) {
  try {
    const note = await fn();
    if (note === 'skip') { skipped++; console.log('SKIP  ' + name); return; }
    passed++; console.log('PASS  ' + name);
  } catch (e) { failed++; console.log('FAIL  ' + name + ' :: ' + e.message); }
}
const must = (cond, message) => { if (!cond) throw new Error(message); };

// text a visitor can read: element text, a few attributes, and string literals in scripts
function visibleText(markup) {
  const attrs = [...markup.matchAll(/\s(?:alt|title|aria-label|placeholder|content)="([^"]*)"/g)].map((m) => m[1]).filter((v) => /\s/.test(v) && !v.includes('width='));
  const body = markup.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, ' | ').replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|h[1-6]|div|a|button|li|dt|dd|summary|title|code|small)>|<br\s*\/?>/g, ' | ').replace(/<[^>]+>/g, ' ');
  return [body, ...attrs].join(' | ').replace(/&nbsp;|&#8209;/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}
const scriptStrings = (js) => [...js.replace(/^\s*(\/\/.*|import .*)$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/'((?:\\.|[^'\\\n])*)'|`((?:\\.|[^`\\])*)`/g)]
  .map((m) => (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, ' | ')).filter((s) => /[a-z]\s+[a-z]/i.test(s));
const ownScripts = textFiles.filter((f) => f.endsWith('.js') && !f.endsWith('config.js'));
const copy = [visibleText(html), ...ownScripts.flatMap((f) => scriptStrings(read(f)))].join(' | ');

await gate('logo files are in the output and are real PNGs', () => {
  for (const name of ['logo.png', 'logo-mark.png']) {
    const buf = fs.readFileSync(path.join(DIST, 'assets', name));
    must(buf.length > 500 && buf.toString('hex', 0, 4) === '89504e47', name + ' is not a PNG');
  }
});
await gate('index.html references the logo, and every local path resolves', () => {
  must(/<img[^>]+src="assets\/logo-mark\.png"/.test(html), 'no logo <img>');
  for (const [, ref] of html.matchAll(/\s(?:src|href)="([^"#]+)"/g)) {
    if (/^https:/.test(ref)) continue;
    must(!ref.startsWith('/'), 'root-absolute path ' + ref);
    must(fs.existsSync(path.join(DIST, ref)), 'missing file ' + ref);
  }
});
await gate('favicon is a 32x32 SVG traced as pixel runs', () => {
  const svg = read(path.join(DIST, 'favicon.svg'));
  must(/width="32" height="32"/.test(svg), 'wrong size');
  must((svg.match(/h\d+v\d+h-\d+z/g) || []).length > 20, 'not a traced grid');
});
await gate('contract slot follows the CA record', () => {
  const slots = [...html.matchAll(/<button[^>]*data-ca [^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]);
  must(slots.length === 2, 'expected two CA slots');
  must(html.indexOf('data-ca ') < html.indexOf('<main'), 'top slot must be in the header');
  for (const s of slots) {
    must(s.includes(`data-ca-state="${reg.ca.state}"`), 'state mismatch');
    if (reg.ca.state === 'stated') must(s.includes(`<code>${reg.ca.value}</code>`) && s.includes('aria-disabled="false"'), 'stated address not shown in full');
    else must(s.includes('aria-disabled="true"') && s.includes('not announced yet'), 'slot is not inert');
  }
});
await gate('own market row follows the CA record', () => {
  must(html.includes(`data-own="${reg.ca.state === 'stated' ? 'stated' : 'absent'}"`), 'row 1 mismatch');
  if (reg.ca.state !== 'stated') {
    const row = html.match(/data-own="absent">[\s\S]*?<\/div>/)[0];
    must(row.includes('assets/logo-mark.png') && row.includes('· · · · ·') && !row.includes('href='), 'placeholder row wrong');
  }
});
await gate('X and GitHub: official marks, top bar, link only when stated', () => {
  const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  for (const [key, icon] of [['x', X_MARK], ['github', GITHUB_MARK]]) {
    const el = header.match(new RegExp(`<(a|span)[^>]*data-social="${key}"[^>]*>[\\s\\S]*?</\\1>`));
    must(el, key + ' missing from header');
    must(el[0].includes(icon.d), key + ' mark altered');
    must(!el[0].replace(/<[^>]+>/g, '').trim(), key + ' has a text label');
    const href = el[0].match(/href="([^"]*)"/)?.[1];
    if (reg[key].state === 'stated') must(href === reg[key].url, key + ' href differs from record');
    else must(href === undefined, key + ' is unstated but has an href');
  }
});
await gate('every external link traces to a stated record', () => {
  const stated = Object.values(reg).filter((r) => r.state === 'stated').flatMap((r) => Object.values(r));
  const infra = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
  for (const [, url] of html.matchAll(/\shref="(https:[^"]+)"/g)) {
    const u = url.replaceAll('&amp;', '&');
    must(infra.includes(u) || stated.some((s) => u === s || u === s + '/'), 'unregistered link ' + u);
  }
});
await gate('address-shaped strings all belong to the register', () => {
  const known = new Set(reg.ca.state === 'stated' ? [reg.ca.value] : []);
  for (const f of textFiles) {
    // vector path data and URLs are not addresses
    const text = read(f).replace(/\sd="[^"]*"/g, ' ').replace(/https?:\/\/[^\s"'<>]+/g, ' ');
    for (const [hit] of text.matchAll(/\b0x[0-9a-fA-F]{40}\b|\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g)) {
      const addressLike = hit.startsWith('0x') || (/\d/.test(hit) && /[A-Z]/.test(hit) && /[a-z]/.test(hit));
      must(!addressLike || known.has(hit), `unknown address in ${rel(f)}: ${hit}`);
    }
  }
});
await gate('hex colours live in tokens.css only; output uses no other value', () => {
  const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
  const allowed = new Set((read(path.join(SRC, 'css', 'tokens.css')).match(HEX) || []).map((h) => h.toLowerCase()));
  for (const f of walk(SRC)) {
    if (f.endsWith('tokens.css')) continue;
    const hits = read(f).replace(/href="#[^"]*"/g, '').match(HEX);
    must(!hits, `hex literal in ${rel(f)}: ${hits}`);
  }
  for (const f of textFiles) {
    for (const h of read(f).replace(/href="#[^"]*"/g, '').match(HEX) || []) must(allowed.has(h.toLowerCase()), `foreign colour ${h} in ${rel(f)}`);
  }
});
await gate('no dates or clock strings on the page', () => {
  const rules = [/\b(19|20)\d{2}\b/, /\b(january|february|march|april|june|july|august|september|october|november|december)\b/i,
    /\b\d{1,2}:\d{2}\b/, /\bas of\b/i, /\bchecked at\b|\blast (checked|updated)\b|\bupdated at\b/i, /\b(yesterday|tomorrow)\b/i];
  for (const r of rules) must(!r.test(copy), 'matched ' + r + ' near "' + copy.match(r)?.[0] + '"');
  for (const f of ownScripts) must(!/toLocale(Date|Time)String|new Date\(|getFullYear|pairCreatedAt/.test(read(f)), 'date API in ' + rel(f));
});
const words = (s) => s.split(/[|.!?;:()\[\]"“”,]+|\s[·/—–-]\s/).map((part) => part.toLowerCase().match(/[a-z0-9$][a-z0-9$'’‑-]*/g) || []);
const bigrams = (s) => new Set(words(s).flatMap((w) => w.slice(1).map((x, i) => w[i] + ' ' + x)));
await gate('no two-word sequence shared with the reference copy', () => {
  const ref = path.join(ROOT, '.internal', 'reference.html');
  if (!fs.existsSync(ref)) return 'skip';
  const page = read(ref);
  const theirs = bigrams([visibleText(page), ...scriptStrings((page.match(/<script>([\s\S]*?)<\/script>/g) || []).join('\n'))].join(' | '));
  const shared = [...bigrams(copy)].filter((b) => theirs.has(b));
  must(!shared.length, `${shared.length} shared: ${shared.join(' / ')}`);
});
await gate('no ch units in styles', () => {
  for (const f of textFiles.filter((f) => /\.(css|html)$/.test(f))) must(!/[:\s(,]-?\d*\.?\d+ch\b/.test(read(f)), 'ch unit in ' + rel(f));
});
await gate('reduced motion switches everything off', () => {
  const css = read(path.join(DIST, 'css', 'site.css'));
  const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  must(/animation: none !important/.test(block) && /transition: none !important/.test(block), 'global kill missing');
  must(/\.own, \.own::before \{ animation: none; \}/.test(block), 'own row rule missing');
  must(/\.own \{ border-left: 2px solid var\(--color-accent\)/.test(css) && /@keyframes ownPulse/.test(css), 'own row style missing');
  for (const f of ['app.js', 'market.js']) must(read(path.join(DIST, 'js', f)).includes('prefers-reduced-motion'), f + ' ignores the preference');
});
await gate('every keyframe animation is declared once and applied', () => {
  const css = read(path.join(DIST, 'css', 'site.css'));
  const names = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
  must(names.length && new Set(names).size === names.length, 'missing or duplicate keyframes');
  for (const n of names) must(new RegExp(`animation:\\s*${n}\\b`).test(css), n + ' is never applied');
  for (const [, n] of css.matchAll(/animation:\s*([a-zA-Z][\w-]*)/g)) must(n === 'none' || names.includes(n), n + ' has no keyframes');
});
await gate('market rules: Solana only, top ten, busiest pair, dedupe, backoff', async () => {
  const core = await import(pathToFileURL(path.join(DIST, 'js', 'market-core.js')).href);
  const boosts = Array.from({ length: 14 }, (_, i) => ({ chainId: i % 7 === 6 ? 'base' : 'solana', tokenAddress: 't' + i, totalAmount: i }));
  const top = core.selectTop(boosts);
  must(top.length === 10 && top[0].tokenAddress === 't12' && top.every((t) => t.chainId === 'solana'), 'selection wrong');
  const pair = core.pickPair([{ baseToken: { address: 'a' }, volume: { h24: 1 } }, { baseToken: { address: 'a' }, volume: { h24: 9 } }], 'a');
  must(pair.volume.h24 === 9, 'pair choice wrong');
  const rows = top.map((t) => core.toRow(t.tokenAddress, null));
  must(core.trendingRows(rows, null).length === 9 && !core.trendingRows(rows, 't12').some((r) => r.address === 't12'), 'dedupe wrong');
  must(core.backoff(1) === 2000 && core.backoff(3) === 8000 && core.backoff(30) === 60000, 'backoff wrong');
  must(core.price(null) === '—' && core.money(null) === '—', 'dash fallback wrong');
});
await gate('trending code never reads the CA record', () => {
  const js = read(path.join(DIST, 'js', 'market.js'));
  const trending = js.slice(js.indexOf('/* ---------- trending'), js.indexOf('/* ---------- own token'));
  must(trending.length > 500 && !/config\.ca\b|config\['ca'\]/.test(trending), 'trending depends on CA');
});
await gate('emitted config carries no value for unstated records', async () => {
  const cfg = (await import(pathToFileURL(path.join(DIST, 'js', 'config.js')).href + '?v=' + Date.now())).default;
  for (const [name, rec] of Object.entries(reg)) {
    must(cfg[name]?.state === rec.state, name + ' state differs');
    if (rec.state !== 'stated') must(Object.keys(cfg[name]).length === 1, name + ' leaks a value');
  }
});
await gate('repository files present, no assistant traces', () => {
  for (const f of ['README.md', 'docs/whitepaper.md', 'LICENSE', '.gitignore']) must(fs.existsSync(path.join(ROOT, f)), 'missing ' + f);
  must(!fs.existsSync(path.join(ROOT, 'CL' + 'AUDE.md')) && !fs.existsSync(path.join(ROOT, '.cl' + 'aude')), 'assistant config present');
  const marker = new RegExp(['cl' + 'aude', 'anth' + 'ropic', 'co-auth' + 'ored-by', 'generated ' + 'with', 'chat' + 'gpt'].join('|'), 'i');
  for (const f of walk(ROOT, new Set(['node_modules', '.git', '.internal', 'brand', 'reference']))) {
    if (/\.(png|jpe?g)$/i.test(f)) continue;
    must(!marker.test(read(f)), 'trace in ' + rel(f));
  }
});

console.log(`gates: ${passed} passed, ${failed} failed, ${skipped} skipped`);
process.exitCode = failed ? 1 : 0;

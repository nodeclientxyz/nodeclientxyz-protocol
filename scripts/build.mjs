import fs from 'node:fs';
import path from 'node:path';
import { ROOT, SRC, DIST, X_MARK, GITHUB_MARK, readRegister, publicRegister, handleOf } from './lib.mjs';
import { decode, encode, bbox, resize, trace } from './png.mjs';

const reg = readRegister();
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

if (!DIST.startsWith(ROOT + path.sep)) throw new Error('output must stay inside the project');
fs.rmSync(DIST, { recursive: true, force: true });
for (const dir of ['assets', 'css', 'js']) fs.mkdirSync(path.join(DIST, dir), { recursive: true });

/* ---------- logo: copied and resized into the output */
const LOGO = path.join(ROOT, 'brand', 'LOGO NODECLIENT PNG...png');   // transparent master
const OG = path.join(ROOT, 'brand', 'LOGO NODECLIENT JPG.jpg.jpeg');
fs.copyFileSync(LOGO, path.join(DIST, 'assets', 'logo.png'));
fs.copyFileSync(OG, path.join(DIST, 'assets', 'og.jpg'));
const master = decode(fs.readFileSync(LOGO));
fs.writeFileSync(path.join(DIST, 'assets', 'logo-mark.png'), encode(resize(master, bbox(master), 336)));

/* ---------- palette values come out of tokens.css, never from here */
const tokens = fs.readFileSync(path.join(SRC, 'css', 'tokens.css'), 'utf8');
const token = (name) => {
  const m = tokens.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error('missing token ' + name);
  return m[1];
};

/* ---------- favicon and hero mark: traced from the logo's own pixel grid */
const mark = trace(master);
const pathData = mark.runs.map((r) => `M${r.x} ${r.y}h${r.w}v${r.h}h-${r.w}z`).join('');
const side = Math.round(mark.width * 1.14);
fs.writeFileSync(path.join(DIST, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges">` +
  `<path fill="${token('color-blue')}" d="M0 0h${side}v${side}H0z"/>` +
  `<path fill="${token('color-white')}" transform="translate(${(side - mark.width) / 2} ${(side - mark.height) / 2})" d="${pathData}"/></svg>\n`);

let seed = 7;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const markSvg = `<svg viewBox="0 0 ${mark.width} ${mark.height}" shape-rendering="crispEdges">` + mark.runs.map((r) =>
  `<rect class="cell" x="${r.x}" y="${r.y}" width="${r.w + 1}" height="${r.h + 2}" fill="currentColor" style="--d:${Math.round((r.i + r.j) * 34 + rand() * 60)}ms"/>`).join('') + '</svg>';

/* ---------- register-driven fragments */
function social(key, label, icon) {
  const rec = reg[key];
  const svg = `<svg viewBox="${icon.viewBox}" aria-hidden="true"><path d="${icon.d}"/></svg>`;
  if (rec.state !== 'stated') return `<span class="social inert" data-social="${key}" role="img" aria-label="${label}: not announced yet" title="${label}: not announced yet">${svg}</span>`;
  const name = `${label}: ${handleOf(rec.url)}`;
  return `<a class="social" data-social="${key}" href="${esc(rec.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(name)}" title="${esc(name)}">${svg}</a>`;
}
function ca() {
  const on = reg.ca.state === 'stated';
  const text = on ? esc(reg.ca.value) : 'not announced yet';
  return `<button type="button" class="ca" data-ca data-ca-state="${reg.ca.state}" aria-disabled="${!on}"${on ? ' aria-label="Copy contract address"' : ' tabindex="-1"'}>` +
    `<span class="tag">CA</span><code>${text}</code><span class="fb" aria-live="polite">${on ? 'copy' : ''}</span></button>`;
}
function ownRow() {
  if (reg.ca.state === 'stated') return '<div class="brow own" data-own="stated"><span class="rank">1</span><span class="tok"><span class="ico"><img class="brandimg" src="assets/logo-mark.png" alt="" width="30" height="19"></span><span class="names"><b>Node Client</b><span>loading</span></span></span></div>';
  const dots = '· · · · ·';
  return '<div class="brow own" data-own="absent"><span class="rank">1</span><span class="tok"><span class="ico"><img class="brandimg" src="assets/logo-mark.png" alt="Node Client" width="30" height="19"></span>' +
    `<span class="names"><b>Node Client</b><span>token slot reserved</span></span></span>` +
    ['price', 'chg', 'vol', 'liq'].map((c) => `<span class="num r ${c}">${dots}</span>`).join('') + '</div>';
}
function status(key) {
  const rec = reg[key];
  if (rec.state === 'stated') return `<p class="status is-live"><span><b>Released.</b> <a href="${esc(rec.url)}">Open source link</a></span></p>`;
  return `<p class="status" data-part="${key}"><span><b>Planned.</b> No code to open yet.</span></p>`;
}

let html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
const values = {
  SITE_URL: reg.site.state === 'stated' ? reg.site.url : '',
  FONTS_URL: reg.fonts.state === 'stated' ? esc(reg.fonts.url) : '',
  THEME_COLOR: token('color-blue'),
  CHAIN: reg.chain.state === 'stated' ? esc(reg.chain.value) : '—',
  SOCIAL_X: social('x', 'X', X_MARK),
  SOCIAL_GITHUB: social('github', 'GitHub', GITHUB_MARK),
  CA_TOP: ca(),
  CA_BOTTOM: ca(),
  OWN_ROW: ownRow(),
  RPC_CMD: reg.rpc.state !== 'stated' ? '' : '<div class="cmd"><code><span>' +
    esc(`curl -s ${reg.rpc.url} -H "content-type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"getEpochInfo"}'`) +
    '</span></code><button class="copy" type="button">copy</button></div>',
  MARK_SVG: markSvg,
};
html = html.replace(/\{\{STATUS:([a-z-]+)\}\}/g, (_, k) => status(k)).replace(/\{\{([A-Z_]+)\}\}/g, (all, k) => {
  if (!(k in values)) throw new Error('unknown placeholder ' + all);
  return values[k];
});
fs.writeFileSync(path.join(DIST, 'index.html'), html);

for (const dir of ['css', 'js']) for (const file of fs.readdirSync(path.join(SRC, dir))) fs.copyFileSync(path.join(SRC, dir, file), path.join(DIST, dir, file));
fs.writeFileSync(path.join(DIST, 'js', 'config.js'), `export default ${JSON.stringify(publicRegister(reg), null, 2)};\n`);

console.log(`built ${path.relative(ROOT, DIST)}/ (ca: ${reg.ca.state}; mark grid ${mark.cols}x${mark.rows}, ${mark.runs.length} runs)`);

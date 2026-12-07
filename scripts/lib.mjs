import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SRC = path.join(ROOT, 'src');
export const DIST = path.resolve(ROOT, process.env.OUT || 'dist');
export const REGISTER = path.resolve(ROOT, process.env.REGISTER || 'src/register.json');
export const STATES = ['stated', 'absent', 'unconfirmed'];
export const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// Official marks. X: logo.svg inside the x-logo.zip of about.x.com's brand toolkit.
// GitHub: icons/mark-github-24.svg from the primer/octicons repository.
export const X_MARK = { viewBox: '0 0 1200 1227', d: 'M714.163 519.284L1160.89 0H1055.03L667.137 450.887L357.328 0H0L468.492 681.821L0 1226.37H105.866L515.491 750.218L842.672 1226.37H1200L714.137 519.284H714.163ZM569.165 687.828L521.697 619.934L144.011 79.6944H306.615L611.412 515.685L658.88 583.579L1055.08 1150.3H892.476L569.165 687.854V687.828Z' };
export const GITHUB_MARK = { viewBox: '0 0 24 24', d: 'M10.226 17.284c-2.965-.36-5.054-2.493-5.054-5.256 0-1.123.404-2.336 1.078-3.144-.292-.741-.247-2.314.09-2.965.898-.112 2.111.36 2.83 1.01.853-.269 1.752-.404 2.853-.404 1.1 0 1.999.135 2.807.382.696-.629 1.932-1.1 2.83-.988.315.606.36 2.179.067 2.942.72.854 1.101 2 1.101 3.167 0 2.763-2.089 4.852-5.098 5.234.763.494 1.28 1.572 1.28 2.807v2.336c0 .674.561 1.056 1.235.786 4.066-1.55 7.255-5.615 7.255-10.646C23.5 6.188 18.334 1 11.978 1 5.62 1 .5 6.188.5 12.545c0 4.986 3.167 9.12 7.435 10.669.606.225 1.19-.18 1.19-.786V20.63a2.9 2.9 0 0 1-1.078.224c-1.483 0-2.359-.808-2.987-2.313-.247-.607-.517-.966-1.034-1.033-.27-.023-.359-.135-.359-.27 0-.27.45-.471.898-.471.652 0 1.213.404 1.797 1.235.45.651.921.943 1.483.943.561 0 .92-.202 1.437-.719.382-.381.674-.718.944-.943' };

export function readRegister(file = REGISTER) {
  const reg = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [name, rec] of Object.entries(reg)) {
    if (!STATES.includes(rec.state)) throw new Error(`register "${name}": bad state ${rec.state}`);
    if (rec.state === 'stated' && Object.entries(rec).some(([k, v]) => k !== 'state' && !v)) throw new Error(`register "${name}": stated but empty`);
  }
  if (reg.ca.state === 'stated' && !MINT.test(reg.ca.value)) throw new Error('register "ca": not a Solana mint address');
  return reg;
}

// Unstated records keep their state and lose every value before anything is emitted.
export function publicRegister(reg) {
  return Object.fromEntries(Object.entries(reg).map(([name, rec]) => [name, rec.state === 'stated' ? rec : { state: rec.state }]));
}

export const handleOf = (url) => new URL(url).pathname.split('/').filter(Boolean)[0] || new URL(url).hostname;

export function walk(dir, skip = new Set(['node_modules', '.git'])) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (skip.has(e.name) ? [] : e.isDirectory() ? walk(path.join(dir, e.name), skip) : [path.join(dir, e.name)]));
}

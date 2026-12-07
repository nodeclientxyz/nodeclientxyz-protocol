// Mutation harness: break a copy of the output and require the gates to notice.
// Every anchor reads the current register, so it holds whatever state a record is in.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, DIST, readRegister } from './lib.mjs';

const reg = readRegister();
const work = path.join(ROOT, '.internal', 'mutant');
const edit = (file, from, to) => {
  const p = path.join(work, file), before = fs.readFileSync(p, 'utf8'), after = before.replace(from, to);
  if (after === before) throw new Error('anchor not found in ' + file);
  fs.writeFileSync(p, after);
};
const append = (file, text) => fs.appendFileSync(path.join(work, file), text);
const social = (key) => () => edit('index.html', new RegExp(`data-social="${key}"( href="[^"]*")?`), `data-social="${key}" href="https://example.invalid/${key}"`);
const flipped = reg.ca.state === 'stated' ? 'absent' : 'stated';

const mutations = {
  'wrong X link': social('x'),
  'wrong GitHub link': social('github'),
  'CA slot claims the other state': () => edit('index.html', `data-ca-state="${reg.ca.state}"`, `data-ca-state="${flipped}"`),
  'own row claims the other state': () => edit('index.html', /data-own="[a-z]+"/, `data-own="${flipped}"`),
  'logo deleted': () => fs.rmSync(path.join(work, 'assets', 'logo-mark.png')),
  'unknown address': () => edit('index.html', '</footer>', '<p>7Np41oeYqPefeNQEHSv1UDhYrehxin3NStELsSKCT4K2</p></footer>'),
  'unknown 0x address': () => edit('index.html', '</footer>', `<p>0x${'a1'.repeat(20)}</p></footer>`),
  'foreign colour': () => append('css/site.css', `\n.z { color: ${'#'}123456; }\n`),
  'visible year': () => edit('index.html', '</footer>', `<p>since ${2000 + 25}</p></footer>`),
  'ch unit': () => append('css/site.css', '\n.z { width: 4ch; }\n'),
  'reference phrase': () => edit('index.html', '</footer>', '<p>proofs that a machine checks</p></footer>'),
  'favicon resized': () => edit('favicon.svg', 'width="32"', 'width="64"'),
  'orphaned keyframes': () => append('css/site.css', '\n@keyframes lonely { to { opacity: 0; } }\n'),
  'reduced motion removed': () => edit('css/site.css', /animation: none !important;/, ''),
};

let survived = 0;
for (const [name, apply] of Object.entries(mutations)) {
  fs.rmSync(work, { recursive: true, force: true });
  fs.cpSync(DIST, work, { recursive: true });
  apply();
  const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'gates.mjs')], { env: { ...process.env, OUT: work }, encoding: 'utf8' });
  const caught = run.status === 1 && run.stdout.includes('FAIL');
  if (!caught) survived++;
  console.log(`${caught ? 'caught  ' : 'SURVIVED'}  ${name}`);
}
fs.rmSync(work, { recursive: true, force: true });
console.log(`mutations: ${Object.keys(mutations).length - survived}/${Object.keys(mutations).length} caught`);
process.exitCode = survived ? 1 : 0;

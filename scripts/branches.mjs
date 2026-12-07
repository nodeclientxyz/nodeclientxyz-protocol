// Prove both CA branches: build each into .internal/, run every gate, leave dist/ untouched.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, readRegister } from './lib.mjs';

const current = readRegister(path.join(ROOT, 'src', 'register.json'));
const synthetic = 'TestMint' + '1'.repeat(8) + 'AbCdEfGhJkMnPqRsTuVwXyZ2345';   // placeholder shape, not a real mint
let bad = 0;
for (const [label, ca] of [['absent', { state: 'absent', value: null }], ['stated', { state: 'stated', value: synthetic }]]) {
  const dir = path.join(ROOT, '.internal', 'branch-' + label);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'register.json');
  fs.writeFileSync(file, JSON.stringify({ ...current, ca }, null, 2));
  const env = { ...process.env, REGISTER: file, OUT: path.join(dir, 'dist') };
  for (const script of ['build.mjs', 'gates.mjs']) {
    const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts', script)], { env, encoding: 'utf8' });
    const last = run.stdout.trim().split('\n').at(-1);
    console.log(`[ca ${label}] ${script}: exit ${run.status} :: ${last}`);
    if (run.status !== 0) { bad++; console.log(run.stdout + run.stderr); }
  }
}
process.exitCode = bad ? 1 : 0;

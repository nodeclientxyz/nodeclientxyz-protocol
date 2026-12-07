import { backoff } from './market-core.js';

// Run now, then every interval. Failures back off. Nothing runs while the tab is hidden;
// coming back triggers an immediate run.
export function poll(task, interval = 60000) {
  let timer = 0, failures = 0, busy = false;
  async function run() {
    clearTimeout(timer);
    if (document.hidden || busy) return;
    busy = true;
    try { await task(); failures = 0; } catch { failures += 1; }
    busy = false;
    if (!document.hidden) timer = setTimeout(run, failures ? backoff(failures, 2000, interval) : interval);
  }
  document.addEventListener('visibilitychange', () => (document.hidden ? clearTimeout(timer) : run()));
  run();
}

export async function getJson(url, init) {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000), ...init });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

import config from './config.js';
import { startMarket, startChain } from './market.js';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (id) => document.getElementById(id);
const root = document.documentElement;

const showTheme = () => { $('theme-name').textContent = root.dataset.theme === 'night' ? 'Blue' : 'Night'; };
showTheme();
$('theme').addEventListener('click', () => {
  const night = root.dataset.theme !== 'night';
  if (night) root.dataset.theme = 'night'; else delete root.dataset.theme;
  try { localStorage.setItem('nc-theme', night ? 'night' : 'blue'); } catch (e) {}
  showTheme();
});

/* contract address: only a stated record gets a click handler */
if (config.ca.state === 'stated') {
  document.querySelectorAll('button[data-ca]').forEach((button) => {
    const feedback = button.querySelector('.fb');
    let timer = 0;
    button.addEventListener('click', async () => {
      clearTimeout(timer);
      try { await navigator.clipboard.writeText(config.ca.value); feedback.textContent = 'copied'; button.classList.add('done'); }
      catch (e) { feedback.textContent = 'copy manually'; }
      timer = setTimeout(() => { feedback.textContent = 'copy'; button.classList.remove('done'); }, 1600);
    });
  });
}

/* command blocks */
document.querySelectorAll('.cmd .copy').forEach((button) => {
  let timer = 0;
  button.addEventListener('click', async () => {
    clearTimeout(timer);
    try { await navigator.clipboard.writeText(button.parentElement.querySelector('code').textContent.trim()); button.textContent = 'copied'; button.classList.add('done'); }
    catch (e) { button.textContent = 'copy manually'; }
    timer = setTimeout(() => { button.textContent = 'copy'; button.classList.remove('done'); }, 1600);
  });
});

/* header shadow, progress bar and parallax share one frame */
const nav = $('nav'), bar = $('progress'), layers = [...document.querySelectorAll('[data-depth]')];
let px = 0, py = 0, queued = false;
function frame() {
  queued = false;
  nav.classList.toggle('scrolled', scrollY > 8);
  const max = root.scrollHeight - innerHeight;
  bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
  if (still || scrollY > 900) return;
  for (const layer of layers) {
    layer.style.setProperty('--px', px.toFixed(3));
    layer.style.setProperty('--py', py.toFixed(3));
    layer.style.setProperty('--sy', (scrollY / 300).toFixed(3));
  }
}
const queue = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
addEventListener('scroll', queue, { passive: true });
addEventListener('resize', queue, { passive: true });
if (!still) addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  px = e.clientX / innerWidth - 0.5; py = e.clientY / innerHeight - 0.5; queue();
}, { passive: true });
queue();

/* spotlight */
if (!still) document.addEventListener('pointermove', (e) => {
  const card = e.target.closest?.('.spot');
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty('--mx', e.clientX - box.left + 'px');
  card.style.setProperty('--my', e.clientY - box.top + 'px');
}, { passive: true });

if (!still) {
  $('mark-big').classList.add('assembling');
  new IntersectionObserver(([entry]) => $('hero-bg').classList.toggle('off', !entry.isIntersecting)).observe($('hero-bg'));
}

/* scroll reveal: a damped spring solved once, replayed through the animation API */
function spring(stiffness = 170, damping = 20, mass = 1) {
  const dt = 1 / 60;
  let x = 0, v = 0;
  const points = [0];
  for (let i = 0; i < 180; i++) {
    v += ((-stiffness * (x - 1) - damping * v) / mass) * dt;
    x += v * dt;
    points.push(x);
    if (Math.abs(1 - x) < 0.001 && Math.abs(v) < 0.01) break;
  }
  points.push(1);
  return { points, duration: Math.round((points.length - 1) * dt * 1000) };
}

if (!still && 'IntersectionObserver' in window) {
  const { points, duration } = spring();
  const frames = points.map((p) => ({ opacity: Math.max(0, Math.min(1, p)), transform: `translate3d(0, ${((1 - p) * 28).toFixed(2)}px, 0)` }));
  const watch = new IntersectionObserver((entries) => {
    let order = 0;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const node = entry.target;
      watch.unobserve(node);
      node.animate(frames, { duration, delay: order++ * 70, fill: 'backwards' });
      node.style.opacity = '';
    }
  }, { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal').forEach((node) => { node.style.opacity = '0'; watch.observe(node); });
}

startMarket();
startChain();

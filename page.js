// Idioma, a versão publicada (versao.json, o mesmo que o programa lê) e a foto simulada do topo.
'use strict';
const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
let lang = 'en', release = null, shot = 'sky';

for (const el of all('[data-pt]')) el.dataset.en = el.textContent;
const words = {
  title: { en: 'AstroGuia: autoguiding for astrophotography', pt: 'AstroGuia: autoguiagem para astrofotografia' },
  off: { en: 'Off: the mount drifts and wobbles, and every star becomes a trail.', pt: 'Desligada: a montagem deriva e oscila, e cada estrela vira um risco.' },
  on: { en: 'On: each small error is corrected, and the stars stay points.', pt: 'Ligada: cada erro pequeno é corrigido, e as estrelas continuam pontos.' },
  alt: { en: { sky: 'AstroGuia guiding, with the sky filling the window', cards: 'AstroGuia guiding, with the image, error and mount in cards', polar: 'Three-point polar alignment' },
    pt: { sky: 'AstroGuia guiando, com o céu em toda a janela', cards: 'AstroGuia guiando, com imagem, erro e montagem em cartões', polar: 'Alinhamento polar de três pontos' } },
};

function setLang(l) {
  lang = l;
  document.documentElement.lang = l === 'pt' ? 'pt-BR' : 'en';
  document.title = words.title[l];
  for (const el of all('[data-pt]')) el.textContent = el.dataset[l];
  for (const b of all('[data-lang]')) b.setAttribute('aria-pressed', b.dataset.lang === l);
  setShot(shot);
  say();
  showRelease();
}

function setShot(s) {
  shot = s;
  $('#shot').src = `img/${s}_${lang}.jpg`;
  $('#shot').alt = words.alt[lang][s];
  for (const b of all('[data-shot]')) b.setAttribute('aria-pressed', b.dataset.shot === s);
}

function showRelease() {
  if (!release) return;
  const pt = lang === 'pt', mb = Math.round(release.size / 1048576);
  $('#which').textContent = pt ? `Versão ${release.version}, ${mb} MB` : `Version ${release.version}, ${mb} MB`;
  $('#news-h').textContent = pt ? `Novidades da versão ${release.version}` : `New in version ${release.version}`;
  $('#notes').replaceChildren(...(release.notes[lang] || []).map((n) => Object.assign(document.createElement('li'), { textContent: n })));
  $('#sha').textContent = `SHA-256: ${release.sha256}`;
  $('#news').hidden = false;
}

// ---- a foto: as estrelas se acumulam durante a exposição, com ou sem correção
const canvas = $('#sky'), ctx = canvas.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
let guiding = false, stars = [], started = 0, last = 0, spot = [0, 0], frame = 0, w = 0, h = 0, touched = false;
const seconds = 7;
const glow = document.createElement('canvas');
{
  glow.width = glow.height = 64;
  const c = glow.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(214,216,255,.55)'); g.addColorStop(.25, 'rgba(180,170,255,.16)'); g.addColorStop(1, 'rgba(150,140,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
}

function say() { $('#says').textContent = words[guiding ? 'on' : 'off'][lang]; }

/// Desvio do telescópio em pixels: deriva do alinhamento polar e a onda da rosca.
function error(t) {
  if (guiding) return [Math.sin(t * 9.1) * 0.35 + Math.sin(t * 23) * 0.2, Math.cos(t * 11.3) * 0.35];
  const along = t * 7.5, across = Math.sin(t * 1.5) * 3.4;
  return [along * 0.87 - across * 0.5, along * 0.5 + across * 0.87];
}

function sky() {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tint = ['255,255,255', '214,222,255', '255,236,214', '196,206,255'];
  // atrás do texto as estrelas ficam fracas, para ele continuar legível
  const top = canvas.getBoundingClientRect(), quiet = [$('.pitch'), $('.demo')].map((e) => e.getBoundingClientRect());
  const behind = (x, y) => quiet.some((b) => x > b.left - top.left - 60 && x < b.right - top.left + 10 && y > b.top - top.top - 40 && y < b.bottom - top.top + 10);
  stars = Array.from({ length: Math.round(Math.min(230, w * h / 5200)) }, () => {
    const m = rnd() ** 4;
    const x = rnd() * (w + 60) - 50, y = rnd() * (h + 40) - 30, dim = behind(x, y);
    return { x, y, r: dim ? 0.8 : 0.7 + m * 2.1, a: dim ? 0.1 : 0.35 + m * 0.65, c: tint[Math.floor(rnd() * 4)] };
  });
}

function open() {
  cancelAnimationFrame(frame);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#07040f';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w * .72, h * .3, 0, w * .72, h * .3, Math.max(w, h) * .55);
  g.addColorStop(0, 'rgba(92,58,160,.30)'); g.addColorStop(.5, 'rgba(48,34,120,.16)'); g.addColorStop(1, 'rgba(7,4,15,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  last = 0; started = 0; spot = error(0);
  if (still.matches) { for (let t = 0.05; t <= seconds; t += 0.05) expose(t); return; }
  frame = requestAnimationFrame(tick);
}

function expose(t) {
  const now = error(t);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  // a mesma luz por segundo: parada ela se soma num ponto, em movimento ela se espalha
  const dose = (t - last) / seconds;
  for (const s of stars) {
    ctx.strokeStyle = `rgba(${s.c},${Math.min(1, s.a * dose * (guiding ? 9 : 26))})`;
    ctx.lineWidth = s.r * 2;
    ctx.beginPath();
    ctx.moveTo(s.x + spot[0], s.y + spot[1]);
    ctx.lineTo(s.x + now[0] + 0.01, s.y + now[1]);
    ctx.stroke();
    if (s.r > 1.5) {
      const g = s.r * 7;
      ctx.globalAlpha = Math.min(1, s.a * dose * 4);
      ctx.drawImage(glow, s.x + now[0] - g, s.y + now[1] - g, g * 2, g * 2);
      ctx.globalAlpha = 1;
    }
  }
  spot = now; last = t;
}

function tick(ms) {
  started ||= ms;
  const t = (ms - started) / 1000;
  if (t >= seconds) {
    // uma vez só, para mostrar a diferença: depois dos riscos, liga a guiagem
    if (!guiding && !touched) setTimeout(() => { if (!touched) setGuiding(true); }, 900);
    return;
  }
  if (t - last > 0.03) expose(t);
  frame = requestAnimationFrame(tick);
}

function setGuiding(on) {
  guiding = on;
  $('#guide').setAttribute('aria-checked', on);
  say();
  open();
}

function fit() {
  const box = canvas.getBoundingClientRect();
  if (Math.abs(box.width - w) < 1 && Math.abs(box.height - h) < 90) return; // a barra do navegador do celular some e volta
  const d = Math.min(2, devicePixelRatio || 1);
  w = box.width; h = box.height;
  canvas.width = w * d; canvas.height = h * d;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  sky();
  open();
}

$('#guide').addEventListener('click', () => { touched = true; setGuiding(!guiding); });
for (const b of all('[data-lang]')) b.addEventListener('click', () => { setLang(b.dataset.lang); try { localStorage.lang = b.dataset.lang; } catch { } });
for (const b of all('[data-shot]')) b.addEventListener('click', () => setShot(b.dataset.shot));
let saved = null;
try { saved = localStorage.lang; } catch { }
setLang(saved === 'pt' || saved === 'en' ? saved : /^pt/i.test(navigator.language) ? 'pt' : 'en');
if (still.matches) setGuiding(true);
fit();
addEventListener('resize', fit);
fetch('versao.json', { cache: 'no-cache' }).then((r) => r.ok ? r.json() : null).then((r) => { release = r; showRelease(); }).catch(() => { });

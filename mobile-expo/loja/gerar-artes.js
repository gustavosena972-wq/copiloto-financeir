// Draws every icon and store image from one mark. Run: node loja/gerar-artes.js
// The mark: a "C" that is also a progress ring, with a pilot's arrow leaving through its opening.
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
// 100x100 box, centred on 50,50.
const mark = (ring = '#fff', arrow = '#ffc83d') => `
  <path d="M69.8 69.8 A28 28 0 1 1 40.4 23.7" fill="none" stroke="${ring}" stroke-width="12" stroke-linecap="round"/>
  <path d="M84 16 L72 51 L63.5 36.5 L49 28 Z" fill="${arrow}" stroke="${arrow}" stroke-width="4" stroke-linejoin="round"/>`;
const bg = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#35806a"/><stop offset="1" stop-color="#17443a"/></linearGradient></defs>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const put = (size, scale, inner) => { const s = size * scale / 100, o = (size - size * scale) / 2; return `<g transform="translate(${o} ${o}) scale(${s})">${inner}</g>`; };
const square = n => svg(n, n, `${bg}<rect width="${n}" height="${n}" fill="url(#g)"/>${put(n, 0.94, mark())}`);
const jobs = [
  ['assets/icon.png', 1024, 1024, square(1024)],
  ['loja/icone-512.png', 512, 512, square(512)],
  ['assets/favicon.png', 48, 48, square(48)],
  ['assets/android-icon-background.png', 1024, 1024, svg(1024, 1024, `${bg}<rect width="1024" height="1024" fill="url(#g)"/>`)],
  ['assets/android-icon-foreground.png', 1024, 1024, svg(1024, 1024, put(1024, 0.62, mark()))],
  ['assets/android-icon-monochrome.png', 1024, 1024, svg(1024, 1024, put(1024, 0.62, mark('#fff', '#fff')))],
  ['assets/splash-icon.png', 1024, 1024, svg(1024, 1024, put(1024, 0.7, mark('#28634f', '#f0b321')))],
  ['loja/destaque-1024x500.png', 1024, 500, svg(1024, 500, `${bg}<rect width="1024" height="500" fill="url(#g)"/>
    <g transform="translate(610 40) scale(4.2)">${mark()}</g>
    <text x="72" y="222" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="68" fill="#fff">Copiloto</text>
    <text x="72" y="296" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="68" fill="#fff">Financeiro</text>
    <text x="74" y="352" font-family="Inter,Arial,sans-serif" font-size="29" fill="#d5ebe2">As contas da família no rumo certo</text>`)],
];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  for (const [file, w, h, body] of jobs) {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<style>*{margin:0}body{background:transparent}svg{display:block}</style>${body}`);
    fs.writeFileSync(path.join(root, file), await p.screenshot({ omitBackground: true }));
  }
  await b.close();
})();

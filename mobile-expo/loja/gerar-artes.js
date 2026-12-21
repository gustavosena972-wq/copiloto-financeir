// Draws every icon and store image from one mark. Run: node loja/gerar-artes.js
// The mark: two bars in balance, money in and money out, like an equals sign in motion.
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
// 100x100 box, centred on 50,50.
const BLACK = '#101114', ICE = '#b9dcf7', BLUE = '#5aa5dc';
const mark = (top = '#fff', bottom = ICE) => `
  <rect x="14" y="28" width="54" height="18" rx="9" fill="${top}"/>
  <rect x="32" y="54" width="54" height="18" rx="9" fill="${bottom}"/>`;
// "Zelo" in Bricolage Grotesque Bold (SIL Open Font License), as outlines: 187 wide, baseline at 0, 72 tall.
const WORD = 'M53.8 0L3.3 0L3.3-13.6L36.7-52.7L36.7-53.9L4.4-53.9L4.4-66L52.5-66L52.5-51.2L20.1-13.2L20.1-12.1L53.8-12.1L53.8 0ZM85.1 1.4L85.1 1.4Q78.6 1.4 73.6-0.4Q68.5-2.2 65-5.6Q61.5-9 59.7-14Q57.8-19 57.8-25.3L57.8-25.3Q57.8-31.5 59.6-36.8Q61.3-42 64.7-45.9Q68.1-49.7 73-51.8Q77.9-53.9 84.1-53.9L84.1-53.9Q90.1-53.9 94.8-52.0Q99.5-50 102.7-46.1Q105.8-42.2 107.3-36.6Q108.7-30.9 108.3-23.6L108.3-23.6L71.6-23.2Q72-16.5 75.3-13.1L75.3-13.1Q79-9.1 85.1-9.1L85.1-9.1Q87.9-9.1 89.8-9.9Q91.8-10.6 93.1-11.8Q94.3-13 95.1-14.5Q95.8-16 96.3-17.5L96.3-17.5L108.8-14.8Q107.9-11.1 106.2-8.2Q104.4-5.2 101.5-3.1Q98.6-0.9 94.6 0.3Q90.5 1.4 85.1 1.4ZM72-31.1L72-31.1L95.1-31.4Q95-34.1 94.2-36.1L94.2-36.1Q92.8-39.5 90.2-41.1Q87.5-42.7 84.3-42.7L84.3-42.7Q80.5-42.7 77.6-40.7Q74.7-38.7 73.1-34.9L73.1-34.9Q72.4-33.1 72-31.1ZM130 0L115.8 0L115.8-71.5L130-71.5L130 0ZM164 1.4L164 1.4Q156.1 1.4 150.1-1.8Q144.1-4.9 140.7-11.1Q137.3-17.2 137.3-26.4L137.3-26.4Q137.3-35.6 140.8-41.7Q144.2-47.8 150.3-50.9Q156.3-53.9 164-53.9L164-53.9Q171.9-53.9 177.9-50.8Q184-47.7 187.4-41.6Q190.9-35.4 190.9-26.2L190.9-26.2Q190.9-16.9 187.3-10.8Q183.8-4.6 177.8-1.6Q171.7 1.4 164 1.4ZM164.5-9.3L164.5-9.3Q168.4-9.3 171.1-11.1Q173.7-12.9 175.1-16.6Q176.4-20.2 176.4-25.4L176.4-25.4Q176.4-30.9 174.9-34.8Q173.5-38.6 170.7-40.7Q167.9-42.7 163.6-42.7L163.6-42.7Q159.9-42.7 157.2-41.0Q154.5-39.2 153.1-35.6Q151.7-31.9 151.7-26.6L151.7-26.6Q151.7-18.1 155.1-13.7Q158.5-9.3 164.5-9.3Z';
const word = (x, y, scale, fill) => `<path transform="translate(${x} ${y}) scale(${scale})" d="${WORD}" fill="${fill}"/>`;
const logo = (top, bottom, text) => `<g transform="translate(-10 -4) scale(1.5)">${mark(top, bottom)}</g>${word(134, 97, 1, text)}`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const put = (size, scale, inner) => { const s = size * scale / 100, o = (size - size * scale) / 2; return `<g transform="translate(${o} ${o}) scale(${s})">${inner}</g>`; };
const square = n => svg(n, n, `<rect width="${n}" height="${n}" fill="${BLACK}"/>${put(n, 0.86, mark())}`);
const jobs = [
  ['assets/icon.png', 1024, 1024, square(1024)],
  ['loja/icone-512.png', 512, 512, square(512)],
  ['assets/favicon.png', 48, 48, square(48)],
  ['assets/android-icon-background.png', 1024, 1024, svg(1024, 1024, `<rect width="1024" height="1024" fill="${BLACK}"/>`)],
  ['assets/android-icon-foreground.png', 1024, 1024, svg(1024, 1024, put(1024, 0.7, mark()))],
  ['assets/android-icon-monochrome.png', 1024, 1024, svg(1024, 1024, put(1024, 0.7, mark('#fff', '#fff')))],
  ['assets/splash-icon.png', 1024, 1024, svg(1024, 1024, put(1024, 0.7, mark(BLACK, BLUE)))],
  ['loja/destaque-1024x500.png', 1024, 500, svg(1024, 500, `<rect width="1024" height="500" fill="${BLACK}"/>
    <g transform="translate(560 25) scale(4.5)">${mark()}</g>
    ${word(68, 270, 1.9, '#fff')}
    <text x="74" y="336" font-family="Inter,Arial,sans-serif" font-size="29" fill="${ICE}">O dinheiro da casa bem cuidado</text>`)],
  // Logo files for the site and any other use.
  ['loja/marca/logo-fundo-claro.png', 1320, 560, svg(330, 140, logo(BLACK, BLUE, BLACK)).replace('width="330" height="140"', 'width="1320" height="560"')],
  ['loja/marca/logo-fundo-escuro.png', 1320, 560, svg(330, 140, logo('#fff', ICE, '#fff')).replace('width="330" height="140"', 'width="1320" height="560"')],
  ['../marca/icone-180.png', 180, 180, square(180)],
];
(async () => {
  for (const dir of ['loja/marca', '../marca']) fs.mkdirSync(path.join(root, dir), { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage();
  for (const [file, w, h, body] of jobs) {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<style>*{margin:0}body{background:transparent}svg{display:block}</style>${body}`);
    fs.writeFileSync(path.join(root, file), await p.screenshot({ omitBackground: true }));
  }
  await b.close();
  const vectors = {
    'loja/marca/logo-fundo-claro.svg': svg(330, 140, logo(BLACK, BLUE, BLACK)),
    'loja/marca/logo-fundo-escuro.svg': svg(330, 140, logo('#fff', ICE, '#fff')),
    'loja/marca/icone.svg': square(512),
    '../marca/icone.svg': svg(100, 100, `<rect width="100" height="100" rx="24" fill="${BLACK}"/>${put(100, 0.86, mark())}`),
    '../marca/logo.svg': svg(330, 140, logo(BLACK, BLUE, BLACK)),
  };
  for (const [file, body] of Object.entries(vectors)) fs.writeFileSync(path.join(root, file), body);
})();

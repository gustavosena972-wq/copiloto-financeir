// Rebuilds lib/licenses.json from the installed packages. Run after changing dependencies: npm run licencas
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')).packages;
const dirs = Object.keys(lock).filter(k => k && !lock[k].dev && !lock[k].devOptional).map(k => path.join(root, k)).filter(d => fs.existsSync(path.join(d, 'package.json')));
const groups = new Map();
const seen = new Set();
for (const dir of dirs) {
  const p = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const id = `${p.name} ${p.version}`;
  if (seen.has(id)) continue;
  seen.add(id);
  const raw = p.license ?? p.licenses;
  const license = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.map(l => l.type).join(' OR ') : raw?.type ?? 'Sem licença declarada';
  const file = fs.readdirSync(dir).find(f => /^(licen[cs]e|copying)/i.test(f) && fs.statSync(path.join(dir, f)).isFile());
  const text = file ? fs.readFileSync(path.join(dir, file), 'utf8').trim() : '';
  const owner = (text.split('\n').map(l => l.trim()).find(l => /^copyright .*(\d{4}|\(c\)|©)/i.test(l)) ?? '').replace(/\s*<[^>]*@[^>]*>/g, '');
  const g = groups.get(license) ?? { license, items: [], text: '' };
  g.items.push(owner ? `${id} · ${owner}` : id);
  // One full copy of each license is enough; the owners are listed per package.
  if (text.length > 400 && (!g.text || text.length < g.text.length)) g.text = text;
  groups.set(license, g);
}
const out = [...groups.values()].sort((a, b) => b.items.length - a.items.length);
for (const g of out) g.items.sort();
fs.writeFileSync(path.join(root, 'lib/licenses.json'), JSON.stringify(out, null, 1) + '\n');
console.log(out.map(g => `${g.license}: ${g.items.length}`).join('\n'));

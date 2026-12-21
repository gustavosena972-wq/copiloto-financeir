// Sends the store listing (texts, icon, feature graphic, screenshots) in loja/ to Google Play.
// Needs PLAY_JSON (service account key) and ANDROID_PACKAGE. Use --check to validate the files only.
// The listing that was there before is saved in ficha-anterior/ first.
const fs = require('node:fs');
const path = require('node:path');
const { createSign } = require('node:crypto');

const LANGUAGE = 'pt-BR';
const root = path.join(__dirname, '..');
const loja = path.join(root, 'loja');
const API = process.env.PLAY_API_BASE || 'https://androidpublisher.googleapis.com';

function readListing() {
  const text = fs.readFileSync(path.join(loja, 'FICHA-DA-LOJA.md'), 'utf8').replace(/\r/g, '');
  const field = (label) => text.match(new RegExp(`^- \\*\\*${label}[^*]*\\*\\* (.+)$`, 'm'))?.[1].trim();
  const listing = {
    language: LANGUAGE,
    title: field('Nome:'),
    shortDescription: field('Descrição curta'),
    fullDescription: text.match(/### Descrição completa\n([\s\S]*?)\n## /)?.[1].trim(),
  };
  for (const [key, max] of [['title', 30], ['shortDescription', 80], ['fullDescription', 4000]]) {
    const size = listing[key]?.length ?? 0;
    if (size < 1 || size > max) throw new Error(`Campo ${key} com ${size} caracteres (máximo ${max}).`);
  }
  return listing;
}

function readImages() {
  const shots = fs.readdirSync(path.join(loja, 'capturas')).filter((f) => f.endsWith('.png')).sort();
  if (shots.length < 2 || shots.length > 8) throw new Error('São necessárias de 2 a 8 capturas.');
  const images = {
    icon: ['icone-512.png'],
    featureGraphic: ['destaque-1024x500.png'],
    phoneScreenshots: shots.map((f) => `capturas/${f}`),
  };
  for (const file of Object.values(images).flat()) {
    if (!fs.statSync(path.join(loja, file)).size) throw new Error(`Imagem vazia: ${file}`);
  }
  return images;
}

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const body = await response.text();
  if (!response.ok) {
    const error = new Error(`Google Play respondeu ${response.status}: ${body.slice(0, 500)}`);
    error.status = response.status;
    throw error;
  }
  return body ? JSON.parse(body) : {};
}

async function accessToken(account) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: account.token_uri,
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url');
  const { access_token: token } = await request(account.token_uri, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  });
  return token;
}

async function main() {
  const listing = readListing();
  const images = readImages();
  console.log(`Ficha conferida: ${listing.title}, ${images.phoneScreenshots.length} capturas.`);
  if (process.argv.includes('--check')) return;

  const token = await accessToken(JSON.parse(process.env.PLAY_JSON));
  const auth = { Authorization: `Bearer ${token}` };
  const json = { ...auth, 'Content-Type': 'application/json' };
  const app = `/androidpublisher/v3/applications/${process.env.ANDROID_PACKAGE}/edits`;
  const { id } = await request(`${API}${app}`, { method: 'POST', headers: json, body: '{}' });
  const target = `${app}/${id}/listings/${LANGUAGE}`;

  const backup = path.join(root, 'ficha-anterior');
  fs.mkdirSync(backup, { recursive: true });
  const previous = await request(`${API}${target}`, { headers: auth }).catch((error) => {
    if (error.status === 404) return null;
    throw error;
  });
  fs.writeFileSync(path.join(backup, 'textos.json'), JSON.stringify(previous, null, 2));

  await request(`${API}${target}`, { method: 'PUT', headers: json, body: JSON.stringify(listing) });
  for (const [type, files] of Object.entries(images)) {
    const { images: old = [] } = await request(`${API}${target}/${type}`, { headers: auth });
    for (const [index, image] of old.entries()) {
      const response = await fetch(`${image.url}=s0`);
      if (!response.ok) throw new Error(`Não consegui guardar a imagem anterior (${type}). Nada foi alterado.`);
      fs.writeFileSync(path.join(backup, `${type}-${index + 1}.png`), Buffer.from(await response.arrayBuffer()));
    }
    await request(`${API}${target}/${type}`, { method: 'DELETE', headers: auth });
    for (const file of files) {
      await request(`${API}/upload${target}/${type}?uploadType=media`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'image/png' },
        body: fs.readFileSync(path.join(loja, file)),
      });
    }
  }
  // Nothing above is visible until this commit.
  await request(`${API}${app}/${id}:commit`, { method: 'POST', headers: auth });
  console.log('Ficha da loja enviada ao Google Play.');
}

main().catch((error) => {
  console.error(`::error::${error.message}`);
  process.exit(1);
});

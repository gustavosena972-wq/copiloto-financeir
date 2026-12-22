import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sealedStore, type Cipher } from '../lib/session-store.ts';

const memory = (start: Record<string, string> = {}) => {
  const m = new Map(Object.entries(start));
  return { m, getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } };
};
const cipher: Cipher = { seal: async t => [...t].reverse().join(''), open: async s => { if (s === 'x') throw new Error('chave'); return [...s].reverse().join(''); } };
const broken: Cipher = { seal: async () => { throw new Error('cofre'); }, open: async () => { throw new Error('cofre'); } };

test('the login is never written in the clear', async () => {
  const s = memory(); const safe = sealedStore(s, cipher);
  await safe.setItem('k', '{"nome":"Lúcia"}');
  assert.ok(!s.m.get('k')!.includes('Lúcia'));
  assert.equal(await safe.getItem('k'), '{"nome":"Lúcia"}');
  await safe.removeItem('k');
  assert.equal(await safe.getItem('k'), null);
});

test('a login saved by the older version keeps working and becomes encrypted', async () => {
  const s = memory({ k: '{"token":"abc"}' }); const safe = sealedStore(s, cipher);
  assert.equal(await safe.getItem('k'), '{"token":"abc"}');
  assert.ok(!s.m.get('k')!.includes('abc'));
  assert.equal(await safe.getItem('k'), '{"token":"abc"}');
});

test('a failing vault asks to sign in and never locks anyone out', async () => {
  assert.equal(await sealedStore(memory({ k: 'zelo1:x' }), cipher).getItem('k'), null);
  const safe = sealedStore(memory(), broken);
  await safe.setItem('k', 'v');
  assert.equal(await safe.getItem('k'), 'v');
});

import { AESEncryptionKey, aesDecryptAsync, aesEncryptAsync, AESSealedData } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import type { Cipher } from './session-store';

const KEY = 'zelo-chave-sessao';
let key: Promise<AESEncryptionKey> | null = null;

async function loadKey() {
  const saved = await SecureStore.getItemAsync(KEY);
  if (saved) return AESEncryptionKey.import(saved, 'hex');
  const fresh = await AESEncryptionKey.generate();
  await SecureStore.setItemAsync(KEY, await fresh.encoded('hex'));
  return fresh;
}
const getKey = () => (key ??= loadKey().catch(e => { key = null; throw e; }));

// btoa only takes Latin characters, and names have accents.
export const sessionCipher: Cipher = {
  seal: async text => (await aesEncryptAsync(btoa(encodeURIComponent(text)), await getKey())).combined('base64'),
  open: async sealed => decodeURIComponent(atob(await aesDecryptAsync(AESSealedData.fromCombined(sealed), await getKey(), { output: 'base64' }))),
};

// Where the login is kept: encrypted on the phone, with the key in the Android Keystore / iOS Keychain.
// The vault itself is not made for values this long, so it only holds the key.
export type Store = { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void>; removeItem(k: string): Promise<void> };
export type Cipher = { seal(text: string): Promise<string>; open(sealed: string): Promise<string> };

const MARK = 'zelo1:';

export function sealedStore(store: Store, cipher: Cipher): Store {
  // If the phone's vault fails, the login still works the way it did before.
  const save = async (k: string, v: string) => store.setItem(k, await cipher.seal(v).then(s => MARK + s, () => v));
  return {
    async getItem(k) {
      const v = await store.getItem(k);
      if (v === null) return null;
      if (!v.startsWith(MARK)) { await save(k, v); return v; } // saved by an older version: nobody has to sign in again
      return cipher.open(v.slice(MARK.length)).catch(() => null); // unreadable: ask to sign in
    },
    setItem: save,
    removeItem: k => store.removeItem(k),
  };
}

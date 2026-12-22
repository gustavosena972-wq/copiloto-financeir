import { useSyncExternalStore } from 'react';

/** A value shared between screens that are not parent and child. */
export function signal<T>(first: T) {
  let value = first;
  const listeners = new Set<() => void>();
  const get = () => value;
  const listen = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
  return {
    get,
    set(next: T) { value = next; listeners.forEach(f => f()); },
    use: () => useSyncExternalStore(listen, get, get),
  };
}

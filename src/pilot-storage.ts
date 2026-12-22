/** Keep the current run playable when a browser blocks access to local storage.
 * The language switch checks the real store separately so it can fall back to the URL.
 */
export function createPilotStorage(): Storage {
  try {
    const store = window.localStorage;
    store.getItem('neonvoid.meta');
    return store;
  } catch {
    const values = new Map<string, string>();
    return {
      get length() { return values.size; },
      key: index => Array.from(values.keys())[index] ?? null,
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => { values.set(key, String(value)); },
      removeItem: key => { values.delete(key); },
      clear: () => values.clear(),
    };
  }
}

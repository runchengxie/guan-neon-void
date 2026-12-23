const VISITED_KEY = 'neonvoid.lilyBayVisited';

export function hasVisitedLilyBay(storage: Pick<Storage, 'getItem'>): boolean {
  try {
    return storage.getItem(VISITED_KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberLilyBay(storage: Pick<Storage, 'setItem'>): void {
  try {
    storage.setItem(VISITED_KEY, '1');
  } catch {
    // Keep the session's return dialogue even if the browser blocks storage.
  }
}

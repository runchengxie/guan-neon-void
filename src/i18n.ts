export type Locale = 'en-US' | 'zh-CN';
export type Catalog = Record<string, string | string[]>;

const STORAGE_KEY = 'neonvoid.locale';
export let locale: Locale = 'en-US';
let messages: Catalog = {};

export function selectLocale(query: string | null, storage: Pick<Storage, 'getItem'> | null): Locale {
  // Before the switch existed, every saved pilot used the Chinese UI.
  let choice = query;
  try {
    if (choice === null && storage) {
      choice = storage.getItem(STORAGE_KEY);
      if (choice === null && storage.getItem('neonvoid.meta') !== null) return 'zh-CN';
    }
  } catch { /* blocked storage uses the default */ }
  return choice === 'zh-CN' ? choice : 'en-US';
}

export function rememberLocale(value: Locale, storage: Pick<Storage, 'setItem'> | null): boolean {
  try {
    if (!storage) return false;
    storage.setItem(STORAGE_KEY, value);
    return true;
  } catch { return false; }
}

// Install before importing game modules. Their data tables are built once.
export function installCatalog(value: Locale, english: Catalog, translated: Catalog = {}): void {
  locale = value;
  messages = value === 'en-US' ? english : { ...english, ...translated };
}

export function t(key: string, args?: Record<string, string | number>): string {
  const text = messages[key];
  if (typeof text !== 'string') return key;
  if (!args) return text;
  return text.replace(/\{(\w+)\}/g, (match, name) => Object.hasOwn(args, name) ? String(args[name]) : match);
}

export function lines(key: string): string[] {
  const value = messages[key];
  return Array.isArray(value) ? value : [key];
}

export function translatePage(root: Document): void {
  root.documentElement.lang = locale;
  for (const node of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
    node.textContent = t(node.dataset.i18n!);
  }
  for (const attr of ['alt', 'title', 'aria-label', 'placeholder', 'content']) {
    const source = `data-i18n-${attr}`;
    for (const node of root.querySelectorAll(`[${source}]`)) {
      node.setAttribute(attr, t(node.getAttribute(source)!));
    }
  }
  // Insert text and reuse the actual child nodes, including score counters.
  for (const node of root.querySelectorAll<HTMLElement>('[data-i18n-rich]')) {
    const children = Array.from(node.children);
    const parts = t(node.dataset.i18nRich!).split(/\{(\d+)\}/g);
    node.replaceChildren(...parts.map((part, i) => i % 2 ? children[Number(part)] : part));
  }
}

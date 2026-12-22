import { type Catalog, installCatalog } from '../src/i18n.js';

// The original regression suite asserts the Chinese radio and instrument text.
const modules = import.meta.glob<Catalog>('../src/locales/*/*.json', { eager: true, import: 'default' });
export function catalog(language: string): Catalog {
  return Object.assign({}, ...Object.entries(modules)
    .filter(([path]) => path.includes('/' + language + '/')).map(([, messages]) => messages));
}

installCatalog('zh-CN', catalog('en-US'), catalog('zh-CN'));

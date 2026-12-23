import { type Catalog, installCatalog, type Locale, rememberLocale, selectLocale, t, translatePage } from './i18n.js';
import { loadShaders } from './rendering/shader-library.js';

const files = import.meta.glob<string>('./locales/*/*.json', {
  query: '?url&no-inline', import: 'default', eager: true,
});

async function loadCatalog(language: Locale): Promise<Catalog> {
  const urls = Object.entries(files).filter(([path]) => path.includes(`/${language}/`));
  const sections = await Promise.all(urls.map(async ([, url]) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${url}`);
    return response.json();
  }));
  return Object.assign({}, ...sections);
}

async function boot() {
  let storage: Storage | null = null;
  try { storage = window.localStorage; } catch { /* URL preferences still work */ }
  const url = new URL(location.href);
  const requested = selectLocale(url.searchParams.get('lang'), storage);
  const [english, translated] = await Promise.all([
    loadCatalog('en-US'),
    requested === 'zh-CN' ? loadCatalog('zh-CN').catch(() => undefined) : undefined,
    loadShaders(),
  ]);
  const language = translated ? requested : 'en-US';
  if (language === requested) rememberLocale(language, storage);
  installCatalog(language, english, translated);
  translatePage(document);
  const toggle = document.getElementById('btn-language')!;
  const other = language === 'en-US' ? 'zh-CN' : 'en-US';
  toggle.lang = other;
  toggle.textContent = other === 'en-US' ? 'English' : '简体中文';
  toggle.addEventListener('click', () => {
    if (!rememberLocale(other, storage) || url.searchParams.has('lang')) {
      url.searchParams.set('lang', other);
    }
    location.replace(url.href);
  });
  document.getElementById('boot-stage')!.textContent = t('flight.prepare');
  await import('./main.js');
  document.documentElement.removeAttribute('data-loading');
  document.getElementById('boot')?.remove();
}

boot().catch(error => {
  console.error(error);
  const retry = document.getElementById('boot-retry')!;
  retry.hidden = false;
  retry.onclick = () => location.reload();
});

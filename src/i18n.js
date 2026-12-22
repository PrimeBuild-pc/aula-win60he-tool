import english from './locales/en.json' with { type: 'json' };

export const LANGUAGES = { it: 'Italiano', en: 'English', ru: 'Русский', es: 'Español', ja: '日本語', vi: 'Tiếng Việt', 'zh-TW': '繁體中文', 'zh-CN': '简体中文', fr: 'Français', de: 'Deutsch', he: 'עברית', ko: '한국어', pl: 'Polski', 'pt-BR': 'Português (Brasil)', tr: 'Türkçe', ar: 'العربية', id: 'Bahasa Indonesia', fa: 'فارسی', hu: 'Magyar', uk: 'Українська' };
export const RTL_LANGUAGES = ['he', 'ar', 'fa'];
export const catalogs = {};
export const sourceMessages = english;
// Loaded on demand: every catalog in the entry bundle would add hundreds of kilobytes.
const loaders = {
  ru: () => import('./locales/ru.json', { with: { type: 'json' } }),
  es: () => import('./locales/es.json', { with: { type: 'json' } }),
  ja: () => import('./locales/ja.json', { with: { type: 'json' } }),
  vi: () => import('./locales/vi.json', { with: { type: 'json' } }),
  'zh-TW': () => import('./locales/zh-TW.json', { with: { type: 'json' } }),
  'zh-CN': () => import('./locales/zh-CN.json', { with: { type: 'json' } }),
  fr: () => import('./locales/fr.json', { with: { type: 'json' } }),
  de: () => import('./locales/de.json', { with: { type: 'json' } }),
  he: () => import('./locales/he.json', { with: { type: 'json' } }),
  ko: () => import('./locales/ko.json', { with: { type: 'json' } }),
  pl: () => import('./locales/pl.json', { with: { type: 'json' } }),
  'pt-BR': () => import('./locales/pt-BR.json', { with: { type: 'json' } }),
  tr: () => import('./locales/tr.json', { with: { type: 'json' } }),
  ar: () => import('./locales/ar.json', { with: { type: 'json' } }),
  id: () => import('./locales/id.json', { with: { type: 'json' } }),
  fa: () => import('./locales/fa.json', { with: { type: 'json' } }),
  hu: () => import('./locales/hu.json', { with: { type: 'json' } }),
  uk: () => import('./locales/uk.json', { with: { type: 'json' } }),
};
const normalize = text => text.trim().replace(/\s+/g, ' ');
const canonical = new Map(), italian = new Map();
const templates = [];
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const [source, value] of Object.entries(english)) {
  canonical.set(source, value); canonical.set(value, value);
  if (!italian.has(value)) italian.set(value, source);
  if (source.includes('{')) {
    const pattern = source.split(/(\{\w+\})/).map(part => /^\{\w+\}$/.test(part) ? `(?<${part.slice(1, -1)}>.+?)` : escape(part)).join('');
    templates.push({ pattern: new RegExp(`^${pattern}$`), value });
  }
}

export async function loadLanguage(language) {
  if (!loaders[language] || catalogs[language]) return;
  const catalog = (await loaders[language]()).default;
  catalogs[language] = catalog;
  // First meaning wins, so a translation never changes what a source message means.
  for (const [key, value] of Object.entries(catalog)) if (!canonical.has(normalize(value))) canonical.set(normalize(value), key);
}

function matchLanguage(tag) {
  let [code, ...rest] = String(tag).toLowerCase().split(/[-_]/);
  if (code === 'zh') return rest.includes('hant') || (!rest.includes('hans') && rest.some(part => ['tw', 'hk', 'mo'].includes(part))) ? 'zh-TW' : 'zh-CN';
  if (code === 'pt') return 'pt-BR';
  code = { iw: 'he', in: 'id' }[code] || code;
  return code;
}

export function preferredLanguage(saved, browserLanguages = []) {
  if (Object.hasOwn(LANGUAGES, saved)) return saved;
  for (const language of browserLanguages) {
    const code = matchLanguage(language);
    if (Object.hasOwn(LANGUAGES, code)) return code;
  }
  return 'en';
}

export function translate(text, language = 'en', depth = 0) {
  if (!text || depth > 4) return text;
  const source = normalize(text);
  if (language === 'it' && Object.hasOwn(english, source)) return text;
  const key = canonical.get(source);
  let value;
  const localized = message => language === 'it' ? italian.get(message) || message : catalogs[language]?.[message] || message;
  if (key) value = localized(key);
  else {
    for (const template of templates) {
      const match = source.match(template.pattern);
      if (!match) continue;
      value = localized(template.value).replace(/\{(\w+)\}/g, (_, name) => translate(match.groups[name] || '', language, depth + 1));
      break;
    }
    // Effect labels keep their numeric firmware ID in every language.
    if (value == null && /^.+ · \d+$/.test(source)) {
      const [, name, number] = source.match(/^(.+) · (\d+)$/);
      value = `${translate(name, language, depth + 1)} · ${number}`;
    }
  }
  return value == null ? text : text.replace(text.trim(), value);
}

// Without an LTR isolate, right-to-left text reorders "0.70 mm" into "mm 0.70".
export const isolateMeasures = text => text.replace(/\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)*\s*(?:mm|kHz|Hz|ms)(?![a-z])/g, '\u2066$&\u2069');

export function initLanguage(preferences) {
  const nodes = new WeakMap(), attrs = new WeakMap();
  const select = document.getElementById('languageSelect');
  select.replaceChildren(...Object.entries(LANGUAGES).map(([code, name]) => Object.assign(new Option(name, code), { lang: code })));
  select.value = preferredLanguage(preferences.get('studio-language', ''), navigator.languages || [navigator.language]);
  const observer = new MutationObserver(apply);
  function apply() {
    observer.disconnect();
    document.documentElement.lang = select.value;
    document.documentElement.dir = RTL_LANGUAGES.includes(select.value) ? 'rtl' : 'ltr';
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.textContent.trim() || node.parentElement?.closest('script, style, #log, #keyLog, #languageSelect, [data-i18n-skip]')) continue;
      const old = nodes.get(node);
      const source = old && node.textContent === old.rendered ? old.source : node.textContent;
      const translated = translate(source, select.value);
      const rendered = RTL_LANGUAGES.includes(select.value) ? isolateMeasures(translated) : translated;
      if (node.textContent !== rendered) node.textContent = rendered;
      nodes.set(node, { source, rendered });
    }
    for (const node of document.querySelectorAll('[placeholder], [aria-label], [title], optgroup[label]')) {
      const record = attrs.get(node) || {};
      for (const attr of ['placeholder', 'aria-label', 'title', 'label']) {
        if (!node.hasAttribute(attr)) continue;
        const current = node.getAttribute(attr), old = record[attr];
        const source = old && current === old.rendered ? old.source : current;
        const rendered = translate(source, select.value);
        if (current !== rendered) node.setAttribute(attr, rendered);
        record[attr] = { source, rendered };
      }
      attrs.set(node, record);
    }
    const active = document.querySelector('#nav [aria-current="page"]');
    document.title = document.getElementById('workspace').hidden ? 'AULA WIN 60 HE MAX Web Driver | WIN60 HE Studio' : `WIN60 HE Studio · ${active?.textContent.trim() || 'AULA WIN 60 HE MAX'}`;
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'aria-label', 'title', 'label'] });
  }
  // A failed catalog download leaves the interface readable in English.
  async function show() {
    const language = select.value;
    try { await loadLanguage(language); } catch (error) { console.error(error); }
    if (select.value !== language) return;
    apply();
    document.dispatchEvent(new Event('studio:language'));
  }
  select.addEventListener('change', () => { preferences.set('studio-language', select.value); show(); });
  apply();
  show();
}

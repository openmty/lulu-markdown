import { messages } from './messages.js';

export const locales = {
  'zh-CN': '简体中文', 'zh-TW': '繁體中文', en: 'English', ja: '日本語', ko: '한국어',
};
const columns = Object.keys(locales).slice(1);
let current = 'zh-CN';

export function setLocale(locale) {
  current = Object.hasOwn(locales, locale) ? locale : 'zh-CN';
  if (typeof document !== 'undefined') document.documentElement.lang = current;
}

// The standalone CodeMirror bundle and the renderer share the document language.
// Only UI strings enter this function. Interpolated user text is never translated.
export function t(key, params) {
  const locale = typeof document === 'undefined' ? current : document.documentElement.lang;
  const text = messages[key]?.[columns.indexOf(locale)] ?? key;
  return params ? text.replace(/\{(\w+)\}/g, (token, name) => params[name] ?? token) : text;
}

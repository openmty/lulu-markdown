import { locales, setLocale, t } from '../shared/i18n.js';
import { themes } from '../shared/themes.js';
export { themes };

export function currentTheme() {
  return themes[document.documentElement.dataset.theme] || themes.light;
}

const storageKey = 'lulu.preferences';
export function loadPreferences() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch { /* use defaults */ }
  return {
    locale: typeof saved?.locale === 'string' && Object.hasOwn(locales, saved.locale) ? saved.locale : 'zh-CN',
    theme: typeof saved?.theme === 'string' && Object.hasOwn(themes, saved.theme) ? saved.theme : 'light',
    toured: saved?.toured === true,
  };
}

export function applyPreferences({locale, theme}) {
  const changed = document.documentElement.lang !== locale;
  setLocale(locale);
  if (changed) {
    document.dispatchEvent(new Event('lulu-language'));
    // Update only editor-owned metadata. Recreating the editable DOM would lose history.
    const host = document.querySelector('.md-editable-host');
    host?.querySelectorAll('.task-item input').forEach(el => el.setAttribute('aria-label', t('任务完成状态')));
    host?.querySelectorAll('.md-formula').forEach(el => el.title = t('双击编辑公式'));
    host?.querySelectorAll('.mermaid-diagram').forEach(el => el.title = t('双击可视化编辑图表'));
    host?.querySelectorAll('pre > code:not([class*="language-"])').forEach(el => el.parentElement.dataset.language = t('纯文本'));
    host?.querySelectorAll('img[data-load-error]').forEach(el => el.title = t('图片加载失败，请检查图片地址'));
  }
  const root = document.documentElement;
  const {dark, colors} = themes[theme];
  const themeChanged = root.dataset.theme !== theme;
  root.dataset.theme = theme;
  root.dataset.scheme = dark ? 'dark' : 'light';
  root.style.colorScheme = root.dataset.scheme;
  for (const [name, value] of Object.entries(colors)) root.style.setProperty(name, value);
  for (const [key, label] of Object.entries({move:'移到这里',blocked:'不可移动',conflict:'已存在同名项'})) {
    root.style.setProperty('--drop-' + key, JSON.stringify(t(label)));
  }
  if (themeChanged) document.dispatchEvent(new Event('lulu-theme'));
  window.lulu?.setAppearance?.(locale, dark);
}

export function savePreferences(value) {
  try { localStorage.setItem(storageKey, JSON.stringify(value)); return true; }
  catch { return false; }
}

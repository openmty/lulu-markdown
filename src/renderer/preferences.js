import { locales, setLocale, t } from '../shared/i18n.js';

function palette(name, dark, panel, soft, border, text, muted, accent, code) {
  return {name, dark, colors: {
    '--panel':panel, '--panel-alt':soft, '--border':border, '--text':text,
    '--text-muted':muted, '--accent':accent, '--code-bg':code,
    '--on-accent':dark ? '#101423' : '#fff',
  }};
}

export const themes = {
  light: palette('浅色', false, '#ffffff','#f1f4f8','#dde3ec','#1f2937','#5f6d81','#2563eb','#132039'),
  dark: palette('深色', true, '#1b1e24','#252a32','#39414e','#e6ebf3','#a3afbe','#86b4ff','#10141c'),
  eye: palette('护眼', false, '#e4f0e3','#d5e7d6','#b5d1bc','#213d33','#486758','#17674c','#163a32'),
  cyberpunk: palette('赛博朋克', true, '#120e26','#241838','#513469','#fbecff','#cfabd9','#28efe4','#0b061b'),
  sepia: palette('暖纸', false, '#fbf2df','#f0e3cc','#decbab','#453829','#796348','#905121','#3a2b23'),
  nord: palette('Nord', true, '#2e3440','#3b4252','#505c70','#eceff4','#bdc9da','#88c0d0','#202634'),
  dracula: palette('Dracula', true, '#282a36','#353848','#51566c','#f8f8f2','#b6bbd6','#bd93f9','#1d1f2a'),
  solarized: palette('Solarized Light', false, '#fdf6e3','#eee8d5','#d5ceb7','#314f57','#576d71','#076a92','#002b36'),
  rose: palette('Rosé Pine Dawn', false, '#faf4ed','#f2e9e1','#dfd2cf','#514d69','#6f687e','#a43b58','#312b42'),
};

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

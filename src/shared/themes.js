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

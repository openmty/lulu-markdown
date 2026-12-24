import React, { useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, Check, Compass, Info, Palette, X, ArrowRight, ChevronLeft } from 'lucide-react';
import { version, license } from '../../package.json';
import { t, locales } from '../shared/i18n.js';
import { themes } from './preferences.js';

const pages = {
  appearance:['语言与外观', Palette], guide:['使用手册', BookOpen], about:['关于', Info],
};

const tips = {
  welcome: '点击 + 选择本地文件夹。打开多个工作区，就能在它们之间切换文件。',
  manage: '点击箭头展开目录，用行尾的 ⋯ 新建文件或目录。拖动文件或目录可以移动它们。',
  search: '选择文件名或文件内容。搜索范围可选全部工作区、单个工作区、指定目录、已打开的文件或当前文件。点击匹配行跳转。',
  write: '选中文字后使用工具栏设置格式。还可以插入链接、图片、代码块、表格、公式和图表。',
  mode: '在正文中直接编辑，或点击右侧按钮切换到 Markdown 源码。切换时会同步选区。',
  export: '保存源文件，或导出 PDF 和 DOCX。点击 DOCX 旁的箭头选择公式格式。',
  settings: '点击齿轮切换语言和皮肤，或重新查看引导。按 F1 可随时打开使用手册。',
};

const steps = [
  ['[data-action=workspace]', '欢迎使用 Lulu MD', tips.welcome],
  ['.sidebar', '管理文件', tips.manage],
  ['[data-action=search]', '搜索', tips.search],
  ['.format-tools', '编写 Markdown', tips.write],
  ['[data-action=mode]', '两种编辑模式', tips.mode],
  ['.document-actions', '保存与导出', tips.export],
  ['[data-action=settings]', '个性化与帮助', tips.settings],
];

function Language({prefs, change}) {
  return <label className="locale-picker">{t('界面语言')}
    <select value={prefs.locale} onChange={e => change({locale:e.target.value})}>
      {Object.entries(locales).map(([id,label]) => <option value={id} key={id} lang={id}>{label}</option>)}
    </select>
  </label>;
}

function Appearance(props) {
  return <>
    <Language {...props} />
    <h3>{t('皮肤')}</h3>
    <div className="theme-list" role="group" aria-label={t('皮肤')}>
      {Object.entries(themes).map(([id,{name,colors}]) => {
        const active = props.prefs.theme === id;
        return <button key={id} className="theme-choice" data-theme-id={id} aria-pressed={active}
          onClick={() => props.change({theme:id})}>
          <span style={colors} className="theme-sample" aria-hidden="true">
            <i/><i/><i/><i/><i/>
          </span>
          <span>{t(name)}{active && <Check size={15} strokeWidth={3}/>}</span>
        </button>;
      })}
    </div>
    <small>{t('更改将自动保存到本机')}</small>
  </>;
}

const shortcuts = [
  ['打开文件','Ctrl+O'],
  ['添加工作区','Ctrl+Shift+O'], ['搜索','Ctrl+F'], ['保存','Ctrl+S'], ['另存为','Ctrl+Shift+S'],
  ['撤销','Ctrl+Z'], ['重做','Ctrl+Shift+Z'], ['加粗','Ctrl+B'], ['斜体','Ctrl+I'],
  ['链接','Ctrl+K'], ['清除格式','Ctrl+\\'], ['设置','Ctrl+,'], ['使用手册','F1'],
];

function Manual() {
  const topics = [
    ['快速入门', '关闭标签后，临时文件仍留在左侧并参与搜索。重启后只恢复未关闭的标签。点击文件旁的 ⋯，选择“从临时列表移除”即可移除记录，磁盘文件保留。', '拖入目录可添加工作区。已有目录会自动展开并定位。点击行尾的 ⋯ 可打开所在位置。', tips.welcome, tips.manage, '新建文件时省略扩展名会自动添加 .md。重命名工作区只修改显示名，移除工作区会保留磁盘文件。'],
    ['搜索',tips.search,'默认搜索 .md、.mdx 和 .markdown，包括已打开文件的未保存内容。用 *.md, *.mdx 筛选类型，用 docs/**/*.md 搜索目录中的文件。输入后自动搜索，也可按 Enter 立即搜索。'],
    ['常用语法',tips.mode,'再次点击已启用的格式可取消它。要退出标题或引用，可选择普通段落或清除格式。'],
    ['表格与代码','点击单元格，在工具栏增删行列。将光标放入代码块可选择语言，行号和语法高亮会自动更新。'],
    ['图片与公式','点击图片，拖动四角调整大小。调整后会以 img 标签保存宽度，原图保持不变。双击公式可编辑 LaTeX。'],
    ['Mermaid','编辑器中的图表会跟随皮肤切换。导出的 PDF 和 DOCX 使用适合打印的浅色配色。', '双击图表打开编辑器。要在流程图中添加节点，在右侧源码中另起一行，输入下面的连线并应用修改。'],
    ['保存与导出',tips.export, 'DOCX 默认使用高清公式图片，也可以选择可编辑公式。图片无法加载时，按提示定位到源码行，修正路径或删除引用后重新导出。',
      '如果旧版 WPS 看不到可编辑公式，请选择“公式转高清图片（默认）”重新导出。图片形式的公式无法直接编辑。'],
    ['快捷键'],
  ];
  const samples = {
    '常用语法': '# ' + t('标题') + '\n**' + t('加粗') + '**   *' + t('斜体') + '*   [' + t('链接') + '](https://example.com)\n- [ ] ' + t('任务列表'),
    '图片与公式':'$E=mc^2$    $$\\frac{a}{b}$$',
    Mermaid:'B --> E[Review]',
  };
  return <div className="manual">
    {topics.map(([title,...lines],index) => <details key={title} open={index === 0}>
      <summary>{t(title)}</summary>
      {lines.map(line => <p key={line}>{t(line)}</p>)}
      {samples[title] && <pre>{samples[title]}</pre>}
      {title === '快捷键' && <div className="key-list">
        {shortcuts.map(([label,key]) => <div key={key}>{t(label)}
          <kbd>{/Mac/.test(navigator.platform) ? key.replace('Ctrl','⌘') : key}</kbd></div>)}
      </div>}
    </details>)}
  </div>;
}

function useModal() {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return ref;
}

export function SettingsDialog({page, setPage, close, ...props}) {
  const ref = useModal();
  return <dialog ref={ref} className="settings-dialog" onCancel={close} aria-label={t('设置')}
      onClick={e => { if (e.target === ref.current) close(); }}>
    <div className="settings-layout">
      <nav aria-label={t('设置')}>
        <h2>{t('设置')}</h2>
        {Object.entries(pages).map(([id,[name,Icon]]) =>
          <button key={id} data-page={id} onClick={() => setPage(id)} aria-current={page === id ? 'page' : undefined}>
            <Icon size={16}/>{t(name)}
          </button>)}
        <button data-page="tour" onClick={() => setPage('tour')}><Compass size={16}/>{t('重新查看引导')}</button>
      </nav>
      <section>
        <header><h2>{t(pages[page][0])}</h2>
          <button className="icon-btn" aria-label={t('关闭')} onClick={close}><X size={18}/></button>
        </header>
        <div key={page} className="settings-content">
          {page === 'appearance' && <Appearance {...props}/>}
          {page === 'guide' && <Manual/>}
          {page === 'about' && <div className="about-app">
            <img src="./icons/icon.png" alt="" width="76" height="76"/>
            <h2>Lulu MD</h2>
            <p>{t('本地 Markdown 与 MDX 编辑器')}</p>
            <p>{t('版本')} {version} · {t('许可证')} {license}</p>
            <button className="btn" onClick={() => setPage('guide')}><BookOpen size={15}/>{t('使用手册')}</button>
          </div>}
        </div>
      </section>
    </div>
  </dialog>;
}

export function Tour({close, ...props}) {
  const ref = useModal();
  const [step, setStep] = useState(0);
  const [selector,title,body] = steps[step];
  const last = step === steps.length - 1;
  const card = useRef(null);
  const focus = useRef(null);
  useLayoutEffect(() => {
    const target = document.querySelector(selector) || document.querySelector('.app-header');
    const position = () => {
      const box = target.getBoundingClientRect();
      const {offsetWidth:w,offsetHeight:h} = card.current;
      const clamp = (v,limit) => Math.max(12, Math.min(v,limit - 12)) + 'px';
      Object.assign(focus.current.style, {left:box.left-3+'px', top:box.top-3+'px',
        width:box.width+6+'px',height:box.height+6+'px'});
      const side = box.height > innerHeight / 2;
      const x = side ? box.right + 16 : box.left + box.width/2 - w/2;
      const y = side ? box.top + 32 : box.bottom + 16;
      Object.assign(card.current.style, {left:clamp(x,innerWidth-w), top:clamp(y,innerHeight-h)});
    };
    position();
    const observer = new ResizeObserver(position);
    [target,card.current,document.body].forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [selector, props.prefs.locale]);
  const next = () => last ? close() : setStep(step + 1);
  const back = () => setStep(Math.max(0, step-1));
  return <dialog className="tour" ref={ref} aria-label={t('使用引导')} onCancel={close}
    onKeyDown={e => {
      if (e.target.tagName === 'SELECT') return;
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') back();
    }}>
    <div className="tour-ring" ref={focus}/>
    <div ref={card} className="tour-card">
      <header><span>{t('使用引导')} · {step+1} / {steps.length}</span>
        <button className="tour-skip" onClick={close}>{t('跳过')}</button></header>
      <div aria-live="polite"><h2>{t(title)}</h2><p>{t(body)}</p></div>
      {step === 0 && <Language {...props}/>}
      <footer>
        <div className="tour-steps">{steps.map(([id],i) => <i key={id} className={step===i?'current':''}/>)}</div>
        {step > 0 && <button className="btn" onClick={back}><ChevronLeft size={14}/>{t('上一步')}</button>}
        <button className="btn primary" autoFocus onClick={next}>{t(last?'开始使用':'下一步')}<ArrowRight size={14}/></button>
      </footer>
    </div>
  </dialog>;
}

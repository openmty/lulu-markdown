import React, { useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, Check, Compass, Info, Palette, Sparkles, X, ArrowRight, ChevronLeft } from 'lucide-react';
import {MemorySettings} from './memory-center.js';
import {Brain,Cpu,Database} from 'lucide-react';
import {ModelSettings} from './model-settings.js';
import { AISettings } from './ai-settings.js';
import { NetworkSettings } from './knowledge.js';
import { ShieldCheck } from 'lucide-react';
import { History, HardDriveDownload } from 'lucide-react';
import { BackupSettings, configurationTip, historyTip, migrationTip, passwordTip, filesTip, chatsTip, indexTip } from './backup-settings.js';
import { tip,privacy } from './history-ui.js';
import { HistorySettings } from './history-storage.js';
import { version, license } from '../../package.json';
import { t, locales } from '../shared/i18n.js';
import {Caption,Help} from './setting-help.js';
import { themes } from './preferences.js';

const pages = {
  appearance:['语言与外观', Palette], ai:['AI 助手',Sparkles], models:['本地模型',Cpu], retrieval:['知识库',Database],
  memory:['AI 记忆',Brain], network:['网络与隐私',ShieldCheck], history:['历史版本',History],
  backup:['备份',HardDriveDownload], guide:['使用手册', BookOpen], about:['关于', Info],
};

const tips = {
  welcome: '拖入 Markdown 文件即可编辑。点击 + 或拖入文件夹，把整个项目添加为工作区。',
  manage: '点击箭头展开目录，用行尾的 ⋯ 新建文件或目录。拖动文件或目录可以移动它们。',
  search: '按文件名或文件内容搜索。范围可选全部工作区、单个工作区、指定目录、临时文件、已打开的文件或当前文件。点击匹配行跳转。',
  write: '选中文字后使用工具栏设置格式。还可以插入链接、图片、代码块、表格、公式和图表。',
  mode: '在正文中直接编辑，或点击右侧按钮切换到 Markdown 源码。切换时会同步选区。',
  export: '保存源文件，或导出 PDF 和 DOCX。点击 DOCX 旁的箭头选择公式格式。',
  settings: '点击齿轮切换语言和皮肤，或在「备份」中一键迁移全部数据。按 F1 可随时打开使用手册。',
  ai:'启用 AI 后点加号新建对话，默认关联当前文档。选择正文或知识库，点时钟找回历史。输入 /memory 管理跨对话记忆。',
};

const steps = [
  ['[data-action=workspace]', '欢迎使用 Lulu MD', tips.welcome],
  ['.sidebar', '管理文件', tips.manage],
  ['[data-action=search]', '搜索', tips.search],
  ['.format-tools', '编写 Markdown', tips.write],
  ['[data-action=mode]', '两种编辑模式', tips.mode],
  ['.document-actions', '保存与导出', tips.export],
  ['[data-action=ai]', 'AI 助手', tips.ai],
  ['[data-action=knowledge]', '知识库', '新建知识库后，在 AI 助手中选「引用知识库」。点检索方式调整选项，展开回答上方的记录查看检索过程。'],
  ['[data-action=history]', '历史版本', tip],
  ['[data-action=settings]', '个性化与帮助', tips.settings],
];

function Language({prefs, change,help=false}) {
  return <label className="locale-picker">{help?<Caption name="界面语言"/>:t('界面语言')}
    <select value={prefs.locale} onChange={e => change({locale:e.target.value})}>
      {Object.entries(locales).map(([id,label]) => <option value={id} key={id} lang={id}>{label}</option>)}
    </select>
  </label>;
}

function Appearance(props) {
  return <>
    <Language {...props} help/>
    <h3><Caption name="皮肤"/></h3>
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
  ['AI 手动补全','Alt+\\'], ['选择推理强度','Ctrl+Shift+M'],
  ['历史版本','Ctrl+Alt+H'],['下一处','F7'],
];

function Manual() {
  const topics = [
    ['快速入门', tips.welcome, '点击「打开文件」可多选 UTF-8 编码的 .md、.mdx 或 .markdown 文件。将 Lulu MD 设为默认应用后，双击文件也能打开。'],
    ['临时文件', '单独打开的文件列在侧栏顶部。保存会写回原文件。关闭标签后，文件仍留在列表里并参与搜索。重启时只重新打开上次未关闭的临时标签。',
      '点击文件旁的 ⋯，选择「从临时列表移除」可保留磁盘文件。「删除文件」会删除磁盘上的原文件，无法撤销。',
      '把临时文件拖到工作区并确认移动后，原文件会移到目标目录，临时列表中的记录也会移除。'],
    ['工作区', '拖入目录可添加工作区。已有目录会自动展开并定位。点击行尾的 ⋯ 可打开所在位置。', tips.manage,
      '新建文件时省略扩展名会自动添加 .md。重命名工作区只修改显示名，移除工作区会保留磁盘文件。'],
    ['搜索', tips.search,
      '「全部工作区」也会搜索临时列表。「已打开的文件」只查当前打开的标签。「选择搜索目录」可搜索未添加为工作区的文件夹。',
      '默认搜索 .md、.mdx 和 .markdown，包括已打开文件的未保存内容。用 *.md, *.mdx 筛选类型，用 docs/**/*.md 搜索目录中的文件。输入后自动搜索，也可按 Enter 立即搜索。',
      '用 ↑ 和 ↓ 选择结果，按 Enter 打开，按 Esc 退出搜索。若关键词只出现在 Markdown 标记或链接地址中，编辑器会切换到源码并选中匹配内容。'],
    ['常用语法',tips.mode,'再次点击已启用的格式可取消它。要退出标题或引用，可选择普通段落或清除格式。'],
    ['表格与代码','点击单元格，在工具栏增删行列。将光标放入代码块可选择语言，行号和语法高亮会自动更新。'],
    ['图片与公式','点击图片，拖动四角调整大小。调整后会以 img 标签保存宽度，原图保持不变。双击公式可编辑 LaTeX。'],
    ['Mermaid','编辑器中的图表会跟随皮肤切换。导出的 PDF 和 DOCX 使用适合打印的浅色配色。', '双击图表打开编辑器。要在流程图中添加节点，在右侧源码中另起一行，输入下面的连线并应用修改。'],
    ['保存与冲突处理', '如果原文件被其他程序修改或删除，保存时会询问是否覆盖。要保留两个版本，请取消覆盖，再用「另存为」选择新文件名。',
      '关闭有修改的标签时，若要保留编辑内容，请先取消并保存。退出或重新加载时可选「全部保存」。有文件保存失败时，窗口会保留，请检查路径和权限后重试。'],
    ['保存与导出', tips.export, '导出会使用当前编辑内容，包括尚未保存的修改。导出后仍需单独保存 Markdown。下次导出会优先打开上次成功导出的目录。',
      'DOCX 默认使用高清公式图片，也可以选择可编辑公式。图片无法加载时，按提示定位到源码行，修正路径或删除引用后重新导出。',
      '如果旧版 WPS 看不到可编辑公式，请选择“公式转高清图片（默认）”重新导出。图片形式的公式无法直接编辑。'],
    ['AI 助手',tips.ai,
      '选择 Ollama 或 OpenAI 兼容接口，填写地址与模型后保存。获取模型和测试连接会访问该服务。',
      '点击输入栏底部的模型名调整推理强度，再点面板里的模型名切换模型。点重置可恢复模型默认值。',
      '选区和全文包含未保存的修改。上下文默认最多带 6 轮，可在设置、模型或会话菜单改为 0 至 100 轮。0 轮仍可使用已授权的记忆。',
      '按 Alt + 反斜杠请求补全，Tab 采纳，Esc 取消。自动补全默认关闭，开启后会在停笔时发送光标前后片段。',
      '全文审阅可逐条定位、采纳或忽略。智能排版支持选区或全文。选择文档模板后，可补充要求再生成草稿。',
      '模型返回的思考内容可展开查看，正文开始后自动收起。长文档可在 AI 设置中调整首次响应和输出中断的超时时间。',
      '用 @ 引用文档或粘贴图片。视觉模型可提取文字、表格、公式和 Mermaid。附件仅发送一次，后续对话可能引用回复中的内容。',
      '填写模型输入和输出单价可估算费用。未返回用量时按文字估算，不含图片。请以服务商账单为准。',
      '生成后可比较差异、替换原文或插入下方。修改后可撤销。双击图表可用 AI 修改草稿，点击应用修改后写回。'],
    ['对话历史','首次发送可选择加密保存完整问答，关闭后保留已有记录。点会话标题旁的「⋯」可更改或解除关联，也可新建临时对话。临时对话不保存、不使用记忆。',
      '文件菜单中的「为此文件新建对话」从空白开始。「查看此文件的对话」可找回之前的问答。需要发送正文时，先打开该文件，再选择「附带当前文档」。',
      '在「设置 → AI 助手 → 对话」可为新对话选择自动关联当前文档、所在工作区或不自动关联。关联不会自动发送正文。输入框默认不附带正文，可改选选区、全文或知识库。',
      '从时钟进入对话管理中心，按关键词定位消息，或批量归档、导出和恢复。分支只复制所选轮及之前的问答。',
      '在「设置 → AI 记忆」选择手动、建议或自动。新安装默认自动。发送记忆给模型前需授权。旧聊天可单独建立索引或用 AI 整理。',
      '说「记住我喜欢简洁的回答」保存偏好，输入 /memory 查看记忆。展开回答上方的引用可追溯来源、忽略后重试。忘记条目时可保留原对话。',
      '在记忆中心测试检索，或选择范文分析写作风格，审核后保存。临时对话不参与。换机后请重新确认模型授权。',
      '可在会话菜单的「记忆设置」中指定写作风格。整理旧对话时，可以分别选择建立索引和使用 AI 提取记忆。',
      '上下文超出预算可压缩为摘要。AI 压缩和智能标题可能计费。切换服务前请核对地址与问答范围。'],
    ['本地模型','导入可信 ZIP 或目录后选择模型。也可把含 manifest.json 的目录放在模型目录下再扫描。','混合检索兼顾专有名词和相似表达。未启用向量模型时仍可用关键词。','选择专用重排模型后，可在「设置 → 知识库」开启默认重排，也可在搜索或提问时临时开启。','填写完整接口地址并测试。只有选择服务后才会发送查询或索引片段，迁移后需重新授权。','自动模式根据内存和线程数选取负载。编辑卡顿时选轻量。'],
    ['知识库','添加本地文档，按章节搜索并跳回原文。配置聊天模型后，可在 AI 助手中选择知识库提问。',
      '在设置的知识库页对比关键词、语义、混合与重排结果。点击文件名可回到原文核对。',
      '点搜索框下方的检索方式，可临时切换检索和重排。展开匹配数查看用时和排名。检索测试只比较可用方案。','可按库指定模型。切换模型或存储目录后在后台生成索引，保留原目录。','严格模式停止提问，智能提示先询问，宽松模式继续并提醒核实。',
      '点击顶部书架图标新建知识库，选择工作区、目录或文件。保存后自动更新本地索引。暂停后可继续，删除知识库不会删除文件。',
      '在 AI 助手选择「引用知识库」，可搜索并勾选多个库。点检索方式调整本次提问或当前会话的设置。',
      '专用模型重排和大模型重排只能选一种。AI 查询扩展和大模型重排会额外调用聊天模型。',
      '展开回答上方的检索记录查看耗时、模型和片段数。点击引用编号回到原文。深度分析会在确认后分批发送所有已索引文档。',
      '在设置的网络与隐私中选择内网模式，按行填写允许的服务来源。离线模式仅允许本机服务。'],
    ['历史版本',tip,
      '点击编辑区底部的版本信息、顶部时钟或按 Ctrl+Alt+H 查看历史版本。',
      '在设置的历史版本页查看用量和分类。点击管理存储空间，查看各文档独占的空间，按日期清理或管理回收站。',
      '默认合并一分钟内的连续保存，每五分钟为未保存的修改记录草稿。可在设置中调整。',
      '选择版本后可对比当前内容或另一个版本。按 F7 跳到下一处。勾选变化并恢复，确认后再保存。图片默认恢复为副本。',
      '在历史版本页的「管理版本」中备份 ZIP，从历史中心导入。',privacy],
    ['备份',migrationTip,filesTip,configurationTip,historyTip,chatsTip,indexTip,'向量仅在内容和模型匹配时复用。离线迁移可选附带官方模型，备份会变大。',passwordTip,'合并历史并跳过重复版本，不会覆盖原文件。'],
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
  const [busy,setBusy]=useState(false);
  return <dialog ref={ref} className="settings-dialog" onCancel={e=>busy?e.preventDefault():close()} aria-label={t('设置')}
      onClick={e => { if (!busy&&e.target === ref.current) close(); }}>
    <div className="settings-layout">
      <nav aria-label={t('设置')}>
        <h2>{t('设置')}</h2>
        {Object.entries(pages).map(([id,[name,Icon]]) =>
          <button key={id} data-page={id} disabled={busy} onClick={() => setPage(id)} aria-current={page === id ? 'page' : undefined}>
            <Icon size={16}/>{t(name)}
          </button>)}
        <button data-page="tour" disabled={busy} onClick={() => setPage('tour')}><Compass size={16}/>{t('重新查看引导')}</button>
      </nav>
      <section>
        <header><h2>{t(pages[page][0])}<Help key={page} name={pages[page][0]}/>{page === 'guide' && <small className="manual-version">v{version}</small>}</h2>
          <button className="icon-btn" disabled={busy} aria-label={t('关闭')} onClick={close}><X size={18}/></button>
        </header>
        <div key={page} className="settings-content">
          {page === 'appearance' && <Appearance {...props}/>}
          {page === 'models' && <ModelSettings configure={setPage}/>}
          {page === 'retrieval' && <ModelSettings library configure={setPage}/>}
          {page === 'network' && <NetworkSettings/>}
          {page === 'backup' && <BackupSettings c={props.c} prefs={props.prefs} data={props.historyData} restored={props.restored} backupInput={props.backupInput}
            busy={busy} setBusy={setBusy} openHistory={id=>{close();props.openHistory(id);}}/>}
          {page === 'history' && <HistorySettings open={id=>{close();props.openHistory(id);}}/>}
          {page==='memory'&&props.ai&&<MemorySettings c={props.c}/>}
          {page === 'ai' && <AISettings key={!!props.ai} config={props.ai} onSave={props.saveAI}/>}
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

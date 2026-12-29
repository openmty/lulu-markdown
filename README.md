<h1 align="center">
  <img src="icons/icon.png" width="40" height="40" align="absmiddle" alt=""> Lulu MD
</h1>

<p align="center">
  <strong>面向技术写作的本地 Markdown 编辑器</strong><br>
  双击编辑 Mermaid 图表，改动写回 Markdown。导出 PDF 供评审，或导出带可编辑公式的 Word 文档。
</p>

<p align="center">
  <a href="https://github.com/openmty/lulu-markdown/releases/latest"><strong>下载 Windows / macOS 版</strong></a> ·
  <a href="CHANGELOG.md">更新记录</a> ·
  <a href="#动手试试">体验示例</a> ·
  <a href="#从源码运行">从源码运行</a> ·
  <a href="README.en.md">English</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/screenshots/zh-CN/editor-nord.png">
  <img src=".github/screenshots/zh-CN/editor-light.png" width="100%" alt="Lulu MD 左侧列出两个单独打开的文件和两个工作区，右侧显示短链接缓存流程图与带行号的 TypeScript 代码">
</picture>

**[v0.4.4](CHANGELOG.md) 开发预览** · 换一篇文档，助手依然记得写作偏好。问起上次的项目决策，可以直接回到原始对话核对。正式下载以发布页为准。

## 从查找资料到导出文档

<table>
  <tr>
    <td width="50%" valign="top">
      <p><strong>双击流程图，改完直接写回</strong></p>
      <p>在画布上改节点和连线，或在右侧编辑 Mermaid 源码。点「应用修改」同步更新 Markdown。</p>
      <a href=".github/screenshots/zh-CN/mermaid.png"><img src=".github/screenshots/zh-CN/mermaid.png" alt="深色模式下的流程图编辑器，左侧是带 404 分支的流程图，右侧是 Mermaid 源码" width="100%"></a>
    </td>
    <td width="50%" valign="top">
      <p><strong>切换到源码，保留选区</strong></p>
      <p>选中文字，点右侧的 &lt;&gt; 跳到对应源码。代码块单独显示行号，支持 190 多种语言的语法高亮。</p>
      <a href=".github/screenshots/zh-CN/source.png"><img src=".github/screenshots/zh-CN/source.png" alt="Dracula 主题下的 Markdown 源码、TypeScript 高亮和行号" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><strong>改表格，选公式格式</strong></p>
      <p>点单元格增删行列，双击公式修改 LaTeX。导出 DOCX 时可选高清图片或 Word 可编辑公式。</p>
      <a href=".github/screenshots/zh-CN/tables-export.png"><img src=".github/screenshots/zh-CN/tables-export.png" alt="护眼主题中的行列工具、命中率公式和两种 DOCX 公式选项" width="100%"></a>
    </td>
    <td width="50%" valign="top">
      <p><strong>跨文件定位到具体一行</strong></p>
      <p>选择「文件内容」，设定范围和文件类型。点击高亮结果，直接跳到对应文件和行。</p>
      <a href=".github/screenshots/zh-CN/search.png"><img src=".github/screenshots/zh-CN/search.png" alt="在全部工作区搜索 Redis，四份 Markdown 文件中的匹配内容按文件分组，标出行号和列号" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><strong>让图表跟着主题换色</strong></p>
      <p>支持 9 款主题和 5 种界面语言。Mermaid 图表自动适配主题，导出时使用适合打印的浅色。</p>
      <a href=".github/screenshots/zh-CN/themes.png"><img src=".github/screenshots/zh-CN/themes.png" alt="设置中的语言、主题色板、使用手册与引导入口" width="100%"></a>
    </td>
    <td width="50%" valign="top">
      <p><strong>关掉标签，文件留在侧栏</strong></p>
      <p>单独打开的文件关掉标签后仍可搜索。按 F1 查看「临时文件」，了解怎样只移除记录、保留原文件。</p>
      <a href=".github/screenshots/zh-CN/guide.png"><img src=".github/screenshots/zh-CN/guide.png" alt="应用内使用手册显示当前版本，展开临时文件章节，说明关闭标签、移除记录与删除原文件的区别" width="100%"></a>
    </td>
  </tr>
</table>

## 只找回一段原文，保留后续修改

所有 Markdown 文档都会在首次编辑时自动保留原文，临时打开的文件也一样。仅浏览不会生成版本。点击编辑区底部的版本信息、顶部时钟或按 **Ctrl+Alt+H** 查看历史版本。重要版本可以加星或改名。进入「对比」，勾选需要找回的段落，恢复后在编辑区确认，再按保存。macOS 将 Ctrl 换成 ⌘。

<a href=".github/screenshots/zh-CN/history.png"><img src=".github/screenshots/zh-CN/history.png" alt="独立历史标签页中按时间排列的命名版本，以及与当前内容的并排差异" width="100%"></a>

**如何调整自动记录？** 在「设置 → 历史版本」调整保存合并间隔、草稿频率、保留期限和空间上限。旧版单独暂停或排除的文件继续停止记录，已有版本保留。

<a href=".github/screenshots/zh-CN/history-scope.png"><img src=".github/screenshots/zh-CN/history-scope.png" alt="历史版本的自动记录设置与空间用量" width="78%"></a>

**哪些文档占用空间最多？** 打开「设置 → 历史版本 → 管理存储空间」，查看文档、图片、草稿和回收站的占比。共享图片只统计一次，「可释放」一栏只计算该文档独占的内容。默认上限为 5 GB，图中示例使用自定义上限。

<a href=".github/screenshots/zh-CN/history-storage.png"><img src=".github/screenshots/zh-CN/history-storage.png" alt="历史占用条、各类资源占用和按文档统计的可释放空间" width="78%"></a>

默认合并一分钟内的连续保存，每五分钟为未保存的修改记录草稿。本地图片按内容去重，远程图片仅保留网址。本机历史和单文件 ZIP 未加密。

**换电脑时怎样迁移数据？** 保存文档后，在「设置 → 备份」点击「一键全部导出」。把加密的 `.lulu-all` 文件带到新电脑，点「一键全部导入」，输入密码并选择恢复位置。Lulu MD 会新建目录，更新历史版本、对话、记忆和知识库中的文件路径。五类数据也可以分别导入或导出。请单独保管密码。[查看各类备份的范围和限制](docs/history-0.4.1.md#历史中心与迁移)

<a href=".github/screenshots/zh-CN/backup.png"><img src=".github/screenshots/zh-CN/backup.png" alt="在备份页一键迁移全部数据，或单独备份工作区、设置、历史、聊天和知识库索引" width="78%"></a>

## 下载与安装

打开 [最新正式版](https://github.com/openmty/lulu-markdown/releases/latest)，在 **Assets** 中按下表选择文件。安装包名称中包含版本号，实际可下载版本以发布页为准。可用同一页的 [SHA256SUMS.txt](https://github.com/openmty/lulu-markdown/releases/latest/download/SHA256SUMS.txt) 校验文件。

| 设备 | 安装包后缀 | 便携版或压缩包后缀 |
| --- | --- | --- |
| Windows x64（Intel / AMD） | `win-x64-installer.exe` | `win-x64-portable.exe` |
| Windows ARM64 | `win-arm64-installer.exe` | `win-arm64-portable.exe` |
| macOS Apple Silicon | `mac-arm64.dmg` | `mac-arm64.zip` |
| macOS Intel | `mac-x64.dmg` | `mac-x64.zip` |

Windows 便携版可直接运行。Mac 用户可在「关于本机」查看芯片类型。

> Windows 版尚未做证书签名。macOS 版使用临时签名，尚未通过 Apple 公证。系统可能提示来源或阻止启动。

## 动手试试

打开[短链接缓存策略示例](.github/examples/short-links.md)，点击 **Download raw file** 保存到本地。把 `short-links.md` 拖入 Lulu MD 窗口，或按 `Ctrl+O`（macOS 用 `⌘O`）打开。按 `F1` 可随时查看离线使用手册。

**给流程图补上 404 分支。** 双击图表，在右侧源码里把 `flowchart LR` 改成 `flowchart TD`，再把 `D --> E(回填缓存)` 换成下面两行。

```text
D -->|找到| E(回填缓存)
D -->|未找到| F(返回 404)
```

点「应用修改」，图中就会出现新的出口。切换到源码模式，能看到刚才的两条连线。如果打开的是本仓库中的示例，保存后还可以用 `git diff` 查看改动。

**把同一篇文档交给不同读者。** 滚动到「如何衡量缓存效果」，双击命中率公式试改 LaTeX。发给评审人可以导出 PDF，需要继续推导时可点「导出 DOCX」旁的箭头，选择「Word 可编辑公式」。如果对方的阅读器无法显示公式，使用默认的高清图片模式。

### 日常写作

- **打开单个文件**。支持 UTF-8 编码的 `.md`、`.mdx` 和 `.markdown`，也可一次选中多个文件。将 Lulu MD 设为默认应用后，双击文件即可打开。含自定义 JSX 的 MDX 建议使用源码模式，正文模式不会运行 React 组件。
- **管理临时列表**。单独打开的文件显示在侧栏顶部，保存时写回原文件。标签上的 × 只关闭编辑页。重启后保留列表，并重新打开上次未关闭的临时标签。选 `⋯ → 从临时列表移除` 可移除记录，磁盘文件保留。
- **打开项目**。点左上角的 **＋** 或拖入文件夹来添加工作区。拖入已有目录会直接定位。点行尾的 `⋯` 可打开所在位置。移除工作区会保留磁盘文件。
- **查找一句话**。按 `Ctrl+F` 选择「文件内容」，输入关键词。「全部工作区」包含临时文件，也可单独选工作区、目录、临时文件、已打开的文件或当前文件。在「文件筛选」填 `docs/**/*.md` 可只查项目中 `docs` 下的 Markdown。结果包含未保存的修改，点击匹配行即可跳转。
- **处理保存冲突**。按 `Ctrl+S` 保存。如果原文件已被其他程序修改或删除，可取消覆盖并用 `Ctrl+Shift+S` 另存一份，再比较两个版本。关闭窗口时选择「全部保存」，保存失败的标签会保留。
- **调整图片与导出**。选中图片后拖动四角，用 `<img width="…">` 记录宽度，原图保持不变。导出使用当前编辑内容并记住上次成功导出的目录。遇到缺图时，按提示逐处修正源码中的路径或删除引用，再重新导出。
- **切换语言和主题**。首次启动使用简体中文和浅色主题。按 `Ctrl+,` 打开设置，支持简体中文、繁体中文、英语、日语和韩语。按 `F1` 查看离线手册，也可在设置里重新播放使用引导。macOS 上将 `Ctrl` 换成 `⌘`。

### 开发版预览 · 在自己的资料里查答案

在 **设置 → 本地模型** 导入可信 ZIP 或解压目录，选择向量模型。中文资料建议先试 BGE，再到 **设置 → 知识库 → 检索测试** 对比同一问题的检索结果。重排序默认关闭。模型包独立于安装程序分发，公开下载以[模型库 Releases](https://github.com/openmty/lulu-markdown-models/releases) 为准。没有模型也可以全文搜索。

![本地模型管理](.github/screenshots/zh-CN/models.png)

[检索设计与验证](docs/retrieval-0.4.3.md) · [模型清单及离线安装](https://github.com/openmty/lulu-markdown-models)

1. 点击顶部「知识库」新建一个库，选中工作区、目录或文件，点「保存并索引」。也可以从左侧文件树的 **⋯ → 添加到知识库** 开始。
2. 按 `Ctrl+F` 选择「知识搜索」，试着输入 `Redis`。点击匹配片段会打开来源并选中对应文字。索引读取已保存的文件，无需联网或配置模型。
3. 配置聊天模型后，点击「知识问答」询问“缓存失效时服务应该怎么做？”。可勾选多个库，点击回答中的 `[1]` 回到具体章节。普通问答发送相关片段，深度分析经确认后会分批发送所选库的全部索引内容。

在 AI 助手中选择 **引用知识库**，点库名搜索和多选。点 **关键词检索** 或 **混合检索** 等当前方式，可以调整本次提问或当前会话的设置。专用重排和大模型重排二选一，也可以关闭。AI 查询扩展和大模型重排会额外调用聊天模型。展开回答上方的 **已完成知识库检索**，就能看到各阶段使用的模型、候选片段数、耗时和降级提示。

<a href=".github/screenshots/zh-CN/knowledge.png"><img src=".github/screenshots/zh-CN/knowledge.png" alt="在 Atlas 工程知识库中搜索 Redis，按章节预览命中片段和原文行号" width="100%"></a>

点知识搜索框下方的检索方式，可临时切换检索和重排。展开匹配片段数可以查看模型、耗时和排名。选择专用重排模型后，可在 **设置 → 知识库** 开启默认重排。检索测试只比较已就绪的方案。

<details>
<summary>查看 AI 助手的检索设置</summary>

![知识问答的检索设置，使用本地 CPU 运行 BGE 和 mMARCO](.github/screenshots/zh-CN/retrieval.png)

![知识库的默认检索方式、专用模型重排和单库索引状态](.github/screenshots/zh-CN/retrieval-settings.png)

</details>

**内网部署**可在「设置 → 网络与隐私」选择「内网」并填写允许的服务地址。「离线」仅允许本机服务。索引保存在本机，未单独加密。无需安装 Embedding、Reranker 或向量数据库。查看[索引范围、数据去向和常见问题](docs/knowledge-0.4.0.md)。

### 开发版预览 · AI 助手

运行 `dev-ai-0-4-4` 分支源码，在「设置 → AI 助手」选择 Ollama 或 OpenAI 兼容接口，填写服务地址、模型和可选密钥。AI 和自动补全默认关闭。

点击输入栏底部的模型名，或按 `Ctrl+Shift+M`（macOS 用 `⌘⇧M`）打开推理强度面板。再点面板里的模型名即可**切换模型**。需要恢复模型自身的推理设置时，点右上角的重置按钮。

<img src=".github/screenshots/zh-CN/ai-review.png" width="100%" alt="Lulu MD 在短链接文档旁展示两条全文审阅建议，可定位、忽略或采纳。回复来自本机模拟服务">

图中使用本机模拟回复演示审阅，实际建议由所选模型提供。

- **边写边补全**　在正文或源码中按 `Alt+\`，用 `Tab` 采纳、`Esc` 取消。按模型开启自动补全后，停笔会自动发送光标前后片段。若模型仅返回思考内容，补全会增加输出额度再尝试一次。
- **修改草稿**　全文审阅可以逐条定位、采纳或忽略。润色、翻译和智能排版可先对比差异。新文档可从会议纪要、技术方案等 6 种模板开始。
- **查看生成进度**　模型返回的思考内容会实时展开，正文开始后自动收起。长文档可在 AI 设置中分别调整首次响应和输出中断的超时时间。
- **整理资料**　用 `@` 添加文档快照，或粘贴图片让视觉模型提取文字、表格、公式或 Mermaid。图表预览通过后可插入正文，双击继续编辑。
- **检查发送内容**　选区和全文包括未保存的修改。附件只发一次，历史回复可能包含原文。点击输入栏底部的用量圆环，查看并取消本次要携带的记忆与问答。填写模型单价后可估算费用。

### 找回一段讨论，接着写

![从右侧历史列表找回文档对话](.github/screenshots/zh-CN/chat-history.png)

- **按文件找对话**　打开方案文档，在文件行点「⋯ → 为此文件新建对话」。要审阅方案，选择「附带当前文档」。下次点「查看此文件的对话」，选择上次的讨论即可接着问。
- **关联和发送范围**　点「＋」新建对话，默认关联当前文档。输入框默认不附带正文，可选择附带选中内容、当前文档或引用知识库。在会话标题旁的「⋯」中更改或解除关联，也可新建临时对话。
- **保存与查找**　首次发送时选择是否在本机加密保存完整问答。点时钟搜索标题、路径、摘要或正文。管理中心支持批量归档、回收、恢复和导出 Markdown、PDF、DOCX。选择某条回答建立分支，不会带入之后的问答。
- **控制上下文**　默认最多附带 6 轮，可在全局、模型或当前会话设置 0～100 轮。0 轮跳过历史和摘要。长对话默认本地压缩，AI 压缩和智能标题会调用当前服务，可能收费。
- **管理记忆**　说「记住我喜欢简洁的回答」保存偏好，输入 `/memory` 查看记忆。到「设置 → AI 记忆」选择手动、建议或自动，授权模型并隔离工作区。旧会话需单独整理。临时对话不读写记忆，也不进入历史和备份。
- **换机接续**　「AI 对话与记忆」合并会话、分支、备选回答、记忆、摘要、统计和已保存附件。导入内容需授权后才参与模型上下文。「全局配置」包含模型覆盖项、上下文与记忆设置。换目录推荐「全部迁移」。[查看设计与迁移范围](docs/conversations-0.4.2.md)

### 让助手记住你的写作习惯

在记忆管理中心按项目查看决策和讨论，或在「AI 对你的了解」中修正偏好。选择范文，审核并保存写作风格，再到会话菜单的「记忆设置」中指定风格。

整理旧对话时，可单独选择建立索引或用 AI 提取记忆。「测试记忆」会展示候选、来源和预计 Token，无需调用聊天模型。[查看设计](docs/memory-0.4.4.md) · [查看 58 项复核与 CPU 实测](docs/memory-0.4.4-audit.md) · [稳定性审计与压力测试](docs/stability-0.4.4.md)

![记忆管理中心与写作偏好](.github/screenshots/zh-CN/memory.png)

查看 [0.3.0 操作与验证说明](docs/ai-0.3.0.md)，了解支持的图片、用量估算与本地测试方法。

## 从源码运行

使用 **Node.js 22**（至少 22.12，构建工作流使用 22.22.1）和 npm。首次安装需要下载 Electron。

```sh
git clone https://github.com/openmty/lulu-markdown.git
cd lulu-markdown
npm ci
npm run dev
```

`npm run dev` 会先用 esbuild 打包编辑器与界面，再启动 Electron。修改前端代码后重新运行这条命令。只想打开上次构建的应用，可用 `npm start`。

### 从哪里开始读代码

[版本设计索引](docs/README.md) 按版本列出交互、数据边界和验收场景。

Lulu MD 使用 Electron 访问本地文件，React 构建界面。正文模式用 [markdown-it](src/renderer/html-to-markdown.js) 渲染 Markdown，源码模式使用 CodeMirror 6。

| 想改什么 | 入口 |
| --- | --- |
| 工作区、标签页和设置 | [React 主界面](src/renderer/app.js) · [工作区树](src/renderer/workspace-panel.js) · [正文预览](src/renderer/markdown-preview.js) · [主题](src/renderer/preferences.js) · [翻译](src/shared/messages.js) |
| 编辑命令和模式切换 | [CodeMirror 源码编辑器](src/editor/markdown-code-editor.js) · [可视化编辑](src/renderer/preview-editor.js) · [选区同步](src/renderer/selection.js) |
| 图表、代码和数学公式 | [Visimer 编辑窗口](src/renderer/diagram-dialog.js) · [Mermaid 配色](src/shared/mermaid.js) · [代码高亮](src/editor/code-languages.js) · [KaTeX](src/shared/formulas.js) |
| 文件访问与文档导出 | [Electron 进程通信](src/preload/preload.cjs) · [文件保存](src/main/document-io.js) · [导出入口](src/main/export.js) · [DOCX 排版](src/main/word-export.js) · [Word 公式](src/main/word-formulas.js) |

<details>
<summary><strong>构建与回归测试</strong></summary>

```sh
npm run check:docs            # 核对版本号、更新记录和两份 README
npm run screenshots           # 用隔离的示例工作区重拍中英文 README 截图
npm test                      # 构建一次并运行全部回归和性能测试
npm run build:app             # 生成桌面应用所需的界面和编辑器资源
npm run smoke                 # 检查应用能否启动
npm run test:toolbar          # 两种编辑模式、表格、图片和公式
npm run test:export           # Mermaid、PDF、DOCX 和图片资源
npm run test:preferences      # 语言、主题、使用引导和偏好保存
npm run test:core             # 文件写入、Markdown 转换、搜索位置
npm run test:workspace        # 目录树、剪贴板、拖放和标签
npm run test:open-files       # 临时文件、启动参数和会话恢复
npm run test:document-safety  # 未保存修改、外部冲突及批量保存
npm run test:search           # 搜索范围、内容匹配和结果定位
npm run test:ai               # 本机模拟模型、补全、审阅、多文档、图片与图表
npm run test:knowledge        # 离线检索、索引同步、引用跳转、分批分析与网络限制
npm run test:history          # 版本管理、分块恢复、图片与历史中心
npm run test:backup           # 跨用户目录导出、导入和重启验证
npm run test:performance      # 大文档输入延迟和保存内容校验
```

桌面测试需要图形环境，使用独立的 Electron 配置和样例文件。性能测试输出输入处理与下一次事件处理的中位数及第 90 百分位耗时，单位为毫秒。

</details>

<details>
<summary><strong>本地打包与 GitHub Actions 发布</strong></summary>

在对应系统上运行，产物写入 `release/`。

```sh
npm run dist:win              # Windows x64
npm run dist:win -- --arm64   # Windows ARM64
npm run dist:mac              # macOS 双架构，分别输出
npm run dist:mac -- --x64     # 仅 Intel Mac
npm run dist:mac -- --arm64   # 仅 Apple Silicon Mac
```

升级版本时请按[版本升级清单](addVersion.md)同步更新手册、中英文 README 和 [CHANGELOG.md](CHANGELOG.md)。在 [Build Lulu MD](https://github.com/openmty/lulu-markdown/actions/workflows/desktop-release.yml) 手动选择 `dev-ai-0-4-4` 可并行构建四个平台的测试包。开发分支只产出构建文件，只有 `main` 可选择创建发布草稿。详见[发布指南](.github/RELEASE.zh-CN.md)。

</details>

## 参与项目

欢迎在 [Issues](https://github.com/openmty/lulu-markdown/issues) 提交问题。遇到渲染或导出差异时，请附上系统与架构、Lulu MD 版本、能复现问题的最短 Markdown 片段，以及预期和实际效果。涉及 DOCX 时，请一并注明阅读器及版本。

[产品需求](RPD.md) · [开发说明](PRD-Dev.md) · [任务清单](dev-tasks.md) · [Apache License 2.0](LICENSE)

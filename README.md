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

**[v0.1.1](CHANGELOG.md)** · 现在可以直接拖入 Markdown 文件，关闭标签后仍能从左侧列表找到它。搜索支持指定目录和未保存内容。大文档输入更流畅，保存前会检查磁盘上的文件是否已被改动。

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

### 开发版预览 · AI 助手

本分支正在开发 [0.2.0 智能写作](docs/ai-0.2.0.md)，已发布的 0.1.1 不包含此功能。运行本分支源码，打开「设置 → AI 助手」，选择 Ollama 或 OpenAI 兼容接口，填写服务地址、模型和可选密钥。AI 默认关闭。

在正文或源码中选中文字，点「润色」，核对发送范围后发送。查看差异后可替换原文或插入下方。选择「生成图表」可预览 Mermaid，双击已插入的图表还能用 AI 修改草稿。聊天默认只保留在当前会话，也可以导出为 Markdown。

发送会附上最近 6 轮问答。选区和全文包含未保存的编辑内容，使用云端模型前请检查发送范围。切换模型时会切换对话，若需要在本机恢复最近 6 轮问答，请开启加密保存。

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

Lulu MD 使用 Electron 访问本地文件，React 构建界面。正文模式用 [markdown-it](src/renderer/html-to-markdown.js) 渲染 Markdown，源码模式使用 CodeMirror 6。

| 想改什么 | 入口 |
| --- | --- |
| 工作区、标签页和设置 | [React 主界面](src/renderer/app.js) · [主题](src/renderer/preferences.js) · [翻译](src/shared/messages.js) |
| 编辑命令和模式切换 | [CodeMirror 源码编辑器](src/editor/markdown-code-editor.js) · [可视化编辑](src/renderer/preview-editor.js) · [选区同步](src/renderer/selection.js) |
| 图表、代码和数学公式 | [Visimer 编辑窗口](src/renderer/diagram-dialog.js) · [Mermaid 配色](src/shared/mermaid.js) · [代码高亮](src/editor/code-languages.js) · [KaTeX](src/shared/formulas.js) |
| 文件访问与文档导出 | [Electron 进程通信](src/preload/preload.cjs) · [导出入口](src/main/export.js) · [DOCX 排版](src/main/word-export.js) · [Word 公式](src/main/word-formulas.js) |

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
npm run test:ai               # 本机模拟模型、流式回复、编辑与图表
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

升级版本时请按[版本升级清单](addVersion.md)同步更新手册、中英文 README 和 [CHANGELOG.md](CHANGELOG.md)。维护者可从 `main` 手动运行 [Build Lulu MD](https://github.com/openmty/lulu-markdown/actions/workflows/desktop-release.yml)，并行构建四个平台。默认只生成测试包，勾选创建草稿后还需手动发布。详见[发布指南](.github/RELEASE.zh-CN.md)。

</details>

## 参与项目

欢迎在 [Issues](https://github.com/openmty/lulu-markdown/issues) 提交问题。遇到渲染或导出差异时，请附上系统与架构、Lulu MD 版本、能复现问题的最短 Markdown 片段，以及预期和实际效果。涉及 DOCX 时，请一并注明阅读器及版本。

[产品需求](RPD.md) · [开发说明](PRD-Dev.md) · [任务清单](dev-tasks.md) · [Apache License 2.0](LICENSE)

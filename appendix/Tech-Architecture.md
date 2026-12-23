# Lulu MD 技术架构附录

## 1. 技术栈

- Electron 45.1.0
- Node.js 22.22.1
- React
- TinaCMS Markdown 编辑器组件
- 平台：Windows x64、macOS x86、macOS arm64

## 2. 架构原则

- 全局 React，不使用 Vue3
- 主应用与编辑器模块解耦
- 文件与导出逻辑放在主进程
- 渲染端只负责交互与展示
- 所有系统能力通过 Preload 白名单暴露

## 3. 进程结构

### 3.1 Main 进程

职责：

- 应用启动
- 窗口管理
- 工作区管理
- 文件读写
- 目录树索引
- 搜索索引
- PDF / DOCX / 图片导出
- 本地文件对话框

建议模块：

- `workspace.ts`
- `fs.ts`
- `search.ts`
- `export.ts`
- `dialog.ts`

### 3.2 Preload

职责：

- 暴露最小 IPC API
- 隔离 Node 能力
- 禁止渲染端直接访问文件系统

建议 API：

- `workspace.add(path)`
- `workspace.remove(id)`
- `fs.read(path)`
- `fs.write(path, content)`
- `fs.rename(oldPath, newPath)`
- `fs.copy(source, target)`
- `fs.delete(path)`
- `fs.move(source, target)`
- `search.query(keyword)`
- `exportDocument(path, format, options)`

### 3.3 Renderer

职责：

- 主界面
- 工作区树
- 标签页
- 工具栏
- 搜索面板
- 导出状态
- 编辑器外壳

建议模块：

- `App.tsx`
- `WorkspaceTree.tsx`
- `EditorTabs.tsx`
- `Toolbar.tsx`
- `SearchPanel.tsx`
- `ExportDialog.tsx`

## 4. TinaCMS Markdown 编辑器模块

### 4.1 模块目标

将 TinaCMS 的 Markdown 正文编辑器剥离为独立 React 模块：

- 对外暴露一个可嵌入组件
- 可读取初始 Markdown 内容
- 可监听内容变化
- 可接收保存指令
- 支持富文本视图与代码视图切换
- 不引入完整 admin 页壳

### 4.2 对外接口建议

组件：

- `<LuluMarkdownEditor />`

Props：

- `value`
- `onChange`
- `mode`
- `readOnly`
- `extensions`
- `onReady`

事件：

- `onChange`
- `onSave`
- `onError`

约束：

- 不依赖 TinaCMS 后台路由
- 不依赖完整 TinaCMS 站点配置
- 样式可隔离
- 支持 Electron 本地资源加载

### 4.3 与主应用的边界

- 主应用负责文件 I/O
- 编辑器模块负责内容编辑
- 主应用不直接操作编辑器内部状态
- 编辑器模块不负责文件系统

## 5. 导出方案

### 5.1 统一中间层

导出前先把当前文档渲染为 HTML：

- 图片
- 表格
- 代码块
- 公式
- Mermaid / 图形内容

然后按目标格式转换：

- PDF：HTML -> Chromium printToPDF
- DOCX：HTML -> html-docx-js / 等价后端转换
- PNG：HTML 长图 -> 图片导出

### 5.2 PDF

- 使用 Electron 主进程的 `printToPDF`
- 可参考 `webmax-md-lulu/src/main/export-doc.js`
- 需要处理：
  - 本地图片路径转内嵌
  - 页面边距
  - 页码
  - 中文字体

### 5.3 DOCX

- 主进程生成
- 可参考 `html-docx-js` 已有实现
- 重点保证：
  - 标题层级
  - 列表
  - 表格
  - 图片嵌入
  - 代码块

### 5.4 图片

- 建议基于渲染后 HTML 生成长图 PNG
- 默认宽度 1200px
- 输出保存时允许用户选择路径
- 图片导出需保证：
  - 不截断
  - 字体正常
  - 图片资源可正常显示

## 6. 搜索方案

- 主进程建立索引
- 按工作区隔离
- 支持文件名和内容搜索
- 结果分页
- 支持增量更新
- 搜索命中后定位到文件行

## 7. 构建与发布

### 7.1 开发环境

- Node.js 22.22.1
- Electron 45.1.0
- React 构建链
- TinaCMS 编辑器模块独立构建

### 7.2 发布矩阵

- Windows x64
- macOS x86
- macOS arm64

### 7.3 构建要求

- 三端产物命名统一
- 平台权限与对话框行为统一
- 打包时保留编辑器模块资源
- 保留导出依赖资源

## 8. 关键参考路径

- `C:/Users/maty/Documents/ChatGPT/webmax-markdown-edit/webmax-md-lulu/src/main/export-doc.js`
- `C:/Users/maty/Documents/ChatGPT/webmax-markdown-edit/webmax-md-lulu/src/admin-bridge/desktop.js`
- `C:/Users/maty/Documents/ChatGPT/webmax-markdown-edit/webmax-md-lulu/electron-builder.yml`
- `C:/Users/maty/Documents/ChatGPT/webmax-markdown-edit/tinacms--tinacms-mdx-2.4.1/packages/@tinacms`

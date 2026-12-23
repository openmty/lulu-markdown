# Lulu MD 研发落地 PRD

## 1. 文档目的

本文档基于 [RPD.md](RPD.md) 展开，目标是把产品口径转成研发可直接排期、实现、验收的 PRD。

适用范围：

- 研发拆解
- 联调
- 测试验收
- 平台构建

配套文档：

- [appendix/Performance-Spec.md](appendix/Performance-Spec.md)
- [appendix/Interaction-Spec.md](appendix/Interaction-Spec.md)
- [appendix/Tech-Architecture.md](appendix/Tech-Architecture.md)
- [dev-tasks.md](dev-tasks.md)

## 2. 研发目标

### 2.1 一级目标

交付一个可运行、可验收的 Lulu MD 桌面端原型，覆盖：

- 多工作区
- 左侧目录树
- 右侧多标签 Markdown 编辑
- TinaCMS Markdown 编辑器组件集成
- 保存 / 另存
- PDF / DOCX / 图片导出
- 搜索
- 三端构建

### 2.2 验收口径

研发完成标准不是“功能能点”，而是满足以下 4 个条件：

- 功能完整：P0 场景全部可用
- 性能达标：附录指标可测量
- 交互稳定：危险操作、失败态、未保存态都有明确反馈
- 平台可发布：Windows x64、macOS x86、macOS arm64 可出包

## 3. 模块拆分

建议研发按 8 个模块拆工：

### M1 应用壳
- Electron 主进程
- 窗口管理
- 菜单
- 平台标题栏
- 快捷键
- 打包配置

### M2 工作区管理
- 新增工作区
- 工作区一级目录
- 工作区移除
- 工作区显示名
- 最近工作区（P1）

### M3 文件树
- 目录树
- 文件图标
- 新建 / 重命名 / 复制 / 粘贴 / 删除
- 拖拽移动
- 搜索面板入口

### M4 编辑器内核
- TinaCMS Markdown 编辑器独立模块
- 多标签文件管理
- 内容读写
- 未保存状态
- 代码视图 / 预览视图

### M5 保存与文件 I/O
- 保存
- 另存为
- 文件读写
- 命名冲突处理
- 文件对话框

### M6 导出
- PDF
- DOCX
- 图片
- 导出样式基线
- 导出结果验证

### M7 搜索
- 文件名搜索
- 内容搜索
- 结果定位
- 后台索引

### M8 构建与发布
- Windows x64
- macOS x86
- macOS arm64
- 资源打包
- 发布脚本

## 4. 核心研发需求

### 4.1 多工作区

功能要求：

- Logo 旁加号可新增工作区
- 选择目录后立即挂载
- 左侧一级目录表示工作区根目录
- 工作区可展开 / 收起
- 工作区移除只移除会话中的挂载，不删除磁盘目录

研发关注点：

- 路径合法性校验
- 重复挂载检测
- 权限错误提示
- 多工作区并行时文件路径唯一性

### 4.2 左侧目录树

功能要求：

- 节点默认展示三个圆形 icon
- hover 后展示可点击操作图标
- 支持新建文件、新建目录
- 支持重命名、复制、粘贴、删除
- 支持拖拽目录或文件到目标目录
- 支持目录和文件跨项目拖动
- 文件类型 icon 区分 `.md` / `.mdx` / `.txt` / `.json` / 图片

研发关注点：

- 拖拽目标合法性
- 防止拖入自身或自身子目录
- 删除目录强确认
- 粘贴命名冲突处理
- 文件树增量刷新，避免全量重载

### 4.3 右侧多标签编辑器

功能要求：

- 文件可同时在右侧打开多个
- 标签页支持切换、关闭
- 同一文件重复打开时聚焦旧标签
- 每个标签保留编辑状态、滚动位置、未保存内容
- 默认展示富文本/预览视图
- 支持代码视图

研发关注点：

- 标签页生命周期
- 内存回收
- 标签切换性能
- 未保存状态与关闭应用拦截

### 4.4 TinaCMS 编辑器模块

功能要求：

- 必须独立成模块
- 对外提供 React 组件
- 支持内容监听、保存指令、视图切换
- 不使用 TinaCMS admin 页面
- 不使用完整后台路由

研发关注点：

- 组件边界
- 样式隔离
- 本地资源加载
- Electron 环境下的兼容性
- 编辑器初始化失败兜底

### 4.5 保存与另存

功能要求：

- 保存按钮支持保存、另存
- 文件变更后可保存，保存完成后显示已保存状态
- 另存为支持选择目标目录保存文件
- 保存 / 另存成功与失败都要有明确反馈

研发关注点：

- 原子写
- 路径规范化
- 权限异常
- 文件被占用
- 编码保持（UTF-8）

### 4.6 导出

功能要求：

- 导出 PDF
- 导出 DOCX
- 导出图片
- 用户选择目标目录后生成文件
- 导出前需要生成统一 HTML 中间层

研发关注点：

- PDF：`printToPDF`
- DOCX：主进程生成，参考 `webmax-md-lulu`
- 图片：基于渲染结果生成 PNG 长图
- 图片 / 表格 / 公式导出一致性
- 导出中不阻塞编辑

### 4.7 搜索

功能要求：

- 搜索按钮打开“Find in Files”式面板
- 支持按文件名搜索
- 支持按内容搜索
- 支持 In Project / 指定目录 / 作用域
- 结果项可定位到文件和位置

研发关注点：

- 索引后台化
- 大目录性能
- 结果分页
- 跨工作区搜索隔离

## 5. 平台差异要求

### 5.1 Windows x64

- 平台标题栏遵循 Windows 风格
- 支持 `Ctrl` 快捷键
- 文件对话框使用系统标准对话框
- 路径支持盘符与 UNC 路径

### 5.2 macOS x86

- 平台标题栏遵循 macOS 风格
- 支持 `Cmd` 快捷键
- 注意权限首次访问目录的授权提示
- 构建产物支持 Intel Mac

### 5.3 macOS arm64

- 与 macOS x86 功能一致
- 构建产物支持 Apple Silicon
- 图标、资源、权限行为保持一致

## 6. 数据结构建议

### 6.1 工作区

```ts
interface Workspace {
  id: string;
  name: string;
  rootPath: string;
  expanded: boolean;
}
```

### 6.2 文件树节点

```ts
interface TreeNode {
  id: string;
  type: 'directory' | 'file';
  name: string;
  path: string;
  parentPath: string;
  children?: TreeNode[];
}
```

### 6.3 编辑器标签

```ts
interface EditorTab {
  id: string;
  filePath: string;
  title: string;
  dirty: boolean;
  mode: 'preview' | 'code';
}
```

### 6.4 导出任务

```ts
interface ExportTask {
  id: string;
  sourcePath: string;
  targetPath: string;
  format: 'pdf' | 'docx' | 'png';
  status: 'pending' | 'running' | 'success' | 'failed';
  error?: string;
}
```

## 7. 接口建议

### 7.1 IPC 接口

- `workspace:list`
- `workspace:add`
- `workspace:remove`
- `fs:read-file`
- `fs:write-file`
- `fs:rename`
- `fs:copy`
- `fs:move`
- `fs:delete`
- `search:run`
- `export:run`

### 7.2 编辑器组件接口

```tsx
<LuluMarkdownEditor
  value={content}
  onChange={handleChange}
  mode={mode}
  readOnly={readOnly}
  onReady={handleReady}
/>
```

事件：

- `onChange`
- `onSave`
- `onError`
- `onModeChange`

### 7.3 导出接口

- `exportDocument({ sourcePath, format, targetDir, options })`
- `exportResult: { ok, outputPath?, error? }`

## 8. 验收场景

### 8.1 功能验收

- 新增 2 个工作区后，左侧可正常展开两个一级目录
- 在 2 个工作区中各打开 3 个文件，右侧可同时保留 6 个标签页
- 新建目录、重命名、复制、粘贴、删除、拖拽后，文件树与磁盘状态一致
- 保存成功后，标签页未保存标记消失
- 导出 PDF / DOCX / PNG 后，文件真实生成且可打开

### 8.2 异常验收

- 选择无权限目录时给出明确错误
- 导出过程中文件被占用时失败但不崩溃
- 删除目录前一定出现强确认
- 关闭应用前存在未保存文件时一定弹出提示

### 8.3 性能验收

- 冷启动 <= 3s
- 1,000 文件目录搜索 P95 < 1s
- 10 页文档导出 P95 < 2-3s
- 10 个标签页快速切换无明显卡顿

## 9. 研发里程碑建议

### Phase 1：可跑通的最小闭环

- 应用壳
- 单工作区
- 文件树基础展示
- 单标签编辑
- 保存

### Phase 2：完整文件管理能力

- 多工作区
- 新建 / 重命名 / 复制 / 粘贴 / 删除 / 拖拽
- 多标签

### Phase 3：编辑器与导出

- TinaCMS 编辑器模块集成
- 代码视图 / 预览视图
- PDF / DOCX / 图片导出

### Phase 4：搜索与性能

- 搜索面板
- 大目录索引
- 性能调优
- 三端出包

## 10. 研发红线

以下内容不允许出现：

- 使用 Vue3
- 嵌入 TinaCMS 构建后的 admin 页面
- 使用完整 TinaCMS 后台作为主界面
- 渲染端直接访问文件系统
- 删除目录无二次确认
- 导出阻塞编辑主流程

## 11. 参考资料

- `C:/Users/maty/Documents/ChatGPT/webmax-markdown-edit/webmax-md-lulu/src/main/export-doc.js`
- `C:/Users/maty/Documents/ChatGPT/webmax-markdown-edit/webmax-md-lulu/src/admin-bridge/desktop.js`
- `C:/Users/maty/Documents/ChatGPT/webmax-markdown-edit/webmax-md-lulu/electron-builder.yml`
- `C:/Users/maty/Documents/ChatGPT/webmax-markdown-edit/tinacms--tinacms-mdx-2.4.1/packages/@tinacms`

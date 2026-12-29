# Lulu MD 0.4.4 里程碑稳定性审计

本轮以 `dev-ai-0-4-4` 工作树为对象，基线提交为 `ff33d4e`。环境为 Windows x64、AMD Ryzen AI MAX+ 395、Node.js 22.22.1 和 Electron 45.1.0。所有写入、导入、删除和对话测试都在隔离的示例目录中进行。测试包使用本地 Electron，模型权重由测试显式加载。

## 影响用户的修复

| 场景 | 处理方式 | 复核入口 |
| --- | --- | --- |
| 文件被外部修改、通过目录联接打开、另存回原路径 | 按请求路径和解析后的实际路径排队，提交前复核版本。目标已删除时，只有文件仍不存在才能创建。原文件和待写入临时文件位于同一目录。 | test-core、test-reliability、test-workspace、test-document-safety |
| 保存后立即退出 | 等待历史记录请求结束后再清除对应的未保存标识。写盘期间有新编辑时，保留新内容的未保存状态。 | test-document-safety、test-history |
| 正文搜索命中无法打开的文件 | 编辑器与正文搜索共用 UTF-8 及空字节检查。损坏文件计入跳过数。搜索保留未保存缓冲区与临时文件。 | test-search、test-reliability |
| 工作区菜单、标签和双模式编辑 | 工作区树与正文预览有独立组件。验证菜单滚动、粘贴、拖放、临时文件、编辑工具栏、长文与选区。 | test-workspace、test-open-files、test-toolbar |
| 知识库对比检索偶发无结果 | 等待知识库列表和模型状态一同就绪。仅更新时间变化时保留对比结果，查询、检索范围或模型能力改变时清理。取消任务后忽略迟到的进度与错误。 | test-knowledge、test-models |
| 记忆信息在异步操作期间失效 | 以最新会话和来源核实原文、撤回、修订、归档、授权及项目隔离。重排、授权确认、发送前各自核对。隔离查询禁止转交外部向量与重排服务。 | test-reliability、test-memory、test-memory-ui、test-ai |
| 迁移后的备选回答 | 导出开关同时覆盖主回答和备选回答。旧备份含本机已遗忘的备选记录时，禁用该轮上下文和索引，清除摘要。导入前核对检索配置结构。主数据已提交而可选模型或索引未恢复时，单独告知用户。 | test-conversations、test-backup、test-models |
| 设置窗口忽大忽小 | 常规尺寸固定为 960 × 720 CSS 像素，可用空间不足时收缩。10 个栏目间保持外框和关闭按钮的位置。验证左侧导航没有溢出，长内容在右侧滚动。 | test-preferences、两套语言的 14 张设置截图 |
| 文档渲染与导出 | 验证 Mermaid 图后编辑、代码块、图片、表格、数学公式、PDF 与 DOCX，覆盖资源缺失、取消及路径错误。 | test-document-safety、test-toolbar、test-export |

## 模块和故障边界

- [RendererIpc](../src/main/renderer-ipc.js) 集中核对当前窗口、主框架与本地页面地址。窗口重建后旧页面的请求失效。文件、导出、模型、网络、搜索、历史和备份沿用各自的参数校验。
- [WorkerChannel](../src/main/worker-channel.js) 负责序号、请求完成、断开和旧响应隔离。工作线程退出后返回错误，写操作不自动重试。历史和知识库按需重连。内存索引丢失后要求全量重建，再继续增量更新。
- [ConversationCatalog](../src/shared/conversation-catalog.js) 以一次对话库变更为单位维护分组、ID 映射和已被修订的来源。编辑正文时复用快照。大段聊天使用异步压缩和解压。历史版本按路径建立查找表，避免每次输入扫描全部历史文件。
- [RecallIndex](../src/shared/memory-search.js) 管理关键词、权限、来源和排序。[VectorBlocks](../src/shared/vector-blocks.js) 按模型和维度连续存放有符号字节。删除时回填空槽并清零尾部。相同向量仅在同一查询内复用分数。
- [VectorPool](../src/main/vector-pool.js) 在单个模型和维度达到 128 块时按需启动，最多 3 个辅助线程。辅助线程只做数值计算，记录文本和权限判定留在索引线程。空闲 60 秒后释放。失败批次按原顺序重算，已撤销的记录不得出现在结果中。
- [WorkspacePanel](../src/renderer/workspace-panel.js) 负责树、菜单和目录交互，[MarkdownPreview](../src/renderer/markdown-preview.js) 负责编辑器实例、异步渲染及销毁。应用根组件继续协调标签、窗口和文档状态。

## 性能实测

### 55 万条互不相同的向量

固定种子生成随机量化向量。16 次查询均校验目标记录排第一，舍弃前两次预热。计时从查询进入内存索引开始，包含权限检查和候选排序，未包含桌面消息传输、模型首次加载和用户聊天模型响应。

| 维度 | 并行调整前中位耗时 | 并行调整后中位耗时 | 本轮最慢热查询 | 测试进程常驻内存 |
| --- | ---: | ---: | ---: | ---: |
| 384 | 158.4 ms | 50.9 ms | 65.2 ms | 1,076 MiB |
| 512 | 204.4 ms | 60.3 ms | 63.2 ms | 1,263 MiB |

384 维最初基线为 175.4 ms。上表调整前的版本已引入连续存储。并行计算有额外内存成本，512 维测试进程从 1,051 MiB 增至 1,263 MiB。CPU 核心较少时减少辅助线程。对分数、并列顺序、权限、不同维度、删除和辅助线程失效另做自动化回归。

### 本地模型与编辑器

- BGE 和 E5 的 8 个固定问题均首位命中。将模型输出重复扩充到 55 万条时，带向量检索中位耗时分别为 55.5 和 67.1 ms，加 mMARCO 重排后为 70.8 和 82.0 ms。重复样本受计算复用影响，详见[58 项功能复核](memory-0.4.4-audit.md)。
- 在隔离工作区创建 481 个文件，启动知识库建库。在 2,400 段、202,524 字节文档中，两种编辑模式各输入 16 个字符，保存后逐字节校验。同时反复扫描 55 万条 512 维记录。该负载采用 2,200 种交替排列的向量，覆盖辅助线程路径。

| 模式 | 常规输入处理 P90 | 并发输入处理 P90 | 常规到下一任务 P90 | 并发到下一任务 P90 |
| --- | ---: | ---: | ---: | ---: |
| 所见即所得 | 2.7 ms | 4.2 ms | 20.0 ms | 27.0 ms |
| 源码 | 3.5 ms | 3.8 ms | 8.3 ms | 10.8 ms |

常规数据来自源码回归，首轮并发数据来自 Windows x64 包内资源，编辑期共完成 17 次向量扫描。测试记录的是处理函数与下一轮事件循环耗时，未测量显示器绘制延迟。

## 验证与复现

`npm test` 完成版本文档检查、前端构建、85 项核心测试及 14 组 Electron 桌面回归。以下命令在仓库根目录分别运行，Windows PowerShell 示例使用 Node 22。大规模测试需预留内存，实际模型专项另需相应 ZIP 文件。

```powershell
npm test
node --max-old-space-size=5120 scripts/bench-memory.mjs
node --max-old-space-size=5120 scripts/bench-vector-scan.mjs 550000 384
node --max-old-space-size=5120 scripts/bench-vector-scan.mjs 550000 512
$env:LULU_MEMORY_SCALE='1'
$env:LULU_MEMORY_BENCH='1'
node_modules/.bin/electron.cmd scripts/test-models.mjs ../lulu-markdown-models/dist
$env:LULU_MEMORY_LOAD='1'
node_modules/.bin/electron.cmd scripts/test-performance.mjs
```

对解包资源进行复测时，将环境变量 `LULU_TEST_RELEASE` 设为含 `win-unpacked` 的目录，并给 `test-performance.mjs` 或 `test-preferences.mjs` 追加 `--packaged`。先在空白测试账户中验收安装、升级和卸载，再使用真实资料进行业务验收。

## 未覆盖的边界

- 本轮只在 Windows x64 验证。Windows ARM64、macOS Intel 和 Apple Silicon 仍需对应系统实测。未验证签名、系统安装和卸载流程。
- 聊天使用本地受控服务，检索使用本机 CPU 模型。小样本只验证链路和固定期望。企业代理、私有模型生成质量、长期记忆准确率仍需真实场景评估。
- 未做断电、网络共享盘、跨进程文件锁、连续多日运行和低内存设备的穷尽测试。现有文件的版本检查和重命名是两次系统调用，仍有外部应用在其间并发写入的可能。
- 安装可选模型和激活索引发生在数据提交之后。若收到部分恢复提示，先检查本地模型和知识库，避免重复迁移。跨数据库和文件系统的恢复不提供断电事务保证。

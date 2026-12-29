# Lulu MD 版本设计索引

各页按版本记录用户入口、状态变化、数据边界和验收场景。前两版依据仓库历史补写，后续版本保留原操作指南并附设计核对结果。表中提交用于复核实现，发布版本以 [更新记录](../CHANGELOG.md) 和 GitHub 标签为准。

| 版本 | 设计文档 | 核对基线 | 主要回归入口 |
| --- | --- | --- | --- |
| 0.1.0 | [桌面编辑器](editor-0.1.0.md) | 首次导入 `7b99ca5` | smoke、toolbar、export、preferences |
| 0.1.1 | [文件与搜索](files-0.1.1.md) | `2689e8b` | open-files、document-safety、workspace、search、performance |
| 0.2.0 | [智能写作](ai-0.2.0.md) | `5f5a441` | ai |
| 0.3.0 | [智能编辑](ai-0.3.0.md) | `c0e5eef` | ai、preferences |
| 0.4.0 | [本地知识库](knowledge-0.4.0.md) | `b09fbb5` | knowledge、test-knowledge-core.mjs |
| 0.4.1 | [文件历史与迁移](history-0.4.1.md) | `8ecc66a` | history、backup、test-history-core.mjs |
| 0.4.2 | [AI 会话与记忆](conversations-0.4.2.md) | `dev-ai-0-4-2` | ai、test-conversations.mjs、backup |
| 0.4.3 | [本地模型与混合检索](retrieval-0.4.3.md) | `c9eefd5` | test-models.mjs、test-retrieval.mjs、knowledge、backup |
| 0.4.4 | [全局记忆与个性化助手](memory-0.4.4.md) · [58 项复核与实测](memory-0.4.4-audit.md) · [里程碑稳定性审计](stability-0.4.4.md) | `ff33d4e` | memory、ai、backup |

在应用根目录运行 `npm test` 验证当前版本，历史版本差异需对照对应提交。测试使用隔离数据和回环模型服务，不涉及真实云模型计费。Windows 本地回归不代表其他架构已实机验证。每次升版先建立对应设计页，在本表登记，更新手册、示例、截图和测试，再按[版本清单](../addVersion.md)核对。

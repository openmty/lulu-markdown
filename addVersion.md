# Lulu MD 版本升级清单

每次升级都在同一批改动里维护 [更新记录](CHANGELOG.md)、[中文 README](README.md)、[英文 README](README.en.md) 和应用内的 F1 手册。以仓库根目录的 `package.json` 为准。

使用 Codex 时可调用 `$lulu-md-release`。根据需要说明执行到哪一步。

- `$lulu-md-release 同步当前版本的文档、手册、引导和截图，保持版本号不变。`
- `$lulu-md-release 升级一个 patch 版本，完成本地验证，暂不推送。`
- `$lulu-md-release 从 main 为当前版本创建 GitHub Release 草稿，核对附件后停在草稿。`

## 1. 创建新版本条目

在项目根目录执行一次版本升级。修复版本使用以下命令。

```sh
npm version patch --no-git-tag-version
```

npm 会同步更新 `package.json` 和 `package-lock.json`。[文档脚本](scripts/release-docs.mjs) 会在 `CHANGELOG.md` 最前面的版本条目之前插入新版本号、当天日期和一条待填写的记录。该命令不创建 Git 提交或标签。

如果已手动改过版本号，或 npm 跳过了生命周期脚本，可运行 `node scripts/release-docs.mjs --init` 补建条目。已有同版本标题时会保留原文，无需再次升版。

## 2. 按实际改动填写文档

在 [版本设计索引](docs/README.md) 登记对应版本，核对功能入口、状态变化、异常处理、迁移范围和可复验的用例。

| 文件 | 需要核对的内容 |
| --- | --- |
| [CHANGELOG.md](CHANGELOG.md) | 替换占位文字，按用户操作写明新增、改进、修复和兼容性变化。每版用 `## 版本号 · YYYY-MM-DD` 作为标题，至少写一条以 `- ` 开头的更新。保留旧版条目。 |
| [README.md](README.md) 和 [README.en.md](README.en.md) | 更新首图下方的 `[v版本号](CHANGELOG.md)` 链接及摘要。核对安装方式、示例、截图、快捷键和测试命令，保持两种语言一致。 |
| [F1 手册与首次引导](src/renderer/settings.js) | 按新版界面实际走一遍操作，更新受影响的章节、示例、快捷键和引导。手册标题从应用读取版本号。 |
| [界面翻译](src/shared/messages.js) | 简体中文为原文，依次补齐繁体中文、英文、日文和韩文。同步核对 [快速上手](starter/posts/快速上手.md) 和 [欢迎示例](starter/notes/欢迎使用.md)。 |

更新记录可按主题分组。用户需要额外操作时，写清楚操作入口和结果。无变化的章节无需改写。

## 3. 重拍中英文界面

在有图形桌面的环境中运行 `npm run screenshots`。命令会构建当前源码，用独立的 Electron 配置打开示例工作区，更新 [.github/screenshots](.github/screenshots) 下的简体中文和英文截图。

检查两份 README 的浅色和深色首图，以及六张功能图。核对工具栏、临时列表、搜索结果和手册版本，确认图片与文字相符、无个人路径。将截图与 README 一起提交。

## 4. 验证并发布

```sh
npm run check:docs
npm test
```

第一条命令核对项目版本、锁文件、更新记录及两份 README 中的版本链接。`npm test` 包含这项检查，还会在桌面环境下验证五种语言的手册、版本显示和引导。具体功能说明需要结合本次改动校对。

提交版本文件和相关文档，将已验证的改动合入 `main`。按照 [GitHub Actions 发布指南](.github/RELEASE.zh-CN.md) 创建草稿，把本版的更新条目写入发布说明，核对安装包后再发布。


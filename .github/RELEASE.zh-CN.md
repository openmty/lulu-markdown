# Lulu MD 桌面版打包与发布

[打开工作流](https://github.com/openmty/lulu-markdown/actions/workflows/desktop-release.yml) · [查看 Releases](https://github.com/openmty/lulu-markdown/releases)

## 首次使用

将打包配置和 `.github/workflows/desktop-release.yml` 一起提交并推送到默认分支 `main`。仓库使用 GitHub 官方 Actions 和每次运行自动提供的 `GITHUB_TOKEN`。无需创建个人访问令牌、添加仓库密钥或开启全局写入权限。

1. 打开仓库的 **Actions**。如果 GitHub 提示启用工作流，确认启用。看不到工作流时，先在 **Code → main** 核对工作流文件，再检查 **Settings → Actions → General** 是否允许 GitHub 官方 Actions。
2. 选择 **Build Lulu MD → Run workflow**，分支选择 **main**。首次测试保持“创建 GitHub Release 草稿”未勾选，然后确认运行。普通推送和创建标签不会自动触发构建。
3. 打开本次运行。四个任务会并行构建，并检查应用架构及必要资源。每个成功的任务都会生成一个可下载的 **Artifacts** 压缩包，保留 3 天。解压后再安装或试用。

| Artifacts | 适用设备 | 内容 |
| --- | --- | --- |
| `lulu-win-x64` | 64 位 Intel / AMD Windows | 安装版和便携版 EXE |
| `lulu-win-arm64` | Windows on ARM | 安装版和便携版 EXE |
| `lulu-mac-x64` | Intel Mac（x86-64） | DMG 和应用 ZIP |
| `lulu-mac-arm64` | Apple Silicon Mac | DMG 和应用 ZIP |

仓库公开时，这套流程使用的[标准托管运行器](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)构建时间免费。[GitHub Actions 计费说明](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

## 开发分支测试包

在 **Build Lulu MD → Run workflow** 中选择 `dev-ai-0-2-0`、`dev-ai-0-3-0`、`dev-ai-0-4-0`、`dev-ai-0-4-1`、`dev-ai-0-4-2`、`dev-ai-0-4-3` 或 `dev-ai-0-4-4`，保留草稿选项未勾选。每次只构建选中的分支，版本分别为 0.2.0、0.3.0、0.4.0、0.4.1、0.4.2、0.4.3 和 0.4.4。构建前会核对分支名、应用版本和锁文件。开发分支即使勾选草稿也只生成上述四组 Artifacts。普通推送不会触发构建。

## 正式发布

1. 按[版本升级清单](../addVersion.md)更新版本号、应用内手册、中英文 README 和 [更新记录](../CHANGELOG.md)，完成 `npm test` 后将改动合入 `main`。确认 `package.json` 的版本与更新记录最上方的版本一致。无需提前创建标签。
2. 运行同一个工作流，选择 **main**，勾选“创建 GitHub Release 草稿”。此次会重新打包当前提交。四项全部成功后，最后一个任务使用仓库写入权限，校验 8 个文件并附上 `SHA256SUMS.txt`。草稿指向本次构建的提交。
3. 打开 **Releases**，编辑标有 **Draft** 的版本。将 [CHANGELOG.md](../CHANGELOG.md) 对应版本的条目复制到草稿，保留平台和签名说明。检查版本号、提交及 9 个附件，在相应设备上试用后点击 **Publish release**。
4. 用户可从 Releases 下载对应文件。验证下载内容时，Windows 可用 `Get-FileHash -Algorithm SHA256 -LiteralPath '文件名'`，macOS 可用 `shasum -a 256 '文件名'`，与校验清单中同名文件的值比较。

当前 Windows 程序未做证书签名，macOS 使用临时签名（ad hoc），未通过 Apple 公证。系统可能提示来源或阻止启动。公开分发前请评估代码签名及公证需求。

## 常见问题

- **没有 Run workflow**。需要仓库写权限，且工作流已在默认分支上。[GitHub 手动运行工作流说明](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
- **部分任务失败**。在失败的任务内查看第一个红色步骤。其他成功任务仍可单独下载。网络等临时故障可用 **Re-run failed jobs** 重试。修复源码后要从 `main` 新建运行。
- **创建草稿失败**。遇到同名标签、已有草稿或正式版本，先查看 Releases 和 Tags。已有完整草稿可直接编辑发布。涉及其他提交时请升级版本号，工作流不会覆盖旧版本。如果上传中断，请先检查有无残缺草稿。
- **出现 403 或权限错误**。检查组织或仓库策略是否允许工作流中的 `contents: write` 以及对应版本标签。构建任务只读，只有创建草稿的任务申请写入权限。

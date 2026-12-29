<h1 align="center">
  <img src="icons/icon.png" width="40" height="40" align="absmiddle" alt=""> Lulu MD
</h1>

<p align="center">
  <strong>Markdown for technical writing</strong><br>
  Edit Mermaid diagrams in your local Markdown files. Share a PDF for review or a Word file with editable equations.
</p>

<p align="center">
  <a href="https://github.com/openmty/lulu-markdown/releases/latest"><strong>Download for Windows or macOS</strong></a> ·
  <a href="CHANGELOG.md">Changelog (中文)</a> ·
  <a href="#try-the-example">Try the example</a> ·
  <a href="#run-from-source">Run from source</a> ·
  <a href="README.md">简体中文</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/screenshots/en/editor-nord.png">
  <img src=".github/screenshots/en/editor-light.png" width="100%" alt="Lulu MD with two individually opened files above two workspaces, a Mermaid flowchart and numbered TypeScript code">
</picture>

**[v0.4.4](CHANGELOG.md) development preview** · Keep writing preferences across chats, find earlier decisions and see which memories shaped a reply. Downloads point to the latest published release.

## Explore the editor

<table>
  <tr>
    <td width="50%" valign="top">
      <p><strong>Edit a diagram in place</strong></p>
      <p>Double-click a flowchart to rename nodes, draw connections, or edit Mermaid source. Apply the changes to update the Markdown block.</p>
      <a href=".github/screenshots/en/mermaid.png"><img src=".github/screenshots/en/mermaid.png" alt="Dark flowchart editor with a new 404 branch on the canvas and Mermaid source on the right" width="100%"></a>
    </td>
    <td width="50%" valign="top">
      <p><strong>Keep your selection</strong></p>
      <p>Select text and click &lt;&gt; to jump to the matching source. Code blocks have their own line numbers and highlighting for over 190 languages.</p>
      <a href=".github/screenshots/en/source.png"><img src=".github/screenshots/en/source.png" alt="Dracula theme showing the Markdown source and highlighted TypeScript" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><strong>Edit tables and equations</strong></p>
      <p>Click a cell to add or delete rows and columns. Double-click a formula to edit LaTeX. Export equations as images or editable Word objects.</p>
      <a href=".github/screenshots/en/tables-export.png"><img src=".github/screenshots/en/tables-export.png" alt="Table controls, a rendered hit rate formula, and the DOCX equation menu" width="100%"></a>
    </td>
    <td width="50%" valign="top">
      <p><strong>Find a line across files</strong></p>
      <p>Search file contents, pick a scope and filter by extension. Click a highlighted result to open the file at that line.</p>
      <a href=".github/screenshots/en/search.png"><img src=".github/screenshots/en/search.png" alt="Search results for Redis in four Markdown files, grouped by file with line and column numbers" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><strong>Match diagrams to your theme</strong></p>
      <p>Choose from nine themes and five UI languages. Mermaid labels, edges, and nodes adapt to the editor. Exports keep a light palette for print.</p>
      <a href=".github/screenshots/en/themes.png"><img src=".github/screenshots/en/themes.png" alt="Appearance settings with nine theme swatches and a language selector" width="100%"></a>
    </td>
    <td width="50%" valign="top">
      <p><strong>Keep files in the sidebar</strong></p>
      <p>Close a tab and reopen the file from the sidebar. Press F1 to learn how to remove an entry while keeping the original file.</p>
      <a href=".github/screenshots/en/guide.png"><img src=".github/screenshots/en/guide.png" alt="The built-in guide showing the app version and the Temporary files section" width="100%"></a>
    </td>
  </tr>
</table>

## Restore a paragraph without losing newer edits

Lulu MD keeps the original on your first edit to any Markdown document, including temporary files. Reading alone creates no versions. Click the version in the status bar, click the clock at the top or press **Ctrl+Alt+H** to open history. You can star or rename important versions. Open **Compare**, select the changes you want to undo, and restore them into the editor. Review the result before saving. On macOS use ⌘ instead of Ctrl.

<a href=".github/screenshots/en/history.png"><img src=".github/screenshots/en/history.png" alt="Named snapshots and a side-by-side comparison with the current Markdown" width="100%"></a>

**How do I adjust automatic history?** In **Settings → Version history**, adjust the save grouping interval, draft frequency, retention and storage limit. Individual files paused or excluded in previous versions stay that way and keep their existing history.

<a href=".github/screenshots/en/history-scope.png"><img src=".github/screenshots/en/history-scope.png" alt="Automatic version recording and storage usage" width="78%"></a>

**Which documents take up the most space?** In Settings, open version history and choose **Manage storage**. The meter breaks usage down by document history, images, drafts and trash. Shared images count once. The reclaimable column shows only data unique to that document. The default limit is 5 GB. This example uses a custom limit.

<a href=".github/screenshots/en/history-storage.png"><img src=".github/screenshots/en/history-storage.png" alt="Storage meter, category breakdown and reclaimable space for each document" width="78%"></a>

By default, repeated saves within a minute are grouped and unsaved changes get a draft every five minutes. Local images are stored by content. Remote images keep their URLs only. Local history and single-document ZIP files are unencrypted.

**Moving to a new computer?** Save your work and choose **Settings → Backup → Export everything**. Transfer the encrypted `.lulu-all` file and keep the password separate. On the new computer, choose **Import everything**, enter the password and select a destination. Lulu MD restores files in a new folder and updates paths in versions, chats, memories and knowledge bases. You can also export or import each of the five categories separately. [Migration guide in Chinese](docs/history-0.4.1.md#历史中心与迁移)

<a href=".github/screenshots/en/backup.png"><img src=".github/screenshots/en/backup.png" alt="Full migration and separate backups for workspaces, settings, version histories, chats and knowledge indexes" width="78%"></a>

## Download and install

Open the [latest public release](https://github.com/openmty/lulu-markdown/releases/latest) and find the matching filename suffix under **Assets**. Each filename includes the published version, which may differ from the source tree. Check your download against [SHA256SUMS.txt](https://github.com/openmty/lulu-markdown/releases/latest/download/SHA256SUMS.txt) from the same release.

| Device | Installer suffix | Portable or archive suffix |
| --- | --- | --- |
| Windows x64 (Intel / AMD) | `win-x64-installer.exe` | `win-x64-portable.exe` |
| Windows ARM64 | `win-arm64-installer.exe` | `win-arm64-portable.exe` |
| macOS Apple Silicon | `mac-arm64.dmg` | `mac-arm64.zip` |
| macOS Intel | `mac-x64.dmg` | `mac-x64.zip` |

The portable EXE runs without installation. On macOS, check **About This Mac** to identify your processor.

> Windows builds are unsigned. macOS builds use an ad hoc signature and have not been notarized by Apple. Your system may show a warning or block the app.

## Try the example

On first launch, Lulu MD uses Simplified Chinese and the Light theme. Click the gear beside Search and select **English** under **界面语言** to switch languages.

Open [Caching short links](.github/examples/short-links.en.md) on GitHub and click **Download raw file**. Drop `short-links.en.md` into Lulu MD or press `Ctrl+O` (`⌘O` on Mac) to open it. Press `F1` for the offline guide.

**Add a 404 branch to the flowchart.** Double-click the diagram. In the source pane, change `flowchart LR` to `flowchart TD` and replace `D --> E(Fill cache)` with these two lines.

```text
D -->|Found| E(Fill cache)
D -->|Missing| F(Return 404)
```

Click **Apply** to see the new branch. Switch to source mode to find the same two edges in the Markdown. If you opened the example from a clone of this repository, save the file and run `git diff` to review the change.

**Share the document for review or further editing.** Scroll to **Measure the hit rate** and double-click the formula to edit its LaTeX. Export a PDF for reviewers. To let a teammate change the equation in Word, click the arrow beside **Export DOCX** and choose **Editable Word equations**. If their reader has trouble displaying equations, export again with **High-resolution images (default)**.

### Everyday editing

- **Open files directly.** Select one or more UTF-8 files with the `.md`, `.mdx` or `.markdown` extension. Set Lulu MD as the default app to open them with a double-click. Use source mode for custom JSX in MDX. The visual editor does not run React components.
- **Keep files handy.** Files opened individually appear at the top of the sidebar. Saving updates the original file. The × closes the tab and keeps the entry. On restart, the list returns and only temporary tabs left open are restored. Choose `⋯ → Remove from temporary list` to remove an entry and keep the file on disk.
- **Open a project.** Click **＋** or drop a folder to add a workspace. Drop an existing folder to reveal it in the tree. Choose `⋯ → Show in folder` to see its location. Removing a workspace leaves its files on disk.
- **Find a phrase.** Press `Ctrl+F` and search file contents. **All workspaces** includes temporary files. You can narrow the search to a workspace, a folder, temporary files, open files or the current file. Use `docs/**/*.md` in **File mask** to search Markdown under a project's `docs` folder. Results include unsaved edits. Click a matching line to jump there.
- **Handle a save conflict.** Press `Ctrl+S` to save. If another app changed or deleted the file, cancel the overwrite and use `Ctrl+Shift+S` to save a copy for comparison. Choose **Save all** when closing the window. Tabs with failed saves stay open.
- **Resize images and export.** Drag a corner to record the width in an `<img width="…">` tag and keep the original image intact. Exports include current edits and remember the last successful export directory. If an image fails to load, follow the marked source lines, fix or remove each reference and export again.
- **Customize the editor.** Press `Ctrl+,` to change the theme or switch between Simplified Chinese, Traditional Chinese, English, Japanese and Korean. Press `F1` for the offline manual or replay the tour in Settings. On macOS, use `⌘` in place of `Ctrl`.

### Development preview · Find answers in your notes

Open **Settings → Local models**, import a trusted ZIP or extracted folder and select an embedding model. Compare available retrieval options in Knowledge base settings. Reranking is off by default. Keyword search works without a model. Weights are distributed separately through [model releases](https://github.com/openmty/lulu-markdown-models/releases). Vector backups are optional. Full migration can include installed catalog models. Reauthorize external services on your new device.

![Local models](.github/screenshots/en/models.png)

1. Open **Knowledge base** in the top bar, create a base, add workspaces, folders or files, then choose **Save and index**. The **⋯** menu in the file tree also lets you add a source.
2. Press `Ctrl+F` or `⌘F`, select **Knowledge search** and try `Redis`. Click a passage to open the file and select the match. Search works offline on saved files without a model.
3. Connect a chat model and choose **Ask AI**. Try “How should we handle a cache miss?” Select one or more bases and click `[1]` to check a claim. Normal questions send relevant excerpts. **Deep analysis** asks before sending all indexed passages from the selected bases in batches.

Choose **Use knowledge base** in the AI assistant and click the base name to search and select multiple bases. Click the current search method to adjust one question or the current chat. Choose a dedicated reranker, chat reranking or neither. Query expansion and chat reranking make extra chat model calls. Expand **Knowledge search complete** above an answer to check models, passage counts, timings and any fallbacks.

<a href=".github/screenshots/en/knowledge.png"><img src=".github/screenshots/en/knowledge.png" alt="Redis search results in the Atlas engineering knowledge base with section names, highlights and line numbers" width="100%"></a>

Click the search method below the knowledge search box to change retrieval or reranking for that search. Expand the match count for model details, timings and ranks. After choosing a dedicated reranker, enable it by default in **Settings → Knowledge base**. Tests compare only available methods.

<details>
<summary>View retrieval settings in the AI assistant</summary>

![Retrieval settings with BGE and mMARCO running on the local CPU](.github/screenshots/en/retrieval.png)

![Default retrieval method, dedicated reranker and per-library index status](.github/screenshots/en/retrieval-settings.png)

</details>

For a private deployment, choose **Settings → Network & privacy → Intranet** and add the allowed server origins. **Offline** allows only local services. The local index is unencrypted. No embedding model, reranker or vector service is required. See the [knowledge base guide in Chinese](docs/knowledge-0.4.0.md).

### Development preview · AI assistant

Run `dev-ai-0-4-4` from source and open **Settings → AI assistant**. Choose Ollama or an OpenAI-compatible API, enter the service URL, model name and optional key, then save. AI and auto-completion are off by default.

**Switch models** by clicking the model name at the bottom of the composer, then clicking the name again in the reasoning panel. You can also open the panel with `Ctrl+Shift+M` (`⌘⇧M` on macOS). Use the reset button to restore the model’s default reasoning effort.

<img src=".github/screenshots/en/ai-review.png" width="100%" alt="Lulu MD showing two review suggestions beside a document about short links, with controls to locate, dismiss or accept each change">

The screenshot uses sample replies from a local test service. Your selected model provides the suggestions when you use the app.

- **Complete a sentence.** Press `Alt+\` in either editor, then `Tab` to accept or `Esc` to dismiss. Enabling auto-completion for a model sends nearby text when you pause. If a model returns only reasoning, completion can retry once with a larger output budget.
- **Review a draft.** Locate, accept or dismiss each suggestion. Compare changes before polishing, translating or formatting. Start a new draft from six templates, including meeting notes and technical designs.
- **Follow progress.** Reasoning shared by the model expands as it arrives and folds when the answer starts. Adjust first output and idle timeouts separately for each model in AI settings.
- **Combine sources.** Use `@` to attach document snapshots. Paste an image to extract text, tables, equations or Mermaid with a vision model. Preview a diagram before inserting it, then double-click to edit.
- **Check the scope.** Selections and full documents include unsaved edits. Attachments are sent once. Earlier replies may quote document text. Click the context meter to exclude individual memories or turns. Enter model rates to estimate costs.

### Pick up an earlier discussion

![Find a conversation from the chat history sidebar](.github/screenshots/en/chat-history.png)

- **Find chats by file.** Open a proposal and choose **⋯ → New chat for this file**. Select **Include document** to send the text for review. Next time, choose **View chats for this file** to pick up where you left off.
- **Link a chat and choose what to send.** Click + to start a chat linked to the active document by default. Use the composer to include a selection, the document or knowledge base results. No document text is attached by default. Use ⋯ by the chat title to change or remove the link or start a temporary chat.
- **Save and find chats.** Choose encrypted local history on first send. Click the clock to search titles, paths, summaries and messages. In the chat manager, archive, restore or export selected chats to Markdown, PDF or DOCX. Branch from a reply to copy only the conversation up to that point.
- **Choose what goes to the model.** Send up to 6 prior turns by default. Set 0–100 globally, per model or per chat. Zero omits prior turns and summaries. Compression runs locally by default. Optional AI summaries and titles use the current service and may cost extra.
- **Manage memory.** Say “Remember that I prefer brief answers” or type `/memory`. In **Settings → AI memory**, approve models, isolate workspaces and choose manual, suggested or automatic saving. Older chats require a separate review. Temporary chats skip memory, history and backups.
- **Move to a new computer.** AI chat and memory backups merge conversations, branches, alternative replies, memories, summaries, usage and saved attachments. Imported data requires approval before model use. Global settings include model overrides, context and memory options. Use Full migration to update paths. [Design and migration scope in Chinese](docs/conversations-0.4.2.md)

### Personalize your assistant

Review project decisions and discussions, correct your profile, or learn a writing style from a sample. Choose a saved style in the chat menu under Memory settings.

Indexing older chats and extracting memories with AI are separate options. Test recall to inspect sources and estimated tokens without calling the chat model. [Memory design](docs/memory-0.4.4.md) · [Feature audit and CPU results](docs/memory-0.4.4-audit.md) · [Reliability review and stress tests](docs/stability-0.4.4.md) (Chinese)

![Memory center with saved preferences](.github/screenshots/en/memory.png)

## Run from source

Use **Node.js 22** (22.12 or later in the 22.x series) and npm. CI runs on 22.22.1. The initial install downloads Electron.

```sh
git clone https://github.com/openmty/lulu-markdown.git
cd lulu-markdown
npm ci
npm run dev
```

`npm run dev` bundles the editor and renderer with esbuild, then launches Electron. Run it again after making frontend changes. Use `npm start` to launch the previous build.

### Where to start in the code

The [design index](docs/README.md) lists interactions, data boundaries and acceptance scenarios by version (in Chinese).

Electron handles local files and React drives the UI. The visual editor renders Markdown with [markdown-it](src/renderer/html-to-markdown.js). Source mode uses CodeMirror 6.

| Area | Entry points |
| --- | --- |
| Workspaces, tabs and settings | [React UI](src/renderer/app.js) · [Workspace tree](src/renderer/workspace-panel.js) · [Markdown preview](src/renderer/markdown-preview.js) · [Themes](src/renderer/preferences.js) · [Translations](src/shared/messages.js) |
| Editing and mode switching | [CodeMirror](src/editor/markdown-code-editor.js) · [Visual editing](src/renderer/preview-editor.js) · [Selection mapping](src/renderer/selection.js) |
| Diagrams, code and equations | [Visimer dialog](src/renderer/diagram-dialog.js) · [Mermaid colors](src/shared/mermaid.js) · [Syntax highlighting](src/editor/code-languages.js) · [KaTeX](src/shared/formulas.js) |
| File access and export | [Electron bridge](src/preload/preload.cjs) · [Document storage](src/main/document-io.js) · [Export flow](src/main/export.js) · [DOCX layout](src/main/word-export.js) · [Word equations](src/main/word-formulas.js) |

<details>
<summary><strong>Build and run regression tests</strong></summary>

```sh
npm run check:docs            # Check version, changelog and both READMEs
npm run screenshots           # Refresh both README galleries using isolated sample files
npm test                      # Build once and run all checks and benchmarks
npm run build:app             # Bundle renderer and editor assets
npm run smoke                 # App startup
npm run test:toolbar          # Both modes, tables, images and equations
npm run test:export           # Mermaid, PDF, DOCX and image resources
npm run test:preferences      # Languages, themes, tour and saved preferences
npm run test:core             # File writes, Markdown conversion and search offsets
npm run test:workspace        # Tree, clipboard, drag and drop and tabs
npm run test:open-files       # Temporary files, launch arguments and restored sessions
npm run test:document-safety  # Unsaved changes, external edits and Save All
npm run test:search           # Search scopes, content and navigation
npm run test:ai               # Local fixtures, completion, review, documents, images and diagrams
npm run test:knowledge        # Offline search, syncing, citations, batched analysis and network controls
npm run test:history          # Version history, partial restore, images and the history center
npm run test:backup           # Export, restore to a new profile and restart
npm run test:performance      # Large document input latency and save integrity
```

Desktop tests require a graphical session and use isolated Electron profiles and sample files. The benchmark reports median and 90th-percentile input handler and next-task times in milliseconds.

</details>

<details>
<summary><strong>Package locally or release with GitHub Actions</strong></summary>

Run the corresponding command on the target operating system. Packages go into `release/`.

```sh
npm run dist:win              # Windows x64
npm run dist:win -- --arm64   # Windows ARM64
npm run dist:mac              # Separate builds for both Mac architectures
npm run dist:mac -- --x64     # Intel Mac only
npm run dist:mac -- --arm64   # Apple Silicon Mac only
```

Follow the [version checklist in Chinese](addVersion.md) to update the user guide, both READMEs and [CHANGELOG.md](CHANGELOG.md) together. Run [Build Lulu MD](https://github.com/openmty/lulu-markdown/actions/workflows/desktop-release.yml) manually and select `dev-ai-0-4-4` to build test artifacts for all four targets. Only `main` offers release drafts. See the [release guide in Chinese](.github/RELEASE.zh-CN.md).

</details>

## Contributing

Please [open an issue](https://github.com/openmty/lulu-markdown/issues) with your operating system, processor architecture and Lulu MD version. For rendering or export bugs, include a minimal Markdown sample, the expected result and what you saw. For DOCX issues, include your document reader and its version.

[Product requirements](RPD.md) · [Developer guide](PRD-Dev.md) · [Engineering tasks](dev-tasks.md) · [Apache License 2.0](LICENSE)

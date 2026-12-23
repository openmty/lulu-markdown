# Lulu MD

Desktop Markdown / MDX editor built on Electron + React + the TinaCMS Markdown editor component.

## Development

```sh
# Uses Node 22.22.1 and Electron 45.1.0 (see electron-offline/)
npm install
npm run build      # bundles renderer + editor to build-output/
npm start          # launches the app
npm run smoke      # headless smoke test
```

## Preferences and help

Open the gear beside Search or press `Ctrl+,` (`⌘,` on macOS). The default interface is Simplified Chinese with the Light theme. Language and theme changes apply immediately and are saved in the local application profile.

The first launch opens a seven-step tour. Replay it from Settings, or press `F1` to read the offline guide. The guide and tour follow the selected language.

Run `npm run test:preferences` to check the languages, themes, tour, editor state and preference persistence in an isolated profile.

## Packaging

For all four desktop targets, run [Build Lulu MD](https://github.com/openmty/lulu-markdown/actions/workflows/desktop-release.yml) on `main`. It builds Windows x64/ARM64 and macOS Intel/Apple Silicon in parallel. Release drafts are optional and require manual publication. [GitHub Actions 打包与发布指南](.github/RELEASE.zh-CN.md)

```sh
npm run dist:win              # Windows x64
npm run dist:win -- --arm64   # Windows ARM64
npm run dist:mac              # macOS x64 + arm64, on macOS
npm run dist:mac -- --x64     # Intel only
npm run dist:mac -- --arm64   # Apple Silicon only
```

## Documents

- `RPD.md` — full product requirement document
- `PRD-Dev.md` — developer-facing PRD
- `dev-tasks.md` — task breakdown for engineering

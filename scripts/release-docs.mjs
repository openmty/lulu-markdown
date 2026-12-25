// npm version runs --init after updating package.json. Never replace written notes.
import {readFileSync, writeFileSync} from 'node:fs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const {version} = JSON.parse(read('package.json'));
const log = read('CHANGELOG.md');
const sections = [...log.matchAll(/^## (\S+).*$/gm)];
const pending = '待填写本版更新';
const matches = sections.filter(section => section[1] === version);

if (process.argv.includes('--init')) {
  if (!matches.length) {
    const start = sections[0]?.index ?? log.length;
    const today = new Date();
    const date = [today.getFullYear(), today.getMonth()+1, today.getDate()]
      .map(n => String(n).padStart(2,'0')).join('-');
    const eol = log.includes('\r\n') ? '\r\n' : '\n';
    const entry = [`## ${version} · ${date}`, '', `- ${pending}`, '', ''].join(eol);
    writeFileSync(new URL('CHANGELOG.md',root), log.slice(0,start) + entry + log.slice(start));
  }
  console.log(`v${version} · 请按 addVersion.md 更新 CHANGELOG.md、中英文 README 和 F1 手册，再运行 npm run check:docs。`);
} else {
  const issues = [];
  const branch = process.env.GITHUB_REF_NAME;
  if (process.env.GITHUB_ACTIONS === 'true' && /^dev-ai-\d+-\d+-\d+$/.test(branch) &&
      branch.slice('dev-ai-'.length).replaceAll('-', '.') !== version) {
    issues.push('所选开发分支 ' + branch + ' 与应用版本 ' + version + ' 不匹配');
  }
  const lock = JSON.parse(read('package-lock.json'));
  const designs=read('docs/README.md');
  for(const [,number] of sections) {
    const row=designs.split(/\r?\n/).find(line=>line.startsWith('| '+number+' |'));
    const file=row?.match(/\]\(([\w.-]+\.md)\)/)?.[1];
    try {
      if(!file||!read('docs/'+file).split('\n')[0].includes(number))throw Error();
    } catch {issues.push('请在 docs/README.md 登记 '+number+' 的设计文档并核对页标题');}
  }
  if (lock.version !== version || lock.packages[''].version !== version) {
    issues.push('package-lock.json 与 package.json 的版本不一致');
  }
  if (matches.length !== 1 || sections[0]?.[1] !== version) {
    issues.push(`请在 CHANGELOG.md 顶部保留唯一的 ## ${version} 版本条目`);
  }
  if (log.includes(pending) || sections.some((section,i) => {
    const body = log.slice(section.index, sections[i+1]?.index);
    return !/^- \S/m.test(body);
  })) issues.push('请为 CHANGELOG.md 中的每个版本填写更新列表，并移除占位文字');
  for (const file of ['README.md','README.en.md']) {
    const link = `[v${version}](CHANGELOG.md)`;
    if (!read(file).includes(link)) issues.push(`请更新 ${file} 的版本摘要和链接 ${link}`);
  }
  if (issues.length) {
    console.error(issues.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`v${version} · package.json, package-lock.json, CHANGELOG.md, README.md, README.en.md OK`);
  }
}

import {decodeDocument} from './document-io.js';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { setImmediate as yieldToLoop } from 'node:timers/promises';

const pageSize = 100;
const batchSize = 8;
const ignoredDirectories = new Set(['.git', '.svn', '.hg', 'node_modules']);

export function pathKey(file) {
  const resolved = path.resolve(file);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function fileFilter(mask) {
  const patterns = mask.split(/[,，]/).map(pattern => pattern.trim().replace(/\\/g,'/').replace(/^\.\//,'').toLowerCase())
    .filter(Boolean).map(pattern => /^\.\w+$/.test(pattern) ? '*' + pattern : pattern);
  return (name, relative) => {
    if (!/\.(md|mdx|markdown)$/i.test(name)) return false;
    if (!patterns.length) return true;
    const file = name.toLowerCase();
    const route = relative.replace(/\\/g,'/').toLowerCase();
    return patterns.some(pattern => path.posix.matchesGlob(pattern.includes('/') ? route : file, pattern));
  };
}

// Offsets refer to the LF-normalized source used by both editor views.
// Extract only the visible excerpts, even for a very long single line.
function excerpt(source, match, line, start, end) {
  const from = match.index, to = from + match[0].length;
  const left = Math.max(start,from-45), right = Math.min(end,to+65);
  return {
    line, column:from-start+1, from, to,
    before:(left > start ? '…' : '') + source.slice(left,from),
    text:match[0],
    after:source.slice(to,right) + (right < end ? '…' : ''),
  };
}

export async function searchFiles({
  query, mode = 'filename', roots = [], buffers = [], tabsOnly = false, fileMask = '', offset = 0,
}, signal) {
  const page = {results:[], total:0, files:0, skipped:0, pageSize};
  const needle = query.trim();
  if (!needle) return page;
  const expression = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu');
  const accepts = fileFilter(fileMask);
  const open = new Map(buffers.map(tab => [pathKey(tab.path), tab]));
  const candidates = new Map();
  function add(file, root) {
    const name = path.basename(file);
    const relative = root ? path.relative(root,file) : name;
    if (!accepts(name,relative)) return;
    const key = pathKey(file);
    const buffer = open.get(key);
    if (!candidates.has(key)) {
      candidates.set(key, {path:buffer?.path || file, name, root, directory:path.dirname(relative), buffer});
    }
  }
  async function walk(root, dir) {
    signal?.throwIfAborted();
    let entries;
    try {
      entries = await fsp.readdir(dir,{withFileTypes:true});
    } catch {
      page.skipped++;
      return;
    }
    for (const entry of entries) {
      const file = path.join(dir,entry.name);
      if (entry.isDirectory() && !ignoredDirectories.has(entry.name)) await walk(root,file);
      else if (entry.isFile()) add(file,root);
    }
  }

  if (tabsOnly) {
    // Path masks use the same workspace-relative paths in tab scopes.
    for (const tab of buffers) {
      const parents = roots.filter(root => {
        const rel = path.relative(root,tab.path);
        return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
      });
      if (parents.length) parents.forEach(root => add(tab.path,root));
      else add(tab.path,null);
    }
  } else {
    for (const root of roots) await walk(root,root);
    // Temporary files participate in All Workspaces without scanning their folders.
    for (const tab of buffers) if (tab.temporary) add(tab.path,null);
  }

  const pending = [...candidates.values()].sort((a,b) => a.path.localeCompare(b.path));
  async function read(file) {
    if (mode === 'filename') return file.name;
    // A temporary file can remain in the sidebar without an open editor.
    if (typeof file.buffer?.content === 'string') return file.buffer.content;
    try {
      return decodeDocument(await fsp.readFile(file.path,{signal})).replace(/^\uFEFF/,'');
    } catch {
      signal?.throwIfAborted();
      page.skipped++;
    }
  }

  // Keep disk concurrency and the size of the IPC reply bounded. Process
  // batches in path order so page boundaries don't depend on disk timing.
  for (let i=0;i<pending.length;i+=batchSize) {
    signal?.throwIfAborted();
    if (i && i % 256 === 0) await yieldToLoop();
    const batch = pending.slice(i,i+batchSize);
    const texts = await Promise.all(batch.map(read));
    for (const [index,file] of batch.entries()) {
      const source = texts[index]?.replace(/\r\n?/g,'\n');
      if (!source) continue;
      const hits = [];
      let matches = 0, line = 1, start = 0, end = -1;
      for (const match of source.matchAll(expression)) {
        matches++;
        if (page.total >= offset && page.total < offset+pageSize) {
          while (end < match.index) {
            if (end >= 0) {
              line++;
              start = end+1;
            }
            end = source.indexOf('\n',start);
            if (end < 0) end = source.length;
          }
          hits.push(excerpt(source,match,line,start,end));
        }
        page.total++;
        if (mode === 'filename') break;
        if (matches % 16384 === 0) {
          await yieldToLoop();
          signal?.throwIfAborted();
        }
      }
      if (matches) page.files++;
      if (hits.length) {
        const {path,name,root,directory} = file;
        page.results.push({path,name,root,directory,matches,hits});
      }
    }
  }
  return page;
}

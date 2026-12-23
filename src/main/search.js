import electron from 'electron';
import fsp from 'node:fs/promises';
import path from 'node:path';

const { ipcMain } = electron;

export function registerSearchHandlers({ getWindow }) {
  ipcMain.handle('lulu:search-run', async (_event, params) => {
    try {
      const {
        roots = [],
        query = '',
        mode = 'filename',
        fileMask = '',
      } = params || {};

      const results = [];
      const needle = String(query || '').trim();
      if (!needle) return { ok: true, results };
      const needleLower = needle.toLowerCase();
      const hasMask = String(fileMask || '').trim().length > 0;
      // A file mask is a comma-separated list of glob-ish patterns:
      // ".md", "src/*", "README.md". We match on filename (last segment)
      // for plain-name masks, and treat "*" as a wildcard.
      const masks = String(fileMask || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      function maskMatch(fileName) {
        if (!hasMask) return true;
        return masks.some((m) => globMatch(m, fileName.toLowerCase()));
      }

      function globMatch(pattern, name) {
        // Translate a simple glob (only * and ? are meaningful here)
        // to a RegExp. Escape dots and other regex specials first.
        const re = new RegExp(
          '^' +
            pattern
              .replace(/[.+^${}()|[\]\\]/g, '\\$&')
              .replace(/\*/g, '.*')
              .replace(/\?/g, '.') +
            '$',
        );
        return re.test(name);
      }

      async function walk(dir, depth) {
        if (depth > 40) return;
        let entries;
        try {
          entries = await fsp.readdir(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (
              entry.name === 'node_modules' ||
              entry.name.startsWith('.') ||
              entry.name === 'release'
            ) {
              continue;
            }
            await walk(full, depth + 1);
          } else {
            const fileName = entry.name.toLowerCase();
            if (fileName.endsWith('.md') || fileName.endsWith('.mdx') || fileName.endsWith('.markdown')) {
              if (!maskMatch(fileName)) continue;
              if (mode === 'filename' || mode === 'content') {
                if (fileName.includes(needleLower)) {
                  results.push({ path: full, name: entry.name, matches: 1, line: 1 });
                }
              }
            }
          }
        }
      }

      for (const root of roots) {
        if (typeof root !== 'string') continue;
        await walk(root, 0);
      }

      // Content mode: read each candidate file, count line matches.
      if (mode === 'content') {
        for (const hit of results) {
          let text;
          try {
            text = await fsp.readFile(hit.path, 'utf8');
          } catch {
            hit.matches = 0;
            continue;
          }
          const lines = text.split('\n');
          let count = 0;
          for (const line of lines) {
            if (line.toLowerCase().includes(needleLower)) count += 1;
          }
          hit.matches = count;
        }
        results = results.filter((r) => r.matches > 0);
      }

      results.sort((a, b) => b.matches - a.matches || a.path.localeCompare(b.path));
      return { ok: true, results };
    } catch (error) {
      return { ok: false, error: error?.message || String(error), results: [] };
    }
  });
}

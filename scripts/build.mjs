import { execSync } from 'node:child_process';

console.log('[build] Building renderer + editor');
execSync('node scripts/build-app.mjs', { stdio: 'inherit' });
console.log('[build] Done');

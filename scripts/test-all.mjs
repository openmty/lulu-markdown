// Build once, then run each suite in a fresh process and isolated userData.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import electron from 'electron';

const root=fileURLToPath(new URL('../',import.meta.url));
const suites=['smoke','document-safety','open-files','workspace','toolbar','search','preferences','ai','memory-ui','knowledge','history','backup','export','performance'];
const failed=[];
for (const suite of suites) {
  const file = suite==='smoke' ? 'smoke' : 'test-'+suite;
  console.log('\n[run]',suite);
  const result=spawnSync(suite==='backup'?process.execPath:electron,['scripts/'+file+'.mjs'],{
    cwd:root,stdio:'inherit',windowsHide:true,timeout:240000,
  });
  if(result.status!==0){
    console.error('[failed]',suite,result.error ?? result.signal ?? result.status);
    failed.push(suite);
  }
}
if(failed.length){
  console.error('Failed suites:',failed.join(', '));
  process.exitCode=1;
}else console.log('All',suites.length,'Electron suites passed.');

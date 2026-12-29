// For the isolated Electron fixtures only. Read catalog entries from the app under test.
import assert from 'node:assert/strict';
import path from 'node:path';
import electron from 'electron';

export async function enableTestModels(run,dir){
  const model=async(action,payload={})=>{
    const result=await run('lulu.models('+JSON.stringify(action)+','+JSON.stringify(payload)+')');
    assert.ok(result.ok,action+' '+result.error);
    return result.value;
  };
  const {catalog}=await model('state');
  const install=async pack=>{
    assert.ok(pack,'Missing compatible CPU model in the app catalog');
    const file=path.resolve(dir,pack.url.split('/').at(-1));
    const previous=electron.dialog.showOpenDialog;
    electron.dialog.showOpenDialog=async()=>({filePaths:[file]});
    try{return await model('zip');}finally{electron.dialog.showOpenDialog=previous;}
  };
  const embedding=await install(catalog.find(p=>p.id.startsWith('bge-')&&p.compatible));
  const rerank=await install(catalog.find(p=>p.kind==='rerank'&&p.compatible));
  await model('save',{embedding,rerank,rank:true,mode:'hybrid'});
}

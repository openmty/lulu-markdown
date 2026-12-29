// electron-builder afterPack. Never ship the other architectures, GPU providers or PoC weights.
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
module.exports=async({electronPlatformName:os,arch,appOutDir,packager})=>{
  const cpu=({1:'x64',3:'arm64'})[arch];
  if(!cpu)throw Error('Unsupported architecture '+arch);
  const intel=os==='darwin'&&cpu==='x64';
  const entry=require.resolve(intel?'ort-mac-intel':'onnxruntime-node');
  const src=path.resolve(path.dirname(entry),'..');
  const resources=os==='darwin'?path.join(appOutDir,packager.appInfo.productFilename+'.app/Contents/Resources'):path.join(appOutDir,'resources');
  const {verifyArchive}=await import('./verify-archive.mjs');
  verifyArchive(resources);
  const dest=path.join(resources,'lulu-ort');
  for(const name of ['dist','package.json'])fs.cpSync(path.join(src,name),path.join(dest,name),{recursive:true});
  const common=path.dirname(createRequire(entry).resolve('onnxruntime-common'));
  const root=path.resolve(common,'../..');
  if(JSON.parse(fs.readFileSync(path.join(root,'package.json'))).name!=='onnxruntime-common')throw Error('Invalid ORT common');
  fs.cpSync(root,path.join(dest,'node_modules/onnxruntime-common'),{recursive:true});
  const bin=path.join('bin',intel?'napi-v3':'napi-v6',os,cpu);
  fs.cpSync(path.join(src,bin),path.join(dest,bin),{recursive:true,dereference:true,
    filter:p=>!['DirectML.dll','dxcompiler.dll'].includes(path.basename(p))});
};

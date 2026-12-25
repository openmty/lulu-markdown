import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync,renameSync,existsSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {HistoryStore} from '../src/main/history-store.js';
import {references,sha} from '../src/main/history-images.js';
import {compare,restoreBlocks} from '../src/shared/history-diff.js';
import JSZip from 'jszip';

function setup(t) {
  const dir=mkdtempSync(path.join(os.tmpdir(),'lulu-history-')),file=path.join(dir,'a.md');
  const store=new HistoryStore(path.join(dir,'lib'));
  t.after(()=>{store.db.close();rmSync(dir,{recursive:true,force:true});});
  writeFileSync(file,'\uFEFF# A\r\n');
  return {dir,file,store,run:(action,p={})=>store.run(action,{path:file,...p})};
}
test('tracking is opt-in, saves merge in a fixed window and checkpoints survive cleanup',async t=>{
  const {store,file,run}=setup(t);
  assert.equal(await run('record',{kind:'save',text:'1'}),undefined);
  const id=await run('enable',{name:'V1.0'});
  assert.equal(store.detail(store.versions(id)[0]).text,'\uFEFF# A\r\n');
  for(const text of ['2','3','3']) {writeFileSync(file,text);await run('record',{kind:'save',text});}
  assert.equal(store.versions(id).length,2);
  const v=await run('record',{kind:'manual',name:'V1.1',text:'3'});
  await run('record',{kind:'draft',text:'4'});
  assert.ok(store.doc(id).pending);
  await run('dismiss');
  await run('state',{state:'paused'});
  assert.equal(await run('record',{kind:'draft',text:'5'}),undefined);
  await run('record',{kind:'manual',text:'5'});
  await run('cleanup',{before:Date.now()+1});
  assert.deepEqual(store.versions(id).map(i=>i.seq),[5,v.seq,1]);
});
test('local images are immutable, restored as copies and portable with verified ZIP',async t=>{
  const {dir,file,store,run}=setup(t);
  const src='a b.svg',img=path.join(dir,src),original='<svg width="10"></svg>',changed='<svg width="11"></svg>';
  const text='![a](a b.svg)\n<img src="a%20b.svg" width="100">\n![a][x]\n\n[x]: <a b.svg>\n`![x](fake.jpg)`\n![url](https://example.com/a.jpg)';
  assert.equal(references(text).length,4);
  writeFileSync(file,text);writeFileSync(img,original);
  const id=await run('enable',{name:'Start'});
  const v=store.versions(id)[0];
  assert.equal(v.images[0].hash,sha(original));
  writeFileSync(img,changed);
  await run('poll');
  assert.equal(store.versions(id)[0].kind,'image');
  const result=await run('restore',{id,version:v.id,revision:sha(text),current:text,mode:'copy'});
  assert.ok(result.includes('.assets/'));assert.equal(readFileSync(img,'utf8'),changed);
  const source=path.join(dir,'test.zip');
  await run('backup',{id,target:source,ids:[v.id]});
  const {digest}=await run('importPreview',{source});
  const target=path.join(dir,'copy.md');
  const imported=await run('import',{digest,source,target});
  assert.notEqual(imported.id,id);
  assert.ok(readFileSync(target,'utf8').includes('.assets/'));
  assert.equal((await run('import',{digest,source,id})).count,0);
  const zip=await JSZip.loadAsync(readFileSync(source));
  assert.ok(zip.file('metadata/000001.json')&&zip.file('SHA256SUMS.txt')&&zip.file('README.txt'));
  assert.ok(zip.file('resources/'+sha(original)+'.svg'));
  zip.file('versions/000001.md','changed');
  writeFileSync(source,await zip.generateAsync({type:'nodebuffer'}));
  await assert.rejects(run('importPreview',{source}));
});
test('move preserves identity, deletion detaches the old file and does not overwrite a replacement',async t=>{
  const {dir,file,store,run}=setup(t);
  const id=await run('enable'),to=path.join(dir,'b.md');
  renameSync(file,to);await run('relocate',{to});
  assert.equal(store.find(to).id,id);
  await run('trash',{path:to});
  assert.equal(store.find(to),undefined);
  const version=store.versions(id)[0].id;
  await assert.rejects(run('revive',{id,version}));
  assert.ok(existsSync(to));
});
test('block restore retains the untouched edits and newline boundaries',()=>{
  const a='标题\nx\nb\n结尾\n',b='title\nx\nb\nend';
  const {blocks}=compare(a,b);
  assert.equal(restoreBlocks(a,b,blocks.slice(0,1)),'标题\nx\nb\nend');
  assert.equal(restoreBlocks(a,b,blocks),a);
  assert.equal(compare('A B','AB',true).blocks.length,0);
  for(const left of ['','x','\nx','abc\n','a\n\nb']) for(const right of ['a\nb','\n','','a\nb\nc\n']) {
    assert.equal(restoreBlocks(left,right,compare(left,right).blocks),left);
  }
});

test('draft recovery, external changes, paused manual records, save as and quota isolation',async t=>{
  const {dir,file,store,run}=setup(t);
  const id=await run('enable',{name:'V3.9'});
  const draft=await run('record',{kind:'draft',text:'edited'});
  writeFileSync(file,'external');
  await run('poll');
  assert.equal(store.versions(id)[0].kind,'external');
  assert.equal(store.doc(id).pending,draft.id);
  const count=store.versions(id).length;
  await run('poll');await run('record',{kind:'save',text:'external'});
  assert.equal(store.versions(id).length,count);
  assert.ok(!store.doc(id).pending);
  await run('state',{state:'paused'});
  assert.ok(await run('record',{kind:'manual',text:'draft only'}));
  await run('state',{state:'active'});
  const to=path.join(dir,'new.md');
  writeFileSync(to,'draft only');
  const copy=await run('clone',{to});
  assert.notEqual(copy,id);
  assert.equal(store.versions(copy).length,store.versions(id).length+1);
  await run('settings',{options:{quota:1}});
  const {randomBytes}=await import('node:crypto');
  await assert.rejects(run('record',{kind:'ai',text:randomBytes(1100000).toString('base64')}),/历史空间不足/);
  assert.match(store.doc(id).error,/历史空间不足/);
  assert.equal(readFileSync(file,'utf8'),'external');
  await assert.rejects(run('restore',{version:draft.id,current:'text',revision:'stale'}),/文件内容已变化/);
});
test('restoring an old version protects the current image before overwrite',async t=>{
  const {dir,file,store,run}=setup(t);
  const svg=path.join(dir,'plot.svg'),text='![plot](plot.svg)';
  writeFileSync(file,text);writeFileSync(svg,'<svg>old</svg>');
  const id=await run('enable'),version=store.versions(id)[0].id;
  writeFileSync(svg,'<svg>new</svg>');
  const partial='replaced paragraph\n\n'+text;
  assert.equal(await run('restore',{id,version,current:text,partial,revision:sha(text),mode:'copy'}),partial);
  assert.equal(readFileSync(svg,'utf8'),'<svg>new</svg>');
  await run('restore',{id,version,current:text,revision:sha(text),mode:'overwrite'});
  assert.equal(readFileSync(svg,'utf8'),'<svg>old</svg>');
  const current=store.versions(id)[0];
  assert.equal(current.kind,'before');
  assert.equal(store.load(current.images[0].hash).toString(),'<svg>new</svg>');
});
test('pending drafts survive restart until explicitly dismissed and a new file at the missing path requires confirmation',async t=>{
  const {dir,file,store,run}=setup(t);
  const id=await run('enable',{name:'V1.0'});
  const v=await run('record',{kind:'draft',text:'recover after crash'});
  store.db.close();
  const reopened=new HistoryStore(path.join(dir,'lib'));
  store.db=reopened.db;
  assert.equal(reopened.doc(id).pending,v.id);
  assert.equal(reopened.text(v.hash),'recover after crash');
  await reopened.run('dismiss',{id});
  assert.ok(!store.doc(id).pending);
  renameSync(file,path.join(dir,'lib','old.md'));
  await run('poll');
  assert.ok(store.doc(id).missing);
  writeFileSync(file,'new file');
  await run('poll');
  assert.ok(store.doc(id).missing);
  assert.equal(store.versions(id).length,2);
  await run('check',{confirmed:true});
  assert.ok(!store.doc(id).missing);
  assert.equal(store.versions(id)[0].kind,'external');
  assert.equal(readFileSync(file,'utf8'),'new file');
});
test('age-based cleanup retains checkpoints, starred records, restore protection and shared resources',async t=>{
  const {dir,file,store,run}=setup(t);
  const image='<svg>shared</svg>';
  writeFileSync(path.join(dir,'pic.svg'),image);
  const id=await run('enable',{name:'V1.0'});
  await run('settings',{id,options:{merge:0}});
  for(const [index,kind] of ['save','save','save','ai','save'].entries()) {
    const text=String(index)+' ![plot](pic.svg)';
    writeFileSync(file,text);
    await run('record',{kind,text,star:index===2});
  }
  const now=Date.now();
  for(const v of store.versions(id)) {
    v.time=now-(v.seq===4?100:2)*86400000;
    store.putVersion(store.doc(id),v);
  }
  assert.equal(await run('cleanup',{id,preview:true}),1);
  assert.equal(store.versions(id).length,6);
  await run('cleanup',{id});
  assert.deepEqual(store.versions(id).map(v=>v.seq),[6,5,4,3,1]);
  const to=path.join(dir,'copy.md');
  writeFileSync(to,readFileSync(file));
  const copy=await run('clone',{to});
  await run('remove',{id});
  assert.equal(store.load(sha(image)).toString(),image);
  await run('remove',{id:copy});
  assert.ok(!existsSync(path.join(store.resources,sha(image))));
});

test('a unique same-folder rename follows file identity and content, never a copied file',async t=>{
  const {dir,file,store,run}=setup(t);
  const id=await run('enable',{name:'V1.0'});
  const renamed=path.join(dir,'renamed.md');
  writeFileSync(path.join(dir,'copy.md'),readFileSync(file));
  renameSync(file,renamed);
  await run('poll');
  assert.equal(store.doc(id).path,renamed);
  assert.equal(store.doc(id).paths[0].path,file);
  assert.ok(!store.doc(id).missing);
  renameSync(renamed,path.join(dir,'lib','outside.md'));
  await run('poll');
  assert.ok(store.doc(id).missing);
  assert.equal(store.versions(id).length,1);
});

test('storage separates drafts and trash and charges shared bytes only once',async t=>{
  const {dir,file,store,run}=setup(t);
  const text='![a](shared.svg)',image='<svg>diagram</svg>';
  writeFileSync(path.join(dir,'shared.svg'),image);
  writeFileSync(file,text);
  const id=await run('enable',{name:'Product',star:true});
  const to=path.join(dir,'other.md');
  writeFileSync(to,text);
  const second=await run('enable',{path:to});
  const draft=await run('record',{kind:'draft',text:'unsaved'});
  await run('record',{id:second,kind:'manual',text:'protected',name:'M1'});
  await run('record',{id:second,kind:'save',text:'ordinary'});
  await run('trash',{path:to});
  const {docs,breakdown,total}=await run('list');
  assert.equal(breakdown.images,Buffer.byteLength(image));
  assert.ok(breakdown.history>0&&breakdown.drafts>0&&breakdown.trash>0);
  assert.equal(Object.values(breakdown).reduce((a,b)=>a+b),total);
  assert.equal(docs.find(d=>d.id===id).unique,breakdown.drafts);
  assert.equal(docs.find(d=>d.id===second).unique,breakdown.trash);
  await run('cleanup',{scope:'ordinary',before:Date.now()+1});
  assert.equal(store.versions(second).length,3);
  await run('cleanup',{scope:'trash'});
  assert.deepEqual(store.versions(second).map(v=>v.name),['M1']);
  await run('cleanup',{scope:'trash',includeProtected:true});
  assert.equal(store.list().breakdown.trash,0);
  await run('deleteVersion',{id,version:draft.id});
  assert.equal(store.doc(id).pending,null);
  await assert.rejects(run('deleteVersion',{id,version:store.versions(id)[0].id}),/至少保留/);
});

test('turning off change detection does not disable local image snapshots',async t=>{
  const {dir,file,store,run}=setup(t);
  const pic=path.join(dir,'shared.svg'),text='![diagram](shared.svg)';
  writeFileSync(pic,'<svg>before</svg>');writeFileSync(file,text);
  await run('settings',{options:{save:false,watchImages:false,images:false}});
  const id=await run('enable');
  await run('poll');
  writeFileSync(pic,'<svg>after</svg>');
  await run('poll');
  writeFileSync(file,text+' edited');
  await run('record',{kind:'save',text:text+' edited'});
  await run('poll');
  assert.equal(store.versions(id).length,1);
  await run('record',{kind:'manual',text});
  const [a,b]=store.versions(id);
  assert.ok(a.images[0].hash&&b.images[0].hash);
  assert.notEqual(a.images[0].hash,b.images[0].hash);
});

test('restore validates all resources before writing and supports individual image decisions',async t=>{
  const {dir,file,store,run}=setup(t);
  const names=['one.svg','two.svg','three.svg'];
  const text=names.map(n=>'![]('+n+')').join('\n');
  const fileFor=n=>path.join(dir,n);
  writeFileSync(file,text);
  for(const n of names)writeFileSync(fileFor(n),'<svg>old '+n+'</svg>');
  const id=await run('enable');
  const v=store.versions(id)[0];
  for(const n of names)writeFileSync(fileFor(n),'<svg>new '+n+'</svg>');
  const params={id,version:v.id,current:text,revision:sha(text),mode:'copy',
    decisions:names.map((src,i)=>({src,hash:sha(readFileSync(fileFor(src))),mode:['overwrite','keep','copy'][i]}))};
  const damaged=path.join(store.resources,v.images[2].hash),original=readFileSync(damaged);
  writeFileSync(damaged,'broken');
  await assert.rejects(run('restore',params),/校验失败/);
  assert.match(readFileSync(fileFor(names[0]),'utf8'),/new/);
  writeFileSync(damaged,original);
  const restored=await run('restore',params);
  assert.match(readFileSync(fileFor(names[0]),'utf8'),/old/);
  assert.match(readFileSync(fileFor(names[1]),'utf8'),/new/);
  assert.match(readFileSync(fileFor(names[2]),'utf8'),/new/);
  assert.match(restored,/one\.svg[\s\S]*two\.svg[\s\S]*\.assets\//);
  await assert.rejects(run('restore',params),/已变化/);
});

test('legacy schema 1 history backups still import without modifying an existing file',async t=>{
  const {dir,file,store,run}=setup(t);
  const id=await run('enable',{name:'V1.0'});
  const versions=store.versions(id);
  const zip=new JSZip(),source=path.join(dir,'previous.zip');
  const json=JSON.stringify({format:'Lulu MD',schema:1,id,created:Date.now(),title:'previous.md',versions});
  zip.file('manifest.json',json);zip.file('manifest.sha256',sha(json));
  zip.file('versions/1.md',readFileSync(file));
  writeFileSync(source,await zip.generateAsync({type:'nodebuffer'}));
  const {digest}=await run('importPreview',{source});
  const target=path.join(dir,'imported.md');
  await run('import',{digest,source,target});
  assert.equal(readFileSync(target,'utf8'),readFileSync(file,'utf8'));
});

test('large histories, long Markdown and on-demand access to a hundred images',async t=>{
  const {dir,file,store,run}=setup(t);
  const id=await run('enable');
  const names=Array.from({length:100},(_,i)=>'plot'+i+'.svg');
  for(const name of names)writeFileSync(path.join(dir,name),'<svg>'+name+'</svg>');
  const text='文'.repeat(100000)+'\n\n'+names.map(n=>'![]('+n+')').join('\n');
  const updated='字'+text.slice(1);
  const diff=compare(text,updated);
  assert.equal(restoreBlocks(text,updated,diff.blocks),text);
  assert.equal(diff.inserted,1);assert.equal(diff.deleted,1);
  const d=store.doc(id);
  store.tx(()=>{
    for(let n=2;n<1000;n++)store.append(d,'entry '+n,{kind:'manual',force:true});
  });
  const v=await run('record',{kind:'manual',text});
  assert.equal((await run('versions',{id})).length,1000);
  const listing=await run('list');
  assert.equal(listing.docs[0].pictures,100);
  const meta=await run('detail',{id,version:v.id,metadata:true});
  assert.ok(meta.images.every(i=>!i.url));
  const {src,hash}=meta.images.at(-1);
  assert.match((await run('currentMedia',{id,src,hash})).url,/^data:image/);
  writeFileSync(path.join(dir,src),'<svg>replacement</svg>');
  await assert.rejects(run('currentMedia',{id,src,hash}),/已变化/);
  assert.match((await run('media',{id,version:v.id,hash})).url,/^data:image/);
});

test('first edits are opt-in, deduplicated and preserve the pre-save contents and images',async t=>{
  const {dir,file,store,run}=setup(t);
  const before='\uFEFF正文 ![x](a.svg)\r\n';
  writeFileSync(file,before);writeFileSync(path.join(dir,'a.svg'),'<svg>one</svg>');
  const edit={text:before,revision:sha(before)};
  assert.equal(store.config.scope,'manual');
  assert.equal(await run('firstEdit',edit),undefined);
  await run('settings',{options:{scope:'all'}});
  await run('poll');
  assert.equal(store.docs().length,0);
  writeFileSync(file,'saved immediately');
  const id=await run('firstEdit',edit);
  await run('firstEdit',edit);
  assert.equal(store.versions(id).length,1);
  const snapshot=store.versions(id)[0];
  assert.equal(store.text(snapshot.hash),before);
  assert.equal(snapshot.images[0].hash,sha('<svg>one</svg>'));
  await run('record',{kind:'save',text:'saved immediately'});
  assert.equal(store.versions(id).length,2);
  await run('settings',{options:{scope:'manual'}});
  assert.equal(store.list().docs[0].blocked,'scope');
  await run('record',{kind:'draft',text:'hidden'});
  assert.equal(store.versions(id).length,2);
  await run('state',{state:'active'});
  assert.ok(await run('record',{kind:'draft',text:'manual draft'}));
});

test('workspace scope respects directory boundaries, unmount and explicitly enabled files',async t=>{
  const {dir,file,store,run}=setup(t);
  const {mkdirSync}=await import('node:fs');
  const root=path.join(dir,'notes'),other=path.join(dir,'notes-backup');
  mkdirSync(root);mkdirSync(other);
  const a=path.join(root,'a.mdx'),b=path.join(other,'b.markdown');
  writeFileSync(a,'same');writeFileSync(b,'same');
  const manual=await run('enable');
  await run('settings',{options:{scope:'workspaces',roots:[root]}});
  const edit=path=>run('firstEdit',{path,text:'same',revision:sha('same')});
  assert.equal(await edit(b),undefined);
  const auto=await edit(a);
  assert.ok(auto);
  const moved=path.join(other,'moved.md');
  renameSync(a,moved);await run('relocate',{path:a,to:moved});
  assert.equal(store.list().docs.find(d=>d.id===auto).blocked,'scope');
  await run('settings',{options:{roots:[root,other]}});
  assert.ok(!store.list().docs.find(d=>d.id===auto).blocked);
  await run('unmount',{path:other});
  assert.equal(store.list().docs.find(d=>d.id===auto).blocked,'scope');
  assert.ok(!store.list().docs.find(d=>d.id===manual).blocked);
  assert.equal(store.doc(manual).path,file);
});

test('global off and exclusions prevent recording through all writers without backfilling',async t=>{
  const {dir,file,store,run}=setup(t);
  const id=await run('enable',{name:'retained'});
  await run('settings',{options:{scope:'off'}});
  for(const kind of ['save','draft','manual','ai','diagram','restore'])assert.equal(await run('record',{kind,text:'private'}),undefined);
  await assert.rejects(run('enable'),/记录范围/);
  await assert.rejects(run('restore',{id,version:store.versions(id)[0].id}),/记录范围/);
  writeFileSync(file,'no history');
  await run('poll');await run('settings',{options:{scope:'all'}});await run('poll');
  assert.equal(store.versions(id).length,1);
  await run('exclude',{on:true});
  writeFileSync(file,'still private');
  await run('poll');await run('record',{kind:'ai',text:'private'});
  await run('settings',{options:{scope:'manual'}});await run('settings',{options:{scope:'all'}});
  assert.equal(store.versions(id).length,1);
  await run('remove',{id,exclude:true});
  const to=path.join(dir,'private.md');
  renameSync(file,to);await run('relocate',{to});
  store.db.close();
  const reopened=new HistoryStore(path.join(dir,'lib'));
  store.db=reopened.db;
  assert.equal(reopened.config.scope,'all');
  assert.deepEqual(reopened.list().excluded,[to]);
  assert.equal(await reopened.run('firstEdit',{path:to,text:'private'}),undefined);
  assert.equal(await reopened.run('record',{path:to,text:'private',kind:'diagram'}),undefined);
  assert.equal(reopened.docs().length,0);
  await reopened.run('exclude',{path:to,on:false});
  await reopened.run('record',{path:to,text:'start',kind:'ai'});
  assert.deepEqual(reopened.versions(reopened.find(to).id).map(v=>v.kind),['ai','initial']);
});

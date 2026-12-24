// Run with node --test scripts/test-core.mjs. No real workspace or app profile.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import MarkdownIt from 'markdown-it';
import {readDocument, replaceFile, writeDocument} from '../src/main/document-io.js';
import {markdownToPreviewHtml} from '../src/editor/markdown.js';
import {markdownEdit} from '../src/editor/markdown-commands.js';
import {searchFiles} from '../src/main/search-files.js';
import {bounded} from '../src/shared/render-timeout.js';
import {estimateTokens,priceFor,readReview,resolveIssue} from '../src/shared/ai-editing.js';

test('Review edits require exact non-overlapping matches and track accepted offsets',()=>{
  const source = 'same same\nsame\n🍒 text';
  const make = (line,original,replacement) => ({line,original,replacement,reason:'test'});
  const data = {issues:[make(1,'same','x'),make(2,'same','longer'),make(2,'ame',''),make(9,'text','🌲')]};
  const items = readReview('```json\n'+JSON.stringify(data)+'\n```',source);
  assert.deepEqual(items.map(i=>i.range?.from),[undefined,10,undefined,18]);
  const updated = resolveIssue(items,items[1],true);
  assert.equal(updated[3].range.from,20);
  assert.equal(updated[1].state,'applied');
  assert.equal(readReview('invalid',source),null);
  assert.equal(readReview('{"issues":[{}]}',source),null);
  assert.deepEqual(readReview('{"issues":[]}',source),[]);
});

test('AI estimates never infer provider prices',()=>{
  const usage = {input:100,output:20};
  assert.equal(estimateTokens('你好abcd'),3);
  assert.equal(priceFor(usage,{inputPrice:1}),'');
  assert.equal(priceFor(usage,{inputPrice:1,outputPrice:2}),'$0.000140');
  assert.equal(priceFor(usage,{inputPrice:0,outputPrice:0}),'$0.000000');
});

async function folder(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'lulu-document-test-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  return dir;
}

test('Concurrent saves, external deletion and failed writes preserve existing data',async t=>{
  const dir=await folder(t);
  const file=path.join(dir,'保存 1.md');
  await fs.writeFile(file,'original');
  const {revision}=await readDocument(file);
  const [a,b]=await Promise.all([writeDocument(file,'A',revision),writeDocument(file,'B',revision)]);
  assert.equal(a.ok,true);
  assert.equal(b.conflict,true);
  assert.equal(b.revision,a.revision);
  assert.equal(await fs.readFile(file,'utf8'),'A');
  await assert.rejects(replaceFile(file,{}));
  assert.equal(await fs.readFile(file,'utf8'),'A');
  assert.deepEqual(await fs.readdir(dir),['保存 1.md']);
  await fs.unlink(file);
  const deleted=await writeDocument(file,'C',a.revision);
  assert.deepEqual(deleted,{ok:false,conflict:true,revision:null});
  assert.deepEqual(await fs.readdir(dir),[]);
  assert.equal((await writeDocument(file,'C',deleted.revision)).ok,true);
  assert.equal(await fs.readFile(file,'utf8'),'C');
});

test('Binary or undecodable documents never become lossy UTF-8 buffers',async t=>{
  const file=path.join(await folder(t),'bad.md');
  for(const data of [[0,1,2],[0xf0,0x8f,0x11]]) {
    await fs.writeFile(file,Buffer.from(data));
    await assert.rejects(readDocument(file),/UTF-8/);
  }
});

test('Unresponsive render jobs have a deadline without hiding genuine errors',async()=>{
  assert.equal(await bounded(Promise.resolve('done'),100),'done');
  await assert.rejects(bounded(new Promise(()=>{}),10),{code:'RENDER_TIMEOUT'});
  await assert.rejects(bounded(Promise.reject(Error('fixture')),100),/fixture/);
});

test('Preview keeps first table row, code literals and escaped punctuation',()=>{
  const html=markdownToPreviewHtml('| Col |\n| --- |\n| First row |\n| Next row |\n\n```html\n<div>code</div>\n```');
  assert.match(html,/First row/);
  assert.match(html,/&lt;div&gt;code&lt;\/div&gt;/);
  assert.match(markdownToPreviewHtml('[a](note.md "title")'),/title="title"/);
});

test('Toolbar code blocks safely wrap embedded backticks and recognize longer closing fences',()=>{
  const body='a\n```\nb';
  const edit=markdownEdit(body,0,body.length,'code');
  const text=edit.changes.insert;
  const tokens=new MarkdownIt().parse(text,{});
  assert.equal(tokens.length,1);
  assert.equal(tokens[0].content,body+'\n');
  assert.equal(text.slice(edit.selection.anchor,edit.selection.head),body);
  const outer='  ~~~js\n  a()\n  ~~~~  ';
  const unwrapped=markdownEdit(outer,11,11,'code');
  assert.equal(unwrapped.changes.insert,'  a()');
});

test('Search matches the same logical offsets in UTF-8 BOM / CRLF files as in editor buffers',async t=>{
  const dir=await folder(t);
  const file=path.join(dir,'windows.md');
  await fs.writeFile(file,'\ufeffFirst\r\nSecond');
  const query={query:'Second',mode:'content',roots:[dir]};
  const disk=await searchFiles(query);
  const memory=await searchFiles({...query,buffers:[{path:file,content:'First\nSecond'}]});
  assert.deepEqual(disk,memory);
});

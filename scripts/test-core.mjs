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
import {createServer} from 'node:http';
import {setTimeout as wait} from 'node:timers/promises';
import {requestAI} from '../src/main/ai-client.js';
import {answerStream} from '../src/main/ai-stream.js';
import {effortOptions,ollamaLevels} from '../src/shared/ai-effort.js';

test('Reasoning controls keep defaults and use only supported provider options',()=>{
  assert.deepEqual(effortOptions('compatible',''),{});
  assert.deepEqual(effortOptions('compatible','off'),{});
  assert.deepEqual(effortOptions('compatible','xhigh'),{reasoning_effort:'xhigh'});
  assert.deepEqual(effortOptions('ollama','off'),{think:false});
  assert.deepEqual(effortOptions('ollama','on'),{think:true});
  assert.deepEqual(effortOptions('ollama','high'),{think:'high'});
  assert.deepEqual(effortOptions('ollama','unexpected'),{});
  assert.deepEqual(ollamaLevels(),[]);
  assert.deepEqual(ollamaLevels({values:['high']}),[]);
  assert.deepEqual(ollamaLevels({values:[true,false]}),['off','on']);
  assert.deepEqual(ollamaLevels({values:['high','low','invalid','medium']}),['low','medium','high']);
});

test('Leading think tags may split at any character, but literal Markdown remains intact',()=>{
  const body = ' \n<THINK>片段一 < 2</think>\n<think>片段二</think>\n答案 `<think>`';
  for (let cut=0;cut<=body.length;cut++) {
    const parts = {answer:'',thinking:''};
    const stream = answerStream((text,part) => {parts[part] += text;});
    for (const content of [body.slice(0,cut),body.slice(cut)]) stream.push({content});
    assert.ok(stream.end());
    assert.deepEqual(parts,{thinking:'片段一 < 2片段二',answer:'答案 `<think>`'});
  }
  const parts = {answer:'',thinking:''};
  const stream = answerStream((text,part) => {parts[part] += text;});
  stream.push({content:[{type:'thinking',thinking:'状态'},{type:'text',text:'结果'}]});
  assert.ok(stream.end());
  assert.deepEqual(parts,{answer:'结果',thinking:'状态'});
});

test('Completion reserves answer tokens, retries once and never inserts reasoning or duplicates a cancelled request',async t=>{
  const calls = [];
  const server = createServer(async (req,res) => {
    let data = '';
    for await (const piece of req) data += piece;
    const body = JSON.parse(data);
    calls.push(body);
    const fail = code => { res.writeHead(code); res.end(); };
    if (body.model === 'strict' && body.reasoning_budget_tokens != null) return fail(422);
    if (body.model === 'denied') return fail(401);
    if (body.model === 'cancel') return;
    if (req.url === '/api/chat') return res.end(JSON.stringify({message:{content:'原生'},done:true})+'\n');
    const only = body.model === 'stuck' || body.model === 'retry' && body.max_tokens < 512;
    const delta = only ? {reasoning_content:'thinking'} : {content:'<think>hidden</think>补全'};
    res.end('data: '+JSON.stringify({choices:[{delta,finish_reason:only?'length':'stop'}],
      usage:{prompt_tokens:4,completion_tokens:5}})+'\n\n');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();});
  const endpoint = 'http://127.0.0.1:'+server.address().port;
  const output = [];
  const controller = new AbortController();
  const ask = (model,kind='compatible') => requestAI({endpoint,model,kind},'complete',[],controller.signal,
    (text,part)=>output.push([text,part]));
  assert.deepEqual(await ask('retry'),{input:8,output:10});
  assert.equal(calls.length,2);
  assert.equal(calls[0].reasoning_budget_tokens,32);
  assert.ok(calls[1].max_tokens > calls[0].max_tokens);
  await ask('strict');
  assert.equal(calls.at(-1).reasoning_budget_tokens,undefined);
  await ask('local','ollama');
  assert.equal(calls.at(-1).think,false);
  assert.ok(calls.at(-1).options.num_predict>96);
  await assert.rejects(ask('stuck'),/只返回了思考/);
  assert.equal(calls.filter(c=>c.model==='stuck').length,2);
  await assert.rejects(ask('denied'),/认证失败/);
  assert.equal(calls.filter(c=>c.model==='denied').length,1);
  const cancelled=ask('cancel');
  await wait(20);
  controller.abort();
  await assert.rejects(cancelled,/已停止/);
  assert.deepEqual(output,[['补全','answer'],['补全','answer'],['原生','answer']]);
});

test('AI deadlines follow actual model output, including reasoning, and distinguish a gateway timeout',async t=>{
  const server = createServer(async (req,res) => {
    req.resume();
    if (req.url.startsWith('/gateway/')) {res.writeHead(504); res.end('private'); return;}
    if (req.url.startsWith('/headers/')) return;
    if (req.url.startsWith('/json/')) {
      res.writeHead(200,{'content-type':'application/json'});
      return res.end(JSON.stringify({choices:[{message:{reasoning:'摘要',content:'正文'}}]}));
    }
    res.writeHead(200,{'content-type':'text/event-stream'});
    const delta = data => res.write('data: '+JSON.stringify({choices:[{delta:data}]})+'\n\n');
    if (req.url.startsWith('/quiet/')) {
      res.write(': ping\n\n');
      delta({role:'assistant',content:''});
      const heartbeat = setInterval(()=>res.write(': ping\n\n'),30);
      res.once('close',()=>clearInterval(heartbeat));
      return;
    }
    if (req.url.startsWith('/reason/')) return delta({thinking:'阶段一'});
    if (req.url.startsWith('/answer/')) return delta({content:'未完成'});
    if (req.url.startsWith('/unclosed/')) {
      delta({content:'<think>只有思考'});
      return res.end('data: [DONE]\n\n');
    }
    if (req.url.startsWith('/limit/')) {
      delta({reasoning_content:'阶段一'});
      return res.end('data: {"choices":[{"finish_reason":"length"}]}\n\n');
    }
    for (let i=0;i<6;i++) {
      delta({reasoning_content:'片段'});
      await wait(85);
    }
    delta({content:'最终回复'});
    res.end('data: [DONE]\n\n');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();});
  const parts = {answer:'',thinking:''};
  const request = (name,signal=new AbortController().signal) => requestAI({
    endpoint:'http://127.0.0.1:'+server.address().port+'/'+name,model:'demo',kind:'compatible',
    firstSeconds:.32,idleSeconds:.3,
  },'chat',[{role:'user',content:'测'.repeat(57011)}],signal,(text,part)=>{parts[part] += text;});
  await request('long');
  assert.deepEqual(parts,{answer:'最终回复',thinking:'片段'.repeat(6)});
  await request('json');
  assert.deepEqual(parts,{answer:'最终回复正文',thinking:'片段'.repeat(6)+'摘要'});
  await assert.rejects(request('headers'),/仍未收到模型输出/);
  await assert.rejects(request('quiet'),/仍未收到模型输出/);
  await assert.rejects(request('reason'),/思考中断/);
  await assert.rejects(request('answer'),/生成中断/);
  await assert.rejects(request('unclosed'),/只返回了思考/);
  await assert.rejects(request('limit'),/输出已达上限/);
  await assert.rejects(request('gateway'),error=>error.params.status===504 && !error.message.includes('private'));
  await assert.rejects(request('reason',AbortSignal.timeout(60)),/已停止/);
});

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

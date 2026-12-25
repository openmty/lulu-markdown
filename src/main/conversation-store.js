import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {isPrivate,persisted,relocateRecord,shouldRemove} from '../shared/conversations.js';

const hash=data=>createHash('sha256').update(data).digest('hex');
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id);
function assert(ok) {if(!ok)throw Error('备份密码错误或文件损坏');}
function validateTurn(turn,alternative=false) {
  assert(turn&&validId(turn.id)&&typeof turn.question==='string'&&typeof turn.answer==='string');
  // The view may render freshly computed math HTML. A backup must never supply
  // HTML, an editor target, a regeneration request or a pending edit.
  for(const key of ['math','spec','issues','target'])assert(turn[key]==null);
  for(const key of ['notice','code','model','endpoint'])assert(turn[key]==null||typeof turn[key]==='string');
  if(turn.activity)assert(['thought','reply'].every(k=>turn.activity[k]==null||typeof turn.activity[k]==='string'));
  if(turn.files)assert(Array.isArray(turn.files)&&turn.files.every(f=>f&&typeof f.name==='string'&&
    (f.path==null||typeof f.path==='string')&&(f.content==null||typeof f.content==='string')&&
    (!f.url||typeof f.url==='string'&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(f.url))));
  if(turn.refs)assert(Array.isArray(turn.refs)&&turn.refs.every(f=>f&&typeof f.file==='string'&&typeof f.name==='string'));
  if(turn.memory)assert(Array.isArray(turn.memory)&&turn.memory.every(validId));
  if(turn.alternatives) {
    assert(!alternative&&Array.isArray(turn.alternatives));
    for(const v of turn.alternatives)validateTurn(v,true);
  }
}
export function checkRecord(row) {
  assert(row&&validId(row.id)&&Number.isSafeInteger(row.updated));
  for(const key of ['link','source','parent','model','profileId','endpoint'])assert(row[key]==null||typeof row[key]==='string');
  if(row.turns) {
    assert(['free','document','workspace'].includes(row.type)&&typeof row.title==='string'&&Array.isArray(row.turns));
    assert(!row.summary||typeof row.summary.text==='string');
    assert(!row.events||Array.isArray(row.events)&&row.events.every(e=>e&&typeof e==='object'));
    for(const t of row.turns)validateTurn(t);
  } else {
    assert(typeof row.text==='string'&&row.text.length<=2000&&['session','document','workspace','global'].includes(row.scope));
    assert(!row.models||Array.isArray(row.models)&&row.models.every(m=>typeof m==='string'));
  }
  return row;
}
export function legacySessions(groups) {
  return groups.map(group=>{
    const id='legacy-'+hash(JSON.stringify([group.id,group.endpoint,group.model,group.turns.map(t=>[t.question,t.answer])]));
    return {id,type:'free',link:'',title:group.turns[0]?.question.slice(0,40)||group.model,model:group.model,
      kind:group.kind,profileId:group.id,endpoint:group.endpoint,created:Date.now(),updated:Date.now(),imported:true,
      turns:group.turns.map(({question,answer},i)=>({question,answer,id:id+'-'+i,model:group.model,endpoint:group.endpoint}))};
  });
}

// The encrypted payload includes its row id. SQLite contains no clear text
// titles, file paths, prompts, attachment names or search terms.
export class ConversationStore {
  constructor(dir,codec) {
    this.file=path.join(dir,'conversations.sqlite');
    this.codec=codec;
    this.queue=Promise.resolve();
  }
  run(fn) {
    const result=this.queue.then(async()=>{
      if(!this.db) {
        this.db=new DatabaseSync(this.file);
        this.db.exec('PRAGMA secure_delete=ON;CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,data BLOB);');
      }
      return fn();
    });
    this.queue=result.catch(()=>{});
    return result;
  }
  async read() {
    const all=[],sizes={};
    for(const {id,data} of this.db.prepare('SELECT * FROM records').iterate()) {
      const decoded=await this.codec.decrypt(Buffer.from(data));
      const value=JSON.parse(gunzipSync(Buffer.from(decoded,'base64')).toString());
      assert(id===value.id);
      all.push(checkRecord(value));sizes[id]=data.length;
    }
    return {all,sizes};
  }
  async write(rows,removed,quota,commit) {
    const encrypted=[];
    for(const row of rows) {
      const zipped=gzipSync(JSON.stringify(checkRecord(row))).toString('base64');
      encrypted.push([row.id,await this.codec.encrypt(zipped)]);
    }
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const drop=this.db.prepare('DELETE FROM records WHERE id=?');
      for(const id of removed)drop.run(id);
      const save=this.db.prepare('INSERT OR REPLACE INTO records VALUES(?,?)');
      for(const [id,data] of encrypted)save.run(id,data);
      if(encrypted.length&&this.db.prepare('SELECT sum(length(data)) n FROM records').get().n>quota*1024**2)
        throw Error('对话空间不足，请清理或提高上限');
      await commit?.();
      this.db.exec('COMMIT');
      return Object.fromEntries(encrypted.map(([id,data])=>[id,data.length]));
    }catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  list(p) {
    return this.run(async()=>{
      const {all,sizes}=await this.read();
      const expired=new Set(all.filter(s=>s.turns&&shouldRemove(s,p)).map(s=>s.id));
      for(const item of all)if(item.scope==='session'&&expired.has(item.link))expired.add(item.id);
      for(const id of expired)delete sizes[id];
      if(expired.size)await this.write([],expired,p.quota);
      return {all:all.filter(item=>!expired.has(item.id)),sizes};
    });
  }
  update({rows=[],removed=[]},config) {
    return this.run(()=>this.write(rows.filter(r=>!isPrivate(r)&&(!r.turns||config.remember||this.db.prepare("SELECT 1 FROM records WHERE id=?").get(r.id)))
      .map(r=>r.turns?persisted(r,config.options.keepThinking):r),removed,config.options.quota));
  }
  merge(rows,quota,commit,legacy=false,mapPath) {
    return this.run(async()=>{
      const {all}=await this.read();
      const byId=new Map(all.map(r=>[r.id,r]));
      const insert=[],ids=new Map(),relocated=new Map();
      // A prior chat-only import may already have stored this exact revision.
      // Keep its content, permissions and identity when files arrive later.
      function relink(old,item) {
        if(!mapPath||old.updated!==item.updated||!(old.imported||old.locked))return;
        const next=relocateRecord(old,mapPath);
        if(next!==old)relocated.set(old.id,next);
      }
      for(const raw of rows) {
        const item=checkRecord(raw);
        const old=byId.get(item.id);
        if(old&&(legacy||item.id.startsWith("legacy-")||old.updated===item.updated||old.original===item.id)){
          relink(old,item);continue;
        }
        const stable=old?hash(item.id+'-'+item.updated):item.id;
        if(byId.has(stable)){ids.set(item.id,stable);relink(byId.get(stable),item);continue;}
        ids.set(item.id,stable);
        const copy={...structuredClone(mapPath?relocateRecord(item,mapPath):item),id:stable,...(old?{original:item.id}:{})};
        if(copy.turns)copy.imported=true;
        else copy.locked=true;
        insert.push(copy);byId.set(stable,copy);
      }
      for(const row of insert) {
        if(row.scope==='session')row.link=ids.get(row.link)||row.link;
        if(row.source)row.source=ids.get(row.source)||row.source;
        if(row.parent)row.parent=ids.get(row.parent)||row.parent;
        for(const turn of row.turns||[])for(const answer of [turn,...turn.alternatives||[]]) {
          if(answer.memory)answer.memory=answer.memory.map(id=>ids.get(id)||id);
        }
      }
      await this.write([...insert,...relocated.values()],[],quota,commit);
      return insert.length;
    });
  }
}

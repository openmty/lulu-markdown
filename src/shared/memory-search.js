import {VectorBlocks,similarity} from './vector-blocks.js';
import {pathId,basename} from './conversations.js';
import {visible,profileItem,pinned,unpackVector,topic,normalize} from './memory.js';

function terms(s){
  const out=new Set();
  for(const [word] of s.toLowerCase().matchAll(/[a-z0-9_+#.-]+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu)){
    if(/^[a-z0-9]/.test(word))out.add(word);
    else if(word.length===1)out.add(word);
    else for(let i=1;i<word.length;i++)out.add(word.slice(i-1,i+1));
  }
  for(const generic of ['历史','带入','之前','上次','以前','讨论','内容','记忆','什么','如何','请问','the','what','how','last','time','was','is','a','an','to','and','in','of'])out.delete(generic);
  return out;
}
export class RecallIndex {
  rows=new Map();
  owner=new Map();
  postings=new Map();
  defaults=new Set();
  constructor(pool){
    this.pool=pool;
    this.vectorized=new VectorBlocks(!!pool);
  }
  queryId=0;
  remove(id){
    const entry=this.rows.get(id);
    if(!entry)return;
    for(const term of entry.words){
      const group=this.postings.get(term);
      group.delete(entry);
      if(!group.size)this.postings.delete(term);
    }
    this.defaults.delete(entry);
    this.vectorized.remove(entry);
    const source=entry.m.history?entry.m.source:id;
    const ids=this.owner.get(source);
    ids.delete(id);
    if(!ids.size)this.owner.delete(source);
    this.rows.delete(id);
  }
  update({drop=[],rows=[]}){
    for(const source of drop){
      for(const id of this.owner.get(source)||[])this.remove(id);
    }
    for(const {vec,...m} of rows){
      const source=m.history?m.source:m.id;
      this.remove(m.id);
      if(!this.owner.has(source))this.owner.set(source,new Set());
      this.owner.get(source).add(m.id);
      const words=terms(m.text);
      const entry={m,words,norm:1,memo:null,block:null,slot:-1,selected:0,key:vec?.key,
        project:pathId(m.project),name:m.project?normalize(basename(m.project)):'',topic:topic(m.text)};
      this.rows.set(m.id,entry);
      this.vectorized.add(entry,unpackVector(vec),vec?.data);
      if(!m.history&&(pinned(m)||profileItem(m)&&!m.style))this.defaults.add(entry);
      if(entry.topic)words.add('@'+entry.topic);
      if(m.project)for(const term of terms(basename(m.project)))words.add('#'+term);
      for(const term of words){
        if(!this.postings.has(term))this.postings.set(term,new Set());
        this.postings.get(term).add(entry);
      }
    }
  }
  candidates(words,category){
    const selected=new Set(this.defaults);
    const groups=[];
    for(const term of [...words,...Array.from(words,x=>'#'+x),'@'+category]){
      const group=this.postings.get(term);
      if(group)groups.push(group);
    }
    // Rare terms are more informative. Bound the cost of common bigrams.
    groups.sort((a,b)=>a.size-b.size);
    for(const group of groups){
      let n=0;
      for(const row of group){
        selected.add(row);
        if(++n>=5000)break;
      }
    }
    return selected;
  }
  search({scope,p,vector,key,threshold=.62,omit=[],limit=30}){
    if(!Number.isSafeInteger(limit)||limit<1)return {matches:[],ambiguous:false};
    const words=terms(scope.query),matches=[],skip=new Set(omit);
    const root=pathId(scope.project),now=Date.now(),query=normalize(scope.query);
    const recall=/之前|上次|当时|过去|以前|讨论|回顾|last time|previous|earlier/i.test(scope.query);
    const queryTopic=topic(scope.query);
    const projects=new Set();
    // Do not allocate a second set with every vector on each query.
    const selected=this.candidates(words,queryTopic);
    const q=vector&&Float32Array.from(vector),ticket=++this.queryId;
    const allowed=m=>(!skip.size||!skip.has(m.id))&&visible(m,scope,p,now)&&!(m.history&&p.cutoff&&m.updated<p.cutoff);
    const scoreEntry=(entry,sim)=>{
      const {m,words:set,key:space,project,topic:category}=entry;
      const same=!!project&&project===root;
      const named=!!project&&query.includes(entry.name);
      const stable=!m.history&&(profileItem(m)&&!m.style||pinned(m));
      if(project&&root&&!same&&!named&&(!profileItem(m)||m.history)&&!recall)return;
      let hits=0;
      for(const word of words)if(set.has(word))hits++;
      const lex=hits/Math.max(1,Math.min(set.size,words.size));
      const relevant=hits>=2||hits===1&&lex>.15&&(!m.history||query.length>4||words.size===1&&query.length===2)||queryTopic&&category===queryTopic;
      const semantic=sim>threshold;
      const compatible=q&&space===key&&entry.block?.width===q.length;
      if(!stable&&!semantic&&!(relevant&&(!compatible||p.memorySearch!=='semantic')))return;
      if(m.history&&(!query||!relevant&&!semantic))return;
      if(!stable&&project&&!root&&!named&&m.category===4)projects.add(project);
      const age=Math.max(0,(now-m.updated)/86400000);
      const score=(pinned(m)?3:0)+(stable?.43:0)+(same?.42:0)+(named?.6:0)+
        (!m.history&&!m.auto?.15:0)+(recall&&m.history?.42:0)+.12/(1+age/60)+
        (p.memorySearch==='semantic'&&vector?0:lex*.8)+sim;
      if(matches.length===limit){
        const last=matches[limit-1];
        if(score<last.score||score===last.score&&m.updated<=last.updated)return;
      }
      matches.push({...m,score,similarity:sim,lexical:lex});
      matches.sort((a,b)=>b.score-a.score||b.updated-a.updated);
      if(matches.length>limit)matches.pop();
    };
    for(const entry of selected){
      entry.selected=ticket;
      if(allowed(entry.m))scoreEntry(entry,q&&entry.key===key?similarity(entry,q,ticket):0);
    }
    const blocks=q&&this.vectorized.group(key,q.length);
    const eligible=entry=>entry.selected!==ticket&&allowed(entry.m);
    // The owning worker serializes updates while a parallel scan is in flight.
    if(this.pool&&blocks?.length>=128){
      return this.pool.scan(blocks,q,eligible,ticket,threshold,scoreEntry).then(()=>({matches,ambiguous:projects.size>1}));
    }
    for(const block of blocks||[]){
      for(const entry of block.entries){
        if(!eligible(entry))continue;
        const sim=similarity(entry,q,ticket);
        if(sim>threshold)scoreEntry(entry,sim);
      }
    }
    return {matches,ambiguous:projects.size>1};
  }
}
// Store signed bytes contiguously, grouped by model and dimension. A block is
// capped so adding vectors never requires copying the entire model's index.
export const CAPACITY=256;

export function similarity(entry,q,ticket) {
  const memo=entry.memo;
  if(memo&&memo.ticket===ticket)return memo.score;
  const score=dot(entry,q);
  if(memo){memo.ticket=ticket;memo.score=score;}
  return score;
}

function dot(entry,q) {
  const {block,slot,norm}=entry;
  if(!block||block.width!==q.length)return 0;
  return dotProduct(block.bytes,slot*q.length,q)/norm;
}

export function dotProduct(bytes,i,q) {
  let a=0,b=0,c=0,d=0,j=0;
  for(;j+7<q.length;j+=8,i+=8){
    a+=bytes[i]*q[j]+bytes[i+4]*q[j+4];
    b+=bytes[i+1]*q[j+1]+bytes[i+5]*q[j+5];
    c+=bytes[i+2]*q[j+2]+bytes[i+6]*q[j+6];
    d+=bytes[i+3]*q[j+3]+bytes[i+7]*q[j+7];
  }
  for(;j<q.length;j++,i++)a+=bytes[i]*q[j];
  return a+b+c+d;
}

export class VectorBlocks {
  #groups=new Map();
  // Branches and retries often contain identical passages. Detect exact
  // duplicates in a bounded ingestion window, without caching query text.
  #recent=new Map();
  size=0;
  constructor(shared=false) { this.shared=shared; }
  #allocate(length) {
    return new Int8Array(this.shared?new SharedArrayBuffer(length):length);
  }
  group(key,width){return this.#groups.get(key)?.get(width);}

  add(entry,vector,encoded) {
    const width=vector?.length;
    if(!width||!entry.key)return;
    const prior=this.#recent.get(encoded);
    if(prior&&prior.key===entry.key){
      entry.memo=prior.memo??={};
    }else{
      if(this.#recent.size===CAPACITY)this.#recent.clear();
      this.#recent.set(encoded,entry);
    }
    let models=this.#groups.get(entry.key);
    if(!models)this.#groups.set(entry.key,models=new Map());
    let blocks=models.get(width);
    if(!blocks)models.set(width,blocks=[]);
    let block=blocks.at(-1);
    if(!block||block.entries.length===CAPACITY){
      block={width,bytes:this.#allocate((blocks.length?CAPACITY:1)*width),entries:[]};
      blocks.push(block);
    }
    // A stale or imported model fingerprint may own just one vector.
    if((block.entries.length+1)*width>block.bytes.length){
      const bytes=this.#allocate(block.bytes.length*2);
      bytes.set(block.bytes);
      block.bytes=bytes;
    }
    let norm=0;
    for(let i=0;i<width;i++)norm+=vector[i]*vector[i];
    entry.norm=Math.sqrt(norm||1);
    entry.block=block;
    entry.slot=block.entries.length;
    block.entries.push(entry);
    block.bytes.set(vector,entry.slot*width);
    this.size++;
  }

  remove(entry) {
    if(!entry.block)return;
    this.#recent.clear();
    const {block,slot,key}=entry,{width}=block;
    const models=this.#groups.get(key),blocks=models.get(width);
    const last=blocks.at(-1),moved=last.entries.pop();
    if(moved!==entry){
      const start=moved.slot*width;
      block.bytes.set(last.bytes.subarray(start,start+width),slot*width);
      block.entries[slot]=moved;
      moved.block=block;
      moved.slot=slot;
    }
    last.bytes.fill(0,last.entries.length*width,(last.entries.length+1)*width);
    if(!last.entries.length)blocks.pop();
    if(!blocks.length)models.delete(width);
    if(!models.size)this.#groups.delete(key);
    entry.block=null;
    this.size--;
  }
}

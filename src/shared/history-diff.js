// Bound the dynamic-programming table. For large documents, anchor on a
// common unique line and recurse, falling back to a single replace block.
function matches(a,b) {
  const pairs=[];
  let budget=2400000;
  function walk(i,j,m,n,level) {
    while(i<m&&j<n&&a[i]===b[j]) pairs.push([i++,j++]);
    let tail=0;
    while(i<m&&j<n&&a[m-1]===b[n-1]) { m--;n--;tail++; }
    const cost=(m-i)*(n-j);
    if(cost&&cost<=budget) {
      budget-=cost;
      const w=n-j+1, table=new Uint32Array((m-i+1)*w);
      for(let x=m-1;x>=i;x--) for(let y=n-1;y>=j;y--) {
        const k=(x-i)*w+y-j;
        table[k]=a[x]===b[y]?table[k+w+1]+1:Math.max(table[k+w],table[k+1]);
      }
      for(let x=i,y=j;x<m&&y<n;) {
        const k=(x-i)*w+y-j;
        if(a[x]===b[y]) pairs.push([x++,y++]);
        else if(table[k+w]>=table[k+1]) x++;
        else y++;
      }
    } else if(cost&&level<18) {
      const map=new Map();
      for(let y=j;y<n;y++) map.set(b[y],map.has(b[y])?-1:y);
      let pos=-1;
      for(let x=i;x<m;x++) if(map.get(a[x])>=0&&(pos<0||Math.abs(x-(i+m)/2)<Math.abs(pos-(i+m)/2))) pos=x;
      if(pos>=0) {
        const pivot=map.get(a[pos]);
        walk(i,j,pos,pivot,level+1);
        pairs.push([pos,pivot]);
        walk(pos+1,pivot+1,m,n,level+1);
      }
    }
    while(tail-->0) pairs.push([m++,n++]);
  }
  walk(0,0,a.length,b.length,0);
  pairs.push([a.length,b.length]);
  return pairs;
}

export const normalize=text=>text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
export function compare(left,right,ignore=false) {
  const a=normalize(left).split('\n'), b=normalize(right).split('\n');
  const key=line=>ignore?line.replace(/\s+/gu,''):line;
  const blocks=[];
  let x=0,y=0,added=0,removed=0;
  for(const [i,j] of matches(a.map(key),b.map(key))) {
    if(i>x||j>y) {
      blocks.push({x,y,i,j});
      added+=j-y; removed+=i-x;
    }
    x=i+1; y=j+1;
  }
  const changes=characterChanges(a,b,blocks);
  return {blocks,added,removed,...changes};
}
function characterChanges(a,b,blocks) {
  let inserted=0,deleted=0;
  const length=s=>Array.from(s).length;
  for(const {x,y,i,j} of blocks) {
    const old=a.slice(x,i).join('\n'),next=b.slice(y,j).join('\n');
    const [minus,plus]=highlightPair(old,next,true);
    for(const [text,changed] of minus) if(changed)deleted+=length(text);
    for(const [text,changed] of plus) if(changed)inserted+=length(text);
    if(i===x&&b.length>j-y)inserted++;
    if(y===j&&a.length>i-x)deleted++;
  }
  return {inserted,deleted};
}
export function highlightPair(left,right,characters=false) {
  const tokens=text=>characters?Array.from(text):text.match(/[\p{Script=Han}]|[a-zA-Z0-9_]+|\s+|./gu)||[];
  if(left.length+right.length>4096) {
    let x=0,y=0;
    const n=Math.min(left.length,right.length);
    while(x<n&&left[x]===right[x])x++;
    while(y<n-x&&left.at(-1-y)===right.at(-1-y))y++;
    return [left,right].map(s=>[[s.slice(0,x),false],[s.slice(x,s.length-y),true],[s.slice(s.length-y),false]]);
  }
  const a=tokens(left),b=tokens(right);
  const groups=[[],[]];
  let x=0,y=0;
  for(const [i,j] of matches(a,b)) {
    if(i>x) groups[0].push([a.slice(x,i).join(''),true]);
    if(j>y) groups[1].push([b.slice(y,j).join(''),true]);
    if(i<a.length) groups.forEach(group=>group.push([a[i],false]));
    x=i+1;y=j+1;
  }
  return groups;
}
export function restoreBlocks(old,current,selected) {
  const a=normalize(old).split('\n'), b=normalize(current).split('\n');
  const pos=selected.at(-1)?.j??0;
  // Use line arrays to distinguish an empty range from a blank line.
  return selected.reduce((parts,{x,y,i,j},k)=>{
    parts.push(b.slice(k?selected[k-1].j:0,y),a.slice(x,i));
    return parts;
  },[]).concat([b.slice(pos)]).flat().join('\n');
}

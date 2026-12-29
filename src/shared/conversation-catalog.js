import {inactive,reusable,sourceRefs,visible,passage,unsafe,zoneFor,indexRecords,historyRecords} from './memory.js';

// One snapshot per library change. The renderer may receive worker output for
// an older snapshot while a permission dialog or a background job is running.
export class ConversationCatalog {
  byId = new Map();
  sessions = [];
  memories = [];
  superseded = new Set();

  constructor(rows) {
    this.rows=rows;
    for(const row of rows){
      this.byId.set(row.id,row);
      if(row.turns)this.sessions.push(row);
      else {
        this.memories.push(row);
        for(const ref of sourceRefs(row))if(ref.turnId)this.superseded.add(ref.turnId);
      }
    }
  }

  permits(item,scope,p) {
    const row=this.byId.get(item.history?item.source:item.id);
    if(!row||unsafe(item.text))return false;
    if(!item.history)return !row.turns&&!row.internal&&row.text===item.text&&visible(row,scope,p);
    if(!row.turns||inactive(row)||row.writeMemory===false||this.superseded.has(item.turnId))return false;
    const turn=row.turns.find(t=>t.id===item.turnId);
    if(!reusable(turn)||passage(turn)!==item.text)return false;
    const updated=turn.time||row.created||row.updated;
    if(p.cutoff&&updated<p.cutoff)return false;
    return visible({...item,updated,project:turn.project||row.project,
      boundary:zoneFor(p,turn)||zoneFor(p,row)},scope,p);
  }

  vectorBatch(model,p,enabled,limit=8) {
    const batch=[];
    for(const row of this.rows){
      if(row.turns&&(!p.recall||!enabled(row)))continue;
      if(model.provider&&(row.models?.length||zoneFor(p,row)))continue;
      if(!row.turns&&row.vec?.key===model.fingerprint)continue;
      const records=row.turns?historyRecords(row,turn=>turn.vec?.key!==model.fingerprint&&!this.superseded.has(turn.id)):indexRecords(row);
      for(const item of records){
        if(model.provider&&zoneFor(p,item))continue;
        batch.push([row,item]);
        if(batch.length>=limit)return batch;
      }
    }
    return batch;
  }
}

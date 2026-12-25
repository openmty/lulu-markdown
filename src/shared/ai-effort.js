// No explicit level means the service owns its default. Only an allowlisted
// value can make it from the chat composer into a provider request.
export const effortLabels={low:'低',medium:'中',high:'高',xhigh:'极高',off:'关',on:'开启'};
export const compatibleLevels=['low','medium','high','xhigh'];

export function ollamaLevels(thinking) {
  const values=thinking?.values;
  if(!Array.isArray(values))return [];
  const levels=compatibleLevels.filter(value=>values.includes(value));
  if(levels.length>1)return levels;
  return values.includes(false)&&values.includes(true)?['off','on']:[];
}

export function effortOptions(kind,level) {
  if(!level)return {};
  if(kind==='ollama'){
    if(level==='off'||level==='on')return {think:level==='on'};
    return compatibleLevels.includes(level)?{think:level}:{};
  }
  return compatibleLevels.includes(level)?{reasoning_effort:level}:{};
}

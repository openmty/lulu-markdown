// A single policy for Chromium, model requests and remote export resources.
const local=new Set(['localhost','127.0.0.1','[::1]']);
let policy={mode:'standard',origins:[]};
export const currentNetwork=()=>policy;
export function networkSettings({mode,origins}) {
  if (!['standard','intranet','offline'].includes(mode)||!Array.isArray(origins)||origins.length>64) throw Error();
  const clean=origins.map(value=>{
    const url=new URL(value);
    if (!/^https?:$/.test(url.protocol)||url.username||url.password||url.search||url.hash||
        url.pathname!=='/'||url.hostname.includes('*')) throw Error();
    return url.origin;
  });
  return {mode,origins:[...new Set(clean)]};
}
export function setNetwork(value) {policy=networkSettings(value);}
export function allowed(value) {
  try {
    const url=new URL(value);
    if (url.protocol==='file:') return !url.hostname || policy.mode==='standard';
    if (!['ws:','wss:','http:','https:','ftp:'].includes(url.protocol)) return true;
    return policy.mode==='standard'||local.has(url.hostname)||
      (policy.mode==='intranet'&&policy.origins.includes(url.origin));
  } catch {return false;}
}
export function httpModelAllowed(url) {
  return local.has(url.hostname)||(policy.mode==='intranet'&&policy.origins.includes(url.origin));
}

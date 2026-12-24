import {t} from './i18n.js';

// Bound one rendering operation at a time. Long documents can still make
// progress as each image, equation or diagram gets its own deadline.
export function bounded(job, ms = 30000) {
  let timer;
  const timeout = new Promise((_,reject) => {
    timer = setTimeout(() => reject(Object.assign(Error(t('渲染超时')),{code:'RENDER_TIMEOUT'})),ms);
  });
  return Promise.race([job,timeout]).finally(() => clearTimeout(timer));
}

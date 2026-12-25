import {parentPort,workerData} from 'node:worker_threads';
import {HistoryStore} from './history-store.js';
const store=new HistoryStore(workerData);
let queue=Promise.resolve();
parentPort.on('message',({seq,action,input})=>{
  queue=queue.then(async()=>{
    try {parentPort.postMessage({seq,value:await store.run(action,input)});}
    catch(error) {parentPort.postMessage({seq,error:error.message});}
  });
});

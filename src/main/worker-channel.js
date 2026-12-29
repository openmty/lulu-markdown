// Correlate requests for a single lazy worker. A failed write must never be
// replayed automatically, even if the worker died before it could acknowledge it.
export class WorkerChannel {
  #thread;
  #seq = 0;
  #pending = new Map();

  constructor(spawn, {failure, onEvent, onDisconnect} = {}) {
    this.spawn = spawn;
    this.failure = failure;
    this.onEvent = onEvent;
    this.onDisconnect = onDisconnect;
  }

  get connected() { return !!this.#thread; }

  #disconnect(thread) {
    if (this.#thread !== thread) return;
    this.#thread = undefined;
    for (const {reject} of this.#pending.values()) reject(Error(this.failure));
    this.#pending.clear();
    this.onDisconnect?.();
  }

  #open() {
    if (this.#thread) return this.#thread;
    const thread = this.#thread = this.spawn();
    const disconnect = () => this.#disconnect(thread);
    thread.once('error',disconnect);
    thread.once('exit',disconnect);
    thread.on('messageerror',() => {
      if (thread === this.#thread) this.close();
    });
    thread.on('message',msg => {
      if (thread !== this.#thread) return;
      if (msg.seq == null) {
        this.onEvent?.(msg, reply => {
          if (thread !== this.#thread) return;
          try { thread.postMessage(reply); } catch { this.close(); }
        });
        return;
      }
      const pending = this.#pending.get(msg.seq);
      if (!pending) return;
      this.#pending.delete(msg.seq);
      if (msg.error) pending.reject(Error(msg.error));
      else pending.resolve(msg.value);
    });
    return thread;
  }

  request(payload) {
    return new Promise((resolve,reject) => {
      const thread = this.#open();
      const seq = ++this.#seq;
      this.#pending.set(seq,{resolve,reject});
      try { thread.postMessage({...payload,seq}); }
      catch (error) {
        this.#pending.delete(seq);
        reject(error);
      }
    });
  }

  close() {
    const thread = this.#thread;
    if (!thread) return;
    this.#disconnect(thread);
    return thread.terminate();
  }
}

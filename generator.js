'use strict';
/* Stand-in for the starter generator.js. API used by script.js:
     LogGenerator.generate(count) -> [{ id, ts, level, svc, msg }, ...]   (oldest first)
     LogGenerator.next()          -> one new log with ts = now
   If your official starter has a different shape, adapt only the adapter at the top of script.js. */
(function () {
  const SERVICES = ['api-gateway', 'auth', 'billing', 'search', 'db-proxy', 'worker', 'cache', 'mailer'];
  const WEIGHTED = [['INFO', 60], ['DEBUG', 20], ['WARN', 13], ['ERROR', 7]];
  const T = {
    INFO: ['request {h} completed in {n}ms', 'user {u} signed in', 'cache hit ratio {n}%', 'job {h} finished', 'health check ok'],
    DEBUG: ['query plan {h} cost={n}', 'retry budget {n} left', 'config reloaded v{n}', 'socket {h} keepalive'],
    WARN: ['slow response {n}ms from upstream-{n}', 'queue depth {n} above soft limit', 'token for {u} expires soon', 'disk usage {n}%'],
    ERROR: ['timeout connecting to db-{n}', 'payment {h} failed: card declined', 'unhandled exception in worker-{n}', 'user {u} login failed: invalid token']
  };
  let id = 0;
  const rnd = n => Math.floor(Math.random() * n);
  const hex = () => Math.random().toString(16).slice(2, 8);
  function level() { let r = rnd(100); for (const [l, w] of WEIGHTED) { if ((r -= w) < 0) return l; } return 'INFO'; }
  function make(ts) {
    const lv = level(), t = T[lv][rnd(T[lv].length)];
    const msg = t.replace(/\{h\}/g, hex).replace(/\{n\}/g, () => rnd(900) + 1).replace(/\{u\}/g, () => 'u' + (1000 + rnd(9000)));
    return { id: ++id, ts, level: lv, svc: SERVICES[rnd(SERVICES.length)], msg };
  }
  window.LogGenerator = {
    generate(count) { const now = Date.now(), out = new Array(count); for (let i = 0; i < count; i++) out[i] = make(now - (count - i) * 20); return out; },
    next() { return make(Date.now()); }
  };
})();

/* Résout un turn ou une river dans le navigateur (solveur C compilé en WebAssembly).
   Messages : {id, op:'solve', key, board, pot, st, W:[w0,w1], cfg, goal, ms}  puis  {id, op:'query', key, path}. */
let X = null, cur = null, ready;
const NC = 1326;
const load = () => ready = ready || (async () => {
  const buf = await (await fetch('solver.wasm')).arrayBuffer();
  X = (await WebAssembly.instantiate(buf, {})).instance.exports;
})();
const f32 = (p, n) => new Float32Array(X.memory.buffer, p, n), i32 = (p, n) => new Int32Array(X.memory.buffer, p, n);

function query(path) {
  i32(X.pathptr(), 64).set(path);
  const ty = X.query(path.length, 1), I = i32(X.outI(), 16), na = I[2];
  return { ty, pl: I[1], a: Array.from(f32(X.outA(), na || 0)), S: f32(X.outS(), na * NC).slice(), E: f32(X.outE(), na * NC).slice(),
    R: [0, 1].map(p => f32(X.outR(p), NC).slice()), Q: [0, 1].map(p => f32(X.outQ(p), NC).slice()), V: [0, 1].map(p => f32(X.outV(p), NC).slice()) };
}
async function solve(m) {
  if (cur && cur.key === m.key) return cur.info;
  cur = null;
  for (const p of [0, 1]) f32(X.rangeptr(p), NC).set(m.W[p]);
  i32(X.boardptr(), 5).set(m.board); const c = f32(X.cfgptr(), 32); c.fill(0); c.set(m.cfg);
  const mem = X.setup(m.board.length, m.pot, m.st, 0);
  if (mem <= 0) throw new Error(mem === -1 ? 'vide' : 'mémoire');
  const t0 = performance.now(); let it = 0, ex = 99;
  while (it < 400) {
    X.iterate(20); it += 20;
    if (it % 40 === 0) { ex = X.exploit(); postMessage({ id: m.id, prog: ex, it }); }
    if (ex <= m.goal || performance.now() - t0 > m.ms) { if (it % 40) ex = X.exploit(); break; }
  }
  cur = { key: m.key, info: { ex, it, ms: performance.now() - t0 } }; return cur.info;
}
let chain = Promise.resolve();
onmessage = e => { const m = e.data; chain = chain.then(async () => {
  try { await load(); let r = null;
    if (m.op === 'solve') r = await solve(m); else if (m.op === 'query') { if (!cur || cur.key !== m.key) throw new Error('perdu'); r = query(m.path); } else r = 1;
    postMessage({ id: m.id, r }); } catch (x) { postMessage({ id: m.id, err: String(x.message || x) }); }
}); };

/* Calcul préflop en arrière-plan. Message {id, q} ; réponse : stratégies et EV des 169 mains pour chaque décision. */
importScripts('equity.js', 'engine.js');
const H = 169, FIT = [.045, .774, .1535, .170, .275, .8, .216, .3, .117]; // réglés pour retrouver les largeurs d'ouverture publiées
let X, PW, N; const f = (p, n) => new Float32Array(X.memory.buffer, p, n);
const ready = (async () => {
  X = (await WebAssembly.instantiate(await (await fetch('pf.wasm')).arrayBuffer(), {})).instance.exports; const P = self.Poker; P.loadEq(self.EQUITY_B64);
  const e = f(X.eqptr(), H * H), w = f(X.pwptr(), H * H), one = new Float32Array(H); N = Float32Array.from(P.NCOMB); f(X.nptr(), H).set(N);
  for (let i = 0; i < H; i++) for (let j = 0; j < H; j++) { one[j] = 1; e[i * H + j] = P.eqVs(i, one); one[j] = 0; }
  const { C1, C2, CLS } = P; for (let a = 0; a < 1326; a++) for (let b = 0; b < 1326; b++) if (C1[a] !== C1[b] && C1[a] !== C2[b] && C2[a] !== C1[b] && C2[a] !== C2[b]) w[CLS[b] * H + CLS[a]] += 1 / N[CLS[a]];
  PW = w.slice();
})();
const mass = w => { const o = new Float32Array(H); for (let j = 0; j < H; j++) if (w[j]) for (let i = 0; i < H; i++) o[i] += w[j] * PW[j * H + i]; return o; };
function run(q) {
  const g = f(X.par(), 32); g.fill(0); [q.K, q.S, q.n, q.A, q.r, q.B, q.bf, q.rk, q.limp ? 1 : 0, q.jam ? 1 : 0, q.n === 2 ? 1 : 0, q.pf ? 1 : 0].forEach((x, i) => g[i] = x); FIT.forEach((x, i) => g[16 + i] = x);
  X.solve(q.it || 220); const get = (w, j, na, div) => { const s = f(X.out(w, j, 0), 4 * H), e = f(X.out(w, j, 1), 4 * H); return { s: Array.from({ length: na }, (_, a) => s.slice(a * H, a * H + H)), e: Array.from({ length: na }, (_, a) => e.slice(a * H, a * H + H).map((x, h) => div ? x * 1225 / Math.max(div[h], 1e-4) : x)) }; };
  const open = get(0, 0, 4), mr = mass(open.s[1]), mj = mass(open.s[2]), J = [];
  for (let j = 0; j < q.K; j++) { const t = X.size3(j), vo = get(1, j, 3, mr), m3 = mass(vo.s[2]); J.push({ t, vo, vj: get(2, j, 2, mj), v3: get(3, j, t >= q.S - .01 ? 2 : 3, m3) }); }
  const ml = mass(open.s[3]); return { open, J, bl: q.K === 1 && q.limp ? get(5, 0, 2, ml) : null };
}
onmessage = async e => { const { id, q } = e.data; try { await ready; postMessage({ id, r: run(q) }); } catch (x) { postMessage({ id, err: String(x.message || x) }); } };

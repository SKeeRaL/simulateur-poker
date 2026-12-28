/* Coeur du simulateur : bibliothèque de flops, résolution en direct des turns et rivers, déroulé d'une main. */
(function (root) {
'use strict';
const P = root.Poker, NC = 1326, { C1, C2, CLS, CI } = P;
const CB = k => [C1[k], C2[k]], kOf = (a, b) => CI[a * 52 + b] >= 0 ? CI[a * 52 + b] : CI[b * 52 + a];
const key = p => p.join('.');

/* ---- situations de départ ---- */
const FORMS = {
  btn40: { n: 'Bouton contre grosse blinde', s: 'BTN contre BB', bb: 40, seats: 6, pos: ['BB', 'BTN'], pre: [['BTN', 'relance à 2,2'], ['BB', 'paie']] },
  btn20: { n: 'Bouton contre grosse blinde', s: 'BTN contre BB', bb: 20, seats: 6, pos: ['BB', 'BTN'], pre: [['BTN', 'relance à 2'], ['BB', 'paie']] },
  utg40: { n: 'UTG contre grosse blinde', s: 'UTG contre BB', bb: 40, seats: 6, pos: ['BB', 'UTG'], pre: [['UTG', 'relance à 2,2'], ['BB', 'paie']] },
  '3bet40': { n: 'Pot sur-relancé', s: 'BB sur-relance BTN', bb: 40, seats: 6, pos: ['BB', 'BTN'], pre: [['BTN', 'relance à 2,2'], ['BB', 'sur-relance à 9,5'], ['BTN', 'paie']] },
  hu20: { n: 'Heads-up', s: 'Heads-up', bb: 20, seats: 2, pos: ['BB', 'BTN'], pre: [['BTN', 'relance à 2'], ['BB', 'paie']] },
};

/* ---- bibliothèque ---- */
let IDXP = null; const packs = new Map();
const index = () => IDXP = IDXP || fetch('lib/index.json').then(r => r.json());
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function loadPack(f) {
  if (packs.has(f)) return packs.get(f);
  const pr = fetch('lib/' + f).then(r => { if (!r.ok) throw new Error('fichier absent'); return r.json(); }).then(j => {
    const ks = j.k.map(s => new Uint16Array(bytes(s).buffer)), d = bytes(j.d), dv = new DataView(d.buffer);
    return { b: j.b, ex: j.ex, ks, nodes: j.n.map(n => ({ p: n.p, pl: n.pl, a: n.a, o: n.o })), d, dv };
  });
  packs.set(f, pr); pr.catch(() => packs.delete(f)); if (packs.size > 30) packs.delete(packs.keys().next().value); return pr;
}
/* source = tout ce qu'il faut pour consulter une situation, avec des couleurs éventuellement permutées */
let srcId = 0;
async function libSource(form, fi, pm) {
  const I = (await index()).forms[form]; if (typeof fi === 'string') fi = Math.max(0, I.flops.findIndex(f => f.b === fi)); const F = I.flops[fi], pk = await loadPack(F.f); pm = pm || [0, 1, 2, 3];
  const mc = c => (c & ~3) | pm[c & 3], km = pk.ks.map(ks => Uint16Array.from(ks, k => kOf(mc(C1[k]), mc(C2[k])))), nodes = new Map();
  for (const n of pk.nodes) {
    const nh = km[n.pl].length, na = n.a.length, S = new Float32Array(na * NC), E = new Float32Array(na * NC), Q = new Float32Array(NC);
    for (let i = 0; i < nh; i++) {
      const k = km[n.pl][i]; Q[k] = pk.d[n.o + i] / 250; let t = 0;
      for (let a = 0; a < na; a++) t += pk.d[n.o + nh + a * nh + i];
      for (let a = 0; a < na; a++) { S[a * NC + k] = t ? pk.d[n.o + nh + a * nh + i] / t : 1 / na; E[a * NC + k] = pk.dv.getInt16(n.o + nh + na * nh + (a * nh + i) * 2, true) / 200; }
    }
    nodes.set(key(n.p), { pl: n.pl, a: n.a, S, E, Q });
  }
  const board = pk.b.map(mc), W = I.w.map(w => block(Float32Array.from({ length: NC }, (_, k) => w[CLS[k]]), board));
  return { id: ++srcId, form, fi, name: F.b, pm, board, W, pot: I.pot, st: I.st, s0: 0, nodes, ex: pk.ex, pos: FORMS[form].pos };
}
function block(w, cards) { const o = Float32Array.from(w); for (let k = 0; k < NC; k++) if (cards.includes(C1[k]) || cards.includes(C2[k])) o[k] = 0; return o; }
/* situation libre : 4 ou 5 cartes au tableau */
function freeSource({ board, W, pot, st, pos, rich }) { return { id: ++srcId, form: null, board: board.slice(), W: W.map(w => block(w, board)), pot, st, s0: board.length - 3, nodes: null, pos: pos || ['Hors position', 'En position'], rich }; }

/* ---- solveurs en arrière-plan ---- */
let seq = 0; const pool = { 1: [], 2: [] };
function mkWorker() {
  const w = new Worker('js/worker.js'), wait = new Map(); const o = { key: null, used: 0, w, wait };
  w.onmessage = e => { const m = e.data, q = wait.get(m.id); if (!q) return; if (m.prog != null) return q.prog && q.prog(m); wait.delete(m.id); m.err ? q.no(new Error(m.err)) : q.ok(m.r); };
  w.onerror = () => { for (const q of wait.values()) q.no(new Error('solveur indisponible')); wait.clear(); };
  o.call = (msg, prog) => new Promise((ok, no) => { const id = ++seq; wait.set(id, { ok, no, prog }); w.postMessage({ id, ...msg }); });
  return o;
}
function pick(st, k) { // celui qui a déjà cette situation, sinon un libre, sinon le moins récent
  const L = pool[st]; let o = L.find(x => x.want === k);
  if (!o) { o = L.find(x => !x.busy) || (L.length < 2 ? null : L.reduce((a, b) => a.busy < b.busy || (a.busy === b.busy && a.used < b.used) ? a : b)); if (o && L.length < 2 && o.want) o = null; if (!o) { o = mkWorker(); o.busy = 0; o.lock = Promise.resolve(); L.push(o); } o.want = k; }
  o.used = ++seq; return o;
}
const TURN = [0, 0, 0, .66, 0, 0, .66, 0, 0, 3, 0, 1.2, 2], TURN2 = [0, 0, 0, .4, 1, 0, .75, 0, 0, 3, 0, 1.2, 2], RIVER = [0, 0, 0, 0, 0, 0, .33, .75, 1.5, 3, 0, 2, 2];
let onProg = null;
async function live(k, st, S0, path) {
  const o = pick(st, k), job = { op: 'solve', key: k, board: S0.board, pot: S0.pot, st: S0.st, W: S0.W, cfg: st === 1 ? (S0.rich ? TURN2 : TURN) : RIVER, goal: st === 1 ? .6 : .3, ms: st === 1 ? 7000 : 3000 };
  // résolution puis lecture d'un seul tenant : une autre demande ne peut pas s'intercaler
  o.busy++; const run = o.lock.then(async () => { const info = await o.call(job, m => onProg && onProg({ key: k, st, ex: m.prog })); return { ...(await o.call({ op: 'query', key: k, path })), info }; });
  o.lock = run.catch(() => { }).then(() => { o.busy--; }); return run;
}

/* ---- consultation : ligne = {p:[flop,turn,river], c:[turn,river]} ---- */
const views = new Map();
const lkey = (s, l, st, path) => { let k = s.id + '|'; for (let i = s.s0; i < st; i++) k += key(l.p[i]) + '/' + (l.c[i] == null ? '' : l.c[i]) + '|'; return k + st + ':' + (path ? key(path) : ''); };
const memo = (k, f) => { if (views.has(k)) return views.get(k); const p = f(); views.set(k, p); p.catch(() => views.delete(k)); if (views.size > 260) views.delete(views.keys().next().value); return p; };
const start = (s, l, st) => memo('S' + lkey(s, l, st), async () => {
  if (st === s.s0) return { W: s.W, pot: s.pot, st: s.st, board: s.board, rich: s.rich };
  const e = await view(s, l, st - 1, l.p[st - 1]), card = l.c[st - 1], board = e.board.concat(card);
  return { W: e.R.map(r => { const w = block(r, board); let m = 0; for (const x of w) if (x > m) m = x; return m > 0 ? w.map(x => x / m < 1e-4 ? 0 : x) : w; }), pot: e.pot0 + e.c[0] + e.c[1], st: e.st0 - e.c[0], board, rich: s.rich };
});
const view = (s, l, st, path) => memo('V' + lkey(s, l, st, path), async () => {
  const S0 = await start(s, l, st), base = { st, board: S0.board, pot0: S0.pot, st0: S0.st }, c = [0, 0]; let last = null;
  if (path.length) { const pv = await view(s, l, st, path.slice(0, -1)); c[0] = pv.c[0]; c[1] = pv.c[1]; last = { pv, a: pv.a[path[path.length - 1]] }; if (last.a >= 0) c[pv.pl] = last.a; }
  const allin = c[0] === c[1] && c[0] >= S0.st - .02;
  if (st === 0) {
    const n = s.nodes.get(key(path)); let R = S0.W;
    if (last) { const i = path[path.length - 1], pv = last.pv; R = pv.R.map((r, p) => p !== pv.pl ? r : r.map((x, k) => x * pv.S[i * NC + k])); }
    if (n) return { ...base, ty: 'act', pl: n.pl, a: n.a, S: n.S, E: n.E, R, c, Q: n.pl ? [null, n.Q] : [n.Q, null], ex: s.ex };
    return { ...base, ty: last.a === -1 ? 'fold' : allin ? 'show' : 'close', pl: last.pv.pl, a: [], R, c, Q: [null, null] };
  }
  const v = await live(lkey(s, l, st), st, S0, path);
  const ty = v.ty === 0 ? 'act' : v.ty === 1 ? 'fold' : v.ty === 3 && !allin ? 'close' : 'show';
  return { ...base, ty, pl: v.pl, a: v.a, S: v.S, E: v.E, R: v.R, Q: v.Q, V: v.V, c, ex: v.info.ex, ms: v.info.ms };
});

/* ---- actions lisibles ---- */
const nf = (x, d = 1) => (Math.abs(x) < .05 && d === 1 ? 0 : x).toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: 0 });
function acts(v) {
  if (v.pre) return v.acts;
  const me = v.c[v.pl], op = v.c[1 - v.pl], tc = op - me, pot = v.pot0 + v.c[0] + v.c[1]; let nb = 0; const sizes = v.a.filter(a => a >= 0 && a > op + .005).length;
  return v.a.map((a, i) => {
    if (a < 0) return { i, t: 'f', n: 'Fold', d: '', col: 'f' };
    if (Math.abs(a - op) < .006) return tc > .005 ? { i, t: 'c', n: 'Call', d: nf(tc), amt: tc, col: 'c' } : { i, t: 'x', n: 'Check', d: '', amt: 0, col: 'c' };
    const j = nb++; if (a >= v.st0 - .02) return { i, t: 'a', n: 'Tapis', d: nf(a - me), amt: a - me, col: 'a' };
    const col = 'b' + (sizes === 1 ? 2 : j + 1);
    return tc > .005 ? { i, t: 'r', n: 'Relance', d: nf(a), amt: a - me, col } : { i, t: 'b', n: 'Mise ' + Math.round((a - me) / pot * 100) + ' %', d: nf(a - me), amt: a - me, col };
  });
}
const potOf = v => v.pot0 + v.c[0] + v.c[1];
/* agrégats par case de la grille : poids, fréquences, EV, équité */
function grid(v, p) {
  if (v.pre) return v.grid;
  const na = v.a.length, act = v.ty === 'act' && v.pl === p, G = Array.from({ length: 169 }, () => ({ w: 0, n: 0, f: new Float64Array(na), e: 0, q: 0 })), R = v.R[p];
  for (let k = 0; k < NC; k++) { const g = G[CLS[k]]; if (v.board.includes(C1[k]) || v.board.includes(C2[k])) continue; g.n++; const w = R[k]; if (w <= 1e-6) continue; g.w += w;
    if (act) for (let a = 0; a < na; a++) { g.f[a] += w * v.S[a * NC + k]; g.e += w * v.S[a * NC + k] * v.E[a * NC + k]; } if (v.Q[p]) g.q += w * v.Q[p][k]; }
  let m = 0; for (const g of G) { if (g.w) { for (let a = 0; a < na; a++) g.f[a] /= g.w; g.e /= g.w; g.q /= g.w; g.r = g.w / g.n; if (g.r > m) m = g.r; } } for (const g of G) g.r = m ? (g.r || 0) / m : 0;
  return G;
}
function totals(v, p = v.pl) { // fréquences de la range entière
  const na = v.a.length, f = new Float64Array(na), R = v.R[p]; let m = 0, q = 0, e = 0;
  for (let k = 0; k < NC; k++) { const w = R[k]; if (!w) continue; m += w; if (v.Q[p]) q += w * v.Q[p][k]; if (v.ty === 'act' && v.pl === p) for (let a = 0; a < na; a++) { f[a] += w * v.S[a * NC + k]; e += w * v.S[a * NC + k] * v.E[a * NC + k]; } }
  return { f: Array.from(f, x => m ? x / m : 0), n: m, q: m && v.Q[p] ? q / m : null, e: m ? e / m : 0 };
}

/* ---- verdict ---- */
const GR = [{ n: 'Gaffe', k: 'g0' }, { n: 'Erreur', k: 'g1' }, { n: 'Imprécision', k: 'g2' }, { n: 'Correct', k: 'g3' }, { n: 'Meilleur coup', k: 'g4' }];
function judge(v, k, i) {
  if (v.pre) return v.judge(i);
  const na = v.a.length, E = [], F = []; for (let a = 0; a < na; a++) { E.push(v.E[a * NC + k]); F.push(v.S[a * NC + k]); }
  const pot = potOf(v), best = Math.max(...E), fm = Math.max(...F), top = F.indexOf(fm); let loss = Math.max(0, best - E[i]); if (i === top || loss < .002 * pot) loss = 0;
  const lp = loss / pot, g = i === top ? 4 : lp < .01 || (F[i] >= .15 && lp < .02) ? 3 : lp < .035 ? 2 : lp < .1 ? 1 : 0;
  const A = acts(v), rank = t => t === 'f' ? 0 : t === 'x' || t === 'c' ? 1 : 2, bi = E.indexOf(best), mine = A[i].t, opt = A[g >= 3 ? i : F[bi] >= .1 ? bi : top].t; let ty = null;
  if (g < 3) ty = mine === 'f' ? 'fold' : opt === 'f' && mine === 'c' ? 'call' : rank(mine) < rank(opt) ? 'passif' : rank(mine) > rank(opt) ? 'agressif' : 'taille';
  return { g, loss, lp, E, F, top, bi, i, ty };
}

/* ---- déroulé d'une main ---- */
const rnd = Math.random;
function pickW(w) { let t = 0; for (let i = 0; i < w.length; i++) t += w[i]; if (!t) return -1; let x = rnd() * t; for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0 && w[i] > 0) return i; } return w.findLastIndex ? w.findLastIndex(x => x > 0) : -1; }
const hits = (k, cs) => cs.includes(C1[k]) || cs.includes(C2[k]);
function dealCard(ex) { let c; do c = rnd() * 52 | 0; while (ex.includes(c)); return c; }
const shufSuits = () => { const a = [0, 1, 2, 3]; for (let i = 3; i > 0; i--) { const j = rnd() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* spot : {form, hero 0|1|null, from 0|1|2, to 0|1|2, big} ; hard : garde surtout les mains où la décision est serrée */
let recent = [];
async function newHand(spot, hard) {
  const I = await index();
  for (let essai = 0; essai < 60; essai++) {
    const nf_ = I.forms[spot.form].flops.length; let fi, g = 0; do fi = rnd() * nf_ | 0; while (recent.includes(spot.form + fi) && ++g < 8);
    const src = await libSource(spot.form, fi, shufSuits()), hero = spot.hero == null ? (rnd() < .5 ? 0 : 1) : spot.hero, line = { p: [[], [], []], c: [null, null] };
    // rues déjà jouées : on suit les fréquences des deux ranges, sans regarder de main précise
    let bad = false;
    for (let st = 0; st < spot.from && !bad; st++) {
      for (;;) { const v = await view(src, line, st, line.p[st]); if (v.ty === 'close') break; if (v.ty !== 'act') { bad = true; break; } const t = totals(v).f.map((f, i) => v.a[i] < 0 ? 0 : f); line.p[st] = line.p[st].concat(pickW(t)); }
      if (bad) break; const e = await view(src, line, st, line.p[st]); line.c[st] = dealCard(e.board);
      if (e.st0 - e.c[0] < e.pot0 * .15) bad = true;
    }
    if (bad) continue;
    const S0 = await start(src, line, spot.from); let R = S0.W;
    if (spot.big) { // river où l'adversaire mise au moins 70 % du pot
      let ok = false; const st = 2;
      for (let q = 0; q < 3; q++) { const v = await view(src, line, st, line.p[st]); if (v.ty !== 'act') break; const A = acts(v);
        if (v.pl === hero) { if (v.c[0] + v.c[1] > 0) { ok = true; R = v.R; break; } const x = A.findIndex(a => a.t === 'x'); if (hero === 1) break; line.p[st] = line.p[st].concat(x); }
        else { const w = totals(v).f.map((f, i) => (A[i].t === 'b' && A[i].amt > .7 * v.pot0) || A[i].t === 'a' ? f * A[i].amt / v.pot0 : 0); const x = pickW(w); if (x < 0 || w[x] < .004) break; line.p[st] = line.p[st].concat(x); } }
      if (!ok) continue;
    }
    const Hh = { spot, src, hero, line, snaps: [], dec: [], log: [] };
    for (let t = 0; t < 40; t++) {
      const hk = pickW(R[hero]), vk = pickW(R[1 - hero]); if (hk < 0 || vk < 0) break; if (hits(vk, CB(hk))) continue;
      const h = { ...Hh, hk, vk, line: { p: line.p.map(a => a.slice()), c: line.c.slice() }, snaps: [], dec: [], log: [] };
      const s = await proceed(h, spot.from); if (s.over) continue;
      if (hard && t < 25 && !close_(s.v, hk)) continue;
      recent.push(spot.form + fi); if (recent.length > Math.min(12, nf_ / 2)) recent.shift(); return h;
    }
  }
  throw new Error('aucune main trouvée');
}
function close_(v, k) { const f = [], e = []; for (let a = 0; a < v.a.length; a++) { f.push(v.S[a * NC + k]); e.push(v.E[a * NC + k]); } const s = [...e].sort((x, y) => y - x); return Math.max(...f) < .93 || (s[0] - s[1]) / potOf(v) < .08; }
/* avance jusqu'à la prochaine décision du joueur ou la fin, et ajoute une image de la situation */
async function proceed(h, st) {
  st = st == null ? h.st : st;
  for (;;) {
    h.st = st; const v = await view(h.src, h.line, st, h.line.p[st]); let over = null;
    if (v.ty === 'act') {
      if (v.pl === h.hero && v.a.length > 1) { const s = { v, st, line: { p: h.line.p.map(a => a.slice()), c: h.line.c.slice() }, over: null }; h.snaps.push(s); return s; }
      const i = v.pl === h.hero ? 0 : pickW(Array.from(v.a, (_, a) => v.S[a * NC + h.vk])); h.line.p[st] = h.line.p[st].concat(Math.max(0, i)); continue;
    }
    if (v.ty === 'close' && st < h.spot.to) { h.line.c[st] = h.line.c[st] == null ? dealCard(v.board.concat(CB(h.hk), CB(h.vk))) : h.line.c[st]; st++; continue; }
    over = v.ty === 'fold' ? (v.pl === h.hero ? 'toi' : 'lui') : v.ty === 'show' ? 'abattage' : 'rue';
    const s = { v, st, line: { p: h.line.p.map(a => a.slice()), c: h.line.c.slice() }, over };
    if (over === 'abattage') { s.run = v.board.slice(); while (s.run.length < 5) s.run.push(dealCard(s.run.concat(CB(h.hk), CB(h.vk)))); const a = P.evalCards(s.run.concat(CB(h.hk))), b = P.evalCards(s.run.concat(CB(h.vk))); s.win = a > b ? 1 : a === b ? 0 : -1; }
    h.snaps.push(s); return s;
  }
}
function act(h, i) { const s = h.snaps[h.snaps.length - 1], r = judge(s.v, h.hk, i); r.st = s.st; r.n = h.snaps.length - 1; h.dec.push(r); h.line.p[s.st] = h.line.p[s.st].concat(i); h.next = proceed(h, s.st); h.next.catch(() => { }); return r; }
/* suite des actions depuis le flop, pour l'historique et la table */
async function story(src, line, st) {
  const out = []; for (let s = src.s0; s <= st; s++) { const L = { st: s, board: null, a: [] }; for (let i = 0; i < line.p[s].length; i++) { const v = await view(src, line, s, line.p[s].slice(0, i)); L.a.push({ pl: v.pl, x: acts(v)[line.p[s][i]], c: v.c, i }); } L.board = (await start(src, line, s)).board; out.push(L); } return out;
}
root.Core = { NC, CB, kOf, FORMS, index, libSource, freeSource, view, start, acts, grid, totals, judge, GR, newHand, proceed, act, story, potOf, nf, block, setProg: f => onProg = f };
})(self);

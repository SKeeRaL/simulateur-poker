/* Moteur du simulateur : cartes, évaluation, équités, solveur tapis ou fold, adversaires, estimation d'EV.
   Même fichier pour la page, le Web Worker (tout en bas) et les tests Node. Montants en grosses blindes (bb). */
(function (root) {
'use strict';
const RK = '23456789TJQKA';
const r2 = x => Math.round(x * 1000) / 1000;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const sig = z => 1 / (1 + Math.exp(-z));

/* ---------- hasard reproductible ---------- */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/* ---------- évaluation 5 à 7 cartes. carte = rang*4 + couleur ---------- */
const PC = new Uint8Array(8192), ST = new Uint8Array(8192), T1 = new Uint16Array(8192), T2 = new Uint16Array(8192), T3 = new Uint16Array(8192), T5 = new Uint16Array(8192);
{
  const top = (m, n) => { let r = 0; while (n-- && m) { const b = 31 - Math.clz32(m); r |= 1 << b; m ^= 1 << b; } return r; };
  for (let m = 0; m < 8192; m++) {
    let c = 0; for (let i = 0; i < 13; i++) c += m >> i & 1;
    PC[m] = c; T1[m] = top(m, 1); T2[m] = top(m, 2); T3[m] = top(m, 3); T5[m] = top(m, 5);
    const w = m << 1 | m >> 12 & 1, s = w & w >> 1 & w >> 2 & w >> 3 & w >> 4;
    ST[m] = s ? 35 - Math.clz32(s) : 0;
  }
}
const M = new Int32Array(4);
function evalMask(a0, a1, a2, a3) {
  const all = a0 | a1 | a2 | a3;
  const f = PC[a0] > 4 ? a0 : PC[a1] > 4 ? a1 : PC[a2] > 4 ? a2 : PC[a3] > 4 ? a3 : 0;
  if (f) return ST[f] ? 8 << 26 | ST[f] : 5 << 26 | T5[f];
  const q = a0 & a1 & a2 & a3;
  if (q) return 7 << 26 | T1[q] << 13 | T1[all & ~T1[q]];
  const p = all & ~(a0 ^ a1 ^ a2 ^ a3);
  const t = a0 & a1 & a2 | a0 & a1 & a3 | a0 & a2 & a3 | a1 & a2 & a3;
  if (t) { const h = T1[t], r = (p | t) & ~h; if (r) return 6 << 26 | h << 13 | T1[r]; }
  if (ST[all]) return 4 << 26 | ST[all];
  if (t) return 3 << 26 | t << 13 | T2[all & ~t];
  if (p) { if (PC[p] > 1) { const h = T2[p]; return 2 << 26 | h << 13 | T1[all & ~h]; } return 1 << 26 | p << 13 | T3[all & ~p]; }
  return T5[all];
}
function setBoard(b, n) { M[0] = M[1] = M[2] = M[3] = 0; for (let i = 0; i < n; i++) M[b[i] & 3] |= 1 << (b[i] >> 2); }
function evalWith(c, d) { // tableau posé par setBoard + deux cartes
  const x0 = M[0], x1 = M[1], x2 = M[2], x3 = M[3];
  M[c & 3] |= 1 << (c >> 2); M[d & 3] |= 1 << (d >> 2);
  const v = evalMask(M[0], M[1], M[2], M[3]);
  M[0] = x0; M[1] = x1; M[2] = x2; M[3] = x3; return v;
}
function evalCards(cs) { setBoard(cs, cs.length); return evalMask(M[0], M[1], M[2], M[3]); }
const CAT = ['Hauteur', 'Paire', 'Double paire', 'Brelan', 'Quinte', 'Couleur', 'Full', 'Carré', 'Quinte flush'];

/* ---------- combos et classes de mains (grille 13x13, As en haut à gauche, assorties à droite) ---------- */
const NC = 1326, C1 = new Uint8Array(NC), C2 = new Uint8Array(NC), CLS = new Uint8Array(NC), CI = new Int16Array(2704).fill(-1);
const classOf = (a, b) => { let x = 12 - (a >> 2), y = 12 - (b >> 2); if (x > y) { const t = x; x = y; y = t; } return x === y ? x * 14 : (a & 3) === (b & 3) ? x * 13 + y : y * 13 + x; };
{ let k = 0; for (let a = 1; a < 52; a++) for (let b = 0; b < a; b++) { C1[k] = a; C2[k] = b; CLS[k] = classOf(a, b); CI[a * 52 + b] = CI[b * 52 + a] = k++; } }
const NAMES = Array.from({ length: 169 }, (_, i) => { const r = i / 13 | 0, c = i % 13; return r === c ? RK[12 - r] + RK[12 - r] : r < c ? RK[12 - r] + RK[12 - c] + 's' : RK[12 - c] + RK[12 - r] + 'o'; });
const NCOMB = Uint8Array.from({ length: 169 }, (_, i) => { const r = i / 13 | 0, c = i % 13; return r === c ? 6 : r < c ? 4 : 12; });
const IDX = Object.fromEntries(NAMES.map((n, i) => [n, i]));
// nombre de couples de combos compatibles entre deux classes
const PAIRW = new Float32Array(169 * 169);
for (let i = 0; i < NC; i++) for (let j = 0; j < NC; j++) if (C1[i] !== C1[j] && C1[i] !== C2[j] && C2[i] !== C1[j] && C2[i] !== C2[j]) PAIRW[CLS[i] * 169 + CLS[j]]++;
for (let i = 0; i < 169; i++) for (let j = 0; j < 169; j++) PAIRW[i * 169 + j] /= NCOMB[i];

/* ---------- notation des ranges : "22+, A2s+, KTo+, A5s-A2s, 76s" ---------- */
function parseRange(txt) {
  const out = new Set(), bad = [];
  const V = c => RK.indexOf(c);
  const add = (h, l, t) => { if (h < 0 || l < 0) return; if (h === l) out.add(IDX[RK[h] + RK[h]]); else { if (h < l) [h, l] = [l, h]; if (t !== 'o') out.add(IDX[RK[h] + RK[l] + 's']); if (t !== 's') out.add(IDX[RK[h] + RK[l] + 'o']); } };
  for (let tk of String(txt).split(/[\s,;]+/)) {
    if (!tk) continue;
    tk = tk.replace(/10/g, 'T').replace(/–/g, '-');
    const m = /^([2-9TJQKA])([2-9TJQKA])([so]?)(\+|-([2-9TJQKA])([2-9TJQKA])([so]?))?$/i.exec(tk);
    if (!m) { bad.push(tk); continue; }
    let h = V(m[1].toUpperCase()), l = V(m[2].toUpperCase()); const t = (m[3] || '').toLowerCase();
    if (h < l) [h, l] = [l, h];
    if (!m[4]) add(h, l, t);
    else if (m[4] === '+') { if (h === l) for (let x = h; x < 13; x++) add(x, x); else for (let x = l; x < h; x++) add(h, x, t); }
    else {
      let h2 = V(m[5].toUpperCase()), l2 = V(m[6].toUpperCase()); if (h2 < l2) [h2, l2] = [l2, h2];
      if (h === l && h2 === l2) for (let x = Math.min(h, h2); x <= Math.max(h, h2); x++) add(x, x);
      else if (h === h2) for (let x = Math.min(l, l2); x <= Math.max(l, l2); x++) add(h, x, t);
      else if (h - l === h2 - l2) for (let x = Math.min(l, l2); x <= Math.max(l, l2); x++) add(x + h - l, x, t);
      else bad.push(tk);
    }
  }
  return { set: [...out], bad };
}
function rangeText(set) { // écriture compacte
  const has = new Set(set), out = [], N = (h, l, t) => IDX[RK[h] + RK[l] + (h === l ? '' : t)];
  const runs = (lo, hi, f, name) => { for (let x = hi; x >= lo; x--) if (has.has(f(x))) { let y = x; while (y - 1 >= lo && has.has(f(y - 1))) y--; out.push(x === hi && y < x ? name(y) + '+' : x === y ? name(x) : name(x) + '-' + name(y)); x = y; } };
  runs(0, 12, x => N(x, x, ''), x => RK[x] + RK[x]);
  for (const t of ['s', 'o']) for (let h = 12; h > 0; h--) runs(0, h - 1, x => N(h, x, t), x => RK[h] + RK[x] + t);
  return out.join(', ');
}
const pctOf = set => { let n = 0; for (const i of set) n += NCOMB[i]; return n / 1326; };

/* ---------- matrice d'équité préflop 169x169 (équity.js) ---------- */
let EQ = null, ORDER = null, TOPF = null; // TOPF[classe] = part des mains au moins aussi fortes (0 = AA)
function loadEq(b64) {
  const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
  EQ = new Float32Array(169 * 169); let k = 0;
  for (let i = 0; i < 169; i++) for (let j = i; j < 169; j++) { const v = (bin.charCodeAt(k) | bin.charCodeAt(k + 1) << 8) / 65535; k += 2; EQ[i * 169 + j] = v; EQ[j * 169 + i] = 1 - v; }
  for (let i = 0; i < 169; i++) EQ[i * 170] = .5;
  // classement : moitié contre une main au hasard, moitié contre les 25 % meilleures
  const vs = set => { const w = new Float32Array(169); for (const i of set) w[i] = 1; return NAMES.map((_, i) => eqVs(i, w)); };
  const e0 = vs(NAMES.map((_, i) => i)); let ord = [...e0.keys()].sort((a, b) => e0[b] - e0[a]);
  const top = []; let n = 0; for (const i of ord) { if (n > 331) break; top.push(i); n += NCOMB[i]; }
  const e1 = vs(top), sc = e0.map((x, i) => x + e1[i]); ord = [...sc.keys()].sort((a, b) => sc[b] - sc[a]);
  ORDER = ord; TOPF = new Float32Array(169); n = 0; for (const i of ord) { TOPF[i] = (n + NCOMB[i] / 2) / 1326; n += NCOMB[i]; }
}
function eqVs(h, w) { let a = 0, b = 0; for (let j = 0; j < 169; j++) if (w[j]) { const x = w[j] * PAIRW[h * 169 + j]; a += x * EQ[h * 169 + j]; b += x; } return b ? a / b : .5; }
function topRange(p) { const o = []; let n = 0; for (const i of ORDER) { if (n + NCOMB[i] / 2 > p * 1326) break; o.push(i); n += NCOMB[i]; } return o; }

/* ---------- solveur tapis ou fold (équilibre en jetons, un seul payeur à la fois) ----------
   K = joueurs derrière, S = tapis en bb avant l'ante, n = joueurs à table, ante par joueur, B = prime en bb */
const SC = {};
function solvePush({ K, S, n = 6, ante = .125, B = 0, it = 260 }) {
  const key = [K, S, n, ante, B].join(); if (SC[key]) return SC[key];
  const s = S - ante, post = k => K === 1 ? 1 : k === K - 1 ? 1 : k === K - 2 ? .5 : 0; // mise déjà posée par le payeur k
  const mine = K === 1 ? .5 : 0, dead0 = n * ante + 1.5;
  const open = new Float64Array(169).fill(.4), call = Array.from({ length: K }, () => new Float64Array(169).fill(.2));
  const evO = new Float64Array(169), evC = call.map(() => new Float64Array(169));
  const pot = k => 2 * s + dead0 - mine - post(k);
  const stepC = () => { for (let k = 0; k < K; k++) for (let h = 0; h < 169; h++) { let a = 0, b = 0; for (let j = 0; j < 169; j++) { const x = open[j] * PAIRW[h * 169 + j]; a += x * EQ[h * 169 + j]; b += x; } evC[k][h] = b > 1e-9 ? a / b * (pot(k) + B) - (s - post(k)) : -(s - post(k)) * .5; } };
  const stepO = () => { for (let h = 0; h < 169; h++) { let live = 1, ev = 0; for (let k = 0; k < K; k++) { let a = 0, b = 0; for (let j = 0; j < 169; j++) { const x = call[k][j] * PAIRW[h * 169 + j]; a += x * EQ[h * 169 + j]; b += x; } const pc = b / 1225; if (b > 0) ev += live * pc * (a / b * (pot(k) + B) - (s - mine)); live *= 1 - pc; } evO[h] = ev + live * dead0; } };
  for (let t = 1; t <= it; t++) {
    const g = 2 / (t + 1); stepC(); for (let k = 0; k < K; k++) for (let h = 0; h < 169; h++) call[k][h] += g * ((evC[k][h] > 0) - call[k][h]);
    stepO(); for (let h = 0; h < 169; h++) open[h] += g * ((evO[h] > 0) - open[h]);
  }
  stepC(); stepO();
  const L = a => [...a.keys()].filter(i => a[i] > .5);
  return SC[key] = { open: L(open), call: call.map(L), evOpen: [...evO], evCall: evC.map(a => [...a]), K, S, pot: [...Array(K).keys()].map(pot), cost: [...Array(K).keys()].map(k => s - post(k)) };
}

/* ---------- force d'une main sur un tableau ---------- */
const PCACHE = new Map();
function pctAll(board) { // rang de chaque combo parmi tous les combos possibles : 1 = la meilleure
  const key = board.join(); let o = PCACHE.get(key); if (o) return o;
  const used = new Uint8Array(52); for (const c of board) used[c] = 1; setBoard(board, board.length);
  const v = new Int32Array(NC), id = []; for (let k = 0; k < NC; k++) if (!used[C1[k]] && !used[C2[k]]) { v[k] = evalWith(C1[k], C2[k]); id.push(k); }
  id.sort((a, b) => v[a] - v[b]); o = new Float32Array(NC).fill(-1);
  for (let i = 0; i < id.length;) { let j = i; while (j < id.length && v[id[j]] === v[id[i]]) j++; for (let q = i; q < j; q++) o[id[q]] = (i + j) / 2 / id.length; i = j; }
  if (PCACHE.size > 400) PCACHE.clear(); PCACHE.set(key, o); return o;
}
const SUB = []; for (let k = 3; k < NC; k += 9) SUB.push(k);
function pctQuick(board, n, a, b) { setBoard(board, n); const v = evalWith(a, b); let lo = 0, t = 0; for (const k of SUB) { const c = C1[k], d = C2[k]; if (c === a || c === b || d === a || d === b) continue; if ((M[c & 3] >> (c >> 2) & 1) || (M[d & 3] >> (d >> 2) & 1)) continue; const w = evalWith(c, d); lo += w < v ? 1 : w === v ? .5 : 0; t++; } return lo / t; }
function draw(board, n, a, b) { // 0 à 0,45 : tirage couleur, quinte par les deux bouts, ventral
  if (n > 4 || n < 3) return 0;
  setBoard(board, n); const b0 = M[0] | M[1] | M[2] | M[3]; let d = 0;
  for (let s = 0; s < 4; s++) { const mine = ((a & 3) === s) + ((b & 3) === s); if (mine && PC[M[s]] + mine === 4) d += .3; }
  const all = b0 | 1 << (a >> 2) | 1 << (b >> 2);
  if (!ST[all]) { let o = 0; for (let r = 0; r < 13; r++) if (!(all >> r & 1) && ST[all | 1 << r] && ST[all | 1 << r] !== ST[b0 | 1 << r]) o++; d += o > 1 ? .24 : o ? .11 : 0; }
  return Math.min(d, .45);
}

/* ---------- une main de poker ---------- */
const PRO = {
  reg: { n: 'Régulier', open: 1, call: 1, jam: 1, limp: 0, bluff: .3, agg: .8, def: .95, dj: [.025, .25] },
  nit: { n: 'Serré', open: .62, call: .6, jam: .65, limp: .05, bluff: .04, agg: .6, def: .68, dj: [.018, .3] },
  sta: { n: 'Payeur', open: .95, call: 1.9, jam: .9, limp: .6, bluff: .05, agg: .45, def: 1.3, dj: [.045, .25] },
  man: { n: 'Agressif', open: 1.6, call: 1.35, jam: 1.6, limp: 0, bluff: .62, agg: .95, def: 1.05, dj: [.13, .5] }
};
const JAMS = [4, 6, 8, 10, 12], JAM = [[], [.85, .79, .73, .69, .64], [.66, .5, .44, .41, .36], [.6, .41, .34, .32, .31], [.56, .33, .31, .27, .23], [.54, .3, .26, .21, .2]]; // issu de solvePush, 6 joueurs, ante 12,5 %
const jamPct = (K, S) => { const t = JAM[clamp(K, 1, 5)]; let i = 0; while (i < 4 && S > JAMS[i]) i++; return t[i]; };
const OPEN = [0, .42, .43, .28, .22, .165];

function newHand({ n = 6, btn = 0, stacks, prof, ante = .125, rand, hero = 0, holes, board }) {
  const s = { n, btn, prof: prof.slice(), hero, ante, stack: stacks.map(r2), start: stacks.map(r2), bet: Array(n).fill(0), put: Array(n).fill(0), fold: Array(n).fill(false), acted: Array(n).fill(false), holes: [], run: [], bl: 0, st: 0, cur: 1, inc: 1, nr: 0, agg: -1, wid: 1, own: Array(n).fill(0), act: -1, log: [], done: false };
  const deck = [...Array(52).keys()], fix = (holes || []).flat().filter(x => x != null).concat(board || []);
  const free = deck.filter(c => !fix.includes(c)); for (let i = free.length - 1; i > 0; i--) { const j = rand() * (i + 1) | 0; [free[i], free[j]] = [free[j], free[i]]; }
  for (let i = 0; i < n; i++) s.holes.push(holes && holes[i] ? holes[i].slice() : [free.pop(), free.pop()]);
  s.run = (board || []).slice(); while (s.run.length < 5) s.run.push(free.pop());
  const pay = (i, x, live) => { x = Math.min(x, s.stack[i]); s.stack[i] = r2(s.stack[i] - x); s.put[i] = r2(s.put[i] + x); if (live) s.bet[i] = r2(s.bet[i] + x); };
  for (let i = 0; i < n; i++) if (s.stack[i] <= 0) s.fold[i] = true; else pay(i, ante);
  const sb = sbOf(s), bb = bbOf(s); pay(sb, .5, 1); pay(bb, 1, 1);
  s.act = nextActor(s, bb); if (s.act < 0) finish(s); return s;
}
const nextSeat = (s, i) => (i + 1) % s.n;
const sbOf = s => s.n === 2 ? s.btn : nextSeat(s, s.btn), bbOf = s => nextSeat(s, sbOf(s));
const POS = { 2: ['SB', 'BB'], 3: ['BTN', 'SB', 'BB'], 4: ['BTN', 'SB', 'BB', 'CO'], 5: ['BTN', 'SB', 'BB', 'HJ', 'CO'], 6: ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'] };
const posOf = (s, i) => POS[s.n][(i - s.btn + s.n) % s.n];
const potOf = s => { let t = 0; for (const x of s.put) t += x; return r2(t); };
function nextActor(s, from) { let i = from; for (let k = 0; k < s.n; k++) { i = nextSeat(s, i); if (!s.fold[i] && s.stack[i] > 0 && (!s.acted[i] || s.bet[i] < s.cur)) { if (s.bet[i] >= s.cur) { let o = 0; for (let j = 0; j < s.n; j++) if (j !== i && !s.fold[j] && s.stack[j] > 0) o++; if (!o) continue; } return i; } } return -1; }
const toCall = (s, i) => r2(Math.min(s.cur - s.bet[i], s.stack[i]));
const effOf = (s, i) => { let m = 0; for (let j = 0; j < s.n; j++) if (j !== i && !s.fold[j]) m = Math.max(m, s.stack[j] + s.bet[j]); return r2(Math.min(m, s.stack[i] + s.bet[i])); };
function behind(s, i) { let k = 0, j = i; while (k < s.n) { j = nextSeat(s, j); if (j === i) break; if (!s.fold[j] && s.stack[j] > 0 && (!s.acted[j])) k++; } return k; }

/* contexte de décision : tout ce que la stratégie d'un adversaire regarde (sauf ses cartes) */
function ctxOf(s, i, prof) {
  const P = prof || s.prof[i], tc = toCall(s, i), pot = potOf(s), eff = effOf(s, i), live = s.fold.reduce((a, f, j) => a + (!f && j !== i), 0);
  const c = { P, st: s.st, tc, w: [0, 0, 0, 0, 0], to: [0, 0, 0, 0, 0], live, a: 0, b: 0, k: '' };
  const all = r2(s.stack[i] + s.bet[i]); c.to[4] = all;
  const oppAll = s.cur >= 1 && s.agg >= 0 && s.stack[s.agg] === 0, cap = tc >= s.stack[i];
  if (s.st === 0) {
    const K = Math.max(1, behind(s, i)), isBB = i === bbOf(s), pr = PRO[P];
    // largeur que la table prête à un tapis préflop profond : elle se resserre avec la profondeur
    const seen = P === 'nit' ? .025 : clamp(8 / eff, .03, .5);
    let limp = 0; for (let j = 0; j < s.n; j++) if (j !== i && !s.fold[j] && s.acted[j] && s.nr === 0) limp++;
    c.to[2] = r2(s.nr === 0 ? 2.2 + limp : Math.max(s.cur * (s.nr === 1 ? 3 : 2.3), s.cur + s.inc));
    if (s.nr === 0) {
      if (eff <= 12.5) { c.k = 'jam0'; c.a = Math.min(.95, jamPct(K, eff) * pr.jam * (limp ? .6 : 1)); c.b = isBB ? 1 : 0; c.w[4] = c.a; c.w[2] = c.a; }
      else { c.k = isBB || limp ? 'iso' : 'open'; const O = s.n === 2 && !isBB ? .8 : isBB ? .16 : OPEN[clamp(K, 1, 5)] * (limp ? .6 : 1); c.a = Math.min(.95, O * pr.open); c.b = isBB ? 1 : limp ? .4 * pr.call : 0; c.w[2] = c.a; c.w[4] = seen; }
    } else {
      const A = clamp(s.wid, .012, 1), odds = tc / (pot + tc);
      if (oppAll || cap || tc >= .42 * s.stack[i]) { c.k = 'vsjam'; c.a = clamp(A * clamp(1.15 - 1.3 * odds, .3, .95) * pr.call, .008, .97); c.b = oppAll || cap ? 1 : 0; c.w[4] = c.a; c.w[2] = c.a; }
      else {
        c.k = 'vsr'; const sh = eff <= 22; const T = A * (sh ? .34 : .2) * Math.min(1.5, pr.jam);
        const F = (isBB ? Math.min(.8, A * 1.1 + .14) : i === sbOf(s) && s.n > 2 ? .35 * A : s.nr > 1 ? Math.max(.7 * A, .62 * s.own[i]) : .5 * A) * pr.call * clamp(1.5 - 1.6 * odds, .4, 1.1);
        c.a = clamp(T, .008, .5); c.b = clamp(T + F, .01, .97); c.sh = sh ? 1 : 0; c.w[2] = c.a; c.w[4] = sh ? Math.max(c.a, seen) : seen;
      }
    }
  } else {
    const before = Math.max(.5, pot - tc);
    c.f = r2(tc / Math.max(.5, pot - s.cur - 0)); c.nr = s.nr; c.spr = r2((eff - s.cur) / pot); c.ini = s.agg0 === i ? 1 : 0;
    if (!tc) { c.k = 'chk'; c.to[2] = r2(Math.max(1, pot * .33)); c.to[3] = r2(Math.max(1, pot * .75)); }
    else { c.k = 'bet'; c.to[2] = c.to[3] = r2(Math.max(s.cur * 2.7, s.cur + s.inc)); }
    c.cap = cap || oppAll ? 1 : 0; void before;
    c.w[2] = c.w[3] = c.w[4] = .3;
  }
  for (const q of [2, 3]) if (c.to[q] >= .55 * all) c.to[q] = all; // relance qui engage : tapis
  if (s.st === 0 && c.k === 'open' && c.to[2] >= all) c.to[2] = all;
  return c;
}
/* probabilités [fold, check ou call, petite mise, grosse mise, tapis] ; x = force, d = tirage */
function probs(c, x, d, o) {
  o[0] = o[1] = o[2] = o[3] = o[4] = 0; const p = PRO[c.P];
  if (c.st === 0) {
    const inTop = a => 1 / (1 + Math.exp((x - a) / (.008 + .05 * a))), A = inTop(c.a);
    switch (c.k) {
      case 'jam0': o[4] = A; if (c.tc) o[0] = 1 - A; else o[1] = 1 - A; break;
      case 'open': { const jm = c.P === 'man' ? .06 * inTop(.2) : 0; o[2] = A * (1 - p.limp) * (1 - jm); o[4] = A * jm; o[1] = A * p.limp; o[0] = 1 - o[1] - o[2] - o[4]; break; }
      case 'iso': o[2] = A * (1 - p.limp * .6); { const B = c.tc ? inTop(Math.max(c.b, c.a)) : 1; o[1] = Math.max(0, B - o[2]); o[0] = 1 - o[1] - o[2]; } break;
      case 'vsjam': o[c.b ? 1 : 4] = A; o[0] = 1 - A; break;
      default: { const B = Math.max(A, inTop(c.b)), dj = c.sh ? 0 : p.dj[1] * inTop(p.dj[0]); const t = A * (c.P === 'sta' ? .6 : .9); if (c.sh) o[4] = t; else { o[4] = dj; o[2] = Math.max(0, t - dj); } o[1] = Math.max(0, B - o[2] - o[4]); o[0] = Math.max(0, 1 - o[1] - o[2] - o[4]); }
    }
    return o;
  }
  const mw = c.live - 1;
  if (c.k === 'chk') {
    const thr = [0, .7, .76, .8][c.st] + .05 * mw + (c.P === 'sta' ? .06 : c.P === 'man' ? -.08 : 0);
    const pv = p.agg * sig((x - thr) / .045);
    const pb = Math.min(.9, p.bluff * ((c.ini ? 1 : .4) * sig((.48 - x) / .06) * (c.st === 3 ? .75 : .6) + 1.4 * d) * (mw > 0 ? .35 : 1));
    const nuts = sig((x - .91) / .025), t = pv + (1 - pv) * pb, pol = t > 0 ? (pv * nuts + (1 - pv) * pb) / t : 0;
    let al = c.spr <= 3 && c.st > 1 ? pol * (c.P === 'man' ? .35 : c.P === 'reg' ? .16 : .12) * (c.st === 3 ? 1.3 : .7) : 0; if (c.spr <= .8) al = .75;
    const big = .25 + .5 * pol; o[4] = t * al; o[3] = t * (1 - al) * big; o[2] = t * (1 - al) * (1 - big); o[1] = 1 - t; return o;
  }
  const raised = c.nr > 1 ? .6 : 1, cont = 1 / (1 + c.f) * p.def * [0, .95, .88, .8][c.st] * (mw > 0 ? .8 : 1) * raised;
  const pc = sig((x + (c.st < 3 ? d * (c.f > 1 ? .7 : 1) : 0) - (1 - Math.min(.97, cont))) / .04);
  let r = 0; if (!c.cap) r = Math.min(.95, p.agg * .7 * sig((x - (c.nr > 1 ? .96 : .925)) / .012) + p.bluff * (c.st === 3 ? .025 : .1) * (d > .1 ? 1.5 : sig((.5 - x) / .06)));
  o[2] = r; o[1] = (1 - r) * pc; o[0] = (1 - r) * (1 - pc); return o;
}
const TMP = new Float64Array(5);
function pickSlot(p, u) { let a = 0; for (let i = 0; i < 5; i++) { a += p[i]; if (u < a) return i; } return p[1] ? 1 : 0; }
function actionOf(c, slot) { return slot === 0 ? { t: 'f' } : slot === 1 ? { t: 'c' } : { t: 'r', to: c.to[slot] }; }

function apply(s, a, wid) {
  const i = s.act;
  if (a.t === 'f') s.fold[i] = true;
  else {
    let to = a.t === 'c' ? Math.min(s.cur, r2(s.bet[i] + s.stack[i])) : Math.min(a.to, r2(s.bet[i] + s.stack[i])); to = r2(Math.max(to, s.bet[i]));
    const x = r2(to - s.bet[i]); s.stack[i] = r2(s.stack[i] - x); if (s.stack[i] < .012) { s.put[i] = r2(s.put[i] + s.stack[i]); s.stack[i] = 0; } s.put[i] = r2(s.put[i] + x); s.bet[i] = to;
    if (to > s.cur) { s.inc = Math.max(s.inc, r2(to - s.cur)); s.cur = to; s.nr++; s.agg = i; s.wid = wid || .1; s.own[i] = s.wid; for (let j = 0; j < s.n; j++) if (j !== i) s.acted[j] = false; }
  }
  s.acted[i] = true;
  let alive = 0; for (const f of s.fold) if (!f) alive++;
  if (alive < 2) return finish(s);
  const nx = nextActor(s, i); if (nx >= 0) { s.act = nx; return; }
  let can = 0; for (let j = 0; j < s.n; j++) if (!s.fold[j] && s.stack[j] > 0) can++;
  if (s.st === 3 || can < 2) return finish(s);
  s.agg0 = s.agg; s.st++; s.bl = s.st + 2; s.bet.fill(0); s.acted.fill(false); s.cur = 0; s.inc = 1; s.nr = 0; s.agg = -1;
  s.act = nextActor(s, s.btn); if (s.act < 0) finish(s);
}
function finish(s) {
  s.done = true; s.act = -1; const live = []; for (let i = 0; i < s.n; i++) if (!s.fold[i]) live.push(i);
  s.show = live.length > 1; if (s.show) { s.bl = 5; s.st = 3; }
  const win = Array(s.n).fill(0); let v = [];
  if (s.show) { setBoard(s.run, 5); v = s.holes.map((h, i) => s.fold[i] ? -1 : evalWith(h[0], h[1])); }
  const lv = [...new Set(live.map(i => s.put[i]))].sort((a, b) => a - b); let prev = 0; const top = lv[lv.length - 1];
  for (const l of lv) { let pot = 0; for (let i = 0; i < s.n; i++) pot += Math.max(0, Math.min(s.put[i], l === top ? Infinity : l) - prev); const el = live.filter(i => s.put[i] >= l); let w = el; if (el.length > 1) { const m = Math.max(...el.map(i => v[i])); w = el.filter(i => v[i] === m); } for (const i of w) win[i] += pot / w.length; prev = l; }
  s.win = win.map(r2); s.score = v; for (let i = 0; i < s.n; i++) s.stack[i] = r2(s.stack[i] + win[i]);
}
/* joue l'action d'un adversaire et garde le contexte dans l'historique */
function strength(s, i) { const [a, b] = s.holes[i]; return s.st === 0 ? TOPF[classOf(a, b)] : pctAll(s.run.slice(0, s.bl))[CI[a * 52 + b]]; }
function botAct(s, rand, prof) { const i = s.act, c = ctxOf(s, i, prof), [a, b] = s.holes[i]; probs(c, strength(s, i), s.st ? draw(s.run, s.bl, a, b) : 0, TMP); const q = pickSlot(TMP, rand()), act = actionOf(c, q); s.log.push({ i, q, c, bl: s.bl, a: act, pot: potOf(s), cur: s.cur }); apply(s, act, c.w[q]); return act; }
function heroAct(s, act) { const i = s.act, c = ctxOf(s, i, 'reg'); let q = act.t === 'f' ? 0 : act.t === 'c' ? 1 : act.to >= s.stack[i] + s.bet[i] ? 4 : 2; s.log.push({ i, q, c, bl: s.bl, a: act, pot: potOf(s), cur: s.cur, h: 1 }); apply(s, act, c.w[q] || .1); }

/* range d'un adversaire déduite de ses actions (Bayes sur sa vraie stratégie) */
function posterior(s, i) {
  const w = new Float32Array(NC).fill(1), o = new Float64Array(5);
  for (const e of s.log) if (e.i === i) {
    const bd = s.run.slice(0, e.bl), pc = e.c.st ? pctAll(bd) : null;
    for (let k = 0; k < NC; k++) { if (pc && pc[k] < 0) { w[k] = 0; continue; } probs(e.c, pc ? pc[k] : TOPF[CLS[k]], pc ? draw(bd, e.bl, C1[k], C2[k]) : 0, o); let p = o[e.q]; if (e.q === 2 || e.q === 3) p = e.c.to[2] === e.c.to[3] ? o[2] + o[3] : p; w[k] *= p + .0008; }
  }
  const dead = new Uint8Array(52); for (const c of s.run.slice(0, s.bl)) dead[c] = 1; for (const c of s.holes[s.hero]) dead[c] = 1;
  for (let k = 0; k < NC; k++) if (dead[C1[k]] || dead[C2[k]]) w[k] = 0;
  let m = 0; for (const x of w) if (x > m) m = x; if (m) for (let k = 0; k < NC; k++) w[k] /= m; return w;
}
function gridOf(w) { const g = new Float32Array(169), n = new Float32Array(169); for (let k = 0; k < NC; k++) { g[CLS[k]] += w[k]; n[CLS[k]]++; } let m = 0; const o = Array.from(g, (x, i) => { const v = x / n[i]; if (v > m) m = v; return v; }); return m ? o.map(v => v / m) : o; }
const cum = w => { const c = new Float64Array(NC); let t = 0; for (let k = 0; k < NC; k++) c[k] = t += w[k]; return c; };
const samp = (c, u) => { const x = u * c[NC - 1]; let a = 0, b = NC - 1; while (a < b) { const m = a + b >> 1; if (c[m] > x) b = m; else a = m + 1; } return a; };
const clone = s => ({ ...s, stack: s.stack.slice(), bet: s.bet.slice(), put: s.put.slice(), fold: s.fold.slice(), acted: s.acted.slice(), own: s.own.slice(), holes: s.holes, run: s.run, log: [] });

function candidates(s) {
  const i = s.act, all = r2(s.stack[i] + s.bet[i]), tc = toCall(s, i), pot = potOf(s), o = []; if (tc) o.push({ t: 'f' }); o.push({ t: 'c' });
  let opp = 0; for (let j = 0; j < s.n; j++) if (j !== i && !s.fold[j] && s.stack[j] > 0) opp++;
  if (tc < s.stack[i] && opp) {
    const eff = effOf(s, i), R = [];
    if (s.st === 0) R.push(ctxOf(s, i, 'reg').to[2]); else if (!tc) R.push(pot * .33, pot * .75); else R.push(Math.max(s.cur * 2.7, s.cur + s.inc));
    for (const x of R) { const y = r2(Math.max(x, s.cur + s.inc)); if (y < .55 * all) o.push({ t: 'r', to: y }); }
    if (s.st === 0 ? eff <= 120 : (eff - s.cur) / pot <= 4 || eff <= 15) o.push({ t: 'r', to: all });
    if (o.every(a => a.t !== 'r')) o.push({ t: 'r', to: all });
  }
  return o;
}
const same = (a, b) => a.t === b.t && (a.t !== 'r' || Math.abs(a.to - b.to) < .011);

/* EV de chaque option, par rapport à « fold » (ou à l'état actuel) : mêmes tirages pour toutes les options */
function evaluate(s, extra, N = 1400, seed = 1) {
  const h = s.act, cands = candidates(s); if (extra && !cands.some(a => same(a, extra))) cands.push(extra);
  const opp = []; for (let j = 0; j < s.n; j++) if (j !== h && !s.fold[j]) opp.push({ j, w: posterior(s, j) }); for (const o of opp) o.c = cum(o.w);
  const base = s.stack[h], rand = rng(seed), C = cands.length, sum = Array(2 * C).fill(0), dif = sum.map(() => Array(2 * C).fill(0)); let eqs = 0, cnt = 0;
  const [h1, h2] = s.holes[h], res = new Float64Array(2 * cands.length), o5 = new Float64Array(5), quick = opp.length === 1 && cands.every(a => a.t !== 'r');
  if (quick) N = Math.max(N, 12000);
  for (let n = 0; n < N; n++) {
    const used = new Uint8Array(52); used[h1] = used[h2] = 1; for (let q = 0; q < s.bl; q++) used[s.run[q]] = 1;
    const holes = s.holes.slice(); let ok = true;
    for (const o of opp) { let t = 0, k; do { k = samp(o.c, rand()); } while ((used[C1[k]] || used[C2[k]]) && ++t < 40); if (t >= 40) { ok = false; break; } used[C1[k]] = used[C2[k]] = 1; holes[o.j] = [C1[k], C2[k]]; }
    if (!ok) continue;
    const run = s.run.slice(0, s.bl); while (run.length < 5) { const c = rand() * 52 | 0; if (!used[c]) { used[c] = 1; run.push(c); } }
    setBoard(run, 5); const hv = evalWith(h1, h2); let best = -1, tie = 1; for (const o of opp) { const v = evalWith(holes[o.j][0], holes[o.j][1]); if (v > best) best = v; if (v === hv) tie++; } eqs += hv > best ? 1 : hv === best ? 1 / tie : 0; cnt++;
    const memo = {}, sd = rand() * 4294967296;
    for (let q0 = 0; q0 < cands.length * 2; q0++) { // chaque option est suivie de deux façons : normale, puis prudente
      const q = q0 % cands.length, style = q0 < cands.length ? 'reg' : 'nit'; if (style === 'nit' && (quick || cands[q].t === 'f')) { res[q0] = res[q]; sum[q0] += res[q]; continue; }
      const g = clone(s); g.holes = holes; g.run = run; if (g.agg0 === undefined) g.agg0 = -1; const rr = rng(sd);
      const c0 = cands[q].t === 'r' ? ctxOf(g, h, 'reg') : null; apply(g, cands[q], c0 ? (cands[q].to >= base ? c0.w[4] : c0.w[2]) || .1 : 0);
      let guard = 0;
      while (!g.done && guard++ < 60) { if (g.fold[h]) break; const i = g.act, c = ctxOf(g, i, i === h ? style : null), a = holes[i][0], b = holes[i][1]; let x, d = 0; if (g.st === 0) x = TOPF[classOf(a, b)]; else { const mk = i * 8 + g.bl; if (memo[mk] === undefined) { memo[mk] = pctQuick(run, g.bl, a, b); memo[mk + 'd'] = draw(run, g.bl, a, b); } x = memo[mk]; d = memo[mk + 'd']; } probs(c, x, d, o5); const z = pickSlot(o5, rr()); apply(g, actionOf(c, z), c.w[z]); }
      res[q0] = g.stack[h] - base; sum[q0] += res[q0];
    }
    for (let a = 0; a < 2 * C; a++) for (let b = a + 1; b < 2 * C; b++) dif[a][b] += (res[a] - res[b]) ** 2;
  }
  const all = sum.map(x => x / cnt), pick = cands.map((_, q) => all[q + C] > all[q] ? q + C : q), ev = pick.map(q => all[q]), bi = ev.indexOf(Math.max(...ev));
  const seOf = q => { if (q === bi) return 0; const x = pick[q], y = pick[bi], [a, b] = x < y ? [x, y] : [y, x], m = all[a] - all[b]; return Math.sqrt(Math.max(0, dif[a][b] / cnt - m * m) / cnt); };
  const tc = toCall(s, h), pot = potOf(s);
  // pot réellement gagnable : on ne peut pas gagner plus que sa propre mise à chaque adversaire
  let winp = 0; const mine = r2(s.put[h] + tc); for (let j = 0; j < s.n; j++) if (j !== h) winp += Math.min(s.put[j], mine); winp = r2(winp + s.put[h]);
  return { cands: cands.map((a, q) => ({ a, ev: r2(ev[q]), se: r2(seOf(q)) })), best: bi, eq: eqs / cnt, need: tc ? tc / (winp + tc) : 0, pot, winp, tc, opp: opp.map(o => ({ j: o.j, grid: gridOf(o.w), pct: rangePct(o.w) })), n: cnt };
}
const rangePct = w => { let t = 0, n = 0; for (let k = 0; k < NC; k++) { t += w[k]; if (w[k] > 0) n++; } return t / n; };

/* ---------- équité range contre range avec tableau ---------- */
function equity(A, B, board = [], N = 30000, seed = 7) { // A, B : listes de classes ou combos [c1,c2]
  const toW = R => { const w = new Float32Array(NC), dead = new Set(board); if (R.cards) w[CI[R.cards[0] * 52 + R.cards[1]]] = 1; else { const st = new Set(R.set); for (let k = 0; k < NC; k++) if (st.has(CLS[k])) w[k] = 1; } for (let k = 0; k < NC; k++) if (dead.has(C1[k]) || dead.has(C2[k])) w[k] = 0; return w; };
  const wa = toW(A), wb = toW(B), a = cum(wa), b = cum(wb); if (!a[NC - 1] || !b[NC - 1]) return null; const r = rng(seed); let win = 0, tie = 0, n = 0;
  for (let t = 0; t < N; t++) { const x = samp(a, r()), y = samp(b, r()); if (C1[x] === C1[y] || C1[x] === C2[y] || C2[x] === C1[y] || C2[x] === C2[y]) continue; const run = board.slice(); while (run.length < 5) { const c = r() * 52 | 0; if (c === C1[x] || c === C2[x] || c === C1[y] || c === C2[y] || run.includes(c)) continue; run.push(c); } setBoard(run, 5); const p = evalWith(C1[x], C2[x]), q = evalWith(C1[y], C2[y]); if (p > q) win++; else if (p === q) tie++; n++; }
  return n ? { eq: (win + tie / 2) / n, win: win / n, tie: tie / n, n } : null;
}

/* ---------- générateur de situations : on joue de vraies mains jusqu'à trouver la bonne décision ---------- */
const PK = ['reg', 'nit', 'sta', 'man'];
const FIND = {
  deep: { cfg: r => ({ n: 6, S: 28 + r() * 70 }), ok: s => s.st === 0 && toCall(s, 0) >= 20 && TOPF[classOf(...s.holes[0])] < .2 },
  river: { cfg: r => ({ n: r() < .5 ? 6 : 3, S: 30 + r() * 60 }), ok: s => { const t = toCall(s, 0); if (s.st !== 3 || t < 8 || t < .4 * (potOf(s) - t)) return false; const x = strength(s, 0); return x > .55 && x < .965; } },
  bluff: { cfg: r => ({ n: r() < .5 ? 6 : 3, S: 22 + r() * 50 }), ok: s => { if (s.st < 2 || toCall(s, 0) || potOf(s) < 5 || s.fold.filter(f => !f).length !== 2) return false; const x = strength(s, 0); return x < .62 && s.stack[0] > potOf(s) * .5; } },
  value: { cfg: r => ({ n: r() < .5 ? 6 : 3, S: 22 + r() * 50 }), ok: s => { if (s.st < 1 || toCall(s, 0) || potOf(s) < 5) return false; const x = strength(s, 0); return x > .72; } },
  defense: { cfg: r => ({ n: 6, S: 18 + r() * 60 }), ok: s => s.st === 0 && s.nr === 1 && toCall(s, 0) < .35 * s.stack[0] && toCall(s, 0) > 0 && TOPF[classOf(...s.holes[0])] < .5 },
  post: { cfg: r => ({ n: r() < .5 ? 6 : 3, S: 22 + r() * 50 }), ok: s => { const t = toCall(s, 0); if (s.st < 1 || s.st > 2 || !t) return false; const x = strength(s, 0); return x > .4; } }
};
function findSpot(kind, seed, vs) {
  const r = rng(seed), F = FIND[kind]; vs = vs || PK[r() * 4 | 0];
  for (let t = 0; t < 60000; t++) {
    const { n, S } = F.cfg(r), prof = Array.from({ length: n }, (_, i) => i ? (r() < .5 ? vs : PK[r() * 4 | 0]) : 'reg');
    const s = newHand({ n, btn: r() * n | 0, stacks: Array.from({ length: n }, () => Math.max(12, Math.round(S * (.75 + r() * .5)))), prof, rand: r });
    while (!s.done) { if (s.act === 0) { if (F.ok(s) && (kind !== 'deep' && kind !== 'river' || s.prof[s.agg] === vs || t > 25000)) return s; } botAct(s, r, s.act === 0 ? 'reg' : null); }
  }
  return null;
}

/* situation prête à jouer, avec sa correction ; want = 'fold' ou 'go' pour équilibrer les bonnes réponses */
function makeSpot(kind, seed, vs, want, N = 3000) {
  let last = null;
  for (let t = 0; t < 7; t++) { const s = findSpot(kind, seed + t * 7919, vs); if (!s) continue; const e = evaluate(s, null, N, seed); last = { s, e, kind }; const b = e.cands[e.best].a.t, o = e.cands.map(x => x.ev).sort((a, b) => b - a), clear = o[0] - o[1] > .02 * e.pot; if (clear && (!want || (want === 'fold') === (b === 'f' || b === 'c' && !e.tc))) break; }
  return last;
}

const API = { RK, CAT, NAMES, NCOMB, IDX, C1, C2, CLS, CI, PRO, FIND, rng, r2, clamp, evalCards, classOf, parseRange, rangeText, pctOf, loadEq, eqVs, topRange, solvePush, newHand, posOf, sbOf, bbOf, potOf, toCall, effOf, behind, ctxOf, botAct, heroAct, apply, posterior, gridOf, candidates, same, evaluate, equity, findSpot, makeSpot, strength, clone, topF: i => TOPF[i], ready: () => !!EQ };
root.Poker = API;
if (typeof module !== 'undefined') module.exports = API;
// côté Web Worker : reçoit {id, f, a} et renvoie {id, r}
if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) root.onmessage = e => { const { id, f, a } = e.data; let r = null, err = null; try { r = f === 'loadEq' ? (loadEq(a[0]), 1) : API[f](...a); } catch (x) { err = String(x); } root.postMessage({ id, r, err }); };
})(typeof self !== 'undefined' ? self : globalThis);

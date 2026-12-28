/* Préflop : tableaux de référence, tapis ou fold calculé, et tirage des questions. */
(function (root) {
'use strict';
const P = root.Poker, { CLS, NAMES } = P, nf = Core.nf;
const SRC = { ps: ['PokerSkill, ranges d’ouverture', 'https://www.pokerskill.com/charts/opening-ranges/'], ps2: ['PokerSkill, ranges préflop', 'https://www.pokerskill.com/charts/preflop/'] };
const RFI = {
  UTG: '44+, A3s+, K7s+, Q9s+, J9s+, T8s+, 98s, 76s, AJo+, KQo', HJ: '33+, A2s+, K5s+, Q8s+, J8s+, T8s+, 97s+, 87s, 76s, 65s, 54s, ATo+, KJo+, QJo',
  CO: '22+, A2s+, K4s+, Q6s+, J8s+, T7s+, 97s+, 86s+, 75s+, 65s, 54s, A9o+, KTo+, QTo+, JTo', BTN: '22+, A2s+, K2s+, Q2s+, J4s+, T6s+, 96s+, 85s+, 74s+, 64s+, 53s+, 43s, A5o+, K8o+, Q9o+, J9o+, T9o, 98o',
  SB: '22+, A2s+, K4s+, Q6s+, J7s+, T7s+, 96s+, 86s+, 76s, 65s, 54s, A5o+, K9o+, QTo+, JTo'
};
const PN = { UTG: 'UTG', HJ: 'Hijack', CO: 'Cutoff', BTN: 'Bouton', SB: 'Petite blinde', BB: 'Grosse blinde' };
const CH = [
  ...Object.keys(RFI).map(k => ({ id: 'rfi-' + k, g: 'Ouvrir', n: PN[k], L: { r: RFI[k] }, src: 'ps', note: k === 'SB' ? 'Range simplifiée par son auteur, relance à 3 bb. Les écoles divergent sur cette position.' : 'Table de 6, 100 bb, relance à 2,5 bb, sans ante. Avec les antes et moins de tapis, on ouvre un peu plus au bouton.' })),
  { id: 'btn-co', g: 'Face à une relance', n: 'Bouton contre cutoff', L: { r: 'QQ+, AKs, AQs, A9s, A7s, A6s, Q9s, J9s, AKo', c: '22-JJ, AJs, ATs, A8s, A5s-A2s, KQs-K7s, QJs, QTs, JTs, T9s, T8s, 98s, 87s, 76s, 65s, 54s, AQo, AJo, KQo, KJo' }, src: 'ps2', note: '100 bb, ouverture à 2,5 bb, sur-relance vers 8,5 bb. Seule l’action la plus fréquente de chaque main est montrée.' },
  { id: 'bb-btn', g: 'Face à une relance', n: 'Grosse blinde contre bouton', L: { c: '22+, A2s+, K2s+, Q2s+, J2s+, T6s+, 95s+, 85s+, 74s+, 63s+, 52s+, 42s+, A2o+, K6o+, Q8o+, J8o+, T8o+, 98o, 87o' }, src: 'ps', note: '100 bb. Toutes les mains à défendre, en payant ou en sur-relançant, contre une ouverture du bouton.' },
];
const cells = L => { const a = Array(169).fill('.'); for (const k of ['c', 'r', 'j']) if (L[k]) for (const i of P.parseRange(L[k]).set) a[i] = k; return a; };
const ORD = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

const cellGrid = (cs, codes) => cs.map(x => ({ w: 1, r: 1, f: codes.map(c => +(c === x)), e: null, q: null }));
/* ---- grilles calculées selon les paramètres de la partie ---- */
const FMT = { mtt: { n: 'Tournoi', pl: 6, S: 40, ante: .125 }, ko: { n: 'Tournoi à primes', pl: 6, S: 40, ante: .125 }, spin: { n: 'Expresso', pl: 3, S: 25, ante: 0 }, hu: { n: 'Heads-up', pl: 2, S: 20, ante: .125 }, cash: { n: 'Cash game', pl: 6, S: 100, ante: 0 } };
const PH = { loin: ['Loin des places payées', 1], proche: ['Bulle proche', 1.25], bulle: ['Bulle', 1.6], tf: ['Table finale', 1.4], ticket: ['Satellite, près du ticket', 2.2] };
const SEATS = { 2: ['BTN', 'BB'], 3: ['BTN', 'SB', 'BB'], 4: ['CO', 'BTN', 'SB', 'BB'], 5: ['HJ', 'CO', 'BTN', 'SB', 'BB'], 6: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'], 7: ['UTG', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'], 8: ['UTG', 'UTG+1', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'], 9: ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'] };
const SIT = { open: 'Personne n’a ouvert', vo: 'Face à une relance', vj: 'Face à un tapis', v3: 'Sur-relancé' };
/* q : {fmt, pl, S, ante (par joueur), ph, B, sit, me, op, pf} ; me et op sont des noms de places */
const base = f => ({ fmt: f, pl: FMT[f].pl, S: FMT[f].S, ante: FMT[f].ante, ph: 'loin', B: f === 'ko' ? 5 : 0, sit: 'open', me: SEATS[FMT[f].pl][0], op: null, pf: false });
function fix(q) { // rend la combinaison possible : places existantes, ordre de parole respecté
  const L = SEATS[q.pl], last = L.length - 1; if (q.fmt === 'hu') q.pl = 2; if (!L.includes(q.me)) q.me = L[Math.max(0, L.length - 3)]; let i = L.indexOf(q.me);
  if (q.sit === 'open' || q.sit === 'v3') { if (i === last) q.me = L[i = last - 1]; } else if (i === 0) q.me = L[i = last];
  if (q.sit === 'open') q.op = null; else { let j = L.indexOf(q.op); if (q.sit === 'v3') { if (j <= i) j = last; } else if (j < 0 || j >= i) j = Math.max(0, i - 1); q.op = L[j]; }
  if (q.S > 20) q.pf = false; if (q.sit === 'vj' && q.S > 25) q.S = 25; if (q.fmt !== 'ko') q.B = 0; if (q.fmt === 'cash' || q.fmt === 'hu' || q.fmt === 'spin') q.ph = 'loin'; return q;
}
const openSize = (q, K) => q.fmt === 'cash' ? (K === 1 && q.pl > 2 ? 3 : 2.5) : q.pl === 2 ? 2 : K === 1 ? (q.S >= 40 ? 3 : 2.5) : q.S >= 50 ? 2.3 : q.S > 25 ? 2.1 : 2;
let W = null, id = 0; const wait = new Map(), cache = new Map();
function engine(e) {
  const k = JSON.stringify(e); if (cache.has(k)) return cache.get(k);
  if (!W) { W = new Worker('js/pfworker.js'); W.onmessage = m => { const p = wait.get(m.data.id); wait.delete(m.data.id); p && (m.data.err ? p[1](new Error(m.data.err)) : p[0](m.data.r)); }; W.onerror = () => { for (const p of wait.values()) p[1](new Error('calcul préflop indisponible')); wait.clear(); }; }
  const p = new Promise((ok, no) => { wait.set(++id, [ok, no]); W.postMessage({ id, q: e }); }); cache.set(k, p); p.catch(() => cache.delete(k)); if (cache.size > 80) cache.delete(cache.keys().next().value); return p;
}
async function grille(q0) {
  const q = fix({ ...q0 }), L = SEATS[q.pl], me = L.indexOf(q.me), op = q.op ? L.indexOf(q.op) : -1, o = q.sit === 'open' || q.sit === 'v3' ? me : op, K = L.length - 1 - o, S = Math.round((q.S - q.ante) * 1000) / 1000, r = openSize(q, K), pfo = q.pf || q.sit === 'vj';
  const R = await engine({ K, S, n: q.pl, A: q.ante * q.pl, r, B: q.B, bf: PH[q.ph][1], rk: q.fmt === 'cash' ? .04 : 0, limp: K === 1 && !pfo && q.fmt !== 'cash', jam: q.S <= 25, pf: pfo, it: pfo ? 500 : 220 });
  const post = p => p === 'BB' ? 1 : p === 'SB' || (q.pl === 2 && p === 'BTN') ? .5 : 0, dead = q.ante * q.pl + 1.5, Fo = { t: 'f', n: 'Fold', d: '', col: 'f' }; let A, D, pot, sh = 0;
  if (q.sit === 'open') { D = R.open; A = [Fo, { t: 'r', n: 'Relance', d: nf(r), col: 'b2' }, { t: 'a', n: 'Tapis', d: nf(S), col: 'a' }, { t: 'c', n: 'Compléter', d: nf(.5), col: 'c' }]; pot = dead; }
  else { const J = R.J[(q.sit === 'v3' ? op : me) - o - 1], ai = J.t >= S - .01;
    if (q.sit === 'vo') { D = J.vo; A = [Fo, { t: 'c', n: 'Call', d: nf(r - post(q.me)), col: 'c' }, ai ? { t: 'a', n: 'Tapis', d: nf(S), col: 'a' } : { t: 'r', n: 'Sur-relance', d: nf(J.t), col: 'b2' }]; pot = dead + r - post(q.op); }
    else if (q.sit === 'vj') { D = J.vj; A = [Fo, { t: 'c', n: 'Call', d: nf(S - post(q.me)), col: 'c', amt: S - post(q.me) }]; pot = dead + S - post(q.op); }
    else { D = J.v3; A = [Fo, { t: 'c', n: 'Call', d: nf(J.t - r), col: 'c', amt: J.t - r }, { t: 'a', n: 'Tapis', d: nf(S), col: 'a' }]; pot = dead + r - post(q.me) + J.t - post(q.op); sh = r - post(q.me); }
    q.t3 = J.t; }
  let use = D.s.map((s, a) => a); const mass = a => { let t = 0; D.s[a].forEach((x, i) => t += x * P.NCOMB[i]); return t / 1326; }; use = use.filter(a => a === 0 || (a < 2 && !(q.sit === 'open' && pfo)) || mass(a) > .003 || (q.sit === 'open' && a === 2 && q.S <= 20)); if (q.sit === 'v3') use = use.filter(a => A[a]);
  A = use.map(a => A[a]); const E = use.map(a => D.e[a]), s = use.map(a => D.s[a]);
  const grid = Array.from({ length: 169 }, (_, i) => { let t = 0; for (const x of s) t += x[i]; const f = s.map(x => { const y = t ? x[i] / t : 0; return y < .03 ? 0 : y > .97 ? 1 : y; }); const v = f.reduce((a, x, j) => a + x * (E[j][i] + sh), 0); return { w: 1, r: 1, f, e: v, q: null, E: E.map(x => x[i] + sh) }; });
  return { q, acts: A, a: A, grid, pot, S, r, exact: pfo, dead };
}
const total = v => { const f = v.acts.map(() => 0); v.grid.forEach((g, i) => { let t = 0; g.f.forEach(x => t += x); g.f.forEach((x, a) => f[a] += x / (t || 1) * P.NCOMB[i] / 1326); }); return f; };
const title = q => ({ open: `${q.me}, ouvrir ou passer`, vo: `${q.me} contre relance ${q.op}`, vj: `${q.me} contre tapis ${q.op}`, v3: `${q.me} sur-relancé par ${q.op}` }[q.sit]);
const ctx = q => `${FMT[q.fmt].n}, ${q.pl === 2 ? 'à deux' : q.pl + ' joueurs'}, ${nf(q.S)} bb${q.ph !== 'loin' ? ', ' + PH[q.ph][0].toLowerCase() : ''}${q.B ? `, prime ${nf(q.B)} bb` : ''}`;
function asView(g, i) { // vue notée pour l'entraînement
  return { pre: true, ty: 'act', acts: g.acts, a: g.acts, grid: g.grid, cls: i, ev: true, exact: g.exact, q: g.q,
    judge(x) { const c = g.grid[i], E = c.E, F = c.f, b = E.indexOf(Math.max(...E)), top = F.indexOf(Math.max(...F)), t = g.acts[x].t; let loss = x === top || x === b ? 0 : Math.max(0, E[b] - E[x]); const lp = loss / g.pot, gr = x === top || x === b ? 4 : lp < .02 || F[x] >= .25 ? 3 : lp < .06 ? 2 : lp < .2 ? 1 : 0, bt = g.acts[top].t, rk = z => z === 'f' ? 0 : z === 'c' ? 1 : 2;
      return { g: gr, loss, lp, E, F, top, bi: b, i: x, ty: gr > 2 ? null : t === 'f' ? 'fold' : bt === 'f' && t === 'c' ? 'call' : rk(t) < rk(bt) ? 'passif' : rk(t) > rk(bt) ? 'agressif' : 'taille' }; } };
}
const rnd = Math.random, one = a => a[rnd() * a.length | 0], rint = (a, b) => a + Math.floor(rnd() * (b - a + 1)); let last = '';
/* question : kind = open | vo | vj | v3 | court, ou une grille fixe ; prof = format choisi par le joueur */
async function question(kind, hard, prof, fixed) {
  let q;
  if (fixed) q = { ...fixed }; else {
    q = { ...base(prof.fmt), pl: prof.pl, ante: prof.ante, ph: prof.ph, B: prof.B }; const hu = kind === 'hupush' || kind === 'hucall'; if (hu) { q = { ...base('hu') }; kind = kind === 'hupush' ? 'court' : 'vj'; }
    const L = SEATS[q.pl], n = L.length - 1, d = { court: [10, 20], moyen: [21, 45], profond: [46, 100] }[prof.dep] || [12, 100]; q.S = kind === 'court' || kind === 'vj' ? rint(hu ? 4 : 5, 14) : Math.max(kind === 'v3' ? 18 : 10, rint(d[0], d[1])); q.sit = kind === 'court' ? 'open' : kind; q.pf = kind === 'court';
    let g = 0; do { if (q.sit === 'open') q.me = L[rint(0, n - 1)]; else if (q.sit === 'v3') { const i = rint(0, n - 1); q.me = L[i]; q.op = L[rint(i + 1, n)]; } else { const i = rnd() < .5 ? n : rint(1, n); q.me = L[i]; q.op = L[rint(0, i - 1)]; } } while (q.sit + q.me + q.op === last && ++g < 5); last = q.sit + q.me + q.op;
  }
  const g = await grille(q), gap = c => { const E = [...c.E].sort((a, b) => b - a); return E[0] - E[1]; }, gs = g.grid.map(gap), lim = [...gs].sort((a, b) => a - b)[hard ? 45 : 75], reach = q.sit === 'v3' ? (await grille({ ...g.q, sit: 'open', op: null, pf: false })).grid.map(c => 1 - c.f[0]) : null; let k, z = 0;
  do k = rnd() * 1326 | 0; while (++z < 4000 && ((reach && reach[CLS[k]] < .3) || (gs[CLS[k]] > lim && rnd() > (hard ? .01 : .12))));
  q = g.q; const v = asView(g, CLS[k]), L = SEATS[q.pl], me = L.indexOf(q.me), op = L.indexOf(q.op), o = q.sit === 'vo' || q.sit === 'vj' ? op : me, post = p => p === 'BB' ? 1 : p === 'SB' || (q.pl === 2 && p === 'BTN') ? .5 : 0;
  const seats = L.map((p, i) => { let b = post(p), out = q.sit === 'open' ? i < me : q.sit === 'v3' ? i !== me && i !== op : i !== op && i < me; if (i === o && q.sit !== 'open') b = q.sit === 'vj' ? g.S : g.r; if (q.sit === 'v3' && i === op) b = q.t3; return { pos: p, stack: g.S - b, bet: b, hero: i === me, out }; });
  const sub = q.sit === 'open' ? (o === 0 && q.pl > 2 ? 'Tu parles en premier.' : q.pl === 2 ? 'Tu es au bouton.' : 'Tout le monde a passé jusqu’à toi.') : q.sit === 'vo' ? `${q.op} relance à ${nf(g.r)}.` : q.sit === 'vj' ? `${q.op} fait tapis.` : `Tu as relancé à ${nf(g.r)}, ${q.op} ${q.t3 >= g.S - .01 ? 'fait tapis' : 'sur-relance à ' + nf(q.t3)}.`;
  if (q.sit === 'vj') { const c = g.S - post(q.me); v.need = c / (g.pot + c); }
  return { pre: true, spot: kind, title: title(q), sub, ctx: ctx(q), seats, hk: k, pot: g.pot, snaps: [{ v, st: -1, over: null }], dec: [], exact: g.exact, q };
}
function act(h, i) { const r = h.snaps[0].v.judge(i); r.st = -1; r.n = 0; h.dec.push(r); h.snaps.push({ v: h.snaps[0].v, st: -1, over: 'pre' }); h.next = Promise.resolve(h.snaps[1]); return r; }
root.Pre = { SRC, CH, PN, ORD, cells, cellGrid, FMT, PH, SEATS, SIT, base, fix, grille, total, title, ctx, question, act, NAMES };
})(self);

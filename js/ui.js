/* Briques d'interface partagées : cartes, grille, table de jeu, fréquences. */
(function (root) {
'use strict';
const P = root.Poker, C = root.Core, { nf } = C, { C1, C2, CLS, NAMES } = P;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = '23456789TJQKA', SN = ['pique', 'cœur', 'carreau', 'trèfle'], rk = c => R[c >> 2] === 'T' ? '10' : R[c >> 2];
const suit = s => `<svg aria-hidden="true"><use href="#s${s}"/></svg>`;
const card = c => c == null ? '<span class="card nil"></span>' : c < 0 ? '<span class="card back"></span>' : `<span class="card s${c & 3}" title="${rk(c)} de ${SN[c & 3]}"><b>${rk(c)}</b>${suit(c & 3)}</span>`;
const cards = a => `<span class="cs">${a.map(card).join('')}</span>`;
const ci = a => `<span class="ci">${a.map(c => `<span class="s${c & 3}">${rk(c)}${suit(c & 3)}</span>`).join('')}</span>`;
const hc = k => [C1[k], C2[k]].sort((a, b) => b - a);
const n2 = x => x.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pc = (x, d = 0) => nf(x * 100, d) + ' %', sg = x => (x > .0049 ? '+' : x < -.0049 ? '−' : '') + n2(Math.abs(x));
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2400); };
const seg = (id, o, v) => `<div class="seg" role="group" id="${id}">${o.map(([k, n]) => `<button data-k="${k}" class="${String(k) === String(v) ? 'on' : ''}" aria-pressed="${String(k) === String(v)}">${n}</button>`).join('')}</div>`;
const onSeg = (id, f, r) => $$('#' + id + ' button', r).forEach(b => b.onclick = () => { $$('#' + id + ' button', r).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); f(b.dataset.k); });

/* couleurs dégradées pour EV et équité : du gris au clair */
const heat = t => { t = Math.max(0, Math.min(1, t)); return `hsl(${18 + t * 128} ${42}% ${27 + t * 17}%)`; };
/* mode : 's' stratégie, 'w' poids seul, 'e' EV, 'q' équité */
function gridHTML(G, A, o = {}) {
  let lo = Infinity, hi = -Infinity; if (o.mode === 'e') { for (const g of G) if (g.w && g.e != null) { lo = Math.min(lo, g.e); hi = Math.max(hi, g.e); } }
  const ord = A ? A.map((a, i) => i).reverse() : [];
  return `<div class="grid" ${o.id ? `id="${o.id}"` : ''}>${G.map((g, i) => {
    const cl = [(o.sel === i ? 'on' : ''), (o.me === i ? 'me' : '')].join(' ').trim(); let fill = '', sub = '';
    if (g.w > 1e-5) {
      const h = Math.max(8, Math.round(g.r * 100));
      if (o.mode === 'e' && g.e != null) { fill = `<i style="--h:100%;background:${heat((g.e - lo) / (hi - lo || 1))}"></i>`; sub = `<em>${nf(g.e, 1)}</em>`; }
      else if (o.mode === 'q' && g.q != null) { fill = `<i style="--h:100%;background:${heat((g.q - .15) / .7)}"></i>`; sub = `<em>${Math.round(g.q * 100)}</em>`; }
      else if (o.mode === 'w' || !A) fill = `<i style="--h:${h}%" class="k-w"></i>`;
      else fill = `<i style="--h:${h}%">${ord.map(a => g.f[a] > .004 ? `<u class="k-${A[a].col}" style="width:${(g.f[a] * 100).toFixed(1)}%"></u>` : '').join('')}</i>`;
    }
    return `<div data-i="${i}" class="${cl}${g.w > 1e-5 ? '' : ' no'}">${fill}<span>${NAMES[i]}</span>${sub}</div>`;
  }).join('')}</div>`;
}
const mix = (f, A) => `<div class="mix">${A.map((a, i) => i).reverse().map(i => f[i] > .003 ? `<i class="k-${A[i].col}" style="width:${f[i] * 100}%"></i>` : '').join('')}</div>`;
const actName = a => a.n + (a.d ? ' ' + a.d : ''), actShort = a => a.n + (a.d ? ` <i class="wide">${a.d}</i>` : '');
const freqHTML = (A, f, r) => `<div class="freq">${A.map((a, i) => i).reverse().map(i => `<div><i class="k-${A[i].col}"></i><span>${actName(A[i])}</span><small>${r ? r[i] : ''}</small><b>${pc(f[i], f[i] < .1 && f[i] > .0005 ? 1 : 0)}</b></div>`).join('')}</div>`;
/* détail d'une case : chaque combinaison avec sa stratégie, son EV, son équité */
function combosHTML(v, p, cls, pin) {
  if (v.pre) return ''; const A = v.ty === 'act' && v.pl === p ? C.acts(v) : null, out = [], n = A ? A.length : 0;
  for (let k = 0; k < C.NC; k++) if (CLS[k] === cls && v.R[p][k] > 1e-5) { let e = 0; const f = []; for (let a = 0; a < n; a++) { f.push(v.S[a * C.NC + k]); e += f[a] * v.E[a * C.NC + k]; } out.push(`<div class="${k === pin ? 'pin' : ''}">${ci(hc(k))}${A ? mix(f, A) : ''}<span class="r"><span>${A ? 'EV ' + n2(e) : ''}</span><span>${v.Q[p] ? Math.round(v.Q[p][k] * 100) + ' %' : ''}</span></span></div>`); }
  return out.length ? `<div class="combos">${out.join('')}</div>` : '<p class="mut sm">Cette main n’est pas dans la range à ce moment du coup.</p>';
}
/* table : {seats:[{pos,stack,bet,hero,out,cards,now,btn}], board, pot, note} ; places en tournant à partir du joueur */
const XY = { 2: [[50, 82], [50, 11]] };
const BX = { 2: [[50, 60.5], [50, 25.5]] };
for (const n of [3, 4, 5, 6, 7, 8, 9]) { XY[n] = []; BX[n] = []; for (let j = 0; j < n; j++) { const a = Math.PI * (.5 + 2 * j / n), c = Math.cos(a), s = Math.sin(a), up = s < -.9; XY[n].push(j ? [50 + 41 * c, 46.5 + 36 * s] : [50, 82]); BX[n].push(j ? [50 + (up ? 11 : 0) + 26 * c, up ? 21.5 : 45 + 21 * s] : [50, 61]); } }
function tableHTML(t) {
  const n = t.seats.length, h = Math.max(0, t.seats.findIndex(s => s.hero)); let o = '';
  t.seats.forEach((s, i) => { const j = (i - h + n) % n, [x, y] = XY[n][j], [bx, by] = BX[n][j];
    o += `<div class="seat ${s.hero ? 'me' : ''} ${s.out ? 'out' : ''} ${s.now ? 'now' : ''}" style="left:${x}%;top:${y}%">${s.cards && !s.out ? `<div class="cards">${s.cards.map(card).join('')}</div>` : ''}<div class="pl">${s.hero ? s.pos + ' (toi)' : s.pos}${s.out ? '' : ` <b>${s.stack <= .02 ? 'tapis' : nf(s.stack)}</b>`}${s.pos === 'BTN' ? '<span class="dl" title="Bouton">D</span>' : ''}</div></div>`;
    if (s.bet > .005) o += `<div class="bet" style="left:${bx}%;top:${by}%"><i></i>${nf(s.bet)}</div>`; });
  return `${o}<div class="mid"><span class="pot">Pot ${nf(t.pot)} bb</span>${t.board ? cards(t.board.concat(Array(5 - t.board.length).fill(null))) : ''}${t.note ? `<span class="note">${t.note}</span>` : ''}</div>`;
}
const deck = (used, on = []) => `<div class="deck">${[0, 1, 2, 3].map(s => [...R].reverse().map((r, i) => { const c = (12 - i) * 4 + s; return `<button data-c="${c}" class="s${s} ${on.includes(c) ? 'on' : ''}" ${used.includes(c) ? 'disabled' : ''} aria-label="${rk(c)} de ${SN[s]}">${rk(c)}${suit(s)}</button>`; }).join('')).join('')}</div>`;
root.UI = { $, $$, esc, card, cards, ci, hc, pc, sg, toast, seg, onSeg, gridHTML, mix, freqHTML, combosHTML, tableHTML, deck, actName, actShort, rk, n2 };
})(self);

/* Solutions : on parcourt l'arbre rue par rue, dans la bibliothèque ou dans une situation libre. */
(function (root) {
'use strict';
const { $, $$, esc, cards, ci, hc, pc, seg, onSeg, gridHTML, freqHTML, combosHTML, deck, actName } = UI, { nf, FORMS } = Core;
const B = { src: null, line: null, cur: null, p: null, mode: 's', sel: null, pin: null, form: 'btn40', fi: 0, tab: 'lib', free: null };
const ST = ['Flop', 'Turn', 'River'], M = () => $('#main'), blankLine = () => ({ p: [[], [], []], c: [null, null] });
let turn = 0;
async function lib(form, fi) { B.form = form; B.fi = fi; B.src = await Core.libSource(form, fi); B.line = blankLine(); const one = B.src.nodes.get('').a.length === 1; if (one) B.line.p[0] = [0]; B.cur = { st: 0, n: one ? 1 : 0 }; B.pin = null; B.sel = null; B.p = null; }
B.openHand = async (h, cur, src) => {
  B.tab = 'lib'; B.src = src || await Core.libSource(h.f, h.fi, h.pm); B.form = h.f; B.fi = B.src.fi; B.line = { p: h.p.map(a => a.slice()), c: h.c.slice() }; B.cur = { ...cur }; B.pin = { p: h.he, k: h.hk }; B.sel = Poker.CLS[h.hk]; B.p = null; B.mode = 's'; B.keep = true;
  location.hash === '#solutions' ? App.route() : location.hash = 'solutions';
};
B.page = async m => {
  if (!B.src && B.tab === 'lib') await lib(B.form, 0); const I = await Core.index();
  m.innerHTML = `<div class="page"><div class="head"><h1>Solutions</h1>${seg('tab', [['lib', 'Library'], ['free', 'Custom spot']], B.tab)}</div><div id="top"></div><div id="zone"></div></div>`;
  onSeg('tab', k => { if (k === 'free' && B.tab !== 'free') { B.tab = 'free'; B.src = null; B.pin = null; } else if (k === 'lib' && B.tab !== 'lib') { B.tab = 'lib'; B.src = null; } B.page(m); });
  if (B.tab === 'free') { if (!B.src) return freeForm(); $('#top').innerHTML = `<div class="pickf"><p style="flex:1 1 300px">${cards(B.src.board)}</p><button id="ed">Edit spot</button></div>`; $('#ed').onclick = () => { B.src = null; B.page(m); }; return draw(); }
  const F = I.forms[B.form].flops;
  $('#top').innerHTML = `<div class="pickf"><label><span class="lab">Spot</span><select id="fo">${Object.keys(I.forms).map(k => `<option value="${k}" ${k === B.form ? 'selected' : ''}>${FORMS[k].n}, ${FORMS[k].bb} bb</option>`).join('')}</select></label><p class="mut sm" style="flex:1 1 300px">${FORMS[B.form].pre.map(x => x.join(' ')).join(', ')}. Pot ${nf(I.forms[B.form].pot, 2)} bb, ${nf(I.forms[B.form].st)} bb behind.${B.pin ? ' Your hand: ' + ci(hc(B.pin.k)) : ''}</p></div><div class="strip" id="fl">${F.map((f, i) => `<button data-f="${i}" class="${i === B.fi ? 'on' : ''}" aria-label="Flop ${f.b}">${cards(i === B.fi ? B.src.board : f.b.match(/../g).map(c => '23456789TJQKA'.indexOf(c[0]) * 4 + 'shdc'.indexOf(c[1])))}</button>`).join('')}</div>`;
  $('#fo').onchange = async e => { await lib(e.target.value, 0); B.page(m); }; $$('[data-f]').forEach(b => b.onclick = async () => { const x = $('#fl').scrollLeft; await lib(B.form, +b.dataset.f); await B.page(m); $('#fl').scrollLeft = x; });
  const on = $('#fl .on'); if (on && !on.dataset.seen) $('#fl').scrollLeft = on.offsetLeft - 200;
  return draw();
};
async function draw() {
  const me = ++turn, z = $('#zone'); if (!z) return; const { src, line, cur } = B, ok = () => me === turn && z.isConnected;
  if (!$('.line', z)) z.innerHTML = '<div class="line"></div><div id="body"></div>';
  Core.setProg(p => { if (ok() && $('#pg')) $('#pg').textContent = `Solving the ${ST[p.st].toLowerCase()}: ${nf(p.ex, 2)}% of the pot from equilibrium.`; });
  const w = setTimeout(() => { if (ok()) $('#body').innerHTML = '<p class="wait" id="pg">Solving…</p>'; }, 160);
  try {
    // colonnes : une par décision de la ligne, plus la carte de chaque rue
    const cols = []; let miss = false;
    for (let st = src.s0; st < 3 && !miss; st++) {
      if (st > src.s0) { const c = line.c[st - 1]; cols.push({ card: c, st, cur: cur.st === st && c == null }); if (c == null) { miss = true; break; } }
      let end = null; for (let i = 0; i <= line.p[st].length; i++) { const v = await Core.view(src, line, st, line.p[st].slice(0, i)); if (!ok()) return clearTimeout(w); end = v; if (v.ty === 'act') cols.push({ v, st, i, a: line.p[st][i], cur: cur.st === st && cur.n === i }); }
      if (end.ty !== 'close') { if (end.ty !== 'act') cols.push({ end, st, cur: cur.st === st && cur.n === line.p[st].length }); break; }
    }
    if (!ok()) return; clearTimeout(w);
    $('.line', z).innerHTML = cols.map((c, j) => c.v ? `<div class="col ${c.cur ? 'cur' : ''}"><h3><b>${src.pos[c.v.pl]}</b> pot ${nf(Core.potOf(c.v))}</h3>${Core.acts(c.v).map(a => `<button data-j="${j}" data-a="${a.i}" class="${c.a === a.i ? 'on' : ''}">${a.n}<span>${a.d}</span></button>`).join('')}</div>` : c.end ? `<div class="col ${c.cur ? 'cur' : ''}"><h3>${c.end.ty === 'fold' ? '<b>Hand over</b>' : '<b>Showdown</b>'}</h3><h3>pot ${nf(Core.potOf(c.end))}</h3></div>` : `<div class="col ${c.cur ? 'cur' : ''}"><h3><b>${ST[c.st]}</b></h3>${c.card == null ? '<h3>Pick the card</h3>' : cards([c.card])}<button data-j="${j}" data-t="1">${c.card == null ? '' : 'Change'}</button></div>`).join('');
    $$('.line [data-a]', z).forEach(b => b.onclick = async () => { const c = cols[+b.dataset.j], a = +b.dataset.a; if (c.a !== a) { line.p[c.st] = line.p[c.st].slice(0, c.i).concat(a); for (let s = c.st + 1; s < 3; s++) line.p[s] = []; for (let s = c.st; s < 2; s++) line.c[s] = null; }
      B.cur = { st: c.st, n: c.i + 1 }; let v; try { v = await Core.view(src, line, c.st, line.p[c.st].slice(0, c.i + 1)); } catch (e) { return draw(); } if (!z.isConnected) return; if (v.ty === 'close' && c.st < 2) B.cur = { st: c.st + 1, n: 0 }; B.p = null; draw(); });
    $$('.line [data-t]', z).forEach(b => b.onclick = () => { const c = cols[+b.dataset.j]; line.c[c.st - 1] = null; if (c.st < 2) line.c[1] = null; for (let s = c.st; s < 3; s++) line.p[s] = []; B.cur = { st: c.st, n: 0 }; draw(); });
    const q = $('.line .cur', z); if (q) q.parentNode.scrollLeft = Math.max(0, q.offsetLeft - q.parentNode.offsetLeft - q.parentNode.clientWidth + q.offsetWidth + 20);
    if (cur.st > src.s0 && line.c[cur.st - 1] == null) {
      const pv = await Core.view(src, line, cur.st - 1, line.p[cur.st - 1]); if (!ok()) return; $('#body').innerHTML = `<h2 style="margin-bottom:12px">Which card comes on the ${cur.st === 1 ? 'turn' : 'river'}?</h2>${deck(pv.board)}`;
      $$('#body [data-c]').forEach(b => b.onclick = () => { line.c[cur.st - 1] = +b.dataset.c; draw(); }); return;
    }
    const v = await Core.view(src, line, cur.st, line.p[cur.st].slice(0, cur.n)); if (ok()) node(v);
  } catch (e) { clearTimeout(w); console.warn(e); if (ok()) $('#body').innerHTML = `<p class="empty">${e.message === 'vide' ? 'One of the ranges is empty on this board. Change the ranges or the cards.' : 'The solver could not solve this spot in this browser (' + esc(e.message) + ').'}</p>`; }
}
function node(v) {
  const act = v.ty === 'act', p = B.p == null ? (act ? v.pl : B.pin ? B.pin.p : 0) : B.p, own = act && p === v.pl, G = Core.grid(v, p), t = Core.totals(v, p), t2 = Core.totals(v, 1 - p), A = act ? Core.acts(v) : [], hasQ = !!v.Q[p];
  const md = B.mode === 'e' && !own ? 's' : B.mode === 'q' && !hasQ ? 's' : B.mode, cls = B.sel == null ? best(G) : B.sel, pin = B.pin && B.pin.p === p ? B.pin.k : -1;
  $('#body').innerHTML = `<div class="browse"><div><div class="bar" style="margin-bottom:10px">${seg('pl', [0, 1].map(x => [x, B.src.pos[x] + (act && v.pl === x ? ' to act' : '')]), p)}${seg('md', [['s', own ? 'Strategy' : 'Range'], ...(own ? [['e', 'EV']] : []), ...(hasQ ? [['q', 'Equity']] : [])], md)}</div>${gridHTML(G, A, { mode: own || md !== 's' ? md : 'w', sel: cls, me: pin >= 0 ? Poker.CLS[pin] : -1, id: 'bg' })}</div>
  <div class="info"><div class="bar"><span>${cards(v.board)}</span><span style="font-size:17px;font-weight:650">Pot ${nf(Core.potOf(v))} bb</span></div>
  ${own ? freqHTML(A, t.f, t.f.map(f => nf(f * t.n, 0) + ' combos')) : act ? `<p class="mut">${B.src.pos[v.pl]} is to act. You are looking at ${B.src.pos[p]}’s range, ${nf(t.n, 0)} combos.</p>` : `<p class="mut">${v.ty === 'fold' ? 'The hand ends with this fold.' : 'No decisions left.'}</p>`}
  ${t.q != null ? `<p class="mut">Range equity: <b style="color:var(--ink)">${pc(t.q, 1)}</b>${own ? `, average EV ${nf(t.e, 2)} bb` : ''}</p>` : ''}
  <div><h2 style="margin-bottom:8px">${Poker.NAMES[cls]}</h2>${combosHTML(v, p, cls, pin)}</div>
  <p class="dim sm">Solved to ${nf(v.ex, 2)}% of the pot${v.ms ? `, computed here in ${nf(v.ms / 1000)} s` : ''}. Valid for these starting ranges and bet sizes. EV is in bb from this decision on: folding is worth 0.</p></div></div>`;
  onSeg('pl', k => { B.p = +k; node(v); }); onSeg('md', k => { B.mode = k; node(v); });
  $('#bg').onclick = e => { const c = e.target.closest('[data-i]'); if (c) { B.sel = +c.dataset.i; node(v); } };
}
const best = G => { let b = 0, m = -1; G.forEach((g, i) => { if (g.w > m) { m = g.w; b = i; } }); return b; };

/* situation libre */
const PRE = () => { const o = []; for (const c of Pre.CH) o.push([c.g + ': ' + c.n, Poker.rangeText(new Set([...Pre.cells(c.L).keys()].filter(i => Pre.cells(c.L)[i] !== '.')))]); for (const r of Store.ranges) o.push(['Your range: ' + r.name, Poker.rangeText(new Set([...r.cells.keys()].filter(i => r.cells[i] !== '.')))]); return o; };
async function freeForm() {
  const I = await Core.index(), f = B.free = B.free || { b: [], pot: 12, st: 30, r: ['', ''], rich: false }, W = k => I.forms[k].w.map(w => Poker.rangeText(new Set(w.map((x, i) => x > .3 ? i : -1).filter(i => i >= 0)))), O = [];
  for (const k in I.forms) W(k).forEach((t, p) => O.push([`${FORMS[k].s}, ${FORMS[k].bb} bb: ${FORMS[k].pos[p]}`, t])); O.push(...PRE()); if (!f.r[0]) f.r = W('btn40');
  $('#top').innerHTML = ''; $('#zone').innerHTML = `<div class="form"><p class="mut">Replay a hand you played, once the game is over. Enter the board on the turn (4 cards) or river (5 cards), both ranges at the start of that street, the pot and the stack behind.</p>
  <div><h2 style="margin-bottom:8px">Board</h2><p style="font-size:30px;margin-bottom:10px" id="bd"></p><div id="dk"></div></div>
  <div class="two"><label><span class="lab">Pot at the start of the street, bb</span><input id="fpot" inputmode="decimal" value="${f.pot}"></label><label><span class="lab">Stack behind, bb</span><input id="fst" inputmode="decimal" value="${f.st}"></label></div>
  <div class="two">${['Out of position', 'In position'].map((n, p) => `<div><label><span class="lab">${n}</span><select id="fs${p}"><option value="">Pick a range…</option>${O.map((o, i) => `<option value="${i}">${esc(o[0])}</option>`).join('')}</select></label><textarea id="fr${p}" rows="4" style="margin-top:8px" aria-label="Range, ${n}">${esc(f.r[p])}</textarea><p class="mut sm" id="fp${p}"></p></div>`).join('')}</div>
  <label class="chk"><input type="checkbox" id="frich" ${f.rich ? 'checked' : ''}><span>Two turn bet sizes (40% and pot) instead of one (66%). More precise, two to three times slower.</span></label>
  <div class="bar" style="justify-content:flex-start"><button class="go" id="fgo">Solve</button><span id="fe" class="mut"></span></div></div>`;
  const bd = () => { $('#bd').innerHTML = cards(f.b.concat(Array(5 - f.b.length).fill(null))); $('#dk').innerHTML = deck([], f.b); $$('#dk [data-c]').forEach(b => b.onclick = () => { const c = +b.dataset.c, i = f.b.indexOf(c); i >= 0 ? f.b.splice(i, 1) : f.b.length < 5 && f.b.push(c); bd(); }); };
  const cnt = p => { const r = Poker.parseRange($('#fr' + p).value); f.r[p] = $('#fr' + p).value; $('#fp' + p).textContent = `${pc(Poker.pctOf(r.set), 1)} of hands${r.bad && r.bad.length ? ', not understood: ' + r.bad.join(', ') : ''}`; }; bd();
  for (const p of [0, 1]) { cnt(p); $('#fr' + p).oninput = () => cnt(p); $('#fs' + p).onchange = e => { if (e.target.value !== '') { $('#fr' + p).value = O[+e.target.value][1]; cnt(p); } }; }
  $('#fgo').onclick = () => { f.pot = parseFloat($('#fpot').value.replace(',', '.')); f.st = parseFloat($('#fst').value.replace(',', '.')); f.rich = $('#frich').checked; const W = f.r.map(t => { const s = new Set(Poker.parseRange(t).set); return Float32Array.from({ length: Core.NC }, (_, k) => +s.has(Poker.CLS[k])); });
    const er = f.b.length < 4 ? 'The board needs 4 or 5 cards. For flops, use the library.' : !(f.pot > 0) || !(f.st > 0) ? 'Pot and stack must be positive numbers.' : W.some(w => !w.some(x => x)) ? 'One of the ranges is empty.' : ''; if (er) { $('#fe').textContent = er; return; }
    B.src = Core.freeSource({ board: f.b, W, pot: f.pot, st: f.st, rich: f.rich }); B.line = blankLine(); B.cur = { st: f.b.length - 3, n: 0 }; B.p = null; B.sel = null; B.pin = null; B.page(M()); };
}
root.Browse = B;
})(self);

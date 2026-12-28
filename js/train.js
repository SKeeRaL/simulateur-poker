/* Entraînement : accueil, séance, bilan. */
(function (root) {
'use strict';
const { $, $$, cards, ci, hc, pc, sg, seg, onSeg, gridHTML, freqHTML, combosHTML, tableHTML, actName } = UI, { nf, FORMS } = Core, C1 = Poker.C1, C2 = Poker.C2;
const SPOTS = [
  { id: 'rfi', t: 0, n: 'Ouvrir ou passer', d: 'Personne n’a ouvert, toutes les places de ta table.', pre: ['open'] },
  { id: 'bbdef', t: 0, n: 'Répondre à une relance', d: 'Fold, call ou sur-relance, surtout en grosse blinde.', pre: ['vo'] },
  { id: 'push', t: 0, n: 'Tapis ou fold', d: 'De 5 à 14 bb, quand personne n’a ouvert.', pre: ['court'] },
  { id: 'call', t: 0, n: 'Payer un tapis', d: 'Quelqu’un pousse entre 5 et 14 bb.', pre: ['vj'] },
  { id: 'vs3b', t: 0, n: 'Face à une sur-relance', d: 'Tu as ouvert, on te relance.', pre: ['v3'] },
  { id: 'cbet', t: 1, n: 'Miser le flop au bouton', d: 'Pot relancé contre la grosse blinde, 40 bb.', form: 'btn40', hero: 1, from: 0, to: 0 },
  { id: 'bbflop', t: 1, n: 'Répondre à la mise du flop', d: 'En grosse blinde contre le bouton, 40 bb.', form: 'btn40', hero: 0, from: 0, to: 0 },
  { id: 'full', t: 1, n: 'Main complète, 40 bb', d: 'Du flop à la river, au bouton ou en grosse blinde.', form: 'btn40', hero: null, from: 0, to: 2 },
  { id: 'turn', t: 1, n: 'Décider au turn', d: 'Le flop est joué, le turn vient de tomber.', form: 'btn40', hero: null, from: 1, to: 1 },
  { id: 'river', t: 1, n: 'Décider à la river', d: 'Miser, checker ou payer sur la dernière carte.', form: 'btn40', hero: null, from: 2, to: 2 },
  { id: 'big', t: 1, n: 'Payer une grosse mise à la river', d: 'L’adversaire mise au moins 70 % du pot. Payer ou lâcher ?', form: 'btn40', hero: null, from: 2, to: 2, big: 1 },
  { id: 'hupre', t: 2, n: 'Tapis ou fold à deux', d: 'De 4 à 14 bb, au bouton et en grosse blinde.', pre: ['hupush', 'hucall'] },
  { id: 'hufull', t: 2, n: 'Main complète, 20 bb', d: 'Pot relancé, du flop à la river.', form: 'hu20', hero: null, from: 0, to: 2 },
  { id: 'btn20', t: 3, n: 'Tapis court, 20 bb', d: 'Bouton contre grosse blinde, main complète.', form: 'btn20', hero: null, from: 0, to: 2 },
  { id: 'utg', t: 3, n: 'Contre une ouverture UTG', d: 'Ranges serrées, 40 bb, main complète.', form: 'utg40', hero: null, from: 0, to: 2 },
  { id: '3bet', t: 3, n: 'Pots sur-relancés', d: 'La grosse blinde sur-relance le bouton, main complète.', form: '3bet40', hero: null, from: 0, to: 2 },
];
const TR = ['Préflop', 'Après le flop', 'Heads-up', 'Autres pots'], GOAL = 16, WIN = 20, SID = Object.fromEntries(SPOTS.map(s => [s.id, s]));
const V1 = { rfi: 'rfi', push: 'push', short: 'push', deep: 'vs3b', defense: 'bbdef', river: 'big', bluff: 'river', value: 'river', post: 'full', hu: 'hufull' };
const T = { S: null };

/* ---- statistiques ---- */
const stat = (id, L = Store.d.dec) => { const a = L.filter(x => x[0] === id), l20 = a.slice(-WIN), ls = a.filter(x => x[3] != null); return { n: a.length, ok: a.filter(x => x[2] >= 3).length, r: l20.filter(x => x[2] >= 3).length, l20: l20.length, loss: ls.length ? ls.reduce((s, x) => s + x[3], 0) / ls.length / 100 : null, lp: ls.length ? ls.reduce((s, x) => s + (x[4] || 0), 0) / ls.length : null }; };
const prio = () => ((Store.old && Store.old.prio) || []).map(k => V1[k]).filter((x, i, a) => x && a.indexOf(x) === i);
/* besoin de travail : taux d'erreur lissé, avec les priorités des reviews tant qu'il y a peu de décisions */
const need = s => { const x = stat(s.id), i = prio().indexOf(s.id); return (x.n - x.ok + 1) / (x.n + 4) + (i >= 0 ? (.32 - i * .04) * 15 / (15 + x.n) : 0); };
const weak = () => [...SPOTS].sort((a, b) => need(b) - need(a));
const open = s => { if (Store.d.set.open || Store.d.ok[s.id]) return true; const L = SPOTS.filter(x => x.t === s.t), i = L.indexOf(s); return i === 0 || !!Store.d.ok[L[i - 1].id]; };

const prof = () => Object.assign({ fmt: 'mtt', pl: 6, ante: .125, ph: 'loin', B: 0, dep: 'tous' }, Store.d.set.prof);
/* ---- accueil ---- */
const hint = () => { try { return self.SITE && /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone && !localStorage.getItem('sim-hint'); } catch (e) { return false; } };
T.home = m => {
  const W = weak().slice(0, 3), o = Store.d.set, nd = Store.d.dec.length;
  m.innerHTML = `<div class="page"><div class="head"><h1>Entraînement</h1></div>${hint() ? `<div class="hint" style="margin-bottom:16px"><p>Pour l’avoir comme une app : touche <b>Partager</b> dans Safari, puis <b>Sur l’écran d’accueil</b>.</p><button class="txt" id="hx">OK</button></div>` : ''}<div class="home"><div>
  <section class="rec"><div class="tx"><h2>Séance conseillée</h2><p>${W.map(s => s.n).join(', ')}. ${nd < 30 ? 'Le choix s’ajustera avec tes résultats.' : 'Ce sont les situations où tu perds le plus en ce moment.'}</p><button class="go" id="rec">Jouer ${o.len} mains</button></div><div class="dealt" id="dealt"></div></section>
  ${TR.map((t, i) => `<section class="track"><h2>${t}</h2>${SPOTS.filter(s => s.t === i).map(s => { const x = stat(s.id), op = open(s), ok = Store.d.ok[s.id];
    return `<div class="row ${op ? '' : 'lock'}"><div><h3>${s.n}</h3><p>${s.d}</p></div><span class="n">${ok ? '<b>Validé</b>' : op ? (x.n ? `<b>${x.r} sur ${GOAL}</b>pour valider` : 'Pas commencé') : 'Verrouillé'}</span><span class="n x">${x.n ? `<b>${x.loss == null ? pc(x.ok / x.n) : nf(x.loss, 2) + ' bb'}</b>${x.loss == null ? 'justes' : 'perdus / coup'}` : ''}</span><button data-s="${s.id}" ${op ? '' : 'disabled'}>Jouer</button></div>`; }).join('')}</section>`).join('')}
  </div><details class="set" ${innerWidth > 1000 || T.dt ? 'open' : ''}><summary>Réglages : ${Pre.FMT[prof().fmt].n.toLowerCase()}, ${prof().pl} joueurs, ${o.len} mains</summary><div class="in">
   <div class="gm"><h2>Ta partie</h2><p class="mut sm">Les exercices préflop suivent ces réglages.</p>
    <label><span class="lab">Format</span><select id="pf_f">${Object.entries(Pre.FMT).map(([k, f]) => `<option value="${k}" ${k === prof().fmt ? 'selected' : ''}>${f.n}</option>`).join('')}</select></label>
    <div class="two2"><label><span class="lab">Joueurs</span><select id="pf_n" ${prof().fmt === 'hu' ? 'disabled' : ''}>${[2, 3, 4, 5, 6, 7, 8, 9].map(n => `<option ${n === prof().pl ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label><span class="lab">Profondeur</span><select id="pf_d">${[['tous', 'Toutes'], ['court', '10 à 20 bb'], ['moyen', '21 à 45 bb'], ['profond', '46 à 100 bb']].map(([k, n]) => `<option value="${k}" ${k === prof().dep ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    ${['mtt', 'ko'].includes(prof().fmt) ? `<label><span class="lab">Moment du tournoi</span><select id="pf_p">${Object.entries(Pre.PH).map(([k, x]) => `<option value="${k}" ${k === prof().ph ? 'selected' : ''}>${x[0]}</option>`).join('')}</select></label>` : ''}</div>
   <div><span class="lab">Mains par séance</span>${seg('len', [[10, '10'], [20, '20'], [40, '40']], o.len)}</div>
   <div><span class="lab">Correction</span>${seg('fb', [['tout', 'Chaque coup'], ['err', 'Erreurs'], ['fin', 'À la fin']], o.fb)}</div>
   <label class="chk"><input type="checkbox" id="hard" ${o.hard ? 'checked' : ''}><span>Garder surtout les décisions serrées</span></label>
   <label class="chk"><input type="checkbox" id="pause" ${o.pause ? 'checked' : ''}><span>Attendre 10 secondes avant de répondre quand il faut payer 15 bb ou plus</span></label>
   <label class="chk"><input type="checkbox" id="open" ${o.open ? 'checked' : ''}><span>Tout débloquer. Sinon une situation s’ouvre quand la précédente est validée : ${GOAL} bonnes décisions sur les ${WIN} dernières.</span></label>
  </div></details></div></div>`;
  onSeg('len', v => { Store.setOpt('len', +v); $('#rec').textContent = `Jouer ${v} mains`; }); onSeg('fb', v => Store.setOpt('fb', v));
  $('.set').ontoggle = e => { T.dt = innerWidth <= 1000 && e.target.open; };
  const sp = o => { Store.setOpt('prof', { ...prof(), ...o }); T.next = null; T.home(m); };
  $('#pf_f').onchange = e => { const f = e.target.value, F = Pre.FMT[f]; sp({ fmt: f, pl: F.pl, ante: F.ante, B: f === 'ko' ? 5 : 0, ph: 'loin' }); }; $('#pf_n').onchange = e => sp({ pl: +e.target.value }); $('#pf_d').onchange = e => sp({ dep: e.target.value }); if ($('#pf_p')) $('#pf_p').onchange = e => sp({ ph: e.target.value });
  for (const k of ['hard', 'pause', 'open']) $('#' + k).onchange = e => { Store.setOpt(k, e.target.checked); if (k === 'open') T.home(m); };
  if ($('#hx')) $('#hx').onclick = () => { try { localStorage.setItem('sim-hint', '1'); } catch (e) { } T.home(m); };
  // la première main est déjà distribuée
  const S0 = T.next && T.next.ids === W.map(s => s.id).join() ? T.next : T.next = { ids: W.map(s => s.id).join(), q: deal({ spots: W }) }; S0.q.catch(() => { }); const slot = (h) => { const e = $('#dealt'); if (!e) return; const v = h && h.snaps[0].v; e.innerHTML = `${h && h.pre ? '' : `<div class="bd">${cards(v ? v.board.concat(Array(5 - v.board.length).fill(null)) : [-1, -1, -1, -1, -1])}</div>`}<div class="hd">${cards(h ? hc(h.hk) : [-1, -1])}</div><p>${h ? (h.pre ? h.title : `${formOf(h).s}, pot ${nf(Core.potOf(v))} bb`) : 'Distribution…'}</p>`; }; slot(null); S0.q.then(slot).catch(() => { });
  $('#rec').onclick = () => { T.begin(W, 'Séance conseillée', T.next.q); T.next = null; }; $$('[data-s]').forEach(b => b.onclick = () => T.begin([SID[b.dataset.s]], SID[b.dataset.s].n));
};

/* ---- séance ---- */
T.begin = (spots, name, q) => { T.S = { spots, name, len: Store.d.set.len, i: 0, hands: [], q: q || null, dec: [], ok: Object.assign({}, Store.d.ok) }; location.hash === '#seance' ? App.route() : location.hash = 'seance'; };
const deal = S => { const s = S.spots.length === 1 ? S.spots[0] : S.spots[Math.min(S.spots.length - 1, Math.random() * S.spots.length | 0)], hard = Store.d.set.hard; const p = s.pre ? Promise.resolve().then(() => Pre.question(s.pre[Math.random() * s.pre.length | 0], hard, prof(), s.fixed)) : Core.newHand(s, hard); return p.then(h => (h.sp = s, h)); };
T.play = async m => {
  const S = T.S; if (!S) { location.hash = 'entrainement'; return; } if (S.done) return bilan(m);
  document.body.classList.add('in');
  m.innerHTML = `<div class="play"><header class="ptop"><h1 id="ti"></h1><span class="st" id="cnt"></span><span class="st" id="sc"></span><button class="txt" id="mk" title="Garder cette main dans l’analyse">Garder</button><button class="txt" id="end">Terminer</button></header><div class="left"><div class="stage" id="stage"></div><div class="dock"><div class="say" id="say" aria-live="polite"></div><div class="acts" id="acts"></div></div></div><aside class="side" id="side"></aside></div>`;
  $('#end').onclick = () => { if (!S.dec.length) { T.S = null; location.hash = 'entrainement'; } else { S.done = true; T.play(m); } };
  $('#mk').onclick = () => { const h = S.h; if (!h || h.pre) return UI.toast('Seules les mains jouées après le flop se gardent.'); if (h.kept) return; keep(h, true); UI.toast('Main gardée dans Analyse.'); };
  S.q = S.q || deal(S); await nextHand(m);
};
async function nextHand(m) {
  const S = T.S; if (S.i >= S.len) { S.done = true; return T.play(m); }
  const w = setTimeout(() => { if ($('#say')) { $('#say').innerHTML = '<p>Résolution de la situation…</p>'; $('#acts').innerHTML = ''; } }, 250);
  let h; try { h = await (S.q = S.q || deal(S)); } catch (e) { console.warn(e); clearTimeout(w); $('#say').innerHTML = `<p>Le solveur n’a pas démarré dans ce navigateur (${UI.esc(e.message)}). Les situations préflop et les flops fonctionnent quand même.</p>`; $('#acts').innerHTML = '<button class="go nxt" id="bk">Retour</button>'; $('#bk').onclick = () => { T.S = null; location.hash = 'entrainement'; }; return; }
  clearTimeout(w); if (T.S !== S || !$('#stage')) return;
  S.h = h; S.i++; S.hands.push(h); S.tab = null; S.sel = null; S.q = null; if (S.i < S.len) setTimeout(() => { if (T.S === S && !S.q) { S.q = deal(S); S.q.catch(() => { }); } }, h.pre ? 0 : 400);
  show(m, 0);
}
const formOf = h => FORMS[h.src.form], tcOf = v => v.pre ? 0 : v.c[1 - v.pl] - v.c[v.pl];
function model(h, s, end) { // image de la table
  if (h.pre) return { seats: h.seats.map(x => ({ ...x, cards: x.hero ? hc(h.hk) : x.out ? null : [-1, -1], now: x.hero && !end })), pot: h.pot, note: '' };
  const f = formOf(h), v = s.v, ps = f.seats === 2 ? ['BTN', 'BB'] : Pre.ORD, me = f.pos[h.hero], he = f.pos[1 - h.hero];
  return { seats: ps.map(p => { const q = p === me ? h.hero : p === he ? 1 - h.hero : -1; return { pos: p, out: q < 0, hero: p === me, stack: q < 0 ? 0 : v.st0 - v.c[q], bet: q < 0 || (s.over && s.over !== 'fold' && end === 2) ? 0 : v.c[q], cards: p === me ? hc(h.hk) : p === he ? (end === 2 ? hc(h.vk) : [-1, -1]) : null, now: p === me && !end }; }), pot: v.pot0 + (end === 2 ? v.c[0] + v.c[1] : 0), board: end === 2 && s.run ? s.run : v.board };
}
function head(S, h) {
  const g = S.dec.filter(x => x.g >= 3).length, L = S.dec.reduce((a, x) => a + (x.loss || 0), 0), f = h.pre ? null : formOf(h);
  $('#ti').innerHTML = h.pre ? `${h.title}<span>${h.ctx}</span>` : `${f.n}<span>${f.bb} bb, tu es ${f.pos[h.hero] === 'BB' ? 'en grosse blinde' : f.pos[h.hero] === 'UTG' ? 'UTG' : 'au bouton'}</span>`;
  $('#cnt').innerHTML = `Main <b>${S.i}</b> sur ${S.len}`; $('#sc').innerHTML = S.dec.length && Store.d.set.fb !== 'fin' ? `<b>${g}</b> sur ${S.dec.length} justes<span class="wide">, <b>${nf(L, 2)}</b> bb perdues</span>` : '';
}
const fitTop = () => { const e = $('.ptop'); if (e) e.parentNode.style.setProperty('--top', e.offsetHeight + 'px'); }; addEventListener('resize', fitTop);
let keys = null, tick = null;
function show(m, n) {
  const S = T.S, h = S.h, s = h.snaps[n], v = s.v, A = Core.acts(v), tc = tcOf(v); head(S, h); clearInterval(tick); fitTop();
  $('#stage').innerHTML = tableHTML(model(h, s)); side(h, s, null);
  const pot = h.pre ? h.pot : Core.potOf(v), pay = h.pre ? ((A.find(a => a.t === 'c') || {}).amt || 0) : tc;
  $('#say').innerHTML = h.pre ? `<p><b>À toi.</b> ${h.sub}</p>` : `<p><b>À toi.</b> ${tc > .005 ? `${nf(tc)} bb à payer pour gagner ${nf(pot)}.` : v.pl === 0 ? 'Tu parles en premier.' : 'L’adversaire checke.'}</p>`;
  const wait = Store.d.set.pause && pay >= 15; let left = 10;
  $('#acts').innerHTML = A.map((a, i) => `<button class="act ${a.col}" data-i="${i}" ${wait ? 'disabled' : ''}><b>${a.n}</b><small>${a.d ? a.d + ' bb' : a.t === 'f' ? 'Lâcher la main' : a.t === 'x' ? 'Ne rien miser' : '&nbsp;'}</small><kbd>${i + 1}</kbd></button>`).join('');
  const t0 = performance.now(), go = i => { if (i < 0 || i >= A.length || $('#acts .act').disabled) return; keys = null; answer(m, n, i, (performance.now() - t0) / 1000); };
  $$('#acts .act').forEach(b => b.onclick = () => go(+b.dataset.i)); keys = e => { const i = '123456789'.indexOf(e.key); if (i >= 0) { go(i); return true; } };
  if (wait) { const p = $('#say p'), t = p.innerHTML; const f = () => { p.innerHTML = t + ` Quelles mains que tu bats jouent comme ça ? <b>${left} s</b>`; if (left-- <= 0) { clearInterval(tick); p.innerHTML = t; $$('#acts .act').forEach(b => b.disabled = false); } }; f(); tick = setInterval(f, 1000); }
}
function answer(m, n, i, sec) {
  const S = T.S, h = S.h, s = h.snaps[n], v = s.v, r = h.pre ? Pre.act(h, i) : Core.act(h, i), A = Core.acts(v); r.sec = sec; r.h = h; S.dec.push(r);
  Store.rec([h.sp.id, r.st, r.g, r.loss == null ? null : Math.round(r.loss * 100), r.lp == null ? null : Math.round(r.lp * 1000) / 10, Math.round(sec * 10) / 10, r.ty, Math.round(Date.now() / 1000)]);
  const x = stat(h.sp.id); if (x.l20 >= WIN && x.r >= GOAL && Store.valid(h.sp.id)) UI.toast(`« ${h.sp.n} » est validé.`);
  if (r.g < 2 && !h.pre) h.bad = Math.max(h.bad || 0, r.loss); head(S, h); fitTop();
  const fb = Store.d.set.fb, quiet = fb === 'fin' || (fb === 'err' && r.g >= 3);
  const cont = async () => { keys = null; const t = setTimeout(() => { const b = $('#nx'); if (b) { b.disabled = true; b.textContent = 'Résolution…'; } }, 200); let e; try { e = await h.next; } catch (er) { console.warn(er); e = { over: 'rue' }; } clearTimeout(t); if (T.S !== S || !$('#stage')) return; if (e.over) { finish(h); nextHand(m); } else show(m, h.snaps.length - 1); };
  if (quiet) { if (fb === 'err') { $('#say').innerHTML = `<span class="vd g${r.g}">${Core.GR[r.g].n}</span>`; $('#acts').querySelectorAll('.act').forEach((b, j) => { b.disabled = true; if (j !== i) b.style.opacity = .35; }); return setTimeout(cont, 420); } return cont(); }
  $('#say').innerHTML = `<span class="vd g${r.g}">${Core.GR[r.g].n}${r.loss > .004 ? `, −${nf(r.loss, 2)} bb` : ''}</span><p id="why">${why(h, v, r, A)}</p>`;
  const K = c => getComputedStyle(document.documentElement).getPropertyValue('--' + c);
  $('#acts').innerHTML = A.map((a, j) => `<button class="act done ${j === i ? 'mine' : ''}" disabled style="--w:${Math.max(1.2, r.F[j] * 100)}%;--k:${K(a.col)}"><b>${UI.actShort(a)}</b><small>${r.E ? 'EV ' + sg(r.E[j]) + ' bb' : j === i ? 'Ton choix' : '&nbsp;'}</small><kbd>${pc(r.F[j])}</kbd></button>`).join('') + '<button class="go nxt" id="nx">Continuer</button>';
  const nx = $('#nx'); nx.onclick = cont; keys = e => { if (e.key === ' ' || e.key === 'Enter') { cont(); return true; } }; if (innerWidth > 1000) nx.focus({ preventScroll: true });
  side(h, s, r); more(h, s, r, A);
  h.next.then(e => { if (!e.over || S.h !== h || !$('#nx') || nx !== $('#nx')) return; nx.textContent = S.i >= S.len ? 'Voir le bilan' : 'Main suivante'; if (h.pre) return;
    const M = model(h, e, 2); M.note = e.over === 'toi' ? '' : e.over === 'lui' ? 'L’adversaire passe' : e.over === 'abattage' ? (e.win > 0 ? 'Tu gagnes ce coup' : e.win ? 'L’adversaire gagne ce coup' : 'Pot partagé') : 'L’exercice s’arrête ici'; $('#stage').innerHTML = tableHTML(M); }).catch(() => { });
}
/* pourquoi : des faits calculés, pas des formules toutes faites */
function why(h, v, r, A) {
  const p = v.pl, k = h.hk;
  if (h.pre) { const nm = Poker.NAMES[v.cls], b = r.E.indexOf(Math.max(...r.E)), o = []; if (v.need != null) o.push(`Il te faut au moins <b>${pc(v.need)}</b> d’équité contre ses mains de tapis.`); if (r.F.filter(x => x > .2).length > 1) o.push(`${nm} est à la limite : plusieurs choix se valent.`); else o.push(A[r.top].t === 'f' ? `${nm} est un fold ici.${r.i !== r.top ? ` Ton choix perd <b>${nf(-r.E[r.i], 2)} bb</b>.` : ''}` : `Avec ${nm}, le bon choix est <b>${actName(A[r.top])}</b>, à <b>${sg(r.E[r.top])} bb</b> par rapport au fold.`); return o.join(' '); }
  const tc = tcOf(v), pot = Core.potOf(v), o = [], q = v.Q[p] && v.Q[p][k];
  if (tc > .005) o.push(`Pour payer, il te faut <b>${pc(tc / (pot + tc))}</b> d’équité. Ta main en a <b>${pc(q)}</b> contre sa range.`); else if (q != null) o.push(`Ta main a <b>${pc(q)}</b> d’équité contre sa range.`);
  const f = r.F, hi = f.filter(x => x > .2).length; if (hi > 1) o.push('Le solveur mélange ici : plusieurs choix se valent.'); else if (r.g < 3) o.push(`Le solveur joue <b>${actName(A[r.top])}</b> ${pc(f[r.top])} du temps.`);
  return o.join(' ');
}
async function more(h, s, r, A) { // combien de fois l'adversaire passe face à la mise
  if (h.pre) return; const v = s.v, j = ['b', 'r', 'a'].includes(A[r.i].t) ? r.i : ['b', 'r', 'a'].includes(A[r.top].t) ? r.top : -1; if (j < 0) return;
  try { const c = await Core.view(h.src, s.line, s.st, s.line.p[s.st].concat(j)); if (c.ty !== 'act' || !$('#why') || T.S.h !== h) return; const B = Core.acts(c), x = B.findIndex(a => a.t === 'f'); if (x < 0) return; const amt = A[j].amt, fr = Core.totals(c).f[x]; $('#why').innerHTML += ` Face à ${A[j].t === 'a' ? 'ton tapis' : 'cette mise'}, sa range passe <b>${pc(fr)}</b> du temps, et un bluff pur est rentable à partir de ${pc(amt / (amt + Core.potOf(v)))}.`; } catch (e) { }
}
/* panneau de droite */
const wd = (p, a, me) => `${me ? '<b>Toi</b>' : p} ${a.t === 'f' ? 'fold' : a.t === 'x' ? 'check' : a.t === 'c' ? 'call ' + a.d : a.t === 'b' ? 'mise ' + a.d : a.t === 'r' ? 'relance à ' + a.d : 'tapis ' + a.d}`;
async function tale(h, s) {
  if (h.pre) return ''; const f = formOf(h), N = ['Flop', 'Turn', 'River']; const L = await Core.story(h.src, s.line, s.st); let o = `<b>Préflop</b><span>${f.pre.map(([p, t]) => (p === f.pos[h.hero] ? '<b>Toi</b> ' : p + ' ') + t).join(', ')}</span>`;
  for (const x of L) o += `<b>${N[x.st]}</b><span>${ci(x.st ? x.board.slice(-1) : x.board)}${x.a.length ? ' ' + x.a.map(a => wd(f.pos[a.pl], a.x, a.pl === h.hero)).join(', ') : ''}</span>`; return `<div class="tale">${o}</div>`;
}
function side(h, s, r) {
  const S = T.S, v = s.v, el = $('#side'), me = h.pre ? 0 : h.hero, who = S.tab == null ? 'moi' : S.tab, p = who === 'moi' ? me : 1 - me, A = Core.acts(v), cls = Poker.CLS[h.hk], sel = S.sel == null ? cls : S.sel;
  if (h.pre && !r) { el.innerHTML = `<h2>Range de la situation</h2><p class="mut">Elle s’affiche après ta réponse, avec l’action de chaque main.</p>${srcNote(h)}`; return; }
  const G = Core.grid(v, p), strat = !!r && (h.pre || p === v.pl), t = h.pre ? null : Core.totals(v, p);
  el.innerHTML = `<div id="tale"></div>${h.pre ? '' : `<div class="bar">${seg('who', [['moi', 'Ta range'], ['lui', 'Sa range']], who)}<span class="mut sm">${t.q != null && (r || p !== v.pl) ? pc(t.q) + ' d’équité' : nf(t.n, 0) + ' combinaisons'}</span></div>`}
   ${gridHTML(G, A, { mode: strat ? 's' : 'w', me: who === 'moi' ? cls : -1, sel: S.sel, id: 'sg' })}
   ${strat ? (h.pre ? preFreq(v, A) : freqHTML(A, t.f)) : `<p class="mut sm">${h.pre ? '' : who === 'moi' ? 'La stratégie s’affiche après ta décision.' : 'Les mains qu’il peut encore avoir, plus ou moins probables selon la hauteur de la case.'}</p>`}
   ${r && !h.pre ? `<div><h3 style="margin-bottom:8px">${Poker.NAMES[sel]}</h3>${combosHTML(v, p, sel, who === 'moi' ? h.hk : -1)}</div>` : ''}${srcNote(h, v)}`;
  if (!h.pre) { onSeg('who', k => { S.tab = k; S.sel = null; side(h, s, r); }); tale(h, s).then(x => { if ($('#tale') && T.S && T.S.h === h) $('#tale').innerHTML = x; }).catch(() => { }); }
  if (r && !h.pre) $('#sg').onclick = e => { const c = e.target.closest('[data-i]'); if (c) { S.sel = +c.dataset.i; const y = el.scrollTop; side(h, s, r); el.scrollTop = y; } };
}
const preFreq = (v, A) => { const f = A.map(() => 0); let n = 0; v.grid.forEach((g, i) => { n += Poker.NCOMB[i]; g.f.forEach((x, a) => f[a] += x * Poker.NCOMB[i]); }); return freqHTML(A, f.map(x => x / n)); };
const srcNote = (h, v) => `<p class="dim sm">${h.pre ? (h.exact ? 'Équilibre tapis ou fold calculé pour ta table.' : 'Estimation calculée pour ta table : ce qui se passe après le flop est approché, donc une main de bordure peut basculer.') : `${s_(v)} Solution calculée à ${v ? nf(v.ex, 2) : '0,6'} % du pot près, pour les ranges de départ et les tailles de mise proposées.`}</p>`;
const s_ = v => v && v.st ? '' : 'Flop de la bibliothèque.';

function serial(h) { const L = h.line; return { f: h.src.form, fi: h.src.name, pm: h.src.pm, he: h.hero, hk: h.hk, vk: h.vk, p: L.p, c: L.c, dec: h.dec.map(d => [d.st, h.snaps[d.n].line.p[d.st].length, d.i, d.g, +d.loss.toFixed(2)]) }; }
function keep(h, manual) { if (h.kept) return; h.kept = true; const w = h.dec.reduce((a, b) => !a || b.loss > a.loss ? b : a, null); h.rid = Store.addHand({ v: 2, sk: h.sp.id, q: JSON.stringify(serial(h)), loss: +(w ? w.loss : 0).toFixed(2), g: w ? w.g : 4, st: w ? w.st : 0, m: manual ? 1 : 0, what: w ? actName(Core.acts(h.snaps[w.n].v)[w.i]) + ' au lieu de ' + actName(Core.acts(h.snaps[w.n].v)[w.top]) : '' }).id; }
function finish(h) { if (!h.pre && h.bad) keep(h); }

/* ---- bilan ---- */
function bilan(m) {
  document.body.classList.remove('in'); keys = null; clearInterval(tick); const S = T.S; if (S.h) finish(S.h); const D = S.dec, ok = D.filter(x => x.g >= 3).length, ls = D.filter(x => x.loss != null), L = ls.reduce((a, x) => a + x.loss, 0), sec = D.reduce((a, x) => a + x.sec, 0) / (D.length || 1);
  const NW = S.spots.filter(s => Store.d.ok[s.id] && !S.ok[s.id]), bad = [...D].filter(x => x.g < 3).sort((a, b) => (b.loss || 0) - (a.loss || 0)), ST = { '-1': 'Préflop', 0: 'Flop', 1: 'Turn', 2: 'River' };
  m.innerHTML = `<div class="page"><div class="head"><h1>Séance terminée</h1><span class="bar"><button id="re">Refaire la même</button><button class="go" id="ho">Retour à l’entraînement</button></span></div>
  <div class="nums"><div><b>${D.length ? pc(ok / D.length) : '0 %'}</b><span>de bonnes décisions, ${ok} sur ${D.length}</span></div>${ls.length ? `<div><b>${nf(L, 2)} bb</b><span>perdues face au meilleur choix</span></div>` : ''}<div><b>${nf(sec, 0)} s</b><span>par décision en moyenne</span></div></div>
  ${NW.length ? `<p style="margin:-10px 0 26px"><b>${NW.map(s => s.n).join(', ')}</b> : validé.</p>` : ''}
  <h2 style="margin-bottom:8px">${bad.length ? 'À revoir, du plus coûteux au moins coûteux' : 'Aucune erreur à revoir'}</h2>
  ${bad.map((d, i) => { const h = d.h, v = h.snaps[d.n].v, A = Core.acts(v); return `<div class="hand">${cards(hc(h.hk))}<p><b>${actName(A[d.i])}</b> au lieu de <b>${actName(A[d.top])}</b><br><span class="mut sm">${h.pre ? h.title : `${ST[d.st]} ${ci(v.board)}, ${formOf(h).s}`}</span></p><span class="l g${d.g}">${d.loss != null ? '−' + nf(d.loss, 2) + ' bb' : Core.GR[d.g].n}</span>${h.pre ? '<span></span>' : `<button data-b="${i}">Revoir</button>`}</div>`; }).join('')}</div>`;
  $('#ho').onclick = () => { T.S = null; location.hash = 'entrainement'; }; $('#re').onclick = () => T.begin(S.spots, S.name);
  $$('[data-b]').forEach(b => b.onclick = () => { const d = bad[+b.dataset.b]; Browse.openHand(serial(d.h), { st: d.st, n: d.h.snaps[d.n].line.p[d.st].length }, d.h.src); });
}
addEventListener('keydown', e => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return; if (keys && location.hash === '#seance' && keys(e)) e.preventDefault(); });
T.stop = () => { keys = null; clearInterval(tick); };
T.drill = q => { const id = { open: q.pf ? 'push' : 'rfi', vo: 'bbdef', vj: 'call', v3: 'vs3b' }[q.sit]; T.begin([{ ...SID[id], fixed: q, n: Pre.title(q) }], Pre.title(q)); };
Object.assign(T, { SPOTS, SID, TR, stat, weak, need, V1 }); root.Train = T;
})(self);

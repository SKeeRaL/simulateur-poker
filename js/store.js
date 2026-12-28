/* Mémoire : base de l'artefact si elle répond, sinon ce navigateur. Reprend les données de la première version. */
(function (root) {
'use strict';
const LS = { get: k => { try { return JSON.parse(localStorage.getItem('sim-' + k)); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem('sim-' + k, JSON.stringify(v)); } catch (e) { } } };
/* dec : [spot, rue(-1 préflop,0 flop,1 turn,2 river), note 0-4, perte en centièmes de bb ou null, perte en % du pot ou null, secondes, type d'erreur, date en s] */
const blank = () => ({ v: 2, dec: [], ok: {}, set: { len: 10, fb: 'tout', hard: false, pause: false, open: false }, ts: 0 });
const St = { d: Object.assign(blank(), LS.get('v2')), old: LS.get('prog'), hands: LS.get('hands') || [], ranges: LS.get('ranges') || [], on: () => { } };
let db = null, ready = false, dirty = false, timer; const boot = St.d.ts || 0, t0 = Date.now(), pend = [];
const say = t => { const e = document.getElementById('sync'); if (e) e.textContent = t; };
const plain = x => JSON.parse(JSON.stringify(x));
let chain = Promise.resolve();
const put = f => { chain = chain.then(f).then(() => say('Progression enregistrée.')).catch(e => { console.warn(e); say('Enregistrement en ligne impossible pour le moment, la copie locale est à jour.'); }); };
function flush() { clearTimeout(timer); dirty = false; const c = plain(St.d); put(() => db.doc('trainer/v2').set(c)); }
function save() { St.d.ts = Date.now(); LS.set('v2', St.d); if (!ready) return; dirty = true; clearTimeout(timer); timer = setTimeout(flush, 900); }
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && ready && dirty) flush(); });
const addDec = (o, x) => { o.dec.push(x); if (o.dec.length > 800) o.dec.splice(0, o.dec.length - 800); };
St.rec = x => { addDec(St.d, x); if (!ready) pend.push(x); save(); };
St.setOpt = (k, v) => { St.d.set[k] = v; save(); };
St.valid = id => { if (!St.d.ok[id]) { St.d.ok[id] = Math.round(Date.now() / 1000); save(); return true; } return false; };
St.save = save;
const nid = p => p + Date.now().toString(36) + (Math.random() * 1296 | 0).toString(36);
St.addHand = h => { h.id = nid('h'); h.ts = Date.now(); St.hands.unshift(h); const out = St.hands.splice(80); LS.set('hands', St.hands); if (ready) { put(() => db.doc('errors/' + h.id).set(plain(h))); for (const o of out) put(() => db.doc('errors/' + o.id).delete()); } return h; };
St.dropHand = id => { St.hands = St.hands.filter(h => h.id !== id); LS.set('hands', St.hands); if (ready) put(() => db.doc('errors/' + id).delete()); };
St.saveRange = r => { if (!r.id) r.id = nid('r'); r.ts = Date.now(); const i = St.ranges.findIndex(x => x.id === r.id); i < 0 ? St.ranges.push(r) : St.ranges[i] = r; LS.set('ranges', St.ranges); if (ready) put(() => db.doc('ranges/' + r.id).set(plain(r))); return r; };
St.dropRange = id => { St.ranges = St.ranges.filter(r => r.id !== id); LS.set('ranges', St.ranges); if (ready) put(() => db.doc('ranges/' + id).delete()); };
St.reset = () => { const s = St.d.set; St.d = Object.assign(blank(), { set: s }); const L = St.hands; St.hands = []; LS.set('hands', []); if (ready) for (const h of L) put(() => db.doc('errors/' + h.id).delete()); save(); };
/* sauvegarde en texte, pour passer d'un appareil à l'autre */
const pipe = async (u8, T) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(T)).arrayBuffer());
St.code = async () => {
  const u = new TextEncoder().encode(JSON.stringify({ d: St.d, old: St.old, hands: St.hands, ranges: St.ranges })), z = root.CompressionStream ? await pipe(u, new CompressionStream('deflate')) : null, b = z || u;
  let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return (z ? 'SP2z.' : 'SP2j.') + btoa(s);
};
St.load = async t => { // ajoute sans rien effacer ; renvoie ce qui a été repris
  const m = /SP2([zj])\.([A-Za-z0-9+/=\s]+)/.exec(t); if (!m) throw new Error('code');
  const s = atob(m[2].replace(/\s/g, '')), u = Uint8Array.from(s, c => c.charCodeAt(0)), o = JSON.parse(new TextDecoder().decode(m[1] === 'z' ? await pipe(u, new DecompressionStream('deflate')) : u));
  if (!o || !o.d || !Array.isArray(o.d.dec)) throw new Error('code');
  const have = new Set(St.d.dec.map(x => JSON.stringify(x))), add = o.d.dec.filter(x => Array.isArray(x) && !have.has(JSON.stringify(x)));
  St.d.dec = St.d.dec.concat(add).sort((a, b) => a[7] - b[7]).slice(-800); for (const k in o.d.ok || {}) St.d.ok[k] = St.d.ok[k] || o.d.ok[k];
  if (!St.d.dec.length || add.length === St.d.dec.length) St.d.set = Object.assign(blank().set, o.d.set); if (o.old && !St.old) { St.old = o.old; LS.set('prog', o.old); }
  let nh = 0, nr = 0; for (const h of o.hands || []) if (h && h.id && !St.hands.some(x => x.id === h.id)) { St.hands.push(h); nh++; if (ready) put(() => db.doc('errors/' + h.id).set(plain(h))); } St.hands.sort((x, y) => y.ts - x.ts); St.hands.splice(80);
  for (const r of o.ranges || []) if (r && r.id && !St.ranges.some(x => x.id === r.id)) { St.ranges.push(r); nr++; if (ready) put(() => db.doc('ranges/' + r.id).set(plain(r))); }
  LS.set('hands', St.hands); LS.set('ranges', St.ranges); save(); return { dec: add.length, hands: nh, ranges: nr };
};
St.init = async () => {
  const local = 'Progression gardée sur cet appareil.';
  if (!root.claude || !root.claude.use) return say(local);
  try {
    db = await root.claude.use('db'); if (!db) return say(local);
    const [a, o, b, c] = await Promise.all([db.doc('trainer/v2').get(), db.doc('trainer/progress').get(), db.collection('errors').get(), db.collection('ranges').get()]);
    if ([a, o, b, c].some(x => x.metadata && x.metadata.fromCache)) return say('Hors ligne : progression gardée sur cet appareil.');
    let ahead = false;
    if (a.exists) { const d = Object.assign(blank(), plain(a.data())); d.set = Object.assign(blank().set, d.set); if (boot > (d.ts || 0)) ahead = true; else { for (const x of pend) addDec(d, x); St.d = d; } }
    if (o.exists) { St.old = plain(o.data()); LS.set('prog', St.old); if (!a.exists && !St.d.ts && St.old.pause) St.d.set.pause = true; }
    const mix = (loc, snap, col) => { const m = new Map(snap.docs.map(x => { const v = plain(x.data()); return [v.id, v]; })); for (const l of loc) if (!m.has(l.id) && (l.ts > t0 || (!a.exists && !snap.docs.length))) { m.set(l.id, l); put(() => db.doc(col + '/' + l.id).set(plain(l))); } return [...m.values()]; };
    St.hands = mix(St.hands, b, 'errors').sort((x, y) => y.ts - x.ts); St.ranges = mix(St.ranges, c, 'ranges').sort((x, y) => x.ts - y.ts);
    ready = true; LS.set('v2', St.d); LS.set('hands', St.hands); LS.set('ranges', St.ranges);
    if (pend.length || ahead || (!a.exists && St.d.ts)) save(); say('Progression enregistrée.'); St.on();
  } catch (e) { console.warn(e); say(local); }
};
root.Store = St;
})(self);

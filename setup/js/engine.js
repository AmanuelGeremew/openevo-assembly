// Keyframed scene state for the setup guide. Everything on screen is a pure function of the time t, so the timeline can be
// scrubbed: objects (and the hands) move between states { frame, M, vis }, where M is the pose in the frame object's coordinates
// (frame null = world). Scalar/string channels carry liquid levels, LCD text, the laptop screen and similar.
import * as THREE from 'three';

export const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _sa = new THREE.Vector3(), _sb = new THREE.Vector3();

export class Director {
  constructor() {
    this.objs = {};        // id -> { obj, init: state, segs: [] }
    this.chan = {};        // name -> { init, keys: [{ t0, t1, v, mode }] }
  }
  add(id, obj, init) {
    obj.matrixAutoUpdate = false;
    this.objs[id] = { id, obj, init: init || { frame: null, M: obj.matrix.clone(), vis: obj.visible }, segs: [] };
    return obj;
  }
  // a motion of object id over [t0, t1] to state `to`; opts: arc (mm lifted at mid-motion), via (states passed through), lin
  move(id, t0, t1, to, opts = {}) {
    const o = this.objs[id]; if (!o) throw new Error('no object ' + id);
    o.segs.push({ t0, t1: Math.max(t0 + 1e-4, t1), to: { vis: true, ...to }, arc: opts.arc || 0, via: opts.via || null, lin: !!opts.lin });
  }
  show(id, t, to) { const o = this.objs[id]; this.move(id, t, t + 1e-4, to || this.stateAt(id, t)); }
  hide(id, t) { const s = this.stateAt(id, t); this.move(id, t, t + 1e-4, { ...s, vis: false }); }
  // the state an object is in at time t (as last set at compile time; sorted on use)
  stateAt(id, t) {
    const o = this.objs[id]; let s = o.init;
    for (const g of o.segs.slice().sort((a, b) => a.t0 - b.t0)) if (g.t0 <= t + 1e-6) s = g.to;
    return s;
  }
  // scalar / string channels: set(name, t0, t1, value) eases numbers from the previous value; strings and objects switch at t0
  set(name, t0, t1, v) {
    const c = this.chan[name] || (this.chan[name] = { init: undefined, keys: [] });
    c.keys.push({ t0, t1: Math.max(t0, t1), v });
  }
  init(name, v) { (this.chan[name] || (this.chan[name] = { init: v, keys: [] })).init = v; }
  finalize() {
    for (const id in this.objs) this.objs[id].segs.sort((a, b) => a.t0 - b.t0);
    for (const n in this.chan) this.chan[n].keys.sort((a, b) => a.t0 - b.t0);
  }
  value(name, t) {
    const c = this.chan[name]; if (!c) return undefined;
    let v = c.init;
    for (const k of c.keys) {
      if (t < k.t0) break;
      if (typeof k.v === 'number' && typeof v === 'number' && t < k.t1) return v + (k.v - v) * ease((t - k.t0) / (k.t1 - k.t0));
      v = k.v;
    }
    return v;
  }
  // world matrices of every object at time t (null = hidden)
  evaluate(t) {
    const cache = new Map(), objs = this.objs;
    const stateW = s => {
      if (!s) return null;
      if (s.vis === false) return null;
      if (!s.frame) return s.M.clone();
      const F = worldOf(s.frame); if (!F) return null;
      return F.clone().multiply(s.M);
    };
    const stateWany = s => {     // world pose even if the state is hidden (for interpolation from a hidden frame)
      if (!s.frame) return s.M.clone();
      const F = worldAny(s.frame); return F ? F.clone().multiply(s.M) : null;
    };
    const anyCache = new Map();
    function worldAny(id) {
      if (anyCache.has(id)) return anyCache.get(id);
      anyCache.set(id, null);
      const o = objs[id]; let s = o.init; for (const g of o.segs) if (g.t0 <= t) s = g.to; else break;
      const r = stateWany(s); anyCache.set(id, r); return r;
    }
    function worldOf(id) {
      if (cache.has(id)) return cache.get(id);
      cache.set(id, null);
      const o = objs[id]; if (!o) return null;
      let k = -1; for (let i = 0; i < o.segs.length; i++) if (o.segs[i].t0 <= t) k = i; else break;
      let res;
      if (k < 0) res = stateW(o.init);
      else {
        const g = o.segs[k];
        if (t >= g.t1) res = stateW(g.to);
        else {
          const from = k > 0 ? o.segs[k - 1].to : o.init, u = (t - g.t0) / (g.t1 - g.t0), e = g.lin ? u : ease(u);
          if (from.vis === false && g.to.vis !== false && g.t1 - g.t0 < 0.01) res = stateW(g.to);
          else {
            const pts = [from, ...(g.via || []), g.to].map(stateWany);
            if (pts.some(m => !m) || g.to.vis === false) res = stateW(g.to);
            else res = path(pts, e, g.arc);
          }
        }
      }
      cache.set(id, res); return res;
    }
    const out = {};
    for (const id in objs) out[id] = worldOf(id);
    return out;
  }
}

function lerpM(A, B, e, arc) {
  A.decompose(_pa, _qa, _sa); B.decompose(_pb, _qb, _sb);
  _pa.lerp(_pb, e); if (arc) _pa.y += Math.sin(Math.PI * e) * arc; _qa.slerp(_qb, e); _sa.lerp(_sb, e);
  return new THREE.Matrix4().compose(_pa, _qa, _sa);
}
function path(pts, e, arc) {
  if (pts.length === 2) return lerpM(pts[0], pts[1], e, arc);
  const pos = pts.map(m => new THREE.Vector3().setFromMatrixPosition(m));
  const L = []; let tot = 0; for (let i = 1; i < pos.length; i++) { const d = pos[i].distanceTo(pos[i - 1]) + 1e-3; L.push(d); tot += d; }
  let u = e * tot, i = 0; while (i < L.length - 1 && u > L[i]) { u -= L[i]; i++; }
  return lerpM(pts[i], pts[i + 1], Math.min(1, u / L[i]), i === 0 ? arc : 0);
}

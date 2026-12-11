// Practice: the Assembly Manual's own timeline, held at every action that takes a part.
//
// The Watch timeline (compileTimeline in timeline.js) is played unchanged. Practice only decides where the
// playhead waits: just before each action that places or works on parts (in, move, back, stage, wires, robot,
// and the wires a step grows by itself) it holds until the learner clicks what that action takes in the 3D
// view: the part where it lies (table, bench or robot), the raw material a made part comes from (spool, coil,
// header strip, tape...), a wire's prepared piece or the wire itself, or the robot for a robot move. A right
// click plays exactly that action; show, glow, out, hide and wait then play by themselves up to the next held
// action. The step card is the Watch card (main.js renderCard) and the prompts are generic words plus the
// parts' own names from the material data: no procedure wording is added here.
import * as THREE from 'three';
import { cameraAt } from './timeline.js';
import { KIT_REGIONS } from './kit.js';

const GATED = new Set(['in', 'move', 'back', 'stage', 'wires', 'robot', 'auto']);
const VERB = { in: 'Pick up', move: 'Move', back: 'Put back', stage: 'Work on', wires: 'Wire', auto: 'Wire', robot: 'Move' };
const HOLD = 0.002;                       // the playhead waits this many seconds before a held action starts
const DUR = { robot: 2.2, grow: 1.9 };     // timeline.js defaults, used only if a segment cannot be found
const BOX1 = ['black', 'red', 'orange', 'yellow', 'green', 'blue'];   // colours in 22AWG Silicone Wire Kit Box 1 (kit.js)
const BENCH = { x0: -200, x1: 420, z0: -330, z1: 260 };              // the robot and the work surface beside it (steps.js)
const KEY = 'openevo.practice';
const AROUND = [[45, 1.33], [-45, 1.33], [90, 1.33], [-90, 1.33], [135, 1.33], [-135, 1.33], [180, 1.33], [0, 0.45], [45, 0.45], [-45, 0.45], [90, 0.45], [-90, 0.45], [135, 0.45], [-135, 0.45], [180, 0.45]];   // other views to try (degrees about the vertical, height of the view direction)
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const I = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const ICON = {
  hint: I('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.2 1.1 2V16h5v-.2c0-.8.4-1.5 1.1-2A6 6 0 0 0 12 3z"/>'),
  show: I('<circle cx="12" cy="12" r="9"/><path d="M10 8.6v6.8l5.4-3.4z" fill="currentColor" stroke="none"/>'),
  restart: I('<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4v4.5H8"/>'),
  skip: I('<path d="M5 5.5l9 6.5-9 6.5z"/><path d="M18 5v14"/>'),
  check: I('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  next: I('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  hand: I('<path d="M8.5 13V6a1.6 1.6 0 0 1 3.2 0v5.5"/><path d="M11.7 10.5a1.6 1.6 0 0 1 3.2 0v1.5"/><path d="M14.9 11a1.6 1.6 0 0 1 3.2 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.6-2.2l-2.6-3.2a1.5 1.5 0 0 1 2.2-2l2 2"/>'),
  play: I('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>'),
};
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = d => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} };

export function createPractice(api) {
  const { S, tl, parts, canvas, tip } = api;
  const wireSpec = Object.fromEntries(api.wires.map(w => [w.userData.spec.id, w.userData.spec]));
  const wireObj = Object.fromEntries(api.wires.map(w => [w.userData.spec.id, w]));
  const wireById = Object.fromEntries(tl.wires.map(x => [x.spec.id, x]));
  const ids = Object.keys(tl.parts);
  const saved = load();
  // progress kept in this browser only: per step id { d: done, m: misses, h: hints, s: shown } or { k: skipped } (numbers only)
  const res0 = saved.res && typeof saved.res === 'object' ? saved.res : {}, res = {};
  for (const id in res0) { const r = res0[id]; if (r && typeof r === 'object') res[id] = Object.fromEntries(['d', 'm', 'h', 's', 'k'].filter(x => Number.isFinite(r[x])).map(x => [x, r[x]])); }
  const store = { mode: saved.mode === 'test' ? 'test' : 'guided', res };
  const persist = () => save(store);

  // ------------------------------------------------------------------ the actions of a step and their times
  // compileTimeline does not keep per-action times, so they are re-derived here with its own rules (cursor,
  // delay, stagger, overlap, the automatic wires) and the segment lengths it produced.
  const match = pat => {
    if (Array.isArray(pat)) return pat.flatMap(match);
    if (typeof pat !== 'string') return [];
    if (pat.endsWith('*')) return ids.filter(id => id.startsWith(pat.slice(0, -1)));
    return tl.parts[pat] ? [pat] : [];
  };
  const SEG_KINDS = { in: ['in', 'move'], move: ['move'], back: ['move', 'in'], show: ['show'], glow: ['show'], out: ['out'], hide: ['out'] };
  const segAt = (id, t0, kinds) => tl.parts[id]?.segs.find(g => Math.abs(g.t0 - t0) < 1e-4 && (!kinds || kinds.includes(g.kind)));
  function actionsOf(k) {
    const st = tl.steps[k], out = [];
    let cursor = st.t0 + (st.lead ?? 0.7);
    for (const act of st.do || []) {
      const [kind, pat, a = {}, b = {}] = act;
      const opts = (kind === 'move' ? b : a) || {};
      const list = kind === 'robot' || kind === 'wait' || kind === 'wires' ? [] : match(pat);
      const stag = opts.stag ?? (list.length > 1 ? Math.min(0.32, 2.6 / list.length) : 0);
      const start = cursor + (opts.delay || 0);
      let last = start;
      const A = { kind, ids: list, wires: [], start, src: kind === 'in' ? opts.src : null };
      if (kind === 'wait') last = start + (pat || 1);
      else if (kind === 'robot') { const g = segAt('robot', start, ['move']); last = g ? g.t1 : start + (opts.dur || DUR.robot); }
      else if (kind === 'wires') {
        A.wires = (Array.isArray(pat) ? pat : [pat]).filter(i => wireById[i]);
        A.wires.forEach((w, i) => { last = Math.max(last, start + i * (opts.stag ?? 0.14) + DUR.grow); });
      } else list.forEach((id, i) => {
        const t0 = start + i * stag;
        let d = 1.2;                                     // a stage lasts 1.2 s in compileTimeline
        if (kind !== 'stage') { const g = segAt(id, t0, SEG_KINDS[kind]); d = g ? g.t1 - g.t0 : (opts.dur || 0); }
        last = Math.max(last, t0 + d);
      });
      A.end = last; out.push(A);
      cursor = opts.parallel ? cursor : (opts.overlap != null ? last - opts.overlap : last + 0.15);
    }
    // wires that reach their next growth stage in this step without an explicit action
    const auto = tl.wires.filter(x => (x.spec.grow || []).some(g => g[0] === st.id) && !(x.done && x.done.has(st.id)));
    if (auto.length) {
      const w0 = Math.max(cursor, st.t0 + 0.8), stg = Math.min(0.16, 3.2 / auto.length);
      out.push({ kind: 'auto', ids: [], wires: auto.map(x => x.spec.id), start: w0, end: w0 + (auto.length - 1) * stg + DUR.grow });
    }
    return out;
  }
  // held actions; back-to-back stage changes of the same parts (raw -> trimmed, strip -> tin) are one hold
  const gateCache = new Map();
  function gatesOf(k) {
    if (gateCache.has(k)) return gateCache.get(k);
    const gates = []; let prev = null;
    for (const a of actionsOf(k)) {
      if (!GATED.has(a.kind)) { prev = null; continue; }
      if (a.kind === 'stage' && prev && prev.kind === 'stage' && prev.ids.join() === a.ids.join()) { prev.end = a.end; continue; }
      prev = { kind: a.kind, ids: a.ids, wires: a.wires, src: a.src, start: a.start, end: a.end };
      gates.push(prev);
    }
    gateCache.set(k, gates);
    return gates;
  }

  // ------------------------------------------------------------------ what can be clicked for a held action
  const lastSeg = (id, T) => { const segs = tl.parts[id]?.segs || []; for (let i = segs.length - 1; i >= 0; i--) if (T >= segs[i].t0) return segs[i]; return null; };
  const visAt = (id, T) => { const s = lastSeg(id, T); return !!s && (T >= s.t1 ? s.kind !== 'out' : true); };
  const grownAt = (w, T) => { const x = wireById[w]; if (!x) return false; for (let i = x.segs.length - 1; i >= 0; i--) { const s = x.segs[i]; if (T >= s.t0) return (T >= s.t1 ? s.f1 : Math.max(s.f0, s.f1)) > 0; } return false; };
  // the parts a part is built onto at time T (its frame, that part's frame, ...), nearest first
  function carriers(id, T) {
    const out = []; let s = lastSeg(id, T), st = s && s.kind !== 'out' ? s.to : null;
    for (let n = 0; st && n < 14; n++) {
      const f = st.frame; if (!f || !tl.parts[f]) break; out.push(f);
      const fs = lastSeg(f, T); st = fs && fs.kind !== 'out' ? fs.to : { frame: tl.parts[f].frame0 };
    }
    return out;
  }
  const onRobot = (id, T) => carriers(id, T).includes('robot');
  // a click on something that rides on a part to click (a nut or washer on its button in the box, a board on its
  // module, a wire on the part it starts from) moves with that part, so it counts as that part
  function carrierIn(id, set, T) {
    if (id.startsWith('wire:')) { const f = wireById[id.slice(5)]?.follow; if (!f) return null; if (set.has(f)) return f; id = f; }
    return carriers(id, T).find(f => set.has(f)) || null;
  }
  function targetsOf(g, T) {
    const set = new Set(), fromSrc = [], srcIds = [];
    if (g.kind === 'robot') {
      for (const id of ids) if (parts[id] && parts[id].kind !== 'virtual' && !id.startsWith('prep:') && visAt(id, T) && onRobot(id, T)) set.add(id);
      for (const x of tl.wires) if (x.follow && grownAt(x.spec.id, T) && onRobot(x.follow, T)) set.add('wire:' + x.spec.id);
    } else if (g.kind === 'wires' || g.kind === 'auto') {
      for (const w of g.wires) { if (parts['prep:' + w] && visAt('prep:' + w, T)) set.add('prep:' + w); if (grownAt(w, T)) set.add('wire:' + w); }
      if (!set.size) for (const w of g.wires) set.add(BOX1.includes(wireSpec[w]?.color) ? 'kitWire1' : 'kitWire2');
    } else {
      g.ids.forEach((id, i) => {
        if (visAt(id, T)) { set.add(id); return; }
        const src = typeof g.src === 'function' ? g.src(id, i) : g.src;
        if (src && parts[src]) { set.add(src); fromSrc.push(id); if (!srcIds.includes(src)) srcIds.push(src); }
      });
    }
    const list = [...set];
    return { list, set, fromSrc, srcIds, glow: list.filter(id => parts[id] && parts[id].kind !== 'virtual') };
  }

  // ------------------------------------------------------------------ picking
  // the main.js pick (same ray, same visibility and drawRange rules), except that a mesh without its own part id
  // takes the id of the part it belongs to: in main.js such a click (a screw head, a board's chip, a needle's
  // shaft) falls through to whatever lies behind it
  const pray = new THREE.Raycaster(), pndc = new THREE.Vector2();
  const sceneRoot = S.scene.getObjectByName('OpenEvo') || S.scene;
  function pickNdc(cam, x, y) {
    pray.setFromCamera(pndc.set(x, y), cam);
    for (const h of pray.intersectObject(sceneRoot, true)) {
      let vis = true, id = null;
      for (let q = h.object; q; q = q.parent) { if (!q.visible) { vis = false; break; } if (!id && q.userData.partId) id = q.userData.partId; }
      if (!vis) continue;
      const dr = h.object.geometry?.drawRange; if (dr && dr.count !== Infinity && h.faceIndex != null && h.faceIndex * 3 >= dr.count) continue;
      if (id && id !== 'printBed') return id;
    }
    return null;
  }
  function pickPart(e) { const r = canvas.getBoundingClientRect(); return pickNdc(S.camera, (e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); }
  // what a click on a picked part answers for the current held action (the part itself or the part it rides on), or null
  const answerFor = id => !id || !cur?.tg ? null : cur.tg.set.has(id) ? id : carrierIn(id, cur.tg.set, held);

  // ------------------------------------------------------------------ names (the material data's own)
  function nameOf(id) {
    if (id.startsWith('wire:')) { const sp = wireSpec[id.slice(5)]; return { text: api.wireTitle(sp), color: sp.color }; }
    if (id.startsWith('prep:')) return { text: api.partLabel(id), color: wireSpec[id.slice(5)]?.color };
    return { text: api.partLabel(id) };
  }
  const groups = list => { const m = new Map(); for (const n of list) { const key = n.text + '|' + (n.color || ''); const e = m.get(key); if (e) e.count++; else m.set(key, { ...n, count: 1 }); } return [...m.values()]; };
  function promptOf(g, tg) {
    const verb = VERB[g.kind];
    if (g.kind === 'robot') return { verb, names: [{ ...nameOf('robot'), count: 1 }], forNames: null };
    if (g.kind === 'wires' || g.kind === 'auto') return { verb, names: groups(g.wires.map(w => nameOf(parts['prep:' + w] ? 'prep:' + w : 'wire:' + w))), forNames: null };
    if (tg.fromSrc.length) return { verb, names: groups([...g.ids.filter(id => !tg.fromSrc.includes(id)), ...tg.srcIds].map(nameOf)), forNames: groups(tg.fromSrc.map(nameOf)) };
    return { verb, names: groups(g.ids.map(nameOf)), forNames: null };
  }
  const nmHTML = n => `<span class="bp-nm">${n.color ? `<span class="sw ${esc(n.color)}"></span>` : ''}<span>${esc(n.text)}</span>${n.count > 1 ? `<b class="bp-x">×${n.count}</b>` : ''}</span>`;
  const namesHTML = (gs, max = 4) => gs.slice(0, max).map(nmHTML).join('') + (gs.length > max ? `<span class="bp-more">+${gs.length - max} more</span>` : '');
  const labelOf = id => nameOf(id).text;

  // ------------------------------------------------------------------ camera: the Watch camera, on a clock that may run ahead of a held playhead
  let camT = 0;
  function camAtTime(time) {           // = main.js camFor at another time
    const k = tl.stepAt(time), s = tl.steps[k], a = cameraAt(tl, time);
    if (!s.cam2) return a;
    const local = time - s.t0, at = s.dur * 0.55;
    if (local < at) return a;
    const v = typeof s.cam2 === 'string' ? tl.views[s.cam2] : s.cam2, u = clamp((local - at) / 1.6, 0, 1), e = u * u * (3 - 2 * u);
    return { pos: a.pos.clone().lerp(new THREE.Vector3(...v[0]), e), tgt: a.tgt.clone().lerp(new THREE.Vector3(...v[1]), e), k };
  }
  const camCap = () => { const t = api.t, s = tl.steps[tl.stepAt(t)]; return Math.max(t, s.t0 + Math.min(1.6, s.dur * 0.55)); };
  const pc = new THREE.PerspectiveCamera(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function poseCam(pose) {             // a camera at a pose the view will have (the step's view, a framing)
    pc.fov = S.camera.fov; pc.aspect = S.camera.aspect; pc.near = S.camera.near; pc.far = S.camera.far; pc.updateProjectionMatrix();
    pc.position.copy(pose.pos); pc.up.copy(S.camera.up); pc.lookAt(pose.tgt); pc.updateMatrixWorld(true);
    return pc;
  }
  // a view of `box` from the side the reference view looks from (az: turned that many radians about the vertical, el: height of the view direction)
  function fit(box, ref, wide, az = 0, el = 1.33) {   // wide: keep some of the surroundings in view, so where the part lies can be learnt
    const c = box.getCenter(new THREE.Vector3()), rad = Math.max(16, box.getSize(new THREE.Vector3()).length() / 2);
    const vf = S.camera.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * S.camera.aspect);
    const dist = clamp(rad / Math.sin(Math.min(vf, hf) / 2) * (wide ? 1.8 : 1.15), wide ? 300 : 160, 2600);
    const d = ref.pos.clone().sub(ref.tgt); d.y = 0; if (d.lengthSq() < 1) d.set(0, 0, 1);
    d.normalize().applyAxisAngle(_up, az); d.y = el; d.normalize();
    return { pos: c.clone().addScaledVector(d, dist), tgt: c };
  }
  function regionAround(box) {          // Test me: show the whole area a part lies in, not the part
    const c = box.getCenter(new THREE.Vector3());
    for (const R of [...Object.values(KIT_REGIONS), BENCH]) if (c.x >= R.x0 - 40 && c.x <= R.x1 + 40 && c.z >= R.z0 - 40 && c.z <= R.z1 + 40) return new THREE.Box3(new THREE.Vector3(R.x0, 0, R.z0), new THREE.Vector3(R.x1, 60, R.z1));
    return null;
  }
  // the box of what is drawn: stage meshes that are hidden (a lead before it is trimmed...) do not count
  const _b = new THREE.Box3();
  function visBox(o) {
    const b = new THREE.Box3(); o.updateMatrixWorld(true);
    (function walk(n) {
      if (!n.visible) return;
      if (n.isMesh && n.geometry) { if (!n.geometry.boundingBox) n.geometry.computeBoundingBox(); if (!n.geometry.boundingBox.isEmpty()) b.union(_b.copy(n.geometry.boundingBox).applyMatrix4(n.matrixWorld)); }
      for (const c of n.children) walk(c);
    })(o);
    return b;
  }
  function targetBoxes() {
    const out = [];
    for (const id of cur.tg.list) {
      const o = parts[id]?.obj; if (!o || !o.visible) continue;
      const b = visBox(o); if (!b.isEmpty()) out.push({ id, b });
    }
    if (!out.length) for (const id of cur.tg.list) { const w = id.startsWith('wire:') && wireObj[id.slice(5)]; if (w && w.visible) { const b = visBox(w); if (!b.isEmpty()) out.push({ id, b }); } }
    return out;
  }
  // a few points on what is drawn of a part (vertices of its visible meshes, within a wire's grown length)
  function samplePoints(o, n) {
    const out = []; o.updateMatrixWorld(true);
    (function walk(m) {
      if (!m.visible) return;
      const g = m.isMesh && m.geometry, a = g && g.attributes.position;
      if (a) {
        const idx = g.index, cnt = Math.min(idx ? idx.count : a.count, g.drawRange.count), step = Math.max(1, Math.floor(cnt / n));
        for (let i = Math.floor(step / 2); i < cnt; i += step) out.push(new THREE.Vector3().fromBufferAttribute(a, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld));
      }
      m.children.forEach(walk);
    })(o);
    return out;
  }
  // what lies over the 3D view and takes the click or hides the part there: the title card, the toolbar, the readout, the Practice bar
  const COVERS = ['.brand', '.toolbar', '.readout', '.bp-hud'];
  function coverRects() {
    const out = [];
    for (const s of COVERS) { const el = document.querySelector(s); if (!el || el.hidden) continue; const r = el.getBoundingClientRect(); if (r.width && r.height) out.push(r); }
    return out;
  }
  // targets a click can reach from camera pose `pose`, each with a point where a click lands on it (m: how far
  // towards the edges of the view that point may lie)
  function clickable(pose, m = 0.93) {
    const cam = poseCam(pose), out = [], r = canvas.getBoundingClientRect(), covers = coverRects();
    const list = cur.tg.list.length > 24 ? cur.tg.list.filter((_, i) => i % Math.ceil(cur.tg.list.length / 24) === 0) : cur.tg.list;
    for (const id of list) {
      const o = id.startsWith('wire:') ? wireObj[id.slice(5)] : parts[id]?.obj; if (!o || !o.visible) continue;
      const pts = samplePoints(o, 8), c = visBox(o).getCenter(new THREE.Vector3()); pts.unshift(c);
      for (const p of pts.slice(0, 9)) {
        _w.copy(p).project(cam); if (_w.z > 1 || Math.abs(_w.x) > m || Math.abs(_w.y) > m) continue;
        const sx = r.left + (_w.x + 1) / 2 * r.width, sy = r.top + (1 - _w.y) / 2 * r.height;
        if (covers.some(b => sx > b.left - 6 && sx < b.right + 6 && sy > b.top - 6 && sy < b.bottom + 6)) continue;
        if (answerFor(pickNdc(cam, _w.x, _w.y))) { out.push({ id, p }); break; }
      }
    }
    return out;
  }
  // bring what can be clicked into view when the step's own view does not show it well (only at its edges counts
  // as not shown): what can be clicked from the step's view if anything, else the parts lying loose (not built onto
  // anything), else all of them
  function frameTargets(precise) {
    const bs = targetBoxes(); if (!bs.length) return;
    const ref = api.userCam ? { pos: S.camera.position.clone(), tgt: S.controls.target.clone() } : camAtTime(camCap());
    const ok = clickable(ref, 0.84);
    if (!precise && ok.length) { placeMarks(ok); return; }
    let sel = ok.length ? bs.filter(x => ok.some(o => o.id === x.id)) : bs.filter(x => !carriers(x.id, held).length);
    if (!sel.length) sel = bs;
    const box = new THREE.Box3(); sel.forEach(x => box.union(x.b));
    const region = !precise && store.mode === 'test' ? regionAround(box) : null;
    const wide = !precise && !region;
    let pose = fit(region || box, ref, wide), ok2 = clickable(pose);
    // hidden from that side (a card in its slot, a part behind its module): look from around it instead
    for (const [deg, el] of AROUND) {
      if (ok2.length) break;
      const p2 = fit(box, ref, false, deg * Math.PI / 180, el), ok3 = clickable(p2);
      if (ok3.length) { pose = p2; ok2 = ok3; }
    }
    api.camTo(pose.pos, pose.tgt, 850, true); framed = true;
    // seen from nowhere (a vial in its reactor well): a click whose ray passes through it counts
    enclosed = ok2.length ? [] : sel;
    placeMarks(ok2.length ? ok2 : sel.map(x => ({ id: x.id, p: x.b.getCenter(new THREE.Vector3()) })));
  }

  // ------------------------------------------------------------------ DOM
  const rootEl = document.getElementById('bpRoot');
  const app = document.getElementById('app');
  rootEl.innerHTML = `
    <div class="bp-top">
      <div class="bp-seg" role="group" aria-label="Practice mode"><button type="button" data-mode="guided">Guided</button><button type="button" data-mode="test">Test me</button></div>
      <div class="bp-prog"><div class="bp-prog-txt"></div><div class="bp-bar"><i></i></div></div>
    </div>
    <p class="bp-help"></p>
    <div class="card bp-head"></div>
    <div class="bp-task" aria-live="polite"></div>
    <article class="card bp-manual"></article>
    <div class="list-head">Contents</div>
    <ol class="step-list bp-list"></ol>
    <div class="bp-foot"><button type="button" class="bp-reset">Reset practice progress</button></div>`;
  const $r = s => rootEl.querySelector(s);
  const headEl = $r('.bp-head'), taskEl = $r('.bp-task'), manEl = $r('.bp-manual'), listEl = $r('.bp-list');
  const hudEl = document.createElement('div'); hudEl.className = 'bp-hud'; hudEl.hidden = true; hudEl.setAttribute('aria-live', 'polite'); app.appendChild(hudEl);
  const toastEl = document.createElement('div'); toastEl.className = 'bp-toast'; toastEl.setAttribute('role', 'status'); app.appendChild(toastEl);
  const marksEl = document.createElement('div'); marksEl.className = 'bp-marks'; marksEl.setAttribute('aria-hidden', 'true'); app.insertBefore(marksEl, document.getElementById('labels')?.nextSibling || null);
  const tabBox = rootEl.closest('.tab');

  // ------------------------------------------------------------------ state
  let on = false, cur = null, phase = 'off', held = 0, stopT = 0, framed = false, hintOn = false, returnAt = 0, frameWait = 0, resumeT = null, toastTimer = 0;
  const NONE = [];
  let glowPairs = [], marks = [], enclosed = [], waitAt = 0;
  const flashed = {};

  // Guided (or after Hint): a pulsing ring on a clickable spot of each part to click (when there are many, one ring
  // on the part nearest the middle of them)
  function placeMarks(list) {
    if (list.length > 12) {
      const m = list.reduce((a, x) => a.add(x.p), new THREE.Vector3()).multiplyScalar(1 / list.length);
      marks = [list.reduce((a, x) => (x.p.distanceToSquared(m) < a.p.distanceToSquared(m) ? x : a)).p];
    } else marks = list.map(x => x.p);
    while (marksEl.children.length < marks.length) { const d = document.createElement('i'); d.className = 'bp-mark'; marksEl.appendChild(d); }
    [...marksEl.children].forEach((d, i) => { d.style.display = i < marks.length ? '' : 'none'; });
  }
  function drawMarks() {
    const show = on && phase === 'wait' && (store.mode === 'guided' || hintOn) && marks.length;
    marksEl.hidden = !show; if (!show) return;
    const r = canvas.getBoundingClientRect(), drawn = [];
    marks.forEach((c, i) => {
      const d = marksEl.children[i]; _v.copy(c).project(S.camera);
      const x = r.left + (_v.x + 1) / 2 * r.width, y = r.top + (1 - _v.y) / 2 * r.height;
      const vis = _v.z < 1 && x > r.left + 6 && x < r.right - 6 && y > r.top + 6 && y < r.bottom - 6 && !drawn.some(([a, b]) => Math.hypot(a - x, b - y) < 26);
      if (vis) drawn.push([x, y]);
      d.style.opacity = vis ? 1 : 0; if (vis) d.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
  }

  function seek(x) { api.seek(x); camT = api.t; }
  function startStep(k) {
    k = clamp(k, 0, tl.steps.length - 1); const s = tl.steps[k];
    cur = { k, gates: gatesOf(k), gi: 0, misses: 0, hints: 0, shown: 0, marks: [], gateMiss: 0, tg: null, prompt: null };
    framed = false; hintOn = false; glowPairs = []; marks = [];
    api.camFree(); seek(s.t0 + 0.001);
    renderStep(); updateList();
    if (tabBox && tabBox.scrollTop > 40) tabBox.scrollTo({ top: 0, behavior: 'smooth' });
    phase = 'intro';
    stopT = cur.gates.length ? cur.gates[0].start - HOLD : s.t0 + s.dur - 0.05;
    if (stopT <= api.t + 1e-4) arrive(); else api.play(stopT);
    renderTask(); hud();
  }
  function arrive() {
    if (api.t < stopT - 1e-3) { api.play(stopT); return; }
    if (phase === 'play') cur.gi++;
    if (cur.gi < cur.gates.length) enterWait(); else finish();
  }
  function enterWait() {
    phase = 'wait'; const g = cur.gates[cur.gi];
    held = g.start - HOLD; if (Math.abs(api.t - held) > 1e-4) api.seek(held);
    hintOn = false; cur.gateMiss = 0;
    cur.tg = targetsOf(g, held); cur.prompt = promptOf(g, cur.tg);
    glowPairs = cur.tg.glow.map(id => [id, 0]); marks = []; enclosed = []; waitAt = performance.now();
    frameWait = 2;                     // after the held pose has been drawn
    renderTask(); hud();
  }
  function correct(how, id) {
    if (phase !== 'wait') return;
    cur.marks[cur.gi] = how === 'show' ? 'shown' : cur.gateMiss ? 'miss' : 'ok';
    if (how === 'show') cur.shown++;
    if (id && parts[id]) { api.flash(id); flashed[id] = performance.now(); }
    hintOn = false; glowPairs = []; marks = [];
    if (framed) {                       // back to the step's view, then play
      const p = camAtTime(Math.max(camCap(), api.t)); api.camTo(p.pos, p.tgt, 700, false); framed = false;
      phase = 'return'; returnAt = performance.now() + 720; renderTask(); hud();
    } else startPlay();
  }
  function startPlay() {
    const s = tl.steps[cur.k], nx = cur.gates[cur.gi + 1];
    phase = 'play'; stopT = nx ? nx.start - HOLD : s.t0 + s.dur - 0.05;
    api.play(stopT); renderTask(); hud();
  }
  function finish() {
    phase = 'done'; const s = tl.steps[cur.k];
    store.res[s.id] = { d: 1, m: cur.misses, h: cur.hints, s: cur.shown };
    persist(); updateList(); renderTop(); renderTask(); hud();
  }
  function miss(id) {
    cur.misses++; cur.gateMiss++;
    toast(`Not this one: ${labelOf(id)}`);
    renderTask(); hud();
    hudEl.classList.remove('bp-shake'); void hudEl.offsetWidth; hudEl.classList.add('bp-shake');
  }
  function hint() {
    if (phase !== 'wait') return;
    cur.hints++; hintOn = true; frameWait = 0; frameTargets(true); renderTask(); hud();
  }
  function skip() {
    const s = tl.steps[cur.k];
    if (!store.res[s.id]?.d) { store.res[s.id] = { k: 1 }; persist(); }
    if (cur.k < tl.steps.length - 1) { startStep(cur.k + 1); return; }
    api.camFree(); framed = false; glowPairs = []; seek(s.t0 + s.dur - 0.05); phase = 'done'; updateList(); renderTop(); renderTask(); hud();
  }
  function toast(text) {
    toastEl.textContent = text; toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }

  // ------------------------------------------------------------------ rendering
  function renderTop() {
    rootEl.querySelectorAll('.bp-seg button').forEach(b => { const onB = b.dataset.mode === store.mode; b.classList.toggle('on', onB); b.setAttribute('aria-pressed', onB); });
    $r('.bp-help').textContent = store.mode === 'guided' ? 'Guided: the part to click is highlighted in the 3D view.' : 'Test me: nothing is highlighted and the 3D labels are off. Hint shows the part.';
    const total = tl.steps.length - 1, done = tl.steps.slice(1).filter(s => store.res[s.id]?.d).length;
    $r('.bp-prog-txt').innerHTML = `<b>${done}</b> / ${total} steps done`;
    $r('.bp-bar i').style.width = (done / total * 100).toFixed(1) + '%';
    document.body.classList.toggle('bp-test', on && store.mode === 'test');
  }
  // the Watch step card (same verbatim manual text, parts and wires), without its Watch navigation
  function renderStep() {
    const tpl = document.createElement('template'); tpl.innerHTML = api.renderCard(cur.k);
    const f = tpl.content;
    headEl.replaceChildren(...[f.querySelector('.meta'), f.querySelector('h2')].filter(Boolean));
    f.querySelectorAll('[data-nav]').forEach(b => b.closest('.nav2')?.remove());
    f.querySelectorAll('.pchip').forEach(b => { b.disabled = true; b.tabIndex = -1; });
    manEl.replaceChildren(f);
    manEl.querySelectorAll('[data-tabgo]').forEach(b => b.addEventListener('click', () => document.querySelector(`.tabs button[data-tab="${b.dataset.tabgo}"]`)?.click()));
  }
  const btn = (act, icon, label, dis, cls = '') => `<button type="button" class="${cls}" data-bp="${act}" ${dis ? 'disabled' : ''}>${icon}<span>${label}</span></button>`;
  function renderTask() {
    if (!cur) { taskEl.innerHTML = ''; return; }
    const n = cur.gates.length, s = tl.steps[cur.k];
    const dots = n && n <= 16 ? `<span class="bp-dots">${cur.gates.map((g, i) => `<i class="bp-dot ${cur.marks[i] || (i === cur.gi && phase !== 'done' ? 'now' : '')}"></i>`).join('')}</span>` : '';
    const count = n ? `<span class="bp-count">Action ${Math.min(cur.gi + 1, n)} of ${n}</span>` : `<span class="bp-count">No parts to click</span>`;
    const top = `<div class="bp-task-top">${dots}${count}<span class="bp-misses ${cur.misses ? 'has' : ''}">${cur.misses} miss${cur.misses === 1 ? '' : 'es'}</span></div>`;
    if (phase === 'done') {
      const parts2 = [cur.misses ? `${cur.misses} miss${cur.misses === 1 ? '' : 'es'}` : 'No misses'];
      if (cur.hints) parts2.push(`${cur.hints} hint${cur.hints === 1 ? '' : 's'}`);
      if (cur.shown) parts2.push(`${cur.shown} shown`);
      const last = cur.k >= tl.steps.length - 1;
      taskEl.className = 'bp-task bp-is-done';
      taskEl.innerHTML = `${top}<div class="bp-done"><span class="bp-ok-ic">${ICON.check}</span><div><div class="bp-done-t">${last ? 'End of the Assembly Manual' : 'Step complete'}</div><div class="bp-done-s">${parts2.join(' · ')}</div></div></div>
        <div class="bp-btns two">${btn('restart', ICON.restart, 'Restart step')}${btn('next', ICON.next, 'Next step', last, 'primary')}</div>`;
      return;
    }
    taskEl.className = 'bp-task' + (phase === 'wait' ? ' bp-is-wait' : '');
    let body;
    const g = cur.gates[cur.gi];
    if (phase === 'wait') {
      const p = cur.prompt;
      const status = store.mode === 'guided' || hintOn ? 'Click the highlighted part in the 3D view.' : 'Find it in the 3D view and click it.';
      body = `<div class="bp-prompt"><div class="bp-verb">${esc(p.verb)}:</div><div class="bp-names">${namesHTML(p.names)}</div>${p.forNames ? `<div class="bp-for"><span>for:</span>${namesHTML(p.forNames, 3)}</div>` : ''}</div>
        <div class="bp-status">${ICON.hand}<span>${status}</span></div>`;
    } else {
      const p = g && (phase === 'play' || phase === 'return') ? cur.prompt : null;
      body = `<div class="bp-prompt bp-dim">${p ? `<div class="bp-verb">${esc(p.verb)}:</div><div class="bp-names">${namesHTML(p.names)}</div>` : `<div class="bp-names bp-wait-t">${n ? 'Playing…' : 'This step plays by itself.'}</div>`}</div>
        <div class="bp-status">${ICON.play}<span>${p ? 'Playing this action…' : 'Playing…'}</span></div>`;
    }
    const w = phase === 'wait';
    taskEl.innerHTML = `${top}${body}<div class="bp-btns">${btn('hint', ICON.hint, 'Hint', !w)}${btn('show', ICON.show, 'Show me', !w)}${btn('restart', ICON.restart, 'Restart step')}${btn('skip', ICON.skip, 'Skip step')}</div>`;
  }
  function hud() {
    if (!on || !cur || (phase !== 'wait' && phase !== 'done')) { hudEl.hidden = true; return; }
    hudEl.hidden = false;
    if (phase === 'done') {
      const last = cur.k >= tl.steps.length - 1;
      hudEl.className = 'bp-hud bp-hud-done';
      hudEl.innerHTML = `<span class="bp-hud-ic">${ICON.check}</span><span class="bp-hud-txt">${last ? 'End of the Assembly Manual' : 'Step complete'}</span>${last ? '' : `<button type="button" class="bp-hud-btn" data-bp="next">Next step</button>`}`;
      return;
    }
    const p = cur.prompt, n0 = p.names[0];
    hudEl.className = 'bp-hud';
    hudEl.innerHTML = `<span class="bp-hud-ic">${ICON.hand}</span><span class="bp-hud-txt"><b>${esc(p.verb)}:</b> ${esc(n0.text)}${n0.count > 1 ? ` ×${n0.count}` : ''}${p.names.length > 1 ? ` <span class="bp-more">+${p.names.length - 1} more</span>` : ''}</span><span class="bp-hud-n">${cur.gi + 1}/${cur.gates.length}</span>`;
  }
  function buildList() {
    let html = '', lastCh = null;
    tl.steps.forEach((s, i) => {
      if (s.ch !== lastCh) { const c = api.chapterOf(s.ch); html += `<li class="chap" style="--c:${c.color}">${esc(c.name)}</li>`; lastCh = s.ch; }
      const label = s.ch === 'hw' || s.ch === 'test' ? api.firstSentence(s.text) : s.title;
      html += `<li class="s" data-i="${i}"><span class="n">${api.stepNo(s)}</span><span>${esc(label)}</span><span class="bp-tk"></span></li>`;
    });
    listEl.innerHTML = html;
  }
  function updateList() {
    listEl.querySelectorAll('li.s').forEach(li => {
      const i = +li.dataset.i, r = store.res[tl.steps[i].id];
      li.classList.toggle('cur', !!cur && i === cur.k);
      const st = !r ? '' : r.d ? (r.m || r.s ? 'warn' : 'ok') : 'skip', tk = li.lastElementChild;
      const key = st + (r?.m || '');
      if (tk.dataset.k === key) return;
      tk.dataset.k = key; tk.className = 'bp-tk' + (st ? ' bp-' + st : '');
      tk.innerHTML = st === 'ok' || st === 'warn' ? ICON.check + (r.m ? `<i>${r.m}</i>` : '') : st === 'skip' ? '–' : '';
      tk.title = !st ? '' : st === 'skip' ? 'Skipped' : `Done${r.m ? ` · ${r.m} miss${r.m === 1 ? '' : 'es'}` : ''}${r.s ? ` · ${r.s} shown` : ''}`;
    });
  }

  // ------------------------------------------------------------------ input
  function onAction(act) {
    if (!cur) return;
    if (act === 'hint') hint();
    else if (act === 'show') correct('show');
    else if (act === 'restart') startStep(cur.k);
    else if (act === 'skip') skip();
    else if (act === 'next') startStep(cur.k + 1);
  }
  taskEl.addEventListener('click', e => { const b = e.target.closest('[data-bp]'); if (b && !b.disabled) onAction(b.dataset.bp); });
  hudEl.addEventListener('click', e => { const b = e.target.closest('[data-bp]'); if (b) onAction(b.dataset.bp); });
  listEl.addEventListener('click', e => { const li = e.target.closest('li.s'); if (li && on) startStep(Math.max(1, +li.dataset.i)); });   // the cover has nothing to practise (as Prev and entering Practice)
  rootEl.querySelector('.bp-seg').addEventListener('click', e => {
    const b = e.target.closest('[data-mode]'); if (!b || b.dataset.mode === store.mode) return;
    store.mode = b.dataset.mode; persist(); renderTop(); renderTask(); hud();
  });
  rootEl.querySelector('.bp-reset').addEventListener('click', () => { store.res = {}; persist(); updateList(); renderTop(); });

  // a small allowance for parts only a few pixels across: a click within 10 px of one counts
  function nearSmallTarget(e) {
    if (!cur || cur.tg.list.length > 40) return null;
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    S.camera.updateMatrixWorld();
    for (const { id, b } of targetBoxes()) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, behind = false;
      for (let i = 0; i < 8; i++) {
        _w.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(S.camera);
        if (_w.z > 1) behind = true;
        const px = (_w.x + 1) / 2 * r.width, py = (1 - _w.y) / 2 * r.height;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      if (behind || Math.hypot(x1 - x0, y1 - y0) > 30) continue;
      if (x >= x0 - 10 && x <= x1 + 10 && y >= y0 - 10 && y <= y1 + 10) return id;
    }
    return null;
  }
  // ...and for thin ones (wires, tubing, needles): the pick tried a few pixels around the click
  function ringPick(e, r) {
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, hit = answerFor(pickPart({ clientX: e.clientX + Math.cos(a) * r, clientY: e.clientY + Math.sin(a) * r }));
      if (hit) return hit;
    }
    return null;
  }
  function click(e) {
    if (!on) return false;
    if (phase !== 'wait') return true;
    const id = pickPart(e), hit = answerFor(id);
    if (hit) { correct('click', hit); return true; }
    const inside = enclosed.find(x => pray.ray.intersectsBox(x.b));      // pray: the ray pickPart just cast
    if (inside) { correct('click', inside.id); return true; }
    // Test me: a click that lands right on another part is that part (only a 3 px ring for thin targets);
    // Guided keeps the wider allowance
    const near = id && store.mode === 'test' ? ringPick(e, 3) : (ringPick(e, 5) || (!id && ringPick(e, 10)) || nearSmallTarget(e));
    if (near) { correct('click', near); return true; }
    if (id) miss(id);
    return true;
  }
  function hover(e) {
    if (!on) return false;
    const id = pickPart(e);
    canvas.style.cursor = id && phase === 'wait' ? 'pointer' : '';
    if (id && store.mode === 'guided') { tip.textContent = labelOf(id); tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; tip.style.opacity = 1; }
    else tip.style.opacity = 0;
    return true;
  }
  // base: the timeline's own glow this frame (parts that are placed or highlighted fade out over 1.4 s after their
  // action). The held playhead would freeze that fade, leaving the part placed just before (or a material the step
  // highlighted) lit while the learner looks for the next part, also in Test me: from the hold on, a glow from an
  // action that began before the hold fades out in 0.4 s; actions played after the click glow as in Watch.
  function glow(now, base) {
    if (base && on && cur && (phase === 'wait' || phase === 'return' || phase === 'play')) {
      const f = phase === 'wait' ? clamp(1 - (now - waitAt) / 400, 0, 1) : 0;
      for (const id in base) {
        if (now - (flashed[id] || -1e9) < 1500) continue;       // the flash of a right click stays
        const s = lastSeg(id, api.t); if (!s || s.t0 >= held - 1e-6) continue;
        if (f > 0.01) base[id] *= f; else delete base[id];
      }
    }
    if (!on || phase !== 'wait' || !(store.mode === 'guided' || hintOn) || !glowPairs.length) return NONE;
    const g = (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(now / 210))) * (glowPairs.length > 40 ? 0.55 : 1);
    for (const p of glowPairs) p[1] = g;
    return glowPairs;
  }
  // Watch's keys and transport do not drive the timeline while Practice is open
  window.addEventListener('keydown', e => {
    if (!on || e.target.matches?.('input, textarea, select')) return;
    if (![' ', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.stopImmediatePropagation();
    if (!e.target.closest?.('button, a')) e.preventDefault();
  }, true);
  window.addEventListener('click', e => {
    if (!on) return;
    const b = e.target.closest?.('#btnPrev, #btnNext, #btnPlay'); if (!b) return;
    e.stopPropagation(); e.preventDefault();
    if (b.id === 'btnPrev') startStep(cur ? Math.max(1, cur.k - 1) : 1); else if (b.id === 'btnNext') startStep(cur ? cur.k + 1 : 1);
  }, true);
  window.addEventListener('pointerdown', e => { if (on && e.target.closest?.('#timeline')) e.stopPropagation(); }, true);
  // the Practice tab turns Practice on; any other tab gives the timeline back to Watch
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => (b.dataset.tab === 'practice' ? enter() : leave())));
  // the tab row now holds one more tab: where it does not fit (phones) it scrolls, and its right edge fades while more tabs lie beyond
  const tabsEl = document.querySelector('.tabs');
  const tabsFade = () => tabsEl?.classList.toggle('bp-tabs-more', tabsEl.scrollLeft + tabsEl.clientWidth < tabsEl.scrollWidth - 2);
  tabsEl?.addEventListener('scroll', tabsFade, { passive: true }); window.addEventListener('resize', tabsFade); tabsFade();

  function enter() {
    if (on) return;
    on = true; document.body.classList.add('bp-on'); renderTop();
    const pop = document.getElementById('pop'); if (pop) pop.style.display = 'none';
    tip.style.opacity = 0;
    if (cur && resumeT != null && Math.abs(api.t - resumeT) < 1e-6) {      // Watch did not move: carry on where Practice was left
      camT = api.t;
      if (phase === 'wait') { cur.gi = Math.min(cur.gi, cur.gates.length - 1); enterWait(); }
      else if (phase === 'return') startPlay();
      else if (phase === 'intro' || phase === 'play') api.play(stopT);
      renderStep(); updateList(); renderTask(); hud();
    } else startStep(Math.max(1, tl.stepAt(api.t)));
  }
  function leave() {
    if (!on) return;
    on = false; api.pause(); resumeT = api.t;
    if (framed || phase !== 'off') api.camFree();
    framed = false; glowPairs = [];
    document.body.classList.remove('bp-on', 'bp-test');
    hudEl.hidden = true; toastEl.classList.remove('show'); canvas.style.cursor = ''; tip.style.opacity = 0;
  }

  // ------------------------------------------------------------------ per frame
  let lastNow = performance.now();
  function tick(now) { update(now); requestAnimationFrame(tick); }
  function update(now) {
    const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000)); lastNow = now;
    if (on && cur) {
      camT = Math.max(api.t, Math.min(camCap(), camT + dt));
      if ((phase === 'intro' || phase === 'play') && !api.playing) arrive();
      else if (phase === 'return' && now >= returnAt) startPlay();
      else if (phase === 'wait') {
        if (Math.abs(api.t - held) > 1e-4) api.seek(held);        // something else moved the playhead: hold it at the action again
        if (frameWait > 0 && --frameWait === 0) frameTargets(false);
      }
    }
    drawMarks();
  }
  buildList(); renderTop(); updateList();
  requestAnimationFrame(tick);
  if (document.querySelector('.tabs button[data-tab="practice"]')?.classList.contains('active')) enter();

  return {
    get on() { return on; },
    click, hover, glow,
    cam: () => camAtTime(Math.max(camT, api.t)),
    // for tests in site/_dev
    get state() { return { on, phase, k: cur?.k, id: cur && tl.steps[cur.k].id, gi: cur?.gi, gates: cur?.gates.length, misses: cur?.misses, targets: cur?.tg?.list, held, stopT, framed, mode: store.mode }; },
    gatesOf, targetsOf, promptOf, startStep, update, pickAt: (x, y) => pickPart({ clientX: x, clientY: y }),
    hitAt: (x, y) => { const id = pickPart({ clientX: x, clientY: y }); return answerFor(id) || enclosed.find(b => pray.ray.intersectsBox(b.b))?.id || id; },
  };
}

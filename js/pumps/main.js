// Replacing the pumps on an assembled OpenEvo: a separate page that reuses the 3D Assembly Manual's parts,
// wires and timeline engine (js/assembly.js, wires.js, labware.js, timeline.js) without changing them.
import * as THREE from 'three';
import { createScene } from '../scene.js';
import { buildAssembly } from '../assembly.js';
import { buildWires } from '../wires.js';
import { buildLabware, buildWireProps, calRig, CAL_N } from '../labware.js';
import { FRAMES } from '../steps.js';
import { compileTimeline, applyTimeline, cameraAt } from '../timeline.js';
import { M } from '../materials.js';
import * as B from '../builders.js';
import { START_KEEP, START_STAGES, START_POSES } from './start.js';
import { buildHand, poseOf, poseInfo, gripLocal, lerpPose } from './hands.js';
import { makeSteps, CHAPTERS, VIEWS, CONFIG_SPEED, TERM, calTimes } from './steps.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const QS = new URLSearchParams(location.search);
function updateLayout() { const f = QS.get('layout'); document.body.classList.toggle('mobile', f ? f === 'mobile' : window.innerWidth <= 820); }
updateLayout(); window.addEventListener('resize', updateLayout);
const store = { get(k, d) { try { const v = localStorage.getItem('openevo.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('openevo.' + k, JSON.stringify(v)); } catch {} } };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const chapterOf = id => CHAPTERS.find(c => c.id === id);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ theme + scene
let dark = store.get('dark', window.matchMedia?.('(prefers-color-scheme: dark)').matches || false);
const S = createScene($('#view'));
function applyTheme() { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; S.setTheme(dark); $('[data-tool="theme"]').classList.toggle('on', dark); }
applyTheme();
const root = new THREE.Group(); root.name = 'OpenEvo'; S.scene.add(root);
{ const k = S.lights.key, sc = k.shadow.camera; k.target.position.set(90, 0, -40); k.position.set(350, 560, 160); sc.left = -560; sc.right = 560; sc.top = 560; sc.bottom = -560; sc.far = 1600; sc.updateProjectionMatrix(); k.shadow.mapSize.set(4096, 4096); }
const ldFill = $('#ldFill'), ldText = $('#ldText');
const { parts, printFrame, prims } = await buildAssembly(root, p => { ldFill.style.width = (p * 70).toFixed(0) + '%'; });
ldText.textContent = 'Routing the wires…';
await new Promise(r => setTimeout(r, 20));
const wires = buildWires(parts, root, { prims, printFrame });
const lab = buildLabware(parts); for (const id in lab) { root.add(lab[id].obj); parts[id] = lab[id]; }
const UP = V(0, 1, 0);
const catmull = pts => new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);

// ------------------------------------------------------------------ parts this page adds
function reg(id, obj, meta) {
  obj.userData.partId = id; obj.traverse(o => { o.userData.partId = id; if (o.isMesh) o.castShadow = true; });
  root.add(obj); obj.updateMatrixWorld(true);
  parts[id] = { id, obj, name: obj.name, frame: null, ...meta };
}
// new pumps: the same Bill of Materials part, as bought, assembled where the old one sits
for (let i = 0; i < 4; i++) {
  const src = parts['pump' + i].obj, o = B.pump();
  o.position.copy(src.position); o.quaternion.copy(src.quaternion); o.scale.copy(src.scale); o.updateMatrixWorld(true);
  B.optimizePart(o); o.name = `new pump motor M${i + 1}`;
  reg('newPump' + i, o, { name: `new pump motor M${i + 1}`, bom: 'DC Motor Peristaltic Pump', kind: 'electronic', frame: 'modG' });
}
reg('kitWire1', B.wireKitBox(['black', 'red', 'orange', 'yellow', 'green', 'blue'], '22AWG Silicone Wire Kit Box 1'), { bom: '22AWG Silicone Wire Kit Box 1', kind: 'material' });
reg('kitSolder', B.solderSpool(), { bom: 'Lead-Free Solder', kind: 'material' });
reg('kitPSU', B.powerSupply(), { bom: '12v 5A Power Supply', kind: 'material' });
reg('screwdriver', (() => {
  const g = new THREE.Group(); g.name = 'small flathead screwdriver';
  const handleMat = new THREE.MeshStandardMaterial({ color: '#d4402f', roughness: 0.45 });
  const sp = new THREE.Group(); g.add(sp); g.userData.spinner = sp;   // turns about the tool's axis (timing marks 'r|screwdriver|deg|s')
  sp.add(B.box(2.4, 5, 0.5, M.steel, 0, 2.5, 0));
  sp.add(B.cyl(1.3, 52, M.steel, 0, 5 + 26, 0, 'y', 12));
  sp.add(B.cyl(3.4, 7, M.steelDark, 0, 60, 0, 'y', 16));
  sp.add(B.cyl(6.6, 72, handleMat, 0, 99, 0, 'y', 8));
  sp.add(B.cyl(6.0, 4, handleMat, 0, 137, 0, 'y', 8, 4.6));
  return g;
})(), { kind: 'tool' });
// the soldering iron and the black marker (Hardware Mounting 29-30): tip at the origin, axis +y; and the person's hands
reg('iron', (() => {
  const g = new THREE.Group(); g.name = 'soldering iron';
  const body = new THREE.MeshStandardMaterial({ color: '#2f3a4a', roughness: 0.5 }), grip = new THREE.MeshStandardMaterial({ color: '#1d2229', roughness: 0.85 });
  g.add(B.cyl(0.35, 4, M.copper, 0, 2, 0, 'y', 10, 1.1)); g.add(B.cyl(1.1, 14, M.steel, 0, 11, 0, 'y', 12, 1.5));
  g.add(B.cyl(2.6, 46, M.steel, 0, 41, 0, 'y', 16));
  g.add(B.cyl(5.2, 9, body, 0, 68, 0, 'y', 20, 4.6)); g.add(B.cyl(5.6, 42, grip, 0, 93, 0, 'y', 20));
  g.add(B.cyl(5.2, 46, body, 0, 137, 0, 'y', 20, 4.4)); g.add(B.cyl(2.2, 30, grip, 0, 175, 0, 'y', 10));
  return g;
})(), { kind: 'tool' });
reg('marker', (() => {
  const g = new THREE.Group(); g.name = 'black marker';
  const blk = new THREE.MeshStandardMaterial({ color: '#16181b', roughness: 0.5 }), wht = new THREE.MeshStandardMaterial({ color: '#e8eaee', roughness: 0.6 });
  g.add(B.cyl(0.9, 5, blk, 0, 2.5, 0, 'y', 10, 1.6)); g.add(B.cyl(3.4, 8, blk, 0, 9, 0, 'y', 16, 2.2));
  g.add(B.cyl(5.4, 92, wht, 0, 59, 0, 'y', 20)); g.add(B.cyl(5.6, 22, blk, 0, 105, 0, 'y', 20)); g.add(B.cyl(5.6, 3, blk, 0, 13, 0, 'y', 20));
  return g;
})(), { kind: 'tool' });
for (const sd of ['R', 'L']) reg('hand' + sd, buildHand(sd), { kind: 'hand', name: sd === 'R' ? 'right hand' : 'left hand' });
{ const g = new THREE.Group(); g.name = 'timing marks'; reg('tmark', g, { kind: 'virtual' }); }

// 60mm tube segments, as labware.js builds them from the Function Testing step 1 photo: straight up off the nozzle
const TUBE_R = 3.175, NOZ = {}, SEG = {}, TOP = {};
for (let i = 0; i < 4; i++) for (const side of ['in', 'out']) {
  const id = `pumpTube${i}${side}`, ud = parts[id].obj.userData; NOZ[id] = ud.nozzle.clone();
  SEG[i + side] = { e: ud.top.clone(), a: ud.top.clone().addScaledVector(UP, 14) };   // a: where a tube pushed onto the adapter's luer end starts
  TOP[i + side] = SEG[i + side].a;
}
// calibration set-up for each pump (Function Testing 4: two 38cm tubes, luer locks, a 2" 14 Gauge needle, a beaker of water,
// a 15mL conical tube), routed as labware.js routes the 3D Assembly Manual's set-up for M1. While priming (Function Testing 5)
// the needle is held over the beaker; it then moves over the conical tube and down into it.
function tubeGeo(curve) { return new THREE.TubeGeometry(curve, 150, TUBE_R, 10, false); }
function tubeMesh(points, name) {
  const curve = catmull(points), m = new THREE.Mesh(tubeGeo(curve), M.tubing); m.renderOrder = 4;
  const g = new THREE.Group(); g.name = name; g.add(m); g.userData.curve = curve; return g;
}
const placeAlong = (obj, p, dir) => { obj.position.copy(p); obj.quaternion.setFromUnitVectors(UP, dir.clone().normalize()); obj.updateMatrixWorld(true); return obj; };
const alongM = (p, dir) => new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()), V(1, 1, 1));
const rigLiquid = {}, RIG = {};
const rigIds = p => ({ beaker: `rig${p}Beaker`, tin: `rig${p}In`, tout: `rig${p}Out`, lf0: `rig${p}LF0`, lf1: `rig${p}LF1`, lm: `rig${p}LM`, needle: `rig${p}Needle`, conical: `rig${p}Conical` });
for (let p = 0; p < 4; p++) {
  const ids = rigIds(p), R0 = calRig(p, TOP);            // M1/M2 on the left of the robot (as in the manual's set-up), M3/M4 on the right
  const bk = placeAlong(B.beaker(34, 92, 'beaker of water'), R0.beakerP, UP); { const w = B.liquid(32.2, 55, M.media.clone()); w.position.y += 1.4; bk.add(w); }
  reg(ids.beaker, bk, { name: 'beaker of water', kind: 'labware' });
  const cn = placeAlong(B.conical(15), R0.conP, UP);
  cn.traverse(m => { if (m.isMesh && m.material === M.capBlue) m.visible = false; });          // cap off: the needle goes into the tube
  { const geo = new THREE.CylinderGeometry(7.3, 7.3, 58, 32); geo.translate(0, 29, 0); const w = new THREE.Mesh(geo, M.media.clone()); w.position.y = 21; w.renderOrder = 2; w.visible = false; cn.add(w); rigLiquid[p] = w; }
  reg(ids.conical, cn, { name: '15mL conical tube', kind: 'labware' });
  { const a = SEG[p + 'in'].a, g = tubeMesh(R0.inPts, 'Silicone Tubing (38cm, no needle)');
    reg(ids.tin, g, { name: g.name, bom: 'Silicone Tubing 1/8" ID x 1/4" OD', kind: 'labware' });
    reg(ids.lf0, placeAlong(B.luerFemale(), a.clone().addScaledVector(UP, -8), UP), { name: 'Barb-To-Female Luer Lock connector', kind: 'hardware', frame: ids.tin }); }
  { const a = SEG[p + 'out'].a, g = tubeMesh(R0.out.final, 'Silicone Tubing (38cm, with needle)');
    reg(ids.tout, g, { name: g.name, bom: 'Silicone Tubing 1/8" ID x 1/4" OD', kind: 'labware' });
    reg(ids.lf1, placeAlong(B.luerFemale(), a.clone().addScaledVector(UP, -8), UP), { name: 'Barb-To-Female Luer Lock connector', kind: 'hardware', frame: ids.tout });
    // Barb-to-Male Luer Lock in the tube end, the needle's hub on its luer end (placed for the final shape; prime/hover poses below)
    const ends = {}, curves = {};
    for (const [k, pts] of Object.entries(R0.out)) {
      const c = catmull(pts), e = c.getPointAt(1), d = c.getTangentAt(1).normalize();
      curves[k] = pts.map(q => q.clone());
      ends[k] = { lm: alongM(e.clone().addScaledVector(d, 9), d.clone().negate()), needle: alongM(e.clone().addScaledVector(d, 9 + 62.4), d.clone().negate()) };
    }
    const lm = B.luerMale(); lm.matrix.copy(ends.final.lm); lm.matrix.decompose(lm.position, lm.quaternion, lm.scale); reg(ids.lm, lm, { name: 'Barb-to-Male Luer Lock connector', kind: 'hardware', frame: ids.tout });
    const n = B.needle(50.8, '2" 14 Gauge Dispensing Needle'); n.matrix.copy(ends.final.needle); n.matrix.decompose(n.position, n.quaternion, n.scale); reg(ids.needle, n, { name: n.name, kind: 'hardware', frame: ids.tout });
    RIG[p] = { curves, ends, shape: 'final', amt: -1 };
    g.children[0].geometry.dispose(); g.children[0].geometry = tubeGeo(catmull(curves.prime)); g.userData.curve = catmull(curves.prime); RIG[p].key = 'prime';
  }
}
// the needle tube's shape follows the needle: over the beaker (prime) -> over the conical tube (hover) -> into it (final)
function updateRig() {
  const M_ = tl.marks || {}, e = u => u * u * (3 - 2 * u), ramp = (a, d) => a == null ? 0 : clamp((t - a) / d, 0, 1);
  const p = (tl.steps.find(s => s.id === 'calib')?.fx || {}).pump; if (p == null) return false;
  const R = RIG[p], a1 = e(ramp(M_.toHover, 1.4)), a2 = e(ramp(M_.toFinal, 1.0));
  const [A, Bc, u] = a2 > 0 ? [R.curves.hover, R.curves.final, a2] : [R.curves.prime, R.curves.hover, a1];
  const key = (a2 > 0 ? 'h' : 'p') + Math.round(u * 40);
  if (key === R.key) return false; R.key = key;
  const pts = A.map((q, i) => q.clone().lerp(Bc[i], u)), g = parts[rigIds(p).tout].obj, c = catmull(pts);
  g.children[0].geometry.dispose(); g.children[0].geometry = tubeGeo(c); g.userData.curve = c;
  return true;
}
// pump wires: wires.js wires each motor across its own pair (+ outer hole, marked wire inner hole), as the step 69 photo shows,
// and spreads the four braids' arches apart. On this page they are the same wires for the old and the new pumps.
const PW = wires.filter(g => /^pump\d[PN]$/.test(g.userData.spec.id));
const others = wires.filter(g => !/^pump\d[PN]$/.test(g.userData.spec.id));
for (const g of PW) { const sp = g.userData.spec; g.userData.spec = { ...sp, grow: [], markAt: undefined, twistAt: undefined, term: ['M1a', 'M1b', 'M2b', 'M2a', 'M3a', 'M3b', 'M4b', 'M4a'][+sp.id[4] * 2 + (sp.id.endsWith('N') ? 1 : 0)] }; }
PW.sort((a, b) => a.userData.spec.id.localeCompare(b.userData.spec.id));
const props = buildWireProps(PW.map(g => ({ ...g.userData.spec, id: 'new_' + g.userData.spec.id }))); for (const id in props) { root.add(props[id].obj); parts[id] = props[id]; }
const allWires = [...others, ...PW];
// the black mark sits on the coil while a wire is coiled at its free end
for (const g of PW) g.userData.band = g.children.find(c => c.isMesh && c.geometry?.parameters?.radiusTop === 0.95 && c.geometry.parameters.height === 6);

// ------------------------------------------------------------------ the machine as it is: made states and braided, marked wires
for (const id in START_STAGES) parts[id]?.obj.traverse(o => { const st = o.userData.stage; if (st && st in START_STAGES[id]) o.visible = START_STAGES[id][st]; });
for (const g of allWires) { const sp = g.userData.spec; if (sp.twistAt || /^pump\d[PN]$/.test(sp.id)) g.userData.setTwist(true); if (sp.markAt || sp.mark) g.userData.setMark(true); }
{ const mm = parts.media.obj.material; mm.color.set('#f1df9a'); mm.opacity = 0.42; mm.roughness = 0.08; }
const START = {};
for (const id of START_KEEP) if (parts[id]) START[id] = { spec: START_POSES[id] ? { frame: START_POSES[id].frame, M: new THREE.Matrix4().fromArray(START_POSES[id].M) } : 'final', show: true };

// screw heads of the Motor Shield terminals (screw terminal blocks along its short edges: the screw sits 1mm inboard of the wire entry)
const SCREW = {};
{ const sh = parts.shield.obj; sh.updateMatrixWorld(true);
  for (const n of ['M1a', 'M1b', 'GND12', 'M2a', 'M2b', 'M3a', 'M3b', 'GND34', 'M4a', 'M4b']) { const v = sh.userData.pins[n].clone(); v.x += /^(M1|M2|GND12)/.test(n) ? 1 : -1; SCREW[n] = sh.localToWorld(v).toArray(); } }
// the screwdriver leans 18 degrees away from the wire that leaves the terminal beside the screw, and toward its own pump's end
// of the terminal block (away from the neighbouring pump's wires)
const SCREW_TILT = {};
{ const sh = parts.shield.obj, q = sh.getWorldQuaternion(new THREE.Quaternion());
  for (const n in SCREW) {
    const d = (sh.userData.leads?.[n] || UP).clone().applyQuaternion(q); d.y = 0; d.normalize();
    const out = V(0, 0, /^(M1|M4)/.test(n) ? -1 : 1).applyQuaternion(q);
    const lean = d.negate().addScaledVector(out, 0.8).normalize();
    SCREW_TILT[n] = new THREE.Quaternion().setFromUnitVectors(UP, UP.clone().addScaledVector(lean, Math.tan(18 * Math.PI / 180)).normalize());
  } }
const screwPose = (n, up, yaw) => { const L = SCREW_TILT[n], dir = UP.clone().applyQuaternion(L), p = V(...SCREW[n]).addScaledVector(dir, up ? 72 : 0.2);
  return { frame: null, M: new THREE.Matrix4().compose(p, L.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw * Math.PI / 180)), V(1, 1, 1)) }; };
const TUBE_DRIFT = { pumpTube1out: -6 };   // worked off its nozzle slightly sideways, clear of the wires in front of it
const finalOf = id => { const o = parts[id].obj; return new THREE.Matrix4().compose(o.position, o.quaternion, o.scale); };
const ctx = {
  screw: SCREW, screwPose, rigIds,
  rigPose: (p, which, part) => ({ on: rigIds(p).tout, M: RIG[p].ends[which][part].clone() }),
  onPump: (id, frame, off) => ({ on: frame, M: new THREE.Matrix4().makeTranslation(...off).multiply(finalOf(id)) }),
  // a tube segment slid dz along its nozzle while tipped back by deg (pivot at the nozzle tip), lifted dy
  tilt: (id, frame, dz, deg, dy) => { const q = NOZ[id], dx = (TUBE_DRIFT[id] || 0) * Math.min(1, dz / 3); return { on: frame, M: new THREE.Matrix4().makeTranslation(q.x + dx, q.y + dy, q.z + dz).multiply(new THREE.Matrix4().makeRotationX(deg * Math.PI / 180)).multiply(new THREE.Matrix4().makeTranslation(-q.x, -q.y, -q.z)).multiply(finalOf(id)) }; },
};

// ------------------------------------------------------------------ hands: where the person stands, grasps, live tracks
// Where the person stands in each step (floor position, the point they face); shoulders 430mm above the table. Most of the work is
// done from behind the robot, where the bench space used here is (tube segments, old and new pumps, wires, tools).
const PEOPLE = {
  back: { at: [0, -560], look: [0, -100] },
  backL: { at: [-260, -560], look: [60, -240] },
  right: { at: [430, -130], look: [0, -130] },
  bench: { at: [180, -660], look: [180, -340] },
  front: { at: [20, 600], look: [20, 0] },
  frontR: { at: [430, 450], look: [30, 80] },
};
// bench places behind the robot
const BENCH = {
  slot: k => V(-100 + k * 18, 0, -340),          // 60mm tube segments, lying
  old: j => [-112 + j * 32, -425],               // old pumps, set aside
  neu: i => [92 + i * 60, -360],                 // new pumps
  props: [-232, -420],                           // the eight prepared wires, in a row
};
function person(who) { const P = PEOPLE[who] || PEOPLE.back, f = V(P.look[0] - P.at[0], 0, P.look[1] - P.at[1]).normalize(); return { f, right: V(-f.z, 0, f.x), at: V(P.at[0], 0, P.at[1]), look: V(P.look[0], 60, P.look[1]) }; }
const shoulder = (who, side) => { const P = person(who); return P.at.clone().addScaledVector(P.right, side === 'R' ? 175 : -175).setY(430); };
// the elbow the forearm points to: a little in front of the person, out to the side, 230mm above the table
const elbow = (who, side) => { const P = person(who); return P.at.clone().addScaledVector(P.f, 150).addScaledVector(P.right, side === 'R' ? 210 : -210).setY(230); };
// a palm-down hand's thumb points toward the person's middle: the right hand's to their left, the left hand's to their right
const thumbIn = (who, side) => person(who).right.multiplyScalar(side === 'R' ? -1 : 1);
const ortho = (v, a) => v.clone().addScaledVector(a, -v.dot(a)).normalize();
const flat = v => v.clone().setY(0).normalize();
function align(a, y, A, F) {   // rotation taking hand-local unit a (y perpendicular to it) to world A (F perpendicular)
  const c = V(0, 0, 0).crossVectors(a, y), C = V(0, 0, 0).crossVectors(A, F);
  return new THREE.Matrix4().makeBasis(A, F, C).multiply(new THREE.Matrix4().makeBasis(a, y, c).transpose());
}
const T4 = v => new THREE.Matrix4().makeTranslation(v.x, v.y, v.z);
const infoCache = new WeakMap();
const pinfo = (side, name) => { const P = poseOf(name, side); let i = infoCache.get(P); if (!i) infoCache.set(P, i = poseInfo(side, P)); return i; };
// a pinch: the object at p between the thumb and index fingertips. The pads face each other across the palm, so pad (thumb pad to
// index pad) is about the way the palm faces; the fingers point along fingers.
function pinchM(side, pose, p, pad, fingers) {
  const info = pinfo(side, pose), a = info.index.clone().sub(info.thumb).normalize(), y = ortho(V(0, 1, 0), a);
  const A = pad.clone().normalize(), F = ortho(fingers, A);
  return T4(p).multiply(align(a, y, A, F)).multiply(T4(info.pinch.clone().negate()));
}
// the index fingertip at p, pushing along dir; the thumb toward thumb
function pressM(side, p, dir, thumb) {
  const info = pinfo(side, 'press'), a = info.indexDir.clone(), y = ortho(V(side === 'R' ? 1 : -1, 0, 0), a);
  const A = dir.clone().normalize();
  return T4(p).multiply(align(a, y, A, ortho(thumb, A))).multiply(T4(info.indexEnd.clone().negate()));
}
// a pen grip (soldering iron, marker), in the tool's frame (tip at the origin, axis +y): the pen through the pinch, its tip forward of
// the fingertips and its other end over the web of the thumb, gripped gripY up from the tip, the palm toward the tool's -z
function penM(side, gripY) {
  const info = pinfo(side, 'pinchBig'), a = info.index.clone().sub(info.thumb).normalize();
  const P = ortho(V(0, 0.75, 0.55), a), y = ortho(V(0, 0, 1), P);
  return T4(V(0, gripY, 0)).multiply(align(P, y, V(0, -1, 0), V(0, 0, -1))).multiply(T4(info.pinch.clone().negate()));
}
const onPart = (id, M) => ({ on: id, M });
const at = M => ({ frame: null, M });
const wireById = id => allWires.find(g => g.userData.spec.id === id);
// a wire's straight (unbraided) route, in its pump's assembled frame (built once)
const STRAIGHT = {};
for (const g of PW) { const ud = g.userData, tw = ud.tw; ud.setTwist(false); STRAIGHT[ud.spec.id] = ud.curve; ud.setTwist(tw); }
const straightCurve = id => STRAIGHT[id];
// the end of a wire's coil when f of it is laid along its route (as wires.js coils the rest), and the point back mm before it
function coilEnd(id, f, back = 0) {
  const w = wireById(id).userData.spec, c = straightCurve(id), len = c.getLength();
  const tip = c.getPointAt(f), tan = c.getTangentAt(f).normalize();
  const n1 = V(0, 0, 0).crossVectors(tan, Math.abs(tan.y) < 0.9 ? UP : V(1, 0, 0)).normalize(), n2 = V(0, 0, 0).crossVectors(tan, n1);
  const R = 4.2 + (w.phase ? 1.7 : 0), pitch = 1.9, turns = (1 - f) * len / (2 * Math.PI * R);
  const pt = th => tip.clone().addScaledVector(tan, pitch * th / (Math.PI * 2)).addScaledVector(n1, R * Math.cos(th) - R).addScaledVector(n2, R * Math.sin(th));
  const th1 = turns * Math.PI * 2;
  return { p: pt(Math.max(0, th1 - back / R)), end: pt(th1), tan, centre: tip.clone().addScaledVector(n1, -R).addScaledVector(tan, pitch * turns * 0.5) };
}
// the direction a wire runs at fraction u, from its unbraided route over about 20mm (smooth: not the twist or the coil's helix)
const wireDir = (id, u) => { const c = straightCurve(id), L = c.getLength(), du = 10 / L; return c.getPointAt(Math.min(1, u + du)).sub(c.getPointAt(Math.max(0, u - du))).normalize(); };
// a pinch on a wire at point p running along dir: from above, the pads either side of it, the palm facing away from the person
function wirePinch(side, p, dir, who, lean = 0.35) {
  const f = person(who).f; let A = V(0, 0, 0).crossVectors(dir, UP); if (A.lengthSq() < 1e-4) A = f.clone(); A.normalize(); if (A.dot(f) < 0) A.negate();
  return pinchM(side, 'pinch', p, A, V(0, -1, 0).addScaledVector(f, -lean));
}
const tracks = [];
ctx.hand = {
  who: person, BENCH,
  // the offset a hand comes in from, and goes out along: toward the person (world)
  from: (spec, who, side) => { const p = V(0, 0, 0).setFromMatrixPosition(spec.M); return shoulder(who, side).sub(p).normalize().multiplyScalar(170).toArray(); },
  away: (who, side) => shoulder(who, side).sub(person(who).look).normalize().multiplyScalar(190).toArray(),
  track: (side, kind, args) => { tracks.push({ side, kind, args }); return tracks.length - 1; },
  // a 60mm segment pinched near its top from above and behind: thumb behind it, index in front, fingers down
  tube: (side, id, who) => { const c = parts[id].obj.userData.curve, p = c.getPointAt(0.8);
    return onPart(id, pinchM(side, 'pinchTube', p, flat(person(who).f), V(0, -1, 0).addScaledVector(person(who).f, -0.3))); },
  // a pump by its motor can, from above and behind (rail: neighbours either side, so thumb behind and index in front);
  // or, on the bench, held round its base from the person's side so its terminals stay clear
  pump: (side, id, who, style = 'rail') => { const o = parts[id].obj, f = flat(person(who).f);
    if (style === 'rail') { const p = V(0, 40, 0).applyMatrix4(o.matrixWorld); return onPart(id, pinchM(side, 'pinchPump', p, f, V(0, -1, 0).addScaledVector(f, -0.3))); }
    const p = V(0, 28, 0).applyMatrix4(o.matrixWorld), r = person(who).right, A = side === 'R' ? r.clone().negate() : r.clone();
    return onPart(id, pinchM(side, 'pinchCan', p, A, f.clone().add(V(0, -0.25, 0)))); },
  // the index fingertip 12mm above a pump's motor can, pointing down at it
  point: (side, id, who) => { const o = parts[id].obj, top = V(0, 49, 0).applyMatrix4(o.matrixWorld), p = top.clone().add(V(0, 12, 0));
    return at(pressM(side, p, flat(person(who).f).multiplyScalar(0.45).add(V(0, -1, 0)), thumbIn(who, side))); },
  // the barrel plug from above: thumb on top, index under it, fingers along it toward the jack
  plug: (side, who) => { const p = V(60.2, 25.5, -258), F = flat(p.clone().sub(shoulder(who, side))).add(V(0, -0.3, 0));
    return onPart('psuCable', pinchM(side, 'pinchBig', p, V(0, -1, 0), F)); },
  // the index fingertip on a switch or button; depth: pushed in (+) or held above it (-)
  press: (side, id, who, depth = 0) => { const o = parts[id].obj, ax = V(0, 0, 1).transformDirection(o.matrixWorld), cap = V(0, 0, id === 'rocker' ? 5.6 : 4.1).applyMatrix4(o.matrixWorld);
    return at(pressM(side, cap.addScaledVector(ax, -depth), ax.clone().negate().addScaledVector(V(0, -1, 0), 0.6), thumbIn(who, side))); },
  // the thermistor needle cable's header, in its plugged-in place (a 'probe' track carries the hand with it)
  header: (side, who) => { const c = V(0, 0, 0); for (const n of ['S', '+', '-']) c.add(parts.needleHdr.obj.localToWorld(parts.needleHdr.obj.userData.pins[n].clone())); c.multiplyScalar(1 / 3); c.y -= 6;
    return at(pinchM(side, 'pinchBig', c, flat(person(who).f), V(0, -1, 0).addScaledVector(person(who).f, -0.3))); },
  // the screwdriver's handle between the thumb and the index fingertip, the fingers down along it, the palm facing away from the
  // person (tool frame: tip at the origin, axis +y)
  screwdriver: (side, who) => onPart('screwdriver', pinchM(side, 'pinchTool', V(0, 100, 0), flat(person(who).f), V(0, -1, 0).addScaledVector(person(who).f, -0.35))),
  pen: (side, tool) => onPart(tool, penM(side, tool === 'iron' ? 92 : 60)),
  // a tool (tip at the origin, axis +y) with its tip at p on a part, its axis along ax, its -z toward down
  toolAt: (frame, p, ax, down = V(0, -1, 0)) => { const Y = ax.clone().normalize(), Z = ortho(down, Y).negate(), X = V(0, 0, 0).crossVectors(Y, Z); return { on: frame, M: new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(p) }; },
  // a tool lying on the bench at (x, z), its axis turned yaw degrees from -z, the side its holder's palm faces (down) underneath:
  // world matrices for the tool resting there and hovering 45mm above it, and for the hand holding it at the hover
  toolRest: (tool, x, z, yaw, palm, hold) => {
    palm = Array.isArray(palm) ? V(...palm) : palm.clone();
    const R = new THREE.Matrix4().makeRotationY(yaw * Math.PI / 180).multiply(align(V(0, 1, 0), palm.normalize(), V(0, 0, -1), V(0, -1, 0)));
    const rad = tool === 'screwdriver' ? 6.6 : tool === 'iron' ? 5.6 : 5.6;
    const rest = R.clone().setPosition(x, rad, z), hover = R.clone().setPosition(x, rad + 45, z);
    return { rest: at(rest), hover: at(hover), handHover: at(hover.clone().multiply(hold.M)), handAbove: at(T4(V(0, 60, 0)).multiply(hover.clone().multiply(hold.M))), handAboveRest: at(T4(V(0, 50, 0)).multiply(rest.clone().multiply(hold.M))) };
  },
  // a hand pinching wire id at mm along its route from the pump end (in its pump's frame)
  wire: (side, id, mm, who, frame, lean) => { const c = straightCurve(id), u = Math.min(0.99, mm / c.getLength());
    return onPart(frame, wirePinch(side, c.getPointAt(u), wireDir(id, u), who, lean)); },
  wireLen: id => straightCurve(id).getLength(),
  coilEnd,
  // a wire's coiled free end (f of it laid along its route), pinched 8mm back from the end of the coil
  coilGrip: (side, id, who, frame, f = 0.12) => { const c = coilEnd(id, f, 8); return onPart(frame, wirePinch(side, c.p, wireDir(id, f), who)); },
  // the needle's luer from the person's side: fingers toward it, the pads either side of it, thumb up
  lm: (side, p, who) => { const o = parts[rigIds(p).lm].obj, ax = V(0, 1, 0).transformDirection(o.matrixWorld), c = V(0, 7, 0).applyMatrix4(o.matrixWorld), F = ortho(flat(person(who).f), ax);
    let A = V(0, 0, 0).crossVectors(ax, F).normalize(); if (side === 'L') A.negate();
    return onPart(rigIds(p).lm, pinchM(side, 'pinchTube', c, A, F)); },
  // a 38cm calibration tube's female luer, as it is screwed onto the segment's adapter
  lf: (side, id, who) => { const o = parts[id].obj, c = V(0, 6, 0).applyMatrix4(o.matrixWorld);
    return onPart(id, pinchM(side, 'pinchTube', c, flat(person(who).f), V(0, -1, 0).addScaledVector(person(who).f, -0.3))); },
  pinchAt: (side, frame, p, pad, fingers, pose = 'pinch') => onPart(frame, pinchM(side, pose, p, pad, fingers)),
};
Object.assign(ctx.hand, {
  // the thermistor cable's header laid back over the motherboard
  headerRest: (side, who) => at(headerAt(1).multiply(HDR0.clone().invert()).multiply(ctx.hand.header(side, who).M)),
  // the iron's tip on one of a pump's terminal tabs, coming in over the far side of the pump (away from the hand holding it)
  ironAt: (frame, pin, who) => { const o = parts[frame].obj, p = o.localToWorld(o.userData.pins[pin].clone()).add(V(0, -1.2, 0)), f = flat(person(who).f);
    const ax = f.clone().multiplyScalar(-0.62).addScaledVector(person(who).right, 0.35).add(V(0, 0.7, 0)).normalize(); return ctx.hand.toolAt(frame, p.addScaledVector(ax, 1.0), ax); },
  // the marker's tip on the negative wire's tinned end (where the black mark goes, 12mm from the end of its coil)
  markerAt: (frame, wid, who) => { const c = coilEnd(wid, 0.12, 12), p = c.p.clone(), f = flat(person(who).f);
    const ax = f.clone().multiplyScalar(-0.5).addScaledVector(person(who).right, 0.3).add(V(0, 0.82, 0)).normalize(); return ctx.hand.toolAt(frame, p.addScaledVector(ax, 1.6), ax); },
  // a new pump's wire pair pinched where its two coils begin, turned deg about the pair
  pairAt: (side, i, who, deg = 0) => {
    const a = straightCurve(`pump${i}P`), b = straightCurve(`pump${i}N`), fr = 'newPump' + i, u = 0.105;
    const p = a.getPointAt(u).add(b.getPointAt(u)).multiplyScalar(0.5), dir = wireDir(`pump${i}P`, u).add(wireDir(`pump${i}N`, u)).normalize();
    const M = wirePinch(side, p, dir, who, 0.2);
    if (deg) M.premultiply(T4(p.clone().negate())).premultiply(new THREE.Matrix4().makeRotationAxis(dir, deg * Math.PI / 180)).premultiply(T4(p));
    return onPart(fr, M);
  },
  // a neighbouring pump's braid pushed back out of the way (ASIDE): the left hand's fingertips at the top of its arch, before and after
  braidPush: (side, i, who) => {
    const g = wireById(`pump${i}P`), A = ASIDE.get(g); if (!A) return null;
    let k = 0; A.pts0.forEach((q, j) => { if (q.y > A.pts0[k].y) k = j; });
    const M0 = pressM(side, A.pts0[k].clone().add(V(0, 2, 0)), V(0, -0.4, -1), thumbIn(who, side)), M1 = pressM(side, A.pts1[k].clone().add(V(0, 2, 0)), V(0, -0.4, -1), thumbIn(who, side));
    return { before: at(M0), after: at(M1) };
  },
});
// a 60mm segment carried by hand between its nozzle and its place on the bench behind the robot (slot k): pinched from above and slid
// off the nozzle while tipped back (the hand rides the tube), then held in the fingertips (the tube rides the hand): carried over and
// pivoted flat between the fingertips as it is put down. Specs for the hand and the tube at each stage (the tube's assembled pose is
// the identity; the hands' too).
const gloveLow = (M, side, pose) => { let lo = Infinity; const h = parts['hand' + side].obj, info = pinfo(side, pose); for (const q of info.hull) lo = Math.min(lo, q.clone().applyMatrix4(M).y); return lo; };
ctx.hand.tubeCarry = (side, id, who, frame, k) => {
  const grasp = ctx.hand.tube(side, id, who), Mh = grasp.M, via = [ctx.tilt(id, frame, 4, -7, 0), ctx.tilt(id, frame, 8, -20, 0)], lift = ctx.tilt(id, frame, 8, -20, 60);
  const handLift = lift.M.clone().multiply(Mh), rel = Mh.clone().invert();
  const info = pinfo(side, 'pinchTube'), a = info.index.clone().sub(info.thumb).normalize(), pc = info.pinch;
  const piv = th => T4(pc).multiply(new THREE.Matrix4().makeRotationAxis(a, th)).multiply(T4(pc.clone().negate())).multiply(rel);
  const R0 = handLift.clone().setPosition(0, 0, 0), c = new THREE.Box3().setFromObject(parts[id].obj).getCenter(V(0, 0, 0));
  let best = null;   // pivot by whichever turn lays the tube flat with the least turning
  for (let th = -Math.PI; th <= Math.PI; th += Math.PI / 90) { const ax = V(0, 1, 0).transformDirection(R0.clone().multiply(piv(th))); const sc = Math.abs(ax.y) * 4 + Math.abs(th) * 0.05; if (!best || sc < best.sc) best = { th, sc }; }
  const flatM = piv(best.th), slot = BENCH.slot(k);
  const place = (rot, relM, y) => { const p = c.clone().applyMatrix4(rot.clone().multiply(relM)); return rot.clone().setPosition(slot.x - p.x, y - p.y, slot.z - p.z); };
  const handAbove = place(R0, rel, 110);
  const handLow = place(R0, flatM, 4.2), lo = gloveLow(handLow, side, 'pinchTube');
  if (lo < 1.5) handLow.elements[13] += 1.5 - lo;                  // fingertips on the bench, not through it
  const bench = handLow.clone().multiply(flatM); bench.elements[13] -= Math.max(0, 1.5 - lo);   // the tube drops the last few mm when let go
  return { grasp, via, lift, handLift: at(handLift), rel: onPart('hand' + side, rel), flat: onPart('hand' + side, flatM), handAbove: at(handAbove), handLow: at(handLow), bench: at(bench) };
};
ctx.jogPlan = sel => jogPlan(sel);
// live tracks: 'wire' keeps a pinch on a wire's free end as it is pulled out of (or led into) a terminal; 'probe' keeps the hand on
// the thermistor cable's header while it is unplugged and laid back (or plugged in again)
function trackM(tr) {
  const { side, kind, args } = tr;
  if (kind === 'wire') {
    const g = wireById(args.wire), ud = g.userData, back = args.back ?? 22; g.updateMatrixWorld(true);
    const L = straightCurve(args.wire).getLength(), u = Math.max(0.02, ud.f - back / L);
    const p = straightCurve(args.wire).getPointAt(u).applyMatrix4(g.matrixWorld), dir = wireDir(args.wire, u).transformDirection(g.matrixWorld);
    return wirePinch(side, p, dir, args.who, args.lean);
  }
  if (kind === 'probe') return headerNow().multiply(HDR0.clone().invert()).multiply(tr.H0 || (tr.H0 = ctx.hand.header(side, args.who).M));
  return null;
}
// The thermistor needle cable runs up over pump M2 to the needle; when M2 (or its tubing) comes out it is lifted
// up out of the way. A neighbour's braid that arches over a pump being lifted is pushed back.
const I4 = new THREE.Matrix4(), HDR0 = parts.needleHdr.obj.matrixWorld.clone();
// laid clear of the braided pump wires and the tube segments, as index.html lays it
const PROBE_AVOID = [...PW.map(g => g.userData.curve)];
for (const id in NOZ) { const ud = parts[id].obj.userData; PROBE_AVOID.push({ curve: ud.curve, r: 3.175 }, { curve: new THREE.LineCurve3(ud.top, ud.top.clone().add(V(0, 26, 0))), r: 3.6 }); }
wires.retargetProbe(HDR0, I4, PROBE_AVOID);           // as index.html lays it when the needle is in the cap
const HDR_REST = (() => {                           // cable end unplugged and laid back over the motherboard, plugs facing back
  const c = V(0, 0, 0); for (const n of ['S', '+', '-']) c.add(parts.needleHdr.obj.localToWorld(parts.needleHdr.obj.userData.pins[n].clone())); c.multiplyScalar(1 / 3);
  return new THREE.Matrix4().makeTranslation(-22, 96, -135).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)).multiply(HDR0);
})();
let probeAmt = 0;
const _pa = V(0, 0, 0), _pb = V(0, 0, 0), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _s1 = V(1, 1, 1), _s2 = V(1, 1, 1);
const headerAt = a => { HDR0.decompose(_pa, _qa, _s1); HDR_REST.decompose(_pb, _qb, _s2); return new THREE.Matrix4().compose(_pa.lerp(_pb, a), _qa.slerp(_qb, a), _s1); };
const headerNow = () => headerAt(probeAmt);
function layProbe(a) { wires.retargetProbe(headerAt(a), I4, PROBE_AVOID); }
const BASE = new Map(); for (const g of allWires) BASE.set(g, g.userData.curve);
const ASIDE = new Map();   // wire -> { kind, pts0, pts1, amt }
const PUMPXZ = i => { const o = parts['pump' + i].obj; return [o.position.x, o.position.z]; };
function computeAside(sel) {
  for (const [g, A] of ASIDE) if (A.amt) g.userData.rebuild(BASE.get(g));
  ASIDE.clear();
  const cols = sel.map(PUMPXZ), tubeCols = sel.flatMap(i => ['in', 'out'].map(s => { const q = NOZ[`pumpTube${i}${s}`]; return [q.x, q.z + 6]; }));
  const near = (p, cs, R) => cs.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < R);
  const out = { probe: false, braids: [] };
  for (const g of allWires) {
    const sp = g.userData.spec, pts = BASE.get(g).getPoints(260);
    if (sp.route === 'probe') { if (pts.some(p => p.y > 40 && (near(p, cols, 16) || near(p, tubeCols, 13)))) out.probe = true; }
    else if (/^pump\d[PN]$/.test(sp.id) && !sel.includes(+sp.id[4])) {
      // shift needed to clear every lifted pump's column (pushing toward -z), spread smoothly along the wire
      const need = pts.map(p => { if (p.y < 45) return 0; let s = 0; for (const [x, z] of cols) { const dx = p.x - x, R = 16.5; if (Math.abs(dx) < R) { const zz = z - Math.sqrt(R * R - dx * dx); if (p.z > zz && p.z < z + Math.sqrt(R * R - dx * dx)) s = Math.min(s, zz - p.z); } } return s; });
      if (!need.some(s => s < 0)) continue;
      const K = 18, sh = need.map((_, i) => { let m = 0; for (let j = Math.max(0, i - K); j <= Math.min(need.length - 1, i + K); j++) m = Math.min(m, need[j] * (0.5 + 0.5 * Math.cos(Math.PI * (i - j) / K))); return m; });
      const j = +sp.id[4]; if (!out.braids.includes(j)) out.braids.push(j);
      ASIDE.set(g, { kind: 'braid', pts0: pts, pts1: pts.map((p, i) => p.clone().setZ(p.z + sh[i])), amt: 0 });
    }
  }
  return out;
}
function updateAside() {
  let changed = false;
  const M_ = tl.marks || {}, ramp = (a, d = 1.2) => a == null ? 0 : clamp((t - a) / d, 0, 1);
  let aP = ramp(M_.probeUp, 1.6) * (1 - ramp(M_.probeDown, 1.6)); aP = Math.round(aP * aP * (3 - 2 * aP) * 24) / 24;
  if (aP !== probeAmt) { probeAmt = aP; layProbe(aP); changed = true; }
  const aB = ramp(M_.pushOn, 1.0) * (1 - ramp(M_.pushOff, 1.0));
  for (const [g, A] of ASIDE) {
    let a = aB; a = Math.round(a * a * (3 - 2 * a) * 16) / 16;
    if (a === A.amt) continue; A.amt = a; changed = true;
    g.userData.rebuild(a === 0 ? BASE.get(g) : catmull(A.pts0.map((p, i) => p.clone().lerp(A.pts1[i], a))));
  }
  return changed;
}

// ------------------------------------------------------------------ timeline for the chosen pumps
const SEL_KEY = { all: [0, 1, 2, 3], 1: [0], 2: [1], 3: [2], 4: [3] };
const validSel = k => Object.prototype.hasOwnProperty.call(SEL_KEY, k);
let selKey = validSel(QS.get('pump')) ? QS.get('pump') : store.get('pumpSel', 'all'); if (!validSel(selKey)) selKey = 'all';
let tl = null, t = 0;
function compile() {
  const sel = SEL_KEY[selKey];
  for (const g of PW) { g.userData.setTwist(true); g.userData.setMark(true); }
  ctx.aside = computeAside(sel);
  for (const id in parts) { const o = parts[id].obj; o.updateMatrix(); o.updateMatrixWorld(true); }
  tracks.length = 0;
  const T = compileTimeline({ steps: makeSteps(sel, ctx), parts, wires: allWires, views: VIEWS, frames: FRAMES, kit: START });
  // every wire is in place from the start; timing marks move wire ends in and out of terminals
  const byId = Object.fromEntries(T.wires.map(x => [x.spec.id, x]));
  for (const x of T.wires) { x.segs = [{ t0: 0, t1: 0.001, f0: 1, f1: 1 }]; x.f = 1; }
  for (const s of T.steps) s.fxT = {};
  T.marks = {}; T.markAt = {}; T.braidAt = {}; T.handPose = { R: [], L: [] }; T.spins = []; T.tracks = tracks.map(x => ({ ...x, t0: null, t1: null }));
  for (const e of T.parts.tmark.stages.slice().sort((a, b) => a.t - b.t)) {
    const [k, a, f, dur] = e.name.split('|');
    if (k === 'w') { const x = byId[a]; x.segs.push({ t0: e.t, t1: e.t + +dur, f0: x.f, f1: +f }); x.f = +f; }
    else if (k === 't') { const s = T.steps[T.stepAt(e.t)]; s.fxT[a] = e.t - s.t0; T.marks[a] = e.t; }
    else if (k === 'hp') T.handPose[a].push({ t: e.t, pose: f, dur: +dur });
    else if (k === 'ht') { const tr = T.tracks[+a]; if (f === '0') tr.t0 = e.t; else tr.t1 = e.t; }
    else if (k === 'r') T.spins.push({ part: a, t0: e.t, ang: +f, dur: +dur });
    else if (k === 'mk') T.markAt[+a] = e.t;
    else if (k === 'bo') T.braidAt[+a] = e.t;
  }
  T.parts.tmark.stages = [];
  // a replaced pump's wire pair is the old pump's until that pump is set aside, then the new pump's (unbraided until step 30)
  for (const x of T.wires) {
    const m = x.spec.id.match(/^pump(\d)[PN]$/); if (!m || !sel.includes(+m[1])) continue;
    const i = +m[1], sw = T.marks.switch, br = T.marks.braidOn;
    Object.defineProperty(x, 'follow', { get: () => t < sw ? 'pump' + i : 'newPump' + i, configurable: true });
    const bo = T.braidAt[i] ?? br, mk = T.markAt[i] ?? bo;
    x.braided = () => t < sw || t >= bo; x.marked = () => t < sw || t >= mk;
  }
  return T;
}

// ------------------------------------------------------------------ highlight
const ACCENT = new THREE.Color('#19c6b3'); const hiCache = new Map(); const plaClones = [];
function setGlow(id, g) {
  const o = parts[id]?.obj; if (!o) return;
  o.traverse(m => {
    if (!m.isMesh || !m.material || !m.material.isMeshStandardMaterial) return;
    if (!m.userData.baseMat) m.userData.baseMat = m.material;
    if (g <= 0.01) { if (m.material !== m.userData.baseMat) m.material = m.userData.baseMat; return; }
    let hm = hiCache.get(m.userData.baseMat);
    if (!hm) { hm = m.userData.baseMat.clone(); hm.emissive = ACCENT.clone(); hiCache.set(m.userData.baseMat, hm); if (m.userData.baseMat === M.pla) plaClones.push(hm); }
    hm.emissiveIntensity = 0.12 + g * 0.5; m.material = hm;
  });
}
let glowing = new Set();

// ------------------------------------------------------------------ UI
let playing = false, speed = 1, stopAt = null, lastStep = -1, userCam = false, orbitAng = 0, camTween = null;
const tools = { labels: true, xray: false, wires: true, rotate: false, hands: true };
S.controls.addEventListener('start', () => { userCam = true; camTween = null; });
const stepCard = $('#stepCard'), stepList = $('#stepList'), track = $('#tlTrack'), fill = $('#tlFill'), timeline = $('#timeline'), tlHover = $('#tlHover');
const KIND_COL = { printed: '#334155', electronic: '#2563eb', hardware: '#94a3b8', consumable: '#d97706', labware: '#0d9488', material: '#d97706', tool: '#dc2626' };
const paras = text => esc(text).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
const partLabel = id => parts[id].manualName || parts[id].name;

function buildSelector() {
  $('#pumpSel').innerHTML = `<span>Pump to replace</span>` + [['all', 'All four'], ['1', 'M1'], ['2', 'M2'], ['3', 'M3'], ['4', 'M4']].map(([k, l]) => `<button data-k="${k}" class="${k === selKey ? 'on' : ''}">${l}</button>`).join('');
  $$('#pumpSel button').forEach(b => b.addEventListener('click', () => setSel(b.dataset.k)));
}
function setSel(k) {
  if (!validSel(k) || k === selKey) return;
  const id = tl.steps[tl.stepAt(t)].id;
  selKey = k; store.set('pumpSel', k);
  tl = compile(); buildSelector(); buildStepList(); buildTimeline();
  const kk = Math.max(0, tl.steps.findIndex(s => s.id === id));
  goStep(kk, false); lastStep = -1;
  try { const u = new URL(location.href); u.searchParams.set('pump', k); history.replaceState(null, '', u); } catch {}
}
function buildStepList() {
  let html = '', lastCh = null;
  tl.steps.forEach((s, i) => {
    if (s.ch !== lastCh) { const c = chapterOf(s.ch); html += `<li class="chap" style="--c:${c.color}">${esc(c.name)}</li>`; lastCh = s.ch; }
    html += `<li class="s" data-i="${i}"><span class="n">${i + 1}</span><span>${esc(s.title)}</span>${s.notIn ? '' : s.src ? '<span class="m">manual</span>' : ''}</li>`;
  });
  stepList.innerHTML = html;
  stepList.querySelectorAll('li.s').forEach(li => li.addEventListener('click', () => goStep(+li.dataset.i, true)));
}
function buildTimeline() { track.innerHTML = tl.steps.map(s => `<i style="flex:${s.dur} 1 0;--c:${chapterOf(s.ch).color}"></i>`).join(''); layoutFill(); }
function layoutFill() { const segs = [...track.children]; fill.innerHTML = segs.map((el, i) => `<i style="width:${el.offsetWidth}px;--c:${chapterOf(tl.steps[i].ch).color}"></i>`).join(''); }
window.addEventListener('resize', layoutFill);
function timeFromX(x) { const r = timeline.getBoundingClientRect(); return clamp((x - r.left) / r.width, 0, 1) * tl.total; }
let scrubbing = false;
timeline.addEventListener('pointerdown', e => { scrubbing = true; timeline.setPointerCapture(e.pointerId); setTime(timeFromX(e.clientX)); stopAt = null; userCam = false; });
timeline.addEventListener('pointermove', e => { const tt = timeFromX(e.clientX), s = tl.steps[tl.stepAt(tt)], r = timeline.getBoundingClientRect(); tlHover.textContent = s.title; tlHover.style.left = clamp(e.clientX - r.left, 80, r.width - 80) + 'px'; if (scrubbing) setTime(tt); });
timeline.addEventListener('pointerup', () => { scrubbing = false; });

function renderCard(k) {
  const s = tl.steps[k], c = chapterOf(s.ch);
  const seen = new Set(), chips = [];
  for (const id of s.adds || []) { const p = parts[id]; if (!p || p.kind === 'virtual' || p.kind === 'hand' || id.startsWith('prep:')) continue; const key = partLabel(id); if (seen.has(key)) continue; seen.add(key); chips.push(`<button class="pchip" data-part="${id}" style="--k:${KIND_COL[p.kind] || '#475569'}"><i></i>${esc(key)}</button>`); }
  const src = (s.src || []).map(q => `<div class="mq"><div class="mq-h"><svg viewBox="0 0 24 24"><path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v16H5.5A1.5 1.5 0 0 0 4 20.5zM4 20.5A1.5 1.5 0 0 0 5.5 22H20v-3"/></svg>Assembly Manual · ${esc(q.ref)}</div><div class="manual-text">${paras(q.text)}</div></div>`).join('');
  stepCard.innerHTML = `
    <div class="meta"><span class="chip" style="--c:${c.color}">${esc(c.name)}</span><span class="stepno">${k + 1} / ${tl.steps.length}</span></div>
    <h2>${esc(s.title)}</h2>
    ${s.notIn ? '<div class="notin">This step is not in the manual</div>' : ''}
    ${src}
    ${s.note ? `<div class="body">${paras(s.note)}</div>` : ''}
    ${chips.length ? `<div class="sub">Parts in this step</div><div class="pchips">${chips.join('')}</div>` : ''}
    <div class="nav2"><button data-nav="prev" ${k === 0 ? 'disabled' : ''}>← Previous</button><button data-nav="next" class="primary" ${k === tl.steps.length - 1 ? 'disabled' : ''}>Next step →</button></div>`;
  stepCard.querySelectorAll('.pchip').forEach(b => b.addEventListener('click', () => focusPart(b.dataset.part)));
  stepCard.querySelector('[data-nav="prev"]').addEventListener('click', prevStep);
  stepCard.querySelector('[data-nav="next"]').addEventListener('click', nextStep);
  stepList.querySelectorAll('li.s').forEach(li => { const i = +li.dataset.i; li.classList.toggle('cur', i === k); li.classList.toggle('done', i < k); });
  const box = stepCard.closest('.tab'); if (box.scrollTop > 40) box.scrollTo({ top: 0, behavior: 'smooth' });
  $('#tpChapter').textContent = c.name; $('#tpChapter').style.setProperty('--c', c.color); $('#tpTitle').textContent = s.title;
  try { history.replaceState(null, '', location.pathname + location.search + '#' + s.id); } catch {}
}
function setTime(x) { t = clamp(x, 0, tl.total); }
function goStep(k, play = true) {
  k = clamp(k, 0, tl.steps.length - 1); const s = tl.steps[k];
  setTime(s.t0 + 0.001); userCam = false; camTween = null;
  if (play) { playing = true; stopAt = s.t0 + s.dur - 0.05; } else { playing = false; stopAt = null; }
  syncPlay();
}
function nextStep() { goStep(tl.stepAt(t) + 1, true); }
function prevStep() { const k = tl.stepAt(t), s = tl.steps[k]; goStep(t - s.t0 > 1.2 && !playing ? k : k - 1, true); }
function togglePlay() { if (playing) playing = false; else { if (t >= tl.total - 0.05) setTime(0); playing = true; stopAt = null; userCam = false; } syncPlay(); }
function syncPlay() { document.body.classList.toggle('playing', playing); $('#btnPlay').setAttribute('aria-label', playing ? 'Pause' : 'Play'); }
$('#btnPlay').addEventListener('click', togglePlay); $('#btnNext').addEventListener('click', nextStep); $('#btnPrev').addEventListener('click', prevStep);
$$('.tp-speed button').forEach(b => b.addEventListener('click', () => { speed = +b.dataset.speed; $$('.tp-speed button').forEach(x => x.classList.toggle('on', x === b)); }));
$$('.tabs button').forEach(b => b.addEventListener('click', () => { $$('.tabs button').forEach(x => x.classList.toggle('active', x === b)); $$('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === b.dataset.tab)); if (document.body.classList.contains('sheet-min')) { document.body.classList.remove('sheet-min'); setTimeout(() => { S.resize(); layoutFill(); }, 320); } }));
$('.sheet-handle').addEventListener('click', () => { document.body.classList.toggle('sheet-min'); setTimeout(() => { S.resize(); layoutFill(); }, 320); });
function setTool(name, on) {
  tools[name] = on ?? !tools[name];
  $(`[data-tool="${name}"]`)?.classList.toggle('on', !!tools[name]);
  if (name === 'xray') { for (const m of [M.pla, ...plaClones]) { m.transparent = tools.xray; m.opacity = tools.xray ? 0.14 : 1; m.depthWrite = !tools.xray; m.needsUpdate = true; } M.plaEdge.opacity = tools.xray ? 0.55 : 0.42; }
  if (name === 'labels') labelsEl.style.display = tools.labels ? '' : 'none';
  if (name === 'hands' || name === 'wires') shadowKick = 2;
}
$$('.toolbar button').forEach(b => b.addEventListener('click', () => {
  const n = b.dataset.tool;
  if (n === 'theme') { dark = !dark; store.set('dark', dark); applyTheme(); return; }
  if (n === 'fullscreen') { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); return; }
  if (n === 'camera') { userCam = false; camTween = null; return; }
  setTool(n);
}));
window.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { togglePlay(); e.preventDefault(); } else if (k === 'arrowright') nextStep(); else if (k === 'arrowleft') prevStep();
  else if (k === 'l') setTool('labels'); else if (k === 'x') setTool('xray'); else if (k === 'w') setTool('wires'); else if (k === 'h') setTool('hands');
  else if (k === 'r') { userCam = false; camTween = null; } else if (k === 'f') $('[data-tool="fullscreen"]').click();
});

// picking + focus
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), canvas = $('#view'), tip = $('#tooltip');
function pick(e) {
  const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, S.camera);
  for (const h of ray.intersectObject(root, true)) {
    let vis = true; for (let q = h.object; q; q = q.parent) if (!q.visible) { vis = false; break; }
    if (!vis) continue;
    const dr = h.object.geometry?.drawRange; if (dr && dr.count !== Infinity && h.faceIndex != null && h.faceIndex * 3 >= dr.count) continue;
    const id = h.object.userData.partId; if (id && id !== 'tmark' && parts[id]?.kind !== 'hand') return id;
  }
  return null;
}
const wireName = id => { const g = allWires.find(w => w.userData.partId === id); const sp = g.userData.spec, i = +sp.id[4], neg = sp.id.endsWith('N'), isNew = SEL_KEY[selKey].includes(i) && t >= (tl.marks.switch ?? 1e9); return `${sp.cm}cm ${sp.color} wire · ${isNew ? 'new ' : ''}pump motor M${i + 1} ${neg ? 'negative (marked)' : 'positive'} → Motor Shield ${sp.term} (${neg ? 'inner' : 'outer'} hole)`; };
let hoverT = 0;
canvas.addEventListener('pointermove', e => {
  if (e.buttons || performance.now() - hoverT < 60) return; hoverT = performance.now();
  const id = pick(e); canvas.style.cursor = id ? 'pointer' : '';
  if (id) { let label; if (id.startsWith('wire:')) { try { label = /^wire:pump\d[PN]$/.test(id) ? esc(wireName(id)) : esc(allWires.find(w => w.userData.partId === id).name); } catch { label = 'wire'; } } else label = esc(partLabel(id));
    tip.innerHTML = label; tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; tip.style.opacity = 1; }
  else tip.style.opacity = 0;
});
canvas.addEventListener('pointerleave', () => { tip.style.opacity = 0; });
let flashes = {};
function focusPart(id) {
  const o = parts[id]?.obj; if (!o || !o.visible) return;
  o.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(o); if (bb.isEmpty()) return;
  const c = bb.getCenter(new THREE.Vector3()), dist = clamp(bb.getSize(new THREE.Vector3()).length() * 2.4, 90, 700);
  const dir = S.camera.position.clone().sub(S.controls.target).normalize();
  camTween = { p0: S.camera.position.clone(), t0: S.controls.target.clone(), p1: c.clone().addScaledVector(dir, dist), t1: c, s: performance.now(), d: 900 };
  userCam = true; flashes[id] = performance.now();
}

// labels
const labelsEl = $('#labels'); const labelPool = [];
function updateLabels(k) {
  const s = tl.steps[k], list = [];
  if (tools.labels) {
    if (s.labels) for (const L of s.labels) { if (L.part) { const o = parts[L.part]?.obj; if (!o?.visible) continue; o.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(o); list.push([V((bb.min.x + bb.max.x) / 2, bb.max.y + 6, (bb.min.z + bb.max.z) / 2), L.text, L.badge, parts[L.part].kind]); } else list.push([V(...L.at).add(V(0, 4, 0)), L.text, L.badge, 'electronic']); }
    else { const seen = new Set(); for (const id of s.adds || []) { const p = parts[id]; if (!p || !p.obj.visible || p.kind === 'virtual' || p.kind === 'hand' || id.startsWith('prep:')) continue; const key = partLabel(id); if (seen.has(key)) continue; seen.add(key); p.obj.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(p.obj); list.push([V((bb.min.x + bb.max.x) / 2, bb.max.y + 6, (bb.min.z + bb.max.z) / 2), key, false, p.kind]); if (list.length >= 6) break; } }
  }
  const W = labelsEl.clientWidth, H = labelsEl.clientHeight;
  while (labelPool.length < list.length) { const d = document.createElement('div'); d.className = 'lbl'; d.innerHTML = '<i></i><span></span>'; labelsEl.appendChild(d); labelPool.push(d); }
  const placed = [];
  labelPool.forEach((d, i) => {
    if (i >= list.length) { d.style.opacity = 0; return; }
    const [p, text, badge, kind] = list[i]; const v = p.clone().project(S.camera);
    if (v.z > 1) { d.style.opacity = 0; return; }
    const x = (v.x + 1) / 2 * W; let y = (1 - v.y) / 2 * H - 16; const w = text.length * 6.6 + 30, h = 25;
    for (let pass = 0; pass < 6; pass++) { let hit = false; for (const r of placed) if (Math.abs(r.x - x) < (r.w + w) / 2 && Math.abs(r.y - y) < h) { y = r.y - h; hit = true; } if (!hit) break; }
    placed.push({ x, y, w });
    d.classList.toggle('badge', !!badge); d.querySelector('span').textContent = text; d.style.opacity = 1;
    d.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    d.querySelector('i').style.background = KIND_COL[kind] || 'var(--accent)';
  });
}

// ------------------------------------------------------------------ LCD (firmware strings, easyEVOTypeD.ino), pumps running, calibration
const lcd = parts.lcd.obj.userData;
const MENU = ['TURBIDOSTAT', 'INCUBATE', 'PRIME PUMPS', 'HEATER TEST', 'CALIBRATE STIRRING', 'CALIBRATE OPTICS', 'CALIBRATE PUMP 1', 'CALIBRATE PUMP 2', 'CALIBRATE PUMP 3', 'CALIBRATE PUMP 4'];
const menuLines = i => ['EasyEVO Type D', '>' + MENU[i], '', ''];
const primeLines = n => ['UP or DOWN to pump', 'SEL for next pump', 'Hold SEL to Exit', 'Current Pump:' + n];
const calLines = (p, extra = '') => ['CALIBRATE PUMP ' + (p + 1), 'Motor Speed:' + CONFIG_SPEED[p], extra, ''];
// PRIME PUMPS: SELECT steps to the next pump (0.5s per press), DOWN runs it for 1 second
function jogPlan(sel) { const out = []; let cur = 0, at = 1.2; for (const i of sel) { while (cur !== i) { cur = (cur + 1) % 4; at += 0.5; out.push({ at, cur, run: false }); } at += 0.7; out.push({ at, cur, run: true }); at += 1.0; out.push({ at, cur, run: false }); at += 0.6; } return out; }
const slugMat = new THREE.MeshStandardMaterial({ color: '#cfe6ff', emissive: '#7fb8ff', emissiveIntensity: 0.25, roughness: 0.2 });
const slugs = []; for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 8), slugMat); m.visible = false; root.add(m); slugs.push(m); }
let lastLcd = '';
function setLcd(lines, on) { const key = on + lines.join('|'); if (key === lastLcd) return; lastLcd = key; lcd.setText(lines, on); }
function effects(k, local) {
  const s = tl.steps[k], fx = s.fx || {}, T = s.fxT || {}, sel = SEL_KEY[selKey];
  let lines = ['', '', '', ''], on = false, run = -1, disp = -1, dispU = 0;
  if (fx.lcd === 'menu') { on = !(T.lcdOff != null && local >= T.lcdOff); lines = menuLines(0); }
  else if (fx.lcd === 'boot') { const u = local - (T.lcdOn ?? 1e9); if (u >= 0) { on = true; const n = (local >= (T.down1 ?? 1e9) ? 1 : 0) + (local >= (T.down2 ?? 1e9) ? 1 : 0); lines = local >= (T.sel1 ?? 1e9) ? primeLines(1) : menuLines(n); } }
  else if (fx.lcd === 'prime') { on = true; const plan = jogPlan(sel); let cur = 0; for (const e of plan) if (local >= e.at) { cur = e.cur; run = e.run ? e.cur : -1; } lines = primeLines(cur + 1); }
  else if (fx.lcd === 'cal') {
    // prime in PRIME PUMPS (Function Testing 5), then hold SELECT, scroll to CALIBRATE PUMP n, SELECT to open it, SELECT to dispense 10 times
    on = true; const p = fx.pump, c = calTimes(p, fx.from), u0 = local - (T.calStart ?? 1e9), u1 = local - (T.menu ?? 1e9);
    disp = p;
    if (u0 < 0) lines = primeLines(fx.from + 1);
    else if (u1 < 0) { const cur = (fx.from + Math.min(c.presses, Math.floor(u0 / 0.5))) % 4; lines = primeLines(cur + 1); if (u0 >= c.runAt && u0 < c.runEnd) run = p; }
    else if (u1 < 0.8) lines = primeLines((p + 1) % 4 + 1);
    else if (u1 < 1.0) lines = menuLines(2);
    else if (u1 < c.openAt) lines = menuLines(2 + Math.min(4 + p, Math.floor((u1 - 1.0) / 0.5)));
    else if (u1 < c.dispAt) lines = calLines(p);
    else if (u1 < c.dispAt + 10) { const d = u1 - c.dispAt, n = Math.floor(d); lines = n === 0 ? calLines(p) : ['', '', 'Dispensations: ' + n, '']; run = p; dispU = d / 10; }
    else { lines = calLines(p, 'Dispensations: 10'); if (u1 >= c.adjAt) lines[1] = 'Motor Speed:' + (CONFIG_SPEED[p] + 1); dispU = 1; }
  }
  else if (fx.lcd === 'save') { on = true; lines = local < 2.8 ? calLines(fx.pump, 'Dispensations: 10') : menuLines(6 + fx.pump); if (local < 2.8) lines[1] = 'Motor Speed:' + (CONFIG_SPEED[fx.pump] + 1); disp = fx.pump; dispU = 1; }
  setLcd(on ? lines : ['', '', '', ''], on && parts.lcd.obj.visible);
  // a running pump shakes on its mount
  if (run >= 0) { const o = parts[(sel.includes(run) ? 'newPump' : 'pump') + run].obj; if (o.visible) o.matrix.elements[12] += Math.sin(performance.now() * 0.09) * 0.22; }
  // calibration: water through the set-up (and into the 15mL conical tube once it is in place)
  let si = 0;
  if (disp >= 0) {
    const ids = rigIds(disp); rigLiquid[disp].visible = dispU > 0.02 && parts[ids.conical].obj.visible; rigLiquid[disp].scale.y = Math.max(0.02, dispU);
    if (run >= 0) for (const id of [ids.tin, ids.tout]) { const tube = parts[id].obj; if (!tube.visible) continue; const c = tube.userData.curve;
      for (let j = 0; j < 5 && si < slugs.length; j++) { const uu = (local * 0.18 + j / 5) % 1; slugs[si].position.copy(c.getPointAt(id === ids.tin ? 1 - uu : uu)).applyMatrix4(tube.matrix); slugs[si].visible = true; si++; } }
  }
  for (let p = 0; p < 4; p++) if (p !== disp) rigLiquid[p].visible = false;
  for (; si < slugs.length; si++) slugs[si].visible = false;
}

// ------------------------------------------------------------------ main loop
tl = compile();
buildSelector(); buildStepList(); buildTimeline();
{ const k = Math.max(0, tl.steps.findIndex(s => s.id === (location.hash || '').slice(1))); setTime(tl.steps[k].t0 + (k ? tl.steps[k].dur - 0.06 : 0.001)); }
window.addEventListener('hashchange', () => { const k = tl.steps.findIndex(s => s.id === location.hash.slice(1)); if (k >= 0 && k !== tl.stepAt(t)) { goStep(k, false); setTime(tl.steps[k].t0 + (k ? tl.steps[k].dur - 0.06 : 0.001)); } });
const clock = new THREE.Clock(), head = $('#tlHead');
S.renderer.shadowMap.autoUpdate = false; let lastVis = -1, shadowKick = 3;
// camera: eases from the previous step's last view (its cam2 if it had one), then to this step's cam2 late in the step
function camFor(k) {
  const s = tl.steps[k], prev = tl.steps[k - 1], local = t - s.t0;
  let a = cameraAt(tl, t);
  if (s.cams) { const vw = n => tl.views[n]; let A = vw(s.cam), Bv = A, u = 1;
    for (const [tt, n] of s.cams) if (local >= tt) { A = Bv; Bv = vw(n); u = clamp((local - tt) / 1.4, 0, 1); }
    const e = u * u * (3 - 2 * u); if (s.cams.some(([tt]) => local >= tt)) a = { pos: V(...A[0]).lerp(V(...Bv[0]), e), tgt: V(...A[1]).lerp(V(...Bv[1]), e), k }; }
  const pc = prev && (prev.cams ? prev.cams[prev.cams.length - 1][1] : prev.cam2);
  if (pc && local < 1.6 && !s.cams) {
    const u = clamp(local / 1.6, 0, 1), e = u * u * (3 - 2 * u), A = tl.views[pc], Bv = tl.views[s.cam || 'hero'];
    a = { pos: V(...A[0]).lerp(V(...Bv[0]), e), tgt: V(...A[1]).lerp(V(...Bv[1]), e), k };
  }
  if (!s.cam2) return a;
  const at = s.dur * 0.55; if (local < at) return a;
  const v = tl.views[s.cam2], u = clamp((local - at) / 1.6, 0, 1), e = u * u * (3 - 2 * u);
  return { pos: a.pos.clone().lerp(V(...v[0]), e), tgt: a.tgt.clone().lerp(V(...v[1]), e), k };
}
const _q = new THREE.Quaternion();
// hands: live tracks blended over the timeline's pose, finger poses from the timing marks, forearms toward the person; the screwdriver's spin
const easeIO = u => u * u * (3 - 2 * u);
function poseAt(side) {
  let pose = poseOf('relax', side);
  for (const k of tl.handPose[side]) { if (t < k.t) break; pose = lerpPose(pose, poseOf(k.pose, side), easeIO(clamp((t - k.t) / Math.max(0.01, k.dur), 0, 1))); }
  return pose;
}
const _ma = new THREE.Matrix4(), _pa2 = V(0, 0, 0), _qa2 = new THREE.Quaternion(), _sa2 = V(1, 1, 1), _pb2 = V(0, 0, 0), _qb2 = new THREE.Quaternion(), _sb2 = V(1, 1, 1);
// person: 'who', or [[local time, 'who'], ...], or per hand { R: ..., L: ... }
const personAt = (s, local, side) => { let P = s.person || 'back'; if (P && !Array.isArray(P) && typeof P === 'object') P = P[side] || 'back'; if (typeof P === 'string') return P; let w = P[0][1]; for (const [tt, ww] of P) if (local >= tt) w = ww; return w; };
function updateHands(k) {
  let moved = false;
  for (const side of ['R', 'L']) {
    const who = personAt(tl.steps[k], t - tl.steps[k].t0, side);
    const o = parts['hand' + side].obj;
    if (!o.visible) continue;
    if (!tools.hands) { o.visible = false; continue; }
    for (const tr of tl.tracks) {
      if (tr.side !== side || tr.t0 == null || tr.t1 == null || t < tr.t0 - 0.001 || t > tr.t1 + 0.35) continue;
      const w = easeIO(clamp((t - tr.t0) / 0.3, 0, 1)) * (1 - easeIO(clamp((t - tr.t1) / 0.35, 0, 1)));
      const M2 = trackM(tr); if (!M2 || w <= 0) continue;
      o.matrix.decompose(_pa2, _qa2, _sa2); M2.decompose(_pb2, _qb2, _sb2);
      o.matrix.compose(_pa2.lerp(_pb2, w), _qa2.slerp(_qb2, w), _sa2); o.matrixWorldNeedsUpdate = true; moved = true;
    }
    o.userData.setPose(poseAt(side)); if (tl.handPose[side].some(q => t >= q.t && t <= q.t + q.dur + 0.05)) moved = true;
    _ma.copy(o.matrix).invert();
    o.userData.aimArm(elbow(who, side).applyMatrix4(_ma));
  }
  for (const id of ['screwdriver']) { const sp = parts[id].obj.userData.spinner; let a = 0; for (const s of tl.spins) if (s.part === id && t > s.t0) a += s.ang * easeIO(clamp((t - s.t0) / s.dur, 0, 1)); const r = a * Math.PI / 180; if (sp.rotation.y !== r) { sp.rotation.y = r; moved = true; } }
  return moved;
}
function frameBody(rawDt, noRender = false) {
  const dt = Math.min(0.05, rawDt);
  if (playing) { t += dt * speed; if (stopAt != null && t >= stopAt) { t = stopAt; playing = false; stopAt = null; syncPlay(); } if (t >= tl.total) { t = tl.total; playing = false; syncPlay(); } }
  const k = tl.stepAt(t), s = tl.steps[k];
  if (k !== lastStep) { renderCard(k); lastStep = k; if (!scrubbing) userCam = false; camTween = null; }
  for (const g of allWires) { const u = g.userData; g.visible = Math.round(u.f * u.tubular) > 0; }   // re-shown each frame; applyTimeline hides wires whose part is hidden
  let rebuilt = false;
  for (const x of tl.wires) if (x.braided) { const on = x.braided(), was = x.w.userData.tw; x.w.userData.setTwist(on); x.w.userData.setMark(x.marked ? x.marked() : on); if (x.w.userData.tw !== was) rebuilt = true; }
  if (updateAside()) rebuilt = true;
  if (updateRig()) rebuilt = true;
  const res = applyTimeline(tl, t, { hideWires: !tools.wires }), glow = res.glow;
  if (updateHands(k)) rebuilt = true;
  for (const g of PW) { const b = g.userData.band, coil = g.children[1]; if (!b || !b.visible || !coil.visible) continue; const path = coil.geometry.parameters?.path; if (!path) continue;
    const u = clamp(1 - 12 / path.getLength(), 0, 1); b.position.copy(path.getPointAt(u)); b.quaternion.copy(_q.setFromUnitVectors(UP, path.getTangentAt(u))); }
  if (res.moving || rebuilt || res.vis !== lastVis || shadowKick > 0) { S.renderer.shadowMap.needsUpdate = true; shadowKick = Math.max(0, shadowKick - 1); }
  lastVis = res.vis;
  effects(k, t - s.t0);
  const now = performance.now();
  for (const id in flashes) { const a = (now - flashes[id]) / 1400; if (a > 1) delete flashes[id]; else glow[id] = Math.max(glow[id] || 0, Math.sin(a * Math.PI * 3) * 0.5 + 0.5); }
  const next = new Set(Object.keys(glow).filter(id => glow[id] > 0.01 && parts[id].obj.visible && !['virtual', 'tool', 'hand'].includes(parts[id].kind)));
  for (const id of glowing) if (!next.has(id)) setGlow(id, 0);
  for (const id of next) setGlow(id, glow[id]);
  glowing = next;
  if (camTween) { const u = clamp((now - camTween.s) / camTween.d, 0, 1), e = u * u * (3 - 2 * u); S.camera.position.lerpVectors(camTween.p0, camTween.p1, e); S.controls.target.lerpVectors(camTween.t0, camTween.t1, e); if (u >= 1) camTween = null; }
  else if (!userCam) { const cam = camFor(k); if (tools.rotate) orbitAng += dt * 0.12; else orbitAng *= 0.96; const off = cam.pos.clone().sub(cam.tgt).applyAxisAngle(V(0, 1, 0), orbitAng); S.camera.position.copy(cam.tgt).add(off); S.controls.target.copy(cam.tgt); }
  else if (tools.rotate) { const off = S.camera.position.clone().sub(S.controls.target).applyAxisAngle(V(0, 1, 0), dt * 0.12); S.camera.position.copy(S.controls.target).add(off); }
  S.controls.update();
  updateLabels(k);
  const pct = t / tl.total * 100; head.style.left = pct + '%'; fill.style.width = pct + '%';
  $('#tpTime').textContent = `${fmtTime(t)} / ${fmtTime(tl.total)}`;
  if (!noRender) S.renderer.render(S.scene, S.camera);
}
function frame() { frameBody(clock.getDelta()); requestAnimationFrame(frame); }
ldFill.style.width = '100%';
frameBody(0.016);
setTimeout(() => { $('#loader').classList.add('done'); document.body.classList.add('ready'); }, 120);
requestAnimationFrame(frame);

// dev helpers: render the 3D view and post it to the local dev server (tools/devserver.py)
async function capture(name, w = 1600, h = 1000) {
  const r = S.renderer, c = r.domElement, pr = r.getPixelRatio();
  r.setPixelRatio(1); r.setSize(w, h, false); S.camera.aspect = w / h; S.camera.updateProjectionMatrix(); S.renderer.shadowMap.needsUpdate = true;
  const bg = S.scene.background; S.scene.background = new THREE.Color(dark ? '#10151d' : '#e9ecf1');
  r.render(S.scene, S.camera); const url = c.toDataURL('image/png'); S.scene.background = bg;
  r.setPixelRatio(pr); S.resize();
  await fetch('/__save/' + name, { method: 'POST', body: url }); return url.length;
}
async function shot(name, time, opts = {}) {
  setTime(time); playing = false; userCam = !!opts.cam; if (opts.cam) { S.camera.position.set(...opts.cam[0]); S.controls.target.set(...opts.cam[1]); }
  for (let i = 0; i < (opts.n || 40); i++) frameBody(0.02, true);
  if (opts.cam) { S.camera.position.set(...opts.cam[0]); S.controls.target.set(...opts.cam[1]); S.camera.lookAt(...opts.cam[1]); }
  return capture(name, opts.w || 1600, opts.h || 1000);
}
function scan(step = 0.25) { const errs = []; const t0 = t; for (let x = 0; x <= tl.total; x += step) { try { setTime(x); frameBody(step, true); } catch (e) { errs.push([x.toFixed(1), tl.steps[tl.stepAt(x)].id, String(e), e.stack?.split('\n')[1]]); if (errs.length > 5) break; } } setTime(t0); return errs; }
window.pumps = { scan, shot, capture, parts, wires: allWires, get tl() { return tl; }, setTime: x => setTime(x), goStep, setSel, frameBody, get t() { return t; } };

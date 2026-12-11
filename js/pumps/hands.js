// Hands for the pump replacement page: a gloved hand with jointed fingers and thumb, and a forearm in a sleeve
// that bends at the wrist toward where the person stands. Hand frame (both hands): wrist at the origin, fingers
// along +y, palm facing +z; the right hand's thumb is on +x, the left hand's on -x.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const D2R = Math.PI / 180;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const HAND_SCALE = 0.86;
export const gloveMat = new THREE.MeshStandardMaterial({ color: '#3f80dc', roughness: 0.42, metalness: 0, transparent: true, opacity: 0.8, depthWrite: false });
const depthMat = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });   // drawn with the see-through parts, after the ones behind it
const cuffMat = new THREE.MeshStandardMaterial({ color: '#3f80dc', roughness: 0.42, metalness: 0, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false });
const sleeveMat = new THREE.MeshStandardMaterial({ color: '#aeb8c6', roughness: 0.9, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false });
const sleeveFade = new THREE.MeshStandardMaterial({ color: '#aeb8c6', roughness: 0.9, metalness: 0, vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false });
// every glove mesh gets a depth-only twin drawn just before it (last in the opaque pass), so the see-through glove hides its own
// inner surfaces and the twin casts its shadow
function ghost(root) {
  const list = []; root.traverse(o => { if (o.isMesh && o.material === gloveMat) list.push(o); });
  for (const m of list) { const d = new THREE.Mesh(m.geometry, depthMat); d.renderOrder = 40; d.castShadow = true; m.castShadow = false; m.renderOrder = 41; d.position.copy(m.position); d.quaternion.copy(m.quaternion); d.scale.copy(m.scale); m.parent.add(d); }
}

// right-hand layout (mm): knuckle positions, phalanx lengths (proximal, middle, distal), radius, rest spread (deg)
const FINGERS = [
  { x: 27, y: 93, z: 1, len: [42, 25, 21], r: 8.7, spread: -5 },
  { x: 8.5, y: 96, z: 1.5, len: [46, 28, 22], r: 9.0, spread: -1 },
  { x: -10, y: 93, z: 1, len: [43, 26, 21], r: 8.5, spread: 3 },
  { x: -27, y: 85, z: 0, len: [34, 20, 18], r: 7.5, spread: 8 },
];
const THUMB = { base: [27, 22, 9], len: [44, 33, 27], r: [11, 10, 9.2] };
const TAPER = [1, 0.93, 0.86];

function capsule(r, len, mat) {
  const g = new THREE.CapsuleGeometry(r, len, 5, 12); g.translate(0, len / 2, 0);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}
// a pose: f = [spread, mcp, pip, dip] for index, middle, ring, pinky (deg; + curls toward the palm);
// t = [cmc abduction (- away from the index), cmc flexion (toward the palm), cmc twist, mcp, ip]
export const POSES = {
  open: { f: [[-3, 4, 4, 2], [0, 4, 4, 2], [3, 4, 4, 2], [7, 4, 4, 2]], t: [-22, 10, 30, 5, 5] },
  relax: { f: [[-2, 18, 26, 14], [0, 22, 30, 15], [3, 26, 32, 16], [6, 30, 34, 17]], t: [-14, 24, 45, 14, 14] },
  point: { f: [[-2, 3, 3, 2], [0, 80, 96, 52], [3, 84, 96, 52], [6, 86, 92, 50]], t: [-8, 44, 64, 28, 26] },
  press: { f: [[-2, 26, 14, 8], [0, 82, 96, 52], [3, 86, 96, 52], [6, 88, 92, 50]], t: [-8, 44, 64, 28, 26] },
  grip: { f: [[-2, 48, 68, 42], [0, 50, 72, 44], [2, 54, 74, 44], [5, 58, 74, 42]], t: [-6, 48, 74, 26, 18] },
  tool: { f: [[-2, 62, 86, 52], [0, 64, 90, 54], [2, 68, 90, 52], [5, 72, 88, 50]], t: [-4, 52, 78, 30, 22] },
};
// the thumb of these poses rests on a curled finger: [finger, phalanx, centre distance]
const THUMB_REST = { point: [1, 1, 18], press: [1, 1, 18], grip: [0, 1, 18.5], tool: [0, 1, 18], relax: null, open: null };
// pinches: thumb and index solved so their pads are gap mm apart (an object that thick between them) and face each other across
// the palm, as when picking something up with the fingertips: the pad line runs out from the palm (+z), not along the fingers
const PINCH_REST = [[1, 70, 80, 44], [4, 76, 84, 46], [7, 80, 84, 44]];
const PINCH = { pinch: { gap: 2.2 }, pinchTube: { gap: 6.6 }, pinchBig: { gap: 11 }, pinchTool: { gap: 13.6 }, pinchCan: { gap: 20.8 }, pinchPump: { gap: 15.5 } };

export function buildHand(side = 'R') {
  const s = side === 'R' ? 1 : -1;
  const top = new THREE.Group(); top.name = side === 'R' ? 'right hand' : 'left hand';
  const root = new THREE.Group(); root.scale.setScalar(HAND_SCALE); top.add(root);
  // palm, tapered toward the wrist, with the thumb's ball and the heel of the hand
  { const g = new RoundedBoxGeometry(80, 98, 27, 5, 12); g.translate(0, 49, 0);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = Math.min(1, Math.max(0, y / 98)); p.setX(i, p.getX(i) * (0.84 + 0.16 * k)); if (p.getZ(i) < 0) p.setZ(i, p.getZ(i) * (0.85 + 0.25 * Math.sin(Math.PI * k))); }
    g.computeVertexNormals(); const m = new THREE.Mesh(g, gloveMat); m.castShadow = true; root.add(m); }
  const pad = (x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), gloveMat); m.position.set(x * s, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; root.add(m); };
  pad(20, 30, 7, 19, 27, 11); pad(-22, 36, 5, 15, 30, 10);
  // fingers
  const fingers = FINGERS.map(f => {
    const base = new THREE.Group(); base.position.set(f.x * s, f.y, f.z); root.add(base);
    const j = [new THREE.Group(), new THREE.Group(), new THREE.Group()]; base.add(j[0]);
    for (let k = 0; k < 3; k++) {
      j[k].add(capsule(f.r * TAPER[k], f.len[k], gloveMat));
      if (k < 2) { j[k + 1].position.y = f.len[k]; j[k].add(j[k + 1]); }
    }
    const tip = new THREE.Object3D(); tip.position.set(0, f.len[2] * 0.72, f.r * TAPER[2]); j[2].add(tip);   // the pad of the fingertip (on its surface)
    const end = new THREE.Object3D(); end.position.set(0, f.len[2] + f.r * TAPER[2] * 0.8, 0); j[2].add(end);      // the very tip
    return { base, j, tip, end, f };
  });
  // thumb
  const tb = new THREE.Group(); tb.position.set(THUMB.base[0] * s, THUMB.base[1], THUMB.base[2]); tb.rotation.order = 'ZXY'; root.add(tb);
  const tj = [tb, new THREE.Group(), new THREE.Group()];
  for (let k = 0; k < 3; k++) {
    tj[k].add(capsule(THUMB.r[k], THUMB.len[k], gloveMat));
    if (k < 2) { tj[k + 1].position.y = THUMB.len[k]; tj[k].add(tj[k + 1]); }
  }
  const ttip = new THREE.Object3D(); ttip.position.set(0, THUMB.len[2] * 0.7, THUMB.r[2]); tj[2].add(ttip);
  // forearm: the glove's cuff, then a sleeve that fades out toward the elbow
  const arm = new THREE.Group(); root.add(arm);
  { const cg = new THREE.CylinderGeometry(27, 32, 60, 24, 6, true), cn = cg.attributes.position.count, cc = new Float32Array(cn * 4);
    for (let i = 0; i < cn; i++) { const y = cg.attributes.position.getY(i), a = Math.max(0, Math.min(1, (y + 30) / 24)); cc.set([1, 1, 1, a], i * 4); }
    cg.setAttribute('color', new THREE.BufferAttribute(cc, 4));
    const cuff = new THREE.Mesh(cg, cuffMat); cuff.position.y = -26; cuff.scale.z = 0.74; cuff.renderOrder = 42; arm.add(cuff);
    const sl = new THREE.Mesh(new THREE.CylinderGeometry(38, 43, 120, 24, 1, true), sleeveMat); sl.position.y = -62 - 60; sl.renderOrder = 42; arm.add(sl);
    const fg = new THREE.CylinderGeometry(43, 46, 110, 24, 6, true), n = fg.attributes.position.count, col = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const y = fg.attributes.position.getY(i), a = Math.max(0, Math.min(1, (y + 55) / 110)); col.set([1, 1, 1, a * a], i * 4); }
    fg.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const fade = new THREE.Mesh(fg, sleeveFade); fade.position.y = -182 - 55; fade.renderOrder = 42; arm.add(fade); }
  ghost(root);
  top.traverse(o => { if (o.isMesh) o.userData.hand = side; });

  const ud = top.userData;
  ud.side = side; ud.fingers = fingers; ud.thumb = { j: tj, tip: ttip }; ud.arm = arm;
  ud.setPose = pose => {
    fingers.forEach((F, i) => { const [sp, a, b, c] = pose.f[i]; F.base.rotation.set(0, 0, -sp * D2R * s); F.j[0].rotation.x = a * D2R; F.j[1].rotation.x = b * D2R; F.j[2].rotation.x = c * D2R; });
    // the thumb's metacarpal: 35 deg out from the fingers in the palm's plane (more when abducted, az < 0), flexed toward
    // the palm by fx and twisted about its own axis by tw (so its pad turns toward the fingers)
    const [az, fx, tw, m, ip] = pose.t;
    tb.rotation.set(fx * D2R, -tw * D2R * s, -(35 - az) * D2R * s);
    tj[1].rotation.x = m * D2R; tj[2].rotation.x = ip * D2R;
  };
  // the forearm bends at the wrist toward a point (in the hand's frame), within an elliptical cone about straight on: toward the palm
  // (flexion) up to 70 deg, toward the back of the hand up to 50, sideways up to 28; limited along the same direction, so it never jumps
  const _d = V(0, 0, 0), DOWN = V(0, -1, 0), _ax = V(0, 0, 0);
  ud.aimArm = localTarget => {
    _d.copy(localTarget).normalize();
    const ang = Math.acos(Math.max(-1, Math.min(1, -_d.y))), hx = _d.x, hz = _d.z, hl = Math.hypot(hx, hz) || 1;
    const cx = hx / hl, cz = hz / hl, Lz = (cz >= 0 ? 70 : 50) * D2R, Lx = 28 * D2R, lim = 1 / Math.sqrt((cz / Lz) ** 2 + (cx / Lx) ** 2);
    if (ang > lim) { _ax.set(cz, 0, -cx); _d.copy(DOWN).applyAxisAngle(_ax.normalize(), lim); }
    arm.quaternion.setFromUnitVectors(DOWN, _d);
  };
  ud.setPose(POSES.relax);
  return top;
}

export function lerpPose(a, b, u) {
  const L = (x, y) => x + (y - x) * u;
  return { f: a.f.map((r, i) => r.map((v, k) => L(v, b.f[i][k]))), t: a.t.map((v, k) => L(v, b.t[k])) };
}

// hand-local points for a pose: index pad, thumb pad, their midpoint (the pinch point) and the index tip
const _probe = { R: null, L: null };
export function poseInfo(side, pose) {
  const h = _probe[side] || (_probe[side] = buildHand(side));
  h.userData.setPose(pose); h.updateMatrixWorld(true);
  const inv = h.matrixWorld.clone().invert(), L = o => o.getWorldPosition(V(0, 0, 0)).applyMatrix4(inv);
  const F = h.userData.fingers, idx = L(F[0].tip), th = L(h.userData.thumb.tip), mid = L(F[1].tip);
  // how far the pads are from facing each other (0 = the thumb pad's normal points straight at the index pad and vice versa)
  const nT = V(0, 0, 1).transformDirection(h.userData.thumb.j[2].matrixWorld).transformDirection(inv), nI = V(0, 0, 1).transformDirection(F[0].j[2].matrixWorld).transformDirection(inv);
  const dIT = idx.clone().sub(th).normalize(), facing = (1 - nT.dot(dIT)) * 50 + (1 + nI.dot(dIT)) * 50;
  const indexDir = V(0, 1, 0).transformDirection(F[0].j[2].matrixWorld).transformDirection(inv);
  const hull = []; h.traverse(o => { if (!o.isMesh || o.material !== gloveMat || o.parent === h.userData.arm) return; const pos = o.geometry.attributes.position, st = Math.max(1, Math.floor(pos.count / 40)); for (let i = 0; i < pos.count; i += st) hull.push(V(0, 0, 0).fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv)); });
  return { index: idx, thumb: th, pinch: idx.clone().add(th).multiplyScalar(0.5), tri: idx.clone().add(th).add(mid).multiplyScalar(1 / 3), indexEnd: L(F[0].end), indexDir, gap: idx.distanceTo(th), facing, hull };
}
// solve thumb [abduction, flexion, twist, mcp, ip] and index [mcp, pip, dip] for a pinch: pads gap apart, pad line out from the palm
function solvePinch(side, def) {
  const pose = x => ({ f: [[-2, x[5], x[6], x[7]], ...PINCH_REST], t: x.slice(0, 5) });
  const cost = x => { const i = poseInfo(side, pose(x)), a = i.index.clone().sub(i.thumb).normalize();
    return (i.gap - def.gap) ** 2 + 60 * a.y * a.y + 40 * Math.max(0, 0.8 - a.z) ** 2 + 0.01 * i.facing + 0.0004 * (x[0] + 6) ** 2; };
  const lim = [[-40, 20], [-10, 90], [0, 130], [-10, 60], [-10, 80], [0, 95], [0, 110], [0, 80]];
  let best = null;
  for (const x0 of [[-6, 50, 70, 24, 20, 60, 60, 30], [0, 60, 90, 20, 10, 75, 70, 40], [-10, 40, 60, 30, 30, 50, 80, 50]]) {
    const P = descend(x0, cost, lim, x => x), c = cost(P); if (!best || c < best.c) best = { c, x: P };
  }
  return pose(best.x);
}
function descend(x, cost, lim, pose) {
  let best = cost(x);
  for (const step of [12, 6, 3, 1.5, 0.75]) for (let it = 0; it < 40; it++) {
    let improved = false;
    for (let k = 0; k < x.length; k++) for (const sg of [1, -1]) { const xx = x.slice(); xx[k] = Math.max(lim[k][0], Math.min(lim[k][1], xx[k] + sg * step)); const c = cost(xx); if (c < best) { best = c; x = xx; improved = true; } }
    if (!improved) break;
  }
  return pose(x);
}
// solve a pose's thumb so its pad rests on a curled finger's phalanx
function solveRest(side, base, [fi, seg, dist]) {
  const h = _probe[side] || (_probe[side] = buildHand(side));
  const pose = xx => ({ f: base.f, t: xx });
  const cost = xx => {
    h.userData.setPose(pose(xx)); h.updateMatrixWorld(true);
    const F = h.userData.fingers[fi], L = F.f.len[seg], c = V(0, L / 2, 0).applyMatrix4(F.j[seg].matrixWorld);
    const th = h.userData.thumb.tip.getWorldPosition(V(0, 0, 0)), n = V(0, 0, 1).transformDirection(h.userData.thumb.j[2].matrixWorld);
    return (th.distanceTo(c) - (dist - 9) * HAND_SCALE) ** 2 + 30 * (1 - n.dot(c.clone().sub(th).normalize())) + 0.002 * (xx[0] + 6) ** 2;
  };
  return descend(base.t.slice(), cost, [[-40, 20], [-10, 90], [0, 120], [-10, 60], [-10, 80]], pose);
}
export function pinchPose(name, side = 'R') {
  const key = name + side; if (POSES[key]) return POSES[key];
  return (POSES[key] = solvePinch(side, PINCH[name]));
}
export function poseOf(name, side) {
  if (PINCH[name]) return pinchPose(name, side);
  const key = name + side; if (POSES[key]) return POSES[key];
  return (POSES[key] = THUMB_REST[name] ? solveRest(side, POSES[name], THUMB_REST[name]) : POSES[name]);
}
// hand-local grip point for a pose: pinches at the pinch point, press/point at the index tip, grips at the fist's centre
export function gripLocal(name, side) {
  const info = poseInfo(side, poseOf(name, side)), s = side === 'R' ? 1 : -1;
  if (PINCH[name]) return info.pinch;
  if (name === 'press' || name === 'point') return info.indexEnd;
  if (name === 'grip') return V(4 * s, 92, 32).multiplyScalar(HAND_SCALE);
  if (name === 'tool') return V(4 * s, 88, 24).multiplyScalar(HAND_SCALE);
  return info.pinch;
}

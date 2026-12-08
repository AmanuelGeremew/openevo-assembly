// Testing labware from the manual's "Function Testing and Initializing" section (silicone tubing, luer
// adapters, needles, beakers, tubes, foil, syringe filter) and the loose prepared wires shown when a
// step says "Prepare wires" / "Cut ... wire".
import * as THREE from 'three';
import { M } from './materials.js';
import * as B from './builders.js';
import { pinWorld, TX, TZ } from './assembly.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const TUBE_R = 3.175;   // Silicone Tubing 1/8" ID x 1/4" OD

function tubeMesh(points, name) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  const geo = new THREE.TubeGeometry(curve, Math.max(16, Math.round(curve.getLength() / 3)), TUBE_R, 10, false);
  const m = new THREE.Mesh(geo, M.tubing); m.renderOrder = 4;
  const g = new THREE.Group(); g.name = name; g.add(m); g.userData.curve = curve;
  return g;
}
function place(obj, p, dir) { obj.position.copy(p); obj.quaternion.setFromUnitVectors(v(0, 1, 0), dir.clone().normalize()); return obj; }
const alongM = (p, dir) => new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), dir.clone().normalize()), v(1, 1, 1));

// Each 60mm segment leaves its nozzle forward, rises and goes straight up. M2's (and M3's, slightly) step sideways as they rise,
// clear of the wires that drop between Modules C and G in front of them; M2's rise off the nozzle first, clear of Module G's lip
// and the wall between the pump pockets. [sideways mm, the tube's start on the nozzle (mm forward), bend points [fraction of the
// sideways step, up, forward]]
const SEG_BEND = {
  '1in': [-7.5, 2, [[0.15, 1, 4.6], [0.6, 4, 6.5], [1, 12, 7.8]]],
  '1out': [-7, 1.5, [[0.25, 3.5, 3.2], [0.85, 8, 6.2], [1, 14, 7.6]]],
  '2in': [1.5], '2out': [1.5],
};
const SEG_DEFAULT = [0, 2, [[0.6, 1, 4.6], [1, 4, 6.5], [1, 12, 7.8]]];
function segPoints(q, key) {
  const b = SEG_BEND[key] || [], [dx, z0, bend] = [b[0] ?? SEG_DEFAULT[0], b[1] ?? SEG_DEFAULT[1], b[2] ?? SEG_DEFAULT[2]];
  return [q.clone().add(v(0, 0, -2)), q.clone().add(v(0, 0, z0)), ...bend.map(([f, y, z]) => q.clone().add(v(dx * f, y, z))), q.clone().add(v(dx, 30, 7.8)), q.clone().add(v(dx, 54, 7.8))];
}
// calibration tubes: a fixed number of points along them, so the needle tube can be morphed between its shapes
export const CAL_N = 170;
const calGeo = curve => new THREE.TubeGeometry(curve, 150, TUBE_R, 10, false);
function calTube(points, name) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5), m = new THREE.Mesh(calGeo(curve), M.tubing); m.renderOrder = 4;
  const g = new THREE.Group(); g.name = name; g.add(m); g.userData.curve = curve; return g;
}
export function setCalShape(g, pts) {
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5), m = g.children[0];
  m.geometry.dispose(); m.geometry = calGeo(c); g.userData.curve = c;
}
// The Function Testing 4 set-up for pump p (0-3) from the tops of its two 60mm segments: M1/M2 on the left of the robot, M3/M4 on
// the right. Both 38cm tubes rise behind the reactor tower and go out to the side. The tube that crosses behind the other one's
// riser turns back early and droops furthest back; the front one carries on outward in front of it, then droops. Their ends: the
// tube without the needle in the beaker; the needle over the beaker (prime), above the 15mL conical tube (hover) or in it (final).
export function calRig(p, top) {
  const L = p >= 2 ? 1 : -1;
  const beakerP = v(150 * L, 0, -40), conP = v(118 * L, 0, -6), tip = conP.clone().add(v(0, 150, 0)), tipP = beakerP.clone().add(v(-12 * L, 150, 10));
  const front = L < 0 ? 'in' : 'out';
  const route0 = side => {
    const a = top[p + side].clone(), z = a.z;
    return side !== front
      ? [a, a.clone().add(v(0, 8, 0)), v(a.x, 88, z), v(a.x + L * 6, 92, z - 11), v(L * 74, 94, z - 11), v(L * 90, 84, -90), v(L * 104, 74, -108), v(L * 128, 76, -114)]
      : [a, a.clone().add(v(0, 8, 0)), v(a.x, 96, z), v(a.x + L * 6, 101, z), v(L * 64, 102, z), v(L * 112, 98, z - 1), v(L * 126, 70, -78), v(L * 132, 52, -92)];
  };
  const d = side => side === front ? -92 : -112;
  const inPts = [...route0('in'), v(L * 148, 70, d('in') + 6), v(L * 154, 116, -68), beakerP.clone().add(v(L * 6, 110, 0)), beakerP.clone().add(v(L * 6, 12, 0))];
  const outMid = [...route0('out'), v(L * 166, 98, d('out') + 12), v(L * 176, 128, -78)];
  return {
    L, beakerP, conP, inPts,
    out: {
      prime: [...outMid, v(L * 160, 182, -52), tipP.clone().add(v(0, 60, 0)), tipP.clone().add(v(0, 30, 0))],
      hover: [...outMid, v(L * 150, 192, -40), tip.clone().add(v(0, 85, 0)), tip.clone().add(v(0, 55, 0))],
      final: [...outMid, v(L * 150, 178, -40), tip.clone().add(v(0, 60, 0)), tip.clone().add(v(0, 30, 0))],
    },
  };
}

export function buildLabware(parts) {
  const out = {};
  const reg = (id, obj, name, meta = {}) => { obj.userData.partId = id; obj.traverse(o => { o.userData.partId = id; if (o.isMesh) { o.castShadow = true; } }); out[id] = { id, obj, name, kind: 'labware', frame: null, ...meta }; return obj; };
  // Testing 1: 60mm tube segments as the Function Testing step 1 photo shows them: off the pump nozzle and straight up, with the
  // Barb-To-Male Luer Lock Adapter's barb in the tube and its luer end on top
  const top = {};
  for (let i = 0; i < 4; i++) for (const side of ['in', 'out']) {
    const q = pinWorld(parts, 'pump' + i, side);
    const curve = new THREE.CatmullRomCurve3(segPoints(q, i + side), false, 'centripetal', 0.5);
    const g = new THREE.Group(); g.name = 'Silicone Tubing 1/8" ID x 1/4" OD (60mm)';
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, TUBE_R, 10, false), M.tubing); m.renderOrder = 4; g.add(m);
    const e = curve.getPointAt(1);
    Object.assign(g.userData, { curve, nozzle: q.clone(), top: e.clone() });
    top[i + side] = e.clone().add(v(0, 14, 0));   // where a tube pushed onto the adapter's luer end starts
    reg(`pumpTube${i}${side}`, g, g.name, { bom: 'Silicone Tubing 1/8" ID x 1/4" OD', frame: 'pump' + i });
    reg(`pumpLuer${i}${side}`, place(B.luerMale(), e.clone().add(v(0, 9, 0)), v(0, -1, 0)).rotateY(Math.PI / 2), 'Barb-To-Male Luer Lock Adapter', { bom: 'Luer Lock Male to Barb 1/8" Cat# 51525K143', frame: `pumpTube${i}${side}`, kind: 'hardware' });
  }
  // Testing 4-5: two 38cm tubes with Barb-To-Female Luer Locks on the first pump; the second ends in a Barb-to-Male Luer and a
  // 2" 14 Gauge needle. The needle is held over the beaker while priming, then over the 15mL conical tube and down into it.
  const rig = calRig(0, top);
  reg('calBeaker', place(B.beaker(34, 92, 'beaker of water'), rig.beakerP, v(0, 1, 0)), 'beaker of water');
  { const w = B.liquid(32.2, 55, M.media.clone()); w.position.y += 1.4; out.calBeaker.obj.add(w); }
  reg('calConical', place(B.conical(15), rig.conP, v(0, 1, 0)), '15mL conical tube');
  out.calConical.obj.traverse(m => { if (m.isMesh && m.material === M.capBlue) m.visible = false; });   // cap off: the needle goes into the tube
  { const geo = new THREE.CylinderGeometry(7.3, 7.3, 58, 32); geo.translate(0, 29, 0); const mat = M.media.clone(), w = new THREE.Mesh(geo, mat); w.position.y = 21; w.renderOrder = 2; out.calConical.obj.add(B.staged(w, 'liquid')); out.calConical.obj.userData.liquid = w;
    const tg = new THREE.CylinderGeometry(7.3, 1.0, 19.6, 32); tg.translate(0, 1.4 + 9.8, 0); const tw = new THREE.Mesh(tg, mat); tw.renderOrder = 2; tw.visible = false; out.calConical.obj.add(tw); out.calConical.obj.userData.liquidTip = tw; }
  {
    const a = top['0in'], g = calTube(rig.inPts, 'Silicone Tubing (38cm, no needle)');
    reg('calTubeIn', g, g.name, { bom: 'Silicone Tubing 1/8" ID x 1/4" OD' });
    reg('calLuerF0', place(B.luerFemale(), a.clone().add(v(0, -8, 0)), v(0, 1, 0)), 'Barb-To-Female Luer Lock connector', { bom: 'Luer Lock Female to Barb 1/8" Cat# 51525K293', frame: 'calTubeIn', kind: 'hardware' });
  }
  {
    const a = top['0out'], g = calTube(rig.out.final, 'Silicone Tubing (38cm, with needle)');
    reg('calTubeOut', g, g.name, { bom: 'Silicone Tubing 1/8" ID x 1/4" OD' });
    reg('calLuerF1', place(B.luerFemale(), a.clone().add(v(0, -8, 0)), v(0, 1, 0)), 'Barb-To-Female Luer Lock connector', { bom: 'Luer Lock Female to Barb 1/8" Cat# 51525K293', frame: 'calTubeOut', kind: 'hardware' });
    // the tube's shape for each needle position, sampled at the same number of points so it can be morphed between them
    const curves = {}, ends = {};
    for (const k in rig.out) {
      const c = new THREE.CatmullRomCurve3(rig.out[k], false, 'centripetal', 0.5), e = c.getPointAt(1), d = c.getTangentAt(1).normalize();
      curves[k] = rig.out[k].map(q => q.clone());
      ends[k] = { calLuerM: alongM(e.clone().addScaledVector(d, 9), d.clone().negate()), calNeedle: alongM(e.clone().addScaledVector(d, 9 + 62.4), d.clone().negate()) };
    }
    g.userData.rig = { curves, ends };
    const lm = B.luerMale(); ends.final.calLuerM.decompose(lm.position, lm.quaternion, lm.scale);
    reg('calLuerM', lm, 'Barb-to-Male Luer Lock connector', { bom: 'Luer Lock Male to Barb 1/8" Cat# 51525K143', frame: 'calTubeOut', kind: 'hardware' });
    const n = B.needle(50.8, '2" 14 Gauge Dispensing Needle'); ends.final.calNeedle.decompose(n.position, n.quaternion, n.scale);
    reg('calNeedle', n, n.name, { bom: 'Dispensing Needle 14ga 1.5"', frame: 'calTubeOut', kind: 'hardware' });
    setCalShape(g, curves.prime);
  }
  // Testing 8: 50mL centrifuge tube and a beaker of ice water
  reg('tube50', place(B.conical(50, M.capBlue), v(190, 0, 70), v(0, 1, 0)), '50mL centrifuge tube');
  { const w = B.liquid(13.2, 85, M.media.clone()); w.position.y += 18.5; out.tube50.obj.add(B.staged(w, 'water')); }
  const ice = place(B.beaker(34, 92, 'beaker of ice water'), v(-125, 0, -45), v(0, 1, 0));
  { const w = B.liquid(32.2, 50, M.media.clone()); w.position.y += 1.4; ice.add(w);
    let s = 5; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(11, 9, 11), M.glass); c.position.set((rnd() - 0.5) * 36, 47 + rnd() * 5, (rnd() - 0.5) * 36); c.rotation.set(rnd() * 3, rnd() * 3, 0); ice.add(c); } }
  reg('iceBeaker', ice, 'beaker of ice water');
  // Testing 13: 6cm tubes with a Barb-To-Male Luer Lock on each end, one per edge needle; Luer Lock caps on the free ends
  for (let i = 0; i < 5; i++) {
    const n = parts['needle' + i].obj; const hub = pinWorld(parts, 'needle' + i, 'hub');
    const dir = v(n.position.x - TX, 0, n.position.z - TZ).normalize();
    const pts = [hub.clone().add(v(0, 9, 0)), hub.clone().add(v(0, 18, 0)), hub.clone().addScaledVector(dir, 10).add(v(0, 38, 0)), hub.clone().addScaledVector(dir, 15).add(v(0, 54, 0))];
    const g = tubeMesh(pts, 'Silicone Tubing (6cm)');
    const c = g.userData.curve, e = c.getPointAt(1), d = c.getTangentAt(1);
    reg('ntube' + i, g, g.name, { bom: 'Silicone Tubing 1/8" ID x 1/4" OD', frame: 'needle' + i });
    reg('ntubeLuer' + i + 'a', place(B.luerMale(), hub.clone().add(v(0, 12, 0)), v(0, -1, 0)), 'Barb-To-Male Luer Lock connector', { bom: 'Luer Lock Male to Barb 1/8" Cat# 51525K143', frame: 'ntube' + i, kind: 'hardware' });
    reg('ntubeLuer' + i + 'b', place(B.luerMale(), e.clone().addScaledVector(d, -4), d.clone().negate()), 'Barb-To-Male Luer Lock connector', { bom: 'Luer Lock Male to Barb 1/8" Cat# 51525K143', frame: 'ntube' + i, kind: 'hardware' });
    reg('ncap' + i, place(B.luerCap(), e.clone().addScaledVector(d, 10), d), 'Luer Lock cap', { frame: 'ntube' + i });
    if (i === 0) reg('filter', place(B.syringeFilter(), e.clone().addScaledVector(d, 8), d), '0.22 μm syringe filter', { bom: 'PES 0.22um Syringe Filter', frame: 'ntube0' });
  }
  // Testing 14: aluminum foil with autoclave tape over the tube assembly
  reg('foil', place(B.foilWrap(30, 205), v(TX, 0, TZ), v(0, 1, 0)), 'aluminum foil with autoclave tape', { frame: 'vial' });
  out.foil.obj.position.y = parts.vial.obj.position.y - 2;
  // Testing 15: 10% bleach and sterile distilled water in 15mL conical tubes
  const bl = place(B.conical(15), v(250, 0, 150), v(0, 1, 0)); { const w = B.liquid(7.3, 88, M.media.clone()); w.position.y += 21; bl.add(B.staged(w, 'liquid')); } reg('conBleach', bl, '15mL conical tube (10% bleach)');
  const dw = place(B.conical(15), v(275, 0, 150), v(0, 1, 0)); { const w = B.liquid(7.3, 88, M.media.clone()); w.position.y += 21; dw.add(w); } reg('conWater', dw, '15mL tube (sterile distilled water)');
  // the 12v 5A Power Supply's cable, plugged into the Barrel Jack Connector at the back of Module E
  {
    const pts = [v(60.2, 25.5, -247), v(60.2, 25, -262), v(92, 6, -292), v(205, 4, -262), v(330, 4, -232)];
    const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    const g = new THREE.Group(); g.name = '12v 5A Power Supply cable';
    g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 64, 2.2, 8, false), M.black));
    g.add(B.cyl(5, 16, M.black, 60.2, 25.5, -252, 'z', 16));
    reg('psuCable', g, g.name, { bom: '12v 5A Power Supply' });
  }
  // Module M: clear tape over the magnet face, wrapped once around the module (step 89)
  { const bb = new THREE.Box3().setFromObject(parts.modM.obj), sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    const band = B.tapeBand(sz.x, sz.z, Math.min(14, sz.y * 0.6)); band.position.copy(c); reg('mTape', band, 'clear tape wrapped around Module M', { frame: 'modM', kind: 'consumable' }); }
  for (const id in out) out[id].obj.updateMatrixWorld(true);
  return out;
}

// One loose wire per Wiring Checklist entry, shown on the bench when the manual says to prepare it.
export function buildWireProps(specs) {
  const out = {};
  specs.forEach((w, i) => {
    if (!w.cm) return;
    const ends = w.ends.split('-').map(e => e === 'solder' || e === 'screw' ? 'tinned' : e).join('-');
    const g = B.looseWire(w.cm * 10, w.color, ends, i + 1, { color: w.propColor, bridge: w.route === 'bridge' });
    g.rotation.y = Math.PI / 2;          // lie along z, so a row of props stacks along x
    g.updateMatrixWorld(true);
    g.userData.partId = 'prep:' + w.id; g.traverse(o => o.userData.partId = 'prep:' + w.id);
    out['prep:' + w.id] = { id: 'prep:' + w.id, obj: g, name: g.name, kind: 'consumable', frame: null, bom: 'Silicone Wire' };
  });
  return out;
}

// OpenEvo · Setting Up: the finished machine from the 3D Assembly Manual, taken through every setup step in the official
// documentation (Assembly Manual "Function Testing and Initializing", the V1.1 release README and the OpenEVO Interface Manual)
// by a pair of hands. Steps carry the documents' own words; anything the documents do not say is marked on the step.
import * as THREE from 'three';
import { createScene } from './scene.js';
import { buildAssembly, pinWorld, TX, TZ } from './assembly.js';
import { buildWires } from './wires.js';
import { buildLabware, setCalShape } from './labware.js';
import { M } from './materials.js';
import * as B from './builders.js';
import * as PR from './props.js';
import { buildHand, poseOf, poseInfo, gripLocal, lerpPose } from './hands.js';
import { Director, ease } from './engine.js';
import { makeSteps, CHAPTERS, VIEWS, IMAGES } from './steps.js';
import { createPractice } from './practice/practice.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const QS = new URLSearchParams(location.search);
function updateLayout() { const f = QS.get('layout'); document.body.classList.toggle('mobile', f ? f === 'mobile' : window.innerWidth <= 820); }
updateLayout(); window.addEventListener('resize', updateLayout);
const store = { get(k, d) { try { const v = localStorage.getItem('openevo.setup.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('openevo.setup.' + k, JSON.stringify(v)); } catch {} } };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const chapterOf = id => CHAPTERS.find(c => c.id === id);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// ------------------------------------------------------------------ scene
let dark = store.get('dark', window.matchMedia?.('(prefers-color-scheme: dark)').matches || false);
const S = createScene($('#view'));
S.camera.far = 9000; S.camera.updateProjectionMatrix(); S.controls.maxDistance = 3200;
function applyTheme() { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; S.setTheme(dark); $('[data-tool="theme"]').classList.toggle('on', dark); }
applyTheme();
const root = new THREE.Group(); root.name = 'OpenEvo'; S.scene.add(root);
const ldFill = $('#ldFill'), ldText = $('#ldText');
const { parts, printFrame, prims } = await buildAssembly(root, p => { ldFill.style.width = (p * 60).toFixed(0) + '%'; });
ldText.textContent = 'Building the machine…';

// The machine as it stands at the end of Hardware Mounting (the 3D Assembly Manual model before Function Testing): everything
// built onto the robot, the thermometer needle wired to it, no tubing on the pumps; the moulds and printing accessories put away.
const KEEP = ['robot', 'modA', 'modB', 'modC', 'modD', 'modE', 'modF', 'modG', 'modL', 'modQ', 'modO', 'modN', 'modP', 'rodL', 'rodR',
  'footA0', 'footA1', 'footA2', 'footA3', 'footC0', 'footC1', 'footC2', 'footC3', 'footC4', 'footF0', 'footF1',
  'btnUp', 'btnUpNut', 'btnSel', 'btnSelNut', 'btnDown', 'btnDownNut', 'lcd', 'sdTape', 'sd', 'sdCard', 'fan', 'fanMag', 'heater',
  'thermHeater', 'thermNTC', 'thermRes', 'sealD0', 'sealD1', 'sealD2', 'thermoNeedle', 'needleHdr', 'needleNTC', 'needleRes',
  'pump0', 'pump1', 'pump2', 'pump3', 'converter', 'bus5V', 'busGND', 'bus12V', 'busGND2', 'jack', 'rocker', 'sealE0', 'sealE1',
  'rtc', 'coin', 'mux', 'ledCtl', 'res249', 'stirCtl', 'heaterCtl', 'mega', 'usbTape', 'shield',
  'so53_0', 'sc53_0', 'so53_1', 'sc53_1', 'so54_0', 'sc54_0', 'so54_1', 'sc54_1', 'so55_0', 'sc55_0', 'so55_1', 'sc55_1',
  'so56_0', 'sc56_0', 'so56_1', 'sc56_1', 'so56_2', 'sc56_2', 'so56_3', 'sc56_3', 'so56_4', 'sc56_4',
  'so57_0', 'sc57_0', 'so57_1', 'sc57_1', 'so57_2', 'sc57_2', 'so57_3', 'sc57_3',
  'bs_mux_0', 'bs_mux_1', 'bs_ledCtl_0', 'bs_ledCtl_1', 'bs_ledCtl_2', 'bs_ledCtl_3', 'bs_stirCtl_0', 'bs_stirCtl_1',
  'bs_heaterCtl_0', 'bs_heaterCtl_1', 'bs_heaterCtl_2', 'bs_mega_0', 'bs_mega_1', 'bs_mega_2', 'bs_mega_3',
  'magL0', 'magL1', 'magL2', 'magL3', 'magL4', 'magL5', 'magL6', 'magL7', 'magN0', 'magN1', 'magO0', 'magO1', 'magP0', 'magP1',
  'tsl', 'rtcHdr', 'muxHdr', 'ledHdr', 'ledFem', 'stirTerm', 'tslHdr', 'sealN', 'odLed', 'sealO',
  'sixLed0', 'sixLed1', 'sixLed2', 'sixLed3', 'sixLed4', 'sixLed5', 'sealP', 'vial', 'media', 'stirBar', 'cap',
  'needle0', 'needle1', 'needle2', 'needle3', 'needle4'];
// made states at the end of the build (stage name -> shown), as in the 3D Assembly Manual's last step
const STAGES = {
  fan: { raw: false, trimmed: true }, heater: { raw: false, trimmed: true }, thermHeater: { mark: true, shrinkBig: true },
  thermNTC: { raw: false, prepared: true, shrink: true }, thermRes: { straight: false, bent: true }, thermoNeedle: { seal1: true, seal2: true },
  needleHdr: { shrinkBig: true }, needleNTC: { raw: false, prepared: true, shrink: true }, needleRes: { straight: false, bent: true },
  converter: { raw: false, trimmed: true }, bus5V: { bus: true }, busGND: { bus: true }, bus12V: { bus: true }, busGND2: { bus: true },
  jack: { raw: false, trimmed: true }, ledCtl: { smdR: false }, res249: { straight: false, bent90: false, clipped: true }, tsl: { trace: false },
  odLed: { mark: true, raw: false, cut: true },
  sixLed0: { mark: true, raw: false, cut: true }, sixLed1: { mark: true, raw: false, cut: true }, sixLed2: { mark: true, raw: false, cut: true },
  sixLed3: { mark: true, raw: false, cut: true }, sixLed4: { mark: true, raw: false, cut: true }, sixLed5: { mark: true, raw: false, cut: true },
  cap: { flash: false },
};
const keep = new Set(KEEP);
for (const id in parts) if (!keep.has(id)) { parts[id].obj.visible = false; parts[id].hidden = true; }
for (const id in STAGES) parts[id]?.obj.traverse(o => { const st = o.userData.stage; if (st && st in STAGES[id]) o.visible = STAGES[id][st]; });
for (const id in parts) parts[id].obj.updateMatrixWorld(true);

// wiring, every wire in place
const wires = buildWires(parts, root, { prims, printFrame });
for (const g of wires) { const u = g.userData; u.setTwist(true); u.setMark(true); u.setGrow(1, true); }
const probeWires = wires.filter(g => g.userData.spec.route === 'probe');
const avoidCurves = wires.filter(g => /^pump\d[PN]$/.test(g.userData.spec.id)).map(g => g.userData.curve);

// labware from the 3D Assembly Manual model (tube segments, calibration set-up, test tubes, vial-assembly tubing, foil, PSU cable)
const lab = buildLabware(parts); for (const id in lab) { root.add(lab[id].obj); parts[id] = lab[id]; }
// the foil's autoclave tape is shown only after the foil step applies it ('foilTape' channel)
const foilTape = []; parts.foil.obj.traverse(o => { if (o.userData.stage === 'tape') foilTape.push(o); });
// the power supply as it comes, cable coiled
{ const psu = B.powerSupply(); psu.position.set(250, 0, -330); root.add(psu); parts.kitPSU = { id: 'kitPSU', obj: psu, name: '12v 5A Power Supply', kind: 'electronic', frame: null }; }

// equipment for the setup steps
const add = (id, obj, name, kind = 'labware') => { obj.userData.partId = id; obj.traverse(o => { o.userData.partId = id; if (o.isMesh) o.castShadow = true; }); root.add(obj); parts[id] = { id, obj, name: name || obj.name, kind, frame: null }; return obj; };
const P = { laptop: add('laptop', PR.laptop(), 'laptop', 'tool'), usbA: add('usbA', PR.usbPlugA(), 'USB cable (Type-A end)', 'tool'), usbB: add('usbB', PR.usbPlugB(), 'USB cable (Type-B end)', 'tool'),
  usbCable: add('usbCable', PR.usbCable(), 'USB cable', 'tool'), autoclave: add('autoclave', PR.autoclave(), 'autoclave', 'tool'), hood: add('hood', PR.sterileHood(), 'sterile work area', 'tool'),
  scissors: add('scissors', PR.scissors(), 'scissors', 'tool'), towel: add('towel', PR.twistedTowel(), 'twisted paper towel', 'consumable'), spray: add('spray', PR.sprayBottle(), '70% isopropanol', 'consumable'),
  wipe: add('wipe', PR.wipe(), 'wipe', 'consumable'), plate: add('plate', PR.petriDish()), micro: add('micro', PR.microTube()), pipette: add('pipette', PR.micropipette(), 'micropipette', 'tool'),
  vortex: add('vortex', PR.vortex(), 'vortex mixer', 'tool'), reader: add('reader', PR.sdAdapterReader(), 'USB microSD card reader', 'tool'),
  coil: add('coil', B.tubingCoil(), 'Silicone Tubing 1/8" ID x 1/4" OD'), foilRoll: add('foilRoll', B.foilRoll(), 'aluminum foil', 'consumable'),
  tapeRoll: add('tapeRoll', B.autoclaveTapeRoll(), 'autoclave tape', 'consumable'), bleach: add('bleach', B.bleachBottle(), 'household bleach', 'consumable'),
  mediaBottle: add('mediaBottle', B.mediaBottle(), 'microbial media'), waterBottle: add('waterBottle', B.mediaBottle(), 'sterile distilled water') };
P.waterBottle.traverse(o => { if (o.isMesh && o.material === M.media) o.material = M.water; });
const CTX = { parts, wires, lab, props: P, B, M, PR, pinWorld, TX, TZ, THREE, V };

// ------------------------------------------------------------------ hands
const handR = buildHand('R'), handL = buildHand('L');
add('handR', handR, 'right hand', 'hand'); add('handL', handL, 'left hand', 'hand');
const PEOPLE = {
  front: { at: [0, 640], look: [0, -40] }, frontL: { at: [-260, 600], look: [-140, -20] }, frontR: { at: [330, 560], look: [330, -60] },
  right: { at: [520, -60], look: [0, -60] }, back: { at: [40, -680], look: [40, -160] }, left: { at: [-560, -40], look: [0, -40] },
  ac: { at: [1000, 480], look: [1000, -300] }, hood: { at: [1800, 560], look: [1800, -100] },
};
function person(who) { const p = PEOPLE[who] || PEOPLE.front, f = V(p.look[0] - p.at[0], 0, p.look[1] - p.at[1]).normalize(); return { f, right: V(-f.z, 0, f.x), at: V(p.at[0], 0, p.at[1]) }; }
const elbow = (who, side) => { const p = person(who); return p.at.clone().addScaledVector(p.f, 150).addScaledVector(p.right, side === 'R' ? 210 : -210).setY(240); };
const ortho = (v, a) => v.clone().addScaledVector(a, -v.dot(a)).normalize();
function align(a, y, A, F) { const c = V(0, 0, 0).crossVectors(a, y), C = V(0, 0, 0).crossVectors(A, F); return new THREE.Matrix4().makeBasis(A, F, C).multiply(new THREE.Matrix4().makeBasis(a, y, c).transpose()); }
const T4 = v => new THREE.Matrix4().makeTranslation(v.x, v.y, v.z);
const infoCache = new Map();
const pinfo = (side, name) => { const k = side + name; let i = infoCache.get(k); if (!i) infoCache.set(k, i = poseInfo(side, poseOf(name, side))); return i; };
const vec = a => Array.isArray(a) ? V(...a) : a.clone();
// a pinch: the point p between the thumb and index pads; pad = direction from the thumb pad to the index pad; fingers = finger direction
function pinchM(side, pose, p, pad, fingers) {
  const info = pinfo(side, pose), a = info.index.clone().sub(info.thumb).normalize(), y = ortho(V(0, 1, 0), a);
  const A = vec(pad).normalize(), F = ortho(vec(fingers), A);
  return T4(vec(p)).multiply(align(a, y, A, F)).multiply(T4(info.pinch.clone().negate()));
}
// the index fingertip on p, pushing along dir; the thumb side toward thumb
function pressM(side, p, dir, thumb) {
  const info = pinfo(side, 'press'), a = info.indexDir.clone(), y = ortho(V(side === 'R' ? 1 : -1, 0, 0), a);
  const A = vec(dir).normalize();
  return T4(vec(p)).multiply(align(a, y, A, ortho(vec(thumb), A))).multiply(T4(info.indexEnd.clone().negate()));
}
// a whole-hand grasp round a cylinder: its axis along axis, the palm facing palm (from the hand toward the object), centre at p
function graspM(side, p, axis, palm) {
  const g = gripLocal('grip', side), A = vec(axis).normalize(), F = ortho(vec(palm), A).negate();
  // hand-local: x across the palm (the held cylinder's axis), z out of the palm; the fist's centre sits at g
  const m = T4(vec(p)).multiply(align(V(1, 0, 0), V(0, 0, -1), A, F)).multiply(T4(g.clone().negate()));
  return m;
}
// a relaxed hand resting near the person (where a hand comes from and goes back to)
function homeM(side, who) {
  const p = person(who), pos = p.at.clone().addScaledVector(p.f, 300).addScaledVector(p.right, side === 'R' ? 170 : -170).setY(160);
  const fingers = p.f.clone().add(V(0, -0.5, 0)).normalize(), palmDown = V(0, -1, 0);
  return T4(pos).multiply(align(V(0, 1, 0), V(0, 0, 1), fingers, ortho(palmDown, fingers))).multiply(T4(V(0, -60, 0)));
}
const H = { pinchM, pressM, graspM, homeM, person, PEOPLE };

// ------------------------------------------------------------------ director: every moving thing, its starting state
const D = new Director();
const finalW = id => parts[id].obj.matrix.clone();
const reg = (id, init) => { const o = parts[id].obj; o.updateMatrix(); D.add(id, o, init || { frame: null, M: o.matrix.clone(), vis: !parts[id].hidden && o.visible !== false }); };
// things that can move, at their built (or labware) pose; steps.js sets their real starting places
const MOVERS = ['sdCard', 'modQ', 'thermoNeedle', 'needleHdr', 'needleNTC', 'needleRes', 'vial', 'media', 'stirBar', 'cap', 'needle0', 'needle1', 'needle2', 'needle3', 'needle4',
  'pump0', 'pump1', 'pump2', 'pump3', 'kitPSU', 'psuCable', 'rocker'];
for (const id in lab) MOVERS.push(id);
for (const id in P) MOVERS.push(id);
MOVERS.push('handR', 'handL');
// the parts that ride on another part: their pose in that part's frame
const RIDES = { needleHdr: 'thermoNeedle', needleNTC: 'thermoNeedle', needleRes: 'thermoNeedle', media: 'vial', stirBar: 'vial', cap: 'vial',
  needle0: 'cap', needle1: 'cap', needle2: 'cap', needle3: 'cap', needle4: 'cap' };
const relTo = (id, fr) => finalW(fr).invert().multiply(finalW(id));
for (const id of MOVERS) {
  if (!parts[id]) continue;
  const fr = RIDES[id] || (lab[id] && lab[id].frame && parts[lab[id].frame] && MOVERS.includes(lab[id].frame) ? lab[id].frame : null);
  if (fr) reg(id, { frame: fr, M: relTo(id, fr), vis: true }); else reg(id);
}
D.objs.psuCable.init.vis = false;
for (const id of ['handR', 'handL']) D.objs[id].init = { frame: null, M: homeM(id === 'handR' ? 'R' : 'L', 'front'), vis: false };

// ------------------------------------------------------------------ steps
const imgs = {};
const IMG_BASE = new URL('../img/', import.meta.url).href;
await Promise.all(Object.entries(IMAGES).map(([k, f]) => new Promise(res => { const im = new Image(); im.onload = () => { imgs[k] = im; res(); }; im.onerror = () => res(); im.src = IMG_BASE + f; })));
ldFill.style.width = '80%';
const STEPS = makeSteps({ ...CTX, D, H, finalW, relTo, homeM, person, setCalShape });
const tl = { steps: [], total: 0 };
{
  let T = 0;
  for (const s of STEPS) {
    const k = mkApi(T);
    s.act?.(k);
    s.ev = k.ev.sort((a, b) => a.t - b.t);
    s.t0 = T; s.dur = Math.max(s.dur || 0, k.end + (s.tail ?? 0.8), 3);
    tl.steps.push(s); T += s.dur;
  }
  tl.total = T;
  D.finalize();
  tl.stepAt = time => { let k = 0; for (let i = 0; i < tl.steps.length; i++) if (time >= tl.steps[i].t0 - 1e-6) k = i; return k; };
}
// the step-local API handed to each step's act(k): times are seconds from the step's start
function mkApi(T0) {
  const k = {
    T0, end: 0, ev: [],     // ev: the hand actions (grab, drop, tap, laptop click) and switched channels, for Practice mode
    mark(t) { k.end = Math.max(k.end, t); return t; },
    move(id, a, b, to, opts) { D.move(id, T0 + a, T0 + b, to, opts); k.mark(b); return b; },
    show(id, a, to) { D.show(id, T0 + a, to); k.mark(a); },
    hide(id, a) { D.hide(id, T0 + a); k.mark(a); },
    set(ch, a, b, v) { D.set(ch, T0 + a, T0 + b, v); k.mark(b); k.ev.push({ kind: 'set', t: a, t1: b, ch, v }); },
    state(id, a) { return D.stateAt(id, T0 + a); },
    pose(side, a, name, dur = 0.35) { D.set('pose' + side, T0 + a, T0 + a + dur, name); k.mark(a + dur); },
    lcd(a, lines) { D.set('lcd', T0 + a, T0 + a, lines); },
    screen(a, key) { D.set('screen', T0 + a, T0 + a, key); },
    who(a, side, w) { D.set('who' + side, T0 + a, T0 + a, w); },
  };
  return k;
}
// finger poses blend: channel value is a pose name, set at time t with a blend duration
const poseKeys = { R: [], L: [] };
for (const side of ['R', 'L']) { const c = D.chan['pose' + side]; if (c) for (const kk of c.keys) poseKeys[side].push({ t: kk.t0, dur: Math.max(0.05, kk.t1 - kk.t0), pose: kk.v }); }
function poseAt(side, t) {
  let pose = poseOf('relax', side);
  for (const k of poseKeys[side]) { if (t < k.t) break; pose = lerpPose(pose, poseOf(k.pose, side), ease(clamp((t - k.t) / k.dur, 0, 1))); }
  return pose;
}

// ------------------------------------------------------------------ live effects: LCD, laptop screen, liquids, probe cable, USB cable
const lcd = parts.lcd.obj.userData;
let lastLcd = '';
function setLcd(lines) { const on = !!lines, key = on ? lines.join('|') : 'off'; if (key === lastLcd) return; lastLcd = key; lcd.setText(on ? lines : ['', '', '', ''], on); }
const laptop = P.laptop.userData; let lastScreen = null;
function setScreen(key) { if (key === lastScreen) return; lastScreen = key; laptop.setScreen(key ? imgs[key] || null : null); }
// liquids: the vial's liquid (water for the heater test, media for the culture), the calibration tube, the beaker, bleach/water tubes
const vialLiquid = parts.media.obj, vialMat = M.media.clone(); vialLiquid.traverse(o => { if (o.isMesh) o.material = vialMat; });
const WATER_COL = new THREE.Color('#dbe9f7'), MEDIA_COL = new THREE.Color('#f3dd92');
const slugMat = new THREE.MeshStandardMaterial({ color: '#cfe6ff', emissive: '#7fb8ff', emissiveIntensity: 0.25, roughness: 0.2 });
const slugs = []; for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(2.3, 12, 8), slugMat); m.visible = false; root.add(m); slugs.push(m); }
// the thermometer needle's cable: plugged onto the needle's header (following the needle) or unplugged and laid back
const I4 = new THREE.Matrix4();
let probeKey = '';
const HDR_REST = (() => { const m = parts.needleHdr.obj.matrixWorld.clone(); const p = V(-30, 95, -120); const q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2); return new THREE.Matrix4().compose(p, q, V(1, 1, 1)); })();
function updateProbe(mode, W) {
  const Mh = mode === 'rest' ? HDR_REST : (W.needleHdr || null); if (!Mh) return false;
  const key = mode + Mh.elements.map(x => x.toFixed(1)).join(','); if (key === probeKey) return false; probeKey = key;
  wires.retargetProbe(Mh, I4, avoidCurves); return true;
}
// USB cable between its two plugs
function updateUsb(W) {
  const a = W.usbA, b = W.usbB; P.usbCable.visible = !!(a && b); if (!a || !b) return false;
  const ta = P.usbA.userData.tail.clone().applyMatrix4(a), tb = P.usbB.userData.tail.clone().applyMatrix4(b);
  const da = V(0, 0, -1).transformDirection(a), db = V(0, 0, -1).transformDirection(b);
  P.usbCable.matrix.identity(); return P.usbCable.userData.update(ta, da, tb, db, 60);
}

// ------------------------------------------------------------------ UI
let t = 0, playing = false, speed = 1, stopAt = null, stopCb = null, lastStep = -1, userCam = false, orbitAng = 0, camTween = null;
let mode = 'watch', practice = null;      // 'watch' plays the timeline; 'practice' gates it on the learner's actions (practice.js)
const tools = { labels: true, xray: false, wires: true, rotate: false, hands: true };
// In Practice a click is how the learner acts, so only a real drag or a zoom takes the camera over (see the canvas listeners)
let ctlPending = false;
S.controls.addEventListener('start', () => { if (mode === 'practice') { ctlPending = true; return; } userCam = true; camTween = null; });
S.controls.addEventListener('end', () => { ctlPending = false; });
const stepCard = $('#stepCard'), stepList = $('#stepList'), track = $('#tlTrack'), fill = $('#tlFill'), timeline = $('#timeline'), tlHover = $('#tlHover');
const KIND_COL = { printed: '#334155', electronic: '#2563eb', hardware: '#94a3b8', consumable: '#d97706', labware: '#0d9488', material: '#d97706', tool: '#dc2626' };
const paras = text => esc(text).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
const ICON_BOOK = '<svg viewBox="0 0 24 24"><path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v16H5.5A1.5 1.5 0 0 0 4 20.5zM4 20.5A1.5 1.5 0 0 0 5.5 22H20v-3"/></svg>';
const ICON_WARN = '<svg viewBox="0 0 24 24"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17v.5"/></svg>';
const ICON_INFO = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>';
function buildStepList() {
  let html = '', lastCh = null;
  tl.steps.forEach((s, i) => {
    if (s.ch !== lastCh) { const c = chapterOf(s.ch); html += `<li class="chap" style="--c:${c.color}">${esc(c.name)}</li>`; lastCh = s.ch; }
    html += `<li class="s" data-i="${i}"><span class="n">${i + 1}</span><span>${esc(s.title)}</span>${s.src?.length ? `<span class="m">${esc(s.tag || 'manual')}</span>` : ''}</li>`;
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

// the documents' text for a step (quotes, disagreements, figures, gaps, safety, notes): shared by Watch and Practice
function docsHtml(s) {
  const src = (s.src || []).map(q => `<div class="mq"><div class="mq-h">${ICON_BOOK}${esc(q.ref)}</div><div class="manual-text">${q.html || paras(q.text)}</div></div>`).join('');
  const conflicts = (s.conflict || []).map(x => `<div class="callout warn">${ICON_WARN}<div><b>The documents disagree.</b> ${x}</div></div>`).join('');
  const notIn = (s.notIn || []).map(x => `<li>${x}</li>`).join('');
  const figs = (s.figs || []).filter(f => imgs[f.img]).map(f => `<figure class="fig"><img src="${IMG_BASE + IMAGES[f.img]}" alt="${esc(f.cap)}" loading="lazy"><figcaption>${esc(f.cap)}</figcaption></figure>`).join('');
  return `${src}
    ${conflicts}
    ${figs}
    ${notIn ? `<div class="notin-box"><div class="notin">Not in the documentation</div><ul>${notIn}</ul></div>` : ''}
    ${s.safety ? `<div class="callout warn">${ICON_WARN}<div>${s.safety}</div></div>` : ''}
    ${s.note ? `<div class="callout tip">${ICON_INFO}<div>${s.note}</div></div>` : ''}`;
}
function renderCard(k) {
  const s = tl.steps[k], c = chapterOf(s.ch);
  stepCard.innerHTML = `
    <div class="meta"><span class="chip" style="--c:${c.color}">${esc(c.name)}</span><span class="stepno">${k + 1} / ${tl.steps.length}</span></div>
    <h2>${esc(s.title)}</h2>
    ${s.lead ? `<p class="lead">${s.lead}</p>` : ''}
    ${docsHtml(s)}
    <div class="nav2"><button data-nav="prev" ${k === 0 ? 'disabled' : ''}>← Previous</button><button data-nav="next" class="primary" ${k === tl.steps.length - 1 ? 'disabled' : ''}>Next step →</button></div>`;
  stepCard.querySelector('[data-nav="prev"]').addEventListener('click', prevStep);
  stepCard.querySelector('[data-nav="next"]').addEventListener('click', nextStep);
  stepCard.querySelectorAll('figure img').forEach(im => im.addEventListener('click', () => openLightbox(im.src, im.alt)));
  stepList.querySelectorAll('li.s').forEach(li => { const i = +li.dataset.i; li.classList.toggle('cur', i === k); li.classList.toggle('done', i < k); });
  const box = stepCard.closest('.tab'); if (box.scrollTop > 40) box.scrollTo({ top: 0, behavior: 'smooth' });
  $('#tpChapter').textContent = c.name; $('#tpChapter').style.setProperty('--c', c.color); $('#tpTitle').textContent = s.title;
  try { history.replaceState(null, '', location.pathname + location.search + '#' + s.id); } catch {}
}
function openLightbox(src, alt) { const lb = $('#lightbox'); lb.querySelector('img').src = src; lb.querySelector('img').alt = alt; lb.querySelector('p').textContent = alt; lb.hidden = false; }
$('#lightbox').addEventListener('click', () => { $('#lightbox').hidden = true; });
function setTime(x) { t = clamp(x, 0, tl.total); }
function goStep(k, play = true) {
  k = clamp(k, 0, tl.steps.length - 1); const s = tl.steps[k];
  setTime(s.t0 + 0.001); userCam = false; camTween = null;
  if (play) { playing = true; stopAt = s.t0 + s.dur - 0.05; } else { playing = false; stopAt = null; }
  syncPlay();
}
function nextStep() { goStep(tl.stepAt(t) + 1, true); }
function prevStep() { const k = tl.stepAt(t), s = tl.steps[k]; goStep(t - s.t0 > 1.2 && !playing ? k : k - 1, true); }
function togglePlay() { if (playing) playing = false; else { if (t >= tl.total - 0.05) setTime(0); const k = tl.stepAt(t), s = tl.steps[k]; if (t >= s.t0 + s.dur - 0.1) { goStep(k + 1, true); return; } playing = true; stopAt = s.t0 + s.dur - 0.05; userCam = false; } syncPlay(); }
function syncPlay() { document.body.classList.toggle('playing', playing); $('#btnPlay').setAttribute('aria-label', playing ? 'Pause' : 'Play'); }
$('#btnPlay').addEventListener('click', togglePlay); $('#btnNext').addEventListener('click', nextStep); $('#btnPrev').addEventListener('click', prevStep);
$$('.tp-speed button').forEach(b => b.addEventListener('click', () => { speed = +b.dataset.speed; $$('.tp-speed button').forEach(x => x.classList.toggle('on', x === b)); }));
function showTab(name) {
  $$('.tabs button').forEach(x => x.classList.toggle('active', x.dataset.tab === name)); $$('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === name));
  if (name === 'steps' && mode !== 'watch') setMode('watch'); else if (name === 'practice' && mode !== 'practice') setMode('practice');
  if (document.body.classList.contains('sheet-min')) { document.body.classList.remove('sheet-min'); setTimeout(() => { S.resize(); layoutFill(); }, 320); }
}
$$('.tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
function setMode(m) {
  if (m === mode) return; mode = m; playing = false; stopAt = null; stopCb = null; syncPlay();
  document.body.classList.toggle('practice', mode === 'practice'); lastScreen = undefined;
  if (mode === 'practice') practice.enter(tl.stepAt(t)); else { practice.leave(); goStep(tl.stepAt(t), false); }
  setTimeout(() => { S.resize(); layoutFill(); }, 30);
}
$('.sheet-handle').addEventListener('click', () => { document.body.classList.toggle('sheet-min'); setTimeout(() => { S.resize(); layoutFill(); }, 320); });
function setTool(name, on) {
  tools[name] = on ?? !tools[name];
  $(`[data-tool="${name}"]`)?.classList.toggle('on', !!tools[name]);
  if (name === 'xray') { M.pla.transparent = tools.xray; M.pla.opacity = tools.xray ? 0.14 : 1; M.pla.depthWrite = !tools.xray; M.pla.needsUpdate = true; M.plaEdge.opacity = tools.xray ? 0.55 : 0.42; }
  if (name === 'labels') labelsEl.style.display = tools.labels ? '' : 'none';
  if (name === 'wires') for (const g of wires) g.visible = tools.wires;
  shadowKick = 2;
}
$$('.toolbar button').forEach(b => b.addEventListener('click', () => {
  const n = b.dataset.tool;
  if (n === 'theme') { dark = !dark; store.set('dark', dark); applyTheme(); return; }
  if (n === 'fullscreen') { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); return; }
  if (n === 'camera') { userCam = false; camTween = null; return; }
  setTool(n);
}));
window.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea, select, [contenteditable]') || e.target.closest?.('#lapScreen')) return;
  const k = e.key.toLowerCase();
  if (mode === 'practice' && [' ', 'arrowright', 'arrowleft'].includes(k)) { if (k === ' ') e.preventDefault(); return; }
  if (k === ' ') { togglePlay(); e.preventDefault(); } else if (k === 'arrowright') nextStep(); else if (k === 'arrowleft') prevStep();
  else if (k === 'l') setTool('labels'); else if (k === 'x') setTool('xray'); else if (k === 'w') setTool('wires'); else if (k === 'h') setTool('hands');
  else if (k === 'r') { userCam = false; camTween = null; } else if (k === 'f') $('[data-tool="fullscreen"]').click();
  else if (k === 'escape') $('#lightbox').hidden = true;
});

// picking: hover names the part under the pointer
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), canvas = $('#view'), tip = $('#tooltip');
function pick(e) {
  const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, S.camera);
  for (const h of ray.intersectObject(root, true)) {
    let vis = true; for (let q = h.object; q; q = q.parent) if (!q.visible) { vis = false; break; }
    if (!vis) continue;
    let id = null; for (let q = h.object; q && !id; q = q.parent) id = q.userData.partId;   // merged meshes carry no id: their part group does
    if (id && parts[id]?.kind !== 'hand' && !String(id).startsWith('wire:')) return id;
    if (id && String(id).startsWith('wire:')) return id;
  }
  return null;
}
let hoverT = 0;
canvas.addEventListener('pointermove', e => {
  if (e.buttons || performance.now() - hoverT < 60) return; hoverT = performance.now();
  const id = pick(e); canvas.style.cursor = id ? 'pointer' : '';
  if (id) { let label; if (String(id).startsWith('wire:')) { const g = wires.find(w => w.userData.partId === id); label = g ? `${g.userData.spec.color} wire` : 'wire'; } else label = parts[id].manualName || parts[id].name;
    tip.textContent = label; tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; tip.style.opacity = 1; }
  else tip.style.opacity = 0;
});
canvas.addEventListener('pointerleave', () => { tip.style.opacity = 0; });
// a click (not an orbit drag) on the 3D view goes to Practice mode
let downAt = null;
canvas.addEventListener('pointerdown', e => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', e => {
  const d = downAt; downAt = null; if (!d || mode !== 'practice') return;
  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7 && performance.now() - d.t < 700) practice.click(e);
});
canvas.addEventListener('pointermove', e => { if (ctlPending && downAt && e.buttons && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) >= 7) { userCam = true; camTween = null; ctlPending = false; } });
canvas.addEventListener('wheel', () => { if (mode === 'practice') { userCam = true; camTween = null; } }, { passive: true });

// labels: per step, [{ id | p: [x,y,z], text }]
const labelsEl = $('#labels'); const labelPool = [];
function updateLabels(k, local) {
  const s = tl.steps[k], list = [];
  if (tools.labels && s.labels) for (const L of s.labels) {
    if (L.from != null && local < L.from) continue; if (L.to != null && local > L.to) continue;
    if (L.id) { const o = parts[L.id]?.obj; if (!o || !o.visible) continue; o.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(o); if (bb.isEmpty()) continue; list.push([L.at ? V(...L.at).applyMatrix4(o.matrixWorld) : V((bb.min.x + bb.max.x) / 2, bb.max.y + 6, (bb.min.z + bb.max.z) / 2), L.text, parts[L.id].kind]); }
    else list.push([V(...L.p), L.text, 'labware']);
  }
  const W = labelsEl.clientWidth, Hh = labelsEl.clientHeight;
  while (labelPool.length < list.length) { const d = document.createElement('div'); d.className = 'lbl'; d.innerHTML = '<i></i><span></span>'; labelsEl.appendChild(d); labelPool.push(d); }
  const placed = [];
  labelPool.forEach((d, i) => {
    if (i >= list.length) { d.style.opacity = 0; return; }
    const [p, text, kind] = list[i]; const v = p.clone().project(S.camera);
    if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { d.style.opacity = 0; return; }
    const x = (v.x + 1) / 2 * W; let y = (1 - v.y) / 2 * Hh - 16; const w = text.length * 6.6 + 30, h = 25;
    for (let pass = 0; pass < 6; pass++) { let hit = false; for (const r of placed) if (Math.abs(r.x - x) < (r.w + w) / 2 && Math.abs(r.y - y) < h) { y = r.y - h; hit = true; } if (!hit) break; }
    placed.push({ x, y, w });
    d.querySelector('span').textContent = text; d.style.opacity = 1;
    d.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    d.querySelector('i').style.background = KIND_COL[kind] || 'var(--accent)';
  });
}

// ------------------------------------------------------------------ camera: each step's view, eased from the previous one; cams = [[t, view]]
const viewOf = v => typeof v === 'string' ? VIEWS[v] : v;
function camFor(k, local) {
  const s = tl.steps[k], prev = tl.steps[k - 1];
  const lastOf = st => st ? (st.cams ? st.cams[st.cams.length - 1][1] : st.cam) : null;
  const ease1 = mode === 'practice' || playing;   // paused in Watch: show the view itself, not the move into it
  let A = viewOf(lastOf(prev) || s.cam), Bv = viewOf(s.cam), u = ease1 ? clamp(local / 1.6, 0, 1) : 1;
  if (s.cams) for (const [tt, n] of s.cams) if (local >= tt) { A = Bv; Bv = viewOf(n); u = ease1 ? clamp((local - tt) / 1.6, 0, 1) : 1; }
  const e = ease(u), pos = V(...A[0]).lerp(V(...Bv[0]), e), tgt = V(...A[1]).lerp(V(...Bv[1]), e);
  const far = V(...A[1]).distanceTo(V(...Bv[1])) > 400;     // moving between work places: rise a little on the way
  if (far && u > 0 && u < 1) pos.y += Math.sin(Math.PI * u) * 180;
  const asp = S.camera.aspect, fit = asp < 1.3 ? Math.min(2.2, 1.3 / asp) : 1;   // narrow (portrait) screens: step back so the same width stays in view
  if (fit > 1) pos.sub(tgt).multiplyScalar(fit).add(tgt);
  return { pos, tgt };
}

// ------------------------------------------------------------------ frame
const clock = new THREE.Clock(), head = $('#tlHead');
S.renderer.shadowMap.autoUpdate = false; let shadowKick = 3;
const keyOff = S.lights.key.position.clone().sub(S.lights.key.target.position);
const _inv = new THREE.Matrix4();
function frameBody(rawDt, noRender = false) {
  const dt = Math.min(0.05, rawDt);
  if (playing) {
    t += dt * (mode === 'practice' ? 1 : speed);
    if (stopAt != null && t >= stopAt) { t = stopAt; playing = false; stopAt = null; syncPlay(); const cb = stopCb; stopCb = null; cb?.(); }
    if (t >= tl.total) { t = tl.total; playing = false; syncPlay(); }
  }
  const k = tl.stepAt(t), s = tl.steps[k], local = t - s.t0;
  if (k !== lastStep) { renderCard(k); lastStep = k; if (!scrubbing) userCam = false; camTween = null; shadowKick = 3; }
  // scene state
  const W = D.evaluate(t);
  let moving = false;
  for (const id in W) {
    const o = D.objs[id].obj, m = W[id];
    if (!m) { if (o.visible) { o.visible = false; moving = true; } continue; }
    if (!o.visible) { o.visible = true; moving = true; }
    if (!o.matrix.equals(m)) { o.matrix.copy(m); o.matrixWorldNeedsUpdate = true; moving = true; }
  }
  // hands: finger pose, forearm toward the person
  for (const side of ['R', 'L']) {
    const o = parts['hand' + side].obj; if (!tools.hands || (mode === 'practice' && practice?.hideHands())) { o.visible = false; continue; }
    if (!o.visible) continue;
    o.userData.setPose(poseAt(side, t));
    const who = D.value('who' + side, t) || s.person || 'front';
    _inv.copy(o.matrix).invert(); o.userData.aimArm(elbow(who, side).applyMatrix4(_inv));
  }
  // running pumps shake on their mounts; the stir bar spins while stirring
  const pv = name => { const v = D.value(name, t); return mode === 'practice' && practice ? practice.channel(name, v, t) : v; };
  const run = pv('pumpRun');
  if (run != null && run >= 0) { const o = parts['pump' + run].obj; o.matrix.elements[12] += Math.sin(performance.now() * 0.09) * 0.25; o.matrixWorldNeedsUpdate = true; moving = true; }
  if (pv('stir')) { const o = parts.stirBar.obj; const r = new THREE.Matrix4().makeRotationY(t * 9); const c = V(0, 0, 0).setFromMatrixPosition(o.matrix); o.matrix.multiply(r); o.matrixWorldNeedsUpdate = true; moving = true; }
  // the vial's liquid: water or media, filled to a fraction
  const vl = D.value('vialLiquid', t) || 'water', vf = D.value('vialFill', t) ?? 0;
  vialMat.color.copy(vl === 'media' ? MEDIA_COL : WATER_COL); vialMat.opacity = vl === 'media' ? 0.55 + 0.25 * (D.value('turbid', t) || 0) : 0.32;
  if (parts.media.obj.visible) { const f = Math.max(0.001, vf); parts.media.obj.matrix.multiply(new THREE.Matrix4().makeTranslation(0, -23 * (1 - f), 0)).multiply(new THREE.Matrix4().makeScale(1, f, 1)); if (vf < 0.002) parts.media.obj.visible = false; }
  // other liquids (calibration conical tube etc.): channel 'lvl:<id>' scales the part's liquid
  for (const id of ['calConical']) { const w = parts[id]?.obj.userData.liquid; if (w) { const f = pv('lvl:' + id) ?? 0; w.visible = f > 0.01 && parts[id].obj.visible; w.scale.y = Math.max(0.01, f); } }
  // water moving through the calibration tubes while the pump runs
  let si = 0; const flow = pv('flow');
  if (flow) for (const id of flow.split(',')) { const tube = parts[id]?.obj; if (!tube || !tube.visible) continue; const c = tube.userData.curve, dir = id === 'calTubeIn' ? -1 : 1;
    for (let j = 0; j < 5 && si < slugs.length; j++) { const uu = ((t * 0.22 + j / 5) % 1), u2 = dir < 0 ? 1 - uu : uu; slugs[si].position.copy(c.getPointAt(u2)).applyMatrix4(tube.matrixWorld); slugs[si].visible = true; si++; } }
  for (; si < slugs.length; si++) slugs[si].visible = false;
  // the calibration needle tube's shape follows the needle's position ('calShape' channel picks the prepared shape)
  const cs = D.value('calShape', t); if (cs && cs !== lastCalShape) { lastCalShape = cs; const g = parts.calTubeOut.obj; setCalShape(g, g.userData.rig.curves[cs]); moving = true; }
  // power LED / LCD / laptop / autoclave display
  setLcd(pv('lcd') || null);
  if (mode === 'practice') { if (lastScreen !== '#live') { lastScreen = '#live'; laptop.setScreen(null); } } else setScreen(D.value('screen', t) || null);
  P.autoclave.userData.setDisplay(D.value('acDisplay', t) || '');
  { const c = P.mediaBottle.children[2]; if (c) c.visible = !D.value('mediaOpen', t); }   // the media bottle's cap, off while pouring
  { const on = !!D.value('foilTape', t); for (const o of foilTape) o.visible = on; }       // the autoclave tape, on once applied
  { const a = D.value('acDoor', t) ?? 0; P.autoclave.userData.door.rotation.y = -a * 1.9; }
  { const a = D.value('lid', t) ?? 1; P.laptop.userData.lid.rotation.x = (a * -18 + (1 - a) * 88) * Math.PI / 180; }
  if (updateProbe(D.value('probe', t) || 'needle', W)) moving = true;
  if (updateUsb(W)) moving = true;
  for (const g of wires) if (g.visible !== tools.wires && g.userData.f > 0) g.visible = tools.wires;
  // camera
  const now = performance.now();
  if (camTween) { const u = clamp((now - camTween.s) / camTween.d, 0, 1), e = u * u * (3 - 2 * u); S.camera.position.lerpVectors(camTween.p0, camTween.p1, e); S.controls.target.lerpVectors(camTween.t0, camTween.t1, e); if (u >= 1) camTween = null; }
  else if (!userCam) { const cam = mode === 'practice' && practice?.active ? practice.camera(k, local, camFor) : camFor(k, local); if (tools.rotate) orbitAng += dt * 0.12; else orbitAng *= 0.96; const off = cam.pos.clone().sub(cam.tgt).applyAxisAngle(UP, orbitAng); S.camera.position.copy(cam.tgt).add(off); S.controls.target.copy(cam.tgt); }
  else if (tools.rotate) { const off = S.camera.position.clone().sub(S.controls.target).applyAxisAngle(UP, dt * 0.12); S.camera.position.copy(S.controls.target).add(off); }
  S.controls.update();
  // the key light (and its shadow) follows the place being looked at
  { const tg = S.controls.target.clone().setY(0); S.lights.key.target.position.copy(tg); S.lights.key.position.copy(tg).add(keyOff); S.lights.key.target.updateMatrixWorld(); }
  if (moving || shadowKick > 0 || playing) { S.renderer.shadowMap.needsUpdate = true; shadowKick = Math.max(0, shadowKick - 1); }
  updateLabels(k, local);
  if (practice) practice.frame(t, W, k, dt);
  const pct = t / tl.total * 100; head.style.left = pct + '%'; fill.style.width = pct + '%';
  $('#tpTime').textContent = `${fmtTime(t)} / ${fmtTime(tl.total)}`;
  if (!noRender) S.renderer.render(S.scene, S.camera);
}
let lastCalShape = null;
function frame() { frameBody(clock.getDelta()); requestAnimationFrame(frame); }

buildStepList(); buildTimeline();
// Practice tab (practice/practice.js): reuses this timeline, gated on the learner's actions; loads its modules on first use
practice = createPractice({
  THREE, S, root, parts, P, D, tl, wires, imgs, IMAGES, IMG_BASE, chapterOf, esc, docsHtml, openLightbox, $, store, canvas, pick,
  get t() { return t; }, setTime: x => setTime(x),
  play(to, cb) { playing = true; stopAt = to; stopCb = cb || null; syncPlay(); },
  hold() { playing = false; stopAt = null; stopCb = null; syncPlay(); },
  setUserCam(v) { userCam = !!v; camTween = null; },
});
{ const k = Math.max(0, tl.steps.findIndex(s => s.id === (location.hash || '').slice(1))); setTime(tl.steps[k].t0 + 0.001); }
window.addEventListener('hashchange', () => { if (mode === 'practice') return; const k = tl.steps.findIndex(s => s.id === location.hash.slice(1)); if (k >= 0 && k !== tl.stepAt(t)) goStep(k, false); });
ldFill.style.width = '100%';
frameBody(0.016);
setTimeout(() => { $('#loader').classList.add('done'); document.body.classList.add('ready'); }, 120);
requestAnimationFrame(frame);

// dev helpers (used only with the local dev server, tools/devserver.py): render the view to work/shots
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
  for (let i = 0; i < (opts.n || 30); i++) frameBody(0.02, true);
  if (opts.cam) { S.camera.position.set(...opts.cam[0]); S.controls.target.set(...opts.cam[1]); S.camera.lookAt(...opts.cam[1]); }
  return capture(name, opts.w || 1600, opts.h || 1000);
}
function scan(step = 0.25) { const errs = []; const t0 = t; for (let x = 0; x <= tl.total; x += step) { try { setTime(x); frameBody(step, true); } catch (e) { errs.push([x.toFixed(1), tl.steps[tl.stepAt(x)].id, String(e), e.stack?.split('\n')[1]]); if (errs.length > 5) break; } } setTime(t0); return errs; }
window.setup = { scan, shot, capture, parts, D, tl, wires, setTime: x => setTime(x), goStep, frameBody, get t() { return t; }, S, THREE, practice, showTab };

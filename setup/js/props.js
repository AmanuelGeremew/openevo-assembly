// Bench equipment the setup steps use that the 3D Assembly Manual model does not have: a laptop with a live screen, the USB
// cable, an autoclave, a sterile work area, scissors, a paper towel, a spray bottle and culture labware. Units: mm, +y up.
// These are generic shapes (no brand or model): the documentation names what is used, not which make.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { M } from './materials.js';
import * as B from './builders.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const V2 = (x, y) => new THREE.Vector2(x, y);
const std = (color, roughness = 0.6, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const P = {
  laptop: std('#3b4048', 0.45, 0.6), laptopDark: std('#1d2026', 0.5, 0.3), key: std('#22252b', 0.6, 0.1),
  steelBrushed: std('#d5d8dc', 0.35, 0.9), panel: std('#2b3440', 0.4, 0.2), cream: std('#e9e6dd', 0.55, 0.05),
  usb: std('#202226', 0.5, 0.1), usbMetal: std('#c9ccd1', 0.3, 1.0), hoodGlass: new THREE.MeshPhysicalMaterial({ color: '#cfe3f3', roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false }),
  hoodBody: std('#e8eaed', 0.5, 0.1), towel: std('#f4f1ea', 0.95, 0), sprayBody: new THREE.MeshPhysicalMaterial({ color: '#f5f8fb', roughness: 0.3, transparent: true, opacity: 0.55, depthWrite: false }),
  sprayHead: std('#f2f2f2', 0.5), agar: new THREE.MeshPhysicalMaterial({ color: '#d9b56a', roughness: 0.3, transparent: true, opacity: 0.85 }), colony: std('#f3ead2', 0.5),
  pipette: std('#f0f2f4', 0.5), pipetteDark: std('#5b6573', 0.5), orange: std('#e8862b', 0.5), red: std('#d23b30', 0.5), green: std('#2f9e55', 0.5),
};
function mesh(geo, mat) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; return m; }
function rbox(w, h, d, r, mat, x = 0, y = 0, z = 0) { const m = mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat); m.position.set(x, y, z); return m; }
function group(name, ...kids) { const g = new THREE.Group(); g.name = name; kids.forEach(k => g.add(k)); return g; }
const box = B.box, cyl = B.cyl;

// ---------------------------------------------------------------- laptop: base on the table, lid open toward the person (+z)
// Screen: a 1440x900 canvas; userData.setScreen(image|canvas|null) draws it (letterboxed), userData.screenNode for focus.
export const SCREEN_W = 1440, SCREEN_H = 900;
export function laptop() {
  const g = group('laptop');
  const W = 330, D = 225, H = 16;
  g.add(rbox(W, H, D, 4, P.laptop, 0, H / 2, 0));
  g.add(box(W - 40, 0.6, 105, P.laptopDark, 0, H + 0.3, -32));                  // keyboard well
  for (let r = 0; r < 5; r++) for (let c = 0; c < 14; c++) g.add(box(16.5, 1.2, 15, P.key, -125 + c * 19.2, H + 0.9, -75 + r * 19));
  g.add(box(105, 0.5, 66, P.laptopDark, 0, H + 0.25, 62));                     // trackpad
  // USB-A port on the left side, SD reader slot on the right side
  g.add(box(1.2, 5.5, 13, std('#0a0b0d', 0.6), -W / 2 - 0.4, 8, 40));
  g.userData.usbPort = V(-W / 2 - 1, 8, 40);        // in the laptop's frame; the plug enters along +x
  // lid, hinged at the back edge
  const lid = new THREE.Group(); lid.position.set(0, H, -D / 2 + 4); g.add(lid);
  const LH = 215;
  lid.add(rbox(W, LH, 7, 4, P.laptop, 0, LH / 2, -3.5));
  lid.add(box(W - 14, LH - 14, 0.6, std('#0b0c0f', 0.3), 0, LH / 2 + 2, 0.2));
  const cv = document.createElement('canvas'); cv.width = SCREEN_W; cv.height = SCREEN_H;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const smat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const sw = W - 26, sh = sw * SCREEN_H / SCREEN_W;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), smat); scr.position.set(0, LH / 2 + 4, 0.6); lid.add(scr);
  lid.rotation.x = -18 * Math.PI / 180;     // opened to 108 degrees
  g.userData.lid = lid; g.userData.screenNode = scr;
  const ctx = cv.getContext('2d');
  let last = undefined;
  g.userData.setScreen = (src) => {
    if (src === last) return; last = src;
    ctx.fillStyle = '#0b0c0f'; ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    if (src) {
      const iw = src.naturalWidth || src.width, ih = src.naturalHeight || src.height;
      if (iw && ih) { const s = Math.min(SCREEN_W / iw, SCREEN_H / ih), w = iw * s, h = ih * s; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, SCREEN_W, SCREEN_H); ctx.drawImage(src, (SCREEN_W - w) / 2, (SCREEN_H - h) / 2, w, h); }
    }
    tex.needsUpdate = true;
  };
  g.userData.setScreen(null);
  return g;
}

// ---------------------------------------------------------------- USB cable (Type-A plug at the laptop, Type-B plug at the Arduino)
// Plugs are separate objects; the cable between them is rebuilt when either end moves (userData.update(aW, bW)).
export function usbPlugA() {
  const g = group('USB Type-A plug');
  g.add(rbox(14, 8, 26, 1.5, P.usb, 0, 0, -13));            // body along -z from the shell
  g.add(box(12, 4.5, 12, P.usbMetal, 0, 0, 6));             // metal shell along +z (goes into the port)
  g.userData.tail = V(0, 0, -26);
  return g;
}
export function usbPlugB() {
  const g = group('USB Type-B plug');
  g.add(rbox(16, 14, 24, 2, P.usb, 0, 0, -12));
  g.add(box(12, 11, 9, P.usbMetal, 0, 0, 4.5));
  g.userData.tail = V(0, 0, -24);
  return g;
}
export function usbCable() {
  const g = group('USB cable (Type-A to Type-B)');
  const m = new THREE.Mesh(new THREE.BufferGeometry(), P.usb); m.castShadow = true; g.add(m);
  let key = '';
  g.userData.update = (aW, aDir, bW, bDir, sag = 70) => {
    const k = [aW, aDir, bW, bDir].map(v => v.toArray().map(x => x.toFixed(1)).join(',')).join('|'); if (k === key) return false; key = k;
    const d = aW.distanceTo(bW), s = Math.max(30, d * 0.3);
    const p1 = aW.clone().addScaledVector(aDir, s), p2 = bW.clone().addScaledVector(bDir, s);
    const mid = aW.clone().add(bW).multiplyScalar(0.5); mid.y = Math.max(3, Math.min(p1.y, p2.y) - sag);
    const pts = [aW, p1, mid, p2, bW];
    const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    m.geometry.dispose(); m.geometry = new THREE.TubeGeometry(c, 80, 2.3, 8, false);
    return true;
  };
  return g;
}

// ---------------------------------------------------------------- benchtop autoclave (generic): chamber with a round front door
export function autoclave() {
  const g = group('autoclave');
  const W = 420, H = 380, D = 520;
  g.add(rbox(W, H, D, 10, P.hoodBody, 0, H / 2, 0));
  g.add(box(W - 20, 70, 2, P.panel, 0, H - 52, D / 2 + 1));                       // control panel
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(150, 37.5), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); disp.position.set(-70, H - 52, D / 2 + 2.2); g.add(disp);
  const ctx = cv.getContext('2d'); let last = null;
  g.userData.setDisplay = (text) => { if (text === last) return; last = text; ctx.fillStyle = '#071a10'; ctx.fillRect(0, 0, 512, 128); if (text) { ctx.fillStyle = '#5cff9a'; ctx.font = '600 54px "JetBrains Mono", Consolas, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 256, 66); } tex.needsUpdate = true; };
  g.userData.setDisplay('');
  for (let i = 0; i < 3; i++) g.add(cyl(9, 4, P.cream, 60 + i * 34, H - 52, D / 2 + 3, 'z', 20));
  // door: hinged on the left (-x) edge of the opening
  const door = new THREE.Group(); door.position.set(-125, 150, D / 2 + 2); g.add(door);
  door.add(cyl(120, 14, P.steelBrushed, 125, 0, 7, 'z', 48));
  door.add(cyl(30, 10, P.panel, 125, 0, 18, 'z', 32));
  door.add(box(70, 16, 16, P.panel, 210, 0, 22));
  g.add(cyl(116, 2, std('#20242a', 0.6), 0, 150, D / 2 + 0.5, 'z', 48));      // the opening behind the door
  g.userData.door = door;
  g.userData.chamber = V(0, 70, 120);        // where a load sits inside (local)
  g.userData.opening = V(0, 150, D / 2);
  return g;
}

// ---------------------------------------------------------------- sterile work area: a biological safety cabinet outline
export function sterileHood() {
  const g = group('sterile work area (biosafety cabinet)');
  const W = 900, D = 560, H = 640, base = 0;
  g.add(box(W, 18, D, P.steelBrushed, 0, base + 9, 0));                             // work surface
  g.add(box(14, H, D, P.hoodBody, -W / 2 + 7, base + H / 2, 0)); g.add(box(14, H, D, P.hoodBody, W / 2 - 7, base + H / 2, 0));
  g.add(box(W, H, 14, P.hoodBody, 0, base + H / 2, -D / 2 + 7));
  g.add(box(W, 90, D, P.hoodBody, 0, base + H + 45, 0));
  const sash = new THREE.Mesh(new THREE.BoxGeometry(W - 28, 380, 6), P.hoodGlass); sash.position.set(0, base + H - 190 + 40, D / 2 - 30); sash.rotation.x = 0.08; g.add(sash);
  g.add(box(W - 28, 10, 20, P.hoodBody, 0, base + 250, D / 2 - 14));
  return g;
}

// ---------------------------------------------------------------- small tools and consumables
export function scissors() {
  const g = group('scissors');
  const blade = (s) => { const b = new THREE.Group(); b.add(box(4, 1.6, 70, P.steelBrushed, s * 2, 0.8, 40)); const r = new THREE.Mesh(new THREE.TorusGeometry(11, 3, 8, 24), P.orange); r.rotation.x = Math.PI / 2; r.position.set(s * 12, 0.8, -16); b.add(r); b.add(box(5, 3, 18, P.orange, s * 6, 0.8, -2)); return b; };
  g.add(blade(1)); g.add(blade(-1)); g.add(cyl(2.5, 4, P.steelBrushed, 0, 1.5, 4, 'y', 12));
  return g;
}
export function twistedTowel() {
  const g = group('twisted paper towel');
  const pts = []; for (let i = 0; i <= 12; i++) pts.push(V(Math.sin(i * 0.9) * 1.5, i * 9, Math.cos(i * 0.9) * 1.5));
  const c = new THREE.CatmullRomCurve3(pts); const geo = new THREE.TubeGeometry(c, 48, 3.2, 8, false);
  g.add(mesh(geo, P.towel)); const end = mesh(new THREE.SphereGeometry(6, 10, 8), P.towel); end.position.copy(pts[12]); end.scale.set(1, 1.6, 1); g.add(end);
  return g;
}
export function sprayBottle(label = '70% isopropanol') {
  const g = group(label);
  const pts = [V2(0, 0), V2(28, 0), V2(30, 3), V2(30, 130), V2(14, 150), V2(14, 160), V2(0, 160)];
  const b = mesh(new THREE.LatheGeometry(pts, 32), P.sprayBody); b.renderOrder = 3; g.add(b);
  const l = mesh(new THREE.CylinderGeometry(27, 27, 95, 32), M.water); l.position.y = 50; l.renderOrder = 2; g.add(l);
  g.add(cyl(15, 18, P.sprayHead, 0, 169, 0, 'y', 20)); g.add(box(18, 22, 48, P.sprayHead, 0, 189, 12, 4)); g.add(box(10, 34, 6, P.sprayHead, 0, 168, 30, 2));
  g.add(box(36, 40, 0.6, M.label, 0, 70, 30.4));
  return g;
}
export function wipe() { const g = group('wipe'); const m = mesh(new THREE.PlaneGeometry(60, 90, 6, 8), P.towel); const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 0.15) * 2 + Math.cos(p.getY(i) * 0.1) * 2); m.geometry.computeVertexNormals(); m.material = P.towel.clone(); m.material.side = THREE.DoubleSide; m.rotation.x = -Math.PI / 2; m.position.y = 1; g.add(m); return g; }
export function petriDish() {
  const g = group('plate of the same media (solid), with colonies');
  const dish = mesh(new THREE.CylinderGeometry(45, 45, 12, 48, 1, true), P.sprayBody); dish.position.y = 6; g.add(dish);
  g.add(cyl(45, 1, P.sprayBody, 0, 0.5, 0, 'y', 48));
  g.add(cyl(44, 6, P.agar, 0, 4, 0, 'y', 48));
  let s = 3; const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 22; i++) { const r = 18 + rnd() * 22, a = rnd() * 6.283; const c = mesh(new THREE.SphereGeometry(1.4 + rnd() * 1.6, 10, 6), P.colony); c.scale.y = 0.45; c.position.set(Math.cos(a) * r * 0.9, 7.2, Math.sin(a) * r * 0.9); g.add(c); }
  return g;
}
export function microTube(label = 'tube with 500 μL of liquid media') {
  const g = group(label);
  const pts = [V2(0, 0), V2(1.5, 0), V2(4.8, 16), V2(5.2, 38), V2(4.5, 38), V2(4.1, 17), V2(0.5, 1), V2(0, 1)];
  const b = mesh(new THREE.LatheGeometry(pts, 24), P.sprayBody); b.renderOrder = 3; g.add(b);
  g.add(cyl(5.8, 3, P.sprayBody, 0, 39.5, 0, 'y', 20));
  const liq = mesh(new THREE.CylinderGeometry(4.3, 1.5, 15, 20), M.media); liq.position.y = 9; liq.renderOrder = 2; g.add(liq); g.userData.liquid = liq;
  return g;
}
export function micropipette() {
  const g = group('micropipette');
  g.add(cyl(9, 120, P.pipette, 0, 90, 0, 'y', 20)); g.add(cyl(6, 30, P.pipetteDark, 0, 162, 0, 'y', 16)); g.add(cyl(7, 8, P.red, 0, 180, 0, 'y', 16));
  g.add(cyl(4, 22, P.pipette, 0, 20, 0, 'y', 14, 2.4)); g.add(box(12, 34, 18, P.pipette, 0, 140, -12, 3));
  const tip = mesh(new THREE.CylinderGeometry(2.6, 0.6, 46, 16), new THREE.MeshPhysicalMaterial({ color: '#f6efe0', roughness: 0.3, transparent: true, opacity: 0.7 })); tip.position.y = -14; g.add(tip);
  g.userData.tipEnd = V(0, -37, 0);
  return g;
}
export function vortex() {
  const g = group('vortex mixer');
  g.add(rbox(130, 70, 150, 12, std('#3d4a5c', 0.5), 0, 35, 0));
  g.add(cyl(26, 14, std('#1c1f24', 0.8), 0, 76, 0, 'y', 28));
  g.add(cyl(9, 6, P.cream, 40, 40, 76, 'z', 16));
  return g;
}
export function iceNote() { return group('note'); }

// the twisted wire tie of a bag / misc
export function sdAdapterReader() {
  const g = group('USB microSD card reader');
  g.add(rbox(22, 9, 40, 2, std('#2b2f36', 0.5), 0, 0, -20));
  g.add(box(12, 4.5, 12, P.usbMetal, 0, 0, 6));
  g.add(box(13, 1.6, 2, std('#0a0b0d', 0.6), 0, 2.2, -40));     // card slot on the back end
  return g;
}

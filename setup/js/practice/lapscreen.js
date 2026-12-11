// The practice laptop's live screen: a 1440x900 DOM element (the desktop mock) laid exactly over the 3D laptop's screen
// with a CSS matrix3d homography, so the learner clicks straight onto the laptop in the scene. "Flat" mode lifts the same
// element off the laptop into a large centred panel for comfortable reading; nothing is re-created when switching.
import * as THREE from 'three';

export const SW = 1440, SH = 900;

// 3x3 homography taking the unit square (0,0),(1,0),(1,1),(0,1) to the quad p0..p3
function squareToQuad(p) {
  const [x0, y0] = p[0], [x1, y1] = p[1], [x2, y2] = p[2], [x3, y3] = p[3];
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) { const det = dx1 * dy2 - dx2 * dy1; g = (sx * dy2 - dx2 * sy) / det; h = (dx1 * sy - sx * dy1) / det; }
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

export function createLapScreen({ host, container, screenMesh, camera, canvas }) {
  const el = document.createElement('div');
  el.id = 'lapScreen'; el.className = 'pp-lap';
  el.style.width = SW + 'px'; el.style.height = SH + 'px';
  const inner = document.createElement('div'); inner.className = 'pp-lap-inner'; el.appendChild(inner);
  container.appendChild(el);
  const back = document.createElement('div'); back.className = 'pp-lap-back'; back.hidden = true; container.appendChild(back);
  const bar = document.createElement('div'); bar.className = 'pp-lap-bar'; bar.hidden = true;
  bar.innerHTML = '<div class="pp-lap-prompt"></div><button type="button" class="pp-lap-close" aria-label="Put the screen back on the laptop">Back to 3D ✕</button>';
  container.appendChild(bar);
  let flat = false, visible = false, onFlat = null;
  const half = new THREE.Vector3(), corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const geo = screenMesh.geometry; geo.computeBoundingBox();
  const bb = geo.boundingBox; half.set((bb.max.x - bb.min.x) / 2, (bb.max.y - bb.min.y) / 2, 0);

  function setFlat(v) {
    flat = !!v; el.classList.toggle('flat', flat); back.hidden = !flat || !visible; bar.hidden = !flat || !visible;
    document.body.classList.toggle('pp-lapflat', flat && visible); layout(); onFlat?.(flat);
  }
  back.addEventListener('click', () => setFlat(false));
  bar.querySelector('button').addEventListener('click', () => setFlat(false));
  window.addEventListener('keydown', e => { if (flat && e.key === 'Escape' && !e.target.closest?.('.q-dialog-open')) setFlat(false); });

  // world corners of the screen plane, projected to the container's CSS pixels
  function project() {
    screenMesh.updateMatrixWorld(true);
    const m = screenMesh.matrixWorld;
    corners[0].set(-half.x, half.y, 0); corners[1].set(half.x, half.y, 0); corners[2].set(half.x, -half.y, 0); corners[3].set(-half.x, -half.y, 0);
    const rc = canvas.getBoundingClientRect(), rb = container.getBoundingClientRect();
    const out = [];
    for (const c of corners) {
      const w = c.clone().applyMatrix4(m), v = w.clone().project(camera);
      // behind the camera or far outside: hide
      const camSpace = w.clone().applyMatrix4(camera.matrixWorldInverse);
      if (camSpace.z > -1) return null;
      out.push([(v.x + 1) / 2 * rc.width + rc.left - rb.left, (1 - v.y) / 2 * rc.height + rc.top - rb.top]);
    }
    // facing away from the camera: hide (screen normal is +z of the mesh)
    const n = new THREE.Vector3(0, 0, 1).transformDirection(m), toCam = camera.position.clone().sub(new THREE.Vector3().setFromMatrixPosition(m));
    if (n.dot(toCam) <= 0) return null;
    return out;
  }
  let lastKey = '';
  function layout() {
    if (!visible) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    if (flat) {
      // full window under a slim bar that carries the current instruction
      const rb = container.getBoundingClientRect(), top = bar.offsetHeight || 52;
      const availW = rb.width - 24, availH = rb.height - top - 16;
      const s = Math.max(0.2, Math.min(availW / SW, availH / SH));
      const x = 12 + (availW - SW * s) / 2, y = top + 8 + (availH - SH * s) / 2;
      const key = 'f' + [x, y, s].map(n => n.toFixed(2)).join(',');
      if (key !== lastKey) { lastKey = key; el.style.transform = `translate(${x}px, ${y}px) scale(${s})`; }
      return;
    }
    const q = project();
    if (!q) { el.style.visibility = 'hidden'; return; }
    el.style.visibility = '';
    const H = squareToQuad(q);
    // element pixels -> unit square -> quad
    const a = H[0] / SW, b = H[1] / SH, c = H[2], d = H[3] / SW, e = H[4] / SH, f = H[5], g = H[6] / SW, h = H[7] / SH;
    const mat = [a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, 1];
    const key = mat.map(n => n.toFixed(6)).join(',');
    if (key !== lastKey) { lastKey = key; el.style.transform = `matrix3d(${key})`; }
  }
  return {
    el, inner, bar,
    setPrompt(html) { bar.querySelector('.pp-lap-prompt').innerHTML = html; },
    get flat() { return flat; },
    setFlat, layout,
    show(v) { visible = !!v; if (!visible) { document.body.classList.remove('pp-lapflat'); back.hidden = true; bar.hidden = true; } else if (flat) setFlat(true); lastKey = ''; layout(); },
    onFlatChange(cb) { onFlat = cb; },
    destroy() { el.remove(); back.remove(); bar.remove(); },
  };
}

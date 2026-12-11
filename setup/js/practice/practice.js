// Practice mode for the Setting Up page. The Watch timeline is reused, but it only moves when the learner does each action:
// click the right thing in the 3D scene ("beats" in beats.js) or reach the goal on the simulated laptop (the desktop mock in
// os.js, the V1.1 interface mock in iface.js / iface_dialogs.js, talking to the V1 firmware simulator in fwsim.js).
// The LCD, pumps and stir bar follow the firmware simulator; the faceplate buttons always work.
import * as THREE from 'three';
import { createBus } from './bus.js';
import { createLapScreen, SW, SH } from './lapscreen.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const CSS_FILES = ['os.css', 'iface.css', 'iface_dialogs.css'];
// The README's own example calibration points (README.txt, "Example points"), used as the practice samples' OD600.
const SAMPLES = [
  { name: 'Point 1 (Low OD): Clear media', od: 0.1 },
  { name: 'Point 2 (Mid-Low): Early growth', od: 1.0 },
  { name: 'Point 3 (Mid-High): Mid growth', od: 2.5 },
  { name: 'Point 4 (High OD): Saturation', od: 5.0 },
];
// SIMULATED: the inoculated culture's OD600 when the run starts (no document gives one); ambient temperature.
const CULTURE_OD = 0.05, AMBIENT_C = 22;
const BTN = { btnUp: 'UP', btnSel: 'SEL', btnDown: 'DOWN' };
const BTN_NAME = { UP: 'UP', SEL: 'SELECT', DOWN: 'DOWN' };

export function createPractice(host) {
  const { tl, parts, D, S, $, esc } = host;
  const steps = tl.steps;
  const idx = id => steps.findIndex(s => s.id === id);
  const card = $('#ppCard'), list = $('#ppList');
  const store = host.store;
  let mods = null, loadErr = null, loading = null;
  let active = false, k = 0, b = 0, beats = [], phase = 'idle';
  let guided = store.get('pp.guided', true), hintOn = false;
  const misses = {}; const done = new Set(store.get('pp.done', []));
  let world = null, worldStep = -1, lap = null, sampleIdx = 0;
  let glowIds = [], markerEl = null, toastEl = null, toastT = 0;
  let stepFacts = {}, cmdsThisStep = [], pump = { pending: false, done: false }, conical = { ml: 0, base: 0, inTube: false };
  let lastSaved = null, savedBeforeStep = null;

  // ------------------------------------------------------------------ thresholds from the Watch timeline (when the cable, card, switch change)
  const evOf = (id, kind, n = 0) => { const s = steps[idx(id)]; const list = (s?.ev || []).filter(e => e.kind === kind); const e = n < 0 ? list[list.length + n] : list[n]; return e ? s.t0 + e.t : Infinity; };
  const T_USB = evOf('usb', 'drop', -1), T_SD = evOf('sd', 'drop', 0), T_ON = evOf('power', 'tap', 0);
  const T_OFF2 = evOf('place', 'tap', 0), T_ON2 = evOf('place', 'tap', 1), T_VIALIN = evOf('place', 'drop', 0);
  const I_ODCAL = idx('odcal'), I_VIALBUILD = idx('vialbuild'), I_PUMPCAL = idx('pumpcal'), I_GO = idx('go');
  const physical = t => ({
    usb: t >= T_USB, sd: t >= T_SD,
    power12v: t >= T_ON && !(t >= T_OFF2 && t < T_ON2),
  });
  const vialBuilt = new THREE.Vector3().setFromMatrixPosition(D.objs.vial.init.M);
  function vialInput(t, W) {
    const m = W.vial; const present = !!m && new THREE.Vector3().setFromMatrixPosition(m).distanceTo(vialBuilt) < 6;
    const si = steps.findIndex((s, i) => t >= s.t0 && (i === steps.length - 1 || t < steps[i + 1].t0));
    let liquid = 'none', od600 = null;
    if (si >= I_ODCAL && si < I_VIALBUILD) { liquid = 'media'; od600 = SAMPLES[sampleIdx].od; }
    else if (t >= T_VIALIN) { liquid = 'media'; od600 = CULTURE_OD; }
    return { present, liquid, od600, tempC: AMBIENT_C };
  }

  // ------------------------------------------------------------------ loading the practice modules (only when the tab is opened)
  function loadCss() {
    for (const f of CSS_FILES) {
      if (document.querySelector(`link[data-pp="${f}"]`)) continue;
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(f, import.meta.url).href; l.dataset.pp = f; document.head.appendChild(l);
    }
  }
  async function load() {
    if (mods) return mods;
    if (!loading) loading = (async () => {
      loadCss();
      const [fwsim, os, iface, beatsMod] = await Promise.all([import('./fwsim.js'), import('./os.js'), import('./iface.js'), import('./beats.js')]);
      mods = { fwsim, os, iface, BEATS: beatsMod.BEATS, GOALS: beatsMod.GOALS || {} };
      return mods;
    })().catch(e => { loadErr = e; console.error('[practice] load failed', e); throw e; });
    return loading;
  }

  // ------------------------------------------------------------------ the simulated world: firmware, serial link, desktop, interface
  function makeLink(fw) {
    let open = false; const subs = new Set(), dsubs = new Set();
    fw.onLine(line => { if (open) for (const cb of [...subs]) cb(line); });
    const link = {
      // SIMULATED: one Arduino port while the USB cable is plugged in. "COM7" is the README's own example port name.
      listPorts() { return world?.inputs.usb ? [{ device: 'COM7', description: 'Arduino Mega 2560 (COM7)', hwid: 'USB VID:PID=2341:0042', name: 'COM7' }] : []; },
      open(device) { if (!link.listPorts().some(p => p.device === device || !device)) return false; open = true; fw.reset(); return true; },
      close() { open = false; },
      get isOpen() { return open; },
      write(line) { if (open) fw.write(String(line)); },
      onLine(cb) { subs.add(cb); return () => subs.delete(cb); },
      onDisconnect(cb) { dsubs.add(cb); return () => dsubs.delete(cb); },
      _drop() { if (open) { open = false; for (const cb of [...dsubs]) cb(); } },
    };
    return link;
  }
  function destroyWorld() {
    if (!world) return;
    try { world.iface?.destroy?.(); } catch (e) { console.warn(e); }
    try { world.os?.destroy?.(); } catch (e) { console.warn(e); }
    world.bus.clear(); lap.inner.innerHTML = ''; world = null; worldStep = -1;
  }
  function buildWorld() {
    destroyWorld();
    const bus = createBus();
    const fw = mods.fwsim.createFirmware({ bus });
    const w = world = { bus, fw, link: null, os: null, iface: null, inputs: { usb: false, power12v: false, sd: false }, facts: {} };
    w.link = makeLink(fw);
    const memo = new Map();
    const memStore = { get: (key, d) => memo.has(key) ? memo.get(key) : d, set: (key, v) => { memo.set(key, v); } };
    const desk = document.createElement('div'); desk.className = 'pp-desk'; desk.style.width = SW + 'px'; desk.style.height = SH + 'px';
    lap.inner.appendChild(desk);
    const clock = { now: () => Date.now() };
    w.os = mods.os.createDesktop(desk, {
      bus, fw, link: w.link, store: memStore,
      mountInterface: el => { try { w.iface?.destroy?.(); } catch {} w.iface = mods.iface.createInterface(el, { link: w.link, bus, store: memStore, clock }); return w.iface; },
    });
    bus.on('*', (d, type) => {
      w.facts[type] = d === undefined ? true : d; stepFacts[type] = w.facts[type];
      if (type === 'if:command') onCommand(String(d?.line ?? d ?? ''));
      if (type === 'fw:line') onFwLine(String(d?.text ?? d ?? ''));
      if (type === 'if:configSaved') lastSaved = d?.values || d || {};
      if (type.startsWith('if:') || type.startsWith('os:')) queueCheck();
    });
    // the firmware starts as it is at power-up; the 12 V switch restarts it (as the Watch timeline shows the start-up screens)
    return w;
  }
  function onCommand(line) {
    cmdsThisStep.push(line);
    const m = /^MANUAL_PUMP,(\d+),(\d+)/.exec(line);
    if (m && +m[1] === 1 && +m[2] > 0) { pump.pending = true; pump.done = false; }
  }
  function onFwLine(text) {
    const m = /^\$PUMP_PROGRESS,MANUAL_PUMP_(\d+),([\d.]+),([\d.]+)/.exec(text);
    if (!m) return;
    if (+m[1] === 1) {
      const cur = +m[2], tot = +m[3];
      if (conical.inTube) conical.ml = conical.base + cur;
      if (Math.abs(cur - tot) < 0.05) { pump.done = pump.pending; if (conical.inTube) conical.base = conical.ml; queueCheck(); }
    }
  }

  // presets: what earlier steps would have done, when practice starts at a later step (cumulative)
  // carry: what the learner saved before the laptop was rebuilt ({ config, program } in the interface's own format)
  function applyPreset(k, carry = null) {
    const at = id => k > idx(id);
    const osP = { pythonInstalled: at('python'), pythonPath: at('python'), ideInstalled: at('arduino'), extracted: at('unzip'), packagesInstalled: at('unzip'),
      firmwareUploaded: at('firmware'), interfaceRunning: at('launch'), browserOpen: at('launch') };
    world.inputs = physical(steps[k].t0 + 0.001);
    world.fw.setInputs({ ...world.inputs, vial: { present: false, liquid: 'none', od600: null, tempC: AMBIENT_C }, ambientC: AMBIENT_C });
    try { world.os.preset?.(osP); } catch (e) { console.warn('[practice] os preset', e); }   // mounts the interface page when it is running
    const config = at('configure') ? (carry?.config || { led_brightness: 500 }) : undefined;
    // the program the "Cycle Program" step saved: the learner's, else the interface's own default program
    const prog = at('program') ? (carry?.program || world.iface?.state?.program || null) : null;
    const fwProg = prog && { steps: prog.steps.map(s => ({ mediaType: s.media_type, ledBrightness: Math.trunc(s.led_brightness / 100 * 4095) })), cyclesPerLEDChange: prog.cycles_per_led_change };   // as the Cycle Program Save sends SET_STEP
    const fwP = { ...world.inputs, flashed: at('firmware'), sdHasFiles: at('connect'), rtcSynced: at('sync'), config, program: fwProg || undefined, running: at('go') };
    const ifP = { connected: at('connect'), syncedClock: at('sync'), configSaved: config, programSaved: prog || undefined, running: at('go') };
    try { world.fw.preset?.(fwP); } catch (e) { console.warn('[practice] fw preset', e); }
    try { if (world.iface && at('launch')) world.iface.preset?.(ifP); } catch (e) { console.warn('[practice] iface preset', e); }
    for (const [key, v] of Object.entries(osP)) if (v) world.facts['preset:' + key] = true;
    if (at('connect')) world.facts['if:connected'] = { ok: true, preset: true };
    if (at('sync')) world.facts['if:clocksSynced'] = { ok: true, preset: true };
    worldStep = k;
  }

  // ------------------------------------------------------------------ goals (laptop beats)
  const CAL_IR = ['ir_low', 'ir_mid1', 'ir_mid2', 'ir_high'];
  const GOAL = {
    pythonInstalledPath: () => !!(world.os?.state?.pythonInstalled && world.os?.state?.pythonPath) || world.facts['os:pythonInstalled']?.addToPath === true || world.facts['preset:pythonPath'],
    ideInstalled: () => !!(world.facts['os:ideInstalled'] || world.facts['preset:ideInstalled']),
    extractedAndInstalled: () => (!!world.facts['os:extracted'] && world.facts['os:installerDone']?.ok === true) || world.facts['preset:packagesInstalled'],
    firmwareUploaded: () => !!world.os?.state?.firmwareUploaded || world.facts['os:firmwareUploaded']?.ok === true || world.facts['preset:firmwareUploaded'],
    interfaceOpen: () => !!world.iface && (!!world.facts['os:browserOpen'] || world.facts['preset:browserOpen']),
    connected: () => world.facts['if:connected']?.ok === true && (world.iface?.state?.connected ?? true),
    clocksSynced: () => world.facts['if:clocksSynced']?.ok === true,
    configLedThreshold: () => { const v = stepFacts['if:configSaved']; const vals = v?.values || v; return !!vals && +((vals.led_brightness ?? vals.ledBrightness)) === 500; },
    // both sides agree (a Pause click is in the interface before the firmware has read the PAUSE command)
    runActive: () => !!world.fw.state?.isRunning && !world.fw.state?.isPaused && !!world.iface?.state?.running && !world.iface?.state?.paused,
    // saved in this step with at least 2 points that have an IR value (README: minimum 2 points). The simulated sensor
    // inverts the interface's default calibration, so correct readings can equal the defaults: no "changed" test.
    odCalSaved: () => { const v = stepFacts['if:configSaved']; const vals = v?.values || v; if (!vals) return false;
      return CAL_IR.map(key => +vals[key] || 0).filter(x => x > 0).length >= 2; },
    manualPump1: () => pump.done,
    pumpSpeedSaved: () => !!stepFacts['if:configSaved'],   // Save & Export always sends the four pump speeds
    ledTested: () => cmdsThisStep.some(c => { const m = /^TEST_LED,(\d+),(\d+)/.exec(c); return m && +m[2] > 0; }),
    otherSaved: () => !!stepFacts['if:configSaved'],
    programSaved: () => !!stepFacts['if:programSaved'],
    startFresh: () => stepFacts['if:runStarted']?.fresh === true || (stepFacts['if:runStarted'] && stepFacts['if:runStarted'].fresh !== false),
    paused: () => !!stepFacts['if:paused'],
  };
  let checkQueued = false;
  function queueCheck() { if (checkQueued) return; checkQueued = true; setTimeout(() => { checkQueued = false; checkGoal(); }, 0); }
  function checkGoal() {
    const bt = beats[b]; if (!active || !world || phase !== 'hold' || !bt || bt.kind !== 'laptop') return;
    const fn = GOAL[bt.goal]; if (!fn) { console.warn('[practice] unknown goal', bt.goal); return; }
    let ok = false; try { ok = !!fn(); } catch (e) { console.warn(e); }
    if (ok) { toast('✓ ' + goalLabel(bt.goal)); satisfy(); }
  }
  const goalLabel = g => mods?.GOALS?.[g]?.label || g;

  // ------------------------------------------------------------------ laptop guidance: the next control to click for a goal
  // Desktop goals are guided by os.js itself (os.guide / os.showMe); interface goals by the button texts of the V1.1 page.
  const OS_GOALS = new Set(['pythonInstalledPath', 'ideInstalled', 'extractedAndInstalled', 'firmwareUploaded', 'interfaceOpen']);
  const isSave = x => x.startsWith('💾 Save & Export');
  function findBtn(test) {
    if (!lap) return null;
    const all = [...lap.inner.querySelectorAll('button.q-btn')].filter(x => x.offsetParent !== null && !x.disabled && test(String(x._text ?? x.textContent ?? '').trim()));
    const dl = all.filter(x => x.closest('.q-dialog'));
    return dl[dl.length - 1] || all[0] || null;
  }
  function ifStep(goal) {
    const st = world?.iface?.state; if (!st) return null;
    const B = findBtn, fresh = () => B(x => x.startsWith('🆕 Start Fresh'));
    switch (goal) {
      case 'connected': return st.connected ? null : B(x => x === 'Connect');
      case 'clocksSynced': return B(x => x === 'Sync Clocks');
      case 'configLedThreshold': case 'odCalSaved': case 'pumpSpeedSaved': case 'otherSaved': return B(isSave) || B(x => x === 'Configure OpenEvo');
      case 'ledTested': return B(x => x === 'Test') || B(x => x === 'Configure OpenEvo');
      case 'runActive': return fresh() || (st.running ? (st.paused ? B(x => x === 'Resume') : null) : B(x => x === 'Connect'));
      case 'paused': return st.running && !st.paused ? B(x => x === 'Pause') : (fresh() || (!st.running ? B(x => x === 'Connect') : null));
      case 'manualPump1': return B(x => x === 'Run Pump') || B(x => x === 'Manual Pump');
      case 'programSaved': return B(x => x === 'Save') || B(x => x === 'Cycle Program');
      case 'startFresh': return fresh() || B(x => x === 'Connect');
      default: return null;
    }
  }
  let lapGuideGoal = null, lapGuideEl = null, lapGuideT = 0;
  function setLapGuide(goal) {
    lapGuideGoal = goal || null;
    const osGoal = goal && (OS_GOALS.has(goal) ? goal : (!world?.iface ? 'interfaceOpen' : null));
    try { world?.os?.guide?.(osGoal || null); } catch (e) { console.warn(e); }
    refreshLapGuide(true);
  }
  function refreshLapGuide(force) {
    const now = performance.now(); if (!force && now - lapGuideT < 300) return; lapGuideT = now;
    if (lapGuideGoal && !OS_GOALS.has(lapGuideGoal) && !world?.iface) { try { world?.os?.guide?.('interfaceOpen'); } catch {} }
    const el = lapGuideGoal && !OS_GOALS.has(lapGuideGoal) ? ifStep(lapGuideGoal) : null;
    if (el !== lapGuideEl) { lapGuideEl?.classList.remove('pp-guide'); lapGuideEl = el; el?.classList.add('pp-guide'); }
  }
  // Show me on the laptop: the clicks done for the learner, one control at a time
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function setField(label, v) {
    const f = [...lap.inner.querySelectorAll('.q-dialog .q-field')].reverse().find(x => (x.querySelector('.q-field__label')?.textContent || '').trim() === label);
    const inp = f?.querySelector('input'); if (!inp) return false;
    inp.focus(); inp.value = String(v); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.blur(); inp.dispatchEvent(new Event('blur'));
    return true;
  }
  // SIMULATED: what the simulated IR sensor reads for each practice sample (fwsim irForOd, without noise)
  const sampleIr = od => Math.round(mods.fwsim.irForOd ? mods.fwsim.irForOd(od) : 0);
  async function lapShowMe(goal) {
    const token = ++showToken, still = () => token === showToken && active && phase === 'hold' && beats[b]?.goal === goal;
    if (OS_GOALS.has(goal) || !world.iface) {
      try { await world.os.showMe(OS_GOALS.has(goal) ? goal : 'interfaceOpen'); } catch (e) { console.warn(e); }
      if (OS_GOALS.has(goal) || !still()) return;
      await sleep(600);
    }
    let filled = null;                       // the Configure dialog the values were typed into
    for (let i = 0; i < 40 && still(); i++) {
      if (GOAL[goal]?.()) return;
      const saveBtn = findBtn(isSave), dlg = saveBtn?.closest('.q-dialog');
      if (saveBtn && dlg !== filled) {
        if (goal === 'configLedThreshold') { setField('OD940nm LED (1-4095)', 500); setField('OD Threshold', 10); }
        if (goal === 'odCalSaved') {
          const pts = [['IR at Low OD', 'Low OD Value'], ['IR at Mid-Low OD', 'Mid-Low OD Value'], ['IR at Mid-High OD', 'Mid-High OD Value'], ['IR at High OD', 'High OD Value']];
          pts.forEach(([ir, od], j) => { setField(ir, sampleIr(SAMPLES[j].od)); setField(od, SAMPLES[j].od); });
        }
        filled = dlg; await sleep(500);
      }
      const el = ifStep(goal);
      if (!el) { await sleep(400); continue; }
      // a dialog over the page (e.g. the "OpenEvo Startup" dialog Connect opens): the V1.1 dialogs are not persistent,
      // so a click outside the card closes it (Quasar default)
      const top = [...lap.inner.querySelectorAll('.q-dialog')].filter(d => d.offsetParent !== null).pop();
      if (top && !top.contains(el)) { top.querySelector('.q-dialog__inner')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(450); continue; }
      el.classList.add('pp-guide', 'pp-press'); await sleep(650); el.classList.remove('pp-press');
      if (!still()) { el.classList.remove('pp-guide'); return; }
      // Save & Export closes the dialog before it has finished uploading and verifying (PY L4471 then L4600-4612):
      // wait for the save itself, not just for the button to go, so the dialog is not opened again mid-save
      const saving = isSave(String(el._text ?? el.textContent ?? '').trim());
      el.click(); el.classList.remove('pp-guide');
      const t0 = performance.now();
      while (still() && performance.now() - t0 < (saving ? 25000 : 14000) && !GOAL[goal]?.() && (saving || ifStep(goal) === el)) await sleep(250);
      await sleep(300);
    }
  }
  let showToken = 0;

  // ------------------------------------------------------------------ stepping through beats
  function goStepP(i, opts = {}) {
    k = Math.max(0, Math.min(steps.length - 1, i)); b = 0; phase = 'hold'; hintOn = false;
    beats = (mods.BEATS[steps[k].id] || []).slice().sort((x, y) => x.t - y.t);
    misses[k] = 0; stepFacts = {}; cmdsThisStep = []; pump = { pending: false, done: false };
    savedBeforeStep = lastSaved ? { ...lastSaved } : null;
    if (k === I_PUMPCAL) { conical.ml = 0; conical.base = 0; }
    // "Connect and Start Fresh Experiment" starts from a connected interface with no run going. A run left going since
    // the calibration step would hide the startup dialog, so the laptop is set to this step's starting state instead.
    let reset = false;
    const st0 = world && k >= worldStep ? world.iface?.state : null;   // what the learner saved, kept when the laptop is set again
    const carry = st0 ? { config: st0.configSaved ? st0.config : null, program: st0.programSaved ? st0.program : null } : null;
    if (world && k === I_GO && (world.iface?.state?.running || world.fw.state?.isRunning)) { opts.rebuild = true; reset = true; }
    if (!world || k < worldStep || opts.rebuild) { buildWorld(); applyPreset(k, carry); }
    else if (k > worldStep + 1) applyPreset(k, carry);
    else worldStep = Math.max(worldStep, k);
    host.hold(); host.setTime(steps[k].t0 + 0.001); host.setUserCam(false);
    try { history.replaceState(null, '', location.pathname + location.search + '#' + steps[k].id); } catch {}
    startBeat();
    renderList();
    if (reset) toast('The practice laptop was set to the start of this step (no run going)');
  }
  function startBeat() {
    clearGlow(); setLapGuide(null); showToken++;
    const bt = beats[b];
    if (!bt) {
      phase = 'play'; render();
      const end = steps[k].t0 + steps[k].dur - 0.05;
      if (host.t >= end - 0.01) stepDone(); else host.play(end, stepDone);
      return;
    }
    phase = 'hold'; host.setUserCam(false);   // each action gets its view again, even after the learner looked around
    if (bt.kind === 'laptop' && (document.body.classList.contains('mobile') || window.innerWidth < 900)) lap.setFlat(true);
    if (guided && isPhysical(bt)) setGlow(bt.targets);
    if (guided && bt.kind === 'laptop') setLapGuide(bt.goal);
    render();
    if (bt.kind === 'laptop') queueCheck();
  }
  const isPhysical = bt => ['pick', 'place', 'press', 'hold'].includes(bt.kind);
  function satisfy() {
    const bt = beats[b]; if (!bt || phase !== 'hold') return;
    clearGlow(); setLapGuide(null); showToken++; hintOn = false;
    const to = steps[k].t0 + bt.t;
    if (bt.kind === 'laptop' || bt.kind === 'confirm') {
      if (host.t < to) host.setTime(to);
      b++; startBeat(); return;
    }
    phase = 'play'; render();
    if (host.t >= to - 0.01) { b++; startBeat(); }
    else host.play(to, () => { b++; startBeat(); });
  }
  function stepDone() {
    phase = 'done'; clearGlow(); setLapGuide(null);
    if (!['old'].includes(steps[k].ch)) { done.add(steps[k].id); store.set('pp.done', [...done]); }
    if (lap.flat) lap.setFlat(false);
    render(); renderList();
  }
  function showMe() {
    const bt = beats[b]; if (!bt || phase !== 'hold') return;
    if (isPhysical(bt) || bt.kind === 'confirm') { satisfy(); return; }
    hintOn = true; render();
    if (bt.kind === 'laptop') { lap.setFlat(true); setLapGuide(bt.goal); lapShowMe(bt.goal); }
  }
  function showFig() {
    const figs = (steps[k].figs || []);
    if (figs.length) host.openLightbox?.(host.IMG_BASE + host.IMAGES[figs[0].img], figs[0].cap);
  }
  function hint() { hintOn = true; const bt = beats[b]; if (bt && isPhysical(bt)) setGlow(bt.targets); if (bt?.kind === 'laptop') setLapGuide(bt.goal); render(); }

  // ------------------------------------------------------------------ 3D picking, glow and marker
  function related(a, target, t) {
    if (a === target) return true;
    for (let id = a, n = 0; id && n < 8; n++) { const s = D.objs[id] ? D.stateAt(id, t) : null; id = s?.frame; if (id === target) return true; }
    return false;
  }
  const nameOf = id => { if (String(id).startsWith('wire:')) { const g = host.wires.find(w => w.userData.partId === id); return g ? `${g.userData.spec.color} wire` : 'wire'; } return parts[id]?.manualName || parts[id]?.name || id; };
  function click(e) {
    if (!active || !world) return;
    const id = host.pick(e); if (!id) return;
    if (BTN[id]) { world.fw.button(BTN[id]); toastAt(e, `${BTN_NAME[BTN[id]]} button pressed`); return; }
    const bt = beats[b];
    if (id === 'laptop' && bt?.kind === 'laptop') { lap.setFlat(true); return; }
    if (phase !== 'hold' || !bt || !isPhysical(bt)) { toastAt(e, nameOf(id)); return; }
    const tt = host.t;
    if ((bt.targets || []).some(tg => related(id, tg, tt))) { satisfy(); return; }
    misses[k] = (misses[k] || 0) + 1;
    toastAt(e, `Not that one: that is the ${nameOf(id)}`, true);
    if (!guided && misses[k] >= 3 && !hintOn) { hintOn = true; setGlow(bt.targets); render(); }
    else render();
  }
  function setGlow(ids) {
    clearGlow(); glowIds = (ids || []).filter(id => parts[id]);
    for (const id of glowIds) parts[id].obj.traverse(o => {
      if (!o.isMesh || o.userData._ppMat) return;
      o.userData._ppMat = o.material;
      o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
    });
    if (!markerEl) { markerEl = document.createElement('div'); markerEl.className = 'pp-marker'; markerEl.innerHTML = '<span>click here</span><i></i>'; $('#app').appendChild(markerEl); }
  }
  function clearGlow() {
    for (const id of glowIds) parts[id]?.obj.traverse(o => {
      if (!o.isMesh || !o.userData._ppMat) return;
      const c = o.material; o.material = o.userData._ppMat; delete o.userData._ppMat;
      (Array.isArray(c) ? c : [c]).forEach(m => m.dispose?.());
    });
    glowIds = []; if (markerEl) markerEl.style.opacity = 0;
  }
  const _bb = new THREE.Box3(), _c = new THREE.Vector3();
  function updateGlow(now) {
    if (!glowIds.length) return;
    const u = 0.5 + 0.5 * Math.sin(now * 0.006);
    let best = null;
    for (const id of glowIds) {
      const o = parts[id].obj; let vis = o.visible; for (let q = o.parent; q && vis; q = q.parent) vis = q.visible;
      o.traverse(m => { if (!m.isMesh || !m.userData._ppMat) return; for (const mt of Array.isArray(m.material) ? m.material : [m.material]) if (mt.emissive) { mt.emissive.setRGB(0.05, 0.75, 0.62); mt.emissiveIntensity = 0.25 + 0.6 * u; } });
      if (vis && !best) { _bb.setFromObject(o); if (!_bb.isEmpty()) best = _bb.clone(); }
    }
    if (markerEl) {
      if (!best) { markerEl.style.opacity = 0; return; }
      // the pin goes under the part (step labels sit above parts), pointing up at it
      const r = host.canvas.getBoundingClientRect(), rb = $('#app').getBoundingClientRect();
      let sx = 0, sy = -Infinity, n = 0;
      for (let i = 0; i < 8; i++) {
        const v = V(i & 1 ? best.max.x : best.min.x, i & 2 ? best.max.y : best.min.y, i & 4 ? best.max.z : best.min.z).project(S.camera);
        if (v.z > 1) continue; sx += v.x; n++; sy = Math.max(sy, -v.y);
      }
      if (!n) { markerEl.style.opacity = 0; return; }
      const vx = sx / n, vy = -sy;
      if (Math.abs(vx) > 1.05 || vy < -1.05 || vy > 1.05) { markerEl.style.opacity = 0; return; }
      const x = (vx + 1) / 2 * r.width + r.left - rb.left, y = Math.min((1 - vy) / 2 * r.height + r.top - rb.top, r.bottom - rb.top - 34);
      markerEl.style.opacity = 1; markerEl.style.transform = `translate(${x.toFixed(1)}px, ${(y + 4 + 5 * u).toFixed(1)}px) translate(-50%, 0)`;
    }
  }
  function toastAt(e, text, bad) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'pp-toast'; $('#app').appendChild(toastEl); }
    const rb = $('#app').getBoundingClientRect();
    toastEl.textContent = text; toastEl.classList.toggle('bad', !!bad);
    toastEl.style.left = (e.clientX - rb.left) + 'px'; toastEl.style.top = (e.clientY - rb.top) + 'px';
    toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 1600);
  }
  function toast(text) {
    const r = host.canvas.getBoundingClientRect();
    toastAt({ clientX: r.left + r.width / 2, clientY: r.top + 70 }, text, false);
  }

  // ------------------------------------------------------------------ the Practice panel
  const ICON_OK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';
  function promptOf(bt) {
    if (!bt) return '';
    return esc(bt.prompt || (bt.kind === 'laptop' ? goalLabel(bt.goal) : ''));
  }
  function render() {
    if (!active) return;
    const s = steps[k], c = host.chapterOf(s.ch), bt = beats[b];
    if (!mods) { card.innerHTML = loadErr ? `<p class="pp-err">Practice could not load: ${esc(loadErr.message || loadErr)}</p>` : '<p class="pp-loading">Loading the practice laptop and firmware…</p>'; return; }
    const dots = beats.map((x, i) => `<i class="${i < b || phase === 'done' ? 'ok' : i === b && phase !== 'done' ? 'cur' : ''}" title="${esc(x.prompt || goalLabel(x.goal) || '')}"></i>`).join('');
    let body = '';
    if (phase === 'done') {
      body = `<div class="pp-done">${ICON_OK}<div><b>Step done.</b>${misses[k] ? ` ${misses[k]} wrong click${misses[k] > 1 ? 's' : ''}.` : ''}</div></div>
        <div class="pp-actions"><button class="primary" data-pp="next" ${k >= steps.length - 1 ? 'disabled' : ''}>Next step →</button><button data-pp="again">Do it again</button></div>`;
    } else if (phase === 'play' && !bt && beats.length) {
      body = `<div class="pp-beat playing"><div class="pp-prompt">…</div></div><div class="pp-actions"><button data-pp="skip" class="ghost">Skip step</button></div>`;
    } else if (!beats.length) {
      body = `<p class="pp-note">Nothing to do in this step: read what the documents say below, then go on.</p>
        <div class="pp-actions"><button class="primary" data-pp="finish">Done reading</button></div>`;
    } else if (bt) {
      const kindTxt = { pick: 'Pick up', place: 'Put it in place', press: 'Press', hold: 'Hold', laptop: 'On the laptop', confirm: 'Off screen' }[bt.kind] || '';
      const playing = phase === 'play';
      body = `<div class="pp-beat ${playing ? 'playing' : ''}">
          <div class="pp-kind">${esc(kindTxt)} <span>${b + 1} of ${beats.length}</span></div>
          <div class="pp-prompt">${playing ? '…' : promptOf(bt)}</div>
          ${hintOn && bt.hint && !playing ? `<div class="pp-hint">${esc(bt.hint)}</div>` : ''}
          ${bt.kind === 'laptop' && !playing ? `<div class="pp-goal">Goal: ${esc(goalLabel(bt.goal))}</div>` : ''}
        </div>
        <div class="pp-actions">
          ${bt.kind === 'confirm' && !playing ? `<button class="primary" data-pp="confirm">${esc(bt.button || 'Done')}</button>` : ''}
          ${bt.kind === 'laptop' && !playing ? `<button class="primary" data-pp="flat">Open the laptop screen</button>` : ''}
          ${!playing && bt.kind !== 'confirm' ? `<button data-pp="hint">Hint</button><button data-pp="show">Show me</button>` : ''}
          ${!playing && bt.kind === 'laptop' && (s.figs || []).length ? `<button data-pp="fig">The manual’s screenshot</button>` : ''}
          <button data-pp="skip" class="ghost">Skip step</button>
        </div>`;
    }
    const samples = (k >= I_ODCAL && k < idx('tubing')) ? `<div class="pp-samples"><div class="pp-sub">Practice sample in the vial</div>${SAMPLES.map((x, i) => `<button data-sample="${i}" class="${i === sampleIdx ? 'on' : ''}">${esc(x.name)} · OD600 ${x.od}</button>`).join('')}
      <p>OD600 values from the README’s example calibration points; the IR the simulated sensor reads for them is simulated.</p></div>` : '';
    card.innerHTML = `
      <div class="meta"><span class="chip" style="--c:${c.color}">${esc(c.name)}</span><span class="stepno">${k + 1} / ${steps.length}</span></div>
      <h2>${esc(s.title)}</h2>
      <div class="pp-mode" role="group" aria-label="Practice mode"><button data-mode="guided" class="${guided ? 'on' : ''}">Guided</button><button data-mode="test" class="${!guided ? 'on' : ''}">Test me</button></div>
      ${beats.length ? `<div class="pp-dots">${dots}</div>` : ''}
      ${body}
      ${samples}
      <details class="pp-docs"><summary>What the documents say</summary>${s.lead ? `<p class="lead">${s.lead}</p>` : ''}${host.docsHtml(s)}</details>
      <p class="pp-sim">Practice laptop: the V1.1 interface and the V1 firmware are simulated from their source code. Readings (IR, OD, temperatures) and the practice samples are simulated, not measured.</p>`;
    card.querySelectorAll('[data-pp]').forEach(btn => btn.addEventListener('click', () => {
      const a = btn.dataset.pp;
      if (a === 'next') goStepP(k + 1); else if (a === 'again') goStepP(k, { rebuild: true }); else if (a === 'finish') stepDone();
      else if (a === 'confirm') satisfy(); else if (a === 'flat') lap.setFlat(true); else if (a === 'hint') hint(); else if (a === 'show') showMe(); else if (a === 'fig') showFig();
      else if (a === 'skip') skipStep();
    }));
    card.querySelectorAll('[data-mode]').forEach(btn => btn.addEventListener('click', () => {
      guided = btn.dataset.mode === 'guided'; store.set('pp.guided', guided);
      const cur = beats[b]; if (cur && isPhysical(cur) && phase === 'hold') { if (guided) setGlow(cur.targets); else if (!hintOn) clearGlow(); }
      if (cur && cur.kind === 'laptop' && phase === 'hold') setLapGuide(guided || hintOn ? cur.goal : null);
      render();
    }));
    card.querySelectorAll('[data-sample]').forEach(btn => btn.addEventListener('click', () => { sampleIdx = +btn.dataset.sample; render(); }));
    card.querySelectorAll('figure img').forEach(im => im.addEventListener('click', () => host.openLightbox?.(im.src, im.alt)));
    lap?.setPrompt(bt && phase === 'hold' ? `<b>${esc(s.title)}</b><span>${promptOf(bt)}</span>` : `<b>${esc(s.title)}</b>`);
    $('#tpChapter').textContent = c.name; $('#tpChapter').style.setProperty('--c', c.color); $('#tpTitle').textContent = s.title;
  }
  function skipStep() {
    // jump to the end state of the step: apply the next step's preset so the laptop matches
    clearGlow(); setLapGuide(null); showToken++; host.hold(); host.setTime(steps[k].t0 + steps[k].dur - 0.05);
    if (k + 1 < steps.length) applyPreset(k + 1);
    phase = 'done'; render(); renderList();
  }
  function renderList() {
    if (!list) return;
    let html = '', lastCh = null;
    steps.forEach((s, i) => {
      if (s.ch !== lastCh) { const c = host.chapterOf(s.ch); html += `<li class="chap" style="--c:${c.color}">${esc(c.name)}</li>`; lastCh = s.ch; }
      html += `<li class="s ${i === k ? 'cur' : ''} ${done.has(s.id) ? 'done pp-ok' : ''}" data-i="${i}"><span class="n">${done.has(s.id) ? '✓' : i + 1}</span><span>${esc(s.title)}</span></li>`;
    });
    list.innerHTML = html;
    list.querySelectorAll('li.s').forEach(li => li.addEventListener('click', () => goStepP(+li.dataset.i)));
  }

  // ------------------------------------------------------------------ per frame
  let lastNow = performance.now();
  function frame(t, W, kk, dt) {
    if (!active || !world) return;
    const now = performance.now(), rdt = Math.min(0.1, (now - lastNow) / 1000); lastNow = now;
    const inp = physical(t);
    // the board runs on USB or 12 V (fwsim starts it on power-up by itself); switching the 12 V off and on while the USB
    // cable powers it does not restart it
    if (inp.usb !== world.inputs.usb && !inp.usb) world.link._drop();
    world.inputs = inp;
    const vial = vialInput(t, W);
    world.fw.setInputs({ ...inp, vial, ambientC: AMBIENT_C });
    world.fw.tick(rdt);
    // the calibration needle in the 15 mL tube: pumped volume fills it (pump calibration)
    if (k === I_PUMPCAL && W.calNeedle && parts.calConical) {
      const p = new THREE.Vector3().setFromMatrixPosition(W.calNeedle); _bb.setFromObject(parts.calConical.obj);
      const inside = p.x > _bb.min.x - 6 && p.x < _bb.max.x + 6 && p.z > _bb.min.z - 6 && p.z < _bb.max.z + 6 && p.y > _bb.min.y;
      if (inside && !conical.inTube) conical.base = conical.ml; conical.inTube = inside;
    }
    updateGlow(now);
    if (lapGuideGoal) refreshLapGuide(false);
    lap.layout();
    if (pump.pending && !pump.done) queueCheck();
    if (beats[b]?.kind === 'laptop' && phase === 'hold') checkGoal();
  }
  // channels the firmware drives in Practice (the Watch timeline value v is replaced)
  function channel(name, v, t) {
    if (!active || !world) return v;
    const fw = world.fw, on12 = world.inputs.power12v, out = fw.outputs || {};
    switch (name) {
      case 'lcd': return on12 && fw.isFlashed !== false && (fw.state?.powered ?? true) ? (fw.lcd || null) : null;
      case 'pumpRun': return on12 && out.pump > 0 ? out.pump - 1 : -1;
      case 'stir': return on12 && out.stir ? 1 : 0;
      case 'flow': return on12 && out.pump === 1 ? 'calTubeIn,calTubeOut' : '';
      case 'lvl:calConical': return k === I_PUMPCAL ? Math.min(1.35, conical.ml / 10) : v;
      default: return v;
    }
  }
  // The camera in Practice. Watch eases into each step's view on timeline time, which stands still while the learner
  // works, so Practice uses each moment's settled view and eases toward it on wall-clock time. While a physical beat
  // waits and its target is out of that view, the view turns and steps back to frame the target; laptop beats look at
  // the laptop screen.
  let camCur = null, camLast = 0;
  const _cam = new THREE.PerspectiveCamera();
  function camera(kk, local, camFor) {
    const now = performance.now();
    if (!camCur || now - camLast > 250) camCur = { pos: S.camera.position.clone(), tgt: S.controls.target.clone() };
    const dt = Math.min(0.1, (now - camLast) / 1000); camLast = now;
    const goal = camGoal(kk, local, camFor), a = 1 - Math.exp(-dt * 4);
    camCur.pos.lerp(goal.pos, a); camCur.tgt.lerp(goal.tgt, a);
    return { pos: camCur.pos.clone(), tgt: camCur.tgt.clone() };
  }
  function settledLocal(s, local) {
    const sw = (s.cams || []).map(c => c[0]);
    const last = Math.max(0, ...sw.filter(x => x <= local + 1e-6)), next = sw.find(x => x > local + 1e-6);
    let L = Math.max(local, last + 1.7); if (next != null) L = Math.min(L, next - 0.01);
    return L;
  }
  function camGoal(kk, local, camFor) {
    const bt = beats[b], holding = active && bt && phase === 'hold' && kk === k;
    if (holding && bt.kind === 'laptop' && !lap.flat) return laptopCam();
    const cam = camFor(kk, settledLocal(steps[kk], local));
    return holding && isPhysical(bt) ? frameTargets(cam, bt.targets) : cam;
  }
  const visibleChain = o => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
  function frameTargets(cam, ids) {
    const box = new THREE.Box3(), bb = new THREE.Box3(); let any = false;
    for (const id of ids || []) { const o = parts[id]?.obj; if (!o || !visibleChain(o)) continue; bb.setFromObject(o); if (!bb.isEmpty()) { box.union(bb); any = true; } }
    if (!any) return cam;
    _cam.fov = S.camera.fov; _cam.aspect = S.camera.aspect; _cam.near = S.camera.near; _cam.far = S.camera.far; _cam.updateProjectionMatrix();
    const inView = (pos, tgt) => {
      _cam.position.copy(pos); _cam.lookAt(tgt); _cam.updateMatrixWorld(true);
      for (let i = 0; i < 8; i++) {
        const v = V(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(_cam);
        if (v.z > 1 || Math.abs(v.x) > 0.86 || Math.abs(v.y) > 0.8) return false;
      }
      return true;
    };
    if (inView(cam.pos, cam.tgt)) return cam;
    const c = box.getCenter(V(0, 0, 0)), r = Math.max(8, box.getSize(V(0, 0, 0)).length() / 2);
    const dir = cam.pos.clone().sub(cam.tgt), dist = dir.length(); dir.normalize();
    const vh = S.camera.fov * Math.PI / 360, hh = Math.atan(Math.tan(vh) * S.camera.aspect), half = Math.min(vh, hh);
    for (const f of [0.6, 0.8, 1]) {   // keep as much of the step's view as possible: move the aim only part of the way first
      const tgt = cam.tgt.clone().lerp(c, f), need = (r + c.distanceTo(tgt)) / Math.sin(half) * 1.12;
      const d = Math.min(Math.max(dist, need), need * 2.4), pos = tgt.clone().addScaledVector(dir, d);
      if (inView(pos, tgt) || f === 1) return { pos, tgt };
    }
    return cam;
  }
  function laptopCam() {
    const m = host.P.laptop.userData.screenNode.matrixWorld;
    const c = V(0, 0, 0).setFromMatrixPosition(m), n = V(0, 0, 1).transformDirection(m);
    const geo = host.P.laptop.userData.screenNode.geometry; geo.computeBoundingBox(); const w = geo.boundingBox.max.x - geo.boundingBox.min.x, h = geo.boundingBox.max.y - geo.boundingBox.min.y;
    const fov = S.camera.fov * Math.PI / 180, hfov = 2 * Math.atan(Math.tan(fov / 2) * S.camera.aspect);
    const dist = Math.max((w / 2) / Math.tan(hfov / 2), (h / 2) / Math.tan(fov / 2)) / 0.84;
    return { pos: c.clone().addScaledVector(n, dist).add(V(0, dist * 0.08, 0)), tgt: c };
  }
  const hideHands = () => active && beats[b]?.kind === 'laptop' && phase === 'hold';

  return {
    async enter(kk) {
      active = true; document.body.classList.add('practice');
      if (!lap) { lap = createLapScreen({ host, container: $('#app'), screenMesh: host.P.laptop.userData.screenNode, camera: S.camera, canvas: host.canvas }); lap.onFlatChange(() => render()); }
      lap.show(true); render();
      try { await load(); } catch { render(); return; }
      if (!active) return;
      goStepP(world && kk === k ? k : kk);
    },
    leave() { active = false; clearGlow(); setLapGuide(null); showToken++; lap?.show(false); lap?.setFlat(false); document.body.classList.remove('practice', 'pp-lapflat'); },
    click, frame, channel, camera, hideHands,
    get active() { return active; },
    get world() { return world; },
    get state() { return { k, b, phase, beats, guided }; },
    satisfy, goStep: i => goStepP(i), lap: () => lap,
  };
}

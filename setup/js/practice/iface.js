// OpenEvo V1.1 interface: practice mock of the MAIN PAGE and its connect / run lifecycle.
//
// What it copies: the page that "2026-06-17_OpenEvo_Interface_V1.1.py" (PY below) serves at http://localhost:8080 with
// NiceGUI 3.4.1, and what that program does behind the page:
//   main_page()                  PY L4622-5262   layout, Go Global, Copy, Close Tab, axis inputs, status bar, charts
//   ArduinoConnection            PY L1105-1510   port scan, PING/PONG check, send_command, read_data, USB watchdog
//   connect_and_sync()           PY L3221-3346   startup dialog, start_new_experiment(), resume_experiment()
//   start_stop_experiment()      PY L3713-3801   Connect / Pause / Resume button
//   skip / jump                  PY L3803-3859
//   update_data()                PY L1776-2716   the 2 s background loop that reads the serial port
//   handle_state_handshake()     PY L1519-1775
//   update_ui_elements()         PY L2717-3021   status bar, OD chart, Peak chart, Slope
//   loaders                      PY L5284-5620   load_config_from_arduino(_sd), LED calibration, cycle program
//   tunnel                       PY L559-751, L891-953  Go Global (the tunnel URL is SIMULATED)
// Specs: work/setup/practice_spec/main_page.md and connect_run.md (their CHECKER CORRECTIONS were applied).
// Every string the page shows or the program prints is copied from PY (emoji, case and spacing kept). Behaviour follows
// the code, quirks included (see the "quirk" comments). Numbers that no document gives are marked SIMULATED and are
// labelled in the page (purple dashed chip) or in the console (a segment { t, sim }).
//
// Contract (practice_design.md §3.6):
//   createInterface(root, { link, bus, store, clock }) -> api
//   api.el, api.destroy(), api.state, api.preset(p), api.onConsole(cb) -> off
//   extras: api.setLoopCounters({ hb, mem }) lets the host continue the background-loop counters it printed before
//           the page existed (os.js prints the heartbeat until then); api.readData() for tests.
//   bus events: if:command {line}, if:toast {text,type}, if:dialog {name,open}, if:connected {ok,port},
//               if:clocksSynced / if:configSaved / if:programSaved (from iface_dialogs.js), if:runStarted {fresh},
//               if:paused {source}, if:resumed {source}
//               extra: if:disconnected {}, if:closeTabRequested {}, if:globalAccess {online, url}
//
// Timing model. The Python program has one event loop. Its `time.sleep` calls (find_arduino, verify_connection,
// sync_config_to_arduino) freeze that loop: clicks queue up, the 2 s update loop waits and toasts are delivered late.
// Here block() reproduces that: while blocked, clicks and toasts are queued and released afterwards. `await
// asyncio.sleep` waits do not block (wait()). The firmware simulator keeps running in real time meanwhile, as the board
// does. Serial lines go into one receive queue that every reader drains (readData), so readers compete for replies
// exactly as they do in PY (a loader can swallow a reply the update loop wanted, and the other way round).

import { ui, COLORS } from './ui.js';
import { openConfigDialog, openManualPump, syncClocks, openCycleEditor, openLoadCsv } from './iface_dialogs.js';

// ───────────────────────────────────────────────────────────────── constants from PY

const DEFAULT_CONFIG = { // config_data, PY L192-233 (key order kept: json.dump writes it in this order)
  temperature: 30.0, stirring_speed: 90, led_brightness: 500, threshold: 5.0,
  ir_low: 13825, od_low: 0.0, ir_mid1: 5496, od_mid1: 1.0, ir_mid2: 3000, od_mid2: 2.5, ir_high: 1224, od_high: 5.0,
  ir_mid: 5496, od_mid: 1.0, ir_zero: 6800, od_zero: 1.0, ir_target: 1300, od_target: 5.0,
  pump_speeds: [1161, 1162, 1162, 1161], max_dispensations: 400, slope: -0.00072727, intercept: 5.945455,
};
// Keys that hold a Python float on every code path (decides 30.0 vs 30 in prints, commands and JSON).
const FLOAT_KEYS = new Set(['temperature', 'threshold', 'od_low', 'od_mid1', 'od_mid2', 'od_high', 'od_mid', 'od_zero',
  'od_target', 'slope', 'intercept', 'inverseA', 'inverseB', 'r_squared']);
const DEFAULT_STEPS = () => [ // working_program, PY L1066-1079 (also the hard-coded fallback at PY L3474-3486)
  { media_type: 'NEUTRAL', led_brightness: 0 }, { media_type: 'NEUTRAL', led_brightness: 0 },
  { media_type: 'NEGATIVE', led_brightness: 0 }, { media_type: 'NEGATIVE', led_brightness: 0 },
  { media_type: 'NEUTRAL', led_brightness: 0 }, { media_type: 'NEUTRAL', led_brightness: 0 },
  { media_type: 'POSITIVE', led_brightness: 50 }, { media_type: 'POSITIVE', led_brightness: 50 },
  { media_type: 'POSITIVE', led_brightness: 50 },
];
const CSV_HEADER = ['unixTime', 'upTime', 'OD940', 'infraredReading', 'ambientTemp', 'mediaTemp', 'heaterPlateTemp',
  'totalCycleCount', 'currentCycle', 'currentStep', 'mediaType', 'Dilution_Event', 'LED_Channel', 'LED_Percent']; // PY L3519
const OD_MEASUREMENT_DUTY_CYCLE = 0.885; // PY L990
const MAX_PEAKS = 50, MAX_DATA_POINTS = 103680; // PY L2414, L2505
const LOOP_S = 2.0; // _serial_update_loop: await update_data(); await asyncio.sleep(2.0)  (PY L8018-8025)

// SIMULATED: what a tunnel URL looks like. This is the example URL in the Interface Manual (p. 21); a real tunnel gets
// a new random four-word URL every session.
const SIM_TUNNEL_URL = 'https://joint-dozen-multiple-engage.trycloudflare.com';
const SIM_TUNNEL_NOTE = 'Simulated: the tunnel URL is the example from the Interface Manual (p. 21). A real tunnel gets a new random URL each session.';
// SIMULATED: how long cloudflared takes to print its URL after the 2 s cleanup (PY: "takes ~10 seconds", up to 30 s).
const SIM_TUNNEL_WAIT_S = 8;
// SIMULATED: pyserial's error text when the USB cable is pulled on Windows (not in the documents).
const SIM_SERIAL_ERR = "ClearCommError failed (PermissionError(13, 'The device does not recognize the command.', None, 22))";
const SIM_WRITE_ERR = "WriteFile failed (PermissionError(13, 'The device does not recognize the command.', None, 22))";
// The interface's working folder (the run script cd's to the release folder). SIMULATED: where the zip was extracted.
const IFACE_DIR = 'C:\\Users\\User\\Downloads\\OpenEvo_2026-06-17_Release_V1.1';

// ───────────────────────────────────────────────────────────────── Python formatting helpers

class PyError extends Error { constructor(msg, type = 'Exception') { super(msg); this.pyType = type; } }

function pyFloatRepr(x) { // repr(float)
  if (Number.isNaN(x)) return 'nan';
  if (x === Infinity) return 'inf';
  if (x === -Infinity) return '-inf';
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0';
  const sign = x < 0 ? '-' : '';
  const [mant, expS] = Math.abs(x).toExponential().split('e');
  const exp = parseInt(expS, 10);
  const digits = mant.replace('.', '');
  if (exp < -4 || exp >= 16) {
    const m = digits.length > 1 ? digits[0] + '.' + digits.slice(1) : digits;
    return sign + m + 'e' + (exp < 0 ? '-' : '+') + String(Math.abs(exp)).padStart(2, '0');
  }
  if (exp >= 0) {
    if (digits.length <= exp + 1) return sign + digits + '0'.repeat(exp + 1 - digits.length) + '.0';
    return sign + digits.slice(0, exp + 1) + '.' + digits.slice(exp + 1);
  }
  return sign + '0.' + '0'.repeat(-exp - 1) + digits;
}
function pyInt(n) { const t = Math.trunc(n); return String(t === 0 ? 0 : t); }
function pyFixed(x, d) { // format(x, '.{d}f'): exact binary value, ties to even
  if (typeof x !== 'number') throw new PyError(`unsupported format string passed to ${x === null || x === undefined ? 'NoneType' : 'str'}.__format__`, 'TypeError');
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x > 0 ? 'inf' : '-inf';
  const neg = x < 0 || Object.is(x, -0);
  const full = Math.abs(x) >= 1e21 ? BigInt(Math.abs(x)).toString() + '.' + '0'.repeat(100) : Math.abs(x).toFixed(100);
  let [ip, fp] = full.split('.');
  const keep = fp.slice(0, d), rest = fp.slice(d);
  let up = false;
  if (rest.length) {
    const first = rest.charCodeAt(0) - 48, tail = /[1-9]/.test(rest.slice(1));
    if (first > 5 || (first === 5 && tail)) up = true;
    else if (first === 5) up = ((d > 0 ? keep : ip).slice(-1).charCodeAt(0) - 48) % 2 === 1;
  }
  let digits = ip + keep;
  if (up) {
    const a = digits.split(''); let i = a.length - 1;
    while (i >= 0) { if (a[i] === '9') { a[i] = '0'; i--; } else { a[i] = String.fromCharCode(a[i].charCodeAt(0) + 1); break; } }
    if (i < 0) a.unshift('1');
    digits = a.join('');
  }
  ip = digits.slice(0, digits.length - d).replace(/^0+(?=\d)/, '') || '0';
  fp = digits.slice(digits.length - d);
  const s = ip + (d > 0 ? '.' + fp : '');
  return (neg && /[1-9]/.test(s) ? '-' : (neg && Object.is(x, -0) ? '-' : '')) + s;
}
function pyRound(x) { // round(x) -> int, ties to even
  const f = Math.floor(x), r = x - f;
  if (r > 0.5) return f + 1;
  if (r < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}
const pyBool = b => (b ? 'True' : 'False');
function pyStrRepr(s) { // repr(str)
  s = String(s);
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = '';
  for (const ch of s) {
    if (ch === '\\') out += '\\\\';
    else if (ch === q) out += '\\' + q;
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else out += ch;
  }
  return q + out + q;
}
const pyListRepr = arr => '[' + arr.map(pyStrRepr).join(', ') + ']';
function pyVal(v, isFloat) { // f'{v}'
  if (typeof v === 'boolean') return pyBool(v);
  if (v === null || v === undefined) return 'None';
  if (typeof v === 'number') return isFloat ? pyFloatRepr(v) : (Number.isInteger(v) ? pyInt(v) : pyFloatRepr(v));
  if (Array.isArray(v)) return '[' + v.map(x => pyVal(x, isFloat)).join(', ') + ']';
  return String(v);
}
function pyIntParse(s) { // int(str)
  const t = String(s);
  if (!/^\s*[+-]?\d+\s*$/.test(t)) throw new PyError(`invalid literal for int() with base 10: ${pyStrRepr(t)}`, 'ValueError');
  return parseInt(t, 10);
}
function pyFloatParse(s) { // float(str)
  const t = String(s).trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t) && !/^[+-]?(inf|infinity|nan)$/i.test(t)) throw new PyError(`could not convert string to float: ${pyStrRepr(String(s))}`, 'ValueError');
  return parseFloat(t.replace(/^([+-]?)inf(inity)?$/i, '$1Infinity'));
}
const pyStrip = s => String(s).replace(/^[\s\u0000]+|[\s\u0000]+$/g, '');
function addCommas(x) { // ECharts formatUtil.addCommas
  if (typeof x !== 'number' || !Number.isFinite(x)) return String(x);
  const parts = String(x).split('.');
  return parts[0].replace(/(\d{1,3})(?=(?:\d{3})+(?!\d))/g, '$1,') + (parts.length > 1 ? '.' + parts[1] : '');
}
function jsonDump(value, keyIsFloat = () => false, indent = 2) { // json.dump(..., indent=2)
  const pad = n => ' '.repeat(n * indent);
  const enc = (v, d, key) => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (typeof v === 'number') return (keyIsFloat(key) || !Number.isInteger(v)) ? pyFloatRepr(v).replace('inf', 'Infinity').replace('nan', 'NaN') : pyInt(v);
    if (typeof v === 'string') return JSON.stringify(v).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
    if (Array.isArray(v)) return v.length ? '[\n' + v.map(x => pad(d + 1) + enc(x, d + 1, key)).join(',\n') + '\n' + pad(d) + ']' : '[]';
    const ks = Object.keys(v);
    return ks.length ? '{\n' + ks.map(k => pad(d + 1) + JSON.stringify(k) + ': ' + enc(v[k], d + 1, k)).join(',\n') + '\n' + pad(d) + '}' : '{}';
  };
  return enc(value, 0, null);
}
const two = n => String(n).padStart(2, '0');
const fmtLocal = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
const fmtUtc = d => `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
const stampLocal = d => `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
const titleCase = s => String(s).toLowerCase().replace(/(^|[^a-z])([a-z])/g, (m, a, b) => a + b.toUpperCase()); // str.title()

// ───────────────────────────────────────────────────────────────── the interface

export function createInterface(root, { link, bus, store, clock } = {}) {
  const emit = (type, data) => { try { bus?.emit?.(type, data); } catch (e) { console.error(e); } };
  const now = () => (clock?.now ? clock.now() : Date.now());
  const sget = (k, d) => { try { return store?.get ? store.get(k, d) : d; } catch (e) { return d; } };
  const sset = (k, v) => { try { store?.set?.(k, v); } catch (e) { console.error(e); } };

  let destroyed = false;
  const timers = new Set();
  const later = (ms, fn) => { const id = setTimeout(() => { timers.delete(id); if (!destroyed) fn(); }, ms); timers.add(id); return id; };
  const wait = s => (destroyed ? new Promise(() => {}) : new Promise(res => later(Math.max(0, s * 1000), res)));

  // ---------------------------------------------------------------- console (the run console window)
  const consoleSubs = new Set();
  const history = [];
  function print(...segs) { // print(...) in PY. A line is a string or an array of strings and { t, sim } segments.
    if (destroyed) return;
    const lines = [];
    if (segs.length === 1 && typeof segs[0] === 'string') for (const l of segs[0].split('\n')) lines.push(l);
    else lines.push(segs.length === 1 ? segs[0] : segs);
    for (const line of lines) {
      history.push(line); if (history.length > 400) history.shift();
      for (const cb of [...consoleSubs]) { try { cb(line); } catch (e) { console.error(e); } }
    }
  }
  const simSeg = (t, why) => ({ t, sim: why });
  function printPyError(e) { // NiceGUI logs an exception raised in an event handler (traceback abbreviated here)
    // iface_dialogs.js has its own PyError class (no pyType): recognise it by name and infer the Python type
    const isPy = e instanceof PyError || (e && e.constructor && e.constructor.name === 'PyError');
    if (!isPy) { console.error(e); return; }
    const m = String(e.message);
    const type = e.pyType || (/object has no attribute/.test(m) ? 'AttributeError'
      : /unsupported operand|not supported between|argument must be|unsupported format/.test(m) ? 'TypeError'
      : /division by zero/.test(m) ? 'ZeroDivisionError'
      : /index out of range/.test(m) ? 'IndexError'
      : /infinity to integer/.test(m) ? 'OverflowError' : 'ValueError');
    print(simSeg('Traceback (most recent call last): …', 'NiceGUI prints the full Python traceback here; it is shortened in the practice console'));
    print(`${type}: ${m}`);
  }

  // ---------------------------------------------------------------- the frozen event loop
  let blockDepth = 0;
  const clickQueue = [], toastQueue = [];
  let loopPending = false;
  function block() {
    blockDepth++;
    let done = false;
    return () => { if (done) return; done = true; blockDepth--; if (blockDepth === 0) unfreeze(); };
  }
  function unfreeze() {
    while (blockDepth === 0 && toastQueue.length) showToast(...toastQueue.shift());
    while (blockDepth === 0 && clickQueue.length) runHandler(clickQueue.shift());
    if (blockDepth === 0 && loopPending) { loopPending = false; later(0, loopTick); }
  }
  function runHandler(fn) {
    try {
      const r = fn();
      if (r && typeof r.then === 'function') r.catch(e => { if (!destroyed) printPyError(e); });
    } catch (e) { printPyError(e); }
  }
  // ui.notify / safe_notify. NiceGUI sends it when the event loop next gets control, so a toast issued just before a
  // blocking call (e.g. '🔌 Connecting to OpenEvo...' before find_arduino) only reaches the browser after the block.
  function toast(text, opts = {}) {
    if (destroyed) return;
    toastQueue.push([text, opts]);
    later(0, () => { if (blockDepth === 0) unfreeze(); });
  }
  function showToast(text, opts) {
    ui.toast(String(text), { type: opts.type || null, timeout: opts.timeout != null ? opts.timeout : 5000, position: opts.position || 'bottom', multiLine: !!opts.multiLine });
  }

  // ---------------------------------------------------------------- DOM: page, overlay layer, toasts
  const el = document.createElement('div');
  el.className = 'pm-if';
  const scroll = document.createElement('div'); scroll.className = 'pm-if-scroll';
  const layer = document.createElement('div'); layer.className = 'pm-if-layer';
  const toastLayer = document.createElement('div'); toastLayer.className = 'pm-if-toasts';
  el.append(scroll, layer, toastLayer);
  root.appendChild(el);
  const host = {
    layer, toastLayer,
    onToast: (text, type) => emit('if:toast', { text, type: type || null }),
    onDialog: (name, open) => emit('if:dialog', { name, open }),
    dispatch: fn => { if (destroyed) return; if (blockDepth > 0) clickQueue.push(fn); else runHandler(fn); },
  };
  ui.setHost(host);
  const claimHost = () => { if (ui.getHost() !== host) ui.setHost(host); };
  el.addEventListener('pointerdown', claimHost, true);

  // ---------------------------------------------------------------- Python module state (globals)
  const newArduino = () => ({ ser: false, connected: false, port: null, lastDataTime: 0, lastKeepaliveTime: 0,
    everReceived: false, monitorRunning: false, userInitiated: false });
  const S = {
    arduino: newArduino(),          // arduino = ArduinoConnection() at module load (PY L1509); None after a crashed connect
    portDead: false,                // the USB link dropped; the next read/write raises like pyserial
    connectInProgress: false, isRunning: false, isPaused: false, configUpdating: false, isGlobal: false,
    config: JSON.parse(JSON.stringify(DEFAULT_CONFIG)),
    program: { steps: DEFAULT_STEPS(), cycles_per_led_change: 1 },
    ledCal: { 1: { intensity: 0.0, wavelength: '' }, 2: { intensity: 0.0, wavelength: '' }, 3: { intensity: 0.0, wavelength: '' },
      4: { intensity: 0.0, wavelength: '' }, 5: { intensity: 0.0, wavelength: '' }, 6: { intensity: 0.0, wavelength: '' } },
    totalSteps: 9,
    currentCycle: 1, currentStep: 1, mediaTemp: 0.0, ambientTemp: 0.0, heaterTemp: 0.0, heaterPwm: 0,
    ledBrightness: 0,               // quirk: never updated (handle_state_handshake assigns a local), so it stays 0
    mediaType: 'NEUTRAL', prevMediaType: 'NEUTRAL', ledChannel: 1, currentOd: 0.0, currentIr: 0,
    stateCycle: 0, stateStep: 0, hasPrevData: false,
    sdStatus: 'Checking...', sdFree: 0,
    time: [], od: [], ir: [], unix: [], media: [], peakTimes: [], peakMedia: [], peakIntervals: [], mediaAreas: [],
    lastMediaType: 'NEUTRAL', lastMediaStart: 0, odRange: [0, 24],
    csv: null,                      // { name, rows[] } the local OEVO_log_*.csv
    counters: { disconnect: undefined, downsample: undefined, sd: undefined, mem: 0 },
    syncedClock: false, configSaved: false, programSaved: false, globalUrl: '',
  };
  let presetDrainUntil = 0, presetCaptureSd = false, presetSdLine = null, presetLoad = null;
  function presetTake(t) { // a line drained during preset(): keep what a real Connect would have learned from it
    if (presetCaptureSd && t.startsWith('$SD_STATUS')) presetSdLine = t;
    const L = presetLoad; if (!L) return;
    if (L.boot && (t.includes('OEVO.csv found on SD card') || t.includes('Restored state') || t.includes('Last line content:'))) S.hasPrevData = true;
    if (t.startsWith('$STATE,')) L.state = t;
    else if (t.startsWith('$PROGRAM_START')) { L.started = true; L.steps = []; const p = t.split(','); if (p.length >= 3) { try { L.cycles = pyIntParse(p[2]); } catch (e) { L.cycles = 1; } } }
    else if (t.startsWith('$PROGRAM_STEP') && L.started) {
      const p = t.split(',');
      if (p.length >= 5) { try { L.steps.push({ media_type: p[2], led_brightness: Math.max(0, Math.min(100, Math.trunc((pyIntParse(p[3]) / 4095.0) * 100))) }); } catch (e) { /* skipped like PY */ } }
    } else if (t.startsWith('$PROGRAM_END') && L.started) L.ended = true;
  }
  function presetApply() { // apply what presetTake() collected (silently)
    const L = presetLoad; presetLoad = null; if (!L) return;
    silent(() => {
      if (L.state) {
        const p = L.state.split(',');
        if (p.length >= 23 && pyStrip(p[p.length - 1]) !== '') {
          try { applyStateConfig(parseStateConfig(p, 'load'), 'load'); calculateAndUpdateCalibration(); } catch (e) { if (!(e instanceof PyError)) throw e; }
        }
      }
      if (L.cfg) { Object.assign(S.config, L.cfg); calculateAndUpdateCalibration(); } // a later step's saved values win
      if (L.state || L.cfg) writeFile('oevo_config.json', jsonDump(Object.assign({}, S.config), k => FLOAT_KEYS.has(k)));
      if (!L.keepProgram && L.ended && L.steps.length) { S.program = { steps: L.steps, cycles_per_led_change: L.cycles }; S.totalSteps = L.steps.length; }
    });
  }
  // load_config_on_startup() (PY L1009-1029): oevo_config.json from the working folder (os.js prints the line)
  (function loadConfigOnStartup() {
    const files = sget('files', null) || {};
    const txt = files['oevo_config.json'] ?? sget('oevo_config.json', null);
    if (typeof txt !== 'string') return;
    try { const saved = JSON.parse(txt); for (const k of Object.keys(S.config)) if (k in saved && k !== 'led_calibration') S.config[k] = saved[k]; }
    catch (e) { /* PY prints "⚠️ Could not load config on startup" before the page exists (os.js owns that console text) */ }
  })();
  // read_total_steps_from_cycler() (PY L5265-5283): no cycler.csv ships in the release folder
  (function readTotalSteps() {
    const files = sget('files', null) || {};
    const txt = files['cycler.csv'];
    if (typeof txt !== 'string') return;
    const dl = txt.split(/\r?\n/).slice(1).map(s => s.trim()).filter(Boolean);
    if (dl.length) S.totalSteps = dl.length;
  })();

  function writeFile(name, text) { // a file PY writes into its working folder
    const files = Object.assign({}, sget('files', null) || {});
    files[name] = text;
    sset('files', files);
    sset(name, text);
  }

  // ---------------------------------------------------------------- serial port (pyserial over the link)
  const rx = [];
  const lineSubs = new Set();
  const offLine = link?.onLine ? link.onLine(line => {
    if (destroyed) return;
    rx.push(String(line));
    if (rx.length > 20000) rx.splice(0, rx.length - 20000);
    for (const cb of [...lineSubs]) { try { cb(String(line)); } catch (e) { console.error(e); } }
  }) : null;
  const offDisc = link?.onDisconnect ? link.onDisconnect(() => { if (S.arduino && S.arduino.ser) S.portDead = true; }) : null;
  const portGone = () => S.portDead || !link?.isOpen;

  function sendCommand(command, async = false) { // ArduinoConnection.send_command / send_command_async
    const a = S.arduino;
    if (!a) throw new PyError("'NoneType' object has no attribute 'send_command" + (async ? '_async' : '') + "'", 'AttributeError');
    if (!a.ser) return;
    if (portGone()) {
      print(`❌ Connection lost during send_command${async ? '_async' : ''} '${command}': `, simSeg(SIM_WRITE_ERR, "pyserial's error text is not in the documents"));
      arduinoClose();
      return;
    }
    link.write(command);
    emit('if:command', { line: command });
    print(`📤 SENT: ${command}`);
  }
  function readData() { // ArduinoConnection.read_data
    const a = S.arduino;
    const lines = [];
    if (!a || !a.ser) return lines;
    if (presetDrainUntil) { // preset(): the boot lines find_arduino() would have consumed are dropped silently
      if (now() < presetDrainUntil && !portGone()) {
        if (rx.length) { a.lastDataTime = now(); a.everReceived = true; }
        for (const l of rx.splice(0)) presetTake(pyStrip(l));
        return lines;
      }
      presetDrainUntil = 0; presetCaptureSd = false;
      presetApply();
      // a "running" preset: the SD label shows what Start Fresh's CHECK_SD_STATUS reply would have set
      if (presetSdLine) { const l = presetSdLine; presetSdLine = null; silent(() => handleSdStatus(l)); }
    }
    if (portGone()) {
      print('❌ Serial read error - disconnecting: ', simSeg(SIM_SERIAL_ERR, "pyserial's error text is not in the documents"));
      arduinoClose();
      return lines;
    }
    while (rx.length) {
      const line = pyStrip(rx.shift());
      if (!line) continue;
      if (!line.startsWith('@')) print(`📡 ARDUINO: ${line}`);
      lines.push(line);
      a.lastDataTime = now();
      a.everReceived = true;
      if (!a.connected) { print('🔄 Connection restored - data received, updating connected flag'); a.connected = true; }
    }
    return lines;
  }
  function arduinoClose() { // ArduinoConnection.close
    const a = S.arduino; if (!a) return;
    const wasOpen = !!(a.ser || a.connected);
    a.monitorRunning = false; stopWatchdog();
    if (a.ser) { try { link.close(); } catch (e) { /* ignore */ } print('🔌 Serial port closed'); }
    a.ser = false; a.connected = false; a.userInitiated = false; a.everReceived = false;
    S.portDead = false; rx.length = 0;
    presetDrainUntil = 0; presetLoad = null; presetCaptureSd = false; presetSdLine = null;
    if (wasOpen) emit('if:disconnected', {}); // practice-only event: only when a port was actually open
  }

  // USB watchdog thread (PY L1143-1193), one pass per second while monitor_running
  let wdTimer = null;
  function startMonitor() {
    const a = S.arduino;
    if (!a || a.monitorRunning) return;
    a.monitorRunning = true;
    stopWatchdog();
    wdTimer = setInterval(watchdogPass, 1000);
    watchdogPass(); // the thread's first loop pass runs as soon as it starts (PY L1154), then every 1 s
    print('🛡️ USB Watchdog started');
  }
  function stopWatchdog() { if (wdTimer) { clearInterval(wdTimer); wdTimer = null; } }
  function watchdogPass() {
    const a = S.arduino;
    if (destroyed || !a || !a.monitorRunning) { stopWatchdog(); return; }
    const t = now() / 1000;
    // CASE 1 (reconnect scan) needs connected=False with user_initiated_connection=True; close() clears both flags and
    // stops this thread, so it never runs in V1.1.
    if (a.connected && t - a.lastDataTime / 1000 > 10) {
      print(`🛡️ Watchdog: No data for ${Math.trunc(t - a.lastDataTime / 1000)}s - sending PING`);
      try { sendCommand('PING'); } catch (e) { /* the thread swallows it */ }
    } else if (t - a.lastKeepaliveTime / 1000 > 2) sendKeepalive();
  }
  function sendKeepalive() { // PY L1440-1455
    const a = S.arduino;
    if (S.configUpdating) return;
    const t = now();
    if (t - a.lastKeepaliveTime > 30000 && a.ser) {
      if (portGone()) return; // the write fails; the except clause passes
      link.write('PING');
      emit('if:command', { line: 'PING' });
      a.lastKeepaliveTime = t;
      print(`💓 Keep-alive ping sent (last data: ${Math.trunc((t - a.lastDataTime) / 1000)}s ago)`);
    }
  }

  // find_arduino() + verify_connection() (PY L1195-1376). Synchronous in PY: the whole scan blocks the event loop.
  async function findArduino() {
    const release = block();
    try {
      const a = S.arduino;
      const ports = (link?.listPorts?.() || []).slice();
      print(`🔍 Found ${ports.length} serial ports: ${pyListRepr(ports.map(p => p.device))}`);
      const prio = p => { const d = String(p.description || '').toLowerCase();
        if (d.includes('ch340') || d.includes('ch341')) return 0; if (d.includes('cp210')) return 1; if (d.includes('ftdi')) return 2;
        if (d.includes('arduino')) return 3; if (d.includes('usb serial') || d.includes('usb-serial')) return 4; return 10; };
      ports.sort((x, y) => prio(x) - prio(y));
      for (const port of ports) {
        print(`🔍 Checking port: ${port.device} (description: ${port.description})`);
        const dev = String(port.device).toLowerCase(), desc = String(port.description || '').toLowerCase();
        // PY quirk (L1254-1255): 'ttyUSB' / 'ttyACM' are tested against port.device.lower(), so they can never match;
        // those two tests are left out here to behave the same.
        const isArduinoPort = dev.includes('usbserial') || dev.includes('usbmodem') ||
          dev.includes('wchusbserial') || desc.includes('arduino') || desc.includes('ch340') || desc.includes('ch341') || desc.includes('cp210') ||
          desc.includes('ftdi') || desc.includes('usb serial') || desc.includes('usb-serial') || desc.includes('usbser');
        const isSystemPort = dev.includes('debug') || dev.includes('bluetooth') || dev.includes('incoming') || dev.includes('jbl') ||
          dev.includes('airpods') || desc.includes('communications port') || desc.includes('com1)') || desc.includes('intel') ||
          desc.includes('amt') || desc.includes('active management') || desc.includes('sol') ||
          (desc.includes('modem') && !desc.includes('usb')) || desc.includes('fax');
        if (!(isArduinoPort && !isSystemPort)) {
          print(isSystemPort ? `⏭️ Skipping system port: ${port.device}` : `⏭️ Skipping non-Arduino port: ${port.device}`);
          continue;
        }
        print(`✅ Arduino-like port detected: ${port.device}`);
        print(`🔍 Attempting to connect to ${port.device}...`);
        rx.length = 0; S.portDead = false;
        let opened = false;
        try { opened = !!link.open(port.device); } catch (e) { opened = false; }
        if (!opened) {
          print(`❌ Failed to connect to ${port.device}: `, simSeg(`could not open port '${port.device}': FileNotFoundError(2, 'The system cannot find the file specified.', None, 2)`, "pyserial's error text is not in the documents"));
          a.connected = false;
          continue;
        }
        a.ser = true;
        print('🔍 Serial port opened, waiting for Arduino to reset and initialize...');
        await wait(3);
        S.hasPrevData = false;
        if (portGone()) { // ser.in_waiting raises on a dead port
          print(`❌ Failed to connect to ${port.device}: `, simSeg(SIM_SERIAL_ERR, "pyserial's error text is not in the documents"));
          try { link.close(); } catch (e) { /* ignore */ }
          a.ser = false; a.connected = false; S.portDead = false;
          continue;
        }
        while (rx.length) {
          const line = pyStrip(rx.shift());
          if (!line) continue;
          print(`📥 Init: ${line}`);
          if (line.includes('OEVO.csv found on SD card') || line.includes('Restored state') || line.includes('Last line content:')) {
            S.hasPrevData = true;
            print('📊 Previous experiment data detected during Arduino initialization');
          }
        }
        a.connected = true;
        a.port = port.device;
        print(`✅ Connected to Arduino on ${a.port}`);
        if (await verifyConnection()) {
          print('✅ Connection verified via PING/PONG');
          a.userInitiated = true;
          return true;
        }
        print('❌ Verification failed. Wrong device or not ready.');
        arduinoClose();
      }
      print('❌ No Arduino found on any port');
      return false;
    } finally { release(); }
  }
  async function verifyConnection(timeout = 10) {
    const a = S.arduino;
    if (!a.ser || !a.connected) { print('❌ Verification failed - no serial connection'); return false; }
    print('🔍 Verifying connection with PING...');
    sendCommand('PING');
    const start = now();
    while (now() - start < timeout * 1000) {
      for (const line of readData()) {
        print(`🔍 Verification received: ${line}`);
        if (line.includes('PONG')) { print('✅ PONG received - connection verified!'); return true; }
        if (line.startsWith('$DEBUG') || line.startsWith('$SD_STATUS')) { print('✅ Arduino responding - connection verified!'); return true; }
      }
      await wait(0.1);
    }
    print(`❌ Verification timeout after ${timeout}s - no PONG received`);
    return false;
  }

  // ---------------------------------------------------------------- calibration maths (PY L360-529)
  const cv = key => pyVal(S.config[key], FLOAT_KEYS.has(key));
  function calculateInverseCalibration() {
    const c = S.config;
    try {
      const pts = [];
      const g = (k, d) => (k in c ? c[k] : d);
      const irLow = g('ir_low', g('ir_zero', 6800)), odLow = g('od_low', g('od_zero', 0.0));
      if (irLow > 0) pts.push([irLow, odLow]);
      const irM1 = g('ir_mid1', g('ir_mid', 5496)), odM1 = g('od_mid1', g('od_mid', 1.0));
      if (irM1 > 0) pts.push([irM1, odM1]);
      const irM2 = g('ir_mid2', 0), odM2 = g('od_mid2', 2.5);
      if (irM2 > 0) pts.push([irM2, odM2]);
      const irHi = g('ir_high', g('ir_target', 1300)), odHi = g('od_high', g('od_target', 5.0));
      if (irHi > 0) pts.push([irHi, odHi]);
      const n = pts.length;
      print(`📊 Inverse least-squares calibration with ${n} points:`);
      pts.forEach(([ir, od], i) => print(`   Point ${i + 1}: IR=${pyVal(ir)}, OD=${pyFloatRepr(od)}`));
      if (n < 2) { print('⚠️ Need at least 2 calibration points for inverse fit'); c.useInverse = false; return; }
      let s2 = 0, s1 = 0, sOd1 = 0, sOd = 0;
      for (const [ir, od] of pts) { s2 += 1 / (ir ** 2); s1 += 1 / ir; sOd1 += od * (1 / ir); sOd += od; }
      const det = s2 * n - s1 * s1;
      if (Math.abs(det) < 1e-10) { print('⚠️ Matrix is singular, cannot solve inverse calibration'); c.useInverse = false; return; }
      const A = (sOd1 * n - s1 * sOd) / det, B = (s2 * sOd - s1 * sOd1) / det;
      c.inverseA = A; c.inverseB = B; c.useInverse = true;
      const mean = sOd / n;
      let ssTot = 0, ssRes = 0;
      for (const [ir, od] of pts) { ssTot += (od - mean) ** 2; ssRes += (od - (A / ir + B)) ** 2; }
      const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;
      c.r_squared = r2;
      c.slope = (pts[n - 1][1] - pts[0][1]) / (pts[n - 1][0] - pts[0][0]);
      c.intercept = pts[0][1] - c.slope * pts[0][0];
      print(`✅ Inverse Fit (${n} points): OD = ${pyFixed(A, 2)}/IR + ${pyFixed(B, 4)}`);
      print(`   R² = ${pyFixed(r2, 6)} (1.0 = perfect fit, >0.95 = good)`);
      print(`   useInverse = ${pyBool(c.useInverse)}`);
      [pts[0], pts[n - 1]].forEach(([ir, odE], i) => print(`   Verification Point ${i + 1}: IR=${pyVal(ir)} → OD=${pyFixed(A / ir + B, 3)} (expected ${pyFixed(odE, 3)})`));
    } catch (e) {
      print(`⚠️ Could not calculate inverse calibration: ${e.message}`);
      c.useInverse = false;
    }
  }
  function calculateAndUpdateCalibration() {
    const c = S.config;
    const g = (k, d) => (k in c ? c[k] : d);
    const irLow = g('ir_low', g('ir_zero', 0)), odLow = g('od_low', g('od_zero', 0.0));
    const irHi = g('ir_high', g('ir_target', 0)), odHi = g('od_high', g('od_target', 0.0));
    const n = [irLow, g('ir_mid1', 0), g('ir_mid2', 0), irHi].filter(v => v > 0).length;
    if (n >= 2) { c.useInverse = true; calculateInverseCalibration(); }
    else if (irHi > 0 && irLow > 0 && irHi !== irLow) { c.slope = (odHi - odLow) / (irHi - irLow); c.intercept = odLow - c.slope * irLow; }
    else { c.slope = -0.00072727; c.intercept = 5.945455; }
  }
  function ensureInverse() { if (!('inverseA' in S.config) || !('inverseB' in S.config)) calculateInverseCalibration(); }
  const invA = () => ('inverseA' in S.config ? S.config.inverseA : 0);
  const invB = () => ('inverseB' in S.config ? S.config.inverseB : 0);

  // sync_config_to_arduino() (PY L263-341): blocking time.sleep -> the page freezes for about 6.3 s
  async function syncConfigToArduino() {
    if (!S.arduino || !S.arduino.connected) {
      if (!S.arduino) throw new PyError("'NoneType' object has no attribute 'connected'", 'AttributeError');
      print('⚠️ Arduino not connected, cannot sync config');
      return false;
    }
    const release = block();
    try {
      const c = S.config;
      print('🔧 Synchronizing configuration to Arduino...');
      print('📤 Sending 4-point calibration (slow mode):');
      print(`   Point 1 (Low):     IR=${cv('ir_low')}, OD=${cv('od_low')}`);
      print(`   Point 2 (Mid-Low): IR=${cv('ir_mid1')}, OD=${cv('od_mid1')}`);
      print(`   Point 3 (Mid-High):IR=${cv('ir_mid2')}, OD=${cv('od_mid2')}`);
      print(`   Point 4 (High):    IR=${cv('ir_high')}, OD=${cv('od_high')}`);
      const pts = [['ir_low', 'od_low'], ['ir_mid1', 'od_mid1'], ['ir_mid2', 'od_mid2'], ['ir_high', 'od_high']];
      for (let i = 0; i < 4; i++) {
        sendCommand(`SET_CALIBRATION_POINT_${i + 1},${cv(pts[i][0])},${pyFixed(c[pts[i][1]], 3)}`);
        await wait(0.8);
        readData(); // Clear buffer
      }
      ensureInverse();
      const A = invA(), B = invB();
      print(`📤 Sending inverse calibration: a=${pyFixed(A, 2)}, b=${pyFixed(B, 4)} → OD = ${pyFixed(A, 2)}/IR + ${pyFixed(B, 4)}`);
      sendCommand(`SET_INVERSE_CALIBRATION,${pyFixed(A, 6)},${pyFixed(B, 6)}`); await wait(0.3);
      sendCommand(`SET_THRESHOLD,${cv('threshold')}`); await wait(0.3);
      sendCommand(`SET_TEMPERATURE,${cv('temperature')}`); await wait(0.3);
      sendCommand(`SET_MAX_DISPENSATIONS,${'max_dispensations' in c ? cv('max_dispensations') : 400}`); await wait(0.3);
      const speeds = Array.isArray(c.pump_speeds) ? c.pump_speeds : [1161, 1162, 1162, 1161];
      for (let i = 0; i < speeds.length; i++) { sendCommand(`SET_PUMP_SPEED,${i + 1},${pyVal(speeds[i])}`); await wait(0.2); }
      sendCommand(`SET_STIRRING_SPEED,${'stirring_speed' in c ? cv('stirring_speed') : 90}`); await wait(0.3);
      sendCommand(`SET_LED_BRIGHTNESS,${'led_brightness' in c ? cv('led_brightness') : 500}`); await wait(0.3);
      await wait(0.5);
      print(`📤 Config synced: threshold=${cv('threshold')}, temp=${cv('temperature')}°C, LED=${'led_brightness' in c ? cv('led_brightness') : 500}`);
      return true;
    } catch (e) {
      if (!(e instanceof PyError)) throw e;
      print(`⚠️ Error syncing config to Arduino: ${e.message}`);
      return false;
    } finally { release(); }
  }

  // ---------------------------------------------------------------- loaders (PY L5284-5620)
  function needArduino() { if (!S.arduino) throw new PyError("'NoneType' object has no attribute 'connected'", 'AttributeError'); return S.arduino; }
  async function loadConfigFromArduinoSd() {
    if (!needArduino().connected) { print('⚠️ Arduino not connected, cannot load SD config'); return false; }
    try {
      print('🔍 Loading config from Arduino (which loaded from SD card on startup)...');
      const ok = await loadConfigFromArduino();
      print("🔍 Loading LED calibration from Arduino's SD card...");
      await loadLedCalibrationFromArduino();
      if (ok) {
        print("✅ Successfully loaded config from Arduino's SD card");
        writeFile('oevo_config.json', jsonDump(Object.assign({}, S.config), k => FLOAT_KEYS.has(k)));
        print('💾 Backed up SD card config to local file');
      }
      return ok;
    } catch (e) {
      if (!(e instanceof PyError)) throw e;
      print(`❌ Error loading config from Arduino SD card: ${e.message}`);
      return false;
    }
  }
  async function loadLedCalibrationFromArduino() {
    if (!needArduino().connected) { print('⚠️ Arduino not connected, cannot load LED calibration'); return false; }
    try {
      print('🔍 Requesting LED calibration from Arduino...');
      sendCommand('GET_LED_CAL');
      let capture = false;
      for (let i = 0; i < 10; i++) {
        await wait(0.2);
        for (let line of readData()) {
          line = pyStrip(line);
          if (line === '$LED_CAL_START') { capture = true; print('📥 Receiving LED calibration data...'); }
          else if (line === '$LED_CAL_END') { print('✅ LED calibration loaded from Arduino SD card'); return true; }
          else if (capture && line.startsWith('$LED_CAL,')) {
            const p = line.split(',');
            if (p.length >= 4) {
              try {
                const ch = pyIntParse(p[1]), inten = pyFloatParse(p[2]), wl = p[3] ? pyIntParse(p[3]) : 0;
                if (ch >= 1 && ch <= 6) {
                  S.ledCal[ch] = { intensity: inten, wavelength: wl > 0 ? String(wl) : '' };
                  if (inten > 0) print(`   LED${ch}: ${pyFloatRepr(inten)} mW/cm² @ ${wl}nm`);
                }
              } catch (e) { if (!(e instanceof PyError)) throw e; print(`⚠️ Error parsing LED calibration: ${e.message}`); }
            }
          }
        }
      }
      print('⚠️ No LED calibration response from Arduino (using defaults)');
      return false;
    } catch (e) {
      if (!(e instanceof PyError)) throw e;
      print(`❌ Error loading LED calibration from Arduino: ${e.message}`);
      return false;
    }
  }
  async function loadConfigFromArduino() {
    if (!needArduino().connected) { print('⚠️ Arduino not connected, cannot load config'); return false; }
    try {
      print('🔍 Requesting current state from Arduino...');
      sendCommand('GET_CURRENT_STATE');
      for (let i = 0; i < 10; i++) {
        await wait(0.2);
        for (const line of readData()) {
          print(`🔍 Received line: ${pyStrip(line)}`);
          if (!line.startsWith('$STATE,')) continue;
          print(`🔍 Parsing STATE line: ${pyStrip(line)}`);
          const p = line.split(',');
          print(`🔍 STATE parts count: ${p.length}`);
          if (p.length && pyStrip(p[p.length - 1]) === '') { print('⚠️ STATE line appears truncated (empty last field), skipping...'); continue; }
          if (p.length < 23) { print(`⚠️ STATE line too short: ${p.length} parts, need 23`); print(`   Line: ${pyStrip(line)}`); continue; }
          let v;
          try { v = parseStateConfig(p, 'load'); }
          catch (e) { if (!(e instanceof PyError)) throw e; print(`⚠️ Error parsing Arduino config: ${e.message}`); print(`   Parts: ${pyListRepr(p)}`); continue; }
          applyStateConfig(v, 'load');
          const errs = [];
          if (v.threshold < 0) errs.push(`threshold=${pyFloatRepr(v.threshold)} negative`);
          if (v.temp < 0) errs.push(`temperature=${pyFloatRepr(v.temp)} negative`);
          for (const [nm, val] of [['ir_low', v.irZero], ['ir_high', v.irTarget]]) if (val < 0) errs.push(`${nm}=${val} negative`);
          for (const [nm, val] of [['od_low', v.odZero], ['od_high', v.odTarget]]) if (val < 0) errs.push(`${nm}=${pyFloatRepr(val)} negative`);
          v.pumps.forEach((val, i) => { if (val < 0) errs.push(`pump${i + 1}=${val} negative`); });
          if (errs.length) { print(`⚠️ CONFIG VALIDATION FAILED: ${errs.join(', ')}`); print('⚠️ Keeping existing config to prevent corruption'); return false; }
          calculateAndUpdateCalibration();
          const c = S.config;
          print('📋 Loaded ALL config from Arduino (validated):');
          print(`   threshold=${pyFloatRepr(v.threshold)}, temperature=${pyFloatRepr(v.temp)}°C, max_disp=${v.maxDisp}`);
          print(`   stirring_speed=${v.stir}, led_brightness=${v.led}`);
          print(`   calibration (4-point): ir_low=${v.irZero}, od_low=${pyFloatRepr(v.odZero)}`);
          print(`                          ir_mid1=${v.irMid1}, od_mid1=${pyFloatRepr(v.odMid1)}`);
          print(`                          ir_mid2=${v.irMid2}, od_mid2=${pyFloatRepr(v.odMid2)}`);
          print(`                          ir_high=${v.irTarget}, od_high=${pyFloatRepr(v.odTarget)}`);
          print(`   pump_speeds=[${v.pumps.join(', ')}]`);
          if (c.useInverse) {
            print(`   📐 Using INVERSE calibration: OD = ${pyFixed(invA(), 2)}/IR + ${pyFixed(invB(), 4)}`);
            print(`   R² = ${pyFixed('r_squared' in c ? c.r_squared : 0, 6)} (goodness of fit)`);
          } else print(`   📐 Using LINEAR fallback: slope=${pyFixed(c.slope, 8)}, intercept=${pyFixed(c.intercept, 6)}`);
          return true;
        }
      }
      print('⚠️ No config response from Arduino, using local defaults');
      return false;
    } catch (e) {
      if (!(e instanceof PyError)) throw e;
      print(`❌ Error loading config from Arduino: ${e.message}`);
      return false;
    }
  }
  // The $STATE fields 9-26 (27-part V1 firmware line; the shorter layouts of older firmware are kept as in PY)
  function parseStateConfig(p, mode) {
    const v = { threshold: pyFloatParse(p[9]), temp: pyFloatParse(p[10]), maxDisp: pyIntParse(p[12]), stir: pyIntParse(p[13]), led: pyIntParse(p[14]) };
    if (p.length >= 27) {
      Object.assign(v, { irZero: pyIntParse(p[15]), odZero: pyFloatParse(p[16]), irMid1: pyIntParse(p[17]), odMid1: pyFloatParse(p[18]),
        irMid2: pyIntParse(p[19]), odMid2: pyFloatParse(p[20]), irTarget: pyIntParse(p[21]), odTarget: pyFloatParse(p[22]),
        pumps: [pyIntParse(p[23]), pyIntParse(p[24]), pyIntParse(p[25]), pyIntParse(p[26])] });
      v.irMid = v.irMid2; v.odMid = v.odMid2;
    } else if (p.length >= 25) {
      Object.assign(v, { irZero: pyIntParse(p[15]), odZero: pyFloatParse(p[16]), irMid1: pyIntParse(p[17]), odMid1: pyFloatParse(p[18]),
        irMid2: 0, odMid2: 0.0, irTarget: pyIntParse(p[19]), odTarget: pyFloatParse(p[20]),
        pumps: [pyIntParse(p[21]), pyIntParse(p[22]), pyIntParse(p[23]), pyIntParse(p[24])] });
      v.irMid = v.irMid1; v.odMid = v.odMid1;
    } else {
      Object.assign(v, { irZero: pyIntParse(p[15]), odZero: pyFloatParse(p[16]), irMid1: 0, odMid1: 0.0, irMid2: 0, odMid2: 0.0,
        irTarget: pyIntParse(p[17]), odTarget: pyFloatParse(p[18]),
        pumps: [pyIntParse(p[19]), pyIntParse(p[20]), pyIntParse(p[21]), pyIntParse(p[22])] });
      v.irMid = mode === 'running23' ? 4000 : 0; v.odMid = mode === 'running23' ? 3.0 : 0.0;
    }
    return v;
  }
  function applyStateConfig(v, mode) {
    const c = S.config;
    c.threshold = v.threshold; c.temperature = v.temp; c.max_dispensations = v.maxDisp; c.stirring_speed = v.stir; c.led_brightness = v.led;
    c.ir_low = v.irZero; c.od_low = v.odZero;
    if (mode !== 'running') { c.ir_mid1 = v.irMid1; c.od_mid1 = v.odMid1; c.ir_mid2 = v.irMid2; c.od_mid2 = v.odMid2; }
    c.ir_high = v.irTarget; c.od_high = v.odTarget;
    c.ir_zero = v.irZero; c.od_zero = v.odZero;
    if (mode === 'load') { c.ir_mid = v.irMid2 > 0 ? v.irMid2 : v.irMid1; c.od_mid = v.odMid2 > 0 ? v.odMid2 : v.odMid1; }
    else if (mode === 'running') { c.ir_mid = v.irMid; c.od_mid = v.odMid; }
    else { c.ir_mid = v.irMid > 0 ? v.irMid : (v.irMid2 > 0 ? v.irMid2 : v.irMid1); c.od_mid = v.odMid > 0 ? v.odMid : (v.odMid2 > 0 ? v.odMid2 : v.odMid1); }
    c.ir_target = v.irTarget; c.od_target = v.odTarget;
    c.pump_speeds = v.pumps.slice();
  }
  async function loadCycleProgramFromArduino() {
    try {
      if (!S.arduino || !S.arduino.connected) { print('⚠️ Arduino not connected, using default program'); return null; }
      print('📡 Requesting current program from Arduino...');
      sendCommand('GET_CURRENT_PROGRAM');
      let started = false, cycles = 1;
      const steps = [];
      const t0 = now();
      while (now() - t0 < 10000) {
        for (const line of readData()) {
          if (line.startsWith('$PROGRAM_START')) {
            started = true;
            const p = line.split(',');
            if (p.length >= 3) { try { cycles = pyIntParse(p[2]); } catch (e) { cycles = 1; } }
          } else if (line.startsWith('$PROGRAM_STEP') && started) {
            const p = line.split(',');
            if (p.length >= 5) {
              try {
                const pwm = pyIntParse(p[3]);
                steps.push({ media_type: p[2], led_brightness: Math.max(0, Math.min(100, Math.trunc((pwm / 4095.0) * 100))) });
              } catch (e) { if (!(e instanceof PyError)) throw e; print(`⚠️ Error parsing step: ${e.message}`); }
            }
          } else if (line.startsWith('$PROGRAM_END') && started) {
            if (steps.length) { print(`✅ Loaded ${steps.length} steps from Arduino with ${cycles} cycles per LED`); return { steps, cycles_per_led_change: cycles }; }
            print('⚠️ Program end received but no steps captured');
            return null;
          }
        }
        await wait(0.05);
      }
      print('⚠️ Timeout waiting for program from Arduino');
      return null;
    } catch (e) {
      if (!(e instanceof PyError)) throw e;
      print(`❌ Error loading program from Arduino: ${e.message}`);
      return null;
    }
  }
  function loadLocalConfigJson() { // the "local oevo_config.json" fallback (PY L3380-3392, L3452-3464)
    const files = sget('files', null) || {};
    const txt = files['oevo_config.json'];
    try {
      if (typeof txt === 'string') {
        const saved = JSON.parse(txt);
        Object.assign(S.config, saved);
        if (saved.led_calibration) for (const k of Object.keys(saved.led_calibration)) S.ledCal[k] = saved.led_calibration[k];
        print('✅ Loaded config from local oevo_config.json');
      } else print('ℹ️ No local config file, using hardcoded defaults');
    } catch (e) { print(`⚠️ Could not load local config: ${e.message}, using hardcoded defaults`); }
  }

  // ---------------------------------------------------------------- main page DOM
  const page = ui.el(scroll, 'div', { cls: 'nicegui-content' });

  // Card A: global access, with card B (the toolbar) inside it
  const wrap = ui.el(page, 'div', { style: 'max-width: 1800px; width: 98%; margin: 0 auto;' });
  const cardA = ui.card(wrap, { cls: 'w-full q-mb-md' });
  const a1 = ui.row(cardA, { cls: 'w-full items-center justify-between' });
  const a1in = ui.row(a1, { cls: 'items-center q-gutter-sm', style: 'margin-left: 100px;' });
  const globalBtn = ui.button(a1in, '🌍 Go Global', { color: 'primary', style: 'margin-left: 0px;', onClick: () => toggleGlobal() });
  const globalStatus = ui.label(a1in, '🔴 Global Access: Offline', { cls: 'text-weight-bold', style: 'margin-right: 10px;' });
  const a2 = ui.row(cardA, { cls: 'w-full items-center q-gutter-sm' });
  ui.label(a2, 'Global URL:', { cls: 'text-weight-bold' });
  const urlInput = ui.input(a2, { placeholder: 'Click "Go Global" to generate URL...', readonly: true, style: 'flex-grow: 1;' });
  const urlSim = ui.el(a2, 'span', { cls: 'pm-if-sim', text: 'Simulated URL' });
  urlSim.title = SIM_TUNNEL_NOTE; urlSim.style.display = 'none';
  ui.button(a2, '📋 Copy', { color: 'primary', size: 'md', style: 'margin-right: 272px;', onClick: () => copyUrl() });

  const cardB = ui.card(cardA, { cls: 'w-full q-mb-md' });
  const b1 = ui.row(cardB, { cls: 'w-full justify-start items-center q-gutter-sm q-mb-lg' });
  ui.button(b1, 'Configure OpenEvo', { color: 'primary', onClick: () => openDlg(openConfigDialog) });
  ui.button(b1, 'Cycle Program', { color: 'primary', onClick: () => openDlg(openCycleEditor) });
  ui.button(b1, 'Sync Clocks', { color: 'info', icon: 'schedule', onClick: () => openDlg(syncClocks) });
  ui.button(b1, '📊 Load CSV', { color: 'accent', onClick: () => openDlg(openLoadCsv) });
  const b2 = ui.row(cardB, { cls: 'w-full justify-start items-center q-gutter-sm q-mb-md' });
  const startBtn = ui.button(b2, 'Connect', { color: 'secondary', icon: 'link', onClick: () => startStopExperiment() });
  const connLabel = ui.label(b2, '🔴 DISCONNECTED', { cls: 'text-weight-bold' });
  const sdLabel = ui.label(b2, '💾 SD: Waiting for Arduino...', { cls: 'text-weight-bold text-grey' });
  const b2tab = ui.row(b2, { cls: 'items-center' });
  ui.button(b2tab, '🚪 Close Tab', { color: 'red', size: 'md', onClick: () => closeTabDialog.open() });
  const b3 = ui.row(cardB, { cls: 'w-full justify-start items-center q-gutter-xs q-mt-xs' });
  ui.button(b3, 'Skip (Media)', { color: 'warning', onClick: () => skipWithMedia() });
  ui.button(b3, 'Skip (No Media)', { color: 'warning', onClick: () => skipNoMedia() });
  ui.button(b3, 'Jump', { color: 'warning', onClick: () => showJumpDialog() });
  ui.button(b3, 'Manual Pump', { color: 'warning', onClick: () => openDlg(openManualPump) });
  const lcdCard = ui.card(b3, { cls: 'q-ml-md pm-if-lcd', style: 'background: #000; color: #0f0; font-family: monospace; padding: 6px; border: 2px solid #333; border-radius: 5px; min-width: 200px;' });
  const lcdLabel = ui.label(lcdCard, 'Waiting for Arduino...', { cls: 'text-weight-bold', style: 'color: #0f0; font-size: 12px; line-height: 1.1; white-space: pre-line; margin: 0;' });

  // Card C: chart axis controls
  const cardC = ui.card(page, { cls: 'w-full q-mb-md' });
  const c1 = ui.row(cardC, { cls: 'w-full items-start q-gutter-lg' });
  const cOd = ui.col(c1, { cls: 'q-gutter-xs' });
  ui.label(cOd, 'OD Chart Axes:', { cls: 'text-weight-bold q-mb-xs', style: 'margin-right: 0px;' });
  const cOdR1 = ui.row(cOd, { cls: 'q-gutter-sm' });
  // quirk: X-Min also has .style('margin-right: 200px;') but the props style (width:80px) replaces it (MAN p17 shows no gap)
  const num = (parent, label, value, step, onChange) => ui.number(parent, { label, value, step, dense: true, width: 80, onChange });
  const xMinIn = num(cOdR1, 'X-Min (hr)', 0, 0.001, () => updateOdChartAxes());
  const xMaxIn = num(cOdR1, 'X-Max (hr)', 24, 0.001, () => updateOdChartAxes());
  const yMinIn = num(cOdR1, 'Y-Min (OD)', 0, 0.001, () => updateOdChartAxes());
  const yMaxIn = num(cOdR1, 'Y-Max (OD)', 6, 0.001, () => updateOdChartAxes());
  const cOdR2 = ui.row(cOd, { cls: 'q-gutter-sm items-center' });
  const irMinIn = num(cOdR2, 'NIR-Min', 0, 100, () => updateOdChartAxes());
  const irMaxIn = num(cOdR2, 'NIR-Max', 30000, 1000, () => updateOdChartAxes());
  const cPk = ui.col(c1, { cls: 'q-gutter-xs' });
  ui.label(cPk, 'Peak Chart Axes:', { cls: 'text-weight-bold q-mb-xs' });
  const cPkR = ui.row(cPk, { cls: 'q-gutter-sm' });
  const pxMinIn = num(cPkR, 'X-Min (Peak #)', 0, 1, () => updatePeakChartAxes());
  const pxMaxIn = num(cPkR, 'X-Max (Peak #)', 50, 1, () => updatePeakChartAxes());
  const pyMinIn = num(cPkR, 'Y-Min (Interval)', 0, 0.1, () => updatePeakChartAxes());
  const pyMaxIn = num(cPkR, 'Y-Max (Interval)', 50, 0.1, () => updatePeakChartAxes());

  // Card D: status bar
  const cardD = ui.card(page, { cls: 'w-full q-mb-md', style: 'background: #f5f5f5; padding: 12px 24px;' });
  const d1 = ui.row(cardD, { cls: 'w-full justify-center items-center gap-6', style: 'margin-bottom: 8px;' });
  const st = {};
  st.cycle = ui.label(d1, 'Cycle --', { cls: 'text-weight-bold' });
  st.step = ui.label(d1, 'Step --', { cls: 'text-weight-bold' });
  st.media = ui.label(d1, '--', { cls: 'text-weight-bold' });
  ui.label(d1, '|', { cls: 'text-grey-5' });
  st.led = ui.label(d1, 'LED --', { cls: 'text-weight-bold' });
  st.dose = ui.tooltip(ui.label(d1, '', { cls: 'text-weight-bold' }), 'Effective dose = LED% × calibrated intensity × 88.5% duty cycle');
  const d2 = ui.row(cardD, { cls: 'w-full justify-center items-center gap-6' });
  st.od = ui.label(d2, 'OD --', { cls: 'text-weight-bold', style: 'color: #1976d2;' });
  st.ir = ui.label(d2, 'IR --', { cls: 'text-weight-bold', style: 'color: #1976d2;' });
  ui.label(d2, '|', { cls: 'text-grey-5' });
  st.temp = ui.label(d2, 'Media --°C', { cls: 'text-weight-bold' });
  st.ambient = ui.label(d2, 'Ambient --°C', { cls: 'text-weight-bold' });
  st.heater = ui.label(d2, 'Heater --°C', { cls: 'text-weight-bold', style: 'color: red' });
  st.pwm = ui.label(d2, 'Heater PWM --', { cls: 'text-weight-bold', style: 'color: red' });
  // Practice-only marks (not part of the V1.1 page): the readings come from the firmware simulator's sensor model.
  // Absolutely placed so the page layout stays exactly as the source builds it.
  const SIM_READINGS_NOTE = 'Simulated: OD, IR and temperatures come from the practice firmware simulator (its sensor model), not from a real OpenEvo.';
  const simReadD = ui.el(cardD, 'span', { cls: 'pm-if-sim pm-if-sim-abs', text: 'Simulated readings' });
  simReadD.title = SIM_READINGS_NOTE; simReadD.style.display = 'none';

  // Card E: OD chart
  const cardE = ui.card(page, { cls: 'w-full q-mb-md' });
  const e1 = ui.row(cardE, { cls: 'w-full justify-between items-center', style: 'margin-bottom: 10px;' });
  const e1pad = ui.el(e1, 'div', { style: 'width: 100px;' });
  const simReadE = ui.el(e1pad, 'span', { cls: 'pm-if-sim', text: 'Simulated data' });
  simReadE.title = SIM_READINGS_NOTE; simReadE.style.display = 'none';
  const slopeLabel = ui.label(e1, 'Slope: --', { cls: 'text-weight-bold text-h6' });
  ui.button(e1, '🔄 Reset Zoom', { flat: true, size: 'sm', style: 'margin-right: 10px;', onClick: () => resetOdChartZoom() });
  const odBox = ui.el(cardE, 'div', { cls: 'pm-if-chart w-full h-96' });
  const odChart = createChart(odBox, 'od', S.config.threshold);

  // Card F: Peak chart
  const cardF = ui.card(page, { cls: 'w-full q-mb-md' });
  const f1 = ui.row(cardF, { cls: 'w-full justify-between items-center', style: 'margin-bottom: 10px;' });
  ui.el(f1, 'div', { style: 'width: 100px;' });
  ui.label(f1, 'Peak-to-Peak Intervals', { cls: 'text-h6 text-weight-bold' });
  ui.button(f1, '🔄 Reset Zoom', { flat: true, size: 'sm', style: 'margin-right: 10px;', onClick: () => resetPeakChartZoom() });
  const peakBox = ui.el(cardF, 'div', { cls: 'pm-if-chart w-full h-96' });
  const peakChart = createChart(peakBox, 'peak');

  // Close Tab dialog (built once inside main_page, PY L4966-4975)
  const closeTabDialog = ui.dialog({ name: 'closeTab' });
  ui.label(closeTabDialog.el, '⚠️ Close Tab?', { cls: 'text-h6' });
  ui.label(closeTabDialog.el, 'This will close the tab on ALL connected devices (including remote connections).', { cls: 'text-body2 q-mt-sm' });
  ui.label(closeTabDialog.el, 'The OpenEvo system will continue running in the background.', { cls: 'text-body2 text-grey-7' });
  const ctRow = ui.row(closeTabDialog.el, { cls: 'q-mt-md' });
  ui.button(ctRow, 'Cancel', { flat: true, onClick: () => closeTabDialog.close() });
  // window.close() runs in the browser; a tab the user opened is normally not closable by script. The dialog stays open
  // and no toast appears (PY L4973). The host can listen for if:closeTabRequested.
  ui.button(ctRow, 'Close Tab Anyway', { color: 'negative', onClick: () => emit('if:closeTabRequested', {}) });

  // ---------------------------------------------------------------- small UI setters
  function setButton(text, color, iconName) {
    if (text != null) startBtn.setText(text);
    if (color != null) startBtn.setColor(color);
    if (iconName != null) startBtn.setIcon(iconName);
  }
  const btnText = () => startBtn.text;
  const setConn = t => { connLabel.textContent = t; };
  function setSd(text, { style, cls } = {}) {
    sdLabel.textContent = text;
    if (style) sdLabel.style.cssText += ';' + style;   // quirk: the text-grey class (!important) still wins, so it stays grey
    if (cls) for (const c of cls.split(/\s+/)) if (c) sdLabel.classList.add(c);
  }

  // ---------------------------------------------------------------- dialogs from iface_dialogs.js
  const ctx = {
    ui, get root() { return layer; }, link, bus, store, clock,
    send: cmd => { try { sendCommand(cmd, true); return Promise.resolve(); } catch (e) { return Promise.reject(e); } },
    sendAndWait: async (cmd, prefix, timeoutMs = 2000) => {
      sendCommand(cmd, true);
      const t0 = now();
      while (now() - t0 < timeoutMs) {
        for (const l of readData()) if (!prefix || l.startsWith(prefix)) return l;
        await wait(0.05);
      }
      return null;
    },
    onLine: cb => { lineSubs.add(cb); return () => lineSubs.delete(cb); },
    toast: (text, opts = {}) => toast(text, opts),
    log: text => print(String(text)),
    get state() { return snapshot(); },
    getConfig: () => JSON.parse(JSON.stringify(S.config)),
    setConfig: obj => { const c = {}; for (const k of Object.keys(obj || {})) c[k] = Array.isArray(obj[k]) ? obj[k].slice() : obj[k]; S.config = c; },
    getProgram: () => ({ steps: S.program.steps.map(s => Object.assign({}, s)), cycles_per_led_change: S.program.cycles_per_led_change }),
    setProgram: p => {
      if (Array.isArray(p)) S.program = { steps: p.map(s => Object.assign({}, s)), cycles_per_led_change: S.program.cycles_per_led_change };
      else if (p && Array.isArray(p.steps)) S.program = { steps: p.steps.map(s => Object.assign({}, s)), cycles_per_led_change: p.cycles_per_led_change ?? 1 };
    },
    getLedCal: () => JSON.parse(JSON.stringify(S.ledCal)),
    setLedCal: v => { for (let n = 1; n <= 6; n++) if (v && (v[n] || v[String(n)])) S.ledCal[n] = Object.assign({}, v[n] || v[String(n)]); },
    setTotalSteps: n => { S.totalSteps = n; },
    setConfigUpdating: b => { S.configUpdating = !!b; },
    readData: () => readData(),
    block: () => block(),
    refresh: () => updateUiElements(),
  };
  function openDlg(fn) {
    try {
      const r = fn(ctx);
      if (r && typeof r.then === 'function') return r.catch(e => { if (!destroyed) printPyError(e); });
    } catch (e) { printPyError(e); }
    return undefined;
  }
  const offBus = [];
  if (bus?.on) {
    offBus.push(bus.on('if:clocksSynced', d => { if (d && d.ok) S.syncedClock = true; }));
    offBus.push(bus.on('if:configSaved', () => { S.configSaved = true; }));
    offBus.push(bus.on('if:programSaved', () => { S.programSaved = true; }));
  }

  // ---------------------------------------------------------------- Go Global / Copy (PY L4641-4720, L909-953)
  let tunnelRun = 0;
  function showGlobalPasswordDialog() {
    return new Promise(resolve => {
      const d = ui.dialog({ name: 'goGlobal', style: 'min-width: 450px;' });
      ui.label(d.el, '🌍 Start Global Access?', { cls: 'text-h6 q-mb-md' });
      const col = ui.col(d.el, { cls: 'q-mb-md' });
      ui.label(col, 'Create a public URL using Cloudflare Tunnel.', { cls: 'text-body2' });
      ui.separator(col, { cls: 'q-my-sm' });
      ui.label(col, '  • URL is temporary (changes each session)', { cls: 'text-body2' });
      ui.separator(col, { cls: 'q-my-sm' });
      ui.label(col, '💡 Anyone with the URL can access your OpenEvo', { cls: 'text-caption text-grey-6' });
      ui.label(col, '   Only share with trusted users', { cls: 'text-caption text-grey-6' });
      const r = ui.row(d.el, { cls: 'w-full justify-center q-gutter-md q-mt-lg' });
      // quirk: closing with Esc or a click outside resolves nothing; toggle_global just keeps waiting (PY L950)
      ui.button(r, 'Cancel', { flat: true, size: 'md', onClick: () => { d.close('cancel'); resolve(false); } });
      ui.button(r, '✅ Start Tunnel', { color: 'primary', size: 'lg', onClick: () => { d.close('confirm'); resolve(true); } });
      d.open();
    });
  }
  async function toggleGlobal() {
    if (!S.isGlobal) {
      const proceed = await showGlobalPasswordDialog();
      if (!proceed) { toast('❌ Global access cancelled', { type: 'info' }); return; }
      globalBtn.setLoading(true);
      globalStatus.textContent = '🔄 Starting tunnel...';
      const run = ++tunnelRun;
      // start_tunnel() in a thread (PY L559-707). Windows: cloudflared.exe ships in the release folder.
      print("🌍 Starting Cloudflare Tunnel (no signup required)...");
      print('   🧹 Cleaning up any old cloudflared processes...');
      await wait(2);
      if (run !== tunnelRun) return;
      print('   ✅ Cleanup complete');
      print('🚀 Starting Cloudflare Tunnel on port 8080...');
      print('   ⏳ Generating public URL (takes ~10 seconds)...');
      print("   💡 No signup needed - powered by Cloudflare's network");
      await wait(SIM_TUNNEL_WAIT_S * 0.4);
      if (run !== tunnelRun) return;
      print('   [CF] ', simSeg('(cloudflared start-up log lines)', "cloudflared's own log text is not in the documents"));
      await wait(SIM_TUNNEL_WAIT_S * 0.6);
      if (run !== tunnelRun) return;
      print('   [CF] ', simSeg(`|  ${SIM_TUNNEL_URL}  |`, 'Simulated tunnel URL: the example from the Interface Manual p. 21'));
      const url = SIM_TUNNEL_URL;
      print(['✅ Cloudflare Tunnel URL: ', simSeg(url, 'Simulated tunnel URL: the example from the Interface Manual p. 21')]);
      print('   🔓 No password protection');
      print('   ⚠️  URL changes each session');
      print("   ⚡ Powered by Cloudflare's global network");
      S.isGlobal = true;
      globalStatus.textContent = '🌍 Global Access: Online';
      S.globalUrl = url; urlInput.value = url; urlSim.style.display = '';
      globalBtn.setText('🛑 Stop Global Access');
      globalBtn.setColor('negative'); globalBtn.setLoading(false);
      print(['✅ Global access enabled! URL: ', simSeg(url, 'Simulated tunnel URL: the example from the Interface Manual p. 21')]);
      emit('if:globalAccess', { online: true, url, simulated: true });
    } else {
      S.isGlobal = false;
      tunnelRun++;
      globalStatus.textContent = '🔴 Global Access: Offline';
      S.globalUrl = ''; urlInput.value = ''; urlSim.style.display = 'none';
      globalBtn.setText('🌍 Go Global');
      globalBtn.setColor('primary');
      toast('✅ Global access stopped', { type: 'positive' });
      emit('if:globalAccess', { online: false, url: '' });
      // stop_cloudflare_tunnel() in a detached thread (PY L709-751)
      print('🛑 Stopping Cloudflare Tunnel...');
      print('   Terminating tracked process...');
      later(500, () => print('   ✅ Process terminated gracefully')); // SIMULATED: how fast cloudflared exits
    }
  }
  function copyUrl() {
    if (urlInput.value) browserAlert('URL copied to clipboard!'); // the real page also writes the clipboard; the mock does not
    else toast('No URL to copy', { type: 'warning' });
  }
  function browserAlert(msg) { // the browser's own alert() box (generic look)
    const w = document.createElement('div'); w.className = 'pm-if-alert-wrap';
    const b = document.createElement('div'); b.className = 'pm-if-alert'; b.setAttribute('role', 'alertdialog');
    const from = document.createElement('div'); from.className = 'a-from'; from.textContent = 'localhost:8080 says';
    const m = document.createElement('div'); m.className = 'a-msg'; m.textContent = msg;
    const r = document.createElement('div'); r.className = 'a-row';
    const ok = document.createElement('button'); ok.type = 'button'; ok.textContent = 'OK';
    const close = () => { w.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    ok.addEventListener('click', close);
    document.addEventListener('keydown', onKey, true);
    r.appendChild(ok); b.append(from, m, r); w.appendChild(b); layer.appendChild(w);
    setTimeout(() => ok.focus({ preventScroll: true }), 0);
  }

  // ---------------------------------------------------------------- connect / startup / start / resume
  async function connectAndSync() { // PY L3221-3346
    let localCycle = 0, localStep = 0;
    try {
      const a0 = S.arduino;
      if (a0 && a0.connected) {
        print('🔍 Arduino already connected (shared across all browsers)');
        toast(`✅ Already connected on ${a0.port}\n👥 Connection is shared - all browsers see same data`, { type: 'positive', timeout: 3000 });
        setConn('🟢 CONNECTED');
        emit('if:connected', { ok: true, port: a0.port, already: true });
      }
      if (!S.arduino || !S.arduino.connected) {
        print('🔍 No active connection, attempting to connect...');
        if (!S.arduino) S.arduino = newArduino();
        if (!(await findArduino())) {
          setConn('🔴 DISCONNECTED');
          toast('❌ Failed to connect to Arduino.', { type: 'negative' });
          emit('if:connected', { ok: false, port: null });
          return [null, null];
        }
        setConn('🟢 CONNECTED');
        toast(`✅ Connected to Arduino on ${S.arduino.port}`, { type: 'positive' });
        emit('if:connected', { ok: true, port: S.arduino.port });
        if (!S.arduino.monitorRunning) { print('🛡️ Starting USB Watchdog...'); startMonitor(); }
        print('📤 Checking SD card status...');
        sendCommand('CHECK_SD_STATUS');
        await wait(0.5);
        print("📋 Step 1: Loading configuration from Arduino's SD card...");
        await loadConfigFromArduinoSd();
        print("📋 Step 2: Loading saved program from Arduino's SD card...");
        const saved = await loadCycleProgramFromArduino();
        if (saved) { S.program = saved; S.totalSteps = saved.steps.length; print(`✅ Loaded ${saved.steps.length} steps from Arduino's SD card`); }
        else print('⚠️ Failed to load program from Arduino, keeping current program');
        print("📊 Step 3: Reading last experiment state from Arduino's memory...");
        S.stateCycle = 0; S.stateStep = 0;
        sendCommand('GET_CURRENT_STATE');
        print('📤 Sent GET_CURRENT_STATE command');
        for (let i = 0; i < 10; i++) { // the reply is read by the background update loop, if it runs in this window
          await wait(0.2);
          print(`🔍 Waiting for state response ${i + 1}/10...`);
          if (S.stateCycle > 0 || S.stateStep > 0) { print(`✅ Got state response: Cycle ${S.stateCycle}, Step ${S.stateStep}`); break; }
        }
        localCycle = S.stateCycle > 0 ? S.stateCycle : 1;
        localStep = S.stateStep > 0 ? S.stateStep : 1;
        print(`🔍 Final result: cycle=${localCycle}, step=${localStep}`);
        print('🚀 Step 3: Returning startup info...');
        return [localCycle, localStep];
      }
      print('📋 Loading program from already-connected Arduino...');
      const saved = await loadCycleProgramFromArduino();
      if (saved) { S.program = saved; S.totalSteps = saved.steps.length; print(`✅ Loaded ${saved.steps.length} steps`); }
      print('📊 Reading current state...');
      try {
        sendCommand('GET_CURRENT_STATE');
        for (let i = 0; i < 15; i++) {
          await wait(0.2);
          for (const line of readData()) {
            if (!line.startsWith('$STATE,')) continue;
            const p = line.split(',');
            if (p.length >= 5) {
              localCycle = pyIntParse(p[3]); localStep = pyIntParse(p[4]);
              print(`🔍 Got state: cycle=${localCycle}, step=${localStep}`);
              return [localCycle, localStep];
            }
          }
        }
        print('⚠️ No state response, using defaults');
        return [1, 1];
      } catch (e) {
        if (!(e instanceof PyError)) throw e;
        print(`❌ Error getting state: ${e.message}`);
        return [1, 1];
      }
    } catch (e) {
      if (!(e instanceof PyError)) throw e;
      print(`❌ An error occurred during connect_and_sync: ${e.message}`);
      print(simSeg('Traceback (most recent call last): …', 'traceback.print_exc() prints the full Python traceback here; shortened in the practice console'));
      toast(`Connection failed: ${e.message}`, { type: 'negative' });
      if (S.arduino && S.arduino.connected) arduinoClose();
      S.arduino = null; // quirk: later clicks then raise on `arduino.` (see connect_run.md §8)
      emit('if:connected', { ok: false, port: null });
      return [0, 0];
    }
  }

  async function showStartupDialog(lastCycle, lastStep) { // PY L3348-3438
    const hasPrev = lastCycle > 1 || lastStep > 1 || S.hasPrevData;
    if (hasPrev) {
      print('📋 Loading saved configuration and program for previous experiment...');
      if (needArduino().connected) {
        print("🔍 Loading config from Arduino's SD card...");
        const ok = await loadConfigFromArduinoSd();
        if (!ok) { print('⚠️ Failed to load from SD card, using hard-coded defaults...'); await syncConfigToArduino(); }
        print("🔍 Loading program from Arduino's SD card...");
        const saved = await loadCycleProgramFromArduino();
        if (saved) { S.program = saved; S.totalSteps = saved.steps.length; print(`✅ Loaded ${saved.steps.length} steps from Arduino's SD card`); }
        else print('⚠️ Failed to load program from Arduino, using current program');
      } else loadLocalConfigJson();
    } else print('🔍 New experiment - keeping system defaults');

    return new Promise(resolve => {
      let result = null;
      const d = ui.dialog({ name: 'startup', cls: 'w-96', onClose: () => resolve([result, lastCycle, lastStep]) });
      const c = d.el;
      ui.label(c, '🚀 OpenEvo Startup', { cls: 'text-h5 mb-4' });
      if (hasPrev) {
        ui.label(c, '📋 Previous Experiment Found', { cls: 'text-h6 mb-2 text-blue' });
        const info = ui.card(c, { cls: 'bg-blue-50 p-3 mb-4' });
        ui.label(info, `🔄 Cycle: ${lastCycle}`, { cls: 'text-body1 font-bold' });
        ui.label(info, `📍 Step: ${lastStep} of ${S.totalSteps}`, { cls: 'text-body1 font-bold' });
        if (S.arduino && S.arduino.connected) {
          const steps = S.program.steps;
          if (steps && lastStep <= steps.length && lastStep > 0) {
            const si = steps[lastStep - 1] || {};
            ui.label(info, `🧪 Media Type: ${si.media_type ?? 'Unknown'}`, { cls: 'text-body2' });
            ui.label(info, `💡 LED: ${pyVal(si.led_brightness ?? 0)}%`, { cls: 'text-body2' });
          }
        }
        ui.label(c, 'What would you like to do?', { cls: 'text-body2 mb-4' });
      } else {
        ui.label(c, '📋 No Previous Experiment Found', { cls: 'text-h6 mb-2 text-gray' }); // 'text-gray' is not a Quasar class: black
        const info = ui.card(c, { cls: 'bg-gray-50 p-3 mb-4' });
        ui.label(info, 'Ready to start a fresh experiment', { cls: 'text-body2' });
        ui.label(c, 'Ready to begin!', { cls: 'text-body2 mb-4' });
      }
      const r = ui.row(c, { cls: 'gap-4 justify-center' });
      const c1 = ui.col(r, { cls: 'gap-2' });
      ui.button(c1, '🆕 Start Fresh Experiment', { cls: 'bg-green text-white px-6 py-2', onClick: () => { result = 'new'; d.close('submit'); } });
      ui.label(c1, '(Resets to defaults & cycle 1)', { cls: 'text-caption text-center text-grey' });
      if (hasPrev) {
        const c2 = ui.col(r, { cls: 'gap-2' });
        ui.button(c2, `▶️ Resume from Cycle ${lastCycle}, Step ${lastStep}`, { cls: 'bg-blue text-white px-6 py-2', onClick: () => { result = 'resume'; d.close('submit'); } });
        ui.label(c2, '(Continue from where left off)', { cls: 'text-caption text-center text-grey' });
      }
      // No Cancel button: Esc or a click outside closes it with no result (the run is not started)
      d.open();
    });
  }

  function newCsvLog() { // OEVO_log_{timestamp}.csv in the working folder (PY L3514-3521, L3636-3642)
    const name = `OEVO_log_${stampLocal(new Date(now()))}.csv`;
    S.csv = { name, rows: [CSV_HEADER.join(',')], dirty: true };
    flushCsv();
    return name;
  }
  function flushCsv() { if (S.csv && S.csv.dirty) { S.csv.dirty = false; writeFile(S.csv.name, S.csv.rows.join('\r\n') + '\r\n'); } }

  async function uploadDefaultProgram() { // PY L3156-3219
    let steps;
    if (S.program && Array.isArray(S.program.steps) && S.program.steps.length > 0) {
      toast('🔄 Synchronizing loaded cycle program...', { type: 'info' });
      steps = S.program.steps;
    } else {
      toast('🔄 Synchronizing default cycle program...', { type: 'info' });
      steps = DEFAULT_STEPS();
      S.program.steps = steps;
    }
    writeFile('oevo_default_program.json', jsonDump({ name: 'Current Program', description: 'Synchronized from interface', steps,
      cycles_per_led: S.program.cycles_per_led_change ?? 1 }));
    print('✅ Program saved to oevo_default_program.json');
    sendCommand(`SET_TOTAL_STEPS,${steps.length}`, true); await wait(0.5);
    const cyc = S.program.cycles_per_led_change ?? 1;
    print(`📤 Sending cycles per LED change: ${pyVal(cyc)}`);
    sendCommand(`SET_CYCLES_PER_LED,${pyVal(cyc)}`, true); await wait(0.5);
    for (let i = 0; i < steps.length; i++) {
      const pwm = Math.trunc((steps[i].led_brightness / 100.0) * 4095);
      sendCommand(`SET_STEP,${i + 1},${steps[i].media_type},${i + 1},${pwm},${cv('temperature')}`, true);
      await wait(0.5);
    }
    await syncConfigToArduino();
    sendCommand('SAVE_CONFIG_TO_SD', true); await wait(0.3);
    toast('✅ Program and configuration synchronized.', { type: 'positive' });
  }

  async function startNewExperiment() { // PY L3440-3621
    try {
      print('🔄 Loading saved configuration from SD card for new experiment...');
      const sdOk = await loadConfigFromArduinoSd();
      if (!sdOk) { print('⚠️ SD card config not available, trying local oevo_config.json...'); loadLocalConfigJson(); }
      print('🔄 Loading saved program from SD card for new experiment...');
      const saved = await loadCycleProgramFromArduino();
      if (saved && saved.steps.length) { S.program = saved; print(`✅ Loaded ${saved.steps.length} steps from SD card`); }
      else { print('⚠️ Failed to load program from SD, using hardcoded defaults...'); S.program = { steps: DEFAULT_STEPS(), cycles_per_led_change: 1 }; }
      S.totalSteps = S.program.steps.length;
      print(`🔄 Set total_program_steps to ${S.totalSteps}`);
      if (!needArduino().connected) { toast('❌ Arduino not connected', { type: 'negative' }); return; }
      print('🔄 Resetting Arduino to fresh state...');
      sendCommand('STOP'); await wait(0.5);
      sendCommand('RESET_CYCLE_STEP'); await wait(0.5);
      await uploadDefaultProgram();
      S.currentCycle = 1; S.currentStep = 1; S.isRunning = true; S.isPaused = false;
      print(`🔄 Reset state: Cycle ${S.currentCycle}, Step ${S.currentStep}`);
      const csvName = newCsvLog();
      sendCommand('INIT_SD_CARD', true); await wait(2.0);
      sendCommand('SD_WRITE_HEADER', true); await wait(0.5);
      print('🔄 Resetting Arduino to fresh default state for new experiment...');
      sendCommand('JUMP_TO,1,1', true); await wait(0.2);
      print('💾 Saving system defaults to SD card for new experiment...');
      print('📤 Sending 4-point calibration (slow mode):');
      print(`   Point 1 (Low):     IR=${cv('ir_low')}, OD=${cv('od_low')}`);
      print(`   Point 2 (Mid-Low): IR=${cv('ir_mid1')}, OD=${cv('od_mid1')}`);
      print(`   Point 3 (Mid-High):IR=${cv('ir_mid2')}, OD=${cv('od_mid2')}`);
      print(`   Point 4 (High):    IR=${cv('ir_high')}, OD=${cv('od_high')}`);
      const pts = [['ir_low', 'od_low'], ['ir_mid1', 'od_mid1'], ['ir_mid2', 'od_mid2'], ['ir_high', 'od_high']];
      for (let i = 0; i < 4; i++) {
        sendCommand(`SET_CALIBRATION_POINT_${i + 1},${cv(pts[i][0])},${pyFixed(S.config[pts[i][1]], 3)}`, true);
        await wait(0.8);
        readData();
      }
      ensureInverse();
      const A = invA(), B = invB();
      print(`📤 Sending inverse calibration: a=${pyFixed(A, 2)}, b=${pyFixed(B, 4)} → OD = ${pyFixed(A, 2)}/IR + ${pyFixed(B, 4)}`);
      sendCommand(`SET_INVERSE_CALIBRATION,${pyFixed(A, 6)},${pyFixed(B, 6)}`, true); await wait(0.3);
      sendCommand(`SET_THRESHOLD,${cv('threshold')}`, true); await wait(0.3);
      sendCommand(`SET_TEMPERATURE,${cv('temperature')}`, true); await wait(0.3);
      const speeds = S.config.pump_speeds;
      for (let i = 0; i < speeds.length; i++) { sendCommand(`SET_PUMP_SPEED,${i + 1},${pyVal(speeds[i])}`, true); await wait(0.2); }
      sendCommand(`SET_STIRRING_SPEED,${cv('stirring_speed')}`, true); await wait(0.3);
      sendCommand(`SET_MAX_DISPENSATIONS,${'max_dispensations' in S.config ? cv('max_dispensations') : 400}`, true); await wait(0.3);
      sendCommand(`SET_LED_BRIGHTNESS,${'led_brightness' in S.config ? cv('led_brightness') : 500}`, true); await wait(0.3);
      print('💾 Saving defaults to SD card...');
      sendCommand('SAVE_CONFIG_TO_SD', true); await wait(1.0);
      print('✅ Arduino reset to fresh defaults');
      await wait(0.5);
      print('📤 SENDING START_TURBIDOSTAT COMMAND');
      sendCommand('START_TURBIDOSTAT', true); await wait(0.2);
      print('📤 Checking SD card status...');
      sendCommand('CHECK_SD_STATUS', true); await wait(0.2);
      setButton('Pause', 'warning', 'pause');
      toast(`🚀 New experiment started - logging to ${csvName}`, { type: 'positive' });
      emit('if:runStarted', { fresh: true, csv: csvName });
    } catch (e) {
      if (!(e instanceof PyError)) throw e;
      toast(`❌ Failed to start new experiment: ${e.message}`, { type: 'negative' });
    }
  }

  async function resumeExperiment(cycle, step) { // PY L3623-3711
    try {
      if (!needArduino().connected) { toast('❌ Arduino not connected', { type: 'negative' }); return; }
      const csvName = newCsvLog();
      print(`📁 Resume logging to local file: ${csvName}`);
      print("🔍 Loading saved configuration from Arduino's SD card...");
      const ok = await loadConfigFromArduinoSd();
      if (!ok) { print('⚠️ Failed to load config from SD card, using current interface config...'); await syncConfigToArduino(); }
      print("🔍 Loading saved program from Arduino's SD card...");
      const saved = await loadCycleProgramFromArduino();
      if (saved) { S.program = saved; S.totalSteps = saved.steps.length; print(`✅ Loaded ${saved.steps.length} steps from Arduino's SD card for resume`); }
      else print('⚠️ Failed to load program from Arduino, using current program');
      print('📤 Sending calibration to Arduino for resume...');
      ensureInverse();
      const A = invA(), B = invB();
      print(`📤 Sending inverse calibration: a=${pyFixed(A, 2)}, b=${pyFixed(B, 4)} → OD = ${pyFixed(A, 2)}/IR + ${pyFixed(B, 4)}`);
      sendCommand(`SET_INVERSE_CALIBRATION,${pyFixed(A, 6)},${pyFixed(B, 6)}`, true); await wait(0.3);
      print('📤 Uploading program to Arduino for resume...');
      sendCommand(`SET_TOTAL_STEPS,${S.program.steps.length}`, true); await wait(0.3);
      sendCommand(`SET_CYCLES_PER_LED,${pyVal(S.program.cycles_per_led_change ?? 1)}`, true); await wait(0.3);
      for (let i = 0; i < S.program.steps.length; i++) {
        const sd = S.program.steps[i];
        sendCommand(`SET_STEP,${i + 1},${sd.media_type},0,${Math.trunc((sd.led_brightness / 100.0) * 4095)},${cv('temperature')}`, true);
        await wait(0.2);
      }
      print('✅ Program uploaded to Arduino');
      await wait(0.3);
      print('📤 Sending START_TURBIDOSTAT to resume experiment...');
      sendCommand('START_TURBIDOSTAT', true); await wait(0.3);
      S.isRunning = true; S.isPaused = false;
      setButton('Pause', null, 'pause'); // quirk: the colour is not changed, so the button stays teal (MAN p19)
      toast(`▶️ Resumed experiment at Cycle ${cycle}, Step ${step}\n📁 Logging to ${csvName}`, { type: 'positive' });
      print(`✅ Resumed experiment: Cycle ${cycle}, Step ${step}`);
      emit('if:runStarted', { fresh: false, cycle, step, csv: csvName });
    } catch (e) {
      if (!(e instanceof PyError)) throw e;
      toast(`❌ Failed to resume experiment: ${e.message}`, { type: 'negative' });
      print(`❌ Resume experiment error: ${e.message}`);
    }
  }

  async function startStopExperiment() { // PY L3713-3801
    print('🔍 PAUSE/RESUME BUTTON CLICKED!');
    print(`🔍 Current button text: '${btnText()}'`);
    print(`🔍 is_paused: ${pyBool(S.isPaused)}`);
    const current = btnText();
    if (!S.arduino || !S.arduino.connected || current === 'Connect') {
      if (S.connectInProgress) {
        print('⏸️ Connect/sync already in progress - ignoring duplicate click');
        toast('⏳ Already connecting, please wait…', { type: 'info' });
        return;
      }
      S.connectInProgress = true;
      try {
        toast('🔌 Connecting to OpenEvo...', { timeout: 2 });
        const [cycle, step] = await connectAndSync();
        if (cycle !== null && step !== null) {
          const [res, lc, ls] = await showStartupDialog(cycle, step);
          if (res === 'new') await startNewExperiment();
          else if (res === 'resume') await resumeExperiment(lc, ls);
        }
        if (!S.isRunning) setButton('Connect', 'secondary', 'link');
      } finally { S.connectInProgress = false; }
      return;
    }
    if (current === 'Pause') {
      print('🔍 PAUSE button clicked!');
      sendCommand('PAUSE');
      sendCommand('SD_SYNC');
      S.isPaused = true;
      toast('⏸️ Experiment paused - SD card data synced', { type: 'info' });
      setButton('Resume', 'positive', 'play_arrow');
      print("🔍 Button changed to 'Resume'");
      emit('if:paused', { source: 'button' });
    } else if (current === 'Resume') {
      print('🔍 RESUME button clicked!');
      print(`🔍 is_paused was: ${pyBool(S.isPaused)}`);
      sendCommand('UNPAUSE');
      S.isPaused = false;
      print(`🔍 is_paused now set to: ${pyBool(S.isPaused)}`);
      toast('▶️ Experiment resumed', { type: 'positive' });
      setButton('Pause', 'warning', 'pause');
      print("🔍 Button changed to 'Pause', data plotting should resume");
      emit('if:resumed', { source: 'button' });
    } else print(`🔍 UNEXPECTED: No matching condition! current_text='${current}'`);
  }

  function skipWithMedia() { // PY L3803-3809 (arduino None -> AttributeError, no toast)
    if (!S.arduino) throw new PyError("'NoneType' object has no attribute 'connected'", 'AttributeError');
    if (S.arduino.connected) { sendCommand('SKIP_STEP'); toast('⏭️ Skipping step with media change', { type: 'info' }); }
    else toast('❌ Arduino not connected', { type: 'negative' });
  }
  function skipNoMedia() { // PY L3811-3817
    if (!S.arduino) throw new PyError("'NoneType' object has no attribute 'connected'", 'AttributeError');
    if (S.arduino.connected) { sendCommand('SKIP_NO_MEDIA'); toast('⏭️ Skipping step (no media change)', { type: 'info' }); }
    else toast('❌ Arduino not connected', { type: 'negative' });
  }
  function showJumpDialog() { // PY L3819-3859
    const d = ui.dialog({ name: 'jump' });
    ui.label(d.el, 'Jump to Cycle/Step', { cls: 'text-h6 q-mb-md' });
    const cycleIn = ui.number(d.el, { label: 'Cycle Number', value: S.currentCycle, min: 1, max: 999, cls: 'w-full' });
    const stepIn = ui.number(d.el, { label: 'Step Number', value: S.currentStep, min: 1, max: 50, cls: 'w-full' });
    async function doJump() {
      try {
        const toInt = v => { if (v === null || v === undefined) throw new PyError("int() argument must be a string, a bytes-like object or a real number, not 'NoneType'", 'TypeError'); return Math.trunc(v); };
        const cycle = toInt(cycleIn.value), step = toInt(stepIn.value);
        const steps = S.program.steps;
        if (steps && step > 0 && step <= steps.length) {
          const t = steps[step - 1] || {};
          const media = t.media_type ?? 'NEUTRAL';
          const pwm = Math.trunc(((t.led_brightness ?? 0) / 100.0) * 4095);
          print(`📤 Syncing step ${step} (Media=${media}) before jump`);
          sendCommand(`SET_STEP,${step},${media},0,${pwm},${cv('temperature')}`);
          await wait(0.2);
        }
        sendCommand(`JUMP_TO,${cycle},${step}`);
        toast(`🎯 Jumped to Cycle ${cycle}, Step ${step}`, { type: 'positive' });
        d.close();
      } catch (e) {
        if (!(e instanceof PyError)) throw e;
        toast(`❌ Jump failed: ${e.message}`, { type: 'negative' });
      }
    }
    const r = ui.row(d.el);
    ui.button(r, 'Jump', { color: 'primary', onClick: doJump });
    ui.button(r, 'Cancel', { flat: true, onClick: () => d.close() });
    d.open();
  }

  // ---------------------------------------------------------------- the 2 s background loop: update_data()
  let loopTimer = null;
  function scheduleLoop(ms) { loopTimer = later(ms, loopTick); }
  function loopTick() {
    loopTimer = null;
    if (destroyed) return;
    if (blockDepth > 0) { loopPending = true; return; } // asyncio.sleep(2.0) is over, but the loop is frozen
    try { updateData(); }
    catch (e) { if (e instanceof PyError) print(`⚠️ update loop error: ${e.message}`); else console.error(e); }
    try { periodicMemoryCleanup(); } catch (e) { console.error(e); }
    flushCsv();
    scheduleLoop(LOOP_S * 1000);
  }
  function periodicMemoryCleanup() { // PY L7953-7966 (its own 2 s loop)
    S.counters.mem++;
    if (S.counters.mem % 150 === 0) {
      print(['🧹 Periodic memory cleanup: collected ', simSeg(String(180 + ((S.counters.mem * 37) % 420)), 'gc.collect() object count is not in the documents'), ' objects']);
      print(`📊 Current data points in memory: ${S.time.length}`);
      print(`📊 Peak times tracked: ${S.peakTimes.length}`);
      print(`📊 Peak intervals tracked: ${S.peakIntervals.length}`);
    }
  }
  function setPaused(paused, source) { // the bus hears a change only (the button handler already emitted its own)
    const changed = S.isPaused !== paused;
    S.isPaused = paused;
    if (changed) emit(paused ? 'if:paused' : 'if:resumed', { source });
  }

  function updateData() { // PY L1776-2716
    const a = S.arduino;
    let lines = [];
    try { if (a && a.ser) lines = readData(); } catch (e) { print(`⚠️ Error reading Arduino data: ${e.message}`); }
    const got = lines.length > 0;
    let recently = false;
    if (a && a.ser && a.everReceived) recently = (now() - a.lastDataTime) / 1000 < 30;
    if (got) { setConn('🟢 CONNECTED'); if (S.counters.disconnect !== undefined) S.counters.disconnect = 0; }
    else if (a && a.connected) setConn('🟢 CONNECTED');
    else if (recently) { setConn('🟢 CONNECTED'); if (S.counters.disconnect !== undefined) S.counters.disconnect = 0; }
    else {
      setConn('🔴 DISCONNECTED');
      if (S.counters.disconnect === undefined) S.counters.disconnect = 0;
      S.counters.disconnect++;
      if (S.counters.disconnect % 10 === 0) print(`⚠️ Arduino not connected - skipping data update (${S.counters.disconnect}s)`);
      return;
    }
    let newPoint = false;

    for (const line of lines) {
      if (line.startsWith('$STATE,')) {
        try {
          const p = line.split(',');
          if (p.length >= 5) {
            S.stateCycle = pyIntParse(p[3]); S.stateStep = pyIntParse(p[4]);
            print(`🔍 CAPTURED STATE: Cycle ${S.stateCycle}, Step ${S.stateStep}`);
            handleStateHandshake(line);
          }
        } catch (e) { if (!(e instanceof PyError)) throw e; print(`⚠️ Error parsing current state: ${e.message}`); }
      }
      // (program capture: program_capture_active is never set True in V1.1, so that branch is dead)
    }

    for (const line of lines) handleMessageLine(line);

    for (const line of lines) {
      if (line.startsWith('@')) { const r = handleDataLine(line); if (r !== null) newPoint = r; } // each '@' line sets new_data_point
      else if (line.startsWith('$SD_STATUS')) handleSdStatus(line);
      else if (line.startsWith('$SD_ERROR')) {
        toast(`⚠️ SD Card Error: ${line.slice(10)}`, { type: 'negative' });
        setSd('💾 SD: ERROR', { cls: 'text-weight-bold text-negative' });
        print(`SD Card Error: ${line}`);
      } else if (line.startsWith('$DEBUG,SD card not found')) {
        S.sdStatus = 'NOT_FOUND';
        setSd('💾 SD: NOT INSERTED', { cls: 'text-weight-bold text-negative' });
        print('✅ SD status updated to: NOT INSERTED');
        toast('⚠️ No SD card detected in OpenEvo! Please insert SD card for data logging.', { type: 'warning' });
        print('SD Card: Not found');
      } else if (line.startsWith('$DEBUG,SD card initialization successful')) {
        S.sdStatus = 'OK';
        setSd('💾 SD: OK', { cls: 'text-weight-bold text-positive' });
        print('✅ SD status updated to: OK');
        toast('✅ SD card detected and ready for data logging!', { type: 'positive' });
        print('SD Card: Successfully detected');
      } else if (line.startsWith('$SD_WARNING')) {
        toast(`⚠️ SD Card Warning: ${line.slice(12)}`, { type: 'warning' });
        print(`SD Card Warning: ${line}`);
      } else if (line.includes('$DEBUG,SD_LOST') || line.includes('$DEBUG,SD_CHECK,CARD_MISSING')) {
        S.sdStatus = 'MISSING';
        setSd('💾 SD: CARD REMOVED!', { style: 'color: red; font-weight: bold;' });
        toast('❌ SD CARD REMOVED! Experiment auto-paused. Insert card and unpause to resume.', { type: 'negative' });
        print('❌ SD Card removed during operation');
      } else if (line.includes('$DEBUG,SD_RECOVERED')) {
        S.sdStatus = 'OK';
        setSd('💾 SD: OK (Recovered)', { style: 'color: green; font-weight: bold;' });
        toast('✅ SD Card detected! Unpause to resume experiment.', { type: 'positive' });
        print('✅ SD Card recovered');
      } else if (line.includes('$ERROR,UNPAUSE_FAILED_NO_SD')) {
        toast('❌ Cannot unpause - SD card not detected! Please insert SD card first.', { type: 'negative' });
        print('❌ Unpause failed - No SD card');
      } else if (line.startsWith('$PUMP_STATUS')) {
        const p = line.split(',');
        if (p.length >= 3) {
          const act = p[1], stt = p[2];
          if (act === 'EMPTYING' && stt === 'STARTED') toast('🔽 Emptying reactor...', { type: 'info' });
          else if (act === 'FILLING' && stt === 'STARTED') toast('🔼 Filling reactor...', { type: 'info' });
          else if (act === 'EMPTY_COMPLETE') toast(`✅ Emptying complete: ${p[2]}mL`, { type: 'positive' });
          else if (act === 'FILL_COMPLETE') toast(`✅ Filling complete: ${p[2]}mL`, { type: 'positive' });
        }
      } else if (line.startsWith('$CURRENT_STATE')) {
        try {
          const p = line.split(',');
          if (p.length >= 3) {
            const c = pyIntParse(p[1]), s = pyIntParse(p[2]);
            S.stateCycle = c; S.stateStep = s;
            print(`🔍 Current state received: Cycle ${c}, Step ${s}`);
            if (c > 1 || s > 1) toast(`📋 Previous experiment detected: Cycle ${c}, Step ${s}`, { type: 'info' });
          }
        } catch (e) { if (!(e instanceof PyError)) throw e; print(`Current state parsing error: ${e.message}`); }
      }
    }

    if (newPoint) updateUiElements();

    if (S.counters.sd === undefined) S.counters.sd = 0;
    S.counters.sd++;
    if (S.counters.sd >= 30) {
      print('📤 Periodic SD card status check...');
      sendCommand('CHECK_SD_STATUS');
      S.counters.sd = 0;
    }
  }

  function setBtnPaused(paused) {
    if (paused) setButton('Resume', 'positive', 'play_arrow');
    else setButton('Pause', 'warning', 'pause');
  }

  function handleMessageLine(line) { // the first elif chain of update_data (PY L1903-2348)
    const strip = pyStrip(line);
    if (line.includes('$DEBUG,PAUSED')) {
      print(`🔍 Physical button PAUSE detected! Line: ${strip}`);
      setPaused(true, 'firmware');
      setBtnPaused(true);
      toast('⏸️ Experiment paused', { type: 'info' });
    } else if (line.includes('$DEBUG,UNPAUSED')) {
      print(`🔍 Physical button UNPAUSE detected! Line: ${strip}`);
      print(`🔍 Setting is_paused from ${pyBool(S.isPaused)} to False`);
      setPaused(false, 'firmware');
      print(`🔍 is_paused is now: ${pyBool(S.isPaused)}`);
      setBtnPaused(false);
      toast('▶️ Experiment resumed', { type: 'positive' });
    } else if (line.includes('$DEBUG,EMPTYING_COMPLETE')) print('🔍 PUMP: Emptying phase complete');
    else if (line.includes('$DEBUG,STARTING_FILL')) print('🔍 PUMP: Starting fill phase');
    else if (line.includes('$DEBUG,FILLING_COMPLETE')) print('🔍 PUMP: Filling phase complete');
    else if (line.includes('$DEBUG,MEDIA_CHANGE_STARTING,')) {
      const parts = line.split('max_dispensations=');
      if (parts.length < 2) throw new PyError('list index out of range', 'IndexError');
      print(`🔍 PUMP: Media change starting with ${pyStrip(parts[1])} max dispensations`);
    } else if (line.includes('$DEBUG,MEDIA_CHANGE_COMPLETE')) print('🔍 PUMP: Media change complete');
    else if (line.startsWith('$PUMP_PROGRESS,')) {
      try {
        const p = line.split(',');
        if (p.length >= 4) {
          const op = p[1], cur = pyFloatParse(p[2]), tot = pyFloatParse(p[3]);
          if (tot === 0) throw new PyError('float division by zero', 'ZeroDivisionError');
          const pct = (cur / tot) * 100;
          const show = Math.abs(parseFloat(pyFixed(cur, 1)) - pyRound(cur)) < 0.15; // round(v, 1): exact binary value, half-even
          const msg = disp => `${disp}: ${pyFixed(cur, 1)}mL / ${pyFixed(tot, 1)}mL (${pyFixed(pct, 0)}%)`;
          if (op.startsWith('MANUAL_PUMP_')) {
            const pn = op.split('_').pop();
            const names = { 1: 'Neutral', 2: 'Positive', 3: 'Negative', 4: 'Empty' };
            const nm = names[pyIntParse(pn)] || `Pump ${pn}`;
            if (show) toast(msg(`🔧 Manual Pump ${pn} (${nm})`), { type: 'info', timeout: 2 });
          } else if (op === 'EMPTYING') { if (show) toast(msg('🔄 Emptying Vessel'), { type: 'warning', timeout: 2 }); }
          else if (op === 'FILLING') { if (show) toast(msg('🔄 Filling Vessel'), { type: 'positive', timeout: 2 }); }
          else if (show) toast(msg(`🔄 ${titleCase(op)}`), { type: 'info', timeout: 2 });
        }
      } catch (e) { if (!(e instanceof PyError)) throw e; print(`⚠️ Error parsing pump progress: ${e.message}`); }
    } else if (line.includes('$DEBUG,SD_FILE_OPENED_FOR_LOGGING')) print('🔍 SD: File opened for logging successfully');
    else if (line.includes('$DEBUG,SD_FILE_OPEN_FAILED')) { print('🔍 SD: File open failed for logging'); toast('❌ SD file open failed - Check SD card', { type: 'negative', timeout: 10 }); }
    else if (line.includes('$DEBUG,FILENAME:')) print(`🔍 SD: Attempted filename: ${pyStrip(line.split('FILENAME:')[1])}`);
    else if (line.includes('$DEBUG,DATA_FILE_OPEN_FAILED')) { print('🔍 SD: Data file open failed'); toast('❌ Data file open failed - Check SD card', { type: 'negative', timeout: 10 }); }
    else if (line.includes('$DEBUG,AVERAGED_DATA_FILE_OPEN_FAILED')) { print('🔍 SD: Averaged data file open failed'); toast('❌ Averaged data file open failed - Check SD card', { type: 'negative', timeout: 10 }); }
    else if (line.includes('$DEBUG,SD_HEADER_WRITTEN')) print('🔍 SD: Header written successfully');
    else if (line.includes('$DEBUG,SD_HEADER_WRITE_FAILED')) { print('🔍 SD: Header write failed'); toast('❌ SD header write failed - Check SD card', { type: 'negative', timeout: 10 }); }
    else if (line.includes('$DEBUG,LCD_UPDATE,')) {
      if (line.includes('isPaused:TRUE') && !S.isPaused) {
        print('🔄 SYNC: Arduino reports PAUSED, updating Python state');
        setPaused(true, 'lcdSync'); setBtnPaused(true);
      } else if (line.includes('isPaused:FALSE') && S.isPaused) {
        print('🔄 SYNC: Arduino reports UNPAUSED, updating Python state');
        setPaused(false, 'lcdSync'); setBtnPaused(false);
      }
    } else if (line.includes('$DEBUG,LCD_DISPLAY,')) {
      const t = pyStrip(line.split('LCD_DISPLAY,')[1]);
      if (t === 'SD_ERROR') toast('❌ SD Card Error - Check LCD display', { type: 'negative', timeout: 5 });
      else if (t === 'WATCHDOG') toast('⚠️ Watchdog Alert - Check LCD display', { type: 'warning', timeout: 5 });
    } else if (line.includes('$DEBUG,EXPERIMENT_STARTED')) print('🔍 ARDUINO: Experiment started');
    else if (line.includes('$DEBUG,EXPERIMENT_STOPPED')) print('🔍 ARDUINO: Experiment stopped');
    else if (line.includes('$DEBUG,EXPERIMENT_PAUSED')) print('🔍 ARDUINO: Experiment paused');
    else if (line.includes('$DEBUG,EXPERIMENT_UNPAUSED')) print('🔍 ARDUINO: Experiment unpaused');
    else if (line.startsWith('$LED_CAL,')) {
      try {
        const p = line.split(',');
        if (p.length >= 4) {
          const ch = pyIntParse(p[1]), inten = pyFloatParse(p[2]), wl = p[3] ? pyIntParse(p[3]) : 0;
          if (ch >= 1 && ch <= 6) {
            S.ledCal[ch] = { intensity: inten, wavelength: wl > 0 ? String(wl) : '' };
            if (inten > 0) print(`💡 LED${ch} calibration loaded: ${pyFloatRepr(inten)} mW/cm² @ ${wl}nm`);
          }
        }
      } catch (e) { if (!(e instanceof PyError)) throw e; print(`⚠️ Error parsing LED calibration: ${e.message}`); }
    } else if (line.startsWith('$LCD_CONTENT,')) {
      const content = pyStrip(line.split('$LCD_CONTENT,')[1]);
      const rows = content.split('|');
      for (const r of rows) if (r.includes('LED') && r.includes(':')) { const m = /LED(\d+):/.exec(r); if (m) S.ledChannel = parseInt(m[1], 10); }
      lcdLabel.textContent = rows.filter(r => pyStrip(r)).map(r => pyStrip(r)).join('\n');
    } else if (line.includes('$DEBUG,LCD')) print(`🔍 LCD DEBUG: ${strip}`);
    else if (line.includes('$DEBUG,TEMPS,')) {
      try {
        for (const part of pyStrip(line.split('TEMPS,')[1]).split(',')) {
          if (part.startsWith('PWM:')) S.heaterPwm = pyRound(pyFloatParse(part.split(':')[1]));
          else if (part.startsWith('Media:')) S.mediaTemp = pyFloatParse(part.split(':')[1]);
          else if (part.startsWith('Heater:')) S.heaterTemp = pyFloatParse(part.split(':')[1]);
          else if (part.startsWith('Ambient:')) S.ambientTemp = pyFloatParse(part.split(':')[1]);
          else if (part.startsWith('Setpoint:')) pyFloatParse(part.split(':')[1]);
          else if (part.startsWith('RawMedia:')) pyIntParse(part.split(':')[1]);
          else if (part.startsWith('RawHeater:')) pyIntParse(part.split(':')[1]);
        }
      } catch (e) { if (!(e instanceof PyError)) throw e; print(`⚠️ Error parsing temperature debug: ${e.message}`); print(`   Raw line: ${strip}`); }
    } else if (line.includes('$DEBUG,MAX_DISPENSATIONS_SET,')) {
      try { const n = pyIntParse(pyStrip(line.split('MAX_DISPENSATIONS_SET,')[1])); print(`✅ MAX DISPENSATIONS SET: ${n}`); toast(`✅ Max dispensations set to ${n}`, { type: 'positive' }); }
      catch (e) { if (!(e instanceof PyError)) throw e; print(`⚠️ Error parsing max dispensations set: ${e.message}`); }
    } else if (line.includes('$DEBUG,MAX_DISPENSATIONS_INVALID,')) {
      try { const n = pyIntParse(pyStrip(line.split('MAX_DISPENSATIONS_INVALID,')[1])); print(`❌ MAX DISPENSATIONS INVALID: ${n} (must be 10-500)`); toast(`❌ Invalid max dispensations: ${n} (must be 10-500)`, { type: 'negative' }); }
      catch (e) { if (!(e instanceof PyError)) throw e; print(`⚠️ Error parsing max dispensations invalid: ${e.message}`); }
    } else if (line.includes('$DEBUG,MEDIA_TYPE_UPDATED,')) print(`🔄 MEDIA TYPE UPDATED: ${pyStrip(line.split('MEDIA_TYPE_UPDATED,')[1])}`);
    else if (line.includes('$DEBUG,MEDIA_TYPE_UPDATED_JUMP,')) print(`🔄 MEDIA TYPE UPDATED (JUMP): ${pyStrip(line.split('MEDIA_TYPE_UPDATED_JUMP,')[1])}`);
    else if (line.includes('$DEBUG,FILLING_WITH_POSITIVE_MEDIA')) { print('✅ FILLING WITH POSITIVE MEDIA'); toast('✅ Filling with POSITIVE media', { type: 'positive' }); }
    else if (line.includes('$DEBUG,FILLING_WITH_NEGATIVE_MEDIA')) { print('✅ FILLING WITH NEGATIVE MEDIA'); toast('✅ Filling with NEGATIVE media', { type: 'positive' }); }
    else if (line.includes('$DEBUG,FILLING_WITH_NEUTRAL_MEDIA')) { print('✅ FILLING WITH NEUTRAL MEDIA'); toast('✅ Filling with NEUTRAL media', { type: 'positive' }); }
    else if (line.includes('$DEBUG,CALIBRATION_POINTS_SET,')) {
      try {
        const pp = pyStrip(line.split('CALIBRATION_POINTS_SET,')[1]).split(',');
        if (pp.length >= 4) print(`✅ CALIBRATION POINTS SET: irZero=${pyIntParse(pp[0])}, odZero=${pyFixed(pyFloatParse(pp[1]), 1)}, irTarget=${pyIntParse(pp[2])}, odTarget=${pyFixed(pyFloatParse(pp[3]), 1)}`);
      } catch (e) { if (!(e instanceof PyError)) throw e; print(`⚠️ Error parsing calibration points set: ${e.message}`); }
    } else if (line.includes('$DEBUG,MEDIA_CHANGE_PUMP_SELECTION,')) print(`🔍 PUMP SELECTION: ${pyStrip(line.split('MEDIA_CHANGE_PUMP_SELECTION,')[1])}`);
    else if (line.includes('$DEBUG,FILLING_WITH_DEFAULT_NEUTRAL_MEDIA,PUMP_ONE')) print('🔍 PUMP SELECTION: DEFAULT → PUMP_ONE (NEUTRAL)');
    else if (line.includes('$DEBUG,APPLY_STEP_SETTINGS,')) print(`🔍 STEP SETTINGS: ${pyStrip(line.split('APPLY_STEP_SETTINGS,')[1])}`);
    else if (line.includes('$DEBUG,APPLY_STEP_SETTINGS_ERROR,')) print(`❌ STEP SETTINGS ERROR: ${pyStrip(line.split('APPLY_STEP_SETTINGS_ERROR,')[1])}`);
    else if (line.includes('$DEBUG,') && !line.includes('TEMPS') && !line.includes('WATCHDOG') && !line.includes('EXPERIMENT') && !line.includes('LCD') &&
      !line.includes('MAX_DISPENSATIONS') && !line.includes('MEDIA_TYPE') && !line.includes('FILLING_WITH')) { /* silent catch-all */ }
    else if (line.includes('$DEBUG,WATCHDOG_STATUS,')) handleWatchdogStatus(line);
    else if (line.includes(': Experiment paused') && line.includes('$DEBUG,')) { // legacy format (V1 firmware never sends it)
      const bn = line.includes('$DEBUG,UP:') ? 'UP' : line.includes('$DEBUG,SEL:') ? 'SEL' : line.includes('$DEBUG,DOWN:') ? 'DOWN' : 'Physical';
      print(`🔍 Physical button ${bn} PAUSE detected!`);
      setPaused(true, 'firmware'); setBtnPaused(true);
      toast(`⏸️ Experiment paused via ${bn} button`, { type: 'info' });
    } else if (line.includes(': Experiment resumed') && line.includes('$DEBUG,')) {
      const bn = line.includes('$DEBUG,UP:') ? 'UP' : line.includes('$DEBUG,SEL:') ? 'SEL' : line.includes('$DEBUG,DOWN:') ? 'DOWN' : 'Physical';
      print(`🔍 Physical button ${bn} RESUME detected!`);
      setPaused(false, 'firmware'); setBtnPaused(false);
      toast(`▶️ Experiment resumed via ${bn} button`, { type: 'positive' });
    }
  }
  function handleWatchdogStatus(line) { // PY L2241-2302
    const parts = pyStrip(line.split('WATCHDOG_STATUS,')[1]);
    const sp = parts.split(',');
    const status = sp[0];
    print(`🔍 WATCHDOG: Status = ${status}`);
    const field = (pre, d) => { let v = d; for (const p of sp.slice(1)) if (p.startsWith(pre)) v = p.split(':')[1]; return v; };
    if (status === 'ACTIVE') {
      const drop = field('OD_DROP:', 'N/A'), req = field('REQUIRED:', 'N/A'), pre = field('PRE_OD:', 'N/A');
      S.currentOd = field('CURRENT_OD:', 'N/A'); // quirk: the global current_od becomes a string, so the status bar shows "OD --"
      print(`🔍 WATCHDOG DETAILS: Pre-OD: ${pre}, Current OD: ${S.currentOd}, Drop: ${drop}, Required: ${req}`);
    } else if (status === 'INACTIVE') {
      const drop = field('OD_DROP:', 'N/A'), req = field('REQUIRED:', 'N/A');
      if (drop !== 'N/A' && req !== 'N/A') toast(`✅ Watchdog cleared - OD drop sufficient (Drop: ${drop}, Required: ${req})`, { type: 'positive' });
      print(`🔍 WATCHDOG CLEARED: Drop: ${drop}, Required: ${req}`);
    }
  }

  function handleDataLine(line) { // '@' data lines (PY L2350-2527). Returns new_data_point.
    let parts;
    try {
      parts = line.slice(1).split(',');
      if (parts.length < 11) { print(`❌ Invalid data format (${parts.length} < 11 parts), skipping`); return null; }
      S.prevMediaType = S.mediaType;
      const unix = pyIntParse(parts[0]);
      const ms = pyIntParse(parts[1]);
      const od = pyFloatParse(parts[2]);
      S.currentOd = od;
      S.currentIr = pyIntParse(parts[3]);
      S.ambientTemp = pyFloatParse(parts[4]);
      S.mediaTemp = pyFloatParse(parts[5]);
      S.heaterTemp = pyFloatParse(parts[6]);
      S.currentCycle = pyIntParse(parts[8]);
      S.currentStep = pyIntParse(parts[9]);
      const mraw = parts.length > 10 ? pyStrip(parts[10]) : '';
      S.mediaType = mraw || 'NEUTRAL';
      let dil = false;
      if (parts.length > 11) {
        const f = pyStrip(parts[11]);
        dil = f === '1' || f.toLowerCase() === 'true';
        if (dil) print(`🔍 DEBUG: Dilution_Event flag detected! parts[11]='${f}', len(parts)=${parts.length}`);
      } else if (parts.length === 11) print(`🔍 DEBUG: Data line has only ${parts.length} parts, need >11 for Dilution_Event. Last part: '${parts[10]}'`);
      const hours = ms / 3600000.0;
      if (dil && !S.peakTimes.some(pt => Math.abs(pt - hours) < 0.0033)) {
        print(`🔔 Dilution Event at ${pyFixed(hours, 4)}h | GREW IN: ${S.prevMediaType} | CHANGED TO: ${S.mediaType} | PEAK COLOR: ${S.prevMediaType}`);
        S.peakTimes.push(hours); S.peakMedia.push(S.prevMediaType);
        const paired = S.peakTimes.map((t, i) => [t, S.peakMedia[i]]).sort((x, y) => x[0] - y[0]);
        S.peakTimes = paired.map(p => p[0]); S.peakMedia = paired.map(p => p[1]);
        if (S.peakTimes.length > MAX_PEAKS) { S.peakTimes = S.peakTimes.slice(-MAX_PEAKS); S.peakMedia = S.peakMedia.slice(-MAX_PEAKS); }
        recalcIntervals();
      }
      if (S.isRunning && !S.isPaused && S.csv) {
        const ledPct = Math.trunc((S.ledBrightness / 4095.0) * 100), eff = Math.trunc(ledPct * 0.885);
        S.csv.rows.push([pyInt(unix), pyInt(ms), pyFloatRepr(od), pyInt(S.currentIr), parts[4], parts[5], parts[6], parts[7], parts[8], parts[9], parts[10],
          dil ? 1 : 0, S.ledChannel, eff].map(csvField).join(','));
        S.csv.dirty = true;
      }
      let added = false;
      if (!S.configUpdating && !S.isPaused) {
        if (S.counters.downsample === undefined) S.counters.downsample = 0;
        S.counters.downsample++;
        if (S.counters.downsample >= 5) {
          S.time.push(hours); S.od.push(od); S.ir.push(S.currentIr); S.unix.push(unix); S.media.push(S.mediaType);
          print(`📊 Point added: ${pyFixed(hours, 1)}h, OD=${pyFixed(od, 3)}, NIR=${S.currentIr}, Cycle=${S.currentCycle}, Step=${S.currentStep}`);
          S.counters.downsample = 0;
          added = true;
        }
      } else if (S.configUpdating) print('⏸️ Skipping data point during config update (would have invalid calibration)');
      else if (S.isPaused) print(`⏸️ Skipping data point during pause (experiment paused) - is_paused=${pyBool(S.isPaused)}, config_updating=${pyBool(S.configUpdating)}`);
      if (S.time.length > MAX_DATA_POINTS) {
        const k = S.time.length - MAX_DATA_POINTS, oldest = S.time[k - 1];
        for (const arr of [S.time, S.od, S.ir, S.unix, S.media]) arr.splice(0, k);
        const keep = S.peakTimes.map((t, i) => [t, S.peakMedia[i]]).filter(p => p[0] > oldest);
        S.peakTimes = keep.map(p => p[0]); S.peakMedia = keep.map(p => p[1]);
        recalcIntervals();
        print(`🗜️ Trimmed ${k} oldest points, ${S.peakTimes.length} peaks remain (~${pyFixed(MAX_DATA_POINTS * 10 / 3600, 1)} hours at 10-sec intervals)`);
      }
      return added;
    } catch (e) {
      if (!(e instanceof PyError)) throw e;
      print(`❌ Data parsing error: ${e.message}`);
      print(`❌ Line that caused error: ${pyStrip(line)}`);
      print(`❌ Parts: ${parts ? pyListRepr(parts) : 'No parts available'}`);
      print(simSeg('Traceback (most recent call last): …', 'traceback.print_exc() prints the full Python traceback here; shortened in the practice console'));
      return null;
    }
  }
  const csvField = v => { const s = String(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  function recalcIntervals() {
    S.peakIntervals = [];
    for (let i = 1; i < S.peakTimes.length; i++) { const iv = S.peakTimes[i] - S.peakTimes[i - 1]; if (iv > 0) S.peakIntervals.push(iv); }
  }
  function handleSdStatus(line) { // PY L2536-2577
    print(`🔍 Received SD status: ${line}`);
    try {
      const p = line.split(',');
      print(`🔍 SD status parts: ${pyListRepr(p)}`);
      if (p.length >= 3) {
        S.sdStatus = p[1];
        S.sdFree = pyIntParse(p[2]);
        print(`🔍 Parsed SD status: ${S.sdStatus}, ${S.sdFree}MB`);
        print('🔍 Attempting to update SD label. Label exists: True');
        const u = S.sdStatus.toUpperCase();
        if (u === 'OK') setSd(`💾 SD: OK (${S.sdFree}MB)`, { style: 'color: green; font-weight: bold;' });
        else if (u === 'NOT_FOUND' || u === 'NOT_INSERTED') {
          setSd('💾 SD: NOT INSERTED', { style: 'color: red; font-weight: bold;' });
          toast('⚠️ No SD card detected! Please insert SD card for data logging.', { type: 'warning' });
        } else {
          setSd(`💾 SD: ${S.sdStatus}`, { style: 'color: red; font-weight: bold;' });
          toast(`⚠️ SD Card Issue: ${S.sdStatus}`, { type: 'warning' });
        }
        print(`✅ SD status updated to: ${sdLabel.textContent}`);
        print(`SD Card Status: ${S.sdStatus}, Free Space: ${S.sdFree}MB`);
      }
    } catch (e) { if (!(e instanceof PyError)) throw e; print(`SD status parsing error: ${e.message}`); }
  }

  function handleStateHandshake(stateLine) { // PY L1519-1775
    try {
      const p = stateLine.split(',');
      if (p.length < 23) return;
      const running = p[1] === '1', paused = p[2] === '1';
      S.currentCycle = pyIntParse(p[3]); S.currentStep = pyIntParse(p[4]);
      const ledPin = pyIntParse(p[5]), ledBr = pyIntParse(p[6]);
      S.mediaType = pyStrip(p[8]) ? pyStrip(p[8]) : 'NEUTRAL';
      const threshold = pyFloatParse(p[9]), temp = pyFloatParse(p[10]);
      pyIntParse(p[11]);
      const maxDisp = pyIntParse(p[12]);
      if (ledPin >= 1 && ledPin <= 6) S.ledChannel = ledPin;
      const hasPrev = running || S.currentCycle > 1 || (S.currentCycle === 1 && S.currentStep > 1);
      if (running) {
        print('🔄 RECONNECTING to running experiment:');
        print(`   📊 Cycle ${S.currentCycle}, Step ${S.currentStep}`);
        print(`   💡 LED${ledPin}: ${ledBr > 0 ? Math.trunc(ledBr / 4095 * 100) : 50}%`);
        print(`   🧪 Media: ${S.mediaType}`);
        print(`   ⏸️ Paused: ${paused ? 'Yes' : 'No'}`);
        S.isRunning = true;
        if (S.isPaused !== paused) setPaused(paused, 'handshake'); else S.isPaused = paused;
        setBtnPaused(paused);
        try {
          const v = parseStateConfig(p, p.length >= 25 ? 'running' : 'running23');
          v.threshold = threshold; v.temp = temp; v.maxDisp = maxDisp;
          applyStateConfig(v, 'running');
          calculateAndUpdateCalibration();
          print(`📋 Synced ALL config from Arduino: threshold=${pyFloatRepr(threshold)}, temperature=${pyFloatRepr(temp)}°C, max_disp=${maxDisp}`);
          print(`   stirring_speed=${v.stir}, led_brightness=${v.led}`);
          print(`   calibration: ir_zero=${v.irZero}, od_zero=${pyFloatRepr(v.odZero)}, ir_target=${v.irTarget}, od_target=${pyFloatRepr(v.odTarget)}`);
          print(`   pump_speeds=[${v.pumps.join(', ')}]`);
        } catch (e) { if (!(e instanceof PyError)) throw e; print(`⚠️ Error syncing config from Arduino: ${e.message}`); }
        toast(`🔄 Reconnected to running experiment (Cycle ${S.currentCycle}, Step ${S.currentStep})`, { type: 'positive' });
      } else if (hasPrev) {
        print('📊 DETECTED previous experiment data:');
        print(`   📊 Last position: Cycle ${S.currentCycle}, Step ${S.currentStep}`);
        print(`   🧪 Last media: ${S.mediaType}`);
        print('   💾 Previous experiment data available for continuation');
        S.hasPrevData = true;
      } else print('🔍 No running experiment found - will use system defaults for new experiment');
      try {
        const v = parseStateConfig(p, 'state');
        v.threshold = threshold; v.temp = temp; v.maxDisp = maxDisp;
        applyStateConfig(v, 'state');
        calculateAndUpdateCalibration();
        const c = S.config;
        print(`📋 Synced ALL config from Arduino state: threshold=${pyFloatRepr(threshold)}, temperature=${pyFloatRepr(temp)}°C, max_disp=${maxDisp}`);
        print(`   stirring_speed=${v.stir}, led_brightness=${v.led}`);
        if (v.irMid1 > 0 || v.irMid2 > 0) {
          print(`   calibration (4-point): ir_low=${v.irZero}, od_low=${pyFloatRepr(v.odZero)}`);
          if (v.irMid1 > 0) print(`                          ir_mid1=${v.irMid1}, od_mid1=${pyFloatRepr(v.odMid1)}`);
          if (v.irMid2 > 0) print(`                          ir_mid2=${v.irMid2}, od_mid2=${pyFloatRepr(v.odMid2)}`);
          print(`                          ir_high=${v.irTarget}, od_high=${pyFloatRepr(v.odTarget)}`);
        } else print(`   calibration (2-point): ir_low=${v.irZero}, od_low=${pyFloatRepr(v.odZero)}, ir_high=${v.irTarget}, od_high=${pyFloatRepr(v.odTarget)}`);
        print(`   pump_speeds=[${v.pumps.join(', ')}]`);
        if (c.useInverse) print(`   📐 Using INVERSE calibration: OD = ${pyFixed(invA(), 2)}/IR + ${pyFixed(invB(), 4)}, R²=${pyFixed('r_squared' in c ? c.r_squared : 0, 4)}`);
        else print(`   📐 Using LINEAR fallback: slope=${pyFixed('slope' in c ? c.slope : 0, 8)}, intercept=${pyFixed('intercept' in c ? c.intercept : 0, 6)}`);
      } catch (e) { if (!(e instanceof PyError)) throw e; print(`⚠️ Error syncing config from Arduino state: ${e.message}`); }
    } catch (e) {
      if (!(e instanceof PyError)) throw e;
      print(`❌ Error parsing state handshake: ${e.message}`);
      print(`   Raw line: ${stateLine}`);
    }
  }

  // ---------------------------------------------------------------- update_ui_elements() (PY L2717-3021)
  function updateUiElements() {
    if (S.time.length) { simReadD.style.display = ''; simReadE.style.display = ''; }
    try {
      st.cycle.textContent = `Cycle ${S.currentCycle}`;
      st.step.textContent = `Step ${S.currentStep}/${S.totalSteps}`;
      st.media.textContent = `${S.mediaType}`;
      st.od.textContent = typeof S.currentOd === 'number' ? `OD ${pyFixed(S.currentOd, 3)}` : 'OD --';
      st.ir.textContent = `IR ${S.currentIr}`;
      st.temp.textContent = `Media ${pyFixed(S.mediaTemp, 1)}°C`;
      st.ambient.textContent = `Ambient ${pyFixed(S.ambientTemp, 1)}°C`;
      st.heater.textContent = `Heater ${pyFixed(S.heaterTemp, 1)}°C`;
      st.pwm.textContent = `Heater PWM ${S.heaterPwm}`;
      const ledArd = (S.ledBrightness / 4095.0) * 100;
      let expected = 0;
      try {
        const steps = S.program.steps;
        if (steps && S.currentStep > 0 && S.currentStep <= steps.length) expected = steps[S.currentStep - 1].led_brightness ?? 0;
      } catch (e) { /* pass */ }
      const disp = ledArd > 0 ? ledArd : expected;
      const cal = S.ledCal[S.ledChannel] || {};
      const ci = cal.intensity || 0, cw = cal.wavelength || '';
      if (disp > 0) {
        const irr = ci > 0 ? ci * (disp / 100.0) : 0;
        if (ci > 0 && cw) st.led.textContent = `LED ${S.ledChannel} (${cw}nm): ${pyFixed(disp, 0)}% (${pyFixed(irr, 2)} mW/cm²)`;
        else if (ci > 0) st.led.textContent = `LED ${S.ledChannel}: ${pyFixed(disp, 0)}% (${pyFixed(irr, 2)} mW/cm²)`;
        else st.led.textContent = `LED ${S.ledChannel}: ${pyFixed(disp, 0)}%`;
        const eff = disp * OD_MEASUREMENT_DUTY_CYCLE;
        st.dose.textContent = ci > 0 ? `Effective Dose: ${pyFixed(eff, 1)}% (${pyFixed(ci * (eff / 100.0), 2)} mW/cm²)` : `Effective Dose: ${pyFixed(eff, 1)}%`;
      } else { st.led.textContent = 'LED OFF'; st.dose.textContent = ''; }
    } catch (e) { print(`Status update error: ${e.message}`); }

    try {
      if (S.time.length && S.od.length) {
        if (!S.time.length || S.lastMediaStart === 0) { S.lastMediaStart = S.time[S.time.length - 1]; S.lastMediaType = S.mediaType; }
        if (S.mediaType !== S.lastMediaType) {
          if (S.lastMediaType === 'POSITIVE' || S.lastMediaType === 'NEGATIVE') S.mediaAreas.push([S.lastMediaStart, S.time[S.time.length - 1], S.lastMediaType === 'POSITIVE' ? '#bbdefb' : '#ffcdd2']);
          S.lastMediaType = S.mediaType; S.lastMediaStart = S.time[S.time.length - 1];
        }
        const areas = S.mediaAreas.slice();
        if (S.mediaType === 'POSITIVE' || S.mediaType === 'NEGATIVE') areas.push([S.lastMediaStart, S.time[S.time.length - 1], S.mediaType === 'POSITIVE' ? '#bbdefb' : '#ffcdd2']);
        const n = Math.min(S.time.length, S.od.length, S.ir.length, S.unix.length);
        if (n < S.time.length) print(`⚠️ Data length mismatch! time:${S.time.length}, od:${S.od.length}, ir:${S.ir.length}, unix:${S.unix.length}`);
        let odD = [], irD = [], tD = [], uD = [];
        const tLast = S.time[S.time.length - 1], nowMs = now();
        for (let i = 0; i < n; i++) {
          const t = S.time[i];
          odD.push([t, S.od[i]]); irD.push([t, S.ir[i]]);
          tD.push([t, fmtLocal(new Date(nowMs - tLast * 3600000 + t * 3600000))]);
          uD.push([t, S.unix[i]]);
        }
        if (odD.length > 5000) {
          const ds = d => { const step = d.length / 5000; const out = []; for (let i = 0; i < 5000; i++) out.push(d[Math.trunc(i * step)]); return out; };
          odD = ds(odD); irD = ds(irD); tD = ds(tD); uD = ds(uD);
          print(`📊 Downsampled ${S.time.length} points → 5000 points for chart rendering`);
        }
        const o = odChart.opt;
        o.series.od = odD; o.series.ir = irD; o.series.time = tD; o.series.unix = uD; o.areas = areas;
        o.series.thr = [[S.time.length ? S.time[0] : 0, S.config.threshold], [S.time.length ? tLast : 1, S.config.threshold]];
        if (irD.length) print(`📊 Chart update: ${irD.length} IR points, last IR=${irD[irD.length - 1][1]}, ir_data len=${S.ir.length}`);
        odChart.update();
      }
      if (S.peakIntervals.length) {
        const data = [];
        S.peakIntervals.forEach((iv, i) => {
          if (iv <= 0) return;
          const media = i + 1 < S.peakMedia.length ? S.peakMedia[i + 1] : 'NEUTRAL';
          let ts = '', hrs = 0;
          if (i + 1 < S.peakTimes.length && S.unix.length) {
            hrs = S.peakTimes[i + 1];
            const pu = (S.unix.length ? S.unix[0] : 0) + S.peakTimes[i + 1] * 3600;
            const d = new Date(pu * 1000);
            ts = Number.isFinite(d.getTime()) ? fmtUtc(d) + ' UTC' : `${pyFixed(S.peakTimes[i + 1], 2)}h`;
          }
          data.push({ value: [i + 1, iv], media, peakTimeHours: hrs, timestamp: ts,
            color: media === 'POSITIVE' ? '#2196F3' : media === 'NEGATIVE' ? '#f44336' : '#000000' });
        });
        const po = peakChart.opt;
        po.data = data; po.styled = true;
        const maxN = S.peakIntervals.length, maxIv = Math.max(...S.peakIntervals);
        const curX = po.xAxis.max, curY = po.yAxis.max;
        if (curX === null || curY === null) throw new PyError("unsupported operand type(s) for *: 'NoneType' and 'float'", 'TypeError'); // quirk after Peak Reset Zoom
        if (maxN > curX * 0.9) { po.xAxis.max = maxN + 5; print(`📈 Auto-expanded peak chart x-axis to ${maxN + 5}`); }
        if (maxIv > curY * 0.9) { po.yAxis.max = maxIv * 1.2; print(`📈 Auto-expanded peak chart y-axis to ${pyFixed(maxIv * 1.2, 2)}`); }
        peakChart.update();
      }
      const slope = calculateVisibleSlope(S.time, S.od, S.odRange);
      slopeLabel.textContent = `Slope: ${pyFixed(slope, 4)} OD/h`;
    } catch (e) {
      if (!(e instanceof PyError)) { console.error(e); return; }
      print(`❌ Chart update failed: ${e.message}`);
    }
  }
  function calculateVisibleSlope(x, y, range) {
    if (!x.length || !y.length || x.length < 2) return 0.0;
    const pts = [];
    for (let i = 0; i < Math.min(x.length, y.length); i++) if (range[0] <= x[i] && x[i] <= range[1]) pts.push([x[i], y[i]]);
    if (pts.length < 2) return 0.0;
    let sx = 0, sy = 0, sxy = 0, sx2 = 0;
    for (const [a, b] of pts) { sx += a; sy += b; sxy += a * b; sx2 += a * a; }
    const n = pts.length, den = n * sx2 - sx * sx;
    return den !== 0 ? (n * sxy - sx * sy) / den : 0.0;
  }
  function updateOdChartAxes() { // PY L4995-5009
    const o = odChart.opt;
    const or = (v, d) => (v ? v : d);
    o.xAxis.min = or(xMinIn.value, 0); o.xAxis.max = or(xMaxIn.value, 24);
    o.yAxis[0].min = or(yMinIn.value, 0); o.yAxis[0].max = or(yMaxIn.value, 6);
    o.yAxis[1].min = or(irMinIn.value, 0); o.yAxis[1].max = or(irMaxIn.value, 30000);
    S.odRange = [or(xMinIn.value, 0), or(xMaxIn.value, 24)];
    odChart.update();
  }
  function updatePeakChartAxes() { // PY L5011-5021
    const o = peakChart.opt;
    const or = (v, d) => (v ? v : d);
    o.xAxis.min = or(pxMinIn.value, 0); o.xAxis.max = or(pxMaxIn.value, 50);
    o.yAxis.min = or(pyMinIn.value, 0); o.yAxis.max = or(pyMaxIn.value, 50);
    peakChart.update();
  }
  function resetOdChartZoom() { // PY L3041-3068
    const o = odChart.opt;
    o.xAxis.min = null; o.xAxis.max = null;
    o.yAxis[0].min = 0; o.yAxis[0].max = 6; o.yAxis[1].min = 0; o.yAxis[1].max = 30000;
    odChart.update();
    if (S.time.length) S.odRange = [Math.min(...S.time), Math.max(...S.time)];
    print('🔄 OD chart reset to auto-scaling mode (will expand with new data)');
    toast('Chart reset to auto-scaling mode', { type: 'positive' });
  }
  function resetPeakChartZoom() { // PY L3070-3087
    const o = peakChart.opt;
    o.xAxis.min = null; o.xAxis.max = null; o.yAxis.min = null; o.yAxis.max = null;
    peakChart.update();
    print('🔄 Peak chart reset to auto-scaling mode');
    toast('Peak chart reset to auto-scaling', { type: 'positive' });
  }

  // ---------------------------------------------------------------- state, preset, destroy
  function snapshot() {
    const a = S.arduino;
    return {
      connected: !!(a && a.connected), arduinoNone: a === null, port: a ? a.port : null, portOpen: !!(a && a.ser),
      running: S.isRunning, paused: S.isPaused, connectInProgress: S.connectInProgress, configUpdating: S.configUpdating,
      syncedClock: S.syncedClock, configSaved: S.configSaved, programSaved: S.programSaved,
      config: JSON.parse(JSON.stringify(S.config)),
      program: { steps: S.program.steps.map(s => Object.assign({}, s)), cycles_per_led_change: S.program.cycles_per_led_change },
      ledCalibration: JSON.parse(JSON.stringify(S.ledCal)),
      cycle: S.currentCycle, step: S.currentStep, totalSteps: S.totalSteps, mediaType: S.mediaType, ledChannel: S.ledChannel,
      od: S.currentOd, ir: S.currentIr, mediaTemp: S.mediaTemp, heaterTemp: S.heaterTemp, ambientTemp: S.ambientTemp, heaterPwm: S.heaterPwm,
      buttonText: btnText(), connectionText: connLabel.textContent, sdText: sdLabel.textContent, lcdText: lcdLabel.textContent,
      isGlobal: S.isGlobal, globalUrl: S.globalUrl, csvFile: S.csv ? S.csv.name : null,
      points: S.time.length, peaks: S.peakTimes.length, blocked: blockDepth > 0,
    };
  }

  let presetRun = 0;
  function preset(p = {}) { // facts that hold when practice starts at a later step (no prints, no goal events)
    const run = ++presetRun;
    if (p.configSaved && typeof p.configSaved === 'object') {
      Object.assign(S.config, p.configSaved);
      silent(() => calculateAndUpdateCalibration()); // the calibration maths prints; a preset stays silent
      writeFile('oevo_config.json', jsonDump(Object.assign({}, S.config), k => FLOAT_KEYS.has(k)));
      S.configSaved = true;
    } else if (p.configSaved) S.configSaved = true;
    if (p.programSaved) {
      if (typeof p.programSaved === 'object' && Array.isArray(p.programSaved.steps)) S.program = { steps: p.programSaved.steps.map(s => Object.assign({}, s)), cycles_per_led_change: p.programSaved.cycles_per_led_change ?? 1 };
      S.programSaved = true;
      S.totalSteps = S.program.steps.length;
    }
    if (p.syncedClock) S.syncedClock = true;
    if (p.connected === false && S.arduino && S.arduino.ser) silent(() => arduinoClose());
    if (p.connected || p.running) {
      if (!S.arduino) S.arduino = newArduino();
      const a = S.arduino;
      if (!a.connected) {
        const port = (link?.listPorts?.() || [])[0];
        if (!port) return;
        rx.length = 0; S.portDead = false;
        let ok = false;
        try { ok = !!link.open(port.device); } catch (e) { ok = false; }
        if (!ok) return;
        Object.assign(a, { ser: true, connected: true, port: port.device, userInitiated: true, lastDataTime: now(), everReceived: false });
        setConn('🟢 CONNECTED');
        a.monitorRunning = true; stopWatchdog(); wdTimer = setInterval(watchdogPass, 1000);
        // The find_arduino() drain of the boot lines, then what connect_and_sync() loads (config from $STATE, the
        // program), all done silently so the interface holds what the Arduino holds, as after a real Connect.
        presetDrainUntil = now() + 4500;
        presetLoad = { boot: true, state: null, started: false, ended: false, cycles: 1, steps: [],
          cfg: p.configSaved && typeof p.configSaved === 'object' ? p.configSaved : null,
          keepProgram: !!(p.programSaved && typeof p.programSaved === 'object' && Array.isArray(p.programSaved.steps)) };
        later(3000, () => {
          if (run !== presetRun || !S.arduino || !S.arduino.ser || !presetLoad) return;
          presetLoad.boot = false;
          link.write('GET_CURRENT_STATE'); link.write('GET_CURRENT_PROGRAM');
          presetDrainUntil = Math.max(presetDrainUntil, now() + 1500);
        });
      }
      if (p.running && !S.isRunning) {
        later(Math.max(0, presetDrainUntil - now()) + 200, () => {
          if (run !== presetRun || !S.arduino || !S.arduino.ser) return;
          for (const c of ['STOP', 'INIT_SD_CARD', 'SD_WRITE_HEADER', 'JUMP_TO,1,1', 'SAVE_CONFIG_TO_SD', 'START_TURBIDOSTAT', 'CHECK_SD_STATUS']) { link.write(c); }
          S.isRunning = true; S.isPaused = !!p.paused;
          if (p.paused) link.write('PAUSE');
          // the replies to these silent commands are drained silently too (INIT_SD_CARD can block the board for seconds)
          presetDrainUntil = now() + 5000; presetCaptureSd = true; presetSdLine = null;
          setBtnPaused(!!p.paused);
          if (!S.csv) newCsvLog();
        });
      }
    }
  }
  function silent(fn) { const subs = [...consoleSubs]; consoleSubs.clear(); try { return fn(); } finally { for (const s of subs) consoleSubs.add(s); } }
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    stopWatchdog();
    try { offLine?.(); } catch (e) { /* ignore */ }
    try { offDisc?.(); } catch (e) { /* ignore */ }
    for (const off of offBus) { try { off?.(); } catch (e) { /* ignore */ } }
    odChart.destroy(); peakChart.destroy();
    consoleSubs.clear(); lineSubs.clear();
    el.removeEventListener('pointerdown', claimHost, true);
    if (ui.getHost() === host) ui.setHost(null);
    el.remove();
  }

  // start the background loop (PY L8041-8044); the first pass runs right away
  scheduleLoop(0);

  const api = {
    el,
    get state() { return snapshot(); },
    preset,
    destroy,
    onConsole(cb) { consoleSubs.add(cb); return () => consoleSubs.delete(cb); },
    setLoopCounters({ hb, mem } = {}) { if (Number.isFinite(hb)) S.counters.disconnect = hb; if (Number.isFinite(mem)) S.counters.mem = mem; },
    get consoleHistory() { return history.slice(); },
    readData: () => readData(),
  };
  return api;
}

// ───────────────────────────────────────────────────────────────── charts (hand-written ECharts look-alike)
// Draws the two ui.echart charts of PY L5083-5195 / L5207-5262 the way ECharts 6 (bundled with NiceGUI 3.4.1) draws
// them: nice-number ticks, split lines, legend, cross axis pointer with labels, axis tooltip, inside + slider data zoom.
// `opt` mirrors the Python-side options dict; update() is ui.echart.update() (redraws what the options say now).
// The colours of the tooltip dots and pointer labels were measured from Interface Manual p. 18 (ECharts 6 palette).

const PAL = ['#5070dd', '#b6d634', '#505372', '#ff994d']; // ECharts 6 default palette: OD940, NIR, Time & Date, Unix Time
const POINTER_BG = '#56669a';

function niceNum(val) {
  if (!(val > 0)) return 1;
  const e = Math.floor(Math.log10(val)), p = 10 ** e, f = val / p;
  const nf = f < 1.5 ? 1 : f < 2.5 ? 2 : f < 4 ? 3 : f < 7 ? 5 : 10;
  return Number((nf * p).toPrecision(12));
}
const precOf = v => { if (!Number.isFinite(v)) return 0; const s = String(v); if (s.includes('e-')) return parseInt(s.split('e-')[1], 10); const i = s.indexOf('.'); return i < 0 ? 0 : s.length - i - 1; };
const roundTo = (v, p) => Number(v.toFixed(Math.min(20, Math.max(0, p))));
function axisScale(fixMin, fixMax, dMin, dMax, split, window) {
  let min = fixMin != null ? fixMin : dMin, max = fixMax != null ? fixMax : dMax;
  if (!Number.isFinite(min) || !Number.isFinite(max)) { min = fixMin != null ? fixMin : 0; max = fixMax != null ? fixMax : (min + 1); }
  if (fixMin == null && min > 0) min = 0;
  if (fixMax == null && max < 0) max = 0;
  if (min === max) { if (fixMax == null) max = min === 0 ? 1 : max + Math.abs(max) / 2; else if (fixMin == null) min = min - (Math.abs(min) / 2 || 1); else max = min + 1; }
  if (max < min) { const t = min; min = max; max = t; }
  let interval = niceNum((max - min) / split);
  if (fixMin == null) min = roundTo(Math.floor(min / interval) * interval, precOf(interval));
  if (fixMax == null) max = roundTo(Math.ceil(max / interval) * interval, precOf(interval));
  let lo = min, hi = max, fixedLo = fixMin != null, fixedHi = fixMax != null;
  const full = { min, max };
  if (window && (window[0] > 0 || window[1] < 100)) {
    const span = max - min;
    lo = min + span * window[0] / 100; hi = min + span * window[1] / 100;
    if (!(hi > lo)) hi = lo + span * 1e-6;
    interval = niceNum((hi - lo) / split);
    fixedLo = fixedHi = true;
  }
  const prec = precOf(interval);
  const ticks = [];
  let v = roundTo(Math.ceil(lo / interval - 1e-9) * interval, prec);
  if (fixedLo && v - lo > interval * 1e-6) ticks.push(lo);
  for (let guard = 0; v <= hi + interval * 1e-6 && guard < 500; guard++) { ticks.push(v); v = roundTo(v + interval, prec); }
  if (fixedHi && hi - ticks[ticks.length - 1] > interval * 1e-6) ticks.push(hi);
  return { min: lo, max: hi, full, ticks, interval, prec };
}
const fmtTick = (v, prec) => addCommas(roundTo(v, prec));

function createChart(box, kind, threshold = 5.0) {
  const base = document.createElement('canvas');
  const over = document.createElement('canvas');
  base.style.pointerEvents = 'none';
  box.append(base, over);
  const tip = document.createElement('div');
  tip.className = 'pm-if-tip' + (kind === 'peak' ? ' pk' : '');
  tip.style.display = 'none';
  box.appendChild(tip);

  const opt = kind === 'od'
    ? { xAxis: { min: null, max: null }, yAxis: [{ min: 0, max: 6 }, { min: 0, max: 25000 }],
      series: { od: [], ir: [], time: [], unix: [], thr: [[0, threshold], [24, threshold]] }, areas: [] }
    : { xAxis: { min: 0, max: 10 }, yAxis: { min: 0, max: 24 }, data: [], styled: false };
  let shown = snap();
  const zoom = [0, 100];
  const hidden = new Set();
  let G = null, mouse = null, drag = null, dead = false;

  function snap() { // what the browser chart shows after update()
    return {
      x: Object.assign({}, opt.xAxis),
      y: Array.isArray(opt.yAxis) ? opt.yAxis.map(a => Object.assign({}, a)) : Object.assign({}, opt.yAxis),
      series: opt.series ? Object.assign({}, opt.series) : null,
      areas: (opt.areas || []).slice(), data: (opt.data || []).slice(), styled: !!opt.styled,
    };
  }
  function update() { shown = snap(); draw(); }

  function size() {
    const w = box.clientWidth, h = box.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1);
    for (const c of [base, over]) {
      const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    }
    return { w, h, dpr };
  }

  function seriesList() {
    if (kind === 'od') {
      const s = shown.series;
      return [
        { key: 'od', name: 'OD940', data: s.od, yi: 0, color: '#000000', width: 2, smooth: true, dot: PAL[0], legend: '#00AA00' },
        { key: 'ir', name: 'NIR', data: s.ir, yi: 1, color: '#0066FF', width: 2, smooth: true, dot: PAL[1], legend: '#0066FF' },
        { key: 'time', name: 'Time & Date', data: s.time, yi: 0, invisible: true, dot: PAL[2], text: true },
        { key: 'unix', name: 'Unix Time', data: s.unix, yi: 0, invisible: true, dot: PAL[3] },
        { key: 'thr', name: '', data: s.thr, yi: 0, color: 'red', width: 2, dash: true, silent: true },
      ];
    }
    return [{ key: 'peak', name: 'Peak Intervals', data: shown.data.map(d => d.value), items: shown.data, yi: 0,
      color: shown.styled ? '#333333' : PAL[0], width: shown.styled ? 2.5 : 2, symbol: shown.styled ? 12 : 6 }];
  }

  function layout(w, h) {
    const g = { x: 90, y: 40, w: Math.max(10, w - 180), h: Math.max(10, h - 130) };
    const list = seriesList().filter(s => !hidden.has(s.name));
    let xmin = Infinity, xmax = -Infinity;
    for (const s of list) for (const d of s.data) { const v = d[0]; if (Number.isFinite(v)) { if (v < xmin) xmin = v; if (v > xmax) xmax = v; } }
    const x = axisScale(shown.x.min, shown.x.max, xmin, xmax, 5, zoom);
    const ys = [];
    const yOpts = Array.isArray(shown.y) ? shown.y : [shown.y];
    yOpts.forEach((yo, i) => {
      let lo = Infinity, hi = -Infinity;
      for (const s of list) if (s.yi === i && !s.text) for (const d of s.data) { const v = d[1]; if (typeof v === 'number' && Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
      ys.push(axisScale(yo.min, yo.max, lo, hi, kind === 'peak' ? 4 : 5, null));
    });
    const X = v => g.x + (v - x.min) / (x.max - x.min) * g.w;
    const Y = (v, i = 0) => g.y + g.h - (v - ys[i].min) / (ys[i].max - ys[i].min) * g.h;
    const slider = { x: g.x, y: h - 5 - 25, w: g.w, h: 25 };
    return { w, h, g, x, ys, X, Y, slider, list };
  }

  function draw() {
    if (dead) return;
    const { w, h, dpr } = size();
    if (w < 20 || h < 20) return;
    G = layout(w, h);
    const c = base.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const { g, x, ys, X, Y } = G;
    c.font = '12px sans-serif';
    if (kind === 'peak') { c.fillStyle = 'rgba(0,0,0,0.02)'; c.fillRect(g.x, g.y, g.w, g.h); }
    // split lines
    c.lineWidth = 1;
    c.strokeStyle = '#e3e6ec';
    c.beginPath();
    for (const t of x.ticks) { const px = Math.round(X(t)) + 0.5; c.moveTo(px, g.y); c.lineTo(px, g.y + g.h); }
    ys.forEach((ya, i) => { for (const t of ya.ticks) { const py = Math.round(Y(t, i)) + 0.5; c.moveTo(g.x, py); c.lineTo(g.x + g.w, py); } });
    c.stroke();
    if (kind === 'peak') { c.strokeStyle = '#ccc'; c.strokeRect(g.x + 0.5, g.y + 0.5, g.w - 1, g.h - 1); }
    // plot area clip
    c.save();
    c.beginPath(); c.rect(g.x, g.y - 1, g.w, g.h + 2); c.clip();
    for (const ar of (kind === 'od' ? shown.areas : [])) {
      const x0 = Math.max(g.x, X(ar[0])), x1 = Math.min(g.x + g.w, X(ar[1]));
      if (x1 > x0) { c.globalAlpha = 0.3; c.fillStyle = ar[2]; c.fillRect(x0, g.y, x1 - x0, g.h); c.globalAlpha = 1; }
    }
    for (const s of G.list) {
      if (s.invisible || !s.data.length) continue;
      const pts = [];
      const lo = x.min, hi = x.max, span = hi - lo;
      for (let i = 0; i < s.data.length; i++) {
        const d = s.data[i];
        if (typeof d[1] !== 'number') continue;
        const nx = s.data[i + 1], px = s.data[i - 1];
        if (d[0] < lo - span && !(nx && nx[0] >= lo)) continue;
        if (d[0] > hi + span && !(px && px[0] <= hi)) continue;
        pts.push([X(d[0]), Y(d[1], s.yi)]);
      }
      if (!pts.length) continue;
      c.strokeStyle = s.color; c.lineWidth = s.width || 2; c.lineJoin = 'round'; c.lineCap = 'round';
      c.setLineDash(s.dash ? [8, 6] : []);
      c.beginPath();
      if (s.smooth && pts.length > 2 && pts.length < 1500) smoothPath(c, pts, 0.5); else { c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); }
      c.stroke();
      c.setLineDash([]);
      if (s.symbol) {
        s.items?.forEach((it, i) => {
          const d = s.data[i]; const px = X(d[0]), py = Y(d[1]);
          if (px < g.x - 6 || px > g.x + g.w + 6) return;
          c.beginPath(); c.arc(px, py, s.symbol / 2, 0, Math.PI * 2);
          c.fillStyle = shown.styled ? (it.color || '#000') : '#fff'; c.fill();
          c.lineWidth = shown.styled ? 2 : 1.5; c.strokeStyle = shown.styled ? '#fff' : PAL[0]; c.stroke();
        });
      }
    }
    c.restore();
    // axes: lines, ticks, labels, names
    c.strokeStyle = '#b8bdc8'; c.lineWidth = 1;
    c.beginPath();
    c.moveTo(g.x, g.y + g.h + 0.5); c.lineTo(g.x + g.w, g.y + g.h + 0.5);
    c.moveTo(g.x - 0.5, g.y); c.lineTo(g.x - 0.5, g.y + g.h);
    if (ys.length > 1) { c.moveTo(g.x + g.w + 0.5, g.y); c.lineTo(g.x + g.w + 0.5, g.y + g.h); }
    for (const t of x.ticks) { const px = Math.round(X(t)) + 0.5; c.moveTo(px, g.y + g.h); c.lineTo(px, g.y + g.h + 5); }
    ys.forEach((ya, i) => { for (const t of ya.ticks) { const py = Math.round(Y(t, i)) + 0.5; if (i === 0) { c.moveTo(g.x - 5, py); c.lineTo(g.x, py); } else { c.moveTo(g.x + g.w, py); c.lineTo(g.x + g.w + 5, py); } } });
    c.stroke();
    c.fillStyle = '#666'; c.font = '12px sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'top';
    for (const t of x.ticks) c.fillText(fmtTick(t, x.prec), X(t), g.y + g.h + 8);
    ys.forEach((ya, i) => {
      c.textAlign = i === 0 ? 'right' : 'left'; c.textBaseline = 'middle';
      for (const t of ya.ticks) c.fillText(fmtTick(t, ya.prec), i === 0 ? g.x - 8 : g.x + g.w + 8, Y(t, i));
    });
    c.fillStyle = '#333'; c.font = 'bold 14px sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'top';
    c.fillText(kind === 'od' ? 'Time (hours)' : 'Interval Number', g.x + g.w / 2, g.y + g.h + 35);
    const names = kind === 'od' ? ['OD940', 'NIR'] : ['Interval (hours)'];
    names.forEach((nm, i) => {
      c.save();
      c.translate(i === 0 ? g.x - 50 : g.x + g.w + 50, g.y + g.h / 2);
      c.rotate(-Math.PI / 2);
      c.textAlign = 'center'; c.textBaseline = i === 0 ? 'bottom' : 'top';
      c.fillText(nm, 0, 0);
      c.restore();
    });
    // legend (OD chart only): data order NIR, OD940
    G.legend = [];
    if (kind === 'od') {
      c.font = '12px sans-serif';
      const items = [{ name: 'NIR', line: '#0066FF', dot: '#0066FF' }, { name: 'OD940', line: '#000000', dot: '#00AA00' }];
      const widths = items.map(it => 25 + 5 + c.measureText(it.name).width);
      const total = widths.reduce((a, b) => a + b, 0) + 10 * (items.length - 1);
      let lx = (w - total) / 2;
      const ly = 10 + 7;
      items.forEach((it, i) => {
        const off = hidden.has(it.name);
        c.strokeStyle = off ? '#ccc' : it.line; c.lineWidth = 2;
        c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx + 25, ly); c.stroke();
        c.beginPath(); c.arc(lx + 12.5, ly, 4.5, 0, Math.PI * 2); c.fillStyle = off ? '#ccc' : it.dot; c.fill();
        c.fillStyle = off ? '#ccc' : '#333'; c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText(it.name, lx + 30, ly);
        G.legend.push({ name: it.name, x: lx, y: 10, w: widths[i], h: 14 });
        lx += widths[i] + 10;
      });
    }
    drawSlider(c);
    drawOverlay();
  }

  function smoothPath(c, pts, k) { // ECharts-style smooth bezier through the points
    c.moveTo(pts[0][0], pts[0][1]);
    const cps = pts.map((p, i) => {
      const prev = pts[i - 1] || p, next = pts[i + 1] || p;
      const vx = next[0] - prev[0], vy = next[1] - prev[1];
      const d0 = Math.hypot(p[0] - prev[0], p[1] - prev[1]), d1 = Math.hypot(next[0] - p[0], next[1] - p[1]);
      const sum = d0 + d1 || 1;
      return [[p[0] - vx * k * d0 / sum, p[1] - vy * k * d0 / sum], [p[0] + vx * k * d1 / sum, p[1] + vy * k * d1 / sum]];
    });
    for (let i = 1; i < pts.length; i++) c.bezierCurveTo(cps[i - 1][1][0], cps[i - 1][1][1], cps[i][0][0], cps[i][0][1], pts[i][0], pts[i][1]);
  }

  function drawSlider(c) {
    const sl = G.slider;
    const data = kind === 'od' ? shown.series.od : shown.data.map(d => d.value);
    c.fillStyle = 'rgba(0,0,0,0)';
    c.strokeStyle = '#d2dbee'; c.lineWidth = 1;
    c.strokeRect(sl.x + 0.5, sl.y + 0.5, sl.w - 1, sl.h - 1);
    // data shadow over the full (unzoomed) x range
    const full = G.x.full;
    if (data.length > 1 && full.max > full.min) {
      let lo = Infinity, hi = -Infinity;
      for (const d of data) { if (d[1] < lo) lo = d[1]; if (d[1] > hi) hi = d[1]; }
      if (!(hi > lo)) { hi = lo + 1; }
      const sx = v => sl.x + (v - full.min) / (full.max - full.min) * sl.w;
      const sy = v => sl.y + sl.h - 2 - (v - lo) / (hi - lo) * (sl.h - 4);
      c.save(); c.beginPath(); c.rect(sl.x, sl.y, sl.w, sl.h); c.clip();
      c.beginPath(); c.moveTo(sx(data[0][0]), sl.y + sl.h);
      const stepN = Math.max(1, Math.floor(data.length / 600));
      for (let i = 0; i < data.length; i += stepN) c.lineTo(sx(data[i][0]), sy(data[i][1]));
      c.lineTo(sx(data[data.length - 1][0]), sy(data[data.length - 1][1]));
      c.lineTo(sx(data[data.length - 1][0]), sl.y + sl.h); c.closePath();
      c.fillStyle = 'rgba(210,219,238,0.55)'; c.fill();
      c.strokeStyle = '#c5cfe9'; c.lineWidth = 0.8;
      c.beginPath();
      for (let i = 0; i < data.length; i += stepN) { const px = sx(data[i][0]), py = sy(data[i][1]); if (i === 0) c.moveTo(px, py); else c.lineTo(px, py); }
      c.stroke(); c.restore();
    }
    const x0 = sl.x + sl.w * zoom[0] / 100, x1 = sl.x + sl.w * zoom[1] / 100;
    c.fillStyle = 'rgba(135,175,255,0.2)'; c.fillRect(x0, sl.y, x1 - x0, sl.h);
    const hot = drag && drag.type === 'move' || (mouse && mouse.zone === 'move');
    c.fillStyle = hot ? '#8fb0f7' : '#d2dbee'; c.fillRect(x0, sl.y - 7, x1 - x0, 7);
    for (const hx of [x0, x1]) {
      c.beginPath();
      roundRect(c, hx - 4, sl.y + 2, 8, sl.h - 4, 3);
      c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#acb8d1'; c.lineWidth = 1; c.stroke();
    }
    G.sliderX = [x0, x1];
  }
  function roundRect(c, x, y, w, h, r) { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

  function drawOverlay() {
    const { w, h, dpr } = { w: box.clientWidth, h: box.clientHeight, dpr: Math.min(3, window.devicePixelRatio || 1) };
    const c = over.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    tip.style.display = 'none';
    if (!G || !mouse || drag) return;
    const { g, x, ys, X, Y } = G;
    const inGrid = mouse.x >= g.x && mouse.x <= g.x + g.w && mouse.y >= g.y && mouse.y <= g.y + g.h;
    if (!inGrid) return;
    if (kind === 'od') {
      const od = shown.series.od;
      if (!od.length) return;
      const xv = x.min + (mouse.x - g.x) / g.w * (x.max - x.min);
      let lo = 0, hi = od.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (od[mid][0] < xv) lo = mid; else hi = mid; }
      const idx = Math.abs(od[lo][0] - xv) <= Math.abs(od[hi][0] - xv) ? lo : hi;
      const sx = od[idx][0];
      const px = X(sx);
      c.strokeStyle = '#999'; c.lineWidth = 1; c.setLineDash([4, 4]);
      c.beginPath(); c.moveTo(Math.round(px) + 0.5, g.y); c.lineTo(Math.round(px) + 0.5, g.y + g.h);
      c.moveTo(g.x, Math.round(mouse.y) + 0.5); c.lineTo(g.x + g.w, Math.round(mouse.y) + 0.5); c.stroke(); c.setLineDash([]);
      const lab = (text, cx, cy, align) => {
        c.font = '12px sans-serif';
        const tw = c.measureText(text).width + 14, th = 22;
        let bx = align === 'center' ? cx - tw / 2 : align === 'right' ? cx - tw : cx;
        bx = Math.max(0, Math.min(w - tw, bx));
        c.fillStyle = POINTER_BG; c.beginPath(); roundRect(c, bx, cy - th / 2, tw, th, 3); c.fill();
        c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, bx + tw / 2, cy);
      };
      const header = fmtTick(sx, Math.min(8, x.prec + 2));
      lab(header, px, g.y + g.h + 15, 'center');
      ys.forEach((ya, i) => {
        const yv = ya.min + (g.y + g.h - mouse.y) / g.h * (ya.max - ya.min);
        lab(fmtTick(yv, Math.min(8, ya.prec + 2)), i === 0 ? g.x - 3 : g.x + g.w + 3, mouse.y, i === 0 ? 'right' : 'left');
      });
      // tooltip rows: the series whose nearest point is at this x (ECharts axis trigger)
      tip.textContent = '';
      const head = document.createElement('div'); head.className = 't-head'; head.textContent = header; tip.appendChild(head);
      for (const s of G.list) {
        if (!s.name || s.silent) continue;
        const d = s.data[idx];
        if (!d || d[0] !== sx) continue;
        const row = document.createElement('div'); row.className = 't-row';
        const dot = document.createElement('span'); dot.className = 't-dot'; dot.style.background = s.dot;
        const nm = document.createElement('span'); nm.className = 't-name'; nm.textContent = s.name;
        const val = document.createElement('span'); val.className = 't-val'; val.textContent = typeof d[1] === 'number' ? addCommas(d[1]) : String(d[1]);
        row.append(dot, nm, val); tip.appendChild(row);
      }
      placeTip(px, mouse.y, w, h);
    } else {
      const s = G.list[0];
      if (!s || !s.items || !s.items.length) return;
      let best = null, bd = 1e9;
      s.items.forEach((it, i) => { const d = s.data[i]; const dx = X(d[0]) - mouse.x, dy = Y(d[1]) - mouse.y; const dd = Math.hypot(dx, dy); if (dd < bd) { bd = dd; best = { it, d }; } });
      if (!best || bd > (s.symbol / 2 + 4)) { over.style.cursor = 'default'; return; }
      over.style.cursor = 'pointer';
      const { it, d } = best;
      c.beginPath(); c.arc(X(d[0]), Y(d[1]), s.symbol / 2 + 2, 0, Math.PI * 2);
      c.fillStyle = shown.styled ? (it.color || '#000') : '#fff'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
      // the series' JavaScript formatter (PY L2964-2985)
      tip.textContent = '';
      const media = it.media || 'NEUTRAL', mc = media === 'POSITIVE' ? '#2196F3' : media === 'NEGATIVE' ? '#f44336' : '#000000';
      const add = (tag, text, style) => { const e = document.createElement(tag); e.textContent = text; if (style) e.style.cssText = style; tip.appendChild(e); return e; };
      if (it.value) {
        add('b', 'Interval #' + it.value[0]); tip.appendChild(document.createElement('br'));
        add('span', 'Duration: '); add('b', Number(it.value[1]).toFixed(2) + ' hours'); tip.appendChild(document.createElement('br'));
        add('span', 'Media: ' + media, `color: ${mc}; font-weight: bold;`); tip.appendChild(document.createElement('br'));
        if ((it.peakTimeHours || 0) > 0) { add('span', 'Peak at: '); add('b', Number(it.peakTimeHours).toFixed(2) + 'h'); tip.appendChild(document.createElement('br')); }
        if (it.timestamp) add('span', it.timestamp, 'color: #666; font-size: 11px;');
      }
      placeTip(X(d[0]), Y(d[1]), w, h);
    }
  }
  function placeTip(px, py, w, h) {
    tip.style.display = 'block';
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = px + 20, top = py + 20;
    if (left + tw > w - 4) left = px - tw - 20;
    if (top + th > h - 4) top = py - th - 20;
    tip.style.left = Math.max(2, left) + 'px'; tip.style.top = Math.max(2, top) + 'px';
  }

  // ---------------------------------------------------------------- interaction: legend, inside zoom, slider
  const pos = ev => ({ x: ev.offsetX, y: ev.offsetY });
  function zoneAt(p) {
    if (!G) return null;
    const sl = G.slider, [x0, x1] = G.sliderX || [sl.x, sl.x + sl.w];
    if (p.y >= sl.y - 8 && p.y <= sl.y + sl.h + 2 && p.x >= sl.x - 6 && p.x <= sl.x + sl.w + 6) {
      if (Math.abs(p.x - x0) <= 6) return 'h0';
      if (Math.abs(p.x - x1) <= 6) return 'h1';
      if (p.x > x0 && p.x < x1) return 'move';
      return 'slider';
    }
    for (const L of G.legend || []) if (p.x >= L.x && p.x <= L.x + L.w && p.y >= L.y - 2 && p.y <= L.y + L.h + 2) return 'legend:' + L.name;
    const g = G.g;
    if (p.x >= g.x && p.x <= g.x + g.w && p.y >= g.y && p.y <= g.y + g.h) return 'grid';
    return null;
  }
  function setZoom(a, b) {
    let s = Math.max(0, Math.min(100, a)), e = Math.max(0, Math.min(100, b));
    if (e < s) [s, e] = [e, s];
    if (e - s < 0.05) e = Math.min(100, s + 0.05);
    zoom[0] = s; zoom[1] = e;
    draw();
  }
  over.addEventListener('pointermove', ev => {
    const p = pos(ev);
    if (drag) {
      const sl = G.slider, g = G.g;
      if (drag.type === 'pan') {
        const dp = -(p.x - drag.x) / g.w * (drag.z[1] - drag.z[0]);
        let s = drag.z[0] + dp, e = drag.z[1] + dp;
        if (s < 0) { e -= s; s = 0; } if (e > 100) { s -= e - 100; e = 100; }
        setZoom(s, e);
      } else {
        const dp = (p.x - drag.x) / sl.w * 100;
        if (drag.type === 'h0') setZoom(drag.z[0] + dp, drag.z[1]);
        else if (drag.type === 'h1') setZoom(drag.z[0], drag.z[1] + dp);
        else { let s = drag.z[0] + dp, e = drag.z[1] + dp; if (s < 0) { e -= s; s = 0; } if (e > 100) { s -= e - 100; e = 100; } setZoom(s, e); }
      }
      return;
    }
    const z = zoneAt(p);
    mouse = { x: p.x, y: p.y, zone: z };
    over.style.cursor = z === 'h0' || z === 'h1' ? 'ew-resize' : z === 'move' ? 'move' : (z && z.startsWith('legend:')) ? 'pointer' : 'default';
    if (z === 'move' || mouse.prevZone === 'move') { const c = base.getContext('2d'); void c; draw(); }
    else drawOverlay();
    mouse.prevZone = z;
  });
  over.addEventListener('pointerleave', () => { mouse = null; drawOverlay(); });
  over.addEventListener('pointerdown', ev => {
    const p = pos(ev), z = zoneAt(p);
    if (!z) return;
    if (z.startsWith('legend:')) { const nm = z.slice(7); if (hidden.has(nm)) hidden.delete(nm); else hidden.add(nm); draw(); return; }
    if (z === 'grid') drag = { type: 'pan', x: p.x, z: zoom.slice() };
    else if (z === 'h0' || z === 'h1' || z === 'move') drag = { type: z, x: p.x, z: zoom.slice() };
    if (drag) { try { over.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ } drawOverlay(); }
  });
  const endDrag = ev => { if (drag) { drag = null; try { over.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ } draw(); } };
  over.addEventListener('pointerup', endDrag);
  over.addEventListener('pointercancel', endDrag);
  over.addEventListener('wheel', ev => {
    const p = pos(ev);
    if (zoneAt(p) !== 'grid') return;
    ev.preventDefault();
    const g = G.g, f = (p.x - g.x) / g.w;
    const span = zoom[1] - zoom[0], center = zoom[0] + span * f;
    const ns = Math.min(100, Math.max(0.05, span * (ev.deltaY > 0 ? 1.1 : 1 / 1.1)));
    setZoom(center - ns * f, center + ns * (1 - f));
  }, { passive: false });

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => draw()) : null;
  ro?.observe(box);
  requestAnimationFrame(() => draw());

  return {
    opt, update, draw,
    get zoom() { return zoom.slice(); },
    destroy() { dead = true; ro?.disconnect(); },
  };
}

export default createInterface;

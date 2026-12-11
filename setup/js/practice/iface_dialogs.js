// OpenEvo V1.1 interface: dialogs and tools (practice mock).
//
// Faithful mocks of what the V1.1 interface does when the learner clicks
//   "Configure OpenEvo"  -> show_config_dialog()       (PY L4151-4620)
//   "Manual Pump"        -> show_pump_control()        (PY L3861-3900)
//   "Sync Clocks"        -> sync_rtc_time()            (PY L3902-3935)
//   "Cycle Program"      -> CycleEditor + show_cycle_editor() (PY L3939-4149)
//   "📊 Load CSV"        -> show_file_picker()         (PY L7117-7330) + show_experiment_selection_dialog() (PY L5682-5960)
//
// PY = 2026-06-17_OpenEvo_Interface_V1.1.py, FW = 2026-06-04_OpenEvo_Firmware_V1.ino (V1.1 release).
// Every string the interface shows or prints is copied from PY. Behaviour follows the code, quirks included.
// The Python value types matter for the text of commands and prints (30.0 vs 30), so values read from the
// number fields carry their Python type (see readNum()).
//
// ctx is built by iface.js (contract: practice_design.md §3.6). Optional ctx extras this module uses when present:
//   ctx.readData()                 -> string[]  consume pending serial lines like arduino.read_data() (else lines are only watched)
//   ctx.getLedCal()/setLedCal(v)   the global led_calibration {1:{intensity,wavelength},...6} (else ctx.store 'led_calibration')
//   ctx.setTotalSteps(n)           the global total_program_steps (status bar "Step c/N")
//   ctx.setConfigUpdating(bool)    the global config_updating flag (pauses plotting / keep-alive)
//   ctx.listCsvFiles()             -> [{name, content, where}] files the Load CSV chooser can pick (else store 'files' + SD files)
//   ctx.state.arduinoNone          true after a failed Connect set arduino = None (PY L3345)
//   ctx.timeScale                  multiplies every wait (tests only; default 1 = the source's real waits)

const DEFAULT_CONFIG_KEYS = [ // key order of config_data (PY L192-233); json.dump keeps it
  'temperature', 'stirring_speed', 'led_brightness', 'threshold',
  'ir_low', 'od_low', 'ir_mid1', 'od_mid1', 'ir_mid2', 'od_mid2', 'ir_high', 'od_high',
  'ir_mid', 'od_mid', 'ir_zero', 'od_zero', 'ir_target', 'od_target',
  'pump_speeds', 'max_dispensations', 'slope', 'intercept',
];
// Keys that hold a Python float in every code path (defaults, $STATE load L5401-5478, dialog save L4317-4346).
const FLOAT_KEYS = new Set(['temperature', 'threshold', 'od_low', 'od_mid1', 'od_mid2', 'od_high', 'od_mid',
  'od_zero', 'od_target', 'slope', 'intercept', 'inverseA', 'inverseB', 'r_squared']);
const DEFAULT_CONFIG = { // PY L192-233
  temperature: 30.0, stirring_speed: 90, led_brightness: 500, threshold: 5.0,
  ir_low: 13825, od_low: 0.0, ir_mid1: 5496, od_mid1: 1.0, ir_mid2: 3000, od_mid2: 2.5, ir_high: 1224, od_high: 5.0,
  ir_mid: 5496, od_mid: 1.0, ir_zero: 6800, od_zero: 1.0, ir_target: 1300, od_target: 5.0,
  pump_speeds: [1161, 1162, 1162, 1161], max_dispensations: 400, slope: -0.00072727, intercept: 5.945455,
};
const DEFAULT_PROGRAM = { // working_program at module start (PY L1066-1079)
  steps: [
    { media_type: 'NEUTRAL', led_brightness: 0 }, { media_type: 'NEUTRAL', led_brightness: 0 },
    { media_type: 'NEGATIVE', led_brightness: 0 }, { media_type: 'NEGATIVE', led_brightness: 0 },
    { media_type: 'NEUTRAL', led_brightness: 0 }, { media_type: 'NEUTRAL', led_brightness: 0 },
    { media_type: 'POSITIVE', led_brightness: 50 }, { media_type: 'POSITIVE', led_brightness: 50 },
    { media_type: 'POSITIVE', led_brightness: 50 },
  ],
  cycles_per_led_change: 1,
};
const VALID_MEDIA = ['NEUTRAL', 'POSITIVE', 'NEGATIVE'];
const cyclesTypeMemo = new WeakMap(); // ctx -> last Dilutions-per-Step value read from the field, with its Python type
// The interface's working folder: the run scripts cd to the release folder (Windows_Run_OpenEvo.bat: cd /d "%~dp0").
// SIMULATED: where the learner extracted the zip; the README's own examples use the Downloads folder.
const DEFAULT_IFACE_DIR = 'C:\\Users\\User\\Downloads\\OpenEvo_2026-06-17_Release_V1.1';

// ───────────────────────────── Python formatting helpers ─────────────────────────────

class PyError extends Error {} // an exception the Python code would raise; .message = str(e)

// repr()/str() of a Python float (shortest round-trip digits, Python's exponent rules).
function pyFloatRepr(x) {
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

function pyIntStr(n) { // str() of a Python int held in a JS number
  const t = Math.trunc(n);
  return Math.abs(t) < 1e21 ? String(t === 0 ? 0 : t) : BigInt(t).toString();
}

// format(x, '.{d}f'): exact binary value, round half to even, sign kept on -0.
function pyFixed(x, d) {
  if (x === null || x === undefined) throw new PyError('unsupported format string passed to NoneType.__format__');
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x > 0 ? 'inf' : '-inf';
  const neg = x < 0 || Object.is(x, -0);
  const ax = Math.abs(x);
  let full = ax >= 1e21 ? BigInt(ax).toString() + '.' + '0'.repeat(100) : ax.toFixed(100);
  let [ip, fp] = full.split('.');
  const keep = fp.slice(0, d), rest = fp.slice(d);
  let up = false;
  if (rest.length) {
    const first = rest.charCodeAt(0) - 48;
    const tail = /[1-9]/.test(rest.slice(1));
    if (first > 5 || (first === 5 && tail)) up = true;
    else if (first === 5) {
      const last = (d > 0 ? keep : ip).slice(-1).charCodeAt(0) - 48;
      up = last % 2 === 1;
    }
  }
  let digits = ip + keep;
  if (up) {
    const arr = digits.split('');
    let i = arr.length - 1;
    while (i >= 0) { if (arr[i] === '9') { arr[i] = '0'; i--; } else { arr[i] = String.fromCharCode(arr[i].charCodeAt(0) + 1); break; } }
    if (i < 0) arr.unshift('1');
    digits = arr.join('');
  }
  ip = digits.slice(0, digits.length - d).replace(/^0+(?=\d)/, '') || '0';
  fp = digits.slice(digits.length - d);
  return (neg ? '-' : '') + ip + (d > 0 ? '.' + fp : '');
}

function pyThousands(n) { return pyIntStr(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); } // f'{n:,}'

function pyStrRepr(s) {
  s = String(s);
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = '';
  for (const ch of s) {
    if (ch === '\\') out += '\\\\';
    else if (ch === q) out += '\\' + q;
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (ch < ' ' || ch === '\x7f') out += '\\x' + ch.charCodeAt(0).toString(16).padStart(2, '0');
    else out += ch;
  }
  return q + out + q;
}
function pyListRepr(arr) { return '[' + arr.map(pyStrRepr).join(', ') + ']'; }

// A value read from a ui.number: null (Python None) or { v: number, f: isPythonFloat }.
function pyNumStr(p) { return p === null ? 'None' : (p.f ? pyFloatRepr(p.v) : pyIntStr(p.v)); }
function pyTypeStr(p) { return p === null ? "<class 'NoneType'>" : (p.f ? "<class 'float'>" : "<class 'int'>"); }
function pyInt(p) { // int(x)
  if (p === null) throw new PyError("int() argument must be a string, a bytes-like object or a real number, not 'NoneType'");
  if (Number.isNaN(p.v)) throw new PyError('cannot convert float NaN to integer');
  if (!Number.isFinite(p.v)) throw new PyError('cannot convert float infinity to integer');
  const t = Math.trunc(p.v); return t === 0 ? 0 : t;
}
function pyFloat(p) { // float(x)
  if (p === null) throw new PyError("float() argument must be a string or a real number, not 'NoneType'");
  return p.v;
}
function rawNum(p) { return p === null ? null : p.v; }
function cfgStr(cfg, key) { // f'{config_data[key]}'
  const v = cfg[key];
  if (v === null || v === undefined) return 'None';
  return FLOAT_KEYS.has(key) ? pyFloatRepr(v) : pyIntStr(v);
}
// float(str) as Python parses it (strips whitespace, accepts _ separators, inf/nan); throws ValueError text.
function pyFloatFromStr(s) {
  const t = String(s).trim();
  if (/^[+-]?(inf|infinity)$/i.test(t)) return t[0] === '-' ? -Infinity : Infinity;
  if (/^[+-]?nan$/i.test(t)) return NaN;
  if (/^[+-]?(?:(?:\d(?:_?\d)*)?\.\d(?:_?\d)*|\d(?:_?\d)*\.?)(?:[eE][+-]?\d(?:_?\d)*)?$/.test(t)) return Number(t.replace(/_/g, ''));
  throw new PyError('could not convert string to float: ' + pyStrRepr(s));
}
function pyIntFromStr(s) {
  const t = String(s).trim();
  if (/^[+-]?\d(?:_?\d)*$/.test(t)) return Number(t.replace(/_/g, ''));
  throw new PyError('invalid literal for int() with base 10: ' + pyStrRepr(s));
}
// sum() of floats. CPython 3.12+ uses Neumaier compensated summation (Python/bltinmodule.c builtin_sum_impl).
function pySum(arr) {
  if (!arr.length) return 0;
  let s = 0 + arr[0], c = 0;
  for (let i = 1; i < arr.length; i++) {
    const x = arr[i], t = s + x;
    if (Math.abs(s) >= Math.abs(x)) c += (s - t) + x; else c += (x - t) + s;
    s = t;
  }
  if (c && Number.isFinite(c)) s += c;
  return s;
}
function ledCalRepr(led) { // print(led_calibration): {1: {'intensity': 0.0, 'wavelength': ''}, 2: ...}
  return '{' + [1, 2, 3, 4, 5, 6].map((n) => `${n}: {'intensity': ${pyFloatRepr(Number(led[n].intensity))}, 'wavelength': ${pyStrRepr(led[n].wavelength)}}`).join(', ') + '}';
}
// json.dump(config_data.copy(), f, indent=2) (PY L4385-4386, L5308)
function pyJsonDump(cfg) {
  const keys = [...DEFAULT_CONFIG_KEYS.filter((k) => k in cfg), ...Object.keys(cfg).filter((k) => !DEFAULT_CONFIG_KEYS.includes(k))];
  const val = (k, v, ind) => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (Array.isArray(v)) return '[\n' + v.map((x) => ind + '    ' + val(null, x, ind + '  ')).join(',\n') + '\n' + ind + '  ]';
    if (typeof v === 'number') {
      if (Number.isNaN(v)) return 'NaN';
      if (!Number.isFinite(v)) return v > 0 ? 'Infinity' : '-Infinity';
      return k && FLOAT_KEYS.has(k) ? pyFloatRepr(v) : pyIntStr(v);
    }
    return JSON.stringify(String(v));
  };
  return '{\n' + keys.map((k) => `  ${JSON.stringify(k)}: ${val(k, cfg[k], '')}`).join(',\n') + '\n}';
}
function two(n) { return String(n).padStart(2, '0'); }
function fmtDate(d, utc) { // strftime('%Y-%m-%d %H:%M:%S')
  const g = (m) => (utc ? d['getUTC' + m]() : d['get' + m]());
  return `${g('FullYear')}-${two(g('Month') + 1)}-${two(g('Date'))} ${two(g('Hours'))}:${two(g('Minutes'))}:${two(g('Seconds'))}`;
}
function stamp(d) { return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`; }

// ───────────────────────────── calibration maths (PY L353-480) ─────────────────────────────

function calculateInverseCalibration(cfg, log) {
  const get = (k, alt, dflt) => (k in cfg ? cfg[k] : (alt && alt in cfg ? cfg[alt] : dflt));
  try {
    const points = [];
    const gt0 = (v) => { if (v === null || v === undefined) throw new PyError("'>' not supported between instances of 'NoneType' and 'int'"); return v > 0; };
    const irLow = get('ir_low', 'ir_zero', 6800), odLow = get('od_low', 'od_zero', 0.0);
    if (gt0(irLow)) points.push([irLow, odLow]);
    const irM1 = get('ir_mid1', 'ir_mid', 5496), odM1 = get('od_mid1', 'od_mid', 1.0);
    if (gt0(irM1)) points.push([irM1, odM1]);
    const irM2 = get('ir_mid2', null, 0), odM2 = get('od_mid2', null, 2.5);
    if (gt0(irM2)) points.push([irM2, odM2]);
    const irHi = get('ir_high', 'ir_target', 1300), odHi = get('od_high', 'od_target', 5.0);
    if (gt0(irHi)) points.push([irHi, odHi]);
    const n = points.length;
    const odS = (od) => (od === null || od === undefined ? 'None' : pyFloatRepr(od));
    log(`📊 Inverse least-squares calibration with ${n} points:`);
    points.forEach(([ir, od], i) => log(`   Point ${i + 1}: IR=${pyIntStr(ir)}, OD=${odS(od)}`));
    if (n < 2) {
      log('⚠️ Need at least 2 calibration points for inverse fit');
      cfg.useInverse = false;
      return;
    }
    const s2 = pySum(points.map(([ir]) => 1 / (ir * ir)));
    const s1 = pySum(points.map(([ir]) => 1 / ir));
    const sxy = pySum(points.map(([ir, od]) => {
      if (od === null || od === undefined) throw new PyError("unsupported operand type(s) for *: 'NoneType' and 'float'");
      return od * (1 / ir);
    }));
    const sy = pySum(points.map(([, od]) => od));
    const det = s2 * n - s1 * s1;
    if (Math.abs(det) < 1e-10) {
      log('⚠️ Matrix is singular, cannot solve inverse calibration');
      cfg.useInverse = false;
      return;
    }
    const a = (sxy * n - s1 * sy) / det;
    const b = (s2 * sy - s1 * sxy) / det;
    cfg.inverseA = a; cfg.inverseB = b; cfg.useInverse = true;
    const mean = sy / n;
    const ssTot = pySum(points.map(([, od]) => (od - mean) * (od - mean)));
    const ssRes = pySum(points.map(([ir, od]) => { const r = od - (a / ir + b); return r * r; }));
    const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;
    cfg.r_squared = r2;
    const dIr = points[n - 1][0] - points[0][0];
    // SIMULATED (Python runtime text): float / int 0 raises ZeroDivisionError('float division by zero').
    if (dIr === 0) throw new PyError('float division by zero');
    cfg.slope = (points[n - 1][1] - points[0][1]) / dIr;
    cfg.intercept = points[0][1] - cfg.slope * points[0][0];
    log(`✅ Inverse Fit (${n} points): OD = ${pyFixed(a, 2)}/IR + ${pyFixed(b, 4)}`);
    log(`   R² = ${pyFixed(r2, 6)} (1.0 = perfect fit, >0.95 = good)`);
    log(`   useInverse = ${cfg.useInverse ? 'True' : 'False'}`);
    [points[0], points[n - 1]].forEach(([ir, odExp], i) => {
      log(`   Verification Point ${i + 1}: IR=${pyIntStr(ir)} → OD=${pyFixed(a / ir + b, 3)} (expected ${pyFixed(odExp, 3)})`);
    });
  } catch (e) {
    if (!(e instanceof PyError)) throw e;
    log(`⚠️ Could not calculate inverse calibration: ${e.message}`);
    cfg.useInverse = false;
  }
}
function currentEquation(cfg) { // get_current_equation (PY L4187-4195)
  if (cfg.useInverse) return `Current (Inverse): OD = ${pyFixed(cfg.inverseA ?? 0, 2)}/IR + ${pyFixed(cfg.inverseB ?? 0, 4)}`;
  return `Current (Linear): OD = ${pyFixed(cfg.slope ?? 0, 6)}×IR + ${pyFixed(cfg.intercept ?? 0, 4)}`;
}
function rSquaredText(cfg) { // get_r_squared_text (PY L4200-4217)
  const r = cfg.r_squared;
  if (r === null || r === undefined) return ['R² = Not calculated yet', 'grey'];
  let color, quality;
  if (r >= 0.99) { color = 'green'; quality = 'Excellent'; }
  else if (r >= 0.95) { color = 'blue'; quality = 'Good'; }
  else if (r >= 0.90) { color = 'orange'; quality = 'Fair'; }
  else { color = 'red'; quality = 'Poor'; }
  return [`R² = ${pyFixed(r, 6)} (${quality} fit)`, color];
}

// ───────────────────────────── ctx adapters ─────────────────────────────

function st(ctx) { return typeof ctx.state === 'function' ? ctx.state() : (ctx.state || {}); }
function isConnected(ctx) { // arduino.connected
  const s = st(ctx);
  if (s && typeof s.connected === 'boolean') return s.connected;
  return !!(ctx.link && ctx.link.isOpen);
}
function arduinoNone(ctx) { return !!st(ctx).arduinoNone; } // arduino is None after a failed Connect (PY L3345)
function connectedSafe(ctx) { return !arduinoNone(ctx) && isConnected(ctx); } // `arduino and arduino.connected`
function connectedStrict(ctx) { // `arduino.connected` (raises when arduino is None)
  if (arduinoNone(ctx)) throw new PyError("'NoneType' object has no attribute 'connected'");
  return isConnected(ctx);
}
function send(ctx, cmd) {
  try { return Promise.resolve(ctx.send ? ctx.send(cmd) : undefined).catch((e) => console.warn('[iface_dialogs] send', e)); }
  catch (e) { console.warn('[iface_dialogs] send', e); return Promise.resolve(); }
}
function readData(ctx) { if (typeof ctx.readData === 'function') { try { return ctx.readData() || []; } catch (e) { return []; } } return null; }
function toast(ctx, text, type, extra) { if (ctx.toast) ctx.toast(text, Object.assign({ type }, extra || {})); }
function log(ctx, text) { if (!ctx.log) return; for (const line of String(text).split('\n')) ctx.log(line); }
function emit(ctx, type, data) { if (ctx.bus && ctx.bus.emit) ctx.bus.emit(type, data); }
function sleep(ctx, seconds) {
  const k = typeof ctx.timeScale === 'number' && ctx.timeScale >= 0 ? ctx.timeScale : 1;
  return new Promise((res) => setTimeout(res, seconds * 1000 * k));
}
function watchLines(ctx, cb) { // passive listener (does not take lines away from iface.js)
  if (!ctx.onLine) return () => {};
  try { return ctx.onLine(cb) || (() => {}); } catch (e) { return () => {}; }
}
function getConfig(ctx) {
  const c = (ctx.getConfig && ctx.getConfig()) || DEFAULT_CONFIG;
  const copy = {};
  for (const k of Object.keys(c)) copy[k] = Array.isArray(c[k]) ? c[k].slice() : c[k];
  if (!Array.isArray(copy.pump_speeds)) copy.pump_speeds = DEFAULT_CONFIG.pump_speeds.slice();
  return copy;
}
function setConfig(ctx, cfg) {
  const copy = {};
  for (const k of Object.keys(cfg)) copy[k] = Array.isArray(cfg[k]) ? cfg[k].slice() : cfg[k];
  if (ctx.setConfig) ctx.setConfig(copy);
}
function getLedCal(ctx) {
  let v = null;
  if (typeof ctx.getLedCal === 'function') v = ctx.getLedCal();
  else if (ctx.store && ctx.store.get) v = ctx.store.get('led_calibration', null);
  const out = {};
  for (let n = 1; n <= 6; n++) { // defaults PY L996-1003
    const e = v && (v[n] || v[String(n)]);
    out[n] = { intensity: e && typeof e.intensity === 'number' ? e.intensity : 0.0, wavelength: e && e.wavelength != null ? String(e.wavelength) : '' };
  }
  return out;
}
function setLedCal(ctx, led) {
  const copy = {};
  for (let n = 1; n <= 6; n++) copy[n] = { intensity: led[n].intensity, wavelength: led[n].wavelength };
  if (typeof ctx.setLedCal === 'function') ctx.setLedCal(copy);
  else if (ctx.store && ctx.store.set) ctx.store.set('led_calibration', copy);
}
function getProgram(ctx) { // the global working_program
  const p = ctx.getProgram ? ctx.getProgram() : null;
  if (Array.isArray(p)) {
    const s = st(ctx);
    const c = (s.program && !Array.isArray(s.program) && s.program.cycles_per_led_change != null) ? s.program.cycles_per_led_change
      : (ctx.store && ctx.store.get ? ctx.store.get('cycles_per_led_change', 1) : 1);
    return { arrayMode: true, steps: p.map((x) => Object.assign({}, x)), cycles_per_led_change: c };
  }
  if (p && Array.isArray(p.steps)) return { arrayMode: false, steps: p.steps.map((x) => Object.assign({}, x)), cycles_per_led_change: p.cycles_per_led_change ?? 1 };
  return { arrayMode: false, steps: DEFAULT_PROGRAM.steps.map((x) => Object.assign({}, x)), cycles_per_led_change: 1 };
}
function setProgram(ctx, wp, arrayMode) {
  const steps = wp.steps.map((x) => Object.assign({}, x));
  if (!ctx.setProgram) return;
  if (arrayMode) {
    ctx.setProgram(steps);
    if (ctx.store && ctx.store.set) ctx.store.set('cycles_per_led_change', wp.cycles_per_led_change);
  } else ctx.setProgram({ steps, cycles_per_led_change: wp.cycles_per_led_change });
}
function setTotalSteps(ctx, n) { if (typeof ctx.setTotalSteps === 'function') ctx.setTotalSteps(n); }
function setConfigUpdating(ctx, v) { if (typeof ctx.setConfigUpdating === 'function') ctx.setConfigUpdating(v); }
function storeFiles(ctx) { return (ctx.store && ctx.store.get && ctx.store.get('files', null)) || {}; }
function writeFile(ctx, name, text) { // a file the Python app writes into its working folder
  if (!ctx.store || !ctx.store.set) return;
  ctx.store.set(name, text);
  const files = Object.assign({}, storeFiles(ctx));
  files[name] = text;
  ctx.store.set('files', files);
}
function nowMs(ctx) { return ctx.clock && ctx.clock.now ? ctx.clock.now() : Date.now(); }

// ───────────────────────────── DOM helpers ─────────────────────────────

let cssDone = false;
function ensureCss() {
  if (cssDone || typeof document === 'undefined') return;
  cssDone = true;
  const href = new URL('./iface_dialogs.css', import.meta.url).href;
  if ([...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === href)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = href; link.dataset.pmIfDialogs = '1';
  document.head.appendChild(link);
}
// Load the stylesheet as soon as iface.js imports this module, so the first dialog never opens unstyled.
try { ensureCss(); } catch (e) { /* no DOM (node tests) */ }
function css(el, s) { if (el && el.style && s) el.style.cssText += ';' + s; return el; }
function cls(el, c) { if (el && el.classList && c) el.classList.add(...c.split(/\s+/).filter(Boolean)); return el; }
function elOf(x) { return x && x.el ? x.el : x; }
function h(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
function label(ui, parent, text, c, style) { return elOf(ui.label(parent, text, { cls: c, style })); }
function row(ui, parent, c, style) { const e = elOf(ui.row(parent, { cls: c })); cls(e, c); return css(e, style); }
function col(ui, parent, c, style) { const e = elOf(ui.col(parent, { cls: c })); cls(e, c); return css(e, style); }
function sep(ui, parent, c) {
  const r = ui.separator(parent);
  const e = elOf(r) || parent.lastElementChild;
  cls(e, c);
  return e;
}
function btn(ui, parent, text, opts) { return elOf(ui.button(parent, text, opts)); }
function input(field) {
  if (field && field.ctl && field.ctl.input) return field.ctl.input;
  const e = elOf(field); return e && e.querySelector ? e.querySelector('input,textarea') : null;
}
function hostOf(ctx) { return ctx.ui && typeof ctx.ui.getHost === 'function' ? ctx.ui.getHost() : null; }
// Page-level overlays (the CSV experiment overlay, the stand-in OS file picker, the "blocked" shield) go on the
// interface root, above the dialog and toast layers, like the real overlay's z-index 99999 (PY L5698).
function pageRoot(ctx) {
  const r = ctx.root || (hostOf(ctx) && hostOf(ctx).layer) || document.body;
  if (r.classList && r.classList.contains('pm-if')) return r;
  return (r.closest && r.closest('.pm-if')) || (r.querySelector && r.querySelector('.pm-if')) || r;
}

// .tooltip(text) on an element: a Quasar QTooltip (anchor "bottom middle", self "top middle", offset 14 px) that
// Quasar keeps inside the window and lets wrap. Drawn on the kit's layer and kept inside it, so a long tip
// near the dialog's left edge is not cut off.
function attachTip(ctx, target, text) {
  let tip = null, watch = null;
  const hide = () => { if (tip) { tip.remove(); tip = null; } if (watch) { clearInterval(watch); watch = null; } };
  target.addEventListener('mouseenter', () => {
    hide();
    const host = hostOf(ctx);
    const layer = (host && host.layer) || pageRoot(ctx);
    if (!layer || !text) return;
    const lr = layer.getBoundingClientRect();
    const tr = target.getBoundingClientRect();
    const scale = layer.offsetWidth ? lr.width / layer.offsetWidth : 1;
    const margin = 10;
    const layerW = layer.clientWidth || layer.offsetWidth;
    tip = h('div', 'q-tooltip pmd-tip', text);
    tip.style.maxWidth = Math.max(120, layerW - 2 * margin) + 'px';
    tip.style.left = '0px'; tip.style.top = '0px';
    layer.appendChild(tip);
    const w = tip.offsetWidth;
    const cx = (tr.left + tr.width / 2 - lr.left) / scale + layer.scrollLeft;
    const left = Math.min(Math.max(margin, cx - w / 2), Math.max(margin, layerW - w - margin));
    tip.style.left = left + 'px';
    tip.style.top = ((tr.bottom - lr.top) / scale + layer.scrollTop + 14) + 'px';
    watch = setInterval(() => { if (!target.isConnected) hide(); }, 250); // dialog closed under the pointer (Esc)
  });
  target.addEventListener('mouseleave', hide);
  return target;
}

// A ui.number whose reads carry the Python type. NiceGUI's ui.number turns an edited value into float(e.args);
// an untouched field returns the value it was built with.
// SIMULATED (library behaviour; specs list it as UNKNOWN): edited values become Python floats.
function numField(ui, parent, o) {
  const f = { dirty: false, initFloat: !!o.isFloat, onUser: null };
  const opts = { label: o.label, value: o.value === undefined ? null : o.value, dense: o.dense !== false };
  if (o.min !== undefined) opts.min = o.min;
  if (o.max !== undefined) opts.max = o.max;
  if (o.step !== undefined) opts.step = o.step;
  if (o.width) opts.width = o.width;
  if (o.cls) opts.cls = o.cls;
  // The kit clamps to min/max on blur, like NiceGUI's ui.number sanitize(). In NiceGUI that clamp is a server-side
  // set_value(), not a client 'update:model-value' event, so handlers attached with .on('update:model-value')
  // (update_step L4016-4017, update_global_cycles L4070) do not run for it: e.g. Dilutions typed as 150 shows 100
  // after blur but working_program keeps the typed 150.0. Only a value the user typed calls onUser.
  let clamping = false;
  opts.onChange = () => { f.dirty = true; if (f.onUser && !clamping) f.onUser(); };
  f.ctl = ui.number(parent, opts);
  f.el = elOf(f.ctl);
  const inpEl = input(f);
  if (f.el && f.el.addEventListener && inpEl) {
    f.el.addEventListener('blur', () => { clamping = true; }, true); // capture phase: runs before the kit's blur handler
    inpEl.addEventListener('blur', () => { clamping = false; });     // registered after it: runs after the clamp
  }
  cls(f.el, o.cls);
  if (o.width) css(f.el, `width: ${o.width}`);
  f.read = () => {
    let v = f.ctl.value;
    if (v === null || v === undefined || v === '') return null;
    if (typeof v !== 'number') { v = Number(v); }
    if (Number.isNaN(v)) return null;
    return { v, f: f.dirty ? true : f.initFloat };
  };
  return f;
}

// Opens a ctx.ui dialog with a card of the given class/style; returns { dlg, card }.
// The kit's host emits 'if:dialog' for a named dialog (ui.setHost onDialog); emit here only when it does not.
function hostEmitsDialogs(ctx) { const hh = hostOf(ctx); return !!(hh && typeof hh.onDialog === 'function'); }
function openDialog(ctx, name, cardCls, cardStyle, onClosed) {
  const selfEmit = !hostEmitsDialogs(ctx);
  const dlg = ctx.ui.dialog({
    name,
    persistent: false, // no `persistent` prop anywhere in PY: backdrop click / Esc close (Quasar default)
    cls: 'pmd ' + cardCls,
    style: cardStyle,
    onClose: () => { if (selfEmit) emit(ctx, 'if:dialog', { name, open: false }); if (onClosed) onClosed(); },
  });
  const card = dlg.el;
  cls(card, 'pmd ' + cardCls);
  css(card, cardStyle);
  dlg.__pmdSelfEmit = selfEmit;
  return { dlg, card };
}
function showDialog(ctx, name, dlg) { dlg.open(); if (dlg.__pmdSelfEmit) emit(ctx, 'if:dialog', { name, open: true }); }

// The page cannot be used while Python runs blocking time.sleep() calls (cycle editor Save, PY L4101-4135).
// iface.js may offer ctx.block() -> release() (its event loop queues clicks while blocked); else a shield eats them.
function freezePage(ctx) {
  if (typeof ctx.block === 'function') { try { const r = ctx.block(); if (typeof r === 'function') return r; } catch (e) { /* fall back */ } }
  if (typeof document === 'undefined') return () => {};
  const root = pageRoot(ctx);
  const d = h('div', 'pmd-freeze');
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  root.appendChild(d);
  const swallow = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); } };
  document.addEventListener('keydown', swallow, true);
  return () => { d.remove(); document.removeEventListener('keydown', swallow, true); };
}

// Material icon "error" (Apache-2.0 Material Icons path), drawn inline because no icon font is loaded.
function errorIconSvg(size, color) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('class', 'pmd-icon'); svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z');
  p.setAttribute('fill', color);
  svg.appendChild(p);
  return svg;
}

// ═════════════════════════════ 1. Configure OpenEvo (PY L4151-4620) ═════════════════════════════

export function openConfigDialog(ctx) {
  ensureCss();
  const ui = ctx.ui;
  const cfg0 = getConfig(ctx);   // a NEW dialog from the current config_data each time (PY L4153)
  const led0 = getLedCal(ctx);
  // PY L4153: ui.card().style('width: 700px; max-width: 98vw; min-width: 700px')
  const { dlg, card } = openDialog(ctx, 'configure', 'pmd-config', 'width: 700px; max-width: 98vw; min-width: 700px');
  const F = {};

  label(ui, card, 'Configure OpenEvo', 'text-h6 q-mb-sm');                                             // L4154
  sep(ui, card, 'q-my-sm');                                                                             // L4157
  label(ui, card, '2-4 Point Calibration (Least-Squares Inverse Fit - Always use zero and the threshold/high OD)', 'text-subtitle2 q-mb-xs'); // L4158
  label(ui, card, 'Set IR=0 to skip optional mid points.', 'text-caption text-grey q-mb-sm');           // L4159

  // L4162: ui.row().classes('w-full justify-between').style('flex-wrap: nowrap; gap: 0px;')
  const grid = row(ui, card, 'w-full justify-between', 'flex-wrap: nowrap; gap: 0px;');
  const point = (head, irLbl, irVal, odLbl, odVal, irKey, odKey) => {
    const c = col(ui, grid, '', 'flex: 1; min-width: 0; max-width: 130px;');
    label(ui, c, head, 'text-weight-bold text-caption q-mb-xs pmd-pthead');
    F[irKey] = numField(ui, c, { label: irLbl, value: irVal, isFloat: false, width: '100%' });
    F[odKey] = numField(ui, c, { label: odLbl, value: odVal, step: 0.1, isFloat: true, width: '100%' });
  };
  const has = (k) => k in cfg0;
  point('Point 1: Low OD', 'IR at Low OD', cfg0.ir_low, 'Low OD Value', cfg0.od_low, 'ir_low', 'od_low');               // L4165-4167
  point('Point 2: Mid-Low OD', 'IR at Mid-Low OD', has('ir_mid1') ? cfg0.ir_mid1 : (has('ir_mid') ? cfg0.ir_mid : 5496),
    'Mid-Low OD Value', has('od_mid1') ? cfg0.od_mid1 : (has('od_mid') ? cfg0.od_mid : 1.0), 'ir_mid1', 'od_mid1');      // L4170-4172
  point('Point 3: Mid-High OD', 'IR at Mid-High OD', has('ir_mid2') ? cfg0.ir_mid2 : 0,
    'Mid-High OD Value', has('od_mid2') ? cfg0.od_mid2 : 2.5, 'ir_mid2', 'od_mid2');                                     // L4175-4177
  point('Point 4: High OD', 'IR at High OD', cfg0.ir_high, 'High OD Value', cfg0.od_high, 'ir_high', 'od_high');         // L4180-4182

  label(ui, card, 'Formula: OD = a/IR + b (inverse fit)', 'text-caption text-grey q-mt-xs');           // L4184
  const eqLabel = label(ui, card, currentEquation(cfg0), 'text-caption text-primary q-mt-xs', 'font-weight: bold;'); // L4197
  const [r2Text, r2Color] = rSquaredText(cfg0);
  const r2Label = label(ui, card, r2Text, `text-caption text-${r2Color} q-mt-xs`, 'font-weight: bold;');    // L4220

  // Pump Speeds (L4225-4232)
  sep(ui, card, 'q-my-sm');
  label(ui, card, 'Pump Speeds (RPM)', 'text-subtitle2 q-mb-xs');
  const pumpRow = row(ui, card, 'w-full q-gutter-sm q-mb-sm');
  F.pumps = [0, 1, 2, 3].map((i) => numField(ui, pumpRow, { label: `Pump ${i + 1}`, value: cfg0.pump_speeds[i], min: 0, max: 2000, step: 1, isFloat: false, width: '120px' }));

  // LED Intensity Calibration (L4235-4295)
  sep(ui, card, 'q-my-sm');
  const ledHead = row(ui, card, 'items-center');
  label(ui, ledHead, 'LED Intensity Calibration (mW/cm²)', 'text-subtitle2');
  const bulb = label(ui, ledHead, '💡', 'pmd-bulb');
  // L4239-4241: three adjacent literals, the first two end in \n. Whether the tooltip draws the \n as line breaks
  // is UNKNOWN (config.md UNKNOWN 5); drawn here as HTML text does (the \n collapse to spaces).
  const tipText = 'Measure LED intensity at 100% with a light meter.\n' +
    'Click "Test" to turn on each LED, then enter the measured value.\n' +
    'This allows calculating actual irradiance from effective dose %.';
  attachTip(ctx, bulb, tipText);
  F.ledI = {}; F.ledW = {};
  const ledCol = col(ui, card, 'w-full q-gutter-xs');
  for (const rowStart of [1, 4]) {
    const r = row(ui, ledCol, 'w-full q-gutter-sm');
    for (let n = rowStart; n < rowStart + 3; n++) {
      const c = elOf(ui.card(r, { cls: 'q-pa-sm pmd-ledcard', style: 'min-width: 180px;' }));
      cls(c, 'q-pa-sm pmd-ledcard'); css(c, 'min-width: 180px;');
      const top = row(ui, c, 'items-center q-gutter-xs');
      label(ui, top, `LED ${n}`, 'text-weight-bold');
      // props('size=sm color=primary dense') / props('size=sm color=grey dense')
      btn(ui, top, 'Test', { color: 'primary', size: 'sm', cls: 'pmd-btn-dense', onClick: () => ledTest(ctx, n) }); // L4268
      btn(ui, top, 'Off', { color: 'grey', size: 'sm', cls: 'pmd-btn-dense', onClick: () => ledOff(ctx, n) });      // L4281
      const bottom = row(ui, c, 'items-center q-gutter-xs q-mt-xs');
      F.ledI[n] = numField(ui, bottom, { label: 'mW/cm²', value: led0[n].intensity, min: 0, max: 1000, step: 0.1, isFloat: true, width: '80px' }); // L4284-4289
      const w = ui.input(bottom, { label: 'λ (nm)', value: led0[n].wavelength, dense: true });           // L4291-4295 (text input)
      F.ledW[n] = w;
      css(elOf(w), 'width: 70px;');
    }
  }

  // Other Settings (L4298-4307)
  sep(ui, card, 'q-my-sm');
  label(ui, card, 'Other Settings', 'text-subtitle2 q-mb-sm');
  const other = row(ui, card, 'w-full', 'gap: 16px;');
  F.temp = numField(ui, other, { label: 'Media Temperature (°C)', value: cfg0.temperature, min: 20, max: 50, isFloat: true, width: '120px' });
  F.thr = numField(ui, other, { label: 'OD Threshold', value: cfg0.threshold, min: 0.1, max: 10.0, step: 0.1, isFloat: true, width: '120px' });
  F.stir = numField(ui, other, { label: 'Stirring Speed (RPM)', value: cfg0.stirring_speed, min: 0, max: 2000, step: 1, isFloat: false, width: '120px' });
  F.led = numField(ui, other, { label: 'OD940nm LED (1-4095)', value: cfg0.led_brightness, min: 0, max: 4095, step: 1, isFloat: false, width: '120px' });
  F.maxd = numField(ui, other, { label: 'Dilution Media Vol (ml)', value: cfg0.max_dispensations, min: 10, max: 500, step: 1, isFloat: false, width: '120px' });

  // Buttons (L4310-4618): no separator before them
  const btnRow = row(ui, card, 'w-full q-mt-md justify-end');
  btn(ui, btnRow, 'Cancel', { flat: true, color: 'primary', onClick: () => dlg.close() });               // L4311
  const D = { ctx, dlg, F, eqLabel, r2Label, cfg: null };
  // Never disabled; a second click starts a second, overlapping save (no guard in PY).
  btn(ui, btnRow, '💾 Save & Export Configuration', { color: 'primary', onClick: () => { saveAndExportUnified(D); } }); // L4618

  showDialog(ctx, 'configure', dlg);                                                                    // L4620
  return dlg;
}

async function ledTest(ctx, channel) { // make_test_handler (PY L4257-4266)
  if (connectedSafe(ctx)) {
    await send(ctx, `TEST_LED,${channel},4095`);
    toast(ctx, `💡 LED ${channel} ON at 100% for calibration`, 'info');
  } else {
    toast(ctx, '❌ Arduino not connected', 'negative');
  }
}
async function ledOff(ctx, channel) { // make_off_handler (PY L4271-4279)
  if (connectedSafe(ctx)) {
    await send(ctx, `TEST_LED,${channel},0`);
    toast(ctx, `LED ${channel} OFF - Normal LED operation resumed`, 'info');
  } else {
    toast(ctx, '❌ Arduino not connected', 'negative');
  }
}

// save_and_upload() (PY L4313-4473). Returns true when it ran to the end without an exception.
async function saveAndUpload(D) {
  const { ctx, F } = D;
  const L = (t) => log(ctx, t);
  const cfg = getConfig(ctx);          // the global config_data at click time, updated field by field
  D.cfg = cfg;
  let ok = false;
  try {
    cfg.temperature = rawNum(F.temp.read());
    cfg.stirring_speed = pyInt(F.stir.read());
    cfg.led_brightness = pyInt(F.led.read());
    cfg.threshold = rawNum(F.thr.read());
    const P = (k) => pyNumStr(F[k].read());
    L('🔍 Reading calibration from UI:');
    L(`   Point 1 (Low): IR=${P('ir_low')}, OD=${P('od_low')}`);
    L(`   Point 2 (Mid1): IR=${P('ir_mid1')}, OD=${P('od_mid1')}`);
    L(`   Point 3 (Mid2): IR=${P('ir_mid2')}, OD=${P('od_mid2')}`);
    L(`   Point 4 (High): IR=${P('ir_high')}, OD=${P('od_high')}`);
    cfg.ir_low = pyInt(F.ir_low.read());
    cfg.od_low = rawNum(F.od_low.read());
    cfg.ir_mid1 = pyInt(F.ir_mid1.read());
    cfg.od_mid1 = rawNum(F.od_mid1.read());
    cfg.ir_mid2 = pyInt(F.ir_mid2.read());
    cfg.od_mid2 = rawNum(F.od_mid2.read());
    cfg.ir_high = pyInt(F.ir_high.read());
    cfg.od_high = rawNum(F.od_high.read());
    cfg.ir_mid = pyInt(F.ir_mid1.read());       // aliases point to mid1 on a dialog save (L4339-4340)
    cfg.od_mid = rawNum(F.od_mid1.read());
    cfg.ir_zero = pyInt(F.ir_low.read());
    cfg.od_zero = rawNum(F.od_low.read());
    cfg.ir_target = pyInt(F.ir_high.read());
    cfg.od_target = rawNum(F.od_high.read());
    cfg.pump_speeds = F.pumps.map((p) => pyInt(p.read()));   // a list comprehension: all or nothing
    cfg.max_dispensations = pyInt(F.maxd.read());

    // LED calibration (L4349-4360), stored in the global led_calibration
    const led = getLedCal(ctx);
    L('🔍 Reading LED calibration from UI inputs...');
    for (let n = 1; n <= 6; n++) {
      const iv = F.ledI[n].read();
      L(`   LED${n} intensity input value: ${pyNumStr(iv)} (type: ${pyTypeStr(iv)})`);
      led[n].intensity = (iv === null || iv.v === 0) ? 0.0 : pyFloat(iv);   // float(intensity_val or 0)
      const wv = F.ledW[n].value == null ? '' : String(F.ledW[n].value);
      L(`   LED${n} wavelength input value: ${wv} (type: <class 'str'>)`);
      led[n].wavelength = wv || '';                                       // str(wavelength_val or '')
    }
    setLedCal(ctx, led);
    L(`💡 LED calibration after reading from UI: ${ledCalRepr(led)}`);

    calculateInverseCalibration(cfg, L);                                  // L4363
    setConfig(ctx, cfg);
    // L4366-4370: visible only while the dialog stays open (about 9 s on the connected path)
    D.eqLabel.textContent = currentEquation(cfg);
    const [t, color] = rSquaredText(cfg);
    D.r2Label.textContent = t;
    D.r2Label.classList.remove('text-grey', 'text-green', 'text-blue', 'text-orange', 'text-red');
    D.r2Label.classList.add(`text-${color}`);

    const active = [cfg.ir_low > 0, cfg.ir_mid1 > 0, cfg.ir_mid2 > 0, cfg.ir_high > 0].filter(Boolean).length;
    L(`✅ ${active}-Point calibration saved (least-squares fit)`);
    writeFile(ctx, 'oevo_config.json', pyJsonDump(cfg));                 // L4382-4389, before anything is sent
    L('✅ Configuration saved to oevo_config.json (LED calibration is on Arduino SD)');

    if (connectedStrict(ctx)) {                                           // L4392
      setConfigUpdating(ctx, true);
      toast(ctx, '📡 Uploading configuration to Arduino...', 'info');
      L('📤 Dialog save: Sending 4-point calibration (slow mode):');
      L(`   Point 1 (Low):     IR=${cfgStr(cfg, 'ir_low')}, OD=${cfgStr(cfg, 'od_low')}`);
      L(`   Point 2 (Mid-Low): IR=${cfgStr(cfg, 'ir_mid1')}, OD=${cfgStr(cfg, 'od_mid1')}`);
      L(`   Point 3 (Mid-High):IR=${cfgStr(cfg, 'ir_mid2')}, OD=${cfgStr(cfg, 'od_mid2')}`);
      L(`   Point 4 (High):    IR=${cfgStr(cfg, 'ir_high')}, OD=${cfgStr(cfg, 'od_high')}`);
      const pts = [['ir_low', 'od_low'], ['ir_mid1', 'od_mid1'], ['ir_mid2', 'od_mid2'], ['ir_high', 'od_high']];
      for (let i = 0; i < 4; i++) {
        const [ik, ok2] = pts[i];
        await send(ctx, `SET_CALIBRATION_POINT_${i + 1},${cfgStr(cfg, ik)},${pyFixed(cfg[ok2], 3)}`);
        await sleep(ctx, 0.8);
        readData(ctx);                                                    // "Clear any pending responses"
      }
      L('📤 Dialog save: Sending inverse calibration coefficients');
      const a = cfg.inverseA ?? 0, b = cfg.inverseB ?? 0;                 // stale values when the fit failed
      L(`   Inverse: a=${pyFixed(a, 2)}, b=${pyFixed(b, 4)} → OD = ${pyFixed(a, 2)}/IR + ${pyFixed(b, 4)}`);
      await send(ctx, `SET_INVERSE_CALIBRATION,${pyFixed(a, 6)},${pyFixed(b, 6)}`);
      await sleep(ctx, 0.5);
      L(`📤 Dialog save: Sending SET_THRESHOLD,${cfgStr(cfg, 'threshold')}`);
      await send(ctx, `SET_THRESHOLD,${cfgStr(cfg, 'threshold')}`);
      await sleep(ctx, 0.8);
      L(`📤 Dialog save: Sending SET_TEMPERATURE,${cfgStr(cfg, 'temperature')}`);
      await send(ctx, `SET_TEMPERATURE,${cfgStr(cfg, 'temperature')}`);
      await sleep(ctx, 0.8);
      for (let i = 0; i < cfg.pump_speeds.length; i++) {
        await send(ctx, `SET_PUMP_SPEED,${i + 1},${pyIntStr(cfg.pump_speeds[i])}`);
        await sleep(ctx, 0.3);
      }
      await send(ctx, `SET_STIRRING_SPEED,${cfgStr(cfg, 'stirring_speed')}`);
      await sleep(ctx, 0.3);
      const md = 'max_dispensations' in cfg ? cfgStr(cfg, 'max_dispensations') : '400';
      L(`📤 Sending SET_MAX_DISPENSATIONS,${md}`);
      await send(ctx, `SET_MAX_DISPENSATIONS,${md}`);
      await sleep(ctx, 0.3);
      const lb = 'led_brightness' in cfg ? cfgStr(cfg, 'led_brightness') : '500';
      L(`📤 Sending SET_LED_BRIGHTNESS,${lb}`);
      await send(ctx, `SET_LED_BRIGHTNESS,${lb}`);
      await sleep(ctx, 0.3);
      await sleep(ctx, 0.5);
      L('📤 Sending SAVE_CONFIG_TO_SD command to Arduino...');
      await send(ctx, 'SAVE_CONFIG_TO_SD');
      await sleep(ctx, 1.0);
      L('✅ Configuration save to SD card requested');
      setConfigUpdating(ctx, false);
      toast(ctx, '✅ Configuration uploaded to Arduino!', 'positive');
    } else {
      toast(ctx, '❌ Arduino not connected. Configuration saved locally.', 'warning');
    }
    D.dlg.close();                                                        // L4471 (only without an exception)
    ok = true;
  } catch (e) {
    if (!(e instanceof PyError)) console.error('[iface_dialogs] save', e);
    // No finally in PY: config_updating stays True if the exception came after L4394.
    toast(ctx, `❌ Config save failed: ${e.message}`, 'negative');
  }
  setConfig(ctx, cfg); // config_data is updated in place, so a part-way exception leaves it partly updated
  return ok;
}

// save_and_export_unified() (PY L4475-4616)
async function saveAndExportUnified(D) {
  const { ctx } = D;
  const L = (t) => log(ctx, t);
  let sdSaved = false, sdFailed = false, ledSaved = false, ledFailed = false, saveOk = false, outcome = null;
  const off = watchLines(ctx, (raw) => {
    const line = String(raw).trim();
    if (line === 'DEBUG: config.txt saved successfully.') sdSaved = true;                             // FW L3524
    if (line === 'DEBUG: saveConfigToSD failed, SD not available.' || line.startsWith('$SD_ERROR,')) sdFailed = true; // FW L3449, L3463
    if (line === '$LED_CAL_SAVE,OK') ledSaved = true;                                                  // FW L3624
    if (line.startsWith('$LED_CAL_SAVE,ERROR')) ledFailed = true;                                      // FW L3598, L3639
  });
  try {
    if (connectedSafe(ctx)) {
      await send(ctx, 'TEST_LED,1,0');
      L('💡 Turned off test LEDs before saving');
    }
    saveOk = await saveAndUpload(D);
    await sleep(ctx, 1.0);                                                // "CRITICAL DELAY"
    if (connectedStrict(ctx)) {
      L('📤 Sending SAVE_CONFIG_TO_SD command to Arduino...');
      send(ctx, 'SAVE_CONFIG_TO_SD');                                     // sync send_command (L4493)
      await sleep(ctx, 2.0);
      L('✅ Configuration save to SD card completed');
      const led = getLedCal(ctx);
      L('📤 Sending LED calibration to Arduino...');
      L(`   Current led_calibration dict: ${ledCalRepr(led)}`);
      let hasNonzero = false;
      for (let n = 1; n <= 6; n++) {
        const intensity = led[n].intensity;
        const wls = led[n].wavelength;
        let wl = 0;
        if (wls) {
          try {
            const f = pyFloatFromStr(wls);
            if (Number.isNaN(f)) throw new PyError('cannot convert float NaN to integer');   // ValueError -> 0
            if (!Number.isFinite(f)) { const ex = new PyError('cannot convert float infinity to integer'); ex.overflow = true; throw ex; }
            wl = Math.trunc(f);
          } catch (e) {
            if (e.overflow) throw e;   // OverflowError is not caught by except (ValueError, TypeError) (L4507)
            wl = 0;
          }
        }
        if (intensity > 0) hasNonzero = true;
        L(`   LED${n}: intensity=${pyFloatRepr(intensity)}, wavelength=${pyIntStr(wl)} (from '${wls}')`);
        await send(ctx, `SET_LED_CAL,${n},${pyFloatRepr(intensity)},${pyIntStr(wl)}`);
        await sleep(ctx, 0.2);
      }
      if (!hasNonzero) L('⚠️ WARNING: All LED calibration values are 0! Did you enter values in the config dialog?');
      await sleep(ctx, 0.5);
      L('📤 Sending SAVE_LED_CAL command to Arduino...');
      await send(ctx, 'SAVE_LED_CAL');
      await sleep(ctx, 1.5);
      L('✅ LED calibration save to SD card completed');
      L('📤 Verifying LED calibration was saved...');
      const got = [];
      const offCollect = watchLines(ctx, (line) => got.push(String(line).trim()));
      send(ctx, 'GET_LED_CAL');
      await sleep(ctx, 0.5);
      L('📤 Verifying config was saved correctly to SD card...');
      send(ctx, 'GET_CURRENT_STATE');
      await sleep(ctx, 1.0);
      offCollect();
      // verification_lines = arduino.read_data(): whatever the port holds now. The 2 s background reader can take
      // the $STATE line first (race noted in config.md 7.3); this mock lets the dialog read it (the "VERIFIED" path).
      const consumed = readData(ctx);
      const lines = consumed !== null ? consumed : got;
      const cfg = D.cfg || getConfig(ctx);
      let verified = false;
      const errors = [];
      for (const line of lines) {
        if (!line.startsWith('$STATE,')) continue;
        const parts = line.split(',');
        if (parts.length < 23) continue;
        try {
          const sIrLow = pyIntFromStr(parts[15]), sOdLow = pyFloatFromStr(parts[16]);
          const sIrM1 = pyIntFromStr(parts[17]), sOdM1 = pyFloatFromStr(parts[18]);
          const sIrM2 = pyIntFromStr(parts[19]), sOdM2 = pyFloatFromStr(parts[20]);
          const sIrHi = pyIntFromStr(parts[21]), sOdHi = pyFloatFromStr(parts[22]);
          const cmpOd = (got2, key, name) => {
            const sent = cfg[key];
            if (sent === null || sent === undefined) {
              const ex = new Error("unsupported operand type(s) for -: 'float' and 'NoneType'"); ex.py = true; throw ex;
            }
            if (Math.abs(got2 - sent) > 0.01) errors.push(`${name}: sent ${pyFixed(sent, 3)}, got ${pyFixed(got2, 3)}`);
          };
          if (sIrLow !== cfg.ir_low) errors.push(`IR Low: sent ${cfgStr(cfg, 'ir_low')}, got ${pyIntStr(sIrLow)}`);
          cmpOd(sOdLow, 'od_low', 'OD Low');
          if (sIrM1 !== cfg.ir_mid1) errors.push(`IR Mid1: sent ${cfgStr(cfg, 'ir_mid1')}, got ${pyIntStr(sIrM1)}`);
          cmpOd(sOdM1, 'od_mid1', 'OD Mid1');
          if (sIrM2 !== cfg.ir_mid2) errors.push(`IR Mid2: sent ${cfgStr(cfg, 'ir_mid2')}, got ${pyIntStr(sIrM2)}`);
          cmpOd(sOdM2, 'od_mid2', 'OD Mid2');
          if (sIrHi !== cfg.ir_high) errors.push(`IR High: sent ${cfgStr(cfg, 'ir_high')}, got ${pyIntStr(sIrHi)}`);
          cmpOd(sOdHi, 'od_high', 'OD High');
          verified = true;
          L('✅ Verified calibration points from SD card:');
          L(`   Point 1: IR=${pyIntStr(sIrLow)}, OD=${pyFloatRepr(sOdLow)}`);
          L(`   Point 2: IR=${pyIntStr(sIrM1)}, OD=${pyFloatRepr(sOdM1)}`);
          L(`   Point 3: IR=${pyIntStr(sIrM2)}, OD=${pyFloatRepr(sOdM2)}`);
          L(`   Point 4: IR=${pyIntStr(sIrHi)}, OD=${pyFloatRepr(sOdHi)}`);
        } catch (e) {
          if (e.py) throw new PyError(e.message);              // TypeError: not caught by except (ValueError, IndexError)
          if (!(e instanceof PyError)) throw e;
          L(`⚠️ Error parsing verification response: ${e.message}`);
        }
      }
      if (errors.length) {
        L('❌ CONFIG VERIFICATION FAILED:\n' + errors.join('\n'));
        showVerificationError(ctx, errors);
        outcome = 'mismatch';
      } else if (verified) {
        if (hasNonzero) toast(ctx, '✅ Config & LED calibration saved and VERIFIED!', 'positive');
        else toast(ctx, '✅ Config saved and VERIFIED. LED calibration is all zeros.', 'warning');
        outcome = 'verified';
      } else {
        L('⚠️ Could not verify config save (no STATE response)');
        if (hasNonzero) toast(ctx, '💾 Config saved (verification skipped)', 'info');
        else toast(ctx, '💾 Config saved. LED calibration is all zeros.', 'warning');
        outcome = 'skipped';
      }
    } else {
      toast(ctx, '💾 Config saved locally (Arduino not connected for SD export)', 'warning');
      outcome = 'local';
    }
  } catch (e) {
    if (!(e instanceof PyError)) console.error('[iface_dialogs] save & export', e);
    toast(ctx, `❌ Save & Export failed: ${e.message}`, 'negative');
    outcome = outcome || 'error';
  } finally {
    off();
  }
  if (saveOk) {
    const values = D.cfg ? Object.assign({}, D.cfg, { pump_speeds: (D.cfg.pump_speeds || []).slice() }) : getConfig(ctx);
    emit(ctx, 'if:configSaved', {
      values, ledCalibration: getLedCal(ctx), sdOk: sdSaved && !sdFailed, ledSdOk: ledSaved && !ledFailed, outcome,
    });
  }
  if (ctx.refresh) { try { ctx.refresh(); } catch (e) { /* main page refresh is optional */ } }
}

function showVerificationError(ctx, errors) { // PY L4590-4601
  const ui = ctx.ui;
  const { dlg, card } = openDialog(ctx, 'configError', 'pmd-error items-center', '');
  const icon = h('div', 'pmd-icon-wrap');
  icon.appendChild(errorIconSvg('80px', '#f44336'));                    // ui.icon('error', size='80px', color='red')
  card.appendChild(icon);
  label(ui, card, '⚠️ CONFIGURATION SAVE FAILED!', 'text-h4 text-negative text-weight-bold q-mt-md');
  label(ui, card, 'Data corruption detected - the saved values do not match what was sent.', 'text-subtitle1 q-mt-sm');
  sep(ui, card, 'q-my-md');
  label(ui, card, 'Mismatched values:', 'text-weight-bold');
  for (const err of errors) label(ui, card, `• ${err}`, 'text-negative');
  sep(ui, card, 'q-my-md');
  label(ui, card, 'Please try saving again. If this persists, check SD card.', 'text-subtitle2');
  btn(ui, card, 'OK - I Understand', { color: 'negative', size: 'lg', cls: 'q-mt-md', onClick: () => dlg.close() });
  showDialog(ctx, 'configError', dlg);
}

// ═════════════════════════════ 2. Manual Pump Control (PY L3861-3900) ═════════════════════════════

export function openManualPump(ctx) {
  ensureCss();
  const ui = ctx.ui;
  const { dlg, card } = openDialog(ctx, 'manualPump', 'pmd-pump', ''); // ui.card() with no width: shrinks to its content
  label(ui, card, 'Manual Pump Control', 'text-h6 q-mb-md');
  const pumpOptions = [[1, 'Pump 1 - Neutral'], [2, 'Pump 2 - Positive'], [3, 'Pump 3 - Negative'], [4, 'Pump 4 - Empty']];
  const pumpSelect = ui.select(card, { label: 'Select Pump', options: pumpOptions, value: 1, cls: 'w-full' });
  cls(elOf(pumpSelect), 'w-full');
  const volume = numField(ui, card, { label: 'Volume (mL)', value: 1.0, min: 0.1, max: 50.0, step: 0.1, isFloat: true, dense: false, cls: 'w-full' });

  const doPump = () => { // do_pump (PY L3876-3894)
    try {
      if (!connectedSafe(ctx)) {
        toast(ctx, '❌ Arduino not connected', 'negative');
        return;
      }
      const pump = Math.trunc(Number(pumpSelect.value));
      const vol = pyFloat(volume.read());
      const dispensations = Math.trunc(vol / 0.1);   // int(volume / 0.1): 0.3 mL -> 2, 1.2 mL -> 11 (IEEE doubles, same as Python)
      const names = { 1: 'Neutral', 2: 'Positive', 3: 'Negative', 4: 'Empty' };
      const pumpName = names[pump] || `Pump ${pump}`;
      send(ctx, `MANUAL_PUMP,${pump},${pyIntStr(dispensations)}`);          // sync send_command; no busy check
      toast(ctx, `🔧 Pump ${pump} (${pumpName}): ${pyFloatRepr(vol)}mL (${pyIntStr(dispensations)} dispensations)`, 'positive');
      emit(ctx, 'if:manualPump', { pump, volume: vol, dispensations });
      dlg.close();                                                        // at once, before the pump has run
    } catch (e) {
      if (!(e instanceof PyError)) console.error('[iface_dialogs] pump', e);
      toast(ctx, `❌ Pump control failed: ${e.message}`, 'negative');
    }
  };
  const r = row(ui, card, '');
  btn(ui, r, 'Run Pump', { color: 'primary', onClick: doPump });
  btn(ui, r, 'Cancel', { flat: true, color: 'primary', onClick: () => dlg.close() });
  showDialog(ctx, 'manualPump', dlg);
  return dlg;
}

// ═════════════════════════════ 3. Sync Clocks (PY L3902-3935) ═════════════════════════════

export async function syncClocks(ctx) {
  ensureCss();
  if (!connectedSafe(ctx)) {
    toast(ctx, '❌ Arduino not connected - Connect first to sync time', 'negative');
    emit(ctx, 'if:clocksSynced', { ok: false });
    return false;
  }
  const ts = Math.floor(nowMs(ctx) / 1000);                              // int(time.time())
  const d = new Date(ts * 1000);
  toast(ctx, '🕐 Syncing RTC time to UTC...', 'info');
  const command = `SET_TIME,${ts}`;
  const p = send(ctx, command);                                          // sync send_command: no wait for a reply
  log(ctx, `🕐 Sent time sync command: ${command}`);
  log(ctx, `🕐 UTC timestamp: ${ts}`);
  log(ctx, `🕐 UTC time: ${fmtDate(d, true)} UTC`);
  log(ctx, `🕐 Local time: ${fmtDate(d, false)} `);                      // %Z of a naive datetime is ''
  // Both toasts appear together (no await between them in PY).
  toast(ctx, `📡 RTC set to: ${fmtDate(d, true)} UTC (Local: ${fmtDate(d, false)} )`, 'positive');
  emit(ctx, 'if:clocksSynced', { ok: true, timestamp: ts });
  await p;
  return true;
}

// ═════════════════════════════ 4. Cycle Program Editor (PY L3939-4149) ═════════════════════════════

export function openCycleEditor(ctx) {
  ensureCss();
  const ui = ctx.ui;
  // ui.dialog().style('width: 90vw; max-width: none;') + ui.card().style('width: 100%; min-width: 150px; max-width: 400;')
  // "max-width: 400;" has no unit, so the browser drops that declaration and Quasar's dialog limit (560 px) applies.
  // The rendered width is UNKNOWN in tools.md (UNKNOWN 6); 560 px matches the proportions of screenshot M14-A.
  const { dlg, card } = openDialog(ctx, 'cycleEditor', 'pmd-cycle', 'width: 100%; min-width: 150px; max-width: 400;');
  label(ui, card, 'Cycle Program Editor', 'text-h6 q-mb-md');

  const wp = getProgram(ctx);           // working_program; no Arduino read on open (load_from_arduino=False)
  const arrayMode = wp.arrayMode;
  const glob = elOf(ui.card(card, { cls: 'w-full q-mb-md pmd-global', style: 'background: #f0f8ff;' }));
  cls(glob, 'w-full q-mb-md pmd-global'); css(glob, 'background: #f0f8ff;');
  label(ui, glob, 'Global Settings', 'text-subtitle1 text-weight-bold q-mb-sm');
  const cyc0 = wp.cycles_per_led_change === undefined ? 1 : wp.cycles_per_led_change;
  // An edit from an earlier (cancelled) open stays in working_program with its Python type (float after an edit).
  const memo = cyclesTypeMemo.get(ctx);
  const cycPy0 = cyc0 === null ? null : { v: cyc0, f: !!(memo && memo.v === cyc0 && memo.f) };
  const cyclesInput = numField(ui, glob, { label: 'Dilutions per Step', value: cyc0, min: 1, max: 100, step: 1, isFloat: cycPy0 ? cycPy0.f : false, dense: false, cls: 'w-full' });
  label(ui, glob, 'Note: LED brightness and media type will advance to the next step after this many dilutions', 'text-caption text-grey');

  // CycleEditor.__init__ (L3958-3966): a shallow copy of the working program's steps
  const editor = { steps: wp.steps.slice(), cycles: cyc0, cyclesPy: cycPy0 };
  log(ctx, `📋 Editor initialized with ${editor.steps.length} steps`);
  const container = col(ui, card, 'w-full');
  const publish = () => setProgram(ctx, { steps: editor.steps, cycles_per_led_change: editor.cycles }, arrayMode);

  // update_global_cycles (L4066-4070): stored raw at once, no int(), no clamp
  cyclesInput.onUser = () => {
    const p = cyclesInput.read();
    editor.cyclesPy = p;
    editor.cycles = p === null ? null : p.v;
    cyclesTypeMemo.set(ctx, p === null ? { v: null, f: false } : p);
    publish();
  };

  const refresh = () => { // refresh_editor (L4021-4048)
    container.innerHTML = '';
    const head = elOf(ui.card(container, { cls: 'w-full q-mb-sm pmd-head', style: 'background: #e8f4fd; padding: 8px;' }));
    cls(head, 'w-full q-mb-sm pmd-head'); css(head, 'background: #e8f4fd; padding: 8px;');
    const hr = row(ui, head, 'w-full items-center q-gutter-sm');
    label(ui, hr, 'Step #', 'text-weight-bold text-caption', 'min-width: 60px;');
    label(ui, hr, 'Delete', 'text-weight-bold text-caption', 'min-width: 30px;');
    label(ui, hr, 'Media Type', 'text-weight-bold text-caption', 'min-width: 120px;');
    label(ui, hr, 'LED %', 'text-weight-bold text-caption', 'min-width: 80px;');
    editor.steps.forEach((step, i) => stepCard(i, step));
  };

  const stepCard = (i, stepData) => { // create_step_card (L3966-4019)
    const c = elOf(ui.card(container, { cls: 'w-full q-mb-xs pmd-step', style: 'padding: 8px;' }));
    cls(c, 'w-full q-mb-xs pmd-step'); css(c, 'padding: 8px;');
    const r = row(ui, c, 'w-full items-center q-gutter-sm');
    label(ui, r, `Step ${i + 1}`, 'text-subtitle2 text-weight-bold', 'min-width: 60px;');
    btn(ui, r, '🗑️', { flat: true, color: 'red', size: 'xs', cls: 'pmd-btn-dense pmd-trash', onClick: () => { // props('flat color=red size=xs dense'); delete_step (L3973-3983)
      if (editor.steps.length > 1) {
        editor.steps.splice(i, 1);
        publish();
        setTotalSteps(ctx, editor.steps.length);
        refresh();
        toast(ctx, `🗑️ Deleted step ${i + 1}`, 'info');
      } else {
        toast(ctx, '❌ Cannot delete last step', 'negative');
      }
    } });
    let media = stepData.media_type;
    if (!VALID_MEDIA.includes(media)) {
      log(ctx, `⚠️ Invalid media type '${media}' found in step ${i + 1}, defaulting to 'NEUTRAL'`);
      media = 'NEUTRAL';
      stepData.media_type = 'NEUTRAL';
      publish(); // step_data is the same dict as in working_program['steps'] (shallow copy, L3959), so the fix is global at once
    }
    let updateStep = () => {};
    // ui.select(valid_media_types, value=...).props('dense'): no label; update:model-value -> update_step
    const mediaInput = ui.select(r, { options: VALID_MEDIA.map((m) => [m, m]), value: media, dense: true, onChange: () => updateStep() });
    css(elOf(mediaInput), 'width: 120px;');
    const ledInput = numField(ui, r, { value: stepData.led_brightness, min: 0, max: 100, step: 1, isFloat: false, width: '80px', cls: 'pmd-ledpct' });
    const inp = input(ledInput);
    if (inp && inp.parentElement) { // props('dense suffix="%"')
      inp.parentElement.appendChild(h('span', 'pmd-suffix', '%'));
      cls(ledInput.el, 'pmd-has-suffix');
    }
    updateStep = () => { // update_step (L4004-4013): LED stored as max(0, min(100, int(value or 0)))
      const p = ledInput.read();
      const v = p === null || p.v === 0 ? 0 : Math.trunc(p.v);
      editor.steps[i] = { media_type: mediaInput.value, led_brightness: Math.max(0, Math.min(100, v)) };
      publish();
    };
    ledInput.onUser = () => updateStep();
  };

  refresh();

  const addRow = btn(ui, card, '➕ Add Step', { color: 'positive', cls: 'q-mt-sm pmd-btn-dense', onClick: () => { // props('color=positive dense'); add_step (L4075-4082)
    editor.steps.push({ media_type: 'NEUTRAL', led_brightness: 0 });
    publish();
    setTotalSteps(ctx, editor.steps.length);
    refresh();
    toast(ctx, `➕ Added step ${editor.steps.length}`, 'positive');
  } });
  void addRow;

  const save = async () => { // export_and_upload_program (L4086-4143)
    const unfreeze = freezePage(ctx);   // blocking time.sleep: the page cannot be used until the toast
    try {
      const prog = { steps: editor.steps.slice(), cycles_per_led_change: editor.cycles };
      setTotalSteps(ctx, editor.steps.length);
      // validate_and_fix_working_program (L1032-1064): fixes the shared step dicts in place
      let fixed = 0;
      prog.steps.forEach((s, i) => {
        if (!s.media_type || !VALID_MEDIA.includes(s.media_type)) {
          log(ctx, `⚠️ Fixed step ${i + 1} media type: '${s.media_type ?? 'MISSING'}' → 'NEUTRAL'`);
          s.media_type = 'NEUTRAL'; fixed++;
        }
        if (typeof s.led_brightness !== 'number' || Number.isNaN(s.led_brightness)) { s.led_brightness = 0; fixed++; }
        else if (s.led_brightness < 0 || s.led_brightness > 100) {
          const old = s.led_brightness;
          s.led_brightness = Math.max(0, Math.min(100, Math.trunc(s.led_brightness)));
          log(ctx, `⚠️ Fixed step ${i + 1} LED brightness: ${old}% → ${s.led_brightness}%`);
          fixed++;
        }
      });
      if (fixed > 0) log(ctx, `✅ Fixed ${fixed} corrupted step parameters`);
      setProgram(ctx, prog, arrayMode);
      log(ctx, `📋 Validated program: ${prog.steps.length} steps ready for export`);
      if (arduinoNone(ctx)) throw new PyError("'NoneType' object has no attribute 'send_command'");
      send(ctx, `SET_TOTAL_STEPS,${editor.steps.length}`);
      await sleep(ctx, 0.2);
      const cycStr = editor.cyclesPy === null ? 'None' : pyNumStr(editor.cyclesPy);
      log(ctx, `📤 Sending cycles per LED change: ${cycStr}`);
      send(ctx, `SET_CYCLES_PER_LED,${cycStr}`);
      await sleep(ctx, 0.2);
      const cfg = getConfig(ctx);
      for (let i = 0; i < editor.steps.length; i++) {
        const s = editor.steps[i];
        let media = s.media_type || 'NEUTRAL';
        if (!VALID_MEDIA.includes(media)) {
          log(ctx, `⚠️ Step ${i + 1} has invalid media type '${media}', fixing to NEUTRAL`);
          media = 'NEUTRAL'; s.media_type = 'NEUTRAL';
        }
        const led = s.led_brightness ?? 0;
        const pwm = Math.trunc((led / 100.0) * 4095);                     // int((led/100.0)*4095): 50 % -> 2047
        const temperature = cfgStr(cfg, 'temperature');                  // global temperature from config_data
        log(ctx, `📤 Sending step ${i + 1}: media='${media}', led=${pyIntStr(led)}%, temp=${temperature}°C (global)`);
        send(ctx, `SET_STEP,${i + 1},${media},${i + 1},${pwm},${temperature}`);
        await sleep(ctx, 0.2);
      }
      send(ctx, 'SAVE_CYCLER_TO_SD');
      await sleep(ctx, 0.3);
      send(ctx, 'SAVE_CONFIG_TO_SD');
      await sleep(ctx, 0.3);
      // read_total_steps_from_cycler() reads a LOCAL cycler.csv that the interface never writes (L5265-5283)
      const files = storeFiles(ctx);
      if (typeof files['cycler.csv'] === 'string') {
        const data = files['cycler.csv'].split(/\r\n|\r|\n/).slice(1).map((x) => x.trim()).filter(Boolean);
        if (data.length) { setTotalSteps(ctx, data.length); log(ctx, `📊 Read ${data.length} steps from cycler.csv`); }
        else log(ctx, '⚠️ No data lines found in cycler.csv, using default');
      } else {
        log(ctx, '⚠️ cycler.csv not found, using default total_program_steps');
      }
      unfreeze();
      toast(ctx, `✅ Exported ${editor.steps.length} steps and configuration to SD card`, 'positive');
      emit(ctx, 'if:programSaved', {
        steps: editor.steps.map((x) => Object.assign({}, x)), cyclesPerLed: editor.cycles, connected: isConnected(ctx),
      });
      dlg.close();
    } catch (e) {
      unfreeze();
      if (!(e instanceof PyError)) console.error('[iface_dialogs] cycle save', e);
      toast(ctx, `❌ Export failed: ${e.message}`, 'negative');
    }
  };
  const br = row(ui, card, 'w-full justify-end q-mt-md');
  btn(ui, br, 'Cancel', { color: 'primary', onClick: () => dlg.close() });   // no props: default filled primary
  btn(ui, br, 'Save', { color: 'primary', onClick: save });
  showDialog(ctx, 'cycleEditor', dlg);
  return dlg;
}

// ═════════════════════════════ 5. Load CSV (PY L7117-7330, L5682-5960) ═════════════════════════════

function humanSize(bytes) { // Quasar QUploader size label: one decimal, 1024 steps
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let u = 0, b = bytes;
  while (b >= 1024 && u < units.length - 1) { b /= 1024; u++; }
  return `${b.toFixed(1)}${units[u]}`;
}
function byteLength(text) { return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(text).length : text.length; }

function gatherCsvFiles(ctx) {
  const out = [];
  const seen = new Set();
  const add = (name, content, where) => {
    if (typeof content !== 'string' || !/\.csv$/i.test(name)) return;   // accept=".csv"
    const key = where + '/' + name;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ name, content, where, size: byteLength(content) });
  };
  if (typeof ctx.listCsvFiles === 'function') {
    try { for (const f of ctx.listCsvFiles() || []) add(f.name, f.content, f.where || 'OpenEvo_2026-06-17_Release_V1.1'); } catch (e) { /* optional */ }
  }
  const files = storeFiles(ctx);
  // Everything the interface wrote into its folder, the uploaded_csv_* copies included (they sit there until the
  // 1-hour cleanup, PY L7839-7892), as a real file picker opened on that folder would list them.
  for (const name of Object.keys(files)) add(name, files[name], 'OpenEvo_2026-06-17_Release_V1.1');
  const sd = (ctx.fw && ctx.fw.sdFiles) || (typeof ctx.getSdFiles === 'function' ? ctx.getSdFiles() : null);
  if (sd) for (const name of Object.keys(sd)) add(name, sd[name], 'SD card');
  return out;
}

export function openLoadCsv(ctx) {
  ensureCss();
  const ui = ctx.ui;
  const { dlg, card } = openDialog(ctx, 'loadCsv', 'pmd-csv', 'min-width: 500px'); // L7119
  label(ui, card, 'Load CSV File', 'text-h6 q-mb-md');
  label(ui, card, 'Select a CSV file from your computer:', 'q-mb-md');
  const progress = label(ui, card, '', 'q-mb-sm');                       // hidden by default (L7124-7125)
  progress.style.display = 'none';
  const setProgress = (t) => { progress.textContent = t; progress.style.display = ''; };
  const hideProgress = () => { progress.style.display = 'none'; };

  // ui.upload(label='Click to select CSV file...', multiple=False, auto_upload=True).props('accept=".csv"').classes('w-full')
  const up = h('div', 'pmd-uploader w-full');
  const upHead = h('div', 'pmd-uploader-head');
  const upTxt = h('div', 'pmd-uploader-txt');
  const upTitle = h('div', 'pmd-uploader-title', 'Click to select CSV file...');
  const upSub = h('div', 'pmd-uploader-sub', '0.0B / 0.00%');
  upTxt.append(upTitle, upSub);
  const plus = h('button', 'pmd-uploader-add');
  plus.type = 'button'; plus.title = '';
  plus.setAttribute('aria-label', 'Pick files');
  plus.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z"/></svg>';
  upHead.append(upTxt, plus);
  const upList = h('div', 'pmd-uploader-list');
  up.append(upHead, upList);
  card.appendChild(up);
  sep(ui, card, 'q-my-md');
  const br = row(ui, card, 'w-full justify-end q-mt-md');
  btn(ui, br, 'Close', { color: 'primary', onClick: () => dlg.close() }); // default filled primary

  let busy = false;
  const pick = () => {
    if (busy) return;
    openFileChooser(ctx, card, (file) => {
      busy = true;
      upSub.textContent = `${humanSize(file.size)} / 100.00%`;
      upList.innerHTML = '';
      const item = h('div', 'pmd-uploader-item');
      item.append(h('div', 'pmd-uploader-name', file.name), h('div', 'pmd-uploader-meta', `${humanSize(file.size)} / 100.00%`));
      upList.appendChild(item);
      handleUpload(ctx, file, { setProgress, hideProgress, close: () => dlg.close() }).finally(() => { busy = false; });
    });
  };
  // QUploader puts its hidden file <input> inside the "+" (add) button only, so only that button opens the picker;
  // clicking the label text does nothing.
  plus.addEventListener('click', (e) => { e.stopPropagation(); pick(); });
  showDialog(ctx, 'loadCsv', dlg);
  return dlg;
}

// A generic "open file" window standing in for the operating system's file picker (not part of the interface).
function openFileChooser(ctx, anchor, onPick) {
  const host = pageRoot(ctx);
  const files = gatherCsvFiles(ctx);
  const back = h('div', 'pmd-chooser-back');
  const win = h('div', 'pmd-chooser');
  const bar = h('div', 'pmd-chooser-bar');
  bar.append(h('span', 'pmd-chooser-title', 'Open'), h('span', 'pmd-sim-badge', 'SIMULATED'));
  const body = h('div', 'pmd-chooser-body');
  const list = h('div', 'pmd-chooser-list');
  let chosen = null;
  const nameBox = h('div', 'pmd-chooser-name');
  const openBtn = h('button', 'pmd-chooser-btn pmd-chooser-open', 'Open');
  const cancelBtn = h('button', 'pmd-chooser-btn', 'Cancel');
  openBtn.type = cancelBtn.type = 'button';
  openBtn.disabled = true;
  if (!files.length) {
    list.appendChild(h('div', 'pmd-chooser-empty', 'No .csv files in this simulation yet.'));
  }
  for (const f of files) {
    const it = h('div', 'pmd-chooser-item');
    it.append(h('span', 'pmd-chooser-fname', f.name), h('span', 'pmd-chooser-where', f.where), h('span', 'pmd-chooser-size', humanSize(f.size)));
    it.addEventListener('click', () => {
      list.querySelectorAll('.pmd-chooser-item').forEach((x) => x.classList.remove('sel'));
      it.classList.add('sel'); chosen = f; nameBox.textContent = f.name; openBtn.disabled = false;
    });
    it.addEventListener('dblclick', () => { chosen = f; finish(true); });
    list.appendChild(it);
  }
  const foot = h('div', 'pmd-chooser-foot');
  foot.append(nameBox, openBtn, cancelBtn);
  body.append(list, h('div', 'pmd-chooser-note', 'Practice: file sizes and contents come from the simulation (simulated data).'));
  win.append(bar, body, foot);
  back.appendChild(win);
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.appendChild(back);
  const finish = (ok) => {
    back.remove();
    document.removeEventListener('keydown', onKey, true);
    if (ok && chosen) onPick(chosen);
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); finish(false); } };
  document.addEventListener('keydown', onKey, true);
  openBtn.addEventListener('click', () => finish(true));
  cancelBtn.addEventListener('click', () => finish(false));
  back.addEventListener('click', (e) => { if (e.target === back) finish(false); });
  void anchor;
}

// Python's f.readlines() in text mode (universal newlines): one entry per line, '\n' kept.
function readLines(text) {
  const t = text.replace(/\r\n?/g, '\n');
  const out = [];
  let i = 0;
  while (i < t.length) { const j = t.indexOf('\n', i); if (j < 0) { out.push(t.slice(i)); break; } out.push(t.slice(i, j + 1)); i = j + 1; }
  return out;
}
function csvRow(line) { return line.length ? line.split(',') : []; } // OpenEvo files hold no quoted fields
const isHeaderLine = (l) => { const x = l.toLowerCase(); return (x.includes('uptime') || x.includes('unixtime')) && x.includes('od940'); };

// handle_upload (PY L7127-7315)
async function handleUpload(ctx, file, ui) {
  const L = (t) => log(ctx, t);
  try {
    const name = `uploaded_csv_${stamp(new Date(nowMs(ctx)))}.csv`;
    writeFile(ctx, name, file.content);
    const ages = Object.assign({}, (ctx.store && ctx.store.get && ctx.store.get('uploaded_csv_times', null)) || {});
    ages[name] = nowMs(ctx);
    L(`📁 Saved uploaded CSV to: ${name}`);
    // cleanup_old_uploaded_files(): removes copies older than 1 hour
    const dir = (ctx.store && ctx.store.get && ctx.store.get('interfaceDir', null)) || DEFAULT_IFACE_DIR;
    let cleaned = 0;
    const files = Object.assign({}, storeFiles(ctx));
    for (const k of Object.keys(ages)) {
      if (k !== name && nowMs(ctx) - ages[k] > 3600 * 1000) {
        delete ages[k]; delete files[k]; cleaned++;
        L(`🗑️ Cleaned up old uploaded file: ${dir}\\${k}`);
      }
    }
    if (cleaned > 0) L(`🧹 Cleaned up ${cleaned} old uploaded CSV files`);
    if (ctx.store && ctx.store.set) { ctx.store.set('uploaded_csv_times', ages); if (cleaned) ctx.store.set('files', files); }
    L(`📊 Redirecting to CSV viewer for file: ${name}`);
    try {
      const experiments = [];
      ui.setProgress('📊 Reading file...');
      await sleep(ctx, 0.1);
      const all = readLines(file.content);
      const total = all.length;
      L(`📄 File has ${total} total lines`);
      ui.setProgress(`🔍 Scanning ${pyThousands(total)} lines for experiments...`);
      await sleep(ctx, 0.1);
      L('🚀 Using targeted header detection for upload');
      for (let ln = 0; ln < total; ln++) {
        let line = all[ln];
        if (ln % 1000 === 0 && ln > 0) {
          ui.setProgress(`🔍 Scanning... ${pyThousands(ln)} / ${pyThousands(total)} lines (${Math.trunc(100 * ln / total)}%)`);
          await new Promise((r) => setTimeout(r, 0));
        }
        if (!isHeaderLine(line)) continue;
        const stripped = line.trim();
        L(`📄 Found header candidate at line ${ln + 1}: ${stripped.slice(0, 150)}...`);
        L(`📄 Full header columns: ${pyListRepr(stripped.split(','))}`);
        L(`📄 Header column count: ${stripped.split(',').length}`);
        if (ln + 1 < total) {
          let sample = '';
          for (let j = ln + 1; j < total; j++) { if (all[j].trim()) { sample = all[j].trim(); break; } }
          const dataCols = sample.split(',');
          L(`📄 Sample data row: ${sample.slice(0, 150)}...`);
          L(`📄 Data column count: ${dataCols.length}`);
          const hc = stripped.split(',');
          if (dataCols.length > hc.length) {
            L('⚠️ DATA HAS MORE COLUMNS THAN HEADER! Missing columns in header.');
            L(`📄 Extra data columns: ${pyListRepr(dataCols.slice(hc.length))}`);
            if (dataCols.length === hc.length + 1) {
              hc.push('mediaType');
              L(`🔧 FIXED: Added 'mediaType' to header: ${pyListRepr(hc)}`);
              line = hc.join(',');
            }
          }
        }
        const lower = line.toLowerCase();
        const hasTime = ['uptime', 'time', 'timestamp', 'unix'].some((c) => lower.includes(c));
        const hasOd = ['od940', 'od', 'optical', 'density'].some((c) => lower.includes(c));
        if (!(hasTime && hasOd)) continue;
        const header = csvRow(line.trim());
        let count = 0;
        for (let i = ln + 1; i < total; i++) {
          const dl = all[i].trim();
          if (!dl) continue;
          if (isHeaderLine(dl)) break;
          if (dl.includes(',')) count++;
        }
        if (count < 3) continue;
        let timeIdx = null, odIdx = null, mediaIdx = null;
        header.forEach((c, i) => {
          const cl = c.toLowerCase();
          if (['uptime', 'time', 'timestamp', 'unix'].some((t) => cl.includes(t))) timeIdx = i;
          else if (['od940', 'od', 'optical', 'density'].some((t) => cl.includes(t))) odIdx = i;
        });
        for (let i = 0; i < header.length && mediaIdx === null; i++) { const cl = header[i].toLowerCase(); if (cl.includes('mediatype') || cl.includes('media_type') || cl.includes('media type')) mediaIdx = i; }
        for (let i = 0; i < header.length && mediaIdx === null; i++) { if (header[i].toLowerCase().includes('mediatemp')) mediaIdx = i; }
        for (let i = 0; i < header.length && mediaIdx === null; i++) { if (header[i].toLowerCase().includes('media')) mediaIdx = i; }
        experiments.push({ header_line: ln + 1, data_rows: count, time_idx: timeIdx, od_idx: odIdx, media_idx: mediaIdx, has_media_type: mediaIdx !== null, header_columns: header });
        L(`🔍 Found experiment ${experiments.length}: Line ${ln + 1}, ${count} points`);
      }
      if (experiments.length) {
        ui.setProgress(`✅ Found ${experiments.length} experiment(s)!`);
        await sleep(ctx, 0.3);
        L(`✅ Found ${experiments.length} experiments, showing selection dialog`);
        showExperimentSelection(ctx, experiments, all, name);
        emit(ctx, 'if:csvLoaded', { name: file.name, experiments: experiments.length });
      } else {
        ui.hideProgress();
        toast(ctx, '❌ No valid experiments found in this CSV file', 'negative');
        L(`❌ No experiments found in ${name}`);
      }
    } catch (scanError) {
      ui.hideProgress();
      const msg = scanError instanceof PyError ? scanError.message : String(scanError && scanError.message || scanError);
      L(`❌ Error scanning CSV: ${msg}`);
      toast(ctx, `❌ Error reading CSV file: ${msg}`, 'negative');
    }
    ui.hideProgress();
    ui.close();
  } catch (error) {
    // the outer except has no file_dialog.close(): the dialog stays open
    toast(ctx, `❌ Failed to load CSV file: ${error.message}`, 'negative');
    L(`❌ Upload error: ${error.message}`);
  }
}

// show_experiment_selection_dialog (PY L5682-5960): a full-page overlay built in JavaScript, not a NiceGUI dialog.
function showExperimentSelection(ctx, experiments, all, filepath) {
  const L = (t) => log(ctx, t);
  L(`🔍 show_experiment_selection_dialog called with ${experiments.length} experiments`);
  L(`🔍 Filepath: ${filepath}`);
  L(`✅ Processing ${experiments.length} experiment(s) for duration calculation`);
  const host = pageRoot(ctx);
  const overlay = h('div', 'pmd-exp-overlay');
  const content = h('div', 'pmd-exp-content');
  const top = h('div', 'pmd-exp-top');
  const h2 = h('h2', 'pmd-exp-h2', '📊 Select Experiment to Load');
  const close1 = h('button', 'pmd-exp-close', '✕ Close');
  close1.type = 'button';
  top.append(h2, close1);
  const intro = h('p', 'pmd-exp-intro', `Found ${experiments.length} experiments in the CSV file. Click any experiment to open it in a new tab:`);
  const list = h('div', 'pmd-exp-list');
  const bottom = h('div', 'pmd-exp-bottom');
  const close2 = h('button', 'pmd-exp-close2', 'Close Dialog');
  close2.type = 'button';
  bottom.appendChild(close2);
  const note = h('div', 'pmd-practice-note');
  note.style.display = 'none';
  content.append(top, intro, list, bottom, note);
  overlay.appendChild(content);
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.appendChild(overlay);
  const remove = () => { overlay.remove(); emit(ctx, 'if:dialog', { name: 'experimentSelect', open: false }); };
  close1.addEventListener('click', remove);
  close2.addEventListener('click', remove);   // clicking the dark backdrop does nothing (no handler in PY)
  emit(ctx, 'if:dialog', { name: 'experimentSelect', open: true });

  L(`🔍 About to start duration calculations for ${experiments.length} experiments`);
  const getline = (n) => (n >= 1 && n <= all.length ? all[n - 1] : ''); // linecache.getline, 1-based
  experiments.forEach((exp, i) => {
    L(`🔍 Starting duration calculation for experiment ${i + 1}`);
    let duration;
    try {
      const header = csvRow(getline(exp.header_line).trim());
      if (header.length > 0 && header[0].includes('unixTime')) {
        L(`🔍 Using unixTime (index 0) for duration calculation instead of ${header[exp.time_idx]} (index ${exp.time_idx})`);
      }
      const firstIdx = exp.header_line + 1;
      const lastIdx = exp.header_line + exp.data_rows;
      let first = null, last = null;
      const unixIdx = header.indexOf('unixTime') >= 0 ? header.indexOf('unixTime') : null;
      if (unixIdx !== null) {
        try { const r = csvRow(getline(firstIdx).trim()); if (r.length > unixIdx) first = pyFloatFromStr(r[unixIdx]); }
        catch (e) { L(`⚠️ Could not parse first timestamp for exp ${i + 1}: ${e.message}`); first = null; }
        try { const r = csvRow(getline(lastIdx).trim()); if (r.length > unixIdx) last = pyFloatFromStr(r[unixIdx]); }
        catch (e) { L(`⚠️ Could not parse last timestamp for exp ${i + 1}: ${e.message}`); last = null; }
      }
      let total = null;
      if (first !== null && last !== null) {
        L(`🔍 Exp ${i + 1}: first_timestamp=${pyFloatRepr(first)}, last_timestamp=${pyFloatRepr(last)}`);
        const isMs = first > 1000000000000;
        const n = exp.data_rows;
        const sampleCount = Math.min(5000, n);
        const step = Math.max(1, Math.floor(n / sampleCount));
        const ts = [];
        try {
          for (let s = 0; s < n; s += step) {
            const t = getline(firstIdx + s);
            if (t.trim()) {
              const r = csvRow(t.trim());
              if (r.length > unixIdx) { let v = pyFloatFromStr(r[unixIdx]); if (isMs) v = v / 1000.0; ts.push(v); }
            }
          }
        } catch (e) { L(`⚠️ Exp ${i + 1}: Error sampling timestamps: ${e.message}`); }
        if (ts.length >= 2) {
          total = 0.0;
          let jumps = 0;
          for (let j = 1; j < ts.length; j++) {
            const diff = ts[j] - ts[j - 1];
            if (diff > 0) total += diff;
            else { jumps++; L(`🔍 Exp ${i + 1}: Time jump detected at sample ${j}: ${pyFixed(ts[j - 1], 0)} -> ${pyFixed(ts[j], 0)}`); }
          }
          if (jumps > 0) L(`🔍 Exp ${i + 1}: Found ${jumps} time jump(s), corrected duration: ${pyFixed(total, 1)}s`);
        } else {
          total = isMs ? (last - first) / 1000.0 : Math.max(0, last - first);
        }
        L(`🔍 Exp ${i + 1}: Duration from unixTime -> ${pyFixed(total / 3600.0, 4)}h (${pyFixed(total, 1)}s)`);
      }
      if (total !== null && total > 0) duration = total / 3600.0;
      else {
        const avg = 10.0;                                                 // "Typical OpenEvo interval" (PY L5862)
        duration = (exp.data_rows * avg) / 3600.0;
        L(`🔍 Exp ${i + 1}: Fallback duration calc: ${pyFixed(avg, 2)}s * ${exp.data_rows} rows -> ${pyFixed(duration, 2)}h`);
      }
    } catch (e) {
      duration = 0.0;
      L(`❌ Exp ${i + 1}: Duration calculation failed: ${e.message}`);
    }
    const durStr = duration < 1.0 ? `~${pyFixed(duration * 60, 0)} min` : `~${pyFixed(duration, 1)}h`;
    const colsInfo = 'Time, OD' + (exp.has_media_type ? ', mediaType' : '');  // time/od name keys are never set
    const card = h('div', 'pmd-exp-card');
    const inner = h('div', 'pmd-exp-inner');
    inner.append(
      h('div', 'pmd-exp-title', `Experiment ${i + 1}`),
      h('div', 'pmd-exp-line', `📍 Line ${exp.header_line}`),
      h('div', 'pmd-exp-line', `📊 ${exp.data_rows} points`),
    );
    const dur = h('div', 'pmd-exp-dur', `⏱️ ${durStr} `);
    dur.title = 'Estimate only - actual duration calculated after loading';
    dur.appendChild(h('span', 'pmd-exp-est', '(est.)'));
    const colsEl = h('div', 'pmd-exp-cols', `📋 ${colsInfo}`);
    const open = h('button', 'pmd-exp-open', 'Open in New Tab');
    open.type = 'button';
    open.addEventListener('click', () => {
      // The real button posts to /load_experiment_data and opens the CSV viewer in a new browser window
      // (PY L5930-5971). That viewer is outside this practice.
      note.textContent = `Practice note: the real interface now opens "OpenEvo Experiment ${i + 1} - ${exp.data_rows} points" in a new browser tab. The CSV viewer is not part of this practice.`;
      note.style.display = '';
      emit(ctx, 'if:openExperiment', { index: i, points: exp.data_rows });
    });
    inner.append(dur, colsEl, open);
    card.appendChild(inner);
    list.appendChild(card);
  });
}

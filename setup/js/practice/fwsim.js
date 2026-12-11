// fwsim.js - simulator of the OpenEvo V1 firmware (2026-06-04_OpenEvo_Firmware_V1.ino, V1.1 release).
//
// Pure JavaScript: no DOM, no three.js. Importable from node and from the browser.
//
// How it works
// - Every firmware routine is a generator. `yield ms` is the firmware's delay(ms): while a routine is
//   blocked in a delay nothing else runs, so serial input is only read where loop() reads it (one
//   command per loop() pass, at the top of the pass, exactly like the .ino).
// - fw.tick(dtSeconds) advances simulated time and resumes the firmware whenever its delay has elapsed.
// - Strings printed on Serial and drawn on the 20x4 LCD are copied from the .ino. Numbers are printed
//   with the Arduino Print::printFloat algorithm in 32-bit float arithmetic (an AVR double is 32 bits),
//   so "0.8" prints as the board prints it.
// - The LCD is an HD44780 DDRAM model (row offsets 0x00/0x40/0x14/0x54), so text longer than 20
//   characters wraps the way the hardware does.
//
// Anything that is not in the OpenEvo documents is marked "SIMULATED:" and listed in SIMULATED_VALUES
// so the practice UI can say it is simulated.

export const V1_SKETCH = '2026-06-04_OpenEvo_Firmware_V1.ino';

// ---------------------------------------------------------------------------------------------------
// SIMULATED values. None of these numbers is given by the OpenEvo documents.
// ---------------------------------------------------------------------------------------------------
export const SIM = Object.freeze({
  BOOTLOADER_MS: 1000,   // SIMULATED: time from reset to setup(). The Mega bootloader wait is not in the documents
                         //            (the interface waits 3 s "for Arduino to reset", so boot must end before that).
  HW_INIT_MS: 300,       // SIMULATED: time spent in initializeHardware() while the LCD shows "Initializing...".
  SD_INIT_MS: 150,       // SIMULATED: time of one SD.begin() call, with or without a card (SD library timing, not in
                         //            the documents). INIT_SD_CARD with no card then blocks 5 x 150 + 4 x 1000 ms.
  CONFIG_LOAD_MS: 150,   // SIMULATED: time to read config.txt / cycler.csv / OEVO.csv at boot.
  LOOP_PASS_MS: 2,       // SIMULATED: overhead of one loop() pass (I2C motor/LED writes; not in the documents).
  TSL_READ_MS: 120,      // SIMULATED: duration of tsl.getFullLuminosity() at the 100 ms integration time the firmware
                         //            sets (Adafruit TSL2591 library waits 120 ms per read; library not in the project files).
  BUTTON_HOLD_MS: 150,   // SIMULATED: how long a finger holds a faceplate button for fw.button().
  AMBIENT_C: 22,         // SIMULATED: room temperature when the 3D world gives none.
  IR_BLANK: 25000,       // SIMULATED: IR reading with no liquid in the light path. Uses the firmware's own unused
                         //            constant `IRblank = 25000` ("IR BLANK/ZERO DEFAULT", F:277).
  IR_POINTS: [[0, 13825], [1, 5496], [2.5, 3000], [5, 1224]],
                         // SIMULATED: IR for a sample of a given OD600 = the interface's default calibration points
                         //            (I:192-233: 13825/0, 5496/1, 3000/2.5, 1224/5), 1/IR interpolated linearly in OD.
  IR_REF_LED: 500,       // SIMULATED: those points are taken to be at the default OD940 LED brightness 500 (F:123);
                         //            the IR reading scales linearly with the brightness, capped at the 16-bit sensor maximum.
  IR_NOISE: 0.002,       // SIMULATED: +-0.2 % reading jitter (fw option noise:false turns it off).
  PUMP_ML_PER_S: 1.0,    // SIMULATED: flow while a pump motor runs = the firmware's own assumption of 0.1 mL per
                         //            100 ms pulse (volumePerDispensation, F:236). Real flow depends on tubing and on how
                         //            the motor library treats the speed value (UNKNOWN, see firmware_facts A9).
  VIAL_DEFAULT_ML: 40,   // SIMULATED: liquid in a filled vial = the firmware's default fill (400 x 0.1 mL, F:264).
  VIAL_BEAM_MIN_ML: 5,   // SIMULATED: below this volume the light path is treated as empty.
  PLATE_RISE_C: 60,      // SIMULATED: heater plate temperature rise above room at heater PWM 255.
  PLATE_TAU_S: 90,       // SIMULATED: heater plate time constant (first-order).
  MEDIA_COUPLING: 0.55,  // SIMULATED: media settles at room + 0.55 x (plate - room).
  MEDIA_TAU_S: 600,      // SIMULATED: media time constant (first-order).
  LED_AVG_TAU_S: 0.3,    // SIMULATED: smoothing time for outputs.ledsAvg (how bright an LED looks to the eye; display only).
});

export const SIMULATED_VALUES = Object.freeze([
  { key: 'boot timing', value: `${SIM.BOOTLOADER_MS + SIM.HW_INIT_MS + SIM.SD_INIT_MS + SIM.CONFIG_LOAD_MS} ms from reset to the Welcome screen`, why: 'Boot durations are not in the documents.' },
  { key: 'IR reading', value: 'from the sample OD600 through the interface default calibration points 13825/0, 5496/1, 3000/2.5, 1224/5 (LED 500)', why: 'Real readings depend on the sensor and sample.' },
  { key: 'IR with no liquid', value: String(SIM.IR_BLANK), why: "The firmware's unused IRblank constant." },
  { key: 'temperatures', value: `room ${SIM.AMBIENT_C} C; heater plate and media follow a first-order model`, why: 'Thermal behaviour is not in the documents. The displayed value uses the firmware thermistor maths (B 3380, 10k).' },
  { key: 'pump flow', value: '0.1 mL per 100 ms pulse', why: "The firmware's own volumePerDispensation; real flow is measured during pump calibration." },
  { key: 'thermistor ADC', value: 'whole-number readings 0-1023 (the firmware reads int raw), so the displayed temperature moves in about 0.1 C steps', why: 'ADC rounding is hardware detail, not in the documents.' },
  { key: 'SD.begin() time', value: `${SIM.SD_INIT_MS} ms per attempt; INIT_SD_CARD with no card blocks about ${(5 * SIM.SD_INIT_MS + 4000) / 1000} s`, why: 'SD library timing, not in the project files.' },
  { key: 'TSL2591 read time', value: `${SIM.TSL_READ_MS} ms per OD reading`, why: 'Sensor library timing, not in the project files.' },
  { key: 'loop timing', value: `${SIM.LOOP_PASS_MS} ms per loop() pass`, why: 'Processor timing is not in the documents.' },
  { key: 'serial and LCD transfer time', value: 'not modelled (0 ms)', why: 'UNKNOWN in the documents; only the firmware delay() calls take time.' },
  { key: 'LED glow', value: `outputs.ledsAvg = LED driver levels averaged over about ${SIM.LED_AVG_TAU_S} s`, why: 'The firmware turns stimulation LEDs off during every OD reading; how lit they look depends on real loop timing.' },
  { key: 'IR scaling and noise', value: `IR proportional to the OD940 LED brightness (the points above are taken at ${SIM.IR_REF_LED}), capped at 65535, +-${SIM.IR_NOISE * 100} % jitter`, why: 'Sensor response is not in the documents.' },
  { key: 'vial volume', value: `${SIM.VIAL_DEFAULT_ML} mL when filled; below ${SIM.VIAL_BEAM_MIN_ML} mL the light path counts as empty; pumps 1-3 add and pump 4 removes 0.1 mL per pulse`, why: 'Vessel geometry and real pump flow are not in the documents.' },
  { key: 'culture growth', value: 'logistic growth from the given doubling time and maximum OD (only when the 3D world asks for it)', why: 'Organism growth is not in the documents.' },
  { key: 'room temperature from the RTC', value: 'the DS3231 reports room temperature in 0.25 C steps', why: 'Not in the documents.' },
  { key: 'RTC after a coin-cell loss', value: "set to the computer's local time at upload (__DATE__ __TIME__)", why: 'The upload time depends on when the learner uploads.' },
  { key: 'button press', value: `${SIM.BUTTON_HOLD_MS} ms per press`, why: 'How long a finger holds a button is not in the documents.' },
  { key: 'LCD at power-up', value: 'backlight on, screen blank until setup() writes to it', why: 'LCD module behaviour is not in the documents.' },
  { key: 'SD and serial library details', value: 'SD file names are 8.3 (so "._sdtest" cannot be created); SD.begin() fails with no card and works again once a card is in; serial input that arrives while the firmware is busy waits and is not lost', why: 'The SD library and the Arduino serial buffer are not in the project files (UNKNOWN in the specs).' },
]);

// ---------------------------------------------------------------------------------------------------
// Arduino / AVR arithmetic helpers
// ---------------------------------------------------------------------------------------------------
const f32 = Math.fround;
const i16 = (x) => (Math.trunc(x) << 16) >> 16;         // AVR int is 16 bits (Arduino Mega 2560, requirements.txt)
const u32 = (x) => Math.trunc(x) >>> 0;                 // unsigned long
const HIGH = 1, LOW = 0;
const WS = ' \t\n\v\f\r';

// C integer division (truncates toward zero). Division by zero only happens with a hand-edited cycler.csv
// (cyclesPerLEDChange=0); the AVR runtime result is not documented, -1 is used.
function idiv(a, b) { return b === 0 ? -1 : Math.trunc(a / b); }

// Arduino AVR core map(): long arithmetic, integer division.
function amap(x, inMin, inMax, outMin, outMax) {
  return Math.trunc(((Math.trunc(x) - inMin) * (outMax - outMin)) / (inMax - inMin)) + outMin;
}

// Arduino Print::printFloat, in 32-bit float arithmetic.
export function printFloat(number, digits = 2) {
  number = f32(number);
  if (Number.isNaN(number)) return 'nan';
  if (!Number.isFinite(number)) return 'inf';
  if (number > 4294967040.0) return 'ovf';
  if (number < -4294967040.0) return 'ovf';
  let s = '';
  if (number < 0.0) { s = '-'; number = f32(-number); }
  let rounding = f32(0.5);
  for (let i = 0; i < digits; ++i) rounding = f32(rounding / 10.0);
  number = f32(number + rounding);
  const intPart = Math.floor(number) >>> 0;
  let remainder = f32(number - f32(intPart));
  s += String(intPart);
  if (digits > 0) s += '.';
  while (digits-- > 0) {
    remainder = f32(remainder * 10.0);
    const toPrint = Math.floor(remainder);
    s += String(toPrint);
    remainder = f32(remainder - toPrint);
  }
  return s;
}
const pf = printFloat;

// avr-libc atoi(): leading white space, sign, digits; the result is a 16-bit int.
export function atoi(s) {
  let i = 0;
  while (i < s.length && WS.includes(s[i])) i++;
  let neg = false;
  if (s[i] === '+' || s[i] === '-') { neg = s[i] === '-'; i++; }
  let v = 0;
  while (i < s.length && s[i] >= '0' && s[i] <= '9') { v = (v * 10 + (s.charCodeAt(i) - 48)) & 0xffff; i++; }
  if (neg) v = (-v) & 0xffff;
  return i16(v);
}

// atof()/strtod(): longest valid prefix, result is a 32-bit float.
export function atof(s) {
  const m = /^[ \t\n\v\f\r]*([+-]?)(?:(inf(?:inity)?)|(nan)|((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?))/i.exec(s);
  if (!m) return 0;
  let v = m[2] ? Infinity : m[3] ? NaN : parseFloat(m[4]);
  if (m[1] === '-') v = -v;
  return f32(v);
}

// strtoul(s, NULL, 10) on a 32-bit unsigned long.
function strtoul(s) {
  let i = 0;
  while (i < s.length && WS.includes(s[i])) i++;
  let neg = false;
  if (s[i] === '+' || s[i] === '-') { neg = s[i] === '-'; i++; }
  let v = 0, over = false;
  while (i < s.length && s[i] >= '0' && s[i] <= '9') { v = v * 10 + (s.charCodeAt(i) - 48); if (v > 0xffffffff) over = true; i++; }
  if (over) return 0xffffffff;
  return neg ? u32(0x100000000 - v) : v;
}

function trimRight(s) {           // the .ino trims trailing ' ' and '\r' only
  let n = s.length;
  while (n > 0 && (s[n - 1] === ' ' || s[n - 1] === '\r')) n--;
  return s.slice(0, n);
}

// Arduino SD library file names are 8.3 (SdFile::make83Name). SIMULATED rule from the library, not the project files.
function valid83(name) {
  let n = 7, i = 0, first = ' ';
  for (const ch of name) {
    const c = ch.charCodeAt(0);
    if (ch === '.') { if (n === 10) return false; n = 10; i = 8; continue; }
    if ('|<>^+=?/[];,*"\\'.includes(ch)) return false;
    if (i > n || c < 0x21 || c > 0x7e) return false;
    if (i === 0) first = ch;
    i++;
  }
  return first !== ' ';
}

// A read-only File for parsing card files the way the .ino does (Stream::readBytesUntil semantics).
function makeReader(text) {
  return {
    pos: 0,
    size() { return text.length; },
    available() { return this.pos < text.length; },
    seek(p) { this.pos = Math.max(0, Math.min(p, text.length)); },
    readBytesUntil(term, len) {
      let s = '';
      while (s.length < len) {
        if (this.pos >= text.length) break;
        const c = text[this.pos++];
        if (c === term) break;
        s += c;
      }
      return s;
    },
  };
}

// RTClib DateTime(uint32_t t) and unixtime().
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function dateTimeFromUnix(t) {
  let tt = u32(t - 946684800);
  const ss = tt % 60; tt = Math.floor(tt / 60);
  const mm = tt % 60; tt = Math.floor(tt / 60);
  const hh = tt % 24;
  let days = Math.floor(tt / 24) & 0xffff;
  let yOff = 0, leap = 0;
  for (yOff = 0; ; ++yOff) {
    leap = yOff % 4 === 0 ? 1 : 0;
    if (days < 365 + leap) break;
    days -= 365 + leap;
  }
  let m = 1;
  for (m = 1; m < 12; ++m) {
    let dpm = DAYS_IN_MONTH[m - 1];
    if (leap && m === 2) ++dpm;
    if (days < dpm) break;
    days -= dpm;
  }
  const d = days + 1;
  let dd = d;
  for (let i = 1; i < m; ++i) dd += DAYS_IN_MONTH[i - 1];
  if (m > 2 && yOff % 4 === 0) ++dd;
  dd = (dd + 365 * yOff + Math.floor((yOff + 3) / 4) - 1) & 0xffff;
  const unixtime = u32(((dd * 24 + hh) * 60 + mm) * 60 + ss + 946684800);
  return { year: 2000 + yOff, month: m, day: d, hour: hh, minute: mm, second: ss, unixtime };
}
function rtcLine(prefix, dt) {
  return `${prefix}${dt.unixtime} (${dt.year}/${dt.month}/${dt.day} ${dt.hour}:${dt.minute}:${dt.second})`;
}

// HD44780 20x4 with the LiquidCrystal_I2C row offsets.
class LCD {
  constructor() { this.ram = new Array(128).fill(' '); this.ac = 0; }
  clear() { this.ram.fill(' '); this.ac = 0; }
  begin() { this.clear(); }
  setCursor(col, row) {
    const off = [0x00, 0x40, 0x14, 0x54];
    if (row > 4) row = 3;
    this.ac = (col + off[row]) & 0x7f;
  }
  write(ch) {
    this.ram[this.ac] = ch;
    this.ac = this.ac === 0x27 ? 0x40 : this.ac === 0x67 ? 0x00 : (this.ac + 1) & 0x7f;
  }
  print(s) { for (const ch of String(s)) this.write(ch); }
  rows() { return [0x00, 0x40, 0x14, 0x54].map((o) => this.ram.slice(o, o + 20).join('')); }
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// SIMULATED: IR (before LED scaling) for a sample of the given OD600.
export function irForOd(od) {
  const P = SIM.IR_POINTS;
  let k = 0;
  if (od > P[0][0]) {
    k = P.length - 2;
    for (let j = 0; j < P.length - 1; j++) if (od <= P[j + 1][0]) { k = j; break; }
  }
  const [o0, r0] = P[k], [o1, r1] = P[k + 1];
  const inv = 1 / r0 + ((od - o0) * (1 / r1 - 1 / r0)) / (o1 - o0);
  return inv > 0 ? 1 / inv : 65535;
}

const OEVO_HEADER = 'unixTime,upTime,OD940,infraredReading,ambientTemp,mediaTemp,heaterPlateTemp,totalCycleCount,currentCycle,currentStep,mediaType,Dilution_Event,LED_Channel,LED_Percent';
const CYCLER_HEADER = 'stepNumber,mediaType,stimulationLEDNumber,stimulationLEDintensity,cyclesPerLEDChange';
const IDLE = Symbol('idle');
const RETURN = Symbol('return');
const BUTTONS = ['UP', 'SEL', 'DOWN'];

// Global variables as initialised at program start (F:118-312). A reset re-creates them.
function freshGlobals() {
  return {
    incubationSetpointTemp: f32(30.0), motorStirringSpeed: 90, OD940LEDBrightness: 500,
    pumpOneSpeed: 1161, pumpTwoSpeed: 1162, pumpThreeSpeed: 1162, pumpFourSpeed: 1161,
    irLower: 13825, odLower: f32(0.0), irMidLow: 5496, odMidLow: f32(1.0),
    irMidHigh: 2430, odMidHigh: f32(4.0), irUpper: 1224, odUpper: f32(5.0),
    inverseA: f32(0), inverseB: f32(0), useInverse: false,
    isPaused: false, isRunning: false, dilutionEventFlag: false, dilutionEventForSD: false, savedPeakOD: f32(0),
    lastButtonUPState: HIGH, lastButtonSELState: HIGH, lastButtonDOWNState: HIGH, lastButtonTime: 0,
    programStartTime: 0, currentOD940: f32(0), mediaTemp: f32(0), heaterPlateTemp: f32(0), ambientTemp: f32(0), outputPWM: f32(0),
    currentCycle: 1, currentStep: 1, currentMediaType: 'NEUTRAL',
    cyclesPerLEDChange: 1, currentLEDBrightness: 0, currentLEDState: false, currentLEDPin: 1,
    ledCalibrationMode: false, calibrationLEDChannel: 0, calibrationLEDBrightness: 0,
    ledCalibration: Array.from({ length: 6 }, () => ({ intensity: f32(0), wavelength: 0 })),
    stepProgram: Array.from({ length: 15 }, () => ({ mediaType: '', ledBrightness: 0, temperature: f32(0) })),
    totalProgramSteps: 3,
    volumePerDispensation: f32(0.1),
    watchdogActive: false, preMediaChangeOD: f32(0), mediaChangeStartTime: 0, watchdogTriggerTime: 0,
    mediaChangeInProgress: false, lastMediaChangeTime: 0,
    stirringRampUpActive: false, stirringRampStartTime: 0,
    sdCardAvailable: false, showingSDError: false, forceLCDUpdate: false,
    dataFileOpen: false, sdFileName: 'OEVO.csv', sdHeaderWritten: false,
    max_dispensations: 400, calibrationSet: false, dynamicThreshold: f32(5.5),
    IR: 0, previousMillis: 0, previousSDLogMillis: 0,
    odSum: f32(0), tempSum: f32(0), irSum: 0, dataPointCount: 0,
    machineState: -1, // StateMachine: -1 none, 0 stateMenu, 1 stateStandby
    // function-local statics
    s_menuDisplayed: false, s_lastSDCheck: 0, s_lastLCDUpdate: 0, s_lastLCDDebug: 0, s_lastTempDebug: 0, s_lastFlush: 0,
    pid: null, mediaSmooth: null, plateSmooth: null,
  };
}

function initializeDefaultProgramOn(G) {
  G.totalProgramSteps = 3;
  G.cyclesPerLEDChange = 1;
  Object.assign(G.stepProgram[0], { mediaType: 'NEUTRAL', ledBrightness: 0, temperature: f32(30.0) });
  Object.assign(G.stepProgram[1], { mediaType: 'POSITIVE', ledBrightness: 0, temperature: f32(30.0) });
  Object.assign(G.stepProgram[2], { mediaType: 'NEGATIVE', ledBrightness: 0, temperature: f32(30.0) });
}

// preset() config keys: firmware variable names, or the interface's config_data names (the interface sends
// SET_CALIBRATION_POINT_1..4 with ir_low/od_low, ir_mid1/od_mid1, ir_mid2/od_mid2, ir_high/od_high; config.md 7.2).
const PRESET_ALIASES = {
  temperature: 'incubationSetpointTemp', stirring_speed: 'motorStirringSpeed', led_brightness: 'OD940LEDBrightness',
  threshold: 'dynamicThreshold', max_dispensations: 'max_dispensations', maxDispensations: 'max_dispensations',
  ir_low: 'irLower', od_low: 'odLower', ir_mid1: 'irMidLow', od_mid1: 'odMidLow',
  ir_mid2: 'irMidHigh', od_mid2: 'odMidHigh', ir_high: 'irUpper', od_high: 'odUpper',
  cycles_per_led: 'cyclesPerLEDChange', cyclesPerLED: 'cyclesPerLEDChange',
};
const PRESET_FLOATS = new Set(['incubationSetpointTemp', 'dynamicThreshold', 'odLower', 'odMidLow', 'odMidHigh', 'odUpper', 'inverseA', 'inverseB']);
const PRESET_INTS = new Set(['OD940LEDBrightness', 'motorStirringSpeed', 'max_dispensations', 'irLower', 'irMidLow', 'irMidHigh', 'irUpper',
  'cyclesPerLEDChange', 'pumpOneSpeed', 'pumpTwoSpeed', 'pumpThreeSpeed', 'pumpFourSpeed']);
function applyPresetConfig(T, c) {
  for (const [k, v] of Object.entries(c || {})) {
    if (v === undefined || v === null) continue;
    if ((k === 'pumpSpeeds' || k === 'pump_speeds') && Array.isArray(v)) {
      ['pumpOneSpeed', 'pumpTwoSpeed', 'pumpThreeSpeed', 'pumpFourSpeed'].forEach((n, i) => { if (Number.isFinite(+v[i])) T[n] = i16(+v[i]); });
      continue;
    }
    const key = PRESET_ALIASES[k] || k;
    if (key === 'useInverse') T.useInverse = !!v;
    else if (PRESET_FLOATS.has(key) && Number.isFinite(+v)) T[key] = f32(+v);
    else if (PRESET_INTS.has(key) && Number.isFinite(+v)) T[key] = i16(+v);
  }
}

// config.txt exactly as saveConfigToSD() writes it (println = CR LF).
function configTextOf(G) {
  const L = [
    'incubationSetpointTemp=' + pf(G.incubationSetpointTemp, 2),
    'OD940LEDBrightness=' + G.OD940LEDBrightness,
    'motorStirringSpeed=' + G.motorStirringSpeed,
    'pumpOneSpeed=' + G.pumpOneSpeed,
    'pumpTwoSpeed=' + G.pumpTwoSpeed,
    'pumpThreeSpeed=' + G.pumpThreeSpeed,
    'pumpFourSpeed=' + G.pumpFourSpeed,
    'threshold=' + pf(G.dynamicThreshold, 2),
    'cyclesPerLEDChange=' + G.cyclesPerLEDChange,
    'maxDispensations=' + G.max_dispensations,
    'irLower=' + G.irLower,
    'odLower=' + pf(G.odLower, 3),
    'irMidLow=' + G.irMidLow,
    'odMidLow=' + pf(G.odMidLow, 3),
    'irMidHigh=' + G.irMidHigh,
    'odMidHigh=' + pf(G.odMidHigh, 3),
    'irUpper=' + G.irUpper,
    'odUpper=' + pf(G.odUpper, 3),
    'inverseA=' + pf(G.inverseA, 6),
    'inverseB=' + pf(G.inverseB, 6),
    'useInverse=' + (G.useInverse ? 'true' : 'false'),
    'END',
  ];
  return L.map((s) => s + '\r\n').join('');
}

// cycler.csv exactly as saveCyclerToSD() writes it.
function cyclerTextOf(G) {
  let s = CYCLER_HEADER + '\r\n';
  for (let i = 0; i < G.totalProgramSteps; i++) {
    const st = G.stepProgram[i];
    const ledNumber = st.ledBrightness > 0 ? 1 : 0;
    const ledIntensity = i16(amap(st.ledBrightness, 0, 4095, 0, 255));
    s += `${i + 1},${st.mediaType},${ledNumber},${ledIntensity},${G.cyclesPerLEDChange}\r\n`;
  }
  return s;
}

// ===================================================================================================
// createFirmware
// ===================================================================================================
/**
 * @param {{bus?: {emit:Function}, now?: () => number, options?: object}} [o]
 *   now: optional ms clock. Without it the simulation keeps its own clock, advanced only by fw.tick().
 *   options: { noise:true, seed, rxBufferBytes:Infinity, sdBeginWithoutCard:false, sd83Names:true, adcInteger:true,
 *              wallClock:()=>Date.now(), tzOffsetMin:()=>new Date().getTimezoneOffset() }
 *   outputs.leds[] is the LED driver's instantaneous level; outputs.ledsAvg[] is the same averaged over
 *   SIM.LED_AVG_TAU_S for drawing glows (each OD reading switches the stimulation LEDs off, F:2397-2423).
 */
export function createFirmware({ bus = null, now = null, options = {} } = {}) {
  const opt = Object.assign({
    noise: true,
    seed: 20260604,
    rxBufferBytes: Infinity,       // UNKNOWN (connect_run UNKNOWN 15): default keeps every byte (delayed, not lost).
    sdBeginWithoutCard: false,     // UNKNOWN 16/19: whether SD.begin() succeeds with no card. Default: it fails ("Init").
    sd83Names: true,               // SD library 8.3 file-name rule.
    wallClock: () => Date.now(),   // real UTC time in ms (compile time, rtcSynced presets)
    tzOffsetMin: () => new Date().getTimezoneOffset(),
    adcInteger: true,              // thermistor ADC values are whole numbers, as `int raw` in F:72 (false: exact inverse)
  }, options);
  const rand = mulberry32(opt.seed);

  // ---------------- inputs from the 3D world ----------------
  const inputs = {
    usb: false, power12v: false, sd: false, ambientC: SIM.AMBIENT_C,
    pumpsToVial: true,            // pumps 1-3 feed the vial and pump 4 empties it (false: e.g. calibration rig)
    pumpFlow: [1, 1, 1, 1],       // SIMULATED flow factors per pump (1 = 0.1 mL per pulse)
    growth: null,                 // SIMULATED { doublingMinutes, maxOd } or null
    thermistors: { media: true, plate: true },
  };
  const vial = { present: false, liquid: 'none', od: 0, volumeMl: 0 };
  const lastVialIn = {};

  // ---------------- time ----------------
  let clockOffset = 0;
  let simNow = now ? now() : 0;
  const phys = { t: simNow, mediaC: SIM.AMBIENT_C, plateC: SIM.AMBIENT_C };

  // ---------------- hardware ----------------
  const hw = {
    lcd: new LCD(), backlight: false,
    motors: [null, ...[1, 2, 3, 4].map(() => ({ dir: 'RELEASE', speed: 0 }))],
    stirPwm: 0, heaterPwm: 0, heaterOn: false,
    tlcBuf: new Array(24).fill(0), tlc: new Array(24).fill(0),
    // Time-averaged PWM of channels 0-15 for drawing glows: calculateOD940() (F:2385-2425) switches every stimulation
    // LED off for each ~135 ms reading and restores it afterwards, so the instantaneous value flickers.
    tlcAvg: new Array(16).fill(0),
    pulses: [0, 0, 0, 0, 0], pumpMl: [0, 0, 0, 0, 0],
  };
  const btn = { UP: { until: -1, held: false }, SEL: { until: -1, held: false }, DOWN: { until: -1, held: false } };
  const card = { files: {}, session: 0 };
  const sdLib = { begun: false, session: -1 };
  const rtc = { osf: true, epochBase: 946684800, simBase: simNow, compileEpoch: null };

  // ---------------- firmware runtime ----------------
  let flashed = false;
  let gen = null;
  let wakeAt = Infinity;
  let phase = 'off';            // off | unflashed | bootloader | setup | loop
  let bootAt = 0;
  let rxAccept = false;
  let rx = '';
  let passCount = 0;
  let blocked = null;
  let muted = false;
  let lineBuf = '';
  let g = null;
  const lineListeners = new Set();
  const log = [];
  const last = { lcd: '', outputs: '', state: '' };

  const isPowered = () => inputs.usb || inputs.power12v;
  const millis = () => u32(Math.floor(simNow - bootAt));
  const emit = (type, data) => { if (bus && !muted) { try { bus.emit(type, data); } catch (e) { /* listener error */ } } };

  // ---------------- Serial ----------------
  function emitLine(text) {
    log.push({ t: simNow, text });
    if (log.length > 4000) log.splice(0, log.length - 4000);
    if (muted) return;
    for (const cb of [...lineListeners]) { try { cb(text); } catch (e) { /* listener error */ } }
    emit('fw:line', { text, t: simNow });
  }
  function out(s) { lineBuf += s; }
  function outln(s = '') { lineBuf += s; const line = lineBuf; lineBuf = ''; emitLine(line); }

  // ---------------- hardware primitives ----------------
  const lcd = {
    begin() { hw.lcd.begin(); },
    clear() { hw.lcd.clear(); },
    setCursor(c, r) { hw.lcd.setCursor(c, r); },
    print(s) { hw.lcd.print(s); },
  };
  function heaterOFF() { hw.heaterPwm = 0; hw.heaterOn = false; }
  function heaterWrite(pwm) { hw.heaterPwm = Math.max(0, Math.min(255, Math.trunc(pwm))); hw.heaterOn = true; }
  function heaterPinsOff() { hw.heaterPwm = 0; hw.heaterOn = false; }
  function stirringON() { hw.stirPwm = g.motorStirringSpeed; }
  function stirringOFF() { hw.stirPwm = 0; }
  function motorRun(n, dir) { hw.motors[n].dir = dir; if (dir === 'BACKWARD') hw.pulses[n]++; }
  function motorSetSpeed(n, s) { hw.motors[n].speed = s; }
  function allPumpsStop() { for (let n = 1; n <= 4; n++) hw.motors[n].dir = 'RELEASE'; }
  // Adafruit_TLC5947::setPWM(uint16_t chan, uint16_t pwm): the int argument becomes a uint16_t (a negative int wraps to
  // 32768..65535) and anything above 4095 is set to 4095.
  function tlcSet(ch, v) { if (ch >= 0 && ch < 24) { const u = Math.trunc(v) & 0xffff; hw.tlcBuf[ch] = u > 4095 ? 4095 : u; } }
  function tlcWrite() { hw.tlc = hw.tlcBuf.slice(); }
  function pumpSpeedOf(n) { return [0, g.pumpOneSpeed, g.pumpTwoSpeed, g.pumpThreeSpeed, g.pumpFourSpeed][n]; }
  function digitalRead(name) {
    const b = btn[name];
    return b.held || simNow < b.until ? LOW : HIGH;
  }

  // ---------------- sensors (SIMULATED physics behind the firmware maths) ----------------
  function thermistorRaw(tempC, connected) {
    if (!connected) return 1023;                         // open thermistor: pin pulled up (divider maths, F:76)
    const T = tempC + 273.15;
    const R = 10000 * Math.exp(3380 * (1 / T - 1 / 298.15));
    const raw = 1023 / (1 + 10000 / R);                  // inverse of F:76 (thermistor on the low side)
    // The firmware reads `int raw = analogRead(_pin)` (F:72): the 10-bit ADC gives whole numbers, so the displayed
    // temperature is the nearest value the ADC can represent (about 0.1 C steps near 30 C).
    // SIMULATED: nearest-integer conversion (the ADC's own rounding is hardware detail, not in the documents).
    return opt.adcInteger ? Math.max(0, Math.min(1023, Math.round(raw))) : raw;
  }
  function readCelsiusFromRaw(raw) {                     // NTC_Thermistor::readCelsius (F:71-88)
    if (raw === 0 || raw === 1023) return f32(-273.15);
    const resistance = f32(10000 / f32(f32(1023.0 / raw) - 1.0));   // AVR double = float32: each operation rounds
    let st = f32(resistance / 10000);
    st = f32(Math.log(st));
    st = f32(st / 3380);
    st = f32(st + f32(1.0 / f32(25 + 273.15)));
    st = f32(1.0 / st);
    st = f32(st - 273.15);
    return st;
  }
  function makeSmooth(getRaw) {                          // SmoothThermistor, factor 5 (F:91-115, F:1652)
    return {
      avg: f32(0), first: true,
      read() {
        const current = readCelsiusFromRaw(getRaw());
        if (this.first) { this.avg = current; this.first = false; }
        else this.avg = f32(f32(current + f32(this.avg * (5 - 1))) / 5);
        return this.avg;
      },
    };
  }
  const mediaRaw = () => thermistorRaw(phys.mediaC, inputs.thermistors.media !== false);
  const plateRaw = () => thermistorRaw(phys.plateC, inputs.thermistors.plate !== false);
  function rtcTemperature() { return f32(Math.round(inputs.ambientC * 4) / 4); } // SIMULATED: DS3231 reads room temperature, 0.25 C steps
  function irReading() {                                 // SIMULATED sensor model (see SIM.IR_*)
    const led = hw.tlc[0];
    let base;
    if (!vial.present || vial.liquid === 'none' || vial.volumeMl < SIM.VIAL_BEAM_MIN_ML) base = SIM.IR_BLANK;
    else base = irForOd(vial.liquid === 'water' ? 0 : Math.max(0, vial.od));
    let v = base * (led / SIM.IR_REF_LED);
    if (opt.noise) v *= 1 + (rand() + rand() + rand() - 1.5) * SIM.IR_NOISE;
    return Math.max(0, Math.min(65535, Math.round(v)));
  }

  // ---------------- RTC (DS3231 with coin cell; keeps time while the board is off) ----------------
  function rtcNow() { return dateTimeFromUnix(u32(rtc.epochBase + Math.floor((simNow - rtc.simBase) / 1000))); }
  function rtcAdjust(epoch) { rtc.epochBase = u32(epoch); rtc.simBase = simNow; rtc.osf = false; }
  function naiveLocalEpoch() { return Math.floor((opt.wallClock() - opt.tzOffsetMin() * 60000) / 1000); }

  // ---------------- SD card model ----------------
  function sdOk() { return sdLib.begun && inputs.sd && sdLib.session === card.session; }
  function sdBegin() {
    const ok = inputs.sd || opt.sdBeginWithoutCard;
    sdLib.begun = ok; sdLib.session = card.session;
    return ok;
  }
  function findName(name) {
    const low = name.toLowerCase();
    for (const k of Object.keys(card.files)) if (k.toLowerCase() === low) return k;
    return null;
  }
  const nameOk = (name) => !opt.sd83Names || valid83(name);
  function sdExists(name) { return sdOk() && nameOk(name) && findName(name) !== null; }
  function sdRead(name) { if (!sdExists(name)) return null; return card.files[findName(name)]; }
  function sdOpenWrite(name) {               // SD.open(name, FILE_WRITE): creates the file if missing
    if (!sdOk() || !nameOk(name)) return false;
    if (findName(name) === null) card.files[name] = '';
    return true;
  }
  function sdAppend(name, text) { if (!sdOk()) return false; const k = findName(name); if (k === null) return false; card.files[k] += text; return true; }
  function sdRemove(name) { if (!sdExists(name)) return false; delete card.files[findName(name)]; return true; }

  // ---------------- physics integration (SIMULATED) ----------------
  function physicsTo(t) {
    let dtAll = (t - phys.t) / 1000;
    if (!(dtAll > 0)) { if (t > phys.t) phys.t = t; return; }
    phys.t = t;
    const kLed = 1 - Math.exp(-dtAll / SIM.LED_AVG_TAU_S);
    for (let c = 0; c < 16; c++) hw.tlcAvg[c] += (hw.tlc[c] - hw.tlcAvg[c]) * kLed;
    const p12 = inputs.power12v && isPowered();
    const amb = inputs.ambientC;
    const pwm = p12 && hw.heaterOn ? hw.heaterPwm : 0;
    let dt = dtAll;
    while (dt > 0) {
      const h = Math.min(dt, 1);
      const plateEq = amb + SIM.PLATE_RISE_C * (pwm / 255);
      phys.plateC = plateEq + (phys.plateC - plateEq) * Math.exp(-h / SIM.PLATE_TAU_S);
      const mediaEq = amb + SIM.MEDIA_COUPLING * (phys.plateC - amb);
      phys.mediaC = mediaEq + (phys.mediaC - mediaEq) * Math.exp(-h / SIM.MEDIA_TAU_S);
      dt -= h;
    }
    if (p12) {
      for (let n = 1; n <= 4; n++) {
        if (hw.motors[n].dir !== 'BACKWARD') continue;
        const ml = SIM.PUMP_ML_PER_S * (inputs.pumpFlow[n - 1] ?? 1) * dtAll;
        hw.pumpMl[n] += ml;
        if (inputs.pumpsToVial && vial.present) {
          if (n === 4) vial.volumeMl = Math.max(0, vial.volumeMl - ml);
          else {
            const v0 = vial.volumeMl;
            vial.od = v0 + ml > 0 ? (vial.od * v0) / (v0 + ml) : 0;
            vial.volumeMl = v0 + ml;
            if (vial.liquid === 'none') vial.liquid = 'media';
          }
        }
      }
    }
    const gr = inputs.growth;
    if (gr && gr.doublingMinutes > 0 && vial.present && vial.liquid === 'media' && vial.od > 0) {
      const K = gr.maxOd > 0 ? gr.maxOd : 8;             // SIMULATED carrying capacity
      const r = Math.LN2 / (gr.doublingMinutes * 60);
      if (vial.od < K) vial.od = K / (1 + (K / vial.od - 1) * Math.exp(-r * dtAll));
    }
  }

  // =================================================================================================
  // Firmware routines (line references are to the .ino)
  // =================================================================================================
  function makePID() {                                   // PID_v1, DIRECT, P_ON_E, SampleTime 100 ms, limits 0-255
    const p = { kp: 0, ki: 0, kd: 0, sampleTime: 100, outMin: 0, outMax: 255, inAuto: false, outputSum: f32(0), lastInput: f32(0), lastTime: 0 };
    p.setTunings = (Kp, Ki, Kd) => {
      if (Kp < 0 || Ki < 0 || Kd < 0) return;
      const st = f32(p.sampleTime / 1000);              // PID_v1 SetTunings: SampleTimeInSec is a double (float32 on AVR)
      p.kp = f32(Kp); p.ki = f32(f32(Ki) * st); p.kd = f32(f32(Kd) / st);
    };
    p.setTunings(10, 0.4, 0.5);
    p.lastTime = u32(millis() - p.sampleTime);
    p.setMode = (auto) => {
      if (auto && !p.inAuto) {
        p.outputSum = g.outputPWM; p.lastInput = g.mediaTemp;
        if (p.outputSum > p.outMax) p.outputSum = p.outMax; else if (p.outputSum < p.outMin) p.outputSum = p.outMin;
      }
      p.inAuto = auto;
    };
    p.compute = () => {
      if (!p.inAuto) return false;
      const nowMs = millis();
      const timeChange = u32(nowMs - p.lastTime);
      if (timeChange >= p.sampleTime) {
        const input = g.mediaTemp;
        const error = f32(g.incubationSetpointTemp - input);
        const dInput = f32(input - p.lastInput);
        p.outputSum = f32(p.outputSum + f32(p.ki * error));
        if (p.outputSum > p.outMax) p.outputSum = p.outMax; else if (p.outputSum < p.outMin) p.outputSum = p.outMin;
        let output = f32(p.kp * error);
        output = f32(output + f32(p.outputSum - f32(p.kd * dInput)));   // PID_v1: output += outputSum - kd * dInput
        if (output > p.outMax) output = p.outMax; else if (output < p.outMin) output = p.outMin;
        g.outputPWM = f32(output);
        p.lastInput = input; p.lastTime = nowMs;
        return true;
      }
      return false;
    };
    return p;
  }

  function* program() {
    phase = 'bootloader'; rxAccept = false; rx = ''; blocked = 'BOOT';
    yield SIM.BOOTLOADER_MS;
    // C runtime start: globals and statics take their initial values; millis() starts at 0.
    bootAt = simNow;
    g = freshGlobals();
    g.pid = makePID();
    phase = 'setup';
    rxAccept = true;                                     // Serial.begin(SERIAL_BAUD) (F:350)
    yield* setup();
    phase = 'loop'; blocked = null;
    for (;;) yield* loopPass();
  }

  function* setup() {                                    // F:349-372
    yield* initializeHardware();
    initializeDefaultProgramOn(g);
    yield* initializeSDCard();
    yield* loadConfiguration();
    g.machineState = 0;                                  // machine.transitionTo(stateMenu)
  }

  function* initializeHardware() {                       // F:1630-1719
    lcd.begin(); hw.backlight = true; lcd.clear();
    lcd.print('Initializing...');
    g.mediaSmooth = makeSmooth(mediaRaw);
    g.plateSmooth = makeSmooth(plateRaw);
    g.pid.setMode(true);
    hw.tlcBuf.fill(0); tlcSet(0, g.OD940LEDBrightness); tlcWrite();
    for (let n = 1; n <= 4; n++) { hw.motors[n].dir = 'RELEASE'; hw.motors[n].speed = 0; } // MotorShield.begin()
    outln('Initializing RTC...');
    outln('RTC found and initialized');
    if (rtc.osf) {
      outln('⚠️ RTC lost power, setting to compile time');
      outln('⚠️ WARNING: Compile time may not be UTC!');
      outln("⚠️ Use 'Sync RTC Time' button in interface to set proper UTC time");
      rtcAdjust(rtc.compileEpoch ?? naiveLocalEpoch());
    }
    outln(rtcLine('RTC current time: ', rtcNow()));
    yield SIM.HW_INIT_MS;
    heaterOFF();
    allPumpsStop();
    lcd.clear();
    lcd.print('OpenEvo Ready');
  }

  function* displaySDError(operation) {                  // F:4435-4475
    g.showingSDError = true;
    lcd.clear();
    lcd.setCursor(0, 0);
    if (operation === 'Unpause Failed') {
      lcd.print('UNPAUSE FAILED!');
      lcd.setCursor(0, 1); lcd.print('Insert SD card');
      lcd.setCursor(0, 2); lcd.print('Wait 5 seconds');
      lcd.setCursor(0, 3); lcd.print('Then try again');
      yield 50;
      outln('$LCD_CONTENT,UNPAUSE FAILED!|Insert SD card|Wait 5 seconds|Then try again');
    } else {
      lcd.print('SD Card Error!');
      lcd.setCursor(0, 1); lcd.print('Insert SD CARD');
      lcd.setCursor(0, 2); lcd.print(operation);
      yield 50;
      out('$LCD_CONTENT,'); out('SD Card Error!|Insert SD CARD|'); outln(operation);
    }
    out('$DEBUG,SD_ERROR,'); outln(operation);
  }

  function* initializeSDCard() {                         // F:3182-3219
    outln('=== Initializing SD Card ===');
    out('SD CS Pin: '); outln('53');
    out('SD init attempt 1/1... ');
    yield SIM.SD_INIT_MS;
    if (sdBegin()) {
      if (sdOk()) {                                      // SD.open("/")
        g.sdCardAvailable = true;
        outln('SUCCESS!');
        outln('✅ SD Card initialized successfully');
        if (sdExists('OEVO.csv')) outln('✅ OEVO.csv found on SD card');
        else outln('ℹ️ OEVO.csv not found (will be created)');
      } else {
        g.sdCardAvailable = false;
        outln('FAILED (No card detected)');
        outln('⚠️ SD Card not available - insert card and retry');
        yield* displaySDError('No Card');
      }
    } else {
      g.sdCardAvailable = false;
      outln('FAILED');
      outln('⚠️ SD Card not available - will retry on INIT_SD_CARD command');
      yield* displaySDError('Init');
    }
  }

  function* saveConfigToSD() {                           // F:3446-3525
    if (!g.sdCardAvailable) {
      outln('DEBUG: saveConfigToSD failed, SD not available.');
      yield* displaySDError('Config not saved');
      return;
    }
    if (sdExists('config.txt')) sdRemove('config.txt');
    if (!sdOpenWrite('config.txt')) { outln('$SD_ERROR,Failed to save configuration'); return; }
    sdAppend('config.txt', configTextOf(g));
    outln('DEBUG: config.txt saved successfully.');
  }

  function saveCyclerToSD() {                            // F:3527-3589
    if (!g.sdCardAvailable) { outln('DEBUG: saveCyclerToSD failed, SD not available.'); return; }
    let dataFileWasOpen = false;
    if (g.dataFileOpen) {
      g.dataFileOpen = false; dataFileWasOpen = true;
      outln('DEBUG: Temporarily closed dataFile to save cycler.');
    }
    if (sdExists('cycler.csv')) sdRemove('cycler.csv');
    if (sdOpenWrite('cycler.csv')) {
      sdAppend('cycler.csv', cyclerTextOf(g));
      outln('$CYCLER_SAVED,OK');
    } else {
      outln('$CYCLER_SAVED,ERROR');
    }
    if (dataFileWasOpen) {
      g.dataFileOpen = sdOpenWrite(g.sdFileName);
      if (g.dataFileOpen) outln('DEBUG: Re-opened dataFile for logging.');
      else outln('ERROR: Failed to re-open dataFile after saving cycler!');
    }
  }

  function saveLEDCalibrationToSD() {                    // F:3596-3641
    if (!g.sdCardAvailable) { outln('$LED_CAL_SAVE,ERROR,SD_NOT_AVAILABLE'); return; }
    if (sdExists('led_cal.txt')) sdRemove('led_cal.txt');
    if (sdOpenWrite('led_cal.txt')) {
      let s = '# LED Calibration Data\r\n# Format: LED<n>=<intensity_mW_cm2>,<wavelength_nm>\r\n';
      for (let i = 0; i < 6; i++) s += `LED${i + 1}=${pf(g.ledCalibration[i].intensity, 2)},${g.ledCalibration[i].wavelength}\r\n`;
      sdAppend('led_cal.txt', s);
      outln('$LED_CAL_SAVE,OK');
      for (let i = 0; i < 6; i++) {
        if (g.ledCalibration[i].intensity > 0) {
          out('  LED'); out(String(i + 1)); out(': '); out(pf(g.ledCalibration[i].intensity, 2));
          out(' mW/cm² @ '); out(String(g.ledCalibration[i].wavelength)); outln('nm');
        }
      }
    } else {
      outln('$LED_CAL_SAVE,ERROR,FILE_OPEN_FAILED');
    }
  }

  function loadLEDCalibrationFromSD() {                  // F:3646-3700
    if (!g.sdCardAvailable) return;
    if (!sdExists('led_cal.txt')) { outln('INFO: led_cal.txt not found. Using default values (0).'); return; }
    const text = sdRead('led_cal.txt');
    if (text === null) return;
    outln('Loading LED calibration from led_cal.txt...');
    const f = makeReader(text);
    while (f.available()) {
      const line = f.readBytesUntil('\n', 63);
      if (line[0] === '#' || line.length === 0) continue;
      if (line.startsWith('LED')) {
        const ledNum = (line.charCodeAt(3) || 0) - 48;
        if (ledNum >= 1 && ledNum <= 6) {
          const eq = line.indexOf('=');
          if (eq >= 0) {
            const intensity = atof(line.slice(eq + 1));
            const comma = line.indexOf(',', eq);
            const wavelength = comma >= 0 ? atoi(line.slice(comma + 1)) : 0;
            g.ledCalibration[ledNum - 1].intensity = intensity;
            g.ledCalibration[ledNum - 1].wavelength = wavelength;
            if (intensity > 0) {
              out('  LED'); out(String(ledNum)); out(': '); out(pf(intensity, 2));
              out(' mW/cm² @ '); out(String(wavelength)); outln('nm');
            }
          }
        }
      }
    }
    outln('LED calibration loaded from SD card.');
  }

  function* loadConfigFromSD() {                         // F:3702-3879
    if (!g.sdCardAvailable) return;
    if (!sdExists('config.txt')) {
      outln('INFO: config.txt not found. Creating a new one with default values.');
      yield* saveConfigToSD();
      return;
    }
    const text = sdRead('config.txt');
    if (text === null) return;
    const f = makeReader(text);
    while (f.available()) {
      const line = trimRight(f.readBytesUntil('\n', 31));
      if (line.length === 0 || line[0] === '#') continue;
      const eqPos = line.indexOf('=');
      if (eqPos < 0) continue;
      const key = line.slice(0, eqPos), value = line.slice(eqPos + 1);
      switch (key) {
        case 'incubationSetpointTemp': g.incubationSetpointTemp = atof(value); outln(pf(g.incubationSetpointTemp, 2)); break;
        case 'OD940LEDBrightness': g.OD940LEDBrightness = atoi(value); outln(String(g.OD940LEDBrightness)); break;
        case 'motorStirringSpeed': g.motorStirringSpeed = atoi(value); outln(String(g.motorStirringSpeed)); break;
        case 'pumpOneSpeed': g.pumpOneSpeed = atoi(value); break;
        case 'pumpTwoSpeed': g.pumpTwoSpeed = atoi(value); break;
        case 'pumpThreeSpeed': g.pumpThreeSpeed = atoi(value); break;
        case 'pumpFourSpeed': g.pumpFourSpeed = atoi(value); break;
        case 'threshold': g.dynamicThreshold = atof(value); outln(pf(g.dynamicThreshold, 2)); break;
        case 'cyclesPerLEDChange': g.cyclesPerLEDChange = atoi(value); outln(String(g.cyclesPerLEDChange)); break;
        case 'maxDispensations': g.max_dispensations = atoi(value); outln(String(g.max_dispensations)); break;
        case 'irLower': g.irLower = atoi(value); out('DEBUG: Loaded irLower: '); outln(String(g.irLower)); break;
        case 'odLower': g.odLower = atof(value); out('DEBUG: Loaded odLower: '); outln(pf(g.odLower, 3)); break;
        case 'irMidLow': g.irMidLow = atoi(value); out('DEBUG: Loaded irMidLow: '); outln(String(g.irMidLow)); break;
        case 'odMidLow': g.odMidLow = atof(value); out('DEBUG: Loaded odMidLow: '); outln(pf(g.odMidLow, 3)); break;
        case 'irMidHigh': g.irMidHigh = atoi(value); out('DEBUG: Loaded irMidHigh: '); outln(String(g.irMidHigh)); break;
        case 'odMidHigh': g.odMidHigh = atof(value); out('DEBUG: Loaded odMidHigh: '); outln(pf(g.odMidHigh, 3)); break;
        case 'irMid': g.irMidHigh = atoi(value); out('DEBUG: Loaded irMid (legacy) -> irMidHigh: '); outln(String(g.irMidHigh)); break;
        case 'odMid': g.odMidHigh = atof(value); out('DEBUG: Loaded odMid (legacy) -> odMidHigh: '); outln(pf(g.odMidHigh, 3)); break;
        case 'irUpper': g.irUpper = atoi(value); out('DEBUG: Loaded irUpper: '); outln(String(g.irUpper)); break;
        case 'odUpper': g.odUpper = atof(value); out('DEBUG: Loaded odUpper: '); outln(pf(g.odUpper, 1)); break;
        case 'inverseA': g.inverseA = atof(value); out('DEBUG: Loaded inverseA: '); outln(pf(g.inverseA, 6)); break;
        case 'inverseB': g.inverseB = atof(value); out('DEBUG: Loaded inverseB: '); outln(pf(g.inverseB, 6)); break;
        case 'useInverse': g.useInverse = value === 'true'; out('DEBUG: Loaded useInverse: '); outln(g.useInverse ? 'true' : 'false'); break;
        default: break;
      }
    }
    if (g.irLower > 0 && g.irUpper > 0) {
      g.calibrationSet = true;
      outln('DEBUG: Calibration marked as set from SD config');
      out('DEBUG: irLower='); out(String(g.irLower));
      out(', odLower='); out(pf(g.odLower, 3));
      out(', irUpper='); out(String(g.irUpper));
      out(', odUpper='); outln(pf(g.odUpper, 3));
    } else {
      out('WARNING: Calibration NOT set - irLower='); out(String(g.irLower));
      out(', irUpper='); outln(String(g.irUpper));
    }
  }

  function loadCyclerFromSD() {                          // F:3881-3982
    outln('=== loadCyclerFromSD() called ===');
    if (!g.sdCardAvailable) { outln('SD card not available for cycler load'); return; }
    outln('SD card available, checking for cycler.csv');
    if (!sdExists('cycler.csv')) {
      outln('INFO: cycler.csv not found. Creating a new one with default program.');
      saveCyclerToSD();
      return;
    }
    outln('cycler.csv exists, attempting to open');
    const text = sdRead('cycler.csv');
    if (text === null) { outln('Failed to open cycler.csv'); return; }
    outln('Loading cycle program from cycler.csv');
    const f = makeReader(text);
    if (f.available()) {
      const header = f.readBytesUntil('\n', 39);        // char header[40] - the header line is cut at 39 characters
      out('Cycler header: '); outln(header);
    }
    let stepCount = 0;
    while (f.available() && stepCount < 15) {
      const line = trimRight(f.readBytesUntil('\n', 47));
      if (line.length === 0) continue;
      const c = [line.indexOf(',')];
      for (let i = 1; i < 5 && c[i - 1] >= 0; i++) c[i] = line.indexOf(',', c[i - 1] + 1);
      if (c[0] >= 0 && c[1] >= 0 && c[2] >= 0 && c[3] >= 0) {
        const stepNum = atoi(line);
        let mediaLen = c[1] - c[0] - 1;
        if (mediaLen > 8) mediaLen = 8;
        const mediaType = line.substr(c[0] + 1, mediaLen);
        atoi(line.slice(c[1] + 1));                     // ledNumber (read, unused)
        const ledIntensity = atoi(line.slice(c[2] + 1));
        const cyclesPerLED = atoi(line.slice(c[3] + 1));
        const ledBrightness = i16(amap(ledIntensity, 0, 255, 0, 4095));
        if (stepNum >= 1 && stepNum <= 15) {
          Object.assign(g.stepProgram[stepNum - 1], { mediaType, ledBrightness, temperature: f32(30.0) });
          g.cyclesPerLEDChange = cyclesPerLED;
          stepCount++;
          out('Loaded step '); out(String(stepNum)); out(': '); out(mediaType);
          out(', LED: '); out(String(ledBrightness)); outln(' PWM');
        }
      }
    }
    if (stepCount > 0) {
      g.totalProgramSteps = stepCount;
      out('Loaded '); out(String(g.totalProgramSteps)); out(' steps with ');
      out(String(g.cyclesPerLEDChange)); outln(' cycles per LED change');
    } else {
      outln('No valid steps loaded from cycler.csv');
    }
  }

  function loadLastExperimentState() {                   // F:3984-4111
    outln('=== loadLastExperimentState() called ===');
    out('SD card available: '); outln(g.sdCardAvailable ? 'YES' : 'NO');
    if (!g.sdCardAvailable) { outln('SD card not available for state load'); return; }
    if (!sdExists('OEVO.csv')) { outln('OEVO.csv not found, keeping default cycle/step'); return; }
    outln('OEVO.csv exists, attempting to open...');
    const text = sdRead('OEVO.csv');
    if (text === null) { outln('Failed to open OEVO.csv for state load'); return; }
    outln('OEVO.csv opened successfully, reading last valid data line...');
    const f = makeReader(text);
    let lastLine = '';
    const startPos = Math.max(0, f.size() - 2048);
    f.seek(startPos);
    if (startPos > 0) f.readBytesUntil('\n', 79);
    while (f.available()) {
      const line = trimRight(f.readBytesUntil('\n', 95));
      if (line.length <= 0) continue;
      let commaCount = 0;
      for (const ch of line) if (ch === ',') commaCount++;
      if (commaCount >= 10 && !line.startsWith('unixTime')) lastLine = line;
    }
    out('Last line length: '); outln(String(lastLine.length));
    if (lastLine.length > 0) {
      out('Last line content: '); outln(lastLine);
      const commas = [lastLine.indexOf(',')];
      let commaCount = commas[0] >= 0 ? 1 : 0;
      for (let i = 1; i < 12 && commas[i - 1] >= 0; i++) {
        commas[i] = lastLine.indexOf(',', commas[i - 1] + 1);
        if (commas[i] >= 0) commaCount++;
      }
      out('Found '); out(String(commaCount)); outln(' commas');
      let cycleVal = 0, stepVal = 0;
      if (commaCount >= 10) {
        cycleVal = atoi(lastLine.slice(commas[7] + 1));
        stepVal = atoi(lastLine.slice(commas[8] + 1));
        out('Parsed cycle: '); out(String(cycleVal)); out(', step: '); outln(String(stepVal));
      } else {
        outln('Not enough commas for valid format');
      }
      if (cycleVal > 0 && stepVal > 0) {
        if (stepVal <= g.totalProgramSteps) {
          g.currentCycle = cycleVal; g.currentStep = stepVal;
          out('Restored state - Cycle: '); out(String(g.currentCycle)); out(', Step: '); out(String(g.currentStep));
          out('/'); outln(String(g.totalProgramSteps));
        } else {
          out('Invalid step '); out(String(stepVal)); out(' > totalProgramSteps '); out(String(g.totalProgramSteps));
          outln(', resetting to step 1');
          g.currentCycle = cycleVal; g.currentStep = 1;
        }
      } else {
        outln('Invalid cycle/step values (both must be > 0)');
      }
    } else {
      outln('No valid data line found in OEVO.csv');
    }
    outln('=== loadLastExperimentState() complete ===');
  }

  function* checkSDCardStatus() {                        // F:4113-4141
    if (sdOk()) {                                        // SD.open("/")
      const freeSpaceMB = 1000;
      if (!g.sdCardAvailable) {
        g.sdCardAvailable = true;
        outln('✅ SD CARD RECOVERED');
        outln('$DEBUG,SD_CARD_RECOVERED');
      }
      out('$SD_STATUS,OK,'); outln(String(freeSpaceMB));
    } else {
      if (g.sdCardAvailable) {
        g.sdCardAvailable = false;
        outln('❌ SD CARD LOST');
        outln('$DEBUG,SD_CARD_LOST');
        yield* displaySDError('Status Check');
      }
      outln('$SD_STATUS,ERROR,0');
    }
  }

  function* loadConfiguration() {                        // F:4411-4433
    yield SIM.CONFIG_LOAD_MS;
    yield* loadConfigFromSD();
    loadCyclerFromSD();
    loadLEDCalibrationFromSD();
    loadLastExperimentState();
    g.lastMediaChangeTime = millis();
    outln('DEBUG: Initialized lastMediaChangeTime to prevent startup emptying');
    outln('=== OpenEvo FIRMWARE STARTUP COMPLETE ===');
    outln('Ready to receive commands...');
    yield* checkSDCardStatus();
  }

  // ---------------- loop() (F:603-1627) ----------------
  function canIdle() {
    if (phase !== 'loop' || !g || g.machineState !== 0 || g.isRunning || rx.length > 0) return false;
    for (const b of BUTTONS) if (digitalRead(b) !== HIGH) return false;
    return g.lastButtonUPState === HIGH && g.lastButtonSELState === HIGH && g.lastButtonDOWNState === HIGH;
  }

  function* loopPass() {
    yield* handlePhysicalButtons();
    if (rx.length > 0) {
      const cmd = yield* readCommand();
      if (cmd.length > 0) { out('📥 RECEIVED: '); outln(cmd); }
      emit('fw:command', { line: cmd, t: simNow });
      const r = yield* handleCommand(cmd);
      if (r === RETURN) { passCount++; yield SIM.LOOP_PASS_MS; return; }   // `return` out of loop(): machine.run() skipped
    }
    yield* machineRun();
    passCount++;
    if (canIdle()) yield IDLE;
    else yield SIM.LOOP_PASS_MS;
  }

  function* readCommand() {                              // Serial.readBytesUntil('\n', cmd, 299) + trim + overflow flush
    if (rx.indexOf('\n') < 0 && rx.length < 299) yield 1000;   // Stream timeout waiting for the rest of a cut line
    let s = '';
    while (s.length < 299 && rx.length > 0) {
      const c = rx[0]; rx = rx.slice(1);
      if (c === '\n') break;
      s += c;
    }
    s = trimRight(s);
    if (s.length >= 298 && rx.length > 0) {
      while (rx.length > 0) { const c = rx[0]; rx = rx.slice(1); if (c === '\n') break; }
    }
    return s;
  }

  function* machineRun() {                               // jrullan StateMachine::run()
    if (g.machineState === -1) g.machineState = 0;
    const initial = g.machineState;
    if (initial === 0) stateFunctionMenu();
    else yield* stateFunctionStandby();
    let next = initial;
    if (initial === 0 && g.isRunning) next = 1;          // transitionMenuToStandby()
    if (initial === g.machineState) g.machineState = next;
  }

  function stateFunctionMenu() {                         // F:1729-1755
    heaterOFF();
    stirringOFF();
    allPumpsStop();
    if (!g.s_menuDisplayed) {
      lcd.clear();
      lcd.setCursor(0, 0); lcd.print('Welcome to OpenEvo');
      lcd.setCursor(0, 1); lcd.print('Press any button');
      lcd.setCursor(0, 2); lcd.print('   to start');
      out('$LCD_CONTENT,'); out('Welcome to OpenEvo|Press any button|   to start|'); outln();
      g.s_menuDisplayed = true;
    }
  }

  function* buttonPress(name) {                          // F:386-452 (UP), 457-517 (SEL), 522-582 (DOWN)
    if (g.isRunning) {
      if (g.isPaused) {
        if (name === 'UP') { out('$DEBUG,BUTTON_UNPAUSE_ATTEMPT,sdCardAvailable='); outln(g.sdCardAvailable ? 'TRUE' : 'FALSE'); }
        if (!g.sdCardAvailable) {
          outln('❌ CANNOT UNPAUSE - No SD card! Insert SD card first.');
          yield* displaySDError('Unpause Failed');
        } else {
          g.isPaused = false;
          g.showingSDError = false;
          outln('$DEBUG,UNPAUSED');
          outln('$DEBUG,EXPERIMENT_UNPAUSED');
          out(`$DEBUG,${name}_BUTTON_UNPAUSE,isPaused=`); outln(g.isPaused ? 'TRUE' : 'FALSE');
          if (g.sdCardAvailable && !g.dataFileOpen) {
            if (name === 'UP') outln('$DEBUG,BUTTON_REOPENING_DATA_FILE');
            g.dataFileOpen = sdOpenWrite(g.sdFileName);
            if (g.dataFileOpen) outln('✅ Data file re-opened after SD recovery');
            else if (name === 'UP') outln('❌ Button: Failed to reopen data file!');
          }
        }
      } else {
        g.isPaused = true;
        stirringOFF();
        outln('$DEBUG,PAUSED');
        outln('$DEBUG,EXPERIMENT_PAUSED');
        out(`$DEBUG,${name}_BUTTON_PAUSE,isPaused=`); outln(g.isPaused ? 'TRUE' : 'FALSE');
        lcd.clear();
        lcd.print('PAUSED');
        lcd.setCursor(0, 1);
        lcd.print('Cycle:'); lcd.print(g.currentCycle); lcd.print(' Step:'); lcd.print(g.currentStep);
        lcd.print('/'); lcd.print(g.totalProgramSteps);
        lcd.setCursor(0, 2); lcd.print('Press any button');
        lcd.setCursor(0, 3); lcd.print('to resume');
        yield 10;
      }
    } else {
      if (!g.sdCardAvailable) {
        outln('❌ Cannot start - No SD card!');
        yield* displaySDError('No SD at Start');
      } else {
        g.isRunning = true;
        g.isPaused = false;
        outln(`${name}: Experiment started via button`);
      }
    }
  }

  function* handlePhysicalButtons() {                    // F:374-591
    const currentTime = millis();
    if (u32(currentTime - g.lastButtonTime) > 50) {
      const up = digitalRead('UP'), sel = digitalRead('SEL'), down = digitalRead('DOWN');
      if (up === LOW && g.lastButtonUPState === HIGH) { yield* buttonPress('UP'); g.lastButtonTime = currentTime; }
      if (sel === LOW && g.lastButtonSELState === HIGH) { yield* buttonPress('SEL'); g.lastButtonTime = currentTime; }
      if (down === LOW && g.lastButtonDOWNState === HIGH) { yield* buttonPress('DOWN'); g.lastButtonTime = currentTime; }
      g.lastButtonUPState = up;
      g.lastButtonSELState = sel;
      g.lastButtonDOWNState = down;
    }
  }

  function drawPausedLCD(withWatchdog) {
    lcd.clear();
    lcd.print('PAUSED');
    if (withWatchdog) lcd.print(' + WATCHDOG');
    lcd.setCursor(0, 1);
    lcd.print('Cycle:'); lcd.print(g.currentCycle); lcd.print(' Step:'); lcd.print(g.currentStep);
    lcd.print('/'); lcd.print(g.totalProgramSteps);
    lcd.setCursor(0, 2); lcd.print('Press any button');
    lcd.setCursor(0, 3); lcd.print('to resume');
  }

  // ---------------- serial command handlers ----------------
  function* handleCommand(cmd) {
    const sw = (p) => cmd.startsWith(p);
    const c1 = cmd.indexOf(',');
    const c2 = c1 >= 0 ? cmd.indexOf(',', c1 + 1) : -1;

    if (sw('START_TURBIDOSTAT')) {                       // F:667-760
      outln('$DEBUG,START_TURBIDOSTAT_RECEIVED');
      if (!g.sdCardAvailable) {
        outln('$ERROR,CANNOT_START_NO_SD_CARD');
        outln('❌ EXPERIMENT NOT STARTED - Insert SD card first!');
        yield* displaySDError('No SD at Start');
        return RETURN;
      }
      if (g.sdCardAvailable && !g.dataFileOpen) {
        g.dataFileOpen = sdOpenWrite(g.sdFileName);
        if (g.dataFileOpen) outln('DEBUG: Main data file opened for logging.');
        else outln('ERROR: Failed to open main data file for logging!');
      }
      if (g.ledCalibrationMode) {
        g.ledCalibrationMode = false; g.calibrationLEDChannel = 0; g.calibrationLEDBrightness = 0;
        outln('$DEBUG,CALIBRATION_MODE_EXITED_ON_START');
      }
      let stepIndex = g.currentStep - 1;
      if (stepIndex < 0 || stepIndex >= g.totalProgramSteps) stepIndex = 0;
      g.currentMediaType = g.stepProgram[stepIndex].mediaType;
      g.currentLEDBrightness = g.stepProgram[stepIndex].ledBrightness;
      g.currentLEDState = g.currentLEDBrightness > 0;
      out('$DEBUG,LOADING_STEP_'); out(String(g.currentStep)); out(',Media:'); out(g.currentMediaType);
      out(',LED:'); outln(g.currentLEDState ? 'ON' : 'OFF');
      const ledPin = (idiv(g.currentCycle - 1, g.cyclesPerLEDChange) % 6) + 1;
      g.currentLEDPin = ledPin;
      for (let i = 1; i <= 15; i++) tlcSet(i, 0);
      if (g.currentLEDState) tlcSet(ledPin, g.currentLEDBrightness);
      tlcWrite();
      g.stirringRampUpActive = true;
      g.stirringRampStartTime = millis();
      g.isPaused = false;
      g.isRunning = true;
      g.programStartTime = millis();
      outln('$DEBUG,EXPERIMENT_STARTED');
      out('$DEBUG,STATE_FLAGS,isRunning:'); out(g.isRunning ? 'TRUE' : 'FALSE');
      out(',isPaused:'); outln(g.isPaused ? 'TRUE' : 'FALSE');
      g.machineState = 1;                                // machine.transitionTo(stateStandby)
      outln('$DEBUG,TRANSITIONED_TO_STANDBY');
    }
    else if (cmd === 'PAUSE') {                          // F:776-803
      g.isPaused = true;
      stirringOFF();
      outln('$DEBUG,PAUSED');
      outln('$DEBUG,EXPERIMENT_PAUSED');
      out('$DEBUG,WATCHDOG_STATUS,'); outln(g.watchdogActive ? 'ACTIVE' : 'INACTIVE');
      drawPausedLCD(g.watchdogActive);
      yield 10;
    }
    else if (cmd === 'UNPAUSE') {                        // F:822-862
      out('$DEBUG,UNPAUSE_REQUEST,sdCardAvailable='); out(g.sdCardAvailable ? 'TRUE' : 'FALSE');
      out(',isRunning='); out(g.isRunning ? 'TRUE' : 'FALSE');
      out(',isPaused='); outln(g.isPaused ? 'TRUE' : 'FALSE');
      if (!g.sdCardAvailable) {
        outln('❌ CANNOT UNPAUSE - No SD card! Insert SD card first.');
        outln('$ERROR,UNPAUSE_FAILED_NO_SD');
        yield* displaySDError('Unpause Failed');
        return RETURN;
      }
      g.isPaused = false;
      g.showingSDError = false;
      outln('$DEBUG,UNPAUSED');
      outln('$DEBUG,EXPERIMENT_UNPAUSED');
      out('$DEBUG,UNPAUSE_SUCCESS,isPaused='); outln(g.isPaused ? 'TRUE' : 'FALSE');
      if (g.sdCardAvailable && !g.dataFileOpen) {
        outln('$DEBUG,ATTEMPTING_TO_REOPEN_DATA_FILE');
        g.dataFileOpen = sdOpenWrite(g.sdFileName);
        if (g.dataFileOpen) {
          outln('✅ Data file re-opened after SD recovery');
          outln('$DEBUG,DATA_FILE_REOPENED_SUCCESS');
        } else {
          outln('❌ WARNING: Failed to re-open data file!');
          outln('$DEBUG,DATA_FILE_REOPEN_FAILED');
        }
      } else if (g.dataFileOpen) {
        outln('$DEBUG,DATA_FILE_ALREADY_OPEN');
      }
    }
    else if (cmd === 'STOP') {                           // F:863-889
      outln('DEBUG: STOP command received. Executing immediate hardware shutdown.');
      heaterOFF();
      stirringOFF();
      allPumpsStop();
      g.machineState = 0;                                // machine.transitionTo(stateMenu)
      g.isRunning = false;
      g.isPaused = false;
      outln('$DEBUG,EXPERIMENT_STOPPED');
      if (g.dataFileOpen) {
        g.dataFileOpen = false;
        outln('DEBUG: Main data file flushed and closed.');
      }
      outln('DEBUG: STOP command processing complete.');
    }
    else if (sw('SET_CALIBRATION_POINT_1') || sw('SET_CALIBRATION_POINT_2') || sw('SET_CALIBRATION_POINT_3') || sw('SET_CALIBRATION_POINT_4')) {
      const n = cmd[22];                                 // F:906-967
      if (c1 >= 0 && c2 >= 0) {
        const ir = atoi(cmd.slice(c1 + 1)), od = atof(cmd.slice(c2 + 1));
        if (n === '1') { g.irLower = ir; g.odLower = od; }
        else if (n === '2') { g.irMidLow = ir; g.odMidLow = od; }
        else if (n === '3') { g.irMidHigh = ir; g.odMidHigh = od; }
        else { g.irUpper = ir; g.odUpper = od; g.calibrationSet = true; }
        out(`$DEBUG,CALIBRATION_POINT_${n}_SET,`); out(String(ir)); out(','); outln(pf(od, 3));
      }
    }
    else if (sw('SET_INVERSE_CALIBRATION')) {            // F:972-989
      if (c1 >= 0 && c2 >= 0) {
        g.inverseA = atof(cmd.slice(c1 + 1));
        g.inverseB = atof(cmd.slice(c2 + 1));
        g.useInverse = Math.abs(g.inverseA) > f32(1e-10);   // 1e-10 is a 32-bit double constant on AVR
        g.calibrationSet = true;
        out('$DEBUG,INVERSE_CALIBRATION_SET,'); out(pf(g.inverseA, 6)); out(','); out(pf(g.inverseB, 6));
        out(',useInverse='); outln(g.useInverse ? 'true' : 'false');
      }
    }
    else if (sw('SET_CALIBRATION_POINTS')) {             // F:990-1015
      const c3 = c2 >= 0 ? cmd.indexOf(',', c2 + 1) : -1;
      const c4 = c3 >= 0 ? cmd.indexOf(',', c3 + 1) : -1;
      if (c1 >= 0 && c2 >= 0 && c3 >= 0 && c4 >= 0) {
        g.irLower = atoi(cmd.slice(c1 + 1)); g.odLower = atof(cmd.slice(c2 + 1));
        g.irUpper = atoi(cmd.slice(c3 + 1)); g.odUpper = atof(cmd.slice(c4 + 1));
        g.calibrationSet = true;
        out('$DEBUG,CALIBRATION_POINTS_SET,'); out(String(g.irLower)); out(','); out(pf(g.odLower, 1)); out(',');
        out(String(g.irUpper)); out(','); outln(pf(g.odUpper, 1));
      }
    }
    else if (sw('SET_THRESHOLD')) { if (c1 >= 0) g.dynamicThreshold = atof(cmd.slice(c1 + 1)); }        // F:1016-1023
    else if (sw('SET_TEMPERATURE')) { if (c1 >= 0) g.incubationSetpointTemp = atof(cmd.slice(c1 + 1)); } // F:1024-1031
    else if (sw('SET_STIRRING_SPEED')) {                 // F:1032-1042
      if (c1 >= 0) { g.motorStirringSpeed = atoi(cmd.slice(c1 + 1)); if (g.isRunning) stirringON(); }
    }
    else if (sw('SET_LED_BRIGHTNESS')) {                 // F:1043-1056
      if (c1 >= 0) {
        const b = atoi(cmd.slice(c1 + 1));
        if (b >= 0 && b <= 4095) {
          g.OD940LEDBrightness = b;
          tlcSet(0, g.OD940LEDBrightness); tlcWrite();
          out('$DEBUG,LED_BRIGHTNESS_SET,'); outln(String(g.OD940LEDBrightness));
        }
      }
    }
    else if (sw('TEST_LED')) {                           // F:1057-1097
      if (c1 >= 0 && c2 >= 0) {
        const channel = atoi(cmd.slice(c1 + 1)), brightness = atoi(cmd.slice(c2 + 1));
        if (channel >= 1 && channel <= 15 && brightness >= 0 && brightness <= 4095) {
          for (let i = 1; i <= 15; i++) tlcSet(i, 0);
          if (brightness > 0) {
            g.ledCalibrationMode = true; g.calibrationLEDChannel = channel; g.calibrationLEDBrightness = brightness;
            tlcSet(channel, brightness);
            out('$DEBUG,TEST_LED_ON,');
          } else {
            g.ledCalibrationMode = false; g.calibrationLEDChannel = 0; g.calibrationLEDBrightness = 0;
            out('$DEBUG,TEST_LED_OFF,');
          }
          tlcWrite();
          out(String(channel)); out(','); outln(String(brightness));
        }
      }
    }
    else if (sw('MANUAL_PUMP')) {                        // F:1098-1179
      if (c1 >= 0 && c2 >= 0) {
        const pumpNum = atoi(cmd.slice(c1 + 1)), dispenses = atoi(cmd.slice(c2 + 1));
        heaterOFF();
        g.outputPWM = f32(0);
        outln('$DEBUG,SAFETY_HEATER_OFF_DURING_MANUAL_PUMP');
        blocked = 'MANUAL_PUMP';
        const vpd = g.volumePerDispensation;
        for (let i = 0; i < dispenses; i++) {
          if (pumpNum >= 1 && pumpNum <= 4) {
            motorRun(pumpNum, 'BACKWARD');
            motorSetSpeed(pumpNum, pumpSpeedOf(pumpNum));
            yield 100;
            motorRun(pumpNum, 'RELEASE');
          }
          yield 10;
          const vol = pf(f32(f32(i + 1) * vpd), 1);
          out('$PUMP_PROGRESS,MANUAL_PUMP_'); out(String(pumpNum)); out(','); out(vol); out(',');
          out(pf(f32(f32(dispenses) * vpd), 1)); outln();
          if ((i + 1) % 2 === 0) {
            lcd.clear();
            lcd.print('MANUAL PUMP '); lcd.print(pumpNum);
            lcd.setCursor(0, 1);
            lcd.print('Vol: '); lcd.print(vol); lcd.print('mL');
            out('$LCD_CONTENT,'); out('MANUAL PUMP '); out(String(pumpNum)); out('|Vol: '); out(vol); out('mL||'); outln();
          }
          if ((i + 1) % 10 === 0) heaterOFF();
        }
        blocked = null;
      }
    }
    else if (cmd === 'PING') { outln('$PONG'); }         // F:1180-1182
    else if (cmd === 'GET_LAST_SD_LINE') { yield* getLastSDLine(); }
    else if (cmd === 'GET_CURRENT_STATE') {              // F:1186-1241
      const v = [
        g.isRunning ? 1 : 0, g.isPaused ? 1 : 0, g.currentCycle, g.currentStep, g.currentLEDPin, g.currentLEDBrightness,
        g.currentLEDState ? 1 : 0, g.currentMediaType, pf(g.dynamicThreshold, 4), pf(g.incubationSetpointTemp, 2),
        g.totalProgramSteps, g.max_dispensations, g.motorStirringSpeed, g.OD940LEDBrightness,
        g.irLower, pf(g.odLower, 3), g.irMidLow, pf(g.odMidLow, 3), g.irMidHigh, pf(g.odMidHigh, 3), g.irUpper, pf(g.odUpper, 3),
        g.pumpOneSpeed, g.pumpTwoSpeed, g.pumpThreeSpeed, g.pumpFourSpeed,
      ];
      out('$STATE,'); outln(v.join(','));
    }
    else if (sw('GET_RECENT_SD_DATA')) {                 // F:1242-1251
      yield* getRecentSDData(c1 >= 0 ? atoi(cmd.slice(c1 + 1)) : 100);
    }
    else if (cmd === 'SKIP_STEP') {                      // F:1252-1267
      if (!g.mediaChangeInProgress) {
        g.dilutionEventFlag = true;
        g.dilutionEventForSD = true;
        g.savedPeakOD = g.currentOD940;
        yield* performMediaChange();
        g.lastMediaChangeTime = millis();
      }
    }
    else if (cmd === 'SKIP_NO_MEDIA') {                  // F:1268-1274
      advanceStep();
      g.watchdogActive = false;
      g.preMediaChangeOD = f32(0);
      outln('$DEBUG,WATCHDOG_RESET_MANUAL_SKIP');
    }
    else if (sw('JUMP_TO')) {                            // F:1275-1303
      if (c1 >= 0 && c2 >= 0) {
        const newCycle = atoi(cmd.slice(c1 + 1)), newStep = atoi(cmd.slice(c2 + 1));
        if (newCycle >= 1 && newStep >= 1) {
          g.currentCycle = newCycle;
          g.currentStep = newStep;
          applyStepSettingsWithLED(g.currentStep - 1);
          g.forceLCDUpdate = true;
          g.watchdogActive = false;
          g.preMediaChangeOD = f32(0);
          outln('$DEBUG,WATCHDOG_RESET_MANUAL_JUMP');
          out('Jumped to cycle '); out(String(g.currentCycle)); out(', step '); outln(String(g.currentStep));
        }
      }
    }
    else if (sw('SET_CYCLES_PER_LED')) {                 // F:1304-1313
      if (c1 >= 0) { const n = atoi(cmd.slice(c1 + 1)); if (n >= 1 && n <= 100) g.cyclesPerLEDChange = n; }
    }
    else if (sw('SET_STEP')) {                           // F:1314-1370
      const commas = [c1];
      for (let i = 1; i < 6 && commas[i - 1] >= 0; i++) commas[i] = cmd.indexOf(',', commas[i - 1] + 1);
      if (commas[0] >= 0 && commas[1] >= 0 && commas[2] >= 0 && commas[3] >= 0 && commas[4] >= 0) {
        const stepNum = atoi(cmd.slice(commas[0] + 1));
        let mediaLen = commas[2] - commas[1] - 1;
        if (mediaLen > 8) mediaLen = 8;
        let mediaType = mediaLen > 0 ? cmd.substr(commas[1] + 1, mediaLen) : 'NEUTRAL';
        if (mediaType === '' || (mediaType !== 'NEUTRAL' && mediaType !== 'POSITIVE' && mediaType !== 'NEGATIVE')) mediaType = 'NEUTRAL';
        const ledBrightness = atoi(cmd.slice(commas[3] + 1));
        const temp = atof(cmd.slice(commas[4] + 1));
        if (stepNum > 0 && stepNum <= g.totalProgramSteps) {
          Object.assign(g.stepProgram[stepNum - 1], { mediaType, ledBrightness, temperature: temp });
          if (stepNum === g.currentStep && g.isRunning) {
            applyStepSettingsWithLED(stepNum - 1);
            g.forceLCDUpdate = true;
          }
        }
      }
    }
    else if (sw('SET_TOTAL_STEPS')) {                    // F:1371-1383
      if (c1 >= 0) {
        const n = atoi(cmd.slice(c1 + 1));
        if (n >= 1 && n <= 15) {
          g.totalProgramSteps = n;
          out('Updated totalProgramSteps to: '); outln(String(g.totalProgramSteps));
          saveCyclerToSD();
        }
      }
    }
    else if (cmd === 'SKIP_STEP_ADVANCE') {              // F:1384-1393
      if (g.isRunning) {
        advanceStep();
        g.watchdogActive = false;
        g.preMediaChangeOD = f32(0);
        outln('$DEBUG,WATCHDOG_RESET_MANUAL_ADVANCE');
      }
    }
    else if (cmd === 'RESET_WATCHDOG') { g.watchdogActive = false; g.preMediaChangeOD = f32(0); }
    else if (sw('SET_PUMP_SPEED')) {                     // F:1399-1417
      if (c1 >= 0 && c2 >= 0) {
        const pumpNum = atoi(cmd.slice(c1 + 1)), speed = atoi(cmd.slice(c2 + 1));
        if (speed >= 100 && speed <= 2000) {
          if (pumpNum === 1) g.pumpOneSpeed = speed;
          else if (pumpNum === 2) g.pumpTwoSpeed = speed;
          else if (pumpNum === 3) g.pumpThreeSpeed = speed;
          else if (pumpNum === 4) g.pumpFourSpeed = speed;
        }
      }
    }
    else if (sw('SET_MAX_DISPENSATIONS')) {              // F:1418-1432
      if (c1 >= 0) {
        const n = atoi(cmd.slice(c1 + 1));
        if (n >= 10 && n <= 500) { g.max_dispensations = n; out('$DEBUG,MAX_DISPENSATIONS_SET,'); outln(String(g.max_dispensations)); }
        else { out('$DEBUG,MAX_DISPENSATIONS_INVALID,'); outln(String(n)); }
      }
    }
    else if (sw('INIT_SD_CARD')) {                       // F:1433-1467
      outln('=== Re-initializing SD Card ===');
      out('SD CS Pin: '); outln('53');
      blocked = 'INIT_SD_CARD';
      for (let attempt = 1; attempt <= 5; attempt++) {
        out('SD init attempt '); out(String(attempt)); out('/5... ');
        yield SIM.SD_INIT_MS;                            // SD.begin(sdCardCSPin) (F:1444)
        if (sdBegin()) {
          g.sdCardAvailable = true;
          outln('SUCCESS!');
          outln('✅ SD Card initialized successfully');
          if (sdExists('OEVO.csv')) outln('✅ OEVO.csv found on SD card');
          else outln('ℹ️ OEVO.csv not found (will be created)');
          break;
        }
        outln('FAILED');
        if (attempt < 5) yield 1000;
      }
      blocked = null;
      if (!g.sdCardAvailable) outln('❌ SD Card initialization failed after 5 attempts');
    }
    else if (sw('SD_SET_FILENAME')) {                    // F:1468-1485
      if (c1 >= 0) {
        let fn = cmd.slice(c1 + 1);
        while (fn[0] === ' ') fn = fn.slice(1);
        fn = trimRight(fn);
        g.sdFileName = fn.slice(0, 15);
        g.sdHeaderWritten = false;
      }
    }
    else if (sw('SD_WRITE_HEADER')) {                    // F:1486-1500
      if (g.sdCardAvailable) {
        if (sdOpenWrite(g.sdFileName)) {
          sdAppend(g.sdFileName, OEVO_HEADER + '\r\n');
          g.sdHeaderWritten = true;
          outln('$DEBUG,SD_HEADER_WRITTEN');
        } else {
          outln('$DEBUG,SD_HEADER_WRITE_FAILED');
        }
      }
    }
    else if (sw('SD_SYNC')) {                            // F:1501-1508
      if (g.sdCardAvailable) outln('$DEBUG,SD_SYNC_NOT_NEEDED');
      else outln('$DEBUG,SD_NOT_AVAILABLE');
    }
    else if (sw('SAVE_CYCLER_TO_SD')) { saveCyclerToSD(); }
    else if (sw('SAVE_CONFIG_TO_SD')) { yield* saveConfigToSD(); }
    else if (sw('SET_LED_CAL')) {                        // F:1519-1540
      let p = c1;
      if (p >= 0) {
        const channel = atoi(cmd.slice(p + 1));
        p = cmd.indexOf(',', p + 1);
        if (p >= 0 && channel >= 1 && channel <= 6) {
          const intensity = atof(cmd.slice(p + 1));
          p = cmd.indexOf(',', p + 1);
          if (p >= 0) {
            const wavelength = atoi(cmd.slice(p + 1));
            g.ledCalibration[channel - 1].intensity = intensity;
            g.ledCalibration[channel - 1].wavelength = wavelength;
            out('$LED_CAL_SET,'); out(String(channel)); out(','); out(pf(intensity, 2)); out(','); outln(String(wavelength));
          }
        }
      }
    }
    else if (sw('SAVE_LED_CAL')) { saveLEDCalibrationToSD(); }
    else if (sw('GET_LED_CAL')) {                        // F:1546-1557
      outln('$LED_CAL_START');
      for (let i = 0; i < 6; i++) {
        out('$LED_CAL,'); out(String(i + 1)); out(','); out(pf(g.ledCalibration[i].intensity, 2)); out(',');
        outln(String(g.ledCalibration[i].wavelength));
      }
      outln('$LED_CAL_END');
    }
    else if (sw('CHECK_SD_STATUS')) { yield* checkSDCardStatus(); }
    else if (sw('SET_TIME')) {                           // F:1561-1598
      const toks = cmd.split(',').filter((t) => t.length > 0);
      const timestampStr = toks.length > 1 ? toks[1] : null;
      if (timestampStr !== null) {
        const timestamp = strtoul(timestampStr);
        const dt = dateTimeFromUnix(timestamp);
        rtcAdjust(dt.unixtime);
        out('RTC time set to UTC: '); outln(String(timestamp));
        outln(rtcLine('RTC now reads: ', rtcNow()));
      } else {
        outln('Error: SET_TIME requires timestamp');
      }
    }
    else if (sw('GET_CURRENT_PROGRAM')) {                // F:1599-1622
      out('Sending current program: '); out(String(g.totalProgramSteps)); outln(' steps');
      out('$PROGRAM_START,'); out(String(g.totalProgramSteps)); out(','); outln(String(g.cyclesPerLEDChange));
      for (let i = 0; i < g.totalProgramSteps; i++) {
        const st = g.stepProgram[i];
        out('$PROGRAM_STEP,'); out(String(i + 1)); out(','); out(st.mediaType); out(','); out(String(st.ledBrightness)); out(',');
        outln(pf(st.temperature, 2));
      }
      outln('$PROGRAM_END');
    }
    return undefined;
  }

  function* getLastSDLine() {                            // F:4272-4322
    yield SIM.SD_INIT_MS;                                // SD.begin(sdCardCSPin) (F:4275), same SIMULATED time as elsewhere
    if (!sdBegin()) { outln('$LAST_LINE,ERROR,SD card not available'); return; }
    const text = sdRead('OEVO.csv');
    if (text === null) { outln('$LAST_LINE,ERROR,No data file found'); return; }
    if (text.length === 0) { outln('$LAST_LINE,ERROR,Data file is empty'); return; }
    const f = makeReader(text);
    let lastLine = '';
    while (f.available()) {
      const line = trimRight(f.readBytesUntil('\n', 59));
      if (line.length > 0 && !line.startsWith('unixTime')) lastLine = line;
    }
    if (lastLine.length > 0) { outln(lastLine); out('$LAST_LINE,OK,'); outln(lastLine); }
    else outln('$LAST_LINE,ERROR,No valid data lines found');
  }

  function* getRecentSDData(numLines) {                  // F:4324-4386
    if (numLines > 25) numLines = 25;
    yield SIM.SD_INIT_MS;                                // SD.begin(sdCardCSPin) (F:4329), same SIMULATED time as elsewhere
    if (!sdBegin()) { outln('$SD_DATA,ERROR,SD card not available'); return; }
    const text = sdRead('OEVO.csv');
    if (text === null) { outln('$SD_DATA,ERROR,No data file found'); return; }
    if (text.length === 0) { outln('$SD_DATA,ERROR,Data file is empty'); return; }
    const f = makeReader(text);
    const startPos = Math.max(0, f.size() - 2000);
    f.seek(startPos);
    if (startPos > 0) f.readBytesUntil('\n', 79);
    const lines = [];
    while (f.available() && lines.length < 5) {
      const l = trimRight(f.readBytesUntil('\n', 59));
      if (l.length > 0 && !l.startsWith('unixTime')) lines.push(l);
    }
    const startIdx = Math.max(0, lines.length - numLines);
    for (let i = startIdx; i < lines.length; i++) { out('$SD_DATA,OK,'); outln(lines[i]); yield 10; }
    outln('$SD_DATA,END');
  }

  function advanceStep() {                               // F:2976-3006
    out('$DEBUG,ADVANCE_STEP_START,Cycle:'); out(String(g.currentCycle)); out(',Step:'); out(String(g.currentStep));
    out('/'); outln(String(g.totalProgramSteps));
    g.currentStep = i16(g.currentStep + 1);
    if (g.currentStep > g.totalProgramSteps && g.totalProgramSteps > 0) {
      g.currentStep = 1;
      g.currentCycle = i16(g.currentCycle + 1);
      out('$DEBUG,CYCLE_ROLLOVER,NewCycle:'); outln(String(g.currentCycle));
    }
    out('$DEBUG,ADVANCE_STEP_END,Cycle:'); out(String(g.currentCycle)); out(',Step:'); outln(String(g.currentStep));
    applyStepSettings(g.currentStep - 1);
  }

  function applyStepSettings(stepIndex) {                // F:3042-3110
    out('$DEBUG,APPLY_STEP_SETTINGS,stepIndex:'); out(String(stepIndex)); out(',totalProgramSteps:');
    out(String(g.totalProgramSteps)); out(',currentStep:'); outln(String(g.currentStep));
    if (stepIndex >= 0 && stepIndex < g.totalProgramSteps) {
      const sd = g.stepProgram[stepIndex];
      g.currentMediaType = sd.mediaType;
      out('$DEBUG,MEDIA_TYPE_UPDATED,'); out('Step:'); out(String(g.currentStep)); out(',StepIndex:'); out(String(stepIndex));
      out(',MediaType:'); outln(g.currentMediaType);
      if (!g.ledCalibrationMode) {
        for (let i = 1; i <= 15; i++) tlcSet(i, 0);
        const ledPin = (idiv(g.currentCycle - 1, g.cyclesPerLEDChange) % 6) + 1;
        g.currentLEDBrightness = sd.ledBrightness;
        g.currentLEDState = g.currentLEDBrightness > 0;
        g.currentLEDPin = ledPin;
        out('$DEBUG,LED_UPDATE,Cycle:'); out(String(g.currentCycle)); out(',Pin:'); out(String(ledPin));
        out(',Brightness:'); outln(String(g.currentLEDBrightness));
        if (g.currentLEDState) tlcSet(ledPin, g.currentLEDBrightness);
        tlcWrite();
      }
    } else {
      out('$DEBUG,APPLY_STEP_SETTINGS_ERROR,stepIndex:'); out(String(stepIndex)); out(' is out of bounds (0-');
      out(String(g.totalProgramSteps - 1)); outln(')');
    }
  }

  function applyStepSettingsWithLED(stepIndex) {         // F:3112-3163
    if (!(stepIndex >= 0 && stepIndex < g.totalProgramSteps)) return;
    const sd = g.stepProgram[stepIndex];
    g.currentMediaType = sd.mediaType;
    out('$DEBUG,MEDIA_TYPE_UPDATED_JUMP,'); out('Step:'); out(String(g.currentStep)); out(',MediaType:'); outln(g.currentMediaType);
    if (g.ledCalibrationMode) { outln('$DEBUG,LED_CHANGE_SKIPPED,IN_CALIBRATION_MODE'); return; }
    for (let i = 1; i <= 15; i++) tlcSet(i, 0);
    const ledPin = (idiv(g.currentCycle - 1, g.cyclesPerLEDChange) % 6) + 1;
    g.currentLEDBrightness = sd.ledBrightness;
    g.currentLEDState = g.currentLEDBrightness > 0;
    g.currentLEDPin = ledPin;
    const pct = pf(f32(f32(g.currentLEDBrightness / 4095.0) * 100), 1);
    if (g.currentLEDState) {
      tlcSet(ledPin, g.currentLEDBrightness);
      out('LED '); out(String(ledPin)); out(' set to '); out(pct); outln('%');
    } else {
      outln('LED turned OFF');
    }
    tlcWrite();
    out('Applied step settings: Media='); out(g.currentMediaType); out(', LED='); out(pct); outln('%');
  }

  function updateStirringRamp() {                        // F:3165-3179
    if (g.stirringRampUpActive) {
      const elapsed = u32(millis() - g.stirringRampStartTime);
      if (elapsed >= 20000) {
        g.stirringRampUpActive = false;
        g.motorStirringSpeed = 90;
      } else {
        const progress = f32(elapsed / 20000);
        g.motorStirringSpeed = i16(f32(10 + f32(80 * progress)));
      }
    }
  }

  function* performMediaChange() {                       // F:2734-2949
    const prevBlocked = blocked;
    blocked = 'MEDIA_CHANGE';
    g.mediaChangeInProgress = true;
    g.lastMediaChangeTime = millis();
    heaterOFF();
    g.outputPWM = f32(0);
    outln('$DEBUG,SAFETY_HEATER_OFF_DURING_PUMPING');
    out('$DEBUG,MEDIA_CHANGE_STARTING,max_dispensations='); outln(String(g.max_dispensations));
    const vpd = g.volumePerDispensation;
    const emptyDispensations = i16(Math.trunc(i16(g.max_dispensations * 3) / 2));
    for (let i = 0; i < emptyDispensations; i++) {
      motorRun(4, 'BACKWARD');
      motorSetSpeed(4, g.pumpFourSpeed);
      yield 100;
      motorRun(4, 'RELEASE');
      yield 10;
      const vol = pf(f32(f32(i + 1) * vpd), 1);
      out('$PUMP_PROGRESS,EMPTYING,'); out(vol); out(','); out(pf(f32(f32(emptyDispensations) * vpd), 1)); outln();
      if ((i + 1) % 2 === 0) {
        lcd.clear();
        lcd.print('EMPTYING...');
        lcd.setCursor(0, 1);
        lcd.print('Vol: '); lcd.print(vol); lcd.print('mL');
        out('$LCD_CONTENT,'); out('EMPTYING...|Vol: '); out(vol); out('mL||'); outln();
      }
      if ((i + 1) % 10 === 0) heaterOFF();
    }
    outln('$DEBUG,EMPTYING_COMPLETE');
    yield 2000;
    motorRun(4, 'RELEASE');
    yield 500;
    outln('$DEBUG,STARTING_FILL');
    let nextStep = g.currentStep, nextCycle = g.currentCycle;
    nextStep++;
    if (nextStep > g.totalProgramSteps && g.totalProgramSteps > 0) { nextStep = 1; nextCycle++; }
    const nextMediaType = nextStep >= 1 && nextStep <= g.totalProgramSteps ? g.stepProgram[nextStep - 1].mediaType : 'NEUTRAL';
    out('$DEBUG,MEDIA_CHANGE_PUMP_SELECTION,NextMediaType:'); out(nextMediaType); out(',NextStep:'); out(String(nextStep));
    out(',NextCycle:'); outln(String(nextCycle));
    let fillPump, fillPumpSpeed;
    if (nextMediaType === 'NEUTRAL') { fillPump = 1; fillPumpSpeed = g.pumpOneSpeed; outln('$DEBUG,FILLING_WITH_NEUTRAL_MEDIA,PUMP_ONE'); }
    else if (nextMediaType === 'POSITIVE') { fillPump = 2; fillPumpSpeed = g.pumpTwoSpeed; outln('$DEBUG,FILLING_WITH_POSITIVE_MEDIA,PUMP_TWO'); }
    else if (nextMediaType === 'NEGATIVE') { fillPump = 3; fillPumpSpeed = g.pumpThreeSpeed; outln('$DEBUG,FILLING_WITH_NEGATIVE_MEDIA,PUMP_THREE'); }
    else { fillPump = 1; fillPumpSpeed = g.pumpOneSpeed; outln('$DEBUG,FILLING_WITH_DEFAULT_NEUTRAL_MEDIA,PUMP_ONE'); }
    const fillDispensations = g.max_dispensations;
    for (let i = 0; i < fillDispensations; i++) {
      motorRun(fillPump, 'BACKWARD');
      motorSetSpeed(fillPump, fillPumpSpeed);
      yield 100;
      motorRun(fillPump, 'RELEASE');
      yield 10;
      const vol = pf(f32(f32(i + 1) * vpd), 1);
      out('$PUMP_PROGRESS,FILLING,'); out(vol); out(','); out(pf(f32(f32(fillDispensations) * vpd), 1)); outln();
      if ((i + 1) % 2 === 0) {
        lcd.clear();
        lcd.print('FILLING '); lcd.print(nextMediaType);
        lcd.setCursor(0, 1);
        lcd.print('Pump'); lcd.print(fillPump); lcd.print(' Vol:'); lcd.print(vol); lcd.print('mL');
        out('$LCD_CONTENT,'); out('FILLING '); out(nextMediaType); out(' Pump'); out(String(fillPump));
        out('|Vol: '); out(vol); out('mL||'); outln();
      }
      if ((i + 1) % 10 === 0) heaterOFF();
    }
    motorRun(fillPump, 'RELEASE');
    yield 500;
    outln('$DEBUG,FILLING_COMPLETE');
    outln('$DEBUG,MEDIA_CHANGE_COMPLETE');
    g.mediaChangeInProgress = false;
    advanceStep();
    if (g.preMediaChangeOD > 0) {
      g.mediaChangeStartTime = millis();
      outln('$DEBUG,WATCHDOG_TIMER_STARTED,pumping_complete');
    }
    blocked = prevBlocked;
  }

  function heaterCompute() {                             // F:2493-2648
    g.mediaTemp = g.mediaSmooth.read();
    g.heaterPlateTemp = g.plateSmooth.read();
    g.ambientTemp = rtcTemperature();
    if (g.mediaTemp < -10.0 || g.mediaTemp > 100.0) {
      g.outputPWM = f32(0);
      heaterPinsOff();
      outln('$ERROR,MEDIA_THERMISTOR_ERROR_HEATER_OFF');
      return;
    }
    if (u32(millis() - g.s_lastTempDebug) > 10000) {
      g.s_lastTempDebug = millis();
      const rawMedia = Math.round(mediaRaw()), rawHeater = Math.round(plateRaw());
      out('$DEBUG,TEMPS,Media:'); out(pf(g.mediaTemp, 2));
      out(',Heater:'); out(pf(g.heaterPlateTemp, 2));
      out(',Ambient:'); out(pf(g.ambientTemp, 2));
      out(',Setpoint:'); out(pf(g.incubationSetpointTemp, 2));
      out(',PWM:'); out(pf(g.outputPWM, 2));
      out(',isPaused:'); out(g.isPaused ? 'YES' : 'NO');
      out(',RawMedia:'); out(String(rawMedia));
      out(',RawHeater:'); outln(String(rawHeater));
    }
    if (g.mediaTemp >= 40.0 || g.heaterPlateTemp >= 60.0) {
      g.outputPWM = f32(0);
      heaterPinsOff();
      out('$ERROR,EMERGENCY_TEMP_LIMIT_EXCEEDED,Media:'); out(pf(g.mediaTemp, 2));
      out('C,Heater:'); out(pf(g.heaterPlateTemp, 2));
      out('C,Limits:'); out(pf(40.0, 1)); outln('C/60.0C');
      return;
    }
    if (g.isPaused) {
      g.outputPWM = f32(0);
    } else {
      const gap = Math.abs(f32(g.incubationSetpointTemp - g.mediaTemp));
      if (gap < 0.3) g.pid.setTunings(10, 0.4, 0.5);
      else g.pid.setTunings(30, 1.5, 1);
      if (g.mediaTemp < g.incubationSetpointTemp) {
        g.pid.compute();
        g.outputPWM = f32(amap(g.outputPWM, 0, 255, 0, 160));
        if (gap < 0.1) g.outputPWM = f32(g.outputPWM * f32(gap / f32(0.1)));
      } else {
        g.outputPWM = f32(0);
      }
      if (g.heaterPlateTemp > 55.0) {
        let rf = f32(1.0 - f32(f32(1.0 - 0.5) * f32(f32(g.heaterPlateTemp - 55.0) / f32(60.0 - 55.0))));   // F:2624-2627 in float32
        if (rf < 0.5) rf = 0.5;
        if (rf > 1.0) rf = 1.0;
        g.outputPWM = f32(g.outputPWM * f32(rf));
      }
    }
    heaterWrite(g.outputPWM);
  }

  function* calculateOD940() {                           // F:2385-2461
    if (g.ledCalibrationMode) return;
    yield 5;
    for (let i = 1; i <= 15; i++) tlcSet(i, 0);
    tlcSet(0, g.OD940LEDBrightness);
    tlcWrite();
    yield 10;
    yield SIM.TSL_READ_MS;
    g.IR = irReading();
    tlcSet(0, 0);
    if (g.ledCalibrationMode && g.calibrationLEDChannel >= 1 && g.calibrationLEDChannel <= 15) tlcSet(g.calibrationLEDChannel, g.calibrationLEDBrightness);
    else if (g.currentLEDState && g.currentLEDPin >= 1 && g.currentLEDPin <= 15) tlcSet(g.currentLEDPin, g.currentLEDBrightness);
    tlcWrite();
    if (g.calibrationSet) {
      let calculatedOD;
      if (g.useInverse && g.IR > 0) {
        calculatedOD = f32(f32(g.inverseA / g.IR) + g.inverseB);
      } else {
        const slope = f32(f32(g.odUpper - g.odLower) / i16(g.irUpper - g.irLower));   // int - int on a 16-bit int
        const intercept = f32(g.odLower - f32(slope * g.irLower));
        calculatedOD = f32(f32(slope * g.IR) + intercept);
      }
      if (calculatedOD < 0.0) g.currentOD940 = f32(0);
      else if (calculatedOD > 10.0) g.currentOD940 = f32(10);
      else g.currentOD940 = calculatedOD;               // NaN falls through, as in C
    } else {
      g.currentOD940 = f32(0);
    }
  }

  function logAveragedDataToSD() {                       // F:3314-3406
    if (!g.sdCardAvailable || !g.dataFileOpen) return;
    if (g.dataPointCount === 0) return;
    const avgOD = f32(g.odSum / g.dataPointCount);
    const avgTemp = f32(g.tempSum / g.dataPointCount);
    const avgIR = i16(Math.trunc(g.irSum / g.dataPointCount));
    const currentTime = millis();
    const nowDt = rtcNow();
    const unixTime = nowDt.year > 2000 ? nowDt.unixtime : 0;
    const ledPercent = Math.trunc(f32(f32(g.currentLEDBrightness / 4095.0) * 100));
    const effectiveLedPercent = Math.trunc(f32(f32(ledPercent) * f32(0.885)));   // int * double (32-bit on AVR)
    const line = [
      unixTime, currentTime, pf(g.dilutionEventForSD ? g.savedPeakOD : avgOD, 4), avgIR, pf(g.ambientTemp, 2), pf(avgTemp, 2),
      pf(g.heaterPlateTemp, 2), i16(g.currentCycle - 1), g.currentCycle, g.currentStep, g.currentMediaType,
      g.dilutionEventForSD ? 1 : 0, g.currentLEDPin, effectiveLedPercent,
    ].join(',') + '\r\n';
    sdAppend(g.sdFileName, line);
    g.dilutionEventForSD = false;
    g.savedPeakOD = f32(0);
    if (u32(millis() - g.s_lastFlush) > 15000) {
      g.s_lastFlush = millis();
      outln('DEBUG: Flushed dataFile to SD card.');
    }
  }

  function* stateFunctionStandby() {                     // F:1757-2336
    const currentMillis = millis();
    const sdCheckInterval = millis() < 3600000 ? 5000 : 120000;
    if (u32(currentMillis - g.s_lastSDCheck) > sdCheckInterval) {
      g.s_lastSDCheck = currentMillis;
      outln('$DEBUG,PERIODIC_SD_CHECK_RUNNING');
      if (!g.sdCardAvailable) {
        outln('$DEBUG,SD_WAS_MISSING,ATTEMPTING_REINIT');
        yield SIM.SD_INIT_MS;                            // SD.begin(sdCardCSPin) (F:1794)
        if (sdBegin()) outln('$DEBUG,SD_REINIT_SUCCESS');
        else outln('$DEBUG,SD_REINIT_FAILED');
      }
      let cardPresent = false;
      if (sdOk()) {                                      // SD.open("/")
        outln('$DEBUG,SD_ROOT_OPENED');
        if (sdExists('config.txt')) {
          cardPresent = true;
          outln('$DEBUG,SD_CONFIG_OPENED_OK');
        } else {
          outln('$DEBUG,SD_CONFIG_NOT_FOUND,TRYING_TEST_WRITE');
          if (sdOpenWrite('._sdtest')) {
            sdRemove('._sdtest');
            cardPresent = true;
            outln('$DEBUG,SD_TEST_WRITE_OK');
          } else {
            cardPresent = false;
            outln('$DEBUG,SD_TEST_WRITE_FAILED');
          }
        }
      } else {
        cardPresent = false;
        outln('$DEBUG,SD_ROOT_OPEN_FAILED');
      }
      if (cardPresent) {
        out('$DEBUG,SD_CHECK,CARD_PRESENT,sdCardAvailable_was='); outln(g.sdCardAvailable ? 'TRUE' : 'FALSE');
        if (!g.sdCardAvailable) {
          g.sdCardAvailable = true;
          g.showingSDError = false;
          outln('✅ SD CARD RECOVERED - Ready to use');
          outln('$DEBUG,SD_RECOVERED');
          out('$DEBUG,SD_RECOVERED,sdCardAvailable_now='); out(g.sdCardAvailable ? 'TRUE' : 'FALSE');
          out(',isPaused='); out(g.isPaused ? 'TRUE' : 'FALSE');
          out(',isRunning='); outln(g.isRunning ? 'TRUE' : 'FALSE');
          if (g.isRunning) {
            if (g.dataFileOpen) { g.dataFileOpen = false; outln('$DEBUG,CLOSED_STALE_FILE_HANDLE'); }
            g.dataFileOpen = sdOpenWrite(g.sdFileName);
            if (g.dataFileOpen) {
              outln('✅ Data file REOPENED after SD recovery!');
              outln('$DEBUG,DATA_FILE_AUTO_REOPENED');
              if (g.isPaused) {
                g.isPaused = false;
                g.showingSDError = false;
                outln('✅ EXPERIMENT AUTO-RESUMED after SD recovery!');
                outln('$DEBUG,AUTO_UNPAUSED_SD_RECOVERY');
                outln('$DEBUG,EXPERIMENT_UNPAUSED');
                g.forceLCDUpdate = true;
              }
            } else {
              outln('❌ Failed to reopen data file after SD recovery');
              outln('$DEBUG,DATA_FILE_REOPEN_FAILED');
            }
          }
        }
      } else {
        out('$DEBUG,SD_CHECK,CARD_MISSING,sdCardAvailable='); outln(g.sdCardAvailable ? 'TRUE' : 'FALSE');
        if (g.sdCardAvailable) {
          g.sdCardAvailable = false;
          if (g.dataFileOpen) { g.dataFileOpen = false; outln('$DEBUG,DATA_FILE_CLOSED_SD_REMOVED'); }
          if (g.isRunning && !g.isPaused) {
            g.isPaused = true;
            g.showingSDError = true;
            outln('⚠️  SD CARD REMOVED - EXPERIMENT PAUSED');
            outln('$DEBUG,SD_LOST,AUTO_PAUSED');
            outln('$DEBUG,PAUSED');
            outln('$DEBUG,EXPERIMENT_PAUSED');
            lcd.clear();
            lcd.print('SD CARD REMOVED!');
            lcd.setCursor(0, 1); lcd.print('PAUSED -No data loss');
            lcd.setCursor(0, 2); lcd.print('Insert SD card to');
            lcd.setCursor(0, 3); lcd.print('auto-resume');
            yield 50;
            outln('$LCD_CONTENT,SD CARD REMOVED!|PAUSED - Data safe|Insert SD card to|auto-resume');
          } else {
            outln('❌ SD CARD LOST');
            outln('$DEBUG,SD_LOST');
          }
          g.dataFileOpen = false;
        }
      }
    }

    if (!g.isRunning) return;
    heaterCompute();
    yield* calculateOD940();
    const dataInterval = g.isPaused ? 1000 * 5 : 1000;
    if (u32(currentMillis - g.previousMillis) < dataInterval) return;
    g.previousMillis = currentMillis;

    out('@');
    const nowDt = rtcNow();
    out(nowDt.year > 2000 ? String(nowDt.unixtime) : '0'); out(',');
    out(String(millis())); out(',');
    out(pf(g.currentOD940, 4)); out(',');
    out(String(g.IR)); out(',');
    out(pf(g.ambientTemp, 2)); out(',');
    out(pf(g.mediaTemp, 2)); out(',');
    out(pf(g.heaterPlateTemp, 2)); out(',');
    out(String(i16(g.currentCycle - 1))); out(',');
    out(String(g.currentCycle)); out(',');
    out(String(g.currentStep)); out(',');
    out(g.currentMediaType); out(',');
    const sendDilutionEvent = g.dilutionEventFlag;
    outln(sendDilutionEvent ? '1' : '0');
    if (g.dilutionEventFlag) {
      g.dilutionEventFlag = false;
      outln('$DEBUG,DILUTION_EVENT_FLAG_RESET_AFTER_SERIAL');
    }
    if (!g.isPaused) {
      g.odSum = f32(g.odSum + g.currentOD940);
      g.tempSum = f32(g.tempSum + g.mediaTemp);
      g.irSum = (g.irSum + g.IR) | 0;
      g.dataPointCount++;
    }
    if (!g.isPaused && g.sdCardAvailable && u32(currentMillis - g.previousSDLogMillis) >= 10000) {
      g.previousSDLogMillis = currentMillis;
      logAveragedDataToSD();
      g.odSum = f32(0); g.tempSum = f32(0); g.irSum = 0; g.dataPointCount = 0;
    }
    if (!g.isPaused) {
      updateStirringRamp();
      stirringON();
    }
    if (!g.isPaused) {
      const REQ = f32(0.3);
      if (g.watchdogActive) {
        const odDrop = f32(g.preMediaChangeOD - g.currentOD940);
        if (odDrop >= REQ && u32(currentMillis - g.watchdogTriggerTime) >= 5000) {
          g.watchdogActive = false;
          g.preMediaChangeOD = f32(0);
          out('$DEBUG,WATCHDOG_STATUS,INACTIVE,'); out('OD_DROP:'); out(pf(odDrop, 3));
          out(',REQUIRED:'); out(pf(REQ, 3));
          out(',ALERT_TIME_MS:'); outln(String(u32(currentMillis - g.watchdogTriggerTime)));
        }
      }
      if (g.currentOD940 >= g.dynamicThreshold && !g.mediaChangeInProgress && !g.watchdogActive &&
          u32(currentMillis - g.lastMediaChangeTime) > 10000) {
        if (g.currentOD940 >= 0.5) {
          g.preMediaChangeOD = g.currentOD940;
          out('$DEBUG,WATCHDOG_PRE_OD_SAVED,'); outln(pf(g.currentOD940, 3));
        } else {
          g.preMediaChangeOD = f32(0);
        }
        const peakOD = g.currentOD940;
        const peakUnixTime = rtcNow().unixtime;
        g.dilutionEventFlag = true;
        g.dilutionEventForSD = true;
        g.savedPeakOD = g.currentOD940;
        yield* performMediaChange();
        out('PEAK_DETECTED,'); out(pf(peakOD, 4)); out(','); out(String(peakUnixTime)); out(','); outln(g.currentMediaType);
      }
      // currentMillis was read at the top of this pass, before any media change above (code as written).
      if (!g.watchdogActive && g.preMediaChangeOD > 0 && g.mediaChangeStartTime > 0) {
        const elapsed = u32(currentMillis - g.mediaChangeStartTime);
        if (elapsed > 15000) {
          out('$DEBUG,WATCHDOG_CHECK,elapsed_ms:'); outln(String(elapsed));
          const odDrop = f32(g.preMediaChangeOD - g.currentOD940);
          if (odDrop < REQ && g.currentOD940 > 0.5) {
            g.watchdogActive = true;
            g.watchdogTriggerTime = currentMillis;
            out('$DEBUG,WATCHDOG_STATUS,ACTIVE,'); out('OD_DROP:'); out(pf(odDrop, 3));
            out(',REQUIRED:'); out(pf(REQ, 3));
            out(',PRE_OD:'); out(pf(g.preMediaChangeOD, 3));
            out(',CURRENT_OD:'); outln(pf(g.currentOD940, 3));
            g.mediaChangeStartTime = 0;
          } else {
            out('$DEBUG,WATCHDOG_STATUS,INACTIVE,'); out('OD_DROP:'); out(pf(odDrop, 3));
            out(',REQUIRED:'); out(pf(REQ, 3));
            out(',CURRENT_OD:'); outln(pf(g.currentOD940, 3));
            g.preMediaChangeOD = f32(0);
            g.mediaChangeStartTime = 0;
          }
        }
      }
    }

    const lcdUpdateInterval = g.isPaused ? 500 : 2000;
    if ((g.forceLCDUpdate || u32(currentMillis - g.s_lastLCDUpdate) > lcdUpdateInterval) && !g.showingSDError) {
      g.s_lastLCDUpdate = currentMillis;
      g.forceLCDUpdate = false;
      lcd.clear();
      if (u32(millis() - g.s_lastLCDDebug) > 5000) {
        g.s_lastLCDDebug = millis();
        out('$DEBUG,LCD_UPDATE,isPaused:'); out(g.isPaused ? 'TRUE' : 'FALSE');
        out(',watchdog:'); out(g.watchdogActive ? 'TRUE' : 'FALSE');
        out(',sdCard:'); outln(g.sdCardAvailable ? 'TRUE' : 'FALSE');
      }
      if (g.isPaused) {
        outln('$DEBUG,LCD_DISPLAY,PAUSED');
        drawPausedLCD(g.watchdogActive);
        out('$LCD_CONTENT,'); out('PAUSED');
        if (g.watchdogActive) out(' + WATCHDOG');
        out('|Cycle:'); out(String(g.currentCycle)); out(' Step:'); out(String(g.currentStep)); out('/'); out(String(g.totalProgramSteps));
        out('|Press any button|to resume'); outln();
        outln('$DEBUG,LCD_CONTENT_SENT,PAUSED');
      } else if (g.watchdogActive) {
        outln('$DEBUG,LCD_DISPLAY,WATCHDOG');
        lcd.print('WATCHDOG ACTIVE!');
        lcd.setCursor(0, 1); lcd.print('Media LOCKED');
        lcd.setCursor(0, 2); lcd.print('OD must drop');
        lcd.setCursor(0, 3); lcd.print('Current: '); lcd.print(pf(g.currentOD940, 2));
        out('$LCD_CONTENT,'); out('WATCHDOG ACTIVE!|Media LOCKED|OD must drop|Current: '); out(pf(g.currentOD940, 2)); outln();
      } else if (!g.sdCardAvailable) {
        outln('$DEBUG,LCD_DISPLAY,SD_ERROR');
        lcd.print('SD CARD ERROR!');
        lcd.setCursor(0, 1); lcd.print('PAUSED');
        lcd.setCursor(0, 2); lcd.print('Insert SD & Unpause');
        lcd.setCursor(0, 3); lcd.print('to resume experiment');
        yield 50;
        outln('$LCD_CONTENT,SD CARD ERROR!|PAUSED|Insert SD & Unpause|to resume experiment');
      } else {
        outln('$DEBUG,LCD_DISPLAY,NORMAL');
        lcd.setCursor(0, 0);
        const l1 = `Cycle:${g.currentCycle} Step:${g.currentStep}/${g.totalProgramSteps}`;
        const l2 = `OD:${pf(g.currentOD940, 2)} IR:${g.IR}`;
        const med = g.currentMediaType === 'POSITIVE' ? 'POS' : g.currentMediaType === 'NEGATIVE' ? 'NEG' : 'NEU';
        const ledPercent = Math.trunc(f32(f32(g.currentLEDBrightness / 4095.0) * 100));
        const l3 = `Media:${med} LED${g.currentLEDPin}:${ledPercent}%`;
        const l4 = `Media Temp:${pf(g.mediaTemp, 1)}C`;
        lcd.print('Cycle:'); lcd.print(g.currentCycle); lcd.print(' Step:'); lcd.print(g.currentStep); lcd.print('/'); lcd.print(g.totalProgramSteps);
        lcd.setCursor(0, 1); lcd.print('OD:'); lcd.print(pf(g.currentOD940, 2)); lcd.print(' IR:'); lcd.print(g.IR);
        lcd.setCursor(0, 2); lcd.print('Media:'); lcd.print(med); lcd.print(' LED'); lcd.print(g.currentLEDPin); lcd.print(':'); lcd.print(ledPercent); lcd.print('%');
        lcd.setCursor(0, 3); lcd.print('Media Temp:'); lcd.print(pf(g.mediaTemp, 1)); lcd.print('C');
        out('$LCD_CONTENT,'); out(l1); out('|'); out(l2); out('|'); out(l3); out('|'); out(l4); outln();
      }
    }
  }

  // =================================================================================================
  // Scheduler
  // =================================================================================================
  function advanceTo(target) {
    let guard = 0;
    for (;;) {
      if (!gen || wakeAt > target) break;
      if (wakeAt > simNow) { physicsTo(wakeAt); simNow = wakeAt; }
      const r = gen.next();
      if (r.done) { gen = null; break; }
      if (r.value === IDLE) { wakeAt = Infinity; continue; }
      wakeAt = simNow + (r.value > 0 ? r.value : 0);
      if (++guard > 20000000) throw new Error('fwsim: runaway firmware loop');
    }
    if (target > simNow) { physicsTo(target); simNow = target; }
  }
  function wake() { if (gen && wakeAt === Infinity) wakeAt = simNow; }

  function resetHardwareOnMcuReset() {
    // The MCU pins go to inputs: stirring and heater drivers stop at once. The motor shield, LED driver and LCD
    // keep their state until setup() initialises them again.
    hw.stirPwm = 0; hw.heaterPwm = 0; hw.heaterOn = false;
  }
  function startProgram(cause) {
    resetHardwareOnMcuReset();
    g = null; rx = ''; rxAccept = false; blocked = null;
    sdLib.begun = false;
    if (!flashed) { gen = null; phase = 'unflashed'; wakeAt = Infinity; }
    else { gen = program(); phase = 'bootloader'; wakeAt = simNow; }
    emit('fw:reset', { cause, t: simNow });
  }
  function powerOff() {
    gen = null; g = null; phase = 'off'; wakeAt = Infinity; rx = ''; rxAccept = false; blocked = null;
    sdLib.begun = false;
    hw.lcd.clear(); hw.backlight = false;
    for (let n = 1; n <= 4; n++) { hw.motors[n].dir = 'RELEASE'; hw.motors[n].speed = 0; }
    hw.stirPwm = 0; hw.heaterPwm = 0; hw.heaterOn = false;
    hw.tlcBuf.fill(0); hw.tlc.fill(0); hw.tlcAvg.fill(0);
    emit('fw:power', { on: false, t: simNow });
  }
  function powerOn() {
    hw.lcd.clear();
    hw.backlight = true;          // SIMULATED: the LCD backpack's I/O expander powers up with the backlight on
    hw.tlcBuf.fill(0); hw.tlc.fill(0);
    for (let n = 1; n <= 4; n++) { hw.motors[n].dir = 'RELEASE'; hw.motors[n].speed = 0; }
    emit('fw:power', { on: true, t: simNow });
    startProgram('power');
  }

  function applyInputs(p) {
    const wasPowered = isPowered();
    if (p.usb !== undefined) inputs.usb = !!p.usb;
    if (p.power12v !== undefined) inputs.power12v = !!p.power12v;
    if (p.sd !== undefined) {
      const ins = !!p.sd;
      if (ins && !inputs.sd) card.session++;
      inputs.sd = ins;
    }
    if (typeof p.ambientC === 'number') inputs.ambientC = p.ambientC;
    if (p.pumpsToVial !== undefined) inputs.pumpsToVial = !!p.pumpsToVial;
    if (Array.isArray(p.pumpFlow)) inputs.pumpFlow = p.pumpFlow.slice(0, 4);
    if (p.growth !== undefined) inputs.growth = p.growth;
    if (p.thermistors) Object.assign(inputs.thermistors, p.thermistors);
    if (p.vial) {
      const v = p.vial;
      if (v.present !== undefined && !!v.present !== vial.present) {
        vial.present = !!v.present;
        if (vial.present) {
          vial.liquid = v.liquid || vial.liquid || 'none';
          vial.volumeMl = typeof v.volumeMl === 'number' ? v.volumeMl : (vial.liquid === 'none' ? 0 : SIM.VIAL_DEFAULT_ML);
          vial.od = typeof v.od600 === 'number' ? v.od600 : 0;
          lastVialIn.liquid = v.liquid; lastVialIn.od600 = v.od600; lastVialIn.volumeMl = v.volumeMl;
        }
      }
      if (v.liquid !== undefined && v.liquid !== lastVialIn.liquid) {
        vial.liquid = v.liquid; lastVialIn.liquid = v.liquid;
        if (vial.liquid !== 'none' && vial.volumeMl <= 0 && v.volumeMl === undefined) vial.volumeMl = SIM.VIAL_DEFAULT_ML;
      }
      if (v.od600 !== undefined && v.od600 !== lastVialIn.od600) { vial.od = typeof v.od600 === 'number' ? v.od600 : 0; lastVialIn.od600 = v.od600; }
      if (v.volumeMl !== undefined && v.volumeMl !== lastVialIn.volumeMl) { vial.volumeMl = v.volumeMl; lastVialIn.volumeMl = v.volumeMl; }
      if (v.tempC !== undefined && v.tempC !== lastVialIn.tempC) { if (typeof v.tempC === 'number') phys.mediaC = v.tempC; lastVialIn.tempC = v.tempC; }
    }
    const nowPowered = isPowered();
    if (!wasPowered && nowPowered) powerOn();
    else if (wasPowered && !nowPowered) powerOff();
  }

  // ---------------- snapshots and events ----------------
  function lcdRows() { return isPowered() ? hw.lcd.rows() : ['', '', '', ''].map(() => ' '.repeat(20)); }
  function outputsSnapshot() {
    const powered = isPowered();
    const p12 = powered && inputs.power12v;
    let pump = 0;
    for (let n = 1; n <= 4; n++) if (hw.motors[n].dir === 'BACKWARD') { pump = n; break; }
    return {
      powered, power12v: inputs.power12v,
      pump, pumpDir: pump ? hw.motors[pump].dir : 'RELEASE', pumpActive: pump > 0 && p12,
      pumpSpeed: pump ? hw.motors[pump].speed : 0,
      pumps: [1, 2, 3, 4].map((n) => ({ n, dir: hw.motors[n].dir, speed: hw.motors[n].speed, active: hw.motors[n].dir === 'BACKWARD' && p12 })),
      pumpPulses: hw.pulses.slice(1), pumpMl: hw.pumpMl.slice(1).map((v) => Math.round(v * 1000) / 1000),
      stir: hw.stirPwm > 0, stirSpeed: hw.stirPwm, stirActive: hw.stirPwm > 0 && p12,
      stirDuty: hw.stirPwm <= 0 ? 0 : Math.min(255, hw.stirPwm) / 255,
      heaterPWM: hw.heaterOn ? hw.heaterPwm : 0, heaterActive: hw.heaterOn && hw.heaterPwm > 0 && p12,
      led940: hw.tlc[0], leds: hw.tlc.slice(0, 16),
      ledsAvg: hw.tlcAvg.map((v) => Math.round(v)),
    };
  }
  function stateSnapshot() {
    const G = g;
    const dt = rtcNow();
    const cfg = G ? {
      incubationSetpointTemp: G.incubationSetpointTemp, OD940LEDBrightness: G.OD940LEDBrightness, motorStirringSpeed: G.motorStirringSpeed,
      pumpSpeeds: [G.pumpOneSpeed, G.pumpTwoSpeed, G.pumpThreeSpeed, G.pumpFourSpeed], threshold: G.dynamicThreshold,
      cyclesPerLEDChange: G.cyclesPerLEDChange, maxDispensations: G.max_dispensations,
      irLower: G.irLower, odLower: G.odLower, irMidLow: G.irMidLow, odMidLow: G.odMidLow,
      irMidHigh: G.irMidHigh, odMidHigh: G.odMidHigh, irUpper: G.irUpper, odUpper: G.odUpper,
      inverseA: G.inverseA, inverseB: G.inverseB, useInverse: G.useInverse,
    } : null;
    return {
      powered: isPowered(), flashed, phase, blocked,
      machine: G ? (G.machineState === 1 ? 'standby' : 'menu') : null,
      isRunning: !!(G && G.isRunning), isPaused: !!(G && G.isPaused),
      sdInserted: inputs.sd, sdOk: !!(G && G.sdCardAvailable), showingSDError: !!(G && G.showingSDError),
      cycle: G ? G.currentCycle : null, step: G ? G.currentStep : null, totalSteps: G ? G.totalProgramSteps : null,
      mediaType: G ? G.currentMediaType : null, ledPin: G ? G.currentLEDPin : null, ledBrightness: G ? G.currentLEDBrightness : null,
      ledCalibrationMode: !!(G && G.ledCalibrationMode),
      threshold: G ? G.dynamicThreshold : null, od: G ? G.currentOD940 : null, ir: G ? G.IR : null,
      mediaTemp: G ? G.mediaTemp : null, plateTemp: G ? G.heaterPlateTemp : null, ambientTemp: G ? G.ambientTemp : null,
      heaterOutput: G ? G.outputPWM : null, stirringSpeed: G ? G.motorStirringSpeed : null,
      watchdog: !!(G && G.watchdogActive), calibrationSet: !!(G && G.calibrationSet), dataFileOpen: !!(G && G.dataFileOpen),
      millis: G ? millis() : 0, rxPending: rx.length,
      config: cfg,
      program: G ? G.stepProgram.slice(0, Math.max(0, Math.min(15, G.totalProgramSteps))).map((s, i) => ({ step: i + 1, ...s })) : [],
      ledCalibration: G ? G.ledCalibration.map((c) => ({ ...c })) : [],
      rtc: { lostPower: rtc.osf, unix: dt.unixtime, text: `${dt.year}/${dt.month}/${dt.day} ${dt.hour}:${dt.minute}:${dt.second}` },
      physics: { simulated: true, mediaC: phys.mediaC, plateC: phys.plateC, ambientC: inputs.ambientC, vial: { ...vial } },
    };
  }
  function flushEvents(force = false) {
    if (muted) return;
    const rows = lcdRows();
    const lk = rows.join('\n') + '|' + (isPowered() && hw.backlight);
    if (force || lk !== last.lcd) { last.lcd = lk; emit('fw:lcd', { lines: rows, backlight: isPowered() && hw.backlight }); }
    const o = outputsSnapshot();
    const ok = JSON.stringify([o.powered, o.power12v, o.pump, o.pumpActive, o.stir, o.stirSpeed, o.stirActive, o.heaterPWM, o.heaterActive, o.leds]);
    if (force || ok !== last.outputs) { last.outputs = ok; emit('fw:outputs', o); }
    const s = stateSnapshot();
    const sk = JSON.stringify([s.powered, s.flashed, s.phase, s.blocked, s.machine, s.isRunning, s.isPaused, s.sdInserted, s.sdOk,
      s.cycle, s.step, s.totalSteps, s.mediaType, s.threshold, s.od, s.ir, s.watchdog, s.config, s.program, s.rtc.lostPower]);
    if (force || sk !== last.state) { last.state = sk; emit('fw:state', s); }
  }

  function rxPush(line) {               // bytes into the Arduino's serial receive buffer
    if (!isPowered() || !rxAccept) return false;
    let s = String(line) + '\n';
    if (Number.isFinite(opt.rxBufferBytes)) s = s.slice(0, Math.max(0, opt.rxBufferBytes - rx.length));
    rx += s;
    wake();
    return true;
  }

  function advanceMuted(ms) {
    const before = simNow;
    advanceTo(simNow + ms);
    if (now) clockOffset += simNow - before;
  }
  function settle(maxMs = 600000) {   // run until the firmware is waiting for input again
    let t = 0;
    const start = passCount;
    while (t < maxMs) {
      advanceMuted(50); t += 50;
      if (!gen) return;
      if (phase === 'loop' && rx.length === 0 && blocked === null && passCount > start + 1) return;
    }
  }

  // =================================================================================================
  // Public API
  // =================================================================================================
  const fw = {
    V1_SKETCH,
    SIM,
    SIMULATED_VALUES,

    /** Advance the simulation by dtSeconds (or to the `now` clock when one was given). */
    tick(dtSeconds = 0) {
      const target = now ? now() + clockOffset : simNow + Math.max(0, dtSeconds) * 1000;
      advanceTo(target);
      flushEvents();
    },

    /** Physical facts from the 3D world (any subset). */
    setInputs(p = {}) { applyInputs(p); flushEvents(); },
    get inputs() { return { ...inputs, thermistors: { ...inputs.thermistors }, pumpFlow: inputs.pumpFlow.slice(), vial: { ...vial } }; },

    /** The board restarts (port open, IDE upload): setup() from the top. No effect when unpowered. */
    reset() { if (isPowered()) { startProgram('reset'); flushEvents(); } },

    /** The Arduino IDE uploaded a sketch. Only the V1 firmware runs this simulator. Needs USB. */
    flash(sketchName) {
      if (!inputs.usb) return false;
      flashed = String(sketchName || '').replace(/^.*[\\/]/, '') === V1_SKETCH;
      rtc.compileEpoch = naiveLocalEpoch();           // __DATE__ __TIME__: local time of the compiling computer
      startProgram('flash');
      flushEvents();
      return true;
    },
    get isFlashed() { return flashed; },

    /** A command line from the host (newline added). Queued; read only where loop() reads it. */
    write(line) {
      // Commands arrive over the USB cable only; bytes sent while the bootloader runs are not seen by the sketch.
      if (!inputs.usb) return false;
      return rxPush(line);
    },

    /** Every line the firmware prints (text without CR LF). Returns an unsubscribe function. */
    onLine(cb) { lineListeners.add(cb); return () => lineListeners.delete(cb); },

    /** Press and release a faceplate button: 'UP' | 'SEL' | 'DOWN'. */
    button(name, holdMs = SIM.BUTTON_HOLD_MS) {
      const b = btn[String(name).toUpperCase()];
      if (!b) return false;
      b.until = simNow + holdMs;
      wake();
      return true;
    },
    /** Hold (down=true) or release a button explicitly. */
    setButton(name, down) {
      const b = btn[String(name).toUpperCase()];
      if (!b) return false;
      b.held = !!down;
      wake();
      return true;
    },

    get lcd() { return lcdRows(); },
    get backlight() { return isPowered() && hw.backlight; },
    get outputs() { return outputsSnapshot(); },
    get state() { return stateSnapshot(); },
    get sdFiles() { return { ...card.files }; },
    /** Replace the card's contents (e.g. a new empty card: {}). */
    setCardFiles(files = {}) { card.files = { ...files }; },
    get now() { return simNow; },
    get serialLog() { return log.slice(); },
    get rxPending() { return rx; },

    /**
     * Jump to a state for entering practice at a later step. Runs silently (no lines, one set of events at the end).
     * The firmware is re-booted from the top (silently) so its RAM matches what setup() loads from the card.
     * p: { flashed, powered (true: make sure the board has power; adds USB if neither input gives it),
     *      usb, power12v, sd, vial, ambientC, sdFiles, sdHasFiles (config.txt and cycler.csv exist, created if missing),
     *      rtcSynced (RTC set to UTC, as Sync Clocks does),
     *      config: firmware names (incubationSetpointTemp, OD940LEDBrightness, motorStirringSpeed, pumpSpeeds[4],
     *              threshold, cyclesPerLEDChange, maxDispensations, irLower, odLower, irMidLow, odMidLow, irMidHigh,
     *              odMidHigh, irUpper, odUpper, inverseA, inverseB, useInverse) or the interface's config_data names
     *              (temperature, stirring_speed, led_brightness, threshold, max_dispensations, pump_speeds,
     *              ir_low/od_low, ir_mid1/od_mid1, ir_mid2/od_mid2, ir_high/od_high, inverseA, inverseB, useInverse);
     *              written to config.txt (defaults for keys not given), as SAVE_CONFIG_TO_SD would have,
     *      program: { steps: [{ mediaType, ledBrightness }], cyclesPerLEDChange } written to cycler.csv,
     *      oevoCsv: 'header' | string, booted (default true), commands: [...] (sent in order after boot),
     *      running (true: the firmware side of Start Fresh: STOP, INIT_SD_CARD, SD_WRITE_HEADER, JUMP_TO,1,1,
     *               SAVE_CONFIG_TO_SD, START_TURBIDOSTAT, CHECK_SD_STATUS; with fresh:false only START_TURBIDOSTAT, as Resume),
     *      fresh, paused }
     */
    preset(p = {}) {
      muted = true;
      try {
        if (p.flashed !== undefined) { flashed = !!p.flashed; if (flashed && rtc.compileEpoch === null) rtc.compileEpoch = naiveLocalEpoch(); }
        const inp = {};
        for (const k of ['usb', 'power12v', 'sd', 'vial', 'ambientC', 'pumpsToVial', 'pumpFlow', 'growth', 'thermistors']) if (k in p) inp[k] = p[k];
        const wasPowered = isPowered();
        if (p.powered === true && !('usb' in p) && !('power12v' in p) && !wasPowered) inp.usb = true;
        applyInputs(inp);
        if (p.sdFiles) card.files = { ...p.sdFiles };
        if (p.rtcSynced) rtcAdjust(Math.floor(opt.wallClock() / 1000));
        if (p.config || p.program || p.sdHasFiles) {
          const T = freshGlobals();
          initializeDefaultProgramOn(T);
          applyPresetConfig(T, p.config || {});
          if (p.program) {
            const st = p.program.steps || [];
            T.totalProgramSteps = Math.max(1, Math.min(15, st.length));
            st.slice(0, 15).forEach((s, i) => Object.assign(T.stepProgram[i], {
              mediaType: String(s.mediaType || 'NEUTRAL').slice(0, 8), ledBrightness: i16(s.ledBrightness | 0), temperature: f32(30),
            }));
            const c = p.program.cyclesPerLEDChange ?? p.program.cycles_per_led;
            if (c) T.cyclesPerLEDChange = i16(c | 0);
          }
          if (p.config || (p.sdHasFiles && findName('config.txt') === null)) card.files[findName('config.txt') || 'config.txt'] = configTextOf(T);
          if (p.program || (p.sdHasFiles && findName('cycler.csv') === null)) card.files[findName('cycler.csv') || 'cycler.csv'] = cyclerTextOf(T);
        }
        if (p.oevoCsv !== undefined) card.files[findName('OEVO.csv') || 'OEVO.csv'] = p.oevoCsv === 'header' ? OEVO_HEADER + '\r\n' : String(p.oevoCsv);
        if (isPowered()) {
          if (!wasPowered || p.booted !== false || p.flashed !== undefined) startProgram('preset');
          if (flashed && p.booted !== false) {
            let t = 0;
            while (t < 20000 && !(phase === 'loop' && wakeAt === Infinity)) { advanceMuted(50); t += 50; }
            const cmds = [...(p.commands || [])];
            if (p.running) {
              if (p.fresh === false) cmds.push('START_TURBIDOSTAT');
              else cmds.push('STOP', 'INIT_SD_CARD', 'SD_WRITE_HEADER', 'JUMP_TO,1,1', 'SAVE_CONFIG_TO_SD', 'START_TURBIDOSTAT', 'CHECK_SD_STATUS');
            }
            if (p.paused) cmds.push('PAUSE');
            for (const c of cmds) { rxPush(c); settle(); }
            if (cmds.length) advanceMuted(300);
          }
        }
      } finally {
        muted = false;
      }
      flushEvents(true);
    },

    /** Internal globals (read only, for tests and debugging). */
    get internals() { return g; },
  };
  return fw;
}

export default createFirmware;

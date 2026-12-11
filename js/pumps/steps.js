// Replacing the DC peristaltic pump motors on an assembled OpenEvo. The Assembly Manual has no replacement
// procedure, so these steps undo and repeat its pump steps (Hardware Mounting 29, 30 and 69; Function
// Testing 1-5, with the firmware's calibration menu in place of steps 6-7). Steps taken from the manual
// carry its text word for word (js/manual.js); everything else is marked as not in the manual.
// `sel` is the list of pumps being replaced (0-3 = M1-M4).
import { MANUAL } from '../manual.js';

export const CHAPTERS = [
  { id: 'start', name: 'Before you start', color: '#64748b' },
  { id: 'out', name: 'Take the old pump out', color: '#dc2626' },
  { id: 'prep', name: 'Prepare the new pump', color: '#2563eb' },
  { id: 'in', name: 'Install the new pump', color: '#7c3aed' },
  { id: 'test', name: 'Test and recalibrate', color: '#0d9488' },
];

// camera presets [position, target] (world mm; the robot's LCD faces +z)
export const VIEWS = {
  hero: [[420, 320, 420], [10, 50, -50]],
  back: [[330, 230, -560], [70, 30, -235]],
  identify: [[-200, 360, 110], [0, 25, -90]],
  overBack: [[-130, 500, -500], [-12, 30, -150]],
  shieldL: [[-310, 370, -440], [25, 70, -130]],
  liftB: [[330, 430, -580], [10, 40, -240]],
  bench: [[190, 600, -630], [180, 18, -362]],
  lcd: [[90, 120, 330], [0, 40, 125]],
  lcdWide: [[-110, 215, 430], [15, 48, 108]],
  lcdSave: [[-70, 185, 390], [15, 42, 115]],
  prime: [[-260, 270, 330], [25, 45, 20]],
  calibL: [[-430, 320, 240], [-100, 105, -40]],
  calibR: [[430, 320, 240], [100, 105, -40]],
};

// Pump wires on the Motor Shield, as the step 69 photo shows them: each motor across its own pair of
// terminals, the unmarked (+) wire in the outer hole and the marked wire in the inner hole; the GND
// position between M1 and M2 (and between M3 and M4) stays empty.
export const TERM = [['M1a', 'M1b'], ['M2b', 'M2a'], ['M3a', 'M3b'], ['M4b', 'M4a']];
// the screwdriver works outer hole first when loosening and inner hole first when tightening, so it never leans over a wire still in place
const LOOSEN_ORDER = ['M1a', 'M1b', 'M2b', 'M2a', 'M3a', 'M3b', 'M4b', 'M4a'], TIGHTEN_ORDER = ['M1b', 'M1a', 'M2a', 'M2b', 'M3b', 'M3a', 'M4a', 'M4b'];
export const TERM_LABEL = { M1a: 'M1 +', M1b: 'M1 −', M2a: 'M2 −', M2b: 'M2 +', M3a: 'M3 +', M3b: 'M3 −', M4a: 'M4 −', M4b: 'M4 +' };
// speeds in the repository's CONFIG.TXT (pumpOneSpeed ... pumpFourSpeed)
export const CONFIG_SPEED = [1161, 1140, 1140, 1160];
// timing of the calibration step (seconds): priming in PRIME PUMPS, then CALIBRATE PUMP n (firmware: SELECT
// steps to the next pump, DOWN runs the pump for 1 s, holding SELECT leaves a state, DOWN on the menu scrolls)
export function calTimes(p, from) {
  const presses = (p - from + 4) % 4, runAt = presses * 0.5 + 0.4, runEnd = runAt + 4.2;
  const scroll = (4 + p) * 0.5, openAt = 1.0 + scroll + 0.6, dispAt = openAt + 1.2, adjAt = dispAt + 11.0;
  return { presses, runAt, runEnd, primeDur: runEnd + 0.5, scroll, openAt, dispAt, adjAt, menuDur: adjAt + 2.0 };
}

const OLD = i => 'pump' + i, NEW = i => 'newPump' + i;
const mark = (name, delay = 0) => ['stage', 'tmark', { name, at: 0, parallel: true, delay }];
// actions at explicit times from the start of a step's schedule (so both hands and the parts they move keep time); a wait closes it
function Seq() {
  const acts = []; let end = 0;
  return {
    put(t, act, dur = 0) { const a = act.slice(), k = a[0] === 'move' ? 3 : 2; a[k] = { ...(a[k] || {}), delay: t, parallel: true }; acts.push(a); end = Math.max(end, t + dur); return t + dur; },
    get end() { return end; },
    list(extra = 0.2) { return [...acts, ['wait', end + extra]]; },
  };
}

export function makeSteps(sel, ctx) {
  const one = sel.length === 1, p0 = sel[0];
  const Mn = i => `M${i + 1}`;
  const tubes = sel.flatMap(i => [`pumpTube${i}in`, `pumpTube${i}out`]);
  const used = t => sel.some(i => TERM[i].includes(t)), terms = LOOSEN_ORDER.filter(used), termsIn = TIGHTEN_ORDER.filter(used);
  const wiresAt = t => sel.flatMap(i => [TERM[i][0] === t ? `${i}P` : null, TERM[i][1] === t ? `${i}N` : null]).filter(Boolean);
  const props = sel.flatMap(i => [`prep:new_pump${i}P`, `prep:new_pump${i}N`]);
  const side = p0 >= 2 ? 'R' : 'L';
  const rig = ctx.rigIds(p0);
  const termLabels = terms.map(t => ({ at: ctx.screw[t], text: TERM_LABEL[t] }));
  const aside = ctx.aside || { probe: false, braids: [] };
  const ct = calTimes(p0, sel[sel.length - 1]);
  const pumpOf = id => +id.match(/\d/)[0];
  const H = ctx.hand, HD = s => 'hand' + s, LEAD = 0.7;
  const other = s => s === 'R' ? 'L' : 'R';

  // ---- hands: in from the person's side, moves between grasps, out again; finger poses and live tracks as timing marks
  const shown = { R: false, L: false };
  function hGo(Q, t, s, spec, who, dur = 0.75, arc) {
    if (!shown[s]) { shown[s] = true; return Q.put(t, ['in', HD(s), { to: spec, from: H.from(spec, who, s), dur: dur + 0.15 }], dur + 0.15); }
    return Q.put(t, ['move', HD(s), spec, arc == null ? { dur } : { dur, arc }], dur);
  }
  const hSet = (Q, t, s, spec) => Q.put(t, ['move', HD(s), spec, { dur: 0.04, arc: 0 }], 0.04);   // re-anchor the hand under a live track
  const hOut = (Q, t, s, who, dur = 0.6) => { if (!shown[s]) return t; shown[s] = false; return Q.put(t, ['out', HD(s), { dir: H.away(who, s), dur }], dur); };   // only a hand that is out
  const hPose = (Q, t, s, pose, dur = 0.25) => { Q.put(t, mark(`hp|${s}|${pose}|${dur}`)); return t + dur; };
  const hTrack = (Q, t0, t1, s, kind, args) => { const id = H.track(s, kind, args); Q.put(t0, mark(`ht|${id}|0`)); Q.put(t1, mark(`ht|${id}|1`)); return t1; };
  // a series of presses at given times (from the schedule's start): [time the button is down, button, hold]
  function hPresses(Q, s, who, list) {
    let t = null, cur = null;
    for (const [at0, id, hold] of list) {
      if (t == null) { const ti = Math.max(-0.6, at0 - 1.15); hPose(Q, ti - 0.15, s, 'press', 0.4); t = hGo(Q, ti, s, H.press(s, id, who, -12), who, 0.8); cur = id; }
      if (id !== cur) t = Q.put(Math.max(t, at0 - 0.36), ['move', HD(s), H.press(s, id, who, -10), { dur: 0.22, arc: 0 }], 0.22);
      const at = Math.max(at0, t + 0.12);
      Q.put(at - 0.12, ['move', HD(s), H.press(s, id, who, 0.8), { dur: 0.12, arc: 0 }], 0.12);
      t = Q.put(at + hold, ['move', HD(s), H.press(s, id, who, -10), { dur: 0.14, arc: 0 }], 0.14);
      cur = id;
    }
    return t;
  }
  // tools set down on the bench and picked up again: carried to a hover over their place, let go, then they settle into it
  function toolDown(Q, t, s, tool, R, who) {
    t = Q.put(t, ['move', tool, R.hover, { dur: 1.1 }], 1.1);
    hPose(Q, t, s, 'relax', 0.25); t = Q.put(t, ['move', HD(s), R.handAbove, { dur: 0.35, arc: 0 }], 0.35);
    Q.put(t - 0.15, ['move', tool, R.rest, { dur: 0.3, arc: 0 }], 0.3);
    return t;
  }
  function toolUp(Q, t, s, tool, R, hold, who, pose) {
    hPose(Q, t, s, 'open', 0.3); t = hGo(Q, t, s, R.handAboveRest, who, 0.85);
    t = Q.put(t, ['move', HD(s), hold, { dur: 0.35, arc: 0 }], 0.35); hPose(Q, t - 0.3, s, pose, 0.3);
    return Q.put(t, ['move', tool, R.hover, { dur: 0.35, arc: 0 }], 0.35);
  }

  // ---- the screwdriver on the Motor Shield terminals (right hand); dir +1 loosens (counter-clockwise from above), -1 tightens
  const sdHold = who => H.screwdriver('R', who);
  const sdRest = who => H.toolRest('screwdriver', 300, -105, 90, H.who(who).f, sdHold(who));   // the palm faces away from the person: that side down
  let sdOnBench = false;
  function screwRun(Q, t, dir, order, who, perTerm) {
    const pose = (term, up) => ctx.screwPose(term, up, 0), R = sdRest(who);
    if (sdOnBench) { t = toolUp(Q, t, 'R', 'screwdriver', R, sdHold(who), who, 'pinchTool'); t = Q.put(t, ['move', 'screwdriver', pose(order[0], true), { dur: 1.1 }], 1.1); }
    else { Q.put(t, ['in', 'screwdriver', { to: pose(order[0], true), from: H.away(who, 'R'), dur: 1.1 }]); Q.put(t, ['in', HD('R'), { to: sdHold(who), from: [0, 0.01, 0], dur: 1.1 }]); shown.R = true; hPose(Q, t, 'R', 'pinchTool', 0.05); t += 1.1; }
    order.forEach((term, k) => {
      if (k > 0) t = Q.put(t, ['move', 'screwdriver', pose(term, true), { dur: 0.5, arc: 0 }], 0.5);
      if (perTerm.before) t = perTerm.before(t, term);
      t = Q.put(t, ['move', 'screwdriver', pose(term, false), { dur: 0.4, arc: 0 }], 0.4);
      const tTurn = t;
      for (let j = 0; j < 3; j++) { Q.put(t, mark(`r|screwdriver|${dir * 110}|0.3`)); t += 0.34; }
      if (perTerm.after) t = perTerm.after(t, term, tTurn);
      t = Q.put(t, ['move', 'screwdriver', pose(term, true), { dur: 0.36, arc: 0 }], 0.36);
    });
    t = toolDown(Q, t, 'R', 'screwdriver', R, who); sdOnBench = true;
    return hOut(Q, t, 'R', who);
  }
  // which hand: the right one for M1/M2 (on the person's right, behind the robot), the left one for M3/M4
  const handFor = i => i < 2 ? 'R' : 'L';

  const S = [];
  const add = st => S.push({ minDur: 6, ...st });

  // ------------------------------------------------------------ Before you start
  add({ id: 'start', ch: 'start', title: 'The machine as it is', cam: 'hero', fx: { lcd: 'menu' },
    note: `This shows how to replace ${one ? `pump ${Mn(p0)}` : 'the DC peristaltic pump motors'} on an OpenEvo that is already built. The Assembly Manual has no replacement procedure, so these steps undo and repeat its pump steps: Hardware Mounting 29, 30 and 69, and Function Testing 1–5. The firmware’s calibration menu takes the place of Function Testing 6–7.\n\nSteps from the manual show its text word for word. Everything else is marked “Not in the manual”. The hands show one way to do each step, working mostly from behind the robot; they are not in the manual.`,
    do: [['glow', sel.map(OLD), { stag: 0.2, dur: 2 }]], labels: sel.map(i => ({ part: OLD(i), text: Mn(i) })) });

  // ------------------------------------------------------------ Take the old pump out
  { const Q = Seq(), who = 'backL';
    hPose(Q, 0, 'R', 'press', 0.4);
    let t = hGo(Q, 0, 'R', H.press('R', 'rocker', who, -12), who, 0.85);
    Q.put(t - 0.2, ['glow', 'rocker', { dur: 1.2 }]);
    t = Q.put(t, ['move', HD('R'), H.press('R', 'rocker', who, 0.8), { dur: 0.14, arc: 0 }], 0.14); Q.put(t, mark('t|lcdOff'));
    t = Q.put(t + 0.2, ['move', HD('R'), H.press('R', 'rocker', who, -12), { dur: 0.16, arc: 0 }], 0.16);
    hPose(Q, t, 'R', 'open', 0.3);
    t = hGo(Q, t + 0.1, 'R', H.plug('R', who), who, 0.8); hPose(Q, t - 0.3, 'R', 'pinchBig', 0.3); t += 0.05;
    t = Q.put(t, ['move', 'psuCable', { shift: [0, 0, -34] }, { arc: 0, dur: 1.3 }], 1.3);
    hPose(Q, t, 'R', 'relax', 0.3); hOut(Q, t + 0.2, 'R', who);
    add({ id: 'power', ch: 'out', title: 'Turn it off and unplug it', cam: 'back', notIn: true, fx: { lcd: 'menu' }, person: who,
      note: 'Turn off the Rocker Switch, then unplug the 12v 5A Power Supply from the barrel jack at the back of Module E (motherboard). Keep it unplugged until the new pump is wired in.',
      do: Q.list(), labels: [{ part: 'rocker', text: 'Rocker Switch' }, { part: 'jack', text: 'barrel jack' }] }); }

  { const Q = Seq(), who = 'back';
    Q.put(0, ['glow', sel.map(OLD), { stag: 0.25, dur: 2 }]); hPose(Q, 0, 'R', 'point', 0.4);
    let t = 0.3; for (const i of sel) { t = hGo(Q, t, 'R', H.point('R', OLD(i), who), who, 0.8); t += one ? 2.4 : 1.0; }
    hOut(Q, t, 'R', who);
    add({ id: 'identify', ch: 'out', title: one ? `Find pump ${Mn(p0)}` : 'Which pump is which', cam: 'identify', minDur: 7, person: who,
      src: [{ ref: 'Hardware Mounting step 69 (first sentences)', text: MANUAL.hardware[69].split('. ').slice(0, 2).join('. ') + '.' }],
      note: 'Not in the manual: in the firmware in the repository (easyEVOTypeD.ino), pump 1 is the neutral media line, 2 the positive selection line, 3 the negative selection line and 4 the waste line (wastePumpNumber = 4). Function Testing step 3 lists them left to right as NEU, WST, POS, NEG instead. Either way, a new pump in the same place, with the same tubing back on it, changes nothing.',
      do: Q.list(), labels: [0, 1, 2, 3].map(i => ({ part: OLD(i), text: Mn(i), badge: true })) }); }

  { const Q = Seq(), who = 'back'; let t = 0, last = null;
    if (aside.probe) {   // unplug the thermistor cable from the needle and lay it back over the motherboard
      t = hGo(Q, 0, 'R', H.header('R', who), who, 0.9); hPose(Q, t - 0.3, 'R', 'pinchBig', 0.3);
      Q.put(t, mark('t|probeUp')); hSet(Q, t + 1.6, 'R', H.headerRest('R', who)); hTrack(Q, t, t + 1.64, 'R', 'probe', { who }); t += 1.68;
      hPose(Q, t, 'R', 'open', 0.3); t += 0.2; last = 'R';
    }
    // one segment at a time, the right hand for M1/M2 and the left for M3/M4; M2's outlet after its inlet (it drifts toward the inlet's place)
    const order = tubes.slice().sort((a, b) => (handFor(pumpOf(a)) === handFor(pumpOf(b)) ? 0 : handFor(pumpOf(a)) === 'R' ? -1 : 1) || Math.abs(pumpOf(a) - 1.5) - Math.abs(pumpOf(b) - 1.5) || (a.endsWith('in') ? -1 : 1));
    for (const id of order) {
      const s = handFor(pumpOf(id)), k = tubes.indexOf(id);
      if (last && last !== s) { hOut(Q, t, last, who); t += 0.15; }
      const C = H.tubeCarry(s, id, who, OLD(pumpOf(id)), k);
      t = hGo(Q, t, s, C.grasp, who, 0.75); hPose(Q, t - 0.3, s, 'pinchTube', 0.3); t += 0.05;
      t = Q.put(t, ['move', id, C.lift, { via: C.via, arc: 0, dur: 1.2 }], 1.2);                         // worked off the nozzle, tipped back
      t = Q.put(t, ['move', HD(s), C.handLift, { dur: 0.01, arc: 0 }], 0.02); t = Q.put(t, ['move', id, C.rel, { dur: 0.01, arc: 0 }], 0.02);   // now held in the fingertips
      t = Q.put(t, ['move', HD(s), C.handAbove, { dur: 1.0 }], 1.0);
      Q.put(t, ['move', id, C.flat, { dur: 0.5, arc: 0 }]); t = Q.put(t, ['move', HD(s), C.handLow, { dur: 0.6, arc: 0 }], 0.6);   // pivoted flat as it is put down
      t = Q.put(t, ['move', id, C.bench, { dur: 0.08, arc: 0 }], 0.1);
      hPose(Q, t, s, 'relax', 0.25); t += 0.3; last = s;
    }
    if (last) hOut(Q, t, last, who);
    add({ id: 'tubing', ch: 'out', title: one ? 'Take the tubing off the pump' : 'Take the tubing off the pumps', cam: 'overBack', notIn: true, minDur: 7, person: who,
      note: `${aside.probe ? 'The thermistor needle cable runs over pump M2: unplug it from the needle first (Function Testing step 18 plugs it back in) and lay it back over the motherboard. ' : ''}Work the 60mm tube segments off the ${one ? 'pump’s two nozzles' : 'nozzles of all four pumps'}: tip each one back as you slide it off, and lay it on the bench. If media lines are connected to their luer locks, unscrew those first and note which line went to which pump. Keep the segments with their Barb-To-Male Luer Lock Adapters: they go back on the new ${one ? 'pump' : 'pumps'}.`,
      do: Q.list() }); }

  { const Q = Seq(), who = 'right'; let Lfree = 0;
    // after each screw is loosened, the left hand pulls its wire clear of the terminal and lets go; the wire springs back to its pump
    const after = (t, term, tTurn) => {
      for (const w of wiresAt(term)) {
        const wid = 'pump' + w, i = +w[0], L = H.wireLen(wid);
        hPose(Q, Math.max(Lfree, tTurn - 0.85), 'L', 'open', 0.2);
        let tt = hGo(Q, Math.max(Lfree, tTurn - 0.75), 'L', H.wire('L', wid, L - 22, who, OLD(i)), who, 0.65); hPose(Q, tt - 0.25, 'L', 'pinch', 0.25);
        tt = Math.max(tt, t);
        Q.put(tt, mark(`w|${wid}|0.8|0.6`));
        hSet(Q, tt + 0.56, 'L', H.wire('L', wid, L * 0.8 - 22, who, OLD(i))); hTrack(Q, tt, tt + 0.6, 'L', 'wire', { wire: wid, who, back: 22 });
        tt += 0.6; hPose(Q, tt, 'L', 'relax', 0.25);
        Q.put(tt + 0.4, mark(`w|${wid}|0.12|0.9`));
        tt = hOut(Q, tt + 0.1, 'L', who, 0.45); Lfree = tt;
        t = Math.max(t, tt - 0.9);
      }
      return t;
    };
    const t = screwRun(Q, 0, +1, terms, who, { after });
    add({ id: 'unscrew', ch: 'out', title: 'Disconnect it from the Motor Shield', cam: 'shieldL', notIn: true, person: who,
      src: [{ ref: 'Hardware Mounting step 69 (where the wires go)', text: MANUAL.hardware[69].split('. ').slice(2, 5).join('. ') + '.' }],
      note: `Loosen the ${one ? 'two screw terminals' : 'eight screw terminals'} that hold the pump wires and pull the wires out. Each pump has its own pair. Step 69 calls the inner holes “the shared ground”, but its photos show each pump’s two wires in that pump’s own pair, with the GND hole between the pairs empty (the close-up on p. 41 shows the M3 and M4 side). This model follows the photos. A small flathead screwdriver fits these terminals.`,
      labels: termLabels, do: Q.list() }); }

  { const Q = Seq(), who = 'back'; let t = 0, last = null;
    const pusher = one ? other(handFor(p0)) : null, push = pusher && aside.braids.length ? H.braidPush(pusher, aside.braids[0], who) : null;
    if (push) { t = hGo(Q, 0, pusher, push.before, who, 0.8); hPose(Q, t - 0.3, pusher, 'press', 0.3); Q.put(t, mark('t|pushOn')); t = Q.put(t, ['move', HD(pusher), push.after, { dur: 1.0, arc: 0 }], 1.0); }
    else if (aside.braids.length) { Q.put(0, mark('t|pushOn')); t = 1.2; }
    // one pump at a time: picked up by its motor can, lifted straight up and set aside on the bench behind the robot
    sel.forEach((i, j) => {
      const s = handFor(i);
      if (last && last !== s) { hOut(Q, t, last, who); t += 0.15; }
      t = hGo(Q, t, s, H.pump(s, OLD(i), who), who, 0.8); hPose(Q, t - 0.3, s, 'pinchPump', 0.3); t += 0.05;
      t = Q.put(t, ['move', OLD(i), { off: [0, 70, 0] }, { arc: 0, dur: 1.1 }], 1.1);
      t = Q.put(t, ['move', OLD(i), { bench: H.BENCH.old(j) }, { arc: 60, dur: 1.5 }], 1.5);
      hPose(Q, t, s, 'relax', 0.25); t += 0.3; last = s;
    });
    hOut(Q, t, last, who); if (push) hOut(Q, t, pusher, who);
    add({ id: 'lift', ch: 'out', title: one ? 'Lift the pump out of Module G' : 'Lift the pumps out of Module G', cam: 'liftB', notIn: true, person: who,
      note: `${aside.braids.length ? `Push ${aside.braids.map(j => `pump ${Mn(j)}’s braided wires`).join(' and ')} back, out of the way. ` : ''}Lift ${one ? 'the pump' : 'each pump'} straight up out of Module G (DC motor rail) by ${one ? 'its' : 'the'} motor can, bringing ${one ? 'its' : 'their'} braided wires with ${one ? 'it' : 'them'}, and set ${one ? 'it' : 'them'} aside.`,
      do: Q.list() }); }

  // ------------------------------------------------------------ Prepare the new pump (Hardware Mounting 29-30)
  const IRON = who => H.toolRest('iron', 335, -300, 90, [0, 0, -1], H.pen('R', 'iron'));
  const MARK = who => H.toolRest('marker', 355, -400, 90, [0, 0, -1], H.pen('R', 'marker'));
  { const Q = Seq(), who = 'bench'; let t = 0;
    Q.put(0, mark('t|switch')); for (const i of sel) { Q.put(0, mark(`w|pump${i}P|0|0.001`)); Q.put(0, mark(`w|pump${i}N|0|0.001`)); }
    Q.put(0, ['in', ['kitWire1', 'kitSolder'], { to: id => id === 'kitWire1' ? { bench: [-330, -440] } : { bench: [400, -440] }, stag: 0.3 }], 1.6);
    // the new pumps, brought over and set on the bench one by one
    t = 0.5;
    for (const i of sel) {
      Q.put(t, ['in', NEW(i), { to: { bench: H.BENCH.neu(i) }, from: H.away(who, 'R'), dur: 1.1 }]);
      Q.put(t, ['in', HD('R'), { to: H.pump('R', NEW(i), who, 'bench'), from: [0, 0.01, 0], dur: 1.1 }]); shown.R = true; hPose(Q, t, 'R', 'pinchCan', 0.05);
      t += 1.1; hPose(Q, t, 'R', 'relax', 0.25); t = hOut(Q, t + 0.15, 'R', who, 0.45);
    }
    Q.put(t, ['in', props, { row: [...H.BENCH.props, 8, 0], src: 'kitWire1', stag: 0.12 }]); t += 0.12 * props.length + 1.4;
    Q.put(t, ['stage', props, { name: 'stripS', on: false, stag: 0.05, at: 0.3 }]); Q.put(t, ['stage', props, { name: 'tin', stag: 0.05, at: 0.35 }]); t += 1.3;
    // each wire soldered on: the left hand holds the pump by its base, the right hand puts the iron's tip on the terminal from the far side
    let ironIn = false;
    sel.forEach((i, j) => {
      hPose(Q, t, 'L', 'open', 0.3); let tL = hGo(Q, t, 'L', H.pump('L', NEW(i), who, 'bench'), who, 0.75); hPose(Q, tL - 0.3, 'L', 'pinchCan', 0.3);
      for (const w of ['P', 'N']) {
        const spec = H.ironAt(NEW(i), w === 'P' ? '+' : '-', who);
        let tR;
        if (!ironIn) { ironIn = true; Q.put(t + 0.2, ['in', 'iron', { to: spec, from: H.away(who, 'R'), dur: 1.0 }]); Q.put(t + 0.2, ['in', HD('R'), { to: H.pen('R', 'iron'), from: [0, 0.01, 0], dur: 1.0 }]); shown.R = true; hPose(Q, t + 0.2, 'R', 'pinchBig', 0.05); tR = t + 1.2; }
        else tR = Q.put(t, ['move', 'iron', spec, { dur: 0.6, arc: 12 }], 0.6);
        const t0 = Math.max(tL, tR);
        Q.put(t0, mark(`w|pump${i}${w}|0.12|1.9`)); Q.put(t0, ['glow', 'kitSolder', { dur: 1.6 }]);
        Q.put(t0 + 0.3, ['out', `prep:new_pump${i}${w}`, { dir: [0, 30, 0], dur: 0.6 }], 0.6);   // the loose wire is the one now on the pump
        t = t0 + 1.9;
      }
      if (j < sel.length - 1) { hPose(Q, t, 'L', 'relax', 0.25); t += 0.3; }
    });
    t = toolDown(Q, t, 'R', 'iron', IRON(who), who);
    hPose(Q, t - 0.4, 'L', 'relax', 0.25); hOut(Q, t, 'R', who); hOut(Q, t - 0.2, 'L', who);
    add({ id: 'solder', ch: 'prep', title: 'Wire the new pump', cam: 'bench', minDur: 8, person: who,
      src: [{ ref: 'Hardware Mounting step 29', text: MANUAL.hardware[29] }],
      note: `Not in the manual: ${one ? 'for one pump you need two of these wires, not eight. ' : ''}Stripping, tinning and the heat shrink are shown only as the wire ends changing. Instead of new wires you could desolder the old pump’s braid and solder it onto the new pump, with the marked wire on the terminal that has no red dot.`,
      do: Q.list() }); }

  { const Q = Seq(), who = 'bench'; let t = 0.2, markerOut = false;
    Q.put(0, ['glow', sel.map(NEW), { stag: 0.2, dur: 2.5 }]);
    sel.forEach((i, j) => {
      // the left hand holds the pump; the right marks the negative wire's tinned end with the black marker, then twists the pair
      hPose(Q, t, 'L', 'open', 0.3); let tL = hGo(Q, t, 'L', H.pump('L', NEW(i), who, 'bench'), who, 0.75); hPose(Q, tL - 0.3, 'L', 'pinchCan', 0.3);
      const spec = H.markerAt(NEW(i), `pump${i}N`, who), R = MARK(who);
      let tR;
      if (!markerOut) { markerOut = true; Q.put(t + 0.2, ['in', 'marker', { to: spec, from: H.away(who, 'R'), dur: 1.0 }]); Q.put(t + 0.2, ['in', HD('R'), { to: H.pen('R', 'marker'), from: [0, 0.01, 0], dur: 1.0 }]); shown.R = true; hPose(Q, t + 0.2, 'R', 'pinchBig', 0.05); tR = t + 1.2; }
      else { tR = toolUp(Q, t, 'R', 'marker', R, H.pen('R', 'marker'), who, 'pinchBig'); tR = Q.put(tR, ['move', 'marker', spec, { dur: 0.8 }], 0.8); }
      t = Math.max(tL, tR) + 0.2; Q.put(t, mark(`mk|${i}`)); t += 0.6;
      t = toolDown(Q, t, 'R', 'marker', R, who);
      // twisting: pinch the pair where the coils begin, turn, let go, turn back, pinch again (loosening the grip each turn, as the manual says)
      hPose(Q, t, 'R', 'open', 0.2); t = hGo(Q, t, 'R', H.pairAt('R', i, who, 0), who, 0.6); hPose(Q, t - 0.22, 'R', 'pinchTube', 0.22);
      for (let r = 0; r < 3; r++) {
        t = Q.put(t, ['move', HD('R'), H.pairAt('R', i, who, 80), { dur: 0.34, arc: 0 }], 0.34);
        t = hPose(Q, t, 'R', 'open', 0.12);
        t = Q.put(t, ['move', HD('R'), H.pairAt('R', i, who, 0), { dur: 0.22, arc: 0 }], 0.22);
        if (r < 2) t = hPose(Q, t, 'R', 'pinchTube', 0.12);
      }
      Q.put(t - 0.9, mark(`bo|${i}`));
      hPose(Q, t, 'R', 'relax', 0.25); hPose(Q, t, 'L', 'relax', 0.25); t += 0.3;
      if (j < sel.length - 1) { t = hOut(Q, t, 'R', who, 0.45); }
    });
    hOut(Q, t, 'L', who); hOut(Q, t, 'R', who);
    add({ id: 'braid', ch: 'prep', title: 'Mark and braid the wires', cam: 'bench', minDur: 7, person: who,
      src: [{ ref: 'Hardware Mounting step 30', text: MANUAL.hardware[30] }],
      do: Q.list() }); }

  // ------------------------------------------------------------ Install the new pump
  { const Q = Seq(), who = 'back'; let t = 0, last = null;
    for (const i of sel) {
      const s = handFor(i);
      if (last && last !== s) { hOut(Q, t, last, who); t += 0.15; }
      t = hGo(Q, t, s, H.pump(s, NEW(i), who), who, 0.8); hPose(Q, t - 0.3, s, 'pinchPump', 0.3); t += 0.05;
      t = Q.put(t, ['move', NEW(i), 'final', { arc: 0, dur: 2.6, via: [{ bench: H.BENCH.neu(i), y: 140 }, { off: [0, 130, 0] }, { off: [0, 55, 0] }] }], 2.6);
      hPose(Q, t, s, 'relax', 0.25); t += 0.3; last = s;
    }
    const pusher = one ? other(handFor(p0)) : null, push = pusher && aside.braids.length ? H.braidPush(pusher, aside.braids[0], who) : null;
    if (push) { hOut(Q, t, last, who); t = hGo(Q, t + 0.1, pusher, push.after, who, 0.8); hPose(Q, t - 0.3, pusher, 'press', 0.3); Q.put(t, mark('t|pushOff')); t = Q.put(t, ['move', HD(pusher), push.before, { dur: 1.0, arc: 0 }], 1.0); hOut(Q, t + 0.1, pusher, who); }
    else { hOut(Q, t, last, who); if (aside.braids.length) { Q.put(t + 0.4, mark('t|pushOff')); Q.put(t + 0.4, ['wait', 1.2], 1.6); } }
    Q.put(t, ['out', ['kitWire1', 'kitSolder', 'iron', 'marker'], { stag: 0.2 }], 1.5);
    add({ id: 'seat', ch: 'in', title: one ? 'Put the new pump in Module G' : 'Put the new pumps in Module G', cam: 'liftB', notIn: true, person: who,
      note: `Seat ${one ? 'the new pump where the old one was' : 'each new pump where an old one was'}, with the nozzles facing the same way as the other pumps.${aside.braids.length ? ' Then let the other wires back into place.' : ''}`,
      do: Q.list() }); }

  { const Q = Seq(), who = 'right'; let Lfree = 0, held = null;
    // the wire's end rises from its coil; the left hand takes it, leads it into the terminal and holds it while the screw is tightened
    const before = (t, term) => {
      for (const w of wiresAt(term)) {
        const wid = 'pump' + w, i = +w[0], L = H.wireLen(wid);
        const t0 = Math.max(Lfree, t);
        Q.put(t0, mark(`w|${wid}|0.62|0.7`));
        hPose(Q, t0, 'L', 'open', 0.2);
        let tt = hGo(Q, t0, 'L', H.wire('L', wid, L * 0.62 - 22, who, NEW(i)), who, 0.68); hPose(Q, tt - 0.22, 'L', 'pinch', 0.22);
        tt = Math.max(tt, t0 + 0.72);
        Q.put(tt, mark(`w|${wid}|1|0.9`));
        hSet(Q, tt + 0.86, 'L', H.wire('L', wid, L - 22, who, NEW(i))); hTrack(Q, tt - 0.04, tt + 0.9, 'L', 'wire', { wire: wid, who, back: 22 });
        t = tt + 1.0; held = { wid, i, L }; Lfree = 1e9;
      }
      return t;
    };
    // after the screw: a light tug on the wire, then let go
    const after = (t) => {
      if (!held) return t;
      const { wid, i, L } = held; held = null;
      t = Q.put(t, ['move', HD('L'), H.wire('L', wid, L - 26, who, NEW(i)), { dur: 0.16, arc: 0 }], 0.16);
      t = Q.put(t, ['move', HD('L'), H.wire('L', wid, L - 22, who, NEW(i)), { dur: 0.16, arc: 0 }], 0.16);
      hPose(Q, t, 'L', 'relax', 0.25); Lfree = hOut(Q, t + 0.1, 'L', who, 0.45);
      return t;
    };
    screwRun(Q, 0, -1, termsIn, who, { before, after });
    add({ id: 'connect', ch: 'in', title: 'Connect it to the Motor Shield', cam: 'shieldL', minDur: 8, person: who,
      src: [{ ref: 'Hardware Mounting step 69', text: MANUAL.hardware[69] }],
      note: `Not in the manual: use the same terminals the old ${one ? 'pump' : 'pumps'} used (each pump in its own pair, as in the step 69 photo), tighten each screw and give each wire a light tug.`,
      labels: termLabels, do: Q.list() }); }

  { const Q = Seq(), who = 'back'; let t = 0, last = null;
    const order = tubes.slice().sort((a, b) => (handFor(pumpOf(a)) === handFor(pumpOf(b)) ? 0 : handFor(pumpOf(a)) === 'R' ? -1 : 1) || Math.abs(pumpOf(b) - 1.5) - Math.abs(pumpOf(a) - 1.5) || (a.endsWith('out') ? -1 : 1));
    for (const id of order) {
      const i = pumpOf(id), s = handFor(i), k = tubes.indexOf(id);
      if (last && last !== s) { hOut(Q, t, last, who); t += 0.15; }
      const C = H.tubeCarry(s, id, who, NEW(i), k);
      hPose(Q, t, s, 'open', 0.3); t = hGo(Q, t, s, C.handLow, who, 0.8); hPose(Q, t - 0.3, s, 'pinchTube', 0.3); t += 0.05;
      t = Q.put(t, ['move', id, C.flat, { dur: 0.01, arc: 0 }], 0.02);                                   // taken in the fingertips
      Q.put(t, ['move', id, C.rel, { dur: 0.5, arc: 0 }]); t = Q.put(t, ['move', HD(s), C.handAbove, { dur: 0.6, arc: 0 }], 0.6);   // stood up as it is lifted
      t = Q.put(t, ['move', HD(s), C.handLift, { dur: 1.0 }], 1.0);
      t = Q.put(t, ['move', id, C.lift, { dur: 0.01, arc: 0 }], 0.02); t = Q.put(t, ['move', HD(s), C.grasp, { dur: 0.01, arc: 0 }], 0.02);   // over its nozzle
      t = Q.put(t, ['move', id, ctx.onPump(id, NEW(i), [0, 0, 0]), { via: C.via.slice().reverse(), arc: 0, dur: 1.2 }], 1.2);   // pushed onto the nozzle
      hPose(Q, t, s, 'relax', 0.25); t += 0.3; last = s;
    }
    if (aside.probe) {   // plug the thermistor cable back into the needle
      if (last && last !== 'R') { hOut(Q, t, last, who); t += 0.15; }
      hPose(Q, t, 'R', 'open', 0.3); t = hGo(Q, t, 'R', H.headerRest('R', who), who, 0.8); hPose(Q, t - 0.3, 'R', 'pinchBig', 0.3); t += 0.05;
      Q.put(t, mark('t|probeDown')); hSet(Q, t + 1.6, 'R', H.header('R', who)); hTrack(Q, t, t + 1.64, 'R', 'probe', { who }); t += 1.68;
      hPose(Q, t, 'R', 'relax', 0.25); t += 0.25; last = 'R';
    }
    hOut(Q, t, last, who);
    add({ id: 'tubes', ch: 'in', title: 'Put the tubing back on', cam: 'overBack', minDur: 7, person: who,
      src: [{ ref: 'Function Testing step 1', text: MANUAL.testing[1] }],
      note: `Not in the manual: the segments you took off can go straight back on; cut new ones only if they are damaged.${aside.probe ? ' Then plug the thermistor needle cable back into the needle.' : ''}`,
      do: Q.list() }); }

  // ------------------------------------------------------------ Test and recalibrate
  { const Q = Seq(), who = 'backL';
    let t = hGo(Q, 0, 'R', H.plug('R', who), who, 0.9); hPose(Q, t - 0.3, 'R', 'pinchBig', 0.3); t += 0.05;
    t = Q.put(t, ['move', 'psuCable', 'final', { arc: 0, dur: 1.3 }], 1.3);
    hPose(Q, t, 'R', 'press', 0.35);
    t = Q.put(t, ['move', HD('R'), H.press('R', 'rocker', who, -12), { dur: 0.6, arc: 30 }], 0.6);
    Q.put(t - 0.2, ['glow', 'rocker', { dur: 1.2 }]);
    t = Q.put(t, ['move', HD('R'), H.press('R', 'rocker', who, 0.8), { dur: 0.14, arc: 0 }], 0.14); Q.put(t, mark('t|lcdOn')); const tOn = t;
    t = Q.put(t + 0.2, ['move', HD('R'), H.press('R', 'rocker', who, -12), { dur: 0.16, arc: 0 }], 0.16);
    t = hOut(Q, t + 0.1, 'R', who, 0.5);
    // then, from the front: DOWN, DOWN to PRIME PUMPS and SELECT to open it (Function Testing 2)
    const tf = t + 0.2, pres = [[tf + 1.3, 'btnDown', 0.12], [tf + 1.9, 'btnDown', 0.12], [tf + 2.6, 'btnSel', 0.15]];
    Q.put(pres[0][0], mark('t|down1')); Q.put(pres[1][0], mark('t|down2')); Q.put(pres[2][0], mark('t|sel1'));
    t = hPresses(Q, 'R', 'frontR', pres); hOut(Q, t + 0.2, 'R', 'frontR');
    add({ id: 'poweron', ch: 'test', title: 'Power on: PRIME PUMPS', cam: 'back', cams: [[tOn + LEAD + 0.2, 'lcdWide']], minDur: 8, fx: { lcd: 'boot' }, person: [[0, who], [tf + LEAD, 'frontR']],
      src: [{ ref: 'Function Testing step 2', text: MANUAL.testing[2] }],
      note: 'Not in the manual: first plug the 12v 5A Power Supply back into the barrel jack and turn on the Rocker Switch.',
      do: Q.list(1.0) }); }

  { const Q = Seq(), who = 'frontR';
    // PRIME PUMPS (firmware): SELECT steps to the next pump, DOWN runs the current one for a second
    const list = []; let prevCur = 0;
    for (const e of ctx.jogPlan(sel)) { if (e.run) list.push([e.at - LEAD, 'btnDown', 0.9]); else if (e.cur !== prevCur) list.push([e.at - LEAD, 'btnSel', 0.12]); prevCur = e.cur; }
    const t = hPresses(Q, 'R', who, list);
    if (t != null) hOut(Q, t + 0.2, 'R', who);
    add({ id: 'prime', ch: 'test', title: 'Check the pump turns the right way', cam: 'prime', minDur: 5 + sel.length * 3, fx: { lcd: 'prime', jog: sel }, person: who,
      src: [{ ref: 'Function Testing step 3', text: MANUAL.testing[3] }],
      note: 'Not in the manual: this build has no CNC Shield. If a new pump runs backward, turn it off, unplug it, and swap that pump’s two wires between its two terminals on the Motor Shield: swapping a DC motor’s two wires reverses the way it turns. In the repository’s firmware, DOWN runs the current pump BACKWARD (dispense) for 1 second and UP runs it FORWARD (remove) for 2 seconds, whichever pump it is.',
      do: Q.list(1.0) }); }

  { const Q = Seq(), who = 'front', nS = side === 'L' ? 'L' : 'R', bS = other(nS);
    // the set-up of Function Testing 4: each 38cm tube's female luer screwed onto its segment's adapter, the free end in the beaker
    Q.put(0, ['in', rig.beaker, { from: [0, 60, 0], dur: 1.0 }]);
    let t = 0.6;
    for (const [tube, lf] of [[rig.tin, rig.lf0], [rig.tout, rig.lf1]]) {
      Q.put(t, ['in', tube, { from: [0, 70, 0], dur: 1.0 }]);
      Q.put(t, ['in', HD(bS), { to: H.lf(bS, lf, who), from: [0, 0.01, 0], dur: 1.0 }]); shown[bS] = true; hPose(Q, t, bS, 'pinchTube', 0.05);
      Q.put(t + 0.2, ['in', lf, { from: [0, 20, 0], dur: 0.8 }]);
      t += 1.05; hPose(Q, t, bS, 'relax', 0.2); t = hOut(Q, t + 0.15, bS, who, 0.4) + 0.05;
    }
    Q.put(t, ['in', rig.lm, { to: ctx.rigPose(p0, 'prime', 'lm'), from: [0, -20, 0], dur: 0.8 }]); Q.put(t + 0.2, ['in', rig.needle, { to: ctx.rigPose(p0, 'prime', 'needle'), from: [0, -30, 0], dur: 0.8 }]);
    // the needle held over the beaker while priming (Function Testing 5), then over the 15mL conical tube and down into it
    t = hGo(Q, t + 0.6, nS, H.lm(nS, p0, who), who, 0.9); hPose(Q, t - 0.3, nS, 'pinchTube', 0.3);
    const tc = t + 0.3; Q.put(tc, mark('t|calStart'));
    const th = tc + ct.primeDur; Q.put(th, mark('t|toHover'));
    Q.put(th, ['move', rig.lm, ctx.rigPose(p0, 'hover', 'lm'), { arc: 0, dur: 1.4 }]); Q.put(th, ['move', rig.needle, ctx.rigPose(p0, 'hover', 'needle'), { arc: 0, dur: 1.4 }]);
    Q.put(th + 0.3, ['in', rig.conical, { from: [0, 0, 60], dur: 1.0 }]);
    const tf = th + 1.55; Q.put(tf, mark('t|toFinal'));
    Q.put(tf, ['move', rig.lm, 'final', { arc: 0, dur: 1.0 }]); Q.put(tf, ['move', rig.needle, 'final', { arc: 0, dur: 1.0 }]);
    const tm = tf + 1.15; Q.put(tm, mark('t|menu'));
    // the other hand on the buttons: SELECT to the pump, DOWN to prime it, hold SELECT for the menu, DOWN to CALIBRATE PUMP n,
    // SELECT to open it, SELECT to dispense, and after the 10 dispensations UP to raise the Motor Speed by 1
    const list = [];
    for (let j = 0; j < ct.presses; j++) list.push([tc + (j + 1) * 0.5 - 0.05, 'btnSel', 0.12]);
    for (let n = 0; n < 4; n++) list.push([tc + ct.runAt + n * 1.05, 'btnDown', 0.72]);
    list.push([tm, 'btnSel', 1.0]);
    for (let j = 1; j <= 4 + p0; j++) list.push([tm + 1.0 + j * 0.5 - 0.05, 'btnDown', 0.12]);
    list.push([tm + ct.openAt - 0.05, 'btnSel', 0.15]); list.push([tm + ct.dispAt - 0.05, 'btnSel', 0.15]);
    const tb1 = hPresses(Q, bS, 'frontR', list); hOut(Q, tb1 + 0.3, bS, 'frontR');
    const tb2 = hPresses(Q, bS, 'frontR', [[tm + ct.adjAt - 0.05, 'btnUp', 0.15]]); hOut(Q, tb2 + 0.2, bS, 'frontR');
    Q.put(tm, ['wait', ct.menuDur], ct.menuDur);
    add({ id: 'calib', ch: 'test', title: one ? `Recalibrate pump ${Mn(p0)}` : 'Recalibrate the new pumps', cam: 'calib' + side, minDur: 10, fx: { lcd: 'cal', pump: p0, from: sel[sel.length - 1] }, person: { [nS]: who, [bS]: [[0, who], [4.7, 'frontR']] },
      cams: [[tm - 0.6 + LEAD, 'lcdWide'], [tm + ct.dispAt + 0.4 + LEAD, 'calib' + side], [tm + ct.adjAt - 1.2 + LEAD, 'lcdWide']],
      src: [{ ref: 'Function Testing step 4', text: MANUAL.testing[4] }, { ref: 'Function Testing step 5', text: MANUAL.testing[5] }],
      note: `Function Testing step 7 says you only need to calibrate once “(unless you alter the electronics)”. Not in the manual: a new motor counts as such a change. ${one ? '' : 'Shown here for M1; repeat it for M2, M3 and M4. '}\n\nPrime the pump in PRIME PUMPS first, as step 5 says. Not in the manual: then, instead of editing the code as steps 6–7 describe, use the firmware’s own menu. Hold SELECT to go back to the menu, scroll down to CALIBRATE PUMP ${one ? p0 + 1 : 'n'} and press SELECT to open it, then press SELECT again: the pump dispenses 10 times. UP and DOWN change its Motor Speed by 1 (shown here: one press of UP). Repeat until 10 dispensations read 10mL.`,
      do: Q.list(0) });
    // ---- save: SELECT held to leave CALIBRATE PUMP n; the needle hand lets go first and the set-up is cleared away
    const Q2 = Seq(), whoB = 'frontR';
    shown[nS] = true; hPose(Q2, 0, nS, 'relax', 0.3); hOut(Q2, 0.25, nS, who);
    hPresses(Q2, bS, whoB, [[2.0 - LEAD, 'btnSel', 1.0]]); hOut(Q2, 2.7, bS, whoB);
    Q2.put(3.0, ['out', [rig.conical, rig.needle, rig.lm, rig.lf1, rig.tout, rig.lf0, rig.tin, rig.beaker], { stag: 0.12 }], 2.0);
    add({ id: 'save', ch: 'test', title: 'Save the calibration', cam: 'lcdSave', notIn: true, minDur: 9, fx: { lcd: 'save', pump: p0 }, person: { [nS]: who, [bS]: whoB },
      note: `Hold SELECT to leave CALIBRATE PUMP ${one ? p0 + 1 : 'n'}. The firmware then writes the new Motor Speed to CONFIG.TXT on the microSD card, and reads it back at every start.\n\nThen run the water back into the beaker (Function Testing 6), take the two 38cm tubes off the segments’ adapters, and reconnect each media line to the pump it came from.\n\nFunction Testing steps 11 and 18 format the card. Copy CONFIG.TXT and CYCLER.CSV off it first and put both back afterwards: without CONFIG.TXT the robot stops with “CONFIG READ ERROR!”, and without CYCLER.CSV with “CYCLE PRGM READ ERROR!”.\n\nKeep the Motor Speed between 1024 and 1279. The firmware passes it to the Adafruit Motor Shield library, which only takes 0–255, so only the remainder after dividing by 256 counts: 1140 runs at 116, and 1023 would run at full speed. The repository’s CONFIG.TXT uses 1140–1161.`,
      do: Q2.list() });
  }

  return S;
}

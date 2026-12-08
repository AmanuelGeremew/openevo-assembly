// Setting up a newly built OpenEVO Type D Mk4 with the V1.1 release. Every quote is copied from the official documents:
// the Interface Manual and README of the V1.1 release, the V1.1 test checklist, the V1 firmware and V1.1 interface source, and
// the Assembly Manual's "Function Testing and Initializing" chapter (verbatim via manual.js), and, where it differs or fills a gap,
// the Standalone OpenEVO User Manual (written for the stand-alone firmware). Anything the animation shows that no
// document describes is listed in the step's notIn.
import * as THREE from 'three';
import { MANUAL } from './manual.js';

export const CHAPTERS = [
  { id: 'start', name: 'Before you start', color: '#64748b' },
  { id: 'soft', name: 'Software', color: '#2563eb' },
  { id: 'conn', name: 'Connect', color: '#0891b2' },
  { id: 'cal', name: 'Calibrate', color: '#7c3aed' },
  { id: 'prog', name: 'Program', color: '#d97706' },
  { id: 'vial', name: 'Vial and sterilizing', color: '#059669' },
  { id: 'inoc', name: 'Media and inoculation', color: '#db2777' },
  { id: 'run', name: 'Start the run', color: '#dc2626' },
  { id: 'old', name: 'Stand-alone firmware only', color: '#475569' },
];

export const VIEWS = {
  hero: [[-330, 470, 720], [-60, 40, 120]],
  laptop: [[330, 360, 340], [330, 118, 10]],
  usb: [[150, 480, 310], [115, 10, 30]],
  lcd: [[60, 150, 420], [-10, 45, 120]],
  sd: [[130, 150, 340], [-35, 25, 120]],
  back: [[380, 280, -640], [90, 30, -250]],
  bench: [[-280, 560, 700], [-280, 0, 280]],
  pumps: [[-160, 420, -470], [-5, 50, -70]],
  calib: [[-540, 400, 400], [-120, 80, -30]],
  calibClose: [[-380, 250, 290], [-120, 80, -20]],
  calibFront: [[-280, 300, 400], [-120, 70, -10]],
  well: [[300, 360, 430], [0, 110, 0]],
  autoclave: [[1050, 480, 1050], [1000, 170, 60]],
  hood: [[1800, 420, 1300], [1800, 140, 60]],
  hoodClose: [[1800, 240, 640], [1800, 90, 40]],
  odcal: [[-240, 380, 430], [0, 100, 0]],
};

export const IMAGES = {
  if02_files: 'if02_files.jpg', if02_path: 'if02_path.jpg', if03_unzip: 'if03_unzip.jpg', if03_security: 'if03_security.jpg', if03_open: 'if03_open.jpg',
  if03_install: 'if03_install.jpg', if04_site: 'if04_site.jpg', if04_file: 'if04_file.jpg', if04_upload: 'if04_upload.jpg', if04_move: 'if04_move.jpg',
  if04_done: 'if04_done.jpg', if05_file: 'if05_file.jpg', if05_console: 'if05_console.jpg', if05_iface: 'if05_iface.jpg', if09_sync: 'if09_sync.jpg',
  if09_connect: 'if09_connect.jpg', if10_cfg: 'if10_cfg.jpg', if10_other: 'if10_other.jpg', if10_odcal: 'if10_odcal.jpg', if11_speeds: 'if11_speeds.jpg',
  if11_mpbtn: 'if11_mpbtn.jpg', if11_mpdlg: 'if11_mpdlg.jpg', if11_photo1: 'if11_photo1.jpg', if11_photo2: 'if11_photo2.jpg', if12_led: 'if12_led.jpg',
  if13_other: 'if13_other.jpg', if14_prog: 'if14_prog.jpg', if16_startup: 'if16_startup.jpg', if19_running: 'if19_running.jpg', if19_paused: 'if19_paused.jpg',
  am69_1: 'am69_1.jpg', am69_2: 'am69_2.jpg', am70_1: 'am70_1.jpg', am71_1: 'am71_1.jpg', am71_2: 'am71_2.jpg', am71_3: 'am71_3.jpg', am72_1: 'am72_1.jpg',
  am72_2: 'am72_2.jpg', am72_3: 'am72_3.jpg', am73_1: 'am73_1.jpg', am74_1: 'am74_1.jpg', am74_2: 'am74_2.jpg', am74_3: 'am74_3.jpg', am75_1: 'am75_1.jpg',
  am76_1: 'am76_1.jpg', am76_2: 'am76_2.jpg', am77_1: 'am77_1.jpg', am77_2: 'am77_2.jpg', am78_1: 'am78_1.jpg', am78_2: 'am78_2.jpg', am79_1: 'am79_1.jpg',
  am79_2: 'am79_2.jpg', am80_1: 'am80_1.jpg', am81_1: 'am81_1.jpg',
};

// source labels
const IM = p => `Interface Manual (V1.1), p. ${p}`;
const FT = n => `Assembly Manual, Function Testing step ${n}`;
const README = 'README.txt (V1.1 release)';
const CHECK = 'OpenEvo_TEST_CHECKLIST.html (V1.1 release)';
const FW = 'Firmware 2026-06-04_OpenEvo_Firmware_V1.ino';
const IFACE = 'Interface 2026-06-17_OpenEvo_Interface_V1.1.py';
const SAM = (s, p) => `Standalone OpenEVO User Manual, Quick Setup step ${s}, p. ${p}`;
const T = n => MANUAL.testing[String(n)];
const fig = (img, cap) => ({ img, cap });
// a hollow coloured rounded square, as printed in Interface Manual captions
const IBOX = (c, name) => `<span role="img" aria-label="${name} outline box icon" style="display:inline-block;width:1em;height:.8em;border:3px solid ${c};border-radius:4px;vertical-align:middle"></span>`;
const amFig = (img, page, after) => fig(img, `Assembly Manual p. ${page}, figure ${after.replace('step', 'Function Testing step')} (© Binomica Labs, MIT License)`);
const ifFig = (img, page) => fig(img, `Interface Manual p. ${page}, cropped (© Binomica Labs, MIT License)`);

// the LCD (20 x 4) with the V1 firmware's own strings
const LCD_INIT = ['Initializing...', '', '', ''];
const LCD_READY = ['OpenEvo Ready', '', '', ''];
const LCD_WELCOME = ['Welcome to OpenEvo', 'Press any button', '   to start', ''];
// the run screen's layout (firmware lines 2259-2295) with the example values printed in the Interface Manual's LCD mirror, p. 17
const LCD_RUN_EX = ['Cycle:4 Step:2/3', 'OD:0.27 IR:24124', 'Media:POS LED4:0%', 'Media Temp:27.8C'];
const LCD_PUMP = v => ['MANUAL PUMP 1', `Vol: ${v.toFixed(1)}mL`, '', ''];

export function makeSteps(ctx) {
  const { D, H, parts, finalW } = ctx;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const T4 = v => new THREE.Matrix4().makeTranslation(v.x, v.y, v.z);
  const M4 = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
  const box = id => new THREE.Box3().setFromObject(parts[id].obj);
  const ctr = id => box(id).getCenter(V(0, 0, 0));
  const posOf = M => V(0, 0, 0).setFromMatrixPosition(M);
  // a built part moved by d (world)
  const moved = (id, d) => T4(d).multiply(finalW(id));
  // a built part turned by the rotation R about its centre, then put with its centre at p
  const turned = (id, p, R) => { const c = ctr(id); return T4(p).multiply(R).multiply(T4(c.clone().negate())).multiply(finalW(id)); };
  const RX = a => new THREE.Matrix4().makeRotationX(a), RY = a => new THREE.Matrix4().makeRotationY(a), RZ = a => new THREE.Matrix4().makeRotationZ(a);
  // world matrix of an object's planned state at absolute time t
  const SW = (id, t) => { const s = D.stateAt(id, t); return s.frame ? SW(s.frame, t).multiply(s.M) : s.M.clone(); };
  const init = id => D.objs[id].init;
  const back = id => ({ ...init(id), vis: true });            // the part's built state (riders back on their frame)
  const world = (M, vis = true) => ({ frame: null, M, vis });

  // fixed places
  const LAPTOP = V(330, 0, 150), PAD = V(330, 16.8, 212);
  const vc = ctr('vial'), VBOT = box('vial').min.y;
  const vialAt = (x, y, z) => moved('vial', V(x - vc.x, y - VBOT, z - vc.z));
  const VIAL_BENCH = vialAt(-260, 0, 320), VIAL_AC = vialAt(1000, 40, 70), VIAL_HOOD = vialAt(1800, 18, 40);
  const AC = V(1000, 0, -40), HOOD = V(1800, 0, 0);
  const rig = parts.calTubeOut.obj.userData.rig.ends;
  const needleAt = shape => ({ frame: 'calTubeOut', M: rig[shape].calNeedle.clone(), vis: true });
  const luerAt = shape => ({ frame: 'calTubeOut', M: rig[shape].calLuerM.clone(), vis: true });
  const tubeTop = (i, side) => parts[`pumpTube${i}${side}`].obj.userData.top.clone();

  // hands: everything a step needs, bound to that step's k
  function hands(k, who) {
    const HN = s => 'hand' + s;
    return {
      in(s, a, w = who) { k.who(a, s, w); k.move(HN(s), a, a + 0.001, world(H.homeM(s, w))); },
      out(s, a, b, w = who) { k.move(HN(s), a, b, world(H.homeM(s, w))); k.move(HN(s), b, b + 0.001, world(H.homeM(s, w), false)); },
      to(s, a, b, M, opts) { k.move(HN(s), a, b, world(M), opts); return b; },
      grab(s, a, id) { const t = k.T0 + a, hw = SW(HN(s), t), ow = SW(id, t); k.move(HN(s), a, a + 0.001, { frame: id, M: ow.invert().multiply(hw), vis: true }); k.ev.push({ kind: 'grab', t: a, side: s, id }); },
      drop(s, a) { const hw = SW(HN(s), k.T0 + a + 0.002); k.move(HN(s), a, a + 0.001, world(hw)); k.ev.push({ kind: 'drop', t: a, side: s }); },
      pinch(s, p, pad = V(1, 0, 0), fingers = V(0, -1, 0), pose = 'pinchBig') { return H.pinchM(s, pose, p, pad, fingers); },
      grip(s, p, axis = V(0, 1, 0), palm = V(0, 0, -1)) { return H.graspM(s, p, axis, palm); },
      // press with the index fingertip on p (pushing along dir), hovering above it before and after
      tap(s, a, p, dir = V(0, -1, 0)) {
        const thumb = V(s === 'R' ? -1 : 1, 0, 0), up = p.clone().addScaledVector(dir, -16);
        k.pose(s, a, 'press', 0.2);
        k.move(HN(s), a, a + 0.3, world(H.pressM(s, up, dir, thumb)));
        k.move(HN(s), a + 0.3, a + 0.45, world(H.pressM(s, p, dir, thumb)));
        k.move(HN(s), a + 0.45, a + 0.65, world(H.pressM(s, up, dir, thumb)));
        k.ev.push({ kind: 'tap', t: a + 0.3, side: s, p: p.clone() });
        return a + 0.65;
      },
    };
  }
  // laptop: click on the trackpad (screen changes on the click)
  const click = (k, h, a, key, dx = 0) => { const t = h.tap('R', a, PAD.clone().add(V(dx, 0, 0))); if (key) k.screen(a + 0.45, key); const e = k.ev[k.ev.length - 1]; e.kind = 'click'; e.key = key || null; return t; };

  const S = [];
  const add = s => S.push(s);

  // ======================================================================= Before you start
  add({
    id: 'machine', ch: 'start', title: 'The finished machine, not yet set up', tag: 'overview', cam: 'hero', person: 'front',
    lead: 'The OpenEvo is fully built (the end of the 3D Assembly Manual), but nothing is set up: no software, no tubing on the pumps, the reactor vial empty and unsterilized, no SD card in the faceplate. The laptop is on the right, the bench for tubing and the vial on the left, an autoclave and a sterile work area further right.',
    src: [{ ref: 'Assembly Manual, Function Testing and Initializing (heading note)', text: '(Stand-alone version shown. For details on using the interface, see the OEVO Interface Manual)' }],
    conflict: ['The Assembly Manual’s Function Testing chapter was written for the older <b>stand-alone</b> firmware (LCD menu with PRIME PUMPS, HEATER TEST, INCUBATE). The current V1.1 release ships firmware <i>2026-06-04_OpenEvo_Firmware_V1.ino</i>, which has <b>no LCD menu</b>: its idle screen is “Welcome to OpenEvo / Press any button / to start”, and pumps, calibration and runs are controlled from the laptop interface. This guide follows the V1.1 documents and uses the Assembly Manual only for physical steps that do not depend on the firmware. The stand-alone steps are quoted in the last chapter.'],
    notIn: ['Where the laptop, the bench items, the autoclave and the sterile work area stand.', 'That the SD card starts out of the machine (the documents do not describe this), and that the thermometer needle starts unplugged on the bench. The Assembly Manual leaves it wired (step 87: “Connect the pink female end to the middle pin of the thermistor needle assembly, and connect the red and black pins to either adjacent pins on the thermistor needle.”), and Function Testing step 8 calls it “the thermometer needle we made a while back, already wired to the robot”. No document says when to unplug it before bleaching (Function Testing step 15).'],
    act(k) {
      const place = (id, M, vis = true) => k.move(id, 0, 0.001, world(M, vis));
      place('laptop', M4(LAPTOP.x, 0, LAPTOP.z));
      place('usbA', M4(205, 4, 285, Math.PI / 2)); place('usbB', M4(215, 7, 320, Math.PI / 2));
      place('autoclave', M4(AC.x, 0, AC.z)); place('hood', M4(HOOD.x, 0, HOOD.z));
      place('sdCard', moved('sdCard', V(-25, -16.5, 120)));
      // bench (left): tubing coil, scissors, adapters on the tube segments, the vial and its parts, foil, tape
      place('coil', M4(-430, 0, 310)); place('scissors', M4(-420, 0, 420, 0.4)); place('foilRoll', M4(-360, 0, 60)); place('tapeRoll', M4(-110, 0, 350));
      // the 60mm segments are not cut yet: they appear on the bench when the tubing step cuts them
      for (let i = 0; i < 4; i++) for (const [j, s] of ['in', 'out'].entries()) {
        const n = i * 2 + j; place(`pumpTube${i}${s}`, turned(`pumpTube${i}${s}`, V(-340 + n * 13, 4, 215), RX(Math.PI / 2)), false);
        k.move(`pumpLuer${i}${s}`, 0, 0.001, { ...init(`pumpLuer${i}${s}`), vis: false });
      }
      place('vial', VIAL_BENCH);
      place('cap', moved('cap', V(-190 - ctr('cap').x, -box('cap').min.y, 320 - ctr('cap').z)));
      place('stirBar', moved('stirBar', V(-215 - ctr('stirBar').x, -box('stirBar').min.y, 385 - ctr('stirBar').z)));
      // needles lie flat, each turned so its 6cm tube (added in the vial step) will lie flat on the bench too
      for (let i = 0; i < 5; i++) {
        const nd = ctr('needle' + i).sub(vc), phi = Math.atan2(nd.z, nd.x);
        place('needle' + i, turned('needle' + i, V(-360 + i * 26, 4, 380), RX(Math.PI / 2).multiply(RY(phi))));
        for (const id of ['ntube' + i, 'ntubeLuer' + i + 'a', 'ntubeLuer' + i + 'b', 'ncap' + i]) k.move(id, 0, 0.001, { ...init(id), vis: false });
      }
      k.move('filter', 0, 0.001, { ...init('filter'), vis: false });
      k.move('foil', 0, 0.001, { ...init('foil'), vis: false });
      place('thermoNeedle', turned('thermoNeedle', V(-130, 6, 260), RZ(Math.PI / 2)));
      // pump calibration set-up: beaker and conical tube on the bench, the 38cm tubes not made yet
      place('calBeaker', moved('calBeaker', V(-430 - ctr('calBeaker').x, 0, 140 - ctr('calBeaker').z)));
      place('calConical', moved('calConical', V(-350 - ctr('calConical').x, 0, 140 - ctr('calConical').z)));
      for (const id of ['calTubeIn', 'calTubeOut', 'calLuerF0', 'calLuerF1', 'calLuerM', 'calNeedle']) k.move(id, 0, 0.001, { ...init(id), vis: false });
      for (const id of ['tube50', 'iceBeaker', 'reader', 'mTape']) if (D.objs[id]) k.move(id, 0, 0.001, { ...init(id), vis: false });
      // sterile work area: bleach, water, media, spray, wipe, plate, tube, pipette, vortex
      const hp = (id, x, z, ry = 0) => place(id, M4(HOOD.x + x, 18, HOOD.z + z, ry));
      hp('bleach', -330, -60); hp('waterBottle', -250, -90); hp('mediaBottle', 150, -90); hp('spray', -330, 90); hp('wipe', -210, 150, 0.3);
      hp('plate', 130, 150); hp('micro', 230, 170); hp('pipette', 300, 60); hp('vortex', 330, -60);
      place('conBleach', M4(HOOD.x - 120, 18, 150).multiply(T4(V(-250, 0, -150))).multiply(finalW('conBleach')), false);
      place('conWater', M4(HOOD.x - 90, 18, 150).multiply(T4(V(-275, 0, -150))).multiply(finalW('conWater')), false);
      place('towel', M4(-200, 3, -60, 0, 0, Math.PI / 2), false);
      // the power supply as it comes, unplugged
      k.move('psuCable', 0, 0.001, { ...init('psuCable'), vis: false });
      D.init('probe', 'rest'); D.init('vialFill', 0); D.init('vialLiquid', 'media'); D.init('lid', 1); D.init('lvl:calConical', 0); D.init('foilTape', false);
      k.lcd(0, null); k.screen(0, null);
      k.mark(4);
    },
    labels: [{ id: 'laptop', text: 'laptop' }, { id: 'autoclave', text: 'autoclave' }, { id: 'hood', text: 'sterile work area' }, { id: 'coil', text: 'silicone tubing' }, { id: 'vial', text: '90mL glass vial' }],
  });

  // ======================================================================= Software
  add({
    id: 'python', ch: 'soft', title: 'Install Python (with “Add python.exe to PATH”)', tag: 'Interface p.2', cam: 'laptop', person: 'frontR',
    src: [
      { ref: IM(2), text: '⚠️ DO NOT click the "Download Python install manager" link!\n(The "install manager" doesn\'t have the PATH option we need)\n\nhttps://www.python.org/downloads/release/python-3145/\n\nThese are the files you want:\n\n⚠️ When installing, make sure the box to add Python to PATH is checked' },
      { ref: README + ', STEP 0', text: 'A. INSTALL PYTHON (Required):\n1. Go to: https://www.python.org/downloads/\n2. Download Python 3 for your operating system (3.10 or newer).\n⚠️ DO NOT click "Download Python install manager" on Windows — click the\nversion number link below it to get the full installer.\n3. Run the installer\n4. ⚠️ ON THE FIRST SCREEN - CHECK THIS BOX:\n☑  "Add python.exe to PATH"\n(at the bottom of the installer screen)\nIf you miss this, the installer won\'t work!\n5. Click "Install Now" and wait to finish.\n\nNote: V1 uses whatever Python is your system default.\n\nTo verify: open Command Prompt (Windows) or Terminal (Mac), type:\n   python --version   (Windows)\n   python3 --version  (Mac)\nYou should see Python 3.x.x' },
    ],
    conflict: ['Python versions differ between the screenshots: the link and files are 3.14.5, the installer window says 3.14.0, the consoles say 3.14.2. The README and requirements.txt ask only for “3.10 or newer”.'],
    notIn: ['Not animated: running the installer and the README’s check (<i>python --version</i>). The laptop shows only the two Interface Manual screenshots.'],
    figs: [ifFig('if02_files', 2), ifFig('if02_path', 2)],
    act(k) { const h = hands(k, 'frontR'); h.in('R', 0.2); let t = click(k, h, 0.5, 'if02_files'); t = click(k, h, t + 2.6, 'if02_path', 20); h.out('R', t + 2.4, t + 3); },
  });
  add({
    id: 'arduino', ch: 'soft', title: 'Install the Arduino IDE', tag: 'Interface p.4', cam: 'laptop', person: 'frontR',
    src: [{ ref: IM(4), text: '⚠️ Arduino software install:\nhttps://www.arduino.cc/en/software/' },
      { ref: README + ', STEP 0', text: 'B. INSTALL ARDUINO IDE (Required to upload firmware):\n1. Go to: https://www.arduino.cc/en/software\n2. Download Arduino IDE 2.x for your operating system\n3. Run the installer with default options\n4. Launch Arduino IDE once to complete setup' },
      { ref: 'requirements.txt (V1.1 release)', text: '# Arduino IDE: 2.0 or higher (for uploading firmware)\n#   Download: https://www.arduino.cc/en/software' }],
    notIn: ['Which entry in the download list to pick. The README says “for your operating system”; the Interface Manual p. 4 screenshot shows the macOS Apple Silicon option selected, with no annotation.', 'Not animated: running the installer and launching the IDE once.'],
    figs: [ifFig('if04_site', 4)],
    act(k) { const h = hands(k, 'frontR'); h.in('R', 0.2); const t = click(k, h, 0.5, 'if04_site'); h.out('R', t + 3, t + 3.6); },
  });
  add({
    id: 'unzip', ch: 'soft', title: 'Extract the release and run the installer', tag: 'Interface p.3', cam: 'laptop', person: 'frontR',
    src: [
      { ref: IM(3), text: '⚠️ Python requirements (auto-install)\nExtract/Unzip the OpenEVO Zip file and run installation\n\nUnzip the folder\nIgnore the MacOSX folder, this stores icons for MacOS\nClick Run (Windows only)\nOpen the install file (Windows / Mac)\nWatch the auto-install' },
      { ref: README, text: '📦 IMPORTANT: EXTRACT THIS ZIP FILE FIRST!\nBefore doing anything, you MUST extract this entire zip file to a permanent\nlocation on your computer (e.g., C:\\OpenEvo\\ or your Desktop).\n\n❌ DO NOT run files directly from inside the zip file!\n❌ DO NOT drag files out of the zip - this doesn\'t properly extract them!\n✅ Use "Extract All..." (Windows) or double-click (Mac) to extract properly.\n\nWindows: Right-click the zip → "Extract All..." → Choose location → Extract\nMac:     Double-click the zip file to extract automatically' },
      { ref: README + ', STEP 1: Install Python Packages', text: 'Windows: Double-click "Windows_Install_OpenEvo.bat"\n(or right-click → Run as Administrator if it fails)\n\nMac:     Double-click "Mac_Install_OpenEvo.command"\nFirst launch only: macOS Gatekeeper will block it because it is\nunsigned. Right-click Mac_Install_OpenEvo.command -> Open -> Open.\n(If macOS still refuses on newer versions: System Settings ->\nPrivacy & Security -> scroll down -> "Open Anyway".)\n\nThis installs: nicegui==3.4.1, pyserial' },
      { ref: CHECK, text: 'Extract zip to a folder (not run from inside the zip)\nRun install script (Windows_Install_OpenEvo.bat or double-click Mac_Install_OpenEvo.command)\nInstall completes without errors; NiceGUI 3.4.1 installed' },
    ],
    conflict: ['On p. 3 the caption “Click Run (Windows only)” is printed before “Open the install file”, but the security dialog it shows appears only after the install file is opened. Most screenshots on p. 3 come from other release folders: the zip “OpenEvo_2026-05-…”, the extracted folder “OpenEvo_2026-06-04_Release_V1”, the file listing with “2026-06-04_OpenEvo_Firmware_V1” and “2026-06-04_OpenEvo_Interface_V1”, and the security dialog “…026-06-03_Release_V2.9\\Windows_Install_OpenEvo.bat”. The installer console text “OpenEvo Installer (May 29, 2026 - V1.1)” does match line 11 of the V1.1 Windows_Install_OpenEvo.bat.'],
    figs: [ifFig('if03_unzip', 3), ifFig('if03_open', 3), ifFig('if03_security', 3), ifFig('if03_install', 3)],
    act(k) { const h = hands(k, 'frontR'); h.in('R', 0.2); let t = click(k, h, 0.5, 'if03_unzip'); t = click(k, h, t + 2.2, 'if03_open', 15); t = click(k, h, t + 2.2, 'if03_security', -10); t = click(k, h, t + 2.2, 'if03_install', 5); h.out('R', t + 2.6, t + 3.2); },
  });
  add({
    id: 'usb', ch: 'soft', title: 'Connect the Arduino Mega to the laptop by USB', tag: 'README', cam: 'usb', person: 'right',
    src: [{ ref: README + ', STEP 2: Upload Firmware to Arduino', text: '1. Connect your Arduino Mega 2560 via USB' },
      { ref: README + ', System requirements', text: '• USB cable (data-capable, not charge-only)' },
      { ref: README + ', Troubleshooting', text: 'Problem: Arduino won\'t upload firmware\nSolution:\n1. Check USB cable is properly connected (use a data cable, not charge-only)' }],
    notIn: ['How the USB cable is routed. The Mega’s USB-B socket is on the robot’s right side in the 3D model; the Standalone OpenEVO User Manual (written for the stand-alone firmware, Software Installation step 4, p. 2) also says “Plug a USB cable into the Arduino MEGA USB Port on the right-hand side of the OpenEVO robot.”', 'The cable’s computer-side connector. The documents do not name it; it is shown as USB Type-A.', 'Whether the 12 V power supply must be plugged in for the V1 firmware upload (it is not plugged in here; the V1.1 README’s STEP 2 does not mention it). The Standalone OpenEVO User Manual (Software Installation step 4, pp. 2–3), written for the stand-alone firmware, switches the robot on before connecting the USB cable to the computer and uploading: “Plug the Power Adapter into your electrical outlet and connect the adapter\'s barrel jack to the OpenEVO Power Port located at the back near the on/off switch. Flip the switch and plug in your OpenEVO’s USB cable to your computer.”'],
    act(k) {
      const h = hands(k, 'right'); const megaPort = V(70, 23, -123), lapPort = posOf(M4(LAPTOP.x, 0, LAPTOP.z)).add(V(-166, 8, 40));
      // Type-B plug into the Mega (plug points along its +z into the socket)
      const plugB = M4(megaPort.x + 6, megaPort.y, megaPort.z, -Math.PI / 2), plugBout = M4(megaPort.x + 40, megaPort.y + 10, megaPort.z, -Math.PI / 2);
      h.in('R', 0.2); h.to('R', 0.3, 1.2, h.pinch('R', posOf(SW('usbB', k.T0)).add(V(0, 6, 0)), V(0, 0, 1)));
      k.pose('R', 0.3, 'pinchBig'); h.grab('R', 1.25, 'usbB');
      k.move('usbB', 1.3, 2.6, world(plugBout), { arc: 60 }); k.move('usbB', 2.7, 3.3, world(plugB));
      h.drop('R', 3.35); h.out('R', 3.4, 4.0);
      // Type-A plug into the laptop's left side
      h.in('L', 3.6, 'frontR'); k.who(3.6, 'L', 'frontR');
      const plugA = M4(lapPort.x - 6, lapPort.y, lapPort.z, Math.PI / 2), plugAout = M4(lapPort.x - 40, lapPort.y + 8, lapPort.z, Math.PI / 2);
      h.to('L', 3.7, 4.5, h.pinch('L', posOf(SW('usbA', k.T0)).add(V(0, 5, 0)), V(0, 0, 1)));
      k.pose('L', 3.7, 'pinchBig'); h.grab('L', 4.55, 'usbA');
      k.move('usbA', 4.6, 5.6, world(plugAout), { arc: 40 }); k.move('usbA', 5.7, 6.2, world(plugA));
      h.drop('L', 6.25); h.out('L', 6.3, 6.9, 'frontR');
    },
    labels: [{ id: 'usbB', text: 'USB Type-B → Arduino Mega' }, { id: 'usbA', text: 'USB cable → laptop' }],
  });
  add({
    id: 'firmware', ch: 'soft', title: 'Upload the V1 firmware', tag: 'README · p.4', cam: 'laptop', person: 'frontR',
    src: [
      { ref: README, text: '1. Connect your Arduino Mega 2560 via USB\n2. Open Arduino IDE\n3. File → Open → navigate to this folder\n4. Open "2026-06-04_OpenEvo_Firmware_V1.ino"\n5. Tools → Board → "Arduino Mega or Mega 2560"\n6. Tools → Port → select your Arduino\'s COM port (e.g. COM7 or /dev/tty.usbmodem...)\n7. Click Upload (→ arrow button)\n8. Wait for "Done uploading"' },
      { ref: IM(4), html: '<p>⚠️ Arduino Firmware upload<br>Open the firmware file<br>Select the Arduino ' + IBOX('#e00', 'red') + ', click upload ' + IBOX('#0c0', 'green') + '<br>Put it in a separate folder</p>' },
      { ref: CHECK, text: 'Firmware upload via Arduino IDE succeeds' },
    ],
    conflict: ['The Interface Manual’s IDE screenshots show a different file, “2026-06-03_OpenEvo_Firmware_V3”, in Arduino IDE 2.3.6. The V1.1 release folder contains “2026-06-04_OpenEvo_Firmware_V1.ino”, which is the file the README names.',
      'On p. 4 the caption “Put it in a separate folder” is printed after “Select the Arduino, click upload”, but its dialog asks to “Create this folder, move the file, and continue?”, and the upload screenshot already shows the sketch open in the IDE. This guide therefore shows the dialog before the upload.'],
    note: 'In the Interface Manual quote, the two small boxes are icons printed in the caption: a hollow red and a hollow green rounded square, matching the red-boxed board and port and the green-boxed Upload button in the screenshot.',
    notIn: ['<b>Installing the Arduino libraries the firmware needs.</b> The V1 firmware includes PID_v1.h, RTClib.h, LiquidCrystal_I2C.h, Adafruit_Sensor.h, Adafruit_TSL2591.h, StateMachine.h, Adafruit_TLC5947.h and Adafruit_MotorShield.h (lines 30, 32, 36–39, 41, 44). The Arduino IDE does not ship these, and no V1.1 document (README STEP 2, Interface Manual p. 4, requirements.txt, the installer) says how to get them. The Standalone OpenEVO User Manual (written for the stand-alone firmware, Software Installation step 2, pp. 1–2) says: “Copy all the zip files from the External Libraries folder of the OpenEVO GitHub folder into the Libraries folder of the Arduino Directory, as shown below. This will allow the latest OpenEVO code to compile on your computer.” No document says whether those libraries also cover the V1 firmware. Without them the sketch will not compile, so “Done uploading” will not appear.', 'How to tell which COM port is the Arduino (the screenshot shows “Arduino Mega or Mega 2560 / COM5” next to “Unknown / COM3”).', 'Which button to press in the “Moving” dialog (the caption says “Put it in a separate folder”; the dialog’s buttons are OK and Cancel).'],
    figs: [ifFig('if04_file', 4), ifFig('if04_upload', 4), ifFig('if04_move', 4), ifFig('if04_done', 4)],
    act(k) { const h = hands(k, 'frontR'); h.in('R', 0.2); let t = click(k, h, 0.5, 'if04_file'); t = click(k, h, t + 2.2, 'if04_move', 10); t = click(k, h, t + 2.2, 'if04_upload', -12); t = click(k, h, t + 2.6, 'if04_done', 6); h.out('R', t + 2.4, t + 3); },
  });
  add({
    id: 'launch', ch: 'soft', title: 'Run the interface', tag: 'Interface p.5', cam: 'laptop', person: 'frontR',
    src: [
      { ref: IM(5), text: '⚠️ Running the Interface (Windows)\nOpen the run file\nOpenEVO Interface opens in your default browser' },
      { ref: README + ', STEP 3: Run the Interface', text: 'Windows: Double-click "Windows_Run_OpenEvo.bat"\nMac:     Double-click "Mac_Run_OpenEvo.command"\nFirst launch only: macOS Gatekeeper will block it because it is\nunsigned. Right-click Mac_Run_OpenEvo.command -> Open -> Open.\n(If macOS still refuses on newer versions: System Settings ->\nPrivacy & Security -> scroll down -> "Open Anyway".)\nAfter the first time, a normal double-click works.\n\nOpenEvo will open in your browser at:  http://localhost:8080\n\nThen click "Connect" in the interface to connect to your Arduino.' },
      { ref: CHECK, text: 'Run launcher; browser opens at http://localhost:8080\nTerminal shows ONE startup block only (no duplicate module loads)\nBuild label shows V1 - 2026-06-04 (Production 1.0, pairs with Firmware 2026-06-04 V1)' },
    ],
    note: 'The Interface Manual (pp. 6–7) also shows how to make a desktop shortcut on Windows and Mac. On a Mac the run file is “Mac_Run_OpenEvo.command” (p. 7).',
    conflict: ['The console screenshot on p. 5 says “Starting OpenEvo Interface (V2.9)”, not V1.1; the checklist expects the build label “V1 - 2026-06-04”. The V1.1 interface does not print that label. Its console shows “--- OpenEvo Interface 2026-06-04 V1 ---” and “[BUILD: V1 - 2026-06-11] (Production 1.0 - pairs with Firmware 2026-06-04 V1)” (2026-06-17_OpenEvo_Interface_V1.1.py lines 66–67). The Windows launcher prints “Starting OpenEvo Interface (V1.1 - June 17, 2026)” (Windows_Run_OpenEvo.bat line 13); the Mac launcher prints “Starting OpenEvo Interface (June 17, 2026 - V1.1)...” (Mac_Run_OpenEvo.command line 3). No document explains the different date.'],
    figs: [ifFig('if05_file', 5), ifFig('if05_console', 5), ifFig('if05_iface', 5)],
    act(k) { const h = hands(k, 'frontR'); h.in('R', 0.2); let t = click(k, h, 0.5, 'if05_file'); k.screen(t + 1.6, 'if05_console'); k.screen(t + 3.8, 'if05_iface'); h.out('R', t + 0.6, t + 1.2); k.mark(t + 6.5); },
  });

  // ======================================================================= Connect
  add({
    id: 'sd', ch: 'conn', title: 'Insert an SD card into the faceplate', tag: 'Interface p.9', cam: 'sd', person: 'frontL',
    src: [
      { ref: IM(9), text: 'Insert an SD card into OpenEvo, then click Connect.' },
      { ref: FT(11) + ' (excerpt)', text: 'remove the microSD card from the LCD Faceplate (the card is removed by a push to release the card; do not rip the card out directly)' },
    ],
    conflict: ['The Assembly Manual (Function Testing steps 11 and 18, written for the stand-alone firmware) says to format the card first and recommends 8GB industrial cards. The V1.1 documents only say to insert a card; the V1 firmware creates <i>OEVO.csv</i>, <i>config.txt</i> and <i>cycler.csv</i> on the card if they are missing.',
      'Only the stand-alone documents say to put the card in with the power off and then switch on: “Place the formatted card back into the EasyEVO and turn on the robot.” (Function Testing step 11), “Turn off the EasyEVO, remove the microSD card from the LCD Faceplate, format the card, and reinsert it into the LCD Faceplate. … turn on the EasyEVO.” (Function Testing step 18), and “Switch off the robot, press in the microSD card to remove it from the left side of the LCD screen, … Insert the microSD card back into its slot on the left side of the robot’s LCD panel and turn on the robot.” (Standalone OpenEVO User Manual, Quick Setup step 30, p. 23). The V1.1 Interface Manual (p. 9) only says “Insert an SD card into OpenEvo, then click Connect.”'],
    note: 'From the V1.1 source: the V1 firmware tries to start the card once each time it starts up: at power-on, and again on Connect, because the interface expects opening the USB port to reset the Arduino (interface line 1305). During a run the firmware retries a missing card every 5 s, or every 2 min after the first hour of uptime. The interface asks for the card status right after Connect (interface line 3256), then on every 30th pass of its update loop (lines 2706–2714). That loop waits 2 s between passes (line 8025), so the check comes about once a minute, although the code comment says “every 30 seconds”. The interface also re-initializes the card when “Start Fresh Experiment” starts a run (interface line 3532); resuming a run does not re-initialize it.',
    notIn: ['Which way round the card goes in. (The card slides in as in this site’s 3D Assembly Manual.)', 'Whether the machine should be off when the card goes in under V1.1. The stand-alone documents switch it off first (see above); the V1.1 test checklist instead tests inserting the card while the interface is running (“Insert SD while interface running; label updates to OK within ~30s”, OpenEvo_TEST_CHECKLIST.html line 195). Here the 12 V supply is not plugged in yet, but the Arduino is already connected to the laptop by USB.'],
    act(k) {
      const h = hands(k, 'frontL'); const slot = finalW('sdCard'), out = T4(V(-22, 0, 0)).multiply(slot), near = T4(V(-60, 30, 40)).multiply(slot);
      h.in('R', 0.2); h.to('R', 0.3, 1.2, h.pinch('R', posOf(SW('sdCard', k.T0)).add(V(0, 2, 0)), V(1, 0, 0), V(0, -1, 0), 'pinch')); k.pose('R', 0.3, 'pinch');
      h.grab('R', 1.25, 'sdCard'); k.move('sdCard', 1.3, 2.4, world(near), { arc: 40 }); k.move('sdCard', 2.5, 3.0, world(out)); k.move('sdCard', 3.1, 3.8, world(slot), { lin: true });
      h.drop('R', 3.85); h.out('R', 4.0, 4.7);
    },
    labels: [{ id: 'sdCard', text: 'microSD card' }],
  });
  add({
    id: 'power', ch: 'conn', title: 'Plug in the 12 V supply and switch on', tag: 'firmware', cam: 'back', cams: [[5.2, 'lcd']], person: 'back',
    lead: 'No V1.1 document describes powering the machine. The Standalone OpenEVO User Manual, written for the stand-alone firmware, describes plugging in the power adapter and names the rocker switch. The LCD lines below are the V1 firmware’s own start-up strings, not the stand-alone menu that manual goes on to describe.',
    src: [{ ref: 'Standalone OpenEVO User Manual, Software Installation step 4, pp. 2–3 (excerpt)', text: 'Plug the Power Adapter into your electrical outlet and connect the adapter\'s barrel jack to the OpenEVO Power Port located at the back near the on/off switch. Flip the switch and plug in your OpenEVO’s USB cable to your computer.' },
      { ref: SAM(18, 14) + ' (excerpt)', text: 'At the back of the robot, where the power line goes into the motherboard, there is a rocker switch. Flick the switch to the on position.' },
      { ref: FW + ', lines 1637, 1718, 1742–1746', html: '<span class="lcdq">Initializing...</span> → <span class="lcdq">OpenEvo Ready</span> →<br><span class="lcdq">Welcome to OpenEvo\nPress any button\n   to start</span>' }],
    notIn: ['The order of the USB cable and the power supply. The Standalone OpenEVO User Manual (Software Installation step 4, quoted above, written for the stand-alone firmware) switches the robot on first and only then plugs the USB cable into the computer; here the USB cable has been connected since the USB step. No V1.1 document describes plugging in the power supply or gives an order. (The Assembly Manual’s Function Testing step 11 only says “shut off the robot” / “turn on the robot”, Function Testing step 18 only says “Turn off the EasyEVO” / “turn on the EasyEVO”, and the Assembly Manual names the Rocker Switch only while building it, steps 36, 37, 39, 41, 53 and 58.)',
      'When the LCD shows these start-up strings. The V1 firmware prints “Initializing...” and “OpenEvo Ready” only while it starts up (firmware lines 1637, 1718), then the Welcome screen (lines 1742–1746). No document says whether switching on the 12 V supply restarts the Arduino while it is already powered over USB (the Standalone OpenEVO User Manual, written for use without a PC, says “The robot will initialize”). The Arduino has been on USB since the USB step, and the firmware upload restarts it. Assembly Manual step 85 runs a red wire from the Arduino’s 5V header and a black wire to the GND rail (“These two wires will power the Arduino board directly”), and the LCD’s red wire goes to the 5V rail (step 70). So the firmware may already be running before the rocker switch is pressed. The interface expects the Arduino to restart when Connect opens the port (“waiting for Arduino to reset and initialize...”, interface lines 1303–1306).',
      'Pressing a button on the faceplate now. In the V1 firmware any of the three buttons starts a run; this guide starts runs from the interface instead.'],
    act(k) {
      const h = hands(k, 'back'); const jack = V(60.2, 25.5, -248);
      h.in('R', 0.2); h.to('R', 0.3, 1.2, h.pinch('R', V(205, 8, -262), V(1, 0, 0), V(0, -1, 0)));
      k.pose('R', 0.3, 'pinchBig'); k.move('psuCable', 1.3, 1.31, { ...init('psuCable'), vis: true });
      h.to('R', 1.4, 2.6, h.pinch('R', jack.clone().add(V(0, 0, -14)), V(1, 0, 0), V(0, 0, 1)));
      h.tap('R', 3.0, V(32.5, 24, -246), V(0, 0, 1)); h.out('R', 3.8, 4.4);
      k.lcd(4.0, LCD_INIT); k.lcd(5.0, LCD_READY); k.lcd(6.0, LCD_WELCOME); k.mark(8.5);
    },
    labels: [{ p: [60, 40, -250], text: 'Barrel Jack Connector', to: 3 }, { p: [32, 40, -246], text: 'rocker switch', from: 2.6, to: 4.2 }],
  });
  add({
    id: 'connect', ch: 'conn', title: 'Click Connect', tag: 'Interface p.9', cam: 'laptop', person: 'frontR',
    src: [{ ref: IM(9), text: 'Insert an SD card into OpenEvo, then click Connect.\n\n→ Once connected, you can configure and program your experiment.' }, { ref: CHECK, text: 'Connect → Arduino on correct COM port; USB Watchdog starts' }],
    lead: 'From the V1.1 interface source: there is no COM-port menu; the interface finds the Arduino by itself. On success the status changes from “DISCONNECTED” to “CONNECTED”, and an “OpenEvo Startup” dialog opens offering “Start Fresh Experiment”.',
    conflict: ['Page 9 says that once connected you can configure and program. Page 16 says that once connected a dialog appears, and choosing an option starts the run. The interface source shows the dialog opens after every successful Connect and has no Cancel button. Its code expects the dialog may close without starting (line 3752: “whether user started experiment or not”), but no manual says how to close it.', 'Every toolbar screenshot on pp. 9–11 shows the interface “DISCONNECTED”, so the manual does not show which settings need a connection.'],
    notIn: ['The laptop shows the manual’s own p. 9 screenshot, which was taken while disconnected. It does not show the “CONNECTED” status or the “🚀 OpenEvo Startup” dialog that the V1.1 interface opens after Connect.'],
    figs: [ifFig('if09_connect', 9)],
    act(k) { const h = hands(k, 'frontR'); h.in('R', 0.2); const t = click(k, h, 0.5, 'if09_connect'); h.out('R', t + 2.5, t + 3.1); },
  });
  add({
    id: 'sync', ch: 'conn', title: 'Sync Clocks (after Connect)', tag: 'Interface p.9', cam: 'laptop', person: 'frontR',
    src: [{ ref: IM(9), text: '⚠️First time connecting to OpenEvo: Sync Clocks\n\nClicking Sync Clocks sets the Arduino\'s onboard Real Time Clock (RTC) to match your computer\'s current time.\n\nThis only needs to be done once — the RTC keeps time independently on its own battery, which lasts for years.' }, { ref: CHECK, text: 'Sync Clocks runs without error\nArduino timestamps align with system time (spot-check CSV/LCD)' }],
    conflict: ['The manual puts Sync Clocks before Connect, and its screenshot shows the interface “DISCONNECTED”. The V1.1 interface source (2026-06-17_OpenEvo_Interface_V1.1.py, lines 3902–3908) refuses Sync Clocks while disconnected. It shows “❌ Arduino not connected - Connect first to sync time” and does not set the clock. Click Connect first, then Sync Clocks. This guide therefore shows Sync Clocks after Connect.'],
    notIn: ['Closing the “🚀 OpenEvo Startup” dialog that Connect opens, without starting a run, so that Sync Clocks can be clicked. No document says how (see the Connect step).', 'The laptop shows the manual’s own p. 9 screenshot, which was taken while disconnected.'],
    figs: [ifFig('if09_sync', 9)],
    act(k) { const h = hands(k, 'frontR'); h.in('R', 0.2); const t = click(k, h, 0.5, 'if09_sync', 12); h.out('R', t + 2.5, t + 3.1); },
  });

  // ======================================================================= Calibrate
  add({
    id: 'configure', ch: 'cal', title: 'Configure: LED brightness 500, OD threshold high', tag: 'Interface p.10', cam: 'laptop', person: 'frontR',
    src: [
      { ref: IM(10), text: '⚠️Setting up OpenEvo: Calibration\n\nClick Configure OpenEvo to enter configuration settings.\n\n•  Under Other Settings, set the 940 nm LED brightness — 500 is a good starting value. Then click Save & Export Configuration.\n•  Set the OD threshold well above your target for now to prevent the pumps from triggering during calibration. You can adjust this later.' },
      { ref: README, text: 'After clicking "Save Configuration", wait 2–3 seconds for the SD card to write.\nLook for confirmation in the terminal before closing.' },
    ],
    notIn: ['A number for “well above your target”: the screenshot shows OD Threshold 5.0, but the text does not recommend a value.', 'Not animated: waiting 2–3 seconds for the SD card to write and looking for confirmation in the terminal before closing (README, Troubleshooting). The README does not say what that confirmation looks like; the V1.1 test checklist says “Save &amp; Export Configuration; wait 2–3s; terminal shows SAVE_CONFIG_TO_SD” (OpenEvo_TEST_CHECKLIST.html line 232). In the V1.1 interface source, when the Arduino is connected, “Save &amp; Export Configuration” prints, among other lines, “📤 Sending SAVE_CONFIG_TO_SD command to Arduino...” and, 2 s later, “✅ Configuration save to SD card completed” (lines 4492–4495).'],
    figs: [ifFig('if10_cfg', 10), ifFig('if10_other', 10)],
    act(k) { const h = hands(k, 'frontR'); h.in('R', 0.2); let t = click(k, h, 0.5, 'if10_cfg'); t = click(k, h, t + 1.8, 'if10_other', 14); t = click(k, h, t + 2.6, null, 24); h.out('R', t + 3.0, t + 3.6); },
  });
  add({
    id: 'odcal', ch: 'cal', title: 'OD calibration with samples of cells', tag: 'Interface p.10', cam: 'odcal', cams: [[9.5, 'laptop']], person: 'front',
    src: [
      { ref: IM(10), text: '⚠️ Prepare 40 ml of cells (Grow many extra cells before this step) at the OD range you want to calibrate in a 90 ml glass vial with a stir bar — no lid needed during calibration.\n\nMeasure the OD600 of each sample with your spectrophotometer. For samples above ~OD600 1.5, dilute before measuring, then back-calculate the OD of the undiluted sample.\n\n•  Put the vial into OpenEvo\n•  Pause then unpause to sync the stir bar\n•  Wait for the IR value to stabilize\n•  Then record it\n\nFor each sample, enter two values in the Configuration window (shown below):\n\n•  The IR value displayed in OpenEvo while that sample is in the device\n•  The OD600 of the sample (back-calculated if diluted)' },
      { ref: README + ' (excerpt)', text: 'Minimum: 2 calibration points (low OD + high OD)\nRecommended: 4 points for best accuracy across full range' },
      { ref: README + ' (excerpt)', text: 'Set IR = 0 to skip an optional mid point.\n\nR² quality guide:\n  R² > 0.98 = Excellent\n  R² > 0.95 = Good\n  R² < 0.90 = Check calibration points' },
    ],
    conflict: ['“Pause then unpause” needs a running experiment: the Pause button only exists after Connect and a start (p. 16). The calibration pages do not say to start a run first. The V1 firmware also reads the IR sensor only while an experiment is running (<i>if (isRunning)</i> → calculateOD940(), firmware lines 1947–1952; the sensor is read inside calculateOD940(), line 2409), and switches the stir bar on only when a run starts (lines 738–741; a new stirring speed turns it on only if running, lines 1032–1040). So under V1.1 a run has to be started (Start Fresh Experiment, see “Connect and Start Fresh Experiment”) before an IR value appears and the sample stirs. That is why this guide shows the vial stirring and the running-experiment screen here. Page 10’s instruction to set the OD threshold well above your target “to prevent the pumps from triggering during calibration” is what stops that run from diluting.', 'The configuration window’s heading says “Always use zero and the threshold/high OD”; the README’s example Point 1 is “Clear media … OD ≈ 0.1”.'],
    notIn: ['How many samples to make and whether 40 ml is per sample.', 'Using this guide’s vial for the samples, and cleaning it afterwards.', 'Not animated: measuring each sample’s OD600 on a spectrophotometer (diluting samples above ~OD600 1.5 and back-calculating), and the “Pause then unpause to sync the stir bar”.', 'The LCD values: shown with the example values printed in the Interface Manual’s LCD mirror (p. 17).'],
    figs: [ifFig('if10_odcal', 10)],
    act(k) {
      const h = hands(k, 'front'); const IN = back('vial'), above = T4(V(0, 160, 0)).multiply(finalW('vial'));
      k.set('vialLiquid', 0, 0, 'media'); k.set('turbid', 0, 0, 1); k.set('vialFill', 0.2, 1.2, 0.44);
      k.move('stirBar', 0.1, 0.11, back('stirBar'));
      h.in('R', 0.2); h.to('R', 0.4, 1.4, h.grip('R', posOf(VIAL_BENCH).add(V(vc.x, 70, vc.z)).add(V(0, 0, 0)), V(0, 1, 0), V(0, 0, -1)));
      k.pose('R', 0.4, 'grip'); h.grab('R', 1.45, 'vial');
      k.move('vial', 1.5, 3.2, world(above), { arc: 80 }); k.move('vial', 3.3, 4.3, IN); h.drop('R', 4.35); h.out('R', 4.4, 5.0);
      k.lcd(4.6, LCD_RUN_EX); k.set('stir', 5.0, 5.0, 1);
      h.in('L', 9.6, 'frontR'); k.who(9.6, 'L', 'frontR');
      k.screen(9.8, 'if10_odcal'); k.mark(14.5);
    },
    labels: [{ id: 'vial', text: 'sample: 40 ml of cells + stir bar, no lid', to: 9 }],
  });
  add({
    id: 'tubing', ch: 'cal', title: 'Put 60mm tube segments on the pump nozzles', tag: 'FT 1', cam: 'bench', cams: [[3.2, 'pumps']], person: 'frontL',
    src: [{ ref: FT(1), text: T(1) },
      { ref: 'Assembly Manual, step 69 (excerpt)', text: 'With the robot’s LCD screen facing you, the motors from left to right are M1, M2, M3, and M4.' },
      { ref: IM(20), text: 'The four pumps are:\n\n●  Pump 1 — Neutral — neutral media inlet\n●  Pump 2 — Positive — positive selection media inlet\n●  Pump 3 — Negative — negative selection media inlet\n●  Pump 4 — Empty — waste removal' }],
    lead: 'A physical step from the Assembly Manual that does not depend on the firmware. The pump labels follow the V1.1 software: Assembly Manual step 69 wires the motors M1–M4 left to right (screen facing you), and the V1 firmware drives Pump 1–4 on Motor Shield motors 1–4 (lines 281–284).',
    conflict: ['Function Testing step 1 calls them “DC pump motors”; step 3 calls them stepper motors on a “CNC Shield”. Both the V1 and the stand-alone firmware drive DC motors through the Adafruit Motor Shield.',
      '<b>Pump names.</b> Function Testing step 3 (stand-alone firmware) names the pumps left to right NEU, WST, POS, NEG. Under the V1 firmware and V1.1 interface, with Assembly Manual step 69’s wiring, the second pump from the left is Pump 2 – Positive and the rightmost pump is Pump 4 – Empty (waste). The Standalone OpenEVO User Manual uses the same order (“WST; second pump, left to right”, Quick Setup step 19), yet the stand-alone firmware itself empties the vial with pump 4 (easyEVOTypeD.ino line 207). This guide’s advice, not the documents’: run each pump once with Manual Pump and confirm which is which before connecting the media and waste lines.'],
    notIn: ['The cutting tool: scissors are shown, but the Assembly Manual names no tool. The cutting and the fitting of the adapters are not animated: the 60mm segments appear on the bench after the scissors move, and each Barb-To-Male Luer Lock Adapter appears on its segment as it is picked up. The manual says to “push the tubing at least 2mm over the top of the barb to ensure a safe and secure fit”.', 'The order the segments are put on, and the hand doing it (shown from behind the robot).'],
    figs: [amFig('am69_1', 69, 'after step 1'), amFig('am69_2', 69, 'after step 1')],
    act(k) {
      const h = hands(k, 'frontL');
      // scissors cut (shown as the scissors moving over the coil)
      const sc = SW('scissors', k.T0);
      h.in('R', 0.2); h.to('R', 0.3, 1.1, h.pinch('R', posOf(sc).add(V(0, 3, 0)), V(1, 0, 0)));
      k.pose('R', 0.3, 'pinchBig'); h.grab('R', 1.15, 'scissors'); k.move('scissors', 1.2, 1.9, world(M4(-430, 30, 310, 0.4)), { arc: 30 }); k.move('scissors', 2.2, 2.9, world(sc), { arc: 30 }); h.drop('R', 2.95);
      for (let i = 0; i < 4; i++) for (const s of ['in', 'out']) { const id = `pumpTube${i}${s}`; k.move(id, 2.0, 2.001, { ...D.stateAt(id, k.T0), vis: true }); }
      h.out('R', 3.0, 3.4);
      // the adapters go on, then each segment onto its nozzle from behind
      let t = 3.6; h.in('R', t, 'back'); k.who(t, 'R', 'back');
      for (let i = 0; i < 4; i++) for (const s of ['in', 'out']) {
        const id = `pumpTube${i}${s}`, luer = `pumpLuer${i}${s}`;
        k.move(luer, t, t + 0.001, back(luer));
        const topB = tubeTop(i, s).applyMatrix4(SW(id, k.T0 + t).multiply(finalW(id).invert()));
        h.to('R', t, t + 0.55, h.pinch('R', topB, V(0, 0, 1), V(0, -1, 0), 'pinchTube')); k.pose('R', t, 'pinchTube', 0.2);
        h.grab('R', t + 0.57, id); k.move(id, t + 0.6, t + 1.35, back(id), { arc: 70 }); h.drop('R', t + 1.4);
        t += 1.45;
      }
      h.out('R', t, t + 0.6, 'back');
    },
    labels: [{ id: 'coil', text: 'Silicone Tubing 1/8" ID x 1/4" OD', to: 3 }, { id: 'pump0', text: 'Pump 1 - Neutral (M1)', from: 4 }, { id: 'pump1', text: 'Pump 2 - Positive (M2)', from: 4 }, { id: 'pump2', text: 'Pump 3 - Negative (M3)', from: 4 }, { id: 'pump3', text: 'Pump 4 - Empty (M4)', from: 4 }],
  });
  add({
    id: 'caltubes', ch: 'cal', title: 'Make the calibration tubes and connect pump 1', tag: 'FT 4', cam: 'calib', person: 'left',
    src: [{ ref: FT(4), text: T(4) }, { ref: IM(20), text: 'The four pumps are:\n\n●  Pump 1 — Neutral — neutral media inlet\n●  Pump 2 — Positive — positive selection media inlet\n●  Pump 3 — Negative — negative selection media inlet\n●  Pump 4 — Empty — waste removal' }],
    lead: 'A physical step from the Assembly Manual. The tubes go on the first pump: NEU in the Assembly Manual, which the interface calls “Pump 1 - Neutral”.',
    conflict: [
      '<b>Which pump is the waste pump.</b> Assembly Manual step 69 says “With the robot’s LCD screen facing you, the motors from left to right are M1, M2, M3, and M4.” The V1 firmware drives Pump 1–4 on Motor Shield motors 1–4 (lines 281–284) and empties the culture with pump 4 (line 2765). The interface names them 1 Neutral, 2 Positive, 3 Negative, 4 Empty, and the stand-alone code has wastePumpNumber = 4. Function Testing step 3, however, lists the pumps left to right as NEU, WST, POS, NEG. By step 69 and the software, the waste pump is the rightmost one (FT3’s “NEG”) and the second pump (FT3’s “WST”) is Positive. Run each pump once with Manual Pump and confirm which is which before connecting the media and waste lines.',
      'Function Testing step 4 says to connect the needle’s barbed assembly to a tube’s <i>female</i> luer, while the pump nozzles carry <i>male</i> luer adapters (Function Testing step 1). The photos are not detailed enough to settle how the needle attaches.',
    ],
    notIn: ['Not animated: cutting the two 38cm pieces of silicone tubing, attaching the Barb-To-Female Luer Lock connectors, and connecting the Barb-to-Male Luer Lock connector and 2” 14 Gauge Dispensing Needle to one tube (the finished tubes appear on the pump).',
      'How the needle attaches. Shown: both Barb-To-Female Luer Lock connectors on the first pump’s male luer adapters, and the Barb-to-Male Luer Lock connector (with the 2” 14 Gauge Dispensing Needle) pushed barb-first into the free end of the tubing with the needle. The Assembly Manual instead says “Connect this barbed needle assembly to one of the silicone tubing’s female connectors.”',
      'How the tubes are routed between the pump and the beaker (shown as in the Function Testing step 4–5 photos).'],
    figs: [amFig('am71_2', 71, 'after step 4'), amFig('am71_3', 71, 'after step 4'), amFig('am72_1', 72, 'after step 4')],
    act(k) {
      const h = hands(k, 'left');
      h.in('R', 0.2); h.in('L', 0.2);
      const bk = SW('calBeaker', k.T0), cn = SW('calConical', k.T0);
      h.to('R', 0.3, 1.1, h.grip('R', posOf(bk).add(ctr('calBeaker').sub(posOf(finalW('calBeaker')))).add(V(0, 0, 0)), V(0, 1, 0), V(1, 0, 0))); k.pose('R', 0.3, 'grip');
      h.grab('R', 1.15, 'calBeaker'); k.move('calBeaker', 1.2, 2.4, back('calBeaker'), { arc: 50 }); h.drop('R', 2.45); h.out('R', 2.5, 3.0);
      h.to('L', 0.6, 1.4, h.grip('L', posOf(cn).add(V(0, 60, 0)).add(ctr('calConical').sub(posOf(finalW('calConical')))).setY(60), V(0, 1, 0), V(1, 0, 0))); k.pose('L', 0.6, 'grip');
      h.grab('L', 1.45, 'calConical'); k.move('calConical', 1.5, 2.7, back('calConical'), { arc: 50 }); h.drop('L', 2.75); h.out('L', 2.8, 3.3);
      // tubes connected to the first pump's two adapters
      const pl = tubeTop(0, 'in').add(V(0, 16, 0)), pr = tubeTop(0, 'out').add(V(0, 16, 0));
      h.in('R', 3.4); h.to('R', 3.5, 4.3, h.pinch('R', pl, V(1, 0, 0), V(0, -1, 0), 'pinchTube')); k.pose('R', 3.5, 'pinchTube');
      for (const id of ['calTubeIn', 'calLuerF0']) k.move(id, 4.4, 4.401, back(id));
      h.to('R', 4.8, 5.4, h.pinch('R', pr, V(1, 0, 0), V(0, -1, 0), 'pinchTube'));
      for (const id of ['calTubeOut', 'calLuerF1']) k.move(id, 5.5, 5.501, back(id));
      k.move('calLuerM', 5.5, 5.501, luerAt('prime')); k.move('calNeedle', 5.5, 5.501, needleAt('prime')); k.set('calShape', 5.5, 5.5, 'prime');
      h.out('R', 5.8, 6.5); k.mark(8);
    },
    labels: [{ id: 'calBeaker', text: 'beaker of water', from: 3 }, { id: 'calConical', text: '15mL conical tube', from: 3 }, { id: 'calNeedle', text: '2" 14 Gauge Dispensing Needle', from: 6 }],
  });
  add({
    id: 'prime', ch: 'cal', title: 'Prime the lines with Manual Pump, needle over the beaker', tag: 'FT 5 · p.20', cam: 'calib', person: 'left',
    src: [{ ref: FT(5) + ' (excerpt)', text: 'Keep pressing until water is ejected from the needle. Keep the needle over the beaker to avoid making a mess. This primes the needle intake line with liquid so that subsequent dispensations will be only ejections from the needle, not dead volume.' },
      { ref: IM(20), text: 'Click Manual Pump from the main menu to run any pump manually for a specific volume. Select the pump and enter the desired volume in mL, then click Run Pump.' }],
    conflict: ['The Assembly Manual primes with the stand-alone PRIME PUMPS screen (UP/DOWN buttons), which the V1 firmware does not have. The Interface Manual’s pump calibration (p. 11) does not mention priming. In V1 the only control that runs one chosen pump for a chosen volume is Manual Pump (pulses of nominally 0.1 mL, firmware line 236). Every pump command in the V1 firmware runs the pumps in one direction only: Manual Pump, the dilutions of a run, and Skip Step (with media change), which “triggers a dilution with the new step\'s media type” (Interface Manual p. 20). All of these use run(BACKWARD) (firmware lines 1116–1134, 2765, 2878). So Function Testing step 6’s “reverse the liquid back into the beaker” is not possible.'],
    notIn: ['Using Manual Pump to prime. The priming volume on the laptop and the LCD is only an example (the laptop shows the p. 11 calibration dialog, 10 mL); no document gives one. Run Manual Pump again until water is ejected from the needle (Assembly Manual Function Testing step 5).',
      'The LCD after pumping: it returns to the running-experiment screen carried over from the OD calibration step, with the example values from the Interface Manual’s LCD mirror (p. 17). In the V1 firmware that screen only comes back if an experiment is running (<i>if (isRunning)</i>, line 1947). Otherwise the LCD stays at “MANUAL PUMP 1 / Vol: …mL”. The documents do not say whether a run should be active during priming or pump calibration; Interface Manual p. 20 only says “Manual pumping can be done while an experiment is running or while the turbidostat is paused.”',
      'Holding the needle over the beaker by hand (the Function Testing step 4 photo shows a hand holding it).'],
    act(k) {
      const h = hands(k, 'left'); const np = posOf(SW('calNeedle', k.T0));
      h.in('L', 0.2); h.to('L', 0.3, 1.1, h.pinch('L', np.clone().add(V(0, 62, 0)), V(0, 0, 1), V(0, -1, 0))); k.pose('L', 0.3, 'pinchBig');
      // Manual Pump → choose pump 1 and a volume → RUN PUMP
      h.in('R', 0.6, 'frontR'); k.who(0.6, 'R', 'frontR');
      let t = click(k, h, 0.8, 'if11_mpbtn'); t = click(k, h, t + 0.9, 'if11_mpdlg', 10); t = click(k, h, t + 0.9, null, -10);
      h.out('R', t + 0.3, t + 0.9, 'frontR');
      const p0 = t + 0.1, p1 = p0 + 4.8;
      k.set('pumpRun', p0, p0, 0); k.set('flow', p0, p0, 'calTubeIn,calTubeOut');
      for (let i = 1; i <= 10; i++) k.lcd(p0 + i * 0.45, LCD_PUMP(i));
      k.set('pumpRun', p1, p1, -1); k.set('flow', p1, p1, ''); k.lcd(p1 + 0.2, LCD_RUN_EX);
      h.out('L', p1 + 0.6, p1 + 1.2);
    },
    labels: [{ id: 'calNeedle', text: 'needle over the beaker' }],
  });
  add({
    id: 'pumpcal', ch: 'cal', title: 'Calibrate pump 1: Manual Pump, 10 mL into the tube', tag: 'Interface p.11', cam: 'calibClose', cams: [[2.2, 'laptop'], [6.2, 'calibClose']], person: 'left',
    src: [{ ref: IM(11), text: '⚠️ Setting up OpenEvo: Pump calibration\n\nCalibrate each pump using water. Set a pump speed, run it, and measure the volume dispensed — adjust the speed up or down until the correct volume is delivered. Click Save and Exit to return to the main menu.\n\nFor example, start pump 1 at a speed of 1000 as an initial reference point.\n\nFrom the main menu, click Manual Pump. Select pump 1 and a target volume. Place the input tube in water and the output tube in a graduated cylinder, then click Run Pump.\n\nMeasure the dispensed volume and adjust the motor speed up or down until it matches the target. Repeat for each remaining pump.' },
      { ref: CHECK, text: 'Manual Pump runs each pump with feedback' }],
    conflict: ['Page 11 suggests a starting speed of 1000, its screenshot shows 1111–1114, and the firmware and interface defaults are 1161 / 1162 / 1162 / 1161.', 'The text says “graduated cylinder”; the photos show a 15 mL conical tube held by hand.', 'No “Save and Exit” button appears in any screenshot; the configuration window’s button is “SAVE & EXPORT CONFIGURATION”.'],
    notIn: ['Which window holds the “Pump Speeds (RPM)” fields (probably Configure OpenEvo; the manual does not say).',
      'Setting the starting pump speed before the first run (p. 11: “start pump 1 at a speed of 1000”) is not animated; the run shown uses whatever pump speed is currently saved (interface default 1161 for Pump 1).',
      'The LCD after pumping: shown returning to the running-experiment screen with the p. 17 example values. In the V1 firmware that happens only if an experiment is running (line 1947); otherwise it stays at “MANUAL PUMP 1 / Vol: 10.0mL”. The documents do not say whether a run should be active here.'],
    figs: [ifFig('if11_mpbtn', 11), ifFig('if11_mpdlg', 11), ifFig('if11_photo1', 11), ifFig('if11_photo2', 11)],
    act(k) {
      const h = hands(k, 'left');
      h.in('L', 0.2); const hover = needleAt('hover'), fin = needleAt('final');
      h.to('L', 0.3, 1.0, h.pinch('L', posOf(SW('calNeedle', k.T0)).add(V(0, 62, 0)), V(0, 0, 1), V(0, -1, 0))); k.pose('L', 0.3, 'pinchBig'); h.grab('L', 1.05, 'calNeedle');
      k.set('calShape', 1.1, 1.1, 'hover'); k.move('calNeedle', 1.1, 1.9, hover); k.move('calLuerM', 1.1, 1.9, luerAt('hover'));
      k.set('calShape', 2.0, 2.0, 'final'); k.move('calNeedle', 2.0, 2.6, fin); k.move('calLuerM', 2.0, 2.6, luerAt('final'));
      // Manual Pump → pump 1, 10 mL → RUN PUMP
      h.in('R', 2.2, 'frontR'); k.who(2.2, 'R', 'frontR'); let t = click(k, h, 2.4, 'if11_mpbtn'); t = click(k, h, t + 0.9, 'if11_mpdlg', 10); t = click(k, h, t + 0.9, null, -10); h.out('R', t + 0.3, t + 0.9, 'frontR');
      const p0 = t + 0.1, p1 = p0 + 6.1;
      k.set('pumpRun', p0, p0, 0); k.set('flow', p0, p0, 'calTubeIn,calTubeOut'); k.set('lvl:calConical', p0, p0 + 6, 1);
      for (let i = 1; i <= 10; i++) k.lcd(p0 + i * 0.6, LCD_PUMP(i));
      k.set('pumpRun', p1, p1, -1); k.set('flow', p1, p1, ''); k.lcd(p1 + 0.3, LCD_RUN_EX);
      h.drop('L', p1 + 0.3); h.out('L', p1 + 0.4, p1 + 1.0); k.mark(p1 + 2.2);
    },
    labels: [{ id: 'calConical', text: 'read the level: target 10 mL', from: 12.4 }],
  });
  add({
    id: 'adjust', ch: 'cal', title: 'Adjust the speed, dry the tube, repeat for every pump', tag: 'p.11 · FT 7', cam: 'laptop', cams: [[4.6, 'calibFront']], person: 'frontR',
    src: [{ ref: IM(11), text: 'Measure the dispensed volume and adjust the motor speed up or down until it matches the target. Repeat for each remaining pump.' },
      { ref: FT(7) + ' (excerpt)', text: 'Lastly, please use a twisted paper towel to remove any water in the tube in between measurements so you do not accidentally bias the set of dispensations with residual water.' },
      { ref: CHECK, text: 'Pump speed change saves and persists after reconnect' }],
    conflict: ['The Assembly Manual’s Function Testing step 7 changes pump values by editing and re-uploading the code (variables such as neutralMediaRotationStepsForward). Those variables do not exist in the V1 firmware: its pump values are pumpOneSpeed … pumpFourSpeed, and the interface sends its own Pump Speeds to the Arduino when you click SAVE &amp; EXPORT CONFIGURATION (interface V1.1 lines 4442–4443) and when you start a fresh experiment (lines 3584–3586), so in V1.1 the speeds are set in the interface.'],
    notIn: ['Not animated: entering the new speed, clicking SAVE & EXPORT CONFIGURATION (in the V1.1 interface this sends SET_PUMP_SPEED for each pump to the Arduino, lines 4442–4443), and re-running Manual Pump to check it.',
      'Emptying the conical tube between runs.', 'Moving the calibration tubes to pumps 2, 3 and 4 (not animated here); the Assembly Manual’s Function Testing step 6 says to “reconnect to the next pump and repeat this process”.',
      'How large a speed change to make in V1.1. The Interface Manual gives no step size. The Assembly Manual’s Function Testing step 7 recommends “steps of 20 or 40 if you are within 0.5mL of the 10mL mark” and “100 units if you are off by more than 1mL” (it says nothing about 0.5–1 mL off). Those numbers are for the motor step values in the Assembly Manual’s code screenshot (e.g. neutralMediaRotationStepsForward = 1080, p. 73). The V1 firmware uses pump speeds instead (pumpOneSpeed … pumpFourSpeed, 1161/1162 by default, “PWM values (0-4095)”), and no document says whether the same step sizes apply.',
      'Taking the calibration tubes off the pump afterwards (shown at the end of this step as the tubes, beaker and conical tube disappearing).'],
    figs: [ifFig('if11_speeds', 11)],
    act(k) {
      const h = hands(k, 'frontR'); h.in('R', 0.2); let t = click(k, h, 0.5, 'if10_cfg'); t = click(k, h, t + 1.2, 'if11_speeds', 12); h.out('R', t + 1.5, t + 2.1);
      const tw = SW('towel', k.T0); const inTube = M4(-118, 40, -6);
      k.set('lvl:calConical', 4.6, 5.2, 0);
      k.move('towel', 5.4, 5.401, world(tw)); h.in('L', 5.4, 'left'); k.who(5.4, 'L', 'left');
      h.to('L', 5.5, 6.2, h.pinch('L', posOf(tw).add(V(0, 6, 0)), V(0, 0, 1))); k.pose('L', 5.5, 'pinchBig'); h.grab('L', 6.25, 'towel');
      k.move('towel', 6.3, 7.3, world(T4(V(0, 120, 0)).multiply(inTube)), { arc: 60 }); k.move('towel', 7.4, 8.2, world(inTube)); k.move('towel', 8.6, 9.4, world(T4(V(0, 120, 0)).multiply(inTube)));
      h.drop('L', 9.45); k.move('towel', 9.5, 9.501, world(tw, false)); h.out('L', 9.5, 10.1, 'left');
      for (const id of ['calTubeIn', 'calTubeOut', 'calLuerF0', 'calLuerF1', 'calLuerM', 'calNeedle', 'calBeaker', 'calConical']) k.move(id, 11.0, 11.001, { ...D.stateAt(id, k.T0 + 10.9), vis: false });
      k.mark(12);
    },
    labels: [{ id: 'towel', text: 'twisted paper towel', from: 5.5 }],
  });
  add({
    id: 'ledcal', ch: 'cal', title: 'LED intensity calibration (light meter)', tag: 'Interface p.12', cam: 'laptop', person: 'frontR',
    src: [{ ref: IM(12), text: '⚠️ Setting up OpenEvo: LED intensity calibration\n\nCalibrate each LED using a light meter. Press the Test button to turn on an LED, then measure its output with your light meter. Enter the measured intensity and the LED\'s wavelength (optional) into the calibration window.\n\nLED intensity is controlled via PWM. Note that the light does not illuminate all cells uniformly — the calibration values serve as a reference to standardize measurements across different LEDs and evolution campaigns, allowing light doses to be compared consistently.' },
      { ref: CHECK, text: 'LED Test/Off buttons work for at least one LED' }],
    notIn: ['Which window holds the “LED Intensity Calibration (mW/cm²)” panel and which button opens it. The Interface Manual says only “the calibration window”. In the V1.1 interface code the panel is in the Configure OpenEvo dialog, but the manual does not say so.',
      'Not animated: the LED turning on after Test, typing in the measured intensity and wavelength, and saving. Page 12 does not mention saving; page 11 says “Click Save and Exit”.',
      'Where to hold the light meter and which meter to use. The light meter is not shown.'],
    figs: [ifFig('if12_led', 12)],
    act(k) { const h = hands(k, 'frontR'); h.in('R', 0.2); let t = click(k, h, 0.5, 'if12_led'); t = click(k, h, t + 1.5, null, -20); h.out('R', t + 2, t + 2.6); },
  });
  add({
    id: 'other', ch: 'cal', title: 'Other settings and the waste needle height', tag: 'Interface p.13', cam: 'laptop', person: 'frontR',
    src: [{ ref: IM(13), text: '⚠️ Setting up OpenEvo: Other settings\n\nThis section lets you set:\n\n•  Temperature — target growth temperature\n•  OD threshold — the OD value that triggers a media exchange\n•  Stirring speed\n•  940 nm LED brightness — used for OD measurement\n•  Dilution volume — how much fresh media is added per dilution\n\nDuring each dilution, ~60 ml of media is removed — intentionally more than the vial volume to prevent overflow. The minimum volume retained depends on the height of the waste needle. To set it: fill the vial to the volume you want left after removal, then lower the needle to that level.\n⚠️ Do not stir so fast that the liquid vortex blocks the 940nm LED light path.' }],
    conflict: ['“~60 ml … intentionally more than the vial volume”: the vial is 90 ml. The V1 firmware empties 1.5 × the fill volume (600 pulses against 400 by default).',
      'The field is labelled “Dilution Media Vol (ml)”, but the interface stores and sends its value as a number of pump pulses (max_dispensations: interface V1.1 lines 225, 4307 and 4450; line 225 comment: “Pump pulses per media change (~40mL at 0.1mL/pulse)”). Each pulse is nominally 0.1 mL (firmware line 236), so 400 means about 40 mL and the p. 13 example “10” means about 1 mL. The fill is that many pulses (firmware line 2876) and the removal is 1.5 × that many (firmware line 2761), so “~60 ml” holds only at the default 400.',
      'The two “Other Settings” screenshots (pp. 10 and 13) show different example values; only the LED value 500 is recommended in the text.'],
    notIn: ['Which of the Assembly Manual vial’s five 2” needles is the waste needle, and how far it can be lowered. Not animated. (The Standalone OpenEVO User Manual’s vial has four 2” needles and one 4” waste needle instead, p. 6.)'],
    figs: [ifFig('if13_other', 13)],
    act(k) { const h = hands(k, 'frontR'); h.in('R', 0.2); const t = click(k, h, 0.5, 'if13_other'); h.out('R', t + 3, t + 3.6); },
  });

  // ======================================================================= Program
  add({
    id: 'program', ch: 'prog', title: 'Program the experiment (Cycle Program Editor)', tag: 'Interface p.14', cam: 'laptop', person: 'frontR',
    src: [{ ref: IM(14), text: '⚠️ OpenEvo: Programming an Experiment\n\nProgramming an Experiment\n\nClick Cycle Program Editor from the main menu to set up your experiment sequence.\n\nA program consists of a series of steps. Each time the OD threshold is reached and a dilution occurs, OpenEvo counts one dilution. After the set number of dilutions, it advances to the next step.\n\nEach step has two settings:\n\n•  Media type — which pump is used for the dilution:\n      •  Neutral — neutral media (no selection pressure)\n      •  Positive — positive selection media\n      •  Negative — negative selection media\n•  LED brightness — intensity of the stimulation LED for that step (0–100%)\n\nDilutions per Step (at the top of the editor) sets how many dilutions occur before advancing to the next step. For example, setting this to 5 means each step lasts 5 dilutions before the program moves on.\n\nUse Add Step to extend the sequence, or remove steps as needed. Once your program is set, click Save & Upload to Arduino to send it to the device and save it to the SD card.\n\nThe program runs through all steps in order. When the last step is reached, it loops back to the beginning and repeats.' }],
    conflict: ['The text names “Cycle Program Editor” and “Save & Upload to Arduino”; the toolbar button reads “CYCLE PROGRAM”, and the editor has no “Save &amp; Upload to Arduino” button: its labelled buttons are “+ ADD STEP”, “CANCEL” and “SAVE”, and each step row has a trash-can button in the “Delete” column.'],
    figs: [ifFig('if14_prog', 14)],
    act(k) { const h = hands(k, 'frontR'); h.in('R', 0.2); let t = click(k, h, 0.5, 'if05_iface'); t = click(k, h, t + 0.9, 'if14_prog', 10); t = click(k, h, t + 3, null, 26); h.out('R', t + 1, t + 1.6); },
  });

  // ======================================================================= Vial and sterilizing
  add({
    id: 'vialbuild', ch: 'vial', title: 'Assemble the reactor vial', tag: 'FT 13', cam: 'bench', person: 'frontL',
    src: [{ ref: FT(13), text: T(13) }],
    conflict: ['The step’s first sentences refer to an INCUBATION reference run, a state of the stand-alone firmware. The V1 firmware has no INCUBATE state.', 'The Assembly Manual’s introduction (p. 3) and many of its Function Testing steps (2, 3, 5–9, 11–13, 16–18 and 20) call the machine “EasyEVO”; the manual’s cover and the V1.1 release files call it OpenEVO/OpenEvo.'],
    notIn: ['Stopping the stirrer, taking the calibration sample out of the reactor well, discarding the 40 ml of cells and taking the stir bar out of the vial. No document describes these; dispose of live culture as your institution’s biosafety rules require.',
      'Reusing the OD-calibration vial here, and cleaning it. Function Testing step 13 does not describe this. The only vial-washing instruction is in Function Testing step 9 (Assembly Manual p. 75, heater test): “If the vial is dirty, wash it with dish soap until spotless”.',
      'The LCD values: shown with the example values printed in the Interface Manual’s LCD mirror (p. 17). The documents do not say whether a run is still going at this point or how to stop it before the vial is built.',
      'How the luers go onto the tubes and the tubes onto the needles: each 6cm tube appears on its needle, with a luer connector at each end, as the hand reaches it. The steps follow the manual’s order.',
      'Which hand holds what.'],
    figs: [amFig('am78_1', 78, 'after step 13'), amFig('am78_2', 78, 'after step 13')],
    act(k) {
      const h = hands(k, 'frontL');
      // the calibration sample comes out of the well and back to the bench, emptied
      k.set('stir', 0, 0, 0); k.lcd(0, LCD_RUN_EX);
      k.move('vial', 0.2, 1.6, world(VIAL_BENCH), { arc: 160 }); k.set('vialFill', 1.6, 1.61, 0); k.set('turbid', 1.6, 1.61, 0);
      k.move('stirBar', 1.62, 1.63, world(moved('stirBar', V(-200 - ctr('stirBar').x, -box('stirBar').min.y, 380 - ctr('stirBar').z))));
      h.in('R', 1.8); h.in('L', 1.8);
      // step 13's order: a luer on each end of every tube, each tube onto a needle ...
      let t = 1.9;
      for (let i = 0; i < 5; i++) {
        const nid = 'needle' + i, X = SW(nid, k.T0 + 1.7).multiply(finalW(nid).invert());
        h.to('L', t, t + 0.45, h.pinch('L', ctr('ntubeLuer' + i + 'a').applyMatrix4(X), V(0, 0, 1), V(0, -1, 0), 'pinch'));
        if (i === 0) k.pose('L', t, 'pinch', 0.2);
        for (const id of ['ntube' + i, 'ntubeLuer' + i + 'a', 'ntubeLuer' + i + 'b']) k.move(id, t + 0.5, t + 0.501, back(id));
        t += 0.7;
      }
      // ... the stir bar into the vial, the cap on ...
      const sb = SW('stirBar', k.T0 + 1.7);
      h.to('R', t, t + 0.7, h.pinch('R', posOf(sb).add(ctr('stirBar').sub(posOf(finalW('stirBar')))).add(V(0, 4, 0)), V(1, 0, 0))); k.pose('R', t, 'pinchBig');
      h.grab('R', t + 0.75, 'stirBar'); k.move('stirBar', t + 0.8, t + 1.8, back('stirBar'), { arc: 150 }); h.drop('R', t + 1.85);
      const cp = SW('cap', k.T0 + 1.7), cc = ctr('cap').sub(posOf(finalW('cap')));
      h.to('R', t + 1.9, t + 2.6, h.pinch('R', posOf(cp).add(cc).add(V(0, 22, 0)), V(1, 0, 0), V(0, -1, 0), 'pinchCan'));
      k.pose('R', t + 1.9, 'pinchCan'); h.grab('R', t + 2.65, 'cap'); k.move('cap', t + 2.7, t + 3.9, back('cap'), { arc: 90 }); h.drop('R', t + 3.95);
      t += 4.1;
      // ... the tubed needles into the holes along the edge of the cap ...
      for (let i = 0; i < 5; i++) {
        const nid = 'needle' + i, nw = SW(nid, k.T0 + 1.7);
        h.to('L', t, t + 0.5, h.pinch('L', ctr(nid).applyMatrix4(nw.clone().multiply(finalW(nid).invert())), V(0, 0, 1), V(0, -1, 0), 'pinch'));
        h.grab('L', t + 0.52, nid); k.move(nid, t + 0.55, t + 1.4, back(nid), { arc: 120 }); h.drop('L', t + 1.42);
        t += 1.55;
      }
      h.out('L', t, t + 0.6);
      // ... and the Luer Lock caps on the free ends last; the centre hole stays open
      const XV = VIAL_BENCH.clone().multiply(finalW('vial').invert());
      for (let i = 0; i < 5; i++) {
        h.to('R', t, t + 0.45, h.pinch('R', ctr('ncap' + i).applyMatrix4(XV), V(1, 0, 0), V(0, -1, 0), 'pinchTube'));
        if (i === 0) k.pose('R', t, 'pinchTube', 0.2);
        k.move('ncap' + i, t + 0.5, t + 0.501, back('ncap' + i));
        t += 0.65;
      }
      h.out('R', t, t + 0.6);
    },
    labels: [{ id: 'ntube2', text: '6cm tube, luer each end', from: 2.6, to: 5.4 }, { id: 'cap', text: 'cast silicone stopper', from: 8.2, to: 9.5 }, { id: 'ncap2', text: 'Luer Lock caps last', from: 17.5 }],
  });
  add({
    id: 'foil', ch: 'vial', title: 'Wrap in aluminum foil and apply autoclave tape', tag: 'FT 14', cam: 'bench', person: 'frontL',
    src: [{ ref: FT(14), text: T(14) }],
    notIn: ['How the foil is wrapped and where the tape goes (no photo for Function Testing step 14).'],
    act(k) {
      const h = hands(k, 'frontL'); h.in('R', 0.2); h.in('L', 0.2);
      const fr = SW('foilRoll', k.T0);
      h.to('R', 0.3, 1.1, h.grip('R', posOf(fr).add(V(60, 22, 0)), V(1, 0, 0), V(0, -1, 0))); k.pose('R', 0.3, 'grip');
      h.to('L', 0.3, 1.1, h.grip('L', posOf(VIAL_BENCH).add(V(vc.x - 30, 90, vc.z)), V(0, 1, 0), V(1, 0, 0))); k.pose('L', 0.3, 'grip');
      k.move('foil', 1.6, 1.601, back('foil'));
      h.to('R', 1.7, 2.6, h.pinch('R', posOf(VIAL_BENCH).add(V(vc.x + 30, 150, vc.z + 10)), V(0, 0, 1), V(-1, 0, 0)));
      const tp = SW('tapeRoll', k.T0); h.to('R', 2.8, 3.6, h.grip('R', posOf(tp).add(V(0, 15, 0)), V(0, 0, 1), V(0, -1, 0)));
      // the tape goes on the front of the foil
      h.to('R', 3.8, 4.6, h.pinch('R', posOf(VIAL_BENCH).add(V(vc.x + 4, 118, vc.z + 40)), V(0, 0, 1), V(-1, 0, 0)));
      k.set('foilTape', 4.6, 4.6, true);
      h.out('R', 5.0, 5.6); h.out('L', 5.0, 5.6);
    },
    labels: [{ id: 'foil', text: 'aluminum foil', from: 1.7, to: 4.4 }, { id: 'foil', text: 'autoclave tape on the foil', from: 4.7 }],
  });
  add({
    id: 'autoclave', ch: 'vial', title: 'Autoclave at 121 °C for at least 20 minutes', tag: 'FT 14', cam: 'autoclave', person: 'ac',
    src: [{ ref: FT(14), text: T(14) }],
    safety: 'Run the autoclave as its own instructions and your institution’s rules require. The documentation gives only the temperature and time.',
    notIn: ['The autoclave itself (any make; shown as a generic benchtop unit), its cycle settings and display. The display shows 121 °C with no countdown and stays on through the next step, because Function Testing step 15 bleaches the needle “While the vial assembly autoclaves” for at least 20 minutes and then leaves it in the distilled water “until the glass vial assembly is autoclaved”.', 'Carrying the assembly to the autoclave and back.'],
    act(k) {
      const h = hands(k, 'ac'); h.in('R', 0.2, 'ac'); k.who(0.2, 'R', 'ac');
      k.set('acDoor', 0.4, 1.4, 1);
      const out = vialAt(1000, 0, 420);
      k.move('vial', 0.3, 1.6, world(out), { arc: 260 });
      h.to('R', 1.6, 2.2, h.grip('R', posOf(out).add(V(vc.x, 110, vc.z + 32)), V(0, 1, 0), V(0, 0, -1))); k.pose('R', 1.6, 'grip'); h.grab('R', 2.25, 'vial');
      k.move('vial', 2.3, 3.6, world(VIAL_AC), { via: [world(vialAt(1000, 40, 300))] }); h.drop('R', 3.65); h.out('R', 3.7, 4.4, 'ac');
      k.set('acDoor', 4.4, 5.4, 0); k.set('acDisplay', 5.6, 5.6, '121°C');
      k.mark(11.5);
    },
    labels: [{ id: 'autoclave', text: '121 °C, at least 20 minutes', from: 5.5 }],
  });
  add({
    id: 'bleach', ch: 'vial', title: 'Bleach the thermometer needle, then rinse it', tag: 'FT 15', cam: 'hood', cams: [[2.2, 'hoodClose']], person: 'hood',
    src: [{ ref: FT(15), text: T(15) }],
    lead: 'This happens while the vial assembly is in the autoclave.',
    conflict: ['The Standalone OpenEVO User Manual (written for the stand-alone firmware, Quick Setup steps 13–14) makes “2000ppm of active chlorine” from one ef-Chlor NaDCC tablet in 50mL of distilled water, or “a 10% bleach solution” from household bleach, puts the needle in a 15mL centrifuge tube of it, lets it “surface-sterilize for 20 minutes”, then moves it to “a sterile 50mL tube containing sterile distilled water”. It gives no immersion depth, and it also runs the bleach through the pump tubing (see the last step of this guide). This guide follows the Assembly Manual.'],
    notIn: ['Preparing the 10% bleach dilution in the 15mL conical tube (to the 15mL mark) is not animated, and the tube appears ready. How the 10% dilution is measured is not described.',
      'Where the sterile 15mL tube of sterile distilled water comes from and how it is filled (the manual says only “a sterile 15mL tube with sterile distilled water”).',
      'Unplugging the needle’s wires before bleaching (Function Testing step 18 says to connect them later).', 'Carrying the needle to the sterile work area, and how it stands in the tube.'],
    figs: [amFig('am79_1', 79, 'after step 15')],
    act(k) {
      const h = hands(k, 'hood');
      k.move('conBleach', 0.1, 0.101, world(SW('conBleach', k.T0))); k.move('conWater', 0.1, 0.101, world(SW('conWater', k.T0)));
      const nTop = M4(HOOD.x - 20, 160, 130), cb = posOf(SW('conBleach', k.T0)).add(ctr('conBleach').sub(posOf(finalW('conBleach')))), cw = posOf(SW('conWater', k.T0)).add(ctr('conWater').sub(posOf(finalW('conWater'))));
      // the needle upright in the hood (its collar at the top)
      const upright = p => turned('thermoNeedle', p, new THREE.Matrix4());
      k.move('thermoNeedle', 0.2, 1.8, world(upright(V(HOOD.x - 20, 130, 120))), { arc: 200 });
      h.in('R', 1.8); h.in('L', 1.8);
      const sp = SW('spray', k.T0);
      h.to('L', 1.9, 2.6, h.grip('L', posOf(upright(V(HOOD.x - 20, 130, 120))).add(V(0, 0, 0)).setY(185), V(0, 1, 0), V(0, 0, -1))); k.pose('L', 1.9, 'grip'); h.grab('L', 2.65, 'thermoNeedle');
      h.to('R', 1.9, 2.6, h.grip('R', posOf(sp).add(V(0, 90, 0)), V(0, 1, 0), V(1, 0, 0))); k.pose('R', 1.9, 'grip'); h.grab('R', 2.65, 'spray');
      k.move('spray', 2.7, 3.5, world(M4(HOOD.x + 70, 40, 130, -Math.PI / 2)), { arc: 40 }); k.move('spray', 4.3, 5.0, world(SW('spray', k.T0))); h.drop('R', 5.05);
      const wp = SW('wipe', k.T0); h.to('R', 5.1, 5.7, h.pinch('R', posOf(wp).add(V(0, 4, 0)), V(1, 0, 0))); h.grab('R', 5.75, 'wipe');
      k.move('wipe', 5.8, 6.4, world(M4(HOOD.x - 20, 120, 132, 0, Math.PI / 2, 0))); k.move('wipe', 6.4, 7.2, world(M4(HOOD.x - 20, 80, 132, 0, Math.PI / 2, 0))); k.move('wipe', 7.3, 7.9, world(SW('wipe', k.T0))); h.drop('R', 7.95); h.out('R', 8.0, 8.6);
      // into the bleach to the collar, 20 minutes, then into the sterile water
      const inB = upright(cb.clone().setY(cb.y + 40)), inW = upright(cw.clone().setY(cw.y + 40));
      k.move('thermoNeedle', 8.2, 9.4, world(T4(V(0, 110, 0)).multiply(inB)), { arc: 30 }); k.move('thermoNeedle', 9.5, 10.4, world(inB)); h.drop('L', 10.45); h.out('L', 10.5, 11.1);
      h.in('L', 13.0); h.to('L', 13.1, 13.8, h.grip('L', posOf(inB).setY(posOf(inB).y + 65), V(0, 1, 0), V(0, 0, -1))); h.grab('L', 13.85, 'thermoNeedle');
      k.move('thermoNeedle', 13.9, 15.2, world(T4(V(0, 110, 0)).multiply(inW)), { via: [world(T4(V(0, 110, 0)).multiply(inB))] }); k.move('thermoNeedle', 15.3, 16.1, world(inW)); h.drop('L', 16.15); h.out('L', 16.2, 16.8);
    },
    labels: [{ id: 'spray', text: '70% isopropanol', from: 2, to: 5 }, { id: 'conBleach', text: '10% bleach, to the collar, ≥ 20 min', from: 9, to: 13 }, { id: 'conWater', text: 'sterile distilled water', from: 13 }],
  });

  // ======================================================================= Media and inoculation
  add({
    id: 'media', ch: 'inoc', title: 'Fill with 50 mL of media and inoculate', tag: 'FT 16', cam: 'hood', cams: [[2.6, 'hoodClose']], person: 'hood',
    src: [{ ref: FT(16), text: T(16) }],
    note: 'Interface Manual p. 13: “The minimum volume retained depends on the height of the waste needle. To set it: fill the vial to the volume you want left after removal, then lower the needle to that level.” The Assembly Manual’s 50 mL fill (Function Testing step 16) does not say how this relates to the waste needle. The Standalone OpenEVO User Manual (stand-alone firmware, Quick Setup steps 10–11) pours “exactly 50mL” into the vial and then says to “Adjust the long 4” needle’s height such that it just barely touches the surface of the media volume”; the Assembly Manual’s vial (Function Testing step 13) has five 2” needles and no long needle.',
    notIn: ['Carrying the assembly from the autoclave to the sterile work area, and how the foil is opened.', 'Where the cap (with its needles and tubes) is put down while the vial is open.', 'How the 50 mL is measured, the pipette and tips, and which container holds the 500 μL.', 'The sterile work area’s type (shown as a generic cabinet).'],
    figs: [amFig('am79_2', 79, 'after step 16')],
    act(k) {
      const h = hands(k, 'hood');
      // the needle has sat in the sterile water until autoclaving finished (Function Testing step 15)
      k.set('acDisplay', 0, 0, '');
      k.set('acDoor', 0, 0.8, 1);
      k.move('vial', 0.2, 2.4, world(VIAL_HOOD), { via: [world(vialAt(1000, 40, 420)), world(vialAt(1400, 260, 300))] });
      k.set('acDoor', 2.4, 3.0, 0);
      k.move('foil', 2.8, 2.801, { ...init('foil'), vis: false });
      // cap off, media in, cap back on after inoculating
      const capUp = SW('cap', k.T0 + 2.5), capAside = moved('cap', V(HOOD.x + 95 - ctr('cap').x, 18 + 8 - box('cap').min.y, 40 - ctr('cap').z));
      h.in('R', 2.6);
      h.to('R', 2.8, 3.5, h.pinch('R', posOf(capUp).add(ctr('cap').sub(posOf(finalW('cap')))).add(V(0, 22, 0)), V(1, 0, 0), V(0, -1, 0), 'pinchCan')); k.pose('R', 2.8, 'pinchCan'); h.grab('R', 3.55, 'cap');
      k.move('cap', 3.6, 4.6, world(capAside), { arc: 80 }); h.drop('R', 4.65);
      const mb = SW('mediaBottle', k.T0);
      h.to('R', 4.7, 5.4, h.grip('R', posOf(mb).add(V(0, 90, 0)), V(0, 1, 0), V(1, 0, 0))); k.pose('R', 4.7, 'grip'); h.grab('R', 5.45, 'mediaBottle'); k.set('mediaOpen', 5.45, 5.45, true); k.set('mediaOpen', 9.5, 9.5, false);
      k.move('mediaBottle', 5.5, 6.6, world(M4(HOOD.x + 154 * Math.sin(1.9), 150 - 154 * Math.cos(1.9), 40, 0, 0, 1.9)), { arc: 60 }); k.set('vialFill', 6.6, 8.4, 0.55); k.set('vialLiquid', 6.6, 6.6, 'media');
      k.move('mediaBottle', 8.5, 9.5, world(mb)); h.drop('R', 9.55);
      // colony into 500 μL, vortex, 50 μL into the vial
      const pl = SW('plate', k.T0), mi = SW('micro', k.T0), vo = SW('vortex', k.T0), pi = SW('pipette', k.T0);
      h.to('R', 9.6, 10.3, h.grip('R', posOf(pi).add(V(0, 110, 0)), V(0, 1, 0), V(1, 0, 0))); h.grab('R', 10.35, 'pipette');
      k.move('pipette', 10.4, 11.2, world(T4(posOf(pl).add(V(0, 50, 0)))), { arc: 40 }); k.move('pipette', 11.3, 12.2, world(T4(posOf(mi).add(V(0, 60, 0)))), { arc: 40 });
      h.in('L', 11.6); h.to('L', 12.2, 12.9, h.grip('L', posOf(mi).add(V(0, 20, 0)), V(0, 1, 0), V(1, 0, 0))); k.pose('L', 12.2, 'grip'); h.grab('L', 12.95, 'micro');
      k.move('micro', 13.0, 13.8, world(T4(posOf(vo).add(V(0, 83, 0)))), { arc: 30 }); k.move('micro', 13.9, 14.6, world(T4(posOf(vo).add(V(0, 86, 0))))); k.move('micro', 14.7, 15.4, world(mi), { arc: 30 }); h.drop('L', 15.45); h.out('L', 15.5, 16.1);
      k.move('pipette', 15.6, 16.4, world(T4(posOf(mi).add(V(0, 60, 0))))); k.move('pipette', 16.6, 17.6, world(T4(V(HOOD.x, 136, 40))), { arc: 40 });
      k.set('turbid', 17.6, 18.2, 0.15);
      k.move('pipette', 18.4, 19.2, world(pi), { arc: 40 }); h.drop('R', 19.25);
      h.to('R', 19.3, 19.9, h.pinch('R', posOf(SW('cap', k.T0 + 5)).add(ctr('cap').sub(posOf(finalW('cap')))).add(V(0, 22, 0)), V(1, 0, 0), V(0, -1, 0), 'pinchCan')); k.pose('R', 19.3, 'pinchCan');
      h.grab('R', 19.95, 'cap'); k.move('cap', 20.0, 21.0, back('cap'), { arc: 80 }); h.drop('R', 21.05); h.out('R', 21.1, 21.7);
    },
    labels: [{ id: 'mediaBottle', text: 'microbial media: exactly 50 mL', from: 5, to: 9.5 }, { id: 'plate', text: 'single colony', from: 10, to: 11.5 }, { id: 'micro', text: '500 μL liquid media', from: 12, to: 15.5 }, { id: 'vortex', text: 'vortex briefly', from: 13.5, to: 15 }, { id: 'pipette', text: '50 μL into the vial', from: 16.5, to: 18.5 }],
  });
  add({
    id: 'filter', ch: 'inoc', title: 'Fit the 0.22 μm filter and insert the thermometer needle', tag: 'FT 17', cam: 'hoodClose', person: 'hood',
    src: [{ ref: FT(17), text: T(17) }],
    notIn: ['Which luer cap is replaced by the filter. (The Standalone OpenEVO User Manual puts its filter next to the long 4” waste needle, “but this seems arbitrary”, Quick Setup step 12; the Assembly Manual’s vial has no long waste needle: its five capped needles are all 2”, Function Testing step 13.)', 'Taking the needle out of the sterile water and drying it (not described).'],
    figs: [amFig('am80_1', 80, 'after step 17')],
    act(k) {
      const h = hands(k, 'hood'); h.in('R', 0.2); h.in('L', 0.2);
      const c0 = posOf(SW('ncap0', k.T0)).add(ctr('ncap0').sub(posOf(finalW('ncap0'))));
      h.to('R', 0.3, 1.1, h.pinch('R', c0, V(1, 0, 0), V(0, -1, 0), 'pinchTube')); k.pose('R', 0.3, 'pinchTube');
      k.move('ncap0', 1.3, 1.301, { ...init('ncap0'), vis: false }); k.move('filter', 1.8, 1.801, back('filter'));
      h.out('R', 2.0, 2.6);
      const tn = SW('thermoNeedle', k.T0);
      h.to('L', 0.6, 1.4, h.grip('L', posOf(tn).add(ctr('thermoNeedle').sub(posOf(finalW('thermoNeedle')))).add(V(0, 50, 0)), V(0, 1, 0), V(0, 0, -1))); k.pose('L', 0.6, 'grip'); h.grab('L', 1.45, 'thermoNeedle');
      const inVial = { frame: 'vial', M: finalW('vial').invert().multiply(finalW('thermoNeedle')), vis: true };
      const above = { frame: 'vial', M: T4(V(0, 120, 0)).multiply(finalW('vial').invert().multiply(finalW('thermoNeedle'))), vis: true };
      k.move('thermoNeedle', 2.6, 3.8, above, { arc: 40 }); k.move('thermoNeedle', 3.9, 5.2, inVial); h.drop('L', 5.25); h.out('L', 5.3, 5.9);
    },
    labels: [{ id: 'filter', text: '0.22 μm syringe filter (air vent)', from: 1.9 }, { id: 'thermoNeedle', text: 'thermometer needle, centre hole', from: 3 }],
  });

  // ======================================================================= Start the run
  add({
    id: 'place', ch: 'run', title: 'Switch off, vial into the reactor well, needle wires on, switch on', tag: 'FT 18', cam: 'back', cams: [[2.4, 'well'], [8.0, 'back'], [9.7, 'lcd']], person: 'front',
    src: [{ ref: FT(18), text: T(18) }],
    conflict: [
      'Assembly Manual Function Testing step 18 says to turn the EasyEVO off, remove, format and reinsert the microSD card, put the vial in, connect the needle thermometer wires and turn it on again, then select INCUBATE. This guide follows the off, vial, wires, on order. Selecting INCUBATE belongs to the stand-alone firmware’s LCD menu: the V1 firmware has no INCUBATE state, and in V1.1 the run is started from the interface (next step). No V1.1 document says whether the card must be formatted again at this point. The Interface Manual p. 19 says only: “Starting a new experiment adds data to the SD card with a new header to mark the beginning of a new experiment. Old data is not erased.”',
      '<b>Start Fresh Experiment is not a batch (INCUBATE) run.</b> It runs the Cycle Program, and each time the OD reaches the OD threshold the V1 firmware performs a dilution (firmware line 2079 → performMediaChange(), which empties the vial with pump 4 and then adds media). No V1.1 document describes how to do the Function Testing steps 13–21 batch reference run, or what happens if a dilution is triggered while the media and waste are not connected.',
    ],
    note: 'Which switch: Function Testing steps 11 and 18 say only “shut off the robot” / “Turn off the EasyEVO” and name no switch. The Standalone OpenEVO User Manual (written for the stand-alone firmware) does: “At the back of the robot, where the power line goes into the motherboard, there is a rocker switch. Flick the switch to the on position.” (Quick Setup step 18, p. 14). The Assembly Manual wires this rocker switch between the Barrel Jack and the 12V input (steps 36–39), with an “O” (OFF) position (step 36).',
    notIn: ['What the LCD shows when the machine is switched off and on: shown going dark, then the V1 firmware’s start-up strings. With the USB cable attached the Arduino may stay powered (see the power step).', 'Formatting the card again: not shown (see above).',
      'Carrying the assembly from the sterile work area.', 'Whether the robot’s head has to be lifted to put the vial in (Function Testing step 10 says it can be lifted).', '<b>Connecting the media bottles and the waste to the pumps and the vial’s needles.</b> No V1.1 document shows this routing, so it is not shown here. The only official routing, in the Standalone OpenEVO User Manual, is written for the stand-alone firmware and does not fit V1.1 (see the last step of this guide).'],
    act(k) {
      const h = hands(k, 'front'), rocker = V(32.5, 24, -246), FWD = V(0, 0, 1);
      const pressRocker = a => { h.in('R', a, 'back'); k.pose('R', a + 0.1, 'press', 0.2); h.to('R', a + 0.1, a + 0.8, H.pressM('R', rocker.clone().add(V(0, 0, -40)), FWD, V(-1, 0, 0))); h.tap('R', a + 0.8, rocker, FWD); h.out('R', a + 1.6, a + 2.2, 'back'); return a + 1.25; };
      // switch off
      k.lcd(pressRocker(0.2), null);
      // the vial into the well
      k.move('vial', 0.2, 3.4, world(T4(V(0, 170, 0)).multiply(finalW('vial'))), { via: [world(vialAt(1400, 300, 300)), world(vialAt(400, 300, 300))] });
      h.in('R', 3.0); h.to('R', 3.1, 3.4, h.grip('R', posOf(finalW('vial')).add(V(vc.x - posOf(finalW('vial')).x, 255, vc.z - posOf(finalW('vial')).z + 30)), V(0, 1, 0), V(0, 0, -1))); k.pose('R', 3.1, 'grip');
      h.grab('R', 3.45, 'vial'); k.move('vial', 3.5, 4.8, back('vial')); h.drop('R', 4.85); h.out('R', 4.9, 5.5);
      // the needle's plug onto its header
      h.in('L', 5.4, 'back'); k.who(5.4, 'L', 'back');
      const hdr = ctr('needleHdr');
      h.to('L', 5.5, 6.4, h.pinch('L', V(-30, 110, -120), V(1, 0, 0), V(0, -1, 0), 'pinchTube')); k.pose('L', 5.5, 'pinchTube');
      h.to('L', 6.5, 7.4, h.pinch('L', hdr.clone().add(V(0, 14, 0)), V(1, 0, 0), V(0, -1, 0), 'pinchTube'));
      k.set('probe', 7.4, 7.4, 'needle'); h.out('L', 7.7, 8.3, 'back');
      // switch on: the V1 firmware's start-up screens
      const on = pressRocker(8.0);
      k.lcd(on + 0.05, LCD_INIT); k.lcd(on + 1.05, LCD_READY); k.lcd(on + 2.05, LCD_WELCOME); k.mark(on + 3.5);
    },
    labels: [{ p: [32, 40, -246], text: 'rocker switch: off', from: 0.9, to: 2.3 }, { id: 'needleHdr', text: 'needle thermometer wires', from: 5.8, to: 8 }, { p: [32, 40, -246], text: 'rocker switch: on', from: 8.7, to: 9.9 }],
  });
  add({
    id: 'go', ch: 'run', title: 'Connect and Start Fresh Experiment', tag: 'Interface p.16', cam: 'laptop', cams: [[6.5, 'hero']], person: 'frontR',
    src: [{ ref: IM(16), text: '⚠️ OpenEvo: Starting an Experiment\n\nMake sure OpenEvo is connected (click Connect if not already). Once connected, a dialog will appear with two options:\n\n•  Start Fresh Experiment — resets to cycle 1, step 1 and begins a new run. Use this for a new experiment.\n•  Resume from Cycle X, Step Y — continues from where the previous experiment left off. This option only appears if previous data is detected on the SD card.\n\nAfter selecting an option, OpenEvo will send your saved configuration and program to the Arduino and begin running. The Connect button will change to Pause.\n\nData is logged in two places simultaneously:\n\n•  On the SD card in OpenEvo\n•  As a local backup CSV file (OEVO_log_*.csv) in the same folder as the interface on your computer\n\nTo pause the experiment at any time, click Pause. Click again to resume.' },
      { ref: CHECK, text: 'Start Fresh → runs; button becomes Pause' }],
    conflict: ['The p. 16 screenshot shows the dialog for a previous experiment (“Previous Experiment Found … RESUME FROM CYCLE 4, STEP 1”). On a first run the interface source shows “No Previous Experiment Found” with only “Start Fresh Experiment”.'],
    safety: '<b>The OD threshold.</b> Page 10 said to set it well above your target during calibration and adjust it later. Once the run starts, each time the OD reaches the threshold the V1 firmware empties the vial with pump 4 and then adds media (firmware line 2079 → performMediaChange()). Lowering the threshold to your real target therefore starts dilutions on this vial. No V1.1 document shows how the media and waste lines are connected, or what happens if a dilution runs without them. The Standalone OpenEVO User Manual’s line map puts the waste on the second pump, which V1.1 uses for positive selection media (see the last step of this guide).',
    notIn: ['The LCD values: shown with the example values printed in the Interface Manual’s LCD mirror (p. 17: Cycle 4, Step 2/3, OD 0.27). These are not what a fresh run shows. Start Fresh Experiment “resets to cycle 1, step 1” (p. 16), and the interface sends RESET_CYCLE_STEP and JUMP_TO,1,1 (interface V1.1 lines 3503, 3541). On a fresh start the firmware’s first LCD line reads “Cycle:1 Step:1/” followed by the number of program steps (firmware lines 2259–2264). OD, IR, media, LED and temperature depend on your program and culture.'],
    figs: [ifFig('if16_startup', 16), ifFig('if19_running', 19)],
    act(k) {
      const h = hands(k, 'frontR'); h.in('R', 0.2); let t = click(k, h, 0.5, 'if09_connect'); t = click(k, h, t + 1.4, 'if16_startup', 10); t = click(k, h, t + 2.2, 'if19_running', 4);
      k.lcd(t, LCD_RUN_EX); k.set('stir', t, t, 1); h.out('R', t + 0.5, t + 1.1); k.mark(t + 5);
    },
    labels: [{ id: 'vial', text: 'running', from: 6.6 }],
  });
  add({
    id: 'monitor', ch: 'run', title: 'Monitoring, pausing and stopping', tag: 'Interface p.17–19', cam: 'laptop', cams: [[4, 'lcd']], person: 'frontR',
    src: [{ ref: IM(17), text: 'The Arduino Mirror shows you exactly what is being displays on the OEVO LCD screen' },
      { ref: IM(19), text: '●  Pausing and Resuming\nClick Pause at any time to pause the experiment. The Arduino will stop triggering dilutions and hold the current state. Click Resume to continue from where it left off. The cycle and step count are preserved.\n\n●  Stopping and Restarting\nTo fully stop an experiment, close the interface (close the terminal/console window, not just the browser tab). The Arduino will continue running independently — it does not need the computer to keep the turbidostat going. Data continues to be logged to the SD card.' }],
    conflict: ['Interface Manual p. 19 says “To fully stop an experiment, close the interface”, but the same page says “The Arduino will continue running independently”, so closing the interface does not stop the turbidostat. In the V1 firmware a run ends on the serial STOP command (lines 863–889: heater, stirring and pumps off) or when the Arduino restarts: the firmware starts with isRunning = false (line 173) in its idle state, which switches the heater, stirring and pumps off (lines 1729–1734), and nothing restarts the run by itself. (The interface expects Connect to restart the Arduino, line 1305.) The V1.1 interface sends STOP only inside Start Fresh Experiment (line 3501), which then sends START_TURBIDOSTAT and starts a new run, and inside a Shutdown dialog (shutdown_system, lines 4756–4963) that no button opens. The only button there is “🚪 Close Tab”, which leaves the system running (line 4969). The test checklist nevertheless lists “Full Shutdown → SD_SYNC, STOP, tunnel stops, server exits” (line 284). The faceplate buttons only pause and resume. <b>No document gives a working way to end a run from the interface or from the machine itself.</b>'],
    figs: [ifFig('if19_paused', 19)],
    act(k) { const h = hands(k, 'frontR'); h.in('R', 0.2); const t = click(k, h, 0.5, 'if19_paused'); h.out('R', t + 1, t + 1.6); k.lcd(t, ['PAUSED', 'Cycle:4 Step:2/3', 'Press any button', 'to resume']); k.set('stir', t, t, 0); k.mark(t + 6); },
  });

  // ======================================================================= Stand-alone firmware only
  add({
    id: 'sa_prime', ch: 'old', title: 'PRIME PUMPS and pump calibration in code (steps 2–3, 5–7)', tag: 'FT 2–7', cam: 'hero', person: 'front',
    lead: 'These steps use the stand-alone firmware’s LCD menu. They are quoted for completeness and are not part of the V1.1 setup shown above. The 3D view is not animated in this chapter.',
    src: [2, 3, 5, 6, 7].map(n => ({ ref: FT(n), text: T(n) })),
    conflict: ['The V1 firmware has no PRIME PUMPS state and no menu; UP, SELECT and DOWN all start a run (or pause/resume one).', 'The photo after Function Testing step 2 (top of p. 70) shows “Current Pump:NEU”; the stand-alone firmware in the repository prints a pump number, and steps through pumps 1 → 2 → 3 → 4 (Neutral, Positive, Negative, waste), not NEU, WST, POS, NEG.', 'The variables in the Function Testing step 6–7 screenshots (…RotationStepsForward/Reverse) exist in neither firmware in the repository.'],
    figs: [amFig('am70_1', 70, 'after step 2'), amFig('am71_1', 71, 'after step 3'), amFig('am72_2', 72, 'after step 5'), amFig('am72_3', 72, 'after step 5'), amFig('am73_1', 73, 'after step 6'), amFig('am74_1', 74, 'after step 7'), amFig('am74_2', 74, 'after step 7')],
    act(k) { k.lcd(0, null); k.mark(4); },
  });
  add({
    id: 'sa_heater', ch: 'old', title: 'HEATER TEST and stirring check (steps 8–10)', tag: 'FT 8–10', cam: 'hero', person: 'front',
    lead: 'Stand-alone firmware only. The V1 firmware has no heater test: the heater runs only during a run, is switched off while paused, and is cut if the media temperature reads below −10 °C or above 100 °C (sensor fault), or reaches 40 °C, or the heater plate reaches 60 °C (firmware lines 120, 2503, 2550).',
    src: [8, 9, 10].map(n => ({ ref: FT(n), text: T(n) })),
    conflict: ['No V1.1 document gives a replacement check for the thermometer and heater wiring. The interface’s status bar shows Media, Ambient and Heater temperatures and the Heater PWM during a run (Interface Manual p. 17).'],
    figs: [amFig('am74_3', 74, 'after step 8'), amFig('am75_1', 75, 'after step 9'), amFig('am76_1', 76, 'after step 10')],
    act(k) { k.mark(4); },
  });
  add({
    id: 'sa_optics', ch: 'old', title: 'Optics zero and the INCUBATE reference run (steps 11–12, 19–21)', tag: 'FT 11–21', cam: 'hero', person: 'front',
    lead: 'Stand-alone firmware only. In V1.1, OD comes from the calibration entered in Configure OpenEvo (OD = a/IR + b), not from the 37889 zero point.',
    src: [11, 12, 19, 20, 21].map(n => ({ ref: FT(n), text: T(n) })),
    conflict: ['V1 firmware logs to the SD card every 10 seconds, not every second, and its upTime column is in milliseconds, so the Function Testing step 20 gridlines of 3600 would be 3,600,000 for V1 data.', 'Function Testing steps 20 and 21 say “like the image below” and “looks like”, but the PDF has no figure after either step.'],
    figs: [amFig('am76_2', 76, 'after step 11'), amFig('am77_1', 77, 'after step 12'), amFig('am77_2', 77, 'after step 12'), amFig('am81_1', 81, 'after step 19')],
    act(k) { k.mark(4); },
  });
  add({
    id: 'sa_lines', ch: 'old', title: 'Standalone User Manual: bottles, bleaching the pump lines, priming, line map', tag: 'SA steps 7–29', cam: 'hero', person: 'front',
    lead: 'The official <i>Standalone OpenEVO User Manual</i> (GitHub folder “Standalone OpenEvo V1”, and Zenodo) says: “This user manual is for the Standalone (no-PC) version.” (p. 1). It is the only document that bleaches the pump tubing and connects the media, waste and wash bottles. Its button steps (PRIME PUMPS, UP, DOWN, SELECT) do not exist in the V1 firmware, and its line map does not fit V1.1 (see the boxes below). It is quoted here for completeness. The 3D view is not animated.',
    src: [
      { ref: SAM(7, 9), text: 'Autoclave the aluminum pouches and any media you wish to use. A typical turbidostat run uses the following:\n\n●  1000mL of bacterial media in a 1L Pyrex bottle (MEDIA BOTTLE)\n●  Empty 1L Pyrex bottle (WASTE BOTTLE)\n●  250mL of distilled water in a 250mL Pyrex bottle (WASH BOTTLE)\n●  3x silicone bottle caps with 19cm media uptake tubing (you will need shorter tubing for a smaller WASH BOTTLE; measure enough tubing to touch the bottom of the bottle and cut it such that it floats just above the bottom)\n●  4x 30cm female-female silicone tubing\n●  1x Reactor Vessel Assembly\n●  7x Autoclaved luer end caps' },
      { ref: SAM(8, 9), text: 'Under aseptic conditions (dead air box or laminar flow hood), open the foil packet containing the media bottle caps and connect one to the 1L sterile pyrex bottle containing your media of interest (MEDIA BOTTLE), another silicone cap to an empty 1L sterile pyrex bottle (WASTE BOTTLE), and another silicone cap to a 250mL sterile pyrex bottle filled with sterile distilled water (WASH BOTTLE). Be careful not to touch the sterile surfaces of the media bottle cap and its uptake tubing. You can touch the part of the silicone cap that faces the outside world…just be careful.' },
      { ref: SAM(9, 10), text: 'Connect a 0.45 μm syringe filter to one of the outward-facing silicone cap connectors and a sterile luer end cap onto the other. Be sure to connect the air filter to the short connector and not the one attached to the media uptake tubing. I’ve made this mistake many times, so do be careful. Do this for all of the silicone bottle caps used (MEDIA, WASTE, and WASH bottles).' },
      { ref: SAM(13, 12) + ' (excerpt)', text: 'To a 50mL tube, add one tablet of ef-Chlor NaDCC bleach (167mg version) and fill to the 45mL mark with distilled water. Allow the tablet to fully dissolve, vortex if necessary, and then top off to the 50mL mark with distilled water. This tube now contains 2000ppm of active chlorine, which we will use to surface sterilize the peristaltic pumps and thermometer needle.' },
      { ref: SAM(16, '13–14') + ' (excerpt)', text: 'Now, calibrate the pumps to ensure they dispense the correct amount of liquid. Unpack the autoclaved 30cm female-female tubing pouch and connect each port of the first two peristaltic pumps to the tubes (do this for each pump, with the pump-side tubing connected as shown in image 17 below).' },
      { ref: SAM(17, 14), text: 'Using the remaining bleach, we’ll use the PRIME PUMPS function to run bleach through the peristaltic pump tubing to surface-sterilize the lines. Connect each port of the first two peristaltic pumps to those tubes and route the other end into the 50mL tube containing our bleach solution, as shown below.' },
      { ref: SAM(19, 15), text: 'Press the SELECT button to switch focus to the next pump (WST; second pump, left to right), then repeat attaching and priming the tubing with bleach until no air remains in all four tubing lines. Once all the lines are full of bleach, press and hold the blue SELECT button to exit out of the PRIME PUMPS state and return to the MAIN MENU.' },
      { ref: SAM(20, 16) + ' (excerpt)', text: 'Allow the bleach to surface sterilize the pumps for 20 minutes.' },
      { ref: SAM(23, '18–19'), text: 'Let’s return to the PRIME PUMPS function by pressing the DOWN button on the main menu and then pressing the blue SELECT button on the PRIME PUMPS function so we can purge the bleach out of the lines. Pull the first peristaltic pump’s left-port tubing out of the bleach and connect it to the small 250mL bottle of sterile water, as shown below.' },
      { ref: SAM(24, 19), text: 'Pull the first pump’s right port tubing out of the bleach and connect it to the WASTE BOTTLE as shown in the image above. Select the NEU (first pump) on the PRIME PUMPS function and press the DOWN button to begin pushing out the bleach from the line, and replace it with sterile distilled water. Continue to press the DOWN button in 1mL increments until the entire line is free of bleach. An air pocket will travel through the tubing from the WASH BOTTLE through the pump and into the WASTE BOTTLE. I typically dispense until I see the air pocket travel into the WASTE BOTTLE, and I see liquid come out of the bottom of the WASTE BOTTLE’s input line. Just to be safe, I pump out another 10mL of water by pressing the DOWN button ten times.' },
      { ref: SAM(25, 20), text: 'Disconnect the tubing leading to the WASH BOTTLE and connect that to the MEDIA BOTTLE. Do so quickly so as not to expose the tubing to the open air for too long. Press DOWN to pump the media into the line, purging the distilled water into the waste bottle, as you did with the bleach. This primes the line with fresh sterile media. Just to be safe, pump an extra 10mL through the lines to remove any trace of bleach and/or distilled water. This may be unnecessary, but I’d rather err on the side of caution.' },
      { ref: SAM(26, 20) + ' (excerpt)', text: 'Inoculate the reactor vial media with your microbe of interest under sterile conditions, replace the silicone reactor cap, and connect the thermometer needle pigtail to the thermometer needle as shown below.' },
      { ref: SAM(27, 21), text: 'Disconnect the tubing attached to the WASTE BOTTLE and connect it to the short MEDIA NEEDLE across from the long WASTE NEEDLE. Do so quickly to not expose the tubing and needle openings for too long. The MEDIA BOTTLE is now connected to the reactor via the NEUTRAL PUMP (first pump on the left). Double check that the first pump’s LEFT PORT goes to the MEDIA BOTTLE and the RIGHT PORT goes to the reactor assembly’s MEDIA NEEDLE, which is across from the long WASTE NEEDLE.' },
      { ref: SAM(28, '21–22'), text: 'Remove the second pump’s LEFT PORT tubing from the bleach and connect it to the WASH BOTTLE. Remove the second pump’s RIGHT PORT tubing from the bleach solution and connect it to the WASTE BOTTLE. Select the WST PUMP (second pump) in the PRIME PUMPS function and press the DOWN button to push the bleach out of the tubing and into the WASTE BOTTLE. Repeat the dispensing until the bleach is fully out of the line as you did before.' },
      { ref: SAM(29, 22), text: 'Disconnect the WASTE BOTTLE tubing and connect that line to the long WASTE NEEDLE of the reactor assembly. Disconnect the WASH BOTTLE tubing and connect that line to the WASTE BOTTLE. Press UP while the WST (second pump) is selected to pull up any excess media from the reactor vial and purge the line of any liquid. BE SURE TO PRESS UP, NOT DOWN. Keep pressing UP repeatedly until the waste line is free of liquid. The OpenEVO is now primed and ready for TURBIDOSTAT mode. As one final pre-flight check, here is what lines need to be connected to which bottle and/or port:\n\nMEDIA BOTTLE -> First Pump, Left Port\n\nMEDIA NEEDLE -> First Pump, Right Port\n\nWASTE BOTTLE -> Second Pump, Left Port\n\nWASTE NEEDLE -> Second Pump, Right Port' },
    ],
    conflict: [
      '<b>Which pump takes the waste.</b> This manual puts the waste on the second pump from the left (“the next pump (WST; second pump, left to right)”, step 19; “WASTE NEEDLE -&gt; Second Pump, Right Port”, step 29), as does the Assembly Manual’s Function Testing step 3 (see the tubing step). It bleaches and connects only “the first two peristaltic pumps” (step 17). Both firmwares in the repository empty the vial with pump 4 instead: the stand-alone firmware this manual installs (easyEVOTypeD.ino line 207, “int wastePumpNumber = 4;”, used at line 836 with the comment “//typically pump 4 is dedicated waste line”) and the V1 firmware of the V1.1 release (performMediaChange(), line 2765, pumpFour). The V1.1 Interface Manual (p. 20) lists “Pump 2 — Positive — positive selection media inlet” and “Pump 4 — Empty — waste removal”.',
      '<b>Which way the pumps turn.</b> This manual says UP “moves liquid from the right input line of the respective pump to the left” and DOWN “will push liquid from the left pump port to the right” (step 18; a later sentence of step 18 describes the opposite direction), and it empties the vial with UP (“BE SURE TO PRESS UP, NOT DOWN”, step 29). In the stand-alone firmware DOWN turns the pump BACKWARD and UP turns it FORWARD (primePumps(), easyEVOTypeD.ino lines 1516–1528: UP calls removeMedia, DOWN calls dispenseMedia; dispenseMedia runs BACKWARD and removeMedia FORWARD, lines 1663–1722). The V1 firmware has no UP or DOWN pumping and turns every pump BACKWARD only: Manual Pump (lines 1116–1134), adding media (line 2878) and emptying with pump 4 (line 2765). So under V1.1 the waste pump turns the same way as the media pumps, which is this manual’s DOWN direction, not its waste direction. On a machine wired the same way, a waste line connected as in this map (vial needle on the right port) would be pumped toward the vial under V1.1, not emptied.',
      'Compared with the Assembly Manual, this manual uses NaDCC at 2000 ppm or 10% household bleach (the Assembly Manual uses only 10% household bleach, and only on the thermometer needle), rinses the needle in a 50mL tube (Assembly Manual: 15mL), puts a “0.45 μm syringe filter” on each bottle cap (step 9; the Assembly Manual’s vial filter is 0.22 μm, Function Testing step 17), and builds the vial with four 2” needles and one 4” waste needle (p. 6; the Assembly Manual uses five 2” needles, Function Testing step 13).',
      'The pump names NEU and WST: the stand-alone firmware in the repository prints “Current Pump:” followed by a number from 1 to 4 (line 1543 onward), not a name.',
    ],
    safety: '<b>Do not route a V1.1 machine by this map.</b> No V1.1 document gives the routing. Under V1.1, pump 4 empties the vial, pump 2 adds positive selection media, and the firmware runs all four pumps in the same direction (BACKWARD); which way each pump actually turns depends on how its motor is wired (Assembly Manual, Function Testing step 3). This guide’s advice, not the documents’: before connecting media or waste, run each pump with Manual Pump on water and watch which pump turns and which way the water moves.',
    notIn: ['The whole step is quoted, not animated, and the manual’s photos are not reproduced here.', 'How to carry these steps over to the V1.1 interface: no document says.'],
    act(k) { k.mark(4); },
  });
  return S;
}

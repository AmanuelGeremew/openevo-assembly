// Practice beats for the Setup page: what the learner does in each step, in the order the Watch timeline does it.
//
// Every beat's t is a step-local time (seconds from the step's start) taken from that step's act(k) in ../steps.js:
//   pick  = the grab (h.grab) time, or the moment the hand reaches the object when the code has no grab;
//   place = the drop (h.drop) time, or the end of the k.move that puts the object in place when the code has no drop;
//   press = the moment the fingertip reaches the switch (h.tap starts at a, the push runs a+0.3 to a+0.45);
//   hold  = the end of the hand's move onto the object;
//   laptop = just after the last trackpad click that belongs to the goal (click event time + 0.2 s);
//   confirm = off-screen work with no 3D motion, or an undocumented move the timeline makes with no hand on it (the vial
//             leaving the well, the needle reaching the sterile work area); t is where the timeline shows its result.
// The timeline holds at the previous beat's t, so where the next target would be out of view at the event time, t is moved
// later within the same motion (noted on the beat). Each beat says why if it departs from the event time.
// Grab, drop, tap and click times match the recorded events of the Watch timeline (practice_spec/setup_events.json).
// Each prompt and hint repeats only what the step's own text says (src, lead, conflict, note, notIn); basis names the item.
// Where the documents do not describe a motion, the prompt says what the animation shows and basis is the notIn item that
// admits it. Quoted words are copied from the step text.

export const GOALS = {
  pythonInstalledPath: { label: 'Python installed with “Add python.exe to PATH” checked' },
  ideInstalled: { label: 'Arduino IDE installed' },
  extractedAndInstalled: { label: 'Release zip extracted and Windows_Install_OpenEvo.bat completed' },
  firmwareUploaded: { label: '2026-06-04_OpenEvo_Firmware_V1.ino uploaded (“Done uploading”)' },
  interfaceOpen: { label: 'Interface open in the browser at http://localhost:8080' },
  connected: { label: 'Connected: the status reads 🟢 CONNECTED' },
  clocksSynced: { label: 'Clocks synced with Sync Clocks' },
  configLedThreshold: { label: '940 nm LED brightness 500 saved with Save & Export Configuration' },
  runActive: { label: 'Experiment running (not paused)' },
  odCalSaved: { label: 'OD calibration saved with at least 2 points that have an IR value' },
  manualPump1: { label: 'Manual Pump run on pump 1' },
  pumpSpeedSaved: { label: 'New pump speed saved and sent to the Arduino' },
  ledTested: { label: 'An LED turned on with Test' },
  otherSaved: { label: 'Configuration saved' },
  programSaved: { label: 'Cycle program saved' },
  startFresh: { label: 'Start Fresh Experiment chosen' },
  paused: { label: 'Experiment paused' },
};

const r2 = x => Math.round(x * 100) / 100;
const pick = (t, targets, prompt, hint, basis) => ({ kind: 'pick', t: r2(t), targets, prompt, hint, basis });
const place = (t, targets, prompt, hint, basis) => ({ kind: 'place', t: r2(t), targets, prompt, hint, basis });
const press = (t, targets, prompt, hint, basis) => ({ kind: 'press', t: r2(t), targets, prompt, hint, basis });
const hold = (t, targets, prompt, hint, basis) => ({ kind: 'hold', t: r2(t), targets, prompt, hint, basis });
const laptop = (t, goal, prompt, hint, basis) => ({ kind: 'laptop', goal, t: r2(t), prompt, hint, basis });
const confirm = (t, prompt, hint, basis) => ({ kind: 'confirm', t: r2(t), prompt, hint, button: 'Done', basis });

// part groups
const NEEDLE = ['thermoNeedle', 'needleHdr', 'needleNTC', 'needleRes'];        // the thermometer needle and its header
const N5 = [0, 1, 2, 3, 4];
const VIAL_ASM = ['vial', 'cap', ...N5.map(i => 'needle' + i), ...N5.map(i => 'ntube' + i), ...N5.map(i => 'ncap' + i)];
const PUMP_NAME = ['Neutral', 'Positive', 'Negative', 'Empty'];                // Interface Manual p. 20, as quoted in the step
const CAL_NEEDLE = ['calNeedle', 'calLuerM', 'calTubeOut'];
const BESIDE_ROBOT = ['rodL', 'modC', 'footC0', 'footC2'];    // the robot's base parts next to where the beaker is set down (no part is there)

// tubing: the 60mm segments onto the pump nozzles (steps.js: t = 3.6 + 1.45 n; grab t + 0.57, drop t + 1.4)
function tubingBeats() {
  const out = [
    pick(1.15, ['scissors'], 'Pick up the scissors', 'The Assembly Manual names no cutting tool; scissors are shown.', 'notIn:0'),
    place(2.95, ['coil'], 'Cut 60mm segments of silicone tubing',
      'Function Testing step 1: “cut 60mm segments of silicone tubing and add Barb-To-Male Luer Lock Adapters”. The cutting is not animated: the segments appear on the bench.', 'src:0'),
  ];
  let n = 0;
  for (let i = 0; i < 4; i++) for (const s of ['in', 'out']) {
    const t = 3.6 + 1.45 * n, pump = `Pump ${i + 1} (${PUMP_NAME[i]})`;
    out.push(pick(t + 0.57, [`pumpTube${i}${s}`], n === 0 ? 'Pick up a tube segment' : 'Pick up the next tube segment',
      'Each segment gets a Barb-To-Male Luer Lock Adapter (shown appearing as the segment is picked up). Push the tubing at least 2mm over the top of the barb.', 'src:0'));
    out.push(place(t + 1.4, [`pump${i}`], s === 'in' ? `Put its other end onto a nozzle of ${pump}` : `Put this one onto the other nozzle of ${pump}`,
      'Function Testing step 1: “Place the other end of each tube segment onto the nozzles of the DC pump motors.” The pump names follow the V1.1 software (Interface Manual p. 20); the documents give no order.', 'src:0'));
    n++;
  }
  return out;
}

// the reactor vial (steps.js: tubes appear at 1.9 + 0.7 i + 0.5; needles grab 9.5 + 1.55 i + 0.52, drop + 1.42; caps appear 17.25 + 0.65 i + 0.5)
function vialBeats() {
  // the vial goes back to the bench with no hand on it (0.2-1.6) and is shown emptied at 1.6: undocumented, so a confirm
  const out = [
    confirm(1.65, 'Take the calibration sample out of the reactor well and empty the vial',
      'No document describes stopping the stirrer, taking the sample out of the well, discarding the 40 ml of cells or taking the stir bar out of the vial. Dispose of live culture as your institution’s biosafety rules require. The vial is shown back on the bench, empty.', 'notIn:0'),
  ];
  for (const i of N5) out.push(place(1.9 + 0.7 * i + 0.55, ['needle' + i],
    i === 0 ? 'Put a luer on each end of a 6cm tube and connect it to a needle' : 'Do the same for the next needle',
    'Function Testing step 13: “Place a luer connector on each end of every piece of silicone tubing. Connect each piece of tubing to a needle.” Not animated: the tube appears on its needle with a luer at each end.', 'src:0'));
  out.push(
    pick(6.15, ['stirBar'], 'Pick up the magnetic stir bar', 'Function Testing step 13: “Place the magnetic stir bar in the glass vial.”', 'src:0'),
    place(7.25, ['vial'], 'Place the magnetic stir bar in the glass vial', 'Function Testing step 13: “Place the magnetic stir bar in the glass vial.”', 'src:0'),
    pick(8.05, ['cap'], 'Pick up the silicone cap', 'Function Testing step 13: “Cap the glass vial with the silicone cap.”', 'src:0'),
    place(9.35, ['vial'], 'Cap the glass vial with the silicone cap', 'Function Testing step 13: “Cap the glass vial with the silicone cap.”', 'src:0'),
  );
  for (const i of N5) {
    const t = 9.5 + 1.55 * i;
    out.push(pick(t + 0.52, ['needle' + i], i === 0 ? 'Pick up a needle with its tube' : 'Pick up the next needle',
      'Function Testing step 13: “Slide the needles into the holes along the edge of the silicone cap”.', 'src:0'));
    out.push(place(t + 1.42, ['cap'], 'Slide it into a hole along the edge of the silicone cap',
      'Leave the center hole open; this is where the thermometer needle will slide in after surface sterilization in bleach later (Function Testing step 13).', 'src:0'));
  }
  for (const i of N5) out.push(place(17.25 + 0.65 * i + 0.55, ['ntubeLuer' + i + 'b', 'ntube' + i],
    i === 0 ? 'Connect a Luer Lock cap to the free end of the tube' : 'Cap the next tube’s free end',
    'Function Testing step 13: “connect the Luer Lock caps at each end of the silicone tubing protruding from the silicone cap”.', 'src:0'));
  return out;
}

export const BEATS = {
  // ------------------------------------------------------------------ Before you start
  machine: [],

  // ------------------------------------------------------------------ Software (laptop)
  python: [
    laptop(4.25, 'pythonInstalledPath', 'Install Python with “Add python.exe to PATH” checked',
      'Download the full installer (Python 3, 3.10 or newer), not “Download Python install manager”. Run it, check “Add python.exe to PATH” at the bottom of the first screen, then click “Install Now”.', 'src:1'),
  ],
  arduino: [
    laptop(1.0, 'ideInstalled', 'Download and install the Arduino IDE',
      'README: download Arduino IDE 2.x for your operating system from https://www.arduino.cc/en/software, run the installer with default options, and launch Arduino IDE once to complete setup.', 'src:1'),
  ],
  unzip: [
    laptop(9.55, 'extractedAndInstalled', 'Extract the OpenEVO zip file and run the install file',
      'Right-click the zip → “Extract All...” → choose a location → Extract; do not run files from inside the zip. Then double-click “Windows_Install_OpenEvo.bat”, click Run in the security warning (“Click Run (Windows only)”), and watch the auto-install (it installs nicegui==3.4.1 and pyserial).', 'src:0'),
  ],
  usb: [
    pick(1.25, ['usbB'], 'Pick up the USB cable’s Type-B plug', 'README STEP 2: “Connect your Arduino Mega 2560 via USB”, with a data-capable cable, not charge-only.', 'notIn:0'),
    place(3.35, ['mega', 'shield'], 'Plug it into the Arduino Mega’s USB port',
      'The Mega’s USB-B socket is on the robot’s right side in the 3D model. The Standalone OpenEVO User Manual also says: “Plug a USB cable into the Arduino MEGA USB Port on the right-hand side of the OpenEVO robot.”', 'notIn:0'),
    pick(4.55, ['usbA'], 'Pick up the cable’s other end', 'The documents do not name the cable’s computer-side connector; it is shown as USB Type-A.', 'notIn:1'),
    place(6.25, ['laptop'], 'Plug it into the laptop',
      'The computer-side end goes into the laptop (shown on its left side). The 12 V supply is not plugged in yet; the V1.1 README’s STEP 2 does not say whether it should be (the Standalone OpenEVO User Manual, written for the stand-alone firmware, switches the robot on first).', 'notIn:1'),
  ],
  firmware: [
    laptop(9.95, 'firmwareUploaded', 'Open the firmware in the Arduino IDE and upload it',
      'File → Open → “2026-06-04_OpenEvo_Firmware_V1.ino”; Tools → Board → “Arduino Mega or Mega 2560”; Tools → Port → your Arduino’s COM port; click Upload (→) and wait for “Done uploading”. If the IDE asks to move the file, the manual’s caption says “Put it in a separate folder”. No V1.1 document says how to install the Arduino libraries the firmware includes (see What the documents say); this practice assumes they are installed.', 'src:0'),
  ],
  launch: [
    laptop(1.0, 'interfaceOpen', 'Double-click “Windows_Run_OpenEvo.bat”',
      'README STEP 3: OpenEvo will open in your browser at http://localhost:8080.', 'src:1'),
  ],

  // ------------------------------------------------------------------ Connect
  sd: [
    pick(1.25, ['sdCard'], 'Pick up the microSD card', 'Interface Manual p. 9: “Insert an SD card into OpenEvo, then click Connect.” The V1.1 documents do not say whether the machine should be off (the stand-alone documents switch it off first); here the 12 V supply is not plugged in yet, but the USB cable is.', 'src:1'),
    place(3.85, ['sd', 'modB', 'sdTape'], 'Insert it into the slot on the LCD Faceplate',
      'The documents do not say which way round; the card slides in as in this site’s 3D Assembly Manual. It is removed by a push to release; do not rip the card out (Function Testing step 11).', 'src:1'),
  ],
  power: [
    // one beat for the plug: the hand reaches for the supply's cable (0.3-1.2), the cable is shown plugged in (1.3) and the hand
    // follows it to the Barrel Jack Connector (1.4-2.6). (The supply on the bench, kitPSU, has no pick id in main.js.)
    place(2.6, ['jack'], 'Connect the power adapter’s barrel jack to the Power Port at the back',
      'No V1.1 document describes powering the machine. The Standalone OpenEVO User Manual says to plug the Power Adapter into your electrical outlet and connect the adapter’s barrel jack to the OpenEVO Power Port “located at the back near the on/off switch”.', 'src:0'),
    press(3.45, ['rocker'], 'Flick the rocker switch to the on position',
      '“At the back of the robot, where the power line goes into the motherboard, there is a rocker switch.” The LCD is then shown with the V1 firmware’s start-up strings, but no document says whether switching on restarts an Arduino that is already powered over USB, so the firmware may already be running. In the V1 firmware any of the three faceplate buttons starts a run; this guide starts runs from the interface instead.', 'src:1'),
  ],
  connect: [
    laptop(1.0, 'connected', 'Click Connect',
      'There is no COM-port menu: the interface finds the Arduino by itself. On success the status changes from “🔴 DISCONNECTED” to “🟢 CONNECTED” and an “🚀 OpenEvo Startup” dialog opens. No manual says how to close that dialog without starting a run.', 'src:0'),
  ],
  sync: [
    laptop(1.0, 'clocksSynced', 'Click Sync Clocks',
      'Sync Clocks sets the Arduino’s onboard Real Time Clock to your computer’s time; it only needs doing once. The V1.1 interface refuses it while disconnected, so Connect comes first. No document says how to close the “🚀 OpenEvo Startup” dialog without starting a run.', 'src:0'),
  ],

  // ------------------------------------------------------------------ Calibrate
  configure: [
    laptop(6.7, 'configLedThreshold', 'In Configure OpenEvo, set LED brightness 500 and a high OD threshold, then save',
      'Click Configure OpenEvo. Under Other Settings set the 940 nm LED brightness (500 is a good starting value) and the OD threshold well above your target, so the pumps do not trigger during calibration (the manual gives no number). Then click Save & Export Configuration and wait 2–3 seconds for the SD card to write.', 'src:0'),
  ],
  odcal: [
    confirm(1.2, 'Prepare a cell sample in the vial and measure its OD600',
      'Interface Manual p. 10: prepare 40 ml of cells at the OD range you want to calibrate in a 90 ml glass vial with a stir bar (no lid), and measure the OD600 of each sample with your spectrophotometer. For samples above ~OD600 1.5, dilute before measuring, then back-calculate.', 'src:0'),
    pick(1.45, ['vial'], 'Pick up the vial', 'Interface Manual p. 10: “Put the vial into OpenEvo”.', 'src:0'),
    place(4.35, ['modQ', 'modL'], 'Put the vial into OpenEvo', 'It goes into the reactor, as shown. No lid is needed during calibration.', 'src:0'),
    laptop(5.0, 'runActive', 'Start a run with Start Fresh Experiment',
      'Under V1.1 the firmware reads the IR sensor and switches the stir bar on only while an experiment is running, so a run has to be started before an IR value appears (see the step “Connect and Start Fresh Experiment”). The high OD threshold from p. 10 stops that run from diluting.', 'conflict:0'),
    laptop(5.4, 'paused', 'Click Pause', 'Interface Manual p. 10: “Pause then unpause to sync the stir bar”. The Pause button exists only after Connect and a start.', 'src:0'),
    laptop(5.8, 'runActive', 'Unpause the run', 'Pause then unpause syncs the stir bar. Then wait for the IR value to stabilize and record it.', 'src:0'),
    laptop(9.8, 'odCalSaved', 'Enter each sample’s IR value and OD600 in the Configuration window',
      'For each sample enter the IR value displayed while that sample is in the device, and its OD600 (back-calculated if diluted). README: minimum 2 calibration points (low OD + high OD), 4 recommended; set IR = 0 to skip an optional mid point. Page 10 does not say to save after entering the points; this practice step is complete once the configuration is saved with at least 2 points.', 'src:0'),
  ],
  tubing: tubingBeats(),
  caltubes: [
    pick(1.15, ['calBeaker'], 'Pick up the beaker of water', 'Function Testing step 4: the tubing end without the needle goes into a beaker of water.', 'src:0'),
    pick(1.45, ['calConical'], 'Pick up the 15mL conical tube with the other hand',
      'Function Testing step 4’s text does not mention the conical tube or setting it out; the photos printed with step 4 show it on the bench next to the beaker.', 'notIn:2'),
    place(2.45, BESIDE_ROBOT, 'Set the beaker down beside the robot',
      'Function Testing step 4 only says the tubing end without the needle goes into a beaker of water. Where the beaker stands, and how the tubes run between the pump and the beaker, are shown as in the Function Testing step 4 photos.', 'notIn:2'),
    place(2.75, ['calBeaker', ...BESIDE_ROBOT], 'Set the conical tube down next to the beaker',
      'Function Testing step 4’s text does not mention the conical tube or setting it out; the photos printed with step 4 show it on the bench next to the beaker.', 'notIn:2'),
    place(4.45, ['pumpLuer0in', 'pumpTube0in'], 'Connect the tubing without the needle to the left side of the first pump',
      'Function Testing step 4: “Connect the left side of the first pump to the tubing without the needle”. Its free end goes into the beaker. Not animated: the two 38cm tubes are made off-screen and appear finished.', 'src:0'),
    place(5.55, ['pumpLuer0out', 'pumpTube0out'], 'Connect the tubing with the needle to the right side',
      'Function Testing step 4: “the right side of the connector to the tubing with the needle”. The documents do not settle how the needle attaches (see What the documents say).', 'src:0'),
  ],
  prime: [
    hold(1.1, CAL_NEEDLE, 'Hold the needle over the beaker', 'Function Testing step 5: “Keep the needle over the beaker to avoid making a mess.”', 'src:0'),
    laptop(4.4, 'manualPump1', 'Run Manual Pump on pump 1',
      'Click Manual Pump, select pump 1, enter a volume in mL, then click Run Pump. No document gives a priming volume: run it again until water is ejected from the needle.', 'src:1'),
  ],
  pumpcal: [
    pick(1.05, CAL_NEEDLE, 'Pick up the output tube’s needle',
      'Interface Manual p. 11: place the input tube in water and the output tube in a graduated cylinder; the photos show a 15 mL conical tube held by hand.', 'src:0'),
    place(2.6, ['calConical'], 'Hold the needle in the 15 mL conical tube', 'The text says “graduated cylinder”; the photos show a 15 mL conical tube held by hand.', 'conflict:1'),
    laptop(6.0, 'manualPump1', 'Run Manual Pump: pump 1 and a target volume',
      '“From the main menu, click Manual Pump. Select pump 1 and a target volume.” Then click Run Pump. The run uses the pump speed currently saved (interface default 1161 for Pump 1).', 'src:0'),
    // the hand lets go of the needle at 12.65 (the drop event) after the pump has run; the needle stays in the tube, so the
    // learner's action here is the documented measurement, not another placement
    confirm(12.65, 'Measure the dispensed volume',
      'Interface Manual p. 11: “Measure the dispensed volume and adjust the motor speed up or down until it matches the target.” Reading the level in the conical tube is not animated.', 'src:0'),
  ],
  adjust: [
    laptop(2.85, 'pumpSpeedSaved', 'Adjust the pump speed and click SAVE & EXPORT CONFIGURATION',
      'Measure the dispensed volume and adjust the motor speed up or down until it matches the target. In V1.1 the interface sends its Pump Speeds to the Arduino when you click SAVE & EXPORT CONFIGURATION. The Interface Manual gives no step size.', 'src:0'),
    // 6.0: the level has dropped (4.6-5.2) and the camera has nearly reached the calibration set-up, so the towel is in view
    confirm(6.0, 'Empty the conical tube', 'The documents do not describe emptying the conical tube between runs; it is shown here.', 'notIn:1'),
    pick(6.25, ['towel'], 'Pick up the twisted paper towel',
      'Function Testing step 7: “use a twisted paper towel to remove any water in the tube in between measurements”.', 'src:1'),
    place(9.45, ['calConical'], 'Dry the inside of the conical tube with it',
      'So you do not accidentally bias the set of dispensations with residual water (Function Testing step 7).', 'src:1'),
    confirm(10.1, 'Repeat for each remaining pump',
      'Not animated: move the calibration tubes to the next pump and repeat. Function Testing step 6 says to “reconnect to the next pump and repeat this process”.', 'src:0'),
    confirm(11.05, 'Take the calibration tubes off the pump',
      'Not described in the documents; shown as the tubes, beaker and conical tube disappearing.', 'notIn:4'),
  ],
  ledcal: [
    laptop(3.15, 'ledTested', 'Press Test to turn on an LED',
      'Interface Manual p. 12: “Press the Test button to turn on an LED, then measure its output with your light meter.” The manual does not say which window holds the LED panel; in the V1.1 interface code it is in the Configure OpenEvo dialog.', 'src:0'),
    confirm(3.3, 'Measure the LED with your light meter and enter the intensity',
      '“Enter the measured intensity and the LED\'s wavelength (optional) into the calibration window.” The light meter is not shown, and the documents do not say where to hold it.', 'src:0'),
  ],
  other: [
    laptop(1.0, 'otherSaved', 'Set the Other Settings',
      'Interface Manual p. 13: temperature, OD threshold, stirring speed, 940 nm LED brightness and dilution volume. “Do not stir so fast that the liquid vortex blocks the 940nm LED light path.” The dilution field is stored and sent as a number of pump pulses (nominally 0.1 mL each). Page 13 does not mention saving; this practice step is complete once the configuration is saved.', 'src:0'),
  ],

  // ------------------------------------------------------------------ Program
  program: [
    laptop(6.2, 'programSaved', 'Click Cycle Program, set up your steps, then click Save',
      'Each step has a media type (Neutral, Positive or Negative) and an LED brightness (0–100%); Dilutions per Step at the top sets how many dilutions each step lasts. The manual says “Save & Upload to Arduino”; the editor’s button is “SAVE”.', 'conflict:0'),
  ],

  // ------------------------------------------------------------------ Vial and sterilizing
  vialbuild: vialBeats(),
  foil: [
    pick(1.1, ['foilRoll'], 'Take the aluminum foil', 'Function Testing step 14: “Wrap the tube assembly in aluminum foil”.', 'src:0'),
    place(2.6, VIAL_ASM, 'Wrap the tube assembly in aluminum foil', 'How the foil is wrapped is not described (there is no photo for Function Testing step 14).', 'src:0'),
    pick(3.6, ['tapeRoll'], 'Take the autoclave tape', 'Function Testing step 14: “apply a piece of autoclave tape to the foil”.', 'src:0'),
    place(4.6, ['foil'], 'Apply a piece of autoclave tape to the foil', 'Where the tape goes is not described; here it goes on the front of the foil.', 'src:0'),
  ],
  autoclave: [
    pick(2.25, ['foil', 'vial'], 'Take the wrapped assembly to the autoclave', 'The documents do not describe carrying the assembly to the autoclave and back.', 'notIn:1'),
    place(3.65, ['autoclave'], 'Put it in the autoclave', 'Function Testing step 14: “autoclave at 121 °C for at least 20 minutes”.', 'src:0'),
    confirm(5.6, 'Autoclave at 121 °C for at least 20 minutes',
      'Run the autoclave as its own instructions and your institution’s rules require. The documentation gives only the temperature and time.', 'src:0'),
  ],
  bleach: [
    // 1.85: the bleach and water tubes are out (0.1) and the needle has been moved to the sterile work area with no hand on it
    // (0.2-1.8, undocumented), so it is in view for the next beat
    confirm(1.85, 'Prepare a 10% dilution of household bleach in a 15mL conical tube',
      'Fill it to the 15mL mark (Function Testing step 15). Not animated: the tube appears ready, and how the 10% dilution is measured is not described. This happens while the vial assembly is in the autoclave.', 'src:0'),
    pick(2.6, NEEDLE, 'Pick up the thermometer needle',
      'Function Testing step 15 goes on to spray, wipe and bleach it. Carrying it to the sterile work area, and unplugging its wires before bleaching, are not described; the needle is shown already there.', 'src:0'),
    pick(2.65, ['spray'], 'Pick up the 70% isopropanol',
      'Function Testing step 15: “Spray the thermometer needle with 70% isopropanol, wipe down the needle, then dip the needle into the solution to the collar”.', 'src:0'),
    place(5.05, NEEDLE, 'Spray the thermometer needle with 70% isopropanol', 'Function Testing step 15.', 'src:0'),
    pick(5.75, ['wipe'], 'Pick up a wipe', 'Function Testing step 15: “wipe down the needle”. It does not say what to wipe it with; a wipe is shown.', 'src:0'),
    place(7.95, NEEDLE, 'Wipe down the needle', 'Function Testing step 15.', 'src:0'),
    place(10.45, ['conBleach'], 'Dip the needle into the bleach solution to the collar',
      'Function Testing step 15: “dip the needle into the solution to the collar and let it sterilize at room temperature under sterile conditions for at least 20 minutes”.', 'src:0'),
    confirm(13.0, 'Let it sterilize for at least 20 minutes', 'At room temperature under sterile conditions (Function Testing step 15).', 'src:0'),
    pick(13.85, NEEDLE, 'Take the needle out of the bleach', 'Function Testing step 15: “After 20 minutes have elapsed, move the needle into a sterile 15mL tube with sterile distilled water to rinse off the bleach.”', 'src:0'),
    place(16.15, ['conWater'], 'Move it into the sterile 15mL tube of sterile distilled water',
      'This rinses off the bleach. Where that tube comes from and how it is filled is not described.', 'src:0'),
    confirm(16.8, 'Leave the needle in the water until the vial assembly is autoclaved',
      'Function Testing step 15: “Let the needle sit in the distilled water until the glass vial assembly is autoclaved.”', 'src:0'),
  ],

  // ------------------------------------------------------------------ Media and inoculation
  media: [
    // the assembly travels with no hand on it (0.2-2.4) and the foil is shown opened at 2.8: the learner points at where it goes
    place(2.8, ['hood'], 'Bring the assembly from the autoclave to the sterile work area',
      'The documents do not describe carrying it from the autoclave, or how the foil is opened. Function Testing step 16: “Open the assembly under sterile conditions”.', 'notIn:0'),
    pick(3.55, ['cap'], 'Take the cap off the vial', 'Function Testing step 16: “Open the assembly under sterile conditions”.', 'src:0'),
    place(4.65, ['hood'], 'Set the cap down in the sterile work area', 'Where the cap (with its needles and tubes) is put down while the vial is open is not described.', 'notIn:1'),
    pick(5.45, ['mediaBottle'], 'Pick up the microbial media', 'Function Testing step 16: “fill the vial with exactly 50mL of microbial media”.', 'src:0'),
    place(9.55, ['vial'], 'Fill the vial with exactly 50mL of microbial media', 'How the 50 mL is measured is not described.', 'src:0'),
    pick(10.35, ['pipette'], 'Pick up the micropipette', 'The documents do not describe the pipette and tips.', 'notIn:2'),
    place(11.2, ['plate'], 'Take a single colony from the plate',
      'Function Testing step 16: “Resuspend a single colony of freshly grown bacteria from a solid plate of the same media you wish to use”.', 'src:0'),
    place(12.2, ['micro'], 'Resuspend it in 500 μL of liquid media', 'Which container holds the 500 μL is not described; a small tube is shown.', 'src:0'),
    pick(12.95, ['micro'], 'Pick up the tube', 'The documents do not say which container holds the 500 μL; a small tube is shown.', 'notIn:2'),
    place(15.45, ['vortex'], 'Vortex briefly', 'Function Testing step 16: “Vortex briefly and dispense 50 μL of this resuspended culture into your reactor vial.”', 'src:0'),
    place(16.4, ['micro'], 'Take up 50 μL of the resuspended culture', 'Function Testing step 16 says to “dispense 50 μL of this resuspended culture into your reactor vial”; the pipette and tips are not described.', 'src:0'),
    place(19.25, ['vial'], 'Dispense it into the reactor vial', 'Function Testing step 16: “dispense 50 μL of this resuspended culture into your reactor vial”.', 'src:0'),
    pick(19.95, ['cap'], 'Pick up the cap', 'Function Testing step 16: “Place the cap back onto the reactor vial, ensuring a snug and flush fit.”', 'src:0'),
    place(21.05, ['vial'], 'Place the cap back onto the reactor vial', 'Ensure a snug and flush fit (Function Testing step 16).', 'src:0'),
  ],
  filter: [
    pick(1.3, ['ncap0'], 'Remove one of the luer caps',
      'Function Testing step 17: “Remove one of the luer caps from the reactor vial assembly and replace it with a 0.22 μm syringe filter.” The documents do not say which cap.', 'src:0'),
    // the animation's order: the other hand takes the needle (1.45) before the filter appears (1.8); the text fits the filter first
    pick(1.45, NEEDLE, 'Pick up the thermometer needle', 'Taking it out of the sterile water and drying it is not described. It goes into the vial after the filter is fitted.', 'notIn:1'),
    place(1.8, ['ntubeLuer0b', 'ntube0'], 'Replace the removed luer cap with a 0.22 μm syringe filter', '“This will act as a filtered air vent during culture.” (Function Testing step 17)', 'src:0'),
    place(5.25, ['cap', 'vial'], 'Slide the thermometer needle into the center of the silicone cap', 'Function Testing step 17: “Slide the thermometer needle into the center of the silicone cap on the vial assembly.”', 'src:0'),
  ],

  // ------------------------------------------------------------------ Start the run
  place: [
    // the push ends at 1.45 (tap at 1.0) and the LCD goes dark then; the beat plays on to 3.4, while the vial travels from the
    // sterile work area with no hand on it (0.2-3.4, undocumented), so the camera has come round to the reactor well for the
    // next beat (at 1.45 the well is at the top edge of the view and the vial is mid-air, out of view)
    press(3.4, ['rocker'], 'Turn off the machine',
      'Function Testing step 18: “Turn off the EasyEVO”. It names no switch; the Standalone OpenEVO User Manual names the rocker switch at the back, and its “O” position is OFF (Assembly Manual step 36). Step 18 then removes, formats and reinserts the microSD card; that is not shown (see What the documents say).', 'src:0'),
    // one beat for the vial: the hand takes it above the well (grab 3.45) and lowers it in (drop 4.85). No separate pick: at 3.4
    // the vial is above the top of the view (a pick there was almost impossible to click), while the well is in view.
    place(4.85, ['modQ', 'modL'], 'Place the reactor vial into the reactor well',
      'Function Testing step 18: “Place the reactor vial into the reactor well of the EasyEVO.” Carrying the assembly from the sterile work area is not described (it is shown carried over), nor whether the robot’s head has to be lifted to put the vial in.', 'src:0'),
    // the plug is on its header at 7.4; playing on to 8.8 brings the camera round to the back with the hand at the switch, so
    // the rocker is in view (and not hidden behind the electronics) for the next beat
    place(8.8, NEEDLE, 'Connect the needle thermometer wires', 'Their plug goes onto the header at the top of the thermometer needle, as shown.', 'src:0'),
    press(9.25, ['rocker'], 'Turn the machine back on',
      'The LCD is shown with the V1 firmware’s start-up strings; with the USB cable attached the Arduino may have stayed powered (not documented). Selecting INCUBATE belongs to the stand-alone firmware; in V1.1 the run is started from the interface (next step).', 'src:0'),
  ],
  go: [
    laptop(3.05, 'connected', 'Click Connect if not already connected',
      '“Make sure OpenEvo is connected (click Connect if not already). Once connected, a dialog will appear with two options”. On a first run it shows only Start Fresh Experiment.', 'src:0'),
    laptop(5.9, 'startFresh', 'Choose Start Fresh Experiment',
      'Start Fresh Experiment “resets to cycle 1, step 1 and begins a new run”, and the Connect button changes to Pause. From now on, each time the OD reaches the OD threshold the V1 firmware empties the vial with pump 4 and then adds media.', 'src:0'),
  ],
  monitor: [
    laptop(1.0, 'paused', 'Click Pause',
      '“The Arduino will stop triggering dilutions and hold the current state. Click Resume to continue from where it left off.”', 'src:1'),
  ],

  // ------------------------------------------------------------------ Stand-alone firmware only (quoted, not practised)
  sa_prime: [],
  sa_heater: [],
  sa_optics: [],
  sa_lines: [],
};

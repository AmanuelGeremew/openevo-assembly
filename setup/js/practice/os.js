/* os.js: the practice laptop's desktop (a generic, unbranded OS at 1440 x 900) and the Windows install / launch
   sequence W1-W14 of work/setup/practice_spec/install_launch.md, up to the browser tab "OpenEvo" at http://localhost:8080.

   Sources: install_launch.md (and its CHECKER CORRECTIONS), the V1.1 release files Windows_Install_OpenEvo.bat,
   Windows_Run_OpenEvo.bat, README.txt, requirements.txt, 2026-06-17_OpenEvo_Interface_V1.1.py (startup prints) and the
   Interface Manual pages 2-6. Every OpenEvo string (launcher output, interface prints, file names) is copied from those
   files. Operating-system, browser, installer and IDE behaviour that no document shows is kept minimal and marked
   // SIMULATED here; in the UI it carries the .os-sim style (dotted underline + tooltip), a "Simplified" tag, or a
   "simulated" console line, and the taskbar's "Simulated" button lists all of it.

   Contract (practice_design.md section 3.7):
     createDesktop(root, { bus, fw, link, mountInterface, store }) -> api
     api.preset({ pythonInstalled, pythonPath, ideInstalled, extracted, packagesInstalled, firmwareUploaded,
                  interfaceRunning, browserOpen })      a full reset to exactly these facts (missing keys = false)
     api.state                                          the same keys (plus a few extras)
     bus: 'os:pythonInstalled' {addToPath}, 'os:ideInstalled', 'os:extracted' {path}, 'os:installerDone' {ok},
          'os:fileOpened' {name, app}, 'os:firmwareUploaded' {ok, board, port}, 'os:interfaceStarted',
          'os:browserOpen' {url, mounted:true}
     extra events: 'os:pythonDownloaded', 'os:ideDownloaded', 'os:securityWarning' {action}, 'os:interfaceStopped',
          'os:browserNavigate' {url}, 'os:pageError' {url}, 'os:shortcutCreated', 'os:hint' {text}, 'os:window' {app, open}
     extras on api: el, iface (the mounted interface api or null), guide(goalId|null), showMe(goalId) -> Promise<boolean>,
          destroy()
   Console ownership: os.js prints the launcher output and the interface's startup block (install_launch.md section 5.1-5.2),
   the CLIENT CONNECTED / DISCONNECTED lines when a browser tab opens or leaves the page (IFACE L7978 / L7984), and the
   background-loop lines (L1833 heartbeat while the serial link is closed; L7963-7966 memory cleanup until the first
   connection) until iface.js prints such a line itself through ifaceApi.onConsole(cb), which then takes them over.
   Every other line after the page is mounted comes from ifaceApi.onConsole(cb). */

/* ------------------------------------------------------------------------------------------------ constants */

const USER = 'C:\\Users\\User';                         // design brief rule 1: the only user folder name allowed
const DL = USER + '\\Downloads';
const DESKTOP = USER + '\\Desktop';
const ZIP = 'OpenEvo_With_Interface_Release_V1.1.zip';  // install_launch.md W3 (ZIP listing)
const XDIR = 'OpenEvo_With_Interface_Release_V1.1';     // SIMULATED: Extract All's usual proposed destination (W3 "Reference only")
const TOP = 'OpenEvo_2026-06-17_Release_V1.1';          // the zip's single top folder (ZIP entry 1)
const XPATH = DL + '\\' + XDIR;
const REL = XPATH + '\\' + TOP;
const INO = '2026-06-04_OpenEvo_Firmware_V1.ino';
const SKETCH = '2026-06-04_OpenEvo_Firmware_V1';
const SKETCH_DIR = REL + '\\' + SKETCH;
const PYFILE = '2026-06-17_OpenEvo_Interface_V1.1.py';
const WIN_INST = 'Windows_Install_OpenEvo.bat';
const WIN_RUN = 'Windows_Run_OpenEvo.bat';
const SHORTCUT = 'Windows_Run_OpenEvo - Shortcut';     // MAN p6 ("Windows_Run_OpenEvo - Shortcut Properties")
const IFACE_URL = 'http://localhost:8080';              // WIN_RUN L19/L29, README L92
const PY_VER = '3.14.5';                                // SIMULATED (derived): the release on the mock python.org page (MAN p2 top);
                                                        //   the manual's installer screenshot says 3.14.0 and its consoles 3.14.2
const PY_EXE = 'python-3.14.5-amd64.exe';               // MAN p2 panel 2-D
const PY_DIR = USER + '\\AppData\\Local\\Programs\\Python\\Python314';   // MAN p2 installer, user folder replaced
const IDE_VER = '2.3.9';                                // MAN p4 download page ("Arduino IDE 2.3.9")
const IDE_EXE = 'arduino-ide_2.3.9_Windows_64bit.exe';  // SIMULATED: the installer file name is not in the documents
const IDE_MSI = 'arduino-ide_2.3.9_Windows_64bit.msi';  // SIMULATED: same
const BOARD = 'Arduino Mega or Mega 2560';              // README L76, MAN p4
const RULE = '='.repeat(44);                            // 44 "=" (install_launch.md W6; TR's 46 is a slip)

// SIMULATED: no document gives the duration of a download, an installer, pip, extraction, compiling or uploading.
// The 4 s browser delay is the launcher's own (WIN_RUN L29 "timeout /t 4").
const T = { download: 1300, pyInstall: 4200, extract: 1500, pipUpgrade: 2600, pipInstall: 4600, ideInstall: 3200,
  compile: 3600, upload: 3000, pyImport: 1400, serverUp: 900, browserDelay: 4000, line: 40, loop: 2000 };

// Release folder rows, in the manual's Explorer order (MAN p3/p4; the manual does not say why it is not alphabetical).
// Display names hide known extensions like the manual's Explorer; sizes are the manual's KB values, which equal the V1.1
// byte counts rounded up (install_launch.md W4 table).
const REL_FILES = [
  { name: 'cloudflared', type: 'File', size: '77,630 KB', icon: 'file', kind: 'cloudflared' },
  { name: 'cloudflared.exe', show: 'cloudflared', type: 'Application', size: '52,842 KB', icon: 'exe', kind: 'cloudflaredExe' },
  { name: 'README.txt', show: 'README', type: 'Text Document', size: '10 KB', icon: 'txt', kind: 'txt' },
  { name: WIN_INST, show: 'Windows_Install_OpenEvo', type: 'Windows Batch File', size: '2 KB', icon: 'bat', kind: 'batInstall' },
  { name: WIN_RUN, show: 'Windows_Run_OpenEvo', type: 'Windows Batch File', size: '1 KB', icon: 'bat', kind: 'batRun' },
  { name: INO, show: SKETCH, type: 'INO File', size: '181 KB', icon: 'ino', kind: 'ino' },
  // "Python File" is the label the manual shows (Python installed). Before Python is installed Explorer has no
  // association for .py and uses its generic "<EXT> File" form (SIMULATED, derived from install_launch.md W4 note on "INO File").
  { name: PYFILE, show: '2026-06-17_OpenEvo_Interface_V1.1', type: s => s.pythonInstalled ? 'Python File' : 'PY File', simType: s => !s.pythonInstalled, size: '455 KB', icon: 'py', kind: 'py' },
  { name: 'Mac_Install_OpenEvo.command', type: 'COMMAND File', size: '2 KB', icon: 'file', kind: 'command' },
  { name: 'Mac_Run_OpenEvo.command', type: 'COMMAND File', size: '1 KB', icon: 'file', kind: 'command' },
  // SIMULATED: the PDF is not in any manual listing; its row position and type label are not documented
  // ("PDF File" = Explorer's generic "<EXT> File" form). 14,006,201 bytes -> 13,678 KB (W4 table).
  { name: 'OpenEVO Interface Manual.pdf', show: 'OpenEVO Interface Manual', type: 'PDF File', size: '13,678 KB', icon: 'pdf', kind: 'pdf', simType: true },
  // SIMULATED: the type label depends on the default browser (the manual shows a brand-named one).
  { name: 'OpenEvo_TEST_CHECKLIST.html', show: 'OpenEvo_TEST_CHECKLIST', type: 'HTML Document', size: '21 KB', icon: 'html', kind: 'html', simType: true },
  { name: 'requirements.txt', show: 'requirements', type: 'Text Document', size: '1 KB', icon: 'txt', kind: 'txt' },
];
// The zip holds a 13th, zero-byte entry "Icon\r" (macOS folder-icon marker). A carriage return is not allowed in a
// Windows file name; what Explorer does with it is UNKNOWN (install_launch.md W3), so the extracted folder skips it.
const ZIP_ICON_ENTRY = { name: 'Icon\r', show: 'Icon', type: 'File', size: '0 KB', icon: 'file', kind: 'zipIcon' };
const REL_DATE = new Date(2026, 5, 17, 11, 3);   // zip timestamp of every file (W4); SIMULATED: how Explorer shows it is UNKNOWN
const TOP_DATE = new Date(2026, 5, 17, 11, 5);   // zip timestamp of the folder entry (W4); same caveat

// Mock-website facts (MAN p2 / p4)
const PY_FILES = [   // MAN p2 panel 2-B (TR L70-76)
  ['Gzipped source tarball', 'Source release', '', '29.8 MB'],
  ['XZ compressed source tarball', 'Source release', '', '22.8 MB'],
  ['Android embeddable package (aarch64)', 'Android', '', '20.5 MB'],
  ['Android embeddable package (x86_64)', 'Android', '', '20.8 MB'],
  ['macOS installer', 'macOS', 'for macOS 10.15 and later', '72.7 MB'],
  ['Windows installer (64-bit)', 'Windows', 'Recommended', '29.0 MB'],
];
const ARD_OPTS = ['Windows Win 10 or newer (64-bit)', 'Windows MSI installer', 'Windows ZIP file',
  'Linux AppImage (64-bit X86-64)', 'Linux ZIP file (64-bit X86-64)', 'macOS Intel 12 Monterey or newer (64-bit)',
  'macOS Apple Silicon 12 Monterey or newer (64-bit)'];   // MAN p4, in order; the last one is selected in the screenshot

// Release texts shown when the learner opens them (copied by the build step from the release folder).
// README.txt line 6 (author names) is left out (design brief rule 1).
const README_TXT = /*@@README@@*/"================================================================================\n                     OpenEvo - Open Evolution Turbidostat\n                     Version 1.1  |  June 17, 2026  (Release V1.1 — any Python 3)\n================================================================================\n\nLicense: MIT License (https://opensource.org/licenses/MIT)\n\n\n📦 IMPORTANT: EXTRACT THIS ZIP FILE FIRST!\n================================================================================\nBefore doing anything, you MUST extract this entire zip file to a permanent\nlocation on your computer (e.g., C:\\OpenEvo\\ or your Desktop).\n\n❌ DO NOT run files directly from inside the zip file!\n❌ DO NOT drag files out of the zip - this doesn't properly extract them!\n✅ Use \"Extract All...\" (Windows) or double-click (Mac) to extract properly.\n\n   Windows: Right-click the zip → \"Extract All...\" → Choose location → Extract\n   Mac:     Double-click the zip file to extract automatically\n\n\n🚀 QUICK START (4 Steps)\n================================================================================\n\nSTEP 0: Install Prerequisites (if not already installed)\n---------------------------------------------------------\n   A. INSTALL PYTHON (Required):\n      1. Go to: https://www.python.org/downloads/\n      2. Download Python 3 for your operating system (3.10 or newer).\n         ⚠️ DO NOT click \"Download Python install manager\" on Windows — click the\n         version number link below it to get the full installer.\n      3. Run the installer\n      4. ⚠️ ON THE FIRST SCREEN - CHECK THIS BOX:\n         ┌─────────────────────────────────────────────────────┐\n         │  ☑  \"Add python.exe to PATH\"                       │\n         │  (at the bottom of the installer screen)           │\n         │  If you miss this, the installer won't work!       │\n         └─────────────────────────────────────────────────────┘\n      5. Click \"Install Now\" and wait to finish.\n\n      Note: V1 uses whatever Python is your system default.\n\n      To verify: open Command Prompt (Windows) or Terminal (Mac), type:\n         python --version   (Windows)\n         python3 --version  (Mac)\n      You should see Python 3.x.x\n\n   B. INSTALL ARDUINO IDE (Required to upload firmware):\n      1. Go to: https://www.arduino.cc/en/software\n      2. Download Arduino IDE 2.x for your operating system\n      3. Run the installer with default options\n      4. Launch Arduino IDE once to complete setup\n\n\nSTEP 1: Install Python Packages\n---------------------------------------------------------\n   Windows: Double-click \"Windows_Install_OpenEvo.bat\"\n            (or right-click → Run as Administrator if it fails)\n\n   Mac:     Double-click \"Mac_Install_OpenEvo.command\"\n               First launch only: macOS Gatekeeper will block it because it is\n               unsigned. Right-click Mac_Install_OpenEvo.command -> Open -> Open.\n               (If macOS still refuses on newer versions: System Settings ->\n               Privacy & Security -> scroll down -> \"Open Anyway\".)\n\n   This installs: nicegui==3.4.1, pyserial\n\n\nSTEP 2: Upload Firmware to Arduino\n---------------------------------------------------------\n   1. Connect your Arduino Mega 2560 via USB\n   2. Open Arduino IDE\n   3. File → Open → navigate to this folder\n   4. Open \"2026-06-04_OpenEvo_Firmware_V1.ino\"\n   5. Tools → Board → \"Arduino Mega or Mega 2560\"\n   6. Tools → Port → select your Arduino's COM port (e.g. COM7 or /dev/tty.usbmodem...)\n   7. Click Upload (→ arrow button)\n   8. Wait for \"Done uploading\"\n\n\nSTEP 3: Run the Interface\n---------------------------------------------------------\n   Windows: Double-click \"Windows_Run_OpenEvo.bat\"\n   Mac:     Double-click \"Mac_Run_OpenEvo.command\"\n               First launch only: macOS Gatekeeper will block it because it is\n               unsigned. Right-click Mac_Run_OpenEvo.command -> Open -> Open.\n               (If macOS still refuses on newer versions: System Settings ->\n               Privacy & Security -> scroll down -> \"Open Anyway\".)\n               After the first time, a normal double-click works.\n\n   OpenEvo will open in your browser at:  http://localhost:8080\n\n   Then click \"Connect\" in the interface to connect to your Arduino.\n\n\n📋 WHAT'S INCLUDED\n================================================================================\n   2026-06-17_OpenEvo_Interface_V1.1.py .. Python web interface\n   2026-06-04_OpenEvo_Firmware_V1.ino .... Arduino firmware\n   OpenEVO Interface Manual.pdf .......... Software interface manual\n   Windows_Install_OpenEvo.bat ........... Windows package installer\n   Mac_Install_OpenEvo.command ........... Mac package installer (double-click)\n   Windows_Run_OpenEvo.bat ............... Windows launcher\n   Mac_Run_OpenEvo.command ............... Mac launcher (double-click)\n   cloudflared / cloudflared.exe ......... Cloudflare tunnel binary (Mac/Windows)\n   requirements.txt ...................... Python package list\n   README.txt ............................ This file\n   OpenEvo_TEST_CHECKLIST.html ......... Interactive retest checklist (open in browser)\n\n\n✨ KEY FEATURES\n================================================================================\n   • Real-time OD monitoring with live plotting\n   • Automated media changes at OD threshold\n   • LED cycling for directed evolution experiments\n   • 2–4 point OD calibration (inverse least-squares model: OD = a/IR + b)\n   • SD card persistence for config and data\n   • Manual pump control\n   • Cycle program editor\n   • Data export to CSV\n   • UTC timestamps for all data\n   • Global remote access via Cloudflare Tunnel (no account required)\n     - Windows and Mac: Cloudflare Tunnel (cloudflared / cloudflared.exe, bundled)\n     - Live mirroring: all viewers (local + remote) see the same updates\n\n\n📊 CALIBRATION\n================================================================================\n   OpenEvo uses an inverse model (OD = a/IR + b) fitted by least-squares.\n   This is more accurate than linear fits across the full OD range.\n\n   Minimum: 2 calibration points (low OD + high OD)\n   Recommended: 4 points for best accuracy across full range\n\n   Example points:\n     Point 1 (Low OD):   Clear media      IR ≈ 11000,  OD ≈ 0.1\n     Point 2 (Mid-Low):  Early growth     IR ≈ 5000,   OD ≈ 1.0\n     Point 3 (Mid-High): Mid growth       IR ≈ 3000,   OD ≈ 2.5\n     Point 4 (High OD):  Saturation       IR ≈ 1000,   OD ≈ 5.0\n\n   Set IR = 0 to skip an optional mid point.\n\n   R² quality guide:\n     R² > 0.98 = Excellent\n     R² > 0.95 = Good\n     R² < 0.90 = Check calibration points\n\n\n🌐 GLOBAL REMOTE ACCESS\n================================================================================\n   To access OpenEvo from anywhere (no account required):\n     1. Click \"🌍 Go Global\" in the interface\n     2. Confirm in the dialog\n     3. A public URL will be generated automatically\n     4. Share the URL with collaborators\n\n   Windows and Mac: Uses Cloudflare Tunnel (cloudflared / cloudflared.exe included)\n\n   ⚠️ Anyone with the URL can access OpenEvo - only share with trusted users.\n   URLs are temporary and change each session.\n\n\n🔧 TROUBLESHOOTING\n================================================================================\n\nProblem: Python interface won't start\nSolution:\n   1. Make sure you extracted the zip file first\n   2. Run the installer to install Python packages\n   3. Check Python 3 is installed: python --version (Windows) or python3 --version (Mac)\n\nProblem: \"Go Global\" / remote viewing doesn't update on the remote device\nSolution:\n   1. Re-run the installer so NiceGUI 3.4.1 is installed for your Python.\n   2. The first connection over Cloudflare can take up to ~60 seconds; wait\n      for the public URL to print, then open it on the remote device.\n\nProblem: Arduino won't upload firmware\nSolution:\n   1. Check USB cable is properly connected (use a data cable, not charge-only)\n   2. Tools → Board → \"Arduino Mega or Mega 2560\"\n   3. Tools → Port → select correct port\n   4. Try a different USB cable or USB port\n\nProblem: Interface shows \"Arduino not connected\"\nSolution:\n   1. Upload firmware to Arduino first\n   2. Check USB connection\n   3. Click \"Connect\" in the interface\n   4. Check no other program (e.g. Arduino IDE Serial Monitor) is using the port\n\nProblem: \"pip is not recognized\" on Windows\nSolution:\n   Python was not added to PATH during installation.\n   Uninstall Python, reinstall, and check \"Add python.exe to PATH\" on first screen.\n\nProblem: Calibration values wrong after restart\nSolution:\n   After clicking \"Save Configuration\", wait 2–3 seconds for the SD card to write.\n   Look for confirmation in the terminal before closing.\n\n\n🔬 SYSTEM REQUIREMENTS\n================================================================================\n   Hardware:\n     • Arduino Mega 2560\n     • USB cable (data-capable, not charge-only)\n     • SD card module\n     • IR optical density sensor\n     • Temperature sensors (NTC thermistors)\n     • Pumps, LEDs, stirrer\n\n   Software:\n     • Python 3.10 or newer (V1 uses your system default Python 3)\n     • NiceGUI 3.4.1 (installed automatically by the installer)\n     • Arduino IDE 2.x\n     • Windows 10/11, macOS 10.15+, or Linux\n\n   Storage:\n     • ~500 MB for Arduino IDE\n     • ~200 MB for Python packages\n     • ~1 GB recommended free space for experiment data\n\n\n================================================================================\n                           Happy Evolving! 🧬🔬\n================================================================================";
const REQUIREMENTS_TXT = /*@@REQUIREMENTS@@*/"# OpenEvo Requirements - May 29, 2026 (Release V1.1)\n# =============================================================================\n\n# SYSTEM REQUIREMENTS (install before running)\n# -----------------------------------------------------------------------------\n# Python: 3.10 or newer (V1.1 uses your system default Python 3)\n#   Download: https://www.python.org/downloads/\n# Arduino IDE: 2.0 or higher (for uploading firmware)\n#   Download: https://www.arduino.cc/en/software\n#\n# Hardware: Arduino Mega 2560 (for turbidostat control)\n#\n# Go Global: cloudflared binary included in this release folder\n#   (cloudflared / cloudflared.exe - no separate install needed)\n\n# PYTHON PACKAGES (install with: pip install -r requirements.txt)\n# -----------------------------------------------------------------------------\nnicegui==3.4.1\npyserial>=3.5";
const WIN_INST_TXT = /*@@WIN_INST@@*/"@echo off\n\nsetlocal EnableDelayedExpansion\n\nfor /F %%a in ('echo prompt $E ^| cmd') do set \"ESC=%%a\"\n\n\n\necho !ESC![96m============================================!ESC![0m\n\necho !ESC![96m  OpenEvo Installer (May 29, 2026 - V1.1)!ESC![0m\n\necho !ESC![96m============================================!ESC![0m\n\necho.\n\necho !ESC![97mUses your default Python (any Python 3.x).!ESC![0m\n\necho.\n\n\n\npython --version\n\nif errorlevel 1 (\n\n    echo.\n\n    echo !ESC![91mERROR: Python not found.!ESC![0m\n\n    echo !ESC![93mInstall Python 3 from: https://www.python.org/downloads/!ESC![0m\n\n    echo !ESC![93mTick \"Add python.exe to PATH\" during install, then re-run this file.!ESC![0m\n\n    echo.\n\n    pause\n\n    exit /b 1\n\n)\n\n\n\necho.\n\necho !ESC![94mInstalling packages...!ESC![0m\n\npython -m pip install --upgrade pip\n\npython -m pip install nicegui==3.4.1 pyserial\n\n\n\necho.\n\necho !ESC![92m============================================!ESC![0m\n\necho !ESC![92m  Installation Complete!!ESC![0m\n\necho !ESC![92m============================================!ESC![0m\n\necho.\n\necho !ESC![97mNext steps:!ESC![0m\n\necho   !ESC![96m1.!ESC![0m Upload firmware to Arduino\n\necho   !ESC![96m2.!ESC![0m Run Windows_Run_OpenEvo.bat\n\necho.\n\npause";
const WIN_RUN_TXT = /*@@WIN_RUN@@*/"@echo off\n\nsetlocal EnableDelayedExpansion\n\nfor /F %%a in ('echo prompt $E ^| cmd') do set \"ESC=%%a\"\n\ncd /d \"%~dp0\"\n\n\n\necho !ESC![96m============================================!ESC![0m\n\necho !ESC![96m  Starting OpenEvo Interface (V1.1 - June 17, 2026)!ESC![0m\n\necho !ESC![96m============================================!ESC![0m\n\necho.\n\necho !ESC![97mBrowser will open at !ESC![93mhttp://localhost:8080!ESC![97m!ESC![0m\n\necho !ESC![90mPress Ctrl+C to stop.!ESC![0m\n\necho.\n\n\n\n:: Auto-open the browser after 4 seconds (in background)\n\nstart \"\" /b cmd /c \"timeout /t 4 /nobreak >nul && start http://localhost:8080\"\n\n\n\npython --version\n\nif errorlevel 1 (\n\n    echo.\n\n    echo !ESC![91mERROR: Python not found. Run Windows_Install_OpenEvo.bat first.!ESC![0m\n\n    echo.\n\n    pause\n\n    exit /b 1\n\n)\n\n\n\npython 2026-06-17_OpenEvo_Interface_V1.1.py\n\npause";
// Firmware lines shown in the IDE editor: [lineNumber, text]; text null = a line with author names, not reproduced.
const FW_LINES = /*@@FW_LINES@@*/[[1, "// *******************************************************************************************************************************************"], [2, "// OpenEvo - Open Source Directed Evolution Engine"], [3, "// Cycler Version: 1.0.0 (Initial OpenEvo Release)"], [4, "// Firmware File: 2026-06-04_OpenEvo_Firmware_V1.ino  (Production 1.0)"], [5, "//   History (pre-1.0 development builds):"], [6, "//   - Removed legacy quadratic OD calibration. OD model is now"], [7, "//     inverse (OD = a/IR + b) with a 2-point linear fallback."], [8, "//   - Removed redundant legacy irMid/odMid config fields (they"], [9, "//     duplicated irMidHigh/odMidHigh). Old configs still load:"], [10, "//     irMid/odMid keys are mapped onto irMidHigh/odMidHigh."], [11, null], [12, null], [13, null], [14, "// License: MIT License (https://opensource.org/licenses/MIT)"], [15, "//"], [16, "// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files"], [17, "// (the \"Software\"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge,"], [18, "// publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do"], [19, "// so, subject to the following conditions:"], [20, "//"], [21, "// The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software."], [22, "//"], [23, "// THE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF"], [24, "// MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE"], [25, "// FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION"], [26, "// WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE."], [27, "// *******************************************************************************************************************************************"], [28, ""], [29, "// LIBRARIES"], [30, "#include <PID_v1.h>"], [31, "#include <math.h>"], [32, "#include <RTClib.h>"], [33, "#include <SPI.h>"], [34, "#include <SD.h>"], [35, "#include <Wire.h>"], [36, "#include <LiquidCrystal_I2C.h>"], [37, "#include <Adafruit_Sensor.h>"], [38, "#include \"Adafruit_TSL2591.h\""], [39, "#include <StateMachine.h>"], [40, "#include \"Arduino.h\""], [41, "#include \"Adafruit_TLC5947.h\""], [42, "// #include <NTC_Thermistor.h> // REMOVED to fix library conflict"], [43, "// #include <SmoothThermistor.h> // REMOVED to fix library conflict"], [44, "#include <Adafruit_MotorShield.h>"], [45, ""], [46, "// =========================================="], [47, "// EMBEDDED THERMISTOR CLASS (Fixes Library Issue)"], [48, "// =========================================="], [49, "class Thermistor {"], [50, "  public:"], [51, "    virtual double readCelsius() = 0;"], [52, "};"], [53, ""], [54, "class NTC_Thermistor : public Thermistor {"], [55, "  private:"], [56, "    int _pin;"], [57, "    double _referenceResistance;"], [58, "    double _nominalResistance;"], [59, "    double _nominalTemperature;"], [60, "    double _bValue;"]];

// Interface startup block, Windows, Python 3.14 (install_launch.md section 5.1-5.2; IFACE line numbers in comments)
const PY_PATH = REL + '\\' + PYFILE;   // SIMULATED: the folder part depends on where the learner extracted the zip
const STARTUP_A = [
  '--- OpenEvo Interface 2026-06-04 V1 ---',                                            // L66
  '[BUILD: V1 - 2026-06-11] (Production 1.0 - pairs with Firmware 2026-06-04 V1)',     // L67
  '\u2705 Using 4-point calibration:',                                                  // L554
  '   - Low: (13825, 0.0)', '   - Mid1: (5496, 1.0)', '   - Mid2: (3000, 2.5)', '   - High: (1224, 5.0)',   // L548-556
];
const CFG_NONE = '\u2139\ufe0f No oevo_config.json found, using defaults';             // L1024
const CFG_LOADED = '\u2705 Loaded config from oevo_config.json on startup (LED calibration will come from Arduino SD)';  // L1022
const PY_PATH_SEG = { t: PY_PATH, sim: 'the folder part is wherever the zip was extracted (practice: Extract All\'s usual default)' };
const STARTUP_B = [   // L7908 warnings (Python 3.14+, stderr; observed text, section 5.2 rows 8d-8e), then L7909 ...
  [PY_PATH_SEG, ":7908: DeprecationWarning: 'asyncio.WindowsSelectorEventLoopPolicy' is deprecated and slated for removal in Python 3.16"],
  '  asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())',
  [PY_PATH_SEG, ":7908: DeprecationWarning: 'asyncio.set_event_loop_policy' is deprecated and slated for removal in Python 3.16"],
  '  asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())',
  '\u{1fa9f} Windows detected: using SelectorEventLoop for WebSocket reliability',      // L7909
  '\u{1f680} Starting OpenEvo Interface 2026-05-26...',                                  // L7911
  '\u26a0\ufe0f cycler.csv not found, using default total_program_steps',                // L5281 (no cycler.csv ships)
  '\u{1f680} Starting OpenEvo Interface 2026-05-26...',                                  // L8049 (printed twice by the code)
  '\u{1f9e0} Memory optimization enabled for long-term runs:',                           // L8050
  '   \u{1f4ca} Display window: 288 hours (12 days)',                                    // L8051
  '   \u{1f4c9} Data resolution: 10-second intervals (keeps every 5th point)',           // L8052
  '   \u{1f4be} Stored points: ~103,680 max (~450-650 MB)',                              // L8053
  '   \u23f1\ufe0f  Chart update rate: Every 10 seconds',                                // L8054 (two spaces)
  '   \u{1f4bf} Arduino SD card: 10-second resolution (averaged data)',                  // L8055
  '   \u{1f504} Garbage collection: Every 5 minutes',                                    // L8056
  '\u{1f527} socketio disconnect compatibility shim installed (5.15 fix)',               // L8077
  '\u{1f310} Cloudflare fix: client prune timeout extended to 300s',                     // L8105
];
const PINNED = id => ['\u2705 Pinned script_client ', { t: id, sim: 'Client id: generated by the UI library; its format is not in the documents' }, ' \u2014 re-execution blocked (mirroring on)'];  // L8181
const LOOP_STARTED = '\u{1f504} Background serial-update loop started (client-independent)';   // L8044
const CLIENT_ON = (id, t) => ['\u{1f50c} [CLIENT CONNECTED]  id=', { t: id, sim: 'Client id: generated by the UI library; its format is not in the documents' }, '  @ ' + t];     // L7978
const CLIENT_OFF = (id, t) => ['\u{1f50c} [CLIENT DISCONNECTED] id=', { t: id, sim: 'Client id: generated by the UI library; its format is not in the documents' }, '  @ ' + t]; // L7984
const HEARTBEAT = n => `\u26a0\ufe0f Arduino not connected - skipping data update (${n}s)`;    // L1833
const STOPPED = ['\u{1f44b} OpenEvo stopped.', '\u{1f6d1} Shutting down Arduino connection...'];   // L8200, L1476
const PORT_RELEASED = '\u{1f50c} Serial port released';                                // L1487 (only if a port was open)
const SHUTDOWN_DONE = '\u2705 Arduino connection shutdown complete';                    // L1491
const PAUSE = 'Press any key to continue . . . ';   // cmd's built-in pause text (observed on English Windows 11; W6 row n+9)
// SIMULATED: OS text for a missing command; observed on an English Windows 11 (install_launch.md W6 failure row 7, variant a).
const NOT_RECOGNIZED = c => [`'${c}' is not recognized as an internal or external command,`, 'operable program or batch file.'];
// Variant b (Store "App execution alias"; observed for python3).
const STORE_ALIAS = 'Python was not found; run without arguments to install from the Microsoft Store, or disable this shortcut from Settings > Apps > Advanced app settings > App execution aliases.';

const SIM_LIST = [
  ['Python version', `The mock python.org page offers ${PY_VER} (MAN p2), so the installer and consoles show ${PY_VER}. The manual's own installer screenshot shows 3.14.0 and its consoles 3.14.2.`],
  ['Timing', 'How long downloads, installers, pip, extraction, compiling and uploading take is not documented. The 4-second wait before the browser opens is the launcher\'s own (Windows_Run_OpenEvo.bat).'],
  ['pip output', 'What pip prints while installing nicegui==3.4.1 and pyserial depends on the pip version and network; it is shown as a "simulated" line.'],
  ['Screens not in the documents', 'Extract All dialog, the Python installer screens after "Install Now", the Arduino IDE installer, the IDE\'s File > Open dialog, menus, progress messages and error messages, browser download and error pages are simplified and tagged "Simplified".'],
  ['Python installer start state', 'The "Add python.exe to PATH" box starts unticked so that you practise ticking it. Its real default is not documented; the manual\'s screenshot shows it ticked, and README.txt says to check it.'],
  ['Installer file names', `The Arduino IDE installer names (${IDE_EXE}, ${IDE_MSI}) are not in the documents. The Python installer name ${PY_EXE} is from the manual (p. 2).`],
  ['Download page', 'The Arduino page starts with the macOS option selected, as in the manual\'s screenshot (p. 4); pick the Windows installer.'],
  ['Security Warning', 'Shown for Windows_Install_OpenEvo.bat as in the manual (p. 3). Whether Windows asks again for Windows_Run_OpenEvo.bat is not documented, so the practice does not ask.'],
  ['Extraction folder', `Extract All proposes ${XPATH}. This is the usual Windows default, not a documented fact. README: "Choose location".`],
  ['Zip entry "Icon"', 'The zip has a 13th, zero-byte entry named "Icon" plus a carriage return (a macOS marker). Windows cannot create that name; what Explorer really does is not documented. The practice skips it.'],
  ['Dates and sizes', 'File dates in Explorer, the downloaded installers\' sizes, and type labels marked with a dotted underline are simulated. Release file sizes are the real ones.'],
  ['COM port', 'The serial port name comes from the simulated USB link (README\'s example is COM7; the manual shows COM5).'],
  ['Arduino libraries', 'The firmware #includes third-party libraries that no V1.1 README or manual step installs. The practice assumes they are installed, so Upload succeeds.'],
  ['Console details', 'Client ids, the UI library\'s own startup message, the traceback layout and the "not recognized" OS messages are simulated or observed OS text. Terminal colours follow a common terminal palette.'],
  ['Stopping (Ctrl+C)', 'The interface\'s own exit lines are shown. Whether they really print depends on the UI library, and cmd may first ask "Terminate batch job (Y/N)?"; neither is documented.'],
  ['Mac', 'The practice laptop runs Windows. The Mac path is in README.txt (STEP 1 and STEP 3).'],
];

/* ------------------------------------------------------------------------------------------------ helpers */

function h(tag, a, ...kids) {
  const el = document.createElement(tag);
  if (a) for (const k in a) {
    const v = a[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
// replaceChildren that skips null / false children (native replaceChildren would print "null")
const put = (el, ...kids) => el.replaceChildren(...kids.flat().filter(k => k != null && k !== false));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pad2 = n => String(n).padStart(2, '0');
const fmtDate = d => { const hr = d.getHours() % 12 || 12; return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${hr}:${pad2(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`; };
const fmtClock = d => { const hr = d.getHours() % 12 || 12; return `${hr}:${pad2(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`; };
const hms = d => `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
const sim = (text, why) => h('span', { class: 'os-sim', title: 'Simulated: ' + why }, text);
const simTag = why => h('div', { class: 'os-simtag', title: why }, 'Simplified \u00b7 not shown in the documents');
// SIMULATED: client ids are generated by the UI library; their format is not documented.
const fakeId = () => Array.from({ length: 8 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('') + '-' + Array.from({ length: 4 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');

/* Generic, unbranded icons (inline SVG). */
const DOC = (inner = '', fill = '#fff') => `<svg viewBox="0 0 32 32"><path d="M7 3h12l7 7v19H7z" fill="${fill}" stroke="#8b929c" stroke-width="1.2" stroke-linejoin="round"/><path d="M19 3v7h7" fill="#e8ebef" stroke="#8b929c" stroke-width="1.2" stroke-linejoin="round"/>${inner}</svg>`;
const ICON = {
  folder: '<svg viewBox="0 0 32 32"><path d="M3 8a2 2 0 0 1 2-2h7l3 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="#e9b949"/><path d="M3 12h26v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="#f7cf62"/></svg>',
  zip: '<svg viewBox="0 0 32 32"><path d="M3 8a2 2 0 0 1 2-2h7l3 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="#e9b949"/><path d="M3 12h26v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="#f7cf62"/><path d="M15 12h3v15h-3z" fill="#5b6574"/><path d="M15 14h3M15 17h3M15 20h3M15 23h3" stroke="#d4d9e0" stroke-width="1.1"/></svg>',
  file: DOC(),
  txt: DOC('<path d="M11 14h11M11 17.5h11M11 21h11M11 24.5h7" stroke="#9aa3ad" stroke-width="1.3"/>'),
  bat: DOC('<rect x="10" y="14" width="13" height="10" rx="1" fill="#eef1f5" stroke="#6b7480"/><circle cx="15" cy="19" r="2.4" fill="none" stroke="#6b7480" stroke-width="1.4"/><circle cx="19.6" cy="21.4" r="1.4" fill="none" stroke="#6b7480" stroke-width="1.1"/>'),
  exe: '<svg viewBox="0 0 32 32"><rect x="4" y="6" width="24" height="20" rx="2" fill="#fff" stroke="#6b7a8c" stroke-width="1.3"/><path d="M4 8a2 2 0 0 1 2-2h20a2 2 0 0 1 2 2v3H4z" fill="#3d7bd9"/><rect x="8" y="14" width="16" height="8" rx="1" fill="#dfe8f6"/></svg>',
  setup: '<svg viewBox="0 0 32 32"><path d="M5 11l11-5 11 5v13l-11 5-11-5z" fill="#d9a35a" stroke="#8a6230" stroke-width="1.1" stroke-linejoin="round"/><path d="M5 11l11 5 11-5M16 16v13" fill="none" stroke="#8a6230" stroke-width="1.1"/><circle cx="23" cy="23" r="5.5" fill="#3d7bd9" stroke="#fff" stroke-width="1.4"/><path d="M23 20v5.5M20.6 23.4l2.4 2.4 2.4-2.4" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  ino: DOC('<circle cx="16.5" cy="20" r="5.5" fill="#1f8a8f"/><path d="M13.6 20h5.8" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>'),
  py: DOC('<rect x="11" y="14" width="11" height="11" rx="2.5" fill="#4b7fc4"/><path d="M14 19.5h5" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>'),
  pdf: DOC('<rect x="9" y="17" width="15" height="7" rx="1.2" fill="#d6463c"/><path d="M11.5 20.5h10" stroke="#fff" stroke-width="1.4"/>'),
  html: DOC('<circle cx="16.5" cy="20" r="5.2" fill="none" stroke="#2f6fde" stroke-width="1.4"/><path d="M11.3 20h10.4M16.5 14.8c-2.6 3-2.6 7.4 0 10.4M16.5 14.8c2.6 3 2.6 7.4 0 10.4" fill="none" stroke="#2f6fde" stroke-width="1.1"/>'),
  json: DOC('<path d="M14 15c-2 0-1.5 2.5-1.5 3.5S11.5 20 11 20c.5 0 1.5.3 1.5 1.5S12 25 14 25M19 15c2 0 1.5 2.5 1.5 3.5S21.5 20 22 20c-.5 0-1.5.3-1.5 1.5S21 25 19 25" fill="none" stroke="#6b7480" stroke-width="1.3"/>'),
  files: '<svg viewBox="0 0 32 32"><path d="M3 8a2 2 0 0 1 2-2h7l3 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="#e9b949"/><path d="M3 12h26v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="#f7cf62"/><path d="M8 18h16" stroke="#e0a83a" stroke-width="1.4"/></svg>',
  browser: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12.5" fill="#2f7be6"/><path d="M3.8 16h24.4M16 3.5c-4.4 4.6-4.4 20.4 0 25M16 3.5c4.4 4.6 4.4 20.4 0 25M6 9.5h20M6 22.5h20" fill="none" stroke="#bfe0ff" stroke-width="1.3"/></svg>',
  terminal: '<svg viewBox="0 0 32 32"><rect x="3" y="5" width="26" height="22" rx="3" fill="#20242c"/><path d="M8 12l5 4-5 4M15 21h8" fill="none" stroke="#e9edf2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  ide: '<svg viewBox="0 0 32 32"><rect x="3" y="3" width="26" height="26" rx="7" fill="#178a90"/><path d="M12 11l-5 5 5 5M20 11l5 5-5 5M17.5 9.5l-3 13" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  notepad: '<svg viewBox="0 0 32 32"><rect x="6" y="4" width="20" height="24" rx="2" fill="#fff" stroke="#6b7a8c" stroke-width="1.3"/><path d="M6 8h20" stroke="#3d7bd9" stroke-width="3"/><path d="M10 13h12M10 17h12M10 21h8" stroke="#9aa3ad" stroke-width="1.3"/></svg>',
  shield: '<svg viewBox="0 0 32 32"><path d="M16 3l11 4v8c0 7-4.6 12-11 14C9.6 27 5 22 5 15V7z" fill="#e8782f"/><path d="M11.5 11.5l9 9M20.5 11.5l-9 9" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  info: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="#2f74d0"/><path d="M16 14v9" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="16" cy="9.5" r="1.9" fill="#fff"/></svg>',
  gear: '<svg viewBox="0 0 32 32"><rect x="4" y="5" width="24" height="22" rx="2" fill="#f4f6f9" stroke="#7d8794" stroke-width="1.3"/><circle cx="14" cy="15" r="4" fill="none" stroke="#6b7480" stroke-width="2"/><circle cx="21" cy="20.5" r="2.5" fill="none" stroke="#6b7480" stroke-width="1.6"/></svg>',
  start: '<svg viewBox="0 0 32 32"><g fill="#e8eef7"><circle cx="9" cy="9" r="2.6"/><circle cx="16" cy="9" r="2.6"/><circle cx="23" cy="9" r="2.6"/><circle cx="9" cy="16" r="2.6"/><circle cx="16" cy="16" r="2.6"/><circle cx="23" cy="16" r="2.6"/><circle cx="9" cy="23" r="2.6"/><circle cx="16" cy="23" r="2.6"/><circle cx="23" cy="23" r="2.6"/></g></svg>',
  shortcut: '<svg viewBox="0 0 32 32"><rect x="3" y="19" width="10" height="10" rx="1.5" fill="#fff" stroke="#6b7480"/><path d="M6 26l4.5-4.5M7 21.5h3.5V25" fill="none" stroke="#2f6fde" stroke-width="1.5" stroke-linecap="round"/></svg>',
  usb: '<svg viewBox="0 0 24 24"><path d="M12 3v15M12 3l-2 3h4zM12 13l-4-2.5V8M12 15l4-2.5V10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="19.5" r="1.8" fill="currentColor"/><rect x="6.8" y="6.4" width="2.4" height="2.4" fill="currentColor"/><circle cx="16" cy="9" r="1.3" fill="currentColor"/></svg>',
};
const ic = (name, cls = 'os-ic') => h('span', { class: cls, html: ICON[name] || ICON.file, 'aria-hidden': 'true' });
const SVG = {   // small line icons for toolbars
  back: '<svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  fwd: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  reload: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></svg>',
  cut: '<svg viewBox="0 0 24 24"><circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M8 15L18 4M16 15L6 4"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  paste: '<svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9z"/></svg>',
  rename: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="10" rx="2"/><path d="M14 4v16M12 4h4M12 20h4"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M14 5l6 5-6 5V12c-5 0-8 2-10 6 0-6 3-10 10-10z"/></svg>',
  del: '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  sort: '<svg viewBox="0 0 24 24"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/></svg>',
  view: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  dots: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>',
  extract: '<svg viewBox="0 0 24 24"><path d="M4 7h16v13H4zM9 4h6v3M12 10v7M9 14l3 3 3-3"/></svg>',
  open: '<svg viewBox="0 0 24 24"><path d="M3 7h7l2 2h9v10H3z"/></svg>',
  openwith: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 12h6M12 9v6"/></svg>',
  tab: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h8V6"/></svg>',
  win: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M9 4h6l-1 6 4 3H6l4-3zM12 13v8"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 4l2.5 5 5.5.8-4 3.9.9 5.5L12 16.6 7.1 19.2l.9-5.5-4-3.9 5.5-.8z"/></svg>',
  zip: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 4v10M10 6h4M10 9h4M10 12h4"/></svg>',
  path: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 12h10"/></svg>',
  wrench: '<svg viewBox="0 0 24 24"><path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5L16 12l-4-4z"/></svg>',
  more: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 12h8M14 9l3 3-3 3"/></svg>',
  admin: '<svg viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/></svg>',
  notepad: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  location: '<svg viewBox="0 0 24 24"><path d="M3 7h7l2 2h9v10H3z"/><path d="M12 13h5"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 4v12M7 11l5 5 5-5M5 20h14"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg>',
  desk: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M3 13h18M9 20h6"/></svg>',
  docs: '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 15.5h6"/></svg>',
  music: '<svg viewBox="0 0 24 24"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>',
  video: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="1.5"/><path d="M16 10l5-3v10l-5-3"/></svg>',
  gallery: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 16l5-5 5 5 3-3 5 5"/></svg>',
  pc: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/></svg>',
  net: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c-3 3-3 14 0 17M12 3.5c3 3 3 14 0 17"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  chevd: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  verify: '<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6"/></svg>',
  debug: '<svg viewBox="0 0 24 24"><path d="M8 5l10 7-10 7z"/><path d="M5 5v14"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20h4"/></svg>',
  panel: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 14h18"/></svg>',
  library: '<svg viewBox="0 0 24 24"><path d="M5 4v16M9 4v16M13 5l4 15M19 20H4"/></svg>',
  board: '<svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="1.5"/><path d="M8 6V4M12 6V4M16 6V4M8 18v2M12 18v2M16 18v2"/></svg>',
  monitor: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/></svg>',
  plot: '<svg viewBox="0 0 24 24"><path d="M4 18l5-6 4 3 7-9"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  min: '<svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg>',
  max: '<svg viewBox="0 0 24 24"><rect x="6.5" y="6.5" width="11" height="11" rx="1"/></svg>',
  wifi: '<svg viewBox="0 0 24 24"><path d="M3 9.5a13 13 0 0 1 18 0M6 13a8.5 8.5 0 0 1 12 0M9 16.5a4 4 0 0 1 6 0"/><circle cx="12" cy="19.5" r="1" /></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M4 10h4l5-4v12l-5-4H4zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/></svg>',
};
const si = (name, cls = 'os-si') => h('span', { class: cls, html: SVG[name] || '', 'aria-hidden': 'true' });

/* Homography: maps a client (viewport) point to the desktop's own 1440 x 900 coordinates, whatever CSS transform
   (matrix3d on the 3D laptop, scale in flat mode, none) sits on an ancestor. Four zero-size probes at the corners. */
function sq2quad(p) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  let g = 0, hh = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) { const den = dx1 * dy2 - dx2 * dy1 || 1e-9; g = (sx * dy2 - dx2 * sy) / den; hh = (dx1 * sy - sx * dy1) / den; }
  return [x1 - x0 + g * x1, x3 - x0 + hh * x3, x0, y1 - y0 + g * y1, y3 - y0 + hh * y3, y0, g, hh, 1];
}
function inv3(m) {
  const [a, b, c, d, e, f, g, hh, i] = m;
  const A = e * i - f * hh, B = -(d * i - f * g), C = d * hh - e * g, det = a * A + b * B + c * C || 1e-12;
  return [A / det, -(b * i - c * hh) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * hh - b * g) / det, (a * e - b * d) / det];
}

/* ================================================================================================ createDesktop */

export function createDesktop(root, opts = {}) {
  const { bus, fw, link, mountInterface, store } = opts;
  const emit = (type, data) => { try { bus?.emit?.(type, data); } catch (e) { console.error(e); } };
  const ports = () => { try { return (link?.listPorts?.() || []).filter(p => p && p.device); } catch (e) { return []; } };

  /* ---- timers (cleared on preset / destroy) */
  const timers = new Set();
  const later = (ms, fn) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
  const every = (ms, fn) => { const id = setInterval(fn, ms); timers.add(id); return id; };
  const stopTimer = id => { clearTimeout(id); clearInterval(id); timers.delete(id); };
  const clearTimers = () => { for (const id of timers) { clearTimeout(id); clearInterval(id); } timers.clear(); };

  /* ---- state */
  let S;
  const fresh = () => ({
    t0: new Date(),            // SIMULATED: the practice start stands in for when the zip was downloaded
    pyDownloaded: false, pyDlAt: null, pythonInstalled: false, pythonPath: false,
    ideDownloaded: false, ideDlAt: null, ideMsi: false, ideInstalled: false,
    extracted: false, extractedAt: null, packagesInstalled: false,
    sketchFolder: false, sketchAt: null, firmwareUploaded: false,
    shortcut: false, askInstall: true, installerOk: false,
    interfaceRunning: false, serverUp: false,
  });
  S = fresh();

  /* ---- DOM skeleton */
  root.classList.add('pm-os-host');
  const el = h('div', { class: 'pm-os', tabindex: '-1' });
  const wall = h('div', { class: 'os-wall' }, h('div', { class: 'os-wall-a' }), h('div', { class: 'os-wall-b' }), h('div', { class: 'os-wall-c' }));
  const iconsEl = h('div', { class: 'os-icons' });
  const layer = h('div', { class: 'os-layer' });
  const taskbar = h('div', { class: 'os-taskbar' });
  const menus = h('div', { class: 'os-menus' });
  const hintBox = h('div', { class: 'os-hint', role: 'status', 'aria-live': 'polite' });
  const park = h('div', { class: 'os-park', 'aria-hidden': 'true' });
  const probes = [0, 1, 2, 3].map(i => h('i', { class: 'os-probe os-probe' + i }));
  el.append(wall, iconsEl, layer, taskbar, menus, hintBox, park, ...probes);
  root.append(el);

  const W = () => el.offsetWidth || 1440, H = () => el.offsetHeight || 900;
  const TB_H = 48;
  function localMatrix() {
    const pts = probes.map(p => { const r = p.getBoundingClientRect(); return [r.left, r.top]; });
    return inv3(sq2quad(pts));
  }
  function toLocal(M, cx, cy) {
    const u = M[0] * cx + M[1] * cy + M[2], v = M[3] * cx + M[4] * cy + M[5], w = M[6] * cx + M[7] * cy + M[8];
    return { x: (u / w) * W(), y: (v / w) * H() };
  }
  const evLocal = e => toLocal(localMatrix(), e.clientX, e.clientY);

  /* ---------------------------------------------------------------------------------------- window manager */
  const wins = [];
  let Z = 10, wid = 0, active = null, cascade = 0;

  function openWin(o) {
    const w = { id: o.id || 'w' + (++wid), app: o.app, title: o.title, icon: o.icon || 'exe', dialog: !!o.dialog, min: false, max: false,
      onClose: o.onClose, owner: o.modalFor || null, pinnedApp: o.pinnedApp || o.app, data: {} };
    const ww = Math.min(o.w || 900, W()), wh = Math.min(o.h || 560, H() - TB_H);
    let x = o.x, y = o.y;
    if (x == null) {
      const base = o.modalFor && !o.modalFor.max ? { x: o.modalFor.x + (o.modalFor.w - ww) / 2, y: o.modalFor.y + Math.max(40, (o.modalFor.h - wh) / 2) }
        : { x: (W() - ww) / 2 + (o.dialog ? 0 : (cascade % 5) * 26 - 52), y: (H() - TB_H - wh) / 2 + (o.dialog ? 0 : (cascade % 5) * 22 - 44) };
      if (!o.dialog) cascade++;
      x = base.x; y = base.y;
    }
    Object.assign(w, { x: Math.round(Math.max(0, Math.min(x, W() - ww))), y: Math.round(Math.max(0, Math.min(y, H() - TB_H - wh))), w: ww, h: wh });
    w.el = h('div', { class: 'os-win' + (w.dialog ? ' os-dlg' : '') + (o.cls ? ' ' + o.cls : ''), role: 'dialog', 'aria-label': o.title });
    const tb = h('div', { class: 'os-tb' });
    w.titleEl = h('span', { class: 'os-tb-t' }, o.title);
    tb.append(...(o.titleContent ? [o.titleContent] : [ic(w.icon, 'os-tb-i'), w.titleEl]));
    tb.append(h('span', { class: 'os-tb-sp' }));
    if (!w.dialog) {
      tb.append(h('button', { class: 'os-tbb', 'aria-label': 'Minimise', onclick: e => { e.stopPropagation(); minimize(w); } }, si('min')));
      tb.append(h('button', { class: 'os-tbb' + (o.noMax ? ' os-dis' : ''), 'aria-label': 'Maximise', onclick: e => { e.stopPropagation(); if (!o.noMax) toggleMax(w); } }, si('max')));
    }
    tb.append(h('button', { class: 'os-tbb os-tbx', 'aria-label': 'Close', onclick: e => { e.stopPropagation(); (o.onCloseClick || (() => closeWin(w)))(); } }, si('close')));
    w.tb = tb;
    w.body = h('div', { class: 'os-wb' });
    w.el.append(tb, w.body);
    tb.addEventListener('pointerdown', e => startDrag(e, w));
    if (!w.dialog && !o.noMax) tb.addEventListener('dblclick', e => { if (!e.target.closest('.os-tbb, .os-ctl')) toggleMax(w); });
    w.el.addEventListener('pointerdown', () => focusWin(w), true);
    layer.append(w.el);
    wins.push(w);
    if (w.owner) { w.owner.el.classList.add('os-blocked'); w.owner.blockers = (w.owner.blockers || 0) + 1; }
    applyGeom(w);
    if (o.max) toggleMax(w, true);
    focusWin(w);
    renderTaskbar();
    if (!w.dialog) emit('os:window', { app: w.app, open: true });
    return w;
  }
  function applyGeom(w) {
    if (w.max) { Object.assign(w.el.style, { left: '0px', top: '0px', width: W() + 'px', height: (H() - TB_H) + 'px' }); w.el.classList.add('os-max'); }
    else { Object.assign(w.el.style, { left: w.x + 'px', top: w.y + 'px', width: w.w + 'px', height: w.h + 'px' }); w.el.classList.remove('os-max'); }
  }
  function focusWin(w) {
    if (!w || !wins.includes(w)) return;
    // a window with an open modal dialog passes focus to that dialog
    const dlg = wins.find(d => d.owner === w);
    if (dlg && dlg !== w) { w.el.style.zIndex = ++Z; focusWin(dlg); return; }
    w.min = false; w.el.classList.remove('os-minimized');
    if (w.owner) { w.owner.min = false; w.owner.el.classList.remove('os-minimized'); w.owner.el.style.zIndex = ++Z; }
    w.el.style.zIndex = ++Z;
    if (active !== w) { active?.el.classList.remove('os-active'); active = w; w.el.classList.add('os-active'); }
    renderTaskbar();
  }
  function topWin() { let best = null; for (const w of wins) if (!w.min && (!best || +w.el.style.zIndex > +best.el.style.zIndex)) best = w; return best; }
  function minimize(w) {
    w.min = true; w.el.classList.add('os-minimized');
    for (const d of wins) if (d.owner === w) { d.min = true; d.el.classList.add('os-minimized'); }
    if (active === w) { w.el.classList.remove('os-active'); active = null; const t = topWin(); if (t) focusWin(t); }
    renderTaskbar();
  }
  function toggleMax(w, force) { w.max = force ?? !w.max; applyGeom(w); w.onResize?.(); }
  function closeWin(w) {
    if (!wins.includes(w)) return;
    for (const d of wins.filter(d => d.owner === w)) closeWin(d);
    try { w.onClose?.(); } catch (e) { console.error(e); }
    w.el.remove();
    wins.splice(wins.indexOf(w), 1);
    if (w.owner && wins.includes(w.owner)) { w.owner.blockers--; if (!w.owner.blockers) w.owner.el.classList.remove('os-blocked'); }
    if (active === w) { active = null; const t = (w.owner && wins.includes(w.owner)) ? w.owner : topWin(); if (t) focusWin(t); }
    closeMenus();
    renderTaskbar();
    if (!w.dialog) emit('os:window', { app: w.app, open: false });
  }
  function startDrag(e, w) {
    if (e.button !== 0 || e.target.closest('.os-tbb, .os-ctl')) return;
    closeMenus();
    if (w.max) return;
    const M = localMatrix(), p0 = toLocal(M, e.clientX, e.clientY), x0 = w.x, y0 = w.y, tb = w.tb;
    try { tb.setPointerCapture(e.pointerId); } catch (_) { /* not capturable */ }
    const mv = ev => {
      const p = toLocal(M, ev.clientX, ev.clientY);
      w.x = Math.round(Math.max(120 - w.w, Math.min(W() - 120, x0 + p.x - p0.x)));
      w.y = Math.round(Math.max(0, Math.min(H() - TB_H - 34, y0 + p.y - p0.y)));
      applyGeom(w);
    };
    const up = () => { tb.removeEventListener('pointermove', mv); tb.removeEventListener('pointerup', up); tb.removeEventListener('pointercancel', up); };
    tb.addEventListener('pointermove', mv); tb.addEventListener('pointerup', up); tb.addEventListener('pointercancel', up);
  }
  const winsOf = app => wins.filter(w => w.app === app);
  const findWin = pred => wins.find(pred);

  /* ---------------------------------------------------------------------------------------- menus, hints */
  let openMenus = [];
  function closeMenus() { for (const m of openMenus) m.remove(); openMenus = []; for (const f of menuClosers.splice(0)) f(); }
  const menuClosers = [];
  el.addEventListener('pointerdown', e => {
    if (!e.target.closest('.os-cm, .os-pop, [data-menu-anchor]')) closeMenus();
    if (!e.target.closest('.os-dicon')) for (const d of iconsEl.querySelectorAll('.os-sel')) d.classList.remove('os-sel');
  }, true);

  /* items: { label, icon (SVG key), key, sub: [...], act, sep, g, disabled } ; row: [{label, icon, act}] icon row on top */
  function showMenu(items, x, y, { row, classic, parentMenu } = {}) {
    const m = h('div', { class: 'os-cm' + (classic ? ' os-cm-classic' : ''), role: 'menu' });
    if (row) m.append(h('div', { class: 'os-cm-row' }, row.map(r => h('button', { class: 'os-cm-rb', role: 'menuitem', onclick: () => { closeMenus(); r.act?.(); } }, si(r.icon), h('span', null, r.label)))));
    for (const it of items) {
      if (it.sep) { m.append(h('div', { class: 'os-cm-sep' })); continue; }
      const b = h('button', { class: 'os-cm-i' + (it.disabled ? ' os-dis' : '') + (it.bold ? ' os-b' : ''), role: 'menuitem', 'data-g': it.g || null },
        classic ? null : (it.icon ? si(it.icon, 'os-cm-ic') : h('span', { class: 'os-cm-ic' })),
        h('span', { class: 'os-cm-l' }, it.label),
        it.key ? h('span', { class: 'os-cm-k' }, it.key) : null,
        it.sub ? si('chev', 'os-cm-ch') : null);
      if (it.sub) {
        const openSub = () => {
          if (openMenus.some(s => s.dataset.parent === m.dataset.id && s.dataset.from === it.label)) return;
          for (const s of openMenus.filter(s => s.dataset.parent === m.dataset.id)) { s.remove(); openMenus.splice(openMenus.indexOf(s), 1); }
          const bx = m.offsetLeft + m.offsetWidth - 4, by = m.offsetTop + b.offsetTop - 4;
          const sm = showMenu(it.sub, bx, by, { classic, parentMenu: m });
          sm.dataset.from = it.label;
          sm.dataset.parent = m.dataset.id;
        };
        b.addEventListener('pointerenter', openSub);
        b.addEventListener('click', openSub);
      } else {
        b.addEventListener('pointerenter', () => { for (const s of openMenus.filter(s => s.dataset.parent === m.dataset.id)) { s.remove(); openMenus.splice(openMenus.indexOf(s), 1); } });
        b.addEventListener('click', () => { if (it.disabled) return; closeMenus(); it.act?.(); });
      }
      m.append(b);
    }
    m.dataset.id = 'm' + (++wid);
    menus.append(m);
    openMenus.push(m);
    const mw = m.offsetWidth, mh = m.offsetHeight;
    let nx = x, ny = y;
    if (nx + mw > W() - 4) nx = parentMenu ? parentMenu.offsetLeft - mw + 4 : W() - mw - 4;
    if (ny + mh > H() - TB_H - 4) ny = Math.max(4, H() - TB_H - mh - 4);
    m.style.left = Math.max(4, nx) + 'px'; m.style.top = Math.max(4, ny) + 'px';
    return m;
  }
  // Anchored popover under an element (dropdowns). anchor: element inside .pm-os
  function anchorPos(anchor) {
    let x = 0, y = 0, n = anchor;
    while (n && n !== el) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    // offsetParent chain does not include scroll offsets of scrolled containers
    let p = anchor.parentElement;
    while (p && p !== el) { x -= p.scrollLeft || 0; y -= p.scrollTop || 0; p = p.parentElement; }
    return { x, y, w: anchor.offsetWidth, h: anchor.offsetHeight };
  }

  let hintTimer = null;
  function hint(text, ms = 7000) {
    hintBox.replaceChildren(h('div', { class: 'os-hint-k' }, 'Practice note'), h('div', { class: 'os-hint-t' }, text), h('button', { class: 'os-hint-x', 'aria-label': 'Dismiss', onclick: () => hintBox.classList.remove('os-on') }, si('close')));
    hintBox.classList.add('os-on');
    if (hintTimer) stopTimer(hintTimer);
    hintTimer = later(ms, () => hintBox.classList.remove('os-on'));
    emit('os:hint', { text });
  }
  const H_ZIP = 'README.txt: "\u274c DO NOT run files directly from inside the zip file!" Right-click the zip \u2192 "Extract All..." first.';
  const H_MAC = 'This is the Mac launcher. The practice laptop runs Windows: README.txt STEP 1 / STEP 3 name Windows_Install_OpenEvo.bat and Windows_Run_OpenEvo.bat.';
  const H_WINONLY = 'The practice laptop runs Windows; the Mac steps are in README.txt.';

  /* ---------------------------------------------------------------------------------------- taskbar, desktop */
  const clockEl = h('div', { class: 'os-clock' });
  function tickClock() { const d = new Date(); clockEl.replaceChildren(h('div', null, fmtClock(d)), h('div', null, `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`)); }
  tickClock();
  const clockId = setInterval(tickClock, 10000);

  const PINNED_APPS = () => [
    { app: 'files', title: 'Files', icon: 'files', open: () => openExplorer(DL), g: 'tb-files' },
    { app: 'browser', title: 'Browser', icon: 'browser', open: () => openBrowser(), g: 'tb-browser' },
    { app: 'cmd', title: 'Command Prompt', icon: 'terminal', open: () => openCmd() },
    S.ideInstalled ? { app: 'ide', title: 'Arduino IDE', icon: 'ide', open: () => openIde(), g: 'tb-ide' } : null,
  ].filter(Boolean);

  function renderTaskbar() {
    const pinned = PINNED_APPS();
    const start = h('button', { class: 'os-tk os-tk-start', 'aria-label': 'Start', 'data-menu-anchor': '', onclick: () => toggleStart() }, ic('start', 'os-tk-i'));
    const items = [start];
    for (const p of pinned) {
      const ws = winsOf(p.app);
      const isActive = active && active.app === p.app && !active.min;
      items.push(h('button', { class: 'os-tk' + (ws.length ? ' os-run' : '') + (isActive ? ' os-on' : ''), title: p.title, 'aria-label': p.title, 'data-g': p.g || null,
        onclick: () => { if (!ws.length) p.open(); else if (isActive) minimize(active); else focusWin(ws[ws.length - 1]); } }, ic(p.icon, 'os-tk-i')));
    }
    for (const w of wins) {
      if (w.dialog || pinned.some(p => p.app === w.app)) continue;
      const isActive = active === w && !w.min;
      items.push(h('button', { class: 'os-tk os-run' + (isActive ? ' os-on' : ''), title: w.title, 'aria-label': w.title,
        onclick: () => { if (isActive) minimize(w); else focusWin(w); } }, ic(w.icon, 'os-tk-i')));
    }
    const simBtn = h('button', { class: 'os-tray-sim', 'data-menu-anchor': '', title: 'Values and screens in this practice that are not in the documents', onclick: () => toggleSimPop() }, ic('info', 'os-tray-i'), 'Simulated');
    taskbar.replaceChildren(h('div', { class: 'os-tk-l' }, items), h('div', { class: 'os-tray' }, simBtn, si('wifi', 'os-tray-s'), si('vol', 'os-tray-s'), clockEl));
  }
  function toggleStart() {
    if (menus.querySelector('.os-start')) { closeMenus(); return; }
    closeMenus();
    const apps = [...PINNED_APPS()];
    const pop = h('div', { class: 'os-pop os-start' },
      h('div', { class: 'os-start-h' }, 'Apps'),
      h('div', { class: 'os-start-g' }, apps.map(a => h('button', { class: 'os-start-a', onclick: () => { closeMenus(); a.open(); } }, ic(a.icon, 'os-start-i'), h('span', null, a.title)))),
      h('div', { class: 'os-start-f' }, h('span', { class: 'os-start-u' }, 'User')));
    menus.append(pop); openMenus.push(pop);
  }
  function toggleSimPop() {
    if (menus.querySelector('.os-simpop')) { closeMenus(); return; }
    closeMenus();
    const pop = h('div', { class: 'os-pop os-simpop' },
      h('div', { class: 'os-simpop-h' }, 'Simulated in this practice'),
      h('div', { class: 'os-simpop-s' }, 'Everything OpenEvo prints is copied from the V1.1 files. These parts are not in any document:'),
      h('div', { class: 'os-simpop-l' }, SIM_LIST.map(([k, v]) => h('div', { class: 'os-simpop-r' }, h('b', null, k), h('span', null, v)))));
    menus.append(pop); openMenus.push(pop);
  }

  function renderIcons() {
    const list = [
      { id: 'files', label: 'Files', icon: 'files', open: () => openExplorer(DL), g: 'di-files' },
      { id: 'browser', label: 'Browser', icon: 'browser', open: () => openBrowser(), g: 'di-browser' },
      { id: 'cmd', label: 'Command Prompt', icon: 'terminal', open: () => openCmd() },
      S.ideInstalled ? { id: 'ide', label: 'Arduino IDE', icon: 'ide', open: () => openIde(), g: 'di-ide' } : null,
      S.shortcut ? { id: 'sc', label: SHORTCUT, icon: 'bat', open: () => openEntry({ kind: 'batRun', name: WIN_RUN, path: REL + '\\' + WIN_RUN, viaShortcut: true }), sc: true, g: 'di-shortcut',
        menu: (x, y) => showMenu(fileMenuItems({ kind: 'shortcut', name: SHORTCUT, path: DESKTOP + '\\' + SHORTCUT + '.lnk' }), x, y, { row: iconRow() }) } : null,
    ].filter(Boolean);
    iconsEl.replaceChildren(...list.map((d, i) => {
      const b = h('button', { class: 'os-dicon', style: `top:${12 + i * 92}px`, 'data-g': d.g || null, title: d.label },
        h('span', { class: 'os-dicon-i' }, ic(d.icon, 'os-ic'), d.sc ? ic('shortcut', 'os-ic os-ic-sc') : null),
        h('span', { class: 'os-dicon-l' }, d.label));
      b.addEventListener('click', () => { for (const o of iconsEl.querySelectorAll('.os-sel')) o.classList.remove('os-sel'); b.classList.add('os-sel'); });
      b.addEventListener('dblclick', () => { b.classList.remove('os-sel'); d.open(); });
      b.addEventListener('keydown', e => { if (e.key === 'Enter') d.open(); });
      if (d.menu) b.addEventListener('contextmenu', e => { e.preventDefault(); b.classList.add('os-sel'); const p = evLocal(e); d.menu(p.x, p.y); });
      return b;
    }));
  }
  const refreshDesktop = () => { renderIcons(); renderTaskbar(); refreshExplorers(); };

  el.addEventListener('contextmenu', e => { if (!e.target.closest('.os-page')) e.preventDefault(); });
  el.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeMenus();
    const t = active;
    if (t?.onKey && !e.defaultPrevented) t.onKey(e);
  });

  /* ---------------------------------------------------------------------------------------- virtual file system */
  const dirName = p => p.split('\\').pop();
  const parentOf = p => { const i = p.lastIndexOf('\\'); return i > 2 ? p.slice(0, i) : null; };
  const hasCfg = () => { try { return !!(store?.get?.('oevo_config.json', null)); } catch (e) { return false; } };
  const QUICK = ['Desktop', 'Downloads', 'Documents', 'Pictures', 'Music', 'Videos'];

  function listDir(path) {
    const D = (name, p, date, extra = {}) => ({ name, show: name, isDir: true, type: 'File folder', size: '', date, icon: 'folder', kind: 'dir', path: p, ...extra });
    if (path === 'Home' || path === 'This PC') return QUICK.map(q => D(q, USER + '\\' + q, null));
    if (path === 'Gallery' || path === 'Network') return [];
    if (path === DL) {
      const L = [{ name: ZIP, show: ZIP.replace(/\.zip$/, ''), type: 'Compressed (zipped) Folder', size: '69,880 KB', date: S.t0, icon: 'zip', kind: 'zip', path: DL + '\\' + ZIP, group: 'Today', simDate: true }];
      // SIMULATED: 29,688 KB is derived from the 30.4 MB the manual's listing shows (MAN p2 panel 2-D), +/- 50 KB
      if (S.pyDownloaded) L.push({ name: PY_EXE, show: PY_EXE.replace(/\.exe$/, ''), type: 'Application', size: '29,688 KB', simSize: true, date: S.pyDlAt, icon: 'setup', kind: 'pyInstaller', path: DL + '\\' + PY_EXE, group: 'Today' });
      if (S.ideDownloaded) { const n = S.ideMsi ? IDE_MSI : IDE_EXE; L.push({ name: n, show: n.replace(/\.(exe|msi)$/, ''), type: S.ideMsi ? 'Windows Installer Package' : 'Application', size: '\u2013', simSize: true, simName: true, date: S.ideDlAt, icon: 'setup', kind: 'ideInstaller', path: DL + '\\' + n, group: 'Today' }); }
      if (S.extracted) L.push(D(XDIR, XPATH, S.extractedAt, { group: 'Today' }));
      return L.sort((a, b) => (b.date || 0) - (a.date || 0));
    }
    if (path === XPATH) return S.extracted ? [D(TOP, REL, TOP_DATE, { simDate: true })] : null;
    if (path === REL) {
      if (!S.extracted) return null;
      const L = REL_FILES.filter(f => !(f.name === INO && S.sketchFolder)).map(f => fileEntry(f, REL));
      if (hasCfg()) L.push({ name: 'oevo_config.json', show: 'oevo_config', type: 'JSON File', simType: true, size: '1 KB', simSize: true, date: new Date(), icon: 'json', kind: 'json', path: REL + '\\oevo_config.json' });
      if (S.sketchFolder) L.push(D(SKETCH, SKETCH_DIR, S.sketchAt));   // MAN p5: the new folder is the last row
      return L;
    }
    if (path === SKETCH_DIR) return S.sketchFolder ? [fileEntry(REL_FILES.find(f => f.name === INO), SKETCH_DIR)] : null;
    if (path === DESKTOP) return S.shortcut ? [{ name: SHORTCUT + '.lnk', show: SHORTCUT, type: 'Shortcut', size: '2 KB', simSize: true, date: S.shortcutAt, icon: 'bat', sc: true, kind: 'shortcut', path: DESKTOP + '\\' + SHORTCUT + '.lnk' }] : [];
    if (QUICK.some(q => path === USER + '\\' + q)) return [];
    if (path === 'zip:' + DL + '\\' + ZIP) return [D(TOP, 'zip:' + TOP, TOP_DATE, { inZip: true, type: 'File folder', simDate: true })];
    if (path === 'zip:' + TOP) return [...REL_FILES, ZIP_ICON_ENTRY].map(f => ({ ...fileEntry(f, path), inZip: true }));
    return null;
  }
  function fileEntry(f, dir) {
    // .ino / .py show the generic file icon until the app that opens them is installed (SIMULATED, like the "PY File" label)
    return { name: f.name, show: f.show || f.name, type: typeof f.type === 'function' ? f.type(S) : f.type, size: f.size, date: REL_DATE, simDate: true,
      icon: (f.kind === 'ino' && !S.ideInstalled) || (f.kind === 'py' && !S.pythonInstalled) ? 'file' : f.icon, kind: f.kind, path: dir + '\\' + f.name,
      simType: typeof f.simType === 'function' ? f.simType(S) : f.simType };
  }
  const label = p => p.startsWith('zip:') ? (p.endsWith('.zip') ? ZIP.replace(/\.zip$/, '') : TOP) : (QUICK.includes(dirName(p)) || p.includes('\\') ? dirName(p) : p);
  function crumbs(p) {
    if (p.startsWith('zip:')) { const z = [['Downloads', DL], [ZIP.replace(/\.zip$/, ''), 'zip:' + DL + '\\' + ZIP]]; return p.endsWith('.zip') ? z : [...z, [TOP, p]]; }
    if (!p.includes('\\')) return [[p, p]];
    const rel = p.slice(USER.length + 1).split('\\');
    return rel.map((seg, i) => [seg, USER + '\\' + rel.slice(0, i + 1).join('\\')]);
  }

  /* ---------------------------------------------------------------------------------------- Explorer */
  const explorers = new Set();
  function refreshExplorers() { for (const ex of explorers) ex.render(); }

  function openExplorer(path = DL) {
    // MAN p3: the file manager's title bar is a tab ("Downloads" with x) followed by "+"
    const tabT = h('span', { class: 'os-ex-tabt' }, label(path)), tabI = h('span', { class: 'os-ex-tabi' });
    let w = null;
    const tabs = h('div', { class: 'os-ex-tabs' },
      h('div', { class: 'os-ex-tab os-ctl' }, tabI, tabT, h('button', { class: 'os-ex-tabx os-ctl', 'aria-label': 'Close tab', onclick: e => { e.stopPropagation(); closeWin(w); } }, si('close'))),
      h('span', { class: 'os-ex-tplus' }, si('plus')));
    w = openWin({ app: 'files', title: label(path), icon: 'folder', w: 1010, h: 600, cls: 'os-ex-win', titleContent: tabs });
    w.titleEl = tabT;
    const ex = { w, path, hist: [path], hi: 0, sel: null };
    const addr = h('div', { class: 'os-ex-addr' });
    const searchBox = h('div', { class: 'os-ex-search' }, si('search'), h('span', null, 'Search'));
    const bBack = h('button', { class: 'os-ib', 'aria-label': 'Back', onclick: () => go(-1) }, si('back'));
    const bFwd = h('button', { class: 'os-ib', 'aria-label': 'Forward', onclick: () => go(1) }, si('fwd'));
    const bUp = h('button', { class: 'os-ib', 'aria-label': 'Up', onclick: () => { const p = ex.path.startsWith('zip:') ? (ex.path.endsWith('.zip') ? DL : 'zip:' + DL + '\\' + ZIP) : parentOf(ex.path); if (p && p.length > USER.length) nav(p); } }, si('up'));
    const bar = h('div', { class: 'os-ex-bar' }, bBack, bFwd, bUp, h('button', { class: 'os-ib', 'aria-label': 'Refresh', onclick: () => ex.render() }, si('reload')), addr, searchBox);
    const extractBtn = h('button', { class: 'os-cb os-cb-x', 'data-g': 'cmd-extract', onclick: () => { if (ex.sel?.kind === 'zip') extractDialog(w); } }, si('extract'), h('span', null, 'Extract all'));
    const cmd = h('div', { class: 'os-ex-cmd' },
      h('button', { class: 'os-cb' }, si('plus'), h('span', null, 'New'), si('chevd', 'os-si os-si-s')),
      h('span', { class: 'os-cb-sep' }),
      ...['cut', 'copy', 'paste', 'rename', 'share', 'del'].map(k => h('button', { class: 'os-cb os-cb-i', 'aria-label': k }, si(k))),
      h('span', { class: 'os-cb-sep' }),
      h('button', { class: 'os-cb' }, si('sort'), h('span', null, 'Sort'), si('chevd', 'os-si os-si-s')),
      h('button', { class: 'os-cb' }, si('view'), h('span', null, 'View'), si('chevd', 'os-si os-si-s')),
      extractBtn,
      h('button', { class: 'os-cb os-cb-i', 'aria-label': 'More' }, si('dots')));
    const NAV = [['Home', 'home', 'Home'], ['Gallery', 'gallery', 'Gallery'], null,
      ['Desktop', 'desk', DESKTOP], ['Downloads', 'down', DL], ['Documents', 'docs', USER + '\\Documents'], ['Pictures', 'gallery', USER + '\\Pictures'],
      ['Music', 'music', USER + '\\Music'], ['Videos', 'video', USER + '\\Videos'], null, ['This PC', 'pc', 'This PC'], ['Network', 'net', 'Network']];
    const navEl = h('div', { class: 'os-ex-nav' }, NAV.map(n => n ? h('button', { class: 'os-ex-nv', 'data-p': n[2], 'data-g': n[0] === 'Downloads' ? 'nav-downloads' : null, onclick: () => nav(n[2]) }, si(n[1]), h('span', null, n[0])) : h('div', { class: 'os-ex-nsep' })));
    const head = h('div', { class: 'os-ex-head' }, h('span', { class: 'os-c-name' }, 'Name'), h('span', { class: 'os-c-date' }, 'Date modified'), h('span', { class: 'os-c-type' }, 'Type'), h('span', { class: 'os-c-size' }, 'Size'));
    const rows = h('div', { class: 'os-ex-rows', tabindex: '0' });
    const banner = h('div', { class: 'os-ex-banner' });
    const listEl = h('div', { class: 'os-ex-list' }, banner, head, rows);
    const status = h('div', { class: 'os-ex-status' });
    w.body.append(h('div', { class: 'os-ex' }, bar, cmd, h('div', { class: 'os-ex-main' }, navEl, listEl), status));
    rows.addEventListener('pointerdown', e => { if (e.target === rows) { ex.sel = null; ex.render(); } });
    rows.addEventListener('contextmenu', e => { if (e.target === rows) e.preventDefault(); });

    function nav(p, push = true) {
      if (listDir(p) == null) { hint('That folder no longer exists.'); return; }
      ex.path = p; ex.sel = null;
      if (push) { ex.hist = ex.hist.slice(0, ex.hi + 1); ex.hist.push(p); ex.hi = ex.hist.length - 1; }
      ex.render();
    }
    function go(d) { const i = ex.hi + d; if (i < 0 || i >= ex.hist.length) return; ex.hi = i; nav(ex.hist[i], false); }
    ex.nav = nav;
    ex.render = () => {
      let L = listDir(ex.path);
      if (L == null) { ex.path = DL; L = listDir(DL); }
      w.title = label(ex.path); w.titleEl.textContent = w.title;
      tabI.replaceChildren(ex.path === DL ? si('down', 'os-si os-ex-tabdl') : ic(ex.path.startsWith('zip:') ? 'zip' : 'folder', 'os-tb-i'));
      bBack.classList.toggle('os-dis', ex.hi <= 0); bFwd.classList.toggle('os-dis', ex.hi >= ex.hist.length - 1);
      addr.replaceChildren(si(ex.path.startsWith('zip:') ? 'zip' : 'pc'), ...crumbs(ex.path).flatMap(([t, p], i) => [si('chev', 'os-si os-si-s'), h('button', { class: 'os-crumb', onclick: () => p && nav(p) }, t)]));
      searchBox.lastChild.textContent = 'Search ' + label(ex.path);
      for (const b of navEl.querySelectorAll('.os-ex-nv')) b.classList.toggle('os-on', b.dataset.p === ex.path);
      extractBtn.style.display = ex.sel?.kind === 'zip' ? '' : 'none';
      banner.replaceChildren();
      banner.style.display = 'none';
      if (ex.path.startsWith('zip:')) {
        banner.style.display = '';
        banner.append(h('b', null, 'Inside the zip file. '), 'README.txt: "\u274c DO NOT run files directly from inside the zip file!" Use "Extract All..." first.');
      }
      rows.replaceChildren();
      if (!L.length) rows.append(h('div', { class: 'os-ex-empty' }, 'This folder is empty.'));
      let group = null;
      for (const f of L) {
        if (f.group && f.group !== group) { group = f.group; rows.append(h('div', { class: 'os-ex-grp' }, si('chevd', 'os-si os-si-s'), f.group)); }
        const r = h('div', { class: 'os-ex-row' + (ex.sel && ex.sel.path === f.path ? ' os-sel' : ''), 'data-g': 'f:' + f.name, role: 'row' },
          h('span', { class: 'os-c-name' }, h('span', { class: 'os-ex-chk' }), h('span', { class: 'os-ex-ri' }, ic(f.icon, 'os-ic'), f.sc ? ic('shortcut', 'os-ic os-ic-sc') : null), h('span', { class: 'os-ex-nm' }, f.simName ? sim(f.show, 'the installer\'s file name is not in the documents') : f.show)),
          h('span', { class: 'os-c-date' }, f.date ? (f.simDate ? sim(fmtDate(f.date), 'how Explorer shows this date is not documented') : fmtDate(f.date)) : ''),
          h('span', { class: 'os-c-type' }, f.simType ? sim(f.type, 'type label not in the documents') : f.type),
          h('span', { class: 'os-c-size' }, f.simSize ? sim(f.size, 'size not in the documents') : f.size));
        if (f.kind === 'zipIcon') r.title = 'Zip entry "Icon" + carriage return (macOS folder-icon marker, 0 bytes). Windows cannot create this name; the practice skips it when extracting (simulated).';
        r.addEventListener('click', () => { ex.sel = f; ex.render(); rows.focus({ preventScroll: true }); });
        r.addEventListener('dblclick', () => openEntry(f, ex));
        r.addEventListener('contextmenu', e => { e.preventDefault(); ex.sel = f; ex.render(); const p = evLocal(e); showMenu(fileMenuItems(f, ex), p.x, p.y, { row: iconRow() }); });
        rows.append(r);
      }
      status.textContent = `${L.length} item${L.length === 1 ? '' : 's'}` + (ex.sel ? `    1 item selected` + (ex.sel.size && !ex.sel.isDir ? '  ' + ex.sel.size : '') : '');
    };
    w.onKey = e => { if (e.key === 'Enter' && ex.sel) openEntry(ex.sel, ex); if (e.key === 'Backspace') go(-1); };
    w.onClose = () => explorers.delete(ex);
    w.ex = ex;
    explorers.add(ex);
    nav(path, false);
    return ex;
  }
  const iconRow = () => [{ label: 'Cut', icon: 'cut' }, { label: 'Copy', icon: 'copy' }, { label: 'Rename', icon: 'rename' }, { label: 'Share', icon: 'share' }, { label: 'Delete', icon: 'del' }];

  // Context menus: item lists follow MAN p3 (zip) and MAN p6 (batch file, shortcut, classic menu). Items the practice
  // does not need do nothing. Menus for other file types are SIMULATED (not in the documents).
  function fileMenuItems(f, ex) {
    const open = { label: 'Open', icon: 'open', key: 'Enter', act: () => openEntry(f, ex), bold: false };
    const more = { label: 'Show more options', icon: 'more', act: () => later(0, () => showClassic(f, ex)) };
    const nop = (label, icon, extra = {}) => ({ label, icon, ...extra });
    if (f.inZip) return [open, nop('Copy as path', 'path', { key: 'Ctrl+Shift+C' }), nop('Properties', 'wrench', { key: 'Alt+Enter' })];
    if (f.kind === 'zip') return [open, nop('Open with', 'openwith', { sub: [nop('Choose another app', '')] }), nop('Open in new tab', 'tab'), nop('Open in new window', 'win'),
      nop('Send to My Phone', 'phone'), nop('Share with', 'share', { sub: [nop('Share', '')] }),
      { label: 'Extract All...', icon: 'extract', g: 'ctx-extract', act: () => extractDialog(ex?.w) },
      nop('Pin to Start', 'pin'), nop('Add to Favorites', 'star'), nop('Compress to...', 'zip', { sub: [nop('ZIP File', '')] }),
      nop('Copy as path', 'path', { key: 'Ctrl+Shift+C' }), nop('Properties', 'wrench', { key: 'Alt+Enter' }), { sep: true }, more];
    if (f.kind === 'batInstall' || f.kind === 'batRun') return [open, nop('Send to My Phone', 'phone'), nop('Share with', 'share', { sub: [nop('Share', '')] }),
      { label: 'Run as administrator', icon: 'admin', act: () => openEntry(f, ex, { admin: true }) },
      nop('Add to Favorites', 'star'), nop('Compress to...', 'zip', { sub: [nop('ZIP File', '')] }), nop('Copy as path', 'path', { key: 'Ctrl+Shift+C' }),
      nop('Properties', 'wrench', { key: 'Alt+Enter' }), { sep: true }, { label: 'Edit in Notepad', icon: 'notepad', act: () => openNotepad(f.name) }, { sep: true }, more];
    if (f.kind === 'shortcut') return [open, nop('Send to My Phone', 'phone'), nop('Share with', 'share', { sub: [nop('Share', '')] }),
      { label: 'Run as administrator', icon: 'admin', act: () => openEntry(f, ex, { admin: true }) }, { label: 'Open file location', icon: 'location', act: () => openExplorer(REL) },
      nop('Add to Favorites', 'star'), nop('Compress to...', 'zip', { sub: [nop('ZIP File', '')] }), nop('Copy as path', 'path', { key: 'Ctrl+Shift+C' }),
      nop('Properties', 'wrench', { key: 'Alt+Enter' }), { sep: true }, { label: 'Edit in Notepad', icon: 'notepad', act: () => openNotepad(WIN_RUN) }, { sep: true }, more];
    if (f.isDir) return [open, nop('Open in new tab', 'tab'), { label: 'Open in new window', icon: 'win', act: () => openExplorer(f.path) }, nop('Pin to Quick access', 'pin'),
      nop('Compress to...', 'zip', { sub: [nop('ZIP File', '')] }), nop('Copy as path', 'path', { key: 'Ctrl+Shift+C' }), nop('Properties', 'wrench', { key: 'Alt+Enter' }), { sep: true }, more];
    return [open, nop('Open with', 'openwith', { sub: [nop('Choose another app', '')] }), nop('Share with', 'share', { sub: [nop('Share', '')] }), nop('Add to Favorites', 'star'),
      nop('Compress to...', 'zip', { sub: [nop('ZIP File', '')] }), nop('Copy as path', 'path', { key: 'Ctrl+Shift+C' }), nop('Properties', 'wrench', { key: 'Alt+Enter' }), { sep: true }, more];
  }
  // MAN p6 middle: the classic menu after "Show more options" (a brand-named antivirus entry is left out, W14)
  function showClassic(f, ex) {
    const isBat = f.kind === 'batInstall' || f.kind === 'batRun';
    const sendTo = [{ label: 'Bluetooth device' }, { label: 'Compressed (zipped) folder' },
      { label: 'Desktop (create shortcut)', g: 'ctx-desktop-shortcut', act: () => createShortcut(f) }, { label: 'Documents' }, { label: 'Mail recipient' }];
    const items = [{ label: 'Open', bold: true, act: () => openEntry(f, ex) },
      isBat ? { label: 'Edit', act: () => openNotepad(f.name) } : null, isBat ? { label: 'Print' } : null,
      isBat ? { label: 'Run as administrator', act: () => openEntry(f, ex, { admin: true }) } : null,
      f.kind === 'zip' ? { label: 'Extract All...', act: () => extractDialog(ex?.w) } : null,
      { label: 'Add to Favorites' },
      { sep: true }, { label: 'Give access to', sub: [{ label: 'Specific people...' }] }, { label: 'Copy as path' }, { label: 'Share' }, { label: 'Restore previous versions' },
      { sep: true }, { label: 'Send to', g: 'ctx-sendto', sub: sendTo }, { sep: true }, { label: 'Cut' }, { label: 'Copy' }, { sep: true },
      { label: 'Create shortcut' }, { label: 'Delete' }, { label: 'Rename' }, { sep: true }, { label: 'Properties' }].filter(Boolean);
    const anchor = ex?.w ? anchorPos(ex.w.el.querySelector('.os-ex-row.os-sel') || ex.w.el) : { x: 300, y: 200, w: 0, h: 0 };
    showMenu(items, anchor.x + 150, anchor.y + 8, { classic: true });
  }
  function createShortcut(f) {
    if (f.kind !== 'batRun') { hint('MAN p6 makes the desktop shortcut for Windows_Run_OpenEvo (optional step).'); if (f.kind !== 'batInstall') return; }
    if (f.kind === 'batInstall') return;
    S.shortcut = true; S.shortcutAt = new Date();
    refreshDesktop();
    emit('os:shortcutCreated', { name: SHORTCUT });
  }

  /* open a file or folder by double-click / Enter / "Open" */
  function openEntry(f, ex, { admin } = {}) {
    if (f.isDir) {
      if (f.inZip) { ex ? ex.nav(f.path) : openExplorer(f.path); return; }
      ex ? ex.nav(f.path) : openExplorer(f.path); return;
    }
    if (f.inZip) { hint(H_ZIP); return; }
    switch (f.kind) {
      case 'zip': ex ? ex.nav('zip:' + DL + '\\' + ZIP) : openExplorer('zip:' + DL + '\\' + ZIP); return;
      case 'pyInstaller': openPyInstaller(); return;
      case 'ideInstaller': openIdeInstaller(); return;
      case 'batInstall':
        if (S.askInstall) securityWarning(f, () => runInstallConsole({ admin })); else runInstallConsole({ admin });
        return;
      case 'batRun': case 'shortcut': runRunConsole({ admin }); return;
      case 'ino':
        if (!S.ideInstalled) { hint('No app is set up to open .ino files yet. README.txt STEP 0B: install the Arduino IDE first.'); return; }
        ideOpenFile(f.path); return;
      case 'txt': openNotepad(f.name); return;
      case 'json': openNotepad('oevo_config.json'); return;
      case 'py': hint('README.txt STEP 3: "Windows: Double-click "Windows_Run_OpenEvo.bat"". The launcher starts this file and opens the browser.'); return;
      case 'command': hint(H_MAC); return;
      case 'pdf': hint('The Interface Manual (PDF). This practice follows its pages 2-6; it is not opened here.'); return;
      case 'html': hint('OpenEvo_TEST_CHECKLIST: README.txt calls it an "Interactive retest checklist (open in browser)". It is not part of this practice.'); return;
      case 'cloudflared': case 'cloudflaredExe': hint('requirements.txt: "cloudflared binary included in this release folder ... no separate install needed". The interface uses it for Go Global.'); return;
      default: hint('Not needed for this practice.');
    }
  }

  /* ---------------------------------------------------------------------------------------- Notepad (read-only viewer) */
  function openNotepad(name) {
    const texts = { 'README.txt': README_TXT, 'requirements.txt': REQUIREMENTS_TXT, [WIN_INST]: WIN_INST_TXT, [WIN_RUN]: WIN_RUN_TXT };
    let txt = texts[name];
    if (name === 'oevo_config.json') { let v = null; try { v = store?.get?.('oevo_config.json', null); } catch (e) { /* none */ } txt = typeof v === 'string' ? v : JSON.stringify(v, null, 2); }
    if (txt == null) return;
    emit('os:fileOpened', { name, app: 'notepad' });
    const w = openWin({ app: 'notepad', title: name + ' - Text Editor', icon: 'notepad', w: 860, h: 620 });
    const note = name === 'README.txt' ? h('div', { class: 'os-np-note' }, 'Line 6 of README.txt (author names) is left out on this site.')
      : name === 'oevo_config.json' ? h('div', { class: 'os-np-note' }, 'Simulated: stands in for the file the interface writes in the release folder.') : null;
    w.body.append(h('div', { class: 'os-np' }, h('div', { class: 'os-np-menu' }, ['File', 'Edit', 'View'].map(m => h('span', null, m))), note, h('pre', { class: 'os-np-txt', tabindex: '0' }, txt)));
  }

  /* ---------------------------------------------------------------------------------------- Extract All (W3) */
  function extractDialog(ownerWin) {
    if (findWin(w => w.app === 'extract')) { focusWin(findWin(w => w.app === 'extract')); return; }
    // SIMULATED: the Extract All dialog is not shown in the manual; only the button name "Extract" comes from README L19.
    const w = openWin({ app: 'extract', title: 'Extract All', icon: 'zip', w: 560, h: 330, dialog: true, modalFor: ownerWin && wins.includes(ownerWin) ? ownerWin : null, cls: 'os-xd-win' });
    const chk = h('input', { type: 'checkbox', class: 'os-chk', checked: true });
    const prog = h('div', { class: 'os-prog' }, h('i'));
    const btnX = h('button', { class: 'os-btn os-btn-p', 'data-g': 'ex-extract', onclick: () => doExtract() }, 'Extract');
    const btnC = h('button', { class: 'os-btn', onclick: () => closeWin(w) }, 'Cancel');
    w.body.append(h('div', { class: 'os-xd' },
      h('div', { class: 'os-xd-h' }, 'Select a destination and extract files'),
      h('label', { class: 'os-xd-l' }, 'Files will be extracted to this folder:'),
      h('div', { class: 'os-xd-row' }, h('input', { class: 'os-inp', value: XPATH, readonly: true, title: 'Simulated: the usual Windows default (not documented). README: "Choose location".' }), h('button', { class: 'os-btn os-dis' }, 'Browse...')),
      h('label', { class: 'os-xd-c' }, chk, 'Show extracted files when complete'),
      prog,
      simTag('README.txt L19 names only "Extract All..." and "Extract". This dialog is simplified.'),
      h('div', { class: 'os-xd-b' }, btnX, btnC)));
    function doExtract() {
      btnX.classList.add('os-dis'); btnX.disabled = true; prog.classList.add('os-on');
      later(T.extract, () => {
        const first = !S.extracted;
        S.extracted = true; if (first) S.extractedAt = new Date();
        closeWin(w);
        refreshExplorers();
        if (chk.checked) openExplorer(XPATH);
        emit('os:extracted', { path: REL });
      });
    }
  }

  /* ---------------------------------------------------------------------------------------- Security Warning (W5) */
  function securityWarning(f, onRun) {
    const prev = findWin(w => w.app === 'secwarn'); if (prev) closeWin(prev);
    const w = openWin({ app: 'secwarn', title: 'Open File - Security Warning', icon: 'shield', w: 500, h: 372, dialog: true, cls: 'os-sw-win' });
    const chk = h('input', { type: 'checkbox', class: 'os-chk', checked: S.askInstall });
    // MAN p3 cuts the path at the front, keeping its last 50 characters ("...026-06-03_Release_V2.9\Windows_Install_OpenEvo.bat");
    // the V1.1 folder name has the same length, so this gives "...026-06-17_Release_V1.1\Windows_Install_OpenEvo.bat"
    const tail = f.path.length > 50 ? '...' + f.path.slice(-50) : f.path;
    const from = parentOf(f.path);
    const btnRun = h('button', { class: 'os-btn', 'data-g': 'sw-run', onclick: () => { S.askInstall = chk.checked; closeWin(w); emit('os:securityWarning', { action: 'run' }); onRun(); } }, 'Run');
    const btnCancel = h('button', { class: 'os-btn os-btn-focus', onclick: () => { closeWin(w); emit('os:securityWarning', { action: 'cancel' }); } }, 'Cancel');
    w.body.append(h('div', { class: 'os-sw' },
      h('div', { class: 'os-sw-q' }, 'The publisher could not be verified.  Are you sure you want to run this software?'),
      h('div', { class: 'os-sw-g' }, ic('gear', 'os-sw-ic'),
        h('div', { class: 'os-sw-kv' },
          h('span', { class: 'os-sw-k' }, 'Name:'), h('span', { class: 'os-sw-v' }, tail),
          h('span', { class: 'os-sw-k' }, 'Publisher:'), h('span', { class: 'os-sw-v os-b' }, 'Unknown Publisher'),
          h('span', { class: 'os-sw-k' }, 'Type:'), h('span', { class: 'os-sw-v' }, 'Windows Batch File'),
          h('span', { class: 'os-sw-k' }, 'From:'), h('span', { class: 'os-sw-v os-ell' }, from))),
      h('div', { class: 'os-sw-b' }, btnRun, btnCancel),
      h('label', { class: 'os-sw-c' }, chk, 'Always ask before opening this file'),
      h('div', { class: 'os-sw-f' }, ic('shield', 'os-sw-sh'), h('div', null,
        h('div', null, 'This file does not have a valid digital signature that verifies its publisher.  You should only run software from publishers you trust.'),
        h('span', { class: 'os-link' }, 'How can I decide what software to run?')))));
    w.onKey = e => { if (e.key === 'Enter') btnCancel.click(); };   // Cancel is the default button (MAN p3)
  }

  /* ---------------------------------------------------------------------------------------- Terminal windows */
  // ANSI colours of the launchers (WIN_INST/WIN_RUN escape codes). SIMULATED: RGB values follow a common terminal palette.
  function openTerminal({ title, app, w: ww = 900, h: hh = 540, onCloseClick, x, y }) {
    const tabTitle = h('span', { class: 'os-term-tt' }, title);
    const tabs = h('div', { class: 'os-term-tabs' },
      h('div', { class: 'os-term-tab os-ctl' }, ic('terminal', 'os-term-ti'), tabTitle, h('button', { class: 'os-term-tx os-ctl', 'aria-label': 'Close tab', onclick: e => { e.stopPropagation(); (onCloseClick || (() => closeWin(w)))(); } }, si('close'))),
      h('span', { class: 'os-term-plus' }, si('plus')), h('span', { class: 'os-term-dd' }, si('chevd')));
    const w = openWin({ app, title, icon: 'terminal', w: ww, h: hh, cls: 'os-term-win', titleContent: tabs, onCloseClick, x, y });
    const out = h('div', { class: 'os-term', tabindex: '0' });
    w.body.append(out);
    const cur = h('span', { class: 'os-cur' });
    const t = { w, out, waiting: null, closed: false };
    let line = null;
    const newLine = () => { line = h('div', { class: 'os-ln' }); out.append(line); };
    const seg = s => {
      if (typeof s === 'string') return document.createTextNode(s);
      if (s.sim) return h('span', { class: 'os-sim' + (s.c ? ' c-' + s.c : ''), title: 'Simulated: ' + s.sim }, s.t);
      return h('span', { class: s.c ? 'c-' + s.c : null }, s.t);
    };
    t.print = (parts = '', { keep } = {}) => {   // parts: string | [segments]; keep: stay on this line (no newline after)
      if (t.closed) return;
      cur.remove();
      if (!line || !line.dataset.open) newLine();
      for (const p of (Array.isArray(parts) ? parts : [parts])) line.append(seg(p));
      if (keep) line.dataset.open = '1'; else delete line.dataset.open;
      if (!keep) line = null;
      (line || out.lastChild).append(cur);
      out.scrollTop = out.scrollHeight;
    };
    t.simLine = text => t.print([{ t: '\u2039 simulated: ' + text + ' \u203a', c: 'sim', sim: 'not in the documents' }]);
    t.pause = cb => { t.print(PAUSE, { keep: true }); t.waiting = cb; };
    t.key = e => {
      if (t.waiting) { const cb = t.waiting; t.waiting = null; t.print(''); cb(); return true; }
      return false;
    };
    t.clear = () => { out.replaceChildren(); line = null; };
    const MOD = ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock', 'Fn', 'OS', 'Dead', 'Unidentified'];
    w.onKey = e => { if (t.onKey && t.onKey(e)) return; if (!e.ctrlKey && !e.metaKey && !e.altKey && !MOD.includes(e.key)) t.key(e); };
    out.addEventListener('pointerdown', () => later(0, () => out.focus({ preventScroll: true })));
    later(0, () => out.focus({ preventScroll: true }));
    const prevClose = w.onClose;
    w.onClose = () => { t.closed = true; prevClose?.(); t.onClosed?.(); };
    return t;
  }
  // run a list of steps [delay, fn] sequentially (cancelled if the terminal closes)
  function script(t, steps) {
    let i = 0;
    const next = () => { if (t.closed || i >= steps.length) return; const [d, fn] = steps[i++]; later(d, () => { if (t.closed) return; const r = fn(); if (r !== 'hold') next(); }); };
    t.resume = next;
    next();
  }
  const C = (c, t) => ({ c, t });

  /* W6: Windows_Install_OpenEvo.bat (CRLF; @echo off; colours from the ESC codes) */
  function runInstallConsole() {
    const t = openTerminal({ title: 'Command Prompt', app: 'console-install', w: 860, h: 520 });
    t.w.data.script = 'install';
    const okPy = S.pythonInstalled && S.pythonPath;
    const steps = [
      [T.line, () => t.print([C('cyan', RULE)])],                                          // L9
      [T.line, () => t.print([C('cyan', '  OpenEvo Installer (May 29, 2026 - V1.1)')])],     // L11
      [T.line, () => t.print([C('cyan', RULE)])],                                          // L13
      [T.line, () => t.print('')],                                                         // L15 echo.
      [T.line, () => t.print([C('white', 'Uses your default Python (any Python 3.x).')])],  // L17
      [T.line, () => t.print('')],                                                         // L19
      [300, () => { if (okPy) t.print('Python ' + PY_VER); else NOT_RECOGNIZED('python').forEach(l => t.print([{ t: l, sim: 'OS text (observed on an English Windows 11); not in the release files' }])); }],  // L23
    ];
    if (!okPy) steps.push(   // L25-39
      [T.line, () => t.print('')],
      [T.line, () => t.print([C('red', 'ERROR: Python not found.')])],
      [T.line, () => t.print([C('yellow', 'Install Python 3 from: https://www.python.org/downloads/')])],
      [T.line, () => t.print([C('yellow', 'Tick "Add python.exe to PATH" during install, then re-run this file.')])],
      [T.line, () => t.print('')],
      [T.line, () => { emit('os:installerDone', { ok: false }); t.pause(() => closeWin(t.w)); return 'hold'; }]);   // pause, then exit /b 1
    else steps.push(
      [T.line, () => t.print('')],                                                         // L45
      [T.line, () => t.print([C('blue', 'Installing packages...')])],                       // L47
      [400, () => t.simLine('pip output of "python -m pip install --upgrade pip" (its text depends on the pip version and network)')],    // L49
      [T.pipUpgrade, () => t.simLine('pip output of "python -m pip install nicegui==3.4.1 pyserial"')],   // L51
      [T.pipInstall, () => { S.packagesInstalled = true; t.print(''); }],                    // L55
      [T.line, () => t.print([C('green', RULE)])],                                         // L57
      [T.line, () => t.print([C('green', '  Installation Complete')])],                    // L59: the "!" is eaten by delayed expansion (W6 Note A)
      [T.line, () => t.print([C('green', RULE)])],                                         // L61
      [T.line, () => t.print('')],                                                         // L63
      [T.line, () => t.print([C('white', 'Next steps:')])],                                 // L65
      [T.line, () => t.print(['  ', C('cyan', '1.'), ' Upload firmware to Arduino'])],      // L67
      [T.line, () => t.print(['  ', C('cyan', '2.'), ' Run Windows_Run_OpenEvo.bat'])],     // L69
      [T.line, () => t.print('')],                                                         // L71
      [T.line, () => { S.installerOk = true; emit('os:installerDone', { ok: true }); t.pause(() => closeWin(t.w)); return 'hold'; }]);   // L73 pause; then the window closes
    script(t, steps);
  }

  /* ---------------------------------------------------------------------------------------- run console + interface process */
  const P = { con: null, running: false, serverUp: false, hb: 0, hbTimer: null, memTimer: null, mem: 0, iface: null, pageEl: null, unsub: null, tab: null, clientId: null, lastConsole: '' };

  function runRunConsole() {
    if (P.con && !P.con.closed) {   // SIMULATED (minimal): a second launch is not documented; the open console is shown instead
      focusWin(P.con.w);
      hint('The interface is already running in the open console window.');
      return;
    }
    const t = openTerminal({ title: 'Command Prompt', app: 'console-run', w: 900, h: 560, onCloseClick: () => { killProcess('closed'); closeWin(t.w); } });
    P.con = t; t.w.data.script = 'run';
    t.onClosed = () => { if (P.con === t) { killProcess('closed'); P.con = null; } };
    t.onKey = e => { if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) { e.preventDefault(); ctrlC(); return true; } return false; };
    const okPy = S.pythonInstalled && S.pythonPath;
    const steps = [
      [T.line, () => t.print([C('cyan', RULE)])],                                                    // L11
      [T.line, () => t.print([C('cyan', '  Starting OpenEvo Interface (V1.1 - June 17, 2026)')])],   // L13
      [T.line, () => t.print([C('cyan', RULE)])],                                                    // L15
      [T.line, () => t.print('')],                                                                   // L17
      [T.line, () => t.print([C('white', 'Browser will open at '), C('yellow', IFACE_URL)])],        // L19
      [T.line, () => t.print([C('grey', 'Press Ctrl+C to stop.')])],                                 // L21
      [T.line, () => { t.print(''); later(T.browserDelay, () => openBrowser(IFACE_URL, { fromLauncher: true })); }],   // L23; L29 opens the browser after 4 s, before the Python check
      [300, () => { if (okPy) t.print('Python ' + PY_VER); else NOT_RECOGNIZED('python').forEach(l => t.print([{ t: l, sim: 'OS text (observed on an English Windows 11); not in the release files' }])); }],  // L33
    ];
    if (!okPy) steps.push(   // L35-47
      [T.line, () => t.print('')],
      [T.line, () => t.print([C('red', 'ERROR: Python not found. Run Windows_Install_OpenEvo.bat first.')])],
      [T.line, () => t.print('')],
      [T.line, () => { t.pause(() => closeWin(t.w)); return 'hold'; }]);
    else if (!S.packagesInstalled) steps.push(   // IFACE L42 fails before the first print (W12 "packages missing"); traceback layout SIMULATED
      [T.pyImport, () => {
        const why = 'Python\'s traceback layout varies by version (not in the documents)';
        t.print([{ t: 'Traceback (most recent call last):', sim: why }]);
        t.print([{ t: `  File "${PY_PATH}", line 42, in <module>`, sim: why }]);
        t.print([{ t: '    from nicegui import ui, app', sim: why }]);
        t.print("ModuleNotFoundError: No module named 'nicegui'");
      }],
      [T.line, () => { t.pause(() => closeWin(t.w)); return 'hold'; }]);   // L53 pause
    else steps.push(
      [T.pyImport, () => { startProcess(); for (const l of STARTUP_A) t.print(l); t.print(hasCfg() ? CFG_LOADED : CFG_NONE); }],
      [200, () => { for (const l of STARTUP_B) t.print(l); t.print(PINNED(fakeId())); }],
      [T.serverUp, () => serverUp()]);
    script(t, steps);
  }
  function startProcess() {
    Object.assign(P, { running: true, hb: 0, mem: 0, everConn: false, ifaceLoop: false, ifaceMem: false }); S.interfaceRunning = true;
    // WIN_RUN L7 cd /d "%~dp0": the release folder is the interface's working folder; iface_dialogs.js prints file
    // paths in it (store key 'interfaceDir'), so they match the folder this desktop extracted (SIMULATED location).
    try { store?.set?.('interfaceDir', REL); } catch (e) { /* no store */ }
  }
  function serverUp() {
    const t = P.con; if (!t || t.closed) return;
    t.print(LOOP_STARTED);
    t.simLine('the UI library prints its own "ready" message here (exact text not in the documents)');
    P.serverUp = true; S.serverUp = true;
    // background update loop: every 2.0 s (IFACE L8025); prints only on every 10th disconnected call (L1829-1833).
    // Once iface.js prints these lines itself (seen on onConsole), os.js stops its own copy (P.ifaceLoop / P.ifaceMem).
    P.hbTimer = every(T.loop, () => {
      const connected = !!link?.isOpen;
      if (connected) P.everConn = true;
      if (!P.ifaceLoop && !connected) { P.hb++; if (P.hb % 10 === 0) P.con?.print(HEARTBEAT(P.hb)); }
      P.mem++;
      if (!P.ifaceMem && !P.everConn && P.mem % 150 === 0) {   // L7963-7966, about every 5 min (counts are 0 before any data)
        P.con?.print(['\u{1f9f9} Periodic memory cleanup: collected ', { t: String(200 + Math.floor(Math.random() * 400)), sim: 'object count not in the documents' }, ' objects']);
        P.con?.print('\u{1f4ca} Current data points in memory: 0'); P.con?.print('\u{1f4ca} Peak times tracked: 0'); P.con?.print('\u{1f4ca} Peak intervals tracked: 0');
      }
    });
    emit('os:interfaceStarted', {});
  }
  function ctrlC() {
    const t = P.con; if (!t || t.closed || t.waiting) return;
    t.print('^C');
    if (!P.running) return;
    // IFACE L8199-8200, then the atexit handlers (L1476, L1487 if a port is open, L1491). SIMULATED: whether
    // KeyboardInterrupt reaches the except and whether cmd asks "Terminate batch job" first is UNKNOWN (section 5.4).
    const wasOpen = !!link?.isOpen;
    stopInterface();
    t.print(STOPPED[0]); t.print(STOPPED[1]);
    if (wasOpen) t.print(PORT_RELEASED);
    t.print(SHUTDOWN_DONE);
    t.pause(() => closeWin(t.w));   // L53 pause
  }
  function killProcess() { if (P.running) stopInterface(); }
  function stopInterface() {
    P.running = false; P.serverUp = false; S.interfaceRunning = false; S.serverUp = false;
    if (P.hbTimer) stopTimer(P.hbTimer); P.hbTimer = null;
    unmountIface(true);
    try { if (link?.isOpen) link.close?.(); } catch (e) { console.error(e); }
    emit('os:interfaceStopped', {});
    for (const tab of B.tabs) if (tab.route === 'iface') { tab.lost = true; renderTabPage(tab); }
  }
  function mountIface(tab) {
    if (!P.pageEl) {
      P.pageEl = h('div', { class: 'os-iface-page' });
      tab.scroll.append(P.pageEl);
      try { P.iface = mountInterface ? mountInterface(P.pageEl) : null; } catch (e) { console.error(e); P.iface = null; }
      if (!mountInterface) P.pageEl.append(h('div', { class: 'os-iface-missing' }, 'The interface module is not loaded.'));
      // One Python process has one 2 s loop whose counters run from server start (IFACE L1829-1833, L7953-7966). The
      // page module runs that loop from now on, so it continues os.js's counts and os.js stops its own copy. Without
      // this a late page (browser opened after the first heartbeat) restarted at "(10s)".
      if (typeof P.iface?.setLoopCounters === 'function') {
        try { P.iface.setLoopCounters({ hb: P.hb, mem: P.mem }); P.ifaceLoop = true; P.ifaceMem = true; if (P.hbTimer) { stopTimer(P.hbTimer); P.hbTimer = null; } }
        catch (e) { console.error(e); }
      }
      if (P.iface?.onConsole) P.unsub = P.iface.onConsole(line => {
        if (!P.con || P.con.closed || !P.running) return;
        if (typeof line === 'string') {
          if (line.startsWith('\u{1f50c} [CLIENT CONNECTED]') && P.lastConsole.startsWith('\u{1f50c} [CLIENT CONNECTED]')) return;   // os.js already printed it
          if (line.startsWith('⚠️ Arduino not connected - skipping data update')) P.ifaceLoop = true;
          if (line.startsWith('\u{1f9f9} Periodic memory cleanup')) P.ifaceMem = true;
        }
        P.con.print(line);
      });
    } else tab.scroll.append(P.pageEl);
    P.tab = tab;
    P.clientId = fakeId();
    if (P.con && !P.con.closed) { P.con.print(CLIENT_ON(P.clientId, hms(new Date()))); P.lastConsole = '\u{1f50c} [CLIENT CONNECTED]'; }
    emit('os:browserOpen', { url: IFACE_URL, mounted: true });
  }
  function parkIface() {   // a tab left the page (closed / navigated away): the Python process and its state keep running
    if (!P.pageEl || !P.tab) return;
    park.append(P.pageEl);
    if (P.con && !P.con.closed && P.running) { P.con.print(CLIENT_OFF(P.clientId, hms(new Date()))); P.lastConsole = ''; }
    P.tab = null;
  }
  function unmountIface(destroy) {
    if (P.unsub) { try { P.unsub(); } catch (e) { /* ignore */ } P.unsub = null; }
    if (destroy && P.iface) { try { P.iface.destroy?.(); } catch (e) { console.error(e); } }
    P.pageEl?.remove();
    P.pageEl = null; P.iface = null; P.tab = null;
  }

  /* ---------------------------------------------------------------------------------------- Command Prompt (README L44-47 verify) */
  function openCmd() {
    const t = openTerminal({ title: 'Command Prompt', app: 'cmd', w: 820, h: 480 });
    const PROMPT = USER + '>';
    const inp = h('input', { class: 'os-term-in', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Command' });
    const promptLine = () => { t.print(PROMPT, { keep: true }); t.out.lastChild.append(inp); later(0, () => inp.focus({ preventScroll: true })); };
    t.print('');
    promptLine();
    t.out.addEventListener('pointerdown', () => later(0, () => inp.focus({ preventScroll: true })));
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const cmd = inp.value; inp.value = ''; inp.remove();
      t.print(cmd);
      const words = cmd.trim().split(/\s+/).filter(Boolean);
      const word = words[0] || '', exe = word.toLowerCase().replace(/\.exe$/, ''), args = words.slice(1).join(' ');
      const onPath = S.pythonInstalled && S.pythonPath;
      const notRec = (why = 'OS text (observed on an English Windows 11)') => NOT_RECOGNIZED(word).forEach(l => t.print([{ t: l, sim: why }]));
      if (!word) { /* nothing */ }
      else if (exe === 'cls') t.clear();
      else if (exe === 'exit') { closeWin(t.w); return; }
      else if (exe === 'python3') t.print([{ t: STORE_ALIAS, sim: 'OS text (observed for the python3 alias on Windows 11)' }]);   // python.org's installer adds no python3.exe
      else if (exe === 'python' && !onPath) notRec();
      else if (exe === 'python' && (args === '--version' || args === '-V')) t.print('Python ' + PY_VER);   // README L44-47: "You should see Python 3.x.x"
      else if (exe === 'pip' && !onPath) notRec('OS text; README troubleshooting: "pip is not recognized"');
      else if (exe === 'python' || exe === 'pip' || exe === 'py') t.simLine('only "python --version" is simulated in this practice');
      else if (['cd', 'dir', 'echo', 'ver', 'help', 'where', 'set', 'type'].includes(exe)) t.simLine('this command is not simulated in this practice');
      else notRec();
      t.print('');
      promptLine();
    });
    t.w.onKey = () => {};
  }

  /* ---------------------------------------------------------------------------------------- Browser */
  const B = { w: null, tabs: [], active: null, flyout: null, tabStrip: null, addr: null, pageWrap: null, dlBtn: null, downloads: [] };
  let tabSeq = 0;

  function openBrowser(url, { fromLauncher } = {}) {
    if (!B.w || !wins.includes(B.w)) buildBrowser();
    else if (B.w.min) focusWin(B.w);
    else focusWin(B.w);
    // the launcher's "start http://localhost:8080" adds a tab to the open browser (OS-BEHAVIOR); an existing tab on the
    // interface is reused instead (SIMULATED, minimal)
    if (url) {
      const r = route(url);
      const existing = r.key === 'iface' && B.tabs.find(t => t.route === 'iface');
      if (existing) { selectTab(existing); if (existing.error || existing.lost) navigate(existing, IFACE_URL, false); return existing; }
      const blank = B.tabs.length === 1 && B.tabs[0].route === 'newtab' && !B.tabs[0].hist.length ? B.tabs[0] : null;
      const tab = blank || addTab();
      navigate(tab, url);
      selectTab(tab);
      void fromLauncher;
      return tab;
    }
    if (!B.tabs.length) { const tab = addTab(); navigate(tab, 'newtab'); selectTab(tab); }
    return B.active;
  }
  function buildBrowser() {
    B.tabs = []; B.active = null;
    B.tabStrip = h('div', { class: 'os-br-tabs' });
    const w = openWin({ app: 'browser', title: 'Browser', icon: 'browser', w: 1240, h: 800, max: true, cls: 'os-br-win', titleContent: B.tabStrip });
    B.w = w;
    B.addr = h('input', { class: 'os-br-addr', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Address', 'data-g': 'addr' });
    // blur first so the bar then shows the address the tab really loaded, not the typed text
    B.addr.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const v = B.addr.value.trim(); if (v && B.active) { B.addr.blur(); navigate(B.active, v); } } });
    B.addr.addEventListener('focus', () => B.addr.select());
    B.dlBtn = h('button', { class: 'os-ib', 'aria-label': 'Downloads', 'data-menu-anchor': '', onclick: () => toggleDownloads() }, si('down'));
    const bBack = h('button', { class: 'os-ib', 'aria-label': 'Back', onclick: () => B.active && histGo(B.active, -1) }, si('back'));
    const bFwd = h('button', { class: 'os-ib', 'aria-label': 'Forward', onclick: () => B.active && histGo(B.active, 1) }, si('fwd'));
    const bRel = h('button', { class: 'os-ib', 'aria-label': 'Reload', onclick: () => B.active && navigate(B.active, B.active.url, false, true) }, si('reload'));
    B.nav = { bBack, bFwd };
    const bar = h('div', { class: 'os-br-bar' }, bBack, bFwd, bRel, h('div', { class: 'os-br-addrw' }, h('span', { class: 'os-br-lock' }, si('search')), B.addr), B.dlBtn, h('button', { class: 'os-ib', 'aria-label': 'Menu' }, si('menu')));
    B.pageWrap = h('div', { class: 'os-br-pages' });
    w.body.append(h('div', { class: 'os-br' }, bar, B.pageWrap));
    w.onClose = () => {
      for (const t of B.tabs) if (t.route === 'iface') leaveIface(t);
      B.w = null; B.tabs = []; B.active = null; B.flyout = null;
    };
  }
  function addTab() {
    const tab = { id: ++tabSeq, url: '', route: 'newtab', title: 'New tab', hist: [], hi: -1 };
    tab.box = h('div', { class: 'os-br-page' });
    tab.scroll = h('div', { class: 'os-br-scroll' });
    tab.box.append(tab.scroll);
    B.pageWrap.append(tab.box);
    B.tabs.push(tab);
    renderTabs();
    return tab;
  }
  function closeTab(tab) {
    if (tab.route === 'iface') leaveIface(tab);
    tab.box.remove();
    const i = B.tabs.indexOf(tab); B.tabs.splice(i, 1);
    if (!B.tabs.length) { closeWin(B.w); return; }
    if (B.active === tab) selectTab(B.tabs[Math.max(0, i - 1)]);
    renderTabs();
  }
  function selectTab(tab) {
    B.active = tab;
    for (const t of B.tabs) t.box.classList.toggle('os-on', t === tab);
    renderTabs(); syncBar();
  }
  function renderTabs() {
    if (!B.tabStrip) return;
    B.tabStrip.replaceChildren(...B.tabs.map(t => h('div', { class: 'os-br-tab os-ctl' + (t === B.active ? ' os-on' : ''), title: t.title, onclick: () => selectTab(t) },
      h('span', { class: 'os-br-fav' }, t.route === 'iface' ? h('span', { class: 'os-br-fav-g', title: 'Simulated: the page sets no favicon; the library default is not in the documents' }) : ic(t.route === 'newtab' ? 'browser' : 'browser', 'os-ic')),
      h('span', { class: 'os-br-tt' }, t.title),
      h('button', { class: 'os-br-tx os-ctl', 'aria-label': 'Close tab', onclick: e => { e.stopPropagation(); closeTab(t); } }, si('close')))),
    h('button', { class: 'os-br-new os-ctl', 'aria-label': 'New tab', onclick: () => { const t = addTab(); navigate(t, 'newtab'); selectTab(t); later(0, () => B.addr.focus()); } }, si('plus')));
  }
  function syncBar() {
    const t = B.active; if (!t) return;
    if (document.activeElement !== B.addr) B.addr.value = t.route === 'newtab' ? '' : t.display || t.url;
    B.addr.placeholder = 'Search or enter address';
    B.nav.bBack.classList.toggle('os-dis', t.hi <= 0); B.nav.bFwd.classList.toggle('os-dis', t.hi >= t.hist.length - 1);
    if (B.w) { B.w.title = t.title; B.w.titleEl.textContent = t.title; renderTaskbar(); }
  }
  function histGo(tab, d) { const i = tab.hi + d; if (i < 0 || i >= tab.hist.length) return; tab.hi = i; navigate(tab, tab.hist[i], false); }

  const PY_REL = 'https://www.python.org/downloads/release/python-3145/';   // MAN p2
  const PY_DLS = 'https://www.python.org/downloads/';                        // README L29
  const ARD = 'https://www.arduino.cc/en/software/';                         // MAN p4 (README L50 has no trailing slash)
  function route(raw) {
    const s = String(raw || '').trim();
    if (!s || s === 'newtab') return { key: 'newtab', url: '', title: 'New tab' };
    const u = s.toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
    if (u === 'python.org/downloads/release/python-3145') return { key: 'pyrel', url: PY_REL, title: 'python.org' };
    if (u === 'python.org/downloads') return { key: 'pydl', url: PY_DLS, title: 'python.org' };
    if (u === 'arduino.cc/en/software' || u === 'arduino.cc/software') return { key: 'ard', url: ARD, title: 'arduino.cc' };
    const m = u.match(/^(localhost|127\.0\.0\.1)(:(\d+))?(\/.*)?$/);
    if (m) {
      if (m[3] === '8080') return m[4] && m[4] !== '/' ? { key: 'notfound', url: 'http://' + u, display: u, title: u } : { key: 'iface', url: IFACE_URL, display: m[1] + ':8080', title: 'OpenEvo' };
      return { key: 'unreach', url: 'http://' + u, display: u, title: u };
    }
    if (!/\./.test(u) || /\s/.test(s)) return { key: 'search', url: s, display: s, title: s };
    return { key: 'other', url: /^[a-z]+:\/\//i.test(s) ? s : 'https://' + s, title: u.split('/')[0] };
  }
  function navigate(tab, raw, push = true, reload = false) {
    const r = route(raw);
    if (tab.route === 'iface' && (r.key !== 'iface' || reload)) leaveIface(tab);
    Object.assign(tab, { url: r.url, display: r.display, route: r.key, title: r.title, error: false, lost: false });
    if (push) { tab.hist = tab.hist.slice(0, tab.hi + 1); tab.hist.push(r.key === 'newtab' ? 'newtab' : r.url); tab.hi = tab.hist.length - 1; }
    renderTabPage(tab);
    renderTabs(); if (tab === B.active) syncBar();
    if (r.key !== 'newtab') emit('os:browserNavigate', { url: r.url });
  }
  function leaveIface(tab) { if (P.tab === tab) parkIface(); }
  function renderTabPage(tab) {
    const sc = tab.scroll;
    if (!(tab.route === 'iface' && P.tab === tab && P.pageEl && !tab.lost)) sc.replaceChildren();
    tab.box.classList.toggle('os-page', tab.route === 'iface');
    sc.scrollTop = 0;
    switch (tab.route) {
      case 'newtab': sc.append(pageNewTab()); break;
      case 'pyrel': sc.append(pagePyRelease()); break;
      case 'pydl': sc.append(pagePyDownloads()); break;
      case 'ard': sc.append(pageArduino()); break;
      case 'iface':
        if (tab.lost) { sc.replaceChildren(pageError('lost')); tab.title = 'OpenEvo'; break; }
        if (!P.serverUp) { tab.error = true; tab.title = 'localhost'; sc.append(pageError('unreach', 'localhost:8080')); emit('os:pageError', { url: IFACE_URL }); break; }
        if (P.tab !== tab) { if (P.tab) parkIface(); mountIface(tab); }
        break;
      case 'notfound':   // IFACE L8171-8172: the running server answers unknown paths with a plain 404; no server, no answer
        if (P.serverUp) sc.append(h('pre', { class: 'os-web-plain' }, 'Not Found'));
        else { tab.title = 'localhost'; sc.append(pageError('unreach', 'localhost:8080')); emit('os:pageError', { url: tab.url }); }
        break;
      case 'unreach': sc.append(pageError('unreach', tab.display)); break;
      case 'search': sc.append(pageError('offline', tab.display)); break;
      default: sc.append(pageError('offline', tab.title));
    }
    renderTabs(); if (tab === B.active) syncBar();
  }

  /* -- browser downloads (OS-BEHAVIOR: the download UI is not shown in the manual) */
  function startDownload(kind) {
    const name = kind === 'py' ? PY_EXE : (S.ideMsi ? IDE_MSI : IDE_EXE);
    const item = { name, kind, done: false };
    B.downloads = B.downloads.filter(d => d.name !== name);
    B.downloads.unshift(item);
    showDownloads();
    later(T.download, () => {
      item.done = true;
      if (kind === 'py') { if (!S.pyDownloaded) S.pyDlAt = new Date(); S.pyDownloaded = true; emit('os:pythonDownloaded', { name }); }
      else { if (!S.ideDownloaded) S.ideDlAt = new Date(); S.ideDownloaded = true; emit('os:ideDownloaded', { name }); }
      refreshExplorers();
      if (B.flyout) showDownloads();
    });
  }
  function toggleDownloads() { if (B.flyout && B.flyout.isConnected) { closeMenus(); return; } showDownloads(); }
  function showDownloads() {
    if (!B.w || !wins.includes(B.w)) return;
    closeMenus();
    const a = anchorPos(B.dlBtn);
    const pop = h('div', { class: 'os-pop os-br-dl', style: `left:${Math.max(8, a.x + a.w - 340)}px;top:${a.y + a.h + 6}px` },
      h('div', { class: 'os-br-dl-h' }, 'Downloads'),
      B.downloads.length ? B.downloads.map(d => h('div', { class: 'os-br-dl-r' }, ic('setup', 'os-ic'),
        h('div', { class: 'os-br-dl-t' }, h('div', { class: 'os-br-dl-n' }, d.kind === 'py' ? d.name : sim(d.name, 'the installer\'s file name is not in the documents')),   // PY_EXE: MAN p2
          d.done ? h('button', { class: 'os-link', 'data-g': 'dl-open-' + d.kind, onclick: () => { closeMenus(); d.kind === 'py' ? openPyInstaller() : openIdeInstaller(); } }, 'Open file')
            : h('div', { class: 'os-prog os-on os-prog-s' }, h('i'))))) : h('div', { class: 'os-br-dl-e' }, 'No downloads yet'),
      simTag('The browser\'s download panel is not shown in the documents.'));
    menus.append(pop); openMenus.push(pop);
    B.flyout = pop;
    menuClosers.push(() => { B.flyout = null; });
  }

  /* -- pages */
  function pageNewTab() {
    const box = h('div', { class: 'os-web-nt' });
    const q = h('input', { class: 'os-web-nt-q', placeholder: 'Search or enter address', spellcheck: 'false' });
    q.addEventListener('keydown', e => { if (e.key === 'Enter' && q.value.trim()) navigate(B.active, q.value.trim()); });
    const tile = (lab, url, src, g) => h('button', { class: 'os-web-tile', 'data-g': g, onclick: () => navigate(B.active, url) }, ic('browser', 'os-ic'), h('span', { class: 'os-web-tile-u' }, url.replace(/^https:\/\/www\./, '')), h('span', { class: 'os-web-tile-s' }, src));
    box.append(h('div', { class: 'os-web-nt-logo' }, ic('browser', 'os-ic')), q,
      h('div', { class: 'os-web-nt-h' }, 'Addresses in the release documents'),
      h('div', { class: 'os-web-tiles' },
        tile('python', PY_DLS, 'README.txt STEP 0A', 'nt-python-readme'), tile('python', PY_REL, 'Interface Manual p. 2', 'nt-python'),
        tile('arduino', 'https://www.arduino.cc/en/software', 'README.txt STEP 0B', 'nt-arduino'), tile('openevo', IFACE_URL, 'README.txt STEP 3', 'nt-iface')),
      h('div', { class: 'os-web-nt-n' }, 'Practice shortcuts: the same addresses can be typed into the address bar.'));
    return box;
  }
  function pyHeader() {   // MAN p2 panel 2-A (brand logo replaced by a generic mark)
    return h('div', { class: 'os-py-hd' },
      h('div', { class: 'os-py-top' }, ['Python', 'PSF', 'Docs', 'PyPI', 'Jobs', 'Community'].map((t, i) => h('span', { class: 'os-py-tt' + (i === 0 ? ' os-on' : '') }, t))),
      h('div', { class: 'os-py-band' },
        h('div', { class: 'os-py-logo' }, h('span', { class: 'os-py-mark' }), h('span', null, 'python')),
        h('span', { class: 'os-py-sp' }),
        h('span', { class: 'os-py-donate' }, 'Donate'),
        h('div', { class: 'os-py-sbox' }, si('search'), h('span', { class: 'os-py-sin' }, 'Search'), h('span', { class: 'os-py-go' }, 'GO'), h('span', { class: 'os-py-soc' }, 'Socialize'))),
      h('div', { class: 'os-py-menu' }, h('div', null, ['About', 'Downloads', 'Documentation'].map(t => h('span', null, t))), h('div', null, ['Community', 'Success Stories', 'News', 'Events'].map(t => h('span', null, t)))));
  }
  const H_MANAGER = 'Interface Manual p. 2: "\u26a0\ufe0f DO NOT click the "Download Python install manager" link! (The "install manager" doesn\'t have the PATH option we need)"';
  function pagePyRelease() {
    const pg = h('div', { class: 'os-web os-py' }, pyHeader());
    const rows = PY_FILES.map(([v, os, d, sz]) => {
      const a = h('a', { class: 'os-py-a', href: '#', 'data-g': v === 'Windows installer (64-bit)' ? 'py-win64' : null }, v);
      a.addEventListener('click', e => {
        e.preventDefault();
        if (v === 'Windows installer (64-bit)') startDownload('py');
        else if (v === 'macOS installer') hint('That is the Mac installer. ' + H_MAC.split('. ')[1] + '.');
        else hint('That file is not an installer. The manual marks "Windows installer (64-bit)" (MAN p2).');
      });
      return h('tr', null, h('td', null, a), h('td', null, os), h('td', null, d), h('td', null, sz));
    });
    const xBtn = (lab, os) => h('div', { class: 'os-py-fb' }, h('div', { class: 'os-py-fos' }, os),
      h('button', { class: 'os-py-ybtn', onclick: () => hint(os === 'Windows' ? H_MANAGER : 'The manual crosses this button out too (MAN p2). ' + H_MAC.split('. ')[1] + '.') }, lab),
      h('span', { class: 'os-py-x', title: 'Crossed out in the Interface Manual (p. 2)' }));
    pg.append(h('div', { class: 'os-py-main' },
      h('h1', { class: 'os-py-h1' }, 'Python 3.14.5'),
      h('p', { class: 'os-py-date' }, h('b', null, 'Release date:'), ' May 10, 2026'),
      h('div', { class: 'os-skel', title: 'The release description is not reproduced here' }, h('i'), h('i'), h('i', { style: 'width:62%' })),
      h('div', { class: 'os-py-files' }, h('div', { class: 'os-py-fh' }, 'Files'), h('div', { class: 'os-py-fg' }, xBtn('Download macOS installer', 'macOS'), xBtn('Download Python install manager', 'Windows'))),
      h('h2', { class: 'os-py-h2' }, 'Files'),
      h('table', { class: 'os-py-tbl' }, h('thead', null, h('tr', null, ['Version', 'Operating system', 'Description', 'File size'].map(t => h('th', null, t)))), h('tbody', null, rows))));
    return pg;
  }
  function pagePyDownloads() {   // README L29-32 route; the page layout is not documented (UNKNOWN 13)
    const pg = h('div', { class: 'os-web os-py' }, pyHeader());
    const v = h('a', { class: 'os-py-a os-py-ver', href: '#', 'data-g': 'py-dl-version', onclick: e => { e.preventDefault(); navigate(B.active, PY_REL); } }, 'Python 3.14.5');
    pg.append(h('div', { class: 'os-py-main os-py-dlmain' },
      h('div', { class: 'os-py-dlbox' },
        h('button', { class: 'os-py-ybtn os-py-ybig', onclick: () => hint(H_MANAGER) }, 'Download Python install manager'),
        v),
      h('div', { class: 'os-skel' }, h('i'), h('i', { style: 'width:70%' })),
      simTag('README.txt STEP 0A: "DO NOT click "Download Python install manager" on Windows \u2014 click the version number link below it". The rest of this page is not in the documents.')));
    return pg;
  }
  function pageArduino() {   // MAN p4 top (logo and promo artwork replaced by neutral placeholders)
    const pg = h('div', { class: 'os-web os-ard' });
    let sel = ARD_OPTS.length - 1;   // the manual's screenshot has the last option selected
    const selBox = h('button', { class: 'os-ard-sel', 'data-g': 'ard-os', 'data-menu-anchor': '' }, h('span', { class: 'os-ard-selt' }, ARD_OPTS[sel]), si('chevd', 'os-si os-si-s'));
    pg.dataset.sel = String(sel);
    const list = h('div', { class: 'os-ard-list' });
    const renderList = () => list.replaceChildren(...ARD_OPTS.map((o, i) => h('button', { class: 'os-ard-opt' + (i === sel ? ' os-on' : ''), 'data-g': i === 0 ? 'ard-opt-win' : null,
      onclick: () => { sel = i; pg.dataset.sel = String(i); selBox.firstChild.textContent = o; list.classList.remove('os-on'); selBox.classList.remove('os-open'); renderList(); } }, h('span', null, o), i === sel ? si('check', 'os-si os-si-s') : null)));
    renderList();
    selBox.addEventListener('click', () => { const on = !list.classList.contains('os-on'); list.classList.toggle('os-on', on); selBox.classList.toggle('os-open', on); });
    const dl = h('button', { class: 'os-ard-dl', 'data-g': 'ard-download', onclick: () => {
      list.classList.remove('os-on'); selBox.classList.remove('os-open');
      if (sel === 0 || sel === 1) { S.ideMsi = sel === 1; startDownload('ide'); }
      else if (sel === 2) hint('README.txt STEP 0B: "Run the installer with default options". Pick the Windows installer, not the ZIP file.');
      else hint('The practice laptop runs Windows. README.txt STEP 0B: "Download Arduino IDE 2.x for your operating system".');
    } }, 'DOWNLOAD');
    pg.append(
      h('div', { class: 'os-ard-top' }, h('span', { class: 'os-ard-logo' }), h('span', { class: 'os-ard-burger' }, si('view'))),
      h('h1', { class: 'os-ard-h1' }, 'Bring Your Projects to Life with Arduino Software'),
      h('div', { class: 'os-ard-card' },
        h('div', { class: 'os-ard-promo', title: 'Placeholder for the site\'s artwork' }, h('i'), h('i'), h('b')),
        h('div', { class: 'os-ard-info' },
          h('div', { class: 'os-ard-app' }, ic('ide', 'os-ard-appi'), h('div', null, h('div', { class: 'os-ard-name' }, 'Arduino IDE 2.3.9'), h('span', { class: 'os-ard-rn' }, 'Release notes'))),
          h('div', { class: 'os-skel', title: 'The product description is not reproduced here' }, h('i'), h('i'), h('i'), h('i', { style: 'width:55%' })),
          h('div', { class: 'os-ard-row' }, h('div', { class: 'os-ard-selw' }, selBox, list), dl),
          h('div', { class: 'os-ard-behind' }))),
      h('div', { class: 'os-ard-card os-ard-legacy', onclick: () => hint('README.txt STEP 0B: "Download Arduino IDE 2.x".') },
        h('span', { class: 'os-ard-code' }, '</>'), h('div', null, h('div', { class: 'os-b' }, 'Legacy IDE (1.8.19)'), h('div', null, 'Download a legacy version of the Arduino IDE.')), si('chevd', 'os-si os-ard-chev')));
    return pg;
  }
  function pageError(kind, what) {
    // SIMULATED: browser error pages are browser text, not in the documents (UNKNOWN 7)
    const m = { unreach: ['Can\u2019t reach this page', `${what} refused to connect.`], offline: ['This page is not part of the practice', `${what}`], lost: ['Connection lost', 'The OpenEvo interface stopped (its console window was closed or stopped).'] }[kind];
    return h('div', { class: 'os-web-err' }, h('div', { class: 'os-web-err-i' }, ic('browser', 'os-ic')), h('h2', null, m[0]), h('p', null, m[1]),
      kind === 'unreach' && what.startsWith('localhost:8080') ? h('p', { class: 'os-web-err-s' }, P.con && !P.con.closed && !P.running
        // the launcher ran but the interface did not start (Python not found, or the packages missing): its console says why
        ? 'The interface did not start: read its console window. README.txt TROUBLESHOOTING, "Python interface won\'t start": "Run the installer to install Python packages" and "Check Python 3 is installed".'
        : 'The interface is not running. README.txt STEP 3: double-click "Windows_Run_OpenEvo.bat".') : null,
      simTag('Browser error pages are not in the documents.'));
  }

  /* ---------------------------------------------------------------------------------------- Python installer (W2) */
  function openPyInstaller() {
    const prev = findWin(w => w.app === 'pyinst'); if (prev) { focusWin(prev); return; }
    const w = openWin({ app: 'pyinst', title: `Python ${PY_VER} (64-bit) Setup`, icon: 'setup', w: 660, h: 414, noMax: true, cls: 'os-pi-win' });
    w.data.page = 'first';
    const pathChk = h('input', { type: 'checkbox', class: 'os-chk', 'data-g': 'pi-path' });   // unticked at start: practice choice (W2 note); MAN p2 shows it ticked
    const adminChk = h('input', { type: 'checkbox', class: 'os-chk' });
    w.data.pathChk = pathChk;
    const banner = h('div', { class: 'os-pi-ban', 'aria-hidden': 'true' }, h('i'), h('b'), h('span'));
    const body = h('div', { class: 'os-pi-body' });
    w.body.append(h('div', { class: 'os-pi' }, banner, body));
    const first = () => {
      put(body, 
        h('div', { class: 'os-pi-h' }, `Install Python ${PY_VER} (64-bit)`),
        h('div', { class: 'os-pi-p' }, 'Select Install Now to install Python with default settings, or choose', h('br'), 'Customize to enable or disable features.'),
        h('div', { class: 'os-pi-note' }, 'NOTE: This installer is being retired and will no longer be available after Python 3.15. ', h('span', { class: 'os-link' }, 'More info')),
        h('button', { class: 'os-pi-cl', 'data-g': 'pi-install', onclick: () => install() }, h('span', { class: 'os-pi-arr' }, '\u2192'), h('span', null, h('span', { class: 'os-pi-clt' }, 'Install Now'),
          h('span', { class: 'os-pi-cls' }, PY_DIR), h('span', { class: 'os-pi-cls os-pi-gap' }, 'Includes IDLE, pip and documentation'), h('span', { class: 'os-pi-cls' }, 'Creates shortcuts and file associations'))),
        h('button', { class: 'os-pi-cl', onclick: () => hint('README.txt STEP 0A: "Click "Install Now" and wait to finish."') }, h('span', { class: 'os-pi-arr' }, '\u2192'), h('span', null, h('span', { class: 'os-pi-clt' }, 'Customize installation'), h('span', { class: 'os-pi-cls' }, 'Choose location and features'))),
        h('div', { class: 'os-pi-foot' },
          h('div', null, h('label', { class: 'os-pi-chk' }, adminChk, 'Use admin privileges when installing py.exe'), h('label', { class: 'os-pi-chk' }, pathChk, 'Add python.exe to PATH')),
          h('button', { class: 'os-btn', onclick: () => closeWin(w) }, 'Cancel')),
        S.pythonInstalled ? simTag('Re-running the installer really offers Modify / Repair / Uninstall (not in the documents). Simplified: the first screen again.') : null);
    };
    const install = () => {
      const addToPath = pathChk.checked;
      w.data.page = 'progress';
      // SIMULATED: the screens after "Install Now" are not in any source (W2 note, UNKNOWN 12)
      const bar = h('div', { class: 'os-prog os-on' }, h('i'));
      put(body, h('div', { class: 'os-pi-h' }, 'Installing...'), h('div', { class: 'os-pi-p' }, 'Please wait while Python is installed.'), bar, simTag('The installer\'s progress and finish screens are not in the documents.'));
      later(T.pyInstall, () => {
        S.pythonInstalled = true; S.pythonPath = S.pythonPath || addToPath;
        w.data.page = 'done';
        refreshExplorers();
        emit('os:pythonInstalled', { addToPath });
        put(body, h('div', { class: 'os-pi-h' }, 'Installation finished'), h('div', { class: 'os-pi-p' }, `Python ${PY_VER} (64-bit) is installed.`),
          simTag('The installer\'s progress and finish screens are not in the documents.'),
          h('div', { class: 'os-pi-foot os-pi-foot-r' }, h('button', { class: 'os-btn os-btn-p', 'data-g': 'pi-close', onclick: () => closeWin(w) }, 'Close')));
      });
    };
    first();
  }

  /* ---------------------------------------------------------------------------------------- Arduino IDE installer (README L52-53) */
  function openIdeInstaller() {
    const prev = findWin(w => w.app === 'ideinst'); if (prev) { focusWin(prev); return; }
    // SIMULATED: the IDE installer screens are not in any source (W7, UNKNOWN 17). README: "Run the installer with default options".
    const w = openWin({ app: 'ideinst', title: 'Arduino IDE Setup', icon: 'setup', w: 560, h: 380, noMax: true, cls: 'os-ii-win' });
    w.data.page = 'first';
    const body = h('div', { class: 'os-ii-body' });
    w.body.append(h('div', { class: 'os-ii' }, h('div', { class: 'os-ii-side' }, ic('ide', 'os-ii-logo')), body));
    const tag = () => simTag('README.txt STEP 0B: "Run the installer with default options". The installer\'s screens are not in the documents.');
    const first = () => put(body, h('div', { class: 'os-ii-h' }, `Arduino IDE ${IDE_VER}`), h('div', { class: 'os-ii-p' }, 'The installer will use the default options.'),
      tag(), h('div', { class: 'os-ii-b' }, h('button', { class: 'os-btn os-btn-p', 'data-g': 'ii-install', onclick: () => install() }, 'Install'), h('button', { class: 'os-btn', onclick: () => closeWin(w) }, 'Cancel')));
    const install = () => {
      w.data.page = 'progress';
      put(body, h('div', { class: 'os-ii-h' }, 'Installing...'), h('div', { class: 'os-prog os-on' }, h('i')), tag());
      later(T.ideInstall, () => {
        S.ideInstalled = true; w.data.page = 'done';
        refreshDesktop();
        emit('os:ideInstalled', {});
        const run = h('input', { type: 'checkbox', class: 'os-chk', checked: true });
        put(body, h('div', { class: 'os-ii-h' }, 'Installation finished'), h('label', { class: 'os-ii-c' }, run, 'Run Arduino IDE'),
          tag(), h('div', { class: 'os-ii-b' }, h('button', { class: 'os-btn os-btn-p', 'data-g': 'ii-finish', onclick: () => { closeWin(w); if (run.checked) openIde(); } }, 'Finish')));
      });
    };
    first();
  }

  /* ---------------------------------------------------------------------------------------- Arduino IDE (W8-W11) */
  const IDE = { w: null, file: null, board: null, port: null, busy: false, ui: null };
  function openIde(file) {
    if (IDE.w && wins.includes(IDE.w)) { focusWin(IDE.w); if (file) ideLoad(file); return IDE.w; }
    IDE.board = IDE.board || null;
    const w = openWin({ app: 'ide', title: `Arduino IDE ${IDE_VER}`, icon: 'ide', w: 1180, h: 760, cls: 'os-ide-win' });
    IDE.w = w;
    const menubar = h('div', { class: 'os-ide-mb' }, ['File', 'Edit', 'Sketch', 'Tools', 'Help'].map(m => h('button', { class: 'os-ide-mi', 'data-menu-anchor': '', 'data-g': m === 'Tools' ? 'ide-tools' : null, onclick: e => ideMenu(m, e.currentTarget) }, m)));
    const bVerify = h('button', { class: 'os-ide-rb', title: 'Verify', onclick: () => ideBuild(false) }, si('verify'));
    const bUpload = h('button', { class: 'os-ide-rb', title: 'Upload', 'data-g': 'ide-upload', onclick: () => ideBuild(true) }, si('upload'));
    const bDebug = h('button', { class: 'os-ide-rb os-dis', title: 'Start Debugging' }, si('debug'));
    const boardSel = h('button', { class: 'os-ide-bs', 'data-g': 'ide-board', 'data-menu-anchor': '', onclick: () => boardDrop() }, ic('usb', 'os-ide-usb'), h('span', { class: 'os-ide-bst' }, 'Select Board'), si('chevd', 'os-si os-si-s'));
    const toolbar = h('div', { class: 'os-ide-tb' }, bVerify, bUpload, bDebug, boardSel, h('span', { class: 'os-tb-sp' }), h('button', { class: 'os-ide-rb os-ide-rbs', title: 'Serial Plotter' }, si('plot')), h('button', { class: 'os-ide-rb os-ide-rbs', title: 'Serial Monitor' }, si('monitor')));
    const side = h('div', { class: 'os-ide-side' }, ['open', 'board', 'library', 'debug', 'search'].map(k => h('span', { class: 'os-ide-sb' }, si(k))));
    const tabs = h('div', { class: 'os-ide-tabs' });
    const code = h('div', { class: 'os-ide-code', tabindex: '0' });
    const output = h('div', { class: 'os-ide-out' }, h('div', { class: 'os-ide-outh' }, 'Output'), h('div', { class: 'os-ide-outb' }));
    const notes = h('div', { class: 'os-ide-notes' });
    const status = h('div', { class: 'os-ide-st' });
    w.body.append(h('div', { class: 'os-ide' }, menubar, toolbar, h('div', { class: 'os-ide-main' }, side, h('div', { class: 'os-ide-ed' }, tabs, code, output, notes)), status));
    IDE.ui = { boardSel, tabs, code, output: output.lastChild, notes, status, bUpload, bVerify };
    w.onClose = () => { IDE.w = null; IDE.file = null; IDE.ui = null; if (IDE.poll) stopTimer(IDE.poll); };
    IDE.poll = every(1000, () => ideStatus());   // the IDE watches the serial ports (SIMULATED interval)
    ideRender();
    if (file) ideLoad(file);
    return w;
  }
  function ideLoad(path) {
    IDE.file = path;
    const name = dirName(path).replace(/\.ino$/, '');
    if (IDE.w) { IDE.w.title = `${name} | Arduino IDE ${IDE_VER}`; IDE.w.titleEl.textContent = IDE.w.title; renderTaskbar(); }
    ideRender();
    emit('os:fileOpened', { name: dirName(path), app: 'ide' });
  }
  function hl(text) {   // tiny C++ highlighter for the editor
    if (text == null) return '<span class="os-hl-red">// (author / copyright line not reproduced on this site)</span>';
    let s = esc(text);
    const ci = s.indexOf('//');
    let tail = '';
    if (ci >= 0) { tail = '<span class="os-hl-c">' + s.slice(ci) + '</span>'; s = s.slice(0, ci); }
    s = s.replace(/^(\s*)(#include)/, '$1<span class="os-hl-p">$2</span>')
      .replace(/(&lt;[\w.]+&gt;|&quot;[^&]*&quot;)/g, '<span class="os-hl-s">$1</span>')
      .replace(/\b(class|public|private|virtual|double|int|void|return|const|float|bool|unsigned|long|if|else|for|while)\b/g, '<span class="os-hl-k">$1</span>');
    return s + tail;
  }
  function ideRender() {
    const u = IDE.ui; if (!u) return;
    if (IDE.file) {
      u.tabs.replaceChildren(h('div', { class: 'os-ide-tab os-on' }, dirName(IDE.file)));
      u.code.replaceChildren(...FW_LINES.map(([n, t]) => h('div', { class: 'os-ide-cl' }, h('span', { class: 'os-ide-ln' }, String(n)), h('span', { class: 'os-ide-ct', html: hl(t) }))),
        h('div', { class: 'os-ide-cl os-ide-more' }, h('span', { class: 'os-ide-ln' }, '\u22ee'), h('span', { class: 'os-ide-ct' }, `\u2026 the firmware continues (${INO}, 184,360 bytes)`)));
    } else {
      u.tabs.replaceChildren();
      u.code.replaceChildren(h('div', { class: 'os-ide-empty' }, h('div', null, 'No sketch open'), h('div', { class: 'os-ide-empty-s' }, 'File \u2192 Open...')));
    }
    ideStatus();
  }
  function ideStatus() {
    const u = IDE.ui; if (!u) return;
    const ps = ports();
    const portOk = IDE.port && ps.some(p => p.device === IDE.port);
    u.boardSel.querySelector('.os-ide-bst').textContent = IDE.board ? IDE.board : 'Select Board';
    u.boardSel.classList.toggle('os-ide-bs-on', !!(IDE.board && portOk));
    put(u.status, h('span', { class: 'os-tb-sp' }), h('span', null, sim('Ln 1, Col 1', 'cursor position')),
      IDE.board ? h('span', null, IDE.port ? `${IDE.board} on ${IDE.port}` : IDE.board, IDE.port && !portOk ? sim(' [not connected]', 'IDE wording not in the documents') : null) : null,
      si('bell', 'os-si'), si('panel', 'os-si'));
  }
  function ideMenu(name, anchor) {
    const was = openMenus.some(m => m.dataset.menubar === name);
    closeMenus();   // one menu at a time (also closes the board drop-down); a second click on the same title just closes it
    if (was) return;
    const a = anchorPos(anchor);
    const x = a.x, y = a.y + a.h;
    const ps = ports();
    const items = name === 'File' ? [{ label: 'Open...', key: 'Ctrl+O', g: 'ide-open', act: () => ideOpenDialog() }, { sep: true }, { label: 'Quit', key: 'Ctrl+Q', act: () => closeWin(IDE.w) }]
      : name === 'Tools' ? [   // README L76-77: Tools -> Board / Tools -> Port. The other Tools items are not in the documents.
        { label: IDE.board ? `Board: "${IDE.board}"` : 'Board', g: 'ide-tools-board', sub: [{ label: BOARD, g: 'ide-tools-board-mega', act: () => { IDE.board = BOARD; ideStatus(); } }] },
        { label: IDE.port ? `Port: "${IDE.port}"` : 'Port', g: 'ide-tools-port', sub: ps.length ? ps.map(p => ({ label: p.device, g: 'ide-tools-port-' + p.device, act: () => { IDE.port = p.device; ideStatus(); } }))
          : [{ label: 'No ports', disabled: true }] }]
      : [{ label: '(not used in this practice)', disabled: true }];
    showMenu(items, x, y, { classic: true }).dataset.menubar = name;
  }
  function boardDrop() {   // MAN p4: the "Select Board" drop-down lists the detected boards with their ports
    if (menus.querySelector('.os-ide-dd')) { closeMenus(); return; }
    closeMenus();
    const a = anchorPos(IDE.ui.boardSel);
    const ps = ports();
    const pop = h('div', { class: 'os-pop os-ide-dd', style: `left:${a.x}px;top:${a.y + a.h + 2}px;width:${Math.max(280, a.w)}px` },
      ps.map(p => h('button', { class: 'os-ide-ddi' + (IDE.port === p.device && IDE.board ? ' os-on' : ''), 'data-g': 'ide-board-mega', onclick: () => { IDE.board = BOARD; IDE.port = p.device; closeMenus(); ideStatus(); } },
        ic('usb', 'os-ide-usb'), h('span', null, h('span', { class: 'os-ide-ddn' }, BOARD), h('span', { class: 'os-ide-ddp' }, p.device)))),
      h('button', { class: 'os-ide-ddi os-ide-ddo', onclick: () => { closeMenus(); hint(ps.length ? 'Interface Manual p. 4: "Select the Arduino" in this list.' : 'No port is listed: README.txt STEP 2 starts with "Connect your Arduino Mega 2560 via USB".'); } }, 'Select other board and port...'));
    menus.append(pop); openMenus.push(pop);
  }
  function ideOpenDialog() {
    // SIMULATED: the IDE's open-file dialog is not shown in the documents (README L74 "File -> Open -> navigate to this folder")
    const w = openWin({ app: 'opendlg', title: 'Open', icon: 'folder', w: 760, h: 480, dialog: true, modalFor: IDE.w, cls: 'os-od-win' });
    let path = S.extracted ? REL : DL, sel = null;
    const list = h('div', { class: 'os-od-list' });
    const nameIn = h('input', { class: 'os-inp', readonly: true });
    const addr = h('div', { class: 'os-od-addr' });
    const navEl = h('div', { class: 'os-od-nav' }, [['Desktop', DESKTOP], ['Downloads', DL], ['Documents', USER + '\\Documents']].map(([l, p]) => h('button', { class: 'os-ex-nv', onclick: () => go(p) }, si(l === 'Downloads' ? 'down' : l === 'Desktop' ? 'desk' : 'docs'), h('span', null, l))));
    const openBtn = h('button', { class: 'os-btn os-btn-p', onclick: () => doOpen() }, 'Open');
    w.body.append(h('div', { class: 'os-od' }, h('div', { class: 'os-od-top' }, h('button', { class: 'os-ib', onclick: () => { const p = parentOf(path); if (p && p.length > USER.length) go(p); } }, si('up')), addr),
      h('div', { class: 'os-od-main' }, navEl, list),
      h('div', { class: 'os-od-foot' }, h('span', null, 'File name:'), nameIn, h('span', { class: 'os-od-ft' }, 'Sketch files'), openBtn, h('button', { class: 'os-btn', onclick: () => closeWin(w) }, 'Cancel')),
      simTag('The IDE\'s open-file dialog is not shown in the documents.')));
    function go(p) { if (listDir(p) == null) return; path = p; sel = null; render(); }
    function render() {
      addr.textContent = path;
      nameIn.value = sel && !sel.isDir ? sel.name : '';
      list.replaceChildren(...listDir(path).map(f => {
        const r = h('div', { class: 'os-ex-row' + (sel === f ? ' os-sel' : ''), 'data-g': 'od:' + f.name }, h('span', { class: 'os-c-name' }, h('span', { class: 'os-ex-ri' }, ic(f.icon, 'os-ic')), h('span', { class: 'os-ex-nm' }, f.name)), h('span', { class: 'os-c-type' }, f.type));
        r.addEventListener('click', () => { sel = f; render(); });
        r.addEventListener('dblclick', () => { sel = f; doOpen(); });
        return r;
      }));
      if (!list.children.length) list.append(h('div', { class: 'os-ex-empty' }, 'This folder is empty.'));
    }
    function doOpen() {
      if (!sel) return;
      if (sel.isDir) { go(sel.path); return; }
      if (sel.kind !== 'ino') { hint('README.txt STEP 2: Open "2026-06-04_OpenEvo_Firmware_V1.ino".'); return; }
      const f = sel.path; closeWin(w); ideOpenFile(f);
    }
    render();
  }
  function ideOpenFile(path) {
    if (!path.endsWith('.ino')) return;
    const inSketchFolder = parentOf(path) === SKETCH_DIR;
    if (inSketchFolder) { openIde(path); return; }
    if (IDE.file === SKETCH_DIR + '\\' + INO && IDE.w) { focusWin(IDE.w); return; }
    // W9: the IDE asks to move the file into a folder named like the sketch (message DERIVED: V1.1 name in the manual's template)
    const owner = IDE.w && wins.includes(IDE.w) ? IDE.w : null;
    const w = openWin({ app: 'moving', title: 'Moving', icon: 'info', w: 560, h: 196, dialog: true, modalFor: owner, cls: 'os-mv-win' });
    const ok = h('button', { class: 'os-btn os-btn-focus', 'data-g': 'mv-ok', onclick: () => {
      closeWin(w);
      S.sketchFolder = true; S.sketchAt = new Date();   // MAN p5: the release folder gains the sketch folder, the .ino leaves the top level
      refreshExplorers();
      openIde(SKETCH_DIR + '\\' + INO);
    } }, 'OK');
    const cancel = h('button', { class: 'os-btn', onclick: () => closeWin(w) }, 'Cancel');   // SIMULATED: what Cancel does is UNKNOWN; nothing opens
    w.body.append(h('div', { class: 'os-mv' }, h('div', { class: 'os-mv-m' }, ic('info', 'os-mv-i'),
      h('div', null, `The file "${INO}" needs to be inside a sketch folder named "${SKETCH}".`, h('br'), 'Create this folder, move the file, and continue?')),
    h('div', { class: 'os-mv-b' }, ok, cancel)));
    w.onKey = e => { if (e.key === 'Enter') ok.click(); };   // OK is the default button (MAN p4)
  }
  function ideNote(content, { kind = 'info', close = true, sticky = false, g } = {}) {
    const u = IDE.ui; if (!u) return null;
    const n = h('div', { class: 'os-ide-note os-ide-note-' + kind, 'data-g': g || null }, ic('info', 'os-ide-ni'), h('div', { class: 'os-ide-nt' }, content),
      close ? h('button', { class: 'os-ide-nx', 'aria-label': 'Dismiss', onclick: () => n.remove() }, si('close')) : null);
    u.notes.append(n);
    if (!sticky && kind !== 'progress') later(12000, () => n.remove());
    return n;
  }
  function ideBuild(upload) {
    const u = IDE.ui; if (!u || IDE.busy) return;
    if (!IDE.file) { ideNote(sim('No sketch is open.', 'IDE message not in the documents')); return; }
    if (upload && IDE.board !== BOARD) { ideNote(sim('Please select a board first.', 'IDE message not in the documents')); boardDrop(); return; }
    if (upload && !IDE.port) { ideNote(sim('No port selected.', 'IDE message not in the documents')); return; }
    IDE.busy = true;
    for (const n of [...u.notes.children]) n.remove();
    u.output.replaceChildren(h('div', { class: 'os-ide-ol os-sim', title: 'Simulated: the compiler and upload log is not in the documents' },
      '\u2039 simulated: compiler output. The firmware #includes libraries (PID_v1, RTClib, LiquidCrystal_I2C, Adafruit_Sensor, Adafruit_TSL2591, StateMachine, Adafruit_TLC5947, Adafruit_MotorShield) that no V1.1 README or manual step installs; this practice assumes they are installed. \u203a'));
    const prog = ideNote(h('div', null, sim('Compiling sketch\u2026', 'IDE progress text not in the documents'), h('div', { class: 'os-prog os-on' }, h('i'))), { kind: 'progress', close: false });
    later(T.compile, () => {
      if (!IDE.ui) { IDE.busy = false; return; }
      if (!upload) { prog?.remove(); IDE.busy = false; ideNote(sim('Done compiling.', 'IDE message not in the documents')); return; }
      const port = IDE.port;
      const fail = why => { prog?.remove(); IDE.busy = false; ideNote(sim(why, 'IDE error text not in the documents'), { kind: 'err', sticky: true }); emit('os:firmwareUploaded', { ok: false, board: IDE.board, port }); };
      if (!ports().some(p => p.device === port)) return fail(`Upload failed: no board on ${port}.`);
      if (link?.isOpen) return fail(`Upload failed: ${port} is in use by another program.`);
      prog.querySelector('.os-sim').textContent = 'Uploading\u2026';
      later(T.upload, () => {
        if (!IDE.ui) { IDE.busy = false; return; }
        if (!ports().some(p => p.device === port)) return fail(`Upload failed: no board on ${port}.`);
        if (link?.isOpen) return fail(`Upload failed: ${port} is in use by another program.`);
        prog?.remove(); IDE.busy = false;
        try { fw?.flash?.(INO); } catch (e) { console.error(e); }
        S.firmwareUploaded = true;
        ideNote('Done uploading.', { sticky: true, g: 'ide-done' });   // MAN p4 lower-right (README L79 writes it without the period)
        emit('os:firmwareUploaded', { ok: true, board: BOARD, port });
      });
    });
  }

  /* ---------------------------------------------------------------------------------------- guide / show me */
  // The next control to use toward a laptop goal (practice_design.md section 5). Returns { g, act } | { wait } | null (done).
  const vis = w => w && wins.includes(w) && !w.min;
  const exAt = p => [...explorers].reverse().find(ex => vis(ex.w) && ex.path === p);
  const anyEx = () => [...explorers].reverse().find(ex => vis(ex.w));
  const ctxOpen = g => !!menus.querySelector(`[data-g="${g}"]`);
  function openFileStep(dirChain, fileName) {   // dirChain: folders from Downloads down to the folder holding the file
    const target = dirChain[dirChain.length - 1];
    if (exAt(target)) return { g: 'f:' + fileName, act: 'dbl' };
    for (let i = dirChain.length - 2; i >= 0; i--) if (exAt(dirChain[i])) return { g: 'f:' + dirName(dirChain[i + 1]), act: 'dbl' };
    if (anyEx()) return { g: 'nav-downloads', act: 'click' };
    return { g: 'tb-files', act: 'click' };
  }
  function browserStep(routeKey, tileG) {
    if (!vis(B.w)) return { g: 'tb-browser', act: 'click' };
    const r = B.active?.route;
    if (r === routeKey) return null;
    if (routeKey === 'pyrel' && r === 'pydl') return { g: 'py-dl-version', act: 'click' };
    if (r === 'newtab') return { g: tileG, act: 'click' };
    return { g: 'addr', act: 'nav', url: routeKey === 'pyrel' ? PY_REL : routeKey === 'ard' ? ARD : IFACE_URL };
  }
  function resolveGuide(goal) {
    const busy = ['pyinst', 'ideinst'].map(a => findWin(w => w.app === a)).find(w => w?.data.page === 'progress');
    switch (goal) {
      case 'pythonInstalledPath': {
        if (S.pythonInstalled && S.pythonPath) {   // like ideInstalled: Show me also closes the finished installer
          const done = findWin(w => w.app === 'pyinst' && w.data.page === 'done');
          if (done) return { g: 'pi-close', act: 'click' };
          if (!findWin(w => w.app === 'pyinst' && w.data.page === 'progress')) return null;
        }
        const pi = findWin(w => w.app === 'pyinst');
        if (pi) { if (pi.data.page === 'progress') return { wait: true }; if (pi.data.page === 'done') return { g: 'pi-close', act: 'click' }; return pi.data.pathChk.checked ? { g: 'pi-install', act: 'click' } : { g: 'pi-path', act: 'click' }; }
        if (S.pyDownloaded) { if (ctxOpen('dl-open-py')) return { g: 'dl-open-py', act: 'click' }; return openFileStep([DL], PY_EXE); }
        if (B.downloads.some(d => d.kind === 'py' && !d.done)) return { wait: true };
        return browserStep('pyrel', 'nt-python') || { g: 'py-win64', act: 'click' };
      }
      case 'ideInstalled': {
        if (S.ideInstalled) { const ii = findWin(w => w.app === 'ideinst'); return ii ? { g: 'ii-finish', act: 'click' } : null; }
        const ii = findWin(w => w.app === 'ideinst');
        if (ii) return ii.data.page === 'progress' ? { wait: true } : { g: 'ii-install', act: 'click' };
        if (S.ideDownloaded) { if (ctxOpen('dl-open-ide')) return { g: 'dl-open-ide', act: 'click' }; return openFileStep([DL], S.ideMsi ? IDE_MSI : IDE_EXE); }
        if (B.downloads.some(d => d.kind === 'ide' && !d.done)) return { wait: true };
        const st = browserStep('ard', 'nt-arduino'); if (st) return st;
        const pg = B.active.scroll.querySelector('.os-ard');
        if (pg && pg.dataset.sel !== '0' && pg.dataset.sel !== '1') return pg.querySelector('.os-ard-list.os-on') ? { g: 'ard-opt-win', act: 'click' } : { g: 'ard-os', act: 'click' };
        return { g: 'ard-download', act: 'click' };
      }
      case 'extractedAndInstalled': {
        if (!S.extracted) {
          if (findWin(w => w.app === 'extract')) return menusBusy() ? { wait: true } : { g: 'ex-extract', act: 'click' };
          if (ctxOpen('ctx-extract')) return { g: 'ctx-extract', act: 'click' };
          if (exAt(DL)) return { g: 'f:' + ZIP, act: 'ctx' };
          if (anyEx()) return { g: 'nav-downloads', act: 'click' };
          return { g: 'tb-files', act: 'click' };
        }
        if (S.installerOk) return null;
        if (findWin(w => w.app === 'console-install')) return { wait: true };
        if (findWin(w => w.app === 'secwarn')) return { g: 'sw-run', act: 'click' };
        return openFileStep([DL, XPATH, REL], WIN_INST);
      }
      case 'firmwareUploaded': {
        if (S.firmwareUploaded && !IDE.busy) return null;
        if (findWin(w => w.app === 'moving')) return { g: 'mv-ok', act: 'click' };
        if (IDE.w && IDE.file) {
          if (IDE.busy) return { wait: true };
          if (!(IDE.board === BOARD && IDE.port && ports().some(p => p.device === IDE.port))) return menus.querySelector('.os-ide-dd') ? (ports().length ? { g: 'ide-board-mega', act: 'click' } : { wait: true }) : { g: 'ide-board', act: 'click' };
          return { g: 'ide-upload', act: 'click' };
        }
        if (!S.ideInstalled) return { wait: true };
        return S.sketchFolder ? openFileStep([DL, XPATH, REL, SKETCH_DIR], INO) : openFileStep([DL, XPATH, REL], INO);
      }
      case 'interfaceOpen': {
        if (P.tab && B.active === P.tab && vis(B.w)) return null;
        if (P.con && !P.con.closed && !P.serverUp && !P.con.waiting) return { wait: true };
        if (P.serverUp) { if (vis(B.w) && P.tab) { return { g: 'tab-iface', act: 'click' }; } return browserStep('iface', 'nt-iface') || { wait: true }; }
        if (findWin(w => w.app === 'console-run')) return { wait: true };
        if (S.shortcut && !anyEx()) return { g: 'di-shortcut', act: 'dbl' };
        return openFileStep([DL, XPATH, REL], WIN_RUN);
      }
      default: return busy ? { wait: true } : null;
    }
  }
  const menusBusy = () => !!findWin(w => w.app === 'extract' && w.el.querySelector('.os-prog.os-on'));
  let guideGoal = null, guideTimer = null, guideEl = null;
  function applyGuide() {
    guideEl?.classList.remove('os-guide'); guideEl = null;
    if (!guideGoal) return;
    const st = resolveGuide(guideGoal);
    if (!st || !st.g) return;
    const t = findTarget(st.g);
    if (t) { t.classList.add('os-guide'); guideEl = t; }
  }
  function findTarget(g) {
    if (g === 'tab-iface') return B.tabStrip?.children[B.tabs.indexOf(P.tab)] || null;
    const all = [...el.querySelectorAll(`[data-g="${CSS.escape(g)}"]`)].filter(n => n.offsetParent !== null || n.closest('.os-menus'));
    // prefer an element in the top-most visible window
    let best = null, bz = -1;
    for (const n of all) { const w = n.closest('.os-win'); if (w?.classList.contains('os-minimized')) continue; const z = w ? +w.style.zIndex : (n.closest('.os-menus') ? 1e9 : 0); if (z >= bz) { bz = z; best = n; } }
    return best;
  }
  function guide(goal) {
    guideGoal = goal || null;
    if (guideTimer) { clearInterval(guideTimer); guideTimer = null; }
    if (guideGoal) guideTimer = setInterval(applyGuide, 350);
    applyGuide();
  }
  async function showMe(goal) {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 80; i++) {
      if (destroyed) return false;
      const st = resolveGuide(goal);
      if (!st) return true;
      if (st.wait || !st.g) { await sleep(400); continue; }
      if (st.act === 'nav') { if (B.active) navigate(B.active, st.url); await sleep(500); continue; }
      const t = findTarget(st.g);
      if (!t) { await sleep(300); continue; }
      t.classList.add('os-guide', 'os-guide-press');
      await sleep(650);
      t.classList.remove('os-guide-press');
      const r = t.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (st.act === 'dbl') t.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: cx, clientY: cy }));
      else if (st.act === 'ctx') t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
      else t.click();
      t.classList.remove('os-guide');
      await sleep(350);
    }
    return false;
  }

  /* ---------------------------------------------------------------------------------------- presets / state */
  function resetAll() {
    clearTimers();
    closeMenus();
    unmountIface(true);
    for (const w of [...wins]) { w.onClose = null; w.el.remove(); }
    wins.length = 0; active = null; explorers.clear(); cascade = 0;
    Object.assign(P, { con: null, running: false, serverUp: false, hb: 0, hbTimer: null, mem: 0, iface: null, pageEl: null, unsub: null, tab: null, clientId: null, lastConsole: '', everConn: false, ifaceLoop: false, ifaceMem: false });
    Object.assign(B, { w: null, tabs: [], active: null, flyout: null, downloads: [] });
    Object.assign(IDE, { w: null, file: null, board: null, port: null, busy: false, ui: null, poll: null });
    hintBox.classList.remove('os-on');
    park.replaceChildren();
    S = fresh();
  }
  function preset(p = {}) {
    resetAll();
    const t = new Date(Date.now() - 60000);   // SIMULATED: earlier steps happened "a minute ago"
    if (Object.values(p).some(Boolean)) S.t0 = new Date(Date.now() - 120000);   // ... and the zip was downloaded before them
    if (p.pythonInstalled) { S.pythonInstalled = true; S.pythonPath = p.pythonPath !== false; S.pyDownloaded = true; S.pyDlAt = t; }
    if (p.ideInstalled) { S.ideInstalled = true; S.ideDownloaded = true; S.ideDlAt = t; }
    if (p.extracted) { S.extracted = true; S.extractedAt = t; }
    if (p.packagesInstalled) { S.packagesInstalled = true; S.installerOk = true; S.askInstall = false; }
    if (p.firmwareUploaded) { S.firmwareUploaded = true; S.sketchFolder = true; S.sketchAt = t; }
    refreshDesktop();
    if (p.interfaceRunning && S.pythonInstalled && S.pythonPath && S.packagesInstalled && S.extracted) {
      // the run console with its startup block already printed (install_launch.md W12 + section 5)
      const tm = openTerminal({ title: 'Command Prompt', app: 'console-run', w: 900, h: 560, x: 70, y: 40, onCloseClick: () => { killProcess(); closeWin(tm.w); } });
      P.con = tm; tm.w.data.script = 'run';
      tm.onClosed = () => { if (P.con === tm) { killProcess(); P.con = null; } };
      tm.onKey = e => { if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) { e.preventDefault(); ctrlC(); return true; } return false; };
      tm.print([C('cyan', RULE)]); tm.print([C('cyan', '  Starting OpenEvo Interface (V1.1 - June 17, 2026)')]); tm.print([C('cyan', RULE)]); tm.print('');
      tm.print([C('white', 'Browser will open at '), C('yellow', IFACE_URL)]); tm.print([C('grey', 'Press Ctrl+C to stop.')]); tm.print('');
      tm.print('Python ' + PY_VER);
      startProcess();
      for (const l of STARTUP_A) tm.print(l);
      tm.print(hasCfg() ? CFG_LOADED : CFG_NONE);
      for (const l of STARTUP_B) tm.print(l);
      tm.print(PINNED(fakeId()));
      serverUp();
      if (p.browserOpen) openBrowser(IFACE_URL); else openExplorer(REL);
    } else if (S.extracted) openExplorer(S.sketchFolder && !S.firmwareUploaded ? SKETCH_DIR : REL);
    applyGuide();
  }
  const state = () => ({
    pythonInstalled: S.pythonInstalled, pythonPath: S.pythonPath, ideInstalled: S.ideInstalled, extracted: S.extracted,
    packagesInstalled: S.packagesInstalled, firmwareUploaded: S.firmwareUploaded, interfaceRunning: S.interfaceRunning,
    browserOpen: !!(P.tab && vis(B.w) && B.active === P.tab),
    // extras
    serverUp: S.serverUp, pythonDownloaded: S.pyDownloaded, ideDownloaded: S.ideDownloaded, sketchFolder: S.sketchFolder,
    shortcut: S.shortcut, installerOk: S.installerOk, board: IDE.board, port: IDE.port,
  });

  /* ---------------------------------------------------------------------------------------- start */
  let destroyed = false;
  refreshDesktop();
  const onResize = () => { for (const w of wins) applyGeom(w); };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
  ro?.observe(el);

  return {
    el,
    get state() { return state(); },
    preset,
    get iface() { return P.iface; },
    guide,
    showMe,
    destroy() {
      destroyed = true;
      guide(null);
      resetAll();
      clearInterval(clockId);
      ro?.disconnect();
      el.remove();
      root.classList.remove('pm-os-host');
    },
  };
}

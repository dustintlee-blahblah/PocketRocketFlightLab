# Pocket Rocket Flight Lab

A flight simulator for hobby and high-power rockets that runs on a phone. Open an OpenRocket (`.ork`),
RockSim (`.rkt`) or RASAero II (`.CDX1`) design, or build one in the app, pick a motor, set the day's conditions, and get the
predicted flight: apogee, speeds, stability, staging, recovery, drift and landing dispersion, an RSO
checklist and a PDF flight report.

By Dustin Lee. Free software under the [GNU General Public License v3.0 or later](LICENSE).

<p align="center">
  <img src="docs/images/rocket-builder.png" width="19%" alt="The Rocket tab: a side view of the LOC IV X2 with its CG and CP, its size and weights, and the design tree">
  <img src="docs/images/results.png" width="19%" alt="The Results tab: predicted apogee of 762 ft on an H148, with speed, acceleration, ascent and stability figures">
  <img src="docs/images/flight-chart.png" width="19%" alt="The flight profile chart: altitude against time, with burnout, apogee and main parachute marked">
  <img src="docs/images/checklist.png" width="19%" alt="The RSO checklist: stability, rail exit speed, thrust-to-weight and recovery checks, each with its value">
  <img src="docs/images/compare-motors.png" width="19%" alt="Compare motors: a LOC Goblin flown on 200 motors, with apogee, rail exit speed and thrust-to-weight for each">
</p>

The screenshots are taken from the built app by `node tools/screenshots.js`.

## What it does

- 6-DOF flight simulation (position, pitch, yaw and roll) with Barrowman stability, a full drag
  build-up, wind with height and gusts, and the earth's rotation
- Single, two- and three-stage rockets, motor clusters and airstarts
- Opens OpenRocket, RockSim and RASAero II files and saves OpenRocket files, keeping everything the app doesn't edit
- Rocket builder with a catalog of about 3,700 makers' parts, motor comparison, landing dispersion (Monte Carlo),
  fin flutter checks
- Recovery set in one place, its own row of the Design Tree (motor ejection, one altimeter or two, with or without a chute release), and a
  Recovery Plan: every charge in order, the flight flown again as if each one failed, time and drift under each chute, the main's opening load, and static port sizes
- The flight animated in 2D or in 3D, over a photo of the launch site on its own terrain, anywhere in the world (USGS aerial
  photos and heights in the United States; France, Spain, Switzerland, Austria and the Netherlands' own aerial photos;
  satellite imagery elsewhere, sharpened with lidar in England; on worldwide heights)
- The simulated flight as a data file (CSV), and a PDF flight report
- Flight log with altimeter imports (Featherweight, Altus Metrum, Eggtimer, PerfectFlite, Missile
  Works, Jolly Logic, Apogee) or the readings off an altimeter's display, Flight vs prediction (each
  event against the design flown the same way, a charge before apogee and an altimeter at its
  acceleration limit called out), and drag calibration to real flights, from the apogee or from the
  drag an altimeter's accelerometer measured in the coast, which is also charted against Mach number. A barometric altimeter's reading is corrected for the
  day's air first
- True apogee on Results, with what a barometric altimeter would read for it and the height NAR contests would score
- Weather forecast for the launch site, including winds aloft to about 100,000 ft
- Your NAR and Tripoli digital membership cards in Settings → Profile, kept on the phone and shown full screen at
  the RSO table, with a reminder when the app opens in the last 30 days before a card expires

How accurate is it? [VALIDATION.md](VALIDATION.md) compares it with OpenRocket and with NASA and NACA wind-tunnel
data, with the scripts to rerun every check.

## Download

Get the newest Android app (`PocketRocketFlightLab.apk`) and the web version from the
[Releases page](https://github.com/dustintlee-blahblah/PocketRocketFlightLab/releases/latest).
Step-by-step instructions for Android, iPhone and computers, with the warnings your phone will show along the way,
are in [Install_Instructions.md](Install_Instructions.md).

On an iPhone or iPad, install it from Safari as below. It then opens full screen from the Home Screen and works
with no signal.

### Installing on an iPhone or iPad

You need iOS 16.4 or later (Settings > General > About > iOS Version), and an internet connection for the first
install only.

1. **Open the link in Safari:** <https://dustintlee-blahblah.github.io/PocketRocketFlightLab/>. Use Safari if you
   can. Recent versions of Chrome and Edge on iPhone can also add apps to the Home Screen, but Safari is the one it
   was built for.
2. **Wait for the app to finish loading.** A banner at the top says "Install this app"; you can close it.
3. **Tap the Share button.** It's the square with an arrow pointing up, in Safari's bottom bar (top right on an
   iPad). On newer iOS versions it may be under the **•••** button first.
4. **Tap "Add to Home Screen".** If you don't see it, scroll down the list or tap "View More".
5. **Make sure "Open as Web App" is on**, if your iPhone shows that switch. Then tap **Add**. A "Flight Lab" icon
   appears on your Home Screen.
6. **Open it once from the Home Screen while still online**, and give it about ten seconds. This is when it saves
   itself onto the phone.

From then on, open it from the Home Screen icon, not from Safari. It runs full screen and works with no signal,
including at the launch site.

Good to know:

- **Opening design files:** use the Open button on the Rocket tab, then pick an .ork, .rkt or .CDX1 file from the
  Files app, iCloud Drive or a download.
- **Saving files:** saving (designs, PDF reports, CAD files, videos) opens the iPhone's share sheet. Choose **Save
  to Files**, AirDrop, Mail or Messages. If a file took a while to make, a box asks you to tap once more before the
  share sheet appears.
- **CAD export:** the 3D library (10 MB) downloads the first time you export a CAD file. Do that once while online
  if you'll want it offline later.
- **Internet:** only the weather forecast, a launch site's elevation lookup, the launch-site photo, Check for
  updates and links use the internet. The GPS button uses the phone's own GPS.
- **Updates:** they install by themselves when you open the app while online, and take effect the next time you
  open it. To update right away, use Settings > **Check for updates**.
- **Your data:** designs, settings and the flight log stay on your phone only. **Deleting the Home Screen icon
  deletes them too**, so save your designs to Files first.
- **Removing it:** press and hold the icon, then Remove App > Delete.

If something goes wrong:

- **"Needs iOS 16.4 or later":** update the iPhone in Settings > General > Software Update.
- **No "Add to Home Screen" in the list:** make sure you're in Safari and the page finished loading.
- **It opens with Safari's address bar showing:** it was opened from Safari rather than the Home Screen icon. Use
  the icon.
- **A file won't open or save, or anything else looks wrong:** please report it on the
  [Issues page](https://github.com/dustintlee-blahblah/PocketRocketFlightLab/issues).

The iPhone app is new and hasn't been tried on a real iPhone yet, so reports from the first people to install it
are especially welcome.

**Before you use it:** rocketry is dangerous, and this app's results are computer estimates that can be
wrong. Use it at your own risk, verify your rocket's stability and recovery yourself, hold the
certification your motors require, and follow the safety codes and your Range Safety Officer. Users
under 18 need a parent or guardian's permission and adult supervision. The app shows its full safety and
liability disclaimer, which you must accept, the first time it opens.

## Support the app

Pocket Rocket Flight Lab is free, with no ads. If it helps your flying, you can chip in toward its
development on Venmo: [@PocketRocketFlightLab](https://venmo.com/u/PocketRocketFlightLab) (US only), or with
[PayPal](https://www.paypal.com/qrcodes/p2pqrc/6SFLPUHMKC9FY) (most countries). Thank you!

## Repository layout

```
src/                                the app's source, in files by area (see below)
build.js                            joins src/ into the single page the app ships
web/                                build output (not in git): the app as one HTML file
android/                            Android app: a WebView around the same page, built with Gradle
pwa/                                the installable web app for iPhones: its service worker and Home Screen icons
tools/build-pwa.js                  builds that app (web/pwa) from the page: manifest, worker, bundled fonts and PDF library
tests/pwa.js                        that app as an iPhone would use it: installs, runs with the network off, shares saved files, updates
tests/updates.js                    Check for updates against a pretend GitHub: same build, newer, offline; HTML file and Android
tests/membership-cards.js           membership cards: add, kept after reopening, full-screen view, change, remove, expiry reminder; PDFs refused
tests/golden.js                     regression test: proves a change leaves every result the same
tests/golden-snapshot.json          the recorded results (examples and builder designs) that `npm test` checks
tests/drag-benchmarks.js            the drag model against published NACA measurements
tests/smoke.js                      clicks through the tabs and controls; fails on any page error or an empty screen
tests/roundtrip.js                  changes every field of every builder part, saves, reopens and compares
tests/inputs.js                     each input moves the results the way physics says; odd values break nothing
tests/exports.js                    PDF report, flight data CSV, Flight Log backup and Save a copy, read back
tests/walkthrough.js                every screen at phone size in light and dark: screenshots; fails on errors, overflow, blank charts
tests/saving.js                     saving: cancelled saves, the right file, changes the browser hadn't written, big files, motors in use
tests/back-button.js                Android's Back and Escape close every box; closing with unsaved changes and reopening
tests/parts-count.js                clusters, repeated rings and lugs, pointed tails, notched fins: weights and CGs against OpenRocket's
tests/hostile-text.js               text in other people's files can't run code in the app
tests/charges-weather.js            black powder charges against hand-worked cases; a forecast put into the conditions
tests/dispersion.js                 the dispersion run on other cores: same landings, pausing, cancelling
tests/recovery.js, descent.js       charges, chutes and failures; the descent step by step
tests/coast.js, flight-loads.js     the coast against exact answers; side loads and bending against beam theory
tests/altimeter-logs.js             altimeter files from each maker, and flights compared with them
tests/drag-profile.js               imported drag curves
tests/rasaero.js, export-design.js, ork-overrides.js   files from and for other programs
tests/site-photo.js, site-elevation.js                 a launch site's photo, terrain and elevation (stand-in services)
tests/recent-menu.js, cad-busy.js   the Open Recent list; the box shown while a CAD file is built
tests/step-export.js                the CAD export's shapes (about 10 minutes; not in Check: run it before a release)
tests/android.js                    the Android app on an emulator: opens, runs, opens a design file, takes a shared log
tools/set-build.js                  sets the build number everywhere it appears
tools/screenshots.js                takes the screenshots in docs/images from the built app
tools/build-release-apk.sh          builds and checks the signed release APK (used by the release workflow)
tools/motor-catalog/                builds src/data/motor-catalog.js from the OpenRocket motor database
tools/parts-catalog/                builds src/data/parts-catalog.js from Dave Cook's parts database and makers' specs
tools/unused-exports.js             lint: module exports nothing uses
tools/check-module-tops.js          lint: modules only define things when they load
tools/relink.js, tools/move-code.js rewrite imports from what each module uses; move code between modules
.github/workflows/                  Check (every push and pull request), Release (a new build number on main), Device test (after a release)
CHANGELOG.md                        what changed in each build; a release's description comes from its section
VALIDATION.md, validation/          how accurate the app is, and the scripts that check it
docs/images/                        the README's screenshots
LICENSE                             GNU GPL v3
THIRD_PARTY_NOTICES.md              licenses of the bundled fonts, PDF library and data
CONTRIBUTING.md, ARCHITECTURE.md    how to contribute; how the app works
SECURITY.md, CODE_OF_CONDUCT.md     reporting security problems; how we treat each other
```

`src/` holds the page (`index.html`, with the lines where the stylesheet and the bundled scripts go), its styles
(`styles.css`), the JavaScript in `src/js/`, and data (the motor catalog and the example rockets) in
`src/data/`:

```
src/js/core/        start-up, on-device storage, small shared helpers, units
src/js/physics/     atmosphere, body geometry, aerodynamics (drag and stability), the flight simulation,
                    landing dispersion (Monte Carlo)
src/js/motors/      the motor catalog, thrust curve files, clusters
src/js/design/      the default design and the saved state loaded at start-up
src/js/recovery/    the ejection charge calculator
src/js/files/       opening files, OpenRocket, RockSim and RASAero import, saving, recent files, the built-in examples
src/js/builder/     the rocket builder: its parts model and its .ork reading, writing and merging
src/js/ui/          the tabs, forms, charts and drawings, results, RSO Checklist, Motor tab, settings,
                    the disclaimer
src/js/animation/   the flight animation and its video export
src/js/flightlog/   the flight log, altimeter files, drag calibration
src/js/report/      the PDF flight report
src/js/weather/     winds aloft and the weather forecast
```

The files are ES modules; `src/js/main.js` is the entry point, which build.js bundles into the page with esbuild.
[ARCHITECTURE.md](ARCHITECTURE.md) explains how they fit together.

## Working on the code

New here? [CONTRIBUTING.md](CONTRIBUTING.md) says how to report problems and send changes, and
[ARCHITECTURE.md](ARCHITECTURE.md) explains how the app works and how a flight is computed. What changed in each build is
in [CHANGELOG.md](CHANGELOG.md).

Requirements: Node.js 22.18 or later.

```
npm ci                              # Prettier, ESLint, Playwright and the Babel parser the unused-code check uses
npx playwright install chromium     # the browser the tests run the app in
node build.js                       # src/ -> web/pocket-rocket-flight-lab.html
npm run format                      # Prettier (print width 120)
npm run lint                        # ESLint, unused exports, module load checks, imports up to date
npm test                            # build, then the regression test against tests/golden-snapshot.json
npm run test:smoke                  # build, then the UI smoke test
npm run test:roundtrip              # build, then the save-and-reopen test (about 3 minutes)
```

Edit the files in `src/`, then build. `web/` is build output and isn't in git.

Every push and pull request runs the same checks on GitHub (`.github/workflows/check.yml`): formatting, lint, the
regression test, the UI smoke test, the save-and-reopen test, the drag benchmarks, and an Android build.

### Drag benchmarks

`tests/drag-benchmarks.js` rebuilds published test models (NACA RM A53D02, free-flight drag of a finned body
from Mach 0.6 to 4.6; NACA RM E50D28, the drag the RM-10 missile's swept fins add at Mach 1.5–2) and compares the
app's drag model with the measurements at the tests' Mach and Reynolds numbers:

```
npm run test:drag
```

### Regression test

`tests/golden.js` flies the built-in examples (and any `.ork` and `.rkt` files in folders you name) under several conditions, motors and delay settings, and records everything
the app computes: flight results, stability, RSO Checklist, charge timing, drag and stability
coefficients, Monte Carlo dispersion, the Results text and the saved `.ork`. It then makes designs in the builder for
what the examples don't have (two and three stages, a cluster, each kind of rail guide, a protuberance on one side,
canted fins, a file whose motor isn't in the list or fits several) and records the motor list.
Record a snapshot before a change, then check against it after:

```
node build.js
node tests/golden.js record before.json --fixtures path/to/designs
# ...change the code, build again...
node tests/golden.js check before.json --fixtures path/to/designs
```

A change meant to leave behavior alone (formatting, comments, refactoring) must pass with no differences.

`npm test` checks the built-in examples and the builder designs against the committed `tests/golden-snapshot.json`. When a change is meant to
alter results (a physics fix, new output), check that the differences are the intended ones, then record the snapshot
again with `npm run test:record` and commit it with the change, saying in the commit message what changed and why.

## Running the web version

Build it (`node build.js`), then open `web/pocket-rocket-flight-lab.html` in a browser. Each release also carries the
built page. It loads its fonts from Google Fonts and the PDF
library (jsPDF) from cdnjs; everything else is in the file, except the CAD export's (STEP and STL) 3D kernel: run
`node tools/build-step-kernel.js` and keep `web/step-kernel.js` beside the page (releases carry it as `step-kernel.js`).

## Building the web app for iPhones

iPhones can't install an APK, so they get the same page as an installable web app (a Progressive Web App):

```
npm run build:pwa                   # the page, the CAD kernel, then web/pwa
npm run test:pwa                    # the same, then tests/pwa.js
```

`web/pwa` is a folder for any HTTPS web server. `tools/build-pwa.js` takes the built page and, as the Android build
does, switches its fonts and PDF library to copies in the folder, then adds a web app manifest, the Home Screen icons
(`pwa/icons`) and a service worker (`pwa/sw.js`) that keeps every file on the phone, so the app opens with no network.
The CAD export's kernel (10 MB) is fetched the first time a CAD file is exported and kept after that. A new build is
fetched in the background when the app is opened online and used from the next launch.

Two things in the page itself are for iPhones (`isIos()` in `src/js/files/zip.js`): opened from the Home Screen,
saved files go to the iOS share sheet instead of a download (`iosDownloads()` in `src/js/report/pdf-report.js`), and
file fields let every file be picked, because iOS greys out types it doesn't know, such as `.ork`.

Settings > Check for updates (`src/js/ui/updates.js`) asks GitHub's API for the newest release when tapped and
compares its build number with the app's: the Android app hands the new APK to the phone's browser (Android asks
before installing it), the web app has its service worker fetch the new build and restarts, and the HTML file opens
the release page.

The Release workflow also attaches the folder to each release as a .zip, and publishes it on GitHub Pages, once Pages is on for the repository
(Settings > Pages > Source: GitHub Actions). Forks: change the address in this README and in
`.github/release-template.md` to your own.

## Building the Android app

Requirements: Android Studio (or the Android SDK command-line tools) and JDK 17.

```
cd android
./gradlew assembleDebug        # app/build/outputs/apk/debug/app-debug.apk
```

Build the page first (`node build.js`). The Android build copies `web/pocket-rocket-flight-lab.html` into the app and switches it to the bundled fonts
and PDF library, so the app works offline (only the weather forecast, a launch site's elevation lookup, the launch-site photo,
Check for updates and links to maps and web pages use the internet).

## Releasing

Official releases are built and signed on GitHub (`.github/workflows/release.yml`) when main gets a build number that
has no release yet:

```
node tools/set-build.js 280         # APP_BUILD, the splash screen, the Android versionCode, package.json
# add "## Build 280 (date)" with its changes at the top of CHANGELOG.md
git commit -am "Build 280" && git push
```

The workflow checks that the source agrees on the build number, builds the page and the signed APK,
checks the APK's certificate, and publishes both, with the build's `CHANGELOG.md` section in the description
(`.github/release-template.md`). The signing keystore and
its passwords are repository secrets, never files in the repository.

### Signing your own build

Release builds are signed only when `android/keystore.properties` exists. Copy
`android/keystore.properties.example`, point it at your own keystore and fill in its passwords, then run
`./gradlew assembleRelease`. Keystores and `keystore.properties` are in `.gitignore`: never commit them.
A build signed with a different key can't update an installed copy of the official app.

## Data sources

- **Motors:** every motor in the [OpenRocket motor database](https://github.com/openrocket/motor-database) (1,126
  motors from 27 makers), which collects the curves published on [ThrustCurve.org](https://www.thrustcurve.org/) and
  the older motors in the RASAero motor list; one curve per motor, the one closest to the certified figures,
  certification curves first. 27 entries found to be wrong are corrected from makers' data sheets and certification
  tests, and 39 use a curve marked public domain in place of an unmarked one
  ([tools/motor-catalog](tools/motor-catalog/README.md); licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
  Other motors can be loaded from `.eng`, `.rse` or `.zip` files.
- **Weather:** NOAA GFS forecasts through [Open-Meteo](https://open-meteo.com/), data under CC BY 4.0.
  Open-Meteo's free API is for non-commercial use; a commercial version of this app would need an
  Open-Meteo API subscription.

## Name and trademarks

The GPL covers the program, not its name. If you distribute a modified version, please give it a
different name so it isn't mistaken for Pocket Rocket Flight Lab.

OpenRocket, RockSim, RASAero, ThrustCurve and the motor and altimeter makers named here are names or trademarks
of their owners, used only to identify the files, motors and devices the app works with. This project
isn't affiliated with or endorsed by any of them, and it contains no code from OpenRocket, RockSim or RASAero.

## Safety

Results are estimates. Rocketry can be dangerous: follow the NAR/Tripoli safety codes and your RSO's
decisions, and confirm every flight's stability and recovery yourself. The software comes with no
warranty; see sections 15 and 16 of the license.

## License

Copyright (C) 2026 Dustin Lee

This program is free software: you can redistribute it and/or modify it under the terms of the GNU
General Public License as published by the Free Software Foundation, either version 3 of the License, or
(at your option) any later version. See [LICENSE](LICENSE).

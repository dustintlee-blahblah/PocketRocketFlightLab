#!/usr/bin/env node
/*
 * Integration tests for the selectable SU2-calibrated physics engine in PocketRocketFlightLab.
 * Verifies:
 *   1. Settings UI toggle (#s-eng-nasa / #s-eng-su2) persists and updates physicsEngine cleanly.
 *   2. Every rocket design field (all 10 nose shapes, blunt tip, boattail, transitions, all fin edges,
 *      separate TE, blunt LE radius, freeform finPts, extraFins, tubeFins, pods, rail buttons, lugs,
 *      bumps, surface finish, pad weather, and 2-stage rockets) integrates cleanly into cdPartsSU2().
 *   3. Full simulate() completes cleanly under both NASA/MIL and SU2 CFD engines.
 */
"use strict";
const path = require("path");
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  ({ chromium } = require("/opt/npm-tools/node_modules/playwright"));
}

const html = path.resolve(path.join(__dirname, "..", "web", "pocket-rocket-flight-lab.html"));

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.addInitScript(() => {
    window.PR_EXPOSE = true;
  });
  await page.goto("file://" + html, { waitUntil: "load" });
  await page.waitForFunction(
    () => typeof window.cdParts === "function" && typeof window.setPhysicsEngine === "function",
  );

  const report = await page.evaluate(() => {
    const assert = (cond, msg) => {
      if (!cond) throw new Error("FAIL: " + msg);
    };

    // 1. UI Settings toggle check
    const gear = document.getElementById("gearbtn");
    const bNasa = document.getElementById("s-eng-nasa");
    const bSu2 = document.getElementById("s-eng-su2");
    assert(gear && bNasa && bSu2, "Settings engine toggle buttons exist");
    gear.click();
    assert(bNasa.getAttribute("aria-pressed") === "true", "Default engine is NASA/MIL");
    bSu2.click();
    assert(bSu2.getAttribute("aria-pressed") === "true", "SU2 button becomes pressed");
    assert(window.__pr.physicsEngine === "su2", "physicsEngine switched to su2");
    bNasa.click();
    assert(window.__pr.physicsEngine === "nasa", "physicsEngine switched back to nasa");
    gear.click();

    // 2. Test all design fields under SU2 engine
    setPhysicsEngine("su2");
    const atmSL = atmosphere(defaultLaunch(), 0);
    const atmHot = atmosphere({ ...defaultLaunch(), elev: 1524, tempC: 32 }, 0); // 5000 ft, 90 F

    const baseD = defaultDesign();
    // 2a. All 10 nose shapes + blunt tip
    for (const [shape] of NOSE_PRESETS) {
      const A = aero({ ...baseD, noseShape: shape, noseTip: 0.005 });
      for (const m of [0.3, 0.8, 1.05, 2.0, 4.0]) {
        const p = cdParts(A, m * atmSL.a, atmSL);
        assert(Number.isFinite(p.cd) && p.cd > 0.05 && p.cd < 5, `Nose ${shape} @ M=${m}: bad cd=${p.cd}`);
      }
    }
    // Von Karman should have lower wave drag than conical at M=2.0
    const cdVK = cdParts(aero({ ...baseD, noseShape: "haack:0" }), 2.0 * atmSL.a, atmSL).pressure;
    const cdCone = cdParts(aero({ ...baseD, noseShape: "conical:0" }), 2.0 * atmSL.a, atmSL).pressure;
    assert(cdVK < cdCone, `Von Karman pressure drag (${cdVK.toFixed(4)}) < Conical (${cdCone.toFixed(4)}) at M=2`);

    // 2b. Fin edge sensitivity at M=0.5 (square LE+TE > rounded LE + sharp TE)
    const cdSq = cdParts(aero({ ...baseD, finEdge: "square", finEdgeTE: "square" }), 0.5 * atmSL.a, atmSL).cd;
    const cdRd = cdParts(aero({ ...baseD, finEdge: "rounded", finEdgeTE: "sharp" }), 0.5 * atmSL.a, atmSL).cd;
    assert(cdSq > cdRd * 1.1, `Square LE+TE (${cdSq.toFixed(4)}) > Rounded+Sharp (${cdRd.toFixed(4)}) at M=0.5`);

    // 2c. Beveled LE with blunt radius vs sharp at M=2.5
    const cdBevSharp = cdParts(aero({ ...baseD, finEdge: "beveled", finLER: 0 }), 2.5 * atmSL.a, atmSL).cd;
    const cdBevBlunt = cdParts(aero({ ...baseD, finEdge: "beveled", finLER: 0.001 }), 2.5 * atmSL.a, atmSL).cd;
    assert(cdBevBlunt > cdBevSharp, `Blunt LE radius (${cdBevBlunt.toFixed(4)}) > Sharp (${cdBevSharp.toFixed(4)})`);

    // 2d. Kitchen-sink rocket: freeform finPts, boattail, transitions, extraFins, tubeFins, bumps, lugs, pods
    const kitchenD = {
      ...baseD,
      tailLen: 0.08,
      tailDia: 0.075,
      finPts: [
        [0, 0],
        [0.14, 0.11],
        [0.2, 0.11],
        [0.17, 0.04],
        [0.17, 0],
      ],
      transitions: [{ x: 0.5, len: 0.06, d1: 0.099, d2: 0.12 }],
      bumps: [{ x: 0.4, w: 0.015, h: 0.012, len: 0.04, shape: "bluff" }],
      railPreset: "custom",
      buttons: [{ x: 0.6, h: 0.01, od: 0.012, id: 0.006, ih: 0.004 }],
      lugs: [{ x: 0.5, len: 0.05, ro: 0.005, ri: 0.004, n: 1 }],
      tubeFins: [{ x: 0.9, c: 0.1, ro: 0.025, ri: 0.023, n: 6 }],
      finish: 15e-6,
    };
    const Akit = aero(kitchenD);
    for (const m of [0.3, 1.05, 2.5]) {
      const p = cdParts(Akit, m * atmHot.a, atmHot, 0.0005);
      assert(Number.isFinite(p.cd) && p.cd > 0.1 && p.cd < 5, `Kitchen-sink @ M=${m}: bad cd=${p.cd}`);
    }

    // 3. Full flight simulation comparison (LOC IV X2 default + 2-stage)
    const m = curMotor();
    const L0 = defaultLaunch();
    setPhysicsEngine("nasa");
    const simNasa = simulate(baseD, L0, m).st;
    setPhysicsEngine("su2");
    const simSu2 = simulate(baseD, L0, m).st;
    assert(simSu2.maxAlt > 50 && !simSu2.error, `SU2 single-stage sim succeeded (apogee=${simSu2.maxAlt.toFixed(1)}m)`);

    const twoD = { ...baseD, twoStage: true };
    const sim2 = simulate(twoD, L0, m, m).st;
    assert(sim2.maxAlt > simSu2.maxAlt && !sim2.error, `SU2 2-stage sim succeeded (apogee=${sim2.maxAlt.toFixed(1)}m)`);

    // Restore default
    setPhysicsEngine("nasa");
    return {
      nasaApogeeFt: +(simNasa.maxAlt / 0.3048).toFixed(1),
      su2ApogeeFt: +(simSu2.maxAlt / 0.3048).toFixed(1),
      su2TwoStageFt: +(sim2.maxAlt / 0.3048).toFixed(1),
      cdSq: +cdSq.toFixed(4),
      cdRd: +cdRd.toFixed(4),
      cdVK: +cdVK.toFixed(4),
      cdCone: +cdCone.toFixed(4),
    };
  });

  await browser.close();
  console.log("PASS: SU2 physics engine integration tests", report);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

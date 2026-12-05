// Weight and CG overrides in OpenRocket files, as OpenRocket itself reads them:
//  - files from OpenRocket before 22.02 (format 1.8 and older) have one <overridesubcomponents> flag, which OpenRocket
//    applies to the weight, the CG and the drag coefficient alike (RocketComponent.setSubcomponentsOverridden);
//  - newer files have a flag for each, and a CG override that covers the subparts doesn't make the part's weight
//    override cover them too: their weights still count.
// Each case is opened in the built app and its weight without the motor checked against OpenRocket's figure.
// usage: node tests/ork-overrides.js [page.html]
"use strict";
const path = require("path");
const { chromium } = require("playwright");
const page = path.resolve(process.argv[2] || path.join(__dirname, "..", "web", "pocket-rocket-flight-lab.html"));

// a 0.5 m tube with a 20 g mass item inside, under a 30 g nose; the tube itself 40 g by override
const design = (version, stageOv, tubeOv) => `<?xml version='1.0' encoding='utf-8'?>
<openrocket version="${version}" creator="test"><rocket><name>T</name><subcomponents><stage><name>S</name>${stageOv}<subcomponents>
<nosecone><name>N</name><overridemass>0.03</overridemass><length>0.1</length><thickness>0.002</thickness><shape>ogive</shape><shapeparameter>1</shapeparameter><aftradius>0.02</aftradius><aftshoulderradius>0</aftshoulderradius><aftshoulderlength>0</aftshoulderlength><aftshoulderthickness>0</aftshoulderthickness><aftshouldercapped>false</aftshouldercapped></nosecone>
<bodytube><name>B</name>${tubeOv}<length>0.5</length><thickness>0.001</thickness><radius>0.02</radius><subcomponents>
<masscomponent><name>M</name><position type="top">0.1</position><packedlength>0.02</packedlength><packedradius>0.01</packedradius><mass>0.02</mass></masscomponent>
<trapezoidfinset><name>F</name><overridemass>0.01</overridemass><position type="bottom">0</position><fincount>3</fincount><rootchord>0.08</rootchord><tipchord>0.04</tipchord><sweeplength>0.04</sweeplength><height>0.04</height><thickness>0.002</thickness><crosssection>square</crosssection></trapezoidfinset>
</subcomponents></bodytube></subcomponents></stage></subcomponents></rocket></openrocket>`;

// [what, file, OpenRocket 24.12's structure weight (kg) and CG (m from the nose tip)]
const CASES = [
  [
    "old file, stage weight covers everything",
    design("1.6", "<overridemass>0.2</overridemass><overridesubcomponents>true</overridesubcomponents>", ""),
    0.2,
    0.25927,
  ],
  [
    "old file, stage weight covers nothing",
    design(
      "1.6",
      "<overridemass>0.2</overridemass><overridesubcomponents>false</overridesubcomponents>",
      "<overridemass>0.04</overridemass><overridesubcomponents>false</overridesubcomponents>",
    ),
    0.3,
    0.25776,
  ],
  [
    "old file, tube weight covers its parts",
    design("1.6", "", "<overridemass>0.04</overridemass><overridesubcomponents>true</overridesubcomponents>"),
    0.07,
    0.22696,
  ],
  [
    "new file, tube weight and CG cover its parts",
    design(
      "1.9",
      "",
      "<overridemass>0.04</overridemass><overridesubcomponentsmass>true</overridesubcomponentsmass><overridecg>0.25</overridecg><overridesubcomponentscg>true</overridesubcomponentscg>",
    ),
    0.07,
    0.22696,
  ],
  [
    "new file, tube CG covers its parts but its weight doesn't",
    design(
      "1.9",
      "",
      "<overridemass>0.04</overridemass><overridesubcomponentsmass>false</overridesubcomponentsmass><overridecg>0.25</overridecg><overridesubcomponentscg>true</overridesubcomponentscg>",
    ),
    0.1,
    0.26387,
  ],
  [
    "new file, stage CG covers everything, no weight override",
    design(
      "1.9",
      "<overridecg>0.3</overridecg><overridesubcomponentscg>true</overridesubcomponentscg>",
      "<overridemass>0.04</overridemass><overridesubcomponentsmass>false</overridesubcomponentsmass>",
    ),
    0.1,
    0.3,
  ],
];
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage();
  await p.route(/^https?:/, (r) => r.abort());
  await p.addInitScript(() => {
    window.PR_EXPOSE = true;
    window.PR_NO_ASK = true;
    sessionStorage.setItem("rfs-splash", "1");
  });
  await p.goto("file://" + page);
  await p.waitForFunction(() => typeof window.loadDesignXml === "function");
  let fails = 0;
  for (const [what, xml, want, wantCg] of CASES) {
    const got = await p.evaluate(async (xml) => {
      L = defaultLaunch();
      await loadDesignXml(xml, "t.ork", null, {});
      return { m: D.dryMass, cg: D.cgEmpty };
    }, xml);
    const ok = Math.abs(got.m - want) < 0.0005 && Math.abs(got.cg - wantCg) < 0.001;
    if (!ok) fails++;
    console.log(
      `${ok ? "ok  " : "FAIL"} ${what}: ${(got.m * 1000).toFixed(1)} g, CG ${(got.cg * 1000).toFixed(1)} mm (OpenRocket ${(want * 1000).toFixed(1)} g, ${(wantCg * 1000).toFixed(1)} mm)`,
    );
  }
  await b.close();
  if (fails) {
    console.error(`${fails} failed`);
    process.exit(1);
  }
  console.log("all passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

/**
 * Parts there are several of, and shapes that are easy to get wrong. Small designs are opened and their weight, CG and
 * drag compared with what OpenRocket 24.12 gives for the same file (worked out with its own code, Dec 28, 2026):
 *   - clusters in every layout, with what is inside their tubes, and weight and CG overrides on them;
 *   - rings, bulkheads, lugs and rail buttons with several in one part;
 *   - a drag override on a part there are several of counts for each one;
 *   - a tail cone that comes to a point; fins with a notch cut out of the edge;
 *   - each design opened in the builder, saved and opened again weighs the same;
 *   - a clustered rocket written for RockSim and read back: every tube, every motor, the same weight;
 *   - a plugged motor on a rocket set to open at motor ejection is written to RockSim as plugged;
 *   - an upper stage without a motor mount keeps its weight in the RockSim file;
 *   - one fin, or two, is warned about;
 *   - so is a tail too narrow for the motor's exhaust, but not a weightless "base drag hack" cone.
 * usage: node tests/parts-count.js [page.html]
 */
"use strict";
const path = require("path");
const { chromium } = require("playwright");
const html = path.resolve(process.argv[2] || path.join(__dirname, "..", "web", "pocket-rocket-flight-lab.html"));

let checks = 0;
const fails = [];
const ok = (what, cond, got) => {
  checks++;
  if (!cond) fails.push(`${what}${got === undefined ? "" : ": " + JSON.stringify(got)}`);
};

const R = 0.045,
  MAT = '<finish>normal</finish><material type="bulk" density="1000">x</material>',
  om = (m, all) => `<overridemass>${m}</overridemass><overridesubcomponentsmass>${!!all}</overridesubcomponentsmass>`,
  oc = (x, all) => `<overridecg>${x}</overridecg><overridesubcomponentscg>${!!all}</overridesubcomponentscg>`,
  cd = "<overridecd>0.05</overridecd>",
  fin = (extra = "", n = 4) =>
    `<trapezoidfinset><name>F</name>${MAT}${extra}<position type="bottom">0</position><fincount>${n}</fincount><rootchord>0.1</rootchord><tipchord>0.05</tipchord><sweeplength>0.05</sweeplength><height>0.06</height><thickness>0.003</thickness><crosssection>square</crosssection></trapezoidfinset>`,
  inner = (cfg, kids = "", extra = "") =>
    `<innertube><name>i</name>${extra}${MAT}<position type="bottom">0</position><length>0.3</length><radialposition>0.0</radialposition><radialdirection>0.0</radialdirection><outerradius>0.012</outerradius><thickness>0.001</thickness><clusterconfiguration>${cfg}</clusterconfiguration><clusterscale>1</clusterscale><clusterrotation>0.0</clusterrotation><subcomponents>${kids}</subcomponents></innertube>`,
  block = `<engineblock><name>e</name>${MAT}<position type="top">0.02</position><length>0.006</length><outerradius>auto</outerradius><thickness>0.002</thickness></engineblock>`,
  weight = (e = "") =>
    `<masscomponent><name>m</name>${e}<position type="top">0.02</position><packedlength>0.02</packedlength><packedradius>0.01</packedradius><radialposition>0.0</radialposition><radialdirection>0.0</radialdirection><mass>0.03</mass><masscomponenttype>masscomponent</masscomponenttype></masscomponent>`,
  ring = (e = "", at = '<position type="top">0.3</position>', tag = "centeringring") =>
    `<${tag}><name>c</name>${e}<instancecount>3</instancecount><instanceseparation>0.15</instanceseparation>${MAT}${at}<length>0.006</length><outerradius>0.029</outerradius><innerradius>0.015</innerradius></${tag}>`,
  M2 = '<finish>normal</finish><material type="bulk" density="1150">x</material><position type="top">0.2</position>',
  lug = (e, n = 2) =>
    `<launchlug><name>R</name>${e}<instancecount>${n}</instancecount><instanceseparation>0.4</instanceseparation>${M2}<radius>0.005</radius><length>0.05</length><thickness>0.0005</thickness></launchlug>`,
  button = (e, n = 2) =>
    `<railbutton><name>R</name>${e}<instancecount>${n}</instancecount><instanceseparation>0.4</instanceseparation>${M2}<outerdiameter>0.0157</outerdiameter><innerdiameter>0.0081</innerdiameter><height>0.0127</height><baseheight>0.0025</baseheight><flangeheight>0.0025</flangeheight></railbutton>`,
  tail = `<transition><name>T</name>${MAT}<length>0.15</length><thickness>0.002</thickness><shape>conical</shape><foreradius>${R}</foreradius><aftradius>0</aftradius></transition>`,
  freeform = (pts) =>
    `<freeformfinset><name>F</name>${MAT}<position type="bottom">0</position><fincount>4</fincount><thickness>0.003</thickness><crosssection>square</crosssection><finpoints>${pts.map(([x, y]) => `<point x="${x}" y="${y}"/>`).join("")}</finpoints></freeformfinset>`,
  rocket = (kids, aft = "", more = "") =>
    `<?xml version='1.0' encoding='utf-8'?><openrocket version="1.9" creator="test"><rocket><name>T</name><referencetype>maximum</referencetype><subcomponents><stage><name>S</name><subcomponents>` +
    `<nosecone><name>N</name>${MAT}<length>0.2</length><thickness>0.002</thickness><shape>ogive</shape><shapeparameter>1</shapeparameter><aftradius>${R}</aftradius><aftshoulderradius>0</aftshoulderradius><aftshoulderlength>0</aftshoulderlength><aftshoulderthickness>0</aftshoulderthickness><aftshouldercapped>false</aftshouldercapped></nosecone>` +
    `<bodytube><name>B</name>${MAT}<length>0.8</length><thickness>0.001</thickness><radius>${R}</radius><subcomponents>${kids}</subcomponents></bodytube>${aft}</subcomponents></stage>${more}</subcomponents></rocket></openrocket>`;

/** Each design: what's in it, and OpenRocket's weight (kg) and CG (m from the tip) without motors. */
const DESIGNS = [
  ["2 in a cluster", inner("double"), 0.39603, 0.58654],
  ["3 in a row", inner("3-row"), 0.41771, 0.60022],
  ["4 in a row", inner("4-row"), 0.43939, 0.61254],
  ["3 in a ring", inner("3-ring"), 0.41771, 0.60022],
  ["4 in a ring", inner("4-ring"), 0.43939, 0.61254],
  ["5-star, which has 6", inner("5-star"), 0.48274, 0.63387],
  ["6 in a ring", inner("6-ring"), 0.48274, 0.63387],
  ["9-star", inner("9-star"), 0.54777, 0.65952],
  ["9 in a grid", inner("9-grid"), 0.54777, 0.65952],
  ["a cluster with engine blocks in it", inner("3-ring", block), 0.41997, 0.60088],
  ["a cluster with weights in it", inner("3-ring", weight()), 0.50771, 0.62322],
  ["a cluster whose tubes' weight is typed in", inner("3-ring", block, om(0.1)), 0.45494, 0.62003],
  ["a cluster whose whole weight is typed in", inner("3-ring", block, om(0.1, true)), 0.45268, 0.61951],
  ["a cluster whose CG is typed in", inner("3-ring", weight(), oc(0.05, true)), 0.50771, 0.61396],
  ["a weight typed in, in a cluster", inner("3-ring", weight(om(0.02))), 0.47771, 0.61652],
  ["three rings", ring(), 0.38751, 0.56304],
  ["three rings, placed from the tube's end", ring("", '<position type="bottom">-0.2</position>'), 0.38751, 0.58947],
  ["three rings, placed from its middle", ring("", '<position type="middle">0.1</position>'), 0.38751, 0.58075],
  ["three rings with their weight typed in", ring(om(0.05)), 0.40268, 0.56643],
  ["three rings with their weight and CG typed in", ring(om(0.05) + oc(0.01)), 0.40268, 0.54868],
  ["three bulkheads", ring("", undefined, "bulkhead"), 0.40024, 0.5659],
  ["two launch lugs", lug(""), 0.3544, 0.5545],
  ["three launch lugs with their weight typed in", lug(om(0.02), 3), 0.37268, 0.56869],
  ["two rail buttons with their weight typed in", button(om(0.02)), 0.37268, 0.55662],
];

(async () => {
  const browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 412, height: 860 } });
  p.on("pageerror", (e) => fails.push("pageerror: " + e.message));
  await p.route(/^https?:/, (r) => r.abort());
  await p.addInitScript(() => {
    window.PR_EXPOSE = true;
    window.PR_NO_ASK = true;
    localStorage.setItem("rfs-disclaimer-v2", JSON.stringify({ accepted: true, version: "2026-11-02" }));
    sessionStorage.setItem("rfs-splash", "1");
  });
  await p.goto("file://" + html);
  await p.waitForFunction(() => typeof window.loadDesignXml === "function");
  const open = (xml) =>
    p.evaluate(async (xml) => {
      await loadDesignXml(xml, "t.ork", null, {});
      const read = (d) => {
          const all = d.dryMass + (d.twoStage ? d.bDryMass : 0);
          return { m: all, cg: (d.dryMass * d.cgEmpty + (d.twoStage ? d.bDryMass * (d.length + d.bCg) : 0)) / all };
        },
        A = aero(D),
        at = atmosphere(L, 0);
      return {
        ...read(D),
        again: read(parseOrk(bldToOrk(BLD, L)).design),
        rkt: read(parseRkt(orkToRkt(bldToOrk(BLD, L)).text).design),
        rktNotes: orkToRkt(bldToOrk(BLD, L)).notes.join(" "),
        cd: cdParts(A, 0.3 * at.a, at).cd,
        cp: cnaPartsM(A, 0.3).cp,
        area: finSetsOf(D).reduce((a, f) => a + finGeom(f).area, 0),
      };
    }, xml);

  // ---- weight and CG
  for (const [name, kids, m, cg] of DESIGNS) {
    const r = await open(rocket(fin() + kids));
    ok(`${name}: weight as OpenRocket has it (${m} kg)`, Math.abs(r.m - m) < 3e-5, r.m);
    ok(`${name}: CG as OpenRocket has it (${cg} m)`, Math.abs(r.cg - cg) < 5e-4, r.cg);
    ok(
      `${name}: the same after saving and opening again`,
      Math.abs(r.again.m - r.m) < 1e-6 && Math.abs(r.again.cg - r.cg) < 1e-5,
      [r.again, r.m, r.cg],
    );
    // (a CG typed in for a tube and all in it can't be said in RockSim: the export says so)
    const cgLeft = /cluster whose CG is typed in/.test(name);
    ok(
      `${name}: said if the CG is to be checked in RockSim`,
      /check the CG in RockSim/.test(r.rktNotes) === cgLeft,
      r.rktNotes,
    );
    ok(
      `${name}: the same in a RockSim file`,
      Math.abs(r.rkt.m - r.m) < 2e-5 && (cgLeft || Math.abs(r.rkt.cg - r.cg) < 2e-4),
      [r.rkt, r.m, r.cg],
    );
  }

  // ---- a drag override counts for each one (OpenRocket: 0.05 on each of two lugs is 0.1 on the rocket)
  const plain = (await open(rocket(fin()))).cd;
  for (const [name, kids, add] of [
    ["two launch lugs", lug(cd), 0.1],
    ["two rail buttons", button(cd), 0.1],
    ["three rail buttons", button(cd, 3), 0.15],
  ]) {
    const r = await open(rocket(fin() + kids));
    ok(`${name} at Cd 0.05 each add ${add}`, Math.abs(r.cd - plain - add) < 1e-6, r.cd - plain);
  }
  const f4 = (await open(rocket(fin(cd)))).cd,
    f3 = (await open(rocket(fin(cd, 3)))).cd;
  ok("four fins at Cd 0.05 each add one more 0.05 than three", Math.abs(f4 - f3 - 0.05) < 1e-6, f4 - f3);

  // ---- a tail cone to a point
  const t = await open(rocket(fin(), tail));
  ok("a pointed tail: weight", Math.abs(t.m - 0.39494) < 3e-5, t.m);
  ok("a pointed tail: CP as OpenRocket has it", Math.abs(t.cp - 0.50817) < 0.01, t.cp);
  ok("a pointed tail: no base left to drag", t.cd < plain - 0.05, [t.cd, plain]);

  // ---- a notch cut into the fin's tip
  const box = [
      [0, 0],
      [0, 0.08],
      [0.1, 0.08],
      [0.1, 0],
    ],
    notch = [
      [0, 0],
      [0, 0.08],
      [0.04, 0.08],
      [0.04, 0.02],
      [0.06, 0.02],
      [0.06, 0.08],
      [0.1, 0.08],
      [0.1, 0],
    ],
    a0 = (await open(rocket(freeform(box)))).area,
    a1 = (await open(rocket(freeform(notch)))).area;
  ok("a notched fin: the notch has no area", Math.abs(a0 - 0.008) < 1e-5 && Math.abs(a1 - 0.0068) < 1e-4, [a0, a1]);

  // ---- a cluster with motors, through RockSim and back
  const c = await p.evaluate(async () => {
    await openExample(2);
    const tube = BLD.stages[0].parts.flatMap((q) => [q, ...(q.kids || [])]).find((q) => q.mount || q.motor);
    tube.cluster = "4-ring";
    bldChanged(true);
    const own = { m: D.dryMass, n: flightMotor().count, id: motorId, mass: flightMotor().totalMass },
      { text } = orkToRkt(bldToOrk(BLD, L), rktExportInfo());
    await loadDesignXml(text, "back.rkt", new TextEncoder().encode(text).buffer, { pick: { kind: "run", i: 0 } });
    return {
      own,
      back: { m: D.dryMass, n: flightMotor().count, id: motorId, mass: flightMotor().totalMass },
      sets: (text.match(/<EngineSet>/g) || []).length,
      mounts: new Set(text.match(/<MountSerialNo>\d+/g)).size,
    };
  });
  ok("a cluster of four in a RockSim file: four motors in four tubes", c.sets === 4 && c.mounts === 4, c);
  ok(
    "and read back: the same motors and weight",
    c.back.n === 4 && c.back.id === c.own.id && Math.abs(c.back.m - c.own.m) < 1e-4,
    c,
  );

  // ---- motor ejection to RockSim: the motor's own delay, or plugged
  const ej = await p.evaluate(async () => {
    const out = [];
    for (const v of [6, 0, null]) {
      await openExample(0);
      D.deployMode = "motor";
      D.ejDelay = v;
      out.push(/<EjectionDelay>([^<]*)</.exec(orkToRkt(bldToOrk(BLD, L), rktExportInfo()).text)[1]);
    }
    return out;
  });
  ok("motor ejection in a RockSim file: 6 s, 0 s and plugged", ej.join() === "6,0,-1.", ej);

  // ---- a payload stage with no motor mount above a booster, with a weight override
  const stage = (kids) => `<stage><name>B</name><subcomponents>${kids}</subcomponents></stage>`,
    tube = (kids, e = "") =>
      `<bodytube><name>T</name>${e}${MAT}<length>0.4</length><thickness>0.001</thickness><radius>${R}</radius><subcomponents>${kids}</subcomponents></bodytube>`,
    two = rocket("", "", stage(tube(fin() + inner("single")))).replace(
      "<stage><name>S</name>",
      "<stage><name>S</name><overridemass>0.5</overridemass><overridesubcomponentsmass>true</overridesubcomponentsmass>",
    ),
    up = await p.evaluate((xml) => orkToRkt(xml).text, two),
    w3 = +(/<Stage3Mass>([^<]*)</.exec(up) || [])[1];
  ok("an upper stage with no motor mount keeps its weight in a RockSim file", Math.abs(w3 - 500) < 0.1, w3);

  // ---- one fin or two
  for (const [n, want] of [
    [3, false],
    [2, true],
  ]) {
    const said = await p.evaluate(
      async (xml) => {
        await loadDesignXml(xml, "t.ork", null, {});
        setMotorId(MOTOR_DB[0].id);
        await runNow();
        return resultFlags(lastSim.st, lastSim.SS || lastSim.S, flightMotor(), D).some((f) => /one plane/.test(f[1]));
      },
      rocket(fin("", n) + inner("single") + weight(om(1.2))),
    );
    ok(`${n} fins: ${want ? "warned about" : "no warning"}`, said === want, said);
  }

  // ---- a tail the exhaust can't get out of: [what, aft radius m, nozzle entered m, extra XML, the warning wanted]
  for (const [what, aft, noz, extra, want] of [
    ["a tail closed to a point", 0, 0, "", "bad"],
    ["a 1 mm opening", 0.0005, 0, "", "bad"],
    ["an opening smaller than the entered nozzle", 0.004, 0.012, "", "bad"],
    ["an opening smaller than the motor, nozzle not entered", 0.008, 0, "", "warn"],
    ["the same with a nozzle that clears it", 0.008, 0.009, "", ""],
    ["an opening the motor passes through", 0.0125, 0, "", ""],
    ["a weightless cone behind the rocket", 0, 0, om(0), ""],
  ]) {
    const x = rocket(
        fin() +
          inner("single").replace(
            "<subcomponents>",
            "<motormount><overhang>0.003</overhang></motormount><subcomponents>",
          ),
        tail.replace("<aftradius>0<", `<aftradius>${aft}<`).replace("<name>T</name>", "<name>T</name>" + extra),
      ),
      got = await p.evaluate(
        async ([x, noz]) => {
          await loadDesignXml(x, "t.ork", null, {});
          setMotorId(allMotors().find((m) => Math.abs(m.dia - 0.018) < 1e-4).id);
          D.nozzleDia = noz;
          await runNow("anyway");
          return resultFlags(lastSim.st, lastSim.SS || lastSim.S, flightMotor(), D).filter((f) => / tail /.test(f[1]));
        },
        [x, noz],
      );
    ok(`${what}: ${want || "no warning"}`, (got[0] || [""])[0] === want && got.length <= 1, got);
  }

  await browser.close();
  console.log(`parts count: ${checks} checks, ${fails.length} failed`);
  for (const f of fails) console.log("  FAIL " + f);
  process.exit(fails.length ? 1 : 0);
})();

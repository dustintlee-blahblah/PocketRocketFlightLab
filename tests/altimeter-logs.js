#!/usr/bin/env node
/*
 * Altimeter logs: flights made by the app itself, written out in the general shape of each altimeter maker's files
 * (no real logs are kept in the repository), then read back the way an imported log is. Checks that each is recognized,
 * that apogee, top speed and the charge come back where the flight put them (a charge before apogee included), that
 * Flight vs prediction opens for a log, for an altimeter's display readings and for a flight with just its apogee,
 * that a reading at an altimeter's acceleration limit is shown but not graded, and that a log picked with Open design
 * file goes to the Flight Log.
 *
 *   node build.js && node tests/altimeter-logs.js [--html other-build.html]
 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");

const args = process.argv.slice(2);
const html = path.resolve(
  (args.includes("--html") && args[args.indexOf("--html") + 1]) ||
    path.join(__dirname, "..", "web", "pocket-rocket-flight-lab.html"),
);
let fails = 0,
  checks = 0;
const ok = (what, cond, got) => {
  checks++;
  if (!cond) {
    fails++;
    console.log(`FAIL ${what}${got !== undefined ? `: ${JSON.stringify(got)}` : ""}`);
  }
};

(async () => {
  const browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.route(/^https?:/, (r) => r.abort());
  await p.addInitScript(() => {
    window.PR_EXPOSE = true;
    window.PR_NO_ASK = true;
    localStorage.setItem("rfs-disclaimer-v2", JSON.stringify({ accepted: true, version: "2026-11-02", build: "x" }));
    sessionStorage.setItem("rfs-splash", "1");
  });
  await p.goto("file://" + html);
  await p.waitForFunction(() => typeof window.openExample === "function" && typeof window.altParse === "function");
  await p.evaluate(() => {
    const d = document.getElementById("legal");
    if (d) d.hidden = true;
  });
  // the LOC IV X2 on its H motor, its chute opened by the motor's charge
  await p.evaluate(async () => {
    await openExample(2);
    D.deployMode = "motor";
    runNow();
  });
  await p.waitForTimeout(800);

  // each maker's shape: a header and columns; the flight is written at 20 samples a second
  const logs = await p.evaluate(() => {
    const FT = 0.3048;
    const fly = (delay) => {
      const D2 = { ...D, deployMode: "motor", ejDelay: delay };
      return simulate(D2, L, flightMotor(), null, { noRef: true });
    };
    const at = (o, k, t) => {
      let i = 1;
      while (i < o.t.length - 1 && o.t[i] < t) i++;
      const f = Math.min(1, Math.max(0, (t - o.t[i - 1]) / (o.t[i] - o.t[i - 1] || 1)));
      return o[k][i - 1] + (o[k][i] - o[k][i - 1]) * f;
    };
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
    const write = (R, head, row, dt = 0.05, tEnd = 70) => {
      let s = head + "\n";
      for (let t = 0; t <= tEnd; t += dt) s += row(t, R.out, R.st) + "\n";
      return s;
    };
    const A = (o, t) => at(o, "alt", t),
      V = (o, t) => at(o, "vel", t),
      G = (o, t) => at(o, "acc", t) / 9.80665;
    const early = fly(3),
      normal = fly(Math.max(1, Math.round(fly(99).st.tApo - fly(99).st.tb))),
      out = [];
    const sts = (R) => ({
      apo: R.st.maxAlt,
      vmax: R.st.maxV,
      tApo: R.st.tApo,
      tDep: R.st.tDeploy,
    });
    out.push({
      name: "eggtimer_quantum_flight3.csv",
      brand: "eggtimer",
      truth: sts(early),
      text: write(
        early,
        "T,Alt,Veloc,KAlt,KVeloc,LDA,BurnT,LowV,Apogee,N-O,CHA,CHB",
        (t, o) =>
          `${Math.round(t * 1000)},${Math.round(A(o, t) / FT + rnd() * 2)},${Math.round(V(o, t) / FT)},${Math.round(A(o, t) / FT)},${Math.round(V(o, t) / FT)},0,0,0,0,0,0,0`,
      ),
    });
    out.push({
      name: "flight-1.csv",
      brand: "perfectflite",
      truth: sts(normal),
      text: write(
        normal,
        "PerfectFlite StratoLoggerCF data, 20 samples/second\nTime (s),Altitude (ft),Velocity (ft/s),Temp (F),Voltage (V)",
        (t, o) => `${t.toFixed(2)},${Math.round(A(o, t) / FT + rnd() * 2)},${Math.round(V(o, t) / FT)},70,9.1`,
      ),
    });
    // a .pf2: the times the outputs fired are in its heading, on a clock with half a second of pad time; the first fires
    // 0.45 s before the top, as altimeters do near apogee
    out.push({
      name: "flight-2.pf2",
      brand: "perfectflite",
      truth: sts(normal),
      fired: { drogue: normal.st.tApo - 0.45, main: normal.st.tApo + 9 },
      text: write(
        normal,
        `PerfectFlite SL100\nApogee: ${Math.round(normal.st.maxAlt / FT)}' AGL\nMain Setting: 400' AGL\nApogee Delay: 0 Seconds\nDrogue At: ${(normal.st.tApo + 0.05).toFixed(2)} Seconds\nMain At: ${(normal.st.tApo + 9.5).toFixed(2)} Seconds\nComments: \n\nData: (Time, Altitude, Velocity, Temperature (F), Voltage)`,
        (t, o) =>
          `${t.toFixed(2)}, ${Math.round(A(o, Math.max(0, t - 0.5)) / FT + rnd() * 2)}, ${Math.round(V(o, Math.max(0, t - 0.5)) / FT)}, 70, 9.1`,
      ),
    });
    out.push({
      name: "rrc3_flight.csv",
      brand: "missileworks",
      truth: sts(early),
      text: write(
        early,
        "Missile Works RRC3 mDACS export\nTime,Altitude,Velocity",
        (t, o) => `${t.toFixed(2)},${Math.round(A(o, t) / FT + rnd() * 2)},${Math.round(V(o, t) / FT)}`,
      ),
    });
    out.push({
      name: "telemetrum-flight-0007.csv",
      brand: "altus",
      truth: sts(normal),
      text: write(
        normal,
        "version,serial,flight,call,time,clock,rssi,lqi,state,state_name,acceleration,pressure,altitude,height,speed",
        (t, o, st) =>
          `2,4321,7,N0CALL,${t.toFixed(2)},0,0,0,${t < st.tb ? 3 : t < st.tApo ? 4 : 6},${t < st.tb ? "boost" : t < st.tApo ? "coast" : "drogue"},${(G(o, t) * 9.80665).toFixed(1)},0,${(A(o, t) + 1300).toFixed(1)},${(A(o, t) + rnd() * 0.6).toFixed(1)},${V(o, t).toFixed(1)}`,
      ),
    });
    out.push({
      name: "BlueRaven_flight.csv",
      brand: "featherweight",
      truth: sts(normal),
      text: write(
        normal,
        "Featherweight Blue Raven\nFlight_Time_(s),Baro_Altitude_AGL_(feet),Velocity_Up,Axial Accel (Gs)",
        (t, o) =>
          `${t.toFixed(3)},${(A(o, t) / FT + rnd()).toFixed(1)},${(V(o, t) / FT).toFixed(1)},${G(o, t).toFixed(2)}`,
      ),
    });
    out.push({
      name: "AltimeterThree flight.csv",
      brand: "jolly",
      truth: sts(early),
      text: write(
        early,
        "Jolly Logic AltimeterThree\nTime (s),Altitude (ft)",
        (t, o) => `${t.toFixed(2)},${Math.round(A(o, t) / FT + rnd() * 2)}`,
      ),
    });
    return out;
  });

  for (const L0 of logs) {
    const r = await p.evaluate(({ text, name }) => {
      const P = altParse(text, name);
      if (P.error) return { err: P.error };
      const C = altCompute(P, P.map);
      if (C.error) return { err: C.error };
      return {
        brand: P.brand.id,
        apo: C.apo,
        vmax: C.vmax,
        tApo: C.tApo,
        drogue: C.ev.drogue,
        est: C.ev.drogueEst,
        main: C.ev.main,
        mainEst: C.ev.mainEst,
      };
    }, L0);
    const w = L0.name;
    ok(`${w}: read`, !r.err, r.err);
    if (r.err) continue;
    ok(`${w}: recognized as ${L0.brand}`, r.brand === L0.brand, r.brand);
    ok(`${w}: apogee within 1%`, Math.abs(r.apo / L0.truth.apo - 1) < 0.01, [r.apo, L0.truth.apo]);
    ok(`${w}: top speed within 3%`, Math.abs(r.vmax / L0.truth.vmax - 1) < 0.03, [r.vmax, L0.truth.vmax]);
    const early = L0.truth.tDep < L0.truth.tApo - 0.5;
    if (L0.fired) {
      const near = (a, b) => a != null && Math.abs(a - b) < 0.3;
      ok(
        `${w}: charges at the times its heading gives`,
        near(r.drogue, L0.fired.drogue) && near(r.main, L0.fired.main),
        r,
      );
      ok(`${w}: not marked as worked out`, !r.est && !r.mainEst, r);
    } else if (early) {
      ok(`${w}: charge before apogee found`, r.drogue != null && r.drogue < r.tApo, [r.drogue, r.tApo]);
      ok(`${w}: charge within 0.8 s`, r.drogue != null && Math.abs(r.drogue - L0.truth.tDep) < 0.8, [
        r.drogue,
        L0.truth.tDep,
      ]);
    } else ok(`${w}: no charge before apogee`, r.drogue == null || r.drogue > r.tApo - 0.3, [r.drogue, r.tApo]);
  }

  // a file of gyros and accelerometers alone is turned away, not read as a height
  const hr = await p.evaluate(() => {
    let s = "Flight_Time_(s),Gyro_X,Gyro_Y,Gyro_Z,Accel_X,Accel_Y,Accel_Z\n";
    for (let i = 0; i < 400; i++) s += `${(i * 0.002).toFixed(3)},${i % 7},1.5,${i},8.${i % 10},0.02,0.01\n`;
    return altParse(s, "BlRv_HR.csv").error || "";
  });
  ok("a file with no height says so", /low-rate/.test(hr), hr);
  // a blip in the pressure, as a charge makes, isn't the apogee, however fast the log
  const blip = await p.evaluate(() => {
    let s = "Flight_Time_(s),Baro_Altitude_AGL_(feet)\n";
    for (let i = 0; i < 1500; i++) {
      const t = (i - (i % 2)) * 0.02 - 1,
        h = t < 0 ? 0 : t < 10 ? 1000 - 10 * (10 - t) ** 2 : Math.max(0, 1000 - 60 * (t - 10));
      s += `${(i * 0.02 - 1).toFixed(2)},${(h + (t > 10.2 && t < 10.25 ? 90 : 0)).toFixed(1)}\n`;
    }
    const P = altParse(s, "BlRv_LR.csv");
    return altCompute(P, P.map).apo / 0.3048;
  });
  ok("a pressure blip isn't the apogee", Math.abs(blip - 1000) < 6, blip);

  // a barometer's wobble in the climb isn't a charge when the accelerometer stayed smooth; a real one jolts it
  const wob = await p.evaluate(() => {
    const make = (kind) => {
      let s = "time_s,altitude_m,accel_g\n",
        v = 0,
        h = 0;
      for (let i = 0; i < 900; i++) {
        const t = i * 0.02 - 2,
          chute = kind === "charge" && t > 6,
          drag = 0.0006 * v * Math.abs(v) + (chute ? 0.02 * v * Math.abs(v) : 0),
          sf = t < 0 ? 9.81 : t < 2 ? 80 : -drag;
        if (t >= 0) {
          v += (sf - 9.81) * 0.02;
          h = Math.max(0, h + v * 0.02);
        }
        const w = kind === "charge" ? 0 : 9 * Math.exp(-(((t - 6) / 0.45) ** 2));
        s += `${(t + 2).toFixed(2)},${(kind === "bad" && i % 97 === 50 ? -293045 : h + w).toFixed(2)},${(sf / 9.81).toFixed(3)}\n`;
      }
      const P = altParse(s, "log.csv"),
        noA = { ...P.map, acc: -1 },
        R = altCompute(P, P.map);
      return { t: R.ev.drogue, tApo: R.tApo, vmax: R.vmax, without: altCompute(P, noA).ev.drogue };
    };
    return { wobble: make("wobble"), charge: make("charge"), bad: make("bad") };
  });
  ok(
    "a barometer's wobble isn't a charge when the accelerometer stayed smooth",
    wob.wobble.without < wob.wobble.tApo - 1 && (wob.wobble.t == null || wob.wobble.t > wob.wobble.tApo - 1),
    wob,
  );
  ok("a charge in the climb that jolts the accelerometer is found", Math.abs(wob.charge.t - 6) < 0.6, wob);
  ok("corrupted heights don't set the top speed", wob.bad.vmax > 100 && wob.bad.vmax < 180, wob);

  // the log screen and Flight vs prediction, from the Flight Log's import
  let m;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pr-alt-"));
  const egg = path.join(dir, logs[0].name);
  fs.writeFileSync(egg, logs[0].text);
  await p.evaluate(() => {
    showTab("results");
    flSaveAll({});
    renderFlightLog();
  });
  // the panel starts folded: closed with nothing in view, then opened
  m = await p.evaluate(() => ({
    folded: document.getElementById("flbody").hidden,
    btn: document.querySelector('[data-fold="flbody"]').textContent,
  }));
  ok("Flight Log starts folded", m.folded && m.btn === "Show", m);
  await p.click('[data-fold="flbody"]');
  // one button, Compare with a real flight: a file or readings by hand; Back closes the choice
  await p.click("#flcmp");
  m = await p.evaluate(() => {
    const open = !document.getElementById("flchoose").hidden,
      ways = document.querySelectorAll("#flchoose .flchoice").length,
      back = window.prBack();
    return { open, ways, back, shut: document.getElementById("flchoose").hidden };
  });
  ok("one button opens the two ways in", m.open && m.ways === 2, m);
  ok("Back closes the choice", m.back && m.shut, m);
  await p.click("#flcmp");
  await p.setInputFiles("#flaltfile", egg);
  await p.waitForTimeout(1500);
  m = await p.evaluate(() => ({
    chooser: document.getElementById("flchoose").hidden,
    open: !document.getElementById("altmodal").hidden,
    title: document.getElementById("alttitle").textContent,
    who: document.querySelectorAll("#altwho .whoopt").length,
    flight: !!document.getElementById("af-delay"),
    btn: document.getElementById("altok").textContent,
  }));
  ok("log screen opens", m.open && m.title === "Altimeter log" && m.chooser, m);
  ok("log screen: which rocket flew it", m.who >= 2, m.who);
  ok("log screen: the flight's details", m.flight && m.btn === "Compare", m);
  await p.fill("#af-delay", "3 s");
  await p.click("#altok");
  await p.waitForTimeout(1500);
  m = await p.evaluate(() => ({
    open: !document.getElementById("cmpmodal").hidden,
    rows: [...document.querySelectorAll(".cmpt tbody tr td:first-child")].map((x) => x.textContent),
    early: [...document.querySelectorAll(".cmpban b")].some((b) => /before apogee/.test(b.textContent)),
    chart: !!document.getElementById("cmpcv"),
    save: !!document.querySelector('#cmpbtns [data-c="save"]'),
  }));
  ok("Flight vs prediction opens", m.open, m);
  ok("Flight vs prediction: chart", m.chart);
  ok(
    "Flight vs prediction: events",
    ["Top speed at", "Top speed", "Charge", "Highest point"].every((x) => m.rows.includes(x)),
    m.rows,
  );
  ok("Flight vs prediction: charge before apogee", m.early);
  for (const v of ["speed", "all", "alt"]) await p.click(`.cmpseg [data-v="${v}"]`);
  await p.click('#cmpbtns [data-c="save"]');
  await p.waitForTimeout(800);
  m = await p.evaluate(() => ({ n: flList().length, cal: !!document.querySelector('#cmpbtns [data-c="cal"]') }));
  ok("saved to the Flight Log", m.n === 1 && m.cal, m);
  await p.click('#cmpbtns [data-c="close"]');

  // a charge a moment before the log's highest sample isn't called a charge before apogee
  const pf = logs.find((l) => l.fired),
    pff = path.join(dir, pf.name);
  fs.writeFileSync(pff, pf.text);
  await p.click("#flcmp");
  await p.setInputFiles("#flaltfile", pff);
  await p.waitForTimeout(1500);
  await p.click("#altok");
  await p.waitForTimeout(1500);
  m = await p.evaluate(() => ({
    open: !document.getElementById("cmpmodal").hidden,
    early: [...document.querySelectorAll(".cmpban b")].some((b) => /before apogee/.test(b.textContent)),
    rows: [...document.querySelectorAll(".cmpt tbody tr td:first-child")].map((x) => x.textContent),
  }));
  ok("a charge at apogee isn't called early", m.open && !m.early && m.rows.includes("Apogee"), m);
  await p.click('#cmpbtns [data-c="close"]');

  // an altimeter's display readings, at its acceleration limit, entered by hand
  await p.click("#flcmp");
  await p.click("#flhand");
  m = await p.evaluate(() => ({
    form: !document.getElementById("flmodal").hidden,
    title: document.getElementById("fltitle").textContent,
    btn: document.getElementById("flsave").textContent,
    tabs: !!document.querySelector("#flform .fltabs"),
    alti: !!document.getElementById("fl-alti"),
  }));
  ok(
    "Enter by hand: the form, no tabs",
    m.form && m.title === "Enter a flight by hand" && m.btn === "Compare" && !m.tabs && m.alti,
    m,
  );
  await p.selectOption("#fl-alti", "jl-two");
  await p.dispatchEvent("#fl-alti", "change");
  const tr = logs[0].truth;
  await p.fill("#fr-apo", String(Math.round(tr.apo / 0.3048)));
  await p.fill("#fr-vmax", String(Math.round((tr.vmax / 0.3048) * 0.85)));
  await p.selectOption("#fr-vu", "ft/s");
  await p.dispatchEvent("#fr-vu", "change");
  await p.fill("#fr-peakG", "23.0");
  await p.dispatchEvent("#fr-peakG", "input");
  await p.waitForTimeout(300);
  m = await p.evaluate(() => !document.getElementById("fr-lim").hidden);
  ok("display readings: limit warning", m);
  await p.click("#flsave");
  await p.waitForTimeout(1200);
  m = await p.evaluate(() => ({
    cmp: !document.getElementById("cmpmodal").hidden,
    save: !!document.querySelector('#cmpbtns [data-c="save"]'),
    n: flList().length,
  }));
  ok("Enter by hand: Compare opens Flight vs prediction, not saved yet", m.cmp && m.save && m.n === 1, m);
  await p.click('#cmpbtns [data-c="save"]');
  await p.waitForTimeout(800);
  await p.click('#cmpbtns [data-c="close"]');
  m = await p.evaluate(() => {
    const f = flList().find((x) => x.readings);
    return f ? { alt: f.readings.alt, apo: f.apo, vmax: f.vmax, vu: f.readings.vUnit } : null;
  });
  ok("display readings saved", m && m.alt === "jl-two" && m.apo > 0 && m.vu === "ft/s", m);
  await p.evaluate(() => fcOpen(flList().find((x) => x.readings)));
  m = await p.evaluate(() =>
    [...document.querySelectorAll(".cmpt tbody tr")].map((r) => [
      r.cells[0].textContent,
      r.className,
      r.cells[3].textContent,
    ]),
  );
  ok(
    "readings at the limit aren't graded",
    m.some((r) => r[0] === "Top speed" && r[1] === "ng" && r[2] === "limit"),
    m,
  );
  await p.click('#cmpbtns [data-c="close"]');

  // a flight with just its apogee: Another altimeter
  await p.click("#flcmp");
  await p.click("#flhand");
  await p.selectOption("#fl-alti", "other");
  await p.dispatchEvent("#fl-alti", "change");
  await p.fill("#fr-apo", String(Math.round(tr.apo / 0.3048)));
  await p.click("#flsave");
  await p.waitForTimeout(1200);
  m = await p.evaluate(() => [...document.querySelectorAll(".cmpt tbody tr td:first-child")].map((x) => x.textContent));
  ok("apogee only compares", m && m.some((x) => /Apogee|Highest point/.test(x)), m);
  await p.click('#cmpbtns [data-c="save"]');
  await p.waitForTimeout(800);
  await p.click('#cmpbtns [data-c="close"]');
  m = await p.evaluate(() => flList().filter((x) => x.readings && x.readings.alt === "other" && x.apo > 0).length);
  ok("apogee only saved", m === 1, m);

  // editing: a saved flight saves straight away; a file's flight shows its files, not the readings
  m = await p.evaluate(() => {
    const f = flList().find((x) => x.readings && x.readings.alt === "other");
    flOpen(f);
    return {
      title: document.getElementById("fltitle").textContent,
      btn: document.getElementById("flsave").textContent,
      apo: document.getElementById("fr-apo").value,
    };
  });
  ok("Edit flight: Save, readings kept", m.title === "Edit flight" && m.btn === "Save" && +m.apo > 0, m);
  await p.click("#flsave");
  await p.waitForTimeout(600);
  m = await p.evaluate(() => {
    const f = flList().find((x) => x.altis && x.altis.length);
    flOpen(f);
    const r = {
      files: !document.getElementById("fl-altbox").hidden,
      readings: !document.getElementById("fl-read").hidden,
      apo: document.getElementById("fl-apo").value,
    };
    document.getElementById("flcancel").click();
    return r;
  });
  ok("Edit flight from a file: its files and apogee", m.files && !m.readings && +m.apo > 0, m);
  ok("three flights logged", (await p.evaluate(() => flList().length)) === 3);
  m = await p.evaluate(() => document.getElementById("flsumfold").textContent);
  ok("folded summary counts the flights", /^3 flights/.test(m), m);

  // a log picked with Open design file goes to the Flight Log
  await p.evaluate(() => showTab("rocket"));
  await p.setInputFiles("#orkfile", egg);
  await p.waitForTimeout(1500);
  m = await p.evaluate(() => ({ alt: !document.getElementById("altmodal").hidden, name: D.name }));
  ok("Open design file: a log opens in the Flight Log", m.alt, m);
  await p.evaluate(() => (document.getElementById("altmodal").hidden = true));

  // height from pressure: the U.S. Standard Atmosphere 1976's own pressures at its layers, and a pressure log past them
  m = await p.evaluate(() => {
    const table = [
        [101325, 0],
        [54019.9, 5000],
        [22632.1, 11000],
        [5474.89, 20000],
        [868.019, 32000],
        [110.906, 47000],
        [66.9389, 51000],
        [3.95642, 71000],
      ],
      std = Math.max(...table.map(([q, H]) => Math.abs(stdHeight(q) - H)));
    let csv = "time (s),pressure (Pa)\n";
    for (let i = 0; i <= 1200; i++) {
      const t = i / 10,
        H = 1200 + (t < 5 ? 0 : Math.max(18000 * (1 - ((t - 65) / 60) ** 2), 0)), // 18 km above a pad at 1,200 m
        q = H <= 11000 ? 101325 * (1 - H / 44330.77) ** 5.25588 : 22632.1 * Math.exp(-(H - 11000) / 6341.62);
      csv += `${t},${q.toFixed(3)}\n`;
    }
    const P = altParse(csv, "p.csv");
    return { std, apo: altCompute(P, P.map).apo };
  });
  ok("standard heights of the layers' pressures within 5 m", m.std < 5, m);
  ok("a pressure log past the tropopause reads its true height", Math.abs(m.apo / 18000 - 1) < 0.003, m);

  // an altimeter's reading and the true height: on a hot day at a high field it reads low, and the log corrects it
  m = await p.evaluate(async () => {
    document.getElementById("altmodal").hidden = true;
    bldNewDesign();
    Object.assign(L, { elev: 1420, tempC: 35, pressure: 0, humidity: 0, tempAloft: null, wind: 0, angle: 0, turb: 0 });
    calSet(null);
    applyCal();
    runAll();
    const hs = [3, 50, 457.2, 1524, 3048, 12000, 30000],
      TA = [
        { z: 500, T: 33 },
        { z: 3000, T: 12 },
      ],
      inv = Math.max(
        ...[L, { ...L, tempC: -15 }, { ...L, tempAloft: TA, pressure: 86000, humidity: 0.6 }].flatMap((q) =>
          hs.map((h) => Math.abs(trueHeight(q, baroReading(q, h)) - h) / h),
        ),
      ),
      // two profiles with the same ends must not share an answer
      T2 = [TA[0], { z: 1500, T: 40 }, TA[1]],
      T3 = [TA[0], { z: 1500, T: 5 }, TA[1]],
      sep = Math.abs(baroReading({ ...L, tempAloft: T2 }, 2500) - baroReading({ ...L, tempAloft: T3 }, 2500)),
      t = lastSim.st.maxAlt,
      read = baroReading(lastSim.L, t),
      base = {
        made: 1,
        date: "2026-07-01",
        motorId: lastSim.m.id,
        motor: lastSim.m.name,
        tempC: 35,
        elev: 1420,
        wind: 0,
        pred: t,
      },
      fit = async (f) => {
        calSet(null);
        applyCal();
        runAll();
        flPut([{ ...base, id: "t1", cal: true, ...f }]);
        await flFit();
        return (calGet() || {}).k;
      },
      out = { inv, sep, share: read / t, big: document.getElementById("apogee").textContent };
    out.want = toDisp(t, "alt");
    out.small = document.getElementById("aporaw").hidden ? "" : document.getElementById("aporawv").textContent;
    out.wantSmall = toDisp(read, "alt");
    out.nar = document.getElementById("aponar").hidden ? "" : document.getElementById("aponarv").textContent;
    out.wantNar = toDisp((read * 308.15) / 288.15, "alt");
    out.k = {
      raw: await fit({ apo: read }),
      corrected: await fit({ apo: t, apoKind: "corrected" }),
      gps: await fit({ apo: t, apoKind: "gps" }),
      inertial: await fit({ apo: t, apoKind: "inertial" }),
      noTemp: await fit({ apo: read, tempC: null }),
    };
    // the run's weather moves on: the logged flight keeps its own day's
    await fit({ apo: read });
    const was = flApo(flList()[0]);
    Object.assign(L, { tempC: -5, pressure: 80000, tempAloft: [{ z: 2000, T: -30 }] });
    calSet(null);
    applyCal();
    runAll();
    out.keeps = Math.abs(flApo(flList()[0]) - was);
    out.ctx = Math.abs(
      simulate(flCtx(flList()[0]).D, flCtx(flList()[0]).L, lastSim.m, null, { noRef: true }).st.maxAlt / t - 1,
    );
    // a calibration fitted before this says to refit
    calSet({ k: 1.18, flights: ["t1"], n: 1, dm: "test" });
    renderFlightLog();
    out.old = /true heights/.test(document.getElementById("flcal").textContent);
    calSet({ k: 1, flights: ["t1"], n: 1, dm: "test", air: 1 });
    renderFlightLog();
    out.now = /true heights/.test(document.getElementById("flcal").textContent);
    out.row = document.querySelector(".flrow .flnum").textContent;
    calSet(null);
    applyCal();
    return out;
  });
  const num = (s) => parseFloat(String(s).replace(/,/g, ""));
  ok("true height undoes the altimeter's reading", m.inv < 1e-4, m.inv);
  ok("temperature profiles with the same ends stay apart", m.sep > 5, m.sep);
  ok("35 °C at 1,420 m reads 8 to 10% low", m.share > 0.9 && m.share < 0.92, m.share);
  ok("Results: the true apogee is the large number", Math.abs(num(m.big) - m.want) < 1, m);
  ok(
    "Results: the altimeter's reading is under it",
    Math.abs(num(m.small) - m.wantSmall) < 1 && /−9%/.test(m.small),
    m,
  );
  ok("Results: the NAR contest height is under that", Math.abs(num(m.nar) - m.wantNar) < 1, m);
  ok("a raw reading calibrates to the true drag", Math.abs(m.k.raw - 1) < 0.01, m.k);
  ok(
    "corrected and GPS heights aren't corrected again",
    Math.abs(m.k.corrected - 1) < 0.01 && Math.abs(m.k.gps - 1) < 0.01 && Math.abs(m.k.inertial - 1) < 0.01,
    m.k,
  );
  ok("without a temperature the reading stays as it is", m.k.noTemp == null || m.k.noTemp > 1.05, m.k);
  ok("a logged flight keeps its own day's air", m.keeps < 0.01 && m.ctx < 0.002, m);
  ok("a calibration to uncorrected readings says to refit", m.old && !m.now, m);
  ok("the log shows both heights", /Real .*altimeter read/.test(m.row), m.row);

  // the form and Flight vs prediction: the reading is entered, the true height is compared, the day's air is kept
  m = await p.evaluate(async () => {
    Object.assign(L, {
      tempC: 35,
      pressure: 84000,
      tempAloft: [
        { z: 1000, T: 27 },
        { z: 3000, T: 12 },
        { z: 20000, T: -56 },
      ],
    });
    flPut([]);
    runAll();
    const read = baroReading(lastSim.L, lastSim.st.maxAlt),
      wait = () => new Promise((r) => setTimeout(r, 400));
    flOpen();
    const sel = document.getElementById("fl-alti");
    sel.value = "other";
    sel.dispatchEvent(new Event("change"));
    const a = document.getElementById("fr-apo");
    a.value = toDisp(read, "alt").toFixed(0);
    a.dispatchEvent(new Event("input", { bubbles: true }));
    const out = { note: document.getElementById("fl-true").textContent };
    document.getElementById("fl-kind").value = "gps";
    document.getElementById("fl-kind").dispatchEvent(new Event("change", { bubbles: true }));
    out.gpsHidden = document.getElementById("fl-true").hidden;
    document.getElementById("fl-kind").value = "raw";
    document.getElementById("flsave").click();
    await wait();
    const rows = [...document.querySelectorAll(".cmpt tbody tr")].map((r) => [...r.cells].map((c) => c.textContent));
    out.apo = rows.find((r) => /Apogee|Highest/.test(r[0]));
    out.air = (document.getElementById("cmpair") || {}).textContent;
    document.querySelector('#cmpbtns [data-c="save"]').click();
    await wait();
    document.querySelector('#cmpbtns [data-c="close"]').click();
    const f = flList()[0];
    out.saved = f.air && { p: f.air.p, n: f.air.t.length };
    out.err = Math.abs(flApo(f) / lastSim.st.maxAlt - 1);
    // another temperature entered later: the air measured for the old one goes
    flOpen(f);
    document.getElementById("fl-temp").value = toDisp(10, "temp").toFixed(0);
    document.getElementById("flsave").click();
    await wait();
    out.edited = { air: !!flList()[0].air, apo: flApo(flList()[0]) / f.apo };
    return out;
  });
  ok("the form gives the true height for a reading", /True height in that day’s air/.test(m.note) && m.gpsHidden, m);
  ok(
    "Flight vs prediction compares the true height",
    m.apo && /read/.test(m.apo[1]) && /^0\.\d%$|^[+−]0\.\d%$/.test(m.apo[3]) && /corrected/.test(m.air),
    m,
  );
  ok("the day's air is saved with the flight", m.saved && m.saved.p === 84000 && m.saved.n >= 1 && m.err < 0.002, m);
  ok(
    "NAR contest height: 1,000 at 30.4 °C is 1,000 × 303.15 / 288.15",
    Math.abs((await p.evaluate(() => narHeight(1000, 30.4))) - 1052.06) < 0.01,
  );
  ok("NAR contest height is shown", /NAR contest height/.test(m.note) && /NAR contest rules/.test(m.air), m);
  ok("a changed temperature drops the saved air", !m.edited.air && m.edited.apo < 1.03, m);

  // a log with several heights: the barometer's is taken, and choosing another says what it is
  m = await p.evaluate(async () => {
    const o = lastSim.out,
      head = ["Time (s)", "Inertial_Altitude (ft)", "GPS Altitude (ft)", "Baro_Altitude_AGL (ft)", "Velocity (ft/s)"],
      file = (cols) => {
        let c = cols.map((i) => head[i]).join(",") + "\n";
        for (let i = 0; i < o.t.length; i += 3) {
          const h = o.alt[i] / 0.3048,
            row = [
              o.t[i].toFixed(2),
              h.toFixed(0),
              h.toFixed(0),
              (h * 0.92).toFixed(0),
              (o.vel[i] / 0.3048).toFixed(0),
            ];
          c += cols.map((k) => row[k]).join(",") + "\n";
        }
        return new File([c], "many.csv");
      },
      wait = () => new Promise((r) => setTimeout(r, 700)),
      kind = () => document.getElementById("af-kind").value,
      pick = (i) => {
        const s = document.getElementById("alt-a");
        s.value = String(i);
        s.dispatchEvent(new Event("change"));
        return kind();
      },
      out = {};
    await altOpenFile(file([0, 1, 2, 3, 4]), "new");
    await wait();
    out.auto = [altP.map.alt, kind()];
    out.inertial = pick(1);
    out.gps = pick(2);
    out.baro = pick(3);
    document.getElementById("altcancel").click();
    await altOpenFile(file([0, 1, 4]), "new");
    await wait();
    out.only = [altP.map.alt, kind()];
    document.getElementById("altcancel").click();
    return out;
  });
  ok("of several heights in a log, the barometer's is taken", m.auto[0] === 3 && m.auto[1] === "raw", m);
  ok(
    "an accelerometer or GPS height is recognized by its name",
    m.inertial === "inertial" && m.gps === "gps" && m.baro === "raw",
    m,
  );
  ok("a log with only an accelerometer height uses it as one", m.only[0] === 1 && m.only[1] === "inertial", m);

  ok("no page errors", !errs.length, errs);
  fs.rmSync(dir, { recursive: true, force: true });
  await browser.close();
  console.log(`${checks} checks, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})();

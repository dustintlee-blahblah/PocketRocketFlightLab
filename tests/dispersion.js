/*
 * The dispersion run on background workers: the same landings, to the last digit, as flying them one at a time in the
 * page; for one, two and three stages and with outboard motors; and with workers missing, failing or cancelled.
 *
 *   node tests/dispersion.js [app.html]
 */
"use strict";
const path = require("path");
const { chromium } = require("playwright");
const html = path.resolve(process.argv[2] || path.join(__dirname, "..", "web", "pocket-rocket-flight-lab.html"));
let failed = 0,
  n = 0;
const check = (ok, what) => {
  n++;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
(async () => {
  const b = await chromium.launch();
  // how: the page's Worker as it is, missing, or one whose script fails
  const open = async (how) => {
    const p = await b.newPage();
    p.on("pageerror", (e) => check(false, "page error: " + e.message));
    await p.route(/^https?:/, (r) => r.abort());
    await p.addInitScript((h) => {
      window.PR_EXPOSE = true;
      window.PR_NO_ASK = true;
      sessionStorage.setItem("rfs-splash", "1");
      const W = window.Worker;
      window.flown = 0;
      if (h === "none") delete window.Worker;
      else
        window.Worker = class extends W {
          constructor(u) {
            super(h === "broken" ? URL.createObjectURL(new Blob(["throw new Error('no')"])) : u);
            this.addEventListener("message", (e) => (window.flown += e.data.st ? 1 : 0));
          }
        };
    }, how);
    await p.goto("file://" + html);
    await p.waitForFunction(() => typeof runMC === "function" && typeof lastSim !== "undefined");
    await p.evaluate(() => (document.getElementById("legal").hidden = true));
    return p;
  };
  const fly = (p, kind) =>
    p.evaluate(async (k) => {
      const H128 = "a-5f4294d20002e9000000000d", // AeroTech H128W, 29 mm
        addStage = () => {
          bldRender();
          if (!document.querySelector('[data-stage="add"]')) document.querySelector(".bldaddtoggle").click();
          document.querySelector('[data-stage="add"]').click();
        };
      setL({ ...defaultLaunch(), wind: 3, mcN: 24, railType: "r1010" });
      bldNewDesign();
      setMotorId("a-5f4294d20002e900000007dd"); // AeroTech G80T, 29 mm
      if (k === "two" || k === "three") {
        addStage();
        setBoostId(H128);
      }
      if (k === "three") {
        addStage();
        setFirstId(H128);
      }
      bldChanged(true);
      bldApply();
      if (k === "outboard") D.extraMotors = [{ id: H128, n: 2, d: 0, ej: 5 }];
      renderMotors();
      window.flown = 0;
      runNow("anyway");
      const t0 = performance.now();
      while (!(lastMC && lastSim && lastMC.when === lastSim.when)) {
        if (performance.now() - t0 > 90000) return { why: document.getElementById("mcmsg").textContent || "no launch" };
        await new Promise((r) => setTimeout(r, 30));
      }
      return { pts: JSON.stringify(lastMC.pts), n: lastMC.n, flown: window.flown, three: !!lastSim.st.three };
    }, kind);
  const real = await open("real"),
    none = await open("none"),
    broken = await open("broken");
  for (const k of ["one", "two", "three", "outboard"]) {
    const a = await fly(real, k),
      c = await fly(none, k);
    if (a.why || c.why) console.log("     " + (a.why || c.why));
    check(a.flown === 24 && a.n === 24, `${k}: all 24 flights flown by the workers (${a.flown})`);
    check(c.flown === 0 && c.n === 24, `${k}: without workers, all flown in the page`);
    check(a.pts && a.pts === c.pts, `${k}: the same landings either way`);
    if (k === "three") check(a.three && c.three, "three: it is a three-stage flight");
    if (k === "one") check((await fly(broken, k)).pts === c.pts, "workers that fail: flown in the page, same landings");
  }
  // leaving the app: no new flight starts until it is back on the screen, and the landings are the same
  for (const [how, p] of [
    ["workers", real],
    ["in the page", none],
  ]) {
    const r = await p.evaluate(async () => {
      const wait = (ms) => new Promise((f) => setTimeout(f, ms)),
        msg = document.getElementById("mcmsg"),
        count = () => +(/^Flying (\d+) of/.exec(msg.textContent) || [0, 0])[1];
      let off = false;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => off });
      const show = (on) => {
        off = !on;
        document.dispatchEvent(new Event("visibilitychange"));
      };
      const run = async (leave) => {
        L.mcN = 400;
        runNow("anyway");
        let still = null;
        if (leave) {
          while (!count()) await wait(5);
          show(false);
          await wait(1500); // the flights under way land
          const a = count();
          await wait(3000);
          still = [a, count()];
          show(true);
        }
        while (!(lastMC && lastSim && lastMC.when === lastSim.when)) await wait(20);
        return { pts: JSON.stringify(lastMC.pts), secs: lastMC.secs, still };
      };
      const t0 = performance.now(),
        a = await run(true),
        took = (performance.now() - t0) / 1000,
        b = await run(false);
      delete document.hidden;
      return { ...a, same: a.pts === b.pts, took };
    });
    const [a, z] = r.still;
    check(a > 0 && a < 400 && a === z, `left the app (${how}): the run waits (${a} flights, still ${z} 3 s later)`);
    check(r.same, `back in the app (${how}): it finishes, with the same landings`);
    check(
      r.took - r.secs > 4,
      `the time away isn't counted (${how}: ${r.secs.toFixed(1)} s of ${r.took.toFixed(1)} s)`,
    );
  }
  const t = await real.evaluate(async () => {
    L.mcN = 1000;
    runNow();
    const msg = document.getElementById("mcmsg");
    while (!/^Flying \d+ of/.test(msg.textContent)) await new Promise((r) => setTimeout(r, 10));
    const t0 = performance.now();
    document.getElementById("mccancel").click();
    while (!/cancelled/.test(msg.textContent)) await new Promise((r) => setTimeout(r, 10));
    return performance.now() - t0;
  });
  check(t < 1000, `Cancel stops a run at once (${Math.round(t)} ms)`);
  await b.close();
  console.log(`${n} checks, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();

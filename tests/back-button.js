/*
 * Leaving the app and coming back:
 *   - Android's Back button (window.prBack) closes every pop-up box in the page, one press each, and only then leaves;
 *     while the safety agreement has to be agreed to, it leaves;
 *   - closed with unsaved changes, the app opens again with that rocket as it was; closed without, with no rocket.
 *
 *   node build.js && node tests/back-button.js [app.html]
 */
"use strict";
const path = require("path");
const { chromium } = require("playwright");
const html = path.resolve(process.argv[2] || path.join(__dirname, "..", "web", "pocket-rocket-flight-lab.html"));
let failed = 0,
  n = 0;
const check = (ok, what, got) => {
  n++;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || got === undefined ? "" : ": " + JSON.stringify(got)}`);
};
(async () => {
  const b = await chromium.launch(),
    // pages of one context share the device's storage; each new page is the app started afresh
    cx = await b.newContext({ viewport: { width: 412, height: 860 } });
  const open = async () => {
    const p = await cx.newPage();
    p.on("pageerror", (e) => check(false, "page error: " + e.message));
    await p.route(/^https?:/, (r) => r.abort());
    await p.addInitScript(() => {
      window.PR_EXPOSE = true;
      window.PR_NO_ASK = true;
      sessionStorage.setItem("rfs-splash", "1");
    });
    await p.goto("file://" + html);
    await p.waitForFunction(() => typeof openExample === "function");
    return p;
  };
  const state = (p) =>
    p.evaluate(() => ({
      open: !document.documentElement.classList.contains("nodesign"),
      name: D.name,
      len: BLD.stages[0].parts[0].len,
      motor: motorId,
      wind: L.wind,
      file: SOURCE ? SOURCE.name : "",
      dirty: isDirty(),
      title: document.getElementById("rtitle").textContent,
      save: !document.getElementById("savefile").hidden,
      note: document.getElementById("orkreport").textContent,
    }));
  const agree = (p) => p.evaluate(() => (document.getElementById("legal").hidden = true));

  let p = await open();
  check(
    await p.evaluate(() => !document.getElementById("legal").hidden && prBack() === false),
    "Back leaves while the safety agreement has to be agreed to",
  );
  await agree(p);
  check(!(await state(p)).open, "a first start has no rocket open");
  await p.evaluate(() => openExample(0));
  check(await p.evaluate(() => prBack() === false), "Back leaves from a main screen");
  const boxes = await p.evaluate(() => {
    const ids = [...document.querySelectorAll(".modal")].map((m) => m.id);
    return ids.map((id) => {
      const m = document.getElementById(id);
      let tap = "";
      const see = (e) => (tap = e.target.id);
      m.addEventListener("click", see);
      m.hidden = false;
      const taken = prBack() === true,
        shut = m.hidden;
      m.hidden = true;
      m.removeEventListener("click", see);
      return { id, taken, shut, tap, after: prBack() };
    });
  });
  // these wire their buttons when they are opened, so here it is the button Back presses that is checked
  const wired = {
    addpick: "addcancel",
    partpick: "partcancel",
    runpick: "runcancel",
    motorask: "motorno",
    motordel: "motordelno",
    overask: "overno",
    calwarn: "calwarnok",
  };
  for (const x of boxes)
    // the CAD box stays up until its file is built
    check(
      x.taken && x.after === false && (x.id === "cadbusy" ? !x.shut : x.shut || (x.tap && x.tap === wired[x.id])),
      `Back closes ${x.id}`,
      x,
    );
  check(boxes.length > 20, `all the page's boxes tried (${boxes.length})`);
  const real = await p.evaluate(async () => {
    const shut = (id) => document.getElementById(id).hidden,
      out = {};
    document.getElementById("savecopy").click();
    out.name = !shut("namebox") && prBack() && shut("namebox");
    document.getElementById("showabout").click();
    document.getElementById("showlegal").click();
    out.legal = !shut("legal") && prBack() && shut("legal");
    if (!shut("about")) prBack();
    out.about = shut("about");
    showTab("rocket");
    document.querySelector(".bldaddtoggle").click();
    out.add = !shut("addpick") && prBack() && shut("addpick");
    partPick();
    out.part = !shut("partpick") && prBack() && shut("partpick");
    const a = askOverwrite("x.ork");
    out.over = !shut("overask") && prBack() && (await a) === null;
    out.left = prBack();
    return out;
  });
  check(
    real.name && real.legal && real.about && real.over && real.add && real.part && real.left === false,
    "Back cancels naming, overwriting, adding a part, the parts library and the agreement read again",
    real,
  );
  await p.close();

  p = await open();
  await agree(p);
  check(!(await state(p)).open, "closed with nothing unsaved: opens with no rocket");
  await p.evaluate(async () => {
    await openExample(0);
    BLD.name = "Left <b>unsaved";
    BLD.stages[0].parts[0].len = 0.333;
    bldChanged(true);
    bldApply();
    L.wind = 4.25;
    changed();
  });
  const was = await state(p);
  await p.close();
  p = await open();
  await agree(p);
  const now = await state(p);
  check(was.dirty && now.open, "closed with unsaved changes: opens with that rocket", now);
  check(
    ["name", "len", "motor", "wind", "file", "dirty", "title", "save"].every((k) => was[k] === now[k]) &&
      /\*$/.test(now.title) &&
      now.save,
    "the rocket, motor, conditions and file are as they were, still marked unsaved",
    [was, now],
  );
  check(/as you left it/.test(now.note) && now.note.includes("Left <b>unsaved"), "and it says so", now.note);
  check(
    await p.evaluate(() => {
      runNow("anyway");
      return !!lastSim && lastSim.st.maxAlt > 10;
    }),
    "it flies",
  );
  await p.evaluate(() => markClean());
  await p.close();
  p = await open();
  check(!(await state(p)).open, "once saved and closed: opens with no rocket");
  await p.evaluate(() => {
    L.wind = 1;
    changed();
  });
  await p.close();
  p = await open();
  check(!(await state(p)).open, "a setting changed with no rocket open doesn't open one next time");
  await b.close();
  console.log(`${n} checks, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();

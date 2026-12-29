/*
 * Saving, and what must not be lost:
 *   - in the Android app (a stand-in for its bridge, which keeps files the way MainActivity.java does): a cancelled or
 *     failed save is not a save; a file picked later for something else is never written over; a copy cancelled leaves
 *     the original as the open file;
 *   - changes the browser had not written to the disk when the app was closed by force come back;
 *   - a design file too big for the browser's storage keeps its stored runs and pictures;
 *   - a three-stage rocket's first-stage motor counts as a change, undoing everything doesn't;
 *   - removing an uploaded motor the rocket flies asks first and keeps a cluster a cluster;
 *   - motor files whose names start with a digit; weather that arrives after the site was changed; a drag calibration
 *     still running when another rocket is opened.
 *
 *   node build.js && node tests/saving.js [app.html]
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
const T120 = "T120X 38 200 P 0.12 0.25 Test\n 0.05 130\n 0.8 125\n 1.0 0\n;\n";
/**
 * The Android app's bridge, as MainActivity.java has it. pick(uri): the file picker's answer to an Open;
 * answer: what the person does in the next Save picker ("save", "cancel" or "fail").
 */
const bridge = () => {
  const S = (window.phone = { files: {}, pending: null, source: null, answer: "save", saves: 0, n: 0 });
  const finish = (name, b64) => {
    S.saves++;
    const how = S.answer;
    setTimeout(() => {
      if (how !== "save") return window.prSaveDone(how === "cancel" ? "cancelled" : "failed", "");
      const uri = `content://made/${++S.n}/${name}`;
      S.files[uri] = b64;
      window.prSaveDone("saved", uri);
    }, 60);
  };
  window.PocketRocketApp = {
    reportsSaves: () => true,
    saveFile: finish,
    saveFileAsSource: finish,
    saveToSource: (b) => (S.source ? ((S.files[S.source] = b), true) : false),
    markSource: () => {
      if (S.pending) S.source = S.pending;
      S.pending = null;
    },
    clearSource: () => (S.source = S.pending = null),
    useSource: (u) => (S.source = u),
    getSource: () => S.source || "",
    readUri: (u) => S.files[u] || "",
    renameSource: () => "",
    takeIncoming: () => "",
    openExternal: () => true,
  };
};
(async () => {
  const b = await chromium.launch();
  const open = async (cx, phone) => {
    const p = await cx.newPage();
    p.on("pageerror", (e) => check(false, "page error: " + e.message));
    await p.route(/^https?:/, (r) => r.abort());
    await p.addInitScript(() => {
      window.PR_EXPOSE = true;
      window.PR_NO_ASK = true;
      sessionStorage.setItem("rfs-splash", "1");
    });
    if (phone) await p.addInitScript(bridge);
    await p.goto("file://" + html);
    await p.waitForFunction(() => typeof openExample === "function");
    await p.evaluate(() => (document.getElementById("legal").hidden = true));
    return p;
  };
  const size = { viewport: { width: 412, height: 860 } };

  // ---- the Android app
  {
    const p = await open(await b.newContext(size), true);
    const look = () =>
      p.evaluate(() => ({
        name: D.name,
        dirty: isDirty(),
        flag: localStorage.getItem("rfs-unsaved"),
        file: SOURCE ? SOURCE.name : "",
        msg: document.getElementById("savemsg").textContent,
        at: phone.source,
        files: Object.keys(phone.files).length,
      }));
    const save = async (name, answer) => {
      await p.evaluate(
        ([nm, a]) => {
          phone.answer = a;
          document.getElementById("savefile").click();
          document.getElementById("savename").value = nm;
          document.getElementById("nameok").click();
        },
        [name, answer],
      );
      await p.waitForTimeout(500);
      return look();
    };
    await p.evaluate(() => {
      bldNewDesign();
      BLD.name = "First";
      BLD.stages[0].parts[0].len = 0.2;
      bldChanged(true);
      bldApply();
    });
    for (const how of ["cancel", "fail"]) {
      const s = await save("one", how);
      check(s.dirty && s.flag === "1" && !s.file && !/^Saved/.test(s.msg), `first save, ${how}: still unsaved`, s);
    }
    const s = await save("one", "save");
    check(!s.dirty && s.file === "one.ork" && /made\/1\/one/.test(s.at) && /^Saved/.test(s.msg), "then saved", s);
    // Save changes writes into that file
    const over = await p.evaluate(async () => {
      BLD.stages[0].parts[0].len = 0.25;
      bldChanged(true);
      bldApply();
      const was = phone.files[phone.source];
      document.getElementById("savefile").click();
      document.getElementById("overyes").click();
      await new Promise((r) => setTimeout(r, 500));
      return { changed: phone.files[phone.source] !== was, dirty: isDirty() };
    });
    check(over.changed && !over.dirty, "Save changes writes over it", over);
    // a copy, cancelled: the original stays the open file
    const copy = await p.evaluate(async () => {
      const at = phone.source;
      phone.answer = "cancel";
      document.getElementById("savecopy").click();
      document.getElementById("savename").value = "two";
      document.getElementById("nameok").click();
      await new Promise((r) => setTimeout(r, 500));
      return { same: phone.source === at, file: SOURCE.name };
    });
    check(copy.same && copy.file === "one.ork", "a cancelled copy leaves the original open", copy);
    // Save before opening another design, cancelled: the other isn't opened
    const other = await p.evaluate(async () => {
      bldNewDesign();
      BLD.name = "Keep me";
      BLD.stages[0].parts[0].len = 0.31;
      bldChanged(true);
      bldApply();
      let opened = false;
      confirmUnsaved(() => (opened = true));
      phone.answer = "cancel";
      document.getElementById("recentsave").click();
      await new Promise((r) => setTimeout(r, 500));
      const a = { opened, name: D.name, dirty: isDirty(), text: document.getElementById("recenttxt").textContent };
      document.getElementById("recentcancel").click();
      return a;
    });
    check(
      !other.opened && other.name === "Keep me" && other.dirty,
      "a cancelled save doesn't open the next design",
      other,
    );
    // a motor file picked, then another motor configuration: the design's own file stays the one saved into
    const cfg = await p.evaluate(async () => {
      await openExample(0);
      const xml = SOURCE.text,
        buf = await zipDeflate([{ name: "rocket.ork", data: new TextEncoder().encode(xml) }]);
      phone.files["content://picked/rocket.ork"] = "x";
      phone.pending = "content://picked/rocket.ork";
      await loadDesignXml(xml, "rocket.ork", buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
      const first = phone.source;
      phone.pending = "content://picked/motor.eng"; // a motor file, picked on the Motor tab
      await loadDesignXml(SOURCE.text, SOURCE.name, null, { cfg: (SOURCE.text.match(/configid="([^"]+)"/) || [])[1] });
      return { first, now: phone.source };
    });
    check(
      cfg.first === "content://picked/rocket.ork" && cfg.now === cfg.first,
      "a motor file never becomes the design's file",
      cfg,
    );
    // the PDF report's messages
    const pdf = await p.evaluate(async () => {
      runNow("anyway");
      phone.answer = "cancel";
      showTab("results");
      const m = document.getElementById("exportmsg") || {},
        r = await downloadsNS.save({ filename: "a.pdf", data: new ArrayBuffer(4) }).catch((e) => e.code);
      return { r, m: m.textContent };
    });
    check(pdf.r === "declined", "other files: a cancel is a cancel", pdf);
    await p.close();
  }

  // ---- changes the browser hadn't written to the disk
  {
    const cx = await b.newContext(size);
    let p = await open(cx);
    await p.evaluate(async () => {
      bldNewDesign();
      BLD.name = "Older";
      bldChanged(true);
      bldApply();
    });
    await p.waitForTimeout(800);
    const old = await p.evaluate(() => JSON.stringify(localStorage));
    await p.evaluate(async () => {
      BLD.name = "Newer";
      BLD.stages[0].parts[0].len = 0.444;
      bldChanged(true);
      bldApply();
    });
    await p.waitForTimeout(800);
    // as if closed by force: what localStorage held a moment ago is all that reached the disk
    await p.evaluate((o) => {
      const x = JSON.parse(o);
      Object.keys(localStorage).forEach((k) => localStorage.removeItem(k));
      for (const k in x) localStorage.setItem(k, x[k]);
    }, old);
    await p.close();
    p = await open(cx);
    await p.waitForTimeout(1500);
    const s = await p.evaluate(() => ({ name: D.name, len: BLD.stages[0].parts[0].len, dirty: isDirty() }));
    check(s.name === "Newer" && s.len === 0.444 && s.dirty, "the last changes come back", s);
    await p.evaluate(() => document.getElementById("legal").remove());
    await p.reload();
    await p.waitForTimeout(1200);
    check(await p.evaluate(() => D.name === "Newer"), "and it settles: opened again, still right");
    // cleared on purpose stays cleared
    await p.evaluate(() => localStorage.clear());
    await p.close();
    for (const again of ["", ", the next time too"]) {
      p = await open(cx);
      await p.waitForTimeout(1200);
      check(await p.evaluate(() => D.name !== "Newer"), `cleared storage stays cleared${again}`);
      if (!again) await p.close();
    }
    await p.close();
  }

  // ---- a file too big for localStorage
  {
    const cx = await b.newContext(size);
    let p = await open(cx);
    const put = await p.evaluate(async () => {
      await openExample(0);
      const xml = SOURCE.text.replace("</openrocket>", `<!-- ${"x".repeat(6e6)} --></openrocket>`),
        buf = await zipDeflate([
          { name: "rocket.ork", data: new TextEncoder().encode(xml) },
          { name: "decals/a.png", data: new Uint8Array(300) },
        ]);
      await loadDesignXml(xml, "big.ork", buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
      BLD.stages[0].parts[0].len = 0.21;
      bldChanged(true);
      bldApply();
      return { text: SOURCE.text.length, extras: SOURCE.extras.length };
    });
    await p.waitForTimeout(1500);
    await p.close();
    p = await open(cx);
    const got = await p.evaluate(async () => {
      await sourceReady;
      return {
        text: SOURCE && SOURCE.text.length,
        extras: SOURCE && SOURCE.extras.length,
        name: SOURCE && SOURCE.name,
        dirty: isDirty(),
      };
    });
    check(
      got.text === put.text && got.extras === put.extras && got.name === "big.ork" && got.dirty,
      "a 6 MB design file is whole after reopening",
      [put, got],
    );
    await p.close();
  }

  // ---- what counts as a change; motors; races
  {
    const p = await open(await b.newContext(size));
    const first = await p.evaluate(() => {
      const add = () => {
        bldRender();
        if (!document.querySelector('[data-stage="add"]')) document.querySelector(".bldaddtoggle").click();
        document.querySelector('[data-stage="add"]').click();
      };
      bldNewDesign();
      add();
      add();
      bldChanged(true);
      bldApply();
      markClean();
      const was = isDirty();
      setFirstId("a-5f4294d20002e9000000000d");
      changed();
      return [was, isDirty(), !document.getElementById("savefile").hidden];
    });
    check(!first[0] && first[1] && first[2], "a first-stage motor change is a change", first);
    const undo = await p.evaluate(async () => {
      const out = [];
      for (let i = 0; i < EXAMPLES.length; i++) {
        await openExample(i);
        const a = isDirty();
        BLD.stages[0].parts[0].len += 0.01;
        bldChanged(true);
        const c = isDirty();
        bldUndoStep(-1);
        out.push([a, c, isDirty()]);
      }
      return out;
    });
    check(
      undo.every(([a, c, d]) => !a && c && !d),
      "examples open clean, and undoing the edit makes them clean again",
      undo,
    );
    const wv = await p.evaluate(() => {
      L.waiver = 1234;
      const e = document.getElementById("f-waiver");
      if (!e) return null;
      e.value = "5000";
      e.dispatchEvent(new Event("input", { bubbles: true }));
      return [isDirty(), /\*$/.test(document.getElementById("rtitle").textContent)];
    });
    check(!wv || (wv[0] && wv[1]), "a waiver change shows as unsaved", wv);
    const eng = await p.evaluate((t) => {
      const l = parseEng("168H54-10A 29 187 10 0.08 0.17 Test\n 0.1 60\n 1 50\n 2 0\n;\n" + t);
      return [l.length, l[0] && l[0].name, l[0] && motorStats(l[0]).I, l[1] && l[1].name];
    }, T120);
    check(
      eng[0] === 2 && eng[1] === "168H54-10A" && eng[2] > 50 && eng[2] < 120 && eng[3] === "T120X",
      "motor names that start with a digit",
      eng,
    );
    const del = await p.evaluate(async (t) => {
      bldNewDesign();
      showTab("motor");
      const f = new File([t], "t.eng"),
        dt = new DataTransfer();
      dt.items.add(f);
      const inp = document.getElementById("engfile");
      inp.files = dt.files;
      inp.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 600));
      const u = USER_MOTORS.find((m) => m.name === "T120X");
      // a ring of three
      const tube = BLD.stages[0].parts.find((x) => x.type === "tube");
      tube.od = 0.12;
      const k = tube.kids.find((x) => x.motor || x.type === "mount");
      k.od = 0.0402;
      k.wall = 0.001;
      k.cluster = "3-ring";
      k.motor = { id: u.id, mfr: u.mfr, name: u.name, dia: u.dia, len: u.len };
      setMotorId(u.id);
      bldChanged(true);
      const before = flightMotor();
      const press = async (id) => {
        const q = document.getElementById("fsearch");
        mountFilter();
        q.value = "T120X";
        q.dispatchEvent(new Event("input", { bubbles: true }));
        renderMotors();
        const x = [...document.querySelectorAll(".del")].find((e) => e.dataset.id === u.id);
        if (!x) return `not listed: ${document.getElementById("motorlist")?.textContent.slice(0, 200)}`;
        x.click();
        const asked = !document.getElementById("motordel").hidden;
        document.getElementById(id).click();
        await new Promise((r) => setTimeout(r, 100));
        return asked;
      };
      const a1 = await press("motordelno"),
        kept = USER_MOTORS.some((m) => m.id === u.id),
        a2 = await press("motordelyes"),
        after = flightMotor();
      return {
        a1,
        kept,
        a2,
        before: [before.count, before.cn || before.name],
        after: [after.count, after.cn || after.name],
        gone: !JSON.stringify(BLD).includes(u.id),
      };
    }, T120);
    check(
      del.a1 && del.kept && del.a2 && del.gone && del.before[0] === 3 && del.after[0] === 3,
      "removing a motor in use asks, and the cluster stays three",
      del,
    );
    // weather for a site left while it loaded
    const wx = await p.evaluate(async () => {
      const real = window.fetch;
      let go;
      window.fetch = () => new Promise((r) => (go = r));
      L.lat = 37;
      L.lon = -97;
      const temp = L.tempC,
        d = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
      document.getElementById("wxwhen").value = d + "T12:00";
      document.getElementById("wxgo").click();
      await new Promise((r) => setTimeout(r, 200));
      L.lat = 40;
      if (go)
        go({
          ok: true,
          status: 200,
          json: async () => ({ hourly: { time: [d + "T12:00"], temperature_2m: [44] }, elevation: 0 }),
          text: async () => "{}",
        });
      await new Promise((r) => setTimeout(r, 400));
      window.fetch = real;
      return { asked: !!go, same: L.tempC === temp, msg: document.getElementById("wxmsg")?.textContent };
    });
    check(wx.asked && wx.same, "weather for a site left meanwhile isn't used", wx);
    // a calibration still running when another rocket is opened
    const cal = await p.evaluate(async () => {
      await openExample(1);
      L.mcN = 10;
      runNow("anyway");
      const st = lastSim.st,
        mk = (i, f) => ({
          id: "t" + i,
          apo: st.maxAlt * f,
          motorId,
          date: "2026-01-0" + i,
          cal: true,
          L: { ...L },
          D: null,
        });
      flPut([mk(1, 0.93), mk(2, 0.95)]);
      const can = flList().every((f) => flCtx(f)),
        key = calKey(),
        run = flFit();
      await openExample(0);
      runNow("anyway");
      await run;
      return { can, moved: calKey() !== key, here: !!calGet(), scale: D.dragScale };
    });
    check(cal.moved && !cal.here && cal.scale === 1, "a calibration isn't given to another rocket", cal);
    await p.close();
  }
  await b.close();
  console.log(`${n} checks, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();

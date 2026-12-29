/**
 * Files from other people can't run code in the app. Every piece of text in an OpenRocket, RockSim and RASAero II
 * design, a RASP and a RockSim motor file, an altimeter log and a Flight Log backup is replaced with HTML that would
 * run a script if any screen put it on the page unescaped. The files are opened, flown, looked at on every tab with
 * every section open, exported and logged; nothing may run and no element of theirs may reach the page.
 * usage: node tests/hostile-text.js [page.html]
 */
"use strict";
const fs = require("fs"),
  os = require("os"),
  path = require("path");
const { chromium } = require("playwright");
const html = path.resolve(process.argv[2] || path.join(__dirname, "..", "web", "pocket-rocket-flight-lab.html"));

let checks = 0;
const fails = [];
const ok = (what, cond, got) => {
  checks++;
  if (!cond) fails.push(`${what}${got === undefined ? "" : ": " + JSON.stringify(got)}`);
};
/** Breaks out of an attribute, single or double quoted, and of text; no spaces, as a .eng file splits on them. */
const EVIL = `"'><img/src="x"class="evil"onerror="window.pwned=1">`,
  xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
  curve = "0.05 300\n0.5 280\n1.4 150\n1.5 0\n",
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pr-hostile-"));

(async () => {
  const browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 412, height: 860 }, acceptDownloads: true });
  p.on("pageerror", (e) => fails.push("pageerror: " + e.message));
  await p.route(/^https?:(?!.*jspdf)/, (r) => r.abort());
  await p.route(/jspdf\.umd\.min\.js$/, (r) =>
    r.fulfill({
      path: path.join(__dirname, "..", "android", "app", "src", "main", "assets", "jspdf.umd.min.js"),
      contentType: "application/javascript",
    }),
  );
  await p.addInitScript(() => {
    window.PR_EXPOSE = true;
    window.PR_NO_ASK = true;
    localStorage.setItem("rfs-disclaimer-v2", JSON.stringify({ accepted: true, version: "2026-11-02" }));
    localStorage.setItem("rfs-bp-ack", "1");
    sessionStorage.setItem("rfs-splash", "1");
  });
  await p.goto("file://" + html);
  await p.waitForFunction(() => typeof window.loadDesignXml === "function");
  await p.evaluate(() => (document.getElementById("legal").hidden = true));

  const clean = async (where) => {
    await p.waitForTimeout(150);
    const r = await p.evaluate(() => ({
      ran: window.pwned || 0,
      n: document.querySelectorAll(".evil").length,
      at: [...document.querySelectorAll(".evil")]
        .slice(0, 3)
        .map((e) => (e.closest("[id]") ? e.closest("[id]").id : e.parentNode.tagName)),
    }));
    ok(`${where}: nothing of the file's ran or reached the page`, !r.ran && !r.n, r);
    await p.evaluate(() => {
      window.pwned = 0;
      document.querySelectorAll(".evil").forEach((e) => e.remove());
    });
  };
  /** Every tab, with every section and part opened. */
  const look = async (what) => {
    for (const t of ["rocket", "motor", "flight", "results"]) {
      await p.evaluate((t) => {
        showTab(t);
        document.querySelectorAll("details").forEach((d) => (d.open = true));
        document.querySelectorAll('[aria-expanded="false"]').forEach((b) => {
          if (/menu|recent|more/i.test(b.id) || b.closest(".tabs")) return;
          b.click();
        });
      }, t);
      await clean(`${what}, ${t} tab`);
    }
    await p.evaluate(() => {
      showTab("rocket");
      for (const st of BLD.stages)
        for (const q of st.parts)
          for (const k of [q, ...(q.kids || [])]) {
            BLD.sel = k.id;
            bldRender();
          }
    });
    await clean(`${what}, each part in the editor`);
  };

  // ---- the design files: every text that isn't a number, a setting's name or an id
  const files = await p.evaluate(
    async ({ EVIL }) => {
      await openExample(3);
      const ork = bldToOrk(BLD, L),
        rkt = orkToRkt(ork, rktExportInfo()).text,
        cdx = designToCdx(D, L, { name: "x", motor: flightMotor(), nozzle: 0.01, boostNozzle: 0 }).text,
        evil = (text, tags) => {
          const d = new DOMParser().parseFromString(text, "application/xml");
          for (const e of d.getElementsByTagName("*"))
            if (!e.children.length && tags.test(e.tagName)) e.textContent = EVIL;
          return new XMLSerializer().serializeToString(d);
        },
        withText = ork.replace("<rocket>", "<rocket><comment>c</comment><designer>d</designer><revision>r</revision>");
      return {
        ork: evil(
          withText,
          /^(name|comment|designer|revision|material|manufacturer|partno|designation|preset|simulator|calculator|digest)$/,
        ),
        // the same with unknown words in the settings
        odd: evil(
          withText,
          /^(name|material|shape|finish|crosssection|deployevent|separationevent|ignitionevent|clusterconfiguration|type|delay|packedtype|masscomponenttype)$/,
        ),
        rkt: evil(rkt, /^(Name|Material|EngineCode|EngineMfg|SimulationName|Comments|PartMfg|PartNo|PartDesc)$/),
        cdx: evil(cdx, /^(Comments|Name|Engine|SustainerEngine|Booster1Engine|Finish|AirfoilSection|Shape|Surface)$/),
      };
    },
    { EVIL },
  );
  for (const [ext, text] of [
    ["ork", files.ork],
    ["ork", files.odd],
    ["rkt", files.rkt],
    ["CDX1", files.cdx],
  ]) {
    const what = text === files.odd ? "a design with odd settings" : `a .${ext} design`;
    const f = path.join(tmp, `d${Math.random().toString(36).slice(2, 6)}.${ext}`);
    fs.writeFileSync(f, text);
    await p.setInputFiles("#orkfile", f);
    await p.waitForTimeout(700);
    await p.evaluate(async () => {
      await runNow("anyway");
    });
    const nm = await p.evaluate(() => BLD.name + document.getElementById("rfile").textContent);
    ok(
      `${what}: opened, with that text in it`,
      (ext === "CDX1" || nm.includes("evil")) && nm.includes(path.basename(f)),
      nm,
    );
    await look(what);
  }

  // ---- motor files
  await p.evaluate(() => openExample(3));
  for (const [name, text] of [
    ["m.eng", `${EVIL} 54 240 ${EVIL} 0.12 0.3 ${EVIL}\n${curve}`],
    [
      "m.rse",
      `<engine-database><engine-list><engine code="${xml(EVIL)}" mfg="${xml(EVIL)}" dia="29" len="240" delays="${xml(EVIL)}" propWt="120" initWt="300"><data>${curve
        .trim()
        .split("\n")
        .map((l) => `<eng-data t="${l.split(" ")[0]}" f="${l.split(" ")[1]}"/>`)
        .join("")}</data></engine></engine-list></engine-database>`,
    ],
  ]) {
    await p.setInputFiles("#engfile", { name, mimeType: "text/plain", buffer: Buffer.from(text) });
    await p.waitForTimeout(600);
    const id = await p.evaluate(async () => {
      const m = allMotors().filter((m) => /evil/.test(m.name));
      if (!m.length) return null;
      setMotorId(m[m.length - 1].id);
      bldChanged(true);
      await runNow();
      return m[m.length - 1].id;
    });
    ok(`${name}: its motor is in the list and flown`, !!id);
    await look(name);
  }
  // the report, the Flight Log and its files, with that motor flown
  await p.evaluate(() => showTab("results"));
  const dl = p.waitForEvent("download", { timeout: 60000 }).catch(() => null);
  await p.evaluate(() => document.getElementById("exportbtn").click());
  ok(
    "the PDF report is made with that motor",
    !!(await dl),
    await p.evaluate(() => [!!lastSim, document.getElementById("exportmsg").textContent]),
  );
  await clean("the PDF report");

  // ---- an altimeter log, saved as a flight
  await p.evaluate(async () => {
    await openExample(3);
    await runNow();
    showTab("results");
  });
  const log = `${EVIL},${EVIL}\nTime (s),Altitude (ft),${EVIL}\n${Array.from({ length: 300 }, (_, i) => `${(i * 0.1).toFixed(1)},${Math.round(Math.max(0, 200 * i * 0.1 - 9 * (i * 0.1) ** 2))},${EVIL}`).join("\n")}\n`;
  await p.setInputFiles("#flaltfile", { name: `log.csv`, mimeType: "text/csv", buffer: Buffer.from(log) });
  await p.waitForTimeout(1200);
  await p.evaluate(() => document.getElementById("altok").click());
  await p.waitForTimeout(1500);
  await clean("an altimeter log");
  await p.evaluate(() => document.querySelector('#cmpbtns [data-c="save"]').click());
  await p.waitForTimeout(800);

  // ---- a Flight Log backup: that flight, with every text in it replaced, for the open rocket and for another
  const one = p.waitForEvent("download", { timeout: 20000 });
  await p.evaluate(() => document.getElementById("flexp").click());
  const j = JSON.parse(fs.readFileSync(await (await one).path(), "utf8")),
    evil = (o, k) =>
      Array.isArray(o)
        ? o.map((x) => evil(x))
        : o && typeof o === "object"
          ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, evil(v, k)]))
          : typeof o === "string" && k !== "date"
            ? EVIL + (k === "id" ? "1" : "")
            : o,
    keys = Object.keys(j.designs);
  ok("a flight was saved to put in the backup", keys.length === 1 && j.designs[keys[0]].flights.length === 1, keys);
  for (const f of j.designs[keys[0]].flights)
    for (const k of ["cls", "motor", "site", "result", "notes", "delay", "wind", "level", "flyer"])
      if (f[k] == null || typeof f[k] !== "object") f[k] = "x";
  j.designs = { [keys[0]]: evil(j.designs[keys[0]]), [EVIL]: evil(j.designs[keys[0]]) };
  await p.evaluate(() => flSaveAll({}));
  await p.setInputFiles("#flimp", {
    name: "b.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(j)),
  });
  await p.waitForTimeout(800);
  ok("the backup is taken in", (await p.evaluate(() => flList().length)) === 1);
  await clean("a Flight Log backup");
  await p.evaluate(() => document.getElementById("flallbtn").click());
  await clean("the list of every rocket's flights");
  await p.keyboard.press("Escape");
  for (let i = 0; i < 12; i++) {
    const more = await p.evaluate((i) => {
      showTab("results");
      const b = [...document.querySelectorAll("#v-results button")].filter(
        (b) => b.closest('[id^="fl"]') && !/export|import|delete|remove|backup|csv/i.test(b.textContent + b.id),
      )[i];
      if (b) b.click();
      return !!b;
    }, i);
    if (!more) break;
    await clean(`a Flight Log backup, button ${i + 1}`);
    await p.keyboard.press("Escape");
  }

  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`hostile text: ${checks} checks, ${fails.length} failed`);
  for (const f of fails) console.log("  FAIL " + f);
  process.exit(fails.length ? 1 : 0);
})();

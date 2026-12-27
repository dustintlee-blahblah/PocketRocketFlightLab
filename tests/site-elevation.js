#!/usr/bin/env node
/*
 * The field elevation looked up from a launch site's coordinates, with stand-ins for the map services: typed
 * coordinates, a site added at the ones in use or at others, the two sources against each other, no connection, going
 * back to the elevation before, and entries that overtake a lookup.
 *
 *   node build.js && node tests/site-elevation.js [--html other-build.html]
 */
"use strict";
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
const CORS = { "access-control-allow-origin": "*" };

(async () => {
  const browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 412, height: 860 } });
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  // a tile of heights, the same all over but for a rougher patch of the given relief
  const tile = (h, rough) =>
    p.evaluate(
      async ([h, rough]) => {
        const cv = document.createElement("canvas");
        cv.width = cv.height = 512;
        const c = cv.getContext("2d"),
          im = c.createImageData(512, 512);
        for (let i = 0; i < 512 * 512; i++) {
          const v = h + (rough ? ((i * 7919) % 997) * (rough / 997) : 0) + 32768;
          im.data.set([v >> 8, v & 255, (v % 1) * 256, 255], i * 4);
        }
        c.putImageData(im, 0, 0);
        const b = await new Promise((r) => cv.toBlob(r, "image/png"));
        return [...new Uint8Array(await b.arrayBuffer())];
      },
      [h, rough],
    );
  let S = {};
  await p.route(/^https?:/, async (r) => {
    const u = r.request().url();
    if (S.slow) await new Promise((res) => setTimeout(res, S.slow));
    if (/api\.open-meteo\.com\/v1\/elevation/.test(u))
      return S.coarse == null
        ? r.abort()
        : r.fulfill({
            status: 200,
            headers: CORS,
            contentType: "application/json",
            body: JSON.stringify({ elevation: [S.coarse] }),
          });
    if (/tiles\.mapterhorn\.com/.test(u) && S.fine != null)
      return r.fulfill({ status: 200, headers: CORS, contentType: "image/png", body: S.tile });
    if (/tiles\.mapterhorn\.com/.test(u) && S.sea) return r.fulfill({ status: 404, headers: CORS, body: "" });
    return r.abort();
  });
  await p.addInitScript(() => {
    window.PR_EXPOSE = true;
    window.PR_NO_ASK = true;
    localStorage.setItem("rfs-site-photo", "false"); // the elevation doesn't wait on, or need, the site's photo
    sessionStorage.setItem("rfs-splash", "1");
  });
  await p.goto("file://" + html);
  await p.waitForFunction(() => typeof window.openExample === "function");
  await p.evaluate(() => {
    document.getElementById("legal").hidden = true;
    setUnits("met");
    document.getElementById("t-flight").click();
  });
  const set = async (s) => {
    S = s;
    if (s.fine != null) S.tile = Buffer.from(await tile(s.fine, s.rough || 0));
  };
  const type = async (at) => {
    await p.fill("#sitecoord", at);
    await p.press("#sitecoord", "Enter");
    await p.locator("#sitecoord").blur();
  };
  const now = () =>
    p.evaluate(() => {
      const el = document.getElementById("siteelevmsg"),
        b = el.lastElementChild,
        sites = JSON.parse(localStorage.getItem("rfs-sites") || "[]"),
        cur = JSON.parse(localStorage.getItem("rfs-site") || '""');
      return {
        elev: L.elev,
        field: +document.getElementById("f-elev").value,
        say: el.hidden ? "" : el.firstElementChild.textContent,
        button: el.hidden || b.hidden ? "" : b.textContent,
        site: document.getElementById("sitemsg").textContent,
        cur,
        saved: (sites.find((x) => x.name === cur) || { v: {} }).v.elev,
        save: !document.getElementById("sitesave").hidden,
      };
    });
  const settle = async () => {
    await p.waitForTimeout(150);
    await p.waitForFunction(
      () =>
        !/Looking up/.test(
          document.getElementById("siteelevmsg").textContent + document.getElementById("sitemsg").textContent,
        ),
      null,
      { polling: 100, timeout: 40000 },
    );
    return now();
  };
  const add = async (name, coord) => {
    if (await p.evaluate(() => document.getElementById("sitemgr").hidden)) await p.click("#sitemanage");
    await p.click('[data-t="add"]');
    await p.fill("#siteaddname", name);
    if (coord != null) await p.fill("#siteaddcoord", coord);
    await p.click('[data-t="addsave"]');
  };
  let g;

  /* typed coordinates */
  await set({ fine: 5307.5, coarse: 5306 });
  await type("28.0043, 86.8557");
  g = await settle();
  ok(
    "typed: looked up and put in",
    g.elev === 5307.5 && g.field === 5308 && /set to 5,?308 m from map data/.test(g.say),
    g,
  );
  ok("typed: nothing to go back to the first time", !g.button, g);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/elev-typed.png` });
  await set({ fine: 1545.8, coarse: 1544 });
  await type("40.218224, -112.246072");
  g = await settle();
  ok(
    "another place: replaced, the one before on offer",
    g.elev === 1545.8 && /^Go back to 5,?308 m$/.test(g.button),
    g,
  );
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/elev-back.png` });
  await p.click("#siteelevmsg button");
  g = await now();
  ok("gone back", g.elev === 5307.5 && g.field === 5308 && !g.say, g);
  await type("40.218224, -112.246072");
  g = await settle();
  ok("the same coordinates again: left alone", g.elev === 5307.5 && !g.say, g);

  /* a site added at the coordinates in use, whose elevation is another place's */
  await add("Field A");
  g = await settle();
  ok(
    "added at the coordinates in use: a wrong elevation is replaced and kept with it",
    g.cur === "Field A" && g.elev === 1545.8 && g.saved === 1545.8 && !!g.button && !g.save,
    g,
  );
  await p.evaluate(() => {
    const el = document.getElementById("f-elev");
    el.value = 1530;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  g = await now();
  ok("entered by hand: the line goes", g.elev === 1530 && !g.say, g);
  await add("Field B");
  g = await settle();
  ok("the club's own figure, close to the map's, is kept", g.elev === 1530 && g.saved === 1530 && !g.say, g);
  await set({ fine: 34, coarse: 36 });
  await add("Paris", "48.8584, 2.2945");
  g = await settle();
  ok(
    "added elsewhere: its own",
    g.elev === 34 && g.saved === 34 && /field elevation 34 m from map data/.test(g.site) && !g.save,
    g,
  );

  /* the two sources */
  for (const [what, s, want] of [
    ["a broken tile: the other source", { fine: -29365, coarse: 1509 }, 1509],
    ["a wrong height no land forbids: the other source", { fine: 4000, coarse: 1509 }, 1509],
    ["steep ground: the finer one", { fine: 1300, rough: 250, coarse: 1480 }, null],
    ["the check not answering: the finer one", { fine: 812, coarse: null }, 812],
    ["the finer one not answering: the check", { coarse: 640 }, 640],
    ["open sea", { sea: true, coarse: 0 }, 0],
    ["below the sea's level", { fine: -432, coarse: -427 }, -432],
  ]) {
    await set(s);
    await type(`${10 + checks}.5, 20.5`);
    g = await settle();
    ok(what, want == null ? g.elev >= 1300 && g.elev < 1480 : g.elev === want, g);
  }

  /* no connection */
  await set({ fine: 1000, coarse: 1000 });
  await type("50.5, 20.5");
  await settle();
  await set({});
  await type("51.5, 20.5");
  g = await settle();
  ok(
    "no connection: says so, with a button",
    g.elev === 1000 && /^Couldn’t look up/.test(g.say) && g.button === "Try again",
    g,
  );
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/elev-failed.png` });
  g = await p.evaluate(() => siteElevStale());
  ok("and the results warn of it", /couldn’t be looked up for these coordinates/.test(g), g);
  await add("Field C");
  g = await settle();
  ok("added meanwhile: not saved with the other place's", g.cur === "Field C" && g.saved == null, g);
  await set({ fine: 222, coarse: 220 });
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  g = await settle();
  ok("connection back: looked up and kept", g.elev === 222 && g.saved === 222, g);
  ok("and the warning is gone", (await p.evaluate(() => siteElevStale())) === "", null);

  /* overtaken */
  await set({ fine: 700, coarse: 700, slow: 700 });
  await type("52.5, 20.5");
  await p.evaluate(() => {
    const el = document.getElementById("f-elev");
    el.value = 690;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await p.waitForTimeout(1500);
  g = await now();
  ok("entered while it was looked up: the entry stands", g.elev === 690 && !g.say, g);
  await type("53.5, 20.5");
  await p.evaluate(() => {
    const s = document.getElementById("sitesel");
    s.value = "Paris";
    s.dispatchEvent(new Event("change"));
  });
  await p.waitForTimeout(1500);
  g = await now();
  ok("a site chosen while it was looked up: the site's stands", g.elev === 34 && g.saved === 34, g);

  /* the built-in sites: a fresh start, and an app that has the earlier lists' */
  const start = async (seed) => {
    await p.evaluate((s) => {
      for (const k of ["rfs-sites", "rfs-site", "rfs-site-base", "rfs-site-presets", "rfs-elev-wait"])
        localStorage.removeItem(k);
      if (!s) return;
      for (const k in s) localStorage.setItem(k, JSON.stringify(s[k]));
      if (s.elev) localStorage.setItem("rfs-launch", JSON.stringify({ ...L, ...s.elev }));
    }, seed);
    await p.goto("file://" + html);
    await p.waitForFunction(() => typeof window.openExample === "function");
    return p.evaluate(() => ({
      sites: Object.fromEntries(JSON.parse(localStorage.getItem("rfs-sites")).map((x) => [x.name, x.v])),
      n: JSON.parse(localStorage.getItem("rfs-sites")).length,
      elev: L.elev,
      save: !document.getElementById("sitesave").hidden,
    }));
  };
  g = await start(null);
  ok("built-in: 20, each with an elevation", g.n === 20 && Object.values(g.sites).every((v) => v.elev > 0), g);
  ok(
    "built-in: the four asked for",
    g.sites["LC-39A, Cape Canaveral"].lon === -80.6038381 &&
      g.sites["Everest Base Camp"].lon === 86.8528847 &&
      g.sites["SLC-4E, Vandenberg SFB"].elev === 150 &&
      g.sites["Baikonur Cosmodrome, Kazakhstan"].lat === 45.9646061,
    g.sites,
  );
  const BR = { elev: 1219.2, lat: 40.870683, lon: -119.10695 };
  g = await start({
    "rfs-site-presets": 2,
    "rfs-site": "Black Rock Desert, NV (AeroPac)",
    "rfs-site-base": { name: "Black Rock Desert, NV (AeroPac)", v: BR },
    "rfs-sites": [
      { name: "Black Rock Desert, NV (AeroPac)", v: BR, preset: true },
      { name: "Bonneville Salt Flats, UT", v: { elev: 1290, lat: 40.791281, lon: -113.821553 }, preset: true },
      { name: "Swan Falls, ID (Tripoli Idaho)", v: { elev: null, lat: 43.2375, lon: -116.324167 }, preset: true },
      { name: "My Everest", v: { elev: 5300, lat: 28.0043, lon: 86.8557 } },
    ],
    elev: BR,
  });
  ok(
    "saved before: corrected, in force too",
    g.sites["Black Rock Desert, NV (AeroPac)"].elev === 1190.6 && g.elev === 1190.6 && !g.save,
    g,
  );
  ok("saved before: a missing one filled in", g.sites["Swan Falls, ID (Tripoli Idaho)"].elev === 944.6, g);
  ok("one the user changed is left alone", g.sites["Bonneville Salt Flats, UT"].elev === 1290, g);
  ok(
    "new ones added, but not beside a site already saved, nor ones deleted since",
    !!g.sites["LC-39A, Cape Canaveral"] &&
      !g.sites["Everest Base Camp"] &&
      !g.sites["Frank Hunt Field, UT"] &&
      g.n === 7,
    g,
  );
  ok("no page errors", !errs.length, errs);
  console.log(`site elevation: ${checks} checks, ${fails} failed`);
  await browser.close();
  process.exit(fails ? 1 : 0);
})();

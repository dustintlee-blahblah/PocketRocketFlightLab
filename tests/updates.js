// Check for updates (Settings): GitHub's newest release is compared with this build, and a newer one is offered the
// way this copy of the app installs it. GitHub is played by the test: the same build, a newer one, and no network,
// for the HTML file (the release page opens) and the Android app (its browser is handed the APK). The iPhone web app's
// update is checked in tests/pwa.js.
// usage: node tests/updates.js [page.html]     (default page: web/pocket-rocket-flight-lab.html)
"use strict";
const path = require("path");
const { chromium } = require("playwright");
const API = "https://api.github.com/repos/dustintlee-blahblah/PocketRocketFlightLab/releases/latest";
const release = (n) => ({
  tag_name: `v1.0-build${n}`,
  html_url: `https://github.com/dustintlee-blahblah/PocketRocketFlightLab/releases/tag/v1.0-build${n}`,
  assets: [
    {
      name: "PocketRocketFlightLab.apk",
      browser_download_url: `https://github.com/dustintlee-blahblah/PocketRocketFlightLab/releases/download/v1.0-build${n}/PocketRocketFlightLab.apk`,
    },
  ],
});
(async () => {
  const file = path.resolve(process.argv[2] || path.join(__dirname, "..", "web", "pocket-rocket-flight-lab.html"));
  const fails = [];
  const ok = (cond, what) => {
    console.log((cond ? "ok    " : "FAIL  ") + what);
    if (!cond) fails.push(what);
  };
  const b = await chromium.launch();
  const open = async (android) => {
    const p = await b.newPage({ viewport: { width: 412, height: 900 } });
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    let answer = null; // what GitHub says: a release, or null for no network
    await p.route(/^https?:/, (r) => {
      if (r.request().url() === API && answer)
        return r.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(answer),
          headers: { "access-control-allow-origin": "*" },
        });
      return r.abort();
    });
    await p.exposeFunction("__gh", () => (answer ? JSON.stringify(answer) : null));
    await p.addInitScript((android) => {
      localStorage.setItem("rfs-disclaimer-v2", JSON.stringify({ accepted: true, version: "2026-11-02" }));
      window.__opened = [];
      window.open = (u) => {
        window.__opened.push(u);
        return {};
      };
      if (android)
        window.PocketRocketApp = {
          saveFile() {},
          openExternal: (u) => (window.__opened.push("android:" + u), true),
          fetchText: (id, url) =>
            window
              .__gh()
              .then((t) => window.prFetchDone(id, !!t && url.includes("api.github.com"), btoa(t || "offline"))),
        };
    }, android);
    await p.goto("file://" + file);
    await p.waitForTimeout(1200);
    await p.evaluate(() => {
      const d = document.getElementById("legal");
      if (d) d.hidden = true;
      document.getElementById("setmenu").hidden = false;
    });
    const build = await p.evaluate(() => +window.__pr.APP_BUILD);
    const check = async (rel) => {
      answer = rel;
      await p.click("#s-upd");
      await p.waitForFunction(() => !document.getElementById("s-upd").disabled, null, { timeout: 15000 });
      return {
        text: await p.textContent("#s-updtext"),
        act: (await p.isVisible("#s-updgo")) ? await p.textContent("#s-updgo") : null,
      };
    };
    return { p, errs, build, check };
  };

  // ---- the HTML file ----
  const F = await open(false);
  ok(/Build \d+/.test(await F.p.textContent("#s-upd")), "file: the button shows this build");
  let r = await F.check(release(F.build));
  ok(/newest build/.test(r.text) && !r.act, "file: same build: says it is the newest");
  r = await F.check(release(F.build - 1));
  ok(/newest build/.test(r.text) && !r.act, "file: an older release: still the newest");
  r = await F.check(release(F.build + 1));
  ok(
    new RegExp(`Build ${F.build + 1} is available`).test(r.text) && r.act === "Open the release page",
    "file: a newer build is offered",
  );
  await F.p.click("#s-updgo");
  let opened = await F.p.evaluate(() => window.__opened);
  ok(opened.length === 1 && /releases\/tag\/v1\.0-build\d+$/.test(opened[0]), "file: its release page opens");
  r = await F.check(null);
  ok(
    /Couldn’t reach GitHub/.test(r.text) && (await F.p.$eval("#s-updtext", (e) => e.classList.contains("bad"))),
    "file: no network: says so",
  );
  ok(F.errs.length === 0, "file: no page errors" + (F.errs[0] ? " (" + F.errs[0] + ")" : ""));

  // ---- the Android app ----
  const A = await open(true);
  r = await A.check(release(A.build));
  ok(/newest build/.test(r.text), "Android: same build: says it is the newest (asked through the app)");
  r = await A.check(release(A.build + 3));
  ok(/Install/.test(r.text) && r.act === "Download the update", "Android: a newer build is offered for download");
  await A.p.click("#s-updgo");
  opened = await A.p.evaluate(() => window.__opened);
  ok(
    opened.length === 1 &&
      /^android:https:\/\/github\.com\/.*\/download\/v1\.0-build\d+\/PocketRocketFlightLab\.apk$/.test(opened[0]),
    "Android: the APK goes to the phone's browser",
  );
  r = await A.check(null);
  ok(/Couldn’t reach GitHub/.test(r.text), "Android: no network: says so");
  r = await A.check({ tag_name: "nightly" });
  ok(/Couldn’t reach GitHub/.test(r.text), "Android: a release with no build number isn't taken as an update");
  ok(A.errs.length === 0, "Android: no page errors" + (A.errs[0] ? " (" + A.errs[0] + ")" : ""));

  await b.close();
  if (fails.length) {
    console.error(`\n${fails.length} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

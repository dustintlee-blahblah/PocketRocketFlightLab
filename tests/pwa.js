// The installable web app (tools/build-pwa.js), as an iPhone would use it: served over HTTP from a sub-folder (as
// GitHub Pages does), it loads nothing from the internet, its service worker takes a copy of every file, and with the
// network off it opens again, flies a rocket and makes a PDF. The CAD kernel is kept after its first use. Then, as the
// app on an iPhone's Home Screen: a saved file goes to the share sheet (asking for a second tap when iOS wants one),
// and file fields let every file be picked. Check for updates fetches a newer build and restarts into it. An iPhone too old for the app gets a notice saying so.
// usage: node tests/pwa.js [folder]     (default: web/pwa)
"use strict";
const fs = require("fs");
const http = require("http");
const path = require("path");
const { chromium, devices } = require("playwright");
const DIR = path.resolve(process.argv[2] || path.join(__dirname, "..", "web", "pwa"));
const BASE = "/PocketRocketFlightLab/";
const TYPES = {
  html: "text/html; charset=utf-8",
  js: "text/javascript",
  webmanifest: "application/manifest+json",
  png: "image/png",
  ttf: "font/ttf",
  txt: "text/plain",
};
(async () => {
  const fails = [];
  const ok = (cond, what) => {
    console.log((cond ? "ok    " : "FAIL  ") + what);
    if (!cond) fails.push(what);
  };
  let up = true;
  let swNext = null; // a newer service worker to serve in place of the folder's
  const asked = [];
  const srv = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split("?")[0]);
    asked.push(u);
    if (!up || !u.startsWith(BASE)) return r.writeHead(up ? 404 : 503).end();
    const f = path.join(DIR, u.slice(BASE.length) || "index.html");
    if (!f.startsWith(DIR) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.writeHead(404).end();
    r.writeHead(200, { "content-type": TYPES[f.split(".").pop()] || "application/octet-stream" });
    if (swNext && f.endsWith("sw.js")) return r.end(swNext);
    fs.createReadStream(f).pipe(r);
  });
  await new Promise((res) => srv.listen(0, "127.0.0.1", res));
  const url = `http://127.0.0.1:${srv.address().port}${BASE}`;
  const b = await chromium.launch();
  const open = async (init) => {
    const ctx = await b.newContext({ ...devices["iPhone 14"] });
    const p = await ctx.newPage();
    const errs = [];
    const outside = [];
    p.on("pageerror", (e) => errs.push(e.message));
    p.on("request", (q) => !q.url().startsWith(url) && /^https?:/.test(q.url()) && outside.push(q.url()));
    await p.addInitScript(() => {
      window.PR_EXPOSE = true;
      window.PR_NO_ASK = true;
      localStorage.setItem("rfs-disclaimer-v2", JSON.stringify({ accepted: true, version: "2026-11-02" }));
    });
    if (init) await p.addInitScript(init);
    return { ctx, p, errs, outside };
  };

  // ---- the files ----
  const man = JSON.parse(fs.readFileSync(path.join(DIR, "manifest.webmanifest"), "utf8"));
  ok(
    man.display === "standalone" && man.start_url === "./" && man.scope === "./",
    "manifest: standalone, relative start",
  );
  ok(
    man.icons.every((i) => fs.existsSync(path.join(DIR, i.src))) && man.icons.some((i) => i.sizes === "512x512"),
    "manifest: its icons are in the folder",
  );
  const html = fs.readFileSync(path.join(DIR, "index.html"), "utf8");
  ok(/rel="apple-touch-icon" href="icons\/apple-touch-icon\.png"/.test(html), "page: iPhone Home Screen icon");
  ok(/name="viewport"[^>]*viewport-fit=cover/.test(html), "page: viewport");
  const sw = fs.readFileSync(path.join(DIR, "sw.js"), "utf8");
  const kept = JSON.parse(sw.match(/const FILES = (\[.*?\]);/)[1]);
  ok(
    kept.every((f) => f === "./" || fs.existsSync(path.join(DIR, f))),
    `worker: its ${kept.length} files are in the folder`,
  );
  ok(
    [...html.matchAll(/url\("(fonts\/[^"]+)"\)/g)].every((m) => kept.includes(m[1])) &&
      kept.includes("jspdf.umd.min.js"),
    "worker: keeps every font and the PDF library",
  );

  // ---- online, then offline ----
  const A = await open();
  await A.p.goto(url);
  await A.p.evaluate(() => navigator.serviceWorker.ready);
  await A.p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });
  ok(true, "worker: installed and in charge of the page");
  ok(
    A.outside.length === 0,
    "online: nothing asked of any other site" + (A.outside[0] ? " (" + A.outside[0] + ")" : ""),
  );
  ok(!asked.some((u) => u.endsWith("step-kernel.js")), "the CAD kernel isn't fetched until it is used");
  ok(
    await A.p.evaluate(() =>
      fetch("step-kernel.js").then((r) => r.ok && r.arrayBuffer().then((x) => x.byteLength > 5e6)),
    ),
    "the CAD kernel loads",
  );
  await A.p.waitForTimeout(1500);
  up = false;
  await A.ctx.setOffline(true);
  await A.p.reload();
  await A.p.waitForTimeout(1500);
  ok(
    await A.p.evaluate(() => typeof runNow === "function" && !!document.getElementById("runbtn")),
    "offline: the app opens",
  );
  ok(await A.p.evaluate(() => !!(window.jspdf && window.jspdf.jsPDF)), "offline: the PDF library is there");
  ok(
    await A.p.evaluate(() =>
      document.fonts.ready.then(
        () => document.fonts.check('600 16px "Barlow Condensed"') && document.fonts.check('500 16px "IBM Plex Mono"'),
      ),
    ),
    "offline: the fonts are there",
  );
  ok(
    await A.p.evaluate(() =>
      fetch("step-kernel.js").then(
        (r) => r.ok,
        () => false,
      ),
    ),
    "offline: the CAD kernel is kept after its first use",
  );
  await A.p.evaluate(() => {
    const d = document.getElementById("legal");
    if (d) d.hidden = true;
    return openExample(0);
  });
  await A.p.waitForTimeout(1200);
  await A.p.evaluate(() => runNow());
  await A.p.waitForFunction(() => !!(window.lastSim && lastSim.st), null, { timeout: 30000 });
  ok(await A.p.evaluate(() => lastSim.st.maxAlt > 10), "offline: a rocket flies");
  ok(A.errs.length === 0, "no page errors" + (A.errs[0] ? " (" + A.errs[0] + ")" : ""));
  await A.ctx.close();
  up = true;

  // ---- as the app on an iPhone's Home Screen ----
  const B = await open(() => {
    Object.defineProperty(navigator, "standalone", { get: () => true });
    window.__shared = [];
    window.__deny = 0;
    navigator.canShare = (d) => !!(d && d.files && d.files.length);
    navigator.share = (d) => {
      if (window.__deny > 0) {
        window.__deny--;
        return Promise.reject(new DOMException("needs a tap", "NotAllowedError"));
      }
      if (window.__cancel) return Promise.reject(new DOMException("closed", "AbortError"));
      window.__shared.push({ name: d.files[0].name, type: d.files[0].type, size: d.files[0].size });
      return Promise.resolve();
    };
  });
  await B.p.goto(url);
  await B.p.waitForTimeout(1500);
  await B.p.evaluate(() => {
    const d = document.getElementById("legal");
    if (d) d.hidden = true;
  });
  ok(!(await B.p.$("#pwahint")), "installed: no install hint");
  let r = await B.p.evaluate(() => downloadsNS.save({ filename: "test.ork", data: new Uint8Array([1, 2, 3]).buffer }));
  let shared = await B.p.evaluate(() => window.__shared);
  ok(
    r.status === "saved" && shared.length === 1 && shared[0].name === "test.ork" && shared[0].size === 3,
    "installed: a saved file goes to the share sheet",
  );
  ok(await B.p.evaluate(() => downloadsNS.browser === true), "installed: design files aren't wrapped in a zip");
  // iOS refuses the sheet when the tap was too long ago: a box asks for another
  const late = B.p.evaluate(() => {
    window.__deny = 1;
    return downloadsNS.save({ filename: "report.pdf", data: new Uint8Array(10).buffer });
  });
  await B.p.waitForSelector(".legal [data-go]", { timeout: 5000 });
  ok(
    /report\.pdf/.test(await B.p.textContent(".legal:has([data-go])")),
    "installed: a late file asks for one more tap",
  );
  await B.p.click(".legal [data-go]");
  r = await late;
  shared = await B.p.evaluate(() => window.__shared);
  ok(
    r.status === "saved" &&
      shared.length === 2 &&
      shared[1].type === "application/pdf" &&
      !(await B.p.$(".legal [data-go]")),
    "installed: that tap shares the file",
  );
  r = await B.p.evaluate(() => {
    window.__cancel = true;
    return downloadsNS.save({ filename: "x.csv", data: new Uint8Array(1).buffer });
  });
  ok(r.status === "cancelled", "installed: closing the share sheet is a cancel, not an error");
  // file fields
  await B.p.evaluate(() =>
    document.getElementById("orkfile").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })),
  );
  ok(
    await B.p.evaluate(() => !document.getElementById("orkfile").hasAttribute("accept")),
    "iPhone: the design file field lets any file be picked",
  );
  ok(B.errs.length === 0, "no page errors" + (B.errs[0] ? " (" + B.errs[0] + ")" : ""));
  await B.ctx.close();

  // ---- in Safari, not yet installed ----
  const C = await open();
  await C.p.goto(url);
  await C.p.evaluate(() => {
    const d = document.getElementById("legal");
    if (d) d.hidden = true;
  });
  await C.p.waitForSelector("#pwahint", { timeout: 15000 });
  ok(/Add to Home Screen/.test(await C.p.textContent("#pwahint")), "Safari: the install hint shows");
  ok(await C.p.evaluate(() => !!downloadsNS.types), "Safari: an ordinary download");
  await C.p.click("#pwahint button");
  await C.p.reload();
  await C.p.waitForTimeout(5000);
  ok(!(await C.p.$("#pwahint")), "Safari: the hint stays closed once closed");
  await C.ctx.close();

  // ---- Check for updates in the web app: a newer build is fetched and the app restarts into it ----
  const U = await open();
  let gh = null;
  await U.ctx.route("https://api.github.com/**", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(gh),
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await U.p.goto(url);
  await U.p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });
  await U.p.evaluate(() => {
    const d = document.getElementById("legal");
    if (d) d.hidden = true;
    document.getElementById("setmenu").hidden = false;
  });
  const build = await U.p.evaluate(() => +window.__pr.APP_BUILD);
  const ask = async () => {
    await U.p.click("#s-upd");
    await U.p.waitForFunction(() => !document.getElementById("s-upd").disabled, null, { timeout: 15000 });
    return U.p.textContent("#s-updgo");
  };
  gh = { tag_name: `v1.0-build${build + 1}`, html_url: "https://github.com/x", assets: [] };
  ok((await ask()) === "Update now", "web app: a newer build is offered as Update now");
  // the release is out but GitHub Pages hasn't the new build yet
  await U.p.click("#s-updgo");
  await U.p.waitForFunction(
    () => /still being put on the web/.test(document.getElementById("s-updtext").textContent),
    null,
    { timeout: 15000 },
  );
  ok(true, "web app: before the new build is on the web, says to try again shortly");
  swNext = sw.replace(/const CACHE = "prfl-app-[0-9a-f]+"/, 'const CACHE = "prfl-app-0000000000000000"');
  const nav = U.p.waitForNavigation({ timeout: 30000 });
  await U.p.click("#s-updgo");
  await nav;
  await U.p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });
  ok(
    await U.p.evaluate(() =>
      caches
        .keys()
        .then(
          (k) => k.includes("prfl-app-0000000000000000") && k.filter((x) => x.startsWith("prfl-app-")).length === 1,
        ),
    ),
    "web app: Update now installs the new build, restarts into it and clears the old copy",
  );
  ok(U.errs.length === 0, "web app update: no page errors" + (U.errs[0] ? " (" + U.errs[0] + ")" : ""));
  swNext = null;
  await U.ctx.close();

  // ---- an iPhone too old to run the app (before iOS 16.4) ----
  const O = await open(() => {
    delete window.DecompressionStream;
  });
  await O.p.goto(url);
  await O.p.waitForSelector("#pwaold", { timeout: 15000 });
  ok(/iOS 16\.4/.test(await O.p.textContent("#pwaold")), "old iPhone: a notice says what it needs");
  await O.ctx.close();

  await b.close();
  srv.close();
  if (fails.length) {
    console.error(`\n${fails.length} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

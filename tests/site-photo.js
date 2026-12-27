#!/usr/bin/env node
/*
 * The launch site's photo and terrain, with stand-ins for the map services (nothing is fetched from the internet):
 *   - a U.S. site uses the USGS photo and heights alone, byte for byte, and never asks the worldwide services;
 *   - outside the USGS's cover (it answers with a blur and zero heights) the satellite photo and worldwide heights are
 *     used, the tiles' stray heights are dropped, and the sea is level;
 *   - near a border the USGS photo keeps its ground and its blank part is filled; Canada keeps the USGS's heights;
 *   - a dropped connection at a U.S. site doesn't turn it into a worldwide one; a site saved as a blur on flat ground by
 *     an earlier build is fetched again; what was saved is used without a connection.
 *
 *   node build.js && node tests/site-photo.js [--html other-build.html]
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
  // pictures to answer with, drawn by a page of their own
  const art = await browser.newPage();
  const draw = (fn, arg) =>
    art
      .evaluate(
        async ([f, a]) => {
          const cv = document.createElement("canvas");
          const type = new Function("cv", "a", f)(cv, a) || "image/jpeg";
          const b = await new Promise((r) => cv.toBlob(r, type, 0.9));
          return [...new Uint8Array(await b.arrayBuffer())];
        },
        [fn, arg],
      )
      .then((a) => Buffer.from(a));
  const ground = (colour, blank) =>
    draw(
      `cv.width = cv.height = 2048; const c = cv.getContext("2d"); c.fillStyle = a.colour; c.fillRect(0, 0, 2048, 2048);
       for (let i = 0; i < 40000; i++) { c.fillStyle = i % 2 ? "rgba(0,0,0,.25)" : "rgba(255,255,255,.2)"; c.fillRect((i * 7919) % 2048, (i * 104729) % 2048, 14, 14); }
       if (a.blank) { c.fillStyle = "#fff"; c.fillRect(2048 * (1 - a.blank), 0, 2048, 2048); }`,
      { colour, blank },
    );
  const usgs = await ground("rgb(60,140,50)", 0), // green
    border = await ground("rgb(60,140,50)", 0.5),
    white = await ground("#fff", 1),
    blur = await draw(
      `cv.width = cv.height = 2048; const c = cv.getContext("2d"), g = c.createLinearGradient(0, 0, 2048, 0); g.addColorStop(0, "#aaa"); g.addColorStop(1, "#ccc"); c.fillStyle = g; c.fillRect(0, 0, 2048, 2048);`,
    ),
    sat = await draw(
      `cv.width = cv.height = 1280; const c = cv.getContext("2d"); c.fillStyle = "rgb(200,60,30)"; c.fillRect(0, 0, 1280, 1280);`,
    ); // red
  // a tile of heights: a slope by the pixel's place in the world, east to west, with a stray height and some sea floor
  const PX0 = 156543.03392804097;
  const tile = (z, x, y, base) =>
    draw(
      `cv.width = cv.height = 256; const c = cv.getContext("2d"), im = c.createImageData(256, 256);
       for (let i = 0; i < 256; i++) for (let j = 0; j < 256; j++) { const gx = (a.x * 256 + j + 0.5) * a.px;
         let h = a.base + (gx - a.x0) * 0.05; if (i % 64 === 9 && j % 64 === 9) h = -2800;
         const v = h + 32768, k = (i * 256 + j) * 4; im.data[k] = v >> 8; im.data[k + 1] = v & 255; im.data[k + 2] = (v % 1) * 256; im.data[k + 3] = 255; }
       c.putImageData(im, 0, 0); return "image/png";`,
      { x, px: PX0 / 2 ** z, x0: base.x0, base: base.h },
    );
  const mercX = (lon) => 20037508.342789244 + (6378137 * lon * Math.PI) / 180;

  let S = {},
    asked = [];
  const heights = (n, v) => {
    const f = new Float32Array(n * n);
    for (let i = 0; i < f.length; i++) f[i] = typeof v === "function" ? v(i % n, Math.floor(i / n), n) : v;
    return Buffer.concat([Buffer.from(f.buffer), Buffer.alloc(200, 255)]);
  };
  await p.route(/^https?:/, async (r) => {
    const u = r.request().url();
    const send = (body, contentType) => r.fulfill({ status: 200, headers: CORS, contentType, body });
    const kind = /tilemap/.test(u)
      ? "has"
      : /USGSImageryOnly/.test(u)
        ? "usgs-photo"
        : /3DEPElevation/.test(u)
          ? "usgs-land"
          : /maps\.eox\.at/.test(u)
            ? "sat"
            : /elevation-tiles-prod/.test(u)
              ? "tile"
              : "";
    if (kind) asked.push(kind);
    if (!kind || S.offline || (S.down || []).includes(kind)) return r.abort();
    if (kind === "has")
      return send(JSON.stringify(S.has ? { data: [1] } : { error: { code: 422, message: "Tiles not present" } }));
    if (kind === "usgs-photo") {
      const near = (([a, , b]) => b - a < 5000)(new URL(u).searchParams.get("bbox").split(",").map(Number));
      return send(near ? S.near : S.far, "image/jpeg");
    }
    if (kind === "usgs-land") return send(heights(+new URL(u).searchParams.get("size").split(",")[0], S.land));
    if (kind === "sat") return send(sat, "image/jpeg");
    const [, z, x, y] = u.match(/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/).map(Number);
    return send(await tile(z, x, y, S.world), "image/png");
  });
  await p.addInitScript(() => {
    window.PR_EXPOSE = true;
    window.PR_NO_ASK = true;
    localStorage.setItem("rfs-disclaimer-v2", JSON.stringify({ accepted: true, version: "2026-11-02" }));
    sessionStorage.setItem("rfs-splash", "1");
  });
  const open = async () => {
    await p.goto("file://" + html);
    await p.waitForFunction(() => typeof window.sitePhoto === "function" && typeof window.openExample === "function");
  };
  await open();
  /** Asks for a site and waits until everything has come or failed; what is there then. */
  const get = async (lat, lon) => {
    asked = [];
    return p.evaluate(
      async ([la, lo]) => {
        sitePhotoAgain();
        let P = sitePhoto(la, lo);
        for (let i = 0; i < 600 && P && P.busy; i++) await new Promise((r) => setTimeout(r, 50));
        P = sitePhoto(la, lo, () => {});
        if (!P) return null;
        const px = (img, fx, fy) => {
          if (!img) return null;
          const cv = document.createElement("canvas");
          cv.width = cv.height = 64;
          const c = cv.getContext("2d");
          c.drawImage(img, 0, 0, 64, 64);
          return [...c.getImageData(fx * 64, fy * 64, 1, 1).data].slice(0, 3);
        };
        const db = await new Promise((r) => {
          const q = indexedDB.open("prfl-site-photo", 1);
          q.onsuccess = () => r(q.result);
        });
        const rec = await new Promise((r) => {
          const q = db.transaction("photo").objectStore("photo").get(photoKey(la, lo));
          q.onsuccess = () => r(q.result);
        });
        const T = P.terrain;
        return {
          failed: P.failed,
          flat: P.flat && !P.terrain,
          src: P.src,
          west: px(P.far, 0.2, 0.5),
          east: px(P.far, 0.8, 0.5),
          near: px(P.near, 0.5, 0.5),
          land:
            T &&
            T.map((q) => ({
              n: q.n,
              half: q.half,
              min: Math.min(...q.h),
              max: Math.max(...q.h),
              w: q.h[q.n * 5],
              e: q.h[q.n * 5 + q.n - 1],
            })),
          saved: rec && { photo: rec.photo, land: rec.land, near: rec.near.length, far: rec.far.length },
        };
      },
      [lat, lon],
    );
  };
  const green = (c) => !!c && c[1] > c[0] + 30,
    red = (c) => !!c && c[0] > c[1] + 80,
    slope = (x, y, n) => 1300 + (x - n / 2) * 2;

  // the United States
  S = { has: true, near: usgs, far: usgs, land: slope };
  let g = await get(40.8894, -111.88);
  ok(
    "U.S.: USGS photo and heights",
    green(g.west) && green(g.near) && g.src.photo === "usgs" && g.src.land === "usgs",
    g,
  );
  ok("U.S.: worldwide services not asked", !asked.includes("sat") && !asked.includes("tile"), asked);
  ok("U.S.: the photo is kept as it came", g.saved.near === usgs.length && g.saved.far === usgs.length, g.saved);
  // saved: no connection needed
  await open();
  S = { offline: true };
  g = await get(40.8894, -111.88);
  ok("U.S.: saved site needs no connection", green(g.near) && g.land && !g.failed && !asked.length, [g, asked]);
  // the connection drops: not a worldwide site, and tried again later
  g = await get(33.1, -110.2);
  ok("U.S.: no connection is a failure", g.failed && !g.saved, g);
  S = { has: true, near: usgs, far: usgs, land: slope, down: ["usgs-photo"] };
  g = await get(33.1, -110.2);
  ok("U.S.: photo service down doesn't fall back", g.failed && !asked.includes("sat"), [g, asked]);
  S.down = ["usgs-land"];
  g = await get(33.1, -110.2);
  ok("U.S.: terrain service down doesn't fall back", green(g.near) && g.flat && !asked.includes("tile"), [g, asked]);
  S.down = ["has"];
  g = await get(33.1, -110.2);
  ok("U.S.: then the terrain comes", green(g.near) && g.land && g.src.land === "usgs", g);
  g = await get(34.2, -110.2);
  ok("U.S.: works when the cover can't be asked", green(g.near) && g.src.photo === "usgs" && !asked.includes("sat"), g);

  // Everest Base Camp
  const E = [28.0043, 86.8557],
    world = { x0: mercX(E[1]), h: 5300 };
  S = { has: false, near: blur, far: blur, land: 0, world };
  g = await get(...E);
  ok("Everest: satellite photo", red(g.west) && red(g.near) && g.src.photo === "world", g);
  ok("Everest: worldwide heights", g.land && g.src.land === "world" && g.flat === false, g);
  if (g.land)
    for (const q of g.land) {
      const reach = (q.half * (1 - 1 / q.n) * 0.05) / Math.cos((E[0] * Math.PI) / 180);
      ok(
        `Everest: ${q.half} m square slopes as the land does`,
        Math.abs(q.e - reach) < 3 && Math.abs(q.w + reach) < 3,
        [q, reach],
      );
      ok(`Everest: ${q.half} m square has no stray heights`, q.min > -reach - 5 && q.max < reach + 5, q);
    }
  ok("Everest: no USGS photo fetched", !asked.includes("usgs-photo"), asked);
  // a site at the shore: the sea is level
  const O = [-33.87, 151.2];
  S.world = { x0: mercX(O[1]), h: 20 };
  g = await get(...O);
  ok("shore: the sea is level, not its floor", g.land && g.land.every((q) => q.min > -21 && q.max > 20), g.land);
  // no connection to the worldwide heights
  S.down = ["tile"];
  g = await get(-20, 130);
  ok("abroad: no heights leaves flat ground, tried again", red(g.near) && g.flat, g);
  S.down = [];
  S.world = { x0: mercX(130), h: 300 };
  g = await get(-20, 130);
  ok("abroad: and then they come", red(g.near) && g.land && !g.flat, g);

  S.down = ["usgs-land"];
  S.world = { x0: mercX(18.95), h: 300 };
  g = await get(69.65, 18.95);
  ok("abroad: the USGS not answering doesn't matter", red(g.near) && g.land && g.src.land === "world", g);
  S.down = [];

  // saved by build 355: the USGS's blur, on zeros
  const old = [28.5, 84],
    seed = (at, near, zero, land) =>
      p.evaluate(
        async ([la, lo, b, z, land]) => {
          const db = await new Promise((r) => {
            const q = indexedDB.open("prfl-site-photo", 1);
            q.onsuccess = () => r(q.result);
          });
          const u = new Uint8Array(b),
            rec = { near: u, far: u };
          if (land) rec.terrain = [129, 193, 161].map((n) => new Uint8Array(new Float32Array(n * n).fill(120).buffer));
          if (z) rec.terrain = [129, 193, 161].map((n) => new Uint8Array(n * n * 4 + 2100).fill(255, n * n * 4));
          await new Promise((r) => {
            const t = db.transaction("photo", "readwrite");
            t.objectStore("photo").put(rec, photoKey(la, lo));
            t.oncomplete = r;
          });
        },
        [...at, [...near], zero, land],
      );
  S.world = { x0: mercX(84), h: 4000 };
  await seed(old, blur, true);
  g = await get(...old);
  ok("saved wrongly by an earlier build: fetched again", red(g.near) && g.land && g.land[2].max > 1000, g);
  await seed([28.7, 84], blur, false);
  g = await get(28.7, 84);
  ok("saved without terrain by an earlier build: fetched again", red(g.near) && g.land && g.src.photo === "world", g);

  // a U.S. military base: the USGS has the land, but its photo is blank; saved so by build 355
  const V = [34.742, -120.5724];
  S = { offline: true };
  await seed(V, white, false, true);
  g = await get(...V);
  ok("blank U.S. photo saved, no connection: the land still shows", g.land && !g.failed && !g.saved.photo, g);
  await open();
  S = { has: true, near: white, far: white, land: slope, world };
  g = await get(...V);
  ok(
    "blank U.S. photo saved: the satellite's is fetched",
    red(g.near) && g.src.photo === "world" && g.src.land === "usgs",
    g,
  );
  // a good U.S. site saved by build 355 is left as it is
  await seed([40.1, -111], usgs, false, true);
  g = await get(40.1, -111);
  ok("good U.S. site saved: nothing fetched", green(g.near) && !asked.length && g.saved.photo === "usgs", [g, asked]);

  // beside the border, and in Canada
  S = { has: true, near: white, far: border, land: slope, world };
  g = await get(42.28, -83.05);
  ok("border: USGS ground kept, the blank part filled", green(g.west) && red(g.east) && red(g.near), g);
  ok("border: both credited; USGS heights", g.src.photo === "both" && g.src.land === "usgs", g.src);
  S.down = ["sat"];
  S.near = usgs;
  g = await get(42.4, -83.1);
  ok("border: without the satellite service the USGS photo stands", green(g.west) && green(g.near) && !g.failed, g);
  S = { has: true, near: white, far: white, land: slope, world };
  g = await get(51.05, -114.07);
  ok("Canada: satellite photo on USGS heights", red(g.near) && g.src.photo === "world" && g.src.land === "usgs", g);
  ok("the poles: no photo asked for", (await get(-90, 0)) === null && !asked.length, asked);

  // what the 3D view says
  const credit = async (lat, lon) => {
    await p.evaluate(
      async ([la, lo]) => {
        openExample(1);
        await new Promise((r) => setTimeout(r, 400));
        L.lat = la;
        L.lon = lo;
        runNow();
        animOpen();
        anim3dSet(true);
      },
      [lat, lon],
    );
    // drawn again as the terrain arrives
    await p
      .waitForFunction(() => /[Tt]errain/.test(document.getElementById("anim3dcredit").textContent), null, {
        timeout: 15000,
      })
      .catch(() => {});
    const t = await p.evaluate(() => {
      const c = document.getElementById("anim3dcredit"),
        h = document.getElementById("anim3dhint").getBoundingClientRect(),
        r = c.getBoundingClientRect(),
        s = document.getElementById("anim3dstate"),
        o = {
          text: c.hidden ? "" : c.textContent,
          links: c.querySelectorAll("a").length,
          state: s.hidden ? "" : s.textContent,
          apart: h.width === 0 || h.bottom <= r.top + 1,
        };
      animClose();
      return o;
    });
    return t;
  };
  let c = await credit(40.8894, -111.88);
  ok("3D: U.S. credit", c.text === "Imagery and terrain: U.S. Geological Survey", c);
  c = await credit(...E);
  ok(
    "3D: worldwide credit",
    /EOxCloudless.*Copernicus.*Mapzen/.test(c.text) && !/Geological/.test(c.text) && c.links === 1,
    c,
  );
  c = await credit(42.28, -83.05);
  ok("3D: nothing said to be on its way once it is all there", c.state === "", c.state);
  ok("3D: the long credit has a line of its own", c.apart, c);
  ok("3D: both credited at a border", /Geological Survey; EOxCloudless/.test(c.text), c);
  ok("no page errors", !errs.length, errs);
  await browser.close();
  console.log(`site photo: ${checks} checks, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})();

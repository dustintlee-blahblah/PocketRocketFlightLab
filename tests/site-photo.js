#!/usr/bin/env node
/*
 * The launch site's photo and terrain, with stand-ins for the map services (nothing is fetched from the internet):
 *   - a U.S. site uses the USGS's photo and heights, byte for byte, and never asks the others for heights; a failure
 *     there is waited out, never covered with something coarser;
 *   - elsewhere: a country's own photos where there are some, the satellite's where not, and Mapterhorn's heights
 *     checked against Mapzen's (stray patches, broken tiles, one set not answering, land below the sea);
 *   - blank ground is filled from the next source, and everyone in the picture is credited; snow isn't blank;
 *   - what is saved shows at once, spoilt or second-best records are mended behind it, and changing sites midway leaves
 *     nothing wrong behind.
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
       if (a.blank) { c.fillStyle = "rgb(253,253,253)"; c.fillRect(2048 * (1 - a.blank), 0, 2048, 2048);
         c.fillStyle = "#fff"; c.fillRect(1500, 600, 300, 300); }`,
      { colour, blank },
    );
  const usgs = await ground("rgb(60,140,50)", 0), // green
    border = await ground("rgb(60,140,50)", 0.5),
    plain = (c, px = 2048) =>
      draw(
        `cv.width = cv.height = a.px; const c = cv.getContext("2d"); c.fillStyle = a.c; c.fillRect(0, 0, a.px, a.px);`,
        { c, px },
      ),
    white = await plain("rgb(253,253,253)"),
    white255 = await plain("#fff"),
    snow = await draw(
      `cv.width = cv.height = 2048; const c = cv.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, 2048, 2048); c.fillStyle = "rgb(60,140,50)"; c.fillRect(0, 0, 500, 2048);`,
    ),
    blur = await draw(
      `cv.width = cv.height = 2048; const c = cv.getContext("2d"), g = c.createLinearGradient(0, 0, 2048, 0); g.addColorStop(0, "#aaa"); g.addColorStop(1, "#ccc"); c.fillStyle = g; c.fillRect(0, 0, 2048, 2048);`,
    ),
    sat = await plain("rgb(200,60,30)", 1280), // red
    own = await plain("rgb(40,60,200)"), // blue: a country's own
    ownHalf = await draw(
      `cv.width = cv.height = 2048; const c = cv.getContext("2d"); c.fillStyle = "rgb(40,60,200)"; c.fillRect(0, 0, 2048, 2048); c.fillStyle = "#fff"; c.fillRect(1024, 0, 1024, 2048);`,
    ),
    ownTile = await plain("rgb(40,60,200)", 256),
    // England's lidar: light in the west, dark in the middle, then ground without a survey, clear and near-black
    lidar = await draw(
      `cv.width = cv.height = 1024; const c = cv.getContext("2d"); c.fillStyle = "rgb(230,230,230)"; c.fillRect(0, 0, 400, 1024);
       c.fillStyle = "rgb(30,30,30)"; c.fillRect(400, 0, 200, 1024); c.fillStyle = "rgb(5,5,5)"; c.fillRect(720, 0, 304, 1024); return "image/png";`,
    ),
    noLidar = await draw(
      `cv.width = cv.height = 1024; const c = cv.getContext("2d"); c.fillStyle = "rgb(5,5,5)"; c.fillRect(0, 0, 1024, 1024); return "image/png";`,
    );
  // a tile of heights by the pixel's place in the world: f(m east of the site, m south of it), as JavaScript
  const tile = (z, x, y, size, W) =>
    draw(
      `const S = a.size, px = 40075016.68557849 / S / 2 ** a.z, f = new Function("e", "s", "K", "return " + a.f);
       cv.width = cv.height = S; const c = cv.getContext("2d"), im = c.createImageData(S, S);
       for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
         const v = f((a.x * S + j + 0.5) * px - a.x0, (a.y * S + i + 0.5) * px - a.y0, a.K) + 32768, k = (i * S + j) * 4;
         im.data[k] = v >> 8; im.data[k + 1] = v & 255; im.data[k + 2] = (v % 1) * 256; im.data[k + 3] = 255; }
       c.putImageData(im, 0, 0); return "image/png";`,
      { z, x, y, size, ...W },
    );
  const place = (lat, lon) => ({
    x0: 20037508.342789244 + (6378137 * lon * Math.PI) / 180,
    y0: 20037508.342789244 - 6378137 * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
  });

  let S = {},
    asked = [];
  const heights = (n, v) => {
    const f = new Float32Array(n * n);
    for (let i = 0; i < f.length; i++) f[i] = typeof v === "function" ? v(i % n, Math.floor(i / n), n) : v;
    return Buffer.concat([Buffer.from(f.buffer), Buffer.alloc(200, 255)]);
  };
  const KINDS = [
    ["has", /tilemap/],
    ["usgs-photo", /USGSImageryOnly/],
    ["usgs-land", /3DEPElevation/],
    ["sat", /maps\.eox\.at/],
    ["mapterhorn", /tiles\.mapterhorn\.com/],
    ["mapzen", /elevation-tiles-prod/],
    ["nl", /service\.pdok\.nl/],
    ["at", /mapsneu\.wien/],
    ["es", /www\.ign\.es/],
    ["fr", /data\.geopf\.fr/],
    ["ch", /wms\.geo\.admin\.ch/],
    ["ea", /environment\.data\.gov\.uk/],
  ];
  await p.route(/^https?:/, async (r) => {
    const u = r.request().url(),
      send = (body, contentType = "image/jpeg") =>
        r.fulfill({ status: 200, headers: CORS, contentType, body }).catch(() => {}),
      kind = (KINDS.find(([, re]) => re.test(u)) || [""])[0];
    if (kind) asked.push(kind);
    if (!kind || S.offline || (S.down || []).includes(kind)) return r.abort();
    if ((S.hang || []).includes(kind)) return; // no answer, ever
    if (S.slow) await new Promise((res) => setTimeout(res, S.slow));
    if (kind === "has")
      return send(JSON.stringify(S.has ? { data: [1] } : { error: { code: 422, message: "Tiles not present" } }));
    if (kind === "usgs-photo") {
      const [a, , b] = new URL(u).searchParams.get("bbox").split(",").map(Number);
      return send(b - a < 5000 ? S.near : S.far);
    }
    if (kind === "usgs-land") return send(heights(+new URL(u).searchParams.get("size").split(",")[0], S.land));
    if (kind === "sat") return send(sat);
    if (kind === "mapterhorn" || kind === "mapzen") {
      const [, z, x, y] = u.match(/\/(\d+)\/(\d+)\/(\d+)\.(png|webp)/).map(Number),
        m = kind === "mapterhorn";
      if (m && S.noTile && S.noTile(z, x, y)) return r.fulfill({ status: 404, headers: CORS, body: "" });
      if (m && z > (S.zmax || 13)) return r.fulfill({ status: 404, headers: CORS, body: "" });
      return send(await tile(z, x, y, m ? 512 : 256, { ...S.at, K: S.K || 1, f: m ? S.mh : S.mz }), "image/png");
    }
    if (kind === "ea") return send(S.lidar || noLidar, "image/png");
    if (kind === "at") return S.at_ ? send(ownTile) : r.fulfill({ status: 404, headers: CORS, body: "" });
    return send((S.own || {})[kind] || white255);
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
  const get = async (lat, lon, ms = 60000) => {
    asked = [];
    return p.evaluate(
      async ([la, lo, ms]) => {
        sitePhotoAgain();
        let P = sitePhoto(la, lo);
        for (let i = 0; i < ms / 50 && P && P.busy; i++) await new Promise((r) => setTimeout(r, 50));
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
        db.close();
        const T = P.terrain;
        return {
          busy: P.busy,
          failed: P.failed,
          flat: P.flat && !P.terrain,
          src: P.src,
          state: sitePhotoState(la, lo),
          west: px(P.far, 0.2, 0.5),
          east: px(P.far, 0.8, 0.5),
          near: px(P.near, 0.5, 0.5),
          land:
            T &&
            T.map((q) => {
              const m = (q.n - 1) / 2,
                at = (i, j) => q.h[i * q.n + j];
              return {
                half: q.half,
                min: Math.min(...q.h),
                max: Math.max(...q.h),
                e: at(m, q.n - 1),
                w: at(m, 0),
                n: at(0, m),
                s: at(q.n - 1, m),
              };
            }),
          kept: P.kept,
          saved: rec && {
            v: rec.v,
            photo: rec.photo,
            land: rec.land,
            again: !!(rec.againPhoto || rec.againLand),
            tries: rec.tries,
            near: rec.near ? rec.near.length : 0,
            far: rec.far ? rec.far.length : 0,
          },
        };
      },
      [lat, lon, ms],
    );
  };
  const seed = (at, near, far, land, more = {}) =>
    p.evaluate(
      async ([la, lo, a, b, land, more]) => {
        const db = await new Promise((r) => {
          const q = indexedDB.open("prfl-site-photo", 1);
          q.onupgradeneeded = () => q.result.createObjectStore("photo");
          q.onsuccess = () => r(q.result);
        });
        const rec = { near: new Uint8Array(a), far: new Uint8Array(b), ...more };
        // as a build before 356 kept them, with the file's own trailing bytes
        if (land != null)
          rec.terrain = [129, 193, 161].map((n) => {
            const u = new Uint8Array(n * n * 4 + 2100).fill(255);
            u.set(new Uint8Array(new Float32Array(n * n).fill(land).buffer));
            return u;
          });
        await new Promise((r) => {
          const t = db.transaction("photo", "readwrite");
          t.objectStore("photo").put(rec, photoKey(la, lo));
          t.oncomplete = r;
        });
        db.close();
      },
      [...at, [...near], [...far], land, more],
    );
  const green = (c) => !!c && c[1] > c[0] + 30 && c[1] > c[2] + 30,
    red = (c) => !!c && c[0] > c[1] + 80,
    blue = (c) => !!c && c[2] > c[0] + 80,
    is = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...b].sort()),
    slope = (x, y, n) => 1300 + (x - n / 2) * 2,
    others = () => asked.filter((k) => !["has", "usgs-photo", "usgs-land"].includes(k)),
    US = { has: true, near: usgs, far: usgs, land: slope },
    // land rising 5 m in 100 to the east and 2 to the south
    HILL = "a + (e * 0.05 + s * 0.02) * K",
    world = (at, base, more = {}) => ({
      has: false,
      near: blur,
      far: blur,
      land: 0,
      at: place(...at),
      mh: HILL.replace("a", base),
      mz: HILL.replace("a", base),
      K: Math.cos((at[0] * Math.PI) / 180), // metres on the ground in one of the map's
      ...more,
    });
  /** Whether each square lies as HILL does, within tol m. */
  const lies = (g, tol = 4) =>
    !!g.land &&
    g.land.every((q) => {
      const R = q.half * (1 - 1 / (q.half === 800 ? 129 : q.half === 6000 ? 193 : 161)),
        near = (v, w) => Math.abs(v - w) < tol;
      return (
        near(q.e, R * 0.05) &&
        near(q.w, -R * 0.05) &&
        near(q.s, R * 0.02) &&
        near(q.n, -R * 0.02) &&
        q.max < R * 0.07 + tol &&
        q.min > -R * 0.07 - tol
      );
    });
  let g;

  /* the United States */
  S = US;
  g = await get(40.8894, -111.88);
  ok(
    "U.S.: USGS photo and heights",
    green(g.west) && green(g.near) && is(g.src.photo, ["usgs"]) && is(g.src.land, ["usgs"]),
    g,
  );
  ok("U.S.: nobody else asked", !others().length, asked);
  ok(
    "U.S.: the photo is kept as it came",
    g.saved.near === usgs.length && g.saved.far === usgs.length && !g.saved.again,
    g.saved,
  );
  await open();
  S = { offline: true };
  g = await get(40.8894, -111.88);
  ok("U.S.: saved site needs no connection", green(g.near) && g.land && !g.failed && !asked.length, [g, asked]);
  g = await get(33.1, -110.2);
  ok("U.S.: no connection is a failure, nothing kept", g.failed && !g.saved && g.state === "failed", g);
  S = { ...US, down: ["usgs-photo"] };
  g = await get(33.1, -110.2);
  ok("U.S.: photo service down isn't covered up", g.failed && !others().length, [g, asked]);
  S = { ...US, down: ["usgs-land"] };
  g = await get(33.2, -110.2);
  ok("U.S.: terrain service down isn't covered up", green(g.near) && g.flat && !others().length, [g, asked]);
  S = { ...US, down: ["has"] };
  g = await get(33.2, -110.2);
  ok("U.S.: then the terrain comes", green(g.near) && g.land && is(g.src.land, ["usgs"]), g);
  g = await get(34.2, -110.2);
  ok("U.S.: works when its cover can't be asked", green(g.near) && is(g.src.photo, ["usgs"]) && !others().length, g);
  S = { ...US, near: snow, far: snow };
  g = await get(63.07, -151);
  ok(
    "U.S.: bright snow isn't blank ground",
    is(g.src.photo, ["usgs"]) && !others().length && g.saved.near === snow.length,
    [g, asked],
  );

  /* a U.S. base whose photo is blank */
  const V = [34.742, -120.5724];
  S = { ...US, near: white, far: white, down: ["usgs-land"] };
  g = await get(...V);
  ok("base: satellite photo; the USGS's heights waited for", red(g.near) && g.flat && !asked.includes("mapterhorn"), [
    g,
    asked,
  ]);
  S.down = [];
  await open();
  g = await get(...V);
  ok("base: then the USGS's heights", red(g.near) && g.land && is(g.src.land, ["usgs"]) && is(g.src.photo, ["eox"]), g);
  S.down = ["sat"];
  g = await get(34.9, -117.9);
  ok(
    "base: without the satellite service there is still the terrain",
    g.land && !g.failed && g.saved.again === true,
    g,
  );
  await open();
  S.down = [];
  g = await get(34.9, -117.9);
  ok("base: and the photo comes another time", red(g.near) && g.land && !g.saved.again, g);

  /* saved by build 355 */
  await open();
  S = { ...US, near: white, far: white, hang: ["has", "usgs-photo", "usgs-land", "sat"] };
  await seed(V, white, white, 120);
  g = await get(...V, 4000);
  ok(
    "spoilt record on a dead connection: its land shows at once",
    g.busy && g.land && !g.near && g.state === "loading",
    g,
  );
  await open();
  S = { offline: true };
  g = await get(...V);
  ok(
    "blank record, no connection: its land, and nothing passed off as a photo",
    g.land && !g.near && g.failed && !g.saved.v,
    g,
  );
  await open();
  S = { ...US, near: white, far: white };
  g = await get(...V);
  ok(
    "spoilt record: mended",
    red(g.near) && is(g.src.photo, ["eox"]) && is(g.src.land, ["usgs"]) && g.saved.v === 2,
    g,
  );
  await seed([40.1, -111], usgs, usgs, 1400);
  g = await get(40.1, -111);
  ok("good record: nothing fetched", green(g.near) && !asked.length && is(g.saved.photo, ["usgs"]), [g, asked]);
  const N = [28.5, 84];
  S = world(N, 4000);
  await seed(N, blur, blur, 0);
  g = await get(...N);
  ok("blur on flat ground: fetched again", red(g.near) && lies(g), g);
  await seed([28.7, 84], blur, blur, null);
  S = world([28.7, 84], 4000);
  g = await get(28.7, 84);
  ok("blur without terrain: fetched again", red(g.near) && lies(g) && is(g.src.photo, ["eox"]), g);

  const CA = [45.42, -75.7];
  S = world(CA, 4000);
  await seed(CA, white255, white255, 70);
  g = await get(...CA);
  ok("Canada, white on real heights: fetched again", red(g.near) && is(g.src.photo, ["eox"]) && lies(g), g);
  await open();
  S = US;
  await seed([63.2, -151], snow, snow, 1400);
  g = await get(63.2, -151);
  ok("snow on real heights: left alone", !asked.length && g.saved.near === snow.length, [g, asked]);
  await seed([40.3, -111], Buffer.from("not a picture"), usgs, 1400);
  g = await get(40.3, -111);
  ok("a record that can't be read: fetched again", green(g.near) && g.land && !g.failed, g);

  /* what is there is never replaced by something no better */
  S = world([47.5, 1.5], 4000, { mh: "4000 + e * 0.01", mz: "4000 + e * 0.01", own: { fr: own }, down: ["mapzen"] });
  g = await get(47.5, 1.5);
  ok("photo best, heights unchecked", blue(g.near) && g.saved.again && is(g.src.land, ["mapterhorn"]), g);
  await open();
  S.down = ["fr"];
  g = await get(47.5, 1.5);
  ok("heights mended, the sharp photo not touched", blue(g.near) && !g.saved.again && !asked.includes("fr"), [
    g,
    asked,
  ]);
  S = world([47.7, 1.5], 4000, { mh: "4000 + e * 0.01", mz: "4000 + e * 0.01", down: ["fr", "mapzen"] });
  await get(47.7, 1.5);
  await open();
  S = world([47.7, 1.5], 4000, {
    mh: "4000 + e * 0.01",
    mz: "4000 + e * 0.01",
    near: blur,
    down: ["has", "mapzen", "mapterhorn", "usgs-land"],
  });
  g = await get(47.7, 1.5);
  ok(
    "everything worse on the next visit: kept as it was",
    red(g.near) && g.land && is(g.src.photo, ["eox"]) && g.saved.again,
    g,
  );
  for (let i = 0; i < 6; i++) {
    await open();
    S = world([47.7, 1.5], 4000, { mh: "4000 + e * 0.01", mz: "4000 + e * 0.01", down: ["fr"] });
    g = await get(47.7, 1.5);
  }
  await open();
  g = await get(47.7, 1.5);
  ok("asked again only so often, still marked", !asked.length && g.saved.again, [g, asked]);

  /* no room on the device */
  S = US;
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
      const q = put.apply(this, a);
      this.transaction.abort();
      return q;
    };
  });
  g = await get(40.5, -111);
  ok("no room: shown, and known not to be kept", green(g.near) && g.land && g.kept === false && !g.saved, g);
  await open();

  /* abroad */
  const E = [28.0043, 86.8557];
  S = world(E, 5300, { zmax: 12 });
  g = await get(...E);
  ok(
    "Everest: satellite photo, Mapterhorn's heights",
    red(g.west) && red(g.near) && is(g.src.photo, ["eox"]) && is(g.src.land, ["mapterhorn"]),
    g,
  );
  ok("Everest: the land lies the right way", lies(g), g.land);
  ok(
    "Everest: the USGS not asked for pictures or heights",
    !asked.includes("usgs-photo") && !asked.includes("usgs-land"),
    asked,
  );
  for (const [n, at] of [
    ["Australia", [-33, 149]],
    ["Fiji, across the date line", [-16.8, 179.99]],
    ["the far north", [78.2, 15.6]],
  ]) {
    S = world(at, 4000);
    g = await get(...at);
    // the hill is as wide as the map, so the land beyond the date line is left out of the check
    if (at[1] > 179) ok(`${n}: heights both sides`, g.land && Math.abs(g.land[0].w + 0.05 * 800) < 5, g.land);
    else ok(`${n}: the land lies the right way`, lies(g, 6), g.land);
  }
  // stray patches in either set, at the pad itself too
  const A1 = [-20, 130],
    patch = (r, v, f = HILL.replace("a", "4000")) => `(Math.abs(e) < ${r} && Math.abs(s) < ${r}) ? ${v} : ${f}`;
  let k = 0;
  const abroad = async (more) => {
    const at = [A1[0], A1[1] + 0.5 * ++k];
    S = world(at, 4000, more);
    return get(...at);
  };
  for (const r of [30, 120, 900]) {
    g = await abroad({ mh: patch(r, -2800) });
    ok(`stray patch ${2 * r} m wide at the pad, Mapterhorn`, lies(g, 8), g.land);
    g = await abroad({ mz: patch(r, 7000) });
    ok(`stray patch ${2 * r} m wide at the pad, Mapzen`, lies(g, 8), g.land);
  }
  g = await abroad({ mh: patch(120, -2800), down: ["mapzen"] });
  ok(
    "no land's heights with nothing to check them against: flat ground, asked again",
    red(g.near) && g.flat && !g.saved.land,
    g,
  );
  g = await abroad({ mh: "((Math.floor(e / 40) * 7919 + Math.floor(s / 40) * 104729) % 997) * 64 - 32000" });
  ok("a broken Mapterhorn tile: Mapzen's heights", lies(g, 12) && g.src.land.includes("mapzen"), g);
  g = await abroad({ mh: HILL.replace("a", "4000") + " + 1200 * Math.exp(-((e - 3000) ** 2 + s * s) / 1e6)" });
  ok("a false hill in Mapterhorn alone", g.land[1].max < 700 && is(g.src.land, ["mapterhorn", "mapzen"]), g);
  g = await abroad({ down: ["mapterhorn"] });
  ok(
    "Mapterhorn down: Mapzen's, and asked again another time",
    lies(g) && is(g.src.land, ["mapzen"]) && g.saved.again,
    g,
  );
  await open();
  S.down = [];
  g = await get(A1[0], A1[1] + 0.5 * k);
  ok("Mapterhorn back: its heights", lies(g) && is(g.src.land, ["mapterhorn"]) && !g.saved.again, g);
  g = await abroad({ down: ["mapterhorn", "mapzen"] });
  ok("no heights at all: flat ground, tried again", red(g.near) && g.flat, g);
  S.down = [];
  g = await get(A1[0], A1[1] + 0.5 * k);
  ok("and then they come", red(g.near) && lies(g), g);
  // open sea has no tiles
  g = await abroad({ noTile: (z, x) => z > 12 || x % 2 });
  ok(
    "Mapterhorn without some tiles: still used, checked",
    g.src.land.includes("mapterhorn") && !g.saved.again && Math.abs(g.land[0].max) < 200,
    g,
  );
  // the sea and the land below it
  const shore = "e > 500 ? -3000 : 20";
  g = await abroad({ mh: "e > 500 ? 0 : 20", mz: shore });
  ok(
    "shore: the sea is level",
    g.land.every((q) => q.min > -21 && q.max < 1),
    g.land,
  );
  g = await abroad({ mz: shore, down: ["mapterhorn"] });
  ok(
    "shore, Mapzen alone: the sea is level",
    g.land.every((q) => q.min > -21 && q.max < 1),
    g.land,
  );
  const D = [31.5, 35.3];
  S = { ...world(D, 0), mh: "e > 9000 ? -430 : 500", mz: "e > 9000 ? -430 : 500" };
  g = await get(...D);
  ok("Dead Sea: its shore is below the sea's level", Math.abs(g.land[2].min + 930) < 3, g.land);
  S = { ...S, down: ["mapterhorn"], at: place(31.6, 35.3) };
  g = await get(31.6, 35.3);
  ok("Dead Sea, Mapzen alone", Math.abs(g.land[2].min + 930) < 3, g.land);

  /* countries with their own photos */
  for (const [id, at] of [
    ["nl", [52.09, 5.12]],
    ["es", [40.4, -3.7]],
    ["fr", [47.3, 1.5]],
    ["ch", [46.95, 7.45]],
  ]) {
    S = world(at, 100, { own: { [id]: own } });
    g = await get(...at);
    ok(`${id}: its own photos`, blue(g.near) && blue(g.west) && is(g.src.photo, [id]) && !asked.includes("sat"), [
      g,
      [...new Set(asked)],
    ]);
  }
  S = world([48.2, 16.37], 200, { at_: true });
  g = await get(48.2, 16.37);
  ok("at: its own photos, from tiles", blue(g.near) && blue(g.west) && blue(g.east) && is(g.src.photo, ["at"]), g);
  S = world([47.6, 9.7], 400);
  g = await get(47.6, 9.7);
  ok("Germany, inside its neighbours' boxes: satellite", red(g.near) && is(g.src.photo, ["eox"]), g);
  S = world([46.19, 6.24], 400, { own: { fr: ownHalf } });
  g = await get(46.19, 6.24);
  ok("a border abroad: filled from the next", blue(g.west) && red(g.east) && is(g.src.photo, ["fr", "eox"]), g);
  S = world([47.31, 1.5], 100, { down: ["fr"] });
  g = await get(47.31, 1.5);
  ok("its own service down: satellite for now", red(g.near) && g.saved.again === true, g);
  await open();
  S = { ...S, down: [], own: { fr: own } };
  g = await get(47.31, 1.5);
  ok("its own service back: its own photos", blue(g.near) && !g.saved.again, g);

  /* England: the satellite's photo shaded with the lidar survey */
  S = world([52.254, -0.07], 4000, { lidar });
  g = await get(52.254, -0.07);
  ok("England: lidar over the satellite photo", is(g.src.photo, ["eox", "ea"]) && !g.saved.again, g);
  ok("England: sunlit lighter, shadow darker", g.west[1] > 70 && g.near[0] < 130 && g.near[0] > 40, [g.west, g.near]);
  ok(
    "England: ground without a survey as it was",
    Math.abs(g.east[0] - 200) < 4 && Math.abs(g.east[1] - 60) < 4,
    g.east,
  );
  S = world([52.4, -3.8], 4000);
  g = await get(52.4, -3.8);
  ok(
    "Wales: the satellite photo as it came",
    is(g.src.photo, ["eox"]) && g.saved.near === sat.length && !g.saved.again,
    g,
  );
  S = world([51.2, -1.95], 4000, { lidar, down: ["ea"] });
  g = await get(51.2, -1.95);
  ok(
    "England, survey down: satellite photo for now",
    is(g.src.photo, ["eox"]) && red(g.near) && g.saved.again === true,
    g,
  );
  await open();
  S.down = [];
  g = await get(51.2, -1.95);
  ok("England, survey back: sharpened", is(g.src.photo, ["eox", "ea"]) && !g.saved.again, g);
  S = world([51.3, -1.95], 4000, { lidar, hang: ["ea"] });
  g = await get(51.3, -1.95, 80000);
  ok(
    "England, survey not answering: not waited for long",
    !g.busy && is(g.src.photo, ["eox"]) && g.land && g.saved.again,
    g,
  );
  S = world([50.4, 1.7], 100, { own: { fr: own }, lidar });
  g = await get(50.4, 1.7);
  ok("French coast in England's box: France's photos alone", is(g.src.photo, ["fr"]) && !asked.includes("ea"), [
    g,
    asked,
  ]);

  S = world([47.9, 1.5], 100, { hang: ["fr"] });
  g = await get(47.9, 1.5, 90000);
  ok(
    "a country's service that never answers: satellite after a minute",
    !g.busy && red(g.near) && g.land && g.saved.again,
    g,
  );

  /* beside the U.S. border */
  S = { ...US, near: white, far: border };
  g = await get(42.28, -83.05);
  ok("border: USGS ground kept, the blank part filled", green(g.west) && red(g.east) && red(g.near), g);
  ok("border: both credited", is(g.src.photo, ["usgs", "eox"]) && is(g.src.land, ["usgs"]), g.src);
  S.down = ["has"];
  g = await get(42.29, -83.05);
  ok("border: both credited though the cover couldn't be asked", is(g.src.photo, ["usgs", "eox"]) && g.saved.again, g);
  S = { ...world([51.05, -114.07], 4000), near: white255, far: white255 };
  g = await get(51.05, -114.07);
  ok("Canada: satellite photo, Mapterhorn's heights", red(g.near) && is(g.src.land, ["mapterhorn"]) && lies(g), g);
  S = { ...world([28.9, 84], 4000), down: ["has"] };
  g = await get(28.9, 84);
  ok("abroad, cover not told: the blur isn't kept", red(g.near) && lies(g) && is(g.src.photo, ["eox"]), g);
  ok("the poles: no photo asked for", (await get(-90, 0)) === null && !asked.length, asked);

  /* changing sites midway */
  S = { ...US, slow: 300 };
  g = await p.evaluate(async () => {
    const said = [],
      was = window.prToast;
    window.prToast = (t) => said.push(t);
    sitePhotoReady(37.1, -113.1);
    await new Promise((r) => setTimeout(r, 400));
    sitePhotoReady(37.2, -113.2);
    await new Promise((r) => setTimeout(r, 200));
    sitePhotoReady(37.1, -113.1);
    let P = sitePhoto(37.1, -113.1);
    for (let i = 0; i < 400 && P.busy; i++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 3000));
    window.prToast = was;
    return { said, failed: P.failed, key: P.key, all: !!(P.near && P.far && P.terrain) };
  });
  ok(
    "there and back midway: one message, all there",
    g.all && !g.failed && g.said.length === 1 && g.said[0] === "Site photo and terrain saved.",
    g,
  );
  g = await p.evaluate(async () => {
    sitePhoto(37.3, -113.3);
    await new Promise((r) => setTimeout(r, 400));
    await sitePhotoDrop(37.3, -113.3);
    await new Promise((r) => setTimeout(r, 4000));
    const db = await new Promise((r) => {
      const q = indexedDB.open("prfl-site-photo", 1);
      q.onsuccess = () => r(q.result);
    });
    return new Promise((r) => {
      const q = db.transaction("photo").objectStore("photo").get(photoKey(37.3, -113.3));
      q.onsuccess = () => r(!!q.result);
    });
  });
  ok("a site deleted while it is fetched isn't kept", g === false, g);
  g = await p.evaluate(async () => {
    sitePhoto(37.4, -113.4);
    await new Promise((r) => setTimeout(r, 400));
    sitePhoto(37.5, -113.5);
    await sitePhotoDrop(37.4, -113.4);
    await new Promise((r) => setTimeout(r, 4000));
    const db = await new Promise((r) => {
      const q = indexedDB.open("prfl-site-photo", 1);
      q.onsuccess = () => r(q.result);
    });
    return new Promise((r) => {
      const q = db.transaction("photo").objectStore("photo").getAllKeys();
      q.onsuccess = () => r(q.result.filter((k) => /^37\.[45]/.test(k)));
    });
  });
  ok("nor one deleted after another was chosen", is(g, ["37.5000,-113.5000"]), g);

  /* what the Range tab says, driven as a person would */
  await p.bringToFront(); // a page behind another decodes pictures only now and then
  const shot = async (n) => process.env.SHOTS && (await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
  const line = () =>
    p.evaluate(() => {
      const el = document.getElementById("sitephotomsg"),
        b = document.getElementById("sitephotoagain");
      return el.hidden ? "" : el.firstElementChild.textContent + (b.hidden ? "" : " [Try again]");
    });
  const type = async (at) => {
    await p.fill("#sitecoord", at);
    await p.press("#sitecoord", "Enter");
    await p.locator("#sitecoord").blur();
  };
  const settled = () =>
    p.waitForFunction(() => !/^(Getting|$)/.test(document.getElementById("sitephotomsg").textContent.trim()), null, {
      timeout: 60000,
      polling: 200,
    });
  await open();
  S = { ...world([52.3, -0.08], 4000, { lidar }), slow: 500 };
  await p.evaluate(() => {
    openExample(1);
    window.__said = [];
    const t = window.prToast;
    window.prToast = (m) => (window.__said.push(m), t(m));
  });
  await p.evaluate(() => {
    document.getElementById("legal").hidden = true;
    document.getElementById("t-flight").click();
  });
  await type("52.3, -0.08");
  await p.locator("#sitephotomsg").scrollIntoViewIfNeeded();
  g = await line();
  ok("Range: says it is on its way", /^Getting the site photo.*keep the app open/.test(g), g);
  await shot("range-loading");
  await settled();
  g = await line();
  ok("Range: says what was saved", /saved on this device.*sharpened with a lidar survey\.$/.test(g), g);
  await shot("range-england");
  g = await p.evaluate(() => window.__said);
  ok("Range: no notice over the line that says it", !g.length, g);
  S.down = ["ea"];
  S.slow = 0;
  await type("52.31, -0.08");
  await settled();
  g = await line();
  ok("Range: says when a better source didn't answer", /launch pad doesn’t\. A better source didn’t answer/.test(g), g);
  S.down = [];
  await type("52.31, -0.08");
  await p.waitForFunction(() => /lidar/.test(document.getElementById("sitephotomsg").textContent), null, {
    timeout: 60000,
    polling: 200,
  });
  ok("Range: and gets it on coming back, without a restart", !/better/.test(await line()), await line());
  S = { offline: true };
  await type("40.7, -111.2");
  await settled();
  g = await line();
  ok("Range: a failure, with a button", g === "Couldn’t get the site photo. Check your connection. [Try again]", g);
  await shot("range-failed");
  S = US;
  await p.click("#sitephotoagain");
  await settled();
  g = await line();
  ok(
    "Range: Try again works",
    /^Site photo and terrain saved on this device, for use without a connection\.$/.test(g),
    g,
  );
  S = { offline: true };
  await type("40.71, -111.2");
  await settled();
  S = US;
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await p.waitForTimeout(300);
  await settled();
  ok(
    "Range: tried again when the connection is back",
    /^Site photo and terrain saved/.test(await line()),
    await line(),
  );

  /* the 3D view's note */
  S = { offline: true };
  await p.evaluate(async () => {
    L.lat = 40.72;
    L.lon = -111.2;
    runNow();
    animOpen();
    anim3dSet(true);
  });
  const note = (re) =>
    p
      .waitForFunction((r) => new RegExp(r).test(document.getElementById("anim3dstate").textContent), re, {
        timeout: 30000,
        polling: 200,
      })
      .then(() => true)
      .catch(() => false);
  ok("3D: a failure that can be tapped", await note("^Couldn’t get the site photo. Tap to try again.$"));
  await shot("3d-failed");
  S = { ...US, down: ["usgs-land"] };
  await p.click("#anim3dstate");
  ok("3D: tapped: the photo, and its terrain on the way", await note("^Photo ready. Getting the terrain…$"));
  ok("3D: then says the ground is flat", await note("^Couldn’t get the terrain.*Tap to try again.$"));
  await shot("3d-flat");
  S = US;
  await p.click("#anim3dstate");
  ok("3D: tapped: all there, nothing left to say", await note("^$"));
  g = await p.evaluate(() => {
    const out = [];
    const sc = document.getElementById("animscrub");
    for (let k = 1; k < 60; k++) {
      sc.value = +sc.min + ((sc.max - sc.min) * k) / 60;
      sc.dispatchEvent(new Event("input", { bubbles: true }));
      const e = document.getElementById("anim3dev"),
        b = document.getElementById("anim3dbar").getBoundingClientRect();
      for (const c of e.children) if (c.getBoundingClientRect().top < b.bottom) out.push(c.textContent);
    }
    return out;
  });
  ok("3D: event notices clear of the camera bar", !g.length, g);
  await shot("3d-event");
  await p.evaluate(() => animClose());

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
      .waitForFunction(
        () => document.getElementById("anim3dstate").hidden && !document.getElementById("anim3dcredit").hidden,
        null,
        {
          timeout: 30000,
          polling: 200,
        },
      )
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
    /EOxCloudless.*Copernicus.*Mapterhorn/.test(c.text) && !/Geological/.test(c.text) && c.links === 2,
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

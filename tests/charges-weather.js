/**
 * Two sets of numbers people act on, checked against figures worked out by hand:
 *   - black powder: the single-compartment calculator (volume, pressure on the pins, grams), and that the figures for the
 *     open design's compartments come from the same sum;
 *   - Get weather: a made-up forecast from a stand-in service, and what it puts into the conditions: the pressure carried
 *     from the forecast's ground to the field's, the wind's measured height, winds and temperatures above the field (not
 *     above sea level), gustiness and the cloud base; and nothing at all if the site is changed while it loads.
 * usage: node tests/charges-weather.js [page.html]
 */
"use strict";
const path = require("path");
const { chromium } = require("playwright");
const html = path.resolve(process.argv[2] || path.join(__dirname, "..", "web", "pocket-rocket-flight-lab.html"));

let checks = 0;
const fails = [];
const ok = (what, cond, got) => {
  checks++;
  if (!cond) fails.push(`${what}${got === undefined ? "" : ": " + JSON.stringify(got)}`);
};

/** The service's answer: levels hPa, [height above sea level m, wind m/s, from deg, cloud %, temp C]. */
const LEVELS = {
    850: [1500, 5, 200, 0, 14], // 80 m over a field at 1,420 m
    800: [2000, 8, 220, 10, 10],
    700: [3100, 12, 240, 40, 2],
    500: [5700, 20, 270, 5, -18],
  },
  answer = (url) => {
    const u = new URL(url),
      day = u.searchParams.get("start_date"),
      time = Array.from({ length: 24 }, (_, h) => `${day}T${String(h).padStart(2, "0")}:00`),
      hourly = { time },
      all = (v) => time.map(() => v);
    Object.assign(hourly, {
      wind_speed_10m: all(4),
      wind_direction_10m: all(210),
      wind_gusts_10m: all(7),
      temperature_2m: all(20),
      relative_humidity_2m: all(30),
      dew_point_2m: all(2),
      cloud_cover_low: all(0),
      cloud_cover_mid: all(40),
      cloud_cover_high: all(5),
      surface_pressure: all(850),
      visibility: all(16000),
      precipitation_probability: all(10),
    });
    for (const [p, [z, w, d, c, t]] of Object.entries(LEVELS))
      Object.assign(hourly, {
        [`geopotential_height_${p}hPa`]: all(z),
        [`wind_speed_${p}hPa`]: all(w),
        [`wind_direction_${p}hPa`]: all(d),
        [`cloud_cover_${p}hPa`]: all(c),
        [`temperature_${p}hPa`]: all(t),
      });
    return JSON.stringify({ elevation: 1500, hourly });
  };

(async () => {
  const browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 412, height: 860 } });
  p.on("pageerror", (e) => fails.push("pageerror: " + e.message));
  let hold = null;
  await p.route(/^https?:/, async (r) => {
    if (!/open-meteo/.test(r.request().url())) return r.abort();
    if (hold) await hold;
    return r.fulfill({
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: answer(r.request().url()),
    });
  });
  await p.addInitScript(() => {
    window.PR_EXPOSE = true;
    window.PR_NO_ASK = true;
    localStorage.setItem("rfs-disclaimer-v2", JSON.stringify({ accepted: true, version: "2026-11-02" }));
    localStorage.setItem("rfs-bp-ack", "1");
    sessionStorage.setItem("rfs-splash", "1");
  });
  await p.goto("file://" + html);
  await p.waitForFunction(() => typeof window.openExample === "function");

  // ---- black powder, one compartment: 4 in across, 12 in long, 15 psi: 150.8 in³ × 15 psi / (265.92 × 3307) lb
  // = 1.167 g (the common rule, 0.006 × 4² × 12, gives 1.15); with three 2-56 pins at 35 lbf, 105 lbf / 12.57 in² = 8.36 psi more
  const bp = await p.evaluate(async () => {
    document.getElementById("legal").hidden = true;
    const out = {},
      IN = 0.0254;
    // the open design's aft tube, which a diameter typed by hand stands in for
    bpRender();
    const dKey = JSON.parse(localStorage.getItem("rfs-bp") || "{}").dKey;
    for (const [k, v] of Object.entries({
      plain: { n: 0 },
      pins: { n: 3 },
      long: { n: 0, l: 24 * IN },
      psi30: { n: 0, p: 30 * 6894.757 },
    })) {
      localStorage.setItem(
        "rfs-bp",
        JSON.stringify({
          d: 4 * IN,
          dManual: true,
          dKey,
          l: 12 * IN,
          p: 15 * 6894.757,
          pin: "2-56",
          manual: true,
          ...v,
        }),
      );
      bpRender();
      out[k] = document.getElementById("bpout").textContent.replace(/\s+/g, " ");
    }
    return out;
  });
  // read in grains, which it gives to a tenth: 15.432 to the gram
  const grams = (t) => +(/([\d.]+)\s*gr/.exec(t) || [])[1] / 15.432;
  ok("4 × 12 in at 15 psi: 1.17 g", Math.abs(grams(bp.plain) - 1.167) < 0.006, bp.plain.slice(0, 200));
  ok("twice the length, twice the powder", Math.abs(grams(bp.long) - 2.334) < 0.006, bp.long.slice(0, 160));
  ok("twice the pressure, twice the powder", Math.abs(grams(bp.psi30) - 2.334) < 0.006, bp.psi30.slice(0, 160));
  ok(
    "three 2-56 pins add their strength over the bulkhead's area",
    Math.abs(grams(bp.pins) - 1.817) < 0.011,
    bp.pins.slice(0, 240),
  );

  // ---- the forecast
  const wx = () =>
    p.evaluate(() => ({
      pressure: L.pressure,
      wind: L.wind,
      windDir: L.windDir,
      windRef: L.windRef,
      tempC: L.tempC,
      humidity: L.humidity,
      turb: L.turb,
      ceiling: L.ceiling,
      vis: L.vis,
      precip: L.precip,
      aloft: L.aloft,
      tempAloft: L.tempAloft,
    }));
  await p.evaluate(async () => {
    await openExample(0);
    Object.assign(L, { lat: 40, lon: -112, elev: 1420, tempC: 15 });
    renderForms();
  });
  await p.evaluate(() => document.getElementById("wxgo").click());
  await p.waitForFunction(() => L.windRef === 10 && L.tempC === 20, null, { timeout: 15000 });
  const w = await wx();
  // 850 hPa at the forecast's 1,500 m, carried down 80 m at 20 °C: 850 × exp(9.80665 × 80 / (287.05 × 293.15)) = 857.96 hPa
  ok("pressure carried to the field's own height", Math.abs(w.pressure - 85796) < 3, w.pressure);
  ok("ground wind 4 m/s from 210° at 10 m", w.wind === 4 && w.windDir === 210 && w.windRef === 10, w);
  ok("temperature and humidity", w.tempC === 20 && Math.abs(w.humidity - 0.3) < 1e-9, w);
  ok("gusts of 7 on 4 m/s: 25% gustiness", w.turb === 0.25, w.turb);
  ok("visibility and rain", w.vis === 16000 && Math.abs(w.precip - 0.1) < 1e-9, [w.vis, w.precip]);
  ok(
    "winds aloft, heights above the field",
    JSON.stringify(w.aloft.map((r) => [r.alt, r.speed, r.dir])) ===
      JSON.stringify([
        [80, 5, 200],
        [580, 8, 220],
        [1680, 12, 240],
        [4280, 20, 270],
      ]),
    w.aloft,
  );
  ok(
    "temperatures aloft, heights above the field",
    JSON.stringify((w.tempAloft || []).map((r) => [r.z, r.T])) ===
      JSON.stringify([
        [80, 14],
        [580, 10],
        [1680, 2],
        [4280, -18],
      ]),
    w.tempAloft,
  );
  // the cover crosses 25% half way from 10% at 580 m to 40% at 1,680 m
  ok("cloud base where the cover passes a quarter", Math.abs(w.ceiling - 1130) <= 1, w.ceiling);

  // ---- the site changed while the forecast is on its way
  let go;
  hold = new Promise((res) => (go = res));
  await p.evaluate(() => {
    Object.assign(L, { tempC: 11, wind: 1 });
    document.getElementById("wxgo").click();
  });
  await p.waitForTimeout(300);
  await p.evaluate(() => Object.assign(L, { lat: 28.6, lon: -80.6, elev: 3 }));
  go();
  await p.waitForFunction(() => !document.getElementById("wxgo").disabled, null, { timeout: 15000 });
  const x = await wx(),
    said = await p.evaluate(() => document.getElementById("wxmsg").textContent);
  ok("the first site's weather isn't put on the second", x.tempC === 11 && x.wind === 1, [x.tempC, x.wind]);
  ok("and it says so", /launch site changed/i.test(said), said);

  await browser.close();
  console.log(`charges and weather: ${checks} checks, ${fails.length} failed`);
  for (const f of fails) console.log("  FAIL " + f);
  process.exit(fails.length ? 1 : 0);
})();

/**
 * Landing dispersion (Monte Carlo): many flights with their inputs varied, their apogees and landing points, the
 * likely apogee range shown on the Results tab, and the landing-ellipse drawing.
 */
import { APO_ACCURACY } from "../../data/apogee-accuracy.js";
import { L, series, units } from "../design/defaults.js";
import { findMotor, flightFirst } from "../motors/clusters.js";
import { flyAll, onScreen } from "./flight-pool.js";
import { simulate } from "./simulate.js";
import { isThree } from "./staging.js";
import { css, drawChart, niceTicks } from "../ui/charts.js";
import { bigDist, compass, lastSim } from "../ui/results.js";
import { renderRSO } from "../ui/rso-checklist.js";
import { readFields } from "../ui/state.js";
import { fmt, fromDisp, speedAlso, toDisp, uname } from "../ui/units.js";
/* ---------- landing dispersion (Monte Carlo) ----------
   Each flight draws its inputs from normal distributions (seeded, so a run repeats): surface and aloft wind speed (scaled
   together) and direction (shifted together), motor impulse, rocket weight, drag, rail angle, and a thrust misalignment
   in a random direction. Landing points are turned into compass east/north so flights with different wind directions
   line up. The ellipses come from the covariance of the landing points (1σ and 2σ). */
/**
 * lastMC: the last dispersion run's results (apogee statistics, landing ellipses, the flights' points), tied to
 * the run of the simulation it was flown for (when). mcBusy/mcStop/mcAgain: a run in progress, a request to stop it,
 * and a request to start again once it stops.
 */
export let lastMC = null;
let mcBusy = false,
  mcStop = false,
  mcAgain = false;
/**
 * Start a dispersion run in the background after a simulation run (replacing one still going).
 */
export function mcAuto() {
  if (!lastSim) return;
  if (mcBusy) {
    mcStop = true;
    mcAgain = true;
    return;
  }
  setTimeout(() => {
    if (lastSim && !mcBusy) runMC();
  }, 80);
}
/**
 * A small seeded random-number generator (mulberry32), so a dispersion run repeats exactly.
 * @param {number} seed
 * @returns {{u:function():number, n:function():number}} u: uniform in [0, 1); n: standard normal (Box–Muller)
 */
function mcRng(seed) {
  let a = seed >>> 0;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    u,
    n: () => {
      let x = 0;
      while (x === 0) x = u();
      return Math.sqrt(-2 * Math.log(x)) * Math.cos(2 * Math.PI * u());
    },
  };
}
/**
 * The design with its balance off by a share of the length: every airframe that flies (the whole rocket, then each one
 * left after a separation) has its loaded CG moved by that share of its own length. The motors stay where they are, so
 * each stage's empty weight moves by enough to do it.
 * @param {object} SD design
 * @param {number} share the shift as a share of the length, + aft
 * @param {object} m sustainer (or only) motor
 * @param {object|null} mb booster motor
 * @param {object|null} m1 first-stage motor of a three-stage rocket
 * @returns {object} the fields of the design that change
 */
export function shiftBalance(SD, share, m, mb, m1) {
  let len = SD.length,
    wt = SD.dryMass + m.totalMass,
    done = share * len * wt; // the moment put in so far, kg·m
  const out = { cgEmpty: SD.cgEmpty + (SD.dryMass > 0 ? done / SD.dryMass : 0) };
  // a lower stage makes up what the stages above leave of the taller rocket's shift
  const below = (st, mo) => {
    len += st.bLength || 0;
    wt += (st.bDryMass || 0) + mo.totalMass;
    const add = share * len * wt - done;
    done += add;
    return st.bDryMass > 0 ? st.bCg + add / st.bDryMass : st.bCg;
  };
  if (SD.twoStage && mb) out.bCg = below(SD, mb);
  if (isThree(SD) && SD.s1 && m1) out.s1 = { ...SD.s1, bCg: below(SD.s1, m1) };
  return out;
}
/**
 * Fly the dispersion run for the last simulation: L.mcN flights, each with its wind, direction, impulse, weight,
 * drag, rail angle, thrust misalignment, roll, delay and chute drag drawn at random; then the apogee statistics and
 * the 68% and 95% landing ellipses. Yields to the page between flights so it stays responsive and can be cancelled.
 */
export async function runMC() {
  if (mcBusy || !lastSim) return;
  readFields();
  const { D: SD, L: SL, m, mb } = lastSim,
    N = Math.max(10, Math.min(1000, Math.round(L.mcN || 100))),
    R = mcRng(12345);
  const msg = document.getElementById("mcmsg"),
    prog = document.getElementById("mcprog"),
    w = lastSim.when;
  mcBusy = true;
  mcStop = false;
  prog.hidden = false;
  drawMC();
  document.getElementById("mccancel").hidden = false;
  msg.textContent = `Flying ${N} dispersion flights…`;
  // seconds in the air don't count the time the app was off the screen, when the run waits
  let t0 = performance.now(),
    hid = document.hidden ? t0 : 0;
  const seen = () => {
    const now = performance.now();
    if (document.hidden) hid = hid || now;
    else if (hid) {
      t0 += now - hid;
      hid = 0;
    }
  };
  document.addEventListener("visibilitychange", seen);
  const halted = () => mcStop || !lastSim || lastSim.when !== w;
  let pts = [],
    shown = t0;
  try {
    // every flight's inputs, drawn first and in order, so a run repeats however many cores fly it
    const jobs = [];
    for (let i = 0; i < N; i++) {
      const kw = Math.max(0, 1 + (L.mcWind || 0) * R.n()),
        dd = (L.mcDir || 0) * R.n();
      const Li = {
        ...SL,
        wind: SL.wind * kw,
        windDir: ((((SL.windDir ?? 270) + dd) % 360) + 360) % 360,
        aloft: (SL.aloft || []).map((r) => ({ ...r, speed: r.speed * kw, dir: (((r.dir + dd) % 360) + 360) % 360 })),
        angle: Math.max(0, SL.angle + (L.mcAngle || 0) * R.n()),
        impScale: Math.max(0.5, 1 + (L.mcImp || 0) * R.n()),
        thrustMis: Math.hypot(SL.thrustMis || 0, (L.mcMis || 0) * R.n()),
        rollStart: 2 * Math.PI * R.u(),
        turb: SL.turb,
        thermalW: (L.mcThermal || 0) * R.n(),
      };
      // balance: the CG against the CP, off by a share of the length
      const bal = shiftBalance(SD, (L.mcBal || 0) * R.n(), m, mb, lastSim.m1);
      const Di = {
        ...SD,
        ...bal,
        dryMass: SD.dryMass * Math.max(0.5, 1 + (L.mcMass || 0) * R.n()),
        dragScale: (SD.dragScale > 0 ? SD.dragScale : 1) * Math.max(0.5, 1 + (L.mcCd || 0) * R.n()),
      };
      // the motor's delay grain burns a little long or short; each canopy's drag varies
      {
        const kd = Math.max(0.5, 1 + (L.mcDelay || 0) * R.n());
        if (Di.ejDelay != null) Di.ejDelay *= kd;
        if (Di.extraMotors) Di.extraMotors = Di.extraMotors.map((e) => (e.ej != null ? { ...e, ej: e.ej * kd } : e));
        if (Di.bEjDelay != null) Di.bEjDelay *= Math.max(0.5, 1 + (L.mcDelay || 0) * R.n());
        const kc = () => Math.max(0.5, 1 + (L.mcChute || 0) * R.n());
        Di.mainCd = (Di.mainCd || 0) * kc();
        Di.drogueCd = (Di.drogueCd || 0) * kc();
        if (Di.extraChutes) Di.extraChutes = Di.extraChutes.map((c) => ({ ...c, cd: (c.cd || 0.8) * kc() }));
      }
      jobs.push({ D: Di, L: Li });
    }
    let done = 0;
    const land = (i, st) => {
      const Li = jobs[i].L,
        h = ((((Li.windDir ?? 270) + 180) % 360) * Math.PI) / 180,
        x = st.drift || 0,
        y = st.driftY || 0;
      pts[i] = {
        e: x * Math.sin(h) - y * Math.cos(h),
        n: x * Math.cos(h) + y * Math.sin(h),
        apo: st.maxAlt,
        landed: st.landed,
        tumble: !!st.tumble,
        minMargin: st.tumble ? -Infinity : st.minMargin ? st.minMargin.cal : null,
      };
      done++;
      const now = performance.now();
      if (now - shown < 100 && done < N) return false;
      shown = now;
      const left = Math.round((((now - t0) / done) * (N - done)) / 1000);
      msg.textContent = `Flying ${done} of ${N}…${done > 9 && left > 9 ? ` about ${left < 60 ? `${left} s` : `${Math.round(left / 60)} min`} left. Pauses if you leave the app.` : ""}`;
      return true;
    };
    const mb1 = SD.twoStage && mb && isThree(SD) ? flightFirst(SD) : null,
      ids = [SD, SD.s1 || {}].flatMap((d) =>
        Object.keys(d).flatMap((k) => (/extraMotors$/i.test(k) ? d[k] || [] : [])),
      ),
      extra = [...new Set(ids.map((e) => e && findMotor(e.id)).filter(Boolean))];
    await flyAll(jobs, { m, mb, mb1, extra }, land, halted);
    // here, one at a time, what the other cores didn't fly (all of them where the browser has no workers)
    for (let i = 0; i < N && !halted(); i++) {
      if (pts[i]) continue;
      if (document.hidden) {
        await onScreen();
        if (halted()) break;
      }
      // let the page draw and answer taps between flights: every flight when they are slow, a few at a time when quick
      if (land(i, simulate(jobs[i].D, jobs[i].L, m, mb, { noRef: true, noDrop: true, mb1 }).st))
        await new Promise((r) => setTimeout(r, 0));
    }
    pts = pts.filter(Boolean);
  } finally {
    mcBusy = false;
    document.removeEventListener("visibilitychange", seen);
    document.getElementById("mccancel").hidden = true;
    if (mcAgain) {
      mcAgain = false;
      setTimeout(() => {
        if (lastSim && !mcBusy) runMC();
      }, 0);
    }
  }
  // a newer run of the simulation (or cleared results) replaces this one
  if (!lastSim || lastSim.when !== w) return;
  if (mcStop || pts.length < 5) {
    msg.textContent = "Dispersion cancelled. Tap Launch to run it again.";
    return;
  }
  const n = pts.length,
    mean = (a) => a.reduce((x, y) => x + y, 0) / a.length,
    sd = (a, mu) => Math.sqrt(a.reduce((x, y) => x + (y - mu) ** 2, 0) / Math.max(1, a.length - 1));
  const apos = pts.map((p) => p.apo).sort((a, b) => a - b),
    am = mean(apos),
    as = sd(apos, am),
    pc = (q) => apos[Math.min(n - 1, Math.max(0, Math.round(q * (n - 1))))];
  const me = mean(pts.map((p) => p.e)),
    mn = mean(pts.map((p) => p.n));
  let cee = 0,
    cnn = 0,
    cen = 0;
  for (const p of pts) {
    cee += (p.e - me) ** 2;
    cnn += (p.n - mn) ** 2;
    cen += (p.e - me) * (p.n - mn);
  }
  cee /= n - 1;
  cnn /= n - 1;
  cen /= n - 1;
  const tr = (cee + cnn) / 2,
    det = Math.sqrt(Math.max(((cee - cnn) / 2) ** 2 + cen * cen, 0)),
    l1 = tr + det,
    l2 = Math.max(tr - det, 0),
    ang = 0.5 * Math.atan2(2 * cen, cee - cnn); // major axis angle from east
  const far = Math.max(...pts.map((p) => Math.hypot(p.e, p.n)));
  // how many of the simulated landings actually fell inside the 68% and 95% ellipses
  {
    const a1 = Math.sqrt(l1) || 1e-9,
      b1 = Math.sqrt(l2) || 1e-9,
      ca = Math.cos(ang),
      sa = Math.sin(ang);
    let i68 = 0,
      i95 = 0;
    for (const q of pts) {
      const de = q.e - me,
        dn = q.n - mn,
        u = de * ca + dn * sa,
        v = -de * sa + dn * ca,
        d2 = (u / a1) ** 2 + (v / b1) ** 2;
      if (d2 <= MC_K68 * MC_K68) i68++;
      if (d2 <= MC_K95 * MC_K95) i95++;
    }
    var in68 = i68 / pts.length,
      in95 = i95 / pts.length;
  }
  lastMC = {
    in68,
    in95,
    n,
    am,
    as,
    p05: pc(0.05),
    p95: pc(0.95),
    min: apos[0],
    max: apos[n - 1],
    me,
    mn,
    a1: Math.sqrt(l1),
    b1: Math.sqrt(l2),
    ang,
    far,
    pts,
    tumbles: pts.filter((p) => p.tumble).length,
    // the lowest stability in flight, at the worst 5% of flights
    minMargin5: (() => {
      const v = pts
        .map((p) => p.minMargin)
        .filter((x) => x != null)
        .sort((a, b) => a - b);
      return v.length ? v[Math.floor(0.05 * (v.length - 1))] : null;
    })(),
    when: w,
    secs: (performance.now() - t0) / 1000,
  };
  msg.textContent = `${n} flights in ${lastMC.secs.toFixed(0)} s.`;
  renderMC();
  renderRSO();
}
/**
 * Compass bearing (0–180°) of an axis given as an angle from east, counterclockwise.
 * @param {number} angE rad
 * @returns {number} degrees
 */
export function mcBearing(angE) {
  // the compass bearing of an axis given as an angle from east (counterclockwise)
  return (((90 - (angE * 180) / Math.PI) % 180) + 180) % 180;
}
/* the likely apogee range: the flight-to-flight spread from the dispersion run (motor, delay, weight, drag, wind, rail),
   combined (root-sum-square) with the model's own accuracy. The model's part comes from the measured flights in the
   validation set (src/data/apogee-accuracy.js, written by validation/flights.js): for the flight's band of top speeds,
   the mean and standard deviation of where real apogees landed against the prediction, as a prediction interval (Student's
   t for that many flights), so the range is uneven where the app has tended to predict high or low; the predicted apogee
   itself is not moved. Two parts aren't measured by those flights, which were weighed and not calibrated: an estimated
   weight and CG add 10% low and 3.6% high at 90% (built rockets usually come out heavier than their parts add up to;
   judgment figures), and a drag calibrated to one of your own flights replaces the band's figures with 3% at 90%. */
/**
 * The 5th, 50th and 95th percentiles of a set of apogees (straight-line between the sorted values), or null for too few.
 * @param {number[]} v
 * @returns {{p05:number, p50:number, p95:number}|null}
 */
function mcQuantiles(v) {
  if (v.length < 5) return null;
  const a = v.slice().sort((x, y) => x - y),
    at = (f) => {
      const k = f * (a.length - 1),
        i = Math.floor(k);
      return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (k - i);
    };
  return { p05: at(0.05), p50: at(0.5), p95: at(0.95) };
}
/**
 * The likely apogee range: the dispersion run's spread combined with the model's measured accuracy for this speed.
 * @param {object} st the flight's summary (from simulate)
 * @param {object} D design
 * @returns {object|null} lo and hi (m, about 90%), lo1 and hi1 (m, 1σ: about 2 flights in 3), the fractions and what
 *   went into them; null without a valid flight
 */
export function apoRange(st, D) {
  if (!st || st.error || !(st.maxAlt > 0)) return null;
  const cal = D.dragScale > 0 && Math.abs(D.dragScale - 1) > 1e-6,
    est = D.massKnown === false,
    mach = st.maxMach || 0,
    B = APO_ACCURACY.bands,
    band = B.find((b) => mach >= b.lo && mach < b.hi) || B[B.length - 1],
    Z90 = 1.645;
  // the model, at a level: how far above and below the prediction real apogees landed (fractions of it)
  const model = (k) =>
    cal
      ? { lo: (0.03 * k) / band.k90, hi: (0.03 * k) / band.k90 }
      : { lo: Math.max(0, -(band.mean - k * band.sd)), hi: Math.max(0, band.mean + k * band.sd) };
  const mc = lastMC && lastSim && lastMC.when === lastSim.when && lastMC.am > 0 ? lastMC : null;
  /* the dispersion run's 5–95% spread about its median, from the flights that flew normally: a flight that tumbled is a
     different outcome, not a less accurate apogee (it is counted on its own, in Chance of tumbling and beside the
     apogee), and a handful of them would otherwise swamp the range. An estimated weight's allowance too; both at 90%. */
  const ok = mc && mc.pts ? mc.pts.filter((p) => !p.tumble && p.apo > 0).map((p) => p.apo) : [],
    q = mcQuantiles(ok),
    cLo = q ? Math.max(0, (q.p50 - q.p05) / q.p50) : 0,
    cHi = q ? Math.max(0, (q.p95 - q.p50) / q.p50) : 0,
    eLo = est ? 0.1 : 0,
    eHi = est ? 0.036 : 0;
  const m90 = model(band.k90),
    m68 = model(band.k68),
    s = 1 / Z90,
    lo = Math.hypot(m90.lo, eLo, cLo),
    hi = Math.hypot(m90.hi, eHi, cHi),
    lo1 = Math.hypot(m68.lo, eLo * s, cLo * s),
    hi1 = Math.hypot(m68.hi, eHi * s, cHi * s),
    A = st.maxAlt;
  return {
    lo: A * (1 - lo),
    hi: A * (1 + hi),
    lo1: A * (1 - lo1),
    hi1: A * (1 + hi1),
    loPct: lo,
    hiPct: hi,
    mLo: m90.lo,
    mHi: m90.hi,
    cLo,
    cHi,
    mc: !!q,
    tumbles: mc ? mc.tumbles : 0,
    n: mc ? mc.n : 0,
    cal,
    est,
    band,
  };
}
/**
 * An end of the apogee range in the units shown, rounded: to 10 above 1,000, otherwise to 1.
 * @param {number} v m
 * @returns {string}
 */
export function apoRound(v) {
  const d = toDisp(v, "alt"),
    q = Math.abs(d) >= 1000 ? 10 : 1;
  return (Math.round(d / q) * q).toLocaleString(undefined, { maximumFractionDigits: 0 });
}
/**
 * The small tolerance beside the apogee on the Results tab: the typical (1σ) range, ±x when it is even, +a over −b when it
 * is not (where the app has tended to predict high or low, or an estimated weight leans low). The range is apoRange's,
 * rounded like it; the waiver check uses the top of its 90% range.
 */
export function renderApoTol() {
  const el = document.getElementById("apotol");
  if (!el) return;
  const R = lastSim && apoRange(lastSim.st, lastSim.D);
  if (!R) {
    el.innerHTML = "";
    el.removeAttribute("title");
    const w = document.getElementById("apowarn");
    if (w) w.hidden = true;
    return;
  }
  const A = toDisp(lastSim.st.maxAlt, "alt"),
    q = Math.abs(A) >= 1000 ? 10 : 1,
    r = (v) => Math.max(q, Math.round(v / q) * q).toLocaleString(undefined, { maximumFractionDigits: 0 }),
    up = r(toDisp(R.hi1, "alt") - A),
    dn = r(A - toDisp(R.lo1, "alt")),
    what = `Typical range ${apoRound(R.lo1)}–${apoRound(R.hi1)} ${uname("alt")} (1σ, about 2 flights in 3); 90% range ${apoRound(R.lo)}–${apoRound(R.hi)}${R.mc ? ", with the dispersion run" : ""}`;
  // flights in the dispersion run that went unstable: said beside the apogee, as the range leaves them out
  const w = document.getElementById("apowarn");
  if (w) {
    w.hidden = !R.tumbles;
    w.textContent = R.tumbles
      ? `${R.tumbles} of ${R.n} dispersion flights went unstable (left out of the range): see Chance of tumbling in the checklist.`
      : "";
  }
  el.innerHTML = up === dn ? `±${up}` : `<span>+${up}</span><span>−${dn}</span>`;
  el.classList.toggle("two", up !== dn);
  el.title = what;
  // phones have no hover: a tap says the same
  el.onclick = () => prToast(what);
  el.setAttribute("aria-label", what);
}
/**
 * Show the dispersion run's results (statistics and the landing map) on the Results tab.
 */
export function renderMC() {
  renderApoTol();
  const out = document.getElementById("mcout");
  if (!out) return;
  if (!lastMC || !lastSim || lastMC.when !== lastSim.when) {
    out.hidden = true;
    return;
  }
  out.hidden = false;
  const M = lastMC;
  try {
    renderRSO();
  } catch (e) {}
  const dist = Math.hypot(M.me, M.mn),
    brg = ((Math.atan2(M.me, M.mn) * 180) / Math.PI + 360) % 360;
  const tile = (k, v, u) =>
    `<div class="stat"><div class="k">${k}</div><div class="v">${v}<i>${u || ""}</i></div>${speedAlso(v, u)}</div>`;
  document.getElementById("mcstats").innerHTML =
    tile("Apogee, average", fmt(M.am, "alt"), `${uname("alt")} ± ${fmt(M.as, "alt")}`) +
    tile("Apogee, 90% range", `${fmt(M.p05, "alt")}–${fmt(M.p95, "alt")}`, uname("alt")) +
    tile("Average landing spot", fmt(dist, "alt"), `${uname("alt")} toward ${compass(brg)}`) +
    tile(
      "Landing ellipse (95%)",
      `${fmt(2 * MC_K95 * M.a1, "alt")} × ${fmt(2 * MC_K95 * M.b1, "alt")}`,
      `${uname("alt")}, long axis ${compass(mcBearing(M.ang))}–${compass(mcBearing(M.ang) + 180)}`,
    ) +
    tile("Farthest landing", fmt(M.far, "alt"), `${uname("alt")} · ${bigDist(M.far, 0)}`) +
    tile("Chance of tumbling", `${+((100 * M.tumbles) / M.n).toFixed(1)}`, `% · ${M.tumbles} of ${M.n} flights`) +
    (M.minMargin5 != null
      ? tile(
          "Lowest stability, worst 5%",
          isFinite(M.minMargin5) ? M.minMargin5.toFixed(2) : "Tumbles",
          isFinite(M.minMargin5) ? "cal" : "",
        )
      : "");
  document.getElementById("mcnote").textContent =
    `The landing bullseye is the Landing view of the Flight Performance chart above. Its inner ellipse is drawn to hold 68% of landings and the outer one 95% (in this run, ${Math.round(M.in68 * 100)}% and ${Math.round(M.in95 * 100)}% of the ${M.n} landings fell inside them). It's seen from above with north up; the ring where the lines cross is the pad${M.tumbles ? ", and a red cross is a flight that tumbled" : ""}. Varied: wind speed ±${Math.round((L.mcWind || 0) * 100)}%, wind direction ±${L.mcDir || 0}°, impulse ±${+((L.mcImp || 0) * 100).toFixed(1)}%, weight ±${+((L.mcMass || 0) * 100).toFixed(1)}%, balance ±${+((L.mcBal || 0) * 100).toFixed(1)}% of length, drag ±${Math.round((L.mcCd || 0) * 100)}%, rail angle ±${L.mcAngle || 0}°, thrust misalignment ${L.mcMis || 0}° (1σ).`;
  drawMC();
}
/**
 * Draw the landing map on the Results tab's canvas.
 */
export function drawMC() {
  if (typeof series !== "undefined" && series === "land") drawChart();
}
/**
 * Draw the landing map: the pad, every flight's landing point, the 68% and 95% ellipses and a scale, on any
 * canvas (the Results tab, or the PDF report's image).
 * @param {HTMLCanvasElement} cv
 * @param {CanvasRenderingContext2D} c
 * @param {number} W width, px
 * @param {number} H height, px
 */
export function drawMCInto(cv, c, W, H) {
  c.clearRect(0, 0, W, H);
  const leg = document.getElementById("chartlegend");
  const M = lastMC && lastSim && lastMC.when === lastSim.when ? lastMC : null;
  if (!M) {
    c.fillStyle = css("--muted");
    c.font = "13px " + css("--f-body").split(",")[0].replace(/"/g, "") + ", sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(mcBusy ? "Flying the dispersion flights…" : "Tap Launch to run the landing dispersion.", W / 2, H / 2);
    if (leg)
      leg.innerHTML = `<span style="--c:var(--muted)">Landing points from the dispersion run, seen from above</span>`;
    return;
  }
  const ink = css("--ink"),
    muted = css("--muted"),
    panel = css("--panel"),
    dot = css("--land"),
    red = css("--tumble"),
    ok = M.pts.filter((p) => !p.tumble),
    bad = M.pts.filter((p) => p.tumble);
  if (leg) {
    // each with the mark it has on the map
    const mk = (svg, text) => `<span class="mk"><svg viewBox="0 0 18 12" aria-hidden="true">${svg}</svg>${text}</span>`;
    leg.innerHTML =
      mk(
        `<circle cx="9" cy="6" r="3.5" fill="${dot}"/>`,
        bad.length ? `${ok.length} normal landings` : `${M.n} landings`,
      ) +
      (bad.length
        ? mk(
            `<path d="M5 2l8 8M13 2l-8 8" stroke="${red}" stroke-width="2.4" stroke-linecap="round"/>`,
            `${bad.length} tumbled`,
          )
        : "") +
      mk(`<circle cx="9" cy="6" r="4.4" fill="none" stroke="${ink}" stroke-width="2"/>`, "Pad") +
      mk(`<path d="M0 6h18" stroke="${ink}" stroke-width="2"/>`, "68% of landings") +
      mk(`<path d="M0 6h18" stroke="${muted}" stroke-width="2" stroke-dasharray="5 3"/>`, "95% of landings");
  }
  // the view takes in the pad, every landing and the 95% ellipse, and no more
  const box = [0, 0, 0, 0],
    take = (e, nn) => {
      box[0] = Math.min(box[0], e);
      box[1] = Math.max(box[1], e);
      box[2] = Math.min(box[2], nn);
      box[3] = Math.max(box[3], nn);
    };
  M.pts.forEach((p) => take(p.e, p.n));
  {
    const he = MC_K95 * Math.hypot(M.a1 * Math.cos(M.ang), M.b1 * Math.sin(M.ang)),
      hn = MC_K95 * Math.hypot(M.a1 * Math.sin(M.ang), M.b1 * Math.cos(M.ang));
    take(M.me - he, M.mn - hn);
    take(M.me + he, M.mn + hn);
  }
  const k = Math.min((W - 32) / Math.max(box[1] - box[0], 30), (H - 32) / Math.max(box[3] - box[2], 30)),
    X = (e) => W / 2 + (e - (box[0] + box[1]) / 2) * k,
    Y = (nn) => H / 2 - (nn - (box[2] + box[3]) / 2) * k,
    px = X(0),
    py = Y(0);
  c.strokeStyle = muted;
  c.globalAlpha = 0.3;
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(0, py);
  c.lineTo(W, py);
  c.moveTo(px, 0);
  c.lineTo(px, H);
  c.stroke();
  // distance rings around the pad, out to the farthest corner in view
  // marked in miles (km) once the average landing spot is more than a mile (km) from the pad
  const rd = Math.hypot(M.me, M.mn) > (units === "imp" ? 1609.344 : 1000) ? "dist" : "alt",
    far = Math.hypot(Math.max(px, W - px), Math.max(py, H - py)) / k,
    rings = niceTicks(0, toDisp(far, rd), 6).filter((v) => v > 0);
  for (const v of rings) {
    c.beginPath();
    c.arc(px, py, fromDisp(v, rd) * k, 0, 7);
    c.stroke();
  }
  c.globalAlpha = 1;
  const face = (v) => css(v).split(",")[0].replace(/"/g, "");
  c.textBaseline = "middle";
  const ell = (sig, col, dash) => {
    c.save();
    c.translate(X(M.me), Y(M.mn));
    c.rotate(-M.ang);
    c.beginPath();
    c.ellipse(0, 0, Math.max(sig * M.a1 * k, 1), Math.max(sig * M.b1 * k, 1), 0, 0, 7);
    c.setLineDash(dash);
    c.strokeStyle = col;
    c.lineWidth = 1.8;
    c.stroke();
    c.restore();
  };
  // solid dots with a thin edge in the background's colour, so ones that overlap still read as separate
  c.lineWidth = 1;
  c.fillStyle = dot;
  c.strokeStyle = panel;
  for (const p of ok) {
    c.beginPath();
    c.arc(X(p.e), Y(p.n), 3.2, 0, 7);
    c.fill();
    c.stroke();
  }
  ell(MC_K68, ink, []);
  ell(MC_K95, muted, [6, 4]);
  // flights that tumbled: crosses, on top of the others
  c.lineCap = "round";
  for (const [col, wd] of [
    [panel, 4.2],
    [red, 2],
  ]) {
    c.strokeStyle = col;
    c.lineWidth = wd;
    c.beginPath();
    for (const p of bad) {
      const x = X(p.e),
        y = Y(p.n);
      c.moveTo(x - 3, y - 3);
      c.lineTo(x + 3, y + 3);
      c.moveTo(x + 3, y - 3);
      c.lineTo(x - 3, y + 3);
    }
    c.stroke();
  }
  c.lineCap = "butt";
  // the pad: a ring, so landings beside it show through; drawn last, as flights that tumble often land around it
  c.beginPath();
  c.arc(px, py, 7, 0, 7);
  c.strokeStyle = panel;
  c.lineWidth = 4.6;
  c.stroke();
  c.strokeStyle = ink;
  c.lineWidth = 2.2;
  c.stroke();
  // the rings' distances, each where it covers the fewest landings
  c.font = "600 11px " + face("--f-body") + ", sans-serif";
  c.textAlign = "center";
  const label = (t, x, y) => {
    c.lineWidth = 4;
    c.lineJoin = "round";
    c.strokeStyle = panel;
    c.strokeText(t, x, y);
    c.fillStyle = ink;
    c.fillText(t, x, y);
  };
  for (const v of rings) {
    const r = fromDisp(v, rd) * k,
      t = `${rd === "alt" && v >= 1000 ? v / 1000 + "k" : +v.toFixed(2)} ${uname(rd)}`,
      w = c.measureText(t).width / 2 + 4;
    let best = null;
    for (let i = 0; i < 24; i++) {
      const th = ((i * 15 + 45) * Math.PI) / 180,
        x = px + r * Math.cos(th),
        y = py - r * Math.sin(th);
      if (x < w || x > W - w || y < 9 || y > H - 9 || (x > W - 34 - w && y < 34)) continue;
      const hit = M.pts.filter((p) => Math.abs(X(p.e) - x) < w + 3 && Math.abs(Y(p.n) - y) < 11).length;
      if (!best || hit < best.hit) best = { hit, x, y };
    }
    if (best) label(t, best.x, best.y);
  }
  // north, in the corner
  label("N", W - 14, 26);
  c.beginPath();
  c.moveTo(W - 14, 5);
  c.lineTo(W - 9.5, 16);
  c.lineTo(W - 18.5, 16);
  c.fill();
}

/* landing ellipses: for landing points spread in two directions, an ellipse k standard deviations out holds 1 − e^(−k²/2) of them,
   so the 68% and 95% ellipses are 1.51 and 2.45 standard deviations out (not 1 and 2, which hold only 39% and 86%) */
/**
 * How many standard deviations out the 68% and 95% landing ellipses are, for points spread in two directions.
 */
export const MC_K68 = Math.sqrt(-2 * Math.log(1 - 0.68)),
  MC_K95 = Math.sqrt(-2 * Math.log(1 - 0.95));
/**
 * The farthest point of the 95% landing ellipse from the pad.
 * @param {object} M dispersion results (me, mn: mean east and north; a1, b1: the ellipse's 1σ axes; ang: its angle)
 * @returns {number} m
 */
export function mcFar95(M) {
  let f = 0;
  for (let i = 0; i < 72; i++) {
    const th = (i / 72) * 2 * Math.PI,
      ex = MC_K95 * M.a1 * Math.cos(th),
      ny = MC_K95 * M.b1 * Math.sin(th);
    f = Math.max(
      f,
      Math.hypot(
        M.me + ex * Math.cos(M.ang) - ny * Math.sin(M.ang),
        M.mn + ex * Math.sin(M.ang) + ny * Math.cos(M.ang),
      ),
    );
  }
  return f;
}
/**
 * Start-up: what this module does when the app opens (called once, in order, from main.js).
 */
export function start() {
  document.getElementById("mccancel").onclick = () => {
    mcStop = true;
  };
}

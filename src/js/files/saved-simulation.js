/**
 * A run written into the design file as a saved simulation (see the note below).
 */
import { BLD, bldSel, bldSyncMotors, setBldSel } from "../builder/builder-ui.js";
import { bldOffList } from "../builder/derive.js";
import { BLD_APP_SETTINGS, bldOvOn } from "../builder/model.js";
import { bldToOrk } from "../builder/ork-export.js";
import { bldMergeOrk, rktPartId } from "../builder/ork-merge.js";
import { bldProblems } from "../builder/ork-read.js";
import { b64ToU8, esc, jclone } from "../core/helpers.js";
import { store } from "../core/storage.js";
import { finTeEdge } from "../core/units-and-fin-edges.js";
import { boostId, D, firstId, L, motorId } from "../design/defaults.js";
import { androidSave } from "./android-save.js";
import { DESIGN_EXT, isOther, otherApp } from "./other-formats.js";
import { designToCdx } from "./rasaero-export.js";
import { recentPut, recentSaved, renderRecent, savedAs } from "./recent.js";
import { orkToRkt } from "./rocksim-export.js";
import { ORK_CFG, setSource, SOURCE, sourceReady } from "./save.js";
import { askName, askOverwrite, markClean, renderSavePanel } from "./unsaved-changes.js";
import { isAndroidApp, zipDeflate, zipStore } from "./zip.js";
import { CAL_STORE, calGet, calKey } from "../flightlog/drag-calibration.js";
import { flAll, flId, flKey, flList, flMotorName, flSaveAll, setFlNow } from "../flightlog/flight-log.js";
import { zipData, zipEntries } from "../flightlog/xlsx.js";
import { findMotor, flightBoost, flightMotor } from "../motors/clusters.js";
import { aero, cdParts } from "../physics/aerodynamics.js";
import { atmosphere, stdPressure } from "../physics/atmosphere.js";
import { nozzleEstimate, simulate } from "../physics/simulate.js";
import { isThree, stackDesign, stackDesign3 } from "../physics/staging.js";
import { BP_ORK, FIN_ORK, LAUNCH_ORK, STATE_ORK } from "../recovery/ejection-charge.js";
import { bufToB64, downloadsNS } from "../report/pdf-report.js";
import { siteCur } from "../ui/launch-sites.js";
/* ---------- a run written into the design file as a saved simulation ----------
   OpenRocket: a new <simulation> with its results summary, events and time history (OpenRocket opens it as a finished simulation).
   (A design opened from a RockSim file is saved as an .ork first; RockSim files are only read.) Runs saved from here are named "Pocket Rocket: …", so the app
   never takes them as the other program's own prediction when the file is opened again. */
/**
 * The name prefix of simulations saved from this app.
 */
const PR_SIM_TAG = "Pocket Rocket";
/* the name of the run simOrkAdd last wrote, so its launch settings can be kept with it */
let SIM_LAST_NAME = "";
/**
 * A short fingerprint of a text (32-bit FNV-1a, in hex), to tell whether a file was changed by another program.
 * @param {string} s
 * @returns {string}
 */
export function prHash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16) + ":" + s.length;
}
/**
 * What's saved in STATE_ORK inside the .ork: everything the app has for this design that the .ork itself doesn't hold.
 * @param {string} text the .ork text it's saved with
 * @param {object} [runs] each saved run's full launch settings and time, by the run's name
 * @returns {object}
 */
function prStateNow(text, runs = {}) {
  const ids = [
    motorId,
    boostId,
    firstId,
    ...[...(D.extraMotors || []), ...(D.bExtraMotors || []), ...(D.s1ExtraMotors || [])].map((x) => x && x.id),
  ];
  const motors = [...new Set(ids.filter(Boolean))].map((id) => findMotor(id)).filter((m) => m && !m.builtin);
  let flights = [],
    cal = null;
  try {
    flights = flList();
    cal = calGet();
  } catch (e) {}
  return {
    app: "Pocket Rocket Flight Lab",
    version: 2,
    text: prHash(text),
    launch: L,
    when: document.getElementById("wxwhen").value || "",
    site: siteCur || "",
    cfg: (BLD && BLD.cfg) || ORK_CFG || null,
    motorId,
    boostId,
    firstId,
    motors,
    flights,
    cal,
    notes: (BLD && BLD.notes) || null,
    overridesOff: BLD ? bldOffList() : [],
    // parts' settings the .ork has no place for: a nose cone's rounded tip
    tips: BLD
      ? BLD.stages.flatMap((st) =>
          st.parts.filter((q) => q.type === "nose" && +q.tipR > 0).map((q) => ({ id: q.id, r: +q.tipR })),
        )
      : [],
    settings:
      BLD && BLD.settings
        ? Object.fromEntries(BLD_APP_SETTINGS.filter((k) => BLD.settings[k] != null).map((k) => [k, BLD.settings[k]]))
        : null,
    runs,
  };
}
/**
 * Reads STATE_ORK (or build 256's LAUNCH_ORK) from an opened .ork, or from the copy of its extra files kept with the
 * design.
 * @param {ArrayBuffer|null} buf the file
 * @param {object[]|null} extras SOURCE.extras
 * @returns {Promise<object|null>}
 */
export async function prStateRead(buf, extras) {
  const get = async (nm) => {
    try {
      if (buf) {
        const e = zipEntries(buf).find((e) => e.name === nm);
        return e ? JSON.parse(new TextDecoder().decode(await zipData(buf, e))) : null;
      }
      const x = extras && extras.find((x) => x.name === nm);
      return x ? JSON.parse(new TextDecoder().decode(b64ToU8(x.b64))) : null;
    } catch (e) {
      return null;
    }
  };
  const s = await get(STATE_ORK);
  if (s && typeof s === "object") return s;
  const l = await get(LAUNCH_ORK);
  return l && l.launch ? { version: 1, launch: l.launch, when: l.when || "" } : null;
}
/**
 * A fresh run of the design for saving, without the file's own reference figures.
 * @returns {object} {st, out, m, mb}
 */
function simFresh() {
  const m = flightMotor(),
    mb = D.twoStage ? flightBoost() : null;
  const r = simulate(D, L, m, mb, { noRef: true });
  return { ...r, m, mb };
}
/**
 * The saved simulation's name: "Pocket Rocket: <motor>, <local date and time>", so each run saved has its own.
 * @param {object} R run
 * @returns {string}
 */
function simName(R) {
  const d = new Date(),
    p = (x) => String(x).padStart(2, "0");
  return `${PR_SIM_TAG}: ${flMotorName(R.m, R.mb)}, ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
/**
 * A number as OpenRocket writes it (NaN, exponent or 6 significant digits).
 */
const simN = (v) => {
  if (v == null || !isFinite(v)) return "NaN";
  const a = Math.abs(v);
  return a !== 0 && (a < 1e-3 || a >= 1e7) ? (+v).toExponential(3) : String(+(+v).toPrecision(6));
};
/**
 * A random version-4 UUID.
 * @returns {string}
 */
function simUuid() {
  const h = "0123456789abcdef";
  let s = "";
  for (let i = 0; i < 36; i++)
    s += i === 8 || i === 13 || i === 18 || i === 23 ? "-" : i === 14 ? "4" : h[Math.floor(Math.random() * 16)];
  return s;
}
/**
 * The run's summary figures, worked out once for both file formats.
 * @param {object} R run
 * @returns {object}
 */
function simFigures(R) {
  const { out, st } = R,
    n = out.t.length;
  const hv = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1),
      b = Math.min(n - 1, i + 1),
      dt = out.t[b] - out.t[a] || 1;
    hv.push(Math.hypot((out.drift[b] - out.drift[a]) / dt, ((out.cross[b] || 0) - (out.cross[a] || 0)) / dt));
  }
  const va = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1),
      b = Math.min(n - 1, i + 1);
    va.push((out.vel[b] - out.vel[a]) / (out.t[b] - out.t[a] || 1));
  }
  let iV = 0,
    iA = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.hypot(out.vel[i], hv[i]);
    if (v > Math.hypot(out.vel[iV], hv[iV])) iV = i;
    if ((out.acc[i] || 0) > (out.acc[iA] || 0)) iA = i;
  }
  const burn = st.staged ? (st.susTb ?? st.tb) : st.tb,
    land = st.tLand ?? out.t[n - 1];
  let gh = 0;
  for (let i = n - 1; i > 0; i--) {
    if (out.t[i] < land - 1e-9) {
      gh = Math.hypot(out.vel[i], hv[i]);
      break;
    }
  }
  return {
    n,
    hv,
    va,
    iV,
    iA,
    burn,
    land,
    gh,
    range: Math.hypot(st.drift || 0, st.driftY || 0),
    maxHV: Math.max(0, ...hv),
    maxVA: Math.max(0, ...va),
    optDelay: st.tApo != null && burn != null ? Math.max(0, st.tApo - burn) : null,
  };
}
/**
 * Adds the run to an .ork document as a finished simulation, with its summary, events and time history.
 * @param {string} xml
 * @param {object} R run
 * @param {string} cfg motor configuration id
 * @returns {string} the new XML
 */
function simOrkAdd(xml, R, cfg) {
  const doc = new DOMParser().parseFromString(xml, "application/xml"),
    root = doc.documentElement,
    ns = root.namespaceURI,
    mk = (t) => doc.createElementNS(ns, t);
  /**
   * The first child element with a tag name.
   */
  const kid = (el, t) => [...el.children].find((c) => c.tagName === t);
  let sims = kid(root, "simulations");
  if (!sims) {
    sims = mk("simulations");
    const r = kid(root, "rocket");
    root.insertBefore(sims, r ? r.nextSibling : null);
  }
  const all = [...sims.children].filter((c) => c.tagName === "simulation");
  const ref = all.find((s) => s.getElementsByTagName("configid")[0]?.textContent.trim() === cfg) || all[0];
  const { out, st } = R,
    F = simFigures(R);
  let sim, c;
  /**
   * Adds a child element with text.
   */
  const add = (p, t, v) => {
    const e = mk(t);
    if (v != null) e.textContent = String(v);
    p.appendChild(e);
    return e;
  };
  /**
   * Sets a child element's text, adding the element if it's missing.
   */
  const put = (p, t, v) => {
    const e = kid(p, t) || add(p, t);
    e.textContent = String(v);
    return e;
  };
  if (ref) {
    // the file's simulation for this configuration, with the run's own launch conditions
    sim = ref.cloneNode(true);
    [...sim.children]
      .filter((c) => c.tagName === "flightdata" || c.tagName === "name")
      .forEach((c) => sim.removeChild(c));
    c = kid(sim, "conditions") || add(sim, "conditions");
  } else {
    sim = mk("simulation");
    add(sim, "simulator", "RK4Simulator");
    add(sim, "calculator", "BarrowmanCalculator");
    c = add(sim, "conditions");
    if (cfg) add(c, "configid", cfg);
  }
  {
    const dir = simN(((L.windDir || 0) * Math.PI) / 180);
    put(c, "launchrodlength", simN(L.rail));
    put(c, "launchintowind", L.railMode !== "fixed" ? "true" : "false");
    put(c, "launchrodangle", simN(L.angle));
    put(c, "launchroddirection", simN(L.railDir ?? 90));
    put(c, "windaverage", simN(L.wind));
    put(c, "windturbulence", simN(L.turb || 0));
    put(c, "winddirection", dir);
    [...c.children].filter((e) => e.tagName === "wind").forEach((e) => c.removeChild(e));
    const w = add(c, "wind");
    w.setAttribute("model", "average");
    add(w, "speed", simN(L.wind));
    add(w, "direction", dir);
    add(w, "standarddeviation", simN(L.wind * (L.turb || 0)));
    put(c, "windmodeltype", "Average");
    put(c, "launchaltitude", simN(L.elev));
    put(c, "launchlatitude", simN(L.lat ?? 40));
    put(c, "launchlongitude", simN(L.lon ?? 0));
    if (!kid(c, "geodeticmethod")) add(c, "geodeticmethod", "flat");
    [...c.children].filter((e) => e.tagName === "atmosphere").forEach((e) => c.removeChild(e));
    const at = add(c, "atmosphere");
    at.setAttribute("model", "extendedisa");
    add(at, "basetemperature", simN(L.tempC + 273.15));
    add(at, "basepressure", simN(stdPressure(L.elev)));
    if (!kid(c, "timestep")) add(c, "timestep", "0.05");
    if (!kid(c, "maxtime")) add(c, "maxtime", "1200");
  }
  sim.setAttribute("status", "uptodate");
  const nm = mk("name");
  nm.textContent = SIM_LAST_NAME = simName(R);
  sim.insertBefore(nm, sim.firstChild);
  const fd = mk("flightdata"),
    A = (k, v) => fd.setAttribute(k, simN(v));
  A("maxaltitude", st.maxAlt);
  A("maxvelocity", Math.hypot(out.vel[F.iV], F.hv[F.iV]));
  A("maxacceleration", st.maxAcc);
  A("maxmach", st.maxMach);
  A("timetoapogee", st.tApo);
  A("flighttime", F.land);
  A("groundhitvelocity", F.gh);
  A("launchrodvelocity", st.offRail);
  A("deploymentvelocity", st.vDeploy);
  A("optimumdelay", F.optDelay);
  const br = mk("databranch");
  br.setAttribute("name", "Sustainer");
  br.setAttribute(
    "types",
    "Time,Altitude,Vertical velocity,Vertical acceleration,Total velocity,Lateral distance,Lateral velocity,Thrust",
  );
  const ev = [
    [0, "launch"],
    [0, "ignition"],
    [st.offRailT, "launchrod"],
    [F.burn, "burnout"],
    [st.tApo, "apogee"],
    [st.tEject, "ejectioncharge"],
    [st.tDeploy, "recoverydevicedeployment"],
    [st.tMain != null && st.tMain !== st.tDeploy ? st.tMain : null, "recoverydevicedeployment"],
    [st.landed ? F.land : null, "groundhit"],
    [out.t[F.n - 1], "simulationend"],
  ];
  for (const [t, ty] of ev) {
    if (t == null || !isFinite(t)) continue;
    const e = mk("event");
    e.setAttribute("time", simN(t));
    e.setAttribute("type", ty);
    e.setAttribute("id", simUuid());
    br.appendChild(e);
  }
  const step = Math.max(1, Math.ceil(F.n / 800));
  for (let i = 0; i < F.n; i += step) {
    const dp = mk("datapoint");
    const lat = Math.hypot(out.drift[i], out.cross[i] || 0);
    dp.textContent = [
      out.t[i],
      Math.max(0, out.alt[i]),
      out.vel[i],
      F.va[i],
      Math.hypot(out.vel[i], F.hv[i]),
      lat,
      F.hv[i],
      out.thrust[i] || 0,
    ]
      .map(simN)
      .join(",");
    br.appendChild(dp);
  }
  fd.appendChild(br);
  sim.appendChild(fd);
  sims.appendChild(sim);
  return new XMLSerializer().serializeToString(doc);
}
/**
 * After a save to a new file, moves the design's flight log and drag calibration to it (a saved copy takes copies of
 * them).
 * @param {string} oldFl the flight log key before
 * @param {string} oldCal the calibration key before
 * @param {boolean} move move them (a copy gets copies)
 */
function prCarryLog(oldFl, oldCal, move) {
  const nf = flKey(),
    nc = calKey();
  if (oldFl && nf !== oldFl) {
    const all = flAll(),
      e = all[oldFl];
    if (e && e.flights && e.flights.length) {
      const cur = all[nf] || { name: e.name, file: "", flights: [] };
      for (const f of e.flights)
        if (!cur.flights.some((x) => x.id === f.id)) cur.flights.push(move ? f : { ...f, id: flId() });
      cur.file = (SOURCE && SOURCE.name) || cur.file;
      all[nf] = cur;
      if (move) delete all[oldFl];
      flSaveAll(all);
      setFlNow({});
    }
  }
  if (nc !== oldCal) {
    const m = store.get(CAL_STORE, {});
    if (m[oldCal] && !m[nc]) {
      m[nc] = m[oldCal];
      if (move) delete m[oldCal];
      store.set(CAL_STORE, m);
    }
  }
}
/** The makers' names as RockSim's engine list has them (its Manufacturer filter), by this app's brand. */
const RKT_MFG = {
  AeroTech: "Aerotech",
  Cesaroni: "Cesaroni Technology Inc.",
  Estes: "Estes",
  Quest: "Quest",
  Loki: "Loki Research",
  AMW: "Animal Motor Works",
  Apogee: "Apogee",
};
/**
 * What a RockSim file of the open design needs beside its parts (see orkToRkt): the fixed drag coefficients, the
 * launch guide and a simulation with each stage's motor and the launch conditions.
 * @returns {object}
 */
export function rktExportInfo() {
  // a fixed Cd for each airframe that flies. RockSim has one switch for all of them, so where only some are fixed
  // here, the others get this app's own figure at Mach 0.3
  const St = BLD.settings,
    keys = ["cdOverride", "cdOverride2", "cdOverride3"],
    frames = [D, D.twoStage ? stackDesign(D) : null, isThree(D) ? stackDesign3(D) : null],
    on = keys.map((k, i) => !!frames[i] && bldOvOn(St, k) && St[k] > 0),
    atm = atmosphere(L, 0),
    own = (Dx) => cdParts(aero({ ...Dx, cdCurve: null, cdOverride: 0 }), 0.3 * atm.a, atm).cd,
    cd = on.some(Boolean) ? frames.map((Dx, i) => (!Dx ? 0 : on[i] ? St[keys[i]] : own(Dx))) : null;
  const eng = (m, o, extras) => {
    const one = (mo, n, d, ej) => ({
      // RockSim lists a motor under its full designation (H148R, not H148), without ThrustCurve's "HP-" in
      // front or "/L" after it (G79W, not G79W/L; I140W, not HP-I140W)
      code: String(mo.name || mo.cn || "")
        .replace(/^HP-/i, "")
        .replace(/\/L$/i, ""),
      mfg: RKT_MFG[mo.brand] || mo.brand || mo.mfr || "",
      dia: mo.dia,
      count: n,
      ignDelay: (o.ign || 0) + (d || 0),
      // RockSim's ejection delay fires the motor's charge: on a booster that is what separates the stage above
      // it (RockSim will not stage without one), on the top stage the recovery charge; below zero is plugged
      ejDelay: !o.top ? 0 : D.deployMode === "motor" ? (ej ?? -1) : -1,
      overhang: o.overhang || 0,
    });
    return [
      ...(m && !o.off ? [one(m, 1, o.d, D.ejDelay)] : []),
      // the rest of a cluster, and the side boosters' motors
      ...(extras || []).filter((e) => e && findMotor(e.id)).map((e) => one(findMotor(e.id), e.n || 1, e.d, e.ej)),
    ];
  };
  const m = findMotor(motorId),
    mb = D.twoStage ? findMotor(boostId) : null,
    m1 = isThree(D) ? findMotor(firstId) : null;
  return {
    cd,
    cdMixed: on.some(Boolean) && frames.some((Dx, i) => Dx && !on[i]),
    rail: L.rail,
    sim: {
      name: "Pocket Rocket Flight Lab",
      angle: L.angle,
      wind: L.wind,
      elev: L.elev,
      tempC: L.tempC,
      lat: L.lat,
      humidity: L.humidity > 0 ? L.humidity : 0.5,
      pressure: L.pressure,
      turb: L.turb,
      engines: [
        eng(
          m,
          { top: true, ign: D.twoStage ? D.stageDelay : 0, overhang: D.motorOverhang, off: D.mainOff, d: D.mainDelay },
          D.extraMotors,
        ),
        eng(
          mb,
          {
            ign: isThree(D) ? D.midDelay : 0,
            overhang: D.bMotorOverhang ?? D.motorOverhang,
            off: D.bMainOff,
            d: D.bMainDelay,
          },
          D.bExtraMotors,
        ),
        eng(m1, { overhang: D.s1 ? (D.s1.bMotorOverhang ?? D.motorOverhang) : 0 }, D.s1ExtraMotors),
      ],
    },
  };
}
/**
 * Export: the open design as a file for another program (OpenRocket, RASAero II or RockSim) under the name given. The
 * open design and its own file are left as they are. Says what the format could not hold.
 * @param {string} fmt "ork", "cdx1" or "rkt"
 * @param {string} nm file name, without its ending
 * @returns {Promise<boolean>} true if saved
 */
export async function exportDesign(fmt, nm) {
  const msg = document.getElementById("savemsg");
  msg.innerHTML = "";
  if (!downloadsNS || !BLD) {
    msg.textContent = "Saving files isn’t available in this view.";
    return false;
  }
  // an OpenRocket file is the app's own save, written as a new file that doesn't become the open one
  if (fmt === "ork") return saveDesignFile(true, { exportName: nm });
  const probs = bldProblems(BLD);
  if (probs.length) {
    msg.innerHTML = `<div class="report err"><b>Fix these before exporting:</b><ul>${probs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
    return false;
  }
  const app = fmt === "rkt" ? "RockSim" : "RASAero II";
  try {
    bldSyncMotors();
    let out;
    if (fmt === "rkt") out = orkToRkt(bldToOrk(BLD, L), rktExportInfo());
    else {
      const noz = (m) => (m ? 2 * Math.sqrt(nozzleEstimate(m) / Math.PI) : 0),
        m = flightMotor(),
        mb = D.twoStage ? flightBoost() : null;
      out = designToCdx(D, L, { name: BLD.name, motor: m, boost: mb, nozzle: noz(m), boostNozzle: noz(mb) });
    }
    const fname =
        (String(nm || "rocket")
          .replace(DESIGN_EXT, "")
          .replace(/[\\/:*?"<>|]+/g, "-")
          .trim() || "rocket") + (fmt === "rkt" ? ".rkt" : ".CDX1"),
      bytes = new TextEncoder().encode(out.text),
      // the web viewer can only hand out common file types, so the file comes wrapped in a .zip there
      wrap = !isAndroidApp() && !(downloadsNS && downloadsNS.browser),
      data = wrap ? zipStore([{ name: fname, data: bytes }]) : bytes,
      saveName = wrap ? fname + ".zip" : fname;
    const res = await downloadsNS.save({
      filename: saveName,
      data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    });
    const done = res.status === "saved" || res.status === "delivered";
    msg.innerHTML =
      `<div class="report"><b>${done ? `Exported ${esc(fname)}` : `${esc(fname)}: choose where to save it`}</b> for ${app}.` +
      `${wrap ? ` It’s inside ${esc(saveName)}: unzip it to get the ${app} file.` : ""} The design open here is unchanged.` +
      `<ul>${out.notes.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
    return done;
  } catch (e) {
    msg.innerHTML =
      e && e.code === "declined"
        ? "Export cancelled."
        : `<div class="report err">Couldn’t make the ${app} file: ${esc(e && e.message ? e.message : "something went wrong.")}</div>`;
    return false;
  }
}
/**
 * Save changes / Save as / Save a copy: writes the design into its file, a new .ork or a copy, with the run
 * as a saved simulation, and reports what was saved.
 * @param {boolean} asNew save as a new .ork
 * @param {{name:string, copyName:string, exportName:string}} [opts] the name for a first save, for a copy, or (with
 *   asNew) for an export, which leaves the open design and its file as they are
 * @returns {Promise<boolean>} true if saved
 */
export async function saveDesignFile(asNew, opts = {}) {
  // the first Save changes of a new design, or of a design opened from a RockSim file: it becomes an .ork file
  // (under the name just given, or the file's own name), and later saves go into it. A RockSim or RASAero file is only
  // ever read.
  const fromRkt = !asNew && isOther(SOURCE) && !opts.copyName;
  const first = !asNew && ((!SOURCE && !!opts.name) || fromRkt);
  // Save a copy: the open file's design under a new name, in the same format; the copy is what's open afterwards
  const copy = !asNew && SOURCE && opts.copyName ? String(opts.copyName) : null;
  const clean = (nm) =>
    String(nm || "rocket")
      .replace(DESIGN_EXT, "")
      .replace(/[\\/:*?"<>|]+/g, "-")
      .trim() || "rocket";
  const msg = document.getElementById("savemsg"),
    btn = document.getElementById("savefile");
  msg.innerHTML = "";
  if (!downloadsNS) {
    msg.textContent = "Saving files isn’t available in this view.";
    return false;
  }
  await sourceReady;
  const probs = bldProblems(BLD);
  if (probs.length) {
    msg.innerHTML = `<div class="report err"><b>Fix these before saving:</b><ul>${probs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
    return false;
  }
  bldSyncMotors();
  // over an OpenRocket file: rebuild its rocket from the parts and keep the rest of the file; anything else becomes a new .ork
  if (BLD)
    for (const st of BLD.stages) {
      const fix = (o) => {
        const m = /^rkt:(\d+)$/.exec(o.id || "");
        if (m) {
          if (bldSel === o.id) setBldSel(rktPartId(+m[1]));
          o.id = rktPartId(+m[1]);
        }
      };
      fix(st);
      (st.parts || []).forEach(fix);
    }
  const into = !asNew && SOURCE && SOURCE.format === "ork";
  let text, fname;
  try {
    const fresh = bldToOrk(BLD, L);
    if (into) {
      const RB = SOURCE.resetTo || SOURCE.base || {};
      let baseXml = null;
      try {
        if (RB.M) baseXml = bldToOrk(jclone(RB.M), RB.L);
      } catch (_) {
        baseXml = null;
      }
      text = bldMergeOrk(SOURCE.text, fresh, BLD.cfg, baseXml);
      fname = copy
        ? clean(copy) + ".ork"
        : /\.ork$/i.test(SOURCE.name)
          ? SOURCE.name
          : SOURCE.name.replace(/\.[^.]*$/, "") + ".ork";
    } else {
      text = fresh;
      fname = copy
        ? clean(copy) + ".ork"
        : fromRkt
          ? clean(opts.name || SOURCE.name) + ".ork"
          : clean(opts.exportName || (first ? opts.name : BLD.name)) + ".ork";
    }
  } catch (e) {
    msg.innerHTML = `<div class="report err">${esc(e.message || String(e))}</div>`;
    return false;
  }
  // the run's results go into the file when asked for (Save this run)
  let simNote = "",
    newRun = "";
  {
    // a stand-in motor (the file's own isn't on this device) isn't written to the file, so its run can't be either
    const H = BLD.hold || [],
      held =
        (H[0] != null && H[0] === motorId) ||
        (D.twoStage && H[1] != null && H[1] === boostId) ||
        (isThree(D) && H[2] != null && H[2] === firstId);
    if (held && opts.addSim)
      simNote =
        " This run flew a stand-in motor because the file’s own motor isn’t on this device, so it wasn’t saved as a simulation.";
    else if (!held && opts.addSim) {
      let R = null;
      try {
        R = simFresh();
      } catch (e) {
        R = null;
      }
      if (!R || R.st.error || !R.out.t.length) {
        if (opts.addSim) simNote = " This run doesn’t fly normally, so it wasn’t saved as a simulation.";
      } else if (opts.addSim) {
        try {
          text = simOrkAdd(text, R, BLD.cfg);
          newRun = SIM_LAST_NAME;
          simNote = " This run was added to its simulations.";
        } catch (e) {
          simNote = " This run couldn’t be added to its simulations.";
        }
      }
    }
  }
  window.prLastSimNote = simNote;
  // the file keeps its name on Save changes, whatever the rocket is called (a new file name comes only from Save a copy)
  text = text
    .replace(/<crosssection>(beveled|doublewedge)<\/crosssection>/g, "<crosssection>airfoil</crosssection>")
    .replace(/<prflbevel(le|te)>[^<]*<\/prflbevel(le|te)>/g, "")
    .replace(/<prfltrailingedge>[^<]*<\/prfltrailingedge>/g, "");
  const bytes = new TextEncoder().encode(text);
  const extras = into
    ? (SOURCE.extras || [])
        .filter((x) => x.name !== BP_ORK && x.name !== LAUNCH_ORK && x.name !== STATE_ORK)
        .map((x) => ({ name: x.name, data: b64ToU8(x.b64) }))
    : [];
  // everything else rides along in its own file too: every launch setting (OpenRocket's simulation holds only some of
  // them), the Get weather date, the motor configuration and motors chosen, uploaded motors the design flies (so the file
  // opens on another device), and the flight log and drag calibration
  // runs saved before keep their settings; a run saved now adds its own (OpenRocket's simulation holds only some of them)
  const before = into ? await prStateRead(null, SOURCE.extras) : null,
    runs = { ...((before && before.runs) || {}) };
  for (const k of Object.keys(runs))
    if (!text.includes(`<name>${k.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</name>`))
      delete runs[k];
  if (newRun)
    runs[newRun] = {
      launch: jclone(L),
      when: document.getElementById("wxwhen").value || "",
      site: siteCur || "",
      at: new Date().toISOString(),
    };
  extras.push({ name: STATE_ORK, data: new TextEncoder().encode(JSON.stringify(prStateNow(text, runs))) });
  // the ejection charge settings ride along in their own file inside the .ork; OpenRocket ignores it
  {
    const fe = {},
      fb = {},
      ft = {};
    if (BLD)
      for (const st of BLD.stages)
        for (const pp of st.parts || [])
          for (const k of pp.kids || []) {
            if (k.type === "fins" && k.id && !["square", "rounded", "airfoil"].includes(k.edge || "square"))
              fe[k.id] = k.edge;
            // bevel lengths of beveled fins and the leading-edge radius of sharp ones (OpenRocket's format has no place
            // for them)
            const ler = (k.edge === "beveled" || k.edge === "doublewedge") && +k.ler > 0 ? +k.ler : 0;
            if (
              k.type === "fins" &&
              k.id &&
              (((k.edge === "beveled" || k.edgeTE === "sharp") && (+k.bevLE > 0 || +k.bevTE > 0)) || ler > 0)
            )
              fb[k.id] = { le: +k.bevLE || 0, te: +k.bevTE || 0, ...(ler > 0 ? { ler } : {}) };
            // a trailing edge set apart from the section (OpenRocket's format has one edge type for the whole fin)
            if (k.type === "fins" && k.id && finTeEdge(k.edgeTE)) ft[k.id] = k.edgeTE;
          }
    const i = extras.findIndex((x) => x.name === FIN_ORK);
    if (i >= 0) extras.splice(i, 1);
    if (Object.keys(fe).length || Object.keys(fb).length || Object.keys(ft).length)
      extras.push({
        name: FIN_ORK,
        data: new TextEncoder().encode(
          JSON.stringify({
            app: "Pocket Rocket Flight Lab",
            version: 1,
            finEdges: fe,
            ...(Object.keys(fb).length ? { finBevels: fb } : {}),
            ...(Object.keys(ft).length ? { finTrailingEdges: ft } : {}),
          }),
        ),
      });
  }
  {
    const bp = BLD && BLD.bp;
    if (bp && (Object.keys(bp.comps || {}).length || Object.keys(bp.splits || {}).length))
      extras.push({
        name: BP_ORK,
        data: new TextEncoder().encode(
          JSON.stringify({
            app: "Pocket Rocket Flight Lab",
            version: 1,
            comps: bp.comps || {},
            splits: bp.splits || {},
          }),
        ),
      });
  }
  // compressed, as OpenRocket writes it (a run's time history makes a stored file several times larger)
  const fileBytes = await zipDeflate([{ name: "rocket.ork", data: bytes }, ...extras]);
  // the web viewer can only hand out common file types, so the design comes wrapped in a .zip there
  const wrap = !isAndroidApp() && !(downloadsNS && downloadsNS.browser);
  const saveName = wrap ? fname + ".zip" : fname,
    data = wrap ? zipStore([{ name: fname, data: fileBytes }]) : fileBytes;
  btn.disabled = true;
  let ok = false;
  try {
    // in the Android app, Save changes writes straight over the .ork file that was opened
    let res = null,
      over = false;
    if (into && !copy && isAndroidApp() && window.PocketRocketApp.saveToSource) {
      try {
        over = !!window.PocketRocketApp.saveToSource(bufToB64(fileBytes));
      } catch (_) {
        over = false;
      }
    }
    if (over) res = { status: "delivered" };
    else if (into && !copy && isAndroidApp() && window.PocketRocketApp.saveToSource) {
      // the open file couldn't be written over: no new file is made without asking
      msg.textContent = "Not saved.";
      const name = SOURCE.name;
      setTimeout(async () => {
        if ((await askOverwrite(name, true)) === "copy") askName("copy", opts.addSim ? { addSim: true } : {});
      }, 0);
      return false;
    }
    // on Android the new file is remembered once it's written, so later saves go straight into it
    else if ((first || copy) && isAndroidApp() && window.PocketRocketApp.saveFileAsSource) {
      res = await androidSave((A) => A.saveFileAsSource(saveName, bufToB64(data)));
      window.PocketRocketApp.useSource(res.uri);
    } else {
      res = await downloadsNS.save({
        filename: saveName,
        data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
      });
      if (res.status === "saved" && !isAndroidApp()) prToast("File saved.");
    }
    if (res.status === "saved" || res.status === "delivered") {
      ok = true;
      // the flight log and drag calibration follow the design to its new file
      const oldFl = typeof flKey === "function" ? flKey() : null,
        oldCal = calKey();
      if (first)
        setSource({
          name: fname,
          format: "ork",
          text,
          extras: [],
          base: { D: jclone(D), L: jclone(L), motorId, boostId, firstId, M: jclone(BLD) },
        });
      else if (!asNew && SOURCE) {
        // from now on the design is that .ork file: later saves merge into it, and Reset returns to it
        setSource({
          ...SOURCE,
          name: fname,
          format: "ork",
          text,
          resetTo: { D: jclone(D), L: jclone(L), motorId, boostId, firstId, M: jclone(BLD) },
          ...(copy ? { recentId: null } : {}),
        });
      }
      try {
        prCarryLog(oldFl, oldCal, !copy);
      } catch (_) {}
      if (!opts.exportName && (!asNew || !SOURCE)) markClean();
      // a copy gets its own entry in the recent files; the original's entry stays
      if (copy) {
        const id = "name:" + fname;
        await recentPut({
          id,
          name: fname,
          uri: "",
          rocket: D.name || "",
          when: Date.now(),
          data: fileBytes.buffer.slice(fileBytes.byteOffset, fileBytes.byteOffset + fileBytes.byteLength),
        });
        if (SOURCE && SOURCE.recentId == null) setSource({ ...SOURCE, recentId: id });
        renderRecent();
      } else if (!asNew && SOURCE) await recentSaved(fileBytes, fname);
      if (first || copy) await savedAs(res.uri);
    }
    const what = fromRkt
      ? `Saved as ${fname}, an OpenRocket file. The original ${otherApp(SOURCE).ext} file isn’t changed; from now on, Save changes updates ${fname}.`
      : first
        ? `Saved ${fname}. From now on, Save changes updates this file.`
        : copy
          ? `Saved a copy as ${fname}. You’re now working on the copy: Save changes updates ${fname}, and the original file isn’t changed.`
          : over
            ? `Saved your changes over ${fname}.`
            : into
              ? `Saved your changes to ${fname}.`
              : opts.exportName
                ? `Exported ${fname} for OpenRocket. The design open here is unchanged.`
                : `Saved ${fname}.`;
    const how =
      (wrap ? ` It’s inside ${saveName}: unzip it to get the OpenRocket file.` : "") +
      (res.status === "saved" || res.status === "delivered" ? simNote : "");
    msg.innerHTML = `<div class="report"><b>${esc(res.status === "saved" || res.status === "delivered" ? what : "Choose where to save the file.")}</b>${esc(how)}${into && ok ? `<div class="note" style="margin-top:6px">The file’s part colors, notes, other motor configurations and simulations were kept; ${/added/.test(simNote) ? "its other simulations are" : "its simulations are"} marked out of date.</div>` : ""}</div>`;
  } catch (e) {
    const c = e && e.code;
    msg.textContent =
      c === "declined"
        ? "Save cancelled."
        : c === "rate_limited"
          ? "A save prompt is already open. Finish it, then try again."
          : c === "unavailable" || c === "not_granted" || c === "capability_disabled" || c === "capability_removed"
            ? "Saving files isn’t available in this view."
            : `Couldn’t save the file${e && e.message ? ": " + e.message : "."}`;
  } finally {
    btn.disabled = false;
  }
  renderSavePanel();
  return ok;
}
/**
 * Start-up: what this module does when the app opens (called once, in order, from main.js).
 */
export function start() {
  // Save this run: the last run written into the design file as a saved simulation
  document.getElementById("simsave").onclick = async () => {
    if (!SOURCE) {
      prToast("Save the design to a file first (Rocket tab), then runs can be saved into it.");
      return;
    }
    // an .ork file in the Android app is written over in place: ask first, or save a copy with the run in it
    if (SOURCE.format === "ork" && isAndroidApp()) {
      const a = await askOverwrite(SOURCE.name);
      if (!a) return;
      if (a === "copy") {
        askName("copy", { addSim: true });
        return;
      }
    }
    const b = document.getElementById("simsave");
    b.disabled = true;
    try {
      const ok = await saveDesignFile(false, { addSim: true });
      const t = (document.getElementById("savemsg").textContent || "").trim();
      const sn = (window.prLastSimNote || "").trim();
      prToast(ok && /added/.test(sn) ? `Saved this run into ${SOURCE.name}.` : ok && sn ? sn : t || "Not saved.");
    } finally {
      b.disabled = !SOURCE;
    }
  };
}

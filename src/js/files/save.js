/**
 * The save-message pop-up, the open design's source file (SOURCE) and chosen motor configuration (ORK_CFG), and which
 * settings count as changes to the design file.
 */
import { bigGet, bigPut, keepItem, store } from "../core/storage.js";
import { renderSavePanel } from "./unsaved-changes.js";
import { applyCal } from "../flightlog/drag-calibration.js";
import { cfgRender } from "../ui/motor-delay.js";
/* ---------- centered pop-up for save messages (the Android app calls this too) ---------- */
let prToastT = null;
/* ---------- save the design back to its .ork / .rkt file ---------- */
/**
 * The file the open design came from: its name, format, text, extra zip entries and the design as opened (base),
 * used to save changes back into it. Kept on the device; null for a design not opened from a file.
 */
export var SOURCE = null;
/* the motor configuration of an OpenRocket file to fly (configid), when the file has several: chosen on the Motor tab.
   null takes the one the file's own simulation used, or its default. */
export var ORK_CFG = null;
/* the stored run (simulation) chosen when the file was opened, as its index among the file's simulations: its motor
   configuration, launch conditions and results are used. Only set while the file is read. */
export var ORK_SIM = null;
// this rocket's drag calibration, if it has one
/**
 * Resolves once SOURCE is whole: at once, unless a design file too big for localStorage is still being read back.
 */
export let sourceReady = Promise.resolve();
/**
 * Sets SOURCE and keeps it on the device. A file too big for localStorage is kept in IndexedDB, with a short entry in
 * localStorage (big: which one) that says so.
 * @param {object|null} s
 */
export function setSource(s) {
  SOURCE = s;
  const short = (x, big) => JSON.stringify({ ...x, text: "", extras: [], big });
  try {
    if (!s) keepItem("rfs-source", null);
    else if (s.big)
      keepItem("rfs-source", short(s, s.big)); // still being read back
    else keepItem("rfs-source", JSON.stringify(s));
  } catch (e) {
    try {
      const big = `${Date.now()}-${Math.random()}`;
      keepItem("rfs-source", short(s, big));
      bigPut("source", { ...s, big }).catch(() => {});
    } catch (_) {
      try {
        keepItem("rfs-source", null);
      } catch (__) {}
    }
  }
}
/**
 * Reads back the open design's file as it was kept: at once, or from IndexedDB when it was too big for localStorage.
 */
function readSource() {
  SOURCE = store.get("rfs-source", null);
  if (!SOURCE || !SOURCE.big) return;
  const big = SOURCE.big;
  sourceReady = bigGet("source").then((s) => {
    if (!SOURCE || SOURCE.big !== big) return; // another design was opened meanwhile
    if (s && s.big === big) {
      SOURCE = { ...s, recentId: SOURCE.recentId, base: SOURCE.base || s.base };
      delete SOURCE.big;
    } else {
      setSource(null);
      prToast("The file this rocket came from couldn’t be read back. Saving makes a new file.");
    }
    renderSavePanel();
    cfgRender();
  });
}
/**
 * Design keys that are derived or file-only, so a difference in them isn't a change.
 */
export const SAVE_IGNORE = new Set([
  "dragScale",
  "mountDia",
  "bMountDia",
  "finPts",
  "bFinPts",
  "finPar",
  "bFinPar",
  "inertiaMass",
  "inertiaSource",
  "bInertiaMass",
  "bInertiaSource",
  "segments",
  "bSegments",
  "transitions",
  "orkApogee",
  "orkMotor",
  "refSource",
  "finFinish",
  "bFinFinish",
]);
/**
 * Range settings, which only feed the RSO Checklist (changing them keeps the results).
 */
export const RANGE_KEYS = [
  "waiver",
  "waiverRef",
  "recRadius",
  "cert",
  "flightType",
  "railType",
  "ceiling",
  "cloudLow",
  "cloudMid",
  "cloudHigh",
  "cloudProf",
  "vis",
  "precip",
  "dewC",
]; // read live by the RSO Checklist: changing them doesn't change the flight
/**
 * Launch keys a change in which isn't a change to the design file: the file now keeps every launch setting (STATE_ORK),
 * so only the note of whether the weather was fetched.
 */
export const SAVE_NOT = { common: ["wxSet"], ork: [] };

/**
 * Sets ORK_CFG (for other modules: an imported binding can't be assigned).
 * @param {*} v
 */
export function setORK_CFG(v) {
  return (ORK_CFG = v);
}
/**
 * Sets ORK_SIM (for other modules: an imported binding can't be assigned).
 * @param {*} v
 */
export function setORK_SIM(v) {
  return (ORK_SIM = v);
}
/**
 * Start-up: what this module does when the app opens (called once, in order, from main.js).
 */
export function start() {
  /**
   * Shows a short message in the centered pop-up for about two seconds. The Android app calls this too.
   * @param {string} msg
   * @returns {boolean} false if the page has no pop-up element
   */
  window.prToast = (msg) => {
    const el = document.getElementById("prtoast");
    if (!el) return false;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(prToastT);
    prToastT = setTimeout(() => el.classList.remove("show"), 2200);
    return true;
  };
  readSource();
  applyCal();
}

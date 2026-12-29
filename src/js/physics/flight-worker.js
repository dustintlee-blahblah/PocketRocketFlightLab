/**
 * The background worker's script: flies the flights the page sends it, on a processor core of its own. build.js bundles
 * it with the flight simulation it needs and puts it in the page as text; flight-pool.js starts it. It has no page, no
 * settings and no motor list, so everything a flight needs comes in the messages.
 */
import { lendMotors } from "../motors/clusters.js";
import { simulate } from "./simulate.js";

let motors = null; // what stays the same from flight to flight: the stages' motors
self.onmessage = (e) => {
  const q = e.data;
  if (q.motors) {
    motors = q.motors;
    lendMotors(motors.extra);
    return;
  }
  const { D, L } = q.job;
  self.postMessage({
    i: q.i,
    st: flightFigures(simulate(D, L, motors.m, motors.mb, { noRef: true, noDrop: true, mb1: motors.mb1 }).st),
  });
};
/**
 * The part of a flight's summary the dispersion run uses (the whole of it needn't be copied back to the page).
 * @param {object} st simulate()'s st
 * @returns {object}
 */
function flightFigures(st) {
  return {
    drift: st.drift,
    driftY: st.driftY,
    maxAlt: st.maxAlt,
    landed: st.landed,
    tumble: !!st.tumble,
    minMargin: st.minMargin ? { cal: st.minMargin.cal } : null,
  };
}
self.postMessage({ ready: true });

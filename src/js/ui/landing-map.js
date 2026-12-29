/**
 * The dispersion run on the Results tab: its figures, and the landing map (also drawn in the PDF report).
 */
import { L, series, units } from "../design/defaults.js";
import { lastMC, MC_K68, MC_K95, mcBearing, mcBusy, renderApoTol } from "../physics/monte-carlo.js";
import { css, drawChart, niceTicks } from "./charts.js";
import { bigDist, compass, lastSim } from "./results.js";
import { renderRSO } from "./rso-checklist.js";
import { fmt, fromDisp, speedAlso, toDisp, uname } from "./units.js";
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
    tile(
      M.tumbles && !M.apoAll ? "Apogee, average of normal flights" : "Apogee, average",
      fmt(M.am, "alt"),
      `${uname("alt")} ± ${fmt(M.as, "alt")}`,
    ) +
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
    `The map is under Landing dispersion on the Flight Performance chart above. Its inner ellipse is drawn to hold 68% of landings and the outer one 95% (in this run, ${Math.round(M.in68 * 100)}% and ${Math.round(M.in95 * 100)}% of the ${M.n} landings fell inside them).${M.tumbles && !M.apoAll ? " The apogees leave out the flights that tumbled." : ""} It's seen from above with north up; the ring where the lines cross is the pad${M.tumbles ? ", and a red cross is a flight that tumbled" : ""}. Varied: wind speed ±${Math.round((L.mcWind || 0) * 100)}%, wind direction ±${L.mcDir || 0}°, impulse ±${+((L.mcImp || 0) * 100).toFixed(1)}%, weight ±${+((L.mcMass || 0) * 100).toFixed(1)}%, balance ±${+((L.mcBal || 0) * 100).toFixed(1)}% of length, drag ±${Math.round((L.mcCd || 0) * 100)}%, rail angle ±${L.mcAngle || 0}° each way, thrust misalignment ${L.mcMis || 0}° (1σ).`;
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
  const color = {
      ink: css("--ink"),
      muted: css("--muted"),
      panel: css("--panel"),
      dot: css("--land"),
      red: css("--tumble"),
    },
    { ink, muted, dot, red } = color,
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
  drawMCMap(c, W, H, M, color);
}
/**
 * Draw the landing map of a dispersion run in the colors given.
 * @param {CanvasRenderingContext2D} c
 * @param {number} W width
 * @param {number} H height
 * @param {object} M dispersion results (lastMC)
 * @param {{ink:string, muted:string, panel:string, dot:string, red:string}} color
 */
export function drawMCMap(c, W, H, M, { ink, muted, panel, dot, red }) {
  const ok = M.pts.filter((p) => !p.tumble),
    bad = M.pts.filter((p) => p.tumble);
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

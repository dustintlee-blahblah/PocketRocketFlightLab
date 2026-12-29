/**
 * What the app shows when it opens: the rocket left open last time, with its parts, and the screens drawn for it.
 */
import { BLD, BLD_ROOT, bldRender, bldSave, setBLD, setBldSel } from "../builder/builder-ui.js";
import { bldDerive } from "../builder/derive.js";
import { bldDefault } from "../builder/model.js";
import { bldFromOrk } from "../builder/ork-read.js";
import { jclone } from "./helpers.js";
import { D, units } from "../design/defaults.js";
import { parseOrk } from "../files/openrocket-import.js";
import { isOther, parseOther } from "../files/other-formats.js";
import { setSource, SOURCE } from "../files/save.js";
import { noteReopened, snapUpdate } from "../files/unsaved-changes.js";
import { drawProfile, renderSeries } from "../ui/charts.js";
import { setUnits } from "../ui/events.js";
import { renderForms } from "../ui/forms.js";
import { renderDragTable } from "../ui/state.js";
/**
 * Start-up: what this module does when the app opens (called once, in order, from main.js: after every module it draws).
 */
export function start() {
  // the parts list behind the Rocket tab: kept between visits; rebuilt from the open file when an older version saved none
  (function initBuilder() {
    try {
      setBLD(JSON.parse(localStorage.getItem("rfs-builder") || "null"));
    } catch (e) {
      setBLD(null);
    }
    if (!(BLD && BLD.stages && BLD.stages.length && BLD.settings)) {
      setBLD(null);
      if (SOURCE && SOURCE.text) {
        try {
          const isR = isOther(SOURCE),
            r = isR ? parseOther(SOURCE.text, SOURCE.name) : parseOrk(SOURCE.text);
          setBLD(bldFromOrk(isR ? r.orkXml : SOURCE.text, { ...r, rkt: isR }));
          BLD.name = D.name || BLD.name;
        } catch (e) {
          setBLD(null);
        }
      }
      if (!BLD) setBLD(bldDefault());
      bldSave();
    }
    if (SOURCE && SOURCE.base && !SOURCE.base.M) setSource({ ...SOURCE, base: { ...SOURCE.base, M: jclone(BLD) } });
    setBldSel(BLD_ROOT);
    try {
      bldDerive();
    } catch (e) {}
    snapUpdate();
    bldRender();
    noteReopened();
  })();
  setTimeout(renderDragTable, 0);
  renderForms();
  renderSeries();
  setUnits(units);
  document.getElementById("runbar").classList.add("stale");
  document.querySelector("#runstat b").textContent = "Not run yet";
  document.getElementById("runtime").textContent = "Set up your rocket, then tap Launch";
  requestAnimationFrame(() => {
    drawProfile();
    renderDragTable();
  });
}

/**
 * What all the pop-up boxes share: the Android Back button and the Escape key close the one on top, the keyboard's focus
 * goes into a box when it opens, stays in it, and returns to where it was when it closes.
 */
import { ANIM, animClose } from "../animation/animation.js";
/**
 * The boxes that can sit on top of the app, the ones that can cover others first, and what cancels each: Back and Escape
 * do what its Cancel, Close or OK does ("" just hides it). A new box has to be added here; tests/back-button.js fails if
 * one is missing.
 */
const BOXES = [
  ["calwarn", "#calwarnok"],
  ["guidewarn", ""],
  ["railwarn", "#railok"],
  ["fitwarn", "#fitok"],
  ["motorask", "#motorno"],
  ["motordel", "#motordelno"],
  ["overask", "#overno"],
  ["namebox", "#namecancel"],
  ["exportbox", "#exportcancel"],
  ["recentconfirm", "#recentcancel"],
  ["openconfirm", "#opencancel"],
  ["resetconfirm", "#resetno"],
  ["runpick", "#runcancel"],
  ["partpick", "#partcancel"],
  ["addpick", "#addcancel"],
  ["cadmodal", "#cadcancel"],
  ["flchoose", "#flchcancel"],
  ["cmpmodal", '#cmpbtns [data-c="close"]'],
  ["altmodal", "#altcancel"],
  ["flallmodal", "#flallclose"],
  ["flmodal", "#flcancel"],
];
/**
 * Closes whatever is open on top: a box, a menu or the animation.
 * @returns {boolean} false if nothing was open, or only the safety agreement that has to be agreed to
 */
function closeTop() {
  // Learn sits on top of everything else, Settings included
  if (window.prLearnOpen && window.prLearnOpen()) {
    window.prLearnClose();
    return true;
  }
  // the file waiting to be saved or shared (pdf-report.js)
  const no = document.querySelector(".legal [data-no]");
  if (no) {
    no.click();
    return true;
  }
  // the safety agreement read again from About; when it has to be agreed to, Back leaves the app
  const lg = document.getElementById("legal");
  if (lg && !lg.hidden) {
    if (lg.dataset.required) return false;
    document.getElementById("legalok").click();
    return true;
  }
  const ib = document.getElementById("infobox");
  if (ib && !ib.hidden) {
    ib.hidden = true;
    return true;
  }
  // a membership card's view or upload box sits over Settings
  if (window.prCardsOpen && window.prCardsOpen()) {
    window.prCardsClose();
    return true;
  }
  if (window.prSettingsOpen && window.prSettingsOpen()) {
    window.prSettingsClose();
    return true;
  }
  if (ANIM.on) {
    animClose();
    return true;
  }
  if (window.prRecentClose && window.prRecentClose()) return true;
  for (const [id, b] of BOXES) {
    const e = document.getElementById(id);
    if (!e || e.hidden) continue;
    const c = b && document.querySelector(b);
    if (c) c.click();
    else e.hidden = true;
    return true;
  }
  // a CAD file being built: nothing to cancel, so Back waits for it
  if (!document.getElementById("cadbusy").hidden) return true;
  const ab = document.getElementById("about");
  if (ab && !ab.hidden) {
    document.getElementById("aboutclose").click();
    return true;
  }
  return false;
}
/** What the keyboard can go to. */
const STOPS =
  'button, input, select, textarea, a[href], summary, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
/**
 * The parts of a box the keyboard can go to, in order.
 * @param {Element} box
 * @returns {HTMLElement[]}
 */
const stops = (box) =>
  [...box.querySelectorAll(STOPS)].filter((e) => !e.disabled && e.offsetParent !== null && e.type !== "file");
/**
 * Start-up: what this module does when the app opens (called once, in order, from main.js).
 */
export function start() {
  // the phone's Back button: the Android app asks this first, and leaves only when it says no
  window.prBack = closeTop;
  const all = () => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].filter((d) => !d.hidden);
  const open = []; // the open boxes, the last opened last, each with what had the focus before it
  const look = () => {
    const now = all();
    for (let i = open.length - 1; i >= 0; i--) {
      if (now.includes(open[i].box)) continue;
      const [x] = open.splice(i, 1),
        at = document.activeElement;
      // back to where it was, unless whatever closed the box already put it somewhere
      if (x.from && x.from.isConnected && (!at || at === document.body || x.box.contains(at)))
        x.from.focus({ preventScroll: true });
    }
    for (const box of now) {
      if (open.some((x) => x.box === box)) continue;
      const at = document.activeElement,
        inside = box.contains(at);
      open.push({ box, from: inside ? null : at });
      if (inside || box.id === "splash") continue;
      // the box itself, not its first field: that would open a phone's keyboard
      if (!box.hasAttribute("tabindex")) box.tabIndex = -1;
      box.focus({ preventScroll: true });
    }
  };
  new MutationObserver(look).observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["hidden"],
  });
  window.addEventListener(
    "keydown",
    (e) => {
      const top = open.length ? open[open.length - 1].box : null;
      if (!top || !top.isConnected || top.hidden) return;
      if (e.key === "Escape") {
        if (closeTop()) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }
      if (e.key !== "Tab") return;
      const s = stops(top),
        at = document.activeElement;
      if (!s.length) return e.preventDefault();
      const i = s.indexOf(at);
      if (i < 0 || (e.shiftKey ? i === 0 : i === s.length - 1)) {
        // from outside, or past an end: to the other end
        if (i < 0 && top.contains(at) && at !== top) return;
        e.preventDefault();
        s[e.shiftKey ? s.length - 1 : 0].focus();
      }
    },
    true,
  );
}

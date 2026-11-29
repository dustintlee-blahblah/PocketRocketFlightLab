/**
 * Check for updates (Settings): asks GitHub, only when the button is tapped, for the newest release and compares its
 * build number with this one's. What a newer build means depends on the copy of the app:
 *
 *   Android app      the new APK is handed to the phone's browser, which downloads it; the phone then asks to install
 *                    it over this one (designs and settings are kept). Android doesn't let an app outside the Play
 *                    Store update itself without asking.
 *   iPhone web app   the service worker fetches the new build and the page reloads into it.
 *   the HTML file    the release page opens, to download the new file (a file can't replace itself).
 *
 * The request goes to GitHub's public API (no sign-in; GitHub allows 60 such requests an hour from one network) and
 * sends nothing about the user or their rockets.
 */
import { APP_BUILD } from "../core/start.js";
import { isAndroidApp } from "../files/zip.js";
import { openLink } from "./donate.js";
import { prFetchText } from "../weather/forecast.js";
/** the repository releases come from */
const RELEASES = "https://api.github.com/repos/dustintlee-blahblah/PocketRocketFlightLab/releases/latest";
/** the newest release found by the last check */
let UPD = null;
/**
 * The build number in a release tag such as "v1.0-build352".
 * @param {string} tag
 * @returns {number} NaN when the tag has none
 */
function tagBuild(tag) {
  const m = /build(\d+)/i.exec(String(tag || ""));
  return m ? +m[1] : NaN;
}
/**
 * Which copy of the app this is.
 * @returns {"android"|"webapp"|"file"}
 */
function copyKind() {
  if (isAndroidApp()) return "android";
  // a page run by a service worker is the installed web app (service workers only run over HTTPS or on localhost)
  if (navigator.serviceWorker && navigator.serviceWorker.controller) return "webapp";
  return "file";
}
/**
 * Shows a line under the button, with an action button when there is something to do.
 * @param {string} text
 * @param {string} [act] the action button's label
 * @param {boolean} [bad] an error
 */
function updSay(text, act, bad) {
  const m = document.getElementById("s-updmsg"),
    t = document.getElementById("s-updtext"),
    b = document.getElementById("s-updgo");
  m.hidden = false;
  t.textContent = text;
  t.classList.toggle("bad", !!bad);
  b.hidden = !act;
  if (act) b.textContent = act;
}
/**
 * Asks GitHub for the newest release and says what it found.
 */
async function checkForUpdates() {
  const btn = document.getElementById("s-upd");
  btn.disabled = true;
  updSay("Checking GitHub for a newer build…");
  try {
    const rel = JSON.parse(await prFetchText(RELEASES));
    const n = tagBuild(rel && rel.tag_name),
      cur = +APP_BUILD;
    if (!isFinite(n)) throw new Error("no build number in the newest release");
    UPD = { n, rel };
    if (n <= cur) {
      updSay(`You have the newest build (${cur}).`);
      return;
    }
    const kind = copyKind();
    updSay(
      `Build ${n} is available (you have ${cur}). ` +
        (kind === "android"
          ? "Your browser downloads the new app; open the download and tap Install. Your designs and settings are kept."
          : kind === "webapp"
            ? "It downloads now and the app restarts. Your designs and settings are kept."
            : "Its release page opens: download the new .html file and open it in place of this one."),
      kind === "android" ? "Download the update" : kind === "webapp" ? "Update now" : "Open the release page",
    );
  } catch (e) {
    updSay("Couldn’t reach GitHub. Check your internet connection and try again.", null, true);
  } finally {
    btn.disabled = false;
  }
}
/**
 * The iPhone web app: has its service worker fetch the new build, then reloads into it.
 */
async function webAppUpdate() {
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new Error("no service worker");
  window.prUpdating = true;
  const swapped = new Promise((ok) => navigator.serviceWorker.addEventListener("controllerchange", ok, { once: true }));
  await reg.update();
  if (!reg.installing && !reg.waiting) {
    window.prUpdating = false;
    updSay(
      `Build ${UPD.n} is still being put on the web; that takes a few minutes after a release. Try again shortly.`,
      "Update now",
    );
    return;
  }
  updSay("Downloading the new build…");
  await swapped;
  location.reload();
}
/**
 * The action button: does what the last check offered.
 */
async function updGo() {
  if (!UPD) return;
  const kind = copyKind(),
    rel = UPD.rel,
    apk = (rel.assets || []).find((a) => a.name === "PocketRocketFlightLab.apk");
  try {
    if (kind === "android")
      openLink(
        apk
          ? apk.browser_download_url
          : "https://github.com/dustintlee-blahblah/PocketRocketFlightLab/releases/latest/download/PocketRocketFlightLab.apk",
      );
    else if (kind === "webapp") await webAppUpdate();
    else openLink(rel.html_url || "https://github.com/dustintlee-blahblah/PocketRocketFlightLab/releases/latest");
  } catch (e) {
    window.prUpdating = false;
    updSay("The update didn’t go through. Check your internet connection and try again.", "Update now", true);
  }
}
/**
 * Start-up: what this module does when the app opens (called once, in order, from main.js).
 */
export function start() {
  const b = document.getElementById("s-upd");
  if (!b) return;
  b.onclick = checkForUpdates;
  document.getElementById("s-updgo").onclick = updGo;
}

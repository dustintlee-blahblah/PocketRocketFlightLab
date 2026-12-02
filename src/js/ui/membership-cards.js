/**
 * NAR and Tripoli membership cards, in Settings → Profile: the digital card each organization gives its members,
 * uploaded as an image and kept on this device (IndexedDB), with the expiry date the flier types in. A tile for each in
 * the profile, a box to upload or change one, a full-screen view to show at the RSO table, and a reminder when the
 * app opens if a card has 30 days or less left. Nothing is sent anywhere.
 */
import { esc } from "../core/helpers.js";
import { store } from "../core/storage.js";
import { PROFILE } from "../design/defaults.js";
/** The two organizations: key, name on the tiles, and the profile field with the member number. */
const ORGS = [
  { k: "nar", name: "NAR", num: "nar" },
  { k: "tra", name: "Tripoli", num: "tra" },
];
/** Largest file taken, bytes; and the size and longest side above which an image is made smaller when saved. */
const MAX_FILE = 25e6,
  SHRINK_BYTES = 4e6,
  SHRINK_PX = 2400;
/** Days before the expiry date at which a card is flagged. */
const SOON_DAYS = 30;
let cardsDb = null;
/** The cards held (key → record) and the object URLs made for them. */
let CARDS = {};
const urls = {};
/**
 * Opens (once) the cards database.
 * @returns {Promise<IDBDatabase>}
 */
function cardsOpenDb() {
  if (!cardsDb)
    cardsDb = new Promise((res, rej) => {
      try {
        const r = indexedDB.open("prfl-cards", 1);
        r.onupgradeneeded = () => {
          if (!r.result.objectStoreNames.contains("cards")) r.result.createObjectStore("cards", { keyPath: "org" });
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      } catch (e) {
        rej(e);
      }
    });
  return cardsDb;
}
/**
 * Runs one request on the cards store and resolves with its result.
 * @param {IDBTransactionMode} mode
 * @param {function(IDBObjectStore):IDBRequest} fn
 * @returns {Promise<*>}
 */
async function cardsReq(mode, fn) {
  const db = await cardsOpenDb();
  return new Promise((res, rej) => {
    const t = db.transaction("cards", mode),
      st = t.objectStore("cards");
    let out;
    const q = fn(st);
    q.onsuccess = () => {
      out = q.result;
    };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
/**
 * Reads every stored card into CARDS (none if storage can't be read).
 */
async function cardsLoad() {
  let all = [];
  try {
    all = (await cardsReq("readonly", (st) => st.getAll())) || [];
  } catch (e) {}
  CARDS = {};
  for (const c of all) if (c && c.org && c.data) CARDS[c.org] = c;
}
/**
 * The picture of a stored card, as an address the page can show.
 * @param {string} org
 * @returns {string}
 */
function cardUrl(org) {
  const c = CARDS[org];
  if (!c) return "";
  if (!urls[org]) urls[org] = URL.createObjectURL(new Blob([c.data], { type: c.type || "image/png" }));
  return urls[org];
}
/**
 * Forgets the picture made for a card (after it changes).
 * @param {string} org
 */
function dropUrl(org) {
  if (urls[org]) URL.revokeObjectURL(urls[org]);
  delete urls[org];
}
/**
 * A date typed as YYYY-MM-DD, as a date at the end of that day in local time (null if blank or not a date).
 * @param {string} s
 * @returns {Date|null}
 */
function expiryDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59);
  return isNaN(d) || d.getDate() !== +m[3] ? null : d;
}
/**
 * A YYYY-MM-DD date as it reads on a card's tile, e.g. "Jun 30, 2027".
 * @param {string} s
 * @returns {string}
 */
export function cardDateText(s) {
  const d = expiryDate(s);
  return d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
}
/**
 * How a card stands on a day: its text and whether it is fine, expiring soon or expired.
 * @param {string} s expiry date, YYYY-MM-DD ("" if not set)
 * @param {Date} [now]
 * @returns {{text: string, state: string}} state "none", "ok", "soon" or "expired"
 */
export function cardStatus(s, now = new Date()) {
  const d = expiryDate(s);
  if (!d) return { text: "No expiry date", state: "none" };
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  const days = Math.round((d - today) / 864e5);
  if (days < 0) return { text: "Expired " + cardDateText(s), state: "expired" };
  if (days === 0) return { text: "Expires today", state: "soon" };
  if (days <= SOON_DAYS) return { text: `Expires in ${days} day${days === 1 ? "" : "s"}`, state: "soon" };
  return { text: "Expires " + cardDateText(s), state: "ok" };
}
/**
 * Draws the two tiles in the profile.
 */
function renderTiles() {
  const box = document.getElementById("p-cards");
  if (!box) return;
  box.querySelector(".mcgrid").innerHTML = ORGS.map((o) => {
    const c = CARDS[o.k];
    if (!c)
      return `<button type="button" class="mc empty" data-mc="${o.k}" aria-label="Add your ${o.name} card"><span class="ph"><i aria-hidden="true">+</i>Add card</span><span class="cap"><b>${o.name}</b><span>No card yet</span></span></button>`;
    const st = cardStatus(c.expires);
    return `<button type="button" class="mc" data-mc="${o.k}" aria-label="Show your ${o.name} card"><span class="ph"><img src="${cardUrl(o.k)}" alt=""></span><span class="cap"><b>${o.name}</b><span class="mcst ${st.state}">${esc(st.text)}</span></span></button>`;
  }).join("");
}
/* ---------- the full-screen view ---------- */
let viewOrg = null,
  viewFocus = null;
/**
 * Shows a card full screen.
 * @param {string} org
 */
function viewOpen(org) {
  const v = document.getElementById("crdview");
  if (v.hidden) viewFocus = document.activeElement;
  viewOrg = org;
  const o = ORGS.find((x) => x.k === org),
    c = CARDS[org];
  document.getElementById("crdvtitle").textContent = o.name + " membership";
  const sw = document.getElementById("crdvswitch");
  sw.hidden = !ORGS.every((x) => CARDS[x.k]);
  sw.querySelectorAll("[data-mcv]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mcv === org));
  const img = document.getElementById("crdvimg");
  img.src = cardUrl(org);
  img.alt = o.name + " membership card";
  const st = cardStatus(c.expires),
    cert = { L1: "Level 1", L2: "Level 2", L3: "Level 3" }[PROFILE.cert] || "",
    flag = st.state === "expired" || st.state === "soon";
  const rows = [
    ["Member no.", PROFILE[o.num], "mono"],
    ["Certification", cert, ""],
    ["Name", PROFILE.name, ""],
    ["Expires", c.expires ? cardDateText(c.expires) : "Not entered", flag ? st.state : ""],
  ].filter((r) => r[1]);
  document.getElementById("crdvinfo").innerHTML = rows
    .map((r) => `<div><span>${r[0]}</span><b class="${r[2]}">${esc(r[1])}</b></div>`)
    .join("");
  const warn = document.getElementById("crdvwarn");
  warn.hidden = !flag;
  warn.className = "mcvwarn " + st.state;
  warn.textContent = st.state === "expired" ? "This card has expired." : st.text + ".";
  v.hidden = false;
  document.body.style.overflow = "hidden";
  document.getElementById("crdvclose").focus();
}
/**
 * Closes the full-screen view.
 */
function viewClose() {
  const v = document.getElementById("crdview");
  if (v.hidden) return;
  v.hidden = true;
  viewOrg = null;
  document.body.style.overflow = "";
  if (viewFocus && viewFocus.focus && document.contains(viewFocus)) viewFocus.focus();
  viewFocus = null;
}
/* ---------- the upload box ---------- */
let sheetOrg = null,
  pending = null,
  sheetFocus = null,
  sheetUrl = "";
/**
 * Opens the box to add a card, or to change a stored one's image or date.
 * @param {string} org
 */
function sheetOpen(org) {
  const s = document.getElementById("crdsheet"),
    o = ORGS.find((x) => x.k === org),
    c = CARDS[org];
  sheetFocus = document.activeElement;
  sheetOrg = org;
  pending = null;
  document.getElementById("crdstitle").textContent = (c ? "Change your " : "Add your ") + o.name + " card";
  document.getElementById("crdsnote").textContent =
    `Choose the digital membership card ${o.name} gives you, saved as an image (PNG or JPG). It stays on this device.`;
  document.getElementById("crdfile").value = "";
  document.getElementById("crdpicklbl").textContent = c ? "Choose a different image" : "Choose card image";
  document.getElementById("crdexp").value = c ? c.expires || "" : "";
  sheetErr("");
  sheetShow(c ? { url: cardUrl(org), name: c.name, size: c.data.byteLength, w: c.w, h: c.h } : null);
  document.getElementById("crdsave").disabled = !c;
  s.hidden = false;
  document.body.style.overflow = "hidden";
  document.getElementById("crdfile").focus();
}
/**
 * Closes the upload box.
 */
function sheetClose() {
  const s = document.getElementById("crdsheet");
  if (s.hidden) return;
  s.hidden = true;
  sheetOrg = null;
  pending = null;
  if (sheetUrl) URL.revokeObjectURL(sheetUrl);
  sheetUrl = "";
  document.body.style.overflow = document.getElementById("crdview").hidden ? "" : "hidden";
  if (sheetFocus && sheetFocus.focus && document.contains(sheetFocus)) sheetFocus.focus();
  sheetFocus = null;
}
/**
 * Shows (or clears) the message under the file button.
 * @param {string} msg
 */
function sheetErr(msg) {
  const e = document.getElementById("crderr");
  e.textContent = msg;
  e.hidden = !msg;
}
/**
 * Shows the chosen or stored image in the upload box.
 * @param {{url: string, name: string, size: number, w: number, h: number}|null} p
 */
function sheetShow(p) {
  const g = document.getElementById("crdgot");
  g.hidden = !p;
  if (!p) return;
  document.getElementById("crdprev").src = p.url;
  document.getElementById("crdfname").textContent = p.name || "Card image";
  const kb = p.size / 1024;
  document.getElementById("crdfinfo").textContent =
    (p.w && p.h ? `${p.w} × ${p.h} px · ` : "") +
    (kb >= 1024 ? (kb / 1024).toFixed(1) + " MB" : Math.round(kb) + " KB");
}
/**
 * Loads an image from bytes, or rejects if it can't be shown.
 * @param {Blob} blob
 * @returns {Promise<HTMLImageElement>}
 */
function loadImage(blob) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(blob),
      im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(u);
      if (im.naturalWidth > 0 && im.naturalHeight > 0) res(im);
      else rej(new Error("empty"));
    };
    im.onerror = () => {
      URL.revokeObjectURL(u);
      rej(new Error("not an image"));
    };
    im.src = u;
  });
}
/**
 * Checks a chosen file and gets it ready to save: an image the page can show, made smaller if it is very large.
 * @param {File} f
 * @returns {Promise<{data: ArrayBuffer, type: string, name: string, w: number, h: number}>} throws Error with a
 * message for the flier
 */
async function cardPrepare(f) {
  const nm = (f && f.name) || "",
    ty = (f && f.type) || "";
  if (/\.pdf$/i.test(nm) || ty === "application/pdf")
    throw new Error(
      "That’s a PDF. The app keeps cards as images: open the PDF, take a screenshot of the card (or save it as an image), then choose that image.",
    );
  if (f.size > MAX_FILE) throw new Error("That file is too large for a card image. Choose the card as a PNG or JPG.");
  let im;
  try {
    im = await loadImage(f);
  } catch (e) {
    throw new Error("That file isn’t an image the app can show. Choose the card as a PNG or JPG.");
  }
  let w = im.naturalWidth,
    h = im.naturalHeight;
  if (f.size <= SHRINK_BYTES && Math.max(w, h) <= SHRINK_PX && /^image\/(png|jpeg|gif|webp)$/.test(ty))
    return { data: await f.arrayBuffer(), type: ty, name: nm, w, h };
  // very large, or a type not every phone shows: store a smaller copy that every phone can
  const k = Math.min(1, SHRINK_PX / Math.max(w, h));
  w = Math.max(1, Math.round(w * k));
  h = Math.max(1, Math.round(h * k));
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, w, h);
  g.drawImage(im, 0, 0, w, h);
  const blob = await new Promise((res) => cv.toBlob(res, "image/jpeg", 0.92));
  if (!blob) throw new Error("That image couldn’t be read. Choose the card as a PNG or JPG.");
  return { data: await blob.arrayBuffer(), type: "image/jpeg", name: nm, w, h };
}
/**
 * A file was chosen in the upload box.
 * @param {File} f
 */
async function sheetPick(f) {
  if (!f) return;
  sheetErr("");
  const org = sheetOrg;
  try {
    const p = await cardPrepare(f);
    if (org !== sheetOrg) return;
    pending = p;
    if (sheetUrl) URL.revokeObjectURL(sheetUrl);
    sheetUrl = URL.createObjectURL(new Blob([p.data], { type: p.type }));
    sheetShow({ url: sheetUrl, name: p.name, size: p.data.byteLength, w: p.w, h: p.h });
    document.getElementById("crdpicklbl").textContent = "Choose a different image";
    document.getElementById("crdsave").disabled = false;
  } catch (e) {
    if (org !== sheetOrg) return;
    pending = null;
    sheetErr(e.message);
    if (!CARDS[org]) {
      sheetShow(null);
      document.getElementById("crdsave").disabled = true;
    }
  }
}
/**
 * Saves the card in the upload box.
 */
async function sheetSave() {
  const org = sheetOrg,
    old = CARDS[org];
  if (!org || (!pending && !old)) return;
  const exp = document.getElementById("crdexp").value;
  if (exp && !expiryDate(exp)) return sheetErr("That expiry date isn’t a date.");
  const rec = pending
    ? {
        org,
        data: pending.data,
        type: pending.type,
        name: pending.name,
        w: pending.w,
        h: pending.h,
        expires: exp,
        when: Date.now(),
      }
    : { ...old, expires: exp, when: Date.now() };
  try {
    await cardsReq("readwrite", (st) => st.put(rec));
  } catch (e) {
    return sheetErr(
      "The card couldn’t be saved: this browser isn’t letting the app keep files here (a private window, or the device’s storage is full).",
    );
  }
  // ask the browser to keep the app's storage (a card shouldn't vanish when space runs low); harmless if refused
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (e) {}
  CARDS[org] = rec;
  dropUrl(org);
  renderTiles();
  const viewing = viewOrg === org;
  sheetClose();
  if (viewing) viewOpen(org);
}
/**
 * Removes a card, after asking.
 * @param {string} org
 */
async function cardRemove(org) {
  const o = ORGS.find((x) => x.k === org);
  if (!CARDS[org] || !confirm(`Remove your ${o.name} card from this device?`)) return;
  try {
    await cardsReq("readwrite", (st) => st.delete(org));
  } catch (e) {}
  delete CARDS[org];
  dropUrl(org);
  renderTiles();
  viewClose();
}
/* ---------- the reminder when the app opens ---------- */
/** Saved: the day the reminder last showed (YYYY-MM-DD), and each card's date it was turned off for. */
const REMIND_DAY = "rfs-card-remind-day",
  REMIND_STOP = "rfs-card-remind-stop";
let remindList = [];
/**
 * A day as YYYY-MM-DD in local time.
 * @param {Date} d
 * @returns {string}
 */
function dayKey(d) {
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
/**
 * The cards to remind about: 30 days or less left, or expired, unless the reminder was turned off for that card's
 * date (a new date brings it back).
 * @returns {object[]} [{org, name, status}]
 */
function cardsDue() {
  const stop = store.get(REMIND_STOP, {}) || {};
  return ORGS.filter((o) => CARDS[o.k])
    .map((o) => ({ org: o.k, name: o.name, exp: CARDS[o.k].expires, status: cardStatus(CARDS[o.k].expires) }))
    .filter((x) => (x.status.state === "soon" || x.status.state === "expired") && stop[x.org] !== x.exp);
}
/**
 * When the app opens: once a day, warns about cards near or past their expiry date, after the splash and the
 * disclaimer are out of the way.
 */
function remindCheck() {
  const today = dayKey(new Date());
  if (store.get(REMIND_DAY, "") === today) return;
  if (!cardsDue().length) return;
  const ready = () => !document.getElementById("splash") && document.getElementById("legal").hidden;
  const go = () => {
    remindList = cardsDue();
    if (!remindList.length) return;
    store.set(REMIND_DAY, today);
    const one = remindList.length === 1 ? remindList[0] : null;
    document.getElementById("crdrtitle").textContent = one
      ? one.status.state === "expired"
        ? `Your ${one.name} card has expired`
        : `Your ${one.name} card expires soon`
      : "Your membership cards";
    document.getElementById("crdrlist").innerHTML = remindList
      .map(
        (x) =>
          `<li><img src="${cardUrl(x.org)}" alt=""><span><b>${x.name}</b><span class="${x.status.state}">${esc(
            x.status.state === "expired" ? x.status.text : x.status.text + " (" + cardDateText(x.exp) + ")",
          )}</span></span></li>`,
      )
      .join("");
    document.getElementById("crdremind").hidden = false;
    document.getElementById("crdrok").focus();
  };
  if (ready()) return go();
  const t = setInterval(() => {
    if (ready()) {
      clearInterval(t);
      go();
    }
  }, 400);
}
/**
 * Closes the reminder; with stop, it isn't shown again for these cards until their dates change.
 * @param {boolean} [stop]
 */
function remindClose(stop) {
  const r = document.getElementById("crdremind");
  if (r.hidden) return;
  if (stop) {
    const st = store.get(REMIND_STOP, {}) || {};
    for (const x of remindList) st[x.org] = x.exp;
    store.set(REMIND_STOP, st);
  }
  r.hidden = true;
  remindList = [];
}
/**
 * Start-up: what this module does when the app opens (called once, in order, from main.js).
 */
export function start() {
  const box = document.getElementById("p-cards");
  if (!box) return;
  renderTiles();
  cardsLoad().then(() => {
    renderTiles();
    remindCheck();
  });
  box.addEventListener("click", (e) => {
    const t = e.target.closest("[data-mc]");
    if (!t) return;
    if (CARDS[t.dataset.mc]) viewOpen(t.dataset.mc);
    else sheetOpen(t.dataset.mc);
  });
  const v = document.getElementById("crdview");
  document.getElementById("crdvclose").onclick = viewClose;
  document.getElementById("crdvswitch").addEventListener("click", (e) => {
    const b = e.target.closest("[data-mcv]");
    if (b && CARDS[b.dataset.mcv]) viewOpen(b.dataset.mcv);
  });
  document.getElementById("crdvedit").onclick = () => viewOrg && sheetOpen(viewOrg);
  document.getElementById("crdvdel").onclick = () => viewOrg && cardRemove(viewOrg);
  const s = document.getElementById("crdsheet");
  document.getElementById("crdfile").addEventListener("change", (e) => sheetPick(e.target.files && e.target.files[0]));
  document.getElementById("crdcancel").onclick = sheetClose;
  document.getElementById("crdsave").onclick = sheetSave;
  s.addEventListener("click", (e) => {
    if (e.target === s) sheetClose();
  });
  const r = document.getElementById("crdremind");
  document.getElementById("crdrok").onclick = () => remindClose(false);
  document.getElementById("crdrstop").onclick = () => remindClose(true);
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape") return;
      if (!r.hidden) remindClose(false);
      else if (!s.hidden) sheetClose();
      else if (!v.hidden) viewClose();
      else return;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
  // Back on Android (window.prBack) asks this first: the reminder, the upload box, then the view
  window.prCardsOpen = () => !r.hidden || !s.hidden || !v.hidden;
  window.prCardsClose = () => {
    if (!r.hidden) remindClose(false);
    else if (!s.hidden) sheetClose();
    else viewClose();
  };
}

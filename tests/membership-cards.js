// Membership cards (Settings → Profile): the NAR and Tripoli digital cards, uploaded as images and kept on this device.
// Adding one (a PDF and a file that isn't an image are refused with a message), the expiry date typed in and how the
// tile reads it (fine, expiring within 30 days, expired, none), the cards kept after the app is closed and opened
// again, the full-screen view and its switch between the two cards, changing the date, Cancel, Escape and Android
// Back, a very large image stored smaller, removing a card, no id used twice, and the reminder when the app opens (a
// card with 30 days or less left, or expired: once a day, after the disclaimer, off for a card until its date changes).
// usage: node tests/membership-cards.js [page.html]     (default page: web/pocket-rocket-flight-lab.html)
"use strict";
const path = require("path");
const os = require("os");
const fs = require("fs");
const { chromium } = require("playwright");
(async () => {
  const file = path.resolve(process.argv[2] || path.join(__dirname, "..", "web", "pocket-rocket-flight-lab.html"));
  const fails = [];
  const ok = (cond, what) => {
    console.log((cond ? "ok    " : "FAIL  ") + what);
    if (!cond) fails.push(what);
  };
  // one browser profile for the whole run, so what is stored survives closing and opening the page
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prfl-cards-"));
  const ctx = await chromium.launchPersistentContext(dir, { viewport: { width: 390, height: 844 } });
  const errs = [];
  await ctx.addInitScript(() => {
    // the test can ask for the disclaimer to show, to check the reminder waits for it
    if (sessionStorage.getItem("t-legal")) localStorage.removeItem("rfs-disclaimer-v2");
    else localStorage.setItem("rfs-disclaimer-v2", JSON.stringify({ accepted: true, version: "2026-11-02" }));
    sessionStorage.setItem("rfs-splash", "1");
    localStorage.setItem(
      "rfs-profile",
      JSON.stringify({ name: "Test Flier", club: "", nar: "123456", tra: "98765", cert: "L2" }),
    );
    window.PR_EXPOSE = 1;
  });
  const p = ctx.pages()[0] || (await ctx.newPage());
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("dialog", (d) => d.accept());
  const load = async (keepLegal) => {
    await p.goto("file://" + file);
    await p.waitForFunction(() => window.__pr && document.querySelector("#p-cards .mc"));
    if (keepLegal) return p.waitForTimeout(300);
    // the legal box asks once for each build; agree to it
    await p.evaluate(() => {
      const d = document.getElementById("legal");
      if (d && !d.hidden) {
        const c = document.getElementById("legalchk");
        c.disabled = false;
        c.checked = true;
        c.dispatchEvent(new Event("change"));
        const b = document.getElementById("legalok");
        b.disabled = false;
        b.click();
      }
    });
    await p.waitForTimeout(200);
  };
  const openProfile = async () => {
    await p.evaluate(() => window.prOpenProfile());
    await p.waitForTimeout(100);
  };
  const tile = (org) =>
    p.evaluate((org) => {
      const t = document.querySelector(`#p-cards [data-mc="${org}"]`);
      const st = t.querySelector(".mcst");
      return {
        empty: t.classList.contains("empty"),
        img: !!t.querySelector("img"),
        text: t.querySelector(".cap span").textContent,
        state: st ? [...st.classList].find((c) => c !== "mcst") : "",
      };
    }, org);
  /** A PNG of a card-shaped picture, w × h, drawn by the page. */
  const png = async (w, h) =>
    Buffer.from(
      await p.evaluate(
        ([w, h]) => {
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const g = c.getContext("2d");
          g.fillStyle = "#2f6fbf";
          g.fillRect(0, 0, w, h);
          g.fillStyle = "#fff";
          g.font = Math.round(h / 8) + "px sans-serif";
          g.fillText("TEST CARD", w / 10, h / 2);
          return c.toDataURL("image/png").split(",")[1];
        },
        [w, h],
      ),
      "base64",
    );
  const pick = async (name, mimeType, buffer) => {
    await p.setInputFiles("#crdfile", { name, mimeType, buffer });
    await p.waitForTimeout(300);
  };
  const shown = (id) => p.evaluate((id) => !document.getElementById(id).hidden, id);
  const text = (id) => p.evaluate((id) => document.getElementById(id).innerText, id);
  const errText = () =>
    p.evaluate(() => (document.getElementById("crderr").hidden ? "" : document.getElementById("crderr").textContent));
  const saveOff = () => p.evaluate(() => document.getElementById("crdsave").disabled);
  const settingsOpen = () => p.evaluate(() => !document.getElementById("setmenu").hidden);
  const imgWidth = (sel) =>
    p.evaluate(async (sel) => {
      const i = document.querySelector(sel);
      await new Promise((r) => (i.complete ? r() : (i.onload = r)));
      return i.naturalWidth;
    }, sel);
  const dateIn = (days) =>
    p.evaluate((days) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      const z = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
    }, days);

  await load();
  await openProfile();
  // ---- the status text, by itself
  const st = await p.evaluate(() => {
    const now = new Date(2026, 11, 1, 12);
    return [
      cardStatus("", now),
      cardStatus("2027-04-11", now),
      cardStatus("2026-12-31", now),
      cardStatus("2026-12-02", now),
      cardStatus("2026-12-01", now),
      cardStatus("2026-11-30", now),
      cardStatus("not a date", now),
      cardStatus("2027-02-30", now),
      cardDateText("2027-11-30"),
    ];
  });
  ok(st[0].state === "none" && st[0].text === "No expiry date", "no date: " + st[0].text);
  ok(st[1].state === "ok" && st[1].text === "Expires Apr 11, 2027", "months away: " + st[1].text);
  ok(st[2].state === "soon" && st[2].text === "Expires in 30 days", "30 days away: " + st[2].text);
  ok(st[3].state === "soon" && st[3].text === "Expires in 1 day", "tomorrow: " + st[3].text);
  ok(st[4].state === "soon" && st[4].text === "Expires today", "today: " + st[4].text);
  ok(st[5].state === "expired" && st[5].text === "Expired Nov 30, 2026", "yesterday: " + st[5].text);
  ok(st[6].state === "none" && st[7].state === "none", "values that aren't dates count as none (Feb 30 included)");
  ok(st[8] === "Nov 30, 2027", "date text " + st[8]);

  // ---- no cards yet
  let t = await tile("nar");
  ok(t.empty && t.text === "No card yet", "NAR tile starts empty");
  ok((await tile("tra")).empty, "Tripoli tile starts empty");

  // ---- adding the NAR card
  await p.click('#p-cards [data-mc="nar"]');
  ok(await shown("crdsheet"), "tapping an empty tile opens the upload box");
  ok(await settingsOpen(), "Settings stays open behind it");
  ok(await saveOff(), "Save is off until an image is chosen");
  ok((await text("crdstitle")) === "Add your NAR card", "upload box titled for NAR");
  await pick("card.pdf", "application/pdf", Buffer.from("%PDF-1.4\n%%EOF"));
  let err = await errText();
  ok(/PDF/.test(err) && /screenshot/.test(err), "a PDF is refused with a way round it");
  ok(await saveOff(), "Save still off after the PDF");
  await pick("card.png", "image/png", Buffer.from("this is not a picture"));
  err = await errText();
  ok(/isn’t an image/.test(err), "a file that isn't an image is refused");
  await pick("nar-card.png", "image/png", await png(856, 540));
  ok((await errText()) === "", "the message goes once a good image is chosen");
  ok(await shown("crdgot"), "the chosen image is shown");
  ok((await text("crdfinfo")).startsWith("856 × 540 px"), "its size is shown");
  ok(!(await saveOff()), "Save turns on");
  await p.fill("#crdexp", "2027-04-11");
  await p.click("#crdsave");
  await p.waitForTimeout(300);
  ok(!(await shown("crdsheet")), "Save closes the upload box");
  ok(await settingsOpen(), "Settings still open after saving");
  t = await tile("nar");
  ok(!t.empty && t.img, "NAR tile shows the card");
  ok(t.text === "Expires Apr 11, 2027" && t.state === "ok", "NAR tile reads " + t.text);

  // ---- kept after the app is closed and opened again
  await load();
  await openProfile();
  await p.waitForTimeout(200);
  t = await tile("nar");
  ok(!t.empty && t.img && t.text === "Expires Apr 11, 2027", "NAR card still there after reopening");
  ok((await imgWidth('#p-cards [data-mc="nar"] img')) === 856, "its image loads after reopening");

  // ---- the full-screen view
  await p.click('#p-cards [data-mc="nar"]');
  ok(await shown("crdview"), "tapping a card shows it full screen");
  ok((await text("crdvtitle")) === "NAR membership", "view titled NAR membership");
  ok(!(await shown("crdvswitch")), "no NAR/Tripoli switch with only one card");
  let info = await text("crdvinfo");
  ok(/123456/.test(info) && /Level 2/.test(info) && /Test Flier/.test(info), "number, level and name from the profile");
  ok(/Apr 11, 2027/.test(info) && !(await shown("crdvwarn")), "expiry shown, no warning");
  ok((await imgWidth("#crdvimg")) === 856, "the card image is shown");
  await p.click("#crdvtitle");
  ok(await settingsOpen(), "a tap in the view doesn't close Settings");
  await p.keyboard.press("Escape");
  ok(!(await shown("crdview")), "Escape closes the view");
  ok(await settingsOpen(), "and leaves Settings open");

  // ---- the Tripoli card, expiring soon
  const soon = await dateIn(20);
  await p.click('#p-cards [data-mc="tra"]');
  await pick("tripoli.png", "image/png", await png(543, 320));
  await p.fill("#crdexp", soon);
  await p.click("#crdsave");
  await p.waitForTimeout(300);
  t = await tile("tra");
  ok(t.state === "soon" && t.text === "Expires in 20 days", "Tripoli tile: " + t.text);
  await p.click('#p-cards [data-mc="tra"]');
  ok(
    (await text("crdvtitle")) === "Tripoli membership" &&
      (await shown("crdvswitch")) &&
      (await p.evaluate(() => document.querySelector('#crdvswitch [aria-pressed="true"]').dataset.mcv)) === "tra",
    "Tripoli view, with the switch on Tripoli",
  );
  ok(/98765/.test(await text("crdvinfo")), "Tripoli member number shown");
  ok((await text("crdvwarn")) === "Expires in 20 days.", "warning in the view: " + (await text("crdvwarn")));
  await p.click('#crdvswitch [data-mcv="nar"]');
  ok((await text("crdvtitle")) === "NAR membership", "the switch goes to the NAR card");
  // Android Back closes the view first, then Settings
  ok(await p.evaluate(() => window.prBack() === true), "Back is taken by the view");
  ok(!(await shown("crdview")), "Back closes the view");
  ok(await settingsOpen(), "Settings still open after Back");

  // ---- changing a card's date from the view
  await p.click('#p-cards [data-mc="tra"]');
  await p.click("#crdvedit");
  ok(await shown("crdsheet"), "Change opens the upload box over the view");
  ok(
    (await text("crdstitle")) === "Change your Tripoli card" &&
      (await p.evaluate(() => document.getElementById("crdexp").value)) === soon &&
      !(await saveOff()) &&
      (await shown("crdgot")),
    "it starts with the stored card and date",
  );
  ok(
    await p.evaluate(() => window.prBack() === true && document.getElementById("crdsheet").hidden),
    "Back closes the box first",
  );
  ok(await shown("crdview"), "and leaves the view open");
  await p.click("#crdvedit");
  await p.fill("#crdexp", await dateIn(-3));
  await p.click("#crdsave");
  await p.waitForTimeout(300);
  ok(!(await shown("crdsheet")) && (await shown("crdview")), "saving goes back to the view");
  ok((await text("crdvwarn")) === "This card has expired.", "the view says it has expired");
  await p.keyboard.press("Escape");
  t = await tile("tra");
  ok(t.state === "expired" && /^Expired /.test(t.text), "Tripoli tile: " + t.text);
  ok((await imgWidth('#p-cards [data-mc="tra"] img')) === 543, "changing only the date keeps the image");

  // ---- clearing the date
  await p.click('#p-cards [data-mc="tra"]');
  await p.click("#crdvedit");
  await p.fill("#crdexp", "");
  await p.click("#crdsave");
  await p.waitForTimeout(300);
  ok(/Not entered/.test(await text("crdvinfo")) && !(await shown("crdvwarn")), "a cleared date reads Not entered");
  await p.keyboard.press("Escape");
  ok((await tile("tra")).text === "No expiry date", "tile reads No expiry date");

  // ---- a very large image is stored smaller
  await p.click('#p-cards [data-mc="tra"]');
  await p.click("#crdvedit");
  await pick("huge.png", "image/png", await png(4000, 2520));
  ok((await text("crdfinfo")).startsWith("2400 × 1512 px"), "a 4000 px image is kept at 2400 px");
  await p.click("#crdsave");
  await p.waitForTimeout(300);
  await p.keyboard.press("Escape");
  ok((await imgWidth('#p-cards [data-mc="tra"] img')) === 2400, "the smaller copy is what's stored");

  // ---- Cancel leaves a card as it was
  await p.click('#p-cards [data-mc="nar"]');
  await p.click("#crdvedit");
  await p.fill("#crdexp", "2030-01-01");
  await p.click("#crdcancel");
  ok(!(await shown("crdsheet")), "Cancel closes the upload box");
  ok(/Apr 11, 2027/.test(await text("crdvinfo")), "Cancel keeps the old date");

  // ---- removing a card
  await p.click("#crdvdel");
  await p.waitForTimeout(300);
  ok(!(await shown("crdview")), "Remove closes the view");
  ok((await tile("nar")).empty, "NAR tile empty again");
  ok(!(await tile("tra")).empty, "Tripoli card untouched");
  await load();
  await openProfile();
  await p.waitForTimeout(200);
  ok((await tile("nar")).empty && !(await tile("tra")).empty, "the removal is kept after reopening");

  // ---- the reminder when the app opens
  const remind = async () => {
    await p.waitForTimeout(700);
    return p.evaluate(() => {
      const r = document.getElementById("crdremind");
      return r.hidden
        ? null
        : {
            title: document.getElementById("crdrtitle").textContent,
            items: [...document.querySelectorAll("#crdrlist li")].map((li) => li.innerText.replace(/\s+/g, " ")),
          };
    });
  };
  const newDay = () => p.evaluate(() => localStorage.removeItem("rfs-card-remind-day"));
  const setDate = async (org, days) => {
    await openProfile();
    await p.click(`#p-cards [data-mc="${org}"]`);
    await p.click("#crdvedit");
    await p.fill("#crdexp", await dateIn(days));
    await p.click("#crdsave");
    await p.waitForTimeout(300);
    await p.keyboard.press("Escape");
  };
  ok((await remind()) === null, "no reminder with no card near its date");
  await setDate("tra", 10);
  await newDay();
  await load();
  let rm = await remind();
  ok(rm && rm.title === "Your Tripoli card expires soon", "reminder on opening: " + (rm && rm.title));
  ok(
    rm && rm.items.length === 1 && /Expires in 10 days \(/.test(rm.items[0]),
    "it says how long: " + (rm && rm.items[0]),
  );
  ok(
    (await p.evaluate(() => localStorage.getItem("rfs-card-remind-day"))) === JSON.stringify(await dateIn(0)),
    "today is noted",
  );
  await p.click("#crdrok");
  ok((await remind()) === null, "OK closes it");
  await load();
  ok((await remind()) === null, "not shown again the same day");
  await newDay();
  await load();
  ok((await remind()) !== null, "shown again the next day");
  await p.click("#crdrstop");
  ok((await remind()) === null, "Don't remind me again closes it");
  await newDay();
  await load();
  ok((await remind()) === null, "and it stays off for that card's date");
  await setDate("tra", 5);
  await p.click('#p-cards [data-mc="nar"]');
  await pick("nar-card.png", "image/png", await png(856, 540));
  await p.fill("#crdexp", await dateIn(-2));
  await p.click("#crdsave");
  await p.waitForTimeout(300);
  await newDay();
  await load();
  rm = await remind();
  ok(rm && rm.title === "Your membership cards" && rm.items.length === 2, "a new date brings it back, with both cards");
  ok(rm && rm.items.some((t) => /NAR.*Expired /.test(t)), "an expired card says so");
  ok(await p.evaluate(() => window.prBack() === true), "Back is taken by the reminder");
  ok((await remind()) === null, "Back closes it");
  // the disclaimer comes first
  await newDay();
  await p.evaluate(() => sessionStorage.setItem("t-legal", "1"));
  await load(true);
  ok(await shown("legal"), "the disclaimer asks first");
  ok((await remind()) === null, "the reminder waits behind it");
  await p.evaluate(() => {
    sessionStorage.removeItem("t-legal");
    const c = document.getElementById("legalchk");
    c.disabled = false;
    c.checked = true;
    c.dispatchEvent(new Event("change"));
    const b = document.getElementById("legalok");
    b.disabled = false;
    b.click();
  });
  ok((await remind()) !== null, "and shows once the disclaimer is agreed to");
  await p.click("#crdrok");

  // ---- fits a narrow phone
  await p.setViewportSize({ width: 320, height: 640 });
  await p.waitForTimeout(150);
  ok(
    await p.evaluate(() => {
      const box = document.getElementById("s-prof").getBoundingClientRect();
      return [...document.querySelectorAll("#p-cards .mc")].every((t) => {
        const r = t.getBoundingClientRect();
        return r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
      });
    }),
    "tiles stay inside the profile panel at 320 px",
  );

  // ---- the Monte Carlo panel's own Cancel button is still its own
  ok(
    await p.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
      return ids.length === new Set(ids).size;
    }),
    "no id is used twice on the page",
  );

  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await ctx.close();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(fails.length ? `\n${fails.length} FAILED` : "\nall passed");
  process.exit(fails.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

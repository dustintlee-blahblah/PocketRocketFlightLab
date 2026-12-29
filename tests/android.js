// The Android app on a real Android system (an emulator on GitHub: .github/workflows/device.yml), through adb.
//
// 1. The release APK: installs, opens, shows the page, and runs for a while without crashing or a page error
//    (WebView console errors and Java crashes are read from the device log). Screenshot.
// 2. The debug APK (the same page; debug builds open the WebView's DevTools socket, MainActivity.java): the test
//    connects to the page and drives it as a person would:
//    - a simulation: an example rocket, Launch, an apogee on Results;
//    - a design file opened through Open design file and Android's own file picker;
//    - an altimeter log shared to the app from another app (Android's Share), which opens the log screen.
//    A screenshot of each, from the device itself.
// Fails on a crash, a page error, a step that doesn't show what it should, or the app not responding.
//
// usage: node tests/android.js --release app-release.apk --debug app-debug.apk [--out dir]
//   needs adb with one device or emulator running, and the built page (web/pocket-rocket-flight-lab.html, to make the
//   test's design file and altimeter log).
"use strict";
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium } = require("playwright");

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const REL = opt("--release", null),
  DBG = opt("--debug", null),
  OUT = path.resolve(opt("--out", path.join(__dirname, "..", "test-results", "android"))),
  PKG = "com.dustinlee.pocketrocketpro",
  ACT = PKG + "/com.dustinlee.pocketrocket.MainActivity";
fs.mkdirSync(OUT, { recursive: true });

const adb = (...a) => execFileSync("adb", a, { encoding: "utf8", maxBuffer: 64 << 20 }).trim();
const adbQuiet = (...a) => {
  try {
    return adb(...a);
  } catch {
    return "";
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
// a run that stops early (a promise left waiting with nothing else to do) must not pass
let finished = false;
if (require.main === module)
  process.on("exit", (code) => {
    if (!finished && code === 0) {
      console.log("FAIL the test stopped before it finished");
      process.exitCode = 1;
    }
  });
const fail = (what) => {
  console.log("  FAIL " + what);
  problems.push(what);
};
const pass = (what) => console.log("  ok   " + what);
const shot = (name) => {
  fs.writeFileSync(
    path.join(OUT, name + ".png"),
    execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64 << 20 }),
  );
};

/** Java crashes and the page's console errors in the device log since it was cleared */
function deviceErrors() {
  const log = adbQuiet("logcat", "-d", "-v", "brief", "AndroidRuntime:E", "chromium:I", "PocketRocket:W", "*:S");
  const out = [];
  for (const line of log.split("\n")) {
    // (a thread named UiAutomation is Android's uiautomator tool, which this test reads the screen with, not the app's)
    if (/FATAL EXCEPTION(?!: UiAutomation)|Process: com\.dustinlee/.test(line)) out.push(line.trim());
    // the page's process ending counts even when the app starts the page again
    if (/page process ended|Renderer process \(\d+\) crash detected/.test(line)) out.push(line.trim());
    if (/CONSOLE.*(Uncaught|TypeError|ReferenceError|SyntaxError)/.test(line)) out.push(line.trim());
  }
  return out;
}
const alive = () => adbQuiet("shell", "pidof", PKG).length > 0;

/** what the device says happened to the app: whether it runs, crashes, kills, the WebView's own errors, memory */
function deviceDiag(why) {
  console.log(`  ..   device state (${why}): app process ${adbQuiet("shell", "pidof", PKG) || "not running"}`);
  const log = adbQuiet("logcat", "-d", "-b", "main,system,crash", "-v", "brief");
  const keep = log
    .split("\n")
    .filter((l) => !/Scheduling restart of crashed service|Rescheduling restart/.test(l))
    .filter((l) =>
      /FATAL|AndroidRuntime|crash|Crash|died|Died|Killing|lowmemorykiller|lmkd|low memory|Low on memory|kswapd|signal \d+|Render process|renderer|RenderProcessGone|cr_|chromium.*(ERROR|FATAL)|pocketrocket|ANR/.test(
        l,
      ),
    )
    .slice(-50);
  for (const l of keep) console.log("       " + l.trim().slice(0, 240));
  // a native crash's stack: which library it was in (the WebView's, the emulator's graphics, ...)
  const frames = log
    .split("\n")
    .filter((l) => /F\/DEBUG.*(#\d+ pc|signal \d+|Abort message|Cmdline|backtrace)/.test(l))
    .slice(0, 40);
  if (frames.length) console.log("       native crash:");
  for (const l of frames) console.log("       " + l.trim().slice(0, 240));
  const mem = adbQuiet("shell", "cat", "/proc/meminfo")
    .split("\n")
    .filter((l) => !/Scheduling restart of crashed service|Rescheduling restart/.test(l))
    .filter((l) => /MemTotal|MemAvailable/.test(l))
    .join("; ");
  console.log("       " + mem);
}

/** the app's memory use, for the log. Only the app's own process is asked: the WebView's page process runs
 * sandboxed and crashes when asked for a memory report (dumpsys meminfo --package did that on Android 14) */
function appMemory() {
  const m = adbQuiet("shell", "dumpsys", "meminfo", PKG).match(/TOTAL PSS:\s*(\d+)|TOTAL:?\s+(\d+)/);
  const app = m ? +(m[1] || m[2]) : 0;
  const avail = (adbQuiet("shell", "cat", "/proc/meminfo").match(/MemAvailable:\s*(\d+)/) || [])[1];
  return `app ${Math.round(app / 1024)} MB, device free ${Math.round((avail || 0) / 1024)} MB`;
}

/** the app's WebView DevTools socket, forwarded to tcp:9333; null when the app isn't running */
function forwardDevtools() {
  const pid = adbQuiet("shell", "pidof", PKG);
  if (!pid) return null;
  const sock = (adbQuiet("shell", "cat", "/proc/net/unix").match(new RegExp("webview_devtools_remote_" + pid)) ||
    [])[0];
  if (sock) adb("forward", "tcp:9333", "localabstract:" + sock);
  return sock || null;
}

function install(apk) {
  adbQuiet("uninstall", PKG);
  adb("install", "-r", "-g", apk);
}
function launch() {
  adb("logcat", "-c");
  adb("shell", "am", "start", "-W", "-n", ACT);
}

// ---- the files the test hands the app: a design and an altimeter log, made by the built page itself
async function makeFiles() {
  const b = await chromium.launch(),
    p = await b.newPage();
  await p.route(/^https?:/, (r) => r.abort());
  await p.addInitScript(() => {
    window.PR_EXPOSE = true;
    window.PR_NO_ASK = true;
    localStorage.setItem("rfs-disclaimer-v2", JSON.stringify({ accepted: true, version: "2026-11-02" }));
    sessionStorage.setItem("rfs-splash", "1");
  });
  await p.goto("file://" + path.resolve(__dirname, "..", "web", "pocket-rocket-flight-lab.html"));
  await p.waitForTimeout(1500);
  await p.evaluate(() => openExample(EXAMPLES.length - 1));
  await p.waitForTimeout(1500);
  const r = await p.evaluate(() => {
    runNow();
    const o = lastSim.out,
      rows = [];
    for (let i = 0; i < o.t.length && o.t[i] < 60; i++)
      if (!rows.length || o.t[i] - rows[rows.length - 1][0] >= 0.05) rows.push([o.t[i], o.alt[i] / 0.3048]);
    return {
      ork: bldToOrk(BLD, L),
      log:
        "Jolly Logic AltimeterThree\nTime (s),Altitude (ft)\n" +
        rows.map(([t, a]) => `${t.toFixed(2)},${Math.round(a)}`).join("\n"),
      name: BLD.name || "design",
    };
  });
  await b.close();
  const ork = path.join(OUT, "devicetest.ork"),
    log = path.join(OUT, "devicetest-log.csv");
  fs.writeFileSync(ork, r.ork);
  fs.writeFileSync(log, r.log);
  return { ork, log };
}

// ---- Android's file picker: find a file by name on screen (UI Automator's dump) and tap it
function uiNodes() {
  adbQuiet("shell", "uiautomator", "dump", "/sdcard/ui.xml");
  const xml = adbQuiet("shell", "cat", "/sdcard/ui.xml");
  return [...xml.matchAll(/<node [^>]*>/g)].map((m) => {
    const a = (k) => (m[0].match(new RegExp(` ${k}="([^"]*)"`)) || [])[1] || "";
    const b = a("bounds").match(/\d+/g) || [0, 0, 0, 0];
    return { text: a("text"), desc: a("content-desc"), x: (+b[0] + +b[2]) >> 1, y: (+b[1] + +b[3]) >> 1 };
  });
}
async function tapText(re, tries = 8) {
  for (let i = 0; i < tries; i++) {
    const n = uiNodes().find((x) => re.test(x.text) || re.test(x.desc));
    if (n) {
      adb("shell", "input", "tap", String(n.x), String(n.y));
      return true;
    }
    await sleep(1500);
  }
  return false;
}

async function main() {
  console.log(
    "device: " +
      adb("shell", "getprop", "ro.build.version.release") +
      " (API " +
      adb("shell", "getprop", "ro.build.version.sdk") +
      ")",
  );
  const files = DBG ? await makeFiles() : null;

  // ---- 1. the release APK
  if (REL) {
    console.log("release APK");
    install(REL);
    launch();
    await sleep(15000);
    shot("release-start");
    alive() ? pass("release app opens and keeps running") : fail("release app is not running 15 s after opening");
    const e = deviceErrors();
    e.length
      ? fail("release app: " + e.slice(0, 3).join(" | "))
      : pass("release app: no crash or page error in the device log");
  }

  // ---- 2. the debug APK, driven over DevTools
  if (DBG) {
    console.log("debug APK");
    install(DBG);
    launch();
    await sleep(8000);
    const sock = forwardDevtools();
    if (!sock) {
      fail("debug app: no WebView DevTools socket (is WebView debugging on in debug builds?)");
    } else {
      console.log("  ..   connecting to the WebView over DevTools (" + sock + ")");
      // Android WebView's DevTools has no browser contexts, which Playwright's connectOverCDP sets up first, so the
      // page is driven over plain DevTools messages instead
      const errs = [];
      const browser = await cdpPage(
        "http://127.0.0.1:9333",
        (m) => errs.push(m),
        () => {
          deviceDiag("the DevTools connection closed");
          const now = forwardDevtools();
          if (!now) throw new Error("the debug app's process is gone (see the device state above)");
          if (now !== sock) console.log(`  ..   the app restarted: ${sock} → ${now}`);
        },
      );
      const page = browser;
      // past the first-run screens, as a person who has accepted them, with the page's test hooks on (as in
      // tests/walkthrough.js), then a dual-deploy example
      await page.addInitScript(`window.PR_EXPOSE = true; window.PR_NO_ASK = true;
        localStorage.setItem("rfs-disclaimer-v2", JSON.stringify({ accepted: true, version: "2026-11-02" }));
        sessionStorage.setItem("rfs-splash", "1");`);
      await page.reload();
      await sleep(6000);
      // the hooks are there only if the page loaded after the script was set; once more if not
      if (!(await page.evaluate(() => typeof openExample === "function"))) {
        console.log("  ..   page test hooks missing after the reload: reloading again");
        await page.reload();
        await sleep(6000);
        if (!(await page.evaluate(() => typeof openExample === "function")))
          throw new Error("the page's test hooks aren't there after two reloads");
      }
      await page.evaluate(() => {
        const o = window.prToast;
        window.__toasts = [];
        window.prToast = (m) => (window.__toasts.push(m), o(m));
      });
      console.log("  ..   past the first-run screens");
      const pg = page;
      // what the page shows: the design file open, dialogs, its last messages (toasts are recorded as they come)
      const pageState = () =>
        pg.evaluate(() => ({
          file: (typeof SOURCE !== "undefined" && SOURCE && SOURCE.name) || "",
          design: document.documentElement.classList.contains("nodesign") ? "none" : "open",
          sim: typeof lastSim !== "undefined" && !!lastSim,
          dialogs: [...document.querySelectorAll("[role=dialog],.modal,[id$=modal],[id$=confirm]")]
            .filter((m) => !m.hidden && m.getClientRects().length > 0)
            .map((m) => m.id),
          toasts: window.__toasts || [],
        }));
      const focus = () =>
        (adbQuiet("shell", "dumpsys", "window").match(/mCurrentFocus=.*?\{[^ ]+ [^ ]+ ([^}]+)\}/) || [])[1] || "?";

      // a simulation: an example rocket, Launch, the apogee on Results
      console.log("  ..   opening an example and launching it");
      console.log("  ..   memory: " + appMemory());
      await pg.evaluate(() => {
        const d = document.getElementById("legal");
        if (d) d.hidden = true;
        return openExample(EXAMPLES.length - 1);
      });
      await sleep(2000);
      await pg.click("#t-rocket");
      await sleep(800);
      await pg.click("#runbtn");
      await sleep(5000);
      await pg.click("#t-results");
      await sleep(1000);
      const apo = await pg.evaluate(() => document.getElementById("apogee").textContent);
      shot("debug-results");
      /\d/.test(apo)
        ? pass(`a simulation runs (apogee "${apo.replace(/\s+/g, " ").trim()}")`)
        : fail(`no apogee after Launch ("${apo}")`);

      // a dispersion run waits while another app is on the screen (Android has to tell the page) and carries on after
      console.log("  ..   leaving the app during a dispersion run");
      const flights = () =>
        pg.evaluate(() => ({
          n: +(/^Flying (\d+) of/.exec(document.getElementById("mcmsg").textContent) || [0, 0])[1],
          hidden: document.hidden,
        }));
      await pg.evaluate(() => {
        window.mcNWas = L.mcN;
        L.mcN = 1000;
        runNow("anyway");
      });
      await sleep(3000);
      for (let i = 0; i < 30 && !(await flights()).n; i++) await sleep(500);
      adb("shell", "input", "keyevent", "KEYCODE_HOME");
      await sleep(6000);
      const left = await flights();
      await sleep(5000);
      const still = await flights();
      adb("shell", "am", "start", "-n", ACT);
      await sleep(6000);
      const back = await flights();
      left.n > 0 && left.hidden && still.n === left.n && !back.hidden && back.n > still.n
        ? pass(`a dispersion run waits while the app is left (${left.n}, ${still.n}, then ${back.n} flights)`)
        : fail(`leaving the app during a dispersion run: ${JSON.stringify([left, still, back])}`);
      // the number of flights goes back: a changed one is an unsaved change, asked about before another file is opened (evaluate
      // here takes no arguments)
      await pg.evaluate(() => {
        document.getElementById("mccancel").click();
        L.mcN = window.mcNWas;
      });
      await sleep(1000);

      // a design file, through Open design file and Android's file picker
      console.log("  ..   opening a design file through the file picker");
      console.log("  ..   memory: " + appMemory());
      adb("push", files.ork, "/sdcard/Download/devicetest.ork");
      adbQuiet(
        "shell",
        "am",
        "broadcast",
        "-a",
        "android.intent.action.MEDIA_SCANNER_SCAN_FILE",
        "-d",
        "file:///sdcard/Download/devicetest.ork",
      );
      await pg.click("#t-rocket");
      await sleep(800);
      const before = (await pageState()).file;
      await pg.click('label[for="orkfile"]');
      await sleep(3000);
      shot("debug-picker");
      console.log(`  ..   after Open design file: ${focus()}; page ${JSON.stringify(await pageState())}`);
      console.log(
        "  ..   on screen: " +
          uiNodes()
            .map((n) => n.text || n.desc)
            .filter(Boolean)
            .slice(0, 25)
            .join(" | "),
      );
      let found = await tapText(/^devicetest\.ork$/, 3);
      if (!found) {
        // not among the recent files: through the picker's menu to Downloads
        (await tapText(/Show roots|Open navigation drawer/i, 2)) && (await sleep(1000));
        await tapText(/^Downloads?$/i, 3);
        await sleep(1500);
        found = await tapText(/^devicetest\.ork$/, 4);
      }
      if (!found) fail("the file picker didn't show devicetest.ork");
      await sleep(5000);
      shot("debug-design-opened");
      const opened = await pageState();
      console.log(`  ..   after picking the file: ${focus()}; page ${JSON.stringify(opened)}`);
      found && /devicetest/.test(opened.file)
        ? pass(`the design file opened (${opened.file})`)
        : found && fail(`the design file didn't open (file open before "${before}", after "${opened.file}")`);

      console.log("  ..   sharing an altimeter log to the app");
      console.log("  ..   memory: " + appMemory());
      // an altimeter log shared from another app (put where the app may read it: its own files, through run-as,
      // which debug builds allow; a real share hands the app a content:// link with permission to read it)
      adb("push", files.log, "/data/local/tmp/devicetest-log.csv");
      adb("shell", "run-as", PKG, "sh", "-c", "'mkdir -p files && cp /data/local/tmp/devicetest-log.csv files/'");
      const own = adb("shell", "run-as", PKG, "pwd");
      adb(
        "shell",
        "am",
        "start",
        "-a",
        "android.intent.action.SEND",
        "-t",
        "text/csv",
        "--eu",
        "android.intent.extra.STREAM",
        `file://${own}/files/devicetest-log.csv`,
        "-n",
        ACT,
      );
      await sleep(5000);
      shot("debug-shared-log");
      console.log(
        "  ..   the app's files: " + adbQuiet("shell", "run-as", PKG, "ls", "-l", "files").replace(/\n/g, " | "),
      );
      console.log(
        "  ..   app log: " +
          adbQuiet("logcat", "-d", "-v", "brief", "PocketRocket:V", "*:S")
            .split("\n")
            .filter((l) => /PocketRocket/.test(l))
            .slice(-5)
            .join(" | "),
      );
      console.log(`  ..   after the share: ${focus()}; page ${JSON.stringify(await pageState())}`);
      const log = await pg.evaluate(() => ({
        open: !document.getElementById("altmodal").hidden,
        title: document.getElementById("alttitle")?.textContent,
      }));
      log.open
        ? pass("a shared altimeter log opens the log screen")
        : fail("a shared altimeter log didn't open the log screen");

      console.log("  ..   memory at the end: " + appMemory());
      errs.length ? fail("page errors: " + errs.slice(0, 3).join(" | ")) : pass("no page errors");
      await browser.close().catch(() => {});
    }
    alive() ? pass("debug app still running") : fail("debug app stopped");
    const e = deviceErrors();
    e.length ? fail("debug app: " + e.slice(0, 3).join(" | ")) : pass("debug app: no crash in the device log");
  }

  console.log(`screenshots in ${path.relative(process.cwd(), OUT)}`);
  if (problems.length) {
    console.log(`${problems.length} problem(s)`);
    process.exit(1);
  }
  finished = true;
  console.log("no problems");
}

// A page in Android WebView, over DevTools: evaluate(fn) runs fn in the page and returns its value; click(selector)
// clicks the first visible match as a tap would (counted as a user's gesture, so a file picker may open);
// onError gets uncaught page errors. The WebView may close its DevTools connection (on a reload, say): the next
// step then reconnects, sets the connection up again (scripts for new pages too) and is tried once more; each
// close is logged with the step that was waiting and the WebView's reason.
async function cdpPage(base, onError, beforeReconnect) {
  const within = (pr, ms, what) => {
    let t;
    return Promise.race([
      pr,
      new Promise((_, no) => (t = setTimeout(() => no(new Error(`no answer in ${ms / 1000} s: ${what}`)), ms))),
    ]).finally(() => clearTimeout(t));
  };
  const initScripts = [];
  let ws = null,
    id = 0,
    reconnects = 0;
  const waiting = new Map();
  const CLOSED = "the WebView closed its DevTools connection";

  async function connect() {
    const list = await within(
      fetch(base + "/json").then((r) => r.json()),
      30000,
      "the WebView's DevTools page list",
    );
    const t = list.find((x) => x.type === "page" && x.webSocketDebuggerUrl) || list.find((x) => x.webSocketDebuggerUrl);
    if (!t) throw new Error("no page in the WebView's DevTools list: " + JSON.stringify(list).slice(0, 300));
    const sock = new WebSocket(t.webSocketDebuggerUrl);
    await within(
      new Promise((ok, no) => {
        sock.onopen = ok;
        sock.onerror = () => no(new Error("couldn't open the WebView's DevTools connection"));
      }),
      30000,
      "opening the WebView's DevTools connection",
    );
    sock.onclose = (ev) => {
      if (ws !== sock) return;
      ws = null;
      const steps = [...waiting.values()].map((w) => w.method).join(", ") || "nothing";
      console.log(`  ..   ${CLOSED} (code ${ev.code}${ev.reason ? ", " + ev.reason : ""}; waiting on ${steps})`);
      for (const w of waiting.values()) w.no(new Error(CLOSED));
      waiting.clear();
    };
    sock.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waiting.has(m.id)) {
        const w = waiting.get(m.id);
        waiting.delete(m.id);
        m.error ? w.no(new Error(m.error.message)) : w.ok(m.result);
      } else if (m.method === "Runtime.exceptionThrown") {
        const d = m.params.exceptionDetails;
        onError((d.exception && d.exception.description) || d.text);
      }
    };
    ws = sock;
    await raw("Runtime.enable");
    await raw("Page.enable");
    for (const src of initScripts) await raw("Page.addScriptToEvaluateOnNewDocument", { source: src });
  }

  const raw = (method, params = {}) =>
    within(
      new Promise((ok, no) => {
        if (!ws) return no(new Error(CLOSED));
        waiting.set(++id, { ok, no, method });
        ws.send(JSON.stringify({ id, method, params }));
      }),
      60000,
      method,
    );

  // a step, reconnecting first if the connection has gone, and once more if it goes while waiting
  async function send(method, params = {}, again = true) {
    if (!ws) {
      if (++reconnects > 5) throw new Error(CLOSED + " too many times");
      console.log("  ..   reconnecting to the WebView");
      await sleep(2000);
      if (beforeReconnect) await beforeReconnect();
      await connect();
    }
    try {
      return await raw(method, params);
    } catch (e) {
      if (e.message !== CLOSED || !again) throw e;
      return send(method, params, false);
    }
  }

  await connect();
  const run = async (expr) => {
    const r = await send("Runtime.evaluate", {
      expression: expr,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (r.exceptionDetails)
      throw new Error(
        (r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text,
      );
    return r.result.value;
  };
  return {
    evaluate: (fn) => run(`(${fn})()`),
    async addInitScript(src) {
      initScripts.push(src);
      await send("Page.addScriptToEvaluateOnNewDocument", { source: src });
    },
    // a reload can take the connection with it: that counts as done
    reload: () =>
      send("Page.reload", {}, false).catch((e) => {
        if (e.message !== CLOSED) throw e;
      }),
    async click(sel) {
      const ok = await run(`(() => {
        const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.offsetParent !== null);
        if (!el) return false;
        el.click();
        return true;
      })()`);
      if (!ok) throw new Error("nothing visible to click: " + sel);
    },
    dropForTest: () => ws && ws.close(),
    close: async () => {
      const w = ws;
      ws = null;
      w && w.close();
    },
  };
}

module.exports = { makeFiles };
if (require.main === module)
  main().catch((e) => {
    console.log("FAIL " + e.message);
    try {
      deviceDiag("after the failure");
    } catch {
      /* no device */
    }
    try {
      shot("error");
    } catch {
      /* no device */
    }
    process.exit(1);
  });

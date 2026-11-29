#!/usr/bin/env node
/*
 * Builds the installable web app (a Progressive Web App), made for iPhones, which have no APK: a folder to put on any
 * HTTPS web server (the Release workflow puts it on GitHub Pages). Opened in Safari and added to the Home Screen, it
 * runs full screen and works with no network, like the Android app.
 *
 *   node build.js && node tools/build-step-kernel.js && node tools/build-pwa.js [folder]     (default: web/pwa)
 *
 * The folder holds the same page as the web version (web/pocket-rocket-flight-lab.html) with, as in the Android app,
 * its fonts and PDF library switched to copies beside it, plus what makes it installable:
 *
 *   index.html             the page: a viewport, the manifest and icon links, the install hint, the worker's start-up
 *                          and a notice for iPhones too old to run it (before iOS 16.4)
 *   manifest.webmanifest   the app's name, colours and icons
 *   sw.js                  the service worker (pwa/sw.js) that keeps the app on the phone
 *   icons/                 pwa/icons: the Home Screen icons, cut from the Android launcher icon
 *   fonts/, jspdf.umd.min.js, step-kernel.js and the licences
 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const ROOT = path.join(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "web", "pwa"));
const ASSETS = path.join(ROOT, "android", "app", "src", "main", "assets");
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8");
const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

const build = (read("src", "js", "core", "start.js").match(/APP_BUILD = "(\d+)"/) || [])[1];
if (!build) throw new Error("no APP_BUILD in src/js/core/start.js");

// ---- the page ----
const web = read("web", "pocket-rocket-flight-lab.html");
const styleAt = web.indexOf("<style>");
if (styleAt < 0) throw new Error("no <style> in the built page");
const JSPDF_CDN = '<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>';
if (!web.includes(JSPDF_CDN)) throw new Error("the built page doesn't load jsPDF the way this script expects");
const head =
  web
    .slice(0, styleAt)
    .replace(/<meta name="claude:viewport-fit-sides"[^>]*>\n?/, "")
    .replace(/<link rel="(preconnect|stylesheet)" href="https:\/\/fonts[^>]*>\n?/g, "") +
  // maximum-scale=1 stops iOS zooming in on a field when it is tapped (pinch zoom still works there)
  '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">\n' +
  '<link rel="manifest" href="manifest.webmanifest">\n' +
  '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">\n' +
  '<link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png">\n' +
  '<meta name="mobile-web-app-capable" content="yes">\n' +
  '<meta name="apple-mobile-web-app-capable" content="yes">\n' +
  '<meta name="apple-mobile-web-app-title" content="Flight Lab">\n' +
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">\n' +
  '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#edf0f2">\n' +
  '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0f151b">\n';
const startUp = `
<script>/* the installed web app: keep a copy on the phone, say when a new build has arrived, and show iPhone owners how to install */
(function(){
  // the app's script needs a browser from 2023 or later (iOS 16.4): say so instead of showing a page that does nothing
  if(typeof DecompressionStream==="undefined"){
    addEventListener("load",()=>{
      const d=document.createElement("div");
      d.id="pwaold";
      d.style.cssText="position:fixed;inset:0;z-index:99;background:#15202A;color:#fff;padding:72px 24px;font:17px/1.5 system-ui,sans-serif";
      d.textContent="Pocket Rocket Flight Lab needs iOS 16.4 or later. Update your iPhone in Settings > General > Software Update, then open this page again.";
      document.body.appendChild(d);
    });
    return;
  }
  if("serviceWorker" in navigator){
    const had=!!navigator.serviceWorker.controller;
    addEventListener("load",()=>{
      navigator.serviceWorker.register("sw.js").then(r=>{
        document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")r.update().catch(()=>{});});
      }).catch(()=>{});
    });
    navigator.serviceWorker.addEventListener("controllerchange",()=>{
      if(had&&!window.prUpdating&&window.prToast)window.prToast("A new build is ready. Close and reopen the app to use it.");
    });
  }
  try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist();}catch(e){}
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  const installed=navigator.standalone===true||(window.matchMedia&&matchMedia("(display-mode: standalone)").matches);
  let seen=false;try{seen=localStorage.getItem("rfs-pwa-hint")==="1";}catch(e){}
  if(!ios||installed||seen)return;
  const quiet=()=>["splash","legal"].every(id=>{const el=document.getElementById(id);if(!el||el.hidden)return true;const cs=getComputedStyle(el);return cs.display==="none"||cs.visibility==="hidden";});
  const show=()=>{
    if(!quiet())return setTimeout(show,1500);
    const b=document.createElement("div");
    b.id="pwahint";b.setAttribute("role","status");
    b.style.cssText="position:fixed;z-index:60;left:max(12px,env(safe-area-inset-left));right:max(12px,env(safe-area-inset-right));top:calc(12px + env(safe-area-inset-top));display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:12px;background:var(--panel);color:var(--ink);border:1px solid var(--line);box-shadow:0 12px 32px rgba(0,0,0,.3);font:500 .92rem/1.4 var(--f-body)";
    b.innerHTML='<span style="flex:1"><b>Install this app.</b> In Safari, tap the Share button, then <b>Add to Home Screen</b>. It then opens full screen and works with no signal.</span><button type="button" aria-label="Close" style="border:0;background:none;color:inherit;font-size:1.3rem;line-height:1;padding:2px 6px">×</button>';
    b.querySelector("button").onclick=()=>{b.remove();try{localStorage.setItem("rfs-pwa-hint","1");}catch(e){}};
    document.body.appendChild(b);
  };
  addEventListener("load",()=>setTimeout(show,2500));
})();
</script>
`;
const html =
  '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">\n' +
  head +
  "<style>" +
  read("android", "app", "src", "main", "fontface.css") +
  web.slice(styleAt + 7).replace(JSPDF_CDN, '<script src="jspdf.umd.min.js"></script>') +
  startUp;
if (html.includes("fonts.googleapis") || /<script src="https?:\/\//.test(html))
  throw new Error("the app page still loads something from the internet at start-up");

// ---- the folder ----
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "fonts"), { recursive: true });
fs.mkdirSync(path.join(OUT, "icons"), { recursive: true });
fs.writeFileSync(path.join(OUT, "index.html"), html);
const copy = (from, to) => fs.copyFileSync(from, path.join(OUT, to));
copy(path.join(ASSETS, "jspdf.umd.min.js"), "jspdf.umd.min.js");
for (const f of fs.readdirSync(path.join(ASSETS, "fonts")).sort()) copy(path.join(ASSETS, "fonts", f), "fonts/" + f);
for (const f of fs.readdirSync(path.join(ROOT, "pwa", "icons")).sort())
  copy(path.join(ROOT, "pwa", "icons", f), "icons/" + f);
copy(path.join(ROOT, "web", "step-kernel.js"), "step-kernel.js");
copy(path.join(ASSETS, "COPYING.txt"), "COPYING.txt");
copy(path.join(ASSETS, "LICENSES.txt"), "LICENSES.txt");
copy(path.join(ROOT, "node_modules", "replicad-opencascadejs", "LICENSE"), "step-kernel-LICENSE-LGPL-2.1.txt");
// GitHub Pages: serve the folder as it is
fs.writeFileSync(path.join(OUT, ".nojekyll"), "");

fs.writeFileSync(
  path.join(OUT, "manifest.webmanifest"),
  JSON.stringify(
    {
      id: "./",
      name: "Pocket Rocket Flight Lab",
      short_name: "Flight Lab",
      description: "A flight simulator for hobby and high-power rockets that runs on a phone.",
      start_url: "./",
      scope: "./",
      display: "standalone",
      orientation: "any",
      background_color: "#15202A",
      theme_color: "#15202A",
      icons: [
        { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    null,
    2,
  ) + "\n",
);

// ---- the service worker: every file the app needs to open, and a fingerprint of them all ----
const kept = ["manifest.webmanifest", "jspdf.umd.min.js"]
  .concat(fs.readdirSync(path.join(OUT, "fonts")).map((f) => "fonts/" + f))
  .concat(fs.readdirSync(path.join(OUT, "icons")).map((f) => "icons/" + f))
  .sort();
const hash = crypto.createHash("sha256");
for (const f of ["index.html", ...kept]) hash.update(f + "\0" + sha(fs.readFileSync(path.join(OUT, f))) + "\n");
const sw = read("pwa", "sw.js")
  .replace("@@BUILD", build)
  .replace("@@HASH", hash.digest("hex").slice(0, 16))
  .replace("@@KERNEL_HASH", sha(fs.readFileSync(path.join(OUT, "step-kernel.js"))).slice(0, 16))
  .replace("@@FILES", JSON.stringify(["./", ...kept]));
if (sw.includes("@@")) throw new Error("pwa/sw.js has a placeholder this script didn't fill");
fs.writeFileSync(path.join(OUT, "sw.js"), sw);

const size = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).reduce((n, d) => {
    const p = path.join(dir, d.name);
    return n + (d.isDirectory() ? size(p) : fs.statSync(p).size);
  }, 0);
console.log(
  `built ${path.relative(process.cwd(), OUT) || OUT}: build ${build}, ${(size(OUT) / 1048576).toFixed(1)} MB (${kept.length + 1} files kept on the phone, plus step-kernel.js on first use)`,
);

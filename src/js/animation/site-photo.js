/**
 * The launch site's aerial photo for the 3D flight view: two squares centred on the pad (a near, sharp one and a far,
 * coarse one) from the U.S. Geological Survey's imagery service (The National Map; public domain), and the terrain under
 * it from the Survey's 3D Elevation Program. Where the Survey has no photo or no heights (outside the United States, and over some U.S. military bases), they
 * come from worldwide sources instead (world-map.js).
 * A site's photo is fetched once, when the 3D view first opens there with a connection, and kept on the device, so it
 * is there at the field without one.
 */
import { mercSquare, worldHeights, worldPhoto } from "./world-map.js";
import { store } from "../core/storage.js";
import { prFetchBytes, prFetchText } from "../weather/forecast.js";
/** Half the width of each square on the ground, m, and the picture's size, px. */
const PHOTO_NEAR = 400,
  PHOTO_FAR = 6000,
  PHOTO_PX = 2048;
/**
 * The terrain's squares of ground heights, finest first: [half the square's width on the ground (m), heights along
 * each side]. The finest covers the field around the pad, the next the far photo, the last the skyline.
 */
const TERRAIN = [
  [800, 129],
  [6000, 193],
  [40000, 161],
];
/** The USGS elevation service's heights-of-an-area request (3D Elevation Program). */
const TERRAIN_URL = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage";
/** The USGS imagery service's picture-of-an-area request. */
const PHOTO_URL = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export";
/** The USGS imagery service's list of the tiles it has. */
const COVER_URL = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tilemap";
/**
 * The photo in hand: the site it is of (key), its two pictures once they have arrived, and whether it is being fetched.
 */
const PHOTO = {
  key: null,
  near: null,
  far: null,
  nearHalf: PHOTO_NEAR,
  farHalf: PHOTO_FAR,
  busy: false,
  failed: false,
  fresh: false,
  terrain: null,
  flat: false,
  src: null,
};
/** Those to tell when a picture of the photo arrives. */
let photoWaiting = [];
/**
 * Whether the site photo is wanted (the 3D view's Site photo box; on until it is unticked).
 * @returns {boolean}
 */
export const sitePhotoOn = () => store.get("rfs-site-photo", true) !== false;
/**
 * The request for a square of ground around a place, in the web maps' own projection (Web Mercator), in which a small
 * square on the ground is a square in the picture: its half-width there is the ground's over the cosine of latitude.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {number} half half the square's width on the ground, m
 * @returns {string}
 */
const photoUrl = (lat, lon, half) =>
  `${PHOTO_URL}?bbox=${mercSquare(lat, lon, half).bbox}&bboxSR=3857&imageSR=3857&size=${PHOTO_PX},${PHOTO_PX}&format=jpg&transparent=false&f=image`;
/**
 * The device's store of site photos (IndexedDB), or null where there is none.
 * @returns {Promise<IDBDatabase|null>}
 */
function photoDb() {
  return new Promise((res) => {
    try {
      const q = indexedDB.open("prfl-site-photo", 1);
      q.onupgradeneeded = () => q.result.createObjectStore("photo");
      q.onsuccess = () => res(q.result);
      q.onerror = () => res(null);
    } catch (e) {
      res(null);
    }
  });
}
/**
 * A site's saved pictures, if the device has them.
 * @param {string} key the site
 * @returns {Promise<{near:Uint8Array, far:Uint8Array}|null>}
 */
async function photoSaved(key) {
  const db = await photoDb();
  if (!db) return null;
  return new Promise((res) => {
    try {
      const q = db.transaction("photo").objectStore("photo").get(key);
      q.onsuccess = () => res(q.result || null);
      q.onerror = () => res(null);
    } catch (e) {
      res(null);
    }
  });
}
/**
 * Keeps a site's pictures and heights on the device. Every site's are kept (about 2 MB each), until its saved site
 * is deleted or the app's data is cleared.
 * @param {string} key the site
 * @param {{near:Uint8Array, far:Uint8Array, terrain?:Uint8Array[]}} rec
 */
async function photoKeep(key, rec) {
  const db = await photoDb();
  if (!db) return;
  try {
    db.transaction("photo", "readwrite")
      .objectStore("photo")
      .put({ ...rec, at: Date.now() }, key);
  } catch (e) {}
}
/**
 * Forgets a site's photo and terrain (its saved site has been deleted).
 * @param {number} lat degrees
 * @param {number} lon degrees
 */
export async function sitePhotoDrop(lat, lon) {
  if (lat == null || lon == null || !isFinite(lat) || !isFinite(lon)) return;
  const key = photoKey(lat, lon);
  if (PHOTO.key === key && !PHOTO.busy) PHOTO.key = null;
  const db = await photoDb();
  if (!db) return;
  try {
    db.transaction("photo", "readwrite").objectStore("photo").delete(key);
  } catch (e) {}
}
/**
 * The name a site's photo is kept under: its coordinates to four decimal places (about 11 m).
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @returns {string}
 */
export const photoKey = (lat, lon) => `${(+lat).toFixed(4)},${(+lon).toFixed(4)}`;
/**
 * A JPEG's bytes as a picture the graphics card can take.
 * @param {Uint8Array} bytes
 * @returns {Promise<ImageBitmap|HTMLImageElement>}
 */
function photoDecode(bytes) {
  const blob = new Blob([bytes], { type: "image/jpeg" });
  if (typeof createImageBitmap === "function") return createImageBitmap(blob);
  return new Promise((res, rej) => {
    const im = new Image(),
      u = URL.createObjectURL(blob);
    im.onload = () => {
      URL.revokeObjectURL(u);
      res(im);
    };
    im.onerror = () => rej(new Error("not a picture"));
    im.src = u;
  });
}
/**
 * The request for a square of ground heights around a place (USGS 3D Elevation Program): n by n heights in metres, as
 * plain numbers (32-bit floats, row by row from the north).
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {number} half half the square's width on the ground, m
 * @param {number} n heights along each side
 * @returns {string}
 */
const terrainUrl = (lat, lon, half, n) =>
  `${TERRAIN_URL}?bbox=${mercSquare(lat, lon, half).bbox}&bboxSR=3857&imageSR=3857&size=${n},${n}&format=bsq&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image`;
/**
 * Asks a USGS service, and once more a moment later if it fails: about one request in twenty does.
 * @param {string} url
 * @returns {Promise<Uint8Array>}
 */
const askUsgs = (url) =>
  prFetchBytes(url).catch(() => new Promise((res) => setTimeout(res, 1200)).then(() => prFetchBytes(url)));
/**
 * Whether the USGS has aerial photos of a place. Where it has none, its service still answers with a picture, blurred
 * beyond use, so it is asked first whether it has the place's tile at a street's scale.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @returns {Promise<boolean|null>} null if it couldn't be told
 */
async function usgsHas(lat, lon) {
  const n = 2 ** 16,
    x = Math.min(n - 1, Math.floor(((lon + 180) / 360) * n)),
    y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  try {
    const a = JSON.parse(await prFetchText(`${COVER_URL}/16/${y}/${x}/1/1?f=json`));
    if (a.error) return a.error.code === 422 ? false : null; // "Tiles not present"
    return Array.isArray(a.data) ? !!a.data[0] : null;
  } catch (e) {
    return null;
  }
}
/**
 * A picture on a canvas.
 * @param {ImageBitmap|HTMLImageElement} img
 * @param {number} px the canvas's size
 * @returns {CanvasRenderingContext2D}
 */
function onCanvas(img, px) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = px;
  const c = cv.getContext("2d", { willReadFrequently: true });
  c.drawImage(img, 0, 0, px, px);
  return c;
}
/** The side of the blocks a photo is checked in for blank ground, px. */
const BLANK_PX = 32,
  /** The share of a photo that has to be blank before it is filled. */
  BLANK_SHARE = 0.002;
/**
 * Where a USGS photo is blank: past the edge of its cover the service leaves plain white, every pixel alike, which no
 * photo of real ground is.
 * @param {Uint8ClampedArray} d the picture's pixels
 * @param {number} px its size
 * @returns {{at:Uint8Array, share:number}} the blank blocks, and the share of the picture they are
 */
function photoBlank(d, px) {
  const n = Math.floor(px / BLANK_PX),
    at = new Uint8Array(n * n);
  let count = 0;
  for (let b = 0; b < n * n; b++) {
    const y0 = Math.floor(b / n) * BLANK_PX,
      x0 = (b % n) * BLANK_PX;
    let lo = 255,
      hi = 0;
    for (let y = y0; y < y0 + BLANK_PX && lo >= 250 && hi - lo < 3; y++)
      for (let x = x0; x < x0 + BLANK_PX; x++)
        for (let k = (y * px + x) * 4, e = k + 3; k < e; k++) {
          if (d[k] < lo) lo = d[k];
          if (d[k] > hi) hi = d[k];
        }
    if (lo >= 250 && hi - lo < 3) {
      at[b] = 1;
      count++;
    }
  }
  return { at, share: count / (n * n) };
}
/**
 * Fills a USGS photo's blank ground with the satellite picture of the same square (near a border).
 * @param {CanvasRenderingContext2D} c the photo
 * @param {ImageData} im its pixels
 * @param {Uint8Array} at its blank blocks
 * @param {ImageBitmap|HTMLImageElement} world
 * @returns {Promise<Uint8Array>} a JPEG
 */
async function photoFill(c, im, at, world) {
  const px = im.width,
    n = Math.floor(px / BLANK_PX),
    w = onCanvas(world, px).getImageData(0, 0, px, px).data,
    d = im.data;
  for (let b = 0; b < n * n; b++) {
    const r = Math.floor(b / n),
      q = b % n;
    // a blank block, or one beside it, where the photo's ragged edge runs
    let near = false;
    for (let i = Math.max(0, r - 1); i <= Math.min(n - 1, r + 1); i++)
      for (let j = Math.max(0, q - 1); j <= Math.min(n - 1, q + 1); j++) near = near || !!at[i * n + j];
    if (!near) continue;
    for (let y = r * BLANK_PX; y < (r + 1) * BLANK_PX; y++)
      for (let x = q * BLANK_PX; x < (q + 1) * BLANK_PX; x++) {
        const k = (y * px + x) * 4;
        if (at[b] || Math.min(d[k], d[k + 1], d[k + 2]) >= 244) for (let e = 0; e < 3; e++) d[k + e] = w[k + e];
      }
  }
  c.putImageData(im, 0, 0);
  const blob = await new Promise((res) => c.canvas.toBlob(res, "image/jpeg", 0.9));
  if (!blob) throw new Error("no picture");
  return new Uint8Array(await blob.arrayBuffer());
}
/** The satellite pictures' sizes, px: at about 10 m to a pixel, more would only be larger files. */
const WORLD_NEAR_PX = 512,
  WORLD_FAR_PX = 1280;
/**
 * Fetches a site's two pictures: the USGS's where it has them, the satellite's where it doesn't.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @returns {Promise<{near:Uint8Array, far:Uint8Array, photo?:string}>} photo: "usgs", "world" or "both"; left out when
 *   it couldn't be told, to be looked at again
 */
async function photoFetch(lat, lon) {
  const world = (k) =>
      k === "near" ? worldPhoto(lat, lon, PHOTO_NEAR, WORLD_NEAR_PX) : worldPhoto(lat, lon, PHOTO_FAR, WORLD_FAR_PX),
    worldBoth = async () => {
      const [near, far] = await Promise.all([world("near"), world("far")]);
      await Promise.all([photoDecode(near), photoDecode(far)]);
      return { near, far, photo: "world" };
    },
    has = await usgsHas(lat, lon);
  if (has === false) return worldBoth();
  const got = {};
  [got.near, got.far] = await Promise.all([
    askUsgs(photoUrl(lat, lon, PHOTO_NEAR)),
    askUsgs(photoUrl(lat, lon, PHOTO_FAR)),
  ]);
  const blank = {};
  let filled = false,
    left = false;
  for (const k of ["near", "far"]) {
    // only a real picture is kept: the service answers a failed request with a page of text
    const c = onCanvas(await photoDecode(got[k]), PHOTO_PX),
      im = c.getImageData(0, 0, PHOTO_PX, PHOTO_PX),
      B = photoBlank(im.data, PHOTO_PX);
    blank[k] = B.share;
    if (B.share < BLANK_SHARE) continue;
    try {
      const w = await world(k),
        img = await photoDecode(w);
      got[k] = B.share > 0.995 ? w : await photoFill(c, im, B.at, img);
      filled = true;
    } catch (e) {
      if (B.share > 0.5) throw e; // mostly blank: no use without it
      left = true;
    }
  }
  if (blank.near > 0.995 && blank.far > 0.995) return { ...got, photo: "world" };
  return has == null || left ? got : { ...got, photo: filled ? "both" : "usgs" };
}
/**
 * Whether a square of heights from the USGS has none: outside its cover the service answers zero everywhere.
 * @param {Uint8Array} b 32-bit floats
 * @returns {boolean}
 */
const noHeights = (b) => !!b && b.length > 0 && b.every((v) => v === 0);
/**
 * Fetches a site's three squares of heights: the USGS's where it has them (it covers Canada and Mexico too), the
 * worldwide ones where it doesn't, or where it doesn't answer for a site outside its photos.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {string} [photo] whose photo the site has
 * @returns {Promise<{terrain:Uint8Array[], land:string}>} land: "usgs" or "world"
 */
async function terrainFetch(lat, lon, photo) {
  const ask = ([half, n]) =>
    askUsgs(terrainUrl(lat, lon, half, n)).then((b) => {
      if (b.length < n * n * 4) throw new Error("no heights");
      return b.slice(0, n * n * 4); // the heights alone, without the file's trailing mask
    });
  try {
    const first = await ask(TERRAIN[0]);
    if (!noHeights(first)) return { terrain: [first, ...(await Promise.all(TERRAIN.slice(1).map(ask)))], land: "usgs" };
  } catch (e) {
    if (photo !== "world") throw e; // a U.S. site waits for the better heights
  }
  const sq = await Promise.all(TERRAIN.map(([half, n]) => worldHeights(lat, lon, half, n))),
    n0 = TERRAIN[0][1],
    pad = sq[0][((n0 - 1) / 2) * n0 + (n0 - 1) / 2],
    sea = Math.min(0, pad - 5); // the sea's own level, not its floor (land below sea level keeps its height)
  return {
    terrain: sq.map((h) => {
      const b = new DataView(new ArrayBuffer(h.length * 4));
      h.forEach((v, i) => b.setFloat32(i * 4, Math.max(sea, v), true));
      return new Uint8Array(b.buffer);
    }),
    land: "world",
  };
}
/**
 * The terrain's squares of heights from the service's bytes, measured from the pad's own height (the middle of the
 * finest square), so the pad is at zero. A height the service has none for (sea, outside its cover) counts as the
 * pad's.
 * @param {Uint8Array[]} raw one answer for each square of TERRAIN
 * @returns {{half:number, n:number, h:Float32Array}[]}
 */
function terrainDecode(raw) {
  const sq = raw.map((b, k) => {
    const [half, n] = TERRAIN[k];
    if (!b || b.length < n * n * 4) throw new Error("no heights");
    const dv = new DataView(b.buffer, b.byteOffset, n * n * 4),
      h = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) h[i] = dv.getFloat32(i * 4, true);
    return { half, n, h };
  });
  const a = sq[0],
    pad = a.h[((a.n - 1) / 2) * a.n + (a.n - 1) / 2];
  if (!isFinite(pad) || Math.abs(pad) > 9000) throw new Error("no heights");
  for (const q of sq)
    for (let i = 0; i < q.h.length; i++) q.h[i] = isFinite(q.h[i]) && Math.abs(q.h[i]) < 9000 ? q.h[i] - pad : 0;
  return sq;
}
/**
 * The launch site's photo and terrain: what has arrived so far. The first call for a site starts getting them (from
 * the device if they were kept, otherwise from the map services), the photo first; onLoad is called as each part
 * arrives.
 * @param {number|null} lat launch site latitude, degrees (null: no site set)
 * @param {number|null} lon longitude
 * @param {function():void} [onLoad]
 * @returns {{near:object|null, far:object|null, nearHalf:number, farHalf:number, terrain:object[]|null,
 *   src:{photo:string, land:string}|null}|null} src: whose they are ("usgs", "world" or, for the photo, "both"); null
 *   with no site, or with the site photo switched off
 */
export function sitePhoto(lat, lon, onLoad) {
  if (lat == null || lon == null || !isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 84 || !sitePhotoOn())
    return null; // the web maps stop short of the poles
  const key = photoKey(lat, lon);
  if (PHOTO.key !== key) {
    Object.assign(PHOTO, {
      key,
      near: null,
      far: null,
      terrain: null,
      flat: false,
      src: null,
      busy: false,
      failed: false,
      fresh: false,
    });
    photoWaiting = [];
  }
  const done = () => PHOTO.near && PHOTO.far && (PHOTO.terrain || PHOTO.flat);
  // whoever asks while it is on its way is told when it arrives
  if (onLoad && !PHOTO.failed && !done() && !photoWaiting.includes(onLoad)) photoWaiting.push(onLoad);
  if (!PHOTO.busy && !PHOTO.failed && !done()) {
    PHOTO.busy = true;
    (async () => {
      try {
        let rec = (await photoSaved(key)) || {};
        // kept by a build before 356 outside the USGS's cover: a blur on flat ground
        if (!rec.photo && rec.terrain && noHeights(rec.terrain[0].subarray(0, TERRAIN[0][1] ** 2 * 4))) rec = {};
        const getPhoto = async () => {
            const { photo, ...pics } = await photoFetch(lat, lon);
            rec = { ...rec, ...pics, photo };
            await photoKeep(key, rec);
            if (PHOTO.key === key) PHOTO.fresh = true; // just fetched, not from the device's store
          },
          show = async () => {
            for (const k of ["far", "near"]) {
              const img = await photoDecode(rec[k]);
              if (PHOTO.key !== key) return;
              PHOTO[k] = img;
              PHOTO.src = { photo: rec.photo || "usgs", land: rec.land || "usgs" };
              for (const f of photoWaiting.slice()) f();
            }
          };
        if (!rec.near || !rec.far) await getPhoto();
        else if (!rec.photo) {
          // kept by a build before 356, or when it couldn't be told whose it should be: is any of it blank?
          let blank = rec.land === "world";
          for (const k of ["near", "far"])
            if (!blank) {
              const c = onCanvas(await photoDecode(rec[k]), PHOTO_PX);
              blank = photoBlank(c.getImageData(0, 0, PHOTO_PX, PHOTO_PX).data, PHOTO_PX).share >= BLANK_SHARE;
            }
          if (blank)
            await getPhoto().catch(() => {}); // no connection: what there is, until there is one
          // without its terrain yet, it may still be a blur from outside the cover: told below, once that comes
          else if (rec.terrain) photoKeep(key, (rec = { ...rec, photo: "usgs" }));
        }
        await show();
        if (PHOTO.key !== key) return;
        // the terrain under it: without it (no connection) the photo lies on flat ground
        try {
          let T = rec.terrain ? terrainDecode(rec.terrain) : null;
          if (!T) {
            const got = await terrainFetch(lat, lon, rec.photo);
            T = terrainDecode(got.terrain);
            rec = { ...rec, ...got };
            await photoKeep(key, rec);
            if (PHOTO.key === key) PHOTO.fresh = true;
            // no USGS heights, so no USGS photo either: a photo kept without knowing that is fetched again
            if (got.land === "world" && !rec.photo) {
              await getPhoto();
              await show();
            }
          }
          if (PHOTO.key !== key) return;
          PHOTO.terrain = T;
          PHOTO.src = { photo: rec.photo || "usgs", land: rec.land || "usgs" };
        } catch (e) {
          if (PHOTO.key === key) PHOTO.flat = true;
        }
        if (PHOTO.key === key) {
          PHOTO.busy = false; // over before they are told, so none of them says it is still on its way
          for (const f of photoWaiting.slice()) f();
        }
      } catch (e) {
        // no connection or no answer: plain ground for now; tried again when the site is chosen or the 3D view opens
        if (PHOTO.key === key) {
          PHOTO.failed = true;
          PHOTO.busy = false;
          for (const f of photoWaiting.slice()) f();
        }
      } finally {
        if (PHOTO.key === key) {
          photoWaiting = [];
          PHOTO.busy = false;
        }
      }
    })();
  }
  return PHOTO;
}
/**
 * Gets a launch site's photo ready ahead of time, when the site is chosen or its coordinates are typed on the Range
 * tab: fetched and kept on the device while there is a connection, so the 3D view has it at the field. Says so once
 * it has just been fetched.
 * @param {number|null} lat degrees
 * @param {number|null} lon degrees
 */
export function sitePhotoReady(lat, lon) {
  sitePhotoAgain();
  const say = (t) => window.prToast && window.prToast(t);
  sitePhoto(lat, lon, () => {
    if (PHOTO.failed) say("The site photo couldn’t be fetched. It will be tried again when the 3D view opens.");
    else if (PHOTO.near && PHOTO.far && (PHOTO.terrain || PHOTO.flat) && PHOTO.fresh) {
      PHOTO.fresh = false;
      say(
        PHOTO.terrain
          ? PHOTO.src && PHOTO.src.photo === "world"
            ? "Site photo and terrain saved for the 3D flight view. There’s no aerial photo of this place, so it’s a satellite one, less sharp up close."
            : "Site photo and terrain saved for the 3D flight view."
          : "Site photo saved for the 3D flight view. The terrain couldn’t be fetched; it will be tried again.",
      );
    }
  });
}
/**
 * Lets a photo or terrain that couldn't be fetched be tried again (when a site is chosen, or the 3D view opens): one
 * failure is remembered only until then.
 */
export function sitePhotoAgain() {
  if (PHOTO.busy) return;
  PHOTO.failed = false;
  if (!PHOTO.terrain) PHOTO.flat = false;
}
/**
 * Where the site photo stands, for the 3D view's note: "" (nothing to say: none wanted, or all there), "loading",
 * "failed" (no photo could be fetched) or "flat" (the photo is there but its terrain could not be fetched).
 * @param {number|null} lat degrees
 * @param {number|null} lon degrees
 * @returns {string}
 */
export function sitePhotoState(lat, lon) {
  if (lat == null || lon == null || !sitePhotoOn() || PHOTO.key !== photoKey(lat, lon)) return "";
  return PHOTO.failed ? "failed" : PHOTO.busy ? "loading" : PHOTO.flat && !PHOTO.terrain ? "flat" : "";
}

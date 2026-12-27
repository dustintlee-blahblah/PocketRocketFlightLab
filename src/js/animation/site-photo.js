/**
 * The launch site's aerial photo for the 3D flight view: two squares centred on the pad (a near, sharp one and a far,
 * coarse one) from the U.S. Geological Survey's imagery service (The National Map; public domain), and the terrain under
 * it from the Survey's 3D Elevation Program. Where the Survey has no photo or no heights (outside the United States, and
 * over some U.S. military bases), they come from other sources instead (world-map.js).
 * A site's photo is fetched once, when the 3D view first opens there with a connection, and kept on the device, so it
 * is there at the field without one.
 */
import {
  askTwice,
  canvasJpeg,
  lidarNear,
  lidarShade,
  mercSquare,
  worldHeights,
  worldPhoto,
  worldPhotos,
} from "./world-map.js";
import { store } from "../core/storage.js";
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
  job: null,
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
      .put({ at: Date.now(), ...rec }, key);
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
  if (PHOTO.key === key) {
    if (PHOTO.job) PHOTO.job.dropped = true; // still being fetched: not to be kept
    PHOTO.job = null;
    PHOTO.busy = false;
    PHOTO.key = null;
  }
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
 * Whether the USGS has aerial photos of a place, which is also how the app tells the United States (and a strip along
 * its borders) from elsewhere. Where it has none, its service still answers with a picture, blurred beyond use, so it is
 * asked first whether it has the place's tile at a street's scale.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @returns {Promise<boolean|null>} null if it couldn't be told
 */
async function usgsHas(lat, lon) {
  const n = 2 ** 16,
    x = Math.min(n - 1, Math.floor(((lon + 180) / 360) * n)),
    y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  try {
    const a = JSON.parse(new TextDecoder().decode(await askTwice(`${COVER_URL}/16/${y}/${x}/1/1?f=json`)));
    if (a.error) return a.error.code === 422 ? false : null; // "Tiles not present"
    return Array.isArray(a.data) ? !!a.data[0] : null;
  } catch (e) {
    return null;
  }
}
/** The side of the blocks a photo is checked in for blank ground, px. */
const BLANK_PX = 32,
  /** The share of a photo that has to be blank before it is filled, and the share past which there is no photo. */
  BLANK_SHARE = 0.002,
  BLANK_ALL = 0.995;
/** The exact shades a service leaves where it has no photo. Overexposed snow comes out as 255, so only 253 counts for the USGS. */
const BLANK_USGS = [253],
  BLANK_OTHERS = [255, 253, 0];
/**
 * A picture's pixels, and where it is blank: blocks all of one of the service's own no-photo shades, and the nearly
 * even ones joined to them.
 * @param {ImageBitmap|HTMLImageElement} img
 * @param {number[]} shades
 * @returns {{c:CanvasRenderingContext2D, im:ImageData, at:Int16Array, n:number, share:number}} at: each block's shade, or
 *   -1 where there is a photo
 */
function photoBlank(img, shades) {
  const px = img.width,
    cv = document.createElement("canvas");
  cv.width = cv.height = px;
  const c = cv.getContext("2d", { willReadFrequently: true });
  c.drawImage(img, 0, 0, px, px);
  const im = c.getImageData(0, 0, px, px),
    d = im.data,
    n = Math.floor(px / BLANK_PX),
    at = new Int16Array(n * n).fill(-1),
    even = new Uint8Array(n * n),
    todo = [];
  for (let b = 0; b < n * n; b++) {
    const y0 = Math.floor(b / n) * BLANK_PX,
      x0 = (b % n) * BLANK_PX;
    let lo = 255,
      hi = 0;
    for (let y = y0; y < y0 + BLANK_PX && hi - lo < 3; y++)
      for (let x = x0; x < x0 + BLANK_PX; x++)
        for (let k = (y * px + x) * 4, e = k + 3; k < e; k++) {
          if (d[k] < lo) lo = d[k];
          if (d[k] > hi) hi = d[k];
        }
    if (hi - lo >= 3 || (lo < 250 && hi > 3)) continue;
    even[b] = 1;
    if (lo === hi && shades.includes(lo)) {
      at[b] = lo;
      todo.push(b);
    }
  }
  let count = todo.length;
  while (todo.length) {
    const b = todo.pop(),
      q = b % n;
    for (const e of [q > 0 ? b - 1 : -1, q < n - 1 ? b + 1 : -1, b - n, b + n])
      if (e >= 0 && e < n * n && even[e] && at[e] < 0) {
        at[e] = at[b];
        count++;
        todo.push(e);
      }
  }
  return { c, im, at, n, share: count / (n * n) };
}
/**
 * Fills a photo's blank ground from another picture of the same square.
 * @param {object} P the photo, from photoBlank; changed in place
 * @param {object} Q the other, from photoBlank
 */
function photoFill(P, Q) {
  const px = P.im.width,
    n = P.n,
    cv = document.createElement("canvas");
  cv.width = cv.height = px;
  const c = cv.getContext("2d", { willReadFrequently: true });
  c.drawImage(Q.c.canvas, 0, 0, px, px);
  const w = c.getImageData(0, 0, px, px).data,
    d = P.im.data,
    was = P.at.slice();
  let blank = 0;
  for (let b = 0; b < n * n; b++) {
    const r = Math.floor(b / n),
      q = b % n;
    // a blank block, or one beside it, where the photo's ragged edge runs
    let shade = -1;
    for (let i = Math.max(0, r - 1); i <= Math.min(n - 1, r + 1); i++)
      for (let j = Math.max(0, q - 1); j <= Math.min(n - 1, q + 1); j++) shade = Math.max(shade, was[i * n + j]);
    if (shade < 0) continue;
    // ground the other has no picture of either is left for the next
    if (Q.at[Math.floor(((r + 0.5) / n) * Q.n) * Q.n + Math.floor(((q + 0.5) / n) * Q.n)] >= 0) {
      if (was[b] >= 0) blank++;
      continue;
    }
    for (let y = r * BLANK_PX; y < (r + 1) * BLANK_PX; y++)
      for (let x = q * BLANK_PX; x < (q + 1) * BLANK_PX; x++) {
        const k = (y * px + x) * 4;
        if (
          was[b] >= 0 ||
          (Math.abs(d[k] - shade) < 10 && Math.abs(d[k + 1] - shade) < 10 && Math.abs(d[k + 2] - shade) < 10)
        )
          for (let e = 0; e < 3; e++) d[k + e] = w[k + e];
      }
    P.at[b] = -1;
  }
  P.share = blank / (n * n);
  P.c.putImageData(P.im, 0, 0);
}
/**
 * Fetches a site's two pictures, each from the best source that has it; ground a source leaves blank is filled from the
 * next.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {boolean|null} us whether the USGS has the place (usgsHas)
 * @returns {Promise<{near:Uint8Array, far:Uint8Array, photo:string[], again:boolean}>} photo: whose they are; again: a
 *   better source didn't answer, so they are second best
 */
async function photoFetch(lat, lon, us) {
  const from = us === false ? worldPhotos(lat, lon) : [{ id: "usgs" }, ...worldPhotos(lat, lon).slice(-1)],
    used = new Set(),
    out = { again: false };
  await Promise.all(
    [
      ["near", PHOTO_NEAR],
      ["far", PHOTO_FAR],
    ].map(async ([k, half]) => {
      let P = null,
        bytes = null,
        whose = [];
      for (const S of from) {
        const own = S.id === "usgs";
        let got, Q;
        try {
          got = await (own
            ? askTwice(photoUrl(lat, lon, half))
            : worldPhoto(S, lat, lon, half, S.px ? S.px[k] : PHOTO_PX));
          // only a real picture is kept: a service can answer a failed request with a page of text
          Q = photoBlank(await photoDecode(got), own ? BLANK_USGS : BLANK_OTHERS);
        } catch (e) {
          // a U.S. site waits for its own photo; elsewhere the next source stands in until the better one answers
          if (own || (!P && S === from[from.length - 1])) throw e;
          out.again = true;
          continue;
        }
        if (!P || P.share > BLANK_ALL) {
          // the first with a photo; one that is all blank is kept only until another comes
          if (P && Q.share > BLANK_ALL) continue;
          P = Q;
          bytes = got;
          whose = [S.id];
        } else {
          const was = P.share;
          photoFill(P, Q);
          if (P.share < was) {
            bytes = null;
            whose.push(S.id);
          }
        }
        if (P.share < BLANK_SHARE) break;
      }
      out[k] = bytes || (await canvasJpeg(P.c.canvas));
      // England has no photos of its own: its lidar survey sharpens the satellite's
      if (whose.includes("eox") && lidarNear(lat, lon))
        try {
          const shaded = await lidarShade(P.c.canvas, lat, lon, half, k);
          if (shaded) {
            out[k] = shaded;
            whose.push("ea");
          }
        } catch (e) {
          out.again = true;
        }
      whose.forEach((id) => used.add(id));
    }),
  );
  return {
    near: out.near,
    far: out.far,
    photo: [...from.map((S) => S.id), "ea"].filter((id) => used.has(id)),
    again: out.again,
  };
}
/**
 * Whether a square of heights from the USGS has none: outside its cover the service answers zero everywhere.
 * @param {Uint8Array} b 32-bit floats
 * @returns {boolean}
 */
const noHeights = (b) => !!b && b.length > 0 && b.every((v) => v === 0);
/**
 * Fetches a site's three squares of heights: the USGS's in the United States, the worldwide ones elsewhere.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {boolean|null} us whether the USGS has the place (usgsHas)
 * @returns {Promise<{terrain:Uint8Array[], land:string[], again:boolean}>} land: whose they are; again: not all the
 *   sources answered, so they are second best
 */
async function terrainFetch(lat, lon, us) {
  if (us !== false) {
    const ask = ([half, n]) =>
        askTwice(terrainUrl(lat, lon, half, n)).then((b) => {
          if (b.length < n * n * 4) throw new Error("no heights");
          return b.slice(0, n * n * 4); // the heights alone, without the file's trailing mask
        }),
      // a U.S. site whose heights don't come waits for them: nothing coarser stands in
      first = await ask(TERRAIN[0]);
    if (!noHeights(first))
      return {
        terrain: [first, ...(await Promise.all(TERRAIN.slice(1).map(ask)))],
        land: ["usgs"],
        again: us === null,
      };
  }
  const { sq, land, again } = await worldHeights(lat, lon, TERRAIN);
  return {
    terrain: sq.map((h) => {
      const b = new DataView(new ArrayBuffer(h.length * 4));
      h.forEach((v, i) => b.setFloat32(i * 4, v, true));
      return new Uint8Array(b.buffer);
    }),
    land,
    again: again || us === null,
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
/** How a kept record is marked from build 356 on, how many times a second-best one is asked for again right
 * away, and how long it is then left. */
const REC_V = 2,
  AGAIN_MAX = 6,
  AGAIN_MS = 7 * 864e5;
/**
 * Whether a record kept by an earlier build has to be fetched again: outside the USGS's photos those kept a blank or a
 * blurred picture, on heights of zero, as if they were good.
 * @param {object} rec
 * @returns {Promise<boolean>}
 */
async function recSpoilt(rec) {
  if (!rec.terrain) return true; // it may be a blur: there is no telling without the heights
  for (const k of ["near", "far"])
    if (photoBlank(await photoDecode(rec[k]), BLANK_USGS).share >= BLANK_SHARE) return true;
  return false;
}
/**
 * Gets a site's photo and terrain: shows what the device has kept at once, then fetches what is missing, and what is
 * kept but spoilt or second best.
 * @param {string} key the site
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {object} job stands for this visit to the site: once PHOTO has another, nothing more is shown from this one
 */
async function siteFetch(key, lat, lon, job) {
  const mine = () => PHOTO.job === job,
    tell = () => {
      for (const f of photoWaiting.slice()) f();
    },
    keep = async () => {
      if (!job.dropped) await photoKeep(key, rec);
    },
    showPhoto = async () => {
      const near = await photoDecode(rec.near),
        far = await photoDecode(rec.far);
      if (!mine()) return;
      Object.assign(PHOTO, {
        near,
        far,
        src: { photo: rec.photo || ["usgs"], land: rec.land || ["usgs"], at: rec.at },
      });
      tell();
    },
    showLand = () => {
      if (!mine()) return;
      PHOTO.terrain = terrainDecode(rec.terrain);
      PHOTO.flat = false;
      if (PHOTO.src) PHOTO.src.land = rec.land || ["usgs"];
      tell();
    };
  let rec = (await photoSaved(key)) || {};
  // kept by a build before 356 outside the USGS's cover: a blur on flat ground, no use even while waiting
  if (rec.v !== REC_V && rec.terrain && noHeights(rec.terrain[0].subarray(0, TERRAIN[0][1] ** 2 * 4))) rec = {};
  const had = !!(rec.near && rec.far),
    hadLand = !!rec.terrain;
  if (had) await showPhoto();
  if (had && hadLand)
    try {
      showLand();
    } catch (e) {} // heights that can't be read are fetched again below
  let mend = false;
  if (had && rec.v !== REC_V) {
    mend = await recSpoilt(rec);
    if (!mend) {
      rec = { ...rec, v: REC_V, photo: ["usgs"], land: ["usgs"] };
      await keep();
    }
  } else if (had && rec.again && ((rec.tries || 0) < AGAIN_MAX || Date.now() - rec.at > AGAIN_MS)) mend = true;
  if (had && hadLand && !mend) return;

  const us = await usgsHas(lat, lon);
  let again = false;
  if (!had || mend) {
    try {
      const got = await photoFetch(lat, lon, us);
      again = got.again || us === null;
      rec = { ...rec, ...got, at: Date.now(), v: REC_V, again, tries: (rec.tries || 0) + 1 };
      await keep();
      if (mine()) PHOTO.fresh = true; // just fetched, not from the device's store
      await showPhoto();
    } catch (e) {
      if (!had) throw e;
      again = true; // what there was stays, and stays marked as it was
    }
  }
  // the terrain under it: without it the photo lies on flat ground
  try {
    const got = await terrainFetch(lat, lon, us);
    // no USGS heights, so no USGS photo either: one taken without knowing that is a blur
    if (us === null && !got.land.includes("usgs") && rec.photo && rec.photo.includes("usgs")) {
      const { again: a, ...pics } = await photoFetch(lat, lon, false);
      again = a;
      rec = { ...rec, ...pics };
      await showPhoto();
    }
    rec = { ...rec, terrain: got.terrain, land: got.land, again: again || got.again };
    await keep();
    if (mine()) PHOTO.fresh = true;
    showLand();
  } catch (e) {
    if (mine() && !PHOTO.terrain) PHOTO.flat = true;
  }
}
/**
 * The launch site's photo and terrain: what has arrived so far. The first call for a site starts getting them (from
 * the device if they were kept, otherwise from the map services); onLoad is called as each part arrives.
 * @param {number|null} lat launch site latitude, degrees (null: no site set)
 * @param {number|null} lon longitude
 * @param {function():void} [onLoad]
 * @returns {{near:object|null, far:object|null, nearHalf:number, farHalf:number, terrain:object[]|null,
 *   src:{photo:string[], land:string[], at:number}|null}|null} src: whose they are (mapCredit), and when they were fetched; null with no site, or with the site photo switched off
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
      job: null,
    });
    photoWaiting = [];
  }
  const done = () => PHOTO.near && PHOTO.far && (PHOTO.terrain || PHOTO.flat);
  // whoever asks while it is on its way is told when it arrives
  if (onLoad && !PHOTO.failed && (PHOTO.busy || !done()) && !photoWaiting.includes(onLoad)) photoWaiting.push(onLoad);
  if (!PHOTO.busy && !PHOTO.failed && !done()) {
    const job = (PHOTO.job = {});
    PHOTO.busy = true;
    siteFetch(key, lat, lon, job)
      // no connection or no answer: plain ground for now; tried again when the site is chosen or the 3D view opens
      .catch(() => PHOTO.job === job && (PHOTO.failed = true))
      .then(() => {
        if (PHOTO.job !== job) return;
        PHOTO.busy = false; // over before they are told, so none of them says it is still on its way
        const last = photoWaiting;
        photoWaiting = [];
        for (const f of last) f();
      });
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
    if (PHOTO.busy) return; // more to come
    if (PHOTO.failed) say("The site photo couldn’t be fetched. It will be tried again when the 3D view opens.");
    else if (PHOTO.near && PHOTO.far && (PHOTO.terrain || PHOTO.flat) && PHOTO.fresh) {
      PHOTO.fresh = false;
      say(
        PHOTO.terrain
          ? PHOTO.src && PHOTO.src.photo.includes("eox")
            ? "Site photo and terrain saved for the 3D flight view. Where there’s no aerial photo of the ground it’s a satellite one, less sharp up close."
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
  return PHOTO.failed
    ? "failed"
    : PHOTO.busy && !(PHOTO.near && PHOTO.terrain)
      ? "loading"
      : PHOTO.flat && !PHOTO.terrain
        ? "flat"
        : "";
}

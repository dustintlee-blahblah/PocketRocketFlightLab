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
  within,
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
/** How long an answer from the USGS is waited for, ms. Nothing else stands in for it, so a slow one has its time. */
const USGS_WAIT = 100000;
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
  kept: false,
  weak: false,
  retry: false,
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
 * Keeps a site's pictures and heights on the device. Every site's are kept (about 1 to 4 MB each), until its saved site
 * is deleted or the app's data is cleared.
 * @param {string} key the site
 * @param {{near:Uint8Array, far:Uint8Array, terrain?:Uint8Array[]}} rec
 * @returns {Promise<boolean>} whether they were kept (the device may be out of room)
 */
async function photoKeep(key, rec) {
  const db = await photoDb();
  if (!db) return false;
  // ask the browser not to clear them when space runs low; harmless if refused
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (e) {}
  return new Promise((res) => {
    try {
      const t = db.transaction("photo", "readwrite");
      t.oncomplete = () => res(true);
      t.onabort = t.onerror = () => res(false);
      t.objectStore("photo").put({ at: Date.now(), ...rec }, key);
    } catch (e) {
      res(false);
    }
  });
}
/**
 * Forgets a site's photo and terrain (its saved site has been deleted).
 * @param {number} lat degrees
 * @param {number} lon degrees
 */
export async function sitePhotoDrop(lat, lon) {
  if (lat == null || lon == null || !isFinite(lat) || !isFinite(lon)) return;
  const key = photoKey(lat, lon);
  for (const job of JOBS.get(key) || []) job.dropped = true; // still being fetched: not to be kept
  if (PHOTO.key === key) {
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
    const a = JSON.parse(
      new TextDecoder().decode(await within(askTwice(`${COVER_URL}/16/${y}/${x}/1/1?f=json`), 40000)),
    );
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
 * photoBlank for a USGS picture. Inside its cover blank ground is 253, and 255 is overexposed snow; well outside it (most
 * of Canada and Mexico) the whole picture is 255.
 * @param {ImageBitmap|HTMLImageElement} img
 * @returns {object}
 */
function usgsBlank(img) {
  const P = photoBlank(img, BLANK_USGS);
  if (P.share > 0) return P;
  const W = photoBlank(img, [255]);
  return W.share > BLANK_ALL ? W : P;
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
            ? within(askTwice(photoUrl(lat, lon, half)), USGS_WAIT)
            : worldPhoto(S, lat, lon, half, S.px ? S.px[k] : PHOTO_PX));
          // only a real picture is kept: a service can answer a failed request with a page of text
          Q = own ? usgsBlank(await photoDecode(got)) : photoBlank(await photoDecode(got), BLANK_OTHERS);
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
        within(askTwice(terrainUrl(lat, lon, half, n)), USGS_WAIT).then((b) => {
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
 * What is wrong with the photo of a record kept by an earlier build: outside the USGS's photos those kept a blank or a
 * blurred picture as if it were good.
 * @param {{near:object, far:object}} pics its pictures, decoded
 * @param {boolean} land whether it has heights
 * @returns {"none"|"some"|"all"} all: there is nothing to see in it
 */
function photoSpoilt(pics, land) {
  const near = usgsBlank(pics.near).share,
    far = usgsBlank(pics.far).share;
  if (near > BLANK_ALL && far > BLANK_ALL) return "all";
  // without heights it may be a blur: there is no telling
  return !land || near >= BLANK_SHARE || far >= BLANK_SHARE ? "some" : "none";
}
/** The visits being fetched for, by site, so that a deleted site's aren't kept. */
const JOBS = new Map();
/**
 * Gets a site's photo and terrain: shows what the device has kept at once, then fetches what is missing, and what is
 * kept but spoilt or second best. The photo and the heights come side by side, each shown and kept as it arrives; what
 * was kept is never replaced by something no better.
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
    decode = async (r) => ({ near: await photoDecode(r.near), far: await photoDecode(r.far) }),
    whose = () => {
      PHOTO.src = { photo: rec.photo || ["usgs"], land: rec.land || ["usgs"], at: rec.at };
    },
    showPhoto = (pics) => {
      if (!mine()) return;
      Object.assign(PHOTO, pics);
      whose();
      tell();
    },
    showLand = (sq) => {
      if (!mine()) return;
      PHOTO.terrain = sq;
      PHOTO.flat = false;
      whose();
      tell();
    };
  let saving = Promise.resolve();
  const keep = () => {
    const r = rec;
    saving = saving
      .then(() => job.dropped || photoKeep(key, r))
      .then((ok) => {
        if (mine()) PHOTO.kept = ok;
      });
    return saving;
  };
  let rec = (await photoSaved(key)) || {};
  // kept by a build before 356 outside the USGS's cover: a blur on flat ground, no use even while waiting
  if (rec.v !== REC_V && rec.terrain && noHeights(rec.terrain[0].subarray(0, TERRAIN[0][1] ** 2 * 4))) rec = {};
  // what can't be read is fetched as if it weren't there
  const saved = rec.near && rec.far ? await decode(rec).catch(() => null) : null;
  let land = null;
  try {
    if (rec.terrain) land = terrainDecode(rec.terrain);
  } catch (e) {}
  const spoilt = saved && rec.v !== REC_V ? photoSpoilt(saved, !!land) : "none",
    had = !!saved && spoilt !== "all";
  if (had) showPhoto(saved);
  if (land) showLand(land);
  if (had && spoilt === "none" && rec.v !== REC_V) {
    rec = { ...rec, v: REC_V, photo: ["usgs"], land: ["usgs"] };
    await keep();
  }
  // a better source that keeps not answering is asked again only now and then
  const rest = (rec.tries || 0) >= AGAIN_MAX && Date.now() - rec.at < AGAIN_MS,
    wantPhoto = !had || spoilt !== "none" || (rec.againPhoto && !rest),
    wantLand = !land || spoilt !== "none" || (rec.againLand && !rest);
  if (mine()) Object.assign(PHOTO, { kept: had && !!land, weak: !!(rec.againPhoto || rec.againLand) });
  if (!wantPhoto && !wantLand) return;

  const us = await usgsHas(lat, lon),
    tries = (rec.tries || 0) + 1;
  let have = had;
  /** Fetches the photo; us as for photoFetch. */
  const getPhoto = async (cover) => {
      const got = await photoFetch(lat, lon, cover),
        again = got.again || cover === null,
        pics = await decode(got);
      if (had && spoilt === "none" && again) {
        rec = { ...rec, at: Date.now(), tries }; // second best again: what there was is as good
        return keep();
      }
      const { near, far, photo } = got;
      rec = { ...rec, near, far, photo, againPhoto: again, at: Date.now(), v: REC_V, tries };
      have = true;
      if (mine()) PHOTO.fresh = true; // just fetched, not from the device's store
      showPhoto(pics);
      return keep();
    },
    getLand = async () => {
      const got = await terrainFetch(lat, lon, us),
        sq = terrainDecode(got.terrain); // heights that can't be read aren't kept
      if (land && spoilt === "none" && got.again) {
        rec = { ...rec, at: Date.now(), tries };
        return keep();
      }
      rec = { ...rec, terrain: got.terrain, land: got.land, againLand: got.again, at: Date.now(), v: REC_V, tries };
      if (mine()) PHOTO.fresh = true;
      showLand(sq);
      return keep();
    };
  const [photoGot, landGot] = await Promise.allSettled([wantPhoto && getPhoto(us), wantLand && getLand()]);
  // without the terrain the photo lies on flat ground
  if (landGot.status === "rejected" && mine() && !PHOTO.terrain) PHOTO.flat = true;
  // no USGS heights, so no USGS photo either: one taken without knowing that is a blur
  if (us === null && wantLand && landGot.status === "fulfilled" && !rec.land.includes("usgs"))
    if (!rec.photo || rec.photo.includes("usgs")) await getPhoto(false).catch(() => {});
  if (mine()) PHOTO.weak = !!(rec.againPhoto || rec.againLand);
  if (photoGot.status === "rejected" && !have) throw photoGot.reason;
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
      kept: false,
      weak: false,
      retry: false,
    });
    photoWaiting = [];
  }
  const done = () => PHOTO.near && PHOTO.far && (PHOTO.terrain || PHOTO.flat);
  // whoever asks while it is on its way is told when it arrives
  if (onLoad && !PHOTO.failed && (PHOTO.busy || !done() || PHOTO.retry) && !photoWaiting.includes(onLoad))
    photoWaiting.push(onLoad);
  if (!PHOTO.busy && !PHOTO.failed && (!done() || PHOTO.retry)) {
    PHOTO.retry = false;
    const job = (PHOTO.job = {});
    PHOTO.busy = true;
    JOBS.set(key, (JOBS.get(key) || new Set()).add(job));
    siteFetch(key, lat, lon, job)
      // no connection or no answer: plain ground for now; tried again when the site is chosen or the 3D view opens
      .catch(() => PHOTO.job === job && (PHOTO.failed = true))
      .then(() => {
        JOBS.get(key).delete(job);
        if (!JOBS.get(key).size) JOBS.delete(key);
        if (PHOTO.job !== job) return;
        PHOTO.busy = false; // over before they are told, so none of them says it is still on its way
        const last = photoWaiting;
        photoWaiting = [];
        for (const f of last) f();
      });
  }
  return PHOTO;
}
/** What a kept photo is, where it isn't sharp all over. */
const photoKind = (ids) =>
  ids.includes("ea")
    ? " The photo is from a satellite, sharpened with a lidar survey."
    : !ids.includes("eox")
      ? ""
      : ids.length > 1
        ? " Part of the photo is from a satellite, and less sharp."
        : " The photo is from a satellite: fields show, a launch pad doesn’t.";
/**
 * Says under the site's coordinates (Range tab) how its photo and terrain stand, with a button to try again after a
 * failure.
 */
function sitePhotoLine() {
  const el = document.getElementById("sitephotomsg");
  if (!el) return;
  const again = PHOTO.failed || (PHOTO.flat && !PHOTO.terrain);
  const text = !PHOTO.key
    ? ""
    : PHOTO.busy
      ? "Getting the site photo and terrain for the 3D flight view. This can take a minute or two; keep the app open."
      : PHOTO.failed
        ? "Couldn’t get the site photo. Check your connection."
        : again
          ? "Got the site photo but not the terrain, so the ground is flat in the 3D flight view."
          : (PHOTO.kept
              ? "Site photo and terrain saved on this device, for use without a connection."
              : "Got the site photo and terrain, but couldn’t save them on this device. It may be out of storage.") +
            photoKind(PHOTO.src.photo) +
            (PHOTO.weak ? " A better source didn’t answer. It’s asked again when you come back to this site." : "");
  el.hidden = !text;
  if (el.firstElementChild.textContent !== text) el.firstElementChild.textContent = text;
  el.lastElementChild.hidden = PHOTO.busy || !again;
}
/**
 * Gets a launch site's photo ready ahead of time, when the site is chosen or its coordinates are typed on the Range
 * tab: fetched and kept on the device while there is a connection, so the 3D view has it at the field. How it goes is
 * said under the coordinates, and in a short notice once something has just been fetched.
 * @param {number|null} lat degrees
 * @param {number|null} lon degrees
 */
export function sitePhotoReady(lat, lon) {
  sitePhotoAgain();
  const view = document.getElementById("anim3d"),
    seen = (el) => {
      const r = el && el.offsetParent && el.getBoundingClientRect();
      return !!r && r.bottom > 0 && r.top < innerHeight;
    },
    // a notice only where neither the 3D view's own note nor the line on the Range tab is there to say it
    say = (t) => window.prToast && !seen(view) && !seen(document.getElementById("sitephotomsg")) && window.prToast(t);
  const P = sitePhoto(lat, lon, () => {
    sitePhotoLine();
    if (PHOTO.busy) return; // more to come
    if (PHOTO.failed) say("Couldn’t get the site photo.");
    else if (PHOTO.fresh) {
      PHOTO.fresh = false;
      say(
        !PHOTO.kept
          ? "Got the site photo, but couldn’t save it."
          : PHOTO.terrain
            ? "Site photo and terrain saved."
            : "Site photo saved, but not the terrain.",
      );
    }
  });
  if (P) sitePhotoLine();
  else {
    const el = document.getElementById("sitephotomsg");
    if (el) el.hidden = true;
  }
}
/**
 * Lets a photo or terrain that couldn't be fetched be tried again (when a site is chosen, the 3D view opens, the
 * connection comes back or someone asks), and one that is only second best: a failure is remembered only until then.
 */
export function sitePhotoAgain() {
  if (PHOTO.busy) return;
  PHOTO.failed = false;
  if (!PHOTO.terrain) PHOTO.flat = false;
  PHOTO.retry = PHOTO.weak && PHOTO.kept;
}
/**
 * Where the site photo stands, for the 3D view's note: "" (nothing to say: none wanted, or all there), "loading",
 * "photo" (the photo is there, its terrain on its way), "failed" (no photo could be fetched) or "flat" (the photo is
 * there but its terrain could not be fetched).
 * @param {number|null} lat degrees
 * @param {number|null} lon degrees
 * @returns {string}
 */
export function sitePhotoState(lat, lon) {
  if (lat == null || lon == null || !sitePhotoOn() || PHOTO.key !== photoKey(lat, lon)) return "";
  return PHOTO.failed
    ? "failed"
    : PHOTO.busy && !(PHOTO.near && PHOTO.terrain)
      ? PHOTO.near
        ? "photo"
        : "loading"
      : PHOTO.flat && !PHOTO.terrain
        ? "flat"
        : "";
}

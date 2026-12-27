/**
 * The launch site's photo and terrain where the U.S. Geological Survey has none: satellite imagery from EOX
 * (EOxCloudless, the 2016 mosaic; Creative Commons Attribution 4.0) and heights from the Terrain Tiles on AWS
 * (Mapzen; made from SRTM, GMTED2010, ETOPO1 and national surveys). Both cover the world, about 10 m to a pixel and 30 m
 * between heights. The sources' credits are in THIRD_PARTY_NOTICES.md and Settings, About.
 */
import { prFetchBytes } from "../weather/forecast.js";
/** The imagery service's picture-of-an-area request (OGC WMS). */
const WORLD_PHOTO_URL = "https://tiles.maps.eox.at/wms";
/** The heights' tiles: 256 pixels square, a height in each pixel's red, green and blue. */
const WORLD_TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
/**
 * The finest tiles used: about 19 m to a pixel at the equator, already finer than most of the surveys behind them. The
 * finer tiles have stray heights thousands of metres out.
 */
const WORLD_ZOOM = 13;
/** Earth's radius in the web maps' projection, m, and the width of one tile's pixel at zoom 0. */
const MERC_R = 6378137,
  MERC_PX = (2 * Math.PI * MERC_R) / 256;
/**
 * A square of ground around a place in the web maps' projection (Web Mercator), where a length on the ground is
 * stretched by one over the cosine of the latitude.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {number} half half the square's width on the ground, m
 * @returns {{x:number, y:number, h:number, bbox:string}} its middle, its half-width, and its corners for a request
 */
export function mercSquare(lat, lon, half) {
  const x = (MERC_R * lon * Math.PI) / 180,
    y = MERC_R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
    h = half / Math.cos((lat * Math.PI) / 180);
  return { x, y, h, bbox: [x - h, y - h, x + h, y + h].map((v) => v.toFixed(1)).join(",") };
}
/**
 * The satellite picture of a square of ground around a place.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {number} half half the square's width on the ground, m
 * @param {number} px the picture's size
 * @returns {Promise<Uint8Array>} a JPEG
 */
export const worldPhoto = (lat, lon, half, px) =>
  prFetchBytes(
    `${WORLD_PHOTO_URL}?service=WMS&version=1.1.1&request=GetMap&layers=s2cloudless_3857&styles=&srs=EPSG:3857&format=image/jpeg&width=${px}&height=${px}&bbox=${mercSquare(lat, lon, half).bbox}`,
  );
/**
 * A tile's heights.
 * @param {number} z zoom
 * @param {number} x
 * @param {number} y
 * @returns {Promise<Float32Array>} 256 by 256, m, row by row from the north
 */
async function worldTile(z, x, y) {
  const n = 2 ** z,
    blob = new Blob([await prFetchBytes(`${WORLD_TILE_URL}/${z}/${((x % n) + n) % n}/${y}.png`)], {
      type: "image/png",
    }),
    // the pixels are numbers, not colours: no colour correction
    im = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" }),
    cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const c = cv.getContext("2d", { willReadFrequently: true });
  c.drawImage(im, 0, 0);
  const d = c.getImageData(0, 0, 256, 256).data,
    h = new Float32Array(65536);
  for (let i = 0; i < h.length; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
  return h;
}
/**
 * Replaces stray heights (the tiles have a few, hundreds or thousands of metres out) with the middle one of the 25
 * around them.
 * @param {Float32Array} h
 * @param {number} W heights along a row
 * @param {number} px metres between heights
 * @returns {Float32Array}
 */
function dropStrays(h, W, px) {
  const H = h.length / W,
    out = h.slice(),
    limit = 30 + 3 * px, // steeper than any real slope between neighbours
    w = [];
  for (let i = 0; i < H; i++)
    for (let j = 0; j < W; j++) {
      const v = h[i * W + j];
      // most are close to their neighbours: only the others are worth the sorting
      const a = h[i * W + Math.max(0, j - 1)],
        b = h[i * W + Math.min(W - 1, j + 1)],
        c = h[Math.max(0, i - 1) * W + j],
        d = h[Math.min(H - 1, i + 1) * W + j];
      if (Math.max(Math.abs(v - a), Math.abs(v - b), Math.abs(v - c), Math.abs(v - d)) < limit / 2) continue;
      w.length = 0;
      for (let ii = Math.max(0, i - 2); ii <= Math.min(H - 1, i + 2); ii++)
        for (let jj = Math.max(0, j - 2); jj <= Math.min(W - 1, j + 2); jj++) w.push(h[ii * W + jj]);
      w.sort((p, q) => p - q);
      const mid = w[w.length >> 1];
      if (Math.abs(v - mid) > limit) out[i * W + j] = mid;
    }
  return out;
}
/**
 * A square of ground heights around a place, laid out as the USGS service gives them: n by n, row by row from the
 * north, each at the middle of its cell.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {number} half half the square's width on the ground, m
 * @param {number} n heights along each side
 * @returns {Promise<Float32Array>} m above sea level (the sea floor is negative)
 */
export async function worldHeights(lat, lon, half, n) {
  const sq = mercSquare(lat, lon, half),
    cell = (2 * sq.h) / n,
    z = Math.max(0, Math.min(WORLD_ZOOM, Math.ceil(Math.log2(MERC_PX / cell)))),
    px = MERC_PX / 2 ** z,
    world = 256 * 2 ** z,
    // the square's corner in the zoom's pixels, a pixel's height being at its middle
    u0 = (sq.x - sq.h + cell / 2 + Math.PI * MERC_R) / px - 0.5,
    v0 = (Math.PI * MERC_R - (sq.y + sq.h - cell / 2)) / px - 0.5,
    span = ((n - 1) * cell) / px,
    tx0 = Math.floor(u0 / 256),
    tx1 = Math.floor((u0 + span + 1) / 256),
    ty0 = Math.floor(Math.max(0, v0) / 256),
    ty1 = Math.floor(Math.min(world - 1, v0 + span + 1) / 256),
    W = (tx1 - tx0 + 1) * 256,
    H = (ty1 - ty0 + 1) * 256;
  let all = new Float32Array(W * H);
  const jobs = [];
  for (let ty = ty0; ty <= ty1; ty++)
    for (let tx = tx0; tx <= tx1; tx++)
      jobs.push(
        worldTile(z, tx, ty).then((t) => {
          for (let r = 0; r < 256; r++)
            all.set(t.subarray(r * 256, r * 256 + 256), ((ty - ty0) * 256 + r) * W + (tx - tx0) * 256);
        }),
      );
  await Promise.all(jobs);
  all = dropStrays(all, W, px * Math.cos((lat * Math.PI) / 180));
  const out = new Float32Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const u = Math.min(W - 1.001, Math.max(0, u0 + (j * cell) / px - tx0 * 256)),
        v = Math.min(H - 1.001, Math.max(0, v0 + (i * cell) / px - ty0 * 256)),
        a = Math.floor(u),
        b = Math.floor(v),
        f = u - a,
        g = v - b,
        k = b * W + a;
      out[i * n + j] = (all[k] * (1 - f) + all[k + 1] * f) * (1 - g) + (all[k + W] * (1 - f) + all[k + W + 1] * f) * g;
    }
  return out;
}

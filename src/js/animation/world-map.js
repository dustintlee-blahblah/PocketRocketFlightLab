/**
 * The launch site's photo and terrain where the U.S. Geological Survey has none.
 *
 * Photos: a country's own aerial survey where one is open to all (France, Spain, Switzerland, Austria, the
 * Netherlands), and elsewhere EOX's satellite mosaic (EOxCloudless 2016, about 10 m to a pixel). England has no open
 * photos, so there the satellite's colours are shaded with the Environment Agency's lidar survey, which shows hedges,
 * trees, tracks and buildings.
 *
 * Heights: Mapterhorn's tiles (Copernicus GLO-30 with national surveys merged in), checked against the older Terrain
 * Tiles on AWS (Mapzen). Each set has places that are hundreds or thousands of metres wrong, not the same ones.
 *
 * None needs a key, and all may be kept on the device. Credits: CREDITS here, on the picture; in full in THIRD_PARTY_NOTICES.md and Settings, About.
 */
import { prFetchBytes, prFetchText } from "../weather/forecast.js";
/** Earth's radius in the web maps' projection, m, and the width of one 256-pixel tile's pixel at zoom 0. */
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
 * Asks for something, and once more a moment later if that fails: public map services now and then drop a request.
 * @param {string} url
 * @returns {Promise<Uint8Array>}
 */
export const askTwice = (url) =>
  prFetchBytes(url).catch(() => new Promise((res) => setTimeout(res, 1200)).then(() => prFetchBytes(url)));
/**
 * Gives up on something that takes too long.
 * @template T
 * @param {Promise<T>} job
 * @param {number} ms
 * @returns {Promise<T>}
 */
export const within = (job, ms) =>
  Promise.race([job, new Promise((res, rej) => setTimeout(() => rej(new Error("no answer")), ms))]);
/** How long a country's own photo is waited for before the satellite's stands in (Switzerland's takes up to 35 s). */
const PHOTO_WAIT = 60000;
/**
 * Runs jobs a few at a time, so that a service isn't sent dozens of requests at once.
 * @param {(function():Promise<void>)[]} jobs
 * @returns {Promise<void>}
 */
async function fewAtATime(jobs) {
  let next = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (next < jobs.length) await jobs[next++]();
    }),
  );
}
/* ---------- photos ---------- */
/**
 * A picture of a square of ground from a WMS service (OGC Web Map Service 1.3.0).
 * @param {string[]} from the service and its layer
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {number} half half the square's width on the ground, m
 * @param {number} px the picture's size
 * @returns {Promise<Uint8Array>} a JPEG
 */
const wms = ([url, layer], lat, lon, half, px) =>
  askTwice(
    `${url}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&FORMAT=image/jpeg&WIDTH=${px}&HEIGHT=${px}&BBOX=${mercSquare(lat, lon, half).bbox}`,
  );
/** The grey a missing tile is drawn in: the shade the services themselves use for no photo. */
const NO_PHOTO = "rgb(253,253,253)";
/**
 * A picture of a square of ground put together from a service's tiles.
 * @param {{tiles:function(number, number, number):string, zmax:number}} from a tile's address, by zoom, column and row,
 *   and the finest zoom
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {number} half half the square's width on the ground, m
 * @param {number} px the picture's size
 * @returns {Promise<Uint8Array>} a JPEG
 */
async function tiled({ tiles: url, zmax }, lat, lon, half, px) {
  const sq = mercSquare(lat, lon, half),
    z = Math.min(zmax, Math.round(Math.log2((MERC_PX * px) / (2 * sq.h)))),
    tile = (256 * MERC_PX) / 2 ** z,
    edge = Math.PI * MERC_R,
    k = px / (2 * sq.h),
    cv = document.createElement("canvas");
  cv.width = cv.height = px;
  const c = cv.getContext("2d");
  c.fillStyle = NO_PHOTO;
  c.fillRect(0, 0, px, px);
  const jobs = [];
  let lost = [],
    why = null;
  for (let ty = Math.floor((edge - sq.y - sq.h) / tile); ty * tile < edge - sq.y + sq.h; ty++)
    for (let tx = Math.floor((sq.x - sq.h + edge) / tile); tx * tile < sq.x + sq.h + edge; tx++)
      jobs.push(async function one() {
        try {
          const im = await createImageBitmap(new Blob([await prFetchBytes(url(z, tx, ty))])),
            x0 = Math.round((tx * tile - edge - sq.x + sq.h) * k),
            y0 = Math.round((ty * tile - edge + sq.y + sq.h) * k),
            x1 = Math.round(((tx + 1) * tile - edge - sq.x + sq.h) * k),
            y1 = Math.round(((ty + 1) * tile - edge + sq.y + sq.h) * k);
          c.drawImage(im, x0, y0, x1 - x0, y1 - y0);
        } catch (e) {
          why = e;
          lost.push(one); // past the edge of its cover, or dropped
        }
      });
  await fewAtATime(jobs);
  if (lost.length && lost.length < jobs.length) {
    const again = lost;
    lost = [];
    await fewAtATime(again);
  }
  if (lost.length === jobs.length) throw why || new Error("no picture"); // what is still missing stays blank
  return canvasJpeg(cv);
}
/**
 * A canvas as a JPEG's bytes.
 * @param {HTMLCanvasElement} cv
 * @returns {Promise<Uint8Array>}
 */
export async function canvasJpeg(cv) {
  const blob = await new Promise((res) => cv.toBlob(res, "image/jpeg", 0.9));
  if (!blob) throw new Error("no picture");
  return new Uint8Array(await blob.arrayBuffer());
}
/**
 * The countries' own aerial photos, in the order tried: boxes are [south, west, north, east], and one that turns out
 * blank at the site (the boxes overlap) leaves it to the next. Switzerland's is last because its service fills in
 * its neighbours' ground with coarse satellite pictures instead of leaving it blank.
 */
const NATIONAL = [
  {
    id: "nl",
    box: [[50.7, 3.3, 53.6, 7.3]],
    wms: ["https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0", "Actueel_orthoHR"],
  },
  {
    id: "at",
    box: [[46.3, 9.5, 49.1, 17.2]],
    tiles: (z, x, y) => `https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/${z}/${y}/${x}.jpeg`,
    zmax: 19,
  },
  {
    id: "es",
    box: [
      [35.1, -9.4, 43.9, 4.5],
      [27.5, -18.3, 29.5, -13.3],
    ],
    wms: ["https://www.ign.es/wms-inspire/pnoa-ma", "OI.OrthoimageCoverage"],
  },
  { id: "fr", box: [[41.3, -5.3, 51.2, 9.7]], wms: ["https://data.geopf.fr/wms-r/wms", "ORTHOIMAGERY.ORTHOPHOTOS"] },
  { id: "ch", box: [[45.8, 5.9, 47.9, 10.6]], wms: ["https://wms.geo.admin.ch/", "ch.swisstopo.swissimage"] },
];
/** The satellite mosaic, the world over. Its pictures are asked for smaller: they have no more detail than that. */
const SATELLITE = {
  id: "eox",
  wms: ["https://tiles.maps.eox.at/wms", "s2cloudless_3857"],
  px: { near: 512, far: 1280 },
};
/**
 * The photo sources outside the USGS's cover for a place, best first.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @returns {{id:string, px?:object}[]}
 */
export const worldPhotos = (lat, lon) => [
  ...NATIONAL.filter((s) => s.box.some(([a, b, c, d]) => lat >= a && lon >= b && lat <= c && lon <= d)),
  SATELLITE,
];
/**
 * Fetches a picture from one of them.
 * @param {object} S the source
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {number} half half the square's width on the ground, m
 * @param {number} px the picture's size
 * @returns {Promise<Uint8Array>} a JPEG
 */
export const worldPhoto = (S, lat, lon, half, px) =>
  within(
    S.wms ? wms(S.wms, lat, lon, half, px) : tiled(S, lat, lon, half, px),
    S === SATELLITE ? 3 * PHOTO_WAIT : PHOTO_WAIT,
  );
/**
 * England's lidar survey as a picture (the Environment Agency's Lidar Composite Digital Surface Model, last return, 1 m
 * to a pixel, lit from the northwest): its service and layer, a box around England, each picture's size (the near one
 * has no more detail than this) and how strongly it shades, and how long it is waited for (now and then it takes over
 * a minute).
 */
const LIDAR = {
  url: "https://environment.data.gov.uk/spatialdata/lidar-composite-digital-surface-model-last-return-dsm-1m/wms",
  layer: "Lidar_Composite_Hillshade_LZ_DSM_1m",
  box: [49.8, -6.5, 55.9, 1.8],
  px: { near: 1024, far: 2048 },
  strength: { near: 0.7, far: 0.35 },
  wait: 40000,
};
/** The shade level ground has in it. */
const LIDAR_LEVEL = 129;
/**
 * Whether a place is in the box around England (which takes in Wales and some of Scotland, where the survey is empty).
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @returns {boolean}
 */
export const lidarNear = (lat, lon) =>
  lat >= LIDAR.box[0] && lon >= LIDAR.box[1] && lat <= LIDAR.box[2] && lon <= LIDAR.box[3];
/**
 * Shades a satellite picture with England's lidar survey. Ground the survey doesn't have stays as it was.
 * @param {CanvasImageSource} img the satellite picture
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {number} half half the square's width on the ground, m
 * @param {"near"|"far"} k which of the site's two pictures
 * @returns {Promise<Uint8Array|null>} a JPEG; null where the survey has nothing
 */
export async function lidarShade(img, lat, lon, half, k) {
  const px = LIDAR.px[k],
    bytes = await within(
      askTwice(
        `${LIDAR.url}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${LIDAR.layer}&STYLES=&CRS=EPSG:3857&FORMAT=image/png&TRANSPARENT=TRUE&WIDTH=${px}&HEIGHT=${px}&BBOX=${mercSquare(lat, lon, half).bbox}`,
      ),
      LIDAR.wait,
    ),
    pixels = (im) => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = px;
      const c = cv.getContext("2d", { willReadFrequently: true });
      c.imageSmoothingQuality = "high";
      c.drawImage(im, 0, 0, px, px);
      return { cv, c, im: c.getImageData(0, 0, px, px) };
    },
    s = pixels(await createImageBitmap(new Blob([bytes]))).im.data,
    P = pixels(img),
    d = P.im.data,
    across = 4 * 4, // four pixels along, and four down
    down = 4 * px * 4;
  let any = false;
  for (let i = 0; i < d.length; i += 4) {
    const v = s[i];
    // where it has no survey the picture is clear, or one even near-black; a real shadow isn't so even
    if (
      !s[i + 3] ||
      (v < 10 && (s[i + across] === v || s[i - across] === v) && (s[i + down] === v || s[i - down] === v))
    )
      continue;
    any = true;
    const f = ((v - LIDAR_LEVEL) / 127) * LIDAR.strength[k];
    for (let e = i; e < i + 3; e++) d[e] += f < 0 ? d[e] * f : (255 - d[e]) * f * 0.5;
  }
  if (!any) return null;
  P.c.putImageData(P.im, 0, 0);
  return canvasJpeg(P.cv);
}
/** What each source of photos and heights asks to be credited as, on the picture: [before, link's text, address, after]. */
const CREDITS = {
  usgs: ["U.S. Geological Survey"],
  eox: [
    "",
    "EOxCloudless",
    "https://cloudless.eox.at",
    " by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016)",
  ],
  nl: ["", "Beeldmateriaal.nl", "https://www.beeldmateriaal.nl", " CC BY 4.0"],
  at: ["", "basemap.at", "https://basemap.at", " CC BY 4.0"],
  es: ["PNOA CC BY 4.0 ", "scne.es", "https://www.scne.es", ""],
  fr: ["IGN, ", "BD ORTHO", "https://geoservices.ign.fr/bdortho", ""],
  ch: ["© ", "swisstopo", "https://www.swisstopo.admin.ch", ""],
  ea: [
    "lidar © ",
    "Environment Agency",
    "https://environment.data.gov.uk/dataset/9ba4d5ac-d596-445a-9056-dae3ddec0178",
    " 2022",
  ],
  mapterhorn: ["© ", "Mapterhorn", "https://mapterhorn.com/attribution", ""],
  mapzen: ["Mapzen terrain tiles, sources in Settings, About"],
};
/**
 * The credit for some sources, as HTML.
 * @param {string[]} ids
 * @returns {string}
 */
export const mapCredit = (ids) =>
  ids
    .map((id) => {
      const [before, text, url, after] = CREDITS[id] || [""];
      return url ? `${before}<a href="${url}" target="_blank" rel="noopener">${text}</a>${after}` : before;
    })
    .join("; ");
/* ---------- heights ---------- */
/** Nothing on land is lower or higher than this, m. */
const LOW = -600,
  HIGH = 9000;
/**
 * The two sets of tiles, both with a height in each pixel's red, green and blue: a tile's address, its size, px, and
 * how much coarser than the square's own spacing it may be (in zooms). Mapzen's is the check, so a coarser one will do.
 */
const MAPTERHORN = {
    url: (z, x, y) => `https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`,
    size: 512,
    zmax: 13,
    easy: 0,
  },
  MAPZEN = {
    url: (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`,
    size: 256,
    zmax: 13,
    easy: 1,
  };
/**
 * A tile's heights.
 * @param {string} url
 * @param {number} size heights along each side
 * @returns {Promise<Float32Array>} m, row by row from the north
 */
async function heightTile(url, size) {
  const blob = new Blob([await prFetchBytes(url)]),
    // the pixels are numbers, not colours: no colour correction
    im = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" }),
    cv = document.createElement("canvas");
  if (im.width !== size) throw new Error("not a tile");
  cv.width = cv.height = size;
  const c = cv.getContext("2d", { willReadFrequently: true });
  c.drawImage(im, 0, 0);
  const d = c.getImageData(0, 0, size, size).data,
    h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
  return h;
}
/**
 * Takes out stray heights: patches cut off from the land around them by a jump on every side that no real slope makes
 * (single pixels, clusters, and the shapes a browser that disguises its canvas leaves), filled in from their edges.
 * @param {Float32Array} h changed in place
 * @param {number} W heights along a row
 * @param {number} px metres between heights
 * @returns {{h:Float32Array, bad:number}} bad: the share taken out
 */
function dropStrays(h, W, px) {
  const N = h.length,
    H = N / W,
    jump = 150 + 1.5 * px,
    small = N / 50, // a larger patch is a mesa or an island, or can't be told from the land
    patch = new Int32Array(N).fill(-1),
    todo = new Int32Array(N),
    drop = [];
  let count = 0,
    bad = 0;
  for (let s = 0; s < N; s++) {
    if (patch[s] >= 0) continue;
    let top = 0,
      n = 0;
    todo[top++] = s;
    patch[s] = count;
    while (n < top) {
      const k = todo[n++],
        j = k % W;
      for (const q of [j > 0 ? k - 1 : -1, j < W - 1 ? k + 1 : -1, k - W, k + W])
        if (q >= 0 && q < N && patch[q] < 0 && Math.abs(h[q] - h[k]) < jump) {
          patch[q] = count;
          todo[top++] = q;
        }
    }
    if (top < small) {
      for (let i = 0; i < top; i++) drop.push(todo[i]);
      bad += top;
    }
    count++;
  }
  if (bad === N) return { h, bad: 1 };
  for (const k of drop) h[k] = NaN;
  // filled ring by ring from the good heights beside them
  let left = drop;
  while (left.length) {
    const still = [],
      set = [];
    for (const k of left) {
      const j = k % W,
        i = (k - j) / W;
      let sum = 0,
        n = 0;
      for (const v of [
        j > 0 ? h[k - 1] : NaN,
        j < W - 1 ? h[k + 1] : NaN,
        i > 0 ? h[k - W] : NaN,
        i < H - 1 ? h[k + W] : NaN,
      ])
        if (v === v) {
          sum += v;
          n++;
        }
      if (n) set.push([k, sum / n]);
      else still.push(k);
    }
    for (const [k, v] of set) h[k] = v;
    left = still;
  }
  return { h, bad: bad / N };
}
/**
 * A square of ground heights around a place from one of the sets of tiles, laid out as the USGS service gives them:
 * n by n, row by row from the north, each at the middle of its cell.
 * @param {object} set MAPTERHORN or MAPZEN
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {number} half half the square's width on the ground, m
 * @param {number} n heights along each side
 * @returns {Promise<{h:Float32Array, broken:boolean}>} m above sea level (Mapzen's sea floor is negative); broken: the
 *   tiles hold heights no land has
 */
async function heightSquare(set, lat, lon, half, n) {
  const sq = mercSquare(lat, lon, half),
    cell = (2 * sq.h) / n,
    S = set.size,
    zBest = Math.max(1, Math.min(set.zmax, Math.ceil(Math.log2((MERC_PX * 256) / S / cell)) - set.easy)),
    at = async (z) => {
      const px = (MERC_PX * 256) / S / 2 ** z,
        nz = 2 ** z,
        world = S * nz,
        // the square's corner in the zoom's pixels, a pixel's height being at its middle
        u0 = (sq.x - sq.h + cell / 2 + Math.PI * MERC_R) / px - 0.5,
        v0 = (Math.PI * MERC_R - (sq.y + sq.h - cell / 2)) / px - 0.5,
        span = ((n - 1) * cell) / px,
        tx0 = Math.floor(u0 / S),
        tx1 = Math.floor((u0 + span + 1) / S),
        ty0 = Math.floor(Math.max(0, v0) / S),
        ty1 = Math.floor(Math.min(world - 1, v0 + span + 1) / S),
        W = (tx1 - tx0 + 1) * S,
        H = (ty1 - ty0 + 1) * S,
        all = new Float32Array(W * H),
        jobs = [];
      let sea = 0;
      for (let ty = ty0; ty <= ty1; ty++)
        for (let tx = tx0; tx <= tx1; tx++)
          jobs.push(async () => {
            let t;
            try {
              t = await heightTile(set.url(z, ((tx % nz) + nz) % nz, ty), S);
            } catch (e) {
              // Mapterhorn has no tiles of open sea; at zoom 13 one missing means only that there is no finer survey
              if (set !== MAPTERHORN || e.status !== 404 || z > 12) throw e;
              sea++;
              return; // left at zero
            }
            for (let r = 0; r < S; r++)
              all.set(t.subarray(r * S, r * S + S), ((ty - ty0) * S + r) * W + (tx - tx0) * S);
          });
      await fewAtATime(jobs);
      let out = 0;
      for (let i = 0; i < all.length; i++) if (all[i] > HIGH || (set === MAPTERHORN && all[i] < LOW)) out++;
      const { bad } = dropStrays(all, W, px * Math.cos((lat * Math.PI) / 180)),
        h = new Float32Array(n * n);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const u = Math.min(W - 1.001, Math.max(0, u0 + (j * cell) / px - tx0 * S)),
            v = Math.min(H - 1.001, Math.max(0, v0 + (i * cell) / px - ty0 * S)),
            a = Math.floor(u),
            b = Math.floor(v),
            f = u - a,
            g = v - b,
            k = b * W + a;
          h[i * n + j] =
            (all[k] * (1 - f) + all[k + 1] * f) * (1 - g) + (all[k + W] * (1 - f) + all[k + W + 1] * f) * g;
        }
      return { h, sea: sea === jobs.length, broken: out > all.length / 1000 || bad > 0.05 };
    };
  // the finest tiles are only there where a country's own survey is; one zoom coarser is there everywhere
  return at(zBest).catch(() => at(zBest > 12 ? 12 : zBest));
}
/** How long a set of heights is waited for before the other is used alone, ms. */
const HEIGHTS_WAIT = 100000;
/** Land below the sea's level that isn't sea: [south, west, north, east]. */
const DRY = [
  [30.2, 34.9, 33.4, 36], // Dead Sea and the Jordan valley
  [10.8, 39.5, 15, 42.9], // Danakil and Lake Assal
  [28.3, 25.3, 30.9, 31.2], // Qattara and Faiyum
  [33.2, 5.3, 34.9, 8.9], // Chott Melrhir and Chott el Gharsa
  [42, 87.5, 43.6, 91], // Turpan
  [36, 46, 50.5, 55.5], // around the Caspian
  [-30.5, 135.5, -26.5, 139.5], // Lake Eyre
  [-50, -70.5, -42, -63.4], // Patagonia's basins
];
/**
 * Mapzen's heights with the sea at its own level instead of its floor.
 * @param {Float32Array} h changed in place
 * @param {number} lat degrees
 * @param {number} lon degrees
 */
function seaLevel(h, lat, lon) {
  const low = DRY.some(([a, b, c, d]) => lat >= a && lon >= b && lat <= c && lon <= d) ? LOW : 0;
  for (let i = 0; i < h.length; i++) if (h[i] < low) h[i] = low;
}
/**
 * The middle one of some numbers.
 * @param {number[]} a
 * @returns {number}
 */
const middle = (a) => a.sort((p, q) => p - q)[a.length >> 1];
/**
 * One square of heights from the two sets: Mapterhorn's, except where the two disagree by more than the land's own
 * relief explains and Mapterhorn's is the odd one out: its tiles hold heights no land has, or it is further from the
 * ground nearby that both agree on.
 * @param {{h:Float32Array, broken:boolean}} A Mapterhorn's
 * @param {{h:Float32Array, broken:boolean}} B Mapzen's
 * @param {number} n heights along each side
 * @returns {{h:Float32Array, used:Set<string>}}
 */
function agree(A, B, n) {
  const a = A.h,
    b = B.h,
    out = a.slice(),
    used = new Set(),
    off = new Uint8Array(n * n),
    r = 3;
  let odd = 0;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const k = i * n + j;
      let lo = b[k],
        hi = b[k];
      for (let ii = Math.max(0, i - r); ii <= Math.min(n - 1, i + r); ii += r)
        for (let jj = Math.max(0, j - r); jj <= Math.min(n - 1, j + r); jj += r) {
          const v = b[ii * n + jj];
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      if (Math.abs(a[k] - b[k]) > 100 + (hi - lo) || a[k] < LOW || a[k] > HIGH) {
        off[k] = 1;
        odd++;
      }
    }
  if (odd < n * n) used.add("mapterhorn");
  if (!odd) return { h: out, used };
  // the height both agree on, near a place: looked for in wider and wider squares
  const near = (i, j) => {
    for (let w = 4; w < 2 * n; w *= 2) {
      const v = [],
        step = Math.max(1, w >> 2);
      for (let ii = Math.max(0, i - w); ii <= Math.min(n - 1, i + w); ii += step)
        for (let jj = Math.max(0, j - w); jj <= Math.min(n - 1, j + w); jj += step)
          if (!off[ii * n + jj]) v.push(a[ii * n + jj]);
      if (v.length > 4) return middle(v);
    }
    return null;
  };
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const k = i * n + j;
      if (!off[k]) continue;
      const m = near(i, j),
        aBad = A.broken || a[k] < LOW || a[k] > HIGH,
        bBad = B.broken || b[k] > HIGH,
        useB = aBad !== bBad ? aBad : m != null ? Math.abs(b[k] - m) < Math.abs(a[k] - m) : aBad;
      if (useB) out[k] = b[k];
      used.add(useB ? "mapzen" : "mapterhorn");
    }
  return { h: out, used };
}
/**
 * Squares of ground heights around a place, the world over.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @param {number[][]} squares [half the square's width on the ground (m), heights along each side], finest first
 * @returns {Promise<{sq:Float32Array[], land:string[], again:boolean}>} m above sea level; whose they are; again: one of
 *   the two sets didn't answer, so they are unchecked
 */
export async function worldHeights(lat, lon, squares) {
  const twice = (f) => f().catch(() => new Promise((res) => setTimeout(res, 1200)).then(f)),
    ask = (set) =>
      within(
        twice(() => Promise.all(squares.map(([half, n]) => heightSquare(set, lat, lon, half, n)))),
        HEIGHTS_WAIT,
      ).catch(() => null);
  const [A, B] = await Promise.all([ask(MAPTERHORN), ask(MAPZEN)]);
  if (!A && !B) throw new Error("no heights");
  if (B) for (const q of B) seaLevel(q.h, lat, lon);
  if (!B && (A.some((q) => q.broken) || A.every((q) => q.sea))) throw new Error("no heights");
  if (!A || !B) return { sq: (A || B).map((q) => q.h), land: [A ? "mapterhorn" : "mapzen"], again: true };
  const land = new Set(),
    sq = squares.map(([, n], i) => {
      const { h, used } = agree(A[i], B[i], n);
      used.forEach((u) => land.add(u));
      return h;
    });
  return { sq, land: [...land], again: false };
}
/** How long the elevation of a place is waited for, ms. */
const PLACE_WAIT = 20000;
/**
 * The ground's height at a place, the world over: Mapterhorn's (national surveys where there are some, else Copernicus
 * GLO-30), checked against Open-Meteo's elevation service (Copernicus GLO-90, a height for each 90 m), which stands in
 * where Mapterhorn's is broken or missing. The two are independent services; both answer in about half a second.
 * @param {number} lat degrees
 * @param {number} lon degrees
 * @returns {Promise<number>} m above sea level, to 0.1 m
 */
export async function placeHeight(lat, lon) {
  const fine = async () => {
      const n = 2 ** 12,
        S = MAPTERHORN.size,
        X = ((lon + 180) / 360) * n,
        Y = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n,
        tx = Math.min(n - 1, Math.floor(X)),
        ty = Math.floor(Y);
      if (!(ty >= 0 && ty < n)) throw new Error("no heights"); // past the web maps' edge, by the poles
      const h = await heightTile(MAPTERHORN.url(12, tx, ty), S),
        j = Math.min(S - 1, Math.floor((X - tx) * S)),
        i = Math.min(S - 1, Math.floor((Y - ty) * S)),
        v = h[i * S + j];
      // the land's own relief around it, over about the 90 m the other's heights stand for
      let lo = v,
        hi = v;
      for (let a = Math.max(0, i - 3); a <= Math.min(S - 1, i + 3); a++)
        for (let b = Math.max(0, j - 3); b <= Math.min(S - 1, j + 3); b++) {
          const u = h[a * S + b];
          if (u <= LOW || u >= HIGH) continue; // a hole in the tile
          lo = Math.min(lo, u);
          hi = Math.max(hi, u);
        }
      return { v, relief: hi - lo };
    },
    coarse = async () => {
      const a = JSON.parse(
          await prFetchText(
            `https://api.open-meteo.com/v1/elevation?latitude=${(+lat).toFixed(5)}&longitude=${(+lon).toFixed(5)}`,
          ),
        ),
        v = a && Array.isArray(a.elevation) && a.elevation[0] != null ? +a.elevation[0] : NaN;
      if (!isFinite(v)) throw new Error("no elevation");
      return v;
    },
    [A, B] = await Promise.all([fine, coarse].map((f) => within(f(), PLACE_WAIT).catch(() => null))),
    sound = A && A.v > LOW && A.v < HIGH;
  let v;
  if (sound && B != null) v = Math.abs(A.v - B) <= 60 + Math.min(A.relief, 300) ? A.v : B;
  else if (B != null) v = B;
  // alone, it has at least to be like the ground beside it
  else if (sound && A.relief < 300) v = A.v;
  else throw new Error("no elevation");
  return Math.round(v * 10) / 10;
}

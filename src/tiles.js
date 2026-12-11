// Map overlays computed in the browser from real elevation tiles:
//  - danger: each forecast zone colored by its rating for the elevation band of every pixel
//  - problems: slopes of 30°+ whose aspect and elevation band match today's avalanche problems
//  - slope: slope-angle shading (20°+)
import { DEM_TILES, TREELINE_FT } from './config.js';
import { L, ASPECTS, rgb } from './util.js';
import { ratingsFor, problemColor } from './avy.js';

export const DEM_MAX_Z = 14;
const SIZE = 256;
const demCache = new Map();

export const lon2x = (lon, z) => ((lon + 180) / 360) * 2 ** z;
export const lat2y = (lat, z) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z; };
export const y2lat = (y, z) => { const n = Math.PI - (2 * Math.PI * y) / 2 ** z; return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };

// Terrarium encoding: meters = R*256 + G + B/256 - 32768
export function decodeTerrarium(px) {
  const out = new Float32Array(px.length / 4);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = px[j] * 256 + px[j + 1] + px[j + 2] / 256 - 32768;
  return out;
}

async function demTile(z, x, y) {
  const key = `${z}/${x}/${y}`;
  if (demCache.has(key)) { const v = demCache.get(key); demCache.delete(key); demCache.set(key, v); return v; }
  const p = (async () => {
    const url = DEM_TILES.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    const r = await fetch(url);
    if (!r.ok) throw new Error('elevation tile ' + r.status);
    const bmp = await createImageBitmap(await r.blob());
    const c = new OffscreenCanvas(SIZE, SIZE), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, SIZE, SIZE);
    return decodeTerrarium(g.getImageData(0, 0, SIZE, SIZE).data);
  })();
  demCache.set(key, p);
  if (demCache.size > 300) demCache.delete(demCache.keys().next().value);
  try { return await p; } catch (e) { demCache.delete(key); throw e; }
}

// Slope (degrees) and aspect index (0=N … 7=NW) for every pixel of a tile.
export function slopeAspect(E, z, y) {
  const lat = y2lat(y + 0.5, z), mpp = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
  const SL = new Uint8Array(E.length), AS = new Uint8Array(E.length);
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const i = r * SIZE + c, l = c ? i - 1 : i, rt = c < SIZE - 1 ? i + 1 : i, up = r ? i - SIZE : i, dn = r < SIZE - 1 ? i + SIZE : i;
    const gx = (E[rt] - E[l]) / ((rt - l) * mpp || 1), gn = (E[up] - E[dn]) / ((((dn - up) / SIZE) * mpp) || 1);
    SL[i] = Math.min(90, Math.round((Math.atan(Math.hypot(gx, gn)) * 180) / Math.PI));
    const az = ((Math.atan2(-gx, -gn) * 180) / Math.PI + 360) % 360;
    AS[i] = Math.round(az / 45) % 8;
  }
  return { SL, AS };
}

// Paint each zone's outline into the tile so every pixel knows its zone (0 = outside).
function zoneMask(zones, z, x, y) {
  const c = new OffscreenCanvas(SIZE, SIZE), g = c.getContext('2d', { willReadFrequently: true });
  zones.forEach((zone, k) => {
    const polys = zone.geometry.type === 'MultiPolygon' ? zone.geometry.coordinates : zone.geometry.type === 'Polygon' ? [zone.geometry.coordinates] : [];
    g.beginPath();
    for (const poly of polys) for (const ring of poly) ring.forEach(([lon, lat], i) => {
      const px = (lon2x(lon, z) - x) * SIZE, py = (lat2y(lat, z) - y) * SIZE;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    });
    g.fillStyle = `rgb(${(k + 1) * 20},0,0)`; g.fill('evenodd');
  });
  const d = g.getImageData(0, 0, SIZE, SIZE).data, M = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < M.length; i++) if (d[i * 4 + 3] > 127) M[i] = Math.round(d[i * 4] / 20);
  return M;
}

const SLOPE_BANDS = [[20, 24, '#a8d8a0'], [25, 26, '#d4e86a'], [27, 29, '#f4e04d'], [30, 31, '#f5a623'], [32, 34, '#ef6c22'], [35, 45, '#d7261e'], [46, 50, '#9b30b0'], [51, 90, '#2a2f55']];
export const SLOPE_LEGEND = SLOPE_BANDS.map(([a, b, c]) => [c, b === 90 ? `${a}°+` : `${a}–${b}°`]);
const SLOPE_RGB = []; for (let s = 0; s <= 90; s++) { const b = SLOPE_BANDS.find((x) => s >= x[0] && s <= x[1]); SLOPE_RGB[s] = b ? rgb(b[2]) : null; }

export const bandOf = (ft) => (ft >= TREELINE_FT.default.above ? 0 : ft >= TREELINE_FT.default.near ? 1 : 2);

export async function renderTile(state, layer, z, x, y) {
  const E = await demTile(Math.min(z, DEM_MAX_Z), x, y);
  const { SL, AS } = slopeAspect(E, z, y);
  const zones = state.zones || [];
  const ZM = layer === 'slope' ? null : zoneMask(zones, z, x, y);
  const img = new ImageData(SIZE, SIZE), d = img.data;
  const dangerRGB = zones.map((zn) => ratingsFor(zn, state.day).map((r) => [r, rgb(L[r].c)]));
  const probs = zones.map((zn) => ((zn.forecast && zn.forecast.problems) || []).map((p, i) => ({ p, i, c: rgb(problemColor(p.name, i)) })).filter((q) => state.problem === -1 || q.i === state.problem));
  for (let i = 0; i < E.length; i++) {
    const j = i * 4, ft = E[i] * 3.281;
    let col = null, dark = false;
    if (layer === 'slope') col = SLOPE_RGB[SL[i]];
    else if (ZM[i]) {
      const k = ZM[i] - 1, band = bandOf(ft);
      if (layer === 'danger') { const [r, c] = dangerRGB[k][band]; if (r > 0) col = c; }
      else if (layer === 'problems' && SL[i] >= 30) {
        const cell = `${ASPECTS[AS[i]]}|${band}`; let n = 0;
        for (const q of probs[k]) if (q.p.cells.has(cell)) { if (!col) col = q.c; n++; }
        if (n > 1 && (((i % SIZE) + ((i / SIZE) | 0)) & 3) === 0) dark = true;
      }
    }
    if (col) { const f = dark ? 0.55 : 1; d[j] = col[0] * f; d[j + 1] = col[1] * f; d[j + 2] = col[2] * f; d[j + 3] = 255; }
  }
  const c = new OffscreenCanvas(SIZE, SIZE); c.getContext('2d').putImageData(img, 0, 0);
  return (await c.convertToBlob({ type: 'image/png' })).arrayBuffer();
}

// Elevation, slope and aspect at one point (used for the hover readout and the route checker).
const saCache = new Map();
export async function sampleAt(lng, lat, z = 13) {
  const fx = lon2x(lng, z), fy = lat2y(lat, z), x = Math.floor(fx), y = Math.floor(fy), key = `${z}/${x}/${y}`;
  const E = await demTile(z, x, y);
  if (!saCache.has(key)) { saCache.set(key, slopeAspect(E, z, y)); if (saCache.size > 120) saCache.delete(saCache.keys().next().value); }
  const { SL, AS } = saCache.get(key);
  const i = Math.min(SIZE - 1, Math.floor((fy - y) * SIZE)) * SIZE + Math.min(SIZE - 1, Math.floor((fx - x) * SIZE));
  return { ft: E[i] * 3.281, slope: SL[i], asp: ASPECTS[AS[i]] };
}

export function registerProtocol(maplibregl, getState) {
  maplibregl.addProtocol('avy', async (params) => {
    const m = params.url.match(/^avy:\/\/(\w+)\/\d+\/(\d+)\/(\d+)\/(\d+)/);
    if (!m) throw new Error('bad tile url');
    const data = await renderTile(getState(), m[1], +m[2], +m[3], +m[4]);
    return { data };
  });
}

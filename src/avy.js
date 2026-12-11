// Live avalanche forecast data from avalanche.org (public API, v2).
// Requests go through our own /api/avy proxy (netlify/functions/avy.mjs), which adds caching
// and avoids browser cross-site limits. If the proxy is missing, we try the API directly.
import { REGION_STATE, CENTER_IDS } from './config.js';
import { ASPECTS } from './util.js';

const API = 'https://api.avalanche.org/v2/public/';

async function getJSON(path) {
  for (const base of ['/api/avy/', API]) {
    try {
      const r = await fetch(base + path, { headers: { Accept: 'application/json' } });
      if (r.ok) return await r.json();
    } catch (e) { /* try the next route */ }
  }
  throw new Error('Could not reach avalanche.org');
}

const ASP_WORD = { north: 'N', northeast: 'NE', east: 'E', southeast: 'SE', south: 'S', southwest: 'SW', west: 'W', northwest: 'NW' };
const BAND_WORD = { upper: 0, middle: 1, lower: 2 };

// "northeast upper" -> { asp: 'NE', band: 0 }
export function parseLocation(s) {
  const [a, b] = String(s || '').toLowerCase().trim().split(/\s+/);
  const asp = ASP_WORD[a], band = BAND_WORD[b];
  return asp && band !== undefined ? { asp, band } : null;
}

const LIKELIHOOD = ['unlikely', 'possible', 'likely', 'very likely', 'almost certain'];
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const rating = (v) => { const n = num(v); return n === null ? 0 : Math.max(0, Math.min(5, Math.round(n))); };

export function parseProblem(p) {
  const locs = (Array.isArray(p.location) ? p.location : []).map(parseLocation).filter(Boolean);
  const sizes = (Array.isArray(p.size) ? p.size : [p.size]).map(num).filter((x) => x !== null);
  return {
    name: String(p.name || 'Avalanche problem'),
    asp: [...new Set(locs.map((l) => l.asp))].sort((x, y) => ASPECTS.indexOf(x) - ASPECTS.indexOf(y)),
    el: [...new Set(locs.map((l) => l.band))].sort(),
    cells: new Set(locs.map((l) => `${l.asp}|${l.band}`)),
    likelihood: Math.max(0, LIKELIHOOD.indexOf(String(p.likelihood || '').toLowerCase())),
    likelihoodText: String(p.likelihood || ''),
    size: sizes.length ? [Math.min(...sizes), Math.max(...sizes)] : null,
    discussion: String(p.discussion || ''),
    rank: num(p.rank) ?? 99,
  };
}

// danger: [{lower, middle, upper, valid_day}] -> {current:[above,near,below], tomorrow:[...]}
export function parseDanger(arr) {
  const out = { current: null, tomorrow: null };
  for (const d of Array.isArray(arr) ? arr : []) {
    const key = d.valid_day === 'tomorrow' ? 'tomorrow' : 'current';
    out[key] = [rating(d.upper), rating(d.middle), rating(d.lower)];
  }
  return out;
}

export function parseForecast(f) {
  return {
    type: f.product_type || '',
    published: f.published_time || null,
    expires: f.expires_time || null,
    author: f.author || '',
    bottomLine: f.bottom_line || '',
    discussion: f.hazard_discussion || '',
    danger: parseDanger(f.danger),
    problems: (Array.isArray(f.forecast_avalanche_problems) ? f.forecast_avalanche_problems : []).map(parseProblem).sort((a, b) => a.rank - b.rank),
    weather: f.weather_discussion || '',
  };
}

// The map layer lists each forecast zone with its outline and today's overall danger.
export async function loadZones() {
  let feats = [];
  try { const fc = await getJSON('products/map-layer'); feats = (fc.features || []).filter((f) => (f.properties || {}).state === REGION_STATE); } catch (e) { /* fall back below */ }
  if (!feats.length) {
    const all = await Promise.all(CENTER_IDS.map((c) => getJSON(`products/map-layer/${c}`).catch(() => null)));
    feats = all.flatMap((fc) => (fc && fc.features) || []).filter((f) => !(f.properties || {}).state || f.properties.state === REGION_STATE);
  }
  return feats.map((f) => {
    const p = f.properties || {};
    return {
      id: String(f.id ?? p.id ?? p.name),
      name: String(p.name || 'Forecast zone'),
      centerId: String(p.center_id || ''),
      centerName: String(p.center || 'Avalanche center'),
      overall: rating(p.danger_level),
      offSeason: !!p.off_season,
      travelAdvice: String(p.travel_advice || ''),
      link: /^https:\/\//.test(p.link || '') ? p.link : null,
      centerLink: /^https:\/\//.test(p.center_link || '') ? p.center_link : null,
      geometry: f.geometry,
      forecast: null,
    };
  }).filter((z) => z.geometry && z.centerId).sort((a, b) => a.centerName.localeCompare(b.centerName) || a.name.localeCompare(b.name));
}

export async function loadForecast(zone) {
  const f = await getJSON(`product?type=forecast&center_id=${encodeURIComponent(zone.centerId)}&zone_id=${encodeURIComponent(zone.id)}`);
  zone.forecast = parseForecast(f || {});
  return zone.forecast;
}

// Ratings for a zone and day as [above, near, below]; falls back to the overall rating.
export function ratingsFor(zone, day) {
  const d = zone.forecast && zone.forecast.danger;
  const r = d && (day === 'tomorrow' ? d.tomorrow : d.current);
  return r || [zone.overall, zone.overall, zone.overall];
}

export const PROBLEM_COLORS = {
  'wind slab': '#e0438a', 'storm slab': '#4a63e0', 'persistent slab': '#8a2be2', 'deep persistent slab': '#5a189a',
  'wet slab': '#0f9b8e', 'loose wet': '#2a9d8f', 'wet loose': '#2a9d8f', 'loose dry': '#64a6e8', 'dry loose': '#64a6e8', 'cornice': '#c2185b', 'glide': '#8d6e63',
};
export const problemColor = (name, i = 0) => PROBLEM_COLORS[String(name).toLowerCase()] || ['#e0438a', '#4a63e0', '#8a2be2', '#0f9b8e'][i % 4];

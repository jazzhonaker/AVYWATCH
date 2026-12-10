// Mountain weather from the National Weather Service (api.weather.gov, free, no key).
import { WX_POINTS } from './config.js';
import { $, esc, cleanHtml } from './util.js';

const cache = {};
let current = WX_POINTS[0].id, discussionHtml = '';

async function nws(url) {
  const r = await fetch(url, { headers: { Accept: 'application/geo+json' } });
  if (!r.ok) throw new Error('NWS ' + r.status);
  return r.json();
}

async function load(pt) {
  if (cache[pt.id] && Date.now() - cache[pt.id].at < 15 * 60e3) return cache[pt.id];
  const meta = await nws(`https://api.weather.gov/points/${pt.lat.toFixed(4)},${pt.lon.toFixed(4)}`);
  const fc = await nws(meta.properties.forecast);
  const out = { at: Date.now(), periods: fc.properties.periods || [], elev: fc.properties.elevation && fc.properties.elevation.value, updated: fc.properties.updateTime || fc.properties.updated };
  cache[pt.id] = out; return out;
}

function render(pt, d) {
  const ft = Number.isFinite(d.elev) ? Math.round(d.elev * 3.281).toLocaleString() + ' ft' : 'unknown elevation';
  $('wxmeta').textContent = `${pt.name} · forecast grid elevation about ${ft}${d.updated ? ' · updated ' + new Date(d.updated).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : ''} · source: National Weather Service`;
  $('wxbody').innerHTML = `<div class="wxgrid">${d.periods.slice(0, 10).map((p) => {
    const pop = p.probabilityOfPrecipitation && Number.isFinite(p.probabilityOfPrecipitation.value) ? `${p.probabilityOfPrecipitation.value}% chance of precipitation` : '';
    return `<div class="wxp${p.isDaytime ? '' : ' night'}"><b>${esc(p.name)}</b><span class="t">${esc(p.temperature)}°${esc(p.temperatureUnit)}</span><span>${esc(p.shortForecast)}</span>
      <span class="small mute">Wind ${esc(p.windDirection)} ${esc(p.windSpeed)}${pop ? ' · ' + esc(pop) : ''}</span><details><summary class="small">Details</summary><p class="small" style="margin:6px 0 0">${esc(p.detailedForecast)}</p></details></div>`;
  }).join('')}</div>`;
}

export function setDiscussion(html) {
  discussionHtml = html || '';
  $('wxdisc').innerHTML = discussionHtml ? `<div class="card" style="margin-top:20px"><h3>Avalanche center weather discussion</h3><div class="prose">${cleanHtml(discussionHtml)}</div></div>` : '';
}

export async function showWeather() {
  const pt = WX_POINTS.find((p) => p.id === current) || WX_POINTS[0];
  $('wxpts').innerHTML = WX_POINTS.map((p) => `<button data-wx="${p.id}" aria-pressed="${p.id === pt.id}">${esc(p.name)}</button>`).join('');
  $('wxpts').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { current = b.dataset.wx; showWeather(); }));
  $('wxbody').innerHTML = '<p class="mute">Loading weather…</p>';
  try { render(pt, await load(pt)); }
  catch (e) { $('wxmeta').textContent = ''; $('wxbody').innerHTML = `<div class="err">Couldn't load the National Weather Service forecast right now. Try again in a few minutes, or see <a href="https://www.weather.gov">weather.gov</a>.</div>`; }
}

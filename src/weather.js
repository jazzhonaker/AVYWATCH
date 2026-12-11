// Mountain weather from the National Weather Service (api.weather.gov, free, no key).
import { WX_POINTS } from './config.js';
import { $, esc, cleanHtml } from './util.js';

const AREAS = [['Mt Hood', ['hood']], ['Central Cascades', ['santiam', 'sisters', 'bachelor']], ['Wallowas & Blues', ['wallowas', 'elkhorns']], ['Southern Oregon', ['ashland']]];
const cache = {};
let current = (() => { try { const v = localStorage.getItem('avy-wx'); return WX_POINTS.some((p) => p.id === v) ? v : WX_POINTS[0].id; } catch (e) { return WX_POINTS[0].id; } })();
let discussionHtml = '', wired = false;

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

// "New snow accumulation of 2 to 4 inches possible." → "2–4 in"
export function snowOf(text) {
  const m = /new snow accumulation of ([^.]+?)(?: possible)?\./i.exec(text || '');
  if (!m) return '';
  return m[1].replace(/around /i, '~').replace(/less than (one|half an) inch/i, '<1 in').replace(/(\d+) to (\d+) inches?/i, '$1–$2 in').replace(/(\d+) inches?/i, '$1 in').replace(/one inch/i, '1 in');
}
const popOf = (p) => (p && p.probabilityOfPrecipitation && Number.isFinite(p.probabilityOfPrecipitation.value) ? p.probabilityOfPrecipitation.value : null);
const ICONS = [[/snow|flurr|blizzard/i, '❄'], [/thunder/i, '⛈'], [/rain|shower|drizzle/i, '🌧'], [/fog/i, '🌫'], [/cloudy|overcast/i, '☁'], [/partly|mostly sunny|mostly clear/i, '⛅'], [/sunny|clear/i, '☀']];
const icon = (t) => (ICONS.find(([re]) => re.test(t || '')) || [0, '·'])[1];

// Pair each day period with the night after it, so a day is one row.
export function byDay(periods) {
  const days = [];
  for (const p of periods) {
    const key = (p.startTime || '').slice(0, 10);
    let d = days.find((x) => x.key === key);
    if (!d) { d = { key, day: null, night: null }; days.push(d); }
    if (p.isDaytime) d.day = p; else d.night = p;
  }
  return days;
}

function render(pt, d) {
  const ft = Number.isFinite(d.elev) ? Math.round(d.elev * 3.281).toLocaleString() + ' ft' : 'unknown elevation';
  $('wxmeta').textContent = `Forecast for ${pt.name} at about ${ft}${d.updated ? ' · updated ' + new Date(d.updated).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : ''} · National Weather Service. Temperatures and snow can differ a lot with elevation.`;
  const now = d.periods[0], next = d.periods[1];
  const snow3 = d.periods.slice(0, 6).map((p) => snowOf(p.detailedForecast)).filter(Boolean);
  const hero = now ? `<div class="wxnow card">
    <div class="wxnowmain"><span class="wxic" aria-hidden="true">${icon(now.shortForecast)}</span><div><div class="small mute">${esc(now.name)}</div><div class="wxbig">${esc(now.temperature)}°</div></div></div>
    <div class="wxnowtxt"><b>${esc(now.shortForecast)}</b><p style="margin:4px 0 0">${esc(now.detailedForecast)}</p></div>
    <dl class="wxfacts"><div><dt>Wind</dt><dd>${esc(now.windDirection)} ${esc(now.windSpeed)}</dd></div><div><dt>Precipitation</dt><dd>${popOf(now) != null ? popOf(now) + '%' : '—'}</dd></div><div><dt>New snow</dt><dd>${esc(snowOf(now.detailedForecast) || 'None forecast')}</dd></div>${next ? `<div><dt>${esc(next.name)}</dt><dd>${esc(next.temperature)}° · ${esc(next.shortForecast)}</dd></div>` : ''}</dl>
    ${snow3.length ? `<p class="small" style="margin:0;grid-column:1/-1"><b>Snow in the next 3 days:</b> ${esc(snow3.join(', then '))}</p>` : ''}</div>` : '';
  const rows = byDay(d.periods).slice(0, 7).map((x) => {
    const main = x.day || x.night, label = x.day ? x.day.name : x.night.name;
    const parts = [[x.day, 'day'], [x.night, 'night']].filter(([p]) => p && snowOf(p.detailedForecast)).map(([p, w]) => `${esc(snowOf(p.detailedForecast))} ${w}`);
    const snow = parts.length === 1 ? parts[0].replace(/ (day|night)$/, '') : parts.join('<br>');
    const pop = Math.max(popOf(x.day) ?? -1, popOf(x.night) ?? -1);
    return `<details class="wxrow"><summary>
      <span class="wxd">${esc(label.replace(/ Night$/, ''))}</span>
      <span class="wxi" aria-hidden="true">${icon(main.shortForecast)}</span>
      <span class="wxc">${esc(main.shortForecast)}</span>
      <span class="wxt">${x.day ? `<b>${esc(x.day.temperature)}°</b>` : '<b class="mute">—</b>'} <span class="mute">/ ${x.night ? esc(x.night.temperature) + '°' : '—'}</span></span>
      <span class="wxw">${esc(main.windDirection)} ${esc(main.windSpeed)}</span>
      <span class="wxs">${snow ? '❄ ' + snow : pop >= 0 ? esc(pop) + '%' : ''}</span></summary>
      <div class="wxmore">${[x.day, x.night].filter(Boolean).map((p) => `<p><b>${esc(p.name)}:</b> ${esc(p.detailedForecast)}</p>`).join('')}</div></details>`;
  }).join('');
  $('wxbody').innerHTML = hero + `<div class="card wxtable"><div class="wxhead" aria-hidden="true"><span>Day</span><span></span><span>Conditions</span><span>High / Low</span><span>Wind</span><span>Snow / precip.</span></div>${rows}<p class="small mute" style="margin:10px 0 0">Tap a day for the full forecast.</p></div>`;
}

export function setDiscussion(html) {
  discussionHtml = html || '';
  $('wxdisc').innerHTML = discussionHtml ? `<div class="card" style="margin-top:20px"><h3>Avalanche center weather discussion</h3><div class="prose">${cleanHtml(discussionHtml)}</div></div>` : '';
}

export async function showWeather() {
  const pt = WX_POINTS.find((p) => p.id === current) || WX_POINTS[0];
  $('wxcur').textContent = pt.name;
  const listed = new Set(AREAS.flatMap((a) => a[1]));
  const groups = [...AREAS, ['Other', WX_POINTS.map((p) => p.id).filter((id) => !listed.has(id))]].filter((a) => a[1].length);
  $('wxpts').innerHTML = groups.map(([name, ids]) => `<div><div class="small mute wxarea">${esc(name)}</div>${ids.map((id) => WX_POINTS.find((p) => p.id === id)).filter(Boolean).map((p) => `<button type="button" data-wx="${p.id}" aria-pressed="${p.id === pt.id}">${esc(p.name)}</button>`).join('')}</div>`).join('');
  if (!wired) {
    wired = true;
    $('wxpts').addEventListener('click', (e) => {
      const b = e.target.closest('[data-wx]'); if (!b) return;
      current = b.dataset.wx; try { localStorage.setItem('avy-wx', current); } catch (err) { /* ignore */ }
      $('wxpick').open = false; showWeather();
    });
  }
  $('wxbody').innerHTML = '<p class="mute">Loading weather…</p>';
  try { const d = await load(pt); if (pt.id === current) render(pt, d); }
  catch (e) { $('wxmeta').textContent = ''; $('wxbody').innerHTML = `<div class="err">Couldn't load the National Weather Service forecast right now. Try again in a few minutes, or see <a href="https://www.weather.gov">weather.gov</a>.</div>`; }
}

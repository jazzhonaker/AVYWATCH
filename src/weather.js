// Mountain weather from the National Weather Service (api.weather.gov, free, no key).
import { WX_POINTS } from './config.js';
import { $, esc, cleanHtml } from './util.js';

const AREAS = [['Mt Hood', ['hood']], ['Central Cascades', ['santiam', 'sisters', 'bachelor']], ['Wallowas & Blues', ['wallowas', 'elkhorns']], ['Southern Oregon', ['ashland']]];
const cache = {};
let current = (() => { try { const v = localStorage.getItem('avy-wx'); return WX_POINTS.some((p) => p.id === v) ? v : WX_POINTS[0].id; } catch (e) { return WX_POINTS[0].id; } })();
let discussionHtml = '', wired = false;
let DAYS = (() => { try { return +localStorage.getItem('avy-wxdays') === 10 ? 10 : 7; } catch (e) { return 7; } })();
const CHARTS = {};

async function nws(url) {
  const r = await fetch(url, { headers: { Accept: 'application/geo+json' } });
  if (!r.ok) throw new Error('NWS ' + r.status);
  return r.json();
}

async function load(pt) {
  if (cache[pt.id] && Date.now() - cache[pt.id].at < 15 * 60e3) return cache[pt.id];
  const meta = await nws(`https://api.weather.gov/points/${pt.lat.toFixed(4)},${pt.lon.toFixed(4)}`);
  const [fc, hr] = await Promise.all([nws(meta.properties.forecast), nws(meta.properties.forecastHourly).catch(() => null)]);
  const elev = fc.properties.elevation && fc.properties.elevation.value;
  const out = { at: Date.now(), periods: fc.properties.periods || [], hours: (hr && hr.properties.periods) || [], elev, updated: fc.properties.updateTime || fc.properties.updated, ext: null };
  out.ext = extended(pt, elev).catch(() => null);
  cache[pt.id] = out; return out;
}

// Days 8–10: the National Weather Service stops at 7 days, so the outlook comes from Open-Meteo (free model data), at the same elevation.
async function extended(pt, elevM) {
  const q = new URLSearchParams({ latitude: pt.lat, longitude: pt.lon, daily: 'temperature_2m_max,temperature_2m_min,snowfall_sum,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant,weather_code', temperature_unit: 'fahrenheit', wind_speed_unit: 'mph', precipitation_unit: 'inch', timezone: 'America/Los_Angeles', forecast_days: '10' });
  if (Number.isFinite(elevM)) q.set('elevation', String(Math.round(elevM)));
  const r = await fetch('https://api.open-meteo.com/v1/forecast?' + q);
  if (!r.ok) throw new Error('open-meteo ' + r.status);
  const d = (await r.json()).daily;
  return d.time.map((t, i) => ({ date: t, hi: d.temperature_2m_max[i], lo: d.temperature_2m_min[i], snow: d.snowfall_sum[i], pop: d.precipitation_probability_max[i], wind: d.wind_speed_10m_max[i], dir: d.wind_direction_10m_dominant[i], code: d.weather_code[i] }));
}
const WMO = [[[0], 'Clear'], [[1, 2], 'Partly cloudy'], [[3], 'Cloudy'], [[45, 48], 'Fog'], [[51, 53, 55, 56, 57], 'Drizzle'], [[61, 63, 65, 66, 67, 80, 81, 82], 'Rain'], [[71, 73, 77, 85], 'Snow'], [[75, 86], 'Heavy snow'], [[95, 96, 99], 'Thunderstorms']];
export const wmoText = (c) => (WMO.find(([cs]) => cs.includes(c)) || [0, 'Mixed'])[1];
const compass = (deg) => (Number.isFinite(deg) ? ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8] : '');

// Hourly temperature chart (one series) with a 32°F line, plus a separate precipitation-chance strip on the same time axis.
const hrLabel = (d) => d.toLocaleTimeString(undefined, { hour: 'numeric' }).replace(':00', '').replace(' AM', 'a').replace(' PM', 'p');
export function hourlyChart(id, hours) {
  if (!hours.length) return '<p class="small mute">Hourly temperatures aren\'t available right now.</p>';
  CHARTS[id] = hours;
  const W = 720, H = 170, P = { l: 34, r: 10, t: 12, b: 22 }, PH = 46;
  const ts = hours.map((h) => h.temperature), lo = Math.floor((Math.min(...ts) - 3) / 5) * 5, hi = Math.ceil((Math.max(...ts) + 3) / 5) * 5;
  const x = (i) => P.l + (i / Math.max(1, hours.length - 1)) * (W - P.l - P.r), y = (t) => P.t + (1 - (t - lo) / (hi - lo)) * (H - P.t - P.b);
  const step = hi - lo > 30 ? 10 : 5, grid = [];
  for (let t = lo; t <= hi; t += step) grid.push(`<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" class="wxg"/><text x="${P.l - 6}" y="${y(t) + 4}" text-anchor="end" class="wxax">${t}°</text>`);
  const frz = lo < 32 && hi > 32 ? `<line x1="${P.l}" x2="${W - P.r}" y1="${y(32)}" y2="${y(32)}" class="wxfrz"/><text x="${W - P.r}" y="${y(32) - 4}" text-anchor="end" class="wxax">32° freezing</text>` : '';
  const every = hours.length > 30 ? 6 : 3, ticks = [];
  hours.forEach((h, i) => { const d = new Date(h.startTime); if (d.getHours() % every === 0) ticks.push(`<text x="${x(i)}" y="${H - 6}" text-anchor="middle" class="wxax${d.getHours() === 0 ? ' wxday' : ''}">${d.getHours() === 0 ? d.toLocaleDateString(undefined, { weekday: 'short' }) : hrLabel(d)}</text>`); });
  const line = hours.map((h, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(h.temperature).toFixed(1)}`).join('');
  const bw = Math.max(1, (W - P.l - P.r) / hours.length - 2);
  const bars = hours.map((h, i) => { const v = popOf(h) || 0; const bh = (v / 100) * (PH - 8); return v ? `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${(PH - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="${Math.min(2, bw / 2)}" class="wxbar"/>` : ''; }).join('');
  const nightBands = []; let ns = null;
  hours.forEach((h, i) => { if (!h.isDaytime && ns === null) ns = i; if ((h.isDaytime || i === hours.length - 1) && ns !== null) { nightBands.push(`<rect x="${x(ns)}" y="${P.t}" width="${Math.max(0, x(i) - x(ns))}" height="${H - P.t - P.b}" class="wxnight"/>`); ns = null; } });
  return `<div class="wxchart" data-chart="${id}">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Hourly temperature from ${ts[0]}° to ${ts[ts.length - 1]}°, low ${Math.min(...ts)}°, high ${Math.max(...ts)}°">${nightBands.join('')}${grid.join('')}${frz}<path d="${line}" class="wxline"/>${ticks.join('')}<line class="wxcross" y1="${P.t}" y2="${H - P.b}" x1="0" x2="0" style="display:none"/><circle class="wxdot" r="5" cx="0" cy="0" style="display:none"/></svg>
    <div class="small mute wxplab">Chance of precipitation</div>
    <svg viewBox="0 0 ${W} ${PH}" aria-hidden="true"><line x1="${P.l}" x2="${W - P.r}" y1="${PH}" y2="${PH}" class="wxg"/>${bars}<line class="wxcross" y1="0" y2="${PH}" x1="0" x2="0" style="display:none"/></svg>
    <div class="wxtip" hidden></div><div class="wxmeta2" data-w="${W}" data-l="${P.l}" data-r="${P.r}" data-t="${P.t}" data-h="${H}" data-lo="${lo}" data-hi="${hi}" data-b="${P.b}" hidden></div></div>`;
}
function wireCharts(root) {
  root.querySelectorAll('.wxchart').forEach((el) => {
    if (el.dataset.wired) return; el.dataset.wired = '1';
    const hours = CHARTS[el.dataset.chart], m = el.querySelector('.wxmeta2').dataset, tip = el.querySelector('.wxtip');
    const W = +m.w, L = +m.l, R = +m.r, T = +m.t, H = +m.h, lo = +m.lo, hi = +m.hi, B = +m.b;
    const svg = el.querySelector('svg');
    const move = (e) => {
      const rc = svg.getBoundingClientRect(), vx = ((e.clientX - rc.left) / rc.width) * W;
      const i = Math.max(0, Math.min(hours.length - 1, Math.round(((vx - L) / (W - L - R)) * (hours.length - 1))));
      const h = hours[i], px = L + (i / Math.max(1, hours.length - 1)) * (W - L - R), py = T + (1 - (h.temperature - lo) / (hi - lo)) * (H - T - B);
      el.querySelectorAll('.wxcross').forEach((c) => { c.setAttribute('x1', px); c.setAttribute('x2', px); c.style.display = ''; });
      const dot = el.querySelector('.wxdot'); dot.setAttribute('cx', px); dot.setAttribute('cy', py); dot.style.display = '';
      const d = new Date(h.startTime);
      tip.innerHTML = `<b>${esc(d.toLocaleDateString(undefined, { weekday: 'short' }))} ${esc(d.toLocaleTimeString(undefined, { hour: 'numeric' }))}</b><span class="wxtt">${esc(h.temperature)}°F</span>${esc(h.shortForecast)}<br>Wind ${esc(h.windDirection)} ${esc(h.windSpeed)}${popOf(h) != null ? ` · ${esc(popOf(h))}% precip.` : ''}`;
      tip.hidden = false;
      const left = (px / W) * rc.width; tip.style.left = Math.max(0, Math.min(rc.width - tip.offsetWidth, left - tip.offsetWidth / 2)) + 'px';
    };
    const leave = () => { tip.hidden = true; el.querySelectorAll('.wxcross, .wxdot').forEach((c) => { c.style.display = 'none'; }); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerdown', move); el.addEventListener('pointerleave', leave);
  });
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
  const hoursOn = (key) => d.hours.filter((h) => (h.startTime || '').slice(0, 10) === key);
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
      <div class="wxmore">${hoursOn(x.key).length > 3 ? hourlyChart('d' + x.key, hoursOn(x.key)) : ''}${[x.day, x.night].filter(Boolean).map((p) => `<p><b>${esc(p.name)}:</b> ${esc(p.detailedForecast)}</p>`).join('')}</div></details>`;
  }).join('');
  const shown = new Set(byDay(d.periods).slice(0, 7).map((x) => x.key));
  const extRows = (ext) => (ext || []).filter((e) => !shown.has(e.date)).slice(0, Math.max(0, 10 - shown.size)).map((e) => {
    const name = new Date(e.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'long' });
    const snow = e.snow >= 0.5 ? `${Math.round(e.snow)} in` : e.snow > 0 ? '<1 in' : '';
    return `<details class="wxrow wxext"><summary><span class="wxd">${esc(name)}<small>Outlook</small></span><span class="wxi" aria-hidden="true">${icon(wmoText(e.code))}</span><span class="wxc">${esc(wmoText(e.code))}</span>
      <span class="wxt"><b>${Math.round(e.hi)}°</b> <span class="mute">/ ${Math.round(e.lo)}°</span></span><span class="wxw">${esc(compass(e.dir))} up to ${Math.round(e.wind)} mph</span><span class="wxs">${snow ? '❄ ~' + esc(snow) : Number.isFinite(e.pop) ? esc(e.pop) + '%' : ''}</span></summary>
      <div class="wxmore"><p>Days 8–10 are a computer-model outlook from Open-Meteo, not a National Weather Service forecast. Treat them as a rough trend: they often change.</p></div></details>`;
  }).join('');
  const next48 = d.hours.slice(0, 48);
  $('wxbody').innerHTML = hero + `<div class="card" style="margin-bottom:16px"><h3 style="margin:0 0 8px">Temperature, next 48 hours</h3>${hourlyChart('n48', next48)}<p class="small mute" style="margin:6px 0 0">Shaded = night. Hover or tap the chart for each hour.</p></div>`
    + `<div class="card wxtable"><div class="wxtop"><h3 style="margin:0">Daily forecast</h3><div class="seg" id="wxdays" role="group" aria-label="Days to show"><button type="button" data-days="7" aria-pressed="${DAYS === 7}">7 days</button><button type="button" data-days="10" aria-pressed="${DAYS === 10}">10 days</button></div></div>
      <div class="wxhead" aria-hidden="true"><span>Day</span><span></span><span>Conditions</span><span>High / Low</span><span>Wind</span><span>Snow / precip.</span></div>${rows}<div id="wxext">${DAYS === 10 ? '<p class="small mute" style="margin:10px 0">Loading days 8–10…</p>' : ''}</div>
      <p class="small mute" style="margin:10px 0 0">Tap a day for its hour-by-hour temperatures and the full forecast.</p></div>`;
  wireCharts($('wxbody'));
  $('wxdays').addEventListener('click', (e) => { const b = e.target.closest('[data-days]'); if (!b) return; DAYS = +b.dataset.days; try { localStorage.setItem('avy-wxdays', String(DAYS)); } catch (err) { /* ignore */ } render(pt, d); });
  if (DAYS === 10) d.ext.then((ext) => { if (!$('wxext') || pt.id !== current) return; $('wxext').innerHTML = ext ? extRows(ext) : '<p class="small mute" style="margin:10px 0">The 8–10 day outlook isn\'t available right now.</p>'; });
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

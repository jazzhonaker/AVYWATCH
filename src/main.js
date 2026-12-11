import './style.css';
import { $, esc, L, lvl, ADV, ELEV, cleanHtml, fmtTime } from './util.js';
import { OFFICIAL_URL } from './config.js';
import { loadZones, loadForecast, ratingsFor, problemColor } from './avy.js';
import { initMap, setZones, setDay, setSelected, goHome, refreshLegend, moveMap } from './map.js';
import { initAuth } from './supa.js';
import { initObservations, setActive as setObsActive, setZoneOptions } from './observations.js';
import { initAccount, renderProfile } from './account.js';
import { initCommunity, showCommunity, setZoneOptionsCommunity } from './community.js';
import { initReports, initReview, renderReview, loadBadges } from './certs.js';
import { initMessages, showMessages, unreadCount } from './messages.js';
import { initFriends, showFriends, requestCount } from './friends.js';
import { initPlan, showPlan, setPlanDay } from './plan.js';
import { rose, scale, sceneArt } from './draw.js';
import { showWeather, setDiscussion } from './weather.js';
import { initLearn } from './learn.js';

let zones = [], zone = null, day = 'current';
const LIK = ['Unlikely', 'Possible', 'Likely', 'Very likely', 'Almost certain'];
const SIZE = ['Small', 'Large', 'Very large', 'Historic'];
const sizeIdx = (d) => Math.max(0, Math.min(3, Math.floor(d) - 1));
const cur = () => zones.find((z) => z.id === zone);

// ---------- Forecast page ----------
function drawChips() {
  const centers = [...new Set(zones.map((z) => z.centerName))];
  $('chips').innerHTML = centers.map((c) => `<div class="zgroup"><div class="zgh">${esc(c)}</div>${zones.filter((z) => z.centerName === c).map((z) => { const w = Math.max(...ratingsFor(z, day)); return `<button data-z="${esc(z.id)}" aria-pressed="${z.id === zone}"><span class="dot" style="background:${lvl(w).c}"></span><span>${esc(z.name)}</span><span class="zr">${lvl(w).name}</span></button>`; }).join('')}</div>`).join('');
}
function drawBar(w) {
  $('dbar').innerHTML = L.slice(1).map((l) => `<div class="${l.n === w ? 'on' : ''}" style="background:${l.c};color:${l.t}" title="${l.n} ${l.name}"><span>${l.n}</span><span class="nm">${l.name}</span></div>`).join('');
  $('dbar').setAttribute('aria-label', `Danger scale; selected zone is ${w} ${lvl(w).name}`);
}
function drawSummary() {
  const z = cur(); if (!z) return;
  const f = z.forecast, r = ratingsFor(z, day), w = Math.max(...r);
  $('title').textContent = 'Avalanche forecast · ' + z.name;
  $('issued').textContent = f && f.published ? `Issued ${fmtTime(f.published)}${f.expires ? ' · expires ' + fmtTime(f.expires) : ''}${f.author ? ' · ' + f.author : ''}` : (z.offSeason ? 'Off season: no regular forecasts right now.' : 'Loading the latest forecast…');
  $('zname').textContent = z.name + (day === 'current' ? ' · today' : ' · tomorrow');
  $('zcenter').textContent = z.centerName;
  const b = $('biglvl'); b.textContent = w + ' · ' + lvl(w).name; b.style.background = lvl(w).c; b.style.color = lvl(w).t;
  $('bigtxt').textContent = ADV[w];
  const band = (pts, l, ty) => `<polygon points="${pts}" fill="${lvl(l).c}" stroke="var(--card)" stroke-width="2"/><text x="100" y="${ty}" text-anchor="middle" font-family="Barlow Condensed" font-weight="700" font-size="18" fill="${lvl(l).t}">${l || '–'}</text>`;
  $('mtn').innerHTML = band('100,8 131,55 69,55', r[0], 47) + band('69,55 131,55 161,100 39,100', r[1], 84) + band('39,100 161,100 192,146 8,146', r[2], 129);
  $('erows').innerHTML = r.map((l, i) => `<div class="erow"><div class="sw" style="background:${lvl(l).c};color:${lvl(l).t}">${l || '–'}</div><div><b>${lvl(l).name}</b><br><span>${ELEV[i]}</span></div></div>`).join('');
  $('offlink').href = z.link || z.centerLink || OFFICIAL_URL;
  const noRating = w === 0;
  $('bline').innerHTML = (noRating ? `<p style="margin:0 0 8px"><b>${esc(z.centerName)} isn't issuing danger ratings for ${esc(z.name)} right now.</b> ${f && f.type === 'summary' ? 'They published a summary instead:' : 'Check their site for the latest information.'}</p>` : '') + (f && f.bottomLine ? cleanHtml(f.bottomLine) : esc(z.travelAdvice || (noRating ? '' : 'Bottom line not available.')));
  $('disc').innerHTML = f ? (f.discussion ? cleanHtml(f.discussion) : '<p class="mute">No discussion in this forecast.</p>') : '<p class="mute">Loading…</p>';
  const probs = (f && f.problems) || [];
  $('plist').innerHTML = probs.length ? probs.map((p, i) => `<article class="card prob"><div class="ptag"><i class="dot" style="display:inline-block;background:${problemColor(p.name, i)};vertical-align:-1px"></i> Problem ${i + 1}</div><h3 style="margin:0">${esc(p.name)}</h3>
    <div class="ptop">${rose(p)}<div><div class="ptag">Likelihood: <b style="color:var(--ink)">${esc(p.likelihoodText || LIK[p.likelihood])}</b></div>${scale(LIK, (j) => j === p.likelihood)}
    ${p.size ? `<div class="ptag" style="margin-top:12px">Size: <b style="color:var(--ink)">D${p.size[0]}${p.size[1] !== p.size[0] ? '–D' + p.size[1] : ''} (${SIZE[sizeIdx(p.size[0])].toLowerCase()}${p.size[1] !== p.size[0] ? ' to ' + SIZE[sizeIdx(p.size[1])].toLowerCase() : ''})</b></div>${scale(SIZE, (j) => j >= sizeIdx(p.size[0]) && j <= sizeIdx(p.size[1]))}` : ''}</div></div>
    ${p.discussion ? `<div class="prose small">${cleanHtml(p.discussion)}</div>` : ''}</article>`).join('') : `<p class="mute">${f ? 'No avalanche problems listed in this forecast.' : 'Loading…'}</p>`;
  drawBar(w); drawChips(); refreshLegend();
  setDiscussion(f && f.weather);
}
function pick(id, fly = true) { zone = id; try { localStorage.setItem('avy-zone', id); } catch (e) {} setSelected(id, fly); drawSummary(); }

async function start() {
  document.querySelectorAll('.dscale').forEach((d) => { d.innerHTML = L.slice(1).map((l) => `<div style="background:${l.c};color:${l.t}"><b>${l.n} · ${l.name}</b>${ADV[l.n]}</div>`).join(''); });
  try { initMap($('map'), { onZone: (id) => pick(id, false) }); } catch (e) { console.error('Map failed to start', e); $('mread').textContent = 'The 3D map could not start on this device.'; }
  $('chips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pick(b.dataset.z); });
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => { day = b.dataset.day; document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-pressed', x === b)); setDay(day); setPlanDay(day); drawSummary(); }));
  $('showprob').addEventListener('click', () => { document.querySelector('[data-l=problems]').click(); $('mapbox').scrollIntoView({ block: 'center' }); });
  drawBar(0);
  try {
    zones = await loadZones();
    if (!zones.length) throw new Error('no zones');
    let saved = null; try { saved = localStorage.getItem('avy-zone'); } catch (e) {}
    zone = zones.some((z) => z.id === saved) ? saved : zones[0].id;
    setZones(zones); setSelected(zone, false); goHome(); drawSummary(); setZoneOptions(zones); setZoneOptionsCommunity(zones);
    await Promise.all(zones.map((z) => loadForecast(z).catch(() => null)));
    setZones(zones); drawSummary();
  } catch (e) {
    $('issued').textContent = '';
    $('disc').innerHTML = $('plist').innerHTML = '';
    $('bline').innerHTML = `<span class="err" style="display:block">Couldn't load the forecast from avalanche.org right now. Read it directly at <a href="${OFFICIAL_URL}">avalanche.org</a>.</span>`;
  }
}

// ---------- Pages ----------
const VIEWS = { f: 'vF', n: 'vN', w: 'vW', o: 'vO', l: 'vL', c: 'vC', a: 'vA', p: 'vP', r: 'vR' };
let view = null;
function route() {
  const h = location.hash.slice(1);
  const v = h.startsWith('learn') ? 'l' : h.startsWith('about') ? 'a' : h === 'weather' ? 'w' : h === 'plan' ? 'n' : h.startsWith('obs') ? 'o' : (h === 'community' || h.startsWith('g-') || h === 'messages' || h.startsWith('m-') || h === 'friends') ? 'c' : (h === 'profile' || h.startsWith('p-')) ? 'p' : h === 'review' ? 'r' : 'f';
  const prev = view; view = v;
  for (const k in VIEWS) $(VIEWS[k]).hidden = k !== v;
  const key = { f: 'forecast', n: 'plan', w: 'weather', o: 'obs', l: 'learn', c: 'community', a: 'about', p: 'profile', r: 'review' }[v];
  $('mainnav').classList.remove('open'); $('menubtn').setAttribute('aria-expanded', 'false');
  document.querySelectorAll('nav[aria-label=Main] a').forEach((a) => a.toggleAttribute('aria-current', false));
  const cur = document.querySelector(`nav[aria-label=Main] a[href="#${key}"]`); if (cur && (v !== 'p' || h === 'profile')) cur.setAttribute('aria-current', 'page');
  if (v === 'o' || v === 'f' || v === 'n') moveMap($(v === 'o' ? 'slotO' : v === 'n' ? 'slotP' : 'slotF'));
  if (prev === 'n' && v !== 'n') showPlan(false);
  if (v === 'n') showPlan(true);
  const cp = v !== 'c' ? '' : (h === 'messages' || h.startsWith('m-')) ? 'msgs' : h === 'friends' ? 'friends' : 'groups';
  $('cpGroups').hidden = cp !== 'groups'; $('cpMsgs').hidden = cp !== 'msgs'; $('cpFriends').hidden = cp !== 'friends';
  document.querySelectorAll('.ctabs a').forEach((a) => (a.dataset.cp === cp ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  showCommunity(cp === 'groups', h);
  showFriends(cp === 'friends');
  if (prev === 'o' && v !== 'o') setObsActive(false);
  if (v === 'o' && prev !== 'o') setObsActive(true);
  if (v === 'w') showWeather();
  if (v === 'p') renderProfile();
  if (v === 'r') renderReview();
  showMessages(cp === 'msgs', h);
  const el = h && h !== key && !h.startsWith('p-') && !h.startsWith('g-') && !h.startsWith('m-') && document.getElementById(h);
  requestAnimationFrame(() => (el ? el.scrollIntoView() : window.scrollTo(0, 0)));
}
document.addEventListener('click', (e) => { const b = e.target.closest('.ph'); if (b && b.dataset.src) { $('lbimg').src = b.dataset.src; $('lbox').hidden = false; } });
$('lbox').addEventListener('click', () => { $('lbox').hidden = true; });

sceneArt();
initLearn();
initObservations(() => zones);
initAccount(() => zones);
initCommunity(() => zones);
initPlan((d) => { day = d; document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.day === d)); setDay(d); drawSummary(); });
$('menubtn').addEventListener('click', () => { const o = !$('mainnav').classList.contains('open'); $('mainnav').classList.toggle('open', o); $('menubtn').setAttribute('aria-expanded', String(o)); });
initReports();
initMessages();
initFriends();
document.addEventListener('avy-badges', () => { const n = unreadCount() + requestCount(); $('comN').textContent = n || ''; $('comN').hidden = !n; });
initReview();
initAuth();
loadBadges();
addEventListener('hashchange', route);
route();
start();

// Plan a trip: draw a route, check it against today's forecast, save a private trip plan with check-in.
import { $, esc, L, lvl, ELEV, ASPECTS } from './util.js';
import { supa, A, onAuth } from './supa.js';
import { setClickHandler, setRoute, zoneAt } from './map.js';
import { sampleAt, bandOf } from './tiles.js';
import { ratingsFor } from './avy.js';

let ROUTE = [], LAST = null, TRIPS = [], CONTACTS = [], active = false, drawing = true, day = 'current', seq = 0, onDay = () => {};
const R = 6371;
const hav = (a, b) => { const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lng - a.lng) * r, x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };

async function analyze() {
  if (ROUTE.length < 2) return null;
  const my = ++seq, S = []; let dist = 0;
  for (let k = 1; k < ROUTE.length; k++) {
    const a = ROUTE[k - 1], b = ROUTE[k], seg = hav(a, b), n = Math.max(1, Math.ceil(seg / 0.03)); // a sample about every 30 m
    for (let t = k === 1 ? 0 : 1; t <= n; t++) {
      const f = t / n, lng = a.lng + (b.lng - a.lng) * f, lat = a.lat + (b.lat - a.lat) * f;
      let q; try { q = await sampleAt(lng, lat); } catch (e) { continue; }
      if (my !== seq) return null;
      const band = bandOf(q.ft), zone = zoneAt(lng, lat), rating = zone ? ratingsFor(zone, day)[band] : 0;
      const probs = zone && q.slope >= 30 ? ((zone.forecast && zone.forecast.problems) || []).filter((p) => p.cells.has(`${q.asp}|${band}`)).map((p) => p.name) : [];
      S.push({ d: dist + seg * f, ft: q.ft, slope: q.slope, asp: q.asp, band, zone: zone ? zone.name : null, rating, probs });
    }
    dist += seg;
  }
  if (!S.length) return null;
  const sm = S.map((s, i) => { let a = 0, c = 0; for (let j = Math.max(0, i - 3); j <= Math.min(S.length - 1, i + 3); j++) { a += S[j].ft; c++; } return a / c; });
  let gain = 0; for (let i = 1; i < sm.length; i++) if (sm[i] > sm[i - 1]) gain += sm[i] - sm[i - 1];
  let stretches = 0, probLen = 0, inP = false; const byP = {};
  for (let i = 0; i < S.length; i++) {
    const on = S[i].probs.length > 0; if (on && !inP) stretches++; inP = on; if (on && i) probLen += S[i].d - S[i - 1].d;
    S[i].probs.forEach((n) => { byP[n] = byP[n] || { n, max: 0 }; byP[n].max = Math.max(byP[n].max, S[i].rating); });
  }
  const steep = S.filter((s) => s.slope >= 30), steepHigh = steep.filter((s) => s.rating >= 3);
  return { S, dist, gain, hi: Math.max(...S.map((s) => s.ft)), lo: Math.min(...S.map((s) => s.ft)), maxR: Math.max(...S.map((s) => s.rating)), steepPct: (steep.length / S.length) * 100, steepHighPct: (steepHigh.length / S.length) * 100,
    stretches, probLen, byP: Object.values(byP), zones: [...new Set(S.map((s) => s.zone).filter(Boolean))], maxSlope: Math.max(...S.map((s) => s.slope)), above: S.some((s) => s.band === 0) };
}

async function renderRoute() {
  const el = $('rout');
  $('troute').textContent = ROUTE.length >= 2 ? `Route attached: ${ROUTE.length} points.` : 'No route attached. Draw one on the map above to include it.';
  if (ROUTE.length < 2) { LAST = null; el.innerHTML = '<div class="card"><h2 style="margin:0">Route check</h2><p class="mute" style="margin:6px 0 0">Click the map to add at least two points along your route.</p></div>'; return; }
  el.innerHTML = '<div class="card"><h2 style="margin:0">Route check</h2><p class="mute" style="margin:6px 0 0">Checking your route against the terrain and forecast…</p></div>';
  const r = await analyze(); if (!r) return; LAST = r;
  const mi = r.dist * 0.621371, fl = [], dn = day === 'current' ? 'today' : 'tomorrow';
  if (r.stretches) fl.push(['#a3261e', `<b>Crosses ${dn}'s problem terrain in ${r.stretches} place${r.stretches > 1 ? 's' : ''}</b> (about ${(r.probLen * 0.621371).toFixed(1)} mi). ${r.byP.map((b) => `${esc(b.n)}: up to ${b.max} ${lvl(b.max).name} danger`).join('; ')}. Look for a route that avoids these slopes.`]);
  if (r.maxR >= 4 && r.above) fl.push(['#ED1C24', `<b>High danger above treeline ${dn}.</b> Travel in avalanche terrain is not recommended.`]);
  if (r.steepHighPct > 0) fl.push(['#F7941E', `<b>${r.steepHighPct.toFixed(0)}% of the route is on slopes of 30° or steeper</b> where the danger is Considerable or higher. Steepest slope: ${r.maxSlope}°.`]);
  else if (r.steepPct > 0) fl.push(['#c9a400', `<b>${r.steepPct.toFixed(0)}% of the route is on slopes of 30° or steeper.</b> Steepest slope: ${r.maxSlope}°.`]);
  if (!r.zones.length) fl.push(['#8a96a3', 'This route is outside the forecast zones, so no danger rating applies to it.']);
  if (!fl.length) fl.push(['#3a8f7b', '<b>No steep problem terrain directly on this route.</b> Stay alert for steep slopes above you and re-check if conditions change.']);
  fl.push(['#8a96a3', "This check only looks at the slope under your route. It can't see steep slopes above you or runouts you pass through, so look at the terrain around your route too."]);
  el.innerHTML = `<div class="rgrid"><div><h2>Route check · ${esc(dn)}</h2>
    <div class="rstats"><div><b>${mi.toFixed(1)} mi</b><span>Distance</span></div><div><b>${Math.round(r.gain).toLocaleString()} ft</b><span>Total climbing</span></div><div><b>${Math.round(r.hi).toLocaleString()} ft</b><span>High point</span></div>
      <div style="border-color:${lvl(r.maxR).c}"><b><span class="dot" style="display:inline-block;width:14px;height:14px;background:${lvl(r.maxR).c};vertical-align:1px"></span> ${r.maxR || '–'} ${lvl(r.maxR).name}</b><span>Highest danger on route</span></div><div><b>${r.steepPct.toFixed(0)}%</b><span>On slopes 30°+</span></div><div><b>${r.stretches}</b><span>Problem-terrain crossings</span></div></div>
    <div class="card" style="padding:14px"><div class="small mute" style="display:flex;flex-wrap:wrap;gap:12px;margin-bottom:4px"><span>Elevation profile</span><span><i class="dot" style="display:inline-block;background:#8a2be2;vertical-align:-1px"></i> problem terrain</span><span>Bottom strip: danger along the route</span></div><div class="fig" style="min-height:200px"><svg id="rprof" role="img" aria-label="Elevation profile of the route with danger along the way"></svg></div></div>
    ${r.zones.length ? `<p class="small mute">Zones: ${r.zones.map(esc).join(', ')}</p>` : ''}</div>
    <div><h3>Things to consider</h3>${fl.map((f) => `<div class="flag" style="--c:${f[0]}">${f[1]}</div>`).join('')}
    <h3 style="margin-top:18px">Before you go</h3><div class="check">${['Read the full official forecast', 'Everyone has a beacon, shovel and probe', 'Beacon check planned at the trailhead', 'Partners agree on the plan, terrain limits and turnaround time', 'Someone at home has your trip plan'].map((c, i) => `<label><input type="checkbox" id="ck${i}">${c}</label>`).join('')}</div></div></div>`;
  drawProf(); profRO.observe($('rprof'));
}
const drawProf = () => {
  const sv = $('rprof'); if (!sv || !LAST) return; const W = sv.clientWidth, H = sv.clientHeight; if (!W) return;
  const r = LAST, pl = 46, pr = 10, pt = 10, strip = 12, pb = 34, ch = H - pt - pb - strip - 6, cw = W - pl - pr;
  const lo = Math.floor(r.lo / 500) * 500, hi = Math.ceil((r.hi + 1) / 500) * 500, X = (d) => pl + (d / r.dist) * cw, Y = (f) => pt + ch - ((f - lo) / (hi - lo)) * ch; let o = '';
  const step = hi - lo > 3000 ? 1000 : 500; for (let f = lo; f <= hi; f += step) o += `<line x1="${pl}" x2="${W - pr}" y1="${Y(f)}" y2="${Y(f)}" stroke="var(--line)"/><text x="${pl - 6}" y="${Y(f) + 4}" text-anchor="end" font-size="12" fill="var(--mute)">${(f / 1000).toFixed(f % 1000 ? 1 : 0)}k ft</text>`;
  const pts = r.S.map((s) => `${X(s.d).toFixed(1)},${Y(s.ft).toFixed(1)}`).join(' ');
  o += `<polygon points="${pl},${pt + ch} ${pts} ${X(r.dist)},${pt + ch}" fill="var(--accs)"/><polyline points="${pts}" fill="none" stroke="var(--acc)" stroke-width="2"/>`;
  for (let i = 1; i < r.S.length; i++) { const a = r.S[i - 1], b = r.S[i], x0 = X(a.d), w = Math.max(0.6, X(b.d) - x0); o += `<rect x="${x0}" y="${pt + ch + 6}" width="${w + 0.4}" height="${strip}" fill="${lvl(b.rating).c}"/>`; if (b.probs.length) o += `<line x1="${x0}" x2="${x0 + w}" y1="${Y(b.ft)}" y2="${Y(b.ft)}" stroke="#8a2be2" stroke-width="5" stroke-linecap="round"/>`; }
  const mi = r.dist * 0.621371, tk = [0.5, 1, 2, 5, 10, 20, 50].find((x) => x >= mi / 6) || 100; for (let m = 0; m <= mi + 1e-6; m += tk) o += `<text x="${X(m / 0.621371)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--mute)">${m % 1 ? m.toFixed(1) : m} mi</text>`;
  sv.innerHTML = o;
};
const profRO = new ResizeObserver(drawProf);

function redrawRoute() { setRoute(ROUTE); renderRoute(); }

// ---------- Trips and emergency contacts (private to each person) ----------
export async function loadPrivate() {
  if (!supa || !A.session) { TRIPS = []; CONTACTS = []; renderTrips(); return; }
  const [t, c] = await Promise.all([supa.from('trips').select('*').order('created_at', { ascending: false }).limit(50), supa.from('emergency_contacts').select('*').order('created_at')]);
  TRIPS = t.data || []; CONTACTS = c.data || []; renderTrips();
}
export const getContacts = () => CONTACTS;

function renderTrips() {
  const signed = !!A.session;
  $('tcon').innerHTML = CONTACTS.length ? CONTACTS.map((c) => `<label><input type="checkbox" value="${esc(c.id)}" checked>${esc(c.name)}</label>`).join('')
    : `<span class="small mute">${signed ? 'No emergency contacts yet. <a href="#profile">Add them on your profile.</a>' : 'Sign in to add emergency contacts.'}</span>`;
  const now = Date.now();
  $('tlist').innerHTML = TRIPS.length ? TRIPS.map((t) => {
    const due = new Date(t.due_at).getTime(), over = t.status === 'out' && now > due;
    const st = t.status === 'back' ? ['Back safe', '#1f7a4d', 'light-dark(#e3f5ea,#17301f)'] : over ? ['Overdue: check in now', '#fff', '#d7261e'] : t.status === 'out' ? ['On the trip', '#2f6fb0', 'var(--accs)'] : ['Planned', '#55626e', 'var(--off)'];
    const cs = CONTACTS.filter((c) => (t.contact_ids || []).includes(c.id));
    return `<div class="card trip-card"><div class="row"><h3 style="margin:0">${esc(t.name)}</h3><span style="font-size:12px;font-weight:600;border-radius:999px;padding:3px 10px;color:${st[1]};background:${st[2]}">${st[0]}</span></div>
      <div class="small mute">${esc(new Date(t.start_at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))} → back by ${esc(new Date(due).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }))}${t.summary ? ' · ' + esc(t.summary) : ''}</div>
      ${t.party ? `<div class="small">Party: ${esc(t.party)}</div>` : ''}${cs.length ? `<div class="small">Contacts: ${cs.map((c) => esc(c.name)).join(', ')}</div>` : ''}
      <div class="row">${t.status === 'planned' ? `<button class="go" type="button" data-tgo="${esc(t.id)}" style="min-height:40px;padding:6px 14px">Start trip</button>` : ''}${t.status === 'out' ? `<button class="go" type="button" data-tback="${esc(t.id)}" style="min-height:40px;padding:6px 14px">I'm back safe</button>` : ''}
      <button class="ghost" type="button" data-tcopy="${esc(t.id)}">Copy trip plan</button><button class="ghost" type="button" data-tdel="${esc(t.id)}">Delete</button><span class="small mute" data-tmsg="${esc(t.id)}"></span></div></div>`;
  }).join('') : `<p class="mute">${signed ? 'No trips yet.' : 'Sign in to save trip plans.'}</p>`;
  document.querySelectorAll('[data-tgo]').forEach((b) => b.addEventListener('click', async () => { await supa.from('trips').update({ status: 'out', left_at: new Date().toISOString() }).eq('id', b.dataset.tgo); loadPrivate(); }));
  document.querySelectorAll('[data-tback]').forEach((b) => b.addEventListener('click', async () => { await supa.from('trips').update({ status: 'back', back_at: new Date().toISOString() }).eq('id', b.dataset.tback); loadPrivate(); }));
  document.querySelectorAll('[data-tdel]').forEach((b) => b.addEventListener('click', async () => { await supa.from('trips').delete().eq('id', b.dataset.tdel); loadPrivate(); }));
  document.querySelectorAll('[data-tcopy]').forEach((b) => b.addEventListener('click', async () => {
    const t = TRIPS.find((x) => x.id === b.dataset.tcopy); if (!t) return;
    const route = Array.isArray(t.route) ? t.route : [];
    const txt = [`AVYWATCH trip plan: ${t.name}`, `Leaving: ${new Date(t.start_at).toLocaleString()}`, `Back by: ${new Date(t.due_at).toLocaleString()}`, t.party ? `Party: ${t.party}` : '', t.summary ? `Route: ${t.summary}` : '',
      route.length ? `Route points (lat, lon): ${route.map((q) => `${(+q.lat).toFixed(4)}, ${(+q.lng).toFixed(4)}`).join(' → ')}` : '', t.notes ? `Notes: ${t.notes}` : '',
      "If we are not back by the time above and you can't reach us, call 911 and give them this plan."].filter(Boolean).join('\n');
    const msg = document.querySelector(`[data-tmsg="${CSS.escape(t.id)}"]`);
    try { await navigator.clipboard.writeText(txt); msg.textContent = 'Copied. Send it to your contact.'; } catch (e) { msg.textContent = 'Could not copy here.'; }
  }));
}

export function initPlan(dayChanged) {
  onDay = dayChanged;
  const today = new Date(), pad = (n) => String(n).padStart(2, '0'), ds = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  $('tdate').value = ds; $('tdate').min = ds; $('tstart').value = '07:00'; $('tdue').value = '16:00';
  $('rdraw').addEventListener('click', () => {
    drawing = !drawing; $('rdraw').setAttribute('aria-pressed', drawing); $('rdraw').classList.toggle('on', drawing);
    $('rdraw').textContent = drawing ? 'Drawing route: click the map' : 'Draw route'; setClickHandler(drawing && active ? addPoint : null);
  });
  $('rundo').addEventListener('click', () => { ROUTE.pop(); redrawRoute(); });
  $('rclear').addEventListener('click', () => { ROUTE = []; redrawRoute(); });
  $('rday').addEventListener('change', (e) => { day = e.target.value; onDay(day); renderRoute(); });
  $('tform').addEventListener('submit', async (e) => {
    e.preventDefault(); if (!supa || !A.session) { $('tstat').textContent = 'Sign in to save trip plans.'; return; }
    const name = $('tname').value.trim(); if (!name) { $('tstat').textContent = 'Give your trip a name.'; return; }
    const [y, m, d] = $('tdate').value.split('-').map(Number), [sh, sm] = $('tstart').value.split(':').map(Number), [dh, dm] = $('tdue').value.split(':').map(Number);
    const start = new Date(y, m - 1, d, sh, sm); let due = new Date(y, m - 1, d, dh, dm); if (due <= start) due = new Date(due.getTime() + 864e5);
    const r = LAST && ROUTE.length >= 2 ? LAST : null;
    const row = { name, start_at: start.toISOString(), due_at: due.toISOString(), party: $('tparty').value.trim(), notes: $('tnotes').value.trim(),
      contact_ids: [...document.querySelectorAll('#tcon input:checked')].map((i) => i.value), route: r ? ROUTE.map((q) => ({ lat: q.lat, lng: q.lng })) : [],
      summary: r ? `${(r.dist * 0.621371).toFixed(1)} mi, ${Math.round(r.gain).toLocaleString()} ft climbing, high point ${Math.round(r.hi).toLocaleString()} ft` : '' };
    const { error } = await supa.from('trips').insert(row);
    $('tstat').textContent = error ? 'Could not save the trip. Please try again.' : 'Trip saved. Press Start trip when you leave.';
    if (!error) { $('tname').value = ''; $('tparty').value = ''; $('tnotes').value = ''; loadPrivate(); }
  });
  onAuth(() => loadPrivate());
  setInterval(() => { if (active && TRIPS.some((t) => t.status === 'out')) renderTrips(); }, 60e3);
}
function addPoint(ll) { ROUTE.push({ lat: ll.lat, lng: ll.lng }); redrawRoute(); }
export function setPlanDay(d) { day = d; $('rday').value = d; if (active) renderRoute(); }
export function showPlan(on) {
  active = on;
  setClickHandler(on && drawing ? addPoint : null);
  setRoute(on ? ROUTE : []);
  if (on) { renderRoute(); loadPrivate(); }
}

// ---------- Emergency contacts card on your own profile ----------
export function contactCard() {
  return `<div class="card"><h3>Emergency contacts</h3><p class="small mute" style="margin:0 0 10px">Private: only you can see these. Attach them to trip plans.</p>
  ${CONTACTS.length ? `<div style="display:grid;gap:8px;margin-bottom:12px">${CONTACTS.map((c) => `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:8px"><div style="flex:1;min-width:160px"><b>${esc(c.name)}</b>${c.relationship ? ` <span class="small mute">· ${esc(c.relationship)}</span>` : ''}<br><span class="small">${esc(c.phone)}${c.email ? ' · ' + esc(c.email) : ''}</span></div><button class="ghost" type="button" data-crm="${esc(c.id)}" style="min-height:36px;padding:4px 10px">Remove</button></div>`).join('')}</div>` : ''}
  <form id="ecform" style="gap:10px"><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px"><label>Name<input id="ecname" maxlength="60" required></label><label>Relationship<input id="ecrel" maxlength="40" placeholder="e.g. Partner"></label><label>Phone<input id="ecphone" type="tel" maxlength="30" required></label><label>Email<input id="ecmail" type="email" maxlength="80"></label></div>
  <button class="ghost">Add contact</button><div class="small mute" id="ecstat" role="status"></div></form></div>`;
}
export function wireContacts(rerender) {
  const f = $('ecform'); if (!f) return;
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const row = { name: $('ecname').value.trim(), relationship: $('ecrel').value.trim(), phone: $('ecphone').value.trim(), email: $('ecmail').value.trim() };
    if (!row.name || !row.phone) return;
    const { error } = await supa.from('emergency_contacts').insert(row);
    if (error) { $('ecstat').textContent = 'Could not save the contact.'; return; }
    await loadPrivate(); rerender();
  });
  document.querySelectorAll('[data-crm]').forEach((b) => b.addEventListener('click', async () => { await supa.from('emergency_contacts').delete().eq('id', b.dataset.crm); await loadPrivate(); rerender(); }));
}

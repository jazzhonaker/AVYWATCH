// Field observations: map pins, time filter, report list, weak layer timelines and the submit form.
import { $, esc } from './util.js';
import { supa, A, onAuth, photoUrl, uploadPhoto } from './supa.js';
import { setPins, setTempPin, setPickHandler } from './map.js';
import { badges, reportBtn, onBadges } from './certs.js';

export const TAGS = ['Recent avalanche', 'Shooting cracks', 'Collapsing (whumpf)', 'Wind loading', 'Snowpack test', 'Weather'];
export const LRES = [['Avalanche on this layer', '#d7261e'], ['Collapsing or cracking', '#f5a623'], ['Propagating test result', '#e86a1f'], ['Non-propagating test result', '#2f6fb0'], ['Layer seen, no test', '#8a96a3']];
const LST = { active: ['Active', '#a3261e', 'light-dark(#fde6e4,#371816)'], dormant: ['Dormant', '#8a5a00', 'light-dark(#fff3d6,#33280f)'], inactive: ['Inactive', '#55626e', 'var(--off)'] };

let OBS = [], LAYERS = [], days = 7, zoneFilt = '', shown = [], PICS = [], pick = null, active = false;
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const tOf = (o) => new Date(o.observed_at).getTime();
const fmtT = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const ago = (t) => { const h = (Date.now() - t) / 36e5; return h < 1 ? 'just now' : h < 24 ? Math.round(h) + ' hr ago' : Math.round(h / 24) + ' days ago'; };
export const obsColor = (o) => { const t = o.tags || []; return t.includes('Recent avalanche') ? '#d7261e' : t.includes('Shooting cracks') || t.includes('Collapsing (whumpf)') ? '#f5a623' : '#2f6fb0'; };
export const nameOf = (p) => (p && p.name) || 'Anonymous';
const AVC = ['#2f6fb0', '#3a8f7b', '#b0603a', '#7a5bb0', '#b0476b', '#4b7f2f'];
export function avatar(p, size, id = '') {
  if (p && p.photo_path) return `<img class="av" src="${esc(photoUrl(p.photo_path))}" alt="" style="width:${size}px;height:${size}px">`;
  const n = nameOf(p), ini = n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  let h = 0; for (const c of String(id || n)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return `<span class="av" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px;background:${AVC[Math.abs(h) % AVC.length]}">${esc(ini)}</span>`;
}
const seasonStart = () => { const d = new Date(), y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; return new Date(y, 9, 1).toISOString(); };

export function obsItem(o, i, pre) {
  const t = tOf(o), tags = o.tags || [], photos = o.photos || [], prof = o.profiles;
  const lay = LAYERS.find((l) => l.id === o.layer_id), lr = LRES.find((r) => r[0] === o.layer_result) || LRES[4];
  return `<details id="${pre}${i}"><summary><span class="pd" style="background:${obsColor(o)}"></span><div><b>${esc(o.location_name)}</b><span class="meta">${esc(fmtT(t))} · ${esc(ago(t))}${o.zone_name ? ' · ' + esc(o.zone_name) : ''}</span></div>${photos.length ? `<span class="pc">${photos.length} photo${photos.length > 1 ? 's' : ''}</span>` : '<span></span>'}</summary>
  <div class="body"><div><a class="who" href="#p-${esc(o.user_id)}">${avatar(prof, 30, o.user_id)}<span>${esc(nameOf(prof))}</span></a> ${badges(o.user_id)}</div>
  ${tags.length ? `<div>${tags.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div>` : ''}
  ${lay ? `<p class="small" style="margin:0"><span class="pd" style="display:inline-block;vertical-align:-2px;background:${lr[1]}"></span> <b>${esc(lay.name)}</b> · ${esc(lr[0])}</p>` : ''}
  ${o.notes ? `<p>${esc(o.notes)}</p>` : ''}
  ${photos.length ? `<div class="phs">${photos.map((p) => `<button type="button" class="ph" data-src="${esc(photoUrl(p))}" aria-label="Open photo"><img src="${esc(photoUrl(p))}" alt="Observation photo" loading="lazy"></button>`).join('')}</div>` : ''}
  <p class="small mute">${Number.isFinite(o.elev_ft) ? esc(o.elev_ft.toLocaleString()) + ' ft · ' : ''}${o.aspect ? esc(o.aspect) + '-facing · ' : ''}${esc(o.lat.toFixed(3))}, ${esc(o.lon.toFixed(3))}${A.session && (A.session.user.id === o.user_id || A.admin) ? ` · <button type="button" class="linkbtn" data-odel="${esc(o.id)}">Delete</button>` : ''}${reportBtn('observation', o.id, `${o.location_name}: ${o.notes || ''}`, o.user_id)}</p></div></details>`;
}

function draw() {
  const cut = days ? Date.now() - days * 864e5 : -Infinity;
  shown = OBS.filter((o) => (!zoneFilt || o.zone_id === zoneFilt) && tOf(o) >= cut);
  const lbl = days === 0 ? 'this season' : days === 1 ? 'in the past 24 hours' : 'in the past ' + { 3: '3 days', 7: 'week', 30: 'month' }[days];
  $('ocount').textContent = `${shown.length} report${shown.length === 1 ? '' : 's'} ${lbl}`;
  $('olist').innerHTML = shown.length ? shown.map((o, i) => obsItem(o, i, 'ob-')).join('') : `<p class="mute">No reports ${lbl}${zoneFilt ? ' in this zone' : ''}. Try a longer time range.</p>`;
  if (active) setPins(shown.map((o, i) => ({ lat: o.lat, lon: o.lon, color: obsColor(o), label: o.location_name, onClick: () => openObs(i) })));
  drawLayers();
}
function openObs(i) {
  const d = $('ob-' + i); if (!d) return;
  document.querySelectorAll('.olist details.hl').forEach((x) => x.classList.remove('hl'));
  d.open = true; d.classList.add('hl'); d.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

// Photos of a layer over time: the photo it was proposed with, then photos from every report about it.
function photoStrip(l, its) {
  const pics = [];
  if (l.photo_path) pics.push({ t: new Date(l.created_at).getTime(), src: photoUrl(l.photo_path), cap: 'First reported' });
  its.forEach((o) => (o.photos || []).slice(0, 2).forEach((p) => pics.push({ t: tOf(o), src: photoUrl(p), cap: o.location_name })));
  if (!pics.length) return '';
  pics.sort((a, b) => a.t - b.t);
  return `<div class="wpics" aria-label="Photos of this layer over time">${pics.map((p) => `<figure><button type="button" class="ph" data-src="${esc(p.src)}" aria-label="Open photo"><img src="${esc(p.src)}" alt="" loading="lazy"></button><figcaption>${esc(new Date(p.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}<br><span>${esc(p.cap)}</span></figcaption></figure>`).join('')}</div>`;
}

function drawLayers() {
  const sel = $('olayer'), keep = sel.value;
  const APPROVED = LAYERS.filter((l) => (l.approval || 'approved') === 'approved'), uid = A.session && A.session.user.id;
  sel.innerHTML = '<option value="">None</option>' + APPROVED.filter((l) => l.status !== 'inactive').map((l) => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('');
  sel.value = keep; $('wform').hidden = !uid; $('wsignin').hidden = !!uid;
  const mine = LAYERS.filter((l) => l.approval && l.approval !== 'approved' && uid && l.submitted_by === uid);
  $('wmine').innerHTML = mine.length ? `<div class="card" style="margin-bottom:14px"><h3 style="margin:0 0 6px">Your proposed layers</h3>${mine.map((l) => `<p style="margin:6px 0 0"><b>${esc(l.name)}</b> · ${l.approval === 'pending' ? '<span class="small" style="color:#8a5a00;font-weight:600">Waiting for a moderator</span>' : `<span class="small" style="color:#a3261e;font-weight:600">Not approved</span>${l.review_note ? ' <span class="small mute">' + esc(l.review_note) + '</span>' : ''}`} <button type="button" class="linkbtn" data-wdel="${esc(l.id)}">Remove</button></p>`).join('')}</div>` : '';
  const now = Date.now();
  $('wlist').innerHTML = APPROVED.length ? APPROVED.map((l) => {
    const t0 = new Date(l.buried_on + 'T12:00').getTime(), span = Math.max(864e5, now - t0), st = LST[l.status] || LST.active;
    const its = OBS.filter((o) => o.layer_id === l.id).sort((a, b) => tOf(a) - tOf(b)), last = its.length ? tOf(its[its.length - 1]) : 0;
    const weeks = []; for (let t = t0 + 7 * 864e5; t < now; t += 7 * 864e5) weeks.push(t);
    return `<div class="card"><div style="display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center"><h3 style="margin:0">${esc(l.name)}</h3><span style="font-size:12px;font-weight:600;border-radius:999px;padding:2px 10px;color:${st[1]};background:${st[2]}">${st[0]}</span>
      <span class="small mute">Buried ${esc(new Date(t0).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))} · ${Math.round((now - t0) / 864e5)} days ago · ${its.length} report${its.length === 1 ? '' : 's'}${last ? ' · latest ' + esc(ago(last)) : ''}</span>
      ${A.admin ? `<select data-lst="${esc(l.id)}" aria-label="Layer status" style="margin-left:auto;min-height:36px;padding:4px 8px">${Object.keys(LST).map((k) => `<option value="${k}"${k === l.status ? ' selected' : ''}>${LST[k][0]}</option>`).join('')}</select>` : ''}</div>
      ${l.description ? `<p style="margin:6px 0 0">${esc(l.description)}</p>` : ''}
      <div style="position:relative;height:54px;margin:14px 6px 0"><div style="position:absolute;left:0;right:0;top:20px;height:4px;border-radius:2px;background:var(--off)"></div>
        ${weeks.map((t) => `<div style="position:absolute;top:16px;height:12px;width:1px;background:var(--line);left:${(((t - t0) / span) * 100).toFixed(2)}%"></div>`).join('')}
        ${its.map((o) => { const r = LRES.find((x) => x[0] === o.layer_result) || LRES[4]; return `<button type="button" class="pd" data-lo="${esc(o.id)}" title="${esc(fmtT(tOf(o)) + ' · ' + o.location_name + ' · ' + r[0])}" aria-label="${esc(fmtT(tOf(o)) + ', ' + o.location_name + ', ' + r[0])}" style="position:absolute;top:13px;width:18px;height:18px;padding:0;cursor:pointer;background:${r[1]};left:calc(${((Math.max(0, tOf(o) - t0) / span) * 100).toFixed(2)}% - 9px)"></button>`; }).join('')}
        <span class="small mute" style="position:absolute;left:0;top:34px">Buried</span><span class="small mute" style="position:absolute;right:0;top:34px">Today</span></div>${photoStrip(l, its)}</div>`;
  }).join('') : '<p class="mute">No weak layers are being tracked right now.</p>';
  document.querySelectorAll('[data-wdel]').forEach((b) => b.addEventListener('click', async () => { await supa.from('weak_layers').delete().eq('id', b.dataset.wdel); load(); }));
  document.querySelectorAll('[data-lst]').forEach((x) => x.addEventListener('change', async () => { await supa.from('weak_layers').update({ status: x.value }).eq('id', x.dataset.lst); load(); }));
  document.querySelectorAll('[data-lo]').forEach((b) => b.addEventListener('click', () => {
    days = 0; zoneFilt = ''; $('ofilt').value = ''; $('rng').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.r === '0'));
    draw(); const i = shown.findIndex((o) => o.id === b.dataset.lo); if (i >= 0) openObs(i);
  }));
}

export async function load() {
  if (!supa) { $('olist').innerHTML = '<p class="mute">Observations are not set up yet.</p>'; $('wlist').innerHTML = ''; return; }
  const [o, l] = await Promise.all([
    supa.from('observations').select('*, profiles(name, photo_path)').gte('observed_at', seasonStart()).order('observed_at', { ascending: false }).limit(1000),
    supa.from('weak_layers').select('*').order('buried_on', { ascending: false }),
  ]);
  if (o.error) { $('olist').innerHTML = `<p class="err">Couldn't load observations right now.</p>`; return; }
  OBS = o.data || []; LAYERS = l.data || [];
  draw();
}
export const observationsBy = async (uid) => {
  const { data } = await supa.from('observations').select('*, profiles(name, photo_path)').eq('user_id', uid).order('observed_at', { ascending: false }).limit(500);
  return data || [];
};

const drawPics = () => { $('opics').innerHTML = PICS.map((p, i) => `<div class="thumb"><img src="${p.url}" alt=""><button type="button" data-i="${i}" aria-label="Remove photo">×</button></div>`).join(''); };
const addFiles = (fs) => { for (const f of fs) { if (PICS.length >= 4) break; if (f && f.type && f.type.startsWith('image/')) PICS.push({ f, url: URL.createObjectURL(f) }); } drawPics(); };
function resetForm() {
  $('odate').value = today(); $('odate').max = today(); $('otime').value = nowTime();
  pick = null; setTempPin(null); $('opinfo').textContent = 'No pin yet.'; $('opick').classList.remove('ok'); $('opick').textContent = 'Place pin on map';
  PICS.forEach((p) => URL.revokeObjectURL(p.url)); PICS = []; drawPics();
}
function drawForm() {
  const signed = !!A.session;
  $('osignin').hidden = signed || !supa; $('oform').hidden = !signed;
  if (signed) $('asme').innerHTML = `${avatar(A.me, 36, A.session.user.id)}<div>Posting as <b>${esc(nameOf(A.me))}</b><br><a href="#profile" class="small">${A.me && A.me.name ? 'View or edit your profile' : 'Add your name to your profile'}</a></div>`;
}

export function initObservations() {
  $('otags').innerHTML = TAGS.map((t, i) => `<label><input type="checkbox" value="${esc(t)}" id="tag${i}">${esc(t)}</label>`).join('');
  $('olres').innerHTML = LRES.map((r) => `<option>${esc(r[0])}</option>`).join('');
  $('wleg').innerHTML = LRES.map((r) => `<span><i style="background:${r[1]}"></i>${esc(r[0])}</span>`).join('');
  $('rng').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; days = +b.dataset.r; $('rng').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); draw(); });
  $('ofilt').addEventListener('change', (e) => { zoneFilt = e.target.value; draw(); });
  $('opick').addEventListener('click', () => {
    setPickHandler((q) => {
      setPickHandler(null); pick = q; setTempPin(q);
      $('opick').classList.add('ok'); $('opick').textContent = 'Move pin';
      $('opinfo').textContent = `${q.lat.toFixed(3)}, ${q.lng.toFixed(3)}${Number.isFinite(q.ft) ? ' · ' + Math.round(q.ft).toLocaleString() + ' ft' : ''}${q.asp ? ' · ' + q.asp + '-facing' : ''}${q.zone ? ' · ' + q.zone.name : ' · outside forecast zones'}`;
      setTimeout(() => $('osubmit').scrollIntoView({ block: 'start' }), 400);
    });
    $('slotO').scrollIntoView({ block: 'center' });
  });
  $('ophotos').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  $('opics').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { const i = +b.dataset.i; URL.revokeObjectURL(PICS[i].url); PICS.splice(i, 1); drawPics(); } });
  const dz = $('odrop');
  ['dragenter', 'dragover'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-odel]'); if (!b) return;
    b.disabled = true; const { error } = await supa.from('observations').delete().eq('id', b.dataset.odel);
    if (error) { b.disabled = false; b.textContent = 'Could not delete'; } else load();
  });
  $('oform').addEventListener('submit', async (e) => {
    e.preventDefault(); if (!A.session) return;
    if (!pick) { $('ostat').textContent = 'Place a pin on the map first.'; return; }
    const loc = $('oloc').value.trim(); if (!loc) { $('ostat').textContent = 'Add a location name.'; return; }
    const [y, m, d] = $('odate').value.split('-').map(Number), [hh, mm] = $('otime').value.split(':').map(Number);
    $('osend').disabled = true; $('ostat').textContent = PICS.length ? 'Uploading photos…' : 'Sending…';
    try {
      const photos = []; for (const p of PICS) photos.push(await uploadPhoto(p.f));
      const row = { observed_at: new Date(y, m - 1, d, hh || 0, mm || 0).toISOString(), location_name: loc, lat: pick.lat, lon: pick.lng,
        elev_ft: Number.isFinite(pick.ft) ? Math.round(pick.ft) : null, aspect: pick.asp || null, zone_id: pick.zone ? pick.zone.id : null, zone_name: pick.zone ? pick.zone.name : null,
        tags: [...document.querySelectorAll('#otags input:checked')].map((i) => i.value), notes: $('onotes').value.trim(), photos };
      if ($('olayer').value) { row.layer_id = $('olayer').value; row.layer_result = $('olres').value; }
      const { error } = await supa.from('observations').insert(row);
      if (error) throw error;
      $('oform').reset(); resetForm(); $('ostat').textContent = 'Thanks! Your observation is posted and pinned on the map.'; load();
    } catch (err) { $('ostat').textContent = 'Could not post your observation. Please try again.'; console.error(err); }
    $('osend').disabled = false;
  });
  $('wdate').max = today();
  $('wform').addEventListener('submit', async (e) => {
    e.preventDefault(); const name = $('wname').value.trim(), file = $('wphoto').files[0];
    if (!name || !$('wdate').value) return;
    if (!file) { $('wstat').textContent = 'Add a photo of the layer.'; return; }
    const btn = $('wform').querySelector('.go'); btn.disabled = true; $('wstat').textContent = 'Uploading…';
    try {
      const path = await uploadPhoto(file, 1600);
      const zn = $('wzone').selectedOptions[0];
      const row = { name, buried_on: $('wdate').value, description: $('wdesc').value.trim(), photo_path: path, submitted_by: A.session.user.id, approval: A.admin ? 'approved' : 'pending', zone_name: $('wzone').value ? zn.textContent : null };
      const { error } = await supa.from('weak_layers').insert(row);
      if (error) throw error;
      $('wform').reset(); $('wstat').textContent = A.admin ? 'Added.' : 'Sent. A moderator will review it before it appears on the timeline.'; load();
    } catch (err) { console.error(err); $('wstat').textContent = 'Could not send the layer. Please try again.'; }
    btn.disabled = false;
  });
  resetForm();
  onAuth(() => { drawForm(); if (OBS.length || LAYERS.length) draw(); });
  onBadges(() => { if (OBS.length) draw(); });
  drawForm();
  if (supa) supa.channel('observations-feed').on('postgres_changes', { event: '*', schema: 'public', table: 'observations' }, () => load()).subscribe();
}

export function setZoneOptions(zones) {
  const keep = $('ofilt').value;
  $('ofilt').innerHTML = '<option value="">All zones</option>' + zones.map((z) => `<option value="${esc(z.id)}">${esc(z.name)}</option>`).join('');
  $('ofilt').value = keep;
  $('wzone').innerHTML = '<option value="">Not sure / several</option>' + zones.map((z) => `<option value="${esc(z.id)}">${esc(z.name)}</option>`).join('');
}

// Called when the Observations page opens or closes.
export function setActive(on) {
  active = on;
  if (on) { load(); } else { setPins([]); setTempPin(null); setPickHandler(null); }
}

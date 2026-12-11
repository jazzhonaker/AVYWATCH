// Verified certifications (upload → moderator review → badges) and content reports (report → moderation inbox).
import { $, esc } from './util.js';
import { supa, A, onAuth, shrink, photoUrl } from './supa.js';
import { avatar, nameOf, ago } from './observations.js';

export const CTYPES = [['Avalanche Rescue', 'AVY Rescue'], ['AIARE / Rec 1 (AVY 1)', 'AVY 1'], ['Rec 2 (AVY 2)', 'AVY 2'], ['Pro 1', 'Pro 1'], ['Pro 2', 'Pro 2'],
  ['Wilderness First Aid (WFA)', 'WFA'], ['Wilderness First Responder (WFR)', 'WFR'], ['Wilderness EMT / EMT', 'EMT'], ['Outdoor Emergency Care (OEC)', 'OEC'], ['AMGA guide certification', 'AMGA'], ['Other', 'Other']];
const RANK = ['AMGA', 'Pro 2', 'Pro 1', 'AVY 2', 'AVY 1', 'AVY Rescue', 'EMT', 'WFR', 'OEC', 'WFA', 'Other'];
const short = (t) => (CTYPES.find((c) => c[0] === t) || [0, 'Other'])[1];
const CHK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const STP = { approved: ['Verified', '#1f7a4d', 'light-dark(#e3f5ea,#17301f)'], pending: ['Pending review', '#8a5a00', 'light-dark(#fff3d6,#33280f)'], rejected: ['Not approved', '#a3261e', 'light-dark(#fde6e4,#371816)'] };
const pill = (st) => `<span style="font-size:12px;font-weight:600;border-radius:999px;padding:2px 10px;color:${STP[st][1]};background:${STP[st][2]};white-space:nowrap">${STP[st][0]}</span>`;

// ---------- Badges (approved certifications are public) ----------
let APPROVED = {}; const listeners = new Set();
export const onBadges = (fn) => listeners.add(fn);
export async function loadBadges() {
  if (!supa) return;
  const { data } = await supa.from('certifications').select('user_id, type').eq('status', 'approved');
  APPROVED = {}; (data || []).forEach((c) => { (APPROVED[c.user_id] = APPROVED[c.user_id] || new Set()).add(short(c.type)); });
  listeners.forEach((fn) => fn());
}
export function badges(uid, max = 2) {
  const s = APPROVED[uid]; if (!s) return '';
  return [...s].sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b)).slice(0, max).map((b) => `<span class="cbadge" title="Verified certification">${CHK}${esc(b)}</span>`).join(' ');
}

// ---------- Certifications card on profiles ----------
export async function certCard(pid, mine) {
  if (!supa) return '';
  const { data } = await supa.from('certifications').select('*').eq('user_id', pid).order('created_at', { ascending: false });
  const its = (data || []).filter((c) => mine || c.status === 'approved');
  return `<div class="card"><h3>Certifications</h3>${its.length ? `<div style="display:grid;gap:8px">${its.map((c) => `<div style="display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;border-bottom:1px solid var(--line);padding-bottom:8px"><div style="flex:1;min-width:160px"><b>${esc(c.type)}</b><br><span class="small mute">${esc(c.issuer)} · ${esc(c.completed_on)}</span>${mine && c.status === 'rejected' && c.review_note ? `<br><span class="small" style="color:#a3261e">${esc(c.review_note)}</span>` : ''}</div>${pill(c.status)}${mine ? `<button class="ghost" type="button" data-certrm="${esc(c.id)}" data-path="${esc(c.file_path)}" style="min-height:36px;padding:4px 10px">Remove</button>` : ''}</div>`).join('')}</div>`
    : `<p class="mute" style="margin:0">${mine ? 'Add certifications like AVY 1, AVY 2 or WFR. A moderator checks each one before it shows as verified.' : 'No verified certifications yet.'}</p>`}
  ${mine ? `<form id="certform" style="margin-top:14px;gap:10px;display:grid"><label>Certification<select id="ctype">${CTYPES.map((c) => `<option>${esc(c[0])}</option>`).join('')}</select></label>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px"><label>Issued by<input id="ciss" maxlength="80" placeholder="e.g. AIARE, NOLS, AAI" required></label><label>Completed<input type="date" id="cdate" required></label></div>
    <label>Proof (photo or PDF of your certificate)<input type="file" id="cfile" accept="image/*,application/pdf" required></label>
    <button class="go">Submit for review</button><div class="small mute" id="cstat" role="status"></div>
    <p class="small mute" style="margin:0">Your certificate file is private: only you and the moderators can open it.</p></form>` : ''}</div>`;
}
export function wireCertCard(rerender) {
  document.querySelectorAll('[data-certrm]').forEach((b) => b.addEventListener('click', async () => {
    await supa.from('certifications').delete().eq('id', b.dataset.certrm);
    if (b.dataset.path) await supa.storage.from('certs').remove([b.dataset.path]);
    loadBadges(); rerender();
  }));
  const f = $('certform'); if (!f) return;
  const d = new Date(); $('cdate').max = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const file = $('cfile').files[0]; if (!file) { $('cstat').textContent = 'Attach a photo or PDF of your certificate.'; return; }
    const btn = f.querySelector('.go'); btn.disabled = true; $('cstat').textContent = 'Uploading…';
    try {
      const isPdf = file.type === 'application/pdf';
      const blob = isPdf ? file : await shrink(file, 2000);
      const path = `${A.session.user.id}/${crypto.randomUUID()}.${isPdf ? 'pdf' : 'jpg'}`;
      const up = await supa.storage.from('certs').upload(path, blob, { contentType: isPdf ? 'application/pdf' : 'image/jpeg' });
      if (up.error) throw up.error;
      const { error } = await supa.from('certifications').insert({ type: $('ctype').value, issuer: $('ciss').value.trim(), completed_on: $('cdate').value, file_path: path });
      if (error) throw error;
      rerender();
    } catch (err) { console.error(err); $('cstat').textContent = 'Could not upload. Please try again.'; btn.disabled = false; }
  });
}

// ---------- Reporting ----------
const REASONS = ['Inaccurate or misleading', 'Harassment or hate', 'Spam or advertising', 'Personal information', 'Something else'];
let target = null;
export function initReports() {
  $('rdopts').innerHTML = REASONS.map((r, i) => `<label style="display:flex;gap:8px;align-items:center;font-weight:400;min-height:36px"><input type="radio" name="rdr" value="${esc(r)}"${i ? '' : ' checked'} style="min-height:0;width:18px;height:18px">${esc(r)}</label>`).join('');
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rep]'); if (!b) return; e.preventDefault();
    target = { kind: b.dataset.rep, id: b.dataset.id, excerpt: b.dataset.ex || '', author: b.dataset.author || null };
    $('rdstat').textContent = ''; $('rdmore').value = ''; $('rdlg').hidden = false;
  });
  $('rdcancel').addEventListener('click', () => { $('rdlg').hidden = true; });
  $('rdform').addEventListener('submit', async (e) => {
    e.preventDefault(); if (!target || !A.session) return;
    const reason = (document.querySelector('[name=rdr]:checked') || {}).value || REASONS[4];
    const { error } = await supa.from('reports').insert({ kind: target.kind, target_id: target.id, reason, details: $('rdmore').value.trim(), excerpt: target.excerpt.slice(0, 300), author_id: target.author });
    $('rdstat').textContent = error ? 'Could not send the report.' : 'Thanks. A moderator will review it.';
    if (!error) setTimeout(() => { $('rdlg').hidden = true; }, 1200);
  });
}
export const reportBtn = (kind, id, excerpt, author) => (A.session && author !== A.session.user.id ? ` <button type="button" class="linkbtn" data-rep="${kind}" data-id="${esc(id)}" data-ex="${esc(String(excerpt || '').slice(0, 280))}" data-author="${esc(author || '')}">Report</button>` : '');

// ---------- Review page (moderators) ----------
let RQ = 'certs', RVS = 'pending';
export async function renderReview() {
  if ($('vR').hidden) return;
  if (!A.admin) { $('rcerts').hidden = false; $('rreps').hidden = true; $('rlist').innerHTML = '<p class="mute">Only moderators can see the review queue.</p>'; return; }
  $('rcerts').hidden = RQ !== 'certs'; $('rreps').hidden = RQ !== 'reports'; $('rlays').hidden = RQ !== 'layers';
  RQ === 'certs' ? renderCertQueue() : RQ === 'layers' ? renderLayerQueue() : renderReports();
  countOpen();
}
async function countOpen() {
  const [c, r, l] = await Promise.all([supa.from('certifications').select('id', { count: 'exact', head: true }).eq('status', 'pending'), supa.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'open'), supa.from('weak_layers').select('id', { count: 'exact', head: true }).eq('approval', 'pending')]);
  const tot = (c.count || 0) + (r.count || 0) + (l.count || 0);
  $('revN').textContent = tot ? `(${tot})` : ''; $('layN').textContent = l.count ? `(${l.count})` : '';
  $('repN').textContent = r.count ? `(${r.count})` : ''; $('certN').textContent = c.count ? `(${c.count})` : '';
}
async function renderCertQueue() {
  const el = $('rlist'); el.innerHTML = '<p class="mute">Loading…</p>';
  const { data } = await supa.from('certifications').select('*, profiles(name, photo_path)').eq('status', RVS).order('created_at', { ascending: false }).limit(100);
  const rows = data || [];
  const urls = await Promise.all(rows.map((c) => supa.storage.from('certs').createSignedUrl(c.file_path, 600).then((r) => (r.data ? r.data.signedUrl : '')).catch(() => '')));
  el.innerHTML = rows.length ? rows.map((c, i) => `<div class="card" style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px;align-items:start">
    <div><a class="who" href="#p-${esc(c.user_id)}">${avatar(c.profiles, 36, c.user_id)}<span>${esc(nameOf(c.profiles))}</span></a>
    <h3 style="margin:10px 0 2px">${esc(c.type)}</h3><p class="small mute" style="margin:0">${esc(c.issuer)} · completed ${esc(c.completed_on)} · submitted ${esc(ago(new Date(c.created_at).getTime()))}</p>
    ${c.status !== 'pending' ? `<p class="small" style="margin:6px 0 0">${pill(c.status)} ${esc(c.review_note || '')}</p>` : ''}
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px"><input id="rn${i}" placeholder="Note (shown to the person if not approved)" maxlength="200" style="flex:1;min-width:200px">
    <button class="go" type="button" data-ok="${i}" style="min-height:44px;padding:8px 14px">Approve</button><button class="ghost" type="button" data-no="${i}">Reject</button></div></div>
    ${urls[i] ? (/\.pdf$/i.test(c.file_path) ? `<a class="ghost" href="${esc(urls[i])}" target="_blank" rel="noopener">Open PDF</a>` : `<button type="button" class="ph" data-src="${esc(urls[i])}" aria-label="Open certificate" style="width:160px;height:120px"><img src="${esc(urls[i])}" alt="Certificate"></button>`) : '<span class="small mute">File unavailable</span>'}</div>`).join('')
    : `<p class="mute">No ${RVS} certifications.</p>`;
  const act = async (i, status) => { const c = rows[i]; await supa.from('certifications').update({ status, review_note: $('rn' + i).value.trim(), reviewed_by: A.session.user.id, reviewed_at: new Date().toISOString() }).eq('id', c.id); loadBadges(); renderReview(); };
  el.querySelectorAll('[data-ok]').forEach((b) => b.addEventListener('click', () => act(+b.dataset.ok, 'approved')));
  el.querySelectorAll('[data-no]').forEach((b) => b.addEventListener('click', () => act(+b.dataset.no, 'rejected')));
}
async function renderLayerQueue() {
  const el = $('laylist'); el.innerHTML = '<p class="mute">Loading…</p>';
  const { data, error } = await supa.from('weak_layers').select('*, profiles!weak_layers_submitted_by_fkey(name, photo_path)').eq('approval', 'pending').order('created_at', { ascending: false });
  if (error) { console.error(error); el.innerHTML = '<p class="err">Couldn\'t load proposed layers.</p>'; return; }
  const rows = data || [];
  el.innerHTML = rows.length ? rows.map((l, i) => `<div class="card" style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px;align-items:start"><div>
    ${l.submitted_by ? `<a class="who" href="#p-${esc(l.submitted_by)}">${avatar(l.profiles, 36, l.submitted_by)}<span>${esc(nameOf(l.profiles))}</span></a>` : ''}
    <h3 style="margin:10px 0 2px">${esc(l.name)}</h3><p class="small mute" style="margin:0">Buried about ${esc(l.buried_on)}${l.zone_name ? ' · ' + esc(l.zone_name) : ''} · proposed ${esc(ago(new Date(l.created_at).getTime()))}</p>
    <p style="margin:8px 0 0;white-space:pre-wrap">${esc(l.description || '')}</p>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px"><input id="ln${i}" placeholder="Note (shown to the person if not approved)" maxlength="200" style="flex:1;min-width:200px">
    <button class="go" type="button" data-lok="${i}" style="min-height:44px;padding:8px 14px">Approve</button><button class="ghost" type="button" data-lno="${i}">Reject</button></div></div>
    ${l.photo_path ? `<button type="button" class="ph" data-src="${esc(photoUrl(l.photo_path))}" aria-label="Open photo" style="width:160px;height:120px"><img src="${esc(photoUrl(l.photo_path))}" alt="Layer photo"></button>` : ''}</div>`).join('')
    : '<p class="mute">No proposed layers waiting.</p>';
  const act = async (i, approval) => { await supa.from('weak_layers').update({ approval, review_note: $('ln' + i).value.trim() }).eq('id', rows[i].id); renderReview(); };
  el.querySelectorAll('[data-lok]').forEach((b) => b.addEventListener('click', () => act(+b.dataset.lok, 'approved')));
  el.querySelectorAll('[data-lno]').forEach((b) => b.addEventListener('click', () => act(+b.dataset.lno, 'rejected')));
}
const KIND = { observation: ['Observation', 'observations'], post: ['Post', 'posts'], comment: ['Comment', 'comments'], message: ['Private message', 'messages'] };
async function renderReports() {
  const el = $('replist'); el.innerHTML = '<p class="mute">Loading…</p>';
  const { data } = await supa.from('reports').select('*').eq('status', 'open').order('created_at', { ascending: false }).limit(100);
  const rows = data || [];
  el.innerHTML = rows.length ? rows.map((r, i) => `<div class="card"><div class="small mute">${esc(KIND[r.kind][0])} · reported ${esc(ago(new Date(r.created_at).getTime()))}${r.author_id ? ` · written by <a href="#p-${esc(r.author_id)}">this person</a>` : ''}</div>
    <p style="margin:8px 0;white-space:pre-wrap">${esc(r.excerpt || '(no text)')}</p><p class="small" style="margin:0 0 10px"><b>${esc(r.reason)}</b>${r.details ? ' · ' + esc(r.details) : ''}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="go" type="button" data-rmc="${i}" style="min-height:40px;padding:6px 14px">Remove content</button><button class="ghost" type="button" data-dis="${i}">Dismiss</button></div></div>`).join('')
    : '<p class="mute">Nothing reported right now.</p>';
  const close = (i, status) => supa.from('reports').update({ status, handled_by: A.session.user.id, handled_at: new Date().toISOString() }).eq('id', rows[i].id);
  el.querySelectorAll('[data-rmc]').forEach((b) => b.addEventListener('click', async () => { const r = rows[+b.dataset.rmc]; await supa.from(KIND[r.kind][1]).delete().eq('id', r.target_id); await close(+b.dataset.rmc, 'removed'); renderReview(); }));
  el.querySelectorAll('[data-dis]').forEach((b) => b.addEventListener('click', async () => { await close(+b.dataset.dis, 'dismissed'); renderReview(); }));
}
export function initReview() {
  $('rtab').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; RQ = b.dataset.q; $('rtab').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); renderReview(); });
  $('rvf').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; RVS = b.dataset.s; $('rvf').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); renderReview(); });
  onAuth(() => { $('revLink').hidden = !A.admin; if (A.admin) countOpen(); renderReview(); });
}

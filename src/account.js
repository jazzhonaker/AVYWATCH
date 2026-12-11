// Sign-in, the header account link and profile pages.
import { $, esc } from './util.js';
import { supa, A, onAuth, sendSignInLink, signOut, refreshMe, uploadPhoto } from './supa.js';
import { avatar, nameOf, obsItem, observationsBy, ago } from './observations.js';
import { contactCard, wireContacts, loadPrivate } from './plan.js';
import { certCard, wireCertCard, badges } from './certs.js';
import { friendBtn, onFriends } from './friends.js';

const TRAIN = ['None yet', 'Avalanche awareness class', 'Level 1 / Rec 1', 'Level 2 / Rec 2', 'Avalanche rescue course', 'Pro 1', 'Pro 2', 'Professional forecaster or guide'];
const ACTS = ['Backcountry skiing', 'Splitboarding', 'Snowmobiling', 'Snowshoeing', 'Mountaineering', 'Ice climbing', 'Ski patrol', 'Search and rescue'];
let zones = [], editing = false, viewing = null;

export function openSignIn() { if (!supa) return; $('sstat').textContent = ''; $('sdlg').hidden = false; $('semail').focus(); }

function drawHeader() {
  const link = $('meLink'); link.hidden = !supa; if (!supa) return;
  if (A.session) { $('meAv').innerHTML = avatar(A.me, 30, A.session.user.id); $('meTxt').textContent = 'My profile'; link.href = '#profile'; }
  else { $('meAv').innerHTML = ''; $('meTxt').textContent = 'Sign in'; link.href = '#signin'; }
}

export function initAccount(getZones) {
  zones = getZones;
  $('meLink').addEventListener('click', (e) => { if (!A.session) { e.preventDefault(); openSignIn(); } });
  document.addEventListener('click', (e) => { if (e.target.closest('[data-signin]')) { e.preventDefault(); openSignIn(); } });
  $('scancel').addEventListener('click', () => { $('sdlg').hidden = true; });
  $('sform').addEventListener('submit', async (e) => {
    e.preventDefault(); const email = $('semail').value.trim(); if (!email) return;
    $('sstat').textContent = 'Sending…';
    const { error } = await sendSignInLink(email);
    $('sstat').textContent = error ? 'Could not send the link. Check the email address and try again in a minute.' : 'Check your email for a sign-in link from AVYWATCH. You can close this box.';
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') $('sdlg').hidden = true; });
  onAuth(() => { drawHeader(); if (!editing) renderProfile(); });
  onFriends(() => { if (!editing && !$('vP').hidden && location.hash.startsWith('#p-')) renderProfile(); });
  drawHeader();
}

export async function renderProfile() {
  if ($('vP').hidden || editing) return;
  const h = location.hash.slice(1), el = $('pbody');
  if (!supa) { el.innerHTML = '<div class="card" style="margin-top:20px">Profiles are not set up yet.</div>'; return; }
  const pid = h === 'profile' ? (A.session && A.session.user.id) : h.slice(2);
  if (!pid) { el.innerHTML = '<div class="card" style="margin-top:20px"><h2>Your profile</h2><p class="mute">Sign in to create your profile and post observations under your name.</p><button class="go" type="button" data-signin>Sign in</button></div>'; return; }
  viewing = pid;
  const [{ data: pr }, list] = await Promise.all([supa.from('profiles').select('*').eq('id', pid).maybeSingle(), observationsBy(pid)]);
  if (viewing !== pid || editing) return;
  if (!pr) { el.innerHTML = '<div class="card" style="margin-top:20px"><p class="mute" style="margin:0">This profile doesn\'t exist.</p></div>'; return; }
  const mine = A.session && A.session.user.id === pid;
  if (mine) await loadPrivate();
  if (viewing !== pid || editing) return;
  const av = list.filter((o) => (o.tags || []).includes('Recent avalanche')).length, zs = new Set(list.map((o) => o.zone_id).filter(Boolean)).size, last = list[0] ? new Date(list[0].observed_at).getTime() : 0;
  const zn = zones().find((z) => z.id === pr.home_zone);
  el.innerHTML = `<div class="phead">${avatar(pr, 132, pid)}<div><h1>${esc(nameOf(pr))}</h1>${badges(pid, 6) ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 6px">${badges(pid, 6)}</div>` : ''}${pr.headline ? `<p class="hl">${esc(pr.headline)}</p>` : ''}
    <div class="pmeta">${zn ? `<span>Home zone: ${esc(zn.name)}</span>` : ''}${pr.training ? `<span>${esc(pr.training)} (self-reported)</span>` : ''}<span>Member since ${esc(new Date(pr.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</span></div></div>
    ${mine ? '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="ghost" id="pedit" type="button">Edit profile</button><button class="ghost" id="pout" type="button">Sign out</button></div>' : `<div style="display:flex;gap:8px;flex-wrap:wrap">${friendBtn(pid)}<button class="go" type="button" data-dm="${esc(pid)}">Message</button></div>`}</div>
    ${mine && !pr.name ? '<p class="sos" style="margin-top:16px;background:var(--accs);color:var(--acc)">Add your name so people know who posted your observations.</p>' : ''}
    <div class="pstats"><div><b>${list.length}</b><span>Observations</span></div><div><b>${av}</b><span>Avalanches reported</span></div><div><b>${zs}</b><span>Zones observed</span></div><div><b>${last ? esc(ago(last)) : '—'}</b><span>Last report</span></div></div>
    <div class="pgrid"><div style="display:grid;gap:16px">
      <div class="card"><h3>About</h3><p style="margin:0;white-space:pre-wrap">${pr.bio ? esc(pr.bio) : `<span class="mute">${mine ? 'Add a short bio so others know your background.' : 'No bio yet.'}</span>`}</p></div>
      <div class="card"><h3>Activities</h3><div>${(pr.activities || []).map((a) => `<span class="chip" style="margin-bottom:6px">${esc(a)}</span>`).join('') || '<span class="mute">Nothing listed yet.</span>'}</div></div><div id="pcerts"></div>${mine ? contactCard() : ''}</div>
      <div><h3>Observations (${list.length})</h3><div class="olist">${list.map((o, i) => obsItem(o, i, 'pob-')).join('') || `<p class="mute">${mine ? 'You haven\'t posted any observations yet. <a href="#obs">Add one</a>.' : 'No observations yet.'}</p>`}</div></div></div>`;
  certCard(pid, mine).then((h) => { if (viewing === pid && !editing && $('pcerts')) { $('pcerts').innerHTML = h; if (mine) wireCertCard(() => renderProfile()); } });
  if (mine) { wireContacts(() => renderProfile()); $('pedit').addEventListener('click', () => editProfile(pr)); $('pout').addEventListener('click', async () => { await signOut(); location.hash = 'forecast'; }); }
}

function editProfile(pr) {
  editing = true; let ph = null; const el = $('pbody');
  el.innerHTML = `<div class="card pedit" style="margin-top:20px;max-width:760px;display:grid;gap:12px"><h2 style="margin:0">Edit profile</h2>
    <div style="display:flex;align-items:center;gap:16px"><span id="pfav">${avatar(pr, 96, pr.id)}</span><label class="ghost" style="display:inline-flex;align-items:center;gap:8px;font-weight:500;position:relative">Change photo<input type="file" id="pfphoto" accept="image/*" style="position:absolute;width:1px;height:1px;opacity:0"></label></div>
    <label>Display name<input id="pfname" maxlength="60" value="${esc(pr.name || '')}" required></label>
    <label>Headline<input id="pfhead" maxlength="90" placeholder="e.g. Backcountry skier · Bend, OR" value="${esc(pr.headline || '')}"></label>
    <label>Home zone<select id="pfzone"><option value="">None</option>${zones().map((z) => `<option value="${esc(z.id)}">${esc(z.name)}</option>`).join('')}</select></label>
    <label>About you<textarea id="pfbio" maxlength="800" placeholder="Your experience in the mountains, where you travel, what you look for…">${esc(pr.bio || '')}</textarea></label>
    <label>Highest avalanche training (self-reported)<select id="pftrain">${TRAIN.map((t) => `<option>${esc(t)}</option>`).join('')}</select></label>
    <div><div style="font-weight:500;font-size:15px;margin-bottom:4px">Activities</div><div class="tags">${ACTS.map((a, i) => `<label><input type="checkbox" value="${esc(a)}" id="pfa${i}"${(pr.activities || []).includes(a) ? ' checked' : ''}>${esc(a)}</label>`).join('')}</div></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="go" id="pfsave" type="button">Save profile</button><button class="ghost" id="pfcancel" type="button">Cancel</button></div>
    <div class="small mute" id="pfstat" role="status"></div></div>`;
  $('pfzone').value = pr.home_zone || ''; $('pftrain').value = TRAIN.includes(pr.training) ? pr.training : TRAIN[0];
  $('pfphoto').addEventListener('change', (e) => { const f = e.target.files[0]; if (f && f.type.startsWith('image/')) { ph = f; $('pfav').innerHTML = `<img class="av" src="${URL.createObjectURL(f)}" alt="" style="width:96px;height:96px">`; } });
  $('pfcancel').addEventListener('click', () => { editing = false; renderProfile(); });
  $('pfsave').addEventListener('click', async () => {
    const name = $('pfname').value.trim(); if (!name) { $('pfstat').textContent = 'Add a display name.'; return; }
    $('pfsave').disabled = true; $('pfstat').textContent = 'Saving…';
    try {
      const row = { name, headline: $('pfhead').value.trim(), home_zone: $('pfzone').value || null, bio: $('pfbio').value.trim(), training: $('pftrain').value,
        activities: [...document.querySelectorAll('[id^=pfa]:checked')].map((i) => i.value), updated_at: new Date().toISOString() };
      if (ph) row.photo_path = await uploadPhoto(ph, 600);
      const { error } = await supa.from('profiles').update(row).eq('id', pr.id);
      if (error) throw error;
      editing = false; await refreshMe(); renderProfile();
    } catch (err) { $('pfstat').textContent = 'Could not save your profile. Please try again.'; $('pfsave').disabled = false; console.error(err); }
  });
}

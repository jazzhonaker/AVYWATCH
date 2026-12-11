// Community: groups, posts (conditions, partner wanted, questions), interest and comments.
import { $, esc } from './util.js';
import { supa, A, onAuth } from './supa.js';
import { avatar, nameOf, ago } from './observations.js';
import { openSignIn } from './account.js';
import { badges, reportBtn, onBadges } from './certs.js';

const PT = { conditions: ['Conditions', '#2f6fb0', 'light-dark(#e6f0fa,#1b2b3b)'], partner: ['Partner wanted', '#1f7a4d', 'light-dark(#e3f5ea,#17301f)'], question: ['Question', '#7a5bb0', 'light-dark(#efe9fb,#2a2238)'] };
const LEVELS = ['Any experience', 'Some backcountry experience', 'Avalanche trained (AVY 1+)', 'Advanced (AVY 2 / Pro)'];
const GCOL = ['#2f6fb0', '#3a8f7b', '#b0603a', '#7a5bb0', '#b0476b'];
let GROUPS = [], MEMB = [], POSTS = [], CMTS = [], GSEL = '', PF = 'all', PTYPE = 'conditions', active = false, zones = () => [];
let GTAB = (() => { try { return localStorage.getItem('avy-gtab') || 'all'; } catch (e) { return 'all'; } })();
const LOCK = '<svg class="lock" viewBox="0 0 12 12" aria-label="Private" role="img"><rect x="2.5" y="5.5" width="7" height="5" rx="1" fill="currentColor"/><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
const gcol = (g) => { let h = 0; for (const c of String(g.id)) h = (h * 31 + c.charCodeAt(0)) | 0; return GCOL[Math.abs(h) % GCOL.length]; };
const gini = (g) => esc(String(g.name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase());
const membersOf = (gid) => MEMB.filter((m) => m.group_id === gid && (m.status || 'member') === 'member').map((m) => m.user_id);
const pendingOf = (gid) => MEMB.filter((m) => m.group_id === gid && m.status === 'pending');
const statusIn = (gid) => { const uid = me(); const m = uid && MEMB.find((x) => x.group_id === gid && x.user_id === uid); return m ? (m.status || 'member') : null; };
const canSee = (g) => !g.is_private || statusIn(g.id) === 'member' || g.created_by === me() || A.admin;
const me = () => (A.session ? A.session.user.id : null);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

async function load() {
  if (!supa) { $('gmain').innerHTML = '<p class="mute">Community is not set up yet.</p>'; return; }
  const [g, m, p] = await Promise.all([
    supa.from('groups').select('*').order('created_at'),
    supa.from('group_members').select('group_id, user_id, status, profiles(name, photo_path)'),
    supa.from('posts').select('*, profiles!posts_user_id_fkey(name, photo_path), post_interest(user_id, profiles(name, photo_path))').order('created_at', { ascending: false }).limit(200),
  ]);
  if (g.error || m.error || p.error) { $('gmain').innerHTML = '<p class="err">Couldn\'t load the community right now.</p>'; return; }
  GROUPS = g.data || []; MEMB = m.data || []; POSTS = p.data || [];
  const ids = POSTS.map((x) => x.id);
  if (ids.length) { const c = await supa.from('comments').select('*, profiles(name, photo_path)').in('post_id', ids).order('created_at'); CMTS = c.data || []; } else CMTS = [];
  render();
}

// Don't redraw while someone is typing in the feed.
function typing() { const ae = document.activeElement; return ae && $('gmain').contains(ae) && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT') && ae.value; }

function render() {
  if (!active || typing()) return;
  const g = GROUPS.find((x) => x.id === GSEL), uid = me();
  const mine = GROUPS.filter((x) => statusIn(x.id) || x.created_by === uid);
  if (GTAB === 'mine' && !uid) GTAB = 'all';
  $('gtabs').innerHTML = [['all', 'All communities'], ['mine', 'Your communities']].map(([k, n]) => `<button type="button" data-gt="${k}" aria-pressed="${k === GTAB}">${n}</button>`).join('');
  const shown = GTAB === 'mine' ? mine : GROUPS;
  $('glist').innerHTML = `<a href="#community" aria-current="${!g}"><span class="gic" style="background:#22303d">All</span><span><b>${GTAB === 'mine' ? 'Your feed' : 'Latest posts'}</b><small>${GTAB === 'mine' ? 'Posts from your communities' : 'From every community you can see'}</small></span></a>` +
    (shown.length ? shown.map((x) => { const st = statusIn(x.id), see = canSee(x);
      return `<a href="#g-${esc(x.id)}" aria-current="${x.id === GSEL}"><span class="gic" style="background:${gcol(x)}">${gini(x)}</span><span><b>${esc(x.name)}${x.is_private ? ' ' + LOCK : ''}</b><small>${st === 'pending' ? 'Request sent' : see ? `${membersOf(x.id).length} members · ${POSTS.filter((p) => p.group_id === x.id).length} posts` : 'Private community'}</small></span></a>`; }).join('')
      : `<p class="small mute" style="margin:8px 4px">${GTAB === 'all' ? 'No communities yet. Create the first one.' : uid ? 'You haven\'t joined any communities yet. Browse All communities, or create one for your friends.' : 'Sign in to see your communities.'}</p>`);
  const st = g ? statusIn(g.id) : null, member = st === 'member', owner = g && uid && g.created_by === uid, see = g && canSee(g);
  let posts = POSTS.filter((p) => (g ? p.group_id === g.id : GTAB !== 'mine' || mine.some((x) => x.id === p.group_id))); if (PF !== 'all') posts = posts.filter((p) => p.type === PF);
  const pend = g && (owner || A.admin) ? pendingOf(g.id) : [];
  const zn = g && zones().find((z) => z.id === g.zone_id);
  const head = g ? `<div class="card"><div class="ghead"><span class="gic" style="background:${gcol(g)}">${gini(g)}</span><div style="flex:1;min-width:200px"><h2 style="margin:0">${esc(g.name)}</h2><p class="mute" style="margin:2px 0 0">${esc(g.description)}</p>
      <p class="small mute" style="margin:6px 0 0">${g.is_private ? LOCK + ' Private · ' : 'Public · '}${zn ? esc(zn.name) + ' · ' : ''}${see ? membersOf(g.id).length + ' members' : 'members only'}</p></div>
      <div class="stackav">${see ? MEMB.filter((m) => m.group_id === g.id && (m.status || 'member') === 'member').slice(0, 6).map((m) => avatar(m.profiles, 34, m.user_id)).join('') : ''}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${!uid ? '<button class="go" type="button" data-signin>Sign in to join</button>'
        : owner ? `<button class="ghost" id="gdel" type="button">Delete community</button>`
        : member ? '<button class="ghost" id="gjoin" type="button">Leave</button>'
        : st === 'pending' ? '<button class="ghost" id="gjoin" type="button">Cancel request</button>'
        : `<button class="go" id="gjoin" type="button">${g.is_private ? 'Request to join' : 'Join'}</button>`}${A.admin && !owner ? '<button class="ghost" id="gdel" type="button">Delete (moderator)</button>' : ''}</div></div>
      ${pend.length ? `<div class="greq"><b class="small">Requests to join (${pend.length})</b>${pend.map((m) => `<div class="greqrow"><a class="who" href="#p-${esc(m.user_id)}">${avatar(m.profiles, 30, m.user_id)}<span>${esc(nameOf(m.profiles))}</span></a> ${badges(m.user_id)}<span style="margin-left:auto;display:flex;gap:6px"><button class="go" type="button" data-gok="${esc(m.user_id)}" style="min-height:36px;padding:4px 12px">Approve</button><button class="ghost" type="button" data-gno="${esc(m.user_id)}" style="min-height:36px;padding:4px 12px">Decline</button></span></div>`).join('')}</div>` : ''}</div>`
    : `<div class="card"><h2 style="margin:0">${GTAB === 'mine' ? 'Your feed' : 'Latest posts'}</h2><p class="mute" style="margin:4px 0 0">${GTAB === 'mine' ? 'The latest from communities you belong to.' : 'The latest from every public community, plus private ones you belong to. Pick a community to join it and post.'}</p></div>`;
  const comp = g ? (member ? `<div class="card"><form id="pform" style="gap:10px">
      <div class="seg" role="group" aria-label="Post type" style="background:var(--off)">${Object.keys(PT).map((k) => `<button type="button" data-pt="${k}" aria-pressed="${k === PTYPE}" style="color:var(--ink)">${PT[k][0]}</button>`).join('')}</div>
      <textarea id="ptext" maxlength="2000" placeholder="${PTYPE === 'partner' ? 'Describe your plan: objective, pace, terrain you want to stay in…' : PTYPE === 'question' ? 'Ask the group…' : 'What did you see out there?'}"></textarea>
      ${PTYPE === 'partner' ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:10px"><label>Date<input type="date" id="pdate" min="${today()}" required></label><label>Where<input id="parea" maxlength="80" placeholder="e.g. Tumalo Mountain" required></label>
        <label>Looking for<select id="plevel">${LEVELS.map((l) => `<option>${esc(l)}</option>`).join('')}</select></label><label>Spots open<input type="number" id="pspots" min="1" max="8" value="1"></label></div>` : ''}
      ${PTYPE === 'partner' ? '<p class="small mute" style="margin:0">Don\'t put your phone number or email in the post. People can message you privately, and only you two see those messages.</p>' : ''}<div style="display:flex;justify-content:flex-end"><button class="go">Post</button></div><div class="small mute" id="pstat" role="status"></div></form></div>`
    : `<div class="card"><p class="mute" style="margin:0">${!see ? (st === 'pending' ? 'Your request has been sent. You\'ll see posts once the creator approves it.' : 'This is a private community. Request to join to see and share posts.') : uid ? 'Join this community to post and comment.' : 'Sign in to join communities and post.'}</p></div>`) : '';
  const flt = `<div class="rng" role="group" aria-label="Show" id="pflt">${[['all', 'All posts'], ['partner', 'Partner wanted'], ['conditions', 'Conditions'], ['question', 'Questions']].map(([k, n]) => `<button data-pf="${k}" aria-pressed="${k === PF}">${n}</button>`).join('')}</div>`;
  const feed = posts.length ? posts.map(postCard).join('') : `<p class="mute">${PF === 'partner' ? 'No partner requests yet.' : 'No posts yet.'}${g && member ? ' Start the conversation.' : ''}</p>`;
  $('gmain').innerHTML = head + comp + (g && !see ? '' : flt + feed);
  wire(g);
}

function postCard(p) {
  const t = PT[p.type] || PT.conditions, cs = CMTS.filter((c) => c.post_id === p.id), g = GROUPS.find((x) => x.id === p.group_id), uid = me();
  const ints = p.post_interest || [], mineInt = uid && ints.some((i) => i.user_id === uid), mine = uid && p.user_id === uid;
  return `<article class="card post"><div class="phd">${avatar(p.profiles, 40, p.user_id)}<div><a class="who" href="#p-${esc(p.user_id)}"><span>${esc(nameOf(p.profiles))}</span></a> ${badges(p.user_id)}<div class="t">${esc(ago(new Date(p.created_at).getTime()))}${!GSEL && g ? ` · in <a href="#g-${esc(g.id)}">${esc(g.name)}</a>` : ''}</div></div>
    <span class="ptype" style="color:${t[1]};background:${t[2]}">${t[0]}</span></div>
    <p style="margin:0;white-space:pre-wrap">${esc(p.body)}</p>
    ${p.type === 'partner' && p.trip_date ? `<div class="trip"><div><span>When</span>${esc(new Date(p.trip_date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))}</div><div><span>Where</span>${esc(p.trip_area || '')}</div><div><span>Looking for</span>${esc(p.trip_level || '')}</div><div><span>Spots open</span>${esc(String(p.trip_spots || 1))}</div></div>` : ''}
    <div class="pact">${p.type === 'partner' ? `<button class="${mineInt ? 'go' : 'ghost'}" type="button" data-int="${esc(p.id)}" ${uid && !mine ? '' : 'disabled'}>${mineInt ? 'You\'re interested' : 'I\'m interested'}</button>${!mine ? `<button class="ghost" type="button" data-dm="${esc(p.user_id)}" data-post="${esc(p.id)}" data-label="${esc(((p.trip_area || 'Partner post') + (p.trip_date ? ' · ' + p.trip_date : '')).slice(0, 80))}">Message</button>` : ''}<span class="stackav">${ints.slice(0, 5).map((i) => avatar(i.profiles, 28, i.user_id)).join('')}</span><span class="small mute">${ints.length ? ints.length + ' interested' : ''}</span>` : ''}
      <span class="small mute" style="margin-left:auto">${cs.length} comment${cs.length === 1 ? '' : 's'}</span>${mine || A.admin ? `<button class="ghost" type="button" data-pdel="${esc(p.id)}" style="min-height:36px;padding:4px 10px">Delete</button>` : ''}${reportBtn('post', p.id, p.body, p.user_id)}</div>
    <div class="cmts">${cs.map((c) => `<div class="cmt">${avatar(c.profiles, 30, c.user_id)}<div><a class="who" href="#p-${esc(c.user_id)}"><b>${esc(nameOf(c.profiles))}</b></a> ${badges(c.user_id, 1)} <span class="small mute">${esc(ago(new Date(c.created_at).getTime()))}</span>${(uid && c.user_id === uid) || A.admin ? ` <button type="button" class="linkbtn" data-cdel="${esc(c.id)}">Delete</button>` : ''}${reportBtn('comment', c.id, c.body, c.user_id)}<br>${esc(c.body)}</div></div>`).join('')}
      ${uid ? `<form class="cform" data-pid="${esc(p.id)}">${avatar(A.me, 30, uid)}<input maxlength="1000" placeholder="Write a comment…" aria-label="Write a comment"><button class="ghost">Send</button></form>` : ''}</div></article>`;
}

function wire(g) {
  const uid = me();
  const pf = $('pflt'); if (pf) pf.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { PF = b.dataset.pf; render(); } });
  if ($('gjoin')) $('gjoin').addEventListener('click', async () => {
    if (statusIn(g.id)) await supa.from('group_members').delete().eq('group_id', g.id).eq('user_id', uid);
    else await supa.from('group_members').insert({ group_id: g.id, user_id: uid, status: g.is_private ? 'pending' : 'member' });
    load();
  });
  if ($('gdel')) $('gdel').addEventListener('click', async () => {
    const b = $('gdel'); if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Tap again to delete it and all its posts'; return; }
    await supa.from('groups').delete().eq('id', g.id); location.hash = 'community'; load();
  });
  document.querySelectorAll('[data-gok]').forEach((b) => b.addEventListener('click', async () => { await supa.from('group_members').update({ status: 'member' }).eq('group_id', g.id).eq('user_id', b.dataset.gok); load(); }));
  document.querySelectorAll('[data-gno]').forEach((b) => b.addEventListener('click', async () => { await supa.from('group_members').delete().eq('group_id', g.id).eq('user_id', b.dataset.gno); load(); }));
  document.querySelectorAll('[data-pt]').forEach((b) => b.addEventListener('click', () => { PTYPE = b.dataset.pt; const keep = $('ptext').value; $('ptext').value = ''; render(); $('ptext').value = keep; $('ptext').focus(); }));
  if ($('pform')) $('pform').addEventListener('submit', async (e) => {
    e.preventDefault(); const body = $('ptext').value.trim(); if (!body) { $('pstat').textContent = 'Write something first.'; return; }
    const row = { group_id: g.id, user_id: uid, type: PTYPE, body };
    if (PTYPE === 'partner') {
      if (!$('pdate').value || !$('parea').value.trim()) { $('pstat').textContent = 'Add a date and where you are going.'; return; }
      Object.assign(row, { trip_date: $('pdate').value, trip_area: $('parea').value.trim(), trip_level: $('plevel').value, trip_spots: Math.max(1, Math.min(8, +$('pspots').value || 1)) });
    }
    const { error } = await supa.from('posts').insert(row);
    if (error) { $('pstat').textContent = 'Could not post. Please try again.'; return; }
    $('ptext').value = ''; $('ptext').blur(); load();
  });
  document.querySelectorAll('.cform').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault(); const inp = f.querySelector('input'), body = inp.value.trim(); if (!body) return;
    const { error } = await supa.from('comments').insert({ post_id: f.dataset.pid, user_id: uid, body });
    if (!error) { inp.value = ''; inp.blur(); load(); }
  }));
  document.querySelectorAll('[data-int]').forEach((b) => b.addEventListener('click', async () => {
    const p = POSTS.find((x) => x.id === b.dataset.int); if (!p) return;
    if ((p.post_interest || []).some((i) => i.user_id === uid)) await supa.from('post_interest').delete().eq('post_id', p.id).eq('user_id', uid);
    else await supa.from('post_interest').insert({ post_id: p.id, user_id: uid });
    load();
  }));
  document.querySelectorAll('[data-pdel]').forEach((b) => b.addEventListener('click', async () => { await supa.from('posts').delete().eq('id', b.dataset.pdel); load(); }));
  document.querySelectorAll('[data-cdel]').forEach((b) => b.addEventListener('click', async () => { await supa.from('comments').delete().eq('id', b.dataset.cdel); load(); }));
}

export function initCommunity(getZones) {
  zones = getZones;
  $('gnew').addEventListener('click', () => { if (!A.session) { openSignIn(); return; } $('gform').hidden = !$('gform').hidden; });
  $('gform').addEventListener('submit', async (e) => {
    e.preventDefault(); const name = $('gname').value.trim(); if (!name || !A.session) return;
    const priv = $('gpriv').querySelector('[aria-pressed=true]').dataset.priv === '1';
    const { data, error } = await supa.from('groups').insert({ name, description: $('gdesc').value.trim(), zone_id: $('gzone').value || null, created_by: me(), is_private: priv }).select().single();
    if (error) { $('gstat').textContent = 'Could not create the community. Please try again.'; return; }
    await supa.from('group_members').insert({ group_id: data.id, user_id: me(), status: 'member' });
    $('gform').reset(); $('gform').hidden = true; GTAB = 'mine'; location.hash = 'g-' + data.id; load();
  });
  $('gpriv').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; $('gpriv').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); $('gprivhint').textContent = b.dataset.priv === '1' ? 'Only members see posts. People ask to join and you approve them.' : 'Anyone can see posts and join.'; });
  $('gtabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.gt === 'mine' && !A.session) { openSignIn(); return; } GTAB = b.dataset.gt; try { localStorage.setItem('avy-gtab', GTAB); } catch (err) { /* ignore */ } render(); });
  onAuth(() => { if (active) load(); });
  onBadges(() => { if (active) render(); });
  if (supa) supa.channel('community-feed')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, () => active && load())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, () => active && load())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'post_interest' }, () => active && load())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members' }, () => active && load())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'groups' }, () => active && load()).subscribe();
}
export function setZoneOptionsCommunity(zs) { $('gzone').innerHTML = '<option value="">Whole region</option>' + zs.map((z) => `<option value="${esc(z.id)}">${esc(z.name)}</option>`).join(''); }
export function showCommunity(on, h) { active = on; if (on) { GSEL = h && h.startsWith('g-') ? h.slice(2) : ''; render(); load(); } }
